'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'
import { DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE, localDateStr } from '@/lib/schedule'
import { FullScreenFlow, type FlowStep } from '@/components/ui/FullScreenFlow'
import { ICONS } from '@/lib/icons'

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

// ── Tiny icon bubble ──────────────────────────────────────────────────────────
function Bubble({
  idx, size = 28, selected, onClick,
}: { idx: number; size?: number; selected?: boolean; onClick?: () => void }) {
  const ic = ICONS[idx] ?? ICONS[0]
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: size, height: size, borderRadius: '50%',
        background: ic.bg,
        border: selected ? '2px solid var(--mauve)' : '2px solid transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: onClick ? 'pointer' : 'default',
        flexShrink: 0, transition: 'border-color 0.15s', padding: 0,
      }}
    >
      <svg
        viewBox="0 0 24 24" width={size * 0.46} height={size * 0.46}
        fill="none" stroke={ic.stroke} strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: ic.path }}
      />
    </button>
  )
}

// ── Step 1: Welcome ───────────────────────────────────────────────────────────
function WelcomeStep() {
  return (
    <div style={{ textAlign: 'center' }}>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 52, color: 'var(--mauve)', fontWeight: 300,
        marginBottom: 6, lineHeight: 1,
      }}>haven</p>
      <p style={{
        fontSize: 11, color: 'var(--soft)', letterSpacing: '1.5px',
        textTransform: 'uppercase', marginBottom: 44,
      }}>your gentle daily companion</p>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 24, color: 'var(--plum)', fontWeight: 300,
        lineHeight: 1.55, marginBottom: 20,
      }}>let&apos;s make haven feel like yours.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.85 }}>
        a few gentle questions — your rhythms, habits, and what you&apos;re working toward right now.
      </p>
    </div>
  )
}

// ── Step 2: Name ──────────────────────────────────────────────────────────────
function NameStep({ name, onChange }: { name: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>what should we call you?</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        this is how haven will greet you each morning.
      </p>
      <input
        type="text"
        value={name}
        onChange={e => onChange(e.target.value)}
        placeholder="your name"
        autoFocus
        style={{
          width: '100%', padding: '14px 16px',
          borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
          background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
          fontFamily: 'DM Sans, sans-serif', fontSize: 16,
          outline: 'none', boxSizing: 'border-box',
        }}
      />
      <p style={{ fontSize: 11, color: 'var(--soft)', marginTop: 10, opacity: 0.7 }}>
        optional — you can add this anytime from profile
      </p>
    </div>
  )
}

// ── Step 3: Day shape ─────────────────────────────────────────────────────────
const WAKE_PRESETS = [
  { label: '5 am',    value: '5:00'  },
  { label: '5:30 am', value: '5:30'  },
  { label: '6 am',    value: '6:00'  },
  { label: '6:30 am', value: '6:30'  },
  { label: '7 am',    value: '7:00'  },
  { label: '7:30 am', value: '7:30'  },
  { label: '8 am',    value: '8:00'  },
  { label: '8:30 am', value: '8:30'  },
  { label: '9 am',    value: '9:00'  },
]

const CUTOFF_PRESETS = [
  { label: '8:30 pm', value: 1230 },
  { label: '9 pm',    value: 1260 },
  { label: '9:30 pm', value: 1290 },
  { label: '10 pm',   value: 1320 },
  { label: '10:30 pm',value: 1350 },
  { label: '11 pm',   value: 1380 },
]

function ChipRow({ presets, active, onSelect }: {
  presets: { label: string; value: string | number }[]
  active: string | number
  onSelect: (v: string | number) => void
}) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {presets.map(p => (
        <button
          key={String(p.value)}
          type="button"
          onClick={() => onSelect(p.value)}
          style={{
            padding: '8px 14px', borderRadius: 20, border: 'none',
            background: active === p.value
              ? 'linear-gradient(135deg, var(--rose), var(--mauve))'
              : 'rgba(var(--rc),0.1)',
            color: active === p.value ? 'white' : 'var(--soft)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 13,
            cursor: 'pointer', transition: 'all 0.15s',
          }}
        >{p.label}</button>
      ))}
    </div>
  )
}

