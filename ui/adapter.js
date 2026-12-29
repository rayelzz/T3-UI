import { entryCreator } from './create-entry.js'
import { terminalTask } from './terminal-task.js'
import { branchApi } from './branch-api.js'
import { fileActions } from './file-actions.js'
import { flash } from './common.js'

// 所有版本相关的匹配都放在这里。只调用 T3 自己已加载的模块，不创建第二条后端连接。
const find = (values, test, name) => {
  const candidates = values.filter(test)
  if (candidates.length !== 1) throw Error(`当前版本无法确定${name}`)
  return candidates[0]
}
const store = (values, method) =>
  find(
    values,
    (v) =>
      typeof v?.getState === 'function' &&
      v.setState &&
      v.subscribe &&
      typeof v.getState()?.[method] === 'function',
    method
  )
const signature = (v, ...parts) => typeof v === 'function' && parts.every((p) => String(v).includes(p))
const idOf = (t) => `${t.environmentId}:${t.id ?? t.threadId}`
const memberOf = (group, t) =>
  group?.memberProjectRefs.some(
    (ref) => ref.environmentId === t.environmentId && ref.projectId === t.projectId
  )

function projectGroups(ui) {
  const legacy = ui.filter((v) =>
    signature(
      v,
      'physicalProjectKey',
      'memberProjectRefs',
      'groupScratchProjects',
      'preferredEnvironmentId',
      'new Map'
    )
  )
  if (legacy.length === 1) return legacy[0]
  // 6347 起底层分组不再单独导出，沿用 T3 侧栏的分组结果，保留跨环境成员和归档状态。
  const rows = find(
    ui,
    (v) =>
      signature(
        v,
        'memberProjects',
        'memberProjectRefs',
        'groupScratchProjects',
        'resolveEnvironmentLabel',
        'projectKey'
      ),
    '项目分组'
  )
  return (options) =>
    rows({ ...options, primaryEnvironmentId: null, resolveEnvironmentLabel: () => null }).map((row) => ({
      key: row.projectKey,
      label: row.displayName,
      representative: row,
      members: row.memberProjects.map((project) => ({
        physicalProjectKey: project.physicalProjectKey,
        project,
      })),
      memberProjectRefs: row.memberProjectRefs,
      pinned: row.pinned,
      archived: row.archived,
    }))
}

