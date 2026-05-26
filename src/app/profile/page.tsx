'use client'

import { useEffect, useRef, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import BottomNav from '@/components/layout/BottomNav'
import TopNav from '@/components/layout/TopNav'
import { setColorTheme, getTheme, setTheme, getNightModeOff, setNightModeOff, type Theme } from '@/lib/theme'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import { localDateStr } from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

// ── Constants ─────────────────────────────────────────────────────────────────
const TODAY = localDateStr()

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #c47880, #8a5868)',
  'linear-gradient(135deg, #e8c0a0, #c07840)',
  'linear-gradient(135deg, #7ab8a0, #3a8068)',
  'linear-gradient(135deg, #a8c8e8, #4870b0)',
  'linear-gradient(135deg, #a888d0, #604898)',
  'linear-gradient(135deg, #f0a8a8, #c07070)',
  'linear-gradient(135deg, #a8c888, #608048)',
  'linear-gradient(135deg, #8898b8, #3a5070)',
]

// ── Helpers ───────────────────────────────────────────────────────────────────
function initials(email: string) { return email.split('@')[0].slice(0, 2).toUpperCase() }

// ── Page ──────────────────────────────────────────────────────────────────────
export default function ProfilePage() {
  return <Suspense><ProfilePageContent /></Suspense>
}

