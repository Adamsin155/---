-- Protocol version 16 and the settings of the management table's steps (the owner's decisions of 30.12.2026,
-- "מי צריך משתמש"; docs/ops.md, section 166).
--   1-2. The version and the writers table moved to supabase/at-switch/20270103110000_protocol_v16.sql
--      (docs/ops.md, section 167): they change what everyone may write, and wait for the new system to
--      open to all. What stays here is safe for the live system: one new table.
--   3. public.process_settings: per step of the management table (app/process-table.js step ids, e.g.
--      'sched.cmd'), its owner, its target in business days and its name, changed on the settings screen by
--      the managers and the owners without a programmer (app/process-settings.js reads it). A row only
--      where something was changed; an empty field keeps the step's default. Everyone on the staff reads it.
-- Additive only: one new table, its trigger and its policies; no mark, no client and no other row is
-- changed or taken away. Every statement can run again safely. Not run: waits for the owner's
-- "מאשר להריץ את ה-SQL".

-- ── 3. The settings of the steps ──────────────
create table if not exists public.process_settings (
  step text primary key check (step ~ '^[a-z]+(\.[a-z0-9]+)?$' and char_length(step) <= 40),
  -- Person keys of app/protocol.js (PEOPLE), comma separated ('anna,nadia'); null: the step's default.
  owner text check (owner is null or (owner ~ '^[a-z]+(,[a-z]+){0,3}$' and char_length(owner) <= 60)),
  -- Business days (Sunday-Thursday) from the domain's anchor; null: the default.
  target_days integer check (target_days is null or target_days between 0 and 60),
  -- The step's name on the screens; null: the default.
  label text check (label is null or (char_length(btrim(label)) between 1 and 40)),
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Who changed it and when are the database's, never the browser's.
create or replace function private.process_settings_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by := lower(coalesce(auth.jwt() ->> 'email', new.updated_by, ''));
  new.updated_at := now();
  new.label := nullif(btrim(coalesce(new.label, '')), '');
  return new;
end;
$$;
revoke all on function private.process_settings_stamp() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'process_settings_stamp' and tgrelid = 'public.process_settings'::regclass) then
    create trigger process_settings_stamp before insert or update on public.process_settings
      for each row execute function private.process_settings_stamp();
  end if;
end;
$$;

alter table public.process_settings enable row level security;
-- The staff read; the managers and the owners write: public.is_manager() (the owners, Irit, Ofir, Lior) and
-- the managers without money, Nadia and Anna (app/manager-rules.js isManager, MANAGERS_NO_MONEY).
create or replace function private.can_edit_process_settings() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_manager() or (public.is_staff() and coalesce(public.my_person(), '') in ('nadia', 'anna'));
$$;
revoke execute on function private.can_edit_process_settings() from public, anon;
grant execute on function private.can_edit_process_settings() to authenticated;
-- No policy for removing a row: "ברירת מחדל" on the screen writes the fields back to null.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'process_settings' and policyname = 'process_settings_staff_read') then
    create policy process_settings_staff_read on public.process_settings for select to authenticated using (public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'process_settings' and policyname = 'process_settings_managers_add') then
    create policy process_settings_managers_add on public.process_settings for insert to authenticated with check (private.can_edit_process_settings());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'process_settings' and policyname = 'process_settings_managers_change') then
    create policy process_settings_managers_change on public.process_settings for update to authenticated using (private.can_edit_process_settings()) with check (private.can_edit_process_settings());
  end if;
end;
$$;
revoke all on table public.process_settings from anon, authenticated;
grant select, insert, update on table public.process_settings to authenticated;
