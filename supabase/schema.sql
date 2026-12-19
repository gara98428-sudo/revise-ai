-- ReviseAI — Supabase schema
-- Paste the whole file into Supabase Dashboard > SQL Editor > Run.
-- Safe to re-run (idempotent-ish). No secrets in this file.
--
-- Design (pragmatic, matches the app's current data shape):
--   profiles    one row per user: display name, XP, streak, selected course
--   user_state  one row per user: whole app state as jsonb
--               (planner/exams, decks/imports, quiz scores, friends, progress)
--   leaderboard view exposing ONLY id + display_name + xp to signed-in users
-- Row-level security: users can read/write only their own rows.

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  display_name    text not null default 'Student',
  xp              integer not null default 0 check (xp >= 0),
  streak          integer not null default 0 check (streak >= 0),
  selected_course jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.user_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_xp_idx on public.profiles (xp desc);

-- ---------- updated_at ----------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists user_state_touch on public.user_state;
create trigger user_state_touch
  before update on public.user_state
  for each row execute function public.touch_updated_at();

-- ---------- profile + state rows on signup ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(new.email, '@', 1),
      'Student'
    )
  )
  on conflict (id) do nothing;

  insert into public.user_state (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- row-level security ----------
alter table public.profiles   enable row level security;
alter table public.user_state enable row level security;

drop policy if exists "profiles: read own"   on public.profiles;
drop policy if exists "profiles: insert own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
drop policy if exists "profiles: delete own" on public.profiles;

create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "profiles: insert own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "profiles: delete own"
  on public.profiles for delete
  to authenticated
  using (auth.uid() = id);

drop policy if exists "user_state: read own"   on public.user_state;
drop policy if exists "user_state: insert own" on public.user_state;
drop policy if exists "user_state: update own" on public.user_state;
drop policy if exists "user_state: delete own" on public.user_state;

create policy "user_state: read own"
  on public.user_state for select
  to authenticated
  using (auth.uid() = user_id);

create policy "user_state: insert own"
  on public.user_state for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "user_state: update own"
  on public.user_state for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "user_state: delete own"
  on public.user_state for delete
  to authenticated
  using (auth.uid() = user_id);

-- ---------- leaderboard (limited columns, signed-in users only) ----------
-- The view runs with its owner's rights, so it can read profiles past RLS,
-- but it only ever exposes id + display_name + xp. No email, no state.
create or replace view public.leaderboard as
  select id, display_name, xp
  from public.profiles
  order by xp desc;

revoke all on public.leaderboard from public;
revoke all on public.leaderboard from anon;
grant select on public.leaderboard to authenticated;

-- Belt and braces: no direct table access for anon at all.
revoke all on public.profiles   from anon;
revoke all on public.user_state from anon;
grant select, insert, update, delete on public.profiles   to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
