import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Catalog, DiscoveryDetail, Receipt, Review, StorageReport } from '../../protocol/index.ts'
import { History } from '../install/history.ts'
import { commit, planInstall } from '../install/transaction.ts'
import { tree } from '../install/files.ts'

const entry = fileURLToPath(new URL('../install/rpc.ts', import.meta.url))
function fixture(t: TestContext) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'SkillShelf M2 ')))
  const home = join(tmp, '用户'),
    project = join(home, '电商 运营'),
    source = join(home, '技能 源')
  for (const p of [home, project, source]) mkdirSync(p)
  const clients = new Set<ReturnType<typeof spawn>>()
  t.after(async () => {
    for (const proc of clients)
      if (proc.exitCode === null) {
        const exit = once(proc, 'exit')
        proc.stdin?.end()
        await exit
      }
    rmSync(tmp, { recursive: true, force: true })
  })
  function skill(folder = source, name = 'select-products', content = '演示') {
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'SKILL.md'), `---\nname: ${name}\ndescription: ${content}\n---\n# 测试\n`)
    writeFileSync(
      join(folder, 'helper.js'),
      `require('node:fs').writeFileSync(${JSON.stringify(join(tmp, 'executed'))},'bad')`
    )
  }
  function connect(offline: boolean | 'limited' = false, interrupt?: string) {
    const preload = interrupt
      ? [
          '--import=data:text/javascript,' +
            encodeURIComponent(`
      import {History} from ${JSON.stringify(new URL('../install/history.ts', import.meta.url).href)}
      const save=History.prototype.save
      History.prototype.save=function(op,start){
        save.call(this,op,start)
        if(op.journal?.phase===${JSON.stringify(interrupt)})process.exit(73)
      }`),
        ]
      : offline === 'limited'
      ? [
          '--import=data:text/javascript,' +
            encodeURIComponent(`
        globalThis.fetch=async(url)=>{
          if(new URL(url).hostname==='api.github.com')return new Response('{}',{status:403,headers:{'x-ratelimit-remaining':'0'}})
          if(String(url)!=='https://codeload.github.com/example/skills/tar.gz/HEAD')throw new Error('unexpected destination')
          return new Response('---\\nname: select-products\\ndescription: test\\n---\\n# Usage\\nRead a report.')
        }`),
        ]
      : offline
      ? [
          '--import=data:text/javascript,' +
            encodeURIComponent('globalThis.fetch=async()=>{throw new TypeError("network offline")}'),
        ]
      : []
    const proc = spawn(
      process.execPath,
      ['--permission', '--allow-fs-read=*', '--allow-fs-write=*', ...preload, entry],
      {
        cwd: tmp,
        stdio: ['pipe', 'pipe', 'inherit'],
        env: {
          HOME: home,
          USERPROFILE: home,
          TMPDIR: tmp,
          TMP: tmp,
          TEMP: tmp,
          PATH: '',
          SystemRoot: process.env.SystemRoot,
        },
      }
    )
    clients.add(proc)
    const replies = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
    let id = 0
    async function ask<T>(method: string, params: object = {}): Promise<T> {
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, id: ++id, params }) + '\n')
      const next = await replies.next()
      assert.ok(!next.done, 'installer exited unexpectedly')
      const reply = JSON.parse(next.value)
      assert.equal(reply.id, id)
      if (reply.error) throw new Error(reply.error.message)
      return reply.result
    }
    const preview = (extra: object = {}) =>
      ask<Review>('install.preview', {
        name: 'select-products',
        scope: 'project',
        project,
        pair: true,
        claude: true,
        ...extra,
      })
    const apply = (review: Review) => ask<Receipt>('install.apply', { ticket: review.ticket })
    const resolve = (location = source) => ask<Catalog>('source.resolve', { kind: 'local', location })
    const undoPreview = (op: Receipt) => ask<Review>('undo.preview', { operation: op.id })
    const undo = async (op: Receipt) =>
      ask<Receipt>('undo.apply', { ticket: (await undoPreview(op)).ticket })
    const history = async () => (await ask<{ receipts: Receipt[] }>('history.list')).receipts
    return {
      manage: (op: Receipt, action: string) =>
        ask<Review>('manage.preview', { operation: op.id, action }),
      confirm: (plan: Review) => ask<Receipt>('manage.apply', { ticket: plan.ticket }),
      async interrupted() {
        if (proc.exitCode === null) await once(proc, 'exit')
        assert.equal(proc.exitCode, 73)
        clients.delete(proc)
      },
      ask,
      resolve,
      preview,
      apply,
      undoPreview,
      undo,
      history,
      async close() {
        const done = once(proc, 'exit')
        proc.stdin.end()
        await done
        clients.delete(proc)
      },
    }
  }
  return { tmp, home, project, source, connect, skill }
}

