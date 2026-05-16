'use client'

import { useEffect, useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import Card from '@/components/ui/Card'
import SectionHeader from '@/components/ui/SectionHeader'
import { EnergyLevel } from '@/types'

const SCHEDULE = [
  {
    section: 'morning',
    cards: [
      { id: 't0', time: 'rise', label: 'wake up slowly', note: 'water before anything else', dot: '☀', color: 'rgba(238,200,200,0.6)' },
      { id: 't1', time: 'after', dur: '30 min', label: 'breakfast', note: 'protein and complex carbs — fuel before focus', dot: '◡', color: 'rgba(200,168,112,0.45)' },
      { id: 't2', time: 'after', dur: '20 min', label: 'move your body', note: 'workout, walk, or stretch', dot: '◈', color: 'rgba(168,187,160,0.5)' },
      { id: 't3', time: 'after', dur: '5 min', label: 'five minutes of stillness', note: 'set your intention before the day begins', dot: '◌', color: 'rgba(238,200,200,0.5)' },
    ]
  },
  {
    section: 'main block',
    cards: [
      { id: 't4', time: '10:00', dur: '2 hrs', label: 'deep work', note: 'your most important task — protect this time', tip: 'high energy: put hard things here', dot: '✦', color: 'rgba(168,184,208,0.5)', highlight: true },
      { id: 't5', time: '12:00', dur: '1 hr', label: 'lunch and a real break', note: 'away from the screen — your brain needs this', dot: '◡', color: 'rgba(200,168,112,0.45)' },
    ]
  },
  {
    section: 'evening routine',
    cards: [
      { id: 't6', time: '9:00', dur: '20 min', label: 'wind down — skincare, no screens', note: 'the same care you give your day, give your night', dot: '☽', color: 'rgba(138,88,104,0.2)' },
      { id: 't7', time: '9:30', dur: '5 min', label: 'box breathing before sleep', note: 'inhale 4 · hold 4 · exhale 4 · hold 4', dot: '◌', color: 'rgba(61,40,48,0.12)' },
      { id: 't8', time: '10:00', label: 'sleep', note: 'your brain does its best work while you rest', dot: '◌', color: 'rgba(61,40,48,0.12)' },
    ]
  }
]

export default function TodayPage() {
  const [greeting, setGreeting] = useState('')
  const [energy, setEnergy] = useState<EnergyLevel | null>(null)
  const [intention, setIntention] = useState('')
  const [done, setDone] = useState<Set<string>>(new Set())

  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : 'good evening')
  }, [])

  const allCards = SCHEDULE.flatMap(s => s.cards)
  const doneCount = allCards.filter(c => done.has(c.id)).length
  const total = allCards.length
  const pct = total ? Math.round((doneCount / total) * 100) : 0

  function toggle(id: string) {
    setDone(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="max-w-sm mx-auto px-6 pt-28">

        {/* Greeting */}
        <div className="mb-6">
          <p className="text-[11px] font-medium tracking-widest uppercase mb-1" style={{ color: 'var(--soft)' }}>
            {greeting}
          </p>
          <h2 className="font-display font-light" style={{ fontSize: '30px', color: 'var(--plum)', lineHeight: 1.2 }}>
            good to see you, <em style={{ color: 'var(--rose)' }}>Mika</em>
          </h2>
        </div>

        {/* Energy */}
        <Card>
          <p className="text-[10px] font-semibold tracking-widest uppercase mb-3" style={{ color: 'var(--soft)' }}>energy today</p>
          <div className="flex gap-2">
            {(['high', 'medium', 'low'] as EnergyLevel[]).map(level => (
              <button
                key={level}
                onClick={() => setEnergy(level)}
                className="flex-1 py-2.5 rounded-xl border text-xs font-medium transition-all"
                style={{
                  borderColor: energy === level ? 'var(--rose)' : 'var(--line)',
                  background: energy === level ? 'rgba(238,200,200,0.5)' : 'rgba(255,248,248,0.5)',
                  color: energy === level ? 'var(--plum)' : 'var(--soft)',
                }}
              >
                <span className="block text-base mb-1">
                  {level === 'high' ? '✦' : level === 'medium' ? '·' : '~'}
                </span>
                {level}
              </button>
            ))}
          </div>
        </Card>

        {/* Intention */}
        <div
          className="rounded-2xl p-5 mb-3"
          style={{
            background: 'linear-gradient(135deg, rgba(238,200,200,0.3), rgba(168,184,208,0.15))',
            border: '1px solid rgba(255,255,255,0.8)',
          }}
        >
          <p className="text-[10px] font-semibold tracking-widest uppercase mb-2" style={{ color: 'var(--soft)' }}>today&apos;s intention</p>
          <textarea
            value={intention}
            onChange={e => setIntention(e.target.value)}
            placeholder="I intend to..."
            className="w-full bg-transparent border-none outline-none resize-none font-display italic"
            style={{ fontSize: '18px', color: 'var(--plum)', height: '52px', lineHeight: 1.5 }}
          />
        </div>

        {/* Progress */}
        <div className="mb-5">
          <div className="flex justify-between text-[11px] mb-1.5" style={{ color: 'var(--soft)' }}>
            <span>progress</span>
            <span>{doneCount} of {total}</span>
          </div>
          <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(196,120,128,0.1)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, background: 'linear-gradient(90deg, var(--blush), var(--rose))' }}
            />
          </div>
        </div>

        {/* Schedule */}
        {SCHEDULE.map(section => (
          <div key={section.section}>
            <SectionHeader title={section.section} />
            {section.cards.map(card => {
              const isDone = done.has(card.id)
              return (
                <div
                  key={card.id}
                  className="flex items-center gap-3 rounded-2xl px-4 py-3 mb-2 transition-all"
                  style={{
                    background: card.highlight
                      ? 'linear-gradient(135deg, rgba(168,184,208,0.2), rgba(196,120,128,0.08))'
                      : 'var(--glass)',
                    backdropFilter: 'blur(12px)',
                    border: card.highlight ? '1.5px solid rgba(168,184,208,0.35)' : '1px solid rgba(255,255,255,0.85)',
                    opacity: isDone ? 0.3 : 1,
                  }}
                >
                  {/* Time */}
                  <div className="text-right min-w-[52px]">
                    <div className="text-[11px] font-semibold" style={{ color: 'var(--soft)' }}>{card.time}</div>
                    {card.dur && <div className="text-[10px] opacity-60" style={{ color: 'var(--soft)' }}>{card.dur}</div>}
                  </div>

                  {/* Dot */}
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs flex-shrink-0"
                    style={{ background: card.color }}
                  >
                    {card.dot}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div
                      className="text-[13px] font-medium leading-snug"
                      style={{
                        color: 'var(--plum)',
                        textDecoration: isDone ? 'line-through' : 'none',
                        textDecorationColor: 'var(--soft)',
                      }}
                    >
                      {card.label}
                    </div>
                    {card.note && <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--soft)' }}>{card.note}</div>}
                    {card.tip && <div className="text-[10.5px] mt-0.5 italic opacity-80" style={{ color: 'var(--rose)' }}>{card.tip}</div>}
                  </div>

                  {/* Check */}
                  <button
                    onClick={() => toggle(card.id)}
                    className="w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 transition-all"
                    style={{
                      borderColor: isDone ? 'var(--sage-d)' : 'rgba(196,120,128,0.2)',
                      background: isDone ? 'var(--sage)' : 'transparent',
                    }}
                  >
                    {isDone && (
                      <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
                        <polyline points="2,6 5,9 10,3" />
                      </svg>
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        ))}

      </main>
      <BottomNav />
    </div>
  )
}
