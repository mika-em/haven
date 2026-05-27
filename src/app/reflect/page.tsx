'use client'
// Source of truth: Supabase. Local state is a mirror only.
// Always read from Supabase on mount. Always write to Supabase immediately on change.

import { useEffect, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/Skeleton'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import CollapsibleSection from '@/components/ui/CollapsibleSection'
import WheelChart from '@/components/ui/WheelChart'
import { FullScreenFlow, type FlowStep } from '@/components/ui/FullScreenFlow'
import AILoadingScreen from '@/components/ui/AILoadingScreen'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr, getMondayOfWeek } from '@/lib/schedule'
import { useDailyContext } from '@/lib/dailyContext'
import {
  WHEEL_AREAS, WHEEL_PROMPTS, DEFAULT_WHEEL_SCORES,
  type WheelEntry, type WheelArea,
} from '@/lib/self'

// ── Helpers ───────────────────────────────────────────────────────────────────

const TODAY = localDateStr()

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

function formatDateLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()
}

function getYearMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function getMonthName(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' })
}

const cardStyle: React.CSSProperties = {
  background: 'var(--glass)',
  backdropFilter: 'blur(12px)',
  borderRadius: 20,
  padding: '16px 20px',
  marginBottom: 10,
}

const labelStyle: React.CSSProperties = {
  fontSize: 9,
  fontWeight: 700,
  letterSpacing: '1.4px',
  textTransform: 'uppercase',
  color: 'var(--soft)',
  marginBottom: 10,
  fontFamily: 'DM Sans, sans-serif',
}

const serifItalicStyle: React.CSSProperties = {
  fontFamily: 'Cormorant Garamond, serif',
  fontStyle: 'italic',
  color: 'var(--mauve)',
  margin: 0,
  lineHeight: 1.5,
}

const primaryBtnStyle: React.CSSProperties = {
  padding: '8px 16px',
  borderRadius: 20,
  border: 'none',
  background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
  color: 'white',
  fontFamily: 'DM Sans, sans-serif',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
}

const textareaStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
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
}

// ── Section 1: Daily ─────────────────────────────────────────────────────────

function MorningCard({ intention, affirmation, moodMorning }: { intention: string; affirmation: string; moodMorning: string[] }) {
  return (
    <div style={cardStyle}>
      <div style={labelStyle}>morning intention</div>
      {intention ? (
        <>
          <p style={{ ...serifItalicStyle, fontSize: 18, marginBottom: affirmation || moodMorning.length ? 8 : 0 }}>{intention}</p>
          {affirmation && (
            <p style={{ ...serifItalicStyle, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: moodMorning.length ? 6 : 0 }}>
              &ldquo;{affirmation}&rdquo;
            </p>
          )}
          {moodMorning.length > 0 && (
            <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--soft)', opacity: 0.6, margin: 0 }}>
              feeling {moodMorning.join(', ')} this morning
            </p>
          )}
        </>
      ) : (
        <p style={{ ...serifItalicStyle, fontSize: 14, color: 'var(--soft)', opacity: 0.65 }}>
          set your intention in today to see it here
        </p>
      )}
    </div>
  )
}

interface RescopeCard { time: string; label: string; dur: number; note: string; iconIdx: number }

