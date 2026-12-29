// generated — edit app/ instead. Source: app/shoot-from-calendar.js. Regenerate: node scripts/sync-functions.mjs
// The shoot day from the calendar (the owner, 30.12.2026; docs/ops.md, section 165): "a client shot
// on 24.12 per the calendar shows no shoot day and 'קביעת יום צילום' late. The calendar decides."
// Pure: no DOM, no database (tests/shoot-from-calendar.test.mjs).
//
// ── Where the calendar's shoot days come from ──
// The staff's Google calendars, read every 15 minutes (docs/ops.md, sections 65 and 101): the events
// with a client of ours, in public.calendar_external_events, each with the client it belongs to and
// whether it is a shoot day (kind_guess 'shoot'). The client is known by the card link our own
// invites carry ("כרטיס הלקוח: …client.html?id=<id>", app/gcal-logic.js clientRef), else by the
// client's name in the title, conservatively (all its words; two clients that fit = none).
// public.calendar_shoot_days (20261230300100_calendar_shoot_days.sql) gives the office every
// calendar's shoot days as { client_id, starts_at, all_day } only: no title, no place, no person.
// Until it runs, a person's own calendar rows (the same columns) do. The calendar keeps 7 days back
// and 120 ahead (app/gcal-logic.js WINDOW): an older shoot is no longer there to read.
//
// ── What the client's line says (shootFromCalendar) ──
//   'none'      the calendar has no shoot day of this client
//   'same'      the calendar and the system agree (the client's day, or one of its rounds)
//   'fill'      the system has no shoot day and the calendar has: one click sets it (the office)
//   'conflict'  the system has a day, the calendar another, and the calendar's day is not a later day
//               of the package still to set: both are shown, nothing is written by itself
//   'later'     the client's own day is behind it and a later day of the package is open: the calendar's
//               day is likely that one (the calendar page's suggestion sets it, app/gcal-logic.js)
// with date ('YYYY-MM-DD', Israel), at (the moment to save: the event's start, or 10:00 on a whole
// day), source 'מהיומן', system (the client's own day or null) and days (all the calendar's days).
import { dayKeyIL, dateIL } from './tz.js';
import { roundsOf, isMonthlyRound, parseDate } from './protocol-logic.js';
import { nextShootDay } from './shoot-plan.js';

export const CAL_SOURCE = 'מהיומן';
export const ALL_DAY_HOUR = 10; // a whole-day event is saved at 10:00 in Israel

const dayOf = (v) => { const d = parseDate(v); return d ? dayKeyIL(d) : null; };
const atOf = (row) => {
  if (!row.all_day) return new Date(row.starts_at);
  const [y, m, d] = dayKeyIL(row.starts_at).split('-').map(Number);
  return dateIL(y, m, d, ALL_DAY_HOUR, 0);
};

