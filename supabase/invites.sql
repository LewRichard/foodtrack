-- Friend invite links, like foodtrack.fit/add/k3x9p2qa. Run once in Supabase → SQL Editor (after
-- community.sql). Safe to run again.
--
-- Each person has one invite code. Sharing the link is their consent: whoever opens it while signed
-- in becomes their friend straight away (no request to accept). "New link" replaces the code, so old
-- links stop working.

create table if not exists public.invites (
  owner uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at timestamptz not null default now()
);

alter table public.invites enable row level security;

-- Only the owner reads their code; everything else goes through the functions below.
drop policy if exists "people see their own invite" on public.invites;
create policy "people see their own invite" on public.invites
  for select to authenticated using (owner = auth.uid());

create or replace function public.new_invite_code()
returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('abcdefghijkmnpqrstuvwxyz23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8);
$$;

-- My invite code, made the first time it's asked for.
create or replace function public.my_invite_code()
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c text;
begin
  if me is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'create a profile first'; end if;
  select code into c from public.invites where owner = me;
  if c is not null then return c; end if;
  loop
    c := public.new_invite_code();
    begin
      insert into public.invites (owner, code) values (me, c);
      return c;
    exception when unique_violation then
      -- taken (very unlikely): try another
    end;
  end loop;
end;
$$;

-- A fresh code; links with the old one stop working.
create or replace function public.reset_invite_code()
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c text;
begin
  if me is null then raise exception 'not signed in'; end if;
  loop
    c := public.new_invite_code();
    begin
      insert into public.invites (owner, code) values (me, c)
      on conflict (owner) do update set code = excluded.code, created_at = now();
      return c;
    exception when unique_violation then
    end;
  end loop;
end;
$$;

-- Who an invite is from (name and photo only), so the link can say "An invited you". Works signed out.
create or replace function public.invite_owner(invite text)
returns table (id uuid, username text, display_name text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name, p.avatar_path
  from public.invites i join public.profiles p on p.id = i.owner
  where i.code = lower(invite);
$$;

-- Opens an invite: we become friends at once. Returns 'accepted', 'already' or 'self'.
create or replace function public.accept_invite(invite text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  owner_id uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'create a profile first'; end if;
  select owner into owner_id from public.invites where code = lower(invite);
  if owner_id is null then raise exception 'invite not found'; end if;
  if owner_id = me then return 'self'; end if;
  if public.is_blocked_with(owner_id) then raise exception 'blocked'; end if;

  if exists (select 1 from public.friendships f
             where f.status = 'accepted'
               and ((f.requester = me and f.addressee = owner_id) or (f.requester = owner_id and f.addressee = me))) then
    return 'already';
  end if;

  -- A pending request either way becomes a friendship; otherwise start one as friends.
  update public.friendships set status = 'accepted'
  where (requester = me and addressee = owner_id) or (requester = owner_id and addressee = me);
  if not found then
    insert into public.friendships (requester, addressee, status) values (owner_id, me, 'accepted');
  end if;
  return 'accepted';
end;
$$;

revoke all on function public.new_invite_code() from public, anon, authenticated;
grant execute on function public.my_invite_code() to authenticated;
grant execute on function public.reset_invite_code() to authenticated;
grant execute on function public.invite_owner(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;
