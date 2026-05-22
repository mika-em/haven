'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import BreathingCard from '@/components/ui/BreathingCard'

function BreatheContent() {
  const params  = useSearchParams()
  const pattern = params.get('pattern') ?? undefined

  return (
    <main className="page-main">
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>breathe</div>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
          find your <em style={{ color: 'var(--mauve)' }}>rhythm</em>
        </div>
        <p style={{ fontSize: 13, color: 'var(--soft)', marginTop: 8, lineHeight: 1.6, opacity: 0.8 }}>
          choose a pattern below and follow the orb
        </p>
      </div>
      <BreathingCard initialPattern={pattern} />
    </main>
  )
}

export default function BreathePage() {
  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <Suspense>
        <BreatheContent />
      </Suspense>
      <BottomNav />
    </div>
  )
}
