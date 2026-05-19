'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'

export default function TopNav() {
  const [dateStr, setDateStr] = useState('')
  const [authed, setAuthed] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const now = new Date()
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    const months = ['january','february','march','april','may','june','july','august','september','october','november','december']
    setDateStr(`${days[now.getDay()]} · ${months[now.getMonth()]} ${now.getDate()}`)

    const sb = tryCreateClient()
    if (!sb) return
    sb.auth.getUser().then(({ data }) => {
      if (data.user) setAuthed(true)
    })
  }, [])

  async function signOut() {
    const sb = tryCreateClient()
    if (sb) await sb.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <header
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
        background: 'rgba(253,240,240,0.92)',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--line)',
      }}
    >
      <div style={{
        maxWidth: 430, margin: '0 auto',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: 'calc(env(safe-area-inset-top, 0px) + 14px) 22px 12px',
      }}>
        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic', fontSize: 24,
          color: 'var(--mauve)', fontWeight: 300,
        }}>
          haven
        </h1>

        <span style={{ fontSize: 11, color: 'var(--soft)', letterSpacing: '0.5px' }}>
          {dateStr}
        </span>

        {authed && (
          <button
            onClick={signOut}
            title="sign out"
            style={{
              background: 'none', border: 'none',
              cursor: 'pointer', padding: 4,
              display: 'flex', alignItems: 'center',
              opacity: 0.45, transition: 'opacity 0.2s',
            }}
            onMouseEnter={e => (e.currentTarget.style.opacity = '0.9')}
            onMouseLeave={e => (e.currentTarget.style.opacity = '0.45')}
          >
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        )}
      </div>
    </header>
  )
}
