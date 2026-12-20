import { lstatSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Keep the last working app, release files and expensive native compilation caches.
const root = fileURLToPath(new URL('../apps/desktop/', import.meta.url))
for (const folder of ['src', '.nsh']) {
  const path = join(root, folder)
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
    throw Error(`Refusing to clean through a symlink: ${path}`)
}
for (const name of [
  '.nsh/screenshots',
  '.nsh/test',
  '.nsh/engine',
  '.nsh/tsc.tsbuildinfo',
  'src/generated.ts',
]) {
  rmSync(join(root, name), { recursive: true, force: true })
}
console.log('Cleaned generated files and test output. Kept the app, DMG and native build cache.')
