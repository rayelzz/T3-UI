import { ask, action, option, popup, report, valid } from './actions.js'
import { treeTools, fileTask } from './work-tools.js'
import { searchPanel } from './search.js'
import { gitTools } from './git-tools.js'
import { load, save, element, button, svg, esc, flash, projectGlyph } from './common.js'
import { filePane } from './file-pane.js'
import { newEntry } from './new-entry.js'
import { sections } from './sections.js'
import { fileOutline } from './outline.js'
import { branchPicker } from './branch-picker.js'
import { fileMenu } from './file-menu.js'
import { folderMenu } from './project-folders.js'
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
        ${button('refresh', 'refresh', '刷新')}${button('fold', 'fold', '折叠所有目录')}${button('reveal', 'target', '定位当前文件')}${button('more', 'more', '更多文件操作')}
      </div>
    </div>
    <div class="rc-files-content">
      <label class="rc-find rc-filter" hidden>${svg('filter')}<input type="search" placeholder="按名称筛选文件树" aria-label="按名称筛选文件树">${button('exit-filter', 'close', '清除筛选')}</label>
      <div class="rc-list" aria-label="工作目录"></div>
    </div>`
  )
  body.insertBefore(panel, footer)
  const $ = (s) => panel.querySelector(s)
  const list = $('.rc-list'),
    filter = $('input'),
    label = $('.rc-project')
  const outline = fileOutline(api, panel, fileIcon)
  let session = new AbortController()
  const current = () => ({ ctx, signal: session.signal, meta, mode, view: ctx && view() })
  const tools = gitTools(
    api,
    current,
    () => {
      if (mode === 'files') refresh()
      if (mode === 'git') gitPanel.refresh()
    },
    showPath
  )
  const gitPanel = changePanel(api, list, fileIcon, tools)
  const searchUI = searchPanel(api, list, current, fileIcon, showPath)
  const input = searchUI.input
  const selection = treeTools(api, list, current, (dir) => {
    if (dir) view().open.add(dir)
    tree = new Map()
    draw()
  })
  const prefs = load('treePrefs', { guides: true, sticky: true })
  function showPath(path) {
    if (!ctx) return
    for (let dir = parent(path); dir; dir = parent(dir)) view().open.add(dir)
    reveal = path
    filter.value = ''
    filter.parentElement.hidden = true
    selectMode('files')
  }
  const panes = sections(title, viewport, panel, outline.section, outline.show)
  const branches = branchPicker(
    api,
    panel,
    tools,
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
    filterJob,
    reveal,
    scrollTo
  const cache = new Map()
  const view = () => cache.get(ctx.folder)
  const menu = fileMenu(
    api,
    fileIcon,
    (path, next) => {
      selection.clear()
      if (filter.value.trim()) resetFilter()
      const target = ctx
      const { open } = view()
      for (const dir of [...open]) {
        if (dir !== path && !dir.startsWith(path + '/')) continue
        open.delete(dir)
        if (next) open.add(next + dir.slice(path.length))
      }
      if (picked === path || picked?.startsWith(path + '/')) picked = next || parent(path)
      // 丢弃旧路径下的缓存，并让已发出的目录请求失效。
      tree = new Map(
        [...tree].filter(([dir, item]) => !item.loading && dir !== path && !dir.startsWith(path + '/'))
      )
      if (mode === 'files') {
        reveal = next
        refresh()
        draw()
      } else if (mode === 'search') search()
      api.branches.refreshStatus(target).catch((err) => {
        if (api.currentContext(target)) flash(err.message)
      })
    },
    selection,
    {
      create(dir, folder) {
        if (mode !== 'files') selectMode('files')
        creator.show(ctx, session.signal, dir, folder)
      },
      search: (dir) => selectMode('search', dir),
      filter: showFilter,
      folders: () => folderMenu(api, label, session.signal),
      gitItems: tools.fileItems,
    }
  )
  function contextMenu(event) {
    if (!ctx || !api.currentContext(ctx)) return
    const row = event.target.closest('button[data-rc=file],button[data-rc=folder],button[data-group]')
    if (mode === 'search' && (!row || row.dataset.group === 'n')) return
    if (row?.dataset.group) {
      row.dataset.path = row.dataset.group.slice(1)
      row.dataset.rc = row.dataset.group.startsWith('d') ? 'folder' : 'file'
    }
    if (row && !safePath(row.dataset.path)) return
    creator.close()
    report(() => menu.open(event, ctx, row, session.signal, searchUI.context(row, event.target)))
  }
  list.oncontextmenu = contextMenu
  list.ondblclick = (e) => {
    if (ctx && e.target.hasAttribute('data-empty'))
      creator.show(ctx, session.signal, e.target.dataset.empty, false)
  }
  list.onkeydown = (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) return contextMenu(e)
    if (!ctx || mode !== 'files' || e.isComposing) return
    const row = e.target.closest('.rc-node')
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      showFilter()
      return
    }
    if (!row) return
    if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
      e.preventDefault()
      e.stopPropagation()
      selection.selectAll()
      return
    }
    if (e.key === 'F2') {
      e.preventDefault()
      report(() => menu.rename(row, ctx, session.signal))
      return
    }
    if ((e.metaKey || e.ctrlKey) && ['x', 'c', 'v'].includes(e.key)) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'v')
        report(() =>
          selection.paste(row.dataset.rc === 'folder' ? row.dataset.path : parent(row.dataset.path))
        )
      else selection.pick(row, e.key === 'x')
    } else if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault()
      const nodes = [...list.querySelectorAll('.rc-node')],
        i = nodes.indexOf(row)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') nodes[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
      else if (
        row.dataset.rc === 'folder' &&
        (e.key === 'ArrowRight') !== (row.getAttribute('aria-expanded') === 'true')
      ) {
        const path = row.dataset.path
        row.click()
        list.querySelector('[data-path="' + CSS.escape(path) + '"]')?.focus()
      } else if (e.key === 'ArrowLeft')
        nodes.find((n) => n.dataset.path === parent(row.dataset.path))?.focus()
      else if (row.dataset.rc === 'folder') nodes[i + 1]?.focus()
    }
  }
  function showFilter() {
    filter.parentElement.hidden = false
    filter.focus()
    filter.select()
  }
  function resetFilter() {
    filterJob?.abort()
    filter.value = ''
    filter.parentElement.hidden = true
    if (mode === 'files') draw()
  }
  filter.onkeydown = (e) => {
    if (e.key === 'Escape') resetFilter()
    if (e.key === 'Enter') list.querySelector('.rc-node[data-rc=file]')?.click()
  }
  filter.oninput = () => {
    filterJob?.abort()
    if (!filter.value.trim()) return draw()
    const signal = (filterJob = new AbortController()).signal
    const q = filter.value.trim()
    setTimeout(() => {
      if (signal.aborted) return
      report(async () => {
        const result = await api.paths(ctx, q, signal)
        if (signal.aborted || mode !== 'files') return
        const paths = new Set()
        for (const f of result.entries) if (valid(f.path)) for (let p = f.path; p; p = parent(p)) paths.add(p)
        const visible = [...paths].sort(collator.compare)
        list.innerHTML =
          visible
            .map((p) => {
              const dir =
                visible.some((v) => v.startsWith(p + '/')) ||
                result.entries.some((e) => e.path === p && e.kind === 'directory')
              return (
                '<button class="rc-item rc-node" data-rc="' +
                (dir ? 'folder' : 'file') +
                '" data-path="' +
                esc(p) +
                '" style="--level:' +
                (p.split('/').length - 1) +
                '">' +
                (dir ? svg('folder') : fileIcon(p)) +
                '<span class="rc-name">' +
                esc(base(p)) +
                '</span></button>'
              )
            })
            .join('') || hint('没有匹配项')
      })
    }, 160)
  }
  async function recursive(dir) {
    const { signal } = abort
    const state = view()
    if (state.open.has(dir)) {
      for (const p of [...state.open]) if (p === dir || p.startsWith(dir + '/')) state.open.delete(p)
    } else {
      const dirs = [dir]
      for (let j = 0; j < dirs.length && j < 100; j++) {
        if (signal.aborted || mode !== 'files') return
        const p = dirs[j]
        state.open.add(p)
        if (!tree.has(p)) await loadDir(p, false, null, true)
        for (const e of tree.get(p)?.entries || [])
          if (!e.ignored && e.kind === 'directory') dirs.push(e.path)
      }
      if (dirs.length > 100) flash('已展开前 100 个目录，忽略项保持折叠')
    }
    if (!signal.aborted) draw()
  }
  const details = new Map()
  async function metadata(paths, signal) {
    const missing = paths.filter((p) => !details.has(p))
    for (let i = 0; i < missing.length && !signal.aborted; i += 40) {
      const data = await fileTask(api, ctx, 'meta', missing.slice(i, i + 40), '', signal)
      if (signal.aborted) return
      for (const [p, d] of Object.entries(data)) details.set(p, d)
    }
  }
  let hoverTimer, tip
  const hideTip = () => {
    clearTimeout(hoverTimer)
    tip?.remove()
    tip = null
  }
  list.addEventListener('scroll', hideTip, { passive: true })
  list.addEventListener('pointerleave', hideTip)
  list.addEventListener('pointerdown', hideTip)
  list.onpointerover = (e) => {
    const row = e.target.closest('.rc-node')
    hideTip()
    if (!row || !ctx) return
    const label = row.querySelector('.rc-name')
    if (label.scrollWidth > label.clientWidth) {
      const rect = label.getBoundingClientRect()
      tip = element('div', 'rc-ui rc-long-name')
      tip.textContent = label.textContent
      tip.style.left = rect.left + 'px'
      tip.style.top = rect.top - 4 + 'px'
      tip.style.maxWidth = innerWidth - rect.left - 8 + 'px'
      document.body.append(tip)
    }
    if (!prefs.details) return
    const path = row.dataset.path,
      signal = abort.signal
    hoverTimer = setTimeout(async () => {
      try {
        await metadata([path], signal)
        const d = details.get(path)
        if (d && row.isConnected)
          row.title =
            path + ' · ' + d[0].toLocaleString() + ' 字节 · ' + new Date(d[1] * 1000).toLocaleString()
      } catch {}
    }, 280)
  }
  function excluded(path) {
    return (prefs.exclude || '')
      .split(',')
      .map((x) => x.trim())
      .some(
        (x) =>
          x && (x === path || x === base(path) || (x.startsWith('*.') && base(path).endsWith(x.slice(1))))
      )
  }
  function more(anchor) {
    const toggle = (k, label) =>
      option(label, prefs[k], async () => {
        prefs[k] = !prefs[k]
        save('treePrefs', prefs)
        if (k === 'modified') {
          tree = new Map()
          details.clear()
        }
        draw()
      })
    const buttons = ['new-file', 'new-folder', 'refresh', 'fold', 'reveal']
      .map(ctl)
      .filter((b) => !b.getClientRects().length)
    popup(
      anchor,
      [
        ...buttons.map((b) => action(b.title, () => b.click(), !b.disabled)),
        buttons.length && '-',
        action('按名称筛选文件树', showFilter),
        '-',
        toggle('guides', '显示层级线'),
        toggle('sticky', '固定上级目录'),
        toggle('details', '悬停显示文件详情'),
        toggle('auto', '自动定位当前文件'),
        toggle('modified', '按修改时间排序'),
        action('隐藏文件与目录…', async () => {
          const value = await ask(
            '文件树隐藏规则',
            '仅影响左侧文件树。用逗号分隔名称、路径或扩展名，例如 dist, build, *.log。输入 - 清空。',
            { field: '隐藏规则', value: prefs.exclude || '', signal: session.signal }
          )
          if (!value) return
          prefs.exclude = value === '-' ? '' : value
          save('treePrefs', prefs)
          tree = new Map()
          for (const v of cache.values()) v.tree = null
          draw()
        }),
      ],
      session.signal
    )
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
    panel.dataset.mode = mode
    ctl('more').disabled = !ctx
    if (mode !== 'search' || !ctx) searchUI.hide()
    if (mode !== 'files' || !ctx) filter.parentElement.hidden = true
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
    if (!branch.entries.length)
      return '<div class="rc-hint" data-empty="' + esc(dir) + '">空文件夹 · 双击新建文件</div>'
    const result = branch.entries
      .map((entry) => {
        const path = entry.path,
          folder = entry.kind === 'directory',
          expanded = folder && view().open.has(path)
        // 和 T3 原生树一样，子项继承被忽略目录的状态。
        const ignored = parentIgnored || entry.ignored === true
        const changed = modified.has(path)
        return (
          (expanded ? '<div class="rc-folder-block">' : '') +
          `<button draggable="true" type="button" class="rc-item rc-node" style="--level:${depth}" title="${esc(path)}" data-rc="${folder ? 'folder' : 'file'}"
        ${ignored ? 'data-ignored aria-description="Git 已忽略"' : ''}
        data-path="${esc(path)}" ${folder ? `aria-expanded="${expanded}"` : `aria-current="${activeFile === path}"`}>
        ${folder ? svg(expanded ? 'down' : 'right', 'rc-arrow') + svg('folder') : '<span class="rc-arrow"></span>' + fileIcon(path)}
        <span class="rc-name">${esc(base(path))}</span>${changed ? '<i class="rc-changed"></i>' : ''}</button>` +
          (expanded ? children(path, depth + 1, modified, ignored) + '</div>' : '')
        )
      })
      .join('')
    return result + (branch.truncated ? hint('目录较大，更多文件请用搜索查找') : '')
  }
  function directory(dir, result) {
    const entries = result.entries.filter(
      (e) => safePath(e.path) && parent(e.path) === dir && !excluded(e.path)
    )
    entries.sort(
      (a, b) =>
        Number(b.kind === 'directory') - Number(a.kind === 'directory') || collator.compare(a.path, b.path)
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
  async function loadDir(dir, refresh = false, inflight, quiet = false) {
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
      if (prefs.modified) {
        try {
          if (refresh) for (const e of entries) details.delete(e.path)
          await metadata(
            entries.map((e) => e.path),
            signal
          )
          if (signal.aborted || target !== tree) return
          entries.sort(
            (a, b) =>
              Number(b.kind === 'directory') - Number(a.kind === 'directory') ||
              (details.get(b.path)?.[1] || 0) - (details.get(a.path)?.[1] || 0)
          )
        } catch {
          if (!signal.aborted) flash('无法读取修改时间，按名称显示')
        }
      }
      if (signal.aborted || target !== tree) return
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
    if (!quiet && mode === 'files') draw()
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
    if (filter.value.trim()) return
    list.classList.toggle('rc-guides', !!prefs.guides)
    list.classList.toggle('rc-sticky', !!prefs.sticky)
    const scroll = list.scrollTop
    const modified = new Set()
    for (const file of changes()) {
      for (let path = file.relative; path; path = parent(path)) modified.add(path)
    }
    hideTip()
    list.innerHTML = children('', 0, modified)
    selection.paint()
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
    searchUI.search()
  }
  function selectMode(next, dir) {
    menu.close()
    creator.close()
    filterJob?.abort()
    filter.value = ''
    filter.parentElement.hidden = true
    searchUI.hide()
    saveTree()
    mode = next
    scrollTo = ctx && mode === 'files' ? view().scroll : null
    bar()
    list.scrollTop = 0
    if (!ctx) return
    if (mode === 'search') {
      searchUI.start(dir)
    } else {
      draw()
      if (mode === 'files') refresh()
    }
  }

  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape') {
      if (searchUI.unzoom()) return
      e.preventDefault()
      e.stopPropagation()
      selectMode('files')
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      list.querySelector('[data-rc=file]:not([data-group])')?.click()
    }
  }
  panel.onclick = (e) => {
    const group = e.target.closest('[data-group]')
    if (group && mode === 'search') return searchUI.toggle(group.dataset.group)
    const item = e.target.closest('button[data-rc]')
    if (!item) return
    const { rc, path, line } = item.dataset
    if (item.closest('.rc-tools')) panes.showFiles()
    if (['files', 'search', 'git'].includes(rc)) {
      selectMode(rc)
      return
    }
    if (!api.currentContext(ctx)) return
    if (rc === 'exit-filter') return resetFilter()
    if (rc === 'more') return more(item)
    if (mode === 'files' && item.classList.contains('rc-node') && selection.select(item, e)) return
    if (rc === 'new-file' || rc === 'new-folder') {
      if (mode !== 'files') selectMode('files')
      const dir = picked ?? (activeFile ? parent(activeFile) : '')
      creator.show(ctx, session.signal, dir, rc === 'new-folder')
    } else if (rc === 'refresh') {
      const target = ctx
      if (mode === 'git') return gitPanel.refresh()
      if (mode === 'files') {
        if (filter.value.trim()) filter.oninput()
        refresh()
      } else return search()
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        item.querySelector('svg').animate({ transform: ['rotate(0turn)', 'rotate(1turn)'] }, 400)
      api.branches.refreshFiles(target)
      api.branches.refreshStatus(target).catch((err) => {
        if (api.currentContext(target)) flash(err.message)
      })
    } else if (rc === 'folder') {
      picked = path
      if (filter.value) {
        resetFilter()
        view().open.add(path)
        return showPath(path)
      }
      if (e.altKey) return report(() => recursive(path))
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
    session.abort()
    session = new AbortController()
    abort.abort()
    searchUI.hide()
    filterJob?.abort()
    filter.value = ''
    selection.clear()
    details.clear()
    hideTip()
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
    if (file && prefs.auto && !filter.value) return showPath(file)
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
        session.abort()
        session = new AbortController()
        selection.clear()
        ctx = data.context
        if (mode === 'search') searchUI.start()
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
    if (mode === 'search') searchUI.start()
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
