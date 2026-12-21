import { mount, View, Scroll, effect, computed, windowSize } from 'nsh'
import { Input } from 'nsh/base'
import { Menu } from 'nsh/desktop'
import { Library } from './src/library'
import { attention, base, interrupted, tools } from './src/domain'
import { version } from './src/resources'
import { Shelf } from './src/native'
import {
  t,
  inventory,
  section,
  choose,
  projects,
  busy,
  error,
  notice,
  query,
  refs,
  scan,
  scanning,
  sidebar,
  appearance,
  panel,
  close,
  addProject,
  drop,
  move,
  item,
  show,
  browse,
  feed,
  begin,
  active,
} from './src/state'
import { Discovery, Settings, Records } from './src/pages'
import { Panels } from './src/dialogs'
import { c, row, Icon, Label, Button, Tip, glass } from './src/ui'

const names = () =>
  ({
    all: t('我的技能', 'My skills'),
    global: t('全局技能', 'Global skills'),
    issues: t('需要关注', 'Needs attention'),
    discover: t('发现技能', 'Discover'),
    settings: t('设置', 'Settings'),
    history: t('操作记录', 'History'),
    updates: t('技能更新', 'Skill updates'),
  }) as Record<string, string>
const searching = () => !['settings', 'history', 'updates'].includes(section())
const online = () => section() === 'discover'
const refresh = () => (online() ? browse(feed(), true) : scan())
const updateCount = computed(
  () =>
    inventory().checks.filter(
      (k) => k.available && !k.stale && active().some((r) => r.id === k.operation && r.status === 'installed')
    ).length
)
const pageName = () => names()[section()] ?? base(section())
const issueCount = computed(
  () =>
    inventory().items.filter(attention).length +
    inventory().notices.length +
    inventory().receipts.filter(interrupted).length
)
function Nav(p: { id: string; icon: string; count?: number; name?: string }) {
  const active = () => section() === p.id,
    label = () => p.name || names()[p.id] || base(p.id)
  return (
    <View
      role="button"
      testID={'nav-' + p.id}
      focusable
      accessibilityLabel={label()}
      accessibilityState={{ selected: active() }}
      tooltip={p.id.startsWith('/') ? <Tip text={p.id} /> : undefined}
      onPress={() => choose(p.id)}
      style={{
        ...row,
        height: 37,
        gap: 10,
        borderRadius: 10,
        paddingHorizontal: 11,
        backgroundColor: active() ? c().accent + '20' : 'transparent',
      }}
      hoverStyle={{ backgroundColor: c().hover }}
      focusVisibleStyle={{ borderColor: c().accent, borderWidth: 1 }}
    >
      <Icon
        name={p.icon}
        size={17}
        color={active() ? c().accent : p.id === 'issues' && p.count ? c().orange : c().muted}
      />
      <Label flex={1} bold={active()} lines={1} size={14} color={active() ? c().accent : c().ink}>
        {label()}
      </Label>
      {p.count !== undefined ? (
        <Label size={12} bold color={active() ? c().accent : c().muted}>
          {String(p.count)}
        </Label>
      ) : null}
    </View>
  )
}
function Group(p: { title: string; plus?: boolean }) {
  return (
    <View style={{ ...row, height: 34, marginTop: 13, paddingLeft: 11 }}>
      <Label bold size={12} color={c().muted} flex={1}>
        {p.title}
      </Label>
      {p.plus ? (
        <Button
          flat
          icon="plus"
          only
          id="add-project"
          label={t('添加项目', 'Add project')}
          disabled={scanning()}
          action={addProject}
        />
      ) : null}
    </View>
  )
}
function Sidebar() {
  return (
    <View
      style={{
        // Floating Liquid Glass panel: the inset and radius give the glass an edge to
        // highlight, and the tint replaces an opaque fill that would hide the material.
        width: windowSize().width < 1100 ? 192 : 218,
        margin: 8,
        marginRight: 0,
        borderRadius: 18,
        paddingHorizontal: 12,
        paddingBottom: 14,
        glassEffect: 'regular',
        glassTintColor: c().rail,
        backdropFilter: 'blur(24px)',
      }}
    >
      {/* The glass starts 8pt from the window's corner. nsh.json puts the traffic lights
          12pt inside it (center 27pt from the top), and this row centers on the same line. */}
      <View desktop={{ windowDrag: true }} style={{ ...row, height: 38, justifyContent: 'flex-end' }}>
        <Button
          flat
          only
          icon="sidebar"
          label={t('收起侧栏', 'Hide sidebar')}
          action={() => sidebar.set(false)}
        />
      </View>
      <View style={{ ...row, gap: 10, paddingHorizontal: 9, marginTop: 18, marginBottom: 21 }}>
        <View
          style={{
            height: 34,
            width: 34,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: 'linear-gradient(145deg, #5c9bff, #275dde)',
          }}
        >
          <Icon name="shelf" color="#ffffff" size={21} />
        </View>
        <Label size={19} bold>
          SkillShelf
        </Label>
      </View>
      <Scroll style={{ flex: 1 }} contentStyle={{ gap: 2, paddingBottom: 15 }}>
        <Nav id="all" icon="shelf" count={inventory().items.length} />
        <Nav id="discover" icon="compass" />
        <Nav id="global" icon="globe" count={inventory().items.filter((i) => !i.project).length} />
        <Nav id="issues" icon="alert" count={issueCount()} />
        <Group title={t('AI 工具', 'Tools')} />
        {tools.map((tool, n) => (
          <Nav
            id={tool}
            icon={['terminal', 'code', 'sparkle'][n]}
            count={inventory().items.filter((i) => i.routes.some((r) => r.tool === tool)).length}
          />
        ))}
        <Group title={t('工作空间', 'Workspaces')} plus />
        {projects().map((path) => (
          <Nav id={path} icon="folder" />
        ))}
        {!projects().length ? (
          <Button
            flat
            icon="folder"
            label={t('添加项目', 'Add project')}
            action={addProject}
            disabled={scanning()}
          />
        ) : null}
      </Scroll>
      <Nav id="updates" icon="refresh" count={updateCount() || undefined} />
      <Nav id="history" icon="history" />
      <Nav id="settings" icon="settings" />
      <View style={{ paddingTop: 10, paddingLeft: 11 }}>
        <Label size={11} color={c().muted}>
          {(Shelf.sample ? t('模拟数据', 'Sample data') : 'Preview') + '   ·   ' + version}
        </Label>
      </View>
    </View>
  )
}

