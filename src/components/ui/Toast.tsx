'use client'

import { useEffect, useRef, useState } from 'react'

export function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', bottom: 90, left: '50%',
      transform: `translateX(-50%) translateY(${message ? 0 : 20}px)`,
      background: 'var(--plum)', color: 'rgba(255,248,248,0.95)',
      padding: '9px 18px', borderRadius: 12, fontSize: 12, fontWeight: 500,
      opacity: message ? 1 : 0, transition: 'all 0.3s',
      whiteSpace: 'nowrap', zIndex: 999, pointerEvents: 'none',
    }}>
      {message}
    </div>
  )
}

export function useToast(duration = 2200) {
  const [toast, setToast] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), duration)
  }

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  return { toast, showToast }
}
