'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import WheelChart from '@/components/ui/WheelChart'
import { type CheckIn, type WheelEntry, type WheelArea, MOOD_STYLE, WHEEL_AREAS, wheelAverage } from '@/lib/self'
import { localDateStr } from '@/lib/schedule'
import { tryCreateClient } from '@/lib/supabase'
import { useDailyContext } from '@/lib/dailyContext'
import AILoadingScreen from '@/components/ui/AILoadingScreen'

// ── Helpers ───────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'haven_v4'

function readKey<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw)
    return p[key] !== undefined ? p[key] : fallback
  } catch { return fallback }
}

function getLast28Days(): string[] {
  return Array.from({ length: 28 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (27 - i))
    return d.toISOString().split('T')[0]
  })
}

function getCheckInStreak(checkIns: CheckIn[]): number {
  const dates = new Set(checkIns.map(c => c.date))
  let streak = 0
  const d = new Date()
  while (true) {
    const key = d.toISOString().split('T')[0]
    if (!dates.has(key)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}

function formatDate(date: string): string {
  const d = new Date(date + 'T12:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ── Mood history grid ─────────────────────────────────────────────────────────

function MoodGrid({ checkIns }: { checkIns: CheckIn[] }) {
  const days   = getLast28Days()
  const byDate = Object.fromEntries(checkIns.map(c => [c.date, c]))
  const today  = new Date().toISOString().split('T')[0]

  // Split into 4 rows of 7
  const weeks = [days.slice(0, 7), days.slice(7, 14), days.slice(14, 21), days.slice(21, 28)]

  return (
    <div>
      {/* Day-of-week headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 6 }}>
        {['M','T','W','T','F','S','S'].map((d, i) => (
          <div key={i} style={{ textAlign: 'center', fontSize: 9, fontWeight: 600, color: 'var(--soft)', letterSpacing: '0.3px' }}>{d}</div>
        ))}
      </div>

      {weeks.map((week, wi) => (
        <div key={wi} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
          {week.map(date => {
            const ci      = byDate[date]
            const isToday = date === today
            const ms      = ci ? MOOD_STYLE[ci.mood] : null
            return (
              <div
                key={date}
                title={ci ? `${date}: ${ci.mood}` : date}
                style={{
                  height: 28, borderRadius: 6,
                  background: ms ? ms.bg : 'rgba(var(--rc),0.06)',
                  border: `1.5px solid ${isToday ? (ms?.color ?? 'rgba(var(--rc),0.3)') : 'transparent'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'all 0.2s',
                }}
              >
                {ms && <div style={{ width: 7, height: 7, borderRadius: '50%', background: ms.color, opacity: 0.8 }} />}
              </div>
            )
          })}
        </div>
      ))}

      {/* Legend */}
      <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        {(Object.entries(MOOD_STYLE) as [keyof typeof MOOD_STYLE, typeof MOOD_STYLE[keyof typeof MOOD_STYLE]][]).map(([id, ms]) => (
          <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: ms.color, opacity: 0.8 }} />
            <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>{ms.label}</span>
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: 'rgba(var(--rc),0.1)' }} />
          <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>no entry</span>
        </div>
      </div>
    </div>
  )
}

// ── Mood stats row ────────────────────────────────────────────────────────────

function MoodStats({ checkIns }: { checkIns: CheckIn[] }) {
  if (checkIns.length === 0) return null

  const streak = getCheckInStreak(checkIns)

  // Most common mood (last 28 days)
  const recent28 = checkIns.filter(c => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 28)
    return new Date(c.date) >= cutoff
  })
  const moodCounts: Partial<Record<string, number>> = {}
  recent28.forEach(c => { moodCounts[c.mood] = (moodCounts[c.mood] ?? 0) + 1 })
  const topMood = Object.entries(moodCounts).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] ?? null

  // Average energy (last 7 days)
  const recent7 = checkIns.filter(c => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 7)
    return new Date(c.date) >= cutoff
  })
  const avgEnergy = recent7.length > 0
    ? (recent7.reduce((s, c) => s + c.energy, 0) / recent7.length).toFixed(1)
    : null

  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
      {streak > 0 && (
        <div style={{ flex: 1, background: 'var(--glass)', border: 'none', borderRadius: 16, padding: '12px 14px', textAlign: 'center' }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, color: 'var(--plum)', fontWeight: 400, lineHeight: 1 }}>{streak}</div>
          <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, marginTop: 4 }}>day streak</div>
        </div>
      )}
      {topMood && MOOD_STYLE[topMood as keyof typeof MOOD_STYLE] && (
        <div style={{ flex: 1, background: MOOD_STYLE[topMood as keyof typeof MOOD_STYLE].bg, border: 'none', borderRadius: 16, padding: '12px 14px', textAlign: 'center' }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 16, color: MOOD_STYLE[topMood as keyof typeof MOOD_STYLE].color, fontWeight: 500, lineHeight: 1.2 }}>{topMood}</div>
          <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, marginTop: 4 }}>most common</div>
        </div>
      )}
      {avgEnergy && (
        <div style={{ flex: 1, background: 'var(--glass)', border: 'none', borderRadius: 16, padding: '12px 14px', textAlign: 'center' }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, color: 'var(--plum)', fontWeight: 400, lineHeight: 1 }}>{avgEnergy}</div>
          <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, marginTop: 4 }}>avg energy (7d)</div>
        </div>
      )}
    </div>
  )
}

