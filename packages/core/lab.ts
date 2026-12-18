import { createHash, randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { LabError, protocolVersion, type Info, type Request, type Snapshot } from '../protocol/index.ts'

const id = 'product-research'
const sample = `---
name: product-research
description: 在测试项目中比较商品的采购成本、运费与毛利。
---
# 选品助手

根据用户提供的示例数据，按商品列出采购成本、运费和预计毛利。缺少数据时注明待补充。
`
const agents = ['opencode', 'codex', 'claude-code']
const marker = 'SkillShelf isolated lab v1\n'
const conflict = '测试文件或链接与预期不同。已保留现场，请在访达中核对后重新检查。'

function stat(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })
}

function requireSafe(value: unknown): asserts value {
  if (!value) throw new LabError(conflict)
}

function directory(path: string) {
  const entry = stat(path)
  if (entry) requireSafe(entry.isDirectory()) // lstat rejects a symlink or junction
  else mkdirSync(path, { mode: 0o700 })
}

function matches(path: string, text: string) {
  const entry = stat(path)
  return (
    entry?.isFile() &&
    entry.nlink === 1 &&
    entry.size === Buffer.byteLength(text) &&
    readFileSync(path).equals(Buffer.from(text))
  )
}

function create(path: string, text: string) {
  writeFileSync(path, text, { flag: 'wx', mode: 0o600 })
}

