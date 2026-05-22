'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'
import { getTheme, toggleTheme, getColorTheme, setColorTheme, applyColorTheme, type Theme, type ColorTheme } from '@/lib/theme'
import { useDailyContext } from '@/lib/dailyContext'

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

function isDarkActive(theme: Theme): boolean {
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function energyDotColor(energy: 'high' | 'medium' | 'low'): string {
  if (energy === 'high')   return '#b8922a'
  if (energy === 'medium') return 'rgba(var(--pc),0.9)'
  return 'rgba(168,148,208,0.9)'
}

export default function TopNav() {
  const [dateStr, setDateStr] = useState('')
  const [authed,  setAuthed]  = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dark, setDark] = useState(false)
  const [colorTheme, setColorThemeState] = useState<ColorTheme>('haven')
  const menuRef = useRef<HTMLDivElement>(null)
  const router   = useRouter()
  const pathname = usePathname()

  const { intention, energy } = useDailyContext()

  useEffect(() => {
    const now = new Date()
    const days   = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    const months = ['january','february','march','april','may','june','july','august','september','october','november','december']
    setDateStr(`${days[now.getDay()]} · ${months[now.getMonth()]} ${now.getDate()}`)
    setDark(isDarkActive(getTheme()))
    const ct = getColorTheme(); setColorThemeState(ct); applyColorTheme(ct)
    const sb = tryCreateClient()
    if (!sb) return
    sb.auth.getUser().then(({ data }) => { if (data.user) setAuthed(true) })
  }, [])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    if (menuOpen) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [menuOpen])

  function handleThemeToggle() {
    const next = toggleTheme()
    setDark(next === 'dark')
  }

  async function signOut() {
    setMenuOpen(false)
    const sb = tryCreateClient()
    if (sb) await sb.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  async function restartSetup() {
    setMenuOpen(false)
    removeFromStorage('haven_onboarded')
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

  const menuBtnStyle: React.CSSProperties = {
    width: '100%', background: 'none', border: 'none', cursor: 'pointer',
    padding: '10px 16px', textAlign: 'left',
    display: 'flex', alignItems: 'center', gap: 10,
    fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--plum)',
  }
  const divider = <div style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />

  const intentionTruncated =
    intention.length > 30 ? intention.slice(0, 30).trimEnd() + '…' : intention

  return (
    <header style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
      background: 'var(--nav-bg)', backdropFilter: 'blur(20px)',
      borderBottom: '1px solid var(--line)',
    }}>
      <div className="top-nav-inner" style={{
        maxWidth: 430, margin: '0 auto',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: 'calc(env(safe-area-inset-top, 0px) + 14px) 22px 12px',
      }}>
        {/* Logo area — stacks brand and intention line */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <h1 style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic', fontSize: 24,
            color: 'var(--mauve)', fontWeight: 300,
            margin: 0,
          }}>
            haven <span style={{ fontStyle: 'normal', fontSize: 13 }}>✦</span>
          </h1>
          {intention && (
            <span style={{
              fontSize: 10,
              fontStyle: 'italic',
              color: 'rgba(var(--mc),0.55)',
              fontFamily: 'Cormorant Garamond, serif',
              lineHeight: 1.2,
            }}>
              {intentionTruncated}
            </span>
          )}
        </div>

        <span style={{ fontSize: 11, color: 'var(--soft)', letterSpacing: '0.5px' }}>
          {dateStr}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {/* Energy dot */}
          {energy !== null && (
            <span style={{
              display: 'inline-block',
              width: 7, height: 7,
              borderRadius: '50%',
              background: energyDotColor(energy),
              marginRight: 4,
              flexShrink: 0,
            }} />
          )}

          {/* Dark mode toggle — always visible */}
          <button
            onClick={handleThemeToggle}
            title={dark ? 'switch to light mode' : 'switch to dark mode'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: 0.6, transition: 'opacity 0.2s',
            }}
          >
            {dark ? (
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4"/>
                <line x1="12" y1="2"  x2="12" y2="4"/>
                <line x1="12" y1="20" x2="12" y2="22"/>
                <line x1="4.22" y1="4.22"   x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="2"  y1="12" x2="4"  y2="12"/>
                <line x1="20" y1="12" x2="22" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64"  y2="18.36"/>
                <line x1="18.36" y1="5.64"  x2="19.78" y2="4.22"/>
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
            )}
          </button>

          {/* Three-dot menu */}
          <div ref={menuRef} style={{ position: 'relative' }}>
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

            {menuOpen && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 6px)', right: 0,
                background: 'var(--surface-hi)', backdropFilter: 'blur(20px)',
                border: '1px solid var(--line)', borderRadius: 14,
                padding: '6px 0', minWidth: 168,
                boxShadow: '0 4px 20px rgba(61,40,48,0.1)',
                zIndex: 100,
              }}>
                {authed ? (
                  <>
                    <button
                      onClick={() => { setMenuOpen(false); router.push(`/profile?from=${encodeURIComponent(pathname)}`) }}
                      style={menuBtnStyle}
                    >
                      <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                        <circle cx="12" cy="7" r="4"/>
                      </svg>
                      my profile
                    </button>

                    {divider}

                    <button onClick={restartSetup} style={menuBtnStyle}>
                      <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                        <path d="M3 3v5h5"/>
                      </svg>
                      restart setup
                    </button>

                    {divider}

                    <button onClick={signOut} style={{ ...menuBtnStyle, color: 'var(--soft)' }}>
                      <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                        <polyline points="16 17 21 12 16 7"/>
                        <line x1="21" y1="12" x2="9" y2="12"/>
                      </svg>
                      sign out
                    </button>
                  </>
                ) : (
                  <button onClick={() => { setMenuOpen(false); router.push('/login') }} style={menuBtnStyle}>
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
      </div>
    </header>
  )
}
