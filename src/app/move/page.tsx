'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, Reorder } from 'framer-motion'
import { Waves, Sprout, Sun, Moon, Sparkles } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import { Toast, useToast } from '@/components/ui/Toast'
import AffirmationBanner from '@/components/ui/AffirmationBanner'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSparkle, SparkleParticles } from '@/components/ui/Sparkle'
import { Skeleton } from '@/components/ui/Skeleton'

// ── Types ─────────────────────────────────────────────────────────────────────

interface Habit {
  id: string
  iconIdx: number
  name: string
  streak: number
  done: boolean
  frequency: 'daily' | 'weekly'
  targetCount: number
  weeklyCount: number
}

type WorkoutCategory = 'strength' | 'cardio' | 'yoga'
type WorkoutPhase   = 'warm_up' | 'workout' | 'cool_down'

const PHASE_LABEL: Record<WorkoutPhase, string> = {
  warm_up:   'warm up',
  workout:   'workout',
  cool_down: 'cool down',
}

interface Exercise {
  id: string
  category: WorkoutCategory
  name: string
  detail: string
  phase?: WorkoutPhase
}

const CATEGORY_STYLE: Record<WorkoutCategory, { bg: string; color: string; label: string }> = {
  strength: { bg: 'rgba(168,184,208,0.35)', color: '#4868a8',  label: 'strength'      },
  cardio:   { bg: 'rgba(238,200,200,0.5)',  color: '#b85868',  label: 'cardio'        },
  yoga:     { bg: 'rgba(200,168,112,0.35)', color: '#987020',  label: 'yoga / pilates' },
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'haven_v4'
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
type Day = typeof DAYS[number]


const CYCLE_PHASES: { label: string; note: string; Icon: LucideIcon }[] = [
  { label: 'menstrual',  note: 'rest is not laziness right now. iron-rich foods, gentle movement, go slow.',                                       Icon: Waves    },
  { label: 'follicular', note: 'energy rising — great window for hard cognitive work. iron-rich foods support you.',                               Icon: Sprout   },
  { label: 'ovulation',  note: 'peak energy and confidence. your best window for presentations and hard conversations.',                            Icon: Sun      },
  { label: 'luteal',     note: 'energy dropping — prioritize rest, nourishing food, and lighter tasks.',                                           Icon: Moon     },
]

const DEFAULT_HABITS: Habit[] = [
  { id: 'h1', iconIdx: 4,  name: 'hydrate',     streak: 3, done: false, frequency: 'daily',  targetCount: 1, weeklyCount: 0 },
  { id: 'h2', iconIdx: 5,  name: 'move',         streak: 5, done: false, frequency: 'daily',  targetCount: 1, weeklyCount: 0 },
  { id: 'h3', iconIdx: 2,  name: 'skincare',     streak: 7, done: false, frequency: 'daily',  targetCount: 1, weeklyCount: 0 },
  { id: 'h4', iconIdx: 0,  name: 'sleep by 10', streak: 0, done: false, frequency: 'daily',  targetCount: 1, weeklyCount: 0 },
  { id: 'h5', iconIdx: 15, name: 'gratitude',    streak: 4, done: false, frequency: 'daily',  targetCount: 1, weeklyCount: 0 },
  { id: 'h6', iconIdx: 3,  name: 'stillness',    streak: 2, done: false, frequency: 'weekly', targetCount: 3, weeklyCount: 0 },
]

const DEFAULT_WORKOUTS: Record<Day, Exercise[]> = {
  Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [], Sun: [],
}

// ── localStorage helpers ──────────────────────────────────────────────────────

function readKey<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    return parsed[key] !== undefined ? parsed[key] : fallback
  } catch { return fallback }
}

function writeKeys(patch: Record<string, unknown>) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...existing, ...patch }))
  } catch {}
}

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

// ── Small shared UI pieces ────────────────────────────────────────────────────

function EditToggle({ editing, onToggle }: { editing: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      style={{
        background: editing ? 'rgba(196,120,128,0.08)' : 'none',
        border: `1px solid ${editing ? 'var(--rose)' : 'var(--line)'}`,
        borderRadius: 8, padding: '3px 9px',
        fontSize: 9, fontWeight: 600, letterSpacing: '0.5px',
        textTransform: 'uppercase', color: editing ? 'var(--rose)' : 'var(--soft)',
        cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s',
      }}
    >
      {editing ? 'done' : 'edit'}
    </button>
  )
}

function ModalField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>
        {label}
      </div>
      {children}
    </div>
  )
}

const fieldStyle: React.CSSProperties = {
  width: '100%', background: 'var(--field)',
  border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
  padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
  fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
  WebkitAppearance: 'none', appearance: 'none',
}

// ── Affirmation card ──────────────────────────────────────────────────────────


// ── Habits section ────────────────────────────────────────────────────────────

function HabitRow({ h, onToggle }: { h: Habit; onToggle: () => void }) {
  const ic = ICONS[h.iconIdx] ?? ICONS[0]
  const { sparkleKey, trigger } = useSparkle()
  const [popping, setPopping] = useState(false)
  const prevDone = useRef(h.done)

  useEffect(() => {
    if (!prevDone.current && h.done) {
      setPopping(true)
      const t = setTimeout(() => setPopping(false), 400)
      return () => clearTimeout(t)
    }
    prevDone.current = h.done
  }, [h.done])

  function handleToggle() {
    if (!h.done) trigger()
    onToggle()
  }

  return (
    <div
      onClick={handleToggle}
      style={{
        display: 'flex', alignItems: 'center', gap: 12,
        background: h.done ? 'rgba(238,200,200,0.14)' : 'var(--glass)',
        backdropFilter: 'blur(12px)',
        borderRadius: 14, padding: '11px 14px',
        cursor: 'pointer', transition: 'background 0.2s',
        userSelect: 'none',
      }}
    >
      <div style={{ width: 32, height: 32, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', textDecoration: h.done ? 'line-through' : 'none', textDecorationColor: 'rgba(196,120,128,0.4)', opacity: h.done ? 0.6 : 1 }}>{h.name}</div>
        {h.frequency === 'weekly' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
            <div style={{ display: 'flex', gap: 3 }}>
              {Array.from({ length: h.targetCount }, (_, i) => (
                <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i < h.weeklyCount ? 'var(--sage-d)' : 'rgba(196,120,128,0.18)', transition: 'background 0.2s' }} />
              ))}
            </div>
            <span style={{ fontSize: 9, color: 'var(--soft)' }}>{h.weeklyCount}/{h.targetCount} this week</span>
          </div>
        ) : h.streak > 0 ? (
          <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 1 }}>
            <strong style={{ color: 'var(--gold)' }}>{h.streak}</strong> day streak
          </div>
        ) : null}
      </div>

      <div style={{ position: 'relative', flexShrink: 0 }}>
        <motion.div className={popping ? 'check-pop' : ''} whileTap={{ scale: 0.85 }}
          animate={{ background: h.done ? 'var(--sage)' : 'transparent', borderColor: h.done ? 'var(--sage-d)' : 'var(--line)' } as Record<string, string>}
          style={{ width: 22, height: 22, borderRadius: '50%', border: '1.5px solid', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <AnimatePresence>
            {h.done && (
              <motion.svg key="ck" viewBox="0 0 12 12" width={10} height={10} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"
                initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
                <polyline points="2,6 5,9 10,3" />
              </motion.svg>
            )}
          </AnimatePresence>
        </motion.div>
        <SparkleParticles sparkleKey={sparkleKey} />
      </div>
    </div>
  )
}

