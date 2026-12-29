import { action as item, ask, group, popup, leaf, parent, output, valid } from './actions.js'
import { gitOperations } from './git-operations.js'
import { flash } from './common.js'

const copy = async (text) => {
  await navigator.clipboard.writeText(text)
  flash('已复制')
}
const pathsOf = (files) => [
  ...new Set(files.flatMap((f) => (f.previousPath ? [f.previousPath, f.relative] : [f.relative]))),
]
function ignoreItems(g, path, folder) {
  const parts = [['file', folder ? '此目录' : '此文件']]
  if (!folder && /^.+\.[^.]+$/.test(leaf(path))) parts.push(['ext', '此扩展名的全部文件'])
  if (!folder && parent(path)) parts.push(['folder', '所在目录'])
  return [false, true].map((local) => {
    const title = '加入 ' + (local ? '.git/info/exclude' : '.gitignore')
    return group(
      title,
      parts.map(([kind, label]) =>
        item(label, () => g.change(title + ' · ' + label, 'ignore', { paths: [path], kind, local }))
      )
    )
  })
}
function fileOps(g, paths) {
  return [
    item('暂存', () => g.change('暂存', 'stage', { paths })),
    item('取消暂存', () => g.change('取消暂存', 'unstage', { paths })),
    item('储藏…', async () => {
      const message = await ask('储藏选中改动', paths.join('\n'), {
        field: '说明',
        value: 'T3 UI · ' + g.branch,
        signal: g.signal,
      })
      if (message) return g.change('储藏选中改动', 'stash', { paths, message })
    }),
    item(
      '回滚并保留储藏…',
      () => g.change('回滚到 HEAD 并保留储藏', 'stash', { paths, message: 'T3 UI · 回滚备份' }, true),
      paths.length,
      true
    ),
  ]
}
function trees(g, info, api) {
  return info.trees.filter(Boolean).map((data) => {
    const path = data.match(/^worktree (.+)$/m)?.[1]
    const branch = data.match(/^branch refs\/heads\/(.+)$/m)?.[1]
    if (!path) return null
    return group(branch || path, [
      item(
        '在工作树中打开会话',
        () => api.newWorktree(g.ctx, branch, path),
        branch && path !== g.ctx.cwd && !data.includes('\nprunable')
      ),
      item('复制工作树路径', () => copy(path)),
      branch &&
        branch !== g.branch &&
        item('合并到当前分支…', () => g.change('合并到 ' + g.branch, 'merge', { name: branch })),
      path !== g.ctx.cwd &&
        !data.includes('\nlocked') &&
        info.trees.indexOf(data) > 0 &&
        item(
          '移除工作树…',
          async () => {
            if (
              (await ask('移除工作树？', path + '\n将通过 T3 删除这份工作副本，不强制删除。', {
                danger: true,
                ok: '移除',
                signal: g.signal,
              })) &&
              g.active()
            )
              await api.branches.removeTree(g.ctx, path)
          },
          true,
          true
        ),
    ])
  })
}

