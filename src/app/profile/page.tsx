'use client'

import { useEffect, useRef, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import BottomNav from '@/components/layout/BottomNav'
import TopNav from '@/components/layout/TopNav'
import { getColorTheme, setColorTheme, type ColorTheme } from '@/lib/theme'
import IconPicker from '@/components/ui/IconPicker'
import BottomModal from '@/components/ui/BottomModal'
import {
  type Card,
  formatDur, formatTimeDisplay, toPickerTime, fromPickerTime,
  insertCardSorted, minutesToTime, timeToMinutes,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE,
  readRoutines, saveRoutines, localDateStr,
} from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requestAndSubscribe, getExistingSubscription, unsubscribeFromPush, notificationPermission } from '@/lib/push'
import { useDailyContext } from '@/lib/dailyContext'
import { useSparkle, SparkleParticles } from '@/components/ui/Sparkle'
import { CupSteam } from '@/components/ui/CupSteam'

// ── Constants ─────────────────────────────────────────────────────────────────
const DEFAULT_EVENING_CUTOFF = 21 * 60 + 30
const TODAY = localDateStr()

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #c47880, #8a5868)',  // rose / mauve  (default)
  'linear-gradient(135deg, #e8c0a0, #c07840)',  // peach / amber
  'linear-gradient(135deg, #7ab8a0, #3a8068)',  // sage / teal
  'linear-gradient(135deg, #a8c8e8, #4870b0)',  // sky / blue
  'linear-gradient(135deg, #a888d0, #604898)',  // lavender / plum
  'linear-gradient(135deg, #f0a8a8, #c07070)',  // blush / coral
  'linear-gradient(135deg, #a8c888, #608048)',  // moss / green
  'linear-gradient(135deg, #8898b8, #3a5070)',  // storm / slate
]

// ── Types ─────────────────────────────────────────────────────────────────────
type RoutineModal =
  | { type: 'add'; section: 'morning' | 'evening' }
  | { type: 'edit'; section: 'morning' | 'evening'; card: Card }
  | null

interface DayEntry {
  date: string
  energy: string | null
  intention: string | null
  tasksDone: number
  tasksTotal: number
  morningDone: boolean
  eveningDone: boolean
}

interface WeekStat {
  date: string
  intention: string | null
  energy: string | null
  tasksDone: number
  tasksTotal: number
}

interface Habit {
  id: string
  name: string
  icon_idx: number
  frequency: 'daily' | 'weekly'
  target: number
  sort_order: number
}

type HabitModalState = { type: 'add' } | { type: 'edit'; habit: Habit }

// ── Helpers ───────────────────────────────────────────────────────────────────
function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

function initials(email: string) { return email.split('@')[0].slice(0, 2).toUpperCase() }


