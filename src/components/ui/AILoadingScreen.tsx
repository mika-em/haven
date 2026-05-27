'use client'
import { useEffect, useState } from 'react'

interface AILoadingScreenProps {
  messages: string[]
  visible: boolean
  error?: boolean
  onRetry?: () => void
  onBack?: () => void
}

export default function AILoadingScreen({ messages, visible, error, onRetry, onBack }: AILoadingScreenProps) {
  const [msgIdx,    setMsgIdx]    = useState(0)
  const [msgOpacity,setMsgOpacity]= useState(1)
  const [timedOut,  setTimedOut]  = useState(false)

  useEffect(() => {
    if (!visible) {
      setMsgIdx(0)
      setMsgOpacity(1)
      setTimedOut(false)
    }
  }, [visible])

  useEffect(() => {
    if (!visible || error) return
    const id = setInterval(() => {
      setMsgOpacity(0)
      setTimeout(() => {
        setMsgIdx(prev => (prev + 1) % messages.length)
        setMsgOpacity(1)
      }, 350)
    }, 2000)
    return () => clearInterval(id)
  }, [visible, error, messages.length])

  useEffect(() => {
    if (!visible || error) return
    const id = setTimeout(() => setTimedOut(true), 15000)
    return () => clearTimeout(id)
  }, [visible, error])

  if (!visible) return null

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: '#f5f0eb',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
    }}>
      <style>{`
        @keyframes ai-dot { 0%,100%{opacity:0.2;transform:scale(0.85)} 50%{opacity:0.65;transform:scale(1.1)} }
      `}</style>

      {/* Logo fixed at top third */}
      <div style={{
        position: 'absolute', top: '28%', textAlign: 'center',
      }}>
        <div style={{
          fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
          fontSize: 26, color: '#7a4860', fontWeight: 300, letterSpacing: '0.05em',
        }}>
          haven{' '}
          <span style={{ fontSize: 13, verticalAlign: 'middle', fontStyle: 'normal' }}>✦</span>
        </div>
      </div>

      {error ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, padding: '0 44px', textAlign: 'center' }}>
          <p style={{
            fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
            fontSize: 20, color: '#7a4860', margin: 0, lineHeight: 1.6,
          }}>
            something didn&apos;t work.<br />want to try again?
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            {onRetry && (
              <button onClick={onRetry} style={{
                padding: '12px 28px', borderRadius: 14, border: 'none',
                background: 'rgba(122,72,96,0.13)', color: '#7a4860',
                fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600,
                cursor: 'pointer', letterSpacing: '0.2px',
              }}>
                try again
              </button>
            )}
            {onBack && (
              <button onClick={onBack} style={{
                background: 'none', border: 'none', color: 'rgba(122,72,96,0.5)',
                fontFamily: 'DM Sans, sans-serif', fontSize: 12,
                cursor: 'pointer', padding: 0,
              }}>
                go back
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
          <p style={{
            fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
            fontSize: 20, color: '#7a4860', margin: 0, lineHeight: 1.6,
            textAlign: 'center', padding: '0 44px',
            opacity: msgOpacity, transition: 'opacity 0.35s ease',
          }}>
            {timedOut ? "almost there, this one’s taking a moment…" : messages[msgIdx]}
          </p>

          <div style={{ display: 'flex', gap: 9 }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{
                width: 6, height: 6, borderRadius: '50%',
                background: '#c4687a',
                animation: `ai-dot 1.5s ease ${i * 0.22}s infinite`,
              }} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
