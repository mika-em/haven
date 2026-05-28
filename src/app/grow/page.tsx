'use client'
// Source of truth: Supabase. Local state is a mirror only.
// Always read from Supabase on mount. Always write to Supabase immediately on change.

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import CollapsibleSection from '@/components/ui/CollapsibleSection'
import IconBubble from '@/components/ui/IconBubble'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import { tryCreateClient } from '@/lib/supabase'
import { getMondayOfWeek, localDateStr } from '@/lib/schedule'
import { useDailyContext } from '@/lib/dailyContext'
import { ICONS } from '@/lib/icons'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSparkle, SparkleParticles, HABIT_BURST_COLORS } from '@/components/ui/Sparkle'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'

// ── Types ─────────────────────────────────────────────────────────────────────

export type GrowStage    = 'exploring' | 'learning' | 'practicing' | 'done'
export type GrowCategory = 'work' | 'personal' | 'health' | 'creative' | 'other'
type ContentType = 'book' | 'article' | 'course' | 'podcast'
const CONTENT_TYPES = ['book', 'article', 'course', 'podcast'] as const
function isContentType(t: string | undefined): t is ContentType {
  return (CONTENT_TYPES as readonly string[]).includes(t ?? '')
}

interface Milestone {
  id: string
  label: string
  done: boolean
}

interface GrowItem {
  id: string
  type: 'learn' | ContentType
  iconIdx: number
  label: string
  note: string
  stage?: GrowStage
  category?: GrowCategory
  dueDate?: string
  milestones?: Milestone[]
}

interface Win {
  id: string
  text: string
  date?: string  // YYYY-MM-DD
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

// Stage labels shown on content items (books/articles/courses/podcasts)
const CONTENT_STAGE_LABEL: Partial<Record<GrowStage, { label: string; color: string; bg: string }>> = {
  exploring: { label: 'want to read', color: 'var(--soft)',             bg: 'rgba(61,40,48,0.06)'    },
  learning:  { label: 'reading',      color: '#987020',                 bg: 'rgba(200,168,112,0.3)'  },
  done:      { label: 'done',         color: 'rgba(var(--rc),0.9)',   bg: 'rgba(var(--bc),0.25)'  },
}

const READ_TYPE_STYLE: Record<ContentType, { label: string; color: string }> = {
  book:    { label: 'book',    color: 'rgba(108,78,138,0.78)' },
  article: { label: 'article', color: '#b85868'               },
  course:  { label: 'course',  color: '#987020'               },
  podcast: { label: 'podcast', color: 'rgba(var(--rc),0.9)' },
}

const WORK_BORDER_COLOR: Record<GrowCategory, string> = {
  work: '#c9957a', personal: '#7a9e7e', health: '#5dcaa5', creative: '#9f8fba', other: '#b4b2a9',
}
const READ_BORDER_COLOR: Record<ContentType, string> = {
  book: '#7f77dd', article: '#d85a30', course: '#ba7517', podcast: '#1d9e75',
}

interface MonthlyGoal { id: string; text: string; done: boolean }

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
  { id: 'l1', type: 'learn', iconIdx: 22, label: 'Next.js',       note: 'building Haven — app router, Supabase, Tailwind', stage: 'practicing', category: 'work' },
  { id: 'l2', type: 'learn', iconIdx: 5,  label: 'Groovy & Java',  note: 'integration patterns, ETL, connector code',       stage: 'learning',   category: 'work' },
]

const DEFAULT_WINS: Win[] = [
  { id: 'w1', text: 'scored 9.5/10 on the mock interview',          date: getMondayOfWeek() },
  { id: 'w2', text: 'showed up every day this week even when tired', date: getMondayOfWeek() },
]

const DEFAULT_INTENTS: GrowItem[] = [
  { id: 'i1', type: 'learn', iconIdx: 2, label: 'take care of myself first', note: 'rest, eat well, move — these come before everything else', milestones: [] },
  { id: 'i2', type: 'learn', iconIdx: 1, label: 'keep building',             note: 'Haven, Next.js, growing as a developer — one step at a time', milestones: [] },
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
  const headings: Record<number, string> = { 7: 'one week streak', 14: 'two weeks streak', 30: '30 shot streak ✦', 60: '60 shot streak ✦', 100: '100 shot streak ✦' }
  const bodies: Record<number, string> = {
    7:   '7 days in a row — your consistency is showing',
    14:  'two weeks strong — it\'s becoming part of you',
    30:  '30 shots in — this one\'s yours to keep',
    60:  '60 shots. this isn\'t a habit anymore — it\'s who you are',
    100: '100 shots. you brewed something real.',
  }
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
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.3px' }}>{headings[milestone]}</div>
        <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 14, color: 'var(--soft)', marginTop: 3, lineHeight: 1.45 }}>{bodies[milestone]}</div>
      </div>
      <button onClick={onDismiss} style={{ width: 24, height: 24, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  )
}

// ── Weekly prompt card with response ─────────────────────────────────────────

