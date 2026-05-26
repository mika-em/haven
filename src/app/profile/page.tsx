'use client'

import { useEffect, useRef, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import BottomNav from '@/components/layout/BottomNav'
import TopNav from '@/components/layout/TopNav'
import { setColorTheme, getTheme, setTheme, type Theme } from '@/lib/theme'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import {
  type Card,
  formatDur, formatTimeDisplay, toPickerTime, fromPickerTime,
  insertCardSorted, minutesToTime, timeToMinutes,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE,
  saveRoutines, localDateStr,
} from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

// ── Constants ─────────────────────────────────────────────────────────────────
const DEFAULT_EVENING_CUTOFF = 21 * 60 + 30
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

// ── Types ─────────────────────────────────────────────────────────────────────
type RoutineModal =
  | { type: 'add'; section: 'morning' | 'evening' }
  | { type: 'edit'; section: 'morning' | 'evening'; card: Card }
  | null

// ── Helpers ───────────────────────────────────────────────────────────────────
function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }
function initials(email: string) { return email.split('@')[0].slice(0, 2).toUpperCase() }

// ── Routine card editor modal ─────────────────────────────────────────────────
function RoutineCardModal({ modal, onClose, onSave }: {
  modal: RoutineModal
  onClose: () => void
  onSave: (section: 'morning' | 'evening', card: Omit<Card, 'done' | 'id'> & { id?: string }) => void
}) {
  const ex = modal?.type === 'edit' ? modal.card : null
  const [iconIdx, setIconIdx] = useState(ex?.iconIdx ?? 0)
  const [time,    setTime]    = useState(ex ? (toPickerTime(ex.time) ?? '') : '')
  const [dur,     setDur]     = useState(ex?.dur ?? 0)
  const [label,   setLabel]   = useState(ex?.label ?? '')
  const [note,    setNote]    = useState(ex?.note ?? '')
  const [err,     setErr]     = useState('')

  if (!modal) return null
  const m = modal

  const fs: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  return (
    <BottomModal
      title={ex ? 'edit step' : 'add step'}
      onClose={onClose}
      onSave={() => {
        if (!label.trim()) { setErr('step name is required'); return }
        onSave(m.section, {
          ...(ex ? { id: ex.id } : {}),
          iconIdx, time: time ? fromPickerTime(time) : 'after',
          dur, label: label.trim().toLowerCase(), note: note.trim(), tip: '',
          highlight: ex?.highlight ?? false, routine: true,
        })
      }}
      saveDisabled={!label.trim()}
    >
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>time (optional)</div>
        <input type="time" value={time} onChange={e => setTime(e.target.value)} autoCapitalize="none" enterKeyHint="next" style={fs} />
        <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>leave blank to flow after previous step</div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>duration (minutes)</div>
        <input type="text" inputMode="numeric" pattern="[0-9]*" value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))} placeholder="e.g. 20" autoCapitalize="none" enterKeyHint="next" style={fs} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step name *</div>
        <input value={label} onChange={e => { setLabel(e.target.value); setErr('') }} autoFocus={!ex}
          autoCapitalize="none" enterKeyHint="next"
          style={{ ...fs, borderColor: err ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }} />
        {err && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{err}</div>}
      </div>
      <div>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>note</div>
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} autoCapitalize="none" enterKeyHint="done" style={{ ...fs, resize: 'none' } as React.CSSProperties} />
      </div>
    </BottomModal>
  )
}

