-- Weekly XP race between friends. Run once in Supabase → SQL Editor (after community.sql). Safe to run again.
-- The app publishes each person's XP for the current week (Monday to Sunday) next to their streak;
-- friends can read it through the streaks policies that already exist.

alter table public.streaks add column if not exists week_xp integer not null default 0;
alter table public.streaks add column if not exists week_start date;

alter table public.streaks drop constraint if exists streaks_week_xp_check;
alter table public.streaks add constraint streaks_week_xp_check check (week_xp between 0 and 100000);

-- A week can't be published ahead of time.
alter table public.streaks drop constraint if exists streaks_week_start_check;
alter table public.streaks add constraint streaks_week_start_check check (week_start is null or week_start <= current_date + 1);
