'use client'

import { useRef, useState } from 'react'

const COLORS = ['#c47880', '#a888d0', '#7ab8a0', '#e8b070', '#8a5868', '#80b0d0']
const HABIT_BURST_COLORS = ['#c9957a', '#b07a60', '#e8d0c0', '#c9957a', '#e8d0c0', '#b07a60', '#c9957a', '#e8d0c0']

const KEYFRAME = `@keyframes sp-fly {
  0%   { opacity: 1; transform: translate(-50%,-50%) rotate(45deg) scale(1.2); }
  60%  { opacity: 0.9; }
  100% { opacity: 0; transform: translate(calc(-50% + var(--sp-x)), calc(-50% + var(--sp-y))) rotate(45deg) scale(0); }
}`

export { HABIT_BURST_COLORS }

export function useSparkle() {
  const [key, setKey] = useState(0)
  const timerRef = useRef<ReturnType<typeof setTimeout>>()

  function trigger() {
    if (timerRef.current) clearTimeout(timerRef.current)
    setKey(k => k + 1)
    timerRef.current = setTimeout(() => setKey(0), 950)
  }

  return { sparkleKey: key, trigger }
}

const SIZES  = [5, 3.5, 4.5, 3, 5, 3.5, 4, 3]
const DELAYS = [0, 30, 15, 45, 8, 38, 22, 52]

export function SparkleParticles({ sparkleKey, palette, duration = 780 }: {
  sparkleKey: number
  palette?: string[]
  duration?: number
}) {
  if (!sparkleKey) return null

  const colors = palette ?? COLORS
  const count = 8
  const particles = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 360 + (i % 2 === 0 ? 15 : -10)
    const dist  = 18 + (i % 3) * 9
    const rad   = (angle * Math.PI) / 180
    return {
      x:     Math.round(Math.cos(rad) * dist),
      y:     Math.round(Math.sin(rad) * dist),
      color: colors[i % colors.length],
      size:  SIZES[i],
      delay: DELAYS[i],
    }
  })

  return (
    <>
      <style>{KEYFRAME}</style>
      <div
        key={sparkleKey}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible', zIndex: 20 }}
      >
        {particles.map((p, i) => (
          <div
            key={i}
            style={{
              position: 'absolute', top: '50%', left: '50%',
              width: p.size, height: p.size,
              borderRadius: '1px', background: p.color,
              '--sp-x': `${p.x}px`,
              '--sp-y': `${p.y}px`,
              animationName: 'sp-fly',
              animationDuration: `${duration}ms`,
              animationTimingFunction: 'cubic-bezier(0.15, 0.85, 0.25, 1)',
              animationFillMode: 'forwards',
              animationDelay: `${p.delay}ms`,
            } as React.CSSProperties}
          />
        ))}
      </div>
    </>
  )
}
