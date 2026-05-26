'use client'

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

interface QuickTask { id: string; text: string; done: boolean }

type ModalState =
  | { type: 'add-card'; prefillTime?: string }
  | { type: 'edit-card'; card: Card }
  | null

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

const TODAY = localDateStr()
const YESTERDAY = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return localDateStr(d) })()

const DAILY_TITLES = [
  'a fresh start',
  'today is yours',
  'you\'ve got this',
  'show up for yourself',
  'this is your moment',
  'rest and rise',
  'let yourself bloom',
  'you are becoming',
  'be kind to yourself',
  'step into your day',
  'you deserve good things',
  'you\'re doing beautifully',
  'be here now',
  'you are enough',
  'make it count',
]
const DAILY_TITLE = DAILY_TITLES[Math.floor((Date.now() / 86400000)) % DAILY_TITLES.length]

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

    // Template cards that exist in the saved section — preserve their done-state
    const matchedCards = s.cards
      .filter(c => !!savedById[c.id])
      .map(c => ({ ...c, done: savedById[c.id].done ?? false }))

    // If the saved section has routine cards but none match the current template,
    // the routine was updated in settings — use the fresh template (all undone)
    const savedRoutineCount = savedSection.cards.filter(c => c.routine).length
    if (savedRoutineCount > 0 && matchedCards.length === 0 && s.cards.length > 0) {
      return { ...s, cards: [...s.cards.map(c => ({ ...c, done: false })), ...extraCards] }
    }

    return { ...s, cards: [...matchedCards, ...extraCards] }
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

function PriorityCheckbox({ done, onToggle }: { done: boolean; onToggle: () => void }) {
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

function ScheduleCard({ card, sectionId = 'main', editing, onToggle, onEdit, onDelete, onDuplicate = () => {}, onNudgeTime = () => {}, onSetDuration = () => {}, showDurationPicker = false, onToggleDurationPicker = () => {}, isNextUp = false, isConflict = false, isRenamingLabel = false, renameDraft = '', onRenameDraftChange = () => {}, onSaveRename = () => {}, dragHandleProps, isExpanded = false, onToggleExpand = () => {} }: {
  card: Card; sectionId?: string; editing: boolean
  onToggle: () => void; onEdit: () => void; onDelete: () => void
  onDuplicate?: () => void
  onNudgeTime?: (delta: number) => void
  onSetDuration?: (mins: number) => void
  showDurationPicker?: boolean
  onToggleDurationPicker?: () => void
  isNextUp?: boolean
  isConflict?: boolean
  isRenamingLabel?: boolean
  renameDraft?: string
  onRenameDraftChange?: (v: string) => void
  onSaveRename?: () => void
  dragHandleProps?: Record<string, unknown>
  isExpanded?: boolean
  onToggleExpand?: () => void
}) {
  const DUR_PRESETS = [
    { label: '15m', mins: 15 }, { label: '30m', mins: 30 }, { label: '45m', mins: 45 },
    { label: '1h', mins: 60 }, { label: '1.5h', mins: 90 }, { label: '2h', mins: 120 }, { label: '3h', mins: 180 },
  ]
  const { sparkleKey, trigger } = useSparkle()
  const prevDone = useRef(card.done)
  const [popping, setPopping] = useState(false)

  useEffect(() => {
    if (!prevDone.current && card.done) {
      setPopping(true); trigger()
      const t = setTimeout(() => setPopping(false), 400)
      return () => clearTimeout(t)
    }
    prevDone.current = card.done
  }, [card.done]) // eslint-disable-line react-hooks/exhaustive-deps

  const borderColor = card.highlight
    ? 'var(--rose)'
    : isNextUp && !card.done ? 'var(--rose)'
    : sectionId === 'morning' ? 'rgba(var(--rc),0.4)'
    : sectionId === 'evening' ? 'var(--mauve)'
    : 'var(--sage-d)'

  return (
    <div style={{ marginBottom: 6 }}>
      <div
        onClick={!editing ? onToggle : undefined}
        className={popping ? 'check-pop' : ''}
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: card.highlight
            ? 'linear-gradient(135deg,rgba(var(--pc),0.15),rgba(var(--rc),0.06))'
            : isNextUp && !card.done ? 'rgba(var(--rc),0.04)' : 'var(--glass)',
          backdropFilter: 'blur(12px)',
          borderLeft: `2px solid ${borderColor}`,
          borderRadius: 14, padding: '12px 14px 12px 16px',
          opacity: card.done && !isNextUp ? 0.38 : 1, transition: 'opacity 0.3s',
          cursor: !editing ? 'pointer' : 'default',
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
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, flexShrink: 0, minWidth: 40 }}>
          {editing && !card.routine && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 2 }}>
              <button onClick={() => onNudgeTime(15)} style={{ width: 22, height: 13, borderRadius: 4, border: '1px solid rgba(var(--rc),0.2)', background: 'none', fontSize: 7, fontWeight: 700, color: 'var(--soft)', cursor: 'pointer', lineHeight: 1 }}>+15</button>
              <button onClick={() => onNudgeTime(-15)} style={{ width: 22, height: 13, borderRadius: 4, border: '1px solid rgba(var(--rc),0.2)', background: 'none', fontSize: 7, fontWeight: 700, color: 'var(--soft)', cursor: 'pointer', lineHeight: 1 }}>−15</button>
            </div>
          )}
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 13, fontWeight: 300, fontStyle: 'italic', color: 'var(--soft)', textAlign: 'right' }}>{formatTimeDisplay(card.time)}</div>
          {isNextUp && !card.done && !editing && card.dur > 0 && (
            <div style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.3px', padding: '1px 5px', borderRadius: 5, background: 'rgba(var(--rc),0.1)', color: 'var(--rose)', whiteSpace: 'nowrap' }}>{formatDur(card.dur)}</div>
          )}
          {editing && !card.routine && (
            <button onClick={e => { e.stopPropagation(); onToggleDurationPicker() }} style={{ fontSize: 8, color: 'var(--soft)', background: showDurationPicker ? 'rgba(var(--rc),0.12)' : 'rgba(var(--rc),0.06)', borderRadius: 4, padding: '1px 4px', border: 'none', cursor: 'pointer', display: 'block' }}>
              {card.dur > 0 ? formatDur(card.dur) : 'dur'}
            </button>
          )}
        </div>

        {/* Label area */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {editing && !card.routine && isRenamingLabel ? (
            <input
              autoFocus value={renameDraft}
              onChange={e => onRenameDraftChange(e.target.value)}
              onBlur={onSaveRename}
              onKeyDown={e => { if (e.key === 'Enter') onSaveRename(); if (e.key === 'Escape') onSaveRename() }}
              autoCapitalize="none"
              onClick={e => e.stopPropagation()}
              style={{ width: '100%', background: 'rgba(var(--rc),0.06)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '3px 8px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans,sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
            />
          ) : editing && !card.routine ? (
            <button
              onClick={e => { e.stopPropagation(); onRenameDraftChange(card.label) }}
              style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'text' }}
            >
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{card.label}</div>
            </button>
          ) : (
            <div>
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3, textDecoration: card.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {card.label}
              </div>
              {card.routine && card.affirmation && isExpanded && (
                <div style={{ fontSize: 11, fontStyle: 'italic', color: 'var(--mauve)', opacity: 0.65, marginTop: 3, lineHeight: 1.4 }}>{card.affirmation}</div>
              )}
            </div>
          )}
        </div>

        {/* Right side controls */}
        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
          {isConflict && !card.done && (
            <div title="time overlap" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--rose)', flexShrink: 0 }} />
          )}
          {(card.note || card.tip) && !editing && (
            <button onClick={onToggleExpand} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: isExpanded ? 'rgba(var(--rc),0.1)' : 'transparent', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.5, transition: 'all 0.15s', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><polyline points="6 9 12 15 18 9"/></svg>
            </button>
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
          {/* Visual done indicator */}
          <div style={{ width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${card.done ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)'}`, background: card.done ? 'var(--sage)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s', flexShrink: 0 }}>
            {card.done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
          </div>
        </div>
      </div>

      {/* Expanded note / tip */}
      {isExpanded && (card.note || card.tip) && (
        <div style={{ padding: '4px 14px 6px 20px', animation: 'fadeIn 0.2s ease both' }}>
          {card.note && <div style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.5, fontStyle: 'italic', opacity: 0.8 }}>{card.note}</div>}
          {card.tip  && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 2, lineHeight: 1.4, fontStyle: 'italic', opacity: 0.8 }}>{card.tip}</div>}
        </div>
      )}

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
  const [showMore,  setShowMore]  = useState(false)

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
    if (!time)         e.time  = 'time is required'
    if (dur < 0)       e.dur   = 'duration must be 0 or more'
    return e
  }

  function handleSave() {
    const e = validate()
    if (Object.keys(e).length) { setErrors(e); return }
    onSaveCard({ id: existing?.id, time: fromPickerTime(time), dur, label, note, tip, iconIdx, highlight })
  }

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose() }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'var(--surface)', borderRadius: '24px 24px 0 0', padding: `24px 22px calc(env(safe-area-inset-bottom, 0px) + 28px)`, width: '100%', maxWidth: 430, maxHeight: '90dvh', overflowY: 'auto', WebkitOverflowScrolling: 'touch', animation: 'slideUp 0.25s ease both' }}>
        <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 18, fontStyle: 'italic' }}>
          {existing ? 'edit task' : 'add task'}
        </h3>

        {/* ── Core fields: time + label ── */}
        <ModalRow label="time *">
          <input type="time" value={time} onChange={e => { setTime(e.target.value); setErrors(p => ({ ...p, time: undefined })) }} autoCapitalize="none" enterKeyHint="next" style={{ ...mf, borderColor: errors.time ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }} />
          <FieldError msg={errors.time} />
          {/* Quick time presets — shown when time is empty or for new cards */}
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

        {/* ── More options toggle ── */}
        <button onClick={() => setShowMore(m => !m)} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--soft)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0 10px', opacity: 0.7, fontFamily: 'DM Sans,sans-serif' }}>
          <IconBubble iconIdx={iconIdx} size={18} />
          <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: showMore ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><polyline points="6 9 12 15 18 9"/></svg>
          {showMore ? 'less' : 'more options'}
        </button>

        {/* ── Optional fields ── */}
        {showMore && (
          <>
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
          </>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
          <button onClick={handleSave} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>save</button>
        </div>
      </div>
    </div>
  )
}

