import { rangeSelection, report } from './actions.js'
import { esc, svg } from './common.js'

const titles = { M: '已修改', A: '已添加', D: '已删除', R: '已重命名', '?': '未跟踪', U: '冲突' }
const sort = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const leaf = (path) => path.split('/').pop()
const parent = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')))

// 列表、目录和分组引用同一批文件，收起父目录只改变可见行，不改变提交范围。
function directory(files) {
  const root = { dirs: new Map(), leaves: [] }
  for (const file of files) {
    let dir = root
    for (const part of file.relative.split('/').slice(0, -1)) {
      if (!dir.dirs.has(part)) dir.dirs.set(part, { dirs: new Map(), leaves: [], files: [] })
      dir = dir.dirs.get(part)
      dir.files.push(file)
    }
    dir.leaves.push(file)
  }
  return root
}

export function changeList(list, fileIcon, onSelect, open, onMenu, stage) {
  let state, tree, rows, pivot
  const chosen = new Set()
  function paint() {
    for (const r of list.querySelectorAll('[data-index]'))
      r.toggleAttribute('data-chosen', chosen.has(rows[r.dataset.index]?.file?.relative))
  }
  list.oncontextmenu = (e) => {
    const node = rows?.[e.target.closest('[data-index]')?.dataset.index]
    if (!node || state.busy || list.hidden) return
    e.preventDefault()
    e.stopPropagation()
    const batch = node.file
      ? !node.repo && chosen.has(node.file.relative)
        ? state.files.filter((f) => chosen.has(f.relative))
        : [node.file]
      : node.files
    report(() => onMenu(e, node, batch))
  }
  function add(node, level) {
    const id = rows.push(node) - 1
    const { file, key, title, files, locked, branch } = node
    const dir = key && !state.closed.has(key)
    const check = locked
      ? svg('lock', 'rc-change-lock')
      : `<button type="button" role="checkbox" aria-label="${esc(title)}" class="rc-change-check"></button>`
    const disclosure = key
      ? `<button type="button" class="rc-change-arrow" aria-expanded="${dir}" aria-label="${dir ? '折叠' : '展开'} ${esc(title)}">${svg(dir ? 'down' : 'right')}</button>`
      : ''
    const icon = file ? fileIcon(file.path) : node.folder ? svg('folder') : ''
    const detail = file
      ? file.previousPath
        ? '← ' + file.previousPath
        : tree && !locked
          ? ''
          : parent(file.relative || file.path)
      : ''
    const hint = file
      ? [file.relative || file.path, titles[file.code], file.previousPath && '原路径 ' + file.previousPath]
          .filter(Boolean)
          .join(' · ')
      : title
    return `<div class="rc-change-row" style="--depth:${level}" data-index="${id}" ${key === 'repo' ? 'data-current-repo' : ''}>
      ${disclosure}${check}
      <button type="button" class="rc-item" title="${esc(hint)}" ${file ? `data-path="${esc(file.path)}" aria-current="${!locked && state.active === file.path}"` : `aria-expanded="${dir}"`}>
        ${icon}<span class="rc-name">${esc(title)}</span>${file?.partial ? '<small>部分暂存</small>' : ''}
        ${key === 'repo' ? '<em>当前</em>' : ''}
        ${branch ? `<small>${svg('git')}${esc(branch)}</small>` : ''}
        ${detail ? `<small>${esc(detail)}</small>` : ''}
        ${file ? `<i data-code="${esc(file.code)}">${esc(file.code)}</i>` : `<i>${files.length}</i>`}
      </button></div>`
  }
  function children(group, depth, prefix) {
    let html = ''
    for (const [name, dir] of group.dirs) {
      const key = prefix + '/' + name
      html += add({ title: name, key, folder: true, files: dir.files }, depth)
      if (!state.closed.has(key)) html += children(dir, depth + 1, key)
    }
    for (const file of group.leaves) html += add({ file, title: leaf(file.path), files: [file] }, depth)
    return html
  }
  function group(key, title, files) {
    if (!files.length) return ''
    const html = add({ key, title, files }, 1)
    if (state.closed.has(key)) return html
    files.sort(
      (a, b) =>
        (state.sort === 'name'
          ? sort.compare(leaf(a.path), leaf(b.path))
          : state.sort === 'status'
            ? sort.compare(a.code, b.code)
            : 0) || sort.compare(a.relative, b.relative)
    )
    return html + children(tree ? directory(files) : { dirs: [], leaves: files }, 2, key)
  }
  function checks() {
    for (const box of list.querySelectorAll('[role=checkbox]')) {
      const { files } = rows[box.parentElement.dataset.index]
      const n = files.reduce((sum, f) => sum + Number(f.checked), 0)
      const value = !n ? 'false' : n === files.length ? 'true' : 'mixed'
      if (box.getAttribute('aria-checked') !== value) box.setAttribute('aria-checked', value)
      box.disabled = state.busy || !files.length
    }
  }
  function draw(next, asTree) {
    if (state !== next) {
      chosen.clear()
      pivot = null
    } else for (const p of chosen) if (!next.files.some((f) => f.relative === p)) chosen.delete(p)
    state = next
    tree = asTree
    rows = []
    const { files, nested } = state
    let html = ''
    if (files.length || nested.length) {
      html = add({ title: state.name, key: 'repo', files, folder: true }, 0)
      if (!state.closed.has('repo')) {
        if (state.staging) {
          html += group(
            'staged',
            '已暂存',
            files.filter((f) => f.checked)
          )
          html += group(
            'changes',
            '未暂存',
            files.filter((f) => !f.checked && f.code !== '?')
          )
        } else
          html += group(
            'changes',
            '更改',
            files.filter((f) => f.code !== '?')
          )
        html += group(
          'untracked',
          '未跟踪的文件',
          files.filter((f) => f.code === '?')
        )
      }
    }
    for (const repo of state.hideNested ? [] : nested) {
      const key = 'nested:' + repo.relative
      html += add(
        {
          key,
          repo,
          title: repo.relative,
          files: repo.files || [],
          folder: true,
          branch: repo.branch,
          locked: true,
        },
        0
      )
      if (state.closed.has(key)) continue
      if (!repo.files) html += '<div class="rc-hint">无法读取子仓库改动</div>'
      else for (const file of repo.files) html += add({ file, title: leaf(file.path), locked: true, repo }, 1)
    }
    const scroll = list.scrollTop
    list.innerHTML = html || '<div class="rc-hint" role="status">当前工作目录没有改动</div>'
    list.scrollTop = scroll
    paint()
    checks()
  }
  list.onclick = (event) => {
    const button = event.target.closest('button')
    const row = button?.closest('[data-index]')
    if (!row) return
    const node = rows[row.dataset.index]
    if (button.matches('[role=checkbox]')) {
      if (state.busy) return
      const value = button.getAttribute('aria-checked') !== 'true'
      if (state.staging) return report(() => stage(node.files, value))
      for (const f of node.files) f.checked = value
      checks()
      onSelect()
    } else if (node.key) {
      if (!state.closed.delete(node.key)) state.closed.add(node.key)
      draw(state, tree)
      list.children[row.dataset.index]
        ?.querySelector(button.matches('.rc-change-arrow') ? '.rc-change-arrow' : '.rc-item')
        ?.focus({ preventScroll: true })
    } else {
      if (!node.locked) {
        const multiple = event.metaKey || event.ctrlKey || event.shiftKey
        pivot = rangeSelection(
          rows.filter((r) => r.file && !r.locked).map((r) => r.file.relative),
          node.file.relative,
          pivot,
          event,
          chosen
        )
        paint()
        if (multiple) return
        list.querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false')
        button.setAttribute('aria-current', 'true')
        state.active = node.file.path
      }
      open(node.file, node.repo)
    }
  }
  return {
    draw,
    checks,
    collapse() {
      for (const n of rows) if (n.key && n.key !== 'repo') state.closed.add(n.key)
      draw(state, tree)
    },
  }
}
