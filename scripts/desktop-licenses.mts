import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// NSH generates this target's exact Rust dependency graph when packaging.
export function licenses(resources: string) {
  const crates = execFileSync(
    'cargo',
    [
      'tree',
      '--locked',
      '--offline',
      '--manifest-path',
      'apps/desktop/.nsh/rust-describe/macos-app/Cargo.toml',
      '-e',
      'normal',
      '--prefix',
      'none',
      '--format',
      '{p}|{l}|{r}',
    ],
    { encoding: 'utf8' }
  )
  const registry = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry/src')
  const roots = readdirSync(registry).map((dir) => join(registry, dir))
  const body = [
    'SkillShelf Preview • macOS Rust dependencies',
    'Native Shell license: NSH-LICENSE-APACHE.txt',
  ]
  const notices = new Map<string, string[]>()
  for (const row of [...new Set(crates.replaceAll(' (*)', '').split('\n'))].sort()) {
    const match = /^([\w-]+) v([^ |]+)\|([^|]*)\|(.*)$/.exec(row)
    if (!match) continue
    const [, name, version, spdx, repo] = match
    body.push(`${name} ${version}  ·  ${spdx}  ${repo}`)
    const source = roots.map((root) => join(root, `${name}-${version}`)).find(existsSync)
    if (!source) throw Error('Missing crate source for ' + name)
    for (const entry of readdirSync(source, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      if (!entry.isFile() || !/^(licen[sc]e|copying|notice|copyright)/i.test(entry.name)) continue
      const text = readFileSync(join(source, entry.name), 'utf8').trim()
      const items = notices.get(text) ?? []
      items.push(`${name} ${version} / ${entry.name}`)
      notices.set(text, items)
    }
  }
  for (const [text, items] of notices) body.push('\n' + items.join(', ') + '\n', text)
  writeFileSync(join(resources, 'Rust-NOTICES.txt'), body.join('\n'))
}