export function gitTools(api, current, refresh, reveal) {
  const bind = gitOperations(api, current, refresh)
  function fileItems(ctx, path, folder, signal, rights) {
    const { meta } = current()
    if (!meta?.isRepo) return []
    const g = bind(),
      paths = [path]
    if (!path) return ['-', item('Git 日志', async () => output('最近提交', await g.call('recent'), signal))]
    const changed = meta.workingTree?.files?.some((f) => f.path === path)

    return [
      '-',
      group('Git', [
        !folder &&
          item('与分支比较…', async () => {
            const refs = await api.branches.refs(ctx, signal)
            const name = await ask('与分支比较', path + '\n' + refs.map((r) => r.name).join(' · '), {
              field: '分支名',
              signal,
            })
            if (name && g.active())
              await output(path + ' · ' + name, await g.call('compare', { paths, name }), signal)
          }),
        !folder && item('显示文件历史', async () => output(path, await g.call('history', { paths }), signal)),
        ...(!folder && changed ? fileOps(g, paths) : []),
        ...ignoreItems(g, path, folder),
      ]),
    ]
  }

  async function rowItems(node, batch, choose) {
    const g = bind(),
      { ctx, signal } = g
    const file = node.file
    const repo = node.repo
    const paths = repo ? [] : pathsOf(batch)
    const p = repo ? [repo.relative, file?.path].filter(Boolean).join('/') : file?.relative || node.title
    const folder = !file
    const target = folder
      ? repo?.relative || (node.key?.includes('/') ? node.key.slice(node.key.indexOf('/') + 1) : '')
      : p
    if (target && !valid(target)) throw Error('无效文件路径')
    const a = await api.fileActions(ctx, target, folder, signal)
    if (!g.active()) return []
    const multi = batch.length > 1
    const labels = multi ? batch.map((f) => f.relative) : [target]
    return [
      file?.staged &&
        !multi &&
        item('显示已暂存差异', async () =>
          output('已暂存 · ' + p, await g.call('staged', { paths }), signal)
        ),
      file && !repo && !multi && item('显示差异', () => api.openDiff(ctx, file.path, signal)),
      file &&
        item(
          multi ? '打开所选文件' : '打开文件',
          () => {
            for (const f of batch)
              if (f.code !== 'D') api.open(ctx, repo ? p : f.relative, undefined, multi ? 'kept' : undefined)
          },
          batch.some((f) => f.code !== 'D')
        ),
      !repo &&
        paths.length &&
        group('提交范围', [
          item('勾选', () => choose(batch, true)),
          item('取消勾选', () => choose(batch, false)),
        ]),
      ...(!repo && paths.length ? fileOps(g, paths) : []),
      ...(!multi && file?.code === '?' && !repo ? ignoreItems(g, p, false) : []),
      '-',
      file && !multi && item('在文件树中显示', () => reveal(p), file.code !== 'D'),
      !multi && item(a.revealLabel, a.reveal),
      !multi &&
        item(
          '在终端中打开',
          () => api.openTerminal(ctx, folder ? target : parent(target), signal),
          a.terminalAccess
        ),
      '-',
      item('复制路径', () => copy(multi ? labels.map((p) => ctx.cwd + '/' + p).join('\n') : a.absolute)),
      target && item('复制相对路径', () => copy(labels.join('\n'))),
      target && item('复制文件名', () => copy(labels.map(leaf).join('\n'))),
    ]
  }
  async function refMenu(anchor, r) {
    const g = bind(),
      { ctx, signal } = g
    const tag = r.type === 'tags',
      remote = r.type === 'remote',
      name = r.name,
      ref = tag ? 'refs/tags/' + name : name
    const field = async (title) => {
      const to = await ask(title, name, { field: '分支名', signal })
      if (to) return g.change(title, title === '重命名分支' ? 'rename' : 'newFrom', { name: ref, to })
    }
    async function site(open) {
      const root = await g.call('site')
      const link =
        root +
        (root.includes('gitlab') ? '/-/tree/' : '/tree/') +
        (remote ? name.slice(name.indexOf('/') + 1) : name).split('/').map(encodeURIComponent).join('/')
      if (!g.active()) return
      if (open) {
        if (window.desktopBridge?.openExternal) await window.desktopBridge.openExternal(link)
        else window.open(link, '_blank', 'noopener')
      } else await copy(link)
    }
    const remoteOp = async (op) => {
      const { remotes } = await g.call('info')
      if (!remotes.length) throw Error('未配置远程仓库')
      const remote = await ask('选择远程仓库', remotes.join(' · '), {
        field: '远程仓库',
        value: remotes[0],
        signal,
      })
      if (remote)
        await g.change(op === 'pushTag' ? '推送标签' : '删除远程标签', op, { name, remote }, op !== 'pushTag')
    }
    popup(
      anchor,
      [
        !r.current && item('切换到此' + (tag ? '标签' : '分支'), () => switchRef(r), !r.worktreePath),
        !tag &&
          item(r.worktreePath ? '在工作树中打开会话' : '在新工作树中签出', () =>
            api.newWorktree(ctx, name, r.worktreePath || null)
          ),
        item('基于此引用新建分支…', () => field('新建分支')),
        '-',
        !r.current && item('与当前分支比较', () => api.compareBranch(ctx, ref)),
        item('在浏览器中打开', () => site(true)),
        item('复制网页链接', () => site(false)),
        !r.current &&
          item('合并到当前分支…', () => g.change('合并到 ' + g.branch, 'merge', { name: ref }), g.branch),
        !r.current &&
          !tag &&
          item(
            '将当前分支变基到此分支…',
            () => g.change('将 ' + g.branch + ' 变基到', 'rebase', { name: ref }, true),
            g.branch,
            true
          ),
        tag && item('推送标签…', () => remoteOp('pushTag')),
        '-',
        !remote && !tag && item('重命名分支…', () => field('重命名分支'), !r.current && !r.worktreePath),
        item('复制名称', () => copy(name)),
        tag && item('删除远程标签…', () => remoteOp('deleteTagRemote'), true, true),
        !remote &&
          item(
            tag ? '删除本地标签…' : '删除已合并分支…',
            () =>
              g.change(tag ? '删除本地标签' : '删除已合并分支', tag ? 'deleteTag' : 'delete', { name }, true),
            tag || (!r.current && !r.worktreePath),
            true
          ),
        remote &&
          item(
            '删除远程分支…',
            () =>
              g.change(
                '删除远程分支',
                'deleteRemote',
                { remote: name.split('/')[0], name: name.slice(name.indexOf('/') + 1) },
                true
              ),
            name.includes('/'),
            true
          ),
      ],
      signal,
      '分支操作'
    )
  }
  async function switchRef(r) {
    const g = bind()
    const name = r.type === 'tags' ? 'refs/tags/' + r.name : r.name
    if (current().meta.hasWorkingTreeChanges) {
      const choice = await ask(
        '切换分支前处理改动',
        g.ctx.cwd +
          '\n' +
          g.branch +
          ' → ' +
          name +
          '\n「携带」保留本地改动，冲突时停止。「储藏」会另外确认文件范围。',
        { choices: ['携带', '储藏'], signal: g.signal }
      )
      if (!choice) return
      if (choice === '储藏') {
        const { files } = await api.branches.changes(g.ctx, current().meta, g.signal, false)
        if (
          !files.length ||
          !(await g.change('储藏后切换至 ' + name, 'stash', {
            paths: pathsOf(files),
            message: '切换前 · ' + g.branch,
          }))
        )
          return
      }
    }
    if (g.active()) await api.branches.perform(g.ctx, 'switch', name, current().meta.refName, g.signal)
  }
  async function extra(g) {
    const { ctx, signal } = g
    const info = await g.call('info')
    if (!g.active()) return []
    const remoteForm = async (action, name) => {
      if (!name) name = await ask('添加远程仓库', ctx.cwd, { field: '远程名称', signal })
      if (!name) return
      const url = await ask('远程地址', name, { field: 'HTTPS 或 SSH 地址', signal })
      if (url) await g.change(action === 'add' ? '添加远程' : '修改远程地址', 'remote', { action, name, url })
    }
    const transfer = (remote, push) => async () => {
      const name = await ask(push ? '推送到…' : '拉取自…', remote, {
        field: '目标分支',
        value: g.branch,
        signal,
      })
      if (name) await g.change(push ? '推送到' : '快进拉取自', push ? 'pushTo' : 'pullFrom', { name, remote })
    }
    return [
      ...(info.operation
        ? ['continue', 'skip', 'abort'].map((step, i) =>
            step === 'skip' && info.operation === 'merge'
              ? null
              : item(['继续', '跳过', '中止'][i] + ' ' + info.operation, () =>
                  g.change(['继续', '跳过', '中止'][i], 'progress', { name: info.operation, step }, i > 0)
                )
          )
        : []),
      group(
        '储藏记录',
        info.stash.map((s, index) => {
          const [name, ...rest] = s.split('\t')
          return group(
            rest.join(' ') || name.slice(0, 9),
            ['apply', 'pop', 'drop'].map((op, i) => {
              const title = ['应用', '应用并删除', '删除储藏'][i]
              return item(title, () => g.change(title, op, { index, name }, i === 2), true, i === 2)
            })
          )
        })
      ),
      item('克隆仓库到子目录…', async () => {
        const url = await ask('克隆 Git 仓库', ctx.cwd, { field: 'HTTPS 或 SSH 仓库地址', signal })
        if (!url) return
        if (!/^(https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/|git@[a-z0-9.-]+:)[a-z0-9_./-]+$/i.test(url))
          throw Error('请使用不含凭据的 HTTPS 或 git@ 仓库地址')
        const dir = await ask('新目录名称', ctx.cwd, {
          field: '目录名称',
          value: url
            .split(/[/:]/)
            .pop()
            .replace(/\.git$/, ''),
          signal,
        })
        if (!dir) return
        if (!/^[a-zA-Z0-9_\u4e00-\u9fff][a-zA-Z0-9_ .\u4e00-\u9fff-]*$/.test(dir))
          throw Error('请输入单个目录名')
        const rights = await api.fileActions(ctx, '', true, signal)
        if (!rights.canWrite || !rights.canGit) throw Error('没有写入权限')
        if (
          g.active() &&
          (await ask('在 T3 终端克隆？', url + '\n' + ctx.cwd + '/' + dir, { signal, ok: '克隆' }))
        )
          await api.openTerminal(ctx, '', signal, "git clone -- '" + url + "' './" + dir + "'")
      }),
      group('远程仓库', [
        ...info.remotes.map((name) =>
          group(name, [
            item('拉取自…', transfer(name, false)),
            item('推送到…', transfer(name, true)),
            item('修改地址…', () => remoteForm('set-url', name)),
            item('移除…', () => g.change('移除远程', 'remote', { name, action: 'remove' }, true), true, true),
          ])
        ),
        item('添加远程仓库…', () => remoteForm('add')),
      ]),
      group('工作树', [
        item('新建工作树', () => api.newWorktree(ctx, g.branch), !!g.branch),
        ...trees(g, info, api),
        item('清理失效工作树', () => g.change('清理失效工作树', 'prune', {}, true)),
      ]),
      item('新建标签…', async () => {
        const name = await ask('新建标签', g.branch, { field: '标签名', signal })
        if (name) await g.change('新建标签', 'tag', { name })
      }),
      item('Git 输出', async () =>
        output('仓库状态与侧栏操作', (await g.call('status')) + '\n\n' + g.logs.join('\n'), signal)
      ),
    ]
  }
  return { bind, fileItems, rowItems, refMenu, switchRef, extra, pathsOf }
}
