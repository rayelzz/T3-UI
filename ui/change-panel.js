import { button, element, esc, flash, load, save } from './common.js'
import { popup, action, group, option, ask, output, report } from './actions.js'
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

export function changePanel(api, anchor, fileIcon, tools) {
  const panel = element(
    'div',
    'rc-changes',
    `
    <div class="rc-change-head"><span>Git</span>
      ${button('as-list', 'list', '文件列表')}${button('as-tree', 'tree', '文件树')}
      ${button('reload-changes', 'refresh', '刷新改动')}${button('git-more', 'more', '更多 Git 操作')}
    </div>
    <div class="rc-list rc-change-list" aria-label="Git 改动"></div>
    <div class="rc-commit-card">
      <div><label><input type="checkbox">修改上次提交</label><button type="button" class="rc-write">用 AI 写</button>${button('compose-more', 'more', '提交信息选项')}</div>
      <textarea rows="2" maxlength="10000" spellcheck="false" aria-label="提交信息"></textarea>
      <div role="status" class="rc-commit-status"></div>
      <div class="rc-commit-buttons"><button type="button">提交</button><button type="button">提交并推送</button>${button('commit-more', 'down', '提交选项')}</div>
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
  const rows = changeList(
    list,
    fileIcon,
    controls,
    (file, repo) => {
      if (!api.currentContext(ctx)) return
      diff?.abort()
      diff = new AbortController()
      if (!repo) api.openDiff(ctx, file.path, diff.signal)
      else if (file.code !== 'D') api.open(ctx, repo.relative + '/' + file.path)
      else flash('请在子仓库中查看已删除文件的差异')
    },
    async (event, node, batch) => {
      const target = state,
        signal = life.signal
      const items = await tools.rowItems(node, batch, choose)
      if (state === target && !signal.aborted) popup(event, items, signal, '改动操作')
    },
    choose
  )
  async function choose(files, value) {
    if (!state || loading || state.busy) return
    if (state.staging) {
      const paths = tools.pathsOf(files.filter((f) => f.checked !== value || f.partial))
      if (!paths.length) return
      return tools.bind().change(value ? '暂存' : '取消暂存', value ? 'stage' : 'unstage', { paths })
    }
    for (const f of files) f.checked = value
    rows.checks()
    controls()
  }
  const selected = () => state.files.filter((f) => f.checked)
  function controls() {
    const { busy, error, head } = state
    const count = selected().length
    const locked = !!busy || loading || !state.loaded || !meta?.refName
    const conflict = state.files.some((f) => f.code === 'U')
    const invalid = (!count && !head) || (head && !input.value.trim()) || conflict
    card.hidden = !meta?.isRepo
    amend.checked = !!head
    amend.disabled = locked || state.staging
    write.disabled = locked || !count
    write.title = '通过当前 T3 会话起草，或使用 T3 原生生成并提交'
    input.disabled = !!busy
    input.placeholder = state.staging ? '填写提交信息，仅提交暂存区' : '提交信息（⌘ ↵ 提交）'
    $('[data-rc=git-more]').disabled = !!busy || loading || !meta?.isRepo
    $('.rc-change-head span').textContent = state.staging ? 'Git · 暂存区' : 'Git'
    $('[data-rc=compose-more]').disabled = $('[data-rc=commit-more]').disabled = !!busy || loading
    commit.textContent = head && !count ? '修改上次提交' : `提交 ${count} 个文件`
    commit.disabled = locked || invalid || !input.value.trim()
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
    if (meta && !meta.isRepo && !loading && api.branches.init) {
      const btn = element('button', 'rc-init', '初始化 Git 仓库…')
      btn.onclick = () =>
        report(async () => {
          const target = ctx,
            signal = life.signal
          if (await ask('初始化 Git 仓库？', target.cwd, { signal, ok: '初始化' }))
            await api.branches.init(target)
        })
      list.append(btn)
    }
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
      if (state.staging) {
        const index = new Map((await tools.bind().call('index')).map(([p, x, y]) => [p, { x, y }]))
        if (signal.aborted) return
        for (const f of result.files) {
          const entry = index.get(f.path)
          f.staged = !!entry && ![' ', '?', '!'].includes(entry.x)
          f.partial = f.staged && entry.y !== ' '
        }
      }
      const previous = new Map(state.files.map((f) => [f.path, f]))
      for (const file of result.files) {
        const old = previous.get(file.path)
        file.checked = state.staging
          ? file.staged
          : old && (old.code === '?') === (file.code === '?')
            ? old.checked
            : file.code !== '?'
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
  const setMessage = (text) => {
    input.value = text
    input.oninput()
    input.focus()
  }
  function commitItems() {
    const g = tools.bind()
    return [
      action('提交', () => submit(false), !commit.disabled),
      action('提交并推送', () => submit(true), !push.disabled),
      action('提交并同步…', () => submit(true, false, true), !push.disabled && !!meta?.hasUpstream),
      action('修改上次提交', () => amend.click(), !amend.disabled),
      action(
        '撤销上次未推送提交…',
        async () => {
          const last = await api.branches.lastCommit(ctx, g.signal)
          const panelState = state
          if (
            (await g.change(
              '撤销上次提交并保留暂存内容',
              'undo',
              { name: last.sha, message: last.message },
              true
            )) &&
            state === panelState &&
            !input.value
          )
            setMessage(last.message)
        },
        !!g.branch,
        true
      ),
      '-',
      action('附加 Signed-off-by…', async () => {
        const signal = life.signal
        const identity = await g.call('identity')
        const author = await ask('签署声明', '请核对自己的姓名和邮箱', {
          field: '姓名 <邮箱>',
          value: identity,
          signal,
        })
        if (author) setMessage(input.value.trimEnd() + '\n\nSigned-off-by: ' + author)
      }),
      state.staging &&
        option('本次跳过提交钩子', state.skip, () => {
          state.skip = !state.skip
          controls()
        }),
    ]
  }
  function menu(anchor) {
    if (!state || state.busy || loading) return
    const g = tools.bind(),
      signal = life.signal
    const branch = panel.closest('.rc-workspace').querySelector('.rc-branch')
    const run = async (op, title) => {
      if (op !== 'fetch' && !(await ask(title + '？', ctx.cwd + ' · ' + g.branch, { ok: title, signal })))
        return
      const text = await api.branches.perform(g.ctx, op, null, g.branch, signal)
      if (text) flash(text)
      refresh()
    }
    const sort = (key) => {
      state.sort = key
      save('changeSort', key)
      draw()
    }
    const staging = async (value) => {
      if (value === !!state.staging) return
      state.staging = value
      state.head = null
      state.skip = false
      state.loaded = false
      await read(true)
    }
    const files = selected()
    const paths = tools.pathsOf(files)
    const more = async () => {
      const items = await tools.extra(g)
      if (!signal.aborted && g.active()) popup(anchor, items, signal, '仓库管理')
    }
    popup(
      anchor,
      [
        action('拉取…', () => run('pull', '拉取')),
        action('推送…', () => run('push', '推送')),
        action('获取', () => run('fetch', '获取')),
        '-',
        group('提交', commitItems()),
        group('更改', [
          action(state.staging ? '全部暂存' : '全部勾选', () => choose(state.files, true)),
          action(state.staging ? '全部取消暂存' : '全部取消勾选', () => choose(state.files, false)),
          action(
            '储藏已选更改…',
            () => g.change('储藏已选更改', 'stash', { paths, message: 'T3 UI · ' + g.branch }),
            paths.length
          ),
          action(
            '放弃已选更改并保留储藏…',
            () => g.change('回滚并保留储藏', 'stash', { paths, message: 'T3 UI · 回滚备份' }, true),
            paths.length,
            true
          ),
          action(
            '回滚全部已跟踪更改…',
            () =>
              g.change(
                '回滚全部已跟踪更改并保留储藏',
                'stash',
                {
                  paths: tools.pathsOf(state.files.filter((f) => f.code !== '?')),
                  message: 'T3 UI · 回滚备份',
                },
                true
              ),
            state.files.some((f) => f.code !== '?'),
            true
          ),
        ]),
        action('分支与历史…', () => branch.click(), !branch.hidden),
        action('仓库、工作树与储藏…', more),
        '-',
        group('显示与排序', [
          option('文件列表', !tree, () => setTree(false)),
          option('文件树', tree, () => setTree(true)),
          '-',
          option('变更列表', !state.staging, () => staging(false)),
          option('暂存区布局', state.staging, () => staging(true)),
          '-',
          ...[
            ['path', '路径'],
            ['name', '名称'],
            ['status', '状态'],
          ].map(([k, n]) => option('按' + n + '排序', state.sort === k, () => sort(k))),
          option('显示全部仓库', !state.hideNested, () => {
            state.hideNested = !state.hideNested
            draw()
          }),
          action('全部展开', () => {
            state.closed.clear()
            draw()
          }),
          action('全部折叠', () => rows.collapse()),
        ]),
        action('Git 日志', async () => output('最近提交', await g.call('recent'), signal)),
        action('Git 输出', async () =>
          output('仓库状态与侧栏操作', (await g.call('status')) + '\n\n' + g.logs.join('\n'), signal)
        ),
      ],
      signal,
      '更多 Git 操作'
    )
  }
  const bindButton = (key, fn) => {
    const btn = $('[data-rc=' + key + ']')
    btn.onclick = () => report(() => fn(btn))
  }
  bindButton('git-more', menu)
  bindButton('commit-more', (anchor) => popup(anchor, commitItems(), life.signal, '提交选项'))
  bindButton('compose-more', async (anchor) => {
    const g = tools.bind(),
      signal = life.signal
    const [messages, authors] = await Promise.all([
      g.call('messages').catch(() => []),
      g.call('authors').catch(() => []),
    ])
    if (signal.aborted) return
    popup(
      anchor,
      [
        group(
          '最近的提交信息',
          [...new Set(messages)].map((t) => action(t, () => setMessage(t)))
        ),
        group(
          '添加共同作者',
          [...new Set(authors)]
            .slice(0, 20)
            .map((t) => action(t, () => setMessage(input.value.trimEnd() + '\n\nCo-authored-by: ' + t)))
        ),
        group('提交检查', [
          action(
            '检查新增 TODO / FIXME',
            async () => {
              const patch = await g.call(state.staging ? 'staged' : 'check', {
                paths: tools.pathsOf(selected()),
              })
              const lines = patch.split('\n').filter((l) => /^\+[^+].*(TODO|FIXME)/i.test(l))
              await output('检查新增 TODO / FIXME', lines.join('\n') || '当前差异片段未发现新增标记', signal)
            },
            selected().length
          ),
        ]),
      ],
      signal
    )
  })
  write.onclick = () =>
    popup(
      write,
      [
        action('在 T3 输入框起草请求', () => {
          api.compose(
            ctx,
            '只阅读以下文件的' +
              (state.staging ? '暂存区' : '工作区') +
              '差异，生成一条中文 Conventional Commit 提交信息。只输出文案，不要修改文件或提交。\n' +
              selected()
                .map((f) => JSON.stringify(f.relative))
                .join('\n')
          )
          flash('请求已放入会话草稿，请核对后发送')
        }),
        action('从当前会话取回文案…', async () => {
          const reply = [
            ...document.querySelectorAll('[data-chat-column] [data-message-role="assistant"] .chat-markdown'),
          ]
            .filter((e) => e.getClientRects().length)
            .at(-1)
          const text = (reply?.querySelector('pre code') || reply)?.innerText?.trim()
          if (!text) throw Error('当前主会话没有可读取的回复，请先滚动到目标回复')
          const target = state
          if (
            (await ask('使用主会话最后一条可见回复？', text, { ok: '填入提交框', signal: life.signal })) &&
            state === target
          )
            setMessage(text)
        }),
        action('T3 生成并直接提交…', () => submit(false, true), !state.head && !state.staging),
        action(
          'T3 生成、提交并推送…',
          () => submit(true, true),
          !state.head && !state.staging && (meta.hasPrimaryRemote || meta.hasUpstream)
        ),
      ],
      life.signal,
      '用 AI 写'
    )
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
  async function submit(withPush, ai = false, sync = false) {
    if (state.busy || loading || (!ai && (withPush ? push : commit).disabled) || !api.currentContext(ctx))
      return
    const target = state,
      context = ctx,
      branch = meta.refName,
      { signal } = life
    const files = selected()
    const { head, message, files: previous } = target
    if (ai && (!files.length || head || state.staging || !branch || files.some((f) => f.code === 'U'))) return
    if (
      sync &&
      !(await ask(
        '提交并同步？',
        ctx.cwd +
          ' · ' +
          branch +
          '\n提交后先通过 T3 拉取上游，再推送当前分支。拉取失败时保留本地提交并停止推送。',
        { ok: '继续', signal }
      ))
    )
      return
    if (signal.aborted || state !== target || !api.currentContext(context)) return
    if (state.staging) {
      const g = tools.bind()
      const ok = await g.change(
        '提交暂存区' + (state.skip ? '（跳过钩子）' : '') + (withPush ? '并推送' : ''),
        'commitIndex',
        { paths: tools.pathsOf(files), message: message.trim(), skip: !!state.skip }
      )
      if (ok && target === state) {
        target.skip = false
        setMessage('')
        if (sync && g.active()) await api.branches.perform(context, 'pull', null, branch, signal)
        if (withPush && g.active()) await api.branches.perform(context, 'push', null, branch, signal)
        refresh()
      }
      return
    }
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
        if (sync) await api.branches.perform(context, 'pull', null, branch, signal)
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
  commit.onclick = () => report(() => submit(false))
  push.onclick = () => report(() => submit(true))
  input.onkeydown = (e) => {
    if (e.isComposing || e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    e.preventDefault()
    e.stopPropagation()
    report(() => submit(false))
  }
  function clear() {
    if (state) state.skip = false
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
        sort: load('changeSort', 'path'),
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
