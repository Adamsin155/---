// Lateness hidden (the owner, 30.12.2026; app/late-off.js) until the business-day rules go live:
// Since docs/ops.md section 167 the switch belongs to the live system: these tests read app/live/.
//   1  a passed deadline is an open item of today, never 'overdue', and nothing is a late item;
//   2  no lateness notification: no step marked `overdue` (lateOwn, lateNag, the managers' copies,
//      the fast ladder's late rings) and no hourly "ממתין ללקוח" ring (WAITING_RING);
//   3  the owners' 19:00 summary has only "of today, not done", and is not sent when that is empty.
// With SHOW_LATE / WAITING_RING true these tests skip: the older test files cover that behaviour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOW_LATE, WAITING_RING } from '../app/live/late-off.js';
import { computeReminders, planDigests, buildEnv } from '../app/live/reminder-engine.js';
import { WAIT_NAG } from '../app/live/reminder-rules.js';
import { lateItems } from '../app/live/late-chain.js';
import { daySummary, headline, EMPTY_DAY } from '../app/live/day-summary.js';
import { PROCESSES, PROTOCOL_VERSION } from '../app/live/protocol.js';
import { IMPORT_NOTE, clientState } from '../app/live/protocol-logic.js';
import { importKeys } from '../app/live/client-open.js';
import { dateIL } from '../app/tz.js';

const SKIP = SHOW_LATE && 'lateness is shown (SHOW_LATE true)';
const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi, 0);
const STAFF = [
  { email: 'owner@x', person: null }, { email: 'irit@x', person: 'irit' }, { email: 'lior@x', person: 'lior' },
  { email: 'ofir@x', person: 'ofir' }, { email: 'ilai@x', person: 'ilai' }, { email: 'nirel@x', person: 'nirel' },
];
const world = () => ({ clients: [], checks: {}, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], subscriptions: [], staff: STAFF, deals: [] });
let seq = 0;
const mark = (w, c, key, at, note = null, by = 'x@x', state = 'done') => { (w.checks[c.id] ||= {})[key] = { client_id: c.id, item_key: key, state, note, at: at.toISOString(), by_email: by }; };
const itemsOf = (id) => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional).map((i) => i.key);
// A client right after its characterization (Monday 5.10.2026 12:00): the clocks of 5–10 run.
function afterMeeting(w, o = {}) {
  seq += 1;
  const c = {
    id: `c${seq}`, name: o.name || 'אלפא', status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true, protocol_version: PROTOCOL_VERSION,
    rounds: [], contract_end: '2027-12-31', deal_at: IL(2026, 9, 1, 10).toISOString(), created_by_email: 'irit@x', char_at: IL(2026, 10, 5, 10).toISOString(), ...o,
  };
  w.clients.push(c);
  for (const k of importKeys('char')) mark(w, c, k, IL(2026, 9, 1, 9), IMPORT_NOTE);
  for (const k of itemsOf('p04')) mark(w, c, k, IL(2026, 10, 5, 12));
  return c;
}
const stateAt = (w, c, now) => clientState(c, w.checks[c.id] || {}, now);
const lateAt = (w, now) => lateItems({ clients: w.clients, checksOf: (c) => w.checks[c.id] || {}, stateOf: (c) => stateAt(w, c, now), tasks: w.tasks, now });
// Every reminder of a stretch of time, minute by minute, as the tick would send them.
function walk(w, from, to) {
  const log = [];
  const rows = [];
  for (let t = new Date(from); t <= to; t = new Date(t.getTime() + 6e4)) {
    for (const r of computeReminders({ ...w, now: t, log })) { log.push({ key: r.key }); rows.push(r); }
  }
  return rows;
}

