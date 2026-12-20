import { randomUUID } from 'node:crypto'
import { readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  LabError,
  type Placement,
  type Receipt,
  type Review,
  type Selection,
  type Tool,
} from '../../protocol/index.ts'
import { scanLibrary } from '../library.ts'
import {
  changed,
  changes,
  clone,
  createParents,
  guard,
  identity,
  lockMetadata,
  parents,
  parseLock,
  prune,
  readLock,
  stat,
  tree,
  writeLock,
} from './files.ts'
import { History, type Journal, type Operation } from './history.ts'
import { validID, type Prepared } from './source.ts'

export interface Context {
  home: string
  configHome?: string
  claudeHome?: string
  codexHome?: string
  projects?: string[]
}
export interface Plan {
  context: Context
  unchecked?: string
  review: Review
  undo: boolean
  operation: Operation
  from: string | null
  to: string | null
  stamp: string
  input?: Prepared
  expected?: string
}

export function locations(
  context: Context,
  skill: string,
  project: string | undefined,
  pair: boolean,
  claude: boolean
) {
  guard(validID(skill) && !!(pair || claude), '安装名称或工具选择无效。')
  const base = project ?? context.home
  guard(
    isAbsolute(base) &&
      realpathSync(base) === base &&
      stat(base)?.isDirectory() &&
      dirname(base) !== base,
    '安装范围不存在或路径已经改变。'
  )
  guard(!project || project !== context.home, '请明确选择全局或具体项目，不能将用户主目录当作项目。')
  const agents = join(base, '.agents')
  const claudeRoot =
    !project && context.claudeHome && isAbsolute(context.claudeHome)
      ? context.claudeHome
      : join(base, '.claude')
  const secondary = join(claudeRoot, 'skills', skill)
  const folder = pair ? join(agents, 'skills', skill) : secondary
  const link = pair && claude ? secondary : undefined
  const lock = project ? join(base, 'skills-lock.json') : join(agents, '.skill-lock.json')
  guard(folder !== link, '目标目录重叠，无法创建链接。')
  return { folder, link, lock }
}

export function checkLink(link: string, folder: string) {
  guard(
    stat(link)?.isSymbolicLink() && readlinkSync(link) === linkText(link, folder),
    '共享链接已被更换或移除，操作已暂停。'
  )
}
const linkText = (link: string, folder: string) =>
  process.platform === 'win32' ? folder : relative(dirname(link), folder)
export function createLink(link: string, folder: string) {
  symlinkSync(linkText(link, folder), link, process.platform === 'win32' ? 'junction' : 'dir')
}

function describeChanges(before: Record<string, string> | undefined, after: Record<string, string>) {
  if (!before) return ''
  const { added, modified, removed } = changes(before, after)
  const items = [
    ...added.map((f) => `新增 ${f}`),
    ...modified.map((f) => `修改 ${f}`),
    ...removed.map((f) => `移除 ${f}`),
  ]
  if (!items.length) return '目录结构发生了变化。'
  const names = items.slice(0, 3).map((f) => (f.length > 56 ? f.slice(0, 25) + '…' + f.slice(-25) : f))
  return names.join('、') + (items.length > 3 ? `等 ${items.length} 项。` : '。')
}

export function inspect(p: Placement, expected?: string, fingerprints?: Record<string, string>) {
  const destinations = [p.folder, p.lock, ...(p.link ? [p.link] : [])]
  const ancestors = destinations.map((path) => parents(dirname(path)))
  const info = destinations.map((path) => {
    const s = stat(path)
    return s ? [s.dev, s.ino, s.mtimeMs] : null
  })
  if (expected) {
    const current = tree(p.folder)
    if (current.digest !== expected)
      throw new LabError(
        '技能文件已有本地修改。' +
          describeChanges(fingerprints, current.fingerprints) +
          '已保留改动，请核对后重试。'
      )
    if (p.link) checkLink(p.link, p.folder)
  } else
    guard(
      !stat(p.folder) && (!p.link || !stat(p.link)),
      '目标已有同名文件或链接。请更换安装名称，避免覆盖。'
    )
  return JSON.stringify([ancestors, info])
}

const serialize = (lock: unknown) => JSON.stringify(lock, null, 2) + '\n'
const labels = (r: Placement) => r.tools.join('、')

