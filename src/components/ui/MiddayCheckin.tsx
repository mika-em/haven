'use client'

import { useState, useEffect, useCallback } from 'react'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'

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

const BODY_OPTS = [
  { label: 'hydrated', emoji: '💧', value: 'hydrated' },
  { label: 'hungry',   emoji: '🍽',  value: 'hungry'   },
  { label: 'tense',    emoji: '😬',  value: 'tense'    },
  { label: 'tired',    emoji: '😴',  value: 'tired'    },
]

const ALIGNMENT_OPTS = [
  { value: 'yes',     label: 'yes ✨'     },
  { value: 'sorta',   label: 'sorta 🌤'   },
  { value: 'drifted', label: 'drifted 🌫' },
]

const PROGRESS_OPTS = [
  { value: 'not_yet',     label: 'not yet'     },
  { value: 'in_progress', label: 'in progress' },
  { value: 'done',        label: 'done ✓'      },
]

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
}

function LightningIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22}
      fill={filled ? 'var(--rose)' : 'none'}
      stroke={filled ? 'var(--rose)' : 'rgba(var(--rc),0.3)'}
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
    </svg>
  )
}

const fieldLabel: React.CSSProperties = {
  fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase',
  color: 'var(--soft)', marginBottom: 8, fontFamily: 'DM Sans, sans-serif',
}

const pillBase = (active: boolean): React.CSSProperties => ({
  padding: '7px 13px', borderRadius: 20,
  border: `1.5px solid ${active ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.15)'}`,
  background: active ? 'rgba(var(--rc),0.1)' : 'transparent',
  color: active ? 'var(--plum)' : 'var(--soft)',
  fontFamily: 'DM Sans, sans-serif', fontSize: 13, cursor: 'pointer',
  transition: 'all 0.15s', fontWeight: active ? 600 : 400,
})

const inputSt: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  background: 'rgba(61,40,48,0.04)', border: '1px solid var(--line)',
  borderRadius: 12, padding: '11px 14px',
  fontFamily: 'DM Sans, sans-serif', fontSize: 14, color: 'var(--mauve)',
  lineHeight: 1.5, outline: 'none',
}

