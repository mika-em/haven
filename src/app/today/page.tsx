'use client'
// Source of truth: Supabase. Local state is a mirror only.
// Always read from Supabase on mount. Always write to Supabase immediately on change.

import { useEffect, useMemo, useRef, useState, Fragment } from 'react'
import {
  DndContext, closestCenter, PointerSensor, TouchSensor,
  useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, useSortable, verticalListSortingStrategy, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Sparkles } from 'lucide-react'
import { useAffirmations } from '@/lib/affirmations'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import IconBubble from '@/components/ui/IconBubble'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type Card,
  formatDur, parseDur, toPickerTime, fromPickerTime,
  timeToMinutes, minutesToTime, formatTimeDisplay, insertCardSorted,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE, buildFreshDay,
  readRoutines, saveRoutines, isOnboarded, markOnboarded, localDateStr,
} from '@/lib/schedule'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useSparkle, SparkleParticles } from '@/components/ui/Sparkle'
import { Skeleton } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'
import { HAPTIC } from '@/lib/haptic'
import { useDailyContext } from '@/lib/dailyContext'
import { getNightModeOff } from '@/lib/theme'
import { FullScreenFlow, type FlowStep } from '@/components/ui/FullScreenFlow'
import AILoadingScreen from '@/components/ui/AILoadingScreen'
import MiddayCheckin from '@/components/ui/MiddayCheckin'
import ModalOverlay from '@/components/ui/ModalOverlay'
import { HABIT_BURST_COLORS } from '@/components/ui/Sparkle'
import { type Habit, type HabitCompletion, isDueOn, currentStreak as habitCurrentStreak } from '@/lib/habits'
import HabitModal, { type HabitFormData } from '@/components/ui/HabitModal'

// ── Section routing ───────────────────────────────────────────────────────────

const DEFAULT_EVENING_CUTOFF_MINS = 21 * 60 + 30  // 21:30 default

function getMorningEndMins(wakeTime: string, morningCards: Card[]): number {
  const t = timeToMinutes(wakeTime)
  if (t === null) return 9 * 60
  const totalDur = morningCards.reduce((sum, c) => sum + (c.dur || 0), 0)
  return t + Math.max(totalDur, 60)
}

type SectionId = 'morning' | 'main' | 'evening'

function getTargetSection(time: string, morningEndMins: number, eveningCutoffMins: number): SectionId {
  const t = timeToMinutes(time)
  if (t === null) return 'morning'
  if (t >= eveningCutoffMins) return 'evening'
  if (t < morningEndMins) return 'morning'
  return 'main'
}

// ── Section data model ────────────────────────────────────────────────────────

interface Section { id: string; title: string; cards: Card[] }

interface CarryoverItem { id: string; label: string; time: string; dur: number; iconIdx: number; isFromCard: boolean }

interface QuickTask { id: string; text: string; done: boolean }

// Alias Habit from lib/habits for habits in today view
type TodayHabit = Habit
type TodayHabitComp = HabitCompletion

type ModalState =
  | { type: 'add-card'; prefillTime?: string }
  | { type: 'edit-card'; card: Card }
  | null

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

const TODAY = localDateStr()
const YESTERDAY = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return localDateStr(d) })()
const DAY_BEFORE_YESTERDAY = (() => { const d = new Date(); d.setDate(d.getDate() - 2); return localDateStr(d) })()

const MORNING_PHRASES = [
  'show up for yourself ✦',
  'today is still unwritten ✦',
  'one thing at a time ✦',
  'you have what you need ✦',
  'small moves, real progress ✦',
  'this day is yours ✦',
]

const AFTERNOON_PHRASES = [
  'the day isn\'t over yet ✦',
  'still time to make it count ✦',
  'afternoon reset. you\'ve got this ✦',
  'keep going, you\'re doing it ✦',
]

const EVENING_PHRASES = [
  'you showed up today ✦',
  'rest is part of the work ✦',
  'tonight, let it be enough ✦',
  'you made it through ✦',
]

const DAY_SEED = Math.floor(Date.now() / 86400000)
const CURRENT_HOUR = new Date().getHours()
const DAILY_PHRASES = CURRENT_HOUR < 12 ? MORNING_PHRASES : CURRENT_HOUR < 17 ? AFTERNOON_PHRASES : EVENING_PHRASES
const DAILY_TITLE = DAILY_PHRASES[DAY_SEED % DAILY_PHRASES.length]

const FIXED_SECTIONS: SectionId[] = ['morning', 'main', 'evening']

function ensureSections(raw: Section[]): Section[] {
  // Always return exactly 3 sections in the right order, migrating old data
  const byId: Record<string, Section> = {}
  for (const s of raw) byId[s.id] = s
  return FIXED_SECTIONS.map(id => byId[id] ?? { id, title: '', cards: [] })
}

// Always rebuild morning/evening from the current routine templates so that
// edits in the Routines page are immediately reflected. The main section is
// taken from the stored schedule unchanged. Done-states for routine cards are
// preserved by matching on card id.
function mergeRoutines(stored: Section[], morning: Card[], evening: Card[]): Section[] {
  const fresh = buildFreshDay(morning, evening)
  const storedById: Record<string, Section> = {}
  for (const s of stored) storedById[s.id] = s

  return fresh.map(s => {
    if (s.id === 'main') {
      return storedById['main'] ?? s
    }
    const savedSection = storedById[s.id]
    if (!savedSection) return s

    const templateIds = new Set(s.cards.map(c => c.id))
    const savedById: Record<string, Card> = {}
    for (const c of savedSection.cards) savedById[c.id] = c

    // Cards the user added today (not from any routine template)
    const extraCards = savedSection.cards.filter(c => !templateIds.has(c.id) && !c.routine)

    // All template cards, preserving done-state for any that exist in the stored schedule
    const mergedCards = s.cards.map(c => ({ ...c, done: savedById[c.id]?.done ?? false }))

    return { ...s, cards: [...mergedCards, ...extraCards] }
  })
}


// ── SwipeRow ──────────────────────────────────────────────────────────────────

function SwipeRow({ onComplete, done, onEdit, onDelete, deleteLabel = 'delete', lSnap = -128, children }: {
  onComplete: () => void; done: boolean
  onEdit?: () => void; onDelete?: () => void; deleteLabel?: string; lSnap?: number
  children: React.ReactNode
}) {
  const startX     = useRef(0)
  const [swipeX, setSwipeX] = useState(0)
  const [snappedLeft, setSnappedLeft] = useState(false)
  const R_THRESHOLD = 72
  const L_SNAP      = lSnap

  function handleTouchStart(e: React.TouchEvent) {
    startX.current = e.touches[0].clientX
  }

  function handleTouchMove(e: React.TouchEvent) {
    const dx = e.touches[0].clientX - startX.current
    if (snappedLeft) { setSwipeX(Math.min(0, L_SNAP + dx)); return }
    if (done && dx > 0) return
    if (dx > 0) setSwipeX(Math.min(dx, R_THRESHOLD + 20))
    else        setSwipeX(Math.max(dx, L_SNAP - 20))
  }

  function handleTouchEnd() {
    if (swipeX >= R_THRESHOLD)  { onComplete(); setSwipeX(0); return }
    if (swipeX <= L_SNAP / 2)   { setSwipeX(L_SNAP); setSnappedLeft(true); return }
    setSwipeX(0); setSnappedLeft(false)
  }

  function dismiss() { setSwipeX(0); setSnappedLeft(false) }

  return (
    <div style={{ position: 'relative', overflow: 'hidden' }}>
      {/* Right swipe hint */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: `rgba(var(--rc),${Math.min(swipeX / R_THRESHOLD, 1) * 0.18})`, display: 'flex', alignItems: 'center', paddingLeft: 18 }}>
        {swipeX > 16 && <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--sage-d)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
      </div>
      {/* Left swipe actions */}
      <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'stretch' }}>
        {onEdit && (
          <button onClick={() => { dismiss(); onEdit() }} style={{ width: 64, background: 'rgba(var(--pc),0.45)', border: 'none', cursor: 'pointer', color: 'var(--mauve)', fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans,sans-serif' }}>edit</button>
        )}
        {onDelete && (
          <button onClick={() => { dismiss(); onDelete() }} style={{ width: 64, background: 'rgba(var(--rc),0.35)', border: 'none', cursor: 'pointer', color: 'var(--rose)', fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans,sans-serif' }}>{deleteLabel}</button>
        )}
      </div>
      <div
        style={{ transform: `translateX(${swipeX}px)`, transition: swipeX === 0 || swipeX === L_SNAP ? 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1)' : 'none' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >{children}</div>
    </div>
  )
}

// ── CheckButton ───────────────────────────────────────────────────────────────

function CheckButton({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  const { sparkleKey, trigger } = useSparkle()
  const [popping, setPopping] = useState(false)
  const prevDone = useRef(done)

  useEffect(() => {
    if (!prevDone.current && done) {
      setPopping(true)
      const t = setTimeout(() => setPopping(false), 400)
      return () => clearTimeout(t)
    }
    prevDone.current = done
  }, [done])

  function handleToggle() {
    if (!done) trigger()
    onToggle()
  }
  return (
    <div style={{ position: 'relative', width: 20, height: 20, flexShrink: 0 }}>
      <button
        onClick={handleToggle}
        className={popping ? 'check-pop' : ''}
        style={{
          position: 'absolute', top: -8, left: -8,
          width: 36, height: 36, borderRadius: '50%',
          border: 'none', background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <div style={{
          width: 20, height: 20, borderRadius: '50%',
          border: `1.5px solid ${done ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)'}`,
          background: done ? 'var(--sage)' : 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'background 0.2s, border-color 0.2s',
        }}>
          {done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
        </div>
      </button>
      <SparkleParticles sparkleKey={sparkleKey} />
    </div>
  )
}

// ── Habit ring ────────────────────────────────────────────────────────────────

function TodayHabitRing({ habit, done, skipped, streak, value, target, onToggle, hasSparkle, sparkleKey }: {
  habit: TodayHabit; done: boolean; skipped: boolean; streak: number
  value: number; target: number
  onToggle: () => void
  hasSparkle: boolean; sparkleKey: number
}) {
  const SIZE = 40, R = 15, CIRC = 2 * Math.PI * R
  const accentColor = habit.color ?? (streak >= 7 ? 'var(--sage)' : 'rgba(138,175,142,0.7)')
  const ringColor   = skipped ? 'rgba(var(--rc),0.25)' : accentColor
  const ic = ICONS[habit.icon_idx] ?? ICONS[0]
  const progress    = skipped ? 0 : done ? 1 : Math.min(1, value / Math.max(1, target))
  const dashOffset  = CIRC * (1 - progress)
  const [warming, setWarming] = useState(false)
  const prevDone = useRef(done)
  useEffect(() => {
    if (!prevDone.current && done) { setWarming(true); const t = setTimeout(() => setWarming(false), 320); return () => clearTimeout(t) }
    prevDone.current = done
  }, [done])
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={onToggle}
        style={{ width: SIZE, height: SIZE, background: 'none', border: 'none', cursor: 'pointer', padding: 0, position: 'relative', display: 'block' }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
          <circle cx={SIZE/2} cy={SIZE/2} r={R} fill="none" stroke="rgba(138,175,142,0.12)" strokeWidth={2.5}/>
          <circle cx={SIZE/2} cy={SIZE/2} r={R} fill="none" stroke={ringColor} strokeWidth={2.5}
            strokeDasharray={skipped ? `${CIRC*0.22} ${CIRC*0.78}` : CIRC}
            strokeDashoffset={skipped ? 0 : dashOffset} strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.45s cubic-bezier(0.4,0,0.2,1), stroke 0.3s ease' }}/>
        </svg>
        <div style={{ position: 'absolute', inset: 5, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: done ? 1 : skipped ? 0.25 : 0.55, transition: 'opacity 0.3s ease' }}>
          <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={habit.color ?? ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }}/>
        </div>
        {warming && <div style={{ position: 'absolute', inset: 5, borderRadius: '50%', background: 'rgba(201,149,122,0.4)', pointerEvents: 'none' }}/>}
      </button>
      {hasSparkle && <SparkleParticles sparkleKey={sparkleKey} palette={HABIT_BURST_COLORS} duration={400}/>}
    </div>
  )
}

function PriorityCheckbox({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  const { sparkleKey, trigger } = useSparkle()
  const [filling, setFilling] = useState(false)
  function handleToggle() {
    if (!done) {
      trigger()
      setFilling(true)
      setTimeout(() => setFilling(false), 220)
    }
    onToggle()
  }
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={handleToggle}
        style={{
          width: 18, height: 18, borderRadius: 5,
          border: done ? 'none' : '1.5px solid rgba(var(--rc),0.3)',
          background: done ? 'var(--sage-d)' : filling ? '#c9957a' : 'transparent',
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'background 0.2s, border-color 0.15s',
        }}>
        {done && <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
      </button>
      <SparkleParticles sparkleKey={sparkleKey} />
    </div>
  )
}

function QuickTaskCheckbox({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  const { sparkleKey, trigger } = useSparkle()
  function handleToggle() {
    if (!done) trigger()
    onToggle()
  }
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={handleToggle}
        style={{ width: 18, height: 18, borderRadius: 5, border: done ? 'none' : '1.5px solid rgba(var(--rc),0.3)', background: done ? 'var(--sage-d)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}>
        {done && <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
      </button>
      <SparkleParticles sparkleKey={sparkleKey} />
    </div>
  )
}

// ── NowLine ───────────────────────────────────────────────────────────────────

function NowLine({ currentMins }: { currentMins: number }) {
  const h = Math.floor(currentMins / 60), m = currentMins % 60
  const label = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '3px 0', pointerEvents: 'none' }}>
      <div style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--rose)', flexShrink: 0 }} />
      <div style={{ flex: 1, height: 1, background: 'var(--rose)', opacity: 0.45 }} />
      <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--rose)', opacity: 0.8, letterSpacing: '0.3px', whiteSpace: 'nowrap' }}>{label}</span>
    </div>
  )
}

// ── TimelineBar ───────────────────────────────────────────────────────────────

function TimelineBar({ cards, startMins, endMins, nextUpId, currentMins }: {
  cards: Card[]; startMins: number; endMins: number; nextUpId: string | null; currentMins: number
}) {
  const range = Math.max(endMins - startMins, 60)
  const pct = (m: number) => Math.max(0, Math.min(100, ((m - startMins) / range) * 100))
  const nowPct = pct(currentMins)
  return (
    <div style={{ flex: 1, height: 5, borderRadius: 4, background: 'rgba(var(--rc),0.07)', position: 'relative', overflow: 'visible', minWidth: 60, maxWidth: 120 }}>
      {cards.map(c => {
        const s = timeToMinutes(c.time); if (s === null) return null
        const left = pct(s)
        const w = c.dur > 0 ? Math.max(4, pct(s + c.dur) - left) : 4
        return (
          <div key={c.id} style={{
            position: 'absolute', top: 0, left: `${left}%`, width: `${w}%`, minWidth: 4,
            height: '100%', borderRadius: 3,
            background: c.done ? 'var(--sage-d)' : c.id === nextUpId ? 'var(--rose)' : 'rgba(var(--rc),0.5)',
            opacity: c.done ? 0.5 : 1,
          }} />
        )
      })}
      {currentMins >= startMins && currentMins <= endMins && (
        <div style={{ position: 'absolute', top: -2, left: `${nowPct}%`, width: 2, height: 9, background: 'var(--rose)', borderRadius: 2, transform: 'translateX(-50%)' }} />
      )}
    </div>
  )
}

// ── ScheduleCard ──────────────────────────────────────────────────────────────

function ScheduleCard({ card, sectionId = 'main', editing, onToggle, onEdit, onDelete, onDuplicate = () => {}, onNudgeTime = () => {}, onSetTime = () => {}, onSetDuration = () => {}, showDurationPicker = false, onToggleDurationPicker = () => {}, isNextUp = false, isConflict = false, isRenamingLabel = false, renameDraft = '', onRenameDraftChange = () => {}, onSaveRename = () => {}, onMenu, dragHandleProps }: {
  card: Card; sectionId?: string; editing: boolean
  onToggle: () => void; onEdit: () => void; onDelete: () => void
  onDuplicate?: () => void
  onNudgeTime?: (delta: number) => void
  onSetTime?: (time: string) => void
  onSetDuration?: (mins: number) => void
  showDurationPicker?: boolean
  onToggleDurationPicker?: () => void
  isNextUp?: boolean
  isConflict?: boolean
  isRenamingLabel?: boolean
  renameDraft?: string
  onRenameDraftChange?: (v: string) => void
  onSaveRename?: () => void
  onMenu?: () => void
  dragHandleProps?: Record<string, unknown>
}) {
  const DUR_PRESETS = [
    { label: '15m', mins: 15 }, { label: '30m', mins: 30 }, { label: '45m', mins: 45 },
    { label: '1h', mins: 60 }, { label: '1.5h', mins: 90 }, { label: '2h', mins: 120 }, { label: '3h', mins: 180 },
  ]
  const { sparkleKey, trigger } = useSparkle()
  const prevDone = useRef(card.done)
  const [popping, setPopping] = useState(false)
  const [justCompleted, setJustCompleted] = useState(false)

  useEffect(() => {
    if (!prevDone.current && card.done) {
      setPopping(true); trigger()
      const t1 = setTimeout(() => setPopping(false), 400)
      setJustCompleted(true)
      const t2 = setTimeout(() => setJustCompleted(false), 800)
      return () => { clearTimeout(t1); clearTimeout(t2) }
    }
    prevDone.current = card.done
  }, [card.done]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ marginBottom: 6, position: 'relative' }}>
      {justCompleted && (
        <span
          className="task-check"
          style={{
            position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)',
            fontSize: 13, color: 'var(--sage-d)', pointerEvents: 'none', zIndex: 10,
          }}
        >✓</span>
      )}
      <div
        className={popping ? 'check-pop' : ''}
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: card.label === 'lunch'
            ? 'rgba(200,168,112,0.12)'
            : card.highlight
            ? 'linear-gradient(135deg,rgba(var(--pc),0.15),rgba(var(--rc),0.06))'
            : isNextUp && !card.done ? 'rgba(var(--rc),0.04)' : 'var(--glass)',
          backdropFilter: 'blur(12px)',
          borderRadius: 14, padding: '12px 14px',
          opacity: card.done && !isNextUp ? 0.38 : 1, transition: 'opacity 0.3s',
          position: 'relative',
        }}
      >
        <SparkleParticles sparkleKey={sparkleKey} />

        {/* Drag handle */}
        {editing && dragHandleProps && (
          <div {...(dragHandleProps as React.HTMLAttributes<HTMLDivElement>)}
            onClick={e => e.stopPropagation()}
            style={{ cursor: 'grab', padding: '2px 4px', color: 'rgba(var(--rc),0.25)', display: 'flex', alignItems: 'center', flexShrink: 0, touchAction: 'none' }}>
            <svg viewBox="0 0 8 14" width={8} height={14} fill="currentColor">
              <circle cx="2" cy="2" r="1.3"/><circle cx="6" cy="2" r="1.3"/>
              <circle cx="2" cy="7" r="1.3"/><circle cx="6" cy="7" r="1.3"/>
              <circle cx="2" cy="12" r="1.3"/><circle cx="6" cy="12" r="1.3"/>
            </svg>
          </div>
        )}

        {/* Time column */}
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0, minWidth: editing && !card.routine ? 80 : 40 }}>
          {editing && !card.routine ? (
            <input
              type="time"
              value={toPickerTime(card.time)}
              onChange={e => { if (e.target.value) onSetTime(fromPickerTime(e.target.value) || card.time) }}
              style={{ width: 80, background: 'rgba(var(--rc),0.06)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '5px 6px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans,sans-serif', WebkitAppearance: 'none', appearance: 'none', boxSizing: 'border-box' } as React.CSSProperties}
            />
          ) : (
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 13, fontWeight: 300, fontStyle: 'italic', color: 'var(--soft)', textAlign: 'right' }}>{formatTimeDisplay(card.time)}</div>
          )}
          {isNextUp && !card.done && !editing && card.dur > 0 && (
            <div style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', padding: '1px 5px', borderRadius: 5, background: 'rgba(var(--rc),0.1)', color: 'var(--rose)', whiteSpace: 'nowrap' }}>{formatDur(card.dur)}</div>
          )}
          {editing && !card.routine && (
            <button onClick={e => { e.stopPropagation(); onToggleDurationPicker() }} style={{ fontSize: 8, color: 'var(--soft)', background: showDurationPicker ? 'rgba(var(--rc),0.12)' : 'rgba(var(--rc),0.06)', borderRadius: 4, padding: '1px 4px', border: 'none', cursor: 'pointer', display: 'block' }}>
              {card.dur > 0 ? formatDur(card.dur) : 'dur'}
            </button>
          )}
        </div>

        {/* Icon */}
        {!editing && (card.label === 'lunch' ? (
          <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(200,168,112,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="#987020" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 3v9a1 1 0 0 0 1 1h0a1 1 0 0 0 1-1V3M7 10h2M8 3v18"/>
              <path d="M16 3v5a3 3 0 0 0 6 0V3M19 8v13"/>
            </svg>
          </div>
        ) : <IconBubble iconIdx={card.iconIdx ?? 0} size={26} />)}

        {/* Label area */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {editing && !card.routine ? (
            <button
              onClick={e => { e.stopPropagation(); onEdit() }}
              style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer' }}
            >
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3 }}>{card.label}</div>
            </button>
          ) : (
            <div>
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3, textDecoration: card.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
                {card.carryover && <span style={{ fontSize: 10, opacity: 0.45, marginRight: 5, fontFamily: 'DM Sans, sans-serif' }}>↩</span>}
                {card.label}
              </div>
              {card.routine && card.affirmation && (
                <div style={{ fontSize: 11, fontStyle: 'italic', color: 'var(--mauve)', opacity: 0.65, marginTop: 3, lineHeight: 1.4 }}>{card.affirmation}</div>
              )}
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.5, fontStyle: 'italic', opacity: 0.75, marginTop: 3 }}>{card.note}</div>}
              {card.tip  && <div style={{ fontSize: 11, color: 'var(--rose)', lineHeight: 1.4, fontStyle: 'italic', opacity: 0.8, marginTop: 2 }}>{card.tip}</div>}
            </div>
          )}
        </div>

        {/* Right side controls */}
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
          {isConflict && !card.done && (
            <div title="time overlap" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--rose)', flexShrink: 0 }} />
          )}
          {editing && (
            card.routine ? (
              <div title="edit in routines settings" style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(var(--rc),0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              </div>
            ) : (
              <>
                <button onClick={() => onDuplicate()} title="duplicate" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.18)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button onClick={() => onDelete()} title="delete" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                </button>
              </>
            )
          )}
          {!editing && onMenu && (
            <button
              onClick={e => { e.stopPropagation(); onMenu() }}
              title="more options"
              style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'transparent', color: 'rgba(var(--mc),0.35)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}
            >
              <svg viewBox="0 0 20 4" width={14} height={4} fill="currentColor">
                <circle cx="2" cy="2" r="1.6"/>
                <circle cx="10" cy="2" r="1.6"/>
                <circle cx="18" cy="2" r="1.6"/>
              </svg>
            </button>
          )}
          {/* Check circle */}
          {!editing && (
            <button
              onClick={e => { e.stopPropagation(); onToggle() }}
              style={{ background: 'none', border: 'none', padding: 8, margin: -8, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderRadius: '50%' }}
            >
              <div style={{ width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${card.done ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)'}`, background: card.done ? 'var(--sage)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}>
                {card.done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
              </div>
            </button>
          )}
          {editing && (
            <div style={{ width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${card.done ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)'}`, background: card.done ? 'var(--sage)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s', flexShrink: 0 }}>
              {card.done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
            </div>
          )}
        </div>
      </div>


      {/* Duration picker chips */}
      {showDurationPicker && (
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', padding: '6px 4px 2px', marginTop: -2 }}>
          {DUR_PRESETS.map(p => (
            <button key={p.mins} onClick={() => onSetDuration(p.mins)} style={{ fontSize: 10, padding: '4px 9px', borderRadius: 8, border: `1px solid ${card.dur === p.mins ? 'var(--rose)' : 'rgba(var(--rc),0.2)'}`, background: card.dur === p.mins ? 'rgba(var(--rc),0.12)' : 'none', color: card.dur === p.mins ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', fontWeight: card.dur === p.mins ? 700 : 400 }}>
              {p.label}
            </button>
          ))}
          <button onClick={() => onSetDuration(0)} style={{ fontSize: 10, padding: '4px 9px', borderRadius: 8, border: '1px solid rgba(var(--rc),0.15)', background: 'none', color: 'rgba(var(--rc),0.4)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif' }}>none</button>
          <button onClick={onToggleDurationPicker} style={{ fontSize: 10, padding: '4px 9px', borderRadius: 8, border: 'none', background: 'none', color: 'var(--soft)', cursor: 'pointer', opacity: 0.5 }}>✕</button>
        </div>
      )}
    </div>
  )
}

// ── Energy slider ─────────────────────────────────────────────────────────────

const ENERGY_OPTS = [
  { val: 0, level: 'low'    as const, label: 'low',    color: '#9A7A68' },
  { val: 1, level: 'medium' as const, label: 'steady', color: '#7A9F7E' },
  { val: 2, level: 'high'   as const, label: 'full',   color: '#C4943C' },
]

const BREW_ENERGY_MAP: Record<'low'|'okay'|'good'|'great', 'low'|'medium'|'high'> = {
  low: 'low', okay: 'medium', good: 'medium', great: 'high',
}

function energyToFloat(v: 'high' | 'medium' | 'low' | null): number {
  return v === 'high' ? 2 : v === 'low' ? 0 : 1
}

function floatToEnergy(v: number): 'high' | 'medium' | 'low' {
  return v < 0.67 ? 'low' : v < 1.33 ? 'medium' : 'high'
}

// Convert 24-hr "H:MM" → "H:MM AM/PM" (used for card times → display strings)
function to12hr(t: string): string {
  const m = t.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return t
  const h = parseInt(m[1]), min = m[2]
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h
  return `${h12}:${min} ${period}`
}
// Convert "H:MM AM/PM" → 24-hr "H:MM" (used when writing to Card.time / timeToMinutes)
function from12hr(t: string): string {
  const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!m) return ''
  let h = parseInt(m[1])
  const min = m[2], period = m[3].toUpperCase()
  if (period === 'AM' && h === 12) h = 0
  if (period === 'PM' && h !== 12) h += 12
  return `${h}:${min}`
}
// Split an "H:MM AM/PM" string into its parts for display
function parseAMPM(t: string): { hm: string; period: 'AM' | 'PM' } {
  const m = t.match(/^(\d{1,2}:\d{2})\s*(AM|PM)$/i)
  return { hm: m?.[1] ?? '12:00', period: (m?.[2]?.toUpperCase() ?? 'PM') as 'AM' | 'PM' }
}

function EnergySlider({ value, onChange, disabled }: {
  value: 'high' | 'medium' | 'low' | null
  onChange: (v: 'high' | 'medium' | 'low') => void
  disabled?: boolean
}) {
  const [localVal, setLocalVal] = useState(() => energyToFloat(value))
  const isDragging = useRef(false)

  useEffect(() => {
    if (!isDragging.current) setLocalVal(energyToFloat(value))
  }, [value])

  const zone = floatToEnergy(localVal)
  const sel  = ENERGY_OPTS.find(o => o.level === zone)!

  const fillW  = `calc(${localVal / 2 * 100}% - ${localVal / 2 * 22}px)`
  const thumbL = `calc(${localVal / 2 * 100}% + ${11 - localVal / 2 * 22}px)`

  if (disabled) {
    return (
      <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'rgba(var(--mc),0.35)', padding: '2px 0' }}>
        {sel ? sel.label : 'not recorded'}
      </div>
    )
  }

  return (
    <div>
      <style>{`
        .nrg-slider{-webkit-appearance:none;appearance:none;width:100%;height:28px;background:transparent;outline:none;cursor:pointer;margin:0;padding:0}
        .nrg-slider::-webkit-slider-runnable-track{height:3px;background:transparent}
        .nrg-slider::-moz-range-track{height:3px;background:transparent;border:none}
        .nrg-slider::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:transparent;border:none;box-shadow:none}
        .nrg-slider::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:transparent;border:none}
      `}</style>
      <div style={{ position: 'relative', height: 28, marginBottom: 8 }}>
        <div style={{ position: 'absolute', left: 11, right: 11, top: '50%', transform: 'translateY(-50%)', height: 3, borderRadius: 4, background: 'rgba(var(--rc),0.1)' }} />
        <div style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', height: 3, borderRadius: 4, width: fillW, background: `linear-gradient(90deg, #9A7A68, ${sel.color})`, transition: 'background 0.25s ease' }} />
        <div style={{ position: 'absolute', top: '50%', left: thumbL, transform: 'translate(-50%,-50%)', width: 22, height: 22, borderRadius: '50%', background: sel.color, border: '3px solid rgba(255,255,255,0.9)', boxShadow: `0 1px 8px ${sel.color}66`, transition: 'background 0.25s ease', pointerEvents: 'none' }} />
        <input
          type="range" min={0} max={2} step={0.01} value={localVal}
          className="nrg-slider"
          style={{ position: 'absolute', inset: 0, opacity: 0.001, width: '100%', height: '100%' }}
          onPointerDown={() => { isDragging.current = true }}
          onPointerUp={() => { isDragging.current = false }}
          onChange={e => {
            const v = Number(e.target.value)
            setLocalVal(v)
            onChange(floatToEnergy(v))
          }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        {ENERGY_OPTS.map(o => (
          <span key={o.val} style={{ fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: zone === o.level ? 600 : 400, color: zone === o.level ? o.color : 'var(--soft)', opacity: zone === o.level ? 1 : 0.5, transition: 'all 0.2s' }}>{o.label}</span>
        ))}
      </div>
    </div>
  )
}

// ── Sortable drag wrapper (main section only) ─────────────────────────────────

function SortableCard(props: Omit<React.ComponentProps<typeof ScheduleCard>, 'dragHandleProps'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.card.id })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : undefined, position: 'relative' }}>
      <ScheduleCard {...props} sectionId={props.sectionId} dragHandleProps={props.editing ? { ...attributes, ...listeners } : undefined} />
    </div>
  )
}

