// Vector assets are embedded so the design can be opened directly from Finder.
const paths = {
  side: '<rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="M9.5 4v16M5.5 8h1m-1 3h1"/>',
  shelf:
    '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  list: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1" stroke-width="2.2"/>',
  history: '<path d="M3.2 10a9 9 0 1 1 .9 7.1M3 4.5V10h5.5M12 7v5l3.4 2"/>',
  update: '<circle cx="12" cy="12" r="9.5"/><path d="M12 17V7m-4 4 4-4 4 4"/>',
  warn: '<path d="M10.4 4a1.85 1.85 0 0 1 3.2 0l8.1 14A1.9 1.9 0 0 1 20 21H4a1.9 1.9 0 0 1-1.7-3Z"/><path d="M12 9v5m0 3v.2" stroke-width="2.2"/>',
  plus: '<path d="M5 12h14M12 5v14" stroke-width="2.2"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.3"/><path d="m16 16 5 5" stroke-width="2.3"/>',
  folder:
    '<path d="M2.2 7a2.6 2.6 0 0 1 2.5-2.6h4.9l2.7 2.8h7A2.5 2.5 0 0 1 22 9.8v8a2.3 2.3 0 0 1-2.4 2.3H4.5a2.3 2.3 0 0 1-2.3-2.3zM3 10h18"/>',
  gear: '<path d="m9.2 4.7.7-2h4.2l.7 2 1.6.7 2-.9 2.8 2.9-.9 2 .7 1.6 1.5.6v3.1l-2 .6-.7 1.5.8 1.9-2.6 2.5-2-.8-1.6.6-.4 1.4h-4l-.6-1.9-1.6-.7-2 .9-2.7-2.9.9-2-.7-1.6-1.8-.8V10l2-.7.7-1.6-.8-1.8 2.7-2.3 1.8.9Z" transform="translate(1 1) scale(.91)"/><circle cx="12" cy="12" r="3.6"/>',
  refresh: '<path d="M20.5 10a8.5 8.5 0 1 0-1.3 7M20.5 4v6H15"/>',
  more: '<path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.6"/>',
  info: '<circle cx="12" cy="12" r="9.4"/><path d="M11 11h1v6m-1.5 0h3m-1.6-10v.1" stroke-width="2"/>',
  close: '<path d="m6 6 12 12M6 18 18 6" stroke-width="2.2"/>',
  check: '<path d="m4 12 5 5L20 6" stroke-width="2.5"/>',
  sort: '<path d="m7 10 5 5 5-5" stroke-width="2"/>',
  arrow: '<path d="m10 6 6 6-6 6"/>',
  link: '<path d="m10 6 2-2a5.8 5.8 0 0 1 8 8l-4 4a5.7 5.7 0 0 1-8-1M14 18l-2 2a5.8 5.8 0 0 1-8-8l4-4a5.7 5.7 0 0 1 8 1"/>',
  globe: '<circle cx="12" cy="12" r="9.3"/><path d="M3 12h18M12 3q-8 9 0 18 8-9 0-18"/>',
  clock: '<circle cx="12" cy="12" r="9.3"/><path d="M12 6.8V12l3.2 2"/>',
  file: '<path d="M6 2h8l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM13 2v6h6M8 13h7m-7 4h5"/>',
  undo: '<path d="m9 4-6 6 6 6M3 10h11a6 6 0 1 1 0 12"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .8a11.5 11.5 0 0 0-3.63 22.4c.58.11.8-.25.8-.56v-2.2c-3.24.7-3.93-1.39-3.93-1.39-.53-1.34-1.29-1.7-1.29-1.7-1.06-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.73 1.27 3.4.97.11-.75.41-1.27.74-1.57-2.58-.29-5.29-1.29-5.29-5.72 0-1.26.45-2.3 1.19-3.11-.12-.3-.51-1.48.11-3.07 0 0 .97-.31 3.17 1.19a11.2 11.2 0 0 1 5.78 0c2.2-1.5 3.17-1.19 3.17-1.19.62 1.59.23 2.77.11 3.07.74.81 1.19 1.85 1.19 3.11 0 4.44-2.72 5.42-5.31 5.71.42.36.79 1.06.79 2.15v3.26c0 .32.21.67.81.56A11.5 11.5 0 0 0 12 .8Z"/>',
  remove: '<path d="M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M10 10v7m4-7v7"/>',
}

function icon(name, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}

