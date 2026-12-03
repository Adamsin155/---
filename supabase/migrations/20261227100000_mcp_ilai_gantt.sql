-- Claude for Ilai, and the content Gantt from Claude (the owner, 3.12.2026; docs/ops.md, section 156).
--   public.mcp_allowed(), mcp_people(), mcp_set_access()  Ilai may be switched on for Claude (with Lior, Ofir, Irit and the owners).
--   public.mcp_request_gate()  20261223100000_mcp_create_contract.sql as it is, and:
--     - POST/PATCH /client_gantt for whoever edits the Gantt in the app (public.can_edit_gantt());
--     - for Ilai: POST/DELETE /protocol_checks, PATCH /client_tasks, rpc staff_task_done, and the guards'
--       reads (client_scripts, photographer_*): the mcp function lets him mark only his own items and
--       close only his own tasks (supabase/functions/mcp/write-tools.js, ctx.person).
-- Nothing is dropped or deleted; runs again safely.

create or replace function public.mcp_allowed()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() and exists (
    select 1 from public.staff s
    join public.mcp_access a on a.email = s.email
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.person is null or s.person in ('lior', 'ofir', 'irit', 'ilai'))
      and a.enabled);
$$;
-- The owner's card lists Ilai too (off until an owner switches him on).
create or replace function public.mcp_people()
returns table (email text, person text, enabled boolean, last_used timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.email, s.person, coalesce(a.enabled, false),
    (select max(u.at) from public.mcp_usage u where u.email = s.email and u.code = 'ok')
  from public.staff s
  left join public.mcp_access a on a.email = s.email
  where private.is_owner() and (s.person is null or s.person in ('lior', 'ofir', 'irit', 'ilai'))
  order by s.person nulls first, s.email;
$$;

-- The owner's switch for Claude (the team page): Ilai is one of its people too.
create or replace function public.mcp_set_access(p_email text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  who text := lower(coalesce(p_email, ''));
begin
  if not private.is_owner() or coalesce(auth.jwt() ->> 'client_id', '') <> '' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_enabled is null or not exists (
    select 1 from public.staff s where s.email = who and (s.person is null or s.person in ('lior', 'ofir', 'irit', 'ilai'))
  ) then
    raise exception 'not one of the people of this switch' using errcode = '22023';
  end if;
  insert into public.mcp_access (email, enabled, updated_by, updated_at)
  values (who, p_enabled, lower(coalesce(auth.jwt() ->> 'email', '')), now())
  on conflict (email) do update set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end $$;

create or replace function public.mcp_request_gate() returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  claims text := current_setting('request.jwt.claims', true);
  client text;
  method text;
  path text;
  sent text;
  owner boolean := false;
begin
  -- Everyone but a connected app. Nothing above or on this line can raise.
  if claims is null or position('client_id' in claims) = 0 then
    return;
  end if;
  begin
    client := claims::jsonb ->> 'client_id';
    sent := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-mcp-gate';
  exception when others then
    client := coalesce(client, '');
    sent := null;
  end;
  if coalesce(client, '') = '' then
    return;
  end if;
  method := coalesce(current_setting('request.method', true), '');
  path := coalesce(current_setting('request.path', true), '');
  if sent is not null
    and sent = (select g.key from private.mcp_gate g where g.id) then
    -- Everyone switched on (the owners, Lior, Ofir): the read tools and who-is-asking.
    if (method in ('GET', 'HEAD') and path in (
          '/clients', '/client_tasks', '/staff_tasks', '/protocol_checks', '/editor_progress', '/editor_progress_month',
          '/client_gantt', '/deal_requests', '/quotes', '/client_files'))
      or (method = 'POST' and path in (
          '/rpc/is_office', '/rpc/my_person', '/rpc/mcp_allowed', '/rpc/sees_money', '/rpc/sees_income',
          '/rpc/can_edit_quotes')) then
      return;
    end if;
    -- An owner: what the write tools use, and nothing else.
    if ((method in ('GET', 'HEAD') and path in ('/client_scripts', '/photographer_months', '/photographer_changes', '/staff_notes'))
        or (method = 'POST' and path in ('/protocol_checks', '/staff_notes', '/system_requests'))
        or (method = 'PATCH' and path in ('/clients', '/client_tasks', '/deal_requests'))
        or (method = 'DELETE' and path in ('/protocol_checks'))
        or (method = 'POST' and path in (
          '/rpc/staff_task_create', '/rpc/staff_task_create_brief', '/rpc/staff_task_done', '/rpc/staff_task_cancel', '/rpc/staff_note_delete',
          '/rpc/date_change_note', '/rpc/photographer_taken', '/rpc/photographer_taken_by', '/rpc/clients_private', '/rpc/clients_contact',
          '/rpc/deal_take'))) then
      -- Anything odd in the token (a sub that is not a uuid) is a no, never another error.
      begin
        owner := coalesce(private.is_owner(), false);
      exception when others then
        owner := false;
      end;
      if owner then
        return;
      end if;
    end if;
    -- The content Gantt's editors (3.12.2026): its rows, by the table's own policy (can_edit_gantt).
    if method in ('POST', 'PATCH') and path = '/client_gantt' then
      begin
        if coalesce(public.can_edit_gantt(), false) then
          return;
        end if;
      exception when others then
        null;
      end;
    end if;
    -- Ilai (3.12.2026): his protocol items and his tasks (the mcp function limits them to his own).
    if (method in ('GET', 'HEAD') and path in ('/client_scripts', '/photographer_months', '/photographer_changes'))
        or (method in ('POST', 'DELETE') and path = '/protocol_checks')
        or (method = 'PATCH' and path = '/client_tasks')
        or (method = 'POST' and path = '/rpc/staff_task_done') then
      begin
        if public.my_person() = 'ilai' then
          return;
        end if;
      exception when others then
        null;
      end;
    end if;
  end if;
  raise exception 'not available to a connected app' using errcode = '42501';
end $$;
grant execute on function public.mcp_request_gate() to public;
notify pgrst, 'reload config';
