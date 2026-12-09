-- Omer ('omer', "עומר"), the clients' desk (the owner, 9.12.2026; docs/ops.md, section 161).
-- What this file changes, in plain words:
--   1. staff.person may be 'omer', so the owner can add his email on the team screen ("צוות").
--      NOTE: this is a drop + add of the check staff_person_check (the wider check keeps every value
--      allowed today). It needs the owner's explicit approval as a drop.
--   2. public.is_office(): Omer sees every client and edits the client's details and the
--      characterization (as Amit). The office's builder of quotes (create-quote, contract-ai) answers him.
--   3. private.task_gives_access(): a task Omer opens counts as the office's (as Amit's).
--   4. public.sees_quote_money(): he reads every quote with its amounts ("הצעות שנשלחו"), as Amit.
--      Not public.sees_income(): no income, no prices in the clients' table, no sellers' deals' discounts.
--   5. public.can_edit_quotes(): a price typed in a custom contract and editing a sent, unsigned one, as Amit.
--   6. public.can_manage_scripts(): he reads and writes every client's scripts.
--   7. A restrictive policy on public.client_scripts: Omer does not delete a script.
--   8. public.can_use_vault(): never true for Omer, whatever his staff row's vault flag says (no passwords).
--   9. The protocol's writers ('@office' now names Omer too), generated from app/protocol.js by
--      scripts/protocol-writers.mjs: he marks the client card's items (the Zoom's time, 13, among them).
-- What stays closed to him: public.is_manager() (the archive, the manager screens, the approvals),
-- public.sees_income(), public.sees_money(), private.can_read_client_payments() (client payments),
-- the payments app, the team's actions, the Claude connector. Nothing is deleted; no row changes except
-- the protocol writers table (insert … on conflict do update). Safe to run again.
-- Tested with every migration in a real Postgres: tests/sql/omer.test.mjs.
-- Not run: waits for the owner's "מאשר להריץ את ה-SQL".

-- ── 1. Omer can have a staff row ──
alter table public.staff drop constraint if exists staff_person_check;
alter table public.staff add constraint staff_person_check
  check (person in ('irit', 'lior', 'ofir', 'ilai', 'nirel', 'nadia', 'yariv', 'anna', 'eli', 'noam', 'stav', 'amos', 'editor', 'shiel', 'amit', 'tal', 'gal', 'omer'));

-- ── 2. The office: every client, the client's details and the characterization ──
create or replace function public.is_office()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'ilai', 'amit', 'shiel', 'nadia', 'anna', 'omer'))
  );
$$;
revoke execute on function public.is_office() from public, anon;
grant execute on function public.is_office() to authenticated;

-- ── 3. A task he opens is the office's ──
create or replace function private.task_gives_access(p_created_by text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select not exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(p_created_by, ''))
      and s.person is not null and s.person not in ('irit', 'lior', 'ofir', 'ilai', 'amit', 'shiel', 'nadia', 'anna', 'omer'));
$$;
revoke execute on function private.task_gives_access(text) from public, anon, authenticated;

-- ── 4. The quotes with their amounts ──
create or replace function public.sees_quote_money() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sees_income() or (public.is_staff() and coalesce(public.my_person() in ('amit', 'omer'), false));
$$;
revoke execute on function public.sees_quote_money() from public, anon;
grant execute on function public.sees_quote_money() to authenticated;

-- ── 5. A typed price, and editing a sent contract that is not signed ──
create or replace function public.can_edit_quotes() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_manager() or (public.is_staff() and coalesce(public.my_person() in ('amit', 'omer'), false));
$$;
revoke execute on function public.can_edit_quotes() from public, anon;
grant execute on function public.can_edit_quotes() to authenticated;

-- ── 6. The scripts ──
create or replace function public.can_manage_scripts()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('lior', 'irit', 'ofir', 'nadia', 'anna', 'omer'))
  );
$$;
revoke execute on function public.can_manage_scripts() from public, anon;
grant execute on function public.can_manage_scripts() to authenticated;

-- ── 7. He edits scripts, he does not delete them ──
drop policy if exists "scripts: omer does not remove" on public.client_scripts;
create policy "scripts: omer does not remove" on public.client_scripts
  as restrictive for delete to authenticated
  using (coalesce((select public.my_person()) is distinct from 'omer', true));

-- ── 8. No vault for Omer ──
create or replace function public.can_use_vault() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', '')) and s.vault
      and s.person is distinct from 'omer'
  );
