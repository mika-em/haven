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
  sort_order integer default 0,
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
  sections  jsonb not null default '[]',
  energy    text,
  intention text,
  wake_time text,
  tasks     jsonb default '[]',
  priorities jsonb default '[]',
  created_at timestamptz default now(),
  unique(user_id, date)
);

alter table schedules enable row level security;
create policy "Users see own schedules" on schedules for all using (auth.uid() = user_id);

-- Schedules migrations (safe to re-run)
alter table schedules add column if not exists affirmation      text;
alter table schedules add column if not exists hard_day         boolean default false;
alter table schedules add column if not exists morning_sleep    text;
alter table schedules add column if not exists mood_morning     jsonb;
alter table schedules add column if not exists energy_evening   text;
alter table schedules add column if not exists mf_tasks         jsonb;
alter table schedules add column if not exists mf_fixed         jsonb;
alter table schedules add column if not exists mf_lunch_time    text;
alter table schedules add column if not exists mf_lunch_duration integer;
alter table schedules add column if not exists mf_skip_lunch    boolean default false;
alter table schedules add column if not exists brew_tasks        jsonb;
alter table schedules add column if not exists brew_fixed        jsonb;
alter table schedules add column if not exists brew_lunch_time   text;
alter table schedules add column if not exists brew_lunch_duration integer;
alter table schedules add column if not exists brew_skip_lunch   boolean default false;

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

-- GROW ITEMS (what I'm working on + intentions this month)
create table if not exists grow_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  type text not null check (type in ('learn', 'intent')),
  icon_idx integer not null default 0,
  label text not null,
  note text not null default '',
  -- learning-specific fields
  stage text not null default 'exploring' check (stage in ('exploring','learning','practicing','done')),
  category text not null default 'other' check (category in ('work','personal','health','creative','other')),
  -- intention-specific field
  due_date date,
  created_at timestamptz default now()
);

-- Migration: add columns to existing grow_items table (run if table already exists)
-- alter table grow_items add column if not exists stage text not null default 'exploring';
-- alter table grow_items add column if not exists category text not null default 'other';
-- alter table grow_items add column if not exists due_date date;

alter table grow_items enable row level security;
create policy "Users see own grow items" on grow_items for all using (auth.uid() = user_id);

-- WINS (small wins log)
create table if not exists wins (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  text text not null,
  created_at timestamptz default now()
);

alter table wins enable row level security;
create policy "Users see own wins" on wins for all using (auth.uid() = user_id);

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

-- USER WORKOUTS (full weekly plan — one row per user)
create table if not exists user_workouts (
  user_id uuid references auth.users(id) on delete cascade not null primary key,
  workouts jsonb not null default '{}',
  workout_done jsonb not null default '{}',
  updated_at timestamptz default now()
);

alter table user_workouts enable row level security;
create policy "Users see own workouts" on user_workouts for all using (auth.uid() = user_id);

-- CHECK-INS (daily mood check-in)
create table if not exists check_ins (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null default current_date,
  mood text not null,
  energy integer not null default 3,
  sleep text not null default 'good',
  note text not null default '',
  gratitudes jsonb not null default '[]',
  created_at timestamptz default now(),
  unique(user_id, date)
);

alter table check_ins enable row level security;
create policy "Users see own check-ins" on check_ins for all using (auth.uid() = user_id);

-- WHEEL ENTRIES (wheel of life scores per entry)
create table if not exists wheel_entries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null default current_date,
  scores jsonb not null default '{}',
  notes jsonb default '{}',
  created_at timestamptz default now(),
  unique(user_id, date)
);

alter table wheel_entries enable row level security;
create policy "Users see own wheel entries" on wheel_entries for all using (auth.uid() = user_id);

-- THOUGHTS (thought parking)
create table if not exists thoughts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  text text not null,
  date date not null default current_date,
  resolved boolean not null default false,
  created_at timestamptz default now()
);

