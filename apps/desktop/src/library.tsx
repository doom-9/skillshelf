import { View, Scroll, List, Text, windowSize } from 'nsh'
import { Menu } from 'nsh/desktop'
import type { LibraryItem, Receipt } from '../../../packages/protocol/index'
import {
  t,
  item,
  inventory,
  section,
  issue,
  query,
  refs,
  rows,
  select,
  title,
  scope,
  grid,
  desc,
  expanded,
  indices,
  compareFiles,
  reveal,
  resolveSource,
  begin,
  managed,
  preview,
  checkUpdates,
  move,
  panel,
  show,
  notice,
  intro,
  dismiss,
  addProject,
  choose,
  forget,
  busy,
  scanning,
} from './state'
import { interrupted } from './domain'
import {
  c,
  row,
  wrap,
  hr,
  Icon,
  Button,
  glass,
  Tile,
  Label,
  Heading,
  Note,
  Tag,
  Empty,
  status,
  statusColor,
} from './ui'

export const narrow = () => windowSize().width < 1040
function openItem(i: LibraryItem) {
  select(i.id)
  if (narrow()) show('item')
}
function copy(i: LibraryItem, n: number) {
  const file = i.files[n]
  if (!file.fingerprint || busy()) return
  panel.set('')
  begin()
  void resolveSource('local', file.target.slice(0, -9), {
    target: file.target,
    fingerprint: file.fingerprint,
    entries: file.entries.map((e) => e.path),
  })
}
function Cell(p: { skill: () => LibraryItem }) {
  const i = p.skill,
    active = () => item()?.id === i().id
  function context() {
    if (busy() || panel()) return
    const skill = i(),
      first = skill.files[0]
    select(skill.id)
    void Menu.popup([
      { label: t('在访达中显示', 'Show in Finder'), onSelect: () => reveal(first.target) },
      {
        label: t('另存独立副本', 'Save a copy'),
        disabled: !first.fingerprint,
        onSelect: () => copy(skill, 0),
      },
      {
        label: t('对比来源', 'Compare sources'),
        disabled: skill.files.length < 2,
        onSelect: () => void compareFiles(skill, [0, 1]),
      },
    ])
  }
  return (
    <View
      role="button"
      accessibilityLabel={title(i()) + ' · ' + status(i().status)}
      accessibilityState={{ selected: active() }}
      focusable
      onContextMenu={context}
      onPress={() => openItem(i())}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') move(1)
        if (e.key === 'ArrowUp') move(-1)
        if (e.key === 'Enter' && item()) openItem(item())
      }}
      style={{
        height: grid() ? 166 : 82,
        borderWidth: 1,
        borderColor: active() ? c().edge : grid() ? c().line : 'transparent',
        backgroundColor: active() ? c().selected : c().paper,
        borderRadius: 14,
        paddingHorizontal: 13,
        paddingVertical: 10,
        justifyContent: 'center',
        gap: 10,
      }}
      hoverStyle={{ backgroundColor: active() ? c().tint : c().soft }}
      focusVisibleStyle={{ borderColor: c().accent }}
    >
      <View style={{ ...row, gap: 13 }}>
        <Tile id={i().skillID} size={grid() ? 38 : 43} />
        {grid() ? (
          <View style={{ flex: 1 }} />
        ) : (
          <View style={{ flex: 1, gap: 5 }}>
            <Label lines={1} size={15} bold>
              {title(i())}
            </Label>
            <Note lines={1}>{i().files[0].description || i().skillID}</Note>
          </View>
        )}
        <View style={{ alignItems: 'flex-end', gap: 5, maxWidth: 110 }}>
          <Tag text={status(i().status)} color={statusColor(i().status)} />
          {!grid() ? (
            <Label size={11.5} color={c().muted} lines={1}>
              {scope(i().project)}
            </Label>
          ) : null}
        </View>
      </View>
      {grid() ? (
        <View style={{ gap: 6 }}>
          <Label lines={1} bold size={15}>
            {title(i())}
          </Label>
          <Note lines={2}>{i().files[0].description || i().skillID}</Note>
          <Label lines={1} size={12} color={c().muted}>
            {scope(i().project)}
          </Label>
        </View>
      ) : null}
    </View>
  )
}

export function Actions(p: { receipt: Receipt }) {
  const r = () => p.receipt,
    op = (action: string) => preview('manage.preview', { operation: r().id, action })
  return (
    <View style={wrap}>
      {interrupted(r()) ? (
        <Button primary label={t('恢复中断操作', 'Recover')} action={() => op('recover')} />
      ) : null}
      {r().status === 'installed' ? (
        <>
          {r().kind === 'github' ? (
            <Button label={t('检查更新', 'Check updates')} action={() => checkUpdates([r()])} />
          ) : null}
          {r().tools.includes('Codex') ? (
            <Button
              icon="link"
              label={r().link ? t('解除共享', 'Unlink') : t('共享给 Claude', 'Share with Claude')}
              action={() => op(r().link ? 'unlink' : 'share')}
            />
          ) : null}
          <Button danger label={t('移除', 'Remove')} action={() => op('remove')} />
        </>
      ) : null}
      {['installed', 'removed'].includes(r().status) ? (
        <Button
          label={r().status === 'removed' ? t('还原', 'Restore') : t('撤销', 'Undo')}
          action={() => preview('undo.preview', { operation: r().id })}
        />
      ) : null}
    </View>
  )
}

