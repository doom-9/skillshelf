import { colorScheme, Image, Text, View, type JSX } from 'nsh'
import { Input, Tooltip } from 'nsh/base'
import { busy, t } from './state'

const light = {
  ink: '#171c28',
  muted: '#697386',
  faint: '#8a94a5',
  line: '#e2e7ee',
  paper: '#ffffff',
  soft: '#f4f6fa',
  hover: '#e9edf480',
  rail: '#eef2f940',
  accent: '#2667df',
  tint: '#e8f0ff',
  selected: '#edf4ff',
  edge: '#9bbefa',
  green: '#008356',
  orange: '#b85a0b',
  red: '#cc3d44',
  purple: '#7654d9',
}
const dark = {
  ink: '#f0f3fb',
  muted: '#b0bbcd',
  faint: '#929eb3',
  line: '#373c49',
  paper: '#1c1e26',
  soft: '#252933',
  hover: '#41485780',
  rail: '#20263540',
  accent: '#85b4ff',
  tint: '#243e68',
  selected: '#253855',
  edge: '#476ca2',
  green: '#57dca9',
  orange: '#ffb76b',
  red: '#ff888b',
  purple: '#b49bfb',
}
export const c = () => (colorScheme() === 'dark' ? dark : light)
export const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const
export const wrap = { ...row, flexWrap: 'wrap' } as const
export const card = () => ({
  backgroundColor: c().paper,
  borderColor: c().line,
  borderWidth: 1,
  borderRadius: 15,
  padding: 16,
  gap: 12,
})
export const hr = () => ({ height: 1, backgroundColor: c().line })
export const tone = (n: number) =>
  [c().accent, c().green, c().orange, c().purple, '#de5381', '#138eae'][n % 6]
