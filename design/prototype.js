// This demo keeps every change in memory. No disk, network, or account access.
const $ = (id) => document.getElementById(id)
const actions = { all: '我的技能', updates: '可用更新', issues: '需要关注', history: '操作记录' }
const projects = { panda: 'Panda', tiktok: 'TikTok 运营' }
const scopes = { global: '全局', ...projects }
const labels = { ...actions, ...tools, ...projects }
const statuses = { ok: '正常', update: '可更新', issue: '同名冲突' }
const groups = { all: ['open', 'codex', 'claude'], pair: ['open', 'codex'], solo: ['claude'] }
const examples = [
  [
    'agent-browser',
    '浏览器助手',
    'compass',
    'global',
    'all',
    'ok',
    'vercel-labs/agent-browser',
    '帮 AI 打开网页、填写表单，完成浏览器中的重复操作。',
  ],
  [
    'web-design-guidelines',
    '网页设计规范',
    'layers',
    'global',
    'all',
    'update',
    'vercel-labs/agent-skills',
    '检查页面布局、色彩和键盘操作，给出改善用户体验的建议。',
  ],
  [
    'code-review',
    '代码审查',
    'code',
    'panda',
    'pair',
    'ok',
    '本地文件夹',
    '逐项检查 Panda 的代码变更，标注风险和遗漏的测试。',
  ],
  [
    'tiktok-operations',
    'TikTok 运营助手',
    'bag',
    'tiktok',
    'solo',
    'ok',
    '本地文件夹',
    '跟进新品上架、达人合作与每日运营计划。',
  ],
  [
    'data-analyst',
    '数据分析',
    'graph',
    'global',
    'all',
    'update',
    'demo/data-analyst',
    '整理表格、计算转化率，找出销售数据中的异常变化。',
  ],
  [
    'copywriting',
    '文案创作',
    'pen',
    'tiktok',
    'pair',
    'ok',
    '本地文件夹',
    '为商品生成适合不同市场的标题、卖点和短视频文案。',
  ],
  [
    'git-workflow',
    'Git 工作流',
    'git',
    'panda',
    'solo',
    'ok',
    '本地文件夹',
    '整理项目变更，生成提交说明和发布清单。',
  ],
  [
    'ego-browser',
    'Ego 浏览器',
    'globe',
    'global',
    'all',
    'issue',
    '2 个来源',
    '两个同名技能的内容不同。请先确认每个工具读取的是哪一份。',
  ],
].map(([id, name, art, scope, group, status, source, desc]) => ({
  id,
  name,
  art,
  scope,
  group,
  status,
  source,
  desc,
}))
const sources = [
  {
    id: 'product-research',
    name: '选品助手',
    art: 'bag',
    source: '本地文件夹',
    desc: '估算采购成本、运费和毛利，比较不同市场的选品机会。',
  },
  {
    id: 'composition-patterns',
    name: '组件设计指南',
    art: 'layers',
    source: 'vercel-labs/agent-skills',
    desc: '梳理组件的组合方式，让界面更便于复用和维护。',
  },
  { ...examples[1] },
]
let skills = [...examples]
let page = 'all',
  selected = skills[0].id,
  view = 'list',
  sorted = false
let historyItems = [],
  draft,
  lastFocused,
  toastTimer
const current = () => skills.find((item) => item.id === selected)
const match = (s, key) => {
  if (key in tools) return groups[s.group].includes(key)
  if (key in projects) return s.scope === key || s.scope === 'global'
  return (
    key === 'all' ||
    (key === 'updates' && s.status === 'update') ||
    (key === 'issues' && s.status === 'issue')
  )
}
const byPage = (key) => skills.filter((s) => match(s, key))
const initials = (s) =>
  `<span class="identity">${tile(s.art, 42)}<span><strong>${s.name}</strong><small>${
    s.id
  }</small></span></span>`
const stateLabel = (s) => `<span class="condition ${s.status}">${statuses[s.status]}</span>`
const toolRow = (s) =>
  `<span class="agentRow">${groups[s.group].map((key) => agent(key, 23)).join('')}</span>`
const field = (name, value) => `<div class="field"><span>${name}</span><strong>${value}</strong></div>`
const button = (title, action, style = 'secondary', extra = '') =>
  `<button class="${style}" data-action="${action}" ${extra}>${title}</button>`
const closeButton = () => button(icon('close', 16), 'close', 'circle', 'aria-label="关闭"')