function RescopeModal({ intention, userId, onClose }: { intention: string; userId: string | null; onClose: () => void }) {
  const [input,    setInput]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [message,  setMessage]  = useState('')
  const [cards,    setCards]    = useState<RescopeCard[]>([])
  const [applying, setApplying] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { textareaRef.current?.focus() }, [])

  function nowTime() {
    const n = new Date()
    return `${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}`
  }

  async function submit() {
    const text = input.trim()
    if (!text || loading) return
    setLoading(true)
    try {
      // Fetch today's undone main-section tasks from Supabase
      let undoneTasks: string[] = []
      if (userId) {
        const sb = tryCreateClient()
        if (sb) {
          const { data } = await sb.from('schedules')
            .select('sections')
            .eq('user_id', userId)
            .eq('date', TODAY)
            .maybeSingle()
          if (data?.sections) {
            const main = (data.sections as { id: string; cards: { label: string; done: boolean }[] }[])
              .find(s => s.id === 'main')
            undoneTasks = (main?.cards ?? []).filter(c => !c.done).map(c => c.label)
          }
        }
      }

      const res = await fetch('/api/rescope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: text,
          undoneTasks,
          startAfter: nowTime(),
          intention,
        }),
      })
      const data = await res.json()
      setMessage(data.message ?? '')
      setCards(data.cards ?? [])
    } catch {}
    setLoading(false)
  }

  async function applySchedule() {
    if (!userId || !cards.length) return
    setApplying(true)
    try {
      const sb = tryCreateClient()
      if (!sb) return
      const { data } = await sb.from('schedules')
        .select('sections')
        .eq('user_id', userId)
        .eq('date', TODAY)
        .maybeSingle()

      const existing: { id: string; title: string; cards: { done?: boolean; routine?: boolean; [k: string]: unknown }[] }[] = data?.sections ?? []
      const mainSection = existing.find(s => s.id === 'main')
      const doneTasks = (mainSection?.cards ?? []).filter(c => c.done)

      const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
      const newMain = [...doneTasks, ...cards.map(c => ({
        id: uid(), time: c.time, label: c.label, dur: c.dur,
        note: c.note ?? '', tip: '', iconIdx: c.iconIdx ?? 9,
        done: false, highlight: false,
      }))].sort((a, b) => {
        const toMins = (t: string) => { const m = t.match(/^(\d{1,2}):(\d{2})$/); return m ? parseInt(m[1]) * 60 + parseInt(m[2]) : 0 }
        return toMins(String(a.time)) - toMins(String(b.time))
      })

      const newSections = existing.length
        ? existing.map(s => s.id === 'main' ? { ...s, cards: newMain } : s)
        : [{ id: 'morning', title: 'morning routine', cards: [] }, { id: 'main', title: '', cards: newMain }, { id: 'evening', title: 'evening routine', cards: [] }]

      await sb.from('schedules').upsert(
        { user_id: userId, date: TODAY, sections: newSections },
        { onConflict: 'user_id,date' }
      )
      window.dispatchEvent(new CustomEvent('haven-schedule-rebuilt'))
    } catch {}
    setApplying(false)
    onClose()
  }

  const inputSt: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box',
    background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
    borderRadius: 14, padding: '12px 14px',
    fontFamily: 'DM Sans, sans-serif', fontSize: 14,
    color: 'var(--mauve)', lineHeight: 1.6, resize: 'none', outline: 'none',
  }

  return (
    <>
      <AILoadingScreen
        messages={["figuring out what's still possible…", 'adjusting the plan…', 'with you in a second…']}
        visible={loading}
      />
    <div style={{
      position: 'fixed', inset: 0, zIndex: 300,
      background: 'var(--cream)',
      display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top, 20px)',
      animation: 'fsf-fade 0.3s ease both',
    }}>
      <style>{`@keyframes fsf-fade { from{opacity:0} to{opacity:1} }`}</style>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px 0' }}>
        <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px', color: 'var(--soft)', fontSize: 20, opacity: 0.5, lineHeight: 1 }}>✕</button>
        {message && <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)', fontWeight: 600, padding: '8px' }}>cancel</button>}
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '20px 24px', overflowY: 'auto', maxWidth: 430, width: '100%', margin: '0 auto' }}>
        {intention && (
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>today&apos;s intention</div>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>{intention}</p>
          </div>
        )}

        {!message ? (
          <>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.55 }}>
              what shifted? let&apos;s rebuild the rest of your day.
            </p>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="what happened, what you still want to get done, how you're feeling..."
              rows={5}
              style={{ ...inputSt, marginBottom: 16 }}
            />
            <button
              onClick={submit}
              disabled={!input.trim() || loading}
              style={{
                alignSelf: 'flex-end', padding: '11px 22px', borderRadius: 16, border: 'none',
                background: input.trim() && !loading ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.2)',
                color: input.trim() && !loading ? 'white' : 'var(--soft)',
                fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600,
                cursor: input.trim() && !loading ? 'pointer' : 'not-allowed',
              }}
            >{loading ? 'rebuilding…' : 'rescope my day →'}</button>
          </>
        ) : (
          <>
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '16px 18px', marginBottom: 20 }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: 0, lineHeight: 1.7 }}>{message}</p>
            </div>

            {cards.length > 0 && (
              <>
                <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>new plan</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 22 }}>
                  {cards.map((c, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 12, background: 'rgba(var(--rc),0.05)' }}>
                      <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--soft)', minWidth: 36 }}>{c.time}</span>
                      <span style={{ fontSize: 14, color: 'var(--plum)', flex: 1 }}>{c.label}</span>
                      {c.dur > 0 && <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.6 }}>{c.dur}m</span>}
                    </div>
                  ))}
                </div>
                <button
                  onClick={applySchedule}
                  disabled={applying}
                  style={{
                    width: '100%', padding: '13px', borderRadius: 16, border: 'none',
                    background: applying ? 'rgba(var(--rc),0.2)' : 'linear-gradient(135deg, var(--rose), var(--mauve))',
                    color: applying ? 'var(--soft)' : 'white',
                    fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: applying ? 'not-allowed' : 'pointer',
                  }}
                >{applying ? 'applying…' : 'apply to my schedule ✓'}</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
    </>
  )
}

