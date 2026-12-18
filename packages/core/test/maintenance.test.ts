import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Selection } from '../../protocol/index.ts'
import { History } from '../install/history.ts'
import { tree } from '../install/files.ts'
import { commit, planInstall, planUndo } from '../install/transaction.ts'
import { checkUpdate, previewUpdate } from '../install/updates.ts'
import { planMaintenance } from '../install/maintenance.ts'
import { planRecovery, recover } from '../install/recovery.ts'

function fixture(t: TestContext, local = false) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'SkillShelf 维护 '))),
    project = join(home, '中文 项目'),
    remote = join(home, '仓库')
  mkdirSync(project)
  mkdirSync(remote)
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const history = new History(home),
    context = { home },
    name = 'notes'
  const selection: Selection = { scope: 'project', project, name, pair: true, claude: true }
  const kind = local ? ('local' as const) : ('github' as const),
    source = local ? remote : 'org/notes'
  const release = (body: string) =>
    writeFileSync(join(remote, 'SKILL.md'), `---\nname: notes\ndescription: sample\n---\n${body}`)
  release('first')
  const payload = (id: string) => ({
    id,
    source,
    kind,
    folder: remote,
    content: tree(remote),
    entry: { source, sourceType: kind, commit: tree(remote).digest.slice(0, 40) },
  })
  const first = commit(planInstall(context, history, selection, payload(name)), history)
  let calls = 0
  const sources = {
    async load() {
      calls++
      return {
        kind,
        location: source,
        choices: [{ name, path: '.', description: '示例', ambiguous: false }],
      }
    },
    async prepare(s: Selection) {
      return payload(s.rename ?? name)
    },
    async clear() {},
  }
  const check = () => checkUpdate(context, history, sources, first.id)
  const preview = (digest: string, alias?: string) =>
    previewUpdate(context, history, sources, first.id, digest, alias)
  return {
    project,
    context,
    history,
    first,
    sources,
    release,
    check,
    preview,
    file: join(first.folder, 'SKILL.md'),
    calls: () => calls,
  }
}

test('T10 · scoped manual update, comparison, stale release protection and rollback', async (t) => {
  const f = fixture(t)
  assert.equal((await f.check()).available, false)
  f.release('second')
  const check = await f.check()
  assert.deepEqual(check.changes.modified, ['SKILL.md'])
  assert.ok(check.available && !check.edited)
  f.release('third')
  await assert.rejects(f.preview(check.digest), /已变化/)
  const plan = await f.preview((await f.check()).digest)
  assert.match(plan.review.comparison!.local, /first/)
  assert.match(plan.review.comparison!.remote, /third/)
  f.release('fourth')
  assert.throws(() => commit(plan, f.history), /变化/)
  const op = commit(await f.preview((await f.check()).digest), f.history)
  assert.equal(op.action, 'update')
  assert.match(readFileSync(f.file, 'utf8'), /fourth/)
  commit(planUndo(f.context, f.history, op.id), f.history)
  assert.match(readFileSync(f.file, 'utf8'), /first/)
})

test('T10 · user edits stay intact, only save as another skill; offline checks retain last result', async (t) => {
  const f = fixture(t)
  writeFileSync(f.file, 'personal edits')
  f.release('new release')
  const check = await f.check()
  assert.ok(check.edited)
  assert.deepEqual(check.localChanges.modified, ['SKILL.md'])
  await assert.rejects(f.preview(check.digest), /保留/)
  const copy = commit(await f.preview(check.digest, 'notes-copy'), f.history)
  assert.match(readFileSync(join(copy.folder, 'SKILL.md'), 'utf8'), /new release/)
  assert.equal(readFileSync(f.file, 'utf8'), 'personal edits')
  f.sources.load = async () => {
    throw new Error('offline')
  }
  await assert.rejects(f.check(), /offline/)
  const last = f.history.checks()[0]
  assert.equal(last.checked, check.checked)
  assert.ok(last.stale)
  await assert.rejects(f.preview(check.digest), /重新检查/)
})

test('T10 · local sources never trigger a remote request', async (t) => {
  const f = fixture(t, true)
  await assert.rejects(f.check(), /本地/)
  assert.equal(f.calls(), 0)
  assert.deepEqual(f.history.checks(), [])
})

test('T10 · an existing 0.3 receipt remains manageable without an original-name field', async (t) => {
  const f = fixture(t),
    op = f.history.get(f.first.id)
  delete op.receipt.sourceName
  f.history.save(op)
  f.release('remote')
  assert.equal((await f.check()).available, true)
  const removed = commit(planMaintenance(f.context, f.history, f.first.id, 'remove'), f.history)
  assert.equal(removed.status, 'removed')
  commit(planMaintenance(f.context, f.history, removed.id, 'undo'), f.history)
  assert.equal(f.history.latest(f.first.folder)?.receipt.id, f.first.id)
  assert.match(readFileSync(f.file, 'utf8'), /first/)
})

test('T12 · a partial removal keeps conflicting files and can recover after they are moved aside', (t) => {
  const f = fixture(t)
  const plan = planMaintenance(f.context, f.history, f.first.id, 'remove')
  const save = f.history.save.bind(f.history)
  let injected = false
  t.mock.method(
    f.history,
    'save',
    (op: Parameters<typeof save>[0], start: Parameters<typeof save>[1]) => {
      save(op, start)
      if (!injected && op.journal?.phase === '已解除共享链接') {
        injected = true
        writeFileSync(f.first.folder, 'unexpected document')
        throw new Error('simulated failure before lock write')
      }
    }
  )
  assert.throws(() => commit(plan, f.history), /保留现场/)
  const op = f.history.list()[0]
  assert.equal(op.status, 'partial')
  assert.throws(() => planRecovery(f.context, f.history, op.id), /修改|替换/)
  assert.equal(readFileSync(f.first.folder, 'utf8'), 'unexpected document')
  rmSync(f.first.folder)
  const preview = planRecovery(f.context, f.history, op.id)
  recover(preview, f.history)
  assert.match(readFileSync(f.file, 'utf8'), /first/)
  assert.equal(realpathSync(f.first.link!), f.first.folder)
  assert.equal(f.history.latest(f.first.folder)?.receipt.id, f.first.id)
})

test(
  'T12 · permission loss blocks a removal before any file is moved',
  { skip: process.platform === 'win32' || process.getuid?.() === 0 },
  (t) => {
    const f = fixture(t)
    const plan = planMaintenance(f.context, f.history, f.first.id, 'remove')
    chmodSync(f.project, 0o500)
    try {
      assert.throws(() => commit(plan, f.history), /EACCES|EPERM/)
      assert.ok(existsSync(f.file))
      assert.equal(f.history.list().length, 1)
    } finally {
      chmodSync(f.project, 0o700)
    }
  }
)
