import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SkillSource } from 'skills'
import {
  LabError,
  type Catalog,
  type DiscoveryDetail,
  type ImportSource,
  type Selection,
} from '../../protocol/index.ts'
import { guard, parseLock, readLock, stat, tree } from './files.ts'

function github(raw: string) {
  const match = /^(?:https:\/\/github\.com\/)?([a-z0-9-]+)\/([a-z0-9_.-]+)\/?$/i.exec(raw.trim())
  const repo = match?.[2].replace(/\.git$/i, '')
  guard(
    match && repo && !['.', '..'].includes(repo),
    '请输入公开的 GitHub 仓库首页地址，例如 https://github.com/vercel-labs/agent-skills。'
  )
  return `${match[1]}/${repo}`
}

export function validID(value: string) {
  return (
    /^[\p{Letter}\p{Number}_-][\p{Letter}\p{Mark}\p{Number}_.-]*$/u.test(value) &&
    !['__proto__', 'constructor', 'prototype'].includes(value) &&
    Buffer.byteLength(value) <= 200
  )
}

export function validListing(repository: string, name: string) {
  return (
    typeof repository === 'string' &&
    typeof name === 'string' &&
    validID(name) &&
    /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(repository) &&
    !/\/(?:\.|\.\.)$|\.git$/i.test(repository)
  )
}

export interface Prepared {
  id: string
  kind: ImportSource['kind']
  source: string
  folder: string
  local?: { path: string; digest: string; entries?: string[] }
  entry: Record<string, unknown>
  content: ReturnType<typeof tree>
}