const listing = { repository: 'example/skills', name: 'select-products' }

test('inconsistent history cannot expose a restore backup to cleanup or allow an undo', async (t) => {
  const f = fixture(t),
    c = f.connect(),
    history = new History(f.home)
  f.skill()
  await c.resolve()
  const installed = await c.apply(await c.preview())
  const removed = await c.confirm(await c.manage(installed, 'remove'))
  const before = tree(history.backup(removed.id)).digest
  const db = new DatabaseSync(history.path)
  try {
    db.prepare("UPDATE installs SET data=json_set(data, '$.receipt.status','undone') WHERE id=?").run(
      removed.id
    )
  } finally {
    db.close()
  }
  const usage = await c.ask<StorageReport>('storage.inspect')
  assert.equal(usage.ticket, undefined)
  assert.equal(usage.backups[0].state, 'unverified')
  await assert.rejects(c.undoPreview(removed), /暂停/)
  assert.equal(tree(history.backup(removed.id)).digest, before)
  assert.ok(!existsSync(installed.folder))
})

test('an independent copy binds the scanned file, requires a new name, and never replaces another installation', async (t) => {
  const f = fixture(t),
    c = f.connect()
  const folder = join(f.home, '.agents/skills/select-products'),
    target = join(folder, 'SKILL.md')
  f.skill(folder)
  const alias = join(f.home, 'shared-link')
  const link = () => symlinkSync(folder, alias, process.platform === 'win32' ? 'junction' : 'dir')
  link()
  const bytes = readFileSync(target),
    copyOf = {
      target,
      entries: [target, join(alias, 'SKILL.md')],
      fingerprint: createHash('sha256').update(bytes).digest('hex'),
    }
  await c.resolve(folder)
  await assert.rejects(c.preview({ copyOf }), /新名称/)
  await assert.rejects(
    c.preview({ copyOf: { ...copyOf, fingerprint: 'stale' }, rename: 'independent' }),
    /重新扫描/
  )
  const selection = { copyOf, rename: 'independent' }
  const linkPreview = await c.preview(selection)
  rmSync(alias)
  f.skill()
  symlinkSync(f.source, alias, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(c.apply(linkPreview), /变更/)
  await assert.rejects(c.preview(selection), /重新扫描/)
  rmSync(alias)
  link()
  const review = await c.preview(selection)
  assert.ok(review.warnings.some((w) => w.includes('独立副本')))
  f.skill(folder, 'select-products', 'changed')
  await assert.rejects(c.apply(review), /变更/)
  await assert.rejects(c.preview(selection), /重新扫描/)
  writeFileSync(target, bytes)
  const installed = await c.apply(await c.preview(selection))
  assert.match(readFileSync(join(installed.folder, 'SKILL.md'), 'utf8'), /name: independent/)
  await c.resolve(folder)
  await assert.rejects(c.preview(selection), /已有安装记录/)
  await c.undo(installed)
  assert.deepEqual(readFileSync(target), bytes)
  assert.deepEqual(readdirSync(f.project), [])
})

test('recovery refuses a competing claim and a change between valid lock states after preview', async (t) => {
  const f = fixture(t),
    c = f.connect(false, '已写入来源记录'),
    history = new History(f.home)
  const lock = join(f.project, 'skills-lock.json'),
    prior = '{"version":2,"skills":{}}'
  writeFileSync(lock, prior)
  f.skill()
  await c.resolve()
  await assert.rejects(c.apply(await c.preview()))
  await c.interrupted()
  const next = f.connect(),
    record = (await next.history())[0]
  const reviewed = await next.manage(record, 'recover')
  writeFileSync(lock, prior)
  await assert.rejects(next.confirm(reviewed), /重新预览/)
  assert.ok(existsSync(record.folder))
  const original = history.get(record.id),
    stale = history.get(record.id)
  const checkpoint = structuredClone(original)
  history.claimRecovery(original)
  assert.throws(() => history.claimRecovery(stale), /重新预览/)
  await assert.rejects(next.manage(record, 'recover'), /其他窗口/)
  history.save(checkpoint)
  await next.confirm(await next.manage(record, 'recover'))
  assert.equal(readFileSync(lock, 'utf8'), prior)
  assert.ok(!existsSync(record.folder))
})

test('storage inspection creates no database and cleanup only removes verified backups after undo', async (t) => {
  const f = fixture(t),
    c = f.connect(),
    history = new History(f.home)
  const inspect = () => c.ask<StorageReport>('storage.inspect')
  const empty = await inspect()
  assert.equal(empty.backups.length, 0)
  assert.equal(empty.ticket, undefined)
  assert.ok(!existsSync(history.folder))
  f.skill()
  await c.resolve()
  const original = await c.apply(await c.preview())
  const removed = await c.confirm(await c.manage(original, 'remove'))
  const protectedReport = await inspect()
  assert.ok(protectedReport.databaseBytes > 0)
  assert.equal(protectedReport.backups[0].state, 'protected')
  assert.equal(protectedReport.ticket, undefined)
  await assert.rejects(c.ask('storage.cleanup', { ticket: removed.id }), /重新检查/)
  await c.undo(removed)
  const before = tree(original.folder).digest
  const obsolete = await inspect()
  assert.equal(obsolete.backups[0].state, 'obsolete')
  assert.equal(obsolete.backups[0].bytes, original.bytes)
  const fresh = await inspect()
  await assert.rejects(c.ask('storage.cleanup', { ticket: obsolete.ticket }), /重新检查/)
  await assert.rejects(c.ask('storage.cleanup', { ticket: fresh.ticket }), /重新检查/)
  const { ticket } = await inspect()
  assert.deepEqual(await c.ask('storage.cleanup', { ticket }), { removed: 1 })
  await assert.rejects(c.ask('storage.cleanup', { ticket }), /重新检查/)
  assert.equal((await inspect()).backups.length, 0)
  assert.equal((await c.history()).length, 2)
  assert.equal(tree(original.folder).digest, before)
  await c.undo(original)
  assert.deepEqual(readdirSync(f.project), [])
})

test('storage protects replacement backups, modified directories and unknown links', async (t) => {
  const f = fixture(t),
    c = f.connect(),
    history = new History(f.home)
  f.skill()
  await c.resolve()
  const op = await c.apply(await c.preview())
  f.skill(f.source, op.skill, 'second')
  await c.resolve()
  const second = await c.apply(await c.preview())
  const report = await c.ask<StorageReport>('storage.inspect')
  assert.equal(report.backups[0].state, 'protected')
  assert.equal(report.ticket, undefined)
  await c.undo(second)
  const { ticket } = await c.ask<StorageReport>('storage.inspect')
  assert.ok(ticket)
  const file = join(history.backup(second.id), 'user-notes.txt')
  writeFileSync(file, 'keep')
  await assert.rejects(c.ask('storage.cleanup', { ticket }), /重新检查/)
  symlinkSync(f.source, history.backup('a'.repeat(36)), process.platform === 'win32' ? 'junction' : 'dir')
  const changed = await c.ask<StorageReport>('storage.inspect')
  assert.equal(changed.ticket, undefined)
  assert.deepEqual(
    changed.backups.map((b) => b.state),
    ['unverified', 'unverified']
  )
  assert.equal(readFileSync(file, 'utf8'), 'keep')
  assert.ok(existsSync(join(f.source, 'SKILL.md')))
  await c.undo(op)
})

test('storage revalidates the full cleanup list, directory identity and operation state', async (t) => {
  const f = fixture(t),
    c = f.connect(),
    history = new History(f.home)
  const inspect = () => c.ask<StorageReport>('storage.inspect')
  f.skill()
  await c.resolve()
  const op = await c.apply(await c.preview())
  for (let n = 0; n < 2; n++) {
    const removed = await c.confirm(await c.manage(op, 'remove'))
    await c.undo(removed)
  }
  const planned = await inspect()
  assert.equal(planned.backups.length, 2)
  const ids = planned.backups.map((b) => b.id).sort()
  const path = history.backup(ids[1])
  const saved = join(f.tmp, 'original')
  renameSync(path, saved)
  cpSync(saved, path, { recursive: true })
  assert.equal(tree(saved).digest, tree(path).digest)
  await assert.rejects(c.ask('storage.cleanup', { ticket: planned.ticket }), /重新检查/)
  assert.ok(ids.every((id) => existsSync(history.backup(id))))
  const { ticket } = await inspect()
  const latest = history.get(ids[1])
  latest.receipt.status = 'removed'
  history.save(latest)
  await assert.rejects(c.ask('storage.cleanup', { ticket }), /重新检查/)
  assert.ok(ids.every((id) => existsSync(history.backup(id))))
  latest.receipt.status = 'failed'
  history.save(latest)
  const fresh = await inspect()
  assert.deepEqual(await c.ask('storage.cleanup', { ticket: fresh.ticket }), { removed: 2 })
  assert.equal((await inspect()).backups.length, 0)
  await c.undo(op)
})

test('discovery inspects the exact source in isolation, previews, installs, prevents replacement and undoes', async (t) => {
  const f = fixture(t),
    c = f.connect('limited')
  const inspect = () => c.ask<DiscoveryDetail>('market.inspect', listing)
  const detail = await inspect()
  assert.equal(detail.instructions, '# Usage\nRead a report.')
  assert.equal(detail.description, 'test')
  assert.equal(detail.repository, listing.repository)
  assert.deepEqual(readdirSync(f.project), [])
  assert.deepEqual(await c.history(), [])
  const params = { ...listing, discoveryDigest: detail.digest }
  await assert.rejects(c.preview(), /过期/)
  await assert.rejects(c.preview({ ...params, discoveryDigest: 'changed' }), /过期/)
  await assert.rejects(c.preview({ ...params, name: 'other' }), /过期/)
  await assert.rejects(c.preview({ ...params, repository: 'other/skills' }), /过期/)
  const plan = await c.preview(params)
  assert.equal(plan.digest, detail.digest)
  assert.deepEqual(readdirSync(f.project), [])
  const record = await c.apply(plan)
  assert.equal(record.source, listing.repository)
  assert.equal(record.sourceName, listing.name)
  assert.equal(record.kind, 'github')
  await inspect()
  await assert.rejects(c.preview(params), /已有技能/)
  await c.ask('source.discard')
  await c.undo(record)
  assert.deepEqual(readdirSync(f.project), [])
})

test('discovery fails closed on moved skills and discarded previews, and preserves renamed origins', async (t) => {
  const f = fixture(t),
    c = f.connect('limited')
  await assert.rejects(c.ask('market.inspect', { ...listing, repository: '../local' }), /无效/)
  await assert.rejects(c.ask('market.inspect', { ...listing, name: 'other' }), /改名/)
  await assert.rejects(c.preview(), /过期/)
  const detail = await c.ask<DiscoveryDetail>('market.inspect', listing)
  const params = { ...listing, discoveryDigest: detail.digest, rename: 'my-report', pair: false }
  const plan = await c.preview(params)
  await c.ask('source.discard')
  await assert.rejects(c.apply(plan), /失效/)
  await assert.rejects(c.preview(params), /过期/)
  await c.ask('market.inspect', listing)
  const record = await c.apply(await c.preview(params))
  assert.equal(record.skill, 'my-report')
  assert.equal(record.sourceName, listing.name)
  assert.deepEqual(record.tools, ['Claude Code'])
  await c.undo(record)
  assert.deepEqual(readdirSync(f.project), [])
})

test('public GitHub archive fallback retains repository provenance when API requests are rate limited', async (t) => {
  const f = fixture(t),
    c = f.connect('limited')
  const catalog = await c.ask<Catalog>('source.resolve', { kind: 'github', location: 'example/skills' })
  assert.equal(catalog.choices[0].name, 'select-products')
  const op = await c.apply(await c.preview())
  const entry = JSON.parse(readFileSync(op.lock, 'utf8')).skills[op.skill]
  assert.equal(entry.source, 'example/skills')
  assert.equal(entry.sourceType, 'github')
  assert.equal(entry.commit, undefined)
  await c.undo(op)
  assert.deepEqual(readdirSync(f.project), [])
})

test('T07 · cancel, copy support files, verify links, then undo after a fresh process', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  const original = readFileSync(join(f.source, 'SKILL.md'))
  assert.equal((await c.resolve()).choices.length, 1)
  const cancelled = await c.preview()
  await c.ask('source.discard')
  await assert.rejects(c.apply(cancelled), /失效/)
  assert.deepEqual(readdirSync(f.project), [])
  assert.deepEqual(await c.history(), [])
  await c.resolve()
  const plan = await c.preview()
  assert.deepEqual(plan.tools, ['OpenCode', 'Codex', 'Claude Code'])
  assert.equal(plan.count, 2)
  assert.ok(plan.link)
  const op = await c.apply(plan)
  assert.equal(op.status, 'installed')
  assert.equal(realpathSync(plan.link), plan.folder)
  assert.deepEqual(readFileSync(join(plan.folder, 'SKILL.md')), original)
  assert.deepEqual(
    readFileSync(join(plan.folder, 'helper.js')),
    readFileSync(join(f.source, 'helper.js'))
  )
  assert.ok(!existsSync(join(f.tmp, 'executed')))
  assert.equal(JSON.parse(readFileSync(plan.lock, 'utf8')).skills[plan.skill].source, '../技能 源')
  await assert.rejects(c.apply(plan), /失效/)
  await c.close()
  const next = f.connect()
  assert.equal((await next.history())[0].id, op.id)
  assert.equal((await next.undo(op)).status, 'undone')
  await assert.rejects(next.undo(op), /不可撤销/)
  assert.deepEqual(readdirSync(f.project), [])
  assert.deepEqual(readFileSync(join(f.source, 'SKILL.md')), original)
})