function MiddayCard({ intention, userId }: { intention: string; userId: string | null }) {
  const [status,       setStatus]       = useState<string | null>(null)
  const [editing,      setEditing]      = useState(false)
  const [rescopeOpen,  setRescopeOpen]  = useState(false)

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('schedules')
      .select('midday_checkin')
      .eq('user_id', userId)
      .eq('date', TODAY)
      .maybeSingle()
      .then(({ data }) => {
        const mc = data?.midday_checkin as { status?: string } | null
        if (mc?.status) setStatus(mc.status)
      })
  }, [userId])

  async function saveStatus(s: string) {
    setStatus(s)
    setEditing(false)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    await sb.from('schedules').upsert(
      { user_id: userId, date: TODAY, midday_checkin: { status: s, timestamp: new Date().toISOString() } },
      { onConflict: 'user_id,date' }
    )
  }

  const prompt = intention
    ? `you set out to ${intention}. how's it going?`
    : "how's your day going so far?"

  const chips = ['on track', 'drifted a bit', 'need to rescope →'] as const

  return (
    <>
      {rescopeOpen && (
        <RescopeModal intention={intention} userId={userId} onClose={() => setRescopeOpen(false)} />
      )}
      {status && !editing ? (
        <div style={cardStyle}>
          <div style={labelStyle}>midday check-in</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ ...serifItalicStyle, fontSize: 15, color: 'var(--soft)' }}>{status}</span>
            <button
              onClick={() => setEditing(true)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: 0.7, padding: 0 }}
            >edit</button>
          </div>
        </div>
      ) : (
        <div style={cardStyle}>
          <div style={labelStyle}>midday check-in</div>
          <p style={{ ...serifItalicStyle, fontSize: 15, marginBottom: 14 }}>{prompt}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {chips.map(chip => (
              <button
                key={chip}
                onClick={() => {
                  if (chip === 'need to rescope →') setRescopeOpen(true)
                  else saveStatus(chip)
                }}
                style={{
                  padding: '8px 14px', borderRadius: 20,
                  border: '1.5px solid rgba(var(--rc),0.25)',
                  background: 'transparent', cursor: 'pointer',
                  fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 500,
                  color: 'var(--mauve)', transition: 'all 0.15s',
                }}
              >{chip}</button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

function EveningCard({ userId }: { userId: string | null }) {
  const [completedAt,  setCompletedAt]  = useState<string | null>(null)
  const [flowing,      setFlowing]      = useState(false)
  const [highlight,    setHighlight]    = useState('')
  const [release,      setRelease]      = useState('')
  const [gratitudes,   setGratitudes]   = useState(['', '', ''])
  const [tomorrow,     setTomorrow]     = useState('')

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('evening_reflections')
      .select('created_at')
      .eq('user_id', userId)
      .eq('date', TODAY)
      .maybeSingle()
      .then(({ data }) => { if (data?.created_at) setCompletedAt(data.created_at as string) })
  }, [userId])

  async function saveReflection() {
    const now = new Date().toISOString()
    setCompletedAt(now)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    const gratitudesText = gratitudes.filter(g => g.trim()).join('\n')
    try {
      await sb.from('evening_reflections').upsert(
        { user_id: userId, date: TODAY, highlight, release, tomorrow, gratitudes: gratitudesText, created_at: now },
        { onConflict: 'user_id,date' }
      )
    } catch {
      await sb.from('evening_reflections').upsert(
        { user_id: userId, date: TODAY, highlight, release, tomorrow, created_at: now },
        { onConflict: 'user_id,date' }
      )
    }
  }

  function beginFlow() {
    setHighlight(''); setRelease(''); setGratitudes(['', '', '']); setTomorrow('')
    setFlowing(true)
  }

  const hasData = !!(highlight || release || gratitudes.some(g => g) || tomorrow)

  const steps: FlowStep[] = [
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what went well today?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>even something small counts</p>
          <textarea
            autoFocus value={highlight}
            onChange={e => setHighlight(e.target.value)}
            placeholder="a moment, a win, a feeling…"
            rows={4} style={textareaStyle}
          />
        </>
      ),
      skippable: true,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what are you letting go of?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>a worry, a mistake, something unfinished</p>
          <textarea
            autoFocus value={release}
            onChange={e => setRelease(e.target.value)}
            placeholder="no judgment here…"
            rows={4} style={textareaStyle}
          />
        </>
      ),
      skippable: true,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            three things you&apos;re grateful for
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>no matter how small</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {gratitudes.map((g, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'rgba(var(--rc),0.4)', width: 16, flexShrink: 0, textAlign: 'center' }}>{i + 1}</span>
                <input
                  autoFocus={i === 0}
                  value={g}
                  onChange={e => setGratitudes(gs => gs.map((v, j) => j === i ? e.target.value : v))}
                  placeholder={['something that made you smile…', 'someone who showed up for you…', 'a moment of ease…'][i]}
                  inputMode="text" enterKeyHint={i < 2 ? 'next' : 'done'}
                  autoComplete="off" autoCorrect="off" spellCheck={false}
                  style={{
                    flex: 1, background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
                    borderRadius: 12, padding: '10px 13px', fontSize: 14,
                    color: 'var(--mauve)', outline: 'none', fontFamily: 'DM Sans, sans-serif',
                  }}
                />
              </div>
            ))}
          </div>
        </>
      ),
      skippable: true,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what do you want to carry into tomorrow?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>one intention to hold</p>
          <textarea
            autoFocus value={tomorrow}
            onChange={e => setTomorrow(e.target.value)}
            placeholder="one intention…"
            rows={4} style={textareaStyle}
          />
        </>
      ),
      skippable: true,
      nextLabel: 'close out the day',
    },
  ]

  return (
    <>
      {flowing && (
        <FullScreenFlow
          steps={steps}
          onClose={() => setFlowing(false)}
          onComplete={saveReflection}
          completionLine="evening reflected ✦"
          hasPartialData={hasData}
        />
      )}
      <div style={cardStyle}>
        <div style={labelStyle}>evening reflection</div>
        {completedAt ? (
          <div>
            <span style={{ ...serifItalicStyle, fontSize: 15 }}>reflected ✓</span>
            <div style={{ fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', marginTop: 4 }}>
              {new Date(completedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ ...serifItalicStyle, fontSize: 15 }}>ready to close out the day?</p>
            <button onClick={beginFlow} style={primaryBtnStyle}>begin →</button>
          </div>
        )}
      </div>
    </>
  )
}

// ── Section 2: Weekly Review ──────────────────────────────────────────────────

interface WeeklyReview {
  week_start: string
  went_well: string
  tough: string
  forward_intention: string
  completed_at: string
}

interface HabitStat { name: string; rate: number; done: number; total: number }

function WeeklyCard({ userId }: { userId: string | null }) {
  const { tenure, daysSinceJoined } = useDailyContext()
  const weekStart = getMondayOfWeek()
  const isSunday  = new Date().getDay() === 0

  const [review,       setReview]       = useState<WeeklyReview | null>(null)
  const [flowing,      setFlowing]      = useState(false)
  const [wentWell,     setWentWell]     = useState('')
  const [tough,        setTough]        = useState('')
  const [forward,      setForward]      = useState('')
  const [habitStats,   setHabitStats]   = useState<HabitStat[]>([])
  const [aiReflection, setAiReflection] = useState('')
  const [aiLoading,    setAiLoading]    = useState(false)
  const aiFetchedRef = useRef(false)

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('weekly_reviews')
      .select('*')
      .eq('user_id', userId)
      .eq('week_start', weekStart)
      .maybeSingle()
      .then(({ data }) => { if (data) setReview(data as WeeklyReview) })
  }, [userId, weekStart])

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    const weekEnd = (() => {
      const d = new Date(weekStart + 'T00:00:00')
      d.setDate(d.getDate() + 6)
      return d.toISOString().split('T')[0]
    })()
    Promise.all([
      sb.from('habits').select('id, name, target, days_of_week').eq('user_id', userId),
      sb.from('habit_completions').select('habit_id, date, count').eq('user_id', userId).gte('date', weekStart).lte('date', weekEnd),
    ]).then(([{ data: habits }, { data: comps }]) => {
      if (!habits || !comps) return
      const stats: HabitStat[] = habits.map((h: { id: string; name: string; target: number; days_of_week?: number[] | null }) => {
        const done = comps.filter((c: { habit_id: string; count: number }) => c.habit_id === h.id && c.count >= h.target).length
        const total = 7
        return { name: h.name, rate: total > 0 ? done / total : 0, done, total }
      })
      setHabitStats(stats.sort((a, b) => b.rate - a.rate).slice(0, 6))
    })
  }, [userId, weekStart])

  async function fetchAIReflection() {
    if (aiFetchedRef.current || aiLoading) return
    aiFetchedRef.current = true
    setAiLoading(true)
    try {
      const res = await fetch('/api/weekly-reflection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ went_well: wentWell, tough, habits: habitStats, tenure, daysSinceJoined }),
      })
      const data = await res.json()
      setAiReflection(data.reflection ?? '')
    } catch {}
    setAiLoading(false)
  }

  async function saveReview() {
    const r: WeeklyReview = {
      week_start: weekStart, went_well: wentWell, tough,
      forward_intention: forward, completed_at: new Date().toISOString(),
    }
    setReview(r)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    await sb.from('weekly_reviews').upsert({ user_id: userId, ...r }, { onConflict: 'user_id,week_start' })
  }

  function beginFlow() {
    setWentWell(''); setTough(''); setForward('')
    setAiReflection(''); setAiLoading(false); aiFetchedRef.current = false
    setFlowing(true)
  }

  const hasData = !!(wentWell || tough || forward)

  const steps: FlowStep[] = [
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what went well this week?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>even small things count</p>
          <textarea autoFocus value={wentWell} onChange={e => setWentWell(e.target.value)} placeholder="wins, progress, moments of connection…" rows={4} style={textareaStyle} />
        </>
      ),
      skippable: true,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what was challenging?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>no judgment here</p>
          <textarea autoFocus value={tough} onChange={e => setTough(e.target.value)} placeholder="what felt hard or didn't go as planned…" rows={4} style={textareaStyle} />
        </>
      ),
      skippable: true,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 20 }}>
            your habits this week
          </h2>
          {habitStats.length === 0 ? (
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', textAlign: 'center', lineHeight: 1.6 }}>
              no habits tracked yet — add some in Grow to see your patterns here
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {habitStats.map((h, i) => (
                <div key={h.name} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: i < habitStats.length - 1 ? '1px solid var(--line)' : 'none',
                }}>
                  <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--mauve)' }}>{h.name}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 60, height: 4, borderRadius: 2, background: 'rgba(var(--rc),0.12)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.round(h.rate * 100)}%`, height: '100%', borderRadius: 2, background: h.rate >= 0.8 ? '#7A9F7E' : h.rate >= 0.5 ? '#C4943C' : 'rgba(var(--rc),0.55)' }} />
                    </div>
                    <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--soft)', minWidth: 30, textAlign: 'right' }}>{Math.round(h.rate * 100)}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ),
      skippable: false,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 28, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 20 }}>
            a reflection for you
          </h2>
          {aiLoading ? (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', animation: 'fsf-fade 1s ease infinite alternate' }}>
                reflecting on your week…
              </div>
            </div>
          ) : aiReflection ? (
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '18px 20px' }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: 0, lineHeight: 1.75 }}>
                {aiReflection}
              </p>
            </div>
          ) : (
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', textAlign: 'center', lineHeight: 1.6 }}>
              unable to load reflection — continue to set your intention
            </p>
          )}
        </>
      ),
      skippable: false,
    },
    {
      content: (
        <>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 26, color: 'var(--mauve)', fontWeight: 400, textAlign: 'center', marginBottom: 8 }}>
            what&apos;s your intention for next week?
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', textAlign: 'center', marginBottom: 20, lineHeight: 1.5 }}>one clear thing to carry forward</p>
          <textarea autoFocus value={forward} onChange={e => setForward(e.target.value)} placeholder="one clear intention…" rows={4} style={textareaStyle} />
        </>
      ),
      canAdvance: forward.trim().length > 0,
      nextLabel: 'carry this forward →',
    },
  ]

  return (
    <>
      <AILoadingScreen
        messages={['reflecting on your week…', 'finding the thread…', 'looking for your wins…']}
        visible={aiLoading}
      />
      {flowing && (
        <FullScreenFlow
          steps={steps}
          onClose={() => setFlowing(false)}
          onComplete={saveReview}
          completionLine="week reviewed ✦"
          hasPartialData={hasData}
          onStepChange={s => { if (s === 3) fetchAIReflection() }}
        />
      )}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: review?.forward_intention ? 10 : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={labelStyle}>weekly review</div>
            {isSunday && !review && (
              <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.5px', background: 'rgba(var(--rc),0.15)', color: 'var(--rose)', padding: '2px 7px', borderRadius: 6, fontFamily: 'DM Sans, sans-serif' }}>
                this week · ready
              </span>
            )}
          </div>
          {review ? (
            <span style={{ ...serifItalicStyle, fontSize: 14, color: 'rgba(var(--rc),0.9)' }}>reviewed ✓</span>
          ) : (
            <button onClick={beginFlow} style={primaryBtnStyle}>begin →</button>
          )}
        </div>
        {review?.forward_intention && (
          <p style={{ ...serifItalicStyle, fontSize: 14, color: 'var(--soft)' }}>{review.forward_intention}</p>
        )}
      </div>
    </>
  )
}

// ── Section 3: Monthly Word ───────────────────────────────────────────────────

function MonthlyWordSection({ userId }: { userId: string | null }) {
  const currentYM = getYearMonth()
  const monthName = getMonthName(currentYM)

  const [words,       setWords]       = useState<Record<string, string>>({})
  const [editing,     setEditing]     = useState(false)
  const [draft,       setDraft]       = useState('')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [backfilling, setBackfilling] = useState(false)
  const [bfYM,        setBfYM]        = useState('')
  const [bfWord,      setBfWord]      = useState('')

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('user_settings')
      .select('monthly_words')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.monthly_words) setWords(data.monthly_words as Record<string, string>)
      })
  }, [userId])

  const currentWord = words[currentYM] ?? ''

  const pastMonths = Object.entries(words)
    .filter(([ym]) => ym !== currentYM)
    .sort((a, b) => b[0].localeCompare(a[0]))

  async function saveWord(word: string, ym = currentYM) {
    const updated = { ...words, [ym]: word }
    setWords(updated)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    await sb.from('user_settings').upsert(
      { user_id: userId, monthly_words: updated },
      { onConflict: 'user_id' }
    )
  }

  function submitDraft() {
    const w = draft.trim().split(/\s+/)[0]
    if (!w) return
    saveWord(w)
    setEditing(false)
    setDraft('')
  }

  function submitBackfill() {
    const w = bfWord.trim().split(/\s+/)[0]
    if (!bfYM || !w) return
    saveWord(w, bfYM)
    setBackfilling(false)
    setBfYM('')
    setBfWord('')
  }

  return (
    <div>
      <div style={{ ...cardStyle, padding: '20px 20px' }}>
        <div style={labelStyle}>this month&apos;s word</div>

        {currentWord && !editing ? (
          <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 44, fontWeight: 400, color: 'var(--mauve)', lineHeight: 1.1, marginBottom: 12 }}>
              {currentWord}
            </div>
            <button
              onClick={() => { setDraft(currentWord); setEditing(true) }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: 0.7 }}
            >
              edit
            </button>
          </div>
        ) : (
          <>
            <p style={{ ...serifItalicStyle, fontSize: 15, color: 'var(--soft)', marginBottom: 12 }}>
              what&apos;s your word for {monthName}?
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                autoFocus={editing}
                value={draft}
                onChange={e => setDraft(e.target.value.split(/\s+/)[0] ?? '')}
                onKeyDown={e => { if (e.key === 'Enter') submitDraft() }}
                placeholder="one word…"
                inputMode="text" enterKeyHint="done"
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                style={{
                  flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.2)',
                  borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)',
                  outline: 'none', fontFamily: 'DM Sans, sans-serif',
                }}
              />
              <button
                onClick={submitDraft}
                disabled={!draft.trim()}
                style={{ ...primaryBtnStyle, borderRadius: 12, opacity: draft.trim() ? 1 : 0.5, cursor: draft.trim() ? 'pointer' : 'not-allowed' }}
              >
                set
              </button>
            </div>
          </>
        )}
      </div>

      <div style={{ ...cardStyle, padding: '12px 20px' }}>
        <button
          onClick={() => setArchiveOpen(o => !o)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
        >
          <span style={{ fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
            past words {archiveOpen ? '↑' : '↓'}
          </span>
        </button>

        {archiveOpen && (
          <div style={{ marginTop: 12 }}>
            {pastMonths.length === 0 && !backfilling && (
              <p style={{ ...serifItalicStyle, fontSize: 13, color: 'var(--soft)', opacity: 0.6, marginBottom: 10 }}>
                no past months yet
              </p>
            )}
            {pastMonths.map(([ym, word], i) => (
              <div key={ym} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < pastMonths.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <span style={{ fontSize: 12, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
                  {getMonthName(ym).toLowerCase()}
                </span>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)' }}>
                  {word}
                </span>
              </div>
            ))}

            {backfilling ? (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    type="month"
                    value={bfYM}
                    max={currentYM}
                    onChange={e => setBfYM(e.target.value)}
                    style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 10, padding: '8px 10px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                  />
                  <input
                    value={bfWord}
                    onChange={e => setBfWord(e.target.value.split(/\s+/)[0] ?? '')}
                    onKeyDown={e => { if (e.key === 'Enter') submitBackfill() }}
                    placeholder="word…"
                    inputMode="text" enterKeyHint="done"
                    autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                    style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 10, padding: '8px 10px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => { setBackfilling(false); setBfYM(''); setBfWord('') }} style={{ flex: 1, padding: 8, borderRadius: 10, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer' }}>cancel</button>
                  <button
                    onClick={submitBackfill}
                    disabled={!bfYM || !bfWord.trim()}
                    style={{ flex: 1, padding: 8, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: (!bfYM || !bfWord.trim()) ? 0.45 : 1 }}
                  >
                    save
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setBackfilling(true)}
                style={{ display: 'block', marginTop: 12, background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', padding: '4px 0', opacity: 0.7 }}
              >
                + add a past month
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Section 4: Journal ────────────────────────────────────────────────────────

interface JournalEntry {
  id: string
  content: string
  created_at: string
  updated_at: string
}

function JournalModal({
  entry, userId, onClose,
}: {
  entry: JournalEntry | null
  userId: string | null
  onClose: (saved: JournalEntry | null) => void
}) {
  const [content,  setContent]  = useState(entry?.content ?? '')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedIdRef  = useRef<string | null>(entry?.id ?? null)

  async function autoSave(val: string) {
    if (!val.trim()) return
    const sb = tryCreateClient()
    if (!sb) return
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    if (savedIdRef.current) {
      await sb.from('journal_entries')
        .update({ content: val, updated_at: new Date().toISOString() })
        .eq('id', savedIdRef.current)
    } else {
      const { data } = await sb.from('journal_entries')
        .insert({ user_id: user.id, content: val })
        .select()
        .single()
      if (data) savedIdRef.current = data.id
    }
  }

  function handleChange(val: string) {
    setContent(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => autoSave(val), 2000)
  }

  function handleClose() {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!content.trim() && !entry) { onClose(null); return }
    autoSave(content)
    onClose({
      id: savedIdRef.current ?? uid(),
      content,
      created_at: entry?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
  }

  const dateLabel = entry
    ? formatDateLabel(entry.created_at.split('T')[0])
    : formatDateLabel(TODAY)

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'var(--surface)',
      zIndex: 300,
      display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top, 20px)',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 22px',
        borderBottom: '1px solid var(--line)',
      }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '1.2px', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
          {dateLabel}
        </span>
        <button
          onClick={handleClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontWeight: 600 }}
        >
          done
        </button>
      </div>
      <textarea
        autoFocus
        value={content}
        onChange={e => handleChange(e.target.value)}
        placeholder="…"
        style={{
          flex: 1, background: 'none', border: 'none', outline: 'none', resize: 'none',
          padding: '24px 22px',
          fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
          fontSize: 18, color: 'var(--mauve)', lineHeight: 1.7,
        }}
      />
    </div>
  )
}

function JournalSection({ userId }: { userId: string | null }) {
  const [entries,   setEntries]   = useState<JournalEntry[]>([])
  const [openEntry, setOpenEntry] = useState<JournalEntry | 'new' | null>(null)
  const [loaded,    setLoaded]    = useState(false)

  useEffect(() => {
    if (!userId) { setLoaded(true); return }
    const sb = tryCreateClient()
    if (!sb) { setLoaded(true); return }
    sb.from('journal_entries')
      .select('id, content, created_at, updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (data) setEntries(data as JournalEntry[])
        setLoaded(true)
      })
  }, [userId])

  function handleModalClose(saved: JournalEntry | null) {
    setOpenEntry(null)
    if (!saved || !saved.content.trim()) return
    setEntries(prev => {
      const idx = prev.findIndex(e => e.id === saved.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = saved
        return next
      }
      return [saved, ...prev]
    })
  }

  return (
    <div>
      {openEntry !== null && (
        <JournalModal
          entry={openEntry === 'new' ? null : openEntry}
          userId={userId}
          onClose={handleModalClose}
        />
      )}

      {/* Section header — warmer, larger */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '22px 0 10px' }}>
        <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: 'var(--mauve)', fontWeight: 300 }}>
          what&apos;s on your mind
        </span>
        <button
          onClick={() => setOpenEntry('new')}
          style={{
            padding: '6px 14px', borderRadius: 14,
            border: '1.5px solid rgba(var(--rc),0.25)',
            background: 'transparent', cursor: 'pointer',
            fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, color: 'var(--soft)',
          }}
        >
          + new entry
        </button>
      </div>

      {!loaded ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[100, 80].map((w, i) => (
            <div key={i} style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 16, padding: '14px 18px' }}>
              <Skeleton width="30%" height={9} borderRadius={5} style={{ marginBottom: 10 }} />
              <Skeleton width={`${w}%`} height={13} borderRadius={6} style={{ marginBottom: 5 }} />
              <Skeleton width="60%" height={13} borderRadius={6} />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div style={{ ...cardStyle, padding: '32px 24px', textAlign: 'center' }}>
          <p style={{ ...serifItalicStyle, fontSize: 16, color: 'var(--soft)', marginBottom: 18, lineHeight: 1.6 }}>
            this is your space. no rules, no structure. just you ✦
          </p>
          <button onClick={() => setOpenEntry('new')} style={primaryBtnStyle}>
            + new entry
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {entries.map(entry => {
            const preview = entry.content.replace(/\n+/g, ' ').trim()
            const truncated = preview.length > 130 ? preview.slice(0, 130) + '…' : preview
            return (
              <button
                key={entry.id}
                onClick={() => setOpenEntry(entry)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  background: 'var(--glass)', backdropFilter: 'blur(12px)',
                  borderRadius: 16, padding: '14px 18px',
                  border: 'none', cursor: 'pointer', marginBottom: 2,
                }}
              >
                <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 7, fontFamily: 'DM Sans, sans-serif' }}>
                  {formatDateLabel(entry.created_at.split('T')[0])}
                </div>
                <p style={{ ...serifItalicStyle, fontSize: 15, color: 'var(--mauve)', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                  {truncated || '—'}
                </p>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Section 5: Wheel of Life ──────────────────────────────────────────────────

const WHEEL_DESCRIPTORS: Record<WheelArea, string> = {
  physical_health: 'how you\'re feeling in your body',
  mental_health:   'the clarity and calm in your mind',
  friends_family:  'the people closest to you',
  romance:         'your closest intimate connection',
  career:          'your work and direction',
  finances:        'your sense of stability with money',
  personal_growth: 'how you\'re learning and stretching',
  purpose:         'what gives your life meaning',
}

function wheelScoreColor(score: number): string {
  if (score <= 4) return 'rgba(var(--rc),0.65)'
  if (score <= 7) return '#C4943C'
  return '#7A9F7E'
}

function WheelSection({ userId }: { userId: string | null }) {
  const [entries,  setEntries]  = useState<WheelEntry[]>([])
  const [updating, setUpdating] = useState(false)
  const [scores,   setScores]   = useState<Record<WheelArea, number>>({ ...DEFAULT_WHEEL_SCORES })
  const [notes,    setNotes]    = useState<Partial<Record<WheelArea, string>>>({})
  const [histOpen, setHistOpen] = useState(false)

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('wheel_entries')
      .select('id, date, scores, notes')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(8)
      .then(({ data }) => { if (data) setEntries(data as unknown as WheelEntry[]) })
  }, [userId])

  const latest        = entries[0]
  const displayScores = updating ? scores : (latest?.scores ?? DEFAULT_WHEEL_SCORES)
  const last4         = entries.slice(0, 4)

  function startUpdate() {
    setScores(latest?.scores ? { ...latest.scores } : { ...DEFAULT_WHEEL_SCORES })
    setNotes(latest?.notes ?? {})
    setUpdating(true)
  }

  async function saveEntry() {
    const entry = { date: TODAY, scores, notes: notes as Record<WheelArea, string> }
    if (!userId) {
      setEntries(prev => [{ id: uid(), ...entry }, ...prev.filter(e => e.date !== TODAY)])
      return
    }
    const sb = tryCreateClient()
    if (!sb) return
    const { data } = await sb.from('wheel_entries')
      .upsert({ user_id: userId, ...entry }, { onConflict: 'user_id,date' })
      .select().single()
    const saved: WheelEntry = { id: data?.id ?? uid(), ...entry }
    setEntries(prev => [saved, ...prev.filter(e => e.date !== TODAY)])
  }

  const wheelSteps: FlowStep[] = WHEEL_AREAS.map((area, i) => ({
    content: (
      <>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, fontWeight: 300, color: 'var(--mauve)', marginBottom: 6 }}>
            {area.label}
          </div>
          <div style={{ fontSize: 13, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', lineHeight: 1.5, fontStyle: 'italic' }}>
            {WHEEL_DESCRIPTORS[area.id]}
          </div>
        </div>

        <div style={{ textAlign: 'center', marginBottom: 4 }}>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 52, fontWeight: 300, color: wheelScoreColor(scores[area.id]), transition: 'color 0.2s' }}>
            {scores[area.id]}
          </span>
          <span style={{ fontSize: 16, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>/10</span>
        </div>

        <input
          type="range" min="1" max="10" step="1"
          value={scores[area.id]}
          onChange={e => setScores(s => ({ ...s, [area.id]: Number(e.target.value) }))}
          style={{ width: '100%', marginBottom: 18, accentColor: area.color }}
        />

        <input
          value={notes[area.id] ?? ''}
          onChange={e => setNotes(n => ({ ...n, [area.id]: e.target.value }))}
          placeholder="what's influencing this?"
          inputMode="text" enterKeyHint="done"
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={{
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
            borderRadius: 12, padding: '10px 13px',
            fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--mauve)', outline: 'none',
          }}
        />
      </>
    ),
    skippable: i < WHEEL_AREAS.length - 1,
    nextLabel: i === WHEEL_AREAS.length - 1 ? 'update my wheel →' : undefined,
  }))

  return (
    <div>
      {updating && (
        <FullScreenFlow
          steps={wheelSteps}
          onClose={() => setUpdating(false)}
          onComplete={saveEntry}
          completionLine="wheel updated ✦"
          hasPartialData={false}
        />
      )}

      <div style={{ ...cardStyle, padding: '20px 20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <WheelChart scores={displayScores} size={240} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
          <span style={{ fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
            {latest?.date
              ? `last updated ${new Date(latest.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
              : 'not yet rated'}
          </span>
          <button onClick={startUpdate} style={primaryBtnStyle}>update →</button>
        </div>
      </div>

      {last4.length > 1 && (
        <CollapsibleSection
          title={`past check-ins (${Math.min(last4.length - 1, 4)}) ↓`}
          washi="var(--blush-mid)"
          open={histOpen}
          onToggle={() => setHistOpen(o => !o)}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {last4.slice(1).map((entry, i) => {
              const avg = Object.values(entry.scores).reduce((a, b) => a + b, 0) / WHEEL_AREAS.length
              return (
                <div key={entry.date} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 4px', borderBottom: i < last4.length - 2 ? '1px solid var(--line)' : 'none' }}>
                  <span style={{ fontSize: 11, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>
                    {new Date(entry.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                  <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)' }}>
                    avg {avg.toFixed(1)}
                  </span>
                </div>
              )
            })}
          </div>
        </CollapsibleSection>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ReflectPage() {
  const { intention, affirmation } = useDailyContext()
  const [userId,      setUserId]      = useState<string | null>(null)
  const [moodMorning, setMoodMorning] = useState<string[]>([])

  useEffect(() => {
    const sb = tryCreateClient()
    if (!sb) return
    sb.auth.getUser().then(({ data }) => {
      if (!data.user) return
      setUserId(data.user.id)
      sb.from('schedules')
        .select('mood_morning')
        .eq('user_id', data.user.id)
        .eq('date', TODAY)
        .single()
        .then(({ data: row }) => {
          if (row?.mood_morning) setMoodMorning(row.mood_morning as string[])
        })
    })
  }, [])

  const currentHour = new Date().getHours()
  const showMidday  = currentHour >= 11 && currentHour < 17

  return (
    <>
      <TopNav />
      <main style={{
        maxWidth: 430, margin: '0 auto',
        padding: 'calc(env(safe-area-inset-top, 0px) + 72px) 22px calc(env(safe-area-inset-bottom, 0px) + 180px)',
      }}>
        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic',
          fontSize: 28,
          fontWeight: 300,
          color: 'var(--mauve)',
          margin: '0 0 22px',
        }}>
          reflect
        </h1>

        <SectionHeader title="daily" washi="var(--blush-mid)" />
        <MorningCard intention={intention} affirmation={affirmation} moodMorning={moodMorning} />
        {showMidday && <MiddayCard intention={intention} userId={userId} />}
        <EveningCard userId={userId} />

        <SectionHeader title="weekly" washi="var(--blush-mid)" />
        <WeeklyCard userId={userId} />

        <SectionHeader title="monthly" washi="var(--blush-mid)" />
        <MonthlyWordSection userId={userId} />

        <JournalSection userId={userId} />

        <SectionHeader title="wheel of life" washi="var(--blush-mid)" />
        <WheelSection userId={userId} />
      </main>
      <BottomNav />
    </>
  )
}
