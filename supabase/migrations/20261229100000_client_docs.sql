-- "נספח להסכם" and "הסכם סיום התקשרות" (the owner, 6.12.2026; docs/ops.md, section 158; app/side-doc.js):
-- documents signed by a client next to the contract, in a table of their own. A signed one never opens a
-- client, counts as income or asks for a signature reminder (all of these read public.quotes only).
--   public.client_docs              one document; its model is frozen at creation and hashed
--   public.create_client_doc(...)   the office makes one (is_office()): its number from the contracts'
--                                   own series (AST-2026-0xxx, as the old system), its client from the card
--   public.cancel_client_doc(id)    the office takes one back before it is signed
--   public.get_client_doc(token)    the client's page (q.html#d=…), as get_quote
--   public.sign_client_doc(...)     the client signs, as sign_quote (consent, name, a PNG, IP, the hashes)
-- Also: the office's free words for "הכנה עם AI" may be 6,000 characters (contract_ai_runs.deal_text;
-- a WhatsApp thread pasted whole).
-- Nothing is dropped or deleted; runs again safely.

create table if not exists public.client_docs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  kind text not null check (kind in ('addendum', 'termination')),
  number text not null unique,
  parent_quote_id uuid references public.quotes (id),
  model jsonb not null,
  doc_hash text not null,
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'sent' check (status in ('sent', 'signed', 'cancelled')),
  created_at timestamptz not null default now(),
  created_by_email text,
  first_viewed_at timestamptz,
  signed_at timestamptz,
  signer_name text,
  signature_png text,
  consent_text text,
  signer_ip text,
  signer_user_agent text,
  signature_hash text,
  cancelled_at timestamptz,
  constraint client_docs_model_size check (octet_length(model::text) <= 60000)
);
create index if not exists client_docs_client_idx on public.client_docs (client_id, created_at desc);

alter table public.client_docs enable row level security;
drop policy if exists client_docs_office_read on public.client_docs;
create policy client_docs_office_read on public.client_docs for select to authenticated using (public.is_office());
-- Writes only through the functions below.
revoke all on table public.client_docs from anon, authenticated;
grant select on table public.client_docs to authenticated;

create or replace function public.client_doc_consent(p_model jsonb) returns text
language sql immutable set search_path = '' as $$
  select 'קראתי ואני מאשר/ת את '
    || case p_model ->> 'kind' when 'termination' then 'הסכם סיום ההתקשרות' else 'הנספח להסכם' end
    || ' ' || coalesce(p_model ->> 'number', '')
    || coalesce(' להסכם ההתקשרות ' || nullif(p_model -> 'parent' ->> 'number', ''), '')
    || ', הבנתי את תנאיו ואני מסכים/ה להם. אני מצהיר/ה שאני מוסמך/ת לחתום בשם '
    || coalesce(nullif(p_model -> 'client' ->> 'company', ''), nullif(p_model -> 'client' ->> 'name', ''), 'הלקוח')
    || coalesce(', ח.פ ' || nullif(p_model -> 'client' ->> 'companyId', ''), '')
    || ' ולחייב אותו.';
$$;
revoke all on function public.client_doc_consent(jsonb) from public, anon, authenticated;

