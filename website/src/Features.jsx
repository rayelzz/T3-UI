import React, { useState, useEffect } from 'react'
import { Dock, Tile, Files, Changes, Sessions, Outline } from './Demo'
import { Icon, Frame, useEntry, Head } from './Motion'
import sky from './assets/sky.svg'

const stats = [
  [
    '项目 Dock',
    'Dock',
    4,
    '个位置',
    'positions',
    '侧边、顶部、底部，或输入框上方',
    'Side, top, bottom or above the composer',
  ],
  [
    '独立分区',
    'Sidebar',
    3,
    '个区域',
    'sections',
    '会话、文件和大纲，按需折叠',
    'Fold threads, files and outlines separately',
  ],
  [
    'Git 改动',
    'Git changes',
    2,
    '种视图',
    'views',
    '列表和文件树，共用一份勾选',
    'Keep selections across list and tree views',
  ],
  [
    '项目快捷键',
    'Shortcuts',
    9,
    '个项目',
    'projects',
    '按 ⌘ ⌥ 1–9 直达对应项目',
    'Jump to projects with ⌘ ⌥ 1–9',
  ],
]
const features = [
  [
    '玻璃 Dock',
    'Glass Dock',
    '滑过图块，项目随指针放大。悬停查看工作中和已完成未读的会话，点标题就能跳过去。',
    'Glide over a tile to magnify it. Hover for active threads and unread completions, then jump straight into the conversation.',
  ],
  [
    '会话搜索',
    'Thread search',
    '想不起标题，也能用消息里的关键词找到当时的对话。',
    'Search titles and messages when you only remember a phrase.',
  ],
  [
    '项目图标',
    'Project icons',
    '用一到四个字标记项目。换个简称，项目原名照旧。',
    'Give projects short labels of up to four characters without renaming them.',
  ],
  [
    '并排阅读',
    'Side by side',
    '打开文件，聊天与文件平分剩余空间。切到没打开文件的会话，聊天自动铺满。',
    'Give chat and code equal room. Switch to a thread without an open file and the chat fills the workspace.',
  ],
  [
    '文件树',
    'File tree',
    '展开目录查看文件。被 Git 忽略的项目淡显，修改过的文件带蓝点。',
    'Explore folders. Ignored paths fade into the background, while blue dots flag changes.',
  ],
  [
    '文件大纲',
    'Outline',
    '按标题或符号跳转。每一层都可以单独收起，也可以一键展开全部。',
    'Jump to a heading or symbol. Fold one section or expand the entire outline.',
  ],
  [
    'Git 提交',
    'Git commits',
    '检查差异，按目录或单个文件勾选，填写说明后提交，或提交并推送。未跟踪文件默认不勾选。',
    'Review changes, select files or folders and write a message. Commit locally or commit and push. Untracked files start unchecked.',
  ],
  [
    '分支与工作树',
    'Branches and worktrees',
    '点分支名查看本地与远程分支、标签和历史，也可以新建工作树。',
    'Open the branch picker for local branches, remote branches, tags and history, or start a new worktree.',
  ],
  [
    '原来的主题',
    'Your T3 theme',
    '沿用 T3 的字体和配色。切换深浅主题，侧栏一起变。',
    'The sidebar follows T3’s fonts and colors, including light and dark themes.',
  ],
  [
    '跟随 T3 更新',
    'Stay in sync',
    '按需开启自动同步。T3 更新后，从本机新版应用重新生成前端。',
    'Enable automatic sync to regenerate the frontend when the installed T3 app changes.',
  ],
]
function Count({ n }) {
  const [ref, seen] = useEntry(),
    [x, set] = useState(n)
  useEffect(() => {
    if (!seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const base = performance.now()
    const timer = setInterval(() => {
      const progress = (performance.now() - base) / 850
      set(Math.min(n, Math.floor(n * progress)))
      if (progress >= 1) clearInterval(timer)
    }, 55)
    return () => clearInterval(timer)
  }, [seen, n])
  return <span ref={ref}>{x}</span>
}
function Diagram({ i, t }) {
  if (i === 0)
    return (
      <div className="viz locations">
        <div className="slots">
          {['side', 'top', 'bottom', 'composer'].map((x, k) => (
            <div key={x}>
              <Icon size={26} name={['panel-left', 'panel-top', 'panel-bottom', 'message-square-text'][k]} />
            </div>
          ))}
        </div>
        <div className="axis">
          {['侧边', '顶部', '底部', '输入框'].map((v, j) => (
            <span key={j}>{t(v, ['Side', 'Top', 'Bottom', 'Chat'][j])}</span>
          ))}
        </div>
      </div>
    )
  if (i === 1)
    return (
      <div className="viz split">
        {['会话', '文件', '大纲'].map((v, k) => (
          <div key={v}>
            <Icon name="chevron-down" size={11} />
            <Icon name={['message-square', 'folder', 'align-justify'][k]} />
            {t(v, ['Threads', 'Files', 'Outline'][k])}
            <span className="spacer" />
            <i />
          </div>
        ))}
      </div>
    )
  if (i === 2)
    return (
      <div className="viz views">
        {['list', 'list-tree'].map((name, k) => (
          <div key={name}>
            <Icon name={name} size={16} />
            {['src/sky.ts', 'src/time.ts', 'notes.md'].map((path, j) => (
              <span key={path} style={{ paddingLeft: k && j < 2 ? 12 : 0 }}>
                <input readOnly type="checkbox" tabIndex={-1} checked={j !== 2} />
                {k ? path.split('/').at(-1) : path}
              </span>
            ))}
          </div>
        ))}
      </div>
    )
  return (
    <div className="viz keys">
      <div className="shortcut">
        ⌘ <span>⌥</span> <b>1–9</b>
      </div>
      <div className="keys-row">
        {Array.from({ length: 9 }, (_, k) => (
          <kbd key={k} style={{ '--k': k }}>
            {k + 1}
          </kbd>
        ))}
      </div>
    </div>
  )
}

function Example({ i }) {
  const [current, select] = useState(0)
  const [search, set] = useState('')
  const [file, open] = useState('README.md')
  let body
  switch (i) {
    case 0:
      body = (
        <div className="magnify">
          <Dock place="bottom" project={current} setProject={select} limit={8} />
        </div>
      )
      break
    case 1:
      body = (
        <>
          <input
            aria-label="搜索示例会话"
            value={search}
            onChange={(e) => set(e.target.value)}
            className="find"
            placeholder="搜索会话"
          />
          <Sessions active={current} select={select} query={search} />
        </>
      )
      break
    case 2:
      body = (
        <div className="tiles">
          {['LU', '星图', 'API', 'WEB'].map((label, k) => (
            <div key={k}>
              <span className="tile" style={{ '--paint': ['#ee99cc', '#85c6e8', '#83bfaf', '#e7ad65'][k] }}>
                {label}
              </span>
              <span>{['Luna', 'Atlas', 'Gateway', 'Landing'][k]}</span>
            </div>
          ))}
        </div>
      )
      break
    case 3:
      body = (
        <div className="split-demo">
          <div>
            <b>星等筛选已接入星图</b>
            <p>保留视星等 ≤ 4.0 的星星。</p>
            <img src={sky} alt="星图" />
          </div>
          <div>
            <b className="blue">TS　catalog.ts</b>
            <pre>
              <em>export function</em> visible(stars) {'{'}
              {'\n'} <em>return</em> stars.filter(star =&gt;{'\n'} star.magnitude &lt;= <b>4.0</b>
              {'\n'} ){'\n'}
              {'}'}
            </pre>
          </div>
        </div>
      )
      break
    case 4:
      body = <Files active={file} select={open} />
      break
    case 5:
      body = <Outline active={current} select={select} />
      break
    case 6:
      body = (
        <>
          <div className="git-top">
            <Tile i={0} tiny />
            Luna <Icon name="git-branch" /> main
          </div>
          <Changes select={open} />
          <div className="file-note">
            <Icon name="file-text" />
            {file}
          </div>
        </>
      )
      break
    case 7:
      body = (
        <div className="refs">
          {['main', 'feature/sky', 'docs/catalog'].map((v, k) => (
            <button key={k} className={'row ' + (current === k ? 'chosen' : '')} onClick={() => select(k)}>
              <Icon name={current === k ? 'check' : 'git-branch'} />
              {v}
              <small>{current === k ? '当前' : ['主分支', '观测视图', '星表手册'][k]}</small>
            </button>
          ))}
        </div>
      )
      break
    case 8:
      body = (
        <div className="light-dark">
          {['day', 'night'].map((theme) => (
            <div key={theme} data-theme={theme}>
              <div className="example">
                <div className="git-top">
                  <Tile i={0} tiny />
                  Luna
                </div>
                <Sessions active={current} select={select} />
              </div>
            </div>
          ))}
        </div>
      )
      break
    default:
      body = (
        <div className="update">
          <div>
            <Icon name="refresh-cw" size={18} />
            <strong>自动同步.command</strong>
          </div>
          <p>
            <Icon name="check" size={14} />
            读取本机 T3 Code 资源
          </p>
          <p>
            <Icon name="check" size={14} />
            生成 frontend/
          </p>
          <p>
            <Icon name="check" size={14} />
            自定义前端已更新
          </p>
        </div>
      )
  }
  return (
    <div className={'example ex' + i}>
      <div className="sample-ui">{body}</div>
    </div>
  )
}
export function DemoCards({ t }) {
  return (
    <>
      <section className="numbers cross">
        <div className="wrap">
          <Head
            tag={t('布局', 'Layout')}
            title={t('一栏，看清手头的事', 'A sidebar at a glance')}
            desc={t(
              '用熟悉的快捷键，在项目和会话间来回切换。',
              'Move between projects and threads with familiar shortcuts.'
            )}
          />
          <div className="figures">
            {stats.map(([zh, en, n, unit, units, desc, body], i) => (
              <Frame key={zh} className="figure" index={i}>
                <div className="caption kicker">
                  0{i + 1} · {t(zh, en)}
                </div>
                <div className="value">
                  <Count n={n} />
                  <small>{t(unit, units)}</small>
                </div>
                <p>{t(desc, body)}</p>
                <Diagram t={t} i={i} />
              </Frame>
            ))}
          </div>
        </div>
      </section>
      <section className="features cross" id="features">
        <div className="wrap">
          <Head
            tag={t('功能', 'Features')}
            title={t('从一句话，到一次提交', 'From a chat to a commit')}
            desc={t(
              '一边读 AI 的回复，一边核对它改了哪些文件。项目、会话、文件和 Git 改动都在左边，想看哪一处，点开就行。',
              'Read an answer alongside the files your agent changed. Your projects, conversations, files and Git changes are one click away.'
            )}
          />
          <div className="bento">
            {features.map(([zh, en, s, body], i) => (
              <Frame as="article" key={zh} index={i} className={'work box' + i}>
                <Example i={i} />
                <div className="work-copy">
                  <h3>{t(zh, en)}</h3>
                  <p>{t(s, body)}</p>
                </div>
              </Frame>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
