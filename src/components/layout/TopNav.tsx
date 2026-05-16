'use client'

import { useEffect, useState } from 'react'

export default function TopNav() {
  const [dateStr, setDateStr] = useState('')

  useEffect(() => {
    const now = new Date()
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    const months = ['january','february','march','april','may','june','july','august','september','october','november','december']
    setDateStr(`${days[now.getDay()]} · ${months[now.getMonth()]} ${now.getDate()}`)
  }, [])

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 px-6 border-b"
      style={{
        background: 'rgba(253,240,240,0.92)',
        backdropFilter: 'blur(20px)',
        borderColor: 'var(--line)',
      }}
    >
      <div className="max-w-sm mx-auto flex items-center justify-between pt-4 pb-3">
        <h1
          className="font-display italic text-2xl font-light"
          style={{ color: 'var(--mauve)' }}
        >
          haven
        </h1>
        <span
          className="text-[11px] font-medium tracking-wide"
          style={{ color: 'var(--soft)' }}
        >
          {dateStr}
        </span>
      </div>
    </header>
  )
}