test('T11 · unlink and relink only change the single Claude entry; removal can be cancelled and restored', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const op = await c.apply(await c.preview()),
    file = join(op.folder, 'SKILL.md')
  const inode = lstatSync(file).ino,
    lock = readFileSync(op.lock)
  const unlink = await c.manage(op, 'unlink')
  assert.equal(unlink.maintenance, 'unlink')
  const pair = await c.confirm(unlink)
  assert.deepEqual(pair.tools, ['OpenCode', 'Codex'])
  assert.equal(lstatSync(file).ino, inode)
  assert.ok(!lstatSync(op.link!, { throwIfNoEntry: false }))
  assert.deepEqual(readFileSync(op.lock), lock)
  await assert.rejects(c.undo(op), /后续/)
  const shared = await c.confirm(await c.manage(pair, 'share'))
  assert.equal(realpathSync(shared.link!), op.folder)
  assert.equal(lstatSync(file).ino, inode)
  const cancelled = await c.manage(shared, 'remove')
  assert.equal(cancelled.tools.length, 3)
  await c.ask('source.discard')
  await assert.rejects(c.confirm(cancelled), /失效/)
  assert.equal(lstatSync(file).ino, inode)
  const removed = await c.confirm(await c.manage(shared, 'remove'))
  assert.equal(removed.status, 'removed')
  assert.deepEqual(readdirSync(f.project), [])
  assert.ok(existsSync(join(new History(f.home).backup(removed.id), 'SKILL.md')))
  await c.close()
  const next = f.connect()
  await next.undo(removed)
  assert.equal(realpathSync(shared.link!), op.folder)
  assert.deepEqual(readFileSync(op.lock), lock)
  await next.undo(shared)
  assert.ok(!existsSync(op.link!))
  await next.undo(pair)
  assert.equal(realpathSync(op.link!), op.folder)
  await next.undo(op)
  assert.deepEqual(readdirSync(f.project), [])
})

