'use client'

import { useEffect, useRef } from 'react'

interface BottomModalProps {
  title: string
  onClose: () => void
  onSave: () => void
  saveLabel?: string
  saveDisabled?: boolean
  children: React.ReactNode
}

export default function BottomModal({
  title, onClose, onSave,
  saveLabel = 'save', saveDisabled = false, children,
}: BottomModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null)

  // Shift the sheet up when the software keyboard opens (iOS/Android)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    function onResize() {
      if (!sheetRef.current) return
      const offset = window.innerHeight - vv!.height - vv!.offsetTop
      sheetRef.current.style.transform = offset > 0 ? `translateY(-${offset}px)` : ''
    }
    vv.addEventListener('resize', onResize)
    vv.addEventListener('scroll', onResize)
    return () => { vv.removeEventListener('resize', onResize); vv.removeEventListener('scroll', onResize) }
  }, [])

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(61,40,48,0.32)',
        backdropFilter: 'blur(6px)',
        zIndex: 200,
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <div
        ref={sheetRef}
        style={{
          background: 'var(--surface)',
          borderRadius: '24px 24px 0 0',
          padding: `24px 22px calc(env(safe-area-inset-bottom, 0px) + 32px)`,
          width: '100%', maxWidth: 430,
          maxHeight: '90dvh', overflowY: 'auto', WebkitOverflowScrolling: 'touch',
          animation: 'slideUp 0.25s ease both',
          transition: 'transform 0.15s ease',
          willChange: 'transform',
        }}
      >
        <h3 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: 20, color: 'var(--mauve)', marginBottom: 18,
          fontStyle: 'italic', fontWeight: 300,
        }}>
          {title}
        </h3>

        {children}

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, padding: 13, borderRadius: 14, border: 'none',
              background: 'rgba(var(--rc),0.1)', color: 'var(--soft)',
              fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
          >
            cancel
          </button>
          <button
            onClick={onSave}
            disabled={saveDisabled}
            style={{
              flex: 1, padding: 13, borderRadius: 14, border: 'none',
              background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
              color: 'white', fontFamily: 'DM Sans, sans-serif',
              fontSize: 13, fontWeight: 600, cursor: saveDisabled ? 'not-allowed' : 'pointer',
              opacity: saveDisabled ? 0.45 : 1,
            }}
          >
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
