// Test setup only. Exercise the actual relocated engine and leave a durable checkpoint for SwiftUI.
import { appendFileSync, realpathSync } from 'node:fs'
import { join, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root = realpathSync(process.cwd())
assert.ok(basename(root).startsWith('SkillShelf 测试 '))
assert.equal(root, realpathSync(process.env.TMPDIR))
assert.equal(root, realpathSync(process.env.HOME))
const home = join(root, '测试用户')
assert.equal(realpathSync(home), home)
const engine = join(root, 'SkillShelf.app/Contents/Resources/engine/core/install')
const { History } = await import(pathToFileURL(join(engine, 'history.js')))
const { tree } = await import(pathToFileURL(join(engine, 'files.js')))
const { commit, planInstall } = await import(pathToFileURL(join(engine, 'transaction.js')))
const history = new History(home)
function stage(project, skill, github) {
  const folder = join(home, '维护样例/skills', skill)
  const source = github ? 'vercel-labs/agent-skills' : folder
  const kind = github ? 'github' : 'local'
  const selection = {
    scope: 'project',
    name: skill,
    project: join(home, '项目', project),
    pair: true,
    claude: true,
  }
  return planInstall({ home }, history, selection, {
    id: skill,
    folder,
    source,
    kind,
    content: tree(folder),
    entry: { source, sourceType: kind },
  })
}
if (process.argv.includes('--edited')) {
  const op = commit(stage('编辑保护', 'web-design-guidelines', true), history)
  appendFileSync(join(op.folder, 'SKILL.md'), '\n保留这段手动编辑的内容。\n')
  process.exit(0)
}
if (process.argv.includes('--online')) commit(stage('更新测试', 'web-design-guidelines', true), history)
const save = history.save.bind(history)
history.save = (op, start) => {
  save(op, start)
  if (op.journal?.phase === '已添加共享链接') process.exit(73)
}
commit(stage('中断测试', 'delivery-notes', false), history)
throw new Error('Expected a simulated interruption')
