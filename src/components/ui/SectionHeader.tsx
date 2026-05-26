interface SectionHeaderProps {
  title: string
  action?: React.ReactNode
  washi?: string
  glowing?: boolean
}

export default function SectionHeader({ title, action, glowing }: SectionHeaderProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '22px 0 10px' }}>
      <span
        className={glowing ? 'section-glow' : ''}
        style={{
          fontSize: 9, fontWeight: 600, letterSpacing: '1.4px',
          textTransform: 'uppercase', whiteSpace: 'nowrap',
          background: 'rgba(var(--mc),0.10)',
          color: 'var(--mauve)',
          padding: '4px 11px',
          borderRadius: '20px',
          fontFamily: 'DM Sans, sans-serif',
          opacity: 0.85,
        }}
      >
        {title}
      </span>
      <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, rgba(var(--mc),0.10), transparent)' }} />
      {action}
    </div>
  )
}