test('T11 · unmanaged entry, changed backup, local edits and unrelated lock records stay protected', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  await assert.rejects(c.ask('manage.preview', { operation: 'unmanaged', action: 'remove' }), /未找到/)
  const op = await c.apply(await c.preview({ claude: false }))
  const p = await c.manage(op, 'remove')
  writeFileSync(join(op.folder, 'edit.txt'), 'mine')
  await assert.rejects(c.confirm(p), /修改/)
  rmSync(join(op.folder, 'edit.txt'))
  const gone = await c.confirm(await c.manage(op, 'remove'))
  writeFileSync(op.lock, JSON.stringify({ version: 2, skills: { other: { source: 'example' } } }))
  const extra = join(new History(f.home).backup(gone.id), 'edited.txt')
  writeFileSync(extra, 'mine')
  await assert.rejects(c.undo(gone), /备份/)
  rmSync(extra)
  await c.undo(gone)
  await c.undo(op)
  assert.deepEqual(JSON.parse(readFileSync(op.lock, 'utf8')).skills, { other: { source: 'example' } })
})

for (const phase of ['已准备新技能', '已写入技能文件', '已添加共享链接', '已写入来源记录'])
  test('T12 · restart after ' + phase, async (t) => {
    const f = fixture(t),
      c = f.connect(false, phase)
    f.skill()
    await c.resolve()
    const p = await c.preview()
    await assert.rejects(c.apply(p), /exited/)
    await c.interrupted()
    const next = f.connect(),
      record = (await next.history())[0]
    assert.equal(record.status, 'applying')
    const review = await next.manage(record, 'recover')
    assert.ok(review.progress?.[0].includes(phase))
    await next.ask('source.discard')
    assert.equal((await next.history())[0].status, 'applying')
    const result = await next.confirm(await next.manage(record, 'recover'))
    assert.equal(result.status, 'undone')
    assert.deepEqual(readdirSync(f.project), [])
    await assert.rejects(next.manage(record, 'recover'))
  })

