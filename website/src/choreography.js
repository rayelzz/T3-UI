import icons from './icons.json'

// 每段动作都按当前页面的实际位置取点。光标、选框、文字共享同一时钟。
const names = ['Ada', 'Lin', 'Mia', 'Kai', 'Leo', 'Ivy', 'Rio', 'Sam']
const colors = ['#325fd3', '#dd4e36', '#309060', '#c08318', '#8954cd', '#d44c90', '#118c99', '#d86723']
const clamp = (x) => Math.max(0, Math.min(1, x))
const glide = (x) => x * x * (3 - 2 * x)
const mix = (a, b, t) => a + (b - a) * t
const $ = (s, root = document) => (typeof s === 'string' ? root.querySelector(s) : s)
function node(parent, cls, tag = 'div') {
  const e = document.createElement(tag)
  e.className = cls
  parent.append(e)
  return e
}
function rect(el) {
  const { left, top, width, height } = el.getBoundingClientRect()
  return { x: left + scrollX, y: top + scrollY, w: width, h: height }
}
const middle = (r, dx = 0.5, dy = 0.5) => [r.x + r.w * dx, r.y + r.h * dy]
const origin = (r) => [r.x, r.y]
function cursor(layer, i) {
  const e = node(layer, 'actor')
  e.style.setProperty('--tone', colors[i % 8])
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  arrow.setAttribute('viewBox', '0 0 24 24')
  arrow.innerHTML = icons['mouse-pointer-2']
  e.append(arrow)
  node(e, 'tip-name', 'b').textContent = names[i % 8]
  node(e, 'caret')
  node(e, 'pulse')
  return { el: e, x: 0, y: 0, ready: false }
}
function place(hand, x, y, tool = '', alpha = 1) {
  const { el } = hand
  hand.x = x
  hand.y = y
  hand.ready = true
  el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
  el.style.opacity = alpha
  if (el.dataset.tool !== tool) el.dataset.tool = tool
  el.classList.toggle('left-label', x > innerWidth - 57)
}
function marker(layer) {
  const box = node(layer, 'bounds')
  for (let i = 0; i < 4; i++) node(box, 'handle', 'i')
  const size = node(box, 'dimension', 'span')
  return (r, x = 1, y = x, alpha = 1) => {
    const width = Math.max(1, Math.round(r.w * x)),
      height = Math.max(1, Math.round(r.h * y))
    box.style.cssText =
      'left:' + r.x + 'px;top:' + r.y + 'px;width:' + width + 'px;height:' + height + 'px;opacity:' + alpha
    const label = width + ' × ' + height
    if (label !== size.textContent) size.textContent = label
  }
}
// 读实际字形与换行位置，保留文档原文。只改变可见范围，避免打字时下方内容跳动。
function lettering(el) {
  const range = document.createRange()
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const r = rect(el),
    points = []
  let minX = r.w,
    minY = r.h,
    maxX = 0,
    maxY = 0
  for (let part = walker.nextNode(); part; part = walker.nextNode()) {
    let j = 0
    for (const char of part.data) {
      range.setStart(part, j)
      j += char.length
      range.setEnd(part, j)
      const b = range.getBoundingClientRect()
      if (!b.height) continue
      const x = b.left + scrollX - r.x,
        y = b.top + scrollY - r.y
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + b.width)
      maxY = Math.max(maxY, y + b.height)
      points.push({ x: x + b.width, y, h: b.height })
    }
  }
  if (!points.length) return null
  const line = parseFloat(getComputedStyle(el).lineHeight)
  const start = { x: minX, y: points[0].y, h: points[0].h }
  return {
    r,
    points,
    start,
    line,
    box: { x: r.x + minX - 2, y: r.y + minY - 1, w: maxX - minX + 4, h: maxY - minY + 2 },
  }
}