// ── Wheel insights — period aggregation + animated wheel ─────────────────────

type Period = 'weekly' | 'monthly' | 'quarterly'

interface AggEntry {
  label: string
  date: string
  scores: Record<WheelArea, number>
  notes: Record<WheelArea, string>
  entryCount: number
}

function aggregate(entries: WheelEntry[], period: Period): AggEntry[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  if (period === 'weekly') {
    return sorted.map(e => ({
      label:      formatDate(e.date),
      date:       e.date,
      scores:     e.scores,
      notes:      (e.notes ?? {}) as Record<WheelArea, string>,
      entryCount: 1,
    }))
  }
  const groups: Record<string, WheelEntry[]> = {}
  sorted.forEach(e => {
    const d = new Date(e.date + 'T12:00:00')
    const key = period === 'monthly'
      ? d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
      : `Q${Math.floor(d.getMonth() / 3) + 1} '${String(d.getFullYear()).slice(-2)}`
    ;(groups[key] ??= []).push(e)
  })
  return Object.entries(groups).map(([label, group]) => {
    const scores = Object.fromEntries(
      WHEEL_AREAS.map(a => [a.id, group.reduce((s, e) => s + (e.scores[a.id] ?? 5), 0) / group.length])
    ) as Record<WheelArea, number>
    const notes = Object.fromEntries(
      WHEEL_AREAS.map(a => [a.id, group.map(e => (e.notes as Record<WheelArea,string>)?.[a.id]).filter(n => n?.trim()).join(' · ')])
    ) as Record<WheelArea, string>
    return { label, date: group[group.length - 1].date, scores, notes, entryCount: group.length }
  })
}

