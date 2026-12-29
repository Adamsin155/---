-- The shoot day from the Google calendar, by itself (the owner, 30.12.2026: "כן, תעשה את זה אוטומטי";
-- docs/ops.md, sections 65 and 165). The calendar function (supabase/functions/calendar/google.js
-- autoShoot, the rules in app/shoot-from-calendar.js autoShootPlan) calls, as the service role:
--
--   public.calendar_shoot_apply(p_client, p_from, p_to) → the id of the date-change row, or null.
--     Sets clients.shoot_at to p_to only while the client is open and still has p_from as its shoot
--     day (null: none), so a change by hand in between is never overwritten and a repeat does nothing.
--     The history of date changes (public.client_date_changes, written by the clients trigger as
--     'system') gets the note "עודכן לפי היומן"; a first date makes no row there, so one is added
--     with no old value (as public.date_change_note does). A row in public.calendar_shoot_auto then
--     tells the reminders to message Irit once (rule `calShootAuto`).
--   public.calendar_shoot_held(p_count) → more changes in one reading than allowed (a broken feed?):
--     nothing was changed, and a row asks the reminders to tell the office (rule `calShootHeld`).
--
-- public.calendar_shoot_auto is read by the reminders function only (service role); no browser role
-- has any right on it. The shoot type is not touched. Only adds; runs again safely
-- (tests/sql/calendar-shoot-auto.test.mjs).

create table if not exists public.calendar_shoot_auto (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  client_id uuid,
  old_value text,
  new_value text,
  change_id bigint,
  held integer check (held is null or held > 0)
);
create index if not exists calendar_shoot_auto_at on public.calendar_shoot_auto (at desc);
alter table public.calendar_shoot_auto enable row level security;
revoke all on table public.calendar_shoot_auto from public, anon, authenticated;

create or replace function public.calendar_shoot_apply(p_client uuid, p_from timestamptz, p_to timestamptz)
returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
  rid bigint;
  v_note constant text := 'עודכן לפי היומן';
begin
  if p_client is null or p_to is null then return null; end if;
  update public.clients c set shoot_at = p_to
   where c.id = p_client and c.status in ('active', 'ending') and c.archived_at is null
     and c.shoot_at is not distinct from p_from and c.shoot_at is distinct from p_to;
  get diagnostics n = row_count;
  if n = 0 then return null; end if;
  -- The trigger's row of this very change (same transaction: its `at` is now()).
  select x.id into rid from public.client_date_changes x
   where x.client_id = p_client and x.field = 'shoot_at' and x.at = now() and x.note is null
   order by x.id desc limit 1;
  if rid is not null then
    update public.client_date_changes set note = v_note where id = rid;
  else
    insert into public.client_date_changes (client_id, field, round, old_value, new_value, by_email, note)
    values (p_client, 'shoot_at', null, null, to_jsonb(p_to) #>> '{}', 'system', v_note)
    returning id into rid;
  end if;
  insert into public.calendar_shoot_auto (client_id, old_value, new_value, change_id)
  values (p_client, to_jsonb(p_from) #>> '{}', to_jsonb(p_to) #>> '{}', rid);
  return rid;
end $$;

create or replace function public.calendar_shoot_held(p_count integer)
returns bigint
language sql volatile security definer set search_path = '' as $$
  insert into public.calendar_shoot_auto (held) values (greatest(1, coalesce(p_count, 1))) returning id;
$$;

revoke execute on function public.calendar_shoot_apply(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.calendar_shoot_held(integer) from public, anon, authenticated;
grant execute on function public.calendar_shoot_apply(uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.calendar_shoot_held(integer) to service_role;
