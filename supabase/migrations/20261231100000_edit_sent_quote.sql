-- Editing a contract or a price offer that was sent and is not signed yet, on the same link (the owner,
-- 8-9.12.2026: "חוזה שנשלח ועדיין לא נחתם אפשר לערוך, והקישור נשאר אותו קישור"; docs/ops.md, section 160).
-- A signed one is never edited: the client signed its words (quotes_freeze_model refuses it anyway).
--   1. public.quote_edit(...): for service_role only. The create-quote function calls it after it checked
--      the caller (the office, who can read that quote) and rebuilt the model with the pricing engine, as
--      it does for a new quote. The same quote: the same id, number, date and token (the client's link);
--      a new version (version + 1), a new hash, the signing window from now. Refused when the quote is
--      signed or cancelled, or when it changed since the editor opened it (p_expected_hash). A contract
--      of the old manager's approval (before 29.10.2026) is corrected the same way (as quote_revise).
--   2. The history (public.quote_versions): the version that was sent is kept as it was (its model and
--      hash, who made it and when; logged once, before its first edit), and every edit after it, with
--      who edited and when (note 'נערך אחרי השליחה').
--   3. Signing what the client read: public.sign_quote(..., p_doc_hash) signs only when the hash of the
--      version on the client's screen is still the quote's; otherwise 'quote changed' and the page loads
--      the new version. The old sign_quote (five arguments, a page loaded before this) still signs a
--      quote that was never edited after it was sent, and refuses one that was.
-- Only adds and replaces; every statement can run again safely. Tested in tests/sql/edit-sent-quote.test.mjs.

-- ── 1. The edit ─────────────────────────────
create or replace function public.quote_edit(
  p_id uuid, p_model jsonb, p_client_name text, p_monthly_gross integer, p_term_gross integer,
  p_exceptions jsonb, p_by_email text, p_expected_hash text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  v_exc boolean := private.quote_is_exceptional(p_model);
  v_hours int := nullif(p_model ->> 'validHours', '')::int;
  v_now timestamptz := now();
  v_expires timestamptz;
  v_by text := lower(nullif(btrim(coalesce(p_by_email, '')), ''));
begin
  select * into q from public.quotes where id = p_id for update;
  if not found or q.status = 'cancelled' then
    raise exception 'quote not found' using errcode = 'P0002';
  end if;
  if q.status = 'signed' then
    raise exception 'quote already signed' using errcode = '23505';
  end if;
  if q.status <> 'sent' then
    raise exception 'quote not found' using errcode = 'P0002';
  end if;
  if p_expected_hash is not null and p_expected_hash is distinct from q.doc_hash then
    raise exception 'quote changed' using errcode = '40001';
  end if;
  -- The version that was sent, as it was, once: the first edit keeps it.
  if not exists (select 1 from public.quote_versions v where v.quote_id = q.id and v.version = q.version) then
    insert into public.quote_versions (quote_id, version, event, at, by_email, approval, exceptions, model, doc_hash)
    values (q.id, q.version, 'submitted', q.created_at, lower(nullif(q.created_by_email, '')), q.approval, q.exceptions, q.model, q.doc_hash);
  end if;
  v_expires := case when v_hours is null then null else v_now + make_interval(hours => v_hours) end;
  perform set_config('astrateg.quote_flow', 'on', true);
  update public.quotes set
    model = (p_model - 'validUntil')
      || jsonb_build_object('number', q.number, 'createdAt', q.created_at)
      || case when v_expires is null then '{}'::jsonb else jsonb_build_object('validUntil', v_expires) end,
    client_name = p_client_name,
    monthly_gross_agorot = p_monthly_gross,
    term_gross_agorot = p_term_gross,
    exceptions = case when v_exc then p_exceptions end,
    approval = 'none',
    approval_by_email = null, approval_by = null, approval_at = null, approval_note = null,
    version = q.version + 1,
    submitted_at = null,
    submitted_by_email = v_by,
    -- A link the client already opened stays "נצפה"; one a manager held never opened.
    first_viewed_at = case when q.approval = 'none' then q.first_viewed_at end,
    expires_at = v_expires
  where id = q.id;
  update public.quotes set doc_hash = encode(extensions.digest(model::text, 'sha256'), 'hex') where id = q.id
  returning * into q;
  perform set_config('astrateg.quote_flow', '', true);
  perform private.quote_log(q, 'revised', v_by, null, 'נערך אחרי השליחה');
  return jsonb_build_object('id', q.id, 'number', q.number, 'created_at', q.created_at, 'approval', q.approval,
    'version', q.version, 'token', q.token, 'doc_hash', q.doc_hash, 'expires_at', q.expires_at);
end $$;
revoke all on function public.quote_edit(uuid, jsonb, text, integer, integer, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.quote_edit(uuid, jsonb, text, integer, integer, jsonb, text, text) to service_role;

-- ── 2. Signing: the version the client read ──
-- As public.sign_quote of 20261118100000_no_manager_approval.sql, with the hash of what the client's page
-- shows (null: not checked, for the old page below).
create or replace function private.sign_quote_as_read(
  p_token uuid, p_name text, p_signature text, p_consent boolean, p_whatsapp boolean, p_doc_hash text, p_old_page boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes;
  headers json := nullif(current_setting('request.headers', true), '')::json;
  v_name text := btrim(coalesce(p_name, ''));
  v_png bytea;
  v_ip text;
  v_now timestamptz := now();
begin
  if public.is_staff() then
    raise exception 'staff cannot sign on behalf of a client' using errcode = '42501';
  end if;
  if p_consent is distinct from true then
    raise exception 'consent required' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid signer name' using errcode = '22023';
  end if;
  if p_signature is null
     or char_length(p_signature) > 200000
     or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid signature' using errcode = '22023';
  end if;

  select * into q from public.quotes where token = p_token for update;
  -- Not approved by a manager before 29.10.2026: to the client it does not exist.
  if not found or q.status = 'cancelled' or q.approval = 'rejected' then
    raise exception 'quote not found' using errcode = 'P0002';
  end if;
  if q.status = 'signed' then
    raise exception 'quote already signed' using errcode = '23505';
  end if;
  -- The page shows another version than the quote's now: it loads the new one first.
  if p_doc_hash is not null and p_doc_hash is distinct from q.doc_hash then
    raise exception 'quote changed' using errcode = '40001';
  end if;
  -- A page from before this change cannot say what it shows: not for a quote edited after it was sent.
  if p_old_page and exists (select 1 from public.quote_versions v
      where v.quote_id = q.id and v.event = 'revised' and v.note = 'נערך אחרי השליחה') then
    raise exception 'quote changed' using errcode = '40001';
  end if;
  if q.expires_at is not null and v_now > q.expires_at then
    raise exception 'quote expired' using errcode = '22023';
  end if;

  v_png := decode(substr(p_signature, 23), 'base64');
  if substr(v_png, 1, 8) <> '\x89504e470d0a1a0a'::bytea then
    raise exception 'invalid signature' using errcode = '22023';
  end if;

  v_ip := coalesce(
    nullif(headers ->> 'cf-connecting-ip', ''),
    nullif(headers ->> 'x-real-ip', ''),
    nullif(btrim(reverse(split_part(reverse(coalesce(headers ->> 'x-forwarded-for', '')), ',', 1))), '')
  );

  update public.quotes set
    status = 'signed',
    signer_name = v_name,
    signature_png = p_signature,
    signed_at = v_now,
    consent_text = public.consent_text_for(q.model),
    signer_ip = left(v_ip, 64),
    signer_user_agent = left(coalesce(headers ->> 'user-agent', ''), 400),
    signature_hash = encode(extensions.digest(
      q.doc_hash || '|' || v_name || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
      || '|' || public.consent_text_for(q.model) || '|' || p_signature, 'sha256'), 'hex')
  where id = q.id;

  insert into public.client_consents (quote_id, kind, given, wording, version, phone, ip, user_agent, at)
  values (q.id, 'whatsapp', coalesce(p_whatsapp, false), private.whatsapp_consent_text(), 'whatsapp-v1-2026-09-30',
    nullif(left(btrim(coalesce(q.model -> 'client' ->> 'phone', '')), 40), ''), left(v_ip, 64),
    left(coalesce(headers ->> 'user-agent', ''), 400), v_now)
  on conflict (quote_id, kind) do nothing;

  return public.get_quote(p_token);
end $$;
revoke all on function private.sign_quote_as_read(uuid, text, text, boolean, boolean, text, boolean) from public, anon, authenticated;

-- The client's page from now on: with the hash of the version it shows (get_quote's docHash).
create or replace function public.sign_quote(
  p_token uuid, p_name text, p_signature text, p_consent boolean, p_whatsapp boolean, p_doc_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_doc_hash is null or p_doc_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'quote changed' using errcode = '40001';
  end if;
  return private.sign_quote_as_read(p_token, p_name, p_signature, p_consent, p_whatsapp, p_doc_hash, false);
end $$;
revoke all on function public.sign_quote(uuid, text, text, boolean, boolean, text) from public;
grant execute on function public.sign_quote(uuid, text, text, boolean, boolean, text) to anon, authenticated;

-- A page loaded before this change (five arguments): as before, except for a quote edited after it was sent.
create or replace function public.sign_quote(
  p_token uuid, p_name text, p_signature text, p_consent boolean, p_whatsapp boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.sign_quote_as_read(p_token, p_name, p_signature, p_consent, p_whatsapp, null, true);
end $$;
revoke all on function public.sign_quote(uuid, text, text, boolean, boolean) from public;
grant execute on function public.sign_quote(uuid, text, text, boolean, boolean) to anon, authenticated;
