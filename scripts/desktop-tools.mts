import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const requirements = fileURLToPath(new URL('dmg-requirements.txt', import.meta.url))

export function findNsh(): string {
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

function pythonForPackaging(): string {
  const candidates = process.env.SKILLSHELF_PYTHON
    ? [process.env.SKILLSHELF_PYTHON]
    : ['python3', 'python3.14', 'python3.13', 'python3.12', 'python3.11']
  for (const command of candidates) {
    const probe = spawnSync(
      command,
      ['-I', '-c', 'import sys, venv, ensurepip\nif sys.version_info >= (3, 11): print(sys.executable)'],
      { encoding: 'utf8' }
    )
    if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim()
  }
  throw Error('Creating a DMG requires Python 3.11+ with venv. Set SKILLSHELF_PYTHON to its executable.')
}

// Only packaging needs Python. The cached environment contains absolute paths,
// so create it in its final location and mark it ready only after a successful install.
export function dmgPython(): string {
  const cache = join(homedir(), 'Library/Caches/SkillShelf/dmg-tools')
  const python = join(cache, 'bin/python')
  const stamp = join(cache, 'requirements.sha256')
  const hash = createHash('sha256').update(readFileSync(requirements)).digest('hex')
  const ready = () => spawnSync(python, ['-I', '-m', 'dmgbuild', '--help'], { stdio: 'ignore' }).status === 0
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === hash && ready()) return python

  const base = pythonForPackaging()
  console.log('Preparing the DMG tools in', cache)
  mkdirSync(cache, { recursive: true, mode: 0o700 })
  execFileSync(base, ['-I', '-m', 'venv', cache], { stdio: 'inherit' })
  execFileSync(
    python,
    [
      '-I',
      '-m',
      'pip',
      'install',
      '--disable-pip-version-check',
      '--no-input',
      '--only-binary=:all:',
      '--require-hashes',
      '-r',
      requirements,
    ],
    { stdio: 'inherit' }
  )
  if (!ready()) throw Error('Failed to load dmgbuild in the packaging environment.')
  writeFileSync(stamp, hash)
  return python
}