function Header() {
  return (
    <View desktop={{ windowDrag: true }} style={{ ...row, height: 78, paddingHorizontal: 22, gap: 12 }}>
      {!sidebar() ? (
        <View style={{ paddingLeft: 70 }}>
          <Button
            glass
            only
            icon="sidebar"
            label={t('显示侧栏', 'Show sidebar')}
            action={() => sidebar.set(true)}
          />
        </View>
      ) : null}
      <Label flex={1} size={23} bold lines={1}>
        {pageName()}
      </Label>
      {searching() ? (
        <>
          <View
            style={{
              ...row,
              width: windowSize().width > 1150 ? 305 : 232,
              height: 34,
              paddingHorizontal: 12,
              borderRadius: 17,
              ...glass(),
            }}
            focusWithinStyle={{ borderColor: c().accent, borderWidth: 1 }}
          >
            <Icon name="search" size={16} />
            <Input
              ref={(node) => (refs.search = node)}
              testID="search"
              accessibilityLabel={t('搜索技能', 'Search skills')}
              value={query()}
              onChange={(e) => query.set(e.value)}
              onSubmit={() => {
                if (online()) void browse('search')
              }}
              placeholder={
                online()
                  ? t('搜索 skills.sh，按回车', 'Search skills.sh ↵')
                  : t('搜索技能、工具或路径', 'Search your library')
              }
              style={{ flex: 1, color: c().ink, fontSize: 14, height: 32 }}
            />
            {query() ? (
              <Button
                only
                flat
                icon="close"
                label={t('清除', 'Clear')}
                action={() => (online() ? browse('categories') : query.set(''))}
              />
            ) : (
              <Label size={12} color={c().faint}>
                ⌘ F
              </Label>
            )}
          </View>
          <Button
            icon={online() && query().trim() ? 'search' : 'refresh'}
            glass
            only
            label={online() ? t('在线搜索', 'Search online') : t('重新扫描', 'Rescan')}
            disabled={scanning()}
            action={() => (online() && query().trim() ? browse('search') : refresh())}
          />
        </>
      ) : null}
      <Button
        icon="plus"
        id="install"
        glass
        primary
        label={t('安装技能', 'Install skill')}
        disabled={scanning()}
        action={begin}
      />
    </View>
  )
}

