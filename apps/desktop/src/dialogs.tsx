import { View, Scroll, windowSize } from 'nsh'
import { Dialog } from 'nsh/base'
import {
  t,
  panel,
  close,
  busy,
  error,
  item,
  indices,
  compare,
  demo,
  lab,
  report,
  storage,
  setSaved,
  detail,
  review,
  reveal,
} from './state'
import { c, row, wrap, bytes, date, card, Label, Heading, Note, Button, Tag } from './ui'
import { Details } from './library'
import { Import, Select, Listing, InstallFooter, ReviewPanel, CopyUpdate } from './install'

const titles = () =>
  (
    ({
      source: t('安装技能', 'Install skill'),
      detail: t('技能详情', 'Skill details'),
      select: t('安装选项', 'Install options'),
      review: t('确认文件变更', 'Review changes'),
      updateCopy: t('另存新版', 'Save a new copy'),
      item: t('技能详情', 'Skill details'),
      compare: t('对比来源', 'Compare sources'),
      demo: t('安装演示', 'Demo'),
      storage: t('管理备份', 'Manage backups'),
      cleanup: t('清理过期备份', 'Clean obsolete backups'),
      clear: t('清空最近浏览', 'Clear recent visits'),
      keys: t('快捷键', 'Keyboard shortcuts'),
    }) as Record<string, string>
  )[panel()]
