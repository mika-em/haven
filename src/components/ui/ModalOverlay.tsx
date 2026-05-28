'use client'

import { useEffect, useRef } from 'react'

interface Props {
  onClose?: () => void
  children: React.ReactNode
  zIndex?: number
}

export default function ModalOverlay({ onClose, children, zIndex = 200 }: Props) {
  const outerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // Track visual viewport so the overlay stays in the visible area when the
  // iOS keyboard or accessory bar appears / disappears.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv || !outerRef.current) return
    const el = outerRef.current
    function sync() {
      el.style.top    = `${vv!.offsetTop}px`
      el.style.height = `${vv!.height}px`
    }
    sync()
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    return () => { vv.removeEventListener('resize', sync); vv.removeEventListener('scroll', sync) }
  }, [])

  return (
    <div
      ref={outerRef}
      onClick={e => { if (e.target === e.currentTarget) onClose?.() }}
      style={{
        position: 'fixed', left: 0, right: 0, top: 0,
        background: 'rgba(61,40,48,0.32)',
        backdropFilter: 'blur(6px)',
        zIndex,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '0 16px',
      }}
    >
      {children}
    </div>
  )
}
