import { gitExtra } from './git-extra.js'
import { readChanges } from './change-data.js'
import { amendCommit } from './amend-commit.js'

const failure = (cause, fallback) => {
  const text = String(cause)
  if (/overwritten|local changes|would be lost|conflict/i.test(text))
    return '本地改动与目标分支冲突，请先处理改动再重试'
  if (/already checked out|already used by worktree/i.test(text)) return '这个分支正在另一个工作树中使用'
  if (/already exists/i.test(text)) return '该分支已经存在'
  if (/permission denied|unauthorized|forbidden/i.test(text)) return '没有操作权限，请检查连接和仓库权限'
  if (/non-fast-forward|fetch first/i.test(text)) return '远程分支有新提交，请先获取并检查差异'
  if (/no longer checked out/i.test(text)) return '分支已变化，请刷新后重新选择'
  if (/user\.email|identity unknown/i.test(text)) return '请先在 Git 中设置用户名和邮箱'
  if (/hook (failed|declined)|pre-commit|commit-msg/i.test(text)) return '提交检查未通过，请检查 Git 钩子'
  return fallback
}

export function branchApi({
  git,
  review,
  filesystem,
  query,
  stacked,
  thread,
  drafts,
  reg,
  execute,
  run,
  newThread,
  snapshot,
  currentContext,
  fileState,
  panel,
}) {
  const options = { reportFailure: false, reportDefect: false }
  const verify = (ctx) => {
    if (!currentContext(ctx)) throw Error('会话或工作目录已切换，请重新操作')
  }
  async function call(ctx, operation, input, message) {
    if (!operation || !execute) throw Error('当前版本的 T3 不支持此操作')
    const result = await execute(reg, operation, { environmentId: ctx.environmentId, input }, options)
    if (result._tag !== 'Success') throw Error(failure(result.cause, message))
    return result.value
  }
  function status(ctx) {
    return reg.get(
      git.status({ environmentId: ctx.environmentId, input: { cwd: ctx.cwd, omitWorkingTreeFiles: false } })
    ).value
  }
  function refreshStatus(ctx, message = '无法刷新 Git 状态') {
    return call(ctx, git.refreshStatus, { cwd: ctx.cwd, omitResult: true }, message)
  }
  function localStatus(ctx, cwd = ctx.cwd) {
    return call(ctx, git.refreshStatus, { cwd, localOnly: true, omitResult: false }, '无法读取本地 Git 状态')
  }
  const changes = (ctx, meta, signal, includeNested = true) =>
    readChanges(ctx, meta, signal, { review, filesystem, query, localStatus, run }, includeNested)
  async function runAction(ctx, expectedBranch, input, fallback) {
    verify(ctx)
    if (!stacked || !execute || !expectedBranch) throw Error('当前分支无法提交或推送')
    const { environmentId, cwd } = ctx
    const result = await execute(
      reg,
      stacked.runStackedAction({ environmentId, cwd }),
      { actionId: crypto.randomUUID(), expectedBranch, ...input },
      options
    )
    if (result._tag !== 'Success') throw Error(failure(result.cause, fallback))
    return result.value
  }
  async function commit(ctx, expected, files, message, amend, signal) {
    verify(ctx)
    const filePaths = [
      ...new Set(files.flatMap((f) => (f.previousPath ? [f.previousPath, f.path] : [f.path]))),
    ]
    // T3 不指定文件时会提交整组改动，所以即使全选也传入明确的文件清单。
    if (!filePaths.length && !amend) throw Error('请先勾选要提交的文件')
    syncFiles(ctx)
    const fresh = await localStatus(ctx)
    verify(ctx)
    if (!expected || fresh?.refName !== expected) throw Error('分支已变化，请刷新后重新选择')
    if (files.length) {
      // 确认弹窗停留期间，原来的文件可能已被替换为目录。重新核对，防止路径扩大到整棵子树。
      const updated = await changes(ctx, fresh, signal, false)
      const byPath = new Map(updated.files.map((f) => [f.path, f]))
      if (
        files.some((f) => {
          const now = byPath.get(f.path)
          return (
            !now ||
            f.code !== now.code ||
            f.previousPath !== now.previousPath ||
            f.fingerprint !== now.fingerprint
          )
        })
      )
        throw Error('所选文件已变化，请核对改动后重试')
    }
    verify(ctx)
    if (signal.aborted) throw Error('本次提交已取消')
    syncFiles(ctx)
    if (amend) return amendCommit(run, ctx, expected, filePaths, message, amend, signal)
    const { current } = snapshot()
    const result = await runAction(
      ctx,
      expected,
      {
        action: 'commit',
        filePaths,
        projectId: current.projectId,
        ...(!current.draftId ? { threadId: ctx.threadId } : {}),
        ...(message ? { commitMessage: message } : {}),
      },
      message
        ? '提交失败，请检查文件改动、Git 配置和权限'
        : '未能生成信息或完成提交，请检查 T3 的写作模型设置'
    )
    if (result.commit?.status !== 'created') throw Error('所选文件已没有可提交的改动')
    return result.commit
  }
  async function refs(ctx, signal) {
    const rows = []
    let cursor = 0
    do {
      verify(ctx)
      if (signal.aborted) return []
      const page = await call(
        ctx,
        git.readRefs,
        {
          cwd: ctx.cwd,
          includeMatchingRemoteRefs: true,
          limit: 200,
          cursor,
          refresh: cursor === 0,
        },
        '无法读取分支，请检查仓库和连接'
      )
      rows.push(...page.refs)
      if (page.nextCursor == null || page.nextCursor <= cursor) break
      cursor = page.nextCursor
    } while (true)
    return rows
  }
  function syncFiles(ctx, refresh = false) {
    for (const tab of panel(ctx)?.surfaces ?? []) {
      if (tab.kind !== 'file') continue
      const { file, edits } = fileState(ctx, tab.relativePath)
      if (edits && reg.get(edits)?.data) {
        if (!refresh) throw Error('文件正在保存，请稍后重试')
      } else if (refresh) reg.refresh(file)
    }
  }
  // 检出修改工作目录，T3 的会话记录需要单独更新。只修改发起操作的会话。
  async function remember(ctx, current, branch) {
    const data = { branch, worktreePath: ctx.worktreePath }
    if (current.draftId) {
      const store = drafts.getState()
      const draft = store.getDraftSession(current.draftId)
      if (
        !draft ||
        draft.promotedTo ||
        draft.projectId !== current.projectId ||
        draft.environmentId !== ctx.environmentId ||
        draft.worktreePath !== ctx.worktreePath
      )
        return
      store.setDraftThreadContext(current.draftId, data)
    } else {
      await call(
        ctx,
        thread?.updateMetadata,
        { threadId: ctx.threadId, ...data },
        'Git 已切换，T3 未能更新会话的分支信息'
      )
    }
  }
  async function perform(ctx, action, name, expected, signal) {
    verify(ctx)
    const { current } = snapshot()
    const { cwd, environmentId } = ctx
    if (status(ctx)?.refName !== expected) throw Error('当前分支已变化，请重新选择')
    if (action === 'worktree') {
      return newThread(
        ctx,
        { environmentId, projectId: current.projectId },
        {
          envMode: 'worktree',
          branch: expected,
          worktreePath: null,
          startFromOrigin: false,
        }
      )
    }
    if (['switch', 'create', 'pull'].includes(action)) syncFiles(ctx)
    let feedback
    if (action === 'switch' || action === 'create') {
      const create = action === 'create'
      if (!name || name.startsWith('-')) throw Error('分支名不合法')
      if (!current.draftId && !thread?.updateMetadata) throw Error('当前 T3 无法同步会话分支')
      const result = await call(
        ctx,
        create ? git.createRef : git.switchRef,
        { cwd, refName: name, ...(create ? { switchRef: true } : {}) },
        create ? '无法新建分支，请检查名称是否有效或已被使用' : '无法切换，请检查本地改动和工作树占用'
      )
      syncFiles(ctx, true)
      await remember(ctx, current, result.refName)
      feedback = result.refName ? '已切换到 ' + result.refName : '已检出 ' + name.replace(/^refs\/tags\//, '')
    } else if (action === 'pull') {
      const result = await call(ctx, git.pull, { cwd }, '拉取失败，请检查上游分支和本地改动')
      syncFiles(ctx, true)
      feedback = result.status === 'pulled' ? '已拉取远程更新' : '当前分支已是最新'
    } else if (action === 'push') {
      const response = await runAction(ctx, expected, { action: 'push' }, '推送失败，请检查远程分支和权限')
      feedback = response.push.status === 'pushed' ? '已推送 ' + expected : '没有待推送的提交'
    } else if (action === 'fetch') {
      await gitExtra(run, ctx, 'fetch', signal)
      feedback = '已获取远程更新'
    } else throw Error('未知 Git 操作')
    await refreshStatus(ctx, '操作已完成，无法刷新 Git 状态')
    return feedback
  }
  return {
    localStatus,
    changes,
    async init(ctx) {
      verify(ctx)
      await call(ctx, git.init, { cwd: ctx.cwd }, '无法初始化 Git 仓库')
      await refreshStatus(ctx)
    },
    ensureSaved: (ctx) => {
      verify(ctx)
      syncFiles(ctx)
    },
    async removeTree(ctx, path) {
      verify(ctx)
      if (!path || path === ctx.cwd) throw Error('不能移除当前工作树')
      await call(
        ctx,
        git.removeWorktree,
        { cwd: ctx.cwd, path, force: false },
        '移除失败，工作树可能有未保存的修改'
      )
      await refreshStatus(ctx)
    },
    commit,
    lastCommit: (ctx, signal) => gitExtra(run, ctx, 'last', signal),
    refs,
    perform,
    refreshStatus,
    refreshFiles: (ctx) => syncFiles(ctx, true),
    tags: (ctx, signal, detached) => gitExtra(run, ctx, 'tags', signal, detached),
    history: (ctx, signal, offset) => gitExtra(run, ctx, 'history', signal, offset),
  }
}
