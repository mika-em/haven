'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import SectionHeader from '@/components/ui/SectionHeader'
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton'
import { Toast, useToast } from '@/components/ui/Toast'
import BottomModal from '@/components/ui/BottomModal'
import WheelChart from '@/components/ui/WheelChart'
import { getMondayOfWeek, localDateStr } from '@/lib/schedule'
import {
  type MoodId, type SleepQ, type WheelArea, type BodyFeel,
  type CheckIn, type WheelEntry, type Thought,
  MOOD_STYLE, WHEEL_AREAS, DEFAULT_WHEEL_SCORES, SLEEP_LABELS, wheelAverage, WHEEL_PROMPTS,
} from '@/lib/self'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

const BREATH_PHASES = [
  { label: 'inhale', dur: 4, expand: true  },
  { label: 'hold',   dur: 4, expand: true  },
  { label: 'exhale', dur: 4, expand: false },
  { label: 'hold',   dur: 4, expand: false },
]

const STORAGE_KEY = 'haven_v4'

// ── Helpers ───────────────────────────────────────────────────────────────────

function readKey<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const p = JSON.parse(raw)
    return p[key] !== undefined ? p[key] : fallback
  } catch { return fallback }
}

function writeKeys(patch: Record<string, unknown>) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...existing, ...patch }))
  } catch {}
}

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }
function todayStr() { return localDateStr() }

function getGreeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'good morning'
  if (h < 17) return 'good afternoon'
  return 'good evening'
}

function getLast7Days(): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i))
    return localDateStr(d)
  })
}

function getDayLetter(date: string): string {
  return ['S','M','T','W','T','F','S'][new Date(date + 'T12:00:00').getDay()]
}

// ── Connected snapshot ────────────────────────────────────────────────────────

interface Snapshot {
  habitsDone: number; habitsTotal: number
  tasksDone: number
  winsThisWeek: number
  activeIntention: string | null
}

function getSnapshot(): Snapshot | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    const habits: Array<{ done: boolean }> = s.habits ?? []
    const t = todayStr()
    const sections: Array<{ cards: Array<{ done: boolean }> }> = s[`schedule_${t}`] ?? []
    const monday = getMondayOfWeek()
    const wins: Array<{ date?: string }> = s.wins ?? []
    const intents: Array<{ label: string }> = s.intents ?? []
    const snap: Snapshot = {
      habitsDone:      habits.filter(h => h.done).length,
      habitsTotal:     habits.length,
      tasksDone:       sections.reduce((acc, sec) => acc + sec.cards.filter(c => c.done).length, 0),
      winsThisWeek:    wins.filter(w => w.date && w.date >= monday).length,
      activeIntention: intents[0]?.label ?? null,
    }
    const hasAnything = snap.habitsTotal > 0 || snap.tasksDone > 0 || snap.winsThisWeek > 0 || snap.activeIntention
    return hasAnything ? snap : null
  } catch { return null }
}

// ── Shared small UI ───────────────────────────────────────────────────────────

function ModalField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 7 }}>{label}</div>
      {children}
    </div>
  )
}

const fieldStyle: React.CSSProperties = {
  width: '100%', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.15)',
  borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none',
  fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
  WebkitAppearance: 'none', appearance: 'none',
}

// ── Body scan check-in (EMDR-inspired somatic awareness flow) ─────────────────

const BODY_LOCATIONS = ['shoulders', 'chest', 'stomach', 'jaw', 'head', 'upper back', 'lower back', 'hands', 'throat', 'legs']
const BREATH_SCAN_PHASES = [
  { label: 'breathe in', dur: 4 },
  { label: 'hold',       dur: 4 },
  { label: 'breathe out', dur: 4 },
  { label: 'hold',        dur: 2 },
]

function BreathGuide({ onDone }: { onDone: () => void }) {
  const [phase,   setPhase]   = useState(0)
  const [count,   setCount]   = useState(BREATH_SCAN_PHASES[0].dur)
  const [round,   setRound]   = useState(0)
  const ROUNDS = 3

  useEffect(() => {
    const tick = setInterval(() => {
      setCount(prev => {
        if (prev > 1) return prev - 1
        setPhase(ph => {
          const next = (ph + 1) % BREATH_SCAN_PHASES.length
          if (next === 0) {
            setRound(r => {
              if (r + 1 >= ROUNDS) { clearInterval(tick); setTimeout(onDone, 400); return r + 1 }
              return r + 1
            })
          }
          setCount(BREATH_SCAN_PHASES[next].dur)
          return next
        })
        return BREATH_SCAN_PHASES[(phase + 1) % BREATH_SCAN_PHASES.length].dur
      })
    }, 1000)
    return () => clearInterval(tick)
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const isExpanding = phase === 0 || phase === 1
  const progress = round / ROUNDS

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 0 8px', gap: 16 }}>
      <div style={{ position: 'relative', width: 110, height: 110 }}>
        <div style={{
          position: 'absolute', inset: 0, borderRadius: '50%',
          background: 'rgba(196,120,128,0.08)',
          transform: isExpanding ? 'scale(1)' : 'scale(0.72)',
          transition: `transform ${isExpanding ? 4 : 4}s ease-in-out`,
        }} />
        <div style={{
          position: 'absolute', inset: '16px',
          borderRadius: '50%',
          background: 'linear-gradient(135deg, rgba(238,200,200,0.5), rgba(168,184,208,0.3))',
          backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexDirection: 'column', gap: 2,
        }}>
          <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--rose)', lineHeight: 1 }}>{count}</span>
        </div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: 'var(--mauve)', marginBottom: 4 }}>{BREATH_SCAN_PHASES[phase].label}</div>
        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 6 }}>
          {Array.from({ length: ROUNDS }).map((_, i) => (
            <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i < round ? 'var(--rose)' : 'rgba(196,120,128,0.2)', transition: 'background 0.3s' }} />
          ))}
        </div>
      </div>
      <button onClick={onDone} style={{ background: 'none', border: 'none', fontSize: 11, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', opacity: 0.7 }}>skip</button>
    </div>
  )
}

