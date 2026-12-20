import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validListing } from '../install/source.ts'
import { browse, rankedSkills, topicSkills } from '../directory.ts'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const preload = `
globalThis.fetch = async (url,options) => {
  const target = new URL(url)
  if (target.origin !== 'https://skills.sh' || target.pathname !== '/api/search' ||
    [...target.searchParams.keys()].join() !== 'q' || !options.signal ||
    process.env.DISABLE_TELEMETRY !== '1' || process.env.DO_NOT_TRACK !== '1') {
    throw new Error('unexpected request')
  }
  const q=target.searchParams.get('q')
  if (q==='offline') throw new Error('credential /home/private')
  if (q==='limited') return new Response('{}',{status:429})
  if (q==='malformed') return new Response('no')
  if (q==='empty') return Response.json({skills:[]})
  if (q!=='表格&图表' && q!=='pdf') throw new Error('unexpected query')
  const item=(source,name,installs)=>({name,id:source+'/'+name,source,installs})
  return Response.json({skills:[
    item('one/skills','pdf',500),item('One/skills','pdf',400),item('two/repo','pdf',-1),
    item('https://bad.invalid/a','wrong',90),item('a/..','pdf',9),item('a/repo','../etc',9),
    item('a/repo@inject','pdf',4),item('three/other','read-pdf',0),
  ]})
}`

