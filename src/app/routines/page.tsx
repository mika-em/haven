'use client'

import { useEffect, useRef, useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import {
  type Card,
  formatDur, formatTimeDisplay, toPickerTime, fromPickerTime,
  insertCardSorted, minutesToTime, timeToMinutes, localDateStr,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE,
  readRoutines, saveRoutines,
} from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

const TODAY = localDateStr()

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

type CardModal =
  | { type: 'add'; section: 'morning' | 'evening' }
  | { type: 'edit'; section: 'morning' | 'evening'; card: Card }
  | null

// ── Card editor modal ─────────────────────────────────────────────────────────

function CardEditorModal({ modal, onClose, onSave }: {
  modal: CardModal
  onClose: () => void
  onSave: (section: 'morning' | 'evening', card: Omit<Card, 'done' | 'id'> & { id?: string }) => void
}) {
  const existing: Card | null = modal?.type === 'edit' ? modal.card : null

  const [iconIdx,      setIconIdx]      = useState<number>(existing?.iconIdx ?? 0)
  const [time,         setTime]         = useState<string>(existing ? (toPickerTime(existing.time) ?? '') : '')
  const [dur,          setDur]          = useState<number>(existing?.dur ?? 0)
  const [label,        setLabel]        = useState<string>(existing?.label ?? '')
  const [note,         setNote]         = useState<string>(existing?.note ?? '')
  const [affirmation,  setAffirmation]  = useState<string>(existing?.affirmation ?? '')
  const [errors,       setErrors]       = useState<Partial<Record<'label', string>>>({})

  if (!modal) return null
  const m = modal  // captured as non-null for closures

  const fieldStyle: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  function handleSave() {
    if (!label.trim()) { setErrors({ label: 'task name is required' }); return }
    onSave(m.section, {
      ...(existing ? { id: existing.id } : {}),
      iconIdx,
      time:        time ? fromPickerTime(time) : 'after',
      dur,
      label:       label.trim(),
      note:        note.trim(),
      affirmation: affirmation.trim() || undefined,
      tip:         '',
      highlight:   existing?.highlight ?? false,
      routine:     true,
    })
  }

  return (
    <BottomModal
      title={existing ? 'edit routine step' : 'add routine step'}
      onClose={onClose}
      onSave={handleSave}
      saveDisabled={!label.trim()}
    >
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>time (optional)</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="time" value={time} onChange={e => setTime(e.target.value)}
            autoCapitalize="none" enterKeyHint="next"
            style={{ ...fieldStyle, flex: 1 }}
            placeholder="leave blank for 'after previous'"
          />
          {time && (
            <button
              onClick={() => setTime('')}
              style={{ flexShrink: 0, background: 'none', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 11, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', whiteSpace: 'nowrap' }}
            >
              clear
            </button>
          )}
        </div>
        <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>
          leave blank to flow after the previous step
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>duration (minutes)</div>
        <input
          type="text" inputMode="numeric" pattern="[0-9]*" value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))}
          autoCapitalize="none" enterKeyHint="next"
          placeholder="e.g. 20" style={fieldStyle}
        />
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>
          step name *
        </div>
        <input
          value={label} onChange={e => { setLabel(e.target.value); setErrors({}) }}
          placeholder="e.g. five minutes of stillness"
          autoFocus={!existing} autoCapitalize="none" enterKeyHint="next"
          style={{ ...fieldStyle, borderColor: errors.label ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }}
        />
        {errors.label && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{errors.label}</div>}
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>note</div>
        <textarea
          value={note} onChange={e => setNote(e.target.value)}
          placeholder="optional reminder or intention"
          autoCapitalize="none" enterKeyHint="next"
          rows={2}
          style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties}
        />
      </div>

      <div style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>affirmation (optional)</div>
        <input
          value={affirmation} onChange={e => setAffirmation(e.target.value)}
          placeholder="e.g. I show up for myself every day"
          autoCapitalize="sentences" enterKeyHint="done"
          style={fieldStyle}
        />
        <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>
          shown as a gentle reminder on this card during your routine
        </div>
      </div>
    </BottomModal>
  )
}

// ── Routine section ───────────────────────────────────────────────────────────