function navigation() {
  const item = (key, mark) => {
    const n = byPage(key).length
    const badge = ['updates', 'issues'].includes(key) && n ? `<span class="badge ${key}">${n}</span>` : ''
    return `<button class="navItem" data-page="${key}" ${
      page === key ? 'aria-current="page"' : ''
    }>${mark}${labels[key]}${badge}</button>`
  }
  $(
    'side'
  ).innerHTML = `<div class="windowLine"><div class="lights" aria-hidden="true"><i></i><i></i><i></i></div>${button(
    icon('side', 20),
    'toggle',
    'bare',
    'aria-label="收起侧边栏"'
  )}</div>
    <div class="brand">${tile('logo', 35)}SkillShelf</div>
    <nav>${Object.keys(actions)
      .map((key, i) => item(key, icon(['shelf', 'update', 'warn', 'history'][i], 19)))
      .join('')}
    <h3>AI 工具</h3>${Object.keys(tools)
      .map((key) => item(key, agent(key, 20)))
      .join('')}
    <h3>工作空间</h3>${Object.keys(projects)
      .map((key) => item(key, icon('folder', 19)))
      .join('')}</nav>
    <div class="sideFoot"><button data-action="settings">${icon('gear', 19)}设置</button>${button(
    '演示数据',
    'about',
    'demo'
  )}</div>`
}