export function compatibleLock(op: Operation, current: string | null) {
  const { skill, project } = op.receipt
  const now = parseLock(current, !project)
  const expected = parseLock(op.installedLock, !project)
  guard(
    Object.hasOwn(now.skills, skill) && isDeepStrictEqual(now.skills[skill], expected.skills[skill]),
    '这项技能的锁记录已被其他工具修改，未覆盖现有记录。'
  )
  return now
}

export function checkScope(context: Context, placement: Placement, undo = false) {
  const { project, skill, folder, link, replacing } = placement
  const known = context.projects ?? []
  const projects = project ? [project, ...known] : known
  const library = scanLibrary({ ...context, projects })
  const matches = (id: string) => id.normalize().toLowerCase() === skill.normalize().toLowerCase()
  for (const item of library.items) {
    const sameScope =
      !project || !item.project || item.project === project || item.project.startsWith(project + sep)
    for (const file of item.files) {
      const others = file.entries.filter(
        (e) => !(undo || replacing) || ![folder, link].includes(dirname(e.path))
      )
      if (!others.length) continue
      guard(
        !file.target.startsWith(folder + sep),
        '其他工具或项目也链接到了这份技能。请先核对共享关系，避免影响已有入口。'
      )
      guard(
        undo || !sameScope || !(item.aliases.some(matches) || matches(file.name)),
        '发现其他来源的同名技能，请更换安装名称。现有文件不会被接管。'
      )
    }
  }
  return library.notices
    .map((n) => n.path)
    .sort()
    .join('\n')
}

export function planInstall(
  context: Context,
  history: History,
  selection: Selection,
  input: Prepared
): Plan {
  const { project, pair, claude } = selection
  const paths = locations(context, input.id, project, pair, claude)
  const tools: Tool[] = pair ? ['OpenCode', 'Codex'] : []
  if (claude) tools.push('Claude Code')
  const latest = history.latest(paths.folder)
  const previous = latest?.receipt.status === 'removed' ? undefined : latest
  const replacing = !!previous
  if (previous)
    guard(
      previous.receipt.status === 'installed' && previous.receipt.link === paths.link,
      '当前安装的共享范围不同，或有操作尚未完成。请先检查操作记录，或更换安装名称。'
    )
  const placement: Placement = {
    ...paths,
    skill: input.id,
    sourceName: selection.name,
    kind: input.kind,
    source: input.source,
    project,
    tools,
    bytes: input.content.bytes,
    count: input.content.files.length,
    digest: input.content.digest,
    commit: typeof input.entry.commit === 'string' ? input.entry.commit : undefined,
    replacing,
  }
  const stamp = inspectEffect(
    placement,
    paths.link,
    !!previous && !!paths.link,
    previous?.receipt.digest,
    previous?.fingerprints
  )
  const originalLock = readLock(paths.lock)
  const lock = previous ? compatibleLock(previous, originalLock) : parseLock(originalLock, !project)
  guard(
    replacing || !Object.hasOwn(lock.skills, input.id),
    '锁文件已有同名记录。请更换安装名称，原记录将保留。'
  )
  const warnings: string[] = []
  if (!pair) warnings.push('OpenCode 也可能读取 Claude Code 的技能目录。')
  const unchecked = checkScope(context, placement)
  if (unchecked) warnings.push('有部分位置未能检查，无法排除其他同名入口。')
  if (replacing) warnings.push('将替换由 SkillShelf 安装且未修改的上一版，保留完整备份供撤销。')
  if (input.local) {
    const source = input.local.path
    for (const path of [paths.folder, paths.link, paths.lock, history.folder].filter(
      (p): p is string => !!p
    ))
      guard(
        path !== source && !path.startsWith(source + sep) && !source.startsWith(path + sep),
        '安装位置与原始技能重叠，请选择其他范围。'
      )
  }
  if (input.content.files.some((f) => /\.(sh|js|mjs|py|ps1|command|exe)$/i.test(f)))
    warnings.push('包含脚本，安装过程不会运行它们。请在使用技能前审阅。')
  const sensitive = input.content.files.filter((file) => {
    const name = basename(file)
    return (
      /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.pypirc|id_(?:rsa|ed25519|ecdsa|dsa)|credentials\.json|.+\.(?:key|p12|pfx|pem))$/i.test(
        name
      ) && !/^\.env\.(?:example|sample|template)$/i.test(name)
    )
  })
  lock.skills[input.id] = input.entry
  const installedLock = serialize(lock)
  const receipt: Receipt = {
    ...placement,
    id: randomUUID(),
    created: new Date().toISOString(),
    status: 'applying',
    message: '正在安装',
  }
  const sibling = history.lastInScope(paths.lock)
  const operation: Operation = {
    receipt,
    originalLock,
    installedLock,
    fingerprints: input.content.fingerprints,
    priorDigest: previous?.receipt.digest,
    priorSource: previous
      ? { kind: previous.receipt.kind, source: previous.receipt.source, commit: previous.receipt.commit }
      : undefined,
    baseLock: sibling ? sibling.baseLock : originalLock,
    baseMetadata: sibling ? sibling.baseMetadata : lockMetadata(paths.lock),
    originalMetadata: lockMetadata(paths.lock),
    createdDirs: sibling?.createdDirs ?? [],
  }
  const review: Review = {
    ...placement,
    ticket: randomUUID(),
    lockExists: originalLock !== null,
    warnings,
    files: input.content.files,
    changes: previous
      ? changes(previous.fingerprints ?? tree(paths.folder).fingerprints, input.content.fingerprints)
      : undefined,
    sensitive,
  }
  return {
    context,
    expected: latest?.receipt.id,
    unchecked,
    review,
    undo: false,
    operation,
    from: originalLock,
    to: installedLock,
    stamp,
    input,
  }
}

