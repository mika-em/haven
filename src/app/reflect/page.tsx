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

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const [{ data: je }, { data: er }, { data: settings }] = await Promise.all([
        sb.from('journal_entries').select('content').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('evening_reflections').select('*').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('user_settings').select('evening_cutoff').eq('user_id', user.id).maybeSingle(),
      ])
      if (typeof (settings as { evening_cutoff?: number } | null)?.evening_cutoff === 'number') {
        setEveningCutoff((settings as { evening_cutoff: number }).evening_cutoff)
      }
      setTodayEntry(je?.content ?? null)
      if (er) {
        setReflection({
          id: er.id as string, date: er.date as string,
          wentWell: (er.went_well as string) ?? '',
          improve: (er.improve as string) ?? '',
          gratitudes: (er.gratitudes as string[]) ?? [],
          intentionTomorrow: (er.intention_tomorrow as string) || undefined,
        })
      }
      setLoaded(true)
    }
    boot()
  }, [])

  async function saveReflection(data: { wentWell: string; improve: string; gratitudes: string[]; intentionTomorrow?: string }) {
    setFlowOpen(false)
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
    <div className="min-h-screen pb-28 page-enter">
      <TopNav />
      <main style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

        {/* Header */}
        <div style={{ marginBottom: 28 }}>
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

        {/* ── Evening reflection card ── */}
        <button
          onClick={() => setFlowOpen(true)}
          style={{
            width: '100%', cursor: 'pointer', textAlign: 'left',
            background: reflected
              ? 'linear-gradient(135deg, rgba(180,120,160,0.22), rgba(140,90,150,0.14))'
              : 'var(--glass)',
            backdropFilter: 'blur(12px)',
            border: reflected ? '1px solid rgba(var(--mc),0.18)' : '1px solid var(--line)',
            borderRadius: 20, padding: '18px 20px', marginBottom: 10,
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: reflected ? 'rgba(var(--mc),0.15)' : 'rgba(var(--mc),0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {isNight ? (
                <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="rgba(var(--mc),0.8)" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="rgba(var(--mc),0.8)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                </svg>
              )}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', marginBottom: 3 }}>
                {isNight ? 'evening reflection' : 'daily reflection'}
              </div>
              {reflected ? (
                <div style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', fontFamily: 'Cormorant Garamond, serif', lineHeight: 1.5 }}>
                  {reflection?.wentWell
                    ? (reflection.wentWell.length > 80 ? reflection.wentWell.slice(0, 80).trimEnd() + '…' : reflection.wentWell)
                    : `${reflection?.gratitudes?.length ?? 0} things to be grateful for`}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.4 }}>
                  {loaded ? 'reflect on your day' : 'loading…'}
                </div>
              )}
              {reflection?.intentionTomorrow && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(var(--mc),0.1)', fontSize: 11, color: 'var(--soft)', lineHeight: 1.4 }}>
                  <span style={{ fontWeight: 600, letterSpacing: '0.3px' }}>tomorrow:</span>{' '}
                  <span style={{ fontStyle: 'italic', fontFamily: 'Cormorant Garamond, serif', fontSize: 13 }}>
                    {reflection.intentionTomorrow.length > 80 ? reflection.intentionTomorrow.slice(0, 80).trimEnd() + '…' : reflection.intentionTomorrow}
                  </span>
                </div>
              )}
            </div>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 4 }}>
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
        </button>

        {/* ── Journal card ── */}
        <button
          onClick={() => router.push('/journal')}
          style={{
            width: '100%', cursor: 'pointer', textAlign: 'left',
            background: todayEntry
              ? 'linear-gradient(135deg, rgba(180,160,120,0.28), rgba(140,110,80,0.18))'
              : 'var(--glass)',
            backdropFilter: 'blur(12px)',
            border: todayEntry ? '1px solid rgba(200,168,112,0.25)' : '1px solid var(--line)',
            borderRadius: 20, padding: '18px 20px', marginBottom: 10,
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: todayEntry ? 'rgba(200,168,112,0.2)' : 'rgba(var(--mc),0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={todayEntry ? '#987020' : 'var(--soft)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 17V21h4L18.5 9.5l-4-4L3 17z"/>
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', marginBottom: 3 }}>
                journal
              </div>
              {loaded && todayEntry ? (
                <div style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', fontFamily: 'Cormorant Garamond, serif', lineHeight: 1.5 }}>
                  {todayEntry.length > 100 ? todayEntry.slice(0, 100).trimEnd() + '…' : todayEntry}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--soft)' }}>
                  {loaded ? 'write today\'s entry' : 'loading…'}
                </div>
              )}
            </div>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 4 }}>
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
        </button>

        {/* ── Breathe ── */}
        <button
          onClick={() => router.push('/breathe')}
          style={{
            width: '100%', cursor: 'pointer', textAlign: 'left',
            background: 'var(--glass)', backdropFilter: 'blur(12px)',
            border: '1px solid var(--line)',
            borderRadius: 20, padding: '18px 20px',
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: 'rgba(var(--pc),0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="rgba(var(--pc),0.85)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9.59 4.59A2 2 0 1 1 11 8H2"/>
                <path d="M14.83 14.83A2.5 2.5 0 1 0 16.5 12H2"/>
                <path d="M9.59 19.41A2 2 0 1 0 11 16H2"/>
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', marginBottom: 3 }}>breathe</div>
              <div style={{ fontSize: 11, color: 'var(--soft)' }}>box · 4-7-8 · physiological sigh</div>
            </div>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
        </button>

      </main>
    </div>
    <BottomNav />

    {flowOpen && (
      <EveningReflectionFlow
        existing={reflection}
        onDone={saveReflection}
        onCancel={() => setFlowOpen(false)}
      />
    )}
    </>
  )
}
