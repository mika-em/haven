'use client'

import Link from 'next/link'
import BottomNav from '@/components/layout/BottomNav'

export default function NotFound() {
  return (
    <>
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 32px', textAlign: 'center' }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 80, fontWeight: 300, color: 'var(--mauve)', lineHeight: 1, marginBottom: 16, opacity: 0.35 }}>
          404
        </div>
        <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 22, color: 'var(--mauve)', margin: '0 0 8px', lineHeight: 1.4 }}>
          this page has moved on
        </p>
        <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: 'var(--soft)', margin: '0 0 32px', lineHeight: 1.5 }}>
          nothing here — head back to where you were
        </p>
        <Link
          href="/today"
          style={{
            fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600,
            color: 'var(--mauve)', textDecoration: 'none',
            background: 'var(--glass)', backdropFilter: 'blur(12px)',
            border: '1px solid var(--line)', borderRadius: 14,
            padding: '10px 24px',
          }}
        >
          back to today
        </Link>
      </div>
      <BottomNav />
    </>
  )
}
