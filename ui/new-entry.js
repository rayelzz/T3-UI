import { button, element, svg } from './common.js'

// 输入相对路径，可以编辑预填的目录。单独挂载，目录和 Git 状态刷新时不打断输入。
export function newEntry(api, list, fileIcon, created) {
  const form = element(
    'form',
    'rc-create',
    `
    <div class="rc-find">
      <i></i><input autocomplete="off" spellcheck="false" maxlength="1024">
      <button type="submit" class="rc-icon" aria-label="确认新建" title="确认新建">${svg('check')}</button>
      ${button('cancel-create', 'close', '取消')}
    </div>
    <div role="status"></div>`
  )
  form.hidden = true
  list.before(form)
  const input = form.querySelector('input')
  const status = form.querySelector('[role=status]')
  const icon = form.querySelector('i')
  let current
  function close() {
    current = null
    form.hidden = true
    input.value = status.textContent = ''
  }
  function busy(value) {
    input.readOnly = value
    for (const action of form.querySelectorAll('button')) action.disabled = value
  }
  function preview() {
    status.textContent = ''
    icon.innerHTML = current.folder ? svg('folder') : fileIcon(input.value)
  }
  function show(ctx, signal, dir, folder) {
    if (current && input.readOnly) return
    current = { ctx, signal, folder }
    input.value = dir ? dir + '/' : ''
    input.placeholder = folder ? '文件夹名，如 docs/草稿' : '文件名，如 docs/说明.md'
    input.setAttribute('aria-label', folder ? '新建文件夹名称' : '新建文件名称')
    form.hidden = false
    busy(false)
    preview()
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }
  input.oninput = preview
  form.querySelector('[data-rc=cancel-create]').onclick = close
  form.onkeydown = (e) => {
    if (e.isComposing || e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (!input.readOnly) close()
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (!current || input.readOnly) return
    const request = current
    const { ctx, signal, folder } = request
    const path = input.value.trim()
    if (/[\\\x00-\x1f]/.test(path) || path.split('/').some((s) => !s.trim() || s === '.' || s === '..')) {
      status.textContent = '请填写相对路径，用 / 分隔，不能包含空目录名、. 或 ..'
      input.focus()
      return
    }
    busy(true)
    status.textContent = '正在创建…'
    try {
      await api.create(ctx, path, folder, signal)
    } catch (error) {
      if (current !== request) return
      busy(false)
      status.textContent = error.message
      input.focus()
      return
    }
    if (current !== request || signal.aborted || !api.currentContext(ctx)) return
    close()
    created(path, folder)
  }
  return { show, close }
}
