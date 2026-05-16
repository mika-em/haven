# Haven 🌸

Your personal space — schedule, habits, career, and self.

## Stack

- **Next.js 14** — app router
- **Tailwind CSS** — styling
- **Supabase** — database and auth
- **Anthropic Claude** — AI schedule generation

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/haven.git
cd haven
npm install
```

### 2. Environment variables

Copy the example file:

```bash
cp .env.local.example .env.local
```

Fill in your values:

```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
ANTHROPIC_API_KEY=your_anthropic_api_key
```

### 3. Set up Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Go to SQL Editor
3. Copy and paste the contents of `supabase-schema.sql`
4. Click Run
5. Copy your project URL and anon key into `.env.local`

### 4. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Deploy to Vercel

1. Push your code to GitHub
2. Go to [vercel.com](https://vercel.com) and import your repo
3. Add your environment variables in Vercel project settings
4. Deploy

---

## Folder Structure

```
src/
  app/
    today/        — daily schedule page
    habits/       — habit tracker page
    career/       — job applications + study mode
    self/         — mood, reflection, brain dump
  components/
    layout/       — TopNav, BottomNav
    ui/           — Card, SectionHeader, Affirmation
  lib/
    supabase.ts   — Supabase client
  styles/
    globals.css   — global styles
  types/
    index.ts      — TypeScript types
```

---

## Coming next

- [ ] Supabase auth (login with email)
- [ ] Persistent habit streaks
- [ ] Claude-powered schedule generation
- [ ] Guided box breathing timer
- [ ] Weekly reflection view
- [ ] Jessie appointment tracker (optional)
- [ ] Dark mode
