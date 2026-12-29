import { entryMutation } from './entry-mutation.js'
import { openWinc } from './winc.js'

// 复用 T3 当前环境的编辑器、权限、下载地址和提及格式。各项独立判断，缺失时不影响文件树。
export function fileActions({
  wincBundle,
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
}) {
  const configs = rt.find((v) => v?.configValueAtom)
  const connections = rt.find((v) => v?.sessionStateValueAtom && v.preparedConnectionValueAtom)
  const environments = rt.find((v) => v?.presentationAtom && v.presentationsAtom)
  const host = rt.find((v) => v?.label?.[0] === 'web-host-environment-id')
  const allowed = rt.find((v) =>
    signature(v, '.permissions.includes(', '.scopes?.includes(', '.authenticated')
  )
  const resolve = ui.find((v) => signature(v, 'hostEnvironmentId', 'remote-links', 'PrimaryConnectionTarget'))
  const remoteUrl = rt.find((v) => signature(v, 'gateway/ssh/', 'absolutePath', 'launchIde'))
  const shell = rt.find((v) => v?.openInEditor?.label === 'environment-data:shell:open-in-editor')
  const editors = rt.find(
    (v) => Array.isArray(v) && v[0]?.launchStyle && v.some((e) => e.id === 'file-manager')
  )
  const assets = rt.find((v) => v?.createUrl && v.createUrls)
  const download = ui.find((v) => signature(v, '.download=', 'URL.createObjectURL', 'URL.revokeObjectURL'))
  const mention = rt.find((v) => signature(v, '](', './$'))
  const copy = rt.find((v) => signature(v, 'ClipboardItem', 'writeText', 'text/plain'))
  const mutation = entryMutation({ run, tabs, panel, fileState, reg, currentContext })

  async function forEntry(ctx, path, folder, signal) {
    const { environmentId, cwd } = ctx
    const check = () => {
      if (signal.aborted || !currentContext(ctx)) throw Error('会话已切换，请重新打开菜单')
    }
    check()
    const config = configs && reg.get(configs.configValueAtom(environmentId))
    const session = connections && reg.get(connections.sessionStateValueAtom(environmentId))
    const can = (permission) => !!session && allowed?.(session, permission)
    const entry = environments && reg.get(environments.presentationAtom(environmentId))?.entry
    const target =
      entry &&
      resolve?.({
        target: entry.target,
        routes: [entry, ...(entry.alternateRoutes || [])],
        remoteOpenTargets: config?.remoteOpenTargets,
        isDesktopRenderer: !!window.desktopBridge,
        hostEnvironmentId: host && reg.get(host),
      })
    const local = target?.mode === 'local-exec' && can('orchestration:operate') && shell && execute
    const remote = target?.mode === 'remote-links' && remoteUrl
    const sep = /^[A-Za-z]:[\\/]|^\\\\/.test(cwd) ? '\\' : '/'
    const absolute = cwd + (cwd.endsWith(sep) ? '' : sep) + path.replaceAll('/', sep)
    const ids = local
      ? config?.availableEditors || []
      : remote
        ? (await window.desktopBridge?.probeRemoteEditors?.().catch(() => null)) || ['vscode']
        : []
    check()

    async function open(editor, reveal = false) {
      check()
      if (!ids.includes(editor)) throw Error('当前环境没有可用的打开方式')
      if (remote) {
        const url = remoteUrl({ editor, ...target.host, absolutePath: absolute, isFile: !folder })
        if (!url) throw Error('当前编辑器不支持远程文件')
        if (!window.desktopBridge) return window.location.assign(url)
        if (!(await window.desktopBridge.openExternal(url))) throw Error('无法在远程编辑器中打开')
        return
      }
      const input = { cwd: absolute, editor, position: {}, ...(reveal ? { reveal: true } : {}) }
      const result = await execute(
        reg,
        shell.openInEditor,
        { environmentId, input },
        { reportFailure: false }
      )
      if (result._tag !== 'Success')
        throw Error(reveal ? '无法在文件管理器中显示' : '无法打开，请检查文件或应用是否可用')
    }
    async function save() {
      check()
      const resource = { _tag: 'draft-workspace-file', cwd, path, disposition: 'attachment' }
      const data = await query(assets.createUrl({ environmentId, input: { resource } }), signal)
      check()
      const base = reg.get(connections.preparedConnectionValueAtom(environmentId))?.value?.httpBaseUrl
      if (!base) throw Error('连接已断开，请重新连接后下载')
      try {
        await download(new URL(data.relativeUrl, base).href, path.split('/').pop())
      } catch {
        throw Error('无法下载文件，请检查连接和文件权限')
      }
    }
    function addToChat() {
      check()
      const form = document.querySelector('[data-chat-column] form[data-chat-composer-form]')
      if (!form) throw Error('请先打开当前项目的会话')
      // 与原生文件树拖入聊天走同一处理，保留草稿以及带空格的文件名。
      const dataTransfer = new DataTransfer()
      dataTransfer.setData('application/x-t3code-composer-mention', mention(path))
      const event = new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true })
      if (form.dispatchEvent(event)) throw Error('输入框尚未就绪，请稍后重试')
    }
    async function copyText(value) {
      check()
      try {
        await copy(value)
      } catch {
        throw Error('复制失败，请检查剪贴板权限')
      }
    }
    const manager = local && ids.includes('file-manager')
    const platform = config?.environment?.platform?.os
    const terminalAccess = can('terminal:read') && can('terminal:operate')
    const preferWinc =
      local &&
      platform === 'darwin' &&
      (entry.target?._tag === 'PrimaryConnectionTarget' || (host && reg.get(host) === environmentId)) &&
      (ids.includes('winc') || (wincBundle && terminalAccess))
    const choices = ids
      .filter((id) => id !== 'file-manager' && !(preferWinc && id === 'winc'))
      .map((id) => ({
        name: editors?.find((e) => e.id === id)?.label || id,
        open: () => open(id),
      }))
    let defaultOpen = manager && (() => open('file-manager'))
    if (preferWinc) {
      defaultOpen = ids.includes('winc')
        ? () => open('winc')
        : () => openWinc(run, ctx, wincBundle, path, signal)
      choices.unshift({ name: 'Winc（默认）', open: defaultOpen })
    }
    const write = can('filesystem:write') && terminalAccess && ['darwin', 'linux'].includes(platform)
    return {
      absolute,
      copyText,
      terminalAccess,
      hostLocal:
        !!local &&
        (entry.target?._tag === 'PrimaryConnectionTarget' || (host && reg.get(host) === environmentId)),
      canWrite: can('filesystem:write'),
      canGit: can('source-control:write'),
      imageUrl:
        assets &&
        can('filesystem:read') &&
        (async () => {
          const resource = { _tag: 'draft-workspace-file', cwd, path, disposition: 'attachment' }
          const data = await query(assets.createUrl({ environmentId, input: { resource } }), signal)
          check()
          return new URL(
            data.relativeUrl,
            reg.get(connections.preparedConnectionValueAtom(environmentId))?.value?.httpBaseUrl
          ).href
        }),
      newWindow:
        preferWinc &&
        terminalAccess &&
        wincBundle &&
        (() => openWinc(run, ctx, wincBundle, path, signal, true)),
      open: defaultOpen,
      openDefault: manager && (() => open('file-manager')),
      reveal: manager && config.shellRevealInFileManager && (() => open('file-manager', true)),
      revealLabel:
        config?.shellRevealInFileManagerKind === 'finder' || platform === 'darwin'
          ? '在 Finder 中显示'
          : '在文件管理器中显示',
      editors: choices,
      download: !folder && assets && download && can('filesystem:read') && save,
      copyPath: copy && (() => copyText(absolute)),
      copyMention: copy && mention && (() => copyText(mention(path))),
      addToChat: mention && addToChat,
      mutate:
        write && ((action, name, identity) => mutation(ctx, path, folder, action, name, signal, identity)),
    }
  }
  return forEntry
}
