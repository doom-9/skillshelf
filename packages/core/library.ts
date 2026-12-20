import { createHash } from 'node:crypto'
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { parseDocument } from 'yaml'
import { LabError } from '../protocol/index.ts'
import type {
  ComparisonRequest,
  SourceComparison,
  Entry,
  Library,
  LibraryItem,
  Notice,
  SkillFile,
  Tool,
  Visibility,
} from '../protocol/index.ts'

type Kind = 'native' | 'agents' | 'claude' | 'legacy'
interface Root {
  path: string
  kind: Kind
  global: boolean
  inRepository: boolean
  depth: number
}
interface Candidate {
  root: Root
  entry: Entry
  key: string
  file: Omit<SkillFile, 'entries'>
}
interface Options {
  home: string
  projects: string[]
  configHome?: string
  claudeHome?: string
  codexHome?: string
}
const allTools: Tool[] = ['OpenCode', 'Codex', 'Claude Code']
const maxBytes = 1024 * 1024
const maxVisits = 6000

function errorText(error: unknown): string {
  switch ((error as NodeJS.ErrnoException)?.code) {
    case 'EACCES':
    case 'EPERM':
      return '没有读取权限，未检查'
    case 'ELOOP':
      return '链接指向自身或形成循环'
    case 'ENOENT':
    case 'ENOTDIR':
      return '链接已失效或目标不存在'
    default:
      return '无法读取，请检查文件与权限'
  }
}

function readSkill(target: string) {
  if (!statSync(target).isFile()) throw new LabError('技能入口不是普通文件')
  const fd = openSync(target, 'r')
  try {
    const stats = fstatSync(fd)
    if (!stats.isFile() || stats.size > maxBytes) throw new LabError('文件超过 1 MB 或无法安全读取')
    const bytes = Buffer.alloc(stats.size)
    let at = 0
    while (at < bytes.length) {
      const n = readSync(fd, bytes, at, bytes.length - at, at)
      if (!n) throw new LabError('文件正在变更，请重新扫描')
      at += n
    }
    const after = fstatSync(fd)
    if (stats.size !== after.size || stats.mtimeMs !== after.mtimeMs)
      throw new LabError('文件正在变更，请重新扫描')
    return {
      fingerprint: createHash('sha256').update(bytes).digest('hex'),
      text: bytes
        .toString('utf8')
        .replace(/^\uFEFF/, '')
        .replaceAll('\r\n', '\n'),
    }
  } finally {
    closeSync(fd)
  }
}

function metadata(target: string): Omit<SkillFile, 'entries'> {
  const empty = { target, name: '', description: '' }
  try {
    const { text, fingerprint } = readSkill(target)
    const front = /^---[ \t]*\n([\s\S]*?)^---[ \t]*$/m.exec(text)
    let name = '',
      description = '',
      issue: string | undefined
    if (front && front.index === 0) {
      if (front[1].length > 65536) return { ...empty, fingerprint, issue: '文件头过长，未解析' }
      const doc = parseDocument(front[1], { schema: 'failsafe', logLevel: 'silent' })
      if (doc.errors.length || !doc.contents) issue = '文件头格式异常'
      else {
        // Do not expand aliases, construct tagged objects or interpret Markdown instructions.
        const n = doc.get('name'),
          d = doc.get('description')
        if (typeof n === 'string') name = n.trim().slice(0, 160)
        if (typeof d === 'string') description = d.trim().slice(0, 1500)
        if (
          doc.get('disable-model-invocation') === 'true' ||
          doc.getIn(['metadata', 'opencode/autoinvoke']) === 'false'
        )
          issue = '文件头限制了自动调用，请核对工具设置'
      }
    }
    if (!description && !issue) issue = '缺少技能说明，部分工具可能不会自动发现'
    return { target, name, description, fingerprint, issue }
  } catch (error) {
    return { ...empty, issue: error instanceof LabError ? error.message : errorText(error) }
  }
}

