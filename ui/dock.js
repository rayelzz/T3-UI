import { esc, svg, button, element, load, save, projectMark, projectGlyph, flash } from './common.js'
import { cardContent, updateCardTimes } from './dock-card.js'
import { dockMotion } from './dock-motion.js'
import { dockSort } from './dock-sort.js'
import { projectActions, projectDialog } from './project-actions.js'
import { chooseProjectImage, projectImages } from './project-image.js'

const kinds = ['error', 'waiting', 'review', 'running']
const positions = { side: '侧边', bottom: '底部', top: '顶部', composer: '输入框' }
const looks = { solid: '纯色', plain: '素色', gradient: '渐变', glass: '玻璃' }
const shortcut = /(mac|iphone|ipad)/i.test(navigator.platform)

function status(t) {
  const run = t.latestRun
  const unseen =
    run?.completedAt && !t.source?.latestRunQuiet && t.lastVisitedAt && Date.parse(run.completedAt) > Date.parse(t.lastVisitedAt)
  if (t.hasPendingApprovals || t.hasPendingUserInput || t.pendingSubagentRequest || t.pendingGuestMessageCount > 0)
    return 'waiting'
  if (unseen && run.status === 'failed') return 'error'
  if (run?.status === 'running' || ['running', 'waiting'].includes(t.runtime?.status) || t.remoteWorking)
    return 'running'
  if (t.hasActionableProposedPlan) return 'waiting'
  if (unseen && run.status === 'completed') return 'review'
  return ''
}
function attention(items) {
  const sorted = items
    .filter(
      (t) =>
        !t.archivedAt &&
        !t.deletedAt &&
        !t.delegatedFrom &&
        t.lineage?.relationshipToParent !== 'subagent' &&
        !t.snoozedUntil
    )
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const byStatus = { error: [], waiting: [], running: [], review: [] }
  for (const t of sorted) {
    const kind = status(t)
    if (kind) byStatus[kind].push(t)
  }
  const groups = kinds.map((k) => byStatus[k])
  const [error, waiting, review, running] = groups
  const important = groups.find((rows) => rows.length) ?? []
  const oldest = waiting
    .slice()
    .sort(
      (a, b) => Date.parse(a.pendingUserInputAt || a.updatedAt) - Date.parse(b.pendingUserInputAt || b.updatedAt)
    )
  return {
    error,
    threads: sorted,
    waiting: oldest,
    review,
    running,
    important,
    top: kinds[groups.indexOf(important)] || '',
    recent: sorted.find((t) => !t.settledAt) ?? sorted[0],
  }
}