export function Details(p: { skill: LibraryItem }) {
  const i = () => p.skill
  return (
    <View style={{ gap: 17 }}>
      <View style={{ ...row, gap: 13 }}>
        <Tile id={i().skillID} size={54} />
        <View style={{ flex: 1, gap: 5 }}>
          <Label size={19} bold lines={2}>
            {title(i())}
          </Label>
          <Label size={12} color={c().muted} lines={1}>
            {i().skillID}
          </Label>
        </View>
      </View>
      <View style={wrap}>
        <Tag color={statusColor(i().status)} text={status(i().status)} />
        <Tag
          color={c().muted}
          text={!i().project && section().startsWith('/') ? t('继承自全局', 'Inherited') : scope(i().project)}
        />
      </View>
      <View style={{ gap: 6 }}>
        <Text
          style={{ fontSize: 14, lineHeight: 21, color: c().ink, numberOfLines: expanded() ? undefined : 5 }}
        >
          {i().files[0].description || t('没有可用说明', 'No description')}
        </Text>
        {i().files[0].description.length > 85 || i().files[0].description.includes('\n') ? (
          <View style={row}>
            <Button
              flat
              label={expanded() ? t('收起', 'Less') : t('展开说明', 'Read more')}
              action={() => expanded.set(!expanded())}
            />
          </View>
        ) : null}
      </View>
      <View style={hr()} />
      <Heading>{t('工具可见性', 'Tool access')}</Heading>
      {i().routes.map((r) => (
        <View style={{ gap: 4 }}>
          <View style={row}>
            <Icon
              name={r.state === 'expected' ? 'check' : 'alert'}
              color={r.state === 'expected' ? c().green : c().orange}
            />
            <Label flex={1} bold>
              {r.tool}
            </Label>
            <Label size={12} color={c().muted}>
              {r.source !== undefined
                ? t('来源 ', 'Source ') + (r.source + 1)
                : r.state === 'multiple'
                  ? t('多个来源', 'Multiple')
                  : t('需确认', 'Check')}
            </Label>
          </View>
          <View style={{ paddingLeft: 25 }}>
            <Note>{t(r.reason)}</Note>
          </View>
        </View>
      ))}
      {i().status === 'shared' ? (
        <Note>
          {t(
            '这些工具读取同一份文件，修改会同步生效。',
            'These tools use the same file. Edits affect every linked tool.'
          )}
        </Note>
      ) : null}
      <View style={hr()} />
      <View style={row}>
        <Heading>{t('文件来源', 'Sources')}</Heading>
        <Tag text={String(i().files.length)} color={c().muted} />
      </View>
      {i().files.map((f, n) => (
        <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: c().paper }}>
          <View style={row}>
            <Icon name="doc" color={c().accent} />
            <Label bold flex={1} lines={1}>
              {n + 1 + '  ' + (f.name || i().skillID)}
            </Label>
            <Button
              flat
              only
              icon="folder"
              label={t('在访达中显示', 'Show in Finder')}
              action={() => reveal(f.target)}
            />
          </View>
          <Label color={c().muted} size={12} copy>
            {f.target}
          </Label>
          {f.issue ? <Label color={c().orange}>{t(f.issue)}</Label> : null}
          {f.entries.map((e) => (
            <View style={{ gap: 3 }}>
              <Note>{(e.linked ? t('链接', 'Link') : t('文件', 'File')) + ' · ' + e.tools.join(' / ')}</Note>
              {e.path !== f.target ? (
                <Label size={11} color={c().muted} copy>
                  {e.path}
                </Label>
              ) : null}
            </View>
          ))}
          <View style={wrap}>
            {f.fingerprint && f.description && f.name ? (
              <Button label={t('另存独立副本', 'Save a copy')} action={() => copy(i(), n)} />
            ) : null}
            {i().files.length > 2 ? (
              <Button
                selected={indices().includes(n)}
                label={t('选作对比', 'Compare')}
                action={() =>
                  indices.set([
                    ...indices()
                      .filter((x) => x !== n)
                      .slice(-1),
                    n,
                  ])
                }
              />
            ) : null}
          </View>
        </View>
      ))}
      {i().files.length > 1 ? (
        <Button
          primary
          disabled={!indices().every((n) => !!i().files[n]?.fingerprint)}
          icon="layers"
          label={
            t('对比来源 ', 'Compare ') +
            indices()
              .map((n) => n + 1)
              .join(' / ')
          }
          action={() => compareFiles(i(), indices())}
        />
      ) : null}
      {managed(i()) ? (
        <>
          <View style={hr()} />
          <Heading>{t('管理技能', 'Manage skill')}</Heading>
          <Actions receipt={managed(i())!} />
        </>
      ) : null}
    </View>
  )
}

