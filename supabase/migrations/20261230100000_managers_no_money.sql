-- Nadia and Anna: managers in everything except money (the owner, 8.12.2026; docs/ops.md, section 160).
-- Each function below is today's live definition with 'nadia', 'anna' added to its list of the office
-- or of the managers, and nothing else changed. What stays as it is, on purpose:
--   public.sees_income(), public.sees_money(), public.sees_quote_money(), private.can_read_client_payments():
--     no income, no amounts in the list of sent quotes, no client payments;
--   the deals of the field sales (deal_take, deal_hand_over), the Claude connector (mcp_*), the owners' actions.
-- The protocol's writers ('@office') follow app/protocol.js in 20261230100001_protocol_writers_managers.sql.
-- Only replaces functions; no row is changed or deleted. Runs again safely.

CREATE OR REPLACE FUNCTION private.landing_link_clients(p_person text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id from public.clients c
  where c.landing and c.status in ('active', 'ending')
    and (p_person in ('irit', 'lior', 'ofir', 'ilai', 'eli', 'nadia', 'anna')
      or c.editor = p_person or c.editor2 = p_person
      or exists (select 1 from jsonb_array_elements(coalesce(c.rounds, '[]'::jsonb)) r where r ->> 'editor' = p_person or r ->> 'editor2' = p_person)
      or (p_person = 'nirel' and private.is_star_day(c.shoot_type)));
$function$
;

CREATE OR REPLACE FUNCTION private.progress_office()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_owner() or coalesce(public.my_person(), '') in ('irit', 'lior', 'ofir', 'nadia', 'anna');
$function$
;

CREATE OR REPLACE FUNCTION private.task_gives_access(p_created_by text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(p_created_by, ''))
      and s.person is not null and s.person not in ('irit', 'lior', 'ofir', 'ilai', 'amit', 'shiel', 'nadia', 'anna'));
$function$
;

CREATE OR REPLACE FUNCTION public.can_ask_questions()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_connect_metricool()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('ilai', 'ofir', 'amit', 'irit', 'lior', 'nadia', 'anna')));
$function$
;

CREATE OR REPLACE FUNCTION public.can_edit_gantt()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('ilai', 'irit', 'ofir', 'lior', 'nadia', 'anna')
        or (s.person = 'amit' and coalesce(current_setting('astrateg.mc_connect', true), '') = '1')));
$function$
;

CREATE OR REPLACE FUNCTION public.can_give_staff_tasks()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public.reminder_person() in ('owner', 'irit', 'lior', 'ofir', 'nadia', 'anna'), false);
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_access_links()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'amit', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_availability()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public.reminder_person() in ('owner', 'irit', 'lior', 'ofir', 'nadia', 'anna'), false);
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_client_files()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'nadia', 'anna')));
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_scripts()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('lior', 'irit', 'ofir', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_status_links()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_message_clients()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_read_availability(p_person text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.reminder_person() in ('owner', 'irit', 'lior', 'ofir', 'nadia', 'anna')
    or (public.reminder_person() = p_person and p_person = any (public.photographer_people())), false);
$function$
;

CREATE OR REPLACE FUNCTION public.can_write_staff_notes()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public.reminder_person() in ('owner', 'irit', 'lior', 'ofir', 'nadia', 'anna'), false);
$function$
;

