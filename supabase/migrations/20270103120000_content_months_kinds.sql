-- "תכנים מול החוזה" with videos and graphics apart (the owner, 30.12.2026; docs/ops.md, section 165).
-- public.content_months counts videos and graphics together, so a client with 6 graphics and no
-- video showed "6 מתוך 12". This adds public.content_months_kinds: the same count, rules and rights
-- (20261221100000_content_months.sql: Metricool's rows of the counted kinds, one content once, the
-- first month), with one row per client, month and kind:
--   kind 'video'    a video or the monthly photographer's
--   kind 'graphic'  a graphic
-- A client with content only outside the range gets one row with a null month and a null kind.
-- The old function stays as it is (the pages fall back to it until this runs). SECURITY INVOKER.
-- The file only adds, and can run again safely (tests/sql/content-months.test.mjs).

create or replace function public.content_months_kinds(p_from text, p_to text, p_client uuid default null)
returns table (client_id uuid, first_month text, month text, kind text, posted integer, planned integer)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select g.id, g.client_id, g.day, g.time_il, g.kind, g.state,
           case when coalesce(cardinality(g.mc_networks), 0) = 0 then array['#' || g.id::text] else g.mc_networks end as nets
      from public.client_gantt g
     where g.mc_post_id is not null
       and g.kind in ('video', 'graphic', 'monthly')
       and (p_client is null or g.client_id = p_client)
  ),
  firsts as (
    select b.client_id, to_char(min(b.day), 'YYYY-MM') as first_month from base b group by b.client_id
  ),
  inrange as (
    select b.* from base b
     where to_char(b.day, 'YYYY-MM') between p_from and p_to
       and b.state in ('posted', 'scheduled')
  ),
  per_net as (
    select r.client_id, r.day, r.time_il, r.kind, n.net,
           count(*) filter (where r.state = 'posted') as c_posted,
           count(*) as c_planned
      from inrange r cross join lateral unnest(r.nets) as n(net)
     group by r.client_id, r.day, r.time_il, r.kind, n.net
  ),
  per_content as (
    select p.client_id, p.day, case when p.kind = 'graphic' then 'graphic' else 'video' end as kind,
           max(p.c_posted) as posted, max(p.c_planned) as planned
      from per_net p
     group by p.client_id, p.day, p.time_il, p.kind
  ),
  per_month as (
    select c.client_id, to_char(c.day, 'YYYY-MM') as month, c.kind, sum(c.posted)::integer as posted, sum(c.planned)::integer as planned
      from per_content c
     group by c.client_id, to_char(c.day, 'YYYY-MM'), c.kind
  )
  select f.client_id, f.first_month, m.month, m.kind, coalesce(m.posted, 0) as posted, coalesce(m.planned, 0) as planned
    from firsts f left join per_month m on m.client_id = f.client_id
   order by f.client_id, m.month, m.kind;
$$;
revoke execute on function public.content_months_kinds(text, text, uuid) from public, anon;
grant execute on function public.content_months_kinds(text, text, uuid) to authenticated, service_role;
