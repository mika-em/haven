'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Sun, Zap, Sprout, Moon, Heart, BookOpen } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const TABS: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: '/today',        label: 'today',   Icon: Sun      },
  { href: '/self',         label: 'self',    Icon: Moon     },
  { href: '/grow',         label: 'grow',    Icon: Sprout   },
  { href: '/move',         label: 'move',    Icon: Zap      },
  { href: '/affirmations', label: 'affirm',  Icon: Heart    },
  { href: '/journal',      label: 'journal', Icon: BookOpen },
]

const FG_ON  = 'rgba(var(--mc),0.80)'
const FG_OFF = 'rgba(var(--mc),0.28)'

export default function BottomNav() {
  const pathname = usePathname()

  const tabs = TABS.map(tab => ({
    ...tab,
    active: pathname === tab.href,
    fg: pathname === tab.href ? FG_ON : FG_OFF,
  }))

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
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '11px 20px', textDecoration: 'none',
              background: 'transparent',
              borderLeft: `2px solid ${tab.active ? FG_ON : 'transparent'}`,
            }}
          >
            <tab.Icon size={18} color={tab.fg} strokeWidth={1.7} style={{ flexShrink: 0 }} />
            <span style={{
              fontSize: 13, fontWeight: tab.active ? 600 : 400,
              color: tab.fg,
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
        <div style={{ maxWidth: 430, margin: '0 auto', display: 'flex', justifyContent: 'space-around', padding: '8px 2px 16px' }}>
          {tabs.map(tab => (
            <Link
              key={tab.href}
              href={tab.href}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '4px 6px', borderRadius: 12, textDecoration: 'none',
                background: 'transparent',
              }}
            >
              <tab.Icon size={20} color={tab.fg} strokeWidth={1.7} />
              <span style={{
                fontSize: 9, fontWeight: tab.active ? 700 : 500, letterSpacing: '0.8px', textTransform: 'uppercase',
                color: tab.fg,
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