test('T12 · after recovery preview a new local edit blocks all cleanup', async (t) => {
  const f = fixture(t),
    c = f.connect(false, '已写入来源记录')
  f.skill()
  await c.resolve()
  const p = await c.preview()
  await assert.rejects(c.apply(p))
  await c.interrupted()
  const next = f.connect(),
    record = (await next.history())[0],
    recovery = await next.manage(record, 'recover')
  const user = join(p.folder, 'helper.js')
  writeFileSync(user, 'edits')
  await assert.rejects(next.confirm(recovery), /修改/)
  await assert.rejects(next.manage(record, 'recover'), /修改/)
  assert.equal(readFileSync(user, 'utf8'), 'edits')
  assert.equal(realpathSync(p.link!), p.folder)
  assert.ok(existsSync(p.lock))
})

test('T12 · restart during replacement, removal and undo restores the exact preceding installation', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const op = await c.apply(await c.preview())
  const original = readFileSync(join(op.folder, 'SKILL.md')),
    lock = readFileSync(op.lock)
  f.skill(f.source, op.skill, 'replacement')
  for (const method of ['update', 'remove', 'undo']) {
    const child = f.connect(
      false,
      method === 'update' ? '已写入技能文件' : method === 'remove' ? '已暂存原技能' : '已写入来源记录'
    )
    if (method === 'update') {
      await child.resolve()
      await assert.rejects(child.apply(await child.preview()), /exited/)
    } else if (method === 'remove')
      await assert.rejects(child.confirm(await child.manage(op, 'remove')), /exited/)
    else await assert.rejects(child.undo(op), /exited/)
    await child.interrupted()
    const entry = (await c.history()).find((r) => ['applying', 'undoing'].includes(r.status))!
    const usage = await c.ask<StorageReport>('storage.inspect')
    if (method !== 'undo') {
      assert.equal(usage.backups.find((b) => b.id === entry.id)?.state, 'protected')
    }
    if (usage.ticket) {
      await c.ask('storage.cleanup', { ticket: usage.ticket })
      if (method !== 'undo') assert.ok(existsSync(new History(f.home).backup(entry.id)))
    }
    await c.confirm(await c.manage(entry, 'recover'))
    assert.deepEqual(readFileSync(join(op.folder, 'SKILL.md')), original)
    assert.deepEqual(readFileSync(op.lock), lock)
    assert.equal(realpathSync(op.link!), op.folder)
  }
  await c.undo(op)
  assert.deepEqual(readdirSync(f.project), [])
})

