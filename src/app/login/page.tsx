'use client'

import { useState } from 'react'
import { tryCreateClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode]         = useState<'sign-in' | 'sign-up'>('sign-in')
  const [loading, setLoading]   = useState(false)
  const [message, setMessage]   = useState('')
  const [error, setError]       = useState('')
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    const supabase = tryCreateClient()
    if (!supabase) {
      setError('Supabase is not configured yet — add your env vars to .env.local')
      setLoading(false)
      return
    }

    if (mode === 'sign-in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setError(error.message)
      } else {
        router.push('/today')
        router.refresh()
      }
    } else {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) {
        setError(error.message)
      } else {
        setMessage('check your email to confirm your account')
      }
    }

    setLoading(false)
  }

  return (
    <div
      className="bg-haven min-h-screen flex items-center justify-center px-6"
    >
      <div style={{ width: '100%', maxWidth: 380 }}>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 36, color: 'var(--mauve)', fontWeight: 300, marginBottom: 8 }}>
            haven <span style={{ fontStyle: 'normal', fontSize: 18 }}>✦</span>
          </h1>
          <p style={{ fontSize: 12, color: 'var(--soft)', letterSpacing: '0.5px' }}>your personal space</p>
        </div>

        {/* Card */}
        <div
          style={{
            background: 'var(--glass)', backdropFilter: 'blur(20px)',
            border: 'none', borderRadius: 24,
            padding: '28px 26px',
            boxShadow: '0 4px 32px rgba(196,120,128,0.1)',
          }}
        >
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--plum)', marginBottom: 22, fontWeight: 300 }}>
            {mode === 'sign-in' ? 'welcome back' : 'create account'}
          </h2>

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', display: 'block', marginBottom: 6 }}>
                email
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
                inputMode="email"
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                style={{
                  width: '100%', background: 'var(--field)',
                  border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
                  padding: '11px 14px', fontSize: 16, color: 'var(--plum)', outline: 'none',
                  fontFamily: 'DM Sans, sans-serif',
                }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', display: 'block', marginBottom: 6 }}>
                password
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="done"
                style={{
                  width: '100%', background: 'var(--field)',
                  border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
                  padding: '11px 14px', fontSize: 16, color: 'var(--plum)', outline: 'none',
                  fontFamily: 'DM Sans, sans-serif',
                }}
              />
            </div>

            {error && (
              <div style={{ fontSize: 12, color: 'var(--rose)', marginBottom: 14, padding: '8px 12px', background: 'rgba(196,120,128,0.08)', borderRadius: 10 }}>
                {error}
              </div>
            )}
            {message && (
              <div style={{ fontSize: 12, color: 'var(--sage-d)', marginBottom: 14, padding: '8px 12px', background: 'rgba(168,187,160,0.2)', borderRadius: 10 }}>
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%', padding: '13px', borderRadius: 14, border: 'none',
                background: loading ? 'rgba(196,120,128,0.4)' : 'linear-gradient(135deg, var(--rose), var(--mauve))',
                color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600,
                cursor: loading ? 'not-allowed' : 'pointer', transition: 'opacity 0.2s',
              }}
            >
              {loading ? '...' : mode === 'sign-in' ? 'sign in' : 'create account'}
            </button>
          </form>

          <div style={{ textAlign: 'center', marginTop: 18 }}>
            <button
              onClick={() => { setMode(m => m === 'sign-in' ? 'sign-up' : 'sign-in'); setError(''); setMessage('') }}
              style={{ background: 'none', border: 'none', fontSize: 12, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
            >
              {mode === 'sign-in' ? "don't have an account? sign up" : 'already have an account? sign in'}
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}
