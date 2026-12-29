import { esc, svg, projectGlyph } from './common.js'
import { timestamp } from './dock-card.js'

const titles = {
  search: '搜索会话',
  waiting: '待确认',
  error: '出错',
  review: '待验收',
  running: '执行中',
  done: '今日已处理',
  pending: '需要你处理',
}
const flags = {
  waiting: '<i class="dot amber"></i>',
  error: svg('warning', 'red'),
  review: svg('done', 'green'),
  running: svg('spinner', 'blue spinner'),
  done: svg('check', 'green'),
}
const colors = ['#70a5ff', '#ab90f2', '#42c6a2', '#ebac59', '#f3889a', '#53b9d2']
const two = (n) => String(n).padStart(2, '0')
const clock = (t) => two(t.getHours()) + ':' + two(t.getMinutes())
const agent = (t) => t.runtime?.providerName || t.modelSelection?.provider || t.modelSelection?.model
const text = (t) => t.title?.trim() || '未命名会话'

export function greeting(now, localUser) {
  const user = globalThis.Clerk?.user
  const family = user?.lastName?.trim()
  const given = user?.firstName?.trim()
  const han = /^\p{Script=Han}+$/u
  const name = [
    han.test(family) && han.test(given) ? family + given : null,
    user?.fullName,
    [user?.firstName, user?.lastName].filter(Boolean).join(' '),
    user?.username,
    localUser,
  ].find((value) => typeof value === 'string' && value.trim())
  const hour = now.getHours()
  const hello =
    hour < 5 ? '夜深了' : hour < 9 ? '早上好' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好'
  return hello + (name ? '，' + name.trim() : '') + '。'
}

// 看板和 Dock 使用同一份待办状态。今日已处理按会话去重，未读不计入。
export function collect(groups, api, projects, now, search = false) {
  const day = new Date(now).setHours(0, 0, 0, 0)
  const lists = { waiting: [], error: [], review: [], running: [], done: [] }
  if (search) lists.search = []
  const tracks = []
  for (const g of groups) {
    const { stats } = g
    const mark = `<span class="rc-option-icon">${projectGlyph(projects.mark(g), true)}</span>`
    const kinds = new Map()
    for (const kind of ['waiting', 'error', 'review', 'running'])
      for (const t of stats[kind]) kinds.set(t, kind)
    const blocks = []
    for (const t of stats.threads) {
      const run = t.latestRun
      const id = api.idOf(t)
      const kind = kinds.get(t)
      const end = Date.parse(run?.completedAt)
      const at = kind
        ? Date.parse(timestamp(t, kind))
        : Math.max(
            Date.parse(t.settledAt) || 0,
            run?.status === 'completed' && !t.source?.latestRunQuiet && Date.parse(t.lastVisitedAt) >= end
              ? end
              : 0
          )
      const processed = at >= day && at <= now
      if (search)
        lists.search.push({
          id,
          t,
          at: Date.parse(t.updatedAt),
          kind: kind || (processed ? 'done' : 'idle'),
          g,
          mark,
        })
      if (kind || processed) {
        const state = kind || 'done'
        lists[state].push({ id, t, at, kind: state, g, mark })
      }
      const start = Date.parse(
        run?.startedAt || run?.requestedAt || (kind === 'running' && t.runtime?.startedAt)
      )
      const active = !Number.isFinite(end) && (kind === 'running' || run?.status === 'running')
      const stop = active ? +now : end
      if (Number.isFinite(start) && stop >= day && start <= stop && start <= now) {
        blocks.push({ id, start: Math.max(day, start), stop: Math.min(stop, +now), active, title: text(t) })
      } else if (!Number.isFinite(start) || !Number.isFinite(stop)) {
        // 只有一个时间戳时以点标记，不推算缺失的执行时长。
        const point = Number.isFinite(end) ? end : Number.isFinite(start) ? start : Date.parse(t.updatedAt)
        if (point >= day && point <= now) {
          const event = Number.isFinite(end) ? '结束' : Number.isFinite(start) ? '开始' : '更新'
          blocks.push({ id, start: point, stop: point, event, title: text(t) })
        }
      }
    }
    if (blocks.length) tracks.push({ g, mark, blocks: blocks.sort((a, b) => a.start - b.start) })
  }
  for (const [kind, list] of Object.entries(lists))
    list.sort((a, b) => (kind === 'waiting' ? a.at - b.at : b.at - a.at))
  lists.pending = [...lists.waiting, ...lists.error, ...lists.review]
  return { lists, tracks, now, day }
}