async function connect(modules) {
  const [client, runtime] = await Promise.all([import(modules.client), import(modules.runtime)])
  const ui = Object.values(client),
    rt = Object.values(runtime)
  const reg = find(rt, (v) => v?.getNodes && v.subscribe && v.refresh && v.get, '状态读取入口')
  const connection = find(rt, (v) => v?.statusAtom && v.hasSnapshotAtom && v.stateValueAtom, '环境连接')
  const projects = find(ui, (v) => v?.projectsAtom && v.projectAtom, '项目列表')
  const threads = find(ui, (v) => v?.visibleThreadShellsAtom && v.threadShellAtom, '会话列表')
  const files = find(ui, (v) => v?.listEntries && v.searchEntries && v.readFile, '文件查询')
  const icons =
    modules.icons && modules.icons !== modules.client ? Object.values(await import(modules.icons)) : ui
  const resolveIcon = icons.find((v) => signature(v, 'file-tree-builtin-image', 'directory'))
  const terminal = ui.find(
    (v) => v?.open?.label === 'environment-data:terminal:open' && v.write && v.close && v.observe
  )
  const runners = rt.filter((v) => signature(v, '.run(', '.label') && String(v).length < 320)
  const execute = runners.length === 1 && runners[0]
  const defaultIcon = ui.find((v) => signature(v, 'monogram:', 'color:') && String(v).length < 160)
  const git = find(ui, (v) => v?.status && v.refreshStatus && v.listRefs, 'Git 状态')
  const review = ui.find((v) => v?.diffPreview && v.diffFilePatch)
  const filesystem = ui.find((v) => v?.getMetadata && v.scanFolders)
  const stacked = ui.find((v) => v?.runStackedAction && v?.stateAtom)
  const thread = ui.find(
    (v) => v?.updateMetadata?.label === 'environment-data:commands:thread:update-metadata'
  )
  const groupsFor = projectGroups(ui)
  const palette = find(
    ui,
    (v) => signature(v, 'OpenAddProject', 'OpenNewThreadIn') && String(v).length < 900,
    '项目菜单'
  )
  const tabs = store(ui, 'openFile')
  const changes = store(ui, 'selectGitScope')
  const scope = store(ui, 'setSidebarProjectScopeKeys')
  const drafts = store(rt, 'getDraftSessionByProjectRef')
  const router = window.__TSR_ROUTER__
  const run = terminalTask(reg, terminal, execute, currentContext)
  async function newThread(ctx, project, options) {
    const loaded = modules.newThread && Object.values(await import(modules.newThread))
    const create = loaded?.find((v) =>
      signature(
        v,
        'setLogicalProjectDraftThreadId',
        'getDraftSessionByLogicalProjectKey',
        'carrySourceDraftId'
      )
    )
    if (!create) throw Error('此版本没有可用的工作树会话入口')
    if (!currentContext(ctx)) throw Error('已切换会话，请重新选择工作树')
    return create(router)(project, options)
  }
  const contents = client[modules.content]
  if (!router?.navigate || !router.subscribe || typeof contents !== 'function')
    throw Error('当前版本缺少会话路由或文件检索')
  const prefs =
    (window.desktopBridge
      ? await window.desktopBridge.getClientSettings()
      : JSON.parse(localStorage.getItem('t3code:client-settings:v1') || '{}')) || {}
  const settings = {
    sidebarProjectGroupingMode: prefs.sidebarProjectGroupingMode || 'repository',
    sidebarProjectGroupingOverrides: prefs.sidebarProjectGroupingOverrides || {},
  }

  function threadFor(params) {
    if (params?.draftId) {
      const s = drafts.getState().getDraftSession(params.draftId)
      if (!s || s.promotedTo) return null
      return { ...s, id: s.threadId, draftId: params.draftId }
    }
    if (!params?.environmentId || !params.threadId) return null
    return reg.get(
      threads.threadShellAtom({ environmentId: params.environmentId, threadId: params.threadId })
    )
  }

  function target() {
    return router.state.isLoading ? null : threadFor(router.state.matches.at(-1)?.params)
  }

  function snapshot(current = target()) {
    const list = reg.get(projects.projectsAtom)
    const all = reg.get(threads.visibleThreadShellsAtom)
    const groups = groupsFor({ projects: list, settings, groupScratchProjects: true }).filter(
      (g) => !g.archived
    )
    const active = current && groups.find((g) => memberOf(g, current))
    const project =
      current && list.find((p) => p.environmentId === current.environmentId && p.id === current.projectId)
    // T3 重载时可能恢复已归档项目的上次会话，保留原会话但不把它加回项目选择器。
    if (!active && project?.archivedAt) current = null
    const pending = current?.envMode === 'worktree' && !current.worktreePath
    const online = current && reg.get(connection.statusAtom(current.environmentId)) === 'live'
    const cwd = active && project && online && !pending ? current.worktreePath || project.workspaceRoot : null
    const ref = current && { environmentId: current.environmentId, threadId: current.id }
    const context = cwd && {
      ...ref,
      cwd,
      worktreePath: current.worktreePath || null,
      key: JSON.stringify([ref.environmentId, ref.threadId, cwd]),
      folder: JSON.stringify([ref.environmentId, cwd]),
    }
    return { groups, active, project, current, context, all, online, navigating: router.state.isLoading }
  }

  function currentContext(ctx) {
    return ctx && ctx.key === snapshot().context?.key
  }
  // T3 先确认命令，再推送项目快照。等快照到达后再离开已归档的项目。
  function waitForProjects(matches) {
    return new Promise((resolve, reject) => {
      const stop = reg.subscribe(projects.projectsAtom, check)
      const timer = setTimeout(() => {
        stop()
        reject(Error('T3 尚未同步项目状态，请稍后核对'))
      }, 10000)
      function check() {
        if (!matches(reg.get(projects.projectsAtom))) return
        clearTimeout(timer)
        stop()
        resolve()
      }
      check()
    })
  }
  async function updateProject(group, action, text) {
    if (!execute || files.update?.label !== 'environment-data:commands:project:update')
      throw Error('当前版本的 T3 未提供项目更新入口')
    const current = snapshot().groups.find((g) => g.key === group.key)
    const targets = group.members.map(({ project }) => project)
    const same = (a, b) => a.id === b.id && a.environmentId === b.environmentId
    if (
      !current ||
      current.archived ||
      !targets.length ||
      targets.length !== current.members.length ||
      !targets.every((p) =>
        current.members.some(({ project }) => same(p, project) && p.workspaceRoot === project.workspaceRoot)
      )
    )
      throw Error('项目已经变化，请重新打开菜单')
    if (targets.some((p) => reg.get(connection.statusAtom(p.environmentId)) !== 'live'))
      throw Error('项目所在的环境未连接，请连接后重试')
    // 移除时用 T3 的项目归档保留会话，删除项目则会同时删除会话。
    const archive = action === 'remove-project'
    const color = current.representative.projectIcon?.color ?? defaultIcon?.(current.label)?.color ?? 'blue'
    const icon = text ? { kind: 'monogram', text, color } : null
    const patch = archive ? { archived: true } : { projectIcon: icon, faviconPath: null }
    for (const { environmentId, id } of targets) {
      const result = await execute(
        reg,
        files.update,
        { environmentId, input: { projectId: id, ...patch } },
        { reportFailure: false, reportDefect: false }
      )
      if (result._tag !== 'Success')
        throw Error(
          targets.length > 1
            ? '部分工作副本可能未更新，请在 T3 项目设置中核对'
            : 'T3 未能更新项目，请检查连接和项目权限'
        )
    }
    await waitForProjects((list) =>
      targets.every((p) => {
        const saved = list.find((v) => same(v, p))
        if (archive) return !!saved?.archivedAt
        if (!saved) return false
        return icon
          ? saved.projectIcon?.kind === 'monogram' && saved.projectIcon.text === text
          : !saved.projectIcon
      })
    )
    const selected = target()
    if (archive && selected && memberOf(group, selected)) await router.navigate({ to: '/', replace: true })
  }
  function watch(update, prepare) {
    let machine, off
    function begin() {
      // 仅预读 T3 已确定要前往的会话的根目录，不根据鼠标悬停访问项目。
      const next = threadFor(router.stores?.pendingMatches?.get?.()?.at(-1)?.params)
      const ctx = next && snapshot(next).context
      if (ctx) {
        prepare(ctx.folder, (signal) =>
          query(
            files.listEntries({
              environmentId: ctx.environmentId,
              input: { cwd: ctx.cwd, directoryPath: '' },
            }),
            signal
          )
        )
      }
      update()
    }
    function follow() {
      const next = target()?.environmentId
      if (next !== machine) {
        off?.()
        machine = next
        off = next ? reg.subscribe(connection.statusAtom(next), update) : null
      }
      update()
    }
    const release = [
      tabs.subscribe(resetClosedDiffs),
      router.subscribe('onResolved', follow),
      router.subscribe('onBeforeNavigate', begin),
      reg.subscribe(projects.projectsAtom, follow),
      reg.subscribe(threads.visibleThreadShellsAtom, follow),
      drafts.subscribe((a, b) => {
        if (a.draftThreadsByThreadKey !== b.draftThreadsByThreadKey) follow()
      }),
      () => off?.(),
    ]
    follow()
    return () => release.forEach((stop) => stop())
  }

  // 文件查询是有限请求，Git 状态则持续推送，不能等到它不再刷新。
  function read(ctx, op, input, signal) {
    if (!currentContext(ctx) || signal.aborted)
      return Promise.reject(new DOMException('已切换', 'AbortError'))
    return query(op({ environmentId: ctx.environmentId, input: { cwd: ctx.cwd, ...input } }), signal)
  }
  function query(atom, signal) {
    return new Promise((resolve, reject) => {
      const stop = reg.subscribe(atom, check)
      const timer = setTimeout(() => finish(Error('读取超时，请重试')), 15000)
      const cancel = () => finish(new DOMException('已取消', 'AbortError'))
      function finish(error, data) {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        stop()
        if (error) reject(error)
        else resolve(data)
      }
      function check() {
        const result = reg.get(atom)
        if (result.waiting || result._tag === 'Initial') return
        if (result._tag === 'Success') finish(null, result.value)
        else finish(Error('当前目录不可读或连接已断开'))
      }
      signal.addEventListener('abort', cancel, { once: true })
      if (!reg.get(atom).waiting) reg.refresh(atom)
      check()
    })
  }
  function status(ctx, cb) {
    const atom = git.status({
      environmentId: ctx.environmentId,
      input: { cwd: ctx.cwd, omitWorkingTreeFiles: false },
    })
    const deliver = (data) => {
      if (data._tag !== 'Initial') cb(data._tag === 'Success' ? data.value : null)
    }
    const stop = reg.subscribe(atom, deliver)
    deliver(reg.get(atom))
    return stop
  }
  function fileState({ environmentId, cwd }, relativePath, savedOnly = false) {
    const input = { cwd, relativePath }
    if (relativePath === 't3.json') input.allowMissing = true
    const file = files.readFile({ environmentId, input })
    const edits = savedOnly ? null : files.optimisticFile?.({ environmentId, cwd, relativePath })
    return { file, edits }
  }
  // 复用 T3 文件预览的原文。大纲跟随草稿，忽略规则只跟随已保存的内容。
  function observeFile(ctx, relativePath, onChange, { savedOnly = false } = {}) {
    const { file, edits } = fileState(ctx, relativePath, savedOnly)
    function publish() {
      const draft = edits && reg.get(edits)?.data
      const result = reg.get(file)
      if (draft) onChange(draft)
      else if (result._tag === 'Success') onChange(result.value)
      else if (result._tag === 'Failure') onChange(null)
    }
    const stop = reg.subscribe(file, publish)
    const stopEdits = edits && reg.subscribe(edits, publish)
    publish()
    return () => {
      stop()
      stopEdits?.()
    }
  }
  function scopeTo(g) {
    const ui = scope.getState()
    if (ui.sidebarProjectScopeKeys.length !== 1 || ui.sidebarProjectScopeKeys[0] !== g.key)
      ui.setSidebarProjectScopeKeys([g.key])
  }
  async function navigate(t) {
    if (t.draftId) return router.navigate({ to: '/draft/$draftId', params: { draftId: t.draftId } })
    return router.navigate({
      to: '/$environmentId/$threadId',
      params: { environmentId: t.environmentId, threadId: t.id },
    })
  }
  function panel(ctx) {
    return tabs.getState().byThreadKey[idOf(ctx)]
  }
  // 沿用 T3 的会话级差异选择。Symbol 不会被序列化进原生偏好，下次启动仍用原来的视图。
  const singleDiff = Symbol.for('t3-ui.single-diff')
  const focused = new Map()
  let revealId = 0
  function resetClosedDiffs(next, previous) {
    if (next.byThreadKey === previous.byThreadKey) return
    for (const [key, ctx] of focused) {
      const panel = next.byThreadKey[key]
      if (panel === previous.byThreadKey[key] || panel?.surfaces.some((s) => s.kind === 'diff')) continue
      focused.delete(key)
      const state = changes.getState()
      if (state.byThreadKey[key]?.[singleDiff]) state.selectGitScope(ctx, 'unstaged')
    }
  }
  function openDiff(ctx, file, repo) {
    if (!currentContext(ctx)) return
    const key = idOf(ctx)
    const state = changes.getState()
    if (state.gitRepositoryPathByThreadKey?.[key]) state.selectGitRepository(ctx, null)
    if (!file || state.byThreadKey[key]?.kind !== 'unstaged') state.selectGitScope(ctx, 'unstaged')
    if (!file) focused.delete(key)
    else {
      if (!modules.singleDiff) {
        flash('此版本暂不支持单文件对比，已保留 T3 原生差异视图')
      } else {
        const target = {
          id: ++revealId,
          root: ctx.cwd,
          cwd: repo?.cwd ?? ctx.cwd,
          repositoryPath: repo?.relative,
          file: {
            sourceKind: 'working-tree',
            path: file.path,
            previousPath: file.previousPath ?? null,
            ...(file.changeType ? { changeType: file.changeType } : {}),
          },
        }
        focused.set(key, ctx)
        changes.setState(({ byThreadKey }) => ({
          byThreadKey: { ...byThreadKey, [key]: { kind: 'unstaged', [singleDiff]: target } },
        }))
      }
    }
    tabs.getState().open(ctx, 'diff')
  }
  const actions = fileActions({
    wincBundle: terminal && modules.wincBundle,
    rt,
    ui,
    signature,
    reg,
    execute,
    query,
    currentContext,
    run,
    tabs,
    panel,
    fileState,
  })
  async function command(ctx, op, input, signal) {
    if (!op || !execute || signal.aborted || !currentContext(ctx)) throw Error('当前环境无法执行此操作')
    const result = await execute(
      reg,
      op,
      { environmentId: ctx.environmentId, input },
      { reportFailure: false, reportDefect: false }
    )
    if (result._tag !== 'Success') throw Error('T3 操作失败，请检查连接和权限')
    return result.value
  }
  async function textFile(ctx, path, signal, fresh = false) {
    if (signal.aborted || !currentContext(ctx)) throw Error('会话已切换')
    const { file, edits } = fileState(ctx, path)
    const draft = () => edits && reg.get(edits)?.data
    if (!fresh && draft()) return draft()
    if (fresh) reg.refresh(file)
    const data = await query(file, signal)
    if (fresh && draft()) throw Error('文件有未保存的编辑，已停止替换')
    return data
  }
  return {
    snapshot,
    connected: (id) => reg.get(connection.statusAtom(id)) === 'live',
    watch,
    status,
    observeFile,
    navigate,
    scopeTo,
    openDiff,
    currentContext,
    memberOf,
    idOf,
    scope: () => scope.getState(),
    draft: (ref) => drafts.getState().getDraftSessionByProjectRef(ref),
    draftById: (id) => drafts.getState().getDraftSession(id),
    fileIcon(path) {
      const icon = resolveIcon?.(path, 'file')
      if (!icon || !document.getElementById(icon.name)) return null
      return { name: icon.name, colors: modules.fileColors?.[icon.token] }
    },
    add: () => palette({ open: 'add-project' }),
    updateProject,
    create: entryCreator(run),
    fileActions: actions,
    textFile,
    compose(ctx, prompt) {
      if (!currentContext(ctx)) return
      const state = drafts.getState()
      const target = { environmentId: ctx.environmentId, threadId: ctx.threadId }
      if (state.getComposerDraft(target)?.prompt?.trim()) throw Error('输入框已有草稿，请先处理，未覆盖')
      state.setPrompt(target, prompt)
      if (state.getComposerDraft(target)?.prompt !== prompt) throw Error('当前 T3 不支持写入草稿')
    },
    run,
    openFiles: (ctx) =>
      (panel(ctx)?.surfaces || [])
        .filter((t) => t.kind === 'file' && !t.attachment)
        .map((t) => t.relativePath),
    async writeText(ctx, path, original, contents, signal) {
      const data = await textFile(ctx, path, signal, true)
      if (data.truncated || data.readOnly || data.contents !== original)
        throw Error('文件已变化或不可写：' + path)
      await command(ctx, files.writeFile, { cwd: ctx.cwd, relativePath: path, contents }, signal)
      reg.refresh(fileState(ctx, path).file)
    },
    async openTerminal(ctx, dir, signal, script) {
      const { threadId, worktreePath } = ctx,
        terminalId = 'sidebar-' + crypto.randomUUID()
      const cwd = dir ? ctx.cwd.replace(/\/$/, '') + '/' + dir : ctx.cwd
      const session = await command(
        ctx,
        terminal.open,
        { cwd, worktreePath, threadId, terminalId, cols: 100, rows: 26 },
        signal
      )
      if (
        session.terminalId !== terminalId ||
        session.threadId !== threadId ||
        signal.aborted ||
        !currentContext(ctx)
      )
        throw Error('终端或会话已变化')
      tabs.getState().openTerminal(ctx, terminalId)
      if (script) {
        if (!session.pid || !session.supportsConditionalWrites) throw Error('终端不支持安全写入，请手动运行')
        await command(
          ctx,
          terminal.write,
          { threadId, terminalId, expectedPid: session.pid, data: script + '\r' },
          signal
        )
      }
    },
    compareBranch(ctx, name) {
      if (!currentContext(ctx)) return
      changes.getState().selectGitRepository?.(ctx, null)
      changes.getState().selectBranchBaseRef(ctx, name)
      tabs.getState().open(ctx, 'diff')
    },
    async newWorktree(ctx, branch, worktreePath = null) {
      const current = snapshot().current
      return newThread(
        ctx,
        { environmentId: ctx.environmentId, projectId: current.projectId },
        { envMode: 'worktree', branch, worktreePath, startFromOrigin: false }
      )
    },
    branches: branchApi({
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
    }),
    openCommit(ctx, sha) {
      if (!currentContext(ctx)) return
      changes.getState().selectCommit(ctx, sha, null)
      tabs.getState().open(ctx, 'diff')
    },
    list: (ctx, dir, signal) => read(ctx, files.listEntries, { directoryPath: dir }, signal),
    folderEntries: (ctx, cwd, directoryPath, signal) =>
      read(ctx, files.listEntries, { cwd, directoryPath }, signal),
    folderText: (ctx, cwd, relativePath, signal) => read(ctx, files.readFile, { cwd, relativePath }, signal),
    connections: () => router.navigate({ to: '/settings/connections' }),
    async trackedFolders(ctx, project, signal) {
      if (!currentContext(ctx) || signal.aborted) throw new DOMException('已切换', 'AbortError')
      if (!filesystem?.listFolders) return project.trackedFolders || []
      const data = await query(
        filesystem.listFolders({ environmentId: ctx.environmentId, input: { projectId: project.id } }),
        signal
      )
      return data.folders
    },
    async scanFolders(ctx, workspaceRoot, signal) {
      if (!currentContext(ctx) || signal.aborted) throw new DOMException('已切换', 'AbortError')
      if (!filesystem?.scanFolders) throw Error('当前版本不支持发现目录')
      return query(
        filesystem.scanFolders({ environmentId: ctx.environmentId, input: { workspaceRoot } }),
        signal
      )
    },
    async trackFolder(ctx, projectId, path, remove, signal) {
      if (!remove) {
        if (!path.startsWith('/') || path.includes('\0') || path.split('/').includes('..'))
          throw Error('请填写绝对目录路径')
        const data = await query(
          filesystem.getMetadata({ environmentId: ctx.environmentId, input: { paths: [path] } }),
          signal
        )
        if (data.entries[0]?.kind !== 'directory') throw Error('目录不可用')
      }
      if (snapshot().project?.id !== projectId) throw Error('项目已切换')
      const patch = remove
        ? { untrackFolders: [path] }
        : { trackFolders: [{ name: path.split('/').pop(), path }] }
      await command(ctx, files.update, { projectId, ...patch }, signal)
      await waitForProjects((list) =>
        list.some(
          (p) =>
            p.environmentId === ctx.environmentId &&
            p.id === projectId &&
            !!p.trackedFolders?.some((f) => f.path === path) !== remove
        )
      )
    },
    ignored: (ctx, cwd, signal) => read(ctx, files.listIgnoredFiles, { cwd }, signal),
    paths: (ctx, query, signal, cwd = ctx.cwd) =>
      read(ctx, files.searchEntries, { cwd, query, limit: 100 }, signal),
    search: (ctx, query, signal, options = {}) =>
      read(
        ctx,
        contents,
        { query, limit: 500, caseSensitive: false, wholeWord: false, useRegex: false, ...options },
        signal
      ),
    open: (ctx, path, line, mode) => {
      if (currentContext(ctx)) tabs.getState().openFile(ctx, path, line, mode)
    },
    selected: (ctx) => {
      const p = panel(ctx)
      return p?.surfaces.find((s) => s.id === p.activeSurfaceId && s.kind === 'file')?.relativePath
    },
    fileOpen: (ctx) => !!ctx && panel(ctx)?.isOpen,
    onPanels: (fn) => tabs.subscribe(fn),
  }
}
export { connect }
