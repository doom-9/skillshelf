export const protocolVersion = 1
export const methods = [
  'engine.info',
  'skills.list',
  'install.preview',
  'install.apply',
  'operations.undo',
] as const
export type Method = (typeof methods)[number]
export interface Request {
  jsonrpc: '2.0'
  id: number
  method: Method
  params?: { preview?: string }
}

export type Phase = 'ready' | 'installed' | 'interrupted' | 'conflict'
export interface Snapshot {
  phase: Phase
  project: string
  message: string
  preview?: string
  paths: { name: string; file: string; linked: boolean }[]
}

export interface Info {
  protocol: number
  runtime: string
  sdk: string
}

export class LabError extends Error {}

// A library process accepts only this read operation. It has no installation target.
export const scanMethod = 'library.scan'
export interface ScanRequest {
  jsonrpc: '2.0'
  id: number
  method: typeof scanMethod
  params?: { projects?: string[] }
}
export type Tool = 'OpenCode' | 'Codex' | 'Claude Code'
export interface Entry {
  path: string
  root: string
  linked: boolean
  tools: Tool[]
  global: boolean
}
export interface SkillFile {
  target: string
  name: string
  description: string
  fingerprint?: string
  issue?: string
  entries: Entry[]
}
export interface Visibility {
  tool: Tool
  source?: number
  reason: string
  state: 'expected' | 'multiple' | 'unknown' | 'unavailable'
}
export interface LibraryItem {
  id: string
  skillID: string
  aliases: string[]
  project?: string
  files: SkillFile[]
  routes: Visibility[]
  status: 'normal' | 'shared' | 'conflict' | 'duplicate' | 'problem'
}
export interface Notice {
  path: string
  project?: string
  message: string
}
export interface Library {
  items: LibraryItem[]
  notices: Notice[]
}

export interface ImportSource {
  kind: 'local' | 'github'
  location: string
}
export interface Catalog extends ImportSource {
  choices: { name: string; description: string; path: string; ambiguous: boolean }[]
}
export interface Selection {
  scope: 'global' | 'project'
  projects?: string[]
  name: string
  rename?: string
  project?: string
  pair: boolean
  claude: boolean
}
export interface Placement {
  skill: string
  sourceName?: string
  action?: 'update' | 'remove' | 'unlink' | 'share'
  source: string
  kind: ImportSource['kind']
  project?: string
  tools: Tool[]
  folder: string
  link?: string
  lock: string
  count: number
  bytes: number
  digest: string
  commit?: string
  replacing: boolean
}
export interface Review extends Placement {
  ticket: string
  lockExists: boolean
  warnings: string[]
  files: string[]
  changes?: { added: string[]; modified: string[]; removed: string[] }
  sensitive?: string[]
  maintenance?: 'remove' | 'restore' | 'unlink' | 'share' | 'recover'
  progress?: string[]
  comparison?: { local: string; remote: string }
}
export interface UpdateCheck {
  operation: string
  checked: string
  digest: string
  commit?: string
  available: boolean
  edited: boolean
  changes: NonNullable<Review['changes']>
  localChanges: NonNullable<Review['changes']>
  stale?: boolean
}
export interface Receipt extends Placement {
  id: string
  created: string
  status: 'applying' | 'installed' | 'undoing' | 'undone' | 'failed' | 'partial' | 'removed'
  message: string
}
export type InstallerRequest =
  | { method: 'source.resolve'; params: ImportSource }
  | { method: 'source.discard' | 'history.list' }
  | { method: 'install.preview'; params: Selection }
  | { method: 'install.apply' | 'undo.apply'; params: { ticket: string; includeSensitive?: boolean } }
  | { method: 'undo.preview'; params: { operation: string; projects?: string[] } }
  | { method: 'update.check'; params: { operation: string } }
  | {
      method: 'update.preview'
      params: { operation: string; digest: string; rename?: string; projects?: string[] }
    }
  | {
      method: 'manage.preview'
      params: {
        operation: string
        action: 'share' | 'unlink' | 'remove' | 'recover'
        projects?: string[]
      }
    }
  | { method: 'manage.apply'; params: { ticket: string } }