function connection(s, info = '') {
  const list = groups[s.group]
  const note = {
    pair: 'OpenCode 和 Codex 共用一个目录。',
    solo: '已添加 Claude Code 入口。OpenCode 也可能读取此目录，实际范围待确认。',
    all: '三个工具读取同一份技能文件。',
  }[s.group]
  const title = info === 'previewInfo' ? '查看安装位置' : '查看位置'
  return `<div class="relation"><div class="relHead"><b>共享关系</b>${
    info ? button(icon('info', 16), info, '', `title="${title}" aria-label="${title}"`) : ''
  }</div>
    <div class="network">${folderArt()}
      <svg viewBox="0 0 300 38" preserveAspectRatio="none" aria-hidden="true" class="lines">
        ${
          list.length === 1
            ? '<path d="M150 0V38"/>'
            : `<path d="M150 0V7Q150 18 138 18H${
                list.length === 3 ? 62 : 87
              }q-12 0-12 12v8M150 0V7Q150 18 162 18H${list.length === 3 ? 238 : 213}q12 0 12 12v8${
                list.length === 3 ? 'M150 0V38' : ''
              }"/>`
        }
      </svg>
      <div class="nodes">${list.map((k) => `<span>${agent(k, 37)}${tools[k]}</span>`).join('')}</div>
    </div><small>${note}</small></div>`
}

function inspector(s) {
  const issue = s.status === 'issue'
  const action = issue ? 'compare' : s.status === 'update' ? 'update' : 'manage'
  const title = { compare: '比较来源', update: '查看更新', manage: '管理共享' }[action]
  return `<div class="detailBar"><span>技能详情</span>${button(
    icon('more', 17),
    'more',
    'circle',
    'aria-label="更多操作"'
  )}</div>
    <div class="hero">${tile(s.art, 76)}<h2>${s.name}</h2><small>${s.id}</small><p>${s.desc}</p></div>
    ${
      issue
        ? `<div class="problem"><b>${icon(
            'warn'
          )} 同名冲突 · 只读</b><p>OpenCode 优先读取专属目录，Codex 和 Claude Code 共享另一份。已暂停覆盖操作。</p></div>`
        : connection(s, 'location')
    }
    <div class="meta">${field('使用范围', scopes[s.scope])}${field(
    '来源',
    `${s.source.includes('/') ? icon('github', 14) : ''}${s.source}`
  )}${field('状态', stateLabel(s))}</div>
    <div class="detailActions">${button(
      icon(issue ? 'warn' : action === 'update' ? 'update' : 'link', 17) + title,
      action,
      'tinted'
    )}</div>`
}

function records() {
  $('labels').innerHTML = '<div class="hint">本次演示中的更改会记录在这里。刷新页面可重置演示。</div>'
  $('items').className = ''
  $('items').innerHTML = historyItems.length
    ? historyItems
        .map((r, i) => {
          const skill = r.after || r.before
          return `<article class="record">${tile(skill.art, 42)}<div><strong>${r.title} · ${
            skill.name
          }</strong><small>${r.time} · ${scopes[skill.scope]} · ${
            r.done ? '已撤销' : '已完成'
          }</small></div><div class="spacer"></div>
      ${
        r.done
          ? icon('check')
          : canUndo(r)
          ? button('撤销', 'undo', 'secondary', `data-index="${i}"`)
          : '<small>请先撤销后续更改</small>'
      }</article>`
        })
        .join('')
    : empty('这里还没有操作记录', '添加技能后，你可以在这里撤销安装。', 'history')
  $('status').innerHTML = `<span>共 ${historyItems.length} 条记录</span>`
}

function empty(title, note, mark) {
  return `<div class="empty">${icon(mark, 36)}<strong>${title}</strong><p>${note}</p>${
    $('query').value ? button('清除搜索', 'clear') : ''
  }</div>`
}

function render() {
  const q = $('query').value.trim().toLowerCase()
  const items = byPage(page).filter((s) => `${s.name} ${s.id} ${s.source}`.toLowerCase().includes(q))
  if (sorted) items.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  if (!items.some((s) => s.id === selected)) selected = items[0]?.id
  const log = page === 'history'
  navigation()
  $('heading').textContent = labels[page]
  $('workspace').classList.toggle('withoutDetail', !items.length || log)
  document.querySelector('.search').hidden = log
  $('views').hidden = log
  $('views').innerHTML = [
    ['list', '列表'],
    ['shelf', '网格'],
  ]
    .map(([id, title]) =>
      button(icon(id, 17), id, '', `title="${title}" aria-label="${title}" aria-pressed="${view === id}"`)
    )
    .join('')
  $('detail').innerHTML = ''
  if (log) return records()
  const projectHint = page in projects ? '<div class="hint">包括这个项目专用的技能和全局技能。</div>' : ''
  const sort = button(`技能名称${icon('sort', 14)}`, 'sort', sorted ? 'sorted' : '', 'title="切换名称排序"')
  $('labels').innerHTML =
    projectHint +
    (view === 'list' && items.length
      ? `<div class="columns">${sort}<span>使用范围</span><span>AI 工具</span><span>状态</span></div>`
      : '')
  $('items').className = view === 'shelf' && items.length ? 'grid' : ''
  $('items').innerHTML =
    items
      .map(
        (s) =>
          `<button class="skill ${view === 'shelf' ? 'card' : 'columns'}" data-skill="${
            s.id
          }" aria-pressed="${s.id === selected}">${initials(s)}<span class="scope">${
            scopes[s.scope]
          }</span>${toolRow(s)}${stateLabel(s)}</button>`
      )
      .join('') ||
    (q
      ? empty('没有找到相关技能', '试试其他名称或英文 ID。', 'search')
      : empty(
          page === 'updates' ? '技能均为最新' : page === 'issues' ? '没有待处理的问题' : '这里还没有技能',
          '可以选择其他范围继续查看。',
          'check'
        ))
  $('status').innerHTML = `<span>共 ${items.length} 项技能</span>${button(
    icon('refresh', 14) + (page === 'updates' ? '检查更新' : '重新扫描'),
    'scan',
    'bare'
  )}`
  if (selected) $('detail').innerHTML = inspector(current())
}

function go(key) {
  page = key
  $('query').value = ''
  $('items').scrollTop = 0
  $('app').classList.remove('showSide')
  render()
}

function show(title, content, footer = '', subtitle = '') {
  const dialog = $('sheet')
  if (!dialog.open) lastFocused = document.activeElement
  dialog.innerHTML = `<div class="sheetHead"><h2 id="sheetTitle">${title}</h2>${closeButton()}</div>${
    subtitle ? `<p class="sub">${subtitle}</p>` : ''
  }${content}${footer ? `<div class="sheetFoot">${footer}</div>` : ''}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('button').focus({ preventScroll: true })
}

function notify(text, undo = false) {
  clearTimeout(toastTimer)
  $('toast').innerHTML = `${icon('check', 17)}<span>${text}</span>${
    undo ? button('撤销', 'undo', 'bare', 'data-index="0"') : ''
  }`
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 5500)
}

