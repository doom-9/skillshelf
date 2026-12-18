import { createInterface } from 'node:readline'
import { realpathSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { LabError, type InstallerRequest } from '../../protocol/index.ts'
import { createSources } from './source.ts'
import { guard } from './files.ts'
import { History } from './history.ts'
import { commit, planInstall, type Plan } from './transaction.ts'
import { planMaintenance } from './maintenance.ts'
import { planRecovery, recover } from './recovery.ts'
import { checkUpdate, previewUpdate } from './updates.ts'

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

function scope(projects: string[] = []) {
  guard(
    Array.isArray(projects) && projects.every((p) => typeof p === 'string' && isAbsolute(p)),
    '项目列表无效，请重新选择项目。'
  )
  return { ...context, projects }
}

async function dispatch(request: InstallerRequest) {
  if (request.method === 'history.list') return { receipts: history.list(), checks: history.checks() }
  const last = pending
  pending = undefined
  switch (request.method) {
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
      const prepared = await sources.prepare(selection)
      pending = planInstall(targets, history, selection, prepared)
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
      if (!last.undo) await sources.clear().catch(() => {})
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