export function planUndo(context: Context, history: History, id: string): Plan {
  const r = history.list().find((r) => r.id === id)
  guard(r?.status === 'installed', '该记录不可撤销。')
  const op = history.latest(r.folder)
  guard(op && op.receipt.id === r.id, '同一技能另有后续操作，请先撤销最新一次安装。')
  guard(!r.action || r.action === 'update', '请从维护记录中撤销这次变更。')
  const loc = locations(
    context,
    r.skill,
    r.project,
    r.tools.includes('Codex'),
    r.tools.includes('Claude Code')
  )
  guard(
    loc.folder === r.folder && loc.link === r.link && loc.lock === r.lock,
    '工具路径已变更，请先核对原安装位置。'
  )
  const stamp = inspect(r, r.digest, op.fingerprints)
  const unchecked = checkScope(context, r, true)
  const from = readLock(r.lock)
  const lock = compatibleLock(op, from)
  const original = parseLock(op.originalLock, !r.project)
  const prior = op.priorDigest ? tree(history.backup(id)) : undefined
  if (prior) {
    guard(prior.digest === op.priorDigest, '上一版备份变动，无法安全还原。')
    lock.skills[r.skill] = original.skills[r.skill]
  } else delete lock.skills[r.skill]
  // Preserve unrelated entries, even if another skill was installed after this one.
  const to = isDeepStrictEqual(lock, original)
    ? op.originalLock
    : isDeepStrictEqual(lock, parseLock(op.baseLock, !r.project))
    ? op.baseLock
    : serialize(lock)
  const current = tree(r.folder)
  const review: Review = {
    ...r,
    count: prior?.files.length ?? r.count,
    bytes: prior?.bytes ?? r.bytes,
    digest: prior?.digest ?? r.digest,
    ...op.priorSource,
    commit: prior ? op.priorSource?.commit : r.commit,
    ticket: randomUUID(),
    lockExists: true,
    warnings: unchecked ? ['有部分位置未能检查，无法排除其他共享入口。'] : [],
    files: (prior ?? current).files,
    changes: prior ? changes(current.fingerprints, prior.fingerprints) : undefined,
  }
  return { context, expected: id, unchecked, review, undo: true, operation: op, from, to, stamp }
}

export function verifyPaths(context: Context, r: Receipt) {
  const paths = locations(
    context,
    r.skill,
    r.project,
    r.tools.includes('Codex'),
    r.tools.includes('Claude Code')
  )
  guard(
    paths.folder === r.folder && paths.link === r.link && paths.lock === r.lock,
    '工具目录已变化，请核对原安装位置。'
  )
  return r.action === 'unlink' ? locations(context, r.skill, r.project, true, true).link : r.link
}

