'use client'

import { useEffect, useRef, useState } from 'react'
import TopNav from '@/components/layout/TopNav'
import BottomNav from '@/components/layout/BottomNav'
import IconBubble from '@/components/ui/IconBubble'
import { ICONS } from '@/lib/icons'
import { tryCreateClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type Card,
  formatDur, parseDur, toPickerTime, fromPickerTime,
  timeToMinutes, minutesToTime, formatTimeDisplay, insertCardSorted,
  DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE, buildFreshDay,
  readRoutines, isOnboarded, localDateStr,
} from '@/lib/schedule'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

// ── Section routing ───────────────────────────────────────────────────────────

const DEFAULT_EVENING_CUTOFF_MINS = 21 * 60 + 30  // 21:30 default
const MORNING_BUFFER_MINS = 120                    // 2 hours after wake

function getMorningEndMins(wakeTime: string): number {
  const t = timeToMinutes(wakeTime)
  return t !== null ? t + MORNING_BUFFER_MINS : 9 * 60
}

type SectionId = 'morning' | 'main' | 'evening'

function getTargetSection(time: string, morningEndMins: number, eveningCutoffMins: number): SectionId {
  const t = timeToMinutes(time)
  if (t === null) return 'morning'
  if (t >= eveningCutoffMins) return 'evening'
  if (t < morningEndMins) return 'morning'
  return 'main'
}

// ── Section data model ────────────────────────────────────────────────────────

interface Section { id: string; title: string; cards: Card[] }

type ModalState =
  | { type: 'add-card'; prefillTime?: string }
  | { type: 'edit-card'; card: Card }
  | null

function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

const TODAY = localDateStr()

const FIXED_SECTIONS: SectionId[] = ['morning', 'main', 'evening']

function ensureSections(raw: Section[]): Section[] {
  // Always return exactly 3 sections in the right order, migrating old data
  const byId: Record<string, Section> = {}
  for (const s of raw) byId[s.id] = s
  return FIXED_SECTIONS.map(id => byId[id] ?? { id, title: '', cards: [] })
}


// ── CheckButton ───────────────────────────────────────────────────────────────

function CheckButton({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      style={{
        width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
        border: `1.5px solid ${done ? 'var(--sage-d)' : 'rgba(196,120,128,0.2)'}`,
        background: done ? 'var(--sage)' : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', transition: 'all 0.2s',
      }}
    >
      {done && <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polyline points="2,6 5,9 10,3"/></svg>}
    </button>
  )
}

// ── ScheduleCard ──────────────────────────────────────────────────────────────

function ScheduleCard({ card, editing, onToggle, onEdit, onDelete }: {
  card: Card; editing: boolean
  onToggle: () => void; onEdit: () => void; onDelete: () => void
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      background: card.highlight
        ? 'linear-gradient(135deg,rgba(168,184,208,0.2),rgba(196,120,128,0.08))'
        : 'var(--glass)',
      backdropFilter: 'blur(12px)',
      border: card.highlight ? '1.5px solid rgba(168,184,208,0.35)' : '1px solid rgba(255,255,255,0.85)',
      borderRadius: 14, padding: '11px 14px', marginBottom: 6,
      opacity: card.done ? 0.28 : 1, transition: 'opacity 0.2s',
    }}>
      <div style={{ minWidth: 48, textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--soft)' }}>{formatTimeDisplay(card.time)}</div>
        {card.dur > 0 && <div style={{ fontSize: 10, color: 'var(--soft)', opacity: 0.6, marginTop: 1 }}>{formatDur(card.dur)}</div>}
      </div>
      <IconBubble iconIdx={card.iconIdx} size={30} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--plum)', lineHeight: 1.3, textDecoration: card.done ? 'line-through' : 'none', textDecorationColor: 'var(--soft)' }}>
          {card.label}
        </div>
        {card.note && <div style={{ fontSize: 11, color: 'var(--soft)', marginTop: 1, lineHeight: 1.4 }}>{card.note}</div>}
        {card.tip  && <div style={{ fontSize: 10.5, color: 'var(--rose)', marginTop: 2, fontStyle: 'italic', opacity: 0.85 }}>{card.tip}</div>}
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
        {editing && (
          card.routine ? (
            // Routine cards can't be deleted here — use the routines settings page
            <div title="edit in routines settings" style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(196,120,128,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="var(--soft)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}>
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
              </svg>
            </div>
          ) : (
            <>
              <button onClick={onEdit} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(168,184,208,0.3)', color: 'var(--mauve)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button onClick={onDelete} style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(196,120,128,0.12)', color: 'var(--rose)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
              </button>
            </>
          )
        )}
        <CheckButton done={card.done} onToggle={onToggle} />
      </div>
    </div>
  )
}

