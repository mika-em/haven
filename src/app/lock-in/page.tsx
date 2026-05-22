'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import { HAPTIC } from '@/lib/haptic'
import type { SupabaseClient } from '@supabase/supabase-js'

// ── Types ─────────────────────────────────────────────────────────────────────

interface LockInDay { date: string; bridgeType: 'ceiling' | 'floor' }
interface Goal { area: string; goal: string; identity: string }
interface ContingencyRule { trigger: string; response: string }

interface LockInData {
  startDate: string
  dayLog: LockInDay[]
  // Editable text — undefined falls back to built-in defaults
  throughLine?: string
  goals?: Goal[]
  bridgeRegular?: string[]
  bridgeFloor?: string[]
  contingencyRules?: ContingencyRule[]
}

interface Habit { id: string; name: string; done: boolean }

const TODAY = localDateStr()

// ── Built-in defaults ─────────────────────────────────────────────────────────

const D_THROUGH_LINE = "I am someone who keeps moving and stays on her own side — even on hard days."

const D_GOALS: Goal[] = [
  { area: 'career',     goal: 'get a job',          identity: 'I am someone who moves toward growth every day — and my job search is how that shows up right now.' },
  { area: 'fitness',    goal: 'move consistently',  identity: 'I am someone who shows up for her body every day — not perfectly, but always.' },
  { area: 'self-worth', goal: 'build self-worth',   identity: 'I am someone who refuses to call herself a failure for being imperfect.' },
]

const D_BRIDGE_REGULAR = [
  'make or find a drink',
  'position near natural light',
  'write three non-negotiables — one job task, one body task, one win from yesterday',
  'hold each non-negotiable for ten seconds',
  'begin the first task immediately',
]

const D_BRIDGE_FLOOR = [
  'find any drink or sensory substitute',
  'write just one non-negotiable — job or body, whichever feels most accessible',
  'do it for ten minutes',
  'still counts as a full Bridge day',
]