function WeeklyPromptCard({
  prompt, weekStart, userId,
}: { prompt: string; weekStart: string; userId: string | null }) {
  const MAX          = 500
  const COUNTER_AT   = 400
  const HISTORY_PAGE = 8

  const [open,     setOpen]     = useState(false)
  const [response, setResponse] = useState('')
  const [savedVis, setSavedVis] = useState(false)
  const [history,  setHistory]  = useState<{ week_start: string; prompt_text: string; response: string }[]>([])
  const [histOpen, setHistOpen] = useState(false)
  const [showAll,  setShowAll]  = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('reflection_responses')
      .select('week_start, prompt_text, response')
      .eq('user_id', userId)
      .order('week_start', { ascending: false })
      .limit(HISTORY_PAGE * 2 + 1)
      .then(({ data }) => {
        if (!data) return
        const curr = data.find((r: { week_start: string }) => r.week_start === weekStart)
        if (curr?.response) setResponse(curr.response)
        setHistory(data.filter((r: { week_start: string }) => r.week_start !== weekStart))
      })
  }, [userId, weekStart])

  function handleChange(val: string) {
    if (val.length > MAX) return
    setResponse(val)
    if (!userId) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      const sb = tryCreateClient()
      if (!sb) return
      await sb.from('reflection_responses').upsert(
        { user_id: userId, week_start: weekStart, prompt_text: prompt, response: val, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,week_start' }
      )
      setSavedVis(true)
      setTimeout(() => setSavedVis(false), 2000)
    }, 1500)
  }

  const visibleHistory = showAll ? history : history.slice(0, HISTORY_PAGE)

  return (
    <>
      <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 20px', marginBottom: 10 }}>
        <button
          onClick={() => setOpen(o => !o)}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
        >
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)' }}>this week</div>
          <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" style={{ opacity: 0.5, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s', flexShrink: 0 }}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        <p style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', lineHeight: 1.55, margin: open ? '10px 0 14px' : '10px 0 0' }}>{prompt}</p>
        {open && (
          <>
            <textarea
              value={response}
              onChange={e => handleChange(e.target.value)}
              placeholder="write something..."
              rows={3}
              style={{
                width: '100%', boxSizing: 'border-box',
                background: 'rgba(61,40,48,0.04)',
                border: '1px solid var(--line)',
                borderRadius: 12,
                padding: '10px 12px',
                fontFamily: 'DM Sans, sans-serif',
                fontSize: 14,
                color: 'var(--mauve)',
                lineHeight: 1.6,
                resize: 'none',
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5, minHeight: 16 }}>
              <span style={{ fontSize: 11, color: 'var(--soft)', opacity: savedVis ? 1 : 0, transition: 'opacity 0.5s', fontFamily: 'DM Sans, sans-serif' }}>saved</span>
              {response.length >= COUNTER_AT && (
                <span style={{ fontSize: 11, fontFamily: 'DM Sans, sans-serif', color: response.length > MAX - 30 ? '#b85868' : 'var(--soft)' }}>
                  {MAX - response.length}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {history.length > 0 && (
        <CollapsibleSection title="past reflections" washi="var(--blush-mid)" open={histOpen} onToggle={() => setHistOpen(o => !o)}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {visibleHistory.map((entry, i) => (
              <div key={entry.week_start} style={{ padding: '12px 4px', borderBottom: i < visibleHistory.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.6px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5, fontFamily: 'DM Sans, sans-serif' }}>
                  {formatWeekLabel(entry.week_start)} — {entry.prompt_text.length > 48 ? entry.prompt_text.slice(0, 48) + '…' : entry.prompt_text}
                </div>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0, lineHeight: 1.55 }}>
                  {entry.response}
                </p>
              </div>
            ))}
            {!showAll && history.length > HISTORY_PAGE && (
              <button
                onClick={() => setShowAll(true)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '10px 4px', fontSize: 12, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', textAlign: 'left', opacity: 0.7 }}
              >
                show more
              </button>
            )}
          </div>
        </CollapsibleSection>
      )}
    </>
  )
}

// ── Illustrated empty state ────────────────────────────────────────────────────

function EmptyState({ message, sub, action }: { message: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 16px', animation: 'growFadeIn 0.4s ease both' }}>
      <svg width={56} height={64} viewBox="0 0 56 64" fill="none" style={{ marginBottom: 12, color: 'var(--soft)', opacity: 0.45 }}>
        <path d="M28 60 Q26 40 28 20 Q30 10 28 2" stroke="currentColor" strokeWidth="1.2" fill="none" opacity="0.5"/>
        <path d="M28 40 Q16 32 18 44 Q24 48 28 40Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.6"/>
        <path d="M28 28 Q40 20 38 32 Q32 36 28 28Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.6"/>
        <path d="M28 14 Q36 8 34 18 Q30 20 28 14Z" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.12" opacity="0.5"/>
        <circle cx="22" cy="62" r="1.5" fill="currentColor" opacity="0.25"/>
        <circle cx="28" cy="63" r="2" fill="currentColor" opacity="0.2"/>
        <circle cx="34" cy="62" r="1.5" fill="currentColor" opacity="0.25"/>
      </svg>
      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', margin: 0, textAlign: 'center', lineHeight: 1.55 }}>{message}</p>
      {sub && <p style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.6, marginTop: 6, textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>{sub}</p>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  )
}

function HabitPlaceholderRing({ onAdd }: { onAdd: () => void }) {
  const SIZE = 64, R = 26
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 16px 12px', animation: 'growFadeIn 0.4s ease both' }}>
      <button
        onClick={onAdd}
        aria-label="add your first habit"
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, position: 'relative', width: SIZE, height: SIZE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ position: 'absolute', inset: 0 }}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(var(--rc),0.18)" strokeWidth="2.5" strokeDasharray="5 4" strokeLinecap="round" />
        </svg>
        <span style={{ fontSize: 24, color: 'rgba(var(--rc),0.28)', lineHeight: 1, fontWeight: 300 }}>+</span>
      </button>
      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', margin: '12px 0 0', opacity: 0.7, textAlign: 'center' }}>
        rituals become anchors. add your first one ✦
      </p>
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

function LearnItemRow({ item, editing, onEdit, onDelete, onToggleDone, onAdvanceStage }: {
  item: GrowItem; editing: boolean
  onEdit: () => void; onDelete: () => void; onToggleDone: () => void; onAdvanceStage: () => void
}) {
  const isContent = isContentType(item.type)
  const stage     = item.stage ?? 'exploring'
  const done      = stage === 'done'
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

  const editDeleteButtons = (
    <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
      <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  )

  if (isContent) {
    const borderColor  = READ_BORDER_COLOR[item.type as ContentType]
    const stageDisplay = CONTENT_STAGE_LABEL[stage] ?? CONTENT_STAGE_LABEL.done!
    return (
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 14px', marginBottom: 6, opacity: done ? 0.55 : 1, transition: 'opacity 0.3s' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: done ? 'var(--soft)' : 'var(--plum)', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
            {item.label}
          </div>
          {item.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, lineHeight: 1.4 }}>{item.note}</div>}
          <div style={{ display: 'flex', gap: 5, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip label={stageDisplay.label} bg={stageDisplay.bg} color={stageDisplay.color} onClick={onAdvanceStage} />
          </div>
        </div>
        {editing && editDeleteButtons}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 14px', marginBottom: 6, opacity: done ? 0.55 : 1, transition: 'opacity 0.3s' }}>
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
      {editing ? editDeleteButtons : (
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
                  <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="var(--cream)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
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
                inputMode="text" enterKeyHint="done"
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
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

// ── Win row ───────────────────────────────────────────────────────────────────

// ── Win timeline ──────────────────────────────────────────────────────────────

function WinGroup({ wins, editing, onDelete, onEdit, newWinId }: {
  wins: Win[]; editing: boolean; onDelete: (id: string) => void
  onEdit?: (id: string, text: string) => void; newWinId?: string | null
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')

  function startEdit(win: Win) {
    setEditingId(win.id)
    setEditDraft(win.text)
  }

  function commitEdit(id: string) {
    const trimmed = editDraft.trim()
    if (trimmed && trimmed !== wins.find(w => w.id === id)?.text) {
      onEdit?.(id, trimmed)
    }
    setEditingId(null)
  }

  return (
    <div style={{ position: 'relative' }}>
      <div style={{
        position: 'absolute', left: 5, top: 8, bottom: 8, width: 1,
        background: 'linear-gradient(180deg, rgba(196,148,60,0.30) 0%, rgba(196,148,60,0.04) 100%)',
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
            width: 9, height: 9, borderRadius: '50%', flexShrink: 0,
            background: 'var(--gold)', marginTop: 6, position: 'relative', zIndex: 1,
            boxShadow: '0 0 0 3px var(--surface)',
          }} />
          <div style={{
            flex: 1, padding: '7px 0 7px 4px',
            borderBottom: i < wins.length - 1 ? '1px dashed rgba(130,75,55,0.12)' : 'none',
            display: 'flex', alignItems: 'flex-start', gap: 8,
          }}>
            {editingId === win.id ? (
              <input
                autoFocus
                value={editDraft}
                onChange={e => setEditDraft(e.target.value)}
                onBlur={() => commitEdit(win.id)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitEdit(win.id) } if (e.key === 'Escape') setEditingId(null) }}
                style={{
                  flex: 1, fontSize: 13, color: 'var(--plum)', lineHeight: 1.4,
                  background: 'rgba(196,148,60,0.08)', border: '1px solid rgba(196,148,60,0.3)',
                  borderRadius: 8, padding: '2px 7px', outline: 'none',
                  fontFamily: 'DM Sans, sans-serif',
                }}
              />
            ) : (
              <span style={{ fontSize: 13, color: 'var(--plum)', flex: 1, lineHeight: 1.4 }}>{win.text}</span>
            )}
            {win.id === newWinId && editingId !== win.id && (
              <span className="win-star" style={{ fontSize: 11, color: '#c9957a', flexShrink: 0, lineHeight: 1.6 }}>✦</span>
            )}
            {editing && editingId !== win.id && (
              <>
                <button onClick={() => startEdit(win)} style={{
                  background: 'none', border: 'none', color: 'rgba(130,75,55,0.4)',
                  cursor: 'pointer', padding: 0, flexShrink: 0, display: 'flex',
                }}>
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
                <button onClick={() => onDelete(win.id)} style={{
                  background: 'none', border: 'none', color: 'rgba(var(--rc),0.35)',
                  cursor: 'pointer', padding: 0, flexShrink: 0, display: 'flex',
                }}>
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Growth summary card ───────────────────────────────────────────────────────

function GrowthSummaryCard({ habitsDone, habitsTotal, winsCount, intentsCount, onAddHabit, habits, habitComps, tenure, daysSinceJoined }: {
  habitsDone: number; habitsTotal: number; winsCount: number; intentsCount: number; onAddHabit: () => void
  habits: Habit[]; habitComps: HabitComp[]
  tenure: import('@/lib/tenure').TenureTier; daysSinceJoined: number
}) {
  const contextMsg = useMemo(() => {
    if (tenure === 'new') {
      if (daysSinceJoined <= 3) return 'welcome — just showing up is the whole thing right now'
      if (daysSinceJoined <= 7) return `day ${daysSinceJoined} in — every habit you log here is a brick`
      return 'end of week one — the rhythm you build now will stick'
    }

    const today = localDateStr()
    const monday = getMondayOfWeek()
    const dow = new Date().getDay()
    const daysSinceMonday = dow === 0 ? 6 : dow - 1
    const daysElapsed = daysSinceMonday + 1
    const seed = parseInt(today.replace(/-/g, '')) % 1000

    const weekDone = habitComps.filter(c => {
      if (c.date < monday || c.date > today) return false
      const h = habits.find(h => h.id === c.habit_id)
      return h != null && c.count >= h.target
    }).length
    const totalPossible = habits.length * daysElapsed
    const weekPct = totalPossible > 0 ? weekDone / totalPossible : 0

    type Msg = { text: string; priority: number }
    const candidates: Msg[] = []

    if (tenure === 'established') {
      const MILESTONES = [7, 14, 21, 30, 60, 90, 100, 180, 365]
      for (const h of habits) {
        const streak = calcStreak(h.id, h.target, habitComps)
        for (const milestone of MILESTONES) {
          const daysAway = milestone - streak
          if (daysAway > 0 && daysAway <= 2) {
            candidates.push({
              text: `you're ${daysAway} day${daysAway === 1 ? '' : 's'} away from your ${milestone}d streak on ${h.name}`,
              priority: 0,
            })
          }
        }
      }
    }

    if (winsCount === 0 && daysSinceMonday >= 3) {
      candidates.push({ text: "haven't logged wins yet — what went well?", priority: 1 })
    }

    let habitMsg = ''
    if (tenure === 'building') {
      if (weekPct >= 0.8)      habitMsg = 'strong start — you\'re building something real'
      else if (weekPct >= 0.5) habitMsg = 'finding your rhythm — keep going'
      else if (weekPct > 0)    habitMsg = 'still finding your rhythm — that\'s fine'
      else                     habitMsg = 'this week is still ahead of you'
    } else {
      if (weekPct >= 0.8)      habitMsg = 'strong week — you showed up when it counted'
      else if (weekPct >= 0.5) habitMsg = 'solid progress — consistency builds over time'
      else if (weekPct > 0)    habitMsg = 'gentle week — every small step still counts'
      else                     habitMsg = 'this week is still ahead of you'
    }
    if (winsCount >= 3) habitMsg += ` — and ${winsCount} wins logged`
    candidates.push({ text: habitMsg, priority: 2 })

    candidates.sort((a, b) => a.priority - b.priority)
    const top = candidates[0].priority
    const pool = candidates.filter(c => c.priority === top)
    return pool[seed % pool.length].text
  }, [habits, habitComps, winsCount, tenure, daysSinceJoined])

  if (habitsTotal === 0) {
    return (
      <div style={{
        background: 'var(--glass)', backdropFilter: 'blur(12px)',
        borderRadius: 20, padding: '22px 22px', marginBottom: 18,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14,
        animation: 'growFadeIn 0.4s ease both',
      }}>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--soft)', margin: 0, textAlign: 'center', lineHeight: 1.55, opacity: 0.8 }}>
          your growth story starts here
        </p>
        <button
          onClick={onAddHabit}
          style={{
            padding: '9px 22px', borderRadius: 12, border: 'none',
            background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
            color: 'var(--cream)', fontFamily: 'DM Sans, sans-serif',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.3px',
          }}
        >
          add a habit to begin
        </button>
      </div>
    )
  }

  const stats = [
    { value: `${habitsDone}/${habitsTotal}`, label: 'habits today',  ratio: habitsDone / habitsTotal,                        color: 'var(--rose)' },
    { value: `${winsCount}`,                 label: 'wins this week', ratio: Math.min(winsCount / 5, 1),                      color: 'rgba(200,168,112,0.9)' },
    { value: `${intentsCount}`,              label: 'intentions',     ratio: Math.min(intentsCount / 3, 1),                   color: 'rgba(108,78,138,0.72)' },
  ]

  return (
    <div style={{
      background: 'var(--glass)', backdropFilter: 'blur(12px)',
      borderRadius: 20, padding: '15px 18px', marginBottom: 18,
      position: 'relative', overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', right: 18, top: 12, opacity: 0.07, pointerEvents: 'none' }}>
        <svg width={48} height={56} viewBox="0 0 56 64" fill="none" color="var(--plum)">
          <path d="M28 60 Q26 40 28 20 Q30 10 28 2" stroke="currentColor" strokeWidth="1.5" fill="none"/>
          <path d="M28 40 Q14 30 16 44 Q22 50 28 40Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
          <path d="M28 26 Q42 18 40 32 Q34 36 28 26Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
          <path d="M28 13 Q38 6 36 18 Q31 21 28 13Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.5"/>
        </svg>
      </div>
      <div style={{ display: 'flex' }}>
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
            {s.ratio > 0 && (
              <div style={{ marginTop: 8, height: 2, borderRadius: 2, background: 'rgba(var(--rc),0.08)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 2, background: s.color,
                  width: `${s.ratio * 100}%`,
                  transition: 'width 0.65s cubic-bezier(0.4,0,0.2,1)',
                }} />
              </div>
            )}
          </div>
        ))}
      </div>
      {contextMsg && (
        <div style={{
          marginTop: 12, paddingTop: 10,
          borderTop: '1px solid rgba(var(--rc),0.06)',
          fontSize: 10.5, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif',
          lineHeight: 1.45, opacity: 0, animation: 'growFadeIn 0.6s ease 0.3s both',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {contextMsg}
        </div>
      )}
    </div>
  )
}

// ── Living Garden ────────────────────────────────────────────────────────────

const GARDEN_W = 320
const GARDEN_H = 140
const GROUND_Y = 108
const FLOWER_PALETTE = ['#c9957a', '#a888d0', '#8aaf8e', '#e8b070', '#8a5868', '#80b0d0']

function getSafeFlowerColor(iconIdx: number): string {
  return FLOWER_PALETTE[iconIdx % FLOWER_PALETTE.length]
}

type PlantState = 'bloom' | 'budding' | 'growing' | 'seedling' | 'wilted'

function getPlantState(rate: number): PlantState {
  if (rate >= 0.85) return 'bloom'
  if (rate >= 0.60) return 'budding'
  if (rate >= 0.40) return 'growing'
  if (rate >= 0.20) return 'seedling'
  return 'wilted'
}

function getPlantX(i: number, total: number): number {
  if (total <= 1) return GARDEN_W / 2
  const margin = 34
  return margin + (i / (total - 1)) * (GARDEN_W - margin * 2)
}

function Plant({ cx, state, color, allBloom, delay }: {
  cx: number; state: PlantState; color: string; allBloom: boolean; delay: number
}) {
  const stemH   = state === 'bloom' ? 44 : state === 'budding' ? 36 : state === 'growing' ? 28 : state === 'seedling' ? 18 : 16
  const stemBot = GROUND_Y
  const top     = stemBot - stemH
  const shouldSway = state === 'bloom' || state === 'budding' || state === 'growing'

  return (
    <g
      className={shouldSway ? 'garden-sway' : ''}
      style={shouldSway ? {
        transformBox: 'fill-box' as const,
        transformOrigin: '50% 100%',
        animation: `plantSway ${1.8 + delay * 0.35}s ease-in-out infinite`,
        animationDelay: `${delay * 0.28}s`,
      } : {}}
    >
      {state === 'wilted' ? (
        <path d={`M${cx} ${stemBot} C${cx - 1} ${stemBot - 6} ${cx + 3} ${top + 6} ${cx + 2} ${top}`}
          stroke={color} strokeWidth={1.2} strokeOpacity={0.45} fill="none" strokeLinecap="round" />
      ) : (
        <line x1={cx} y1={stemBot} x2={cx} y2={top + (state === 'bloom' ? 6 : 2)}
          stroke={color} strokeWidth={1.6} strokeOpacity={0.65} strokeLinecap="round" />
      )}

      {state === 'wilted' && (
        <ellipse cx={cx + 2} cy={top + 2} rx={3} ry={2} fill={color} fillOpacity={0.3} />
      )}

      {state === 'seedling' && (<>
        <path d={`M${cx} ${top + 10} C${cx - 8} ${top + 6} ${cx - 7} ${top - 2} ${cx} ${top + 2} Z`} fill={color} fillOpacity={0.5} />
        <path d={`M${cx} ${top + 10} C${cx + 8} ${top + 6} ${cx + 7} ${top - 2} ${cx} ${top + 2} Z`} fill={color} fillOpacity={0.5} />
      </>)}

      {state === 'growing' && (<>
        <path d={`M${cx} ${stemBot - 14} C${cx - 10} ${stemBot - 18} ${cx - 10} ${stemBot - 26} ${cx} ${stemBot - 20} Z`} fill={color} fillOpacity={0.55} />
        <path d={`M${cx} ${stemBot - 10} C${cx + 10} ${stemBot - 14} ${cx + 10} ${stemBot - 22} ${cx} ${stemBot - 18} Z`} fill={color} fillOpacity={0.55} />
        <ellipse cx={cx} cy={top + 2} rx={4} ry={5} fill={color} fillOpacity={0.55} />
      </>)}

      {state === 'budding' && (<>
        <path d={`M${cx} ${stemBot - 16} C${cx - 11} ${stemBot - 22} ${cx - 10} ${stemBot - 32} ${cx} ${stemBot - 26} Z`} fill={color} fillOpacity={0.6} />
        <path d={`M${cx} ${stemBot - 12} C${cx + 11} ${stemBot - 18} ${cx + 10} ${stemBot - 28} ${cx} ${stemBot - 24} Z`} fill={color} fillOpacity={0.6} />
        <ellipse cx={cx} cy={top + 2} rx={5.5} ry={7} fill={color} fillOpacity={0.55} />
        <ellipse cx={cx} cy={top - 1} rx={3.5} ry={5} fill={color} fillOpacity={0.9} />
      </>)}

      {state === 'bloom' && (<>
        <path d={`M${cx} ${stemBot - 22} C${cx - 12} ${stemBot - 28} ${cx - 12} ${stemBot - 42} ${cx} ${stemBot - 34} Z`} fill={color} fillOpacity={0.65} />
        <path d={`M${cx} ${stemBot - 18} C${cx + 12} ${stemBot - 24} ${cx + 12} ${stemBot - 38} ${cx} ${stemBot - 32} Z`} fill={color} fillOpacity={0.65} />
        {[0, 60, 120, 180, 240, 300].map((deg, pi) => {
          const rad = (deg * Math.PI) / 180
          const px  = cx + Math.cos(rad) * 9
          const py  = (top - 2) + Math.sin(rad) * 8
          return (
            <ellipse
              key={pi}
              className={allBloom ? 'garden-bloom' : ''}
              cx={px} cy={py} rx={4.5} ry={3}
              fill={color} fillOpacity={0.75}
              transform={`rotate(${deg}, ${px}, ${py})`}
              style={allBloom ? {
                animation: `bloomPulse ${1.3 + pi * 0.09}s ease-in-out infinite`,
                animationDelay: `${delay * 0.15 + pi * 0.05}s`,
              } : {}}
            />
          )
        })}
        <circle cx={cx} cy={top - 2} r={4.5} fill="#f8f0ec" />
        <circle cx={cx} cy={top - 2} r={2.8} fill={color} fillOpacity={0.88} />
      </>)}
    </g>
  )
}

function HabitGarden({ habits, habitComps }: {
  habits: Habit[]
  habitComps: HabitComp[]
}) {
  const [tooltip, setTooltip]       = useState<{ idx: number; x: number; y: number } | null>(null)
  const tooltipTimer                 = useRef<ReturnType<typeof setTimeout>>()
  const [bloomMoment, setBloomMoment] = useState(false)
  const bloomChecked                  = useRef(false)
  const [gardenMsg, setGardenMsg]    = useState(false)

  const today = localDateStr()
  const days: string[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today + 'T12:00:00')
    d.setDate(d.getDate() - i)
    days.push(d.toISOString().split('T')[0])
  }

  const habitStats = habits.map(h => {
    const scheduled = days.filter(d => {
      if (!h.days_of_week?.length) return true
      const dow = (new Date(d + 'T12:00:00').getDay() + 6) % 7
      return h.days_of_week.includes(dow)
    })
    const done = scheduled.filter(d =>
      (habitComps.find(c => c.habit_id === h.id && c.date === d)?.count ?? 0) >= h.target
    ).length
    return { habit: h, rate: scheduled.length > 0 ? done / scheduled.length : 0, done7: done, total7: scheduled.length }
  })

  const sorted = [...habitStats].sort((a, b) => b.rate - a.rate).slice(0, 6)

  useEffect(() => {
    if (bloomChecked.current) return
    bloomChecked.current = true
    if (new Date().getDay() !== 0) return
    const lsKey = `haven-garden-bloom-${today}`
    if (localStorage.getItem(lsKey)) return
    if (sorted.length === 0 || !sorted.every(s => s.rate >= 0.85)) return
    localStorage.setItem(lsKey, '1')
    setBloomMoment(true)
    setGardenMsg(true)
    setTimeout(() => setBloomMoment(false), 4000)
    setTimeout(() => setGardenMsg(false), 4400)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function handleTap(e: React.MouseEvent<SVGSVGElement>) {
    if (!sorted.length) return
    const rect    = e.currentTarget.getBoundingClientRect()
    const tapSVGX = ((e.clientX - rect.left) / rect.width) * GARDEN_W
    const positions = sorted.map((_, i) => getPlantX(i, sorted.length))
    const closest = positions.reduce((best, x, i) =>
      Math.abs(x - tapSVGX) < Math.abs(positions[best] - tapSVGX) ? i : best, 0)
    if (tooltipTimer.current) clearTimeout(tooltipTimer.current)
    const ttX = (positions[closest] / GARDEN_W) * rect.width
    const ttY = e.clientY - rect.top
    setTooltip({ idx: closest, x: ttX, y: ttY })
    tooltipTimer.current = setTimeout(() => setTooltip(null), 2000)
  }

  if (!habits.length) {
    return (
      <div style={{ margin: '0 0 18px', textAlign: 'center' }}>
        <svg width="100%" viewBox={`0 0 ${GARDEN_W} ${GARDEN_H}`} style={{ maxWidth: GARDEN_W, display: 'block', margin: '0 auto' }}>
          <path d={`M0 ${GROUND_Y + 8} Q${GARDEN_W / 2} ${GROUND_Y + 2} ${GARDEN_W} ${GROUND_Y + 8} L${GARDEN_W} ${GARDEN_H} L0 ${GARDEN_H} Z`} fill="rgba(138,175,142,0.07)" />
          <line x1={GARDEN_W / 2} y1={GROUND_Y} x2={GARDEN_W / 2} y2={GROUND_Y - 18} stroke="rgba(138,175,142,0.45)" strokeWidth={1.5} strokeLinecap="round" />
          <path d={`M${GARDEN_W / 2} ${GROUND_Y - 12} C${GARDEN_W / 2 - 8} ${GROUND_Y - 16} ${GARDEN_W / 2 - 7} ${GROUND_Y - 22} ${GARDEN_W / 2} ${GROUND_Y - 20} Z`} fill="rgba(138,175,142,0.38)" />
          <path d={`M${GARDEN_W / 2} ${GROUND_Y - 12} C${GARDEN_W / 2 + 8} ${GROUND_Y - 16} ${GARDEN_W / 2 + 7} ${GROUND_Y - 22} ${GARDEN_W / 2} ${GROUND_Y - 20} Z`} fill="rgba(138,175,142,0.38)" />
        </svg>
        <div style={{ fontSize: 11, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.7, marginTop: 4 }}>
          add a habit to start your garden
        </div>
      </div>
    )
  }

  return (
    <div style={{ margin: '0 0 20px', position: 'relative' }}>
      <svg
        width="100%"
        viewBox={`0 0 ${GARDEN_W} ${GARDEN_H}`}
        style={{ maxWidth: GARDEN_W, display: 'block', cursor: 'pointer', overflow: 'visible' }}
        onClick={handleTap}
      >
        <path
          d={`M0 ${GROUND_Y + 8} Q${GARDEN_W / 2} ${GROUND_Y + 2} ${GARDEN_W} ${GROUND_Y + 8} L${GARDEN_W} ${GARDEN_H} L0 ${GARDEN_H} Z`}
          fill="rgba(138,175,142,0.07)"
        />
        <path
          d={`M0 ${GROUND_Y + 8} Q${GARDEN_W / 2} ${GROUND_Y + 2} ${GARDEN_W} ${GROUND_Y + 8}`}
          fill="none" stroke="rgba(138,175,142,0.15)" strokeWidth={1}
        />
        {sorted.map((s, i) => (
          <Plant
            key={s.habit.id}
            cx={getPlantX(i, sorted.length)}
            state={getPlantState(s.rate)}
            color={getSafeFlowerColor(s.habit.icon_idx)}
            allBloom={bloomMoment}
            delay={i}
          />
        ))}
        {bloomMoment && sorted.map((s, i) => {
          if (getPlantState(s.rate) !== 'bloom') return null
          const cx = getPlantX(i, sorted.length)
          return (
            <ellipse
              key={`drop-${i}`}
              className="garden-drop"
              cx={cx + 7} cy={GROUND_Y - 52 - (i % 2) * 10}
              rx={2} ry={3}
              fill={getSafeFlowerColor(s.habit.icon_idx)} fillOpacity={0.55}
              style={{
                animation: `dropletFloat ${1.1 + i * 0.18}s ease-in-out infinite`,
                animationDelay: `${i * 0.22}s`,
              }}
            />
          )
        })}
      </svg>

      {tooltip !== null && (() => {
        const s = sorted[tooltip.idx]
        if (!s) return null
        return (
          <div style={{
            position: 'absolute',
            left: tooltip.x,
            top: Math.max(4, tooltip.y - 52),
            transform: 'translateX(-50%)',
            background: 'rgba(48,30,62,0.88)',
            backdropFilter: 'blur(8px)',
            color: '#f5f0f8',
            borderRadius: 10,
            padding: '6px 12px',
            fontSize: 11,
            fontFamily: 'DM Sans, sans-serif',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 30,
            animation: 'growFadeIn 0.18s ease',
          }}>
            <div style={{ fontWeight: 600 }}>{s.habit.name}</div>
            <div style={{ opacity: 0.72, marginTop: 1 }}>{s.done7}/{s.total7} this week</div>
          </div>
        )
      })()}

      {gardenMsg && (
        <div
          className="garden-msg"
          style={{
            position: 'absolute', top: 6, left: 0, right: 0,
            textAlign: 'center', fontSize: 11.5, color: 'var(--mauve)',
            fontStyle: 'italic', fontFamily: 'DM Sans, sans-serif',
            animation: 'gardenMsg 4.4s ease forwards',
            pointerEvents: 'none',
          }}
        >
          your garden is in full bloom ✦
        </div>
      )}
    </div>
  )
}

// ── Habits today ring ─────────────────────────────────────────────────────────

function HabitsTodayBar({ habits, habitComps }: {
  habits: Habit[]
  habitComps: { habit_id: string; date: string; count: number }[]
}) {
  const today = localDateStr()
  const doneCount = habits.filter(h =>
    (habitComps.find(c => c.habit_id === h.id && c.date === today)?.count ?? 0) >= h.target
  ).length
  const total = habits.length
  const allDone = doneCount === total && total > 0
  const pct = total > 0 ? doneCount / total : 0

  const SIZE = 56, R = 22, CIRC = 2 * Math.PI * R
  const dashOffset = CIRC * (1 - pct)
  const color = allDone ? 'var(--sage-d)' : 'rgba(138,175,142,0.7)'

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
      <div style={{ position: 'relative', width: SIZE, height: SIZE, flexShrink: 0 }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(138,175,142,0.15)" strokeWidth={3.5} />
          {pct > 0 && (
            <circle
              cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none"
              stroke={color} strokeWidth={3.5}
              strokeDasharray={CIRC} strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 0.5s ease, stroke 0.3s ease' }}
            />
          )}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'DM Sans, sans-serif', color: allDone ? 'var(--sage-d)' : 'var(--plum)', lineHeight: 1, transition: 'color 0.3s' }}>
            {Math.round(pct * 100)}%
          </span>
        </div>
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 600, fontFamily: 'DM Sans, sans-serif', color: allDone ? 'var(--sage-d)' : 'var(--plum)', marginBottom: 2, transition: 'color 0.3s' }}>
          {allDone ? '✦ all done' : `${doneCount} of ${total} today`}
        </div>
        <div style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.65 }}>
          {allDone ? 'great consistency' : doneCount === 0 ? 'ready when you are' : 'keep going'}
        </div>
      </div>
    </div>
  )
}

// ── Habit ring icon ───────────────────────────────────────────────────────────

function HabitRingIcon({ habit, done, skipped, streak, onToggle, onLongPress, hasSparkle, sparkleKey }: {
  habit: Habit; done: boolean; skipped: boolean; streak: number
  onToggle: () => void; onLongPress: () => void
  hasSparkle: boolean; sparkleKey: number
}) {
  const SIZE = 44, R = 17
  const CIRC = 2 * Math.PI * R
  const ringColor = skipped ? 'rgba(var(--rc),0.3)' : streak >= 30 ? 'rgba(196,148,60,0.90)' : streak >= 7 ? 'var(--sage)' : 'rgba(138,175,142,0.45)'
  const ic = ICONS[habit.icon_idx] ?? ICONS[0]

  const pressTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pulseTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didLongPress = useRef(false)
  const [pulsing, setPulsing] = useState(false)

  const prevDoneRef = useRef(done)
  const [warming, setWarming] = useState(false)
  useEffect(() => {
    if (!prevDoneRef.current && done) {
      setWarming(true)
      const t = setTimeout(() => setWarming(false), 320)
      return () => clearTimeout(t)
    }
    prevDoneRef.current = done
  }, [done])

  function startPress() {
    didLongPress.current = false
    pulseTimer.current = setTimeout(() => setPulsing(true), 300)
    pressTimer.current = setTimeout(() => {
      didLongPress.current = true
      setPulsing(false)
      onLongPress()
    }, 500)
  }

  function endPress() {
    if (pulseTimer.current) clearTimeout(pulseTimer.current)
    if (pressTimer.current) clearTimeout(pressTimer.current)
    setPulsing(false)
    if (!didLongPress.current) onToggle()
    didLongPress.current = false
  }

  function cancelPress() {
    if (pulseTimer.current) clearTimeout(pulseTimer.current)
    if (pressTimer.current) clearTimeout(pressTimer.current)
    setPulsing(false)
    didLongPress.current = false
  }

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <style>{`@keyframes ring-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}`}</style>
      <button
        onPointerDown={startPress}
        onPointerUp={endPress}
        onPointerLeave={cancelPress}
        onContextMenu={e => e.preventDefault()}
        style={{
          width: SIZE, height: SIZE, background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          position: 'relative', display: 'block', touchAction: 'none',
          animation: pulsing ? 'ring-pulse 0.4s ease-in-out infinite' : 'none',
        }}
      >
        <svg
          width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}
          style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}
        >
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(138,175,142,0.15)" strokeWidth={2.5} />
          <circle
            cx={SIZE / 2} cy={SIZE / 2} r={R}
            fill="none" stroke={ringColor} strokeWidth={2.5}
            strokeDasharray={skipped ? `${CIRC * 0.25} ${CIRC * 0.75}` : CIRC}
            strokeDashoffset={done ? 0 : skipped ? 0 : CIRC}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.45s cubic-bezier(0.4,0,0.2,1), stroke 0.3s ease' }}
          />
        </svg>
        <div style={{
          position: 'absolute', inset: 6, borderRadius: '50%',
          background: ic.bg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: done ? 1 : skipped ? 0.3 : 0.55,
          transition: 'opacity 0.3s ease',
        }}>
          <svg
            viewBox="0 0 24 24" width={13} height={13} fill="none"
            stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
            dangerouslySetInnerHTML={{ __html: ic.path }}
          />
        </div>
        {warming && (
          <div
            className="habit-warm"
            style={{
              position: 'absolute', inset: 6, borderRadius: '50%',
              background: 'rgba(201,149,122,0.45)',
              pointerEvents: 'none',
            }}
          />
        )}
      </button>
      {hasSparkle && <SparkleParticles sparkleKey={sparkleKey} palette={HABIT_BURST_COLORS} duration={400} />}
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
  grace_used_month?: string | null
}

type HabitModalState = { type: 'add' } | { type: 'edit'; habit: Habit }

type HabitComp = { habit_id: string; date: string; count: number; status?: 'completed' | 'skipped' | 'grace' }

function calcStreak(habitId: string, target: number, comps: HabitComp[]): number {
  const doneSet = new Set(comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date))
  const skipSet = new Set(comps.filter(c => c.habit_id === habitId && (c.status === 'skipped' || c.status === 'grace')).map(c => c.date))
  const today = localDateStr()
  let streak = 0
  const d = new Date(today + 'T12:00:00')
  for (let i = 0; i < 365; i++) {
    const ds = d.toISOString().split('T')[0]
    if (skipSet.has(ds)) { d.setDate(d.getDate() - 1); continue }
    if (!doneSet.has(ds)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

// Streak as of the day before `beforeDate` — used for grace-day eligibility check
function calcStreakBeforeDate(habitId: string, target: number, comps: HabitComp[], beforeDate: string): number {
  const doneSet = new Set(comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date))
  const skipSet = new Set(comps.filter(c => c.habit_id === habitId && (c.status === 'skipped' || c.status === 'grace')).map(c => c.date))
  const d = new Date(beforeDate + 'T12:00:00')
  d.setDate(d.getDate() - 1)
  let streak = 0
  for (let i = 0; i < 365; i++) {
    const ds = d.toISOString().split('T')[0]
    if (skipSet.has(ds)) { d.setDate(d.getDate() - 1); continue }
    if (!doneSet.has(ds)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

function getMilestoneBadge(streak: number): number | null {
  let badge: number | null = null
  for (const m of [3, 7, 14, 30, 60, 100]) { if (streak >= m) badge = m }
  return badge
}

function getWeekSkipCount(habitId: string, comps: HabitComp[]): number {
  const d = new Date(); const dow = d.getDay()
  const mon = new Date(d); mon.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1))
  const monStr = mon.toISOString().split('T')[0]
  return comps.filter(c => c.habit_id === habitId && c.status === 'skipped' && c.date >= monStr).length
}

function calcBestStreak(habitId: string, target: number, comps: HabitComp[]): number {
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

function AllHabitsHeatmap({ habits, comps, joinedAt }: {
  habits: Habit[]
  comps: HabitComp[]
  joinedAt: Date | null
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
          <div style={{ display: 'flex', gap: 3, marginBottom: 6 }}>
            {DOW.map((l, i) => (
              <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 9, fontWeight: 600, color: 'var(--soft)', opacity: 0.4, fontFamily: 'DM Sans, sans-serif' }}>
                {l}
              </div>
            ))}
          </div>

          {/* One calendar block per habit */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {habits.map(habit => {
              const ic = ICONS[habit.icon_idx ?? 0] ?? ICONS[0]
              const doneSet = new Set(comps.filter(c => c.habit_id === habit.id && c.count >= habit.target).map(c => c.date))
              const skipSet = new Set(comps.filter(c => c.habit_id === habit.id && c.status === 'skipped').map(c => c.date))
              const streak = calcStreak(habit.id, habit.target, comps)
              const doneThisMonth = Array.from(doneSet).filter(d => d.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)).length

              return (
                <div key={habit.id}>
                  {/* Name + stats row — name wraps freely */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                    <div style={{ fontSize: 10, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.35, fontFamily: 'DM Sans, sans-serif', flex: 1 }}>
                      {habit.name}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                      {streak > 0 && (
                        <span style={{ fontSize: 9, fontWeight: 600, color: streak >= 30 ? 'rgba(196,148,60,0.9)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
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
                          // Hide cells before the user joined — no phantom empty history
                          const joinedStr = joinedAt ? joinedAt.toISOString().split('T')[0] : '1970-01-01'
                          if (dateStr < joinedStr) {
                            return <div key={di} style={{ flex: 1, height: 14 }} />
                          }
                          const done = doneSet.has(dateStr)
                          const skipped = !done && skipSet.has(dateStr)
                          const future = dateStr > today
                          const isToday = day === todayDay
                          return (
                            <div key={di} style={{
                              flex: 1, height: 14, borderRadius: 4,
                              background: done ? ic.stroke : skipped ? 'rgba(var(--rc),0.28)' : 'rgba(var(--rc),0.09)',
                              opacity: future ? 0.4 : skipped ? 0.55 : 1,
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
            colored = done · muted = skipped · faint = missed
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

interface DbGrowRow { id: string; type: string; icon_idx: number; label: string; note: string; stage?: string; category?: string; due_date?: string; milestones?: unknown }
interface DbWinRow  { id: string; text: string; created_at?: string }

function rowToItem(r: DbGrowRow): GrowItem {
  return {
    id: r.id, type: r.type as 'learn' | ContentType,
    iconIdx: r.icon_idx, label: r.label, note: r.note,
    stage:      (r.stage    as GrowStage    | undefined) ?? 'exploring',
    category:   (r.category as GrowCategory | undefined) ?? 'other',
    dueDate:    r.due_date ?? undefined,
    milestones: Array.isArray(r.milestones) ? (r.milestones as Milestone[]) : [],
  }
}

// ── Modal type ────────────────────────────────────────────────────────────────

type GrowModal =
  | { type: 'add-learn' }
  | { type: 'edit-learn';  item: GrowItem }
  | { type: 'add-read' }
  | { type: 'edit-read';   item: GrowItem }
  | { type: 'add-intent' }
  | { type: 'edit-intent'; item: GrowItem }
  | { type: 'add-win' }

// ── Main page ─────────────────────────────────────────────────────────────────

export default function GrowPage() {
  const { tenure, daysSinceJoined, joinedAt } = useDailyContext()

  const [learn,   setLearn]   = useState<GrowItem[]>(DEFAULT_LEARN)
  const [wins,    setWins]    = useState<Win[]>(DEFAULT_WINS)
  const [intents, setIntents] = useState<GrowItem[]>(DEFAULT_INTENTS)

  const [learnOpen,   setLearnOpen]   = useState(true)
  const [readOpen,    setReadOpen]    = useState(true)
  const [winsOpen,    setWinsOpen]    = useState(true)
  const [monthGoalsOpen, setMonthGoalsOpen] = useState(true)

  const [learnEditing,        setLearnEditing]        = useState(false)
  const [readEditing,         setReadEditing]         = useState(false)
  const [winsEditing,         setWinsEditing]         = useState(false)
  const [learnFilter,         setLearnFilter]         = useState<GrowCategory | 'all'>('all')
  const [readFilter,          setReadFilter]          = useState<ContentType | 'all'>('all')
  const [showCompletedLearn,  setShowCompletedLearn]  = useState(false)
  const [showCompletedRead,   setShowCompletedRead]   = useState(false)
  const [showWinsHistory,     setShowWinsHistory]     = useState(false)
  const [monthlyGoals,        setMonthlyGoals]        = useState<MonthlyGoal[]>([])
  const [monthGoalInput,      setMonthGoalInput]      = useState('')
  const [showCompletedGoals,  setShowCompletedGoals]  = useState(false)
  const [showNewMonthPrompt,  setShowNewMonthPrompt]  = useState(false)
  const [carryForwardGoals,   setCarryForwardGoals]   = useState<MonthlyGoal[]>([])
  const monthlyGoalsAllRef = useRef<Record<string, MonthlyGoal[]>>({})

  // Modal state
  const [modal,            setModal]            = useState<GrowModal | null>(null)
  const [itemLabel,        setItemLabel]        = useState('')
  const [itemNote,         setItemNote]         = useState('')
  const [itemIcon,         setItemIcon]         = useState(0)
  const [itemCat,          setItemCat]          = useState<GrowCategory>('work')
  const [itemDue,          setItemDue]          = useState('')
  const [itemContentType,  setItemContentType]  = useState<'learn' | ContentType>('learn')
  const [itemReadStage,    setItemReadStage]    = useState<'exploring' | 'learning' | 'done'>('exploring')
  const [winText,          setWinText]          = useState('')

  const [loaded, setLoaded] = useState(false)
  const [dismissedMilestones, setDismissedMilestones] = useState<Set<string>>(new Set())
  const { toast, showToast } = useToast()

  // Habits
  const [habits,        setHabits]        = useState<Habit[]>([])
  const [habitComps,    setHabitComps]    = useState<HabitComp[]>([])
  const [skipSheet,     setSkipSheet]     = useState<Habit | null>(null)
  const [whyOpenId,     setWhyOpenId]     = useState<string | null>(null)
  const [habitModal,    setHabitModal]    = useState<HabitModalState | null>(null)
  const [sparkleHabitId, setSparkleHabitId] = useState<string | null>(null)
  const [completionMsg, setCompletionMsg] = useState<{ habitId: string; msg: string } | null>(null)
  const { sparkleKey, trigger: triggerSparkle } = useSparkle()

  const [habitsSectionGlow, setHabitsSectionGlow] = useState(false)
  const [showAllDoneMsg,    setShowAllDoneMsg]    = useState(false)
  const prevHabitsAllDone = useRef(false)
  const [newWinId, setNewWinId] = useState<string | null>(null)

  const graceCheckedRef    = useRef(false)
  const [graceProtectedId, setGraceProtectedId] = useState<string | null>(null)

  const HABIT_COMPLETION_MSGS = [
    "that's the one ✦",
    "brick by brick ✦",
    "you showed up ✦",
    "it counts ✦",
    "that's growth ✦",
    "keep going ✦",
  ]

  const [currentMins] = useState(() => { const now = new Date(); return now.getHours() * 60 + now.getMinutes() })
  const [eveningCutoff, setEveningCutoff] = useState(1260)
  const isNight = currentMins < 360 || currentMins >= eveningCutoff

  const [userId, setUserId] = useState<string | null>(null)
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
      sbRef.current = sb; userIdRef.current = user.id; setUserId(user.id)
      const heatmapStart = (() => { const d = new Date(); d.setDate(d.getDate() - 112); return d.toISOString().split('T')[0] })()
      const [{ data: items }, { data: winsData }, { data: settingsData }, { data: habitsData }, { data: compsData }] = await Promise.all([
        sb.from('grow_items').select('id, type, icon_idx, label, note, stage, category, due_date, milestones').eq('user_id', user.id).order('created_at'),
        sb.from('wins').select('id, text, created_at').eq('user_id', user.id).order('created_at'),
        // Fetch base settings separately from monthly_goals so a missing column
        // doesn't prevent evening_cutoff / weekly_intentions from loading.
        sb.from('user_settings').select('weekly_intentions, evening_cutoff').eq('user_id', user.id).maybeSingle(),
        sb.from('habits').select('*').eq('user_id', user.id).order('sort_order'),
        sb.from('habit_completions').select('habit_id,date,count,status').eq('user_id', user.id).gte('date', heatmapStart),
      ])
      if (habitsData) setHabits(habitsData as Habit[])
      if (compsData) setHabitComps(compsData as HabitComp[])
      const learnRows  = (items ?? []).filter((r: { type: string } & DbGrowRow) => r.type === 'learn' || isContentType(r.type)).map(rowToItem)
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
      if (typeof settingsData?.evening_cutoff === 'number') setEveningCutoff(settingsData.evening_cutoff)
      if (settingsData?.weekly_intentions) {
        const map = settingsData.weekly_intentions as Record<string, string>
        weeklyIntentionsRef.current = map
        setWeeklyIntention(map[getMondayOfWeek()] ?? '')
      }
      // monthly_goals lives in its own query so a missing column doesn't break
      // the settings load above. Once the SQL migration is run this always works.
      const { data: goalsSettings } = await sb.from('user_settings')
        .select('monthly_goals').eq('user_id', user.id).maybeSingle()
      const yearMonth = new Date().toISOString().slice(0, 7)
      if (goalsSettings?.monthly_goals) {
        const allGoals = goalsSettings.monthly_goals as Record<string, MonthlyGoal[]>
        monthlyGoalsAllRef.current = allGoals
        const currentGoals = allGoals[yearMonth] ?? []
        setMonthlyGoals(currentGoals)
        const prevYM = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) })()
        const prevIncomplete = (allGoals[prevYM] ?? []).filter(g => !g.done)
        if (currentGoals.length === 0 && prevIncomplete.length > 0) {
          setShowNewMonthPrompt(true)
          setCarryForwardGoals(prevIncomplete)
        }
      }
      setLoaded(true)
    }
    boot()
  }, [])

  // ── Modal open ────────────────────────────────────────────────────────────
  function openModal(m: GrowModal) {
    const item = (m.type === 'edit-learn' || m.type === 'edit-intent' || m.type === 'edit-read') ? m.item : null
    setItemLabel(item?.label ?? ''); setItemNote(item?.note ?? ''); setItemIcon(item?.iconIdx ?? 0)
    setItemCat(item?.category ?? 'work'); setItemDue(item?.dueDate ?? '')
    if ((m.type === 'edit-learn' || m.type === 'edit-read') && item) {
      setItemContentType(item.type)
      setItemReadStage((item.stage === 'learning' || item.stage === 'done') ? item.stage : 'exploring')
    } else if (m.type === 'add-read') {
      setItemContentType('book')
      setItemReadStage('exploring')
    } else {
      setItemContentType('learn')
      setItemReadStage('exploring')
    }
    setWinText('')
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

  const _todayDow     = new Date().getDay()
  const _visibleToday = habits.filter(h => !h.days_of_week?.length || h.days_of_week.includes(_todayDow))
  const habitsAllDone = _visibleToday.length > 0 && _visibleToday.every(h => (habitComps.find(c => c.habit_id === h.id && c.date === localDateStr())?.count ?? 0) >= h.target)

  useEffect(() => {
    if (!prevHabitsAllDone.current && habitsAllDone) {
      setHabitsSectionGlow(true)
      setShowAllDoneMsg(true)
      const t1 = setTimeout(() => setHabitsSectionGlow(false), 600)
      const t2 = setTimeout(() => setShowAllDoneMsg(false), 3200)
      return () => { clearTimeout(t1); clearTimeout(t2) }
    }
    prevHabitsAllDone.current = habitsAllDone
  }, [habitsAllDone])

  // One-time grace-day check — runs once after initial load completes
  useEffect(() => {
    if (!loaded || graceCheckedRef.current) return
    graceCheckedRef.current = true
    const sb = sbRef.current; const uid = userIdRef.current
    if (!sb || !uid) return

    const today       = localDateStr()
    const dy          = new Date(); dy.setDate(dy.getDate() - 1)
    const yesterday   = dy.toISOString().split('T')[0]
    const thisMonth   = today.slice(0, 7)
    const yDow        = (new Date().getDay() + 6) % 7  // yesterday's day-of-week (0=Mon)

    const toApply = habits.filter(h => {
      if (h.grace_used_month === thisMonth) return false
      if (habitComps.find(c => c.habit_id === h.id && c.date === yesterday)) return false
      if (h.days_of_week?.length && !h.days_of_week.includes(yDow)) return false
      return calcStreakBeforeDate(h.id, h.target, habitComps, yesterday) >= 7
    })

    if (!toApply.length) return

    const graceComps: HabitComp[] = toApply.map(h => ({ habit_id: h.id, date: yesterday, count: 0, status: 'grace' }))
    setHabitComps(prev => [...prev, ...graceComps])
    setHabits(prev => prev.map(h => toApply.find(ta => ta.id === h.id) ? { ...h, grace_used_month: thisMonth } : h))
    setGraceProtectedId(toApply[0].id)
    setTimeout(() => setGraceProtectedId(null), 2600)

    toApply.forEach(async h => {
      await sb.from('habit_completions').upsert(
        { habit_id: h.id, date: yesterday, count: 0, user_id: uid, status: 'grace' },
        { onConflict: 'habit_id,date' }
      )
      await sb.from('habits').update({ grace_used_month: thisMonth }).eq('id', h.id)
    })
  }, [loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── CRUD: grow items ──────────────────────────────────────────────────────
  async function saveGrowItem() {
    if (!itemLabel.trim() || !modal) return
    const m          = modal
    const isLearnMod = m.type === 'add-learn'  || m.type === 'edit-learn' || m.type === 'add-read' || m.type === 'edit-read'
    const isEdit     = m.type === 'edit-learn' || m.type === 'edit-intent' || m.type === 'edit-read'
    const isContent  = isLearnMod && isContentType(itemContentType)
    const setter     = isLearnMod ? setLearn : setIntents

    const patch = isContent
      ? { icon_idx: 0, label: itemLabel.trim(), note: itemNote.trim(), stage: itemReadStage }
      : {
          icon_idx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(),
          ...(isLearnMod ? { category: itemCat } : {}),
          ...(!isLearnMod && itemDue ? { due_date: itemDue } : { due_date: null }),
        }

    try {
      if (sbRef.current && userIdRef.current) {
        if (isEdit) {
          const item = (m as { item: GrowItem }).item
          const { error } = await sbRef.current.from('grow_items').update(patch).eq('id', item.id)
          if (error) throw error
          if (isContent) {
            setLearn(p => p.map(x => x.id !== item.id ? x : { ...x, label: itemLabel.trim(), note: itemNote.trim(), stage: itemReadStage }))
          } else {
            setter(p => p.map(x => x.id !== item.id ? x : { ...x, iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), category: isLearnMod ? itemCat : x.category, dueDate: !isLearnMod ? (itemDue || undefined) : x.dueDate }))
          }
        } else {
          const type = isContent ? itemContentType : (isLearnMod ? 'learn' : 'intent')
          const { data, error } = await sbRef.current.from('grow_items').insert({ user_id: userIdRef.current, type, ...patch, ...(isLearnMod && !isContent ? { stage: 'exploring' } : {}) }).select('id').single()
          if (error) throw error
          if (data) setter(p => [...p, { id: data.id, type: type as 'learn' | ContentType, iconIdx: isContent ? 0 : itemIcon, label: itemLabel.trim(), note: itemNote.trim(), stage: isLearnMod ? (isContent ? itemReadStage : 'exploring') : undefined, category: isLearnMod && !isContent ? itemCat : undefined, dueDate: !isLearnMod ? (itemDue || undefined) : undefined, milestones: [] }])
        }
      } else {
        if (isEdit) {
          const item = (m as { item: GrowItem }).item
          if (isContent) {
            setLearn(p => p.map(x => x.id !== item.id ? x : { ...x, label: itemLabel.trim(), note: itemNote.trim(), stage: itemReadStage }))
          } else {
            setter(p => p.map(x => x.id !== item.id ? x : { ...x, iconIdx: itemIcon, label: itemLabel.trim(), note: itemNote.trim(), category: isLearnMod ? itemCat : x.category, dueDate: !isLearnMod ? (itemDue || undefined) : x.dueDate }))
          }
        } else {
          const type = isContent ? itemContentType : (isLearnMod ? 'learn' : 'intent')
          setter(p => [...p, { id: uid(), type: type as 'learn' | ContentType, iconIdx: isContent ? 0 : itemIcon, label: itemLabel.trim(), note: itemNote.trim(), stage: isLearnMod ? (isContent ? itemReadStage : 'exploring') : undefined, category: isLearnMod && !isContent ? itemCat : undefined, dueDate: !isLearnMod ? (itemDue || undefined) : undefined, milestones: [] }])
        }
      }
      setModal(null)
    } catch { showToast('couldn\'t save — try again') }
  }

  function advanceLearnStage(id: string) {
    const item = learn.find(x => x.id === id)
    if (!item) return
    const stage = item.stage ?? 'exploring'
    // Content items skip 'practicing'; cycle exploring→learning→done→exploring
    const next: GrowStage = isContentType(item.type)
      ? (stage === 'exploring' ? 'learning' : stage === 'learning' ? 'done' : 'exploring')
      : STAGE_STYLE[stage].next
    setLearn(prev => prev.map(x => x.id === id ? { ...x, stage: next } : x))
    sbRef.current?.from('grow_items').update({ stage: next }).eq('id', id).then(() => {})
  }

  // ── CRUD: wins ────────────────────────────────────────────────────────────
  async function saveWin() {
    if (!winText.trim()) return
    const date = localDateStr()
    try {
      if (sbRef.current && userIdRef.current) {
        const { data, error } = await sbRef.current.from('wins').insert({ user_id: userIdRef.current, text: winText.trim() }).select('id').single()
        if (error) throw error
        if (data) {
          setWins(p => [...p, { id: data.id, text: winText.trim(), date }])
          setNewWinId(data.id)
          setTimeout(() => setNewWinId(null), 1300)
        }
      } else {
        const id = uid()
        setWins(p => [...p, { id, text: winText.trim(), date }])
        setNewWinId(id)
        setTimeout(() => setNewWinId(null), 1300)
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

  async function editWin(id: string, text: string) {
    setWins(p => p.map(w => w.id === id ? { ...w, text } : w))
    if (sbRef.current) {
      const { error } = await sbRef.current.from('wins').update({ text }).eq('id', id)
      if (error) showToast('couldn\'t save — try again')
    }
  }

  async function saveMonthlyGoals(goals: MonthlyGoal[]) {
    setMonthlyGoals(goals)
    const yearMonth = new Date().toISOString().slice(0, 7)
    monthlyGoalsAllRef.current[yearMonth] = goals
    if (!sbRef.current || !userIdRef.current) return
    const { error } = await sbRef.current.from('user_settings').upsert(
      { user_id: userIdRef.current, monthly_goals: monthlyGoalsAllRef.current },
      { onConflict: 'user_id' }
    )
    if (error) showToast("couldn’t save goals — tap to retry")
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
      const msg = HABIT_COMPLETION_MSGS[Math.floor(Math.random() * HABIT_COMPLETION_MSGS.length)]
      setCompletionMsg({ habitId: habit.id, msg })
      setTimeout(() => setCompletionMsg(null), 2000)
      const newStreak = calcStreak(habit.id, habit.target, newComps)
      const milestone = [3, 7, 14, 30, 60, 100].find(m => newStreak === m)
      if (milestone) {
        // Silent auto-win — once per milestone per habit
        const lsKey = `haven-milestone-win-${habit.id}-${milestone}`
        if (!localStorage.getItem(lsKey)) {
          localStorage.setItem(lsKey, '1')
          const winText = `${milestone} day streak on ${habit.name} ✦`
          const date = localDateStr()
          sb.from('wins').insert({ user_id: uid, text: winText }).select('id').single().then(({ data: wd }) => {
            const winId = wd?.id ?? (Math.random().toString(36).slice(2))
            setWins(prev => [...prev, { id: winId, text: winText, date }])
          })
        }
        const milestoneLabels: Record<number, string> = {
          3: 'three days in a row ✦', 7: '7 days in a row — your consistency is showing',
          14: 'two weeks strong — it\'s becoming part of you', 30: '30 shots in — this one\'s yours to keep',
          60: '60 shots. this isn\'t a habit anymore — it\'s who you are', 100: '100 shots. you brewed something real.',
        }
        setTimeout(() => showToast(milestoneLabels[milestone]), 400)
      }
    }
    if (next === 0) {
      await sb.from('habit_completions').delete().eq('habit_id', habit.id).eq('date', today).eq('user_id', uid)
    } else {
      await sb.from('habit_completions').upsert(
        { habit_id: habit.id, date: today, count: next, user_id: uid, status: 'completed' },
        { onConflict: 'habit_id,date' }
      )
    }
  }

  async function handleHabitSkip(habit: Habit) {
    const sb = sbRef.current; const uid = userIdRef.current
    if (!sb || !uid) return
    const today = localDateStr()
    const filtered = habitComps.filter(c => !(c.habit_id === habit.id && c.date === today))
    const newComps = [...filtered, { habit_id: habit.id, date: today, count: 0, status: 'skipped' as const }]
    setHabitComps(newComps)
    setSkipSheet(null)
    await sb.from('habit_completions').upsert(
      { habit_id: habit.id, date: today, count: 0, user_id: uid, status: 'skipped' },
      { onConflict: 'habit_id,date' }
    )
    showToast('rest noted ✦')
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
  const workItems        = learn.filter(x => !isContentType(x.type))
  const readItems        = learn.filter(x => isContentType(x.type))
  const filteredLearn    = learnFilter === 'all' ? workItems : workItems.filter(l => l.category === learnFilter)
  const filteredRead     = readFilter === 'all' ? readItems : readItems.filter(r => r.type === readFilter)
  const activeLearn      = filteredLearn.filter(item => (item.stage ?? 'exploring') !== 'done')
  const completedLearn   = workItems.filter(item => (item.stage ?? 'exploring') === 'done')
  const activeRead       = filteredRead.filter(item => (item.stage ?? 'exploring') !== 'done')
  const completedRead    = readItems.filter(item => (item.stage ?? 'exploring') === 'done')
  const activeGoals      = monthlyGoals.filter(g => !g.done)
  const doneGoals        = monthlyGoals.filter(g => g.done)
  const monday           = getMondayOfWeek()
  const todayStr         = localDateStr()
  const habitsDone       = habits.filter(h => (habitComps.find(c => c.habit_id === h.id && c.date === todayStr)?.count ?? 0) >= h.target).length
  const thisWeekWins     = wins.filter(w => w.date && w.date >= monday)
  const pastWins         = wins.filter(w => !w.date || w.date < monday)
  const isWin            = modal?.type === 'add-win'
  const isReadModal      = modal?.type === 'add-read'  || modal?.type === 'edit-read'
  const isLearnModal     = modal?.type === 'add-learn' || modal?.type === 'edit-learn' || isReadModal
  const isGrowItemModal  = modal !== null && !isWin

  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }
        @keyframes dotSlideIn { from { opacity:0; transform:translateX(-6px) } to { opacity:1; transform:translateX(0) } }
        @keyframes ringPulse { 0%,100% { transform:scale(1) } 50% { transform:scale(1.12) } }
        @keyframes fadeInScale { from { opacity:0; transform:scale(0.95) } to { opacity:1; transform:scale(1) } }
        @keyframes growFadeIn { from { opacity:0 } to { opacity:1 } }
        @keyframes graceShieldFade { 0%{opacity:0} 15%{opacity:1} 75%{opacity:1} 100%{opacity:0} }
        @media (prefers-reduced-motion: reduce) { [style*="graceShieldFade"] { animation:none!important;opacity:0!important } }
        @keyframes plantSway { 0%,100%{transform:rotate(-2.5deg)} 50%{transform:rotate(2.5deg)} }
        @keyframes bloomPulse { 0%,100%{opacity:0.7} 50%{opacity:1} }
        @keyframes dropletFloat { 0%{opacity:0.55;transform:translateY(0)} 50%{opacity:0.8;transform:translateY(-8px)} 100%{opacity:0;transform:translateY(-16px)} }
        @keyframes gardenMsg { 0%{opacity:0} 12%{opacity:1} 72%{opacity:1} 100%{opacity:0} }
        @media (prefers-reduced-motion: reduce) {
          .garden-sway { animation:none!important; }
          .garden-bloom { animation:none!important; }
          .garden-drop { animation:none!important; opacity:0!important; }
          .garden-msg { animation:none!important; opacity:0!important; }
        }
      `}</style>

      <div className="min-h-screen pb-28 page-enter">
        <TopNav />
        <main className="page-main" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 120px)' }}>

          {/* Header */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, fontWeight: 300, color: 'var(--mauve)', lineHeight: 1.2 }}>grow</div>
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

          <HabitGarden habits={habits} habitComps={habitComps} />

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
            washi="var(--sage)"
            glowing={habitsSectionGlow}
            action={
              <button onClick={() => setHabitModal({ type: 'add' })} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 10px', fontSize: 11, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                + add
              </button>
            }
          />
          {showAllDoneMsg && (
            <div
              className="all-done-msg"
              style={{ fontSize: 11, color: '#c9957a', fontStyle: 'italic', textAlign: 'center', marginTop: -4, marginBottom: 8 }}
            >
              all done today ✦
            </div>
          )}
          {habits.length === 0 ? (
            <HabitPlaceholderRing onAdd={() => setHabitModal({ type: 'add' })} />
          ) : (() => {
            const todayDow = new Date().getDay()
            const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().split('T')[0] })()
            const DAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
            const visibleHabits = habits.filter(h => !h.days_of_week?.length || h.days_of_week.includes(todayDow))
            return (
              <>
                <HabitsTodayBar habits={visibleHabits} habitComps={habitComps} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                  {visibleHabits.map(habit => {
                    const todayComp = habitComps.find(c => c.habit_id === habit.id && c.date === todayStr)
                    const done = (todayComp?.count ?? 0) >= habit.target
                    const skipped = todayComp?.status === 'skipped'
                    const streak = calcStreak(habit.id, habit.target, habitComps)
                    const weekSkips = getWeekSkipCount(habit.id, habitComps)
                    const isWeekly = habit.frequency === 'weekly' || (habit.days_of_week && habit.days_of_week.length > 0 && habit.days_of_week.length < 7)
                    const priorComps = habitComps.filter(c => c.habit_id === habit.id && c.count >= habit.target)
                    const yesterdayIsScheduled = !habit.days_of_week?.length || habit.days_of_week.includes((new Date().getDay() + 6) % 7)
                    const missedYesterday = yesterdayIsScheduled && !habitComps.find(c => c.habit_id === habit.id && c.date === yesterday && (c.count >= habit.target || c.status === 'skipped' || c.status === 'grace'))
                    const streakBroke = !done && !skipped && missedYesterday && priorComps.length > 0
                    const milestoneBadge = getMilestoneBadge(streak)
                    return (
                      <div key={habit.id} style={{
                        background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 18,
                        padding: '16px 12px 14px', display: 'flex', flexDirection: 'column',
                        alignItems: 'center', gap: 6, position: 'relative',
                        border: `1px solid ${done ? 'rgba(138,175,142,0.35)' : 'transparent'}`,
                        transition: 'border-color 0.3s',
                      }}>
                        {/* Edit button */}
                        <button onClick={() => setHabitModal({ type: 'edit', habit })} style={{ position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 6, border: 'none', background: 'rgba(var(--pc),0.22)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                        {/* Why button */}
                        {habit.why && (
                          <button onClick={e => { e.stopPropagation(); setWhyOpenId(p => p === habit.id ? null : habit.id) }} style={{ position: 'absolute', top: 8, left: 8, width: 20, height: 20, borderRadius: 6, border: 'none', background: whyOpenId === habit.id ? 'rgba(var(--mc),0.18)' : 'rgba(var(--rc),0.07)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontStyle: 'italic', fontWeight: 700, fontFamily: 'serif', transition: 'background 0.15s' }}>
                            i
                          </button>
                        )}
                        <HabitRingIcon
                          habit={habit} done={done} skipped={skipped} streak={streak}
                          onToggle={() => handleHabitToggle(habit)}
                          onLongPress={() => setSkipSheet(habit)}
                          hasSparkle={sparkleHabitId === habit.id} sparkleKey={sparkleKey}
                        />
                        <div style={{ fontSize: 12, fontWeight: 400, color: done ? 'var(--soft)' : 'var(--plum)', textAlign: 'center', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.55 : 1, transition: 'all 0.25s', maxWidth: '100%', wordBreak: 'break-word' }}>
                          {habit.name}
                        </div>
                        {isWeekly && habit.days_of_week && (
                          <div style={{ fontSize: 9, color: 'rgba(108,78,138,0.7)', fontWeight: 600, letterSpacing: '0.5px' }}>
                            {habit.days_of_week.map(d => DAY_SHORT[d]).join(' · ')}
                          </div>
                        )}
                        {/* Streak + time-of-day row */}
                        <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
                          {streak > 0 && streak < 3 && (
                            <span style={{ fontSize: 8, color: 'var(--soft)', opacity: 0.45 }}>✦ {streak}d</span>
                          )}
                          {streak >= 3 && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                              <svg viewBox="0 0 24 24" width={9} height={9} fill="none"
                                stroke={streak >= 7 ? '#c9957a' : 'rgba(138,175,142,0.65)'}
                                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 12c2-2.96 0-7-1-8 0 3.038-1.773 4.741-3 6-1.226 1.26-2 3.24-2 5a6 6 0 1 0 12 0c0-1.532-1.056-3.94-2-5-1 2-2.5 2-4 2z"/>
                              </svg>
                              <span style={{ fontSize: 8, fontWeight: 600, color: streak >= 7 ? '#c9957a' : 'var(--soft)', opacity: streak >= 7 ? 0.85 : 0.5 }}>{streak}</span>
                            </span>
                          )}
                          {habit.time_of_day && habit.time_of_day !== 'anytime' && (
                            <span style={{ fontSize: 8, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.4 }}>{habit.time_of_day}</span>
                          )}
                        </div>
                        {/* Milestone badge — stays until next milestone */}
                        {milestoneBadge && (
                          <div style={{
                            display: 'inline-flex', alignItems: 'center', gap: 3,
                            padding: '2px 8px', borderRadius: 20,
                            background: 'rgba(201,149,122,0.12)',
                            border: '1px solid rgba(201,149,122,0.22)',
                            fontSize: 9, fontWeight: 700, color: '#c9957a', letterSpacing: '0.3px',
                          }}>
                            ✦ {milestoneBadge} days
                          </div>
                        )}
                        {!done && habit.mvp && (
                          <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.55, textAlign: 'center', fontStyle: 'italic', lineHeight: 1.3, paddingTop: 4, borderTop: '1px solid rgba(var(--rc),0.06)', width: '100%' }}>
                            {habit.mvp}
                          </div>
                        )}
                        {/* Streak recovery — forgiving copy, shown only the day after a break */}
                        {streakBroke && (
                          <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6, textAlign: 'center', fontStyle: 'italic', lineHeight: 1.4 }}>
                            streak resting. pick it back up today.
                          </div>
                        )}
                        {/* Grace shield — fades in/out once on app load when streak was protected */}
                        {graceProtectedId === habit.id && (
                          <div style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                            fontSize: 10, color: '#c9957a', fontStyle: 'italic',
                            animation: 'graceShieldFade 2.6s ease forwards',
                          }}>
                            <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="#c9957a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3"/>
                            </svg>
                            streak protected ✦
                          </div>
                        )}
                        {whyOpenId === habit.id && habit.why && (
                          <div style={{ fontSize: 10, color: 'var(--soft)', fontStyle: 'italic', lineHeight: 1.5, textAlign: 'center', padding: '6px 2px 0', borderTop: '1px solid rgba(var(--rc),0.07)', width: '100%', opacity: 0.75 }}>
                            you said this matters because: {habit.why}
                          </div>
                        )}
                        {completionMsg?.habitId === habit.id && (
                          <div style={{ fontSize: 11, color: 'var(--sage-d)', fontStyle: 'italic', textAlign: 'center', paddingTop: 4, animation: 'habitMsgFade 2s ease forwards' }}>
                            <style>{`@keyframes habitMsgFade{0%{opacity:0}15%{opacity:1}75%{opacity:1}100%{opacity:0}}`}</style>
                            {completionMsg.msg}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            )
          })()}
          {habits.length > 0 && <DashedAddBtn label="+ add habit" onClick={() => setHabitModal({ type: 'add' })} />}

          {/* ── What I'm working on (skills & projects) ── */}
          {!isNight && <>

          <CollapsibleSection
            title="what I'm working on"
            washi="var(--gold)"
            open={learnOpen}
            onToggle={() => setLearnOpen(o => !o)}
            action={<EditToggle editing={learnEditing} onToggle={() => setLearnEditing(e => !e)} />}
          >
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
                <EmptyState
                  message={tenure === 'new' && daysSinceJoined <= 6
                    ? `day ${daysSinceJoined + 1} — what's one thing you want to get better at?`
                    : "what are you learning or exploring right now?"}
                  action={<DashedAddBtn label="+ add" onClick={() => openModal({ type: 'add-learn' })} />}
                />
              ) : (
                <EmptyState message={`nothing in ${learnFilter} yet`} />
              )
            ) : activeLearn.map(item => (
              <LearnItemRow
                key={item.id} item={item} editing={learnEditing}
                onEdit={() => openModal({ type: 'edit-learn', item })}
                onDelete={() => deleteGrowItem(item.id, true)}
                onToggleDone={() => toggleLearnDone(item.id)}
                onAdvanceStage={() => advanceLearnStage(item.id)}
              />
            ))}
            {(workItems.length > 0 || learnFilter !== 'all') && <DashedAddBtn label="+ add" onClick={() => openModal({ type: 'add-learn' })} />}
            {completedLearn.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button onClick={() => setShowCompletedLearn(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showCompletedLearn ? 8 : 0 }}>
                  {showCompletedLearn ? 'hide completed' : `completed (${completedLearn.length})`}
                </button>
                {showCompletedLearn && completedLearn.map(item => (
                  <LearnItemRow key={item.id} item={item} editing={learnEditing} onEdit={() => openModal({ type: 'edit-learn', item })} onDelete={() => deleteGrowItem(item.id, true)} onToggleDone={() => toggleLearnDone(item.id)} onAdvanceStage={() => advanceLearnStage(item.id)} />
                ))}
              </div>
            )}
          </CollapsibleSection>

          {/* ── Reading list ── */}
          <CollapsibleSection
            title="reading list"
            washi="var(--periwinkle)"
            open={readOpen}
            onToggle={() => setReadOpen(o => !o)}
            action={<EditToggle editing={readEditing} onToggle={() => setReadEditing(e => !e)} />}
          >
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
              {(['all', 'book', 'article', 'course', 'podcast'] as const).map(ct => {
                const active = readFilter === ct
                const color  = ct !== 'all' ? READ_BORDER_COLOR[ct as ContentType] : undefined
                return (
                  <button key={ct} onClick={() => setReadFilter(ct)} style={{ padding: '4px 10px', borderRadius: 8, cursor: 'pointer', border: `1px solid ${active ? (color ?? 'var(--rose)') : 'var(--line)'}`, background: active ? (color ? `${color}22` : 'rgba(var(--bc),0.35)') : 'var(--field)', fontSize: 10, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: active ? (color ?? 'var(--mauve)') : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                    {ct}
                  </button>
                )
              })}
            </div>
            {activeRead.length === 0 ? (
              readFilter === 'all' ? (
                <EmptyState
                  message="what are you curious about? add it here."
                  action={<DashedAddBtn label="+ add" onClick={() => openModal({ type: 'add-read' })} />}
                />
              ) : (
                <EmptyState message={`no ${readFilter}s yet`} />
              )
            ) : activeRead.map(item => (
              <LearnItemRow
                key={item.id} item={item} editing={readEditing}
                onEdit={() => openModal({ type: 'edit-read', item })}
                onDelete={() => deleteGrowItem(item.id, true)}
                onToggleDone={() => toggleLearnDone(item.id)}
                onAdvanceStage={() => advanceLearnStage(item.id)}
              />
            ))}
            {(readItems.length > 0 || readFilter !== 'all') && <DashedAddBtn label="+ add" onClick={() => openModal({ type: 'add-read' })} />}
            {completedRead.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button onClick={() => setShowCompletedRead(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showCompletedRead ? 8 : 0 }}>
                  {showCompletedRead ? 'hide completed' : `completed (${completedRead.length})`}
                </button>
                {showCompletedRead && completedRead.map(item => (
                  <LearnItemRow key={item.id} item={item} editing={readEditing} onEdit={() => openModal({ type: 'edit-read', item })} onDelete={() => deleteGrowItem(item.id, true)} onToggleDone={() => toggleLearnDone(item.id)} onAdvanceStage={() => advanceLearnStage(item.id)} />
                ))}
              </div>
            )}
          </CollapsibleSection>

          </>} {/* end !isNight */}

          {/* ── Small wins ── */}
          <CollapsibleSection
            title="small wins"
            washi="var(--gold)"
            open={winsOpen}
            onToggle={() => setWinsOpen(o => !o)}
            action={
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {thisWeekWins.length > 0 && <span style={{ fontSize: 10, color: 'rgba(var(--rc),0.75)', fontWeight: 600 }}>{thisWeekWins.length} this week</span>}
                <EditToggle editing={winsEditing} onToggle={() => setWinsEditing(e => !e)} />
              </div>
            }
          >
            {wins.length === 0 ? (
              <EmptyState
                message={tenure === 'new'
                  ? "your first win is waiting — what went well today?"
                  : "wins from your week will show up here"}
                action={tenure !== 'new' ? (
                  <Link
                    href="/today"
                    style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--soft)', opacity: 0.65, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 5 }}
                  >
                    the night reflection is a good place to start
                    <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </Link>
                ) : undefined}
              />
            ) : thisWeekWins.length === 0 ? (
              <EmptyState message="wins live here. you have more than you think." />
            ) : (
              <WinGroup wins={[...thisWeekWins].reverse()} editing={winsEditing} onDelete={deleteWin} onEdit={editWin} newWinId={newWinId} />
            )}
            {wins.length > 0 && <DashedAddBtn label="+ add a win" onClick={() => openModal({ type: 'add-win' })} />}
            {pastWins.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button onClick={() => setShowWinsHistory(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showWinsHistory ? 12 : 0 }}>
                  {showWinsHistory ? 'hide history' : `past wins (${pastWins.length})`}
                </button>
                {showWinsHistory && groupWinsByWeek(pastWins).map(({ label, wins: weekWins }) => (
                  <div key={label} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.6, marginBottom: 6 }}>{label}</div>
                    <WinGroup wins={weekWins} editing={winsEditing} onDelete={deleteWin} onEdit={editWin} />
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>

          {/* ── Monthly goals ── */}
          <CollapsibleSection
            title="monthly goals"
            washi="var(--sage)"
            open={monthGoalsOpen}
            onToggle={() => setMonthGoalsOpen(o => !o)}
          >
            {showNewMonthPrompt && carryForwardGoals.length > 0 && (
              <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
                <p style={{ fontSize: 13, color: 'var(--plum)', margin: '0 0 10px', lineHeight: 1.5, fontFamily: 'DM Sans, sans-serif' }}>
                  ready to set your goals for {new Date().toLocaleDateString('en', { month: 'long' })}?
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      const carried = carryForwardGoals.map(g => ({ ...g, id: uid(), done: false }))
                      saveMonthlyGoals([...monthlyGoals, ...carried])
                      setShowNewMonthPrompt(false)
                    }}
                    style={{ padding: '6px 12px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'rgba(var(--rc),0.06)', fontSize: 11, color: 'var(--mauve)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                  >
                    carry forward {carryForwardGoals.length} incomplete
                  </button>
                  <button
                    onClick={() => setShowNewMonthPrompt(false)}
                    style={{ padding: '6px 12px', borderRadius: 10, border: 'none', background: 'none', fontSize: 11, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                  >
                    start fresh
                  </button>
                </div>
              </div>
            )}
            {activeGoals.map((goal, i) => (
              <div key={goal.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', borderBottom: i < activeGoals.length - 1 ? '1px solid rgba(var(--rc),0.06)' : 'none' }}>
                <button
                  onClick={() => saveMonthlyGoals(monthlyGoals.map(g => g.id === goal.id ? { ...g, done: true } : g))}
                  style={{ width: 18, height: 18, borderRadius: 6, flexShrink: 0, border: '1.5px solid rgba(var(--rc),0.35)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}
                />
                <span style={{ fontSize: 13, color: 'var(--plum)', flex: 1, lineHeight: 1.4 }}>{goal.text}</span>
                <button
                  onClick={() => saveMonthlyGoals(monthlyGoals.filter(g => g.id !== goal.id))}
                  style={{ background: 'none', border: 'none', color: 'rgba(var(--rc),0.35)', cursor: 'pointer', padding: 0, flexShrink: 0, display: 'flex' }}
                >
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: activeGoals.length > 0 ? 10 : 0 }}>
              <input
                value={monthGoalInput}
                onChange={e => setMonthGoalInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && monthGoalInput.trim()) {
                    saveMonthlyGoals([...monthlyGoals, { id: uid(), text: monthGoalInput.trim(), done: false }])
                    setMonthGoalInput('')
                  }
                }}
                placeholder="add a goal..."
                inputMode="text" enterKeyHint="done"
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '8px 12px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
              />
              <button
                onClick={() => {
                  if (!monthGoalInput.trim()) return
                  saveMonthlyGoals([...monthlyGoals, { id: uid(), text: monthGoalInput.trim(), done: false }])
                  setMonthGoalInput('')
                }}
                style={{ width: 36, height: 36, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(var(--rc),0.4))', color: 'var(--mauve)', fontSize: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
              >
                +
              </button>
            </div>
            {doneGoals.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <button onClick={() => setShowCompletedGoals(e => !e)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', marginBottom: showCompletedGoals ? 8 : 0 }}>
                  {showCompletedGoals ? 'hide completed' : `completed (${doneGoals.length})`}
                </button>
                {showCompletedGoals && doneGoals.map(goal => (
                  <div key={goal.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', opacity: 0.6 }}>
                    <button
                      onClick={() => saveMonthlyGoals(monthlyGoals.map(g => g.id === goal.id ? { ...g, done: false } : g))}
                      style={{ width: 18, height: 18, borderRadius: 6, flexShrink: 0, border: 'none', background: 'rgba(var(--rc),0.75)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--cream)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </button>
                    <span style={{ fontSize: 13, color: 'var(--soft)', flex: 1, textDecoration: 'line-through', textDecorationColor: 'var(--soft)', lineHeight: 1.4 }}>{goal.text}</span>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>


          </>}

        </main>
      </div>
      <BottomNav />

      {/* ── Learn / Read / Intent modal ── */}
      {isGrowItemModal && (
        <BottomModal
          title={
            modal!.type === 'add-learn'  ? 'add skill or project' :
            modal!.type === 'edit-learn' ? 'edit item' :
            modal!.type === 'add-read'   ? 'add to reading list' :
            modal!.type === 'edit-read'  ? 'edit item' :
            modal!.type === 'add-intent' ? 'add intention' : 'edit intention'
          }
          onClose={() => setModal(null)}
          onSave={saveGrowItem}
          saveDisabled={!itemLabel.trim()}
        >
          {/* Type selector — reading list only */}
          {isReadModal && (
            <ModalField label="type">
              <PillSelect
                options={CONTENT_TYPES as unknown as ContentType[]}
                value={itemContentType as ContentType}
                onChange={v => setItemContentType(v)}
                getLabel={t => t}
              />
            </ModalField>
          )}
          {/* Icon — skills only */}
          {isLearnModal && !isReadModal && (
            <ModalField label="icon"><IconPicker selected={itemIcon} onSelect={setItemIcon} /></ModalField>
          )}
          <ModalField label={isReadModal ? 'title' : 'label'}>
            <input
              style={fieldStyle}
              value={itemLabel}
              onChange={e => setItemLabel(e.target.value)}
              placeholder={isReadModal ? 'e.g. Atomic Habits' : isLearnModal ? 'e.g. Next.js' : 'e.g. launch side project'}
              autoFocus inputMode="text" enterKeyHint="next"
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            />
          </ModalField>
          <ModalField label="note">
            <textarea style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties} value={itemNote} onChange={e => setItemNote(e.target.value)} placeholder="a little context..." autoCapitalize="none" enterKeyHint="done" rows={2} />
          </ModalField>
          {/* Status — reading list only */}
          {isReadModal && (
            <ModalField label="status">
              <PillSelect
                options={['exploring', 'learning', 'done'] as ('exploring' | 'learning' | 'done')[]}
                value={itemReadStage}
                onChange={setItemReadStage}
                getLabel={s => CONTENT_STAGE_LABEL[s as GrowStage]?.label ?? s}
              />
            </ModalField>
          )}
          {/* Category — skills only */}
          {isLearnModal && !isReadModal && (
            <ModalField label="category">
              <PillSelect options={['work', 'personal', 'health', 'creative', 'other'] as GrowCategory[]} value={itemCat} onChange={setItemCat} getLabel={c => CATEGORY_STYLE[c].label} />
            </ModalField>
          )}
          {/* Target date — intentions only */}
          {!isLearnModal && (
            <ModalField label="target date (optional)">
              <input type="date" style={fieldStyle} value={itemDue} onChange={e => setItemDue(e.target.value)} min={localDateStr()} />
            </ModalField>
          )}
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

      {skipSheet && (() => {
        const skipsUsed = getWeekSkipCount(skipSheet.id, habitComps)
        const limitReached = skipsUsed >= 2
        return (
          <div
            onClick={() => setSkipSheet(null)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 16px' }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{ background: 'var(--surface)', borderRadius: '20px', padding: '24px 22px 28px', width: '100%', maxWidth: 430 }}
            >
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>{skipSheet.name}</div>
              {skipSheet.why && (
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', opacity: 0.75, margin: '0 0 14px', lineHeight: 1.55 }}>
                  you said this matters because: {skipSheet.why}
                </p>
              )}
              {limitReached ? (
                <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', marginBottom: 20, lineHeight: 1.5 }}>
                  you&apos;ve used your skips for this week
                </p>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 20, lineHeight: 1.5 }}>
                  {2 - skipsUsed} skip{2 - skipsUsed === 1 ? '' : 's'} left this week
                </p>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {!limitReached && (
                  <button
                    onClick={() => handleHabitSkip(skipSheet)}
                    style={{ width: '100%', padding: 15, borderRadius: 16, border: '1px solid rgba(var(--rc),0.15)', background: 'rgba(var(--rc),0.06)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer', textAlign: 'left' }}
                  >
                    skip today — i&apos;m choosing to rest
                  </button>
                )}
                <button
                  onClick={() => { handleHabitToggle(skipSheet); setSkipSheet(null) }}
                  style={{ width: '100%', padding: 15, borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--sage), rgba(138,175,142,0.7))', color: 'var(--cream)', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}
                >
                  mark complete
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      <Toast message={toast} />
    </>
  )
}
