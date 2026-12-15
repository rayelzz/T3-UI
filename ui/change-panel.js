import { button, element, esc, flash, load, save } from './common.js'
import { changeList } from './change-list.js'

function confirmAction(branch, count, amend, ai, push, signal) {
  const action = amend ? '修改上次提交' : '提交'
  const label = push ? action + '并推送' : action
  const dialog = element(
    'dialog',
    'rc-ui rc-project-dialog',
    `
    <form method="dialog">
      <h2>${label}</h2>
      <div class="rc-action-target">当前分支 <b>${esc(branch)}</b> · 已选 ${count} 个文件</div>
      ${amend ? '<p>这会替换当前分支的最后一次提交。</p>' : ''}
      ${ai ? '<p>T3 将根据勾选的改动生成提交信息，生成后直接提交。</p>' : ''}
      ${push ? '<p>提交成功后，将该分支上尚未推送的提交一起推送到远程仓库。</p>' : ''}
      <div class="rc-action-buttons"><button value="cancel" autofocus>取消</button><button value="confirm">${label}</button></div>
    </form>`
  )
  document.body.append(dialog)
  return new Promise((resolve) => {
    const cancel = () => dialog.close('cancel')
    signal.addEventListener('abort', cancel, { once: true })
    dialog.onclose = () => {
      signal.removeEventListener('abort', cancel)
      dialog.remove()
      resolve(!signal.aborted && dialog.returnValue === 'confirm')
    }
    dialog.showModal()
  })
}

