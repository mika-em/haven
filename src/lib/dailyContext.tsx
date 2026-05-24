'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import { computeTenure, type TenureTier } from '@/lib/tenure'

export interface DailyCtxValue {
  intention: string
  energy: 'high' | 'medium' | 'low' | null
  affirmation: string
  completionPct: number   // 0–100
  tenure: TenureTier
  daysSinceJoined: number
  joinedAt: Date | null
  refresh: () => void
}

const defaultValue: DailyCtxValue = {
  intention: '',
  energy: null,
  affirmation: '',
  completionPct: 0,
  tenure: 'established',  // safe fallback — full experience if context fails
  daysSinceJoined: 999,
  joinedAt: null,
  refresh: () => {},
}

export const DailyContext = createContext<DailyCtxValue>(defaultValue)

interface RawSection {
  cards: { done: boolean }[]
}

export function DailyContextProvider({ children }: { children: React.ReactNode }) {
  const [intention,      setIntention]      = useState('')
  const [energy,         setEnergy]         = useState<'high' | 'medium' | 'low' | null>(null)
  const [affirmation,    setAffirmation]    = useState('')
  const [completionPct,  setCompletionPct]  = useState(0)
  const [tenure,         setTenure]         = useState<TenureTier>('established')
  const [daysSinceJoined, setDaysSinceJoined] = useState(999)
  const [joinedAt,       setJoinedAt]       = useState<Date | null>(null)

  async function load() {
    const sb = tryCreateClient()
    if (!sb) return
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    // Compute tenure from auth user's created_at (available on every Supabase auth user)
    const joined = user.created_at ? new Date(user.created_at) : new Date()
    const days   = Math.max(0, Math.floor((Date.now() - joined.getTime()) / 86_400_000))
    setJoinedAt(joined)
    setDaysSinceJoined(days)
    setTenure(computeTenure(days))

    const { data } = await sb
      .from('schedules')
      .select('intention, energy, affirmation, sections')
      .eq('user_id', user.id)
      .eq('date', localDateStr())
      .maybeSingle()

    if (!data) return

    if (data.intention)  setIntention(data.intention as string)
    if (data.energy)     setEnergy(data.energy as 'high' | 'medium' | 'low')
    if (data.affirmation) setAffirmation(data.affirmation as string)

    if (Array.isArray(data.sections)) {
      const sections = data.sections as RawSection[]
      let total = 0
      let done  = 0
      for (const sec of sections) {
        if (!Array.isArray(sec.cards)) continue
        for (const card of sec.cards) {
          total += 1
          if (card.done) done += 1
        }
      }
      setCompletionPct(total > 0 ? Math.round((done / total) * 100) : 0)
    }
  }

  useEffect(() => {
    load()

    function handleRefresh() { load() }
    window.addEventListener('haven-ctx-refresh', handleRefresh)
    return () => window.removeEventListener('haven-ctx-refresh', handleRefresh)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const value: DailyCtxValue = {
    intention,
    energy,
    affirmation,
    completionPct,
    tenure,
    daysSinceJoined,
    joinedAt,
    refresh: load,
  }

  return (
    <DailyContext.Provider value={value}>
      {children}
    </DailyContext.Provider>
  )
}

export function useDailyContext(): DailyCtxValue {
  return useContext(DailyContext)
}

export function useUserTenure() {
  const { tenure, daysSinceJoined, joinedAt } = useContext(DailyContext)
  return { tenure, daysSinceJoined, joinedAt }
}
