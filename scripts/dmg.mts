import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmdirSync,
  statSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

const run = (bin: string, ...args: string[]) => execFileSync(bin, args, { encoding: 'utf8' }).trim()

// Older macOS releases have only part of the diskutil image interface.
type ImageTool = 'diskutil' | 'hdiutil'

function imageTool(): ImageTool {
  function supports(args: string[], option: string) {
    const help = spawnSync('diskutil', ['image', ...args, '--help'], { encoding: 'utf8' })
    return help.status === 0 && help.stdout.includes(option)
  }
  return supports(['create', 'blank'], 'RAW') && supports(['create', 'from'], 'UDZO') &&
    supports(['attach'], '--mountPoint') ? 'diskutil' : 'hdiutil'
}

function withVolume(tool: ImageTool, image: string, readOnly: boolean, visit: (root: string) => void) {
  // Keep the mount outside the recursively cleaned staging tree, even if eject fails.
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'SkillShelf DMG '))
  const device = statSync(root).dev
  try {
    const args = tool === 'diskutil'
      ? ['image', 'attach', '--nobrowse', '--mountPoint', root]
      : ['attach', '-nobrowse', '-noautoopen', '-mountpoint', root]
    if (readOnly) args.push(tool === 'diskutil' ? '--readOnly' : '-readonly')
    run(tool, ...args, image)
    assert.notEqual(statSync(root).dev, device, 'Disk image did not mount at the requested path')
    visit(root)
  } finally {
    const mounted = statSync(root, { throwIfNoEntry: false })
    if (mounted && mounted.dev !== device) run('diskutil', 'eject', root)
    if (existsSync(root)) rmdirSync(root)
  }
}

function layout(action: 'write' | 'verify', root: string, volume: string) {
  const args = [
    '+1.100.1', 'run', '--locked', '--quiet',
    '--manifest-path', 'scripts/dmg-layout/Cargo.toml',
    '--target-dir', 'build/dmg-layout',
    '--', action, root, volume,
  ]
  execFileSync('cargo', args, { stdio: 'inherit' })
}

// Both image files are inside the caller's private build staging directory.
export function createDmg(app: string, assets: string, output: string) {
  const volume = basename(app, '.app')
  const writable = join(dirname(output), 'writable.dmg')
  const kib = Number.parseInt(run('du', '-sk', app), 10)
  assert.ok(kib > 0, 'Cannot determine app size')
  // Leave room for filesystem metadata and the background. Unused space compresses away.
  const size = `${Math.ceil(kib / 1024) + 128}m`
  const tool = imageTool()
  if (tool === 'diskutil') {
    run('diskutil', 'image', 'create', 'blank', '--format', 'RAW', '--size', size, '--volumeName', volume, writable)
  } else {
    run('hdiutil', 'create', '-size', size, '-fs', 'HFS+', '-volname', volume, writable)
  }
  withVolume(tool, writable, false, (root) => {
    run('ditto', app, join(root, basename(app)))
    symlinkSync('/Applications', join(root, 'Applications'))
    copyFileSync(join(app, 'Contents/Resources/AppIcon.icns'), join(root, '.VolumeIcon.icns'))
    run('SetFile', '-a', 'C', root)
    run(
      'tiffutil', '-cathidpicheck', join(assets, 'install.png'), join(assets, 'install@2x.png'),
      '-out', join(root, '.background.tiff')
    )
    layout('write', root, volume)
  })
  if (tool === 'diskutil') run('diskutil', 'image', 'create', 'from', '--format', 'UDZO', writable, output)
  else run('hdiutil', 'convert', writable, '-format', 'UDZO', '-o', output)
}

export function verifyDmg(image: string, name: string, copyApp?: (app: string) => void) {
  run('hdiutil', 'verify', '-quiet', image)
  withVolume(imageTool(), image, true, (root) => {
    const app = join(root, name)
    const volume = basename(name, '.app')
    const info = run('diskutil', 'info', '-plist', root)
    const field = (key: string) => execFileSync('plutil', ['-extract', key, 'raw', '-'], {
      input: info, encoding: 'utf8',
    }).trim()
    assert.equal(field('VolumeName'), volume)
    assert.equal(field('Writable'), 'false')
    assert.equal(readlinkSync(join(root, 'Applications')), '/Applications')
    assert.deepEqual(readdirSync(root).filter((entry) => !entry.startsWith('.')).sort(), ['Applications', name])
    assert.equal(run('GetFileInfo', '-aC', root), '1', 'Missing custom volume icon flag')
    const icon = readFileSync(join(app, 'Contents/Resources/AppIcon.icns'))
    assert.ok(readFileSync(join(root, '.VolumeIcon.icns')).equals(icon), 'Volume icon differs from app icon')
    const tiff = run('tiffutil', '-info', join(root, '.background.tiff'))
    assert.match(tiff, /Image Width: 660 Image Length: 410\s+Resolution: 72, 72\b/)
    assert.match(tiff, /Image Width: 1320 Image Length: 820\s+Resolution: 144, 144\b/)
    layout('verify', root, volume)
    copyApp?.(app)
  })
}
