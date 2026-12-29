import { popup, option } from './actions.js'
import { button, element, esc, svg, load, save } from './common.js'
import { extractSymbols } from './symbols.js'
import { outlineTree } from './outline-tree.js'

const kinds = {
  function: ['函数', 'symbolFunction'],
  method: ['方法', 'symbolMethod'],
  type: ['类型', 'symbolType'],
  variable: ['变量', 'symbolVariable'],
  module: ['模块', 'symbolModule'],
  heading: ['标题', 'symbolHeading'],
  section: ['分段', 'symbolSection'],
}

export function fileOutline(api, panel, fileIcon) {
  const section = element(
    'section',
    'rc-ui rc-outline',
    `
    <div class="rc-bar"><span class="rc-outline-file"></span>
      <div class="rc-tools" hidden><button type="button" class="rc-icon" data-rc="outline-fold"></button></div>${button('place-outline', 'more', '大纲位置')}
    </div>
    <div class="rc-symbols" aria-label="文件大纲"></div>`
  )
  panel.after(section)
  const list = section.querySelector('.rc-symbols')
  const caption = section.querySelector('.rc-outline-file')
  const foldAll = section.querySelector('[data-rc=outline-fold]')
  const folds = new Map()
  const saved = load('outlineFolds', [])
  if (Array.isArray(saved))
    for (const pair of saved.slice(-60)) {
      if (Array.isArray(pair) && Array.isArray(pair[1])) folds.set(pair[0], new Set(pair[1]))
    }
  const life = new AbortController()
  let current,
    path,
    key,
    stop,
    job,
    timer,
    text,
    visible = false
  let selected = -1,
    activeLine = 1,
    tree,
    expandAll
  let rows = []
  const place = section.querySelector('[data-rc=place-outline]')
  const dock = element('aside', 'rc-ui rc-docked-outline')
  let position = load('outlinePosition', 'sidebar'),
    host,
    frame
  function detach() {
    if (!host) return
    host.removeAttribute('data-rc-bookmarks')
    host = null
    section.append(list)
    dock.remove()
    section.removeAttribute('data-docked')
  }
  function positionOutline() {
    frame = null
    const target =
      position !== 'sidebar' &&
      visible &&
      path &&
      [...document.querySelectorAll('[data-right-panel-surface-content]')].find(
        (n) => n.getClientRects().length
      )
    if (!target) {
      detach()
      return
    }
    if (host !== target) {
      detach()
      host = target
      dock.append(list)
      target.append(dock)
    }
    if (host.dataset.rcBookmarks !== position) host.dataset.rcBookmarks = position
    section.dataset.docked = position
  }
  function schedulePosition() {
    if (!frame && position !== 'sidebar') frame = requestAnimationFrame(positionOutline)
  }
  const watch = new MutationObserver(schedulePosition)
  function setup() {
    watch.disconnect()
    if (position !== 'sidebar')
      watch.observe(document.getElementById('root') || document.body, { childList: true, subtree: true })
    positionOutline()
  }
  place.onclick = () =>
    popup(
      place,
      [
        ['sidebar', '文件树下方'],
        ['bottom', '编辑区下方'],
        ['right', '编辑区右侧'],
      ].map(([k, label]) =>
        option(label, k === position, () => {
          position = k
          save('outlinePosition', position)
          setup()
        })
      ),
      life.signal,
      '大纲位置'
    )
  setup()
  // 每段占据真实高度，滚动时只装入视口附近的符号。远处的光标定位可以直接装入目标段。
  const batch = 48
  const blocks = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target.parentElement !== list) continue
        if (isIntersecting) fill(target)
        else if (!target.contains(document.activeElement)) target.replaceChildren()
      }
    },
    { root: list, rootMargin: '520px 0px' }
  )

  function fill(block) {
    if (block.firstElementChild) return
    const start = Number(block.dataset.start)
    block.innerHTML = rows
      .slice(start, start + batch)
      .map(({ name, kind, line, depth, branch }, i) => {
        const [type, icon] = kinds[kind]
        const open = !tree.closed.has(branch)
        const arrow = branch
          ? `<button type="button" class="rc-symbol-fold" data-index="${start + i}" aria-expanded="${open}"
              aria-label="${open ? '折叠' : '展开'} ${esc(name)}" title="${open ? '折叠' : '展开'}">${svg(open ? 'down' : 'right')}</button>`
          : ''
        return `<div class="rc-symbol-row" style="--level:${depth}">${arrow}
        <button class="rc-item" type="button" data-line="${line}" data-kind="${kind}"
        ${start + i === selected ? 'aria-current="true"' : ''}
        title="${type} · ${esc(name)} · 第 ${line} 行">
        ${svg(icon)}<span class="rc-name">${esc(name)}</span><small>${line}</small></button></div>`
      })
      .join('')
  }

  function hint(message) {
    blocks.disconnect()
    foldAll.parentElement.hidden = true
    tree = null
    rows = []
    list.innerHTML = `<div class="rc-hint" role="status">${message}</div>`
  }
  function rowAt(index) {
    const block = list.children[Math.floor(index / batch)]
    fill(block)
    return block.children[index % batch]
  }
  function highlight(line, reveal = true) {
    if (!line || !rows.length) return
    activeLine = line
    const index = rows.findLastIndex((row) => row.line <= line)
    if (selected === index) return
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    selected = index
    if (index < 0) return
    const row = rowAt(index).querySelector('[data-line]')
    row.setAttribute('aria-current', 'true')
    if (reveal) row.scrollIntoView({ block: 'nearest' })
  }
  function caret() {
    const editors = document.querySelectorAll('[data-right-panel-surface-content] diffs-container')
    for (const editor of editors) {
      if (!editor.getClientRects().length) continue
      const root = editor.shadowRoot
      const focus = root?.getSelection?.()?.focusNode
      const node = focus?.nodeType === Node.TEXT_NODE ? focus.parentElement : focus
      const row =
        node?.closest?.('[data-line]') ||
        root?.querySelector('[data-editor-active-line]') ||
        root?.querySelector('[data-line][data-file-link-reveal]')
      if (row) return Number(row.dataset.line)
    }
  }
  async function render(value, signal) {
    const items = await extractSymbols(path, value, signal)
    if (signal.aborted) return
    // 只改了函数体时，不动大纲的滚动、焦点和现有行。
    if (
      tree &&
      tree.symbols.length === items.length &&
      tree.symbols.every(
        (row, i) =>
          row.line === items[i].line &&
          row.kind === items[i].kind &&
          row.depth === items[i].depth &&
          row.name === items[i].name
      )
    )
      return
    if (!items.length) return hint('这个文件中没有符号')
    tree = outlineTree(items, folds.get(key) || new Set())
    activeLine = caret() || activeLine
    draw()
  }
  function draw() {
    rows = tree.visible()
    folds.delete(key)
    if (tree.closed.size) folds.set(key, tree.closed)
    if (folds.size > 60) folds.delete(folds.keys().next().value)
    save(
      'outlineFolds',
      Array.from(folds, ([file, set]) => [file, [...set].slice(0, 200)])
    )
    expandAll = !rows.some((row) => row.branch && !tree.closed.has(row.branch))
    foldAll.parentElement.hidden = !tree.branches.size
    foldAll.title = expandAll ? '全部展开' : '全部折叠'
    foldAll.setAttribute('aria-label', foldAll.title)
    foldAll.innerHTML = svg(expandAll ? 'outlineExpand' : 'outlineCollapse')
    selected = -1
    const scroll = list.scrollTop
    blocks.disconnect()
    list.replaceChildren()
    for (let i = 0; i < rows.length; i += batch) {
      const block = element('div', 'rc-symbol-block')
      block.dataset.start = i
      block.style.setProperty('--rows', Math.min(batch, rows.length - i))
      list.append(block)
      if (!i) fill(block)
      if (rows.length > batch) blocks.observe(block)
    }
    list.scrollTop = scroll
    highlight(activeLine, false)
  }
  foldAll.onclick = () => {
    if (!tree) return
    tree.closed.clear()
    if (!expandAll) for (const id of tree.branches) tree.closed.add(id)
    list.scrollTop = 0
    draw()
  }
  function updateFile(file) {
    if (!file?.truncated && file?.contents === text && typeof text === 'string') return
    job?.abort()
    clearTimeout(timer)
    const initial = text === undefined
    text = file?.truncated ? undefined : file?.contents
    if (typeof text !== 'string') {
      if (file === null) return hint('无法读取文件，请检查文件是否已移动或删除')
      return hint(file?.truncated ? '文件过大，无法显示完整大纲' : '这个文件中没有符号')
    }
    job = new AbortController()
    if (initial) render(text, job.signal)
    else timer = setTimeout(() => render(text, job.signal), 140)
  }
  function release() {
    stop?.()
    stop = null
    clearTimeout(timer)
    job?.abort()
    blocks.disconnect()
    text = undefined
    tree = null
    foldAll.parentElement.hidden = true
    selected = -1
    rows = []
  }
  function update(ctx, file) {
    schedulePosition()
    current = ctx
    const next = ctx && file ? JSON.stringify([ctx.folder, file]) : ''
    if (next === key) return
    key = next
    activeLine = 1
    path = file || ''
    release()
    caption.innerHTML = path ? fileIcon(path) + '<span>' + esc(path.split('/').pop()) + '</span>' : ''
    caption.title = path
    list.scrollTop = 0
    if (!path) return hint('打开一个文件以查看它的符号')
    list.replaceChildren()
    if (visible) stop = api.observeFile(ctx, path, updateFile)
  }
  function show(open) {
    visible = open
    schedulePosition()
    if (!open) release()
    else if (path) stop = api.observeFile(current, path, updateFile)
  }
  list.onkeydown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const arrow = event.target.closest('.rc-symbol-row')?.querySelector('.rc-symbol-fold')
    if (!arrow) return
    event.preventDefault()
    event.stopPropagation()
    if ((event.key === 'ArrowLeft') === (arrow.getAttribute('aria-expanded') === 'true')) arrow.click()
  }
  list.onclick = (event) => {
    const arrow = event.target.closest('.rc-symbol-fold')
    if (arrow && tree) {
      const index = Number(arrow.dataset.index)
      const id = rows[index].branch
      if (!tree.closed.delete(id)) tree.closed.add(id)
      draw()
      rowAt(index).querySelector('.rc-symbol-fold').focus({ preventScroll: true })
      return
    }
    const line = Number(event.target.closest('button[data-line]')?.dataset.line)
    if (!line || !current || !path) return
    highlight(line)
    api.open(current, path, line)
  }
  // T3 的代码编辑器在 Shadow DOM 内，行号从实际编辑器的光标行读取。
  function follow(event) {
    if (!visible || !path || !event.target.closest?.('[data-right-panel-surface-content]')) return
    const clicked = event.composedPath().find((el) => el.dataset?.line)
    highlight(Number(clicked?.dataset.line) || caret())
  }
  for (const type of ['pointerup', 'keyup'])
    document.addEventListener(type, follow, { capture: true, signal: life.signal })
  return {
    section,
    update,
    show,
    destroy() {
      watch.disconnect()
      cancelAnimationFrame(frame)
      detach()
      life.abort()
      release()
      section.remove()
    },
  }
}