function HabitEditRow({ h, onEdit, onDelete }: { h: Habit; onEdit: () => void; onDelete: () => void }) {
  const ic = ICONS[h.iconIdx] ?? ICONS[0]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '10px 12px', userSelect: 'none' }}>
      <div style={{ color: 'rgba(196,120,128,0.3)', flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 2px', cursor: 'grab' }}>
        <svg viewBox="0 0 8 14" width={8} height={14} fill="currentColor">
          <circle cx="2" cy="2" r="1.3"/><circle cx="6" cy="2" r="1.3"/>
          <circle cx="2" cy="7" r="1.3"/><circle cx="6" cy="7" r="1.3"/>
          <circle cx="2" cy="12" r="1.3"/><circle cx="6" cy="12" r="1.3"/>
        </svg>
      </div>
      <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
      </div>
      <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--plum)' }}>{h.name}</span>
      {h.frequency === 'weekly' && (
        <span style={{ fontSize: 9, color: 'var(--mauve)', background: 'rgba(196,120,128,0.1)', padding: '2px 7px', borderRadius: 6, fontWeight: 600, flexShrink: 0 }}>
          weekly · {h.targetCount}×
        </span>
      )}
      <span style={{ fontSize: 10, color: 'var(--gold)', fontWeight: 600, flexShrink: 0, marginRight: 2 }}>{h.streak}{h.frequency === 'weekly' ? 'w' : 'd'}</span>
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        <button onClick={e => { e.stopPropagation(); onEdit() }} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.35)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button onClick={e => { e.stopPropagation(); onDelete() }} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(196,120,128,0.15)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    </div>
  )
}

function HabitsSection({
  habits, editing, loading,
  onToggle, onEdit, onDelete, onReorder,
}: {
  habits: Habit[]
  editing: boolean
  loading: boolean
  onToggle: (id: string) => void
  onEdit: (h: Habit) => void
  onDelete: (id: string) => void
  onReorder: (h: Habit[]) => void
}) {
  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '11px 14px' }}>
            <Skeleton width={32} height={32} borderRadius="50%" />
            <div style={{ flex: 1 }}>
              <Skeleton width="55%" height={13} borderRadius={5} style={{ marginBottom: 5 }} />
              <Skeleton width="35%" height={10} borderRadius={4} />
            </div>
            <Skeleton width={22} height={22} borderRadius="50%" />
          </div>
        ))}
      </div>
    )
  }

  if (!habits.length) {
    return (
      <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', padding: '4px 0 8px' }}>
        no habits yet — tap edit then + to build your first streak
      </p>
    )
  }

  if (editing) {
    return (
      <Reorder.Group as="div" axis="y" values={habits} onReorder={onReorder}
        style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
        {habits.map(h => (
          <Reorder.Item as="div" key={h.id} value={h} style={{ listStyle: 'none' }}>
            <HabitEditRow h={h} onEdit={() => onEdit(h)} onDelete={() => onDelete(h.id)} />
          </Reorder.Item>
        ))}
      </Reorder.Group>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
      {habits.map(h => (
        <HabitRow key={h.id} h={h} onToggle={() => onToggle(h.id)} />
      ))}
    </div>
  )
}

// ── Workout section ───────────────────────────────────────────────────────────

const WORKOUT_COLOR: Record<WorkoutCategory | 'rest', { bg: string; accent: string; label: string }> = {
  strength: { bg: 'rgba(168,184,208,0.28)', accent: '#4868a8', label: 'strength' },
  cardio:   { bg: 'rgba(238,200,200,0.42)', accent: '#b85868', label: 'cardio'   },
  yoga:     { bg: 'rgba(200,168,112,0.28)', accent: '#987020', label: 'yoga'     },
  rest:     { bg: 'rgba(196,120,128,0.06)', accent: 'var(--soft)', label: 'rest' },
}

function getDayType(exs: Exercise[]): WorkoutCategory | 'rest' {
  if (!exs.length) return 'rest'
  const c: Partial<Record<WorkoutCategory, number>> = {}
  exs.forEach(e => { c[e.category] = (c[e.category] ?? 0) + 1 })
  return (Object.entries(c).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0] as WorkoutCategory) ?? 'strength'
}

function getDayFocus(exs: Exercise[]): string {
  const t = getDayType(exs)
  if (t === 'rest')    return 'rest day'
  if (t === 'yoga')    return 'movement & flow'
  if (t === 'cardio')  return 'cardio session'
  return 'strength work'
}

function getDayProg(exs: Exercise[], done: Record<string, boolean>) {
  if (!exs.length) return { n: 0, total: 0, pct: 0 }
  const n = exs.filter(e => done[e.id]).length
  return { n, total: exs.length, pct: n / exs.length }
}

// Day tab strip — replaces the circle bubbles with clean pills
function WorkoutDayTabs({ workouts, workoutDone, activeDay, onSelectDay }: {
  workouts: Record<Day, Exercise[]>
  workoutDone: Record<string, boolean>
  activeDay: Day
  onSelectDay: (d: Day) => void
}) {
  return (
    <div style={{ display: 'flex', gap: 3, marginBottom: 2 }}>
      {DAYS.map(d => {
        const exs    = workouts[d] ?? []
        const col    = WORKOUT_COLOR[getDayType(exs)]
        const prog   = getDayProg(exs, workoutDone)
        const active = d === activeDay
        const done   = prog.total > 0 && prog.n === prog.total

        return (
          <button key={d} onClick={() => onSelectDay(d)}
            style={{
              flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
              padding: '8px 2px', borderRadius: 12, border: 'none',
              background: active ? col.bg : 'transparent',
              cursor: 'pointer', transition: 'background 0.2s',
            }}>
            <span style={{ fontSize: 10, fontWeight: active ? 700 : 500, color: active ? col.accent : 'var(--soft)', letterSpacing: '0.3px' }}>
              {d}
            </span>
            {done ? (
              <svg viewBox="0 0 10 10" width={8} height={8} fill="none" stroke={col.accent} strokeWidth="2" strokeLinecap="round">
                <polyline points="1.5,5 4,7.5 8.5,2.5" />
              </svg>
            ) : (
              <div style={{
                width: 5, height: 5, borderRadius: '50%',
                background: exs.length > 0 ? col.accent : 'rgba(196,120,128,0.2)',
                opacity: active ? 1 : 0.45,
              }} />
            )}
          </button>
        )
      })}
    </div>
  )
}

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

// Clean exercise row with set/rep badge or inline timer
function WorkoutExerciseRow({ exercise, done, accent, onToggle, onEdit, onDelete, editing, timer, onTimerToggle, onTimerReset }: {
  exercise: Exercise; done: boolean; accent: string
  onToggle: () => void; onEdit: () => void; onDelete: () => void; editing: boolean
  timer?: { remaining: number; running: boolean; total: number }
  onTimerToggle?: () => void
  onTimerReset?: () => void
}) {
  const isTimed = exercise.category !== 'strength' && !!timer

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid rgba(196,120,128,0.07)' }}>

      <motion.button onClick={onToggle} whileTap={{ scale: 0.88 }}
        animate={{ background: done ? accent : 'transparent', borderColor: done ? accent : 'rgba(196,120,128,0.28)' } as Record<string, string>}
        style={{ width: 22, height: 22, borderRadius: '50%', border: '1.5px solid', flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
        <AnimatePresence>
          {done && (
            <motion.svg key="ck" viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"
              initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
              <polyline points="2,6 5,9 10,3" />
            </motion.svg>
          )}
        </AnimatePresence>
      </motion.button>

      <motion.div animate={{ opacity: done ? 0.38 : 1 }} style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--plum)', textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'rgba(196,120,128,0.4)' }}>
          {exercise.name}
        </div>
      </motion.div>

      {isTimed && timer ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, opacity: done ? 0.38 : 1 }}>
          {/* Arc progress ring */}
          <div style={{ position: 'relative', width: 32, height: 32 }}>
            <svg viewBox="0 0 32 32" width={32} height={32} style={{ transform: 'rotate(-90deg)' }}>
              <circle cx={16} cy={16} r={13} fill="none" stroke={`${accent}22`} strokeWidth={2.5} />
              <circle cx={16} cy={16} r={13} fill="none" stroke={accent} strokeWidth={2.5}
                strokeDasharray={`${2 * Math.PI * 13}`}
                strokeDashoffset={`${2 * Math.PI * 13 * (1 - timer.remaining / timer.total)}`}
                strokeLinecap="round"
                style={{ transition: 'stroke-dashoffset 0.5s linear' }}
              />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 7, fontWeight: 700, color: accent, letterSpacing: '-0.3px' }}>
              {fmtTime(timer.remaining)}
            </div>
          </div>
          {/* Play/pause */}
          {!done && (
            <button onClick={onTimerToggle} style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: `${accent}22`, color: accent, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {timer.running ? (
                <svg viewBox="0 0 24 24" width={11} height={11} fill={accent}><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              ) : (
                <svg viewBox="0 0 24 24" width={11} height={11} fill={accent}><polygon points="5,3 19,12 5,21"/></svg>
              )}
            </button>
          )}
          {/* Reset */}
          {!done && timer.remaining < timer.total && !timer.running && (
            <button onClick={onTimerReset} style={{ width: 22, height: 22, borderRadius: '50%', border: 'none', background: 'transparent', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.55 }}>
              <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.95"/>
              </svg>
            </button>
          )}
        </div>
      ) : exercise.detail ? (
        <span style={{ fontSize: 11, fontWeight: 700, color: accent, background: `${accent}1a`, padding: '3px 9px', borderRadius: 8, flexShrink: 0, opacity: done ? 0.38 : 1, letterSpacing: '0.2px', fontFamily: 'DM Sans, sans-serif' }}>
          {exercise.detail}
        </span>
      ) : null}

      {editing && (
        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(196,120,128,0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}
    </div>
  )
}