// ── Morning setup flow (5 steps: wake → sleep → intention → priorities → affirmation) ──

type MorningSleep = 'great' | 'good' | 'okay' | 'poor'
const SLEEP_OPTS: { id: MorningSleep; label: string; dots: number }[] = [
  { id: 'great', label: 'great sleep',  dots: 4 },
  { id: 'good',  label: 'good sleep',   dots: 3 },
  { id: 'okay',  label: 'okay sleep',   dots: 2 },
  { id: 'poor',  label: 'rough night',  dots: 1 },
]

function MorningFlow({ initialWake, yesterdayIntention, onDone }: {
  initialWake: string
  yesterdayIntention?: string | null
  onDone: (data: { wakeTime: string; intention: string; priorities: string[]; sleep: MorningSleep; affirmation: string }) => void
}) {
  const [step,        setStep]        = useState<1 | 2 | 3>(1)
  const [wake,        setWake]        = useState(initialWake)
  const [sleep,       setSleep]       = useState<MorningSleep>('good')
  const [intent,      setIntent]      = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [p3, setP3] = useState('')
  const [affirmation, setAffirmation] = useState('')
  const [affirmIdx,   setAffirmIdx]   = useState(0)

  const { affirmations, today: todayAffirm } = useAffirmations()

  useEffect(() => {
    if (affirmations.length > 0 && todayAffirm) {
      const i = affirmations.indexOf(todayAffirm)
      setAffirmIdx(i >= 0 ? i : 0)
    }
  }, [affirmations.length, todayAffirm]) // eslint-disable-line react-hooks/exhaustive-deps

  function finish(overrideAffirm?: string) {
    const chosen = overrideAffirm ?? affirmation
    onDone({ wakeTime: wake || '07:30', intention: intent, priorities: [p1, p2, p3], sleep, affirmation: chosen })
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

  const TOTAL_STEPS = 3

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 32px', animation: 'fadeIn 0.45s ease both' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 56 }}>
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
            <button onClick={() => finish()} style={skipBtn}>skip morning check-in</button>
          </>
        )}

        {step === 2 && (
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
              placeholder="Today I choose to be someone who..." rows={3} autoFocus
              autoCapitalize="none" enterKeyHint="next"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setStep(3) } }}
              style={{ ...inputSt, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 }}
            />
            <button onClick={() => setStep(3)} style={primaryBtn}>
              {intent.trim() ? 'set identity' : 'skip'}
            </button>
          </>
        )}

        {step === 3 && (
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
                  autoCapitalize="none"
                  enterKeyHint={i < 2 ? 'next' : 'done'}
                  onKeyDown={e => { if (e.key === 'Enter') finish(affirmations[affirmIdx]) }}
                  style={{ ...inputSt, flex: 1 }} />
              </div>
            ))}
            <div style={{ marginTop: 12 }} />
            <button onClick={() => finish(affirmations.length > 0 ? affirmations[affirmIdx] : undefined)} style={primaryBtn}>begin my day</button>
            <button onClick={() => finish()} style={skipBtn}>skip</button>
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
  const { toast, showToast }          = useToast()
  const [brewEnergy,       setBrewEnergy]       = useState<'low'|'okay'|'good'|'great'|null>(null)
  const [brewFocus,        setBrewFocus]        = useState<'scattered'|'okay'|'locked'|null>(null)
  const [brewTasksText,    setBrewTasksText]    = useState('')
  const [brewCommitments,  setBrewCommitments]  = useState('')
  const [brewCarryover,    setBrewCarryover]    = useState('')
  const [brewMainTask,     setBrewMainTask]     = useState('')
  const [brewFormOpacity,  setBrewFormOpacity]  = useState(1)
  const [generating, setGenerating]   = useState(false)
  const [reviewing, setReviewing]     = useState(false)
  const [planReview, setPlanReview]   = useState<{ warning: string; canMoveToTomorrow: boolean } | null>(null)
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

  // Afternoon rescope check-in
  const [rescopeDismissed, setRescopeDismissed] = useState(false)
  const [rescopeOpen,      setRescopeOpen]      = useState(false)
  const [rescopeStep,      setRescopeStep]      = useState(0)
  const [rescopeEnergy,    setRescopeEnergy]    = useState<'drained'|'low'|'okay'|'good'|null>(null)
  const [rescopeNote,      setRescopeNote]      = useState('')
  const [rescopeMessages,  setRescopeMessages]  = useState<{role:'user'|'assistant';content:string}[]>([])
  const [rescopeFollowup,  setRescopeFollowup]  = useState('')
  const [rescoping,        setRescoping]        = useState(false)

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
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Schedule card note expansion + Plan My Day step flow
  const [expandedCardId,   setExpandedCardId]   = useState<string | null>(null)
  const [planStep,         setPlanStep]         = useState(1)
  const [skippedHabitIds,  setSkippedHabitIds]  = useState<Set<string>>(new Set())

  // Habits
  const [habits,      setHabits]      = useState<{ id: string; name: string; icon_idx: number; frequency: string; target: number; sort_order: number; days_of_week?: number[] | null; why?: string | null }[]>([])
  const [habitComps,  setHabitComps]  = useState<{ habit_id: string; date: string; count: number }[]>([])
  // habitsOpen removed — habits section is always expanded
  const [whyOpenId,   setWhyOpenId]   = useState<string | null>(null)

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
    setLoaded(true)
    if (localStorage.getItem(`haven-rescope-${TODAY}`)) setRescopeDismissed(true)
    if (localStorage.getItem(`haven-hard-day-${TODAY}`)) { setIsHardDay(true); setHardDayDismissed(false) }

    // ── Async Supabase sync
    async function syncSupabase() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return
      sbRef.current = sb; userIdRef.current = user.id
      const name = user.user_metadata?.full_name ?? user.user_metadata?.name ?? ''
      if (name) setUserName(name)

      // Load user settings: routines + eveningCutoff + onboarding gate
      const { data: settings } = await sb.from('user_settings')
        .select('morning_routine, evening_routine, evening_cutoff, onboarded, weekly_intentions')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!settings?.onboarded) {
        router.replace('/onboarding')
        return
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
      const [{ data }, { data: erYest }, { data: habitsData }, { data: compsData }, { data: erToday }, { data: intentsData }, { data: yesterdaySchedule }, { data: lastScheduleData }] = await Promise.all([
        sb.from('schedules').select('sections, energy, energy_evening, intention, tasks, priorities, wake_time, affirmation').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('intention_tomorrow').eq('user_id', user.id).eq('date', YESTERDAY).maybeSingle(),
        sb.from('habits').select('*').eq('user_id', user.id).order('sort_order'),
        sb.from('habit_completions').select('*').eq('user_id', user.id).gte('date', thirtyAgo),
        sb.from('evening_reflections').select('*').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('grow_items').select('id, label, stage').eq('user_id', user.id).eq('type', 'intent'),
        sb.from('schedules').select('priorities').eq('user_id', user.id).eq('date', YESTERDAY).maybeSingle(),
        sb.from('schedules').select('date').eq('user_id', user.id).lt('date', TODAY).order('date', { ascending: false }).limit(1).maybeSingle(),
      ])
      // Gap detection: haven't opened in 2+ days
      if (!localStorage.getItem(`haven-hard-day-dismissed-${TODAY}`) && lastScheduleData?.date) {
        const lastMs = new Date(lastScheduleData.date as string).getTime()
        const dayGap = Math.floor((new Date(TODAY).getTime() - lastMs) / 86_400_000)
        if (dayGap >= 2) { setIsHardDay(true); localStorage.setItem(`haven-hard-day-${TODAY}`, '1') }
      }

      if (erYest?.intention_tomorrow) setYesterdayIntention(erYest.intention_tomorrow as string)
      if (habitsData) setHabits(habitsData as typeof habits)
      if (compsData)  setHabitComps(compsData as typeof habitComps)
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

      // Wake time / morning flow — determined after Supabase responds
      if (data?.wake_time) {
        setWakeTime(data.wake_time)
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
      if (data.energy === 'low' && !localStorage.getItem(`haven-hard-day-dismissed-${TODAY}`)) {
        setIsHardDay(true)
        localStorage.setItem(`haven-hard-day-${TODAY}`, '1')
      }

      // Pre-populate carryover from yesterday's incomplete priorities
      if (yesterdaySchedule?.priorities) {
        const undone = (yesterdaySchedule.priorities as { text: string; done: boolean }[])
          .filter(p => !p.done && p.text.trim())
          .map(p => p.text.trim())
        if (undone.length) setBrewCarryover(undone.join(', '))
      }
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
      sb.from('schedules').upsert({
        user_id: uid, date: TODAY, sections, energy, intention,
        tasks: quickTasks, priorities, affirmation,
      }, { onConflict: 'user_id,date' }).then(() => {
        window.dispatchEvent(new CustomEvent('haven-ctx-refresh'))
      })
    }, 1000)
    return () => clearTimeout(timer)
  }, [sections, energy, intention, quickTasks, priorities, affirmation, loaded])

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
  }

  function dismissHardDay() {
    setHardDayDismissed(true)
    localStorage.setItem(`haven-hard-day-dismissed-${TODAY}`, '1')
  }

  function handleMorningFlowDone(data: { wakeTime: string; intention: string; priorities: string[]; sleep: MorningSleep; affirmation: string }) {
    const time = fromPickerTime(data.wakeTime) || '7:30'
    setWakeTime(time)
    setShowMorningFlow(false)
    if (data.sleep === 'poor' && !localStorage.getItem(`haven-hard-day-dismissed-${TODAY}`)) activateHardDay()
    if (data.intention.trim()) {
      const iv = data.intention.trim()
      setIntention(iv); setDraft(iv); setIntentionSet(true)
    }
    if (data.affirmation.trim()) setAffirmation(data.affirmation.trim())
    const newPriorities = data.priorities.some(p => p.trim())
      ? data.priorities.map(p => ({ text: p.trim().toLowerCase(), done: false }))
      : null
    if (newPriorities) setPriorities(newPriorities)

    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('schedules').upsert({
        user_id: userIdRef.current, date: TODAY, wake_time: time,
        morning_sleep: data.sleep,
        ...(data.intention.trim() ? { intention: data.intention.trim() } : {}),
        ...(newPriorities ? { priorities: newPriorities } : {}),
        ...(data.affirmation.trim() ? { affirmation: data.affirmation.trim() } : {}),
      }, { onConflict: 'user_id,date' }).then(() => {})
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

  const morningCards   = sections.find(s => s.id === 'morning')?.cards ?? []
  const morningEndMins = getMorningEndMins(wakeTime, morningCards)
  const morningEndStr  = formatTimeDisplay(minutesToTime(morningEndMins))

  // Night mode: before 6 am or at/after the user's evening cutoff (default 9pm)
  const isNight   = currentMins < 6 * 60 || currentMins >= eveningCutoff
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

  // Pre-populate step 4 fixed commitments with yesterday's carryover
  useEffect(() => {
    if (planStep === 4 && !brewCommitments.trim() && brewCarryover.trim()) {
      setBrewCommitments(brewCarryover)
    }
  }, [planStep]) // eslint-disable-line react-hooks/exhaustive-deps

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

    setSections(prev => prev.map(s =>
      s.id !== sectionId ? s : { ...s, cards: s.cards.map(c => c.id !== cardId ? c : { ...c, done: !c.done }) }
    ))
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
    setSections(prev => {
      const main = prev.find(s => s.id === 'main')
      if (!main) return prev
      const oldIdx = main.cards.findIndex(c => c.id === active.id)
      const newIdx = main.cards.findIndex(c => c.id === over.id)
      if (oldIdx === -1 || newIdx === -1) return prev
      const reordered = arrayMove(main.cards, oldIdx, newIdx)
      const snapped = reordered.map((c, i) =>
        i === newIdx ? { ...c, time: snapToPosition(reordered, newIdx) } : c
      )
      return prev.map(s => s.id === 'main' ? { ...s, cards: snapped } : s)
    })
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

  async function doGenerate() {
    const undoneTasks      = quickTasks.filter(t => !t.done).map(t => t.text)
    const activePriorities = priorities.filter(p => p.text.trim()).map(p => p.text)
    if (generating) return
    setPlanReview(null)
    setGenerating(true)
    const apiEnergy = brewEnergy ? BREW_ENERGY_MAP[brewEnergy] : energy ?? 'medium'
    const brewDesc  = [
      brewTasksText.trim()   ? `Tasks to accomplish today:\n${brewTasksText.trim()}` : '',
      brewFocus              ? `Focus level: ${brewFocus === 'locked' ? 'locked in' : brewFocus}` : '',
      brewCommitments.trim() ? `Fixed commitments: ${brewCommitments.trim()}` : '',
      brewCarryover.trim()   ? `Carry over from yesterday: ${brewCarryover.trim()}` : '',
      brewMainTask.trim()    ? `Most important today: ${brewMainTask.trim()}` : '',
    ].filter(Boolean).join('\n')
    try {
      const res = await fetch('/api/generate-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: brewDesc, energy: apiEnergy, startAfter: minutesToTime(morningEndMins), tasks: undoneTasks, priorities: activePriorities, tenure, daysSinceJoined, hard_day: isHardDay }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      const rawCards: (Card & { dur: string | number })[] = data.cards
        ?? (data.sections ?? []).flatMap((s: { cards: Card[] }) => s.cards)
      if (rawCards.length) {
        const mainCards: Card[] = rawCards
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
            return t === null || t >= morningEndMins
          })
          .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))

        setSections(prev => prev.map(s => s.id === 'main' ? { ...s, cards: mainCards } : s))
        showToast('schedule generated')
        // Fade form out, reset all fields, fade back in
        setBrewFormOpacity(0)
        setTimeout(() => {
          setBrewEnergy(null)
          setBrewFocus(null)
          setBrewTasksText('')
          setBrewCommitments('')
          setBrewCarryover('')
          setBrewMainTask('')
          setQuickTasks([])
          setPlanStep(1)
          setBrewFormOpacity(1)
        }, 300)
      }
    } catch { showToast('could not generate — check your API key') }
    setGenerating(false)
  }

  async function movePlanToTomorrow() {
    const brewDesc = [
      brewTasksText.trim()   ? `Tasks: ${brewTasksText.trim()}` : '',
      brewCommitments.trim() ? `Fixed commitments: ${brewCommitments.trim()}` : '',
      brewCarryover.trim()   ? `Carry over: ${brewCarryover.trim()}` : '',
      brewMainTask.trim()    ? `Most important: ${brewMainTask.trim()}` : '',
    ].filter(Boolean).join('\n')
    if (sbRef.current && userIdRef.current && brewDesc.trim()) {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      const tomorrowDate = tomorrow.toISOString().slice(0, 10)
      const { data } = await sbRef.current
        .from('schedules').select('tasks')
        .eq('user_id', userIdRef.current).eq('date', tomorrowDate).maybeSingle()
      const existing: QuickTask[] = Array.isArray(data?.tasks) ? data.tasks : []
      await sbRef.current.from('schedules').upsert(
        { user_id: userIdRef.current, date: tomorrowDate,
          tasks: [...existing, { id: uid(), text: brewDesc, done: false }] },
        { onConflict: 'user_id,date' }
      )
    }
    setPlanReview(null)
    showToast('moved to tomorrow')
  }

  async function generateSchedule() {
    if (generating || reviewing) return
    const undoneTasks = quickTasks.filter(t => !t.done).map(t => t.text)
    const brewDesc = [
      brewTasksText.trim()   ? `Tasks to accomplish today:\n${brewTasksText.trim()}` : '',
      brewFocus              ? `Focus level: ${brewFocus === 'locked' ? 'locked in' : brewFocus}` : '',
      brewCommitments.trim() ? `Fixed commitments: ${brewCommitments.trim()}` : '',
      brewCarryover.trim()   ? `Carry over from yesterday: ${brewCarryover.trim()}` : '',
      brewMainTask.trim()    ? `Most important today: ${brewMainTask.trim()}` : '',
    ].filter(Boolean).join('\n')
    if (!undoneTasks.length && !brewDesc.trim()) { await doGenerate(); return }
    setReviewing(true)
    try {
      const availableHours = (eveningCutoff - morningEndMins) / 60
      const res  = await fetch('/api/review-plan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tasks: undoneTasks,
          energy: brewEnergy ? BREW_ENERGY_MAP[brewEnergy] : energy ?? 'medium',
          availableHours,
          genDesc: brewDesc,
          currentHour: new Date().getHours(),
          tenure,
          daysSinceJoined,
        }),
      })
      const data = await res.json()
      if (data.warning) {
        setPlanReview({ warning: data.warning, canMoveToTomorrow: data.canMoveToTomorrow ?? false })
        setReviewing(false)
        return
      }
    } catch { /* fall through */ }
    setReviewing(false)
    await doGenerate()
  }

  function openRescope() {
    setRescopeStep(0); setRescopeEnergy(null); setRescopeNote('')
    setRescopeMessages([]); setRescopeFollowup('')
    setRescopeOpen(true)
  }

  function dismissRescope() {
    localStorage.setItem(`haven-rescope-${TODAY}`, '1')
    setRescopeDismissed(true)
  }

  async function submitRescope() {
    if (!rescopeEnergy || rescoping) return
    setRescoping(true)
    const allCards  = sections.flatMap(s => s.cards)
    const completed = allCards.filter(c => c.done).map(c => c.label)
    const pending   = allCards.filter(c => !c.done).map(c => c.label)
    const h = Math.floor(currentMins / 60), m = currentMins % 60
    const timeStr = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
    const userMsg = [
      `Current time: ${timeStr}`,
      `Energy: ${rescopeEnergy}`,
      `Completed today: ${completed.length ? completed.join(', ') : 'nothing yet'}`,
      `Still pending: ${pending.length ? pending.join(', ') : 'nothing planned'}`,
      rescopeNote.trim() ? `Note: ${rescopeNote.trim()}` : '',
    ].filter(Boolean).join('\n')
    try {
      const res  = await fetch('/api/rescope', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: userMsg }], tenure, daysSinceJoined }),
      })
      const data = await res.json()
      if (data.message) {
        setRescopeMessages([
          { role: 'user',      content: userMsg     },
          { role: 'assistant', content: data.message },
        ])
      }
    } catch { /* silent */ }
    setRescoping(false)
  }

  async function sendRescopeFollowup() {
    const text = rescopeFollowup.trim()
    if (!text || rescoping) return
    setRescoping(true)
    const updated = [...rescopeMessages, { role: 'user' as const, content: text }]
    setRescopeMessages(updated)
    setRescopeFollowup('')
    try {
      const res  = await fetch('/api/rescope', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: updated, tenure, daysSinceJoined }),
      })
      const data = await res.json()
      if (data.message)
        setRescopeMessages(prev => [...prev, { role: 'assistant', content: data.message }])
    } catch { /* silent */ }
    setRescoping(false)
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

  async function toggleHabit(habit: { id: string; target: number }) {
    HAPTIC.light()
    const comp = habitComps.find(c => c.habit_id === habit.id && c.date === TODAY)
    const newCount = comp ? 0 : habit.target
    setHabitComps(prev => {
      const filtered = prev.filter(c => !(c.habit_id === habit.id && c.date === TODAY))
      return newCount > 0 ? [...filtered, { habit_id: habit.id, date: TODAY, count: newCount }] : filtered
    })
    if (sbRef.current && userIdRef.current) {
      if (newCount > 0) {
        await sbRef.current.from('habit_completions').upsert({ user_id: userIdRef.current, habit_id: habit.id, date: TODAY, count: newCount }, { onConflict: 'user_id,habit_id,date' })
      } else {
        await sbRef.current.from('habit_completions').delete().eq('user_id', userIdRef.current).eq('habit_id', habit.id).eq('date', TODAY)
      }
    }
  }

  async function saveReflection() {
    const isFirstSave = !reflReflected
    setReflReflecting(false)
    setReflReflected(true)
    if (sbRef.current && userIdRef.current) {
      await sbRef.current.from('evening_reflections').upsert({
        user_id: userIdRef.current, date: TODAY,
        went_well: reflWentWell.trim(), improve: '',
        gratitudes: reflGratitudes.map(g => g.trim()).filter(Boolean),
        intention_tomorrow: reflIntentionTomorrow.trim(),
      }, { onConflict: 'user_id,date' })
      if (reflEveningEnergy) {
        await sbRef.current.from('schedules').upsert(
          { user_id: userIdRef.current, date: TODAY, energy_evening: reflEveningEnergy },
          { onConflict: 'user_id,date' }
        )
      }
      // First save only — mirror "what went well" into the shared wins table
      if (isFirstSave && reflWentWell.trim()) {
        await sbRef.current.from('wins').insert({
          user_id: userIdRef.current,
          text: reflWentWell.trim(),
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
        .modal-field { width:100%; background:var(--field); border:1px solid rgba(var(--rc),0.15); border-radius:12px; padding:10px 13px; font-size:14px; color:var(--plum); outline:none; font-family:DM Sans,sans-serif; }
        .modal-field:focus { border-color:rgba(var(--rc),0.4); }
        .modal-field::placeholder { color:rgba(var(--mc),0.32); }
      `}</style>

      {showMorningFlow && (
        <MorningFlow initialWake={morningInitialWake} yesterdayIntention={yesterdayIntention} onDone={handleMorningFlowDone} />
      )}

      <div className="min-h-screen pb-48 page-enter">
        <TopNav />
        <main className="page-main" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 80px)' }}>
          <div style={{ paddingTop: 80 }}>

            {isNight ? (
              <>
                {/* ── Night view ── */}
                <div style={{ marginBottom: 28 }}>
                  <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 44, fontWeight: 400, fontStyle: 'italic', color: 'var(--plum)', lineHeight: 1.1, margin: 0 }}>
                    goodnight{userName ? `, ${userName.split(' ')[0].toLowerCase()}.` : '.'}
                  </h1>
                </div>

                {intention && (
                  <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderLeft: '3px solid rgba(200,155,80,0.5)', borderRadius: 20, padding: '18px 20px', marginBottom: 14 }}>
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
                  {reflReflecting ? (
                    <>
                      <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 14, color: 'var(--soft)', opacity: 0.8, marginBottom: 10 }}>how did your energy feel today overall?</div>
                      <div style={{ display: 'flex', gap: 7, marginBottom: 20 }}>
                        {(['low', 'okay', 'good', 'great'] as const).map(lvl => {
                          const colors: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: 'var(--rose)' }
                          const active = reflEveningEnergy === lvl
                          return (
                            <button key={lvl} onClick={() => setReflEveningEnergy(prev => prev === lvl ? null : lvl)}
                              style={{ flex: 1, padding: '8px 4px', borderRadius: 12, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'transparent', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s' }}>
                              {lvl}
                            </button>
                          )
                        })}
                      </div>
                      <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 14, color: 'var(--soft)', opacity: 0.8, marginBottom: 8 }}>what felt good</div>
                      <textarea value={reflWentWell} onChange={e => setReflWentWell(e.target.value)} placeholder="something you're proud of…" rows={3} autoCapitalize="sentences"
                        style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(var(--rc),0.1)', borderRadius: 0, padding: '6px 0 12px', fontSize: 16, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', boxSizing: 'border-box' } as React.CSSProperties} />
                      <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 14, color: 'var(--soft)', opacity: 0.8, margin: '14px 0 8px' }}>grateful for</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
                        {[0, 1, 2].map(i => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(var(--rc),0.07)' }}>
                            <span style={{ color: 'var(--gold)', fontSize: 11, flexShrink: 0, opacity: 0.5 }}>✦</span>
                            <input value={reflGratitudes[i]} onChange={e => { const n = [...reflGratitudes]; n[i] = e.target.value; setReflGratitudes(n) }}
                              placeholder={`grateful for ${i + 1}…`} autoCapitalize="sentences"
                              style={{ flex: 1, background: 'transparent', border: 'none', padding: '9px 0', fontSize: 15, color: 'var(--plum)', outline: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }} />
                          </div>
                        ))}
                      </div>
                      <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 14, color: 'var(--soft)', opacity: 0.8, marginBottom: 8 }}>one thing for tomorrow</div>
                      <textarea value={reflIntentionTomorrow} onChange={e => setReflIntentionTomorrow(e.target.value)} placeholder="one small intention…" rows={2} autoCapitalize="sentences"
                        style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(var(--rc),0.1)', borderRadius: 0, padding: '6px 0 12px', fontSize: 16, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', boxSizing: 'border-box', marginBottom: 16 } as React.CSSProperties} />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={saveReflection} style={{ flex: 1, padding: '13px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: 'pointer' }}>save reflection</button>
                        <button onClick={() => setReflReflecting(false)} style={{ padding: '13px 16px', borderRadius: 14, border: '1px solid rgba(var(--rc),0.15)', background: 'transparent', color: 'var(--soft)', cursor: 'pointer', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>cancel</button>
                      </div>
                    </>
                  ) : reflReflected ? (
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
                      <button onClick={() => { setReflReflecting(true) }} style={{ marginTop: 14, fontSize: 10, color: 'var(--soft)', background: 'none', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 8, padding: '5px 14px', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>edit</button>
                    </>
                  ) : (
                    <>
                      <p style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.6, margin: '0 0 18px', opacity: 0.8 }}>take a moment before you rest.</p>
                      <button onClick={() => setReflReflecting(true)} style={{ width: '100%', padding: '14px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, cursor: 'pointer' }}>reflect on your day</button>
                    </>
                  )}
                </div>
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
                  {userName ? <><em style={{ color: 'var(--rose)' }}>{userName}</em>, {DAILY_TITLE} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></> : <>{DAILY_TITLE} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></>}
                </div>
              </div>
              <button onClick={openMorningCheckIn} title="morning check-in" style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', marginTop: 4, flexShrink: 0 }}>
                <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              </button>
            </div>

            {/* ── Single banner: hard day > rescope > struggling link ── */}
            {isHardDay && !hardDayDismissed ? (
              <div style={{ background: 'rgba(154,122,104,0.1)', border: '1px solid rgba(154,122,104,0.25)', borderLeft: '3px solid rgba(154,122,104,0.5)', borderRadius: 16, padding: '13px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--plum)', lineHeight: 1.5, marginBottom: 2 }}>low energy day</div>
                  <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.4 }}>small moves still move you. just one thing at a time.</div>
                </div>
                <button onClick={dismissHardDay} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 18, padding: '2px 4px', lineHeight: 1, flexShrink: 0, opacity: 0.5 }}>×</button>
              </div>
            ) : !isNight && currentMins >= 13 * 60 && currentMins < 18 * 60 && total > 0 && pct < 30 && !rescopeDismissed && rescopeMessages.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(var(--rc),0.07)', border: '1px solid rgba(var(--rc),0.12)', borderRadius: 16, padding: '12px 14px', marginBottom: 10 }}>
                <button onClick={openRescope} style={{ flex: 1, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', padding: 0 }}>
                  <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', lineHeight: 1.4 }}>
                    today not going as planned? let&apos;s figure out what&apos;s still possible →
                  </span>
                </button>
                <button onClick={dismissRescope} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 18, padding: '2px 4px', lineHeight: 1, flexShrink: 0, opacity: 0.6 }}>×</button>
              </div>
            ) : !isHardDay ? (
              <div style={{ textAlign: 'center', marginBottom: 8 }}>
                <button onClick={activateHardDay} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--soft)', opacity: 0.45, fontFamily: 'DM Sans, sans-serif', padding: '2px 0' }}>
                  i&apos;m struggling today
                </button>
              </div>
            ) : null}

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
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderLeft: '3px solid var(--blush-mid)', borderRadius: 20, padding: '18px 20px', marginBottom: 10 }}>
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

            {/* ── Habits ── */}
            {habits.length > 0 && (() => {
              const todayHabits = habits
                .filter(h => !h.days_of_week?.length || h.days_of_week.includes(todayDow))
                .filter(h => !skippedHabitIds.has(h.id))
                .slice(0, isHardDay ? 1 : undefined)
              const doneCount2 = todayHabits.filter(h => (habitComps.find(c => c.habit_id === h.id && c.date === TODAY)?.count ?? 0) >= h.target).length
              const sevenDaysAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split('T')[0] })()
              return (
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, marginBottom: 10, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px 4px' }}>
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>habits</span>
                    <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.6 }}>{doneCount2}/{todayHabits.length}</span>
                  </div>
                  <div style={{ padding: '4px 16px 16px' }}>
                    {isHardDay ? (
                      <>
                        <div style={{ fontSize: 11, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '0 4px 10px', lineHeight: 1.4 }}>pick one that feels possible today</div>
                        {todayHabits.map(h => {
                          const ic = ICONS[h.icon_idx] ?? ICONS[0]
                          const done = (habitComps.find(c => c.habit_id === h.id && c.date === TODAY)?.count ?? 0) >= h.target
                          const streak = habitComps.filter(c => c.habit_id === h.id && c.date >= sevenDaysAgo && c.count >= h.target).length
                          return (
                            <SwipeRow key={h.id} done={done} onComplete={() => toggleHabit(h)} onDelete={() => setSkippedHabitIds(prev => new Set([...prev, h.id]))} deleteLabel="skip" lSnap={-80}>
                              <div
                                onClick={() => toggleHabit(h)}
                                style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 14, padding: '12px 14px', background: done ? ic.bg : 'rgba(var(--rc),0.04)', border: `1px solid ${done ? ic.stroke + '33' : 'rgba(var(--rc),0.08)'}`, opacity: done ? 0.72 : 1, transition: 'all 0.25s', cursor: 'pointer' }}>
                                <div style={{ position: 'relative', flexShrink: 0 }}>
                                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: done ? ic.bg : 'rgba(var(--rc),0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: done ? `1.5px solid ${ic.stroke}44` : '1.5px solid transparent', transition: 'all 0.25s' }}>
                                    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={done ? ic.stroke : 'rgba(var(--rc),0.4)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
                                  </div>
                                  <div style={{ position: 'absolute', top: 0, right: 0, width: 9, height: 9, borderRadius: '50%', background: streak > 0 ? 'var(--rose)' : 'rgba(var(--rc),0.18)', border: '2px solid var(--surface)', transition: 'background 0.2s' }} />
                                </div>
                                <div style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500, color: done ? 'rgba(var(--mc),0.5)' : 'var(--plum)', fontFamily: 'DM Sans, sans-serif', textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'rgba(var(--rc),0.3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</div>
                                <div style={{ width: 20, height: 20, borderRadius: '50%', border: `1.5px solid ${done ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)'}`, background: done ? 'var(--sage)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.2s' }}>
                                  {done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
                                </div>
                              </div>
                            </SwipeRow>
                          )
                        })}
                      </>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {todayHabits.map(h => {
                          const ic = ICONS[h.icon_idx] ?? ICONS[0]
                          const done = (habitComps.find(c => c.habit_id === h.id && c.date === TODAY)?.count ?? 0) >= h.target
                          const streak = habitComps.filter(c => c.habit_id === h.id && c.date >= sevenDaysAgo && c.count >= h.target).length
                          return (
                            <SwipeRow key={h.id} done={done} onComplete={() => toggleHabit(h)} onDelete={() => setSkippedHabitIds(prev => new Set([...prev, h.id]))} deleteLabel="skip" lSnap={-80}>
                              <div
                                onClick={() => toggleHabit(h)}
                                style={{ borderRadius: 16, padding: '18px 12px 14px', textAlign: 'center', background: done ? ic.bg : 'rgba(var(--rc),0.04)', border: `1px solid ${done ? ic.stroke + '33' : 'rgba(var(--rc),0.08)'}`, opacity: done ? 0.72 : 1, transition: 'all 0.25s', cursor: 'pointer' }}>
                                <div style={{ position: 'relative', display: 'inline-block', marginBottom: 10 }}>
                                  <div style={{ width: 52, height: 52, borderRadius: '50%', background: done ? ic.bg : 'rgba(var(--rc),0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: done ? `1.5px solid ${ic.stroke}44` : '1.5px solid transparent', transition: 'all 0.25s' }}>
                                    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke={done ? ic.stroke : 'rgba(var(--rc),0.4)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
                                  </div>
                                  <div style={{ position: 'absolute', top: 1, right: 1, width: 10, height: 10, borderRadius: '50%', background: streak > 0 ? 'var(--rose)' : 'rgba(var(--rc),0.18)', border: '2px solid var(--surface)', transition: 'background 0.2s' }} />
                                </div>
                                <div style={{ fontSize: 11, color: done ? 'rgba(var(--mc),0.5)' : 'var(--plum)', fontFamily: 'DM Sans, sans-serif', textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'rgba(var(--rc),0.3)', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</div>
                              </div>
                            </SwipeRow>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}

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
              const flatCards = sections
                .flatMap(s => s.cards.map(c => ({ ...c, sectionId: s.id as SectionId })))
                .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))
              const mainCardIds = sections.find(s => s.id === 'main')?.cards.map(c => c.id) ?? []
              const undoneFlat = flatCards.filter(c => !c.done)
              const editing = !!editingId
              let nowInserted = false
              return (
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
                      {flatCards.length === 0 && <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '4px 0 8px' }}>nothing planned yet</p>}
                      {flatCards.map((card, i) => {
                        const cMins = timeToMinutes(card.time) ?? 0
                        const pMins = i > 0 ? (timeToMinutes(flatCards[i - 1].time) ?? 0) : -Infinity
                        const showNow = !nowInserted && !card.done && cMins >= currentMins && pMins < currentMins
                        if (showNow) nowInserted = true
                        const prevSection = i > 0 ? flatCards[i - 1].sectionId : null
                        const showSectionLabel = card.sectionId !== prevSection
                        const sectionLabel = card.sectionId === 'morning' ? 'morning' : card.sectionId === 'evening' ? 'evening' : 'afternoon'
                        return (
                          <Fragment key={card.id}>
                            {showSectionLabel && (
                              <div style={{ fontSize: 8, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.4, padding: i === 0 ? '2px 0 5px' : '10px 0 5px' }}>
                                {sectionLabel}
                              </div>
                            )}
                            {showNow && <NowLine currentMins={currentMins} />}
                            {card.routine ? (
                              <ScheduleCard card={card as Card} sectionId={card.sectionId} editing={editing}
                                onToggle={() => toggleCard(card.sectionId, card.id)}
                                onEdit={() => setModal({ type: 'edit-card', card: card as Card })}
                                onDelete={() => deleteCard(card.sectionId, card.id)}
                                isNextUp={nextUpCardId === card.id}
                                isExpanded={expandedCardId === card.id}
                                onToggleExpand={() => setExpandedCardId(prev => prev === card.id ? null : card.id)}
                              />
                            ) : (
                              <SortableCard card={card as Card} sectionId={card.sectionId} editing={editing}
                                onToggle={() => toggleCard(card.sectionId, card.id)}
                                onEdit={() => setModal({ type: 'edit-card', card: card as Card })}
                                onDelete={() => deleteCard(card.sectionId, card.id)}
                                onDuplicate={() => duplicateCard(card as Card)}
                                onNudgeTime={delta => nudgeCardTime(card.id, delta)}
                                onSetDuration={mins => setCardDuration(card.id, mins)}
                                showDurationPicker={durationPickerCard === card.id}
                                onToggleDurationPicker={() => setDurationPickerCard(prev => prev === card.id ? null : card.id)}
                                isNextUp={nextUpCardId === card.id}
                                isConflict={conflictCardIds.has(card.id)}
                                isRenamingLabel={renamingCardId === card.id}
                                renameDraft={renameDraft}
                                onRenameDraftChange={v => { setRenamingCardId(card.id); setRenameDraft(v) }}
                                onSaveRename={saveInlineRename}
                                isExpanded={expandedCardId === card.id}
                                onToggleExpand={() => setExpandedCardId(prev => prev === card.id ? null : card.id)}
                              />
                            )}
                            {nudge?.completedId === card.id && (
                              <div key={`nudge-${card.id}`} style={{ fontSize: 11, color: 'var(--soft)', padding: '0 2px 6px', opacity: 0, animation: 'nudgeFade 4s ease forwards', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                                <style>{`@keyframes nudgeFade{0%{opacity:0}10%{opacity:0.65}80%{opacity:0.65}100%{opacity:0}}`}</style>
                                up next → {nudge.nextLabel}
                              </div>
                            )}
                          </Fragment>
                        )
                      })}
                      {!nowInserted && undoneFlat.length > 0 && currentMins > (timeToMinutes(undoneFlat[undoneFlat.length - 1]?.time) ?? 0) && (
                        <NowLine currentMins={currentMins} />
                      )}
                    </SortableContext>
                  </DndContext>
                </div>
              )
            })()}

            {/* ── Plan My Day — 5-step guided flow ── */}
            <div style={{ marginTop: 8, marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>
                  {isHardDay ? 'gentle schedule' : 'plan my day'}
                </span>
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
              </div>

              {(generating || reviewing) ? (
                <div style={{ background: 'linear-gradient(135deg, rgba(var(--bc),0.2), rgba(var(--pc),0.12))', borderRadius: 16, padding: '28px 20px', textAlign: 'center' }}>
                  <style>{`@keyframes sparkle-pulse { 0%,100%{opacity:0.5;transform:scale(0.9) rotate(-10deg)} 50%{opacity:1;transform:scale(1.1) rotate(10deg)} }`}</style>
                  <Sparkles size={26} color="var(--rose)" style={{ display: 'block', margin: '0 auto 12px', animation: 'sparkle-pulse 1.6s ease-in-out infinite' }} />
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: 0 }}>
                    {reviewing ? 'reviewing your plan...' : 'crafting your schedule...'}
                  </p>
                </div>
              ) : (
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '20px 20px 16px', opacity: brewFormOpacity, transition: 'opacity 0.3s ease' }}>

                  {/* Step dots */}
                  <div style={{ display: 'flex', gap: 5, justifyContent: 'center', alignItems: 'center', marginBottom: 20 }}>
                    {[1,2,3,4,5].map(s => (
                      <div key={s} style={{ width: s === planStep ? 14 : 5, height: 5, borderRadius: 3, background: s === planStep ? 'var(--rose)' : s < planStep ? 'var(--sage-d)' : 'rgba(var(--rc),0.2)', transition: 'all 0.2s' }} />
                    ))}
                  </div>

                  {/* Step content */}
                  <div key={planStep} style={{ animation: 'slideIn 0.22s ease both', minHeight: 90 }}>

                    {planStep === 1 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>how&apos;s your energy today?</div>
                        <div style={{ display: 'flex', gap: 7 }}>
                          {(['low', 'okay', 'good', 'great'] as const).map(lvl => {
                            const colors: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: 'var(--rose)' }
                            const active = brewEnergy === lvl
                            return (
                              <button key={lvl} onClick={() => setBrewEnergy(lvl)}
                                style={{ flex: 1, padding: '11px 4px', borderRadius: 12, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'transparent', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s' }}>
                                {lvl}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {planStep === 2 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>how&apos;s your focus?</div>
                        <div style={{ display: 'flex', gap: 7 }}>
                          {(['scattered', 'okay', 'locked'] as const).map(lvl => {
                            const colors: Record<string, string> = { scattered: '#9A7A68', okay: '#7A9F7E', locked: 'rgba(108,78,138,0.85)' }
                            const labels: Record<string, string> = { scattered: 'scattered', okay: 'okay', locked: 'locked in' }
                            const active = brewFocus === lvl
                            return (
                              <button key={lvl} onClick={() => setBrewFocus(prev => prev === lvl ? null : lvl)}
                                style={{ flex: 1, padding: '11px 4px', borderRadius: 12, border: `1.5px solid ${active ? colors[lvl] : 'rgba(var(--rc),0.12)'}`, background: active ? `${colors[lvl]}22` : 'transparent', color: active ? colors[lvl] : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: active ? 700 : 400, cursor: 'pointer', transition: 'all 0.15s' }}>
                                {labels[lvl]}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {planStep === 3 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>what&apos;s on your plate?</div>
                        <textarea
                          value={brewTasksText}
                          onChange={e => {
                            setBrewTasksText(e.target.value)
                            const el = e.target; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px`
                          }}
                          placeholder="e.g. deep clean room, gym, call mum..."
                          autoCapitalize="sentences" autoFocus
                          style={{ width: '100%', minHeight: 100, maxHeight: 200, boxSizing: 'border-box', background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.1)', borderRadius: 12, padding: '11px 14px', fontSize: 14, lineHeight: 1.6, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', resize: 'none', overflow: 'auto' } as React.CSSProperties}
                        />
                      </div>
                    )}

                    {planStep === 4 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>anything fixed in today?</div>
                        <textarea value={brewCommitments} onChange={e => setBrewCommitments(e.target.value)}
                          placeholder="e.g. 2pm dentist, pick up Jessie at 5..." autoCapitalize="sentences" rows={2} autoFocus
                          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.1)', borderRadius: 12, padding: '10px 14px', fontSize: 14, lineHeight: 1.6, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', resize: 'none' } as React.CSSProperties} />
                      </div>
                    )}

                    {planStep === 5 && (
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>if you only did one thing today</div>
                        <input value={brewMainTask} onChange={e => setBrewMainTask(e.target.value)}
                          placeholder="what would it be?" autoCapitalize="sentences" autoFocus
                          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.1)', borderRadius: 12, padding: '11px 14px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' } as React.CSSProperties} />
                      </div>
                    )}

                  </div>

                  {/* Plan review warning */}
                  {planReview && (
                    <div style={{ background: 'rgba(var(--rc),0.08)', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 14, padding: '14px 16px', marginTop: 14 }}>
                      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', lineHeight: 1.55, margin: '0 0 12px' }}>
                        {planReview.warning}
                      </p>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => setPlanReview(null)} style={{ flex: 1, padding: '9px 8px', borderRadius: 12, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>update plan</button>
                        {planReview.canMoveToTomorrow && (
                          <button onClick={movePlanToTomorrow} style={{ flex: 1, padding: '9px 8px', borderRadius: 12, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>to tomorrow</button>
                        )}
                        <button onClick={doGenerate} style={{ flex: 1, padding: '9px 8px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>generate anyway</button>
                      </div>
                    </div>
                  )}

                  {/* Step navigation */}
                  {!planReview && (
                    planStep < 5 ? (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
                        {planStep >= 2 ? (
                          <button onClick={() => setPlanStep(s => s + 1)} style={{ background: 'none', border: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', padding: '4px 0', opacity: 0.55 }}>skip</button>
                        ) : (
                          <div />
                        )}
                        <button onClick={() => setPlanStep(s => s + 1)} disabled={planStep === 1 && !brewEnergy}
                          style={{ padding: '11px 22px', borderRadius: 14, border: 'none', background: (planStep === 1 && !brewEnergy) ? 'rgba(var(--rc),0.2)' : 'linear-gradient(135deg, var(--rose), var(--mauve))', color: (planStep === 1 && !brewEnergy) ? 'var(--soft)' : 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: (planStep === 1 && !brewEnergy) ? 'not-allowed' : 'pointer', opacity: (planStep === 1 && !brewEnergy) ? 0.55 : 1, transition: 'all 0.2s' }}>
                          next →
                        </button>
                      </div>
                    ) : (
                      <button onClick={generateSchedule} disabled={generating || reviewing}
                        style={{ width: '100%', marginTop: 18, padding: '13px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, cursor: (generating || reviewing) ? 'not-allowed' : 'pointer', opacity: (generating || reviewing) ? 0.55 : 1, transition: 'opacity 0.2s' }}>
                        {isHardDay ? 'build a gentle day' : 'plan my day'}
                      </button>
                    )
                  )}

                </div>
              )}
            </div>

              </>
            )}

          </div>
        </main>
      </div>
      <BottomNav />

      {modal && (
        <Modal modal={modal} onClose={() => setModal(null)} onSaveCard={saveCard} />
      )}

      {eveningModalOpen && (
        <div onClick={e => { if (e.target === e.currentTarget) setEveningModalOpen(false) }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ background: 'var(--surface)', borderRadius: '24px 24px 0 0', padding: `24px 22px calc(env(safe-area-inset-bottom, 0px) + 32px)`, width: '100%', maxWidth: 430, animation: 'slideUp 0.25s ease both' }}>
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
        </div>
      )}


      {rescheduleOpen && (
        <div onClick={e => { if (e.target === e.currentTarget) setRescheduleOpen(false) }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ background: 'var(--surface)', borderRadius: '24px 24px 0 0', padding: `24px 22px calc(env(safe-area-inset-bottom, 0px) + 32px)`, width: '100%', maxWidth: 430, animation: 'slideUp 0.25s ease both' }}>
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
        </div>
      )}

      {rescopeOpen && (
        <div onClick={e => { if (e.target === e.currentTarget) setRescopeOpen(false) }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ background: 'var(--surface)', borderRadius: '24px 24px 0 0', padding: `24px 22px calc(env(safe-area-inset-bottom, 0px) + 28px)`, width: '100%', maxWidth: 430, maxHeight: '90dvh', overflowY: 'auto', animation: 'slideUp 0.25s ease both' }}>
            {/* header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', fontStyle: 'italic', fontWeight: 300, margin: 0 }}>afternoon check-in</h3>
              <button onClick={() => setRescopeOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 20, lineHeight: 1, padding: '2px 4px', opacity: 0.6 }}>×</button>
            </div>

            {/* ── Setup steps ── */}
            {rescopeMessages.length === 0 && !rescoping && (
              <>
                {/* Step 0 — task overview */}
                {rescopeStep === 0 && (() => {
                  const allCards  = sections.flatMap(s => s.cards)
                  const completed = allCards.filter(c => c.done)
                  const pending   = allCards.filter(c => !c.done)
                  return (
                    <>
                      <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 14 }}>today so far</p>
                      {completed.length > 0 && (
                        <div style={{ marginBottom: 12 }}>
                          {completed.map(c => (
                            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--sage-d)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                              <span style={{ fontSize: 14, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', textDecoration: 'line-through', textDecorationColor: 'rgba(var(--rc),0.3)' }}>{c.label}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {pending.length > 0 && (
                        <div style={{ marginBottom: 20 }}>
                          {pending.map(c => (
                            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                              <div style={{ width: 14, height: 14, borderRadius: '50%', border: '1.5px solid rgba(var(--rc),0.25)', flexShrink: 0 }} />
                              <span style={{ fontSize: 14, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>{c.label}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {completed.length === 0 && pending.length === 0 && (
                        <p style={{ fontSize: 14, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', marginBottom: 20, fontStyle: 'italic' }}>no tasks scheduled yet today</p>
                      )}
                      <button onClick={() => setRescopeStep(1)} style={{ width: '100%', padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: 'pointer' }}>next →</button>
                    </>
                  )
                })()}

                {/* Step 1 — energy */}
                {rescopeStep === 1 && (
                  <>
                    <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 18 }}>how are you feeling?</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 24 }}>
                      {(['drained','low','okay','good'] as const).map(v => (
                        <button key={v} onClick={() => setRescopeEnergy(v)} style={{ padding: '9px 16px', borderRadius: 20, border: 'none', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, background: rescopeEnergy === v ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.1)', color: rescopeEnergy === v ? 'white' : 'var(--soft)', transition: 'all 0.15s' }}>
                          {v === 'good' ? 'pretty good' : v}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => setRescopeStep(0)} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>← back</button>
                      <button onClick={() => setRescopeStep(2)} disabled={!rescopeEnergy} style={{ flex: 2, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: rescopeEnergy ? 'pointer' : 'not-allowed', opacity: rescopeEnergy ? 1 : 0.45 }}>next →</button>
                    </div>
                  </>
                )}

                {/* Step 2 — note + submit */}
                {rescopeStep === 2 && (
                  <>
                    <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>anything else going on?</p>
                    <textarea
                      value={rescopeNote} onChange={e => setRescopeNote(e.target.value)}
                      placeholder="optional — meetings, energy dips, distractions..."
                      rows={3} autoCapitalize="sentences"
                      style={{ width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', fontSize: 15, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', marginBottom: 16, boxSizing: 'border-box' }}
                    />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => setRescopeStep(1)} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>← back</button>
                      <button onClick={submitRescope} style={{ flex: 2, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: 'pointer' }}>help me rescope →</button>
                    </div>
                  </>
                )}
              </>
            )}

            {/* ── Loading ── */}
            {rescoping && rescopeMessages.length === 0 && (
              <div style={{ textAlign: 'center', padding: '28px 0' }}>
                <style>{`@keyframes sparkle-pulse { 0%,100%{opacity:0.5;transform:scale(0.9) rotate(-10deg)} 50%{opacity:1;transform:scale(1.1) rotate(10deg)} }`}</style>
                <Sparkles size={24} color="var(--rose)" style={{ display: 'block', margin: '0 auto 12px', animation: 'sparkle-pulse 1.6s ease-in-out infinite' }} />
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: 0 }}>thinking...</p>
              </div>
            )}

            {/* ── Chat ── */}
            {rescopeMessages.length > 0 && (
              <>
                <div style={{ marginBottom: 20 }}>
                  {rescopeMessages.filter(m => m.role === 'assistant').map((m, i) => (
                    <p key={i} style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--plum)', lineHeight: 1.65, margin: '0 0 16px' }}>{m.content}</p>
                  ))}
                  {rescopeMessages.filter(m => m.role === 'user').slice(1).map((m, i) => (
                    <p key={`u${i}`} style={{ fontSize: 13, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', textAlign: 'right', margin: '0 0 8px', lineHeight: 1.5 }}>{m.content}</p>
                  ))}
                  {rescoping && <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', margin: '8px 0 0', opacity: 0.6 }}>...</p>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <textarea
                    value={rescopeFollowup} onChange={e => setRescopeFollowup(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendRescopeFollowup() } }}
                    placeholder="follow up..." rows={2} autoCapitalize="sentences"
                    style={{ flex: 1, background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--line)', borderRadius: 14, padding: '10px 13px', fontSize: 15, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.5, fontFamily: 'DM Sans, sans-serif' }}
                  />
                  <button onClick={sendRescopeFollowup} disabled={!rescopeFollowup.trim() || rescoping} style={{ padding: '0 16px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: rescopeFollowup.trim() && !rescoping ? 'pointer' : 'not-allowed', opacity: rescopeFollowup.trim() && !rescoping ? 1 : 0.45, flexShrink: 0 }}>send</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Toast message={toast} />
    </>
  )
}