export default function MiddayCheckin({ userId, intention, priorities, onClose }: Props) {
  const [entries,      setEntries]      = useState<MiddayEntry[]>([])
  const [logExpanded,  setLogExpanded]  = useState(false)
  const [expandedId,   setExpandedId]   = useState<string | null>(null)

  const [energy,             setEnergy]             = useState(0)
  const [mood,               setMood]               = useState('')
  const [progressMap,        setProgressMap]        = useState<Record<number, string>>({ 0: 'not_yet', 1: 'not_yet', 2: 'not_yet' })
  const [alignment,          setAlignment]          = useState('')
  const [microWin,           setMicroWin]           = useState('')
  const [bodyCheck,          setBodyCheck]          = useState<string[]>([])
  const [afternoonIntention, setAfternoonIntention] = useState('')
  const [parkedThought,      setParkedThought]      = useState('')
  const [showParked,         setShowParked]         = useState(false)
  const [submitting,         setSubmitting]         = useState(false)
  const [submitted,          setSubmitted]          = useState(false)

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

  function resetForm() {
    setEnergy(0); setMood(''); setProgressMap({ 0: 'not_yet', 1: 'not_yet', 2: 'not_yet' })
    setAlignment(''); setMicroWin(''); setBodyCheck([])
    setAfternoonIntention(''); setParkedThought(''); setShowParked(false)
  }

  function toggleBody(val: string) {
    setBodyCheck(prev => prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val])
  }

  async function submitCheckin() {
    if (!energy || submitting) return
    setSubmitting(true)
    const sb = tryCreateClient()
    if (!sb) { setSubmitting(false); return }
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
      await sb.from('wins').insert({ user_id: userId, text: microWin.trim() }).then(() => {})
    }
    await fetchEntries()
    resetForm()
    setSubmitting(false)
    setSubmitted(true)
    setLogExpanded(true)
  }

  const activePriorities = priorities
    .map((p, i) => ({ ...p, idx: i }))
    .filter(p => p.text.trim())

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 300,
      background: 'var(--cream)',
      display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top, 20px)',
      animation: 'fadeIn 0.25s ease both',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px 0' }}>
        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.6px', textTransform: 'uppercase', color: 'var(--soft)', opacity: 0.6 }}>midday check-in</div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 8, color: 'var(--soft)', fontSize: 20, opacity: 0.45, lineHeight: 1 }}
        >✕</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '20px 24px calc(env(safe-area-inset-bottom, 0px) + 32px)', maxWidth: 430, width: '100%', margin: '0 auto' }}>

        {/* Intention */}
        {intention && (
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>today&apos;s intention</div>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>{intention}</p>
          </div>
        )}

        {/* Submitted confirmation */}
        {submitted && (
          <div style={{ background: 'rgba(138,175,142,0.1)', border: '1px solid rgba(138,175,142,0.25)', borderRadius: 14, padding: '12px 16px', marginBottom: 20 }}>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>
              noted ✦ feel free to check in again later.
            </p>
          </div>
        )}

        {/* Previous entries log */}
        {entries.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <button
              onClick={() => setLogExpanded(p => !p)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', opacity: 0.65, marginBottom: logExpanded ? 10 : 0 }}
            >
              <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                style={{ transform: logExpanded ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.2s', flexShrink: 0 }}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
              {entries.length} check-in{entries.length > 1 ? 's' : ''} today
            </button>

            {logExpanded && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {entries.map(entry => (
                  <div key={entry.id} style={{ borderRadius: 14, background: 'rgba(var(--rc),0.04)', border: '1px solid rgba(var(--rc),0.08)', padding: '10px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', opacity: 0.7, flexShrink: 0 }}>{formatTime(entry.submitted_at)}</span>
                      {entry.energy_level && (
                        <span style={{ display: 'flex', gap: 1 }}>
                          {Array.from({ length: 5 }, (_, i) => (
                            <svg key={i} viewBox="0 0 24 24" width={10} height={10}
                              fill={i < entry.energy_level! ? 'var(--rose)' : 'none'}
                              stroke={i < entry.energy_level! ? 'var(--rose)' : 'rgba(var(--rc),0.25)'}
                              strokeWidth="2" strokeLinecap="round">
                              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                            </svg>
                          ))}
                        </span>
                      )}
                      {entry.mood && <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--mauve)', opacity: 0.7 }}>{entry.mood}</span>}
                      {entry.afternoon_intention && (
                        <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 12, color: 'var(--soft)', opacity: 0.65, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.afternoon_intention}
                        </span>
                      )}
                      <button onClick={() => setExpandedId(expandedId === entry.id ? null : entry.id)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 10, color: 'var(--soft)', opacity: 0.6, padding: 0, flexShrink: 0 }}>
                        {expandedId === entry.id ? 'hide' : 'view'}
                      </button>
                    </div>
                    {expandedId === entry.id && (
                      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {activePriorities.length > 0 && (entry.priority_1_status || entry.priority_2_status || entry.priority_3_status) && (
                          <div>
                            <div style={{ ...fieldLabel, marginBottom: 4 }}>priorities</div>
                            {activePriorities.map(p => {
                              const st = [entry.priority_1_status, entry.priority_2_status, entry.priority_3_status][p.idx]
                              if (!st) return null
                              return (
                                <div key={p.idx} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                                  <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--mauve)', flex: 1 }}>{p.text}</span>
                                  <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', opacity: 0.65 }}>
                                    {st === 'not_yet' ? 'not yet' : st === 'in_progress' ? 'in progress' : 'done ✓'}
                                  </span>
                                </div>
                              )
                            })}
                          </div>
                        )}
                        {entry.intention_alignment && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <div style={{ ...fieldLabel, margin: 0 }}>aligned</div>
                            <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--mauve)' }}>
                              {ALIGNMENT_OPTS.find(a => a.value === entry.intention_alignment)?.label ?? entry.intention_alignment}
                            </span>
                          </div>
                        )}
                        {entry.micro_win && (
                          <div>
                            <div style={{ ...fieldLabel, marginBottom: 3 }}>micro-win</div>
                            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'var(--mauve)', margin: 0, lineHeight: 1.5 }}>{entry.micro_win}</p>
                          </div>
                        )}
                        {entry.body_check?.length && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <div style={{ ...fieldLabel, margin: 0 }}>body</div>
                            {entry.body_check.map(b => (
                              <span key={b} style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: 'var(--soft)', opacity: 0.75 }}>
                                {BODY_OPTS.find(o => o.value === b)?.emoji} {b}
                              </span>
                            ))}
                          </div>
                        )}
                        {entry.parked_thought && (
                          <div>
                            <div style={{ ...fieldLabel, marginBottom: 3 }}>parked</div>
                            <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: 'var(--soft)', margin: 0, lineHeight: 1.55, fontStyle: 'italic', opacity: 0.8 }}>{entry.parked_thought}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Divider between log and new form */}
        {entries.length > 0 && (
          <div style={{ borderTop: '1px dashed rgba(var(--rc),0.1)', marginBottom: 22 }} />
        )}

        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', margin: '0 0 22px', lineHeight: 1.55, opacity: 0.8 }}>
          {entries.length > 0
            ? 'how are things now?'
            : intention
              ? `you set out to ${intention}. how&apos;s the day going?`
              : "how's your day going so far?"}
        </p>

        {/* Energy pulse */}
        <div style={{ marginBottom: 22 }}>
          <div style={fieldLabel}>energy pulse</div>
          <div style={{ display: 'flex', gap: 10 }}>
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} onClick={() => setEnergy(energy === i ? 0 : i)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
                <LightningIcon filled={i <= energy} />
              </button>
            ))}
          </div>
        </div>

        {/* Mood check */}
        <div style={{ marginBottom: 22 }}>
          <div style={fieldLabel}>mood check</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MOODS.map(m => (
              <button key={m} onClick={() => setMood(mood === m ? '' : m)} style={pillBase(mood === m)}>{m}</button>
            ))}
          </div>
        </div>

        {/* Priority progress */}
        {activePriorities.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <div style={fieldLabel}>priority progress</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {activePriorities.map(p => (
                <div key={p.idx}>
                  <div style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--mauve)', marginBottom: 7, opacity: 0.9 }}>{p.text}</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
        )}

        {/* Intention alignment */}
        {intention && (
          <div style={{ marginBottom: 22 }}>
            <div style={fieldLabel}>aligned with your intention?</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ALIGNMENT_OPTS.map(opt => (
                <button key={opt.value} onClick={() => setAlignment(alignment === opt.value ? '' : opt.value)} style={pillBase(alignment === opt.value)}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Micro-win */}
        <div style={{ marginBottom: 22 }}>
          <div style={fieldLabel}>one micro-win</div>
          <input value={microWin} onChange={e => setMicroWin(e.target.value)}
            placeholder="what's one thing you've moved forward today?"
            autoCapitalize="none" enterKeyHint="next" style={inputSt} />
        </div>

        {/* Body check */}
        <div style={{ marginBottom: 22 }}>
          <div style={fieldLabel}>body check</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BODY_OPTS.map(opt => (
              <button key={opt.value} onClick={() => toggleBody(opt.value)} style={pillBase(bodyCheck.includes(opt.value))}>
                {opt.emoji} {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Afternoon intention */}
        <div style={{ marginBottom: 22 }}>
          <div style={fieldLabel}>afternoon intention</div>
          <input value={afternoonIntention} onChange={e => setAfternoonIntention(e.target.value)}
            placeholder="what do you want to focus on this afternoon?"
            autoCapitalize="none" enterKeyHint="done" style={inputSt} />
        </div>

        {/* Parked thought */}
        <div style={{ marginBottom: 24 }}>
          {!showParked ? (
            <button onClick={() => setShowParked(true)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)', opacity: 0.5, padding: 0, textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 3 }}>
              got something looping? park it here
            </button>
          ) : (
            <>
              <div style={fieldLabel}>parked thought</div>
              <textarea value={parkedThought} onChange={e => setParkedThought(e.target.value)}
                placeholder="set it down here. it'll be here when you're ready."
                rows={3} autoCapitalize="none"
                style={{ ...inputSt, resize: 'none' } as React.CSSProperties} />
            </>
          )}
        </div>

        {/* Submit */}
        <button
          onClick={submitCheckin}
          disabled={!energy || submitting}
          style={{
            width: '100%', padding: 14, borderRadius: 16, border: 'none',
            background: energy && !submitting ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.15)',
            color: energy && !submitting ? 'white' : 'var(--soft)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 15, fontWeight: 600,
            cursor: energy && !submitting ? 'pointer' : 'not-allowed',
            transition: 'all 0.2s',
          }}
        >
          {submitting ? 'checking in…' : 'check in →'}
        </button>
      </div>
    </div>
  )
}
