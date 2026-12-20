import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { compareSources, scanLibrary } from '../library.ts'

function setup(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'SkillShelf 只读 ')))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const path = (text: string) => join(home, text)
  const make = (text: string) => mkdirSync(path(text), { recursive: true })
  function file(name: string, content: string) {
    make(dirname(name))
    writeFileSync(path(name), content)
  }
  function skill(name: string, description = '一段说明') {
    file(
      name + '/SKILL.md',
      `---\nname: ${name.split('/').at(-1)}\ndescription: ${description}\n---\n# 技能`
    )
  }
  function link(name: string, to: string) {
    make(dirname(name))
    symlinkSync(path(to), path(name), process.platform === 'win32' ? 'junction' : 'dir')
  }
  function tree() {
    const result: unknown[] = []
    function walk(root: string) {
      for (const name of readdirSync(root).sort()) {
        const f = join(root, name),
          entry = lstatSync(f)
        result.push([
          f,
          entry.mtimeMs,
          entry.mode,
          entry.isSymbolicLink() ? readlinkSync(f) : entry.isFile() ? readFileSync(f, 'utf8') : null,
        ])
        if (entry.isDirectory()) walk(f)
      }
    }
    walk(home)
    return result
  }
  return {
    home,
    make,
    file,
    skill,
    link,
    path,
    tree,
    scan: (...projects: string[]) => scanLibrary({ home, projects: projects.map(path) }),
  }
}

test('T04 · combines aliases by target, handles multiline metadata, dangling links and missing headers without writes', (t) => {
  const f = setup(t)
  f.skill('工具.app/Contents/助手', '>-\n  电商\n  运营')
  f.link('.claude/skills/助手', '工具.app/Contents/助手')
  f.link('.agents/skills/助手', '工具.app/Contents/助手')
  f.link('.config/opencode/skills/alias', '工具.app/Contents/助手')
  f.link('.agents/skills/broken', '不存在')
  f.file('.agents/skills/draft/SKILL.md', '# 测试正文保留在磁盘')
  f.file('.config/opencode/skills/flat.md', '---\ndescription: test\n---\n')
  f.skill('.agents/skills/draft/child')
  f.skill('.codex/skills/.system/hidden')
  const before = f.tree()
  const { items } = f.scan()
  assert.equal(items.length, 4)
  const same = items.find((s) => s.aliases.includes('助手'))!
  assert.equal(same.files.length, 1)
  assert.equal(same.files[0].entries.length, 3)
  assert.equal(same.files[0].description, '电商 运营')
  assert.equal(items.find((s) => s.skillID === 'broken')?.status, 'problem')
  assert.match(items.find((s) => s.skillID === 'draft')!.files[0].issue!, /缺少/)
  assert.deepEqual(
    items.find((s) => s.skillID === 'flat')?.routes.map((r) => r.tool),
    ['OpenCode']
  )
  assert.ok(!JSON.stringify(items).includes('测试正文保留在磁盘'))
  assert.deepEqual(f.tree(), before)
})

test('T05 · distinguishes independent copies, conflicts and agent-specific source precedence', (t) => {
  const f = setup(t)
  f.skill('.config/opencode/skills/browser', 'A')
  f.skill('.agents/skills/browser', 'B')
  f.link('.claude/skills/browser', '.agents/skills/browser')
  f.skill('.agents/skills/copy')
  f.skill('.claude/skills/copy')
  const items = f.scan().items
  const skill = items.find((s) => s.skillID === 'browser')!
  assert.equal(skill.status, 'conflict')
  assert.equal(skill.files.length, 2)
  assert.deepEqual(
    skill.routes.map((r) => [r.tool, skill.files[r.source!].description]),
    [
      ['OpenCode', 'A'],
      ['Codex', 'B'],
      ['Claude Code', 'B'],
    ]
  )
  assert.equal(items.find((s) => s.skillID === 'copy')?.status, 'duplicate')
})

