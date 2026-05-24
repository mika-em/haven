'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import type { SupabaseClient } from '@supabase/supabase-js'

const TODAY = localDateStr()

interface EveningReflection {
  id: string
  date: string
  wentWell: string
  improve: string
  gratitudes: string[]
  intentionTomorrow?: string
}

const flowInput: React.CSSProperties = {
  width: '100%', background: 'var(--glass)', backdropFilter: 'blur(16px)',
  border: '1px solid rgba(var(--rc),0.15)', borderRadius: 14,
  padding: '13px 16px', fontSize: 16, color: 'var(--plum)', outline: 'none',
  fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box',
  WebkitAppearance: 'none', appearance: 'none',
}
const flowPrimary: React.CSSProperties = {
  width: '100%', padding: '14px', borderRadius: 16, border: 'none',
  background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))',
  color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15,
  fontWeight: 600, cursor: 'pointer', marginBottom: 12,
}
const flowSkip: React.CSSProperties = {
  width: '100%', background: 'none', border: 'none', fontSize: 12,
  color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
  textAlign: 'center',
}

function EveningReflectionFlow({
  existing, onDone, onCancel,
}: {
  existing: EveningReflection | null
  onDone: (data: { wentWell: string; improve: string; gratitudes: string[]; intentionTomorrow?: string }) => void
  onCancel: () => void
}) {
  const [step, setStep] = useState(1)
  const [wentWell, setWentWell] = useState(existing?.wentWell ?? '')
  const [improve, setImprove] = useState(existing?.improve ?? '')
  const [gratitudes, setGratitudes] = useState(
    existing ? [...existing.gratitudes, '', '', ''].slice(0, 3) : ['', '', '']
  )
  const [intentionTomorrow, setIntentionTomorrow] = useState(existing?.intentionTomorrow ?? '')

  const TOTAL = 4

  function next() { setStep(s => s + 1) }
  function back() {
    if (step === 1) { onCancel(); return }
    setStep(s => s - 1)
  }
  function finish() {
    onDone({
      wentWell: wentWell.trim(),
      improve: improve.trim(),
      gratitudes: gratitudes.map(g => g.trim()).filter(Boolean),
      intentionTomorrow: intentionTomorrow.trim() || undefined,
    })
  }

  const FlowH = ({ children }: { children: React.ReactNode }) => (
    <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 30, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6, textAlign: 'center' }}>{children}</h1>
  )
  const FlowSub = ({ children }: { children: React.ReactNode }) => (
    <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 24, lineHeight: 1.5, textAlign: 'center' }}>{children}</p>
  )

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 32px 32px', overflowY: 'auto', animation: 'fadeIn 0.4s ease both' }}>
      <style>{`@keyframes fadeIn { from { opacity:0 } to { opacity:1 } }`}</style>

      <div style={{ display: 'flex', gap: 6, marginBottom: 40 }}>
        {Array.from({ length: TOTAL }).map((_, i) => (
          <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i + 1 <= step ? 'var(--mauve)' : 'rgba(var(--mc),0.2)', transition: 'background 0.3s' }} />
        ))}
      </div>
      <button onClick={back} style={{ position: 'absolute', top: 24, left: 24, background: 'none', border: 'none', fontSize: 20, color: 'var(--soft)', cursor: 'pointer', padding: 8, lineHeight: 1 }}>←</button>
      <button onClick={onCancel} style={{ position: 'absolute', top: 24, right: 24, background: 'none', border: 'none', fontSize: 18, color: 'var(--soft)', cursor: 'pointer', padding: 8, lineHeight: 1 }}>✕</button>

      <div style={{ width: '100%', maxWidth: 320 }}>

        {step === 1 && (
          <>
            <FlowH>what went well today?</FlowH>
            <FlowSub>something you&apos;re proud of, a good moment, progress made</FlowSub>
            <textarea value={wentWell} onChange={e => setWentWell(e.target.value)}
              placeholder="today I'm proud that..." rows={4} autoFocus
              autoCapitalize="sentences" enterKeyHint="next"
              style={{ ...flowInput, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 } as React.CSSProperties}
            />
            <button onClick={next} style={flowPrimary}>next</button>
            <button onClick={next} style={flowSkip}>skip</button>
          </>
        )}

        {step === 2 && (
          <>
            <FlowH>where could you have done better?</FlowH>
            <FlowSub>no judgement — just honest reflection</FlowSub>
            <textarea value={improve} onChange={e => setImprove(e.target.value)}
              placeholder="one thing I could improve..." rows={4} autoFocus
              autoCapitalize="sentences" enterKeyHint="next"
              style={{ ...flowInput, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 } as React.CSSProperties}
            />
            <button onClick={next} style={flowPrimary}>next</button>
            <button onClick={next} style={flowSkip}>skip</button>
          </>
        )}

        {step === 3 && (
          <>
            <FlowH>what are you grateful for?</FlowH>
            <FlowSub>name three things, big or small</FlowSub>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'rgba(var(--rc),0.4)', width: 16, flexShrink: 0, textAlign: 'center' }}>✦</span>
                <input
                  value={gratitudes[i]}
                  onChange={e => { const next = [...gratitudes]; next[i] = e.target.value; setGratitudes(next) }}
                  placeholder={`grateful for ${i + 1}...`}
                  autoFocus={i === 0}
                  autoCapitalize="sentences" enterKeyHint={i < 2 ? 'next' : 'done'}
                  style={{ ...flowInput, flex: 1 }}
                />
              </div>
            ))}
            <div style={{ marginTop: 12 }} />
            <button onClick={next} style={flowPrimary}>next</button>
            <button onClick={next} style={flowSkip}>skip</button>
          </>
        )}

        {step === 4 && (
          <>
            <FlowH>what will you do better tomorrow?</FlowH>
            <FlowSub>one small intention to carry into the morning</FlowSub>
            <textarea value={intentionTomorrow} onChange={e => setIntentionTomorrow(e.target.value)}
              placeholder="tomorrow I will..." rows={4} autoFocus
              autoCapitalize="sentences" enterKeyHint="done"
              style={{ ...flowInput, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, lineHeight: 1.5, marginBottom: 20 } as React.CSSProperties}
            />
            <button onClick={finish} style={flowPrimary}>done ✦</button>
            <button onClick={finish} style={flowSkip}>skip</button>
          </>
        )}

      </div>
    </div>
  )
}