$$;

-- ── 9. The protocol's writers ──
-- protocol-writers:begin (generated by scripts/protocol-writers.mjs from app/protocol.js; do not edit by hand)
insert into private.protocol_writers (key, proc, round, persons) values
  ('@office', null, false, array['anna', 'irit', 'lior', 'nadia', 'ofir', 'omer']::text[]),
  ('@editors', null, false, array['anna', 'nadia', 'nirel', 'yariv']::text[]),
  ('p04.address', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.phone', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.services', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.audiences', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.advantages', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.goals', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.offers', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.content', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.graphics', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.campaigns', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.special', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.saved', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.@claim', 'p04', false, array['amit', 'ofir']::text[]),
  ('p04.@part', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.got', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.newlogo', 'p05', false, array['ilai']::text[]),
  ('p05.@claim', 'p05', false, array['amit', 'ofir']::text[]),
  ('p05.@wait', 'p05', false, array['amit', 'ilai', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.@part', 'p05', false, array['amit', 'ilai', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p06.ok', 'p06', false, array['amit', 'ofir']::text[]),
  ('p06.@claim', 'p06', false, array['amit', 'ofir']::text[]),
  ('p06.@part', 'p06', false, array['amit', 'ofir']::text[]),
  ('p07.made', 'p07', false, array['ilai']::text[]),
  ('p07.@wait', 'p07', false, array['ilai', 'irit', 'ofir']::text[]),
  ('p07.@part', 'p07', false, array['ilai', 'irit', 'ofir']::text[]),
  ('p07b.posted', 'p07b', false, array['ilai']::text[]),
  ('p07b.@part', 'p07b', false, array['ilai']::text[]),
  ('p08.ok', 'p08', false, array['amit', 'ofir']::text[]),
  ('p08.@claim', 'p08', false, array['amit', 'ofir']::text[]),
  ('p08.@part', 'p08', false, array['amit', 'ofir']::text[]),
  ('p09.file', 'p09', false, array['ilai']::text[]),
  ('p09.@part', 'p09', false, array['ilai']::text[]),
  ('p17b.drive', 'p17b', true, array['eli']::text[]),
  ('p17b.gear', 'p17b', true, array['eli']::text[]),
  ('p17b.broll', 'p17b', true, array['eli']::text[]),
  ('p17b.@part', 'p17b', true, array['eli']::text[]),
  ('p18b.order', 'p18b', true, array['eli']::text[]),
  ('p18b.quality', 'p18b', true, array['eli']::text[]),
  ('p18b.numbered', 'p18b', true, array['eli']::text[]),
  ('p18b.@part', 'p18b', true, array['eli']::text[]),
  ('p19b.folders', 'p19b', true, array['eli']::text[]),
  ('p19b.checked', 'p19b', true, array['eli']::text[]),
  ('p19b.handed', 'p19b', true, array['eli']::text[]),
  ('p19b.@part', 'p19b', true, array['eli']::text[]),
  ('p22.check.footage', 'p22', true, array['@editor']::text[]),
  ('p22.check.scripts', 'p22', true, array['@editor']::text[]),
  ('p22.self.spelling', 'p22', true, array['@editor']::text[]),
  ('p22.self.sound', 'p22', true, array['@editor']::text[]),
  ('p22.self.exposure', 'p22', true, array['@editor']::text[]),
  ('p22.@wait', 'p22', true, array['@editor']::text[]),
  ('p22.@pause', 'p22', true, array['@editor', '@editor-free']::text[]),
  ('p22.@part', 'p22', true, array['@editor']::text[]),
  ('p23.made', 'p23', false, array['ilai']::text[]),
  ('p23.@wait', 'p23', false, array['ilai', 'irit', 'ofir']::text[]),
  ('p23.@part', 'p23', false, array['ilai', 'irit', 'ofir']::text[]),
  ('p23b.posted', 'p23b', false, array['ilai']::text[]),
  ('p23b.@part', 'p23b', false, array['ilai']::text[]),
  ('p24.folder', 'p24', true, array['@editor']::text[]),
  ('p24.drive', 'p24', true, array['@editor']::text[]),
  ('p24.notify', 'p24', true, array['@editor']::text[]),
  ('p24.@wait', 'p24', true, array['@editor']::text[]),
  ('p24.@part', 'p24', true, array['@editor']::text[]),
  ('p27.fixes', 'p27', true, array['@editor']::text[]),
  ('p27.final', 'p27', true, array['@editor']::text[]),
  ('p27.toilai', 'p27', true, array['ilai']::text[]),
  ('p27.@wait', 'p27', true, array['@editor', 'ilai', 'irit']::text[]),
  ('p27.@pause', 'p27', true, array['@editor', '@editor-free']::text[]),
  ('p27.@part', 'p27', true, array['@editor', 'ilai', 'irit']::text[]),
  ('p28.auto', 'p28', true, array['ilai']::text[]),
  ('p28.@part', 'p28', true, array['ilai']::text[]),
  ('p29b.c.vsched', 'p29b', true, array['ilai']::text[]),
  ('p29b.c.gsched', 'p29b', true, array['ilai']::text[]),
  ('p29b.c.ganttok', 'p29b', true, array['ilai']::text[]),
  ('p29b.c.updated', 'p29b', true, array['ilai']::text[]),
  ('p29b.done', 'p29b', true, array['ilai']::text[]),
  ('p29b.@part', 'p29b', true, array['ilai']::text[]),
  ('p17b.brollq', 'p17b', true, array['eli']::text[]),
  ('p22.missing', 'p22', true, array['@editor']::text[]),
  ('p27.fixed', 'p27', true, array['@editor']::text[]),
  ('p16.photographer', 'p16', true, array['eli']::text[]),
  ('p16.read', 'p16', true, array['eli']::text[]),
  ('p18b.files', 'p18b', true, array['eli']::text[]),
  ('p19b.notes', 'p19b', true, array['eli']::text[]),
  ('p05.access', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.logo', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.colors', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.photos', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.videos', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.menu', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p04.ended', 'p04', false, array['amit', 'lior', 'ofir', 'shiel']::text[]),
  ('p05.vault', 'p05', false, array['amit', 'irit', 'lior', 'ofir', 'shiel']::text[]),
  ('p25.@qafixed', 'p25', true, array['@editor']::text[]),
  ('p23.@qafixed', 'p23', false, array['ilai']::text[]),
  ('p07.@qafixed', 'p07', false, array['ilai']::text[])
on conflict (key) do update set proc = excluded.proc, round = excluded.round, persons = excluded.persons;
update private.protocol_writers set persons = '{}'::text[] where key <> all (array['@office', '@editors', 'p04.address', 'p04.phone', 'p04.services', 'p04.audiences', 'p04.advantages', 'p04.goals', 'p04.offers', 'p04.content', 'p04.graphics', 'p04.campaigns', 'p04.special', 'p04.saved', 'p04.@claim', 'p04.@part', 'p05.got', 'p05.newlogo', 'p05.@claim', 'p05.@wait', 'p05.@part', 'p06.ok', 'p06.@claim', 'p06.@part', 'p07.made', 'p07.@wait', 'p07.@part', 'p07b.posted', 'p07b.@part', 'p08.ok', 'p08.@claim', 'p08.@part', 'p09.file', 'p09.@part', 'p17b.drive', 'p17b.gear', 'p17b.broll', 'p17b.@part', 'p18b.order', 'p18b.quality', 'p18b.numbered', 'p18b.@part', 'p19b.folders', 'p19b.checked', 'p19b.handed', 'p19b.@part', 'p22.check.footage', 'p22.check.scripts', 'p22.self.spelling', 'p22.self.sound', 'p22.self.exposure', 'p22.@wait', 'p22.@pause', 'p22.@part', 'p23.made', 'p23.@wait', 'p23.@part', 'p23b.posted', 'p23b.@part', 'p24.folder', 'p24.drive', 'p24.notify', 'p24.@wait', 'p24.@part', 'p27.fixes', 'p27.final', 'p27.toilai', 'p27.@wait', 'p27.@pause', 'p27.@part', 'p28.auto', 'p28.@part', 'p29b.c.vsched', 'p29b.c.gsched', 'p29b.c.ganttok', 'p29b.c.updated', 'p29b.done', 'p29b.@part', 'p17b.brollq', 'p22.missing', 'p27.fixed', 'p16.photographer', 'p16.read', 'p18b.files', 'p19b.notes', 'p05.access', 'p05.logo', 'p05.colors', 'p05.photos', 'p05.videos', 'p05.menu', 'p04.ended', 'p05.vault', 'p25.@qafixed', 'p23.@qafixed', 'p07.@qafixed']::text[]);
-- protocol-writers:end
