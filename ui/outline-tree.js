// 只有下一行更深的符号才是分支。用父路径和同名序号标识，正文增删行不会改变折叠位置。
export function outlineTree(symbols, closed) {
  const parents = []
  const counts = new Map()
  const branches = new Set()
  for (const [i, row] of symbols.entries()) {
    if (!(symbols[i + 1]?.depth > row.depth)) continue
    const path = (parents[row.depth - 1] || '') + JSON.stringify([row.kind, row.name])
    const n = counts.get(path) || 0
    counts.set(path, n + 1)
    row.branch = parents[row.depth] = path + n
    branches.add(row.branch)
  }
  for (const id of closed) if (!branches.has(id)) closed.delete(id)
  return {
    symbols,
    branches,
    closed,
    visible() {
      const rows = []
      let hiddenBelow = Infinity
      for (const row of symbols) {
        if (row.depth > hiddenBelow) continue
        rows.push(row)
        hiddenBelow = closed.has(row.branch) ? row.depth : Infinity
      }
      return rows
    },
  }
}
