-- Haven — Supabase Schema
-- Run this in your Supabase SQL editor

-- Enable RLS
alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;

-- HABITS
create table if not exists habits (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  icon text not null default '✦',
  streak integer default 0,
  created_at timestamptz default now()
);

alter table habits enable row level security;
create policy "Users see own habits" on habits for all using (auth.uid() = user_id);

-- HABIT COMPLETIONS
create table if not exists habit_completions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  habit_id uuid references habits(id) on delete cascade not null,
  date date not null default current_date,
  created_at timestamptz default now(),
  unique(habit_id, date)
);

alter table habit_completions enable row level security;
create policy "Users see own completions" on habit_completions for all using (auth.uid() = user_id);

-- SCHEDULES
create table if not exists schedules (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null default current_date,
  sections jsonb not null default '[]',
  energy text,
  intention text,
  created_at timestamptz default now(),
  unique(user_id, date)
);

alter table schedules enable row level security;
create policy "Users see own schedules" on schedules for all using (auth.uid() = user_id);

-- MOOD ENTRIES
create table if not exists mood_entries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null default current_date,
  mood text,
  energy text,
  sleep_quality text,
  reflection text,
  brain_dump text,
  created_at timestamptz default now(),
  unique(user_id, date)
);

alter table mood_entries enable row level security;
create policy "Users see own mood entries" on mood_entries for all using (auth.uid() = user_id);

-- JOB APPLICATIONS
create table if not exists job_applications (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  company text not null,
  role text not null,
  status text not null default 'applied',
  date text,
  notes text,
  created_at timestamptz default now()
);

alter table job_applications enable row level security;
create policy "Users see own applications" on job_applications for all using (auth.uid() = user_id);
