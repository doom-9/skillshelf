import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { bundle, fixture, current, installer } from './client-fixture.mjs'

// A fresh build can test recovery across restarts. An explicitly supplied trusted
// bundle can additionally seed an older database for a one-way upgrade check.
function versionOf(path) {
  execFileSync('codesign', ['--verify', '--deep', '--strict', path])
  return execFileSync('plutil', ['-extract', 'SkillShelfVersion', 'raw', join(path, 'Contents/Info.plist')], {
    encoding: 'utf8',
  }).trim()
}
assert.equal(versionOf(bundle), current)
const sources = process.argv.slice(2).map((path) => resolve(path))
for (const source of sources.length ? sources : [bundle]) {
  const version = versionOf(source)
  const f = fixture()
  try {
    const before = '{"version":2,"skills":{"external":{"source":"independent"}}}\n'
    const lock = join(f.project, 'skills-lock.json')
    writeFileSync(lock, before)
    let first, replacement, removed
    const old = installer(f, source)
    try {
      first = await old.install('upgrade-sample', 'original')
      replacement = await old.install('upgrade-sample', 'replacement')
      const { ticket } = await old.rpc('manage.preview', { operation: replacement.id, action: 'remove' })
      removed = await old.rpc('manage.apply', { ticket })
    } finally {
      await old.close()
    }
    assert.equal(existsSync(first.folder), false)
    const interrupted = installer(f, source, true)
    try {
      await assert.rejects(interrupted.install('interrupted-upgrade', 'interrupted'), /No installer reply/)
    } finally {
      await interrupted.close()
    }
    const next = installer(f)
    try {
      const { receipts } = await next.rpc('history.list')
      const checkpoint = receipts.shift()
      assert.equal(checkpoint.skill, 'interrupted-upgrade')
      assert.equal(checkpoint.status, 'applying')
      const recovery = await next.rpc('manage.preview', { action: 'recover', operation: checkpoint.id })
      assert.equal(recovery.maintenance, 'recover')
      await next.rpc('manage.apply', { ticket: recovery.ticket })
      assert.ok(!existsSync(checkpoint.folder))
      assert.equal(readFileSync(lock, 'utf8'), before)
      assert.deepEqual(
        receipts.map((r) => r.id),
        [removed.id, replacement.id, first.id]
      )
      const usage = await next.rpc('storage.inspect')
      assert.deepEqual(
        usage.backups.map((b) => b.state),
        ['protected', 'protected']
      )
      assert.equal(usage.ticket, undefined)
      for (const [op, expected] of [
        [removed, 'replacement'],
        [replacement, 'original'],
      ]) {
        await next.undo(op)
        assert.equal(realpathSync(first.link), first.folder)
        assert.ok(
          readFileSync(join(first.link, 'SKILL.md'), 'utf8').includes('Synthetic fixture ' + expected)
        )
      }
      await next.undo(first)
      assert.equal(readFileSync(lock, 'utf8'), before)
      assert.deepEqual(readdirSync(f.project).sort(), ['.git', 'skills-lock.json'])
      assert.ok((await next.rpc('history.list')).receipts.every((r) => r.status === 'undone'))
    } finally {
      await next.close()
    }
    console.log(
      `PASS ${source === bundle ? `${current} restart` : `${version} → ${current}`} · interrupted recovery, receipts, backups, restore, links, original lock and undo`
    )
  } finally {
    f.dispose()
  }
}