test('1. a passed deadline is an open item of today: no "overdue", no late item, no late count', { skip: SKIP }, () => {
  const w = world();
  const c = afterMeeting(w);
  // The next day: the meeting day's clocks (5, 7, 8, 9…) all passed.
  const now = IL(2026, 10, 6, 15);
  const st = stateAt(w, c, now);
  assert.equal(st.overdue, 0);
  assert.deepEqual(st.states.filter((s) => s.status === 'overdue' || s.late), []);
  const passed = st.states.filter((s) => !s.complete && !s.wait && s.dueAt && s.dueAt < now && !s.proc.recurring);
  assert.ok(passed.length > 0, 'the scenario has passed deadlines');
  assert.ok(passed.some((s) => s.status === 'today'), 'a passed deadline is "today"');
  assert.deepEqual(lateAt(w, now), []);
  // A task whose day passed is not late either.
  w.tasks.push({ id: 't1', client_id: c.id, owner: 'irit', title: 'משימה', due_on: '2026-10-05', done_at: null });
  assert.deepEqual(lateAt(w, now), []);
});

test('2. no lateness notification: no step marked overdue, no lateOwn / lateNag / late, no late wording', { skip: SKIP }, () => {
  const w = world();
  const c = afterMeeting(w);
  w.tasks.push({ id: 't1', client_id: c.id, owner: 'irit', title: 'משימה', due_on: '2026-10-05', done_at: null, created_by_email: 'lior@x' });
  const rows = walk(w, IL(2026, 10, 6, 8, 0), IL(2026, 10, 6, 19, 30));
  assert.deepEqual(rows.filter((r) => r.overdue).map((r) => r.key), []);
  assert.deepEqual(rows.filter((r) => ['lateOwn', 'lateNag', 'late', 'fast'].includes(r.rule) && /באיחור/.test(r.title)).map((r) => r.key), []);
  assert.deepEqual(rows.filter((r) => /באיחור/.test(`${r.title} ${r.body}`)).map((r) => r.title), []);
});

test('2. "ממתין ללקוח" does not ring every hour while WAITING_RING is off; the wait itself stays', { skip: WAITING_RING && 'the ring is on (WAITING_RING true)' }, () => {
  const w = world();
  const c = afterMeeting(w);
  mark(w, c, 'p07.wait', IL(2026, 10, 6, 10, 15), JSON.stringify({ reason: 'לוגו', recheck: '2026-10-07' }), 'ilai@x');
  const rows = walk(w, IL(2026, 10, 6, 10, 0), IL(2026, 10, 6, 18, 0));
  assert.deepEqual(rows.filter((r) => r.rule === WAIT_NAG), []);
  assert.equal(stateAt(w, c, IL(2026, 10, 6, 12)).states.find((s) => s.proc.id === 'p07').status, 'client');
});

test('3. the 19:00 summary: only what was due today; nothing open from today → nothing sent', { skip: SKIP }, () => {
  const w = world();
  const c = afterMeeting(w);
  const now = IL(2026, 10, 6, 19, 0);
  const stateOf = (x) => stateAt(w, x, now);
  const sum = daySummary({ clients: w.clients, checksOf: (x) => w.checks[x.id] || {}, stateOf, tasks: w.tasks, now });
  assert.equal(sum.totals.late, 0);
  assert.deepEqual(sum.items.filter((x) => x.kind === 'late'), []);
  // What was due yesterday is not "of today".
  assert.ok(sum.items.every((x) => x.taskId || stateOf(c).states.find((s) => s.proc.id === x.procId)?.dueAt >= IL(2026, 10, 6)));
  assert.doesNotMatch(headline(sum), /איחור/);
  assert.doesNotMatch(EMPTY_DAY, /איחור/);
  // An empty day (no open item due today, nothing on the board): the owners get no 19:00 push.
  const empty = world();
  const env = buildEnv({ ...empty, now });
  const out = planDigests({ env, now, log: [], active: new Set() });
  assert.deepEqual(out.filter((d) => d.key && d.key.startsWith('digest:eod:')), []);
  // A task due today and still open: the summary goes out, with it and no late line.
  empty.clients.push({ ...c, id: 'cz' });
  empty.checks.cz = w.checks[c.id];
  empty.tasks.push({ id: 't2', client_id: 'cz', owner: 'irit', title: 'משימה של היום', due_on: '2026-10-06', done_at: null });
  const env2 = buildEnv({ ...empty, now });
  const eod = planDigests({ env: env2, now, log: [], active: new Set() }).filter((d) => d.key && d.key.startsWith('digest:eod:'));
  assert.equal(eod.length, 1);
  assert.doesNotMatch(eod[0].body, /באיחור/);
});
