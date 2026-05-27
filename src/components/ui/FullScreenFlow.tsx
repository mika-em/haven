'use client'

import { useState } from 'react'

export interface FlowStep {
  content: React.ReactNode
  skippable?: boolean
  canAdvance?: boolean
  nextLabel?: string
  onSkip?: () => void
}

interface FullScreenFlowProps {
  steps: FlowStep[]
  onClose: () => void
  onComplete: () => void | Promise<void>
  completionLine?: string
  hasPartialData?: boolean
  onStepChange?: (step: number) => void
}

export function FullScreenFlow({
  steps,
  onClose,
  onComplete,
  completionLine = 'complete ✦',
  hasPartialData = false,
  onStepChange,
}: FullScreenFlowProps) {
  const [step,        setStep]        = useState(0)
  const [animKey,     setAnimKey]     = useState(0)
  const [dir,         setDir]         = useState<'fwd' | 'back'>('fwd')
  const [completing,  setCompleting]  = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const current    = steps[step]
  const isFirst    = step === 0
  const isLast     = step === steps.length - 1
  const canAdvance = current?.canAdvance !== false

  function advance(nextStep: number, direction: 'fwd' | 'back') {
    setDir(direction)
    setAnimKey(k => k + 1)
    setStep(nextStep)
    onStepChange?.(nextStep)
  }

  function goNext()  { isLast ? handleComplete() : advance(step + 1, 'fwd') }
  function goSkip()  { current?.onSkip?.(); isLast ? handleComplete() : advance(step + 1, 'fwd') }
  function goBack()  { if (!isFirst) advance(step - 1, 'back') }

  function handleClose() {
    if (hasPartialData) setShowConfirm(true)
    else onClose()
  }

  async function handleComplete() {
    setCompleting(true)
    try { await onComplete() } catch {}
    setTimeout(() => onClose(), 1500)
  }

  const slideAnim = dir === 'fwd' ? 'fsf-slide-right' : 'fsf-slide-left'

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 300,
      background: 'var(--cream)',
      display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top, 20px)',
      animation: 'fsf-fade 0.3s ease both',
    }}>
      <style>{`
        @keyframes fsf-fade { from{opacity:0} to{opacity:1} }
        @keyframes fsf-slide-right { from{opacity:0;transform:translateX(28px)} to{opacity:1;transform:translateX(0)} }
        @keyframes fsf-slide-left  { from{opacity:0;transform:translateX(-28px)} to{opacity:1;transform:translateX(0)} }
        @keyframes fsf-done { 0%{opacity:0;transform:scale(0.96)} 25%{opacity:1;transform:scale(1)} 80%{opacity:1} 100%{opacity:0;transform:scale(1.02)} }
      `}</style>

      {/* Exit confirmation */}
      {showConfirm && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 20,
          background: 'rgba(61,40,48,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '0 32px',
        }}>
          <div style={{ background: 'var(--cream)', borderRadius: 20, padding: '28px 24px', width: '100%', maxWidth: 300 }}>
            <p style={{
              fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
              fontSize: 18, color: 'var(--mauve)', textAlign: 'center',
              lineHeight: 1.5, margin: '0 0 20px',
            }}>
              leave this flow? your progress won&apos;t be saved.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setShowConfirm(false)}
                style={{ flex: 1, padding: '12px', borderRadius: 14, border: 'none', background: 'rgba(var(--rc),0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 14, cursor: 'pointer' }}
              >stay</button>
              <button
                onClick={onClose}
                style={{ flex: 1, padding: '12px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
              >leave</button>
            </div>
          </div>
        </div>
      )}

      {/* Completion flash */}
      {completing && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--cream)',
          animation: 'fsf-done 1.6s ease both',
          pointerEvents: 'none',
        }}>
          <p style={{
            fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
            fontSize: 26, color: 'var(--mauve)', textAlign: 'center',
          }}>{completionLine}</p>
        </div>
      )}

      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '12px 16px 0' }}>
        <button
          onClick={handleClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px', color: 'var(--soft)', fontSize: 20, opacity: 0.5, lineHeight: 1, fontFamily: 'DM Sans, sans-serif' }}
        >✕</button>
        {!isFirst && (
          <button
            onClick={goBack}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px 10px', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 15, opacity: 0.55 }}
          >←</button>
        )}
      </div>

      {/* Progress dots */}
      <div style={{ display: 'flex', gap: 5, justifyContent: 'center', padding: '16px 0 0' }}>
        {steps.map((_, i) => (
          <div key={i} style={{
            width: i === step ? 18 : 6, height: 6, borderRadius: 3,
            background: i === step ? 'var(--rose)' : i < step ? 'rgba(var(--rc),0.45)' : 'rgba(var(--rc),0.15)',
            transition: 'all 0.25s',
          }} />
        ))}
      </div>

      {/* Step content */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: '0 32px', overflowY: 'auto',
      }}>
        <div key={animKey} style={{
          width: '100%', maxWidth: 320,
          animation: `${slideAnim} 0.25s ease both`,
        }}>
          {current?.content}
        </div>
      </div>

      {/* Bottom nav */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: 'calc(env(safe-area-inset-bottom, 0px) + 24px) 32px 24px',
      }}>
        {current?.skippable
          ? <button onClick={goSkip} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)', opacity: 0.6, padding: '4px 0' }}>skip</button>
          : <div />
        }
        <button
          onClick={isLast ? handleComplete : goNext}
          disabled={!canAdvance}
          style={{
            padding: '12px 22px', borderRadius: 16, border: 'none',
            background: canAdvance ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(var(--rc),0.2)',
            color: canAdvance ? 'white' : 'var(--soft)',
            fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600,
            cursor: canAdvance ? 'pointer' : 'not-allowed',
            opacity: canAdvance ? 1 : 0.5, transition: 'all 0.2s',
          }}
        >
          {isLast ? (current?.nextLabel ?? 'save ✓') : 'next →'}
        </button>
      </div>
    </div>
  )
}