function DayStep({
  wakeTime, setWakeTime, eveningCutoff, setEveningCutoff,
}: {
  wakeTime: string; setWakeTime: (v: string) => void
  eveningCutoff: number; setEveningCutoff: (v: number) => void
}) {
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>your day&apos;s shape.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        when it begins and when you wind down.
      </p>
      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>
        i wake up at
      </p>
      <div style={{ marginBottom: 28 }}>
        <ChipRow presets={WAKE_PRESETS} active={wakeTime} onSelect={v => setWakeTime(v as string)} />
      </div>
      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>
        i wind down around
      </p>
      <ChipRow presets={CUTOFF_PRESETS} active={eveningCutoff} onSelect={v => setEveningCutoff(v as number)} />
    </div>
  )
}

// ── Steps 4 & 5: Routines ─────────────────────────────────────────────────────
function RoutineStep({
  which, items, enabled, setEnabled,
}: {
  which: 'morning' | 'evening'
  items: typeof DEFAULT_MORNING_ROUTINE
  enabled: boolean[]
  setEnabled: (v: boolean[]) => void
}) {
  function toggle(i: number) {
    const next = [...enabled]
    next[i] = !next[i]
    setEnabled(next)
  }

  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>your {which} rhythm.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 22 }}>
        toggle off anything that doesn&apos;t fit right now. you can always adjust from settings.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((card, i) => (
          <button
            key={card.id}
            type="button"
            onClick={() => toggle(i)}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '12px 14px', borderRadius: 14, border: 'none',
              background: enabled[i] ? 'rgba(var(--rc),0.07)' : 'rgba(var(--rc),0.03)',
              cursor: 'pointer', textAlign: 'left',
              opacity: enabled[i] ? 1 : 0.38, transition: 'all 0.15s',
            }}
          >
            <Bubble idx={card.iconIdx} size={30} />
            <div style={{ flex: 1 }}>
              <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--text)', margin: 0 }}>
                {card.label}
              </p>
              {card.dur > 0 && (
                <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', margin: '2px 0 0' }}>
                  {card.dur} min
                </p>
              )}
            </div>
            <span style={{
              width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
              background: enabled[i] ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 10, color: 'white',
            }}>
              {enabled[i] ? '✓' : ''}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Step 6: Habits ────────────────────────────────────────────────────────────
const HABIT_ICON_SET = [7, 4, 5, 6, 8, 3, 18, 16, 2, 15, 1, 9]

interface HabitDraft { name: string; iconIdx: number }

