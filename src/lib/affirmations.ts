import { useEffect, useState, useCallback } from 'react'
import { tryCreateClient } from '@/lib/supabase'

const STORAGE_KEY     = 'haven_v4'
const AFFIRMATIONS_KEY = 'affirmations'
const PINNED_KEY       = 'pinnedAffirmation'

export const SEED_AFFIRMATIONS: string[] = [
  "I accept myself exactly as I am.",
  "I respect myself.",
  "I love and embrace all of me.",
  "I am radiant.",
  "I am beautiful.",
  "I am confident in myself and my worth.",
  "I believe in myself. I trust myself.",
  "I shine brightest when I am my true self.",
  "I am beautifully unique and incomparable to others.",
  "I love my body.",
  "I am grateful for my body, and all it does to support me.",
  "All of me is beautiful.",
  "I am worthy.",
  "My worth is innate, and cannot be taken away.",
  "I have enough. I do enough. I am enough.",
  "I am good enough.",
  "I am powerful.",
  "I am powerful when I respect myself.",
  "I am powerful when I love myself.",
  "I am a force.",
  "I am strong. I am brave. I am resilient.",
  "I respect my energy, and protect it with love.",
  "I prioritize myself and my wellbeing.",
  "Setting boundaries is an act of self love.",
  "I love being my most authentic self.",
  "I am smart. I am creative. I am capable.",
  "I have everything I need within me to succeed.",
  "I am exactly where I am meant to be.",
  "I am loved.",
  "I am ready to step into my true power.",
  "I release all that does not align with my truest self.",
  "I am ready to thrive as my highest self.",
  "I have the power to shape my story.",
  "I have the power to create my dream life.",
  "Money flows to me easily and effortlessly.",
  "I am always taken care of.",
  "I am protected.",
  "My life is abundant and beautiful.",
  "I attract endless opportunity.",
  "I deserve all that I desire.",
  "I am grateful for the abundance in my life.",
  "I am resourceful.",
  "I always have what I need.",
  "I have enough. I have more than enough.",
  "I am attracting the perfect opportunities for me.",
  "I am worthy of abundance.",
  "I am worthy of prosperity.",
  "I am patient and relaxed knowing it will come.",
  "I trust in the timing of the universe.",
]

// ── localStorage helpers ──────────────────────────────────────────────────────

function readAffirmations(): string[] {
  if (typeof window === 'undefined') return SEED_AFFIRMATIONS
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return SEED_AFFIRMATIONS
    const s = JSON.parse(raw)
    const saved = s[AFFIRMATIONS_KEY]
    if (Array.isArray(saved) && saved.length > 0) return saved
    return SEED_AFFIRMATIONS
  } catch { return SEED_AFFIRMATIONS }
}

function writeAffirmations(list: string[]) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...existing, [AFFIRMATIONS_KEY]: list }))
  } catch {}
}

function readPinned(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    return s[PINNED_KEY] ?? null
  } catch { return null }
}

function writePinned(text: string | null) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const existing = raw ? JSON.parse(raw) : {}
    if (text === null) { delete existing[PINNED_KEY] } else { existing[PINNED_KEY] = text }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing))
  } catch {}
}

// ── Supabase sync (one call per session via module-level promise) ─────────────

let _syncPromise: Promise<{ affirmations: string[] | null; pinned: string | null }> | null = null

function getSupabaseSync() {
  if (_syncPromise) return _syncPromise
  _syncPromise = (async () => {
    try {
      const sb = tryCreateClient()
      if (!sb) return { affirmations: null, pinned: null }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return { affirmations: null, pinned: null }
      const { data } = await sb.from('user_settings')
        .select('affirmations,pinned_affirmation')
        .eq('user_id', user.id)
        .maybeSingle()
      if (!data) return { affirmations: null, pinned: null }
      const aff = Array.isArray(data.affirmations) && (data.affirmations as string[]).length > 0
        ? data.affirmations as string[] : null
      const pinned = (data.pinned_affirmation as string | null) ?? null
      return { affirmations: aff, pinned }
    } catch { return { affirmations: null, pinned: null } }
  })()
  return _syncPromise
}

async function saveToSupabase(affirmations: string[], pinned: string | null) {
  try {
    const sb = tryCreateClient()
    if (!sb) return
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return
    await sb.from('user_settings').upsert({
      user_id: user.id,
      affirmations,
      pinned_affirmation: pinned,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
  } catch {}
}

// ── Public helpers ────────────────────────────────────────────────────────────

export function getTodayAffirmation(list: string[]): string {
  if (!list.length) return ''
  const today = new Date()
  const dayOfYear = Math.floor((today.getTime() - new Date(today.getFullYear(), 0, 0).getTime()) / 86400000)
  return list[dayOfYear % list.length]
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useAffirmations() {
  const [affirmations, setAffirmations] = useState<string[]>([])
  const [pinned,       setPinnedState]  = useState<string | null>(null)

  useEffect(() => {
    // 1. Load from localStorage immediately (no flicker)
    const lsAff    = readAffirmations()
    const lsPinned = readPinned()
    setAffirmations(lsAff)
    setPinnedState(lsPinned)

    // 2. Hydrate from Supabase (once per session) — updates state & localStorage cache
    getSupabaseSync().then(({ affirmations: sbAff, pinned: sbPinned }) => {
      if (sbAff) {
        setAffirmations(sbAff)
        writeAffirmations(sbAff)
      }
      if (sbPinned !== null) {
        setPinnedState(sbPinned)
        writePinned(sbPinned)
      }
    })
  }, [])

  const add = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setAffirmations(prev => {
      const next = [...prev, trimmed]
      writeAffirmations(next)
      saveToSupabase(next, readPinned())
      return next
    })
  }, [])

  const remove = useCallback((idx: number) => {
    setAffirmations(prev => {
      const next = prev.filter((_, i) => i !== idx)
      writeAffirmations(next)
      saveToSupabase(next, readPinned())
      return next
    })
  }, [])

  const pin = useCallback((text: string | null) => {
    setPinnedState(text)
    writePinned(text)
    setAffirmations(current => {
      saveToSupabase(current, text)
      return current
    })
  }, [])

  const today = pinned ?? (affirmations.length ? getTodayAffirmation(affirmations) : '')

  return { affirmations, today, pinned, add, remove, pin }
}