test('T08 · multi-skill selection, invalid URL, no scripts, isolated global and Claude-only paths', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill(join(f.source, 'skills', 'a'), 'one')
  f.skill(join(f.source, 'skills', 'b'), 'two')
  await assert.rejects(
    c.ask('source.resolve', { kind: 'github', location: 'https://github.com.invalid/demo/test' }),
    /公开/
  )
  assert.equal((await c.resolve()).choices.length, 2)
  const p = await c.preview({ name: 'two', scope: 'global', project: undefined, pair: false })
  assert.equal(p.folder, join(f.home, '.claude/skills/two'))
  assert.equal(p.link, undefined)
  assert.ok(p.warnings.some((w) => w.includes('OpenCode')))
  const op = await c.apply(p)
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(p.lock, 'utf8')).skills), ['two'])
  assert.ok(!existsSync(join(f.home, '.claude/skills/one')))
  assert.ok(!existsSync(join(f.tmp, 'executed')))
  await c.undo(op)
  assert.deepEqual(readdirSync(f.project), [])
  assert.ok(!existsSync(p.lock))
})

test('T09 · stale source, changed lock, existing third-party folder and switched target are protected', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const p = await c.preview({ claude: false })
  assert.deepEqual(p.tools, ['OpenCode', 'Codex'])
  writeFileSync(join(f.source, 'helper.js'), 'other')
  await assert.rejects(c.apply(p), /变更/)
  const q = await c.preview()
  writeFileSync(p.lock, '{"version":2,"skills":{}}')
  await assert.rejects(c.apply(q), /变化/)
  const w = await c.preview()
  mkdirSync(dirname(p.folder), { recursive: true })
  f.skill(p.folder, 'select-products', 'third party')
  await assert.rejects(c.apply(w), /同名/)
  await assert.rejects(c.preview(), /同名/)
  const alias = await c.apply(await c.preview({ rename: 'my-copy' }))
  assert.equal(alias.skill, 'my-copy')
  assert.match(readFileSync(join(alias.folder, 'SKILL.md'), 'utf8'), /name: my-copy/)
  await c.undo(alias)
  assert.match(readFileSync(join(p.folder, 'SKILL.md'), 'utf8'), /third party/)
  assert.equal(readFileSync(p.lock, 'utf8'), '{"version":2,"skills":{}}')
})

test('only an unchanged, managed install can be replaced; undo restores the prior version byte for byte', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const first = await c.apply(await c.preview())
  const text = readFileSync(join(first.folder, 'SKILL.md')),
    lock = readFileSync(first.lock)
  f.skill(f.source, 'select-products', '新版')
  await c.resolve()
  const replacement = await c.preview()
  assert.ok(replacement.replacing)
  assert.deepEqual(replacement.changes, { added: [], modified: ['SKILL.md'], removed: [] })
  const second = await c.apply(replacement)
  await assert.rejects(c.undo(first), /后续/)
  assert.match(readFileSync(join(second.folder, 'SKILL.md'), 'utf8'), /新版/)
  await c.undo(second)
  assert.deepEqual(readFileSync(join(first.folder, 'SKILL.md')), text)
  assert.deepEqual(readFileSync(first.lock), lock)
  const undo = await c.undoPreview(first)
  writeFileSync(join(first.folder, 'helper.js'), 'user edit')
  await assert.rejects(c.ask('undo.apply', { ticket: undo.ticket }), /修改 helper\.js/)
  await assert.rejects(c.undo(first), /修改/)
  assert.equal(readFileSync(join(first.folder, 'helper.js'), 'utf8'), 'user edit')
})

