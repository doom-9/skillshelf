import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import manifest from '../packages/package.json' with { type: 'json' }
import core from '../packages/core/package.json' with { type: 'json' }
import meta from '../apps/desktop/nsh.json' with { type: 'json' }
import { licenses } from './desktop-licenses.mts'
import { createDmg, verifyDmg } from './dmg.mts'

function findNsh(): string {
  const local = join(homedir(), '.nsh/bin/nsh')
  const bin = process.env.NSH_BIN || (existsSync(local) ? local : 'nsh')
  const command =
    bin === 'nsh' ? spawnSync('which', [bin], { encoding: 'utf8' }).stdout?.trim() : resolve(bin)
  if (!command || !existsSync(command)) throw Error('Install NSH 0.10.1 or set NSH_BIN to its executable.')
  const version = execFileSync(command, ['--version'], { encoding: 'utf8' }).trim()
  if (!/^nsh 0\.10\.1(?:\s|$)/.test(version))
    throw Error(`Expected NSH 0.10.1, found ${version}. Set NSH_BIN to the pinned CLI.`)
  return command
}

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const task = process.argv[2]
if (!['dev', 'build', 'package'].includes(task)) throw Error('Expected dev, build or package')
// NSH includes SDKROOT in its native build fingerprint. Apple tools sometimes
// set it implicitly, so use the same SDK path when launched from a plain shell.
if (process.platform === 'darwin') {
  process.env.SDKROOT ||= realpathSync(
    execFileSync('/usr/bin/xcrun', ['--sdk', 'macosx', '--show-sdk-path'], { encoding: 'utf8' }).trim()
  )
}
process.env.RUSTUP_TOOLCHAIN ??= '1.100.1'
const run = (bin: string, ...args: string[]) => execFileSync(bin, args, { stdio: 'inherit' })
const start = performance.now()
const root = 'apps/desktop'
const version = manifest.version
if (version.split('-')[0] !== meta.version) throw Error('Mismatched desktop version')
const assets = resolve(root, 'resources')
const dir = resolve('build/desktop')
const nsh = findNsh()
if (
  process.versions.node !== manifest.engines.node ||
  process.arch !== 'arm64' ||
  process.platform !== 'darwin'
)
  throw Error('Use the pinned Node on Apple Silicon')
const identity = task === 'dev' ? undefined : process.env.SKILLSHELF_SIGN_IDENTITY
const profile = process.env.SKILLSHELF_NOTARY_PROFILE
const prerelease = /^\d+\.\d+\.\d+-(preview|rc)\.[1-9]\d*$/.test(version)
if (identity && !identity.startsWith('Developer ID Application: '))
  throw Error('Expected Developer ID Application identity')
