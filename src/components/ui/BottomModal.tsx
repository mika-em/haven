'use client'

import ModalOverlay from './ModalOverlay'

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
  return (
    <ModalOverlay onClose={onClose}>
      <div
        style={{
          background: 'var(--surface)',
          borderRadius: '20px',
          padding: '24px 22px 28px',
          width: '100%', maxWidth: 430,
          maxHeight: '90dvh', overflowY: 'auto', WebkitOverflowScrolling: 'touch',
          animation: 'fadeIn 0.2s ease both',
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
    </ModalOverlay>
  )
}
