import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'SkillShelf build test '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const clean = join(root, 'scripts/clean.mjs')
  mkdirSync(dirname(clean))
  copyFileSync(new URL('clean.mjs', import.meta.url), clean)
  return { root, clean }
}

test('clean preserves the app, distribution and native cache across repeated calls', (t) => {
  const { root, clean } = setup(t)
  const retained = [
    'build/desktop/SkillShelf Preview.app/Contents/Info.plist',
    'dist/SkillShelf-macOS-arm64.dmg',
    'dist/SkillShelf-macOS-arm64.dmg.sha256',
    'apps/desktop/src/state.ts',
    'apps/desktop/src/resources.ts',
    'packages/core/main.ts',
    'apps/desktop/target/runner/native',
    'apps/desktop/.nsh/rust-describe/Cargo.lock',
  ]
  const temporary = [
    'apps/desktop/.nsh/screenshots/example.png',
    'apps/desktop/.nsh/test/sample.js',
    'apps/desktop/.nsh/out/bundle.js',
    'apps/desktop/.nsh/tsc.tsbuildinfo',
    'packages/dist/core/main.js',
  ]
  for (const file of [...retained, ...temporary]) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), 'fixture')
  }
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, [clean], { cwd: root })
  for (const file of retained) assert.equal(existsSync(join(root, file)), true, file)
  for (const file of temporary) assert.equal(existsSync(join(root, file)), false, file)
})

test('clean refuses a redirected NSH directory', (t) => {
  const { root, clean } = setup(t)
  const app = join(root, 'apps/desktop')
  mkdirSync(app, { recursive: true })
  mkdirSync(join(root, 'screenshots'))
  symlinkSync(root, join(app, '.nsh'), 'junction')
  const result = spawnSync(process.execPath, [clean], { cwd: root, encoding: 'utf8' })
  assert.match(result.stderr, /Refusing to clean/)
  assert.ok(existsSync(join(root, 'screenshots')))
})

test('a mismatched explicit NSH binary fails before building', () => {
  const script = fileURLToPath(new URL('desktop.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script, 'build'], {
    env: { ...process.env, NSH_BIN: process.execPath },
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Expected NSH 0\.10\.1/)
})
