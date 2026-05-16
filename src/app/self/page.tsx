'use client'

import { useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import Card from '@/components/ui/Card'
import Affirmation from '@/components/ui/Affirmation'
import SectionHeader from '@/components/ui/SectionHeader'
import { MoodType, SleepQuality } from '@/types'

const MOODS: { type: MoodType; emoji: string; label: string }[] = [
  { type: 'calm',      emoji: '🌸', label: 'calm' },
  { type: 'motivated', emoji: '✦',  label: 'motivated' },
  { type: 'anxious',   emoji: '🌊', label: 'anxious' },
  { type: 'low',       emoji: '☁',  label: 'low' },
  { type: 'tired',     emoji: '🌿', label: 'tired' },
  { type: 'numb',      emoji: '◌',  label: 'numb' },
]

const REFLECTIONS = [
  'What is one thing you\'re proud of this week?',
  'What do you need to let go of today?',
  'What would make today feel complete?',
  'What are you grateful for right now?',
  'What is one thing you\'re learning about yourself?',
  'What does your body need today?',
  'What would you tell a friend in your situation?',
  'What went well today, even if small?',
]

export default function SelfPage() {
  const [mood, setMood] = useState<MoodType | null>(null)
  const [sleep, setSleep] = useState<SleepQuality>('good')
  const [reflectionIdx, setReflectionIdx] = useState(0)
  const [reflection, setReflection] = useState('')
  const [brainDump, setBrainDump] = useState('')
  const [saved, setSaved] = useState(false)

  function save() {
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="max-w-sm mx-auto px-6 pt-28">

        {/* Greeting */}
        <div className="mb-6">
          <p className="text-[11px] font-medium tracking-widest uppercase mb-1" style={{ color: 'var(--soft)' }}>check in</p>
          <h2 className="font-display font-light" style={{ fontSize: '30px', color: 'var(--plum)', lineHeight: 1.2 }}>
            how are you, <em style={{ color: 'var(--rose)' }}>really</em>
          </h2>
        </div>

        {/* Mood */}
        <Card>
          <p className="text-[10px] font-semibold tracking-widest uppercase mb-3" style={{ color: 'var(--soft)' }}>mood right now</p>
          <div className="grid grid-cols-3 gap-2">
            {MOODS.map(m => (
              <button
                key={m.type}
                onClick={() => setMood(m.type)}
                className="py-3 rounded-2xl border text-center text-[11px] font-medium transition-all"
                style={{
                  borderColor: mood === m.type ? 'var(--rose)' : 'var(--line)',
                  background: mood === m.type ? 'rgba(238,200,200,0.5)' : 'rgba(255,248,248,0.5)',
                  color: mood === m.type ? 'var(--plum)' : 'var(--soft)',
                }}
              >
                <span className="block text-xl mb-1">{m.emoji}</span>
                {m.label}
              </button>
            ))}
          </div>
        </Card>

        {/* Body */}
        <div
          className="rounded-2xl p-5 mb-3"
          style={{
            background: 'linear-gradient(135deg, rgba(238,200,200,0.2), rgba(200,168,112,0.12))',
            border: '1px solid rgba(238,200,200,0.4)',
          }}
        >
          <p className="text-[10px] font-semibold tracking-widest uppercase mb-3" style={{ color: 'var(--soft)' }}>body notes</p>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="text-base">🌸</span>
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--plum)' }}>follicular phase</div>
                <div className="text-[11px]" style={{ color: 'var(--soft)' }}>energy rising — iron-rich foods help today</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-base">😴</span>
              <div className="flex-1">
                <div className="text-xs font-medium mb-1" style={{ color: 'var(--plum)' }}>sleep last night</div>
                <select
                  value={sleep}
                  onChange={e => setSleep(e.target.value as SleepQuality)}
                  className="text-[11px] outline-none cursor-pointer"
                  style={{ background: 'transparent', border: 'none', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif' }}
                >
                  <option value="good">good — felt rested</option>
                  <option value="okay">okay — a little tired</option>
                  <option value="poor">poor — exhausted</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Reflection */}
        <div
          className="rounded-2xl p-5 mb-3"
          style={{
            background: 'linear-gradient(135deg, rgba(168,184,208,0.2), rgba(238,200,200,0.15))',
            border: '1px solid rgba(255,255,255,0.8)',
          }}
        >
          <p className="text-[10px] font-semibold tracking-widest uppercase mb-2" style={{ color: 'var(--soft)' }}>today&apos;s reflection</p>
          <p className="font-display italic mb-3" style={{ fontSize: '17px', color: 'var(--mauve)', lineHeight: 1.4 }}>
            &ldquo;{REFLECTIONS[reflectionIdx]}&rdquo;
          </p>
          <textarea
            value={reflection}
            onChange={e => setReflection(e.target.value)}
            placeholder="take your time..."
            className="w-full rounded-xl p-3 text-[12.5px] outline-none resize-none mb-3"
            style={{
              background: 'rgba(255,248,248,0.5)',
              border: '1px solid var(--line)',
              color: 'var(--plum)',
              height: '80px',
              lineHeight: 1.6,
            }}
          />
          <div className="flex justify-between items-center">
            <button
              onClick={() => setReflectionIdx((reflectionIdx + 1) % REFLECTIONS.length)}
              className="text-[10px] tracking-wider px-3 py-1.5 rounded-lg border transition-opacity hover:opacity-70"
              style={{ color: 'var(--soft)', borderColor: 'var(--line)', fontFamily: 'DM Sans, sans-serif' }}
            >
              different question
            </button>
            <button
              onClick={save}
              className="px-4 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
              style={{ background: 'var(--blush)', color: 'var(--mauve)' }}
            >
              {saved ? 'saved ✦' : 'save'}
            </button>
          </div>
        </div>

        {/* Affirmation */}
        <Affirmation />

        {/* Brain dump */}
        <SectionHeader title="brain dump" />
        <div
          className="rounded-2xl p-5 mb-3"
          style={{
            background: 'var(--glass)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255,255,255,0.85)',
            boxShadow: '0 1px 8px rgba(196,120,128,0.06)',
          }}
        >
          <textarea
            value={brainDump}
            onChange={e => setBrainDump(e.target.value)}
            placeholder="everything in your head right now — worries, to-dos, feelings, random thoughts. get it all out."
            className="w-full bg-transparent border-none outline-none resize-none text-[13px]"
            style={{ color: 'var(--plum)', height: '110px', lineHeight: 1.7 }}
          />
          <div className="flex justify-between items-center mt-2">
            <span className="text-[10px] opacity-55" style={{ color: 'var(--soft)' }}>private. just for you.</span>
            <button
              onClick={save}
              className="px-4 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
              style={{ background: 'var(--blush)', color: 'var(--mauve)' }}
            >
              {saved ? 'saved ✦' : 'save'}
            </button>
          </div>
        </div>

        {/* Box breathing */}
        <SectionHeader title="when you need to calm down" />
        <div
          className="rounded-2xl p-6 mb-3 text-center"
          style={{
            background: 'var(--glass)',
            border: '1px solid rgba(255,255,255,0.85)',
          }}
        >
          <p className="font-display italic" style={{ fontSize: '15px', color: 'var(--mauve)', lineHeight: 2.2 }}>
            inhale for 4<br />
            hold for 4<br />
            exhale for 4<br />
            hold for 4<br />
            repeat four times
          </p>
          <button
            className="mt-4 px-6 py-2.5 rounded-xl font-medium text-xs transition-opacity hover:opacity-80"
            style={{
              background: 'linear-gradient(135deg, rgba(238,200,200,0.6), rgba(168,184,208,0.4))',
              color: 'var(--mauve)',
              fontFamily: 'DM Sans, sans-serif',
            }}
          >
            start guided session
          </button>
        </div>

        {/* Gentle reminders */}
        <SectionHeader title="gentle reminders" />
        {[
          { title: 'rest is not failure', sub: 'your brain consolidates during stillness. resting is preparation.' },
          { title: 'anxiety means you care', sub: 'let it be there without fighting it. it will pass.' },
          { title: 'you showed up', sub: 'that is always enough. always.' },
          { title: 'you are not behind', sub: 'you are exactly where you need to be right now.' },
        ].map(r => (
          <div
            key={r.title}
            className="flex items-start gap-3 rounded-2xl px-4 py-3.5 mb-2"
            style={{
              background: 'var(--glass)',
              border: '1px solid rgba(255,255,255,0.85)',
            }}
          >
            <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-2 opacity-45" style={{ background: 'var(--rose)' }} />
            <div>
              <div className="text-[12.5px] font-medium leading-snug" style={{ color: 'var(--plum)' }}>{r.title}</div>
              <div className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'var(--soft)' }}>{r.sub}</div>
            </div>
          </div>
        ))}

      </main>
      <BottomNav />
    </div>
  )
}
