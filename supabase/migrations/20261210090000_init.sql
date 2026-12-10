-- NutriOS initial schema
-- Apply in Supabase SQL editor or via `supabase db push`.
-- Soft deletes + updated_at guards make the browser queue safe to replay.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  goals jsonb not null default '{}'::jsonb,
  theme jsonb not null default '{}'::jsonb,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.meals (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null default current_date,
  slot text,
  min integer,
  text text not null,
  p numeric not null default 0,
  c numeric not null default 0,
  f numeric not null default 0,
  items text[] not null default '{}',
  icon text,
  photo_path text,
  ing text,
  note text,
  unk text[] not null default '{}',
  reason text,
  deleted_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists meals_user_date_idx on public.meals (user_id, date);

create table if not exists public.weights (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  kg numeric not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

create table if not exists public.pantry (
  user_id uuid not null references auth.users(id) on delete cascade,
  item text not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, item)
);

create table if not exists public.shop (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  qty text not null default '',
  done boolean not null default false,
  deleted_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.plan (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null,
  text text not null,
  time text not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot)
);

create table if not exists public.custom_foods (
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  p numeric not null default 0,
  c numeric not null default 0,
  f numeric not null default 0,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, name)
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  ingredients text[] not null default '{}',
  steps text not null default '',
  p numeric not null default 0,
  c numeric not null default 0,
  f numeric not null default 0,
  source text not null default 'saved' check (source in ('saved', 'meal')),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.removed_recipes (
  user_id uuid not null references auth.users(id) on delete cascade,
  name_lower text not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, name_lower)
);

-- Server-owned counters. Users must never write these directly.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  helper_count integer not null default 0,
  vision_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Reject older writes so a device with stale data cannot silently overwrite newer rows.
create or replace function public.reject_stale_update()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at is not null and old.updated_at is not null and new.updated_at < old.updated_at then
    raise exception 'stale update rejected' using errcode = '40001';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'meals', 'weights', 'pantry', 'shop', 'plan',
    'custom_foods', 'recipes', 'removed_recipes'
  ] loop
    execute format('drop trigger if exists %I on public.%I', t || '_reject_stale', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.reject_stale_update()', t || '_reject_stale', t);
  end loop;
end $$;

-- Row-level security: each user sees only their own rows.
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'meals', 'weights', 'pantry', 'shop', 'plan',
    'custom_foods', 'recipes', 'removed_recipes'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

alter table public.ai_usage enable row level security;
-- No policies: authenticated users cannot read or write ai_usage.
-- Edge Functions use the service role key and bypass RLS.

grant select, insert, update, delete on
  public.profiles, public.meals, public.weights, public.pantry,
  public.shop, public.plan, public.custom_foods, public.recipes,
  public.removed_recipes
to authenticated;

revoke all on public.ai_usage from anon, authenticated;

-- Atomic daily quota. Only the service role may execute this.
create or replace function public.consume_ai_usage(p_user uuid, p_kind text, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_used integer;
begin
  if p_kind not in ('helper', 'vision') then
    raise exception 'invalid ai usage kind';
  end if;
  if p_limit < 1 then
    raise exception 'invalid ai usage limit';
  end if;

  insert into public.ai_usage (user_id, day) values (p_user, v_day)
  on conflict (user_id, day) do nothing;

  if p_kind = 'helper' then
    update public.ai_usage
      set helper_count = helper_count + 1, updated_at = now()
      where user_id = p_user and day = v_day and helper_count < p_limit
      returning helper_count into v_used;
  else
    update public.ai_usage
      set vision_count = vision_count + 1, updated_at = now()
      where user_id = p_user and day = v_day and vision_count < p_limit
      returning vision_count into v_used;
  end if;

  if v_used is null then
    select case when p_kind = 'helper' then helper_count else vision_count end
      into v_used
      from public.ai_usage where user_id = p_user and day = v_day;
    return query select false, coalesce(v_used, 0);
  end if;

  return query select true, v_used;
end;
$$;

revoke all on function public.consume_ai_usage(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_usage(uuid, text, integer) to service_role;

-- Private meal-photo bucket. Only the owner's folder is accessible.
insert into storage.buckets (id, name, public)
values ('meal-photos', 'meal-photos', false)
on conflict (id) do nothing;

drop policy if exists "meal photos read own" on storage.objects;
create policy "meal photos read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meal photos insert own" on storage.objects;
create policy "meal photos insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meal photos update own" on storage.objects;
create policy "meal photos update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meal photos delete own" on storage.objects;
create policy "meal photos delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text);