// public.calendar_shoot_days rows (or calendar_external_events rows) → Map client id → [{ day, at }],
// one per day, by day. Only shoot days of a client; an event answered "לא קשור" is not one.
export function calendarShoots(rows) {
  const out = new Map();
  for (const r of rows || []) {
    if (!r?.client_id || !r.starts_at || Number.isNaN(Date.parse(r.starts_at))) continue;
    if (r.kind_guess !== undefined && r.kind_guess !== 'shoot') continue;
    if (r.dismissed_at) continue;
    const day = dayKeyIL(r.starts_at);
    const list = out.get(r.client_id) || [];
    if (!list.some((x) => x.day === day)) list.push({ day, at: atOf(r) });
    out.set(r.client_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.day.localeCompare(b.day));
  return out;
}

// The days the system holds for the client: its own and its rounds'.
export const systemShootDays = (client) => [client?.shoot_at, ...roundsOf(client || {}).map((r) => r?.shoot_at)].map(dayOf).filter(Boolean);

// One client: see the header. `shoots`: its list from calendarShoots (or undefined).
export function shootFromCalendar(client, shoots, { now = new Date() } = {}) {
  const days = (shoots || []).map((x) => x.day);
  const system = dayOf(client?.shoot_at);
  const base = { source: CAL_SOURCE, system, days };
  if (!client || !days.length) return { ...base, state: 'none', date: null, at: null };
  const held = new Set(systemShootDays(client));
  const same = shoots.find((x) => held.has(x.day));
  if (same) return { ...base, state: 'same', date: same.day, at: same.at };
  // No day in the system: the calendar's first (day 1 of the package; a later one is its next day).
  if (!system) return { ...base, state: 'fill', date: shoots[0].day, at: shoots[0].at };
  // The own day is behind it and a later day of the package is still to set: not a conflict.
  const today = dayKeyIL(now);
  const laterOpen = system < today && (roundsOf(client).some((r) => r && !isMonthlyRound(r) && !r.shoot_at) || !!nextShootDay(client, now));
  const near = [...shoots].sort((a, b) => Math.abs(Date.parse(a.day) - Date.parse(system)) - Math.abs(Date.parse(b.day) - Date.parse(system)))[0];
  if (laterOpen) {
    const after = shoots.find((x) => x.day > system) || near;
    return { ...base, state: 'later', date: after.day, at: after.at };
  }
  return { ...base, state: 'conflict', date: near.day, at: near.at };
}

// For a list of clients (the management table): Map client id → shootFromCalendar(...).
export function shootsFromCalendar(clients, rows, { now = new Date() } = {}) {
  const map = calendarShoots(rows);
  return new Map((clients || []).map((c) => [c.id, shootFromCalendar(c, map.get(c.id), { now })]));
}

// "24.12" (Israel).
export const dayWords = (day) => { const [, m, d] = String(day || '').split('-').map(Number); return m && d ? `${d}.${m}` : ''; };
// The words of the card for a state (null when there is nothing to say).
export function calendarLine(r) {
  if (!r || !r.date) return null;
  if (r.state === 'fill') return `לקבוע את יום הצילום לפי היומן: ${dayWords(r.date)}`;
  if (r.state === 'conflict') return `ביומן יום הצילום הוא ${dayWords(r.date)}, ובמערכת ${dayWords(r.system)}. היומן קובע: לבדוק ולתקן.`;
  return null;
}

// ── Automatic (the owner, 30.12.2026: "כן, תעשה את זה אוטומטי"; replaces section 65's "suggestion,
// never automatic" for shoot days only) ──
// The calendar function (supabase/functions/calendar/google.js) plans after each reading:
//   - only events SURELY of the client: our own invite's card link (gcal-logic `sure`); a name-only
//     match stays the card's button;
//   - not an event answered "לא קשור";
//   - 'fill' sets the day; 'conflict' moves it to the calendar's (the calendar wins), unless the
//     client's own day is behind it and its shoot is marked done (any p19 / p19b mark): never moved;
//   - 'same', 'later', 'none': nothing. A repeat run therefore changes nothing (idempotent);
//   - more than AUTO_CAP changes in one run: none, and the office is told to check (a broken feed).
// The shoot type is kept as it is (a client with none gets the date, and the office picks the type).
export const AUTO_CAP = 10;
export const AUTO_NOTE = 'עודכן לפי היומן';
const SHOT_KEY = /^p19b?\./;
export const shootDone = (checks) => Object.entries(checks || {}).some(([k, r]) => SHOT_KEY.test(k) && r?.state === 'done');

// → { changes: [{ client_id, from (ISO or null), to (ISO), kind: 'set' | 'moved' }], held (the count
// when over the cap, else 0), skipped: [{ client_id, why: 'shot' }] }.
export function autoShootPlan({ clients = [], events = [], checksOf = () => ({}), now = new Date(), cap = AUTO_CAP } = {}) {
  const sure = (events || []).filter((e) => e && e.sure === true && e.kind_guess === 'shoot' && !e.dismissed_at);
  const map = calendarShoots(sure);
  const today = dayKeyIL(now);
  const changes = [];
  const skipped = [];
  for (const c of clients || []) {
    if (!c?.id || !map.has(c.id) || (c.status && !['active', 'ending'].includes(c.status)) || c.archived_at) continue;
    const r = shootFromCalendar(c, map.get(c.id), { now });
    if (r.state === 'fill') changes.push({ client_id: c.id, from: null, to: r.at.toISOString(), kind: 'set' });
    else if (r.state === 'conflict') {
      if (r.system < today && shootDone(checksOf(c))) { skipped.push({ client_id: c.id, why: 'shot' }); continue; }
      changes.push({ client_id: c.id, from: new Date(c.shoot_at).toISOString(), to: r.at.toISOString(), kind: 'moved' });
    }
  }
  if (changes.length > cap) return { changes: [], held: changes.length, skipped };
  return { changes, held: 0, skipped };
}