// ── Routine section editor ────────────────────────────────────────────────────
function RoutineSection({ title, cards, onAdd, onEdit, onDelete, onReorder }: {
  title: string; cards: Card[]
  onAdd: () => void; onEdit: (c: Card) => void
  onDelete: (id: string) => void; onReorder: (from: number, to: number) => void
}) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>{title}</span>
        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg,var(--line),transparent)' }} />
      </div>
      {cards.length === 0 && <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', marginBottom: 8, opacity: 0.7 }}>no steps yet</p>}
      {cards.map((card, i) => {
        const ic = ICONS[card.iconIdx] ?? ICONS[0]
        return (
          <div key={card.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '11px 14px', marginBottom: 6 }}>
            <div style={{ minWidth: 44, textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>{formatTimeDisplay(card.time)}</div>
              {card.dur > 0 && <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>{formatDur(card.dur)}</div>}
            </div>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3 }}>{card.label}</div>
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1, lineHeight: 1.4 }}>{card.note}</div>}
            </div>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              {i > 0 && <button onClick={() => onReorder(i, i-1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>↑</button>}
              {i < cards.length - 1 && <button onClick={() => onReorder(i, i+1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>↓</button>}
              <button onClick={() => onEdit(card)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button onClick={() => onDelete(card.id)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </div>
        )
      })}
      <button onClick={onAdd} style={{ width: '100%', padding: 9, borderRadius: 12, border: '1.5px dashed rgba(var(--rc),0.2)', background: 'transparent', fontFamily: 'DM Sans,sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', marginTop: 4 }}>
        + add step
      </button>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function ProfilePage() {
  return <Suspense><ProfilePageContent /></Suspense>
}

function ProfilePageContent() {
  const searchParams = useSearchParams()
  const backHref = searchParams.get('from') ?? '/today'

  const [email,              setEmail]              = useState('')
  const [displayName,        setDisplayName]        = useState('')
  const [editingName,        setEditingName]        = useState(false)
  const [avatarIcon,         setAvatarIcon]         = useState<number | null>(null)
  const [avatarGradient,     setAvatarGradient]     = useState(0)
  const [avatarIconDraft,    setAvatarIconDraft]    = useState<number | null>(null)
  const [avatarGradientDraft, setAvatarGradientDraft] = useState(0)
  const [showAvatarPicker,   setShowAvatarPicker]   = useState(false)
  const [avatarHovered,      setAvatarHovered]      = useState(false)
  const [todayWake,          setTodayWake]          = useState('')
  const [morning,            setMorning]            = useState<Card[]>(DEFAULT_MORNING_ROUTINE)
  const [evening,            setEvening]            = useState<Card[]>(DEFAULT_EVENING_ROUTINE)
  const [eveningCutoff,      setEveningCutoff]      = useState(DEFAULT_EVENING_CUTOFF)
  const [routineModal,       setRoutineModal]       = useState<RoutineModal>(null)
  const [saved,              setSaved]              = useState(false)
  const [theme,              setThemeState]         = useState<Theme>('system')
  const [hardDayOn,          setHardDayOn]          = useState(false)

  const sbRef      = useRef<SupabaseClient | null>(null)
  const uidRef     = useRef<string | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    boot()
    setThemeState(getTheme())
    setColorTheme('haven')  // always use haven theme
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
    sbRef.current = sb; uidRef.current = user.id
    setEmail(user.email ?? '')
    setDisplayName(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '')
    const ai = user.user_metadata?.avatar_icon
    if (typeof ai === 'number') setAvatarIcon(ai)
    const ag = user.user_metadata?.avatar_gradient
    if (typeof ag === 'number') setAvatarGradient(ag)

    const { data: cfg } = await sb.from('user_settings')
      .select('morning_routine,evening_routine,evening_cutoff')
      .eq('user_id', user.id)
      .maybeSingle()
    if (cfg) {
      if (Array.isArray(cfg.morning_routine)) setMorning(cfg.morning_routine)
      if (Array.isArray(cfg.evening_routine)) setEvening(cfg.evening_routine)
      if (typeof cfg.evening_cutoff === 'number') setEveningCutoff(cfg.evening_cutoff)
    }

    const { data: todaySchedule } = await sb.from('schedules')
      .select('wake_time').eq('user_id', user.id).eq('date', TODAY).maybeSingle()
    if (todaySchedule?.wake_time) setTodayWake(todaySchedule.wake_time as string)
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

  async function persistSettings(m: Card[], e: Card[], ec?: number) {
    saveRoutines(m, e)
    if (sbRef.current && uidRef.current) {
      await sbRef.current.from('user_settings').upsert({
        user_id: uidRef.current,
        morning_routine: m,
        evening_routine: e,
        evening_cutoff: ec ?? eveningCutoff,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
    }
    flashSaved()
  }

  function handleRoutineSave(section: 'morning' | 'evening', data: Omit<Card, 'done' | 'id'> & { id?: string }) {
    const list = section === 'morning' ? morning : evening
    const updated = data.id
      ? list.map(c => c.id === data.id ? { ...c, ...data, id: c.id, done: false } : c)
      : insertCardSorted(list, { ...data, id: uid(), done: false, routine: true })
    const newM = section === 'morning' ? updated : morning
    const newE = section === 'evening' ? updated : evening
    section === 'morning' ? setMorning(updated) : setEvening(updated)
    setRoutineModal(null)
    persistSettings(newM, newE)
  }

  function handleRoutineDelete(section: 'morning' | 'evening', id: string) {
    const updated = (section === 'morning' ? morning : evening).filter(c => c.id !== id)
    const newM = section === 'morning' ? updated : morning
    const newE = section === 'evening' ? updated : evening
    section === 'morning' ? setMorning(updated) : setEvening(updated)
    persistSettings(newM, newE)
  }

  function handleRoutineReorder(section: 'morning' | 'evening', from: number, to: number) {
    const list = [...(section === 'morning' ? morning : evening)]
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    const newM = section === 'morning' ? list : morning
    const newE = section === 'evening' ? list : evening
    section === 'morning' ? setMorning(list) : setEvening(list)
    persistSettings(newM, newE)
  }

  function handleTheme(t: Theme) {
    setThemeState(t)
    setTheme(t)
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 18px', marginBottom: 32 }}>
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
                  autoFocus
                  value={displayName}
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
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 28 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 16 }}>appearance</div>

            {/* Mode */}
            <div style={{ display: 'flex', gap: 4, background: 'rgba(var(--rc),0.07)', borderRadius: 12, padding: 4 }}>
              {(['system', 'light', 'dark'] as Theme[]).map(t => (
                <button key={t} onClick={() => handleTheme(t)} style={segBtn(theme === t)}>
                  {t === 'system' ? 'auto' : t}
                </button>
              ))}
            </div>
          </div>

          {/* ── Low energy mode ── */}
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>low energy mode</div>
              {/* Toggle switch */}
              <button
                onClick={() => toggleHardDay(!hardDayOn)}
                style={{
                  width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', flexShrink: 0,
                  background: hardDayOn ? 'var(--rose)' : 'rgba(var(--rc),0.15)',
                  position: 'relative', transition: 'background 0.2s',
                }}
              >
                <div style={{
                  position: 'absolute', top: 3, left: hardDayOn ? 21 : 3,
                  width: 18, height: 18, borderRadius: '50%',
                  background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.18)',
                  transition: 'left 0.2s',
                }} />
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.7, margin: 0 }}>
              when on, haven simplifies your day — showing just <strong style={{ color: 'var(--plum)', fontWeight: 500 }}>one priority</strong> and <strong style={{ color: 'var(--plum)', fontWeight: 500 }}>one habit</strong>, and generating a <strong style={{ color: 'var(--plum)', fontWeight: 500 }}>gentler schedule</strong> when you use plan my day.
            </p>
            <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.7, margin: '8px 0 0', opacity: 0.8 }}>
              it turns on automatically when you log a rough night, record low energy, or haven&apos;t opened the app in a couple of days. use this toggle to turn it off if today has picked up, or to turn it on when you need a lighter load. resets each day.
            </p>
            {hardDayOn && (
              <div style={{ marginTop: 12, fontSize: 11, fontStyle: 'italic', fontFamily: 'Cormorant Garamond, serif', color: 'var(--rose)', opacity: 0.85 }}>
                low energy mode is on for today — be gentle with yourself.
              </div>
            )}
          </div>

          {/* ── Rituals ── */}
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 18 }}>rituals</div>

          <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.6, marginBottom: 22, opacity: 0.8 }}>
            changes take effect immediately. your routine loads fresh each day, ready to check off.
          </p>

          <RoutineSection
            title="morning routine" cards={morning}
            onAdd={() => setRoutineModal({ type: 'add', section: 'morning' })}
            onEdit={card => setRoutineModal({ type: 'edit', section: 'morning', card })}
            onDelete={id => handleRoutineDelete('morning', id)}
            onReorder={(f, t) => handleRoutineReorder('morning', f, t)}
          />
          <RoutineSection
            title="evening routine" cards={evening}
            onAdd={() => setRoutineModal({ type: 'add', section: 'evening' })}
            onEdit={card => setRoutineModal({ type: 'edit', section: 'evening', card })}
            onDelete={id => handleRoutineDelete('evening', id)}
            onReorder={(f, t) => handleRoutineReorder('evening', f, t)}
          />

          {/* ── Schedule settings ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 16px' }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.7 }}>
                <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
              </svg>
              <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1 }}>woke up today</span>
              <input
                type="time"
                value={todayWake ? (toPickerTime(todayWake) ?? '') : ''}
                onChange={e => {
                  const val = fromPickerTime(e.target.value)
                  setTodayWake(val)
                  if (sbRef.current && uidRef.current) {
                    sbRef.current.from('schedules').upsert(
                      { user_id: uidRef.current, date: TODAY, wake_time: val },
                      { onConflict: 'user_id,date' }
                    ).then(() => {})
                  }
                }}
                style={{ background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 16, color: todayWake ? 'var(--plum)' : 'var(--soft)', outline: 'none', fontFamily: 'DM Sans,sans-serif', flexShrink: 0 }}
              />
            </div>
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.7 }}>
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
              <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1 }}>evening starts at</span>
              <input
                type="time"
                defaultValue={toPickerTime(minutesToTime(eveningCutoff))}
                key={eveningCutoff}
                onBlur={e => {
                  const mins = timeToMinutes(fromPickerTime(e.target.value))
                  if (mins !== null) { setEveningCutoff(mins); persistSettings(morning, evening, mins) }
                }}
                style={{ background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans,sans-serif', flexShrink: 0 }}
              />
            </div>
          </div>

        </main>
      </div>
      <BottomNav />

      {routineModal && (
        <RoutineCardModal modal={routineModal} onClose={() => setRoutineModal(null)} onSave={handleRoutineSave} />
      )}

      {showAvatarPicker && (
        <BottomModal
          title="your avatar"
          onClose={() => setShowAvatarPicker(false)}
          onSave={saveAvatar}
        >
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>color</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {AVATAR_GRADIENTS.map((grad, i) => (
                <button
                  key={i}
                  onClick={() => setAvatarGradientDraft(i)}
                  style={{
                    width: 34, height: 34, borderRadius: '50%', background: grad, border: 'none',
                    cursor: 'pointer', flexShrink: 0,
                    outline: i === avatarGradientDraft ? '2.5px solid var(--plum)' : '2.5px solid transparent',
                    outlineOffset: 2, transition: 'outline-color 0.15s',
                  }}
                />
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>icon</div>
            <IconPicker selected={avatarIconDraft ?? -1} onSelect={idx => setAvatarIconDraft(idx)} />
            <button
              onClick={() => setAvatarIconDraft(null)}
              style={{
                marginTop: 10, padding: '7px 14px', background: 'none',
                border: `1px solid ${avatarIconDraft === null ? 'var(--plum)' : 'var(--line)'}`,
                borderRadius: 10, fontSize: 11, color: avatarIconDraft === null ? 'var(--plum)' : 'var(--soft)',
                cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: avatarIconDraft === null ? 600 : 400,
                transition: 'all 0.15s',
              }}
            >
              use initial ({displayName ? displayName.charAt(0).toUpperCase() : '?'})
            </button>
          </div>
        </BottomModal>
      )}
    </>
  )
}