function HabitsStep({ habits, setHabits }: { habits: HabitDraft[]; setHabits: (h: HabitDraft[]) => void }) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null)

  function update(i: number, patch: Partial<HabitDraft>) {
    setHabits(habits.map((h, j) => j === i ? { ...h, ...patch } : h))
  }

  function add() {
    if (habits.length >= 5) return
    const defaultIcon = HABIT_ICON_SET[habits.length % HABIT_ICON_SET.length]
    setHabits([...habits, { name: '', iconIdx: defaultIcon }])
    setExpandedIdx(habits.length)
  }

  function remove(i: number) {
    setHabits(habits.filter((_, j) => j !== i))
    if (expandedIdx === i) setExpandedIdx(null)
  }

  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>habits to nurture.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 22 }}>
        small, consistent actions. start with what feels most meaningful.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
        {habits.map((h, i) => (
          <div key={i} style={{
            background: 'rgba(var(--rc),0.05)', borderRadius: 14, padding: '12px 14px',
            border: expandedIdx === i ? '1.5px solid rgba(var(--mc),0.3)' : '1.5px solid transparent',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Bubble idx={h.iconIdx} size={30} onClick={() => setExpandedIdx(expandedIdx === i ? null : i)} />
              <input
                type="text"
                value={h.name}
                onChange={e => update(i, { name: e.target.value })}
                placeholder={i === 0 ? 'e.g. morning walk' : i === 1 ? 'e.g. read 20 min' : 'e.g. journal'}
                style={{
                  flex: 1, background: 'none', border: 'none', outline: 'none',
                  fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--text)',
                }}
              />
              <button
                type="button" onClick={() => remove(i)}
                style={{ background: 'none', border: 'none', color: 'var(--soft)', fontSize: 18, cursor: 'pointer', opacity: 0.35, padding: '0 2px', lineHeight: 1 }}
              >×</button>
            </div>
            {expandedIdx === i && (
              <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {HABIT_ICON_SET.map(iconI => (
                  <Bubble
                    key={iconI} idx={iconI} size={28}
                    selected={h.iconIdx === iconI}
                    onClick={() => { update(i, { iconIdx: iconI }); setExpandedIdx(null) }}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {habits.length < 5 && (
        <button
          type="button" onClick={add}
          style={{
            width: '100%', padding: '11px', borderRadius: 12,
            border: '1.5px dashed rgba(var(--rc),0.22)',
            background: 'none', color: 'var(--soft)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer',
          }}
        >+ add a habit</button>
      )}
    </div>
  )
}

// ── Step 7: Intentions ────────────────────────────────────────────────────────
function IntentionsStep({
  intentions, setIntentions,
}: { intentions: string[]; setIntentions: (v: string[]) => void }) {
  function update(i: number, val: string) {
    const next = [...intentions]; next[i] = val; setIntentions(next)
  }
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>what are you working toward?</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        not goals — intentions. what matters to you right now.
      </p>
      {intentions.map((val, i) => (
        <div key={i} style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 6 }}>
            {i === 0 ? 'right now, I am...' : 'and also...'}
          </p>
          <input
            type="text"
            value={val}
            onChange={e => update(i, e.target.value)}
            placeholder={i === 0 ? 'e.g. building a morning practice' : 'e.g. reading more intentionally'}
            style={{
              width: '100%', padding: '13px 16px',
              borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
              background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
              fontFamily: 'DM Sans, sans-serif', fontSize: 14,
              outline: 'none', boxSizing: 'border-box',
            }}
          />
        </div>
      ))}
    </div>
  )
}

// ── Step 8: Monthly focus ─────────────────────────────────────────────────────
function MonthlyFocusStep({
  word, setWord, goals, setGoals,
}: { word: string; setWord: (v: string) => void; goals: string[]; setGoals: (v: string[]) => void }) {
  function updateGoal(i: number, val: string) {
    const next = [...goals]; next[i] = val; setGoals(next)
  }
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>your focus this month.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        a word to anchor you, and a couple of things you want to accomplish.
      </p>
      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>
        my word for this month
      </p>
      <input
        type="text"
        value={word}
        onChange={e => setWord(e.target.value)}
        placeholder="e.g. grounded"
        style={{
          width: '100%', padding: '13px 16px', marginBottom: 24,
          borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
          background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
          fontFamily: 'DM Sans, sans-serif', fontSize: 16,
          outline: 'none', boxSizing: 'border-box',
        }}
      />
      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>
        monthly goals
      </p>
      {goals.map((g, i) => (
        <input
          key={i}
          type="text"
          value={g}
          onChange={e => updateGoal(i, e.target.value)}
          placeholder={i === 0 ? 'e.g. meditate daily' : 'e.g. finish the course'}
          style={{
            width: '100%', padding: '12px 16px', marginBottom: 10,
            borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
            background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 14,
            outline: 'none', boxSizing: 'border-box',
          }}
        />
      ))}
    </div>
  )
}

// ── Step 9: Reading + win ─────────────────────────────────────────────────────
const READ_TYPES = ['book', 'article', 'course', 'podcast'] as const
type ReadType = typeof READ_TYPES[number]

function ReadingWinStep({
  readTitle, setReadTitle, readType, setReadType, win, setWin,
}: {
  readTitle: string; setReadTitle: (v: string) => void
  readType: ReadType; setReadType: (v: ReadType) => void
  win: string; setWin: (v: string) => void
}) {
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>a few more things.</p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 26 }}>
        seed your reading list and log a win you&apos;re proud of.
      </p>

      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>
        something to read or explore
      </p>
      <div style={{ display: 'flex', gap: 5, marginBottom: 8 }}>
        {READ_TYPES.map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setReadType(t)}
            style={{
              flex: 1, padding: '7px 6px', borderRadius: 10, border: 'none',
              background: readType === t ? 'rgba(var(--mc),0.22)' : 'rgba(var(--rc),0.08)',
              color: readType === t ? 'var(--mauve)' : 'var(--soft)',
              fontFamily: 'DM Sans, sans-serif', fontSize: 11, cursor: 'pointer',
              fontWeight: readType === t ? 600 : 400, transition: 'all 0.15s',
            }}
          >{t}</button>
        ))}
      </div>
      <input
        type="text"
        value={readTitle}
        onChange={e => setReadTitle(e.target.value)}
        placeholder="title..."
        style={{
          width: '100%', padding: '12px 16px', marginBottom: 24,
          borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
          background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
          fontFamily: 'DM Sans, sans-serif', fontSize: 14,
          outline: 'none', boxSizing: 'border-box',
        }}
      />

      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>
        a recent win to celebrate
      </p>
      <input
        type="text"
        value={win}
        onChange={e => setWin(e.target.value)}
        placeholder="something you did well recently..."
        style={{
          width: '100%', padding: '12px 16px',
          borderRadius: 14, border: '1.5px solid rgba(var(--rc),0.2)',
          background: 'rgba(var(--rc),0.04)', color: 'var(--text)',
          fontFamily: 'DM Sans, sans-serif', fontSize: 14,
          outline: 'none', boxSizing: 'border-box',
        }}
      />
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function OnboardingPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)

  // Step 2 — name
  const [name,          setName]          = useState('')
  // Step 3 — day timing
  const [wakeTime,      setWakeTime]      = useState('7:00')
  const [eveningCutoff, setEveningCutoff] = useState(1290)
  // Steps 4 & 5 — routines (true = included)
  const [morningEnabled, setMorningEnabled] = useState<boolean[]>(DEFAULT_MORNING_ROUTINE.map(() => true))
  const [eveningEnabled, setEveningEnabled] = useState<boolean[]>(DEFAULT_EVENING_ROUTINE.map(() => true))
  // Step 6 — habits
  const [habits,        setHabits]        = useState<HabitDraft[]>([{ name: '', iconIdx: 7 }])
  // Step 7 — intentions
  const [intentions,    setIntentions]    = useState(['', ''])
  // Step 8 — monthly focus
  const [monthlyWord,   setMonthlyWord]   = useState('')
  const [monthlyGoals,  setMonthlyGoals]  = useState(['', ''])
  // Step 9 — reading + win
  const [readTitle,     setReadTitle]     = useState('')
  const [readType,      setReadType]      = useState<ReadType>('book')
  const [win,           setWin]           = useState('')

  useEffect(() => {
    const sb = tryCreateClient()
    if (!sb) { router.replace('/login'); return }
    sb.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.replace('/login'); return }
      setChecking(false)
    })
  }, [router])

  async function handleComplete() {
    const sb = tryCreateClient()
    if (!sb) return
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    const today     = localDateStr()
    const yearMonth = new Date().toISOString().slice(0, 7)

    // Cache locally immediately so /today doesn't redirect if the Supabase
    // write is slow or partially fails.
    try { localStorage.setItem('haven-onboarded', '1') } catch {}

    const morningRoutine = DEFAULT_MORNING_ROUTINE.filter((_, i) => morningEnabled[i])
    const eveningRoutine = DEFAULT_EVENING_ROUTINE.filter((_, i) => eveningEnabled[i])

    // Display name
    if (name.trim()) {
      await sb.auth.updateUser({ data: { full_name: name.trim() } })
    }

    // Core user_settings — always write these first so onboarded: true is
    // committed even if the optional columns below don't exist yet.
    await sb.from('user_settings').upsert({
      user_id:         user.id,
      morning_routine: morningRoutine,
      evening_routine: eveningRoutine,
      evening_cutoff:  eveningCutoff,
      onboarded:       true,
      updated_at:      new Date().toISOString(),
    }, { onConflict: 'user_id' })

    // Optional data written in a separate call so a missing column (e.g.
    // monthly_goals before the migration runs) can't block the core write.
    const optionalPatch: Record<string, unknown> = { user_id: user.id }
    if (monthlyWord.trim()) {
      optionalPatch.monthly_words = { [yearMonth]: monthlyWord.trim() }
    }
    const validGoals = monthlyGoals
      .filter(g => g.trim())
      .map(text => ({ id: uid(), text: text.trim(), done: false }))
    if (validGoals.length > 0) {
      optionalPatch.monthly_goals = { [yearMonth]: validGoals }
    }
    if (Object.keys(optionalPatch).length > 1) {
      sb.from('user_settings').upsert(optionalPatch, { onConflict: 'user_id' }).then(() => {})
    }

    // Today's schedule — persist wake_time so morning flow is skipped
    await sb.from('schedules').upsert({
      user_id: user.id,
      date:    today,
      wake_time: wakeTime,
      sections: [
        { id: 'morning', title: 'morning routine', cards: morningRoutine.map(c => ({ ...c, done: false })) },
        { id: 'main',    title: '',                cards: [] },
        { id: 'evening', title: 'evening routine', cards: eveningRoutine.map(c => ({ ...c, done: false })) },
      ],
    }, { onConflict: 'user_id,date' })

    // Set localStorage backup so today page skips morning flow on first load
    try { localStorage.setItem(`haven-morning-done-${today}`, wakeTime) } catch {}

    // Habits
    const validHabits = habits.filter(h => h.name.trim())
    if (validHabits.length > 0) {
      await sb.from('habits').insert(
        validHabits.map((h, i) => ({
          user_id:      user.id,
          name:         h.name.trim(),
          icon:         '✦',
          icon_idx:     h.iconIdx,
          frequency:    'daily',
          target:       1,
          target_count: 1,
          sort_order:   i,
        }))
      )
    }

    // Intentions
    const validIntentions = intentions.filter(t => t.trim())
    if (validIntentions.length > 0) {
      await sb.from('grow_items').insert(
        validIntentions.map(label => ({
          user_id:   user.id,
          type:      'intent',
          label:     label.trim(),
          note:      '',
          stage:     'exploring',
          category:  'personal',
          icon_idx:  15,
          milestones: [],
        }))
      )
    }

    // Reading list item
    if (readTitle.trim()) {
      await sb.from('grow_items').insert({
        user_id:   user.id,
        type:      readType,
        label:     readTitle.trim(),
        note:      '',
        stage:     'exploring',
        icon_idx:  8,
        milestones: [],
      })
    }

    // Small win
    if (win.trim()) {
      await sb.from('wins').insert({ user_id: user.id, text: win.trim() })
    }
  }

  async function handleClose() {
    // Set cache first so /today doesn't redirect while the write is in flight.
    try { localStorage.setItem('haven-onboarded', '1') } catch {}
    const sb = tryCreateClient()
    if (sb) {
      const { data: { user } } = await sb.auth.getUser()
      if (user) {
        await sb.from('user_settings').upsert({
          user_id:         user.id,
          morning_routine: DEFAULT_MORNING_ROUTINE,
          evening_routine: DEFAULT_EVENING_ROUTINE,
          evening_cutoff:  eveningCutoff,
          onboarded:       true,
          updated_at:      new Date().toISOString(),
        }, { onConflict: 'user_id' })
      }
    }
    router.replace('/today')
  }

  if (checking) return null

  const steps: FlowStep[] = [
    {
      content: <WelcomeStep />,
      canAdvance: true,
    },
    {
      content: <NameStep name={name} onChange={setName} />,
      canAdvance: true,
    },
    {
      content: (
        <DayStep
          wakeTime={wakeTime} setWakeTime={setWakeTime}
          eveningCutoff={eveningCutoff} setEveningCutoff={setEveningCutoff}
        />
      ),
      canAdvance: true,
    },
    {
      content: (
        <RoutineStep
          which="morning"
          items={DEFAULT_MORNING_ROUTINE}
          enabled={morningEnabled}
          setEnabled={setMorningEnabled}
        />
      ),
      canAdvance: true,
    },
    {
      content: (
        <RoutineStep
          which="evening"
          items={DEFAULT_EVENING_ROUTINE}
          enabled={eveningEnabled}
          setEnabled={setEveningEnabled}
        />
      ),
      canAdvance: true,
    },
    {
      content: <HabitsStep habits={habits} setHabits={setHabits} />,
      skippable: true,
      canAdvance: true,
    },
    {
      content: <IntentionsStep intentions={intentions} setIntentions={setIntentions} />,
      skippable: true,
      canAdvance: true,
    },
    {
      content: (
        <MonthlyFocusStep
          word={monthlyWord} setWord={setMonthlyWord}
          goals={monthlyGoals} setGoals={setMonthlyGoals}
        />
      ),
      skippable: true,
      canAdvance: true,
    },
    {
      content: (
        <ReadingWinStep
          readTitle={readTitle} setReadTitle={setReadTitle}
          readType={readType}   setReadType={setReadType}
          win={win}             setWin={setWin}
        />
      ),
      skippable: true,
      canAdvance: true,
      nextLabel: 'begin my haven ✦',
    },
  ]

  return (
    <FullScreenFlow
      steps={steps}
      onClose={handleClose}
      onComplete={handleComplete}
      completionLine="your haven is ready ✦"
    />
  )
}
