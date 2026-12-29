import { element, esc, flash, labelParts, projectGlyph, svg } from './common.js'

// 两个项目标题和 Dock 右键菜单共用操作。始终以打开菜单时的项目为准。
export function projectActions(group, mark) {
  if (!group || group.archived || group.representative.isScratch) return ''
  return `<hr><button type="button" role="menuitem" data-rc="name-icon">${svg('pencil')}命名图标…</button>
    <button type="button" role="menuitem" data-rc="choose-image">${svg('image')}选择图片…</button>
    ${mark.image ? `<button type="button" role="menuitem" data-rc="restore-icon">${svg('letters')}恢复原图标</button>` : ''}
    <hr><button type="button" role="menuitem" class="rc-danger" data-rc="remove-project">${svg('close')}移除项目</button>`
}

const normalize = (value) => value.normalize('NFKC').trim().toUpperCase()

export function projectDialog(api, group, action, mark, oldLabel, onSaved) {
  const removing = action === 'remove-project'
  const icon = group.representative.projectIcon
  const custom = oldLabel || (icon?.kind === 'monogram' ? icon.text : '')
  const count = group.members.length
  const description = removing
    ? '将此项目归档并从项目列表移除。会话和磁盘文件都会保留，可在 T3「设置 → 项目」中取消归档。'
    : '可用 1～4 个汉字、字母或数字。3～4 个字仅保存在本机 T3 UI，项目名称不变。'
  const dialog = element(
    'dialog',
    'rc-ui rc-project-dialog',
    `
    <form>
      <h2 id="rc-action-title">${removing ? '移除项目？' : '命名图标'}</h2>
      <div class="rc-action-target"><span class="rc-option-icon" aria-hidden="true">${projectGlyph(mark, true)}</span><b>${esc(group.label)}</b></div>
      <div class="rc-action-path">${count > 1 ? '将同时更新项目组中的 ' + count + ' 个工作副本' : esc(group.representative.workspaceRoot)}</div>
      <p id="rc-action-help">${description}</p>
      ${removing ? '' : `<input name="label" aria-label="图标文字" aria-describedby="rc-action-help" autocomplete="off" spellcheck="false" placeholder="例如 T3UI 或 项目管理" value="${esc(custom)}" autofocus>`}
      <div role="alert"></div>
      <div class="rc-action-buttons">
        <button type="button" data-rc="cancel" ${removing ? 'autofocus' : ''}>取消</button>
        <button type="submit" class="${removing ? 'rc-danger' : 'rc-primary'}" value="confirm">${removing ? '移除项目' : '保存'}</button>
        ${!removing && custom ? '<button type="submit" value="reset">恢复默认</button>' : ''}
      </div>
    </form>`
  )
  dialog.setAttribute('aria-labelledby', 'rc-action-title')
  dialog.setAttribute('aria-describedby', 'rc-action-help')
  const form = dialog.querySelector('form')
  const input = form.elements.namedItem('label')
  const error = form.querySelector('[role=alert]')
  const cancel = form.querySelector('[data-rc=cancel]')
  let saving = false
  cancel.onclick = () => dialog.close()
  dialog.oncancel = (event) => {
    if (saving) event.preventDefault()
  }
  dialog.onclose = () => dialog.remove()
  if (input)
    input.oninput = () => {
      error.textContent = ''
      input.removeAttribute('aria-invalid')
    }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    const reset = event.submitter?.value === 'reset'
    const text = input && !reset ? normalize(input.value) : null
    const length = text === null ? 0 : labelParts(text).length
    if (
      text !== null &&
      (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*$/u.test(text) || length > 4)
    ) {
      error.textContent = '请输入 1～4 个汉字、字母或数字'
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    saving = true
    error.textContent = ''
    for (const control of form.elements) control.disabled = true
    try {
      // T3 后端最多接受两个字。长标签只覆盖侧栏显示，清除后还原原生图标。
      const local = length > 2
      if (!local && !(reset && oldLabel)) await api.updateProject(group, action, text)
      if (!dialog.isConnected) return
      if (!removing && (local || oldLabel || mark.image)) await onSaved(local ? text : null)
      dialog.close()
      if (removing) flash(`已将「${group.label}」归档，已保留会话和文件`)
    } catch (cause) {
      saving = false
      for (const control of form.elements) control.disabled = false
      error.textContent = cause.message
      if (input) input.focus()
      else cancel.focus()
    }
  }
  document.body.append(dialog)
  dialog.showModal()
  input?.select()
  return dialog
}