// Compare full bytes, but return only a bounded excerpt around the first different line.
// The regular scan never sends file bodies over the pipe.
export function compareSources(
  library: Library | undefined,
  params: ComparisonRequest['params']
): SourceComparison {
  const stale = new LabError('来源已变化或无法核对，请关闭窗口重新扫描。')
  const item = library?.items.find((row) => row.id === params?.item)
  if (
    !item ||
    !Array.isArray(params.indices) ||
    params.indices.length !== 2 ||
    params.indices[0] === params.indices[1] ||
    !Array.isArray(params.fingerprints) ||
    params.fingerprints.length !== 2
  )
    throw stale
  const texts = params.indices.map((index, i) => {
    const file = Number.isSafeInteger(index) && item.files[index]
    if (!file || !file.fingerprint || file.fingerprint !== params.fingerprints[i]) throw stale
    try {
      if (!file.entries.every((e) => realpathSync(e.path) === file.target)) throw stale
      const content = readSkill(file.target)
      if (content.fingerprint !== file.fingerprint) throw stale
      return content.text
    } catch {
      throw stale
    }
  })
  const identical = params.fingerprints[0] === params.fingerprints[1]
  const [a, b] = texts
  let offset = 0,
    line = 1
  while (offset < Math.min(a.length, b.length) && a[offset] === b[offset]) {
    if (a[offset] === '\n') line++
    offset++
  }
  const firstDifference = a === b ? undefined : line
  const sides = texts.map((text) => {
    const center = firstDifference ? offset : 0
    let start = center ? text.lastIndexOf('\n', center - 1) + 1 : 0
    for (let n = 0; n < 3 && start > 0; n++) start = start < 2 ? 0 : text.lastIndexOf('\n', start - 2) + 1
    start = Math.max(start, center - 4000)
    if (start && /[\uDC00-\uDFFF]/.test(text[start])) start--
    let end = Math.min(start + 24000, text.length)
    if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end--
    const count = (s: string) => 1 + (s.match(/\n/g)?.length ?? 0)
    return {
      text: text.slice(start, end),
      line: count(text.slice(0, start)),
      total: count(text),
      truncated: start > 0 || end < text.length,
    }
  })
  return { identical, firstDifference, sides }
}

function targets(root: Root, nested: boolean, flat: boolean): Tool[] {
  if (root.kind === 'legacy') return flat ? [] : ['Codex']
  const tools: Tool[] = ['OpenCode']
  if (root.inRepository && !flat) {
    if (root.kind === 'agents') tools.push('Codex')
    if (root.kind === 'claude' && !nested) tools.push('Claude Code')
  }
  return tools
}

// Search only standard roots. A child link is an entry point, never permission to
// recursively walk another tree. Directory grouping stops at the first SKILL.md.
function collect(
  root: Root,
  cache: Map<string, Candidate['file']>,
  warn: (path: string, message: string) => void
) {
  const values: Candidate[] = []
  let visits = 0
  function record(path: string, key: string, level: number, flat = false) {
    const tools = targets(root, level > 1, flat)
    if (!tools.length) return
    let file: Candidate['file']
    try {
      const resolved = realpathSync(path)
      file = cache.get(resolved) ?? metadata(resolved)
      cache.set(resolved, file)
    } catch (error) {
      let target = path
      try {
        const alias = lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ? path : dirname(path)
        const dest = resolve(dirname(alias), readlinkSync(alias))
        target = alias === path ? dest : join(dest, 'SKILL.md')
      } catch {
        /* The unresolved entry stays visible under its original path. */
      }
      file = { target, name: '', description: '', issue: errorText(error) }
    }
    const entry = { path, root: root.path, linked: file.target !== path, global: root.global, tools }
    values.push({ root, entry, key, file })
  }
  function visit(folder: string, depth: number) {
    if (depth >= 6 || visits >= maxVisits) return
    try {
      for (const child of readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name)
      )) {
        if (child.name.startsWith('.') || child.name === 'node_modules') continue
        if (++visits > maxVisits) {
          warn(root.path, '目录过大，仅显示已检查的部分')
          return
        }
        const path = join(folder, child.name)
        if (depth === 0 && child.name.endsWith('.md') && (child.isFile() || child.isSymbolicLink())) {
          record(path, basename(path, '.md'), depth, true)
          continue
        }
        if (!child.isDirectory() && !child.isSymbolicLink()) continue
        const file = join(path, 'SKILL.md')
        try {
          if (child.isSymbolicLink() || lstatSync(file, { throwIfNoEntry: false }))
            record(file, child.name, depth + 1)
          else visit(path, depth + 1)
        } catch (error) {
          warn(path, errorText(error))
        }
      }
    } catch (error) {
      warn(folder, errorText(error))
    }
  }
  try {
    if (lstatSync(root.path, { throwIfNoEntry: false })) visit(root.path, 0)
  } catch (error) {
    warn(root.path, errorText(error))
  }
  return values
}