function dock(api, wrapper, footer, actions) {
  const preferences = load('dock', {})
  const pref = {
    position:
      preferences.position === 'auto'
        ? 'composer'
        : Object.hasOwn(positions, preferences.position)
          ? preferences.position
          : 'side',
    look: Object.hasOwn(looks, preferences.look) ? preferences.look : 'solid',
    order: Array.isArray(preferences.order) ? preferences.order : [],
    labels: preferences.labels || {},
  }
  const host = element('div', 'rc-ui rc-dock')
  const palette = new Map()
  const bar = element('nav', 'rc-rail')
  bar.setAttribute('aria-label', '项目 Dock')
  const motion = dockMotion(bar)
  const handle = element('button', 'rc-handle')
  handle.type = 'button'
  handle.title = '打开项目 Dock'
  handle.setAttribute('aria-label', handle.title)
  // 新进入同一状态的项目沿用页面时间，避免圆点此起彼伏。
  handle.onanimationstart = (event) => {
    for (const animation of event.target.getAnimations({ subtree: true })) animation.startTime = 0
  }
  const card = element('div', 'rc-popup rc-card')
  const menu = element('div', 'rc-popup rc-menu')
  const gear = element('li', 'rc-ui rc-options', button('settings', 'gears', '侧栏设置'))
  const slot = footer.querySelector('[data-slot="sidebar-menu"]')
  if (!slot) throw Error('无法定位 T3 侧栏设置区')
  slot.append(gear)
  const anchor = element('div', 'rc-dock-anchor')
  anchor.append(bar, handle)
  host.append(anchor, menu, card)
  document.body.append(host)
  card.hidden = menu.hidden = bar.hidden = handle.hidden = true
  const life = new AbortController(),
    opt = { signal: life.signal }
  const images = projectImages(life.signal, actions.changed)
  const mark = (g) => ({ ...projectMark(g, pref, palette.get(g.key)), image: images.get(g.key) })
  let pos,
    composerWidth = innerWidth,
    items = [],
    tiles = [],
    dialog,
    lens,
    current = '',
    signature = '',
    showTimer,
    hideTimer,
    tipTimer,
    closeTimer,
    clockTimer,
    cardAnchor,
    cardHtml,
    sticky = false,
    clicked
  const floating = () => pos !== 'side'
  const fit = () => motion.fit(tiles, pos === 'composer' ? composerWidth : innerWidth - 40, pos === 'side')
  const find = (key) => items.find((g) => g.key === key)
  const projectFor = (el) => items[Number(el.dataset.index)]
  const tileSignature = () =>
    JSON.stringify(items.map((g) => [g.key, g.label, g.representative.projectIcon, images.get(g.key)]))
  function choose(el) {
    const g = projectFor(el)
    if (!g) return
    hide()
    clicked = g.key
    actions.project(g)
  }
  function lift() {
    motion.reset()
    lens?.update(current, true)
  }
  function drop(from, to) {
    lens?.update(current, false)
    if (from !== to) {
      items.splice(to, 0, items.splice(from, 1)[0])
      tiles.splice(to, 0, tiles.splice(from, 1)[0])
      // 移动 DOM 节点会重建玻璃组件。用同一份顺序更新布局、点击和快捷键，加号固定在最后。
      tiles.forEach((tile, i) => {
        tile.dataset.index = i
        tile.style.order = i - tiles.length
      })
      fit()
      set(
        'order',
        items.map((g) => g.key)
      )
    }
    if (!bar.matches(':hover')) leave()
  }
  const sort = dockSort(bar, lift, drop, choose)
  const set = (key, value) => {
    if (!save('dock', { ...pref, [key]: value }) && key === 'labels')
      throw Error('无法保存本机图标，请检查本地存储空间')
    pref[key] = value
    signature = key === 'order' ? tileSignature() : ''
    layout()
    paint()
    actions.changed()
  }
  function dismissCard() {
    clearTimeout(tipTimer)
    clearTimeout(closeTimer)
    clearInterval(clockTimer)
    cardAnchor = cardHtml = null
    if (!card.hidden && menu.hidden && !bar.matches(':hover')) motion.reset()
    card.hidden = true
  }
  function hide() {
    sort.cancel()
    dismissCard()
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
    sticky = false
    menu.hidden = true
    motion.reset()
    if (floating()) bar.hidden = true
    handle.setAttribute('aria-expanded', 'false')
  }
  function open(pin = false) {
    if (!floating()) return
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
    sticky = pin
    bar.hidden = false
    handle.setAttribute('aria-expanded', 'true')
    fit()
  }
  function leave() {
    clearTimeout(hideTimer)
    if (floating() && !sort.pressed && !sticky && menu.hidden) hideTimer = setTimeout(hide, 250)
  }
  function tile(g, i) {
    const icon = mark(g)
    return `<button class="rc-tile" data-index="${i}" style="--paint:${icon.color}" type="button"
      aria-label="${esc(g.label)}">${projectGlyph(icon)}</button>`
  }
  function updateTile(el, g) {
    const { error, waiting, review, running } = g.stats
    const badge = error.length ? '!' : waiting.length ? String(waiting.length) : null
    if (el.getAttribute('data-count') !== badge) {
      if (badge) el.dataset.count = badge
      else el.removeAttribute('data-count')
    }
    const pressed = String(g.key === current)
    if (pref.look === 'glass') {
      if (el.getAttribute('aria-checked') !== pressed) {
        el.setAttribute('role', 'radio')
        el.setAttribute('aria-checked', pressed)
        if (g.key === current) el.insertAdjacentHTML('afterbegin', '<span data-glass-highlight></span>')
        else el.querySelector('[data-glass-highlight]')?.remove()
      }
    } else if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed', pressed)
    if (el.dataset.running !== String(!!running.length)) el.dataset.running = !!running.length
    if (el.dataset.review !== String(!!review.length)) el.dataset.review = !!review.length
  }
  function paintDots() {
    if (!items.length) {
      if (!handle.firstElementChild?.matches('svg')) handle.innerHTML = svg('plus')
      return
    }
    // 只更新变化的格子，不让其他项目正在播放的动效重新开始。
    let count = 0
    function markDot(state, label = '') {
      const tag = label ? 'span' : 'i'
      let dot = handle.children[count++]
      if (dot?.localName !== tag) {
        const next = document.createElement(tag)
        if (dot) dot.replaceWith(next)
        else handle.append(next)
        dot = next
      }
      if (dot.dataset.status !== state) dot.dataset.status = state
      if (label && dot.textContent !== label) dot.textContent = label
    }
    const limit = (pos === 'composer' ? composerWidth < 260 : innerWidth < 600) ? 6 : 16
    for (const g of items.slice(0, limit)) markDot(g.stats.top)
    if (items.length > limit) {
      const rest = items.slice(limit)
      const top = kinds.find((k) => rest.some((g) => g.stats.top === k))
      markDot(top || '', '+' + rest.length)
    }
    while (handle.childElementCount > count) handle.lastElementChild.remove()
  }
  function layout() {
    const next = pref.position
    if (next === pos) return
    motion.reset()
    pos = next
    signature = ''
    wrapper.dataset.rcLayout = pos
    host.dataset.place = pos
    bar.style.cssText = ''
    bar.classList.remove('rc-overflow')
    hide()
    paint()
  }
  function paint() {
    const sorted = new Map(pref.order.map((k, i) => [k, i]))
    items.sort((a, b) => (sorted.get(a.key) ?? Infinity) - (sorted.get(b.key) ?? Infinity))
    const tray = floating()
    // 会话切换或状态更新只改属性，不卸载整排玻璃组件。
    const next = tileSignature()
    if (signature !== next) {
      sort.cancel()
      signature = next
      dismissCard()
      lens?.destroy()
      lens = undefined
      if (pref.look === 'glass') {
        bar.setAttribute('role', 'radiogroup')
        import('./glass.bundle.js').then(({ mountLens }) => {
          if (!host.isConnected || pref.look !== 'glass' || lens) return
          lens = mountLens(bar)
          lens.update(current, sort.dragging)
        }).catch(() => flash('玻璃组件加载失败，请重新同步前端'))
      } else bar.removeAttribute('role')
      host.dataset.look = pref.look
      bar.classList.toggle('rc-tray', tray)
      bar.innerHTML = items.map(tile).join('') + button('add', 'plus', '添加项目')
      tiles = [...bar.querySelectorAll('.rc-tile')]
      handle.hidden = !tray
      if (!tray) bar.hidden = false
      if (!bar.hidden) fit()
    }
    items.forEach((g, i) => updateTile(tiles[i], g))
    lens?.update(current, sort.dragging)
    if (tray) paintDots()
  }
  function update(data, top) {
    const preferred = api.scope().projectOrder
    const order = (key) => {
      const i = preferred.indexOf(key)
      return i < 0 ? Infinity : i
    }
    const map = new Map()
    for (const t of data.all) {
      const id = `${t.environmentId}:${t.projectId}`
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(t)
    }
    items = data.groups.map((g) => ({
      ...g,
      stats: attention(
        g.memberProjectRefs.flatMap((ref) => map.get(`${ref.environmentId}:${ref.projectId}`) || [])
      ),
    }))
    for (const g of items) if (!palette.has(g.key)) palette.set(g.key, palette.size)
    items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || order(a.key) - order(b.key))
    current = data.active?.key || ''
    host.style.setProperty('--rc-top', `${Math.max(top, 40)}px`)
    layout()
    paint()
    if (cardAnchor) showCard(cardAnchor)
  }
  function place(pop, el) {
    const r = el.getBoundingClientRect()
    const tile = bar.contains(el)
    const side = tile && pos === 'side'
    const left = side ? r.right + 8 : r.left + (r.width - pop.offsetWidth) / 2
    const top = side ? r.top : tile && pos === 'top' ? r.bottom + 8 : r.top - pop.offsetHeight - 8
    pop.style.left = `${Math.min(innerWidth - pop.offsetWidth - 8, Math.max(8, left))}px`
    pop.style.top = `${Math.min(innerHeight - pop.offsetHeight - 8, Math.max(8, top))}px`
  }
  function showCard(el) {
    if (!el.isConnected || !menu.hidden || sort.pressed || !el.offsetWidth) return
    const item = projectFor(el)
    if (!item) return
    const html = cardContent(item, mark(item), api.idOf)
    if (cardAnchor === el && html === cardHtml) return
    const scroll = cardAnchor === el ? card.querySelector('.rc-card-list').scrollTop : 0
    cardAnchor = el
    cardHtml = html
    card.innerHTML = html
    card.hidden = false
    card.querySelector('.rc-card-list').scrollTop = scroll
    updateCardTimes(card)
    clearInterval(clockTimer)
    clockTimer = setInterval(() => updateCardTimes(card), item.stats.running.length ? 1000 : 30000)
    place(card, el)
  }
  card.onclick = (e) => {
    const id = e.target.closest('[data-thread]')?.dataset.thread
    if (id) {
      hide()
      actions.thread(id)
    }
  }
  function settings() {
    if (!menu.hidden) {
      hide()
      return
    }
    hide()
    const picker = (key, labels) =>
      `<div class="rc-choices">${Object.entries(labels)
        .map(
          ([value, text]) =>
            `<button data-setting="${key}" data-value="${value}" aria-pressed="${pref[key] === value}">${text}</button>`
        )
        .join('')}</div>`
    menu.innerHTML = `<b>项目 Dock</b>${picker('position', positions)}<small>选择「输入框」后，悬停或点击聊天输入框上沿的圆点，向上展开项目。</small>
      <b>项目图块</b>${picker('look', looks)}
      <button data-rc="add">${svg('plus')}添加项目</button>
      <button data-rc="native">${svg('folder')}T3 项目菜单</button>
      <button data-rc="pause">${svg('side')}本次切回原侧栏</button>`
    menu.hidden = false
    place(menu, gear)
  }
  gear.onclick = settings
  function manage(group, action) {
    hide()
    if (!group || dialog?.open) return
    const saveImage = (blob) => images.set(group.key, blob)
    if (action === 'choose-image') {
      dialog = chooseProjectImage(group, saveImage, life.signal)
      return
    }
    if (action === 'restore-icon') {
      saveImage(null).catch((error) => flash(error.message))
      return
    }
    if (action !== 'name-icon' && action !== 'remove-project') return
    dialog = projectDialog(api, group, action, mark(group), pref.labels[group.key], async (text) => {
      const labels = { ...pref.labels }
      if (text) labels[group.key] = text
      else delete labels[group.key]
      set('labels', labels)
      if (images.get(group.key)) await saveImage(null)
    })
  }
  menu.onclick = (e) => {
    const el = e.target.closest('button')
    if (!el) return
    const { setting, value, rc } = el.dataset
    if (setting) {
      set(setting, value)
      hide()
      settings()
    } else if (rc === 'new') {
      const g = find(menu.dataset.key)
      hide()
      if (g) actions.newThread(g)
    } else if (rc === 'add') {
      hide()
      api.add()
    } else if (rc === 'native') {
      hide()
      actions.native()
    } else if (rc === 'pause') {
      hide()
      actions.pause()
    } else manage(find(menu.dataset.key), rc)
  }
  bar.oncontextmenu = (e) => {
    const el = e.target.closest('[data-index]')
    if (!el) return
    e.preventDefault()
    if (sort.pressed) return
    dismissCard()
    clearTimeout(hideTimer)
    const g = projectFor(el)
    menu.dataset.key = g.key
    menu.innerHTML = `<b>${esc(g.label)}</b><button data-rc="new">${svg('new')}新会话</button>${projectActions(g, mark(g))}`
    menu.hidden = false
    place(menu, el)
  }
  bar.onclick = (e) => {
    const el = e.target.closest('button')
    if (!el) return
    if (el.dataset.rc === 'add') {
      hide()
      api.add()
    } else if (el.dataset.index != null) choose(el)
  }
  bar.onpointerdown = (e) => {
    sort.start(e, tiles, pos === 'side')
    if (!sort.pressed) return
    clearTimeout(hideTimer)
    dismissCard()
    menu.hidden = true
  }
  bar.onpointerover = (e) => {
    const el = e.target.closest('[data-index]')
    if (sort.pressed || !el || el.contains(e.relatedTarget) || e.pointerType !== 'mouse') return
    clearTimeout(closeTimer)
    if (el === cardAnchor) return
    if (projectFor(el)?.key === clicked) return dismissCard()
    clicked = null
    if (cardAnchor) showCard(el)
    else tipTimer = setTimeout(() => showCard(el), 300)
  }
  bar.onpointerout = (e) => {
    const el = e.target.closest('[data-index]')
    if (!el || el.contains(e.relatedTarget)) return
    clearTimeout(tipTimer)
    closeTimer = setTimeout(dismissCard, 250)
  }
  card.onpointerenter = () => {
    clearTimeout(closeTimer)
    clearTimeout(hideTimer)
  }
  card.onpointerleave = () => {
    closeTimer = setTimeout(dismissCard, 250)
    leave()
  }
  handle.onpointerenter = (e) => {
    if (e.pointerType !== 'mouse') return
    clearTimeout(hideTimer)
    if (bar.hidden) showTimer = setTimeout(() => open(), 120)
    else sticky = false
  }
  handle.onpointerleave = () => {
    clearTimeout(showTimer)
    leave()
  }
  handle.onpointerdown = () => clearTimeout(showTimer)
  handle.onclick = () => (bar.hidden ? open() : hide())
  bar.onpointerenter = () => {
    clearTimeout(hideTimer)
    sticky = false
  }
  bar.onpointermove = (e) => {
    if (sort.pressed) {
      sort.move(e)
      if (sort.sliding) motion.move(e)
      return
    }
    if (menu.hidden && e.pointerType === 'mouse') motion.move(e)
  }
  bar.onpointerleave = () => {
    if (sort.pressed) return
    clicked = null
    if (menu.hidden && card.hidden) motion.reset()
    leave()
  }
  bar.onwheel = (e) => {
    if (bar.classList.contains('rc-overflow') && bar.scrollWidth > bar.clientWidth) {
      e.preventDefault()
      bar.scrollLeft += e.deltaY + e.deltaX
    }
  }
  window.addEventListener('blur', sort.cancel, opt)
  window.addEventListener('blur', motion.reset, opt)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!host.contains(e.target) && !gear.contains(e.target)) hide()
    },
    { ...opt, capture: true }
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (dialog?.open) return
      if (e.key === 'Escape' && sort.pressed) {
        sort.cancel()
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (e.key === 'Escape' && (!menu.hidden || !card.hidden || (floating() && !bar.hidden))) {
        if (!menu.hidden) {
          menu.hidden = true
          if (!bar.matches(':hover')) motion.reset()
          sticky = true
        } else hide()
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !e.altKey ||
        e.metaKey !== shortcut ||
        e.shiftKey ||
        e.ctrlKey ||
        e.target.closest('input,textarea,select,[contenteditable="true"],[role=textbox],.xterm,[role=dialog]')
      )
        return
      if (e.code === 'Digit0' && floating()) {
        bar.hidden ? open(true) : hide()
      } else if (/^Digit[1-9]$/.test(e.code) && items[+e.code.at(-1) - 1]) {
        hide()
        actions.project(items[+e.code.at(-1) - 1])
      } else if (e.code === 'ArrowDown') {
        const waiting = items.flatMap((g) => g.stats.waiting)
        if (!waiting.length) return
        const now = api.snapshot().current
        hide()
        actions.thread(
          api.idOf(
            waiting[(waiting.findIndex((t) => now && api.idOf(t) === api.idOf(now)) + 1) % waiting.length]
          )
        )
      } else return
      e.preventDefault()
      e.stopPropagation()
    },
    { ...opt, capture: true }
  )
  // 分屏和侧栏拖动会改变输入框的宽度。仅在尺寸变化时重新计算项目数量和放大范围。
  const observer = new ResizeObserver(([entry]) => {
    if (pos !== 'composer' || !entry.contentRect.width) return
    composerWidth = Math.floor(entry.contentRect.width)
    paintDots()
    if (!bar.hidden && !sort.pressed) fit()
  })
  observer.observe(anchor)
  window.addEventListener(
    'resize',
    () => {
      hide()
      paint()
    },
    opt
  )
  return {
    update,
    mark,
    manage,
    list: () => ({ items, current }),
    select: (keys) => actions.project(items.find((g) => keys.includes(g.key))),
    destroy() {
      life.abort()
      observer.disconnect()
      hide()
      lens?.destroy()
      dialog?.remove()
      host.remove()
      gear.remove()
      delete wrapper.dataset.rcLayout
    },
  }
}
export { dock }
