-- One-time charges in a contract (the owner, 6.12.2026; docs/ops.md, section 157): Ofir's
-- "40,000 חד פעמי בהעברה מראש" and "3 סטוריז 6,000 לסטורי" (app/pricing.js custom.once,
-- totals.onceNet / onceGross). The sentence the signer approves said only the monthly price, so a
-- contract paid once would read "0 ₪ לחודש". Now:
--   no one-time charge      the very same words as before (every document made until now);
--   paid once only          "... והתמורה: X ₪ + מע״מ בתשלום חד פעמי (Y ₪ כולל מע״מ), עבור N חודשים ..."
--   monthly and one-time    the monthly words, and "ובנוסף תשלום חד פעמי של X ₪ + מע״מ (Y ₪ כולל מע״מ)".
-- Nothing is dropped or deleted; runs again safely.

create or replace function public.consent_text_for(p_model jsonb) returns text
language sql immutable set search_path = '' as $$
  select 'קראתי ואני מאשר/ת את '
    || case when p_model ->> 'docType' = 'agreement' then 'הסכם ההתקשרות' else 'הצעת המחיר' end
    || ' ' || coalesce(p_model ->> 'number', '')
    || ', כולל תנאי ההסכם והתמורה: '
    || case
         when coalesce((p_model -> 'totals' ->> 'onceNet')::bigint, 0) > 0
              and coalesce((p_model -> 'totals' ->> 'monthlyNet')::bigint, 0) = 0 then
           public.format_ils((p_model -> 'totals' ->> 'onceNet')::bigint)
           || ' + מע״מ בתשלום חד פעמי (' || public.format_ils((p_model -> 'totals' ->> 'onceGross')::bigint)
           || ' כולל מע״מ), עבור '
         else
           public.format_ils((p_model -> 'totals' ->> 'monthlyNet')::bigint)
           || ' לחודש + מע״מ (' || public.format_ils((p_model -> 'totals' ->> 'monthlyGross')::bigint)
           || ' כולל מע״מ)'
           || case when coalesce((p_model -> 'totals' ->> 'onceNet')::bigint, 0) > 0 then
                ' ובנוסף תשלום חד פעמי של ' || public.format_ils((p_model -> 'totals' ->> 'onceNet')::bigint)
                || ' + מע״מ (' || public.format_ils((p_model -> 'totals' ->> 'onceGross')::bigint) || ' כולל מע״מ)'
              else '' end
           || ', בהתחייבות ל־'
       end
    || coalesce(p_model ->> 'termMonths', '12')
    || ' חודשים (סה״כ ' || public.format_ils((p_model -> 'totals' ->> 'termGross')::bigint)
    || ' כולל מע״מ). אני מצהיר/ה שאני מוסמך/ת לחתום על ההסכם בשם '
    || coalesce(nullif(p_model -> 'client' ->> 'company', ''), nullif(p_model -> 'client' ->> 'name', ''), 'הלקוח')
    || coalesce(', ח.פ ' || nullif(p_model -> 'client' ->> 'companyId', ''), '')
    || ' ולחייב אותו.';
$$;
revoke all on function public.consent_text_for(jsonb) from public, anon, authenticated;
