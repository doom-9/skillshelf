import { randomUUID } from 'node:crypto'
import { readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { LabError, type StorageReport } from '../../protocol/index.ts'
import { guard, identity, parents, stat, tree } from './files.ts'
import type { History } from './history.ts'

type Candidate = { id: string; digest: string; inode: string }
export interface Cleanup {
  ticket: string
  items: Candidate[]
}

// A previous version may still be needed after undoing a later operation. Only terminal
// receipts with an intact original backup and no recovery journal are safe to discard.
function inspectBackup(history: History, id: string) {
  const path = history.backup(id)
  const inode = identity(path)
  const payload = tree(path)
  const op = history.get(id)
  const receipt = op.receipt
  const digest = receipt.action === 'remove' ? receipt.digest : op.priorDigest
  const verified = digest === payload.digest
  const obsolete = verified && !op.journal && ['undone', 'failed'].includes(receipt.status)
  const state: StorageReport['backups'][number]['state'] = !verified
    ? 'unverified'
    : obsolete
    ? 'obsolete'
    : 'protected'
  return {
    row: { id, skill: receipt.skill, created: receipt.created, bytes: payload.bytes, state },
    candidate: obsolete && inode && digest ? { id, inode, digest } : undefined,
  }
}

export function inspectStorage(history: History) {
  const { folder, path } = history
  parents(folder, false)
  const report: StorageReport = { folder, databaseBytes: 0, backups: [] }
  const items: Candidate[] = []
  if (stat(folder)) {
    for (const suffix of ['', '-shm', '-wal', '-journal']) {
      const file = stat(path + suffix)
      if (file?.isFile()) report.databaseBytes += file.size
    }
    for (const dir of readdirSync(folder)) {
      const match = /^backup-([a-f0-9-]{36})$/.exec(dir)
      if (!match) continue
      const id = match[1]
      try {
        const { row, candidate } = inspectBackup(history, id)
        report.backups.push(row)
        if (candidate) items.push(candidate)
      } catch {
        report.backups.push({ id, skill: dir, created: '', bytes: 0, state: 'unverified' })
      }
    }
  }
  report.backups.sort((a, b) => b.created.localeCompare(a.created))
  const cleanup = items.length ? { ticket: randomUUID(), items } : undefined
  report.ticket = cleanup?.ticket
  return { report, cleanup }
}

export function cleanStorage(history: History, plan: Cleanup | undefined, ticket: string) {
  const changed = '备份状态已变化，请重新检查存储空间。'
  guard(plan && ticket === plan.ticket, changed)
  const check = (item: Candidate) => {
    parents(history.folder)
    const actual = inspectBackup(history, item.id).candidate
    guard(actual && actual.digest === item.digest && actual.inode === item.inode, changed)
  }
  for (const item of plan.items) check(item)
  for (const item of plan.items) {
    check(item)
    const path = history.backup(item.id)
    const isolated = join(history.folder, '.clean-' + randomUUID())
    renameSync(path, isolated)
    try {
      guard(identity(isolated) === item.inode && tree(isolated).digest === item.digest, changed)
      rmSync(isolated, { recursive: true })
    } catch {
      if (!stat(path) && stat(isolated)) renameSync(isolated, path)
      throw new LabError('清理未完成，请刷新并核对备份。')
    }
  }
  return { removed: plan.items.length }
}
