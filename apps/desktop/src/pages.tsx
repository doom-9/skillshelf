import { Scroll, View, List, windowSize } from 'nsh'
import type { DiscoveryHit, Receipt, Review } from '../../../packages/protocol/index'
import {
  t,
  active,
  inventory,
  feed,
  hits,
  page,
  feedError,
  finding,
  browse,
  favorite,
  toggle,
  inspect,
  saved,
  setSaved,
  options,
  setOptions,
  projects,
  checkApp,
  releaseHome,
  release,
  link,
  show,
  checkUpdates,
  preview,
  rename,
  updateCopy,
  storage,
  lab,
  scan,
  scanning,
} from './state'
import { version } from './resources'
import { saveHit, interrupted } from './domain'
import { c, wrap, row, card, hr, Button, Empty, Label, Note, Heading, Tag, Tile, date } from './ui'
import { Actions } from './library'

const topics = [
  ['office', '文档办公', 'Documents', 'PPT · Excel · PDF'],
  ['ecommerce', '电商运营', 'Commerce', 'Shopify · TikTok'],
  ['marketing', '市场营销', 'Marketing', 'SEO · Growth'],
  ['design', '界面设计', 'UI design', 'UI · UX · Figma'],
  ['data', '数据分析', 'Analytics', 'BI · Data'],
  ['media', '影音创作', 'Media', 'Audio · Video'],
  ['agent-workflows', 'AI 工作流', 'AI workflows', 'Agents · MCP'],
  ['testing', '软件测试', 'Testing', 'E2E · QA'],
  ['databases', '数据库', 'Databases', 'SQL · Redis'],
  ['mobile', '移动开发', 'Mobile', 'iOS · Android'],
  ['react', '前端与 React', 'Front end', 'React · CSS'],
  ['nextjs', 'Next.js', 'Next.js', 'Routing · SSR'],
]
const tabs = [
  ['categories', '分类浏览', 'Categories', 'grid'],
  ['all-time', '热门榜', 'All time', 'chart'],
  ['trending', '趋势榜', 'Trending', 'sparkle'],
  ['favorites', '我的收藏', 'Favorites', 'star'],
  ['recent', '最近浏览', 'Recent', 'history'],
]
function installed(h: DiscoveryHit) {
  return active().some(
    (r) =>
      r.kind === 'github' &&
      r.status === 'installed' &&
      (r.sourceName || r.skill) === h.name &&
      r.source.toLowerCase() === h.repository.toLowerCase()
  )
}
function Hit(p: { hit: () => DiscoveryHit }) {
  const h = p.hit
  return (
    <View
      style={{
        ...row,
        gap: 14,
        paddingHorizontal: 16,
        height: 90,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: c().line,
      }}
      hoverStyle={{ backgroundColor: c().soft }}
    >
      {h().rank ? (
        <Label bold color={c().accent}>
          {'#' + h().rank}
        </Label>
      ) : null}
      <View
        style={{ ...row, flex: 1, gap: 14 }}
        focusable
        role="button"
        accessibilityLabel={h().name}
        onPress={() => inspect(h())}
      >
        <Tile id={h().name} size={44} />
        <View style={{ flex: 1, gap: 4 }}>
          <Label bold size={15} lines={1}>
            {h().name}
          </Label>
          <Note lines={1}>{h().repository}</Note>
          {h().summary ? <Note lines={1}>{h().summary}</Note> : null}
        </View>
      </View>
      {installed(h()) ? <Tag text={t('已安装', 'Installed')} color={c().green} /> : null}
      {h().installs !== undefined ? (
        <Note>{(h().period === '24h' ? '24 h · ' : '') + h().installs + t(' 次安装', ' installs')}</Note>
      ) : null}
      <Button
        only
        icon="star"
        label={favorite(h()) ? t('取消收藏', 'Unsave') : t('收藏', 'Save')}
        selected={favorite(h())}
        action={() => toggle(h())}
      />
      {feed() === 'recent' ? (
        <Button
          only
          icon="close"
          label={t('移除记录', 'Forget visit')}
          action={() => setSaved({ recent: saveHit(saved().recent, h(), true) })}
        />
      ) : null}
      <Button label={t('查看详情', 'Details')} action={() => inspect(h())} />
    </View>
  )
}
export function Discovery() {
  const topic = () => topics.find((v) => v[0] === feed())
  return (
    <View style={{ flex: 1, paddingHorizontal: 22, gap: 16 }}>
      <View style={wrap}>
        {tabs.map(([id, zh, en, icon]) => (
          <Button
            icon={icon}
            label={t(zh, en)}
            selected={feed() === id || (!!topic() && id === 'categories')}
            action={() => browse(id)}
          />
        ))}
      </View>
      {feed() === 'categories' ? (
        <Scroll style={{ flex: 1 }} contentStyle={{ gap: 15, paddingBottom: 24 }}>
          <View
            style={{
              height: 105,
              justifyContent: 'center',
              paddingHorizontal: 24,
              borderRadius: 19,
              gap: 8,
              backgroundImage: `linear-gradient(110deg, ${c().tint}, ${c().purple}16)`,
            }}
          >
            <Label size={21} bold>
              {t('想让 AI 帮你做什么？', 'What would you like AI to do?')}
            </Label>
            <Note>
              {t(
                '从常用场景开始，也可以搜索 skills.sh。安装前先查看来源和说明。',
                'Explore by topic or search skills.sh. Check the source and instructions before installing.'
              )}
            </Note>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {topics.map(([id, zh, en, hint], n) => (
              <View
                role="button"
                accessibilityLabel={t(zh, en)}
                focusable
                onPress={() => browse(id)}
                style={{
                  ...row,
                  gap: 13,
                  width: windowSize().width > 1100 ? '32%' : '48%',
                  paddingHorizontal: 16,
                  height: 91,
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: c().line,
                }}
                hoverStyle={{ backgroundColor: c().soft }}
                focusVisibleStyle={{ borderColor: c().accent }}
              >
                <Tile id={id} size={43} n={n} />
                <View style={{ gap: 5, flex: 1 }}>
                  <Label size={15} bold>
                    {t(zh, en)}
                  </Label>
                  <Note>{hint}</Note>
                </View>
              </View>
            ))}
          </View>
        </Scroll>
      ) : (
        <>
          <View style={wrap}>
            {topic() ? (
              <Button glass icon="back" label={t('全部分类', 'All topics')} action={() => browse('categories')} />
            ) : null}
            <Label size={16} bold flex={1}>
              {topic()
                ? t(topic()![1], topic()![2])
                : feed() === 'search'
                  ? t('搜索结果', 'Search results')
                  : feed() === 'trending'
                    ? t('过去 24 小时安装量', 'Installs in the last 24 hours')
                    : feed() === 'all-time'
                      ? t('累计安装量', 'Total installs')
                      : t('仅保存在本机', 'Only on this Mac')}
            </Label>
            {feed() === 'recent' ? (
              <>
                <Button
                  glass
                  label={saved().recording ? t('暂停记录', 'Pause history') : t('恢复记录', 'Resume history')}
                  action={() => setSaved({ recording: !saved().recording })}
                />
                <Button
                  glass
                  danger
                  label={t('清空记录', 'Clear')}
                  disabled={!saved().recent.length}
                  action={() => show('clear')}
                />
              </>
            ) : null}
            {page() ? (
              <Note>{'skills.sh · ' + new Date(page()!.time).toTimeString().slice(0, 5)}</Note>
            ) : null}
          </View>
          {feedError() || page()?.incomplete ? (
            <View style={row}>
              <Label color={c().orange} flex={1}>
                {feedError() || t('部分关键词暂时不可用。', 'Some results are unavailable.')}
              </Label>
              <Button label={t('重试', 'Retry')} action={() => browse(feed(), true)} />
            </View>
          ) : null}
          {hits().length ? (
            <List
              each={hits()}
              estimatedItemSize={90}
              style={{ flex: 1 }}
              contentStyle={{ gap: 10, paddingBottom: 20 }}
            >
              {(h) => <Hit hit={h} />}
            </List>
          ) : (
            <Empty
              icon="compass"
              title={finding() ? t('正在查找…', 'Searching…') : t('暂无结果', 'No results')}
              body={t(
                '使用顶部搜索框查找技能，或浏览其他分类。',
                'Search at the top or browse another category.'
              )}
            />
          )}
        </>
      )}
    </View>
  )
}

