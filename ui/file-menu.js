import { element, esc, flash, svg } from './common.js'
import { entryDialog } from './entry-dialog.js'

const item = (id, label, enabled, extra = '') =>
  `<button type="button" role="menuitem" data-action="${id}" ${enabled ? '' : 'disabled'} ${extra}>${esc(label)}</button>`

// 桌面原生菜单不给文字单独着色。沿用 T3 操作，菜单用当前主题渲染。
export function fileMenu(api, fileIcon, changed) {
  const menu = element('div', 'rc-ui rc-popup rc-file-menu')
  // 右键会在 pointerup 之前触发，自动弹层会被同一次松手立即关掉。
  menu.popover = 'manual'
  menu.tabIndex = -1
  menu.setAttribute('role', 'menu')
  document.body.append(menu)
  let request, sub, trigger, dialog

  function reset() {
    request?.row.removeAttribute('data-rc-menu-target')
    request = trigger = sub = null
    window.removeEventListener('resize', dismiss)
    window.removeEventListener('blur', dismiss)
    window.removeEventListener('pointerdown', outside, true)
    window.removeEventListener('scroll', scrolled, true)
  }
  function outside(event) {
    if (!menu.contains(event.target)) dismiss()
  }
  function scrolled(event) {
    // 右键前已完成的滚动可能稍后才派发事件，只在目标行真的移走时收起。
    if (event.target instanceof Element && event.target.contains(request?.row)) {
      if (request.row.getBoundingClientRect().top !== request.top) dismiss()
    }
  }
  function dismiss() {
    if (menu.matches(':popover-open')) menu.hidePopover()
    else reset()
  }
  function close() {
    dismiss()
    if (dialog?.open) dialog.close()
  }
  menu.onbeforetoggle = (e) => {
    if (e.newState === 'closed') reset()
  }
  function place(node, x, y, flip) {
    const w = node.offsetWidth,
      h = node.offsetHeight
    if (flip && x + w > innerWidth - 6) x = flip - w + 3
    node.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + 'px'
    node.style.top = Math.max(6, Math.min(y, innerHeight - h - 6)) + 'px'
  }
  function submenu(show, focus = false) {
    if (!sub || trigger.disabled) return
    sub.hidden = !show
    trigger.setAttribute('aria-expanded', String(show))
    if (show) {
      const rect = trigger.getBoundingClientRect()
      place(sub, rect.right - 2, rect.top - 4, rect.left)
      if (focus) sub.querySelector('button')?.focus()
    }
  }
  async function open(event, ctx, row, signal) {
    event.preventDefault()
    event.stopPropagation()
    close()
    const { path, rc } = row.dataset
    const folder = rc === 'folder'
    const rect = row.getBoundingClientRect()
    const keyboard = event.type === 'keydown' || (!event.clientX && !event.clientY)
    const x = keyboard ? rect.left + 18 : event.clientX
    const y = keyboard ? rect.bottom : event.clientY
    const r = { row, ctx, path, folder, top: rect.top }
    request = r
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', scrolled, true)
    try {
      const a = await api.fileActions(ctx, path, folder, signal)
      if (request !== r) return
      if (!api.currentContext(ctx)) return dismiss()
      r.actions = a
      menu.setAttribute('aria-label', folder ? '文件夹操作' : '文件操作')
      menu.innerHTML = `
        <div class="rc-file-options">
          ${item('open', '打开', a.open)}
          ${item('reveal', a.revealLabel, a.reveal)}
          <button type="button" role="menuitem" data-action="editors" aria-haspopup="menu" aria-expanded="false" ${a.editors.length ? '' : 'disabled'}>打开方式${svg('right')}</button>
          ${folder ? '' : item('download', '下载', a.download)}
          ${item('copyPath', '复制路径', a.copyPath)}
          ${item('copyMention', '复制提及', a.copyMention)}
          ${item('addToChat', '添加到聊天', a.addToChat)}
          <hr>
          ${item('rename', '重命名', a.mutate)}
          ${item('trash', '删除', a.mutate, 'class="rc-danger" title="移到废纸篓"')}
        </div>
        <div class="rc-popup rc-file-submenu" role="menu" aria-label="打开方式" hidden>
          ${a.editors.map((editor, i) => item('editor-' + i, editor.name, true)).join('')}
        </div>`
      sub = menu.querySelector('.rc-file-submenu')
      trigger = menu.querySelector('[data-action=editors]')
      row.setAttribute('data-rc-menu-target', '')
      menu.showPopover({ source: row })
      place(menu, x, y)
      if (keyboard) menu.querySelector('button:enabled')?.focus()
      else menu.focus({ preventScroll: true })
    } catch (err) {
      if (request === r) {
        dismiss()
        if (api.currentContext(ctx)) flash(err.message)
      }
    }
  }
  menu.oncontextmenu = (e) => e.preventDefault()
  menu.onpointerover = (e) => {
    if (!sub || sub.contains(e.target)) return
    const button = e.target.closest('button')
    if (button) submenu(button === trigger)
  }
  menu.onclick = async (e) => {
    const button = e.target.closest('button:enabled')
    if (!button || !request) return
    if (button === trigger) return submenu(true, true)
    const r = request
    const id = button.dataset.action
    dismiss()
    if (!api.currentContext(r.ctx)) return
    if (id === 'rename' || id === 'trash') {
      dialog = entryDialog(r, id, fileIcon, (path, next) => {
        if (api.currentContext(r.ctx)) changed(path, next)
      })
      return
    }
    try {
      if (id.startsWith('editor-')) await r.actions.editors[Number(id.slice(7))].open()
      else await r.actions[id]()
    } catch (err) {
      if (api.currentContext(r.ctx)) flash(err.message)
    }
  }
  menu.onkeydown = (e) => {
    if (!request) return
    const key = e.key
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight', 'ArrowLeft', 'Escape', 'Tab'].includes(key)) return
    e.preventDefault()
    e.stopPropagation()
    if (key === 'Escape' || key === 'ArrowLeft') {
      if (!sub.hidden) {
        submenu(false)
        trigger.focus()
      } else if (key === 'Escape') {
        const row = request.row
        dismiss()
        row.focus({ preventScroll: true })
      }
      return
    }
    if (key === 'ArrowRight') {
      if (e.target === trigger) submenu(true, true)
      return
    }
    if (key === 'Tab') return dismiss()
    const scope = sub.contains(e.target) ? sub : menu.firstElementChild
    const buttons = [...scope.querySelectorAll('button:enabled')]
    const i = buttons.indexOf(e.target)
    const down = key === 'ArrowDown'
    const next =
      key === 'Home'
        ? 0
        : key === 'End'
          ? buttons.length - 1
          : down
            ? (i + 1) % buttons.length
            : (i <= 0 ? buttons.length : i) - 1
    if (scope !== sub) submenu(false)
    buttons[next]?.focus()
  }
  return {
    open,
    close,
    destroy() {
      close()
      menu.remove()
    },
  }
}
