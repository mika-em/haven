'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'
import HabitModal, { type HabitFormData } from '@/components/ui/HabitModal'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import {
  type Habit, type HabitCompletion,
  isDueOn, currentStreak, bestStreak, consistencyRate,
} from '@/lib/habits'
import type { SupabaseClient } from '@supabase/supabase-js'

// ── Helpers ───────────────────────────────────────────────────────────────────

type CellState = 'future' | 'pre-habit' | 'not-due' | 'done' | 'partial' | 'skipped' | 'missed' | 'paused'

function formatCompDate(date: string, today: string): string {
  if (date === today) return 'today'
  const d   = new Date(date + 'T12:00:00')
  const tod = new Date(today + 'T12:00:00')
  const diff = Math.round((tod.getTime() - d.getTime()) / 86_400_000)
  if (diff === 1) return 'yesterday'
  if (diff < 7) {
    return ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][d.getDay()]
  }
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
  const sameYear = d.getFullYear() === tod.getFullYear()
  return sameYear
    ? `${months[d.getMonth()]} ${d.getDate()}`
    : `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}

// ── Contribution heatmap ──────────────────────────────────────────────────────

function HabitHeatmap({ habit, completions, today }: {
  habit: Habit
  completions: HabitCompletion[]
  today: string
}) {
  const NUM_WEEKS = 18

  const todayDate   = new Date(today + 'T12:00:00')
  const todayDow    = todayDate.getDay()
  const daysSinceMon = todayDow === 0 ? 6 : todayDow - 1

  const startDate = new Date(todayDate)
  startDate.setDate(startDate.getDate() - daysSinceMon - (NUM_WEEKS - 1) * 7)

  const allDays: string[] = []
  for (let i = 0; i < NUM_WEEKS * 7; i++) {
    const d = new Date(startDate)
    d.setDate(startDate.getDate() + i)
    allDays.push(localDateStr(d))
  }

  const weeks: string[][] = []
  for (let w = 0; w < NUM_WEEKS; w++) weeks.push(allDays.slice(w * 7, w * 7 + 7))

  const compMap  = new Map(completions.map(c => [c.date, c]))
  const created  = habit.created_at.slice(0, 10)
  const target   = habit.target_value ?? 1
  const habColor = habit.color ?? '#88b48c'

  const pausedAt = habit.status === 'paused' && habit.paused_at ? habit.paused_at : null

  function getCellState(date: string): CellState {
    if (date > today)   return 'future'
    if (date < created) return 'pre-habit'
    if (pausedAt && date >= pausedAt) return 'paused'
    const comp = compMap.get(date)
    if (comp?.skipped)  return 'skipped'
    if (comp && comp.value >= target) return 'done'
    if (comp && comp.value > 0 && habit.measure_type !== 'binary') return 'partial'
    if (!isDueOn(habit, date)) return 'not-due'
    return 'missed'
  }

  function cellStyle(state: CellState): React.CSSProperties {
    const base: React.CSSProperties = { width: 13, height: 13, borderRadius: 3, flexShrink: 0 }
    switch (state) {
      case 'done':    return { ...base, background: habColor, opacity: 0.85 }
      case 'skipped': return { ...base, border: `1.5px dashed ${habColor}`, opacity: 0.4 }
      case 'missed':  return { ...base, background: 'rgba(200,149,122,0.10)', border: '1px solid rgba(200,149,122,0.15)' }
      case 'not-due': return { ...base, background: 'rgba(var(--rc),0.04)' }
      case 'partial': return { ...base, background: habColor, opacity: 0.35 }
      case 'paused':  return { ...base, background: 'rgba(var(--rc),0.04)', border: '1px dashed rgba(var(--rc),0.18)' }
      default:        return { ...base }
    }
  }

  const MONTHS   = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const DAY_LBLS = ['M','','W','','F','','S']

  const monthLabels: (string | null)[] = weeks.map((week, wi) => {
    const cur = new Date(week[0] + 'T12:00:00').getMonth()
    if (wi === 0) return MONTHS[cur]
    const prev = new Date(weeks[wi - 1][0] + 'T12:00:00').getMonth()
    return cur !== prev ? MONTHS[cur] : null
  })

  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ display: 'inline-flex', gap: 2, alignItems: 'flex-start', paddingBottom: 2 }}>
        {/* Day labels */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 18, marginRight: 2 }}>
          {DAY_LBLS.map((l, i) => (
            <div key={i} style={{ width: 10, height: 13, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', fontSize: 7.5, color: 'var(--soft)', opacity: 0.45, fontFamily: 'DM Sans, sans-serif' }}>
              {l}
            </div>
          ))}
        </div>
        {/* Week columns */}
        {weeks.map((week, wi) => (
          <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ height: 14, paddingBottom: 2, fontSize: 7.5, color: 'var(--soft)', opacity: 0.5, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'nowrap' }}>
              {monthLabels[wi] ?? ''}
            </div>
            {week.map((date, di) => {
              const state = getCellState(date)
              return <div key={di} style={cellStyle(state)} title={date} />
            })}
          </div>
        ))}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
        {([
          { label: 'done',    s: cellStyle('done')    },
          ...(habit.measure_type !== 'binary' ? [{ label: 'partial', s: cellStyle('partial') }] : []),
          { label: 'skipped', s: cellStyle('skipped') },
          { label: 'missed',  s: cellStyle('missed')  },
          { label: 'off',     s: cellStyle('not-due') },
          ...(pausedAt ? [{ label: 'paused', s: cellStyle('paused') }] : []),
        ] as { label: string; s: React.CSSProperties }[]).map(({ label, s }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ ...s, width: 9, height: 9, flexShrink: 0 }} />
            <span style={{ fontSize: 9, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: 0.55 }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function HabitDetailPage() {
  const { id }   = useParams<{ id: string }>()
  const router   = useRouter()
  const sbRef    = useRef<SupabaseClient | null>(null)
  const uidRef   = useRef<string | null>(null)

  const [habit,       setHabit]       = useState<Habit | null>(null)
  const [completions, setCompletions] = useState<HabitCompletion[]>([])
  const [loaded,      setLoaded]      = useState(false)
  const [window30_90, setWindow]      = useState<30 | 90>(30)
  const [showEdit,    setShowEdit]    = useState(false)
  const { toast, showToast } = useToast()

  const today = localDateStr()

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const cutoff = (() => {
        const d = new Date(); d.setDate(d.getDate() - 400); return localDateStr(d)
      })()

      const [{ data: h }, { data: comps }] = await Promise.all([
        sb.from('habits').select('*').eq('id', id).eq('user_id', user.id).single(),
        sb.from('habit_completions')
          .select('id,habit_id,date,value,skipped,note,created_at')
          .eq('habit_id', id).eq('user_id', user.id)
          .gte('date', cutoff)
          .order('date', { ascending: false }),
      ])
      if (h)     setHabit(h as Habit)
      if (comps) setCompletions(comps as HabitCompletion[])
      setLoaded(true)
    }
    boot()
  }, [id])

  const refDate = habit?.status === 'paused' && habit.paused_at ? habit.paused_at : today

  const effectiveWindow = useMemo(() => {
    if (!habit) return window30_90
    const createdMs = new Date(habit.created_at.slice(0, 10) + 'T12:00:00').getTime()
    const refMs     = new Date(refDate + 'T12:00:00').getTime()
    const habitAgeDays = Math.max(1, Math.round((refMs - createdMs) / 86_400_000) + 1)
    return Math.min(window30_90, habitAgeDays)
  }, [habit, window30_90, refDate])

  const stats = useMemo(() => {
    if (!habit) return null
    return {
      cur:  currentStreak(habit, completions, refDate),
      best: bestStreak(habit, completions, refDate),
      rate: consistencyRate(habit, completions, effectiveWindow, refDate),
    }
  }, [habit, completions, effectiveWindow, refDate])

  async function handleEdit(data: HabitFormData) {
    const sb = sbRef.current; const uid = uidRef.current
    if (!sb || !uid || !data.id) return
    const patch = {
      name: data.name, icon_idx: data.icon_idx, color: data.color ?? null,
      schedule_type: data.schedule_type, schedule_days: data.schedule_days ?? null,
      weekly_target: data.weekly_target ?? null, interval_days: data.interval_days ?? null,
      reminder_time: data.reminder_time ?? null, routine_anchor: data.routine_anchor ?? null,
      energy_tag: data.energy_tag ?? null, status: data.status ?? 'active',
    }
    const { data: updated } = await sb.from('habits').update(patch).eq('id', data.id).select('*').single()
    if (updated) setHabit(updated as Habit)
    setShowEdit(false)
    showToast('habit updated')
  }

  // ── Derived ────────────────────────────────────────────────────────────────

  const ic        = habit ? (ICONS[habit.icon_idx] ?? ICONS[0]) : null
  const habColor  = habit?.color ?? '#88b48c'
  const doneTotal = completions.filter(c => !c.skipped && c.value >= (habit?.target_value ?? 1)).length
  const history   = completions.slice(0, 60)

  const streakUnit = habit?.schedule_type === 'weekly_target' ? 'wk' : 'd'

  const labelSt: React.CSSProperties = {
    fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase',
    color: 'var(--soft)', opacity: 0.6, fontFamily: 'DM Sans, sans-serif',
  }

  const cardSt: React.CSSProperties = {
    background: 'var(--glass)', backdropFilter: 'blur(12px)',
    borderRadius: 20, padding: '18px 20px', marginBottom: 10,
    border: '1px solid rgba(var(--rc),0.07)',
  }

  const actionBtnSt: React.CSSProperties = {
    width: '100%', padding: '14px 16px', borderRadius: 16,
    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
    fontFamily: 'DM Sans, sans-serif', fontSize: 13, textAlign: 'left',
  }

  return (
    <>
      <TopNav />
      <main style={{
        minHeight: '100dvh',
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 68px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 88px)',
        background: 'var(--bg)',
      }}>
        <div style={{ maxWidth: 430, margin: '0 auto', padding: '0 22px' }}>

          {/* Back */}
          <button
            onClick={() => router.back()}
            style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', padding: '0 0 18px', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12 }}
          >
            <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            grow
          </button>

          {/* Loading skeleton */}
          {!loaded && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <SkeletonCard>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <Skeleton height={52} width={52} style={{ borderRadius: 16, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <Skeleton height={14} width="60%" style={{ marginBottom: 8 }} />
                    <Skeleton height={10} width="35%" />
                  </div>
                </div>
              </SkeletonCard>
              <SkeletonCard><Skeleton height={90} /></SkeletonCard>
              <SkeletonCard><Skeleton height={120} /></SkeletonCard>
            </div>
          )}

          {/* Not found */}
          {loaded && !habit && (
            <p style={{ fontSize: 14, color: 'var(--soft)', fontStyle: 'italic', textAlign: 'center', paddingTop: 60 }}>
              habit not found
            </p>
          )}

          {/* Main content */}
          {loaded && habit && ic && (
            <>
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
                <div style={{
                  width: 52, height: 52, borderRadius: 16, flexShrink: 0,
                  background: ic.bg,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: `2px solid ${habColor}55`,
                  boxShadow: `0 0 0 4px ${habColor}18`,
                }}>
                  <svg
                    viewBox="0 0 24 24" width={22} height={22} fill="none"
                    stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                    dangerouslySetInnerHTML={{ __html: ic.path }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{
                    fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
                    fontSize: 26, fontWeight: 300, color: 'var(--plum)',
                    margin: 0, lineHeight: 1.1, wordBreak: 'break-word',
                  }}>
                    {habit.name}
                  </h2>
                  <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 3, fontFamily: 'DM Sans, sans-serif', opacity: 0.6 }}>
                    {habit.schedule_type === 'daily'
                      ? 'every day'
                      : habit.schedule_type === 'weekdays'
                        ? `${habit.schedule_days?.length ?? 0} days a week`
                        : habit.schedule_type === 'weekly_target'
                          ? `${habit.weekly_target ?? 1}× per week`
                          : `every ${habit.interval_days} days`}
                  </div>
                </div>
              </div>

              {/* Stats */}
              <div style={cardSt}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div style={labelSt}>streaks &amp; consistency</div>
                  <div style={{ display: 'flex', background: 'rgba(var(--rc),0.06)', borderRadius: 8, padding: 2, gap: 2 }}>
                    {([30, 90] as const).map(w => (
                      <button
                        key={w}
                        onClick={() => setWindow(w)}
                        style={{
                          padding: '3px 9px', borderRadius: 6, border: 'none', cursor: 'pointer',
                          fontSize: 9, fontWeight: 700, fontFamily: 'DM Sans, sans-serif',
                          background: window30_90 === w ? 'var(--surface)' : 'transparent',
                          color: window30_90 === w ? 'var(--plum)' : 'var(--soft)',
                          boxShadow: window30_90 === w ? '0 1px 4px rgba(61,40,48,0.1)' : 'none',
                          transition: 'all 0.15s',
                        }}
                      >
                        {w}d
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  {[
                    { label: 'current streak', value: stats!.cur,  suffix: streakUnit },
                    { label: 'best streak',    value: stats!.best, suffix: streakUnit },
                    { label: `${effectiveWindow}d consistency`, value: Math.round(stats!.rate * 100), suffix: '%' },
                  ].map(({ label, value, suffix }) => (
                    <div key={label} style={{ textAlign: 'center' }}>
                      <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 30, fontWeight: 300, color: 'var(--plum)', lineHeight: 1 }}>
                        {value}<span style={{ fontSize: 13, opacity: 0.55 }}>{suffix}</span>
                      </div>
                      <div style={{ fontSize: 8.5, color: 'var(--soft)', marginTop: 5, fontFamily: 'DM Sans, sans-serif', opacity: 0.55, lineHeight: 1.3 }}>
                        {label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Heatmap */}
              <div style={cardSt}>
                <div style={{ ...labelSt, marginBottom: 12 }}>history</div>
                <HabitHeatmap habit={habit} completions={completions} today={today} />
              </div>

              {/* Completion list */}
              {history.length > 0 && (
                <div style={cardSt}>
                  <div style={{ ...labelSt, marginBottom: 14 }}>
                    completions &mdash; {doneTotal} total
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {history.map((comp, i) => {
                      const isDone = !comp.skipped && comp.value >= (habit.target_value ?? 1)
                      return (
                        <div
                          key={comp.id ?? `${comp.date}-${i}`}
                          style={{
                            display: 'flex', alignItems: 'flex-start', gap: 10,
                            padding: '9px 0',
                            borderBottom: i < history.length - 1 ? '1px solid rgba(var(--rc),0.06)' : 'none',
                          }}
                        >
                          {/* Status dot */}
                          <div style={{ flexShrink: 0, marginTop: 2 }}>
                            {isDone ? (
                              <div style={{ width: 16, height: 16, borderRadius: '50%', background: habColor, opacity: 0.8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <svg viewBox="0 0 24 24" width={8} height={8} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12"/>
                                </svg>
                              </div>
                            ) : (
                              <div style={{ width: 16, height: 16, borderRadius: '50%', border: `1.5px dashed ${habColor}`, opacity: 0.4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <svg viewBox="0 0 24 24" width={7} height={7} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round">
                                  <line x1="5" y1="12" x2="19" y2="12"/>
                                </svg>
                              </div>
                            )}
                          </div>

                          {/* Date + note */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                              <span style={{ fontSize: 12, color: isDone ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
                                {formatCompDate(comp.date, today)}
                              </span>
                              {comp.skipped && (
                                <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.45, fontStyle: 'italic', fontFamily: 'DM Sans, sans-serif' }}>skipped</span>
                              )}
                            </div>
                            {comp.note && (
                              <div style={{ fontSize: 11, color: 'var(--soft)', fontStyle: 'italic', marginTop: 2, lineHeight: 1.45, opacity: 0.7 }}>
                                {comp.note}
                              </div>
                            )}
                          </div>

                          {/* Short date on right */}
                          <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.3, flexShrink: 0, fontFamily: 'DM Sans, sans-serif', marginTop: 2 }}>
                            {comp.date.slice(5).replace('-', '/')}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                {habit.status === 'paused' && (
                  <div style={{ padding: '10px 14px', borderRadius: 14, background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.08)', fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', lineHeight: 1.5 }}>
                    Paused — pick it back up whenever you&apos;re ready.
                  </div>
                )}
                {habit.status !== 'paused' && (
                  <button
                    onClick={() => setShowEdit(true)}
                    style={{ ...actionBtnSt, border: '1px solid rgba(var(--rc),0.15)', background: 'var(--glass)', backdropFilter: 'blur(12px)', color: 'var(--plum)' }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                    edit habit
                  </button>
                )}
                {habit.status === 'active' && (
                  <button
                    onClick={async () => {
                      const sb = sbRef.current; if (!sb || !habit) return
                      const pausedDate = localDateStr()
                      await sb.from('habits').update({ status: 'paused', paused_at: pausedDate }).eq('id', habit.id)
                      setHabit(h => h ? { ...h, status: 'paused', paused_at: pausedDate } : h)
                      showToast('paused — pick it back up whenever you\'re ready')
                    }}
                    style={{ ...actionBtnSt, border: '1px solid rgba(var(--rc),0.08)', background: 'transparent', color: 'var(--soft)', opacity: 0.65 }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>
                    </svg>
                    pause
                  </button>
                )}
                {habit.status === 'paused' && (
                  <button
                    onClick={async () => {
                      const sb = sbRef.current; if (!sb || !habit) return
                      await sb.from('habits').update({ status: 'active', paused_at: null }).eq('id', habit.id)
                      setHabit(h => h ? { ...h, status: 'active', paused_at: null } : h)
                      showToast('welcome back')
                    }}
                    style={{ ...actionBtnSt, border: '1px solid rgba(var(--rc),0.15)', background: 'var(--glass)', backdropFilter: 'blur(12px)', color: 'var(--plum)' }}
                  >
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="5 3 19 12 5 21 5 3"/>
                    </svg>
                    resume
                  </button>
                )}
                <button
                  onClick={async () => {
                    const sb = sbRef.current; if (!sb || !habit) return
                    await sb.from('habits').update({ status: 'archived' }).eq('id', habit.id)
                    router.back()
                  }}
                  style={{ ...actionBtnSt, border: '1px solid rgba(var(--rc),0.08)', background: 'transparent', color: 'var(--soft)', opacity: 0.55 }}
                >
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="21 8 21 21 3 21 3 8"/>
                    <rect x="1" y="3" width="22" height="5"/>
                    <line x1="10" y1="12" x2="14" y2="12"/>
                  </svg>
                  archive
                </button>
              </div>
            </>
          )}
        </div>
      </main>

      <BottomNav />

      {showEdit && habit && (
        <HabitModal
          habit={habit}
          onClose={() => setShowEdit(false)}
          onSave={handleEdit}
        />
      )}

      <Toast message={toast} />
    </>
  )
}
