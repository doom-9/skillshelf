import { signal, computed, batch, locale, setColorScheme, openUrl, type InputRef, type ListRef } from 'nsh'
import { Application } from 'nsh/desktop'
import { setLocale } from 'nsh/i18n'
import { Shelf } from './native'
import type {
  LibraryItem,
  Receipt,
  SourceComparison,
  DiscoveryHit,
  DiscoveryDetail,
  Catalog,
  Selection,
  Review,
  StorageReport,
  Snapshot,
  UpdateCheck,
} from '../../../packages/protocol/index'
import { messages, version } from './generated'
import {
  current,
  key,
  base,
  filter,
  destination,
  saveHit,
  newest,
  type Inventory,
  type Options,
  type Bookmarks,
} from './domain'

const projectsKey = 'library.workspaces.v1',
  settingsKey = 'settings.v1',
  savedKey = 'discovery.saved.v1',
  introKey = 'introduction.dismissed'
const invalid = new Set<string>()
function load<T>(key: string, fallback: T, validate: (v: T) => boolean): T {
  try {
    const v = JSON.parse(Shelf.read(key))
    if (v === null) return fallback
    if (validate(v)) return v
  } catch {}
  invalid.add(key)
  return fallback
}
export const projects = signal(
  load<string[]>(
    projectsKey,
    [],
    (v) => Array.isArray(v) && v.every((p) => typeof p === 'string' && p.startsWith('/'))
  )
)
export const options = signal(
  load<Options>(
    settingsKey,
    { language: 'zh-Hans', theme: 'system', tools: 'all', scope: 'ask' },
    (v) =>
      ['en', 'zh-Hans', 'system'].includes(v.language) &&
      ['system', 'light', 'dark'].includes(v.theme) &&
      ['ask', 'project', 'global'].includes(v.scope) &&
      ['pair', 'claude', 'all'].includes(v.tools)
  )
)
export const saved = signal(
  load<Bookmarks>(
    savedKey,
    { favorites: [], recent: [], recording: true },
    (v) =>
      typeof v.recording === 'boolean' &&
      [v.recent, v.favorites].every(
        (a) =>
          Array.isArray(a) &&
          a.every(
            (x) =>
              typeof x.repository === 'string' && typeof x.name === 'string' && typeof x.date === 'number'
          )
      )
  )
)
export const intro = signal(!load(introKey, false, (v) => typeof v === 'boolean'))
export const error = signal(invalid.size ? '设置无法读取，已保留原值。' : ''),
  notice = signal(''),
  busy = signal(''),
  scanning = signal(false)
export const inventory = signal<Inventory>({ items: [], notices: [], receipts: [], checks: [] })
export const section = signal('all'),
  query = signal(''),
  selected = signal(''),
  issue = signal(''),
  grid = signal(false),
  desc = signal(false),
  sidebar = signal(true)
export const panel = signal(''),
  compare = signal<(SourceComparison & { paths: string[] }) | null>(null),
  indices = signal([0, 1]),
  expanded = signal(false)
export const refs: { search?: InputRef; list?: ListRef } = {}
export const english = () =>
  options().language === 'en' || (options().language === 'system' && !locale().startsWith('zh'))
