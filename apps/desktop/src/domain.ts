import type {
  DiscoveryHit,
  Library,
  LibraryItem,
  Receipt,
  UpdateCheck,
} from '../../../packages/protocol/index'

export type Inventory = Library & { receipts: Receipt[]; checks: UpdateCheck[] }
export type Options = {
  language: 'zh-Hans' | 'en' | 'system'
  theme: 'light' | 'dark' | 'system'
  tools: 'all' | 'pair' | 'claude'
  scope: 'ask' | 'project' | 'global'
  project?: string
}
export type Saved = Pick<DiscoveryHit, 'name' | 'repository'> & { date: number }
export type Bookmarks = { favorites: Saved[]; recent: Saved[]; recording: boolean }
export const tools = ['OpenCode', 'Codex', 'Claude Code'] as const
export const base = (path: string) => path.split('/').pop() || path
export const key = (h: Pick<DiscoveryHit, 'name' | 'repository'>) => `${h.repository.toLowerCase()}/${h.name}`
export const interrupted = (r: Receipt) => ['partial', 'applying', 'undoing'].includes(r.status)
export const attention = (item: LibraryItem) => ['problem', 'conflict', 'duplicate'].includes(item.status)
export function current(history: Receipt[]) {
  const seen = new Set<string>()
  return history.filter((r) => {
    if (['failed', 'undone'].includes(r.status) || seen.has(r.folder)) return false
    seen.add(r.folder)
    return true
  })
}
export function destination(section: string, options: Options, projects: string[]) {
  if (section.startsWith('/') && projects.includes(section)) return section
  if (options.scope === 'global') return 'global'
  if (options.scope === 'project' && options.project && projects.includes(options.project))
    return options.project
  return ''
}
export function saveHit(list: Saved[], hit: DiscoveryHit, remove = false) {
  const remaining = list.filter((x) => key(x) !== key(hit))
  // Preserve the on-disk date format, seconds since 1 January 2001.
  return remove
    ? remaining
    : [{ name: hit.name, repository: hit.repository, date: Date.now() / 1000 - 978307200 }, ...remaining]
}
export function filter(
  items: LibraryItem[],
  section: string,
  issue: string,
  query: string,
  desc: boolean,
  title: (item: LibraryItem) => string
) {
  const overrides = new Set(
    section.startsWith('/') ? items.filter((i) => i.project === section).flatMap((i) => i.aliases) : []
  )
  const term = query.trim().toLowerCase()
  const rows = items.filter((i) => {
    if (section === 'global' && i.project) return false
    if (section === 'issues' && (!attention(i) || (issue && i.status !== issue))) return false
    if (
      section.startsWith('/') &&
      i.project !== section &&
      (i.project || i.aliases.some((a) => overrides.has(a)))
    )
      return false
    if (tools.some((t) => t === section) && !i.routes.some((r) => r.tool === section)) return false
    return (
      !term ||
      [
        title(i),
        i.skillID,
        ...i.aliases,
        i.project || '',
        ...i.files.flatMap((f) => [f.name, f.target, f.description]),
        ...i.routes.map((r) => r.tool),
      ].some((s) => s.toLowerCase().includes(term))
    )
  })
  return rows.sort((a, b) => (desc ? -1 : 1) * title(a).localeCompare(title(b)) || a.id.localeCompare(b.id))
}

function numberOf(tag: string) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(preview|rc)\.([1-9]\d*))?$/.exec(tag)
  if (!match) return
  const tuple = [
    +match[1],
    +match[2],
    +match[3],
    match[4] === 'preview' ? 0 : match[4] === 'rc' ? 1 : 2,
    Number(match[5] || 0),
  ]
  if (tuple.every(Number.isSafeInteger)) return tuple
}
type Release = {
  tag_name: string
  draft: boolean
  prerelease: boolean
  assets: { name: string; state: string }[]
}
export function newest(data: Release[], installed: string) {
  let best = numberOf(installed)
  if (!best || !Array.isArray(data)) throw Error('Invalid release')
  let tag = '',
    found = false
  for (const r of data) {
    if (r.draft !== false || !r.tag_name?.startsWith('v')) continue
    const n = numberOf(r.tag_name.slice(1))
    if (!n || r.prerelease !== n[3] < 2 || (numberOf(installed)![3] === 2 && r.prerelease)) continue
    if (!r.assets?.some((a) => a.state === 'uploaded' && a.name === 'SkillShelf-macOS-arm64.dmg')) continue
    found = true
    const i = n.findIndex((v, i) => v !== best![i])
    if (i >= 0 && n[i] > best[i]) {
      best = n
      tag = r.tag_name
    }
  }
  if (!found) throw Error('No matching release')
  return tag
}
