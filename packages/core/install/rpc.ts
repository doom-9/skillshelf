import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { LabError, type DiscoveryDetail, type InstallerRequest } from '../../protocol/index.ts'
import { createSources } from './source.ts'
import { guard } from './files.ts'
import { History } from './history.ts'
import { commit, planInstall, type Plan } from './transaction.ts'
import { planMaintenance } from './maintenance.ts'
import { planRecovery, recover } from './recovery.ts'
import { checkUpdate, previewUpdate } from './updates.ts'
import { cleanStorage, inspectStorage, type Cleanup } from './storage.ts'

const context = {
  home: realpathSync(process.env.HOME!),
  configHome: process.env.XDG_CONFIG_HOME,
  claudeHome: process.env.CLAUDE_CONFIG_DIR,
  codexHome: process.env.CODEX_HOME,
}
const history = new History(context.home)
const sources = createSources()
const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
let pending: Plan | ReturnType<typeof planRecovery> | undefined
let inspected: DiscoveryDetail | undefined
let cleanup: Cleanup | undefined

function scope(projects: string[] = []) {
  guard(
    Array.isArray(projects) && projects.every((p) => typeof p === 'string' && isAbsolute(p)),
    '项目列表无效，请重新选择项目。'
  )
  return { ...context, projects }
}

async function dispatch(request: InstallerRequest) {
  const previous = cleanup
  cleanup = undefined
  if (request.method === 'storage.inspect') {
    const snapshot = inspectStorage(history)
    cleanup = snapshot.cleanup
    return snapshot.report
  }
  if (request.method === 'storage.cleanup') return cleanStorage(history, previous, request.params?.ticket)
  if (request.method === 'history.list') return { receipts: history.list(), checks: history.checks() }
  const last = pending
  pending = undefined
  if (request.method !== 'install.preview' && request.method !== 'install.apply') inspected = undefined
  switch (request.method) {
    case 'market.inspect': {
      try {
        inspected = await sources.inspect(request.params.repository, request.params.name)
        return inspected
      } catch (error) {
        await sources.clear()
        throw error
      }
    }
    case 'source.resolve':
      return sources.load(request.params)
    case 'source.discard':
      await sources.clear()
      return { discarded: true }
    case 'install.preview': {
      const selection = { ...request.params }
      guard(
        typeof selection.name === 'string' &&
          (selection.rename === undefined || typeof selection.rename === 'string') &&
          typeof selection.pair === 'boolean' &&
          typeof selection.claude === 'boolean',
        '请选择技能、安装范围和工具。'
      )
      if (selection.scope === 'project') {
        guard(typeof selection.project === 'string' && isAbsolute(selection.project), '请选择目标项目。')
        selection.project = realpathSync(selection.project)
      } else
        guard(selection.scope === 'global' && selection.project === undefined, '请明确选择全局或项目。')
      const targets = scope(selection.projects)
      const listing = inspected
      if (listing || selection.discoveryDigest !== undefined || selection.repository !== undefined) {
        guard(
          listing &&
            selection.name === listing.name &&
            selection.repository === listing.repository &&
            selection.discoveryDigest === listing.digest,
          '技能详情已过期，请重新打开。'
        )
      }
      const original = await sources.prepare(listing ? { ...selection, rename: undefined } : selection)
      if (listing)
        guard(
          original.source === listing.repository && original.content.digest === listing.digest,
          '查看详情后技能内容已变化，请重新打开详情。'
        )
      const prepared = listing && selection.rename?.trim() ? await sources.prepare(selection) : original
      if (selection.copyOf !== undefined) {
        const ref = selection.copyOf
        guard(
          !listing &&
            ref &&
            prepared.local &&
            prepared.kind === 'local' &&
            selection.rename?.trim() &&
            prepared.id !== selection.name &&
            join(prepared.local.path, 'SKILL.md') === ref.target &&
            Array.isArray(ref.entries) &&
            ref.entries.length > 0 &&
            ref.entries.every(
              (path) => typeof path === 'string' && isAbsolute(path) && realpathSync(path) === ref.target
            ) &&
            realpathSync(ref.target) === ref.target &&
            createHash('sha256').update(readFileSync(ref.target)).digest('hex') === ref.fingerprint,
          '原技能已变化或名称未更改。请重新扫描并为副本取新名称。'
        )
        prepared.local.entries = ref.entries
      }
      const plan = planInstall(targets, history, selection, prepared)
      if (selection.copyOf) {
        guard(!plan.review.replacing, '这个名称已有安装记录。请为副本取一个新名称。')
        plan.review.warnings.push('将安装独立副本，后续修改不会同步。原有同名入口会保留。')
      }
      if (listing) guard(!plan.review.replacing, '安装位置已有技能，请前往“可用更新”或更换安装名称。')
      pending = plan
      return pending.review
    }
    case 'update.check':
      return checkUpdate(context, history, sources, request.params.operation)
    case 'update.preview': {
      const { operation, digest, rename, projects } = request.params
      pending = await previewUpdate(scope(projects), history, sources, operation, digest, rename)
      return pending.review
    }
    case 'manage.preview': {
      const { operation, action, projects } = request.params
      guard(['remove', 'unlink', 'share', 'recover'].includes(action), '未知的维护操作。')
      pending =
        action === 'recover'
          ? planRecovery(scope(projects), history, operation)
          : planMaintenance(scope(projects), history, operation, action)
      return pending.review
    }
    case 'undo.preview':
      pending = planMaintenance(scope(request.params.projects), history, request.params.operation, 'undo')
      return pending.review
    case 'install.apply':
    case 'manage.apply':
    case 'undo.apply': {
      guard(
        last &&
          last.review.ticket === request.params.ticket &&
          request.method ===
            ('undo' in last && last.undo
              ? 'undo.apply'
              : last.review.maintenance
              ? 'manage.apply'
              : 'install.apply'),
        '预览已失效，请重新确认。'
      )
      guard(
        !last.review.sensitive?.length ||
          ('includeSensitive' in request.params && request.params.includeSensitive === true),
        '请确认需要复制可能含有凭据的文件，或从来源移除后重新预览。'
      )
      if (!('undo' in last)) return recover(last, history)
      const receipt = commit(last, history)
      if (!last.undo) {
        inspected = undefined
        await sources.clear().catch(() => {})
      }
      return receipt
    }
    default:
      throw new LabError('当前安装进程不支持这个操作。')
  }
}

function message(error: unknown) {
  if (error instanceof LabError) return error.message
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ENOENT':
      return '文件或文件夹已移动，请核对路径后重试。'
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return '没有读写权限，请检查所选文件夹或改用其他项目。'
    case 'ENOSPC':
      return '磁盘空间不足，请释放空间后重试。'
    default:
      return '操作未完成，请检查来源、权限和操作记录后重试。'
  }
}

process.once('SIGTERM', () => {
  input.close()
  process.stdin.destroy()
})
try {
  for await (const line of input) {
    let id: number | null = null
    try {
      const request = JSON.parse(line)
      guard(request?.jsonrpc === '2.0' && Number.isSafeInteger(request.id), '无效请求。')
      id = request.id
      const result = await dispatch(request)
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
    } catch (error) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32002, message: message(error) } }) + '\n'
      )
    }
  }
} finally {
  await sources.close()
}
