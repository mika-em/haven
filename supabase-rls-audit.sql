-- Haven — RLS Audit & Migration
-- Run this in your Supabase SQL editor AFTER the base schema.
-- Safe to re-run (uses IF NOT EXISTS / IF EXISTS guards).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. TIGHTEN DEFAULT PRIVILEGES
--    The base schema used "grant all to anon" which is too broad.
--    Revoke from anon; only authenticated users should touch data.
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. MISSING COLUMN MIGRATIONS
--    The app writes columns that the base schema doesn't define yet.
-- ─────────────────────────────────────────────────────────────────────────────

-- schedules: tasks + priorities (used by today page quick-capture)
alter table schedules add column if not exists tasks      jsonb not null default '[]';
alter table schedules add column if not exists priorities jsonb not null default '[]';

-- user_settings: routines + evening cutoff
alter table user_settings add column if not exists morning_routine jsonb    not null default '[]';
alter table user_settings add column if not exists evening_routine jsonb    not null default '[]';
alter table user_settings add column if not exists evening_cutoff  integer;
alter table user_settings add column if not exists onboarded       boolean  not null default false;

-- grow_items: milestones (already in base schema footer but guard it)
alter table grow_items add column if not exists milestones jsonb not null default '[]';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. SPLIT "for all" POLICIES INTO EXPLICIT SELECT / INSERT / UPDATE / DELETE
--    This makes it impossible to accidentally grant more than intended
--    if policy logic ever diverges between read and write paths.
-- ─────────────────────────────────────────────────────────────────────────────

-- habits
drop policy if exists "Users see own habits" on habits;
create policy "habits_select" on habits for select using (auth.uid() = user_id);
create policy "habits_insert" on habits for insert with check (auth.uid() = user_id);
create policy "habits_update" on habits for update using (auth.uid() = user_id);
create policy "habits_delete" on habits for delete using (auth.uid() = user_id);

-- habit_completions
drop policy if exists "Users see own completions" on habit_completions;
create policy "completions_select" on habit_completions for select using (auth.uid() = user_id);
create policy "completions_insert" on habit_completions for insert with check (auth.uid() = user_id);
create policy "completions_delete" on habit_completions for delete using (auth.uid() = user_id);

-- schedules
drop policy if exists "Users see own schedules" on schedules;
create policy "schedules_select" on schedules for select using (auth.uid() = user_id);
create policy "schedules_insert" on schedules for insert with check (auth.uid() = user_id);
create policy "schedules_update" on schedules for update using (auth.uid() = user_id);
create policy "schedules_delete" on schedules for delete using (auth.uid() = user_id);

-- mood_entries
drop policy if exists "Users see own mood entries" on mood_entries;
create policy "mood_select" on mood_entries for select using (auth.uid() = user_id);
create policy "mood_insert" on mood_entries for insert with check (auth.uid() = user_id);
create policy "mood_update" on mood_entries for update using (auth.uid() = user_id);
create policy "mood_delete" on mood_entries for delete using (auth.uid() = user_id);

-- grow_items
drop policy if exists "Users see own grow items" on grow_items;
create policy "grow_select" on grow_items for select using (auth.uid() = user_id);
create policy "grow_insert" on grow_items for insert with check (auth.uid() = user_id);
create policy "grow_update" on grow_items for update using (auth.uid() = user_id);
create policy "grow_delete" on grow_items for delete using (auth.uid() = user_id);

-- wins
drop policy if exists "Users see own wins" on wins;
create policy "wins_select" on wins for select using (auth.uid() = user_id);
create policy "wins_insert" on wins for insert with check (auth.uid() = user_id);
create policy "wins_delete" on wins for delete using (auth.uid() = user_id);

-- job_applications
drop policy if exists "Users see own applications" on job_applications;
create policy "jobs_select" on job_applications for select using (auth.uid() = user_id);
create policy "jobs_insert" on job_applications for insert with check (auth.uid() = user_id);
create policy "jobs_update" on job_applications for update using (auth.uid() = user_id);
create policy "jobs_delete" on job_applications for delete using (auth.uid() = user_id);

-- user_workouts
drop policy if exists "Users see own workouts" on user_workouts;
create policy "workouts_select" on user_workouts for select using (auth.uid() = user_id);
create policy "workouts_insert" on user_workouts for insert with check (auth.uid() = user_id);
create policy "workouts_update" on user_workouts for update using (auth.uid() = user_id);
create policy "workouts_delete" on user_workouts for delete using (auth.uid() = user_id);

-- check_ins
drop policy if exists "Users see own check-ins" on check_ins;
create policy "checkins_select" on check_ins for select using (auth.uid() = user_id);
create policy "checkins_insert" on check_ins for insert with check (auth.uid() = user_id);
create policy "checkins_update" on check_ins for update using (auth.uid() = user_id);
create policy "checkins_delete" on check_ins for delete using (auth.uid() = user_id);

-- wheel_entries
drop policy if exists "Users see own wheel entries" on wheel_entries;
create policy "wheel_select" on wheel_entries for select using (auth.uid() = user_id);
create policy "wheel_insert" on wheel_entries for insert with check (auth.uid() = user_id);
create policy "wheel_update" on wheel_entries for update using (auth.uid() = user_id);
create policy "wheel_delete" on wheel_entries for delete using (auth.uid() = user_id);

-- thoughts
drop policy if exists "Users see own thoughts" on thoughts;
create policy "thoughts_select" on thoughts for select using (auth.uid() = user_id);
create policy "thoughts_insert" on thoughts for insert with check (auth.uid() = user_id);
create policy "thoughts_update" on thoughts for update using (auth.uid() = user_id);
create policy "thoughts_delete" on thoughts for delete using (auth.uid() = user_id);

-- daily_notes
drop policy if exists "Users see own daily notes" on daily_notes;
create policy "notes_select" on daily_notes for select using (auth.uid() = user_id);
create policy "notes_insert" on daily_notes for insert with check (auth.uid() = user_id);
create policy "notes_update" on daily_notes for update using (auth.uid() = user_id);
create policy "notes_delete" on daily_notes for delete using (auth.uid() = user_id);

-- reading_items
drop policy if exists "Users see own reading items" on reading_items;
create policy "reading_select" on reading_items for select using (auth.uid() = user_id);
create policy "reading_insert" on reading_items for insert with check (auth.uid() = user_id);
create policy "reading_update" on reading_items for update using (auth.uid() = user_id);
create policy "reading_delete" on reading_items for delete using (auth.uid() = user_id);

-- user_settings
drop policy if exists "Users see own settings" on user_settings;
create policy "settings_select" on user_settings for select using (auth.uid() = user_id);
create policy "settings_insert" on user_settings for insert with check (auth.uid() = user_id);
create policy "settings_update" on user_settings for update using (auth.uid() = user_id);
create policy "settings_delete" on user_settings for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. VERIFY — run this select to confirm every table has RLS enabled
-- ─────────────────────────────────────────────────────────────────────────────
-- select tablename, rowsecurity
-- from pg_tables
-- where schemaname = 'public'
-- order by tablename;
