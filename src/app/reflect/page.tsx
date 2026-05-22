'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { useDailyContext } from '@/lib/dailyContext'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import type { SupabaseClient } from '@supabase/supabase-js'

const TODAY = localDateStr()

const CARD_GRADIENTS = [
  'linear-gradient(135deg, rgba(180,120,130,0.28), rgba(140,90,120,0.18))',
  'linear-gradient(135deg, rgba(160,140,200,0.28), rgba(120,90,160,0.18))',
  'linear-gradient(135deg, rgba(180,160,120,0.28), rgba(140,110,80,0.18))',
]

const MOOD_COLORS: Record<string, string> = {
  rough: '#9370ab', low: '#8899b8', okay: 'rgba(var(--mc),0.6)',
  good: 'rgba(var(--rc),0.8)', great: '#b8922a',
}
const MOOD_LABEL: Record<string, string> = {
  rough: 'rough', low: 'low', okay: 'okay', good: 'good', great: 'great',
}
const ENERGY_LABEL: Record<string, string> = { low: 'low energy', medium: 'medium energy', high: 'high energy' }

interface CheckIn {
  mood: string | null
  energy: string | null
  bodyFeel: string | null
  note: string | null
}

export default function ReflectPage() {
  const router = useRouter()
  const { intention, energy: ctxEnergy, affirmation } = useDailyContext()
  const [checkIn, setCheckIn]         = useState<CheckIn | null>(null)
  const [todayEntry, setTodayEntry]   = useState<string | null>(null)
  const [loaded, setLoaded]           = useState(false)
  const sbRef  = useRef<SupabaseClient | null>(null)
  const uidRef = useRef<string | null>(null)

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const [{ data: ci }, { data: je }] = await Promise.all([
        sb.from('check_ins').select('mood,energy,body_feel,note').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
        sb.from('journal_entries').select('content').eq('user_id', user.id).eq('date', TODAY).maybeSingle(),
      ])
      if (ci) setCheckIn({ mood: ci.mood, energy: ci.energy, bodyFeel: ci.body_feel, note: ci.note })
      setTodayEntry(je?.content ?? null)
      setLoaded(true)
    }
    boot()
  }, [])

  const checkedIn = !!checkIn?.mood

  function greeting() {
    const h = new Date().getHours()
    if (h < 12) return 'good morning'
    if (h < 17) return 'good afternoon'
    return 'good evening'
  }

  return (
    <>
    <div className="min-h-screen pb-28 page-enter">
      <TopNav />
      <main style={{ maxWidth: 430, margin: '0 auto', padding: 'calc(env(safe-area-inset-top,0px) + 80px) 22px 48px' }}>

        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>
            {greeting()}
          </div>
          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2, margin: 0 }}>
            how are you <em style={{ color: 'var(--rose)' }}>doing?</em>
          </h1>
          {intention && (
            <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 14, color: 'rgba(var(--mc),0.5)', marginTop: 6, lineHeight: 1.4 }}>
              {intention.length > 60 ? intention.slice(0, 60).trimEnd() + '…' : intention}
            </p>
          )}
        </div>

        {/* ── Check-in card ── */}
        <button
          onClick={() => router.push('/self')}
          style={{
            width: '100%', cursor: 'pointer', textAlign: 'left',
            background: checkedIn ? CARD_GRADIENTS[0] : 'var(--glass)',
            backdropFilter: 'blur(12px)',
            border: checkedIn ? '1px solid rgba(var(--rc),0.18)' : '1px solid var(--line)',
            borderRadius: 20, padding: '18px 20px', marginBottom: 10,
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: checkedIn ? 'rgba(var(--rc),0.15)' : 'rgba(var(--rc),0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="var(--rose)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', marginBottom: 3 }}>
                daily check-in
              </div>
              {checkedIn ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {checkIn.mood && (
                    <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.4px', textTransform: 'uppercase', color: MOOD_COLORS[checkIn.mood] ?? 'var(--soft)' }}>
                      {MOOD_LABEL[checkIn.mood] ?? checkIn.mood}
                    </span>
                  )}
                  {checkIn.energy && (
                    <span style={{ fontSize: 10, color: 'var(--soft)' }}>· {ENERGY_LABEL[checkIn.energy] ?? checkIn.energy}</span>
                  )}
                  {checkIn.bodyFeel && (
                    <span style={{ fontSize: 10, color: 'var(--soft)' }}>· {checkIn.bodyFeel}</span>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--soft)', lineHeight: 1.4 }}>
                  {loaded ? 'tap to check in with yourself' : 'loading…'}
                </div>
              )}
            </div>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 4 }}>
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
          {checkIn?.note && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(var(--rc),0.1)', fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', lineHeight: 1.5 }}>
              &ldquo;{checkIn.note.length > 100 ? checkIn.note.slice(0, 100).trimEnd() + '…' : checkIn.note}&rdquo;
            </div>
          )}
        </button>

        {/* ── Affirmation card ── */}
        <button
          onClick={() => router.push('/affirmations')}
          style={{
            width: '100%', cursor: 'pointer', textAlign: 'left',
            background: CARD_GRADIENTS[1],
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(var(--pc),0.18)',
            borderRadius: 20, padding: '18px 20px', marginBottom: 10,
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: 'rgba(var(--pc),0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="rgba(var(--pc),0.85)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--plum)', fontFamily: 'DM Sans, sans-serif', marginBottom: 3 }}>
                affirmations
              </div>
              <div style={{ fontSize: 12, color: 'var(--soft)', lineHeight: 1.5, fontStyle: affirmation ? 'italic' : 'normal', fontFamily: affirmation ? 'Cormorant Garamond, serif' : 'DM Sans, sans-serif' }}>
                {affirmation
                  ? (affirmation.length > 80 ? affirmation.slice(0, 80).trimEnd() + '…' : affirmation)
                  : 'your daily words of encouragement'}
              </div>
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
            background: todayEntry ? CARD_GRADIENTS[2] : 'var(--glass)',
            backdropFilter: 'blur(12px)',
            border: todayEntry ? '1px solid rgba(200,168,112,0.25)' : '1px solid var(--line)',
            borderRadius: 20, padding: '18px 20px', marginBottom: 10,
          } as React.CSSProperties}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 14, background: todayEntry ? 'rgba(200,168,112,0.2)' : 'rgba(var(--mc),0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={todayEntry ? '#987020' : 'var(--soft)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67"/>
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
    </>
  )
}