function addForm() {
  const choice = sources[draft.source]
  const used = skills.some((s) => s.id === choice.id)
  const segment = (i, title) =>
    button(
      title,
      'source',
      '',
      `data-index="${i}" aria-pressed="${i === 0 ? draft.source === 0 : draft.source > 0}"`
    )
  const sample = (s, i) =>
    `<label class="choice"><input type="radio" name="sample" value="${i}" ${
      i === draft.source ? 'checked' : ''
    }>${initials(s)}</label>`
  const flag = (key, label, hint) =>
    `<label class="choice"><input type="checkbox" name="${key}" ${
      draft[key] ? 'checked' : ''
    }><span><b>${label}</b><small>${hint}</small></span></label>`
  show(
    '添加技能',
    `<div class="segmented mode">${segment(0, '本地文件夹')}${segment(1, 'GitHub 仓库')}</div>
    ${
      draft.source === 0
        ? `<div class="sample">${initials(choice)}<small>本地示例</small></div>`
        : `<div class="note">${icon('github', 16)} vercel-labs/agent-skills · 示例仓库</div>${sample(
            sources[1],
            1
          )}${sample(sources[2], 2)}`
    }
    ${
      used
        ? '<div class="problem">已有同名技能。为保护原文件，请先查看现有技能。</div>'
        : `<label class="field scopePicker">使用范围<select id="scope"><option value="">选择项目或全局</option>${Object.entries(
            scopes
          )
            .map(
              ([id, n]) =>
                `<option value="${id}" ${draft.scope === id ? 'selected' : ''}>${
                  id === 'global' ? '全局 · 所有项目' : n
                }</option>`
            )
            .join('')}</select></label>
    <h4>可使用的 AI 工具</h4>
    ${flag('pair', 'OpenCode 和 Codex', '共用一个目录，两个工具都会读取。')}
    ${flag(
      'solo',
      'Claude Code',
      draft.pair ? '添加一个链接，读取同一份技能。' : '安装到 Claude Code 目录。OpenCode 也可能读取。'
    )}`
    }`,
    button('取消', 'close') +
      (used
        ? button('查看已有技能', 'existing', 'primary')
        : button(
            '预览安装',
            'preview',
            'primary',
            !draft.scope || !(draft.pair || draft.solo) ? 'disabled' : ''
          )),
    '当前使用示例文件，不会读取你的电脑或访问网络。'
  )
}

function preview() {
  const group = draft.pair ? (draft.solo ? 'all' : 'pair') : 'solo'
  const s = { ...sources[draft.source], group, status: 'ok', scope: draft.scope }
  draft.skill = s
  const count = group === 'all' ? '1 份技能文件和 1 个共享链接' : '1 份技能文件'
  show(
    '确认安装',
    `<div class="sample">${initials(s)}</div>${field(
      '使用范围',
      s.scope === 'global' ? '所有项目' : scopes[s.scope]
    )}${field('可用工具', groups[group].map((k) => tools[k]).join('、'))}
    ${connection(s, 'previewInfo')}<div class="note">将新增 ${count}。${
      draft.source === 0 ? '原始文件夹保持不变，' : '不会修改远程仓库，'
    }安装后可在操作记录中撤销。</div>`,
    button('上一步', 'back') + button('确认安装', 'install', 'primary')
  )
}

function manage(s) {
  const linked = s.group === 'all'
  const pair = s.group === 'pair'
  const message = linked
    ? '解除后，OpenCode 和 Codex 仍会共用原文件。只移除 Claude Code 的链接。'
    : pair
    ? '将为 Claude Code 新增一个链接。以后修改这份技能，三个工具都能看到变化。'
    : '将技能移至共享目录，OpenCode 和 Codex 均可读取。Claude Code 将通过链接保留访问。'
  show(
    '管理共享',
    `${connection(s)}<p>${message}</p>`,
    button('取消', 'close') +
      button(
        linked ? '解除 Claude Code 共享' : pair ? '共享给 Claude Code' : '共享给另外两个工具',
        'share',
        'primary'
      )
  )
}

function locationInfo(s, previewing = false) {
  const base = s.scope === 'global' ? '~' : `~/Projects/${scopes[s.scope]}`
  const path = (dir) => `<code>${base}/${dir}/skills/${s.id}/SKILL.md</code>`
  if (s.status === 'issue') {
    show(
      '比较同名来源',
      `<h4>OpenCode · 专属目录优先</h4>${path(
        '.config/opencode'
      )}<p>来源 A · 示例版本 1.2，包含旧版使用说明。</p><h4>Codex 和 Claude Code · 共享来源</h4>${path(
        '.agents'
      )}<p>来源 B · 示例版本 1.4，新增浏览器操作说明。</p><div class="problem">这两份文件由其他软件管理。请在原应用中确认需要保留的版本。本次不会自动合并或删除。</div>`,
      button('知道了', 'close', 'primary')
    )
    return
  }
  const links = s.group === 'all' ? `<h4>Claude Code 的共享链接</h4>${path('.claude')}` : ''
  show(
    previewing ? '查看安装位置' : '查看位置',
    `<div class="sample">${initials(s)}</div><h4>${
      s.group === 'solo' ? 'Claude Code 目录中的文件' : '共享文件'
    }</h4>${path(
      s.group === 'solo' ? '.claude' : '.agents'
    )}${links}<p>这里展示的是示例路径。安装来源和安装后使用的文件夹可以位于不同位置。</p>`,
    previewing ? button('返回预览', 'preview', 'primary') : button('完成', 'close', 'primary')
  )
}

