// Reading the staff's own Google calendars (the owner's request of 21.10.2026; docs/ops.md,
// section 65), for POST { action: 'google' } of this function (./index.ts), which pg_cron
// sends every 15 minutes (public.google_calendar_tick). For each connected person: fetch
// their secret iCal address (Google's host only, a time limit, a size limit), read it into
// rows (../_shared/app/gcal-logic.js, a copy of app/gcal-logic.js) and hand them to the
// database in one call (public.google_calendar_apply), which also hides what left the feed.
// Plain JavaScript with its database and fetch passed in, so node tests it
// (tests/calendar-google.test.mjs). The address is never logged and never returned; a
// failure is a short code on that person's status.
import { googleIcsUrl, googleRows, MAX_BYTES } from '../_shared/app/gcal-logic.js';
import { autoShootPlan, AUTO_CAP } from '../_shared/app/shoot-from-calendar.js';
// The automatic shoot day is the new system's: off until it opens to all (app/new-system.js).
import { NEW_FOR_ALL } from '../_shared/app/new-system.js';

export const TIMEOUT_MS = 15000;
const fail = (code) => Object.assign(new Error(code), { code });
export const codeOf = (e) => String(e?.code || e?.name || 'error').replace(/[^\w.-]/g, '').slice(0, 60) || 'error';

// The text of one feed, or a thrown short code: bad_url, gone (Google says the address
// is no longer valid: it was reset), http_<status>, timeout, too_big, not_ics.
export async function readFeed(url, { fetch, timeoutMs = TIMEOUT_MS, maxBytes = MAX_BYTES } = {}) {
  if (!googleIcsUrl(url)) throw fail('bad_url');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'text/calendar' }, redirect: 'follow' });
    if ([401, 403, 404, 410].includes(res.status)) throw fail('gone');
    if (!res.ok) throw fail(`http_${res.status}`);
    if (Number(res.headers?.get?.('content-length')) > maxBytes) throw fail('too_big');
    let text = '';
    if (res.body?.getReader) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel().catch(() => {}); throw fail('too_big'); }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } else {
      text = await res.text();
      if (new TextEncoder().encode(text).byteLength > maxBytes) throw fail('too_big');
    }
    if (!/BEGIN:VCALENDAR/.test(text.slice(0, 2000))) throw fail('not_ics');
    return text;
  } catch (e) {
    if (e?.name === 'AbortError' || ctrl.signal.aborted) throw fail('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Every connected person, one after the other. db: { feeds(): [{ email, url }],
// clients(): [{ id, name, business }], apply(email, rows, ok, error) }, and for the automatic
// shoot day (30.12.2026; autoShoot below): dismissed(email), shootClients(ids), shootChecks(ids),
// setShoot(client, from, to), held(count).
// Returns counts only: { people, ok, failed, events[, auto] }.
export async function runGoogle({ db, fetch, now = new Date(), timeoutMs = TIMEOUT_MS, auto = NEW_FOR_ALL } = {}) {
  const feeds = await db.feeds();
  const stats = { people: feeds.length, ok: 0, failed: 0, events: 0 };
  if (!feeds.length) return stats;
  const clients = await db.clients();
  const sure = [];
  for (const f of feeds) {
    try {
      const text = await readFeed(f.url, { fetch, timeoutMs });
      const { rows } = googleRows(text, { clients, now });
      await db.apply(f.email, rows, true, null);
      stats.ok += 1;
      stats.events += rows.length;
      // The shoot days our own invites name (gcal-logic `sure`), less those answered "לא קשור".
      const mine = rows.filter((r) => r.sure && r.kind_guess === 'shoot' && r.client_id);
      // A failed look-up skips this calendar's shoot days for this reading only; the feed itself stays read.
      const no = auto && mine.length && db.setShoot ? await db.dismissed(f.email).catch(() => null) : null;
      if (no) sure.push(...mine.filter((r) => !no.includes(r.uid)));
    } catch (e) {
      stats.failed += 1;
      await db.apply(f.email, null, false, codeOf(e)).catch(() => {});
    }
  }
  // Never fails the reading: before the migration runs, or on any error, nothing is changed.
  if (auto && db.setShoot && sure.length) stats.auto = await autoShoot({ db, events: sure, now }).catch(() => ({ error: true }));
  return stats;
}

// The shoot day from the calendar, by itself (the owner, 30.12.2026; app/shoot-from-calendar.js
// autoShootPlan): the clients those events name, as they are now, and their marks; then each change
// through public.calendar_shoot_apply (only while the client still has the date the plan saw, with
// the note "עודכן לפי היומן" on the date-change history and a row the reminders tell Irit of). Over
// the cap: nothing is changed, public.calendar_shoot_held tells the office to check.
// Returns { planned, applied, held }.
export async function autoShoot({ db, events, now = new Date(), cap = AUTO_CAP }) {
  const ids = [...new Set(events.map((e) => e.client_id))];
  const [clients, checks] = await Promise.all([db.shootClients(ids), db.shootChecks(ids)]);
  const plan = autoShootPlan({ clients, events, checksOf: (c) => checks[c.id] || {}, now, cap });
  if (plan.held) {
    await db.held(plan.held);
    return { planned: plan.held, applied: 0, held: plan.held };
  }
  let applied = 0;
  for (const ch of plan.changes) {
    try {
      if (await db.setShoot(ch.client_id, ch.from, ch.to)) applied += 1;
    } catch { /* that client stays as it was; the next reading tries again */ }
  }
  return { planned: plan.changes.length, applied, held: 0 };
}
