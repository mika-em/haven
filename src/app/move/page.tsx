'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import IconBubble from '@/components/ui/IconBubble'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

// ── Types ─────────────────────────────────────────────────────────────────────

interface Habit {
  id: string
  iconIdx: number
  name: string
  streak: number
  done: boolean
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

const AFFIRMATIONS = [
  'Take care of your body. It\'s the only place you have to live.',
  'Movement is medicine. Every step counts.',
  'Your body is capable of more than you think.',
  'Rest and recovery are part of the work.',
  'Consistency beats perfection. Show up every day.',
  'How you treat your body reflects how you value yourself.',
  'Progress is progress, no matter how small.',
  'You don\'t have to be extreme. You just have to be consistent.',
  'Strong is not a size. Strong is a commitment.',
  'Every workout is a deposit in your health account.',
]

const CYCLE_PHASES = [
  {
    label: 'menstrual',
    note: 'rest is not laziness right now. iron-rich foods, gentle movement, go slow.',
    icon: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>',
  },
  {
    label: 'follicular',
    note: 'energy rising — great window for hard cognitive work. iron-rich foods support you.',
    icon: '<path d="M12 2c0 0-2 3-2 6s2 6 2 6 2-3 2-6-2-6-2-6z"/><path d="M6 12c0 0 2-2 6-2s6 2 6 2"/>',
  },
  {
    label: 'ovulation',
    note: 'peak energy and confidence. your best window for presentations and hard conversations.',
    icon: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>',
  },
  {
    label: 'luteal',
    note: 'energy dropping — prioritize rest, nourishing food, and lighter tasks.',
    icon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  },
]

const DEFAULT_HABITS: Habit[] = [
  { id: 'h1', iconIdx: 6,  name: 'hydrate',     streak: 3, done: false },
  { id: 'h2', iconIdx: 4,  name: 'move',         streak: 5, done: false },
  { id: 'h3', iconIdx: 3,  name: 'skincare',     streak: 7, done: false },
  { id: 'h4', iconIdx: 0,  name: 'sleep by 10', streak: 0, done: false },
  { id: 'h5', iconIdx: 1,  name: 'gratitude',    streak: 4, done: false },
  { id: 'h6', iconIdx: 7,  name: 'stillness',    streak: 2, done: false },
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

function CheckCircle({ done, onToggle, size = 20 }: { done: boolean; onToggle: () => void; size?: number }) {
  return (
    <button
      onClick={onToggle}
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        border: `1.5px solid ${done ? 'var(--sage-d)' : 'rgba(196,120,128,0.2)'}`,
        background: done ? 'var(--sage)' : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', transition: 'all 0.2s',
      }}
    >
      {done && (
        <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
          <polyline points="2,6 5,9 10,3" />
        </svg>
      )}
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
  width: '100%', background: 'rgba(255,248,248,0.6)',
  border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
  padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none',
  fontFamily: 'DM Sans, sans-serif',
}

// ── Affirmation card ──────────────────────────────────────────────────────────

function AffirmationCard() {
  const [idx, setIdx] = useState(0)
  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(196,120,128,0.08), rgba(138,88,104,0.06))',
      border: '1px solid rgba(255,255,255,0.6)', borderRadius: 20,
      padding: '22px 18px', textAlign: 'center', marginBottom: 10,
    }}>
      <svg
        viewBox="0 0 24 24" width={18} height={18}
        fill="none" stroke="rgba(196,120,128,0.38)" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round"
        style={{ display: 'block', margin: '0 auto 10px' }}
        dangerouslySetInnerHTML={{ __html: ICONS[4].path /* leaf */ }}
      />
      <p style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 18, color: 'var(--mauve)', lineHeight: 1.55, fontWeight: 300,
      }}>
        &ldquo;{AFFIRMATIONS[idx]}&rdquo;
      </p>
      <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--rose)', margin: '12px auto 0', opacity: 0.38 }} />
      <button
        onClick={() => setIdx(i => (i + 1) % AFFIRMATIONS.length)}
        style={{
          marginTop: 12, background: 'none', border: '1px solid var(--line)',
          borderRadius: 8, padding: '5px 12px', fontSize: 10,
          color: 'var(--soft)', cursor: 'pointer',
          fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.5px',
        }}
      >
        another one
      </button>
    </div>
  )
}

// ── Habits section ────────────────────────────────────────────────────────────