function more(s) {
  const option = (art, text, id) =>
    button(`${icon(art)}${text}<span class="spacer"></span>${icon('arrow', 15)}`, id, 'option')
  show(
    s.name,
    s.status === 'issue'
      ? option('warn', '比较来源', 'compare')
      : option('folder', '查看位置', 'location') +
          option('link', '管理共享', 'manage') +
          option('remove', '移除技能', 'remove')
  )
}

function preferences() {
  const theme = document.documentElement.dataset.theme || 'system'
  show(
    '设置',
    `<h4>外观</h4><div class="segmented mode">${[
      ['system', '跟随系统'],
      ['light', '浅色'],
      ['dark', '深色'],
    ]
      .map(([key, n]) => button(n, 'theme', '', `data-theme="${key}" aria-pressed="${key === theme}"`))
      .join('')}</div>
    <label class="choice"><input type="checkbox" name="solid" ${
      document.body.classList.contains('solid') ? 'checked' : ''
    }>降低透明度</label>
    <h4>交互原型</h4><p>操作只影响本次演示。恢复示例数据将清空本次操作记录。</p>`,
    button('恢复示例数据', 'reset') + button('完成', 'close', 'primary')
  )
}

function save(title, before, after) {
  const id = (after || before).id
  const index = skills.findIndex((s) => s.id === id)
  if (index < 0) skills.unshift(after)
  else skills.splice(index, 1, ...(after ? [after] : []))
  historyItems.unshift({
    title,
    before,
    after,
    id,
    index,
    done: false,
    time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
  })
  $('sheet').close()
  selected = after?.id
  // Only a new installation should leave the current filter to reveal its result.
  go(!before && after && !match(after, page) ? 'all' : page)
  if (after) document.querySelector('[data-skill][aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  notify(`已${title}“${(after || before).name}”`, true)
}

function canUndo(r) {
  return r && !r.done && historyItems.find((h) => !h.done && h.id === r.id) === r
}

function undo(i) {
  const r = historyItems[i]
  if (!canUndo(r)) return
  $('toast').hidden = true
  const s = r.after || r.before
  show(
    `撤销${r.title}`,
    `<div class="sample">${initials(s)}</div><p>${
      r.before
        ? `将恢复${scopes[r.before.scope]}范围内之前的技能和共享关系。`
        : `将移除本次安装的技能${s.group === 'all' ? '和链接' : ''}，保留导入时的原文件。`
    }</p><div class="note">涉及 ${groups.all
      .filter((k) => [r.before, r.after].some((v) => v && groups[v.group].includes(k)))
      .map((k) => tools[k])
      .join('、')}</div>`,
    button('取消', 'close') + button('确认撤销', 'restore', 'primary', `data-index="${i}"`)
  )
}

function restore(i) {
  const r = historyItems[i]
  if (!canUndo(r)) return
  const index = skills.findIndex((s) => s.id === r.id)
  if (index >= 0) skills.splice(index, 1)
  if (r.before) skills.splice(index < 0 ? r.index : index, 0, r.before)
  r.done = true
  $('sheet').close()
  selected = r.before?.id
  render()
  notify(`已撤销${r.title}`)
}

const controls = {
  toggle: () =>
    $('app').classList.toggle(matchMedia('(max-width: 980px)').matches ? 'showSide' : 'collapse'),
  clear: () => {
    $('query').value = ''
    $('query').focus()
    render()
  },
  sort: () => {
    sorted = !sorted
    render()
  },
  list: () => {
    view = 'list'
    render()
  },
  shelf: () => {
    view = 'shelf'
    render()
  },
  about: () =>
    show(
      'SkillShelf · 交互原型',
      '<p>这里的技能、位置和版本都是演示数据。你可以查看共享关系、添加技能、切换项目或撤销操作。</p><p>原型完全离线。所有更改会在刷新页面后清空。</p>',
      button('开始体验', 'close', 'primary')
    ),
  scan: () => {
    render()
    notify(page === 'updates' ? '已检查示例版本，未访问网络' : '已重新读取本次演示的技能列表')
  },
  settings: preferences,
  theme: (el) => {
    document.documentElement.dataset.theme = el.dataset.theme
    preferences()
  },
  reset: () => {
    skills = [...examples]
    historyItems = []
    selected = skills[0].id
    view = 'list'
    sorted = false
    $('sheet').close()
    go('all')
    notify('已恢复示例数据')
  },
  close: () => $('sheet').close(),
  add: () => {
    draft = { source: 0, scope: page in projects ? page : '', pair: true, solo: true }
    addForm()
  },
  source: (el) => {
    draft.source = Number(el.dataset.index)
    addForm()
  },
  existing: () => {
    selected = sources[draft.source].id
    $('sheet').close()
    go('all')
  },
  preview,
  previewInfo: () => locationInfo(draft.skill, true),
  back: addForm,
  install: () => save('安装', null, draft.skill),
  location: () => locationInfo(current()),
  compare: () => locationInfo(current()),
  more: () => more(current()),
  manage: () => manage(current()),
  share: () => {
    const s = current()
    save(s.group === 'all' ? '解除共享' : '共享', s, { ...s, group: s.group === 'all' ? 'pair' : 'all' })
  },
  update: () => {
    const s = current(),
      modified = s.art === 'graph'
    show(
      '查看更新',
      `<div class="sample">${initials(s)}</div>${field('示例版本', '1.2 → 1.3')}<p>${
        modified ? '新版新增图表分析说明。' : '新版增加键盘操作和色彩对比度检查。'
      }</p>${
        modified
          ? '<div class="problem">检测到本地修改。为避免覆盖，已暂停更新，当前版本仍可使用。</div>'
          : `<div class="note">将同步更新 ${groups[s.group]
              .map((k) => tools[k])
              .join('、')} 读取的技能。保留原版本用于撤销。</div>`
      }`,
      modified
        ? button('保留本地版本', 'close', 'primary')
        : button('取消', 'close') + button('确认更新', 'applyUpdate', 'primary')
    )
  },
  applyUpdate: () => save('更新', current(), { ...current(), status: 'ok' }),
  remove: () => {
    const s = current()
    show(
      '移除技能',
      `<div class="sample">${initials(s)}</div><p>将从${scopes[s.scope]}移除这份技能。${groups[s.group]
        .map((k) => tools[k])
        .join('、')} 将失去此入口。原始导入文件夹会保留。</p>`,
      button('取消', 'close') + button('确认移除', 'delete', 'destructive')
    )
  },
  delete: () => save('移除', current(), null),
  undo: (el) => undo(+el.dataset.index),
  restore: (el) => restore(+el.dataset.index),
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.page) {
    go(b.dataset.page)
    $('toast').hidden = true
    const active = document.querySelector('nav [aria-current]')
    if (active.offsetWidth) active.focus({ preventScroll: true })
    else document.querySelector('.sideToggle').focus()
    return
  }
  if (b.dataset.skill) {
    selected = b.dataset.skill
    render()
    document.querySelector('[data-skill][aria-pressed=true]').focus({ preventScroll: true })
    if (matchMedia('(max-width: 760px)').matches) show('技能详情', inspector(current()))
    return
  }
  controls[b.dataset.action]?.(b)
})
$('sheet').addEventListener('change', (e) => {
  const el = e.target
  if (el.name === 'solid') return document.body.classList.toggle('solid', el.checked)
  if (el.id === 'scope') draft.scope = el.value
  else if (el.name === 'sample') draft.source = Number(el.value)
  else draft[el.name] = el.checked
  addForm()
  $('sheet')
    .querySelector(el.id ? '#scope' : `[name="${el.name}"][value="${el.value}"]`)
    ?.focus()
})
$('sheet').addEventListener('close', () => {
  if (lastFocused?.isConnected) lastFocused.focus({ preventScroll: true })
})
$('query').addEventListener('input', render)
document.addEventListener('keydown', (e) => {
  if ($('sheet').open) return
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && page !== 'history') {
    e.preventDefault()
    $('query').focus()
    $('query').select()
  }
  if (e.key === 'Escape') $('app').classList.remove('showSide')
  if (e.target.matches('[data-skill]') && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling
    next?.scrollIntoView({ block: 'nearest' })
    next?.click()
  }
})
$('loupe').innerHTML = icon('search', 17)
$('add').innerHTML = icon('plus', 18) + '添加技能'
document.querySelector('.sideToggle').innerHTML = icon('side', 18)
render()
