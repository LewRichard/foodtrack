-- Profile pages and bios. Run once in Supabase → SQL Editor (after community.sql). Safe to run again.

-- A short "about me" (up to 160 characters), edited in Community → Edit profile.
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles add constraint profiles_bio_check check (char_length(bio) <= 160);

-- Everything a profile page shows, in one call: the person, how we're connected, how many friends
-- they have, how many of their posts I can see and their streak (when it's theirs to show me).
-- Nothing comes back for people I've blocked or who blocked me.
drop function if exists public.profile_card(uuid);
create function public.profile_card(target uuid)
returns table (
  id uuid, username text, display_name text, avatar_path text, bio text, joined timestamptz,
  state text, friend_count integer, post_count integer, streak_days integer
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name, p.avatar_path, p.bio, p.created_at,
    case
      when p.id = auth.uid() then 'self'
      when exists (select 1 from public.friendships f where f.status = 'accepted'
                   and ((f.requester = p.id and f.addressee = auth.uid()) or (f.requester = auth.uid() and f.addressee = p.id))) then 'friend'
      when exists (select 1 from public.friendships f where f.status = 'pending' and f.requester = p.id and f.addressee = auth.uid()) then 'incoming'
      when exists (select 1 from public.friendships f where f.status = 'pending' and f.requester = auth.uid() and f.addressee = p.id) then 'outgoing'
      else 'none'
    end,
    (select count(*)::integer from public.friendships f where f.status = 'accepted' and p.id in (f.requester, f.addressee)),
    (select count(*)::integer from public.posts po where po.author = p.id and public.can_see_post(po.author, po.visibility)),
    (select s.current_days from public.streaks s
      where s.user_id = p.id and s.last_date >= current_date - 1
        and (s.public or p.id = auth.uid() or public.is_friend(p.id)))
  from public.profiles p
  where p.id = target and auth.uid() is not null and not public.is_blocked_with(p.id);
$$;

grant execute on function public.profile_card(uuid) to authenticated;