function snapToPosition(cards: Card[], movedIdx: number): string {
  const prev = movedIdx > 0 ? cards[movedIdx - 1] : null
  const next = movedIdx < cards.length - 1 ? cards[movedIdx + 1] : null
  const tPrev = prev ? timeToMinutes(prev.time) : null
  const tNext = next ? timeToMinutes(next.time) : null
  if (tPrev !== null && tNext !== null)
    return minutesToTime(Math.round(((tPrev + tNext) / 2) / 15) * 15)
  if (tPrev !== null) return minutesToTime(tPrev + 30)
  if (tNext !== null) return minutesToTime(Math.max(0, tNext - 30))
  return cards[movedIdx].time
}

// ── Icon picker ───────────────────────────────────────────────────────────────

function IconPicker({ selected, onSelect }: { selected: number; onSelect: (i: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
      {ICONS.map((ic, i) => (
        <button key={i} onClick={() => onSelect(i)} style={{ width: 30, height: 30, borderRadius: '50%', border: `2px solid ${i === selected ? 'var(--mauve)' : 'transparent'}`, background: ic.bg, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'border-color 0.15s' }}>
          <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
        </button>
      ))}
    </div>
  )
}

// ── Quick-add modal ───────────────────────────────────────────────────────────

function QuickAddModal({ onClose, onSave }: {
  onClose: () => void
  onSave: (card: Omit<Card, 'id' | 'done'>) => void
}) {
  const [label,   setLabel]   = useState('')
  const [iconIdx, setIconIdx] = useState(0)
  const [time,    setTime]    = useState('')
  const [dur,     setDur]     = useState(0)
  const [error,   setError]   = useState('')

  const mf: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  function nowPreset(offsetMins: number): string {
    const n = new Date(); const t = n.getHours() * 60 + n.getMinutes() + offsetMins
    return toPickerTime(minutesToTime(Math.max(0, Math.min(23 * 60 + 59, t)))) || ''
  }

  function handleSave() {
    if (!label.trim()) { setError('task name is required'); return }
    onSave({ time: fromPickerTime(time), dur, label: label.trim().toLowerCase(), note: '', tip: '', iconIdx, highlight: false })
    onClose()
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div style={{ background: 'var(--surface)', borderRadius: '20px', padding: '24px 22px 28px', width: '100%', maxWidth: 430, maxHeight: '90dvh', overflowY: 'auto', WebkitOverflowScrolling: 'touch', animation: 'fadeIn 0.2s ease both' }}>
        <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 18, fontStyle: 'italic' }}>add task</h3>

        {/* Label */}
        <ModalRow label="task *">
          <input
            value={label}
            onChange={e => { setLabel(e.target.value); setError('') }}
            placeholder="what are you doing?"
            autoFocus
            autoCapitalize="none"
            enterKeyHint="done"
            onKeyDown={e => { if (e.key === 'Enter') handleSave() }}
            style={{ ...mf, borderColor: error ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }}
          />
          {error && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{error}</div>}
        </ModalRow>

        {/* Icon */}
        <ModalRow label="icon"><IconPicker selected={iconIdx} onSelect={setIconIdx} /></ModalRow>

        {/* Time */}
        <ModalRow label="when">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="time" value={time} onChange={e => setTime(e.target.value)} autoCapitalize="none" style={{ ...mf, flex: 1 }} />
            {time && (
              <button onClick={() => setTime('')} style={{ flexShrink: 0, background: 'none', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 11, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif' }}>clear</button>
            )}
          </div>
          {!time && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              {[{ label: 'now', offset: 0 }, { label: '+30m', offset: 30 }, { label: '+1h', offset: 60 }].map(p => (
                <button key={p.label} onClick={() => setTime(nowPreset(p.offset))}
                  style={{ fontSize: 11, padding: '5px 12px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'transparent', cursor: 'pointer', color: 'var(--soft)', fontFamily: 'DM Sans,sans-serif' }}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </ModalRow>

        {/* Duration */}
        <ModalRow label="duration">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[15, 30, 45, 60].map(m => (
              <button key={m} onClick={() => setDur(dur === m ? 0 : m)}
                style={{ fontSize: 10, padding: '4px 9px', borderRadius: 8, border: `1px solid ${dur === m ? 'var(--rose)' : 'rgba(var(--rc),0.2)'}`, background: dur === m ? 'rgba(var(--rc),0.12)' : 'none', color: dur === m ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', fontWeight: dur === m ? 700 : 400 }}>
                {m < 60 ? `${m}m` : `${m / 60}h`}
              </button>
            ))}
          </div>
        </ModalRow>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
          <button onClick={handleSave} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>add</button>
        </div>
      </div>
    </ModalOverlay>
  )
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function ModalRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      {label && <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>{label}</div>}
      {children}
    </div>
  )
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null
  return <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{msg}</div>
}

type FieldErrors = Partial<Record<'time' | 'label' | 'dur', string>>

function Modal({ modal, onClose, onSaveCard }: {
  modal: ModalState
  onClose: () => void
  onSaveCard: (card: Omit<Card, 'id' | 'done'> & { id?: string }) => void
}) {
  const existing = modal?.type === 'edit-card' ? modal.card : null
  const prefill  = modal?.type === 'add-card'  ? (modal.prefillTime ?? '') : ''

  const [iconIdx,   setIconIdx]   = useState(existing?.iconIdx ?? 0)
  const [time,      setTime]      = useState(existing ? toPickerTime(existing.time) : prefill)
  const [dur,       setDur]       = useState<number>(existing?.dur ?? 0)
  const [label,     setLabel]     = useState(existing?.label ?? '')
  const [note,      setNote]      = useState(existing?.note ?? '')
  const [tip,       setTip]       = useState(existing?.tip ?? '')
  const [highlight, setHL]        = useState(existing?.highlight ?? false)
  const [errors,    setErrors]    = useState<FieldErrors>({})

  if (!modal) return null

  const mf: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  function nowPreset(offsetMins: number): string {
    const n = new Date(); const t = n.getHours() * 60 + n.getMinutes() + offsetMins
    return toPickerTime(minutesToTime(Math.max(0, Math.min(23 * 60 + 59, t)))) || ''
  }

  function validate(): FieldErrors {
    const e: FieldErrors = {}
    if (!label.trim()) e.label = 'task name is required'
    if (dur < 0)       e.dur   = 'duration must be 0 or more'
    return e
  }

  function handleSave() {
    const e = validate()
    if (Object.keys(e).length) { setErrors(e); return }
    onSaveCard({ id: existing?.id, time: fromPickerTime(time), dur, label, note, tip, iconIdx, highlight })
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div style={{ background: 'var(--surface)', borderRadius: '20px', padding: '24px 22px 28px', width: '100%', maxWidth: 430, maxHeight: '90dvh', overflowY: 'auto', WebkitOverflowScrolling: 'touch', animation: 'fadeIn 0.2s ease both' }}>
        <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 18, fontStyle: 'italic' }}>
          {existing ? 'edit task' : 'add task'}
        </h3>

        {/* ── Core fields: time + label ── */}
        <ModalRow label="time">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="time" value={time} onChange={e => { setTime(e.target.value); setErrors(p => ({ ...p, time: undefined })) }} autoCapitalize="none" enterKeyHint="next" style={{ ...mf, flex: 1, borderColor: errors.time ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }} />
            {time && (
              <button onClick={() => setTime('')} style={{ flexShrink: 0, background: 'none', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 11, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', whiteSpace: 'nowrap' }}>
                clear
              </button>
            )}
          </div>
          <FieldError msg={errors.time} />
          {/* Quick time presets — shown when time is empty */}
          {!time && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {[{ label: 'now', offset: 0 }, { label: '+30 min', offset: 30 }, { label: '+1 hour', offset: 60 }].map(p => (
                <button key={p.label} onClick={() => setTime(nowPreset(p.offset))}
                  style={{ fontSize: 11, padding: '5px 12px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'transparent', cursor: 'pointer', color: 'var(--soft)', fontFamily: 'DM Sans,sans-serif' }}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </ModalRow>

        <ModalRow label="task *">
          <input value={label} onChange={e => { setLabel(e.target.value); setErrors(p => ({ ...p, label: undefined })) }} placeholder="what are you doing?" autoFocus={!existing} autoCapitalize="none" enterKeyHint="done" onKeyDown={e => { if (e.key === 'Enter') handleSave() }} style={{ ...mf, borderColor: errors.label ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }} />
          <FieldError msg={errors.label} />
        </ModalRow>

        {/* ── Optional fields ── */}
        <ModalRow label="icon"><IconPicker selected={iconIdx} onSelect={setIconIdx} /></ModalRow>

        <ModalRow label="duration (minutes)">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            {[15,30,45,60,90,120].map(m => (
              <button key={m} onClick={() => setDur(m)} style={{ fontSize: 10, padding: '4px 9px', borderRadius: 8, border: `1px solid ${dur === m ? 'var(--rose)' : 'rgba(var(--rc),0.2)'}`, background: dur === m ? 'rgba(var(--rc),0.12)' : 'none', color: dur === m ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', fontWeight: dur === m ? 700 : 400 }}>
                {m < 60 ? `${m}m` : `${m/60}h`}
              </button>
            ))}
          </div>
          <input type="text" inputMode="numeric" pattern="[0-9]*" value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))} placeholder="or type minutes (e.g. 45)" autoCapitalize="none" enterKeyHint="next" style={{ ...mf, fontSize: 14 }} />
          <FieldError msg={errors.dur} />
        </ModalRow>

        <ModalRow label="note">
          <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="optional context..." rows={2} autoCapitalize="none" enterKeyHint="done" style={{ ...mf, resize: 'none' }} />
        </ModalRow>

        <ModalRow label="tip (optional)">
          <input value={tip} onChange={e => setTip(e.target.value)} placeholder="energy tip or reminder" autoCapitalize="none" enterKeyHint="done" style={mf} />
        </ModalRow>

        <ModalRow label="">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--soft)', cursor: 'pointer' }}>
            <input type="checkbox" checked={highlight} onChange={e => setHL(e.target.checked)} />
            highlight card (deep work style)
          </label>
        </ModalRow>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
          <button onClick={handleSave} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>save</button>
        </div>
      </div>
    </ModalOverlay>
  )
}

// ── Morning setup flow (9 steps: wake/sleep → mood → intention → priorities → energy → focus → tasks → commitments → main task) ──

const MOOD_OPTS = ['calm', 'heavy', 'hopeful', 'anxious', 'motivated', 'scattered', 'grateful', 'overwhelmed', 'content', 'restless', 'tender', 'numb']
const COOL_MOODS = new Set(['heavy', 'anxious', 'scattered', 'overwhelmed', 'restless', 'numb', 'tender'])
const MOOD_RESPONSES: Record<string, string> = {
  heavy:      "it's okay to feel heavy today. you don't have to carry it perfectly.",
  anxious:    "anxiety often means you care. let's hold that gently.",
  scattered:  "scattered is just focused energy looking for a home.",
  overwhelmed:"when everything feels like too much, we start with one small thing.",
  restless:   "restlessness can be energy in disguise — let's give it direction.",
  numb:       "numb is a valid place to start. being here is enough.",
  tender:     "tender days call for a tender pace. be easy on yourself.",
}

type MorningSleep = 'great' | 'good' | 'okay' | 'poor'
const SLEEP_OPTS: { id: MorningSleep; label: string; dots: number }[] = [
  { id: 'great', label: 'great sleep',  dots: 4 },
  { id: 'good',  label: 'good sleep',   dots: 3 },
  { id: 'okay',  label: 'okay sleep',   dots: 2 },
  { id: 'poor',  label: 'rough night',  dots: 1 },
]

interface ManualCard { time: string; label: string }
type MfTask    = { task: string; timePreference: 'morning' | 'afternoon' | 'evening' | 'anytime' | 'specific'; specificTime?: string }
type FixedItem  = { name: string; time: string }

function MorningFlow({ initialWake, yesterdayIntention, isHardDay, onDone }: {
  initialWake: string
  yesterdayIntention?: string | null
  isHardDay?: boolean
  onDone: (data: {
    wakeTime: string; intention: string; priorities: string[]; sleep: MorningSleep; affirmation: string
    brewEnergy: 'low'|'okay'|'good'|'great'|null
    brewFocus: 'scattered'|'okay'|'locked'|null
    mfTasks: MfTask[]; mfFixed: FixedItem[]; brewMainTask: string
    mfLunchTime: string; mfLunchDuration: number; mfSkipLunch: boolean
    shouldGenerate: boolean
    manualCards?: ManualCard[]
    moodMorning: string[]
  }) => void
}) {
  const [step,        setStep]        = useState<number>(1)
  const [mood,        setMood]        = useState<string[]>(isHardDay ? ['heavy'] : [])
  const [wake,        setWake]        = useState(initialWake)
  const [sleep,       setSleep]       = useState<MorningSleep>('good')
  const [intent,      setIntent]      = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [p3, setP3] = useState('')
  const [affirmation, setAffirmation] = useState('')
  const [affirmIdx,   setAffirmIdx]   = useState(0)
  const [mfEnergy,       setMfEnergy]       = useState<'low'|'okay'|'good'|'great'|null>(null)
  const [mfFocus,        setMfFocus]        = useState<'scattered'|'okay'|'locked'|null>(null)
  const [mfTasks,        setMfTasks]        = useState<MfTask[]>([{ task: '', timePreference: 'anytime' }])
  const [mfFixed,        setMfFixed]        = useState<FixedItem[]>([{ name: '', time: '' }])
  const [mfLunchTime,    setMfLunchTime]    = useState('12:30 PM')
  const [mfLunchDuration,setMfLunchDuration]= useState(45)
  const [mfSkipLunch,    setMfSkipLunch]    = useState(false)
  const [mfMain,         setMfMain]         = useState('')
  const [manualCards, setManualCards] = useState<ManualCard[]>([{ time: '', label: '' }])

  const { affirmations, today: todayAffirm } = useAffirmations()

  useEffect(() => {
    if (affirmations.length > 0 && todayAffirm) {
      const i = affirmations.indexOf(todayAffirm)
      setAffirmIdx(i >= 0 ? i : 0)
    }
  }, [affirmations.length, todayAffirm]) // eslint-disable-line react-hooks/exhaustive-deps

  function finish(opts?: { overrideAffirm?: string; shouldGenerate?: boolean; manualCards?: ManualCard[] }) {
    const chosen = opts?.overrideAffirm ?? affirmation
    onDone({
      wakeTime: wake || '07:30', intention: intent, priorities: [p1, p2, p3], sleep, affirmation: chosen,
      brewEnergy: mfEnergy, brewFocus: mfFocus,
      mfTasks: mfTasks.filter(t => t.task.trim()),
      mfFixed: mfFixed.filter(f => f.name.trim()),
      mfLunchTime, mfLunchDuration, mfSkipLunch,
      brewMainTask: mfMain,
      shouldGenerate: opts?.shouldGenerate ?? false,
      manualCards: opts?.manualCards,
      moodMorning: mood,
    })
  }

  const inputSt: React.CSSProperties = {
    width: '100%', background: 'var(--glass)', backdropFilter: 'blur(16px)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 14,
    padding: '13px 16px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  const primaryBtn: React.CSSProperties = {
    width: '100%', padding: '14px', borderRadius: 16, border: 'none',
    background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
    color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15,
    fontWeight: 600, cursor: 'pointer', marginBottom: 12,
  }

  const skipBtn: React.CSSProperties = {
    width: '100%', background: 'none', border: 'none', fontSize: 12,
    color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'center',
  }

  const brewInputSt: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', background: 'rgba(var(--rc),0.04)',
    border: '1px solid rgba(var(--rc),0.1)', borderRadius: 12,
    padding: '11px 14px', fontSize: 14, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  const TOTAL_STEPS = 9

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 32px', animation: 'fadeIn 0.45s ease both' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 56, opacity: step > TOTAL_STEPS ? 0 : 1 }}>
        {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i + 1 <= step ? 'var(--rose)' : 'rgba(var(--rc),0.2)', transition: 'background 0.3s' }} />
        ))}
      </div>

      <div style={{ width: '100%', maxWidth: 320 }}>

        {step === 1 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 34, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              good morning
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.5, textAlign: 'center' }}>
              what time did you wake up?
            </p>
            <input
              type="time" value={wake} onChange={e => setWake(e.target.value)}
              autoCapitalize="none" enterKeyHint="next"
              style={{ ...inputSt, textAlign: 'center', fontSize: 28, padding: '16px', marginBottom: 24 }}
            />
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 12, lineHeight: 1.5, textAlign: 'center' }}>
              how did you sleep?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {SLEEP_OPTS.map(({ id, label, dots }) => (
                <button key={id} onClick={() => setSleep(id)}
                  style={{ padding: '11px 16px', borderRadius: 14, border: `1.5px solid ${id === sleep ? 'rgba(var(--rc),0.6)' : 'rgba(var(--rc),0.15)'}`, background: id === sleep ? 'rgba(var(--bc),0.3)' : 'var(--glass)', fontSize: 14, color: id === sleep ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', cursor: 'pointer', fontWeight: id === sleep ? 500 : 300, textAlign: 'left', backdropFilter: 'blur(8px)', transition: 'all 0.28s', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ display: 'flex', gap: 3 }}>
                    {[1,2,3,4].map(n => (
                      <span key={n} style={{ width: 6, height: 6, borderRadius: '50%', background: n <= dots ? (id === sleep ? 'var(--rose)' : 'rgba(var(--rc),0.5)') : 'rgba(var(--rc),0.15)', display: 'inline-block', transition: 'background 0.15s' }} />
                    ))}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <button onClick={() => setStep(2)} disabled={!wake}
              style={{ ...primaryBtn, background: wake ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.3)', cursor: wake ? 'pointer' : 'not-allowed' }}>
              next
            </button>
            <button onClick={() => finish({ shouldGenerate: false })} style={skipBtn}>skip morning check-in</button>
          </>
        )}

        {step === 2 && (() => {
          const coolSelected = mood.find(m => COOL_MOODS.has(m))
          const moodResponse = mood.length === 2 && coolSelected ? MOOD_RESPONSES[coolSelected] : null
          return (
            <>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
                how are you feeling this morning?
              </h1>
              <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5, textAlign: 'center' }}>
                feelings are layered — choose up to two
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 20 }}>
                {MOOD_OPTS.map(word => {
                  const selected = mood.includes(word)
                  return (
                    <button key={word} onClick={() => setMood(prev => {
                      if (prev.includes(word)) return prev.filter(m => m !== word)
                      if (prev.length >= 2) return prev
                      return [...prev, word]
                    })}
                    style={{
                      padding: '12px 8px', borderRadius: 14,
                      border: `1.5px solid ${selected ? 'rgba(var(--rc),0.6)' : 'rgba(var(--rc),0.15)'}`,
                      background: selected ? 'rgba(var(--bc),0.3)' : 'var(--glass)',
                      fontSize: 14, color: selected ? 'var(--plum)' : 'var(--soft)',
                      fontFamily: 'DM Sans, sans-serif', cursor: 'pointer',
                      fontWeight: selected ? 500 : 300, textAlign: 'center',
                      backdropFilter: 'blur(8px)', transition: 'all 0.2s',
                    }}>
                      {word}
                    </button>
                  )
                })}
              </div>
              {moodResponse && (
                <p style={{
                  fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
                  fontSize: 15, color: 'var(--mauve)', textAlign: 'center',
                  lineHeight: 1.6, marginBottom: 16, animation: 'fadeIn 0.6s ease both',
                }}>
                  {moodResponse}
                </p>
              )}
              <button onClick={() => setStep(3)} style={primaryBtn}>
                {mood.length > 0 ? 'next' : 'skip'}
              </button>
            </>
          )
        })()}

        {step === 3 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              who do you want to be today?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: yesterdayIntention ? 14 : 24, lineHeight: 1.5, textAlign: 'center' }}>
              describe the person you&apos;re choosing to be
            </p>
            {yesterdayIntention && (
              <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid rgba(var(--rc),0.12)', borderRadius: 14, padding: '12px 16px', marginBottom: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'rgba(var(--rc),0.5)', marginBottom: 6 }}>last night you said</div>
                <p style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>{yesterdayIntention}</p>
              </div>
            )}
            <textarea
              value={intent} onChange={e => setIntent(e.target.value)}
              placeholder="today, I intend to..." rows={3} autoFocus
              autoCapitalize="none" enterKeyHint="next"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); setStep(4) } }}
              style={{ ...inputSt, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 }}
            />
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(4) }} style={primaryBtn}>
              {intent.trim() ? 'set identity' : 'skip'}
            </button>
          </>
        )}

        {step === 4 && (
          <>
            {affirmations.length > 0 && (
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', opacity: 0.55, textAlign: 'center', marginBottom: 28, lineHeight: 1.65, fontWeight: 300 }}>
                &ldquo;{affirmations[affirmIdx]}&rdquo;
              </p>
            )}
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              your 3 commitments
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              what will you hold yourself to today?
            </p>
            {([{ val: p1, set: setP1, ph: 'first commitment...' }, { val: p2, set: setP2, ph: 'second commitment...' }, { val: p3, set: setP3, ph: 'third commitment...' }]).map(({ val, set, ph }, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'rgba(var(--rc),0.4)', width: 16, flexShrink: 0, textAlign: 'center' }}>{i + 1}</span>
                <input value={val} onChange={e => set(e.target.value)} placeholder={ph} autoFocus={i === 0}
                  inputMode="text" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                  enterKeyHint={i < 2 ? 'next' : 'done'}
                  onKeyDown={e => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); setStep(5) } }}
                  style={{ ...inputSt, flex: 1 }} />
              </div>
            ))}
            <div style={{ marginTop: 12 }} />
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(5) }} style={primaryBtn}>plan my day →</button>
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); finish({ overrideAffirm: affirmations[affirmIdx], shouldGenerate: false }) }} style={skipBtn}>begin without planning</button>
          </>
        )}

        {step === 5 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 8, textAlign: 'center' }}>
              how&apos;s your energy?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              this helps shape your schedule
            </p>
            <div style={{ display: 'flex', gap: 7, marginBottom: 24 }}>
              {(['low', 'okay', 'good', 'great'] as const).map(lvl => {
                const colors: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: 'var(--rose)' }
                const active = mfEnergy === lvl
                return (
                  <button key={lvl} onClick={() => setMfEnergy(lvl)}
                    style={{ flex: 1, padding: '14px 4px', borderRadius: 14, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'var(--glass)', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', backdropFilter: 'blur(8px)' }}>
                    {lvl}
                  </button>
                )
              })}
            </div>
            <button onClick={() => setStep(6)} disabled={!mfEnergy}
              style={{ ...primaryBtn, background: mfEnergy ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.3)', cursor: mfEnergy ? 'pointer' : 'not-allowed' }}>
              next
            </button>
          </>
        )}

        {step === 6 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 8, textAlign: 'center' }}>
              how&apos;s your focus?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              no right answer here
            </p>
            <div style={{ display: 'flex', gap: 7, marginBottom: 24 }}>
              {(['scattered', 'okay', 'locked'] as const).map(lvl => {
                const colors: Record<string, string> = { scattered: '#9A7A68', okay: '#7A9F7E', locked: 'rgba(108,78,138,0.85)' }
                const labels: Record<string, string> = { scattered: 'scattered', okay: 'okay', locked: 'locked in' }
                const active = mfFocus === lvl
                return (
                  <button key={lvl} onClick={() => setMfFocus(prev => prev === lvl ? null : lvl)}
                    style={{ flex: 1, padding: '14px 4px', borderRadius: 14, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'var(--glass)', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', backdropFilter: 'blur(8px)' }}>
                    {labels[lvl]}
                  </button>
                )
              })}
            </div>
            <button onClick={() => setStep(7)} style={primaryBtn}>
              {mfFocus ? 'next' : 'skip'}
            </button>
          </>
        )}

        {step === 7 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 8, textAlign: 'center' }}>
              anything locked in today?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.5, textAlign: 'center' }}>
              appointments, calls, anything with a set time
            </p>

            {/* Commitment rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {mfFixed.map((item, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    autoFocus={i === 0}
                    value={item.name}
                    autoCapitalize="sentences"
                    onChange={e => setMfFixed(prev => prev.map((f, j) => j === i ? { ...f, name: e.target.value } : f))}
                    onKeyDown={e => {
                      if (e.key === 'Enter') { e.preventDefault(); if (mfFixed.length < 6) setMfFixed(prev => [...prev.slice(0, i + 1), { name: '', time: '' }, ...prev.slice(i + 1)]) }
                    }}
                    placeholder={i === 0 ? 'e.g. dentist, team call...' : 'another commitment...'}
                    style={{ ...brewInputSt, flex: 1 }}
                  />
                  <input
                    type="time"
                    value={item.time ? toPickerTime(from12hr(item.time)) : ''}
                    onChange={e => setMfFixed(prev => prev.map((f, j) => j === i ? { ...f, time: e.target.value ? to12hr(fromPickerTime(e.target.value)) : '' } : f))}
                    style={{ ...brewInputSt, width: 100, flexShrink: 0, fontSize: 13, padding: '10px 10px', WebkitAppearance: 'none', appearance: 'none' } as React.CSSProperties}
                  />
                  {mfFixed.length > 1 && (
                    <button onClick={() => setMfFixed(prev => prev.filter((_, j) => j !== i))}
                      style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>×</button>
                  )}
                </div>
              ))}
              {mfFixed.length < 6 && (
                <button onClick={() => setMfFixed(prev => [...prev, { name: '', time: '' }])}
                  style={{ padding: '9px 14px', borderRadius: 12, border: '1px dashed rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontSize: 12, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}>
                  + add another
                </button>
              )}
            </div>

            {/* Lunch section */}
            <div style={{ borderTop: '1px solid rgba(var(--rc),0.1)', paddingTop: 18, marginBottom: 24 }}>
              {!mfSkipLunch ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <span style={{ fontSize: 13, color: 'var(--soft)', fontWeight: 600, minWidth: 44 }}>lunch</span>
                    <input
                      type="time"
                      value={toPickerTime(from12hr(mfLunchTime))}
                      onChange={e => { if (e.target.value) setMfLunchTime(to12hr(fromPickerTime(e.target.value))) }}
                      style={{ ...brewInputSt, width: 120, flexShrink: 0, fontSize: 13, padding: '8px 10px', WebkitAppearance: 'none', appearance: 'none' } as React.CSSProperties}
                    />
                    {/* Duration pills */}
                    <div style={{ display: 'flex', gap: 5, marginLeft: 'auto' }}>
                      {([30, 45, 60] as const).map(dur => (
                        <button key={dur} onClick={() => setMfLunchDuration(dur)}
                          style={{ padding: '7px 10px', borderRadius: 10, border: `1.5px solid ${mfLunchDuration === dur ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.12)'}`, background: mfLunchDuration === dur ? 'rgba(var(--rc),0.08)' : 'var(--glass)', color: mfLunchDuration === dur ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: mfLunchDuration === dur ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
                          {dur === 60 ? '1 hr' : `${dur}m`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button onClick={() => setMfSkipLunch(true)}
                    style={{ background: 'none', border: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', opacity: 0.6, padding: 0 }}>
                    skip lunch block
                  </button>
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 13, color: 'var(--soft)', opacity: 0.5, fontStyle: 'italic' }}>no lunch block</span>
                  <button onClick={() => setMfSkipLunch(false)}
                    style={{ background: 'none', border: 'none', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', marginLeft: 'auto' }}>
                    add lunch
                  </button>
                </div>
              )}
            </div>

            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(8) }} style={primaryBtn}>
              {mfFixed.some(f => f.name.trim()) ? 'next' : 'skip'}
            </button>
          </>
        )}

        {step === 8 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 8, textAlign: 'center' }}>
              what needs to happen today?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.5, textAlign: 'center' }}>
              add anything you want to get done &#8212; big or small
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20, maxHeight: 300, overflowY: 'auto' }}>
              {mfTasks.map((item, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px', background: 'rgba(var(--rc),0.04)', borderRadius: 12 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      autoFocus={i === 0}
                      value={item.task}
                      autoCapitalize="sentences"
                      onChange={e => setMfTasks(prev => prev.map((t, j) => j === i ? { ...t, task: e.target.value } : t))}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); if (mfTasks.length < 8) setMfTasks(prev => [...prev.slice(0, i + 1), { task: '', timePreference: 'anytime' }, ...prev.slice(i + 1)]) }
                        if (e.key === 'Backspace' && item.task === '' && mfTasks.length > 1) { e.preventDefault(); setMfTasks(prev => prev.filter((_, j) => j !== i)) }
                      }}
                      placeholder={i === 0 ? 'e.g. finish proposal, call mum...' : 'another task...'}
                      style={{ ...brewInputSt, flex: 1, padding: '9px 12px' }}
                    />
                    {mfTasks.length > 1 && (
                      <button onClick={() => setMfTasks(prev => prev.filter((_, j) => j !== i))}
                        style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>×</button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(['morning', 'afternoon', 'evening', 'anytime', 'specific'] as const).map(tp => (
                      <button key={tp} onClick={() => setMfTasks(prev => prev.map((t, j) => j === i ? { ...t, timePreference: tp } : t))}
                        style={{ flex: 1, minWidth: 0, padding: '4px 2px', borderRadius: 7, border: `1px solid ${item.timePreference === tp ? 'rgba(var(--rc),0.4)' : 'rgba(var(--rc),0.1)'}`, background: item.timePreference === tp ? 'rgba(var(--rc),0.1)' : 'none', color: item.timePreference === tp ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 10, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        {tp === 'specific' ? (item.timePreference === 'specific' && item.specificTime ? item.specificTime : 'at...') : tp}
                      </button>
                    ))}
                  </div>
                  {item.timePreference === 'specific' && (
                    <input
                      type="time"
                      value={item.specificTime ? toPickerTime(from12hr(item.specificTime)) : ''}
                      onChange={e => setMfTasks(prev => prev.map((t, j) => j === i ? { ...t, specificTime: e.target.value ? to12hr(fromPickerTime(e.target.value)) : '' } : t))}
                      style={{ ...brewInputSt, width: '100%', padding: '6px 10px' } as React.CSSProperties}
                    />
                  )}
                </div>
              ))}
              {mfTasks.length < 8 && (
                <button onClick={() => setMfTasks(prev => [...prev, { task: '', timePreference: 'anytime' }])}
                  style={{ padding: '9px 14px', borderRadius: 12, border: '1px dashed rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontSize: 12, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}>
                  + add another
                </button>
              )}
            </div>
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(9) }} style={primaryBtn}>
              {mfTasks.some(t => t.task.trim()) ? 'next' : 'skip'}
            </button>
          </>
        )}

        {step === 9 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, marginBottom: 8, textAlign: 'center' }}>
              if you only did one thing today
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5, textAlign: 'center' }}>
              what would make it a good day?
            </p>
            <input
              value={mfMain} autoFocus autoCapitalize="sentences"
              inputMode="text" autoComplete="off" autoCorrect="off" spellCheck={false}
              enterKeyHint="done"
              onChange={e => setMfMain(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); finish({ overrideAffirm: affirmations[affirmIdx], shouldGenerate: true }) } }}
              placeholder="the one thing that would make today feel worth it..."
              style={{ ...brewInputSt, marginBottom: 24 }}
            />
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); finish({ overrideAffirm: affirmations[affirmIdx], shouldGenerate: true }) }} style={primaryBtn}>
              build my day →
            </button>
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(10) }} style={skipBtn}>plan it myself</button>
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); finish({ overrideAffirm: affirmations[affirmIdx], shouldGenerate: false }) }} style={{ ...skipBtn, marginTop: 6, opacity: 0.5, fontSize: 11 }}>skip for now</button>
          </>
        )}

        {step === 10 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              your day
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5, textAlign: 'center' }}>
              add what&apos;s happening today
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16, maxHeight: 320, overflowY: 'auto' }}>
              {manualCards.map((card, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="time" value={card.time}
                    onChange={e => setManualCards(cs => cs.map((c, j) => j === i ? { ...c, time: e.target.value } : c))}
                    style={{ ...brewInputSt, width: 110, flexShrink: 0, fontSize: 13, padding: '10px 10px' }}
                  />
                  <input
                    value={card.label} autoFocus={i === manualCards.length - 1}
                    onChange={e => setManualCards(cs => cs.map((c, j) => j === i ? { ...c, label: e.target.value } : c))}
                    onKeyDown={e => { if (e.key === 'Enter') setManualCards(cs => [...cs, { time: '', label: '' }]) }}
                    placeholder="task or event"
                    autoCapitalize="none" enterKeyHint="next"
                    style={{ ...brewInputSt, flex: 1, fontSize: 13, padding: '10px 12px' }}
                  />
                  {manualCards.length > 1 && (
                    <button onClick={() => setManualCards(cs => cs.filter((_, j) => j !== i))}
                      style={{ flexShrink: 0, width: 28, height: 28, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--rose)', cursor: 'pointer', fontSize: 14, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={() => setManualCards(cs => [...cs, { time: '', label: '' }])}
              style={{ width: '100%', padding: '10px', borderRadius: 12, border: '1.5px dashed rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer', marginBottom: 20 }}>
              + add another
            </button>
            <button
              onClick={() => finish({ overrideAffirm: affirmations[affirmIdx], shouldGenerate: false, manualCards: manualCards.filter(c => c.label.trim()) })}
              style={primaryBtn}>
              start my day →
            </button>
            <button onClick={() => setStep(9)} style={skipBtn}>← back</button>
          </>
        )}

      </div>
    </div>
  )
}

// ── Focus timer (Pomodoro) ────────────────────────────────────────────────────

function FocusTimer() {
  type Mode = 'work' | 'short' | 'long'
  const DURATIONS: Record<Mode, number> = { work: 25 * 60, short: 5 * 60, long: 15 * 60 }

  const [mode,       setMode]       = useState<Mode>('work')
  const [remaining,  setRemaining]  = useState(DURATIONS.work)
  const [running,    setRunning]    = useState(false)
  const [pomodoros,  setPomodoros]  = useState(0)
  const stateRef    = useRef({ mode: 'work' as Mode, remaining: DURATIONS.work, pomodoros: 0 })
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  function clearTick() {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null }
  }

  function tick() {
    const s = stateRef.current
    const next = s.remaining - 1
    if (next <= 0) {
      clearTick(); setRunning(false); setRemaining(0)
      if (s.mode === 'work') {
        const np = s.pomodoros + 1
        const nm: Mode = np % 4 === 0 ? 'long' : 'short'
        stateRef.current = { mode: nm, remaining: DURATIONS[nm], pomodoros: np }
        setPomodoros(np); setMode(nm); setRemaining(DURATIONS[nm])
      } else {
        stateRef.current = { ...s, mode: 'work', remaining: DURATIONS.work }
        setMode('work'); setRemaining(DURATIONS.work)
      }
    } else {
      stateRef.current.remaining = next; setRemaining(next)
    }
  }

  function start() {
    if (running) return
    setRunning(true)
    intervalRef.current = setInterval(tick, 1000)
  }

  function pause() { clearTick(); setRunning(false) }

  function reset() {
    clearTick()
    stateRef.current = { mode: 'work', remaining: DURATIONS.work, pomodoros: 0 }
    setMode('work'); setRemaining(DURATIONS.work); setPomodoros(0); setRunning(false)
  }

  function switchMode(m: Mode) {
    clearTick()
    stateRef.current = { ...stateRef.current, mode: m, remaining: DURATIONS[m] }
    setMode(m); setRemaining(DURATIONS[m]); setRunning(false)
  }

  useEffect(() => () => clearTick(), [])

  const total = DURATIONS[mode]
  const pct   = total > 0 ? remaining / total : 0
  const mins  = Math.floor(remaining / 60)
  const secs  = remaining % 60
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`
  const radius = 44, circ = 2 * Math.PI * radius
  const dashOffset = circ * (1 - pct)
  const isWork = mode === 'work'
  const color  = isWork ? 'var(--rose)' : 'var(--sage-d)'
  const bg     = isWork ? 'rgba(var(--rc),0.12)' : 'rgba(168,187,160,0.2)'
  const btnBg  = isWork
    ? 'linear-gradient(135deg, var(--blush), rgba(var(--rc),0.5))'
    : 'linear-gradient(135deg, rgba(168,187,160,0.4), rgba(168,187,160,0.7))'

  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 20px 20px', marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>focus timer</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i < (pomodoros % 4 || (pomodoros > 0 && pomodoros % 4 === 0 ? 4 : 0)) ? color : 'rgba(var(--rc),0.15)', transition: 'background 0.3s' }} />
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 5, marginBottom: 18 }}>
        {(['work', 'short', 'long'] as Mode[]).map(m => (
          <button key={m} onClick={() => switchMode(m)} style={{
            flex: 1, padding: '5px 4px', borderRadius: 10,
            border: `1.5px solid ${mode === m ? color : 'var(--line)'}`,
            background: mode === m ? bg : 'var(--field)',
            fontSize: 9.5, fontWeight: mode === m ? 700 : 500, color: mode === m ? color : 'var(--soft)',
            cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
          }}>
            {m === 'work' ? '25 min' : m === 'short' ? '5 min' : '15 min'}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        <div style={{ position: 'relative', width: 104, height: 104 }}>
          <svg viewBox="0 0 104 104" width={104} height={104} style={{ transform: 'rotate(-90deg)' }}>
            <circle cx={52} cy={52} r={radius} fill="none" stroke={`${color}22`} strokeWidth={4.5} />
            <circle cx={52} cy={52} r={radius} fill="none" stroke={color} strokeWidth={4.5}
              strokeDasharray={circ} strokeDashoffset={dashOffset} strokeLinecap="round"
              style={{ transition: running ? 'stroke-dashoffset 1s linear' : 'none' }} />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)', letterSpacing: '-1px', lineHeight: 1 }}>{timeStr}</span>
            <span style={{ fontSize: 9, color: 'var(--soft)', marginTop: 3, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase' }}>{isWork ? 'focus' : 'break'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button onClick={running ? pause : start} style={{ padding: '8px 24px', borderRadius: 12, border: 'none', background: btnBg, color, fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            {running ? 'pause' : 'start'}
          </button>
          <button onClick={reset} style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
            <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.95"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Evening reflection flow ───────────────────────────────────────────────────

type EveningEnergy = 'low' | 'okay' | 'good' | 'great'

function EveningReflectionFlow({ initial, onDone, onCancel }: {
  initial: { wentWell: string; gratitudes: string[]; intentionTomorrow: string; eveningEnergy: EveningEnergy | null }
  onDone: (data: { wentWell: string; gratitudes: string[]; intentionTomorrow: string; eveningEnergy: EveningEnergy | null }) => void
  onCancel: () => void
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [energy, setEnergy] = useState<EveningEnergy | null>(initial.eveningEnergy)
  const [wentWell, setWentWell] = useState(initial.wentWell)
  const [gratitudes, setGratitudes] = useState<string[]>([...(initial.gratitudes ?? []), '', '', ''].slice(0, 3))
  const [intention, setIntention] = useState(initial.intentionTomorrow)

  const TOTAL_STEPS = 4

  const inputSt: React.CSSProperties = {
    width: '100%', background: 'var(--glass)', backdropFilter: 'blur(16px)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 14,
    padding: '13px 16px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  }

  const primaryBtn: React.CSSProperties = {
    width: '100%', padding: '14px', borderRadius: 16, border: 'none',
    background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))',
    color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15,
    fontWeight: 600, cursor: 'pointer', marginBottom: 12,
  }

  const backBtn: React.CSSProperties = {
    width: '100%', background: 'none', border: 'none', fontSize: 12,
    color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'center',
  }

  function finish() {
    onDone({ wentWell, gratitudes, intentionTomorrow: intention, eveningEnergy: energy })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 32px', animation: 'fadeIn 0.45s ease both' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 56 }}>
        {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i + 1 <= step ? 'var(--mauve)' : 'rgba(var(--rc),0.2)', transition: 'background 0.3s' }} />
        ))}
      </div>

      <div style={{ width: '100%', maxWidth: 320 }}>

        {step === 1 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 34, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              how did the day feel?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              your energy overall
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 28 }}>
              {(['low', 'okay', 'good', 'great'] as EveningEnergy[]).map(lvl => {
                const colors: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: 'var(--rose)' }
                const active = energy === lvl
                return (
                  <button key={lvl} onClick={() => setEnergy(lvl)}
                    style={{ padding: '11px 16px', borderRadius: 14, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.15)'}`, background: active ? `${colors[lvl]}22` : 'var(--glass)', fontSize: 14, color: active ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', cursor: 'pointer', fontWeight: active ? 500 : 300, backdropFilter: 'blur(8px)', transition: 'all 0.28s' }}>
                    {lvl}
                  </button>
                )
              })}
            </div>
            <button onClick={() => setStep(2)} style={primaryBtn}>next</button>
            <button onClick={onCancel} style={backBtn}>skip for now</button>
          </>
        )}

        {step === 2 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              what felt good
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5, textAlign: 'center' }}>
              something you&apos;re proud of today
            </p>
            <textarea value={wentWell} onChange={e => setWentWell(e.target.value)}
              placeholder="something you're proud of…" rows={4} autoFocus
              autoCapitalize="sentences" enterKeyHint="next"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setStep(3) } }}
              style={{ ...inputSt, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 }} />
            <button onClick={() => setStep(3)} style={primaryBtn}>{wentWell.trim() ? 'next' : 'skip'}</button>
            <button onClick={() => setStep(1)} style={backBtn}>← back</button>
          </>
        )}

        {step === 3 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              grateful for
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              three things from today
            </p>
            {([0, 1, 2] as const).map(i => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 18, color: 'var(--gold)', flexShrink: 0 }}>✦</span>
                <input value={gratitudes[i]}
                  onChange={e => { const n = [...gratitudes]; n[i] = e.target.value; setGratitudes(n) }}
                  placeholder={`grateful for ${i + 1}…`} autoFocus={i === 0}
                  autoCapitalize="sentences" enterKeyHint={i < 2 ? 'next' : 'done'}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (i === 2) setStep(4) } }}
                  style={{ ...inputSt, flex: 1 }} />
              </div>
            ))}
            <div style={{ marginTop: 16 }} />
            <button onClick={() => setStep(4)} style={primaryBtn}>{gratitudes.some(g => g.trim()) ? 'next' : 'skip'}</button>
            <button onClick={() => setStep(2)} style={backBtn}>← back</button>
          </>
        )}

        {step === 4 && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 400, marginBottom: 6, textAlign: 'center' }}>
              one thing for tomorrow
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5, textAlign: 'center' }}>
              a small intention to carry forward
            </p>
            <textarea value={intention} onChange={e => setIntention(e.target.value)}
              placeholder="one small intention…" rows={3} autoFocus
              autoCapitalize="sentences" enterKeyHint="done"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish() } }}
              style={{ ...inputSt, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 }} />
            <button onClick={finish} style={primaryBtn}>save reflection</button>
            <button onClick={() => setStep(3)} style={backBtn}>← back</button>
          </>
        )}

      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TodayPage() {
  const { tenure, daysSinceJoined } = useDailyContext()

  const [greeting, setGreeting]             = useState('')
  const [userName, setUserName]             = useState('')
  const [wakeTime, setWakeTime]             = useState('')
  const [showMorningFlow, setShowMorningFlow] = useState(false)
  const [morningInitialWake, setMorningInitialWake] = useState('07:30')
  const [eveningCutoff, setEveningCutoff]   = useState(DEFAULT_EVENING_CUTOFF_MINS)
  const [eveningModalOpen, setEveningModalOpen] = useState(false)
  const [eveningDraft, setEveningDraft] = useState('')
  const [energy, setEnergy]             = useState<'high' | 'medium' | 'low' | null>(null)
  const [intention, setIntention]     = useState('')
  const [intentionSet, setIntentionSet] = useState(false)
  const [draft, setDraft]             = useState('')
  const [sections, setSections]       = useState<Section[]>(buildFreshDay(DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE))
  const [editingId, setEditingId]     = useState<string | null>(null)
  const [modal, setModal]             = useState<ModalState>(null)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const { toast, showToast }          = useToast()
  const [brewEnergy,       setBrewEnergy]       = useState<'low'|'okay'|'good'|'great'|null>(null)
  const [brewFocus,        setBrewFocus]        = useState<'scattered'|'okay'|'locked'|null>(null)
  const [brewTasks,        setBrewTasks]        = useState<MfTask[]>([{ task: '', timePreference: 'anytime' }])
  const [brewReview,       setBrewReview]       = useState('')
  const [brewReviewLoading,setBrewReviewLoading]= useState(false)
  const [brewAdjust,       setBrewAdjust]       = useState('')
  const [brewFixed,        setBrewFixed]        = useState<FixedItem[]>([{ name: '', time: '' }])
  const [brewCarryover,    setBrewCarryover]    = useState('')
  const [brewMainTask,     setBrewMainTask]     = useState('')
  const [brewLunchTime,    setBrewLunchTime]    = useState('12:30 PM')
  const [brewLunchDuration,setBrewLunchDuration]= useState(45)
  const [brewSkipLunch,    setBrewSkipLunch]    = useState(false)
  const [carryoverItems,      setCarryoverItems]      = useState<CarryoverItem[]>([])
  const [selectedCarryoverIds,setSelectedCarryoverIds]= useState<Set<string>>(new Set())
  const [carryoverLoaded,     setCarryoverLoaded]     = useState(false)
  const [zeigarnikLabels,     setZeigarnikLabels]     = useState<Set<string>>(new Set())
  const [releasedCarryover,   setReleasedCarryover]   = useState<string[]>([])
  const [planMyDayOpen,    setPlanMyDayOpen]    = useState(false)
  const [generating,    setGenerating]    = useState(false)
  const [generateError, setGenerateError] = useState(false)
  const [loaded, setLoaded]           = useState(false)
  const [affirmation, setAffirmation] = useState('')
  const [yesterdayIntention, setYesterdayIntention] = useState<string | null>(null)

  // Quick-capture tasks + top 3 priorities — scoped to today, localStorage only
  const [quickTasks,       setQuickTasks]       = useState<QuickTask[]>([])
  const [priorities,       setPriorities]       = useState<{ text: string; done: boolean }[]>(
    [{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }]
  )
  const [editingPriority,  setEditingPriority]  = useState<number | null>(null)
  const [priorityDraft,    setPriorityDraft]    = useState('')
  const quickTasksBooted = useRef(false)

  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [rescheduleDraft, setRescheduleDraft] = useState('')

  const [menuCard, setMenuCard] = useState<{ card: Card; sectionId: string } | null>(null)

  // Midday check-in
  const [middayOpen, setMiddayOpen] = useState(false)

  // Habits (mirrored from grow, shared Supabase state)
  const [todayHabits,     setTodayHabits]     = useState<TodayHabit[]>([])
  const [todayHabitComps, setTodayHabitComps] = useState<TodayHabitComp[]>([])
  const [habitSparkleId,  setHabitSparkleId]  = useState<string | null>(null)
  const { sparkleKey: habitSparkleKey, trigger: triggerHabitSparkle } = useSparkle()
  const [habitModal,      setHabitModal]      = useState<{ type: 'add' } | { type: 'edit'; habit: TodayHabit } | null>(null)

  // UX enhancements
  const [currentMins,       setCurrentMins]       = useState(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() })
  const [renamingCardId,    setRenamingCardId]    = useState<string | null>(null)
  const [renameDraft,       setRenameDraft]       = useState('')
  const [durationPickerCard,setDurationPickerCard]= useState<string | null>(null)
  const [celebrated,        setCelebrated]        = useState(false)
  const { sparkleKey: celebSparkleKey, trigger: celebTrigger } = useSparkle()
  const [nudge, setNudge] = useState<{ completedId: string; nextLabel: string } | null>(null)

  const [isHardDay,        setIsHardDay]        = useState(false)
  const [hardDayDismissed, setHardDayDismissed] = useState(false)
  const [suggestHardDay,   setSuggestHardDay]   = useState(false)
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Active Grow intentions — for priority suggestions
  const [intents, setIntents] = useState<{ id: string; label: string }[]>([])

  // Evening reflection (in night view)
  const [reflWentWell,         setReflWentWell]         = useState('')
  const [reflGratitudes,       setReflGratitudes]       = useState(['', '', ''])
  const [reflIntentionTomorrow,setReflIntentionTomorrow]= useState('')
  const [reflEveningEnergy,    setReflEveningEnergy]    = useState<'low'|'okay'|'good'|'great'|null>(null)
  const [reflReflected,        setReflReflected]        = useState(false)
  const [reflReflecting,       setReflReflecting]       = useState(false)

  const sbRef             = useRef<SupabaseClient | null>(null)
  const userIdRef         = useRef<string | null>(null)
  const morningRoutineRef    = useRef<Card[]>(DEFAULT_MORNING_ROUTINE)
  const eveningRoutineRef    = useRef<Card[]>(DEFAULT_EVENING_ROUTINE)
  const router               = useRouter()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor,   { activationConstraint: { delay: 200, tolerance: 5 } }),
  )

  // ── Boot ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 6 ? 'good night' : h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : h < 21 ? 'good evening' : 'good night')

    function migrateDur(sec: Section): Section {
      return { ...sec, cards: sec.cards.map(c => ({ ...c, dur: parseDur((c as Card & { dur: string | number }).dur) })) }
    }

    // Build default schedule immediately, Supabase sync overrides below
    const { morning, evening } = readRoutines()
    setSections(buildFreshDay(morning, evening))
    quickTasksBooted.current = true
    // loaded is set to true only after syncSupabase() completes — prevents the
    // debounced write from overwriting Supabase with default sections mid-load.
    if (localStorage.getItem(`haven-hard-day-${TODAY}`)) { setIsHardDay(true); setHardDayDismissed(false) }

    // ── Async Supabase sync
    async function syncSupabase() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; userIdRef.current = user.id
      const name = user.user_metadata?.full_name ?? user.user_metadata?.name ?? ''
      if (name) setUserName(name)

      // Load user settings: routines + eveningCutoff + onboarding gate
      const { data: settings } = await sb.from('user_settings')
        .select('morning_routine, evening_routine, evening_cutoff, onboarded, weekly_intentions')
        .eq('user_id', user.id)
        .maybeSingle()

      // localStorage is set immediately on completion/exit so the redirect
      // doesn't fire while the Supabase write is still in flight.
      const localOnboarded = (() => { try { return !!localStorage.getItem('haven-onboarded') } catch { return false } })()
      if (!localOnboarded && !settings?.onboarded) {
        router.replace('/onboarding')
        return
      }
      // Keep localStorage in sync when Supabase confirms the flag.
      if (settings?.onboarded) {
        try { localStorage.setItem('haven-onboarded', '1') } catch {}
      }

      if (settings) {
        if (typeof settings.evening_cutoff === 'number') setEveningCutoff(settings.evening_cutoff)
        if (Array.isArray(settings.morning_routine)) {
          morningRoutineRef.current = settings.morning_routine as Card[]
          eveningRoutineRef.current = (Array.isArray(settings.evening_routine) ? settings.evening_routine : []) as Card[]
          setSections(prev => mergeRoutines(ensureSections(prev), morningRoutineRef.current, eveningRoutineRef.current))
        }
      }

      const thirtyAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split('T')[0] })()
      const [{ data }, { data: erYest }, { data: erToday }, { data: intentsData }, { data: yesterdaySchedule }, { data: lastScheduleData }, { data: twoDaysAgoSchedule }, { data: habitsData }, { data: habitCompsData }] = await Promise.all([
        sb.from('schedules').select('sections, energy, energy_evening, intention, tasks, priorities, wake_time, affirmation, hard_day, mf_tasks, mf_fixed, mf_lunch_time, mf_lunch_duration, mf_skip_lunch, brew_tasks, brew_fixed, brew_lunch_time, brew_lunch_duration, brew_skip_lunch').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('intention_tomorrow').eq('user_id', user.id).eq('date', YESTERDAY).maybeSingle(),
        sb.from('evening_reflections').select('*').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('grow_items').select('id, label, stage').eq('user_id', user.id).eq('type', 'intent'),
        sb.from('schedules').select('sections, priorities').eq('user_id', user.id).eq('date', YESTERDAY).maybeSingle(),
        sb.from('schedules').select('date').eq('user_id', user.id).lt('date', TODAY).order('date', { ascending: false }).limit(1).maybeSingle(),
        sb.from('schedules').select('sections').eq('user_id', user.id).eq('date', DAY_BEFORE_YESTERDAY).maybeSingle(),
        sb.from('habits').select('*').eq('user_id', user.id).eq('status', 'active').order('sort_order'),
        sb.from('habit_completions').select('id,habit_id,date,value,skipped').eq('user_id', user.id).gte('date', thirtyAgo),
      ])
      // Gap detection: haven't opened in 2+ days — suggest gentle mode, don't auto-enable
      if (lastScheduleData?.date &&
          !localStorage.getItem(`haven-hard-day-${TODAY}`) &&
          !localStorage.getItem(`haven-hard-day-offered-${TODAY}`)) {
        const lastMs = new Date(lastScheduleData.date as string).getTime()
        const dayGap = Math.floor((new Date(TODAY).getTime() - lastMs) / 86_400_000)
        if (dayGap >= 2) {
          setSuggestHardDay(true)
          localStorage.setItem(`haven-hard-day-offered-${TODAY}`, '1')
        }
      }

      // ── Carryover: yesterday's undone tasks + unfulfilled priorities ──────
      {
        const { data: coSettings } = await sb.from('user_settings')
          .select('released_carryover').eq('user_id', user.id).maybeSingle()
        const released = new Set(
          ((coSettings?.released_carryover as string[] | null) ?? []).map((s: string) => s.toLowerCase())
        )
        const yestSections = yesterdaySchedule?.sections as Section[] | undefined
        const yestMain = ((yestSections?.find(s => s.id === 'main')?.cards ?? []) as Card[]).filter(c => !c.done)
        const yestPriLabels = ((yesterdaySchedule?.priorities as { text: string; done: boolean }[] | null) ?? [])
          .filter(p => !p.done && p.text.trim()).map(p => p.text.trim())
        const cardLabels = new Set(yestMain.map(c => c.label.toLowerCase()))
        const priCandidates = yestPriLabels.filter(l => !cardLabels.has(l.toLowerCase()))
        const allCandidates: CarryoverItem[] = [
          ...yestMain.map(c => ({ id: 'co-' + c.id, label: c.label, time: c.time, dur: c.dur, iconIdx: c.iconIdx ?? 0, isFromCard: true })),
          ...priCandidates.map(l => ({ id: 'cop-' + l.replace(/\W+/g, '-'), label: l, time: '', dur: 0, iconIdx: 0, isFromCard: false })),
        ].filter(i => !released.has(i.label.toLowerCase())).slice(0, 3)
        const twoDaysLabels = new Set(
          ((twoDaysAgoSchedule?.sections as Section[] | undefined)?.find(s => s.id === 'main')?.cards as Card[] ?? [])
            .filter(c => c.carryover && !c.done).map(c => c.label.toLowerCase())
        )
        setCarryoverItems(allCandidates)
        setSelectedCarryoverIds(new Set(allCandidates.map(i => i.id)))
        setZeigarnikLabels(new Set(allCandidates.filter(i => twoDaysLabels.has(i.label.toLowerCase())).map(i => i.label.toLowerCase())))
        setReleasedCarryover((coSettings?.released_carryover as string[] | null) ?? [])
        setCarryoverLoaded(true)

        // Pre-populate lunch time from yesterday's lunch card
        const yestLunchCard = yestMain.find((c: Card) => c.label === 'lunch')
        if (yestLunchCard) {
          setBrewLunchTime(to12hr(yestLunchCard.time))
          if (yestLunchCard.dur > 0) setBrewLunchDuration(yestLunchCard.dur)
        }
      }

      if (erYest?.intention_tomorrow) setYesterdayIntention(erYest.intention_tomorrow as string)
      if (intentsData) {
        setIntents(
          (intentsData as { id: string; label: string; stage?: string }[])
            .filter(r => r.stage !== 'done')
            .map(r => ({ id: r.id, label: r.label }))
        )
      }
      if (erToday) {
        const r = erToday as { went_well?: string; gratitudes?: string[]; intention_tomorrow?: string }
        if (r.went_well || r.gratitudes?.length) {
          setReflWentWell(r.went_well ?? '')
          setReflGratitudes([...(r.gratitudes ?? []), '', '', ''].slice(0, 3))
          setReflIntentionTomorrow(r.intention_tomorrow ?? '')
          setReflReflected(true)
        }
      }

      // Wake time / morning flow — Supabase OR localStorage backup
      const localWakeDone = localStorage.getItem(`haven-morning-done-${TODAY}`)
      const savedWake = data?.wake_time || localWakeDone || ''
      if (savedWake) {
        setWakeTime(savedWake)
        setShowMorningFlow(false)
      } else if (h < 12) {
        const now = new Date()
        const ph = now.getHours(), pm = now.getMinutes()
        setMorningInitialWake(`${String(ph).padStart(2, '0')}:${String(pm).padStart(2, '0')}`)
        setShowMorningFlow(true)
      } else {
        setWakeTime('07:30')
      }

      if (!data) {
        // No saved schedule yet — build fresh from the user's actual routine
        setSections(buildFreshDay(morningRoutineRef.current, eveningRoutineRef.current))
        setLoaded(true)
        return
      }
      if (data.sections?.length) setSections(mergeRoutines(ensureSections(data.sections.map(migrateDur)), morningRoutineRef.current, eveningRoutineRef.current))
      if (data.energy) {
        setEnergy(data.energy as 'high' | 'medium' | 'low')
        const brewMap: Record<string, 'low'|'okay'|'good'|'great'> = { low: 'low', medium: 'okay', high: 'good' }
        setBrewEnergy(brewMap[data.energy] ?? 'okay')
      }
      if (data.intention) { setIntention(data.intention); setDraft(data.intention); setIntentionSet(true) }
      if (Array.isArray(data.tasks))      setQuickTasks(data.tasks)
      if (Array.isArray(data.priorities)) setPriorities(data.priorities)
      if (data.affirmation) setAffirmation(data.affirmation)
      if (data.energy_evening) setReflEveningEnergy(data.energy_evening as 'low'|'okay'|'good'|'great')
      if (data.hard_day && !localStorage.getItem(`haven-hard-day-${TODAY}`)) {
        setIsHardDay(true)
        localStorage.setItem(`haven-hard-day-${TODAY}`, '1')
      }
      if (data.energy === 'low' &&
          !localStorage.getItem(`haven-hard-day-${TODAY}`) &&
          !localStorage.getItem(`haven-hard-day-offered-${TODAY}`)) {
        setSuggestHardDay(true)
        localStorage.setItem(`haven-hard-day-offered-${TODAY}`, '1')
      }

      // Restore brew flow state from DB (brew_* takes precedence; fall back to mf_* if brew not yet set)
      const dbBrewTasks  = Array.isArray(data.brew_tasks)  ? data.brew_tasks  as MfTask[]   : null
      const dbMfTasks    = Array.isArray(data.mf_tasks)    ? data.mf_tasks    as MfTask[]   : null
      const dbBrewFixed  = Array.isArray(data.brew_fixed)  ? data.brew_fixed  as FixedItem[] : null
      const dbMfFixed    = Array.isArray(data.mf_fixed)    ? data.mf_fixed    as FixedItem[] : null
      if (dbBrewTasks?.length)      setBrewTasks(dbBrewTasks)
      else if (dbMfTasks?.length)   setBrewTasks(dbMfTasks)
      if (dbBrewFixed?.length)      setBrewFixed(dbBrewFixed)
      else if (dbMfFixed?.length)   setBrewFixed(dbMfFixed)
      const dbBrewLunchTime = (data.brew_lunch_time as string | null) || (data.mf_lunch_time as string | null)
      if (dbBrewLunchTime) setBrewLunchTime(dbBrewLunchTime)
      const dbBrewLunchDur = (data.brew_lunch_duration as number | null) || (data.mf_lunch_duration as number | null)
      if (dbBrewLunchDur) setBrewLunchDuration(dbBrewLunchDur)
      const dbBrewSkipLunch = data.brew_skip_lunch ?? data.mf_skip_lunch
      if (dbBrewSkipLunch != null) setBrewSkipLunch(!!dbBrewSkipLunch)

      // Pre-populate carryover from yesterday's incomplete priorities
      if (yesterdaySchedule?.priorities) {
        const undone = (yesterdaySchedule.priorities as { text: string; done: boolean }[])
          .filter(p => !p.done && p.text.trim())
          .map(p => p.text.trim())
        if (undone.length) setBrewCarryover(undone.join(', '))
      }
      if (habitsData) setTodayHabits(habitsData as TodayHabit[])
      if (habitCompsData) setTodayHabitComps(habitCompsData as TodayHabitComp[])
      setLoaded(true)
    }

    syncSupabase()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Current time ticker ──────────────────────────────────────────────────────
  useEffect(() => {
    const tick = () => { const n = new Date(); setCurrentMins(n.getHours() * 60 + n.getMinutes()) }
    const id = setInterval(tick, 60000)
    return () => clearInterval(id)
  }, [])

  // ── Debounced Supabase write ─────────────────────────────────────────────────
  useEffect(() => {
    if (!loaded || !sbRef.current || !userIdRef.current) return
    const sb = sbRef.current, uid = userIdRef.current
    const timer = setTimeout(() => {
      const brewTasksToSave  = brewTasks.filter(t => t.task.trim())
      const brewFixedToSave  = brewFixed.filter(f => f.name.trim())
      sb.from('schedules').upsert({
        user_id: uid, date: TODAY, sections, energy, intention,
        tasks: quickTasks, priorities, affirmation, hard_day: isHardDay,
        ...(wakeTime ? { wake_time: wakeTime } : {}),
        brew_tasks:         brewTasksToSave.length  ? brewTasksToSave  : null,
        brew_fixed:         brewFixedToSave.length  ? brewFixedToSave  : null,
        brew_lunch_time:    !brewSkipLunch ? brewLunchTime : null,
        brew_lunch_duration:!brewSkipLunch ? brewLunchDuration     : null,
        brew_skip_lunch:    brewSkipLunch,
      }, { onConflict: 'user_id,date' }).then(() => {
        window.dispatchEvent(new CustomEvent('haven-ctx-refresh'))
      })
    }, 1000)
    return () => clearTimeout(timer)
  }, [sections, energy, intention, quickTasks, priorities, affirmation, wakeTime, isHardDay, loaded, brewTasks, brewFixed, brewLunchTime, brewLunchDuration, brewSkipLunch])

  function savePriority(idx: number) {
    const text = priorityDraft.trim().toLowerCase()
    setPriorities(p => p.map((pr, i) => i === idx ? { ...pr, text } : pr))
    setEditingPriority(null)
    setPriorityDraft('')
  }

  function fillPriorityFromIntent(label: string) {
    setPriorities(prev => {
      const emptyIdx = prev.findIndex(p => !p.text.trim())
      if (emptyIdx === -1) return prev
      return prev.map((pr, i) => i === emptyIdx ? { ...pr, text: label.toLowerCase() } : pr)
    })
  }
  function togglePriority(idx: number) {
    setPriorities(p => p.map((pr, i) => i === idx ? { ...pr, done: !pr.done } : pr))
  }



  function activateHardDay() {
    setIsHardDay(true)
    setHardDayDismissed(false)
    localStorage.setItem(`haven-hard-day-${TODAY}`, '1')
    localStorage.removeItem(`haven-hard-day-dismissed-${TODAY}`)
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('schedules').upsert(
        { user_id: userIdRef.current, date: TODAY, hard_day: true },
        { onConflict: 'user_id,date' }
      ).then(() => {})
    }
  }

  function dismissHardDay() {
    setIsHardDay(false)
    setHardDayDismissed(true)
    localStorage.removeItem(`haven-hard-day-${TODAY}`)
    localStorage.setItem(`haven-hard-day-dismissed-${TODAY}`, '1')
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('schedules').upsert(
        { user_id: userIdRef.current, date: TODAY, hard_day: false },
        { onConflict: 'user_id,date' }
      ).then(() => {})
    }
  }

  function handleMorningFlowDone(data: {
    wakeTime: string; intention: string; priorities: string[]; sleep: MorningSleep; affirmation: string
    brewEnergy: 'low'|'okay'|'good'|'great'|null
    brewFocus: 'scattered'|'okay'|'locked'|null
    mfTasks: MfTask[]; mfFixed: FixedItem[]; brewMainTask: string
    mfLunchTime: string; mfLunchDuration: number; mfSkipLunch: boolean
    shouldGenerate: boolean
    manualCards?: ManualCard[]
    moodMorning: string[]
  }) {
    const time = fromPickerTime(data.wakeTime) || '7:30'
    setWakeTime(time)
    localStorage.setItem(`haven-morning-done-${TODAY}`, time)
    setShowMorningFlow(false)
    if (data.sleep === 'poor' &&
        !localStorage.getItem(`haven-hard-day-${TODAY}`) &&
        !localStorage.getItem(`haven-hard-day-offered-${TODAY}`)) {
      setSuggestHardDay(true)
      localStorage.setItem(`haven-hard-day-offered-${TODAY}`, '1')
    }
    if (data.intention.trim()) {
      const iv = data.intention.trim()
      setIntention(iv); setDraft(iv); setIntentionSet(true)
    }
    if (data.affirmation.trim()) setAffirmation(data.affirmation.trim())
    const newPriorities = data.priorities.some(p => p.trim())
      ? data.priorities.map(p => ({ text: p.trim().toLowerCase(), done: false }))
      : null
    if (newPriorities) setPriorities(newPriorities)

    if (data.brewEnergy) setBrewEnergy(data.brewEnergy)
    if (data.brewFocus)  setBrewFocus(data.brewFocus)
    if (data.mfTasks.length)   setBrewTasks(data.mfTasks)
    if (data.mfFixed.length)   setBrewFixed(data.mfFixed)
    if (!data.mfSkipLunch) { setBrewLunchTime(data.mfLunchTime); setBrewLunchDuration(data.mfLunchDuration) }
    setBrewSkipLunch(data.mfSkipLunch)
    if (data.brewMainTask.trim()) setBrewMainTask(data.brewMainTask.trim())

    if (data.manualCards?.length) {
      const newCards: Card[] = data.manualCards.map(mc => ({
        id: uid(), label: mc.label.trim(), time: fromPickerTime(mc.time) || '9:00',
        dur: 0, done: false, iconIdx: 0, routine: false, note: '', tip: '', highlight: false,
      }))
      setSections(prev => prev.map(s =>
        s.id === 'main'
          ? { ...s, cards: [...s.cards, ...newCards].sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0)) }
          : s
      ))
    }

    if (sbRef.current && userIdRef.current) {
      const mfFixedToSave = data.mfFixed.filter(f => f.name.trim())
      sbRef.current.from('schedules').upsert({
        user_id: userIdRef.current, date: TODAY, wake_time: time,
        morning_sleep: data.sleep,
        ...(data.intention.trim() ? { intention: data.intention.trim() } : {}),
        ...(newPriorities ? { priorities: newPriorities } : {}),
        ...(data.affirmation.trim() ? { affirmation: data.affirmation.trim() } : {}),
        ...(data.moodMorning.length ? { mood_morning: data.moodMorning } : {}),
        mf_tasks:          data.mfTasks.length  ? data.mfTasks  : null,
        mf_fixed:          mfFixedToSave.length  ? mfFixedToSave : null,
        mf_lunch_time:     !data.mfSkipLunch ? data.mfLunchTime : null,
        mf_lunch_duration: !data.mfSkipLunch ? data.mfLunchDuration   : null,
        mf_skip_lunch:     data.mfSkipLunch,
      }, { onConflict: 'user_id,date' }).then(() => {})
    }

    if (data.shouldGenerate) {
      const wakeMinutes = timeToMinutes(fromPickerTime(data.wakeTime) || '7:30') ?? (9 * 60)
      const totalDur = morningRoutineRef.current.reduce((sum, c) => sum + (c.dur || 0), 0)
      const flowStartAfter = minutesToTime(wakeMinutes + Math.max(totalDur, 60))
      const flowEnergy: 'low' | 'medium' | 'high' = data.brewEnergy ? BREW_ENERGY_MAP[data.brewEnergy] : 'medium'
      const flowPriorities = newPriorities ?? priorities
      const flowActivePriorities = flowPriorities.filter(p => p.text.trim()).map(p => p.text)

      const flowLines: string[] = []
      flowLines.push(`Energy: ${flowEnergy}`)
      if (data.brewFocus) flowLines.push(`Focus: ${data.brewFocus === 'locked' ? 'locked in' : data.brewFocus}`)
      flowLines.push(`Morning routine ends at: ${flowStartAfter} — schedule all tasks after this time`)

      if (data.brewMainTask.trim()) {
        flowLines.push('')
        flowLines.push(`Most important today: ${data.brewMainTask.trim()}`)
      }

      const flowFixed = data.mfFixed.filter(f => f.name.trim())
      if (flowFixed.length || !data.mfSkipLunch) {
        flowLines.push('')
        flowLines.push('Fixed commitments:')
        for (const f of flowFixed) flowLines.push(`- ${f.name}${f.time ? ` at ${f.time}` : ''}`)
        if (!data.mfSkipLunch) flowLines.push(`- lunch at ${data.mfLunchTime} (${data.mfLunchDuration} min — protected block, do not schedule anything during this window)`)
      }

      if (flowActivePriorities.length) {
        flowLines.push('')
        flowLines.push('Priorities:')
        flowActivePriorities.forEach((p, i) => flowLines.push(`${i + 1}. ${p}`))
      }

      const flowPrioritySet = new Set(flowActivePriorities.map(p => p.toLowerCase().trim()))
      const flowDedupedTasks = data.mfTasks.filter(t => t.task.trim() && !flowPrioritySet.has(t.task.toLowerCase().trim()))
      if (flowDedupedTasks.length) {
        flowLines.push('')
        flowLines.push('Tasks:')
        for (const t of flowDedupedTasks) {
          const tp = t.timePreference === 'specific' && t.specificTime
            ? ` at ${t.specificTime}`
            : t.timePreference !== 'anytime' ? ` (${t.timePreference})` : ''
          flowLines.push(`- ${t.task}${tp}`)
        }
      }

      if (brewCarryover.trim()) {
        flowLines.push('')
        flowLines.push('Carry over from yesterday:')
        for (const item of brewCarryover.trim().split(',').map(s => s.trim()).filter(Boolean)) {
          flowLines.push(`- ${item}`)
        }
      }

      const flowDesc = flowLines.join('\n')
      setTimeout(() => doGenerate({ description: flowDesc, energy: flowEnergy, startAfter: flowStartAfter, priorities: flowPriorities }), 50)
    }
  }

  function openMorningCheckIn() {
    const now = new Date()
    const ph = now.getHours(), pm = now.getMinutes()
    setMorningInitialWake(wakeTime || `${String(ph).padStart(2, '0')}:${String(pm).padStart(2, '0')}`)
    setShowMorningFlow(true)
  }