function Issues() {
  return (
    <Scroll style={{ maxHeight: 158 }} contentStyle={{ gap: 8, paddingHorizontal: 20, paddingBottom: 10 }}>
      <View style={wrap}>
        {['', 'conflict', 'duplicate', 'problem'].map((s) => (
          <Button
            label={s ? status(s) : t('全部', 'All')}
            selected={issue() === s}
            action={() => issue.set(s)}
          />
        ))}
      </View>
      {inventory()
        .receipts.filter(interrupted)
        .map((r) => (
          <View style={row}>
            <Label color={c().orange} flex={1}>
              {r.skill + ' · ' + t(r.message)}
            </Label>
            <Actions receipt={r} />
          </View>
        ))}
      {inventory().notices.map((n) => (
        <View style={{ gap: 4 }}>
          <Label color={c().orange}>{t(n.message)}</Label>
          <Label copy size={12}>
            {n.path}
          </Label>
        </View>
      ))}
    </Scroll>
  )
}

export function Library() {
  return (
    <View style={{ flexDirection: 'row', flex: 1 }}>
      <View style={{ flex: 1 }}>
        {intro() && !notice() ? (
          <View
            style={{
              ...row,
              marginHorizontal: 18,
              padding: 12,
              borderRadius: 12,
              backgroundColor: c().tint,
              marginBottom: 8,
            }}
          >
            <Icon name="shelf" color={c().accent} />
            <Label flex={1} color={c().accent}>
              {t(
                '技能库只读扫描。安装前可查看文件和共享范围。',
                'Browsing is read-only. Review files and access before installing.'
              )}
            </Label>
            <Button only flat icon="close" label={t('知道了', 'Dismiss')} action={dismiss} />
          </View>
        ) : null}
        {section() === 'issues' ? <Issues /> : null}
        {section().startsWith('/') ? (
          <View style={{ ...row, paddingHorizontal: 20 }}>
            <Label color={c().muted} flex={1} lines={1}>
              {section()}
            </Label>
            <Button flat label={t('移出列表', 'Forget project')} action={() => forget(section())} />
          </View>
        ) : null}
        <View style={{ ...row, paddingHorizontal: 20, paddingTop: 3, paddingBottom: 10 }}>
          <Label flex={1} bold color={c().muted}>
            {scanning() ? t('正在扫描…', 'Scanning…') : String(rows().length) + t(' 个技能', ' skills')}
          </Label>
          <Button glass icon="sort" label={desc() ? 'Z → A' : 'A → Z'} action={() => desc.set(!desc())} />
          {/* One glass capsule for the switcher; the segments inside stay flat (no glass on glass). */}
          <View style={{ ...row, gap: 1, padding: 2, borderRadius: 18, ...glass() }}>
            <Button
              icon="list"
              selected={!grid()}
              flat
              pill
              only
              label={t('列表', 'List')}
              action={() => grid.set(false)}
            />
            <Button
              icon="grid"
              selected={grid()}
              flat
              pill
              only
              label={t('网格', 'Grid')}
              action={() => grid.set(true)}
            />
          </View>
        </View>
        {rows().length ? (
          <List
            testID="library"
            ref={(node) => (refs.list = node)}
            each={rows()}
            estimatedItemSize={grid() ? 166 : 82}
            numColumns={grid() ? 2 : 1}
            style={{ flex: 1 }}
            contentStyle={{ paddingHorizontal: 16, gap: grid() ? 10 : 3, paddingBottom: 20 }}
          >
            {(skill) => <Cell skill={skill} />}
          </List>
        ) : (
          <Empty
            icon={query() ? 'search' : 'shelf'}
            title={
              query()
                ? t('未找到相关技能', 'No matches')
                : scanning()
                  ? t('正在扫描…', 'Scanning…')
                  : section() === 'issues'
                    ? t('没有匹配的问题技能', 'No matching issues')
                    : t('这里还没有技能', 'No skills yet')
            }
            body={
              query()
                ? t('换个关键词试试。', 'Try a different term.')
                : section() === 'issues'
                  ? t('上方会单独列出目录和操作提示。', 'Directory and operation notices appear above.')
                  : t('添加已有项目，或在线寻找适合的技能。', 'Add an existing project or explore online.')
            }
          >
            {query() ? (
              <Button label={t('清除搜索', 'Clear search')} action={() => query.set('')} />
            ) : (
              <View style={row}>
                <Button label={t('添加项目', 'Add project')} action={addProject} />
                <Button primary label={t('发现技能', 'Discover')} action={() => choose('discover')} />
              </View>
            )}
          </Empty>
        )}
      </View>
      {!narrow() && item() ? (
        <View
          style={{
            width: windowSize().width > 1200 ? 350 : 310,
            marginRight: 14,
            marginBottom: 14,
            borderRadius: 19,
            backgroundColor: c().soft,
            overflow: 'hidden',
          }}
        >
          <Scroll style={{ flex: 1 }} contentStyle={{ padding: 20 }}>
            {detailFor(item())}
          </Scroll>
        </View>
      ) : null}
    </View>
  )
}
// Give the inspector a stable snapshot when recycled list rows change selection.
function detailFor(skill: LibraryItem) {
  return skill ? <Details skill={skill} /> : null
}