function scene(host, root, offset = 0) {
  const layer = node(host, 'scene')
  const tracks = new Map(),
    jobs = [],
    restore = []
  let start,
    raf,
    closed = false,
    end = 0
  function hand(id) {
    if (!tracks.has(id)) tracks.set(id, cursor(layer, id + offset))
    return tracks.get(id)
  }
  function during(from, len, fn) {
    jobs.push({ from, len, fn })
    end = Math.max(end, from + len)
  }
  function hide(el) {
    const old = el.style.visibility
    el.style.visibility = 'hidden'
    const show = () => {
      el.style.visibility = old
    }
    restore.push(show)
    return show
  }
  function fly(id, at, duration, point) {
    const h = hand(id)
    let x, y, fresh
    during(at, duration, (t) => {
      const goal = point()
      if (!goal) return
      if (x === undefined) {
        fresh = !h.ready
        x = fresh ? goal[0] + (id % 2 ? -92 : 92) : h.x
        y = fresh ? goal[1] - 86 : h.y
      }
      const u = glide(t)
      place(
        h,
        mix(x, goal[0], u),
        mix(y, goal[1], u) - Math.sin(Math.PI * u) * (id % 2 ? 24 : 13),
        'move',
        fresh ? clamp(t * 3) : 1
      )
    })
  }
  function press(h) {
    const ring = h.el.lastElementChild
    ring.getAnimations().forEach((a) => a.cancel())
    ring.animate(
      [
        { transform: 'scale(.22)', opacity: 0.95 },
        { transform: 'scale(1.6)', opacity: 0 },
      ],
      { duration: 415, easing: 'ease-out' }
    )
  }
  function drift(id, at) {
    const h = hand(id)
    let x, y
    during(at, 440, (t) => {
      if (!h.ready) return
      x ??= h.x
      y ??= h.y
      place(h, x + (id % 2 ? -55 : 65) * t * t, y - 32 * t, 'move', 1 - t)
    })
  }
  function draw(id, el, at, duration = 640, approach = 360) {
    el = $(el, root)
    if (!el) return
    const show = hide(el),
      box = marker(layer),
      h = hand(id)
    fly(id, at - approach, approach, () => origin(rect(el)))
    let down = false
    during(at, duration, (t) => {
      if (!down) {
        down = true
        press(h)
      }
      const r = rect(el),
        w = glide(t),
        v = glide(t ** 1.15)
      box(r, w, v)
      place(h, ...middle(r, w, v), 'draw')
      if (t === 1) show()
    })
    during(at + duration, 480, (t) => box(rect(el), 1, 1, 1 - t * t))
  }
  function type(id, el, at, duration, resize = false, approach = 390) {
    el = $(el, root)
    if (!el) return
    const show = hide(el),
      box = marker(layer),
      h = hand(id)
    let a,
      last = -1,
      done
    const reset = () => {
      for (const prop of ['scale', 'transform-origin', 'clip-path']) el.style.removeProperty(prop)
    }
    restore.push(reset)
    const letters = () => (a ??= lettering(el))
    fly(id, at - approach, approach, () => {
      const g = letters()
      return g ? [g.r.x + g.start.x, g.r.y + g.start.y + g.start.h / 2] : origin(rect(el))
    })
    during(at, duration, (t) => {
      const g = letters()
      if (!g) {
        show()
        return
      }
      const { r, start, points, line } = g
      const scale = resize ? 0.52 : 1
      const n = Math.floor(t * points.length)
      if (n === last) return
      if (last < 0) {
        press(h)
        if (resize) {
          el.style.transformOrigin = '0 0'
          el.style.scale = String(scale)
        }
        show()
      }
      last = n
      const p = points[n - 1] || start
      const mid = p.y + p.h / 2,
        top = Math.max(0, mid - line / 2),
        bottom = mid + line / 2
      el.style.clipPath =
        'polygon(0 -6px,100% -6px,100% ' +
        top +
        'px,' +
        p.x +
        'px ' +
        top +
        'px,' +
        p.x +
        'px ' +
        bottom +
        'px,0 ' +
        bottom +
        'px)'
      box(g.box, scale)
      place(h, r.x + p.x * scale, r.y + mid * scale, 'type')
      if (t === 1) {
        el.style.removeProperty('clip-path')
        done = [h.x, h.y]
      }
    })
    const finish = at + duration
    if (resize) {
      during(finish, 210, (t) => {
        if (!a || !done) return
        const [x, y] = middle(a.box, 0.52, 0.52)
        place(h, mix(done[0], x, glide(t)), mix(done[1], y, glide(t)), 'move')
      })
      during(finish + 210, 520, (t) => {
        if (!a) return
        const k = mix(0.52, 1, glide(t))
        el.style.scale = String(k)
        box(a.box, k)
        place(h, ...middle(a.box, k, k), 'resize')
        if (t === 1) reset()
      })
    }
    during(finish + (resize ? 730 : 0), 400, (t) => {
      if (a) box(a.box, 1, 1, 1 - t * t)
    })
  }
  function rule(id, at, vertical, reverse = false) {
    const h = hand(id),
      line = node(layer, 'ruler')
    const area = () => {
      const wrap = root.closest('.wrap') || $('.wrap', root)
      const r = rect(wrap),
        pad = parseFloat(getComputedStyle(wrap).paddingLeft)
      return vertical
        ? {
            x: reverse ? r.x + r.w - pad : r.x + pad,
            y: Math.max(scrollY, r.y),
            w: 1,
            h: Math.min(r.h, innerHeight),
          }
        : { x: 0, y: rect($('h1,h2', root)).y, w: innerWidth, h: 1 }
    }
    fly(id, at - 300, 300, () => origin(area()))
    during(at, 590, (t) => {
      const r = area(),
        k = glide(t)
      const w = r.w * (vertical ? 1 : k),
        v = r.h * (vertical ? k : 1)
      line.style.cssText = 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + w + 'px;height:' + v + 'px'
      place(h, r.x + w, r.y + v, 'draw')
    })
    during(at + 590, 690, (t) => {
      line.style.opacity = 1 - t
    })
  }
  function tap(id, selector, at, fn, x = 0.45, hover) {
    const h = hand(id)
    const point = () => {
      const el = $(selector, root)
      if (!el) return null
      const [px, py] = middle(rect(el), x)
      const frame = rect($('.app-stage', root))
      return px >= frame.x && px <= frame.x + frame.w && py >= frame.y && py <= frame.y + frame.h
        ? [px, py]
        : null
    }
    fly(id, at - 450, 430, point)
    if (hover)
      during(at - 115, 1, () => {
        if (point()) hover()
      })
    during(at, 1, () => {
      const p = point()
      if (p) {
        place(h, ...p, 'click')
        press(h)
        fn()
      }
    })
  }
  function finish() {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    for (const clean of restore) clean()
    layer.remove()
  }
  function run(time) {
    if (closed) return
    start ??= time
    const now = time - start
    try {
      for (const job of jobs) {
        if (job.complete || now < job.from) continue
        const t = clamp((now - job.from) / job.len)
        job.fn(t)
        job.complete = t === 1
      }
    } catch (err) {
      finish()
      console.warn('已跳过本段动效', err)
      return
    }
    if (now >= end) finish()
    else raf = requestAnimationFrame(run)
  }
  return {
    hand,
    during,
    draw,
    type,
    rule,
    tap,
    drift,
    finish,
    play: () => {
      jobs.sort((a, b) => a.from - b.from)
      raf = requestAnimationFrame(run)
    },
  }
}

