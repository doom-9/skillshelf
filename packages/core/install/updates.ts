import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Receipt, Selection, UpdateCheck } from '../../protocol/index.ts'
import { changes, guard, parents, parseLock, tree } from './files.ts'
import type { History } from './history.ts'
import { current } from './maintenance.ts'
import type { createSources } from './source.ts'
import { planInstall, verifyPaths, type Context } from './transaction.ts'

type Sources = Pick<ReturnType<typeof createSources>, 'load' | 'prepare' | 'clear'>

function selection(r: Receipt, name: string): Selection {
  return {
    scope: r.project ? 'project' : 'global',
    project: r.project,
    pair: r.tools.includes('Codex'),
    claude: r.tools.includes('Claude Code'),
    name,
    rename: name === r.skill ? undefined : r.skill,
  }
}

// Resolve only the repository saved with this receipt. Local sources never use the network.
async function snapshot(context: Context, history: History, sources: Sources, id: string) {
  const op = current(history, id),
    r = op.receipt
  guard(r.status === 'installed' && r.kind === 'github', '本地技能没有可检查的远程版本。')
  verifyPaths(context, r)
  parents(dirname(r.folder), false)
  const catalog = await sources.load({ kind: 'github', location: r.source })
  const lock = parseLock(op.installedLock, !r.project).skills[r.skill]
  // Version 0.3 did not save the original name when installing a renamed skill.
  const path =
    typeof lock?.skillPath === 'string' ? lock.skillPath.replace(/\/SKILL\.md$/, '') : undefined
  const name = r.sourceName ?? catalog.choices.find((c) => path && c.path === path)?.name ?? r.skill
  guard(
    catalog.choices.some((c) => c.name === name && !c.ambiguous),
    '仓库中的原技能已移动、改名或有同名项，请重新选择来源。'
  )
  const target = selection(r, name)
  const input = await sources.prepare(target)
  guard(
    input.kind === 'github' && input.source === r.source && input.id === r.skill,
    '远程来源或安装名称不匹配，已停止。'
  )
  return { op, r, input, target }
}

export async function checkUpdate(context: Context, history: History, sources: Sources, id: string) {
  try {
    const { op, r, input } = await snapshot(context, history, sources, id)
    const local = tree(r.folder)
    const before = op.fingerprints ?? local.fingerprints
    const result: UpdateCheck = {
      operation: id,
      checked: new Date().toISOString(),
      digest: input.content.digest,
      commit: typeof input.entry.commit === 'string' ? input.entry.commit : undefined,
      available: input.content.digest !== r.digest,
      edited: local.digest !== r.digest,
      changes: changes(before, input.content.fingerprints),
      localChanges: changes(before, local.fingerprints),
    }
    history.remember(result)
    return result
  } catch (error) {
    const last = history.checks().find((c) => c.operation === id)
    if (last) history.remember({ ...last, stale: true })
    throw error
  } finally {
    await sources.clear()
  }
}

export async function previewUpdate(
  context: Context,
  history: History,
  sources: Sources,
  id: string,
  digest: string,
  rename?: string
) {
  const check = history.checks().find((c) => c.operation === id)
  guard(
    check && !check.stale && check.digest === digest && (check.available || check.edited),
    '请重新检查远程版本。'
  )
  const { r, input, target } = await snapshot(context, history, sources, id)
  guard(input.content.digest === digest, '检查后远程内容已变化，请重新检查更新。')
  const alias = rename?.trim()
  if (alias) {
    guard(alias !== r.skill, '请输入不同的名称，保留本地版本。')
    target.rename = alias
  } else guard(!check.edited && check.available, '本地已有编辑，请保留本地版本或另存新版。')
  const staged = alias ? await sources.prepare(target) : input
  const plan = planInstall(context, history, target, staged)
  if (alias) guard(!plan.review.replacing && staged.id !== r.skill, '另存名称已被使用，请换一个名称。')
  else {
    guard(plan.expected === id && plan.review.replacing, '当前版本已改变，请重新检查。')
    plan.operation.receipt.action = plan.review.action = 'update'
  }
  const read = (folder: string) => readFileSync(join(folder, 'SKILL.md'), 'utf8').slice(0, 24000)
  plan.review.comparison = { local: read(r.folder), remote: read(staged.folder) }
  return plan
}
