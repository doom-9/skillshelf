import { createInterface } from 'node:readline'
import { LabError, type DiscoveryHit, type SearchRequest } from '../protocol/index.ts'
import { validListing } from './install/source.ts'
import { browse } from './directory.ts'

// This process has read access to the bundled engine only. It never receives library paths.
process.env.DO_NOT_TRACK = process.env.DISABLE_TELEMETRY = '1'
delete process.env.SKILLS_API_URL

async function search(query: string, signal: AbortSignal) {
  if (
    typeof query !== 'string' ||
    !query.trim() ||
    [...query.trim()].length > 80 ||
    /\p{Cc}/u.test(query)
  )
    throw new LabError('请输入 1 至 80 个字符的搜索词。')
  const { searchSkills } = await import('skills')
  const result = await searchSkills(query.trim(), { limit: 25, signal })
  const skills: DiscoveryHit[] = []
  const seen = new Set<string>()
  for (const hit of result.skills) {
    const [repository, name, extra] = hit.source.split('@')
    // Never use a URL supplied by the directory as a repository or executable link.
    if (extra !== undefined || name !== hit.name || !validListing(repository, name)) continue
    const id = repository.toLowerCase() + '@' + name.normalize()
    if (seen.has(id)) continue
    seen.add(id)
    const installs =
      hit.installs !== undefined && Number.isSafeInteger(hit.installs) && hit.installs >= 0
        ? hit.installs
        : undefined
    skills.push({ name, repository, installs, partial: hit.match === 'partial' })
  }
  return { skills }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let id: number | null = null
  try {
    const request: SearchRequest = JSON.parse(line)
    if (request?.jsonrpc !== '2.0' || !Number.isSafeInteger(request.id))
      throw new LabError('无效搜索请求。')
    id = request.id
    if (request.method !== 'market.search' && request.method !== 'market.browse')
      throw new LabError('此进程仅支持在线搜索和浏览。')
    const signal = AbortSignal.timeout(12000)
    const result =
      request.method === 'market.browse'
        ? await browse(request.params?.feed, signal, search)
        : await search(request.params?.query, signal)
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
  } catch (error) {
    const message =
      error instanceof LabError
        ? error.message
        : '暂时无法连接 skills.sh，请检查网络后重试。本机技能仍可使用。'
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32003, message } }) + '\n')
  }
}
