'use client'

import { ICONS, type IconDef } from '@/lib/icons'

interface Props {
  iconIdx: number
  size?: number
  icons?: IconDef[]
}

export default function IconBubble({ iconIdx, size = 30, icons }: Props) {
  const set  = icons ?? ICONS
  const icon = set[iconIdx] ?? set[0]
  const inner = Math.round(size * 0.43)
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, background: icon.bg,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={inner}
        height={inner}
        fill="none"
        stroke={icon.stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: icon.path }}
      />
    </div>
  )
}