export default function ReflectPage() {
  const router = useRouter()
  const [todayEntry, setTodayEntry] = useState<string | null>(null)
  const [loaded, setLoaded]         = useState(false)
  const [flowOpen, setFlowOpen]     = useState(false)
  const [reflection, setReflection] = useState<EveningReflection | null>(null)
  const sbRef  = useRef<SupabaseClient | null>(null)
  const uidRef = useRef<string | null>(null)
  const [currentMins] = useState(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() })
  const [eveningCutoff, setEveningCutoff] = useState(1260)
  const isNight = currentMins < 360 || currentMins >= eveningCutoff
  const [wakeTimeMins, setWakeTimeMins] = useState(7 * 60)
  const dayPct = Math.min(1, Math.max(0, (currentMins - wakeTimeMins) / Math.max(1, eveningCutoff - wakeTimeMins)))
  const fmtMins = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
  const [todayIntention, setTodayIntention] = useState<string | null>(null)
  const [snapEnergy,    setSnapEnergy]     = useState<string | null>(null)
  const [snapDone,      setSnapDone]       = useState(0)
  const [snapTotal,     setSnapTotal]      = useState(0)
  const ENERGY_LABEL: Record<string, string> = { high: 'full', medium: 'steady', low: 'tired' }
  const ENERGY_COLOR: Record<string, string> = { high: '#C4943C', medium: '#7A9F7E', low: '#9A7A68' }
  const [reflStreak, setReflStreak]         = useState(0)
  const [reflLast7, setReflLast7]           = useState<boolean[]>(Array(7).fill(false))
  const [reflectingInline, setReflectingInline] = useState(false)
  const [inlineWentWell, setInlineWentWell] = useState('')
  const [inlineGratitudes, setInlineGratitudes] = useState(['', '', ''])
  const [inlineIntentionTomorrow, setInlineIntentionTomorrow] = useState('')
  const DAY_PROMPTS = [
    'what are you looking forward to today?',
    'where do you want to bring your full attention?',
    'what would make today feel complete?',
    'what small joy can you invite in?',
    'who do you want to be today?',
    'what are you carrying that you could set down?',
    'what does rest look like for you today?',
  ]
  const dayPrompt = DAY_PROMPTS[new Date().getDay() % DAY_PROMPTS.length]

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const thirtyDaysAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split('T')[0] })()
      const [{ data: je }, { data: er }, { data: settings }, { data: sched }, { data: history }] = await Promise.all([
        sb.from('journal_entries').select('content').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('*').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('user_settings').select('evening_cutoff').eq('user_id', user.id).maybeSingle(),
        sb.from('schedules').select('wake_time, intention, energy, sections').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('date').eq('user_id', user.id).gte('date', thirtyDaysAgo),
      ])
      if (typeof (settings as { evening_cutoff?: number } | null)?.evening_cutoff === 'number') {
        setEveningCutoff((settings as { evening_cutoff: number }).evening_cutoff)
      }
      const schedRow = sched as { wake_time?: string; intention?: string; energy?: string; sections?: { cards: { done: boolean }[] }[] } | null
      if (schedRow?.wake_time) {
        const [h, m] = schedRow.wake_time.split(':').map(Number)
        setWakeTimeMins(h * 60 + (m || 0))
      }
      if (schedRow?.intention) setTodayIntention(schedRow.intention)
      if (schedRow?.energy)    setSnapEnergy(schedRow.energy)
      if (schedRow?.sections) {
        const all = schedRow.sections.flatMap(s => s.cards ?? [])
        setSnapDone(all.filter(c => c.done).length)
        setSnapTotal(all.length)
      }

      // Streak + 7-day grid
      const reflDates = new Set((history ?? []).map((r: { date: string }) => r.date))
      const last7dates = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d.toISOString().split('T')[0]
      })
      setReflLast7(last7dates.map(d => reflDates.has(d)))
      let streak = 0
      const cursor = new Date()
      if (!reflDates.has(TODAY)) cursor.setDate(cursor.getDate() - 1)
      for (let i = 0; i < 30; i++) {
        const ds = cursor.toISOString().split('T')[0]
        if (reflDates.has(ds)) { streak++; cursor.setDate(cursor.getDate() - 1) } else break
      }
      setReflStreak(streak)

      setTodayEntry(je?.content ?? null)
      if (er) {
        const refl: EveningReflection = {
          id: er.id as string, date: er.date as string,
          wentWell: (er.went_well as string) ?? '',
          improve: (er.improve as string) ?? '',
          gratitudes: (er.gratitudes as string[]) ?? [],
          intentionTomorrow: (er.intention_tomorrow as string) || undefined,
        }
        setReflection(refl)
        if (refl.wentWell || refl.gratitudes.length) {
          setInlineWentWell(refl.wentWell)
          setInlineGratitudes([...refl.gratitudes, '', '', ''].slice(0, 3))
          setInlineIntentionTomorrow(refl.intentionTomorrow ?? '')
        }
      }
      setLoaded(true)
    }
    boot()
  }, [])

  async function handleInlineSave() {
    setReflectingInline(false)
    await saveReflection({
      wentWell: inlineWentWell.trim(),
      improve: '',
      gratitudes: inlineGratitudes.map(g => g.trim()).filter(Boolean),
      intentionTomorrow: inlineIntentionTomorrow.trim() || undefined,
    })
  }

  async function saveReflection(data: { wentWell: string; improve: string; gratitudes: string[]; intentionTomorrow?: string }) {
    const entry: EveningReflection = {
      id: reflection?.id ?? '',
      date: TODAY,
      wentWell: data.wentWell,
      improve: data.improve,
      gratitudes: data.gratitudes,
      intentionTomorrow: data.intentionTomorrow,
    }
    setReflection(entry)
    const sb = sbRef.current; const uid = uidRef.current
    if (sb && uid) {
      const { data: saved } = await sb.from('evening_reflections').upsert({
        user_id: uid, date: TODAY,
        went_well: data.wentWell,
        improve: data.improve,
        gratitudes: data.gratitudes,
        intention_tomorrow: data.intentionTomorrow ?? '',
      }, { onConflict: 'user_id,date' }).select('id').single()
      if (saved?.id) setReflection(prev => prev ? { ...prev, id: saved.id as string } : prev)
    }
  }

  const reflected = !!reflection?.wentWell || !!reflection?.gratitudes?.length

  return (
    <>
    <style>{`
      @keyframes sky-shift {
        0%, 100% { background-position: 0% 50% }
        50% { background-position: 100% 50% }
      }
    `}</style>
    <div className="min-h-screen pb-28 page-enter" style={{
      background: isNight
        ? 'linear-gradient(-45deg, #2A1820, #1E1628, #261810, #201824)'
        : 'linear-gradient(-45deg, #F9EDD4, #EDE0CC, #F4EAD8, #EAE0D4)',
      backgroundSize: '400% 400%',
      animation: 'sky-shift 28s ease infinite',
    }}>
      <TopNav />
      <main style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

        {/* Header */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>
            {isNight ? 'evening' : 'reflect'}
          </div>
          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2, margin: 0 }}>
            {isNight
              ? <>how did today <em style={{ color: 'var(--rose)' }}>go?</em></>
              : <>a moment for <em style={{ color: 'var(--mauve)' }}>yourself</em></>
            }
          </h1>
        </div>

        {/* Day arc timeline */}
        {loaded && (
          <div style={{ marginBottom: 24, padding: '0 2px' }}>
            <div style={{ position: 'relative', height: 2, borderRadius: 4, background: 'rgba(var(--rc),0.12)' }}>
              <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', borderRadius: 4, width: `${dayPct * 100}%`, background: isNight ? 'linear-gradient(90deg, rgba(var(--mc),0.3), rgba(var(--mc),0.65))' : 'linear-gradient(90deg, rgba(196,148,60,0.35), rgba(138,175,142,0.65))', transition: 'width 0.6s ease' }} />
              <div style={{ position: 'absolute', top: '50%', left: `${Math.min(97, Math.max(3, dayPct * 100))}%`, transform: 'translate(-50%,-50%)', width: 7, height: 7, borderRadius: '50%', background: isNight ? 'var(--mauve)' : 'var(--sage)', boxShadow: isNight ? '0 0 6px rgba(var(--mc),0.5)' : '0 0 6px rgba(138,175,142,0.6)' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5, fontSize: 10, color: 'var(--soft)', opacity: 0.55 }}>
              <span>{fmtMins(wakeTimeMins)}</span>
              <span>{fmtMins(eveningCutoff)}</span>
            </div>
          </div>
        )}

        {/* ── Today at a glance ── */}
        {loaded && (snapEnergy || snapTotal > 0) && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
            {snapEnergy && (
              <div style={{ flex: 1, background: snapEnergy === 'low' ? 'rgba(138,175,142,0.14)' : 'rgba(196,148,60,0.12)', backdropFilter: 'blur(10px)', border: `1px solid ${snapEnergy === 'low' ? 'rgba(138,175,142,0.25)' : 'rgba(196,148,60,0.25)'}`, borderRadius: 16, padding: '13px 16px', boxShadow: `inset 3px 0 0 ${snapEnergy === 'low' ? 'rgba(138,175,142,0.35)' : 'rgba(196,148,60,0.35)'}` }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 11, fontStyle: 'italic', fontWeight: 300, letterSpacing: '0.3px', color: 'var(--soft)', marginBottom: 5 }}>energy</div>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 21, color: ENERGY_COLOR[snapEnergy] ?? 'var(--plum)', fontWeight: 300 }}>
                  {ENERGY_LABEL[snapEnergy] ?? snapEnergy}
                </div>
              </div>
            )}
            {snapTotal > 0 && (
              <div style={{ flex: 1, background: isNight ? 'rgba(200,155,80,0.12)' : 'rgba(255,255,255,0.18)', backdropFilter: 'blur(10px)', border: `1px solid ${isNight ? 'rgba(200,155,80,0.22)' : 'rgba(var(--rc),0.1)'}`, borderRadius: 16, padding: '13px 16px' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 11, fontStyle: 'italic', fontWeight: 300, letterSpacing: '0.3px', color: 'var(--soft)', marginBottom: 5 }}>tasks done</div>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 21, color: 'var(--plum)', fontWeight: 300 }}>
                  {snapDone} <span style={{ fontSize: 14, opacity: 0.45, fontStyle: 'normal' }}>of {snapTotal}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Today's intention ── */}
        {loaded && todayIntention && (
          <div style={{ marginBottom: 26 }}>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 12, fontStyle: 'italic', fontWeight: 300, color: 'var(--soft)', opacity: 0.75, marginBottom: 8 }}>you set out to</div>
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 23, color: 'var(--plum)', margin: 0, lineHeight: 1.35 }}>{todayIntention}</p>
          </div>
        )}

        {/* ── Main reflection area ── */}
        {reflectingInline ? (

          /* Inline form */
          <div style={{ marginBottom: 24 }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 10 }}>what went well</div>
              <textarea
                value={inlineWentWell} onChange={e => setInlineWentWell(e.target.value)}
                placeholder="something you're proud of, a good moment…" rows={3} autoCapitalize="sentences"
                style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(var(--rc),0.1)', borderRadius: 0, padding: '8px 0 14px', fontSize: 16, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', boxSizing: 'border-box' } as React.CSSProperties}
              />
            </div>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 10 }}>grateful for</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[0, 1, 2].map(i => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(var(--rc),0.08)' }}>
                    <span style={{ color: 'var(--gold)', fontSize: 11, flexShrink: 0, opacity: 0.6 }}>✦</span>
                    <input
                      value={inlineGratitudes[i]}
                      onChange={e => { const n = [...inlineGratitudes]; n[i] = e.target.value; setInlineGratitudes(n) }}
                      placeholder={`grateful for ${i + 1}…`} autoCapitalize="sentences"
                      style={{ flex: 1, background: 'transparent', border: 'none', padding: '10px 0', fontSize: 15, color: 'var(--plum)', outline: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: 22 }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 10 }}>tomorrow I will</div>
              <textarea
                value={inlineIntentionTomorrow} onChange={e => setInlineIntentionTomorrow(e.target.value)}
                placeholder="one small intention to carry forward…" rows={2} autoCapitalize="sentences"
                style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(var(--rc),0.1)', borderRadius: 0, padding: '8px 0 14px', fontSize: 16, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', boxSizing: 'border-box' } as React.CSSProperties}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleInlineSave} style={{ flex: 1, padding: '13px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: 'pointer' }}>save reflection</button>
              <button onClick={() => setReflectingInline(false)} style={{ padding: '13px 16px', borderRadius: 14, border: '1px solid rgba(var(--rc),0.15)', background: 'rgba(255,255,255,0.15)', color: 'var(--soft)', cursor: 'pointer', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>cancel</button>
            </div>
          </div>

        ) : reflected ? (

          /* Reflection content — displayed beautifully */
          <div style={{ marginBottom: 24 }}>
            {reflection?.wentWell && (
              <div style={{ marginBottom: 26 }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 10 }}>what went well</div>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 22, color: 'var(--plum)', margin: 0, lineHeight: 1.55 }}>{reflection.wentWell}</p>
              </div>
            )}
            {(reflection?.gratitudes?.filter(Boolean).length ?? 0) > 0 && (
              <div style={{ marginBottom: 26 }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 12 }}>grateful for</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {reflection!.gratitudes.filter(Boolean).map((g, i) => (
                    <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <span style={{ color: 'var(--gold)', fontSize: 12, marginTop: 4, flexShrink: 0 }}>✦</span>
                      <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 20, color: 'var(--plum)', lineHeight: 1.45 }}>{g}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {reflection?.intentionTomorrow && (
              <div style={{ marginBottom: 20, paddingTop: 18, borderTop: '1px solid rgba(var(--rc),0.1)' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 300, fontSize: 13, color: 'var(--soft)', opacity: 0.8, marginBottom: 8 }}>tomorrow</div>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 19, color: 'var(--plum)', margin: 0, lineHeight: 1.5 }}>{reflection.intentionTomorrow}</p>
              </div>
            )}
            <button
              onClick={() => {
                setInlineWentWell(reflection?.wentWell ?? '')
                setInlineGratitudes([...(reflection?.gratitudes ?? []), '', '', ''].slice(0, 3))
                setInlineIntentionTomorrow(reflection?.intentionTomorrow ?? '')
                setReflectingInline(true)
              }}
              style={{ fontSize: 10, color: 'var(--soft)', background: 'none', border: '1px solid rgba(var(--rc),0.18)', borderRadius: 8, padding: '5px 14px', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}
            >edit reflection</button>
          </div>

        ) : loaded ? (

          /* Idle — nothing reflected yet */
          <div style={{ marginBottom: 24 }}>
            {isNight ? (
              <>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 19, color: 'var(--plum)', lineHeight: 1.6, margin: '0 0 22px', opacity: 0.75 }}>
                  take a moment before you rest.
                </p>
                <button
                  onClick={() => setReflectingInline(true)}
                  style={{ width: '100%', padding: '15px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--mauve), rgba(var(--mc),0.7))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 19, cursor: 'pointer' }}
                >reflect on your day</button>
              </>
            ) : (
              <>
                <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 19, color: 'var(--plum)', lineHeight: 1.6, margin: '0 0 22px', opacity: 0.7 }}>
                  {dayPrompt}
                </p>
                <button
                  onClick={() => setReflectingInline(true)}
                  style={{ width: '100%', padding: '14px', borderRadius: 16, border: '1px solid rgba(var(--mc),0.22)', background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)', color: 'var(--mauve)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, cursor: 'pointer' }}
                >begin reflection</button>
              </>
            )}
          </div>

        ) : null}

        {/* ── Reflection streak ── */}
        {loaded && (
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
              {reflLast7.map((had, i) => {
                const d = new Date(); d.setDate(d.getDate() - (6 - i))
                const isToday = i === 6
                const label = ['su','mo','tu','we','th','fr','sa'][d.getDay()]
                return (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                    <div style={{
                      width: '100%', aspectRatio: '1', borderRadius: '50%',
                      background: had ? (isNight ? 'rgba(var(--mc),0.55)' : 'var(--mauve)') : 'rgba(var(--rc),0.1)',
                      outline: isToday ? `2px solid ${isNight ? 'rgba(var(--mc),0.4)' : 'rgba(var(--mc),0.3)'}` : 'none',
                      outlineOffset: 2,
                      boxShadow: had ? '0 1px 5px rgba(var(--mc),0.2)' : 'none',
                      transition: 'background 0.3s',
                    }} />
                    <span style={{ fontSize: 8, color: 'var(--soft)', opacity: isToday ? 0.8 : 0.45, fontFamily: 'DM Sans, sans-serif' }}>{label}</span>
                  </div>
                )
              })}
            </div>
            {reflStreak > 1 && (
              <div style={{ textAlign: 'right', fontSize: 10, color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontWeight: 600, opacity: 0.8, letterSpacing: '0.3px' }}>
                {reflStreak} day streak ✦
              </div>
            )}
            {reflStreak === 0 && !reflected && (
              <div style={{ textAlign: 'right', fontSize: 10, color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', opacity: 0.5 }}>start your streak tonight</div>
            )}
          </div>
        )}

        {/* ── Journal + Breathe (compact) ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button onClick={() => router.push('/journal')} style={{ padding: '13px 14px', background: todayEntry ? 'linear-gradient(135deg, rgba(180,160,120,0.22), rgba(140,110,80,0.14))' : 'var(--glass)', backdropFilter: 'blur(12px)', border: todayEntry ? '1px solid rgba(200,168,112,0.2)' : '1px solid var(--line)', borderRadius: 16, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 } as React.CSSProperties}>
            <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke={todayEntry ? '#987020' : 'var(--soft)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <path d="M3 17V21h4L18.5 9.5l-4-4L3 17z"/>
            </svg>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', lineHeight: 1 }}>journal</div>
              <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 3, fontFamily: 'DM Sans, sans-serif' }}>{loaded && todayEntry ? 'written' : 'write entry'}</div>
            </div>
          </button>
          <button onClick={() => router.push('/breathe')} style={{ padding: '13px 14px', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--line)', borderRadius: 16, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 } as React.CSSProperties}>
            <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="rgba(var(--pc),0.85)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <path d="M9.59 4.59A2 2 0 1 1 11 8H2"/>
              <path d="M14.83 14.83A2.5 2.5 0 1 0 16.5 12H2"/>
              <path d="M9.59 19.41A2 2 0 1 0 11 16H2"/>
            </svg>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', lineHeight: 1 }}>breathe</div>
              <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 3, fontFamily: 'DM Sans, sans-serif' }}>box · 4-7-8</div>
            </div>
          </button>
        </div>

      </main>
    </div>
    <BottomNav />

</>
  )
}
