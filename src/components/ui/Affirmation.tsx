'use client'

import { useState } from 'react'

const AFFIRMATIONS = [
  'You showed up today and that matters.',
  'You are not behind. You are exactly where you need to be.',
  'Rest is not failure. Rest is preparation.',
  'Anxiety means you care. Let it be there.',
  'Small steps every day build extraordinary things.',
  'Progress, not perfection.',
  'You did something hard this week. Be proud.',
  'The right things are coming. Trust the process.',
  'You are more capable than you know.',
  'Showing up is always enough.',
]

export default function Affirmation() {
  const [idx, setIdx] = useState(0)

  return (
    <div
      className="rounded-2xl p-6 mb-3 text-center"
      style={{
        background: 'linear-gradient(135deg, rgba(196,120,128,0.08), rgba(138,88,104,0.06))',
        border: '1px solid rgba(255,255,255,0.6)',
      }}
    >
      <p
        className="font-display italic font-light leading-relaxed"
        style={{ fontSize: '19px', color: 'var(--mauve)' }}
      >
        &ldquo;{AFFIRMATIONS[idx]}&rdquo;
      </p>
      <div
        className="w-1.5 h-1.5 rounded-full mx-auto mt-4 opacity-40"
        style={{ background: 'var(--rose)' }}
      />
      <button
        onClick={() => setIdx((idx + 1) % AFFIRMATIONS.length)}
        className="mt-4 text-[10px] tracking-wider px-3 py-1.5 rounded-lg border transition-opacity hover:opacity-70"
        style={{
          color: 'var(--soft)',
          borderColor: 'var(--line)',
          fontFamily: 'DM Sans, sans-serif',
        }}
      >
        another one
      </button>
    </div>
  )
}
