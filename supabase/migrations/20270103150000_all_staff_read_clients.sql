-- Every member of staff reads every client's card (the owner, 31.12.2026; docs/ops.md, section 175).
-- NOT RUN. Run only after "מאשר להריץ את ה-SQL" (CLAUDE.md).
--
-- Until now a client row is read by the office (public.is_office(): the owner, Irit, Lior, Ofir, Ilai, Amit,
-- Shiel, Nadia, Anna, Omer) or by whoever it is "theirs" (private.my_clients(): an editor's assigned clients,
-- a task given by the office, Nirel's star days, Eli's shoot window). Yariv, Eli, Nirel, Stav and Amos see
-- only theirs (Stav and Amos none).
--
-- What this adds: ONE permissive SELECT policy per table, for whoever private.reads_all_clients() says:
-- every signed-in member of staff (public.is_staff()) except Natali's makeup artist (tal) and the
-- bookkeeper (gal), whose one screen shows nothing of the clients (sections 133, 137), and whoever left
-- (noam: her staff row was removed; should a row of hers come back, it still opens nothing).
--   public.clients            the row (the columns already granted to authenticated: no phone, no notes,
--                              no closed_reason, no contact_email, no company_id; those stay revoked /
--                              behind public.clients_private(), which is the office's only)
--   public.protocol_checks    the protocol's marks (the card's state)
--   public.process_marks, public.process_evidence, public.process_proposals, public.client_complaints
--                              the management table's rows ("ניהול תהליכים"), so each table is whole
--
-- What it does NOT change:
--   - no write: no insert, update or delete policy is touched (permissive SELECT only);
--   - the vault (public.client_access, its log, public.can_use_vault(), reveal functions): unchanged;
--   - money: public.quotes, public.client_payments, the payouts tables: unchanged;
--   - private.my_clients(), public.is_office(), public.can_see_client(): unchanged, so every
--     "mine" rule (tasks, reminders, the vault of an assigned client, the landing link) stays as it is;
--   - an archived client stays hidden (the restrictive policy "archived clients are hidden").
--
-- CAREFUL, the live system too: RLS answers both systems. Screens that listed "what the database lets me
-- read" will list every active client for Yariv, Eli, Nirel, Stav and Amos after this runs (e.g. "הלקוחות
-- שלי", the calendar, Stav's "המשימות שלי" in v17). Their item rules still pick their own work, but check
-- Eli's and Nirel's pages before running, or run at the switch (NEW_FOR_ALL).
-- Every statement can run again safely.

create or replace function private.reads_all_clients() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff() and coalesce(public.my_person(), '') not in ('tal', 'gal', 'noam');
$$;
revoke execute on function private.reads_all_clients() from public, anon;
grant execute on function private.reads_all_clients() to authenticated;

drop policy if exists "staff read every client" on public.clients;
create policy "staff read every client" on public.clients
  for select to authenticated
  using ((select private.reads_all_clients()));

drop policy if exists "staff read every client" on public.protocol_checks;
create policy "staff read every client" on public.protocol_checks
  for select to authenticated
  using ((select private.reads_all_clients()));

do $$
declare t text;
begin
  foreach t in array array['process_marks', 'process_evidence', 'process_proposals', 'client_complaints'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists %I on public.%I', 'staff read every client', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.reads_all_clients()))', 'staff read every client', t);
  end loop;
end $$;
