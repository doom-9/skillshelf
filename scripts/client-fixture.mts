// Developer checks only. No prompts, plugins, or CLI processes are launched by the Mac app.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import desktop from '../apps/desktop/nsh.json' with { type: 'json' }
import manifest from '../packages/package.json' with { type: 'json' }
import type { InstallerRequest, Receipt } from '../packages/protocol/index.ts'

export const bundle = join(import.meta.dirname, '..', 'build', 'desktop', `${desktop.name}.app`)
export const current = manifest.version

// Clients and previous app versions can return different JSON shapes. Check the fields we use.
export function record(value: unknown) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object')
  return value as Record<string, unknown>
}

export function records(value: unknown) {
  assert.ok(Array.isArray(value), 'Expected a list')
  return value.map(record)
}

export function text(value: unknown) {
  assert.ok(typeof value === 'string', 'Expected a string')
  return value
}

export function installerResult(line: string, id: number) {
  const reply = record(JSON.parse(line))
  assert.equal(reply.jsonrpc, '2.0', 'Invalid installer protocol')
  assert.equal(reply.id, id, 'Mismatched installer response')
  if ('error' in reply) throw new Error(text(record(reply.error).message))
  return record(reply.result)
}

export function fixture() {
  const temp = mkdtempSync(join(realpathSync(tmpdir()), 'SkillShelf QA '))
  const home = join(temp, '用户'),
    project = join(home, '测试 项目')
  for (const dir of [join(project, '.git'), join(home, '.claude'), join(home, '.codex')])
    mkdirSync(dir, { recursive: true })
  const env = {
    HOME: home,
    USERPROFILE: home,
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    PATH: '',
    LANG: 'en_US.UTF-8',
  }
  function write(folder: string, name: string, marker: string) {
    mkdirSync(folder, { recursive: true })
    writeFileSync(
      join(folder, 'SKILL.md'),
      `---\nname: ${name}\ndescription: SkillShelf ${marker}\n---\nSynthetic fixture ${marker}.\n`
    )
    return folder
  }
  return {
    temp,
    home,
    project,
    env,
    write,
    dispose: () => rmSync(temp, { recursive: true, force: true }),
  }
}

export function installer(f: ReturnType<typeof fixture>, source = bundle, interrupt = false) {
  const contents = join(source, 'Contents')
  const historyModule = pathToFileURL(join(contents, 'Resources/engine/core/install/history.js')).href
  const simulateExit = `import {History} from ${JSON.stringify(historyModule)}
    const save=History.prototype.save
    History.prototype.save=function(op,start){save.call(this,op,start); if(op.journal?.phase==='已写入来源记录') process.exit(73)}`
  const child = spawn(
    join(contents, 'Helpers/node'),
    [
      '--permission',
      '--allow-fs-read=*',
      '--allow-fs-write=*',
      ...(interrupt ? ['--import=data:text/javascript,' + encodeURIComponent(simulateExit)] : []),
      join(contents, 'Resources/engine/core/install/rpc.js'),
    ],
    { cwd: f.project, env: f.env, stdio: ['pipe', 'pipe', 'inherit'], timeout: 90000 }
  )
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let sequence = 0
  const closed = once(child, 'close')
  async function rpc(request: InstallerRequest) {
    const id = ++sequence
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, ...request }) + '\n')
    const message = await lines.next()
    assert.ok(!message.done, 'No installer reply')
    return installerResult(message.value, id)
  }
  async function install(name: string, marker: string) {
    const location = f.write(join(f.home, '导入', name), name, marker)
    await rpc({ method: 'source.resolve', params: { kind: 'local', location } })
    const { ticket } = await rpc({
      method: 'install.preview',
      params: { name, scope: 'project', project: f.project, pair: true, claude: true },
    })
    const op = await rpc({ method: 'install.apply', params: { ticket: text(ticket) } })
    return { id: text(op.id), folder: text(op.folder), link: text(op.link), lock: text(op.lock) }
  }
  async function manage(operation: string, action: 'remove' | 'recover') {
    const review = await rpc({ method: 'manage.preview', params: { operation, action } })
    assert.equal(review.maintenance, action)
    const op = await rpc({ method: 'manage.apply', params: { ticket: text(review.ticket) } })
    return { id: text(op.id) }
  }
  async function undo(op: Pick<Receipt, 'id'>) {
    const { ticket } = await rpc({ method: 'undo.preview', params: { operation: op.id } })
    return rpc({ method: 'undo.apply', params: { ticket: text(ticket) } })
  }
  async function history() {
    return records((await rpc({ method: 'history.list' })).receipts)
  }
  async function close() {
    child.stdin.end()
    assert.equal((await closed)[0], interrupt ? 73 : 0)
  }
  return { rpc, install, manage, undo, history, close }
}
