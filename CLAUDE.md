# Haven App

## Identity
A gentle daily rhythm companion. Calm, compassionate, one day at a time.
Not a productivity maximizer.

## Stack
- React (Vite), Supabase, Claude API (claude-sonnet-4-20250514)
- Component prompts and system prompts live in /src/lib/prompts.js

## Nav tabs
- Today (/today) — main daily hub
- Grow (/grow) — habits, intentions, learning, wins
- Me (/profile) — settings, routines, appearance

## Conventions
- Functional components + hooks only
- Collapsible sections use a shared <CollapsibleSection> component
- Claude API calls follow the pattern in /src/lib/prompts.js
- Supabase client in /src/lib/supabase.js
- Animations: CSS only or framer-motion, no other animation libs

## Build hygiene
- After any JSX change, check for unescaped entities (`'`, `"`, `>`, `}`). Use `&apos;`, `&quot;`, etc. — Next.js enforces `react/no-unescaped-entities` and will fail the build.