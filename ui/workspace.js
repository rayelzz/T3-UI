import { element, button, svg, esc, flash, projectGlyph } from './common.js'
import { filePane } from './file-pane.js'
import { newEntry } from './new-entry.js'
import { sections } from './sections.js'
import { fileOutline } from './outline.js'
import { branchPicker } from './branch-picker.js'
import { fileMenu } from './file-menu.js'
import { changePanel } from './change-panel.js'

const base = (path) => path.split('/').pop()
const parent = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
const hint = (text) => `<div class="rc-hint" role="status">${esc(text)}</div>`
const safePath = (path) =>
  typeof path === 'string' &&
  path &&
  !path.startsWith('/') &&
  !path.split('/').some((part) => !part || part === '.' || part === '..')
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

// 部分 T3 版本只返回改动明细，没有 filesDigest。
function changesDiffer(previous, next) {
  if (previous === next) return false
  if (previous?.filesDigest != null || next?.filesDigest != null)
    return previous?.filesDigest !== next?.filesDigest
  const a = previous?.files ?? []
  const b = next?.files ?? []
  return (
    a.length !== b.length ||
    a.some(
      (file, i) =>
        file.path !== b[i].path || file.insertions !== b[i].insertions || file.deletions !== b[i].deletions
    )
  )
}

