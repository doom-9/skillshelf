import { lstatSync, rmSync } from 'node:fs'
import { join } from 'node:path'

// Keep the last working app, release files and expensive native compilation caches.
const root = join(import.meta.dirname, '..')
for (const folder of ['apps', 'apps/desktop', 'apps/desktop/.nsh', 'packages']) {
  const path = join(root, folder)
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
    throw Error(`Refusing to clean through a symlink: ${path}`)
}
for (const name of [
  'apps/desktop/.nsh/screenshots',
  'apps/desktop/.nsh/test',
  'apps/desktop/.nsh/out',
  'apps/desktop/.nsh/tsc.tsbuildinfo',
  'packages/dist',
]) {
  rmSync(join(root, name), { recursive: true, force: true })
}
console.log('Cleaned generated files and test output. Kept the app, DMG and native build cache.')
