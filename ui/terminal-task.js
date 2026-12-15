// 每次操作使用独立终端。参数只走环境变量，结果用本次操作的随机标识区分。
function resultOf(reg, atom, token, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish('等待操作超时，请核对当前工作目录'), timeout)
    const stop = reg.subscribe(atom, read)
    function finish(message, value) {
      clearTimeout(timer)
      stop()
      if (message) reject(Error(message))
      else resolve(value)
    }
    function read() {
      const result = reg.get(atom)
      if (result._tag === 'Failure') return finish('无法读取操作结果，请检查连接')
      if (result._tag !== 'Success') return
      const { output, status } = result.value
      const text = output.chunks.map((part) => part.data).join('')
      const code = text.match(new RegExp(token + ':([A-Za-z0-9+/=]+):'))?.[1]
      if (code) return finish(null, code)
      if (status === 'exited' || status === 'error') finish('无法执行操作，请检查当前机器上的 Python 3')
    }
    read()
  })
}

export function terminalTask(reg, terminal, execute, isCurrent) {
  return async (ctx, script, args, signal, timeout = 12000) => {
    if (!terminal || !execute) throw Error('当前 T3 未提供独立终端')
    const { environmentId, threadId, cwd, worktreePath } = ctx
    const token = crypto.randomUUID()
    const id = { threadId, terminalId: 'rcode-task-' + token }
    const call = async (action, args) => {
      const request = { environmentId, input: { ...id, ...args } }
      const response = await execute(reg, action, request, { reportFailure: false, reportDefect: false })
      if (response._tag !== 'Success') throw Error('无法运行操作，请检查连接和终端权限')
      return response.value
    }
    if (signal.aborted || !isCurrent(ctx)) throw Error('当前会话已切换')
    const session = await call(terminal.open, {
      cwd,
      worktreePath,
      cols: 160,
      rows: 24,
      env: {
        // 长脚本直接传给 Python，避免交互终端逐行接收时丢字或截断。
        RCODE_SCRIPT: script,
        RCODE_TASK: JSON.stringify([cwd, args, token]),
        HISTFILE: '/dev/null',
        ZDOTDIR: '/dev/null',
      },
    })
    if (session.terminalId !== id.terminalId || session.threadId !== threadId) throw Error('无法确认操作目标')
    try {
      if (signal.aborted || !isCurrent(ctx)) throw Error('当前会话已切换')
      if (!session.pid || !session.supportsConditionalWrites) throw Error('当前环境无法启动独立终端')
      await call(terminal.write, {
        data: ' exec /usr/bin/python3 -IS -c "$RCODE_SCRIPT"\r',
        expectedPid: session.pid,
      })
      return await resultOf(reg, terminal.observe({ environmentId, input: id }), token, timeout)
    } finally {
      await call(terminal.close, { deleteHistory: true }).catch(() => console.warn('无法关闭独立操作终端'))
    }
  }
}
