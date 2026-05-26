'use client'

import { useEffect, useState } from 'react'

function getTimeGradient(hour: number): string {
  if (hour >= 5 && hour <= 8) {
    // Dawn — warm amber
    return 'linear-gradient(180deg, rgba(255,200,140,0.15) 0%, rgba(220,150,110,0.08) 50%, transparent 100%)'
  }
  if (hour >= 9 && hour <= 11) {
    // Morning — soft rose
    return 'linear-gradient(180deg, rgba(240,180,160,0.10) 0%, transparent 100%)'
  }
  if (hour >= 12 && hour <= 14) {
    // Midday — very neutral
    return 'linear-gradient(180deg, rgba(220,215,225,0.06) 0%, transparent 100%)'
  }
  if (hour >= 15 && hour <= 17) {
    // Afternoon — golden
    return 'linear-gradient(180deg, rgba(220,185,120,0.09) 0%, transparent 100%)'
  }
  if (hour >= 18 && hour <= 20) {
    // Evening — mauve/rose
    return 'linear-gradient(180deg, rgba(180,140,165,0.14) 0%, transparent 100%)'
  }
  // Night (21+, 0–4) — deep lavender
  return 'linear-gradient(180deg, rgba(120,100,160,0.16) 0%, rgba(80,60,120,0.10) 50%, transparent 100%)'
}

export default function PageBg() {
  const [gradient, setGradient] = useState('')

  useEffect(() => {
    function update() {
      setGradient(getTimeGradient(new Date().getHours()))
    }
    update()
    const id = setInterval(update, 10 * 60 * 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <>
      {/* Time-of-day ambient gradient */}
      <div
        aria-hidden
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background: gradient,
          transition: 'background 2s ease',
        }}
      />

      {/* Dreamy soft-glow orbs */}
      <svg
        aria-hidden
        viewBox="0 0 400 700"
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          opacity: 1,
        }}
      >
        <defs>
          <filter id="orb-blur-a" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="38" />
          </filter>
          <filter id="orb-blur-b" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="52" />
          </filter>
          <filter id="orb-blur-c" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="44" />
          </filter>
        </defs>
        {/* Top-right pink glow */}
        <ellipse cx="360" cy="80" rx="130" ry="110" fill="rgba(232,130,175,0.18)" filter="url(#orb-blur-a)" />
        {/* Top-right secondary rose shimmer */}
        <ellipse cx="390" cy="30" rx="80" ry="60" fill="rgba(210,100,150,0.12)" filter="url(#orb-blur-b)" />
        {/* Bottom-left lavender dream */}
        <ellipse cx="40" cy="620" rx="160" ry="130" fill="rgba(185,140,210,0.14)" filter="url(#orb-blur-b)" />
        {/* Mid-left blush drift */}
        <ellipse cx="20" cy="340" rx="100" ry="90" fill="rgba(240,160,200,0.10)" filter="url(#orb-blur-c)" />
        {/* Centre-bottom warm rose */}
        <ellipse cx="200" cy="680" rx="120" ry="80" fill="rgba(220,120,160,0.09)" filter="url(#orb-blur-a)" />
      </svg>
    </>
  )
}