function HabitsSection({
  habits, editing,
  onToggle, onEdit, onDelete,
}: {
  habits: Habit[]
  editing: boolean
  onToggle: (id: string) => void
  onEdit: (h: Habit) => void
  onDelete: (id: string) => void
}) {
  if (!habits.length) {
    return (
      <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', padding: '4px 0 8px' }}>
        no habits yet — add your first one
      </p>
    )
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
      {habits.map(h => {
        const ic = ICONS[h.iconIdx] ?? ICONS[0]
        return (
          <div
            key={h.id}
            onClick={editing ? undefined : () => onToggle(h.id)}
            style={{
              background: h.done
                ? 'linear-gradient(135deg, rgba(168,187,160,0.25), rgba(168,187,160,0.12))'
                : 'var(--glass)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${h.done ? 'rgba(168,187,160,0.45)' : 'rgba(255,255,255,0.85)'}`,
              borderRadius: 16, padding: 14,
              cursor: editing ? 'default' : 'pointer',
              transition: 'all 0.2s',
              boxShadow: '0 1px 8px rgba(196,120,128,0.05)',
              position: 'relative', userSelect: 'none',
            }}
          >
            {/* Edit overlay */}
            {editing && (
              <div style={{ position: 'absolute', top: 7, right: 7, display: 'flex', gap: 4 }}>
                <button
                  onClick={(e) => { e.stopPropagation(); onEdit(h) }}
                  style={{
                    width: 22, height: 22, borderRadius: 7, border: 'none',
                    background: 'rgba(168,184,208,0.35)', color: 'var(--mauve)',
                    fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onDelete(h.id) }}
                  style={{
                    width: 22, height: 22, borderRadius: 7, border: 'none',
                    background: 'rgba(196,120,128,0.15)', color: 'var(--rose)',
                    fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>
            )}

            {/* Icon */}
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center',
              marginBottom: 8,
            }}>
              <svg
                viewBox="0 0 24 24" width={13} height={13}
                fill="none" stroke={ic.stroke} strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round"
                dangerouslySetInnerHTML={{ __html: ic.path }}
              />
            </div>

            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--plum)', marginBottom: 3 }}>{h.name}</div>
            <div style={{ fontSize: 10, color: 'var(--soft)' }}>
              streak <strong style={{ color: 'var(--gold)' }}>{h.streak} days</strong>
            </div>

            {/* Check */}
            <div style={{
              width: 16, height: 16, borderRadius: '50%',
              border: `1.5px solid ${h.done ? 'var(--sage-d)' : 'var(--line)'}`,
              background: h.done ? 'var(--sage)' : 'transparent',
              marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {h.done && (
                <svg viewBox="0 0 12 12" width={8} height={8} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
                  <polyline points="2,6 5,9 10,3" />
                </svg>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Workout section — redesigned ─────────────────────────────────────────────

const WORKOUT_COLOR: Record<WorkoutCategory | 'rest', { bg: string; accent: string; label: string }> = {
  strength: { bg: 'rgba(168,184,208,0.3)',  accent: '#4868a8', label: 'strength' },
  cardio:   { bg: 'rgba(238,200,200,0.45)', accent: '#b85868', label: 'cardio'   },
  yoga:     { bg: 'rgba(200,168,112,0.3)',  accent: '#987020', label: 'yoga'     },
  rest:     { bg: 'rgba(196,120,128,0.06)', accent: 'var(--soft)', label: 'rest' },
}
const INTENSITY_BARS: Record<string, number> = { rest: 0, easy: 1, moderate: 2, hard: 3 }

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
function getDayIntensity(exs: Exercise[]): string {
  if (!exs.length) return 'rest'
  const main = exs.filter(e => !e.phase || e.phase === 'workout').length
  return main >= 5 ? 'hard' : main >= 3 ? 'moderate' : 'easy'
}
function getDayProg(exs: Exercise[], done: Record<string, boolean>) {
  if (!exs.length) return { n: 0, total: 0, pct: 0 }
  const n = exs.filter(e => done[e.id]).length
  return { n, total: exs.length, pct: n / exs.length }
}

function WorkoutWeekStrip({ workouts, workoutDone, activeDay, onSelectDay }: {
  workouts: Record<Day, Exercise[]>
  workoutDone: Record<string, boolean>
  activeDay: Day
  onSelectDay: (d: Day) => void
}) {
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', left: 18, right: 18, top: 46, height: 1, background: 'var(--line)' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
        {DAYS.map((d, i) => {
          const exs    = workouts[d] ?? []
          const type   = getDayType(exs)
          const col    = WORKOUT_COLOR[type]
          const prog   = getDayProg(exs, workoutDone)
          const active = d === activeDay
          const bars   = INTENSITY_BARS[getDayIntensity(exs)]
          const dur    = Math.max(0, exs.length * 4)

          return (
            <button key={d} onClick={() => onSelectDay(d)}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 1, background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', minWidth: 0 }}>
              <span style={{ fontSize: 9, fontWeight: active ? 700 : 500, color: active ? 'var(--plum)' : 'var(--soft)', letterSpacing: '0.3px', fontFamily: 'DM Sans, sans-serif' }}>{d}</span>
              <div style={{ position: 'relative', width: 36, height: 36 }}>
                {active && (
                  <motion.div layoutId="active-day-ring"
                    style={{ position: 'absolute', inset: -3, borderRadius: '50%', background: 'var(--plum)' }}
                    transition={{ type: 'spring', stiffness: 350, damping: 30 }} />
                )}
                <div style={{ position: 'relative', width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', background: col.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {prog.total > 0 && !active && (
                    <motion.div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: col.accent, opacity: 0.35 }}
                      animate={{ height: `${prog.pct * 100}%` }} transition={{ type: 'spring', stiffness: 200, damping: 30 }} />
                  )}
                  <span style={{ position: 'relative', fontFamily: 'Cormorant Garamond, serif', fontSize: 14, fontWeight: 500, color: active ? col.accent : 'var(--plum)' }}>
                    {prog.total > 0 && prog.n === prog.total ? '✓' : i + 1}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 2 }}>
                {[0,1,2].map(j => <div key={j} style={{ width: 4, height: 4, borderRadius: '50%', background: j < bars ? (active ? 'var(--plum)' : col.accent) : 'var(--line)', opacity: j < bars ? 0.7 : 1 }} />)}
              </div>
              <span style={{ fontSize: 9, color: active ? 'var(--plum)' : 'var(--soft)', fontWeight: active ? 600 : 400, fontFamily: 'DM Sans, sans-serif' }}>
                {dur > 0 ? `${dur}m` : '—'}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function WorkoutHeroBlock({ day, workouts, workoutDone, dayIdx }: {
  day: Day; workouts: Record<Day, Exercise[]>; workoutDone: Record<string, boolean>; dayIdx: number
}) {
  const exs   = workouts[day] ?? []
  const type  = getDayType(exs)
  const col   = WORKOUT_COLOR[type]
  const prog  = getDayProg(exs, workoutDone)
  const bars  = INTENSITY_BARS[getDayIntensity(exs)]
  const inten = getDayIntensity(exs)
  const dur   = Math.max(10, exs.length * 4)

  return (
    <div style={{ position: 'relative', paddingTop: 6 }}>
      <div style={{ position: 'absolute', top: -4, right: 0, fontSize: 110, lineHeight: 1, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'transparent', WebkitTextStroke: `1px ${col.accent}`, opacity: 0.25, userSelect: 'none', pointerEvents: 'none' }}>
        {dayIdx + 1}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', background: col.bg, color: col.accent, padding: '4px 10px', borderRadius: 20, fontFamily: 'DM Sans, sans-serif' }}>
          {col.label}
        </span>
      </div>
      <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 38, color: 'var(--plum)', lineHeight: 0.95, marginBottom: 14 }}>
        {getDayFocus(exs)}
      </div>
      {exs.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--plum)' }}>{dur}</span>
            <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.3px', textTransform: 'uppercase', color: 'var(--soft)' }}>min</span>
          </div>
          <div style={{ width: 1, height: 14, background: 'var(--line)' }} />
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--plum)' }}>{exs.length}</span>
            <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.3px', textTransform: 'uppercase', color: 'var(--soft)' }}>exercises</span>
          </div>
          <div style={{ width: 1, height: 14, background: 'var(--line)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ display: 'flex', gap: 2 }}>
              {[0,1,2].map(j => <div key={j} style={{ width: 4, height: 10, borderRadius: 2, background: j < bars ? col.accent : 'var(--line)' }} />)}
            </div>
            <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.3px', textTransform: 'uppercase', color: 'var(--soft)' }}>{inten}</span>
          </div>
        </div>
      )}
      {prog.total > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
            <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)' }}>progress</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
              <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, color: 'var(--plum)' }}>{prog.n}</span>
              <span style={{ fontSize: 12, color: 'var(--soft)' }}>/ {prog.total}</span>
            </div>
          </div>
          <div style={{ height: 4, borderRadius: 2, background: 'rgba(196,120,128,0.1)', overflow: 'hidden' }}>
            <motion.div style={{ height: '100%', borderRadius: 2, background: col.accent }}
              animate={{ width: `${prog.pct * 100}%` }} transition={{ type: 'spring', stiffness: 200, damping: 30 }} />
          </div>
        </div>
      )}
    </div>
  )
}

function WorkoutExerciseRow({ exercise, index, done, accent, onToggle, onEdit, onDelete, editing }: {
  exercise: Exercise; index: number; done: boolean; accent: string
  onToggle: () => void; onEdit: () => void; onDelete: () => void; editing: boolean
}) {
  return (
    <motion.div animate={{ opacity: done ? 0.45 : 1 }}
      style={{ display: 'flex', alignItems: 'flex-start', gap: 12, paddingTop: 14, paddingBottom: 14, borderBottom: '1px solid rgba(196,120,128,0.07)' }}>
      <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: accent, opacity: 0.65, lineHeight: 1, paddingTop: 2, flexShrink: 0, minWidth: 22 }}>
        {String(index + 1).padStart(2, '0')}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--plum)', lineHeight: 1.2, textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', textDecorationThickness: '1px' }}>
          {exercise.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
          {exercise.detail && (
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 14, color: 'var(--mauve)' }}>{exercise.detail}</span>
          )}
          {exercise.phase && (
            <>
              <div style={{ width: 1, height: 10, background: 'var(--line)' }} />
              <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', color: accent, opacity: 0.8 }}>
                {PHASE_LABEL[exercise.phase]}
              </span>
            </>
          )}
        </div>
      </div>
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
      <motion.button onClick={onToggle} whileTap={{ scale: 0.88 }}
        animate={{ background: done ? accent : 'transparent', borderColor: done ? accent : 'rgba(196,120,128,0.3)' } as Record<string,string>}
        style={{ width: 26, height: 26, borderRadius: '50%', border: '1.5px solid', flexShrink: 0, marginTop: 2, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 11 }}>
        <AnimatePresence>
          {done && (
            <motion.span key="ck" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}>✓</motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </motion.div>
  )
}

