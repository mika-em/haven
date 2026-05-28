'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { Toast, useToast } from '@/components/ui/Toast'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import { ICONS } from '@/lib/icons'
import type { Habit } from '@/lib/habits'
import type { SupabaseClient } from '@supabase/supabase-js'

export default function ManageHabitsPage() {
  const router = useRouter()
  const sbRef  = useRef<SupabaseClient | null>(null)
  const uidRef = useRef<string | null>(null)

  const [habits,  setHabits]  = useState<Habit[]>([])
  const [loaded,  setLoaded]  = useState(false)
  const { toast, showToast } = useToast()

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (!sb) { setLoaded(true); return }
      const { data: { user } } = await sb.auth.getUser()
      if (!user) { setLoaded(true); return }
      sbRef.current = sb; uidRef.current = user.id

      const { data } = await sb.from('habits').select('*').eq('user_id', user.id).order('sort_order')
      if (data) setHabits(data as Habit[])
      setLoaded(true)
    }
    boot()
  }, [])

  async function resume(habit: Habit) {
    const sb = sbRef.current; if (!sb) return
    await sb.from('habits').update({ status: 'active', paused_at: null }).eq('id', habit.id)
    setHabits(prev => prev.map(h => h.id === habit.id ? { ...h, status: 'active', paused_at: null } : h))
    showToast('welcome back')
  }

  async function restore(habit: Habit) {
    const sb = sbRef.current; if (!sb) return
    await sb.from('habits').update({ status: 'active', paused_at: null }).eq('id', habit.id)
    setHabits(prev => prev.map(h => h.id === habit.id ? { ...h, status: 'active', paused_at: null } : h))
    showToast('habit restored')
  }

  const paused   = habits.filter(h => h.status === 'paused')
  const archived = habits.filter(h => h.status === 'archived')

  const sectionLabelSt: React.CSSProperties = {
    fontSize: 9, fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase',
    color: 'var(--soft)', opacity: 0.55, fontFamily: 'DM Sans, sans-serif',
    marginBottom: 10, marginTop: 4,
  }

  const rowSt: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '12px 14px', borderRadius: 16,
    background: 'var(--glass)', backdropFilter: 'blur(12px)',
    border: '1px solid rgba(var(--rc),0.07)',
    marginBottom: 8,
  }

  const actionBtnSt: React.CSSProperties = {
    marginLeft: 'auto', flexShrink: 0,
    padding: '6px 14px', borderRadius: 20,
    border: '1px solid rgba(var(--rc),0.15)',
    background: 'var(--glass)', backdropFilter: 'blur(8px)',
    fontSize: 11, fontWeight: 600, color: 'var(--plum)',
    cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
  }

  function HabitRow({ habit, action }: { habit: Habit; action: React.ReactNode }) {
    const ic = ICONS[habit.icon_idx] ?? ICONS[0]
    const habColor = habit.color ?? '#88b48c'
    return (
      <div style={rowSt}>
        <div style={{
          width: 36, height: 36, borderRadius: 12, flexShrink: 0,
          background: `${habColor}22`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none"
            stroke={habColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={ic.path} />
          </svg>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, color: 'var(--plum)', fontWeight: 400, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {habit.name}
          </div>
          {habit.status === 'paused' && habit.paused_at && (
            <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.5, marginTop: 2, fontStyle: 'italic' }}>
              paused {habit.paused_at}
            </div>
          )}
        </div>
        {action}
      </div>
    )
  }

  return (
    <>
      <TopNav />
      <main style={{
        minHeight: '100dvh',
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 68px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 88px)',
        background: 'var(--bg)',
      }}>
        <div style={{ maxWidth: 430, margin: '0 auto', padding: '0 22px' }}>

          <button
            onClick={() => router.back()}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 13, padding: '8px 0 20px', fontFamily: 'DM Sans, sans-serif' }}
          >
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            back
          </button>

          <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, fontWeight: 300, color: 'var(--plum)', marginBottom: 24, lineHeight: 1.2 }}>
            manage habits
          </h1>

          {!loaded && (
            <div style={{ color: 'var(--soft)', fontSize: 13, opacity: 0.5, fontStyle: 'italic' }}>loading…</div>
          )}

          {loaded && paused.length === 0 && archived.length === 0 && (
            <div style={{ color: 'var(--soft)', fontSize: 13, opacity: 0.5, fontStyle: 'italic', textAlign: 'center', marginTop: 40 }}>
              nothing to manage — all habits are active.
            </div>
          )}

          {paused.length > 0 && (
            <section style={{ marginBottom: 28 }}>
              <div style={sectionLabelSt}>paused</div>
              <div style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.5, fontStyle: 'italic', marginBottom: 12, lineHeight: 1.5 }}>
                Paused — pick it back up whenever you&apos;re ready.
              </div>
              {paused.map(h => (
                <HabitRow key={h.id} habit={h} action={
                  <button style={actionBtnSt} onClick={() => resume(h)}>resume</button>
                } />
              ))}
            </section>
          )}

          {archived.length > 0 && (
            <section>
              <div style={sectionLabelSt}>archived</div>
              {archived.map(h => (
                <HabitRow key={h.id} habit={h} action={
                  <button style={actionBtnSt} onClick={() => restore(h)}>restore</button>
                } />
              ))}
            </section>
          )}

        </div>
      </main>

      <BottomNav />
      <Toast message={toast} />
    </>
  )
}