// 八个光标先绕图标集合，再分头打字、拉线、搭建窗口。
function opening(host, controls) {
  const root = $('.hero')
  const s = scene(host, root)
  const logo = $('.splash', root)
  logo.hidden = false
  for (let id = 0; id < 8; id++) {
    const h = s.hand(id),
      a = (id * Math.PI) / 4
    s.during(0, 860, (t) => {
      const r = rect(logo)
      const angle = a + (id % 4 === 3 ? -1 : 1) * t * (1.58 + 0.18 * (id % 3))
      const k = glide(clamp(t * 1.65))
      const radius = mix(Math.min(innerHeight, innerWidth) * 0.78, r.w * (0.81 + 0.135 * (id % 3)), k)
      const y = Math.min(r.y + r.h / 2, innerHeight - 50)
      place(
        h,
        r.x + r.w / 2 + radius * Math.cos(angle),
        y + radius * Math.sin(angle) * 0.74,
        'orbit',
        clamp(t * 6)
      )
      h.el.style.setProperty('--heading', angle - Math.PI / 4 + 'rad')
    })
  }
  s.rule(0, 1160, true)
  s.rule(1, 1160, true, true)
  s.rule(2, 1170, false)
  s.type(3, '.hero-copy .kicker', 1350, 640)
  s.type(4, 'h1', 1280, 820, true)
  s.type(5, '.lede', 1500, 1810)
  s.draw(6, '.hero-copy .ink', 1390, 520)
  s.draw(7, '.hero-copy .line', 1530, 510)
  s.draw(0, '.app-stage', 2190, 725)
  s.draw(1, '.app-stage .studio>.side', 3100, 695)
  s.draw(2, '.app-stage .chat', 3130, 720)
  s.draw(3, '.app-stage .book', 3190, 710)
  s.draw(6, '.app-stage .tray', 3800, 585)
  s.draw(7, '.app-stage .sessions', 3830, 515)
  s.draw(0, '.app-stage .browse', 3890, 675)
  s.draw(4, '.app-stage .symbols', 4070, 605)
  s.draw(5, '.app-stage .conversation', 3880, 640)
  s.draw(2, '.app-stage .chat>.composer', 4240, 670)
  s.draw(3, '.app-stage .book pre', 4280, 600)
  s.type(1, '.app-stage .question', 4560, 1050, false, 335)
  s.type(7, '.app-stage .conversation h3', 4740, 785)
  s.draw(5, '.app-stage .conversation img', 5000, 690)
  s.drift(1, 5720)
  s.drift(3, 5140)
  s.drift(5, 5880)
  s.drift(7, 5640)
  s.drift(2, 5450)
  s.drift(4, 5010)
  // 演示只调用模拟工作区的状态接口，不向网页或桌面派发点击。
  const action = (id, selector, at, key, value, x, hover) =>
    s.tap(
      id,
      '.app-stage ' + selector,
      at,
      () => controls.current?.[key](value),
      x,
      hover === undefined ? null : () => controls.current?.hover(hover)
    )
  action(6, '.project:nth-child(3)', 6060, 'project', 2, 0.55, 2)
  s.during(6690, 1, () => controls.current?.hover(-1))
  action(0, '.threads button:nth-child(2)', 6840, 'thread', 1, 0.32)
  action(6, '.project:first-child', 7750, 'project', 0, 0.55, 0)
  s.during(8240, 1, () => controls.current?.hover(-1))
  action(0, '.outline-row:nth-child(3) .row', 8070, 'outline', 2, 0.36)
  action(6, '.browse .row.indent', 8840, 'file', 'src/catalog.ts', 0.34)
  action(0, '.browse .tools .tool:nth-child(3)', 9610, 'mode', 'git')
  action(6, '.browse .tools .tool:first-child', 10870, 'mode', 'files')
  action(0, '.browse [data-path="README.md"]', 11500, 'file', 'README.md', 0.31)
  s.drift(6, 11250)
  s.drift(0, 11920)
  s.during(1790, 1, () => {
    logo.hidden = true
  })
  const finish = s.finish
  s.finish = () => {
    finish()
    logo.hidden = true
    controls.current?.hover(-1)
  }
  return s
}

