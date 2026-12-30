-- The accesses are Anna's, Nadia's and Ofir's together (the owner, 30.12.2026, "v17 per Ofir"; docs/ops.md,
-- section 170): the management table's step "גישות התקבלו" (char.access) is owned by ofir,anna,nadia by default,
-- as app/process-settings.js DEFAULT_OWNERS. The rest of the list is unchanged from
-- 20270103130000_process_marks_owner.sql (tests/sql/process-marks-owner.test.mjs reads the newest list and holds it
-- equal to the app's). Create or replace only: nothing is removed, a step changed on the settings screen keeps its
-- owner. Safe to run again. Not run: waits for the owner's "מאשר להריץ את ה-SQL" (after 20270103130000).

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
    when 'char.access' then 'ofir,anna,nadia'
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
