import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync,
  constants,
  copyFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
  unlinkSync,
  rmdirSync,
  utimesSync,
} from 'node:fs'
import { dirname, join, parse, relative, sep } from 'node:path'
import { LabError } from '../../protocol/index.ts'

export function guard(value: unknown, message: string): asserts value {
  if (!value) throw new LabError(message)
}
export function stat(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })
}
export function identity(path: string) {
  const s = stat(path)
  return s ? `${s.dev}:${s.ino}` : undefined
}
export const changed = '预览后文件或目录发生变化。请重新预览，已有文件未被覆盖。'

/** Validate every ancestor, including the skill base. Never write through a directory link. */
export function parents(folder: string, write = true) {
  const base = parse(folder).root
  guard(base, '需要绝对路径。')
  let current = base
  const missing: string[] = [],
    identity: string[] = []
  for (const segment of relative(base, folder).split(sep).filter(Boolean)) {
    current = join(current, segment)
    const s = stat(current)
    if (!s) missing.push(current)
    else {
      guard(s.isDirectory(), '目标路径包含快捷链接或普通文件。为避免写到其他位置，已停止。')
      identity.push(`${s.dev}:${s.ino}`)
    }
  }
  if (write) accessSync(missing.length ? dirname(missing[0]) : folder, constants.W_OK | constants.X_OK)
  return { missing, identity }
}

export function createParents(folder: string, created: string[]) {
  for (const p of parents(folder).missing) {
    mkdirSync(p, { mode: 0o755 })
    created.push(p)
  }
}

export function prune(dirs: string[]) {
  for (const path of [...dirs].reverse()) {
    try {
      parents(path, false)
      rmdirSync(path)
    } catch {
      /* Keep directories in use by other skills. */
    }
  }
}

export interface Tree {
  digest: string
  bytes: number
  files: string[]
  directories: string[]
  fingerprints: Record<string, string>
}

export function changes(before: Tree['fingerprints'], after: Tree['fingerprints']) {
  const added = Object.keys(after).filter((name) => !Object.hasOwn(before, name))
  const removed = Object.keys(before).filter((name) => !Object.hasOwn(after, name))
  const modified = Object.keys(after).filter(
    (name) => Object.hasOwn(before, name) && before[name] !== after[name]
  )
  return { added, modified, removed }
}

/** Hash all payload bytes, empty directories and file modes. Never traverse links or devices. */
export function tree(root: string): Tree {
  guard(stat(root)?.isDirectory(), '技能文件夹不存在，或已被替换为链接。')
  const hash = createHash('sha256'),
    files: string[] = [],
    directories: string[] = [],
    fingerprints: Tree['fingerprints'] = Object.create(null)
  let bytes = 0
  function visit(dir: string, depth: number) {
    guard(depth <= 40, '技能目录嵌套过深。')
    for (const entry of readdirSync(join(root, dir)).sort()) {
      const key = join(dir, entry),
        path = join(root, key),
        s = lstatSync(path)
      guard(files.length + directories.length < 5000, '单个技能最多支持 5000 个文件和文件夹。')
      guard(!s.isSymbolicLink(), '技能中含有快捷链接。请移除链接或使用普通文件后重试。')
      if (s.isDirectory()) {
        hash.update(JSON.stringify(['dir', key]))
        directories.push(key)
        visit(key, depth + 1)
      } else {
        guard(s.isFile(), '技能中含有不支持的特殊文件。')
        bytes += s.size
        guard(bytes <= 64 * 1024 * 1024, '单个技能文件总大小不能超过 64 MB。')
        const data = readFileSync(path)
        hash.update(JSON.stringify(['file', key, s.mode & 0o777, s.size])).update(data)
        fingerprints[key] = createHash('sha256')
          .update(`${s.mode & 0o777}:`)
          .update(data)
          .digest('hex')
        files.push(key)
      }
    }
  }
  visit('', 0)
  guard(files.includes('SKILL.md'), '没有找到 SKILL.md。请选择包含技能说明的文件夹。')
  return { digest: hash.digest('hex'), bytes, files, directories, fingerprints }
}

export function clone(source: string, target: string, expected: string) {
  const manifest = tree(source)
  guard(manifest.digest === expected, changed)
  mkdirSync(target, { mode: 0o755 })
  try {
    for (const dir of manifest.directories) mkdirSync(join(target, dir), { mode: 0o755 })
    for (const name of manifest.files) {
      const src = join(source, name),
        dest = join(target, name)
      const info = lstatSync(src)
      guard(info.isFile(), changed)
      copyFileSync(src, dest, constants.COPYFILE_EXCL)
      chmodSync(dest, info.mode & 0o777)
    }
    guard(tree(target).digest === expected, changed)
  } catch (error) {
    rmSync(target, { recursive: true, force: true })
    throw error
  }
}

export function readLock(file: string) {
  const s = stat(file)
  if (!s) return null
  guard(
    s.isFile() && s.nlink === 1 && s.size <= 8 * 1024 * 1024,
    '锁文件过大、不是普通文件或存在其他链接。未修改。'
  )
  const bytes = readFileSync(file)
  const text = bytes.toString('utf8')
  guard(Buffer.from(text).equals(bytes), '锁文件编码异常，无法安全写入。')
  return text
}

export interface LockData {
  version: number
  skills: Record<string, Record<string, unknown>>
  dismissed?: unknown
}
export function parseLock(text: string | null, global: boolean): LockData {
  const version = global ? 3 : 2
  if (text === null) return global ? { dismissed: {}, skills: {}, version } : { skills: {}, version }
  let data: LockData
  try {
    data = JSON.parse(text)
  } catch {
    throw new LabError('无法解析现有锁文件，已停止操作。')
  }
  guard(
    data?.version === version &&
      data.skills &&
      typeof data.skills === 'object' &&
      !Array.isArray(data.skills),
    '现有锁文件版本或格式不兼容，已停止操作。'
  )
  return data
}
export interface LockMetadata {
  mode: number
  mtimeMs: number
}
export function lockMetadata(path: string): LockMetadata | undefined {
  const info = stat(path)
  return info ? { mode: info.mode & 0o777, mtimeMs: info.mtimeMs } : undefined
}
export function writeLock(
  file: string,
  previous: string | null,
  next: string | null,
  restore?: LockMetadata
) {
  parents(dirname(file))
  if (next === null) {
    guard(readLock(file) === previous, changed)
    unlinkSync(file)
    return
  }
  const temp = join(dirname(file), `.skillshelf-${randomUUID()}`)
  try {
    const mode = (restore?.mode ?? stat(file)?.mode ?? 0o600) & 0o777
    writeFileSync(temp, next, { flag: 'wx', mode: 0o600 })
    guard(readLock(temp) === next, '暂存锁文件核对失败。')
    chmodSync(temp, mode)
    if (restore) utimesSync(temp, new Date(), restore.mtimeMs / 1000)
    guard(readLock(file) === previous, changed)
    renameSync(temp, file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' && stat(temp)) unlinkSync(temp)
    throw error
  }
}