export function empty(message, icon = 'done') {
  return `<div class="empty">${svg(icon)}${esc(message)}</div>`
}
export function header(label, count = '', action = '', icon = '') {
  return `<div class="cardTop">${icon ? svg(icon) : ''}<h2>${label}</h2><span class="num">${count}</span>${action}</div>`
}
function description(t, kind) {
  if (kind === 'error') return '执行失败'
  if (kind === 'review') return '完成未读'
  if (t.hasPendingApprovals) return '等待审批'
  if (t.hasPendingUserInput) return '等待回复'
  if (t.pendingSubagentRequest) return '子任务请求'
  if (t.pendingGuestMessageCount) return '新消息'
  return '确认计划'
}
function item({ id, t, at, kind, g, mark }, featured = false) {
  const pending = ['waiting', 'error', 'review'].includes(kind)
  const model = agent(t)
  const when = Number.isFinite(at) ? `<time data-at="${at}"></time>` : ''
  const subtitle = [g.label, typeof model === 'string' ? model : null, pending ? description(t, kind) : null]
    .filter(Boolean)
    .join(' · ')
  const stamp = kind === 'waiting' ? svg(t.hasActionableProposedPlan ? 'list' : 'chat', 'amber') : flags[kind]
  const label = kind === 'waiting' ? '查看请求' : kind === 'error' ? '查看错误' : '查看结果'
  return `<button class="item ${featured ? 'featured' : ''}" data-status="${kind}" data-task="${esc(id)}" title="${esc(g.label + ' · ' + text(t))}">
  <span class="badge">${mark}${pending ? `<span class="stamp">${stamp}</span>` : ''}</span>
  <span class="copy"><span class="subject cut">${esc(text(t))}</span>
  <span class="info" data-status="${kind}">${kind === 'running' ? flags.running : ''}<span>${esc(subtitle)}</span>${pending ? '' : when}</span>
  ${featured ? `<span class="primary">${label}${svg('jump')}</span>` : ''}</span>
  ${pending ? when : kind === 'running' ? '<span class="meter"><i></i></span>' : kind === 'done' ? flags.done : ''}</button>`
}

export function intro({ lists, now }, localUser) {
  const count = lists.pending.length
  const stats = ['waiting', 'error', 'review', 'running', 'done'].filter(
    (k) => k !== 'error' || lists.error.length
  )
  return `<h1>${esc(greeting(now, localUser))}<span>${count ? `有 ${count} 件事等你处理。` : '待办都处理完了。'}</span></h1>
  <div class="stats">${stats.map((k) => `<button data-list="${k}">${flags[k]}<b>${lists[k].length}</b>${titles[k]}</button>`).join('')}</div>`
}
export function card(lists, kind) {
  const rows = lists[kind]
  const pending = kind === 'pending'
  const label = kind === 'done' ? '已处理' : titles[kind]
  const limit = pending ? 6 : 3
  const link = `<button class="link" data-list="${kind}" aria-label="全部${label}">${rows.length > limit || kind === 'done' ? '全部' : ''}${svg('right')}</button>`
  const divider = rows.length - lists.review.length
  const body = rows
    .slice(0, limit)
    .map((row, i) => {
      const line =
        pending && i && i === divider ? `<div class="divider">完成未读 · ${lists.review.length}</div>` : ''
      return line + item(row, pending && i === 0)
    })
    .join('')
  return (
    header(label, rows.length, rows.length ? link : '') +
    `<div class="listArea">${body || empty(pending ? '所有待办已处理' : kind === 'running' ? '没有正在执行的会话' : '今天还没有处理记录')}</div>`
  )
}
export function listSheet(lists, kind, filter) {
  const needle = filter.trim().toLowerCase()
  const rows = lists[kind].filter(({ t, g }) =>
    [g.label, agent(t), text(t)].join(' ').toLowerCase().includes(needle)
  )
  return {
    label: titles[kind] + ' · ' + rows.length,
    html: rows.map((row) => item(row)).join('') || empty(needle ? '没有匹配的会话' : '暂无会话', 'chat'),
  }
}

function interval(block) {
  const start = clock(new Date(block.start))
  if (block.event) return block.event + ' ' + start
  if (block.active) return start + ' – 现在'
  const seconds = Math.round((block.stop - block.start) / 1000)
  if (seconds < 60) return start + ' · ' + (seconds ? seconds + ' 秒' : '不到 1 秒')
  return start + ' – ' + clock(new Date(block.stop))
}

