// The calendar's shoot days, read for the client card and the management table (30.12.2026;
// app/shoot-from-calendar.js reads the rows; docs/ops.md, section 165).
//   loadCalendarShoots(clientId = null) → rows { client_id, starts_at, all_day } of every staff
//   calendar (public.calendar_shoot_days, the office only), or, until that migration runs, the
//   person's own calendar rows; null when neither can be read (the line is then not shown).
import { supabase } from './supa.js';

export async function loadCalendarShoots(clientId = null) {
  try {
    const all = await supabase.rpc('calendar_shoot_days', { p_client: clientId });
    if (!all.error) return all.data || [];
    let q = supabase.from('calendar_external_events').select('client_id, starts_at, all_day, kind_guess, dismissed_at')
      .eq('kind_guess', 'shoot').is('gone_at', null).not('client_id', 'is', null).limit(2000);
    if (clientId) q = q.eq('client_id', clientId);
    const own = await q;
    return own.error ? null : own.data || [];
  } catch { return null; }
}
