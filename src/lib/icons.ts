export interface IconDef {
  name: string
  bg: string
  stroke: string
  path: string
}

export const ICONS: IconDef[] = [
  { name: 'moon',    bg: 'rgba(138,88,104,0.18)', stroke: '#7a4860', path: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' },
  { name: 'star',    bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
  { name: 'sun',     bg: 'rgba(238,200,200,0.6)',  stroke: '#b85868', path: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>' },
  { name: 'heart',   bg: 'rgba(238,200,200,0.6)',  stroke: '#b85868', path: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>' },
  { name: 'leaf',    bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>' },
  { name: 'coffee',  bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>' },
  { name: 'droplet', bg: 'rgba(168,184,208,0.5)',  stroke: '#4868a8', path: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>' },
  { name: 'sparkle', bg: 'rgba(238,200,200,0.6)',  stroke: '#b85868', path: '<path d="M12 3L13.5 8.5L19 10L13.5 11.5L12 17L10.5 11.5L5 10L10.5 8.5L12 3z"/>' },
  { name: 'cloud',   bg: 'rgba(168,184,208,0.5)',  stroke: '#4868a8', path: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>' },
  { name: 'sunset',  bg: 'rgba(238,200,200,0.6)',  stroke: '#b85868', path: '<path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="9" x2="12" y2="2"/><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"/><line x1="1" y1="18" x2="3" y2="18"/><line x1="21" y1="18" x2="23" y2="18"/><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"/>' },
  { name: 'feather', bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/>' },
  { name: 'eye',     bg: 'rgba(138,88,104,0.18)',  stroke: '#7a4860', path: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>' },
  { name: 'zap',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>' },
  { name: 'wind',    bg: 'rgba(168,184,208,0.5)',  stroke: '#4868a8', path: '<path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/>' },
]

// ── Workout-specific icons ────────────────────────────────────────────────────

export const WORKOUT_ICONS: IconDef[] = [
  // 0 — strength
  { name: 'strength', bg: 'rgba(168,184,208,0.5)', stroke: '#4868a8',
    path: '<path d="M5 8v8M19 8v8M3 10v4M21 10v4M5 12h14"/>' },
  // 1 — cardio (running figure)
  { name: 'cardio',   bg: 'rgba(238,200,200,0.6)', stroke: '#b85868',
    path: '<circle cx="15" cy="3" r="1.5"/><path d="M13 5l-2 4M11 9l-3 5M11 9l3 4M12 6l-3 2M14 6l3-1"/>' },
  // 2 — yoga / pilates (lotus)
  { name: 'yoga',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020',
    path: '<path d="M12 16c-3-2-4-6-3-9 1 1 2 4 3 5 1-1 2-4 3-5 1 3 0 7-3 9z"/><path d="M12 16c-4-1-5-5-4-8 1 1 2 4 3 5"/><path d="M12 16c4-1 5-5 4-8-1 1-2 4-3 5"/><path d="M8 17q4 2 8 0"/>' },
]
