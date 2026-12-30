-- "הטבלה שלי" (the owner, 30.12.2026; docs/ops.md, section 167): a step of the management table is marked
-- by its owner, as the screen already allows (app/process-mine.js canMarkStep). Until now the database let
-- the whole office write any step (20270103100000_process_table.sql, "office marks steps") and nobody outside
-- the office (Eli, Yariv, Stav) any step at all.
--   - the owners and the managers (public.is_manager()): every step, as before (and their connected app);
--   - anyone else: only a step they own, on a client they see. The owner of a step is the settings screen's
--     (public.process_settings.owner) and, where it set none, the default below: Ofir's table, the same list as
--     app/process-settings.js DEFAULT_OWNERS (tests/sql/process-marks-owner.test.mjs holds them equal). Complaints
--     have five default owners; the settings column holds at most four, so only the default can have five.
-- Reading is unchanged. Additive and safe to run again. Not run: waits for the owner's "מאשר להריץ את ה-SQL".

-- The default owners: step -> person keys ('anna,nadia').
create or replace function private.process_default_owner(p_step text) returns text
language sql immutable set search_path = '' as $$
  select case p_step
    -- process-owners:begin (app/process-settings.js DEFAULT_OWNERS)
    when 'pkg.videos' then 'omer'
    when 'pkg.graphics' then 'omer'
    when 'pkg.shootdays' then 'omer'
    when 'pkg.campaign' then 'omer'
    when 'pkg.contract' then 'omer'
    when 'pkg.influencers' then 'omer'
    when 'pkg.extras' then 'omer'
    when 'sales.paid' then 'stav'
    when 'sales.charcall' then 'stav'
    when 'char.done' then 'ofir'
    when 'char.access' then 'ofir'
    when 'sched.date' then 'irit'
    when 'sched.cmd' then 'irit'
    when 'setup.gfx' then 'amit,ilai,anna,nadia'
    when 'setup.pages' then 'amit,ilai,anna,nadia'
    when 'setup.metricool' then 'amit,ilai,anna,nadia'
    when 'scripts.written' then 'omer'
    when 'scripts.zoom' then 'omer'
    when 'scripts.ok' then 'omer'
    when 'shoot.confirm' then 'lior'
    when 'shoot.done' then 'lior'
    when 'edit.edited' then 'yariv,anna,nadia'
    when 'edit.sent' then 'yariv,anna,nadia'
    when 'edit.approved' then 'yariv,anna,nadia'
    when 'ops.gantt' then 'irit,ilai,anna,nadia'
    when 'ops.scheduled' then 'irit,ilai,anna,nadia'
    when 'ops.campaign' then 'irit,ilai,anna,nadia'
    when 'ops.talk' then 'irit,ilai,anna,nadia'
    when 'complaints' then 'irit,anna,nadia,lior,ofir'
    when 'keep.upgrade' then 'stav'
    -- process-owners:end
    else null end
$$;
revoke all on function private.process_default_owner(text) from public, anon;
grant execute on function private.process_default_owner(text) to authenticated, service_role;

-- Whether the signed-in person owns the step (the settings' owner, else the default).
create or replace function private.owns_process_step(p_step text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_person(), '') <> '' and public.my_person() = any (string_to_array(coalesce(
    (select nullif(btrim(s.owner), '') from public.process_settings s where s.step = p_step),
    private.process_default_owner(p_step), ''), ','))
$$;
revoke all on function private.owns_process_step(text) from public, anon;
grant execute on function private.owns_process_step(text) to authenticated, service_role;

drop policy if exists "office marks steps" on public.process_marks;
drop policy if exists "owners mark their steps" on public.process_marks;
create policy "owners mark their steps" on public.process_marks
  for insert to authenticated with check (
    (select public.is_manager())
    or (private.owns_process_step(step) and ((select public.is_office()) or client_id in (select private.my_clients())))
  );
grant insert on public.process_marks to authenticated;
