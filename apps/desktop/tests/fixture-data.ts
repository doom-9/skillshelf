import { Shelf } from '../src/native'
const descriptions: Record<string, string> = {
  'agent-browser': '自动打开网页、填写表单并整理页面上的内容。',
  'order-weekly-report': '对比本周和上周订单，生成销售周报。',
  'product-research': '计算采购成本、运费和预计毛利。',
  'skill-creator': '创建新技能，并为已有技能补充使用说明。',
  'web-design-guidelines': '检查页面配色、布局和键盘可访问性。',
  'video-tools': '整理视频素材，自动生成字幕。',
  'data-review': '汇总项目数据，按渠道分析趋势。',
}
const items = Object.entries(descriptions).map(([name, description], n) => {
  const files = (n === 1 ? ['.agents', '.claude'] : ['.agents']).map((folder) => {
    const target = `/Users/demo/${folder}/skills/${name}/SKILL.md`
    return {
      name,
      description,
      target,
      fingerprint: name,
      entries: [{ tools: ['OpenCode', 'Codex'], path: target, linked: false, global: true }],
    }
  })
  return {
    id: name,
    aliases: [name],
    skillID: name,
    files,
    status: n === 1 ? 'conflict' : n % 2 ? 'normal' : 'shared',
    routes: ['OpenCode', 'Codex', 'Claude Code']
      .slice(0, n % 2 ? 2 : 3)
      .map((tool) => ({ tool, state: 'expected', source: 0, reason: '使用全局目录中的技能。' })),
  }
})
export function largeLibrary() {
  while (items.length < 1000) {
    const name = `example-${items.length}`
    items.push({
      ...items[0],
      id: name,
      aliases: [name],
      skillID: name,
      files: [{ ...items[0].files[0], name, description: 'Large library sample' }],
    })
  }
}
Shelf.sample = true
Shelf.read = (k) => (k === 'library.workspaces.v1' ? '["/Users/demo/商店运营"]' : 'null')
Shelf.save = () => {}
Shelf.reveal = () => {}
Shelf.folder = async () => '/Users/demo/导入'
Shelf.canonical = async (p) => p
let installed = false
let sensitive = false
const receipt = {
  id: 'demo-op',
  skill: 'new-skill',
  kind: 'local',
  source: '/Users/demo/导入',
  tools: ['OpenCode', 'Codex', 'Claude Code'],
  folder: '/Users/demo/.agents/skills/new-skill',
  link: '/Users/demo/.claude/skills/new-skill',
  lock: '/Users/demo/.agents/.skill-lock.json',
  warnings: [],
  files: ['SKILL.md'],
  count: 1,
  bytes: 60,
  digest: 'abc',
  replacing: false,
  lockExists: false,
  created: '2026-12-19T11:00:00.000Z',
  status: 'installed',
  message: '已安装',
}
Shelf.request = async (method, body) => {
  const args = JSON.parse(body)
  const reply = (result: unknown) => JSON.stringify({ result })
  switch (method) {
    case 'library.scan':
      return reply({ items, notices: [], receipts: installed ? [receipt] : [], checks: [] })
    case 'library.compare':
      return reply({
        identical: false,
        firstDifference: 2,
        sides: ['周报 A', '周报 B'].map((x) => ({
          text: `# 周报\n${x}`,
          line: 1,
          total: 2,
          truncated: false,
        })),
      })
    case 'source.resolve':
      return reply({
        choices: [{ name: 'new-skill', description: 'Sample', path: args.location, ambiguous: false }],
      })
    case 'source.discard':
      return reply({ discarded: true })
    case 'install.preview':
      if (args.scope !== 'global' || (!args.pair && !args.claude)) throw Error('Missing scope or tools')
      sensitive = args.rename === 'with-secret'
      return reply({ ...receipt, ticket: 'demo', skill: args.name, sensitive: sensitive ? ['.env'] : [] })
    case 'install.apply':
      if (args.ticket !== 'demo' || (sensitive && !args.includeSensitive) || installed)
        throw Error('Rejected apply')
      installed = true
      return reply(receipt)
    case 'undo.preview':
      return reply({ ...receipt, ticket: 'undo' })
    case 'undo.apply':
      if (!installed || args.ticket !== 'undo') throw Error('Rejected undo')
      installed = false
      return reply({ ...receipt, status: 'undone', message: '已撤销' })
    case 'storage.inspect':
      return reply({
        backups: [
          { id: 'saved', state: 'protected', skill: 'protected-copy', created: receipt.created, bytes: 34 },
          { id: 'old', state: 'obsolete', skill: 'obsolete-copy', created: receipt.created, bytes: 35 },
        ],
        ticket: 'cleanup',
        databaseBytes: 500,
        folder: '/Users/demo/Backups',
      })
    case 'market.browse':
    case 'market.search':
      return reply({
        skills: [{ name: 'new-skill', repository: 'demo/skills', installs: 4210, rank: 1, partial: false }],
      })
    case 'market.inspect':
      return reply({
        name: 'new-skill',
        repository: 'demo/skills',
        description: 'A sample',
        instructions: 'Sample instructions',
        path: 'skills/new-skill',
        digest: 'abc',
        count: 1,
        bytes: 60,
      })
    default:
      throw Error('Unexpected ' + method)
  }
}
