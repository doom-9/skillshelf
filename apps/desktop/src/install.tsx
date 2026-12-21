import { View, signal } from 'nsh'
import {
  t,
  form,
  applyOptions,
  catalog,
  close,
  panel,
  repo,
  resolveSource,
  target,
  projects,
  pickTarget,
  preview,
  detail,
  link,
  method,
  review,
  sensitive,
  confirm,
  error,
  updateCopy,
  rename,
  drop,
  favorite,
  toggle,
  active,
} from './state'
import { Field, Button, c, row, wrap, Label, Heading, Note, Tag, Tile, hr, card, bytes } from './ui'
import { Changes } from './pages'
import type { DiscoveryDetail, Review } from '../../../packages/protocol/index'

export function Import() {
  return (
    <View style={{ gap: 18 }}>
      <View
        style={{
          ...card(),
          alignItems: 'center',
          padding: 28,
          backgroundColor: c().selected,
          borderColor: c().edge,
        }}
        onFileDrop={(e) => drop(e.uris)}
      >
        <Tile id="local" icon="folder" n={0} size={54} />
        <Label size={17} bold>
          {t('拖入技能文件夹', 'Drop a skill folder here')}
        </Label>
        <Note>
          {t(
            '选择包含 SKILL.md 的文件夹或一个技能合集。',
            'Choose a folder with SKILL.md or a collection of skills.'
          )}
        </Note>
        <Button
          id="pick-source"
          primary
          label={t('选择文件夹', 'Choose folder')}
          action={() => resolveSource('local')}
        />
      </View>
      <Heading>{t('从 GitHub 导入', 'Import from GitHub')}</Heading>
      <Field
        id="repo"
        placeholder="https://github.com/owner/repository"
        value={repo()}
        change={(s) => repo.set(s)}
        submit={() => {
          if (repo().trim()) void resolveSource('github', repo().trim())
        }}
      />
      <View style={row}>
        <Label flex={1} color={c().muted}>
          {t(
            '只读取公开仓库，不会运行其中的脚本。',
            'Only public repositories are supported. No scripts are run.'
          )}
        </Label>
        <Button
          disabled={!repo().trim()}
          label={t('读取技能', 'Read skills')}
          action={() => resolveSource('github', repo().trim())}
        />
      </View>
    </View>
  )
}

export function Listing(p: { info: DiscoveryDetail }) {
  const d = p.info,
    hit = { name: d.name, repository: d.repository, partial: false }
  const installed = active().filter(
    (r) =>
      r.kind === 'github' &&
      r.status === 'installed' &&
      r.source.toLowerCase() === d.repository.toLowerCase() &&
      (r.sourceName ?? r.skill) === d.name
  )
  return (
    <View style={{ gap: 14 }}>
      <View style={row}>
        <Tile id={d.name} size={46} />
        <Label flex={1} size={20} bold>
          {d.name}
        </Label>
        <Button
          icon="star"
          selected={favorite(hit)}
          label={favorite(hit) ? t('取消收藏', 'Unsave') : t('收藏', 'Save')}
          action={() => toggle(hit)}
        />
      </View>
      <Label copy>{d.repository + '  /  ' + d.path}</Label>
      <Label size={14} copy>
        {d.description}
      </Label>
      {installed.length ? (
        <View style={card()}>
          <Heading>{t('已安装', 'Installed')}</Heading>
          {installed.map((r) => (
            <Label copy>{r.skill + ' · ' + (r.project || t('全局', 'Global'))}</Label>
          ))}
          <Note>{t('可以选择其他项目或另取名称。更新原有技能请前往“可用更新”。')}</Note>
        </View>
      ) : null}
      <View style={wrap}>
        <Button label="GitHub ↗" action={() => link('https://github.com/' + d.repository)} />
        <Button label="skills.sh ↗" action={() => link('https://skills.sh/' + d.repository + '/' + d.name)} />
        <Tag text={d.count + t(' 个文件', ' files') + ' · ' + bytes(d.bytes)} />
      </View>
      <Note>{t('说明来自第三方仓库。请核对作者和用途，安装时不会运行技能脚本。')}</Note>
      <View style={hr()} />
      <Heading>{t('使用说明', 'Instructions')}</Heading>
      <Label copy>{d.instructions}</Label>
      {d.truncated ? <Note>{t('仅展示前 24,000 个字符。完整内容见 GitHub 仓库。')}</Note> : null}
    </View>
  )
}

