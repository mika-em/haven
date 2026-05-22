'use client'

import { useEffect, useRef, useState } from 'react'

interface BreathPhase { label: string; dur: number; expand: boolean }
export interface BreathPattern { id: string; useCase: string; label: string; tagline: string; note: string; phases: BreathPhase[] }

export const BREATH_PATTERNS: BreathPattern[] = [
  {
    id: 'box',
    useCase: 'focus & calm',
    label: 'box breathing',
    tagline: '4 · 4 · 4 · 4',
    note: 'balances the nervous system',
    phases: [
      { label: 'inhale', dur: 4, expand: true  },
      { label: 'hold',   dur: 4, expand: true  },
      { label: 'exhale', dur: 4, expand: false },
      { label: 'hold',   dur: 4, expand: false },
    ],
  },
  {
    id: 'energise',
    useCase: 'boost energy',
    label: 'energising breath',
    tagline: '4 · 2 · 2',
    note: 'wakes you up — inhale longer than exhale',
    phases: [
      { label: 'inhale', dur: 4, expand: true  },
      { label: 'hold',   dur: 2, expand: true  },
      { label: 'exhale', dur: 2, expand: false },
    ],
  },
  {
    id: '478',
    useCase: 'ease anxiety',
    label: '4-7-8',
    tagline: '4 · 7 · 8',
    note: 'calms anxiety quickly',
    phases: [
      { label: 'inhale', dur: 4, expand: true  },
      { label: 'hold',   dur: 7, expand: true  },
      { label: 'exhale', dur: 8, expand: false },
    ],
  },
  {
    id: 'sigh',
    useCase: 'instant relief',
    label: 'physiological sigh',
    tagline: 'inhale · sniff · long exhale',
    note: 'fastest stress relief',
    phases: [
      { label: 'inhale', dur: 4, expand: true  },
      { label: 'sniff',  dur: 1, expand: true  },
      { label: 'exhale', dur: 8, expand: false },
    ],
  },
  {
    id: 'belly',
    useCase: 'gentle reset',
    label: 'belly breathing',
    tagline: '4 · 6',
    note: 'gentle daily reset',
    phases: [
      { label: 'inhale', dur: 4, expand: true  },
      { label: 'exhale', dur: 6, expand: false },
    ],
  },
]

export default function BreathingCard({ initialPattern }: { initialPattern?: string }) {
  const [patternIdx, setPatternIdx] = useState(() => {
    if (!initialPattern) return 0
    const i = BREATH_PATTERNS.findIndex(p => p.id === initialPattern)
    return i >= 0 ? i : 0
  })
  const [running,    setRunning]    = useState(false)
  const [expand,     setExpand]     = useState(false)
  const [phaseLabel, setPhaseLabel] = useState('')
  const [count,      setCount]      = useState(0)
  const runningRef = useRef(false)
  const timerRef   = useRef<ReturnType<typeof setTimeout> | null>(null)
  const patternRef = useRef(BREATH_PATTERNS[patternIdx])

  function clearTimer() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
  }

  function stop() {
    runningRef.current = false; clearTimer()
    setRunning(false); setExpand(false); setPhaseLabel(''); setCount(0)
  }

  function runPhase(idx: number) {
    if (!runningRef.current) return
    const phases = patternRef.current.phases
    const ph = phases[idx]
    setExpand(ph.expand); setPhaseLabel(ph.label)
    let c = ph.dur; setCount(c)
    const tick = () => {
      if (!runningRef.current) return
      c--
      if (c > 0) { setCount(c); timerRef.current = setTimeout(tick, 1000) }
      else { timerRef.current = setTimeout(() => runPhase((idx + 1) % phases.length), 200) }
    }
    timerRef.current = setTimeout(tick, 1000)
  }

  function toggle() {
    if (running) { stop(); return }
    patternRef.current = BREATH_PATTERNS[patternIdx]
    runningRef.current = true; setRunning(true); runPhase(0)
  }

  function selectPattern(i: number) {
    if (running) stop()
    setPatternIdx(i)
  }

  useEffect(() => () => clearTimer(), [])

  const pattern  = BREATH_PATTERNS[patternIdx]
  const transDur = `${pattern.phases[0].dur}s`

  return (
    <div style={{ background: 'var(--glass)', borderRadius: 20, padding: '18px 18px 20px', marginBottom: 10 }}>
      {/* Pattern picker */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 18, overflowX: 'auto', paddingBottom: 2 }}>
        {BREATH_PATTERNS.map((p, i) => (
          <button key={p.id} onClick={() => selectPattern(i)} style={{
            flexShrink: 0, padding: '7px 12px', borderRadius: 10,
            border: `1.5px solid ${i === patternIdx ? 'var(--rose)' : 'var(--line)'}`,
            background: i === patternIdx ? 'rgba(var(--bc),0.35)' : 'var(--field)',
            cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s',
            textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 1,
          }}>
            <span style={{ fontSize: 11, fontWeight: i === patternIdx ? 700 : 600, color: i === patternIdx ? 'var(--plum)' : 'var(--soft)', whiteSpace: 'nowrap' }}>{p.useCase}</span>
            <span style={{ fontSize: 9, fontWeight: 400, color: i === patternIdx ? 'var(--mauve)' : 'rgba(var(--mc),0.4)', whiteSpace: 'nowrap' }}>{p.label}</span>
          </button>
        ))}
      </div>

      {/* Orb */}
      <div style={{ textAlign: 'center' }}>
        <div style={{
          width: 76, height: 76, borderRadius: '50%', margin: '20px auto 40px',
          border: `1.5px solid ${expand ? 'rgba(var(--rc),0.35)' : 'rgba(var(--rc),0.22)'}`,
          background: expand ? 'rgba(var(--bc),0.22)' : 'transparent',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
          transform: expand ? 'scale(1.5)' : 'scale(1)', transition: running ? `all ${transDur} ease-in-out` : 'none',
        }}>
          <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke={expand ? 'var(--rose)' : 'var(--mauve)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ transition: running ? `stroke ${transDur} ease` : 'none' }}>
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
          </svg>
          {running && count > 0 && (
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--mauve)', lineHeight: 1 }}>{count}</span>
          )}
        </div>

        <div style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 4, minHeight: 16 }}>{running ? phaseLabel : ''}</div>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--mauve)', lineHeight: 1.8, marginBottom: 2 }}>
          {pattern.tagline}
        </p>
        <p style={{ fontSize: 10, color: 'var(--soft)', marginBottom: 14 }}>{pattern.note}</p>
        <button onClick={toggle} style={{ padding: '9px 22px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, rgba(var(--bc),0.6), rgba(var(--pc),0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>
          {running ? 'stop' : 'start'}
        </button>
      </div>
    </div>
  )
}
