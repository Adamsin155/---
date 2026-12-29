-- The management table ("טבלת ניהול", the owner, 30.12.2026; docs/ops.md, section 164): a mark per client
-- and step, the automatic evidence beside it (access, campaign, the month's videos, the last talk), the
-- proposals from WhatsApp that wait for a person, and the clients' complaints with every change kept.
--   - append-only: no delete policy anywhere, and the latest row per key is the current value (history = rows);
--   - who wrote it is the database's: by_email from the token, and source 'claude' whenever the token is a
--     connected app's (Ofir's Claude, through the mcp function), so the screen says "קלוד, בשם אופיר";
--   - update_id (unique) makes a repeat of the same update do nothing;
--   - read: the office, or whoever sees the client (as protocol_checks); archived clients hidden;
--   - write: marks and complaints by the office (the owners, the managers and the office staff); evidence
--     and proposals by the owners and the managers; a proposal is decided only in the app, never by a
--     connected app (the gate does not open it, and the trigger refuses it);
--   - public.mcp_request_gate(): 20261229100000_client_docs.sql as it is, and these tables and
--     public.access_status_overview() (the logins' status, never a user name) for the owners and the managers.
-- Only adds tables, policies, triggers and replaces the gate. Runs again safely.

-- ── Who wrote it ────────────────────────────
-- A connected app's token carries client_id (supabase/functions/mcp/handler.js asks for it).
create or replace function private.via_connector() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(auth.jwt() ->> 'client_id', ''), '') <> '';
$$;
revoke execute on function private.via_connector() from public, anon;
grant execute on function private.via_connector() to authenticated, service_role;
-- No person's token at all: the service role (a scheduled job) or the database itself.
create or replace function private.process_service() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'role', '') in ('service_role', '');
$$;
revoke execute on function private.process_service() from public, anon;
grant execute on function private.process_service() to authenticated, service_role;

-- A person's write: their own email and 'manual', or 'claude' through a connected app. The service role
-- (a scheduled job) keeps what it sent ('auto').
create or replace function private.process_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.process_service() then
    new.source := coalesce(new.source, 'auto');
    new.by_email := lower(coalesce(new.by_email, ''));
  else
    new.by_email := lower(coalesce(auth.jwt() ->> 'email', ''));
    new.source := case when private.via_connector() then 'claude' else 'manual' end;
  end if;
  new.at := now();
  return new;
end $$;
revoke execute on function private.process_stamp() from public, anon, authenticated;

-- ── 1. The marks ────────────────────────────
create table if not exists public.process_marks (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  step text not null check (step in ('pkg.videos', 'pkg.graphics', 'pkg.shootdays', 'pkg.campaign', 'pkg.contract', 'pkg.influencers', 'pkg.extras', 'sales.paid', 'sales.charcall', 'char.done', 'char.access', 'sched.date', 'sched.cmd', 'setup.gfx', 'setup.pages', 'setup.metricool', 'scripts.written', 'scripts.zoom', 'scripts.ok', 'shoot.confirm', 'shoot.done', 'edit.edited', 'edit.sent', 'edit.approved', 'ops.gantt', 'ops.scheduled', 'ops.campaign', 'ops.talk', 'complaints', 'keep.upgrade')),
  state text not null check (state in ('none', 'work', 'done', 'stuck', 'missing', 'na')),
  done_on date,
  note text check (note is null or char_length(note) <= 500),
  link text check (link is null or (char_length(link) <= 500 and link ~ '^https://')),
  source text not null default 'manual' check (source in ('manual', 'claude', 'auto')),
  by_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  at timestamptz not null default now(),
  update_id text unique check (update_id is null or char_length(update_id) between 1 and 120),
  -- "תקוע" says why.
  constraint process_marks_stuck_note check (state <> 'stuck' or char_length(btrim(coalesce(note, ''))) > 0)
);
create index if not exists process_marks_client_step_idx on public.process_marks (client_id, step, at desc);
create index if not exists process_marks_at_idx on public.process_marks (at desc);
drop trigger if exists process_marks_stamp on public.process_marks;
create trigger process_marks_stamp before insert on public.process_marks
for each row execute function private.process_stamp();

-- ── 2. The automatic evidence (beside the marks, never over them) ──
create table if not exists public.process_evidence (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('access', 'campaign', 'month', 'last_talk')),
  value jsonb not null check (jsonb_typeof(value) = 'object' and pg_column_size(value) <= 8000),
  checked_at date not null default current_date,
  source text not null default 'auto' check (source in ('manual', 'claude', 'auto')),
  by_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  at timestamptz not null default now(),
  update_id text unique check (update_id is null or char_length(update_id) between 1 and 160)
);
create index if not exists process_evidence_client_kind_idx on public.process_evidence (client_id, kind, at desc);
drop trigger if exists process_evidence_stamp on public.process_evidence;
create trigger process_evidence_stamp before insert on public.process_evidence
for each row execute function private.process_stamp();