function ProfilePageContent() {
  const searchParams = useSearchParams()
  const backHref = searchParams.get('from') ?? '/today'

  const [email,               setEmail]               = useState('')
  const [displayName,         setDisplayName]         = useState('')
  const [editingName,         setEditingName]         = useState(false)
  const [avatarIcon,          setAvatarIcon]          = useState<number | null>(null)
  const [avatarGradient,      setAvatarGradient]      = useState(0)
  const [avatarIconDraft,     setAvatarIconDraft]     = useState<number | null>(null)
  const [avatarGradientDraft, setAvatarGradientDraft] = useState(0)
  const [showAvatarPicker,    setShowAvatarPicker]    = useState(false)
  const [avatarHovered,       setAvatarHovered]       = useState(false)
  const [saved,               setSaved]               = useState(false)
  const [theme,               setThemeState]          = useState<Theme>('system')
  const [nightModeOff,        setNightModeOffState]   = useState(false)
  const [hardDayOn,           setHardDayOn]           = useState(false)

  const sbRef      = useRef<SupabaseClient | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    boot()
    setThemeState(getTheme())
    setColorTheme('haven')
    setNightModeOffState(getNightModeOff())
    setHardDayOn(!!localStorage.getItem(`haven-hard-day-${TODAY}`))
  }, [])

  function toggleHardDay(next: boolean) {
    const key = `haven-hard-day-${TODAY}`
    const dismissedKey = `haven-hard-day-dismissed-${TODAY}`
    if (next) {
      localStorage.setItem(key, '1')
      localStorage.removeItem(dismissedKey)
    } else {
      localStorage.removeItem(key)
      localStorage.setItem(dismissedKey, '1')
    }
    setHardDayOn(next)
  }

  async function boot() {
    const sb = tryCreateClient()
    if (!sb) return
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return
    sbRef.current = sb
    setEmail(user.email ?? '')
    setDisplayName(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '')
    const ai = user.user_metadata?.avatar_icon
    if (typeof ai === 'number') setAvatarIcon(ai)
    const ag = user.user_metadata?.avatar_gradient
    if (typeof ag === 'number') setAvatarGradient(ag)
  }

  function flashSaved() {
    setSaved(true)
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 1800)
  }

  async function saveAvatar() {
    setAvatarIcon(avatarIconDraft)
    setAvatarGradient(avatarGradientDraft)
    setShowAvatarPicker(false)
    if (!sbRef.current) return
    await sbRef.current.auth.updateUser({ data: { avatar_icon: avatarIconDraft, avatar_gradient: avatarGradientDraft } })
    flashSaved()
  }

  async function saveDisplayName() {
    setEditingName(false)
    if (!sbRef.current) return
    await sbRef.current.auth.updateUser({ data: { full_name: displayName.trim() } })
    flashSaved()
  }

  function handleTheme(t: Theme) {
    setThemeState(t)
    setTheme(t)
  }

  function handleNightModeOff(off: boolean) {
    setNightModeOffState(off)
    setNightModeOff(off)
  }

  const segBtn = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '7px 0', border: 'none', borderRadius: 9, cursor: 'pointer',
    fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: active ? 700 : 500,
    background: active ? 'var(--surface-hi)' : 'transparent',
    color: active ? 'var(--plum)' : 'var(--soft)',
    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
    transition: 'all 0.15s',
  })

  return (
    <>
      <TopNav />
      <div className="min-h-screen pb-28 page-enter">
        <main className="page-main" style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

          {/* Back link + saved indicator */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <a href={backHref} style={{ display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none', color: 'var(--soft)', fontSize: 13 }}>
              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              back
            </a>
            <span style={{ fontSize: 11, color: 'var(--sage-d)', fontWeight: 500, opacity: saved ? 1 : 0, transition: 'opacity 0.3s' }}>saved ✦</span>
          </div>

          {/* ── User card ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 18px', marginBottom: 20 }}>
            <button
              onClick={() => { setAvatarIconDraft(avatarIcon); setAvatarGradientDraft(avatarGradient); setShowAvatarPicker(true) }}
              onMouseEnter={() => setAvatarHovered(true)}
              onMouseLeave={() => setAvatarHovered(false)}
              style={{ width: 46, height: 46, borderRadius: '50%', background: AVATAR_GRADIENTS[avatarGradient], display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: 'none', cursor: 'pointer', position: 'relative' }}
            >
              {avatarIcon !== null ? (
                <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: (ICONS[avatarIcon] ?? ICONS[0]).path }} />
              ) : (
                <span style={{ fontFamily: 'Cormorant Garamond,serif', fontSize: 22, color: 'white', fontWeight: 300 }}>
                  {displayName ? displayName.charAt(0).toUpperCase() : email ? initials(email) : '—'}
                </span>
              )}
              <div style={{ position: 'absolute', bottom: -1, right: -1, width: 16, height: 16, borderRadius: '50%', background: 'var(--surface-hi)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: avatarHovered ? 1 : 0, transition: 'opacity 0.18s' }}>
                <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
              </div>
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              {editingName ? (
                <input
                  autoFocus value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  onBlur={saveDisplayName}
                  onKeyDown={e => { if (e.key === 'Enter') saveDisplayName() }}
                  placeholder="your name"
                  autoCapitalize="sentences" enterKeyHint="done"
                  style={{ background: 'none', border: 'none', outline: 'none', fontSize: 16, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', width: '100%', padding: 0 }}
                />
              ) : (
                <button
                  onClick={() => setEditingName(true)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 14, fontWeight: 600, color: displayName ? 'var(--plum)' : 'rgba(var(--mc),0.4)', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}
                >
                  {displayName || 'tap to set name'}
                </button>
              )}
              <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</div>
            </div>
          </div>

          {/* ── Appearance ── */}
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 20 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 16 }}>appearance</div>
            <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--rc),0.07)', borderRadius: 12, padding: 4, marginBottom: 16 }}>
              {(['system', 'light', 'dark'] as Theme[]).map(t => (
                <button key={t} onClick={() => handleTheme(t)} style={segBtn(theme === t)}>
                  {t === 'system' ? 'auto' : t}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--plum)' }}>night mode</div>
                <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2 }}>
                  {nightModeOff ? 'off — showing full day view' : 'on — switches to evening view after 9 pm'}
                </div>
              </div>
              <button
                onClick={() => handleNightModeOff(!nightModeOff)}
                style={{ width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', flexShrink: 0, background: nightModeOff ? 'rgba(var(--rc),0.15)' : 'var(--plum)', position: 'relative', transition: 'background 0.2s' }}
              >
                <div style={{ position: 'absolute', top: 3, left: nightModeOff ? 3 : 21, width: 18, height: 18, borderRadius: '50%', background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.18)', transition: 'left 0.2s' }} />
              </button>
            </div>
          </div>

          {/* ── Low energy mode ── */}
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>today is a low energy day</div>
              <button
                onClick={() => toggleHardDay(!hardDayOn)}
                style={{ width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', flexShrink: 0, background: hardDayOn ? 'var(--rose)' : 'rgba(var(--rc),0.15)', position: 'relative', transition: 'background 0.2s' }}
              >
                <div style={{ position: 'absolute', top: 3, left: hardDayOn ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.18)', transition: 'left 0.2s' }} />
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.7, margin: 0 }}>
              simplifies your day to one priority, one habit, and a gentler schedule. turns on automatically after a rough night or low energy check-in. resets each day.
            </p>
          </div>

          {/* ── Routines link ── */}
          <Link href="/routines" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 20px', marginBottom: 20, textDecoration: 'none' }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 4 }}>routines</div>
              <div style={{ fontSize: 12, color: 'var(--soft)', opacity: 0.7 }}>morning & evening, wake time, schedule</div>
            </div>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5, flexShrink: 0 }}><polyline points="9 18 15 12 9 6"/></svg>
          </Link>

        </main>
      </div>
      <BottomNav />

      {showAvatarPicker && (
        <BottomModal title="your avatar" onClose={() => setShowAvatarPicker(false)} onSave={saveAvatar}>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>color</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {AVATAR_GRADIENTS.map((grad, i) => (
                <button key={i} onClick={() => setAvatarGradientDraft(i)}
                  style={{ width: 34, height: 34, borderRadius: '50%', background: grad, border: 'none', cursor: 'pointer', flexShrink: 0, outline: i === avatarGradientDraft ? '2.5px solid var(--plum)' : '2.5px solid transparent', outlineOffset: 2, transition: 'outline-color 0.15s' }}
                />
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>icon</div>
            <IconPicker selected={avatarIconDraft ?? -1} onSelect={idx => setAvatarIconDraft(idx)} />
            <button
              onClick={() => setAvatarIconDraft(null)}
              style={{ marginTop: 10, padding: '7px 14px', background: 'none', border: `1px solid ${avatarIconDraft === null ? 'var(--plum)' : 'var(--line)'}`, borderRadius: 10, fontSize: 11, color: avatarIconDraft === null ? 'var(--plum)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: avatarIconDraft === null ? 600 : 400, transition: 'all 0.15s' }}
            >
              use initial ({displayName ? displayName.charAt(0).toUpperCase() : '?'})
            </button>
          </div>
        </BottomModal>
      )}
    </>
  )
}
