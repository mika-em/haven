'use client'

import { useRef, useState } from 'react'

const COLORS = ['#c47880', '#a888d0', '#7ab8a0', '#e8b070', '#8a5868', '#80b0d0']

const KEYFRAME = `@keyframes sp-fly {
  0%   { opacity: 1; transform: translate(-50%,-50%) scale(1.1); }
  100% { opacity: 0; transform: translate(calc(-50% + var(--sp-x)), calc(-50% + var(--sp-y))) scale(0); }
}`

export function useSparkle() {
  const [key, setKey] = useState(0)
  const timerRef = useRef<ReturnType<typeof setTimeout>>()

  function trigger() {
    if (timerRef.current) clearTimeout(timerRef.current)
    setKey(k => k + 1)
    timerRef.current = setTimeout(() => setKey(0), 700)
  }

  return { sparkleKey: key, trigger }
}

const SIZES  = [4, 3, 3.5, 2.5, 4, 3, 3.5, 2.5]
const DELAYS = [0, 22, 10, 32, 5, 28, 16, 38]

export function SparkleParticles({ sparkleKey }: { sparkleKey: number }) {
  if (!sparkleKey) return null

  const count = 8
  const particles = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 360 + (i % 2 === 0 ? 12 : -8)
    const dist  = 14 + (i % 3) * 7
    const rad   = (angle * Math.PI) / 180
    return {
      x:     Math.round(Math.cos(rad) * dist),
      y:     Math.round(Math.sin(rad) * dist),
      color: COLORS[i % COLORS.length],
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
              borderRadius: '50%', background: p.color,
              '--sp-x': `${p.x}px`,
              '--sp-y': `${p.y}px`,
              animationName: 'sp-fly',
              animationDuration: '540ms',
              animationTimingFunction: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
              animationFillMode: 'forwards',
              animationDelay: `${p.delay}ms`,
            } as React.CSSProperties}
          />
        ))}
      </div>
    </>
  )
}
