'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import IconBubble from '@/components/ui/IconBubble'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import { tryCreateClient } from '@/lib/supabase'
import { getMondayOfWeek, localDateStr } from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSparkle, SparkleParticles } from '@/components/ui/Sparkle'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'

// ── Types ─────────────────────────────────────────────────────────────────────

export type GrowStage    = 'exploring' | 'learning' | 'practicing' | 'done'
export type GrowCategory = 'work' | 'personal' | 'health' | 'creative' | 'other'
type ReadType   = 'book' | 'article' | 'course' | 'podcast'
type ReadStatus = 'want' | 'reading' | 'done'

interface Milestone {
  id: string
  label: string
  done: boolean
}

interface GrowItem {
  id: string
  iconIdx: number
  label: string
  note: string
  stage?: GrowStage
  category?: GrowCategory
  dueDate?: string        // YYYY-MM-DD, intentions only
  milestones?: Milestone[] // intentions only
}

interface Win {
  id: string
  text: string
  date?: string  // YYYY-MM-DD
}

interface ReadingItem {
  id: string
  title: string
  readType: ReadType
  status: ReadStatus
  note?: string
}

// ── Style maps ────────────────────────────────────────────────────────────────

const STAGE_STYLE: Record<GrowStage, { bg: string; color: string; label: string; next: GrowStage }> = {
  exploring:  { bg: 'rgba(var(--pc),0.28)', color: 'rgba(108,78,138,0.78)', label: 'exploring',  next: 'learning'   },
  learning:   { bg: 'rgba(200,168,112,0.35)', color: '#987020',               label: 'learning',   next: 'practicing' },
  practicing: { bg: 'rgba(var(--bc),0.32)', color: 'rgba(var(--rc),0.9)', label: 'practicing', next: 'done'       },
  done:       { bg: 'rgba(61,40,48,0.08)',    color: 'var(--soft)',           label: 'done',       next: 'exploring'  },
}

const CATEGORY_STYLE: Record<GrowCategory, { color: string; bg: string; label: string }> = {
  work:     { color: 'rgba(108,78,138,0.78)', bg: 'rgba(var(--pc),0.25)', label: 'work'     },
  personal: { color: '#b85868',               bg: 'rgba(var(--bc),0.4)',  label: 'personal' },
  health:   { color: 'rgba(var(--rc),0.9)', bg: 'rgba(var(--bc),0.25)', label: 'health'   },
  creative: { color: '#987020',               bg: 'rgba(200,168,112,0.3)',  label: 'creative' },
  other:    { color: 'var(--soft)',           bg: 'rgba(61,40,48,0.06)',    label: 'other'    },
}

const READ_STATUS_STYLE: Record<ReadStatus, { label: string; color: string; bg: string; next: ReadStatus }> = {
  want:    { label: 'want to read', color: 'var(--soft)',               bg: 'rgba(61,40,48,0.06)',    next: 'reading' },
  reading: { label: 'reading',      color: '#987020',                   bg: 'rgba(200,168,112,0.3)',  next: 'done'    },
  done:    { label: 'done',         color: 'rgba(var(--rc),0.9)',     bg: 'rgba(var(--bc),0.25)', next: 'want'    },
}

const READ_TYPE_STYLE: Record<ReadType, { label: string; color: string }> = {
  book:    { label: 'book',    color: 'rgba(108,78,138,0.78)' },
  article: { label: 'article', color: '#b85868'               },
  course:  { label: 'course',  color: '#987020'               },
  podcast: { label: 'podcast', color: 'rgba(var(--rc),0.9)' },
}

// ── Week helpers ──────────────────────────────────────────────────────────────

function getMondayOfDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d)
  mon.setDate(d.getDate() + diff)
  return `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`
}

function formatWeekLabel(mondayStr: string): string {
  const d = new Date(mondayStr + 'T00:00:00')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `week of ${months[d.getMonth()]} ${d.getDate()}`
}

function groupWinsByWeek(winsList: Win[]): { label: string; wins: Win[] }[] {
  const groups = new Map<string, Win[]>()
  for (const w of [...winsList].reverse()) {
    const key = w.date ? getMondayOfDate(w.date) : 'undated'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(w)
  }
  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, ws]) => ({ label: key === 'undated' ? 'earlier' : formatWeekLabel(key), wins: ws }))
}

// ── Weekly prompts ────────────────────────────────────────────────────────────

const GROW_PROMPTS = [
  "What's one thing you've learned about yourself this month?",
  "What skill have you been putting off developing?",
  "What would you attempt if you knew you couldn't fail?",
  "Where did you grow the most this week — and why?",
  "What old belief is it time to let go of?",
  "What would your future self thank you for doing today?",
  "What's one thing you're consistently avoiding?",
  "Who do you admire, and what quality of theirs are you cultivating?",
  "What does your ideal day look like, and how close are you living it?",
  "What's the gap between who you are and who you want to be?",
  "What are you most curious about right now?",
  "What habit, if kept for a year, would change your life the most?",
  "What's something you've been meaning to start but haven't?",
  "How have you shown up for yourself this week?",
  "What does 'enough' look like for you right now?",
  "What are you learning that excites you most?",
  "Where are you spending energy that doesn't align with your goals?",
  "What would you tell your past self from six months ago?",
  "What's one relationship you want to invest more in?",
  "If this were the last week of the year, what would you want to have done?",
]

function getCurrentPrompt(): { prompt: string; weekKey: string } {
  const monday = getMondayOfWeek()
  const seed   = parseInt(monday.replace(/-/g, ''), 10)
  return { prompt: GROW_PROMPTS[seed % GROW_PROMPTS.length], weekKey: `prompt_${monday}` }
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_LEARN: GrowItem[] = [
  { id: 'l1', iconIdx: 22, label: 'Next.js',       note: 'building Haven — app router, Supabase, Tailwind', stage: 'practicing', category: 'work' },
  { id: 'l2', iconIdx: 5,  label: 'Groovy & Java',  note: 'integration patterns, ETL, connector code',       stage: 'learning',   category: 'work' },
]

const DEFAULT_WINS: Win[] = [
  { id: 'w1', text: 'scored 9.5/10 on the mock interview',          date: getMondayOfWeek() },
  { id: 'w2', text: 'showed up every day this week even when tired', date: getMondayOfWeek() },
]

const DEFAULT_INTENTS: GrowItem[] = [
  { id: 'i1', iconIdx: 2, label: 'take care of myself first', note: 'rest, eat well, move — these come before everything else', milestones: [] },
  { id: 'i2', iconIdx: 1, label: 'keep building',             note: 'Haven, Next.js, growing as a developer — one step at a time', milestones: [] },
]

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

// ── Helpers ───────────────────────────────────────────────────────────────────

function dueDateLabel(dueDate: string): { text: string; overdue: boolean } {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const due   = new Date(dueDate + 'T00:00:00')
  const diff  = Math.round((due.getTime() - today.getTime()) / 86400000)
  if (diff === 0) return { text: 'due today', overdue: false }
  if (diff < 0)   return { text: `${Math.abs(diff)}d overdue`, overdue: true }
  if (diff <= 7)  return { text: `in ${diff}d`, overdue: false }
  return { text: `in ${Math.ceil(diff / 7)}w`, overdue: false }
}

// ── Milestone card ────────────────────────────────────────────────────────────

const STREAK_MILESTONES = [7, 14, 30, 60, 100]

function MilestoneCard({ habit, onDismiss }: { habit: { id: string; name: string; streak: number }; onDismiss: () => void }) {
  const milestone = STREAK_MILESTONES.find(m => habit.streak === m)
  if (!milestone) return null
  const labels: Record<number, string> = { 7: 'one week', 14: 'two weeks', 30: 'one month', 60: 'two months', 100: '100 days' }
  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(var(--bc),0.4), rgba(var(--mc),0.2))',
      border: '1px solid rgba(var(--rc),0.2)',
      borderRadius: 18, padding: '14px 18px',
      display: 'flex', alignItems: 'center', gap: 12,
      marginBottom: 8, position: 'relative',
    }}>
      <div style={{ width: 40, height: 40, borderRadius: 14, background: 'rgba(var(--rc),0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="var(--rose)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>
        </svg>
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.3px' }}>{labels[milestone]} streak</div>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', marginTop: 2 }}>{habit.name}</div>
      </div>
      <button onClick={onDismiss} style={{ width: 24, height: 24, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  )
}

// ── Illustrated empty state ────────────────────────────────────────────────────

function EmptyState({ message, sub }: { message: string; sub?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 16px', opacity: 0.7 }}>
      <svg width={56} height={64} viewBox="0 0 56 64" fill="none" style={{ marginBottom: 12, color: 'var(--soft)' }}>
        {/* Stem */}
        <path d="M28 60 Q26 40 28 20 Q30 10 28 2" stroke="currentColor" strokeWidth="1.2" fill="none" opacity="0.5"/>
        {/* Left leaf */}
        <path d="M28 40 Q16 32 18 44 Q24 48 28 40Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.6"/>
        {/* Right leaf */}
        <path d="M28 28 Q40 20 38 32 Q32 36 28 28Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.6"/>
        {/* Small top leaf */}
        <path d="M28 14 Q36 8 34 18 Q30 20 28 14Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.5"/>
        {/* Ground dots */}
        <circle cx="22" cy="62" r="1.5" fill="currentColor" opacity="0.25"/>
        <circle cx="28" cy="63" r="2" fill="currentColor" opacity="0.2"/>
        <circle cx="34" cy="62" r="1.5" fill="currentColor" opacity="0.25"/>
      </svg>
      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', margin: 0, textAlign: 'center' }}>{message}</p>
      {sub && <p style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.6, marginTop: 6, textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>{sub}</p>}
    </div>
  )
}