alter table thoughts enable row level security;
create policy "Users see own thoughts" on thoughts for all using (auth.uid() = user_id);

-- DAILY NOTES (brain dump — one per day)
create table if not exists daily_notes (
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null,
  content text not null default '',
  updated_at timestamptz default now(),
  primary key(user_id, date)
);

alter table daily_notes enable row level security;
create policy "Users see own daily notes" on daily_notes for all using (auth.uid() = user_id);

-- READING ITEMS (books, articles, courses, podcasts)
create table if not exists reading_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  title text not null,
  read_type text not null default 'book',
  status text not null default 'want',
  note text not null default '',
  created_at timestamptz default now()
);

alter table reading_items enable row level security;
create policy "Users see own reading items" on reading_items for all using (auth.uid() = user_id);

-- USER SETTINGS
create table if not exists user_settings (
  user_id          uuid references auth.users(id) on delete cascade not null primary key,
  -- routines & schedule
  morning_routine  jsonb    default '[]',
  evening_routine  jsonb    default '[]',
  evening_cutoff   integer  default 1290,   -- minutes from midnight (21:30)
  onboarded        boolean  default false,
  -- cycle & body (move tab)
  last_period_date text,
  cycle_length     integer  default 28,
  body_stats       jsonb,
  updated_at       timestamptz default now()
);

alter table user_settings enable row level security;
create policy "Users see own settings" on user_settings for all using (auth.uid() = user_id);

-- Migrations for existing tables
-- Fix wheel_entries: add unique constraint + correct notes type (jsonb not text)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'wheel_entries_user_id_date_key') then
    alter table wheel_entries add constraint wheel_entries_user_id_date_key unique (user_id, date);
  end if;
end $$;
do $$ declare col_type text; begin
  select data_type into col_type from information_schema.columns
    where table_name = 'wheel_entries' and column_name = 'notes';
  if col_type is null then
    alter table wheel_entries add column notes jsonb default '{}';
  elsif col_type = 'text' then
    alter table wheel_entries drop column notes;
    alter table wheel_entries add column notes jsonb default '{}';
  end if;
end $$;
alter table habits        add column if not exists sort_order integer default 0;
alter table grow_items    add column if not exists milestones jsonb   not null default '[]';
alter table schedules     add column if not exists wake_time  text;
alter table schedules     add column if not exists tasks      jsonb   default '[]';
alter table schedules     add column if not exists priorities jsonb   default '[]';
-- Migrate user_settings if it exists with the old schema (missing routine columns)
alter table user_settings add column if not exists morning_routine jsonb   default '[]';
alter table user_settings add column if not exists evening_routine jsonb   default '[]';
alter table user_settings add column if not exists evening_cutoff  integer default 1290;
alter table user_settings add column if not exists onboarded       boolean default false;

-- EVENING REFLECTIONS
create table if not exists evening_reflections (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  date date not null default current_date,
  went_well text not null default '',
  improve text not null default '',
  gratitudes jsonb not null default '[]',
  created_at timestamptz default now(),
  unique(user_id, date)
);
alter table evening_reflections enable row level security;
create policy "Users manage own evening reflections" on evening_reflections for all using (auth.uid() = user_id);

-- PUSH SUBSCRIPTIONS (web push notifications — one row per user)
create table if not exists push_subscriptions (
  user_id    uuid references auth.users(id) on delete cascade not null primary key,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  remind_at  time not null default '08:00',
  updated_at timestamptz default now()
);

alter table push_subscriptions enable row level security;
create policy "Users manage own push subscriptions" on push_subscriptions for all using (auth.uid() = user_id);

-- MIGRATIONS — affirmations stored in user_settings for cross-device sync
alter table user_settings add column if not exists affirmations       jsonb not null default '[]';
alter table user_settings add column if not exists pinned_affirmation text;

