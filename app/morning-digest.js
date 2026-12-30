// The morning reminder (the owner, 30.12.2026; docs/ops.md, section 166): ONE message per employee at
// 08:30 on each working day, with what is late and what is for today, instead of a message per change.
// Late is the one answer of the "באיחור" tab (app/late-chain.js heldLate: the same items, the same
// number), its age in business days in the owner's words ("עברו 2 ימי עבודה"). On top of their own:
//   - the managers (MORNING.managers) see what is late `managerAfterDays` business days or more at
//     someone else's;
//   - a watcher (MORNING.watchers: Yariv for the editing on time) sees the late work of the processes
//     they answer for, at whoever holds it, from `afterDays`.
// Since this message carries it, the 09:00 reminder of the late ladder and its "באיחור" ring for work that
// became late overnight are not sent (MORNING.foldsNag; app/reminder-rules.js); 14:00 stays.
// Pure: no DOM, no network (tests/morning-digest.test.mjs). app/reminder-engine.js planDigests sends it.
import { PEOPLE, EDIT_TIMING } from './protocol.js';
import { businessDaysBetween } from './protocol-logic.js';
import { lateItems, heldLate, countsLate, LATE_LADDER } from './late-chain.js';
import { dayKeyIL } from './tz.js';
// No lateness in the new system (the owner, 30.12.2026): the morning says only "להיום" (app/late-view.js).
import { SHOW_LATE } from './late-view.js';

// Each number is a one-line change.
export const MORNING = {
  at: '08:30',
  managerAfterDays: 3,            // business days late before it shows to the managers too
  managers: LATE_LADDER.managers, // who supervises (Ofir and Lior)
  // Who answers for the timing of a domain: the late work of these processes, whoever holds it.
  watchers: { [EDIT_TIMING]: { procs: ['p22', 'p24', 'p27'], afterDays: 1, title: 'עריכה באיחור' } },
  listMax: 4,                     // lines per part; the rest is "ועוד N"
  foldsNag: true,                 // the 09:00 late reminder is this message
};
export const NAG_FOLDED = '09:00'; // the hour of the late ladder this message replaces

// "עבר יום עבודה אחד", "עברו 5 ימי עבודה" (the owner: late is written in words).
export const daysWords = (n) => (n === 1 ? 'עבר יום עבודה אחד' : n > 1 ? `עברו ${n} ימי עבודה` : 'מהיום');
const baseProc = (id) => String(id || '').replace(/^r\d+-/, '');
const nameOf = (p) => PEOPLE[p]?.name || p;
const listed = (lines, max) => (lines.length > max ? [...lines.slice(0, max), `ועוד ${lines.length - max}`] : lines);

// Every late item of the office at `env.now`, once per run (the reminders' own cache: env.lateAll).
export function lateOfEnv(env) {
  return (env.lateAll ||= lateItems({ clients: env.clients, checksOf: env.checksOf, stateOf: env.stateOf, tasks: env.tasks, personOf: env.personOf, now: env.now, meetings: env.ofirMeetings || [] }));
}

// What one person's morning reminder says. `items`: lateItems of the office; `today`: the person's work due
// today ({ client, what }, app/reminder-engine.js personWork); `topics`: the other lines that waited for the
// morning (digestLines of the queued rows). Returns the lines, [] when there is nothing to say.
export function morningLines(person, { items: all = [], today = [], topics = [], now = new Date(), cfg = MORNING } = {}) {
  const items = SHOW_LATE ? all : [];
  const days = (x) => businessDaysBetween(x.dueAt, now);
  const own = heldLate(items, person, now);
  const lines = [];
  if (own.length) {
    lines.push(own.length === 1 ? 'באיחור אצלך:' : `באיחור אצלך (${own.length}):`);
    lines.push(...listed(own.map((x) => `${x.name} · ${x.what} · ${daysWords(days(x))}`), cfg.listMax));
  }
  if (today.length) {
    lines.push(today.length === 1 ? 'להיום:' : `להיום (${today.length}):`);
    lines.push(...listed(today.map((x) => `${x.client} · ${x.what}`), cfg.listMax));
  }
  // What the person answers for at others': the watcher's domain, and the managers' long lateness.
  const seen = new Set(own.map((x) => x.id));
  const watch = cfg.watchers?.[person];
  if (watch) {
    const list = items.filter((x) => countsLate(x, now) && !seen.has(x.id) && x.kind === 'proc' && watch.procs.includes(baseProc(x.procId)) && days(x) >= watch.afterDays);
    list.forEach((x) => seen.add(x.id));
    if (list.length) {
      lines.push(`${watch.title} (${list.length}):`);
      lines.push(...listed(list.map((x) => `${x.holders.map(nameOf).join(', ')}: ${x.name} · ${x.what} · ${daysWords(days(x))}`), cfg.listMax));
    }
  }
  if (cfg.managers.includes(person)) {
    const list = items.filter((x) => countsLate(x, now) && !seen.has(x.id) && !x.holders.includes(person) && days(x) >= cfg.managerAfterDays)
      .sort((a, b) => a.dueAt - b.dueAt);
    if (list.length) {
      lines.push(`באיחור ${cfg.managerAfterDays} ימי עבודה ומעלה אצל הצוות (${list.length}):`);
      lines.push(...listed(list.map((x) => `${x.holders.map(nameOf).join(', ')}: ${x.name} · ${x.what} · ${daysWords(days(x))}`), cfg.listMax));
    }
  }
  return [...lines, ...topics];
}

// The morning's title: the numbers first, so the banner says it.
export function morningTitle(person, { items = [], today = [], now = new Date() } = {}) {
  const late = SHOW_LATE ? heldLate(items, person, now).length : 0;
  const parts = [late ? `${late} באיחור` : null, today.length ? `${today.length} להיום` : null].filter(Boolean);
  return parts.length ? `הבוקר שלך: ${parts.join(', ')}` : 'תקציר בוקר';
}

// Whether a "באיחור" ring at `now` is already the morning's news: late counts from the day after the
// deadline's day (section 162), so on any later day the 08:30 message of that day listed it.
// (Without `now`: whether it became late at the change of day, from its own lateAt.)
export const toldInMorning = (x, now = null, cfg = MORNING) => !!cfg.foldsNag && x.kind !== undefined && !!x.dueAt
  && dayKeyIL(x.dueAt) < dayKeyIL(now || x.lateAt || x.dueAt);
