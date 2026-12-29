import { element, esc, flash, load, save, svg, projectGlyph } from './common.js'
import { updateCardTimes } from './dock-card.js'
import { collect, intro, card, timeline, layoutTimeline, listSheet } from './board-view.js'
import { workspaces, changes, gitCard, fileSheet } from './board-git.js'

const options = { code: '代码改动', time: '今日时间线', tight: '紧凑布局' }

// 不重建内容没变化的卡片，保留焦点、指针和正在播放的状态动效。
function patch(el, html) {
  if (el.source === html) return
  el.source = html
  el.innerHTML = html
  return true
}
export function workBoard(api, projects, wrapper, before, jump, localUser) {
  const entry = element(
    'div',
    'rc-ui rc-board-entry',
    `<button type="button" aria-pressed="false">${svg('board')}<b>工作看板</b><span hidden></span></button>`
  )
  before.before(entry)
  const button = entry.firstElementChild
  const count = button.lastElementChild
  const board = element(
    'section',
    'rc-ui rc-board',
    `<div class="space">
    <div class="heading"><strong>工作看板</strong>
    <button class="boardBack" data-do="back" aria-label="返回会话">${svg('back')}返回会话</button>
    <button class="tool end" data-list="search" aria-label="搜索会话" title="搜索会话">${svg('search')}</button>
    <button class="select" data-do="filter"><span class="cut"></span>${svg('down')}</button>
    <button class="action" data-do="custom" aria-label="自定义">${svg('sliders')}自定义</button></div>
    <div class="intro"></div><div class="grid">
    <section class="card inbox"></section><section class="card running"></section>
    <section class="card completed"></section><section class="card code"></section>
    </div><section class="card timecard"></section></div>
    <div class="pop" hidden></div>
    <div class="overlay" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rc-board-title">
    <div class="headline flex"><b id="rc-board-title"></b><button class="tool end" data-do="dismiss" aria-label="关闭">${svg('close')}</button></div>
    <label class="searchbox">${svg('search')}<input type="search"></label><div class="results"></div></div></div>`
  )
  board.setAttribute('aria-label', '工作看板')
  const $ = (s) => board.querySelector(s)
  const space = $('.space'),
    pop = $('.pop'),
    overlay = $('.overlay'),
    input = $('input'),
    sheet = $('.sheet')
  const timecard = $('.timecard')
  const axis = new ResizeObserver(() => layoutTimeline(timecard))
  const layout = { code: true, time: true, tight: false, ...load('board', {}) }
  const life = new AbortController()
  // 空集合表示全部项目。按项目键筛选，同名项目也可独立勾选。
  let scope = new Set(),
    active,
    fromBoard = false,
    opened = false,
    recent = false,
    menu = '',
    sheetKind = '',
    focus,
    scroll = 0
  let data, git, request, rootKey, timer, minute, opener, selectedFile, currentUser

  function filteredProjects() {
    const { items } = projects.list()
    if (!scope.size) return items
    const selected = items.filter((g) => scope.has(g.key))
    if (selected.length !== scope.size) scope = new Set(selected.map((g) => g.key))
    return selected.length ? selected : items
  }

  function menuContent() {
    if (!menu) return
    if (menu === 'filter') {
      const row = (key, label, icon, hint) =>
        `<button type="button" data-project="${esc(key)}" title="${esc(hint || label)}">${icon}<span class="cut">${esc(label)}</span>${svg('check', 'arrow')}</button>`
      patch(
        pop,
        row('', '全部项目', svg('board'), '清除项目筛选') +
          projects
            .list()
            .items.map((g) =>
              row(
                g.key,
                g.label,
                `<span class="rc-option-icon">${projectGlyph(projects.mark(g), true)}</span>`,
                g.representative.workspaceRoot
              )
            )
            .join('')
      )
      // 只更新勾选标记，避免重建列表后失去键盘焦点和滚动位置。
      for (const item of pop.querySelectorAll('[data-project]')) {
        const key = item.dataset.project
        const pressed = String(key ? scope.has(key) : !scope.size)
        if (item.getAttribute('aria-pressed') !== pressed) item.setAttribute('aria-pressed', pressed)
      }
    } else {
      patch(
        pop,
        '<div class="micro">看板布局</div>' +
          Object.entries(options)
            .filter(([key]) => key !== 'code' || scope.size === 1)
            .map(
              ([k, label]) =>
                `<label class="option">${label}<input type="checkbox" data-option="${k}" ${layout[k] ? 'checked' : ''}></label>`
            )
            .join('')
      )
    }
  }
  function toggleMenu(kind) {
    menu = menu === kind ? '' : kind
    pop.hidden = !menu
    for (const name of ['filter', 'custom'])
      $(`[data-do=${name}]`).setAttribute('aria-expanded', String(name === menu))
    menuContent()
    if (menu) pop.scrollTop = 0
  }
  function sheetContent() {
    if (!sheetKind) return
    const lists =
      sheetKind === 'search' ? collect(filteredProjects(), api, projects, new Date(), true).lists : data.lists
    const { label, html } =
      sheetKind === 'files'
        ? fileSheet(git, input.value, selectedFile)
        : listSheet(lists, sheetKind, input.value)
    $('#rc-board-title').textContent = label
    patch($('.results'), html)
    updateCardTimes(sheet)
  }
  function showSheet(kind, index) {
    selectedFile = index
    opener = document.activeElement
    sheetKind = kind
    overlay.hidden = false
    space.inert = true
    input.value = ''
    input.placeholder = kind === 'files' ? '搜索项目或文件' : '搜索项目、模型或会话'
    sheetContent()
    sheet.scrollTop = 0
    input.focus({ preventScroll: true })
    if (index != null) $('.results [aria-current=true]')?.scrollIntoView({ block: 'center' })
  }
  function dismiss() {
    sheetKind = ''
    overlay.hidden = true
    patch($('.results'), '')
    space.inert = false
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    opener = null
  }
  function stopGit() {
    request?.abort()
    git = request = rootKey = null
  }
  function updateGit(groups) {
    const roots = workspaces(groups, api)
    const key = JSON.stringify(roots.map((r) => [r.key, r.online, r.group.key]))
    if (key === rootKey) return
    stopGit()
    rootKey = key
    request = new AbortController()
    const { signal } = request
    patch($('.code'), gitCard())
    changes(roots, api, signal).then((result) => {
      if (signal.aborted) return
      git = result
      patch($('.code'), gitCard(git))
      if (sheetKind === 'files') sheetContent()
    })
  }
  function render() {
    if (!opened) return
    const groups = filteredProjects()
    const now = new Date()
    minute = Math.floor(+now / 60000)
    currentUser = globalThis.Clerk?.user
    data = collect(groups, api, projects, now)
    const label = !scope.size ? '全部项目' : scope.size === 1 ? groups[0].label : `已选 ${scope.size} 个项目`
    if ($('.select span').textContent !== label) $('.select span').textContent = label
    $('.select').title = scope.size ? groups.map((g) => g.label).join('、') : '筛选项目（可多选）'
    space.classList.toggle('tight', layout.tight)
    const showCode = scope.size === 1 && layout.code
    space.classList.toggle('no-code', !showCode)
    patch($('.intro'), intro(data, localUser))
    patch($('.inbox'), card(data.lists, 'pending'))
    patch($('.running'), card(data.lists, 'running'))
    patch($('.completed'), card(data.lists, 'done'))
    timecard.hidden = !layout.time
    if (layout.time && patch(timecard, timeline(data, recent))) {
      axis.disconnect()
      const ticks = timecard.querySelector('.ticks')
      if (ticks) axis.observe(ticks)
    }
    $('.code').hidden = !showCode
    if (showCode) updateGit(groups)
    else {
      stopGit()
      patch($('.code'), '')
      if (sheetKind === 'files') dismiss()
    }
    menuContent()
    if (sheetKind !== 'files') sheetContent()
    updateCardTimes(space)
  }
  function update(current) {
    const n = projects
      .list()
      .items.reduce(
        (total, { stats }) => total + stats.waiting.length + stats.error.length + stats.review.length,
        0
      )
    count.hidden = !n
    if (count.textContent !== String(n)) count.textContent = n
    const id = current && api.idOf(current)
    if (active !== id) {
      if (opened) close()
      active = id
    }
    if (!opened && id !== fromBoard) fromBoard = false
    const label = fromBoard && !opened ? '返回看板' : '工作看板'
    if (button.querySelector('b').textContent !== label) button.querySelector('b').textContent = label
    if (opened) render()
  }
  function open() {
    const inset = wrapper.querySelector('[data-slot="sidebar-inset"]')
    if (!inset) return flash('请先回到工作区')
    focus = document.activeElement
    if (!fromBoard) {
      scope.clear()
      recent = false
      scroll = 0
    }
    fromBoard = false
    button.querySelector('b').textContent = '工作看板'
    button.setAttribute('aria-pressed', 'true')
    button.title = '返回会话'
    inset.append(board)
    opened = true
    render()
    space.scrollTop = scroll
    $('.boardBack').focus({ preventScroll: true })
    timer = setInterval(() => {
      if (!board.isConnected) return close()
      if (minute !== Math.floor(Date.now() / 60000) || currentUser !== globalThis.Clerk?.user) render()
      else updateCardTimes(board)
    }, 1000)
  }
  function close() {
    if (!opened) return
    opened = false
    scroll = space.scrollTop
    clearInterval(timer)
    stopGit()
    if (menu) toggleMenu('')
    if (sheetKind) dismiss()
    board.remove()
    button.setAttribute('aria-pressed', 'false')
    button.title = '打开工作看板'
    if (focus?.isConnected) focus.focus({ preventScroll: true })
    data = focus = currentUser = null
  }
  async function follow(id) {
    close()
    fromBoard = id
    button.querySelector('b').textContent = '返回看板'
    if (id !== active) {
      await jump(id)
      if (!life.signal.aborted && fromBoard === id) update(api.snapshot().current)
    }
  }
  async function diff(i) {
    const row = git?.files[i]
    if (!row) return
    const { root, file } = row
    const matches = (ctx) => ctx && ctx.environmentId === root.environmentId && ctx.cwd === root.cwd
    const ctx = api.snapshot().context
    if (matches(ctx)) await follow(api.idOf(ctx))
    else if (root.thread) await follow(api.idOf(root.thread))
    else return flash('请先在这个工作目录中打开一个会话')
    const target = api.snapshot().context
    if (!matches(target)) return flash('工作目录已切换，未打开差异')
    api.openDiff(target, file)
  }
  button.onclick = () => (opened ? close() : open())
  board.onclick = (e) => {
    const b = e.target.closest('button')
    if (menu && !pop.contains(e.target) && !b?.matches('[data-do=filter],[data-do=custom]')) toggleMenu('')
    if (e.target === overlay) return dismiss()
    if (!b) return
    const d = b.dataset
    if (d.project != null) {
      if (!d.project) scope.clear()
      else if (scope.has(d.project)) scope.delete(d.project)
      else scope.add(d.project)
      space.scrollTop = 0
      render()
    } else if (d.task) follow(d.task)
    else if (d.bar != null) showSheet('files', Number(d.bar))
    else if (d.file != null) diff(Number(d.file))
    else if (d.list) showSheet(d.list)
    else
      switch (d.do) {
        case 'back':
          close()
          break
        case 'custom':
        case 'filter':
          toggleMenu(d.do)
          break
        case 'dismiss':
          dismiss()
          break
        case 'files':
          showSheet('files')
          break
        case 'refresh':
          stopGit()
          render()
          break
        case 'range':
          recent = !recent
          render()
          break
      }
  }
  const code = $('.code')
  code.onpointerover = (e) => {
    const bar = e.target.closest('[data-bar]')
    const delta = $('.delta')
    if (!bar || !delta) return
    delta.dataset.summary ??= delta.textContent
    delta.textContent = bar.title
  }
  code.onpointerout = (e) => {
    if (e.relatedTarget?.closest?.('[data-bar]')) return
    const delta = $('.delta')
    if (delta?.dataset.summary) delta.textContent = delta.dataset.summary
  }
  input.oninput = sheetContent
  pop.onchange = (e) => {
    const key = e.target.dataset.option
    if (!Object.hasOwn(options, key)) return
    layout[key] = e.target.checked
    save('board', layout)
    render()
    pop.querySelector(`[data-option=${key}]`)?.focus()
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        !opened ||
        e.isComposing ||
        e.key !== 'Escape' ||
        (!board.contains(e.target) && e.target !== document.body)
      )
        return
      e.stopPropagation()
      e.preventDefault()
      if (sheetKind) dismiss()
      else if (menu) {
        const k = menu
        toggleMenu('')
        $(`[data-do=${k}]`).focus()
      } else close()
    },
    { capture: true, signal: life.signal }
  )
  return {
    entry,
    update,
    close,
    destroy() {
      life.abort()
      axis.disconnect()
      close()
      entry.remove()
    },
  }
}
