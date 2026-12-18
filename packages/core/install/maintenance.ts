import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Receipt, Review } from '../../protocol/index.ts'
import { guard, lockMetadata, parseLock, readLock, tree } from './files.ts'
import { History, type Operation } from './history.ts'
import {
  checkScope,
  compatibleLock,
  effects,
  inspectEffect,
  locations,
  planUndo,
  verifyPaths,
  type Context,
  type Plan,
} from './transaction.ts'

export function current(history: History, id: string) {
  const op = history.get(id)
  guard(
    history.latest(op.receipt.folder)?.receipt.id === id,
    '同一技能另有后续操作，请先撤销最新一次操作。'
  )
  return op
}

// Only change this ID in the current lock. Restore the original formatting when possible.
function removalLock(op: Operation, from: string | null, restore: boolean) {
  const { skill, project } = op.receipt
  if (restore) {
    const lock = parseLock(from, !project)
    guard(!Object.hasOwn(lock.skills, skill), '已有同名来源记录，未还原技能。')
    const original = parseLock(op.originalLock, !project)
    guard(Object.hasOwn(original.skills, skill), '备份缺少该技能的来源记录。')
    lock.skills[skill] = original.skills[skill]
    return isDeepStrictEqual(lock, original) ? op.originalLock : JSON.stringify(lock, null, 2) + '\n'
  }
  const lock = compatibleLock(op, from)
  delete lock.skills[skill]
  return isDeepStrictEqual(lock, parseLock(op.baseLock, !project))
    ? op.baseLock
    : JSON.stringify(lock, null, 2) + '\n'
}

export function planMaintenance(
  context: Context,
  history: History,
  id: string,
  action: 'remove' | 'share' | 'unlink' | 'undo'
): Plan {
  const existing = history.get(id)
  const previous = existing.receipt
  const undo = action === 'undo'
  if (undo && (!previous.action || previous.action === 'update')) return planUndo(context, history, id)
  guard(
    previous.status === 'installed' || (undo && previous.status === 'removed'),
    '该记录不可撤销或维护。'
  )
  guard(history.latest(previous.folder)?.receipt.id === id, '同一技能另有后续操作，请先处理最新记录。')
  verifyPaths(context, previous)
  const op: Operation = undo
    ? existing
    : {
        ...existing,
        priorDigest: undefined,
        priorSource: undefined,
        receipt: {
          ...previous,
          id: randomUUID(),
          action,
          replacing: false,
          status: 'applying',
          created: new Date().toISOString(),
          message: '正在准备维护',
        },
      }
  const r: Receipt = op.receipt
  if (action === 'share') {
    guard(!r.link && r.tools.includes('Codex'), '仅支持为共享目录添加 Claude Code 链接。')
    r.tools = ['OpenCode', 'Codex', 'Claude Code']
    r.link = locations(context, r.skill, r.project, true, true).link
  } else if (action === 'unlink') {
    guard(r.link && r.tools.includes('Codex'), '该技能没有可单独解除的 Claude Code 链接。')
    r.tools = ['OpenCode', 'Codex']
    delete r.link
  } else guard(action === 'remove' || undo, '请选择有效的维护操作。')
  const link = verifyPaths(context, r)
  const effect = effects(r, op.priorDigest, undo)
  const maintenance = effect.linkOnly
    ? effect.afterLink
      ? 'share'
      : 'unlink'
    : undo
    ? 'restore'
    : 'remove'
  const stamp = inspectEffect(r, link, effect.beforeLink, effect.before, op.fingerprints)
  const from = readLock(r.lock)
  let to = from
  if (effect.linkOnly) compatibleLock(op, from)
  else to = removalLock(op, from, undo)
  if (!undo) {
    op.originalLock = from
    op.originalMetadata = lockMetadata(r.lock)
  }
  const payload = tree(maintenance === 'restore' ? history.backup(id) : r.folder)
  guard(payload.digest === r.digest, '备份或本地文件已变化，停止操作。')
  const unchecked = checkScope(
    context,
    { ...r, link, replacing: !!effect.before },
    maintenance === 'remove' || maintenance === 'unlink'
  )
  const warnings: string[] = []
  if (unchecked) warnings.push('有位置无法检查，其他项目可能仍在使用这份技能。')
  if (!r.tools.includes('Codex')) warnings.push('OpenCode 也可能读取这份 Claude Code 技能。')
  const review: Review = {
    ...r,
    link,
    maintenance,
    tools: effect.linkOnly ? ['OpenCode', 'Codex', 'Claude Code'] : r.tools,
    ticket: randomUUID(),
    lockExists: from !== null,
    files: payload.files,
    warnings,
  }
  return { context, expected: id, operation: op, undo, from, to, stamp, review, unchecked }
}