// ── SectionBlock ──────────────────────────────────────────────────────────────

function SectionBlock({ section, title, subtitle, editing, onToggleEdit, onToggleCard, onEditCard, onDeleteCard, onAdd, onEditSubtitle, routinesHref }: {
  section: Section
  title: string
  subtitle: string
  editing: boolean
  onToggleEdit: () => void
  onToggleCard: (id: string) => void
  onEditCard: (card: Card) => void
  onDeleteCard: (id: string) => void
  onAdd: () => void
  onEditSubtitle?: () => void
  routinesHref?: string   // when set, shows an "edit routines" button in the header
}) {
  const hasTitle = title.length > 0
  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '22px 0 10px' }}>
        {hasTitle && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>
              {title}
            </span>
            {routinesHref && (
              <Link
                href={routinesHref}
                style={{
                  display: 'flex', alignItems: 'center', gap: 3,
                  background: 'rgba(196,120,128,0.08)',
                  border: '1px solid rgba(196,120,128,0.2)',
                  borderRadius: 7, padding: '2px 7px',
                  fontSize: 9, fontWeight: 600, letterSpacing: '0.4px',
                  textTransform: 'uppercase', color: 'var(--soft)',
                  textDecoration: 'none', fontFamily: 'DM Sans, sans-serif',
                  transition: 'all 0.15s',
                }}
              >
                <svg viewBox="0 0 24 24" width={8} height={8} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
                edit routines
              </Link>
            )}
          </div>
        )}
        <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
        {subtitle && (onEditSubtitle ? (
          <button onClick={onEditSubtitle} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.7, whiteSpace: 'nowrap', letterSpacing: '0.3px', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
              {subtitle}
            </span>
            <svg viewBox="0 0 24 24" width={8} height={8} fill="none" stroke="var(--soft)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
        ) : (
          <span style={{ fontSize: 9, color: 'var(--soft)', opacity: 0.6, whiteSpace: 'nowrap', letterSpacing: '0.3px' }}>
            {subtitle}
          </span>
        ))}
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            onClick={onAdd}
            style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px', fontSize: 13, lineHeight: 1.4, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
          >
            +
          </button>
          <button
            onClick={onToggleEdit}
            style={{ background: editing ? 'rgba(196,120,128,0.08)' : 'none', border: `1px solid ${editing ? 'var(--rose)' : 'var(--line)'}`, borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: editing ? 'var(--rose)' : 'var(--soft)', cursor: 'pointer', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', transition: 'all 0.2s' }}
          >
            {editing ? 'done' : 'edit'}
          </button>
        </div>
      </div>

      {section.cards.length === 0 && (
        <p style={{ fontSize: 12, color: 'var(--soft)', fontStyle: 'italic', opacity: 0.6, padding: '4px 0 8px' }}>
          nothing here yet — tap + to add
        </p>
      )}

      {section.cards.map(card => (
        <ScheduleCard
          key={card.id} card={card} editing={editing}
          onToggle={() => onToggleCard(card.id)}
          onEdit={() => onEditCard(card)}
          onDelete={() => onDeleteCard(card.id)}
        />
      ))}
    </div>
  )
}

// ── Icon picker ───────────────────────────────────────────────────────────────

function IconPicker({ selected, onSelect }: { selected: number; onSelect: (i: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
      {ICONS.map((ic, i) => (
        <button key={i} onClick={() => onSelect(i)} style={{ width: 30, height: 30, borderRadius: '50%', border: `2px solid ${i === selected ? 'var(--mauve)' : 'transparent'}`, background: ic.bg, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'border-color 0.15s' }}>
          <svg viewBox="0 0 24 24" width={12} height={12} fill="none" stroke={ic.stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ic.path }} />
        </button>
      ))}
    </div>
  )
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function ModalRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      {label && <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 5 }}>{label}</div>}
      {children}
    </div>
  )
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null
  return <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{msg}</div>
}

type FieldErrors = Partial<Record<'time' | 'label' | 'dur', string>>