-- The office makes a document. p_model: app/side-doc.js sideDocModel (its client is taken from the card
-- here, its parent from the contract given). Returns { id, number, token }.
create or replace function public.create_client_doc(p_client uuid, p_kind text, p_parent uuid, p_model jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  q public.quotes;
  v_number text;
  v_model jsonb;
  v_now timestamptz := now();
  d public.client_docs;
begin
  if not public.is_office() then
    raise exception 'not staff: documents are prepared by the office' using errcode = '42501';
  end if;
  if p_kind not in ('addendum', 'termination') then raise exception 'unknown kind' using errcode = '22023'; end if;
  select * into c from public.clients where id = p_client;
  if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_model) <> 'object' or jsonb_typeof(p_model -> 'clauses') <> 'array'
     or jsonb_array_length(p_model -> 'clauses') = 0 or jsonb_array_length(p_model -> 'clauses') > 14
     or jsonb_typeof(coalesce(p_model -> 'recitals', '[]'::jsonb)) <> 'array'
     or octet_length(p_model::text) > 50000 then
    raise exception 'invalid document' using errcode = '22023';
  end if;
  if p_parent is not null then
    select * into q from public.quotes where id = p_parent and status = 'signed';
    if not found then raise exception 'contract not found' using errcode = 'P0002'; end if;
  elsif c.quote_id is not null then
    -- None given: the agreement the client was opened from, when it was signed in the system.
    select * into q from public.quotes where id = c.quote_id and status = 'signed';
    if found then p_parent := q.id; end if;
  end if;
  v_number := 'AST-' || to_char(v_now at time zone 'Asia/Jerusalem', 'YYYY') || '-' || lpad(nextval('public.quote_number_seq')::text, 4, '0');
  v_model := jsonb_build_object(
    'version', 1,
    'kind', p_kind,
    'docTitle', case p_kind when 'termination' then 'הסכם סיום התקשרות' else 'נספח להסכם ההתקשרות' end,
    'number', v_number,
    'createdAt', v_now,
    'provider', p_model -> 'provider',
    'client', jsonb_build_object(
      'name', coalesce(btrim(c.name), ''),
      'company', coalesce(nullif(btrim(c.invoice_name), ''), btrim(c.business), ''),
      'companyId', coalesce(btrim(c.company_id), ''),
      'address', coalesce(btrim(c.address), '')),
    'parent', case when p_parent is null then null else jsonb_build_object('number', q.number, 'signedAt', q.signed_at) end,
    'recitals', coalesce(p_model -> 'recitals', '[]'::jsonb),
    'clauses', p_model -> 'clauses');
  insert into public.client_docs (client_id, kind, number, parent_quote_id, model, doc_hash, created_at, created_by_email)
  values (p_client, p_kind, v_number, p_parent, v_model, encode(extensions.digest(v_model::text, 'sha256'), 'hex'), v_now,
          nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  returning * into d;
  return jsonb_build_object('id', d.id, 'number', d.number, 'token', d.token);
end $$;
revoke all on function public.create_client_doc(uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.create_client_doc(uuid, text, uuid, jsonb) to authenticated;

create or replace function public.cancel_client_doc(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_office() then raise exception 'not staff' using errcode = '42501'; end if;
  update public.client_docs set status = 'cancelled', cancelled_at = now() where id = p_id and status = 'sent';
  return found;
end $$;
revoke all on function public.cancel_client_doc(uuid) from public, anon;
grant execute on function public.cancel_client_doc(uuid) to authenticated;

create or replace function public.get_client_doc(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.client_docs;
begin
  select * into d from public.client_docs where token = p_token;
  if not found or d.status = 'cancelled' then return null; end if;
  if d.status = 'sent' and d.first_viewed_at is null and not public.is_staff() then
    update public.client_docs set first_viewed_at = now() where id = d.id;
  end if;
  return jsonb_build_object(
    'kind', 'side', 'number', d.number, 'createdAt', d.created_at, 'model', d.model, 'docHash', d.doc_hash,
    'status', d.status, 'expired', false, 'expiresAt', null,
    'consentText', coalesce(d.consent_text, public.client_doc_consent(d.model)),
    'signerName', d.signer_name, 'signedAt', d.signed_at, 'signaturePng', d.signature_png, 'signatureHash', d.signature_hash);
end $$;
revoke all on function public.get_client_doc(uuid) from public;
grant execute on function public.get_client_doc(uuid) to anon, authenticated;

create or replace function public.sign_client_doc(p_token uuid, p_name text, p_signature text, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_docs;
  headers json := nullif(current_setting('request.headers', true), '')::json;
  v_name text := btrim(coalesce(p_name, ''));
  v_png bytea;
  v_ip text;
  v_now timestamptz := now();
  v_consent text;
begin
  if public.is_staff() then raise exception 'staff cannot sign on behalf of a client' using errcode = '42501'; end if;
  if p_consent is distinct from true then raise exception 'consent required' using errcode = '22023'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then raise exception 'invalid signer name' using errcode = '22023'; end if;
  if p_signature is null or char_length(p_signature) > 200000
     or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid signature' using errcode = '22023';
  end if;
  select * into d from public.client_docs where token = p_token for update;
  if not found or d.status = 'cancelled' then raise exception 'quote not found' using errcode = 'P0002'; end if;
  if d.status = 'signed' then raise exception 'quote already signed' using errcode = '23505'; end if;
  v_png := decode(substr(p_signature, 23), 'base64');
  if substr(v_png, 1, 8) <> '\x89504e470d0a1a0a'::bytea then raise exception 'invalid signature' using errcode = '22023'; end if;
  v_ip := coalesce(nullif(headers ->> 'cf-connecting-ip', ''), nullif(headers ->> 'x-real-ip', ''),
    nullif(btrim(reverse(split_part(reverse(coalesce(headers ->> 'x-forwarded-for', '')), ',', 1))), ''));
  v_consent := public.client_doc_consent(d.model);
  update public.client_docs set
    status = 'signed', signer_name = v_name, signature_png = p_signature, signed_at = v_now, consent_text = v_consent,
    signer_ip = left(v_ip, 64), signer_user_agent = left(coalesce(headers ->> 'user-agent', ''), 400),
    signature_hash = encode(extensions.digest(d.doc_hash || '|' || v_name || '|'
      || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || v_consent || '|' || p_signature, 'sha256'), 'hex')
  where id = d.id;
  -- The page draws what it gets back (as sign_quote).
  return public.get_client_doc(p_token);
end $$;
revoke all on function public.sign_client_doc(uuid, text, text, boolean) from public;
grant execute on function public.sign_client_doc(uuid, text, text, boolean) to anon, authenticated;

-- The office's words for "הכנה עם AI": up to 6,000 characters (a WhatsApp thread pasted whole).
alter table public.contract_ai_runs drop constraint if exists contract_ai_runs_text_check;
alter table public.contract_ai_runs add constraint contract_ai_runs_text_check check (char_length(deal_text) between 1 and 6000);

-- The connected app's gate (as 20261227100000_mcp_ilai_gantt.sql, and create_client_doc for the office).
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
  end if;
  raise exception 'not available to a connected app' using errcode = '42501';
end $$;

notify pgrst, 'reload schema';
