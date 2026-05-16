interface SectionHeaderProps {
  title: string
}

export default function SectionHeader({ title }: SectionHeaderProps) {
  return (
    <div className="flex items-center gap-3 mt-6 mb-3">
      <span
        className="text-[10px] font-semibold tracking-widest uppercase whitespace-nowrap"
        style={{ color: 'var(--soft)' }}
      >
        {title}
      </span>
      <div
        className="flex-1 h-px"
        style={{ background: 'linear-gradient(90deg, var(--line), transparent)' }}
      />
    </div>
  )
}