function dispatch(queries: unknown[], method = 'market.search', mock = preload) {
  const folder = mkdtempSync(join(tmpdir(), 'SkillShelf 发现 '))
  try {
    const lines = queries.map((query, id) =>
      JSON.stringify({
        jsonrpc: '2.0',
        method,
        id,
        params: method === 'market.browse' ? { feed: query } : { query },
      })
    )
    const out = execFileSync(
      process.execPath,
      [
        '--permission',
        `--allow-fs-read=${join(root, 'packages')}`,
        `--allow-fs-read=${join(root, 'node_modules')}`,
        '--import=data:text/javascript,' + encodeURIComponent(mock),
        join(root, 'packages/core/discovery.ts'),
      ],
      {
        cwd: folder,
        env: {
          HOME: folder,
          USERPROFILE: folder,
          PATH: '',
          SystemRoot: process.env.SystemRoot,
          SKILLS_API_URL: 'https://bad.invalid',
        },
        input: lines.join('\n') + '\n',
        encoding: 'utf8',
      }
    )
    assert.deepEqual(readdirSync(folder), [])
    const replies = out
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    assert.deepEqual(
      replies.map((r) => r.id),
      queries.map((_, id) => id)
    )
    return replies
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('discovery searches only by keyword and separates same-name skills across repositories', () => {
  const [reply, empty] = dispatch(['  表格&图表 ', 'empty'])
  assert.deepEqual(reply.result.skills, [
    { repository: 'one/skills', name: 'pdf', installs: 500, partial: false },
    { repository: 'two/repo', name: 'pdf', partial: false },
    { repository: 'three/other', name: 'read-pdf', installs: 0, partial: false },
  ])
  assert.deepEqual(empty.result.skills, [])
})

test('search validates input and rejects installation requests without touching disk', () => {
  for (const reply of dispatch(['', 42, null, 'a\nb', '字'.repeat(81)]))
    assert.match(reply.error.message, /80/)
  assert.match(dispatch(['pdf'], 'install.apply')[0].error.message, /仅支持在线搜索/)
})

test('network and malformed responses are distinct from empty results and allow retry', () => {
  const results = dispatch(['offline', 'limited', 'malformed', 'pdf'])
  for (const reply of results.slice(0, 3)) {
    assert.match(reply.error.message, /重试/)
    assert.doesNotMatch(reply.error.message, /credential|private/)
  }
  assert.equal(results[3].result.skills.length, 3)
})

test('only public GitHub identifiers and valid skill names can be inspected', () => {
  for (const repo of [
    'owner/..',
    'owner/repo.git',
    'owner/repo?x',
    'user@site/repo',
    'a/b/c',
    'a/.',
    '../a',
    'https://example.com/x',
    'a/b\n',
  ])
    assert.equal(validListing(repo, 'pdf'), false)
  for (const name of ['../x', 'a/b', 'a@b', 'constructor', 'a\u202Eb', 'a#b', '__proto__'])
    assert.equal(validListing('org/repo', name), false)
  assert.ok(validListing('org-1/docs.tools', '文档助手'))
})

function board(view: string, initialSkills: unknown[]) {
  const frame = '4e:' + JSON.stringify(['$', 'client', null, { initialSkills, view }]) + '\n'
  return [frame.slice(0, 45), frame.slice(45)]
    .map((part) => `<script>self.__next_f.push(${JSON.stringify([1, part])})</script>`)
    .join('')
}
function topic(slug: string) {
  const entry = {
    name: 'pdf',
    url: 'https://www.skills.sh/one/skills/pdf',
    description: 'Read PDFs',
    '@type': 'SoftwareApplication',
  }
  const data = {
    '@type': 'CollectionPage',
    url: 'https://www.skills.sh/topic/' + slug,
    hasPart: [
      entry,
      entry,
      { ...entry, name: 'other' },
      { ...entry, url: 'https://invalid.example/one/skills/pdf' },
      { ...entry, url: entry.url + '/more' },
      { ...entry, url: entry.url.replace('one', '..') },
    ],
  }
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`
}
const row = { source: 'one/skills', name: 'pdf', skillId: 'pdf', installs: 500 }

test('two leaderboard periods preserve public rank, drop unsafe rows and never substitute one another', () => {
  const html = board('trending', [
    row,
    { ...row, source: 'ONE/skills' },
    { ...row, installs: -3, source: 'negative/count' },
    { ...row, source: 'two/skills' },
    { ...row, name: 'other', source: 'other/repo' },
    { ...row, source: 'local/..' },
  ])
  assert.deepEqual(rankedSkills(html, 'all-time'), [])
  assert.deepEqual(
    rankedSkills(html, 'trending').map((s) => [s.repository, s.period, s.rank]),
    [
      ['one/skills', '24h', 1],
      ['two/skills', '24h', 4],
    ]
  )
  const all = rankedSkills(
    board(
      'all-time',
      Array.from({ length: 100 }, (_, i) => ({ ...row, source: `org/repo-${i}` }))
    ),
    'all-time'
  )
  assert.equal(all.length, 50)
  assert.equal(all[0].period, undefined)
  assert.equal(all[49].rank, 50)
  assert.deepEqual(rankedSkills('<script>self.__next_f.push([1,window.bad()])</script>', 'trending'), [])
})

test('topic pages only contribute skills from the selected collection with matching identifiers', () => {
  const page = topic('design')
  assert.deepEqual(topicSkills(page, 'marketing'), [])
  assert.deepEqual(topicSkills(page, 'design'), [
    { name: 'pdf', repository: 'one/skills', partial: false, summary: 'Read PDFs' },
  ])
})

test('fixed keyword collections interleave distinct sources, cap results and honor cancellation signals', async () => {
  const signal = AbortSignal.timeout(1000)
  const terms: string[] = []
  const result = await browse('office', signal, async (term, s) => {
    terms.push(term)
    assert.equal(s, signal)
    return {
      skills: Array.from({ length: 14 }, (_, n) => ({
        repository: 'demo/office',
        name: n === 1 ? 'repeat' : `${term}-${n}`,
        partial: false,
      })),
    }
  })
  assert.deepEqual(terms, ['pptx', 'xlsx', 'pdf', 'docx'])
  assert.equal(result.skills.length, 24)
  assert.deepEqual(
    result.skills.slice(0, 6).map((h) => h.name),
    ['pptx-0', 'xlsx-0', 'pdf-0', 'docx-0', 'repeat', 'pptx-2']
  )
})

test('a collection preserves successful keyword results and reports a full outage separately', async () => {
  const signal = AbortSignal.timeout(1000)
  const partial = await browse('ecommerce', signal, async (term) => {
    if (term === 'shopify') throw new Error('temporary failure')
    return { skills: [{ repository: 'example/skills', name: term, partial: false }] }
  })
  assert.ok(partial.incomplete)
  assert.deepEqual(
    partial.skills.map((skill) => skill.name),
    ['ecommerce', 'tiktok']
  )
  await assert.rejects(
    browse('media', signal, async () => {
      throw new Error('offline')
    }),
    /重试/
  )
})

test('browse RPC uses only fixed HTTPS pages, rejects oversized or changed pages and can retry', () => {
  const mock = `
    let calls=0
    globalThis.fetch=async(url,options)=>{
      if(!options.signal || options.redirect!=='error')throw new Error('no limits')
      const html=text=>new Response(text,{headers:{'content-type':'text/html; charset=utf-8'}})
      if(url==='https://www.skills.sh/')return html(${JSON.stringify(board('all-time', [row]))})
      if(url==='https://www.skills.sh/topic/design')return html(${JSON.stringify(topic('design'))})
      if(url!=='https://www.skills.sh/trending')throw new Error('unexpected path')
      switch(++calls){
        case 1:return html('x'.repeat(3145729))
        case 2:return html('unsupported')
        case 3:return new Response('error',{status:503})
        default:return html(${JSON.stringify(board('trending', [row]))})
      }
    }`
  const [bad, all, design, big, changed, down, retry] = dispatch(
    ['../../tmp', 'all-time', 'design', 'trending', 'trending', 'trending', 'trending'],
    'market.browse',
    mock
  )
  assert.match(bad.error.message, /不支持/)
  assert.equal(all.result.skills[0].installs, 500)
  assert.equal(design.result.skills[0].summary, 'Read PDFs')
  assert.match(big.error.message, /过大/)
  assert.match(changed.error.message, /识别/)
  assert.match(down.error.message, /重试/)
  assert.equal(retry.result.skills[0].period, '24h')
})