// Progress
  const allCards  = sections.flatMap(s => s.cards)
  const doneCount = allCards.filter(c => c.done).length
  const total     = allCards.length
  const pct       = total ? Math.round((doneCount / total) * 100) : 0
  const hasSchedule = (sections.find(s => s.id === 'main')?.cards.length ?? 0) > 0

  const morningCards   = sections.find(s => s.id === 'morning')?.cards ?? []
  const morningEndMins = getMorningEndMins(wakeTime, morningCards)
  const morningEndStr  = formatTimeDisplay(minutesToTime(morningEndMins))

  // Night mode: before 6 am or at/after the user's evening cutoff (default 9pm)
  const isNight   = !getNightModeOff() && (currentMins < 6 * 60 || currentMins >= eveningCutoff)
  const todayDow  = new Date().getDay()  // 0=Sun…6=Sat

  // Next-up card: card currently in progress, else next upcoming, else most recent past
  const nextUpCardId = useMemo(() => {
    const all = sections.flatMap(s => s.cards).filter(c => !c.done)
    // Priority 1: card whose time window contains currentMins
    const inProgress = all.find(c => {
      const start = timeToMinutes(c.time)
      if (start === null) return false
      const end = start + (c.dur > 0 ? c.dur : 30)
      return start <= currentMins && currentMins < end
    })
    if (inProgress) return inProgress.id
    // Priority 2: next card that hasn't started yet
    const upcoming = all.filter(c => (timeToMinutes(c.time) ?? 0) > currentMins)
    if (upcoming.length) return upcoming.reduce((a, b) => (timeToMinutes(a.time) ?? 0) <= (timeToMinutes(b.time) ?? 0) ? a : b).id
    // Priority 3: most recently started card (all are past)
    if (all.length) return all.reduce((a, b) => (timeToMinutes(a.time) ?? 0) >= (timeToMinutes(b.time) ?? 0) ? a : b).id
    return null
  }, [sections, currentMins])

  // Conflict detection: cards whose time+dur overlaps another card
  const conflictCardIds = useMemo(() => {
    const ids = new Set<string>()
    const all = sections.flatMap(s => s.cards)
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j]
        if (a.dur <= 0 || b.dur <= 0) continue
        const aS = timeToMinutes(a.time), bS = timeToMinutes(b.time)
        if (aS === null || bS === null) continue
        if (aS < bS + b.dur && bS < aS + a.dur) { ids.add(a.id); ids.add(b.id) }
      }
    }
    return ids
  }, [sections])

  // Celebration: fire once when all tasks done
  useEffect(() => {
    if (doneCount === total && total > 0 && !celebrated) {
      setCelebrated(true)
      celebTrigger()
    }
    if (doneCount < total) setCelebrated(false)
  }, [doneCount, total]) // eslint-disable-line react-hooks/exhaustive-deps

  // Dismiss nudge on scroll
  useEffect(() => {
    if (!nudge) return
    function dismiss() { setNudge(null); if (nudgeTimer.current) clearTimeout(nudgeTimer.current) }
    window.addEventListener('scroll', dismiss, { passive: true })
    return () => window.removeEventListener('scroll', dismiss)
  }, [nudge])

  async function fetchBrewReview() {
    setBrewReviewLoading(true)
    setBrewReview('')
    try {
      const taskList = brewTasks.filter(t => t.task.trim()).map(t => t.task)
      const fixedStr = brewFixed.filter(f => f.name.trim()).map(f => f.name + (f.time ? ` at ${f.time}` : '')).join(', ')
      const genDesc = [
        taskList.length  ? `Tasks:\n${taskList.join('\n')}` : '',
        fixedStr         ? `Fixed: ${fixedStr}` : '',
        brewMainTask.trim() ? `Main task: ${brewMainTask.trim()}` : '',
      ].filter(Boolean).join('\n')
      const res = await fetch('/api/review-plan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks: taskList, energy: brewEnergy ? BREW_ENERGY_MAP[brewEnergy] : 'medium', genDesc, currentHour: new Date().getHours(), tenure, daysSinceJoined }),
      })
      const d = await res.json()
      setBrewReview(d.warning ?? 'this looks like a solid plan ✦')
    } catch { setBrewReview('') }
    setBrewReviewLoading(false)
  }

  function handlePlanStepChange(s: number) {
    const reviewIdx = 5 + (carryoverLoaded && carryoverItems.length > 0 ? 1 : 0)
    if (s === reviewIdx) fetchBrewReview()
  }

  // Apply ambient day/night background tone
  useEffect(() => {
    document.documentElement.setAttribute('data-time', isNight ? 'night' : 'day')
    return () => { document.documentElement.removeAttribute('data-time') }
  }, [isNight])

  // Section metadata
  function getSectionMeta(id: SectionId): { title: string; subtitle: string; prefillTime: string } {
    if (id === 'morning') return {
      title: 'morning routine',
      subtitle: wakeTime ? `${formatTimeDisplay(wakeTime)} – ${morningEndStr}` : '',
      prefillTime: wakeTime ? toPickerTime(minutesToTime(timeToMinutes(wakeTime)! + 30)) || '07:30' : '07:30',
    }
    if (id === 'evening') {
      const eveningCards = sections.find(s => s.id === 'evening')?.cards ?? []
      const earliestMins = eveningCards.reduce<number | null>((min, c) => {
        const t = timeToMinutes(c.time)
        return t !== null && (min === null || t < min) ? t : min
      }, null)
      const fromStr = earliestMins !== null
        ? formatTimeDisplay(minutesToTime(earliestMins))
        : formatTimeDisplay(minutesToTime(eveningCutoff))
      return {
        title: 'evening routine',
        subtitle: `from ${fromStr}`,
        prefillTime: toPickerTime(minutesToTime(eveningCutoff + 15)) || '21:45',
      }
    }
    return {
      title: '',
      subtitle: `${morningEndStr} – ${formatTimeDisplay(minutesToTime(eveningCutoff))}`,
      prefillTime: toPickerTime(minutesToTime(Math.round((morningEndMins + eveningCutoff) / 2))) || '14:00',
    }
  }

  function toggleCard(sectionId: string, cardId: string) {
    HAPTIC.light()

    // Compute nudge before state update (while sections is current)
    const sec = sections.find(s => s.id === sectionId)
    const card = sec?.cards.find(c => c.id === cardId)
    const becomingDone = card && !card.done && !card.routine && sectionId === 'main'
    if (becomingDone && card) {
      const totalUndone = sections.flatMap(s => s.cards).filter(c => !c.done).length
      if (totalUndone > 1) {
        const cardTime = timeToMinutes(card.time) ?? 0
        const mainCards = sections.find(s => s.id === 'main')?.cards ?? []
        const candidates = mainCards
          .filter(c => !c.done && !c.routine && c.id !== cardId)
          .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))
        const next = candidates.find(c => (timeToMinutes(c.time) ?? 0) >= cardTime) ?? candidates[0]
        if (next) {
          if (nudgeTimer.current) clearTimeout(nudgeTimer.current)
          nudgeTimer.current = setTimeout(() => {
            const label = next.label.length > 30 ? next.label.slice(0, 30) + '…' : next.label
            setNudge({ completedId: cardId, nextLabel: label })
            nudgeTimer.current = setTimeout(() => setNudge(null), 4000)
          }, 600)
        }
      }
    }

    const newSections = sections.map(s =>
      s.id !== sectionId ? s : { ...s, cards: s.cards.map(c => c.id !== cardId ? c : { ...c, done: !c.done }) }
    )
    setSections(newSections)
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('schedules').upsert(
        { user_id: userIdRef.current, date: TODAY, sections: newSections },
        { onConflict: 'user_id,date' }
      )
    }
  }

  function deleteCard(sectionId: string, cardId: string) {
    setSections(prev => prev.map(s =>
      s.id !== sectionId ? s : { ...s, cards: s.cards.filter(c => c.id !== cardId) }
    ))
    showToast('task removed')
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const main = sections.find(s => s.id === 'main')
    if (!main) return
    const oldIdx = main.cards.findIndex(c => c.id === active.id)
    const newIdx = main.cards.findIndex(c => c.id === over.id)
    if (oldIdx === -1 || newIdx === -1) return
    const reordered = arrayMove(main.cards, oldIdx, newIdx)
    const snapped = reordered.map((c, i) =>
      i === newIdx ? { ...c, time: snapToPosition(reordered, newIdx) } : c
    )
    const newSections = sections.map(s => s.id === 'main' ? { ...s, cards: snapped } : s)
    setSections(newSections)
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('schedules').upsert(
        { user_id: userIdRef.current, date: TODAY, sections: newSections },
        { onConflict: 'user_id,date' }
      )
    }
  }

  function saveEveningCutoff() {
    const mins = timeToMinutes(fromPickerTime(eveningDraft))
    if (mins === null) return

    // Shift all evening routine cards so the first one starts at the new cutoff time
    const eveningSection = sections.find(s => s.id === 'evening')
    const routineCards   = eveningSection?.cards.filter(c => c.routine) ?? []
    const earliest       = routineCards.length
      ? Math.min(...routineCards.map(c => timeToMinutes(c.time) ?? mins))
      : null
    const offset = earliest !== null ? mins - earliest : 0

    const shiftedCards = (eveningSection?.cards ?? []).map(c => {
      if (!c.routine) return c
      const t = timeToMinutes(c.time)
      return t !== null ? { ...c, time: minutesToTime(t + offset) } : c
    })

    setSections(prev => prev.map(s =>
      s.id === 'evening' ? { ...s, cards: shiftedCards } : s
    ))
    const newRoutine = shiftedCards.filter(c => c.routine)
    eveningRoutineRef.current = newRoutine

    setEveningCutoff(mins)
    setEveningModalOpen(false)

    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('user_settings').upsert({
        user_id: userIdRef.current,
        evening_cutoff: mins,
        evening_routine: newRoutine,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' }).then(() => {})
    }
  }

  function rescheduleFrom() {
    const startMins = timeToMinutes(fromPickerTime(rescheduleDraft))
    if (startMins === null) return
    setSections(prev => prev.map(s => {
      if (s.id !== 'main') return s
      const undone = s.cards.filter(c => !c.done).sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))
      const done   = s.cards.filter(c => c.done)
      let cursor = startMins
      const rescheduled = undone.map(c => {
        const next = { ...c, time: minutesToTime(cursor) }
        cursor += c.dur > 0 ? c.dur : 30
        return next
      })
      // merge done + rescheduled, sort by time
      return { ...s, cards: [...done, ...rescheduled].sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0)) }
    }))
    setRescheduleOpen(false)
    showToast('day rescheduled')
  }

  function saveCard(data: Omit<Card, 'id' | 'done'> & { id?: string }) {
    // enforce lowercase on all user-entered card text
    const d = { ...data, label: data.label.toLowerCase(), note: (data.note ?? '').toLowerCase(), tip: (data.tip ?? '').toLowerCase() }
    setSections(prev => {
      if (d.id) {
        const currentSec = prev.find(s => s.cards.some(c => c.id === d.id))
        if (!currentSec) return prev
        const original = currentSec.cards.find(c => c.id === d.id)!
        const updated: Card = { ...original, ...d, id: original.id, done: original.done }
        // Routine cards stay in their section; all user-created cards live in main
        const targetId = original.routine ? currentSec.id : 'main'
        const withoutCard = prev.map(s => ({ ...s, cards: s.cards.filter(c => c.id !== d.id) }))
        return withoutCard.map(s =>
          s.id !== targetId ? s : { ...s, cards: insertCardSorted(s.cards, updated) }
        )
      }
      // New user-created cards always go to main regardless of time
      const newCard: Card = { ...d, id: uid(), done: false }
      return prev.map(s =>
        s.id !== 'main' ? s : { ...s, cards: insertCardSorted(s.cards, newCard) }
      )
    })
    setModal(null)
    showToast(data.id ? 'task updated' : 'task added')
  }

  // ── Habit helpers ──────────────────────────────────────────────────────────

  function habitCompsFor(habitId: string): TodayHabitComp[] {
    return todayHabitComps.filter(c => c.habit_id === habitId)
  }

  function calcConsistency(habit: TodayHabit, windowDays = 30): { done: number; due: number } {
    const todayStr  = localDateStr()
    const todayDate = new Date(todayStr + 'T12:00:00')
    const compMap   = new Map(habitCompsFor(habit.id).map(c => [c.date, c]))
    let due = 0, done = 0
    for (let i = 0; i < windowDays; i++) {
      const d  = new Date(todayDate); d.setDate(d.getDate() - i)
      const ds = localDateStr(d)
      if (!isDueOn(habit, ds)) continue
      const comp = compMap.get(ds)
      if (comp?.skipped) continue
      due++
      if (comp && !comp.skipped && comp.value >= (habit.target_value ?? 1)) done++
    }
    return { done, due }
  }

  async function handleTodayHabitToggle(habit: TodayHabit) {
    if (!sbRef.current || !userIdRef.current) return
    HAPTIC.light()
    const today     = localDateStr()
    const target    = habit.target_value ?? 1
    const todayComp = todayHabitComps.find(c => c.habit_id === habit.id && c.date === today)
    const wasDone   = todayComp != null && !todayComp.skipped && todayComp.value >= target
    const filtered  = todayHabitComps.filter(c => !(c.habit_id === habit.id && c.date === today))

    if (wasDone) {
      setTodayHabitComps(filtered)
      await sbRef.current.from('habit_completions').delete()
        .eq('habit_id', habit.id).eq('date', today).eq('user_id', userIdRef.current)
    } else {
      const optimistic: TodayHabitComp = { habit_id: habit.id, date: today, value: target, skipped: false, note: null }
      setTodayHabitComps([...filtered, optimistic])
      setHabitSparkleId(habit.id)
      triggerHabitSparkle()
      setTimeout(() => setHabitSparkleId(null), 950)
      await sbRef.current.from('habit_completions').upsert(
        { habit_id: habit.id, date: today, value: target, skipped: false, user_id: userIdRef.current },
        { onConflict: 'habit_id,date' }
      )
    }
  }

  async function handleTodayHabitAdjust(habit: TodayHabit, delta: number) {
    if (!sbRef.current || !userIdRef.current) return
    HAPTIC.light()
    const today     = localDateStr()
    const target    = habit.target_value ?? 1
    const todayComp = todayHabitComps.find(c => c.habit_id === habit.id && c.date === today)
    const current   = todayComp?.skipped ? 0 : (todayComp?.value ?? 0)
    const next      = Math.max(0, Math.min(target, current + delta))
    const filtered  = todayHabitComps.filter(c => !(c.habit_id === habit.id && c.date === today))

    if (next === 0) {
      setTodayHabitComps(filtered)
      await sbRef.current.from('habit_completions').delete()
        .eq('habit_id', habit.id).eq('date', today).eq('user_id', userIdRef.current)
    } else {
      const crossedTarget = current < target && next >= target
      const optimistic: TodayHabitComp = { habit_id: habit.id, date: today, value: next, skipped: false, note: null }
      setTodayHabitComps([...filtered, optimistic])
      if (crossedTarget) {
        setHabitSparkleId(habit.id)
        triggerHabitSparkle()
        setTimeout(() => setHabitSparkleId(null), 950)
      }
      await sbRef.current.from('habit_completions').upsert(
        { habit_id: habit.id, date: today, value: next, skipped: false, user_id: userIdRef.current },
        { onConflict: 'habit_id,date' }
      )
    }
  }

  async function handleTodayHabitSkip(habit: TodayHabit) {
    if (!sbRef.current || !userIdRef.current) return
    HAPTIC.light()
    const today    = localDateStr()
    const filtered = todayHabitComps.filter(c => !(c.habit_id === habit.id && c.date === today))
    const optimistic: TodayHabitComp = { habit_id: habit.id, date: today, value: 0, skipped: true, note: null }
    setTodayHabitComps([...filtered, optimistic])
    await sbRef.current.from('habit_completions').upsert(
      { habit_id: habit.id, date: today, value: 0, skipped: true, user_id: userIdRef.current },
      { onConflict: 'habit_id,date' }
    )
  }

  async function handleSaveHabit(data: HabitFormData) {
    if (!sbRef.current || !userIdRef.current) return
    const isNew = !data.id
    if (isNew) {
      const maxOrder = todayHabits.reduce((m, h) => Math.max(m, h.sort_order), -1)
      const row = { ...data, user_id: userIdRef.current, sort_order: maxOrder + 1, created_at: new Date().toISOString() }
      const { data: inserted } = await sbRef.current.from('habits').insert(row).select('*').single()
      if (inserted) setTodayHabits(prev => [...prev, inserted as TodayHabit])
    } else {
      const { data: updated } = await sbRef.current.from('habits')
        .update({ ...data, user_id: userIdRef.current })
        .eq('id', data.id!).select('*').single()
      if (updated) setTodayHabits(prev => prev.map(h => h.id === data.id ? updated as TodayHabit : h))
    }
    setHabitModal(null)
    showToast(isNew ? 'habit added ✦' : 'habit updated')
  }

  async function handleDeleteHabit(id: string) {
    if (!sbRef.current || !userIdRef.current) return
    setTodayHabits(prev => prev.filter(h => h.id !== id))
    setTodayHabitComps(prev => prev.filter(c => c.habit_id !== id))
    setHabitModal(null)
    await sbRef.current.from('habits').delete().eq('id', id).eq('user_id', userIdRef.current)
  }

  async function doGenerate(opts?: {
    description?: string
    energy?: 'low' | 'medium' | 'high'
    startAfter?: string
    priorities?: { text: string; done: boolean }[]
    prependCards?: Card[]
  }) {
    const undoneTasks      = quickTasks.filter(t => !t.done).map(t => t.text)
    const activePriorities = (opts?.priorities ?? priorities).filter(p => p.text.trim()).map(p => p.text)
    if (generating) return
    setGenerating(true)
    const apiEnergy       = opts?.energy ?? (brewEnergy ? BREW_ENERGY_MAP[brewEnergy] : energy ?? 'medium')
    const carryoverLabels = opts?.prependCards?.map(c => c.label) ?? []
    const startAfterTime  = opts?.startAfter ?? minutesToTime(morningEndMins)
    const startAfterMins  = timeToMinutes(startAfterTime) ?? morningEndMins

    const description = opts?.description ?? (() => {
      const lines: string[] = []

      lines.push(`Energy: ${apiEnergy}`)
      if (brewFocus) lines.push(`Focus: ${brewFocus === 'locked' ? 'locked in' : brewFocus}`)
      lines.push(`Morning routine ends at: ${startAfterTime} — schedule all tasks after this time`)

      if (brewMainTask.trim()) {
        lines.push('')
        lines.push(`Most important today: ${brewMainTask.trim()}`)
      }

      // Fixed commitments always come before priorities / tasks
      const fixedItems = brewFixed.filter(f => f.name.trim())
      if (fixedItems.length || !brewSkipLunch) {
        lines.push('')
        lines.push('Fixed commitments:')
        for (const f of fixedItems) lines.push(`- ${f.name}${f.time ? ` at ${f.time}` : ''}`)
        if (!brewSkipLunch) lines.push(`- lunch at ${brewLunchTime} (${brewLunchDuration} min — protected block, do not schedule anything during this window)`)
      }

      if (activePriorities.length) {
        lines.push('')
        lines.push('Priorities:')
        activePriorities.forEach((p, i) => lines.push(`${i + 1}. ${p}`))
      }

      // Dedup: remove tasks already listed in priorities
      const prioritySet = new Set(activePriorities.map(p => p.toLowerCase().trim()))
      const dedupedBrewTasks  = brewTasks.filter(t => t.task.trim() && !prioritySet.has(t.task.toLowerCase().trim()))
      const dedupedQuickTasks = undoneTasks.filter(t => !prioritySet.has(t.toLowerCase().trim()))
      if (dedupedBrewTasks.length || dedupedQuickTasks.length) {
        lines.push('')
        lines.push('Tasks:')
        for (const t of dedupedBrewTasks) {
          const tp = t.timePreference === 'specific' && t.specificTime
            ? ` at ${t.specificTime}`
            : t.timePreference !== 'anytime' ? ` (${t.timePreference})` : ''
          lines.push(`- ${t.task}${tp}`)
        }
        for (const t of dedupedQuickTasks) lines.push(`- ${t}`)
      }

      // Carryover: merge card labels + brew text, deduplicate
      const carryoverSeen = new Set<string>()
      const allCarryover: string[] = []
      for (const item of [...carryoverLabels, ...brewCarryover.trim().split(',').map(s => s.trim()).filter(Boolean)]) {
        const key = item.toLowerCase()
        if (!carryoverSeen.has(key)) { carryoverSeen.add(key); allCarryover.push(item) }
      }
      if (allCarryover.length) {
        lines.push('')
        lines.push('Carry over from yesterday:')
        for (const item of allCarryover) lines.push(`- ${item}`)
      }

      if (brewAdjust.trim()) {
        lines.push('')
        lines.push(`Additional notes: ${brewAdjust.trim()}`)
      }

      return lines.join('\n')
    })()
    try {
      const res = await fetch('/api/generate-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, energy: apiEnergy, startAfter: startAfterTime, tasks: undoneTasks, priorities: activePriorities, tenure, daysSinceJoined, hard_day: isHardDay }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      const rawCards: (Card & { dur: string | number })[] = data.cards
        ?? (data.sections ?? []).flatMap((s: { cards: Card[] }) => s.cards)
      if (rawCards.length) {
        let mainCards: Card[] = rawCards
          .map(raw => ({
            ...raw,
            id:    uid(),
            done:  false,
            dur:   parseDur(raw.dur),
            label: (raw.label ?? '').toLowerCase(),
            note:  (raw.note  ?? '').toLowerCase(),
            tip:   (raw.tip   ?? '').toLowerCase(),
          }))
          .filter(card => {
            const t = timeToMinutes(card.time)
            return t === null || t >= startAfterMins
          })
          .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))

        if (opts?.prependCards?.length) {
          const aiLabels = new Set(mainCards.map(c => c.label.toLowerCase()))
          const uniqueCarryover = opts.prependCards.filter(c => !aiLabels.has(c.label.toLowerCase()))
          mainCards = [...uniqueCarryover, ...mainCards].sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999))
        }

        // Inject lunch card — always client-side so it's reliable and styled correctly
        if (!brewSkipLunch) {
          const lunchTime24 = from12hr(brewLunchTime)
          const lunchMins = timeToMinutes(lunchTime24)
          if (lunchMins !== null) {
            const lunchCard: Card = {
              id: uid(), label: 'lunch', time: lunchTime24,
              dur: brewLunchDuration, done: false, iconIdx: 16,
              note: '', tip: '', highlight: false,
            }
            mainCards = mainCards.filter(c => c.label !== 'lunch')
            mainCards = insertCardSorted(mainCards, lunchCard)
          }
        }

        const newSections = sections.map(s => s.id === 'main' ? { ...s, cards: mainCards } : s)
        setSections(newSections)
        // Save immediately — debounced write cancels on unmount, so navigating away would lose it
        if (sbRef.current && userIdRef.current) {
          sbRef.current.from('schedules').upsert({
            user_id: userIdRef.current, date: TODAY, sections: newSections,
            energy, intention, tasks: quickTasks, priorities, affirmation,
          }, { onConflict: 'user_id,date' }).then(() => {})
        }
        showToast('schedule generated')
        setBrewEnergy(null)
        setBrewFocus(null)
        setBrewTasks([{ task: '', timePreference: 'anytime' }])
        setBrewAdjust('')
        setBrewReview('')
        setBrewFixed([{ name: '', time: '' }])
        setBrewCarryover('')
        setBrewMainTask('')
        setBrewSkipLunch(false)
        setQuickTasks([])
      }
    } catch {
      setGenerateError(true)
    }
    setGenerating(false)
  }


  async function generateSchedule() {
    if (generating) return
    const prependCards: Card[] = carryoverItems
      .filter(item => selectedCarryoverIds.has(item.id))
      .map(item => ({
        id: uid(), label: item.label, time: item.time || '9:00', dur: item.dur,
        done: false, iconIdx: item.iconIdx, note: '', tip: '', highlight: false,
        carryover: true,
      }))
    await doGenerate(prependCards.length ? { prependCards } : undefined)
  }

  function setIntentionValue() {
    if (!draft.trim()) return
    setIntention(draft.trim())
    setIntentionSet(true)
  }

  function nudgeCardTime(cardId: string, deltaMins: number) {
    HAPTIC.light()
    setSections(prev => prev.map(s => ({
      ...s, cards: s.cards.map(c => {
        if (c.id !== cardId) return c
        const t = timeToMinutes(c.time) ?? 0
        const clamped = Math.max(0, Math.min(23 * 60 + 59, t + deltaMins))
        return { ...c, time: minutesToTime(clamped) }
      })
    })))
  }

  function setCardTime(cardId: string, time: string) {
    setSections(prev => prev.map(s => ({
      ...s, cards: s.cards.map(c => c.id === cardId ? { ...c, time } : c)
    })))
  }

  function setCardDuration(cardId: string, mins: number) {
    HAPTIC.light()
    setSections(prev => prev.map(s => ({
      ...s, cards: s.cards.map(c => c.id === cardId ? { ...c, dur: mins } : c)
    })))
    setDurationPickerCard(null)
  }

  function duplicateCard(card: Card) {
    HAPTIC.light()
    const t = timeToMinutes(card.time) ?? 0
    const offset = card.dur > 0 ? card.dur : 30
    const newCard: Card = { ...card, id: uid(), done: false, time: minutesToTime(Math.min(23 * 60 + 59, t + offset)) }
    setSections(prev => prev.map(s => s.id === 'main' ? { ...s, cards: insertCardSorted(s.cards, newCard) } : s))
    showToast('task duplicated')
  }

  function saveInlineRename() {
    if (!renamingCardId) return
    const trimmed = renameDraft.trim().toLowerCase()
    if (trimmed) {
      setSections(prev => prev.map(s => ({
        ...s, cards: s.cards.map(c => c.id === renamingCardId ? { ...c, label: trimmed } : c)
      })))
    }
    setRenamingCardId(null)
    setRenameDraft('')
  }

  async function handleEveningFlowDone(data: { wentWell: string; gratitudes: string[]; intentionTomorrow: string; eveningEnergy: EveningEnergy | null }) {
    const isFirstSave = !reflReflected
    setReflWentWell(data.wentWell)
    setReflGratitudes([...(data.gratitudes ?? []), '', '', ''].slice(0, 3))
    setReflIntentionTomorrow(data.intentionTomorrow)
    setReflEveningEnergy(data.eveningEnergy)
    setReflReflecting(false)
    setReflReflected(true)
    if (sbRef.current && userIdRef.current) {
      await sbRef.current.from('evening_reflections').upsert({
        user_id: userIdRef.current, date: TODAY,
        went_well: data.wentWell.trim(), improve: '',
        gratitudes: data.gratitudes.map(g => g.trim()).filter(Boolean),
        intention_tomorrow: data.intentionTomorrow.trim(),
      }, { onConflict: 'user_id,date' })
      if (data.eveningEnergy) {
        await sbRef.current.from('schedules').upsert(
          { user_id: userIdRef.current, date: TODAY, energy_evening: data.eveningEnergy },
          { onConflict: 'user_id,date' }
        )
      }
      if (isFirstSave && data.wentWell.trim()) {
        await sbRef.current.from('wins').insert({
          user_id: userIdRef.current,
          text: data.wentWell.trim(),
        })
      }
    }
  }

  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }
        @keyframes slideIn { from { opacity:0;transform:translateX(14px) } to { opacity:1;transform:translateX(0) } }
        @keyframes fadeIn  { from { opacity:0 } to { opacity:1 } }
        .modal-field { width:100%; background:var(--field); border:1px solid rgba(var(--rc),0.15); border-radius:12px; padding:10px 13px; font-size:16px; color:var(--plum); outline:none; font-family:DM Sans,sans-serif; }
        .modal-field:focus { border-color:rgba(var(--rc),0.4); }
        .modal-field::placeholder { color:rgba(var(--mc),0.32); }
      `}</style>

      {showMorningFlow && (
        <MorningFlow initialWake={morningInitialWake} yesterdayIntention={yesterdayIntention} isHardDay={isHardDay} onDone={handleMorningFlowDone} />
      )}

      <div className="min-h-screen pb-48 page-enter">
        <TopNav />
        <main className="page-main" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 80px)' }}>
          <div style={{ paddingTop: 16 }}>

            {isNight ? (
              <>
                {/* ── Night view ── */}
                <div style={{ marginBottom: 28 }}>
                  <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 44, fontWeight: 400, fontStyle: 'italic', color: 'var(--plum)', lineHeight: 1.1, margin: 0 }}>
                    goodnight{userName ? `, ${userName.split(' ')[0].toLowerCase()}.` : '.'}
                  </h1>
                </div>

                {intention && (
                  <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 14 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>today&apos;s intention</div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.5 }}>{intention}</div>
                  </div>
                )}

                {/* Evening routine cards */}
                {(() => {
                  const eveningSection = sections.find(s => s.id === 'evening')
                  if (!eveningSection || eveningSection.cards.length === 0) return null
                  return (
                    <div style={{ background: 'linear-gradient(135deg, rgba(200,155,80,0.1), rgba(var(--bc),0.05))', backdropFilter: 'blur(12px)', border: '1px solid rgba(200,155,80,0.15)', borderRadius: 20, padding: '12px 16px', marginBottom: 14 }}>
                      {eveningSection.cards.map(card => (
                        <ScheduleCard key={card.id} card={card} editing={false}
                          onToggle={() => toggleCard('evening', card.id)}
                          onEdit={() => setModal({ type: 'edit-card', card })}
                          onDelete={() => deleteCard('evening', card.id)}
                        />
                      ))}
                    </div>
                  )
                })()}

                {/* Evening reflection */}
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 14 }}>
                  {reflReflected ? (
                    <>
                      {reflWentWell && <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: 'var(--plum)', margin: '0 0 14px', lineHeight: 1.5 }}>{reflWentWell}</p>}
                      {reflGratitudes.filter(Boolean).length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                          {reflGratitudes.filter(Boolean).map((g, i) => (
                            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                              <span style={{ color: 'var(--gold)', fontSize: 11, marginTop: 3, flexShrink: 0 }}>✦</span>
                              <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.45 }}>{g}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {reflIntentionTomorrow && <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', margin: '12px 0 0', opacity: 0.75 }}>tomorrow: {reflIntentionTomorrow}</p>}
                      {reflEveningEnergy && (
                        <p style={{ fontSize: 11, color: 'var(--soft)', margin: '10px 0 0', opacity: 0.55, fontFamily: 'DM Sans, sans-serif' }}>
                          energy today: {reflEveningEnergy}
                        </p>
                      )}
                      <button onClick={() => setReflReflecting(true)} style={{ marginTop: 14, fontSize: 10, color: 'var(--soft)', background: 'none', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 8, padding: '5px 14px', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>edit</button>
                    </>
                  ) : (
                    <>
                      <p style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.6, margin: '0 0 18px', opacity: 0.8 }}>take a moment before you rest.</p>
                      <button onClick={() => setReflReflecting(true)} style={{ width: '100%', padding: '14px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, cursor: 'pointer' }}>reflect on your day</button>
                    </>
                  )}
                </div>

                {reflReflecting && (
                  <EveningReflectionFlow
                    initial={{ wentWell: reflWentWell, gratitudes: reflGratitudes, intentionTomorrow: reflIntentionTomorrow, eveningEnergy: reflEveningEnergy }}
                    onDone={handleEveningFlowDone}
                    onCancel={() => setReflReflecting(false)}
                  />
                )}
              </>
            ) : (
              <>

            {/* Greeting */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 2 }}>
                  {greeting}
                </div>
                <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.5, marginBottom: 6, letterSpacing: '0.2px' }}>
                  {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toLowerCase()}
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 28, fontWeight: 400, color: 'var(--plum)', lineHeight: 1.2 }}>
                  {userName ? <><em style={{ color: 'var(--rose)' }}>{userName}</em>, {DAILY_TITLE.replace(' ✦', '')} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></> : <>{DAILY_TITLE.replace(' ✦', '')} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></>}
                </div>
              </div>
              <button onClick={openMorningCheckIn} title="morning check-in" style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', marginTop: 4, flexShrink: 0 }}>
                <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              </button>
            </div>

            {/* ── Midday check-in button ── */}
            {!!wakeTime && currentMins < 18 * 60 && !!userIdRef.current && (
              <button
                onClick={() => setMiddayOpen(true)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 14px', borderRadius: 14, border: '1px solid rgba(var(--rc),0.15)', background: 'rgba(var(--rc),0.04)', cursor: 'pointer', marginBottom: 14, textAlign: 'left' }}
              >
                <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--rose)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
                </svg>
                <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)', flex: 1 }}>midday check-in</span>
                <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', opacity: 0.45 }}>→</span>
              </button>
            )}

            {/* ── Habits ── */}
            {!isNight && (() => {
              const todayStr     = localDateStr()
              const visibleHabits = todayHabits.filter(h => isDueOn(h, todayStr))
              if (visibleHabits.length === 0 && todayHabits.length === 0) return null
              return (
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '14px 16px', marginBottom: 14 }}>
                  {/* Section header */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.5 }}>habits</div>
                    <button
                      onClick={() => setHabitModal({ type: 'add' })}
                      style={{ background: 'none', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.8px' }}
                    >+ add</button>
                  </div>

                  {visibleHabits.length === 0 ? (
                    <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', opacity: 0.55, lineHeight: 1.5 }}>
                      no habits due today — enjoy the space
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {visibleHabits.map((habit, idx) => {
                        const todayComp   = todayHabitComps.find(c => c.habit_id === habit.id && c.date === todayStr)
                        const target      = habit.target_value ?? 1
                        const currentVal  = todayComp?.skipped ? 0 : (todayComp?.value ?? 0)
                        const done        = todayComp != null && !todayComp.skipped && currentVal >= target
                        const skipped     = todayComp?.skipped === true
                        const streak      = habitCurrentStreak(habit, habitCompsFor(habit.id))
                        const { done: cdone, due: cdue } = calcConsistency(habit)
                        const isMeasurable = habit.measure_type === 'count' || habit.measure_type === 'duration'
                        const step        = habit.measure_type === 'duration' ? 5 : 1
                        const isLast      = idx === visibleHabits.length - 1
                        return (
                          <div key={habit.id} style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 8, paddingBottom: 8, borderBottom: isLast ? 'none' : '1px solid rgba(var(--rc),0.06)' }}>
                            {/* Ring */}
                            <TodayHabitRing
                              habit={habit} done={done} skipped={skipped} streak={streak}
                              value={currentVal} target={target}
                              onToggle={() => isMeasurable ? handleTodayHabitAdjust(habit, step) : handleTodayHabitToggle(habit)}
                              hasSparkle={habitSparkleId === habit.id} sparkleKey={habitSparkleKey}
                            />

                            {/* Info — tap to edit */}
                            <button
                              onClick={() => setHabitModal({ type: 'edit', habit })}
                              style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}
                            >
                              <div style={{ fontSize: 13, fontWeight: 500, color: done ? 'var(--soft)' : 'var(--plum)', textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.55 : 1, transition: 'all 0.25s', lineHeight: 1.3, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {habit.name}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                {isMeasurable ? (
                                  <span style={{ fontSize: 11, fontWeight: 600, color: done ? (habit.color ?? 'var(--sage)') : 'var(--soft)', opacity: skipped ? 0.4 : done ? 0.9 : 0.65, transition: 'all 0.25s' }}>
                                    {currentVal} / {target}{habit.target_unit ? ` ${habit.target_unit}` : ''}
                                  </span>
                                ) : (
                                  <>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: habit.color ?? 'var(--rose)', opacity: skipped ? 0.4 : 0.9 }}>
                                      {cdue > 0 ? `${cdone}/${cdue}` : '—'}
                                    </span>
                                    <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.45 }}>days</span>
                                  </>
                                )}
                                {streak > 0 && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: streak >= 7 ? '#c9957a' : 'var(--soft)', opacity: 0.7, marginLeft: 2 }}>
                                    ·{' '}
                                    <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M12 12c2-2.96 0-7-1-8 0 3.038-1.773 4.741-3 6-1.226 1.26-2 3.24-2 5a6 6 0 1 0 12 0c0-1.532-1.056-3.94-2-5-1 2-2.5 2-4 2z"/>
                                    </svg>
                                    <span style={{ fontSize: 10 }}>{streak}</span>
                                  </span>
                                )}
                                {skipped && (
                                  <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.45, fontStyle: 'italic' }}>· skipped</span>
                                )}
                              </div>
                            </button>

                            {/* Right controls */}
                            {isMeasurable ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                <button
                                  onClick={() => handleTodayHabitAdjust(habit, -step)}
                                  disabled={currentVal === 0}
                                  style={{ width: 28, height: 28, borderRadius: 8, border: '1px solid rgba(var(--rc),0.2)', background: 'transparent', fontSize: 16, color: 'var(--soft)', cursor: currentVal === 0 ? 'default' : 'pointer', opacity: currentVal === 0 ? 0.25 : 0.65, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}
                                >−</button>
                                <button
                                  onClick={() => handleTodayHabitAdjust(habit, step)}
                                  disabled={done}
                                  style={{ width: 28, height: 28, borderRadius: 8, border: '1px solid rgba(var(--rc),0.2)', background: done ? 'rgba(138,175,142,0.15)' : 'transparent', fontSize: 16, color: done ? 'var(--sage)' : 'var(--soft)', cursor: done ? 'default' : 'pointer', opacity: done ? 0.65 : 0.85, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}
                                >+</button>
                              </div>
                            ) : !done && !skipped ? (
                              <button
                                onClick={() => handleTodayHabitSkip(habit)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px', fontSize: 10, color: 'var(--soft)', opacity: 0.45, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}
                              >
                                skip today
                              </button>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* ── Gentle mode suggestion ── */}
            {suggestHardDay && (
              <div style={{ background: 'rgba(154,122,104,0.08)', border: '1px solid rgba(154,122,104,0.22)', borderRadius: 16, padding: '13px 16px', marginBottom: 12 }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--plum)', lineHeight: 1.5, marginBottom: 10 }}>
                  today might call for a gentler pace — want to switch to low energy mode?
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => { activateHardDay(); setSuggestHardDay(false) }}
                    style={{ flex: 1, padding: '8px', borderRadius: 10, border: 'none', background: 'rgba(154,122,104,0.18)', color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    yes, gentle mode
                  </button>
                  <button
                    onClick={() => setSuggestHardDay(false)}
                    style={{ flex: 1, padding: '8px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.15)', background: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer' }}>
                    no, I&apos;m good
                  </button>
                </div>
              </div>
            )}

            {/* ── Active hard day banner ── */}
            {isHardDay && !hardDayDismissed && (
              <div style={{ background: 'rgba(154,122,104,0.1)', border: '1px solid rgba(154,122,104,0.25)', borderRadius: 16, padding: '13px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--plum)', lineHeight: 1.5, marginBottom: 2 }}>low energy day</div>
                  <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.4 }}>small moves still move you. just one thing at a time.</div>
                </div>
                <button onClick={dismissHardDay} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 18, padding: '2px 4px', lineHeight: 1, flexShrink: 0, opacity: 0.5 }}>×</button>
              </div>
            )}

            {/* ── Progress bar — silent 2px ── */}
            <div style={{ height: 2, borderRadius: 2, background: 'rgba(var(--rc),0.08)', overflow: 'hidden', marginBottom: 20 }}>
              <div style={{ height: '100%', borderRadius: 2, background: 'linear-gradient(90deg, var(--rose), var(--mauve))', width: `${pct}%`, transition: 'width 0.4s ease' }} />
            </div>

            {/* ── Celebration ── */}
            {celebrated && (
              <div style={{ textAlign: 'center', padding: '4px 0 14px', position: 'relative' }}>
                <SparkleParticles sparkleKey={celebSparkleKey} />
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: 'var(--mauve)', margin: 0 }}>you did it ✦</p>
                <p style={{ fontSize: 11, color: 'var(--soft)', marginTop: 3, opacity: 0.7 }}>everything&apos;s done for today</p>
              </div>
            )}

            {/* ── Intention ── */}
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>today&apos;s intention</div>
                {intentionSet && <button onClick={() => { setDraft(intention); setIntentionSet(false) }} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>edit</button>}
              </div>
              {intentionSet ? (
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: intention ? 'var(--plum)' : 'rgba(var(--mc),0.3)', lineHeight: 1.5, minHeight: 28 }}>{intention || 'no intention set'}</div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} placeholder="I intend to..." rows={2} autoCapitalize="none" enterKeyHint="done" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setIntentionValue() } }} style={{ flex: 1, height: 56, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12, padding: '10px 13px', color: 'var(--plum)', outline: 'none', lineHeight: 1.5 }} />
                  <button onClick={setIntentionValue} style={{ padding: '0 14px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(var(--rc),0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>set</button>
                </div>
              )}
            </div>

            {/* ── Priorities ── */}
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, marginBottom: 10, overflow: 'hidden' }}>
              <div style={{ padding: '18px 20px 14px' }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 12 }}>{isHardDay ? 'one thing' : 'top 3'}</div>
                {!priorities.some(p => p.text.trim()) && (
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', opacity: 0.6, margin: '0 0 8px', lineHeight: 1.5 }}>
                    what would make today feel like it counted?
                  </p>
                )}
                {priorities.slice(0, isHardDay ? 1 : 3).map((pr, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: idx < (isHardDay ? 0 : 2) ? '1px solid rgba(var(--rc),0.07)' : 'none' }}>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 18, fontWeight: 300, color: pr.text ? 'var(--rose)' : 'rgba(var(--rc),0.25)', flexShrink: 0, width: 16, textAlign: 'center', lineHeight: 1 }}>{idx + 1}</span>
                    {pr.text ? (
                      <PriorityCheckbox done={pr.done} onToggle={() => togglePriority(idx)} />
                    ) : (
                      <div style={{ width: 18, height: 18, borderRadius: 5, border: '1.5px dashed rgba(var(--rc),0.2)', flexShrink: 0 }} />
                    )}
                    {editingPriority === idx ? (
                      <input autoFocus value={priorityDraft} onChange={e => setPriorityDraft(e.target.value)}
                        autoCapitalize="none" enterKeyHint="done"
                        onKeyDown={e => { if (e.key === 'Enter') savePriority(idx); if (e.key === 'Escape') { setEditingPriority(null); setPriorityDraft('') } }}
                        onBlur={() => savePriority(idx)} placeholder={`priority ${idx + 1}...`}
                        style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 16, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }} />
                    ) : (
                      <button onClick={() => { setEditingPriority(idx); setPriorityDraft(pr.text) }}
                        style={{ flex: 1, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
                        <span style={{ fontSize: 13, color: pr.text ? 'var(--plum)' : 'rgba(var(--rc),0.35)', textDecoration: pr.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: pr.done ? 0.5 : 1 }}>
                          {pr.text || `add priority ${idx + 1}...`}
                        </span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* ── Schedule ── */}
            {!loaded && (
              <div style={{ marginBottom: 10 }}>
                {[80, 60, 75].map((w, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '11px 14px', marginBottom: 6 }}>
                    <div style={{ flex: 1 }}>
                      <Skeleton width={`${w}%`} height={13} borderRadius={6} style={{ marginBottom: 5 }} />
                      <Skeleton width="35%" height={11} borderRadius={5} />
                    </div>
                    <Skeleton width={20} height={20} borderRadius="50%" />
                  </div>
                ))}
              </div>
            )}
            {loaded && (() => {
              const morningSection = sections.find(s => s.id === 'morning')
              const mainSection    = sections.find(s => s.id === 'main')
              const eveningSection = sections.find(s => s.id === 'evening')
              const mainCardIds    = mainSection?.cards.map(c => c.id) ?? []
              const editing        = !!editingId
              let nowInserted      = false

              function renderCards(secCards: Card[], secId: SectionId) {
                return secCards.map((card, i) => {
                  const cMins = timeToMinutes(card.time) ?? 0
                  const pMins = i > 0 ? (timeToMinutes(secCards[i - 1].time) ?? 0) : -Infinity
                  const showNow = !nowInserted && !card.done && cMins >= currentMins && pMins < currentMins
                  if (showNow) nowInserted = true
                  const handleMenu  = () => setMenuCard({ card, sectionId: secId })
                  return (
                    <Fragment key={card.id}>
                      {showNow && <NowLine currentMins={currentMins} />}
                      {card.routine ? (
                        <ScheduleCard card={card} sectionId={secId} editing={editing}
                          onToggle={() => toggleCard(secId, card.id)}
                          onEdit={() => setModal({ type: 'edit-card', card })}
                          onDelete={() => deleteCard(secId, card.id)}
                          onMenu={handleMenu}
                          isNextUp={nextUpCardId === card.id}
                        />
                      ) : (
                        <SortableCard card={card} sectionId={secId} editing={editing}
                          onToggle={() => toggleCard(secId, card.id)}
                          onEdit={() => setModal({ type: 'edit-card', card })}
                          onDelete={() => deleteCard(secId, card.id)}
                          onDuplicate={() => duplicateCard(card)}
                          onNudgeTime={delta => nudgeCardTime(card.id, delta)}
                          onSetTime={time => setCardTime(card.id, time)}
                          onSetDuration={mins => setCardDuration(card.id, mins)}
                          showDurationPicker={durationPickerCard === card.id}
                          onToggleDurationPicker={() => setDurationPickerCard(prev => prev === card.id ? null : card.id)}
                          isNextUp={nextUpCardId === card.id}
                          isConflict={conflictCardIds.has(card.id)}
                          isRenamingLabel={renamingCardId === card.id}
                          renameDraft={renameDraft}
                          onRenameDraftChange={v => { setRenamingCardId(card.id); setRenameDraft(v) }}
                          onSaveRename={saveInlineRename}
                          onMenu={handleMenu}
                        />
                      )}
                      {nudge?.completedId === card.id && (
                        <div style={{ fontSize: 11, color: 'var(--soft)', padding: '0 2px 6px', opacity: 0, animation: 'nudgeFade 4s ease forwards', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                          <style>{`@keyframes nudgeFade{0%{opacity:0}10%{opacity:0.65}80%{opacity:0.65}100%{opacity:0}}`}</style>
                          up next → {nudge.nextLabel}
                        </div>
                      )}
                    </Fragment>
                  )
                })
              }

              const mainUndone = mainSection?.cards.filter(c => !c.done) ?? []

              return (
                <>
                  {/* ── Morning routine ── */}
                  {(morningSection?.cards.length ?? 0) > 0 && (
                    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '12px 18px 8px', marginBottom: 6 }}>
                      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.5, marginBottom: 8 }}>morning</div>
                      {renderCards(morningSection!.cards, 'morning')}
                    </div>
                  )}

                  {/* ── Main tasks ── */}
                  <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '12px 18px 8px', marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 10 }}>
                      <div style={{ flex: 1 }} />

                      {allCards.some(c => !c.done) && (
                        <button onClick={() => { const now = new Date(); setRescheduleDraft(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`); setRescheduleOpen(true) }} title="reschedule" style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--line)', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', cursor: 'pointer', flexShrink: 0 }}>
                          <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        </button>
                      )}
                      <button onClick={() => setModal({ type: 'add-card', prefillTime: toPickerTime(minutesToTime(Math.round((morningEndMins + eveningCutoff) / 2))) || undefined })} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px', fontSize: 13, lineHeight: 1.4, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>+</button>
                      <button onClick={() => setEditingId(prev => prev ? null : 'main')} style={{ background: editing ? 'rgba(var(--rc),0.08)' : 'none', border: `1px solid ${editing ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editing ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s' }}>{editing ? 'done' : 'edit'}</button>
                      <Link href="/routines" title="edit routines" style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--line)', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', opacity: 0.6, textDecoration: 'none', flexShrink: 0 }}>
                        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </Link>
                    </div>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      <SortableContext items={mainCardIds} strategy={verticalListSortingStrategy}>
                        {(mainSection?.cards.length ?? 0) === 0 && (
                          <div style={{ padding: '4px 0 8px' }}>
                            <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, margin: '0 0 6px' }}>nothing planned yet. want to build your day?</p>
                            <button onClick={() => setPlanMyDayOpen(true)} style={{ fontSize: 11, color: 'var(--mauve)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', opacity: 0.7 }}>plan my day →</button>
                          </div>
                        )}
                        {renderCards(mainSection?.cards ?? [], 'main')}
                        {!nowInserted && mainUndone.length > 0 && currentMins > (timeToMinutes(mainUndone[mainUndone.length - 1].time) ?? 0) && (
                          <NowLine currentMins={currentMins} />
                        )}
                      </SortableContext>
                    </DndContext>
                  </div>

                  {/* ── Evening routine ── */}
                  {(eveningSection?.cards.length ?? 0) > 0 && (
                    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '12px 18px 8px', marginBottom: 6 }}>
                      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.5, marginBottom: 8 }}>evening</div>
                      {renderCards(eveningSection!.cards, 'evening')}
                    </div>
                  )}
                </>
              )
            })()}

            {/* ── Start a focus session (standalone, no task selected) ── */}
            {loaded && (
              <div style={{ textAlign: 'center', margin: '6px 0 10px' }}>
                <button
                  onClick={() => router.push('/focus')}
                  style={{ background: 'none', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 12, padding: '8px 20px', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7, letterSpacing: '0.3px', opacity: 0.75 }}
                >
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="currentColor" stroke="none">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                  start a focus session
                </button>
              </div>
            )}

            {/* ── Plan My Day — full-screen flow trigger ── */}
            {!hasSchedule && !generating && (
              <div style={{ marginTop: 8, marginBottom: 22 }}>
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '20px 20px' }}>
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: '0 0 14px', lineHeight: 1.5 }}>
                    {isHardDay ? 'let\'s build a gentle day for you.' : 'ready to shape your day?'}
                  </p>
                  <button
                    onClick={() => setPlanMyDayOpen(true)}
                    style={{ padding: '12px 22px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
                  >
                    {isHardDay ? 'build a gentle day' : 'plan my day →'}
                  </button>
                </div>
              </div>
            )}

              </>
            )}

          </div>
        </main>
      </div>
      <BottomNav />

      {/* Floating add-task button */}
      <button
        onClick={() => setQuickAddOpen(true)}
        style={{
          position: 'fixed', right: 20,
          bottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)',
          width: 52, height: 52, borderRadius: '50%', border: 'none',
          background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
          color: 'white', fontSize: 26, fontWeight: 300, cursor: 'pointer',
          boxShadow: '0 4px 16px rgba(var(--rc),0.35)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 100, lineHeight: 1,
        }}
      >+</button>

      {quickAddOpen && (
        <QuickAddModal
          onClose={() => setQuickAddOpen(false)}
          onSave={card => { saveCard(card); setQuickAddOpen(false) }}
        />
      )}

      {modal && (
        <Modal modal={modal} onClose={() => setModal(null)} onSaveCard={saveCard} />
      )}

      {eveningModalOpen && (
        <ModalOverlay onClose={() => setEveningModalOpen(false)}>
          <div style={{ background: 'var(--surface)', borderRadius: '20px', padding: '24px 22px 28px', width: '100%', maxWidth: 430, animation: 'fadeIn 0.2s ease both' }}>
            <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 6, fontStyle: 'italic' }}>evening routine</h3>
            <p style={{ fontSize: 12, color: 'var(--soft)', marginBottom: 18, lineHeight: 1.5 }}>
              when does your evening wind-down start? tasks from this time onward go into the evening section.
            </p>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>starts at</div>
            <input
              type="time" value={eveningDraft} onChange={e => setEveningDraft(e.target.value)}
              autoCapitalize="none" enterKeyHint="done"
              style={{ width: '100%', background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', marginBottom: 18, boxSizing: 'border-box', WebkitAppearance: 'none', appearance: 'none' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setEveningModalOpen(false)} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
              <button onClick={saveEveningCutoff} disabled={!eveningDraft} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: eveningDraft ? 'pointer' : 'not-allowed', opacity: eveningDraft ? 1 : 0.5 }}>save</button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {rescheduleOpen && (
        <ModalOverlay onClose={() => setRescheduleOpen(false)}>
          <div style={{ background: 'var(--surface)', borderRadius: '20px', padding: '24px 22px 28px', width: '100%', maxWidth: 430, animation: 'fadeIn 0.2s ease both' }}>
            <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 6, fontStyle: 'italic' }}>reschedule from</h3>
            <p style={{ fontSize: 12, color: 'var(--soft)', marginBottom: 18, lineHeight: 1.5 }}>
              all remaining tasks will be stacked starting from this time, in order.
            </p>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>start time</div>
            <input
              type="time" value={rescheduleDraft} onChange={e => setRescheduleDraft(e.target.value)}
              autoCapitalize="none" enterKeyHint="done"
              style={{ width: '100%', background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', marginBottom: 18, boxSizing: 'border-box', WebkitAppearance: 'none', appearance: 'none' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setRescheduleOpen(false)} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
              <button onClick={rescheduleFrom} disabled={!rescheduleDraft} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: rescheduleDraft ? 'pointer' : 'not-allowed', opacity: rescheduleDraft ? 1 : 0.5 }}>reschedule</button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Plan My Day full-screen flow */}
      {planMyDayOpen && (() => {
        const brewInputSt: React.CSSProperties = {
          width: '100%', boxSizing: 'border-box',
          background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.1)',
          borderRadius: 12, padding: '11px 14px', fontSize: 14, color: 'var(--plum)',
          outline: 'none', fontFamily: 'DM Sans, sans-serif',
        }
        const planSteps: FlowStep[] = [
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>how&apos;s your energy today?</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>this helps shape your schedule</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['low', 'okay', 'good', 'great'] as const).map(lvl => {
                    const colors: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: 'var(--rose)' }
                    const active = brewEnergy === lvl
                    return (
                      <button key={lvl} onClick={() => setBrewEnergy(lvl)} style={{ flex: 1, padding: '13px 4px', borderRadius: 14, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'var(--glass)', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', backdropFilter: 'blur(8px)' }}>{lvl}</button>
                    )
                  })}
                </div>
              </>
            ),
            canAdvance: !!brewEnergy,
          },
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>how&apos;s your focus?</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>no right answer here</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['scattered', 'okay', 'locked'] as const).map(lvl => {
                    const colors: Record<string, string> = { scattered: '#9A7A68', okay: '#7A9F7E', locked: 'rgba(108,78,138,0.85)' }
                    const labels: Record<string, string> = { scattered: 'scattered', okay: 'okay', locked: 'locked in' }
                    const active = brewFocus === lvl
                    return (
                      <button key={lvl} onClick={() => setBrewFocus(prev => prev === lvl ? null : lvl)} style={{ flex: 1, padding: '13px 4px', borderRadius: 14, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'var(--glass)', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', backdropFilter: 'blur(8px)' }}>{labels[lvl]}</button>
                    )
                  })}
                </div>
              </>
            ),
            skippable: true,
          },
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>anything locked in today?</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 16, lineHeight: 1.5 }}>appointments, calls, anything with a set time</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {brewFixed.map((item, i) => (
                    <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        autoFocus={i === 0}
                        value={item.name}
                        autoCapitalize="sentences"
                        onChange={e => setBrewFixed(prev => prev.map((f, j) => j === i ? { ...f, name: e.target.value } : f))}
                        onKeyDown={e => {
                          if (e.key === 'Enter') { e.preventDefault(); if (brewFixed.length < 6) setBrewFixed(prev => [...prev.slice(0, i + 1), { name: '', time: '' }, ...prev.slice(i + 1)]) }
                        }}
                        placeholder={i === 0 ? 'e.g. dentist, team call...' : 'another commitment...'}
                        style={{ ...brewInputSt, flex: 1 }}
                      />
                      <input
                        type="time"
                        value={item.time ? toPickerTime(from12hr(item.time)) : ''}
                        onChange={e => setBrewFixed(prev => prev.map((f, j) => j === i ? { ...f, time: e.target.value ? to12hr(fromPickerTime(e.target.value)) : '' } : f))}
                        style={{ ...brewInputSt, width: 100, flexShrink: 0, fontSize: 13, padding: '10px 10px', WebkitAppearance: 'none', appearance: 'none' } as React.CSSProperties}
                      />
                      {brewFixed.length > 1 && (
                        <button onClick={() => setBrewFixed(prev => prev.filter((_, j) => j !== i))}
                          style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>×</button>
                      )}
                    </div>
                  ))}
                  {brewFixed.length < 6 && (
                    <button onClick={() => setBrewFixed(prev => [...prev, { name: '', time: '' }])}
                      style={{ padding: '9px 14px', borderRadius: 12, border: '1px dashed rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontSize: 12, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}>+ add another</button>
                  )}
                </div>

                {/* Lunch section */}
                <div style={{ borderTop: '1px solid rgba(var(--rc),0.1)', paddingTop: 18, marginTop: 10 }}>
                  {!brewSkipLunch ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                        <span style={{ fontSize: 13, color: 'var(--soft)', fontWeight: 600, minWidth: 44 }}>lunch</span>
                        <input
                          type="time"
                          value={toPickerTime(from12hr(brewLunchTime))}
                          onChange={e => { if (e.target.value) setBrewLunchTime(to12hr(fromPickerTime(e.target.value))) }}
                          style={{ ...brewInputSt, width: 120, flexShrink: 0, fontSize: 13, padding: '8px 10px', WebkitAppearance: 'none', appearance: 'none' } as React.CSSProperties}
                        />
                        <div style={{ display: 'flex', gap: 5, marginLeft: 'auto' }}>
                          {([30, 45, 60] as const).map(dur => (
                            <button key={dur} onClick={() => setBrewLunchDuration(dur)}
                              style={{ padding: '7px 10px', borderRadius: 10, border: `1.5px solid ${brewLunchDuration === dur ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.12)'}`, background: brewLunchDuration === dur ? 'rgba(var(--rc),0.08)' : 'var(--glass)', color: brewLunchDuration === dur ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: brewLunchDuration === dur ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap' }}>
                              {dur === 60 ? '1 hr' : `${dur}m`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <button onClick={() => setBrewSkipLunch(true)}
                        style={{ background: 'none', border: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', opacity: 0.6, padding: 0 }}>
                        skip lunch block
                      </button>
                    </>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 13, color: 'var(--soft)', opacity: 0.5, fontStyle: 'italic' }}>no lunch block</span>
                      <button onClick={() => setBrewSkipLunch(false)}
                        style={{ background: 'none', border: 'none', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', marginLeft: 'auto' }}>
                        add lunch
                      </button>
                    </div>
                  )}
                </div>
              </>
            ),
            skippable: true,
          },
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>what needs to happen today?</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 16, lineHeight: 1.5 }}>add anything you want to get done &#8212; big or small</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {brewTasks.map((item, i) => (
                    <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px', background: 'rgba(var(--rc),0.04)', borderRadius: 12 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          autoFocus={i === 0}
                          value={item.task}
                          autoCapitalize="sentences"
                          onChange={e => setBrewTasks(prev => prev.map((t, j) => j === i ? { ...t, task: e.target.value } : t))}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              if (brewTasks.length < 8) setBrewTasks(prev => [...prev.slice(0, i + 1), { task: '', timePreference: 'anytime' }, ...prev.slice(i + 1)])
                            }
                            if (e.key === 'Backspace' && item.task === '' && brewTasks.length > 1) {
                              e.preventDefault()
                              setBrewTasks(prev => prev.filter((_, j) => j !== i))
                            }
                          }}
                          placeholder={i === 0 ? 'e.g. finish proposal, call mum...' : 'another task...'}
                          style={{ ...brewInputSt, flex: 1, padding: '9px 12px' }}
                        />
                        {brewTasks.length > 1 && (
                          <button onClick={() => setBrewTasks(prev => prev.filter((_, j) => j !== i))} style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>×</button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {(['morning', 'afternoon', 'evening', 'anytime', 'specific'] as const).map(tp => (
                          <button key={tp} onClick={() => setBrewTasks(prev => prev.map((t, j) => j === i ? { ...t, timePreference: tp } : t))}
                            style={{ flex: 1, minWidth: 0, padding: '4px 2px', borderRadius: 7, border: `1px solid ${item.timePreference === tp ? 'rgba(var(--rc),0.4)' : 'rgba(var(--rc),0.1)'}`, background: item.timePreference === tp ? 'rgba(var(--rc),0.1)' : 'none', color: item.timePreference === tp ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 10, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            {tp === 'specific' ? (item.timePreference === 'specific' && item.specificTime ? item.specificTime : 'at...') : tp}
                          </button>
                        ))}
                      </div>
                      {item.timePreference === 'specific' && (
                        <input
                          type="time"
                          value={item.specificTime ? toPickerTime(from12hr(item.specificTime)) : ''}
                          onChange={e => setBrewTasks(prev => prev.map((t, j) => j === i ? { ...t, specificTime: e.target.value ? to12hr(fromPickerTime(e.target.value)) : '' } : t))}
                          style={{ ...brewInputSt, width: '100%', padding: '6px 10px' } as React.CSSProperties}
                        />
                      )}
                    </div>
                  ))}
                  {brewTasks.length < 8 && (
                    <button onClick={() => setBrewTasks(prev => [...prev, { task: '', timePreference: 'anytime' }])} style={{ padding: '9px 14px', borderRadius: 12, border: '1px dashed rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontSize: 12, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}>+ add another</button>
                  )}
                </div>
              </>
            ),
            skippable: true,
          },
          ...(carryoverLoaded && carryoverItems.length > 0 ? [{
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 27, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>anything still on your mind from yesterday?</h2>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5, opacity: 0.75 }}>deselect anything that no longer fits</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {carryoverItems.map(item => {
                    const isSelected = selectedCarryoverIds.has(item.id)
                    const isZeigarnik = zeigarnikLabels.has(item.label.toLowerCase())
                    return (
                      <div key={item.id}>
                        <button
                          onClick={() => setSelectedCarryoverIds(prev => {
                            const next = new Set(prev)
                            if (next.has(item.id)) next.delete(item.id); else next.add(item.id)
                            return next
                          })}
                          style={{
                            width: '100%', padding: '11px 14px', borderRadius: 14,
                            border: `1.5px solid ${isSelected ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.12)'}`,
                            background: isSelected ? 'rgba(var(--rc),0.08)' : 'var(--glass)',
                            color: isSelected ? 'var(--plum)' : 'rgba(var(--mc),0.5)',
                            fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer',
                            textAlign: 'left', transition: 'all 0.2s', backdropFilter: 'blur(8px)',
                            display: 'flex', alignItems: 'center', gap: 8,
                          }}
                        >
                          <span style={{ opacity: 0.4, fontSize: 12, flexShrink: 0 }}>↩</span>
                          <span style={{ flex: 1 }}>{item.label}</span>
                          {isSelected && <svg viewBox="0 0 12 12" width={10} height={10} fill="none" stroke="var(--rose)" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
                        </button>
                        {isZeigarnik && (
                          <div style={{ padding: '8px 6px 0' }}>
                            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 12, color: 'var(--soft)', margin: '0 0 7px', lineHeight: 1.5, opacity: 0.7 }}>
                              this has come up a few days running. still the right priority, or time to let it go?
                            </p>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                onClick={() => setSelectedCarryoverIds(prev => { const n = new Set(prev); n.add(item.id); return n })}
                                style={{ flex: 1, padding: '7px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer' }}>
                                keep it
                              </button>
                              <button
                                onClick={() => {
                                  const lbl = item.label.toLowerCase()
                                  const updated = [...releasedCarryover, lbl]
                                  setReleasedCarryover(updated)
                                  setSelectedCarryoverIds(prev => { const n = new Set(prev); n.delete(item.id); return n })
                                  setCarryoverItems(prev => prev.filter(i => i.id !== item.id))
                                  if (sbRef.current && userIdRef.current) {
                                    sbRef.current.from('user_settings').upsert({ user_id: userIdRef.current, released_carryover: updated }, { onConflict: 'user_id' })
                                  }
                                }}
                                style={{ flex: 1, padding: '7px', borderRadius: 10, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer' }}>
                                let it go
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            ),
            skippable: true,
          } as FlowStep] : []),
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 26, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>if you only did one thing today</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>what would make it a good day?</p>
                <input
                  autoFocus value={brewMainTask} autoCapitalize="sentences"
                  inputMode="text" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
                  onChange={e => setBrewMainTask(e.target.value)}
                  placeholder="the one thing that would make today feel worth it..."
                  style={brewInputSt}
                />
              </>
            ),
            skippable: true,
          },
          {
            content: (
              <>
                <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>ready to plan?</h2>
                <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>here&apos;s a quick read on your day</p>
                {brewReview && (
                  <div style={{ background: 'rgba(var(--pc),0.08)', borderRadius: 14, padding: '14px 16px', marginBottom: 16, border: '1px solid rgba(var(--pc),0.15)' }}>
                    <p style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.65, margin: 0 }}>{brewReview}</p>
                  </div>
                )}
                <textarea
                  value={brewAdjust} autoCapitalize="sentences" rows={3}
                  onChange={e => setBrewAdjust(e.target.value)}
                  placeholder="anything to adjust or add before we build? (optional)"
                  style={{ ...brewInputSt, resize: 'none', lineHeight: 1.6 } as React.CSSProperties}
                />
              </>
            ),
            nextLabel: isHardDay ? 'build a gentle day' : 'plan my day',
          },
        ]
        return (
          <FullScreenFlow
            steps={planSteps}
            onClose={() => setPlanMyDayOpen(false)}
            onComplete={() => { generateSchedule() }}
            completionLine="building your day ✦"
            hasPartialData={!!(brewEnergy || brewTasks.some(t => t.task.trim()) || brewMainTask)}
            onStepChange={handlePlanStepChange}
          />
        )
      })()}

      {/* ── Card ··· menu sheet ── */}
      {menuCard && (
        <ModalOverlay onClose={() => setMenuCard(null)}>
          <div style={{ background: 'var(--surface)', borderRadius: '20px', padding: '20px 20px 24px', width: '100%', maxWidth: 430, animation: 'fadeIn 0.2s ease both' }}>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: '0 0 18px', textAlign: 'center', lineHeight: 1.4, opacity: 0.85 }}>
              {menuCard.card.label}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <button
                onClick={() => { setModal({ type: 'edit-card', card: menuCard.card }); setMenuCard(null) }}
                style={{ padding: '12px', borderRadius: 14, border: '1px solid var(--line)', background: 'transparent', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer' }}
              >
                edit
              </button>
              <button
                onClick={() => { deleteCard(menuCard.sectionId, menuCard.card.id); setMenuCard(null) }}
                style={{ padding: '12px', borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer' }}
              >
                delete
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Midday check-in full-screen overlay ── */}
      {middayOpen && !!userIdRef.current && (
        <MiddayCheckin
          userId={userIdRef.current}
          intention={intention}
          priorities={priorities}
          onClose={() => setMiddayOpen(false)}
        />
      )}

      {/* ── Habit create/edit modal ── */}
      {habitModal && (
        <HabitModal
          habit={habitModal.type === 'edit' ? habitModal.habit : undefined}
          onClose={() => setHabitModal(null)}
          onSave={handleSaveHabit}
          onDelete={handleDeleteHabit}
        />
      )}

      <AILoadingScreen
        messages={brewReviewLoading
          ? ['just a moment…', 'thinking…', 'with you in a second…']
          : ['building your day…', 'finding your rhythm…', 'making space for what matters…', 'putting it all together…']}
        visible={generating || generateError || brewReviewLoading}
        error={generateError}
        onRetry={() => { setGenerateError(false); generateSchedule() }}
        onBack={() => setGenerateError(false)}
      />

      <Toast message={toast} />
    </>
  )
}
