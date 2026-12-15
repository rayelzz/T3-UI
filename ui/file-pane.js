// 只在 T3 正在显示文件时对半分。用剩余区域作基准，保留原面板保存的宽度。
const inline =
  '[data-workspace-area="panel"][data-preview-panel-mode="inline"][data-preview-panel-maximized="false"]'
const grip = inline + ' > [role="separator"][aria-orientation="vertical"]'

export function filePane(wrapper) {
  let current, drag
  const life = new AbortController()
  const options = { capture: true, signal: life.signal }
  function reset() {
    drag = null
    wrapper.style.removeProperty('--rc-file-share')
  }
  wrapper.addEventListener(
    'pointerdown',
    (event) => {
      const handle = event.target.closest(grip)
      if (!current || !handle || event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      handle.setPointerCapture(event.pointerId)
      drag = { pointer: event.pointerId, bounds: handle.parentElement.parentElement.getBoundingClientRect() }
    },
    options
  )
  wrapper.addEventListener(
    'pointermove',
    (event) => {
      if (drag?.pointer !== event.pointerId) return
      const { right, width } = drag.bounds
      wrapper.style.setProperty('--rc-file-share', (100 * (right - event.clientX)) / width + '%')
    },
    options
  )
  wrapper.addEventListener(
    'lostpointercapture',
    () => {
      drag = null
    },
    options
  )
  wrapper.addEventListener(
    'dblclick',
    (event) => {
      if (current && event.target.closest(grip)) reset()
    },
    options
  )
  return {
    update(ctx, path) {
      const next = ctx && path ? JSON.stringify([ctx.key, path]) : null
      if (next === current) return
      current = next
      reset()
      wrapper.toggleAttribute('data-rc-file', !!next)
    },
    destroy() {
      life.abort()
      reset()
      wrapper.removeAttribute('data-rc-file')
    },
  }
}
