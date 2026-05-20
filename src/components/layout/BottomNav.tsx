'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Sun, Leaf, Star, Moon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const TABS: { href: string; label: string; Icon: LucideIcon; color: string }[] = [
  { href: '/today', label: 'today', Icon: Sun,  color: '#c87880' },
  { href: '/move',  label: 'move',  Icon: Leaf, color: '#6a9a68' },
  { href: '/grow',  label: 'grow',  Icon: Star, color: '#b8882a' },
  { href: '/self',  label: 'self',  Icon: Moon, color: '#8858a8' },
]

export default function BottomNav() {
  const pathname = usePathname()
  const [hovered, setHovered] = useState<string | null>(null)

  const tabs = TABS.map(tab => {
    const active = pathname === tab.href
    const lit    = active || hovered === tab.href
    const fg     = lit ? tab.color : 'rgba(138,88,104,0.32)'
    return { ...tab, active, fg }
  })

  return (
    <>
      {/* ── Desktop sidebar ── (hidden on mobile via CSS) */}
      <nav className="desktop-nav" style={{
        position: 'fixed', top: 0, left: 0, bottom: 0, zIndex: 40,
        width: 'var(--sidebar-w)',
        background: 'var(--nav-bg)', backdropFilter: 'blur(20px)',
        borderRight: '1px solid var(--line)',
        flexDirection: 'column',
        paddingTop: 72,
        alignItems: 'stretch',
      }}>
        {tabs.map(tab => (
          <Link
            key={tab.href}
            href={tab.href}
            onMouseEnter={() => setHovered(tab.href)}
            onMouseLeave={() => setHovered(null)}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '11px 20px', textDecoration: 'none',
              background: 'transparent',
              borderLeft: `2px solid ${tab.active ? tab.fg : 'transparent'}`,
              transition: 'border-color 0.15s',
            }}
          >
            <tab.Icon size={18} color={tab.fg} strokeWidth={1.7} style={{ transition: 'color 0.15s', flexShrink: 0 }} />
            <span style={{
              fontSize: 13, fontWeight: 500,
              color: tab.fg, transition: 'color 0.15s',
              fontFamily: 'DM Sans, sans-serif',
            }}>
              {tab.label}
            </span>
          </Link>
        ))}
      </nav>

      {/* ── Mobile bottom bar ── (hidden on desktop via CSS) */}
      <nav className="mobile-nav" style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50,
        background: 'var(--nav-bg)',
        backdropFilter: 'blur(20px)',
        borderTop: '1px solid var(--line)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}>
        <div style={{ maxWidth: 430, margin: '0 auto', display: 'flex', justifyContent: 'space-around', padding: '10px 8px 18px' }}>
          {tabs.map(tab => (
            <Link
              key={tab.href}
              href={tab.href}
              onMouseEnter={() => setHovered(tab.href)}
              onMouseLeave={() => setHovered(null)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '4px 18px', borderRadius: 12, textDecoration: 'none',
                background: 'transparent',
              }}
            >
              <tab.Icon size={20} color={tab.fg} strokeWidth={1.7} style={{ transition: 'color 0.15s' }} />
              <span style={{
                fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase',
                color: tab.fg, transition: 'color 0.15s',
              }}>
                {tab.label}
              </span>
            </Link>
          ))}
        </div>
      </nav>
    </>
  )
}