test('T06 · projects stay independent; repository bounds and per-tool inheritance are respected', (t) => {
  const f = setup(t)
  f.skill('.agents/skills/global')
  f.skill('.claude/skills/both', 'personal')
  f.skill('team/.agents/skills/ancestor')
  f.make('team/商店/.git')
  f.make('team/商店/subfolder')
  f.skill('team/商店/.agents/skills/global', 'override')
  f.skill('team/商店/.claude/skills/both', 'project')
  f.skill('team/商店/.opencode/skills/pick', '电商')
  f.skill('开发/.opencode/skills/pick', '开发')
  const before = f.tree()
  const { items, notices } = f.scan('team/商店/subfolder', '开发', '已移除')
  const local = items.filter((s) => s.project === f.path('team/商店/subfolder'))
  assert.equal(items.filter((s) => !s.project).length, 2)
  assert.deepEqual(
    local.find((s) => s.skillID === 'ancestor')!.routes.map((r) => r.tool),
    ['OpenCode']
  )
  const overlap = local.find((s) => s.skillID === 'global')!
  assert.equal(overlap.routes.find((r) => r.tool === 'Codex')?.state, 'multiple')
  assert.equal(overlap.files[overlap.routes[0].source!].description, 'override')
  const both = local.find((s) => s.skillID === 'both')!
  assert.equal(
    both.files[both.routes.find((r) => r.tool === 'Claude Code')!.source!].description,
    'personal'
  )
  assert.deepEqual(
    items.filter((s) => s.skillID === 'pick').map((s) => s.files.map((file) => file.description)),
    [['电商'], ['开发']]
  )
  assert.equal(notices.length, 1)
  assert.equal(notices[0].project, f.path('已移除'))
  assert.deepEqual(f.tree(), before)
})

test('skips unsupported files, detects malformed YAML and bounded input, reports inaccessible roots', (t) => {
  const f = setup(t)
  f.file('.config/opencode/skills/bad.md', '---\nname: [\n---\n')
  f.file('.agents/skills/huge/SKILL.md', 'x'.repeat(1024 * 1024 + 1))
  f.skill('.agents/skills/node_modules/skip')
  f.skill('.agents/skills/users/visible')
  f.file('.claude/skills', 'not a directory')
  if (process.getuid?.() !== 0 && process.platform !== 'win32') {
    f.make('.codex/skills')
    chmodSync(f.path('.codex/skills'), 0)
  }
  const { items, notices } = f.scan()
  if (existsSync(f.path('.codex/skills'))) {
    chmodSync(f.path('.codex/skills'), 0o700)
    assert.ok(notices.some((n) => n.message.includes('权限')))
  }
  assert.ok(notices.some((n) => n.path.includes('.claude')))
  assert.equal(items.length, 3)
  assert.equal(items.filter((s) => s.status === 'problem').length, 2)
})

test('same Codex name across distinct folders is flagged without merging display names for other tools', (t) => {
  const f = setup(t)
  f.file('.agents/skills/one/SKILL.md', '---\nname: common\ndescription: one\n---\n')
  f.file('.codex/skills/two/SKILL.md', '---\nname: common\ndescription: two\n---\n')
  f.file('.config/opencode/skills/three/SKILL.md', '---\nname: common\ndescription: three\n---\n')
  const { items } = f.scan()
  assert.equal(items.length, 2)
  const conflict = items.find((i) => i.status === 'conflict')!
  assert.deepEqual(conflict.aliases, ['one', 'two'])
  assert.equal(conflict.routes.find((r) => r.tool === 'Codex')?.state, 'multiple')
  assert.equal(conflict.routes.find((r) => r.tool === 'OpenCode')?.state, 'expected')
})

