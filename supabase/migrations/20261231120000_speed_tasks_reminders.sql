-- Speed (the owner, 10.12.2026: "למה המערכת קצת איטית"; "כל פעם שאני פותח את לקוחות לוקח לזה זמן").
-- Nothing anyone sees changes; only how fast the database answers.
--   1. public.staff_tasks, "staff read their tasks": the same rule, but who is asking is found once per
--      request ((select …), an init plan) instead of up to four times per row. Measured before: ~480 ms
--      on 262 rows.
--   2. public.reminder_log: an index on (rule, created_at) for the reminders' every-minute read of the
--      shoot-day and makeup rows (rule = any(...) and created_at >= ...). Measured before: ~630 ms a minute.
-- No row changes, nothing is dropped.

alter policy "staff read their tasks" on public.staff_tasks
  using (
    (select public.reminder_person()) is not null
    and (
      assignee = (select public.reminder_person())
      or created_by = (select public.reminder_person())
      or (select public.reminder_person()) = 'owner'
    )
  );

create index if not exists reminder_log_rule_created_idx on public.reminder_log (rule, created_at);
