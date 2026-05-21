'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import {
  type Card,
  formatDur, formatTimeDisplay, toPickerTime, fromPickerTime,
  insertCardSorted, parseDur,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE,
  saveRoutines, markOnboarded,
} from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

// ── Habit types & defaults ────────────────────────────────────────────────────

interface Habit { id: string; iconIdx: number; name: string; streak: number; done: boolean }

const DEFAULT_HABITS: Habit[] = [
  { id: 'h1', iconIdx: 6, name: 'hydrate',     streak: 0, done: false },
  { id: 'h2', iconIdx: 4, name: 'move',         streak: 0, done: false },
  { id: 'h3', iconIdx: 3, name: 'skincare',     streak: 0, done: false },
  { id: 'h4', iconIdx: 0, name: 'sleep by 10', streak: 0, done: false },
  { id: 'h5', iconIdx: 1, name: 'gratitude',    streak: 0, done: false },
  { id: 'h6', iconIdx: 7, name: 'stillness',    streak: 0, done: false },
]

type HabitModal = { habit?: Habit } | null

// ── Habit editor list ─────────────────────────────────────────────────────────

function HabitEditorList({ habits, onAdd, onEdit, onDelete }: {
  habits: Habit[]
  onAdd: () => void
  onEdit: (h: Habit) => void
  onDelete: (id: string) => void
}) {
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        {habits.map(h => {
          const ic = ICONS[h.iconIdx] ?? ICONS[0]
          return (
            <div key={h.id} style={{
              background: 'var(--glass)', backdropFilter: 'blur(12px)',
              border: 'none', borderRadius: 16,
              padding: 14, position: 'relative',
            }}>
              {/* Edit / delete */}
              <div style={{ position: 'absolute', top: 7, right: 7, display: 'flex', gap: 4 }}>
                <button onClick={() => onEdit(h)} style={{ width: 22, height: 22, borderRadius: 7, border: 'none', background: 'rgba(168,184,208,0.35)', color: 'var(--mauve)', cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button onClick={() => onDelete(h.id)} style={{ width: 22, height: 22, borderRadius: 7, border: 'none', background: 'rgba(196,120,128,0.15)', color: 'var(--rose)', cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
              {/* Icon */}
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
                <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
              </div>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--plum)', paddingRight: 4 }}>{h.name}</div>
            </div>
          )
        })}
      </div>
      <button
        onClick={onAdd}
        style={{ width: '100%', padding: 9, borderRadius: 12, border: '1.5px dashed rgba(196,120,128,0.2)', background: 'transparent', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer' }}
      >
        + add habit
      </button>
    </div>
  )
}

type CardModal =
  | { type: 'add'; section: 'morning' | 'evening' }
  | { type: 'edit'; section: 'morning' | 'evening'; card: Card }
  | null

// ── Mini card editor (reused from routines) ───────────────────────────────────

function CardEditorModal({ modal, onClose, onSave }: {
  modal: CardModal
  onClose: () => void
  onSave: (section: 'morning' | 'evening', card: Omit<Card, 'done' | 'id'> & { id?: string }) => void
}) {
  const existing: Card | null = modal?.type === 'edit' ? modal.card : null
  const [iconIdx, setIconIdx] = useState<number>(existing?.iconIdx ?? 0)
  const [time,    setTime]    = useState<string>(existing ? (toPickerTime(existing.time) ?? '') : '')
  const [dur,     setDur]     = useState<number>(existing?.dur ?? 0)
  const [label,   setLabel]   = useState<string>(existing?.label ?? '')
  const [note,    setNote]    = useState<string>(existing?.note ?? '')

  if (!modal) return null
  const m = modal  // captured as non-null for closures

  const fs: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  function handleSave() {
    if (!label.trim()) return
    onSave(m.section, {
      ...(existing ? { id: existing.id } : {}),
      iconIdx, time: time ? fromPickerTime(time) : 'after',
      dur, label: label.trim(), note: note.trim(), tip: '',
      highlight: false, routine: true,
    })
  }

  return (
    <BottomModal
      title={existing ? 'edit step' : 'add step'}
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
        <input type="time" value={time} onChange={e => setTime(e.target.value)} autoCapitalize="none" autoCorrect="off" enterKeyHint="next" style={fs} />
        <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>leave blank to flow after previous step</div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>duration (minutes)</div>
        <input type="text" inputMode="numeric" pattern="[0-9]*" value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))} placeholder="e.g. 20" autoCapitalize="none" autoCorrect="off" enterKeyHint="next" style={fs} />
      </div>
      <div style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step name *</div>
        <input value={label} onChange={e => setLabel(e.target.value)} placeholder="what are you doing?" autoFocus={!existing} autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" style={fs} />
      </div>
      <div style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>note</div>
        <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="optional reminder" autoCapitalize="none" enterKeyHint="done" rows={2} style={{ ...fs, resize: 'none' } as React.CSSProperties} />
      </div>
    </BottomModal>
  )
}

// ── Inline routine card list ──────────────────────────────────────────────────

function RoutineList({ cards, onAdd, onEdit, onDelete }: {
  cards: Card[]
  onAdd: () => void
  onEdit: (card: Card) => void
  onDelete: (id: string) => void
}) {
  return (
    <div>
      {cards.map(card => {
        const ic = ICONS[card.iconIdx] ?? ICONS[0]
        return (
          <div key={card.id} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'var(--glass)', backdropFilter: 'blur(12px)',
            border: 'none', borderRadius: 14,
            padding: '11px 14px', marginBottom: 6,
          }}>
            <div style={{ minWidth: 40, textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>{formatTimeDisplay(card.time)}</div>
              {card.dur > 0 && <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>{formatDur(card.dur)}</div>}
            </div>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)' }}>{card.label}</div>
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1 }}>{card.note}</div>}
            </div>
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button onClick={() => onEdit(card)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button onClick={() => onDelete(card.id)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(196,120,128,0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
          border: '1.5px dashed rgba(196,120,128,0.2)',
          background: 'transparent', fontFamily: 'DM Sans, sans-serif',
          fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', marginTop: 4,
        }}
      >
        + add step
      </button>
    </div>
  )
}

// ── Steps ─────────────────────────────────────────────────────────────────────

function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 36 }}>
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} style={{
          width: i === step ? 16 : 6, height: 6, borderRadius: 3,
          background: i === step ? 'var(--rose)' : 'rgba(196,120,128,0.2)',
          transition: 'all 0.3s',
        }} />
      ))}
    </div>
  )
}