// 色框至少容纳完整标题，框内底线独立表示真实时段。相邻色框放不下时另起一层。
export function layoutTimeline(card) {
  const width = card.querySelector('.ticks')?.getBoundingClientRect().width
  if (!width) return
  const positions = []
  const gap = 8
  for (const lane of card.querySelectorAll('.lane')) {
    const ends = []
    for (const item of lane.querySelectorAll('button')) {
      const label = Math.ceil(item.querySelector('.threadName').getBoundingClientRect().width)
      const x = Math.min(width - 7, (Number(item.dataset.start) * width) / 100)
      const end = Math.max(x + 7, (Number(item.dataset.end) * width) / 100)
      const size = Math.max(label, end - x)
      // 色框可以向左或向右延展，但必须覆盖本次运行的起止点。
      const latest = Math.min(x, width - size)
      let row = ends.findIndex((right) => right + gap <= latest)
      if (row === -1) row = ends.length
      const left = Math.max(end - size, (ends[row] ?? -gap) + gap)
      ends[row] = left + size
      positions.push({ item, row, left, size, length: end - x, offset: x - left })
    }
  }
  // 所有文字只测量一次，再集中更新位置，避免拖动侧栏时反复触发布局计算。
  for (const { item, row, left, size, length, offset } of positions) {
    item.style.cssText = `grid-row:${row + 1};--x:${left}px;width:${size}px;--offset:${offset}px;--length:${length}px`
  }
}

export function timeline({ now, day, tracks }, recent) {
  const hour = 3600000
  const tomorrow = new Date(now).setHours(24, 0, 0, 0)
  const first = tracks.reduce((min, row) => Math.min(min, row.blocks[0].start), +now)
  const until = Math.min(tomorrow, day + (Math.floor((now - day) / hour) + 2) * hour)
  const last = recent ? Math.max(day + 5 * hour, until) : Math.max(new Date(now).setHours(18, 0, 0, 0), until)
  const start = recent
    ? Math.max(day, last - 5 * hour)
    : Math.min(new Date(now).setHours(8, 0, 0, 0), day + Math.floor((first - day) / hour) * hour)
  const span = last - start
  const pct = (t) => Math.round(((t - start) / span) * 10000) / 100
  const cursor = pct(new Date(now).setSeconds(0, 0))
  const step = span > 12 * hour ? 2 : 1
  const slots = span / hour / step
  const ticks = Array.from({ length: Math.ceil(slots) }, (_, i) => start + i * hour * step)
    .map(
      (t) =>
        `<span style="left:${pct(t)}%;--distance:${Math.abs(pct(t) - cursor)}cqw">${clock(new Date(t))}</span>`
    )
    .join('')
  const title = header(
    '今日时间线',
    '',
    `<span class="micro">每个会话最近一轮</span><button class="link" data-do="range" title="${recent ? '显示今天' : '聚焦最近时段'}">${clock(new Date(start))} – ${last === tomorrow ? '24:00' : clock(new Date(last))}${svg('down')}</button>`
  )
  const rows = tracks
    .map(({ g, mark, blocks }, i) => {
      const items = blocks
        .filter((b) => b.stop >= start)
        .map((b) => {
          const left = pct(Math.max(b.start, start))
          const period = interval(b)
          const hint = esc(b.title + ' · ' + period)
          const end = b.active ? cursor : pct(b.stop)
          return `<button data-task="${esc(b.id)}" data-start="${left}" data-end="${end}" aria-label="${hint}">
          <span class="timing" aria-hidden="true"><i class="bar${b.event ? ' point' : ''}"></i></span>
          <span class="threadName">${esc(b.title)}</span><span class="period" aria-hidden="true">${period}</span>
        </button>`
        })
      if (!items.length) return ''
      return `<div class="track" style="--tint:${colors[i % colors.length]}">
        <div class="rowLabel">${mark}<span>${esc(g.label)}</span></div><div class="lane">${items.join('')}</div>
      </div>`
    })
    .join('')
  const headings = `<div class="timeHdr"><span class="rowLabel">项目</span>
    <div class="ticks">${ticks}</div></div>`
  return (
    title +
    (rows
      ? `<div class="timeline" style="--slots:${slots};--now:${cursor}%">${headings}${rows}<div class="now"><div class="future"></div><div class="cursor"></div><b>${clock(now)}</b></div></div>`
      : empty(recent ? '这个时段暂无记录' : '今天还没有运行记录', 'history'))
  )
}