function visibility(tool: Tool, values: Candidate[], files: SkillFile[]): Visibility | undefined {
  let candidates = values.filter((v) => v.entry.tools.includes(tool))
  if (!candidates.length) return
  const sourceOf = (v: Candidate) => files.findIndex((f) => f.target === v.file.target)
  const uncertain = (reason: string): Visibility => ({ tool, state: 'unknown', reason })
  if (candidates.every((c) => !c.file.fingerprint))
    return { tool, state: 'unavailable', reason: '未找到可读取的入口' }
  if (
    tool === 'Codex' &&
    candidates.every((c) => c.file.fingerprint && !c.file.issue && c.file.name) &&
    new Set(candidates.map((c) => c.file.name)).size === 1 &&
    new Set(candidates.map(sourceOf)).size > 1
  )
    return { tool, state: 'multiple', reason: 'Codex 可同时列出这些同名技能，请按路径区分。' }
  if (new Set(candidates.map((c) => c.key)).size > 1)
    return uncertain('同一文件使用多个名称，请核对实际调用名')
  if (tool === 'OpenCode') {
    // Higher family priority wins before distance. Native global overrides compatibility projects.
    const priority = ({ root }: Candidate) =>
      root.kind === 'native' ? (root.global ? 30 : 40) : root.kind === 'agents' ? 20 : 10
    candidates.sort(
      (a, b) =>
        priority(b) - priority(a) ||
        Number(a.root.global) - Number(b.root.global) ||
        a.root.depth - b.root.depth
    )
    const best = candidates[0]
    candidates = candidates.filter(
      (c) =>
        priority(c) === priority(best) &&
        c.root.global === best.root.global &&
        c.root.depth === best.root.depth
    )
  } else if (tool === 'Claude Code' && candidates.some((c) => c.root.global)) {
    candidates = candidates.filter((c) => c.root.global)
  }
  if (candidates.some((c) => c.file.issue)) return uncertain('文件或调用条件有异常')
  if (new Set(candidates.map(sourceOf)).size > 1) {
    if (tool === 'OpenCode') return uncertain('同一目录中有多个同名定义')
    return { tool, state: 'multiple', reason: '可能同时列出多个同名技能' }
  }
  const best = candidates[0]
  if (best.root.kind === 'legacy') return uncertain('来自 .codex/skills，需核对客户端版本')
  if (tool === 'Codex' && best.file.name !== best.key) return uncertain('文件头名称与目录名不同或缺失')
  const reason =
    tool === 'OpenCode'
      ? best.root.kind === 'native'
        ? best.root.global
          ? '全局专属目录优先'
          : '项目专属目录优先'
        : best.root.kind === 'agents'
        ? '读取 .agents 兼容目录'
        : '读取 .claude 兼容目录'
      : tool === 'Codex'
      ? '读取 .agents 共享目录'
      : best.root.global
      ? '个人目录优先'
      : '读取项目目录'
  return { tool, state: 'expected', source: sourceOf(best), reason }
}