export function changePanel(api, anchor, fileIcon) {
  const panel = element(
    'div',
    'rc-changes',
    `
    <div class="rc-change-head"><span>Git</span>
      ${button('as-list', 'list', '文件列表')}${button('as-tree', 'tree', '文件树')}
      ${button('reload-changes', 'refresh', '刷新改动')}
    </div>
    <div class="rc-list rc-change-list" aria-label="Git 改动"></div>
    <div class="rc-commit-card">
      <div><label><input type="checkbox">修改上次提交</label><button type="button" class="rc-write">用 AI 写</button></div>
      <textarea rows="2" maxlength="10000" spellcheck="false" aria-label="提交信息"></textarea>
      <div role="status" class="rc-commit-status"></div>
      <div class="rc-commit-buttons"><button type="button">提交</button><button type="button">提交并推送</button></div>
    </div>`
  )
  panel.hidden = true
  anchor.after(panel)
  const $ = (selector) => panel.querySelector(selector)
  const list = $('.rc-change-list'),
    card = $('.rc-commit-card')
  const asTree = $('[data-rc=as-tree]'),
    asList = $('[data-rc=as-list]'),
    reload = $('[data-rc=reload-changes]')
  const amend = $('input'),
    write = $('.rc-write'),
    input = $('textarea'),
    notice = $('[role=status]')
  const [commit, push] = card.querySelectorAll('.rc-commit-buttons button')
  const cache = new Map()
  let tree = load('changeView', 'list') === 'tree'
  let ctx, meta, state, life, request, diff, loading
  const rows = changeList(list, fileIcon, controls, (file, repo) => {
    if (!api.currentContext(ctx)) return
    diff?.abort()
    diff = new AbortController()
    if (!repo) api.openDiff(ctx, file.path, diff.signal)
    else if (file.code !== 'D') api.open(ctx, repo.relative + '/' + file.path)
    else flash('请在子仓库中查看已删除文件的差异')
  })
  const selected = () => state.files.filter((f) => f.checked)
  function controls() {
    const { busy, ai, error, head } = state
    const count = selected().length
    const locked = !!busy || loading || !state.loaded || !meta?.refName
    const conflict = state.files.some((f) => f.code === 'U')
    const invalid = (!count && !head) || (head && !input.value.trim()) || conflict
    card.hidden = !meta?.isRepo
    amend.checked = !!head
    amend.disabled = locked || ai
    write.disabled = !!busy || !!head || !!input.value.trim()
    write.setAttribute('aria-pressed', String(ai))
    write.title = input.value.trim() ? '清空手写信息后可使用 AI' : '提交时由 T3 生成提交信息'
    input.disabled = !!busy || ai
    input.placeholder = ai ? '提交时由 T3 根据勾选的改动生成信息，生成后直接提交' : '提交信息（⌘ ↵ 提交）'
    commit.textContent = head && !count ? '修改上次提交' : `提交 ${count} 个文件`
    commit.disabled = locked || invalid
    push.disabled = commit.disabled || !(meta?.hasPrimaryRemote || meta?.hasUpstream)
    push.title = meta?.hasPrimaryRemote || meta?.hasUpstream ? '提交并推送到远程仓库' : '没有可推送的远程仓库'
    notice.textContent =
      busy || error || (!meta?.refName ? '请先切换到分支' : conflict ? '请先解决文件冲突' : '')
    notice.toggleAttribute('data-error', !!error)
    reload.disabled = !!busy || loading || !ctx
    asList.setAttribute('aria-pressed', String(!tree))
    asTree.setAttribute('aria-pressed', String(tree))
  }
  function draw() {
    controls()
    if (state.loaded && meta?.isRepo) return rows.draw(state, tree)
    const text =
      meta === null
        ? '无法读取 Git 状态'
        : meta && !meta.isRepo
          ? '当前目录不在 Git 仓库中'
          : loading || !meta
            ? '正在读取改动…'
            : '未能读取改动，请刷新重试'
    list.innerHTML = `<div class="rc-hint" role="status">${text}</div>`
  }
  function setTree(value) {
    tree = value
    save('changeView', tree ? 'tree' : 'list')
    draw()
  }
  asList.onclick = () => setTree(false)
  asTree.onclick = () => setTree(true)
  async function read(force = false) {
    if (!ctx || state.busy) return
    request?.abort()
    request = new AbortController()
    const { signal } = request
    loading = true
    if (!state.loaded) draw()
    else controls()
    try {
      if (force) await api.branches.refreshStatus(ctx)
      if (signal.aborted || !meta?.isRepo) return
      const result =
        meta.hasWorkingTreeChanges || meta.workingTree?.filesOmitted
          ? await api.branches.changes(ctx, meta, signal)
          : { files: [], nested: [] }
      if (signal.aborted) return
      const previous = new Map(state.files.map((f) => [f.path, f]))
      for (const file of result.files) {
        const old = previous.get(file.path)
        file.checked = old && (old.code === '?') === (file.code === '?') ? old.checked : file.code !== '?'
      }
      if (!state.loaded) state.error = ''
      Object.assign(state, result, { loaded: true })
    } catch (err) {
      if (!signal.aborted) {
        state.loaded = false
        state.error = err.message
      }
    } finally {
      if (!signal.aborted) {
        loading = false
        draw()
      }
    }
  }
  function refresh() {
    if (!ctx || state.busy) return
    state.error = ''
    return read(true)
  }
  reload.onclick = refresh
  input.oninput = () => {
    state.message = input.value
    state.error = ''
    controls()
  }
  write.onclick = () => {
    state.ai = !state.ai
    controls()
    if (!state.ai) input.focus()
  }
  amend.onchange = async () => {
    const target = state
    const { signal } = life
    if (amend.checked) {
      target.busy = '正在读取上次提交…'
      controls()
      try {
        const last = await api.branches.lastCommit(ctx, signal)
        if (!signal.aborted) {
          target.head = last.sha
          target.draft = target.message
          target.message = target.message || last.message
          target.error = ''
        }
      } catch (err) {
        target.error = err.message
      } finally {
        target.busy = ''
      }
    } else {
      target.head = null
      target.message = target.draft || ''
    }
    if (state === target) {
      input.value = target.message
      controls()
      if (!signal.aborted) input.focus()
    }
  }
  async function submit(withPush) {
    if ((withPush ? push : commit).disabled || !api.currentContext(ctx)) return
    const target = state,
      context = ctx,
      branch = meta.refName,
      { signal } = life
    const files = selected()
    const { head, message, files: previous } = target
    const ai = target.ai || !message.trim()
    if ((head || ai || withPush) && !(await confirmAction(branch, files.length, head, ai, withPush, signal)))
      return
    if (signal.aborted || target.busy || !api.currentContext(context)) return
    if (
      loading ||
      !target.loaded ||
      previous !== target.files ||
      selected().length !== files.length ||
      files.some((f) => !f.checked)
    ) {
      target.error = '改动已更新，请核对勾选后重试'
      return controls()
    }
    let committed = false
    target.error = ''
    target.busy = ai ? '正在生成提交信息并提交…' : '正在提交…'
    controls()
    rows.checks()
    try {
      const result = await api.branches.commit(context, branch, files, ai ? '' : message.trim(), head, signal)
      committed = true
      Object.assign(target, { head: null, ai: false, draft: '', message: '' })
      if (state === target) input.value = ''
      if (result.indexSyncFailed) throw Error('暂存区未同步，请核对 Git 状态')
      if (withPush) {
        target.busy = '已提交，正在推送…'
        if (state === target) controls()
        await api.branches.perform(context, 'push', null, branch, signal)
      }
      if (api.currentContext(context))
        flash(withPush ? '已提交并推送到 ' + branch : head ? '已修改上次提交' : '已提交到 ' + branch)
    } catch (err) {
      target.error = (committed ? '已在本地提交。' : '') + err.message
    } finally {
      target.busy = ''
      if (state === target) {
        rows.checks()
        await read(true)
      }
    }
  }
  commit.onclick = () => submit(false)
  push.onclick = () => submit(true)
  input.onkeydown = (e) => {
    if (e.isComposing || e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    e.preventDefault()
    e.stopPropagation()
    submit(false)
  }
  function clear() {
    request?.abort()
    diff?.abort()
    life?.abort()
    state = ctx = meta = null
    loading = false
    panel.hidden = true
  }
  function update(next, value, changed) {
    if (!next) {
      if (ctx) clear()
      return
    }
    const same =
      ctx?.folder === next.folder && meta?.refName === value?.refName && meta?.isRepo === value?.isRepo
    const updateFiles = changed || meta?.hasWorkingTreeChanges !== value?.hasWorkingTreeChanges
    const sameSession = ctx?.key === next.key
    if (same && sameSession && meta === value && !changed) return
    if (!same || !sameSession) {
      life?.abort()
      diff?.abort()
      life = new AbortController()
    }
    ctx = next
    meta = value
    if (same) {
      if (updateFiles) read()
      else controls()
      return
    }
    request?.abort()
    const key = JSON.stringify([ctx.folder, meta?.refName])
    if (!cache.has(key))
      cache.set(key, {
        name: ctx.cwd.split('/').pop(),
        files: [],
        nested: [],
        closed: new Set(),
        message: '',
      })
    state = cache.get(key)
    input.value = state.message
    panel.hidden = false
    list.scrollTop = 0
    draw()
    read()
  }
  return { update, refresh, destroy: clear }
}
