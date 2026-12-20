import { LabError, type DiscoveryHit } from '../protocol/index.ts'
import { validListing } from './install/source.ts'

const origin = 'https://www.skills.sh'
const topics = new Set([
  'react',
  'nextjs',
  'design',
  'mobile',
  'agent-workflows',
  'databases',
  'testing',
  'marketing',
])
// These four collections supplement the public Topics pages. Use only fixed search terms.
const collections = new Map([
  ['office', ['pptx', 'xlsx', 'pdf', 'docx']],
  ['ecommerce', ['ecommerce', 'shopify', 'tiktok']],
  ['data', ['data-analysis', 'data-visualization', 'analytics']],
  ['media', ['video-editing', 'image-generation', 'audio']],
])

async function readPage(path: string, signal: AbortSignal) {
  const response = await fetch(origin + path, {
    signal,
    redirect: 'error',
    headers: { accept: 'text/html' },
  })
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html'))
    throw new LabError('暂时无法读取 skills.sh，请稍后重试。')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0,
    html = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return html + decoder.decode()
      size += value.length
      if (size > 3 * 1024 * 1024) throw new LabError('目录页面过大，请改用关键词搜索。')
      html += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function unique(rows: DiscoveryHit[], limit: number) {
  const seen = new Set<string>()
  const result: DiscoveryHit[] = []
  for (const row of rows) {
    if (!validListing(row.repository, row.name)) continue
    const key = row.repository.toLowerCase() + '@' + row.name.normalize()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(row)
    if (result.length === limit) break
  }
  return result
}

function json(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Read only the serialized JSON in the public leaderboard. Never evaluate page scripts.
export function rankedSkills(html: string, feed: 'all-time' | 'trending') {
  const chunks: string[] = []
  for (const match of html.matchAll(/<script\b[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)) {
    const frame = json(match[1])
    if (Array.isArray(frame) && typeof frame[1] === 'string') chunks.push(frame[1])
  }
  for (const line of chunks.join('').split('\n')) {
    if (!line.includes('"initialSkills"')) continue
    const frame = json(line.slice(line.indexOf(':') + 1))
    const data = Array.isArray(frame) ? frame[3] : null
    if (!record(data) || data.view !== feed || !Array.isArray(data.initialSkills)) continue
    const rows: DiscoveryHit[] = []
    for (const [i, item] of data.initialSkills.entries()) {
      if (
        !record(item) ||
        typeof item.name !== 'string' ||
        item.skillId !== item.name ||
        typeof item.source !== 'string' ||
        typeof item.installs !== 'number' ||
        !Number.isSafeInteger(item.installs) ||
        item.installs < 0
      )
        continue
      rows.push({
        name: item.name,
        repository: item.source,
        installs: item.installs,
        rank: i + 1,
        ...(feed === 'trending' ? { period: '24h' as const } : {}),
        partial: false,
      })
    }
    return unique(rows, 50)
  }
  return []
}

export function topicSkills(html: string, topic: string) {
  const rows: DiscoveryHit[] = []
  for (const match of html.matchAll(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs
  )) {
    const data = json(match[1])
    if (
      !record(data) ||
      data['@type'] !== 'CollectionPage' ||
      data.url !== `${origin}/topic/${topic}` ||
      !Array.isArray(data.hasPart)
    )
      continue
    for (const item of data.hasPart) {
      if (
        !record(item) ||
        item['@type'] !== 'SoftwareApplication' ||
        typeof item.url !== 'string' ||
        !item.url.startsWith(origin + '/')
      )
        continue
      const [owner, repo, name, extra] = item.url.slice(origin.length + 1).split('/')
      if (!owner || !repo || !name || name !== item.name || extra !== undefined) continue
      const summary =
        typeof item.description === 'string' ? [...item.description].slice(0, 260).join('') : undefined
      rows.push({ repository: `${owner}/${repo}`, name, summary, partial: false })
    }
  }
  return unique(rows, 50)
}

type Search = (term: string, signal: AbortSignal) => Promise<{ skills: DiscoveryHit[] }>

export async function browse(feed: string, signal: AbortSignal, search: Search) {
  const terms = collections.get(feed)
  if (terms) {
    const results = await Promise.allSettled(terms.map((term) => search(term, signal)))
    const groups = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
    const incomplete = groups.length < terms.length
    // Interleave the first results from each term so a single task cannot dominate the list.
    const rows: DiscoveryHit[] = []
    for (let i = 0; i < 25; i++)
      for (const group of groups) if (group.skills[i]) rows.push(group.skills[i])
    const skills = unique(rows, 24)
    if (incomplete && !skills.length) throw new LabError('无法完整读取这个分类，请稍后重试。')
    return { skills, incomplete }
  }
  let skills: DiscoveryHit[]
  if (feed === 'all-time' || feed === 'trending') {
    skills = rankedSkills(await readPage(feed === 'all-time' ? '/' : '/trending', signal), feed)
  } else if (topics.has(feed)) {
    skills = topicSkills(await readPage('/topic/' + feed, signal), feed)
  } else throw new LabError('不支持此榜单或分类。')
  if (!skills.length) throw new LabError('暂时无法识别 skills.sh 的目录内容，请重试或使用关键词搜索。')
  return { skills }
}
