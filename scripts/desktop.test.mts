import { test } from 'node:test'
import assert from 'node:assert/strict'
import { current, destination, filter, newest, saveHit, type Options } from '../apps/desktop/src/domain.ts'
import type { LibraryItem, Receipt } from '../packages/protocol/index.ts'

test('project overrides apply before searching, inherited globals remain visible', () => {
  const make = (
    id: string,
    aliases: string[],
    project?: string,
    status: LibraryItem['status'] = 'normal'
  ): LibraryItem => ({
    id,
    skillID: id,
    aliases,
    project,
    files: [],
    routes: [{ tool: 'Codex', state: 'expected', reason: 'Test route' }],
    status,
  })
  const items = [
    make('global', ['x', 'alt']),
    make('project', ['alt'], '/a', 'conflict'),
    make('other', ['b'], '/b'),
    make('shared', ['c']),
  ]
  const rows = (s: string, q = '', issue = '') => filter(items, s, issue, q, false, (v) => v.id).map((v) => v.id)
  assert.deepEqual(rows('/a'), ['project', 'shared'])
  assert.deepEqual(rows('/a', 'global'), [])
  assert.deepEqual(rows('issues', '', 'conflict'), ['project'])
  assert.deepEqual(rows('global'), ['global', 'shared'])
  assert.deepEqual(rows('Codex', 'shared'), ['shared'])
  assert.deepEqual(rows('Claude Code'), [])
})
test('current project wins and a forgotten default always asks', () => {
  const defaults: Options = { language: 'system', theme: 'system', tools: 'all', scope: 'ask' }
  assert.equal(destination('/a', { ...defaults, scope: 'global' }, ['/a']), '/a')
  assert.equal(destination('all', { ...defaults, scope: 'project', project: '/b' }, ['/a']), '')
  assert.equal(destination('all', defaults, []), '')
})
test('removed items block earlier installations until restored', () => {
  const a: Receipt = {
    id: 'install',
    folder: 'a',
    status: 'installed',
    skill: 'sample',
    source: 'a',
    kind: 'local',
    tools: ['Codex'],
    lock: 'lock',
    count: 1,
    bytes: 10,
    digest: 'abc',
    replacing: false,
    created: '2026-12-19T11:00:00.000Z',
    message: 'Installed',
  }
  const b: Receipt = { ...a, id: 'remove', action: 'remove', status: 'removed' }
  assert.deepEqual(current([{ ...a, status: 'failed' }, b, a]), [b])
  assert.deepEqual(current([{ ...b, status: 'undone' }, a]), [a])
})
test('local history stores only the public identity and Mac reference date', () => {
  const h = { name: 'sample', repository: 'Demo/R', instructions: 'private', rank: 3, partial: false }
  const v = saveHit(saveHit([], h), { ...h, repository: 'demo/r' })
  assert.equal(v.length, 1)
  assert.deepEqual(Object.keys(v[0]).sort(), ['date', 'name', 'repository'])
  assert.ok(Math.abs(v[0].date + 978307200 - Date.now() / 1000) < 2)
  assert.deepEqual(saveHit(v, h, true), [])
})
test('manual releases reject invalid assets, drafts, malformed tags and downgrades', () => {
  const asset = { name: 'SkillShelf-macOS-arm64.dmg', state: 'uploaded' }
  const release = (tag: string) => ({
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