export function t(s: string, en?: string): string {
  if (!english()) return s
  if (en) return en
  if (s === '请先退出旧版 SkillShelf，再重新预览。') return 'Quit the older SkillShelf app and review again.'
  if (s === '设置无法读取，已保留原值。')
    return 'Settings could not be read. Your original values have been preserved.'
  if (Object.hasOwn(messages, s)) return messages[s]
  if (s.startsWith('已核对 ') && s.endsWith(' 的文件入口'))
    return 'Verified file access for ' + s.slice(4, -6).replaceAll('、', ', ')
  if (s.startsWith('最近进度 · ')) return 'Last step · ' + t(s.slice(7))
  if (s.startsWith('技能文件已有本地修改。'))
    return (
      'Local edits detected. Your changes are preserved.\n' +
      s
        .slice(11)
        .replace('已保留改动，请核对后重试。', '')
        .replaceAll('新增 ', 'Added ')
        .replaceAll('修改 ', 'Modified ')
        .replaceAll('移除 ', 'Removed ')
    )
  return s
}
function save(k: string, data: unknown) {
  try {
    if (!invalid.has(k)) {
      Shelf.save(k, JSON.stringify(data))
      return
    }
  } catch {}
  error.set(
    t(
      '设置无法读取，已保留原值。',
      'Your original settings were preserved. Changes apply to this session only.'
    )
  )
}
export function appearance() {
  const { language, theme } = options()
  setLocale(language === 'system' ? null : language)
  setColorScheme(theme)
}
export function setOptions(p: Partial<Options>) {
  options.set({ ...options(), ...p })
  save(settingsKey, options())
  appearance()
}
export function setSaved(p: Partial<Bookmarks>) {
  saved.set({ ...saved(), ...p })
  save(savedKey, saved())
}
export function dismiss() {
  intro.set(false)
  save(introKey, true)
}
export const active = computed(() => current(inventory().receipts))
export const title = (i: LibraryItem) => {
  const known: Record<string, string> = {
    'ego-browser': 'Ego 浏览器',
    'agent-browser': '浏览器助手',
    'skill-creator': '技能创建助手',
    'web-design-guidelines': '网页设计规范',
    'vercel-react-best-practices': 'React 最佳实践',
    'order-weekly-report': '订单周报',
    'tiktok-sea-post-listing-ops': 'TikTok 上架后运营',
    'tiktok-sea-product-selection': 'TikTok 东南亚选品',
  }
  const name = i.files[0]?.name
  if (name && name !== i.skillID) return name
  return Object.hasOwn(known, i.skillID)
    ? t(known[i.skillID])
    : i.skillID.replace(/[-_]/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase())
}
export const rows = computed(() => filter(inventory().items, section(), issue(), query(), desc(), title))
export const item = computed(() => rows().find((i) => i.id === selected()) ?? rows()[0])
export const scope = (p?: string) => (p ? base(p) : t('全局', 'Global'))
export const managed = (i: LibraryItem) =>
  i.files.length === 1
    ? active().find(
        (r) =>
          r.status === 'installed' && r.folder + '/SKILL.md' === i.files[0].target && r.project === i.project
      )
    : undefined
