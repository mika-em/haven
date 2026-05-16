'use client'

import { useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import Affirmation from '@/components/ui/Affirmation'
import SectionHeader from '@/components/ui/SectionHeader'

const DEFAULT_HABITS = [
  { id: 'h0', icon: '💧', name: 'hydrate',     streak: 3 },
  { id: 'h1', icon: '🌿', name: 'move',         streak: 5 },
  { id: 'h2', icon: '📖', name: 'read',         streak: 1 },
  { id: 'h3', icon: '✨', name: 'skincare',     streak: 7 },
  { id: 'h4', icon: '🌙', name: 'sleep by 10', streak: 0 },
  { id: 'h5', icon: '🧘', name: 'stillness',   streak: 2 },
]

const CYCLE_PHASES = [
  { phase: 'menstrual',   icon: '🌑', note: 'rest is not laziness right now. iron-rich foods, gentle movement, go slow.' },
  { phase: 'follicular',  icon: '🌸', note: 'energy rising — great window for hard cognitive work. iron-rich foods support you.' },
  { phase: 'ovulation',   icon: '☀',  note: 'peak energy and confidence. your best window for presentations and hard conversations.' },
  { phase: 'luteal',      icon: '🌕', note: 'energy dropping — prioritize rest, nourishing food, and lighter tasks.' },
]

export default function HabitsPage() {
  const [done, setDone] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState(1)

  const toggle = (id: string) => {
    setDone(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const current = CYCLE_PHASES[phase]

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="max-w-sm mx-auto px-6 pt-28">

        {/* Greeting */}
        <div className="mb-6">
          <p className="text-[11px] font-medium tracking-widest uppercase mb-1" style={{ color: 'var(--soft)' }}>daily habits</p>
          <h2 className="font-display font-light" style={{ fontSize: '30px', color: 'var(--plum)', lineHeight: 1.2 }}>
            small things, <em style={{ color: 'var(--rose)' }}>every day</em>
          </h2>
        </div>

        <Affirmation />

        <SectionHeader title="today's habits" />

        <div className="grid grid-cols-2 gap-2 mb-4">
          {DEFAULT_HABITS.map(habit => {
            const isDone = done.has(habit.id)
            return (
              <button
                key={habit.id}
                onClick={() => toggle(habit.id)}
                className="p-4 rounded-2xl border text-left transition-all"
                style={{
                  background: isDone
                    ? 'linear-gradient(135deg, rgba(168,187,160,0.25), rgba(168,187,160,0.12))'
                    : 'var(--glass)',
                  backdropFilter: 'blur(12px)',
                  borderColor: isDone ? 'rgba(168,187,160,0.45)' : 'rgba(255,255,255,0.85)',
                  boxShadow: '0 1px 8px rgba(196,120,128,0.06)',
                }}
              >
                <div className="text-xl mb-2">{habit.icon}</div>
                <div className="text-xs font-medium mb-1" style={{ color: 'var(--plum)' }}>{habit.name}</div>
                <div className="text-[10px]" style={{ color: 'var(--soft)' }}>
                  streak <strong style={{ color: 'var(--gold)' }}>{habit.streak} days</strong>
                </div>
                <div
                  className="w-4 h-4 rounded-full border ml-auto mt-2 flex items-center justify-center text-[9px]"
                  style={{
                    borderColor: isDone ? 'var(--sage-d)' : 'var(--line)',
                    background: isDone ? 'var(--sage)' : 'transparent',
                    color: 'white',
                  }}
                >
                  {isDone ? '✓' : ''}
                </div>
              </button>
            )
          })}
        </div>

        <SectionHeader title="body awareness" />

        {/* Cycle phase selector */}
        <div className="flex gap-2 mb-3">
          {CYCLE_PHASES.map((p, i) => (
            <button
              key={p.phase}
              onClick={() => setPhase(i)}
              className="flex-1 py-2 rounded-xl border text-[10px] font-medium capitalize tracking-wide transition-all"
              style={{
                borderColor: phase === i ? 'var(--rose)' : 'var(--line)',
                background: phase === i ? 'rgba(238,200,200,0.4)' : 'rgba(255,248,248,0.5)',
                color: phase === i ? 'var(--mauve)' : 'var(--soft)',
              }}
            >
              {p.icon}
            </button>
          ))}
        </div>

        <div
          className="flex items-start gap-3 rounded-2xl px-4 py-4 mb-2"
          style={{
            background: 'linear-gradient(135deg, rgba(238,200,200,0.2), rgba(200,168,112,0.12))',
            border: '1px solid rgba(238,200,200,0.4)',
          }}
        >
          <span className="text-2xl flex-shrink-0">{current.icon}</span>
          <div>
            <div className="font-display text-base capitalize" style={{ color: 'var(--plum)' }}>{current.phase} phase</div>
            <div className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--soft)' }}>{current.note}</div>
          </div>
        </div>

      </main>
      <BottomNav />
    </div>
  )
}