CREATE OR REPLACE FUNCTION public.is_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'ofir', 'lior', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_office()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_staff() and exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('irit', 'lior', 'ofir', 'ilai', 'amit', 'shiel', 'nadia', 'anna'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.landing_set_editor(p_client uuid, p_editor text DEFAULT NULL::text, p_round integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me text;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_who text;
  v_landing boolean;
  v_status text;
  v_type text;
  v_rounds jsonb;
  v_round jsonb;
  v_pre text := '';
  v_prev_at timestamptz;
  v_prev_by text;
  v_prev_set boolean := false;
  v_took boolean;
  k text;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  me := public.my_person();
  if not (private.is_owner() or coalesce(me, '') in ('irit', 'lior', 'ofir', 'nadia', 'anna')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_client is null or not public.can_see_client(p_client) then raise exception 'not allowed' using errcode = '42501'; end if;

  select c.landing, c.status, c.shoot_type, coalesce(c.rounds, '[]'::jsonb)
    into v_landing, v_status, v_type, v_rounds
  from public.clients c where c.id = p_client for update;
  if not found then raise exception 'client not found' using errcode = '22023'; end if;
  if not v_landing then raise exception 'not in landing: this client is already active' using errcode = 'P0001'; end if;
  if v_status is null or v_status not in ('active', 'ending') then raise exception 'not in work' using errcode = 'P0001'; end if;

  -- The shoot: the client's own (round null), or an extra round that exists.
  if p_round is not null then
    if jsonb_typeof(v_rounds) = 'array' then
      select r into v_round from jsonb_array_elements(v_rounds) as t(r)
      where jsonb_typeof(r) = 'object' and r ->> 'n' = p_round::text limit 1;
    end if;
    if v_round is null or p_round < 2 then raise exception 'no such round' using errcode = '22023'; end if;
    v_pre := 'r' || p_round || '.';
    v_type := coalesce(nullif(v_round ->> 'shoot_type', ''), v_type);
  end if;

  if p_editor is not null and p_editor not in ('nadia', 'yariv', 'anna', 'nirel') then
    raise exception 'editor not allowed for this shoot' using errcode = '22023';
  end if;

  -- A real assignment, or imported history: not this function's to change.
  if exists (select 1 from public.protocol_checks x where x.client_id = p_client and x.item_key = v_pre || 'p22a.assigned') then
    raise exception 'already assigned: the editor is changed through Ofir' using errcode = 'P0001';
  end if;

  -- What this function wrote last time carries the same moment and the same hand as the
  -- answer "שויך" (one call, one transaction): that is how its own answers are told apart.
  select m.at, m.by_email, m.choice = 'done' into v_prev_at, v_prev_by, v_prev_set
  from public.client_landing_marks m where m.client_id = p_client and m.item_key = v_pre || 'p22a.assigned';
  v_prev_set := coalesce(v_prev_set, false);
  v_who := coalesce(me, 'owner');

  if p_editor is null then
    if not v_prev_set then
      return jsonb_build_object('editor', null, 'round', p_round, 'changed', false);
    end if;
    update public.client_landing_marks m set choice = 'open', person = v_who, by_email = v_email, at = now()
    where m.client_id = p_client and (
      m.item_key in (v_pre || 'p22a.load', v_pre || 'p22a.assigned')
      or (m.item_key in (v_pre || 'p22a.irit', v_pre || 'p22a.drive') and m.at = v_prev_at and m.by_email = v_prev_by));
  else
    insert into public.client_landing_marks as m (client_id, item_key, choice, person, by_email, at)
    values (p_client, v_pre || 'p22a.load', 'done', v_who, v_email, now()),
           (p_client, v_pre || 'p22a.assigned', 'done', v_who, v_email, now())
    on conflict (client_id, item_key) do update
      set choice = 'done', person = excluded.person, by_email = excluded.by_email, at = excluded.at;
    -- What closes with an assignment (app/qa.js saveAssign): Irit's check, and Lior's drive
    -- once he took it back, as the dialog closes them: unless somebody already answered
    -- "כבר בוצע" or "לא רלוונטי" (an answer "עדיין פתוח" is closed, as a real assignment would).
    v_took := exists (select 1 from public.protocol_checks x where x.client_id = p_client and x.item_key = v_pre || 'p19.took' and x.state in ('done', 'na'))
      or exists (select 1 from public.client_landing_marks x where x.client_id = p_client and x.item_key = v_pre || 'p19.took' and x.choice in ('done', 'na'));
    foreach k in array case when v_took then array[v_pre || 'p22a.irit', v_pre || 'p22a.drive'] else array[v_pre || 'p22a.irit'] end loop
      continue when exists (select 1 from public.protocol_checks x where x.client_id = p_client and x.item_key = k);
      insert into public.client_landing_marks as m (client_id, item_key, choice, person, by_email, at)
      values (p_client, k, 'done', v_who, v_email, now())
      on conflict (client_id, item_key) do update
        set choice = 'done', person = excluded.person, by_email = excluded.by_email, at = excluded.at
        where m.choice = 'open' or (m.at = v_prev_at and m.by_email = v_prev_by);
    end loop;
  end if;

  -- The editor of that shoot, where the assignment dialog writes it.
  if p_round is null then
    update public.clients c set editor = p_editor where c.id = p_client;
  else
    update public.clients c set rounds = (
      select jsonb_agg(case when jsonb_typeof(r) = 'object' and r ->> 'n' = p_round::text
        then jsonb_set(r, '{editor}', coalesce(to_jsonb(p_editor), 'null'::jsonb)) else r end order by i)
      from jsonb_array_elements(v_rounds) with ordinality as t(r, i))
    where c.id = p_client;
  end if;
  return jsonb_build_object('editor', p_editor, 'round', p_round, 'changed', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.staff_request_fix(p_client uuid, p_key text, p_note text)
 RETURNS client_tasks
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me text := public.reminder_person();
  c public.clients;
  it jsonb;
  v_note text := btrim(coalesce(p_note, ''));
  v_task uuid;
  t public.client_tasks;
begin
  if me is null or me not in ('owner', 'irit', 'lior', 'ofir', 'nadia', 'anna') then raise exception 'not allowed' using errcode = '42501'; end if;
  if char_length(v_note) < 2 then raise exception 'note required' using errcode = '22023'; end if;
  if char_length(v_note) > 4000 then raise exception 'note too long' using errcode = '22023'; end if;
  select * into c from public.clients where id = p_client for update;
  if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
  if c.status not in ('active', 'ending') then raise exception 'the client is not active' using errcode = '22023'; end if;
  select x.value into it from jsonb_array_elements(private.status_items(c.id)) as x where x.value ->> 'key' = p_key;
  if it is null or it ->> 'state' <> 'waiting' then
    raise exception 'not awaiting approval' using errcode = '22023';
  end if;
  v_task := private.client_fix_open(c.id, p_key, it, v_note, 'office', me, null);
  select * into t from public.client_tasks where id = v_task;
  return t;
end $function$
;
