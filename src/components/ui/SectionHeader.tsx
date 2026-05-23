interface SectionHeaderProps {
  title: string
  action?: React.ReactNode
  washi?: string  // accent color — shown as a left stripe on the chalk label
}

export default function SectionHeader({ title, action, washi }: SectionHeaderProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '22px 0 10px' }}>
      <span style={{
        fontSize: 9, fontWeight: 700, letterSpacing: '1.4px',
        textTransform: 'uppercase', whiteSpace: 'nowrap',
        background: 'var(--chalk-bg)',
        color: 'var(--chalk-text)',
        padding: '4px 10px 4px 9px',
        borderRadius: '7px',
        borderLeft: washi ? `3px solid ${washi}` : '3px solid transparent',
        fontFamily: 'DM Sans, sans-serif',
      }}>
        {title}
      </span>
      <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, rgba(44,26,16,0.08), transparent)' }} />
      {action}
    </div>
  )
}
