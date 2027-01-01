-- Meal moments: a photo of what I'm eating that my friends can see for 48 hours, with quick
-- emoji reactions. Run once in Supabase → SQL Editor (after community.sql). Safe to run again.

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  author uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  image_path text not null,
  caption text not null default '',
  food jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours'
);

-- The app leaves out who is posting, viewing or reacting: it's always the signed-in person.
alter table public.moments alter column author set default auth.uid();
alter table public.moments drop constraint if exists moments_image_path_check;
alter table public.moments add constraint moments_image_path_check
  check (image_path like author::text || '/%' and char_length(image_path) <= 200);
alter table public.moments drop constraint if exists moments_caption_check;
alter table public.moments add constraint moments_caption_check check (char_length(caption) <= 120);
alter table public.moments drop constraint if exists moments_food_check;
alter table public.moments add constraint moments_food_check
  check (food is null or (jsonb_typeof(food) = 'object' and pg_column_size(food) <= 4096));
alter table public.moments drop constraint if exists moments_expiry_check;
alter table public.moments add constraint moments_expiry_check
  check (expires_at > created_at and expires_at <= created_at + interval '48 hours 1 minute');

create index if not exists moments_author_created on public.moments (author, created_at desc);
create index if not exists moments_expires on public.moments (expires_at);

alter table public.moments enable row level security;

-- Visible to me, and to my friends until it expires (never to someone either of us blocked).
create or replace function public.can_see_moment(moment_author uuid, moment_expires timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select moment_author = auth.uid()
      or (moment_expires > now() and public.is_friend(moment_author) and not public.is_blocked_with(moment_author));
$$;

drop policy if exists "moments: author and friends" on public.moments;
create policy "moments: author and friends" on public.moments
  for select to authenticated using (public.can_see_moment(author, expires_at));
drop policy if exists "moments: post my own" on public.moments;
create policy "moments: post my own" on public.moments
  for insert to authenticated with check (author = auth.uid());
drop policy if exists "moments: delete my own" on public.moments;
create policy "moments: delete my own" on public.moments
  for delete to authenticated using (author = auth.uid());

-- Who has seen a moment. The viewer adds their own row; only they and the author can read it.
create table if not exists public.moment_views (
  moment_id uuid not null references public.moments (id) on delete cascade,
  viewer uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (moment_id, viewer)
);
alter table public.moment_views alter column viewer set default auth.uid();
alter table public.moment_views enable row level security;

drop policy if exists "moment views: add my own" on public.moment_views;
create policy "moment views: add my own" on public.moment_views
  for insert to authenticated
  with check (viewer = auth.uid()
              and exists (select 1 from public.moments m where m.id = moment_id and m.author <> auth.uid()
                          and public.can_see_moment(m.author, m.expires_at)));
drop policy if exists "moment views: viewer or author" on public.moment_views;
create policy "moment views: viewer or author" on public.moment_views
  for select to authenticated
  using (viewer = auth.uid() or exists (select 1 from public.moments m where m.id = moment_id and m.author = auth.uid()));

-- Emoji reactions: one of each emoji per person.
create table if not exists public.moment_reactions (
  moment_id uuid not null references public.moments (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('😋', '❤️', '🔥', '👏', '💪', '😮')),
  created_at timestamptz not null default now(),
  primary key (moment_id, user_id, emoji)
);
alter table public.moment_reactions alter column user_id set default auth.uid();
alter table public.moment_reactions enable row level security;

drop policy if exists "moment reactions: add my own" on public.moment_reactions;
create policy "moment reactions: add my own" on public.moment_reactions
  for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from public.moments m where m.id = moment_id and m.author <> auth.uid()
                          and public.can_see_moment(m.author, m.expires_at)));
drop policy if exists "moment reactions: reactor or author" on public.moment_reactions;
create policy "moment reactions: reactor or author" on public.moment_reactions
  for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.moments m where m.id = moment_id and m.author = auth.uid()));

-- Moments I can see right now (mine and my friends'), oldest first, with whether I've seen each.
drop function if exists public.moment_feed();
create function public.moment_feed()
returns table (id uuid, author uuid, username text, display_name text, avatar_path text, image_path text,
               caption text, food jsonb, created_at timestamptz, expires_at timestamptz, seen boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.author, p.username, p.display_name, p.avatar_path, m.image_path, m.caption, m.food, m.created_at, m.expires_at,
         (m.author = auth.uid() or exists (select 1 from public.moment_views v where v.moment_id = m.id and v.viewer = auth.uid())) as seen
  from public.moments m
  join public.profiles p on p.id = m.author
  where m.expires_at > now()
    and (m.author = auth.uid() or (public.is_friend(m.author) and not public.is_blocked_with(m.author)))
  order by m.created_at;
$$;
grant execute on function public.moment_feed() to authenticated;

-- For my own moment: who saw it and how they reacted, newest first.
drop function if exists public.moment_activity(uuid);
create function public.moment_activity(moment uuid)
returns table (user_id uuid, username text, display_name text, avatar_path text, seen_at timestamptz, emojis text[])
language sql stable security definer set search_path = '' as $$
  with mine as (select m.id from public.moments m where m.id = moment and m.author = auth.uid()),
  people as (
    select v.viewer as uid, v.created_at as at from public.moment_views v join mine on mine.id = v.moment_id
    union all
    select r.user_id, r.created_at from public.moment_reactions r join mine on mine.id = r.moment_id
  )
  select p.id, p.username, p.display_name, p.avatar_path, min(pe.at),
         coalesce((select array_agg(r.emoji order by r.created_at) from public.moment_reactions r
                   where r.moment_id = moment and r.user_id = p.id), '{}')
  from people pe
  join public.profiles p on p.id = pe.uid
  where not public.is_blocked_with(p.id)
  group by p.id, p.username, p.display_name, p.avatar_path
  order by min(pe.at) desc;
$$;
grant execute on function public.moment_activity(uuid) to authenticated;

-- Photos: a private bucket, files under "<author id>/...", readable while the moment is.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('moments', 'moments', false, 3145728, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

drop policy if exists "moments: upload to own folder" on storage.objects;
create policy "moments: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "moments: author and friends can view" on storage.objects;
create policy "moments: author and friends can view" on storage.objects
  for select to authenticated
  using (bucket_id = 'moments'
         and ((storage.foldername(name))[1] = auth.uid()::text
              or exists (select 1 from public.moments m
                         where m.image_path = name and public.can_see_moment(m.author, m.expires_at))));

drop policy if exists "moments: delete own" on storage.objects;
create policy "moments: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);
