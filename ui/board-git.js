import { esc, svg } from './common.js'
import { empty, header } from './board-view.js'

export function workspaces(groups, api) {
  const roots = new Map()
  for (const g of groups) {
    for (const { project } of g.members || []) {
      if (project.isScratch || !project.workspaceRoot) continue
      const { environmentId, workspaceRoot } = project
      const add = (cwd, t) => {
        const key = JSON.stringify([environmentId, cwd])
        if (!roots.has(key))
          roots.set(key, { environmentId, cwd, key, group: g, online: api.connected(environmentId) })
        const row = roots.get(key)
        if (t && !row.thread) row.thread = t
      }
      add(workspaceRoot)
      for (const t of g.stats.threads) {
        if (
          t.environmentId === environmentId &&
          t.projectId === project.id &&
          (t.worktreePath || t.envMode !== 'worktree')
        )
          add(t.worktreePath || workspaceRoot, t)
      }
    }
  }
  return [...roots.values()]
}

// 只在看板内按需读取本地状态，限制并发。切走项目或关闭面板就停止派发。
export async function changes(roots, api, signal) {
  const queue = roots.slice()
  const results = new Map()
  const missing = []
  async function scan() {
    while (queue.length && !signal.aborted) {
      const root = queue.shift()
      if (!root.online) {
        missing.push(root.group.label)
        continue
      }
      try {
        const state = await api.branches.localStatus(root)
        if (!state || state.isRepo === false) continue
        const tree = state.workingTree
        if (!tree || tree.filesOmitted) {
          missing.push(root.group.label)
          continue
        }
        results.set(root.key, tree)
      } catch {
        missing.push(root.group.label)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, scan))
  const seen = new Set()
  const files = []
  let plus = 0,
    minus = 0
  for (const root of roots) {
    const tree = results.get(root.key)
    if (!tree) continue
    const key = JSON.stringify([root.environmentId, tree.rootPath || root.cwd])
    if (seen.has(key)) continue
    seen.add(key)
    for (const file of tree.files || []) {
      const add = Number(file.insertions) || 0,
        del = Number(file.deletions) || 0
      files.push({ root, file, add, del })
      plus += add
      minus += del
    }
  }
  return { files, plus, minus, missing, repoCount: seen.size }
}

function hint({ root, file, add, del }) {
  return `${root.group.label} · ${file.path}  +${add} −${del}`
}
export function gitCard(data) {
  const refresh = `<button class="link" data-do="refresh" title="刷新代码改动" aria-label="刷新代码改动">${svg('refresh')}</button>`
  if (!data) return header('代码改动', '', '', 'git') + empty('读取 Git 状态…', 'spinner')
  const { files, plus, minus, missing, repoCount } = data
  const skipped = missing.length
    ? `<span class="micro cut" title="${esc(missing.join('、'))}">${missing.length} 个目录未读取</span>`
    : ''
  const count = files.length
    ? `<button class="link" data-do="files">${files.length} 个文件 ${svg('right')}</button>`
    : ''
  const title = header('代码改动', '', skipped + refresh + count, 'git')
  if (!files.length)
    return (
      title +
      empty(
        repoCount ? '已读取的工作区无改动' : missing.length ? '暂时无法读取 Git 状态' : '暂无 Git 仓库',
        'git'
      )
    )
  const visible = files.slice(0, 48)
  const max = Math.max(1, ...visible.map((f) => f.add + f.del))
  const bars = visible
    .map((f, i) => {
      const label = esc(hint(f))
      const bar = (v, cls) => (v ? `<i class="${cls}" style="--value:${(v / max) * 100}%"></i>` : '')
      return `<button data-bar="${i}" aria-label="${label}" title="${label}">${bar(f.add, '') + bar(f.del, 'minus') || '<i class="neutral"></i>'}</button>`
    })
    .join('')
  return (
    title +
    `<div class="codeData"><div class="lines"><span class="green">+${plus}</span><span class="red">−${minus}</span></div>
    <span class="micro delta">按文件 · ${new Set(files.map((f) => f.root.group.key)).size} 个项目${visible.length < files.length ? ' · 仅绘制前 48 个文件' : ''}</span>
    <div class="bars">${bars}</div><div class="axis"><span>新增 / 删除</span><span>行</span></div></div>`
  )
}

export function fileSheet(data, filter, selected) {
  const needle = filter.trim().toLowerCase()
  const html = data?.files
    .map((f, i) => {
      const { root, file, add, del } = f
      if (!(root.group.label + ' ' + file.path).toLowerCase().includes(needle)) return ''
      return `<button class="item" aria-current="${i === selected}" data-file="${i}" title="${esc(hint(f))}">${svg('file')}<span class="copy"><span class="subject cut">${esc(file.path)}</span><span class="info"><span>${esc(root.group.label + ' · ' + root.cwd)}</span></span></span><span class="green">+${add}</span><span class="red">−${del}</span></button>`
    })
    .join('')
  return {
    label: '代码改动 · ' + (data?.files.length || 0),
    html: html || empty(data ? '没有匹配的文件' : '读取 Git 状态…', 'git'),
  }
}
