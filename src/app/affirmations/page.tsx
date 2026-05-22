'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { useAffirmations } from '@/lib/affirmations'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'

function shuffle(len: number): number[] {
  const arr = Array.from({ length: len }, (_, i) => i)
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill={filled ? 'var(--rose)' : 'none'} stroke={filled ? 'var(--rose)' : 'rgba(196,120,128,0.5)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
  )
}

export default function AffirmationsPage() {
  const { affirmations, pinned, add, remove, pin } = useAffirmations()
  const [mode,        setMode]        = useState<'cards' | 'manage'>('cards')
  const [rawIdx,      setRawIdx]      = useState(0)
  const [shuffled,    setShuffled]    = useState(false)
  const [order,       setOrder]       = useState<number[]>([])
  const [visible,     setVisible]     = useState(true)
  const [adding,      setAdding]      = useState(false)
  const [draft,       setDraft]       = useState('')
  const [reflections, setReflections] = useState<Record<string, string>>({})
  const sbRef         = useRef<SupabaseClient | null>(null)
  const userIdRef     = useRef<string | null>(null)
  const allReflRef    = useRef<Record<string, string>>({})
  const saveTimer     = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    async function load() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return
      sbRef.current = sb; userIdRef.current = user.id
      const { data } = await sb.from('user_settings')
        .select('affirmation_reflections')
        .eq('user_id', user.id)
        .maybeSingle()
      if (data?.affirmation_reflections && typeof data.affirmation_reflections === 'object') {
        const r = data.affirmation_reflections as Record<string, string>
        allReflRef.current = r
        setReflections(r)
      }
    }
    load()
  }, [])

  useEffect(() => {
    if (affirmations.length > 0) setOrder(shuffle(affirmations.length))
  }, [affirmations.length])

  function handleReflectionChange(affirmation: string, value: string) {
    const next = { ...allReflRef.current, [affirmation]: value }
    allReflRef.current = next
    setReflections(next)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (sbRef.current && userIdRef.current) {
        sbRef.current.from('user_settings').upsert(
          { user_id: userIdRef.current, affirmation_reflections: next, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        ).then(() => {})
      }
    }, 800)
  }

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  const total      = affirmations.length
  const displayIdx = total === 0 ? 0
    : shuffled && order.length === total ? order[rawIdx % total] : rawIdx % total
  const current    = affirmations[displayIdx] ?? ''
  const isPinned   = pinned === current

  const go = useCallback((dir: 1 | -1) => {
    setVisible(false)
    setTimeout(() => {
      setRawIdx(i => (i + dir + total) % total)
      setVisible(true)
    }, 200)
  }, [total])

  function toggleShuffle() {
    if (!shuffled) setOrder(shuffle(affirmations.length))
    setShuffled(s => !s)
    setRawIdx(0)
  }

  function handleTap(e: React.MouseEvent<HTMLDivElement>) {
    go(e.clientX < window.innerWidth / 2 ? -1 : 1)
  }

  function togglePin() {
    pin(isPinned ? null : current)
  }

  return (
    <>
      <style>{`
        @keyframes breatheOrb {
          0%, 100% { opacity: 0.38; transform: translate(-50%, -55%) scale(1); }
          50%       { opacity: 0.62; transform: translate(-50%, -55%) scale(1.28); }
        }
        @keyframes breatheOrb2 {
          0%, 100% { opacity: 0.22; transform: translate(-50%, -45%) scale(1.1); }
          50%       { opacity: 0.38; transform: translate(-50%, -45%) scale(0.82); }
        }
        @keyframes affirmIn {
          from { opacity: 0; transform: translateY(14px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes heartPop {
          0%   { transform: scale(1); }
          40%  { transform: scale(1.35); }
          70%  { transform: scale(0.9); }
          100% { transform: scale(1); }
        }
        .heart-pop { animation: heartPop 0.35s ease both; }
      `}</style>

      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main">

          {mode === 'cards' ? (
            <>
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 4 }}>affirmations</div>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.1 }}>
                    your <em style={{ color: 'var(--mauve)' }}>practice</em>
                  </div>
                </div>
                <button
                  onClick={() => setMode('manage')}
                  style={{ marginTop: 4, padding: '7px 14px', borderRadius: 10, border: '1px solid rgba(196,120,128,0.2)', background: 'transparent', color: 'var(--soft)', fontSize: 11, fontWeight: 500, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                >
                  manage
                </button>
              </div>

              {/* Card */}
              <div
                onClick={handleTap}
                style={{
                  position: 'relative',
                  borderRadius: 28,
                  overflow: 'hidden',
                  background: 'linear-gradient(160deg, rgba(238,200,200,0.18) 0%, rgba(168,184,208,0.12) 100%)',
                  border: '1px solid rgba(196,120,128,0.14)',
                  padding: '60px 36px 56px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  minHeight: 300,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                {/* Orb layer 1 — rose */}
                <div style={{
                  position: 'absolute', top: '50%', left: '50%',
                  width: 320, height: 320, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(238,180,180,0.9) 0%, rgba(220,140,150,0.55) 40%, transparent 72%)',
                  animation: 'breatheOrb 5.5s ease-in-out infinite',
                  pointerEvents: 'none',
                }} />
                {/* Orb layer 2 — lavender */}
                <div style={{
                  position: 'absolute', top: '50%', left: '50%',
                  width: 260, height: 260, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(168,150,210,0.55) 0%, rgba(168,184,208,0.3) 50%, transparent 72%)',
                  animation: 'breatheOrb2 5.5s ease-in-out infinite',
                  pointerEvents: 'none',
                }} />

                {/* Counter */}
                {total > 0 && (
                  <div style={{ position: 'absolute', top: 18, right: 20, fontSize: 10, color: 'rgba(138,88,104,0.45)', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.5px', fontWeight: 500 }}>
                    {displayIdx + 1} / {total}
                  </div>
                )}

                {/* Affirmation */}
                {total > 0 && (
                  <p
                    key={displayIdx}
                    style={{
                      position: 'relative', zIndex: 1,
                      fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic',
                      fontSize: 28,
                      color: 'var(--plum)',
                      lineHeight: 1.65,
                      margin: 0,
                      textAlign: 'center',
                      maxWidth: 300,
                      opacity: visible ? 1 : 0,
                      transform: visible ? 'translateY(0)' : 'translateY(10px)',
                      transition: 'opacity 0.2s ease, transform 0.2s ease',
                    }}
                  >
                    {current}
                  </p>
                )}
              </div>

              {/* Controls row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
                <button
                  onClick={() => go(-1)}
                  style={{ width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(196,120,128,0.2)', background: 'rgba(238,200,200,0.1)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mauve)', fontSize: 18, flexShrink: 0 }}
                >
                  ←
                </button>

                <div style={{ display: 'flex', gap: 8 }}>
                  {/* Set as daily */}
                  <button
                    onClick={togglePin}
                    title={isPinned ? 'remove as daily affirmation' : 'set as daily affirmation'}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 12, border: `1.5px solid ${isPinned ? 'rgba(196,120,128,0.5)' : 'rgba(196,120,128,0.18)'}`, background: isPinned ? 'rgba(238,200,200,0.25)' : 'transparent', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, color: isPinned ? 'var(--rose)' : 'var(--soft)', transition: 'all 0.15s' }}
                  >
                    <HeartIcon filled={isPinned} />
                    {isPinned ? 'today\'s' : 'set daily'}
                  </button>

                  {/* Shuffle */}
                  <button
                    onClick={toggleShuffle}
                    style={{ padding: '9px 16px', borderRadius: 12, border: `1.5px solid ${shuffled ? 'rgba(196,120,128,0.5)' : 'rgba(196,120,128,0.18)'}`, background: shuffled ? 'rgba(238,200,200,0.22)' : 'transparent', fontSize: 11, fontWeight: 600, color: shuffled ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}
                  >
                    ✦ shuffle
                  </button>
                </div>

                <button
                  onClick={() => go(1)}
                  style={{ width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(196,120,128,0.2)', background: 'rgba(238,200,200,0.1)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mauve)', fontSize: 18, flexShrink: 0 }}
                >
                  →
                </button>
              </div>

              {/* Reflection micro-prompt */}
              {total > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 8, opacity: 0.7 }}>
                    what does this mean for you today?
                  </div>
                  <textarea
                    key={current}
                    value={reflections[current] ?? ''}
                    onChange={e => handleReflectionChange(current, e.target.value)}
                    placeholder="write your thoughts..."
                    rows={3}
                    autoCapitalize="none"
                    style={{
                      width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)',
                      border: '1px solid rgba(196,120,128,0.14)', borderRadius: 16,
                      padding: '13px 16px', fontSize: 15, color: 'var(--plum)', outline: 'none',
                      resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic', boxSizing: 'border-box',
                    } as React.CSSProperties}
                  />
                  {reflections[current] && (
                    <div style={{ textAlign: 'right', fontSize: 9, color: 'rgba(138,88,104,0.4)', marginTop: 4, fontFamily: 'DM Sans, sans-serif' }}>saved ✦</div>
                  )}
                </div>
              )}

              {/* Daily label */}
              {pinned && (
                <div style={{ textAlign: 'center', fontSize: 11, color: 'rgba(138,88,104,0.45)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', marginTop: 16 }}>
                  ✦ showing on all pages today ✦
                </div>
              )}
            </>
          ) : (
            <>
              {/* Manage header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 4 }}>affirmations</div>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)' }}>
                    manage <em style={{ color: 'var(--mauve)' }}>your list</em>
                  </div>
                </div>
                <button
                  onClick={() => setMode('cards')}
                  style={{ marginTop: 4, padding: '7px 14px', borderRadius: 10, border: '1px solid rgba(196,120,128,0.2)', background: 'rgba(238,200,200,0.15)', color: 'var(--mauve)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                >
                  ✦ practice
                </button>
              </div>

              <p style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.6, opacity: 0.7 }}>
                tap the heart on any card to set it as your daily affirmation shown across the app.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {affirmations.map((a, i) => {
                  const isCurrentlyPinned = pinned === a
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: isCurrentlyPinned ? 'rgba(238,200,200,0.18)' : 'var(--glass)', borderRadius: 12, padding: '10px 14px', border: isCurrentlyPinned ? '1px solid rgba(196,120,128,0.22)' : 'none', transition: 'background 0.2s' }}>
                      <button onClick={() => pin(isCurrentlyPinned ? null : a)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                        <HeartIcon filled={isCurrentlyPinned} />
                      </button>
                      <span style={{ flex: 1, fontSize: 13, color: 'var(--plum)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', lineHeight: 1.4 }}>{a}</span>
                      <button onClick={() => { if (isCurrentlyPinned) pin(null); remove(i) }} style={{ background: 'none', border: 'none', color: 'rgba(196,120,128,0.3)', cursor: 'pointer', fontSize: 14, flexShrink: 0, lineHeight: 1, padding: '0 2px' }}>✕</button>
                    </div>
                  )
                })}
              </div>

              {adding ? (
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <textarea
                    autoFocus value={draft} onChange={e => setDraft(e.target.value)}
                    placeholder="I am..."
                    rows={2} autoCapitalize="none" enterKeyHint="done"
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (draft.trim()) { add(draft); setDraft(''); setAdding(false) } } }}
                    style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(196,120,128,0.2)', borderRadius: 12, padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', resize: 'none', lineHeight: 1.5 }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button onClick={() => { if (draft.trim()) { add(draft); setDraft(''); setAdding(false) } }} style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>add</button>
                    <button onClick={() => { setAdding(false); setDraft('') }} style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: 'rgba(196,120,128,0.08)', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>cancel</button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setAdding(true)}
                  style={{ width: '100%', padding: '11px', borderRadius: 14, border: '1px dashed rgba(196,120,128,0.3)', background: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  <span style={{ fontSize: 16, lineHeight: 1, color: 'rgba(196,120,128,0.5)' }}>+</span>
                  add an affirmation
                </button>
              )}
            </>
          )}

        </main>
        <BottomNav />
      </div>
    </>
  )
}
