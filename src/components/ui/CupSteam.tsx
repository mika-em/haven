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
      height={Math.round(size * 1.55)}
      viewBox="0 0 40 62"
      fill="none"
      style={{ overflow: 'visible', flexShrink: 0, display: 'block' }}
    >
      {/* Steam wisps — keyframes defined in globals.css */}
      <path d="M 13 23 Q 11 16 13 9 Q 15 3 13 -4"
        stroke={c.steam} strokeWidth="2" strokeLinecap="round"
        style={{ animation: 'cup-steam-a 2.8s ease-in-out infinite' }} />
      <path d="M 20 21 Q 22 14 20 7 Q 18 1 20 -5"
        stroke={c.steam} strokeWidth="2" strokeLinecap="round"
        style={{ animation: 'cup-steam-b 2.8s ease-in-out infinite', animationDelay: '0.9s' }} />
      <path d="M 27 23 Q 29 16 27 9 Q 25 3 27 -4"
        stroke={c.steam} strokeWidth="2" strokeLinecap="round"
        style={{ animation: 'cup-steam-c 2.8s ease-in-out infinite', animationDelay: '1.75s' }} />

      {/* Saucer */}
      <ellipse cx="20" cy="55" rx="17" ry="4" fill={c.saucer} opacity="0.6" />

      {/* Cup body — rounded, tapered mug shape */}
      <path d="M 7 23 Q 5 35 8 48 Q 12 56 20 56 Q 28 56 32 48 Q 35 35 33 23 Z" fill={c.body} />

      {/* Handle */}
      <path d="M 33 30 Q 45 30 45 37 Q 45 44 33 44"
        stroke={c.rim} strokeWidth="3.5" strokeLinecap="round" />

      {/* Rim */}
      <ellipse cx="20" cy="23" rx="13" ry="4.5" fill={c.rim} />

      {/* Liquid surface */}
      <ellipse cx="20" cy="23" rx="10" ry="2.5" fill={c.liquid} opacity="0.85" />
    </svg>
  )
}