function group(values: Candidate[], project?: string): LibraryItem[] {
  // Merge aliases by physical target and competing definitions by ID. Project
  // contexts stay separate, even when two unrelated projects use identical IDs.
  const buckets = new Set<Set<Candidate>>()
  const keys = new Map<string, Set<Candidate>>()
  const keyOf = (v: Candidate) => [
    'id:' + v.key,
    ...(v.file.fingerprint ? ['file:' + v.file.target] : []),
    ...(v.entry.tools.includes('Codex') && v.file.name ? ['codex:' + v.file.name] : []),
  ]
  for (const item of values) {
    const ids = keyOf(item)
    const bucket = keys.get(ids[0]) ?? keys.get(ids[1]) ?? new Set<Candidate>()
    for (const key of ids) {
      const previous = keys.get(key)
      if (previous && previous !== bucket) {
        for (const member of previous) {
          bucket.add(member)
          for (const id of keyOf(member)) keys.set(id, bucket)
        }
        buckets.delete(previous)
      }
      keys.set(key, bucket)
    }
    bucket.add(item)
    buckets.add(bucket)
  }
  const items: LibraryItem[] = []
  for (const bucket of buckets) {
    const rows = [...bucket]
    if (project && rows.every((row) => row.root.global)) continue
    const aliases = [...new Set(rows.map((row) => row.key))].sort()
    const skillID = aliases[0]
    const byFile = new Map<string, SkillFile>()
    for (const { file, entry } of rows) {
      const saved: SkillFile = byFile.get(file.target) ?? { ...file, entries: [] }
      saved.entries.push(entry)
      byFile.set(file.target, saved)
    }
    const files = [...byFile.values()]
    const routes = allTools
      .map((tool) => visibility(tool, rows, files))
      .filter((r): r is Visibility => !!r)
    const distinct = new Set(files.map((f) => f.fingerprint).filter(Boolean))
    const status =
      distinct.size > 1
        ? 'conflict'
        : files.some((f) => f.issue)
        ? 'problem'
        : files.length > 1
        ? 'duplicate'
        : routes.some((r) => r.state === 'unknown')
        ? 'problem'
        : rows.length > 1 || routes.filter((r) => r.state === 'expected').length > 1
        ? 'shared'
        : 'normal'
    items.push({
      id: JSON.stringify([project ?? '', skillID]),
      skillID,
      aliases,
      project,
      files,
      routes,
      status,
    })
  }
  return items
}

export function scanLibrary({ home, projects, configHome, claudeHome, codexHome }: Options): Library {
  const notices: Notice[] = []
  const cache = new Map<string, Candidate['file']>()
  const absolute = (dir: string | undefined, fallback: string) =>
    dir && isAbsolute(dir) ? dir : fallback
  const roots: Root[] = []
  const add = (kind: Kind, path: string) =>
    roots.push({ kind, path, global: true, inRepository: true, depth: 0 })
  try {
    home = realpathSync(home)
  } catch {
    /* The individual roots below report access errors. */
  }
  add('native', join(absolute(configHome, join(home, '.config')), 'opencode', 'skills'))
  add('agents', join(home, '.agents/skills'))
  add('claude', join(absolute(claudeHome, join(home, '.claude')), 'skills'))
  add('legacy', join(absolute(codexHome, join(home, '.codex')), 'skills'))
  const globals = roots.flatMap((root) =>
    collect(root, cache, (path, message) => notices.push({ path, message }))
  )
  const items = group(globals)
  for (const project of new Set(projects)) {
    const warn = (path: string, message: string) => notices.push({ project, path, message })
    const ancestors: string[] = []
    let boundary = -1
    try {
      if (!isAbsolute(project) || !statSync(project).isDirectory()) {
        warn(project, '项目目录不可用')
        continue
      }
      // Probe the directory itself to distinguish denied access from a project with zero skills.
      const dir = realpathSync(project)
      for (let path = dir; ; path = dirname(path)) {
        if (boundary < 0 && lstatSync(join(path, '.git'), { throwIfNoEntry: false }))
          boundary = ancestors.length
        ancestors.push(path)
        if (path === dirname(path)) break
      }
    } catch (error) {
      warn(project, errorText(error))
      continue
    }
    const local: Candidate[] = []
    ancestors.forEach((dir, depth) => {
      for (const kind of ['native', 'agents', 'claude'] as const) {
        const path = join(dir, kind === 'native' ? '.opencode' : '.' + kind, 'skills')
        if (roots.some((r) => r.path === path)) continue
        local.push(
          ...collect(
            { kind, path, global: false, inRepository: depth <= Math.max(0, boundary), depth },
            cache,
            warn
          )
        )
      }
    })
    items.push(...group([...local, ...globals], project))
  }
  return { items, notices }
}
