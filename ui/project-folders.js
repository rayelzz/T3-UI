import { action, ask, group, output, popup, valid, leaf, parent, report } from './actions.js'
import { element, esc, flash, svg } from './common.js'

// 附加目录由 T3 项目管理。浏览时保持会话、Git 根目录和终端工作目录不变。
export async function folderMenu(api, anchor, signal) {
  const { context: ctx, project } = api.snapshot()
  if (!ctx || !project) return flash('请先打开项目会话')
  const current = () => api.currentContext(ctx) && !signal.aborted
  const list = await api.trackedFolders(ctx, project, signal).catch(() => project.trackedFolders || [])
  if (!current()) return
  async function change(path, remove = false) {
    const title = remove ? '从项目移除目录' : '添加目录到项目'
    if (
      !path ||
      !current() ||
      !(await ask(
        title + '？',
        project.title + '\n' + path + (remove ? '\n仅停止跟踪，保留磁盘文件。' : ''),
        { ok: title, signal }
      ))
    )
      return
    if (!current()) return
    if (!remove && list.some((f) => f.path === path)) return flash('该目录已在项目中')
    await api.trackFolder(ctx, project.id, path, remove, signal)
    flash(remove ? '已从项目移除目录' : '已添加项目目录')
  }
  const options = list.map((folder) =>
    group(folder.name, [
      action('浏览与查找', () => browse(api, ctx, folder, signal)),
      action('复制路径', () => navigator.clipboard.writeText(folder.path)),
      action('从项目中移除…', () => change(folder.path, true), true, true),
    ])
  )
  popup(
    anchor,
    [
      ...options,
      options.length && '-',
      action('添加目录到项目…', async () => {
        const a = await api.fileActions(ctx, '', true, signal)
        const path =
          a.hostLocal && window.desktopBridge?.pickFolder
            ? await window.desktopBridge.pickFolder({
                initialPath: project.workspaceRoot,
                targetEnvironmentId: ctx.environmentId,
              })
            : await ask('添加项目目录', project.title + ' · ' + project.workspaceRoot, {
                field: '当前环境中的绝对路径',
                signal,
              })
        if (path) await change(path.replace(/\/+$/, ''))
      }),
      action('发现子目录与仓库…', async () => {
        const found = await api.scanFolders(ctx, project.workspaceRoot, signal)
        if (!current()) return
        const items = found.folders.filter((f) => !list.some((x) => x.path === f.path))
        if (!items.length) return flash('没有待添加的目录')
        popup(
          anchor,
          items.map((f) => action(f.name, () => change(f.path))),
          signal,
          '可添加目录'
        )
      }),
      action('复制项目路径', () => navigator.clipboard.writeText(project.workspaceRoot)),
      '-',
      action('管理 T3 连接与 SSH…', api.connections),
    ],
    signal,
    '项目目录'
  )
}

function browse(api, ctx, folder, signal) {
  const dialog = element(
    'dialog',
    'rc-ui rc-project-dialog rc-output rc-folder-dialog',
    `<h2></h2><div class="rc-find">${svg('search')}<input type="search" placeholder="在附加目录搜索内容" maxlength="256"></div><div class="rc-list"></div><div class="rc-action-buttons"><button>关闭</button></div>`
  )
  const input = dialog.querySelector('input'),
    list = dialog.querySelector('.rc-list')
  document.body.append(dialog)
  const close = () => dialog.close()
  let job,
    dir = '',
    timer
  signal.addEventListener('abort', close, { once: true })
  dialog.onclose = () => {
    clearTimeout(timer)
    job?.abort()
    signal.removeEventListener('abort', close)
    dialog.remove()
  }
  dialog.querySelector('button').onclick = close
  dialog.showModal()
  async function render() {
    job?.abort()
    const task = (job = new AbortController())
    const query = input.value.trim()
    dialog.querySelector('h2').textContent = folder.name + (dir ? ' / ' + dir : '')
    const row = (p, label, d) =>
      '<button class="rc-item" data-dir="' +
      d +
      '" data-path="' +
      esc(p) +
      '">' +
      svg(d ? 'folder' : 'file') +
      '<span class="rc-name">' +
      esc(label) +
      '</span></button>'
    const data = query
      ? await api.search(ctx, query, task.signal, { cwd: folder.path })
      : await api.folderEntries(ctx, folder.path, dir, task.signal)
    if (task.signal.aborted) return
    list.innerHTML =
      (!query && dir ? row(parent(dir), '上一级', true) : '') +
      (query ? data.matches : data.entries)
        .filter((e) => valid(e.path))
        .map((e) =>
          row(
            e.path,
            query ? e.path + ' · ' + e.lineNumber + ' ' + e.lineContent : leaf(e.path),
            e.kind === 'directory'
          )
        )
        .join('') +
      (data.truncated ? '<div class="rc-hint">结果已截断</div>' : '')
    if (!list.childElementCount) list.textContent = query ? '没有匹配项' : '空目录'
  }
  list.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    report(async () => {
      if (b.dataset.dir === 'true') {
        dir = b.dataset.path
        return render()
      }
      const file = await api.folderText(ctx, folder.path, b.dataset.path, signal)
      if (dialog.open && api.currentContext(ctx))
        output(b.dataset.path, file.contents + (file.truncated ? '\n…内容已截断' : ''), signal)
    })
  }
  input.oninput = () => {
    clearTimeout(timer)
    timer = setTimeout(() => report(render), 200)
  }
  report(render)
}
