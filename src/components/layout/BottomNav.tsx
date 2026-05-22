'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Sun, Sprout, Heart, BookOpen, User } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useDailyContext } from '@/lib/dailyContext'

const TABS: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: '/today',        label: 'today',   Icon: Sun      },
  { href: '/grow',         label: 'grow',    Icon: Sprout   },
  { href: '/affirmations', label: 'affirm',  Icon: Heart    },
  { href: '/journal',      label: 'journal', Icon: BookOpen },
  { href: '/profile',      label: 'me',      Icon: User     },
]

const FG_ON  = 'rgba(var(--mc),0.85)'
const FG_OFF = 'rgba(var(--mc),0.28)'

function energyDotColor(energy: 'high' | 'medium' | 'low'): string {
  if (energy === 'high')   return '#b8922a'
  if (energy === 'medium') return 'rgba(var(--pc),0.9)'
  return 'rgba(168,148,208,0.9)'
}

interface TodayIconProps {
  active: boolean
  completionPct: number
  energy: 'high' | 'medium' | 'low' | null
  size: number
}

function TodayIcon({ active, completionPct, energy, size }: TodayIconProps) {
  const fg = active ? FG_ON : FG_OFF

  if (completionPct <= 0 && energy === null) {
    return <Sun size={size} color={fg} strokeWidth={1.7} />
  }

  // SVG ring around the sun icon
  const outerSize = size + 8  // 28 when size=20
  const radius = (outerSize - 4) / 2
  const circumference = 2 * Math.PI * radius
  const dash = (completionPct / 100) * circumference

  return (
    <div style={{ position: 'relative', width: outerSize, height: outerSize, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {completionPct > 0 && (
        <svg
          width={outerSize}
          height={outerSize}
          style={{ position: 'absolute', top: 0, left: 0, transform: 'rotate(-90deg)' }}
        >
          {/* Track */}
          <circle
            cx={outerSize / 2}
            cy={outerSize / 2}
            r={radius}
            fill="none"
            stroke="var(--line)"
            strokeWidth={1.5}
          />
          {/* Progress */}
          <circle
            cx={outerSize / 2}
            cy={outerSize / 2}
            r={radius}
            fill="none"
            stroke="var(--rose)"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
          />
        </svg>
      )}
      <Sun size={size} color={fg} strokeWidth={1.7} />
      {energy !== null && (
        <span style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: 5,
          height: 5,
          borderRadius: '50%',
          background: energyDotColor(energy),
          display: 'block',
        }} />
      )}
    </div>
  )
}

export default function BottomNav() {
  const pathname = usePathname()
  const { completionPct, energy } = useDailyContext()

  const tabs = TABS.map(tab => ({
    ...tab,
    active: pathname === tab.href || (tab.href === '/profile' && pathname.startsWith('/profile')),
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
        {tabs.map(tab => {
          const fg = tab.active ? FG_ON : FG_OFF
          return (
            <Link
              key={tab.href}
              href={tab.href}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '11px 20px', textDecoration: 'none',
                background: tab.active ? 'rgba(var(--rc),0.10)' : 'transparent',
                borderLeft: `2px solid ${tab.active ? FG_ON : 'transparent'}`,
              }}
            >
              {tab.href === '/today' ? (
                <TodayIcon active={tab.active} completionPct={completionPct} energy={energy} size={18} />
              ) : (
                <tab.Icon size={18} color={fg} strokeWidth={1.7} style={{ flexShrink: 0 }} />
              )}
              <span style={{
                fontSize: 13,
                fontWeight: tab.active ? 700 : 500,
                color: fg,
                fontFamily: 'DM Sans, sans-serif',
              }}>
                {tab.label}
              </span>
            </Link>
          )
        })}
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
          {tabs.map(tab => {
            const fg = tab.active ? FG_ON : FG_OFF
            return (
              <Link
                key={tab.href}
                href={tab.href}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                  padding: '4px 10px', borderRadius: 20, textDecoration: 'none',
                  background: tab.active ? 'rgba(var(--rc),0.10)' : 'transparent',
                }}
              >
                {tab.href === '/today' ? (
                  <TodayIcon active={tab.active} completionPct={completionPct} energy={energy} size={20} />
                ) : (
                  <tab.Icon size={20} color={fg} strokeWidth={1.7} />
                )}
                <span style={{
                  fontSize: 9, fontWeight: tab.active ? 700 : 500, letterSpacing: '0.8px', textTransform: 'uppercase',
                  color: fg,
                }}>
                  {tab.label}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}