export const lines: Record<string, string> = {
  shelf: 'M3 4v16M8 4v16M3 8h5M3 17h5M13 5l4-1 4 15-4 1z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16.5 7.5l-3 6-6 3 3-6z',
  alert: 'M10.5 4q1.5-2.5 3 0L22 19q.4 1.8-2 1.8H4q-2.5 0-2-2zM12 9v4.5M12 17h.01',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M6 18L18 6',
  down: 'M6 9l6 6 6-6',
  next: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  sidebar: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M9 4v16',
  refresh: 'M21 5v6h-6M3 19v-6h6M21 11a9 9 0 0 0-16-5M3 13a9 9 0 0 0 16 5',
  history: 'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2',
  folder: 'M3 7V5q0-1 1-1h6l3 3h7q1 0 1 1v11q0 1-1 1H4q-1 0-1-1zM3 10h18',
  settings:
    'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  check: 'M4 12l5 5L20 6',
  sort: 'M5 4v16l-3-3m3 3 3-3M11 6h10m-10 6h7m-7 6h4',
  code: 'M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18',
  doc: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  star: 'M12 2l3.1 6.5 7 1-5 5 1.1 7-6.2-3.4-6.2 3.4 1.1-7-5-5 7-1z',
  chart: 'M4 20v-8h3v8zM11 20V4h3v16zM18 20V9h3v11z',
  sparkle: 'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9M18 2v6m-3-3h6',
  download: 'M12 3v12l-5-5m5 5 5-5M3 15v5h18v-5',
  link: 'M10 14l4-4M7 11l-2 2a4.2 4.2 0 0 0 6 6l2-2M11 7l2-2a4.2 4.2 0 0 1 6 6l-2 2',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  play: 'M7 4l13 8-13 8z',
  terminal: 'M3 4h18v16H3zM7 9l3 3-3 3m6 0h4',
  bag: 'M4 8h16l1 13H3zM8 10V6a4 4 0 0 1 8 0v4',
  image: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.1',
  keyboard: 'M2 5h20v14H2zM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 15h8',
}
const urls = new Map<string, string>()
function svg(name: string) {
  if (!urls.has(name))
    urls.set(
      name,
      'data:image/svg+xml;base64,' +
        btoa(
          `<svg width="64" height="64" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="${lines[name] || lines.box}" stroke="black" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`
        )
    )
  return urls.get(name)!
}
export function Icon(p: { name: string; size?: number; color?: string }) {
  return (
    <Image
      src={svg(p.name)}
      style={{ width: p.size ?? 17, height: p.size ?? 17, tintColor: p.color ?? c().muted }}
    />
  )
}
function symbol(id: string) {
  for (const [k, v] of Object.entries({
    browser: 'compass',
    design: 'layers',
    creator: 'sparkle',
    pdf: 'doc',
    office: 'doc',
    data: 'chart',
    media: 'image',
    product: 'bag',
    shop: 'bag',
    code: 'code',
    react: 'code',
    market: 'chart',
    report: 'chart',
    ops: 'chart',
    search: 'search',
    find: 'search',
    video: 'play',
    test: 'check',
    ecommerce: 'bag',
  }))
    if (id.includes(k)) return v
  return ['box', 'layers', 'terminal', 'sparkle', 'doc', 'code'][hash(id) % 6]
}
function hash(s: string) {
  return s.split('').reduce((a, x) => a + x.charCodeAt(0), 0)
}
export function Tile(p: { id: string; size?: number; icon?: string; n?: number }) {
  const size = () => p.size || 40,
    color = () => tone(p.n ?? hash(p.id))
  return (
    <View
      style={{
        width: size(),
        height: size(),
        borderRadius: size() * 0.29,
        borderCurve: 'continuous',
        backgroundColor: color() + '17',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={p.icon ?? symbol(p.id)} color={color()} size={Math.round(size() * 0.56)} />
    </View>
  )
}
export function Label(p: {
  children?: JSX.Element
  size?: number
  color?: string
  bold?: boolean
  lines?: number
  flex?: number
  copy?: boolean
}) {
  const text = (
    <Text
      style={{
        numberOfLines: p.lines,
        color: p.color || c().ink,
        fontSize: p.size || 13,
        fontWeight: p.bold ? '600' : '400',
        flex: p.flex,
      }}
    >
      {p.children}
    </Text>
  )
  return p.copy ? <View selectable>{text}</View> : text
}
export function Note(p: { children?: JSX.Element; lines?: number }) {
  return (
    <Label color={c().muted} lines={p.lines} size={13}>
      {p.children}
    </Label>
  )
}
export function Heading(p: { children?: JSX.Element }) {
  return (
    <Label size={15} bold>
      {p.children}
    </Label>
  )
}
export function Tag(p: { text: string; color?: string }) {
  return (
    <View
      style={{
        ...row,
        gap: 5,
        borderRadius: 7,
        paddingHorizontal: 7,
        paddingVertical: 4,
        backgroundColor: (p.color ?? c().accent) + '16',
      }}
    >
      <Label size={11.5} bold color={p.color ?? c().accent} lines={1}>
        {p.text}
      </Label>
    </View>
  )
}
export function Tip(p: { text: string }) {
  return (
    <Tooltip style={{ padding: 7, borderRadius: 6, backgroundColor: c().ink }}>
      <Label color={c().paper} size={12}>
        {p.text}
      </Label>
    </Tooltip>
  )
}
/** Liquid Glass for toolbar controls. `tint` colors the glass itself (the primary action), so no
 *  opaque fill hides the material; the blur is the fallback where the system draws no glass. */
export const glass = (tint?: string) =>
  ({
    glassEffect: 'regular interactive',
    backdropFilter: 'blur(20px)',
    ...(tint ? { glassTintColor: tint } : {}),
  }) as const
export function Button(p: {
  label: string
  icon?: string
  only?: boolean
  primary?: boolean
  danger?: boolean
  flat?: boolean
  selected?: boolean
  disabled?: boolean
  /** Toolbar control: a Liquid Glass capsule instead of a solid fill. Keep it off in body content. */
  glass?: boolean
  /** Capsule corners without glass, for segments inside a glass group. */
  pill?: boolean
  action: () => unknown
  id?: string
}) {
  const off = () => !!p.disabled || !!busy(),
    fg = () => (p.primary ? '#ffffff' : p.danger ? c().red : p.selected ? c().accent : c().ink)
  return (
    <View
      role="button"
      focusable={!off()}
      accessibilityLabel={p.label}
      tooltip={p.only ? <Tip text={p.label} /> : undefined}
      testID={p.id}
      disabled={off()}
      onPress={() => {
        if (!off()) p.action()
      }}
      desktop={{ windowDrag: false }}
      style={{
        ...row,
        justifyContent: 'center',
        height: 32,
        paddingHorizontal: p.only ? (p.glass ? 8 : 7) : p.glass ? 14 : 12,
        minWidth: p.glass && p.only ? 32 : undefined,
        borderRadius: p.glass || p.pill ? 16 : 10,
        gap: 6,
        opacity: off() ? 0.45 : 1,
        ...(p.glass ? glass(p.primary ? (p.danger ? '#cc343c' : '#2667df') : undefined) : {}),
        backgroundColor: p.glass
          ? 'transparent'
          : p.primary
          ? p.danger
            ? '#cc343c'
            : '#2667df'
          : p.selected
            ? c().tint
            : p.flat
              ? 'transparent'
              : c().soft,
      }}
      hoverStyle={
        p.glass
          ? { glassTintColor: p.primary ? (p.danger ? '#bc2431' : '#1458c9') : c().hover }
          : { backgroundColor: p.primary ? (p.danger ? '#bc2431' : '#1458c9') : c().line }
      }
      activeStyle={{ opacity: 0.65 }}
      focusVisibleStyle={{ borderWidth: 2, borderColor: c().accent }}
    >
      {p.icon ? <Icon name={p.icon} color={fg()} size={16} /> : null}
      {!p.only ? (
        <Label size={13} color={fg()} bold>
          {p.label}
        </Label>
      ) : null}
    </View>
  )
}
export function Empty(p: { icon?: string; title: string; body: string; children?: JSX.Element }) {
  return (
    <View
      style={{
        flex: 1,
        minHeight: 180,
        padding: 30,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
      }}
    >
      <Tile icon={p.icon || 'shelf'} id="empty" n={0} size={56} />
      <Label size={18} bold>
        {p.title}
      </Label>
      <Note>{p.body}</Note>
      {p.children}
    </View>
  )
}
export function Field(p: {
  value: string
  placeholder: string
  change: (v: string) => void
  submit?: () => void
  id?: string
}) {
  return (
    <Input
      testID={p.id}
      value={p.value}
      placeholder={p.placeholder}
      accessibilityLabel={p.placeholder}
      onChange={(e) => p.change(e.value)}
      onSubmit={() => p.submit?.()}
      style={{
        height: 38,
        borderRadius: 10,
        borderColor: c().line,
        borderWidth: 1,
        paddingHorizontal: 12,
        fontSize: 14,
        color: c().ink,
        backgroundColor: c().soft,
      }}
    />
  )
}
export const bytes = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.ceil(n / 1024) + ' KB' : n + ' B'
export const date = (s: string) => s.slice(0, 10) + ' ' + s.slice(11, 16) + ' UTC'
export const status = (s: string) =>
  (
    ({
      normal: t('正常', 'Normal'),
      shared: t('共享', 'Shared'),
      conflict: t('同名冲突', 'Conflict'),
      duplicate: t('独立副本', 'Copies'),
      problem: t('待检查', 'Review'),
    }) as Record<string, string>
  )[s] || s
export const statusColor = (s: string) =>
  s === 'shared' ? c().accent : s === 'normal' ? c().green : c().orange