function workspace(api, body, footer, viewport, title, schedule) {
  const layout = filePane(body.closest('[data-slot="sidebar-wrapper"]'))
  const panel = element(
    'section',
    'rc-ui rc-workspace',
    `
    <div class="rc-bar">
      <button type="button" class="rc-project"></button>
      <button type="button" class="rc-branch" hidden>${svg('git')}<span></span>${svg('down')}</button>
      <div class="rc-tools" role="group" aria-label="工作目录工具">
        ${button('files', 'files', '文件')}${button('search', 'search', '搜索文件')}${button('git', 'git', '改动')}
        <span class="rc-divider"></span>
        ${button('new-file', 'filePlus', '新建文件')}${button('new-folder', 'folderPlus', '新建文件夹')}
        ${button('refresh', 'refresh', '刷新')}${button('fold', 'fold', '折叠所有目录')}${button('reveal', 'target', '定位当前文件')}
      </div>
    </div>
    <div class="rc-files-content">
      <label class="rc-find" hidden>${svg('search')}<input type="search" placeholder="搜索文件名或内容" aria-label="搜索文件名或内容" maxlength="256"></label>
      <div class="rc-list" aria-label="工作目录"></div>
    </div>`
  )
  body.insertBefore(panel, footer)
  const $ = (s) => panel.querySelector(s)
  const list = $('.rc-list'),
    input = $('input'),
    label = $('.rc-project')
  const outline = fileOutline(api, panel, fileIcon)
  const gitPanel = changePanel(api, list, fileIcon)
  const panes = sections(title, viewport, panel, outline.section, outline.show)
  const branches = branchPicker(
    api,
    panel,
    () => {
      panes.showFiles()
      selectMode('git')
    },
    (action) => {
      if (mode === 'git') gitPanel.refresh()
      else if (action !== 'push' && action !== 'fetch') refresh()
    }
  )
  let mode = 'files',
    ctx = null,
    snapshot,
    meta,
    activeFile
  let picked, pending
  const creator = newEntry(api, list, fileIcon, (path, folder) => {
    picked = folder ? path : parent(path)
    for (let dir = picked; dir; dir = parent(dir)) view().open.add(dir)
    tree = new Map()
    reveal = path
    if (mode === 'files') draw()
    if (!folder) api.open(ctx, path)
  })
  let abort = new AbortController(),
    gitOff,
    tree = new Map(),
    searchJob,
    timer,
    reveal,
    scrollTo
  const cache = new Map()
  const view = () => cache.get(ctx.folder)
  const menu = fileMenu(api, fileIcon, (path, next) => {
    const target = ctx
    const { open } = view()
    for (const dir of [...open]) {
      if (dir !== path && !dir.startsWith(path + '/')) continue
      open.delete(dir)
      if (next) open.add(next + dir.slice(path.length))
    }
    if (picked === path || picked?.startsWith(path + '/')) picked = next || parent(path)
    // 丢弃旧路径下的缓存，并让已发出的目录请求失效。
    tree = new Map([...tree].filter(([dir, item]) => !item.loading && dir !== path && !dir.startsWith(path + '/')))
    if (mode === 'files') {
      reveal = next
      refresh()
      draw()
    } else if (mode === 'search') search()
    api.branches.refreshStatus(target).catch((err) => {
      if (api.currentContext(target)) flash(err.message)
    })
  })
  function contextMenu(event) {
    const row = event.target.closest('button[data-rc=file],button[data-rc=folder]')
    if (!row || !safePath(row.dataset.path) || !api.currentContext(ctx)) return
    creator.close()
    menu.open(event, ctx, row, abort.signal)
  }
  list.oncontextmenu = contextMenu
  list.onkeydown = (event) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) contextMenu(event)
  }
  const ctl = (name) => $(`[data-rc="${name}"]`)
  let ignorePath, stopIgnore
  function syncFile() {
    const file = api.fileOpen(ctx) && activeFile
    layout.update(ctx, file)
    outline.update(ctx, file)
    const path = file && base(file) === '.gitignore' ? file : null
    if (ignorePath === path) return
    stopIgnore?.()
    ignorePath = path
    let previous
    stopIgnore =
      path &&
      api.observeFile(
        ctx,
        path,
        (result) => {
          if (!result) return
          if (previous !== undefined && result.contents !== previous) refresh()
          previous = result.contents
        },
        { savedOnly: true }
      )
  }
  let lastHeading
  function bar(gitChanged = false) {
    syncFile()
    const { project, active, current, mark } = snapshot
    const name = project?.title || active?.label
    branches.update(ctx, meta, current)
    const heading = mark
      ? `${projectGlyph(mark, true)}<b>${esc(name)}</b>${svg('down')}`
      : `选择项目${svg('down')}`
    // Git 和文件状态刷新时，保留当前图标，避免重启玻璃动画。
    if (heading !== lastHeading) {
      label.innerHTML = title.innerHTML = heading
      lastHeading = heading
    }
    label.title = title.title = [name, ctx?.cwd, '切换或添加项目'].filter(Boolean).join(' · ')
    for (const action of ['files', 'search', 'git'])
      ctl(action).setAttribute('aria-pressed', String(mode === action))
    ctl('git').classList.toggle('rc-pip', !!meta?.hasWorkingTreeChanges)
    ctl('git').disabled = !ctx
    ctl('new-file').disabled = ctl('new-folder').disabled = ctl('refresh').disabled = !ctx
    ctl('fold').disabled = !ctx || mode !== 'files'
    ctl('reveal').disabled = !ctx || !activeFile
    $('.rc-find').hidden = mode !== 'search' || !ctx
    list.hidden = mode === 'git' && !!ctx
    gitPanel.update(list.hidden ? ctx : null, meta, gitChanged)
  }

  // Git 给的是仓库相对路径。项目位于子目录时，目录树只能标记项目内的文件。
  function changes() {
    const work = meta?.workingTree
    if (!work?.files || !ctx) return []
    const repo = work.rootPath?.replace(/\/+$/, '') || ctx.cwd
    const dir = ctx.cwd.replace(/\/+$/, '')
    const prefix = dir.startsWith(repo + '/') ? dir.slice(repo.length + 1) + '/' : ''
    return work.files
      .filter((f) => safePath(f.path) && f.path.startsWith(prefix))
      .map((f) => ({ ...f, relative: f.path.slice(prefix.length) }))
  }
  function fileIcon(path) {
    const icon = api.fileIcon(path)
    if (!icon) return svg('file')
    const color = icon.colors ? `style="color:light-dark(${icon.colors.join(',')})"` : ''
    return `<svg aria-hidden="true" class="rc-file-icon" viewBox="0 0 16 16" ${color}><use href="#${esc(icon.name)}"/></svg>`
  }
  function fileRow(path, action, detail = '', line = 0) {
    return `<button type="button" class="rc-item" data-rc="${action}" data-path="${esc(path)}" data-line="${line}" title="${esc(path)}">
      ${fileIcon(path)}<span class="rc-name">${esc(base(path))}</span>${detail}</button>`
  }
  function snippet(m, query) {
    const text = m.lineContent.trim()
    const offset = text.toLowerCase().indexOf(query.toLowerCase())
    const start = Math.max(0, offset - 3)
    return (start ? '…' : '') + text.slice(start, start + 140)
  }
  function children(dir, depth, modified, parentIgnored = false) {
    const branch = tree.get(dir)
    if (!branch) {
      loadDir(dir)
      return hint('正在读取…')
    }
    if (branch.stale) loadDir(dir, true)
    if (branch.loading && !branch.entries) return hint('正在读取…')
    if (branch.error)
      return `<button type="button" class="rc-item" data-rc="retry" data-path="${esc(dir)}">读取失败，点此重试</button>`
    if (!branch.entries.length) return hint('空文件夹')
    const result = branch.entries
      .map((entry) => {
        const path = entry.path,
          folder = entry.kind === 'directory',
          expanded = folder && view().open.has(path)
        // 和 T3 原生树一样，子项继承被忽略目录的状态。
        const ignored = parentIgnored || entry.ignored === true
        const changed = modified.has(path)
        return (
          `<button type="button" class="rc-item rc-node" style="--level:${depth}" title="${esc(path)}" data-rc="${folder ? 'folder' : 'file'}"
        ${ignored ? 'data-ignored aria-description="Git 已忽略"' : ''}
        data-path="${esc(path)}" ${folder ? `aria-expanded="${expanded}"` : `aria-current="${activeFile === path}"`}>
        ${folder ? svg(expanded ? 'down' : 'right', 'rc-arrow') + svg('folder') : '<span class="rc-arrow"></span>' + fileIcon(path)}
        <span class="rc-name">${esc(base(path))}</span>${changed ? '<i class="rc-changed"></i>' : ''}</button>` +
          (expanded ? children(path, depth + 1, modified, ignored) : '')
        )
      })
      .join('')
    return result + (branch.truncated ? hint('目录较大，更多文件请用搜索查找') : '')
  }
  function directory(dir, result) {
    const entries = result.entries.filter((e) => safePath(e.path) && parent(e.path) === dir)
    entries.sort(
      (a, b) => Number(b.kind === 'directory') - Number(a.kind === 'directory') || collator.compare(a.path, b.path)
    )
    return { entries, truncated: result.truncated }
  }
  function prepare(folder, load) {
    clearTimeout(pending?.timer)
    pending?.controller.abort()
    pending = null
    if (mode !== 'files' || ctx?.folder === folder || cache.get(folder)?.tree?.has('')) return
    const request = { folder, controller: new AbortController() }
    pending = request
    request.promise = load(request.controller.signal).catch(() => null)
    request.promise.then((result) => {
      request.result = result
      if (pending === request && request.timer) schedule()
    })
  }
  async function loadDir(dir, refresh = false, inflight) {
    const target = tree
    const signal = abort.signal
    const previous = tree.get(dir)
    if (previous?.loading) return
    if (refresh && previous?.entries) previous.loading = true
    else tree.set(dir, { loading: true })
    try {
      const result = await (inflight || api.list(ctx, dir, signal))
      if (signal.aborted || target !== tree) return
      if (!result) throw Error('无法读取目录')
      const branch = directory(dir, result)
      const { entries } = branch
      tree.set(dir, branch)
      if (
        previous?.truncated === result.truncated &&
        previous?.entries?.length === entries.length &&
        entries.every((entry, i) => {
          const old = previous.entries[i]
          return entry.path === old.path && entry.kind === old.kind && entry.ignored === old.ignored
        })
      )
        return
      // 外部删除文件后，T3 的编辑器仍可能保留上一次的内容。
      if (
        activeFile &&
        parent(activeFile) === dir &&
        !branch.truncated &&
        api.fileOpen(ctx) &&
        previous?.entries?.some((entry) => entry.path === activeFile) &&
        !entries.some((entry) => entry.path === activeFile && entry.kind === 'file')
      )
        flash(`「${base(activeFile)}」已移出当前目录，标签页可能仍显示上次的内容`)
    } catch {
      if (signal.aborted || target !== tree) return
      tree.set(dir, { error: true })
    }
    if (mode === 'files') draw()
  }
  function refresh() {
    if (!ctx || mode !== 'files') return
    const open = view().open
    for (const [dir, branch] of tree) {
      // 被折叠的目录留到再次展开时刷新，避免沿用旧的忽略状态。
      let path = dir
      while (path && open.has(path)) path = parent(path)
      if (path) branch.stale = true
      else loadDir(dir, true)
    }
  }
  function saveTree() {
    if (ctx && mode === 'files') view().scroll = scrollTo ?? list.scrollTop
  }
  function draw() {
    if (!ctx) {
      list.innerHTML = hint(
        !snapshot.current
          ? '打开会话后显示工作目录'
          : snapshot.online
            ? snapshot.current.envMode === 'worktree' && !snapshot.current.worktreePath
              ? '发送首条消息后，T3 会创建工作树' +
                (snapshot.current.branch ? ' · 基于 ' + snapshot.current.branch : '')
              : '工作目录尚未就绪'
            : '等待 T3 连接这台机器…'
      )
      return
    }
    if (mode !== 'files') return
    const scroll = list.scrollTop
    const modified = new Set()
    for (const file of changes()) {
      for (let path = file.relative; path; path = parent(path)) modified.add(path)
    }
    list.innerHTML = children('', 0, modified)
    list.scrollTop = scrollTo ?? scroll
    // 恢复原目录时，先等展开的子目录依次加载，才能滚到原位置。
    const loading = Array.from(tree.values()).some((item) => item.loading && !item.entries)
    if (!loading || scrollTo === list.scrollTop) scrollTo = null
    if (reveal) {
      const item = list.querySelector(`[data-path="${CSS.escape(reveal)}"]`)
      item?.scrollIntoView({ block: 'nearest' })
      // 改名时旧目录仍可见，等父目录返回新排序再定位。
      if (item || (!loading && !tree.get(parent(reveal))?.loading)) reveal = null
    }
  }

  function search() {
    clearTimeout(timer)
    searchJob?.abort()
    const query = input.value.trim()
    if (!ctx) return
    view().query = input.value
    if (!query) {
      list.innerHTML = hint('搜索当前工作目录的文件名和内容')
      return
    }
    list.innerHTML = hint('正在搜索…')
    searchJob = new AbortController()
    const signal = searchJob.signal
    timer = setTimeout(async () => {
      const [names, text] = await Promise.allSettled([
        api.paths(ctx, query, signal),
        api.search(ctx, query, signal),
      ])
      if (signal.aborted || mode !== 'search') return
      const paths =
        names.value?.entries.filter(
          (e) => e.kind === 'file' && safePath(e.path) && e.path.toLowerCase().includes(query.toLowerCase())
        ) || []
      const hits = text.value?.matches.filter((m) => safePath(m.path)) || []
      let html = ''
      if (paths.length)
        html +=
          `<div class="rc-subtitle">文件名 · ${paths.length}</div>` +
          paths.map((f) => fileRow(f.path, 'file', `<small>${esc(parent(f.path))}</small>`)).join('')
      if (hits.length)
        html +=
          `<div class="rc-subtitle">内容 · ${hits.length}</div>` +
          hits
            .map((m) =>
              fileRow(
                m.path,
                'file',
                `<small>${Number(m.lineNumber)} · ${esc(snippet(m, query))}</small>`,
                Number(m.lineNumber)
              )
            )
            .join('')
      if (names.status === 'rejected' || text.status === 'rejected') html += hint('部分搜索未完成，请重试')
      if (names.value?.truncated || text.value?.truncated) html += hint('只显示部分结果，请缩小搜索范围')
      list.innerHTML = html || hint('当前目录没有匹配结果')
      list.scrollTop = 0
    }, 180)
  }
  function selectMode(next) {
    creator.close()
    searchJob?.abort()
    clearTimeout(timer)
    saveTree()
    mode = next
    scrollTo = ctx && mode === 'files' ? view().scroll : null
    bar()
    list.scrollTop = 0
    if (!ctx) return
    if (mode === 'search') {
      input.focus()
      search()
    } else {
      draw()
      if (mode === 'files') refresh()
    }
  }
  input.oninput = search
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      selectMode('files')
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      list.querySelector('.rc-item')?.click()
    }
  }
  panel.onclick = (e) => {
    const item = e.target.closest('button[data-rc]')
    if (!item) return
    const { rc, path, line } = item.dataset
    if (item.closest('.rc-tools')) panes.showFiles()
    if (['files', 'search', 'git'].includes(rc)) {
      selectMode(rc)
      return
    }
    if (!api.currentContext(ctx)) return
    if (rc === 'new-file' || rc === 'new-folder') {
      if (mode !== 'files') selectMode('files')
      const dir = picked ?? (activeFile ? parent(activeFile) : '')
      creator.show(ctx, abort.signal, dir, rc === 'new-folder')
    } else if (rc === 'refresh') {
      const target = ctx
      if (mode === 'git') return gitPanel.refresh()
      if (mode === 'files') refresh()
      else selectMode('files')
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        item.querySelector('svg').animate({ transform: ['rotate(0turn)', 'rotate(1turn)'] }, 400)
      api.branches.refreshFiles(target)
      api.branches.refreshStatus(target).catch((err) => {
        if (api.currentContext(target)) flash(err.message)
      })
    } else if (rc === 'folder') {
      picked = path
      const open = view().open
      if (open.has(path)) open.delete(path)
      else open.add(path)
      draw()
    } else if (rc === 'retry') loadDir(path)
    else if (rc === 'fold') {
      picked = ''
      view().open.clear()
      reveal = scrollTo = null
      draw()
    } else if (rc === 'reveal' && activeFile) {
      for (let dir = parent(activeFile); dir; dir = parent(dir)) view().open.add(dir)
      reveal = activeFile
      selectMode('files')
    } else if (rc === 'file') {
      picked = parent(path)
      api.open(ctx, path, Number(line) || undefined)
    }
  }
  function clear() {
    menu.close()
    creator.close()
    picked = null
    abort.abort()
    searchJob?.abort()
    clearTimeout(timer)
    gitOff?.()
    gitOff = null
    stopIgnore?.()
    stopIgnore = ignorePath = null
  }
  function selectFile(file) {
    if (file === activeFile) return
    activeFile = file
    picked = file ? parent(file) : null
    if (mode !== 'files') return
    list.querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false')
    if (file) list.querySelector(`[data-path="${CSS.escape(file)}"]`)?.setAttribute('aria-current', 'true')
  }
  function update(data) {
    const next = pending && pending.folder === data.context?.folder ? pending : null
    // 本地目录通常在切换后的同一帧返回，标题和树一起替换。慢连接继续用同一请求。
    if (next && next.result === undefined && !next.slow && ctx && mode === 'files') {
      next.timer ??= setTimeout(() => {
        next.slow = true
        if (pending === next) schedule()
      }, 90)
      return
    }
    snapshot = data
    // 会话决定打开文件的目标，机器和工作目录才决定文件树、搜索结果与 Git 订阅。
    if (ctx && ctx.folder === data.context?.folder) {
      if (ctx.key !== data.context.key) {
        menu.close()
        creator.close()
        ctx = data.context
        selectFile(api.selected(ctx))
      }
      bar()
      return
    }
    saveTree()
    if (ctx) {
      // 刷新途中切走也保留上一次成功的结果，不保留请求状态。
      for (const [dir, item] of tree) {
        if (item.entries) item.loading = false
        else tree.delete(dir)
      }
      view().tree = tree
      view().meta = meta
    }
    clear()
    if (pending && !next) pending.controller.abort()
    clearTimeout(pending?.timer)
    pending = null
    abort = next?.controller || new AbortController()
    ctx = data.context
    meta = undefined
    tree = new Map()
    scrollTo = reveal = null
    activeFile = ctx && api.selected(ctx)
    list.scrollTop = 0
    if (!ctx) {
      bar()
      draw()
      return
    }
    if (!cache.has(ctx.folder)) cache.set(ctx.folder, { open: new Set(), query: '', scroll: 0 })
    tree = view().tree ?? tree
    meta = view().meta
    const cached = tree.has('')
    if (!cached && next?.result) tree.set('', directory('', next.result))
    else if (next?.slow) loadDir('', false, next.promise)
    if (mode === 'files') scrollTo = view().scroll
    input.value = view().query
    bar()
    draw()
    if (cached) refresh()
    if (mode === 'search') search()
    const folder = ctx.folder
    gitOff = api.status(ctx, (value) => {
      if (ctx?.folder !== folder) return
      const changed = changesDiffer(meta?.workingTree, value?.workingTree)
      const refreshFiles = meta && (changed || meta.refName !== value?.refName)
      meta = value
      bar(changed)
      if (changed) draw()
      if (refreshFiles) refresh()
    })
  }
  const off = api.onPanels(() => {
    if (!ctx) return
    const file = api.selected(ctx)
    if (file === activeFile) {
      syncFile()
      return
    }
    selectFile(file)
    bar()
  })
  window.addEventListener('focus', refresh)
  return {
    projectButton: label,
    showThreads: panes.showThreads,
    prepare,
    update,
    destroy() {
      pending?.controller.abort()
      clearTimeout(pending?.timer)
      pending = null
      clear()
      layout.destroy()
      off()
      panes.destroy()
      branches.destroy()
      gitPanel.destroy()
      menu.destroy()
      outline.destroy()
      panel.remove()
      window.removeEventListener('focus', refresh)
    },
  }
}
export { workspace }
