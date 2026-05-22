'use client'

export type CupVariant = 'coffee' | 'matcha' | 'latte'

// Pastel palette to match the haven theme
const VARIANTS: Record<CupVariant, { body: string; rim: string; steam: string; saucer: string; liquid: string }> = {
  coffee: { body: '#E8C8B8', rim: '#D4A898', steam: 'rgba(196,150,130,0.7)', saucer: '#D4A898', liquid: '#C4907A' },
  matcha: { body: '#B8D8C0', rim: '#98C0A0', steam: 'rgba(120,180,130,0.7)', saucer: '#98C0A0', liquid: '#78A880' },
  latte:  { body: '#EDD8B8', rim: '#D8C098', steam: 'rgba(210,185,140,0.7)', saucer: '#D8C098', liquid: '#C8A870' },
}

// Keyframes are defined in globals.css as cup-steam-a/b/c
export function CupSteam({ variant = 'coffee', size = 40 }: {
  variant?: CupVariant
  size?: number
}) {
  const c = VARIANTS[variant]
  // Keep rendered height = size so it aligns inline with text
  const vbH = 62
  const vbW = 48  // wider to include handle without overflow:visible clipping text
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${vbW} ${vbH}`}
      fill="none"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
    >
      {/* Steam wisps */}
      <path d="M 15 22 Q 13 15 15 8 Q 17 2 15 -5"
        stroke={c.steam} strokeWidth="2.2" strokeLinecap="round"
        style={{ animation: 'cup-steam-a 2.8s ease-in-out infinite' }} />
      <path d="M 22 20 Q 24 13 22 6 Q 20 0 22 -6"
        stroke={c.steam} strokeWidth="2.2" strokeLinecap="round"
        style={{ animation: 'cup-steam-b 2.8s ease-in-out infinite', animationDelay: '0.9s' }} />
      <path d="M 29 22 Q 31 15 29 8 Q 27 2 29 -5"
        stroke={c.steam} strokeWidth="2.2" strokeLinecap="round"
        style={{ animation: 'cup-steam-c 2.8s ease-in-out infinite', animationDelay: '1.75s' }} />

      {/* Saucer — wide flat ellipse */}
      <ellipse cx="22" cy="55" rx="18" ry="4.5" fill={c.saucer} opacity="0.55" />

      {/* Cup body — very round, pill-like mug */}
      <path d="M 6 26 Q 4 26 4 30 L 5 48 Q 6 56 22 56 Q 38 56 39 48 L 40 30 Q 40 26 38 26 Z" fill={c.body} />

      {/* Handle — generous D-curve */}
      <path d="M 39 32 Q 47 32 47 39 Q 47 46 39 46"
        stroke={c.rim} strokeWidth="3.5" fill="none" strokeLinecap="round" />

      {/* Rim ellipse */}
      <ellipse cx="22" cy="26" rx="16" ry="5.5" fill={c.rim} />

      {/* Liquid surface */}
      <ellipse cx="22" cy="26" rx="11.5" ry="3" fill={c.liquid} opacity="0.75" />
    </svg>
  )
}