export function Select() {
  const f = form,
    choices = () => catalog()?.choices ?? []
  return (
    <View style={{ gap: 14 }}>
      <Heading>{t('选择技能', 'Choose a skill')}</Heading>
      <Note>{detail()?.repository || catalog()?.location}</Note>
      {choices().map((choice) => (
        <View
          role="button"
          focusable={!choice.ambiguous}
          disabled={choice.ambiguous}
          onPress={() => applyOptions({ name: choice.name })}
          style={{ ...card(), gap: 5, backgroundColor: f().name === choice.name ? c().tint : c().paper }}
        >
          <Label bold>
            {choice.name +
              (choice.ambiguous ? t(' · 同名，请直接选择子目录', ' · Pick the specific folder') : '')}
          </Label>
          <Note>{choice.description}</Note>
          <Note>{choice.path}</Note>
        </View>
      ))}
      {detail() ? <Label bold>{detail()!.name}</Label> : null}
      <Field
        id="rename"
        placeholder={
          f().copyOf
            ? t('为独立副本取新名称', 'New name required')
            : t('自定义安装名称（可选）', 'Custom name (optional)')
        }
        value={f().rename ?? ''}
        change={(rename) => applyOptions({ rename })}
      />
      <Heading>{t('安装范围', 'Where to install')}</Heading>
      <View style={wrap}>
        <Button
          id="global"
          selected={f().scope === 'global'}
          label={t('全局 · 所有项目', 'Global · All projects')}
          action={() => target('global')}
        />
        <Button
          icon="folder"
          selected={f().scope === 'project'}
          label={t('选择其他项目', 'Choose project')}
          action={pickTarget}
        />
      </View>
      {projects().map((path) => (
        <View
          role="button"
          focusable
          style={{
            padding: 10,
            borderRadius: 10,
            backgroundColor: path === f().project ? c().tint : c().soft,
          }}
          onPress={() => target(path)}
        >
          <Label color={path === f().project ? c().accent : c().ink}>{path}</Label>
        </View>
      ))}
      {f().project ? <Label copy>{t('仅此项目 · ', 'Project only · ') + f().project}</Label> : null}
      <Heading>{t('哪些工具可以使用？', 'Which tools can use this skill?')}</Heading>
      <View style={wrap}>
        <Button
          selected={f().pair}
          icon={f().pair ? 'check' : undefined}
          label="OpenCode + Codex"
          action={() => applyOptions({ pair: !f().pair })}
        />
        <Button
          selected={f().claude}
          icon={f().claude ? 'check' : undefined}
          label="Claude Code"
          action={() => applyOptions({ claude: !f().claude })}
        />
      </View>
      <Note>{t('OpenCode 和 Codex 共用 .agents/skills。', 'OpenCode and Codex share .agents/skills.')}</Note>
      {f().claude ? (
        <Note>
          {f().pair
            ? t(
                'Claude Code 通过 .claude/skills 链接到同一份技能，修改会同步。',
                'Claude Code links to the same skill from .claude/skills. Edits are shared.'
              )
            : t('OpenCode 也可能读取这份 Claude Code 技能。')}
        </Note>
      ) : null}
    </View>
  )
}
function explanation(r: Review) {
  switch (r.maintenance) {
    case 'remove':
      return t(
        '移除目标技能和对应入口，保留原始导入目录。',
        'Remove the skill and its installed entries. The import source stays intact.'
      )
    case 'restore':
      return t('从备份恢复技能和之前的入口。', 'Restore files and entries from the backup.')
    case 'share':
      return t(
        '为 Claude Code 创建链接，三个工具使用同一份文件。',
        'Link Claude Code to the file shared with OpenCode and Codex.'
      )
    case 'unlink':
      return t(
        '只解除 Claude Code 的链接，保留 OpenCode 和 Codex 的原文件。',
        'Remove the Claude Code link. Keep the original for OpenCode and Codex.'
      )
    case 'recover':
      return t(
        '依据最近的检查点，恢复中断前的状态。',
        'Restore the state before interruption using the last checkpoint.'
      )
  }
  if (method() === 'undo.apply')
    return r.replacing
      ? t(
          '将从备份恢复上一版，替换当前安装。',
          'Restore the previous version from backup, replacing the current installation.'
        )
      : t(
          '将移除本次安装和对应入口，原始导入目录保持不变。',
          'Remove this installation and its entries. The original source stays intact.'
        )
  return r.replacing
    ? t('将备份现有安装，再写入新版。', 'The existing version will be backed up before replacement.')
    : t(
        '将复制技能到以下位置，原始目录保持不变。',
        'Copy the skill to this location, leaving the source untouched.'
      )
}
export function ReviewPanel(p: { plan: Review }) {
  const r = p.plan,
    files = signal(false),
    compare = signal(false),
    undo = method() === 'undo.apply'
  return (
    <View style={{ gap: 14 }}>
      <View style={row}>
        <Tile id={r.skill} size={46} />
        <Label bold size={19} flex={1}>
          {r.skill}
        </Label>
        <Tag text={r.count + t(' 个文件', ' files') + ' · ' + bytes(r.bytes)} />
      </View>
      <View style={{ ...card(), backgroundColor: c().soft }}>
        <Heading>{explanation(r)}</Heading>
        <Label copy>
          {r.project
            ? t('仅此项目 · ', 'Project only · ') + r.project
            : t('全局 · 所有项目', 'Global · All projects')}
        </Label>
        <View style={wrap}>
          {r.tools.map((tool) => (
            <Tag
              text={tool}
              color={tool === 'Claude Code' && r.maintenance === 'unlink' ? c().orange : c().accent}
            />
          ))}
        </View>
        {r.tools.includes('Codex') ? (
          <Note>{t('OpenCode 和 Codex 共用同一个目录。', 'OpenCode and Codex use the same directory.')}</Note>
        ) : null}
        {r.link &&
        r.maintenance !== 'unlink' &&
        r.maintenance !== 'remove' &&
        (!undo || r.replacing || r.maintenance) ? (
          <Note>
            {t(
              'Claude Code 通过链接共享文件，后续修改会同步。',
              'Claude Code shares the files through a link. Changes affect every linked tool.'
            )}
          </Note>
        ) : null}
      </View>
      {[
        [t('来源', 'Source'), r.source],
        [t('目标目录', 'Destination'), r.folder],
        [t('共享链接', 'Shared link'), r.link],
        [t('锁文件', 'Lock file'), r.lock],
      ].map(([key, value]) =>
        value ? (
          <View style={{ gap: 3 }}>
            <Label bold>{key}</Label>
            <Label copy color={c().muted}>
              {value}
            </Label>
          </View>
        ) : null
      )}
      {r.warnings.map((w) => (
        <Label color={c().orange}>{t(w)}</Label>
      ))}
      {r.progress?.map((s) => (
        <Note>{t(s)}</Note>
      ))}
      <Changes changes={r.changes} />
      <View style={wrap}>
        <Button
          label={files() ? t('收起清单', 'Hide files') : t('查看文件清单', 'Show files')}
          action={() => files.set(!files())}
        />
        {r.comparison ? (
          <Button label={t('对比本地和新版', 'Compare versions')} action={() => compare.set(!compare())} />
        ) : null}
      </View>
      {files() ? <Label copy>{r.files.join('\n')}</Label> : null}
      {compare() && r.comparison ? (
        <View style={{ flexDirection: 'row', gap: 14 }}>
          {[r.comparison.local, r.comparison.remote].map((s, i) => (
            <View style={{ flex: 1, gap: 8 }}>
              <Heading>{i ? t('新版', 'New') : t('本地', 'Local')}</Heading>
              <Label copy>{s}</Label>
            </View>
          ))}
        </View>
      ) : null}
      {r.sensitive?.length ? (
        <View style={{ ...card(), backgroundColor: c().orange + '12' }}>
          <Label bold color={c().orange}>
            {t(
              '以下文件可能包含凭据，请核对后单独确认。',
              'These files may contain secrets. Review and confirm separately.'
            )}
          </Label>
          <Label copy>{r.sensitive.join('\n')}</Label>
          <Button
            id="sensitive"
            selected={sensitive()}
            icon={sensitive() ? 'check' : undefined}
            label={t('我已检查，仍要复制这些文件', 'I reviewed these files and want them copied')}
            action={() => sensitive.set(!sensitive())}
          />
        </View>
      ) : null}
      <Note>
        {undo || r.maintenance === 'recover'
          ? t(
              '恢复前会重新核对文件。存在未预览的变化时会停止。',
              'Files are checked again before restoring. Unreviewed changes stop the operation.'
            )
          : t(
              '完成后可在“操作记录”中撤销。若文件已被修改，撤销会停止并保留改动。',
              'Undo in History. If the files have changed, undo stops to preserve your edits.'
            )}
      </Note>
    </View>
  )
}
export function CopyUpdate() {
  return <Field value={rename()} change={(v) => rename.set(v)} placeholder={t('新名称', 'New name')} />
}
function confirmLabel() {
  if (method() === 'undo.apply') return t('确认撤销', 'Confirm undo')
  switch (review()?.maintenance) {
    case 'remove':
      return t('确认移除', 'Confirm removal')
    case 'recover':
      return t('确认恢复', 'Confirm recovery')
    case 'share':
      return t('确认共享', 'Confirm sharing')
    case 'unlink':
      return t('确认解除', 'Confirm unlink')
  }
  return review()?.replacing ? t('确认替换', 'Confirm replacement') : t('确认安装', 'Confirm install')
}
export function InstallFooter() {
  const ready = () =>
    !!(
      form().name &&
      form().scope &&
      (form().pair || form().claude) &&
      (!form().copyOf || (form().rename?.trim() && form().rename?.trim() !== form().name))
    )
  function back() {
    error.set('')
    sensitive.set(false)
    if (panel() === 'review') {
      review.set(null)
      panel.set('select')
    } else panel.set('detail')
  }
  return (
    <View style={{ ...row, justifyContent: 'flex-end' }}>
      {(panel() === 'review' && (catalog() || detail()) && method() === 'install.apply') ||
      (panel() === 'select' && detail()) ? (
        <Button glass label={t('上一步', 'Back')} action={back} />
      ) : null}
      <Button glass label={t('取消', 'Cancel')} action={close} />
      {panel() === 'detail' && detail() ? (
        <Button glass primary label={t('选择安装范围', 'Choose destination')} action={() => panel.set('select')} />
      ) : null}
      {panel() === 'select' ? (
        <Button
          glass
          primary
          id="preview"
          disabled={!ready()}
          label={t('预览安装', 'Review install')}
          action={() => preview('install.preview', { ...form(), rename: form().rename?.trim() || undefined })}
        />
      ) : null}
      {panel() === 'updateCopy' ? (
        <Button
          glass
          primary
          disabled={!rename().trim()}
          label={t('预览副本', 'Review copy')}
          action={() =>
            preview('update.preview', {
              operation: updateCopy()!.operation,
              digest: updateCopy()!.digest,
              rename: rename().trim(),
            })
          }
        />
      ) : null}
      {panel() === 'review' ? (
        <Button
          glass
          primary
          id="confirm"
          danger={['remove', 'unlink'].includes(review()?.maintenance || '') || review()?.replacing}
          disabled={!review() || (!!review()?.sensitive?.length && !sensitive())}
          label={confirmLabel()}
          action={confirm}
        />
      ) : null}
    </View>
  )
}
