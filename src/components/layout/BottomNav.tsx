'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Sun, Leaf, Star, Moon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const TABS: { href: string; label: string; Icon: LucideIcon; color: string; bg: string }[] = [
  { href: '/today', label: 'today', Icon: Sun,  color: '#c87880', bg: 'rgba(200,120,128,0.12)' },
  { href: '/move',  label: 'move',  Icon: Leaf, color: '#6a9a68', bg: 'rgba(106,154,104,0.12)' },
  { href: '/grow',  label: 'grow',  Icon: Star, color: '#b8882a', bg: 'rgba(184,136,42,0.12)'  },
  { href: '/self',  label: 'self',  Icon: Moon, color: '#8858a8', bg: 'rgba(136,88,168,0.12)'  },
]

export default function BottomNav() {
  const pathname = usePathname()
  const [hovered, setHovered] = useState<string | null>(null)

  return (
    <nav
      style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50,
        background: 'rgba(253,240,240,0.92)',
        backdropFilter: 'blur(20px)',
        borderTop: '1px solid var(--line)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div style={{ maxWidth: 430, margin: '0 auto', display: 'flex', justifyContent: 'space-around', padding: '10px 8px 18px' }}>
        {TABS.map(tab => {
          const active  = pathname === tab.href
          const lit     = active || hovered === tab.href
          const fg      = lit ? tab.color : 'rgba(138,88,104,0.32)'
          return (
            <Link
              key={tab.href}
              href={tab.href}
              onMouseEnter={() => setHovered(tab.href)}
              onMouseLeave={() => setHovered(null)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '4px 18px', borderRadius: 12, textDecoration: 'none',
                background: lit ? tab.bg : 'transparent',
                transition: 'background 0.2s',
              }}
            >
              <tab.Icon size={20} color={fg} strokeWidth={1.7} style={{ transition: 'color 0.2s' }} />
              <span style={{
                fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase',
                color: fg, transition: 'color 0.2s',
              }}>
                {tab.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