function fmtDate(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  const days   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${days[d.getDay()]} ${months[d.getMonth()]} ${d.getDate()}`
}

const ENERGY_LABEL: Record<string, string> = { high: 'high', medium: 'mid', low: 'low' }

function calcStreak(habitId: string, target: number, comps: { habit_id: string; date: string; count: number }[]): number {
  const doneSet = new Set(comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date))
  let streak = 0
  const d = new Date(TODAY + 'T12:00:00')
  for (let i = 0; i < 365; i++) {
    const ds = d.toISOString().split('T')[0]
    if (!doneSet.has(ds)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

// ── Mood / Energy chart ───────────────────────────────────────────────────────

const MOOD_VAL: Record<string, number> = { rough: 1, low: 2, okay: 3, good: 4, great: 5 }
const ENERGY_VAL: Record<string, number> = { low: 1, medium: 2, high: 3 }

function MoodEnergyChart({ data }: { data: { date: string; mood: string | null; energy: string | null }[] }) {
  const [range, setRange] = useState<7 | 14 | 30>(14)

  if (!data.length) return null

  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - range + 1)
  const cutoffStr = cutoff.toISOString().split('T')[0]
  const slice = data.filter(d => d.date >= cutoffStr)
  if (!slice.length) return null

  const W = 320, H = 90, PAD = { l: 6, r: 6, t: 8, b: 20 }
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const n = slice.length

  function xPos(i: number) { return PAD.l + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW) }
  function yMood(v: number | null) { return v == null ? null : PAD.t + innerH - ((v - 1) / 4) * innerH }
  function yEnergy(v: number | null) { return v == null ? null : PAD.t + innerH - ((v - 1) / 2) * innerH }

  function makePath(pts: { x: number; y: number }[]) {
    if (!pts.length) return ''
    return pts.reduce((acc, p, i) => {
      if (i === 0) return `M${p.x},${p.y}`
      const prev = pts[i - 1]
      const mx = (prev.x + p.x) / 2
      return `${acc} C${mx},${prev.y} ${mx},${p.y} ${p.x},${p.y}`
    }, '')
  }

  const moodPts  = slice.map((d, i) => { const y = yMood(d.mood ? (MOOD_VAL[d.mood] ?? null) : null); return y != null ? { x: xPos(i), y } : null }).filter(Boolean) as { x: number; y: number }[]
  const energyPts = slice.map((d, i) => { const y = yEnergy(d.energy ? (ENERGY_VAL[d.energy] ?? null) : null); return y != null ? { x: xPos(i), y } : null }).filter(Boolean) as { x: number; y: number }[]

  const moodPath   = makePath(moodPts)
  const energyPath = makePath(energyPts)

  // x-axis date labels — show first, mid, last
  const labelIdxs = n <= 3 ? slice.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1]
  function shortDate(ds: string) {
    const d = new Date(ds + 'T12:00:00')
    return `${d.getMonth() + 1}/${d.getDate()}`
  }

  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 18px 18px', marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>mood & energy</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {([7, 14, 30] as const).map(r => (
            <button key={r} onClick={() => setRange(r)} style={{
              padding: '3px 8px', borderRadius: 8, border: `1px solid ${range === r ? 'var(--rose)' : 'var(--line)'}`,
              background: range === r ? 'rgba(var(--rc),0.12)' : 'transparent',
              fontSize: 9, fontWeight: range === r ? 700 : 500, color: range === r ? 'var(--rose)' : 'var(--soft)',
              cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
            }}>{r}d</button>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ overflow: 'visible' }}>
        {/* Grid lines */}
        {[0, 0.5, 1].map(f => (
          <line key={f} x1={PAD.l} y1={PAD.t + innerH * (1 - f)} x2={W - PAD.r} y2={PAD.t + innerH * (1 - f)}
            stroke="rgba(var(--rc),0.08)" strokeWidth={1} />
        ))}

        {/* Energy path */}
        {energyPath && <path d={energyPath} fill="none" stroke="rgba(168,187,160,0.55)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
        {energyPts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={2.5} fill="rgba(168,187,160,0.8)" />)}

        {/* Mood path */}
        {moodPath && <path d={moodPath} fill="none" stroke="rgba(var(--rc),0.7)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
        {moodPts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={2.5} fill="var(--rose)" />)}

        {/* Date labels */}
        {labelIdxs.map(i => (
          <text key={i} x={xPos(i)} y={H - 4} textAnchor="middle" fontSize={7.5} fill="rgba(var(--mc),0.45)" fontFamily="DM Sans, sans-serif">
            {shortDate(slice[i].date)}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, marginTop: 8, justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 16, height: 2, borderRadius: 2, background: 'rgba(var(--rc),0.7)' }} />
          <span style={{ fontSize: 9, color: 'var(--soft)' }}>mood</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 16, height: 2, borderRadius: 2, background: 'rgba(168,187,160,0.55)' }} />
          <span style={{ fontSize: 9, color: 'var(--soft)' }}>energy</span>
        </div>
      </div>
    </div>
  )
}

// ── Habit heatmap ─────────────────────────────────────────────────────────────
function HabitHeatmap({ habitId, target, comps }: { habitId: string; target: number; comps: { habit_id: string; date: string; count: number }[] }) {
  const WEEKS = 12
  const doneSet = new Set(comps.filter(c => c.habit_id === habitId && c.count >= target).map(c => c.date))
  const columns: { date: string; done: boolean; future: boolean }[][] = []
  const end = new Date(TODAY + 'T12:00:00')
  for (let w = WEEKS - 1; w >= 0; w--) {
    const col: { date: string; done: boolean; future: boolean }[] = []
    for (let day = 6; day >= 0; day--) {
      const d = new Date(end)
      d.setDate(d.getDate() - (w * 7 + day))
      const ds = d.toISOString().split('T')[0]
      col.push({ date: ds, done: doneSet.has(ds), future: ds > TODAY })
    }
    columns.push(col)
  }
  return (
    <div style={{ display: 'flex', gap: 2, marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(var(--rc),0.08)' }}>
      {columns.map((col, wi) => (
        <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
          {col.map(cell => (
            <div key={cell.date} style={{ height: 8, borderRadius: 2, background: cell.future ? 'transparent' : cell.done ? 'var(--rose)' : 'rgba(var(--rc),0.1)' }} title={cell.date} />
          ))}
        </div>
      ))}
    </div>
  )
}

// ── Habit add/edit modal ──────────────────────────────────────────────────────
function HabitAddEditModal({ modal, onClose, onSave, onDelete }: {
  modal: HabitModalState
  onClose: () => void
  onSave: (data: Omit<Habit, 'id' | 'sort_order'> & { id?: string }) => void
  onDelete: (id: string) => void
}) {
  const ex = modal.type === 'edit' ? modal.habit : null
  const [name,      setName]      = useState(ex?.name ?? '')
  const [iconIdx,   setIconIdx]   = useState(ex?.icon_idx ?? 0)
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>(ex?.frequency ?? 'daily')
  const [target,    setTarget]    = useState(ex?.target ?? 1)
  const [err,       setErr]       = useState('')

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
        onSave({ ...(ex ? { id: ex.id } : {}), name: name.trim().toLowerCase(), icon_idx: iconIdx, frequency, target })
      }}
      saveDisabled={!name.trim()}
    >
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>habit name *</div>
        <input
          value={name} onChange={e => { setName(e.target.value); setErr('') }}
          autoFocus={!ex} autoCapitalize="none" enterKeyHint="next" placeholder="e.g. drink water"
          style={{ ...fs, borderColor: err ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }}
        />
        {err && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{err}</div>}
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>frequency</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['daily', 'weekly'] as const).map(f => (
            <button key={f} onClick={() => setFrequency(f)} style={{
              flex: 1, padding: '9px 0', borderRadius: 10,
              border: `1.5px solid ${frequency === f ? 'var(--rose)' : 'var(--line)'}`,
              background: frequency === f ? 'rgba(var(--rc),0.1)' : 'transparent',
              fontSize: 13, fontWeight: 500, color: frequency === f ? 'var(--rose)' : 'var(--soft)',
              cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
            }}>{f}</button>
          ))}
        </div>
      </div>
      {frequency === 'weekly' && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>times per week</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[1, 2, 3, 4, 5, 6, 7].map(n => (
              <button key={n} onClick={() => setTarget(n)} style={{
                width: 36, height: 36, borderRadius: 8,
                border: `1.5px solid ${target === n ? 'var(--rose)' : 'var(--line)'}`,
                background: target === n ? 'rgba(var(--rc),0.1)' : 'transparent',
                fontSize: 13, fontWeight: target === n ? 700 : 400, color: target === n ? 'var(--rose)' : 'var(--soft)',
                cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
              }}>{n}</button>
            ))}
          </div>
        </div>
      )}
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

// ── Section divider ───────────────────────────────────────────────────────────
function SectionLabel({ eyebrow, title, accent, collapsed, onToggle }: { eyebrow: string; title: React.ReactNode; accent?: string; collapsed?: boolean; onToggle?: () => void }) {
  void accent
  return (
    <button
      onClick={onToggle}
      disabled={!onToggle}
      style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%', background: 'none', border: 'none', padding: 0, cursor: onToggle ? 'pointer' : 'default', textAlign: 'left', marginBottom: 18 }}
    >
      <div>
        <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 4 }}>{eyebrow}</div>
        <div style={{ fontFamily: 'Cormorant Garamond,serif', fontSize: 22, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>{title}</div>
      </div>
      {onToggle && (
        <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4, marginTop: 6, flexShrink: 0, transform: collapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.18s' }}>
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      )}
    </button>
  )
}

// ── Routine card editor modal ─────────────────────────────────────────────────
function RoutineCardModal({ modal, onClose, onSave }: {
  modal: RoutineModal
  onClose: () => void
  onSave: (section: 'morning' | 'evening', card: Omit<Card, 'done' | 'id'> & { id?: string }) => void
}) {
  const ex = modal?.type === 'edit' ? modal.card : null
  const [iconIdx, setIconIdx] = useState(ex?.iconIdx ?? 0)
  const [time,    setTime]    = useState(ex ? (toPickerTime(ex.time) ?? '') : '')
  const [dur,     setDur]     = useState(ex?.dur ?? 0)
  const [label,   setLabel]   = useState(ex?.label ?? '')
  const [note,    setNote]    = useState(ex?.note ?? '')
  const [err,     setErr]     = useState('')

  if (!modal) return null
  const m = modal

  const fs: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  return (
    <BottomModal
      title={ex ? 'edit step' : 'add step'}
      onClose={onClose}
      onSave={() => {
        if (!label.trim()) { setErr('step name is required'); return }
        onSave(m.section, {
          ...(ex ? { id: ex.id } : {}),
          iconIdx, time: time ? fromPickerTime(time) : 'after',
          dur, label: label.trim().toLowerCase(), note: note.trim(), tip: '',
          highlight: ex?.highlight ?? false, routine: true,
        })
      }}
      saveDisabled={!label.trim()}
    >
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>time (optional)</div>
        <input type="time" value={time} onChange={e => setTime(e.target.value)} autoCapitalize="none" enterKeyHint="next" style={fs} />
        <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 4, opacity: 0.7 }}>leave blank to flow after previous step</div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>duration (minutes)</div>
        <input type="text" inputMode="numeric" pattern="[0-9]*" value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))} placeholder="e.g. 20" autoCapitalize="none" enterKeyHint="next" style={fs} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>step name *</div>
        <input value={label} onChange={e => { setLabel(e.target.value); setErr('') }} autoFocus={!ex}
          autoCapitalize="none" enterKeyHint="next"
          style={{ ...fs, borderColor: err ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }} />
        {err && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{err}</div>}
      </div>
      <div>
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>note</div>
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} autoCapitalize="none" enterKeyHint="done" style={{ ...fs, resize: 'none' } as React.CSSProperties} />
      </div>
    </BottomModal>
  )
}

// ── Routine section editor ────────────────────────────────────────────────────
function RoutineSection({ title, cards, onAdd, onEdit, onDelete, onReorder }: {
  title: string; cards: Card[]
  onAdd: () => void; onEdit: (c: Card) => void
  onDelete: (id: string) => void; onReorder: (from: number, to: number) => void
}) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>{title}</span>
        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg,var(--line),transparent)' }} />
      </div>
      {cards.length === 0 && <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', marginBottom: 8, opacity: 0.7 }}>no steps yet</p>}
      {cards.map((card, i) => {
        const ic = ICONS[card.iconIdx] ?? ICONS[0]
        return (
          <div key={card.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '11px 14px', marginBottom: 6 }}>
            <div style={{ minWidth: 44, textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>{formatTimeDisplay(card.time)}</div>
              {card.dur > 0 && <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>{formatDur(card.dur)}</div>}
            </div>
            <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3 }}>{card.label}</div>
              {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1, lineHeight: 1.4 }}>{card.note}</div>}
            </div>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              {i > 0 && <button onClick={() => onReorder(i, i-1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>↑</button>}
              {i < cards.length - 1 && <button onClick={() => onReorder(i, i+1)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>↓</button>}
              <button onClick={() => onEdit(card)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button onClick={() => onDelete(card.id)} style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </div>
        )
      })}
      <button onClick={onAdd} style={{ width: '100%', padding: 9, borderRadius: 12, border: '1.5px dashed rgba(var(--rc),0.2)', background: 'transparent', fontFamily: 'DM Sans,sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', marginTop: 4 }}>
        + add step
      </button>
    </div>
  )
}

// ── Day log card ──────────────────────────────────────────────────────────────
function DayCard({ entry }: { entry: DayEntry }) {
  const pct = entry.tasksTotal > 0 ? Math.round(entry.tasksDone / entry.tasksTotal * 100) : 0
  return (
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 14px', marginBottom: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: entry.intention ? 5 : 0 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--plum)', flex: 1 }}>{fmtDate(entry.date)}</span>
        {entry.energy && <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.8 }}>{ENERGY_LABEL[entry.energy] ?? entry.energy}</span>}
        {entry.morningDone && (
          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', background: 'rgba(var(--bc),0.3)', color: 'var(--rose)', padding: '2px 7px', borderRadius: 6 }}>am ✓</span>
        )}
        {entry.eveningDone && (
          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', background: 'rgba(var(--pc),0.25)', color: 'var(--mauve)', padding: '2px 7px', borderRadius: 6 }}>pm ✓</span>
        )}
        {entry.tasksTotal > 0 && (
          <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, flexShrink: 0 }}>{entry.tasksDone}/{entry.tasksTotal}</span>
        )}
      </div>
      {entry.intention && (
        <div style={{ fontSize: 11, color: 'var(--soft)', fontStyle: 'italic', fontFamily: 'Cormorant Garamond,serif', opacity: 0.8, lineHeight: 1.4 }}>
          {entry.intention.length > 80 ? entry.intention.slice(0, 80) + '…' : entry.intention}
        </div>
      )}
      {entry.tasksTotal > 0 && (
        <div style={{ marginTop: 7, height: 2, borderRadius: 2, background: 'rgba(var(--rc),0.1)', overflow: 'hidden' }}>
          <div style={{ height: '100%', borderRadius: 2, background: 'linear-gradient(90deg,var(--blush),var(--rose))', width: `${pct}%`, transition: 'width 0.3s' }} />
        </div>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function ProfilePage() {
  return <Suspense><ProfilePageContent /></Suspense>
}

function ProfilePageContent() {
  const searchParams = useSearchParams()
  const backHref = searchParams.get('from') ?? '/today'
  const { affirmation } = useDailyContext()

  const [email,         setEmail]         = useState('')
  const [displayName,   setDisplayName]   = useState('')
  const [editingName,   setEditingName]   = useState(false)
  const [avatarIcon,         setAvatarIcon]         = useState<number | null>(null)
  const [avatarGradient,     setAvatarGradient]     = useState(0)
  const [avatarIconDraft,    setAvatarIconDraft]    = useState<number | null>(null)
  const [avatarGradientDraft, setAvatarGradientDraft] = useState(0)
  const [showAvatarPicker,   setShowAvatarPicker]   = useState(false)
  const [avatarHovered,      setAvatarHovered]      = useState(false)
  const [todayWake,     setTodayWake]     = useState('')
  const [morning,       setMorning]       = useState<Card[]>(DEFAULT_MORNING_ROUTINE)
  const [evening,       setEvening]       = useState<Card[]>(DEFAULT_EVENING_ROUTINE)
  const [eveningCutoff, setEveningCutoff] = useState(DEFAULT_EVENING_CUTOFF)
  const [dayLog,        setDayLog]        = useState<DayEntry[]>([])
  const [moodData,      setMoodData]      = useState<{ date: string; mood: string | null; energy: string | null }[]>([])
  const [weekStats,     setWeekStats]     = useState<WeekStat[]>([])
  const [routineModal,  setRoutineModal]  = useState<RoutineModal>(null)
  const [saved,         setSaved]         = useState(false)
  const [historyReady,  setHistoryReady]  = useState(false)

  // Collapsible sections
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  function toggleSection(id: string) {
    setCollapsed(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s })
  }

  // Habits
  const [habits,       setHabits]       = useState<Habit[]>([])
  const [habitComps,   setHabitComps]   = useState<{ habit_id: string; date: string; count: number }[]>([])
  const [habitModal,   setHabitModal]   = useState<HabitModalState | null>(null)
  const [expandedHabit, setExpandedHabit] = useState<string | null>(null)
  const { sparkleKey, trigger: triggerSparkle } = useSparkle()
  const [sparkleHabitId, setSparkleHabitId] = useState<string | null>(null)

  // Notifications
  const [notifEnabled,  setNotifEnabled]  = useState(false)
  const [notifLoading,  setNotifLoading]  = useState(false)
  const [notifStatus,   setNotifStatus]   = useState<'idle' | 'saving' | 'saved' | 'denied' | 'unsupported'>('idle')

  const sbRef     = useRef<SupabaseClient | null>(null)
  const uidRef    = useRef<string | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    boot()
    // Check existing push subscription state on mount
    const perm = notificationPermission()
    if (perm === 'unsupported') { setNotifStatus('unsupported'); return }
    if (perm === 'denied') { setNotifStatus('denied'); return }
    getExistingSubscription().then(sub => {
      if (sub) setNotifEnabled(true)
    })
  }, [])

  async function boot() {
    const sb = tryCreateClient()
    if (!sb) { setHistoryReady(true); return }
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { setHistoryReady(true); return }
    sbRef.current = sb; uidRef.current = user.id
    setEmail(user.email ?? '')
    setDisplayName(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '')
    const ai = user.user_metadata?.avatar_icon
    if (typeof ai === 'number') setAvatarIcon(ai)
    const ag = user.user_metadata?.avatar_gradient
    if (typeof ag === 'number') setAvatarGradient(ag)

    // Load user settings (Supabase-first) + push subscription remind_at
    const { data: cfg } = await sb.from('user_settings')
      .select('morning_routine,evening_routine,evening_cutoff')
      .eq('user_id', user.id)
      .maybeSingle()

    if (cfg) {
      if (Array.isArray(cfg.morning_routine) && cfg.morning_routine.length) setMorning(cfg.morning_routine)
      if (Array.isArray(cfg.evening_routine) && cfg.evening_routine.length) setEvening(cfg.evening_routine)
      if (typeof cfg.evening_cutoff === 'number') setEveningCutoff(cfg.evening_cutoff)
    }

    // Load mood/energy for chart (last 30 days)
    const { data: ciData } = await sb.from('check_ins')
      .select('date,mood,energy')
      .eq('user_id', user.id)
      .gte('date', (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split('T')[0] })())
      .order('date')
    if (ciData) setMoodData(ciData as { date: string; mood: string | null; energy: string | null }[])

    // Load day log — past dates only, with at least some content
    // Load today's wake time
    const { data: todaySchedule } = await sb.from('schedules')
      .select('wake_time').eq('user_id', user.id).eq('date', TODAY).maybeSingle()
    if (todaySchedule?.wake_time) setTodayWake(todaySchedule.wake_time as string)

    const { data: schedules } = await sb.from('schedules')
      .select('date,energy,intention,sections')
      .eq('user_id', user.id)
      .lte('date', TODAY)
      .order('date', { ascending: false })
      .limit(90)
    if (schedules) {
      setDayLog((schedules as { date: string; energy: string | null; intention: string | null; sections: { id: string; cards: { done: boolean }[] }[] | null }[])
        .map(r => {
          const secs = r.sections ?? []
          const allCards = secs.flatMap(s => s.cards ?? [])
          return {
            date: r.date,
            energy: r.energy,
            intention: r.intention,
            tasksDone: allCards.filter(c => c.done).length,
            tasksTotal: allCards.length,
            morningDone: (secs.find(s => s.id === 'morning')?.cards ?? []).every(c => c.done) &&
                         (secs.find(s => s.id === 'morning')?.cards ?? []).length > 0,
            eveningDone: (secs.find(s => s.id === 'evening')?.cards ?? []).every(c => c.done) &&
                         (secs.find(s => s.id === 'evening')?.cards ?? []).length > 0,
          }
        })
        .filter(e => e.tasksDone > 0 || e.energy || e.intention))
    }

    // Load week-in-review data (past 7 days)
    const weekStart = (() => {
      const d = new Date(); d.setDate(d.getDate() - 6)
      return d.toISOString().split('T')[0]
    })()
    const { data: weekData } = await sb.from('schedules')
      .select('date, intention, energy, sections')
      .eq('user_id', user.id)
      .gte('date', weekStart)
      .order('date', { ascending: false })
    if (weekData) {
      setWeekStats((weekData as { date: string; intention: string | null; energy: string | null; sections: unknown }[])
        .map(r => {
          const secs = (r.sections as { id: string; cards: { done: boolean }[] }[] | null) ?? []
          const allCards = secs.flatMap(s => s.cards ?? [])
          return {
            date: r.date,
            intention: r.intention,
            energy: r.energy,
            tasksDone: allCards.filter(c => c.done).length,
            tasksTotal: allCards.length,
          }
        }))
    }

    // Load habits + 16 weeks of completions
    const heatmapStart = (() => { const d = new Date(); d.setDate(d.getDate() - 112); return d.toISOString().split('T')[0] })()
    const [{ data: habitsData }, { data: compsData }] = await Promise.all([
      sb.from('habits').select('*').eq('user_id', user.id).order('sort_order'),
      sb.from('habit_completions').select('habit_id,date,count').eq('user_id', user.id).gte('date', heatmapStart),
    ])
    if (habitsData) setHabits(habitsData as Habit[])
    if (compsData) setHabitComps(compsData as { habit_id: string; date: string; count: number }[])

    setHistoryReady(true)
  }

  async function saveAvatar() {
    setAvatarIcon(avatarIconDraft)
    setAvatarGradient(avatarGradientDraft)
    setShowAvatarPicker(false)
    if (!sbRef.current) return
    await sbRef.current.auth.updateUser({ data: { avatar_icon: avatarIconDraft, avatar_gradient: avatarGradientDraft } })
    flashSaved()
  }

  async function saveDisplayName() {
    setEditingName(false)
    if (!sbRef.current) return
    await sbRef.current.auth.updateUser({ data: { full_name: displayName.trim() } })
    flashSaved()
  }

  function flashSaved() {
    setSaved(true)
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 1800)
  }

  async function persistSettings(m: Card[], e: Card[], ec?: number) {
    saveRoutines(m, e)
    if (sbRef.current && uidRef.current) {
      await sbRef.current.from('user_settings').upsert({
        user_id: uidRef.current,
        morning_routine: m,
        evening_routine: e,
        evening_cutoff: ec ?? eveningCutoff,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
    }
    flashSaved()
  }

  function handleRoutineSave(section: 'morning' | 'evening', data: Omit<Card, 'done' | 'id'> & { id?: string }) {
    const list = section === 'morning' ? morning : evening
    const updated = data.id
      ? list.map(c => c.id === data.id ? { ...c, ...data, id: c.id, done: false } : c)
      : insertCardSorted(list, { ...data, id: uid(), done: false, routine: true })
    const newM = section === 'morning' ? updated : morning
    const newE = section === 'evening' ? updated : evening
    section === 'morning' ? setMorning(updated) : setEvening(updated)
    setRoutineModal(null)
    persistSettings(newM, newE)
  }

  function handleRoutineDelete(section: 'morning' | 'evening', id: string) {
    const updated = (section === 'morning' ? morning : evening).filter(c => c.id !== id)
    const newM = section === 'morning' ? updated : morning
    const newE = section === 'evening' ? updated : evening
    section === 'morning' ? setMorning(updated) : setEvening(updated)
    persistSettings(newM, newE)
  }

  function handleRoutineReorder(section: 'morning' | 'evening', from: number, to: number) {
    const list = [...(section === 'morning' ? morning : evening)]
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    const newM = section === 'morning' ? list : morning
    const newE = section === 'evening' ? list : evening
    section === 'morning' ? setMorning(list) : setEvening(list)
    persistSettings(newM, newE)
  }

  async function handleNotifToggle() {
    if (notifLoading) return
    setNotifLoading(true)
    try {
      if (notifEnabled) {
        await unsubscribeFromPush()
        await fetch('/api/push/subscribe', { method: 'DELETE' })
        setNotifEnabled(false)
        setNotifStatus('idle')
      } else {
        const sub = await requestAndSubscribe()
        if (!sub) {
          setNotifStatus(Notification.permission === 'denied' ? 'denied' : 'idle')
          return
        }
        const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
        setNotifStatus('saving')
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: json }),
        })
        setNotifEnabled(true)
        setNotifStatus('saved')
        setTimeout(() => setNotifStatus('idle'), 2000)
      }
    } finally {
      setNotifLoading(false)
    }
  }

  async function handleHabitToggle(habit: Habit) {
    const sb = sbRef.current; const uid = uidRef.current
    if (!sb || !uid) return
    const todayComp = habitComps.find(c => c.habit_id === habit.id && c.date === TODAY)
    const current = todayComp?.count ?? 0
    const next = current >= habit.target ? 0 : current + 1
    setHabitComps(prev => {
      const filtered = prev.filter(c => !(c.habit_id === habit.id && c.date === TODAY))
      return next > 0 ? [...filtered, { habit_id: habit.id, date: TODAY, count: next }] : filtered
    })
    if (next >= habit.target) {
      setSparkleHabitId(habit.id)
      triggerSparkle()
      setTimeout(() => setSparkleHabitId(null), 950)
    }
    if (next === 0) {
      await sb.from('habit_completions').delete().eq('habit_id', habit.id).eq('date', TODAY).eq('user_id', uid)
    } else {
      await sb.from('habit_completions').upsert(
        { habit_id: habit.id, date: TODAY, count: next, user_id: uid },
        { onConflict: 'habit_id,date' }
      )
    }
  }

  async function handleHabitSave(data: Omit<Habit, 'id' | 'sort_order'> & { id?: string }) {
    const sb = sbRef.current; const uid = uidRef.current
    if (!sb || !uid) return
    if (data.id) {
      await sb.from('habits').update({ name: data.name, icon_idx: data.icon_idx, frequency: data.frequency, target: data.target }).eq('id', data.id)
      setHabits(prev => prev.map(h => h.id === data.id ? { ...h, ...data, id: h.id } : h))
    } else {
      const { data: inserted } = await sb.from('habits').insert({
        user_id: uid, name: data.name, icon_idx: data.icon_idx,
        frequency: data.frequency, target: data.target, sort_order: habits.length,
      }).select().single()
      if (inserted) setHabits(prev => [...prev, inserted as Habit])
    }
    setHabitModal(null)
    flashSaved()
  }

  async function handleHabitDelete(id: string) {
    const sb = sbRef.current
    if (!sb) return
    await sb.from('habits').delete().eq('id', id)
    setHabits(prev => prev.filter(h => h.id !== id))
    setHabitModal(null)
    flashSaved()
  }

  return (
    <>
      <TopNav />
      <div className="min-h-screen pb-28 page-enter">
        <main className="page-main" style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

          {/* Back link + saved indicator */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <a href={backHref} style={{ display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none', color: 'var(--soft)', fontSize: 13 }}>
              <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              back
            </a>
            <span style={{ fontSize: 11, color: 'var(--sage-d)', fontWeight: 500, opacity: saved ? 1 : 0, transition: 'opacity 0.3s' }}>saved ✦</span>
          </div>

          {/* ── User card ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '16px 18px', marginBottom: 32 }}>
            <button
              onClick={() => { setAvatarIconDraft(avatarIcon); setAvatarGradientDraft(avatarGradient); setShowAvatarPicker(true) }}
              onMouseEnter={() => setAvatarHovered(true)}
              onMouseLeave={() => setAvatarHovered(false)}
              style={{ width: 46, height: 46, borderRadius: '50%', background: AVATAR_GRADIENTS[avatarGradient], display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: 'none', cursor: 'pointer', position: 'relative' }}
            >
              {avatarIcon !== null ? (
                <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: (ICONS[avatarIcon] ?? ICONS[0]).path }} />
              ) : (
                <span style={{ fontFamily: 'Cormorant Garamond,serif', fontSize: 22, color: 'white', fontWeight: 300 }}>
                  {displayName ? displayName.charAt(0).toUpperCase() : email ? initials(email) : '—'}
                </span>
              )}
              <div style={{ position: 'absolute', bottom: -1, right: -1, width: 16, height: 16, borderRadius: '50%', background: 'var(--surface-hi)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: avatarHovered ? 1 : 0, transition: 'opacity 0.18s' }}>
                <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
              </div>
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              {editingName ? (
                <input
                  autoFocus
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  onBlur={saveDisplayName}
                  onKeyDown={e => { if (e.key === 'Enter') saveDisplayName() }}
                  placeholder="your name"
                  autoCapitalize="sentences" enterKeyHint="done"
                  style={{ background: 'none', border: 'none', outline: 'none', fontSize: 16, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', width: '100%', padding: 0 }}
                />
              ) : (
                <button
                  onClick={() => setEditingName(true)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 14, fontWeight: 600, color: displayName ? 'var(--plum)' : 'rgba(var(--mc),0.4)', fontFamily: 'DM Sans, sans-serif', textAlign: 'left' }}
                >
                  {displayName || 'tap to set name'}
                </button>
              )}
              <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</div>
            </div>
          </div>

          {/* ── Affirmation ── */}
          {affirmation && (
            <div style={{ textAlign: 'center', padding: '8px 0 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <CupSteam variant="latte" size={18} />
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'rgba(var(--mc),0.50)', letterSpacing: '0.3px' }}>
                {affirmation}
              </div>
            </div>
          )}

          {/* ── Week in review ── */}
          {weekStats.length > 0 && (
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '18px 20px', marginBottom: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 16 }}>this week</div>

              {/* 7-day completion grid */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
                {weekStats.map(day => {
                  const pct = day.tasksTotal > 0 ? day.tasksDone / day.tasksTotal : 0
                  const d = new Date(day.date + 'T00:00:00')
                  const dayLabel = ['su','mo','tu','we','th','fr','sa'][d.getDay()]
                  return (
                    <div key={day.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <div style={{ width: '100%', aspectRatio: '1', borderRadius: 8, background: pct > 0.8 ? 'var(--sage)' : pct > 0.5 ? 'rgba(var(--rc),0.35)' : pct > 0 ? 'rgba(var(--rc),0.15)' : 'rgba(var(--rc),0.06)' }} />
                      <span style={{ fontSize: 8, color: 'var(--soft)', opacity: 0.6, fontFamily: 'DM Sans, sans-serif' }}>{dayLabel}</span>
                    </div>
                  )
                })}
              </div>

              {/* Summary stats */}
              <div style={{ display: 'flex', gap: 8 }}>
                {[
                  { label: 'avg tasks done', value: weekStats.length ? `${Math.round(weekStats.reduce((s, d) => s + (d.tasksTotal > 0 ? d.tasksDone / d.tasksTotal : 0), 0) / weekStats.length * 100)}%` : '—' },
                  { label: 'days with intention', value: `${weekStats.filter(d => d.intention).length}` },
                  { label: 'energy logged', value: `${weekStats.filter(d => d.energy).length}d` },
                ].map(stat => (
                  <div key={stat.label} style={{ flex: 1, background: 'rgba(var(--rc),0.05)', borderRadius: 12, padding: '10px 12px' }}>
                    <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, color: 'var(--plum)', fontWeight: 300 }}>{stat.value}</div>
                    <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.7, fontFamily: 'DM Sans, sans-serif', marginTop: 2, lineHeight: 1.3 }}>{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Mood / Energy chart ── */}
          {moodData.length > 0 && <MoodEnergyChart data={moodData} />}

          {/* ── Habits ── */}
          <SectionLabel eyebrow="habits" title={<>daily <em style={{ color: 'var(--mauve)' }}>check-ins</em></>} collapsed={collapsed.has('habits')} onToggle={() => toggleSection('habits')} />

          {!collapsed.has('habits') && <>{historyReady && habits.length === 0 ? (
            <div style={{ padding: '4px 0 20px' }}>
              <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.7, margin: 0 }}>
                no habits yet — add one below to start tracking
              </p>
            </div>
          ) : (
            <div style={{ marginBottom: 6 }}>
              {habits.map(habit => {
                const todayComp = habitComps.find(c => c.habit_id === habit.id && c.date === TODAY)
                const count = todayComp?.count ?? 0
                const done = count >= habit.target
                const streak = calcStreak(habit.id, habit.target, habitComps)
                const ic = ICONS[habit.icon_idx] ?? ICONS[0]
                const isExpanded = expandedHabit === habit.id
                return (
                  <div key={habit.id} style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 14px', marginBottom: 6, position: 'relative', overflow: 'visible' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {/* Checkbox */}
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        <button
                          onClick={() => handleHabitToggle(habit)}
                          style={{
                            width: 28, height: 28, borderRadius: 8, flexShrink: 0,
                            border: `1.5px solid ${done ? 'transparent' : 'rgba(var(--rc),0.25)'}`,
                            background: done ? 'var(--rose)' : 'rgba(var(--rc),0.06)',
                            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'all 0.18s',
                          }}
                        >
                          {done && (
                            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12"/>
                            </svg>
                          )}
                        </button>
                        {sparkleHabitId === habit.id && <SparkleParticles sparkleKey={sparkleKey} />}
                      </div>

                      {/* Icon */}
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: ic.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
                      </div>

                      {/* Name + streak */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: done ? 'var(--soft)' : 'var(--plum)', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.6 : 1, transition: 'all 0.18s' }}>
                          {habit.name}
                        </div>
                        {streak > 0 && (
                          <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.65, marginTop: 1 }}>
                            ✦ {streak} day{streak !== 1 ? 's' : ''}
                          </div>
                        )}
                      </div>

                      {/* Expand heatmap */}
                      <button
                        onClick={() => setExpandedHabit(isExpanded ? null : habit.id)}
                        style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                      >
                        <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points={isExpanded ? '18 15 12 9 6 15' : '6 9 12 15 18 9'}/>
                        </svg>
                      </button>

                      {/* Edit */}
                      <button
                        onClick={() => setHabitModal({ type: 'edit', habit })}
                        style={{ width: 24, height: 24, borderRadius: 7, border: 'none', background: 'rgba(var(--pc),0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                      >
                        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                    </div>

                    {isExpanded && <HabitHeatmap habitId={habit.id} target={habit.target} comps={habitComps} />}
                  </div>
                )
              })}
            </div>
          )}
          <button
            onClick={() => setHabitModal({ type: 'add' })}
            style={{ width: '100%', padding: 10, borderRadius: 12, border: '1.5px dashed rgba(var(--rc),0.2)', background: 'transparent', fontFamily: 'DM Sans,sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', marginBottom: 32 }}
          >
            + add habit
          </button>
          </>}

          {/* ── Day log history ── */}
          <SectionLabel eyebrow="history" title={<>your <em style={{ color: 'var(--mauve)' }}>day log</em></>} collapsed={collapsed.has('history')} onToggle={() => toggleSection('history')} />

          {!collapsed.has('history') && (!historyReady ? (
            <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6 }}>loading…</p>
          ) : dayLog.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.7 }}>
              no days logged yet — your history will appear here once you start checking off tasks and logging energy.
            </p>
          ) : dayLog.map(entry => (
            <DayCard key={entry.date} entry={entry} />
          )))}

          {/* ── Routines ── */}
          <SectionLabel eyebrow="my routines" title="morning & evening" collapsed={collapsed.has('routines')} onToggle={() => toggleSection('routines')} />
          {!collapsed.has('routines') && <>
          <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.6, marginBottom: 22, opacity: 0.8 }}>
            changes take effect immediately. your routine loads fresh each day, ready to check off.
          </p>

          <RoutineSection
            title="morning routine" cards={morning}
            onAdd={() => setRoutineModal({ type: 'add', section: 'morning' })}
            onEdit={card => setRoutineModal({ type: 'edit', section: 'morning', card })}
            onDelete={id => handleRoutineDelete('morning', id)}
            onReorder={(f, t) => handleRoutineReorder('morning', f, t)}
          />
          <RoutineSection
            title="evening routine" cards={evening}
            onAdd={() => setRoutineModal({ type: 'add', section: 'evening' })}
            onEdit={card => setRoutineModal({ type: 'edit', section: 'evening', card })}
            onDelete={id => handleRoutineDelete('evening', id)}
            onReorder={(f, t) => handleRoutineReorder('evening', f, t)}
          />

          {/* ── Schedule settings ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 16px' }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.7 }}>
                <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
              </svg>
              <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1 }}>woke up today</span>
              <input
                type="time"
                value={todayWake ? (toPickerTime(todayWake) ?? '') : ''}
                onChange={e => {
                  const val = fromPickerTime(e.target.value)
                  setTodayWake(val)
                  if (sbRef.current && uidRef.current) {
                    sbRef.current.from('schedules').upsert(
                      { user_id: uidRef.current, date: TODAY, wake_time: val },
                      { onConflict: 'user_id,date' }
                    ).then(() => {})
                  }
                }}
                style={{ background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 16, color: todayWake ? 'var(--plum)' : 'var(--soft)', outline: 'none', fontFamily: 'DM Sans,sans-serif', flexShrink: 0 }}
              />
            </div>
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.7 }}>
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
              <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1 }}>evening starts at</span>
              <input
                type="time"
                defaultValue={toPickerTime(minutesToTime(eveningCutoff))}
                key={eveningCutoff}
                onBlur={e => {
                  const mins = timeToMinutes(fromPickerTime(e.target.value))
                  if (mins !== null) { setEveningCutoff(mins); persistSettings(morning, evening, mins) }
                }}
                style={{ background: 'var(--field)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 10, padding: '6px 10px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans,sans-serif', flexShrink: 0 }}
              />
            </div>
          </div>
          </>}

          {/* ── Appearance ── */}
          <div style={{ marginBottom: 32 }}>
            <SectionLabel eyebrow="appearance" title="theme & colour" collapsed={collapsed.has('appearance')} onToggle={() => toggleSection('appearance')} />
            {!collapsed.has('appearance') && <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '16px 18px' }}>
              {(() => {
                const themes: { id: ColorTheme; label: string; color: string; desc: string }[] = [
                  { id: 'haven', label: 'haven',  color: '#C47880', desc: 'rose & mauve' },
                  { id: 'sage',  label: 'sage',   color: '#6B9E78', desc: 'earthy greens' },
                  { id: 'ocean', label: 'ocean',  color: '#4A8EB0', desc: 'blue & teal' },
                  { id: 'bloom', label: 'bloom',  color: '#9878C8', desc: 'lavender & plum' },
                ]
                const [active, setActive] = [getColorTheme(), (c: ColorTheme) => { setColorTheme(c); window.location.reload() }]
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {themes.map(t => (
                      <button
                        key={t.id}
                        onClick={() => setActive(t.id)}
                        style={{
                          background: active === t.id ? `${t.color}22` : 'transparent',
                          border: `1.5px solid ${active === t.id ? t.color : 'var(--line)'}`,
                          borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
                          textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10,
                          transition: 'all 0.15s',
                        }}
                      >
                        <div style={{ width: 18, height: 18, borderRadius: '50%', background: t.color, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: active === t.id ? t.color : 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>{t.label}</div>
                          <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 1 }}>{t.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              })()}
            </div>}
          </div>

          {/* ── Notifications ── */}
          {notifStatus !== 'unsupported' && (
            <div style={{ marginBottom: 32 }}>
              <SectionLabel eyebrow="reminders" title={<>daily <em style={{ color: 'var(--mauve)' }}>notifications</em></>} collapsed={collapsed.has('reminders')} onToggle={() => toggleSection('reminders')} />
              {!collapsed.has('reminders') && <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '14px 16px' }}>
                {notifStatus === 'denied' ? (
                  <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.5, margin: 0 }}>
                    notifications are blocked in your browser. go to browser settings → site permissions to allow them.
                  </p>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.7 }}>
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                      </svg>
                      <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1 }}>daily habit reminder</span>
                      <button
                        onClick={handleNotifToggle}
                        disabled={notifLoading}
                        style={{
                          width: 44, height: 24, borderRadius: 12, border: 'none', padding: 2,
                          background: notifEnabled ? 'var(--rose)' : 'rgba(var(--rc),0.2)',
                          cursor: notifLoading ? 'not-allowed' : 'pointer',
                          transition: 'background 0.2s', display: 'flex', alignItems: 'center',
                          flexShrink: 0, opacity: notifLoading ? 0.6 : 1,
                        }}
                      >
                        <div style={{
                          width: 20, height: 20, borderRadius: '50%', background: 'white',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                          transform: notifEnabled ? 'translateX(20px)' : 'translateX(0)',
                          transition: 'transform 0.2s',
                        }} />
                      </button>
                    </div>
                    {notifStatus === 'saving' && (
                      <p style={{ fontSize: 11, color: 'var(--soft)', margin: '8px 0 0', opacity: 0.7 }}>saving…</p>
                    )}
                    {notifStatus === 'saved' && (
                      <p style={{ fontSize: 11, color: 'var(--sage-d)', margin: '8px 0 0' }}>✓ notifications enabled</p>
                    )}
                    {!notifEnabled && notifStatus === 'idle' && (
                      <p style={{ fontSize: 11, color: 'var(--soft)', margin: '8px 0 0', opacity: 0.6, lineHeight: 1.5 }}>
                        get a daily push at 8 AM to check your habits — works even when the app is closed
                      </p>
                    )}
                  </>
                )}
              </div>}
            </div>
          )}

        </main>
      </div>
      <BottomNav />

      {routineModal && (
        <RoutineCardModal modal={routineModal} onClose={() => setRoutineModal(null)} onSave={handleRoutineSave} />
      )}

      {habitModal && (
        <HabitAddEditModal modal={habitModal} onClose={() => setHabitModal(null)} onSave={handleHabitSave} onDelete={handleHabitDelete} />
      )}

      {showAvatarPicker && (
        <BottomModal
          title="your avatar"
          onClose={() => setShowAvatarPicker(false)}
          onSave={saveAvatar}
        >
          {/* Gradient swatches */}
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>color</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {AVATAR_GRADIENTS.map((grad, i) => (
                <button
                  key={i}
                  onClick={() => setAvatarGradientDraft(i)}
                  style={{
                    width: 34, height: 34, borderRadius: '50%', background: grad, border: 'none',
                    cursor: 'pointer', flexShrink: 0,
                    outline: i === avatarGradientDraft ? '2.5px solid var(--plum)' : '2.5px solid transparent',
                    outlineOffset: 2, transition: 'outline-color 0.15s',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Icon picker */}
          <div>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>icon</div>
            <IconPicker selected={avatarIconDraft ?? -1} onSelect={idx => setAvatarIconDraft(idx)} />
            <button
              onClick={() => setAvatarIconDraft(null)}
              style={{
                marginTop: 10, padding: '7px 14px', background: 'none',
                border: `1px solid ${avatarIconDraft === null ? 'var(--plum)' : 'var(--line)'}`,
                borderRadius: 10, fontSize: 11, color: avatarIconDraft === null ? 'var(--plum)' : 'var(--soft)',
                cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: avatarIconDraft === null ? 600 : 400,
                transition: 'all 0.15s',
              }}
            >
              use initial ({displayName ? displayName.charAt(0).toUpperCase() : '?'})
            </button>
          </div>
        </BottomModal>
      )}
    </>
  )
}