export function Settings() {
  return (
    <Scroll style={{ flex: 1 }} contentStyle={{ gap: 15, paddingHorizontal: 22, paddingBottom: 24 }}>
      <View style={card()}>
        <Heading>{t('语言与外观', 'Language and appearance')}</Heading>
        <View style={wrap}>
          {(['zh-Hans', 'en', 'system'] as const).map((language, i) => (
            <Button
              label={['简体中文', 'English', t('跟随系统语言', 'System language')][i]}
              action={() => setOptions({ language })}
              selected={options().language === language}
            />
          ))}
        </View>
        <View style={wrap}>
          {(['system', 'light', 'dark'] as const).map((theme, i) => (
            <Button
              label={[t('跟随系统外观', 'System appearance'), t('浅色', 'Light'), t('深色', 'Dark')][i]}
              action={() => setOptions({ theme })}
              selected={options().theme === theme}
            />
          ))}
        </View>
      </View>
      <View style={card()}>
        <Heading>{t('安装偏好', 'Installation defaults')}</Heading>
        <Note>
          {t(
            '在项目内安装时，优先使用当前项目。每次安装都需预览和确认。',
            'An open project takes priority. Every install requires a review.'
          )}
        </Note>
        <View style={wrap}>
          {(['ask', 'global', 'project'] as const).map((scope, i) => (
            <Button
              label={[t('每次询问', 'Ask every time'), t('全局', 'Global'), t('指定项目', 'Project')][i]}
              action={() => setOptions({ scope })}
              selected={options().scope === scope}
            />
          ))}
        </View>
        {options().scope === 'project' ? (
          <>
            {projects().length ? (
              projects().map((project) => (
                <View role="button" focusable onPress={() => setOptions({ project })}>
                  <Label color={options().project === project ? c().accent : c().muted}>
                    {(options().project === project ? '✓  ' : '○  ') + project}
                  </Label>
                </View>
              ))
            ) : (
              <Note>{t('先在左侧添加项目。', 'Add a project in the sidebar first.')}</Note>
            )}
          </>
        ) : null}
        <View style={wrap}>
          {(['all', 'pair', 'claude'] as const).map((tools, i) => (
            <Button
              label={[t('全部工具', 'All tools'), 'OpenCode + Codex', 'Claude Code'][i]}
              action={() => setOptions({ tools })}
              selected={options().tools === tools}
            />
          ))}
        </View>
      </View>
      <View style={card()}>
        <Heading>{t('本地数据', 'Local data')}</Heading>
        <Note>
          {t(
            '只保留最近 30 个浏览过的技能。备份清理会保留可撤销的副本。',
            'Only the last 30 visits are stored. Cleanup protects backups needed for undo.'
          )}
        </Note>
        <View style={wrap}>
          <Button
            label={saved().recording ? t('暂停记录', 'Pause history') : t('恢复记录', 'Resume history')}
            action={() => setSaved({ recording: !saved().recording })}
          />
          <Button
            danger
            label={t('清空最近浏览', 'Clear recent')}
            disabled={!saved().recent.length}
            action={() => show('clear')}
          />
          <Button label={t('管理备份', 'Manage backups')} action={() => storage()} />
        </View>
      </View>
      <View style={card()}>
        <Heading>{'SkillShelf ' + version}</Heading>
        <Note>
          {t(
            '手动检查 GitHub Releases。下载与安装由你决定。',
            'Manually check GitHub Releases. You decide when to download and install.'
          )}
        </Note>
        <View style={wrap}>
          <Button label={t('检查软件更新', 'Check for app updates')} action={checkApp} />
          <Button
            label={t('发行说明 ↗', 'Release notes ↗')}
            action={() => link(releaseHome + (release() ? '/tag/' + release() : ''))}
          />
          {release() ? (
            <Button
              primary
              label={t('下载 ', 'Download ') + release()}
              action={() => link(releaseHome + '/download/' + release() + '/SkillShelf-macOS-arm64.dmg')}
            />
          ) : null}
          <Button icon="play" label={t('安装演示', 'Demo')} action={() => lab()} />
          <Button icon="keyboard" label={t('快捷键', 'Shortcuts')} action={() => show('keys')} />
        </View>
      </View>
    </Scroll>
  )
}

