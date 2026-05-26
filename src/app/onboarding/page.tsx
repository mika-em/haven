'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'
import { DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE, localDateStr } from '@/lib/schedule'
import { FullScreenFlow, type FlowStep } from '@/components/ui/FullScreenFlow'
import { ICONS } from '@/lib/icons'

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
        flexShrink: 0, transition: 'border-color 0.15s',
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
      }}>
        haven
      </p>
      <p style={{
        fontSize: 11, color: 'var(--soft)', letterSpacing: '1.5px',
        textTransform: 'uppercase', marginBottom: 44,
      }}>
        your gentle daily companion
      </p>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 24, color: 'var(--plum)', fontWeight: 300,
        lineHeight: 1.55, marginBottom: 20,
      }}>
        let&apos;s make haven feel like yours.
      </p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.85 }}>
        a few gentle questions — your morning rhythm, habits to nurture, and what you&apos;re working toward right now.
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
      }}>
        what should we call you?
      </p>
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

function DayStep({
  wakeTime, setWakeTime, eveningCutoff, setEveningCutoff,
}: {
  wakeTime: string
  setWakeTime: (v: string) => void
  eveningCutoff: number
  setEveningCutoff: (v: number) => void
}) {
  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>
        your day&apos;s shape.
      </p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        when it begins and when you wind down.
      </p>

      <p style={{
        fontSize: 11, fontWeight: 600, letterSpacing: '0.8px',
        textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10,
      }}>
        i wake up at
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 28 }}>
        {WAKE_PRESETS.map(p => (
          <button
            key={p.value}
            type="button"
            onClick={() => setWakeTime(p.value)}
            style={{
              padding: '8px 14px', borderRadius: 20, border: 'none',
              background: wakeTime === p.value
                ? 'linear-gradient(135deg, var(--rose), var(--mauve))'
                : 'rgba(var(--rc),0.1)',
              color: wakeTime === p.value ? 'white' : 'var(--soft)',
              fontFamily: 'DM Sans, sans-serif', fontSize: 13,
              cursor: 'pointer', transition: 'all 0.15s',
            }}
          >{p.label}</button>
        ))}
      </div>

      <p style={{
        fontSize: 11, fontWeight: 600, letterSpacing: '0.8px',
        textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10,
      }}>
        i wind down around
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {CUTOFF_PRESETS.map(p => (
          <button
            key={p.value}
            type="button"
            onClick={() => setEveningCutoff(p.value)}
            style={{
              padding: '8px 14px', borderRadius: 20, border: 'none',
              background: eveningCutoff === p.value
                ? 'linear-gradient(135deg, var(--rose), var(--mauve))'
                : 'rgba(var(--rc),0.1)',
              color: eveningCutoff === p.value ? 'white' : 'var(--soft)',
              fontFamily: 'DM Sans, sans-serif', fontSize: 13,
              cursor: 'pointer', transition: 'all 0.15s',
            }}
          >{p.label}</button>
        ))}
      </div>
    </div>
  )
}

// ── Step 4: Habits ────────────────────────────────────────────────────────────
const HABIT_ICON_SET = [7, 4, 5, 6, 8, 3, 18, 16, 2, 15, 1, 9]
// dumbbell, droplet, leaf, apple, book, sparkle, flame, coffee, moon, star, sun, pen

interface HabitDraft { name: string; iconIdx: number }

