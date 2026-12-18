import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const isolated = mkdtempSync(join(realpathSync(tmpdir()), 'SkillShelf 测试 '))
try {
  const app = join(isolated, 'SkillShelf.app')
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  const bundle =
    process.env.SKILLSHELF_VERIFY_BUNDLE ??
    join('build', process.argv.includes('--versioned') ? version : '.', 'SkillShelf.app')
  execFileSync('/usr/bin/ditto', [bundle, app])
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  const env = { HOME: isolated, TMPDIR: isolated, PATH: '', LANG: 'zh_CN.UTF-8' }
  if (process.argv.includes('--capture')) {
    env.SKILLSHELF_PREVIEWS = resolve('build/previews')
    mkdirSync(env.SKILLSHELF_PREVIEWS, { recursive: true })
  }
  const log = execFileSync(join(app, 'Contents/MacOS/SkillShelf'), ['--verify'], {
    env,
    cwd: isolated,
    timeout: 45000,
    encoding: 'utf8',
  })
  if (!log.startsWith('PASS ')) throw new Error('Missing verification result')
  console.log(log.trim())
  const home = join(isolated, '测试用户')
  function skill(dir, id, name, description) {
    const path = join(home, dir, 'skills', id)
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n`)
    return path
  }
  function link(dir, id, target) {
    const parent = join(home, dir, 'skills')
    mkdirSync(parent, { recursive: true })
    symlinkSync(target, join(parent, id))
  }
  const browser = skill(
    '.agents',
    'agent-browser',
    'agent-browser',
    '帮 AI 打开网页、填写表单，完成浏览器中的重复操作。'
  )
  link('.claude', 'agent-browser', browser)
  const ego = skill('.agents', 'ego-browser', 'ego-browser', '浏览器的共享技能文件。')
  link('.claude', 'ego-browser', ego)
  skill('.config/opencode', 'ego-browser', 'ego-browser', 'OpenCode 专属的浏览器操作说明。')
  skill('.config/opencode', 'design-review', '网页设计规范', '核对网页的交互规范。')
  skill('.claude', 'tiktok-ops', 'TikTok 运营助手', '跟进新品的运营情况。')
  skill('.agents', 'data-analyst', 'data-analyst', '分析表格数据。')
  link('.agents', 'writing', join(home, '失效位置'))
  skill('项目/电商运营/.agents', 'product-research', 'product-research', '对比选品成本。')
  skill('项目/体验项目/.opencode', 'code-review', '代码审查', '检查代码的变更。')
  cpSync('examples/体验项目/使用说明.txt', join(home, '项目/体验项目/使用说明.txt'))
  cpSync('examples/本地技能/订单周报', join(home, '导入 示例/skills/订单周报'), { recursive: true })
  skill('导入 示例', 'inventory-check', 'inventory-check', '核对每周库存，标出需要补货的商品。')
  const updated = skill('新版 示例', 'order-weekly-report', 'order-weekly-report', '新版订单周报。')
  writeFileSync(join(updated, 'notes.txt'), '新版文件')
  const sensitive = skill('敏感文件 示例', 'private-notes', 'private-notes', '确认包含隐藏文件的技能。')
  writeFileSync(join(sensitive, '.env'), 'TEST_VALUE=sample')
  const online = process.argv.includes('--online')
  skill('维护样例', 'delivery-notes', 'delivery-notes', '整理发货记录。')
  mkdirSync(join(home, '项目/中断测试'))
  if (online) {
    skill(
      '维护样例',
      'web-design-guidelines',
      'web-design-guidelines',
      '模拟旧版本，用于对比实际公开仓库。'
    )
    mkdirSync(join(home, '项目/更新测试'))
    mkdirSync(join(home, '项目/编辑保护'))
    execFileSync(
      join(app, 'Contents/Helpers/node'),
      [
        '--permission',
        '--allow-fs-read=*',
        '--allow-fs-write=*',
        resolve('scripts/seed-maintenance.mjs'),
        '--edited',
      ],
      { cwd: isolated, env, timeout: 20000 }
    )
  }
  function snapshot(dir) {
    return readdirSync(dir)
      .sort()
      .filter((name) => !(dir === home && name === 'Library'))
      .map((name) => {
        const file = join(dir, name),
          info = lstatSync(file)
        if (info.isDirectory()) return [name, info.mode, snapshot(file)]
        const content = info.isSymbolicLink()
          ? readlinkSync(file)
          : createHash('sha256').update(readFileSync(file)).digest('hex')
        return [name, info.mode, info.mtimeMs, content]
      })
  }
  const before = snapshot(home)
  const seed = spawnSync(
    join(app, 'Contents/Helpers/node'),
    [
      '--permission',
      '--allow-fs-read=*',
      '--allow-fs-write=*',
      resolve('scripts/seed-maintenance.mjs'),
      ...(online ? ['--online'] : []),
    ],
    { cwd: isolated, env, encoding: 'utf8', timeout: 20000 }
  )
  assert.equal(seed.status, 73, seed.stderr)
  const library = execFileSync(join(app, 'Contents/MacOS/SkillShelf'), ['--verify-library'], {
    env: {
      ...env,
      SKILLSHELF_FIXTURE: home,
      SKILLSHELF_LIVE_TEST: process.argv.includes('--online') ? '1' : '0',
    },
    cwd: isolated,
    timeout: 250000,
    encoding: 'utf8',
  })
  if (!library.startsWith('PASS ')) throw new Error('Missing library test result')
  assert.deepEqual(snapshot(home), before, 'Skills, source files or test projects changed after undo')
  console.log(library.trim())
  console.log('PASS fixture comparison · contents, permissions, file modification times and links')
} finally {
  rmSync(isolated, { recursive: true, force: true })
}