function WorkoutSection({
  workouts, workoutDone, activeDay, editing,
  onSelectDay, onToggleDone, onEdit, onDelete, onMoveDay,
  timers, onTimerToggle, onTimerReset,
}: {
  workouts: Record<Day, Exercise[]>
  workoutDone: Record<string, boolean>
  activeDay: Day; editing: boolean
  onSelectDay: (d: Day) => void; onToggleDone: (id: string) => void
  onEdit: (ex: Exercise) => void; onDelete: (id: string) => void
  onMoveDay: (toDay: Day) => void
  timers: Record<string, { remaining: number; running: boolean; total: number }>
  onTimerToggle: (exId: string, totalSec: number) => void
  onTimerReset: (exId: string, totalSec: number) => void
}) {
  const exercises = workouts[activeDay] ?? []
  const col       = WORKOUT_COLOR[getDayType(exercises)]
  const prog      = getDayProg(exercises, workoutDone)

  const warmUp   = exercises.filter(e => e.phase === 'warm_up')
  const main     = exercises.filter(e => !e.phase || e.phase === 'workout')
  const coolDown = exercises.filter(e => e.phase === 'cool_down')
  const hasPhases = warmUp.length > 0 || coolDown.length > 0

  function timerPropsFor(ex: Exercise) {
    const mins = ex.category !== 'strength' ? ex.detail.match(/^(\d+)\s*min/) : null
    if (!mins) return {}
    const totalSec = parseInt(mins[1]) * 60
    const t = timers[ex.id] ?? { remaining: totalSec, running: false, total: totalSec }
    return {
      timer: t,
      onTimerToggle: () => onTimerToggle(ex.id, totalSec),
      onTimerReset: () => onTimerReset(ex.id, totalSec),
    }
  }

  function renderRow(ex: Exercise) {
    return (
      <WorkoutExerciseRow key={ex.id} exercise={ex} done={!!workoutDone[ex.id]} accent={col.accent} editing={editing}
        onToggle={() => onToggleDone(ex.id)} onEdit={() => onEdit(ex)} onDelete={() => onDelete(ex.id)}
        {...timerPropsFor(ex)} />
    )
  }

  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, overflow: 'hidden', marginBottom: 10 }}>
      {/* Day tabs */}
      <div style={{ padding: '14px 14px 0' }}>
        <WorkoutDayTabs workouts={workouts} workoutDone={workoutDone} activeDay={activeDay} onSelectDay={onSelectDay} />
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={activeDay} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <div style={{ padding: '0 16px 16px' }}>

            {/* Move day strip — only in edit mode when current day has exercises */}
            {editing && exercises.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 12, paddingBottom: 4 }}>
                <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>move to</span>
                <div style={{ display: 'flex', gap: 3, flex: 1 }}>
                  {DAYS.filter(d => d !== activeDay).map(d => (
                    <button key={d} onClick={() => onMoveDay(d)} style={{
                      flex: 1, padding: '5px 2px', borderRadius: 8,
                      border: '1px solid var(--line)', background: 'var(--field)',
                      fontSize: 9, fontWeight: 600, color: 'var(--soft)',
                      cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                    }}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {exercises.length > 0 ? (
              <>
                {/* Session header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0 6px' }}>
                  <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', background: col.bg, color: col.accent, padding: '3px 9px', borderRadius: 20 }}>
                    {col.label}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--soft)' }}>
                    {exercises.length} exercises · ~{Math.max(10, exercises.length * 4)} min
                  </span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--soft)' }}>
                    {prog.n}/{prog.total}
                  </span>
                </div>

                {/* Progress bar */}
                <div style={{ height: 2, borderRadius: 2, background: 'rgba(196,120,128,0.1)', overflow: 'hidden', marginBottom: 2 }}>
                  <motion.div style={{ height: '100%', borderRadius: 2, background: col.accent }}
                    animate={{ width: `${prog.pct * 100}%` }} transition={{ type: 'spring', stiffness: 200, damping: 30 }} />
                </div>

                {/* Warm up */}
                {warmUp.length > 0 && (
                  <div>
                    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', padding: '12px 0 2px', opacity: 0.6 }}>warm up</div>
                    {warmUp.map(renderRow)}
                  </div>
                )}

                {/* Main workout */}
                {main.length > 0 && (
                  <div>
                    {hasPhases && (
                      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', padding: '12px 0 2px', opacity: 0.6 }}>workout</div>
                    )}
                    {main.map(renderRow)}
                  </div>
                )}

                {/* Cool down */}
                {coolDown.length > 0 && (
                  <div>
                    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', padding: '12px 0 2px', opacity: 0.6 }}>cool down</div>
                    {coolDown.map(renderRow)}
                  </div>
                )}

                {prog.pct === 1 && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
                    style={{ textAlign: 'center', padding: '20px 0 4px' }}>
                    <div style={{ display: 'inline-block', padding: '12px 24px', borderRadius: 16, background: col.bg }}>
                      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--plum)', margin: '0 0 2px' }}>session complete.</p>
                      <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', color: col.accent, margin: 0 }}>well done</p>
                    </div>
                  </motion.div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '28px 0 10px' }}>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', lineHeight: 1.7 }}>
                  rest is part of the practice.<br />return tomorrow.
                </p>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

// ── Cycle helpers ─────────────────────────────────────────────────────────────

function getMondayOfWeek(): string {
  const d = new Date()
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d)
  mon.setDate(d.getDate() + diff)
  return mon.toISOString().split('T')[0]
}

interface CycleInfo { phase: 0 | 1 | 2 | 3; day: number; daysLeft: number; isSetup: boolean }

function getCycleInfo(lastPeriodDate: string, cycleLen: number): CycleInfo {
  if (!lastPeriodDate) return { phase: 1, day: 0, daysLeft: 0, isSetup: false }
  const start = new Date(lastPeriodDate); start.setHours(0, 0, 0, 0)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const elapsed = Math.max(0, Math.floor((today.getTime() - start.getTime()) / 86400000))
  const day = (elapsed % cycleLen) + 1
  const daysLeft = cycleLen - (elapsed % cycleLen)
  let phase: 0 | 1 | 2 | 3
  if (day <= 5) phase = 0
  else if (day <= Math.round(cycleLen * 0.46)) phase = 1
  else if (day <= Math.round(cycleLen * 0.54)) phase = 2
  else phase = 3
  return { phase, day, daysLeft, isSetup: true }
}

// ── Body stats ────────────────────────────────────────────────────────────────

interface BodyStats {
  level: 'beginner' | 'intermediate' | 'advanced'
  goal: string
  equipment: string
  daysPerWeek: number
  height: string
  weight: string
  notes: string
}

const DEFAULT_STATS: BodyStats = {
  level: 'intermediate', goal: 'build strength',
  equipment: 'full gym', daysPerWeek: 4,
  height: '', weight: '', notes: '',
}

function PillSelect<T extends string>({ options, value, onChange }: {
  options: readonly T[], value: T, onChange: (v: T) => void
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map(o => (
        <button key={o} type="button" onClick={() => onChange(o)} style={{
          padding: '6px 12px', borderRadius: 10,
          border: `1.5px solid ${o === value ? 'var(--rose)' : 'var(--line)'}`,
          background: o === value ? 'rgba(238,200,200,0.4)' : 'var(--field)',
          fontSize: 11, fontWeight: 500, color: o === value ? 'var(--plum)' : 'var(--soft)',
          cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
        }}>
          {o}
        </button>
      ))}
    </div>
  )
}

// ── Cycle section ─────────────────────────────────────────────────────────────

function CycleSection({ lastPeriodDate, cycleLength, onSetup }: {
  lastPeriodDate: string; cycleLength: number; onSetup: () => void
}) {
  const info    = getCycleInfo(lastPeriodDate, cycleLength)
  const current = CYCLE_PHASES[info.phase]

  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(238,200,200,0.28), rgba(196,120,128,0.08))',
      border: '1px solid rgba(238,200,200,0.45)', borderRadius: 20,
      padding: '16px 18px', marginBottom: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>
          cycle phase
        </div>
        <button onClick={onSetup} style={{
          background: 'none', border: '1px solid var(--line)', borderRadius: 8,
          padding: '3px 9px', fontSize: 9, fontWeight: 600, textTransform: 'uppercase',
          color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
        }}>
          {info.isSetup ? 'update' : 'set up'}
        </button>
      </div>

      {!info.isSetup ? (
        <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
          <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', marginBottom: 12, lineHeight: 1.5 }}>
            add your last period date to<br />track your cycle automatically
          </p>
          <button onClick={onSetup} style={{
            padding: '8px 20px', borderRadius: 12, border: 'none',
            background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))',
            color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif',
            fontSize: 12, fontWeight: 600, cursor: 'pointer',
          }}>
            get started
          </button>
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, color: 'var(--plum)', marginBottom: 10 }}>
            <span style={{ fontWeight: 600 }}>day {info.day}</span>
            <span style={{ color: 'var(--soft)' }}> of {cycleLength} · next period in </span>
            <span style={{ fontWeight: 600 }}>{info.daysLeft} day{info.daysLeft !== 1 ? 's' : ''}</span>
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {CYCLE_PHASES.map((p, i) => (
              <div key={i} style={{
                flex: 1, padding: '9px 4px', borderRadius: 12,
                border: `1.5px solid ${i === info.phase ? 'var(--rose)' : 'var(--line)'}`,
                background: i === info.phase ? 'rgba(238,200,200,0.35)' : 'var(--field)',
                opacity: i === info.phase ? 1 : 0.38,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <p.Icon size={16} stroke={i === info.phase ? 'var(--rose)' : 'var(--soft)'} strokeWidth={1.8} />
              </div>
            ))}
          </div>

          <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--plum)', textTransform: 'capitalize', marginBottom: 3 }}>
            {current.label} phase
          </div>
          <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.5 }}>{current.note}</div>
        </>
      )}
    </div>
  )
}