function Modal({ modal, onClose, onSaveCard }: {
  modal: ModalState
  onClose: () => void
  onSaveCard: (card: Omit<Card, 'id' | 'done'> & { id?: string }) => void
}) {
  const existing = modal?.type === 'edit-card' ? modal.card : null
  const prefill  = modal?.type === 'add-card'  ? (modal.prefillTime ?? '') : ''

  const [iconIdx,   setIconIdx] = useState(existing?.iconIdx ?? 0)
  const [time,      setTime]    = useState(existing ? toPickerTime(existing.time) : prefill)
  const [dur,       setDur]     = useState<number>(existing?.dur ?? 0)
  const [label,     setLabel]   = useState(existing?.label ?? '')
  const [note,      setNote]    = useState(existing?.note ?? '')
  const [tip,       setTip]     = useState(existing?.tip ?? '')
  const [highlight, setHL]      = useState(existing?.highlight ?? false)
  const [errors,    setErrors]  = useState<FieldErrors>({})

  if (!modal) return null

  const mf: React.CSSProperties = {
    width: '100%', background: 'rgba(255,248,248,0.6)',
    border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  function validate(): FieldErrors {
    const e: FieldErrors = {}
    if (!label.trim()) e.label = 'task name is required'
    if (!time)         e.time  = 'time is required'
    if (dur < 0)       e.dur   = 'duration must be 0 or more'
    return e
  }

  function handleSave() {
    const e = validate()
    if (Object.keys(e).length) { setErrors(e); return }
    onSaveCard({ id: existing?.id, time: fromPickerTime(time), dur, label, note, tip, iconIdx, highlight })
  }

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose() }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'rgba(253,240,240,0.97)', borderRadius: '24px 24px 0 0', padding: '24px 22px 36px', width: '100%', maxWidth: 430, maxHeight: '88vh', overflowY: 'auto', animation: 'slideUp 0.25s ease both' }}>
        <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 18, fontStyle: 'italic' }}>
          {existing ? 'edit task' : 'add task'}
        </h3>

        <ModalRow label="icon"><IconPicker selected={iconIdx} onSelect={setIconIdx} /></ModalRow>

        <ModalRow label="time *">
          <input type="time" value={time} onChange={e => { setTime(e.target.value); setErrors(p => ({ ...p, time: undefined })) }} style={{ ...mf, borderColor: errors.time ? 'var(--rose)' : 'rgba(196,120,128,0.15)' }} />
          <FieldError msg={errors.time} />
        </ModalRow>

        <ModalRow label="duration (minutes)">
          <input type="number" min={0} max={480} value={dur || ''} onChange={e => setDur(Math.max(0, parseInt(e.target.value) || 0))} placeholder="e.g. 30" style={{ ...mf, borderColor: errors.dur ? 'var(--rose)' : 'rgba(196,120,128,0.15)' }} />
          <FieldError msg={errors.dur} />
        </ModalRow>

        <ModalRow label="task *">
          <input value={label} onChange={e => { setLabel(e.target.value); setErrors(p => ({ ...p, label: undefined })) }} placeholder="what are you doing?" autoFocus={!existing} style={{ ...mf, borderColor: errors.label ? 'var(--rose)' : 'rgba(196,120,128,0.15)' }} />
          <FieldError msg={errors.label} />
        </ModalRow>

        <ModalRow label="note">
          <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="optional context..." rows={2} style={{ ...mf, resize: 'none' }} />
        </ModalRow>

        <ModalRow label="tip (optional)">
          <input value={tip} onChange={e => setTip(e.target.value)} placeholder="energy tip or reminder" style={mf} />
        </ModalRow>

        <ModalRow label="">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--soft)', cursor: 'pointer' }}>
            <input type="checkbox" checked={highlight} onChange={e => setHL(e.target.checked)} />
            highlight card (deep work style)
          </label>
        </ModalRow>

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(196,120,128,0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
          <button onClick={handleSave} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>save</button>
        </div>
      </div>
    </div>
  )
}

// ── Toast ─────────────────────────────────────────────────────────────────────

function Toast({ message }: { message: string }) {
  return (
    <div style={{ position: 'fixed', bottom: 90, left: '50%', transform: `translateX(-50%) translateY(${message ? 0 : 20}px)`, background: 'var(--plum)', color: 'rgba(255,248,248,0.95)', padding: '9px 18px', borderRadius: 12, fontSize: 12, fontWeight: 500, opacity: message ? 1 : 0, transition: 'all 0.3s', whiteSpace: 'nowrap', zIndex: 999, pointerEvents: 'none' }}>
      {message}
    </div>
  )
}

