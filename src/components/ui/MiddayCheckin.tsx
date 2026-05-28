'use client'

import { useState, useEffect, useCallback } from 'react'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import { FullScreenFlow, type FlowStep } from '@/components/ui/FullScreenFlow'

const TODAY = localDateStr()

interface MiddayEntry {
  id: string
  submitted_at: string
  energy_level: number | null
  mood: string | null
  priority_1_status: string | null
  priority_2_status: string | null
  priority_3_status: string | null
  intention_alignment: string | null
  micro_win: string | null
  body_check: string[] | null
  afternoon_intention: string | null
  parked_thought: string | null
}

interface Props {
  userId: string
  intention: string
  priorities: { text: string; done: boolean }[]
  onClose: () => void
}

const MOODS = ['calm', 'hopeful', 'grateful', 'motivated', 'content', 'anxious', 'scattered', 'overwhelmed', 'restless', 'heavy', 'tender', 'numb']

const BODY_STATE_OPTS = [
  { label: 'tense',   value: 'tense',   path: 'M2 12h4l3-5 4 10 3-5h4' },
  { label: 'tired',   value: 'tired',   path: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' },
  { label: 'stiff',   value: 'stiff',   path: 'M12 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 5v5m-3-3 3 3 3-3m-3 3v5' },
  { label: 'wired',   value: 'wired',   path: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z' },
  { label: 'foggy',   value: 'foggy',   path: 'M3 9h18M3 14h18M3 19h12' },
  { label: 'low',     value: 'low',     path: 'M18 20V10M12 20V4M6 20v-6' },
]

const BODY_NEED_OPTS = [
  { label: 'water',      value: 'hydrated',   path: 'M12 2C8.5 6 5 10 5 14a7 7 0 0 0 14 0C19 10 15.5 6 12 2z' },
  { label: 'food',       value: 'hungry',     path: 'M2 12h20M12 2a7 7 0 0 0-7 7h14a7 7 0 0 0-7-7zM5 19h14M8 22h8' },
  { label: 'movement',   value: 'movement',   path: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' },
  { label: 'fresh air',  value: 'fresh_air',  path: 'M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2' },
  { label: 'a break',    value: 'a_break',    path: 'M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8zm4-7v3m4-3v3m4-3v3' },
  { label: 'quiet',      value: 'quiet',      path: 'M11 5L6 9H2v6h4l5 4V5zm10 3l-6 6m0-6l6 6' },
  { label: 'sunlight',   value: 'sunlight',   path: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
  { label: 'connection', value: 'connection', path: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m10 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
]

const ALIGNMENT_OPTS = [
  { value: 'yes',     label: 'yes',     path: 'M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17.3l-6.2 4 2.4-7.4L2 9.4h7.6z' },
  { value: 'sorta',   label: 'sorta',   path: 'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z' },
  { value: 'drifted', label: 'drifted', path: 'M3 9h18M3 13h18M3 17h18' },
]

const PROGRESS_OPTS = [
  { value: 'not_yet',     label: 'not yet'     },
  { value: 'in_progress', label: 'in progress' },
  { value: 'done',        label: 'done ✓'      },
]

function LightningIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={32} height={32}
      fill={filled ? 'var(--rose)' : 'none'}
      stroke={filled ? 'var(--rose)' : 'rgba(var(--rc),0.3)'}
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
    </svg>
  )
}

const stepLabel: React.CSSProperties = {
  fontSize: 9, fontWeight: 700, letterSpacing: '1.6px', textTransform: 'uppercase',
  color: 'var(--soft)', marginBottom: 14, fontFamily: 'DM Sans, sans-serif', opacity: 0.6,
}

const stepHeading: React.CSSProperties = {
  fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
  fontSize: 28, color: 'var(--mauve)', margin: '0 0 10px', lineHeight: 1.25,
}

const stepSub: React.CSSProperties = {
  fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--soft)',
  margin: '0 0 28px', opacity: 0.65, lineHeight: 1.55,
}

const pillBase = (active: boolean): React.CSSProperties => ({
  padding: '9px 16px', borderRadius: 20,
  border: `1.5px solid ${active ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.15)'}`,
  background: active ? 'rgba(var(--rc),0.1)' : 'transparent',
  color: active ? 'var(--plum)' : 'var(--soft)',
  fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer',
  transition: 'all 0.15s', fontWeight: active ? 600 : 400,
})

const inputSt: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
  borderRadius: 12, padding: '13px 16px',
  fontFamily: 'DM Sans, sans-serif', fontSize: 15, color: 'var(--mauve)',
  lineHeight: 1.5, outline: 'none',
}

export default function MiddayCheckin({ userId, intention, priorities, onClose }: Props) {
  const [entries,            setEntries]            = useState<MiddayEntry[]>([])
  const [energy,             setEnergy]             = useState(0)
  const [mood,               setMood]               = useState('')
  const [progressMap,        setProgressMap]        = useState<Record<number, string>>({ 0: 'not_yet', 1: 'not_yet', 2: 'not_yet' })
  const [alignment,          setAlignment]          = useState('')
  const [microWin,           setMicroWin]           = useState('')
  const [bodyCheck,          setBodyCheck]          = useState<string[]>([])
  const [afternoonIntention, setAfternoonIntention] = useState('')
  const [parkedThought,      setParkedThought]      = useState('')

  const fetchEntries = useCallback(async () => {
    const sb = tryCreateClient()
    if (!sb) return
    const { data } = await sb
      .from('midday_checkin')
      .select('*')
      .eq('user_id', userId)
      .eq('date', TODAY)
      .order('submitted_at', { ascending: true })
    if (data) setEntries(data as MiddayEntry[])
  }, [userId])

  useEffect(() => { fetchEntries() }, [fetchEntries])

  function toggleBody(val: string) {
    setBodyCheck(prev => prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val])
  }

  async function submitCheckin() {
    const sb = tryCreateClient()
    if (!sb || !energy) return
    await sb.from('midday_checkin').insert({
      user_id: userId, date: TODAY,
      energy_level: energy, mood: mood || null,
      priority_1_status: progressMap[0] || null,
      priority_2_status: progressMap[1] || null,
      priority_3_status: progressMap[2] || null,
      intention_alignment: alignment || null,
      micro_win: microWin.trim() || null,
      body_check: bodyCheck.length ? bodyCheck : null,
      afternoon_intention: afternoonIntention.trim() || null,
      parked_thought: parkedThought.trim() || null,
    })
    if (microWin.trim()) {
      await sb.from('wins').insert({ user_id: userId, text: microWin.trim() })
    }
    await fetchEntries()
  }

  const activePriorities = priorities
    .map((p, i) => ({ ...p, idx: i }))
    .filter(p => p.text.trim())

  const steps: FlowStep[] = [
    // 1 — Energy
    {
      canAdvance: energy > 0,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>
            {entries.length > 0 ? 'checking in again' : "how's the day going?"}
          </p>
          {intention && (
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', margin: '0 0 28px', opacity: 0.7, lineHeight: 1.5 }}>
              {intention}
            </p>
          )}
          {entries.length > 0 && (
            <p style={{ ...stepSub, marginBottom: 24 }}>
              {entries.length} check-in{entries.length > 1 ? 's' : ''} logged today.
            </p>
          )}
          <p style={stepSub}>energy pulse</p>
          <div style={{ display: 'flex', gap: 16 }}>
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} onClick={() => setEnergy(energy === i ? 0 : i)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                <LightningIcon filled={i <= energy} />
              </button>
            ))}
          </div>
          {energy === 0 && (
            <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--soft)', opacity: 0.45, margin: '16px 0 0' }}>
              tap a bolt to continue
            </p>
          )}
        </div>
      ),
    },

    // 2 — Mood
    {
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>mood check</p>
          <p style={stepSub}>pick whatever resonates most right now.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {MOODS.map(m => (
              <button key={m} onClick={() => setMood(mood === m ? '' : m)} style={pillBase(mood === m)}>{m}</button>
            ))}
          </div>
        </div>
      ),
    },

    // 3 — Body check
    {
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>body check</p>
          <p style={stepSub}>notice what&apos;s here — no right answer.</p>
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.5, marginBottom: 10, fontFamily: 'DM Sans, sans-serif' }}>feeling</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {BODY_STATE_OPTS.map(opt => (
                <button key={opt.value} onClick={() => toggleBody(opt.value)} style={{ ...pillBase(bodyCheck.includes(opt.value)), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={opt.path}/>
                  </svg>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.5, marginBottom: 10, fontFamily: 'DM Sans, sans-serif' }}>calling for</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {BODY_NEED_OPTS.map(opt => (
                <button key={opt.value} onClick={() => toggleBody(opt.value)} style={{ ...pillBase(bodyCheck.includes(opt.value)), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={opt.path}/>
                  </svg>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ),
    },

    // 4 — Priority progress (conditional)
    ...(activePriorities.length > 0 ? [{
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>priority progress</p>
          <p style={stepSub}>where are things landing?</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {activePriorities.map(p => (
              <div key={p.idx}>
                <div style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--mauve)', marginBottom: 10, opacity: 0.9, lineHeight: 1.4 }}>{p.text}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {PROGRESS_OPTS.map(opt => (
                    <button key={opt.value} onClick={() => setProgressMap(prev => ({ ...prev, [p.idx]: opt.value }))} style={pillBase(progressMap[p.idx] === opt.value)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ),
    } as FlowStep] : []),

    // 5 — Intention alignment (conditional)
    ...(intention ? [{
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>still aligned?</p>
          <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--soft)', margin: '0 0 28px', opacity: 0.7, lineHeight: 1.5 }}>
            {intention}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {ALIGNMENT_OPTS.map(opt => (
              <button key={opt.value} onClick={() => setAlignment(alignment === opt.value ? '' : opt.value)} style={{ ...pillBase(alignment === opt.value), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={opt.path}/>
                </svg>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      ),
    } as FlowStep] : []),

    // 6 — Micro-win
    {
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>one micro-win</p>
          <p style={stepSub}>{"what's one thing you've moved forward today?"}</p>
          <input
            value={microWin}
            onChange={e => setMicroWin(e.target.value)}
            placeholder="even something small counts"
            autoCapitalize="none"
            enterKeyHint="done"
            style={inputSt}
          />
        </div>
      ),
    },

    // 7 — Afternoon intention
    {
      skippable: true,
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>this afternoon&hellip;</p>
          <p style={stepSub}>what do you want to focus on?</p>
          <input
            value={afternoonIntention}
            onChange={e => setAfternoonIntention(e.target.value)}
            placeholder="one thing to carry forward"
            autoCapitalize="none"
            enterKeyHint="done"
            style={inputSt}
          />
        </div>
      ),
    },

    // 8 — Parked thought (last step)
    {
      skippable: true,
      nextLabel: 'check in →',
      content: (
        <div>
          <div style={stepLabel}>midday check-in</div>
          <p style={stepHeading}>got something looping?</p>
          <p style={stepSub}>park it here and come back to it later.</p>
          <textarea
            value={parkedThought}
            onChange={e => setParkedThought(e.target.value)}
            placeholder="set it down here. it'll be here when you're ready."
            rows={4}
            autoCapitalize="none"
            style={{ ...inputSt, resize: 'none' } as React.CSSProperties}
          />
        </div>
      ),
    },
  ]

  return (
    <FullScreenFlow
      steps={steps}
      onClose={onClose}
      onComplete={submitCheckin}
      completionLine="noted ✦"
      hasPartialData={energy > 0}
    />
  )
}
