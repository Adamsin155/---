// The new system without lateness (the owner, 30.12.2026; app/late-view.js SHOW_LATE=false):
// these tests read the NEW tree (app/), what the owner sees, and the server once NEW_FOR_ALL is on.
//   1  a passed deadline is an open item of today, never 'overdue', and nothing is a late item;
//   2  no lateness notification (no step marked `overdue`, no "באיחור" in any title or body);
//   3  the morning message has no late part ("באיחור אצלך", the managers' part, the title's number);
//   4  "טבלת ניהול": totals.late = 0, no domain or step in 'late', no "באיחור" filter, no "היעד היה";
//   5  the client's health has no red and no reason that is only time passing; no "לקוח תקוע" in the pass.
// With SHOW_LATE true these tests skip: tests/late-rules.test.mjs and the rest cover that behaviour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOW_LATE, WAITING_RING } from '../app/late-view.js';
import { computeReminders } from '../app/reminder-engine.js';
import { WAIT_NAG } from '../app/reminder-rules.js';
import { lateItems } from '../app/late-chain.js';
import { morningLines, morningTitle } from '../app/morning-digest.js';
import { processTable, FILTERS } from '../app/process-table.js';
import { clientHealth } from '../app/health.js';
import { stuckOf } from '../app/pass-logic.js';
import { PROCESSES, PROTOCOL_VERSION } from '../app/protocol.js';
import { IMPORT_NOTE, clientState } from '../app/protocol-logic.js';
import { importKeys } from '../app/client-open.js';
import { dateIL } from '../app/tz.js';
import { lateWorld, NOW } from './late-world.mjs';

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
function walk(w, from, to) {
  const log = [];
  const rows = [];
  for (let t = new Date(from); t <= to; t = new Date(t.getTime() + 6e4)) {
    for (const r of computeReminders({ ...w, now: t, log })) { log.push({ key: r.key }); rows.push(r); }
  }
  return rows;
}
// tests/late-world.mjs as the process table takes it.
function lateDb() {
  const db = lateWorld();
  const checks = {};
  for (const r of db.protocol_checks) (checks[r.client_id] ||= {})[r.item_key] = r;
  return { db, checks };
}

test('1. new tree: a passed deadline is "today", nothing overdue, no late item, ten days on', { skip: SKIP }, () => {
  const w = world();
  const c = afterMeeting(w);
  for (const now of [IL(2026, 10, 6, 15), IL(2026, 10, 19, 11)]) {
    const st = stateAt(w, c, now);
    assert.equal(st.overdue, 0);
    assert.deepEqual(st.states.filter((s) => s.status === 'overdue' || s.late).map((s) => s.proc.id), []);
    if (now > IL(2026, 10, 10)) assert.ok(st.states.some((s) => s.status === 'today' && s.dueAt && s.dueAt < now), 'a passed deadline is "today"');
    w.tasks.push({ id: `t${+now}`, client_id: c.id, owner: 'irit', title: 'משימה', due_on: '2026-10-05', done_at: null });
    assert.deepEqual(lateAt(w, now), []);
  }
});

test('2. new tree: no lateness notification and no "באיחור" in what goes out', { skip: SKIP }, () => {
  const w = world();
  const c = afterMeeting(w);
  w.tasks.push({ id: 't1', client_id: c.id, owner: 'irit', title: 'משימה', due_on: '2026-10-05', done_at: null, created_by_email: 'lior@x' });
  const rows = walk(w, IL(2026, 10, 7, 8, 0), IL(2026, 10, 7, 19, 30));
  assert.deepEqual(rows.filter((r) => r.overdue).map((r) => r.key), []);
  assert.deepEqual(rows.filter((r) => /באיחור|איחור/.test(`${r.title} ${r.body}`)).map((r) => r.title), []);
});

test('2. new tree: "ממתין ללקוח" does not ring every hour', { skip: WAITING_RING && 'the ring is on' }, () => {
  const w = world();
  const c = afterMeeting(w);
  mark(w, c, 'p07.wait', IL(2026, 10, 6, 10, 15), JSON.stringify({ reason: 'לוגו', recheck: '2026-10-07' }), 'ilai@x');
  assert.deepEqual(walk(w, IL(2026, 10, 6, 10, 0), IL(2026, 10, 6, 18, 0)).filter((r) => r.rule === WAIT_NAG), []);
});

test('3. new tree: the morning message says only "להיום", even when given late items', { skip: SKIP }, () => {
  const now = IL(2026, 10, 20, 8, 30);
  const items = [{ id: 'x1', kind: 'proc', procId: 'p22', name: 'לקוח', what: 'עריכה', holders: ['ofir', 'nirel'], dueAt: IL(2026, 10, 1), lateAt: IL(2026, 10, 2) }];
  const today = [{ client: 'לקוח', what: 'משימה' }];
  for (const p of ['ofir', 'lior', 'nirel', 'yariv']) {
    const lines = morningLines(p, { items, today, now });
    assert.doesNotMatch(lines.join('\n'), /איחור/);
    assert.doesNotMatch(morningTitle(p, { items, today, now }), /איחור/);
  }
  assert.deepEqual(morningLines('ofir', { items, today: [], now }), []);
});

test('4. new tree: "טבלת ניהול" on the late world: no late total, domain, step, filter or "היעד היה"', { skip: SKIP }, () => {
  const { db, checks } = lateDb();
  const out = processTable({ clients: db.clients, checks }, NOW);
  assert.ok(out.rows.length > 5, 'the world has clients');
  assert.equal(out.totals.late, 0);
  assert.deepEqual(out.rows.filter((r) => r.late.length || r.flags.late).map((r) => r.name), []);
  for (const r of out.rows) {
    assert.deepEqual(r.domains.filter((d) => d.state === 'late' || d.lateDays || d.lateText).map((d) => `${r.name}: ${d.key}`), []);
    assert.deepEqual(r.domains.filter((d) => /היעד היה|איחור/.test(d.when)).map((d) => d.when), []);
    assert.deepEqual(Object.values(r.steps).filter((s) => s.lateDays || s.late).map((s) => s.label), []);
  }
  assert.ok(!FILTERS.some((f) => f.key === 'late' || /איחור/.test(f.label)));
  assert.doesNotMatch(JSON.stringify(out), /באיחור/);
});

test('5. new tree: no red health, no reason that is only time, no "לקוח תקוע"', { skip: SKIP }, () => {
  const { db, checks } = lateDb();
  for (const c of db.clients.filter((x) => x.status === 'active' || x.status === 'ending')) {
    const st = clientState(c, checks[c.id] || {}, NOW);
    const hl = clientHealth(c, st, { checks: checks[c.id] || {}, tasks: db.tasks || [], now: NOW });
    assert.notEqual(hl.color, 'red', c.name);
    assert.deepEqual(hl.reasons.filter((r) => r.color === 'red' || ['late', 'late-soon', 'late-task', 'due-soon', 'quiet', 'stuck', 'no-contact', 'thursday'].includes(r.code)).map((r) => r.code), []);
    assert.deepEqual(stuckOf(c, st, { checks: checks[c.id] || {} }, NOW), []);
  }
});
