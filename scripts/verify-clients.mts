import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { scanLibrary } from '../packages/core/library.ts'
import { fixture, installer, record, records, text } from './client-fixture.mts'

// Only ask the clients for local registrations. Do not inherit credentials or the user's config.
const names = ['opencode', 'codex', 'claude'] as const
type Client = (typeof names)[number]
type Registration = { name: string; description: string }
const binaries = Object.fromEntries(
  names.map((name) => [name, execFileSync('/usr/bin/which', [name], { encoding: 'utf8' }).trim()])
)
const f = fixture()
const env = {
  ...f.env,
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
  XDG_CONFIG_HOME: join(f.home, '.config'),
  XDG_DATA_HOME: join(f.home, '.local/share'),
  XDG_STATE_HOME: join(f.home, '.local/state'),
  XDG_CACHE_HOME: join(f.home, '.cache'),
  CODEX_HOME: join(f.home, '.codex'),
  CLAUDE_CONFIG_DIR: join(f.home, '.claude'),
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_PASSWORD: randomUUID(),
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  DISABLE_TELEMETRY: '1',
  DISABLE_AUTOUPDATER: '1',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:1',
  OPENAI_BASE_URL: 'http://127.0.0.1:1',
}
const options = { cwd: f.project, env, timeout: 25000 }
const run = (name: Client, ...args: string[]) =>
  execFileSync(binaries[name], args, { ...options, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim()

function registrations(entries: Record<string, unknown>[], key: 'id' | 'name' = 'name'): Registration[] {
  return entries
    .filter((entry) => text(entry[key]).startsWith('ss-'))
    .map((entry) => ({ name: text(entry[key]), description: text(entry.description) }))
}

async function read(
  name: Client,
  flags: string[],
  messages: object[],
  accept: (line: string) => Registration[] | undefined
) {
  const child = spawn(binaries[name], flags, { ...options, stdio: ['pipe', 'pipe', 'ignore'] })
  const closed = once(child, 'close')
  try {
    const lines = createInterface({ input: child.stdout })
    for (const message of messages) child.stdin.write(JSON.stringify(message) + '\n')
    for await (const line of lines) {
      const data = accept(line)
      if (data) return data
    }
    throw new Error(`${name} did not return a local skill list`)
  } finally {
    child.stdin.end()
    child.kill()
    await closed
  }
}

function openCode() {
  // Keep a private server alive between location initialization and the skill lookup.
  return read('opencode', ['serve', '--hostname', '127.0.0.1', '--port', '0'], [], (line) => {
    const server = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    if (!server) return
    const api = (method: 'location.get' | 'skill.list') => {
      const location = `location[directory]=${f.project}`
      return record(JSON.parse(run('opencode', 'api', '--server', server, method, '--param', location)))
    }
    assert.equal(api('location.get').directory, f.project)
    // A newly opened location can list built-ins before local folders are indexed.
    for (let attempt = 0; attempt < 6; attempt++) {
      const skills = registrations(records(api('skill.list').data), 'id')
      if (
        skills.some((s) => s.name === pair) &&
        skills.some((s) => s.name === personal) &&
        skills.some((s) => s.name === conflict && s.description === 'SkillShelf native-project')
      )
        return skills
    }
    throw new Error('OpenCode did not register the expected local sources')
  })
}
function codex() {
  return read(
    'codex',
    ['app-server', '--stdio'],
    [
      { id: 1, method: 'initialize', params: { clientInfo: { name: 'skillshelf', version: '0.9.0' } } },
      { method: 'initialized' },
      { id: 2, method: 'skills/list', params: { cwds: [f.project], forceReload: true } },
    ],
    (line) => {
      const message = record(JSON.parse(line))
      if (message.id !== 2) return
      const [project] = records(record(message.result).data)
      assert.ok(project, 'Missing Codex project')
      return registrations(records(project.skills).filter((s) => s.enabled))
    }
  )
}
function claude() {
  return read(
    'claude',
    [
      '-p',
      '--verbose',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--no-session-persistence',
      '--strict-mcp-config',
      '--mcp-config',
      '{"mcpServers":{}}',
      '--setting-sources',
      'user,project',
    ],
    [{ type: 'control_request', request_id: 'skillshelf', request: { subtype: 'initialize' } }],
    (line) => {
      const message = record(JSON.parse(line))
      if (message.type !== 'control_response') return
      const response = record(record(message.response).response)
      return registrations(records(response.commands))
    }
  )
}

const shared = 'ss-shared',
  conflict = 'ss-conflict',
  pair = 'ss-pair',
  personal = 'ss-personal'
async function check(installed: boolean) {
  const { items } = scanLibrary({ home: f.home, projects: [f.project] })
  const all = await Promise.allSettled([openCode(), codex(), claude()])
  for (const [i, tool] of (['OpenCode', 'Codex', 'Claude Code'] as const).entries()) {
    const result = all[i]
    if (result.status === 'rejected') throw result.reason
    const entries = result.value
    const observed = entries
      .map((s) => s.name + ' ' + s.description.replace(/ \((user|project)\)$/, ''))
      .sort()
    console.log(tool, observed.join(', '))
    const expected = []
    for (const id of [shared, conflict, pair, personal]) {
      const candidates = items.filter((x) => x.skillID === id)
      const item = candidates.find((x) => x.project === f.project) ?? candidates[0]
      const route = item?.routes.find((x) => x.tool === tool)
      if (route?.state === 'multiple')
        expected.push(
          ...item.files
            .filter((file) => file.entries.some((e) => e.tools.includes(tool)))
            .map((file) => id + ' ' + file.description)
        )
      else if (route?.source != null) expected.push(id + ' ' + item.files[route.source].description)
      else assert.ok(!route, `Unexpected uncertain route for ${id} in ${tool}`)
    }
    assert.equal(
      entries.some((s) => s.name === shared),
      installed
    )
    assert.deepEqual(observed, expected.sort(), `${tool} differs from the SkillShelf scan`)
  }
}
try {
  for (const name of names) console.log(run(name, '--version'))
  for (const [prefix, marker] of [
    ['.config/opencode', 'native-user'],
    ['.agents', 'agents-user'],
    ['.claude', 'claude-user'],
    ['.codex', 'legacy-user'],
    ['测试 项目/.agents', 'agents-project'],
    ['测试 项目/.claude', 'claude-project'],
    ['测试 项目/.opencode', 'native-project'],
  ]) {
    f.write(join(f.home, prefix, 'skills', conflict), conflict, marker)
  }
  f.write(join(f.project, '.agents/skills', pair), pair, 'pair')
  f.write(join(f.home, '.claude/skills', personal), personal, 'personal')
  const c = installer(f)
  try {
    const op = await c.install(shared, 'installed')
    await check(true)
    await c.undo(op)
    await check(false)
    console.log('PASS local client registrations, same-name source selection, install and undo')
  } finally {
    await c.close()
  }
} finally {
  f.dispose()
}
