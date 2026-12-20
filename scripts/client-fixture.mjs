// Developer checks only. No prompts, plugins, or CLI processes are launched by the Mac app.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { name } = JSON.parse(readFileSync(join(root, 'apps/desktop/nsh.json'), 'utf8'))
export const bundle = join(root, 'build', 'desktop', `${name}.app`)
export const current = JSON.parse(readFileSync(join(root, 'packages/package.json'), 'utf8')).version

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
  function write(folder, name, marker) {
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

export function installer(f, source = bundle, interrupt = false) {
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
  let id = 0
  const closed = once(child, 'close')
  async function rpc(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
    const message = await lines.next()
    assert.ok(!message.done, 'No installer reply')
    const reply = JSON.parse(message.value)
    assert.equal(reply.id, id)
    if (reply.error) throw new Error(reply.error.message)
    return reply.result
  }
  async function install(name, marker) {
    const location = f.write(join(f.home, '导入', name), name, marker)
    await rpc('source.resolve', { kind: 'local', location })
    const { ticket } = await rpc('install.preview', {
      name,
      scope: 'project',
      project: f.project,
      pair: true,
      claude: true,
    })
    return rpc('install.apply', { ticket })
  }
  async function undo(op) {
    const { ticket } = await rpc('undo.preview', { operation: op.id })
    return rpc('undo.apply', { ticket })
  }
  async function close() {
    child.stdin.end()
    assert.equal((await closed)[0], interrupt ? 73 : 0)
  }
  return { rpc, install, undo, close }
}
