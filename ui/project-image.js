import { button, element, esc, flash } from './common.js'

// 只保存裁好的小图。图标跟随逻辑项目，不把原图或本机路径写进工作区。
export function projectImages(signal, changed) {
  const urls = new Map()
  const ready = new Promise((resolve, reject) => {
    const request = indexedDB.open('rcode.sidebar.icons', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('images', { keyPath: 'key' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  function update(key, blob) {
    if (urls.has(key)) URL.revokeObjectURL(urls.get(key))
    if (blob) urls.set(key, URL.createObjectURL(blob))
    else urls.delete(key)
  }
  ready
    .then((db) => {
      if (signal.aborted) return db.close()
      signal.addEventListener('abort', () => {
        db.close()
        for (const url of urls.values()) URL.revokeObjectURL(url)
        urls.clear()
      })
      const read = db.transaction('images').objectStore('images').getAll()
      read.onsuccess = () => {
        if (signal.aborted) return
        for (const { key, blob } of read.result) update(key, blob)
        if (urls.size) changed()
      }
    })
    .catch(() => {}) // 存储不可用时仍能正常显示文字图标。
  return {
    get: (key) => urls.get(key),
    async set(key, blob) {
      try {
        const db = await ready
        if (signal.aborted) return
        await new Promise((resolve, reject) => {
          const tx = db.transaction('images', 'readwrite')
          tx.oncomplete = resolve
          tx.onabort = reject
          const store = tx.objectStore('images')
          if (blob) store.put({ key, blob })
          else store.delete(key)
        })
        if (signal.aborted) return
        update(key, blob)
        changed()
      } catch {
        throw Error('无法更新本机项目图片，请检查存储空间后重试')
      }
    },
  }
}

// 选区用原图像素保存。拖框到边缘时继续平移底图，长图也能选到两端。
function cropEditor(dialog, image) {
  const stage = dialog.querySelector('.rc-crop-stage')
  const frame = stage.querySelector('.rc-crop-frame')
  const photo = stage.querySelector('canvas')
  const preview = dialog.querySelector('.rc-crop-preview')
  const slider = dialog.querySelector('input')
  const smaller = dialog.querySelector('[data-rc=smaller]')
  const larger = dialog.querySelector('[data-rc=larger]')
  const { naturalWidth: width, naturalHeight: height } = image
  const full = Math.min(width, height)
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
  const ctx = photo.getContext('2d')
  const out = preview.getContext('2d')
  out.imageSmoothingQuality = 'high'
  let cx, cy, size, left, top, side, drag

  function draw() {
    const scale = side / size
    const x = cx - size / 2,
      y = cy - size / 2
    ctx.clearRect(0, 0, photo.width, photo.height)
    ctx.drawImage(image, left - x * scale, top - y * scale, width * scale, height * scale)
    frame.style.transform = `translate(${left}px,${top}px)`
    out.clearRect(0, 0, preview.width, preview.height)
    out.drawImage(image, x, y, size, size, 0, 0, preview.width, preview.height)
  }
  function layout() {
    const w = stage.clientWidth,
      h = stage.clientHeight
    photo.width = Math.round(w * devicePixelRatio)
    photo.height = Math.round(h * devicePixelRatio)
    ctx.scale(devicePixelRatio, devicePixelRatio)
    side = Math.round(Math.min(w, h) * 0.8)
    left = (w - side) / 2
    top = (h - side) / 2
    frame.style.width = side + 'px'
  }
  function move(dx, dy, pan = false) {
    const scale = side / size
    const x = clamp(cx + dx / scale, size / 2, width - size / 2)
    const y = clamp(cy + dy / scale, size / 2, height - size / 2)
    if (!pan) {
      left = clamp(left + (x - cx) * scale, 8, stage.clientWidth - side - 8)
      top = clamp(top + (y - cy) * scale, 8, stage.clientHeight - side - 8)
    }
    cx = x
    cy = y
    draw()
  }
  function zoom(value) {
    slider.value = value
    size = (full * 100) / slider.valueAsNumber
    smaller.disabled = slider.value === slider.min
    larger.disabled = slider.value === slider.max
    dialog.querySelector('output').textContent = slider.value + '%'
    move(0, 0)
  }
  function reset() {
    cx = width / 2
    cy = height / 2
    layout()
    zoom(100)
  }
  slider.oninput = () => zoom(slider.valueAsNumber)
  smaller.onclick = () => zoom(slider.valueAsNumber - 10)
  larger.onclick = () => zoom(slider.valueAsNumber + 10)
  dialog.querySelector('[data-rc=reset]').onclick = reset
  stage.onwheel = (event) => {
    event.preventDefault()
    const step = event.deltaMode === 0 ? Math.ceil(Math.abs(event.deltaY) / 18) : 5
    zoom(slider.valueAsNumber - Math.sign(event.deltaY) * Math.min(10, step))
  }
  stage.onpointerdown = (event) => {
    if (event.button !== 0 || drag) return
    stage.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, pan: !frame.contains(event.target) }
    stage.classList.add('rc-dragging')
  }
  stage.onpointermove = (event) => {
    if (!drag || !stage.hasPointerCapture(event.pointerId)) return
    const sign = drag.pan ? -1 : 1
    move((event.clientX - drag.x) * sign, (event.clientY - drag.y) * sign, drag.pan)
    drag.x = event.clientX
    drag.y = event.clientY
  }
  stage.onlostpointercapture = () => {
    drag = null
    stage.classList.remove('rc-dragging')
  }
  stage.onkeydown = (event) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!dir) return
    event.preventDefault()
    const step = event.shiftKey ? 10 : 1
    move(dir[0] * step, dir[1] * step)
  }
  reset()
  const observer = new ResizeObserver(() => {
    layout()
    draw()
  })
  observer.observe(stage)
  return () => {
    observer.disconnect()
    image.removeAttribute('src')
  }
}

export function chooseProjectImage(group, save, signal) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  const dialog = element(
    'dialog',
    'rc-ui rc-project-dialog rc-crop',
    `
    <form>
      <div class="rc-crop-head">
        <canvas class="rc-crop-preview" width="256" height="256" aria-label="图标预览"></canvas>
        <div><h2 id="rc-crop-title">裁剪项目图标</h2><span>${esc(group.label)}</span></div>
        <button type="button" data-rc="replace">换一张…</button>
      </div>
      <div class="rc-crop-stage" tabindex="0" aria-label="拖动方框或用方向键调整选区，滚轮缩放">
        <canvas></canvas><div class="rc-crop-frame"></div>
      </div>
      <div class="rc-crop-tools">
        ${button('smaller', 'minus', '缩小')}
        <input type="range" aria-label="缩放" min="100" max="500" value="100">
        ${button('larger', 'plus', '放大')}
        <output>100%</output>
        <button type="button" data-rc="reset">重置</button>
      </div>
      <div role="alert"></div>
      <div class="rc-action-buttons">
        <span>拖动方框取景，滚轮缩放</span>
        <button type="button" data-rc="cancel">取消</button>
        <button type="submit" value="confirm">保存</button>
      </div>
    </form>`
  )
  dialog.setAttribute('aria-labelledby', 'rc-crop-title')
  const form = dialog.querySelector('form')
  const error = form.querySelector('[role=alert]')
  const submit = form.querySelector('[type=submit]')
  const replace = form.querySelector('[data-rc=replace]')
  let dispose,
    saving = false
  function close() {
    dispose?.()
    signal.removeEventListener('abort', close)
    dialog.remove()
  }
  signal.addEventListener('abort', close)
  dialog.onclose = close
  dialog.oncancel = (event) => {
    if (saving) event.preventDefault()
  }
  form.querySelector('[data-rc=cancel]').onclick = () => dialog.close()
  replace.onclick = () => input.click()
  input.oncancel = () => {
    if (!dialog.open) close()
  }
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    const image = new Image()
    image.src = URL.createObjectURL(file)
    replace.disabled = submit.disabled = true
    try {
      await image.decode()
      if (signal.aborted || !dialog.isConnected) return
      if (!image.naturalWidth || !image.naturalHeight) throw Error()
      error.textContent = ''
      dispose?.()
      if (!dialog.open) dialog.showModal()
      dispose = cropEditor(dialog, image)
    } catch {
      const message = '无法读取这张图片，请换一张 PNG、JPEG 或 WebP 图片'
      if (dialog.open) error.textContent = message
      else {
        close()
        flash(message)
      }
    } finally {
      URL.revokeObjectURL(image.src)
      replace.disabled = submit.disabled = false
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (saving || submit.disabled) return
    saving = true
    form.inert = true
    try {
      const blob = await new Promise((resolve) => form.querySelector('.rc-crop-preview').toBlob(resolve))
      if (!blob) throw Error('无法生成图标，请换一张图片')
      await save(blob)
      dialog.close()
    } catch (cause) {
      error.textContent = cause.message
      form.inert = false
      saving = false
    }
  }
  document.body.append(dialog)
  input.click()
  return dialog
}