function BodyScanCheckIn({
  todayCI, ciMood, setCiMood, ciEnergy, setCiEnergy, ciSleep, setCiSleep,
  ciGratitudes, setCiGratitudes, ciNote, setCiNote,
  ciBodyFeel, setCiBodyFeel, ciBodyLocations, setCiBodyLocations,
  ciBodyFeelAfter, setCiBodyFeelAfter, ciHighlight, setCiHighlight,
  onClose, onSave,
}: {
  todayCI: boolean
  ciMood: MoodId; setCiMood: (v: MoodId) => void
  ciEnergy: number; setCiEnergy: (v: number) => void
  ciSleep: SleepQ; setCiSleep: (v: SleepQ) => void
  ciGratitudes: string[]; setCiGratitudes: (v: string[]) => void
  ciNote: string; setCiNote: (v: string) => void
  ciBodyFeel: BodyFeel; setCiBodyFeel: (v: BodyFeel) => void
  ciBodyLocations: string[]; setCiBodyLocations: (v: string[]) => void
  ciBodyFeelAfter: BodyFeel | null; setCiBodyFeelAfter: (v: BodyFeel | null) => void
  ciHighlight: string; setCiHighlight: (v: string) => void
  onClose: () => void; onSave: () => void
}) {
  const [breathStep, setBreathStep] = useState<'idle' | 'breathing' | 'rerate'>('idle')

  function toggleLocation(loc: string) {
    setCiBodyLocations(
      ciBodyLocations.includes(loc)
        ? ciBodyLocations.filter(l => l !== loc)
        : [...ciBodyLocations, loc]
    )
  }

  return (
    <BottomModal title={todayCI ? 'edit check-in' : "today's check-in"} onClose={onClose} onSave={onSave}>
      <ModalField label="mood">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(Object.entries(MOOD_STYLE) as [MoodId, typeof MOOD_STYLE[MoodId]][]).map(([id, ms]) => (
            <button key={id} type="button" onClick={() => setCiMood(id)} style={{ padding: '7px 14px', borderRadius: 10, cursor: 'pointer', border: `1.5px solid ${id === ciMood ? ms.color : 'var(--line)'}`, background: id === ciMood ? ms.bg : 'var(--field)', fontSize: 12, fontWeight: 500, color: id === ciMood ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
              {ms.label}
            </button>
          ))}
        </div>
      </ModalField>

      <ModalField label="energy level">
        <div style={{ display: 'flex', gap: 7 }}>
          {[1,2,3,4,5].map(n => (
            <button key={n} type="button" onClick={() => setCiEnergy(n)} style={{ width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', border: `1.5px solid ${n <= ciEnergy ? 'var(--rose)' : 'var(--line)'}`, background: n <= ciEnergy ? 'rgba(196,120,128,0.18)' : 'var(--field)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700, color: n <= ciEnergy ? 'var(--rose)' : 'var(--soft)', transition: 'all 0.15s' }}>
              {n}
            </button>
          ))}
        </div>
      </ModalField>

      <ModalField label="sleep last night">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['great', 'good', 'okay', 'poor'] as SleepQ[]).map(s => (
            <button key={s} type="button" onClick={() => setCiSleep(s)} style={{ padding: '7px 13px', borderRadius: 10, cursor: 'pointer', border: `1.5px solid ${s === ciSleep ? 'var(--rose)' : 'var(--line)'}`, background: s === ciSleep ? 'rgba(238,200,200,0.4)' : 'var(--field)', fontSize: 11, fontWeight: 500, color: s === ciSleep ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
              {SLEEP_LABELS[s]}
            </button>
          ))}
        </div>
      </ModalField>

      {/* ── Body scan ── */}
      <ModalField label="body scan">
        <div style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 8, lineHeight: 1.5 }}>
          how does your body feel right now?
        </div>
        <div style={{ display: 'flex', gap: 6, marginBottom: ciBodyFeel === 'tense' ? 14 : 0 }}>
          {(['tense', 'neutral', 'relaxed'] as BodyFeel[]).map(bf => {
            const colors: Record<BodyFeel, { border: string; bg: string; text: string }> = {
              tense:   { border: 'rgba(196,120,128,0.7)', bg: 'rgba(238,200,200,0.4)',    text: 'var(--plum)' },
              neutral: { border: 'rgba(168,184,208,0.6)', bg: 'rgba(168,184,208,0.2)',    text: 'var(--plum)' },
              relaxed: { border: 'rgba(120,168,112,0.6)', bg: 'rgba(168,187,160,0.25)',   text: 'var(--plum)' },
            }
            const c = colors[bf]
            const sel = bf === ciBodyFeel
            return (
              <button key={bf} type="button" onClick={() => { setCiBodyFeel(bf); if (bf !== 'tense') { setCiBodyLocations([]); setBreathStep('idle'); setCiBodyFeelAfter(null) } }}
                style={{ flex: 1, padding: '8px 6px', borderRadius: 10, cursor: 'pointer', border: `1.5px solid ${sel ? c.border : 'var(--line)'}`, background: sel ? c.bg : 'var(--field)', fontSize: 12, fontWeight: 500, color: sel ? c.text : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                {bf}
              </button>
            )
          })}
        </div>

        {ciBodyFeel === 'tense' && (
          <>
            {breathStep === 'idle' && (
              <>
                <div style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 8 }}>where are you feeling it?</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  {BODY_LOCATIONS.map(loc => {
                    const sel = ciBodyLocations.includes(loc)
                    return (
                      <button key={loc} type="button" onClick={() => toggleLocation(loc)}
                        style={{ padding: '5px 11px', borderRadius: 8, cursor: 'pointer', border: `1.5px solid ${sel ? 'rgba(196,120,128,0.7)' : 'var(--line)'}`, background: sel ? 'rgba(238,200,200,0.35)' : 'var(--field)', fontSize: 11, color: sel ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                        {loc}
                      </button>
                    )
                  })}
                </div>
                <button type="button" onClick={() => setBreathStep('breathing')}
                  style={{ width: '100%', padding: '10px', borderRadius: 12, border: '1px solid rgba(196,120,128,0.3)', background: 'rgba(238,200,200,0.15)', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22c5.52 0 10-4.48 10-10S17.52 2 12 2 2 6.48 2 12s4.48 10 10 10z"/><path d="M12 8v4l3 3"/></svg>
                  take a breath with me
                </button>
              </>
            )}

            {breathStep === 'breathing' && (
              <BreathGuide onDone={() => setBreathStep('rerate')} />
            )}

            {breathStep === 'rerate' && (
              <div style={{ background: 'rgba(168,187,160,0.1)', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 8 }}>nice work — how does your body feel now?</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['tense', 'neutral', 'relaxed'] as BodyFeel[]).map(bf => {
                    const colors: Record<BodyFeel, { border: string; bg: string }> = {
                      tense:   { border: 'rgba(196,120,128,0.7)', bg: 'rgba(238,200,200,0.4)' },
                      neutral: { border: 'rgba(168,184,208,0.6)', bg: 'rgba(168,184,208,0.2)' },
                      relaxed: { border: 'rgba(120,168,112,0.6)', bg: 'rgba(168,187,160,0.25)' },
                    }
                    const c = colors[bf]; const sel = bf === ciBodyFeelAfter
                    return (
                      <button key={bf} type="button" onClick={() => setCiBodyFeelAfter(bf)}
                        style={{ flex: 1, padding: '8px 6px', borderRadius: 10, cursor: 'pointer', border: `1.5px solid ${sel ? c.border : 'var(--line)'}`, background: sel ? c.bg : 'var(--field)', fontSize: 12, fontWeight: 500, color: sel ? 'var(--plum)' : 'var(--soft)', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}>
                        {bf}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </ModalField>

      <ModalField label="highlight of the day">
        <input
          value={ciHighlight}
          onChange={e => setCiHighlight(e.target.value)}
          placeholder="one good thing that happened..."
          autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next"
          style={fieldStyle}
        />
      </ModalField>

      <ModalField label="3 things you're grateful for (optional)">
        {[0, 1, 2].map(i => (
          <input
            key={i}
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            enterKeyHint={i < 2 ? 'next' : 'done'}
            style={{ ...fieldStyle, marginBottom: i < 2 ? 8 : 0 }}
            value={ciGratitudes[i]}
            onChange={e => { const g = [...ciGratitudes]; g[i] = e.target.value; setCiGratitudes(g) }}
            placeholder={`${i + 1}.`}
          />
        ))}
      </ModalField>

      <ModalField label="note (optional)">
        <textarea
          style={{ ...fieldStyle, resize: 'none' } as React.CSSProperties}
          value={ciNote}
          onChange={e => setCiNote(e.target.value)}
          placeholder="how are you really feeling..."
          autoCapitalize="none" enterKeyHint="done"
          rows={3}
        />
      </ModalField>
    </BottomModal>
  )
}

// ── Guided wheel check-in flow ────────────────────────────────────────────────

const BLANK_NOTES = () => Object.fromEntries(WHEEL_AREAS.map(a => [a.id, ''])) as Record<WheelArea, string>

function WheelCheckinFlow({
  initialScores,
  initialNotes,
  onComplete,
  onCancel,
}: {
  initialScores: Record<WheelArea, number>
  initialNotes: Record<WheelArea, string>
  onComplete: (scores: Record<WheelArea, number>, notes: Record<WheelArea, string>) => void
  onCancel: () => void
}) {
  const [step,    setStep]    = useState(0)
  const [scores,  setScores]  = useState<Record<WheelArea, number>>(initialScores)
  const [notes,   setNotes]   = useState<Record<WheelArea, string>>(initialNotes)
  const [noteOpen, setNoteOpen] = useState(false)

  const isIntro = step === 0
  const isWrap  = step === WHEEL_AREAS.length + 1
  const areaIdx = step - 1
  const area    = (!isIntro && !isWrap) ? WHEEL_AREAS[areaIdx] : null

  const completedIds = new Set(WHEEL_AREAS.slice(0, areaIdx).map(a => a.id) as WheelArea[])
  if (isWrap) WHEEL_AREAS.forEach(a => completedIds.add(a.id))

  const avg = (Object.values(scores).reduce((a, b) => a + b, 0) / WHEEL_AREAS.length).toFixed(1)

  function next() { setNoteOpen(false); setStep(s => s + 1) }
  function back() { setNoteOpen(false); setStep(s => Math.max(0, s - 1)) }
  function adjustScore(delta: number) {
    if (!area) return
    setScores(s => ({ ...s, [area.id]: Math.min(10, Math.max(1, (s[area.id] ?? 5) + delta)) }))
  }

  const btnPrimary: React.CSSProperties = {
    padding: '13px', borderRadius: 14, border: 'none',
    background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
    color: 'white', fontFamily: 'DM Sans, sans-serif',
    fontSize: 13, fontWeight: 600, cursor: 'pointer', width: '100%',
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--surface-hi)', overflowY: 'auto', padding: '0 22px 40px' }}>
      <div style={{ maxWidth: 430, margin: '0 auto', paddingTop: 60, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

        {/* Top bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
          <button
            onClick={isIntro ? onCancel : back}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600, color: 'var(--soft)', letterSpacing: '0.5px', fontFamily: 'DM Sans, sans-serif', padding: '4px 0' }}
          >
            {isIntro ? '✕ cancel' : '← back'}
          </button>

          {!isIntro && !isWrap && (
            <div style={{ display: 'flex', gap: 3 }}>
              {WHEEL_AREAS.map((_, i) => (
                <div key={i} style={{ height: 2, borderRadius: 1, background: i <= areaIdx ? 'var(--plum)' : 'var(--line)', width: i === areaIdx ? 20 : 8, transition: 'all 0.3s' }} />
              ))}
            </div>
          )}

          <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--soft)', letterSpacing: '0.5px', fontFamily: 'DM Sans, sans-serif', minWidth: 32, textAlign: 'right' }}>
            {isWrap ? 'done' : !isIntro ? `${areaIdx + 1} / 8` : ''}
          </span>
        </div>

        <AnimatePresence mode="wait">

          {/* ── INTRO ── */}
          {isIntro && (
            <motion.div key="intro" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.3 }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, justifyContent: 'center' }}>
              <WheelChart scores={scores} size={220} />
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)', margin: '20px 0 8px', lineHeight: 1.2 }}>
                wheel of life
              </div>
              <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.6, maxWidth: 280, marginBottom: 28 }}>
                eight areas · rate each one · a few minutes
              </p>
              <button onClick={next} style={{ ...btnPrimary, width: 'auto', padding: '12px 32px' }}>
                begin
              </button>
            </motion.div>
          )}

          {/* ── AREA STEP ── */}
          {!isIntro && !isWrap && area && (
            <motion.div key={`area-${areaIdx}`} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.28 }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>

              <WheelChart scores={scores} focusedId={area.id} completedIds={completedIds} size={220} />

              <div style={{ textAlign: 'center', margin: '18px 0 20px' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 24, fontWeight: 300, color: 'var(--plum)', marginBottom: 6 }}>
                  {area.label}
                </div>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', lineHeight: 1.5 }}>
                  {WHEEL_PROMPTS[area.id]}
                </p>
              </div>

              {/* Score control */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 20 }}>
                <button
                  onClick={() => adjustScore(-1)}
                  disabled={(scores[area.id] ?? 5) <= 1}
                  style={{ width: 44, height: 44, borderRadius: '50%', border: '1.5px solid var(--line)', background: 'var(--field)', color: 'var(--plum)', fontSize: 20, fontWeight: 300, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: (scores[area.id] ?? 5) <= 1 ? 0.3 : 1 }}
                >
                  −
                </button>

                <motion.div
                  key={scores[area.id]}
                  initial={{ scale: 0.8, opacity: 0.6 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  style={{ width: 76, height: 76, borderRadius: '50%', background: area.color, opacity: 0.82, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 36, fontWeight: 300, color: 'rgba(255,248,248,0.95)', lineHeight: 1 }}>
                    {scores[area.id] ?? 5}
                  </span>
                </motion.div>

                <button
                  onClick={() => adjustScore(1)}
                  disabled={(scores[area.id] ?? 5) >= 10}
                  style={{ width: 44, height: 44, borderRadius: '50%', border: '1.5px solid var(--line)', background: 'var(--field)', color: 'var(--plum)', fontSize: 20, fontWeight: 300, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: (scores[area.id] ?? 5) >= 10 ? 0.3 : 1 }}
                >
                  +
                </button>
              </div>

              {/* Note toggle */}
              <AnimatePresence mode="wait">
                {!noteOpen ? (
                  <motion.button key="add" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    onClick={() => setNoteOpen(true)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: notes[area.id] ? 'var(--sage-d)' : 'var(--soft)', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', marginBottom: 20 }}
                  >
                    {notes[area.id] ? '● edit note' : '+ add a note'}
                  </motion.button>
                ) : (
                  <motion.div key="textarea" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }}
                    style={{ width: '100%', overflow: 'hidden', marginBottom: 20 }}>
                    <textarea
                      autoFocus
                      value={notes[area.id] ?? ''}
                      onChange={e => setNotes(n => ({ ...n, [area.id]: e.target.value }))}
                      placeholder="what's coming up for you here?"
                      autoCapitalize="none" enterKeyHint="done"
                      rows={3}
                      style={{ width: '100%', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--plum)', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.18)', borderRadius: 14, padding: '12px 14px', resize: 'none', outline: 'none', boxSizing: 'border-box' } as React.CSSProperties}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <div style={{ marginTop: 'auto', width: '100%' }}>
                <button onClick={next} style={btnPrimary}>
                  {areaIdx === WHEEL_AREAS.length - 1 ? 'finish' : 'next →'}
                </button>
              </div>
            </motion.div>
          )}

          {/* ── WRAP ── */}
          {isWrap && (
            <motion.div key="wrap" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35 }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, justifyContent: 'center' }}>

              <motion.div initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 20, delay: 0.1 }}>
                <WheelChart scores={scores} size={240} />
              </motion.div>

              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} style={{ marginTop: 20, marginBottom: 6 }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 36, fontWeight: 300, color: 'var(--plum)', lineHeight: 1 }}>{avg}</div>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginTop: 5 }}>average · this week</div>
              </motion.div>

              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}
                style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', maxWidth: 260, lineHeight: 1.6, marginBottom: 28 }}>
                all eight areas reflected. well done.
              </motion.p>

              <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }}
                onClick={() => onComplete(scores, notes)} style={btnPrimary}>
                save entry ✦
              </motion.button>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  )
}

