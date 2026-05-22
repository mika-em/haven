'use client'
import { useEffect, useState } from 'react'
import LoadingScreen from '@/components/ui/LoadingScreen'
import PageBg from '@/components/ui/PageBg'
import { DailyContextProvider } from '@/lib/dailyContext'
import { getTheme, applyTheme } from '@/lib/theme'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    applyTheme(getTheme())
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
