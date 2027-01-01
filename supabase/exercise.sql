-- Exercise logging: keeps the workouts you log in FoodTrack backed up and synced between devices.
-- Run once in Supabase → SQL Editor. Safe to run again. (Also included in schema.sql.)
alter table public.day_logs add column if not exists exercises jsonb not null default '[]'::jsonb
  check (jsonb_typeof(exercises) = 'array' and pg_column_size(exercises) <= 32768);
