'use client'

import { useState } from 'react'
import type { Habit, MeasureType, ScheduleType } from '@/lib/habits'
import BottomModal from './BottomModal'
import IconPicker from './IconPicker'

// ── Color swatches ────────────────────────────────────────────────────────────

const HABIT_COLORS = [
  { label: 'rose',    value: '#c9957a' },
  { label: 'mauve',   value: '#9b7fa6' },
  { label: 'sage',    value: '#88b48c' },
  { label: 'sky',     value: '#7aafc9' },
  { label: 'gold',    value: '#c8a870' },
  { label: 'blush',   value: '#e8b4b0' },
  { label: 'slate',   value: '#8898aa' },
  { label: 'plum',    value: '#7a5c7a' },
]

// ── Types ─────────────────────────────────────────────────────────────────────

export type HabitFormData = Omit<Habit, 'id' | 'user_id' | 'created_at'> & { id?: string }

interface HabitModalProps {
  habit?: Habit
  routineStepNames?: string[]
  onClose: () => void
  onSave: (data: HabitFormData) => void
  onDelete?: (id: string) => void
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const DAY_VALS   = [1, 2, 3, 4, 5, 6, 0]

export default function HabitModal({
  habit, routineStepNames = [], onClose, onSave, onDelete,
}: HabitModalProps) {
  const isEdit = !!habit

  const [name,          setName]          = useState(habit?.name ?? '')
  const [iconIdx,       setIconIdx]       = useState(habit?.icon_idx ?? 0)
  const [color,         setColor]         = useState<string | null>(habit?.color ?? null)
  const [scheduleType,  setScheduleType]  = useState<ScheduleType>(habit?.schedule_type ?? 'daily')
  const [scheduleDays,  setScheduleDays]  = useState<number[]>(
    habit?.schedule_days?.length ? habit.schedule_days : [1, 2, 3, 4, 5]
  )
  const [weeklyTarget,  setWeeklyTarget]  = useState(habit?.weekly_target ?? 3)
  const [intervalDays,  setIntervalDays]  = useState(habit?.interval_days ?? 2)
  const [reminderTime,  setReminderTime]  = useState(habit?.reminder_time ?? '')
  const [routineAnchor, setRoutineAnchor] = useState(habit?.routine_anchor ?? '')
  const [measureType,   setMeasureType]   = useState<MeasureType>(habit?.measure_type ?? 'binary')
  const [targetValue,   setTargetValue]   = useState(habit?.target_value != null ? String(habit.target_value) : '')
  const [targetUnit,    setTargetUnit]    = useState(habit?.target_unit ?? '')
  const [err,           setErr]           = useState('')

  const fs: React.CSSProperties = {
    width: '100%', background: 'var(--field)',
    border: '1px solid rgba(var(--rc),0.15)', borderRadius: 12,
    padding: '10px 13px', fontSize: 15, color: 'var(--plum)', outline: 'none',
    fontFamily: 'DM Sans, sans-serif',
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 10, fontWeight: 700, letterSpacing: '1.2px',
    textTransform: 'uppercase', color: 'var(--soft)', marginBottom: 6,
  }

  function toggleDay(day: number) {
    setScheduleDays(prev =>
      prev.includes(day)
        ? prev.length > 1 ? prev.filter(d => d !== day) : prev
        : [...prev, day]
    )
  }

  function handleSave() {
    if (!name.trim()) { setErr('give your habit a name'); return }
    onSave({
      ...(isEdit ? { id: habit!.id } : {}),
      name: name.trim().toLowerCase(),
      icon_idx: iconIdx,
      color: color,
      sort_order: habit?.sort_order ?? 0,
      schedule_type: scheduleType,
      schedule_days: scheduleType === 'weekdays' ? [...scheduleDays].sort((a, b) => a - b) : null,
      weekly_target: scheduleType === 'weekly_target' ? weeklyTarget : null,
      interval_days: scheduleType === 'interval' ? intervalDays : null,
      measure_type: measureType,
      target_value: measureType !== 'binary' ? (Number(targetValue) || null) : null,
      target_unit:  measureType !== 'binary' ? (targetUnit.trim() || null) : null,
      reminder_time: reminderTime.trim() || null,
      routine_anchor: routineAnchor.trim() || null,
      energy_tag: habit?.energy_tag ?? null,
      status: habit?.status ?? 'active',
    })
  }

  const SCHEDULE_OPTIONS: { type: ScheduleType; label: string; hint: string }[] = [
    { type: 'daily',         label: 'every day',          hint: 'shows up daily' },
    { type: 'weekdays',      label: 'specific days',      hint: 'choose which days' },
    { type: 'weekly_target', label: 'x times per week',   hint: 'flexible weekly goal' },
    { type: 'interval',      label: 'every n days',       hint: 'e.g. every other day' },
  ]

  return (
    <BottomModal
      title={isEdit ? 'edit habit' : 'a new habit'}
      onClose={onClose}
      onSave={handleSave}
      saveLabel={isEdit ? 'save changes' : 'add habit'}
      saveDisabled={!name.trim()}
    >
      {/* Icon */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>icon</div>
        <IconPicker selected={iconIdx} onSelect={setIconIdx} />
      </div>

      {/* Color */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>color</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setColor(null)}
            style={{
              width: 28, height: 28, borderRadius: '50%',
              border: `2px solid ${color === null ? 'var(--mauve)' : 'var(--line)'}`,
              background: 'var(--glass)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 10, color: 'var(--soft)',
            }}
          >✦</button>
          {HABIT_COLORS.map(c => (
            <button
              key={c.value}
              type="button"
              onClick={() => setColor(c.value)}
              style={{
                width: 28, height: 28, borderRadius: '50%',
                border: `2px solid ${color === c.value ? c.value : 'transparent'}`,
                background: c.value, cursor: 'pointer',
                outline: color === c.value ? `2px solid ${c.value}` : 'none',
                outlineOffset: 2,
              }}
            />
          ))}
        </div>
      </div>

      {/* Name */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>habit name</div>
        <input
          value={name}
          onChange={e => { setName(e.target.value); setErr('') }}
          autoFocus={!isEdit}
          autoCapitalize="none"
          enterKeyHint="next"
          placeholder="e.g. drink water"
          style={{ ...fs, borderColor: err ? 'var(--rose)' : 'rgba(var(--rc),0.15)' }}
        />
        {err && <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4 }}>{err}</div>}
      </div>

      {/* Schedule type */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>schedule</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {SCHEDULE_OPTIONS.map(opt => {
            const active = scheduleType === opt.type
            return (
              <button
                key={opt.type}
                type="button"
                onClick={() => setScheduleType(opt.type)}
                style={{
                  padding: '9px 10px', borderRadius: 12,
                  border: `1.5px solid ${active ? 'var(--rose)' : 'var(--line)'}`,
                  background: active ? 'rgba(var(--rc),0.1)' : 'transparent',
                  cursor: 'pointer', textAlign: 'left',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: active ? 700 : 500, color: active ? 'var(--rose)' : 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>
                  {opt.label}
                </div>
                <div style={{ fontSize: 9, color: 'var(--soft)', marginTop: 2, fontFamily: 'DM Sans, sans-serif', opacity: 0.7 }}>
                  {opt.hint}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Specific days */}
      {scheduleType === 'weekdays' && (
        <div style={{ marginBottom: 14 }}>
          <div style={labelStyle}>which days</div>
          <div style={{ display: 'flex', gap: 5 }}>
            {DAY_LABELS.map((label, i) => {
              const day = DAY_VALS[i]
              const active = scheduleDays.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  style={{
                    flex: 1, height: 36, borderRadius: 8,
                    border: `1.5px solid ${active ? 'var(--rose)' : 'var(--line)'}`,
                    background: active ? 'rgba(var(--rc),0.12)' : 'transparent',
                    fontSize: 10, fontWeight: active ? 700 : 400,
                    color: active ? 'var(--rose)' : 'var(--soft)',
                    cursor: 'pointer', fontFamily: 'DM Sans, sans-serif',
                    transition: 'all 0.15s',
                  }}
                >{label}</button>
              )
            })}
          </div>
        </div>
      )}

      {/* Weekly target */}
      {scheduleType === 'weekly_target' && (
        <div style={{ marginBottom: 14 }}>
          <div style={labelStyle}>times per week</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => setWeeklyTarget(t => Math.max(1, t - 1))}
              style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid var(--line)', background: 'transparent', fontSize: 18, color: 'var(--soft)', cursor: 'pointer' }}
            >−</button>
            <span style={{ fontSize: 22, fontFamily: 'Cormorant Garamond, serif', fontWeight: 300, color: 'var(--plum)', minWidth: 28, textAlign: 'center' }}>{weeklyTarget}</span>
            <button
              type="button"
              onClick={() => setWeeklyTarget(t => Math.min(7, t + 1))}
              style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid var(--line)', background: 'transparent', fontSize: 18, color: 'var(--soft)', cursor: 'pointer' }}
            >+</button>
            <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.65 }}>day{weeklyTarget !== 1 ? 's' : ''} a week</span>
          </div>
        </div>
      )}

      {/* Interval days */}
      {scheduleType === 'interval' && (
        <div style={{ marginBottom: 14 }}>
          <div style={labelStyle}>every how many days</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => setIntervalDays(n => Math.max(2, n - 1))}
              style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid var(--line)', background: 'transparent', fontSize: 18, color: 'var(--soft)', cursor: 'pointer' }}
            >−</button>
            <span style={{ fontSize: 22, fontFamily: 'Cormorant Garamond, serif', fontWeight: 300, color: 'var(--plum)', minWidth: 28, textAlign: 'center' }}>{intervalDays}</span>
            <button
              type="button"
              onClick={() => setIntervalDays(n => Math.min(30, n + 1))}
              style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid var(--line)', background: 'transparent', fontSize: 18, color: 'var(--soft)', cursor: 'pointer' }}
            >+</button>
            <span style={{ fontSize: 11, color: 'var(--soft)', opacity: 0.65 }}>days</span>
          </div>
        </div>
      )}

      {/* Reminder time */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>reminder time <span style={{ opacity: 0.5, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span></div>
        <input
          type="time"
          value={reminderTime}
          onChange={e => setReminderTime(e.target.value)}
          style={{ ...fs, colorScheme: 'dark', width: 'auto' }}
        />
        <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 4, opacity: 0.55 }}>
          push notifications come in a later update
        </div>
      </div>

      {/* Measure type */}
      <div style={{ marginBottom: 14 }}>
        <div style={labelStyle}>how do you measure it</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['binary', 'count', 'duration'] as const).map(mt => {
            const hints: Record<MeasureType, string> = { binary: 'done / not done', count: 'count toward a goal', duration: 'log minutes' }
            const active = measureType === mt
            return (
              <button
                key={mt}
                type="button"
                onClick={() => setMeasureType(mt)}
                style={{
                  flex: 1, padding: '8px 6px', borderRadius: 12,
                  border: `1.5px solid ${active ? 'var(--rose)' : 'var(--line)'}`,
                  background: active ? 'rgba(var(--rc),0.1)' : 'transparent',
                  cursor: 'pointer', textAlign: 'center', transition: 'all 0.15s',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: active ? 700 : 500, color: active ? 'var(--rose)' : 'var(--plum)', fontFamily: 'DM Sans, sans-serif' }}>
                  {mt}
                </div>
                <div style={{ fontSize: 8.5, color: 'var(--soft)', marginTop: 2, fontFamily: 'DM Sans, sans-serif', opacity: 0.65, lineHeight: 1.2 }}>
                  {hints[mt]}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Goal (count / duration) */}
      {measureType !== 'binary' && (
        <div style={{ marginBottom: 14 }}>
          <div style={labelStyle}>goal</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={targetValue}
              onChange={e => setTargetValue(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder={measureType === 'duration' ? '20' : '8'}
              style={{ ...fs, width: 72, textAlign: 'center' }}
            />
            <input
              value={targetUnit}
              onChange={e => setTargetUnit(e.target.value)}
              autoCapitalize="none"
              placeholder={measureType === 'duration' ? 'min' : 'glasses'}
              style={{ ...fs, flex: 1 }}
            />
          </div>
          <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 4, opacity: 0.55 }}>
            a day counts as done when you reach this goal
          </div>
        </div>
      )}

      {/* Routine anchor */}
      <div style={{ marginBottom: isEdit ? 18 : 0 }}>
        <div style={labelStyle}>anchor to routine step <span style={{ opacity: 0.5, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span></div>
        {routineStepNames.length > 0 ? (
          <select
            value={routineAnchor}
            onChange={e => setRoutineAnchor(e.target.value)}
            style={{ ...fs }}
          >
            <option value="">— no anchor —</option>
            {routineStepNames.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : (
          <input
            value={routineAnchor}
            onChange={e => setRoutineAnchor(e.target.value)}
            autoCapitalize="none"
            placeholder="e.g. after morning coffee"
            style={fs}
          />
        )}
        <div style={{ fontSize: 10, color: 'var(--soft)', marginTop: 4, opacity: 0.55 }}>
          linking habits to existing rituals helps them stick
        </div>
      </div>

      {/* Delete (edit mode) */}
      {isEdit && onDelete && (
        <button
          type="button"
          onClick={() => onDelete(habit!.id)}
          style={{
            width: '100%', padding: '10px 0', borderRadius: 12,
            border: '1px solid rgba(var(--rc),0.2)', background: 'rgba(var(--rc),0.06)',
            fontSize: 13, color: 'var(--rose)', cursor: 'pointer',
            fontFamily: 'DM Sans, sans-serif',
          }}
        >
          delete habit
        </button>
      )}
    </BottomModal>
  )
}
