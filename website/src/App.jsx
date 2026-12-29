import { playPage } from './choreography'
import React, { useEffect, useState, useRef, useLayoutEffect } from 'react'
import { DemoCards } from './Features'
import { Showcase } from './Demo'
import { Head, Frame, Icon, useEntry } from './Motion'

const repo = 'https://github.com/rayelzz/T3-UI'
const version = '0.11.10'
const zip = repo + '/releases/download/v' + version + '/T3-UI-v' + version + '.zip'
const video = repo + '/releases/download/v0.11.4/T3-UI-Dock-3440x1440.mp4'
const places = ['side', 'top', 'bottom', 'composer']
const config = [
  ['侧边', '常驻在左侧，项目状态一直可见。', 'Side', 'Keep every project in sight.'],
  ['顶部', '从窗口上沿展开，切换后收起。', 'Top', 'Expand from the top edge of the window.'],
  ['底部', '从底部唤起，滑过图块逐个放大。', 'Bottom', 'Glide over the tiles to magnify them.'],
  ['输入框', '贴着主会话的输入框，伸手就能切换。', 'Composer', 'Switch just above the main chat input.'],
]
function switchPref(key, value) {
  try {
    localStorage.setItem('t3ui-site-' + key, value)
  } catch {}
}
function getPref(key) {
  try {
    return localStorage.getItem('t3ui-site-' + key)
  } catch {}
}
function ThemeSection({ t, en }) {
  const [ref, seen] = useEntry(true)
  const [choice, choose] = useState(0)
  const [pinned, pin] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(m.matches)
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [])
  const live = seen && !pinned && !reduced
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => choose((i) => (i + 1) % 4), 3600)
    return () => clearInterval(id)
  }, [live])
  return (
    <section className="themes cross" id="dock">
      <div className="wrap">
        <Head
          tag={t('项目 Dock', 'Project Dock')}
          title={t('四个位置，顺手就好', 'Four places for your Dock')}
          desc={t(
            '喜欢一直看着项目，就把 Dock 留在侧边。想给代码多留点空间，可以放在窗口顶部、底部，或主会话输入框上方。点选位置，看看哪种布局适合你。',
            'Keep projects in sight at the side, or tuck the Dock along the top, the bottom or just above the main chat input. Select a position to try it out.'
          )}
        />
        <div ref={ref} className={'theme-show' + (live ? ' cycling' : '')}>
          <div className="theme-list">
            {config.map((v, i) => (
              <button
                key={i}
                className="theme-item"
                aria-pressed={choice === i}
                onClick={() => {
                  pin(true)
                  choose(i)
                }}
              >
                <span className="theme-name">{v[en ? 2 : 0]}</span>
                <span className="theme-note">{v[en ? 3 : 1]}</span>
                <span className="theme-dots" aria-hidden="true">
                  {['#e49bcf', '#93a7cf', '#f4ac76', '#fa828d', '#7795eb', '#e5c163', '#7dbdaf'].map(
                    (c, k, a) => (
                      <i key={c} style={{ background: a[(k + i) % 7] }} />
                    )
                  )}
                </span>
                <i className="progress" />
              </button>
            ))}
          </div>
          <div className="sample" onPointerDown={() => pin(true)} onFocus={() => pin(true)}>
            <Showcase small place={places[choice]} />
          </div>
        </div>
      </div>
    </section>
  )
}

