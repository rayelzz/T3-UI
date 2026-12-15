import type { CSSProperties } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { GlassCard, type GlassOptics } from '@/components/liquid-glass'
import styles from './compiled.css'

// 只在图标内使用组件所需的样式，避免改变 T3 的主题和工具栏。
const sheet = new CSSStyleSheet()
sheet.replaceSync('@scope (rcode-project-glass) {' + styles + '}')
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]

const lens: GlassOptics = {
  bendMode: 'bezel',
  bendDepth: 0.36,
  refraction: 3.1,
  zoom: 1.07,
  dispersion: 0.42,
  rimShine: 0.11,
  clearBlur: 0.08,
  clearBlurEdge: 0.35,
  light: 1.45,
  reflection: 1.88,
  caustic: 0.32,
  mirror: 0.66,
  inner: 0,
  bevel: 0.43,
  fresnel: 1.35,
  rim: 0.65,
  rimWidth: 0.52,
  shadow: 0,
  saturation: 1,
  cursorLight: true,
  // 留一点边缘反光，不叠加黑色外沿或白色描边。
  borderColor: '#a5b9d6',
  borderAlpha: 0.15,
  borderWidth: 0.6,
  outlineAlpha: 0,
  dark: { tintColor: '#f8fbff', borderAlpha: 0 },
}

// 玻璃本身不染色。字母沿用项目色，缓慢移动的银白底纹在边缘发生折射。
function Glyph({ label, color, i, tiny }: { label: string; color: string; i: number; tiny: boolean }) {
  return (
    <div className="project-art" aria-hidden="true">
      <div className="light-back">
        <div
          data-glass-marquee=""
          className="current"
          style={{ '--glass-marquee-duration': '12s', animationDelay: -i * 1.6 - 0.8 + 's' } as CSSProperties}
        >
          {[0, 1].map((k) => (
            <div key={k} className="pool" />
          ))}
        </div>
      </div>
      <GlassCard
        blur={0}
        tint={0.036}
        optics={lens}
        className="project-lens size-full grid place-items-center rounded-[28%]"
      >
        <b className={'letters' + (tiny ? ' tiny' : '')} style={{ '--rc-ink': color } as CSSProperties}>
          {label}
        </b>
      </GlassCard>
    </div>
  )
}

// 现有侧栏负责点击、拖动和尺寸。图块移除时释放 React 和玻璃的绘制资源。
class ProjectGlass extends HTMLElement {
  private root?: Root

  connectedCallback() {
    this.root = createRoot(this)
    this.root.render(
      <Glyph
        label={this.dataset.label!}
        color={this.dataset.color!}
        i={Number(this.dataset.phase)}
        tiny={this.hasAttribute('data-tiny')}
      />
    )
  }

  disconnectedCallback() {
    this.root?.unmount()
    this.root = undefined
  }
}

customElements.define('rcode-project-glass', ProjectGlass)
