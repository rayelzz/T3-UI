import type { CSSProperties } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { GlassCard, GlassLens, type GlassOptics } from '@/components/liquid-glass'
import styles from './compiled.css'

// 只在图标内使用组件所需的样式，避免改变 T3 的主题和工具栏。
const sheet = new CSSStyleSheet()
sheet.replaceSync('@scope (rcode-project-glass) {' + styles + '}')
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]

// 和确认稿的工作台场景共用参数。顶部反射会压暗浅色背景，保留边缘折射即可。
const lens: GlassOptics = {
  bendMode: 'bezel',
  bendDepth: 0.42,
  refraction: 2.72,
  zoom: 1.12,
  dispersion: 1.05,
  rimShine: 0.48,
  clearBlur: 0,
  clearBlurEdge: 0.08,
  light: 1.3,
  reflection: 0,
  caustic: 0.14,
  mirror: 0.74,
  inner: 0.29,
  bevel: 0.68,
  fresnel: 0.94,
  rim: 0.52,
  rimWidth: 0.63,
  shadow: 0,
  saturation: 1.06,
  cursorLight: true,
  borderColor: '#f9fdff',
  borderAlpha: 0.15,
  borderWidth: 0.5,
  outlineAlpha: 0,
  dark: { tintColor: '#f4f9ff', tint: 0.016, borderAlpha: 0.02, outlineAlpha: 0 },
}

// 玻璃本身不染色。字母沿用项目色，缓慢移动的银白底纹在边缘发生折射。
function Glyph({ label, color, i, tiny }: { label: string; color: string; i: number; tiny: boolean }) {
  return (
    <div className="project-art" aria-hidden="true">
      <div className="diffuse" style={{ '--angle': (i * 48 + 107) + 'deg', '--shift': (14 + (i % 7) * 11) + '%' } as CSSProperties} />
      <div className="light-back">
        <div
          data-glass-marquee=""
          className="current"
          style={{ '--glass-marquee-duration': '17s', animationDelay: -i * 2.15 - 1.9 + 's' } as CSSProperties}
        >
          {[0, 1].map((k) => (
            <div key={k} className="pool" />
          ))}
        </div>
      </div>
      <GlassCard
        blur={0}
        tint={0.012}
        optics={lens}
        className="project-lens size-full grid place-items-center rounded-[30%]"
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

// 将镜片挂在真实图块的父层。项目列表、快捷键和排序继续由侧栏维护。
export function mountLens(bar: HTMLElement) {
  const root = createRoot(document.createDocumentFragment())
  let last: string | undefined
  return {
    update(value: string, disabled: boolean) {
      const key = String(disabled) + ':' + value
      if (last === key) return
      last = key
      root.render(createPortal(<GlassLens value={value} disabled={disabled} />, bar))
    },
    destroy() {
      root.unmount()
    },
  }
}
