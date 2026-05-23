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
  readRoutines, saveRoutines, isOnboarded, markOnboarded, localDateStr, getMondayOfWeek,
} from '@/lib/schedule'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useSparkle, SparkleParticles } from '@/components/ui/Sparkle'
import { Skeleton } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'
import { HAPTIC } from '@/lib/haptic'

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

function SwipeRow({ onComplete, done, onEdit, onDelete, children }: {
  onComplete: () => void; done: boolean
  onEdit?: () => void; onDelete?: () => void
  children: React.ReactNode
}) {
  const startX     = useRef(0)
  const [swipeX, setSwipeX] = useState(0)
  const [snappedLeft, setSnappedLeft] = useState(false)
  const R_THRESHOLD = 72
  const L_SNAP      = -128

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
          <button onClick={() => { dismiss(); onDelete() }} style={{ width: 64, background: 'rgba(var(--rc),0.35)', border: 'none', cursor: 'pointer', color: 'var(--rose)', fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans,sans-serif' }}>delete</button>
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

function ScheduleCard({ card, editing, onToggle, onEdit, onDelete, onDuplicate = () => {}, onNudgeTime = () => {}, onSetDuration = () => {}, showDurationPicker = false, onToggleDurationPicker = () => {}, isNextUp = false, isConflict = false, isRenamingLabel = false, renameDraft = '', onRenameDraftChange = () => {}, onSaveRename = () => {}, dragHandleProps }: {
  card: Card; editing: boolean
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
}) {
  const DUR_PRESETS = [
    { label: '15m', mins: 15 }, { label: '30m', mins: 30 }, { label: '45m', mins: 45 },
    { label: '1h', mins: 60 }, { label: '1.5h', mins: 90 }, { label: '2h', mins: 120 }, { label: '3h', mins: 180 },
  ]
  const iconDef = ICONS[card.iconIdx] ?? ICONS[0]
  const accentColor = iconDef.stroke
  const leftBorder = card.highlight
    ? '3px solid rgba(var(--rc),0.6)'
    : isNextUp && !card.done
      ? `3px solid ${accentColor}90`
      : `3px solid ${accentColor}40`
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        background: card.highlight
          ? 'linear-gradient(135deg,rgba(var(--pc),0.2),rgba(var(--rc),0.08))'
          : 'var(--glass)',
        backdropFilter: 'blur(12px)',
        border: isNextUp && !card.done
          ? '1.5px solid rgba(var(--rc),0.45)'
          : card.highlight ? '1.5px solid rgba(var(--pc),0.35)' : 'none',
        borderLeft: leftBorder,
        borderRadius: 14, padding: '11px 14px',
        opacity: card.done && !isNextUp ? 0.45 : 1, transition: 'opacity 0.2s',
        boxShadow: isNextUp && !card.done ? '0 0 0 3px rgba(var(--rc),0.10)' : 'none',
      }}>
        {dragHandleProps && (
          <div {...(dragHandleProps as React.HTMLAttributes<HTMLDivElement>)}
            style={{ cursor: 'grab', padding: '2px 4px', color: 'rgba(var(--rc),0.25)', display: 'flex', alignItems: 'center', flexShrink: 0, touchAction: 'none' }}>
            <svg viewBox="0 0 8 14" width={8} height={14} fill="currentColor">
              <circle cx="2" cy="2" r="1.3"/><circle cx="6" cy="2" r="1.3"/>
              <circle cx="2" cy="7" r="1.3"/><circle cx="6" cy="7" r="1.3"/>
              <circle cx="2" cy="12" r="1.3"/><circle cx="6" cy="12" r="1.3"/>
            </svg>
          </div>
        )}

        {/* Time column — with nudge buttons in edit mode */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {editing && !card.routine && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <button onClick={() => onNudgeTime(15)} style={{ width: 22, height: 13, borderRadius: 4, border: '1px solid rgba(var(--rc),0.2)', background: 'none', fontSize: 7, fontWeight: 700, color: 'var(--soft)', cursor: 'pointer', lineHeight: 1 }}>+15</button>
              <button onClick={() => onNudgeTime(-15)} style={{ width: 22, height: 13, borderRadius: 4, border: '1px solid rgba(var(--rc),0.2)', background: 'none', fontSize: 7, fontWeight: 700, color: 'var(--soft)', cursor: 'pointer', lineHeight: 1 }}>−15</button>
            </div>
          )}
          <div style={{ minWidth: 40, textAlign: 'right' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>{formatTimeDisplay(card.time)}</div>
            {editing && !card.routine ? (
              <button onClick={onToggleDurationPicker} style={{ fontSize: 9, color: 'var(--soft)', background: showDurationPicker ? 'rgba(var(--rc),0.12)' : 'rgba(var(--rc),0.06)', borderRadius: 4, padding: '1px 4px', border: 'none', cursor: 'pointer', marginTop: 1, display: 'block' }}>
                {card.dur > 0 ? formatDur(card.dur) : 'dur'}
              </button>
            ) : (
              card.dur > 0 && <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>{formatDur(card.dur)}</div>
            )}
          </div>
        </div>

        <IconBubble iconIdx={card.iconIdx} size={38} />

        {/* Label area — tap to edit (non-routine), or inline rename in edit mode */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {editing && !card.routine && isRenamingLabel ? (
            <input
              autoFocus value={renameDraft}
              onChange={e => onRenameDraftChange(e.target.value)}
              onBlur={onSaveRename}
              onKeyDown={e => { if (e.key === 'Enter') onSaveRename(); if (e.key === 'Escape') onSaveRename() }}
              autoCapitalize="none"
              style={{ width: '100%', background: 'rgba(var(--rc),0.06)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '3px 8px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans,sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
            />
          ) : (
            <button
              onClick={() => { if (card.routine) return; if (editing) { onRenameDraftChange(card.label) } else { onEdit() } }}
              onPointerDown={() => {}}
              style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: card.routine ? 'default' : 'pointer' }}
            >
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3, textDecoration: card.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
                {card.label}
              </div>
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, lineHeight: 1.4 }}>{card.note}</div>}
              {card.tip  && <div style={{ fontSize: 10.5, color: 'var(--rose)', marginTop: 2, fontStyle: 'italic', opacity: 0.85 }}>{card.tip}</div>}
            </button>
          )}
        </div>

        {/* Right side controls */}
        <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
          {isConflict && !card.done && (
            <div title="time overlap with another task" style={{ width: 7, height: 7, borderRadius: '50%', background: '#D4845A', flexShrink: 0 }} />
          )}
          {editing && (
            card.routine ? (
              <div title="edit in routines settings" style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(var(--rc),0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              </div>
            ) : (
              <>
                <button onClick={onDuplicate} title="duplicate" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.18)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button onClick={onDelete} title="delete" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                </button>
              </>
            )
          )}
          <CheckButton done={card.done} onToggle={onToggle} />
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

// ── SectionBlock ──────────────────────────────────────────────────────────────

function SectionBlock({ section, title, subtitle, editing, onToggleEdit, onToggleCard, onEditCard, onDeleteCard, onAdd, onEditSubtitle, routinesHref, inCard, noHeader }: {
  section: Section
  title: string
  subtitle: string
  editing: boolean
  onToggleEdit: () => void
  onToggleCard: (id: string) => void
  onEditCard: (card: Card) => void
  onDeleteCard: (id: string) => void
  onAdd: () => void
  onEditSubtitle?: () => void
  routinesHref?: string
  inCard?: boolean
  noHeader?: boolean
}) {
  const hasTitle = title.length > 0
  return (
    <div>
      {/* Header — suppressed when rendered outside the card via noHeader */}
      {!noHeader && <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: inCard ? '14px 0 10px' : '22px 0 10px' }}>
        {hasTitle && (
          <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap', flexShrink: 0 }}>
            {title}
          </span>
        )}
        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
        {subtitle && (onEditSubtitle ? (
          <button onClick={onEditSubtitle} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.7, whiteSpace: 'nowrap', letterSpacing: '0.3px', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
              {subtitle}
            </span>
          </button>
        ) : (
          <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6, whiteSpace: 'nowrap', letterSpacing: '0.3px', flexShrink: 0 }}>
            {subtitle}
          </span>
        ))}
        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          <button
            onClick={onAdd}
            style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px', fontSize: 13, lineHeight: 1.4, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
          >
            +
          </button>
          <button
            onClick={onToggleEdit}
            style={{ background: editing ? 'rgba(var(--rc),0.08)' : 'none', border: `1px solid ${editing ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editing ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s' }}
          >
            {editing ? 'done' : 'edit'}
          </button>
          {routinesHref && (
            <Link href={routinesHref} title="edit routines" style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--line)', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', opacity: 0.6, textDecoration: 'none', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </Link>
          )}
        </div>
      </div>}

      {section.cards.length === 0 && (
        <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '4px 0 8px' }}>
          nothing here yet — tap + to add
        </p>
      )}

      {section.cards.map(card => (
        <ScheduleCard
          key={card.id} card={card} editing={editing}
          onToggle={() => onToggleCard(card.id)}
          onEdit={() => onEditCard(card)}
          onDelete={() => onDeleteCard(card.id)}
        />
      ))}
    </div>
  )
}

// ── Sortable drag wrapper (main section only) ─────────────────────────────────

function SortableCard(props: Omit<React.ComponentProps<typeof ScheduleCard>, 'dragHandleProps'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.card.id })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : undefined, position: 'relative' }}>
      <ScheduleCard {...props} dragHandleProps={props.editing ? { ...attributes, ...listeners } : undefined} />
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
  const [step,        setStep]        = useState<1 | 2 | 3 | 4 | 5>(1)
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

  const TOTAL_STEPS = 5

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 32px', animation: 'fadeIn 0.45s ease both' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 44 }}>
        {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i + 1 <= step ? 'var(--rose)' : 'rgba(var(--rc),0.2)', transition: 'background 0.3s' }} />
        ))}
      </div>

      <div style={{ width: '100%', maxWidth: 320 }}>

        {step === 1 && (
          <>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 34, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>
              good morning
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 28, lineHeight: 1.5, textAlign: 'center' }}>
              what time did you wake up?
            </p>
            <input
              type="time" value={wake} onChange={e => setWake(e.target.value)}
              autoCapitalize="none" enterKeyHint="next"
              style={{ ...inputSt, textAlign: 'center', fontSize: 28, padding: '16px', marginBottom: 20 }}
            />
            <button onClick={() => setStep(2)} disabled={!wake}
              style={{ ...primaryBtn, background: wake ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.3)', cursor: wake ? 'pointer' : 'not-allowed' }}>
              next
            </button>
            <button onClick={() => finish()} style={skipBtn}>skip morning check-in</button>
          </>
        )}

        {step === 2 && (
          <>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>
              how did you sleep?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 28, lineHeight: 1.5, textAlign: 'center' }}>
              how was your sleep last night?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {SLEEP_OPTS.map(({ id, label, dots }) => (
                <button key={id} onClick={() => setSleep(id)}
                  style={{ padding: '13px 18px', borderRadius: 14, border: `1.5px solid ${id === sleep ? 'rgba(var(--rc),0.6)' : 'rgba(var(--rc),0.15)'}`, background: id === sleep ? 'rgba(var(--bc),0.3)' : 'var(--glass)', fontSize: 15, color: id === sleep ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', cursor: 'pointer', fontWeight: id === sleep ? 600 : 400, textAlign: 'left', backdropFilter: 'blur(8px)', transition: 'all 0.15s', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ display: 'flex', gap: 3 }}>
                    {[1,2,3,4].map(n => (
                      <span key={n} style={{ width: 7, height: 7, borderRadius: '50%', background: n <= dots ? (id === sleep ? 'var(--rose)' : 'rgba(var(--rc),0.5)') : 'rgba(var(--rc),0.15)', display: 'inline-block', transition: 'background 0.15s' }} />
                    ))}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <button onClick={() => setStep(3)} style={primaryBtn}>next</button>
            <button onClick={() => finish()} style={skipBtn}>skip</button>
          </>
        )}

        {step === 3 && (
          <>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>
              who do you want to be today?
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: yesterdayIntention ? 14 : 24, lineHeight: 1.5, textAlign: 'center' }}>
              describe the person you&apos;re choosing to be
            </p>
            {yesterdayIntention && (
              <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid rgba(var(--rc),0.12)', borderRadius: 14, padding: '12px 16px', marginBottom: 20 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'rgba(var(--rc),0.5)', marginBottom: 6 }}>last night you said</div>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>{yesterdayIntention}</p>
              </div>
            )}
            <textarea
              value={intent} onChange={e => setIntent(e.target.value)}
              placeholder="Today I choose to be someone who..." rows={3} autoFocus
              autoCapitalize="none" enterKeyHint="next"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setStep(4) } }}
              style={{ ...inputSt, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 }}
            />
            <button onClick={() => setStep(4)} style={primaryBtn}>
              {intent.trim() ? 'set identity' : 'skip'}
            </button>
          </>
        )}

        {step === 4 && (
          <>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>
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
                  onKeyDown={e => { if (e.key === 'Enter') setStep(5) }}
                  style={{ ...inputSt, flex: 1 }} />
              </div>
            ))}
            <div style={{ marginTop: 12 }} />
            <button onClick={() => setStep(5)} style={primaryBtn}>next</button>
            <button onClick={() => finish()} style={skipBtn}>skip</button>
          </>
        )}

        {step === 5 && (
          <>
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>
              your affirmation
            </h1>
            <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>
              carry this with you today
            </p>
            {affirmations.length > 0 ? (
              <>
                <div style={{ position: 'relative', background: 'var(--glass)', backdropFilter: 'blur(16px)', borderRadius: 20, padding: '28px 24px', marginBottom: 16, minHeight: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(var(--rc),0.12)' }}>
                  <div style={{ position: 'absolute', top: 12, right: 16, fontSize: 10, color: 'var(--soft)', opacity: 0.5 }}>
                    {affirmIdx + 1} / {affirmations.length}
                  </div>
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: 'var(--plum)', lineHeight: 1.6, margin: 0, textAlign: 'center' }}>
                    {affirmations[affirmIdx]}
                  </p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginBottom: 24 }}>
                  <button onClick={() => setAffirmIdx(i => (i - 1 + affirmations.length) % affirmations.length)}
                    style={{ width: 38, height: 38, borderRadius: '50%', border: '1px solid rgba(var(--rc),0.22)', background: 'var(--glass)', cursor: 'pointer', fontSize: 16, color: 'var(--mauve)' }}>←</button>
                  <button onClick={() => setAffirmIdx(i => (i + 1) % affirmations.length)}
                    style={{ width: 38, height: 38, borderRadius: '50%', border: '1px solid rgba(var(--rc),0.22)', background: 'var(--glass)', cursor: 'pointer', fontSize: 16, color: 'var(--mauve)' }}>→</button>
                </div>
                <button onClick={() => finish(affirmations[affirmIdx])} style={primaryBtn}>carry this with me ✦</button>
              </>
            ) : (
              <>
                <input
                  value={affirmation} onChange={e => setAffirmation(e.target.value)}
                  placeholder="I am..." autoFocus
                  autoCapitalize="none" enterKeyHint="done"
                  onKeyDown={e => { if (e.key === 'Enter') finish() }}
                  style={{ ...inputSt, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, marginBottom: 20 }}
                />
                <button onClick={() => finish()} style={primaryBtn}>let&apos;s go ✦</button>
              </>
            )}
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
  const [genDesc, setGenDesc]         = useState('')
  const [generating, setGenerating]   = useState(false)
  const [loaded, setLoaded]           = useState(false)
  const [affirmation, setAffirmation] = useState('')
  const [yesterdayIntention, setYesterdayIntention] = useState<string | null>(null)

  // Quick-capture tasks + top 3 priorities — scoped to today, localStorage only
  const [quickTasks,       setQuickTasks]       = useState<QuickTask[]>([])
  const [priorities,       setPriorities]       = useState<{ text: string; done: boolean }[]>(
    [{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }]
  )
  const [taskDraft,        setTaskDraft]        = useState('')
  const [taskAdding,       setTaskAdding]       = useState(false)
  const [editingPriority,  setEditingPriority]  = useState<number | null>(null)
  const [priorityDraft,    setPriorityDraft]    = useState('')
  const quickTasksBooted = useRef(false)

  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [rescheduleDraft, setRescheduleDraft] = useState('')

  // UX enhancements
  const [currentMins,       setCurrentMins]       = useState(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() })
  const [showDoneCards,     setShowDoneCards]     = useState(false)
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set())
  const [renamingCardId,    setRenamingCardId]    = useState<string | null>(null)
  const [renameDraft,       setRenameDraft]       = useState('')
  const [durationPickerCard,setDurationPickerCard]= useState<string | null>(null)
  const [celebrated,        setCelebrated]        = useState(false)
  const { sparkleKey: celebSparkleKey, trigger: celebTrigger } = useSparkle()

  // History navigation — viewDate drives all schedule reads/writes
  const [viewDate, setViewDate] = useState(TODAY)

  const sbRef             = useRef<SupabaseClient | null>(null)
  const userIdRef         = useRef<string | null>(null)
  const morningRoutineRef    = useRef<Card[]>(DEFAULT_MORNING_ROUTINE)
  const eveningRoutineRef    = useRef<Card[]>(DEFAULT_EVENING_ROUTINE)
  const weeklyIntentionsRef  = useRef<Record<string, string>>({})
  const router               = useRouter()

  const WEEK_KEY = getMondayOfWeek()
  const [weeklyIntention,        setWeeklyIntention]        = useState('')
  const [weeklyIntentionEditing, setWeeklyIntentionEditing] = useState(false)
  const [weeklyIntentionDraft,   setWeeklyIntentionDraft]   = useState('')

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
        if (settings.weekly_intentions && typeof settings.weekly_intentions === 'object') {
          const map = settings.weekly_intentions as Record<string, string>
          weeklyIntentionsRef.current = map
          const saved = map[WEEK_KEY] ?? ''
          setWeeklyIntention(saved)
        }
      }

      const [{ data }, { data: erYest }] = await Promise.all([
        sb.from('schedules').select('sections, energy, intention, tasks, priorities, wake_time, affirmation').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('intention_tomorrow').eq('user_id', user.id).eq('date', YESTERDAY).maybeSingle(),
      ])
      if (erYest?.intention_tomorrow) setYesterdayIntention(erYest.intention_tomorrow as string)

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
      if (data.energy)    setEnergy(data.energy as 'high' | 'medium' | 'low')
      if (data.intention) { setIntention(data.intention); setDraft(data.intention); setIntentionSet(true) }
      if (Array.isArray(data.tasks))      setQuickTasks(data.tasks)
      if (Array.isArray(data.priorities)) setPriorities(data.priorities)
      if (data.affirmation) setAffirmation(data.affirmation)
    }

    syncSupabase()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load a different day when user navigates ───────────────────────────────
  useEffect(() => {
    if (viewDate === TODAY) return // boot handles today
    setLoaded(false)
    setSections(buildFreshDay(morningRoutineRef.current, eveningRoutineRef.current))
    setEnergy(null); setIntention(''); setDraft(''); setIntentionSet(false)
    setQuickTasks([]); setPriorities([{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }])

    setLoaded(true)

    // Sync from Supabase
    if (!sbRef.current || !userIdRef.current) return
    const sb = sbRef.current
    const date = viewDate
    sb.from('schedules').select('sections, energy, intention, tasks, priorities, wake_time')
      .eq('user_id', userIdRef.current).eq('date', date).maybeSingle()
      .then(({ data }) => {
        if (!data || date !== viewDate) return
        function migrateDur(sec: Section): Section {
          return { ...sec, cards: sec.cards.map(c => ({ ...c, dur: parseDur((c as Card & { dur: string | number }).dur) })) }
        }
        if (data.sections?.length) setSections(mergeRoutines(ensureSections(data.sections.map(migrateDur)), morningRoutineRef.current, eveningRoutineRef.current))
        if (data.energy)    setEnergy(data.energy as 'high' | 'medium' | 'low')
        if (data.intention) { setIntention(data.intention); setDraft(data.intention); setIntentionSet(true) }
        if (Array.isArray(data.tasks))      setQuickTasks(data.tasks)
        if (Array.isArray(data.priorities)) setPriorities(data.priorities)
        if (data.wake_time) setWakeTime(data.wake_time)
      })
  }, [viewDate])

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
        user_id: uid, date: viewDate, sections, energy, intention,
        tasks: quickTasks, priorities,
        ...(viewDate === TODAY ? { affirmation } : {}),
      }, { onConflict: 'user_id,date' }).then(() => {
        window.dispatchEvent(new CustomEvent('haven-ctx-refresh'))
      })
    }, 1000)
    return () => clearTimeout(timer)
  }, [sections, energy, intention, quickTasks, priorities, affirmation, loaded, viewDate])

  function savePriority(idx: number) {
    const text = priorityDraft.trim().toLowerCase()
    setPriorities(p => p.map((pr, i) => i === idx ? { ...pr, text } : pr))
    setEditingPriority(null)
    setPriorityDraft('')
  }
  function togglePriority(idx: number) {
    setPriorities(p => p.map((pr, i) => i === idx ? { ...pr, done: !pr.done } : pr))
  }

  function addQuickTask() {
    if (!taskDraft.trim()) return
    setQuickTasks(p => [...p, { id: uid(), text: taskDraft.trim().toLowerCase(), done: false }])
    setTaskDraft('')
  }
  function toggleQuickTask(id: string) {
    HAPTIC.light()
    setQuickTasks(p => p.map(t => t.id === id ? { ...t, done: !t.done } : t))
  }
  function deleteQuickTask(id: string) {
    setQuickTasks(p => p.filter(t => t.id !== id))
  }


  function handleMorningFlowDone(data: { wakeTime: string; intention: string; priorities: string[]; sleep: MorningSleep; affirmation: string }) {
    const time = fromPickerTime(data.wakeTime) || '7:30'
    setWakeTime(time)
    setShowMorningFlow(false)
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

  const isViewingToday = viewDate === TODAY
  const isViewingPast  = viewDate < TODAY
  const isReadOnly     = !isViewingToday

  // Night mode: before 6 am or after 9 pm
  const isNight = currentMins < 6 * 60 || currentMins >= 21 * 60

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

  // Running late: any incomplete card whose time is 15+ min in the past
  const runningLate = isViewingToday && sections.flatMap(s => s.cards).some(
    c => !c.done && (timeToMinutes(c.time) ?? 9999) < currentMins - 15
  )

  // Celebration: fire once when all tasks done
  useEffect(() => {
    if (doneCount === total && total > 0 && isViewingToday && !celebrated) {
      setCelebrated(true)
      celebTrigger()
    }
    if (doneCount < total) setCelebrated(false)
  }, [doneCount, total, isViewingToday]) // eslint-disable-line react-hooks/exhaustive-deps

  // Apply ambient day/night background tone
  useEffect(() => {
    document.documentElement.setAttribute('data-time', isNight ? 'night' : 'day')
    return () => { document.documentElement.removeAttribute('data-time') }
  }, [isNight])

  function saveWeeklyIntention() {
    const val = weeklyIntentionDraft.trim()
    setWeeklyIntention(val)
    setWeeklyIntentionEditing(false)
    if (sbRef.current && userIdRef.current) {
      const merged = { ...weeklyIntentionsRef.current, [WEEK_KEY]: val }
      weeklyIntentionsRef.current = merged
      sbRef.current.from('user_settings').upsert(
        { user_id: userIdRef.current, weekly_intentions: merged, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      ).then(() => {})
    }
  }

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
    setSections(prev => {
      const updated = prev.map(s =>
        s.id !== sectionId ? s : { ...s, cards: s.cards.map(c => c.id !== cardId ? c : { ...c, done: !c.done }) }
      )
      // Auto-collapse morning/evening when all cards are done
      const section = updated.find(s => s.id === sectionId)
      if (section && (sectionId === 'morning' || sectionId === 'evening') && section.cards.length > 0 && section.cards.every(c => c.done)) {
        setCollapsedSections(cs => { const s = new Set(cs); s.add(sectionId); return s })
      }
      return updated
    })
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
    setEveningCutoff(mins)
    setEveningModalOpen(false)
    if (sbRef.current && userIdRef.current) {
      sbRef.current.from('user_settings').upsert({
        user_id: userIdRef.current,
        evening_cutoff: mins,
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

  async function generateSchedule() {
    if (!genDesc.trim() || generating) return
    setGenerating(true)
    try {
      const res = await fetch('/api/generate-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: genDesc, energy: energy ?? 'medium', startAfter: minutesToTime(morningEndMins) }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      // Accept either { cards: [...] } or { sections: [...] } from the API
      const rawCards: (Card & { dur: string | number })[] = data.cards
        ?? (data.sections ?? []).flatMap((s: { cards: Card[] }) => s.cards)
      if (rawCards.length) {
        const mainCards: Card[] = rawCards
          .map(raw => ({
            ...raw,
            id:    uid(),
            done:  false,
            dur:   parseDur(raw.dur),
            // enforce lowercase
            label: (raw.label ?? '').toLowerCase(),
            note:  (raw.note  ?? '').toLowerCase(),
            tip:   (raw.tip   ?? '').toLowerCase(),
          }))
          // enforce start-after-morning: drop any card whose time falls inside the morning window
          .filter(card => {
            const t = timeToMinutes(card.time)
            return t === null || t >= morningEndMins
          })
          .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))

        // Only replace the main section — morning and evening routines are NEVER touched
        setSections(prev => prev.map(s => s.id === 'main' ? { ...s, cards: mainCards } : s))
        setGenDesc('')
        showToast('schedule generated')
      }
    } catch { showToast('could not generate — check your API key') }
    setGenerating(false)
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

  // ── Date navigation helpers ────────────────────────────────────────────────

  function offsetDate(base: string, days: number): string {
    const d = new Date(base + 'T00:00:00')
    d.setDate(d.getDate() + days)
    return d.toISOString().split('T')[0]
  }

  function formatNavDate(d: string): string {
    if (d === TODAY) return 'today'
    const date = new Date(d + 'T00:00:00')
    const diff = Math.round((new Date(d + 'T00:00:00').getTime() - new Date(TODAY + 'T00:00:00').getTime()) / 86400000)
    if (diff === -1) return 'yesterday'
    if (diff === 1)  return 'tomorrow'
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  }

  const canGoPrev = offsetDate(viewDate, -1) >= offsetDate(TODAY, -7)
  const canGoNext = offsetDate(viewDate, 1) <= offsetDate(TODAY, 14)

  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }
        .modal-field { width:100%; background:var(--field); border:1px solid rgba(var(--rc),0.15); border-radius:12px; padding:10px 13px; font-size:14px; color:var(--plum); outline:none; font-family:DM Sans,sans-serif; }
        .modal-field:focus { border-color:rgba(var(--rc),0.4); }
        .modal-field::placeholder { color:rgba(var(--mc),0.32); }
      `}</style>

      {showMorningFlow && isViewingToday && (
        <MorningFlow initialWake={morningInitialWake} yesterdayIntention={yesterdayIntention} onDone={handleMorningFlowDone} />
      )}

      <div className="min-h-screen pb-48 page-enter">
        <TopNav />
        <main className="page-main" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 80px)' }}>
          <div style={{ paddingTop: 80 }}>

            {isNight && isViewingToday ? (
              <>
                {/* ── Night view ── */}
                <div style={{ marginBottom: 28 }}>
                  <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 44, fontWeight: 300, fontStyle: 'italic', color: 'var(--plum)', lineHeight: 1.1, margin: '0 0 4px' }}>
                    goodnight
                  </h1>
                  {userName && <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, fontWeight: 300, color: 'var(--mauve)', lineHeight: 1.2 }}>{userName}</div>}
                </div>

                {intention && (
                  <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderLeft: '3px solid rgba(200,155,80,0.5)', borderRadius: 20, padding: '18px 20px', marginBottom: 14 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8 }}>today&apos;s intention</div>
                    <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.5 }}>{intention}</div>
                  </div>
                )}

                {(() => {
                  const eveningSection = sections.find(s => s.id === 'evening')
                  if (!eveningSection) return null
                  const meta = getSectionMeta('evening')
                  return (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '18px 0 8px' }}>
                        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(200,155,80,0.85)', whiteSpace: 'nowrap' }}>
                          {meta.title}
                        </span>
                        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
                      </div>
                      <div style={{ background: 'linear-gradient(135deg, rgba(200,155,80,0.12), rgba(var(--bc),0.06))', backdropFilter: 'blur(12px)', border: '1px solid rgba(200,155,80,0.18)', borderRadius: 20, padding: '14px 20px', marginBottom: 6 }}>
                        <SectionBlock
                          section={eveningSection}
                          title={meta.title}
                          subtitle={meta.subtitle}
                          editing={editingId === 'evening'}
                          noHeader
                          onToggleEdit={() => setEditingId(prev => prev === 'evening' ? null : 'evening')}
                          onToggleCard={cardId => toggleCard('evening', cardId)}
                          onEditCard={card => setModal({ type: 'edit-card', card })}
                          onDeleteCard={cardId => deleteCard('evening', cardId)}
                          onAdd={() => setModal({ type: 'add-card', prefillTime: meta.prefillTime })}
                          onEditSubtitle={() => { setEveningDraft(toPickerTime(minutesToTime(eveningCutoff))); setEveningModalOpen(true) }}
                          routinesHref="/routines"
                        />
                      </div>
                    </div>
                  )
                })()}

                <Link href="/breathe" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 18, padding: '13px 18px', textDecoration: 'none', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(var(--pc),0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="rgba(var(--pc),0.9)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M14.83 14.83A2.5 2.5 0 1 0 16.5 12H2"/><path d="M9.59 19.41A2 2 0 1 0 11 16H2"/></svg>
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>breathe</div>
                      <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1 }}>box · 4-7-8 · physiological sigh</div>
                    </div>
                  </div>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                </Link>
              </>
            ) : (
              <>

            {/* Greeting + date nav */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 22 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>
                  {isViewingToday ? greeting : isViewingPast ? 'past day' : 'upcoming'}
                </div>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
                  {isViewingToday
                    ? <>{userName ? <><em style={{ color: 'var(--rose)' }}>{userName}</em>, {DAILY_TITLE} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></> : <>{DAILY_TITLE} <span style={{ color: 'var(--mauve)', fontSize: 19, display: 'inline-block', animation: 'starPop 0.6s cubic-bezier(0.34,1.56,0.64,1) both' }}>✦</span></>}</>
                    : <em style={{ color: isViewingPast ? 'var(--soft)' : 'var(--rose)' }}>{formatNavDate(viewDate)}</em>
                  }
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, flexShrink: 0 }}>
                <button
                  onClick={() => canGoPrev && setViewDate(offsetDate(viewDate, -1))}
                  disabled={!canGoPrev}
                  style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canGoPrev ? 'pointer' : 'default', opacity: canGoPrev ? 1 : 0.3 }}
                >
                  <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>
                {!isViewingToday && (
                  <button onClick={() => setViewDate(TODAY)} style={{ padding: '3px 9px', borderRadius: 8, border: '1px solid var(--rose)', background: 'rgba(var(--rc),0.08)', fontSize: 9, fontWeight: 700, color: 'var(--rose)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>
                    today
                  </button>
                )}
                {isViewingToday && (
                  <button
                    onClick={openMorningCheckIn}
                    title="morning check-in"
                    style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                      <path d="M3 3v5h5"/>
                    </svg>
                  </button>
                )}
                <button
                  onClick={() => canGoNext && setViewDate(offsetDate(viewDate, 1))}
                  disabled={!canGoNext}
                  style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canGoNext ? 'pointer' : 'default', opacity: canGoNext ? 1 : 0.3 }}
                >
                  <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>
            </div>

            {/* Banner for past / future */}
            {isViewingPast && (
              <div style={{ background: 'rgba(var(--rc),0.06)', borderRadius: 12, padding: '8px 14px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.6, flexShrink: 0 }}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.7 }}>viewing past day — read only</span>
              </div>
            )}
            {!isViewingToday && !isViewingPast && (
              <div style={{ background: 'rgba(var(--pc),0.1)', borderRadius: 12, padding: '8px 14px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.6, flexShrink: 0 }}><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.7 }}>this day hasn&apos;t come yet — check back then</span>
              </div>
            )}

            {/* ── Weekly intention ── */}
            {isViewingToday && (
              <div style={{ marginBottom: 10 }}>
                {weeklyIntentionEditing ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '10px 14px' }}>
                    <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>this week</span>
                    <input
                      autoFocus
                      value={weeklyIntentionDraft}
                      onChange={e => setWeeklyIntentionDraft(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') saveWeeklyIntention(); if (e.key === 'Escape') setWeeklyIntentionEditing(false) }}
                      placeholder="one word or phrase..."
                      autoCapitalize="none"
                      style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 13, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--plum)' }}
                    />
                    <button onClick={saveWeeklyIntention} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600, color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', padding: '0 4px' }}>save</button>
                    <button onClick={() => setWeeklyIntentionEditing(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', padding: '0 4px' }}>cancel</button>
                  </div>
                ) : (
                  <button
                    onClick={() => { setWeeklyIntentionDraft(weeklyIntention); setWeeklyIntentionEditing(true) }}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 2px', width: '100%', textAlign: 'left' }}
                  >
                    <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', whiteSpace: 'nowrap', opacity: 0.7 }}>this week</span>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: weeklyIntention ? 'rgba(var(--mc),0.7)' : 'rgba(var(--mc),0.3)' }}>
                      {weeklyIntention || 'set a weekly intention...'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* ── Intention — the why ── */}
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderLeft: '3px solid var(--blush-mid)', borderRadius: 20, padding: '18px 20px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>today&apos;s intention</div>
                {intentionSet && !isReadOnly && <button onClick={() => { setDraft(intention); setIntentionSet(false) }} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>edit</button>}
              </div>
              {(intentionSet || isReadOnly) ? (
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: intention ? 'var(--plum)' : 'rgba(var(--mc),0.3)', lineHeight: 1.5, minHeight: 28 }}>{intention || 'no intention set'}</div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} placeholder="I intend to..." rows={2} autoCapitalize="none" enterKeyHint="done" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setIntentionValue() } }} style={{ flex: 1, height: 56, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12, padding: '10px 13px', color: 'var(--plum)', outline: 'none', lineHeight: 1.5 }} />
                  <button onClick={setIntentionValue} style={{ padding: '0 14px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(var(--rc),0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>set</button>
                </div>
              )}
            </div>

            {/* ── Priorities + Tasks ── */}
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, marginBottom: 10, overflow: 'hidden' }}>
              {/* Top 3 */}
              <div style={{ padding: '18px 20px 14px' }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 12 }}>top 3</div>
                {priorities.map((pr, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: idx < 2 ? '1px solid rgba(var(--rc),0.07)' : 'none' }}>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 18, fontWeight: 300, color: pr.text ? 'var(--rose)' : 'rgba(var(--rc),0.25)', flexShrink: 0, width: 16, textAlign: 'center', lineHeight: 1 }}>
                      {idx + 1}
                    </span>
                    {pr.text ? (
                      <PriorityCheckbox done={pr.done} onToggle={() => togglePriority(idx)} />
                    ) : (
                      <div style={{ width: 18, height: 18, borderRadius: 5, border: '1.5px dashed rgba(var(--rc),0.2)', flexShrink: 0 }} />
                    )}
                    {!isReadOnly && editingPriority === idx ? (
                      <input autoFocus value={priorityDraft} onChange={e => setPriorityDraft(e.target.value)}
                        autoCapitalize="none" enterKeyHint="done"
                        onKeyDown={e => { if (e.key === 'Enter') savePriority(idx); if (e.key === 'Escape') { setEditingPriority(null); setPriorityDraft('') } }}
                        onBlur={() => savePriority(idx)} placeholder={`priority ${idx + 1}...`}
                        style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 16, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }} />
                    ) : (
                      <button onClick={() => { if (!isReadOnly) { setEditingPriority(idx); setPriorityDraft(pr.text) } }}
                        style={{ flex: 1, background: 'none', border: 'none', cursor: isReadOnly ? 'default' : 'pointer', textAlign: 'left', padding: 0 }}>
                        <span style={{ fontSize: 13, color: pr.text ? 'var(--plum)' : 'rgba(var(--rc),0.35)', textDecoration: pr.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: pr.done ? 0.5 : 1 }}>
                          {pr.text || (isReadOnly ? '—' : `add priority ${idx + 1}...`)}
                        </span>
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Divider */}
              <div style={{ height: 1, background: 'rgba(var(--rc),0.08)', margin: '0 20px' }} />

              {/* Tasks */}
              <div style={{ padding: '10px 0 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 20px 6px' }}>
                  <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>tasks</span>
                  {quickTasks.filter(t => t.done).length > 0 && quickTasks.length > 0 && (
                    <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.5 }}>{quickTasks.filter(t => t.done).length}/{quickTasks.length}</span>
                  )}
                </div>
                {quickTasks.map(task => (
                  <SwipeRow key={task.id} onComplete={() => toggleQuickTask(task.id)} done={task.done}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px', borderTop: '1px solid rgba(var(--rc),0.07)', opacity: task.done ? 0.4 : 1, transition: 'opacity 0.2s' }}>
                      <QuickTaskCheckbox done={task.done} onToggle={() => toggleQuickTask(task.id)} />
                      <span style={{ flex: 1, fontSize: 13, color: 'var(--plum)', textDecoration: task.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', lineHeight: 1.4 }}>{task.text}</span>
                      {!isReadOnly && (
                        <button onClick={() => deleteQuickTask(task.id)} style={{ background: 'none', border: 'none', color: 'rgba(var(--rc),0.35)', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                          <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>
                      )}
                    </div>
                  </SwipeRow>
                ))}
                {!isReadOnly && (taskAdding ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px', borderTop: '1px solid rgba(var(--rc),0.07)' }}>
                    <div style={{ width: 18, height: 18, borderRadius: 5, border: '1.5px dashed rgba(var(--rc),0.25)', flexShrink: 0 }} />
                    <input autoFocus value={taskDraft} onChange={e => setTaskDraft(e.target.value)}
                      autoCapitalize="none" enterKeyHint="done"
                      onKeyDown={e => { if (e.key === 'Enter') { addQuickTask(); setTaskAdding(true) } if (e.key === 'Escape') { setTaskAdding(false); setTaskDraft('') } }}
                      onBlur={() => { if (!taskDraft.trim()) setTaskAdding(false) }}
                      placeholder="add a task..."
                      style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: 16, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }} />
                    <button onClick={() => { addQuickTask(); setTaskAdding(false) }} style={{ background: 'none', border: 'none', color: 'var(--soft)', cursor: 'pointer', fontSize: 11, fontFamily: 'DM Sans, sans-serif', padding: '0 2px', flexShrink: 0, opacity: taskDraft.trim() ? 1 : 0.4 }}>add</button>
                  </div>
                ) : (
                  <button onClick={() => { setTaskAdding(true); setTaskDraft('') }}
                    style={{ width: '100%', padding: '10px 20px', background: 'none', border: 'none', borderTop: '1px solid rgba(var(--rc),0.07)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
                    <div style={{ width: 18, height: 18, borderRadius: 5, border: '1.5px dashed rgba(var(--rc),0.22)', flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: 'var(--soft)', opacity: 0.6, fontFamily: 'DM Sans, sans-serif' }}>add a task...</span>
                  </button>
                ))}
              </div>
            </div>

            {/* ── Energy ── */}
            {(() => {
              type EnergyOpt = { level: 'high' | 'medium' | 'low'; accent: string; bg: string; label: string; icon: React.ReactNode }
              const SunIcon = (
                <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="#b8922a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5" fill="rgba(200,168,50,0.18)" />
                  <line x1="12" y1="2" x2="12" y2="4.5" />
                  <line x1="12" y1="19.5" x2="12" y2="22" />
                  <line x1="2" y1="12" x2="4.5" y2="12" />
                  <line x1="19.5" y1="12" x2="22" y2="12" />
                  <line x1="4.93" y1="4.93" x2="6.76" y2="6.76" />
                  <line x1="17.24" y1="17.24" x2="19.07" y2="19.07" />
                  <line x1="4.93" y1="19.07" x2="6.76" y2="17.24" />
                  <line x1="17.24" y1="6.76" x2="19.07" y2="4.93" />
                </svg>
              )
              const WaveIcon = (
                <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="#6878b8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12 Q5 8 8 12 Q11 16 14 12 Q17 8 20 12 Q21.5 14 22 12" />
                  <path d="M4 15 Q6 13 8 15" strokeOpacity="0.45" />
                </svg>
              )
              const MoonIcon = (
                <svg viewBox="0 0 24 24" width={24} height={24} fill="rgba(168,148,208,0.18)" stroke="#7858a8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )
              const SunIconSm = (
                <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="#b8922a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5" fill="rgba(200,168,50,0.18)" />
                  <line x1="12" y1="2" x2="12" y2="4.5" />
                  <line x1="12" y1="19.5" x2="12" y2="22" />
                  <line x1="2" y1="12" x2="4.5" y2="12" />
                  <line x1="19.5" y1="12" x2="22" y2="12" />
                  <line x1="4.93" y1="4.93" x2="6.76" y2="6.76" />
                  <line x1="17.24" y1="17.24" x2="19.07" y2="19.07" />
                  <line x1="4.93" y1="19.07" x2="6.76" y2="17.24" />
                  <line x1="17.24" y1="6.76" x2="19.07" y2="4.93" />
                </svg>
              )
              const WaveIconSm = (
                <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="#6878b8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12 Q5 8 8 12 Q11 16 14 12 Q17 8 20 12 Q21.5 14 22 12" />
                  <path d="M4 15 Q6 13 8 15" strokeOpacity="0.45" />
                </svg>
              )
              const MoonIconSm = (
                <svg viewBox="0 0 24 24" width={20} height={20} fill="rgba(168,148,208,0.18)" stroke="#7858a8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )
              const ENERGY_OPTS: EnergyOpt[] = [
                { level: 'high',   accent: '#b8922a', bg: 'rgba(200,168,50,0.14)',  label: 'high',   icon: SunIcon  },
                { level: 'medium', accent: '#6878b8', bg: 'rgba(var(--pc),0.18)',   label: 'medium', icon: WaveIcon },
                { level: 'low',    accent: '#7858a8', bg: 'rgba(168,148,208,0.18)', label: 'low',    icon: MoonIcon },
              ]
              const ENERGY_OPTS_SM: (EnergyOpt & { iconSm: React.ReactNode })[] = [
                { level: 'high',   accent: '#b8922a', bg: 'rgba(200,168,50,0.14)',  label: 'high',   icon: SunIcon,  iconSm: SunIconSm  },
                { level: 'medium', accent: '#6878b8', bg: 'rgba(var(--pc),0.18)',   label: 'medium', icon: WaveIcon, iconSm: WaveIconSm },
                { level: 'low',    accent: '#7858a8', bg: 'rgba(168,148,208,0.18)', label: 'low',    icon: MoonIcon, iconSm: MoonIconSm },
              ]
              const selected = ENERGY_OPTS_SM.find(o => o.level === energy)
              return (
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(16px)', borderRadius: 20, padding: '18px 20px', marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: selected ? 10 : 12 }}>
                    <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>energy today</div>
                    {selected && !isReadOnly && (
                      <button onClick={() => setEnergy(null)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.4px' }}>edit</button>
                    )}
                  </div>
                  {selected ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                      <div style={{ width: 36, height: 36, borderRadius: 12, background: selected.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {selected.iconSm}
                      </div>
                      <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: selected.accent, fontWeight: 300 }}>{selected.label} energy</span>
                    </div>
                  ) : isReadOnly ? (
                    <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'rgba(var(--mc),0.35)', padding: '4px 0' }}>not recorded</div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8 }}>
                      {ENERGY_OPTS.map(({ level, accent, bg, label, icon }) => (
                        <button key={level} onClick={() => setEnergy(level)}
                          style={{ flex: 1, padding: '18px 8px', borderRadius: 16, border: 'none', background: bg, cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7 }}>
                          {icon}
                          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: accent }}>{label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* ── Progress ── */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--soft)', marginBottom: 5 }}>
                <span>progress</span><span>{doneCount} of {total}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: 'rgba(var(--rc),0.1)', overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, var(--blush), var(--rose))', width: `${pct}%`, transition: 'width 0.4s ease' }} />
              </div>
            </div>

            {/* ── Celebration ── */}
            {celebrated && isViewingToday && (
              <div style={{ textAlign: 'center', padding: '8px 0 16px', position: 'relative' }}>
                <SparkleParticles sparkleKey={celebSparkleKey} />
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 22, color: 'var(--mauve)', margin: 0 }}>you did it ✦</p>
                <p style={{ fontSize: 12, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>everything&apos;s done for today</p>
              </div>
            )}

            {/* ── Running late banner ── */}
            {runningLate && isViewingToday && !celebrated && (
              <div style={{ background: 'rgba(var(--rc),0.07)', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 12, padding: '10px 14px', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--rose)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  <span style={{ fontSize: 12, color: 'var(--rose)', fontWeight: 500, fontFamily: 'DM Sans,sans-serif' }}>running behind — reschedule?</span>
                </div>
                <button
                  onClick={() => {
                    const now = new Date()
                    setRescheduleDraft(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`)
                    setRescheduleOpen(true)
                  }}
                  style={{ fontSize: 11, color: 'var(--rose)', background: 'rgba(var(--rc),0.1)', border: '1px solid rgba(var(--rc),0.22)', borderRadius: 8, padding: '4px 10px', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif', fontWeight: 600, flexShrink: 0 }}
                >reschedule</button>
              </div>
            )}

            {/* ── Schedule sections — title outside, cards inside ── */}
            {!loaded && (
              <div style={{ marginBottom: 10 }}>
                {[80, 60, 75].map((w, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '11px 14px', marginBottom: 6 }}>
                    <Skeleton width={38} height={38} borderRadius={10} />
                    <div style={{ flex: 1 }}>
                      <Skeleton width={`${w}%`} height={13} borderRadius={6} style={{ marginBottom: 5 }} />
                      <Skeleton width="35%" height={11} borderRadius={5} />
                    </div>
                    <Skeleton width={20} height={20} borderRadius="50%" />
                  </div>
                ))}
              </div>
            )}
            {loaded && sections.map(section => {
              const meta      = getSectionMeta(section.id as SectionId)
              const isRoutine = section.id !== 'main'
              const sid       = section.id as SectionId
              return (
                <div key={section.id}>
                  {/* Section title row — outside the card, consistent with rest of app */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '18px 0 8px' }}>
                    {meta.title && (
                      <button
                        onClick={() => setCollapsedSections(prev => { const s = new Set(prev); s.has(section.id) ? s.delete(section.id) : s.add(section.id); return s })}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                      >
                        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: section.id === 'evening' && isNight ? 'rgba(200,155,80,0.85)' : 'var(--soft)', whiteSpace: 'nowrap' }}>
                          {meta.title}
                        </span>
                        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5, transform: collapsedSections.has(section.id) ? 'rotate(-90deg)' : 'none', transition: 'transform 0.18s' }}>
                          <polyline points="6 9 12 15 18 9"/>
                        </svg>
                      </button>
                    )}
                    <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
                    {meta.subtitle && ((sid === 'evening' || sid === 'main') ? (
                      <button onClick={() => { setEveningDraft(toPickerTime(minutesToTime(eveningCutoff))); setEveningModalOpen(true) }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                        <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.7, whiteSpace: 'nowrap', letterSpacing: '0.3px', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
                          {meta.subtitle}
                        </span>
                      </button>
                    ) : (
                      <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6, whiteSpace: 'nowrap', letterSpacing: '0.3px', flexShrink: 0 }}>
                        {meta.subtitle}
                      </span>
                    ))}
                    {section.cards.length > 0 && isViewingToday && (
                      <TimelineBar
                        cards={section.cards}
                        startMins={sid === 'morning' ? (timeToMinutes(wakeTime) ?? morningEndMins - 90) : sid === 'main' ? morningEndMins : eveningCutoff}
                        endMins={sid === 'morning' ? morningEndMins : sid === 'main' ? eveningCutoff : 24 * 60}
                        nextUpId={nextUpCardId}
                        currentMins={currentMins}
                      />
                    )}
                    {!isReadOnly && (
                      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                        {!isRoutine && section.cards.some(c => !c.done) && (
                          <button
                            onClick={() => {
                              const now = new Date()
                              setRescheduleDraft(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`)
                              setRescheduleOpen(true)
                            }}
                            title="reschedule remaining tasks"
                            style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--line)', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', cursor: 'pointer', flexShrink: 0 }}>
                            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                            </svg>
                          </button>
                        )}
                        <button onClick={() => setModal({ type: 'add-card', prefillTime: meta.prefillTime })}
                          style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px', fontSize: 13, lineHeight: 1.4, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                          +
                        </button>
                        <button onClick={() => setEditingId(prev => prev === section.id ? null : section.id)}
                          style={{ background: editingId === section.id ? 'rgba(var(--rc),0.08)' : 'none', border: `1px solid ${editingId === section.id ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editingId === section.id ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s' }}>
                          {editingId === section.id ? 'done' : 'edit'}
                        </button>
                        {isRoutine && (
                          <Link href="/routines" title="edit routines" style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--line)', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', opacity: 0.6, textDecoration: 'none', flexShrink: 0 }}>
                            <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card — just the schedule items */}
                  {!collapsedSections.has(section.id) && <div style={{
                    background: isRoutine
                      ? section.id === 'evening' && isNight
                        ? 'linear-gradient(135deg, rgba(200,155,80,0.14), rgba(var(--bc),0.08))'
                        : 'linear-gradient(135deg, rgba(var(--bc),0.12), rgba(var(--pc),0.08))'
                      : 'var(--glass)',
                    backdropFilter: 'blur(12px)',
                    border: section.id === 'evening' && isNight ? '1px solid rgba(200,155,80,0.22)' : 'none',
                    borderRadius: 20, padding: '14px 20px', marginBottom: 6,
                  }}>
                    {section.id === 'main' ? (
                      isReadOnly ? (
                        <>
                          {section.cards.length === 0 && (
                            <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '4px 0 8px' }}>
                              {isViewingPast ? 'no tasks recorded for this day' : 'nothing planned yet'}
                            </p>
                          )}
                          {section.cards.map(card => (
                            <ScheduleCard
                              key={card.id} card={card} editing={false}
                              onToggle={() => {}}
                              onEdit={() => {}}
                              onDelete={() => {}}
                            />
                          ))}
                        </>
                      ) : (
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                      >
                        <SortableContext items={section.cards.map(c => c.id)} strategy={verticalListSortingStrategy}>
                          {section.cards.length === 0 && (
                            <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '4px 0 8px' }}>
                              your day is open — add a task or describe it above to generate your schedule
                            </p>
                          )}
                          {(() => {
                            const editing = editingId === section.id
                            const doneCards = section.cards.filter(c => c.done)
                            const undoneCards = section.cards.filter(c => !c.done)
                            const visibleCards = showDoneCards ? section.cards : undoneCards
                            let nowInserted = false
                            return (
                              <>
                                {visibleCards.map((card, i) => {
                                  const cMins = timeToMinutes(card.time) ?? 0
                                  const pMins = i > 0 ? (timeToMinutes(visibleCards[i - 1].time) ?? 0) : -Infinity
                                  const showNow = !nowInserted && isViewingToday && !card.done && cMins >= currentMins && pMins < currentMins
                                  if (showNow) nowInserted = true
                                  return (
                                    <Fragment key={card.id}>
                                      {showNow && <NowLine currentMins={currentMins} />}
                                      <SortableCard
                                        card={card}
                                        editing={editing}
                                        onToggle={() => toggleCard(section.id, card.id)}
                                        onEdit={() => setModal({ type: 'edit-card', card })}
                                        onDelete={() => deleteCard(section.id, card.id)}
                                        onDuplicate={() => duplicateCard(card)}
                                        onNudgeTime={delta => nudgeCardTime(card.id, delta)}
                                        onSetDuration={mins => setCardDuration(card.id, mins)}
                                        showDurationPicker={durationPickerCard === card.id}
                                        onToggleDurationPicker={() => setDurationPickerCard(prev => prev === card.id ? null : card.id)}
                                        isNextUp={isViewingToday && nextUpCardId === card.id}
                                        isConflict={conflictCardIds.has(card.id)}
                                        isRenamingLabel={renamingCardId === card.id}
                                        renameDraft={renameDraft}
                                        onRenameDraftChange={v => { setRenamingCardId(card.id); setRenameDraft(v) }}
                                        onSaveRename={saveInlineRename}
                                      />
                                    </Fragment>
                                  )
                                })}
                                {!nowInserted && isViewingToday && undoneCards.length > 0 && currentMins > (timeToMinutes(undoneCards[undoneCards.length - 1]?.time) ?? 0) && (
                                  <NowLine currentMins={currentMins} />
                                )}
                                {doneCards.length > 0 && (
                                  <button
                                    onClick={() => setShowDoneCards(p => !p)}
                                    style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', marginTop: 2 }}
                                  >
                                    <div style={{ flex: 1, height: 1, background: 'rgba(var(--rc),0.08)' }} />
                                    <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, whiteSpace: 'nowrap', fontFamily: 'DM Sans,sans-serif', fontWeight: 500 }}>
                                      {showDoneCards ? `hide ${doneCards.length} done` : `${doneCards.length} done · show`}
                                    </span>
                                    <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4, transform: showDoneCards ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}><polyline points="6 9 12 15 18 9"/></svg>
                                    <div style={{ flex: 1, height: 1, background: 'rgba(var(--rc),0.08)' }} />
                                  </button>
                                )}
                              </>
                            )
                          })()}
                        </SortableContext>
                      </DndContext>
                      )
                    ) : (
                      <SectionBlock
                        section={section}
                        title={meta.title}
                        subtitle={meta.subtitle}
                        editing={editingId === section.id}
                        noHeader
                        onToggleEdit={() => setEditingId(prev => prev === section.id ? null : section.id)}
                        onToggleCard={cardId => toggleCard(section.id, cardId)}
                        onEditCard={card => setModal({ type: 'edit-card', card })}
                        onDeleteCard={cardId => deleteCard(section.id, cardId)}
                        onAdd={() => setModal({ type: 'add-card', prefillTime: meta.prefillTime })}
                        onEditSubtitle={sid === 'evening' ? () => { setEveningDraft(toPickerTime(minutesToTime(eveningCutoff))); setEveningModalOpen(true) } : undefined}
                        routinesHref={isRoutine ? '/routines' : undefined}
                      />
                    )}
                  </div>}
                </div>
              )
            })}

            {/* ── Right now — focus + breathe, active tools for the present moment ── */}
            {isViewingToday && <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '22px 0 10px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>right now</span>
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
              </div>
              {!isNight && <FocusTimer />}
              <Link href="/breathe" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 18, padding: '13px 18px', textDecoration: 'none', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(var(--pc),0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="rgba(var(--pc),0.9)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M14.83 14.83A2.5 2.5 0 1 0 16.5 12H2"/><path d="M9.59 19.41A2 2 0 1 0 11 16H2"/></svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>breathe</div>
                    <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1 }}>box · 4-7-8 · physiological sigh</div>
                  </div>
                </div>
                <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </Link>
            </>}

            {/* Generate my day — only on today */}
            {isViewingToday && <div style={{ marginTop: 8, marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 10px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>generate my day</span>
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
              </div>

              {generating ? (
                <div style={{ background: 'linear-gradient(135deg, rgba(var(--bc),0.2), rgba(var(--pc),0.12))', borderRadius: 16, padding: '28px 20px', textAlign: 'center' }}>
                  <style>{`@keyframes sparkle-pulse { 0%,100%{opacity:0.5;transform:scale(0.9) rotate(-10deg)} 50%{opacity:1;transform:scale(1.1) rotate(10deg)} }`}</style>
                  <Sparkles size={26} color="var(--rose)" style={{ display: 'block', margin: '0 auto 12px', animation: 'sparkle-pulse 1.6s ease-in-out infinite' }} />
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: 0 }}>
                    crafting your schedule...
                  </p>
                </div>
              ) : (
                <>
                  <textarea value={genDesc} onChange={e => setGenDesc(e.target.value)} placeholder="describe your day... e.g. I need to study 9–12, pick up Matt at 7, low energy afternoon, therapy at 3pm" rows={3} autoCapitalize="none" enterKeyHint="send" style={{ width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', fontSize: 16, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', marginBottom: 8 }} />
                  <button onClick={generateSchedule} disabled={!genDesc.trim()} style={{ width: '100%', padding: '13px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, cursor: !genDesc.trim() ? 'not-allowed' : 'pointer', opacity: !genDesc.trim() ? 0.55 : 1, transition: 'opacity 0.2s' }}>
                    generate my schedule
                  </button>
                </>
              )}
            </div>}

              </>
            )}

          </div>
        </main>
      </div>
      <BottomNav />

      {/* ── Global floating add button ── */}
      {isViewingToday && !isReadOnly && (
        <button
          onClick={() => {
            const now = new Date()
            const t = now.getHours() * 60 + now.getMinutes()
            setModal({ type: 'add-card', prefillTime: toPickerTime(minutesToTime(t)) || undefined })
          }}
          style={{
            position: 'fixed',
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)',
            left: '50%', transform: 'translateX(-50%)',
            zIndex: 50,
            display: 'flex', alignItems: 'center', gap: 7,
            background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
            color: 'white', border: 'none', borderRadius: 30,
            padding: '10px 20px',
            fontFamily: 'DM Sans,sans-serif', fontSize: 13, fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 4px 18px rgba(var(--rc),0.32)',
            whiteSpace: 'nowrap',
          }}
        >
          <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          add task
        </button>
      )}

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

      <Toast message={toast} />
    </>
  )
}