-- MIGRATIONS — check-in body scan + highlight fields
alter table check_ins add column if not exists body_feel      text;
alter table check_ins add column if not exists body_locations jsonb not null default '[]';
alter table check_ins add column if not exists body_feel_after text;
alter table check_ins add column if not exists highlight       text not null default '';
alter table check_ins add column if not exists smile          text not null default '';
alter table check_ins add column if not exists need           text;

-- MIGRATIONS — evening reflection tomorrow intention + unique constraint
alter table evening_reflections add column if not exists intention_tomorrow text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'evening_reflections_user_id_date_key') then
    alter table evening_reflections add constraint evening_reflections_user_id_date_key unique (user_id, date);
  end if;
end $$;

-- MIGRATIONS — weekly habits
alter table habits add column if not exists frequency    text    not null default 'daily';
alter table habits add column if not exists target_count integer not null default 1;

-- JOURNAL ENTRIES
create table if not exists journal_entries (
  id         uuid default gen_random_uuid() primary key,
  user_id    uuid references auth.users(id) on delete cascade not null,
  date       date not null,
  content    text not null default '',
  updated_at timestamptz default now(),
  unique(user_id, date)
);
alter table journal_entries enable row level security;
create policy "Users manage own journal entries" on journal_entries for all using (auth.uid() = user_id);

-- MIGRATIONS — lock in challenge data
alter table user_settings add column if not exists lock_in jsonb default '{}';

-- MIGRATIONS — challenge tracker + color theme
alter table user_settings add column if not exists challenges jsonb default '[]';
alter table user_settings add column if not exists color_theme text default 'haven';

-- MIGRATIONS — weekly intentions
alter table user_settings add column if not exists weekly_intentions jsonb default '{}';

-- MIGRATIONS — schedule water tracking + affirmation
alter table schedules add column if not exists water_glasses integer default 0;
alter table schedules add column if not exists morning_sleep text;
alter table schedules add column if not exists affirmation text;

-- MIGRATIONS — user_settings weekly prompts + affirmation reflections
alter table user_settings add column if not exists weekly_prompts jsonb default '{}';
alter table user_settings add column if not exists affirmation_reflections jsonb default '{}';

-- WEEKLY REVIEWS
create table if not exists weekly_reviews (
  id         uuid default gen_random_uuid() primary key,
  user_id    uuid references auth.users(id) on delete cascade not null,
  week_start date not null,
  went_well  text not null default '',
  challenging text not null default '',
  next_week  text not null default '',
  rating     text,
  created_at timestamptz default now(),
  unique(user_id, week_start)
);
alter table weekly_reviews enable row level security;
create policy "Users manage own weekly reviews" on weekly_reviews for all using (auth.uid() = user_id);

-- MIGRATIONS — habit improvements (why, mvp, days_of_week, time_of_day)
alter table habits add column if not exists why          text;
alter table habits add column if not exists mvp          text;
alter table habits add column if not exists days_of_week integer[];
alter table habits add column if not exists time_of_day  text default 'anytime';
-- note: target column may be named target_count in older schemas; add both for safety
alter table habits add column if not exists target       integer not null default 1;
-- icon_idx replaces the old text `icon` column; stores index into the ICONS array
alter table habits add column if not exists icon_idx     integer not null default 0;
-- habit_completions needs count column for multi-completion support
alter table habit_completions add column if not exists count integer not null default 1;

-- MIGRATIONS — carryover: labels permanently released from surfacing again
alter table user_settings add column if not exists released_carryover jsonb default '[]';

-- MIGRATIONS — morning flow structured data (mf_tasks, mf_fixed, mf_lunch_*)
-- mf_tasks: add as jsonb, or migrate existing text rows to [{task, timePreference}] objects
do $$ declare col_type text; begin
  select data_type into col_type from information_schema.columns
    where table_name = 'schedules' and column_name = 'mf_tasks';
  if col_type is null then
    alter table schedules add column mf_tasks jsonb;
  elsif col_type = 'text' then
    alter table schedules add column mf_tasks_new jsonb;
    update schedules
      set mf_tasks_new = (
        select jsonb_agg(jsonb_build_object('task', trim(line), 'timePreference', 'anytime'))
        from unnest(string_to_array(mf_tasks, E'\n')) as line
        where trim(line) <> ''
      )
      where mf_tasks is not null and trim(mf_tasks) <> '';
    alter table schedules drop column mf_tasks;
    alter table schedules rename column mf_tasks_new to mf_tasks;
  end if;