// ── Habit ring ────────────────────────────────────────────────────────────────

function HabitRing({ done, total }: { done: number; total: number }) {
  const r = 19, circ = 2 * Math.PI * r
  const pct    = total > 0 ? done / total : 0
  const offset = circ * (1 - pct)
  return (
    <svg width="46" height="46" viewBox="0 0 46 46">
      <circle cx="23" cy="23" r={r} fill="none" stroke="rgba(72,120,80,0.15)" strokeWidth="3.5" />
      <circle cx="23" cy="23" r={r} fill="none" stroke="#487850" strokeWidth="3.5"
        strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset}
        style={{ transform: 'rotate(-90deg)', transformOrigin: '23px 23px', transition: 'stroke-dashoffset 0.5s ease' }} />
      <text x="23" y="23" textAnchor="middle" dominantBaseline="middle"
        fontSize="8.5" fontFamily="DM Sans, sans-serif" fontWeight="700" fill="var(--plum)">
        {done}/{total}
      </text>
    </svg>
  )
}

const MOOD_CARD_BG: Record<MoodId, string> = {
  great: 'linear-gradient(135deg, rgba(168,187,160,0.22), rgba(168,187,160,0.05))',
  good:  'linear-gradient(135deg, rgba(200,168,112,0.2),  rgba(200,168,112,0.05))',
  okay:  'linear-gradient(135deg, rgba(168,184,208,0.22), rgba(168,184,208,0.05))',
  low:   'linear-gradient(135deg, rgba(238,200,200,0.28), rgba(238,200,200,0.06))',
  rough: 'linear-gradient(135deg, rgba(61,40,48,0.08),   rgba(61,40,48,0.02))',
}

