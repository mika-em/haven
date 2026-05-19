'use client'
import React from 'react'

interface State { hasError: boolean; message: string }

export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100svh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: 'var(--cream)', padding: '32px 24px', textAlign: 'center',
        }}>
          <div style={{ fontSize: 32, marginBottom: 16 }}>✦</div>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 26, color: 'var(--mauve)', fontWeight: 300, marginBottom: 10 }}>
            something went quiet
          </h2>
          <p style={{ fontSize: 13, color: 'var(--soft)', lineHeight: 1.6, maxWidth: 280, marginBottom: 28 }}>
            haven ran into an unexpected moment. your data is safe — just refresh to continue.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '12px 28px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
          >
            refresh
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
