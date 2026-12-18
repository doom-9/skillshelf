import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  realpathSync,
  rmdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const file = resolve('build', version, 'SkillShelf-macOS-arm64.dmg')
const digest = createHash('sha256').update(readFileSync(file)).digest('hex')
assert.equal(readFileSync(`${file}.sha256`, 'utf8').trim(), `${digest}  ${basename(file)}`)
const run = (exe, ...args) => execFileSync(exe, args, { stdio: 'inherit' })
run('hdiutil', 'verify', '-quiet', file)
const mount = mkdtempSync(join(realpathSync(tmpdir()), 'SkillShelf DMG '))
const app = join(mount, 'SkillShelf.app')
let attached = false
try {
  run('diskutil', 'image', 'attach', '--readOnly', '--nobrowse', '--mountPoint', mount, file)
  attached = true
  assert.equal(readlinkSync(join(mount, 'Applications')), '/Applications')
  assert.deepEqual(
    readdirSync(mount)
      .filter((name) => !name.startsWith('.'))
      .sort(),
    ['Applications', 'SkillShelf.app']
  )
  for (const name of [
    '.DS_Store',
    '.background.tiff',
    'SkillShelf.app/Contents/Resources/SkillShelf-LICENSE.txt',
    'SkillShelf.app/Contents/Resources/Node-LICENSE.txt',
  ])
    assert.ok(existsSync(join(mount, name)), name)
  const entry = execFileSync(
    'plutil',
    ['-extract', 'SkillShelfVersion', 'raw', join(app, 'Contents/Info.plist')],
    { encoding: 'utf8' }
  ).trim()
  assert.equal(entry, version)
  for (const name of ['MacOS/SkillShelf', 'Helpers/node'])
    run('lipo', '-verify_arch', 'arm64', join(app, 'Contents', name))
  run('codesign', '--verify', '--deep', '--strict', app)
  if (!version.includes('-preview.')) run('xcrun', 'stapler', 'validate', app)
  const flags = process.argv.slice(2).filter((flag) => ['--online', '--capture'].includes(flag))
  execFileSync(process.execPath, ['scripts/verify-mac.mjs', ...flags], {
    env: { ...process.env, SKILLSHELF_VERIFY_BUNDLE: app },
    stdio: 'inherit',
  })
  console.log(
    `PASS SkillShelf ${version} · read-only DMG, checksum, Applications link, arm64 executables and copied app`
  )
} finally {
  if (attached) run('diskutil', 'eject', mount)
  if (existsSync(mount)) rmdirSync(mount)
}
