'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const tabs = [
  { href: '/today',  label: 'today',  icon: '◈' },
  { href: '/habits', label: 'habits', icon: '◇' },
  { href: '/career', label: 'career', icon: '✦' },
  { href: '/self',   label: 'self',   icon: '◯' },
]

export default function BottomNav() {
  const pathname = usePathname()

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 border-t"
      style={{
        background: 'rgba(253,240,240,0.92)',
        backdropFilter: 'blur(20px)',
        borderColor: 'var(--line)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="max-w-sm mx-auto flex justify-around px-4 py-3">
        {tabs.map((tab) => {
          const active = pathname === tab.href
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className="flex flex-col items-center gap-1 px-4 py-1 rounded-xl transition-all"
            >
              <span
                className="text-lg transition-colors"
                style={{ color: active ? 'var(--rose)' : 'rgba(138,88,104,0.35)' }}
              >
                {tab.icon}
              </span>
              <span
                className="text-[9px] font-semibold tracking-widest uppercase transition-colors"
                style={{ color: active ? 'var(--mauve)' : 'rgba(138,88,104,0.35)' }}
              >
                {tab.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
