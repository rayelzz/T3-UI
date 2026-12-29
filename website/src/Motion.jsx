import React, { useEffect, useState, useRef } from 'react'
import icons from './icons.json'

export function Icon({ name, size = 14 }) {
  const solid = ['github', 'mouse-pointer-2'].includes(name)
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={solid ? 'currentColor' : 'none'}
      stroke={solid ? 'none' : 'currentColor'}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.65"
      dangerouslySetInnerHTML={{ __html: icons[name] }}
    />
  )
}

export function useEntry(repeat = false) {
  const ref = useRef(null)
  const [visible, set] = useState(false)
  useEffect(() => {
    const target = ref.current
    if (!target || !window.IntersectionObserver) {
      set(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          set(true)
          if (!repeat) observer.disconnect()
        } else if (repeat) set(false)
      },
      { rootMargin: '0px 0px -4% 0px', threshold: 0.04 }
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [repeat])
  return [ref, visible]
}
export function Frame({ children, as: Tag = 'div', className = '' }) {
  return <Tag className={className}>{children}</Tag>
}

export function Head({ tag, title, desc }) {
  return (
    <div className="head">
      <p className="kicker">{tag}</p>
      <h2>{title}</h2>
      <p className="aside">{desc}</p>
    </div>
  )
}