// ── Dashed add button ─────────────────────────────────────────────────────────

function DashedAddBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', padding: 9, borderRadius: 12,
        border: '1.5px dashed rgba(196,120,128,0.18)',
        background: 'transparent', fontFamily: 'DM Sans, sans-serif',
        fontSize: 11, fontWeight: 500, color: 'var(--soft)',
        cursor: 'pointer', letterSpacing: '0.5px', marginBottom: 8,
        transition: 'border-color 0.2s, color 0.2s',
      }}
    >
      {label}
    </button>
  )
}

const WEEK_START = getMondayOfWeek()
const TODAY_DATE = localDateStr()

// ── Streak calculation ────────────────────────────────────────────────────────

function calcWeeklyCount(habitId: string, completions: { habit_id: string; date: string }[]): number {
  const monday = getMondayOfWeek()
  const mon = new Date(monday)
  const weekDates = new Set<string>()
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i)
    weekDates.add(d.toISOString().split('T')[0])
  }
  return completions.filter(c => c.habit_id === habitId && weekDates.has(c.date)).length
}

function calcWeeklyStreak(habitId: string, completions: { habit_id: string; date: string }[], targetCount: number): number {
  if (targetCount <= 0) return 0
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const dayOfWeek = today.getDay()
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  const weekStart = new Date(today); weekStart.setDate(today.getDate() + diffToMon)
  let streak = 0
  while (streak < 104) {
    const weekDates = new Set<string>()
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart); d.setDate(weekStart.getDate() + i)
      weekDates.add(d.toISOString().split('T')[0])
    }
    const count = completions.filter(c => c.habit_id === habitId && weekDates.has(c.date)).length
    if (count < targetCount) break
    streak++
    weekStart.setDate(weekStart.getDate() - 7)
  }
  return streak
}

