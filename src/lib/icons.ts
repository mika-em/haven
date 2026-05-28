export interface IconDef {
  name: string
  bg: string
  stroke: string
  path: string
}

export const ICONS: IconDef[] = [
  // ── Wellness ─────────────────────────────────────────────────────────────────
  { name: 'moon',    bg: 'rgba(var(--mc),0.18)',  stroke: '#7a4860', path: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' },
  { name: 'sun',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>' },
  { name: 'heart',   bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>' },
  { name: 'sparkle', bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M12 3L13.5 8.5L19 10L13.5 11.5L12 17L10.5 11.5L5 10L10.5 8.5L12 3z"/>' },
  // ── Body ─────────────────────────────────────────────────────────────────────
  { name: 'droplet', bg: 'rgba(var(--pc),0.5)',  stroke: '#4868a8', path: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>' },
  { name: 'leaf',    bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>' },
  { name: 'apple',   bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06z"/><path d="M10 2c1 .5 2 2 2 5"/>' },
  { name: 'dumbbell',bg: 'rgba(var(--pc),0.5)',  stroke: '#4868a8', path: '<path d="M6 5v14M18 5v14M3 9.5v5M21 9.5v5M6 7h2M16 7h2M6 17h2M16 17h2"/>' },
  // ── Mind ─────────────────────────────────────────────────────────────────────
  { name: 'book',    bg: 'rgba(var(--pc),0.5)',  stroke: '#4868a8', path: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>' },
  { name: 'pen',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>' },
  { name: 'music',   bg: 'rgba(var(--mc),0.18)',  stroke: '#7a4860', path: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>' },
  { name: 'palette', bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>' },
  // ── Work ─────────────────────────────────────────────────────────────────────
  { name: 'briefcase',bg: 'rgba(var(--pc),0.5)', stroke: '#4868a8', path: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>' },
  { name: 'code',    bg: 'rgba(var(--pc),0.5)',  stroke: '#4868a8', path: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>' },
  { name: 'target',  bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>' },
  { name: 'star',    bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
  // ── Life ─────────────────────────────────────────────────────────────────────
  { name: 'coffee',  bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>' },
  { name: 'home',    bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>' },
  { name: 'flame',   bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>' },
  { name: 'smile',   bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<circle cx="12" cy="12" r="10"/><path d="M8 13s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>' },
  { name: 'bell',    bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>' },
  { name: 'gift',    bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>' },
  { name: 'feather', bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/><line x1="17.5" y1="15" x2="9" y2="15"/>' },
  { name: 'camera',  bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>' },
  { name: 'umbrella',bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M23 12a11.05 11.05 0 0 0-22 0zm-5 7a3 3 0 0 1-6 0v-7"/>' },
  { name: 'crown',   bg: 'rgba(var(--bc),0.6)',  stroke: '#b85868', path: '<path d="M2 4l4 8 6-6 6 6 4-8v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>' },
  // ── Nature ───────────────────────────────────────────────────────────────────
  { name: 'mountain',bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<polygon points="3 20 11.5 4 20 20 3 20"/><path d="m14.5 14-3-4.5-3 4.5"/>' },
  { name: 'sprout',  bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M7 20h10M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>' },
  { name: 'flower',  bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<circle cx="12" cy="12" r="3"/><path d="M12 5a3 3 0 0 1 0 6M12 5a3 3 0 0 0 0 6M12 19a3 3 0 0 0 0-6M12 19a3 3 0 0 1 0-6M5 12a3 3 0 0 1 6 0M5 12a3 3 0 0 0 6 0M19 12a3 3 0 0 0-6 0M19 12a3 3 0 0 1-6 0"/>' },
  { name: 'tree',    bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M12 22v-7M9 9l3-7 3 7H9z"/><path d="M7.5 14l4.5-5 4.5 5H7.5z"/><path d="M5 19l7-8 7 8H5z"/>' },
  { name: 'bike',    bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 0 0-1 1v11.5"/><path d="M5.5 14L9 7h5l2 4"/><path d="M9 7l6 6.5"/>' },
  { name: 'wind',    bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/>' },
  { name: 'compass', bg: 'rgba(168,187,160,0.5)',  stroke: '#487850', path: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>' },
  { name: 'waves',   bg: 'rgba(var(--pc),0.5)',  stroke: '#4868a8', path: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>' },
  { name: 'zap',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>' },
  { name: 'award',   bg: 'rgba(200,168,112,0.45)', stroke: '#987020', path: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>' },
]

// ── Workout-specific icons ────────────────────────────────────────────────────

export const WORKOUT_ICONS: IconDef[] = [
  // 0 — strength
  { name: 'strength', bg: 'rgba(var(--pc),0.5)', stroke: '#4868a8',
    path: '<path d="M5 8v8M19 8v8M3 10v4M21 10v4M5 12h14"/>' },
  // 1 — cardio (running figure)
  { name: 'cardio',   bg: 'rgba(var(--bc),0.6)', stroke: '#b85868',
    path: '<circle cx="15" cy="3" r="1.5"/><path d="M13 5l-2 4M11 9l-3 5M11 9l3 4M12 6l-3 2M14 6l3-1"/>' },
  // 2 — yoga / pilates (lotus)
  { name: 'yoga',     bg: 'rgba(200,168,112,0.45)', stroke: '#987020',
    path: '<path d="M12 16c-3-2-4-6-3-9 1 1 2 4 3 5 1-1 2-4 3-5 1 3 0 7-3 9z"/><path d="M12 16c-4-1-5-5-4-8 1 1 2 4 3 5"/><path d="M12 16c4-1 5-5 4-8-1 1-2 4-3 5"/><path d="M8 17q4 2 8 0"/>' },
]
