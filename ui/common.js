const outlineBox = 'M6 3h12M6 8h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM8.5 14.5h7'
const icons = {
  board: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  sliders: 'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  more: 'M4 12h.5m7.25 0h.5M20 12h.5M4 11.5v1m8-1v1m8-1v1',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  expand: 'M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6',
  replace: 'M4 6h13l-3-3m3 3-3 3M20 18H7l3-3m-3 3 3 3',
  pull: 'M19 5 5 19m0-11v11h11',
  push: 'M5 19 19 5M8 5h11v11',
  refresh: 'M20 5v6h-6M4 19v-6h6M5 9a8 8 0 0 1 14-2l1 4M4 13l1 4a8 8 0 0 0 14-2',
  history: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  changes: 'M6 3h8l4 4v14H6zM9 10h6M12 7v6M9 17h6',
  list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  tree: 'M4 4v13a2 2 0 0 0 2 2h5M4 7h7m0-3h9v6h-9zM11 16h9v6h-9z',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM8 10V7a4 4 0 0 1 8 0v3',
  back: 'M20 12H4m7-7-7 7 7 7',
  pencil: 'm15 5 4 4M4 20l4.5-1L20 7.5a2.8 2.8 0 0 0-4-4L4.5 15z',
  symbolFunction: 'M19 5c-2-3-7-2-8 2l-3 10c-.8 3-3 4-5 2M6 10h9',
  symbolMethod: 'M8 5a9 9 0 0 0 0 14M16 5a9 9 0 0 1 0 14M10 12h4',
  symbolType: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  symbolVariable: 'M9 4H5v16h4m6 0h4V4h-4M9 10l6 5m0-5-6 5',
  symbolModule: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z',
  symbolHeading: 'M4 6h16M4 12h16M4 18h10',
  symbolSection: 'M4 5h16M4 12h10M4 19h13',
  outlineCollapse: outlineBox,
  outlineExpand: outlineBox + 'M12 11v7',
  check: 'm5 12 4 4 10-10',
  close: 'M6 6l12 12M18 6 6 18',
  filePlus: 'M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10ZM13 3v7h7M9 15h6m-3-3v6',
  folderPlus: 'M2 6a2 2 0 0 1 2-2h5l2.5 3H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM9 13.5h6m-3-3v6',
  gears:
    'M4 6h4m4 0h8M4 12h10m4 0h2M4 18h3m4 0h9M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  side: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 4v16',
  right: 'm9.5 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM6 21l10-11 5 5M10 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  letters: 'M4 8V5h16v3M12 5v14m-4 0h8',
  files:
    'M7 16H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2M10 7h9a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm2 5h5m-5 4h3',
  search: 'M16.7 16.7 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  git: 'M6 3v12m3 3c7 0 9-4 9-9M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  chat: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 3v-3H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h8M8 13h5',
  new: 'M21 11v5a2 2 0 0 1-2 2h-8l-5 3v-3H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8m6-3v7m-3.5-3.5h7',
  folder: 'M2.5 6a2 2 0 0 1 2-2h5l2.5 3h7.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z',
  file: 'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h5',
  fold: 'M5 14H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1M9 8h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm3 6.5h5',
  target:
    'M12 1v4m0 14v4M1 12h4m14 0h4M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  warning: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v.2',
  done: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM7 12l3 3 6-6',
  jump: 'M5 12h14m-6-6 6 6-6 6',
  spinner: 'M21 12a9 9 0 1 1-9-9',
}
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const svg = (name, cls = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}"><path d="${icons[name]}"/></svg>`
const button = (action, icon, title) =>
  `<button type="button" class="rc-icon" data-rc="${action}" title="${title}" aria-label="${title}">${svg(icon)}</button>`
function element(name, cls, html = '') {
  const node = document.createElement(name)
  node.className = cls
  node.innerHTML = html
  return node
}
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`rcode.sidebar.${key}`)) ?? fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem(`rcode.sidebar.${key}`, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export const labelParts = (text) => Array.from(graphemes.segment(text), (part) => part.segment)
let measure
function wideLabel(text) {
  if (!measure) {
    measure = document.createElement('canvas').getContext('2d')
    if (!measure) return true
    measure.font = '650 100px system-ui'
  }
  return measure.measureText(text).width > 290
}
const colors = ['#eda5d4', '#b4bfce', '#f6b580', '#f29aab', '#9eaff2', '#ebcf79', '#99d9c0', '#aaa0dc']
function projectMark(group, pref, index) {
  const color = colors[index % colors.length]
  const icon = group.representative.projectIcon
  const native = icon?.kind === 'monogram' ? icon.text : icon?.kind === 'emoji' ? icon.emoji : null
  const parts = group.label.match(/[\p{N}\p{L}]+/gu) || []
  const short = Array.from(parts.join('')).slice(0, 2).join('').toUpperCase() || '#'
  const letters =
    parts.length > 1
      ? Array.from(parts[0])[0].toUpperCase() + Array.from(parts[1])[0].toUpperCase()
      : short.slice(0, 1) + short.slice(1).toLowerCase()
  const label =
    pref.labels[group.key] ||
    native ||
    (pref.look === 'plain' ? letters : pref.look === 'gradient' ? letters.toUpperCase() : short)
  return { color, label, index, glass: pref.look === 'glass' }
}
function projectGlyph({ color, label, index, glass, image }, tiny = false) {
  if (image) return `<span class="rc-avatar"><img draggable="false" alt="" src="${esc(image)}"></span>`
  const parts = label.length > 2 ? labelParts(label) : null
  const long = parts?.length > 2
  const stack = long && (tiny || wideLabel(label))
  const size = long ? ` data-rc-letters="${stack ? 'stack' : parts.length}"` : ''
  const text = esc(stack ? parts.slice(0, 2).join('') + '\n' + parts.slice(2).join('') : label)
  if (!glass) {
    if (tiny) return `<span${size} style="background:${color}">${text}</span>`
    return long ? `<span${size}>${text}</span>` : text
  }
  return `<rcode-project-glass${size} data-color="${color}" data-label="${text}" data-phase="${index}"${tiny ? ' data-tiny' : ''}>${text}</rcode-project-glass>`
}
function flash(text) {
  const msg = element('div', 'rc-ui rc-toast')
  msg.textContent = text
  msg.setAttribute('role', 'status')
  document.querySelector('.rc-toast')?.remove()
  document.body.append(msg)
  setTimeout(() => msg.remove(), 3500)
}
export { esc, svg, button, element, load, save, projectMark, projectGlyph, flash }
