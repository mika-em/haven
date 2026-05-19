'use client'
import { useState } from 'react'
import LoadingScreen from '@/components/ui/LoadingScreen'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)
  return (
    <>
      {!ready && <LoadingScreen onDone={() => setReady(true)} />}
      {children}
    </>
  )
}
