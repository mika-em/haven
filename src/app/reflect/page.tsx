'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import CollapsibleSection from '@/components/ui/CollapsibleSection'
import WheelChart from '@/components/ui/WheelChart'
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

function MorningCard({ intention, affirmation }: { intention: string; affirmation: string }) {
  return (
    <div style={cardStyle}>
      <div style={labelStyle}>morning intention</div>
      {intention ? (
        <>
          <p style={{ ...serifItalicStyle, fontSize: 18, marginBottom: affirmation ? 8 : 0 }}>{intention}</p>
          {affirmation && (
            <p style={{ ...serifItalicStyle, fontSize: 13, color: 'var(--soft)', opacity: 0.8 }}>
              &ldquo;{affirmation}&rdquo;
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

function MiddayCard({ intention, userId }: { intention: string; userId: string | null }) {
  const router = useRouter()
  const [status, setStatus] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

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

  if (status && !editing) {
    return (
      <div style={cardStyle}>
        <div style={labelStyle}>midday check-in</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ ...serifItalicStyle, fontSize: 15, color: 'var(--soft)' }}>{status}</span>
          <button
            onClick={() => setEditing(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: 0.7, padding: 0 }}
          >
            edit
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={cardStyle}>
      <div style={labelStyle}>midday check-in</div>
      <p style={{ ...serifItalicStyle, fontSize: 15, marginBottom: 14 }}>{prompt}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {chips.map(chip => (
          <button
            key={chip}
            onClick={() => {
              if (chip === 'need to rescope →') router.push('/today')
              else saveStatus(chip)
            }}
            style={{
              padding: '8px 14px', borderRadius: 20,
              border: '1.5px solid rgba(var(--rc),0.25)',
              background: 'transparent', cursor: 'pointer',
              fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 500,
              color: 'var(--mauve)', transition: 'all 0.15s',
            }}
          >
            {chip}
          </button>
        ))}
      </div>
    </div>
  )
}

const EVENING_QUESTIONS = [
  { key: 'highlight',  question: 'what was the best part of today?',        placeholder: 'even something small…'            },
  { key: 'release',   question: "what are you letting go of?",              placeholder: 'a worry, a mistake, unfinished…'  },
  { key: 'tomorrow',  question: 'what do you want to carry into tomorrow?', placeholder: 'one intention…'                   },
]

function EveningCard({ userId }: { userId: string | null }) {
  const [completedAt, setCompletedAt] = useState<string | null>(null)
  const [flowing,     setFlowing]     = useState(false)
  const [step,        setStep]        = useState(0)
  const [answers,     setAnswers]     = useState<Record<string, string>>({ highlight: '', release: '', tomorrow: '' })

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('evening_reflections')
      .select('created_at')
      .eq('user_id', userId)
      .eq('date', TODAY)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.created_at) setCompletedAt(data.created_at as string)
      })
  }, [userId])

  async function saveReflection() {
    const now = new Date().toISOString()
    setCompletedAt(now)
    setFlowing(false)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    await sb.from('evening_reflections').upsert(
      { user_id: userId, date: TODAY, highlight: answers.highlight, release: answers.release, tomorrow: answers.tomorrow, created_at: now },
      { onConflict: 'user_id,date' }
    )
  }

  if (flowing) {
    const q = EVENING_QUESTIONS[step]
    const isLast = step === EVENING_QUESTIONS.length - 1

    return (
      <div style={{ ...cardStyle, padding: '20px 20px' }}>
        <div style={{ display: 'flex', gap: 5, justifyContent: 'center', marginBottom: 22 }}>
          {EVENING_QUESTIONS.map((_, i) => (
            <div key={i} style={{
              width: i === step ? 16 : 6, height: 6, borderRadius: 3,
              background: i === step ? 'var(--rose)' : i < step ? 'rgba(var(--rc),0.45)' : 'rgba(var(--rc),0.15)',
              transition: 'all 0.2s',
            }} />
          ))}
        </div>

        <p style={{ ...serifItalicStyle, fontSize: 18, marginBottom: 14 }}>{q.question}</p>
        <textarea
          autoFocus
          value={answers[q.key] ?? ''}
          onChange={e => setAnswers(a => ({ ...a, [q.key]: e.target.value }))}
          placeholder={q.placeholder}
          rows={4}
          style={textareaStyle}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button
            onClick={() => { (document.activeElement as HTMLElement)?.blur(); step > 0 ? setStep(s => s - 1) : setFlowing(false) }}
            style={{ flex: 1, padding: 12, borderRadius: 12, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer' }}
          >
            {step > 0 ? '← back' : 'cancel'}
          </button>
          {isLast ? (
            <button
              onClick={() => { (document.activeElement as HTMLElement)?.blur(); saveReflection() }}
              style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              close out the day ✓
            </button>
          ) : (
            <button
              onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(s => s + 1) }}
              style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              next →
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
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
          <button onClick={() => { setAnswers({ highlight: '', release: '', tomorrow: '' }); setStep(0); setFlowing(true) }} style={primaryBtnStyle}>begin →</button>
        </div>
      )}
    </div>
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

const REVIEW_QUESTIONS = [
  { key: 'went_well', question: 'what went well this week?', placeholder: 'even small things count…' },
  { key: 'tough',     question: 'what was challenging?',      placeholder: 'no judgment here…'        },
  { key: 'forward',   question: "what's your intention for next week?", placeholder: 'one clear thing to carry forward…' },
]

function WeeklyCard({ userId }: { userId: string | null }) {
  const weekStart = getMondayOfWeek()
  const isSunday  = new Date().getDay() === 0

  const [review,   setReview]   = useState<WeeklyReview | null>(null)
  const [flowing,  setFlowing]  = useState(false)
  const [step,     setStep]     = useState(0)
  const [answers,  setAnswers]  = useState<Record<string, string>>({ went_well: '', tough: '', forward: '' })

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

  async function saveReview() {
    const r: WeeklyReview = {
      week_start: weekStart,
      went_well: answers.went_well,
      tough: answers.tough,
      forward_intention: answers.forward,
      completed_at: new Date().toISOString(),
    }
    setReview(r)
    setFlowing(false)
    setStep(0)
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    await sb.from('weekly_reviews').upsert(
      { user_id: userId, ...r },
      { onConflict: 'user_id,week_start' }
    )
  }

  function beginFlow() {
    setAnswers({ went_well: '', tough: '', forward: '' })
    setStep(0)
    setFlowing(true)
  }

  if (flowing) {
    const q = REVIEW_QUESTIONS[step]
    const isLast = step === REVIEW_QUESTIONS.length - 1
    const canAdvance = answers[q.key]?.trim().length > 0 || !isLast

    return (
      <div style={{ ...cardStyle, padding: '20px 20px' }}>
        {/* Step dots */}
        <div style={{ display: 'flex', gap: 5, justifyContent: 'center', marginBottom: 22 }}>
          {REVIEW_QUESTIONS.map((_, i) => (
            <div key={i} style={{
              width: i === step ? 16 : 6, height: 6, borderRadius: 3,
              background: i === step ? 'var(--rose)' : i < step ? 'rgba(var(--rc),0.45)' : 'rgba(var(--rc),0.15)',
              transition: 'all 0.2s',
            }} />
          ))}
        </div>

        <p style={{ ...serifItalicStyle, fontSize: 18, marginBottom: 14 }}>{q.question}</p>
        <textarea
          autoFocus
          value={answers[q.key] ?? ''}
          onChange={e => setAnswers(a => ({ ...a, [q.key]: e.target.value }))}
          placeholder={q.placeholder}
          rows={4}
          style={textareaStyle}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button
            onClick={() => { (document.activeElement as HTMLElement)?.blur(); step > 0 ? setStep(s => s - 1) : setFlowing(false) }}
            style={{ flex: 1, padding: 12, borderRadius: 12, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer' }}
          >
            {step > 0 ? '← back' : 'cancel'}
          </button>
          {isLast ? (
            <button
              onClick={() => { (document.activeElement as HTMLElement)?.blur(); saveReview() }}
              disabled={!answers.forward.trim()}
              style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: answers.forward.trim() ? 'pointer' : 'not-allowed', opacity: answers.forward.trim() ? 1 : 0.45 }}
            >
              save review ✓
            </button>
          ) : (
            <button
              onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(s => s + 1) }}
              style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              next →
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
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
        <p style={{ ...serifItalicStyle, fontSize: 14, color: 'var(--soft)' }}>
          {review.forward_intention}
        </p>
      )}
    </div>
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

      {!loaded ? null : entries.length === 0 ? (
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

function WheelSection({ userId }: { userId: string | null }) {
  const [entries,   setEntries]   = useState<WheelEntry[]>([])
  const [updating,  setUpdating]  = useState(false)
  const [step,      setStep]      = useState(0)
  const [scores,    setScores]    = useState<Record<WheelArea, number>>({ ...DEFAULT_WHEEL_SCORES })
  const [notes,     setNotes]     = useState<Partial<Record<WheelArea, string>>>({})
  const [histOpen,  setHistOpen]  = useState(false)

  useEffect(() => {
    if (!userId) return
    const sb = tryCreateClient()
    if (!sb) return
    sb.from('wheel_entries')
      .select('id, date, scores, notes')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(8)
      .then(({ data }) => {
        if (data) setEntries(data as unknown as WheelEntry[])
      })
  }, [userId])

  const latest        = entries[0]
  const displayScores = latest?.scores ?? DEFAULT_WHEEL_SCORES
  const last4         = entries.slice(0, 4)

  function startUpdate() {
    setScores(latest?.scores ? { ...latest.scores } : { ...DEFAULT_WHEEL_SCORES })
    setNotes(latest?.notes ?? {})
    setStep(0)
    setUpdating(true)
  }

  async function saveEntry() {
    const entry = { date: TODAY, scores, notes: notes as Record<WheelArea, string> }
    setUpdating(false)
    setStep(0)

    const sb = tryCreateClient()
    if (!sb || !userId) {
      setEntries(prev => [{ id: uid(), ...entry }, ...prev.filter(e => e.date !== TODAY)])
      return
    }
    const { data } = await sb.from('wheel_entries')
      .upsert({ user_id: userId, ...entry }, { onConflict: 'user_id,date' })
      .select()
      .single()

    const saved: WheelEntry = { id: data?.id ?? uid(), ...entry }
    setEntries(prev => [saved, ...prev.filter(e => e.date !== TODAY)])
  }

  if (updating) {
    const area = WHEEL_AREAS[step]
    const isLast = step === WHEEL_AREAS.length - 1

    return (
      <div style={{ ...cardStyle, padding: '20px 20px' }}>
        {/* Step dots */}
        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginBottom: 24 }}>
          {WHEEL_AREAS.map((_, i) => (
            <div key={i} style={{
              width: i === step ? 14 : 5, height: 5, borderRadius: 2.5,
              background: i === step ? 'var(--rose)' : i < step ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.15)',
              transition: 'all 0.2s',
            }} />
          ))}
        </div>

        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 26, fontWeight: 300, color: 'var(--mauve)', marginBottom: 6 }}>
            {area.label}
          </div>
          <div style={{ fontSize: 13, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', lineHeight: 1.5 }}>
            {WHEEL_PROMPTS[area.id]}
          </div>
        </div>

        <div style={{ textAlign: 'center', marginBottom: 6 }}>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 42, fontWeight: 300, color: 'var(--mauve)' }}>
            {scores[area.id]}
          </span>
          <span style={{ fontSize: 14, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}>/10</span>
        </div>

        <input
          type="range"
          min="1" max="10" step="1"
          value={scores[area.id]}
          onChange={e => setScores(s => ({ ...s, [area.id]: Number(e.target.value) }))}
          style={{ width: '100%', marginBottom: 14, accentColor: 'var(--rose)' }}
        />

        <input
          value={notes[area.id] ?? ''}
          onChange={e => setNotes(n => ({ ...n, [area.id]: e.target.value }))}
          placeholder="what's influencing this? (optional)"
          inputMode="text" enterKeyHint="done"
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={{
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
            borderRadius: 10, padding: '9px 12px',
            fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--plum)', outline: 'none', marginBottom: 14,
          }}
        />

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={() => { (document.activeElement as HTMLElement)?.blur(); step > 0 ? setStep(s => s - 1) : setUpdating(false) }}
            style={{ flex: 1, padding: 12, borderRadius: 12, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer' }}
          >
            {step > 0 ? '← back' : 'cancel'}
          </button>
          {isLast ? (
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); saveEntry() }} style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              save ✓
            </button>
          ) : (
            <button onClick={() => { (document.activeElement as HTMLElement)?.blur(); setStep(s => s + 1) }} style={{ flex: 2, padding: 12, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              next →
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div>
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
  const [userId, setUserId] = useState<string | null>(null)

  useEffect(() => {
    const sb = tryCreateClient()
    if (!sb) return
    sb.auth.getUser().then(({ data }) => { if (data.user) setUserId(data.user.id) })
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
        <MorningCard intention={intention} affirmation={affirmation} />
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
