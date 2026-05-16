interface CardProps {
  children: React.ReactNode
  className?: string
  gradient?: boolean
}

export default function Card({ children, className = '', gradient = false }: CardProps) {
  return (
    <div
      className={`rounded-2xl p-5 mb-3 ${className}`}
      style={{
        background: gradient
          ? 'linear-gradient(135deg, rgba(238,200,200,0.25), rgba(168,184,208,0.15))'
          : 'var(--glass)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.85)',
        boxShadow: '0 2px 16px rgba(196,120,128,0.08)',
      }}
    >
      {children}
    </div>
  )
}
