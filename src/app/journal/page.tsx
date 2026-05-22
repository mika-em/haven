'use client'

import { useEffect, useRef, useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import { Toast, useToast } from '@/components/ui/Toast'
import { tryCreateClient } from '@/lib/supabase'
import { localDateStr } from '@/lib/schedule'
import type { SupabaseClient } from '@supabase/supabase-js'

const TODAY = localDateStr()

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

function fmtDate(ds: string): string {
  const d = new Date(ds + 'T12:00:00')
  const days   = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
  return `${days[d.getDay()]} · ${months[d.getMonth()]} ${d.getDate()}`
}

function offsetDate(ds: string, n: number): string {
  const d = new Date(ds + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().split('T')[0]
}

interface Entry { id: string; date: string; content: string; updatedAt: string }

export default function JournalPage() {
  const [entries,    setEntries]    = useState<Entry[]>([])
  const [viewDate,   setViewDate]   = useState(TODAY)
  const [draft,      setDraft]      = useState('')
  const [editing,    setEditing]    = useState(false)
  const [saving,     setSaving]     = useState(false)
  const [loaded,     setLoaded]     = useState(false)
  const [search,     setSearch]     = useState('')
  const { toast, showToast } = useToast()
  const sbRef     = useRef<SupabaseClient | null>(null)
  const uidRef    = useRef<string | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    async function boot() {
      const sb = tryCreateClient()
      if (sb) {
        const { data: { user } } = await sb.auth.getUser()
        if (user) {
          sbRef.current = sb; uidRef.current = user.id
          const { data } = await sb.from('journal_entries')
            .select('id, date, content, updated_at')
            .eq('user_id', user.id)
            .order('date', { ascending: false })
            .limit(365)
          if (data) {
            setEntries((data as { id: string; date: string; content: string; updated_at: string }[]).map(r => ({
              id: r.id, date: r.date, content: r.content, updatedAt: r.updated_at,
            })))
          }
        }
      }
      setLoaded(true)
    }
    boot()
  }, [])

  const entry = entries.find(e => e.date === viewDate) ?? null
  const isToday = viewDate === TODAY
  const canGoNext = viewDate < TODAY

  function openEdit() {
    setDraft(entry?.content ?? '')
    setEditing(true)
    setTimeout(() => { textareaRef.current?.focus(); textareaRef.current?.setSelectionRange(9999, 9999) }, 50)
  }

  function cancelEdit() {
    setEditing(false)
    setDraft(entry?.content ?? '')
  }

  async function saveEntry() {
    if (saving) return
    const content = draft.trim()
    setSaving(true)
    const id = entry?.id ?? uid()

    const newEntry: Entry = { id, date: viewDate, content, updatedAt: new Date().toISOString() }
    setEntries(prev => {
      const without = prev.filter(e => e.date !== viewDate)
      return content ? [newEntry, ...without].sort((a, b) => b.date.localeCompare(a.date)) : without
    })
    setEditing(false)

    if (sbRef.current && uidRef.current) {
      if (content) {
        const { data: saved, error } = await sbRef.current.from('journal_entries').upsert(
          { user_id: uidRef.current, date: viewDate, content, updated_at: new Date().toISOString() },
          { onConflict: 'user_id,date' }
        ).select('id').single()
        if (error) showToast('couldn\'t save — try again')
        else if (saved?.id) setEntries(prev => prev.map(e => e.date === viewDate ? { ...e, id: saved.id as string } : e))
      } else if (entry?.id) {
        await sbRef.current.from('journal_entries').delete().eq('id', entry.id)
      }
    }
    setSaving(false)
  }

  // Auto-save after 1.5s of inactivity
  function handleDraftChange(val: string) {
    setDraft(val)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => { saveEntry() }, 1500)
  }

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  const allDatesWithEntries = entries.map(e => e.date)

  return (
    <>
      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main">

          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>journal</div>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
                your <em style={{ color: 'var(--mauve)' }}>thoughts</em>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
              <button
                onClick={() => setViewDate(offsetDate(viewDate, -1))}
                style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              </button>
              {!isToday && (
                <button onClick={() => setViewDate(TODAY)} style={{ padding: '3px 9px', borderRadius: 8, border: '1px solid var(--rose)', background: 'rgba(var(--rc),0.08)', fontSize: 9, fontWeight: 700, color: 'var(--rose)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>
                  today
                </button>
              )}
              <button
                onClick={() => canGoNext && setViewDate(offsetDate(viewDate, 1))}
                disabled={!canGoNext}
                style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canGoNext ? 'pointer' : 'default', opacity: canGoNext ? 1 : 0.3 }}
              >
                <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="var(--soft)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
            </div>
          </div>

          {/* Date */}
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--soft)', marginBottom: 16, letterSpacing: '0.3px' }}>
            {fmtDate(viewDate)}
          </div>

          {/* Entry area */}
          {!loaded ? (
            <div style={{ background: 'var(--glass)', borderRadius: 20, padding: '20px', height: 200, opacity: 0.5 }} />
          ) : editing ? (
            <div style={{ position: 'relative' }}>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={e => handleDraftChange(e.target.value)}
                placeholder="what's on your mind..."
                rows={14}
                autoCapitalize="sentences"
                style={{
                  width: '100%', background: 'var(--glass)', backdropFilter: 'blur(16px)',
                  border: '1px solid rgba(var(--rc),0.2)', borderRadius: 20,
                  padding: '20px', fontSize: 16, color: 'var(--plum)', outline: 'none',
                  resize: 'none', lineHeight: 1.8, fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic', boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
                <button onClick={cancelEdit} style={{ padding: '8px 16px', borderRadius: 12, border: '1px solid var(--line)', background: 'transparent', color: 'var(--soft)', fontSize: 12, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                  cancel
                </button>
                <button onClick={saveEntry} disabled={saving} style={{ padding: '8px 20px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontSize: 12, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'DM Sans, sans-serif', opacity: saving ? 0.6 : 1 }}>
                  {saving ? 'saving...' : 'save'}
                </button>
              </div>
            </div>
          ) : entry?.content ? (
            <div
              style={{ background: 'var(--glass)', backdropFilter: 'blur(16px)', borderRadius: 20, padding: '20px', marginBottom: 10, cursor: 'text', position: 'relative' }}
              onClick={openEdit}
            >
              <pre style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'var(--plum)', lineHeight: 1.8, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {entry.content}
              </pre>
              <button
                onClick={e => { e.stopPropagation(); openEdit() }}
                style={{ position: 'absolute', top: 14, right: 14, background: 'rgba(var(--rc),0.1)', border: 'none', borderRadius: 8, padding: '4px 10px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.5px', fontFamily: 'DM Sans, sans-serif' }}
              >
                edit
              </button>
            </div>
          ) : (
            <div
              onClick={openEdit}
              style={{ background: 'var(--glass)', backdropFilter: 'blur(16px)', borderRadius: 20, padding: '40px 24px', marginBottom: 10, textAlign: 'center', cursor: 'text', border: '1.5px dashed rgba(var(--rc),0.18)' }}
            >
              <p style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 16, color: 'rgba(var(--mc),0.4)', margin: 0 }}>
                {isToday ? 'tap to write in your journal...' : 'no entry for this day'}
              </p>
            </div>
          )}

          {/* Past entries list */}
          {allDatesWithEntries.filter(d => d !== viewDate).length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '24px 0 12px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>past entries</span>
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
              </div>
              {/* Search */}
              <div style={{ position: 'relative', marginBottom: 12 }}>
                <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', opacity: 0.5, pointerEvents: 'none' }}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="search entries..."
                  autoCapitalize="none"
                  style={{ width: '100%', background: 'var(--glass)', border: '1px solid rgba(var(--rc),0.14)', borderRadius: 12, padding: '10px 12px 10px 34px', fontSize: 13, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
                />
                {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--soft)', fontSize: 14, lineHeight: 1, padding: 2 }}>×</button>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {entries
                  .filter(e => e.date !== viewDate)
                  .filter(e => !search || e.content.toLowerCase().includes(search.toLowerCase()) || e.date.includes(search))
                  .map(e => {
                    const q = search.toLowerCase()
                    const idx = q ? e.content.toLowerCase().indexOf(q) : -1
                    const snippet = idx >= 0
                      ? e.content.slice(Math.max(0, idx - 20), idx + 60)
                      : e.content
                    return (
                      <button
                        key={e.date}
                        onClick={() => { setViewDate(e.date); setEditing(false); setSearch('') }}
                        style={{ background: 'var(--glass)', borderRadius: 16, padding: '12px 16px', border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}
                      >
                        <div style={{ fontSize: 10, color: 'var(--soft)', marginBottom: 4, fontWeight: 600, letterSpacing: '0.3px' }}>{fmtDate(e.date)}</div>
                        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 13, color: 'var(--plum)', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } as React.CSSProperties}>
                          {idx >= 0 && idx > 20 ? '...' : ''}{snippet}{idx >= 0 && idx + 60 < e.content.length ? '...' : ''}
                        </div>
                      </button>
                    )
                  })
                }
                {search && entries.filter(e => e.date !== viewDate && (e.content.toLowerCase().includes(search.toLowerCase()) || e.date.includes(search))).length === 0 && (
                  <p style={{ fontSize: 13, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, textAlign: 'center', padding: '16px 0' }}>no entries match &ldquo;{search}&rdquo;</p>
                )}
              </div>
            </>
          )}

        </main>
        <BottomNav />
      </div>
      <Toast message={toast} />
    </>
  )
}