export function anchor(context: Context, r: Receipt) {
  const folder = r.project ?? context.home
  const s = stat(folder)
  guard(s && s.isDirectory(), changed)
  return `${s.dev}:${s.ino}`
}

export function effects(r: Receipt, prior: string | undefined, undo: boolean) {
  const linkOnly = r.action === 'unlink' || r.action === 'share'
  const before = r.action === 'remove' || linkOnly ? r.digest : prior
  const after = r.action === 'remove' ? undefined : r.digest
  const beforeLink = r.action === 'unlink' || (r.action !== 'share' && !!before && !!r.link)
  const afterLink = !!after && !!r.link
  return undo
    ? { before: after, after: before, beforeLink: afterLink, afterLink: beforeLink, linkOnly }
    : { before, after, beforeLink, afterLink, linkOnly }
}

export function inspectEffect(
  r: Placement,
  link: string | undefined,
  linked: boolean,
  digest?: string,
  fingerprints?: Record<string, string>
) {
  if (link && !linked) {
    const base = parents(dirname(link))
    guard(!stat(link), '目标已有同名文件或链接，请先核对共享位置。')
    return JSON.stringify([base, inspect({ ...r, link: undefined }, digest, fingerprints)])
  }
  return inspect({ ...r, link: linked ? link : undefined }, digest, fingerprints)
}

