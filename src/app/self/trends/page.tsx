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
                  background: ms ? ms.bg : 'rgba(196,120,128,0.06)',
                  border: `1.5px solid ${isToday ? (ms?.color ?? 'rgba(196,120,128,0.3)') : 'transparent'}`,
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
          <div style={{ width: 8, height: 8, borderRadius: 2, background: 'rgba(196,120,128,0.1)' }} />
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

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TrendsPage() {
  const [checkIns,     setCheckIns]     = useState<CheckIn[]>([])
  const [wheelEntries, setWheelEntries] = useState<WheelEntry[]>([])

  useEffect(() => {
    // Instant local render
    setCheckIns(readKey('checkIns', []))
    setWheelEntries(readKey('wheelEntries', []))

    // Then load from Supabase
    async function loadFromDb() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return

      const [{ data: ciData }, { data: weData }] = await Promise.all([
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

        {/* ── Wheel insights ── */}
        <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>wheel of life</div>
        <WheelInsights entries={wheelEntries} />

      </main>
      <BottomNav />
    </div>
  )
}
