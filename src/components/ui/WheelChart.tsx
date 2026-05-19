'use client'

import { motion } from 'framer-motion'
import { WHEEL_AREAS, WHEEL_SHORT_LABELS } from '@/lib/self'
import type { WheelArea } from '@/lib/self'

interface WheelChartProps {
  scores: Record<WheelArea, number>
  focusedId?: WheelArea | null
  completedIds?: Set<WheelArea>
  size?: number
}

export default function WheelChart({
  scores,
  focusedId,
  completedIds = new Set<WheelArea>(),
  size = 240,
}: WheelChartProps) {
  const C  = size / 2
  const R  = size * 0.38
  const LR = R + size * 0.1
  const N  = WHEEL_AREAS.length
  const step = (Math.PI * 2) / N

  function wedgePath(i: number, score: number): string {
    const s = step * i - Math.PI / 2 - step / 2
    const e = s + step
    const r = Math.max(3, (score / 10) * R)
    return [
      `M ${C} ${C}`,
      `L ${(C + Math.cos(s) * r).toFixed(2)} ${(C + Math.sin(s) * r).toFixed(2)}`,
      `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1`,
      `${(C + Math.cos(e) * r).toFixed(2)} ${(C + Math.sin(e) * r).toFixed(2)}`,
      'Z',
    ].join(' ')
  }

  return (
    <svg width={size} height={size} style={{ overflow: 'visible' }}>
      {/* Grid rings */}
      <circle cx={C} cy={C} r={R}       fill="none" stroke="rgba(196,120,128,0.12)" strokeWidth="1" />
      <circle cx={C} cy={C} r={R * 0.5} fill="none" stroke="rgba(196,120,128,0.07)" strokeWidth="0.5" strokeDasharray="2 3" />

      {WHEEL_AREAS.map((area, i) => {
        const midA      = step * i - Math.PI / 2
        const isFocused = focusedId === area.id
        const isDimmed  = !!focusedId && !isFocused
        const isDone    = completedIds.has(area.id)
        const op        = isDimmed ? 0.1 : isFocused ? 0.88 : isDone ? 0.62 : focusedId ? 0.28 : 0.65

        return (
          <g key={area.id}>
            <motion.path
              initial={false}
              animate={{ d: wedgePath(i, scores[area.id] ?? 5) } as Record<string, string>}
              transition={{ type: 'spring', stiffness: 130, damping: 18 }}
              fill={area.color}
              fillOpacity={op}
              stroke="rgba(255,248,248,0.85)"
              strokeWidth="1.5"
            />
            {size >= 170 && (
              <text
                x={(C + Math.cos(midA) * LR).toFixed(2)}
                y={(C + Math.sin(midA) * LR).toFixed(2)}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={size >= 220 ? '9' : '8'}
                fontFamily="DM Sans, sans-serif"
                fontWeight={isFocused ? '700' : '500'}
                fill={isFocused ? 'var(--plum)' : isDimmed ? 'rgba(61,40,48,0.2)' : 'var(--soft)'}
                style={{ pointerEvents: 'none' }}
              >
                {WHEEL_SHORT_LABELS[area.id]}
              </text>
            )}
          </g>
        )
      })}
      <circle cx={C} cy={C} r="2.5" fill="rgba(196,120,128,0.25)" />
    </svg>
  )
}