const D_CONTINGENCY: ContingencyRule[] = [
  { trigger: 'no journal available',    response: 'write anywhere — notes app, paper, text yourself' },
  { trigger: 'no drink available',      response: 'use water, anything, or go outside for sixty seconds' },
  { trigger: 'hard or sad day',         response: 'floor version, one task, ten minutes, still counts fully' },
  { trigger: 'avoidance urge hits',     response: 'say "this is discomfort, not danger" out loud — open the document, stay ten minutes before deciding anything else' },
  { trigger: 'miss a day',              response: 'floor version the next day, not optional, never a quit' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function daysBetween(a: string, b: string): number {
  return Math.floor((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000)
}

function offsetDate(d: string, n: number): string {
  const dt = new Date(d + 'T12:00:00'); dt.setDate(dt.getDate() + n)
  return dt.toISOString().split('T')[0]
}

function calcStreak(dayLog: LockInDay[]): number {
  const byDate = new Map(dayLog.map(d => [d.date, d.bridgeType]))
  let streak = 0; let d = TODAY
  while (byDate.has(d)) { streak++; d = offsetDate(d, -1) }
  return streak
}

function fmtShort(ds: string): string {
  const d = new Date(ds + 'T12:00:00')
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
}

// ── Editable field components ─────────────────────────────────────────────────

function EditableText({ value, editing, onChange, multiline, italic, fontSize, color, placeholder }: {
  value: string
  editing: boolean
  onChange: (v: string) => void
  multiline?: boolean
  italic?: boolean
  fontSize?: number
  color?: string
  placeholder?: string
}) {
  const baseStyle: React.CSSProperties = {
    fontFamily: italic ? 'Cormorant Garamond, serif' : 'DM Sans, sans-serif',
    fontStyle: italic ? 'italic' : 'normal',
    fontSize: fontSize ?? 13,
    color: color ?? 'var(--plum)',
    lineHeight: 1.65,
  }
  if (!editing) {
    return multiline
      ? <p style={{ ...baseStyle, margin: 0 }}>{value}</p>
      : <span style={baseStyle}>{value}</span>
  }
  const editStyle: React.CSSProperties = {
    ...baseStyle,
    width: '100%',
    background: 'rgba(var(--rc),0.05)',
    border: '1px solid rgba(var(--rc),0.2)',
    borderRadius: 8,
    padding: '6px 10px',
    outline: 'none',
    resize: 'none',
    boxSizing: 'border-box',
  }
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        rows={3}
        style={editStyle as React.CSSProperties}
        autoCapitalize="sentences"
        placeholder={placeholder}
      />
    )
  }
  return (
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      style={editStyle}
      autoCapitalize="sentences"
      placeholder={placeholder}
    />
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function LockInPage() {
  const [lockIn,      setLockIn]      = useState<LockInData | null>(null)
  const [habits,      setHabits]      = useState<Habit[]>([])
  const [completions, setCompletions] = useState<Set<string>>(new Set())
  const [loaded,      setLoaded]      = useState(false)
  const [editing,     setEditing]     = useState(false)
  const [expanded,    setExpanded]    = useState<'bridge' | 'rules' | null>(null)
  const sbRef      = useRef<SupabaseClient | null>(null)
  const uidRef     = useRef<string | null>(null)
  const lockInRef  = useRef<LockInData | null>(null)
  const saveTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const [{ data: settings }, { data: habitsData }, { data: compsData }] = await Promise.all([
        sb.from('user_settings').select('lock_in').eq('user_id', user.id).maybeSingle(),
        sb.from('habits').select('id, name, icon').eq('user_id', user.id).order('sort_order').order('created_at'),
        sb.from('habit_completions').select('habit_id').eq('user_id', user.id).eq('date', TODAY),
      ])

      const raw = settings?.lock_in
      if (raw && typeof raw === 'object' && (raw as LockInData).startDate) {
        const d = raw as LockInData
        const safe: LockInData = {
          startDate: d.startDate,
          dayLog: Array.isArray(d.dayLog) ? d.dayLog : [],
          throughLine: d.throughLine,
          goals: d.goals,
          bridgeRegular: d.bridgeRegular,
          bridgeFloor: d.bridgeFloor,
          contingencyRules: d.contingencyRules,
        }
        lockInRef.current = safe; setLockIn(safe)
      } else {
        const fresh: LockInData = { startDate: TODAY, dayLog: [] }
        lockInRef.current = fresh; setLockIn(fresh)
        await sb.from('user_settings').upsert(
          { user_id: user.id, lock_in: fresh, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        )
      }

      if (habitsData) {
        const doneSet = new Set((compsData ?? []).map((c: { habit_id: string }) => c.habit_id))
        setHabits(habitsData.map((h: { id: string; name: string }) => ({
          id: h.id, name: h.name, done: doneSet.has(h.id),
        })))
        setCompletions(doneSet)
      }
      setLoaded(true)
    }
    boot()
  }, [])

  function updateLockIn(patch: Partial<LockInData>) {
    if (!lockInRef.current) return
    const updated = { ...lockInRef.current, ...patch }
    lockInRef.current = updated
    setLockIn({ ...updated })
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (sbRef.current && uidRef.current) {
        sbRef.current.from('user_settings').upsert(
          { user_id: uidRef.current, lock_in: updated, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        ).then(() => {})
      }
    }, 800)
  }

  async function saveLockIn(updated: LockInData) {
    lockInRef.current = updated; setLockIn(updated)
    if (sbRef.current && uidRef.current) {
      await sbRef.current.from('user_settings').upsert(
        { user_id: uidRef.current, lock_in: updated, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )
    }
  }

  async function setBridge(type: 'ceiling' | 'floor' | null) {
    if (!lockIn) return
    HAPTIC.medium()
    const existing = lockIn.dayLog.find(d => d.date === TODAY)
    const dayLog = type === null
      ? lockIn.dayLog.filter(d => d.date !== TODAY)
      : existing
        ? lockIn.dayLog.map(d => d.date === TODAY ? { ...d, bridgeType: type } : d)
        : [...lockIn.dayLog, { date: TODAY, bridgeType: type }]
    await saveLockIn({ ...lockIn, dayLog })
  }

  async function toggleHabit(id: string) {
    const h = habits.find(x => x.id === id); if (!h) return
    const nowDone = !h.done
    HAPTIC.light()
    setHabits(prev => prev.map(x => x.id === id ? { ...x, done: nowDone } : x))
    setCompletions(prev => { const n = new Set(prev); nowDone ? n.add(id) : n.delete(id); return n })
    if (sbRef.current && uidRef.current) {
      if (nowDone) {
        await sbRef.current.from('habit_completions').upsert(
          { user_id: uidRef.current, habit_id: id, date: TODAY }, { onConflict: 'habit_id,date' }
        )
      } else {
        await sbRef.current.from('habit_completions').delete()
          .eq('habit_id', id).eq('user_id', uidRef.current).eq('date', TODAY)
      }
    }
  }

  // Derived — fall back to defaults if not customised
  const throughLine    = lockIn?.throughLine    ?? D_THROUGH_LINE
  const goals          = lockIn?.goals          ?? D_GOALS
  const bridgeRegular  = lockIn?.bridgeRegular  ?? D_BRIDGE_REGULAR
  const bridgeFloor    = lockIn?.bridgeFloor    ?? D_BRIDGE_FLOOR
  const contingency    = lockIn?.contingencyRules ?? D_CONTINGENCY
  const dayNum         = lockIn ? daysBetween(lockIn.startDate, TODAY) + 1 : 1
  const streak         = lockIn ? calcStreak(lockIn.dayLog) : 0
  const ceilingDays    = lockIn?.dayLog.filter(d => d.bridgeType === 'ceiling').length ?? 0
  const floorDays      = lockIn?.dayLog.filter(d => d.bridgeType === 'floor').length ?? 0
  const todayBridge    = lockIn?.dayLog.find(d => d.date === TODAY)?.bridgeType ?? null
  const doneCount      = habits.filter(h => h.done).length
  const last30         = Array.from({ length: 30 }, (_, i) => offsetDate(TODAY, i - 29))
  const byDate         = new Map(lockIn?.dayLog.map(d => [d.date, d.bridgeType]) ?? [])

  const glass: React.CSSProperties = {
    background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20,
    padding: '16px 18px', marginBottom: 12,
  }

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="page-main">

        {/* ── Header ── */}
        <div style={{ marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 2 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)', letterSpacing: '1.5px', textTransform: 'uppercase' }}>lock in</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Start date — editable */}
              {editing && lockIn ? (
                <input
                  type="date"
                  value={lockIn.startDate}
                  onChange={e => updateLockIn({ startDate: e.target.value })}
                  style={{ fontSize: 12, color: 'var(--soft)', background: 'rgba(var(--rc),0.06)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 7, padding: '3px 8px', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                />
              ) : lockIn ? (
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)' }}>
                  started {fmtShort(lockIn.startDate)}
                </div>
              ) : null}
              {/* Edit toggle */}
              <button
                onClick={() => setEditing(e => !e)}
                style={{
                  height: 28, borderRadius: 8, border: `1px solid ${editing ? 'var(--rose)' : 'rgba(var(--rc),0.25)'}`,
                  background: editing ? 'rgba(var(--rc),0.12)' : 'rgba(var(--rc),0.05)',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                  color: editing ? 'var(--rose)' : 'var(--soft)', transition: 'all 0.15s',
                  padding: '0 10px', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600,
                }}
              >
                {editing ? (
                  <>
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    done
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    edit
                  </>
                )}
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 30, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.1 }}>
              the great lock in
            </div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 36, color: 'var(--rose)', fontWeight: 400, lineHeight: 1 }}>
              {loaded ? `${dayNum}` : '—'}
              <span style={{ fontSize: 14, color: 'var(--soft)', marginLeft: 3 }}>days</span>
            </div>
          </div>
        </div>

        {/* ── Through-line ── */}
        <div style={{ ...glass, background: 'linear-gradient(135deg, rgba(var(--bc),0.22), rgba(var(--pc),0.10))', borderLeft: '3px solid var(--rose)', borderRadius: 20, marginBottom: 18 }}>
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8, opacity: 0.7 }}>the anchor</div>
          <EditableText
            value={throughLine} editing={editing}
            onChange={v => updateLockIn({ throughLine: v })}
            multiline italic fontSize={17} placeholder="your through-line..."
          />
          {editing && throughLine !== D_THROUGH_LINE && (
            <button onClick={() => updateLockIn({ throughLine: undefined })} style={{ marginTop: 8, fontSize: 10, color: 'var(--soft)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 0, opacity: 0.6 }}>reset to default</button>
          )}
        </div>

        {/* ── The Bridge ── */}
        <div style={{ ...glass }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>the bridge</div>
              <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2 }}>today&apos;s keystone — no zero</div>
            </div>
            {todayBridge && !editing && (
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: todayBridge === 'ceiling' ? 'var(--rose)' : 'var(--soft)' }}>
                {todayBridge === 'ceiling' ? 'regular ✦' : 'floor ✦'}
              </div>
            )}
          </div>

          {!editing && (
            <div style={{ display: 'flex', gap: 8, marginBottom: todayBridge ? 14 : 0 }}>
              {(['ceiling', 'floor'] as const).map(opt => (
                <button
                  key={opt}
                  onClick={() => setBridge(todayBridge === opt ? null : opt)}
                  style={{
                    flex: 1, padding: '10px 12px', borderRadius: 14, cursor: 'pointer',
                    border: `1.5px solid ${todayBridge === opt ? 'var(--rose)' : 'var(--line)'}`,
                    background: todayBridge === opt
                      ? opt === 'ceiling' ? 'rgba(var(--bc),0.35)' : 'rgba(var(--pc),0.18)'
                      : 'var(--field)',
                    textAlign: 'left', transition: 'all 0.15s',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: todayBridge === opt ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>{opt === 'ceiling' ? 'regular' : 'floor'}</div>
                  <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 2, opacity: 0.8 }}>{opt === 'ceiling' ? 'full bridge' : 'one task, 10 min'}</div>
                </button>
              ))}
            </div>
          )}

          {todayBridge && !editing && (
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              {(todayBridge === 'ceiling' ? bridgeRegular : bridgeFloor).map((step, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 8 }}>
                  <div style={{ width: 18, height: 18, borderRadius: '50%', background: 'rgba(var(--rc),0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--rose)' }}>{i + 1}</span>
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.5 }}>{step}</span>
                </div>
              ))}
            </div>
          )}

          {editing && (
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--rose)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 8 }}>regular bridge steps</div>
              {bridgeRegular.map((step, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
                  <span style={{ fontSize: 10, color: 'var(--soft)', width: 16, flexShrink: 0, marginTop: 10 }}>{i + 1}.</span>
                  <input
                    value={step}
                    onChange={e => {
                      const next = [...bridgeRegular]; next[i] = e.target.value
                      updateLockIn({ bridgeRegular: next })
                    }}
                    style={{ flex: 1, background: 'rgba(var(--rc),0.05)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '6px 10px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                  />
                </div>
              ))}
              <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(var(--pc),0.8)', letterSpacing: '1px', textTransform: 'uppercase', marginTop: 14, marginBottom: 8 }}>floor bridge steps</div>
              {bridgeFloor.map((step, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
                  <span style={{ fontSize: 10, color: 'var(--soft)', width: 16, flexShrink: 0, marginTop: 10 }}>{i + 1}.</span>
                  <input
                    value={step}
                    onChange={e => {
                      const next = [...bridgeFloor]; next[i] = e.target.value
                      updateLockIn({ bridgeFloor: next })
                    }}
                    style={{ flex: 1, background: 'rgba(var(--rc),0.05)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '6px 10px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Today's habits ── */}
        {loaded && habits.length > 0 && (
          <div style={{ ...glass }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>identity votes today</div>
              <span style={{ fontSize: 11, color: 'var(--soft)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>{doneCount} / {habits.length}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {habits.map(h => (
                <button
                  key={h.id}
                  onClick={() => !editing && toggleHabit(h.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    background: h.done ? 'rgba(var(--bc),0.18)' : 'transparent',
                    border: 'none', borderRadius: 12, padding: '10px 12px',
                    cursor: editing ? 'default' : 'pointer', width: '100%', textAlign: 'left',
                    transition: 'background 0.15s', opacity: editing ? 0.5 : 1,
                  }}
                >
                  <div style={{
                    width: 22, height: 22, borderRadius: 7, flexShrink: 0,
                    border: `1.5px solid ${h.done ? 'var(--rose)' : 'rgba(var(--rc),0.3)'}`,
                    background: h.done ? 'var(--rose)' : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s',
                  }}>
                    {h.done && <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                  </div>
                  <span style={{ fontSize: 13, color: h.done ? 'var(--mauve)' : 'var(--plum)', fontFamily: 'DM Sans, sans-serif', fontWeight: h.done ? 500 : 400, opacity: h.done ? 0.7 : 1 }}>{h.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── Streaks ── */}
        {loaded && (
          <div style={{ ...glass }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', marginBottom: 14 }}>streaks</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <div style={{ flex: 1.2, background: 'rgba(var(--bc),0.2)', borderRadius: 16, padding: '14px 16px', textAlign: 'center' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 34, color: 'var(--rose)', fontWeight: 400, lineHeight: 1 }}>{streak}</div>
                <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, marginTop: 5, letterSpacing: '0.5px' }}>current streak</div>
              </div>
              <div style={{ flex: 1, background: 'rgba(var(--bc),0.12)', borderRadius: 16, padding: '14px 16px', textAlign: 'center' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, color: 'var(--plum)', fontWeight: 400, lineHeight: 1 }}>{ceilingDays}</div>
                <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, marginTop: 5, letterSpacing: '0.5px' }}>regular days</div>
              </div>
              <div style={{ flex: 1, background: 'rgba(var(--pc),0.12)', borderRadius: 16, padding: '14px 16px', textAlign: 'center' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, color: 'var(--plum)', fontWeight: 400, lineHeight: 1 }}>{floorDays}</div>
                <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, marginTop: 5, letterSpacing: '0.5px' }}>floor days</div>
              </div>
            </div>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', textAlign: 'center', margin: 0, opacity: 0.8 }}>
              both are votes. both count.
            </p>
          </div>
        )}

        {/* ── Identity votes log ── */}
        {loaded && (
          <div style={{ ...glass }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', marginBottom: 14 }}>evidence accumulating</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 6 }}>
              {last30.map(date => {
                const type = byDate.get(date)
                const isToday = date === TODAY
                const isFuture = date > TODAY
                return (
                  <div key={date} title={date} style={{
                    aspectRatio: '1', borderRadius: 8,
                    background: type === 'ceiling' ? 'var(--rose)' : type === 'floor' ? 'rgba(var(--pc),0.45)' : isFuture ? 'transparent' : 'rgba(var(--rc),0.07)',
                    border: isToday ? `2px solid ${type ? 'var(--rose)' : 'rgba(var(--rc),0.4)'}` : type === 'floor' ? '1.5px solid rgba(var(--pc),0.5)' : 'none',
                    opacity: isFuture ? 0.2 : 1,
                  }} />
                )
              })}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 12, justifyContent: 'center' }}>
              {[
                { bg: 'var(--rose)', label: 'regular' },
                { bg: 'rgba(var(--pc),0.45)', label: 'floor', border: '1.5px solid rgba(var(--pc),0.5)' },
                { bg: 'rgba(var(--rc),0.07)', label: 'not recorded' },
              ].map(l => (
                <div key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 3, background: l.bg, border: l.border }} />
                  <span style={{ fontSize: 10, color: 'var(--soft)' }}>{l.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Goals ── */}
        <div style={{ marginBottom: 4 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', marginBottom: 10, opacity: 0.7 }}>the three goals</div>
          {goals.map((g, i) => (
            <div key={i} style={{ ...glass, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                {editing ? (
                  <input
                    value={g.area}
                    onChange={e => {
                      const next = goals.map((x, j) => j === i ? { ...x, area: e.target.value } : x)
                      updateLockIn({ goals: next })
                    }}
                    style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', background: 'rgba(var(--rc),0.06)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 6, padding: '3px 8px', outline: 'none', width: 100 }}
                  />
                ) : (
                  <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif' }}>{g.area}</span>
                )}
                <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>
              {editing ? (
                <input
                  value={g.goal}
                  onChange={e => {
                    const next = goals.map((x, j) => j === i ? { ...x, goal: e.target.value } : x)
                    updateLockIn({ goals: next })
                  }}
                  style={{ width: '100%', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, color: 'var(--plum)', background: 'rgba(var(--rc),0.05)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 8, padding: '6px 10px', outline: 'none', marginBottom: 8, boxSizing: 'border-box' } as React.CSSProperties}
                />
              ) : (
                <div style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, color: 'var(--plum)', marginBottom: 8 }}>{g.goal}</div>
              )}
              <EditableText
                value={g.identity} editing={editing}
                onChange={v => {
                  const next = goals.map((x, j) => j === i ? { ...x, identity: v } : x)
                  updateLockIn({ goals: next })
                }}
                multiline italic fontSize={14} color="var(--mauve)"
                placeholder="I am someone who..."
              />
            </div>
          ))}
          {editing && goals !== D_GOALS && (
            <button onClick={() => updateLockIn({ goals: undefined })} style={{ fontSize: 10, color: 'var(--soft)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: '0 0 12px', opacity: 0.6 }}>reset goals to default</button>
          )}
        </div>

        {/* ── Bridge guide ── */}
        <button
          onClick={() => !editing && setExpanded(e => e === 'bridge' ? null : 'bridge')}
          style={{ width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '14px 18px', cursor: editing ? 'default' : 'pointer', textAlign: 'left', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: editing ? 0.4 : 1 }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>bridge guide</div>
            <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2 }}>edit bridge steps above when in edit mode</div>
          </div>
          <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expanded === 'bridge' ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        {expanded === 'bridge' && !editing && (
          <div style={{ ...glass, marginBottom: 8 }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--rose)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 10 }}>regular bridge</div>
              {bridgeRegular.map((step, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--soft)', width: 16, flexShrink: 0, marginTop: 3 }}>{i + 1}.</span>
                  <span style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.5 }}>{step}</span>
                </div>
              ))}
            </div>
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(var(--pc),0.8)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 10 }}>floor bridge</div>
              {bridgeFloor.map((step, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 8 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--soft)', width: 16, flexShrink: 0, marginTop: 3 }}>{i + 1}.</span>
                  <span style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.5 }}>{step}</span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, padding: '10px 14px', background: 'rgba(var(--bc),0.2)', borderRadius: 12 }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)', margin: 0, textAlign: 'center' }}>
                there is no zero. every day is either regular or floor — never nothing.
              </p>
            </div>
          </div>
        )}

        {/* ── Contingency rules ── */}
        <button
          onClick={() => setExpanded(e => e === 'rules' ? null : 'rules')}
          style={{ width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '14px 18px', cursor: 'pointer', textAlign: 'left', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--plum)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>for hard days</div>
            <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 2 }}>the system has a plan for this</div>
          </div>
          <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expanded === 'rules' ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }}><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        {expanded === 'rules' && (
          <div style={{ ...glass, marginBottom: 8 }}>
            {!editing && (
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.6 }}>
                these exist because your past pattern is quitting after one or two missed days. the contingency rules remove that option.
              </p>
            )}
            {contingency.map((r, i) => (
              <div key={i} style={{ marginBottom: i < contingency.length - 1 ? 16 : 0 }}>
                {editing ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <input
                      value={r.trigger}
                      onChange={e => {
                        const next = contingency.map((x, j) => j === i ? { ...x, trigger: e.target.value } : x)
                        updateLockIn({ contingencyRules: next })
                      }}
                      style={{ fontSize: 11, fontWeight: 700, color: 'var(--soft)', textTransform: 'uppercase', letterSpacing: '0.5px', background: 'rgba(var(--rc),0.05)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 7, padding: '4px 8px', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                    />
                    <input
                      value={r.response}
                      onChange={e => {
                        const next = contingency.map((x, j) => j === i ? { ...x, response: e.target.value } : x)
                        updateLockIn({ contingencyRules: next })
                      }}
                      style={{ fontSize: 13, color: 'var(--plum)', background: 'rgba(var(--rc),0.05)', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 7, padding: '6px 10px', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--soft)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4, fontFamily: 'DM Sans, sans-serif' }}>{r.trigger}</div>
                    <p style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.55, margin: 0 }}>{r.response}</p>
                  </>
                )}
              </div>
            ))}
            {editing && contingency !== D_CONTINGENCY && (
              <button onClick={() => updateLockIn({ contingencyRules: undefined })} style={{ marginTop: 12, fontSize: 10, color: 'var(--soft)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', padding: 0, opacity: 0.6 }}>reset to default</button>
            )}
          </div>
        )}

        <div style={{ marginTop: 16, marginBottom: 8 }}>
          <Link href="/grow" style={{ fontSize: 11, color: 'var(--soft)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, opacity: 0.6 }}>
            <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            back to grow
          </Link>
        </div>

      </main>
      <BottomNav />
    </div>
  )
}
