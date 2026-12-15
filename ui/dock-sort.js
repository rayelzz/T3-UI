// 拖动期间只移动图块的显示位置。命中始终按未放大的固定格子计算。
export function dockSort(bar, lift, drop) {
  let press, timer, frame, skipClick

  function start(event, tiles, vertical) {
    const tile = event.target.closest('.rc-tile')
    if (press || !event.isPrimary || event.button !== 0) return
    skipClick = false
    if (!tile || tiles.length < 2 || event.ctrlKey) return
    const axis = vertical ? 'clientY' : 'clientX'
    const from = Number(tile.dataset.index)
    press = {
      tile,
      tiles,
      vertical,
      axis,
      from,
      to: from,
      id: event.pointerId,
      down: event[axis],
      position: event[axis],
      cross: vertical ? event.clientX : event.clientY,
    }
    tile.setPointerCapture(event.pointerId)
    timer = setTimeout(begin, 200)
  }
  function begin() {
    clearTimeout(timer)
    const d = press
    const { vertical, tile, tiles } = d
    const start = vertical ? 'top' : 'left'
    const offset = vertical ? 'offsetTop' : 'offsetLeft'
    const size = vertical ? 'height' : 'width'
    const rect = tile.getBoundingClientRect()
    const rail = bar.getBoundingClientRect()
    const edge = vertical ? tile.offsetHeight : tile.offsetWidth
    d.scroll = vertical ? 'scrollTop' : 'scrollLeft'
    d.limit = vertical
      ? bar.scrollHeight - bar.clientHeight
      : bar.classList.contains('rc-overflow')
        ? bar.scrollWidth - bar.clientWidth
        : 0
    d.step = tiles[1][offset] - tiles[0][offset]
    d.start = rail[start]
    d.end = d.start + rail[size]
    d.inset = edge / 2 + 2
    d.origin = d.start + tile[offset] + edge / 2
    // 按住放大图块的边缘时，也让原先抓住的位置跟着指针。
    d.grip = ((d.down - rect[start]) / rect[size] - 0.5) * edge
    d.time = performance.now()
    d.dragging = true
    lift()
    // 镜片仍折射流动底纹，避免把让位中的相邻图标和字母也采样进去。
    d.lenses = bar.querySelectorAll('[data-glass-host]:not([data-glass-skip])')
    for (const lens of d.lenses) lens.dataset.glassSkip = ''
    bar.classList.add('rc-sorting')
    tile.classList.add('rc-lifted')
    draw(d.time)
  }
  function schedule() {
    if (press?.dragging && !frame) frame = requestAnimationFrame(draw)
  }
  function move(event) {
    if (!press || press.id !== event.pointerId) return
    press.position = event[press.axis]
    if (press.dragging) return schedule()
    // 桌面端也支持直接按住拖走，不必停下等长按计时。
    const cross = press.vertical ? event.clientX : event.clientY
    if (event.pointerType === 'mouse' && Math.hypot(press.position - press.down, cross - press.cross) >= 5) begin()
  }
  const clamp = (x, min, max) => Math.max(min, Math.min(x, max))
  const shift = (d, px) => (d.vertical ? `0 ${px}px` : `${px}px 0`)
  function draw(now, final = false) {
    frame = undefined
    const d = press
    let scroll = bar[d.scroll]
    // 指针停在边缘时继续滚动。刚长按、尚未移动时保持列表原位。
    if (!final && d.limit > 0 && Math.abs(d.position - d.down) > 3) {
      const speed = clamp((d.position - d.end + 36) / 36, 0, 1) - clamp((d.start + 36 - d.position) / 36, 0, 1)
      if (speed && (speed < 0 ? scroll > 0 : scroll < d.limit)) {
        const step = Math.sign(speed) * Math.max(1, Math.abs(speed) * Math.min(32, now - d.time) * 0.8)
        scroll = clamp(scroll + step, 0, d.limit)
        bar[d.scroll] = scroll
        frame = requestAnimationFrame(draw)
      }
    }
    d.time = now
    const center = clamp(d.position - d.grip, d.start + d.inset, d.end - d.inset)
    const delta = center + scroll - d.origin
    const last = d.tiles.length - 1
    d.delta = clamp(delta, -d.from * d.step, (last - d.from) * d.step)
    d.tile.style.translate = shift(d, d.delta)
    const to = d.from + Math.round(d.delta / d.step)
    if (to === d.to) return
    d.to = to
    d.tiles.forEach((tile, i) => {
      if (i === d.from) return
      const offset = i > d.from && i <= to ? -1 : i < d.from && i >= to ? 1 : 0
      tile.style.translate = offset ? shift(d, offset * d.step) : ''
    })
  }
  function end(event) {
    const d = press
    if (!d || (event && event.pointerId !== d.id)) return
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    const commit = event?.type === 'pointerup'
    skipClick = !commit || d.dragging
    if (commit && d.dragging) {
      d.position = event[d.axis]
      draw(performance.now(), true)
    }
    press = frame = undefined
    if (d.tile.hasPointerCapture(d.id)) d.tile.releasePointerCapture(d.id)
    if (!d.dragging) return
    bar.classList.remove('rc-sorting')
    d.tile.classList.remove('rc-lifted')
    for (const lens of d.lenses) delete lens.dataset.glassSkip
    for (const tile of d.tiles) tile.style.removeProperty('translate')
    const to = commit ? d.to : d.from
    const remaining = d.delta - (to - d.from) * d.step
    if (remaining && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      d.tile.animate([{ translate: shift(d, remaining) }, { translate: '0px' }], {
        duration: 140,
        easing: 'ease-out',
      })
    }
    drop(d.from, to)
  }
  bar.onpointerup = bar.onpointercancel = bar.onlostpointercapture = end
  bar.onscroll = schedule
  bar.addEventListener(
    'click',
    (event) => {
      // 拖动或取消后，松手合成的点击不能切换项目。
      if (skipClick && event.detail) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    },
    true
  )
  return {
    start,
    move,
    cancel: () => end(),
    get pressed() {
      return !!press
    },
  }
}