test('refuses source links and redirected ancestors even after preview', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const p = await c.preview()
  const kind = process.platform === 'win32' ? 'junction' : 'dir'
  symlinkSync(f.source, join(f.project, '.agents'), kind)
  await assert.rejects(c.apply(p), /链接/)
  assert.ok(!existsSync(join(f.source, 'skills')))
  symlinkSync(f.project, join(f.source, 'scripts'), kind)
  await assert.rejects(c.preview(), /链接/)
  assert.ok(lstatSync(join(f.project, '.agents')).isSymbolicLink())
})

test('unrelated operations and lock entries survive undo in either order', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  const existing = { version: 2, skills: { other: { source: 'vendor/another' } } }
  writeFileSync(join(f.project, 'skills-lock.json'), JSON.stringify(existing))
  await c.resolve()
  const one = await c.apply(await c.preview())
  await c.resolve()
  const two = await c.apply(await c.preview({ rename: 'second', claude: false }))
  await c.undo(one)
  assert.ok(existsSync(two.folder))
  assert.ok(!existsSync(one.folder))
  await c.undo(two)
  assert.deepEqual(JSON.parse(readFileSync(two.lock, 'utf8')), existing)
})

test('out-of-order undo removes the application-created empty lock and directories', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const one = await c.apply(await c.preview())
  await c.resolve()
  const two = await c.apply(await c.preview({ rename: 'second' }))
  await c.undo(one)
  await c.undo(two)
  assert.deepEqual(readdirSync(f.project), [])
})

test('a newly discovered global collision invalidates project preview', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const plan = await c.preview()
  f.skill(join(f.home, '.config/opencode/skills/select-products'))
  await assert.rejects(c.apply(plan), /其他来源/)
  assert.deepEqual(readdirSync(f.project), [])
})

test('T08 · offline retry keeps the installer usable for a local folder', async (t) => {
  const f = fixture(t),
    c = f.connect(true)
  f.skill()
  for (let i = 0; i < 2; i++)
    await assert.rejects(
      c.ask('source.resolve', { kind: 'github', location: 'vercel-labs/agent-skills' }),
      /重试/
    )
  assert.deepEqual(readdirSync(f.project), [])
  await c.resolve()
  const receipt = await c.apply(await c.preview())
  await c.undo(receipt)
  assert.deepEqual(readdirSync(f.project), [])
})

test('global installs merge the existing v3 lock, undo preserves unrelated preferences', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  const dir = join(f.home, '.agents')
  mkdirSync(dir)
  const bytes = JSON.stringify({
    version: 3,
    skills: { old: { source: 'local' } },
    dismissed: { prior: true },
  })
  const lock = join(dir, '.skill-lock.json')
  writeFileSync(lock, bytes)
  utimesSync(lock, 1700000000, 1700000000)
  const original = lstatSync(lock)
  await c.resolve()
  const receipt = await c.apply(await c.preview({ scope: 'global', project: undefined }))
  assert.equal(receipt.folder, join(dir, 'skills/select-products'))
  assert.equal(realpathSync(receipt.link!), receipt.folder)
  const current = JSON.parse(readFileSync(lock, 'utf8'))
  assert.equal(current.skills.old.source, 'local')
  assert.equal(current.dismissed.prior, true)
  assert.equal(current.skills['select-products'].source, f.source)
  await c.undo(receipt)
  assert.equal(readFileSync(lock, 'utf8'), bytes)
  assert.equal(lstatSync(lock).mtimeMs, original.mtimeMs)
  assert.equal(lstatSync(lock).mode, original.mode)
  assert.deepEqual(readdirSync(dir), ['.skill-lock.json'])
})

test('failure after write restores exact previous lock, project contents and reports rollback', (t) => {
  const f = fixture(t)
  f.skill()
  const history = new History(f.home)
  const original = '{ "version": 2, "skills": {} }\n'
  writeFileSync(join(f.project, 'skills-lock.json'), original)
  const input = {
    id: 'select-products',
    kind: 'local' as const,
    source: f.source,
    folder: f.source,
    entry: { sourceType: 'local' },
    content: tree(f.source),
  }
  const plan = planInstall(
    { home: f.home },
    history,
    { name: input.id, scope: 'project', project: f.project, pair: true, claude: true },
    input
  )
  const save = history.save.bind(history)
  t.mock.method(history, 'save', (op: typeof plan.operation) => {
    if (op.receipt.status === 'installed') throw new Error('simulated failure')
    save(op)
  })
  assert.throws(() => commit(plan, history), /已恢复/)
  assert.equal(history.list()[0].status, 'failed')
  assert.deepEqual(readdirSync(f.project), ['skills-lock.json'])
  assert.equal(readFileSync(plan.review.lock, 'utf8'), original)
})

