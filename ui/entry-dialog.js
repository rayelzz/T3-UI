import { element, esc, flash, svg } from './common.js'

export function entryDialog({ ctx, path, folder, actions }, action, fileIcon, changed) {
  const trash = action === 'trash'
  const leaf = path.split('/').pop()
  const parent = ctx.cwd.replace(/\/$/, '') + '/' + path.slice(0, -leaf.length)
  const label = folder ? '文件夹' : '文件'
  const dialog = element(
    'dialog',
    'rc-ui rc-project-dialog rc-entry-dialog',
    `
    <form>
      <h2 id="rc-entry-title">${trash ? '移到废纸篓？' : '重命名' + label}</h2>
      <div class="rc-action-target">${folder ? svg('folder') : fileIcon(leaf)}<b>${esc(leaf)}</b></div>
      <div class="rc-action-path" dir="auto">${esc(parent)}</div>
      ${
        trash
          ? '<p>将此' + label + (folder ? '及其所有内容' : '') + '移到所在机器的废纸篓。</p>'
          : '<input name="name" aria-label="新名称" spellcheck="false" autocomplete="off" autofocus>'
      }
      <div role="alert"></div>
      <div class="rc-action-buttons">
        <button type="button" data-cancel ${trash ? 'autofocus' : ''}>取消</button>
        <button type="submit" value="confirm" class="${trash ? 'rc-danger' : 'rc-primary'}">${trash ? '移到废纸篓' : '重命名'}</button>
      </div>
    </form>`
  )
  dialog.setAttribute('aria-labelledby', 'rc-entry-title')
  const form = dialog.querySelector('form')
  const input = form.querySelector('input')
  const cancel = form.querySelector('[data-cancel]')
  const message = form.querySelector('[role=alert]')
  let busy = false
  cancel.onclick = () => dialog.close()
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault()
  }
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  if (input) {
    input.value = leaf
    const dot = leaf.lastIndexOf('.')
    input.setSelectionRange(0, !folder && dot > 0 ? dot : leaf.length)
    input.oninput = () => {
      message.textContent = ''
    }
  }
  // 文件树可能在对话框打开期间刷新，确认时只操作打开时的那个文件。
  const identity = actions.mutate('inspect').catch((error) => {
    message.textContent = error.message
    return null
  })
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (busy || e.isComposing) return
    const name = input?.value
    if (!trash && name === leaf) return dialog.close()
    if (!trash && (!name.trim() || name === '.' || name === '..' || /[\\/\x00-\x1f]/.test(name))) {
      message.textContent = '请输入单个名称，不能包含路径、控制字符或使用 . 和 ..'
      input.focus()
      return
    }
    busy = true
    for (const control of form.elements) control.disabled = true
    let next
    try {
      const id = await identity
      if (!dialog.open) return
      if (!id) throw Error(message.textContent || '无法确认文件，请重新打开菜单')
      next = await actions.mutate(action, name, id)
    } catch (error) {
      if (!dialog.open) return
      busy = false
      for (const control of form.elements) control.disabled = false
      message.textContent = error.message
      if (input) input.focus()
      else cancel.focus()
      return
    }
    if (!dialog.open) return
    dialog.close()
    changed(path, next)
    flash(trash ? '已将「' + leaf + '」移到废纸篓' : '已重命名为「' + name + '」')
  }
  return dialog
}