// Before the SDK is imported, redirect every global path to a private, marked temporary home.
// Neither RPC parameters nor the current working directory select the installation target.
export async function startLab() {
  const base = realpathSync(tmpdir())
  const root = join(base, 'SkillShelf-M0-v1')
  const identity = join(root, '.skillshelf-lab')
  const fresh = !stat(root)
  directory(root)
  if (process.getuid) requireSafe(stat(root)?.uid === process.getuid())
  if (fresh) create(identity, marker)
  requireSafe(matches(identity, marker))

  const home = join(root, 'Home')
  const project = join(root, '电商运营 示例')
  const source = join(root, '导入来源', id)
  const original = join(source, 'SKILL.md')
  const ignore = join(project, '.gitignore')
  const journal = join(root, 'operation')
  const lock = join(project, 'skills-lock.json')
  const shared = join(project, '.agents', 'skills', id)
  const link = join(project, '.claude', 'skills', id)
  const file = join(shared, 'SKILL.md')
  const routes = ['OpenCode', 'Codex', 'Claude Code'].map((name, i) => ({
    name,
    file: i === 2 ? join(link, 'SKILL.md') : file,
    linked: i === 2,
  }))
  const parents = ['.agents', '.claude'].flatMap((p) => [join(project, p), join(project, p, 'skills')])
  const fixed = [root, home, project, join(root, '导入来源'), source]
  if (fresh) {
    fixed.forEach(directory)
    create(original, sample)
    create(ignore, '.DS_Store\n')
  }
  requireSafe(fixed.every((path) => stat(path)?.isDirectory()))
  Object.assign(process.env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    XDG_DATA_HOME: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    CLAUDE_CONFIG_DIR: join(home, '.claude'),
    CODEX_HOME: join(home, '.codex'),
    DO_NOT_TRACK: '1',
    DISABLE_TELEMETRY: '1',
    GIT_TERMINAL_PROMPT: '0',
    PATH: '',
  })
  const sdk = await import('skills')
  const options = { scope: 'project' as const, cwd: project, agents, telemetry: false }
  // The lab contains exactly one known file. Even after a crash we can verify the
  // expected v2 lock *without* accepting an arbitrary on-disk file as our own.
  const hash = createHash('sha256')
    .update(`SKILL.md\0${Buffer.byteLength(sample)}\0${sample}`)
    .digest('hex')
  const lockText =
    JSON.stringify(
      {
        skills: {
          [id]: {
            computedHash: hash,
            source: relative(project, source).replaceAll('\\', '/'),
            sourceType: 'local',
          },
        },
        version: 2,
      },
      null,
      2
    ) + '\n'
  let ticket: string | undefined

  function inspect() {
    requireSafe(fixed.every((path) => stat(path)?.isDirectory()) && matches(identity, marker))
    requireSafe(
      matches(original, sample) && readdirSync(source).length === 1 && matches(ignore, '.DS_Store\n')
    )
    for (const path of parents) requireSafe(!stat(path) || stat(path)?.isDirectory())
    if (!stat(journal)) {
      requireSafe(!stat(lock) && parents.every((path) => !stat(path)))
      return 'ready'
    }
    const state = ['writing', 'installed', 'undoing'].find((value) => matches(journal, value))
    requireSafe(state)
    if (stat(shared)) {
      requireSafe(stat(shared)?.isDirectory() && readdirSync(shared).every((name) => name === 'SKILL.md'))
      if (stat(file)) requireSafe(matches(file, sample))
    }
    if (stat(link)) {
      requireSafe(stat(link)?.isSymbolicLink())
      const destination = resolve(link, '..', readlinkSync(link))
      requireSafe(destination === shared)
    }
    if (stat(lock)) requireSafe(matches(lock, lockText))
    for (const path of parents) {
      if (stat(path))
        requireSafe(readdirSync(path).every((name) => name === (path.endsWith('skills') ? id : 'skills')))
    }
    if (state !== 'installed') return 'interrupted'
    requireSafe(stat(file) && stat(link) && stat(lock))
    requireSafe(routes.every((r) => realpathSync(r.file) === file))
    return 'installed'
  }

  async function snapshot(): Promise<Snapshot> {
    try {
      const phase = inspect()
      if (phase === 'installed') {
        const list = await sdk.listSkills({ cwd: project, scope: 'project' })
        requireSafe(list.skills.some((s) => s.name === id && s.status === 'tracked'))
      }
      const message = {
        ready: '只会在临时项目中安装，不会修改你现有的技能。',
        installed: '已核对三个入口，均指向同一份 SKILL.md。',
        interrupted: '上次操作中断。可以撤销已完成的部分，恢复测试项目。',
      }[phase]
      return { phase, project, paths: routes, message }
    } catch (error) {
      if (!(error instanceof LabError)) throw error
      return { phase: 'conflict', project, paths: [], message: error.message }
    }
  }

  function mark(state: 'installed' | 'undoing') {
    const next = join(root, randomUUID())
    create(next, state)
    renameSync(next, journal)
  }

  async function apply(preview?: string) {
    if (!ticket || ticket !== preview) throw new LabError('预览已失效，请重新检查安装范围。')
    ticket = undefined
    requireSafe(inspect() === 'ready')
    const resolved = await sdk.resolveSource(source, { cwd: project })
    try {
      requireSafe(resolved.skills.length === 1 && resolved.skills[0].name === id && inspect() === 'ready')
      create(journal, 'writing')
      const result = await sdk.installSkills(resolved, {
        ...options,
        skills: [id],
        mode: 'symlink',
        lockfile: true,
        gitignore: false,
        duplicates: 'error',
        symlinks: 'reject',
      })
      if (result.failed.length || result.skipped.length || result.installed.length !== agents.length) {
        throw new LabError('部分入口安装失败。请重新检查并撤销本次操作。')
      }
      requireSafe(inspect() === 'interrupted' && stat(file) && stat(link) && stat(lock))
      mark('installed')
      return await snapshot()
    } finally {
      await resolved.dispose()
    }
  }

  function undo() {
    const state = inspect()
    if (state === 'ready') throw new LabError('当前没有可撤销的安装。')
    mark('undoing')
    // A recursive SDK uninstall would also remove unrecognised files. Only unlink
    // known entries and remove directories when empty, including after an interruption.
    if (stat(link)) unlinkSync(link)
    if (stat(file) && matches(file, sample)) unlinkSync(file)
    if (stat(shared)) rmdirSync(shared)
    if (stat(lock) && matches(lock, lockText)) unlinkSync(lock)
    for (const path of [...parents].reverse()) if (stat(path)) rmdirSync(path)
    requireSafe(!stat(lock) && matches(journal, 'undoing'))
    unlinkSync(journal)
    return snapshot()
  }

  return async function execute(request: Request): Promise<Snapshot | Info> {
    switch (request.method) {
      case 'engine.info':
        return { protocol: protocolVersion, runtime: process.version, sdk: sdk.version }
      case 'skills.list':
        return snapshot()
      case 'install.preview': {
        const before = await snapshot()
        if (before.phase !== 'ready') throw new LabError(before.message)
        ticket = randomUUID()
        return {
          ...before,
          preview: ticket,
          message: '新增 1 份技能、1 个共享链接和项目锁文件。原始文件保持不变。',
        }
      }
      case 'install.apply':
        return apply(request.params?.preview)
      case 'operations.undo':
        return undo()
    }
  }
}
