const magnify = 1.6

// 移动相邻格子的分界点，让鼠标下的图块最大。
function displacement(distance) {
  const falloff = Math.min(1, 2 - Math.abs(distance) / 4)
  return falloff > 0 ? (2.5 * distance * falloff) / (2.25 + distance * distance) : 0
}

export function dockMotion(bar) {
  let tiles = [],
    base,
    gap,
    room,
    vertical,
    frame,
    pointer,
    previous = []

  function reset() {
    cancelAnimationFrame(frame)
    frame = pointer = undefined
    bar.classList.remove('rc-tracking')
    bar.style.removeProperty('--rc-expand')
    for (const el of previous) el.style.removeProperty('transform')
    previous = []
  }

  function fit(projects, width, side) {
    reset()
    tiles = [...projects, bar.lastElementChild]
    vertical = side
    if (side) {
      base = 34
      gap = 12
      return
    }
    const count = tiles.length
    const available = width - 16
    gap = (available - 8 * (count - 1)) / count < 36 ? 4 : 8
    const edge = Math.floor((available - gap * (count - 1)) / count)
    base = Math.max(24, Math.min(edge, 40))
    room = Math.max(0, available - gap * (count - 1) - count * base)
    bar.style.setProperty('--rc-edge', base + 'px')
    bar.style.gap = gap + 'px'
    bar.style.height = base + 20 + (edge < 24 ? 24 : 0) + 'px'
    bar.classList.toggle('rc-overflow', edge < 24)
  }

  // 只调整指针附近的图块。侧栏底部有空位时可以借用，滚动时首尾保持原位。
  function compact(position, span) {
    const pitch = base + gap
    if (vertical && position > tiles.length * pitch + base * (magnify - 1)) return reset()
    const focus = (position - 8 + gap / 2) / pitch
    const count = vertical ? Math.max(tiles.length, Math.floor((span - 4) / pitch)) : tiles.length
    const reach = Math.min(6, count)
    const left = displacement(-focus)
    const right = displacement(count - focus)
    const edge = (i) =>
      base *
      (magnify - 1) *
      (displacement(i - focus) -
        left * Math.max(0, 1 - i / reach) -
        right * Math.max(0, 1 - (count - i) / reach))
    const next = []
    const first = Math.max(0, Math.floor(focus) - 8)
    const last = Math.min(tiles.length, Math.ceil(focus) + 8)
    let a = edge(first)
    for (let i = first; i < last; i++) {
      const b = edge(i + 1)
      const delta = ((a + b) / 2).toFixed(2)
      const scale = (1 + (b - a) / base).toFixed(4)
      const tile = tiles[i]
      tile.style.transform = `translate${vertical ? 'Y' : 'X'}(${delta}px) scale(${scale})`
      next.push(tile)
      a = b
    }
    for (const el of previous) if (!next.includes(el)) el.style.removeProperty('transform')
    previous = next
  }

  function draw() {
    frame = undefined
    const bounds = bar.getBoundingClientRect()
    bar.classList.add('rc-tracking')
    if (vertical) return compact(pointer - bounds.top + bar.scrollTop, bounds.height)
    const growth = base * (magnify - 1)
    if (room < 2 * growth) return compact(pointer - bounds.left + bar.scrollLeft, bounds.width)
    const focus = (pointer - bounds.left - bounds.width / 2) / (base + gap) + (tiles.length - 1) / 2
    const extra = tiles.map((_, i) => {
      const distance = Math.abs(focus - i) / 2
      return distance < 1 ? (growth / 2) * (1 + Math.cos(Math.PI * distance)) : 0
    })
    const width = tiles.length * (base + gap) - gap + 16
    const spread = extra.reduce((a, b) => a + b, 0)
    previous = tiles
    bar.style.setProperty('--rc-expand', (1 + spread / width).toFixed(5))
    let shift = -spread / 2
    tiles.forEach((tile, i) => {
      const grow = extra[i]
      const dx = Math.round((shift + grow / 2) * 10) / 10
      tile.style.transform = `translateX(${dx}px) scale(${(1 + grow / base).toFixed(4)})`
      shift += grow
    })
  }

  function move(event) {
    const pos = vertical ? event.clientY : event.clientX
    if (pointer === pos) return
    pointer = pos
    if (frame === undefined) frame = requestAnimationFrame(draw)
  }
  bar.addEventListener('scroll', () => {
    if (pointer !== undefined && frame === undefined) frame = requestAnimationFrame(draw)
  })
  return { fit, move, reset }
}
