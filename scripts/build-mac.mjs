import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
if (
  process.platform !== 'darwin' ||
  process.arch !== 'arm64' ||
  process.versions.node !== manifest.engines.node
) {
  throw new Error(`Use Apple Silicon macOS and Node.js ${manifest.engines.node} to build the app.`)
}
const identity = process.env.SKILLSHELF_SIGN_IDENTITY
if (identity && !identity.startsWith('Developer ID Application: '))
  throw new Error('Expected a Developer ID Application identity.')
const plistVersion = execFileSync(
  'plutil',
  ['-extract', 'CFBundleShortVersionString', 'raw', 'apps/macos/Info.plist'],
  { encoding: 'utf8' }
).trim()
if (plistVersion !== manifest.version.split('-')[0])
  throw new Error('Info.plist and package.json versions differ.')
const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit' })
const app = resolve(
  'build',
  process.argv.includes('--versioned') ? manifest.version : '.',
  'SkillShelf.app'
)
const contents = join(app, 'Contents')
const resources = join(contents, 'Resources')
const helper = join(contents, 'Helpers/node')
const swift = ['build', '--package-path', 'apps/macos', '-c', 'release']
const iconset = resolve('build/SkillShelf.iconset')
const license = resolve(dirname(process.execPath), '../LICENSE')
if (!existsSync(license)) throw new Error('The Node.js distribution must include its LICENSE.')

rmSync('build/engine', { recursive: true, force: true })
run(process.execPath, 'node_modules/typescript/bin/tsc')
run('swift', ...swift)
const bin = execFileSync('swift', [...swift, '--show-bin-path'], { encoding: 'utf8' }).trim()
rmSync(app, { recursive: true, force: true })
for (const folder of ['MacOS', 'Helpers', 'Resources/engine/node_modules'])
  mkdirSync(join(contents, folder), { recursive: true })
const executable = join(contents, 'MacOS/SkillShelf')
run('xcrun', 'strip', '-S', '-x', '-o', executable, join(bin, 'SkillShelf'))
if (readFileSync(executable).includes(homedir() + '/'))
  throw new Error('Found a local build path in SkillShelf.')
copyFileSync(process.execPath, helper)
copyFileSync(license, join(resources, 'Node-LICENSE.txt'))
copyFileSync('LICENSE', join(resources, 'SkillShelf-LICENSE.txt'))
copyFileSync('apps/macos/Info.plist', join(contents, 'Info.plist'))
run('plutil', '-insert', 'SkillShelfVersion', '-string', manifest.version, join(contents, 'Info.plist'))
mkdirSync(iconset, { recursive: true })
run('swift', 'scripts/icon.swift', iconset)
run('iconutil', '-c', 'icns', iconset, '-o', join(resources, 'SkillShelf.icns'))

// Copy the locked, hoisted production closure, including third-party notices. No pnpm
// store links, development tools or install scripts are required by the shipped app.
const engine = join(resources, 'engine')
writeFileSync(join(engine, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
for (const folder of ['core', 'protocol'])
  cpSync(`build/engine/${folder}`, join(engine, folder), {
    recursive: true,
    filter: (src) => !src.endsWith('/test'),
  })
const included = new Set()
function include(name) {
  if (included.has(name)) return
  included.add(name)
  const folder = join('node_modules', name)
  const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  cpSync(folder, join(engine, 'node_modules', name), { recursive: true, dereference: true })
  for (const dependency of Object.keys(pkg.dependencies ?? {})) include(dependency)
}
for (const name of Object.keys(manifest.dependencies)) include(name)
run('plutil', '-lint', join(contents, 'Info.plist'))
const sign = [
  '--force',
  '--sign',
  identity || '-',
  '--options',
  'runtime',
  ...(identity ? ['--timestamp'] : []),
]
run('codesign', ...sign, '--entitlements', 'apps/macos/Node.entitlements', helper)
run('codesign', ...sign, app)
run('codesign', '--verify', '--deep', '--strict', app)
console.log(app)
