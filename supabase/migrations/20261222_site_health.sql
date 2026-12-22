-- Site health for /admin: visits, what people used, and errors. No third-party tool, nothing stored on a visitor's device.
--
-- Privacy: the visitor column is a hash of (this month's random salt + IP + browser). The IP itself is never stored, and
-- last month's salt is deleted, so an old hash can't be traced back or matched across months. Phones on the same campus
-- wifi with the same browser count as one person, so visitor numbers run a little low. Logins are never linked to a visit.
-- Written only through track_visit / report_error (called by api/t.mjs); read only through the admin functions.

create table public.health_salt (month date primary key, salt text not null);
create table public.visits (
  id uuid primary key, visitor text not null, env text not null, page text not null,
  started_at timestamptz not null default now(), last_seen timestamptz not null default now(), seconds int not null default 0,
  referrer text, device text, browser text, city text, country text, release text, ready_ms int);
create index visits_started on public.visits (env, started_at desc);
create index visits_seen on public.visits (env, last_seen desc);
create table public.visit_events (
  id bigint generated always as identity primary key, visit uuid not null references public.visits(id) on delete cascade,
  at timestamptz not null default now(), name text not null, detail text);
create index visit_events_at on public.visit_events (at desc);
create index visit_events_visit on public.visit_events (visit);
create table public.site_errors (
  id bigint generated always as identity primary key, fingerprint text not null, env text not null,
  message text not null, page text, source text, stack text, doing text, browser text, release text,
  count int not null default 1, first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  status text not null default 'New' check (status in ('New', 'Investigating', 'Fixed', 'Won''t fix')), fix_note text,
  unique (fingerprint, env));
create index site_errors_seen on public.site_errors (last_seen desc);

alter table public.health_salt enable row level security;
alter table public.visits enable row level security;
alter table public.visit_events enable row level security;
alter table public.site_errors enable row level security;
revoke all on public.health_salt, public.visits, public.visit_events, public.site_errors from anon, authenticated;

-- emails, phone and roll numbers, and anything after a ? never reach the table, whatever the page sends
create or replace function public.scrub(t text, n int) returns text language sql immutable set search_path = '' as $$
  select left(regexp_replace(regexp_replace(regexp_replace(t,
    '[[:alnum:]._%+-]+@[[:alnum:].-]+', '[email]', 'g'), '\?[^\s:)]*', '', 'g'), '[[:alpha:]]*\+?[0-9][0-9 -]{4,}[0-9]', '[number]', 'g'), n) $$;

create or replace function public.track_visit(p jsonb, p_ip text, p_ua text, p_city text, p_country text, p_device text, p_browser text, p_env text, p_release text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (p ->> 'visit')::uuid; v_month date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date; v_salt text; v_who text; e jsonb;
begin
  if p_env not in ('live', 'dev') then return; end if;
  -- a flood of made-up calls stops here instead of filling the database
  if (select count(*) from public.visits where started_at > now() - interval '1 minute') > 600
    or (select count(*) from public.visit_events where at > now() - interval '1 minute') > 6000 then return; end if;
  insert into public.health_salt values (v_month, encode(extensions.gen_random_bytes(24), 'hex')) on conflict do nothing;
  delete from public.health_salt where month < v_month;
  select salt into v_salt from public.health_salt where month = v_month;
  v_who := left(encode(extensions.digest(v_salt || coalesce(p_ip, '') || coalesce(p_ua, ''), 'sha256'), 'hex'), 24);

  insert into public.visits as t (id, visitor, env, page, referrer, device, browser, city, country, release, seconds, ready_ms)
  values (v_id, v_who, p_env, left(coalesce(p ->> 'page', '/'), 60), left(p ->> 'ref', 100), left(p_device, 20), left(p_browser, 30), left(p_city, 60), left(p_country, 4), left(p_release, 40),
    least(greatest(coalesce((p ->> 'seconds')::int, 0), 0), 86400), (p ->> 'ready')::int)
  on conflict (id) do update set last_seen = now(), seconds = greatest(t.seconds, excluded.seconds), ready_ms = coalesce(t.ready_ms, excluded.ready_ms)
    where t.visitor = excluded.visitor or t.started_at > now() - interval '1 day';
  if (select count(*) from public.visit_events where visit = v_id) < 300 then
    for e in select * from jsonb_array_elements(case when jsonb_typeof(p -> 'events') = 'array' then p -> 'events' else '[]'::jsonb end) limit 40 loop
      if e ->> 'n' in ('map', 'place', 'ask', 'login', 'out', 'menu') then
        insert into public.visit_events (visit, name, detail) values (v_id, e ->> 'n', public.scrub(e ->> 'd', 80));
      end if;
    end loop;
  end if;
  if random() < 0.005 then delete from public.visits where started_at < now() - interval '400 days'; end if;
end $$;

create or replace function public.report_error(p jsonb, p_browser text, p_env text, p_release text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_msg text := public.scrub(coalesce(nullif(p ->> 'message', ''), 'Unknown error'), 400); v_stack text := public.scrub(p ->> 'stack', 4000);
  v_src text := public.scrub(p ->> 'source', 200); v_print text;
begin
  if p_env not in ('live', 'dev') then return; end if;
  v_print := md5(v_msg || '|' || coalesce(v_src, '') || '|' || coalesce(substring(v_stack from '(?:at |@)[^\n]*'), ''));
  if (select count(*) from public.site_errors where first_seen > now() - interval '1 hour') > 200
    and not exists (select 1 from public.site_errors where fingerprint = v_print and env = p_env) then return; end if;
  insert into public.site_errors as t (fingerprint, env, message, page, source, stack, doing, browser, release)
  values (v_print, p_env, v_msg, left(p ->> 'page', 60), v_src, v_stack, public.scrub(p ->> 'doing', 120), left(p_browser, 60), left(p_release, 40))
  on conflict (fingerprint, env) do update set count = t.count + 1, last_seen = now(), doing = excluded.doing, browser = excluded.browser, page = excluded.page,
    status = case when t.status = 'Fixed' then 'New' else t.status end;   -- it came back
end $$;

-- everything the /admin dashboard shows, in one call
create or replace function public.site_stats(p_env text default 'live') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'; week timestamptz := today - interval '6 days'; mon timestamptz := today - interval '29 days';
begin
  if not public.is_admin() then raise exception 'admin' using errcode = '42501'; end if;
  return jsonb_build_object(
    'now', (select count(distinct visitor) from public.visits where env = p_env and last_seen > now() - interval '75 seconds'),
    'visitors', (select jsonb_build_object('today', count(distinct visitor) filter (where started_at >= today), 'week', count(distinct visitor) filter (where started_at >= week), 'month', count(distinct visitor),
        'visits_today', count(*) filter (where started_at >= today), 'visits_week', count(*) filter (where started_at >= week), 'visits_month', count(*)) from public.visits where env = p_env and started_at >= mon),
    'returning_week', (select count(*) from (select visitor from public.visits where env = p_env and started_at >= mon group by visitor
        having count(distinct (started_at at time zone 'Asia/Kolkata')::date) > 1 and max(started_at) >= week) r),
    'days', (select jsonb_agg(jsonb_build_object('d', to_char(g, 'YYYY-MM-DD'), 'v', coalesce(c.v, 0), 'n', coalesce(c.n, 0)) order by g)
      from generate_series((mon at time zone 'Asia/Kolkata')::date, (today at time zone 'Asia/Kolkata')::date, interval '1 day') g
      left join (select (started_at at time zone 'Asia/Kolkata')::date d, count(distinct visitor) v, count(*) n from public.visits where env = p_env and started_at >= mon group by 1) c on c.d = g::date),
    'pages', (select coalesce(jsonb_agg(x order by x.week desc), '[]') from (select page, count(*) filter (where started_at >= today) as today, count(*) as week, count(distinct visitor) as visitors,
        round(percentile_cont(0.5) within group (order by seconds))::int as seconds from public.visits where env = p_env and started_at >= week group by page) x),
    'ready_ms', (select round(percentile_cont(0.5) within group (order by ready_ms))::int from public.visits where env = p_env and started_at >= week and ready_ms is not null),
    'funnel', (select jsonb_build_object('visits', count(*), 'map', count(*) filter (where m), 'place', count(*) filter (where m and pl), 'ask', count(*) filter (where m and pl and a), 'login', count(*) filter (where m and pl and a and l),
        'any_place', count(*) filter (where pl), 'any_ask', count(*) filter (where a), 'any_login', count(*) filter (where l))
      from (select v.id, bool_or(e.name = 'map') m, bool_or(e.name = 'place') pl, bool_or(e.name = 'ask') a, bool_or(e.name = 'login') l
        from public.visits v left join public.visit_events e on e.visit = v.id where v.env = p_env and v.page = '/' and v.started_at >= week group by v.id) f),
    'top', (select coalesce(jsonb_object_agg(name, rows), '{}') from (select name, jsonb_agg(jsonb_build_object('k', detail, 'n', n) order by n desc) rows from
        (select e.name, e.detail, count(*) n, row_number() over (partition by e.name order by count(*) desc) r from public.visit_events e join public.visits v on v.id = e.visit
          where v.env = p_env and e.at >= week and e.detail is not null group by 1, 2) q where r <= 10 group by name) t),
    'who', (select coalesce(jsonb_object_agg(kind, rows), '{}') from (select kind, jsonb_agg(jsonb_build_object('k', k, 'n', n) order by n desc) rows from
        (select kind, k, count(distinct visitor) n, row_number() over (partition by kind order by count(distinct visitor) desc) r from public.visits v
          cross join lateral (values ('device', v.device), ('browser', v.browser), ('city', v.city), ('referrer', v.referrer)) as w(kind, k)
          where v.env = p_env and v.started_at >= week and k is not null and k <> '' group by 1, 2) q where r <= 8 group by kind) t),
    'recent', (select coalesce(jsonb_agg(x order by x.started_at desc), '[]') from (select v.page, v.started_at, v.seconds, (select count(*) from public.visit_events e where e.visit = v.id and e.name = 'place') places,
        exists (select 1 from public.visit_events e where e.visit = v.id and e.name = 'ask') asked from public.visits v where v.env = p_env order by v.started_at desc limit 20) x),
    'errors_day', (select count(*) from public.site_errors where env = p_env and last_seen > now() - interval '24 hours'),
    'errors', (select coalesce(jsonb_agg(x order by x.last_seen desc), '[]') from (select id, message, page, source, stack, doing, browser, release, count, first_seen, last_seen, status, fix_note
        from public.site_errors where env = p_env and (last_seen > now() - interval '7 days' or status in ('New', 'Investigating')) order by last_seen desc limit 50) x));
end $$;

create or replace function public.set_error_status(p_id bigint, p_status text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin' using errcode = '42501'; end if;
  update public.site_errors set status = p_status, fix_note = coalesce(left(p_note, 300), fix_note) where id = p_id;
end $$;

revoke all on function public.scrub(text, int) from public, anon, authenticated;
revoke all on function public.track_visit(jsonb, text, text, text, text, text, text, text, text) from public;
revoke all on function public.report_error(jsonb, text, text, text) from public;
grant execute on function public.track_visit(jsonb, text, text, text, text, text, text, text, text) to anon;
grant execute on function public.report_error(jsonb, text, text, text) to anon;
revoke all on function public.site_stats(text) from public, anon; grant execute on function public.site_stats(text) to authenticated;
revoke all on function public.set_error_status(bigint, text, text) from public, anon; grant execute on function public.set_error_status(bigint, text, text) to authenticated;
