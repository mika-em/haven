'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { HAPTIC } from '@/lib/haptic'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import type { Card } from '@/lib/schedule'

const TODAY = localDateStr()

type Phase = 'idle' | 'running' | 'paused'
interface Section { id: string; cards: Card[] }

function FocusPageInner() {
  const router = useRouter()
  const params = useSearchParams()

  const initTask   = params.get('task') ?? ''
  const initDurMin = Math.max(1, Math.min(180, parseInt(params.get('dur') ?? '25', 10)))
  const initCardId = params.get('cardId') ?? ''

  const [task,        setTask]        = useState(initTask)
  const [editingTask, setEditingTask] = useState(false)
  const [taskDraft,   setTaskDraft]   = useState(initTask)

  const [totalSecs,  setTotalSecs]  = useState(initDurMin * 60)
  const [remaining,  setRemaining]  = useState(initDurMin * 60)
  const [phase,      setPhase]      = useState<Phase>('idle')

  const [sessionCount,    setSessionCount]    = useState(1)
  const [showNudge,       setShowNudge]       = useState(false)
  const [durPicker,       setDurPicker]       = useState(false)
  const [completionFlash, setCompletionFlash] = useState(false)
  const [showChoice,      setShowChoice]      = useState(false)
  const [nextCard,        setNextCard]        = useState<Card | null>(null)

  const intervalRef      = useRef<ReturnType<typeof setInterval> | null>(null)
  const remainingRef     = useRef(initDurMin * 60)
  const activeCardIdRef  = useRef(initCardId)
  const nudgeShownRef    = useRef(false)
  const sbRef            = useRef<ReturnType<typeof tryCreateClient>>(null)
  const userIdRef        = useRef<string | null>(null)
  const sectionsRef      = useRef<Section[]>([])

  // Load today's schedule for "keep going" chaining
  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return
      sbRef.current   = sb
      userIdRef.current = user.id
      const { data } = await sb
        .from('schedules')
        .select('sections')
        .eq('user_id', user.id)
        .eq('date', TODAY)
        .maybeSingle()
      if (data?.sections) sectionsRef.current = data.sections as Section[]
    }
    boot()
  }, [])

  // Idle nudge: 30 s after load, show once, fades out after 5 s
  useEffect(() => {
    if (phase !== 'idle' || nudgeShownRef.current) return
    const t = setTimeout(() => {
      if (nudgeShownRef.current) return
      nudgeShownRef.current = true
      setShowNudge(true)
      setTimeout(() => setShowNudge(false), 5000)
    }, 30_000)
    return () => clearTimeout(t)
  }, [phase])

  function clearTick() {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null }
  }

  async function markCardDone(cardId: string) {
    if (!cardId || !sbRef.current || !userIdRef.current) return
    const sb  = sbRef.current
    const uid = userIdRef.current
    const { data } = await sb
      .from('schedules')
      .select('sections')
      .eq('user_id', uid)
      .eq('date', TODAY)
      .maybeSingle()
    if (!data?.sections) return
    const updated = (data.sections as Section[]).map(s => ({
      ...s,
      cards: (s.cards as Card[]).map(c => c.id === cardId ? { ...c, done: true } : c),
    }))
    sectionsRef.current = updated
    await sb.from('schedules').upsert(
      { user_id: uid, date: TODAY, sections: updated },
      { onConflict: 'user_id,date' }
    )
  }

  function findNextCard(completedId: string): Card | null {
    const main = sectionsRef.current.find(s => s.id === 'main')
    if (!main) return null
    const cards = main.cards as Card[]
    const idx   = cards.findIndex(c => c.id === completedId)
    const after = idx >= 0
      ? cards.slice(idx + 1).find(c => !c.done && c.id !== completedId)
      : undefined
    return after ?? cards.find(c => !c.done && c.id !== completedId) ?? null
  }

  function handleComplete() {
    HAPTIC.milestone()
    const cid = activeCardIdRef.current
    if (cid) markCardDone(cid)
    setNextCard(findNextCard(cid))
    setCompletionFlash(true)
    setTimeout(() => {
      setCompletionFlash(false)
      setShowChoice(true)
    }, 1500)
  }

  function tick() {
    const next = remainingRef.current - 1
    if (next <= 0) {
      remainingRef.current = 0
      setRemaining(0)
      clearTick()
      handleComplete()
    } else {
      remainingRef.current = next
      setRemaining(next)
    }
  }

  function start() {
    HAPTIC.medium()
    nudgeShownRef.current = true
    setShowNudge(false)
    setPhase('running')
    clearTick()
    intervalRef.current = setInterval(tick, 1000)
  }

  function pause() {
    clearTick()
    setPhase('paused')
  }

  function done() {
    clearTick()
    handleComplete()
  }

  function applyDuration(mins: number) {
    clearTick()
    const secs = mins * 60
    remainingRef.current = secs
    setTotalSecs(secs)
    setRemaining(secs)
    setPhase('idle')
    setDurPicker(false)
    nudgeShownRef.current = false
  }

  function keepGoing() {
    if (!nextCard) { router.push('/today'); return }
    const dur  = nextCard.dur > 0 ? nextCard.dur : 25
    const secs = dur * 60
    remainingRef.current     = secs
    activeCardIdRef.current  = nextCard.id
    nudgeShownRef.current    = false
    setTask(nextCard.label)
    setTaskDraft(nextCard.label)
    setEditingTask(false)
    setTotalSecs(secs)
    setRemaining(secs)
    setPhase('idle')
    setNextCard(null)
    setCompletionFlash(false)
    setShowChoice(false)
    setSessionCount(c => c + 1)
  }

  useEffect(() => () => clearTick(), [])

  // SVG ring geometry
  const SIZE = 240, CX = 120, CY = 120, R = 96
  const CIRC       = 2 * Math.PI * R
  const progress   = totalSecs > 0 ? (totalSecs - remaining) / totalSecs : 0
  const dashOffset = CIRC * (1 - progress)

  const dMins = Math.floor(remaining / 60)
  const dSecs = remaining % 60
  const timeStr = `${dMins}:${String(dSecs).padStart(2, '0')}`

  const baseStyle: React.CSSProperties = {
    position: 'fixed', inset: 0,
    background: 'var(--cream)',
    zIndex: 100,
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
  }

  // ── Completion flash ────────────────────────────────────────────────────────
  if (completionFlash) {
    return (
      <div style={{ ...baseStyle, gap: 10, animation: 'focusFadeIn 0.35s ease both' }}>
        <style>{`@keyframes focusFadeIn { from { opacity: 0 } to { opacity: 1 } }`}</style>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', margin: 0, textAlign: 'center', padding: '0 32px', lineHeight: 1.3 }}>
          {task || 'session'}
        </p>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 22, color: 'var(--gold)', margin: 0, letterSpacing: '3px' }}>
          done ✦
        </p>
      </div>
    )
  }

  // ── Choice screen ───────────────────────────────────────────────────────────
  if (showChoice) {
    return (
      <div style={{ ...baseStyle, padding: '0 32px', animation: 'focusFadeIn 0.45s ease both' }}>
        <style>{`@keyframes focusFadeIn { from { opacity: 0 } to { opacity: 1 } }`}</style>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 22, color: 'var(--mauve)', textAlign: 'center', margin: '0 0 10px', lineHeight: 1.4 }}>
          {task || 'session'} &mdash; done
        </p>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 18, color: 'var(--gold)', margin: '0 0 32px', letterSpacing: '2px' }}>
          ✦
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%', maxWidth: 300 }}>
          {nextCard && (
            <button onClick={keepGoing} style={{ padding: '15px 24px', borderRadius: 18, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>
              keep going &rarr;
            </button>
          )}
          <button onClick={() => router.push('/today')} style={{ padding: '14px 24px', borderRadius: 18, border: '1.5px solid rgba(var(--rc),0.22)', background: 'transparent', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 15, cursor: 'pointer' }}>
            back to today
          </button>
        </div>
        {nextCard && (
          <p style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.5, marginTop: 18, textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>
            up next: {nextCard.label}
          </p>
        )}
      </div>
    )
  }

  // ── Main focus UI ───────────────────────────────────────────────────────────
  return (
    <div style={{ ...baseStyle, padding: '0 24px 40px', animation: 'focusFadeIn 0.38s ease both' }}>
      <style>{`
        @keyframes focusFadeIn  { from { opacity: 0; transform: translateY(7px) } to { opacity: 1 } }
        @keyframes focusNudge   { 0% { opacity: 0 } 15% { opacity: 0.65 } 80% { opacity: 0.65 } 100% { opacity: 0 } }
        @keyframes durPickerIn  { from { opacity: 0; transform: translateY(4px) } to { opacity: 1 } }
      `}</style>

      {/* Back */}
      <button
        onClick={() => router.push('/today')}
        style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 18px)', left: 20, background: 'none', border: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer', opacity: 0.5, padding: '6px 8px', letterSpacing: '0.2px' }}
      >
        &larr; back
      </button>

      {/* Session label */}
      <div style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 22px)', left: 0, right: 0, textAlign: 'center', fontSize: 10, fontWeight: 600, letterSpacing: '2px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.45, fontFamily: 'DM Sans, sans-serif' }}>
        session {sessionCount}
      </div>

      {/* Task name — tappable to edit */}
      <div style={{ marginBottom: 36, textAlign: 'center', width: '100%', maxWidth: 320 }}>
        {editingTask ? (
          <input
            autoFocus
            value={taskDraft}
            onChange={e => setTaskDraft(e.target.value)}
            onBlur={() => { setTask(taskDraft.trim() || task); setEditingTask(false) }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            placeholder="what are you focusing on?"
            autoCapitalize="none"
            style={{
              width: '100%', background: 'rgba(var(--rc),0.06)',
              border: '1px solid rgba(var(--rc),0.2)', borderRadius: 14,
              padding: '12px 16px', textAlign: 'center', color: 'var(--plum)',
              outline: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
              fontSize: 22, boxSizing: 'border-box',
              WebkitAppearance: 'none', appearance: 'none',
            } as React.CSSProperties}
          />
        ) : (
          <button
            onClick={() => { setTaskDraft(task); setEditingTask(true) }}
            style={{ background: 'none', border: 'none', cursor: 'text', padding: '4px 0', width: '100%' }}
          >
            <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: task ? 28 : 20, fontWeight: 400, color: task ? 'var(--plum)' : 'rgba(var(--mc),0.3)', margin: 0, lineHeight: 1.3, textAlign: 'center' }}>
              {task || 'tap to name your session'}
            </h1>
          </button>
        )}
      </div>

      {/* Circular countdown ring */}
      <div style={{ position: 'relative', width: SIZE, height: SIZE, marginBottom: 36 }}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={CX} cy={CY} r={R} fill="none" stroke="rgba(var(--rc),0.09)" strokeWidth={10} />
          <circle
            cx={CX} cy={CY} r={R} fill="none" stroke="var(--rose)" strokeWidth={10}
            strokeDasharray={CIRC} strokeDashoffset={dashOffset} strokeLinecap="round"
            style={{ transition: phase === 'running' ? 'stroke-dashoffset 1s linear' : 'none' }}
          />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 52, fontWeight: 300, color: 'var(--plum)', letterSpacing: '-2px', lineHeight: 1 }}>
            {timeStr}
          </span>
          <span style={{ fontSize: 9, color: 'var(--soft)', marginTop: 6, fontWeight: 600, letterSpacing: '2px', textTransform: 'uppercase', opacity: 0.4, fontFamily: 'DM Sans, sans-serif' }}>
            {phase === 'idle' ? 'ready' : phase === 'paused' ? 'paused' : 'focus'}
          </span>
        </div>
      </div>

      {/* Timer controls — start / pause+done / resume+done */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 28, alignItems: 'center' }}>
        {phase === 'idle' && (
          <button
            onClick={start}
            style={{ padding: '14px 48px', borderRadius: 18, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 16, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.3px' }}
          >
            start
          </button>
        )}
        {phase === 'running' && (
          <>
            <button onClick={pause} style={{ padding: '13px 30px', borderRadius: 18, border: 'none', background: 'rgba(var(--rc),0.10)', color: 'var(--rose)', fontFamily: 'DM Sans, sans-serif', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
              pause
            </button>
            <button onClick={done} style={{ padding: '13px 30px', borderRadius: 18, border: '1.5px solid rgba(var(--rc),0.18)', background: 'transparent', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 15, fontWeight: 500, cursor: 'pointer' }}>
              done
            </button>
          </>
        )}
        {phase === 'paused' && (
          <>
            <button onClick={start} style={{ padding: '13px 30px', borderRadius: 18, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
              resume
            </button>
            <button onClick={done} style={{ padding: '13px 30px', borderRadius: 18, border: '1.5px solid rgba(var(--rc),0.18)', background: 'transparent', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 15, fontWeight: 500, cursor: 'pointer' }}>
              done
            </button>
          </>
        )}
      </div>

      {/* Shorter session */}
      <div style={{ minHeight: 48, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        {durPicker ? (
          <div style={{ display: 'flex', gap: 10, animation: 'durPickerIn 0.2s ease both' }}>
            {[25, 15, 10].map(m => (
              <button
                key={m}
                onClick={() => applyDuration(m)}
                style={{
                  padding: '10px 18px', borderRadius: 14,
                  border: `1.5px solid ${totalSecs === m * 60 ? 'var(--rose)' : 'rgba(var(--rc),0.2)'}`,
                  background: totalSecs === m * 60 ? 'rgba(var(--rc),0.08)' : 'transparent',
                  color: totalSecs === m * 60 ? 'var(--rose)' : 'var(--soft)',
                  fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer',
                  fontWeight: totalSecs === m * 60 ? 600 : 400, transition: 'all 0.15s',
                }}
              >
                {m} min
              </button>
            ))}
          </div>
        ) : (
          <button
            onClick={() => setDurPicker(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, opacity: 0.45, padding: '8px 16px', letterSpacing: '0.2px' }}
          >
            shorter session
          </button>
        )}
      </div>

      {/* Idle nudge — appears once after 30 s, fades out after 5 s */}
      {showNudge && (
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--soft)', textAlign: 'center', margin: '14px 0 0', opacity: 0, animation: 'focusNudge 5.5s ease both', pointerEvents: 'none', lineHeight: 1.5 }}>
          even 10 minutes counts. just start.
        </p>
      )}
    </div>
  )
}

export default function FocusPage() {
  return (
    <Suspense>
      <FocusPageInner />
    </Suspense>
  )
}
