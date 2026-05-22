'use client'

export type CupVariant = 'coffee' | 'matcha' | 'latte'

const VARIANTS: Record<CupVariant, { body: string; rim: string; steam: string; saucer: string; liquid: string }> = {
  coffee: { body: '#8B5E3C', rim: '#6B4428', steam: 'rgba(180,140,110,0.8)', saucer: '#6B4428', liquid: '#3D2010' },
  matcha: { body: '#6B8B5E', rim: '#4A6B3C', steam: 'rgba(120,175,105,0.8)', saucer: '#4A6B3C', liquid: '#2A4820' },
  latte:  { body: '#C4956A', rim: '#9A7048', steam: 'rgba(210,185,150,0.8)', saucer: '#9A7048', liquid: '#784830' },
}

export function CupSteam({ variant = 'coffee', size = 40 }: {
  variant?: CupVariant
  size?: number
}) {
  const c = VARIANTS[variant]
  return (
    <svg
      width={size}
      height={Math.round(size * 1.5)}
      viewBox="0 0 40 60"
      fill="none"
      style={{ overflow: 'visible', flexShrink: 0, display: 'block' }}
    >
      {/* Steam wisps — keyframes defined in globals.css */}
      <path d="M 13 22 Q 11 16 13 10 Q 15 4 13 -2"
        stroke={c.steam} strokeWidth="1.8" strokeLinecap="round"
        style={{ animation: 'cup-steam-a 2.8s ease-in-out infinite' }} />
      <path d="M 20 20 Q 22 14 20 8 Q 18 2 20 -4"
        stroke={c.steam} strokeWidth="1.8" strokeLinecap="round"
        style={{ animation: 'cup-steam-b 2.8s ease-in-out infinite', animationDelay: '0.9s' }} />
      <path d="M 27 22 Q 29 16 27 10 Q 25 4 27 -2"
        stroke={c.steam} strokeWidth="1.8" strokeLinecap="round"
        style={{ animation: 'cup-steam-c 2.8s ease-in-out infinite', animationDelay: '1.75s' }} />

      {/* Saucer */}
      <ellipse cx="20" cy="51" rx="18" ry="3.5" fill={c.saucer} opacity="0.65" />

      {/* Cup body */}
      <path d="M 5 22 L 8 48 Q 20 52 32 48 L 35 22 Z" fill={c.body} />

      {/* Handle */}
      <path d="M 35 30 Q 46 30 46 36 Q 46 42 35 42"
        stroke={c.rim} strokeWidth="3" strokeLinecap="round" />

      {/* Rim */}
      <ellipse cx="20" cy="22" rx="15" ry="4.5" fill={c.rim} />

      {/* Liquid surface */}
      <ellipse cx="20" cy="22" rx="11" ry="2.5" fill={c.liquid} opacity="0.85" />
    </svg>
  )
}
