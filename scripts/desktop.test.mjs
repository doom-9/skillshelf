import { test } from 'node:test'
import assert from 'node:assert/strict'
import { current, destination, filter, newest, saveHit } from '../apps/desktop/src/domain.ts'

test('project overrides apply before searching, inherited globals remain visible', () => {
  const make = (id, aliases, project, status = 'normal') => ({
    id,
    skillID: id,
    aliases,
    project,
    files: [],
    routes: [{ tool: 'Codex' }],
    status,
  })
  const items = [
    make('global', ['x', 'alt']),
    make('project', ['alt'], '/a', 'conflict'),
    make('other', ['b'], '/b'),
    make('shared', ['c']),
  ]
  const rows = (s, q = '', issue = '') => filter(items, s, issue, q, false, (v) => v.id).map((v) => v.id)
  assert.deepEqual(rows('/a'), ['project', 'shared'])
  assert.deepEqual(rows('/a', 'global'), [])
  assert.deepEqual(rows('issues', '', 'conflict'), ['project'])
  assert.deepEqual(rows('global'), ['global', 'shared'])
  assert.deepEqual(rows('Codex', 'shared'), ['shared'])
  assert.deepEqual(rows('Claude Code'), [])
})
test('current project wins and a forgotten default always asks', () => {
  assert.equal(destination('/a', { scope: 'global' }, ['/a']), '/a')
  assert.equal(destination('all', { scope: 'project', project: '/b' }, ['/a']), '')
  assert.equal(destination('all', { scope: 'ask' }, []), '')
})
test('removed items block earlier installations until restored', () => {
  const a = { folder: 'a', status: 'installed' },
    b = { folder: 'a', status: 'removed' }
  assert.deepEqual(current([{ folder: 'a', status: 'failed' }, b, a]), [b])
  assert.deepEqual(current([{ ...b, status: 'undone' }, a]), [a])
})
test('local history stores only the public identity and Mac reference date', () => {
  const h = { name: 'sample', repository: 'Demo/R', instructions: 'private', rank: 3 }
  const v = saveHit(saveHit([], h), { ...h, repository: 'demo/r' })
  assert.equal(v.length, 1)
  assert.deepEqual(Object.keys(v[0]).sort(), ['date', 'name', 'repository'])
  assert.ok(Math.abs(v[0].date + 978307200 - Date.now() / 1000) < 2)
  assert.deepEqual(saveHit(v, h, true), [])
})
test('manual releases reject invalid assets, drafts, malformed tags and downgrades', () => {
  const asset = { name: 'SkillShelf-macOS-arm64.dmg', state: 'uploaded' }
  const release = (tag) => ({
    tag_name: 'v' + tag,
    prerelease: tag.includes('-'),
    draft: false,
    assets: [asset],
  })
  const list = ['0.9.0-preview.1', '1.0.0-preview.10', '1.0.0-rc.1', '2.0.0-rc.1/bad'].map(release)
  assert.equal(newest(list, '1.0.0-rc.1'), '')
  assert.equal(newest([...list, release('1.0.0')], '1.0.0-rc.1'), 'v1.0.0')
  assert.equal(newest([...list, release('1.0.0'), release('2.0.0-preview.1')], '1.0.0'), '')
  assert.throws(() =>
    newest(
      [
        { ...release('3.0.0'), draft: true },
        { ...release('4.0.0'), assets: [] },
      ],
      '1.0.0-rc.1'
    )
  )
})
