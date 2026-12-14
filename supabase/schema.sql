-- =====================================================================
-- Signage: database schema, security rules and player functions
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run more than once.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tables ---------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.properties (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  address     text,
  city        text,
  latitude    double precision,
  longitude   double precision,
  timezone    text not null default 'America/New_York',
  brand       jsonb not null default '{"primary":"#2563eb","accent":"#f59e0b","logo":null}'::jsonb,
  settings    jsonb not null default '{"holiday_themes":true,"units":"imperial"}'::jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.property_members (
  property_id uuid not null references public.properties(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null default 'manager' check (role in ('manager','editor')),
  created_at  timestamptz not null default now(),
  primary key (property_id, user_id)
);

create table if not exists public.screens (
  id            uuid primary key default gen_random_uuid(),
  property_id   uuid not null references public.properties(id) on delete cascade,
  name          text not null,
  token         text not null unique default encode(gen_random_bytes(24), 'hex'),
  pairing_code  text default upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6)),
  claimed_at    timestamptz,
  last_seen     timestamptz,
  created_at    timestamptz not null default now()
);

-- property_id NULL = global (shown on every property, admin only)
create table if not exists public.slides (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade,
  title       text not null,
  type        text not null,
  content     jsonb not null default '{}'::jsonb,
  duration    int  not null default 10 check (duration between 3 and 600),
  starts_at   timestamptz,
  ends_at     timestamptz,
  days        int[],
  start_time  time,
  end_time    time,
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.banners (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete cascade,
  text        text not null,
  style       text not null default 'info' check (style in ('info','success','warning','urgent')),
  position    text not null default 'bottom' check (position in ('top','bottom')),
  emergency   boolean not null default false,
  starts_at   timestamptz,
  ends_at     timestamptz,
  active      boolean not null default true,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create index if not exists slides_property_idx  on public.slides(property_id);
create index if not exists banners_property_idx on public.banners(property_id);
alter table public.screens add column if not exists refresh_at timestamptz;   -- set by the dashboard to make a display reload itself
-- Repeat windows: recur_type 'monthly' (from/to = day 1-31) or 'yearly' (from/to = month*100+day)
alter table public.slides  add column if not exists recur_type text;
alter table public.slides  add column if not exists recur_from int;
alter table public.slides  add column if not exists recur_to   int;
alter table public.banners add column if not exists recur_type text;
alter table public.banners add column if not exists recur_from int;
alter table public.banners add column if not exists recur_to   int;
create index if not exists screens_property_idx on public.screens(property_id);

-- ---------- Helper functions -----------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

-- member of the property in any role (can post content)
create or replace function public.can_edit(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.property_members where property_id = pid and user_id = auth.uid())
$$;

-- manager of the property (can change settings and screens)
create or replace function public.can_manage(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.property_members
    where property_id = pid and user_id = auth.uid() and role = 'manager')
$$;

create or replace function public.can_upload_to(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when folder = 'global' then public.is_admin()
    when folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_edit(folder::uuid)
    else false end
$$;

-- ---------- New user -> profile (first account becomes the admin) ----

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, is_admin)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', ''),
          not exists (select 1 from public.profiles));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Back-fill: accounts created before this script ran get a profile too,
-- and if nobody is an administrator yet, the oldest account becomes one.
insert into public.profiles (id, email, full_name, is_admin)
select u.id, u.email, coalesce(u.raw_user_meta_data->>'full_name', ''), false
from auth.users u
on conflict (id) do nothing;

update public.profiles set is_admin = true
where id = (select id from public.profiles order by created_at, id limit 1)
  and not exists (select 1 from public.profiles where is_admin);

-- keep updated_at fresh
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists slides_touch on public.slides;
create trigger slides_touch before update on public.slides
  for each row execute function public.touch_updated_at();

-- ---------- Row level security ---------------------------------------

alter table public.profiles         enable row level security;
alter table public.properties       enable row level security;
alter table public.property_members enable row level security;
alter table public.screens          enable row level security;
alter table public.slides           enable row level security;
alter table public.banners          enable row level security;

-- profiles: see yourself (admins see everyone); users may only edit their name
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- properties
drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties for select to authenticated
  using (public.can_edit(id));
drop policy if exists properties_insert on public.properties;
create policy properties_insert on public.properties for insert to authenticated
  with check (public.is_admin());
drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties for update to authenticated
  using (public.can_manage(id)) with check (public.can_manage(id));
drop policy if exists properties_delete on public.properties;
create policy properties_delete on public.properties for delete to authenticated
  using (public.is_admin());

-- members: only admins change them (managers view through list_members())
drop policy if exists members_select on public.property_members;
create policy members_select on public.property_members for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists members_write on public.property_members;
create policy members_write on public.property_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- screens
drop policy if exists screens_select on public.screens;
create policy screens_select on public.screens for select to authenticated
  using (public.can_edit(property_id));
drop policy if exists screens_write on public.screens;
create policy screens_write on public.screens for all to authenticated
  using (public.can_manage(property_id)) with check (public.can_manage(property_id));

-- slides
drop policy if exists slides_select on public.slides;
create policy slides_select on public.slides for select to authenticated
  using (property_id is null or public.can_edit(property_id));
drop policy if exists slides_write on public.slides;
create policy slides_write on public.slides for all to authenticated
  using      ((property_id is null and public.is_admin()) or (property_id is not null and public.can_edit(property_id)))
  with check ((property_id is null and public.is_admin()) or (property_id is not null and public.can_edit(property_id)));

-- banners
drop policy if exists banners_select on public.banners;
create policy banners_select on public.banners for select to authenticated
  using (property_id is null or public.can_edit(property_id));
drop policy if exists banners_write on public.banners;
create policy banners_write on public.banners for all to authenticated
  using      ((property_id is null and public.is_admin()) or (property_id is not null and public.can_edit(property_id)))
  with check ((property_id is null and public.is_admin()) or (property_id is not null and public.can_edit(property_id)));

-- ---------- Admin / manager functions --------------------------------

create or replace function public.add_member(p_property uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Only administrators can add team members'; end if;
  select id into uid from public.profiles where lower(email) = lower(trim(p_email));
  if uid is null then
    raise exception 'No account found for that email. Ask them to create an account first.';
  end if;
  insert into public.property_members (property_id, user_id, role)
  values (p_property, uid, p_role)
  on conflict (property_id, user_id) do update set role = excluded.role;
end $$;

create or replace function public.list_members(p_property uuid)
returns table (user_id uuid, email text, full_name text, role text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_manage(p_property) then raise exception 'Not allowed'; end if;
  return query
    select m.user_id, p.email, p.full_name, m.role
    from public.property_members m join public.profiles p on p.id = m.user_id
    where m.property_id = p_property order by p.email;
end $$;

create or replace function public.set_admin(p_user uuid, p_value boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only administrators can do that'; end if;
  if p_user = auth.uid() and not p_value then
    raise exception 'You cannot remove your own admin access';
  end if;
  update public.profiles set is_admin = p_value where id = p_user;
end $$;

create or replace function public.repair_screen(p_screen uuid)
returns text language plpgsql security definer set search_path = public as $$
declare pid uuid; code text;
begin
  select property_id into pid from public.screens where id = p_screen;
  if pid is null or not public.can_manage(pid) then raise exception 'Not allowed'; end if;
  code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  update public.screens
     set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
         pairing_code = code, claimed_at = null, last_seen = null
   where id = p_screen;
  return code;
end $$;

-- ---------- Player functions (callable by TVs without an account) ----

create or replace function public.claim_screen(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare s public.screens%rowtype;
begin
  select * into s from public.screens
   where pairing_code = upper(trim(p_code)) and claimed_at is null;
  if not found then return null; end if;
  update public.screens set claimed_at = now(), pairing_code = null where id = s.id;
  return s.token;
end $$;

create or replace function public.player_content(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.screens%rowtype; p public.properties%rowtype;
begin
  select * into s from public.screens where token = p_token;
  if not found then return null; end if;
  update public.screens set last_seen = now() where id = s.id;
  select * into p from public.properties where id = s.property_id;

  return jsonb_build_object(
    'screen',   jsonb_build_object('id', s.id, 'name', s.name, 'refresh_at', s.refresh_at),
    'property', jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address,
                  'city', p.city, 'latitude', p.latitude, 'longitude', p.longitude,
                  'timezone', p.timezone, 'brand', p.brand, 'settings', p.settings),
    'slides', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.sort_order, x.created_at)
      from (select id, title, type, content, duration, days, start_time, end_time,
                   recur_type, recur_from, recur_to, sort_order, created_at
              from public.slides
             where active and (property_id = p.id or property_id is null)
               and (starts_at is null or starts_at <= now())
               and (ends_at   is null or ends_at   >= now())) x), '[]'::jsonb),
    'banners', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.created_at)
      from (select id, text, style, position, emergency, recur_type, recur_from, recur_to, created_at
              from public.banners
             where active and (property_id = p.id or property_id is null)
               and (starts_at is null or starts_at <= now())
               and (ends_at   is null or ends_at   >= now())) b), '[]'::jsonb),
    'server_time', now());
