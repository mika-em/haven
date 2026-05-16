'use client'

import { useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import Card from '@/components/ui/Card'
import SectionHeader from '@/components/ui/SectionHeader'

const STATUS_COLORS: Record<string, { bg: string; color: string; label: string }> = {
  applied:    { bg: 'rgba(168,184,208,0.3)',  color: '#5878a0', label: 'applied' },
  interviewed:{ bg: 'rgba(168,187,160,0.3)',  color: 'var(--sage-d)', label: 'interviewed' },
  waiting:    { bg: 'rgba(200,168,112,0.2)',  color: 'var(--gold)', label: 'awaiting response' },
  offered:    { bg: 'rgba(168,187,160,0.4)',  color: 'var(--sage-d)', label: 'offered' },
  rejected:   { bg: 'rgba(196,120,128,0.15)', color: 'var(--rose)', label: 'closed' },
}

const INITIAL_APPS = [
  { id: 'a0', company: 'Flexspring', role: 'Technical Consultant — Integration Specialist', date: 'May 15', status: 'waiting' as const, notes: 'Interview with Sri Settaluri. Went fast but content was solid.' },
]

export default function CareerPage() {
  const [description, setDescription] = useState('')
  const [apps, setApps] = useState(INITIAL_APPS)
  const [generating, setGenerating] = useState(false)

  async function generateSchedule() {
    if (!description.trim()) return
    setGenerating(true)
    // Placeholder — wire up Anthropic API here
    await new Promise(r => setTimeout(r, 1500))
    setGenerating(false)
    alert('Schedule generation coming soon — add your ANTHROPIC_API_KEY to .env.local to enable this feature.')
  }

  return (
    <div className="min-h-screen pb-28">
      <TopNav />
      <main className="max-w-sm mx-auto px-6 pt-28">

        {/* Greeting */}
        <div className="mb-6">
          <p className="text-[11px] font-medium tracking-widest uppercase mb-1" style={{ color: 'var(--soft)' }}>your path</p>
          <h2 className="font-display font-light" style={{ fontSize: '30px', color: 'var(--plum)', lineHeight: 1.2 }}>
            career & <em style={{ color: 'var(--rose)' }}>growth</em>
          </h2>
        </div>

        {/* Generate */}
        <SectionHeader title="generate my day" />
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="describe your day... e.g. I need to study from 9-12, pick up Matt at 7, low energy afternoon, therapy at 3pm"
          className="w-full rounded-2xl p-4 text-[13px] outline-none resize-none mb-2"
          style={{
            background: 'var(--glass)',
            border: '1px solid var(--line)',
            color: 'var(--plum)',
            height: '80px',
            lineHeight: 1.6,
            backdropFilter: 'blur(12px)',
          }}
        />
        <button
          onClick={generateSchedule}
          disabled={generating || !description.trim()}
          className="w-full py-4 rounded-2xl font-display italic text-lg text-white transition-all mb-6"
          style={{
            background: 'linear-gradient(135deg, var(--rose), var(--mauve))',
            opacity: generating || !description.trim() ? 0.6 : 1,
          }}
        >
          {generating ? 'generating...' : 'generate my schedule ✦'}
        </button>

        {/* Applications */}
        <SectionHeader title="applications" />
        {apps.map(app => {
          const s = STATUS_COLORS[app.status]
          return (
            <Card key={app.id}>
              <div className="font-display text-lg mb-1" style={{ color: 'var(--plum)' }}>{app.company}</div>
              <div className="text-[11px] leading-relaxed" style={{ color: 'var(--soft)' }}>{app.role} · {app.date}</div>
              {app.notes && <div className="text-[11px] mt-2 italic leading-relaxed" style={{ color: 'var(--soft)', opacity: 0.8 }}>{app.notes}</div>}
              <div className="flex flex-wrap gap-1.5 mt-3">
                <span className="px-3 py-0.5 rounded-full text-[10px] font-semibold" style={{ background: s.bg, color: s.color }}>
                  {s.label}
                </span>
              </div>
            </Card>
          )
        })}

        {/* Study mode */}
        <SectionHeader title="study mode" />

        {[
          { label: 'snippet practice', note: 'Java and Groovy — 30 minutes, out loud', dot: '◈', color: 'rgba(168,184,208,0.5)', btnBg: 'rgba(238,200,200,0.6)', btnColor: 'var(--mauve)' },
          { label: 'verbal questions', note: 'ETL, OOP, debugging — rapid fire', dot: '✦', color: 'rgba(168,187,160,0.5)', btnBg: 'rgba(168,187,160,0.3)', btnColor: 'var(--sage-d)' },
          { label: 'mock interview', note: 'full 60 min — no notes, real format', dot: '◇', color: 'rgba(200,168,112,0.45)', btnBg: 'rgba(200,168,112,0.25)', btnColor: 'var(--gold)' },
        ].map(item => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-2xl px-4 py-3 mb-2"
            style={{
              background: 'var(--glass)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(255,255,255,0.85)',
            }}
          >
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs flex-shrink-0" style={{ background: item.color }}>{item.dot}</div>
            <div className="flex-1">
              <div className="text-[13px] font-medium" style={{ color: 'var(--plum)' }}>{item.label}</div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--soft)' }}>{item.note}</div>
            </div>
            <button
              className="px-3 py-1.5 rounded-xl text-[11px] font-semibold flex-shrink-0 transition-opacity hover:opacity-75"
              style={{ background: item.btnBg, color: item.btnColor }}
            >
              start
            </button>
          </div>
        ))}

      </main>
      <BottomNav />
    </div>
  )
}
