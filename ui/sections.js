import { element, load, save, svg } from './common.js'

// 三块内容按权重分剩余高度。标题、工具行和分隔线都保留自身高度。
export function sections(title, viewport, files, outline, onOutline) {
  const body = viewport.parentElement
  const labels = ['会话', '文件', '大纲']
  const regions = [viewport, files, outline]
  const content = [viewport, files.querySelector('.rc-files-content'), outline.querySelector('.rc-symbols')]
  const stored = load('sections', {})
  const split = Math.min(0.85, Math.max(0.1, Number(load('split', 0.45)) || 0.45))
  const defaults = [split * 75, (1 - split) * 75, 25]
  const sizes = defaults.map((size, i) => {
    const value = stored?.sizes?.[i]
    return value > 0 && value <= 100 ? Number(value) : size
  })
  const closed = labels.map((_, i) => stored?.closed?.[i] === true)
  const persist = () => save('sections', { sizes, closed })
  const toggles = labels.map((name, i) => {
    const button = element('button', 'rc-ui rc-fold', svg('right') + name)
    button.type = 'button'
    button.dataset.section = ['sessions', 'files', 'outline'][i]
    button.onclick = () => set(i, !closed[i])
    if (!i) title.before(button)
    else regions[i].querySelector('.rc-bar').prepend(button)
    return button
  })
  const above = (i) => closed.slice(0, i).lastIndexOf(false)
  const handles = regions.map((section, i) => {
    if (!i) return null
    const handle = element('div', 'rc-split')
    handle.setAttribute('role', 'separator')
    handle.setAttribute('aria-orientation', 'horizontal')
    handle.title = '拖动调整高度，双击恢复'
    section.prepend(handle)
    let start
    function resize({ a, height, total, weight }, dy) {
      const min = Math.min(76, total / 2)
      sizes[a] = (weight * Math.min(total - min, Math.max(min, height + dy))) / total
      sizes[i] = weight - sizes[a]
      layout()
    }
    function measure() {
      const a = above(i)
      if (a < 0 || closed[i]) return
      const height = content[a].offsetHeight
      const total = height + content[i].offsetHeight
      if (total) return { a, height, total, weight: sizes[a] + sizes[i] }
    }
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return
      start = measure()
      if (!start) return
      start.y = e.clientY
      body.classList.add('rc-resizing')
      handle.setPointerCapture(e.pointerId)
    }
    handle.onpointermove = (e) => {
      if (start && handle.hasPointerCapture(e.pointerId)) resize(start, e.clientY - start.y)
    }
    handle.onlostpointercapture = () => {
      start = null
      body.classList.remove('rc-resizing')
      persist()
    }
    handle.ondblclick = () => {
      sizes.splice(0, 3, ...defaults)
      layout()
      persist()
    }
    handle.onkeydown = (e) => {
      if (!['ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return
      e.stopPropagation()
      e.preventDefault()
      if (e.key === 'Home') return handle.ondblclick()
      const dimensions = measure()
      if (dimensions) {
        resize(dimensions, e.key === 'ArrowUp' ? -20 : 20)
        persist()
      }
    }
    return handle
  })
  function layout() {
    body.classList.toggle('rc-all-closed', closed.every(Boolean))
    regions.forEach((region, i) => {
      region.style.setProperty('--rc-weight', closed[i] ? 0 : sizes[i])
      const grip = handles[i]
      if (!grip) return
      const a = above(i)
      const enabled = a >= 0 && !closed[i]
      grip.tabIndex = enabled ? 0 : -1
      grip.setAttribute('aria-hidden', !enabled)
      if (enabled) {
        grip.setAttribute('aria-label', `调整${labels[a]}和${labels[i]}的高度`)
        grip.setAttribute('aria-valuenow', Math.round((100 * sizes[a]) / (sizes[a] + sizes[i])))
      }
    })
  }
  function set(i, value, initial = false) {
    if (!initial && value === closed[i]) return
    closed[i] = value
    toggles[i].setAttribute('aria-expanded', !value)
    toggles[i].title = (value ? '展开' : '折叠') + labels[i]
    content[i].inert = value
    if (i === 2) onOutline(!value)
    if (!initial) {
      layout()
      persist()
    }
  }
  closed.forEach((value, i) => set(i, value, true))
  layout()
  return {
    showThreads: () => set(0, false),
    showFiles: () => set(1, false),
    destroy() {
      toggles[0].remove()
      viewport.style.removeProperty('--rc-weight')
      viewport.inert = false
      body.classList.remove('rc-all-closed', 'rc-resizing')
    },
  }
}
