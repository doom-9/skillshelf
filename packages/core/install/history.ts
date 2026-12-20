import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { chmodSync } from 'node:fs'
import type { Receipt, UpdateCheck } from '../../protocol/index.ts'
import { createParents, guard, parents, stat, type LockMetadata } from './files.ts'

export interface Journal {
  token: string
  owner: number
  oldID?: string
  newID?: string
  undo: boolean
  before?: string
  after?: string
  beforeLink: boolean
  afterLink: boolean
  from: string | null
  fromMetadata?: LockMetadata
  to: string | null
  created: string[]
  phase: string
  anchor: string
}

export interface Operation {
  receipt: Receipt
  priorDigest?: string
  priorSource?: Pick<Receipt, 'kind' | 'source' | 'commit'>
  fingerprints?: Record<string, string>
  baseLock: string | null
  baseMetadata?: LockMetadata
  originalMetadata?: LockMetadata
  originalLock: string | null
  installedLock: string
  createdDirs: string[]
  journal?: Journal
}

const invalidHistory = '无法读取操作记录，维护功能已暂停。'

function readReceipt(row: Record<string, unknown>): Receipt {
  const value = JSON.parse(String(row.summary)) as Receipt
  guard(
    value &&
      value.id === row.id &&
      value.status === row.status &&
      value.folder === row.folder &&
      [
        value.id,
        value.status,
        value.folder,
        value.skill,
        value.source,
        value.created,
        value.message,
        value.kind,
      ].every((s) => typeof s === 'string') &&
      typeof value.replacing === 'boolean' &&
      Array.isArray(value.tools) &&
      value.tools.every((tool) => ['OpenCode', 'Codex', 'Claude Code'].includes(tool)),
    invalidHistory
  )
  return value
}

/** Receipts and lock backups are private to SkillShelf. No DB on browse/preview/cancel. */
export class History {
  readonly folder: string
  readonly path: string
  constructor(home: string) {
    this.folder = join(
      home,
      ...(process.platform === 'darwin' ? ['Library', 'Application Support'] : ['.local', 'share']),
      'SkillShelf'
    )
    this.path = join(this.folder, 'installs.sqlite')
  }
  backup(id: string) {
    guard(/^[a-f0-9-]{36}$/.test(id), '操作编号无效。')
    return join(this.folder, `backup-${id}`)
  }
  private database<T>(writing: boolean, fn: (db: DatabaseSync) => T): T | undefined {
    parents(this.folder, writing)
    if (!writing && !stat(this.path)) return undefined
    if (writing && !stat(this.folder)) {
      createParents(this.folder, [])
      chmodSync(this.folder, 0o700)
    }
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      const s = stat(this.path + suffix)
      guard(!s || (s.isFile() && s.nlink === 1), '操作记录路径异常，已停止写入。')
    }
    const db = new DatabaseSync(this.path, { readOnly: !writing })
    try {
      if (writing) {
        chmodSync(this.path, 0o600)
        db.exec(
          'CREATE TABLE IF NOT EXISTS installs (id TEXT UNIQUE NOT NULL, folder TEXT NOT NULL, status TEXT NOT NULL, summary TEXT NOT NULL, data TEXT NOT NULL)'
        )
      }
      return fn(db)
    } finally {
      db.close()
    }
  }
  list(): Receipt[] {
    return (
      this.database(false, (db) =>
        db
          .prepare('SELECT id, status, folder, summary FROM installs ORDER BY rowid DESC')
          .all()
          .map(readReceipt)
      ) ?? []
    )
  }
  checks(): UpdateCheck[] {
    return (
      this.database(false, (db) => {
        if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='checks'").get())
          return []
        return db
          .prepare('SELECT data FROM checks')
          .all()
          .map((row) => JSON.parse(String(row.data)))
      }) ?? []
    )
  }
  remember(result: UpdateCheck) {
    this.database(true, (db) => {
      db.exec('CREATE TABLE IF NOT EXISTS checks (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
      db.prepare('INSERT OR REPLACE INTO checks (id,data) VALUES (?,?)').run(
        result.operation,
        JSON.stringify(result)
      )
    })
  }
  get(id: string): Operation {
    const op = this.database(false, (db) => {
      const row = db.prepare('SELECT id, status, folder, summary, data FROM installs WHERE id=?').get(id)
      if (!row) return undefined
      const operation = JSON.parse(String(row.data)) as Operation
      const receipt = readReceipt(row)
      guard(
        operation?.receipt?.id === receipt.id &&
          operation.receipt.status === receipt.status &&
          operation.receipt.folder === receipt.folder &&
          operation.receipt.skill === receipt.skill &&
          operation.receipt.lock === receipt.lock,
        invalidHistory
      )
      return operation
    })
    guard(op && op.receipt.id === id, '未找到对应的操作记录。')
    return op
  }
  latest(folder: string): Operation | undefined {
    return this.database(false, (db) => {
      const row = db
        .prepare(
          "SELECT data FROM installs WHERE folder=? AND status NOT IN ('failed','undone') ORDER BY rowid DESC LIMIT 1"
        )
        .get(folder)
      return row ? JSON.parse(String(row.data)) : undefined
    })
  }
  lastInScope(lock: string): Operation | undefined {
    return this.database(false, (db) => {
      const row = db
        .prepare(
          `SELECT data FROM installs WHERE status='installed' AND json_extract(summary,'$.lock')=?
           AND rowid IN (SELECT max(rowid) FROM installs WHERE status NOT IN ('failed','undone') GROUP BY folder)
           ORDER BY rowid DESC LIMIT 1`
        )
        .get(lock)
      return row ? JSON.parse(String(row.data)) : undefined
    })
  }
  // Claim the exact reviewed checkpoint so two windows cannot both start a recovery.
  claimRecovery(op: Operation) {
    const previous = JSON.stringify(op)
    guard(op.journal, '记录中缺少可核对的恢复信息，请保留文件并手动核对。')
    op.journal.owner = process.pid
    this.database(true, (db) => {
      const result = db
        .prepare(
          `UPDATE installs SET data=? WHERE id=? AND data=? AND status IN ('partial','applying','undoing')`
        )
        .run(JSON.stringify(op), op.receipt.id, previous)
      guard(result.changes === 1, '操作记录已变化，请重新预览。')
    })
  }
  save(op: Operation, start?: { expected?: string }) {
    this.database(true, (db) => {
      const r = op.receipt
      if (start) {
        db.exec('BEGIN IMMEDIATE')
        const latest = db
          .prepare(
            "SELECT id FROM installs WHERE folder=? AND status NOT IN ('failed','undone') ORDER BY rowid DESC LIMIT 1"
          )
          .get(r.folder)
        guard(latest?.id === start.expected, '操作记录已变化，请重新预览。')
        const pending = db
          .prepare(
            `SELECT id FROM installs WHERE status IN ('applying','undoing','partial') AND (folder=? OR json_extract(summary,'$.lock')=?)`
          )
          .get(r.folder, r.lock)
        guard(!pending, '此位置有未完成的操作，请先在操作记录中检查并恢复。')
      }
      db.prepare(
        `INSERT INTO installs (id,folder,status,summary,data) VALUES(?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET status=excluded.status, summary=excluded.summary, data=excluded.data`
      ).run(r.id, r.folder, r.status, JSON.stringify(r), JSON.stringify(op))
      if (start) db.exec('COMMIT')
    })
  }
}
