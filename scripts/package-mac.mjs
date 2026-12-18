import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const preview = /^\d+\.\d+\.\d+-preview\.\d+$/.test(version)
const dir = resolve('build', version)
const app = join(dir, 'SkillShelf.app')
const target = join(dir, 'SkillShelf-macOS-arm64.dmg')
const pending = join(dir, 'packaging.dmg')
const tool = resolve('build/dmg-tools/bin/dmgbuild')
const identity = process.env.SKILLSHELF_SIGN_IDENTITY
const profile = process.env.SKILLSHELF_NOTARY_PROFILE
if (!existsSync(tool)) throw new Error('Install the packaging tools first. See docs/release.md.')
if (Boolean(identity) !== Boolean(profile) || (!preview && !identity))
  throw new Error(
    'A stable release requires a Developer ID Application certificate and a notarytool keychain profile. Only previews allow ad hoc signing.'
  )
const run = (program, ...args) => execFileSync(program, args, { stdio: 'inherit' })
mkdirSync(dir, { recursive: true })
run(process.execPath, 'scripts/build-mac.mjs', '--versioned')
run('swift', 'scripts/dmg-background.swift', dir)
rmSync(pending, { force: true })
function notarize(path) {
  run('xcrun', 'notarytool', 'submit', path, '--keychain-profile', profile, '--wait')
}
function staple(path) {
  run('xcrun', 'stapler', 'staple', path)
  run('xcrun', 'stapler', 'validate', path)
}
if (identity) {
  const archive = join(dir, 'notarize.zip')
  try {
    run('ditto', '-c', '-k', '--keepParent', app, archive)
    notarize(archive)
    staple(app)
    run('spctl', '--assess', '--type', 'execute', '--verbose', app)
  } finally {
    rmSync(archive, { force: true })
  }
} else console.log('Preview · ad hoc signature, no Developer ID or Apple notarization')
run(tool, '-s', 'scripts/dmg-layout.py', '-D', `app=${app}`, 'SkillShelf', pending)
if (identity) {
  run('codesign', '--force', '--timestamp', '--sign', identity, pending)
  notarize(pending)
  staple(pending)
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
renameSync(pending, target)
const digest = createHash('sha256').update(readFileSync(target)).digest('hex')
writeFileSync(`${target}.sha256`, `${digest}  ${basename(target)}\n`)
console.log(`${digest}  ${target}`)
