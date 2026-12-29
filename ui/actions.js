import { element, esc, flash, svg } from './common.js'

export const leaf = (p) => p.split('/').pop()
export const parent = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')))
export const valid = (p) =>
  typeof p === 'string' &&
  p.length > 0 &&
  !/[\0\r\n]/.test(p) &&
  !p.split('/').some((v) => !v || v === '.' || v === '..')
export const action = (title, run, enabled = true, danger = false) => ({
  title,
  run,
  enabled: !!run && !!enabled,
  danger,
})
export const group = (title, items) => ({ title, items, enabled: items.some((x) => x?.enabled) })
export const option = (title, checked, run) => ({ ...action(title, run), checked })
export function report(task) {
  try {
    Promise.resolve(task()).catch((e) => {
      if (e.name !== 'AbortError') flash(e.message)
    })
  } catch (e) {
    flash(e.message)
  }
}
let closeActive
// 多级菜单共用一个顶层弹窗。每一层独立滚动，靠右、靠底时反向展开。
export function popup(anchor, items, signal, label = '操作', dismiss) {
  if (signal?.aborted) return
  closeActive?.()
  const root = element('div', 'rc-ui rc-action-root')
  root.popover = 'manual'
  const origin = anchor instanceof Element ? anchor : anchor.target
  const rect = origin.getBoundingClientRect()
  const mouse = anchor.clientX || anchor.clientY
  const life = new AbortController()
  const on = { signal: life.signal, capture: true }
  const layers = []
  let timer
  function close() {
    clearTimeout(timer)
    life.abort()
    signal?.removeEventListener('abort', close)
    root.remove()
    dismiss?.()
    if (closeActive === close) closeActive = null
  }
  closeActive = close
  document.body.append(root)
  root.showPopover()
  function trim(depth) {
    clearTimeout(timer)
    for (const el of layers.splice(depth)) {
      el.owner?.setAttribute('aria-expanded', 'false')
      el.remove()
    }
  }
  function layer(options, depth, owner) {
    trim(depth)
    const box = element('div', 'rc-popup rc-action-menu')
    box.setAttribute('role', 'menu')
    box.setAttribute('aria-label', owner?.title || label)
    box.owner = owner
    const nodes = () => Array.from(box.querySelectorAll('button:enabled'))
    for (const item of options) {
      if (!item) continue
      if (item === '-') {
        if (box.lastChild?.tagName === 'BUTTON') box.append(document.createElement('hr'))
        continue
      }
      const btn = element(
        'button',
        item.danger ? 'rc-danger' : '',
        (item.checked ? svg('check') : '') +
          '<span>' +
          esc(item.title) +
          '</span>' +
          (item.items ? svg('right') : '')
      )
      btn.type = 'button'
      btn.disabled = !item.enabled
      btn.title = item.title
      btn.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemcheckbox')
      if (item.checked !== undefined) btn.setAttribute('aria-checked', String(item.checked))
      if (item.items) btn.setAttribute('aria-haspopup', 'menu')
      const open = (focus) => {
        if (layers[depth + 1]?.owner !== btn) {
          trim(depth + 1)
          if (item.items && item.enabled) layer(item.items, depth + 1, btn)
        }
        if (focus) layers[depth + 1]?.querySelector('button:enabled')?.focus()
      }
      btn.onpointerenter = () => {
        clearTimeout(timer)
        timer = setTimeout(() => open(false), 100)
      }
      btn.onclick = () => {
        if (item.items) return open(true)
        close()
        if (!signal?.aborted) report(item.run)
      }
      box.append(btn)
    }
    if (box.lastChild?.tagName === 'HR') box.lastChild.remove()
    root.append(box)
    layers.push(box)
    owner?.setAttribute('aria-expanded', 'true')
    const r = owner?.getBoundingClientRect()
    const left = r
      ? r.right + box.offsetWidth < innerWidth
        ? r.right - 3
        : r.left - box.offsetWidth + 3
      : mouse
        ? anchor.clientX
        : rect.left
    const top = r ? r.top - 5 : mouse ? anchor.clientY : rect.bottom + 4
    box.style.left = Math.max(5, Math.min(left, innerWidth - box.offsetWidth - 5)) + 'px'
    box.style.top = Math.max(5, Math.min(top, innerHeight - box.offsetHeight - 5)) + 'px'
    box.onscroll = () => trim(depth + 1)
    box.onpointerenter = () => clearTimeout(timer)
    box.onkeydown = (e) => {
      e.stopPropagation()
      const buttons = nodes(),
        i = buttons.indexOf(e.target)
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        trim(depth + 1)
        buttons[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? buttons.length - 1
              : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        ]?.focus()
      } else if (e.key === 'ArrowRight' && e.target.hasAttribute('aria-haspopup')) e.target.click()
      else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && owner) {
        e.preventDefault()
        trim(depth)
        owner.focus()
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault()
        close()
        origin.focus?.({ preventScroll: true })
      }
    }
    if (!owner) {
      box.tabIndex = -1
      if (mouse) box.focus({ preventScroll: true })
      else nodes()[0]?.focus({ preventScroll: true })
    }
  }
  layer(items, 0)
  root.oncontextmenu = (e) => e.preventDefault()
  signal?.addEventListener('abort', close, { once: true })
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!root.contains(e.target)) close()
    },
    on
  )
  window.addEventListener('blur', close, { signal: life.signal })
  window.addEventListener('resize', close, on)
  window.addEventListener(
    'scroll',
    (e) => {
      if (!root.contains(e.target) && e.target.contains?.(origin)) close()
    },
    on
  )
  return close
}