export function select(id: string) {
  selected.set(id)
  expanded.set(false)
  indices.set([0, 1])
}
export function move(delta: number) {
  if (panel() || busy() || ['discover', 'settings', 'updates', 'history'].includes(section())) return
  const i = rows().indexOf(item()) + delta
  if (rows()[i]) {
    select(rows()[i].id)
    refs.list?.scrollToIndex({ index: i, viewPosition: 0.5 })
  }
}
export function choose(s: string) {
  if (panel() || busy()) return
  batch(() => {
    section.set(s)
    query.set('')
    issue.set('')
    select('')
    notice.set('')
    error.set('')
    if (s === 'discover' && feed() === 'search') void browse('categories')
  })
}
export async function rpc<T>(method: string, params: unknown = {}): Promise<T> {
  // A normal quit (including a development restart) must not interrupt a file change.
  const writing = method.endsWith('.apply') || method === 'storage.cleanup'
  const stop = writing ? Application.on('quitRequest', () => Application.cancelQuitRequest()) : undefined
  try {
    const reply = JSON.parse(await Shelf.request(method, JSON.stringify(params)))
    if (reply.error) throw Error(reply.error.message)
    return reply.result
  } finally {
    stop?.()
  }
}
export function showError(e: unknown) {
  error.set(e instanceof Error ? e.message : String(e))
}
export function reveal(path: string) {
  try {
    Shelf.reveal(path)
  } catch (e) {
    showError(e)
  }
}
export async function link(url: string) {
  try {
    if (/^https:\/\/(github\.com|skills\.sh)\//.test(url)) await openUrl(url)
  } catch (e) {
    showError(e)
  }
}
export async function scan() {
  if (scanning()) return
  scanning.set(true)
  if (!busy() && !invalid.size) error.set('')
  try {
    const data = await rpc<Inventory>('library.scan', { projects: projects() })
    inventory.set(data)
    select(item()?.id || '')
  } catch (e) {
    showError(e)
  } finally {
    scanning.set(false)
  }
}
export async function work(label: string, fn: () => Promise<void>) {
  if (busy()) return
  busy.set(label)
  error.set('')
  notice.set('')
  try {
    await fn()
  } catch (e) {
    showError(e)
  } finally {
    busy.set('')
  }
}
export function setProjects(paths: string[]) {
  projects.set(paths)
  save(projectsKey, paths)
}
export function addProject() {
  return work(t('选择项目', 'Choose a project'), async () => {
    const path = await Shelf.folder(t('添加项目', 'Add project'))
    if (!path) return
    if (!projects().includes(path)) setProjects([...projects(), path])
    section.set(path)
    query.set('')
    select('')
    await scan()
  })
}
export function forget(path: string) {
  if (scanning() || busy()) return
  setProjects(projects().filter((p) => p !== path))
  if (options().project === path) setOptions({ project: undefined, scope: 'ask' })
  choose('all')
  void scan()
}
export function compareFiles(i: LibraryItem, pair: number[]) {
  return work(t('正在对比…', 'Comparing…'), async () => {
    const result = await rpc<SourceComparison>('library.compare', {
      item: i.id,
      indices: pair,
      fingerprints: pair.map((n) => i.files[n].fingerprint),
    })
    indices.set(pair)
    compare.set({ ...result, paths: pair.map((n) => i.files[n].target) })
    panel.set('compare')
  })
}
export function show(name: string) {
  if (!panel() && !busy()) {
    error.set('')
    notice.set('')
    panel.set(name)
  }
}
export const form = signal<Partial<Selection>>({}),
  catalog = signal<Catalog | null>(null),
  repo = signal(''),
  detail = signal<DiscoveryDetail | null>(null)
export const review = signal<Review | null>(null),
  method = signal(''),
  sensitive = signal(false),
  report = signal<StorageReport | null>(null),
  demo = signal<Snapshot | null>(null)
export const applyOptions = (p: Partial<Selection>) => form.set({ ...form(), ...p })
export function close() {
  if (busy()) return
  const discard = ['source', 'select', 'detail', 'review', 'updateCopy'].includes(panel())
  panel.set('')
  error.set('')
  review.set(null)
  detail.set(null)
  catalog.set(null)
  sensitive.set(false)
  report.set(null)
  compare.set(null)
  if (discard)
    void work(t('正在关闭…', 'Closing…'), async () => {
      await rpc('source.discard')
    })
}
export function begin() {
  const dest = destination(section(), options(), projects())
  form.set({
    scope: dest ? (dest === 'global' ? 'global' : 'project') : undefined,
    project: dest && dest !== 'global' ? dest : undefined,
    pair: options().tools !== 'claude',
    claude: options().tools !== 'pair',
  })
  repo.set('')
  catalog.set(null)
  detail.set(null)
  show('source')
}
export function resolveSource(kind: 'github' | 'local', location?: string, copyOf?: Selection['copyOf']) {
  return work(t('正在读取技能…', 'Reading skills…'), async () => {
    let path = location ?? (await Shelf.folder(t('选择技能文件夹', 'Choose a skill folder')))
    if (!path) return
    if (kind === 'local') path = await Shelf.canonical(path)
    const result = await rpc<Catalog>('source.resolve', { kind, location: path })
    if (copyOf && (result.choices.length !== 1 || result.choices[0].ambiguous))
      throw Error(t('无法确定原技能。', 'Cannot identify this skill.'))
    catalog.set(result)
    applyOptions({
      name: result.choices.find((c) => !c.ambiguous)?.name,
      copyOf,
      rename: copyOf ? `${result.choices[0].name}-copy` : undefined,
    })
    panel.set('select')
  })
}
export function drop(uris: string[]) {
  if (busy() || (panel() && panel() !== 'source')) return
  if (uris.length !== 1 || !uris[0].startsWith('file:///')) {
    error.set(t('请拖入一个本地文件夹。', 'Drop a single local folder.'))
    return
  }
  try {
    const path = decodeURIComponent(uris[0].slice(7))
    if (!panel()) begin()
    void resolveSource('local', path)
  } catch (e) {
    showError(e)
  }
}
export function target(path: string) {
  applyOptions({
    scope: path === 'global' ? 'global' : 'project',
    project: path === 'global' ? undefined : path,
  })
}
export function pickTarget() {
  return work(t('选择安装项目', 'Choose project'), async () => {
    const p = await Shelf.folder(t('选择安装项目', 'Choose project'))
    if (p) target(p)
  })
}
export function preview(route: string, params: object) {
  return work(t('正在核对变更…', 'Reviewing changes…'), async () => {
    const result = await rpc<Review>(route, { ...params, projects: projects() })
    review.set(result)
    method.set(
      route === 'manage.preview' ? 'manage.apply' : route === 'undo.preview' ? 'undo.apply' : 'install.apply'
    )
    sensitive.set(false)
    panel.set('review')
  })
}
export function confirm() {
  const r = review()
  if (!r || panel() !== 'review' || (r.sensitive?.length && !sensitive())) return
  return work(t('正在执行并核对变更…', 'Applying changes…'), async () => {
    try {
      const result = await rpc<Receipt>(method(), { ticket: r.ticket, includeSensitive: sensitive() })
      if (result.project && !projects().includes(result.project) && method() === 'install.apply')
        setProjects([...projects(), result.project])
      section.set(method() === 'install.apply' ? result.project || 'global' : 'history')
      query.set('')
      notice.set(t(result.message))
    } catch (e) {
      section.set('history')
      throw e
    } finally {
      panel.set('')
      review.set(null)
      detail.set(null)
      catalog.set(null)
      sensitive.set(false)
      await scan()
      select(rows().find((i) => i.aliases.includes(r.skill))?.id || '')
    }
  })
}
export const updateCopy = signal<UpdateCheck | null>(null),
  rename = signal('')
export function checkUpdates(list: Receipt[]) {
  return work(t('正在检查技能更新…', 'Checking skills…'), async () => {
    const failed: string[] = []
    for (const r of list) {
      try {
        await rpc('update.check', { operation: r.id })
      } catch (e) {
        failed.push(`${r.skill} · ${t(e instanceof Error ? e.message : String(e))}`)
      }
    }
    await scan()
    if (failed.length) error.set(failed.join('\n'))
    else notice.set(t('已完成检查', 'Check complete'))
  })
}
export function storage(clean = false) {
  return work(t('正在核对备份…', 'Checking backups…'), async () => {
    if (clean) {
      const ticket = report()?.ticket
      if (!ticket || panel() !== 'cleanup') return
      panel.set('')
      report.set(null)
      await rpc('storage.cleanup', { ticket })
    }
    report.set(await rpc<StorageReport>('storage.inspect'))
    panel.set('storage')
  })
}
export function lab(action = 'skills.list') {
  return work(t('正在准备演示…', 'Preparing demo…'), async () => {
    demo.set(
      await rpc<Snapshot>('demo.' + action, action === 'install.apply' ? { preview: demo()?.preview } : {})
    )
    panel.set('demo')
  })
}

type Page = { skills: DiscoveryHit[]; incomplete?: boolean; time: number }
export const feed = signal('categories'),
  page = signal<Page | null>(null),
  finding = signal(false),
  feedError = signal('')
let request = 0
const cache = new Map<string, Page>()
export const hits = computed<DiscoveryHit[]>(() => {
  const tab = feed()
  if (tab === 'favorites' || tab === 'recent') return saved()[tab].map((x) => ({ ...x, partial: false }))
  return page()?.skills ?? []
})
export function favorite(h: DiscoveryHit) {
  return saved().favorites.some((x) => key(x) === key(h))
}
export function toggle(h: DiscoveryHit) {
  setSaved({ favorites: saveHit(saved().favorites, h, favorite(h)) })
}
export async function browse(id: string, force = false) {
  const searching = id === 'search',
    term = query().trim()
  if (searching && !term) return
  const seq = ++request,
    old = cache.get(id)
  if (!searching) query.set('')
  feed.set(id)
  feedError.set('')
  page.set(old ?? null)
  finding.set(false)
  if (
    ['categories', 'favorites', 'recent'].includes(id) ||
    (!force && old && !old.incomplete && Date.now() - old.time < 300000)
  )
    return
  finding.set(true)
  try {
    const result = searching
      ? await rpc<Page>('market.search', { query: term })
      : await rpc<Page>('market.browse', { feed: id })
    if (seq !== request) return
    if (result.incomplete && old?.skills.length && !old.incomplete) {
      feedError.set(t('部分关键词暂时不可用。', 'Partial response. Showing saved results.'))
      return
    }
    const next = { ...result, time: Date.now() }
    if (!searching) cache.set(id, next)
    page.set(next)
  } catch (e) {
    if (seq === request) feedError.set(t(e instanceof Error ? e.message : String(e)))
  } finally {
    if (seq === request) finding.set(false)
  }
}
export function inspect(hit: DiscoveryHit) {
  begin()
  panel.set('detail')
  return work(t('正在读取 GitHub 仓库…', 'Reading GitHub repository…'), async () => {
    const d = await rpc<DiscoveryDetail>('market.inspect', { repository: hit.repository, name: hit.name })
    if (d.name !== hit.name || d.repository !== hit.repository)
      throw Error(t('来源与搜索结果不一致，请重新搜索。', 'The source changed. Search again.'))
    detail.set(d)
    applyOptions({ name: d.name, discoveryDigest: d.digest, repository: d.repository })
    if (saved().recording) setSaved({ recent: saveHit(saved().recent, hit).slice(0, 30) })
  })
}
export const release = signal(''),
  releaseHome = 'https://github.com/doom-9/skillshelf/releases'
export function checkApp() {
  return work(t('正在检查软件更新…', 'Checking for updates…'), async () => {
    release.set('')
    try {
      const res = await fetch('https://api.github.com/repos/doom-9/skillshelf/releases?per_page=100', {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      })
      if (res.status === 403 || res.status === 429) {
        error.set(t('GitHub 请求次数已达上限，请稍后重试。', 'GitHub rate limit reached. Try again later.'))
        return
      }
      if (!res.ok) throw Error()
      const tag = newest(await res.json(), version)
      release.set(tag)
      if (!tag) notice.set(t('已是最新版本', 'Up to date'))
    } catch {
      error.set(t('无法检查软件更新。', 'Unable to check for updates.'))
    }
  })
}
