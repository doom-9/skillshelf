import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import type { Snapshot } from '../../protocol/index.ts'

const entry = fileURLToPath(new URL('../main.ts', import.meta.url))

function fixture(t: TestContext) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'skillshelf-test-')))
  const home = join(tmp, 'untouched')
  mkdirSync(home)
  const env = {
    ...process.env,
    TMP: tmp,
    TEMP: tmp,
    TMPDIR: tmp,
    HOME: home,
    USERPROFILE: home,
    PATH: '',
  }
  const children = new Set<ReturnType<typeof spawn>>()
  t.after(async () => {
    for (const proc of children)
      if (proc.exitCode === null) {
        proc.kill()
        await once(proc, 'exit')
      }
    assert.deepEqual(readdirSync(home), [])
    rmSync(tmp, { recursive: true, force: true })
  })
  return {
    tmp,
    connect() {
      const proc = spawn(process.execPath, [entry], { cwd: tmp, env, stdio: ['pipe', 'pipe', 'inherit'] })
      children.add(proc)
      const reader = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
      let id = 0
      return {
        async ask(method: string, preview?: string): Promise<Snapshot> {
          proc.stdin.write(
            JSON.stringify({ jsonrpc: '2.0', method, id: ++id, params: { preview } }) + '\n'
          )
          const line = await reader.next()
          assert.ok(!line.done, 'engine closed unexpectedly')
          const reply = JSON.parse(line.value)
          assert.equal(reply.id, id)
          assert.equal(reply.jsonrpc, '2.0')
          if (reply.error) throw new Error(reply.error.message)
          return reply.result
        },
        async close() {
          proc.stdin.end()
          const [code] = await once(proc, 'exit')
          assert.equal(code, 0)
          children.delete(proc)
        },
      }
    },
  }
}

test('installed skill is shared; two complete cycles leave the original project unchanged', async (t) => {
  const { ask, close } = fixture(t).connect()
  await assert.rejects(ask('unknown'), /不支持/)
  for (let n = 0; n < 2; n++) {
    const { project, preview } = await ask('install.preview')
    assert.deepEqual(readdirSync(project), ['.gitignore'])
    assert.equal((await ask('install.apply', preview)).phase, 'installed')
    const { paths } = await ask('skills.list')
    assert.deepEqual(
      paths.map((r) => r.name),
      ['OpenCode', 'Codex', 'Claude Code']
    )
    assert.equal(new Set(paths.map((r) => realpathSync(r.file))).size, 1)
    const text = readFileSync(paths[0].file, 'utf8')
    appendFileSync(paths[2].file, '\n同一份文件')
    for (const { file } of paths) assert.equal(readFileSync(file, 'utf8'), text + '\n同一份文件')
    await assert.rejects(ask('operations.undo'), /已保留/)
    assert.equal((await ask('skills.list')).phase, 'conflict')
    writeFileSync(paths[0].file, text)
    assert.equal((await ask('operations.undo')).phase, 'ready')
    assert.deepEqual(readdirSync(project), ['.gitignore'])
    assert.equal(readFileSync(join(project, '.gitignore'), 'utf8'), '.DS_Store\n')
    await assert.rejects(ask('install.apply', preview), /失效/)
  }
  await close()
})

test('preview expires and a same-name directory appearing after preview is protected', async (t) => {
  const { ask } = fixture(t).connect()
  const first = await ask('install.preview')
  const plan = await ask('install.preview')
  await assert.rejects(ask('install.apply', first.preview), /失效/)
  const path = plan.paths[0].file
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, '自定义文件')
  await assert.rejects(ask('install.apply', plan.preview), /已保留/)
  await assert.rejects(ask('operations.undo'), /已保留/)
  assert.equal(readFileSync(path, 'utf8'), '自定义文件')
})

test('a swapped directory or link cannot redirect writes outside the lab', async (t) => {
  const f = fixture(t),
    { ask } = f.connect()
  const { project, preview } = await ask('install.preview')
  const outside = join(f.tmp, 'extra')
  mkdirSync(outside)
  const parent = join(project, '.agents')
  const kind = process.platform === 'win32' ? 'junction' : 'dir'
  symlinkSync(outside, parent, kind)
  await assert.rejects(ask('install.apply', preview), /已保留/)
  unlinkSync(parent)
  const state = await ask('install.apply', (await ask('install.preview')).preview)
  const link = dirname(state.paths[2].file)
  unlinkSync(link)
  symlinkSync(outside, link, kind)
  await assert.rejects(ask('operations.undo'), /已保留/)
  assert.deepEqual(readdirSync(outside), [])
})

test('restart recognises the session, protects lock edits and can resume partial undo', async (t) => {
  const f = fixture(t),
    first = f.connect()
  const plan = await first.ask('install.preview')
  await first.ask('install.apply', plan.preview)
  await first.close()
  const second = f.connect()
  assert.equal((await second.ask('skills.list')).phase, 'installed')
  const lock = join(plan.project, 'skills-lock.json')
  const bytes = readFileSync(lock)
  appendFileSync(lock, ' ')
  await assert.rejects(second.ask('operations.undo'), /已保留/)
  assert.equal(readFileSync(lock).length, bytes.length + 1)
  writeFileSync(lock, bytes)
  await second.close()
  writeFileSync(join(dirname(plan.project), 'operation'), 'undoing')
  unlinkSync(dirname(plan.paths[2].file))
  const third = f.connect()
  assert.equal((await third.ask('skills.list')).phase, 'interrupted')
  assert.equal((await third.ask('operations.undo')).phase, 'ready')
  assert.deepEqual(readdirSync(plan.project), ['.gitignore'])
})

test('interrupted install can be undone but never removes extra documents', async (t) => {
  const f = fixture(t),
    proc = f.connect()
  const plan = await proc.ask('install.preview')
  await proc.ask('install.apply', plan.preview)
  await proc.close()
  writeFileSync(join(dirname(plan.project), 'operation'), 'writing')
  const extra = join(dirname(plan.paths[0].file), 'notes.md')
  writeFileSync(extra, '保留')
  const { ask } = f.connect()
  await assert.rejects(ask('operations.undo'), /已保留/)
  assert.equal(readFileSync(extra, 'utf8'), '保留')
  unlinkSync(extra)
  assert.equal((await ask('skills.list')).phase, 'interrupted')
  assert.equal((await ask('operations.undo')).phase, 'ready')
  assert.equal(existsSync(plan.paths[0].file), false)
})
