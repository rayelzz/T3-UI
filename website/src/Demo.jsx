import React, { useState, useLayoutEffect, useRef, useImperativeHandle } from 'react'
import { Icon } from './Motion'
import sky from './assets/sky.svg'
import './demo.css'

const names = ['Luna', 'Atlas', 'Mint', 'Pixel', 'Orbit', 'Kite', 'Bloom', 'Nova', 'Zen', 'Echo']
const tones = [
  '#ef9ad2',
  '#acbacf',
  '#ffb069',
  '#ff8298',
  '#9bafff',
  '#edc966',
  '#87d1b7',
  '#b7a4fb',
  '#ee8fae',
  '#b4c4da',
]
const threads = [
  '按星等筛选观测目标',
  '标出今晚的日落时间',
  '在星图上叠加坐标网格',
  '优化离线星表加载速度',
  '支持键盘平移画布',
]
const prompts = [
  [
    '帮我给星图加个星等筛选器，默认显示 4 等及更亮的星。',
    '星等筛选已接入星图',
    '拖动滑块就能筛选星星。现在的阈值是 4.0，北斗七星的七颗主星都能看见。',
  ],
  [
    '在观测计划里标出今晚的日落时间。',
    '日落时间已加到观测计划',
    '选择日期和观测地点后，时间轴会标出日落与暮光结束时刻。',
  ],
  [
    '给星图加一个可以开关的坐标网格。',
    '网格已经叠加到星图上',
    '可以在赤道坐标与地平坐标之间切换。缩放时，网格跟随星图移动。',
  ],
  [
    '第一次打开星图时，先加载能看到的星星。',
    '星表改为按需加载',
    '先读当前视野里的星区，再在后台补齐相邻星区。离线时复用本地缓存。',
  ],
  [
    '我想用方向键移动视图，按 R 回到原点。',
    '键盘控制已接入',
    '方向键平移视图，按住 Shift 可以加速。按 R 回到北斗七星。',
  ],
]
const sections = ['Luna', '观测手册', '星等与亮度', '坐标网格', '离线星表', '快捷键', '数据格式']
const descriptions = [
  '按时间和方位查看夜空，收藏可见的星星。',
  '先选观测时刻，再用星等滑块调整星图。',
  '数值越小，星星越亮。默认保留 4 等及更亮的星。',
  '切换赤道坐标与地平坐标，网格会保持当前缩放比例。',
  '下载完成后，即使离线也能查看星图。',
  '按方向键移动视图，按 R 键恢复初始位置。',
  '使用 UTF-8 编码的星表文件。',
]
const projects = {
  data: ['stars.json', 'places.json'],
  docs: ['guide.md', 'keys.md'],
  src: ['catalog.ts', 'sky.ts', 'time.ts'],
  tests: ['sky.test.ts'],
}
const modified = ['src/catalog.ts', 'src/sky.ts', 'tests/sky.test.ts', 'README.md', 'NOTES.md']
const listing = [...Object.keys(projects), 'package.json', 'README.md', 'tsconfig.json']
const snippets = {
  'catalog.ts': [
    'export type Star = {',
    '  name: string',
    '  magnitude: number',
    '  x: number',
    '  y: number',
    '}',
    '',
    'export function filterStars(',
    '  stars: Star[], limit = 4',
    ') {',
    '  return stars.filter(star =>',
    '    star.magnitude <= limit',
    '  )',
    '}',
  ],
  'sky.ts': [
    'import { filterStars } from "./catalog"',
    '',
    'export function drawSky(view, stars) {',
    '  const visible = filterStars(stars, 4)',
    '  for (const star of visible) {',
    '    view.drawStar(star.x, star.y)',
    '  }',
    '}',
  ],
  'time.ts': [
    'export function sunset(day, place) {',
    '  const date = new Date(day)',
    '  return place.solar.sunset(date)',
    '}',
  ],
  'sky.test.ts': [
    'import { filterStars } from "./catalog"',
    '',
    'test("shows bright stars", () => {',
    '  const sky = [{ magnitude: 3.4 }]',
    '  expect(filterStars(sky)).toHaveLength(1)',
    '})',
  ],
}
const title = (f) => f.split('/').at(-1)
function IconButton({ name, label, onClick, active, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={'tool ' + (active ? 'blue' : '')}
      onClick={onClick}
    >
      {children || <Icon name={name} />}
    </button>
  )
}
export function Tile({ i = 0, tiny = false }) {
  return (
    <span className={'tile' + (tiny ? ' tiny' : '')} style={{ '--paint': tones[i] }}>
      {names[i].slice(0, 2).toUpperCase()}
    </span>
  )
}
export function Dock({ project = 0, setProject, place = 'side', limit = 10, preview = -1 }) {
  const [mouse, pick] = useState(-1)
  const hover = mouse >= 0 ? mouse : preview
  return (
    <div className={'tray ' + place} onMouseLeave={() => pick(-1)}>
      {names.slice(0, limit).map((n, i) => (
        <button
          key={n}
          className={'project' + (project === i ? ' current' : '')}
          aria-pressed={project === i}
          aria-label={'切换项目 ' + n}
          onMouseEnter={() => pick(i)}
          onFocus={() => pick(i)}
          onBlur={() => pick(-1)}
          onClick={() => setProject?.(i)}
          style={{
            '--mag': hover === i ? 1.32 : hover >= 0 && Math.abs(hover - i) === 1 ? 1.1 : 1,
            '--paint': tones[i],
            zIndex: hover === i ? 5 : 1,
          }}
        >
          <Tile i={i} />
          {i === 0 ? (
            <i className="busy" />
          ) : i === 2 ? (
            <i className="done">
              <Icon name="check" size={10} />
            </i>
          ) : i === 4 ? (
            <i className="wait">1</i>
          ) : null}
          {hover === i && (
            <span className="tooltip">
              <strong>{n}</strong>
              {i === 0 || i === 2 || i === 4 ? (
                <span>
                  <Icon name={i === 0 ? 'loader-circle' : i === 2 ? 'circle-check' : 'clock'} size={12} />
                  {threads[i]}
                </span>
              ) : null}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
export function Sessions({ active = 0, select, query = '' }) {
  return (
    <div className="threads">
      {threads.map(
        (t, i) =>
          t.includes(query) && (
            <button key={t} className={'row ' + (active === i ? 'chosen' : '')} onClick={() => select?.(i)}>
              <span>{t}</span>
              {!i ? (
                <small className="blue">
                  <Icon name="loader-circle" size={12} />
                  工作中
                </small>
              ) : (
                <small>{['', '12 分钟', '28 分钟', '1 小时', '昨天'][i]}</small>
              )}
            </button>
          )
      )}
      {!threads.some((t) => t.includes(query)) && <p className="quiet">未找到会话</p>}
    </div>
  )
}
function FileIcon({ name }) {
  return name.endsWith('.ts') ? (
    <b className="ts">TS</b>
  ) : name.endsWith('.md') ? (
    <b className="md">M↓</b>
  ) : (
    <b className="json">
      <Icon name="braces" size={13} />
    </b>
  )
}
export function Files({ active = 'README.md', select, query }) {
  const [dirs, show] = useState(['src'])
  function file(p, indent = false) {
    return (
      <button
        key={p}
        data-path={p}
        className={
          'row ' +
          (active === p ? 'chosen ' : '') +
          (indent ? 'indent ' : '') +
          (modified.includes(p) ? 'blue' : '')
        }
        onClick={() => select?.(p)}
      >
        <FileIcon name={p} />
        {title(p)}
        {modified.includes(p) && <i className="mark" />}
      </button>
    )
  }
  if (query !== undefined) {
    const results = [
      ...listing.filter((x) => !projects[x]),
      ...Object.entries(projects).flatMap(([d, fs]) => fs.map((f) => d + '/' + f)),
    ].filter((p) => p.toLowerCase().includes(query.toLowerCase()))
    return results.length ? results.map((p) => file(p)) : <p className="quiet">没有匹配的文件</p>
  }
  return listing.map((d) =>
    projects[d] ? (
      <React.Fragment key={d}>
        <button
          className={'row directory ' + (d === 'src' ? 'blue' : '')}
          onClick={() => show(dirs.includes(d) ? dirs.filter((x) => x !== d) : [...dirs, d])}
          aria-expanded={dirs.includes(d)}
        >
          <Icon name={dirs.includes(d) ? 'chevron-down' : 'chevron-right'} size={12} />
          <Icon name="folder" />
          {d}
          {['tests', 'src'].includes(d) && <i className="mark" />}
        </button>
        {dirs.includes(d) && projects[d].map((f) => file(d + '/' + f, true))}
      </React.Fragment>
    ) : (
      file(d)
    )
  )
}
export function Outline({ name = 'Luna', active = 0, select }) {
  const [fold, set] = useState([])
  const levels = [1, 2, 3, 3, 2, 2, 2]
  return sections.map((s, i) =>
    (i && fold.includes(0)) || (levels[i] === 3 && fold.includes(1)) ? null : (
      <div
        key={i}
        className={'outline-row ' + (active === i ? 'chosen' : '')}
        style={{ '--level': levels[i] - 1 }}
      >
        {i < 2 ? (
          <button
            aria-label={'折叠或展开 ' + s}
            aria-expanded={!fold.includes(i)}
            onClick={() => set(fold.includes(i) ? fold.filter((x) => x !== i) : [...fold, i])}
          >
            <Icon name={fold.includes(i) ? 'chevron-right' : 'chevron-down'} size={11} />
          </button>
        ) : (
          <span />
        )}
        <button className="row" onClick={() => select?.(i)}>
          <Icon name="align-justify" size={12} />
          {'#'.repeat(levels[i])} {i ? s : name}
          <small>{i * 4 + 1}</small>
        </button>
      </div>
    )
  )
}
export function Changes({ select }) {
  const [checked, set] = useState(modified.slice(0, 3)),
    [tree, setTree] = useState(false),
    [msg, write] = useState(''),
    [done, commit] = useState(false)
  return (
    <div className="changebox">
      <div className="label">
        Git
        <span className="spacer" />
        <IconButton label="列表" name="list" active={!tree} onClick={() => setTree(false)} />
        <IconButton label="文件树" name="list-tree" active={tree} onClick={() => setTree(true)} />
      </div>
      {done ? (
        <button className="row green" onClick={() => commit(false)}>
          <Icon name="circle-check" />
          已模拟提交 · 点此重置
        </button>
      ) : (
        <>
          {modified.map((p, i) => (
            <React.Fragment key={p}>
              {tree && [0, 2].includes(i) && (
                <div className="row">
                  <Icon name="folder" />
                  {p.split('/')[0]}
                </div>
              )}
              <div className="row change" style={{ paddingLeft: tree && i < 3 ? 20 : 5 }}>
                <input
                  type="checkbox"
                  checked={checked.includes(p)}
                  onChange={() => set(checked.includes(p) ? checked.filter((x) => x !== p) : [...checked, p])}
                  aria-label={p}
                />
                <button onClick={() => select?.(p)}>
                  <FileIcon name={p} />
                  {title(p)}
                  {!tree && p.includes('/') && <small>{p.split('/')[0]}</small>}
                </button>
                <small className={i > 1 ? 'green' : 'blue'}>{['M', 'M', 'A', 'M', '?'][i]}</small>
              </div>
            </React.Fragment>
          ))}
          <div className="commit">
            <input value={msg} onChange={(e) => write(e.target.value)} placeholder="输入提交信息（演示）" />
            {['提交 ' + checked.length + ' 个文件', '提交并推送'].map((t) => (
              <button key={t} disabled={!checked.length || !msg.trim()} onClick={() => commit(true)}>
                {t}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
function Book({ name, path, line, close }) {
  const file = title(path)
  const code =
    snippets[file] ||
    (file.endsWith('.json')
      ? ['{', '  "name": "' + name.toLowerCase() + '",', '  "version": "1.0.0",', '  "magnitude": 4', '}']
      : null)
  return (
    <article className="book">
      <div className="topline">
        <span className="tab">
          <FileIcon name={path} />
          {file}
        </span>
        <span className="spacer" />
        <IconButton name="x" onClick={close} label="关闭文件" />
      </div>
      <div className="path">
        {name}
        <Icon name="chevron-right" size={11} />
        {path}
      </div>
      {code ? (
        <pre>
          {code.map((t, i) => (
            <div key={i} className={line === i ? 'chosen' : ''}>
              <span>{i + 1}</span>
              {t}
            </div>
          ))}
        </pre>
      ) : (
        sections.map((s, i) => (
          <React.Fragment key={i}>
            <div className={'heading h' + i + (line === i ? ' chosen' : '')}>
              {i ? s : file === 'README.md' ? name : file.replace('.md', '')}
            </div>
            <p>{descriptions[i]}</p>
            {i === 2 && (
              <pre>
                const visible = stars.filter({'\n'} star =&gt; star.magnitude &lt;= 4.0{'\n'})
              </pre>
            )}
          </React.Fragment>
        ))
      )}
    </article>
  )
}
function Chat({ i, project, openGit, children }) {
  const [q, h, t] = prompts[i]
  return (
    <div className="chat">
      <div className="topline">
        <Tile i={project} tiny />
        {names[project]}
        <span>/</span>
        <strong>{threads[i]}</strong>
        <span className="spacer" />
        <small>DEMO</small>
        <Icon name="terminal" />
        <Icon name="panel-right" />
      </div>
      <div className="conversation">
        <p className="question">{q}</p>
        <small>
          <Icon name="chevron-right" size={12} />
          已修改 3 个文件，运行了 6 项测试
        </small>
        <h3>{h}</h3>
        <p>{t}</p>
        <img
          src={sky}
          alt="北斗七星观测预览"
          style={{ filter: 'hue-rotate(' + ((project * 24 + i * 8) % 90) * -1 + 'deg)' }}
        />
        <button onClick={openGit} className="changes-chip">
          <Icon name="chevron-right" size={12} />3 个文件 <b className="green">+46</b>
          <b className="red">−12</b>
          <span className="spacer" />
          查看改动
        </button>
        <small>
          <Icon name="copy" />
          <Icon name="git-fork" />
          <Icon name="ellipsis" />
        </small>
      </div>
      <div className="composer">
        {children}
        <p>想聊点什么？</p>
        <div>
          <Icon name="plus" />
          <Icon name="paperclip" />
          <span className="spacer" />
          <Icon name="component" />
          Codex
          <Icon name="chevron-down" />
          <Icon name="mic" />
          <span className="send">
            <Icon name="arrow-up" />
          </span>
        </div>
      </div>
    </div>
  )
}
function Panel({ label, info, tools, children, kind }) {
  const [open, setOpen] = useState(true)
  return (
    <div className={'pane ' + kind + (open ? '' : ' shut')}>
      <div className="label">
        <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
          {label}
        </button>
        {info}
        <span className="spacer" />
        {tools}
      </div>
      {open && <div className="scroll">{children}</div>}
    </div>
  )
}

export function Showcase({ small = false, place = 'side', controls }) {
  const [project, setProject] = useState(0),
    [thread, setThread] = useState(0),
    [file, open] = useState('README.md')
  const [line, setLine] = useState(0),
    [mode, setMode] = useState('files'),
    [filter, find] = useState(''),
    [search, showSearch] = useState(false),
    [kw, query] = useState('')
  const [{ scale, width }, size] = useState({ scale: 0.8, width: small ? 1090 : 1280 })
  const target = useRef(null)
  const height = small ? 600 : 820
  useLayoutEffect(() => {
    const el = target.current
    const resize = () => {
      const scale = small ? el.clientHeight / height : Math.max(0.5, el.clientWidth / 1280)
      size({ scale, width: small ? Math.max(1090, el.clientWidth / scale) : 1280 })
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [small])
  const name = names[project]
  const selectProject = (i) => {
    setProject(i)
    setThread(i % threads.length)
  }
  const current = (
    <>
      <Tile i={project} tiny />
      <b>{name}</b>
      <Icon name="chevron-down" size={11} />
    </>
  )
  const pick = (p) => {
    open(p)
    setLine(0)
  }
  const [preview, hover] = useState(-1)
  const dock = (
    <Dock
      preview={preview}
      place={place}
      project={project}
      setProject={selectProject}
      limit={small ? 8 : 10}
    />
  )
  const doc = file?.endsWith('.md')
  const goGit = () => setMode('git')
  useImperativeHandle(controls, () => ({
    project: selectProject,
    thread: setThread,
    file: pick,
    mode: setMode,
    outline: setLine,
    hover,
  }))
  return (
    <div
      ref={target}
      className={small ? 'theme-preview' : 'app-stage'}
      style={{ '--zoom': scale, '--windowHeight': height * scale + 'px' }}
    >
      <div className="viewport" style={{ width: width * scale, height: height * scale }}>
        <div
          className={small ? 'studio mini' : 'studio'}
          style={{ width, height, transform: 'scale(' + scale + ')' }}
        >
          <aside className="side">
            <div className="topline">
              <span className="lights">
                <i />
                <i />
                <i />
              </span>
              <Icon name="panel-left" />
              <strong>T3 Code</strong>
              <Icon name="arrow-left" />
              <Icon name="arrow-right" />
            </div>
            <div className="side-core">
              {place === 'side' && dock}
              <div className="panes">
                <Panel
                  label="会话"
                  kind="sessions"
                  info={current}
                  tools={
                    <IconButton
                      name="search"
                      label="搜索会话"
                      active={search}
                      onClick={() => showSearch(!search)}
                    />
                  }
                >
                  {search && (
                    <input
                      className="find"
                      autoFocus
                      placeholder="搜索会话"
                      value={kw}
                      onChange={(e) => query(e.target.value)}
                    />
                  )}
                  <Sessions select={setThread} active={thread} query={search ? kw : ''} />
                </Panel>
                <Panel
                  label="文件"
                  kind="browse"
                  info={
                    <>
                      {current}
                      <Icon name="git-branch" size={12} />
                      main
                    </>
                  }
                  tools={<></>}
                >
                  <div className="label tools">
                    {[
                      ['files', '文件树', 'files'],
                      ['search', '查找文件', 'search'],
                      ['git', '查看 Git 改动', 'git-branch'],
                    ].map(([id, text, icon]) => (
                      <IconButton
                        key={id}
                        label={text}
                        name={icon}
                        active={mode === id}
                        onClick={() => setMode(id)}
                      />
                    ))}
                    <span className="space-line" />
                    <IconButton
                      name="crosshair"
                      label="定位当前文件"
                      onClick={() => {
                        setMode('files')
                        target.current.querySelector('.browse .chosen')?.scrollIntoView({ block: 'nearest' })
                      }}
                    />
                  </div>
                  {mode === 'git' ? (
                    <Changes select={pick} />
                  ) : (
                    <>
                      {mode === 'search' && (
                        <input
                          autoFocus
                          className="find"
                          placeholder="查找文件名"
                          value={filter}
                          onChange={(e) => find(e.target.value)}
                        />
                      )}
                      <Files active={file} select={pick} query={mode === 'search' ? filter : undefined} />
                    </>
                  )}
                </Panel>
                {file && (
                  <Panel
                    label="大纲"
                    kind="symbols"
                    info={
                      <>
                        <FileIcon name={file} />
                        {title(file)}
                      </>
                    }
                  >
                    {doc ? (
                      <Outline name={name} active={line} select={setLine} />
                    ) : (
                      <button className="row" onClick={() => setLine(0)}>
                        <Icon name="align-justify" />
                        {title(file)}
                      </button>
                    )}
                  </Panel>
                )}
                <div className="bottom-bar">
                  <Icon name="settings" />
                  <Icon name="git-branch" />
                  <Icon name="history" />
                  <span className="spacer" />
                  <Icon name="sliders-horizontal" />
                </div>
              </div>
            </div>
          </aside>
          <Chat i={thread} project={project} openGit={goGit}>
            {place === 'composer' && dock}
          </Chat>
          {file && !small && <Book name={name} path={file} line={line} close={() => open(null)} />}
          {['top', 'bottom'].includes(place) && dock}
        </div>
      </div>
    </div>
  )
}
