import { esc, projectGlyph, svg } from './common.js'

const groups = [
  ['error', '出错', 'warning'],
  ['waiting', '待确认', 'chat'],
  ['running', '工作中', 'spinner'],
  ['review', '已完成', 'done'],
]

export function timestamp(thread, kind) {
  const run = thread.latestRun
  if (kind === 'running') return run?.startedAt || run?.requestedAt || thread.runtime?.startedAt
  if (kind === 'waiting') return thread.pendingUserInputAt || thread.updatedAt
  return run?.completedAt || thread.updatedAt
}

function duration(seconds) {
  const two = (n) => String(n).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  return (hours ? hours + ':' : '') + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60)
}

function ago(seconds) {
  if (seconds < 60) return '刚刚'
  if (seconds < 3600) return Math.floor(seconds / 60) + ' 分钟前'
  if (seconds < 86400) return Math.floor(seconds / 3600) + ' 小时前'
  return Math.floor(seconds / 86400) + ' 天前'
}

// 时间独立更新，避免打断指针、滚动位置和正在播放的转圈动效。
export function updateCardTimes(card) {
  const now = Date.now()
  for (const el of card.querySelectorAll('time[data-at]')) {
    const seconds = Math.max(0, Math.floor((now - Number(el.dataset.at)) / 1000))
    const value = el.parentElement.dataset.status === 'running' ? duration(seconds) : ago(seconds)
    if (el.textContent !== value) el.textContent = value
  }
}

export function cardContent(project, mark, idOf) {
  const root = project.representative.workspaceRoot || ''
  const head = `<div class="rc-card-head"><span class="rc-option-icon">${projectGlyph(mark, true)}</span>
    <div><b>${esc(project.label)}</b><small title="${esc(root)}">${esc(root)}</small></div></div>`
  let list = ''
  for (const [kind, label, icon] of groups) {
    const threads = project.stats[kind]
    if (!threads.length) continue
    list += `<section><header>${label}<span>${threads.length}</span></header>`
    for (const t of threads) {
      const title = esc(t.title?.trim() || '未命名会话')
      const at = Date.parse(timestamp(t, kind))
      const time = Number.isFinite(at) ? `<time data-at="${at}"></time>` : ''
      list += `<button type="button" data-thread="${esc(idOf(t))}" data-status="${kind}" title="${title}">
        ${svg(icon)}<span>${title}</span>${time}${svg('jump', 'rc-card-jump')}</button>`
    }
    list += '</section>'
  }
  return head + `<div class="rc-card-list">${list || '<div class="rc-hint">暂无活跃会话</div>'}</div>`
}