// ── Breathing card ────────────────────────────────────────────────────────────

function BreathingCard() {
  const [running, setRunning]       = useState(false)
  const [expand, setExpand]         = useState(false)
  const [phaseLabel, setPhaseLabel] = useState('')
  const [count, setCount]           = useState(0)
  const runningRef = useRef(false)
  const timerRef   = useRef<ReturnType<typeof setTimeout> | null>(null)

  function clearTimer() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
  }

  function stop() {
    runningRef.current = false; clearTimer()
    setRunning(false); setExpand(false); setPhaseLabel(''); setCount(0)
  }

  function runPhase(idx: number) {
    if (!runningRef.current) return
    const ph = BREATH_PHASES[idx]
    setExpand(ph.expand); setPhaseLabel(ph.label)
    let c = ph.dur; setCount(c)
    const tick = () => {
      if (!runningRef.current) return
      c--
      if (c > 0) { setCount(c); timerRef.current = setTimeout(tick, 1000) }
      else { timerRef.current = setTimeout(() => runPhase((idx + 1) % 4), 200) }
    }
    timerRef.current = setTimeout(tick, 1000)
  }

  function toggle() {
    if (running) { stop(); return }
    runningRef.current = true; setRunning(true); runPhase(0)
  }

  useEffect(() => () => clearTimer(), [])

  return (
    <div style={{ background: 'var(--glass)', border: 'none', borderRadius: 20, padding: 20, marginBottom: 10, textAlign: 'center' }}>
      <div
        style={{
          width: 76, height: 76, borderRadius: '50%', margin: '28px auto 44px',
          border: `1.5px solid ${expand ? 'rgba(196,120,128,0.35)' : 'rgba(196,120,128,0.22)'}`,
          background: expand ? 'rgba(238,200,200,0.22)' : 'transparent',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
          transform: expand ? 'scale(1.5)' : 'scale(1)', transition: 'all 4s ease',
        }}
      >
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke={expand ? 'var(--rose)' : 'var(--mauve)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ transition: 'stroke 4s ease' }}>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
        {running && count > 0 && (
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', lineHeight: 1 }}>{count}</span>
        )}
      </div>
      <div style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 6, minHeight: 16 }}>{phaseLabel}</div>
      <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)', lineHeight: 2 }}>
        inhale 4 · hold 4 · exhale 4 · hold 4
      </p>
      <button onClick={toggle} style={{ marginTop: 12, padding: '9px 22px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, rgba(238,200,200,0.6), rgba(168,184,208,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>
        {running ? 'stop' : 'start'}
      </button>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

type SelfModal = 'check-in' | 'evening'

interface EveningReflection {
  id: string
  date: string
  wentWell: string
  improve: string
  gratitudes: string[]
}

export default function SelfPage() {
  const [checkIns,            setCheckIns]            = useState<CheckIn[]>([])
  const [wheelEntries,        setWheelEntries]        = useState<WheelEntry[]>([])
  const [thoughts,            setThoughts]            = useState<Thought[]>([])
  const [eveningReflections,  setEveningReflections]  = useState<EveningReflection[]>([])
  const [loaded,       setLoaded]       = useState(false)
  const { toast, showToast } = useToast()

  // Modal
  const [modal,         setModal]         = useState<SelfModal | null>(null)
  const [ciMood,        setCiMood]        = useState<MoodId>('good')
  const [ciEnergy,      setCiEnergy]      = useState(3)
  const [ciSleep,       setCiSleep]       = useState<SleepQ>('good')
  const [ciNote,        setCiNote]        = useState('')
  const [ciGratitudes,  setCiGratitudes]  = useState(['', '', ''])
  const [ciBodyFeel,    setCiBodyFeel]    = useState<BodyFeel>('neutral')
  const [ciHighlight,   setCiHighlight]   = useState('')
  const [wheelCheckinOpen, setWheelCheckinOpen] = useState(false)

  // Evening reflection form state
  const [erWentWell,   setErWentWell]   = useState('')
  const [erImprove,    setErImprove]    = useState('')
  const [erGratitudes, setErGratitudes] = useState(['', '', ''])

  // Brain dump (per-day)
  const [brainDumps,       setBrainDumps]       = useState<Record<string, string>>({})
  const [brainDumpDraft,   setBrainDumpDraft]   = useState('')
  const [brainDumpEditing, setBrainDumpEditing] = useState(false)

  // Thoughts UI
  const [editingThoughts, setEditingThoughts] = useState(false)
  const [addingThought,   setAddingThought]   = useState(false)
  const [newThought,      setNewThought]      = useState('')

  const sbRef     = useRef<SupabaseClient | null>(null)
  const userIdRef = useRef<string | null>(null)
  const lsOnly    = useRef(false)

  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (sb) {
        const { data: { user } } = await sb.auth.getUser()
        if (user) {
          sbRef.current = sb; userIdRef.current = user.id
          const [{ data: ciData }, { data: weData }, { data: thData }, { data: bnData }, { data: erData }] = await Promise.all([
            sb.from('check_ins').select('*').eq('user_id', user.id).order('date', { ascending: false }).limit(60),
            sb.from('wheel_entries').select('*').eq('user_id', user.id).order('date'),
            sb.from('thoughts').select('*').eq('user_id', user.id).order('created_at'),
            sb.from('daily_notes').select('date, content').eq('user_id', user.id),
            sb.from('evening_reflections').select('*').eq('user_id', user.id).order('date', { ascending: false }).limit(60),
          ])
          if (ciData) setCheckIns(ciData.map((r: Record<string, unknown>) => ({
            id: r.id as string, date: r.date as string, mood: r.mood as MoodId,
            energy: r.energy as number, sleep: r.sleep as SleepQ,
            note: (r.note as string) ?? '', gratitudes: (r.gratitudes as string[]) ?? [],
            bodyFeel: r.body_feel as BodyFeel | undefined,
            bodyLocations: (r.body_locations as string[]) ?? [],
            bodyFeelAfter: r.body_feel_after as BodyFeel | undefined,
            highlight: (r.highlight as string) || undefined,
          })))
          if (weData) setWheelEntries(weData.map((r: Record<string, unknown>) => ({
            id: r.id as string, date: r.date as string,
            scores: r.scores as Record<WheelArea, number>,
            notes: (r.notes && typeof r.notes === 'object') ? r.notes as Record<WheelArea, string> : undefined,
          })))
          if (thData) setThoughts(thData.map((r: Record<string, unknown>) => ({
            id: r.id as string, text: r.text as string,
            date: r.date as string, resolved: r.resolved as boolean,
          })))
          if (bnData) {
            const dumps: Record<string, string> = {}
            ;(bnData as { date: string; content: string }[]).forEach(r => { dumps[r.date] = r.content })
            setBrainDumps(dumps)
          }
          if (erData) setEveningReflections((erData as Record<string, unknown>[]).map(r => ({
            id: r.id as string, date: r.date as string,
            wentWell: (r.went_well as string) ?? '',
            improve: (r.improve as string) ?? '',
            gratitudes: (r.gratitudes as string[]) ?? [],
          })))
          setLoaded(true)
          return
        }
      }
      lsOnly.current = true
      setCheckIns(readKey('checkIns', []))
      setWheelEntries(readKey('wheelEntries', []))
      setThoughts(readKey('thoughts', []))
      setBrainDumps(readKey('brainDumps', {}))
      setLoaded(true)
    }
    boot()
  }, [])

  // localStorage persist (unauthenticated only)
  useEffect(() => { if (lsOnly.current) writeKeys({ checkIns })     }, [checkIns])
  useEffect(() => { if (lsOnly.current) writeKeys({ wheelEntries }) }, [wheelEntries])
  useEffect(() => { if (lsOnly.current) writeKeys({ thoughts })     }, [thoughts])
  useEffect(() => { if (lsOnly.current) writeKeys({ brainDumps })   }, [brainDumps])

  // ── Derived ───────────────────────────────────────────────────────────────
  const t        = todayStr()
  const todayCI  = checkIns.find(c => c.date === t) ?? null
  const todayER  = eveningReflections.find(r => r.date === t) ?? null
  const ciByDate = Object.fromEntries(checkIns.map(c => [c.date, c]))
  const last7    = getLast7Days()
  const latestWheel = wheelEntries.length > 0 ? wheelEntries[wheelEntries.length - 1] : null
  const snapshot = loaded ? getSnapshot() : null

  const activeThoughts   = thoughts.filter(th => !th.resolved)
  const resolvedThoughts = thoughts.filter(th => th.resolved)
  const todayBrainDump   = brainDumps[t] ?? ''

  // ── Check-in modal ────────────────────────────────────────────────────────
  function openCheckIn() {
    if (todayCI) {
      setCiMood(todayCI.mood); setCiEnergy(todayCI.energy); setCiSleep(todayCI.sleep)
      setCiNote(todayCI.note)
      setCiGratitudes([...todayCI.gratitudes, '', '', ''].slice(0, 3))
      setCiBodyFeel(todayCI.bodyFeel ?? 'neutral')
      setCiBodyLocations(todayCI.bodyLocations ?? [])
      setCiBodyFeelAfter(todayCI.bodyFeelAfter ?? null)
      setCiHighlight(todayCI.highlight ?? '')
    } else {
      setCiMood('good'); setCiEnergy(3); setCiSleep('good'); setCiNote('')
      setCiGratitudes(['', '', '']); setCiBodyFeel('neutral')
      setCiBodyLocations([]); setCiBodyFeelAfter(null); setCiHighlight('')
    }
    setModal('check-in')
  }

  const [ciBodyLocations, setCiBodyLocations] = useState<string[]>([])
  const [ciBodyFeelAfter, setCiBodyFeelAfter] = useState<BodyFeel | null>(null)

  async function saveCheckIn() {
    const entry: CheckIn = {
      id: todayCI?.id ?? uid(), date: t,
      mood: ciMood, energy: ciEnergy, sleep: ciSleep,
      note: ciNote.trim(),
      gratitudes: ciGratitudes.map(g => g.trim()).filter(Boolean),
      bodyFeel: ciBodyFeel,
      bodyLocations: ciBodyLocations.length ? ciBodyLocations : undefined,
      bodyFeelAfter: ciBodyFeelAfter ?? undefined,
      highlight: ciHighlight.trim() || undefined,
    }
    setCheckIns(prev => [...prev.filter(c => c.date !== t), entry])
    setModal(null)
    if (sbRef.current && userIdRef.current) {
      const { error } = await sbRef.current.from('check_ins').upsert({
        id: entry.id, user_id: userIdRef.current, date: entry.date,
        mood: entry.mood, energy: entry.energy, sleep: entry.sleep,
        note: entry.note, gratitudes: entry.gratitudes,
        body_feel: entry.bodyFeel ?? null,
        body_locations: entry.bodyLocations ?? [],
        body_feel_after: entry.bodyFeelAfter ?? null,
        highlight: entry.highlight ?? '',
      })
      if (error) showToast('couldn\'t save check-in — try again')
    }
  }

  // ── Evening reflection ────────────────────────────────────────────────────
  function openEveningReflection() {
    setErWentWell(todayER?.wentWell ?? '')
    setErImprove(todayER?.improve ?? '')
    setErGratitudes(todayER ? [...todayER.gratitudes, '', '', ''].slice(0, 3) : ['', '', ''])
    setModal('evening')
  }

  async function saveEveningReflection() {
    const entry: EveningReflection = {
      id: todayER?.id ?? uid(), date: t,
      wentWell: erWentWell.trim(),
      improve:  erImprove.trim(),
      gratitudes: erGratitudes.map(g => g.trim()).filter(Boolean),
    }
    setEveningReflections(prev => [...prev.filter(r => r.date !== t), entry])
    setModal(null)
    if (sbRef.current && userIdRef.current) {
      const { error } = await sbRef.current.from('evening_reflections').upsert({
        id: entry.id, user_id: userIdRef.current, date: entry.date,
        went_well: entry.wentWell, improve: entry.improve, gratitudes: entry.gratitudes,
      })
      if (error) showToast('couldn\'t save — try again')
    }
  }

  // ── Wheel check-in ────────────────────────────────────────────────────────
  async function handleWheelComplete(scores: Record<WheelArea, number>, notes: Record<WheelArea, string>) {
    // Reuse existing entry id so subsequent edits update rather than insert
    const existingWE = wheelEntries.find(e => e.date === t)
    const entry: WheelEntry = { id: existingWE?.id ?? uid(), date: t, scores, notes }
    setWheelEntries(prev => [...prev.filter(e => e.date !== t), entry])
    setWheelCheckinOpen(false)
    if (sbRef.current && userIdRef.current) {
      const { error } = await sbRef.current.from('wheel_entries').upsert({
        id: entry.id, user_id: userIdRef.current, date: entry.date,
        scores: entry.scores, notes: entry.notes ?? {},
      })
      if (error) showToast('couldn\'t save — try again')
    }
  }

  // ── Brain dump ────────────────────────────────────────────────────────────
  async function saveBrainDump() {
    setBrainDumps(p => ({ ...p, [t]: brainDumpDraft }))
    setBrainDumpEditing(false)
    if (sbRef.current && userIdRef.current) {
      await sbRef.current.from('daily_notes').upsert(
        { user_id: userIdRef.current, date: t, content: brainDumpDraft, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,date' }
      )
    }
  }

  // ── Thoughts ──────────────────────────────────────────────────────────────
  async function addThought() {
    if (!newThought.trim()) return
    const thought: Thought = { id: uid(), text: newThought.trim(), date: t, resolved: false }
    setThoughts(p => [...p, thought])
    setNewThought(''); setAddingThought(false)
    if (sbRef.current && userIdRef.current) {
      const { data } = await sbRef.current.from('thoughts')
        .insert({ id: thought.id, user_id: userIdRef.current, text: thought.text, date: thought.date, resolved: false })
        .select('id').single()
      if (data && data.id !== thought.id) {
        setThoughts(p => p.map(th => th.id === thought.id ? { ...th, id: data.id } : th))
      }
    }
  }
  async function toggleResolved(id: string) {
    const resolved = !thoughts.find(th => th.id === id)?.resolved
    setThoughts(p => p.map(th => th.id === id ? { ...th, resolved } : th))
    if (sbRef.current) await sbRef.current.from('thoughts').update({ resolved }).eq('id', id)
  }
  async function deleteThought(id: string) {
    setThoughts(p => p.filter(th => th.id !== id))
    if (sbRef.current) await sbRef.current.from('thoughts').delete().eq('id', id)
  }

  return (
    <>
      <style>{`@keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }`}</style>
      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main">

          {/* Header */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>self</div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
              {getGreeting()}, <em style={{ color: 'var(--mauve)' }}>how are you?</em>
            </div>
          </div>

          {/* Loading skeleton */}
          {!loaded && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <SkeletonCard><Skeleton height={80} /></SkeletonCard>
              <SkeletonCard><Skeleton height={48} /></SkeletonCard>
              <SkeletonCard><Skeleton height={120} /></SkeletonCard>
            </div>
          )}

          {loaded && <>
          {/* ── Daily check-in — first because it's the primary action ── */}
          <SectionHeader title="today's check-in" />
          {todayCI ? (
            <div style={{ background: MOOD_CARD_BG[todayCI.mood], backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.6px', textTransform: 'uppercase', background: MOOD_STYLE[todayCI.mood].bg, color: MOOD_STYLE[todayCI.mood].color, padding: '2px 8px', borderRadius: 6 }}>
                    {todayCI.mood}
                  </span>
                  <div style={{ display: 'flex', gap: 2 }}>
                    {[1,2,3,4,5].map(n => (
                      <div key={n} style={{ width: 6, height: 6, borderRadius: '50%', background: n <= todayCI.energy ? 'var(--rose)' : 'rgba(196,120,128,0.15)' }} />
                    ))}
                  </div>
                  <span style={{ fontSize: 10, color: 'var(--soft)' }}>{SLEEP_LABELS[todayCI.sleep]} sleep</span>
                  {todayCI.bodyFeel && (
                    <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: todayCI.bodyFeel === 'tense' ? 'var(--rose)' : todayCI.bodyFeel === 'relaxed' ? 'var(--sage-d)' : 'var(--soft)', opacity: 0.85 }}>
                      {todayCI.bodyFeelAfter ? `${todayCI.bodyFeel} → ${todayCI.bodyFeelAfter}` : todayCI.bodyFeel} body
                    </span>
                  )}
                </div>
                <button onClick={openCheckIn} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
              </div>

              {todayCI.gratitudes.length > 0 && (
                <div style={{ marginBottom: todayCI.note ? 10 : 0 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>grateful for</div>
                  {todayCI.gratitudes.map((g, i) => (
                    <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginBottom: 3 }}>
                      <div style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--sage-d)', flexShrink: 0, marginTop: 7, opacity: 0.7 }} />
                      <span style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.4 }}>{g}</span>
                    </div>
                  ))}
                </div>
              )}

              {todayCI.highlight && (
                <div style={{ marginBottom: todayCI.note ? 10 : 0, borderTop: todayCI.gratitudes.length > 0 ? '1px solid rgba(196,120,128,0.1)' : 'none', paddingTop: todayCI.gratitudes.length > 0 ? 10 : 0 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 4 }}>highlight</div>
                  <p style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.4, margin: 0 }}>{todayCI.highlight}</p>
                </div>
              )}

              {todayCI.note && (
                <p style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.55, fontStyle: 'italic', margin: 0, borderTop: (todayCI.gratitudes.length > 0 || todayCI.highlight) ? '1px solid rgba(196,120,128,0.1)' : 'none', paddingTop: (todayCI.gratitudes.length > 0 || todayCI.highlight) ? 10 : 0 }}>
                  {todayCI.note}
                </p>
              )}
            </div>
          ) : (
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '22px 18px', marginBottom: 10, textAlign: 'center' }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: '0 0 14px', lineHeight: 1.5 }}>
                you haven&apos;t checked in yet today
              </p>
              <button onClick={openCheckIn} style={{ padding: '10px 24px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                start check-in
              </button>
            </div>
          )}

          {/* ── Evening reflection ── */}
          <SectionHeader
            title="evening reflection"
            action={todayER ? (
              <button onClick={openEveningReflection} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
            ) : null}
          />
          {todayER ? (
            <div style={{ background: 'linear-gradient(135deg, rgba(138,88,104,0.07), rgba(168,184,208,0.06))', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>what went well</div>
                  <p style={{ fontSize: 13, color: 'var(--plum)', margin: 0, lineHeight: 1.5 }}>{todayER.wentWell || '—'}</p>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>could be better</div>
                  <p style={{ fontSize: 13, color: 'var(--plum)', margin: 0, lineHeight: 1.5 }}>{todayER.improve || '—'}</p>
                </div>
                {todayER.gratitudes.length > 0 && (
                  <div>
                    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>grateful for</div>
                    {todayER.gratitudes.map((g, i) => (
                      <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginBottom: 3 }}>
                        <div style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--mauve)', flexShrink: 0, marginTop: 7, opacity: 0.6 }} />
                        <span style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.4 }}>{g}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', borderRadius: 20, padding: '22px 18px', marginBottom: 10, textAlign: 'center' }}>
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', margin: '0 0 14px', lineHeight: 1.5 }}>
                take a moment to close out the day
              </p>
              <button onClick={openEveningReflection} style={{ padding: '10px 24px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, rgba(138,88,104,0.2), rgba(168,184,208,0.2))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                reflect on today
              </button>
            </div>
          )}

          {/* ── 7-day mood strip — context for the check-in ── */}
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '14px 18px', marginBottom: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 14 }}>this week</div>
            {/* Connecting line + dots rendered together in SVG for precise alignment */}
            <svg viewBox="0 0 280 54" width="100%" style={{ display: 'block', overflow: 'visible', maxWidth: 400 }}>
              {(() => {
                const R    = 14
                const STEP = (280 - R * 2) / 6  // inset so first/last circles stay within viewBox
                const CY   = 18
                const dots = last7.map((date, i) => {
                  const ci = ciByDate[date]
                  const ms = ci ? MOOD_STYLE[ci.mood] : null
                  return { x: R + i * STEP, ms, isToday: date === t, letter: getDayLetter(date) }
                })
                // Connecting line segments between filled dots
                const segments: { x1:number; y1:number; x2:number; y2:number; color:string }[] = []
                for (let i = 0; i < dots.length - 1; i++) {
                  if (dots[i].ms && dots[i+1].ms) {
                    segments.push({ x1: dots[i].x, y1: CY, x2: dots[i+1].x, y2: CY, color: dots[i].ms!.color })
                  }
                }
                return (
                  <>
                    {segments.map((s, i) => (
                      <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
                        stroke={s.color} strokeWidth="1.5" opacity="0.3" />
                    ))}
                    {dots.map(({ x, ms, isToday, letter }, i) => (
                      <g key={i}>
                        <circle cx={x} cy={CY} r="14"
                          fill={ms ? ms.bg : 'rgba(196,120,128,0.07)'}
                          stroke={isToday ? (ms?.color ?? 'rgba(196,120,128,0.3)') : 'transparent'}
                          strokeWidth="2" />
                        {ms && <circle cx={x} cy={CY} r="5" fill={ms.color} opacity="0.85" />}
                        <text x={x} y="46" textAnchor="middle" dominantBaseline="middle"
                          fontSize="9" fontFamily="DM Sans, sans-serif"
                          fontWeight={isToday ? '700' : '500'}
                          fill={isToday ? 'var(--rose)' : 'var(--soft)'}>
                          {letter}
                        </text>
                      </g>
                    ))}
                  </>
                )
              })()}
            </svg>
          </div>

          {/* ── Today at a glance ── */}
          {snapshot && (
            <>
              <SectionHeader title="today at a glance" />
              <div style={{ background: 'linear-gradient(135deg, rgba(168,187,160,0.1), rgba(168,184,208,0.08))', border: 'none', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                  {snapshot.habitsTotal > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                      <HabitRing done={snapshot.habitsDone} total={snapshot.habitsTotal} />
                      <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>habits</span>
                    </div>
                  )}
                  {snapshot.tasksDone > 0 && (
                    <div>
                      <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, color: 'var(--plum)', fontWeight: 400, lineHeight: 1 }}>{snapshot.tasksDone}</div>
                      <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, marginTop: 3 }}>tasks done</div>
                    </div>
                  )}
                  {snapshot.winsThisWeek > 0 && (
                    <div>
                      <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, color: 'var(--sage-d)', fontWeight: 400, lineHeight: 1 }}>{snapshot.winsThisWeek}</div>
                      <div style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500, marginTop: 3 }}>wins this week</div>
                    </div>
                  )}
                </div>
                {snapshot.activeIntention && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(196,120,128,0.1)' }}>
                    <span style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 500 }}>intention — </span>
                    <span style={{ fontSize: 13, color: 'var(--mauve)', fontStyle: 'italic', fontFamily: 'Cormorant Garamond, serif' }}>{snapshot.activeIntention}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ── Wheel of life — big picture before daily mental clutter ── */}
          <SectionHeader
            title="wheel of life"
            action={
              <Link href="/self/trends" style={{ fontSize: 10, color: 'var(--soft)', fontWeight: 600, letterSpacing: '0.4px', textDecoration: 'none', borderBottom: '1px solid var(--line)', paddingBottom: 1, fontFamily: 'DM Sans, sans-serif' }}>
                trends →
              </Link>
            }
          />
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
            {latestWheel ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <WheelChart scores={latestWheel.scores} size={220} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(196,120,128,0.08)' }}>
                  <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.7 }}>
                    avg <strong style={{ color: 'var(--mauve)', opacity: 1 }}>{wheelAverage(latestWheel.scores)}</strong> · {latestWheel.date}
                  </span>
                  <button onClick={() => setWheelCheckinOpen(true)} style={{ padding: '5px 12px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                    update ✦
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 0 4px' }}>
                <WheelChart scores={DEFAULT_WHEEL_SCORES} size={200} />
                <button onClick={() => setWheelCheckinOpen(true)} style={{ marginTop: 16, padding: '10px 24px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  begin check-in
                </button>
              </div>
            )}
          </div>

          {/* ── Brain dump — daily mental clearing before thought parking ── */}
          <SectionHeader title="brain dump" />
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '14px 16px', marginBottom: 10 }}>
            {brainDumpEditing ? (
              <>
                <textarea
                  autoFocus
                  value={brainDumpDraft}
                  onChange={e => setBrainDumpDraft(e.target.value)}
                  placeholder="everything in your head right now — worries, to-dos, feelings, random thoughts. get it all out."
                  autoCapitalize="none" enterKeyHint="done"
                  rows={5}
                  style={{ width: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 16, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', lineHeight: 1.6, boxSizing: 'border-box' } as React.CSSProperties}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(196,120,128,0.08)' }}>
                  <span style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.5 }}>private. just for you.</span>
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button onClick={() => { setBrainDumpEditing(false); setBrainDumpDraft(todayBrainDump) }} style={{ padding: '5px 11px', borderRadius: 9, border: 'none', background: 'rgba(196,120,128,0.08)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
                    <button onClick={saveBrainDump} style={{ padding: '5px 11px', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>save</button>
                  </div>
                </div>
              </>
            ) : todayBrainDump ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <p style={{ fontSize: 13, color: 'var(--plum)', lineHeight: 1.6, margin: 0, flex: 1 }}>{todayBrainDump}</p>
                  <button onClick={() => { setBrainDumpDraft(todayBrainDump); setBrainDumpEditing(true) }} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => { setBrainDumpDraft(''); setBrainDumpEditing(true) }} style={{ width: '100%', padding: 9, borderRadius: 10, border: '1.5px dashed rgba(196,120,128,0.18)', background: 'transparent', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 500, color: 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px' }}>
                + write your thoughts for today
              </button>
            )}
          </div>

          {/* ── Thought parking ── */}
          <SectionHeader
            title="thought parking"
            action={
              <button onClick={() => setEditingThoughts(e => !e)} style={{ background: editingThoughts ? 'rgba(196,120,128,0.08)' : 'none', border: `1px solid ${editingThoughts ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editingThoughts ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>
                {editingThoughts ? 'done' : 'edit'}
              </button>
            }
          />
          <div style={{ background: 'var(--glass)', backdropFilter: 'blur(12px)', border: 'none', borderRadius: 20, padding: '14px 16px', marginBottom: 10 }}>
            <p style={{ fontSize: 11, color: 'var(--soft)', margin: '0 0 10px', lineHeight: 1.5, fontStyle: 'italic', opacity: 0.8 }}>
              park anxious or looping thoughts here — getting them out of your head is enough.
            </p>

            {activeThoughts.length === 0 && resolvedThoughts.length === 0 && (
              <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', padding: '2px 0 4px', opacity: 0.6 }}>nothing parked yet</p>
            )}

            {activeThoughts.map(th => (
              <div key={th.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', borderBottom: '1px solid rgba(196,120,128,0.06)' }}>
                <button
                  onClick={() => toggleResolved(th.id)}
                  style={{ width: 16, height: 16, borderRadius: 5, flexShrink: 0, marginTop: 2, border: '1.5px solid rgba(196,120,128,0.3)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}
                />
                <span style={{ fontSize: 13, color: 'var(--plum)', flex: 1, lineHeight: 1.45 }}>{th.text}</span>
                {editingThoughts && (
                  <button onClick={() => deleteThought(th.id)} style={{ background: 'none', border: 'none', color: 'rgba(196,120,128,0.4)', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                )}
              </div>
            ))}

            {resolvedThoughts.length > 0 && resolvedThoughts.map(th => (
              <div key={th.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0', opacity: 0.4 }}>
                <button onClick={() => toggleResolved(th.id)} style={{ width: 16, height: 16, borderRadius: 5, flexShrink: 0, marginTop: 2, border: 'none', background: 'var(--sage-d)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </button>
                <span style={{ fontSize: 12, color: 'var(--soft)', flex: 1, lineHeight: 1.45, textDecoration: 'line-through', textDecorationColor: 'var(--soft)' }}>{th.text}</span>
                {editingThoughts && (
                  <button onClick={() => deleteThought(th.id)} style={{ background: 'none', border: 'none', color: 'rgba(196,120,128,0.4)', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                )}
              </div>
            ))}

            {addingThought ? (
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <input
                  autoFocus
                  value={newThought}
                  onChange={e => setNewThought(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addThought(); if (e.key === 'Escape') { setAddingThought(false); setNewThought('') } }}
                  placeholder="what's on your mind..."
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done"
                  style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(196,120,128,0.2)', borderRadius: 10, padding: '7px 11px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif' }}
                />
                <button onClick={addThought} style={{ padding: '7px 12px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>park</button>
                <button onClick={() => { setAddingThought(false); setNewThought('') }} style={{ padding: '7px 9px', borderRadius: 10, border: 'none', background: 'rgba(196,120,128,0.08)', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>✕</button>
              </div>
            ) : (
              <button onClick={() => setAddingThought(true)} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', padding: '8px 0', fontFamily: 'DM Sans, sans-serif', marginTop: 4 }}>
                <span style={{ fontSize: 15, lineHeight: 1, color: 'rgba(196,120,128,0.5)' }}>+</span> park a thought
              </button>
            )}
          </div>

          {/* ── Box breathing ── */}
          <SectionHeader title="when you need to calm down" />
          <BreathingCard />

          </>}

        </main>
        <BottomNav />
      </div>

      {/* ── Check-in modal ── */}
      {modal === 'check-in' && (
        <BodyScanCheckIn
          todayCI={!!todayCI}
          ciMood={ciMood} setCiMood={setCiMood}
          ciEnergy={ciEnergy} setCiEnergy={setCiEnergy}
          ciSleep={ciSleep} setCiSleep={setCiSleep}
          ciGratitudes={ciGratitudes} setCiGratitudes={setCiGratitudes}
          ciNote={ciNote} setCiNote={setCiNote}
          ciBodyFeel={ciBodyFeel} setCiBodyFeel={setCiBodyFeel}
          ciBodyLocations={ciBodyLocations} setCiBodyLocations={setCiBodyLocations}
          ciBodyFeelAfter={ciBodyFeelAfter} setCiBodyFeelAfter={setCiBodyFeelAfter}
          ciHighlight={ciHighlight} setCiHighlight={setCiHighlight}
          onClose={() => setModal(null)}
          onSave={saveCheckIn}
        />
      )}

      {/* ── Evening reflection modal ── */}
      {modal === 'evening' && (
        <BottomModal title={todayER ? 'edit reflection' : 'evening reflection'} onClose={() => setModal(null)} onSave={saveEveningReflection}>
          <ModalField label="what went well today?">
            <textarea
              value={erWentWell}
              onChange={e => setErWentWell(e.target.value)}
              placeholder="something you're proud of, a good moment, progress made..."
              autoFocus autoCapitalize="sentences" enterKeyHint="next"
              rows={3}
              style={{ width: '100%', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', resize: 'none', lineHeight: 1.5, boxSizing: 'border-box' } as React.CSSProperties}
            />
          </ModalField>
          <ModalField label="what could have gone better?">
            <textarea
              value={erImprove}
              onChange={e => setErImprove(e.target.value)}
              placeholder="no judgement — just honest reflection..."
              autoCapitalize="sentences" enterKeyHint="next"
              rows={3}
              style={{ width: '100%', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', resize: 'none', lineHeight: 1.5, boxSizing: 'border-box' } as React.CSSProperties}
            />
          </ModalField>
          <ModalField label="3 things you're grateful for">
            {erGratitudes.map((g, i) => (
              <input
                key={i}
                value={g}
                onChange={e => { const next = [...erGratitudes]; next[i] = e.target.value; setErGratitudes(next) }}
                placeholder={`grateful for ${i + 1}...`}
                autoCapitalize="sentences" enterKeyHint={i < 2 ? 'next' : 'done'}
                style={{ ...{ width: '100%', background: 'var(--field)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 16, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box', WebkitAppearance: 'none', appearance: 'none' }, marginBottom: i < 2 ? 8 : 0 } as React.CSSProperties}
              />
            ))}
          </ModalField>
        </BottomModal>
      )}

      {/* ── Wheel guided check-in overlay ── */}
      {wheelCheckinOpen && (
        <WheelCheckinFlow
          initialScores={latestWheel?.scores ?? DEFAULT_WHEEL_SCORES}
          initialNotes={(latestWheel?.notes as Record<WheelArea, string>) ?? BLANK_NOTES()}
          onComplete={handleWheelComplete}
          onCancel={() => setWheelCheckinOpen(false)}
        />
      )}
      <Toast message={toast} />
    </>
  )
}