function calcStreak(habitId: string, completions: { habit_id: string; date: string }[]): number {
  const dates = new Set(completions.filter(c => c.habit_id === habitId).map(c => c.date))
  const d = new Date()
  // preserve streak during the day if not yet done today
  if (!dates.has(d.toISOString().split('T')[0])) d.setDate(d.getDate() - 1)
  let streak = 0
  while (streak < 366) {
    if (!dates.has(d.toISOString().split('T')[0])) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

// ── Habit heatmap ─────────────────────────────────────────────────────────────

function HabitHeatmap({ habits, completions }: { habits: Habit[]; completions: { habit_id: string; date: string }[] }) {
  const WEEKS = 16
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const dayOfWeek = today.getDay()
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  const monOfThisWeek = new Date(today); monOfThisWeek.setDate(today.getDate() + diffToMon)
  const startDate = new Date(monOfThisWeek); startDate.setDate(monOfThisWeek.getDate() - (WEEKS - 1) * 7)

  const habitIds = new Set(habits.map(h => h.id))
  const byDate: Record<string, number> = {}
  for (const c of completions) {
    if (habitIds.has(c.habit_id)) byDate[c.date] = (byDate[c.date] ?? 0) + 1
  }

  const weeks: (string | null)[][] = []
  const cur = new Date(startDate)
  for (let w = 0; w < WEEKS; w++) {
    const week: (string | null)[] = []
    for (let d = 0; d < 7; d++) {
      const ds = cur.toISOString().split('T')[0]
      week.push(cur <= today ? ds : null)
      cur.setDate(cur.getDate() + 1)
    }
    weeks.push(week)
  }

  const total = habits.length || 1
  function cellBg(date: string | null): string {
    if (!date) return 'transparent'
    const n = byDate[date] ?? 0
    if (n === 0) return 'rgba(196,120,128,0.08)'
    const p = Math.min(1, n / total)
    if (p <= 0.33) return 'rgba(196,120,128,0.22)'
    if (p <= 0.66) return 'rgba(196,120,128,0.45)'
    if (p < 1)     return 'rgba(196,120,128,0.68)'
    return 'var(--rose)'
  }

  const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const CELL = 10, GAP = 3

  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 18px 18px', marginBottom: 10 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 12 }}>habit history</div>
      <div style={{ display: 'flex', gap: GAP, overflowX: 'auto' }}>
        {/* Day labels */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: GAP, flexShrink: 0, paddingTop: 1, marginRight: 2 }}>
          {DAY_LABELS.map((d, i) => (
            <div key={i} style={{ width: CELL, height: CELL, fontSize: 7.5, color: 'var(--soft)', display: 'flex', alignItems: 'center', opacity: 0.6 }}>{d}</div>
          ))}
        </div>
        {/* Week columns */}
        {weeks.map((week, wi) => (
          <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: GAP, flexShrink: 0 }}>
            {week.map((date, di) => (
              <div key={di} style={{ width: CELL, height: CELL, borderRadius: 2.5, background: cellBg(date), transition: 'background 0.2s' }} />
            ))}
          </div>
        ))}
      </div>
      {/* Legend */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 10 }}>
        <span style={{ fontSize: 8.5, color: 'var(--soft)', opacity: 0.6, marginRight: 2 }}>less</span>
        {[0.08, 0.22, 0.45, 0.68, 1].map((op, i) => (
          <div key={i} style={{ width: CELL, height: CELL, borderRadius: 2.5, background: op < 1 ? `rgba(196,120,128,${op})` : 'var(--rose)' }} />
        ))}
        <span style={{ fontSize: 8.5, color: 'var(--soft)', opacity: 0.6, marginLeft: 2 }}>more</span>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MovePage() {
  // Habits
  const [habits, setHabits]               = useState<Habit[]>(DEFAULT_HABITS)
  const [habitsEditing, setHabitsEditing] = useState(false)
  const [habitsLoading, setHabitsLoading] = useState(true)
  const { toast, showToast } = useToast()
  const [habitModal, setHabitModal]       = useState<{ habit?: Habit } | null>(null)
  const [habitName, setHabitName]         = useState('')
  const [habitIcon, setHabitIcon]         = useState(0)
  const [habitFrequency, setHabitFrequency] = useState<'daily' | 'weekly'>('daily')
  const [habitTarget, setHabitTarget]     = useState(3)

  // Workouts
  const [workouts, setWorkouts]           = useState<Record<Day, Exercise[]>>(DEFAULT_WORKOUTS)
  const [workoutDone, setWorkoutDone]     = useState<Record<string, boolean>>({})
  const [workoutsLoaded, setWorkoutsLoaded] = useState(false)
  const [activeDay, setActiveDay]         = useState<Day>('Mon')
  const [workoutEditing, setWorkoutEditing] = useState(false)
  const [exModal, setExModal]             = useState<{ exercise?: Exercise; originalDay?: Day } | null>(null)
  const [timers, setTimers]               = useState<Record<string, { remaining: number; running: boolean; total: number }>>({})
  const timerIntervalsRef                 = useRef<Record<string, ReturnType<typeof setInterval>>>({})
  const [exName, setExName]               = useState('')
  const [exSets, setExSets]               = useState(3)
  const [exReps, setExReps]               = useState(12)
  const [exDuration, setExDuration]       = useState(20)
  const [exCategory, setExCategory]       = useState<WorkoutCategory>('strength')
  const [exDay, setExDay]                 = useState<Day>('Mon')
  const [exPhase, setExPhase]             = useState<WorkoutPhase>('workout')

  // Cycle
  const [lastPeriodDate, setLastPeriodDate] = useState('')
  const [cycleLength, setCycleLength]       = useState(28)
  const [cycleModalOpen, setCycleModalOpen] = useState(false)
  const [cycleDateDraft, setCycleDateDraft] = useState('')
  const [cycleLenDraft, setCycleLenDraft]   = useState(28)

  // Body stats + workout generation
  const [bodyStats, setBodyStats]           = useState<BodyStats | null>(null)
  const [statsModalOpen, setStatsModalOpen] = useState(false)
  const [statsDraft, setStatsDraft]         = useState<BodyStats>(DEFAULT_STATS)
  const [generating, setGenerating]         = useState(false)

  // Supabase refs
  const [completions, setCompletions] = useState<{ habit_id: string; date: string }[]>([])
  const sbRef          = useRef<SupabaseClient | null>(null)
  const userIdRef      = useRef<string | null>(null)
  const lsOnly         = useRef(false)
  const completionsRef = useRef<{ habit_id: string; date: string }[]>([])

  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const todayDay = DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1]
    setActiveDay(todayDay)

    setLastPeriodDate(readKey('lastPeriodDate', ''))
    setCycleLength(readKey('cycleLength', 28))
    const savedStats = readKey<BodyStats | null>('bodyStats', null)
    if (savedStats) setBodyStats(savedStats)

    async function boot() {
      const sb = tryCreateClient()
      if (sb) {
        const { data: { user } } = await sb.auth.getUser()
        if (user) {
          sbRef.current     = sb
          userIdRef.current = user.id

          const [{ data: habitsData }, { data: completions }, { data: wData }, { data: settingsData }] = await Promise.all([
            sb.from('habits').select('id, name, icon, streak, sort_order, frequency, target_count').eq('user_id', user.id).order('sort_order').order('created_at'),
            sb.from('habit_completions').select('habit_id, date').eq('user_id', user.id).gte('date', (() => { const d = new Date(); d.setDate(d.getDate() - 90); return d.toISOString().split('T')[0] })()),
            sb.from('user_workouts').select('workouts, workout_done').eq('user_id', user.id).maybeSingle(),
            sb.from('user_settings').select('last_period_date, cycle_length, body_stats').eq('user_id', user.id).maybeSingle(),
          ])

          if (wData) {
            setWorkouts((wData.workouts as Record<Day, Exercise[]>) ?? DEFAULT_WORKOUTS)
            setWorkoutDone((wData.workout_done as Record<string, boolean>) ?? {})
          } else {
            setWorkouts(readKey('workouts', DEFAULT_WORKOUTS))
            setWorkoutDone(readKey('workoutDone', {}))
          }
          setWorkoutsLoaded(true)

          if (settingsData) {
            if (settingsData.last_period_date) setLastPeriodDate(settingsData.last_period_date as string)
            if (settingsData.cycle_length)     setCycleLength(settingsData.cycle_length as number)
            if (settingsData.body_stats)       setBodyStats(settingsData.body_stats as BodyStats)
          }

          const allCompletions = (completions ?? []) as { habit_id: string; date: string }[]
          completionsRef.current = allCompletions
          setCompletions(allCompletions)

          if (habitsData?.length) {
            const doneSet = new Set(allCompletions.filter(c => c.date === TODAY_DATE).map(c => c.habit_id))
            setHabits(habitsData.map((h: { id: string; name: string; icon: string; streak: number; frequency?: string; target_count?: number }) => {
              const freq = (h.frequency === 'weekly' ? 'weekly' : 'daily') as 'daily' | 'weekly'
              const target = h.target_count ?? 1
              return {
                id: h.id, iconIdx: parseInt(h.icon, 10) || 0, name: h.name,
                frequency: freq, targetCount: target,
                streak: freq === 'weekly' ? calcWeeklyStreak(h.id, allCompletions, target) : calcStreak(h.id, allCompletions),
                weeklyCount: calcWeeklyCount(h.id, allCompletions),
                done: doneSet.has(h.id),
              }
            }))
            setHabitsLoading(false)
          } else if (!habitsData?.length) {
            const inserts = DEFAULT_HABITS.map(h => ({ user_id: user.id, name: h.name, icon: String(h.iconIdx), streak: 0, frequency: h.frequency, target_count: h.targetCount }))
            const { data: seeded } = await sb.from('habits').insert(inserts).select('id, name, icon, streak, frequency, target_count')
            if (seeded) {
              setHabits(seeded.map((h: { id: string; name: string; icon: string; streak: number; frequency?: string; target_count?: number }, i: number) => {
                const freq = (h.frequency === 'weekly' ? 'weekly' : 'daily') as 'daily' | 'weekly'
                return { id: h.id, iconIdx: parseInt(h.icon, 10) || (DEFAULT_HABITS[i]?.iconIdx ?? 0), name: h.name, frequency: freq, targetCount: h.target_count ?? 1, streak: h.streak, weeklyCount: 0, done: false }
              }))
            }
            setHabitsLoading(false)
          }
          return
        }
      }
      lsOnly.current = true
      setHabits(readKey('habits', DEFAULT_HABITS))
      setHabitsLoading(false)
      setWorkouts(readKey('workouts', DEFAULT_WORKOUTS))
      setWorkoutDone(readKey('workoutDone', {}))
      setWorkoutsLoaded(true)
    }
    boot()
  }, [])

  // Persist workouts
  useEffect(() => {
    if (!workoutsLoaded) return
    if (sbRef.current && userIdRef.current) {
      const uid = userIdRef.current
      const sb  = sbRef.current
      const timer = setTimeout(async () => {
        const { error } = await sb.from('user_workouts').upsert(
          { user_id: uid, workouts, workout_done: workoutDone, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        )
        if (error) writeKeys({ workouts, workoutDone })
      }, 800)
      return () => clearTimeout(timer)
    } else {
      writeKeys({ workouts, workoutDone })
    }
  }, [workouts, workoutDone, workoutsLoaded])

  useEffect(() => { if (lsOnly.current) writeKeys({ habits }) }, [habits])

  // ── Habits handlers ────────────────────────────────────────────────────────
  async function toggleHabit(id: string) {
    const h = habits.find(x => x.id === id)
    if (!h) return
    const nowDone = !h.done
    // Update local completions list
    if (nowDone) {
      completionsRef.current = [...completionsRef.current, { habit_id: id, date: TODAY_DATE }]
    } else {
      completionsRef.current = completionsRef.current.filter(c => !(c.habit_id === id && c.date === TODAY_DATE))
    }
    const newStreak = h.frequency === 'weekly'
      ? calcWeeklyStreak(id, completionsRef.current, h.targetCount)
      : calcStreak(id, completionsRef.current)
    const newWeeklyCount = calcWeeklyCount(id, completionsRef.current)
    setCompletions([...completionsRef.current])
    setHabits(prev => prev.map(x => x.id === id ? { ...x, done: nowDone, streak: newStreak, weeklyCount: newWeeklyCount } : x))
    if (sbRef.current && userIdRef.current) {
      const sb = sbRef.current
      if (nowDone) {
        await sb.from('habit_completions').upsert(
          { user_id: userIdRef.current, habit_id: id, date: TODAY_DATE },
          { onConflict: 'habit_id,date' }
        )
      } else {
        await sb.from('habit_completions').delete().eq('habit_id', id).eq('user_id', userIdRef.current).eq('date', TODAY_DATE)
      }
      await sb.from('habits').update({ streak: newStreak }).eq('id', id)
    }
  }

  function openHabitModal(h?: Habit) {
    setHabitName(h?.name ?? '')
    setHabitIcon(h?.iconIdx ?? 0)
    setHabitFrequency(h?.frequency ?? 'daily')
    setHabitTarget(h?.targetCount ?? 3)
    setHabitModal({ habit: h })
  }

  async function saveHabit() {
    if (!habitName.trim()) return
    try {
      if (sbRef.current && userIdRef.current) {
        const sb = sbRef.current
        const targetCount = habitFrequency === 'weekly' ? habitTarget : 1
        if (habitModal?.habit) {
          const { error } = await sb.from('habits').update({ name: habitName.trim(), icon: String(habitIcon), frequency: habitFrequency, target_count: targetCount }).eq('id', habitModal.habit.id)
          if (error) throw error
          setHabits(prev => prev.map(h => h.id === habitModal.habit!.id ? { ...h, name: habitName.trim(), iconIdx: habitIcon, frequency: habitFrequency, targetCount: targetCount } : h))
        } else {
          const { data, error } = await sb.from('habits').insert({
            user_id: userIdRef.current, name: habitName.trim(), icon: String(habitIcon), streak: 0, frequency: habitFrequency, target_count: targetCount,
          }).select('id').single()
          if (error) throw error
          if (data) setHabits(prev => [...prev, { id: data.id, iconIdx: habitIcon, name: habitName.trim(), streak: 0, done: false, frequency: habitFrequency, targetCount: targetCount, weeklyCount: 0 }])
        }
      } else {
        const targetCount = habitFrequency === 'weekly' ? habitTarget : 1
        if (habitModal?.habit) {
          setHabits(prev => prev.map(h => h.id === habitModal.habit!.id ? { ...h, name: habitName.trim(), iconIdx: habitIcon, frequency: habitFrequency, targetCount: targetCount } : h))
        } else {
          setHabits(prev => [...prev, { id: uid(), iconIdx: habitIcon, name: habitName.trim(), streak: 0, done: false, frequency: habitFrequency, targetCount: targetCount, weeklyCount: 0 }])
        }
      }
      setHabitModal(null)
    } catch { showToast('couldn\'t save habit — try again') }
  }

  function reorderHabits(newOrder: Habit[]) {
    setHabits(newOrder)
    if (sbRef.current) {
      newOrder.forEach((h, i) => {
        sbRef.current!.from('habits').update({ sort_order: i }).eq('id', h.id).then(() => {})
      })
    }
  }

  async function deleteHabit(id: string) {
    setHabits(prev => prev.filter(h => h.id !== id))
    if (sbRef.current) {
      const { error } = await sbRef.current.from('habits').delete().eq('id', id)
      if (error) showToast('couldn\'t delete — try again')
    }
  }

  // ── Workout handlers ───────────────────────────────────────────────────────
  function toggleWorkoutDone(exId: string) {
    setWorkoutDone(prev => ({ ...prev, [exId]: !prev[exId] }))
  }

  function openExModal(ex?: Exercise) {
    // Find which day the exercise belongs to (for editing)
    let originalDay = activeDay
    if (ex) {
      for (const d of DAYS) {
        if ((workouts[d] ?? []).some(e => e.id === ex.id)) { originalDay = d; break }
      }
    }
    setExDay(originalDay)
    setExPhase(ex?.phase ?? 'workout')
    setExName(ex?.name ?? '')
    setExCategory(ex?.category ?? 'strength')
    if (ex?.detail) {
      const setsReps = ex.detail.match(/(\d+)\s*[×x]\s*(\d+)/)
      const mins     = ex.detail.match(/^(\d+)\s*min/)
      if (setsReps) { setExSets(parseInt(setsReps[1])); setExReps(parseInt(setsReps[2])) }
      else if (mins) setExDuration(parseInt(mins[1]))
    } else {
      setExSets(3); setExReps(12); setExDuration(20)
    }
    setExModal({ exercise: ex, originalDay })
  }

  function buildDetail(): string {
    return exCategory === 'strength' ? `${exSets} × ${exReps}` : `${exDuration} min`
  }

  function saveExercise() {
    if (!exName.trim()) return
    const detail = buildDetail()
    setWorkouts(prev => {
      const next = { ...prev }
      // If editing, remove from original day
      if (exModal?.exercise && exModal.originalDay) {
        next[exModal.originalDay] = (next[exModal.originalDay] ?? []).filter(e => e.id !== exModal.exercise!.id)
      }
      const dayExs = [...(next[exDay] ?? [])]
      if (exModal?.exercise) {
        dayExs.push({ ...exModal.exercise, name: exName.trim(), detail, category: exCategory, phase: exPhase })
      } else {
        dayExs.push({ id: uid(), category: exCategory, name: exName.trim(), detail, phase: exPhase })
      }
      next[exDay] = dayExs
      return next
    })
    // Switch to the selected day so user sees the result
    setActiveDay(exDay)
    setExModal(null)
  }

  function deleteExercise(exId: string) {
    setWorkouts(prev => ({
      ...prev,
      [activeDay]: (prev[activeDay] ?? []).filter(e => e.id !== exId),
    }))
    setWorkoutDone(prev => { const n = { ...prev }; delete n[exId]; return n })
  }

  function moveWorkoutDay(toDay: Day) {
    setWorkouts(prev => {
      const fromExs = [...(prev[activeDay] ?? [])]
      const toExs   = [...(prev[toDay] ?? [])]
      return { ...prev, [activeDay]: toExs, [toDay]: fromExs }
    })
    setActiveDay(toDay)
  }

  function handleTimerToggle(exId: string, totalSec: number) {
    setTimers(prev => {
      const t = prev[exId] ?? { remaining: totalSec, running: false, total: totalSec }
      if (t.running) {
        clearInterval(timerIntervalsRef.current[exId])
        delete timerIntervalsRef.current[exId]
        return { ...prev, [exId]: { ...t, running: false } }
      } else {
        if (t.remaining <= 0) return prev
        timerIntervalsRef.current[exId] = setInterval(() => {
          setTimers(p => {
            const cur = p[exId]
            if (!cur || cur.remaining <= 1) {
              clearInterval(timerIntervalsRef.current[exId])
              delete timerIntervalsRef.current[exId]
              if (cur && cur.remaining > 0) setWorkoutDone(d => ({ ...d, [exId]: true }))
              return { ...p, [exId]: { ...cur, remaining: 0, running: false, total: cur?.total ?? totalSec } }
            }
            return { ...p, [exId]: { ...cur, remaining: cur.remaining - 1 } }
          })
        }, 1000)
        return { ...prev, [exId]: { ...t, running: true } }
      }
    })
  }

  function handleTimerReset(exId: string, totalSec: number) {
    clearInterval(timerIntervalsRef.current[exId])
    delete timerIntervalsRef.current[exId]
    setTimers(prev => ({ ...prev, [exId]: { remaining: totalSec, running: false, total: totalSec } }))
  }

  // ── Cycle handlers ─────────────────────────────────────────────────────────
  function openCycleModal() {
    setCycleDateDraft(lastPeriodDate)
    setCycleLenDraft(cycleLength)
    setCycleModalOpen(true)
  }

  function saveCycle() {
    setLastPeriodDate(cycleDateDraft)
    setCycleLength(cycleLenDraft)
    const { phase } = getCycleInfo(cycleDateDraft, cycleLenDraft)
    writeKeys({ lastPeriodDate: cycleDateDraft, cycleLength: cycleLenDraft, cyclePhase: phase })
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('user_settings').upsert(
        { user_id: userIdRef.current, last_period_date: cycleDateDraft, cycle_length: cycleLenDraft, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      ).then(() => {})
    }
    setCycleModalOpen(false)
  }

  // ── Workout generation ─────────────────────────────────────────────────────
  function openStatsModal() {
    setStatsDraft(bodyStats ?? DEFAULT_STATS)
    setStatsModalOpen(true)
  }

  async function saveStatsAndGenerate() {
    setBodyStats(statsDraft)
    writeKeys({ bodyStats: statsDraft })
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('user_settings').upsert(
        { user_id: userIdRef.current, body_stats: statsDraft, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      ).then(() => {})
    }
    setStatsModalOpen(false)
    setGenerating(true)
    try {
      const res = await fetch('/api/generate-workout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stats: statsDraft }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      const filled: Record<Day, Exercise[]> = { ...DEFAULT_WORKOUTS }
      for (const day of DAYS) {
        filled[day] = (data.workouts?.[day] ?? []).map((ex: { name: string; detail: string; category?: string; phase?: string }) => ({
          id: uid(), name: ex.name, detail: ex.detail,
          category: (['strength','cardio','yoga'].includes(ex.category ?? '') ? ex.category : 'strength') as WorkoutCategory,
          phase: (['warm_up','workout','cool_down'].includes(ex.phase ?? '') ? ex.phase : 'workout') as WorkoutPhase,
        }))
      }
      setWorkouts(filled)
      setWorkoutDone({})
    } catch { /* API key not set yet */ }
    setGenerating(false)
  }

  return (
    <>
      <style>{`@keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }`}</style>

      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main">

          <AffirmationBanner />

          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>move</div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
              body &amp; <em style={{ color: 'var(--mauve)' }}>movement</em>
            </div>
          </div>

          {/* ── Habits ── */}
          <SectionHeader
            title="habits"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.55, letterSpacing: '0.3px' }}>resets daily</span>
                <EditToggle editing={habitsEditing} onToggle={() => setHabitsEditing(e => !e)} />
              </div>
            }
          />
          <HabitsSection habits={habits} editing={habitsEditing} loading={habitsLoading} onToggle={toggleHabit} onEdit={openHabitModal} onDelete={deleteHabit} onReorder={reorderHabits} />
          <DashedAddBtn label="+ add habit" onClick={() => openHabitModal()} />
          {!habitsLoading && habits.length > 0 && <HabitHeatmap habits={habits} completions={completions} />}

          {/* ── Weekly workouts ── */}
          <SectionHeader
            title="weekly workouts"
            action={
              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  onClick={openStatsModal}
                  disabled={generating}
                  style={{
                    background: generating ? 'rgba(196,120,128,0.08)' : 'none',
                    border: `1px solid ${generating ? 'var(--rose)' : 'var(--line)'}`,
                    borderRadius: 8, padding: '3px 9px',
                    fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase',
                    color: generating ? 'var(--rose)' : 'var(--soft)',
                    cursor: generating ? 'not-allowed' : 'pointer', fontFamily: 'DM Sans, sans-serif',
                  }}
                >
                  {generating ? 'generating...' : 'generate ✦'}
                </button>
                <EditToggle editing={workoutEditing} onToggle={() => setWorkoutEditing(e => !e)} />
              </div>
            }
          />

          {generating ? (
            <div style={{ background: 'linear-gradient(135deg, rgba(168,184,208,0.15), rgba(196,120,128,0.08))', borderRadius: 20, padding: '32px 20px', textAlign: 'center', marginBottom: 10 }}>
              <style>{`@keyframes sparkle-pulse { 0%,100%{opacity:0.5;transform:scale(0.9) rotate(-10deg)} 50%{opacity:1;transform:scale(1.1) rotate(10deg)} }`}</style>
              <Sparkles size={26} color="#4868a8" style={{ display: 'block', margin: '0 auto 12px', animation: 'sparkle-pulse 1.6s ease-in-out infinite' }} />
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: 0 }}>
                building your week...
              </p>
            </div>
          ) : (
            <>
              <WorkoutSection
                workouts={workouts} workoutDone={workoutDone} activeDay={activeDay} editing={workoutEditing}
                onSelectDay={setActiveDay} onToggleDone={toggleWorkoutDone} onEdit={openExModal} onDelete={deleteExercise}
                onMoveDay={moveWorkoutDay}
                timers={timers} onTimerToggle={handleTimerToggle} onTimerReset={handleTimerReset}
              />
              <DashedAddBtn label="+ add exercise" onClick={() => openExModal()} />
            </>
          )}

          {/* ── Body awareness ── */}
          <SectionHeader title="body awareness" />
          <CycleSection lastPeriodDate={lastPeriodDate} cycleLength={cycleLength} onSetup={openCycleModal} />

        </main>
        <BottomNav />
      </div>

      {/* ── Habit modal ── */}
      {habitModal && (
        <BottomModal title={habitModal.habit ? 'edit habit' : 'new habit'} onClose={() => setHabitModal(null)} onSave={saveHabit} saveDisabled={!habitName.trim()}>
          <ModalField label="icon">
            <IconPicker selected={habitIcon} onSelect={setHabitIcon} />
          </ModalField>
          <ModalField label="name">
            <input
              style={fieldStyle}
              value={habitName}
              onChange={e => setHabitName(e.target.value)}
              placeholder="e.g. drink water"
              autoFocus autoCapitalize="none" enterKeyHint="done"
              onKeyDown={e => { if (e.key === 'Enter') saveHabit() }}
            />
          </ModalField>
          <ModalField label="frequency">
            <div style={{ display: 'flex', gap: 8 }}>
              {(['daily', 'weekly'] as const).map(f => (
                <button key={f} type="button" onClick={() => setHabitFrequency(f)} style={{
                  flex: 1, padding: '8px 4px', borderRadius: 12, cursor: 'pointer',
                  border: `1.5px solid ${habitFrequency === f ? 'var(--rose)' : 'var(--line)'}`,
                  background: habitFrequency === f ? 'rgba(238,200,200,0.4)' : 'var(--field)',
                  fontSize: 11, fontWeight: habitFrequency === f ? 700 : 500,
                  color: habitFrequency === f ? 'var(--plum)' : 'var(--soft)',
                  fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                }}>
                  {f}
                </button>
              ))}
            </div>
          </ModalField>
          {habitFrequency === 'weekly' && (
            <ModalField label={`target · ${habitTarget}× per week`}>
              <input
                type="range" min={1} max={7} value={habitTarget}
                onChange={e => setHabitTarget(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--rose)' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--soft)', marginTop: 4 }}>
                <span>1×</span><span>7×</span>
              </div>
            </ModalField>
          )}
        </BottomModal>
      )}

      {/* ── Exercise modal ── */}
      {exModal && (
        <BottomModal title={exModal.exercise ? 'edit exercise' : 'add exercise'} onClose={() => setExModal(null)} onSave={saveExercise} saveDisabled={!exName.trim()}>
          {/* Day picker */}
          <ModalField label="day">
            <div style={{ display: 'flex', gap: 4 }}>
              {DAYS.map(d => (
                <button key={d} type="button" onClick={() => setExDay(d)} style={{
                  flex: 1, padding: '7px 2px', borderRadius: 10,
                  border: `1.5px solid ${exDay === d ? 'var(--rose)' : 'var(--line)'}`,
                  background: exDay === d ? 'rgba(238,200,200,0.4)' : 'var(--field)',
                  fontSize: 10, fontWeight: exDay === d ? 700 : 500,
                  color: exDay === d ? 'var(--plum)' : 'var(--soft)',
                  cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                }}>
                  {d}
                </button>
              ))}
            </div>
          </ModalField>

          {/* Phase picker */}
          <ModalField label="phase">
            <div style={{ display: 'flex', gap: 6 }}>
              {(['warm_up', 'workout', 'cool_down'] as WorkoutPhase[]).map(p => (
                <button key={p} type="button" onClick={() => setExPhase(p)} style={{
                  flex: 1, padding: '7px 4px', borderRadius: 10,
                  border: `1.5px solid ${exPhase === p ? 'var(--rose)' : 'var(--line)'}`,
                  background: exPhase === p ? 'rgba(238,200,200,0.3)' : 'var(--field)',
                  fontSize: 10, fontWeight: exPhase === p ? 700 : 500,
                  color: exPhase === p ? 'var(--plum)' : 'var(--soft)',
                  cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                }}>
                  {PHASE_LABEL[p]}
                </button>
              ))}
            </div>
          </ModalField>

          {/* Category */}
          <ModalField label="category">
            <div style={{ display: 'flex', gap: 8 }}>
              {(Object.keys(CATEGORY_STYLE) as WorkoutCategory[]).map(cat => (
                <button key={cat} type="button" onClick={() => setExCategory(cat)} style={{
                  flex: 1, padding: '9px 4px', borderRadius: 12, cursor: 'pointer',
                  border: `1.5px solid ${exCategory === cat ? CATEGORY_STYLE[cat].color : 'var(--line)'}`,
                  background: exCategory === cat ? CATEGORY_STYLE[cat].bg : 'var(--field)',
                  fontSize: 10, fontWeight: 600,
                  color: exCategory === cat ? CATEGORY_STYLE[cat].color : 'var(--soft)',
                  fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                }}>
                  {CATEGORY_STYLE[cat].label}
                </button>
              ))}
            </div>
          </ModalField>

          {/* Name */}
          <ModalField label="exercise">
            <input style={fieldStyle} value={exName} onChange={e => setExName(e.target.value)} placeholder="e.g. squats" autoFocus autoCapitalize="none" enterKeyHint="next" />
          </ModalField>

          {/* Sets/reps or duration */}
          {exCategory === 'strength' ? (
            <div style={{ display: 'flex', gap: 10 }}>
              <ModalField label="sets">
                <input
                  type="text" inputMode="numeric" pattern="[0-9]*"
                  autoCapitalize="none" enterKeyHint="next"
                  style={{ ...fieldStyle, textAlign: 'center' }}
                  value={exSets}
                  onChange={e => setExSets(Math.max(1, parseInt(e.target.value) || 1))}
                />
              </ModalField>
              <ModalField label="reps">
                <input
                  type="text" inputMode="numeric" pattern="[0-9]*"
                  autoCapitalize="none" enterKeyHint="done"
                  style={{ ...fieldStyle, textAlign: 'center' }}
                  value={exReps}
                  onChange={e => setExReps(Math.max(1, parseInt(e.target.value) || 1))}
                  onKeyDown={e => { if (e.key === 'Enter') saveExercise() }}
                />
              </ModalField>
            </div>
          ) : (
            <ModalField label="duration (min)">
              <input
                type="text" inputMode="numeric" pattern="[0-9]*"
                autoCapitalize="none" enterKeyHint="done"
                style={{ ...fieldStyle, textAlign: 'center' }}
                value={exDuration}
                onChange={e => setExDuration(Math.max(1, parseInt(e.target.value) || 1))}
                onKeyDown={e => { if (e.key === 'Enter') saveExercise() }}
              />
            </ModalField>
          )}
        </BottomModal>
      )}

      {/* ── Cycle setup modal ── */}
      {cycleModalOpen && (
        <BottomModal title="cycle tracker" onClose={() => setCycleModalOpen(false)} onSave={saveCycle} saveDisabled={!cycleDateDraft} saveLabel="save">
          <ModalField label="last period started">
            <input
              type="date"
              value={cycleDateDraft}
              onChange={e => setCycleDateDraft(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
              autoCapitalize="none" enterKeyHint="done"
              style={fieldStyle}
            />
          </ModalField>
          <ModalField label={`average cycle length · ${cycleLenDraft} days`}>
            <input
              type="range"
              min={21} max={45} value={cycleLenDraft}
              onChange={e => setCycleLenDraft(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--rose)' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--soft)', marginTop: 4 }}>
              <span>21 days</span><span>45 days</span>
            </div>
          </ModalField>
          <p style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.5, marginTop: 4 }}>
            haven will calculate your current phase and predict your next period automatically.
          </p>
        </BottomModal>
      )}

      {/* ── Body stats + workout generator modal ── */}
      {statsModalOpen && (
        <BottomModal title="generate my workouts" onClose={() => setStatsModalOpen(false)} onSave={saveStatsAndGenerate} saveLabel="generate ✦" saveDisabled={!statsDraft.goal || !statsDraft.equipment}>
          <ModalField label="fitness level">
            <PillSelect options={['beginner', 'intermediate', 'advanced'] as const} value={statsDraft.level} onChange={v => setStatsDraft(s => ({ ...s, level: v }))} />
          </ModalField>
          <ModalField label="primary goal">
            <PillSelect options={['build strength', 'lose weight', 'improve endurance', 'stay active'] as const} value={statsDraft.goal as 'build strength' | 'lose weight' | 'improve endurance' | 'stay active'} onChange={v => setStatsDraft(s => ({ ...s, goal: v }))} />
          </ModalField>
          <ModalField label="equipment available">
            <PillSelect options={['full gym', 'home gym', 'bodyweight only'] as const} value={statsDraft.equipment as 'full gym' | 'home gym' | 'bodyweight only'} onChange={v => setStatsDraft(s => ({ ...s, equipment: v }))} />
          </ModalField>
          <ModalField label="days per week">
            <PillSelect options={['3', '4', '5', '6'] as const} value={String(statsDraft.daysPerWeek) as '3' | '4' | '5' | '6'} onChange={v => setStatsDraft(s => ({ ...s, daysPerWeek: Number(v) }))} />
          </ModalField>
          <ModalField label="height (optional)">
            <input style={fieldStyle} value={statsDraft.height} onChange={e => setStatsDraft(s => ({ ...s, height: e.target.value }))} placeholder="e.g. 5ft 8in or 172 cm" autoCapitalize="none" enterKeyHint="next" />
          </ModalField>
          <ModalField label="weight (optional)">
            <input style={fieldStyle} value={statsDraft.weight} onChange={e => setStatsDraft(s => ({ ...s, weight: e.target.value }))} placeholder="e.g. 145 lbs or 66 kg" autoCapitalize="none" enterKeyHint="next" />
          </ModalField>
          <ModalField label="notes or limitations">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={statsDraft.notes} onChange={e => setStatsDraft(s => ({ ...s, notes: e.target.value }))} placeholder="injuries, preferences, anything to avoid..." autoCapitalize="none" enterKeyHint="done" rows={2} />
          </ModalField>
        </BottomModal>
      )}

      <Toast message={toast} />
    </>
  )
}
