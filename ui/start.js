// 只替换外部副本的入口，所有 T3 模块仍由原版启动流程加载。
const build = /*BUILD*/ null
const desktop = window.desktopBridge

function recovery(reason) {
  const wrap = document.createElement('main')
  wrap.id = 'boot-error'
  wrap.setAttribute('role', 'alert')
  wrap.innerHTML = `<h1></h1><p>请双击 T3 UI 项目根目录里的「同步前端.command」。也可以从「查看」菜单恢复内置前端。</p>`
  wrap.querySelector('h1').textContent = reason
  if (desktop?.restoreBundledFrontend) {
    const actions = document.createElement('div')
    actions.id = 'boot-error-actions'
    const button = document.createElement('button')
    button.textContent = '恢复内置前端'
    button.onclick = () => desktop.restoreBundledFrontend()
    actions.append(button)
    wrap.append(actions)
  }
  const shell = document.getElementById('boot-shell') || document.body
  shell.replaceChildren(wrap)
}

function waitForSync(version) {
  // 保留 T3 的启动图标、主题和数据库迁移提示。等待期间不加载旧版客户端。
  const status = document.createElement('section')
  status.id = 'rc-sync'
  status.setAttribute('role', 'status')
  status.innerHTML = `<style>
    #rc-sync{position:fixed;inset:calc(50% + 54px) 0 auto;margin:auto;text-align:center;width:min(240px,85vw);font:500 14px/1.5 system-ui}
    #boot-shell-progress:not([hidden])~#rc-sync{display:none}
    #rc-sync span{display:block;margin-top:6px;opacity:.65;font-size:12px;font-weight:400}
    #rc-sync div{height:3px;overflow:hidden;border-radius:4px;background:color-mix(in srgb,currentColor 12%,transparent);margin:14px 18px}
    #rc-sync div:after{content:"";display:block;background:var(--boot-accent,currentColor);width:40%;height:100%;border-radius:inherit;animation:rc-sync 1.3s ease-in-out infinite alternate}
    @keyframes rc-sync{to{transform:translateX(150%)}}
    @media(prefers-reduced-motion:reduce){#rc-sync div:after{animation:none;margin:auto}}
  </style>正在同步新版界面<span>完成后会自动打开</span><div aria-hidden="true"></div>`
  const card = document.getElementById('boot-shell-card') || document.body
  card.append(status)

  // 正常由 T3 监听入口并重载。只有仍停在等待页时才读取本地同步结果。
  const timeout = setTimeout(() => recovery('等待新版界面超时'), 35000)
  async function check() {
    if (!status.isConnected) return
    try {
      const response = await fetch('/sidebar/update.json', { cache: 'no-store' })
      const result = await response.json()
      if (!status.isConnected) return
      if (result.failedVersion === version && result.at >= performance.timeOrigin - 5000) {
        clearTimeout(timeout)
        return recovery('新版界面同步未完成')
      }
      if (result.version === version && sessionStorage.getItem('rcode.sync.retry') !== version) {
        sessionStorage.setItem('rcode.sync.retry', version)
        return location.reload()
      }
    } catch {}
    setTimeout(check, 2000)
  }
  setTimeout(check, 2000)
}

async function boot() {
  if (desktop) {
    let version
    for (let i = 0; i < 3 && !version; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, 300))
      try {
        version = (await desktop.getUpdateState()).currentVersion
      } catch {}
    }
    if (!version) return recovery('暂时无法核对 T3 版本')
    if (version !== build.version) return waitForSync(version)
  }
  try {
    await import(build.entry)
  } catch {
    return recovery('未能加载这份 T3 前端。')
  }
  try {
    const { mount } = await import('./sidebar.js')
    await mount(build.modules, desktop ? /*LOCAL_USER*/ null : null)
  } catch (error) {
    console.warn('T3 UI 侧栏未启用，保留 T3 界面。', error)
  }
}
boot()
