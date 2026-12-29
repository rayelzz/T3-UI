import { element, button, esc, svg, flash, save, load } from './common.js'
import { action, ask, leaf, parent, valid, report } from './actions.js'

// 过滤表达式只接受文件通配符。正文正则由 T3 执行，替换沿用它返回的 UTF-16 区间。
function patterns(text) {
  return text
    .split(',')
    .map((x) => x.trim().replace(/^\.\//, '').replace(/\/$/, ''))
    .filter(Boolean)
    .map((x) => {
      const re = x
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(
          /\*\*\/|\*\*|\*|\?/g,
          (m) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' })[m]
        )
      return new RegExp((x.includes('/') ? '^' : '(?:^|/)') + re + '(?:/|$)', 'i')
    })
}

export function replaceLines(original, rows, value) {
  const lines = original.split('\n')
  for (const hit of rows) {
    const i = hit.lineNumber - 1
    if (lines[i]?.replace(/\r$/, '') !== hit.lineContent.replace(/\r$/, ''))
      throw Error('匹配行已变化，请刷新搜索')
    let end = hit.lineContent.length
    for (const r of [...hit.matchRanges].reverse()) {
      if (r.start < 0 || r.end <= r.start || r.end > end) throw Error('匹配范围无效，未写入')
      lines[i] = lines[i].slice(0, r.start) + value + lines[i].slice(r.end)
      end = r.start
    }
  }
  return lines.join('\n')
}

export function searchPanel(api, list, current, fileIcon, reveal) {
  const box = element(
    'div',
    'rc-search-box',
    `
 <div class="rc-find">${button('replace', 'replace', '展开替换')}<input type="search" placeholder="搜索文件名或内容" aria-label="搜索文件名或内容" maxlength="256">
 <button type="button" data-opt="caseSensitive" title="区分大小写">Aa</button><button type="button" data-opt="wholeWord" title="全字匹配"><u>ab</u></button><button type="button" data-opt="useRegex" title="正则表达式">.*</button>
 ${button('filters', 'filter', '过滤文件')}</div>
 <div class="rc-find" hidden><input placeholder="替换为（纯文本）" aria-label="替换为"><button type="button" data-rc="replace-all">全部替换</button></div>
 <div class="rc-scope" hidden><label class="rc-find"><input placeholder="包含，例如 src, *.ts" aria-label="包含" maxlength="256"></label><label class="rc-find"><input placeholder="排除，例如 dist, *.min.js" aria-label="排除" maxlength="256"></label>
 <label><input type="checkbox"> 仅打开的文件</label><label><input type="checkbox"> 包含忽略项</label></div>
 <div class="rc-results-bar"><span></span>${button('reset', 'close', '清空搜索')}${button('layout', 'tree', '切换列表或树形')}${button('collapse', 'fold', '全部折叠或展开')}${button('zoom', 'expand', '放大搜索')}</div>`
  )
  box.hidden = true
  list.before(box)
  const [input, replacement, include, exclude, openOnly, ignored] = box.querySelectorAll('input')
  const summary = box.querySelector('.rc-results-bar span')
  const ctl = (id) => box.querySelector('[data-rc="' + id + '"]')
  const opts = load('searchFlags', {})
  let tree = load('searchTree', false),
    job,
    timer,
    rows = [],
    names = [],
    closed = new Set(),
    partial = false,
    busy = false,
    scope = ''
  const visible = () => !box.hidden
  function sync() {
    for (const b of box.querySelectorAll('[data-opt]'))
      b.setAttribute('aria-pressed', String(!!opts[b.dataset.opt]))
    ctl('replace').setAttribute('aria-pressed', String(!replacement.parentElement.hidden))
    ctl('filters').setAttribute(
      'aria-pressed',
      String(
        !box.querySelector('.rc-scope').hidden ||
          !!(scope || include.value || exclude.value || openOnly.checked || ignored.checked)
      )
    )
    ctl('layout').setAttribute('aria-pressed', String(tree))
    ctl('replace-all').disabled = partial || busy || !rows.length
  }
  const hint = (text) => {
    list.innerHTML = '<div class="rc-hint">' + esc(text) + '</div>'
  }
  function draw() {
    sync()
    const files = new Map()
    for (const r of rows) {
      if (!files.has(r.path)) files.set(r.path, [])
      files.get(r.path).push(r)
    }
    summary.textContent =
      (partial ? '部分 · ' : '') +
      files.size +
      ' 个文件 · ' +
      rows.reduce((n, r) => n + r.matchRanges.length, 0) +
      ' 处'
    const header = (key, title, depth, count, icon) =>
      `<button class="rc-item rc-result-group" data-group="${esc(key)}" style="--depth:${depth}" title="${esc(key.slice(1))}" aria-expanded="${!closed.has(key)}">${svg(closed.has(key) ? 'right' : 'down')}${icon}<span class="rc-name">${esc(title)}</span><small>${count}</small></button>`
    let html = ''
    if (names.length) {
      html += header('n', '文件名', 0, names.length, '')
      if (!closed.has('n'))
        for (const p of names)
          html += `<button class="rc-item" data-rc="file" data-path="${esc(p)}" title="${esc(p)}">${fileIcon(p)}<span class="rc-name">${esc(leaf(p))}</span><small>${esc(parent(p))}</small></button>`
    }
    const dirs = new Set()
    for (const path of [...files.keys()].sort()) {
      const hits = files.get(path)
      let depth = 0,
        skip = false,
        d = ''
      if (tree && parent(path))
        for (const part of parent(path).split('/')) {
          d = d ? d + '/' + part : part
          if (!dirs.has(d)) {
            dirs.add(d)
            html += header('d' + d, part, depth, '', svg('folder'))
          }
          if (closed.has('d' + d)) {
            skip = true
            break
          }
          depth++
        }
      if (skip) continue
      html += header(
        'f' + path,
        tree ? leaf(path) : path,
        depth,
        hits.reduce((n, h) => n + h.matchRanges.length, 0),
        fileIcon(path)
      )
      if (closed.has('f' + path)) continue
      for (const hit of hits) {
        const start = Math.max(0, hit.matchRanges[0].start - 20)
        let i = start,
          content = ''
        for (const [index, m] of hit.matchRanges.entries()) {
          if (m.start > start + 190) break
          content +=
            esc(hit.lineContent.slice(i, m.start)) +
            '<mark data-range="' +
            index +
            '">' +
            esc(hit.lineContent.slice(m.start, Math.min(m.end, start + 240))) +
            '</mark>'
          i = m.end
        }
        content += esc(hit.lineContent.slice(i, start + 240))
        html += `<button class="rc-item rc-match" style="--depth:${depth + 1}" data-rc="file" data-index="${rows.indexOf(hit)}" data-path="${esc(path)}" data-line="${hit.lineNumber}"><small>${hit.lineNumber}</small><span class="rc-name">${content}</span></button>`
      }
    }
    if (partial) html += '<div class="rc-hint">结果不完整，请缩小范围后再全部替换</div>'
    list.innerHTML = html || '<div class="rc-hint">未找到结果</div>'
  }
  function stop() {
    clearTimeout(timer)
    job?.abort()
    job = null
  }
  function search() {
    stop()
    const { ctx, view } = current()
    if (!ctx || !visible()) return
    const query = input.value
    Object.assign(view, {
      query,
      scope,
      include: include.value,
      exclude: exclude.value,
      openOnly: openOnly.checked,
      ignored: ignored.checked,
    })
    names = []
    rows = []
    closed.clear()
    summary.textContent = ''
    summary.title = ''
    partial = false
    sync()
    if (!query.trim()) return hint('搜索文件名或内容')
    const token = (job = new AbortController()),
      signal = token.signal
    if (scope && !valid(scope)) {
      hint('搜索目录无效')
      return
    }
    const dir = scope,
      cwd = dir ? ctx.cwd.replace(/\/$/, '') + '/' + dir : ctx.cwd
    const flags = {
      caseSensitive: !!opts.caseSensitive,
      wholeWord: !!opts.wholeWord,
      useRegex: !!opts.useRegex,
      cwd,
    }
    hint('正在搜索…')
    timer = setTimeout(async () => {
      try {
        const inc = patterns(scope ? '' : include.value),
          exc = patterns(exclude.value),
          opened = new Set(api.openFiles(ctx))
        const accept = (p) =>
          valid(p) &&
          (!openOnly.checked || opened.has(p)) &&
          (!inc.length || inc.some((re) => re.test(p))) &&
          !exc.some((re) => re.test(p))
        const path = (p) => (dir ? dir + '/' + p : p)
        const [n, t, ig] = await Promise.allSettled([
          flags.useRegex ? null : api.paths(ctx, query, signal, cwd),
          api.search(ctx, query, signal, flags),
          ignored.checked ? api.ignored(ctx, cwd, signal) : null,
        ])
        if (signal.aborted) return
        if (t.value?.regexFallbackError) return hint('正则表达式有误：' + t.value.regexFallbackError)
        partial = !!(
          t.status === 'rejected' ||
          t.value?.truncated ||
          t.value?.matches?.length >= 500 ||
          ig.status === 'rejected' ||
          ig.value?.truncated
        )
        const includes = (p) =>
          flags.caseSensitive ? p.includes(query) : p.toLowerCase().includes(query.toLowerCase())
        const nameSet = new Set(
          (n.value?.entries || [])
            .filter((e) => e.kind === 'file' && includes(e.path))
            .map((e) => path(e.path))
            .filter(accept)
        )
        if (t.status === 'rejected' && n.status === 'rejected') return hint('搜索失败，请检查工作目录与权限')
        const matches = (t.value?.matches || [])
          .map((m) => ({ ...m, path: path(m.path) }))
          .filter((m) => accept(m.path) && m.matchRanges?.some((r) => r.end > r.start))
        if (ig.value) {
          const more = ig.value.files.filter((f) => accept(path(f.path)))
          for (const f of more) if (includes(f.path)) nameSet.add(path(f.path))
          // 宿主忽略列表只给文件名，限制补读数量和体积，绝不把截断结果当成全部。
          if (more.length > 40 || flags.useRegex) partial = true
          if (!flags.useRegex) {
            const known = new Set(matches.map((m) => m.path))
            const re = new RegExp(
              (flags.wholeWord ? '\\b' : '') +
                query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
                (flags.wholeWord ? '\\b' : ''),
              flags.caseSensitive ? 'g' : 'gi'
            )
            for (const f of more.slice(0, 40)) {
              if (signal.aborted) return
              const p = path(f.path)
              if (known.has(p)) continue
              if (f.byteLength > 256000 || matches.length >= 500) {
                partial = true
                continue
              }
              const data = await api.textFile(ctx, p, signal).catch(() => null)
              if (!data || data.truncated) {
                partial = true
                continue
              }
              const lines = data.contents.split(/\r?\n/)
              for (let i = 0; i < lines.length; i++) {
                const matchRanges = Array.from(lines[i].matchAll(re), (m) => ({
                  start: m.index,
                  end: m.index + m[0].length,
                }))
                if (matchRanges.length)
                  matches.push({ path: p, lineNumber: i + 1, lineContent: lines[i], matchRanges })
                if (matches.length >= 500) {
                  partial = true
                  break
                }
              }
            }
          }
        }
        if (signal.aborted) return
        names = [...nameSet]
        rows = matches
        draw()
        list.scrollTop = 0
        if (n.value?.truncated) summary.title = '文件名结果已被截断'
      } catch (e) {
        if (!signal.aborted) hint(e.message)
      }
    }, 170)
  }
  async function replace(hits, all = false) {
    if (!hits.length || busy || !job || (all && partial)) return
    const { ctx } = current(),
      value = replacement.value,
      { signal } = job
    const batch = new Map()
    for (const r of hits) {
      if (!batch.has(r.path)) batch.set(r.path, [])
      batch.get(r.path).push(r)
    }
    busy = true
    sync()
    let written = 0
    try {
      const changes = []
      for (const [p, rs] of batch) {
        const f = await api.textFile(ctx, p, signal, true)
        if (f.readOnly || f.truncated || typeof f.contents !== 'string') throw Error('不支持完整写入：' + p)
        const after = replaceLines(f.contents, rs, value)
        if (after !== f.contents) changes.push({ p, before: f.contents, after })
      }
      if (!changes.length) return flash('替换前后没有差异')
      const preview = hits
        .slice(0, 35)
        .map(
          (r) =>
            r.path +
            ' · ' +
            r.lineNumber +
            '\n− ' +
            r.lineContent.slice(0, 250) +
            '\n+ ' +
            replaceLines(r.lineContent, [{ ...r, lineNumber: 1 }], value).slice(0, 250)
        )
        .join('\n\n')
      if (
        !(await ask(
          '确认替换 ' + changes.length + ' 个文件？',
          ctx.cwd + '\n' + (hits.length > 35 ? '仅预览前 35 行\n' : '') + preview,
          { ok: '写入文件', danger: true, signal }
        ))
      )
        return
      for (const c of changes) {
        const f = await api.textFile(ctx, c.p, signal, true)
        if (f.contents !== c.before || f.readOnly || f.truncated)
          throw Error('文件已变化，请刷新搜索：' + c.p)
      }
      for (const c of changes) {
        await api.writeText(ctx, c.p, c.before, c.after, signal)
        written++
      }
      flash('已替换 ' + written + ' 个文件')
    } catch (e) {
      if (!signal.aborted || written) flash('已写入 ' + written + ' 个文件。' + e.message)
    } finally {
      busy = false
      if (!signal.aborted) {
        sync()
        if (written) search()
      }
    }
  }
  function context(row, source) {
    if (!visible()) return []
    const hit = rows[row?.dataset.index],
      key = row?.dataset.group
    const range = hit?.matchRanges[source?.closest('mark')?.dataset.range]
    const p = hit?.path || key?.slice(1) || row?.dataset.path
    const target = hit
      ? [hit]
      : rows.filter((r) => (key?.startsWith('d') ? r.path.startsWith(p + '/') : r.path === p))
    if (!p) return []
    return [
      range &&
        action('复制匹配文本', () =>
          navigator.clipboard.writeText(hit.lineContent.slice(range.start, range.end))
        ),
      hit && action('复制匹配行', () => navigator.clipboard.writeText(hit.lineContent)),
      range &&
        !replacement.parentElement.hidden &&
        action('仅替换此处…', () => replace([{ ...hit, matchRanges: [range] }])),
      action('在文件树中显示', () => reveal(p)),
      !replacement.parentElement.hidden &&
        target.length &&
        action(hit ? '替换此行…' : '替换此项…', () => replace(target), !partial || !!hit),
      action('从结果中移除', () => {
        rows = rows.filter((r) => !target.includes(r))
        names = names.filter((n) => n !== p)
        draw()
      }),
      '-',
    ]
  }
  function start(dir) {
    const { view } = current()
    if (!view) return
    box.hidden = false
    scope = dir ?? view.scope ?? ''
    input.value = view.query || ''
    include.value = scope ? './' + scope : dir !== undefined ? '' : view.include || ''
    exclude.value = view.exclude || ''
    openOnly.checked = !!view.openOnly
    ignored.checked = !!view.ignored
    if (scope) box.querySelector('.rc-scope').hidden = false
    search()
    input.focus()
  }
  const container = list.parentElement
  function unzoom() {
    if (!container.classList.contains('rc-search-large')) return false
    if (container.matches(':popover-open')) container.hidePopover()
    container.removeAttribute('popover')
    container.classList.remove('rc-search-large')
    return true
  }
  function hide() {
    stop()
    box.hidden = true
    unzoom()
  }
  container.addEventListener('beforetoggle', (e) => {
    if (e.target === container && e.newState === 'closed') container.classList.remove('rc-search-large')
  })

  function toggleAll() {
    if (closed.size) closed.clear()
    else for (const r of list.querySelectorAll('[data-group]')) closed.add(r.dataset.group)
    draw()
  }
  box.oninput = (e) => {
    if (e.target === include) scope = ''
    if (e.target !== replacement) search()
  }
  box.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    e.stopPropagation()
    const opt = b.dataset.opt
    if (opt) {
      opts[opt] = !opts[opt]
      save('searchFlags', opts)
      search()
      return
    }
    switch (b.dataset.rc) {
      case 'replace':
        replacement.parentElement.hidden = !replacement.parentElement.hidden
        if (!replacement.parentElement.hidden) replacement.focus()
        break
      case 'filters': {
        const s = box.querySelector('.rc-scope')
        s.hidden = !s.hidden
        break
      }
      case 'layout':
        tree = !tree
        save('searchTree', tree)
        draw()
        break
      case 'collapse':
        toggleAll()
        break
      case 'zoom':
        if (!unzoom()) {
          container.classList.add('rc-search-large')
          container.popover = 'manual'
          container.showPopover()
          input.focus()
        }
        break
      case 'reset':
        input.value = ''
        search()
        input.focus()
        break
      case 'replace-all':
        report(() => replace(rows, true))
        break
    }
    sync()
  }
  function toggle(key) {
    if (!closed.delete(key)) closed.add(key)
    draw()
  }
  return { start, hide, search, context, toggle, input, box, unzoom }
}
