import { execFileSync } from 'node:child_process'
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
import { licenses } from './desktop-licenses.mjs'
import { dmgPython, findNsh } from './desktop-tools.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const [task = 'check', ...args] = process.argv.slice(2)
const buildsApp = ['dev', 'build', 'package'].includes(task)
// NSH includes SDKROOT in its native build fingerprint. Apple tools sometimes
// set it implicitly, so use the same SDK path when launched from a plain shell.
if (process.platform === 'darwin' && (buildsApp || task === 'check')) {
  process.env.SDKROOT ||= realpathSync(
    execFileSync('/usr/bin/xcrun', ['--sdk', 'macosx', '--show-sdk-path'], { encoding: 'utf8' }).trim()
  )
}
process.env.RUSTUP_TOOLCHAIN ??= '1.100.1'
if (buildsApp || task === 'check')
  process.env.RUSTFLAGS = `${process.env.RUSTFLAGS || ''} --remap-path-prefix=${homedir()}=/builder`.trim()
const run = (bin, ...args) => execFileSync(bin, args, { stdio: 'inherit' })
const start = performance.now()
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const manifest = json('package.json')
const root = 'apps/desktop'
const meta = json(`${root}/nsh.json`)
const version = manifest.version
if (version.split('-')[0] !== meta.version) throw Error('Mismatched desktop version')
const assets = resolve(root, 'resources')
const dir = resolve('build/desktop')
const nsh = findNsh()
const table = JSON.stringify(json(join(assets, 'en.json')))
const generated = `${root}/src/generated.ts`
const source = `export const version = '${version}'\nexport const messages: Record<string,string> = ${table}\n`
if (!existsSync(generated) || readFileSync(generated, 'utf8') !== source) writeFileSync(generated, source)
if (!buildsApp) {
  process.chdir(root)
  if (task === 'test') mkdirSync('.nsh/screenshots', { recursive: true })
  run(nsh, task, ...args)
  process.exit(0)
}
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
// Python is only required for the distribution image, never for a local build.
const python = task === 'package' ? dmgPython() : undefined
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
  run(
    nsh,
    'package',
    root,
    '--target',
    'macos',
    '--arch',
    'arm64',
    '--icon',
    join(assets, version.includes('-rc.') ? 'icon-rc.png' : 'icon.png'),
    '-o',
    stage
  )
  run(process.execPath, 'node_modules/typescript/bin/tsc', '--outDir', join(stage, 'engine'))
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
  rmSync(engine, { recursive: true, force: true })
  mkdirSync(join(engine, 'node_modules'), { recursive: true })
  writeFileSync(join(engine, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  for (const folder of ['core', 'protocol'])
    cpSync(join(stage, 'engine', folder), join(engine, folder), {
      recursive: true,
      filter: (src) => !src.endsWith('/test'),
    })
  const included = new Set()
  function include(name) {
    if (included.has(name)) return
    included.add(name)
    const folder = join('node_modules', name)
    cpSync(folder, join(engine, folder), { recursive: true, dereference: true })
    for (const dep of Object.keys(json(join(folder, 'package.json')).dependencies ?? {})) include(dep)
  }
  for (const name of Object.keys(manifest.dependencies)) include(name)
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
    function notarize(input, target) {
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
    run(
      python,
      '-I',
      '-m',
      'dmgbuild',
      '-s',
      'scripts/dmg-layout.py',
      '-D',
      `app=${app}`,
      '-D',
      `background=${join(assets, 'install.png')}`,
      meta.name,
      pending
    )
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
    run('hdiutil', 'verify', '-quiet', pending)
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
