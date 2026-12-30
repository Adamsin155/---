// Late rules people can trust (docs/ops.md, section 162): lateness by business days, the
// domains' targets, a later step closes the earlier ones, a delivered package is not red,
// the client's turn is "תקוע" and not "באיחור", and one count of what is late on every
// screen and in every reminder. Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROCESSES, LATE_DOMAINS } from '../app/protocol.js';
import {
  clientState, isDayEnd, domainOf, domainTarget, wholeDay, packageDone, CLIENT_APPROVALS, applicableProcesses,
} from '../app/protocol-logic.js';
import { lateItems, countsLate, CLIENT_TURN } from '../app/late-chain.js';
import { daySummary } from '../app/day-summary.js';
import { importKeys } from '../app/client-open.js';
import { dateIL, dayKeyIL } from '../app/tz.js';
import { lateWorld, NOW, SENT } from './late-world.mjs';
import { worstWorld } from './worst-world.mjs';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const itemsOf = (id) => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional && !i.retired).map((i) => i.key);
const done = (keys, at, note = null) => Object.fromEntries(keys.map((k) => [k, { state: 'done', at: at.toISOString(), note, by_email: 'x@x.test' }]));
const client = (o = {}) => ({
  id: 'c1', name: 'קפה לדוגמה', status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true, rounds: [],
  contract_end: '2027-12-31', deal_at: IL(2026, 10, 20, 10).toISOString(), ...o,
});
const st = (c, checks, now, id) => clientState(c, checks, now).states.find((s) => s.proc.id === id);

test('1. a client signed today is late for nothing today, nor tomorrow', { skip: LATE_SKIP }, () => {
  const c = client({ deal_at: IL(2026, 10, 20, 10).toISOString(), char_at: IL(2026, 10, 21, 10).toISOString() }); // Tuesday
  const checks = done(['p01.signed'], IL(2026, 10, 20, 10));
  for (const now of [IL(2026, 10, 20, 10, 30), IL(2026, 10, 20, 17, 59), IL(2026, 10, 20, 23, 30), IL(2026, 10, 21, 12), IL(2026, 10, 21, 23)]) {
    const s = clientState(c, checks, now);
    assert.equal(s.overdue, 0, dayKeyIL(now));
    assert.deepEqual(s.states.filter((x) => x.late).map((x) => x.proc.id), [], dayKeyIL(now));
  }
  // With no meeting date: its five minutes for the date are a goal; late only from the day after the next business day.
  const nodate = { ...c, char_at: null };
  const p03 = st(nodate, checks, IL(2026, 10, 20, 11), 'p03');
  assert.ok(p03.goalAt < IL(2026, 10, 20, 11));
  assert.equal(dayKeyIL(p03.dueAt), '2026-10-21');
  assert.equal(st(nodate, checks, IL(2026, 10, 21, 23), 'p03').status, 'today');
  assert.equal(st(nodate, checks, IL(2026, 10, 22, 9), 'p03').status, 'overdue');
});