function RoutineSection({ title, cards, onAdd, onEdit, onDelete, onReorder }: {
  title: string
  cards: Card[]
  onAdd: () => void
  onEdit: (card: Card) => void
  onDelete: (id: string) => void
  onReorder: (from: number, to: number) => void
}) {
  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>
          {title}
        </span>
        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
      </div>

      {cards.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', marginBottom: 10, opacity: 0.7 }}>
          no steps yet
        </p>
      )}

      {cards.map((card, i) => {
        const ic = ICONS[card.iconIdx] ?? ICONS[0]
        return (
          <div key={card.id} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'var(--glass)', backdropFilter: 'blur(12px)',
            border: 'none', borderRadius: 14,
            padding: '11px 14px', marginBottom: 6,
          }}>
            {/* Time */}
            <div style={{ minWidth: 44, textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>
                {formatTimeDisplay(card.time)}
              </div>
              {card.dur > 0 && (
                <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>
                  {formatDur(card.dur)}
                </div>
              )}
            </div>

            {/* Icon */}
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
            </div>

            {/* Content */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3 }}>{card.label}</div>
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1, lineHeight: 1.4 }}>{card.note}</div>}
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              {i > 0 && (
                <button onClick={() => onReorder(i, i - 1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  ↑
                </button>
              )}
              {i < cards.length - 1 && (
                <button onClick={() => onReorder(i, i + 1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  ↓
                </button>
              )}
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

      <button
        onClick={onAdd}
        style={{
          width: '100%', padding: 9, borderRadius: 12,
          border: '1.5px dashed rgba(var(--rc),0.2)',
          background: 'transparent', fontFamily: 'DM Sans, sans-serif',
          fontSize: 11, fontWeight: 500, color: 'var(--soft)',
          cursor: 'pointer', marginTop: 4,
        }}
      >
        + add step
      </button>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function RoutinesPage() {
  const [morning,       setMorning]       = useState<Card[]>(DEFAULT_MORNING_ROUTINE)
  const [evening,       setEvening]       = useState<Card[]>(DEFAULT_EVENING_ROUTINE)
  const [modal,         setModal]         = useState<CardModal>(null)
  const [saved,         setSaved]         = useState(false)
  const [loaded,        setLoaded]        = useState(false)
  const [todayWake,     setTodayWake]     = useState('')
  const [eveningCutoff, setEveningCutoff] = useState(1320)
  const sbRef  = useRef<SupabaseClient | null>(null)
  const uidRef = useRef<string | null>(null)

  useEffect(() => {
    const { morning: m, evening: e } = readRoutines()
    setMorning(m)
    setEvening(e)

    async function loadFromSupabase() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb
      uidRef.current = user.id

      const [{ data }, { data: sched }] = await Promise.all([
        sb.from('user_settings')
          .select('morning_routine, evening_routine, evening_cutoff')
          .eq('user_id', user.id)
          .maybeSingle(),
        sb.from('schedules')
          .select('wake_time')
          .eq('user_id', user.id)
          .eq('date', TODAY)
          .maybeSingle(),
      ])

      if (data) {
        if (Array.isArray(data.morning_routine) && data.morning_routine.length) {
          setMorning(data.morning_routine as Card[])
          saveRoutines(data.morning_routine as Card[], (data.evening_routine ?? []) as Card[])
        }
        if (Array.isArray(data.evening_routine) && data.evening_routine.length) {
          setEvening(data.evening_routine as Card[])
        }
        if (typeof data.evening_cutoff === 'number') setEveningCutoff(data.evening_cutoff)
      }
      if (sched?.wake_time) setTodayWake(toPickerTime(sched.wake_time) ?? '')

      setLoaded(true)
    }
    loadFromSupabase()
  }, [])

  function getList(section: 'morning' | 'evening') {
    return section === 'morning' ? morning : evening
  }
  function setList(section: 'morning' | 'evening', cards: Card[]) {
    if (section === 'morning') setMorning(cards)
    else setEvening(cards)
  }

  function handleSave(section: 'morning' | 'evening', data: Omit<Card, 'done' | 'id'> & { id?: string }) {
    const list = getList(section)
    let updated: Card[]
    if (data.id) {
      updated = list.map(c => c.id === data.id ? { ...c, ...data, id: c.id, done: false } : c)
    } else {
      const newCard: Card = { ...data, id: uid(), done: false, routine: true }
      updated = insertCardSorted(list, newCard)
    }
    setList(section, updated)
    setModal(null)
    persist(section === 'morning' ? updated : morning, section === 'evening' ? updated : evening)
  }

  function handleDelete(section: 'morning' | 'evening', id: string) {
    const updated = getList(section).filter(c => c.id !== id)
    setList(section, updated)
    persist(section === 'morning' ? updated : morning, section === 'evening' ? updated : evening)
  }

  function handleReorder(section: 'morning' | 'evening', from: number, to: number) {
    const list = [...getList(section)]
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    setList(section, list)
    persist(section === 'morning' ? list : morning, section === 'evening' ? list : evening)
  }

  async function saveWakeTime(val: string) {
    setTodayWake(val)
    if (!sbRef.current || !uidRef.current) return
    const time = val ? fromPickerTime(val) : null
    await sbRef.current.from('schedules').upsert(
      { user_id: uidRef.current, date: TODAY, wake_time: time, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,date' }
    )
    flashSaved()
  }

  async function saveEveningCutoff(val: string) {
    const mins = val ? timeToMinutes(fromPickerTime(val)) : null
    if (mins === null) return
    setEveningCutoff(mins)
    if (!sbRef.current || !uidRef.current) return
    await sbRef.current.from('user_settings').upsert(
      { user_id: uidRef.current, evening_cutoff: mins, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    )
    flashSaved()
  }

  function flashSaved() {
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
  }

  function persist(m: Card[], e: Card[]) {
    saveRoutines(m, e)
    if (sbRef.current && uidRef.current) {
      sbRef.current.from('user_settings').upsert({
        user_id: uidRef.current,
        morning_routine: m,
        evening_routine: e,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
    }
    flashSaved()
  }

  return (
    <>
      <TopNav />
      <div className="bg-haven min-h-screen pb-28">
        <main style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

          {/* Back + saved */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <a href="/profile" style={{ display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none', color: 'var(--soft)', fontSize: 13 }}>
              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              back
            </a>
            <span style={{ fontSize: 11, color: 'var(--sage-d)', fontWeight: 500, opacity: saved ? 1 : 0, transition: 'opacity 0.3s' }}>saved ✦</span>
          </div>

          {/* ── Schedule ── */}
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 28 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 16 }}>schedule</div>

            {/* Wake time */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)' }}>wake time</div>
                <div style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.7, marginTop: 2 }}>used to anchor your morning schedule</div>
              </div>
              <input
                type="time" value={todayWake}
                onChange={e => saveWakeTime(e.target.value)}
                style={{ background: 'rgba(var(--rc),0.07)', border: 'none', borderRadius: 10, padding: '7px 10px', fontSize: 13, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', outline: 'none', WebkitAppearance: 'none', appearance: 'none' }}
              />
            </div>

            {/* Evening cutoff */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)' }}>evening starts at</div>
                <div style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.7, marginTop: 2 }}>schedule items after this are evening</div>
              </div>
              <input
                type="time" value={minutesToTime(eveningCutoff)}
                onChange={e => saveEveningCutoff(e.target.value)}
                style={{ background: 'rgba(var(--rc),0.07)', border: 'none', borderRadius: 10, padding: '7px 10px', fontSize: 13, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', outline: 'none', WebkitAppearance: 'none', appearance: 'none' }}
              />
            </div>
          </div>

          {!loaded && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[1, 2].map(i => (
                <SkeletonCard key={i}>
                  <Skeleton height={11} width="30%" style={{ marginBottom: 12 }} />
                  {[1, 2, 3].map(j => <Skeleton key={j} height={44} style={{ marginBottom: 6, borderRadius: 12 }} />)}
                </SkeletonCard>
              ))}
            </div>
          )}

          {loaded && <>
            <RoutineSection
              title="morning routine"
              cards={morning}
              onAdd={() => setModal({ type: 'add', section: 'morning' })}
              onEdit={card => setModal({ type: 'edit', section: 'morning', card })}
              onDelete={id => handleDelete('morning', id)}
              onReorder={(from, to) => handleReorder('morning', from, to)}
            />
            <RoutineSection
              title="evening routine"
              cards={evening}
              onAdd={() => setModal({ type: 'add', section: 'evening' })}
              onEdit={card => setModal({ type: 'edit', section: 'evening', card })}
              onDelete={id => handleDelete('evening', id)}
              onReorder={(from, to) => handleReorder('evening', from, to)}
            />
          </>}

        </main>
      </div>

      <BottomNav />

      {modal && (
        <CardEditorModal modal={modal} onClose={() => setModal(null)} onSave={handleSave} />
      )}
    </>
  )
}
