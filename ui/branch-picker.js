import { report } from './actions.js'
import { element, esc, flash, load, save, svg } from './common.js'

const groups = [
  ['local', '本地'],
  ['remote', '远程'],
  ['tags', '标签'],
]
const commands = [
  ['pull', 'pull', '拉取'],
  ['push', 'push', '推送'],
  ['fetch', 'refresh', '获取'],
  ['new', 'plus', '新建分支…'],
  ['worktree', 'git', '新建工作树'],
  ['history', 'history', '历史…'],
  ['changes', 'changes', '本地改动'],
]
const hint = (s) => `<div class="rc-hint" role="status">${esc(s)}</div>`
const row = (action, icon, label, extra = '') =>
  `<button type="button" data-action="${action}" ${extra}>${svg(icon)}<span>${esc(label)}</span></button>`
function matchesName(name, query) {
  const text = name.toLowerCase()
  let from = 0
  for (const char of query) {
    const index = text.indexOf(char, from)
    if (index < 0) return false
    from = index + char.length
  }
  return true
}
const canCreate = (name) =>
  name &&
  !name.startsWith('-') &&
  !name.endsWith('.') &&
  !/[\s~^:?*\[\\\x00-\x1f\x7f]/.test(name) &&
  !name.includes('..') &&
  !name.includes('@{') &&
  name !== 'HEAD' &&
  name.split('/').every((part) => part && !part.startsWith('.') && !part.endsWith('.lock'))

export function branchPicker(api, panel, tools, showChanges, refresh) {
  const badge = panel.querySelector('.rc-branch')
  const label = badge.querySelector('span')
  const menu = element(
    'div',
    'rc-ui rc-popup rc-branches',
    `
    <label class="rc-find">${svg('search')}<input type="search" autocomplete="off" aria-label="搜索或新建分支" placeholder="搜索或新建分支"></label>
    <div class="rc-branch-list"></div><div role="status" class="rc-git-message"></div>`
  )
  menu.popover = 'auto'
  menu.setAttribute('role', 'dialog')
  menu.setAttribute('aria-label', '分支与 Git 操作')
  document.body.append(menu)
  const search = menu.querySelector('label'),
    input = menu.querySelector('input')
  const list = menu.querySelector('.rc-branch-list'),
    message = menu.querySelector('.rc-git-message')
  const folds = load('branchGroups', { local: true, remote: false, tags: false })
  let ctx, meta, session, pending
  // 大仓库保留完整滚动高度。搜索仍匹配全量数据，按钮只在视口附近创建。
  const blocks = new IntersectionObserver(
    (items) => {
      for (const { target, isIntersecting } of items) {
        if (!session || target.parentElement !== list) continue
        if (isIntersecting) fill(target)
        else if (!target.contains(document.activeElement)) target.replaceChildren()
      }
    },
    { root: list, rootMargin: '480px 0px' }
  )
  function fill(block) {
    if (block.firstElementChild) return
    const start = Number(block.dataset.start)
    block.innerHTML = session.options
      .slice(start, Number(block.dataset.end))
      .map((r, i) => refRow(r, start + i))
      .join('')
  }
  function refRow(r, i, prefix = '', depth = 0) {
    const used = !r.current && r.worktreePath
    const info = used ? '已在其他工作树使用 · ' + r.worktreePath : r.name
    return `<div class="rc-ref-line" style="--depth:${depth}"><button type="button" class="rc-ref-row" data-ref="${i}" aria-current="${!!r.current}" title="${esc(info)}" ${used ? 'disabled' : ''}>
      ${svg('check')}<span>${esc(r.name.slice(prefix.length))}</span>${used ? '<small>已占用</small>' : ''}</button><button type="button" aria-label="分支操作" data-ref-menu="${i}">${svg('more')}</button></div>`
  }

  function update(next, status, current) {
    if (session && session.ctx.key !== next?.key) close()
    const changed =
      next && ctx?.folder === next.folder && meta?.isRepo && status?.isRepo && meta.refName !== status.refName
    ctx = next
    meta = status
    const name = meta?.isRepo ? meta.refName || '分离 HEAD' : current?.branch
    badge.hidden = !ctx || meta?.isRepo === false || !name
    if (label.textContent !== (name || '')) label.textContent = name || ''
    badge.title = (name || '') + ' · 切换分支'
    badge.setAttribute('aria-label', badge.title)
    if (changed && !pending) {
      api.branches.refreshFiles(ctx)
      if (session) {
        if (session.history || session.push) return close()
        session.branch = meta.refName
        if (session.refs) readBranches(session)
      }
    }
  }
  function place() {
    if (!session) return
    const r = session.anchor.getBoundingClientRect()
    const below = innerHeight - r.bottom - 12,
      above = r.top - 12
    const side = Math.max(below, above) < 315 && innerWidth - r.right > 320
    const down = below >= Math.min(410, menu.scrollHeight) || below >= above
    menu.style.maxHeight = Math.min(620, Math.max(130, side ? innerHeight - 16 : down ? below : above)) + 'px'
    menu.style.left =
      Math.max(8, Math.min(side ? r.right + 5 : r.left, innerWidth - menu.offsetWidth - 8)) + 'px'
    menu.style.top =
      Math.max(
        8,
        side
          ? Math.min(r.top, innerHeight - menu.offsetHeight - 8)
          : down
            ? r.bottom + 4
            : r.top - menu.offsetHeight - 4
      ) + 'px'
  }
  function close() {
    if (menu.matches(':popover-open')) menu.hidePopover()
  }
  menu.onbeforetoggle = (event) => {
    if (event.newState !== 'closed') return
    blocks.disconnect()
    session?.life.abort()
    session?.anchor.setAttribute('aria-expanded', 'false')
    session = null
  }
  function groupedRefs(s, refs, key, depth = 0, prefix = '') {
    const groups = new Map()
    for (const r of refs) {
      const rest = r.name.slice(prefix.length)
      const dir = rest.includes('/') ? rest.split('/')[0] + '/' : ''
      if (!groups.has(dir)) groups.set(dir, [])
      groups.get(dir).push(r)
    }
    let html = ''
    for (const [dir, items] of groups) {
      if (dir && items.length > 1 && depth < 6) {
        const id = key + ':' + prefix + dir
        const expanded = s.expanded.has(id) ? s.expanded.get(id) : items.some((r) => r.current)
        html +=
          '<button class="rc-ref-folder" data-ref-dir="' +
          esc(id) +
          '" aria-expanded="' +
          expanded +
          '" style="--depth:' +
          depth +
          '">' +
          svg(expanded ? 'down' : 'right') +
          svg('folder') +
          '<span>' +
          esc(dir.slice(0, -1)) +
          '</span><small>' +
          items.length +
          '</small></button>'
        if (expanded) html += groupedRefs(s, items, key, depth + 1, prefix + dir)
      } else
        for (const r of items) {
          const index = s.options.push(r) - 1
          html += refRow(r, index, prefix, depth)
        }
    }
    return html
  }
  function entries(s, key, name, rows, query) {
    const lower = query.toLowerCase()
    const matches = query ? rows.filter((r) => matchesName(r.name, lower)) : rows
    if (query && !matches.length) return ''
    const open = !!query || (folds[key] ?? key === 'recent')
    const title = `<button type="button" class="rc-ref-group" data-group="${key}" aria-expanded="${open}">${svg(open ? 'down' : 'right')}<span>${name}</span><small>${matches.length}</small></button>`
    if (!open) return title
    if (matches.length > 8) {
      const current = matches.findIndex((r) => r.current)
      if (current > 0) matches.unshift(...matches.splice(current, 1))
    }
    if (!query && key !== 'recent' && matches.length <= 200) return title + groupedRefs(s, matches, key)
    const start = s.options.length
    for (const r of matches) s.options.push(r)
    if (matches.length <= 200) return title + matches.map((r, i) => refRow(r, start + i)).join('')
    let html = title
    for (let i = start; i < s.options.length; i += 48) {
      const end = Math.min(s.options.length, i + 48)
      html += `<div class="rc-ref-block" data-start="${i}" data-end="${end}" style="--rows:${end - i}"></div>`
    }
    return html
  }
  function render() {
    const s = session
    if (!s || s.history || s.push || pending) return
    const q = input.value.trim()
    const scroll = list.scrollTop
    const key = list.querySelector('.rc-keyboard')?.dataset
    s.options = []
    let html = ''
    if (!q && !s.creating) {
      for (const [id, icon, text] of commands) {
        const noRemote = ['pull', 'push', 'fetch'].includes(id) && !meta?.hasPrimaryRemote
        const detached = !s.branch && ['pull', 'push', 'worktree'].includes(id)
        const disabled = noRemote ? '未配置远程仓库' : detached ? '请先切换到本地分支' : ''
        html += row(id, icon, text, disabled ? `disabled title="${disabled}"` : '')
      }
    }
    if (s.refs) {
      const all = [...s.refs, ...(s.tags || [])]
      const exact = all.find((r) => r.name === q)
      if (q && !exact && canCreate(q) && (s.tags || s.tagError))
        html += row('create', 'plus', '新建分支 ' + q)
      if (!q && s.creating) html += hint('输入分支名后按回车，从当前提交新建并切换。')
      const recent =
        !q && s.refs.length > 8
          ? load('recentRefs:' + s.ctx.folder, [])
              .map((n) => s.refs.find((r) => r.name === n))
              .filter((r) => r && !r.current)
          : []
      if (recent.length) html += entries(s, 'recent', '最近', recent, q)
      for (const [key, name] of groups) {
        if (key === 'tags' && !s.tags) {
          if (!q) html += hint(s.tagError || '正在读取标签…')
          continue
        }
        html += entries(
          s,
          key,
          name,
          all.filter((r) => r.type === key && !recent.includes(r)),
          q
        )
      }
      if (!html) html = hint(!s.tags && !s.tagError ? '正在读取标签…' : '没有匹配项，请检查分支名')
    } else html += hint(s.error || '正在读取分支…')
    blocks.disconnect()
    list.innerHTML = html
    if (key?.action) list.querySelector(`[data-action="${key.action}"]`)?.classList.add('rc-keyboard')
    if (key?.ref) list.querySelector(`[data-ref="${key.ref}"]`)?.classList.add('rc-keyboard')
    for (const block of list.querySelectorAll('.rc-ref-block')) blocks.observe(block)
    list.scrollTop = scroll
    place()
  }
  function show(event) {
    event.preventDefault()
    event.stopPropagation()
    const anchor = event.currentTarget
    if (session) {
      const same = session.anchor === anchor
      close()
      if (same) return
    }
    if (!api.currentContext(ctx)) return
    const s = {
      ctx,
      anchor,
      branch: meta?.refName,
      life: new AbortController(),
      options: [],
      expanded: new Map(),
    }
    session = s
    anchor.setAttribute('aria-expanded', 'true')
    menu.showPopover({ source: anchor })
    input.value = ''
    input.placeholder = '搜索或新建分支'
    search.hidden = false
    list.scrollTop = 0
    message.textContent = ''
    if (!meta?.isRepo || pending) {
      search.hidden = true
      list.innerHTML = hint(
        pending
          ? 'Git 操作正在进行中'
          : meta?.isRepo === false
            ? '当前目录不在 Git 仓库中'
            : '暂时无法读取 Git 状态'
      )
      place()
      return
    }
    render()
    input.focus({ preventScroll: true })
    readBranches(s)
  }
  function readBranches(s) {
    const signal = s.life.signal
    const request = (s.request = Symbol())
    api.branches
      .refs(s.ctx, signal)
      .then((rows) => {
        if (s.request !== request) return
        s.refs = rows
          .map((r) => ({ ...r, type: r.isRemote ? 'remote' : 'local' }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      })
      .catch((err) => {
        s.error = err.message
      })
      .finally(() => {
        if (session === s) render()
      })
    api.branches
      .tags(s.ctx, signal, !s.branch)
      .then((data) => {
        if (s.request !== request) return
        s.tags = data.tags.map((name) => ({
          name,
          type: 'tags',
          current: !s.branch && data.points[0] === name,
        }))
      })
      .catch((err) => {
        s.tagError = err.message
      })
      .finally(() => {
        if (session === s) render()
      })
  }
  function back() {
    session.history = session.push = null
    message.textContent = ''
    search.hidden = false
    render()
    list.scrollTop = 0
    input.focus()
  }
  async function history() {
    const s = session
    if (!s.history) s.history = []
    const records = s.history
    search.hidden = true
    list.innerHTML = row('back', 'back', '提交历史') + hint('正在读取历史…')
    place()
    try {
      const result = await api.branches.history(s.ctx, s.life.signal, records.length)
      if (session !== s || records !== s.history) return
      const prev = records.length
      records.push(...result.commits)
      list.innerHTML =
        row('back', 'back', '提交历史') +
        records
          .map(
            ([sha, subject, author, date]) =>
              `<button type="button" class="rc-commit" data-commit="${esc(sha)}" title="${esc(subject)}"><span>${esc(subject)}</span><small>${sha.slice(0, 8)} · ${esc(author)} · ${esc(date)}</small></button>`
          )
          .join('') +
        (result.more ? row('history', 'down', '加载更多') : '')
      if (!records.length) list.innerHTML += hint('当前分支还没有提交')
      place()
      if (prev) list.children[prev + 1]?.scrollIntoView({ block: 'start' })
    } catch (err) {
      if (session === s && records === s.history)
        list.innerHTML = row('back', 'back', '提交历史') + hint(err.message)
    }
  }
  async function act(action, name) {
    const s = session
    if (!s || pending || !api.currentContext(s.ctx)) return
    message.textContent = ''
    if (action === 'back') return back()
    if (action === 'history') return history()
    if (action === 'changes') {
      close()
      showChanges()
      return
    }
    if (action === 'new') {
      s.creating = true
      input.placeholder = '输入新分支名，回车创建'
      render()
      input.focus()
      return
    }
    if (action === 'push' && !s.push) {
      s.push = true
      search.hidden = true
      list.innerHTML =
        row('back', 'back', '返回') +
        hint('将 ' + s.branch + ' 的本地提交推送到远程仓库。') +
        row('push', 'push', '确认推送')
      place()
      return
    }
    if (action === 'create') {
      name = input.value.trim()
      if (!canCreate(name)) return
    }
    pending = s
    menu.setAttribute('aria-busy', 'true')
    message.textContent = '正在执行 Git 操作…'
    place()
    try {
      const text = await api.branches.perform(s.ctx, action, name, s.branch, s.life.signal)
      if (session === s) close()
      if (api.currentContext(s.ctx)) {
        refresh(action)
        if (typeof text === 'string') flash(text)
      }
    } catch (err) {
      if (session === s) {
        message.textContent = err.message
        place()
      } else if (api.currentContext(s.ctx)) flash(err.message)
    } finally {
      pending = null
      menu.removeAttribute('aria-busy')
      if (session && session !== s) close()
    }
  }
  function more(e, button) {
    const r = session?.options[Number(button.dataset.refMenu ?? button.dataset.ref)]
    if (!r || pending) return
    e.preventDefault()
    e.stopPropagation()
    const rect = button.getBoundingClientRect()
    const at = { target: badge, clientX: e.clientX || rect.left, clientY: e.clientY || rect.bottom }
    close()
    report(() => tools.refMenu(at, r))
  }
  list.oncontextmenu = (e) => {
    const b = e.target.closest('[data-ref],[data-ref-menu]')
    if (b) more(e, b)
  }
  function choose(ref) {
    if (ref.current) return close()
    if (!ref.worktreePath) {
      const key = 'recentRefs:' + session.ctx.folder
      save(key, [ref.name, ...load(key, []).filter((n) => n !== ref.name)].slice(0, 6))
      close()
      report(() => tools.switchRef(ref))
    }
  }
  list.onclick = (event) => {
    const button = event.target.closest('button')
    if (!session || !button || pending) return
    if (button.dataset.refDir) {
      session.expanded.set(button.dataset.refDir, button.getAttribute('aria-expanded') !== 'true')
      render()
      return
    }
    if (button.dataset.refMenu !== undefined) return more(event, button)
    const { ref, group, action, commit } = button.dataset
    if (group) {
      if (input.value.trim()) return
      folds[group] = !folds[group]
      save('branchGroups', folds)
      render()
    } else if (ref !== undefined) choose(session.options[Number(ref)])
    else if (commit) {
      const target = session.ctx
      close()
      api.openCommit(target, commit)
    } else if (action) act(action)
  }
  input.oninput = () => {
    message.textContent = ''
    list.querySelector('.rc-keyboard')?.classList.remove('rc-keyboard')
    list.scrollTop = 0
    render()
  }
  menu.onkeydown = (event) => {
    if (!session || event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (session.history || session.push) back()
      else close()
    } else if (event.key === 'Enter' && event.target === input) {
      event.preventDefault()
      event.stopPropagation()
      if (pending) return
      const selected = list.querySelector('.rc-keyboard')
      if (selected) return selected.click()
      const q = input.value.trim()
      if (!q || !session.refs) return
      const exact = session.options.find((r) => r.name === q)
      if (exact) choose(exact)
      else if (!canCreate(q)) list.querySelector('[data-ref]:not(:disabled)')?.click()
      else if (session.tags || session.tagError) act('create')
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && !search.hidden) {
      event.preventDefault()
      event.stopPropagation()
      const buttons = [
        ...list.querySelectorAll('button:not(:disabled):not([data-group]):not([data-ref-menu])'),
      ]
      if (!buttons.length) return
      const current = list.querySelector('.rc-keyboard')
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = current
        ? (buttons.indexOf(current) + step + buttons.length) % buttons.length
        : step > 0
          ? 0
          : buttons.length - 1
      current?.classList.remove('rc-keyboard')
      buttons[next].classList.add('rc-keyboard')
      buttons[next].scrollIntoView({ block: 'nearest' })
      input.focus()
    }
  }
  badge.popoverTargetElement = menu
  badge.setAttribute('aria-haspopup', 'dialog')
  badge.setAttribute('aria-expanded', 'false')
  badge.onclick = show
  window.addEventListener('resize', close)
  return {
    update,
    destroy() {
      window.removeEventListener('resize', close)
      close()
      menu.remove()
    },
  }
}
