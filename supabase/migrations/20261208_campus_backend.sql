-- XLRI campus map backend (project xlri-campus-view-admin). Already applied; kept here as the record of the schema.
-- Applied as migrations: campus_private_numbers, admin_api_keys, replace_google_sheet, admin_store_passwords, store_status_table.

-- who may see numbers: accounts the admin created (app_metadata.member) and admins (app_metadata.role = 'admin').
-- Only the service role can set app_metadata, so a self-made account gets nothing.
create or replace function public.is_member() returns boolean language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'member')::boolean, false)
      or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin' $$;
create or replace function public.is_admin() returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin' $$;

-- phone numbers and staff names (one row, filled from tools/private/campus.json)
create table public.campus_private (id smallint primary key default 1 check (id = 1), data jsonb not null, updated_at timestamptz not null default now());
alter table public.campus_private enable row level security;
create policy "members read numbers" on public.campus_private for select to authenticated using ((select public.is_member()));
revoke all on public.campus_private from anon;
grant select on public.campus_private to authenticated;

-- API keys for the admin-users edge function (SHA-256 hashes only)
create table public.admin_api_keys (id bigint generated always as identity primary key, label text not null, key_hash text not null unique, created_at timestamptz not null default now());
alter table public.admin_api_keys enable row level security;
revoke all on public.admin_api_keys from anon, authenticated;

-- feedback and questions: anyone can add, admins read
create table public.feedback (
  id bigint generated always as identity primary key, created_at timestamptz not null default now(),
  kind text check (char_length(kind) <= 60), message text not null check (char_length(message) between 1 and 3000),
  name text check (char_length(name) <= 120), contact text check (char_length(contact) <= 200), map_view text check (char_length(map_view) <= 300));
alter table public.feedback enable row level security;
create policy "anyone sends feedback" on public.feedback for insert to anon, authenticated with check (true);
create policy "admins read feedback" on public.feedback for select to authenticated using ((select public.is_admin()));
grant insert on public.feedback to anon, authenticated; grant select on public.feedback to authenticated;

create table public.questions (
  id bigint generated always as identity primary key, created_at timestamptz not null default now(),
  question text not null check (char_length(question) between 1 and 500), answered boolean not null,
  source text not null default 'typed' check (source in ('typed', 'preset')));
alter table public.questions enable row level security;
create policy "anyone logs a question" on public.questions for insert to anon, authenticated with check (true);
create policy "admins read questions" on public.questions for select to authenticated using ((select public.is_admin()));
grant insert on public.questions to anon, authenticated; grant select on public.questions to authenticated;

-- stores: hashed passwords (private) and the latest Open/Closed tap (public)
create table public.stores (name text primary key, pw_hash text);
alter table public.stores enable row level security;
revoke all on public.stores from anon, authenticated;
create table public.store_status (name text primary key references public.stores(name) on update cascade on delete cascade, is_open boolean not null, updated_at timestamptz not null default now());
alter table public.store_status enable row level security;
create policy "anyone reads store status" on public.store_status for select to anon, authenticated using (true);
grant select on public.store_status to anon, authenticated;

create or replace function public.store_login(p_store text, p_pw text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stores s where s.name = p_store and s.pw_hash is not null and s.pw_hash = extensions.crypt(p_pw, s.pw_hash)) $$;
create or replace function public.set_store_status(p_store text, p_pw text, p_open boolean) returns table (is_open boolean, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.store_login(p_store, p_pw) then raise exception 'password' using errcode = '28P01'; end if;
  return query insert into public.store_status as t (name, is_open, updated_at) values (p_store, p_open, now())
    on conflict (name) do update set is_open = excluded.is_open, updated_at = excluded.updated_at returning t.is_open, t.updated_at;
end $$;
-- admin-only helpers, called by the edge function with the service role
create or replace function public.admin_set_store_pw(p_store text, p_pw text) returns boolean language plpgsql security definer set search_path = '' as $$
begin update public.stores set pw_hash = extensions.crypt(p_pw, extensions.gen_salt('bf')) where name = p_store; return found; end $$;
create or replace function public.admin_store_list() returns table (name text, has_password boolean, is_open boolean, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.name, s.pw_hash is not null, t.is_open, t.updated_at from public.stores s left join public.store_status t using (name) order by s.name $$;
revoke all on function public.store_login(text, text) from public; grant execute on function public.store_login(text, text) to anon, authenticated;
revoke all on function public.set_store_status(text, text, boolean) from public; grant execute on function public.set_store_status(text, text, boolean) to anon, authenticated;
revoke all on function public.admin_set_store_pw(text, text) from public, anon, authenticated; grant execute on function public.admin_set_store_pw(text, text) to service_role;
revoke all on function public.admin_store_list() from public, anon, authenticated; grant execute on function public.admin_store_list() to service_role;