end $$;

revoke all on function public.claim_screen(text)   from public;
revoke all on function public.player_content(text) from public;
grant execute on function public.claim_screen(text)   to anon, authenticated;
grant execute on function public.player_content(text) to anon, authenticated;

-- ---------- Storage bucket for uploaded images/videos ----------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)
on conflict (id) do nothing;

drop policy if exists media_insert on storage.objects;
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_upload_to((storage.foldername(name))[1]));
drop policy if exists media_delete on storage.objects;
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.can_upload_to((storage.foldername(name))[1]));

-- ---------- Table / function permissions for the API roles -----------
-- (Newer Supabase projects no longer grant these automatically.
--  Row level security above still decides which rows each person can see.)

grant usage on schema public to anon, authenticated;

grant select                         on public.profiles         to authenticated;
grant update (full_name)             on public.profiles         to authenticated;
grant select, insert, update, delete on public.properties       to authenticated;
grant select, insert, update, delete on public.property_members to authenticated;
grant select, insert, update, delete on public.screens          to authenticated;
grant select, insert, update, delete on public.slides           to authenticated;
grant select, insert, update, delete on public.banners          to authenticated;

grant execute on function public.is_admin()                          to anon, authenticated;
grant execute on function public.can_edit(uuid)                      to anon, authenticated;
grant execute on function public.can_manage(uuid)                    to anon, authenticated;
grant execute on function public.can_upload_to(text)                 to anon, authenticated;
grant execute on function public.add_member(uuid, text, text)        to authenticated;
grant execute on function public.list_members(uuid)                  to authenticated;
grant execute on function public.set_admin(uuid, boolean)            to authenticated;
grant execute on function public.repair_screen(uuid)                 to authenticated;
