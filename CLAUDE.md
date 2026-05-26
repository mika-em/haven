# Haven App

## Identity
A gentle daily rhythm companion. Calm, compassionate, one day at a time.
Not a productivity maximizer.

## Stack
- Next.js 14 (App Router), React, TypeScript
- Supabase (auth + database)
- Claude API — model `claude-sonnet-4-20250514`, prompts/system context in `/src/lib/prompts.js`
- dnd-kit for drag-and-drop
- Framer Motion or CSS-only animations (no other animation libs)

## Routes
| Route | Purpose |
|---|---|
| `/today` | Main daily hub — morning/main/evening sections, drag-drop cards, 8-step morning setup wizard, energy/focus tracking |
| `/reflect` | Midday check-in, evening reflection, weekly review (Sundays), monthly word, journal entries, wheel of life |
| `/grow` | Wins, learning items (books/articles/courses/podcasts with stages), growth intentions, monthly goals, habits |
| `/breathe` | Guided breathing exercises (box, 4-7-8, physiological sigh, etc.) with animated orb |
| `/routines` | Edit morning & evening routine templates; set per-step affirmations and icons |
| `/profile` | Display name, avatar (icon + gradient), theme (light/dark/system), night mode toggle, hard day mode |
| `/onboarding` | First-run flow — initializes default routines and sets onboarded flag |
| `/self/trends` | 28-day mood history grid, energy/sleep patterns, wheel of life trends |
| `/login` | Supabase email/password auth |

Nav tabs: **Today** · **Grow** · **Reflect** · **Me (profile)**

## API Routes
| Route | What it does |
|---|---|
| `/api/generate-schedule` | Claude — turns tasks/energy/focus into a timed day |
| `/api/review-plan` | Claude — warns if plan is overloaded before generating |
| `/api/rescope` | Claude — midday plan adjustment |
| `/api/grow-reflection` | Claude — reflection on wins/learning/intentions |
| `/api/energy-insights` | Claude — weekly energy pattern analysis |
| `/api/generate-workout` | Claude — workout suggestion |
| `/api/push/subscribe` | Web push subscription |
| `/api/push/cron` | Scheduled push notifications |
| `/auth/callback` | Supabase OAuth redirect handler |

## Key Supabase Tables
- **`schedules`** — per user per day: `sections` (JSON), `intention`, `energy`, `affirmation`, `midday_checkin`, `energy_evening`, `hard_day`
- **`user_settings`** — `morning_routine`, `evening_routine`, `affirmations`, `pinned_affirmation`, `monthly_words`, `onboarded`
- **`evening_reflections`** — `highlight`, `release`, `tomorrow`
- **`weekly_reviews`** — `went_well`, `tough`, `forward_intention`, `week_start`
- **`wheel_entries`** — `scores` (Record<WheelArea, 1–10>), `notes`
- **`journal_entries`** — freeform text, autosaved

## Components
- `AppShell` — root wrapper; applies theme, iOS keyboard fix, provides DailyContextProvider
- `layout/BottomNav` — 4-tab mobile nav with completion ring on Today tab
- `layout/TopNav` — header with back button and profile link
- `ui/CollapsibleSection` — shared collapsible with washi-tape accent
- `ui/BottomModal` — mobile bottom sheet with title/save/cancel
- `ui/IconPicker` — 14-icon grid selector
- `ui/IconBubble` — circular icon badge
- `ui/WheelChart` — 8-point radar chart for wheel of life
- `ui/BreathingCard` — animated breathing exercise orb + controls
- `ui/AffirmationBanner` — daily affirmation display
- `ui/Sparkle` + `useSparkle` — particle burst on task completion
- `ui/Toast` + `useToast` — toast notifications
- `ui/Skeleton` — loading placeholders
- `ui/PageBg` — background CSS class wrapper
- `ServiceWorker` — PWA service worker registration

## Lib / Utilities
- `lib/schedule.ts` — `Card` type, time utils (`timeToMinutes`, `minutesToTime`, `formatTimeDisplay`, `toPickerTime`, `fromPickerTime`), `buildFreshDay`, `readRoutines`, `saveRoutines`, `isOnboarded`, `markOnboarded`, `localDateStr`
- `lib/theme.ts` — `getTheme/setTheme/applyTheme/toggleTheme`, `getColorTheme/setColorTheme`, `getNightModeOff/setNightModeOff`; persisted to localStorage
- `lib/dailyContext.tsx` — `DailyContextProvider` + `useDailyContext` hook; exposes `intention`, `energy`, `affirmation`, `completionPct`, `tenure`, `daysSinceJoined`
- `lib/tenure.ts` — `TenureTier` (new 0–13d / building 14–59d / established 60d+), `computeTenure`, `getTenureContext` (feeds tenure-aware tone into Claude prompts)
- `lib/coaching.ts` — `COACHING_CONTEXT` system prompt string (behavioral activation, identity-based habits, SDT framing)
- `lib/affirmations.ts` — `SEED_AFFIRMATIONS`, `useAffirmations` hook (syncs with Supabase)
- `lib/self.ts` — types and constants for mood, sleep, wheel of life (`MOOD_STYLE`, `WHEEL_AREAS`, `SLEEP_LABELS`, etc.)
- `lib/haptic.ts` — `navigator.vibrate` wrappers (`HAPTIC`)
- `lib/push.ts` — web push subscription helpers
- `lib/icons.ts` — `ICONS` array (SVG path data, 14 icons)
- `lib/supabase.ts` — `tryCreateClient()` (browser)
- `lib/supabase-server.ts` — server-side Supabase client for API routes

## Conventions
- Functional components + hooks only
- Inline `React.CSSProperties` style objects throughout (no CSS modules or Tailwind in page files)
- Collapsible sections use the shared `<CollapsibleSection>` component
- Claude API calls follow the pattern in `/src/lib/prompts.js`
- Supabase client: `tryCreateClient()` from `/src/lib/supabase`
- Card `time` field: 24-hour `HH:MM`, `'rise'` (relative to wake), or `'after'` (relative to previous card)
- Night mode (`isNight`): active before 6 am or after the user's evening cutoff (default 9 pm); overridable via `getNightModeOff()` / profile toggle
- Hard day mode: stored in both localStorage (`haven-hard-day-YYYY-MM-DD`) and `schedules.hard_day`; resets daily
- Tenure context injected into every Claude API call for personalized tone
- Mobile-first; safe-area insets used throughout; iOS keyboard accessory bar suppressed in AppShell

## Build hygiene
- After any JSX change, check for unescaped entities (`'`, `"`, `>`, `}`). Use `&apos;`, `&quot;`, etc. — Next.js enforces `react/no-unescaped-entities` and will fail the build.