const FEATURES = [
  {
    icon: '☀',
    title: 'today',
    desc: 'your daily schedule, top 3 priorities, and quick tasks — all in one place.',
  },
  {
    icon: '✦',
    title: 'routines',
    desc: 'morning and evening rituals that load fresh every day, ready to check off.',
  },
  {
    icon: '◎',
    title: 'move',
    desc: 'daily habits, weekly workouts, and body awareness — track what matters.',
  },
  {
    icon: '↗',
    title: 'grow',
    desc: 'intentions, things you\'re learning, small wins, and a reading list.',
  },
]

// ── Page ──────────────────────────────────────────────────────────────────────

export default function OnboardingPage() {
  const router = useRouter()
  // steps: 0=welcome preview, 1=morning, 2=evening, 3=habits
  const [step, setStep]       = useState(0)
  const [morning, setMorning] = useState<Card[]>(DEFAULT_MORNING_ROUTINE.map(c => ({ ...c })))
  const [evening, setEvening] = useState<Card[]>(DEFAULT_EVENING_ROUTINE.map(c => ({ ...c })))
  const [habits, setHabits]   = useState<Habit[]>(DEFAULT_HABITS.map(h => ({ ...h })))
  const [modal, setModal]     = useState<CardModal>(null)
  const [habitModal, setHabitModal]   = useState<HabitModal>(null)
  const [habitName, setHabitName]     = useState('')
  const [habitIcon, setHabitIcon]     = useState(0)

  function getList(section: 'morning' | 'evening') {
    return section === 'morning' ? morning : evening
  }
  function setList(section: 'morning' | 'evening', cards: Card[]) {
    if (section === 'morning') setMorning(cards)
    else setEvening(cards)
  }

  function handleCardSave(section: 'morning' | 'evening', data: Omit<Card, 'done' | 'id'> & { id?: string }) {
    const list = getList(section)
    let updated: Card[]
    if (data.id) {
      updated = list.map(c => c.id === data.id ? { ...c, ...data, id: c.id, done: false } : c)
    } else {
      updated = insertCardSorted(list, { ...data, id: uid(), done: false, routine: true })
    }
    setList(section, updated)
    setModal(null)
  }

  function handleDelete(section: 'morning' | 'evening', id: string) {
    setList(section, getList(section).filter(c => c.id !== id))
  }

  function openHabitModal(h?: Habit) {
    setHabitName(h?.name ?? '')
    setHabitIcon(h?.iconIdx ?? 0)
    setHabitModal(h ? { habit: h } : {})
  }

  function saveHabit() {
    if (!habitName.trim()) return
    if (habitModal?.habit) {
      setHabits(prev => prev.map(h => h.id === habitModal.habit!.id ? { ...h, name: habitName.trim(), iconIdx: habitIcon } : h))
    } else {
      setHabits(prev => [...prev, { id: uid(), iconIdx: habitIcon, name: habitName.trim(), streak: 0, done: false }])
    }
    setHabitModal(null)
  }

  async function finish() {
    saveRoutines(morning, evening)
    markOnboarded()

    // Save habits to localStorage as fallback
    try {
      const raw = localStorage.getItem('haven_v4')
      const existing = raw ? JSON.parse(raw) : {}
      localStorage.setItem('haven_v4', JSON.stringify({ ...existing, habits }))
    } catch {}

    // Save to Supabase if authenticated
    const sb = tryCreateClient()
    if (sb) {
      const { data: { user } } = await sb.auth.getUser()
      if (user) {
        // Persist routines so today/page doesn't overwrite them from stale Supabase data
        await sb.from('user_settings').upsert({
          user_id: user.id,
          morning_routine: morning,
          evening_routine: evening,
          onboarded: true,
        }, { onConflict: 'user_id' })

        await sb.from('habit_completions').delete().eq('user_id', user.id)
        await sb.from('habits').delete().eq('user_id', user.id)
        if (habits.length) {
          await sb.from('habits').insert(
            habits.map(h => ({ user_id: user.id, name: h.name, icon: String(h.iconIdx), streak: 0 }))
          )
        }
      }
    }

    router.replace('/today')
  }

  const btnPrimary: React.CSSProperties = {
    width: '100%', padding: '14px', borderRadius: 16, border: 'none',
    background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
    color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15,
    fontWeight: 600, cursor: 'pointer',
  }
  const btnGhost: React.CSSProperties = {
    background: 'none', border: 'none', fontSize: 12,
    color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
    marginTop: 12,
  }

  return (
    <>
      <style>{`@keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }`}</style>
      <div
        className="bg-haven"
        style={{
          minHeight: '100dvh',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: step === 0 ? 'center' : 'flex-start',
          padding: `calc(env(safe-area-inset-top, 0px) + 40px) 24px calc(env(safe-area-inset-bottom, 0px) + 48px)`,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ width: '100%', maxWidth: 390 }}>

          {/* ── Step 0: Welcome + feature preview ── */}
          {step === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ textAlign: 'center', marginBottom: 28 }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 44, color: 'var(--mauve)', fontWeight: 300, lineHeight: 1, marginBottom: 10 }}>
                  haven <span style={{ fontStyle: 'normal', fontSize: 22 }}>✦</span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.65, maxWidth: 280, margin: '0 auto' }}>
                  a quiet place to organise your day, build your routines, and grow — without the noise.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 28 }}>
                {FEATURES.map(f => (
                  <div key={f.title} style={{ display: 'flex', alignItems: 'flex-start', gap: 14, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '14px 16px' }}>
                    <div style={{ fontSize: 18, lineHeight: 1, marginTop: 1, flexShrink: 0, width: 24, textAlign: 'center', color: 'var(--rose)' }}>{f.icon}</div>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--plum)', letterSpacing: '0.3px', marginBottom: 2 }}>{f.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.5 }}>{f.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <button onClick={() => setStep(1)} style={btnPrimary}>set up my haven →</button>
              <button onClick={finish} style={btnGhost}>skip setup, explore first</button>
            </div>
          )}

          {/* ── Step 1: Morning routine ── */}
          {step === 1 && (
            <div>
              <StepDots step={0} total={3} />
              <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step 1 of 3</p>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 30, color: 'var(--plum)', fontWeight: 300, marginBottom: 8 }}>
                morning routine
              </h2>
              <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.6, marginBottom: 20 }}>
                the first things you do each day. these load fresh every morning, ready to check off. edit or remove anything that doesn&apos;t fit.
              </p>
              <RoutineList
                cards={morning}
                onAdd={() => setModal({ type: 'add', section: 'morning' })}
                onEdit={card => setModal({ type: 'edit', section: 'morning', card })}
                onDelete={id => handleDelete('morning', id)}
              />
              <div style={{ marginTop: 24 }}>
                <button onClick={() => setStep(2)} style={btnPrimary}>continue →</button>
              </div>
            </div>
          )}

          {/* ── Step 2: Evening routine ── */}
          {step === 2 && (
            <div>
              <StepDots step={1} total={3} />
              <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step 2 of 3</p>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 30, color: 'var(--plum)', fontWeight: 300, marginBottom: 8 }}>
                evening routine
              </h2>
              <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.6, marginBottom: 20 }}>
                your wind-down ritual. haven will start your evening section at 9:30 pm by default — you can change that anytime in settings.
              </p>
              <RoutineList
                cards={evening}
                onAdd={() => setModal({ type: 'add', section: 'evening' })}
                onEdit={card => setModal({ type: 'edit', section: 'evening', card })}
                onDelete={id => handleDelete('evening', id)}
              />
              <div style={{ marginTop: 24 }}>
                <button onClick={() => setStep(3)} style={btnPrimary}>continue →</button>
                <div style={{ textAlign: 'center' }}>
                  <button onClick={() => setStep(1)} style={btnGhost}>← back</button>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 3: Daily habits ── */}
          {step === 3 && (
            <div>
              <StepDots step={2} total={3} />
              <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step 3 of 3</p>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 30, color: 'var(--plum)', fontWeight: 300, marginBottom: 8 }}>
                daily habits
              </h2>
              <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.6, marginBottom: 20 }}>
                small things you want to show up for every day. you can add, remove, and rename these anytime from the move tab.
              </p>
              <HabitEditorList
                habits={habits}
                onAdd={() => openHabitModal()}
                onEdit={openHabitModal}
                onDelete={id => setHabits(prev => prev.filter(h => h.id !== id))}
              />
              <div style={{ marginTop: 24 }}>
                <button onClick={finish} style={btnPrimary}>finish &amp; start my day ✦</button>
                <div style={{ textAlign: 'center' }}>
                  <button onClick={() => setStep(2)} style={btnGhost}>← back</button>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {modal && (
        <CardEditorModal modal={modal} onClose={() => setModal(null)} onSave={handleCardSave} />
      )}

      {habitModal !== null && (
        <BottomModal
          title={habitModal.habit ? 'edit habit' : 'new habit'}
          onClose={() => setHabitModal(null)}
          onSave={saveHabit}
          saveDisabled={!habitName.trim()}
        >
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
            <IconPicker selected={habitIcon} onSelect={setHabitIcon} />
          </div>
          <div style={{ marginBottom: 4 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>name</div>
            <input
              value={habitName}
              onChange={e => setHabitName(e.target.value)}
              placeholder="e.g. drink water"
              autoFocus
              autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done"
              onKeyDown={e => { if (e.key === 'Enter') saveHabit() }}
              style={{ width: '100%', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
            />
          </div>
        </BottomModal>
      )}
    </>
  )
}