if (task === 'package' && (Boolean(identity) !== Boolean(profile) || (!prerelease && !identity))) {
  throw Error(
    'Stable DMGs require Developer ID and a notary profile. Only previews and release candidates allow ad hoc signatures.'
  )
}
mkdirSync(dir, { recursive: true })
// Stage a complete signed bundle before replacing the one local application.
const stage = mkdtempSync(join(dir, '.package-'))
const target = join(dir, meta.name + '.app')
try {
  const app = join(stage, meta.name + '.app')
  const contents = join(app, 'Contents')
  const resources = join(contents, 'Resources')
  const plist = join(contents, 'Info.plist')
  const engine = join(resources, 'engine')
  const helper = join(contents, 'Helpers/node')
  // Only the distributed native host needs the developer path remapped.
  const rustflags = `${process.env.RUSTFLAGS || ''} --remap-path-prefix=${homedir()}=/builder`.trim()
  const args = [
    'package',
    // A bare `nsh run` uses Preview.tsx. Only the packaged entry uses the engine.
    join(root, 'App.tsx'),
    '--target',
    'macos',
    '--arch',
    'arm64',
    '--icon',
    join(assets, version.includes('-rc.') ? 'icon-rc.png' : 'icon.png'),
    '-o',
    stage,
  ]
  execFileSync(nsh, args, { stdio: 'inherit', env: { ...process.env, RUSTFLAGS: rustflags } })
  run(process.execPath, 'packages/node_modules/typescript/bin/tsc', '-p', 'packages/tsconfig.build.json', '--outDir', engine)
  mkdirSync(dirname(helper), { recursive: true })
  copyFileSync(process.execPath, helper)
  copyFileSync(resolve(dirname(process.execPath), '../LICENSE'), join(resources, 'Node-LICENSE.txt'))
  copyFileSync('LICENSE', join(resources, 'SkillShelf-LICENSE.txt'))
  copyFileSync(
    process.env.NSH_LICENSE || resolve(dirname(realpathSync(nsh)), '../LICENSE-APACHE'),
    join(resources, 'NSH-LICENSE-APACHE.txt')
  )
  licenses(resources)
  copyFileSync('THIRD_PARTY_NOTICES.md', join(resources, 'THIRD_PARTY_NOTICES.md'))
  if (!existsSync(join(resources, 'AppIcon.icns'))) throw Error('NSH did not generate the app icon')
  for (const [key, value] of Object.entries({
    LSMinimumSystemVersion: '26.0',
    SkillShelfVersion: version,
  }))
    run('plutil', '-replace', key, '-string', value, plist)
  mkdirSync(join(engine, 'node_modules'), { recursive: true })
  writeFileSync(join(engine, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  const included = new Set<string>()
  function include(name: string) {
    if (included.has(name)) return
    included.add(name)
    const folder = join('packages/node_modules', name)
    cpSync(folder, join(engine, 'node_modules', name), { recursive: true, dereference: true })
    const pkg: unknown = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    if (!pkg || typeof pkg !== 'object') throw Error(`Invalid manifest for ${name}`)
    if ('dependencies' in pkg && pkg.dependencies != null) {
      if (typeof pkg.dependencies !== 'object' || Array.isArray(pkg.dependencies))
        throw Error(`Invalid dependencies for ${name}`)
      for (const dep of Object.keys(pkg.dependencies)) include(dep)
    }
  }
  // Protocol is compiled beside Core. Never copy its workspace symlink or sources.
  for (const name of Object.keys(core.dependencies)) if (name !== '@skillshelf/protocol') include(name)
  const sign = [
    '--force',
    '--sign',
    identity || '-',
    '--options',
    'runtime',
    ...(identity ? ['--timestamp'] : []),
  ]
  run('codesign', ...sign, '--entitlements', join(assets, 'Node.entitlements'), helper)
  run('codesign', ...sign, app)
  run('codesign', '--verify', '--strict', '--deep', app)
  if (task === 'package') {
    const dest = resolve('dist')
    mkdirSync(dest, { recursive: true })
    const dmg = join(dest, 'SkillShelf-macOS-arm64.dmg')
    const pending = join(stage, 'packaging.dmg')
    function notarize(input: string, target: string) {
      if (!profile) throw Error('Missing notary profile')
      run('xcrun', 'notarytool', 'submit', input, '--keychain-profile', profile, '--wait')
      run('xcrun', 'stapler', 'staple', target)
      run('xcrun', 'stapler', 'validate', target)
    }
    if (identity) {
      const zip = join(stage, 'notarize.zip')
      run('ditto', '-c', '-k', '--keepParent', app, zip)
      notarize(zip, app)
      run('spctl', '--assess', '--type', 'execute', '--verbose', app)
    }
    createDmg(app, assets, pending)
    if (identity) {
      run('codesign', '--force', '--timestamp', '--sign', identity, pending)
      notarize(pending, pending)
      run(
        'spctl',
        '--assess',
        '--type',
        'open',
        '--context',
        'context:primary-signature',
        '--verbose',
        pending
      )
    }
    verifyDmg(pending, basename(app))
    const sha = createHash('sha256').update(readFileSync(pending)).digest('hex')
    writeFileSync(pending + '.sha256', `${sha}  ${basename(dmg)}\n`)
    renameSync(pending, dmg)
    renameSync(pending + '.sha256', dmg + '.sha256')
    console.log(sha, dmg)
  }
  // Ask just this checkout's Preview to quit normally once the replacement is ready.
  if (task === 'dev' && existsSync(target)) {
    run(
      '/usr/bin/osascript',
      '-l',
      'JavaScript',
      '-e',
      `
      ObjC.import('AppKit')
      function run(args) {
        const matches = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(args[0])
        for (let i = 0; i < matches.count; i++) {
          const app = matches.objectAtIndex(i)
          if (ObjC.unwrap(app.bundleURL.path) !== args[1]) continue
          if (!app.terminate) throw Error('Preview declined to quit. Finish the current operation first.')
          // AppKit delivers NSRunningApplication state changes on the main run loop.
          for (let n = 0; n < 100 && !app.terminated; n++) {
            $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05))
          }
          if (!app.terminated) throw Error('Preview is still running. Please quit it and retry.')
        }
      }`,
      meta.id,
      realpathSync(target)
    )
  }
  const previous = join(stage, 'previous')
  if (existsSync(target)) renameSync(target, previous)
  try {
    renameSync(app, target)
  } catch (error) {
    if (existsSync(previous)) renameSync(previous, target)
    throw error
  }
  console.log(version, target)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
console.log(`Build completed in ${((performance.now() - start) / 1000).toFixed(2)} s`)
if (task === 'dev') run('/usr/bin/open', target)
