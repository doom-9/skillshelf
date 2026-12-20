import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import manifest from '../packages/package.json' with { type: 'json' }
import desktop from '../apps/desktop/nsh.json' with { type: 'json' }

process.chdir(resolve(import.meta.dirname, '..'))
const read = (path: string) => readFileSync(path, 'utf8')
const { version, scripts } = manifest
const targets = new Set(
  [...read('Makefile').matchAll(/^([a-z][\w-]*(?: +[a-z][\w-]*)*):/gm)].flatMap(([, names]) => names.split(/ +/))
)
if (desktop.version !== version.split('-')[0]) throw Error('packages/package.json 与 nsh.json 的版本不一致。')

// Only quote recorded results. A new version must never inherit the last one's test claims.
function latest(path: string) {
  const lines = read(path).split(/\r?\n/)
  const i = lines.findIndex((line) => line.startsWith('## '))
  if (i < 0 || lines[i].trim().split(/\s+/).at(-1) !== version)
    throw Error(`${path} 的首个二级标题应以 ${version} 结尾。尚未复验时请明确标记待验证。`)
  const summary = lines
    .slice(i + 1)
    .find((line) => line.trim())
    ?.trim()
  if (!summary || summary.startsWith('#')) throw Error(`${path} 缺少版本摘要。`)
  return summary
}

const next = read('docs/ROADMAP.md').match(/^- \[ \] (.+)$/m)?.[1]
const digest = [
  '',
  `**开发版本**　\`${version}\` · macOS 构建号 ${desktop.build}`,
  '',
  `- [最近变更](../CHANGELOG.md)　${latest('CHANGELOG.md')}`,
  `- [最近验收](acceptance.md)　${latest('docs/acceptance.md')}`,
  `- [下一步](ROADMAP.md)　${next ?? '路线图暂无未勾选的任务，请复核发布前验收。'}`,
  '',
]

const path = 'docs/STATUS.md'
const status = read(path)
const start = '<!-- status:start -->'
const end = '<!-- status:end -->'
const a = status.indexOf(start)
const b = status.indexOf(end)
if (a < 0 || b < a || a !== status.lastIndexOf(start) || b !== status.lastIndexOf(end))
  throw Error(`${path} 需要一对按顺序排列的进度标记。`)
const eol = status.includes('\r\n') ? '\r\n' : '\n'
const updated = status.slice(0, a) + [start, ...digest, status.slice(b)].join(eol)

// Check repository links offline, including paths in the generated summary.
const pages = ['AGENTS.md', 'CHANGELOG.md', 'apps/desktop/README.md', ...globSync('docs/**/*.md')]
for (const page of pages) {
  const text = resolve(page) === resolve(path) ? updated : read(page)
  const prose = text.replace(/^ *```[\s\S]*?^ *```/gm, '')
  for (const [, link] of prose.matchAll(/\]\(([^)\n]+)\)/g)) {
    if (/^(https?:|mailto:|#)/i.test(link)) continue
    if (!existsSync(resolve(dirname(page), decodeURIComponent(link.split(/[?#]/)[0]))))
      throw Error(`${page} 中的本地链接 ${link} 已失效。`)
  }
  // Retain the original commands in the historical part of the acceptance log.
  const current = page === 'docs/acceptance.md' ? text.split('<!-- historical-commands -->')[0] : text
  for (const [, name] of current.matchAll(/(?:`|^ *)make ([\w-]+)/gm)) {
    if (!targets.has(name)) throw Error(`${page} 引用了未知命令 make ${name}`)
  }
  for (const [, name] of current.matchAll(/(?:`|^ *)pnpm ([\w:-]+)/gm)) {
    if (name !== 'install' && !Object.hasOwn(scripts, name))
      throw Error(`${page} 引用了未知命令 pnpm ${name}`)
  }
}
if (updated !== status) {
  if (!process.argv.includes('--write')) throw Error(`${path} 摘要已过期，请运行 make docs-sync。`)
  writeFileSync(path, updated)
  console.log(`已更新 ${path} 的进度摘要。`)
}
console.log(`${version} 进度摘要、${pages.length} 份文档的本地链接和 Make、pnpm 命令检查通过。`)