function HabitsStep({ habits, setHabits }: { habits: HabitDraft[]; setHabits: (h: HabitDraft[]) => void }) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null)

  function update(i: number, patch: Partial<HabitDraft>) {
    setHabits(habits.map((h, j) => j === i ? { ...h, ...patch } : h))
  }

  function add() {
    if (habits.length >= 3) return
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
      }}>
        habits to nurture.
      </p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 24 }}>
        small, consistent actions. start with what feels most meaningful.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
        {habits.map((h, i) => (
          <div
            key={i}
            style={{
              background: 'rgba(var(--rc),0.05)', borderRadius: 14,
              padding: '12px 14px',
              border: expandedIdx === i
                ? '1.5px solid rgba(var(--mc),0.3)'
                : '1.5px solid transparent',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Bubble
                idx={h.iconIdx} size={30}
                onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
              />
              <input
                type="text"
                value={h.name}
                onChange={e => update(i, { name: e.target.value })}
                placeholder={i === 0 ? 'e.g. morning walk' : i === 1 ? 'e.g. read 20 min' : 'e.g. no phone after 9pm'}
                style={{
                  flex: 1, background: 'none', border: 'none', outline: 'none',
                  fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--text)',
                }}
              />
              <button
                type="button"
                onClick={() => remove(i)}
                style={{
                  background: 'none', border: 'none', color: 'var(--soft)',
                  fontSize: 18, cursor: 'pointer', opacity: 0.35,
                  padding: '0 2px', lineHeight: 1,
                }}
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

      {habits.length < 3 && (
        <button
          type="button"
          onClick={add}
          style={{
            width: '100%', padding: '11px', borderRadius: 12,
            border: '1.5px dashed rgba(var(--rc),0.22)',
            background: 'none', color: 'var(--soft)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer',
          }}
        >
          + add a habit
        </button>
      )}
    </div>
  )
}

// ── Step 5: Intentions ────────────────────────────────────────────────────────
function IntentionsStep({
  intentions, setIntentions,
}: { intentions: string[]; setIntentions: (v: string[]) => void }) {
  function update(i: number, val: string) {
    const next = [...intentions]
    next[i] = val
    setIntentions(next)
  }

  return (
    <div>
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 28, color: 'var(--plum)', fontWeight: 300,
        marginBottom: 8, lineHeight: 1.3,
      }}>
        what are you working toward?
      </p>
      <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 28 }}>
        not goals — intentions. what matters to you right now.
      </p>

      {intentions.map((val, i) => (
        <div key={i} style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 6, letterSpacing: '0.3px' }}>
            {i === 0 ? 'right now, I am...' : 'and also...'}
          </p>
          <input
            type="text"
            value={val}
            onChange={e => update(i, e.target.value)}
            placeholder={
              i === 0
                ? 'e.g. building a morning practice'
                : 'e.g. reading more intentionally'
            }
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

// ── Page ──────────────────────────────────────────────────────────────────────
export default function OnboardingPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)

  const [name,          setName]          = useState('')
  const [wakeTime,      setWakeTime]      = useState('7:00')
  const [eveningCutoff, setEveningCutoff] = useState(1290)
  const [habits,        setHabits]        = useState<HabitDraft[]>([{ name: '', iconIdx: 7 }])
  const [intentions,    setIntentions]    = useState(['', ''])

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

    const today = localDateStr()

    if (name.trim()) {
      await sb.auth.updateUser({ data: { full_name: name.trim() } })
    }

    await sb.from('user_settings').upsert({
      user_id: user.id,
      morning_routine: DEFAULT_MORNING_ROUTINE,
      evening_routine: DEFAULT_EVENING_ROUTINE,
      evening_cutoff: eveningCutoff,
      onboarded: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })

    await sb.from('schedules').upsert({
      user_id: user.id,
      date: today,
      wake_time: wakeTime,
      sections: [
        { id: 'morning', title: 'morning routine', cards: DEFAULT_MORNING_ROUTINE.map(c => ({ ...c, done: false })) },
        { id: 'main',    title: '',                cards: [] },
        { id: 'evening', title: 'evening routine', cards: DEFAULT_EVENING_ROUTINE.map(c => ({ ...c, done: false })) },
      ],
    }, { onConflict: 'user_id,date' })

    const validHabits = habits.filter(h => h.name.trim())
    if (validHabits.length > 0) {
      await sb.from('habits').insert(
        validHabits.map((h, i) => ({
          user_id: user.id,
          name: h.name.trim(),
          icon: '✦',
          icon_idx: h.iconIdx,
          frequency: 'daily',
          target: 1,
          target_count: 1,
          sort_order: i,
        }))
      )
    }

    const validIntentions = intentions.filter(t => t.trim())
    if (validIntentions.length > 0) {
      await sb.from('grow_items').insert(
        validIntentions.map(label => ({
          user_id: user.id,
          type: 'intent',
          label: label.trim(),
          note: '',
          stage: 'exploring',
          category: 'personal',
          icon_idx: 15,
          milestones: [],
        }))
      )
    }
  }

  function handleClose() {
    // Fire-and-forget minimal save so user isn't trapped in redirect loop
    const sb = tryCreateClient()
    if (sb) {
      sb.auth.getUser().then(({ data: { user } }) => {
        if (!user) return
        sb.from('user_settings').upsert({
          user_id: user.id,
          morning_routine: DEFAULT_MORNING_ROUTINE,
          evening_routine: DEFAULT_EVENING_ROUTINE,
          evening_cutoff: eveningCutoff,
          onboarded: true,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' })
      })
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
      content: <HabitsStep habits={habits} setHabits={setHabits} />,
      skippable: true,
      canAdvance: true,
    },
    {
      content: <IntentionsStep intentions={intentions} setIntentions={setIntentions} />,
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