const tools = { open: 'OpenCode', codex: 'Codex', claude: 'Claude Code' }
const toolMarks = {
  open: '<path fill="#17171a" d="M3 2h18v20H3z"/><path fill="#fff" d="M7 6h10v12H7z"/><path fill="#77777b" d="M7 10h10v8H7z"/>',
  codex:
    '<path fill="#2285fb" d="M7 20a6.5 6.5 0 0 1-2-12.7A7.8 7.8 0 0 1 19.8 9a5.7 5.7 0 0 1-1.7 11Z"/><path fill="#81ccff" d="M4.7 7.9C6.5 0 18.2.8 19.6 9.1a7.5 7.5 0 0 0-8.7.6Q8 7 4.7 7.9Z"/><path stroke="white" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" d="m7 11 3 2.6-3 2.6m5 0h4.4"/>',
  claude: `<g fill="#db704c">${Array.from(
    { length: 13 },
    (_, i) =>
      `<path d="M10.85 12 10.6 ${i % 3 ? 1 : 2} 13 ${i % 2 ? 1.2 : 0.3} 13.25 12Z" transform="rotate(${
        (i * 360) / 13
      } 12 12)"/>`
  ).join('')}<circle cx="12" cy="12" r="2.8"/></g>`,
}

function agent(key, size = 21) {
  return `<span class="agent ${key}" role="img" title="${tools[key]}" aria-label="${tools[key]}" style="--size:${size}px"><svg viewBox="0 0 24 24" aria-hidden="true">${toolMarks[key]}</svg></span>`
}

const drawings = {
  logo: '<path d="m8 40 24-12 24 12-24 13Z" fill="#b8f7ff"/><path d="m8 32 24-12 24 12-24 13Z" fill="#79cfff" stroke="white" stroke-width="1.3"/><path d="m8 23 24-12 24 12-24 13Z" fill="white"/>',
  compass: `<circle cx="32" cy="32" r="25.8" fill="#0875ed" stroke="#def8ff" stroke-width="2.7"/><circle cx="32" cy="32" r="23.8" fill="#22b8ff" opacity=".6"/>
    <g stroke="white" stroke-linecap="round">${Array.from(
      { length: 32 },
      (_, i) =>
        `<path transform="rotate(${i * 11.25} 32 32)" d="M32 10v${i % 4 ? 2.1 : 4}" stroke-width="${
          i % 4 ? 1 : 1.5
        }"/>`
    ).join('')}</g>
    <g transform="rotate(37 32 32)"><path d="M26 32 32 8 38 32 32 56Z" fill="white"/><path d="M26 32 32 8 38 32Z" fill="#ff554f"/><path d="m32 8 6 24-6 24Z" fill="#3f162c" opacity=".17"/></g><circle cx="32" cy="32" r="2.2" fill="white"/>`,
  layers:
    '<path d="m11 40 21 11 21-11m-42-8 21 11 21-11" fill="none" stroke="#fff" stroke-width="3.4" opacity=".86" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 24q0-1.2 2-2.2L30 13q2-1 4 0l18 8.8Q56 24 52 26L34 35q-2 1-4 0l-18-9q-2-1-2-2Z" fill="#fff"/>',
  code: '<path fill="none" stroke="white" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" d="m21 21-11 11 11 11m22-22 11 11-11 11M37 14 27 50"/>',
  graph:
    '<g fill="#fff"><rect x="12" y="34" width="10" height="16" rx="3.2" opacity=".68"/><rect x="27" y="24" width="10" height="26" rx="3.2" opacity=".84"/><rect x="42" y="13" width="10" height="37" rx="3.2"/></g>',
  bag: '<path fill="white" d="M14 23h36l3 24q0 5-5 5H16q-5 0-5-5Z"/><path d="M23 27v-6a9 9 0 0 1 18 0v6" fill="none" stroke="white" stroke-width="3.6"/><path d="M25 32q0 10 7 10t7-10" fill="none" stroke="#ff638a" stroke-width="3.4" stroke-linecap="round"/>',
  pen: '<path d="M15 14h24l8 9v25q0 5-5 5h-22q-5 0-5-5Z" fill="#fff" opacity=".92"/><path d="M22 24h13M22 31h8M22 38h4" stroke="#fca122" stroke-width="3" stroke-linecap="round"/><path d="m29 45 2-9 18-18q2-2 5 1t1 5L37 43Z" fill="#fba523" stroke="#fff" stroke-width="2"/>',
  git: '<path d="M21 20v25m0-6c0-10 22-4 22-19" fill="none" stroke="#fff" stroke-width="4.8"/><g fill="none" stroke="#fff" stroke-width="4.2"><circle cx="21" cy="17" r="5.5"/><circle cx="43" cy="17" r="5.5"/><circle cx="21" cy="47" r="5.5"/></g>',
  globe:
    '<g fill="none" stroke="#fff" stroke-width="3.2"><circle cx="32" cy="32" r="20"/><ellipse cx="32" cy="32" rx="9" ry="20"/><path d="M13 26h38M13 38h38"/></g>',
  spark:
    '<path d="M28 12Q31 33 49 34 31 36 28 55 26 36 7 34 25 32 28 12ZM47 7q1 11 11 12-10 1-11 12-1-11-11-12Q46 18 47 7Z" fill="#fff"/>',
}

function tile(name, size) {
  return `<span aria-hidden="true" class="tile ${name}" style="--size:${size}px"><svg viewBox="0 0 64 64">${drawings[name]}</svg></span>`
}

function folderArt() {
  return '<span class="folderArt" aria-hidden="true"><i></i><i></i><i></i></span>'
}
