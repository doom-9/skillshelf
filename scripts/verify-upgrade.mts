import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { bundle, fixture, current, installer, records, text } from './client-fixture.mts'

// A fresh build can test recovery across restarts. An explicitly supplied trusted
// bundle can additionally seed an older database for a one-way upgrade check.
function versionOf(path: string) {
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
      removed = await old.manage(replacement.id, 'remove')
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
      const [checkpoint, ...receipts] = await next.history()
      assert.ok(checkpoint, 'Missing interrupted installation')
      assert.equal(checkpoint.skill, 'interrupted-upgrade')
      assert.equal(checkpoint.status, 'applying')
      await next.manage(text(checkpoint.id), 'recover')
      assert.ok(!existsSync(text(checkpoint.folder)))
      assert.equal(readFileSync(lock, 'utf8'), before)
      assert.deepEqual(
        receipts.map((r) => r.id),
        [removed.id, replacement.id, first.id]
      )
      const usage = await next.rpc({ method: 'storage.inspect' })
      assert.deepEqual(
        records(usage.backups).map((b) => b.state),
        ['protected', 'protected']
      )
      assert.equal(usage.ticket, undefined)
      for (const [op, expected] of [
        [removed, 'replacement'],
        [replacement, 'original'],
      ] as const) {
        await next.undo(op)
        assert.equal(realpathSync(first.link), first.folder)
        assert.ok(
          readFileSync(join(first.link, 'SKILL.md'), 'utf8').includes('Synthetic fixture ' + expected)
        )
      }
      await next.undo(first)
      assert.equal(readFileSync(lock, 'utf8'), before)
      assert.deepEqual(readdirSync(f.project).sort(), ['.git', 'skills-lock.json'])
      assert.ok((await next.history()).every((r) => r.status === 'undone'))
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