test('T09 · changed file names and previous source are shown in both directions', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  await c.resolve()
  const first = await c.apply(await c.preview())
  const other = join(f.home, '新版来源')
  f.skill(other, 'select-products', '新版')
  rmSync(join(other, 'helper.js'))
  writeFileSync(join(other, 'example.txt'), 'sample')
  await c.resolve(other)
  const replacement = await c.preview()
  assert.deepEqual(replacement.changes, {
    added: ['example.txt'],
    modified: ['SKILL.md'],
    removed: ['helper.js'],
  })
  writeFileSync(join(first.folder, 'user.txt'), 'user addition')
  await assert.rejects(c.apply(replacement), /新增 user\.txt/)
  assert.equal(readFileSync(join(first.folder, 'user.txt'), 'utf8'), 'user addition')
  rmSync(join(first.folder, 'user.txt'))
  const second = await c.apply(await c.preview())
  const revert = await c.undoPreview(second)
  assert.equal(revert.source, first.source)
  assert.equal(revert.digest, first.digest)
  assert.deepEqual(revert.changes, {
    added: ['helper.js'],
    modified: ['SKILL.md'],
    removed: ['example.txt'],
  })
  await c.undo(second)
  await c.undo(first)
  assert.deepEqual(readdirSync(f.project), [])
})

test('possible credentials require explicit consent tied to a single preview', async (t) => {
  const f = fixture(t),
    c = f.connect()
  f.skill()
  for (const name of ['.env', '.env.example', 'client.pem'])
    writeFileSync(join(f.source, name), 'dummy value')
  await c.resolve()
  const plan = await c.preview()
  assert.deepEqual(plan.sensitive, ['.env', 'client.pem'])
  await assert.rejects(c.apply(plan), /凭据/)
  assert.deepEqual(readdirSync(f.project), [])
  assert.deepEqual(await c.history(), [])
  await assert.rejects(c.ask('install.apply', { ticket: plan.ticket, includeSensitive: true }), /失效/)
  const fresh = await c.preview()
  const op = await c.ask<Receipt>('install.apply', { ticket: fresh.ticket, includeSensitive: true })
  assert.equal(readFileSync(join(op.folder, '.env'), 'utf8'), 'dummy value')
  await c.undo(op)
  assert.deepEqual(readdirSync(f.project), [])
})

test('global conflict detection includes known projects and undo respects new links in another project', async (t) => {
  const f = fixture(t),
    c = f.connect()
  const other = join(f.home, '其他项目')
  f.skill()
  f.skill(join(other, '.agents/skills/select-products'))
  await c.resolve()
  const projects = [f.project, other]
  await assert.rejects(c.preview({ projects, scope: 'global', project: undefined }), /同名/)
  const item = await c.apply(await c.preview({ projects }))
  const undo = await c.ask<Review>('undo.preview', { operation: item.id, projects })
  const linked = join(other, '.agents/skills/alias')
  symlinkSync(item.folder, linked, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(c.ask('undo.apply', { ticket: undo.ticket }), /共享关系/)
  assert.equal(realpathSync(linked), item.folder)
  assert.equal((await c.history())[0].status, 'installed')
})

test('misconfigured scopes, invalid sources, malformed locks and stale link targets cannot write', async (t) => {
  const f = fixture(t),
    c = f.connect()
  await assert.rejects(c.resolve(), /技能/)
  f.skill()
  await c.resolve()
  await assert.rejects(c.preview({ scope: 'global' }), /全局/)
  await assert.rejects(c.preview({ project: f.home }), /主目录/)
  await assert.rejects(c.preview({ pair: false, claude: false }), /工具/)
  await assert.rejects(c.preview({ rename: '../other' }), /名称/)
  const lock = join(f.project, 'skills-lock.json')
  writeFileSync(lock, '{bad')
  await assert.rejects(c.preview(), /解析/)
  assert.equal(readFileSync(lock, 'utf8'), '{bad')
  rmSync(lock)
  const op = await c.apply(await c.preview())
  const undo = await c.undoPreview(op)
  rmSync(op.link!)
  symlinkSync(f.source, op.link!, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(c.ask('undo.apply', { ticket: undo.ticket }), /链接/)
  assert.ok(existsSync(op.folder))
  assert.equal(realpathSync(op.link!), f.source)
})