-- ── 3. Proposals from WhatsApp: wait for a person in the app ──
create table if not exists public.process_proposals (
  id text primary key check (char_length(id) between 1 and 120),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('דגש', 'אישור סרטונים', 'אישור תסריטים', 'בקשה')),
  text varchar(160) not null check (char_length(btrim(text)) > 0),
  on_date date,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  decided_by text,
  decided_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'claude', 'auto')),
  created_by text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  at timestamptz not null default now()
);
create index if not exists process_proposals_status_idx on public.process_proposals (status, at desc);
create index if not exists process_proposals_client_idx on public.process_proposals (client_id, at desc);

-- A new proposal waits; a decision is a person's in the app (never a connected app's), once, and
-- touches nothing but the decision.
create or replace function private.process_proposal_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  service boolean := private.process_service();
begin
  if tg_op = 'INSERT' then
    new.status := 'waiting';
    new.decided_by := null;
    new.decided_at := null;
    new.at := now();
    if service then
      new.source := coalesce(new.source, 'auto');
      new.created_by := lower(coalesce(new.created_by, ''));
    else
      new.created_by := lower(coalesce(auth.jwt() ->> 'email', ''));
      new.source := case when private.via_connector() then 'claude' else 'manual' end;
    end if;
    return new;
  end if;
  if private.via_connector() then
    raise exception 'a proposal is decided in the app' using errcode = '42501';
  end if;
  if old.status <> 'waiting' or new.status not in ('approved', 'rejected')
     or new.id <> old.id or new.client_id <> old.client_id or new.kind <> old.kind or new.text <> old.text
     or new.on_date is distinct from old.on_date or new.created_by <> old.created_by or new.at <> old.at or new.source <> old.source then
    raise exception 'only a waiting proposal is approved or rejected' using errcode = '22023';
  end if;
  new.decided_by := lower(coalesce(auth.jwt() ->> 'email', ''));
  new.decided_at := now();
  return new;
end $$;
revoke execute on function private.process_proposal_guard() from public, anon, authenticated;
drop trigger if exists process_proposals_guard on public.process_proposals;
create trigger process_proposals_guard before insert or update on public.process_proposals
for each row execute function private.process_proposal_guard();

-- ── 4. The clients' complaints ("תלונות לקוח"), never deleted, every change kept ──
create table if not exists public.client_complaints (
  id text primary key check (char_length(id) between 1 and 120),
  client_id uuid not null references public.clients (id) on delete cascade,
  on_date date not null default current_date,
  about text check (about is null or char_length(about) <= 80),
  said varchar(160),
  status text not null default 'open' check (status in ('open', 'check', 'handled')),
  handler text check (handler is null or char_length(handler) <= 60),
  what varchar(160),
  level smallint check (level is null or level between 0 and 4),
  source text not null default 'manual' check (source in ('manual', 'claude', 'auto')),
  created_by text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  at timestamptz not null default now(),
  -- The last change's own id (the log keeps it unique: a repeat of the same change is refused whole).
  update_id text check (update_id is null or char_length(update_id) between 1 and 160),
  updated_by text,
  updated_at timestamptz
);
create index if not exists client_complaints_client_idx on public.client_complaints (client_id, on_date desc);
create index if not exists client_complaints_status_idx on public.client_complaints (status, on_date desc);