test('source comparison reads only scanned entries, bounds long excerpts, and rejects stale files or links', (t) => {
  const f = setup(t)
  const header = '---\nname: sample\ndescription: test\n---\n'
  const prefix = header + 'sample\n'.repeat(6000)
  f.file('.agents/skills/sample/SKILL.md', prefix + 'first\n' + 'a'.repeat(30500))
  f.file('external/SKILL.md', prefix + 'second\n' + 'b'.repeat(30500))
  f.link('.claude/skills/sample', 'external')
  const before = f.tree(),
    library = f.scan(),
    item = library.items[0]
  const params = {
    item: item.id,
    indices: [0, 1] as [number, number],
    fingerprints: item.files.map((f) => f.fingerprint!) as [string, string],
  }
  const result = compareSources(library, params)
  assert.equal(result.firstDifference, 6005)
  assert.equal(result.identical, false)
  assert.ok(result.sides.every((s) => s.truncated && s.text.length <= 24000 && s.line === 6002))
  assert.match(result.sides[0].text, /first/)
  assert.match(result.sides[1].text, /second/)
  assert.throws(() => compareSources(undefined, params), /重新扫描/)
  assert.throws(() => compareSources(library, { ...params, indices: [1, 1] }), /重新扫描/)
  assert.throws(() => compareSources(library, { ...params, indices: [0, 10] }), /重新扫描/)
  assert.throws(() => compareSources(library, { ...params, fingerprints: ['x', 'y'] }), /重新扫描/)
  assert.deepEqual(f.tree(), before)
  rmSync(f.path('.claude/skills/sample'))
  f.link('.claude/skills/sample', '.agents/skills/sample')
  assert.throws(() => compareSources(library, params), /重新扫描/)
  rmSync(f.path('.claude/skills/sample'))
  f.link('.claude/skills/sample', 'external')
  f.file('external/SKILL.md', header + 'changed')
  assert.throws(() => compareSources(library, params), /重新扫描/)
})

test('comparison distinguishes matching bytes, line endings and an added final line', (t) => {
  const f = setup(t)
  const original = '---\nname: sample\ndescription: test\n---\nBody'
  f.file('.agents/skills/sample/SKILL.md', original)
  function compare(text: string) {
    f.file('.claude/skills/sample/SKILL.md', text)
    const library = f.scan(),
      item = library.items[0]
    return compareSources(library, {
      item: item.id,
      indices: [0, 1],
      fingerprints: [item.files[0].fingerprint!, item.files[1].fingerprint!],
    })
  }
  assert.equal(compare(original).identical, true)
  const crlf = compare(original.replaceAll('\n', '\r\n'))
  assert.equal(crlf.identical, false)
  assert.equal(crlf.firstDifference, undefined)
  const appended = compare(original + '\nMore')
  assert.equal(appended.firstDifference, 5)
  assert.equal(appended.sides[1].total, 6)
})

test('library RPC cannot dispatch installation, create a lab or write to the user directory', (t) => {
  const f = setup(t)
  f.skill('.agents/skills/browser')
  const before = f.tree()
  const requests = ['library.scan', 'install.apply', 'operations.undo']
    .map((method, id) => JSON.stringify({ jsonrpc: '2.0', method, id, params: { projects: [] } }))
    .join('\n')
  const reply = execFileSync(
    process.execPath,
    [
      '--permission',
      '--allow-fs-read=*',
      fileURLToPath(new URL('../main.ts', import.meta.url)),
      '--library',
    ],
    {
      cwd: f.home,
      input: requests + '\n',
      encoding: 'utf8',
      env: {
        HOME: f.home,
        USERPROFILE: f.home,
        TMPDIR: f.home,
        TEMP: f.home,
        TMP: f.home,
        PATH: '',
        SystemRoot: process.env.SystemRoot,
      },
    }
  )
  const lines = reply
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
  assert.equal(lines[0].result.items[0].skillID, 'browser')
  assert.deepEqual(
    lines.slice(1).map((r) => r.error.code),
    [-32601, -32601]
  )
  assert.deepEqual(f.tree(), before)
})
