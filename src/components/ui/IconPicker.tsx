'use client'

import { ICONS, type IconDef } from '@/lib/icons'

interface IconPickerProps {
  selected: number
  onSelect: (i: number) => void
  icons?: IconDef[]
}

export default function IconPicker({ selected, onSelect, icons }: IconPickerProps) {
  const set = icons ?? ICONS
  return (
    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
      {set.map((ic, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSelect(i)}
          style={{
            width: 30, height: 30, borderRadius: '50%',
            border: `2px solid ${i === selected ? 'var(--mauve)' : 'transparent'}`,
            background: ic.bg, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'border-color 0.15s', flexShrink: 0,
          }}
        >
          <svg
            viewBox="0 0 24 24" width={12} height={12}
            fill="none" stroke={ic.stroke}
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
            dangerouslySetInnerHTML={{ __html: ic.path }}
          />
        </button>
      ))}
    </div>
  )
}