create table if not exists public.client_complaints_log (
  id bigserial primary key,
  complaint_id text not null references public.client_complaints (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  action text not null check (action in ('create', 'update')),
  row jsonb not null,
  source text not null check (source in ('manual', 'claude', 'auto')),
  by_email text not null,
  at timestamptz not null default now(),
  update_id text unique
);
create index if not exists client_complaints_log_idx on public.client_complaints_log (complaint_id, at desc);

-- Who and when are the database's; the id, the client and the creation stay as they were.
create or replace function private.client_complaint_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  service boolean := private.process_service();
  who text := case when service then lower(coalesce(new.updated_by, new.created_by, '')) else lower(coalesce(auth.jwt() ->> 'email', '')) end;
  src text := case when service then coalesce(new.source, 'auto') when private.via_connector() then 'claude' else 'manual' end;
begin
  if tg_op = 'INSERT' then
    new.created_by := who;
    new.source := src;
    new.at := now();
    new.updated_by := null;
    new.updated_at := null;
  else
    if new.id <> old.id or new.client_id <> old.client_id or new.created_by <> old.created_by or new.at <> old.at then
      raise exception 'a complaint keeps its id, client and creation' using errcode = '22023';
    end if;
    new.source := src;
    new.updated_by := who;
    new.updated_at := now();
    -- Claude sends a new update id with every change: the last change's again is a repeat. A change in
    -- the app sends none, and carries none (not the last change's).
    if new.update_id is not null and new.update_id = old.update_id and src = 'claude' then
      raise exception 'this update was already recorded' using errcode = '23505';
    elsif new.update_id is not distinct from old.update_id then
      new.update_id := null;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.client_complaint_stamp() from public, anon, authenticated;
drop trigger if exists client_complaints_stamp on public.client_complaints;
create trigger client_complaints_stamp before insert or update on public.client_complaints
for each row execute function private.client_complaint_stamp();

create or replace function private.client_complaint_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.client_complaints_log (complaint_id, client_id, action, row, source, by_email, update_id)
  values (new.id, new.client_id, case when tg_op = 'INSERT' then 'create' else 'update' end, to_jsonb(new) - 'update_id', new.source,
    coalesce(new.updated_by, new.created_by), coalesce(new.update_id, case when tg_op = 'INSERT' then 'create:' || new.id end));
  return null;
end $$;
revoke execute on function private.client_complaint_log() from public, anon, authenticated;
drop trigger if exists client_complaints_log on public.client_complaints;
create trigger client_complaints_log after insert or update on public.client_complaints
for each row execute function private.client_complaint_log();

-- ── 5. Row level security ───────────────────
alter table public.process_marks enable row level security;
alter table public.process_evidence enable row level security;
alter table public.process_proposals enable row level security;
alter table public.client_complaints enable row level security;
alter table public.client_complaints_log enable row level security;

do $$
declare t text;
begin
  foreach t in array array['process_marks', 'process_evidence', 'process_proposals', 'client_complaints', 'client_complaints_log'] loop
    execute format('drop policy if exists %I on public.%I', 'read of visible clients', t);
    execute format('create policy %I on public.%I for select to authenticated '
      || 'using ((select public.is_office()) or client_id in (select private.my_clients()))', 'read of visible clients', t);
    -- An archived client is hidden everywhere (20261003140000_manager_features.sql).
    execute format('drop policy if exists %I on public.%I', 'archived clients are hidden', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated '
      || 'using (client_id not in (select private.archived_client_ids())) '
      || 'with check (client_id not in (select private.archived_client_ids()))', 'archived clients are hidden', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

drop policy if exists "office marks steps" on public.process_marks;
create policy "office marks steps" on public.process_marks
  for insert to authenticated with check ((select public.is_office()));
grant insert on public.process_marks to authenticated;

drop policy if exists "managers add evidence" on public.process_evidence;
create policy "managers add evidence" on public.process_evidence
  for insert to authenticated with check ((select public.is_manager()));
grant insert on public.process_evidence to authenticated;

drop policy if exists "managers add proposals" on public.process_proposals;
create policy "managers add proposals" on public.process_proposals
  for insert to authenticated with check ((select public.is_manager()));
drop policy if exists "managers decide proposals" on public.process_proposals;
create policy "managers decide proposals" on public.process_proposals
  for update to authenticated using ((select public.is_manager()) and status = 'waiting') with check ((select public.is_manager()));
grant insert, update (status) on public.process_proposals to authenticated;

drop policy if exists "office adds complaints" on public.client_complaints;
create policy "office adds complaints" on public.client_complaints
  for insert to authenticated with check ((select public.is_office()));
drop policy if exists "office changes complaints" on public.client_complaints;
create policy "office changes complaints" on public.client_complaints
  for update to authenticated using ((select public.is_office())) with check ((select public.is_office()));
grant insert, update (on_date, about, said, status, handler, what, level, update_id) on public.client_complaints to authenticated;
-- The log is the trigger's alone: read only.

grant usage, select on sequence public.process_marks_id_seq, public.process_evidence_id_seq to authenticated;

-- ── 6. The connected app's gate ─────────────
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
    -- "נספח" / "הסכם סיום" from Claude (6.12.2026): whoever builds contracts (the mcp function lists the
    -- tool for canBuildQuote; the function itself asks is_office()).
    if method = 'POST' and path = '/rpc/create_client_doc' then
      begin
        if coalesce(public.is_office(), false) then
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
    -- The management table from Claude (30.12.2026, docs/ops.md, section 164): the owners and the
    -- managers read its tables and the logins' status (never a user name), and add marks, evidence,
    -- proposals and complaints, and change a complaint. No delete, and no proposal is decided here.
    if (method in ('GET', 'HEAD') and path in ('/process_marks', '/process_evidence', '/process_proposals', '/client_complaints', '/client_complaints_log'))
        or (method = 'POST' and path in ('/process_marks', '/process_evidence', '/process_proposals', '/client_complaints', '/rpc/access_status_overview'))
        or (method = 'PATCH' and path = '/client_complaints') then
      begin
        if coalesce(public.is_manager(), false) then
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

notify pgrst, 'reload schema';
notify pgrst, 'reload config';