// 各个版块独立触发，卡片在首次进入屏幕时从左上角拉出。
function part(host, el, index) {
  const s = scene(host, el, index)
  if (el.matches('.head')) {
    if (innerWidth > 700) {
      s.rule(3, 350, true)
      s.rule(4, 430, true, true)
      s.rule(5, 385, false)
      for (const i of [3, 4, 5]) s.drift(i, 1080)
    }
    s.type(0, 'h2', 420, 680, true)
    s.type(1, '.aside', 520, 1200)
    s.type(2, '.kicker', 320, 360, false, 300)
    s.drift(0, 1940)
    s.drift(1, 1820)
    s.drift(2, 835)
  } else {
    const delay = 330 + (index % 3) * 120
    s.draw(0, el, delay, 635, 320)
    const label = el.querySelector('.work-copy h3,.caption,.theme-name,h2,.brand')
    const desc = el.querySelector('.work-copy p,.theme-note,.lead p')
    if (label) s.type(1, label, delay + 730, 475, false, 330)
    if (desc) s.type(0, desc, delay + 1040, 805, false, 340)
    if (label) s.drift(1, delay + 1310)
    if (el.matches('.dl-panel')) {
      s.draw(2, '.ink', delay + 1050, 465)
      s.draw(3, '.line', delay + 1140, 465)
      s.drift(2, delay + 1700)
      s.drift(3, delay + 1770)
    }
    s.drift(0, delay + (desc ? 1930 : 810))
  }
  return s
}

