'use client'

import SectionHeader from './SectionHeader'

interface CollapsibleSectionProps {
  title: string
  open: boolean
  onToggle: () => void
  washi?: string
  action?: React.ReactNode
  children: React.ReactNode
}

export default function CollapsibleSection({
  title, open, onToggle, washi, action, children,
}: CollapsibleSectionProps) {
  const chevron = (
    <button
      onClick={onToggle}
      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', display: 'flex', alignItems: 'center', opacity: 0.5 }}
    >
      <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s' }}>
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>
  )

  const combinedAction = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {action}
      {chevron}
    </div>
  )

  return (
    <>
      <SectionHeader title={title} washi={washi} action={combinedAction} />
      {open && children}
    </>
  )
}