// All SDK writes go to a private scratch home, including global lock generation.
// Only the reviewed snapshot is ever copied to the user's actual project.
export function createSources() {
  const work = mkdtempSync(join(realpathSync(tmpdir()), 'skillshelf-stage-'))
  const home = join(work, 'home'),
    project = join(work, 'project')
  Object.assign(process.env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    CLAUDE_CONFIG_DIR: join(home, '.claude'),
    CODEX_HOME: join(home, '.codex'),
    DO_NOT_TRACK: '1',
    DISABLE_TELEMETRY: '1',
    GIT_TERMINAL_PROMPT: '0',
    PATH: '',
  })
  let source: SkillSource | undefined, catalog: Catalog | undefined
  function reset() {
    for (const dir of [home, project]) {
      rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { mode: 0o700 })
    }
  }
  async function clear() {
    const old = source
    source = undefined
    catalog = undefined
    await old?.dispose()
    reset()
  }
  async function load(input: ImportSource): Promise<Catalog> {
    await clear()
    guard(
      input && ['local', 'github'].includes(input.kind) && typeof input.location === 'string',
      '请选择技能来源。'
    )
    const { kind } = input
    let location: string
    if (kind === 'local') {
      guard(isAbsolute(input.location) && !input.location.includes('\0'), '请选择本地文件夹。')
      const selected = realpathSync(input.location)
      location = basename(selected) === 'SKILL.md' ? dirname(selected) : selected
      guard(stat(location)?.isDirectory(), '请选择包含 SKILL.md 的文件夹。')
    } else location = github(input.location)
    const sdk = await import('skills')
    try {
      const options = { cwd: project, signal: AbortSignal.timeout(45000) }
      try {
        source = await sdk.resolveSource(location, options)
      } catch (error) {
        // When GitHub's anonymous tree API is exhausted the SDK tries the Git CLI.
        // Use its bounded archive reader with GitHub's public default-branch archive.
        if (kind !== 'github' || (error as { code?: string }).code !== 'SKILLS_GIT_CLONE_FAILED')
          throw error
        source = await sdk.resolveSource(`https://codeload.github.com/${location}/tar.gz/HEAD`, options)
      }
    } catch (error) {
      if ((error as { code?: string }).code === 'SKILLS_NO_VALID_SKILLS')
        throw new LabError('没有发现可用技能。请检查 SKILL.md 中的 name 和 description。')
      throw new LabError(
        kind === 'local'
          ? '无法读取本地技能。请检查文件夹权限和技能说明。'
          : '无法下载公开仓库。请检查网络、仓库地址和公开权限后重试，或选择本地文件夹。'
      )
    }
    guard(source.skills.length > 0, '没有找到可安装的技能。')
    const choices = source.skills.map((s) => ({
      name: s.name,
      description: s.description.slice(0, 1000),
      path: s.path ?? '.',
      ambiguous: !!s.duplicates?.length,
    }))
    catalog = { kind, location, choices }
    return catalog
  }

  async function prepare(selection: Selection): Promise<Prepared> {
    guard(catalog && source, '来源已过期，请重新读取。')
    const choice = catalog.choices.find((s) => s.name === selection.name)
    guard(choice && !choice.ambiguous, '有多个同名来源，或未找到所选技能。请选择更具体的文件夹。')
    const rename = selection.rename?.trim()
    if (rename)
      guard(
        /^[a-z0-9][a-z0-9._-]{0,63}$/.test(rename) && validID(rename),
        '新名称需以小写字母或数字开头，最多 64 位，可包含 .、_ 和 -。'
      )
    const { kind, location } = catalog
    let local: Prepared['local']
    if (kind === 'local') {
      const path = resolve(location, choice.path)
      guard(
        (path === location || path.startsWith(location + sep)) && realpathSync(path) === path,
        '技能来源越过了所选文件夹。'
      )
      local = { path, digest: tree(path).digest }
    }
    reset()
    const agents = [
      ...(selection.pair ? ['opencode', 'codex'] : []),
      ...(selection.claude ? ['claude-code'] : []),
    ]
    guard(agents.length, '请至少选择一组工具。')
    const global = !selection.project
    const sdk = await import('skills')
    let result
    try {
      result = await sdk.installSkills(source, {
        cwd: project,
        scope: global ? 'global' : 'project',
        agents,
        skills: [choice.name],
        rename: rename ? { [choice.name]: rename } : undefined,
        mode: selection.pair ? 'symlink' : 'copy',
        gitignore: false,
        telemetry: false,
        lockfile: true,
        duplicates: 'error',
        symlinks: 'reject',
        signal: AbortSignal.timeout(45000),
      })
    } catch (error) {
      const code = (error as { code?: string }).code
      if (code === 'SKILLS_SKILL_CONTAINS_SYMLINKS') throw new LabError('来源中包含链接，无法安全导入。')
      throw new LabError('无法准备所选技能。请检查名称、仓库内容和网络后重试。')
    }
    guard(
      !result.failed.length && !result.skipped.length && result.installed.length === agents.length,
      '部分工具无法准备安装，目标目录未更改。'
    )
    const folder = result.installed[0].path
    const id = basename(folder)
    guard(
      validID(id) &&
        folder === join(global ? home : project, selection.pair ? '.agents' : '.claude', 'skills', id),
      '技能名称或安装位置无效。请另取一个安装名称。'
    )
    const lockPath = global ? join(home, '.agents/.skill-lock.json') : join(project, 'skills-lock.json')
    const lock = parseLock(readLock(lockPath), global)
    const entry = lock.skills[id] ?? lock.skills[choice.name]
    guard(entry && Object.keys(lock.skills).length === 1, '暂存结果缺少唯一的技能来源记录。')
    if (kind === 'local') {
      entry.source = selection.project
        ? relative(selection.project, location).split(sep).join('/') || '.'
        : location
      if (global) entry.sourceUrl = location
    } else if (source.source.type === 'download') {
      // Keep the original repository identity for future updates. No synthetic commit hash.
      entry.source = location
      entry.sourceType = 'github'
      if (global) entry.sourceUrl = `https://github.com/${location}.git`
      else delete entry.sourceUrl
    }
    const content = tree(folder)
    guard(stat(join(folder, 'SKILL.md'))!.size <= 1024 * 1024, 'SKILL.md 超过技能库的 1 MB 读取上限。')
    return { id, kind, source: location, folder, entry, content, local }
  }
  // Read the exact skill from the SDK's private copy. Never run or render remote code.
  async function inspect(repository: string, name: string): Promise<DiscoveryDetail> {
    guard(validListing(repository, name), '技能或仓库地址无效，请重新搜索。')
    const response = await load({ kind: 'github', location: repository })
    const matches = response.choices.filter((c) => c.name === name)
    guard(
      matches.length === 1 && !matches[0].ambiguous,
      '仓库中的技能已改名、移除或存在同名项，无法确认来源。请重新搜索。'
    )
    const staged = await prepare({ scope: 'project', project, pair: true, claude: false, name })
    const raw = readFileSync(join(staged.folder, 'SKILL.md'), 'utf8')
    const body = raw.replace(/^\uFEFF?---\s*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '').trim()
    const characters = [...body]
    return {
      repository,
      name,
      description: matches[0].description,
      path: matches[0].path,
      instructions: characters.slice(0, 24000).join(''),
      truncated: characters.length > 24000,
      count: staged.content.files.length,
      bytes: staged.content.bytes,
      digest: staged.content.digest,
    }
  }
  return {
    load,
    inspect,
    prepare,
    clear,
    async close() {
      try {
        await source?.dispose()
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
    },
  }
}
