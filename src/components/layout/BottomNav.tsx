'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  {
    href: '/today', label: 'today',
    icon: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>',
  },
  {
    href: '/move', label: 'move',
    icon: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  },
  {
    href: '/grow', label: 'grow',
    icon: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  },
  {
    href: '/self', label: 'self',
    icon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  },
]

export default function BottomNav() {
  const pathname = usePathname()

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
          const active = pathname === tab.href
          return (
            <Link
              key={tab.href}
              href={tab.href}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '4px 18px', borderRadius: 12, textDecoration: 'none' }}
            >
              <svg
                viewBox="0 0 24 24" width={20} height={20}
                fill="none"
                stroke={active ? 'var(--rose)' : 'rgba(138,88,104,0.32)'}
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                style={{ transition: 'stroke 0.2s' }}
                dangerouslySetInnerHTML={{ __html: tab.icon }}
              />
              <span style={{
                fontSize: 9, fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase',
                color: active ? 'var(--mauve)' : 'rgba(138,88,104,0.32)',
                transition: 'color 0.2s',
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