// ── Shared small UI ───────────────────────────────────────────────────────────

function EditToggle({ editing, onToggle }: { editing: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} style={{ background: editing ? 'rgba(var(--rc),0.08)' : 'none', border: `1px solid ${editing ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editing ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s' }}>
      {editing ? 'done' : 'edit'}
    </button>
  )
}

function DashedAddBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ width: '100%', padding: 9, borderRadius: 12, border: '1.5px dashed rgba(var(--rc),0.18)', background: 'transparent', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', marginBottom: 8 }}>
      {label}
    </button>
  )
}

function Chip({ label, bg, color, onClick }: { label: string; bg: string; color: string; onClick?: () => void }) {
  return (
    <span onClick={onClick} style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.6px', textTransform: 'uppercase', background: bg, color, padding: '2px 7px', borderRadius: 6, cursor: onClick ? 'pointer' : 'default', userSelect: 'none', transition: onClick ? 'opacity 0.15s' : undefined, flexShrink: 0 }}>
      {label}
    </span>
  )
}

function ModalField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  )
}

const fieldStyle: React.CSSProperties = {
  width: '100%', background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)',
  borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
  fontFamily: 'DM Sans, sans-serif',
}

function PillSelect<T extends string>({ options, value, onChange, getLabel }: {
  options: T[]; value: T; onChange: (v: T) => void; getLabel: (v: T) => string
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map(o => (
        <button key={o} type="button" onClick={() => onChange(o)} style={{
          padding: '6px 12px', borderRadius: 10, cursor: 'pointer',
          border: `1.5px solid ${o === value ? 'var(--rose)' : 'var(--line)'}`,
          background: o === value ? 'rgba(var(--bc),0.4)' : 'var(--field)',
          fontSize: 11, fontWeight: 500, color: o === value ? 'var(--plum)' : 'var(--soft)',
          fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
        }}>
          {getLabel(o)}
        </button>
      ))}
    </div>
  )
}

// ── Learn item row ────────────────────────────────────────────────────────────

function LearnItemRow({ item, editing, onEdit, onDelete, onToggleDone }: {
  item: GrowItem; editing: boolean
  onEdit: () => void; onDelete: () => void; onToggleDone: () => void
}) {
  const done      = (item.stage ?? 'exploring') === 'done'
  const category  = item.category ?? 'other'
  const { sparkleKey, trigger } = useSparkle()
  const [completing, setCompleting] = useState(false)
  const [blooming,   setBlooming]   = useState(false)

  function handleComplete() {
    if (done || completing) return
    trigger()
    setCompleting(true)
    setBlooming(true)
    setTimeout(() => setBlooming(false), 500)
    onToggleDone()
  }

  const showDoneState = done || completing

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 14, padding: '12px 14px', marginBottom: 6, opacity: done ? 0.55 : 1, transition: 'opacity 0.3s' }}>
      <div style={{ flexShrink: 0 }}><IconBubble iconIdx={item.iconIdx} size={28} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: done ? 'var(--soft)' : 'var(--plum)', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
          {item.label}
        </div>
        {item.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, lineHeight: 1.4 }}>{item.note}</div>}
        <div style={{ display: 'flex', gap: 5, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip label={CATEGORY_STYLE[category].label} bg={CATEGORY_STYLE[category].bg} color={CATEGORY_STYLE[category].color} />
        </div>
      </div>
      {editing ? (
        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      ) : (
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <style>{`@keyframes bloomRipple { 0% { transform: scale(0.8); opacity: 0.8; } 50% { transform: scale(1.4); opacity: 0.3; } 100% { transform: scale(2.0); opacity: 0; } }`}</style>
          <button
            onClick={handleComplete}
            disabled={showDoneState}
            style={{
              padding: '5px 10px', borderRadius: 10, cursor: showDoneState ? 'default' : 'pointer',
              border: `1.5px solid ${showDoneState ? 'rgba(var(--rc),0.6)' : 'rgba(var(--rc),0.22)'}`,
              background: showDoneState ? 'rgba(var(--bc),0.32)' : 'transparent',
              fontSize: 10, fontWeight: 600, letterSpacing: '0.4px',
              color: showDoneState ? 'rgba(var(--rc),0.9)' : 'var(--soft)',
              fontFamily: 'DM Sans, sans-serif',
              display: 'flex', alignItems: 'center', gap: 4,
              transition: 'all 0.25s',
            }}
          >
            {showDoneState && (
              <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <polyline points="2,6 5,9 10,3"/>
              </svg>
            )}
            {showDoneState ? 'done' : 'complete'}
          </button>
          {blooming && (
            <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(var(--rc),0.25)', animation: 'bloomRipple 0.5s ease-out forwards', pointerEvents: 'none' }} />
          )}
          <SparkleParticles sparkleKey={sparkleKey} />
        </div>
      )}
    </div>
  )
}

// ── Intention row with milestones ─────────────────────────────────────────────

function IntentionRow({ item, editing, onEdit, onDelete, onToggleMilestone, onAddMilestone, onDeleteMilestone }: {
  item: GrowItem; editing: boolean
  onEdit: () => void; onDelete: () => void
  onToggleMilestone: (mId: string) => void
  onAddMilestone: (label: string) => void
  onDeleteMilestone: (mId: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [adding, setAdding]     = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const milestones  = item.milestones ?? []
  const doneCount   = milestones.filter(m => m.done).length
  const allDone     = milestones.length > 0 && doneCount === milestones.length

  function submitMilestone() {
    if (!newLabel.trim()) return
    onAddMilestone(newLabel.trim())
    setNewLabel('')
    setAdding(false)
  }

  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 14, padding: '12px 14px', marginBottom: 6 }}>

      {/* Main row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ marginTop: 1, flexShrink: 0 }}><IconBubble iconIdx={item.iconIdx} size={28} /></div>

        <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setExpanded(e => !e)}>
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3 }}>{item.label}</div>
          {item.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, lineHeight: 1.4 }}>{item.note}</div>}
          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {item.dueDate && (() => {
              const { text, overdue } = dueDateLabel(item.dueDate)
              return <span style={{ fontSize: 10, color: overdue ? 'var(--rose)' : 'var(--soft)', letterSpacing: '0.3px' }}>→ {text}</span>
            })()}
            {milestones.length > 0 && (
              <span style={{ fontSize: 10, fontWeight: 600, color: allDone ? 'rgba(var(--rc),0.9)' : 'var(--soft)' }}>
                {doneCount}/{milestones.length} steps
              </span>
            )}
            <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" style={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', marginLeft: 'auto', flexShrink: 0 }}>
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>
        </div>

        {editing && (
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        )}
      </div>

      {/* Milestones panel */}
      {expanded && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(var(--rc),0.1)' }}>
          {milestones.map(m => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
              <button
                onClick={() => onToggleMilestone(m.id)}
                style={{ width: 16, height: 16, borderRadius: 5, flexShrink: 0, border: m.done ? 'none' : '1.5px solid rgba(var(--rc),0.35)', background: m.done ? 'rgba(var(--rc),0.75)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}
              >
                {m.done && (
                  <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                )}
              </button>
              <span style={{ fontSize: 12, color: m.done ? 'var(--soft)' : 'var(--plum)', textDecoration: m.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)', flex: 1, lineHeight: 1.4 }}>
                {m.label}
              </span>
              {editing && (
                <button onClick={() => onDeleteMilestone(m.id)} style={{ background: 'none', border: 'none', color: 'rgba(var(--rc),0.4)', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center' }}>
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              )}
            </div>
          ))}

          {adding ? (
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <input
                autoFocus
                value={newLabel}
                onChange={e => setNewLabel(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') submitMilestone(); if (e.key === 'Escape') { setAdding(false); setNewLabel('') } }}
                placeholder="step..."
                autoCapitalize="none" enterKeyHint="done"
                style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '5px 10px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
              />
              <button onClick={submitMilestone} style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(var(--rc),0.4))', color: 'var(--mauve)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>add</button>
              <button onClick={() => { setAdding(false); setNewLabel('') }} style={{ padding: '5px 8px', borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>✕</button>
            </div>
          ) : (
            <button onClick={() => setAdding(true)} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', padding: '5px 0', fontFamily: 'DM Sans, sans-serif', marginTop: 2 }}>
              <span style={{ fontSize: 15, lineHeight: 1, color: 'rgba(var(--rc),0.5)' }}>+</span> add step
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Reading item row ──────────────────────────────────────────────────────────

function ReadingItemRow({ item, editing, onEdit, onDelete, onAdvanceStatus }: {
  item: ReadingItem; editing: boolean
  onEdit: () => void; onDelete: () => void; onAdvanceStatus: () => void
}) {
  const statusStyle = READ_STATUS_STYLE[item.status]
  const typeStyle   = READ_TYPE_STYLE[item.readType]

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 14, padding: '12px 14px', marginBottom: 6 }}>
      <div style={{ width: 7, height: 7, borderRadius: '50%', background: typeStyle.color, flexShrink: 0, marginTop: 6, opacity: 0.7 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: item.status === 'done' ? 'var(--soft)' : 'var(--plum)', lineHeight: 1.3, textDecoration: item.status === 'done' ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
          {item.title}
        </div>
        {item.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, lineHeight: 1.4 }}>{item.note}</div>}
        <div style={{ display: 'flex', gap: 5, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: typeStyle.color, opacity: 0.8 }}>{typeStyle.label}</span>
          <Chip label={statusStyle.label} bg={statusStyle.bg} color={statusStyle.color} onClick={onAdvanceStatus} />
        </div>
      </div>
      {editing && (
        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}
    </div>
  )
}

// ── Win row ───────────────────────────────────────────────────────────────────

// ── Win timeline ──────────────────────────────────────────────────────────────

function WinGroup({ wins, editing, onDelete }: {
  wins: Win[]; editing: boolean; onDelete: (id: string) => void
}) {
  return (
    <div style={{ position: 'relative' }}>
      <div style={{
        position: 'absolute', left: 5, top: 8, bottom: 8, width: 1,
        background: 'linear-gradient(180deg, rgba(var(--rc),0.22) 0%, rgba(var(--rc),0.04) 100%)',
        pointerEvents: 'none',
      }} />
      {wins.map((win, i) => (
        <div
          key={win.id}
          style={{
            display: 'flex', gap: 12, alignItems: 'flex-start',
            marginBottom: i < wins.length - 1 ? 8 : 0,
            animation: 'dotSlideIn 0.28s ease both',
            animationDelay: `${i * 0.05}s`,
          }}
        >
          <div style={{
            width: 11, height: 11, borderRadius: '50%', flexShrink: 0,
            background: 'var(--rose)', marginTop: 5, position: 'relative', zIndex: 1,
            boxShadow: '0 0 0 3px var(--surface)',
          }} />
          <div style={{
            flex: 1, padding: '9px 12px', borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(var(--bc),0.12), rgba(200,168,112,0.07))',
            border: '1px solid rgba(var(--rc),0.1)',
            display: 'flex', alignItems: 'flex-start', gap: 8,
          }}>
            <span style={{ fontSize: 13, color: 'var(--plum)', flex: 1, lineHeight: 1.4 }}>{win.text}</span>
            {editing && (
              <button onClick={() => onDelete(win.id)} style={{
                background: 'none', border: 'none', color: 'rgba(var(--rc),0.35)',
                cursor: 'pointer', padding: 0, flexShrink: 0, display: 'flex',
              }}>
                <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Growth summary card ───────────────────────────────────────────────────────

function GrowthSummaryCard({ habitsDone, habitsTotal, winsCount, intentsCount }: {
  habitsDone: number; habitsTotal: number; winsCount: number; intentsCount: number
}) {
  const stats = [
    { value: habitsTotal > 0 ? `${habitsDone}/${habitsTotal}` : '—', label: 'habits today',   ratio: habitsTotal > 0 ? habitsDone / habitsTotal : 0,   color: 'var(--rose)' },
    { value: `${winsCount}`,   label: 'wins this week', ratio: Math.min(winsCount / 5, 1),                         color: 'rgba(200,168,112,0.9)' },
    { value: `${intentsCount}`, label: 'intentions',    ratio: intentsCount > 0 ? Math.min(intentsCount / 3, 1) : 0, color: 'rgba(108,78,138,0.72)' },
  ]

  return (
    <div style={{
      display: 'flex', background: 'var(--glass)', backdropFilter: 'blur(12px)',
      borderRadius: 20, padding: '15px 18px', marginBottom: 18,
      position: 'relative', overflow: 'hidden',
    }}>
      {/* Decorative sprout */}
      <div style={{ position: 'absolute', right: 18, top: 12, opacity: 0.07, pointerEvents: 'none' }}>
        <svg width={48} height={56} viewBox="0 0 56 64" fill="none" color="var(--plum)">
          <path d="M28 60 Q26 40 28 20 Q30 10 28 2" stroke="currentColor" strokeWidth="1.5" fill="none"/>
          <path d="M28 40 Q14 30 16 44 Q22 50 28 40Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
          <path d="M28 26 Q42 18 40 32 Q34 36 28 26Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
          <path d="M28 13 Q38 6 36 18 Q31 21 28 13Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
        </svg>
      </div>
      {stats.map((s, i) => (
        <div key={s.label} style={{
          flex: 1,
          paddingRight: i < 2 ? 14 : 0,
          paddingLeft: i > 0 ? 14 : 0,
          borderRight: i < 2 ? '1px solid rgba(var(--rc),0.08)' : 'none',
        }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)', lineHeight: 1 }}>
            {s.value}
          </div>
          <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6, fontFamily: 'DM Sans, sans-serif', marginTop: 4, letterSpacing: '0.3px' }}>
            {s.label}
          </div>
          <div style={{ marginTop: 8, height: 2, borderRadius: 2, background: 'rgba(var(--rc),0.08)', overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 2, background: s.color,
              width: `${s.ratio * 100}%`,
              transition: 'width 0.65s cubic-bezier(0.4,0,0.2,1)',
            }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Habits today bar ──────────────────────────────────────────────────────────

function HabitsTodayBar({ habits, habitComps }: {
  habits: Habit[]
  habitComps: { habit_id: string; date: string; count: number }[]
}) {
  const today = localDateStr()
  const doneCount = habits.filter(h =>
    (habitComps.find(c => c.habit_id === h.id && c.date === today)?.count ?? 0) >= h.target
  ).length
  const allDone = doneCount === habits.length && habits.length > 0

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
      <span style={{
        fontSize: 11, fontWeight: 600, fontFamily: 'DM Sans, sans-serif',
        color: allDone ? 'var(--rose)' : 'var(--soft)',
        flexShrink: 0, minWidth: 36, transition: 'color 0.3s',
      }}>
        {doneCount}/{habits.length}
      </span>
      <div style={{ flex: 1, display: 'flex', gap: 3, alignItems: 'center' }}>
        {habits.map(h => {
          const done = (habitComps.find(c => c.habit_id === h.id && c.date === today)?.count ?? 0) >= h.target
          return (
            <div key={h.id} style={{
              flex: 1, height: 4, borderRadius: 2,
              background: done ? 'var(--rose)' : 'rgba(var(--rc),0.12)',
              transition: 'background 0.35s ease',
            }} />
          )
        })}
      </div>
      {allDone && (
        <span style={{
          fontSize: 9, fontWeight: 700, color: 'var(--rose)',
          letterSpacing: '0.4px', fontFamily: 'DM Sans, sans-serif', flexShrink: 0,
          animation: 'dotSlideIn 0.3s ease',
        }}>
          ✦ all done
        </span>
      )}
    </div>
  )
}

// ── Habit ring icon ───────────────────────────────────────────────────────────

function HabitRingIcon({ habit, done, streak, onToggle, hasSparkle, sparkleKey }: {
  habit: Habit; done: boolean; streak: number; onToggle: () => void
  hasSparkle: boolean; sparkleKey: number
}) {
  const SIZE = 44, R = 17
  const CIRC = 2 * Math.PI * R
  const ringColor = streak >= 30 ? 'rgba(200,168,112,0.88)' : streak >= 7 ? 'var(--rose)' : 'rgba(var(--rc),0.45)'
  const ic = ICONS[habit.icon_idx] ?? ICONS[0]

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        onClick={onToggle}
        style={{ width: SIZE, height: SIZE, background: 'none', border: 'none', cursor: 'pointer', padding: 0, position: 'relative', display: 'block' }}
      >
        {/* Ring arc */}
        <svg
          width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}
          style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}
        >
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(var(--rc),0.1)" strokeWidth={2.5} />
          <circle
            cx={SIZE / 2} cy={SIZE / 2} r={R}
            fill="none" stroke={ringColor} strokeWidth={2.5}
            strokeDasharray={CIRC}
            strokeDashoffset={done ? 0 : CIRC}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.45s cubic-bezier(0.4,0,0.2,1), stroke 0.3s ease' }}
          />
        </svg>
        {/* Icon bubble — always show brand color, fade when not yet done */}
        <div style={{
          position: 'absolute', inset: 6, borderRadius: '50%',
          background: ic.bg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: done ? 1 : 0.55,
          transition: 'opacity 0.3s ease',
        }}>
          <svg
            viewBox="0 0 24 24" width={13} height={13} fill="none"
            stroke={ic.stroke}
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
            dangerouslySetInnerHTML={{ __html: ic.path }}
            style={{ transition: 'opacity 0.3s' }}
          />
        </div>
      </button>
      {hasSparkle && <SparkleParticles sparkleKey={sparkleKey} />}
    </div>
  )
}


// ── Habit types & helpers ─────────────────────────────────────────────────────

interface Habit {
  id: string
  name: string
  icon_idx: number
  frequency: 'daily' | 'weekly'
  target: number
  sort_order: number
  why?: string | null
  mvp?: string | null
  days_of_week?: number[] | null
  time_of_day?: 'morning' | 'afternoon' | 'evening' | 'anytime' | null
}

type HabitModalState = { type: 'add' } | { type: 'edit'; habit: Habit }

function calcStreak(habitId: string, target: number, comps: { habit_id: string; date: string; count: number }[]): number {
  const doneSet = new Set(comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date))
  const today = localDateStr()
  let streak = 0
  const d = new Date(today + 'T12:00:00')
  for (let i = 0; i < 365; i++) {
    const ds = d.toISOString().split('T')[0]
    if (!doneSet.has(ds)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

function calcBestStreak(habitId: string, target: number, comps: { habit_id: string; date: string; count: number }[]): number {
  const dates = comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date).sort()
  if (!dates.length) return 0
  let best = 1, cur = 1
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1] + 'T12:00:00')
    const curr = new Date(dates[i] + 'T12:00:00')
    const diff = Math.round((curr.getTime() - prev.getTime()) / 86400000)
    if (diff === 1) { cur++; if (cur > best) best = cur } else { cur = 1 }
  }
  return best
}

function AllHabitsHeatmap({ habits, comps }: {
  habits: Habit[]
  comps: { habit_id: string; date: string; count: number }[]
}) {
  const [show, setShow] = useState(false)
  const today = localDateStr()
  const now = new Date(today + 'T12:00:00')
  const year = now.getFullYear()
  const month = now.getMonth()

  // Build calendar grid for current month (Mon-based, offset padding)
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDow = new Date(year, month, 1).getDay()
  const offset = firstDow === 0 ? 6 : firstDow - 1  // Mon=0 … Sun=6
  const cells: (number | null)[] = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)
  const rows: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7))

  const monthLabel = now.toLocaleDateString('en', { month: 'long', year: 'numeric' })
  const todayDay = now.getDate()
  const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const last30Start = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split('T')[0] })()

  if (!habits.length) return null

  return (
    <div style={{ marginBottom: 14 }}>
      <button
        onClick={() => setShow(s => !s)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: show ? 'var(--glass)' : 'transparent',
          backdropFilter: show ? 'blur(12px)' : 'none',
          border: '1px solid rgba(var(--rc),0.1)',
          borderRadius: show ? '14px 14px 0 0' : 14,
          padding: '9px 14px', cursor: 'pointer',
        }}
      >
        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
          this month
        </span>
        <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round"
          style={{ transition: 'transform 0.2s', transform: show ? 'rotate(180deg)' : 'none', flexShrink: 0 }}>
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      {show && (
        <div style={{
          background: 'var(--glass)', backdropFilter: 'blur(12px)',
          border: '1px solid rgba(var(--rc),0.1)', borderTop: 'none',
          borderRadius: '0 0 14px 14px', padding: '14px',
        }}>
          {/* Month name */}
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', opacity: 0.6, marginBottom: 10, fontFamily: 'DM Sans, sans-serif' }}>
            {monthLabel}
          </div>

          {/* Shared day-of-week header */}
          <div style={{ display: 'flex', gap: 3, marginBottom: 6, paddingLeft: 52, paddingRight: 40 }}>
            {DOW.map((l, i) => (
              <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 9, fontWeight: 600, color: 'var(--soft)', opacity: 0.4, fontFamily: 'DM Sans, sans-serif' }}>
                {l}
              </div>
            ))}
          </div>

          {/* One calendar row per habit */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {habits.map(habit => {
              const ic = ICONS[habit.icon_idx ?? 0] ?? ICONS[0]
              const doneSet = new Set(comps.filter(c => c.habit_id === habit.id && c.count >= habit.target).map(c => c.date))
              const streak = calcStreak(habit.id, habit.target, comps)
              const doneThisMonth = Array.from(doneSet).filter(d => d.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)).length
              const rate30 = Math.round(comps.filter(c => c.habit_id === habit.id && c.count >= habit.target && c.date >= last30Start).length / 30 * 100)

              return (
                <div key={habit.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <div style={{ width: 46, flexShrink: 0, fontSize: 10, fontWeight: 500, color: 'var(--plum)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'DM Sans, sans-serif' }}>
                      {habit.name}
                    </div>
                    <div style={{ flex: 1 }} />
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {streak > 0 && (
                        <span style={{ fontSize: 9, fontWeight: 600, color: streak >= 30 ? 'rgba(200,168,112,0.9)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
                          ✦ {streak}d
                        </span>
                      )}
                      <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.5, fontFamily: 'DM Sans, sans-serif' }}>
                        {doneThisMonth}/{daysInMonth}
                      </span>
                    </div>
                  </div>

                  {/* Calendar grid */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {rows.map((row, ri) => (
                      <div key={ri} style={{ display: 'flex', gap: 3 }}>
                        {row.map((day, di) => {
                          if (day === null) {
                            return <div key={di} style={{ flex: 1, height: 14 }} />
                          }
                          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                          const done = doneSet.has(dateStr)
                          const future = dateStr > today
                          const isToday = day === todayDay
                          return (
                            <div key={di} style={{
                              flex: 1, height: 14, borderRadius: 4,
                              background: future
                                ? 'rgba(var(--rc),0.04)'
                                : done
                                  ? ic.stroke
                                  : 'rgba(var(--rc),0.09)',
                              opacity: future ? 0.4 : 1,
                              boxShadow: isToday ? `0 0 0 2px rgba(var(--rc),0.35)` : 'none',
                              transition: 'background 0.2s',
                              position: 'relative',
                            }}>
                              {isToday && (
                                <div style={{
                                  position: 'absolute', bottom: 2, left: '50%', transform: 'translateX(-50%)',
                                  width: 3, height: 3, borderRadius: '50%',
                                  background: done ? 'rgba(255,255,255,0.6)' : 'rgba(var(--rc),0.5)',
                                }} />
                              )}
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.3, marginTop: 12, fontFamily: 'DM Sans, sans-serif' }}>
            colored = done · faint = missed or upcoming
          </div>
        </div>
      )}
    </div>
  )
}

function HabitAddEditModal({ modal, onClose, onSave, onDelete }: {
  modal: HabitModalState
  onClose: () => void
  onSave: (data: Omit<Habit, 'id' | 'sort_order'> & { id?: string }) => void
  onDelete: (id: string) => void
}) {
  const ex = modal.type === 'edit' ? modal.habit : null
  const [name,       setName]       = useState(ex?.name ?? '')
  const [iconIdx,    setIconIdx]    = useState(ex?.icon_idx ?? 0)
  const [why,        setWhy]        = useState(ex?.why ?? '')
  const [mvp,        setMvp]        = useState(ex?.mvp ?? '')
  const [timeOfDay,  setTimeOfDay]  = useState<'morning' | 'afternoon' | 'evening' | 'anytime'>(
    (ex?.time_of_day as 'morning' | 'afternoon' | 'evening' | 'anytime' | null | undefined) ?? 'anytime'
  )
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    ex?.days_of_week && ex.days_of_week.length > 0
      ? ex.days_of_week
      : ex?.frequency === 'weekly'
        ? [1, 2, 3, 4, 5]  // weekdays as safe fallback for legacy weekly habits
        : [0, 1, 2, 3, 4, 5, 6]
  )
  const [err, setErr] = useState('')

  const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const DAY_VALS   = [1, 2, 3, 4, 5, 6, 0]

  function toggleDay(day: number) {
    setDaysOfWeek(prev =>
      prev.includes(day)
        ? prev.length > 1 ? prev.filter(d => d !== day) : prev
        : [...prev, day]
    )
  }

  const fs: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  return (
    <BottomModal
      title={ex ? 'edit habit' : 'new habit'}
      onClose={onClose}
      onSave={() => {
        if (!name.trim()) { setErr('name is required'); return }
        const allDays = daysOfWeek.length === 7
        onSave({
          ...(ex ? { id: ex.id } : {}),
          name: name.trim().toLowerCase(),
          icon_idx: iconIdx,
          frequency: allDays ? 'daily' : 'weekly',
          target: 1,
          why: why.trim() || null,
          mvp: mvp.trim() || null,
          days_of_week: allDays ? null : [...daysOfWeek].sort((a, b) => a - b),
          time_of_day: timeOfDay,
        })
      }}
      saveDisabled={!name.trim()}
    >
      {/* Icon */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>

      {/* Name */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>habit name *</div>
        <input
          value={name} onChange={e => { setName(e.target.value); setErr('') }}
          autoFocus={!ex} autoCapitalize="none" enterKeyHint="next" placeholder="e.g. drink water"
          style={{ ...fs, borderColor: err ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }}
        />
        {err && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{err}</div>}
      </div>

      {/* Why */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>why this habit?</div>
        <input
          value={why as string} onChange={e => setWhy(e.target.value)}
          autoCapitalize="none" enterKeyHint="next"
          placeholder="e.g. i feel better when i move"
          style={fs}
        />
      </div>

      {/* Minimum viable version */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 3 }}>minimum version</div>
        <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginBottom: 6 }}>the smallest version that still counts</div>
        <input
          value={mvp as string} onChange={e => setMvp(e.target.value)}
          autoCapitalize="none" enterKeyHint="next"
          placeholder="e.g. even 5 minutes counts"
          style={fs}
        />
      </div>

      {/* Days of week */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>which days</div>
        <div style={{ display: 'flex', gap: 5 }}>
          {DAY_LABELS.map((label, i) => {
            const day = DAY_VALS[i]
            const active = daysOfWeek.includes(day)
            return (
              <button key={day} type="button" onClick={() => toggleDay(day)} style={{
                flex: 1, height: 36, borderRadius: 8,
                border: `1.5px solid ${active ? 'var(--rose)' : 'var(--line)'}`,
                background: active ? 'rgba(var(--rc),0.12)' : 'transparent',
                fontSize: 10, fontWeight: active ? 700 : 400,
                color: active ? 'var(--rose)' : 'var(--soft)',
                cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
                transition: 'all 0.15s',
              }}>{label}</button>
            )
          })}
        </div>
        {daysOfWeek.length === 7 && (
          <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 5, opacity: 0.55 }}>every day</div>
        )}
      </div>

      {/* Time of day */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>time of day</div>
        <div style={{ display: 'flex', gap: 5 }}>
          {(['morning', 'afternoon', 'evening', 'anytime'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTimeOfDay(t)} style={{
              flex: 1, padding: '7px 0', borderRadius: 10,
              border: `1.5px solid ${timeOfDay === t ? 'var(--rose)' : 'var(--line)'}`,
              background: timeOfDay === t ? 'rgba(var(--rc),0.1)' : 'transparent',
              fontSize: 10, fontWeight: timeOfDay === t ? 700 : 400,
              color: timeOfDay === t ? 'var(--rose)' : 'var(--soft)',
              cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
            }}>{t}</button>
          ))}
        </div>
      </div>

      {ex && (
        <button
          onClick={() => onDelete(ex.id)}
          style={{ width: '100%', marginTop: 8, padding: '10px 0', borderRadius: 12, border: '1px solid rgba(var(--rc),0.2)', background: 'rgba(var(--rc),0.06)', fontSize: 13, color: 'var(--rose)', cursor: 'pointer', fontFamily: 'DM Sans,sans-serif' }}
        >
          delete habit
        </button>
      )}
    </BottomModal>
  )
}

// ── DB row shapes ─────────────────────────────────────────────────────────────

interface DbGrowRow { id: string; icon_idx: number; label: string; note: string; stage?: string; category?: string; due_date?: string; milestones?: unknown }
interface DbWinRow  { id: string; text: string; created_at?: string }
interface DbReadRow { id: string; title: string; read_type: string; status: string; note: string }

function rowToItem(r: DbGrowRow): GrowItem {
  return {
    id: r.id, iconIdx: r.icon_idx, label: r.label, note: r.note,
    stage:      (r.stage    as GrowStage    | undefined) ?? 'exploring',
    category:   (r.category as GrowCategory | undefined) ?? 'other',
    dueDate:    r.due_date ?? undefined,
    milestones: Array.isArray(r.milestones) ? (r.milestones as Milestone[]) : [],
  }
}

function rowToReading(r: DbReadRow): ReadingItem {
  return { id: r.id, title: r.title, readType: r.read_type as ReadType, status: r.status as ReadStatus, note: r.note || undefined }
}

// ── Modal type ────────────────────────────────────────────────────────────────

type GrowModal =
  | { type: 'add-learn' }
  | { type: 'edit-learn';  item: GrowItem }
  | { type: 'add-intent' }
  | { type: 'edit-intent'; item: GrowItem }
  | { type: 'add-win' }
  | { type: 'add-read' }
  | { type: 'edit-read';   item: ReadingItem }

// ── Main page ─────────────────────────────────────────────────────────────────

export default function GrowPage() {
  const [learn,   setLearn]   = useState<GrowItem[]>(DEFAULT_LEARN)
  const [wins,    setWins]    = useState<Win[]>(DEFAULT_WINS)
  const [intents, setIntents] = useState<GrowItem[]>(DEFAULT_INTENTS)
  const [reading,    setReading]    = useState<ReadingItem[]>([])
  const [readFilter, setReadFilter] = useState<ReadStatus>('reading')

  const [intentsOpen, setIntentsOpen] = useState(true)
  const [learnOpen,   setLearnOpen]   = useState(true)
  const [readOpen,    setReadOpen]    = useState(true)
  const [winsOpen,    setWinsOpen]    = useState(true)

  const [learnEditing,        setLearnEditing]        = useState(false)
  const [winsEditing,         setWinsEditing]         = useState(false)
  const [intentsEditing,      setIntentsEditing]      = useState(false)
  const [readEditing,         setReadEditing]         = useState(false)
  const [learnFilter,         setLearnFilter]         = useState<GrowCategory | 'all'>('all')
  const [showCompletedLearn,  setShowCompletedLearn]  = useState(false)
  const [showWinsHistory,     setShowWinsHistory]     = useState(false)

  // Modal state
  const [modal,       setModal]       = useState<GrowModal | null>(null)
  const [itemLabel,   setItemLabel]   = useState('')
  const [itemNote,    setItemNote]    = useState('')
  const [itemIcon,    setItemIcon]    = useState(0)
  const [itemCat,     setItemCat]     = useState<GrowCategory>('work')
  const [itemDue,     setItemDue]     = useState('')
  const [winText,     setWinText]     = useState('')
  const [readTitle,   setReadTitle]   = useState('')
  const [readType,    setReadType]    = useState<ReadType>('book')
  const [readStatus,  setReadStatus]  = useState<ReadStatus>('want')
  const [readNote,    setReadNote]    = useState('')

  const [loaded, setLoaded] = useState(false)
  const [dismissedMilestones, setDismissedMilestones] = useState<Set<string>>(new Set())
  const { toast, showToast } = useToast()

  // Habits
  const [habits,        setHabits]        = useState<Habit[]>([])
  const [habitComps,    setHabitComps]    = useState<{ habit_id: string; date: string; count: number }[]>([])
  const [habitModal,    setHabitModal]    = useState<HabitModalState | null>(null)
  const [sparkleHabitId, setSparkleHabitId] = useState<string | null>(null)
  const { sparkleKey, trigger: triggerSparkle } = useSparkle()

  const [currentMins] = useState(() => { const now = new Date(); return now.getHours() * 60 + now.getMinutes() })
  const isNight = currentMins < 360 || currentMins >= 1260

  const sbRef               = useRef<SupabaseClient | null>(null)
  const userIdRef           = useRef<string | null>(null)
  const weeklyIntentionsRef = useRef<Record<string, string>>({})
  const [weeklyIntention,   setWeeklyIntention] = useState('')
  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) return setLoaded(true)
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return setLoaded(true)
      sbRef.current = sb; userIdRef.current = user.id
      const heatmapStart = (() => { const d = new Date(); d.setDate(d.getDate() - 112); return d.toISOString().split('T')[0] })()
      const [{ data: items }, { data: winsData }, { data: readData }, { data: settingsData }, { data: habitsData }, { data: compsData }] = await Promise.all([
        sb.from('grow_items').select('id, type, icon_idx, label, note, stage, category, due_date, milestones').eq('user_id', user.id).order('created_at'),
        sb.from('wins').select('id, text, created_at').eq('user_id', user.id).order('created_at'),
        sb.from('reading_items').select('id, title, read_type, status, note').eq('user_id', user.id).order('created_at'),
        sb.from('user_settings').select('weekly_intentions').eq('user_id', user.id).maybeSingle(),
        sb.from('habits').select('*').eq('user_id', user.id).order('sort_order'),
        sb.from('habit_completions').select('habit_id,date,count').eq('user_id', user.id).gte('date', heatmapStart),
      ])
      if (habitsData) setHabits(habitsData as Habit[])
      if (compsData) setHabitComps(compsData as { habit_id: string; date: string; count: number }[])
      const learnRows  = (items ?? []).filter((r: { type: string } & DbGrowRow) => r.type === 'learn').map(rowToItem)
      const intentRows = (items ?? []).filter((r: { type: string } & DbGrowRow) => r.type === 'intent').map(rowToItem)
      if (learnRows.length === 0 && intentRows.length === 0) {
        const seeds = [
          ...DEFAULT_LEARN.map(x => ({ user_id: user.id, type: 'learn', icon_idx: x.iconIdx, label: x.label, note: x.note, stage: x.stage ?? 'exploring', category: x.category ?? 'other' })),
          ...DEFAULT_INTENTS.map(x => ({ user_id: user.id, type: 'intent', icon_idx: x.iconIdx, label: x.label, note: x.note, stage: 'exploring', category: 'other' })),
        ]
        const { data: seeded } = await sb.from('grow_items').insert(seeds).select('id, type, icon_idx, label, note, stage, category, due_date')
        if (seeded) {
          setLearn((seeded as ({ type: string } & DbGrowRow)[]).filter(r => r.type === 'learn').map(rowToItem))
          setIntents((seeded as ({ type: string } & DbGrowRow)[]).filter(r => r.type === 'intent').map(rowToItem))
        }
      } else {
        setLearn(learnRows); setIntents(intentRows)
      }
      if (winsData) {
        setWins((winsData as DbWinRow[]).map(r => ({ id: r.id, text: r.text, date: r.created_at ? r.created_at.split('T')[0] : undefined })))
      }
      if (readData) setReading((readData as DbReadRow[]).map(rowToReading))
      if (settingsData?.weekly_intentions) {
        const map = settingsData.weekly_intentions as Record<string, string>
        weeklyIntentionsRef.current = map
        setWeeklyIntention(map[getMondayOfWeek()] ?? '')
      }
      setLoaded(true)
    }
    boot()
  }, [])

  // ── Modal open ────────────────────────────────────────────────────────────
  function openModal(m: GrowModal) {
    if (m.type === 'add-read') {
      setReadTitle(''); setReadType('book'); setReadStatus('want'); setReadNote('')
    } else if (m.type === 'edit-read') {
      setReadTitle(m.item.title); setReadType(m.item.readType); setReadStatus(m.item.status); setReadNote(m.item.note ?? '')
    } else {
      const item = (m.type === 'edit-learn' || m.type === 'edit-intent') ? m.item : null
      setItemLabel(item?.label ?? ''); setItemNote(item?.note ?? ''); setItemIcon(item?.iconIdx ?? 0)
      setItemCat(item?.category ?? 'work'); setItemDue(item?.dueDate ?? '')
      setWinText('')
    }
    setModal(m)
  }

  // ── Toggle learn item done ────────────────────────────────────────────────
  function toggleLearnDone(id: string) {
    const item = learn.find(x => x.id === id)
    if (!item) return
    const goingDone = (item.stage ?? 'exploring') !== 'done'

    if (goingDone) {
      // Delay so the sparkle animation plays before the item disappears into "completed"
      setTimeout(() => {
        setLearn(prev => prev.map(x => x.id === id ? { ...x, stage: 'done' as GrowStage } : x))
        sbRef.current?.from('grow_items').update({ stage: 'done' }).eq('id', id).then(() => {})
      }, 750)
    } else {
      setLearn(prev => prev.map(x => x.id === id ? { ...x, stage: 'exploring' as GrowStage } : x))
      sbRef.current?.from('grow_items').update({ stage: 'exploring' }).eq('id', id).then(() => {})
    }
  }

  function advanceReadStatus(id: string) {
    const item = reading.find(x => x.id === id)
    if (!item) return
    const nextStatus = READ_STATUS_STYLE[item.status].next
    setReading(prev => prev.map(x => x.id === id ? { ...x, status: nextStatus } : x))
    sbRef.current?.from('reading_items').update({ status: nextStatus }).eq('id', id).then(() => {})
  }

  // ── Milestones — update Supabase milestones column ────────────────────────
  function syncMilestones(intentId: string, updater: (prev: Milestone[]) => Milestone[]) {
    const intent = intents.find(x => x.id === intentId)
    if (!intent) return
    const updated = updater(intent.milestones ?? [])
    setIntents(p => p.map(x => x.id === intentId ? { ...x, milestones: updated } : x))
    sbRef.current?.from('grow_items').update({ milestones: updated }).eq('id', intentId).then(() => {})
  }
  function toggleMilestone(intentId: string, mId: string) {
    syncMilestones(intentId, ms => ms.map(m => m.id === mId ? { ...m, done: !m.done } : m))
  }
  function addMilestone(intentId: string, label: string) {
    syncMilestones(intentId, ms => [...ms, { id: uid(), label, done: false }])
  }
  function deleteMilestone(intentId: string, mId: string) {
    syncMilestones(intentId, ms => ms.filter(m => m.id !== mId))
  }

  // ── CRUD: grow items ──────────────────────────────────────────────────────
  async function saveGrowItem() {
    if (!itemLabel.trim() || !modal) return
    const m       = modal
    const isLearn = m.type === 'add-learn'  || m.type === 'edit-learn'
    const isEdit  = m.type === 'edit-learn' || m.type === 'edit-intent'
    const setter  = isLearn ? setLearn : setIntents
    const patch   = {
      icon_idx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(),
      ...(isLearn ? { category: itemCat } : {}),
      ...(!isLearn && itemDue ? { due_date: itemDue } : { due_date: null }),
    }

    try {
      if (sbRef.current && userIdRef.current) {
        if (isEdit) {
          const item = (m as { item: GrowItem }).item
          const { error } = await sbRef.current.from('grow_items').update(patch).eq('id', item.id)
          if (error) throw error
          setter(p => p.map(x => x.id !== item.id ? x : { ...x, iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), category: isLearn ? itemCat : x.category, dueDate: !isLearn ? (itemDue || undefined) : x.dueDate }))
        } else {
          const { data, error } = await sbRef.current.from('grow_items').insert({ user_id: userIdRef.current, type: isLearn ? 'learn' : 'intent', ...patch, ...(isLearn ? { stage: 'exploring' } : {}) }).select('id').single()
          if (error) throw error
          if (data) setter(p => [...p, { id: data.id, iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), stage: isLearn ? 'exploring' : undefined, category: isLearn ? itemCat : undefined, dueDate: !isLearn ? (itemDue || undefined) : undefined, milestones: [] }])
        }
      } else {
        if (isEdit) {
          const item = (m as { item: GrowItem }).item
          setter(p => p.map(x => x.id !== item.id ? x : { ...x, iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), category: isLearn ? itemCat : x.category, dueDate: !isLearn ? (itemDue || undefined) : x.dueDate }))
        } else {
          setter(p => [...p, { id: uid(), iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), stage: isLearn ? 'exploring' : undefined, category: isLearn ? itemCat : undefined, dueDate: !isLearn ? (itemDue || undefined) : undefined, milestones: [] }])
        }
      }
      setModal(null)
    } catch { showToast('couldn\'t save — try again') }
  }

  // ── CRUD: reading ─────────────────────────────────────────────────────────
  async function saveReadingItem() {
    if (!readTitle.trim() || !modal) return
    const m = modal
    const patch = { title: readTitle.trim(), read_type: readType, status: readStatus, note: readNote.trim() }
    if (m.type === 'edit-read') {
      setReading(p => p.map(x => x.id !== m.item.id ? x : { ...x, title: readTitle.trim(), readType, status: readStatus, note: readNote.trim() || undefined }))
      if (sbRef.current) await sbRef.current.from('reading_items').update(patch).eq('id', m.item.id)
    } else {
      if (sbRef.current && userIdRef.current) {
        const { data } = await sbRef.current.from('reading_items').insert({ user_id: userIdRef.current, ...patch }).select('id').single()
        if (data) setReading(p => [...p, { id: data.id, title: readTitle.trim(), readType, status: readStatus, note: readNote.trim() || undefined }])
      } else {
        setReading(p => [...p, { id: uid(), title: readTitle.trim(), readType, status: readStatus, note: readNote.trim() || undefined }])
      }
    }
    setModal(null)
  }

  // ── CRUD: wins ────────────────────────────────────────────────────────────
  async function saveWin() {
    if (!winText.trim()) return
    const date = localDateStr()
    try {
      if (sbRef.current && userIdRef.current) {
        const { data, error } = await sbRef.current.from('wins').insert({ user_id: userIdRef.current, text: winText.trim() }).select('id').single()
        if (error) throw error
        if (data) setWins(p => [...p, { id: data.id, text: winText.trim(), date }])
      } else {
        setWins(p => [...p, { id: uid(), text: winText.trim(), date }])
      }
      setModal(null)
    } catch { showToast('couldn\'t save — try again') }
  }

  async function deleteGrowItem(id: string, isLearn: boolean) {
    (isLearn ? setLearn : setIntents)(p => p.filter(x => x.id !== id))
    if (sbRef.current) {
      const { error } = await sbRef.current.from('grow_items').delete().eq('id', id)
      if (error) showToast('couldn\'t delete — try again')
    }
  }
  async function deleteWin(id: string) {
    setWins(p => p.filter(x => x.id !== id))
    if (sbRef.current) {
      const { error } = await sbRef.current.from('wins').delete().eq('id', id)
      if (error) showToast('couldn\'t delete — try again')
    }
  }
  async function deleteReading(id: string) {
    setReading(p => p.filter(x => x.id !== id))
    if (sbRef.current) await sbRef.current.from('reading_items').delete().eq('id', id)
  }

  // ── Habit handlers ────────────────────────────────────────────────────────
  async function handleHabitToggle(habit: Habit) {
    const sb = sbRef.current; const uid = userIdRef.current
    if (!sb || !uid) return
    const today = localDateStr()
    const todayComp = habitComps.find(c => c.habit_id === habit.id && c.date === today)
    const current = todayComp?.count ?? 0
    const next = current >= habit.target ? 0 : current + 1
    const filtered = habitComps.filter(c => !(c.habit_id === habit.id && c.date === today))
    const newComps = next > 0 ? [...filtered, { habit_id: habit.id, date: today, count: next }] : filtered
    setHabitComps(newComps)
    if (next >= habit.target) {
      setSparkleHabitId(habit.id)
      triggerSparkle()
      setTimeout(() => setSparkleHabitId(null), 950)
      const newStreak = calcStreak(habit.id, habit.target, newComps)
      const milestone = [7, 14, 30, 60, 100].find(m => newStreak === m)
      if (milestone) {
        const milestoneLabels: Record<number, string> = { 7: 'one week — keep going', 14: 'two weeks strong', 30: 'one month 🌿', 60: 'two months', 100: '100 days ✦' }
        setTimeout(() => showToast(`✦ ${milestoneLabels[milestone]}`), 400)
      }
    }
    if (next === 0) {
      await sb.from('habit_completions').delete().eq('habit_id', habit.id).eq('date', today).eq('user_id', uid)
    } else {
      await sb.from('habit_completions').upsert(
        { habit_id: habit.id, date: today, count: next, user_id: uid },
        { onConflict: 'habit_id,date' }
      )
    }
  }

  async function handleHabitSave(data: Omit<Habit, 'id' | 'sort_order'> & { id?: string }) {
    const sb = sbRef.current; const uid = userIdRef.current
    if (!sb || !uid) return
    const patch = {
      name: data.name, icon_idx: data.icon_idx, frequency: data.frequency, target: data.target,
      why: data.why ?? null, mvp: data.mvp ?? null,
      days_of_week: data.days_of_week ?? null, time_of_day: data.time_of_day ?? null,
    }
    if (data.id) {
      await sb.from('habits').update(patch).eq('id', data.id)
      setHabits(prev => prev.map(h => h.id === data.id ? { ...h, ...data, id: h.id } : h))
    } else {
      const { data: inserted } = await sb.from('habits').insert({
        user_id: uid, ...patch, sort_order: habits.length,
      }).select().single()
      if (inserted) setHabits(prev => [...prev, inserted as Habit])
    }
    setHabitModal(null)
  }

  async function handleHabitDelete(id: string) {
    const sb = sbRef.current
    if (!sb) return
    await sb.from('habits').delete().eq('id', id)
    setHabits(prev => prev.filter(h => h.id !== id))
    setHabitModal(null)
  }

  // ── Derived ───────────────────────────────────────────────────────────────
  const filteredLearn    = learnFilter === 'all' ? learn   : learn.filter(l => l.category === learnFilter)
  const activeLearn      = filteredLearn.filter(item => (item.stage ?? 'exploring') !== 'done')
  const completedLearn   = learn.filter(item => (item.stage ?? 'exploring') === 'done')
  const monday           = getMondayOfWeek()
  const todayStr         = localDateStr()
  const habitsDone       = habits.filter(h => (habitComps.find(c => c.habit_id === h.id && c.date === todayStr)?.count ?? 0) >= h.target).length
  const thisWeekWins     = wins.filter(w => w.date && w.date >= monday)
  const pastWins         = wins.filter(w => !w.date || w.date < monday)
  const isWin            = modal?.type === 'add-win'
  const isReadModal     = modal?.type === 'add-read' || modal?.type === 'edit-read'
  const isLearnModal    = modal?.type === 'add-learn' || modal?.type === 'edit-learn'
  const isGrowItemModal = modal !== null && !isWin && !isReadModal

  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }
        @keyframes dotSlideIn { from { opacity:0; transform:translateX(-6px) } to { opacity:1; transform:translateX(0) } }
        @keyframes ringPulse { 0%,100% { transform:scale(1) } 50% { transform:scale(1.12) } }
        @keyframes fadeInScale { from { opacity:0; transform:scale(0.95) } to { opacity:1; transform:scale(1) } }
      `}</style>

      <div className="min-h-screen pb-28 page-enter">
        <TopNav />
        <main className="page-main" style={{ paddingBottom: 96 }}>

          {/* Greeting */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>grow</div>
            {isNight ? (
              <>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
                  winding down, <em style={{ color: 'var(--mauve)' }}>reflecting</em>
                </div>
                <div style={{ marginTop: 8, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--soft)', opacity: 0.75 }}>
                  what did today teach you?
                </div>
              </>
            ) : (
              <>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
                  learning &amp; <em style={{ color: 'var(--mauve)' }}>becoming</em>
                </div>
                {weeklyIntention && (
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.7 }}>this week</span>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'rgba(var(--mc),0.7)' }}>{weeklyIntention}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── Loading skeleton ── */}
          {!loaded && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[80, 120, 80, 120].map((h, i) => (
                <SkeletonCard key={i}>
                  <Skeleton height={12} width="40%" style={{ marginBottom: 10 }} />
                  <Skeleton height={h} />
                </SkeletonCard>
              ))}
            </div>
          )}

          {loaded && <>

          {/* ── Growth summary & Lock In — day only ── */}
          {!isNight && <>
            <GrowthSummaryCard
              habitsDone={habitsDone}
              habitsTotal={habits.length}
              winsCount={thisWeekWins.length}
              intentsCount={intents.length}
            />
            <Link href="/lock-in" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'linear-gradient(135deg, rgba(var(--mc),0.08), rgba(var(--pc),0.12))', backdropFilter: 'blur(12px)', border: '1px solid rgba(var(--mc),0.12)', borderRadius: 20, padding: '14px 18px', marginBottom: 18, textDecoration: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 18, opacity: 0.8 }}>✦</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>the great lock in</div>
                  <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1 }}>goals · bridge · identity votes</div>
                </div>
              </div>
              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </Link>
          </>}

          {/* ── Evening reflection shortcut — night only ── */}
          {isNight && (
            <Link href="/reflect" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'linear-gradient(135deg, rgba(var(--pc),0.07), rgba(var(--mc),0.05))', backdropFilter: 'blur(12px)', border: '1px solid rgba(var(--mc),0.1)', borderRadius: 20, padding: '14px 18px', marginBottom: 18, textDecoration: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(var(--pc),0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="rgba(108,78,138,0.7)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>evening reflection</div>
                  <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1 }}>close the day with intention</div>
                </div>
              </div>
              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </Link>
          )}

          {/* ── Habits ── */}
          <SectionHeader
            title="habits"
            action={
              <button onClick={() => setHabitModal({ type: 'add' })} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 10px', fontSize: 11, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                + add
              </button>
            }
          />
          {habits.length === 0 ? (
            <EmptyState message="build something worth keeping" sub="add a habit to start tracking" />
          ) : (() => {
            const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().split('T')[0] })()
            const DAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
            return (
              <>
                <HabitsTodayBar habits={habits} habitComps={habitComps} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                  {habits.map(habit => {
                    const todayComp = habitComps.find(c => c.habit_id === habit.id && c.date === todayStr)
                    const done = (todayComp?.count ?? 0) >= habit.target
                    const streak = calcStreak(habit.id, habit.target, habitComps)
                    const isWeekly = habit.frequency === 'weekly' || (habit.days_of_week && habit.days_of_week.length > 0 && habit.days_of_week.length < 7)
                    const priorComps = habitComps.filter(c => c.habit_id === habit.id && c.count >= habit.target)
                    const missedYesterday = !habitComps.find(c => c.habit_id === habit.id && c.date === yesterday && c.count >= habit.target)
                    const showNeverMissTwice = !done && missedYesterday && priorComps.length > 0
                    return (
                      <div key={habit.id} style={{
                        background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 18,
                        padding: '14px 10px 12px', display: 'flex', flexDirection: 'column',
                        alignItems: 'center', gap: 5, position: 'relative',
                        border: `1px solid ${done ? 'rgba(var(--rc),0.18)' : 'transparent'}`,
                        transition: 'border-color 0.3s',
                      }}>
                        {/* Edit button */}
                        <button onClick={() => setHabitModal({ type: 'edit', habit })} style={{ position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 6, border: 'none', background: 'rgba(var(--pc),0.22)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                        <HabitRingIcon
                          habit={habit} done={done} streak={streak}
                          onToggle={() => handleHabitToggle(habit)}
                          hasSparkle={sparkleHabitId === habit.id} sparkleKey={sparkleKey}
                        />
                        <div style={{ fontSize: 12, fontWeight: 500, color: done ? 'var(--soft)' : 'var(--plum)', textAlign: 'center', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.55 : 1, transition: 'all 0.18s', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {habit.name}
                        </div>
                        {isWeekly && habit.days_of_week && (
                          <div style={{ fontSize: 9, color: 'rgba(108,78,138,0.7)', fontWeight: 600, letterSpacing: '0.5px' }}>
                            {habit.days_of_week.map(d => DAY_SHORT[d]).join(' · ')}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                          {streak > 0 && <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6 }}>✦ {streak}d</span>}
                          {habit.time_of_day && habit.time_of_day !== 'anytime' && (
                            <span style={{ fontSize: 8, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.4 }}>{habit.time_of_day}</span>
                          )}
                        </div>
                        {!done && habit.mvp && (
                          <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.55, textAlign: 'center', fontStyle: 'italic', lineHeight: 1.3, paddingTop: 4, borderTop: '1px solid rgba(var(--rc),0.06)', width: '100%' }}>
                            {habit.mvp}
                          </div>
                        )}
                        {showNeverMissTwice && (
                          <div style={{ fontSize: 9, color: 'rgba(200,168,112,0.85)', textAlign: 'center', fontStyle: 'italic', paddingTop: 2 }}>
                            don&apos;t miss twice
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                <AllHabitsHeatmap habits={habits} comps={habitComps} />
              </>
            )
          })()}
          <DashedAddBtn label="+ add habit" onClick={() => setHabitModal({ type: 'add' })} />

          {/* ── Intentions — day only ── */}
          {/* ── Intentions / Learn / Reading — day only ── */}
          {!isNight && <>

          <SectionHeader
            title="intentions this month"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <EditToggle editing={intentsEditing} onToggle={() => setIntentsEditing(e => !e)} />
                <button onClick={() => setIntentsOpen(o => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--soft)', display: 'flex', alignItems: 'center' }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transition: 'transform 0.2s', transform: intentsOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>
            }
          />
          {intentsOpen && (intents.length === 0 ? (
            <EmptyState message="what do you want to grow toward this month?" sub="set your first intention" />
          ) : intents.map(item => {
            const doneSteps = (item.milestones ?? []).filter(m => m.done).length
            return (
              <div key={item.id}>
                {!dismissedMilestones.has(`${item.id}-${doneSteps}`) && (
                  <MilestoneCard
                    habit={{ id: item.id, name: item.label, streak: doneSteps }}
                    onDismiss={() => setDismissedMilestones(prev => new Set([...prev, `${item.id}-${doneSteps}`]))}
                  />
                )}
                <IntentionRow
                  item={item} editing={intentsEditing}
                  onEdit={() => openModal({ type: 'edit-intent', item })}
                  onDelete={() => deleteGrowItem(item.id, false)}
                  onToggleMilestone={mId => toggleMilestone(item.id, mId)}
                  onAddMilestone={label => addMilestone(item.id, label)}
                  onDeleteMilestone={mId => deleteMilestone(item.id, mId)}
                />
              </div>
            )
          }))}
          {intentsOpen && <DashedAddBtn label="+ add intention" onClick={() => openModal({ type: 'add-intent' })} />}

          {/* ── What I'm working on ── */}
          <SectionHeader
            title="what I'm working on"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <EditToggle editing={learnEditing} onToggle={() => setLearnEditing(e => !e)} />
                <button onClick={() => setLearnOpen(o => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--soft)', display: 'flex', alignItems: 'center' }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transition: 'transform 0.2s', transform: learnOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>
            }
          />
          {learnOpen && <>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
              {(['all', 'work', 'personal', 'health', 'creative', 'other'] as const).map(cat => {
                const active = learnFilter === cat
                const style  = cat !== 'all' ? CATEGORY_STYLE[cat] : null
                return (
                  <button key={cat} onClick={() => setLearnFilter(cat)} style={{ padding: '4px 10px', borderRadius: 8, cursor: 'pointer', border: `1px solid ${active ? (style?.color ?? 'var(--rose)') : 'var(--line)'}`, background: active ? (style?.bg ?? 'rgba(var(--bc),0.35)') : 'var(--field)', fontSize: 10, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: active ? (style?.color ?? 'var(--mauve)') : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                    {cat}
                  </button>
                )
              })}
            </div>
            {activeLearn.length === 0 ? (
              learnFilter === 'all' ? (
                <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '26px 22px', marginBottom: 10, textAlign: 'center' }}>
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: '0 0 8px', lineHeight: 1.5 }}>curiosity is how growth starts</p>
                  <p style={{ fontSize: 12, color: 'var(--soft)', margin: 0, lineHeight: 1.5, opacity: 0.8 }}>tap + to add something you&apos;re learning or working toward</p>
                </div>
              ) : (
                <EmptyState message={`nothing in ${learnFilter} yet`} />
              )
            ) : activeLearn.map(item => (
              <LearnItemRow
                key={item.id} item={item} editing={learnEditing}
                onEdit={() => openModal({ type: 'edit-learn', item })}
                onDelete={() => deleteGrowItem(item.id, true)}
                onToggleDone={() => toggleLearnDone(item.id)}
              />
            ))}
            <DashedAddBtn label="+ add" onClick={() => openModal({ type: 'add-learn' })} />
            {completedLearn.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button onClick={() => setShowCompletedLearn(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showCompletedLearn ? 8 : 0 }}>
                  {showCompletedLearn ? 'hide completed' : `completed (${completedLearn.length})`}
                </button>
                {showCompletedLearn && completedLearn.map(item => (
                  <LearnItemRow key={item.id} item={item} editing={learnEditing} onEdit={() => openModal({ type: 'edit-learn', item })} onDelete={() => deleteGrowItem(item.id, true)} onToggleDone={() => toggleLearnDone(item.id)} />
                ))}
              </div>
            )}
          </>}

          {/* ── Reading list ── */}
          <SectionHeader
            title="reading list"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <EditToggle editing={readEditing} onToggle={() => setReadEditing(e => !e)} />
                <button onClick={() => setReadOpen(o => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--soft)', display: 'flex', alignItems: 'center' }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transition: 'transform 0.2s', transform: readOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>
            }
          />
          {readOpen && <>
            <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
              {(['reading', 'want', 'done'] as ReadStatus[]).map(s => {
                const st = READ_STATUS_STYLE[s]
                return (
                  <button key={s} onClick={() => setReadFilter(s)} style={{ padding: '5px 12px', borderRadius: 20, border: `1px solid ${readFilter === s ? st.color : 'var(--line)'}`, background: readFilter === s ? st.bg : 'var(--field)', fontSize: 10, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: readFilter === s ? st.color : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                    {st.label}
                  </button>
                )
              })}
            </div>
            {reading.filter(r => r.status === readFilter).length === 0 ? (
              <EmptyState message={readFilter === 'reading' ? 'nothing in progress' : readFilter === 'want' ? 'your want list is empty' : 'nothing finished yet'} sub="tap a status badge on any item to update it" />
            ) : reading.filter(r => r.status === readFilter).map(item => (
              <ReadingItemRow key={item.id} item={item} editing={readEditing} onEdit={() => openModal({ type: 'edit-read', item })} onDelete={() => deleteReading(item.id)} onAdvanceStatus={() => advanceReadStatus(item.id)} />
            ))}
            <DashedAddBtn label="+ add to reading list" onClick={() => openModal({ type: 'add-read' })} />
          </>}

          </>} {/* end !isNight */}

          {/* ── Small wins ── */}
          <SectionHeader
            title="small wins this week"
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {thisWeekWins.length > 0 && <span style={{ fontSize: 10, color: 'rgba(var(--rc),0.75)', fontWeight: 600 }}>{thisWeekWins.length} this week</span>}
                <EditToggle editing={winsEditing} onToggle={() => setWinsEditing(e => !e)} />
                <button onClick={() => setWinsOpen(o => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--soft)', display: 'flex', alignItems: 'center' }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transition: 'transform 0.2s', transform: winsOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>
            }
          />
          {winsOpen && <>
            {thisWeekWins.length === 0 ? (
              <EmptyState message="every step forward counts" sub="what did you do well this week?" />
            ) : <WinGroup wins={[...thisWeekWins].reverse()} editing={winsEditing} onDelete={deleteWin} />}
            <DashedAddBtn label="+ add a win" onClick={() => openModal({ type: 'add-win' })} />
            {pastWins.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button onClick={() => setShowWinsHistory(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showWinsHistory ? 12 : 0 }}>
                  {showWinsHistory ? 'hide history' : `past wins (${pastWins.length})`}
                </button>
                {showWinsHistory && groupWinsByWeek(pastWins).map(({ label, wins: weekWins }) => (
                  <div key={label} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.6, marginBottom: 6 }}>{label}</div>
                    <WinGroup wins={weekWins} editing={winsEditing} onDelete={deleteWin} />
                  </div>
                ))}
              </div>
            )}
          </>}


          </>}

        </main>
      </div>
      <BottomNav />

      {/* ── Learn / Intent modal ── */}
      {isGrowItemModal && (
        <BottomModal
          title={modal!.type === 'add-learn' ? 'add learning' : modal!.type === 'edit-learn' ? 'edit item' : modal!.type === 'add-intent' ? 'add intention' : 'edit intention'}
          onClose={() => setModal(null)}
          onSave={saveGrowItem}
          saveDisabled={!itemLabel.trim()}
        >
          <ModalField label="icon"><IconPicker selected={itemIcon} onSelect={setItemIcon} /></ModalField>
          <ModalField label="label">
            <input style={fieldStyle} value={itemLabel} onChange={e => setItemLabel(e.target.value)} placeholder={isLearnModal ? 'e.g. Next.js' : 'e.g. launch side project'} autoFocus autoCapitalize="none" enterKeyHint="next" />
          </ModalField>
          <ModalField label="note">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={itemNote} onChange={e => setItemNote(e.target.value)} placeholder="a little context..." autoCapitalize="none" enterKeyHint="done" rows={2} />
          </ModalField>
          {isLearnModal && (
            <ModalField label="category">
              <PillSelect options={['work', 'personal', 'health', 'creative', 'other'] as GrowCategory[]} value={itemCat} onChange={setItemCat} getLabel={c => CATEGORY_STYLE[c].label} />
            </ModalField>
          )}
          {!isLearnModal && (
            <ModalField label="target date (optional)">
              <input type="date" style={fieldStyle} value={itemDue} onChange={e => setItemDue(e.target.value)} min={localDateStr()} />
            </ModalField>
          )}
        </BottomModal>
      )}

      {/* ── Reading modal ── */}
      {isReadModal && (
        <BottomModal
          title={modal!.type === 'add-read' ? 'add to reading list' : 'edit item'}
          onClose={() => setModal(null)}
          onSave={saveReadingItem}
          saveDisabled={!readTitle.trim()}
        >
          <ModalField label="title">
            <input style={fieldStyle} value={readTitle} onChange={e => setReadTitle(e.target.value)} placeholder="e.g. Atomic Habits" autoFocus autoCapitalize="none" enterKeyHint="next" />
          </ModalField>
          <ModalField label="type">
            <PillSelect options={['book', 'article', 'course', 'podcast'] as ReadType[]} value={readType} onChange={setReadType} getLabel={t => READ_TYPE_STYLE[t].label} />
          </ModalField>
          <ModalField label="status">
            <PillSelect options={['want', 'reading', 'done'] as ReadStatus[]} value={readStatus} onChange={setReadStatus} getLabel={s => READ_STATUS_STYLE[s].label} />
          </ModalField>
          <ModalField label="note (optional)">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={readNote} onChange={e => setReadNote(e.target.value)} placeholder="why you want to read it, or a key takeaway..." autoCapitalize="none" enterKeyHint="done" rows={2} />
          </ModalField>
        </BottomModal>
      )}

      {/* ── Win modal ── */}
      {isWin && (
        <BottomModal title="add a win" onClose={() => setModal(null)} onSave={saveWin} saveLabel="add" saveDisabled={!winText.trim()}>
          <ModalField label="what did you do well?">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={winText} onChange={e => setWinText(e.target.value)} placeholder="even the small ones count..." autoCapitalize="none" enterKeyHint="done" rows={3} autoFocus />
          </ModalField>
        </BottomModal>
      )}

      {habitModal && (
        <HabitAddEditModal modal={habitModal} onClose={() => setHabitModal(null)} onSave={handleHabitSave} onDelete={handleHabitDelete} />
      )}

      <Toast message={toast} />
    </>
  )
}