export function ask(
  title,
  detail,
  { field, value = '', ok = '确定', danger = false, signal, output = false, choices } = {}
) {
  if (signal?.aborted) return Promise.resolve(null)
  return new Promise((resolve) => {
    const dialog = element(
      'dialog',
      'rc-ui rc-project-dialog rc-ask' + (output ? ' rc-output' : ''),
      `<form method="dialog"><h2>${esc(title)}</h2><pre></pre>
 ${field ? '<input autocomplete="off" spellcheck="false" required autofocus>' : ''}
 <div class="rc-action-buttons">${output ? '' : '<button type="button" data-cancel ' + (field ? '' : 'autofocus') + '>取消</button>'}<button value="ok" class="${danger ? 'rc-danger' : 'rc-primary'}">${esc(output ? '关闭' : ok)}</button></div></form>`
    )
    const text = dialog.querySelector('pre')
    text.textContent = detail
    const input = dialog.querySelector('input')
    if (input) {
      input.placeholder = field
      input.setAttribute('aria-label', field)
      input.value = value
    }
    if (choices) {
      const primary = dialog.querySelector('button[value=ok]')
      for (const choice of choices) primary.before(element('button', 'rc-primary', esc(choice)))
      for (const button of dialog.querySelectorAll('.rc-primary')) button.value = button.textContent
      primary.remove()
    }
    const close = () => dialog.close()
    dialog.querySelector('[data-cancel]')?.addEventListener('click', close)
    dialog.onclose = () => {
      signal?.removeEventListener('abort', close)
      dialog.remove()
      resolve(
        signal?.aborted
          ? null
          : choices?.includes(dialog.returnValue)
            ? dialog.returnValue
            : dialog.returnValue === 'ok'
              ? input
                ? input.value.trim()
                : true
              : null
      )
    }
    signal?.addEventListener('abort', close, { once: true })
    document.body.append(dialog)
    dialog.showModal()
    input?.select()
  })
}
export const output = (title, text, signal) => ask(title, text || '没有差异或记录', { output: true, signal })

export function rangeSelection(rows, current, pivot, e, set) {
  const i = rows.indexOf(current),
    j = rows.indexOf(pivot)
  if (e.shiftKey && i !== -1 && j !== -1) {
    if (!e.metaKey && !e.ctrlKey) set.clear()
    for (const p of rows.slice(Math.min(i, j), Math.max(i, j) + 1)) set.add(p)
    return pivot
  }
  if (!e.metaKey && !e.ctrlKey) set.clear()
  if (set.has(current)) set.delete(current)
  else set.add(current)
  return current
}