end $$;

-- mf_fixed: add as jsonb, or migrate existing text rows to [{name, time: ''}] objects
do $$ declare col_type text; begin
  select data_type into col_type from information_schema.columns
    where table_name = 'schedules' and column_name = 'mf_fixed';
  if col_type is null then
    alter table schedules add column mf_fixed jsonb;
  elsif col_type = 'text' then
    alter table schedules add column mf_fixed_new jsonb;
    update schedules
      set mf_fixed_new = jsonb_build_array(jsonb_build_object('name', mf_fixed, 'time', ''))
      where mf_fixed is not null and trim(mf_fixed) <> '';
    alter table schedules drop column mf_fixed;
    alter table schedules rename column mf_fixed_new to mf_fixed;
  end if;
end $$;

alter table schedules add column if not exists mf_lunch_time     text;
alter table schedules add column if not exists mf_lunch_duration integer;
alter table schedules add column if not exists mf_skip_lunch     boolean not null default false;

-- MIGRATIONS — brew flow structured data (brew_tasks, brew_fixed, brew_lunch_*)
-- brew_tasks: add as jsonb, or migrate existing text/string rows to [{task, timePreference}] objects
do $$ declare col_type text; begin
  select data_type into col_type from information_schema.columns
    where table_name = 'schedules' and column_name = 'brew_tasks';
  if col_type is null then
    alter table schedules add column brew_tasks jsonb;
  elsif col_type = 'text' then
    alter table schedules add column brew_tasks_new jsonb;
    update schedules
      set brew_tasks_new = (
        select jsonb_agg(jsonb_build_object('task', trim(line), 'timePreference', 'anytime'))
        from unnest(string_to_array(brew_tasks::text, E'\n')) as line
        where trim(line) <> ''
      )
      where brew_tasks is not null;
    alter table schedules drop column brew_tasks;
    alter table schedules rename column brew_tasks_new to brew_tasks;
  end if;
end $$;

-- brew_fixed: add as jsonb, or migrate existing text rows to [{name, time: ''}] objects
do $$ declare col_type text; begin
  select data_type into col_type from information_schema.columns
    where table_name = 'schedules' and column_name = 'brew_fixed';
  if col_type is null then
    alter table schedules add column brew_fixed jsonb;
  elsif col_type = 'text' then
    alter table schedules add column brew_fixed_new jsonb;
    update schedules
      set brew_fixed_new = jsonb_build_array(jsonb_build_object('name', brew_fixed::text, 'time', ''))
      where brew_fixed is not null and trim(brew_fixed::text) <> '';
    alter table schedules drop column brew_fixed;
    alter table schedules rename column brew_fixed_new to brew_fixed;
  end if;
end $$;

alter table schedules add column if not exists brew_lunch_time     text;
alter table schedules add column if not exists brew_lunch_duration integer;
alter table schedules add column if not exists brew_skip_lunch     boolean not null default false;

-- MIGRATIONS — user_settings cross-device prefs + reflect/trends data
alter table user_settings add column if not exists theme            text    default 'system';
alter table user_settings add column if not exists night_mode_off   boolean default false;
alter table user_settings add column if not exists monthly_words    jsonb   default '{}';
alter table user_settings add column if not exists energy_insight   jsonb;