// ── Wake prompt ───────────────────────────────────────────────────────────────

function WakePrompt({ draft, onChangeDraft, onConfirm, onSkip }: {
  draft: string
  onChangeDraft: (t: string) => void
  onConfirm: () => void
  onSkip: () => void
}) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cream)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 32px' }}>
      <div style={{ width: '100%', maxWidth: 340, textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 34, color: 'var(--mauve)', fontWeight: 300, marginBottom: 6 }}>
          good morning, Mika
        </h1>
        <p style={{ fontSize: 13, color: 'var(--soft)', marginBottom: 32, lineHeight: 1.5 }}>
          what time did you wake up?
        </p>
        <input
          type="time"
          value={draft}
          onChange={e => onChangeDraft(e.target.value)}
          style={{
            width: '100%', textAlign: 'center',
            background: 'var(--glass)', backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.85)', borderRadius: 16,
            padding: '16px', fontSize: 28, color: 'var(--plum)', outline: 'none',
            fontFamily: 'DM Sans, sans-serif', marginBottom: 20,
          }}
        />
        <button
          onClick={onConfirm}
          disabled={!draft}
          style={{
            width: '100%', padding: '14px', borderRadius: 16, border: 'none',
            background: draft ? 'linear-gradient(135deg, var(--rose), var(--mauve))' : 'rgba(196,120,128,0.3)',
            color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 15,
            fontWeight: 600, cursor: draft ? 'pointer' : 'not-allowed', marginBottom: 12,
          }}
        >
          start my day
        </button>
        <button
          onClick={onSkip}
          style={{ background: 'none', border: 'none', fontSize: 12, color: 'var(--soft)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
        >
          skip
        </button>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function TodayPage() {
  const [greeting, setGreeting]         = useState('')
  const [wakeTime, setWakeTime]         = useState('')
  const [showWakePrompt, setShowWakePrompt] = useState(false)
  const [wakeDraft, setWakeDraft]       = useState('')
  const [eveningCutoff, setEveningCutoff] = useState(DEFAULT_EVENING_CUTOFF_MINS)
  const [eveningModalOpen, setEveningModalOpen] = useState(false)
  const [eveningDraft, setEveningDraft] = useState('')
  const [energy, setEnergy]             = useState<'high' | 'medium' | 'low' | null>(null)
  const [intention, setIntention]     = useState('')
  const [intentionSet, setIntentionSet] = useState(false)
  const [draft, setDraft]             = useState('')
  const [sections, setSections]       = useState<Section[]>(buildFreshDay(DEFAULT_MORNING_ROUTINE, DEFAULT_EVENING_ROUTINE))
  const [editingId, setEditingId]     = useState<string | null>(null)
  const [modal, setModal]             = useState<ModalState>(null)
  const [toast, setToast]             = useState('')
  const [genDesc, setGenDesc]         = useState('')
  const [generating, setGenerating]   = useState(false)
  const [loaded, setLoaded]           = useState(false)

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sbRef      = useRef<SupabaseClient | null>(null)
  const userIdRef  = useRef<string | null>(null)
  const router     = useRouter()

  // ── Boot ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOnboarded()) { router.replace('/onboarding'); return }

    const h = new Date().getHours()
    setGreeting(h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : 'good evening')

    function migrateDur(sec: Section): Section {
      return { ...sec, cards: sec.cards.map(c => ({ ...c, dur: parseDur((c as Card & { dur: string | number }).dur) })) }
    }

    // ── Step 1: load from localStorage synchronously.
    //    setLoaded(true) is called INSIDE the block so it's always batched with
    //    setSections — preventing the persist effect from ever firing with stale defaults.
    {
      let sectionsSet = false
      try {
        const raw = localStorage.getItem('haven_v4')
        const s = raw ? JSON.parse(raw) : {}
        if (typeof s.eveningCutoff === 'number') setEveningCutoff(s.eveningCutoff)
        const scheduleKey = `schedule_${TODAY}`
        if (s[scheduleKey]?.sections?.length) {
          setSections(ensureSections(s[scheduleKey].sections.map(migrateDur)))
          if (s[scheduleKey].energy)    setEnergy(s[scheduleKey].energy)
          if (s[scheduleKey].intention) { setIntention(s[scheduleKey].intention); setDraft(s[scheduleKey].intention); setIntentionSet(true) }
          sectionsSet = true
        } else if (s.todaySections?.length) {
          setSections(ensureSections(s.todaySections.map(migrateDur)))
          if (s.todayEnergy)    setEnergy(s.todayEnergy)
          if (s.todayIntention) { setIntention(s.todayIntention); setDraft(s.todayIntention); setIntentionSet(true) }
          sectionsSet = true
        }
        // Wake time (show prompt if not set — but never block section loading)
        const todayWake = s[`wakeTime_${TODAY}`]
        if (todayWake) {
          setWakeTime(todayWake)
        } else {
          const now = new Date()
          const ph = now.getHours(), pm = now.getMinutes()
          setWakeDraft(ph < 10 ? `${String(ph).padStart(2, '0')}:${String(pm).padStart(2, '0')}` : '07:30')
          setShowWakePrompt(true)
        }
      } catch { /* localStorage unavailable */ }

      // Always build from routines if no saved schedule was found —
      // this runs even if wake time was skipped or localStorage partially failed
      if (!sectionsSet) {
        const { morning, evening } = readRoutines()
        setSections(buildFreshDay(morning, evening))
      }

      // Batch loaded=true with whatever setSections was called — prevents persist
      // effect from firing with stale initial state
      setLoaded(true)
    }

    // ── Step 2: async Supabase sync (override if authenticated + newer DB data)
    async function syncSupabase() {
      const sb = tryCreateClient()
      if (!sb) return
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return
      sbRef.current = sb; userIdRef.current = user.id
      const { data } = await sb.from('schedules').select('sections, energy, intention').eq('user_id', user.id).eq('date', TODAY).maybeSingle()
      if (!data) return
      if (data.sections?.length) setSections(ensureSections(data.sections.map(migrateDur)))
      if (data.energy)    setEnergy(data.energy as 'high' | 'medium' | 'low')
      if (data.intention) { setIntention(data.intention); setDraft(data.intention); setIntentionSet(true) }
    }

    syncSupabase()
  }, [])

  // ── Persist immediately to localStorage (per-day key) ───────────────────────
  useEffect(() => {
    if (!loaded) return
    try {
      const raw = localStorage.getItem('haven_v4')
      const existing = raw ? JSON.parse(raw) : {}
      localStorage.setItem('haven_v4', JSON.stringify({
        ...existing,
        [`schedule_${TODAY}`]: { sections, energy, intention },
      }))
    } catch {}
  }, [sections, energy, intention, loaded])

  // ── Debounced Supabase write ─────────────────────────────────────────────────
  useEffect(() => {
    if (!loaded || !sbRef.current || !userIdRef.current) return
    const sb = sbRef.current, uid = userIdRef.current
    const timer = setTimeout(() => {
      sb.from('schedules').upsert({ user_id: uid, date: TODAY, sections, energy, intention }, { onConflict: 'user_id,date' })
    }, 1000)
    return () => clearTimeout(timer)
  }, [sections, energy, intention, loaded])

  function showToast(msg: string) {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2200)
  }

  function handleSetWakeTime() {
    if (!wakeDraft) return
    const time = fromPickerTime(wakeDraft)
    setWakeTime(time)
    setShowWakePrompt(false)
    try {
      const raw = localStorage.getItem('haven_v4')
      const existing = raw ? JSON.parse(raw) : {}
      localStorage.setItem('haven_v4', JSON.stringify({ ...existing, [`wakeTime_${TODAY}`]: time }))
    } catch {}
  }

  function handleSkipWake() {
    const time = '7:30'
    setWakeTime(time)
    setShowWakePrompt(false)
    try {
      const raw = localStorage.getItem('haven_v4')
      const existing = raw ? JSON.parse(raw) : {}
      localStorage.setItem('haven_v4', JSON.stringify({ ...existing, [`wakeTime_${TODAY}`]: time }))
    } catch {}
  }

  // Progress
  const allCards  = sections.flatMap(s => s.cards)
  const doneCount = allCards.filter(c => c.done).length
  const total     = allCards.length
  const pct       = total ? Math.round((doneCount / total) * 100) : 0

  const morningEndMins = getMorningEndMins(wakeTime)
  const morningEndStr  = formatTimeDisplay(minutesToTime(morningEndMins))

  // Section metadata
  function getSectionMeta(id: SectionId): { title: string; subtitle: string; prefillTime: string } {
    if (id === 'morning') return {
      title: 'morning routine',
      subtitle: wakeTime ? `until ${morningEndStr}` : '',
      prefillTime: wakeTime ? toPickerTime(minutesToTime(timeToMinutes(wakeTime)! + 30)) || '07:30' : '07:30',
    }
    if (id === 'evening') return {
      title: 'evening routine',
      subtitle: `from ${formatTimeDisplay(minutesToTime(eveningCutoff))}`,
      prefillTime: toPickerTime(minutesToTime(eveningCutoff + 15)) || '21:45',
    }
    return {
      title: '',
      subtitle: `${morningEndStr} – ${formatTimeDisplay(minutesToTime(eveningCutoff))}`,
      prefillTime: toPickerTime(minutesToTime(Math.round((morningEndMins + eveningCutoff) / 2))) || '14:00',
    }
  }

  function toggleCard(sectionId: string, cardId: string) {
    setSections(prev => prev.map(s =>
      s.id !== sectionId ? s : { ...s, cards: s.cards.map(c => c.id !== cardId ? c : { ...c, done: !c.done }) }
    ))
  }

  function deleteCard(sectionId: string, cardId: string) {
    setSections(prev => prev.map(s =>
      s.id !== sectionId ? s : { ...s, cards: s.cards.filter(c => c.id !== cardId) }
    ))
    showToast('task removed')
  }

  function saveEveningCutoff() {
    const mins = timeToMinutes(fromPickerTime(eveningDraft))
    if (mins === null) return
    setEveningCutoff(mins)
    setEveningModalOpen(false)
    try {
      const raw = localStorage.getItem('haven_v4')
      const existing = raw ? JSON.parse(raw) : {}
      localStorage.setItem('haven_v4', JSON.stringify({ ...existing, eveningCutoff: mins }))
    } catch {}
  }

  function saveCard(data: Omit<Card, 'id' | 'done'> & { id?: string }) {
    // enforce lowercase on all user-entered card text
    const d = { ...data, label: data.label.toLowerCase(), note: (data.note ?? '').toLowerCase(), tip: (data.tip ?? '').toLowerCase() }
    setSections(prev => {
      if (d.id) {
        const currentSec = prev.find(s => s.cards.some(c => c.id === d.id))
        if (!currentSec) return prev
        const original = currentSec.cards.find(c => c.id === d.id)!
        const updated: Card = { ...original, ...d, id: original.id, done: original.done }
        const targetId = getTargetSection(updated.time, morningEndMins, eveningCutoff) as string
        const withoutCard = prev.map(s => ({ ...s, cards: s.cards.filter(c => c.id !== d.id) }))
        return withoutCard.map(s =>
          s.id !== targetId ? s : { ...s, cards: insertCardSorted(s.cards, updated) }
        )
      }
      const newCard: Card = { ...d, id: uid(), done: false }
      const targetId = getTargetSection(newCard.time, morningEndMins, eveningCutoff) as string
      return prev.map(s =>
        s.id !== targetId ? s : { ...s, cards: insertCardSorted(s.cards, newCard) }
      )
    })
    setModal(null)
    showToast(data.id ? 'task updated' : 'task added')
  }

  async function generateSchedule() {
    if (!genDesc.trim() || generating) return
    setGenerating(true)
    try {
      const res = await fetch('/api/generate-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: genDesc, energy: energy ?? 'medium', startAfter: minutesToTime(morningEndMins) }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      // Accept either { cards: [...] } or { sections: [...] } from the API
      const rawCards: (Card & { dur: string | number })[] = data.cards
        ?? (data.sections ?? []).flatMap((s: { cards: Card[] }) => s.cards)
      if (rawCards.length) {
        const mainCards: Card[] = rawCards
          .map(raw => ({
            ...raw,
            id:    uid(),
            done:  false,
            dur:   parseDur(raw.dur),
            // enforce lowercase
            label: (raw.label ?? '').toLowerCase(),
            note:  (raw.note  ?? '').toLowerCase(),
            tip:   (raw.tip   ?? '').toLowerCase(),
          }))
          // enforce start-after-morning: drop any card whose time falls inside the morning window
          .filter(card => {
            const t = timeToMinutes(card.time)
            return t === null || t >= morningEndMins
          })
          .sort((a, b) => (timeToMinutes(a.time) ?? 0) - (timeToMinutes(b.time) ?? 0))

        // Only replace the main section — morning and evening routines are NEVER touched
        setSections(prev => prev.map(s => s.id === 'main' ? { ...s, cards: mainCards } : s))
        setGenDesc('')
        showToast('schedule generated')
      }
    } catch { showToast('could not generate — check your API key') }
    setGenerating(false)
  }

  function setIntentionValue() {
    if (!draft.trim()) return
    setIntention(draft.trim())
    setIntentionSet(true)
  }

  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform:translateY(40px);opacity:0 } to { transform:translateY(0);opacity:1 } }
        .modal-field { width:100%; background:rgba(255,248,248,0.6); border:1px solid rgba(196,120,128,0.15); border-radius:12px; padding:10px 13px; font-size:14px; color:var(--plum); outline:none; font-family:DM Sans,sans-serif; }
        .modal-field:focus { border-color:rgba(196,120,128,0.4); }
        .modal-field::placeholder { color:rgba(138,88,104,0.32); }
      `}</style>

      {showWakePrompt && (
        <WakePrompt
          draft={wakeDraft}
          onChangeDraft={setWakeDraft}
          onConfirm={handleSetWakeTime}
          onSkip={handleSkipWake}
        />
      )}

      <div className="min-h-screen pb-28">
        <TopNav />
        <main className="page-main" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 80px)' }}>
          <div style={{ paddingTop: 80 }}>

            {/* Greeting */}
            <div style={{ marginBottom: 22 }}>
              <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--soft)', letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 5 }}>{greeting}</div>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 28, fontWeight: 300, color: 'var(--plum)', lineHeight: 1.2 }}>
                good to see you, <em style={{ color: 'var(--rose)' }}>Mika</em>
              </div>
            </div>

            {/* Energy */}
            <div style={{ background: 'var(--glass)', backdropFilter: 'blur(16px)', border: '1px solid rgba(255,255,255,0.85)', borderRadius: 20, padding: '16px 18px', marginBottom: 10, boxShadow: '0 2px 16px rgba(196,120,128,0.07)' }}>
              <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 10 }}>energy today</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {([
                  { level: 'high',   iconPath: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>' },
                  { level: 'medium', iconPath: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
                  { level: 'low',    iconPath: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' },
                ] as const).map(({ level, iconPath }) => {
                  const sel = energy === level
                  return (
                    <button key={level} onClick={() => setEnergy(level)} style={{ flex: 1, padding: '10px 6px', borderRadius: 13, border: `1.5px solid ${sel ? 'var(--rose)' : 'var(--line)'}`, background: sel ? 'rgba(238,200,200,0.5)' : 'rgba(255,248,248,0.5)', fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, fontWeight: 500, color: sel ? 'var(--plum)' : 'var(--soft)', cursor: 'pointer', transition: 'all 0.2s', textAlign: 'center' }}>
                      <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', margin: '0 auto 4px' }} dangerouslySetInnerHTML={{ __html: iconPath }} />
                      {level}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Intention */}
            <div style={{ background: 'linear-gradient(135deg,rgba(238,200,200,0.28),rgba(168,184,208,0.15))', border: '1px solid rgba(255,255,255,0.85)', borderRadius: 20, padding: '16px 18px', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.2px', textTransform: 'uppercase', color: 'var(--soft)' }}>today&apos;s intention</div>
                {intentionSet && <button onClick={() => { setDraft(intention); setIntentionSet(false) }} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '3px 9px', fontSize: 9, fontWeight: 600, color: 'var(--soft)', cursor: 'pointer', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>edit</button>}
              </div>
              {intentionSet ? (
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, color: 'var(--plum)', lineHeight: 1.5, minHeight: 28 }}>{intention}</div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="I intend to..." rows={2} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setIntentionValue() } }} style={{ flex: 1, height: 56, resize: 'none', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 17, background: 'rgba(255,248,248,0.6)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', color: 'var(--plum)', outline: 'none', lineHeight: 1.5 }} />
                  <button onClick={setIntentionValue} style={{ padding: '0 14px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, var(--blush), rgba(196,120,128,0.4))', color: 'var(--mauve)', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>set</button>
                </div>
              )}
            </div>

            {/* Progress */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--soft)', marginBottom: 5 }}>
                <span>progress</span><span>{doneCount} of {total}</span>
              </div>
              <div style={{ height: 4, borderRadius: 4, background: 'rgba(196,120,128,0.1)', overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, var(--blush), var(--rose))', width: `${pct}%`, transition: 'width 0.4s ease' }} />
              </div>
            </div>

            {/* Schedule sections first — the primary content */}
            {sections.map(section => {
              const meta = getSectionMeta(section.id as SectionId)
              return (
                <SectionBlock
                  key={section.id}
                  section={section}
                  title={meta.title}
                  subtitle={meta.subtitle}
                  editing={editingId === section.id}
                  onToggleEdit={() => setEditingId(prev => prev === section.id ? null : section.id)}
                  onToggleCard={cardId => toggleCard(section.id, cardId)}
                  onEditCard={card => setModal({ type: 'edit-card', card })}
                  onDeleteCard={cardId => deleteCard(section.id, cardId)}
                  onAdd={() => setModal({ type: 'add-card', prefillTime: meta.prefillTime })}
                  onEditSubtitle={section.id === 'evening' ? () => { setEveningDraft(toPickerTime(minutesToTime(eveningCutoff))); setEveningModalOpen(true) } : undefined}
                  routinesHref={section.id === 'morning' || section.id === 'evening' ? '/routines' : undefined}
                />
              )
            })}

            {/* Generate my day — tool at the bottom, use when you want AI help */}
            <div style={{ marginTop: 8, marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 10px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--soft)', whiteSpace: 'nowrap' }}>generate my day</span>
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, var(--line), transparent)' }} />
              </div>
              <textarea value={genDesc} onChange={e => setGenDesc(e.target.value)} placeholder="describe your day... e.g. I need to study 9–12, pick up Matt at 7, low energy afternoon, therapy at 3pm" rows={3} style={{ width: '100%', background: 'var(--glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', fontSize: 13, color: 'var(--plum)', outline: 'none', resize: 'none', lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', marginBottom: 8 }} />
              <button onClick={generateSchedule} disabled={generating || !genDesc.trim()} style={{ width: '100%', padding: '13px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: 18, cursor: generating || !genDesc.trim() ? 'not-allowed' : 'pointer', opacity: generating || !genDesc.trim() ? 0.55 : 1, transition: 'opacity 0.2s' }}>
                {generating ? 'generating...' : 'generate my schedule'}
              </button>
            </div>

          </div>
        </main>
        <BottomNav />
      </div>

      {modal && (
        <Modal modal={modal} onClose={() => setModal(null)} onSaveCard={saveCard} />
      )}

      {eveningModalOpen && (
        <div onClick={e => { if (e.target === e.currentTarget) setEveningModalOpen(false) }} style={{ position: 'fixed', inset: 0, background: 'rgba(61,40,48,0.32)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div style={{ background: 'rgba(253,240,240,0.97)', borderRadius: '24px 24px 0 0', padding: '24px 22px 36px', width: '100%', maxWidth: 430, animation: 'slideUp 0.25s ease both' }}>
            <h3 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 20, color: 'var(--mauve)', marginBottom: 6, fontStyle: 'italic' }}>evening routine</h3>
            <p style={{ fontSize: 12, color: 'var(--soft)', marginBottom: 18, lineHeight: 1.5 }}>
              when does your evening wind-down start? tasks from this time onward go into the evening section.
            </p>
            <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6 }}>starts at</div>
            <input
              type="time" value={eveningDraft} onChange={e => setEveningDraft(e.target.value)}
              style={{ width: '100%', background: 'rgba(255,248,248,0.6)', border: '1px solid rgba(196,120,128,0.15)', borderRadius: 12, padding: '10px 13px', fontSize: 14, color: 'var(--plum)', outline: 'none', fontFamily: 'DM Sans, sans-serif', marginBottom: 18 }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setEveningModalOpen(false)} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'rgba(196,120,128,0.1)', color: 'var(--soft)', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>cancel</button>
              <button onClick={saveEveningCutoff} disabled={!eveningDraft} style={{ flex: 1, padding: 13, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, var(--rose), var(--mauve))', color: 'white', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600, cursor: eveningDraft ? 'pointer' : 'not-allowed', opacity: eveningDraft ? 1 : 0.5 }}>save</button>
            </div>
          </div>
        </div>
      )}

      <Toast message={toast} />
    </>
  )
}
