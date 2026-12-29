import { workBoard } from './board.js'
import { connect } from './adapter.js'
import { workspace } from './workspace.js'
import { dock } from './dock.js'
import { projectPicker } from './project-picker.js'
import { load,save,element, svg, flash } from './common.js'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const selector = '[data-app-sidebar][data-slot="sidebar-container"]'

function attach(api, side, disable, localUser) {
  const wrapper = side.closest('[data-slot="sidebar-wrapper"]')
  const footer = side.querySelector('[data-slot="sidebar-footer"]')
  const content = side.querySelector('[data-slot="sidebar-content"]')
  const viewport = content?.closest('[data-slot="scroll-area-viewport"]')?.parentElement
  const input = side.querySelector('input[data-slot="input"][type=search]')
  const group = input?.closest('[data-slot="sidebar-group"]')
  const picker = group?.querySelector('button[data-slot="combobox-trigger"]')
  const newButton = group?.querySelector('button[data-slot="sidebar-menu-button"]')
  const body = footer?.parentElement
  if (
    !wrapper ||
    !input ||
    !picker ||
    !newButton ||
    !body ||
    !viewport ||
    viewport.parentElement !== body ||
    !footer.querySelector('[data-slot="sidebar-menu"]')
  )
    return
  const searchWrap = input.closest('[data-slot="input-control"]')?.parentElement
  if (
    !searchWrap ||
    picker.parentElement !== newButton.parentElement ||
    searchWrap.parentElement !== picker.parentElement.parentElement
  )
    return
  const controls = picker.parentElement
  const title = element('button', 'rc-ui rc-title rc-project')
  const toggle = element('button', 'rc-icon', svg('search'))
  toggle.type = 'button'
  toggle.setAttribute('aria-label', '搜索会话')
  toggle.title = '搜索会话'
  const life = new AbortController(),
    opt = { signal: life.signal }
  const last = new Map()
  let data,
    work,
    board,
    projects,
    closePicker,
    stop,
    frameId,
    disposed,
    changing = false,
    queued,
    lastScope,
    previousScope,
    openedFolder,
    lastProject,
    pickerScope
  function search(on) {
    group.classList.toggle('rc-searching', on)
    toggle.setAttribute('aria-pressed', String(on))
    if (on) {
      work?.showThreads()
      input.focus()
    } else if (input.value) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
  function scopeTo(g) {
    const before = api.scope().sidebarProjectScopeKeys
    if (!g || (before.length === 1 && before[0] === g.key)) return
    if (!lastScope || lastScope !== before[0] || before.length !== 1) previousScope = before
    lastScope = g.key
    api.scopeTo(g)
  }
  function restoreFolder() {
    if (!openedFolder) return
    const ui = api.scope()
    if (ui.projectExpandedById[openedFolder] === true) ui.setProjectExpanded(openedFolder, false)
    openedFolder = null
  }
  function restoreScope() {
    restoreFolder()
    const keys = api.scope().sidebarProjectScopeKeys
    if (previousScope && lastScope && keys.length === 1 && keys[0] === lastScope) {
      api.scope().setSidebarProjectScopeKeys(previousScope)
      previousScope = lastScope = null
    }
  }
  window.addEventListener('beforeunload', restoreScope, { ...opt, capture: true })
  function finishSwitch() {
    changing = false
    const next = queued
    queued = null
    if (disposed) return
    if (next) go(next.g, next.t)
    else schedule()
  }
  async function startThread(g) {
    if (!g || changing || disposed) return
    board?.close()
    changing = true
    try {
      search(false)
      work?.showThreads()
      scopeTo(g)
      await frame()
      await frame()
      if (queued || disposed) return
      if (!newButton.isConnected || newButton.disabled || api.scope().sidebarProjectScopeKeys[0] !== g.key) {
        flash('项目还没准备好，请稍后重试')
        return
      }
      // 分组模式的顶栏按钮会再问一次项目。优先走 T3 为这个项目提供的加号。
      const row = CSS.escape('folder:' + g.key)
      const add = content.querySelector(`button[data-sidebar-action-for="${row}"]:has(.lucide-plus)`)
      if (add && !add.disabled) add.click()
      else newButton.click()
    } finally {
      finishSwitch()
    }
  }
  async function go(g, t) {
    if (!g || disposed) return
    board?.close()
    // 导航未完成时只保留最后一次选择，避免吞掉连点，也不逐个打开中间项目。
    if (changing) {
      queued = { g, t }
      return
    }
    if (!t) return startThread(g)
    changing = true
    search(false)
    try {
      await api.navigate(t)
      if (disposed || queued) return
      const now = api.snapshot()
      if (now.active?.key === g.key) scopeTo(g)
    } catch {
      if (!queued) flash('无法打开该会话，请从 T3 项目菜单重试')
    } finally {
      finishSwitch()
    }
  }
  function switchProject(g) {
    if (!g) return
    const remembered = last.get(g.key)
    const rows = data.all.filter((t) => api.memberOf(g, t))
    const prior = rows.find((t) => api.idOf(t) === remembered?.id && !t.archivedAt && !t.deletedAt)
    const draft = g.memberProjectRefs.map(api.draft).find((t) => t && t.draftId === remembered?.draftId)
    const priority = g.stats.important
    const t =
      g.stats.waiting.length && g.stats.top === 'waiting'
        ? g.stats.waiting[0]
        : priority.find((x) => api.idOf(x) === remembered?.id) || priority[0] || draft || prior || g.stats.recent
    go(g, t)
  }
  function jump(id) {
    const t = data.all.find((t) => api.idOf(t) === id)
    if (t)
      return go(
        data.groups.find((g) => api.memberOf(g, t)),
        t
      )
  }
  function nativeMenu() {
    group.classList.add('rc-show-picker')
    pickerScope = api.scope().sidebarProjectScopeKeys
    picker.click()
  }
  function endPicker() {
    if (picker.getAttribute('aria-expanded') === 'true' || !pickerScope) return
    const before = pickerScope
    pickerScope = null
    group.classList.remove('rc-show-picker')
    const keys = api.scope().sidebarProjectScopeKeys
    if (before === keys || !keys.length || keys.includes(data?.active?.key)) return
    projects.select(keys)
  }
  function skip(item, hidden) {
    item.toggleAttribute('data-rc-skip', hidden)
    // T3 的上下键遍历会跳过 inert 行，单独隐藏样式仍会让焦点走到其他项目。
    if (hidden && !item.inert) {
      item.inert = true
      item.dataset.rcInert = ''
    }
    if (!hidden && item.hasAttribute('data-rc-inert')) {
      item.inert = false
      delete item.dataset.rcInert
    }
  }
  function highlight() {
    if (!CSS.highlights) return
    CSS.highlights.delete('rcode-title')
    const query = input.value.trim().toLowerCase()
    if (!query) return
    const ranges = []
    for (const title of content.querySelectorAll(
      '#sidebar-thread-search-results [role=option] .truncate.font-medium'
    )) {
      const text = title.firstChild
      if (text?.nodeType !== Node.TEXT_NODE) continue
      const offset = text.data.toLowerCase().indexOf(query)
      if (offset < 0 || offset + query.length > text.length) continue
      const range = new Range()
      range.setStart(text, offset)
      range.setEnd(text, offset + query.length)
      ranges.push(range)
    }
    if (ranges.length) CSS.highlights.set('rcode-title', new Highlight(...ranges))
  }
  function filter() {
    if (!data || disposed) return
    const active = data.active
    if (openedFolder && openedFolder !== active?.key) restoreFolder()
    // 原会话行留在原处，保留拖放、菜单、提醒和搜索。只隐藏其他项目的行。
    const shown = active ? [active] : data.groups
    const allowed = new Set(data.all.filter((t) => shown.some((g) => api.memberOf(g, t))).map(api.idOf))
    const folders = new Set(shown.map((g) => 'folder:' + g.key))
    for (const item of content.querySelectorAll('li')) {
      const key = item.dataset.threadItem
      const row = item.firstElementChild
      const id = row?.dataset.sidebarRow
      let hidden = false
      if (key) hidden = !allowed.has(key)
      else if (id?.startsWith('draft:')) {
        const draft = api.draftById(id.slice(6))
        hidden = !draft || !shown.some((g) => api.memberOf(g, draft))
      } else if (row?.dataset.sidebarParent?.startsWith('folder:')) {
        hidden = !folders.has(row.dataset.sidebarParent)
      } else if (id?.startsWith('folder:')) {
        // 折叠时 T3 只挂载当前会话。临时展开这个项目，让顶部「会话」统一控制折叠。
        const collapsed = row.getAttribute('aria-expanded') === 'false'
        if (active && folders.has(id) && collapsed && !openedFolder) {
          const ui = api.scope()
          if (ui.setProjectExpanded && ui.projectExpandedById) {
            openedFolder = active.key
            ui.setProjectExpanded(active.key, true)
          }
        }
        hidden = !folders.has(id) || (!!active && (!collapsed || openedFolder === active.key))
      }
      skip(item, hidden)
    }
  }
  function sync() {
    frameId = 0
    if (disposed) return
    try {
      const next = api.snapshot()
      // 路由过渡时 T3 会短暂清空当前会话。等目标确定后再一次切换，操作仍由 currentContext 校验。
      if (next.navigating) return
      data = next
      if (data.active && data.current) {
        // T3 会还原草稿，却可能仍保留上次另一项目的筛选。仅在切换时修正冲突。
        if (lastProject !== data.active.key) {
          const keys = api.scope().sidebarProjectScopeKeys
          if (keys.length && !keys.includes(data.active.key)) scopeTo(data.active)
          if (lastProject) search(false)
          lastProject = data.active.key
          save('recentProjects',[lastProject,...load('recentProjects',[]).filter(k=>k!==lastProject)].slice(0,12))
        }
        const t = data.current
        last.set(data.active.key, t.draftId ? { draftId: t.draftId } : { id: api.idOf(t) })
      }
      projects.update(data, board.entry.getBoundingClientRect().top)
      board.update(data.current)
      work.update({ ...data, mark: data.active && projects.mark(data.active) })
      filter()
    } catch (error) {
      disable(error)
    }
  }
  function schedule() {
    if (!disposed && !frameId) frameId = requestAnimationFrame(sync)
  }
  toggle.onclick = () => {
    const on = !group.classList.contains('rc-searching')
    if (on) scopeTo(data.active)
    search(on)
  }
  input.addEventListener(
    'focus',
    () => {
      work?.showThreads()
      group.classList.add('rc-searching')
      toggle.setAttribute('aria-pressed', 'true')
    },
    opt
  )
  input.addEventListener(
    'keydown',
    (e) => {
      if (!e.isComposing && e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        search(false)
        toggle.focus()
      }
    },
    opt
  )
  newButton.addEventListener(
    'click',
    (e) => {
      if (changing || !data?.active || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return
      e.preventDefault()
      e.stopPropagation()
      startThread(data.active)
    },
    { ...opt, capture: true }
  )
  const observer = new MutationObserver((entries) => {
    if (entries.some((entry) => entry.target === picker)) endPicker()
    filter()
    highlight()
  })
  function destroy() {
    if (disposed) return
    disposed = true
    life.abort()
    observer.disconnect()
    stop?.()
    cancelAnimationFrame(frameId)
    CSS.highlights?.delete('rcode-title')
    closePicker?.()
    board?.destroy()
    projects?.destroy()
    work?.destroy()
    title.remove()
    toggle.remove()
    body.classList.remove('rc-body')
    viewport.classList.remove('rc-scroll')
    searchWrap.classList.remove('rc-native-search')
    controls.classList.remove('rc-actions', 'rc-tools')
    group.classList.remove('rc-header', 'rc-searching', 'rc-show-picker')
    for (const li of content.querySelectorAll('[data-rc-skip]')) skip(li, false)
    restoreScope()
  }
  try {
    body.classList.add('rc-body')
    viewport.classList.add('rc-scroll')
    searchWrap.classList.add('rc-native-search')
    searchWrap.before(title)
    controls.classList.add('rc-tools', 'rc-actions')
    controls.insertBefore(toggle, newButton)
    group.classList.add('rc-header')
    search(!!input.value)
    work = workspace(api, body, footer, viewport, title, schedule)
    if (input.value) work.showThreads()
    projects = dock(api, wrapper, footer, {
      project: switchProject,
      newThread: startThread,
      thread: jump,
      native: nativeMenu,
      pause: disable,
      changed: schedule,
    })
    board = workBoard(api, projects, wrapper, group.parentElement, jump, localUser)
    const openInWorkspace = [
      '[data-sidebar-row]',
      '[data-thread-item]',
      '#sidebar-thread-search-results [role=option]',
      '.rc-item[data-path]:not([data-rc=folder])',
      '.rc-item[data-line]',
      '.rc-actions button',
    ].join(',')
    body.addEventListener(
      'click',
      (event) => {
        if (event.target.closest(openInWorkspace)) board.close()
      },
      { ...opt, capture: true }
    )
    closePicker = projectPicker(api, [title, work.projectButton], projects)
    observer.observe(content, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-expanded', 'data-thread-item', 'data-sidebar-row'],
    })
    observer.observe(picker, { attributes: true, attributeFilter: ['aria-expanded'] })
    stop = api.watch(schedule, work.prepare)
    schedule()
    return {
      side,
      alive: () =>
        side.isConnected && content.isConnected && input.isConnected && toggle.isConnected && footer.isConnected,
      destroy,
    }
  } catch (error) {
    destroy()
    throw error
  }
}

async function mount(modules, localUser) {
  if (!document.querySelector(selector)) {
    await new Promise((resolve) => {
      const ready = new MutationObserver(() => {
        if (document.querySelector(selector)) {
          ready.disconnect()
          resolve()
        }
      })
      ready.observe(document.getElementById('root'), { childList: true, subtree: true })
    })
  }
  const api = await connect(modules)
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = new URL('./sidebar.css', import.meta.url).href
  await new Promise((resolve, reject) => {
    css.onload = resolve
    css.onerror = () => reject(Error('侧栏样式无法加载'))
    document.head.append(css)
  })
  let active
  function disable(error) {
    observer.disconnect()
    active?.destroy()
    if (error) console.warn('T3 UI 侧栏已退出，恢复 T3 布局。', error)
    flash(error ? '侧栏不兼容，已恢复原布局' : '已恢复原侧栏，重新加载可启用')
    setTimeout(() => css.remove(), 3600)
  }
  function scan() {
    if (active?.alive()) return
    active?.destroy()
    active = null
    const side = document.querySelector(selector)
    if (side) {
      try {
        active = attach(api, side, disable, localUser)
      } catch (error) {
        disable(error)
      }
    }
  }
  const observer = new MutationObserver(scan)
  observer.observe(document.getElementById('root'), { subtree: true, childList: true })
  scan()
}
export { mount }
