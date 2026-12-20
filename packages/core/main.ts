import { createInterface } from 'node:readline'
import { isAbsolute } from 'node:path'
import {
  LabError,
  methods,
  scanMethod,
  type Request,
  type ScanRequest,
  type ComparisonRequest,
  type Library,
} from '../protocol/index.ts'
import { startLab } from './lab.ts'
import { compareSources, scanLibrary } from './library.ts'
import { History } from './install/history.ts'
import { realpathSync } from 'node:fs'

const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
const readOnly = process.argv.includes('--library')
let engine: Awaited<ReturnType<typeof startLab>> | undefined
let scanned: Library | undefined
function reply(id: number | null, payload: unknown) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...(payload as object) }) + '\n')
}

// One request is processed at a time, so a scan cannot observe a half-applied install.
for await (const line of input) {
  let request: Request | ScanRequest | ComparisonRequest
  try {
    request = JSON.parse(line)
  } catch {
    reply(null, { error: { code: -32700, message: '无法解析请求。' } })
    continue
  }
  if (request?.jsonrpc !== '2.0' || !Number.isSafeInteger(request.id)) {
    reply(null, { error: { code: -32600, message: '请求格式错误。' } })
    continue
  }
  if (request.method === 'library.compare') {
    try {
      reply(request.id, { result: compareSources(scanned, request.params) })
    } catch {
      reply(request.id, {
        error: { code: -32001, message: '来源已变化或无法核对，请关闭窗口重新扫描。' },
      })
    }
    continue
  }
  if (request.method === scanMethod) {
    scanned = undefined
    if (!readOnly) {
      reply(request.id, { error: { code: -32601, message: '此进程仅负责隔离测试。' } })
      continue
    }
    const {
      HOME: home,
      XDG_CONFIG_HOME: configHome,
      CODEX_HOME: codexHome,
      CLAUDE_CONFIG_DIR: claudeHome,
    } = process.env
    const projects = request.params?.projects ?? []
    if (
      !home ||
      !isAbsolute(home) ||
      !Array.isArray(projects) ||
      projects.some((p) => typeof p !== 'string' || !isAbsolute(p) || p.includes('\0'))
    ) {
      reply(request.id, { error: { code: -32602, message: '请使用有效的本地项目目录。' } })
      continue
    }
    try {
      const library = scanLibrary({ home, projects, configHome, codexHome, claudeHome })
      scanned = library
      const history = new History(realpathSync(home))
      try {
        reply(request.id, { result: { ...library, receipts: history.list(), checks: history.checks() } })
      } catch {
        library.notices.push({ path: history.folder, message: '无法读取操作记录，维护功能已暂停。' })
        reply(request.id, { result: { ...library, receipts: [], checks: [] } })
      }
    } catch {
      reply(request.id, { error: { code: -32001, message: '扫描中断，请检查文件夹权限后重试。' } })
    }
    continue
  }
  if (readOnly || !methods.includes(request.method)) {
    reply(request.id, { error: { code: -32601, message: '此验证版不支持该操作。' } })
    continue
  }
  try {
    engine ??= await startLab()
    reply(request.id, { result: await engine(request) })
  } catch (error) {
    const message =
      error instanceof LabError ? error.message : '无法完成操作，请重新检查测试目录和文件权限。'
    reply(request.id, { error: { code: -32000, message } })
  }
}