test('2. no deadline of lateness in minutes or hours: every one is a whole business day, and a domain\'s never before its target', () => {
  assert.deepEqual(LATE_DOMAINS.map((d) => [d.key, d.from, d.days]), [['char', 'deal', 3], ['setup', 'deal', 4], ['scripts', 'deal', 7], ['sched', 'deal', 10], ['edit', 'shoot', 14]]);
  assert.deepEqual(LATE_DOMAINS.find((d) => d.key === 'edit').procs, ['p22', 'p22a', 'p24', 'p25', 'p26', 'p27']);
  const db = lateWorld();
  const checks = {};
  for (const r of db.protocol_checks) (checks[r.client_id] ||= {})[r.item_key] = r;
  let seen = 0;
  for (const now of [NOW, IL(2026, 10, 27, 10)]) {
    for (const c of db.clients) {
      const all = clientState(c, checks[c.id] || {}, now);
      for (const s of all.states) {
        if (!s.dueAt) continue;
        seen += 1;
        assert.ok(isDayEnd(s.dueAt), `${c.id} ${s.proc.id}: ${s.dueAt.toISOString()}`);
        if (s.goalAt) assert.ok(s.dueAt >= wholeDay(s.goalAt), `${c.id} ${s.proc.id}: not before its own goal's day`);
        const t = domainTarget(domainOf(s.proc.id), s.proc.ctx || c, applicableProcesses(c), checks[c.id] || {}, now);
        if (t) assert.ok(s.dueAt >= t, `${c.id} ${s.proc.id}: not before its domain's target`);
      }
    }
  }
  assert.ok(seen > 100);
  // The fast ladder's ten minutes: a goal; late only by the end of the next business day.
  const c = client({ deal_at: IL(2026, 9, 1, 10).toISOString(), char_at: IL(2026, 10, 5, 10).toISOString() });
  const checks2 = { ...done(importKeys('char'), IL(2026, 9, 1, 9), 'ייבוא'), ...done(itemsOf('p04'), IL(2026, 10, 5, 12)), ...done(['p07.made'], IL(2026, 10, 6, 9, 45)) };
  for (const k of itemsOf('p07').filter((x) => x !== 'p07.made')) delete checks2[k];
  const p07 = st(c, checks2, IL(2026, 10, 6, 10), 'p07');
  assert.equal(p07.goalAt.toISOString(), IL(2026, 10, 6, 9, 55).toISOString());
  assert.equal(p07.dueAt.toISOString(), IL(2026, 10, 7, 18).toISOString());
  assert.equal(p07.status, 'open');
});

test('3. a later step done closes the earlier open steps as "passed, no date" (computed: nothing is written)', () => {
  const c = client({ deal_at: IL(2026, 10, 1, 10).toISOString(), char_at: IL(2026, 10, 5, 10).toISOString(), shoot_at: IL(2026, 11, 20, 10).toISOString(), editor: 'nadia' });
  // The characterization and the setup were never marked; the editing started (assigned to the editor).
  const checks = done(['p01.signed', 'p22a.assigned'], IL(2026, 10, 25, 10));
  const copy = JSON.stringify(checks);
  const s = clientState(c, checks, IL(2026, 11, 2, 10));
  for (const id of ['p04', 'p05', 'p06', 'p07', 'p12']) { // (11 closes by the shoot day's date itself)
    const x = s.states.find((y) => y.proc.id === id);
    if (!x) continue;
    assert.deepEqual([x.complete, x.passed, x.late], [true, 'later', false], id);
    assert.equal(x.completedAt ?? null, null, `${id}: no date`);
  }
  assert.equal(JSON.stringify(checks), copy, 'no mark written');
  assert.ok(s.passed > 0);
  // Nothing done after the shoot day: the steps stay open (and late).
  const open = clientState(c, done(['p01.signed'], IL(2026, 10, 1, 10)), IL(2026, 11, 2, 10)).states.find((y) => y.proc.id === 'p05');
  assert.deepEqual([open.complete, open.passed], [false, null]);
  // Own work marked after that moment is still under way (the graphics handed over after it): not closed.
  const moved = { ...checks, ...done(['p07.made'], IL(2026, 10, 26, 10)) };
  assert.equal(clientState(c, moved, IL(2026, 11, 2, 10)).states.find((y) => y.proc.id === 'p07').complete, false);
});

test('4. the whole package delivered: the old steps are not red', { skip: LATE_SKIP }, () => {
  const d = { videos: 4, graphics: 6, shoot_days: 1 };
  const c = client({ deal_at: IL(2026, 9, 1, 10).toISOString(), char_at: IL(2026, 9, 3, 10).toISOString(), shoot_at: IL(2026, 9, 10, 10).toISOString(), editor: 'nadia', deliverables: { ...d, done: { videos: 4, graphics: 6 } } });
  const now = IL(2026, 11, 2, 10);
  assert.equal(packageDone(c), true);
  const s = clientState(c, {}, now);
  assert.equal(s.overdue, 0);
  assert.ok(s.states.filter((x) => x.passed === 'package').length > 0);
  // Not all of it: late as before. The Drive and the editors' counters count too (`work_done`).
  const part = { ...c, deliverables: { ...d, done: { videos: 4, graphics: 2 } } };
  assert.equal(packageDone(part), false);
  assert.ok(clientState(part, {}, now).overdue > 0);
  assert.equal(packageDone({ ...part, work_done: { videos: 4, graphics: 6 } }), true);
  assert.equal(packageDone({ deliverables: {} }), false);
});