function shortcuts() {
  const guard = (f: () => unknown) => () => {
    if (!busy() && !panel()) f()
  }
  Menu.setApplicationMenu([
    {
      label: t('技能', 'Skills'),
      submenu: [
        { label: t('添加项目', 'Add project'), shortcut: 'mod+o', onSelect: guard(addProject) },
        { label: t('安装技能', 'Install skill'), shortcut: 'mod+n', onSelect: guard(begin) },
        { label: t('重新扫描', 'Rescan'), shortcut: 'mod+r', onSelect: guard(refresh) },
        {
          label: t('搜索', 'Search'),
          shortcut: 'mod+f',
          onSelect: guard(() => searching() && refs.search?.focus()),
        },
        ...['all', 'discover', 'issues', 'history', 'updates', 'settings'].map((s, i) => ({
          label: names()[s],
          shortcut: 'mod+' + (s === 'settings' ? ',' : i + 1),
          onSelect: guard(() => choose(s)),
        })),
        { label: t('快捷键', 'Shortcuts'), shortcut: 'mod+/', onSelect: guard(() => show('keys')) },
        { label: t('上一个技能', 'Previous skill'), shortcut: 'mod+up', onSelect: guard(() => move(-1)) },
        { label: t('下一个技能', 'Next skill'), shortcut: 'mod+down', onSelect: guard(() => move(1)) },
        {
          label: t('查看详情', 'Details'),
          shortcut: 'mod+enter',
          onSelect: guard(() => searching() && !online() && item() && show('item')),
        },
        {
          label: t('切换侧栏', 'Toggle sidebar'),
          shortcut: 'mod+\\',
          onSelect: guard(() => sidebar.set(!sidebar())),
        },
        {
          label: t('关闭面板', 'Dismiss'),
          shortcut: 'escape',
          onSelect: () => (panel() ? close() : query.set('')),
        },
      ],
    },
  ])
}
export function Banner() {
  return busy() || error() || notice() ? (
    <View
      style={{
        ...row,
        paddingHorizontal: 14,
        paddingVertical: 9,
        backgroundColor: error() ? c().orange + '18' : c().tint,
        borderRadius: 12,
        marginHorizontal: 16,
        marginBottom: 8,
      }}
    >
      <Icon
        name={error() ? 'alert' : busy() ? 'refresh' : 'check'}
        color={error() ? c().orange : c().accent}
      />
      <Label flex={1} lines={5}>
        {busy() || t(error()) || notice()}
      </Label>
      {!busy() ? (
        <Button
          flat
          only
          icon="close"
          label={t('关闭', 'Close')}
          action={() => {
            error.set('')
            notice.set('')
          }}
        />
      ) : null}
    </View>
  ) : null
}
function App() {
  effect(shortcuts)
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c().paper }} onFileDrop={(e) => drop(e.uris)}>
      {sidebar() ? <Sidebar /> : null}
      <View style={{ flex: 1, backgroundColor: c().paper }}>
        <Header />
        {!panel() && (busy() || error() || notice()) ? <Banner /> : null}
        {online() ? (
          <Discovery />
        ) : section() === 'settings' ? (
          <Settings />
        ) : ['history', 'updates'].includes(section()) ? (
          <Records updates={section() === 'updates'} />
        ) : (
          <Library />
        )}
      </View>
      <Panels />
    </View>
  )
}
appearance()
mount(App)
void scan()
