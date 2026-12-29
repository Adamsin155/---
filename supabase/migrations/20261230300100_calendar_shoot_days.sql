-- The shoot day from the calendar (the owner, 30.12.2026; docs/ops.md, section 165; app/shoot-from-calendar.js).
-- The staff's Google calendars are read into public.calendar_external_events (20261029100000_google_calendar_sync.sql),
-- and each person sees only their own rows. The management table and the client card need the
-- calendar's shoot days of every client, whichever calendar holds them (Irit's, Lior's...).
--
-- public.calendar_shoot_days(p_client) → for the office (public.is_office(): the owners, Irit, Lior,
-- Ofir, Ilai, Amit, Shiel, Nadia, Anna), the shoot days in any calendar that are matched to a client:
-- client_id, starts_at, all_day. Nothing else: no title, no place, no whose calendar. Not an event
-- that left its calendar (gone_at), nor one answered "לא קשור" (dismissed_at). Anyone else: no rows.
-- Read only. The file only adds, and can run again safely (tests/sql/calendar-shoot-days.test.mjs).

create or replace function public.calendar_shoot_days(p_client uuid default null)
returns table (client_id uuid, starts_at timestamptz, all_day boolean)
language sql stable security definer set search_path = '' as $$
  select distinct e.client_id, e.starts_at, e.all_day
    from public.calendar_external_events e
   where public.is_office()
     and e.client_id is not null
     and e.kind_guess = 'shoot'
     and e.gone_at is null
     and e.dismissed_at is null
     and (p_client is null or e.client_id = p_client)
   order by e.client_id, e.starts_at
   limit 5000;
$$;
revoke execute on function public.calendar_shoot_days(uuid) from public, anon;
grant execute on function public.calendar_shoot_days(uuid) to authenticated, service_role;
