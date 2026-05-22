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

      {/* Top-right botanical: branch with leaves */}
      <svg
        aria-hidden
        viewBox="0 0 120 160"
        width={120}
        height={160}
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          zIndex: 0,
          pointerEvents: 'none',
          color: 'var(--mauve)',
          opacity: 0.055,
        }}
        fill="currentColor"
        stroke="none"
      >
        {/* Main branch */}
        <path d="M100 10 C90 40, 75 70, 60 110 C55 125, 50 140, 48 158" strokeWidth="3" stroke="currentColor" fill="none" />
        {/* Leaf 1 */}
        <ellipse cx="82" cy="38" rx="14" ry="7" transform="rotate(-30 82 38)" />
        {/* Leaf 2 */}
        <ellipse cx="72" cy="60" rx="13" ry="6" transform="rotate(20 72 60)" />
        {/* Leaf 3 */}
        <ellipse cx="65" cy="82" rx="14" ry="6" transform="rotate(-25 65 82)" />
        {/* Leaf 4 */}
        <ellipse cx="58" cy="105" rx="12" ry="5" transform="rotate(15 58 105)" />
        {/* Small berry circles */}
        <circle cx="95" cy="22" r="4" />
        <circle cx="89" cy="16" r="3" />
      </svg>

      {/* Bottom-left botanical: curved stem with leaves */}
      <svg
        aria-hidden
        viewBox="0 0 110 150"
        width={110}
        height={150}
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          zIndex: 0,
          pointerEvents: 'none',
          color: 'var(--mauve)',
          opacity: 0.055,
        }}
        fill="currentColor"
        stroke="none"
      >
        {/* Main curved stem */}
        <path d="M20 150 C25 120, 35 95, 50 68 C60 48, 70 30, 80 10" strokeWidth="3" stroke="currentColor" fill="none" />
        {/* Leaf 1 */}
        <ellipse cx="30" cy="128" rx="13" ry="6" transform="rotate(25 30 128)" />
        {/* Leaf 2 */}
        <ellipse cx="42" cy="100" rx="14" ry="6" transform="rotate(-20 42 100)" />
        {/* Leaf 3 */}
        <ellipse cx="58" cy="72" rx="13" ry="5" transform="rotate(30 58 72)" />
      </svg>
    </>
  )
}