function WorkoutSection({
  workouts, workoutDone, activeDay, editing,
  onSelectDay, onToggleDone, onEdit, onDelete,
}: {
  workouts: Record<Day, Exercise[]>
  workoutDone: Record<string, boolean>
  activeDay: Day
  editing: boolean
  onSelectDay: (d: Day) => void
  onToggleDone: (id: string) => void
  onEdit: (ex: Exercise) => void
  onDelete: (id: string) => void
}) {
  const exercises = workouts[activeDay] ?? []
  const dayIdx    = DAYS.indexOf(activeDay)
  const type      = getDayType(exercises)
  const col       = WORKOUT_COLOR[type]
  const prog      = getDayProg(exercises, workoutDone)

  return (
    <>
      <WorkoutWeekStrip workouts={workouts} workoutDone={workoutDone} activeDay={activeDay} onSelectDay={onSelectDay} />
      <div style={{ height: 1, background: 'var(--line)', margin: '20px 0' }} />
      <AnimatePresence mode="wait">
        <motion.div key={activeDay} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
          <WorkoutHeroBlock day={activeDay} workouts={workouts} workoutDone={workoutDone} dayIdx={dayIdx} />
          {exercises.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '22px 0 0' }}>
                <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)' }}>the work</span>
                <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>
              <div>
                {exercises.map((ex, i) => (
                  <WorkoutExerciseRow key={ex.id} exercise={ex} index={i} done={!!workoutDone[ex.id]} accent={col.accent}
                    onToggle={() => onToggleDone(ex.id)} onEdit={() => onEdit(ex)} onDelete={() => onDelete(ex.id)} editing={editing} />
                ))}
              </div>
            </>
          )}
          {exercises.length === 0 && (
            <div style={{ textAlign: 'center', padding: '36px 0' }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', lineHeight: 1.7 }}>
                rest is part of the practice.<br />return tomorrow.
              </p>
            </div>
          )}
          {exercises.length > 0 && prog.pct === 1 && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
              style={{ textAlign: 'center', marginTop: 24 }}>
              <div style={{ display: 'inline-block', padding: '16px 28px', borderRadius: 18, background: col.bg }}>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--plum)', margin: '0 0 4px' }}>session complete.</p>
                <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', color: col.accent, margin: 0 }}>well done</p>
              </div>
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  )
}