-- MIDDAY CHECK-INS — one row per submission, multiple per day allowed
create table if not exists midday_checkin (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid references auth.users(id) on delete cascade not null,
  date                 date not null,
  submitted_at         timestamptz default now(),
  energy_level         int check (energy_level between 1 and 5),
  mood                 text,
  priority_1_status    text check (priority_1_status in ('not_yet', 'in_progress', 'done')),
  priority_2_status    text check (priority_2_status in ('not_yet', 'in_progress', 'done')),
  priority_3_status    text check (priority_3_status in ('not_yet', 'in_progress', 'done')),
  intention_alignment  text check (intention_alignment in ('yes', 'sorta', 'drifted')),
  micro_win            text,
  body_check           text[],
  afternoon_intention  text,
  parked_thought       text
);

create index if not exists midday_checkin_user_date on midday_checkin (user_id, date);

alter table midday_checkin enable row level security;
create policy "users manage own midday checkins"
  on midday_checkin for all using (auth.uid() = user_id);

-- ── PHASE 1: Habit data model overhaul ────────────────────────────────────────
-- All ALTER TABLE calls are idempotent (ADD COLUMN IF NOT EXISTS).
-- Old columns (frequency, days_of_week, target, icon, icon_idx, count, status)
-- are preserved so the existing UI keeps working during the transition.

-- ── habits: new scheduling + lifecycle columns ────────────────────────────────
alter table habits add column if not exists color          text;
alter table habits add column if not exists schedule_type  text not null default 'daily';
alter table habits add column if not exists schedule_days  integer[];
alter table habits add column if not exists weekly_target  integer;
alter table habits add column if not exists interval_days  integer;
alter table habits add column if not exists measure_type   text not null default 'binary';
alter table habits add column if not exists target_value   numeric;
alter table habits add column if not exists target_unit    text;
alter table habits add column if not exists reminder_time  time;
alter table habits add column if not exists routine_anchor text;
alter table habits add column if not exists energy_tag     text;
alter table habits add column if not exists status         text not null default 'active';
-- grace_used_month was used in code but never added to schema — fix the gap
alter table habits add column if not exists grace_used_month text;

-- ── habits: backfill schedule_type from legacy frequency + days_of_week ───────
-- Runs in a single pass; safe to re-run (where clause limits to still-default rows).
update habits
set schedule_type = case
  when frequency = 'weekly'                                              then 'weekly_target'
  when days_of_week is not null and array_length(days_of_week, 1) > 0  then 'weekdays'
  else 'daily'
end
where schedule_type = 'daily';

-- Backfill schedule_days from legacy days_of_week
update habits
set schedule_days = days_of_week
where days_of_week is not null
  and array_length(days_of_week, 1) > 0
  and schedule_days is null;

-- Backfill weekly_target: for legacy weekly habits, target held the per-week count
update habits
set weekly_target = target
where frequency = 'weekly'
  and weekly_target is null;

-- Backfill measure_type + target_value: target > 1 means the habit needed
-- multiple completions per day, which maps to the new 'count' measure type.
update habits
set measure_type = 'count',
    target_value = target
where target > 1
  and measure_type = 'binary';

-- ── habit_completions: new value / skipped / note columns ─────────────────────
alter table habit_completions add column if not exists value   numeric not null default 1;
alter table habit_completions add column if not exists skipped boolean not null default false;
alter table habit_completions add column if not exists note    text;

-- Backfill value from existing count column (count was 1-based like value)
update habit_completions
set value = count
where value = 1 and count <> 1;

-- Backfill skipped from existing status text column
-- coalesce handles NULL status rows (never explicitly set)
update habit_completions
set skipped = coalesce(status in ('skipped', 'grace'), false)
where skipped = false
  and status is not null;

-- ── Indexes ───────────────────────────────────────────────────────────────────
create index if not exists habit_completions_habit_date_idx
  on habit_completions (habit_id, date desc);

create index if not exists habits_user_status_idx
  on habits (user_id, status)
  where status = 'active';

-- ── Pause lifecycle ───────────────────────────────────────────────────────────
alter table habits add column if not exists paused_at text;