// Stage next to the destination so every rename stays on one filesystem. Check
// each postcondition, and roll back only artifacts we can still identify.
export function commit(plan: Plan, history: History): Receipt {
  const { operation: op, undo, input, from, to } = plan
  const r = op.receipt
  const { before: old, after: next, beforeLink, afterLink, linkOnly } = effects(r, op.priorDigest, undo)
  const link = verifyPaths(plan.context, r)
  const backup = history.backup(r.id)
  const parent = dirname(r.folder)
  const token = randomUUID()
  const stage = join(parent, `.skillshelf-new-${token}`)
  const saved = join(parent, `.skillshelf-old-${token}`)
  const before = undo ? op : history.latest(r.folder)
  guard(history.latest(r.folder)?.receipt.id === plan.expected, changed)
  const currentStamp = inspectEffect(r, link, beforeLink, old, before?.fingerprints)
  guard(readLock(r.lock) === from, '预览后锁文件发生变化。请重新预览，已有记录未被覆盖。')
  guard(currentStamp === plan.stamp, changed)
  const maintenance = plan.review.maintenance
  const scope = maintenance
    ? checkScope(
        plan.context,
        { ...r, link, replacing: !!old },
        maintenance === 'remove' || maintenance === 'unlink'
      )
    : checkScope(plan.context, r, undo)
  guard(scope === plan.unchecked, changed)
  if (input?.local) {
    const original = join(input.local.path, 'SKILL.md')
    guard(
      realpathSync(input.local.path) === input.local.path &&
        (!input.local.entries ||
          input.local.entries.every((entry) => realpathSync(entry) === original)) &&
        tree(input.local.path).digest === input.local.digest,
      '原始技能已变更，请重新预览。'
    )
  }
  if (input) {
    guard(tree(input.folder).digest === r.digest, changed)
    r.created = new Date().toISOString()
  }
  const created: string[] = []
  const journal: Journal = {
    token,
    owner: process.pid,
    oldID: identity(r.folder),
    undo,
    before: old,
    after: next,
    beforeLink,
    afterLink,
    from,
    fromMetadata: lockMetadata(r.lock),
    to,
    created,
    phase: '准备文件',
    anchor: anchor(plan.context, r),
  }
  op.journal = journal
  r.status = undo ? 'undoing' : 'applying'
  r.message = undo ? '正在撤销' : '正在写入'
  history.save(op, { expected: plan.expected })
  function checkpoint(phase: string) {
    journal.phase = phase
    r.message = phase
    history.save(op)
  }
  let moved = false,
    placed = false,
    changedLink = false,
    changedLock = false
  let step = '准备文件'
  try {
    if (!undo && old && !linkOnly) clone(r.folder, backup, old)
    for (const path of [r.folder, afterLink ? link : undefined, r.lock])
      if (path) createParents(dirname(path), created)
    op.createdDirs = [...new Set([...op.createdDirs, ...created])]
    checkpoint('已核对备份和目标目录')
    if (next && !linkOnly) {
      clone(undo ? backup : input!.folder, stage, next)
      journal.newID = identity(stage)
      checkpoint('已准备新技能')
    }
    inspectEffect(r, link, beforeLink, old)
    guard(readLock(r.lock) === from, changed)
    step = '写入技能文件'
    if (old && !linkOnly) {
      renameSync(r.folder, saved)
      moved = true
      guard(tree(saved).digest === old, changed)
      checkpoint('已暂存原技能')
    }
    if (next && !linkOnly) {
      guard(!stat(r.folder), changed)
      renameSync(stage, r.folder)
      placed = true
      checkpoint('已写入技能文件')
    }
    if (link && beforeLink !== afterLink) {
      step = '处理 Claude Code 共享链接'
      parents(dirname(link))
      if (beforeLink) {
        checkLink(link, r.folder)
        unlinkSync(link)
      } else createLink(link, r.folder)
      changedLink = true
      checkpoint(afterLink ? '已添加共享链接' : '已解除共享链接')
    }
    step = '写入锁文件'
    if (from !== to) {
      // A merged lock is a new document. Apply saved metadata only to an exact restoration.
      const metadata =
        undo && to === op.originalLock
          ? op.originalMetadata
          : to === op.baseLock
          ? op.baseMetadata
          : undefined
      writeLock(r.lock, from, to, metadata)
      changedLock = true
      checkpoint('已写入来源记录')
    }
    step = '核对安装结果'
    inspectEffect(r, link, afterLink, next)
    guard(readLock(r.lock) === to, changed)
    if (afterLink && link) guard(realpathSync(link) === r.folder, 'Claude Code 入口核对失败。')
    if (moved) guard(tree(saved).digest === old, changed)
    r.status = undo ? 'undone' : r.action === 'remove' ? 'removed' : 'installed'
    r.message = plan.review.maintenance
      ? {
          remove: '已移除技能并保留备份',
          restore: '已从备份还原技能',
          unlink: '已解除 Claude Code 共享',
          share: '已添加 Claude Code 共享',
          recover: '已恢复',
        }[plan.review.maintenance]
      : undo
      ? r.replacing
        ? '已恢复上一版'
        : '已撤销安装'
      : `已核对 ${labels(r)} 的文件入口`
    delete op.journal
    history.save(op)
  } catch (error) {
    const failures: string[] = []
    const restore = (label: string, fn: () => void) => {
      try {
        fn()
      } catch {
        failures.push(label)
      }
    }
    if (changedLock) restore('锁文件', () => writeLock(r.lock, to, from, journal.fromMetadata))
    if (changedLink && link)
      restore('Claude Code 链接', () => {
        parents(dirname(link))
        if (beforeLink) createLink(link, r.folder)
        else {
          checkLink(link, r.folder)
          unlinkSync(link)
        }
      })
    if (placed)
      restore('新技能文件', () => {
        parents(parent)
        guard(tree(r.folder).digest === next, changed)
        renameSync(r.folder, stage)
      })
    if (moved)
      restore('原技能文件', () => {
        parents(parent)
        guard(!stat(r.folder), changed)
        renameSync(saved, r.folder)
      })
    if (next && !linkOnly)
      restore('暂存目录', () => {
        parents(parent)
        if (stat(stage)) {
          guard(tree(stage).digest === next, changed)
          rmSync(stage, { recursive: true })
        }
      })
    prune(created)
    if (failures.length) op.journal = journal
    else delete op.journal
    r.status = failures.length
      ? 'partial'
      : undo
      ? r.action === 'remove'
        ? 'removed'
        : 'installed'
      : 'failed'
    r.message =
      `${step}失败。` +
      (failures.length ? `请保留现场，检查${failures.join('、')}。` : '已恢复操作前状态。')
    history.save(op)
    throw new LabError(r.message + (error instanceof LabError ? error.message : ''))
  }
  if (moved) {
    try {
      if (tree(saved).digest === old) rmSync(saved, { recursive: true })
    } catch {
      /* Do not touch a changed or busy folder. */
    }
  }
  if (!next || (beforeLink && !afterLink))
    prune(
      op.createdDirs.filter((d) =>
        [r.folder, link, r.lock].some((path) => path && path.startsWith(d + sep))
      )
    )
  return r
}
