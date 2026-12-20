import { randomUUID } from 'node:crypto'
import { renameSync, rmSync, unlinkSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { type Review } from '../../protocol/index.ts'
import {
  changed,
  guard,
  identity,
  lockMetadata,
  parents,
  prune,
  readLock,
  stat,
  tree,
  writeLock,
} from './files.ts'
import type { History } from './history.ts'
import { current } from './maintenance.ts'
import {
  anchor,
  checkLink,
  checkScope,
  createLink,
  effects,
  inspectEffect,
  verifyPaths,
  type Context,
} from './transaction.ts'

function running(pid: number) {
  if (pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

// A checkpoint may lag a rename. Determine progress from the actual on-disk state.
export function planRecovery(context: Context, history: History, id: string) {
  const op = current(history, id),
    r = op.receipt,
    j = op.journal
  guard(
    j && ['partial', 'applying', 'undoing'].includes(r.status),
    '记录中缺少可核对的恢复信息，请保留文件并手动核对。'
  )
  guard(!running(j.owner), '其他窗口正在执行这次操作，请稍后再试。')
  guard(
    /^[0-9a-f-]{36}$/.test(j.token) && anchor(context, r) === j.anchor,
    '项目已移动或被替换，无法自动恢复。'
  )
  const link = verifyPaths(context, r),
    parent = dirname(r.folder)
  const paths = [r.folder, r.lock, ...(link ? [link] : [])]
  const roots = paths.map((path) => parents(dirname(path)))
  const saved = join(parent, `.skillshelf-old-${j.token}`),
    stage = join(parent, `.skillshelf-new-${j.token}`)
  const { before, after, beforeLink, afterLink, linkOnly } = effects(r, op.priorDigest, j.undo)
  guard(
    before === j.before && after === j.after && beforeLink === j.beforeLink && afterLink === j.afterLink,
    changed
  )
  const oldSaved = !!stat(saved),
    staged = !!stat(stage),
    present = !!stat(r.folder)
  const replacing = present && !linkOnly && identity(r.folder) === j.newID
  const conflict = '中断后技能文件有修改或被替换，已保留现状。请先核对文件。'
  if (oldSaved)
    guard(!linkOnly && before && identity(saved) === j.oldID && tree(saved).digest === before, conflict)
  if (staged)
    guard(
      !linkOnly &&
        after &&
        !replacing &&
        (!j.newID || identity(stage) === j.newID) &&
        tree(stage).digest === after,
      conflict
    )
  if (present) {
    if (replacing) guard(after && tree(r.folder).digest === after, conflict)
    else
      guard(
        before && !oldSaved && identity(r.folder) === j.oldID && tree(r.folder).digest === before,
        conflict
      )
  }
  guard(!before || oldSaved || (present && !replacing), conflict)
  const linked = !!link && !!stat(link)
  if (linked && link) checkLink(link, r.folder)
  guard(linked === beforeLink || linked === afterLink, '共享链接已变化，请先核对。')
  const lock = readLock(r.lock)
  guard(lock === j.from || lock === j.to, '中断后来源记录已被修改，已保留现有内容。')
  const unchecked = checkScope(context, { ...r, link }, true)
  const progress = [
    `最近进度 · ${j.phase}`,
    replacing
      ? '已写入新技能，将移除这份副本'
      : oldSaved
      ? '原技能已暂存，将放回原位置'
      : '技能文件仍在操作前的位置',
  ]
  if (oldSaved && replacing) progress.push('将放回原技能文件')
  if (link)
    progress.push(
      linked === beforeLink
        ? '共享链接无需更改'
        : linked
        ? '将移除本次新增的链接'
        : '将还原 Claude Code 链接'
    )
  progress.push(lock === j.from ? '来源记录无需更改' : '将还原原来的来源记录')
  if (staged) progress.push('将清理已核对的暂存副本')
  const stamp = JSON.stringify([
    op,
    lock === j.from,
    lockMetadata(r.lock),
    roots,
    paths.map(identity),
    identity(stage),
    identity(saved),
    unchecked,
  ])
  const review: Review = {
    ...r,
    maintenance: 'recover',
    link,
    ticket: randomUUID(),
    files: [],
    lockExists: lock !== null,
    progress,
    warnings: unchecked ? ['部分位置未能检查，请先确认其他工具没有依赖这些文件。'] : [],
  }
  return {
    review,
    op,
    context,
    stamp,
    oldSaved,
    staged,
    replacing,
    linked,
    link,
    saved,
    stage,
    lock,
    paths,
  }
}

export function recover(plan: ReturnType<typeof planRecovery>, history: History) {
  const now = planRecovery(plan.context, history, plan.op.receipt.id)
  guard(now.stamp === plan.stamp, changed)
  const { op, link, linked, saved, stage, lock, paths } = now
  const j = op.journal!,
    r = op.receipt
  // Persist ownership before touching the project. Each step can be retried after another interruption.
  history.claimRecovery(op)
  if (link && linked && !j.beforeLink) {
    checkLink(link, r.folder)
    unlinkSync(link)
  }
  if (now.replacing) {
    guard(!stat(stage) && identity(r.folder) === j.newID && tree(r.folder).digest === j.after, changed)
    renameSync(r.folder, stage)
  }
  if (now.oldSaved) {
    guard(!stat(r.folder) && identity(saved) === j.oldID && tree(saved).digest === j.before, changed)
    renameSync(saved, r.folder)
  }
  if (link && !linked && j.beforeLink) createLink(link, r.folder)
  if (lock !== j.from) writeLock(r.lock, lock, j.from, j.fromMetadata)
  inspectEffect(r, link, j.beforeLink, j.before)
  guard(readLock(r.lock) === j.from, changed)
  if (now.staged || now.replacing) {
    guard((!j.newID || identity(stage) === j.newID) && tree(stage).digest === j.after, changed)
    rmSync(stage, { recursive: true })
  }
  prune(
    j.created.filter(
      (dir) =>
        paths.some((path) => path.startsWith(dir + sep)) && dir !== plan.context.home && dir !== r.project
    )
  )
  r.status = j.undo ? (r.action === 'remove' ? 'removed' : 'installed') : 'undone'
  r.message = j.undo ? '已恢复到撤销前的状态' : '已恢复到操作前的状态'
  delete op.journal
  history.save(op)
  return r
}