test('5. one count of what is late: the states, the late ladder and the owners\' 19:00 table agree', { skip: LATE_SKIP }, () => {
  for (const [name, make] of [['late-world', lateWorld], ['worst-world', worstWorld]]) {
    for (const now of [NOW, IL(2026, 10, 27, 10)]) {
      const db = make();
      const checks = {};
      for (const r of db.protocol_checks) (checks[r.client_id] ||= {})[r.item_key] = r;
      const cache = new Map();
      const stateOf = (c) => cache.get(c.id) || cache.set(c.id, clientState(c, checks[c.id] || {}, now)).get(c.id);
      const args = { clients: db.clients, checksOf: (c) => checks[c.id] || {}, stateOf, tasks: db.client_tasks.filter((t) => !t.done_at), now };
      const live = db.clients.filter((c) => c.landing !== true && (c.status === 'active' || c.status === 'ending'));
      const overdue = live.reduce((n, c) => n + stateOf(c).overdue, 0);
      const items = lateItems(args);
      const procs = items.filter((x) => x.kind === 'proc' && !x.clientTurn);
      const counted = items.filter((x) => countsLate(x, now));
      const tasks = counted.filter((x) => x.kind === 'task');
      const at = `${name} ${dayKeyIL(now)}`;
      assert.equal(procs.length, overdue, `${at}: the late ladder's processes are the states' late ones`);
      assert.equal(counted.length, overdue + tasks.length, `${at}: counted = late processes + late tasks`);
      assert.equal(daySummary(args).totals.late, counted.length, `${at}: the owners' table`);
      assert.ok(overdue > 0, at);
    }
  }
});

test('6. "תקוע" is not "באיחור": the client\'s turn past its deadline is stuck, counted apart', { skip: LATE_SKIP }, () => {
  const db = lateWorld();
  const checks = {};
  for (const r of db.protocol_checks) (checks[r.client_id] ||= {})[r.item_key] = r;
  const c = db.clients.find((x) => x.id === SENT);
  const s = clientState(c, checks[c.id] || {}, NOW);
  const p07 = s.states.find((x) => x.proc.id === 'p07');
  assert.deepEqual([p07.late, p07.stuck, p07.turn], [false, true, true]);
  assert.ok(s.stuck >= 1);
  assert.equal(s.states.filter((x) => x.stuck && x.late).length, 0, 'never both');
  // The owners' table lists it as the client's turn, for nobody.
  const items = lateItems({ clients: [c], checksOf: () => checks[c.id] || {}, stateOf: () => s, now: NOW });
  const turn = items.find((x) => x.procId === 'p07');
  assert.deepEqual([turn.clientTurn, countsLate(turn, NOW)], [true, false]);
  // One list of the client's approvals: the late ladder's CLIENT_TURN holds every one.
  for (const k of CLIENT_APPROVALS) assert.ok(CLIENT_TURN.has(k), k);
});

test('7. Eli\'s 19ב (v15) has no deadline and is never late', () => {
  const c = client({ deal_at: IL(2026, 12, 1, 10).toISOString(), char_at: IL(2026, 12, 2, 10).toISOString(), shoot_at: IL(2027, 1, 4, 10).toISOString() });
  for (const now of [IL(2027, 1, 6, 12), IL(2027, 3, 1, 12)]) {
    const p = st(c, {}, now, 'p19b');
    assert.ok(p, 'there is a 19ב');
    assert.deepEqual([p.dueAt, p.late], [null, false]);
  }
});