function WheelInsights({ entries }: { entries: WheelEntry[] }) {
  const [period, setPeriod] = useState<Period>('weekly')
  const aggregated = useMemo(() => aggregate(entries, period), [entries, period])
  const [idx, setIdx] = useState(Math.max(0, aggregated.length - 1))

  useEffect(() => { setIdx(Math.max(0, aggregated.length - 1)) }, [period, aggregated.length])

  if (entries.length === 0) {
    return (
      <div style={{ background: 'var(--glass)', border: 'none', borderRadius: 20, padding: '24px 18px', textAlign: 'center' }}>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0 }}>
          complete a wheel check-in on the Self tab to see trends here
        </p>
      </div>
    )
  }

  const current  = aggregated[idx]
  const previous = idx > 0 ? aggregated[idx - 1] : null
  const avg      = (v: Record<WheelArea, number>) => Object.values(v).reduce((a, b) => a + b, 0) / WHEEL_AREAS.length
  const delta    = previous ? avg(current.scores) - avg(previous.scores) : null
  const areasWithNotes = WHEEL_AREAS.filter(a => current.notes?.[a.id]?.trim())

  const W = 100, H = 28, PAD = 3
  function xPos(i: number, total: number) { return total < 2 ? W / 2 : PAD + (i / (total - 1)) * (W - PAD * 2) }
  function yPos(s: number)                { return H - PAD - ((s - 1) / 9) * (H - PAD * 2) }

  return (
    <div>
      {/* Period switcher */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 18, padding: 4, borderRadius: 14, background: 'var(--glass)', border: 'none', width: 'fit-content' }}>
        {(['weekly', 'monthly', 'quarterly'] as Period[]).map(p => (
          <button key={p} onClick={() => setPeriod(p)} style={{ position: 'relative', padding: '6px 14px', borderRadius: 10, border: 'none', background: period === p ? 'var(--plum)' : 'transparent', color: period === p ? 'rgba(255,248,248,0.95)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 10, fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', cursor: 'pointer', transition: 'all 0.2s' }}>
            {p}
          </button>
        ))}
      </div>

      {/* Selected entry header */}
      <div style={{ textAlign: 'center', marginBottom: 16 }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--plum)', fontWeight: 300 }}>{current.label}</div>
        <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 4, letterSpacing: '0.5px' }}>
          avg <strong style={{ color: 'var(--mauve)' }}>{avg(current.scores).toFixed(1)}</strong>
          {delta !== null && (
            <span style={{ marginLeft: 8, color: delta >= 0 ? '#487850' : '#b85868', fontWeight: 700 }}>
              {delta >= 0 ? '↑' : '↓'} {Math.abs(delta).toFixed(1)}
            </span>
          )}
          {current.entryCount > 1 && <span style={{ marginLeft: 8 }}>· {current.entryCount} entries</span>}
        </div>
      </div>

      {/* Animated wheel */}
      <AnimatePresence mode="wait">
        <motion.div key={`${period}-${idx}`} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
          style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <WheelChart scores={current.scores} size={240} />
        </motion.div>
      </AnimatePresence>

      {/* Timeline scrubber */}
      {aggregated.length > 1 && (
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10, opacity: 0.7 }}>timeline</div>
          <div style={{ position: 'relative', padding: '8px 0' }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, background: 'var(--line)', transform: 'translateY(-50%)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
              {aggregated.map((e, i) => {
                const hasNotes = WHEEL_AREAS.some(a => e.notes?.[a.id]?.trim())
                return (
                  <button key={i} onClick={() => setIdx(i)} style={{ background: 'none', border: 'none', padding: '4px 2px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <motion.div
                      animate={{ scale: i === idx ? 1.5 : 1, background: i === idx ? 'var(--plum)' : hasNotes ? 'var(--sage-d)' : 'var(--line)' }}
                      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                      style={{ width: 8, height: 8, borderRadius: '50%' }}
                    />
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Notes for this period */}
      <AnimatePresence mode="wait">
        {areasWithNotes.length > 0 && (
          <motion.div key={`notes-${period}-${idx}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10, opacity: 0.7 }}>reflections</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {areasWithNotes.map(area => (
                <div key={area.id} style={{ background: 'var(--glass)', border: 'none', borderRadius: 14, padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 7, height: 7, borderRadius: '50%', background: area.color }} />
                      <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--plum)' }}>{area.label}</span>
                    </div>
                    <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 14, color: 'var(--mauve)' }}>
                      {current.scores[area.id].toFixed(period === 'weekly' ? 0 : 1)}
                    </span>
                  </div>
                  <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', lineHeight: 1.55, margin: 0 }}>
                    &ldquo;{current.notes[area.id]}&rdquo;
                  </p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Area sparklines */}
      <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 12, opacity: 0.7 }}>
        trends · {aggregated.length} {period === 'weekly' ? 'weeks' : period === 'monthly' ? 'months' : 'quarters'}
      </div>
      <div style={{ background: 'var(--glass)', border: 'none', borderRadius: 20, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {WHEEL_AREAS.map(area => {
          const vals   = aggregated.map(e => e.scores[area.id] ?? 5)
          const latest = vals[idx]
          const first  = vals[0]
          const trend  = latest - first
          let path = ''
          vals.forEach((v, i) => { path += `${i === 0 ? 'M' : 'L'}${xPos(i, vals.length).toFixed(1)},${yPos(v).toFixed(1)} ` })

          return (
            <div key={area.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: area.color, flexShrink: 0 }} />
              <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 12, color: 'var(--plum)', width: 80, flexShrink: 0 }}>{area.label}</span>
              <svg width={W} height={H} style={{ flex: 1, overflow: 'visible', flexShrink: 0 }}>
                <polyline points={vals.map((v, i) => `${xPos(i, vals.length).toFixed(1)},${yPos(v).toFixed(1)}`).join(' ')}
                  fill="none" stroke={area.color} strokeOpacity="0.65" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <motion.circle
                  animate={{ cx: xPos(idx, vals.length), cy: yPos(latest) }}
                  transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                  r="3" fill={area.color} />
              </svg>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexShrink: 0 }}>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 15, color: 'var(--plum)' }}>{latest.toFixed(period === 'weekly' ? 0 : 1)}</span>
                {trend !== 0 && (
                  <span style={{ fontSize: 9, fontWeight: 700, color: trend > 0 ? '#487850' : '#b85868', width: 24, textAlign: 'right' }}>
                    {trend > 0 ? '+' : ''}{trend.toFixed(period === 'weekly' ? 0 : 1)}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Energy data types ─────────────────────────────────────────────────────────

type EnergyRow = { date: string; energy?: string | null; energy_evening?: string | null; mood_morning?: string[] | null }

const WARM_MOODS = new Set(['calm', 'hopeful', 'motivated', 'grateful', 'content'])
function moodDotColor(moods: string[]): string {
  const hasCool = moods.some(m => !WARM_MOODS.has(m))
  return hasCool ? 'rgba(110,130,180,0.75)' : 'rgba(200,104,120,0.8)'
}

const ENERGY_NUM: Record<string, number> = { low: 1, okay: 2, medium: 2, good: 3, high: 3, great: 4 }
const ENERGY_COLOR: Record<string, string> = { low: '#9A7A68', okay: '#7A9F7E', good: '#C4943C', great: '#C86878' }
const ENERGY_LABEL: Record<number, string> = { 1: 'low', 2: 'okay', 3: 'good', 4: 'great' }

// ── Energy chart (SVG, 8-week morning energy) ─────────────────────────────────

function EnergyChart({ rows }: { rows: EnergyRow[] }) {
  const VW = 300, VH = 68, PAD_X = 6, PAD_Y = 8

  // Only rows with a morning energy reading
  const points = rows
    .filter(r => r.energy && ENERGY_NUM[r.energy] !== undefined)
    .map(r => ({ date: r.date, val: ENERGY_NUM[r.energy!], moods: r.mood_morning ?? [] }))

  if (points.length === 0) {
    return (
      <div style={{ background: 'var(--glass)', borderRadius: 16, padding: '20px 16px', textAlign: 'center' }}>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)', margin: 0, opacity: 0.7 }}>
          energy from morning setup will appear here
        </p>
      </div>
    )
  }

  const earliest = new Date(points[0].date + 'T12:00:00').getTime()
  const latest   = new Date(points[points.length - 1].date + 'T12:00:00').getTime()
  const span     = Math.max(latest - earliest, 86_400_000)

  function xOf(date: string) {
    const t = new Date(date + 'T12:00:00').getTime()
    return PAD_X + ((t - earliest) / span) * (VW - PAD_X * 2)
  }
  function yOf(val: number) {
    return VH - PAD_Y - ((val - 1) / 3) * (VH - PAD_Y * 2)
  }

  const polyPts = points.map(p => `${xOf(p.date).toFixed(1)},${yOf(p.val).toFixed(1)}`).join(' ')

  // Week boundary ticks (Monday dates within range)
  const weekTicks: string[] = []
  const cursor = new Date(points[0].date + 'T12:00:00')
  // advance to next Monday
  cursor.setDate(cursor.getDate() + ((8 - cursor.getDay()) % 7 || 7))
  while (cursor.getTime() <= latest) {
    weekTicks.push(cursor.toISOString().split('T')[0])
    cursor.setDate(cursor.getDate() + 7)
  }

  const lastPt = points[points.length - 1]

  return (
    <div>
      <svg viewBox={`0 0 ${VW} ${VH}`} style={{ width: '100%', overflow: 'visible', display: 'block' }}>
        {/* Y-axis grid lines */}
        {[1, 2, 3, 4].map(v => (
          <line key={v} x1={PAD_X} x2={VW - PAD_X} y1={yOf(v)} y2={yOf(v)}
            stroke="rgba(var(--rc),0.07)" strokeWidth="1" />
        ))}
        {/* Week boundary ticks */}
        {weekTicks.map(d => (
          <line key={d} x1={xOf(d)} x2={xOf(d)} y1={PAD_Y} y2={VH - PAD_Y}
            stroke="rgba(var(--rc),0.1)" strokeWidth="1" strokeDasharray="2 3" />
        ))}
        {/* Connecting line */}
        <polyline points={polyPts}
          fill="none" stroke="rgba(var(--rc),0.25)" strokeWidth="1.5"
          strokeLinecap="round" strokeLinejoin="round" />
        {/* Dots */}
        {points.map((p, i) => (
          <circle key={i} cx={xOf(p.date)} cy={yOf(p.val)} r="3.5"
            fill={ENERGY_COLOR[ENERGY_LABEL[p.val]] ?? 'var(--soft)'}
            opacity="0.85" />
        ))}
        {/* Mood dots (bottom strip) */}
        {points.filter(p => p.moods.length > 0).map((p, i) => (
          <circle key={`m${i}`} cx={xOf(p.date)} cy={VH - 3} r="2.5"
            fill={moodDotColor(p.moods)} />
        ))}
        {/* Latest value label */}
        <text x={xOf(lastPt.date) + 6} y={yOf(lastPt.val) + 4}
          fontSize="9" fill="var(--soft)" fontFamily="DM Sans,sans-serif" opacity="0.6">
          {ENERGY_LABEL[lastPt.val]}
        </text>
      </svg>

      {/* Y-axis labels */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, paddingLeft: PAD_X, paddingRight: PAD_X }}>
        {weekTicks.slice(0, 6).map(d => {
          const dt = new Date(d + 'T12:00:00')
          return (
            <span key={d} style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.45, fontFamily: 'DM Sans, sans-serif' }}>
              {dt.toLocaleDateString('en', { month: 'short', day: 'numeric' })}
            </span>
          )
        })}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
        {(['low', 'okay', 'good', 'great'] as const).map(lvl => (
          <div key={lvl} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: ENERGY_COLOR[lvl] }} />
            <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>{lvl}</span>
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 4 }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'rgba(200,104,120,0.8)' }} />
          <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>warm mood</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'rgba(110,130,180,0.75)' }} />
          <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>cool mood</span>
        </div>
      </div>
    </div>
  )
}

// ── Energy insight card ───────────────────────────────────────────────────────

const INSIGHT_TTL_MS = 7 * 24 * 60 * 60 * 1000  // 7 days

function EnergyInsightCard({ rows, tenure, daysSinceJoined, userId }: {
  rows: EnergyRow[]
  tenure: string
  daysSinceJoined: number
  userId: string | null
}) {
  const [insight,  setInsight]  = useState<string | null>(null)
  const [loading,  setLoading]  = useState(false)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)

  // Cache key per user
  const cacheKey = userId ? `haven-energy-insight-${userId}` : null

  useEffect(() => {
    if (!rows.length) return

    // Try localStorage cache first
    if (cacheKey) {
      try {
        const raw = localStorage.getItem(cacheKey)
        if (raw) {
          const cached = JSON.parse(raw) as { text: string; ts: number }
          if (Date.now() - cached.ts < INSIGHT_TTL_MS) {
            setInsight(cached.text)
            setLoadedAt(cached.ts)
            return
          }
        }
      } catch { /* ignore */ }
    }

    // Also try user_settings (SSR-safe: rows loaded means SB is available)
    fetchInsight()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, userId])

  async function fetchInsight() {
    if (loading || !rows.length) return
    setLoading(true)
    try {
      // Try user_settings cache first (cross-device)
      const sb = tryCreateClient()
      if (sb && userId) {
        const { data: settings } = await sb.from('user_settings')
          .select('energy_insight')
          .eq('user_id', userId)
          .maybeSingle()
        const cached = settings?.energy_insight as { text: string; generated_at: string } | null
        if (cached?.text && cached.generated_at) {
          const age = Date.now() - new Date(cached.generated_at).getTime()
          if (age < INSIGHT_TTL_MS) {
            setInsight(cached.text)
            setLoadedAt(new Date(cached.generated_at).getTime())
            setLoading(false)
            return
          }
        }
      }

      // Generate fresh insight
      const res = await fetch('/api/energy-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schedules: rows, tenure, daysSinceJoined }),
      })
      const data = await res.json()
      if (data.insight) {
        const text: string = data.insight
        const now = Date.now()
        setInsight(text)
        setLoadedAt(now)

        // Persist in localStorage
        if (cacheKey) {
          localStorage.setItem(cacheKey, JSON.stringify({ text, ts: now }))
        }
        // Persist in user_settings
        if (sb && userId) {
          await sb.from('user_settings').upsert(
            { user_id: userId, energy_insight: { text, generated_at: new Date(now).toISOString() } },
            { onConflict: 'user_id' }
          )
        }
      }
    } catch { /* silent */ }
    setLoading(false)
  }

  if (!rows.length) return null

  return (
    <>
      <AILoadingScreen
        messages={['reading your patterns…', 'finding the signal…', 'almost there…']}
        visible={loading}
      />
    <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderLeft: '3px solid rgba(var(--mc),0.35)', borderRadius: 16, padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.7 }}>
          energy patterns
        </div>
        {!loading && (
          <button onClick={fetchInsight} style={{ fontSize: 9, fontWeight: 600, color: 'var(--soft)', background: 'none', border: '1px solid rgba(var(--rc),0.15)', borderRadius: 6, padding: '2px 8px', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.5px', textTransform: 'uppercase', opacity: 0.55 }}>
            refresh
          </button>
        )}
      </div>
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--mauve)', opacity: 0.5, animation: 'sparkle-pulse 1.2s ease-in-out infinite' }} />
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--soft)', opacity: 0.6 }}>noticing patterns…</span>
        </div>
      ) : insight ? (
        <>
          <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--plum)', lineHeight: 1.6, margin: 0 }}>
            {insight}
          </p>
          {loadedAt && (
            <div style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.4, marginTop: 10, fontFamily: 'DM Sans, sans-serif' }}>
              updated {new Date(loadedAt).toLocaleDateString('en', { month: 'short', day: 'numeric' })}
            </div>
          )}
        </>
      ) : null}
    </div>
    </>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TrendsPage() {
  const { tenure, daysSinceJoined } = useDailyContext()
  const [checkIns,     setCheckIns]     = useState<CheckIn[]>([])
  const [wheelEntries, setWheelEntries] = useState<WheelEntry[]>([])
  const [energyRows,   setEnergyRows]   = useState<EnergyRow[]>([])
  const [userId,       setUserId]       = useState<string | null>(null)

  useEffect(() => {
    async function loadFromDb() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return
      setUserId(user.id)

      const eightWeeksAgo = (() => {
        const d = new Date(); d.setDate(d.getDate() - 56)
        return d.toISOString().split('T')[0]
      })()

      const [{ data: ciData }, { data: weData }, { data: schedData }] = await Promise.all([
        sb.from('check_ins')
          .select('date, mood, energy, sleep, note, gratitudes')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .limit(120),
        sb.from('wheel_entries')
          .select('date, scores, notes')
          .eq('user_id', user.id)
          .order('date', { ascending: false })
          .limit(120),
        sb.from('schedules')
          .select('date, energy, energy_evening, mood_morning')
          .eq('user_id', user.id)
          .gte('date', eightWeeksAgo)
          .order('date', { ascending: true }),
      ])

      if (ciData?.length) {
        setCheckIns(ciData.map((r: Record<string, unknown>) => ({
          id:         '',
          date:       r.date as string,
          mood:       r.mood as CheckIn['mood'],
          energy:     r.energy as number,
          sleep:      r.sleep as CheckIn['sleep'],
          note:       (r.note as string) ?? '',
          gratitudes: (r.gratitudes as string[]) ?? [],
        })))
      }
      if (weData?.length) {
        setWheelEntries(weData.map((r: Record<string, unknown>) => ({
          id:     '',
          date:   r.date as string,
          scores: r.scores as Record<WheelArea, number>,
          notes:  (r.notes as Record<WheelArea, string>) ?? {},
        })))
      }
      if (schedData?.length) {
        setEnergyRows(schedData.map((r: Record<string, unknown>) => ({
          date:          r.date as string,
          energy:        (r.energy as string) ?? null,
          energy_evening:(r.energy_evening as string) ?? null,
          mood_morning:  (r.mood_morning as string[]) ?? null,
        })))
      }
    }
    loadFromDb()
  }, [])

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="page-main">

        {/* Header */}
        <div style={{ marginBottom: 22 }}>
          <Link href="/self" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--soft)', fontWeight: 600, textDecoration: 'none', letterSpacing: '0.5px', marginBottom: 14, fontFamily: 'DM Sans, sans-serif' }}>
            <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            back
          </Link>
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>self</div>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
            your <em style={{ color: 'var(--rose)' }}>trends</em>
          </div>
        </div>

        {/* ── Mood stats ── */}
        <MoodStats checkIns={checkIns} />

        {/* ── Mood history ── */}
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>mood — last 28 days</div>
        {checkIns.length === 0 ? (
          <div style={{ background: 'var(--glass)', border: 'none', borderRadius: 20, padding: '20px 18px', marginBottom: 20, textAlign: 'center' }}>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0 }}>
              start checking in daily to see your mood history
            </p>
          </div>
        ) : (
          <div style={{ background: 'var(--glass)', border: 'none', borderRadius: 20, padding: '16px 18px', marginBottom: 20 }}>
            <MoodGrid checkIns={checkIns} />
          </div>
        )}

        {/* ── Energy ── */}
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>morning energy — last 8 weeks</div>
        <div style={{ background: 'var(--glass)', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
          <EnergyChart rows={energyRows} />
        </div>
        <div style={{ marginBottom: 24 }}>
          <EnergyInsightCard
            rows={energyRows}
            tenure={tenure}
            daysSinceJoined={daysSinceJoined}
            userId={userId}
          />
        </div>

        {/* ── Wheel insights ── */}
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>wheel of life</div>
        <WheelInsights entries={wheelEntries} />

      </main>
      <BottomNav />
    </div>
  )
}
