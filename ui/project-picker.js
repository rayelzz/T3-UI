import { folderMenu } from './project-folders.js'
import { report, action, popup } from './actions.js'
import { load, save, element, esc, projectGlyph, svg } from './common.js'
import { projectActions } from './project-actions.js'

// 两个标题共用同一个菜单。项目和顺序取自 Dock，点击后也走同一条切换路径。
export function projectPicker(api, buttons, projects) {
  const menu = element('div', 'rc-ui rc-popup rc-project-menu')
  menu.popover = 'auto'
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', '切换项目')
  document.body.append(menu)
  const life = new AbortController()
  let anchor, lastOptions, target
  function open(event) {
    event.preventDefault()
    const button = event.currentTarget
    if (menu.matches(':popover-open')) {
      menu.hidePopover()
      if (button === anchor) return
    }
    anchor = button
    const { items, current } = projects.list()
    target = items.find((g) => g.key === current)
    const options =
      '<div class="rc-project-options">' +
      items
        .map(
          (g) =>
            `<button type="button" role="menuitemradio" data-project="${esc(g.key)}" title="${esc(g.representative.workspaceRoot)}">
            <span class="rc-option-icon" aria-hidden="true">${projectGlyph(projects.mark(g), true)}</span>
            <span>${esc(g.label)}</span>${svg('check')}</button>`
        )
        .join('') +
      `</div><button type="button" role="menuitem" data-rc="add-project">${svg('folderPlus')}添加项目…</button>` +
      '<button data-rc="recent-projects" role="menuitem">' +
      svg('history') +
      '最近项目' +
      svg('right') +
      '</button>' +
      (target
        ? '<button data-rc="folders" role="menuitem">' +
          svg('folder') +
          '项目目录' +
          svg('right') +
          '</button>'
        : '') +
      projectActions(target, target && projects.mark(target))
    if (options !== lastOptions) menu.innerHTML = lastOptions = options
    for (const row of menu.querySelectorAll('[data-project]'))
      row.setAttribute('aria-checked', String(row.dataset.project === current))
    const r = button.getBoundingClientRect()
    menu.showPopover({ source: button })
    const below = innerHeight - r.bottom - 10
    const up = below < menu.offsetHeight && r.top > below
    menu.style.maxHeight = Math.max(90, up ? r.top - 10 : below) + 'px'
    menu.style.left = Math.max(6, Math.min(r.left, innerWidth - menu.offsetWidth - 6)) + 'px'
    menu.style.top = (up ? r.top - menu.offsetHeight - 4 : r.bottom + 4) + 'px'
    button.setAttribute('aria-expanded', 'true')
    const selected = menu.querySelector('[aria-checked=true]') || menu.querySelector('button')
    selected.focus({ preventScroll: true })
    selected.scrollIntoView({ block: 'nearest' })
  }
  menu.onbeforetoggle = (event) => {
    if (event.newState === 'closed') anchor?.setAttribute('aria-expanded', 'false')
    else menu.style.maxHeight = ''
  }
  menu.onclick = (event) => {
    const button = event.target.closest('button')
    if (!button) return
    menu.hidePopover()
    if (button.dataset.project) projects.select([button.dataset.project])
    else if (button.dataset.rc === 'add-project') api.add()
    else if (button.dataset.rc === 'folders') report(() => folderMenu(api, anchor, life.signal))
    else if (button.dataset.rc === 'recent-projects') {
      const recent = load('recentProjects', [])
        .map((k) => projects.list().items.find((g) => g.key === k))
        .filter(Boolean)
      popup(
        anchor,
        [
          ...recent.map((g) => action(g.label, () => projects.select([g.key]))),
          '-',
          action('清空最近记录', () => save('recentProjects', []), recent.length),
        ],
        life.signal,
        '最近项目'
      )
    } else projects.manage(target, button.dataset.rc)
  }
  menu.onkeydown = (event) => {
    if (event.key === 'Escape') {
      menu.hidePopover()
      anchor.focus()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const rows = [...menu.querySelectorAll('button')]
      const step = event.key === 'ArrowUp' ? -1 : 1
      const next = (rows.indexOf(document.activeElement) + step + rows.length) % rows.length
      rows[event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : next].focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  for (const button of buttons) {
    button.type = 'button'
    button.popoverTargetElement = menu
    button.setAttribute('aria-haspopup', 'menu')
    button.setAttribute('aria-expanded', 'false')
    button.onclick = open
  }
  const close = () => menu.hidePopover()
  window.addEventListener('resize', close)
  return () => {
    life.abort()
    window.removeEventListener('resize', close)
    menu.remove()
  }
}
