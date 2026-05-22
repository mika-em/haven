'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { useAffirmations } from '@/lib/affirmations'
import { tryCreateClient } from '@/lib/supabase'
import { useDailyContext } from '@/lib/dailyContext'
import type { SupabaseClient } from '@supabase/supabase-js'

const CARD_GRADIENTS: [string, string][] = [
  ['rgba(200,150,160,0.55)', 'rgba(160,120,170,0.35)'],   // rose -> lavender
  ['rgba(140,170,200,0.50)', 'rgba(100,140,180,0.30)'],   // sky -> blue
  ['rgba(160,190,160,0.50)', 'rgba(120,160,130,0.32)'],   // sage -> green
  ['rgba(210,180,140,0.50)', 'rgba(180,150,110,0.30)'],   // warm amber
  ['rgba(180,150,200,0.52)', 'rgba(140,110,180,0.32)'],   // lavender -> purple
  ['rgba(200,170,150,0.48)', 'rgba(170,140,120,0.28)'],   // peach -> terracotta
  ['rgba(150,190,185,0.50)', 'rgba(110,160,155,0.30)'],   // teal -> seafoam
  ['rgba(190,160,190,0.50)', 'rgba(160,130,160,0.30)'],   // mauve -> dusty rose
]

function shuffle(len: number): number[] {
  const arr = Array.from({ length: len }, (_, i) => i)
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function HeartIcon({ filled, white }: { filled: boolean; white?: boolean }) {
  if (white) {
    return (
      <svg viewBox="0 0 24 24" width={16} height={16} fill={filled ? 'rgba(255,255,255,0.9)' : 'none'} stroke="rgba(255,255,255,0.7)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill={filled ? 'var(--rose)' : 'none'} stroke={filled ? 'var(--rose)' : 'rgba(var(--rc),0.5)'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
  )
}

export default function AffirmationsPage() {
  const { affirmations, pinned, add, remove, pin } = useAffirmations()
  const { affirmation: morningAffirmation } = useDailyContext()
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

  const touchStartX = useRef(0)
  const touchStartY = useRef(0)

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
  }

  function handleTouchEnd(e: React.TouchEvent) {
    const dx = e.changedTouches[0].clientX - touchStartX.current
    const dy = e.changedTouches[0].clientY - touchStartY.current
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
      go(dx < 0 ? 1 : -1)
    }
  }

  function togglePin() {
    pin(isPinned ? null : current)
  }

  const cardGradient = CARD_GRADIENTS[rawIdx % CARD_GRADIENTS.length]

  return (
    <>
      <style>{`
        @keyframes orbDrift1 {
          0%   { transform: translate(0, 0) scale(1); }
          33%  { transform: translate(18px, -22px) scale(1.04); }
          66%  { transform: translate(-12px, 14px) scale(0.97); }
          100% { transform: translate(0, 0) scale(1); }
        }
        @keyframes orbDrift2 {
          0%   { transform: translate(0, 0) scale(1); }
          40%  { transform: translate(-20px, 18px) scale(1.05); }
          70%  { transform: translate(10px, -10px) scale(0.96); }
          100% { transform: translate(0, 0) scale(1); }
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

      <div className="min-h-screen pb-28 page-enter">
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
                  style={{ marginTop: 4, padding: '7px 14px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'transparent', color: 'var(--soft)', fontSize: 11, fontWeight: 500, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                >
                  manage
                </button>
              </div>

              {/* Morning affirmation banner */}
              {morningAffirmation && (
                <div style={{
                  background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(12px)',
                  border: '1px solid rgba(255,255,255,0.2)', borderRadius: 16,
                  padding: '10px 16px', marginBottom: 16, textAlign: 'center',
                }}>
                  <div style={{ fontSize: 9, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'rgba(var(--mc),0.55)', marginBottom: 4 }}>this morning you chose</div>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 15, color: 'var(--mauve)' }}>{morningAffirmation}</div>
                </div>
              )}

              {/* Card */}
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                style={{
                  position: 'relative',
                  borderRadius: 28,
                  overflow: 'hidden',
                  background: `linear-gradient(135deg, ${cardGradient[0]}, ${cardGradient[1]})`,
                  backdropFilter: 'blur(20px)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  boxShadow: '0 8px 32px rgba(61,40,48,0.12)',
                  padding: '70px 40px 64px',
                  userSelect: 'none',
                  minHeight: 280,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                  touchAction: 'pan-y',
                }}
              >
                {/* Orb layer 1 */}
                <div style={{
                  position: 'absolute', top: '50%', left: '50%',
                  width: 360, height: 360, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.06) 40%, transparent 72%)',
                  animation: 'orbDrift1 18s ease-in-out infinite',
                  pointerEvents: 'none',
                  transform: 'translate(-50%, -55%)',
                }} />
                {/* Orb layer 2 */}
                <div style={{
                  position: 'absolute', top: '50%', left: '50%',
                  width: 290, height: 290, borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 50%, transparent 72%)',
                  animation: 'orbDrift2 22s ease-in-out infinite',
                  pointerEvents: 'none',
                  transform: 'translate(-50%, -45%)',
                }} />

                {/* Counter */}
                {total > 0 && (
                  <div style={{ position: 'absolute', top: 20, right: 22, fontSize: 10, color: 'rgba(255,255,255,0.5)', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.5px', fontWeight: 500 }}>
                    {displayIdx + 1} / {total}
                  </div>
                )}

                {/* Swipe hint */}
                <div style={{ position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 5, alignItems: 'center', opacity: 0.4 }}>
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                  <span style={{ fontSize: 9, fontFamily: 'DM Sans, sans-serif', color: 'rgba(255,255,255,0.8)', letterSpacing: '1px' }}>swipe</span>
                  <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                </div>

                {/* Saved heart indicator */}
                {total > 0 && (
                  <div
                    style={{
                      position: 'absolute', bottom: 16, right: 18,
                      display: 'flex', alignItems: 'center', gap: 4,
                      opacity: isPinned ? 0.9 : 0.35,
                      transition: 'opacity 0.2s ease',
                    }}
                  >
                    <HeartIcon filled={isPinned} white />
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
                      fontSize: 26,
                      color: 'rgba(255,255,255,0.95)',
                      lineHeight: 1.7,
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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                <button
                  onClick={() => go(-1)}
                  style={{ width: 40, height: 40, borderRadius: '50%', border: '1px solid rgba(var(--rc),0.18)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', flexShrink: 0 }}
                >
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                </button>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={togglePin}
                    title={isPinned ? 'remove as daily affirmation' : 'set as daily affirmation'}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 12, border: `1.5px solid ${isPinned ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.18)'}`, background: isPinned ? 'rgba(var(--bc),0.25)' : 'transparent', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 600, color: isPinned ? 'var(--rose)' : 'var(--soft)', transition: 'all 0.15s' }}
                  >
                    <HeartIcon filled={isPinned} />
                    {isPinned ? 'today\'s' : 'set daily'}
                  </button>
                  <button
                    onClick={toggleShuffle}
                    style={{ padding: '9px 16px', borderRadius: 12, border: `1.5px solid ${shuffled ? 'rgba(var(--rc),0.5)' : 'rgba(var(--rc),0.18)'}`, background: shuffled ? 'rgba(var(--bc),0.22)' : 'transparent', fontSize: 11, fontWeight: 600, color: shuffled ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.15s' }}
                  >
                    shuffle
                  </button>
                </div>

                <button
                  onClick={() => go(1)}
                  style={{ width: 40, height: 40, borderRadius: '50%', border: '1px solid rgba(var(--rc),0.18)', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--soft)', flexShrink: 0 }}
                >
                  <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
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
                      border: '1px solid rgba(var(--rc),0.14)', borderRadius: 16,
                      padding: '13px 16px', fontSize: 15, color: 'var(--plum)', outline: 'none',
                      resize: 'none', lineHeight: 1.7, fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic', boxSizing: 'border-box',
                    } as React.CSSProperties}
                  />
                  {reflections[current] && (
                    <div style={{ textAlign: 'right', fontSize: 9, color: 'rgba(var(--mc),0.4)', marginTop: 4, fontFamily: 'DM Sans, sans-serif' }}>saved</div>
                  )}
                </div>
              )}

              {/* Daily label */}
              {pinned && (
                <div style={{ textAlign: 'center', fontSize: 11, color: 'rgba(var(--mc),0.45)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', marginTop: 16 }}>
                  showing on all pages today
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
                  style={{ marginTop: 4, padding: '7px 14px', borderRadius: 10, border: '1px solid rgba(var(--rc),0.2)', background: 'rgba(var(--bc),0.15)', color: 'var(--mauve)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
                >
                  practice
                </button>
              </div>

              <p style={{ fontSize: 11, color: 'var(--soft)', marginBottom: 16, lineHeight: 1.6, opacity: 0.7 }}>
                tap the heart on any card to set it as your daily affirmation shown across the app.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {affirmations.map((a, i) => {
                  const isCurrentlyPinned = pinned === a
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: isCurrentlyPinned ? 'rgba(var(--bc),0.18)' : 'var(--glass)', borderRadius: 12, padding: '10px 14px', border: isCurrentlyPinned ? '1px solid rgba(var(--rc),0.22)' : 'none', transition: 'background 0.2s' }}>
                      <button onClick={() => pin(isCurrentlyPinned ? null : a)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                        <HeartIcon filled={isCurrentlyPinned} />
                      </button>
                      <span style={{ flex: 1, fontSize: 13, color: 'var(--plum)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', lineHeight: 1.4 }}>{a}</span>
                      <button onClick={() => { if (isCurrentlyPinned) pin(null); remove(i) }} style={{ background: 'none', border: 'none', color: 'rgba(var(--rc),0.3)', cursor: 'pointer', fontSize: 14, flexShrink: 0, lineHeight: 1, padding: '0 2px' }}>x</button>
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
                    style={{ flex: 1, background: 'var(--field)', border: '1px solid rgba(var(--rc),0.2)', borderRadius: 12, padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', resize: 'none', lineHeight: 1.5 }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button onClick={() => { if (draft.trim()) { add(draft); setDraft(''); setAdding(false) } }} style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>add</button>
                    <button onClick={() => { setAdding(false); setDraft('') }} style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: 'rgba(var(--rc),0.08)', color: 'var(--soft)', fontSize: 11, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>cancel</button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setAdding(true)}
                  style={{ width: '100%', padding: '11px', borderRadius: 14, border: '1px dashed rgba(var(--rc),0.3)', background: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  <span style={{ fontSize: 16, lineHeight: 1, color: 'rgba(var(--rc),0.5)' }}>+</span>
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
