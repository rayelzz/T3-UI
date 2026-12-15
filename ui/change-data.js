import { gitExtra } from './git-extra.js'

const safe = (p) => p && !p.includes('\0') && !p.split('/').some((v) => !v || v === '.' || v === '..')

// 状态栏只提供增删行数，可能把目录合并成一项、改名拆成两项。差异面板能按文件给出两端路径。
async function details(ctx, signal, { review, query, run }) {
  if (review) {
    const read = (trackedOnly) =>
      query(
        review.diffPreview({
          environmentId: ctx.environmentId,
          input: { cwd: ctx.cwd, sourceKind: 'working-tree', metadataOnly: true, trackedOnly },
        }),
        signal
      )
    const files = (result) => {
      const source = result.sources.find((s) => s.kind === 'working-tree')
      if (!source?.truncated) return source?.files
    }
    try {
      const first = await read(true)
      const tracked = files(first)
      const full = first.incomplete ? await read(false) : first
      const all = files(full)
      if (tracked && all?.length && !full.incomplete) {
        const known = new Set(tracked.map((f) => f.path))
        return all.map((f) => ({
          ...f,
          code: !known.has(f.path)
            ? '?'
            : f.previousPath
              ? 'R'
              : f.changeType === 'deleted'
                ? 'D'
                : f.changeType === 'new'
                  ? 'A'
                  : 'M',
        }))
      }
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  // 空仓库没有 HEAD，部分版本也会截断大仓库的明细。只在需要时读取 Git 自己的逐文件状态。
  return (await gitExtra(run, ctx, 'status', signal)).files
}

export async function readChanges(ctx, meta, signal, services, includeNested) {
  const { filesystem, query, localStatus } = services
  const root = meta.workingTree.rootPath || ctx.cwd
  const prefix = ctx.cwd.startsWith(root + '/') ? ctx.cwd.slice(root.length + 1) + '/' : ''
  const rows = await details(ctx, signal, services)
  const files = [],
    nested = []
  const candidates = rows.filter((f) => !f.fingerprint || f.fingerprint.startsWith('160000:'))
  // 子仓库在父仓库的差异中是一条目录记录，不能随「全选」提交为 Git 链接。
  if (candidates.length && filesystem) {
    for (let i = 0; i < candidates.length; i += 100) {
      const batch = candidates.slice(i, i + 100).filter((f) => safe(f.path) && f.path.startsWith(prefix))
      if (!batch.length) continue
      const paths = batch.map((f) => root + '/' + f.path)
      const { entries } = await query(
        filesystem.getMetadata({ environmentId: ctx.environmentId, input: { paths } }),
        signal
      )
      batch.forEach((f, j) => {
        f.directory = entries[j]?.kind === 'directory'
      })
    }
  }
  for (const f of rows) {
    const path = f.path.replace(/\/$/, '')
    if (!safe(path) || !path.startsWith(prefix)) continue
    const relative = path.slice(prefix.length)
    if (f.directory || f.path.endsWith('/') || f.fingerprint?.startsWith('160000:')) {
      nested.push({ relative, cwd: root + '/' + path })
    } else if (!f.previousPath || (safe(f.previousPath) && f.previousPath.startsWith(prefix))) {
      files.push({ ...f, path, relative })
    }
  }
  if (!includeNested) return { files }
  for (const repo of nested) {
    if (signal.aborted) break
    try {
      const status = await localStatus(ctx, repo.cwd)
      if (status?.workingTree?.rootPath !== repo.cwd) continue
      repo.branch = status.refName
      repo.files = status.hasWorkingTreeChanges
        ? await details({ ...ctx, cwd: repo.cwd }, signal, services)
        : []
    } catch {
      /* 保持子仓库只读，父仓库仍然可用。 */
    }
  }
  return { files, nested }
}
