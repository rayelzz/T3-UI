import { flash } from './common.js'
import { entryDialog } from './entry-dialog.js'
import { action as item, group, popup, report, ask, parent, leaf } from './actions.js'
import { copyImage, promptText } from './work-tools.js'

const runners = {
  sh: 'sh',
  bash: 'bash',
  zsh: 'zsh',
  py: 'python3',
  js: 'node',
  mjs: 'node',
  cjs: 'node',
  rb: 'ruby',
  pl: 'perl',
}
export function fileMenu(api, fileIcon, changed, tree, tools) {
  let closePopup,
    dialog,
    seq = 0
  function close() {
    seq++
    closePopup?.()
    dialog?.close()
  }
  async function open(event, ctx, row, signal, extra = []) {
    event.preventDefault()
    event.stopPropagation()
    close()
    const id = seq
    const path = row?.dataset.path || '',
      folder = !row || row.dataset.rc === 'folder'
    const dir = folder ? path : parent(path)
    const entries = row ? (row.classList.contains('rc-node') ? tree.items(row) : [[path, folder]]) : []
    const files = entries.filter((x) => !x[1]).map((x) => x[0])
    const multi = entries.length > 1
    const valid = () => id === seq && !signal.aborted && api.currentContext(ctx)
    const a = await api.fileActions(ctx, path, folder, signal)
    if (!valid()) return
    const all = () => Promise.all(entries.map(([p, f]) => api.fileActions(ctx, p, f, signal)))
    const copy = async (fn) => {
      const items = multi ? await all() : [a]
      await a.copyText(items.map((v, i) => fn(v, entries[i]?.[0])).join('\n'))
      flash('已复制')
    }
    const mutate = (op) => {
      if (op === 'rename' && row?.classList.contains('rc-node')) return rename(row, ctx, signal, a)
      dialog = entryDialog({ ctx, path, folder, actions: a }, op, fileIcon, changed)
    }
    const trash = async () => {
      const targets = entries.filter(([p]) => !entries.some(([q, folder]) => folder && p.startsWith(q + '/')))
      const batch = [],
        ids = []
      for (const [p, f] of targets) {
        const entry = await api.fileActions(ctx, p, f, signal)
        if (!entry.mutate) throw Error('文件不可修改')
        batch.push(entry)
        ids.push(await entry.mutate('inspect'))
      }
      if (
        !(await ask(
          '移到废纸篓？',
          ctx.cwd + '\n' + targets.map((x) => x[0] + (x[1] ? '（含所有子项）' : '')).join('\n'),
          { danger: true, ok: '移到废纸篓', signal }
        ))
      )
        return
      let done = 0
      try {
        for (const [i, x] of batch.entries()) {
          await x.mutate('trash', null, ids[i])
          done++
        }
      } finally {
        if (done && api.currentContext(ctx)) changed(targets[0][0], null)
      }
      flash('已移到废纸篓 ' + done + ' 项')
    }
    const ext = leaf(path).split('.').pop().toLowerCase()
    const runner = !folder && Object.hasOwn(runners, ext) && runners[ext]
    const list = [
      ...extra,
      !multi && item('新建文件…', () => tools.create(dir, false)),
      !multi && item('新建文件夹…', () => tools.create(dir, true)),
      '-',
      multi
        ? item('打开所选文件', () => files.forEach((p) => api.open(ctx, p, undefined, 'kept')), files.length)
        : item('打开', a.open),
      !multi && a.newWindow && item('在 Winc 新窗口中打开', a.newWindow),
      !multi &&
        a.openDefault &&
        a.editors.some((x) => x.name === 'Winc（默认）') &&
        item('用系统默认应用打开', a.openDefault),
      multi && files.length === 2 && item('比较所选文件', () => tree.compare(ctx, files, signal)),
      !multi && item(a.revealLabel, a.reveal),
      !multi &&
        group(
          '打开方式',
          a.editors.map((e) => item(e.name, e.open))
        ),
      !multi && item('在终端中打开', () => api.openTerminal(ctx, dir, signal), a.terminalAccess),
      !multi &&
        runner &&
        item(
          '在终端中运行…',
          async () => {
            if (!(await ask('运行脚本？', ctx.cwd + '/' + path, { ok: '运行', signal }))) return
            const quoted = "'./" + leaf(path).replaceAll("'", "'\\''") + "'"
            return api.openTerminal(ctx, dir, signal, runner + ' ' + quoted)
          },
          a.terminalAccess
        ),
      !multi && folder && item('在目录中查找…', () => tools.search(dir)),
      !row && item('按名称筛选文件树', tools.filter),
      !row && item('项目目录…', tools.folders),
      '-',
      row && item('剪切', () => tree.pick(row, true), !!a.mutate),
      row && item('复制', () => tree.pick(row, false), !!a.mutate),
      !multi && item('粘贴', () => tree.paste(dir), a.mutate && tree.canPaste()),
      !multi &&
        !folder &&
        /\.(png|webp|jpe?g|gif|bmp|avif)$/i.test(path) &&
        item('复制图片', () => copyImage(a), a.imageUrl),
      !folder && !multi && item('下载', a.download),
      multi &&
        files.length &&
        item('下载所选文件', async () => {
          for (const x of await all()) if (x.download) await x.download()
        }),
      '-',
      item('复制路径', () => copy((x) => x.absolute)),
      row && item('复制相对路径', () => copy((x, p) => p)),
      row && item('复制文件名', () => copy((x, p) => leaf(p))),
      row && item('复制为提示词', () => promptText(api, ctx, entries, signal)),
      row && !multi && item('复制提及', a.copyMention),
      row && !multi && item('添加到聊天', a.addToChat),
      ...(!multi ? tools.gitItems(ctx, path, folder, signal, a) : []),
      '-',
      row && !multi && item('重命名', () => mutate('rename'), a.mutate),
      row && item('删除', multi ? trash : () => mutate('trash'), a.mutate, true),
    ]
    row?.setAttribute('data-rc-menu-target', '')
    closePopup = popup(event, list, signal, multi ? '批量操作' : folder ? '文件夹操作' : '文件操作', () =>
      row?.removeAttribute('data-rc-menu-target')
    )
  }
  async function rename(row, ctx, signal, existing) {
    const path = row.dataset.path,
      folder = row.dataset.rc === 'folder'
    const actions = existing || (await api.fileActions(ctx, path, folder, signal))
    if (!actions.mutate || !api.currentContext(ctx)) throw Error('当前无法重命名')
    const rect = row.querySelector('.rc-name').getBoundingClientRect()
    const form = document.createElement('form')
    form.popover = 'manual'
    form.className = 'rc-ui rc-inline-name'
    form.style.cssText =
      'left:' +
      rect.left +
      'px;top:' +
      (rect.top - 4) +
      'px;width:' +
      Math.min(innerWidth - rect.left - 5, Math.max(165, rect.width)) +
      'px'
    const input = document.createElement('input')
    input.value = leaf(path)
    input.setAttribute('aria-label', '新名称')
    form.append(input)
    document.body.append(form)
    form.showPopover()
    let busy = false
    function cancel() {
      signal.removeEventListener('abort', cancel)
      form.remove()
    }
    signal.addEventListener('abort', cancel, { once: true })
    input.onblur = () => {
      if (!busy) cancel()
    }
    input.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        cancel()
      }
    }
    input.focus()
    const dot = input.value.lastIndexOf('.')
    input.setSelectionRange(0, !folder && dot > 0 ? dot : input.value.length)
    const identity = actions.mutate('inspect').catch(() => null)
    form.onsubmit = (e) => {
      e.preventDefault()
      if (busy) return
      const name = input.value
      if (name === leaf(path)) return cancel()
      if (!name.trim() || name === '.' || name === '..' || /[\\/\x00-\x1f]/.test(name))
        return flash('请填写有效的单个名称')
      busy = true
      input.readOnly = true
      report(async () => {
        try {
          const id = await identity
          if (signal.aborted || !form.isConnected) return
          if (!id) throw Error('无法确认原文件，请刷新')
          const next = await actions.mutate('rename', name, id)
          cancel()
          if (api.currentContext(ctx)) changed(path, next)
        } finally {
          busy = false
          input.readOnly = false
          input.focus()
        }
      })
    }
  }
  return { open, close, destroy: close, rename }
}
