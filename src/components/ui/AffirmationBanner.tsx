'use client'

import Link from 'next/link'
import { useAffirmations } from '@/lib/affirmations'

export default function AffirmationBanner() {
  const { today } = useAffirmations()

  if (!today) return null

  return (
    <Link
      href="/affirmations"
      style={{ display: 'block', textAlign: 'center', padding: '2px 0 14px', textDecoration: 'none' }}
    >
      <span style={{
        fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
        fontSize: 14, color: 'rgba(138,88,104,0.5)', letterSpacing: '0.2px',
        lineHeight: 1.5,
      }}>
        ✦ {today} ✦
      </span>
    </Link>
  )
}