export function App() {
  const [en, toggle] = useState(() => getPref('lang') === 'en')
  const t = (zh, eng) => (en ? eng : zh)
  const [night, paint] = useState(document.documentElement.dataset.theme === 'night')
  const [replay, restart] = useState(0)
  const controls = useRef(null)
  useLayoutEffect(() => playPage(controls, replay), [replay, en])
  const header = useRef(null)
  const guide = repo + (en ? '/blob/main/README.en.md#install' : '#快速安装')
  const title = t('边聊需求，边看代码', 'Chat and code, side by side.')
  const lang = t('English', '简体中文')
  const opposite = night ? t('切换到日间', 'Light mode') : t('切换到夜间', 'Dark mode')
  const links = [
    ['circle-play', t('下载 30 秒高清演示', 'Download the 30-second demo'), video],
    ['circle-help', t('问题反馈', 'Report an issue'), repo + '/issues'],
    ['github', 'GitHub', repo],
  ]
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = night ? 'night' : 'day'
    root.lang = en ? 'en' : 'zh-CN'
    document.title = 'T3 UI · ' + title
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#000000' : '#f7f6f1')
    switchPref('lang', en ? 'en' : 'zh')
  }, [night, en])
  useEffect(() => {
    let last = scrollY,
      base = last
    const scroll = () => {
      const y = Math.max(0, scrollY),
        bar = header.current
      bar.classList.toggle('pinned', y > 10)
      if (y < 62 || y < last - 1 || y < base - 6) {
        bar.classList.remove('hidden')
        base = y
      }
      if (y > 85 && y > base + 18) {
        bar.classList.add('hidden')
        base = y
      }
      last = y
    }
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', scroll)
    }
  }, [])
  const locale = () => toggle((v) => !v)
  const actions = (bottom) => (
    <div className="actions">
      <a className="button ink" href={zip}>
        {t('下载 T3 UI', 'Download T3 UI')}
      </a>
      <a className="button line" href={bottom ? guide : '#download'}>
        {t(bottom ? '安装指南' : '如何安装', bottom ? 'Full guide' : 'How to install')}
      </a>
    </div>
  )
  return (
    <>
      <div className="hatch" aria-hidden="true" />
      <header ref={header} className="site-head">
        <div className="wrap">
          <a className="brand" href="#home">
            T3 UI
          </a>
          <div className="icons">
            <nav>
              <a href="#download">{t('下载', 'Download')}</a>
              <a href={guide}>{t('操作手册', 'Manual')}</a>
              <a href="#features">{t('功能', 'Features')}</a>
            </nav>
            <button className="icon" type="button" title={lang} aria-label={lang} onClick={locale}>
              <Icon name="languages" size={19} />
            </button>
            {links.map(([icon, label, url]) => (
              <a
                key={icon}
                className="social icon"
                href={url}
                aria-label={label}
                title={label}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name={icon} size={18} />
              </a>
            ))}
            <button
              className="light icon"
              title={opposite}
              aria-label={opposite}
              onClick={() => {
                paint(!night)
                switchPref('theme', night ? 'day' : 'night')
              }}
            >
              <Icon name={night ? 'sun' : 'moon'} size={17} />
            </button>
          </div>
        </div>
      </header>
      <main>
        <section id="home" className="hero">
          <div className="wrap">
            <div className="hero-copy">
              <div className="version-line">
                <a className="kicker" href={repo + '/releases/tag/v' + version}>
                  T3 UI {version}
                </a>
                <button
                  className="replay"
                  aria-label={t('重播多光标演示', 'Replay cursor demo')}
                  title={t('重播多光标演示', 'Replay cursor demo')}
                  onClick={() => {
                    window.scrollTo({ top: 0, behavior: 'instant' })
                    restart((n) => n + 1)
                  }}
                >
                  <Icon name="refresh-cw" size={13} />
                  {t('重播', 'Replay')}
                </button>
              </div>
              <h1>{title}</h1>
              <p className="lede">
                {t(
                  <>
                    T3 UI 是为 T3 Code 打造的自定义前端。用玻璃 Dock <wbr />
                    <span>切换项目</span>，在左侧找会话、看文件、提交改动。
                    <wbr />
                    <span>打开文件</span>，代码和对话各占一半，原来的主题和会话都在。
                  </>,
                  'T3 UI is a custom frontend for T3 Code. Switch projects from a glass Dock, find a thread and review changes from the sidebar. Open a file beside your chat, with your theme and conversations intact.'
                )}
              </p>
              {actions(false)}
            </div>
            <div className="hero-window">
              <Showcase key={replay} controls={controls} />
              <div className="splash" hidden aria-hidden="true">
                T3
              </div>
            </div>
          </div>
        </section>
        <DemoCards t={t} />
        <ThemeSection t={t} en={en} />
        <section className="download cross" id="download">
          <div className="wrap">
            <Frame className="dl-panel">
              <p className="kicker">
                {t('下载', 'Download')} · T3 UI {version} · macOS
              </p>
              <h2>{t('开始使用 T3 UI', 'Get started with T3 UI')}</h2>
              <ol>
                {[
                  [
                    t('下载并解压', 'Download and unzip'),
                    t(
                      '在 Mac 上安装支持自定义前端的 T3 Code，解压 T3 UI 到常用目录。',
                      'Install T3 Code for macOS with custom frontend support. Unzip T3 UI to a permanent location.'
                    ),
                  ],
                  [
                    t('同步前端', 'Sync the frontend'),
                    t(
                      '双击「同步前端.command」，从已安装的 T3 生成本地前端。',
                      'Double-click 同步前端.command to generate a local frontend from your installed T3 app.'
                    ),
                  ],
                  [
                    t('在 T3 中启用', 'Enable in T3'),
                    t(
                      '在「查看 → 使用自定义前端」中，选中刚生成的 frontend 文件夹。',
                      'In View → Use Custom Frontend, choose the generated frontend folder.'
                    ),
                  ],
                ].map(([a, b], i) => (
                  <li key={i}>
                    <h3>{a}</h3>
                    <p>{b}</p>
                  </li>
                ))}
              </ol>
              {actions(true)}
            </Frame>
          </div>
        </section>
      </main>
      <footer className="cross">
        <div className="wrap">
          <div className="lead">
            <a className="brand" href="#home">
              T3 UI
            </a>
            <p>{t('为 T3 Code 打造的开源自定义侧栏。', 'An open-source sidebar for T3 Code.')}</p>
          </div>
          <div className="columns">
            <a href={zip}>{t('下载', 'Download')}</a>
            <a href={guide}>{t('操作手册', 'Manual')}</a>
            <button onClick={locale}>{lang}</button>
            <a href={repo + '/releases'}>{t('更新日志', 'Releases')}</a>
            <a href={repo}>
              <Icon name="github" size={17} /> GitHub
            </a>
          </div>
          <div className="sign">
            <span>
              © 2026 rayelzz · <a href={repo + '/blob/main/LICENSE'}>MIT</a>
            </span>
            <span>T3 UI {version}</span>
          </div>
        </div>
      </footer>
    </>
  )
}
