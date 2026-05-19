'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'

const STORAGE_KEY = 'haven_v4'

function removeFromStorage(key: string) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const obj = JSON.parse(raw)
    delete obj[key]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj))
  } catch {}
}

export default function TopNav() {
  const [dateStr, setDateStr] = useState('')
  const [authed,  setAuthed]  = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const router  = useRouter()

  useEffect(() => {
    const now = new Date()
    const days   = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    const months = ['january','february','march','april','may','june','july','august','september','october','november','december']
    setDateStr(`${days[now.getDay()]} · ${months[now.getMonth()]} ${now.getDate()}`)

    const sb = tryCreateClient()
    if (!sb) return
    sb.auth.getUser().then(({ data }) => {
      if (data.user) setAuthed(true)
    })
  }, [])

  // Close menu on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [menuOpen])

  async function signOut() {
    setMenuOpen(false)
    const sb = tryCreateClient()
    if (sb) await sb.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  async function restartSetup() {
    setMenuOpen(false)
    // Clear onboarding flag from localStorage
    removeFromStorage('haven_onboarded')

    // Delete habits + completions from Supabase so onboarding re-seeds them
    const sb = tryCreateClient()
    if (sb) {
      const { data: { user } } = await sb.auth.getUser()
      if (user) {
        await sb.from('habit_completions').delete().eq('user_id', user.id)
        await sb.from('habits').delete().eq('user_id', user.id)
      }
    }

    router.push('/onboarding')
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

        <div ref={menuRef} style={{ position: 'relative' }}>
          {/* Trigger — three dots */}
          <button
            onClick={() => setMenuOpen(o => !o)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: menuOpen ? 1 : 0.6, transition: 'opacity 0.2s',
            }}
          >
            <svg viewBox="0 0 24 24" width={18} height={18} fill="var(--soft)">
              <circle cx="5"  cy="12" r="1.5" />
              <circle cx="12" cy="12" r="1.5" />
              <circle cx="19" cy="12" r="1.5" />
            </svg>
          </button>

          {/* Dropdown */}
          {menuOpen && (
            <div style={{
              position: 'absolute', top: 'calc(100% + 6px)', right: 0,
              background: 'rgba(253,240,240,0.98)', backdropFilter: 'blur(20px)',
              border: '1px solid var(--line)', borderRadius: 14,
              padding: '6px 0', minWidth: 160,
              boxShadow: '0 4px 20px rgba(61,40,48,0.1)',
              zIndex: 100,
            }}>
              {authed ? (
                <>
                  <button
                    onClick={() => { setMenuOpen(false); router.push('/profile') }}
                    style={{
                      width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                      padding: '10px 16px', textAlign: 'left',
                      display: 'flex', alignItems: 'center', gap: 10,
                      fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--plum)',
                    }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                      <circle cx="12" cy="7" r="4"/>
                    </svg>
                    my profile
                  </button>

                  <div style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />

                  <button
                    onClick={restartSetup}
                    style={{
                      width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                      padding: '10px 16px', textAlign: 'left',
                      display: 'flex', alignItems: 'center', gap: 10,
                      fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--plum)',
                    }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                      <path d="M3 3v5h5"/>
                    </svg>
                    restart setup
                  </button>

                  <div style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />

                  <button
                    onClick={signOut}
                    style={{
                      width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                      padding: '10px 16px', textAlign: 'left',
                      display: 'flex', alignItems: 'center', gap: 10,
                      fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)',
                    }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                      <polyline points="16 17 21 12 16 7"/>
                      <line x1="21" y1="12" x2="9" y2="12"/>
                    </svg>
                    sign out
                  </button>
                </>
              ) : (
                <button
                  onClick={() => { setMenuOpen(false); router.push('/login') }}
                  style={{
                    width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                    padding: '10px 16px', textAlign: 'left',
                    display: 'flex', alignItems: 'center', gap: 10,
                    fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--plum)',
                  }}
                >
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                    <polyline points="10 17 15 12 10 7"/>
                    <line x1="15" y1="12" x2="3" y2="12"/>
                  </svg>
                  sign in
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