function Compare() {
  const data = compare()!
  return (
    <View style={{ gap: 14 }}>
      <Heading>
        {data.identical
          ? t('两份文件完全相同', 'Files are identical')
          : data.firstDifference
            ? t(`第 ${data.firstDifference} 行开始不同`, `First difference on line ${data.firstDifference}`)
            : t('文件字节不同', 'File bytes differ')}
      </Heading>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {data.sides.map((side, n) => {
          const lines = side.text.split('\n'),
            at = (data.firstDifference ?? 0) - side.line
          return (
            <View style={{ ...card(), flex: 1, gap: 9 }}>
              <Label bold>{t('来源 ', 'Source ') + (indices()[n] + 1)}</Label>
              <Label size={12} color={c().muted} copy>
                {data.paths[n]}
              </Label>
              {side.truncated ? (
                <Note>{t('仅显示差异附近的片段。', 'Excerpt near the difference.')}</Note>
              ) : null}
              <View selectable style={{ gap: 3 }}>
                {at >= 0 ? (
                  <>
                    <Label>{lines.slice(0, at).join('\n')}</Label>
                    <View style={{ backgroundColor: c().orange + '22', padding: 5, borderRadius: 5 }}>
                      <Label bold>{lines[at] || ' '}</Label>
                    </View>
                  </>
                ) : null}
                <Label>{lines.slice(Math.max(0, at + 1)).join('\n')}</Label>
              </View>
            </View>
          )
        })}
      </View>
    </View>
  )
}
function Demo() {
  const snap = () => demo()!
  return (
    <View style={{ gap: 15 }}>
      <Heading>
        {t('在临时项目里体验安装和撤销', 'Try installing and undoing in a temporary project')}
      </Heading>
      <Note>
        {t('演示不会改动你的技能库和项目。', 'The demo leaves your skills and projects untouched.')}
      </Note>
      <Label copy>{snap().project}</Label>
      <Label>{t(snap().message)}</Label>
      {snap().paths.map((p) => (
        <View style={card()}>
          <Label bold>{p.name + (p.linked ? t(' · 共享链接', ' · Link') : '')}</Label>
          <Label copy>{p.file}</Label>
        </View>
      ))}
      {snap().phase === 'ready' ? (
        <Button
          primary
          id="demo-next"
          label={snap().preview ? t('确认演示安装', 'Install sample') : t('预览演示安装', 'Review sample')}
          action={() => lab(snap().preview ? 'install.apply' : 'install.preview')}
        />
      ) : snap().phase === 'conflict' ? (
        <Button label={t('重新检查', 'Check again')} action={() => lab()} />
      ) : (
        <Button
          primary
          id="demo-undo"
          label={t('撤销演示安装', 'Undo sample install')}
          action={() => lab('operations.undo')}
        />
      )}
    </View>
  )
}
function Storage() {
  const data = report()!,
    clean = panel() === 'cleanup',
    old = data.backups.filter((b) => b.state === 'obsolete')
  return (
    <View style={{ gap: 14 }}>
      <Heading>
        {clean
          ? t('这些过期备份将永久删除。', 'These obsolete backups will be permanently deleted.')
          : t('数据库占用 ', 'Database size ') + bytes(data.databaseBytes)}
      </Heading>
      <Note>
        {t(
          '保留仍可撤销、已改变和无法验证的备份。',
          'Backups needed for undo, changed copies and unverified files are protected.'
        )}
      </Note>
      <Label copy>{data.folder}</Label>
      <View style={wrap}>
        <Button
          label={t('在访达中显示', 'Show in Finder')}
          icon="folder"
          action={() => reveal(data.folder)}
        />
        <Tag text={t('可清理 ', 'Reclaimable ') + bytes(old.reduce((n, b) => n + b.bytes, 0))} />
      </View>
      {(clean ? old : data.backups).map((b) => (
        <View style={{ ...card(), ...row }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Label bold>{b.skill}</Label>
            <Note>{date(b.created) + ' · ' + bytes(b.bytes)}</Note>
          </View>
          <Tag
            text={
              b.state === 'obsolete'
                ? t('已过期', 'Obsolete')
                : b.state === 'protected'
                  ? t('受保护', 'Protected')
                  : t('未验证', 'Unverified')
            }
            color={b.state === 'obsolete' ? c().orange : c().green}
          />
        </View>
      ))}
      {!data.backups.length ? <Note>{t('暂无备份', 'No backups')}</Note> : null}
      {!clean ? (
        <Button
          disabled={!data.ticket || !old.length}
          label={t('预览清理', 'Review cleanup')}
          action={() => panel.set('cleanup')}
        />
      ) : null}
    </View>
  )
}
function Shortcuts() {
  return (
    <View style={{ gap: 14 }}>
      {[
        ['⌘ F', t('聚焦搜索', 'Focus search')],
        ['⌘ R', t('刷新', 'Refresh')],
        ['⌘ N', t('安装技能', 'Install skill')],
        ['⌘ O', t('添加项目', 'Add project')],
        ['⌘ 1 – 5', t('技能库、发现、问题、记录、更新', 'Library, Discover, Issues, History, Updates')],
        ['⌘ ↑ / ↓', t('切换技能', 'Change selection')],
        ['⌘ ↵', t('查看详情', 'Details')],
        ['⌘ \\', t('切换侧栏', 'Toggle sidebar')],
        ['⌘ ,', t('设置', 'Settings')],
        ['⌘ /', t('快捷键', 'Shortcuts')],
        ['Esc', t('关闭面板或清空搜索', 'Dismiss or clear search')],
      ].map(([key, name]) => (
        <View style={row}>
          <Label flex={1}>{name}</Label>
          <Tag text={key} />
        </View>
      ))}
    </View>
  )
}
function body(id: string) {
  switch (id) {
    case 'keys':
      return <Shortcuts />
    case 'demo':
      return <Demo />
    case 'clear':
      return (
        <Label>
          {t(
            '最近浏览将从这台 Mac 上移除，收藏仍会保留。',
            'Remove visits from this Mac and keep your favorites.'
          )}
        </Label>
      )
    case 'storage':
    case 'cleanup':
      return <Storage />
    case 'compare':
      return <Compare />
    case 'item':
      return item() ? <Details skill={item()} /> : null
    case 'source':
      return <Import />
    case 'select':
      return <Select />
    case 'detail':
      return detail() ? <Listing info={detail()!} /> : null
    case 'review':
      return review() ? <ReviewPanel plan={review()!} /> : null
    case 'updateCopy':
      return <CopyUpdate />
    default:
      return null
  }
}
function Content(p: { id: string }) {
  const id = p.id
  return (
    <Scroll style={{ flex: 1 }} contentStyle={{ paddingHorizontal: 24, paddingVertical: 18 }}>
      {body(id)}
    </Scroll>
  )
}
export function Panels() {
  const minimal = () => ['clear', 'updateCopy'].includes(panel()),
    wide = () => panel() === 'compare' || !!review()?.comparison
  return (
    <Dialog
      class="m-auto"
      open={!!panel()}
      closeOnEscape={false}
      closeOnBackdropPress={false}
      onCancel={close}
      accessibilityLabel={titles()}
      role={['cleanup', 'review', 'clear'].includes(panel()) ? 'alertdialog' : 'dialog'}
      animation="none"
      backdropStyle={{ backgroundColor: '#0b142e58' }}
      style={{
        backgroundColor: c().paper,
        width: Math.min(windowSize().width - 70, wide() ? 960 : 636),
        height: Math.min(windowSize().height - 74, minimal() ? 230 : panel() === 'source' ? 480 : 680),
        borderRadius: 20,
        boxShadow: '0 18px 60px #00000036',
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          ...row,
          height: 62,
          paddingHorizontal: 22,
          borderBottomColor: c().line,
          borderBottomWidth: 1,
        }}
      >
        <Label flex={1} size={19} bold>
          {titles()}
        </Label>
        <Button id="close" flat only icon="close" label={t('关闭', 'Close')} action={close} />
      </View>
      {renderPanel(panel())}
      {busy() || error() ? (
        <View style={{ paddingHorizontal: 24, paddingVertical: 12 }}>
          <Label color={error() ? c().red : c().accent} lines={5}>
            {busy() || t(error())}
          </Label>
        </View>
      ) : null}
      <View
        style={{
          ...row,
          justifyContent: 'flex-end',
          paddingHorizontal: 22,
          height: 62,
          borderTopWidth: 1,
          borderTopColor: c().line,
        }}
      >
        {['source', 'select', 'detail', 'review', 'updateCopy'].includes(panel()) ? (
          <InstallFooter />
        ) : (
          <>
            <Button
              glass
              label={minimal() || panel() === 'cleanup' ? t('取消', 'Cancel') : t('完成', 'Done')}
              action={close}
            />
            {panel() === 'clear' ? (
              <Button
                glass
                danger
                primary
                label={t('确认清空', 'Clear visits')}
                action={() => {
                  setSaved({ recent: [] })
                  close()
                }}
              />
            ) : null}
            {panel() === 'cleanup' ? (
              <Button
                glass
                danger
                primary
                label={t('永久清理', 'Delete permanently')}
                action={() => storage(true)}
              />
            ) : null}
          </>
        )}
      </View>
    </Dialog>
  )
}
function renderPanel(id: string) {
  return id ? <Content id={id} /> : null
}