export function playPage(controls, replay) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  if (!window.IntersectionObserver || (reduce.matches && !replay)) return
  const host = node(document.body, 'motion-layer')
  host.setAttribute('aria-hidden', 'true')
  const live = new Map(),
    pending = new Map()
  const hero = $('.hero')
  let index = 0,
    stopped = false
  const finish = (el) => {
    const s = live.get(el)
    if (s) {
      s.finish()
      live.delete(el)
    }
    if (pending.has(el)) {
      clearTimeout(pending.get(el))
      pending.delete(el)
    }
    el.removeAttribute('data-await')
    observer.unobserve(el)
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target: el, isIntersecting } of entries) {
        if (!isIntersecting) {
          if (live.has(el) || pending.has(el)) finish(el)
          continue
        }
        if (live.has(el) || pending.has(el)) continue
        const delay = el === hero ? 0 : 110
        pending.set(
          el,
          setTimeout(() => {
            pending.delete(el)
            if (stopped) return
            const s = el === hero ? opening(host, controls) : part(host, el, index % 8)
            index += el.matches('.head') ? 3 : 2
            el.removeAttribute('data-await')
            live.set(el, s)
            s.play()
          }, delay)
        )
      }
    },
    { rootMargin: '0px 0px -6% 0px' }
  )
  const targets = [
    hero,
    ...document.querySelectorAll('.head,.figure,.work,.theme-item,.sample,.dl-panel,footer .wrap'),
  ]
  for (const el of targets) {
    el.setAttribute('data-await', '')
    observer.observe(el)
  }
  function takeOver(e) {
    for (const el of targets) {
      if (el.contains(e.target)) finish(el)
    }
  }
  function escape(e) {
    if (e.key === 'Escape') stop()
  }
  function stop() {
    if (stopped) return
    stopped = true
    observer.disconnect()
    for (const el of targets) finish(el)
    host.remove()
    document.removeEventListener('pointerdown', takeOver, true)
    document.removeEventListener('focusin', takeOver, true)
    document.removeEventListener('keydown', escape)
    reduce.removeEventListener('change', stop)
  }
  document.addEventListener('pointerdown', takeOver, true)
  document.addEventListener('focusin', takeOver, true)
  document.addEventListener('keydown', escape)
  reduce.addEventListener('change', stop)
  return stop
}
