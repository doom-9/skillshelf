import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { bundle as local, current, fixture } from './client-fixture.mts'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const name = basename(local)
const run = (bin: string, ...args: string[]) => execFileSync(bin, args, { encoding: 'utf8' }).trim()
const value = (app: string, key: string) => run('plutil', '-extract', key, 'raw', join(app, 'Contents/Info.plist'))
const version = current
const root = mkdtempSync(join(realpathSync(tmpdir()), 'SkillShelf Preview QA '))
const copy = join(root, name),
  mount = join(root, 'volume')
let attached = false
const f = fixture()
try {
  let source = local
  if (process.argv.includes('--dmg')) {
    const file = 'SkillShelf-macOS-arm64.dmg'
    const dmg = resolve('dist', file)
    const digest = createHash('sha256').update(readFileSync(dmg)).digest('hex')
    assert.equal(readFileSync(dmg + '.sha256', 'utf8').trim(), `${digest}  ${file}`)
    run('hdiutil', 'verify', '-quiet', dmg)
    mkdirSync(mount)
    run('diskutil', 'image', 'attach', '--readOnly', '--nobrowse', '--mountPoint', mount, dmg)
    attached = true
    source = join(mount, name)
    assert.equal(realpathSync(join(mount, 'Applications')), realpathSync('/Applications'))
    assert.deepEqual(
      readdirSync(mount)
        .filter((x) => !x.startsWith('.'))
        .sort(),
      ['Applications', name]
    )
    for (const asset of ['.DS_Store', '.background.tiff']) assert.ok(existsSync(join(mount, asset)))
  }
  cpSync(source, copy, { recursive: true, verbatimSymlinks: true })
  assert.equal(value(copy, 'CFBundleIdentifier'), 'io.github.doom-9.SkillShelf.preview')
  assert.equal(value(copy, 'SkillShelfVersion'), version)
  run('codesign', '--verify', '--strict', '--deep', copy)
  const exe = join(copy, 'Contents/MacOS', value(copy, 'CFBundleExecutable'))
  assert.equal(run('lipo', '-archs', exe), 'arm64')
  assert.ok(!readFileSync(exe).includes(homedir() + '/'), 'Embedded developer home path')
  for (const rel of [
    'Helpers/node',
    'Resources/AppIcon.icns',
    'Resources/Node-LICENSE.txt',
    'Resources/Rust-NOTICES.txt',
    'Resources/NSH-LICENSE-APACHE.txt',
    'Resources/engine/node_modules/skills/package.json',
    'Resources/engine/node_modules/yaml/package.json',
    'Resources/engine/protocol/index.js',
    'Resources/engine/core/install/rpc.js',
  ])
    assert.ok(existsSync(join(copy, 'Contents', rel)), rel)
  for (const rel of ['core/test', 'scripts', 'node_modules/typescript', 'node_modules/@skillshelf/protocol'])
    assert.ok(!existsSync(join(copy, 'Contents/Resources/engine', rel)), rel)
  const path = f.write(join(f.home, '.agents/skills', 'sample-skill'), 'sample-skill', 'synthetic')
  const before = readFileSync(join(path, 'SKILL.md'), 'utf8')
  const restricted = process.argv.includes('--isolated')
  const policy = `(version 1)(allow default)(deny network-outbound)
    (deny process-exec (require-not (subpath ${JSON.stringify(copy)})))
    (deny file-read* (subpath ${JSON.stringify(homedir())}) (subpath "/Applications/Xcode.app") (subpath "/Library/Developer") (subpath "/opt/homebrew") (subpath "/usr/local"))`
  const opts = { env: { ...f.env, CFFIXED_USER_HOME: f.home }, cwd: f.temp }
  if (restricted)
    assert.notEqual(spawnSync('/usr/bin/sandbox-exec', ['-p', policy, '/usr/bin/true'], opts).status, 0)
  const child = restricted ? spawn('/usr/bin/sandbox-exec', ['-p', policy, exe], opts) : spawn(exe, [], opts)
  const exit = once(child, 'close')
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  try {
    await delay(3000)
    assert.equal(child.exitCode, null, output)
    const logs = readdirSync(f.home, { recursive: true, encoding: 'utf8' })
      .filter((x) => x.endsWith('app.log'))
      .map((x) => readFileSync(join(f.home, x), 'utf8'))
      .join('')
    assert.doesNotMatch(output + logs, /ERROR|bundle failed|uncaught|panicked/i)
    const pid = run('pgrep', '-P', String(child.pid)).split('\n')
    assert.equal(pid.length, 1)
    const args = run('ps', '-p', pid[0], '-o', 'command=')
    assert.ok(args.includes(join(copy, 'Contents/Helpers/node')) && args.endsWith('--library'), args)
    assert.ok(!args.includes('allow-fs-write'))
    assert.equal(readFileSync(join(path, 'SKILL.md'), 'utf8'), before)
    assert.ok(!existsSync(join(f.home, 'Library/Application Support/SkillShelf/installs.sqlite')))
    console.log(
      'PASS',
      version,
      'standalone, signature, one read-only engine, isolated home, empty PATH',
      restricted ? 'sandboxed' : ''
    )
  } finally {
    child.kill()
    await exit
  }
} finally {
  f.dispose()
  // Remove the transient QA registration while the test copy still exists.
  const registry =
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
  if (existsSync(copy) && existsSync(registry)) spawnSync(registry, ['-u', copy])
  if (attached) run('diskutil', 'eject', mount)
  rmSync(root, { recursive: true, force: true })
}
