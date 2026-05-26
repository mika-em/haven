'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { tryCreateClient } from '@/lib/supabase'
import { DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE } from '@/lib/schedule'

export default function OnboardingPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const sb = tryCreateClient()
    if (!sb) { router.replace('/login'); return }
    sb.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.replace('/login'); return }
      setChecking(false)
    })
  }, [router])

  async function handleBegin() {
    setLoading(true)
    const sb = tryCreateClient()
    if (!sb) { router.replace('/login'); return }
    const { data: { user } } = await sb.auth.getUser()
    if (!user) { router.replace('/login'); return }

    await sb.from('user_settings').upsert({
      user_id: user.id,
      morning_routine: DEFAULT_MORNING_ROUTINE,
      evening_routine: DEFAULT_EVENING_ROUTINE,
      onboarded: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })

    router.replace('/today')
  }

  if (checking) return null

  return (
    <div style={{
      minHeight: '100svh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '24px', background: 'var(--bg)',
    }}>
      <div style={{ width: '100%', maxWidth: 380, textAlign: 'center' }}>

        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
          fontSize: 42, color: 'var(--mauve)', fontWeight: 300, marginBottom: 8,
        }}>
          haven <span style={{ fontStyle: 'normal', fontSize: 22 }}>✦</span>
        </h1>
        <p style={{ fontSize: 12, color: 'var(--soft)', letterSpacing: '0.5px', marginBottom: 40 }}>
          your gentle daily companion
        </p>

        <div style={{
          background: 'var(--glass)', backdropFilter: 'blur(20px)',
          borderRadius: 24, padding: '32px 26px',
          boxShadow: '0 4px 32px rgba(var(--rc),0.1)',
          marginBottom: 20, textAlign: 'left',
        }}>
          <p style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontSize: 24, color: 'var(--plum)', fontWeight: 300,
            marginBottom: 16, lineHeight: 1.3,
          }}>
            welcome.
          </p>
          <p style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.7, marginBottom: 12 }}>
            haven helps you move through each day with intention — one gentle step at a time.
          </p>
          <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.7, marginBottom: 20 }}>
            we&apos;ll set up a simple morning and evening rhythm to get you started. you can always adjust them later from settings.
          </p>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>
              your default rhythm
            </p>
            {[...DEFAULT_MORNING_ROUTINE, ...DEFAULT_EVENING_ROUTINE].map((card, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '6px 0',
                borderBottom: i < DEFAULT_MORNING_ROUTINE.length + DEFAULT_EVENING_ROUTINE.length - 1
                  ? '1px solid rgba(var(--rc),0.06)' : 'none',
              }}>
                <span style={{ fontSize: 11, color: 'var(--soft)', minWidth: 36, fontVariantNumeric: 'tabular-nums' }}>
                  {card.time}
                </span>
                <span style={{ fontSize: 13, color: 'var(--plum)' }}>{card.label}</span>
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={handleBegin}
          disabled={loading}
          style={{
            width: '100%', padding: '14px', borderRadius: 14, border: 'none',
            background: loading ? 'rgba(var(--rc),0.4)' : 'linear-gradient(135deg, var(--rose), var(--mauve))',
            color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer', transition: 'opacity 0.2s',
          }}
        >
          {loading ? '...' : 'begin my haven'}
        </button>

        <p style={{ fontSize: 11, color: 'var(--soft)', marginTop: 14, lineHeight: 1.5 }}>
          you can customize your routines anytime from the me tab
        </p>
      </div>
    </div>
  )
}
