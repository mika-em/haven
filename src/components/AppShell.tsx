'use client'
import { useEffect, useState } from 'react'
import LoadingScreen from '@/components/ui/LoadingScreen'
import PageBg from '@/components/ui/PageBg'
import { DailyContextProvider } from '@/lib/dailyContext'
import { getTheme, applyTheme } from '@/lib/theme'

const INPUT_SEL = 'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    applyTheme(getTheme())
  }, [])

  // Remove iOS keyboard accessory bar (prev/next/done toolbar) by ensuring
  // only the currently-focused input is tabbable — iOS only shows the toolbar
  // navigation arrows when multiple tabbable inputs exist.
  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (!isIOS) return

    const modified = new Set<HTMLElement>()

    function restoreAll() {
      modified.forEach(el => el.removeAttribute('tabindex'))
      modified.clear()
    }

    function disableOthers(focused: HTMLElement) {
      document.querySelectorAll<HTMLElement>(INPUT_SEL).forEach(el => {
        if (el === focused || el.tabIndex < 0) return
        el.tabIndex = -1
        modified.add(el)
      })
    }

    function onFocusIn(e: FocusEvent) {
      const t = e.target as HTMLElement
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      restoreAll()
      disableOthers(t)
    }

    function onFocusOut(e: FocusEvent) {
      const t = e.target as HTMLElement
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      requestAnimationFrame(() => {
        const a = document.activeElement
        if (!a || !['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName)) restoreAll()
      })
    }

    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', onFocusOut, true)
    return () => {
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', onFocusOut, true)
      restoreAll()
    }
  }, [])

  return (
    <>
      {!ready && <LoadingScreen onDone={() => setReady(true)} />}
      <PageBg />
      <DailyContextProvider>
        {children}
      </DailyContextProvider>
    </>
  )
}