export function Changes(p: { changes: Review['changes'] }) {
  return (
    <View style={{ gap: 6 }}>
      {(['added', 'modified', 'removed'] as const).map((k, i) =>
        p.changes?.[k]?.length ? (
          <Label size={12} color={[c().green, c().orange, c().red][i]} copy>
            {[t('新增', 'Added'), t('修改', 'Modified'), t('移除', 'Removed')][i] +
              '  ' +
              p.changes![k].join(' · ')}
          </Label>
        ) : null
      )}
    </View>
  )
}
function Updates(p: { receipt: Receipt }) {
  const check = () => inventory().checks.find((k) => k.operation === p.receipt.id)
  function plan(copy: boolean) {
    const k = check()!
    if (copy) {
      updateCopy.set(k)
      rename.set(p.receipt.skill + '-copy')
      show('updateCopy')
    } else void preview('update.preview', { operation: k.operation, digest: k.digest })
  }
  return (
    <View style={card()}>
      <View style={row}>
        <Tile id={p.receipt.skill} />
        <Label bold flex={1}>
          {p.receipt.skill}
        </Label>
        <Button label={t('检查更新', 'Check')} action={() => checkUpdates([p.receipt])} />
      </View>
      <Note>{p.receipt.source + '  ·  ' + p.receipt.folder}</Note>
      {check() ? (
        <>
          <Note>{date(check()!.checked)}</Note>
          <Heading>
            {check()!.stale
              ? t('检查结果已过期', 'Check expired')
              : check()!.available
                ? t('有新版本', 'Update available')
                : t('已是最新版本', 'Up to date')}
          </Heading>
          <Changes changes={check()!.changes} />
          {check()!.edited ? (
            <>
              <Label color={c().orange}>
                {t('存在本地改动，建议另存副本。', 'Local changes detected. Save a copy to preserve them.')}
              </Label>
              <Changes changes={check()!.localChanges} />
            </>
          ) : null}
          {(check()!.available || check()!.edited) && !check()!.stale ? (
            <View style={wrap}>
              <Button
                primary
                disabled={check()!.edited}
                label={t('预览更新', 'Review update')}
                action={() => plan(false)}
              />
              <Button label={t('另存独立副本', 'Save a copy')} action={() => plan(true)} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  )
}
export function Records(p: { updates: boolean }) {
  const list = () =>
    p.updates ? active().filter((r) => r.kind === 'github' && r.status === 'installed') : inventory().receipts
  function label(r: Receipt) {
    if (interrupted(r)) return t('需要恢复', 'Needs recovery')
    if (r.status === 'undone') return t('已撤销', 'Undone')
    if (r.status === 'failed') return t('未完成', 'Failed')
    return t(
      (
        { remove: '已移除', share: '已添加共享', unlink: '已解除共享', update: '已更新' } as Record<
          string,
          string
        >
      )[r.action || ''] || '已安装'
    )
  }
  return (
    <Scroll style={{ flex: 1 }} contentStyle={{ gap: 14, paddingHorizontal: 22, paddingBottom: 24 }}>
      <View style={row}>
        <Label flex={1} color={c().muted}>
          {p.updates
            ? t(
                '仅检查由 SkillShelf 从 GitHub 安装的技能。',
                'Only GitHub skills installed with SkillShelf can be checked.'
              )
            : t(
                '按时间倒序排列。撤销前会核对当前文件。',
                'Newest first. Current files are checked before undo.'
              )}
        </Label>
        {p.updates ? (
          <Button
            primary
            disabled={!list().length}
            label={t('全部检查', 'Check all')}
            action={() => checkUpdates(list())}
          />
        ) : (
          <Button label={t('刷新', 'Refresh')} disabled={scanning()} action={scan} />
        )}
      </View>
      {list().map((r) =>
        p.updates ? (
          <Updates receipt={r} />
        ) : (
          <View style={card()}>
            <View style={row}>
              <Tile id={r.skill} />
              <Label bold size={15} flex={1}>
                {r.skill}
              </Label>
              <Tag text={label(r)} color={interrupted(r) ? c().orange : c().accent} />
              <Note>{date(r.created)}</Note>
            </View>
            <Note>{r.tools.join(' · ') + '   /   ' + r.folder}</Note>
            <Label>{t(r.message)}</Label>
            {active().some((a) => a.id === r.id) || interrupted(r) ? (
              <>
                <View style={hr()} />
                <Actions receipt={r} />
              </>
            ) : null}
          </View>
        )
      )}
      {!list().length ? (
        <Empty
          icon={p.updates ? 'refresh' : 'history'}
          title={
            p.updates ? t('暂无可检查的技能', 'No eligible skills') : t('暂无操作记录', 'No history yet')
          }
          body={t(
            '使用 SkillShelf 安装后，相关记录会出现在这里。',
            'Your SkillShelf installations will appear here.'
          )}
        />
      ) : null}
    </Scroll>
  )
}