// ── Cycle helpers ─────────────────────────────────────────────────────────────

function getMondayOfWeek(): string {
  const d = new Date()
  const day = d.getDay() // 0=Sun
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
  options: T[], value: T, onChange: (v: T) => void
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map(o => (
        <button key={o} type="button" onClick={() => onChange(o)} style={{
          padding: '6px 12px', borderRadius: 10,
          border: `1.5px solid ${o === value ? 'var(--rose)' : 'var(--line)'}`,
          background: o === value ? 'rgba(238,200,200,0.4)' : 'rgba(255,248,248,0.5)',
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
          {/* Day + countdown */}
          <div style={{ fontSize: 12, color: 'var(--plum)', marginBottom: 10 }}>
            <span style={{ fontWeight: 600 }}>day {info.day}</span>
            <span style={{ color: 'var(--soft)' }}> of {cycleLength} · next period in </span>
            <span style={{ fontWeight: 600 }}>{info.daysLeft} day{info.daysLeft !== 1 ? 's' : ''}</span>
          </div>

          {/* Phase indicator — visual only, not interactive */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {CYCLE_PHASES.map((p, i) => (
              <div key={i} style={{
                flex: 1, padding: '9px 4px', borderRadius: 12,
                border: `1.5px solid ${i === info.phase ? 'var(--rose)' : 'var(--line)'}`,
                background: i === info.phase ? 'rgba(238,200,200,0.35)' : 'rgba(255,248,248,0.5)',
                opacity: i === info.phase ? 1 : 0.38,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg viewBox="0 0 24 24" width={16} height={16} fill="none"
                  stroke={i === info.phase ? 'var(--rose)' : 'var(--soft)'}
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: p.icon }}
                />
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

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MovePage() {
  // Habits
  const [habits, setHabits]               = useState<Habit[]>(DEFAULT_HABITS)
  const [habitsEditing, setHabitsEditing] = useState(false)
  const [habitModal, setHabitModal]       = useState<{ habit?: Habit } | null>(null)
  const [habitName, setHabitName]         = useState('')
  const [habitIcon, setHabitIcon]         = useState(0)

  // Workouts
  const [workouts, setWorkouts]           = useState<Record<Day, Exercise[]>>(DEFAULT_WORKOUTS)
  const [workoutDone, setWorkoutDone]     = useState<Record<string, boolean>>({})
  const [workoutsLoaded, setWorkoutsLoaded] = useState(false)
  const [activeDay, setActiveDay]     = useState<Day>('Mon')
  const [workoutEditing, setWorkoutEditing] = useState(false)
  const [exModal, setExModal]       = useState<{ exercise?: Exercise } | null>(null)
  const [exName, setExName]         = useState('')
  const [exSets, setExSets]         = useState(3)
  const [exReps, setExReps]         = useState(12)
  const [exDuration, setExDuration] = useState(20)
  const [exCategory, setExCategory] = useState<WorkoutCategory>('strength')

  // Cycle
  const [lastPeriodDate, setLastPeriodDate] = useState('')
  const [cycleLength, setCycleLength]       = useState(28)
  const [cycleModalOpen, setCycleModalOpen] = useState(false)
  const [cycleDateDraft, setCycleDateDraft] = useState('')
  const [cycleLenDraft, setCycleLenDraft]   = useState(28)

  // Body stats + workout generation
  const [bodyStats, setBodyStats]       = useState<BodyStats | null>(null)
  const [statsModalOpen, setStatsModalOpen] = useState(false)
  const [statsDraft, setStatsDraft]     = useState<BodyStats>(DEFAULT_STATS)
  const [generating, setGenerating]     = useState(false)

  // Supabase refs
  const sbRef     = useRef<SupabaseClient | null>(null)
  const userIdRef = useRef<string | null>(null)
  const lsOnly    = useRef(false)

  // ── Boot: detect auth, load habits ────────────────────────────────────────
  useEffect(() => {
    const todayDay = DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1]
    setActiveDay(todayDay)

    // Load cycle + stats from localStorage as initial fallback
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

          // Load workouts + habits + settings in parallel
          const [{ data: habitsData }, { data: completions }, { data: wData }, { data: settingsData }] = await Promise.all([
            sb.from('habits').select('id, name, icon, streak').eq('user_id', user.id).order('created_at'),
            sb.from('habit_completions').select('habit_id').eq('user_id', user.id).eq('date', WEEK_START),
            sb.from('user_workouts').select('workouts, workout_done').eq('user_id', user.id).maybeSingle(),
            sb.from('user_settings').select('last_period_date, cycle_length, body_stats').eq('user_id', user.id).maybeSingle(),
          ])

          // Load workouts from Supabase, fall back to localStorage
          if (wData) {
            setWorkouts((wData.workouts as Record<Day, Exercise[]>) ?? DEFAULT_WORKOUTS)
            setWorkoutDone((wData.workout_done as Record<string, boolean>) ?? {})
          } else {
            setWorkouts(readKey('workouts', DEFAULT_WORKOUTS))
            setWorkoutDone(readKey('workoutDone', {}))
          }
          setWorkoutsLoaded(true)

          // Load cycle + body stats from Supabase
          if (settingsData) {
            if (settingsData.last_period_date) setLastPeriodDate(settingsData.last_period_date as string)
            if (settingsData.cycle_length)     setCycleLength(settingsData.cycle_length as number)
            if (settingsData.body_stats)       setBodyStats(settingsData.body_stats as BodyStats)
          }

          if (habitsData?.length) {
            const doneSet = new Set((completions ?? []).map((c: { habit_id: string }) => c.habit_id))
            setHabits(habitsData.map((h: { id: string; name: string; icon: string; streak: number }) => ({
              id:      h.id,
              iconIdx: parseInt(h.icon, 10) || 0,
              name:    h.name,
              streak:  h.streak,
              done:    doneSet.has(h.id),
            })))
          } else if (!habitsData?.length) {
            // First time — seed default habits into DB
            const inserts = DEFAULT_HABITS.map(h => ({
              user_id: user.id,
              name:    h.name,
              icon:    String(h.iconIdx),
              streak:  0,
            }))
            const { data: seeded } = await sb.from('habits').insert(inserts).select('id, name, icon, streak')
            if (seeded) {
              setHabits(seeded.map((h: { id: string; name: string; icon: string; streak: number }, i: number) => ({
                id:      h.id,
                iconIdx: parseInt(h.icon, 10) || (DEFAULT_HABITS[i]?.iconIdx ?? 0),
                name:    h.name,
                streak:  h.streak,
                done:    false,
              })))
            }
          }
          return
        }
      }
      // Unauthenticated
      lsOnly.current = true
      setHabits(readKey('habits', DEFAULT_HABITS))
      setWorkouts(readKey('workouts', DEFAULT_WORKOUTS))
      setWorkoutDone(readKey('workoutDone', {}))
      setWorkoutsLoaded(true)
    }
    boot()
  }, [])

  // Persist workouts — gated until loaded, Supabase when authenticated else localStorage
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
        // Fallback to localStorage if Supabase fails (e.g. table missing)
        if (error) writeKeys({ workouts, workoutDone })
      }, 800)
      return () => clearTimeout(timer)
    } else {
      writeKeys({ workouts, workoutDone })
    }
  }, [workouts, workoutDone, workoutsLoaded])
  // cyclePhase is derived and saved inside saveCycle()
  // Persist habits to localStorage when in unauthenticated mode
  useEffect(() => { if (lsOnly.current) writeKeys({ habits }) }, [habits])

  // ── Habits handlers ────────────────────────────────────────────────────────
  async function toggleHabit(id: string) {
    const h = habits.find(x => x.id === id)
    if (!h) return
    const nowDone   = !h.done
    const newStreak = nowDone ? h.streak + 1 : Math.max(0, h.streak - 1)

    // Optimistic UI update
    setHabits(prev => prev.map(x => x.id === id ? { ...x, done: nowDone, streak: newStreak } : x))

    if (sbRef.current && userIdRef.current) {
      const sb = sbRef.current
      if (nowDone) {
        await sb.from('habit_completions').upsert(
          { user_id: userIdRef.current, habit_id: id, date: WEEK_START },
          { onConflict: 'habit_id,date' }
        )
      } else {
        await sb.from('habit_completions')
          .delete().eq('habit_id', id).eq('user_id', userIdRef.current).eq('date', WEEK_START)
      }
      await sb.from('habits').update({ streak: newStreak }).eq('id', id)
    }
  }

  function openHabitModal(h?: Habit) {
    setHabitName(h?.name ?? '')
    setHabitIcon(h?.iconIdx ?? 0)
    setHabitModal({ habit: h })
  }

  async function saveHabit() {
    if (!habitName.trim()) return

    if (sbRef.current && userIdRef.current) {
      const sb = sbRef.current
      if (habitModal?.habit) {
        await sb.from('habits')
          .update({ name: habitName.trim(), icon: String(habitIcon) })
          .eq('id', habitModal.habit.id)
        setHabits(prev => prev.map(h =>
          h.id === habitModal.habit!.id ? { ...h, name: habitName.trim(), iconIdx: habitIcon } : h
        ))
      } else {
        const { data } = await sb.from('habits').insert({
          user_id: userIdRef.current,
          name:    habitName.trim(),
          icon:    String(habitIcon),
          streak:  0,
        }).select('id').single()
        if (data) {
          setHabits(prev => [...prev, { id: data.id, iconIdx: habitIcon, name: habitName.trim(), streak: 0, done: false }])
        }
      }
    } else {
      if (habitModal?.habit) {
        setHabits(prev => prev.map(h =>
          h.id === habitModal.habit!.id ? { ...h, name: habitName.trim(), iconIdx: habitIcon } : h
        ))
      } else {
        setHabits(prev => [...prev, { id: uid(), iconIdx: habitIcon, name: habitName.trim(), streak: 0, done: false }])
      }
    }
    setHabitModal(null)
  }

  async function deleteHabit(id: string) {
    setHabits(prev => prev.filter(h => h.id !== id))
    if (sbRef.current) {
      await sbRef.current.from('habits').delete().eq('id', id)
    }
  }

  // ── Workout handlers ─────────────────────────────────────────────────────
  function toggleWorkoutDone(exId: string) {
    setWorkoutDone(prev => ({ ...prev, [exId]: !prev[exId] }))
  }

  function openExModal(ex?: Exercise) {
    const cat = ex?.category ?? 'strength'
    setExName(ex?.name ?? '')
    setExCategory(cat)
    // Parse existing detail back into typed fields
    if (ex?.detail) {
      const setsReps = ex.detail.match(/(\d+)\s*[×x]\s*(\d+)/)
      const mins     = ex.detail.match(/^(\d+)\s*min/)
      if (setsReps) { setExSets(parseInt(setsReps[1])); setExReps(parseInt(setsReps[2])) }
      else if (mins) setExDuration(parseInt(mins[1]))
    } else {
      setExSets(3); setExReps(12); setExDuration(20)
    }
    setExModal({ exercise: ex })
  }

  function buildDetail(): string {
    return exCategory === 'strength' ? `${exSets} × ${exReps}` : `${exDuration} min`
  }

  function saveExercise() {
    if (!exName.trim()) return
    const detail = buildDetail()
    setWorkouts(prev => {
      const dayExs = [...(prev[activeDay] ?? [])]
      if (exModal?.exercise) {
        const idx = dayExs.findIndex(e => e.id === exModal.exercise!.id)
        if (idx !== -1) dayExs[idx] = { ...dayExs[idx], name: exName.trim(), detail, category: exCategory }
      } else {
        dayExs.push({ id: uid(), category: exCategory, name: exName.trim(), detail })
      }
      return { ...prev, [activeDay]: dayExs }
    })
    setExModal(null)
  }

  function deleteExercise(exId: string) {
    setWorkouts(prev => ({
      ...prev,
      [activeDay]: (prev[activeDay] ?? []).filter(e => e.id !== exId),
    }))
    setWorkoutDone(prev => { const n = { ...prev }; delete n[exId]; return n })
  }

  // ── Cycle handlers ───────────────────────────────────────────────────────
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
      )
    }
    setCycleModalOpen(false)
  }

  // ── Workout generation ───────────────────────────────────────────────────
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
      )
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
        filled[day] = (data.workouts?.[day] ?? []).map((ex: { name: string; detail: string; category?: string }) => ({
          id: uid(), name: ex.name, detail: ex.detail,
          category: (['strength','cardio','yoga'].includes(ex.category ?? '') ? ex.category : 'strength') as WorkoutCategory,
        }))
      }
      setWorkouts(filled)
      setWorkoutDone({})
    } catch { /* API key not set yet — silently skip */ }
    setGenerating(false)
  }

  return (
    <>
      <style>{`@keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }`}</style>

      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main">

          {/* Greeting */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>
              move
            </div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
              body &amp; <em style={{ color: 'var(--rose)' }}>habits</em>
            </div>
          </div>

          {/* Affirmation */}
          <AffirmationCard />

          {/* ── Habits ── */}
          <SectionHeader
            title="daily habits"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.55, letterSpacing: '0.3px' }}>resets monday</span>
                <EditToggle editing={habitsEditing} onToggle={() => setHabitsEditing(e => !e)} />
              </div>
            }
          />
          <HabitsSection
            habits={habits}
            editing={habitsEditing}
            onToggle={toggleHabit}
            onEdit={openHabitModal}
            onDelete={deleteHabit}
          />
          {habitsEditing && <DashedAddBtn label="+ add habit" onClick={() => openHabitModal()} />}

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
                    cursor: generating ? 'not-allowed' : 'pointer',
                    fontFamily: 'DM Sans, sans-serif',
                  }}
                >
                  {generating ? 'generating...' : 'generate ✦'}
                </button>
                <EditToggle editing={workoutEditing} onToggle={() => setWorkoutEditing(e => !e)} />
              </div>
            }
          />
          <WorkoutSection
            workouts={workouts}
            workoutDone={workoutDone}
            activeDay={activeDay}
            editing={workoutEditing}
            onSelectDay={setActiveDay}
            onToggleDone={toggleWorkoutDone}
            onEdit={openExModal}
            onDelete={deleteExercise}
          />
          {workoutEditing && <DashedAddBtn label="+ add exercise" onClick={() => openExModal()} />}

          {/* ── Body awareness ── */}
          <SectionHeader title="body awareness" />
          <CycleSection
            lastPeriodDate={lastPeriodDate}
            cycleLength={cycleLength}
            onSetup={openCycleModal}
          />

        </main>
        <BottomNav />
      </div>

      {/* ── Habit modal ── */}
      {habitModal && (
        <BottomModal
          title={habitModal.habit ? 'edit habit' : 'new habit'}
          onClose={() => setHabitModal(null)}
          onSave={saveHabit}
          saveDisabled={!habitName.trim()}
        >
          <ModalField label="icon">
            <IconPicker selected={habitIcon} onSelect={setHabitIcon} />
          </ModalField>
          <ModalField label="name">
            <input
              style={fieldStyle}
              value={habitName}
              onChange={e => setHabitName(e.target.value)}
              placeholder="e.g. drink water"
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') saveHabit() }}
            />
          </ModalField>
        </BottomModal>
      )}

      {/* ── Exercise modal ── */}
      {exModal && (
        <BottomModal
          title={exModal.exercise ? 'edit exercise' : 'add exercise'}
          onClose={() => setExModal(null)}
          onSave={saveExercise}
          saveDisabled={!exName.trim()}
        >
          <ModalField label="category">
            <div style={{ display: 'flex', gap: 8 }}>
              {(Object.keys(CATEGORY_STYLE) as WorkoutCategory[]).map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setExCategory(cat)}
                  style={{
                    flex: 1, padding: '9px 4px', borderRadius: 12, cursor: 'pointer',
                    border: `1.5px solid ${exCategory === cat ? CATEGORY_STYLE[cat].color : 'var(--line)'}`,
                    background: exCategory === cat ? CATEGORY_STYLE[cat].bg : 'rgba(255,248,248,0.5)',
                    fontSize: 10, fontWeight: 600,
                    color: exCategory === cat ? CATEGORY_STYLE[cat].color : 'var(--soft)',
                    fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
                  }}
                >
                  {CATEGORY_STYLE[cat].label}
                </button>
              ))}
            </div>
          </ModalField>
          <ModalField label="exercise">
            <input style={fieldStyle} value={exName} onChange={e => setExName(e.target.value)} placeholder="e.g. squats" autoFocus />
          </ModalField>
          {exCategory === 'strength' ? (
            <div style={{ display: 'flex', gap: 10 }}>
              <ModalField label="sets">
                <input
                  type="number" min={1} max={20}
                  style={{ ...fieldStyle, textAlign: 'center' }}
                  value={exSets}
                  onChange={e => setExSets(Math.max(1, parseInt(e.target.value) || 1))}
                />
              </ModalField>
              <ModalField label="reps">
                <input
                  type="number" min={1} max={200}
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
                type="number" min={1} max={300}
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
        <BottomModal
          title="cycle tracker"
          onClose={() => setCycleModalOpen(false)}
          onSave={saveCycle}
          saveDisabled={!cycleDateDraft}
          saveLabel="save"
        >
          <ModalField label="last period started">
            <input
              type="date"
              value={cycleDateDraft}
              onChange={e => setCycleDateDraft(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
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
        <BottomModal
          title="generate my workouts"
          onClose={() => setStatsModalOpen(false)}
          onSave={saveStatsAndGenerate}
          saveLabel="generate ✦"
          saveDisabled={!statsDraft.goal || !statsDraft.equipment}
        >
          <ModalField label="fitness level">
            <PillSelect
              options={['beginner', 'intermediate', 'advanced'] as const}
              value={statsDraft.level}
              onChange={v => setStatsDraft(s => ({ ...s, level: v }))}
            />
          </ModalField>
          <ModalField label="primary goal">
            <PillSelect
              options={['build strength', 'lose weight', 'improve endurance', 'stay active'] as const}
              value={statsDraft.goal as 'build strength' | 'lose weight' | 'improve endurance' | 'stay active'}
              onChange={v => setStatsDraft(s => ({ ...s, goal: v }))}
            />
          </ModalField>
          <ModalField label="equipment available">
            <PillSelect
              options={['full gym', 'home gym', 'bodyweight only'] as const}
              value={statsDraft.equipment as 'full gym' | 'home gym' | 'bodyweight only'}
              onChange={v => setStatsDraft(s => ({ ...s, equipment: v }))}
            />
          </ModalField>
          <ModalField label="days per week">
            <PillSelect
              options={['3', '4', '5', '6'] as const}
              value={String(statsDraft.daysPerWeek) as '3' | '4' | '5' | '6'}
              onChange={v => setStatsDraft(s => ({ ...s, daysPerWeek: Number(v) }))}
            />
          </ModalField>
          <ModalField label="height (optional)">
            <input style={fieldStyle} value={statsDraft.height} onChange={e => setStatsDraft(s => ({ ...s, height: e.target.value }))} placeholder="e.g. 5ft 8in or 172 cm" />
          </ModalField>
          <ModalField label="weight (optional)">
            <input style={fieldStyle} value={statsDraft.weight} onChange={e => setStatsDraft(s => ({ ...s, weight: e.target.value }))} placeholder="e.g. 145 lbs or 66 kg" />
          </ModalField>
          <ModalField label="notes or limitations">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={statsDraft.notes} onChange={e => setStatsDraft(s => ({ ...s, notes: e.target.value }))} placeholder="injuries, preferences, anything to avoid..." rows={2} />
          </ModalField>
        </BottomModal>
      )}
    </>
  )
}
