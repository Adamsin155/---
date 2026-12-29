// The shoot day from the calendar (the owner, 30.12.2026; app/shoot-from-calendar.js; docs/ops.md,
// section 165). Invented clients only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarShoots, shootFromCalendar, shootsFromCalendar, systemShootDays, calendarLine, dayWords, CAL_SOURCE } from '../app/shoot-from-calendar.js';

const NOW = new Date('2026-12-30T10:00:00+02:00');
const ev = (client_id, starts_at, extra = {}) => ({ client_id, starts_at, all_day: false, ...extra });
const ROWS = [
  ev('a', '2026-12-24T08:00:00Z'),
  ev('a', '2026-12-24T12:00:00Z'),                       // the same day twice: one day
  ev('b', '2026-12-28T22:00:00Z', { all_day: true }),     // a whole day: 29.12 in Israel
  ev('c', '2026-12-21T09:00:00Z'),
  ev('d', '2027-01-05T08:00:00Z'),
  ev('e', '2026-12-23T08:00:00Z'),
  ev('x', '2026-12-23T08:00:00Z', { kind_guess: 'char' }), // calendar_external_events rows: only shoots
  ev('y', '2026-12-23T08:00:00Z', { kind_guess: 'shoot', dismissed_at: '2026-12-24T00:00:00Z' }),
  ev(null, '2026-12-23T08:00:00Z'),
];

test('the calendar\'s shoot days by client: one per Israel day, sorted; not a meeting, not "לא קשור"', () => {
  const map = calendarShoots(ROWS);
  assert.deepEqual(map.get('a').map((x) => x.day), ['2026-12-24']);
  assert.equal(map.get('a')[0].at.toISOString(), '2026-12-24T08:00:00.000Z');
  assert.deepEqual(map.get('b').map((x) => [x.day, x.at.toISOString()]), [['2026-12-29', '2026-12-29T08:00:00.000Z']], 'a whole day: 10:00 in Israel');
  assert.equal(map.has('x'), false);
  assert.equal(map.has('y'), false);
  assert.equal(map.size, 5);
});

test('no shoot day in the system: the calendar fills it (the 24.12 case)', () => {
  const r = shootFromCalendar({ id: 'a', status: 'active' }, calendarShoots(ROWS).get('a'), { now: NOW });
  assert.deepEqual([r.state, r.date, r.system, r.source], ['fill', '2026-12-24', null, CAL_SOURCE]);
  assert.equal(r.at.toISOString(), '2026-12-24T08:00:00.000Z');
  assert.equal(calendarLine(r), 'לקבוע את יום הצילום לפי היומן: 24.12');
});

test('the same day: agree, nothing to say; a round on that day agrees too', () => {
  const map = calendarShoots(ROWS);
  const same = shootFromCalendar({ id: 'b', shoot_at: '2026-12-29T11:00:00+02:00' }, map.get('b'), { now: NOW });
  assert.deepEqual([same.state, same.date], ['same', '2026-12-29']);
  assert.equal(calendarLine(same), null);
  const round = shootFromCalendar({ id: 'c', shoot_at: '2026-11-02T10:00:00+02:00', rounds: [{ n: 2, shoot_at: '2026-12-21T11:00:00+02:00' }] }, map.get('c'), { now: NOW });
  assert.equal(round.state, 'same');
  assert.deepEqual(systemShootDays({ shoot_at: '2026-11-02T10:00:00+02:00', rounds: [{ n: 2, shoot_at: '2026-12-21T11:00:00+02:00' }, { n: 3 }] }), ['2026-11-02', '2026-12-21']);
});

test('another day in the system: a conflict, shown, not written; the calendar\'s day nearest the system\'s', () => {
  const r = shootFromCalendar({ id: 'e', status: 'active', shoot_at: '2026-12-27T10:00:00+02:00' }, calendarShoots(ROWS).get('e'), { now: NOW });
  assert.deepEqual([r.state, r.date, r.system], ['conflict', '2026-12-23', '2026-12-27']);
  assert.match(calendarLine(r), /ביומן יום הצילום הוא 23\.12, ובמערכת 27\.12/);
});

test('the own day behind it with a later day of the package open: "later", not a conflict', () => {
  const two = { id: 'd', status: 'active', shoot_at: '2026-11-10T10:00:00+02:00', rounds: [{ n: 2 }] };
  const r = shootFromCalendar(two, calendarShoots(ROWS).get('d'), { now: NOW });
  assert.deepEqual([r.state, r.date], ['later', '2027-01-05']);
  assert.equal(calendarLine(r), null);
});

test('nothing in the calendar: none; for many clients at once (the management table)', () => {
  assert.deepEqual(shootFromCalendar({ id: 'z' }, undefined, { now: NOW }), { source: CAL_SOURCE, system: null, days: [], state: 'none', date: null, at: null });
  const all = shootsFromCalendar([{ id: 'a' }, { id: 'z', shoot_at: '2026-12-01T10:00:00+02:00' }], ROWS, { now: NOW });
  assert.deepEqual([all.get('a').state, all.get('z').state, all.get('z').system], ['fill', 'none', '2026-12-01']);
  assert.equal(dayWords('2026-01-05'), '5.1');
});

// ── Automatic (the owner, 30.12.2026: "כן, תעשה את זה אוטומטי") ──
import { autoShootPlan, shootDone, AUTO_CAP } from '../app/shoot-from-calendar.js';
const sure = (client_id, starts_at, extra = {}) => ({ client_id, starts_at, all_day: false, kind_guess: 'shoot', sure: true, ...extra });

test('auto: fill a client with no day; the calendar wins a conflict; the shoot type is not part of it', () => {
  const clients = [
    { id: 'f', status: 'active' },
    { id: 'm', status: 'active', shoot_type: 'natali', shoot_at: '2027-01-08T10:00:00+02:00' },
  ];
  const plan = autoShootPlan({ clients, events: [sure('f', '2026-12-24T08:00:00Z'), sure('m', '2027-01-06T08:00:00Z')], now: NOW });
  assert.deepEqual(plan.changes, [
    { client_id: 'f', from: null, to: '2026-12-24T08:00:00.000Z', kind: 'set' },
    { client_id: 'm', from: '2027-01-08T08:00:00.000Z', to: '2027-01-06T08:00:00.000Z', kind: 'moved' },
  ]);
  assert.equal(plan.held, 0);
});

test('auto: idempotent: once the client has the calendar\'s day, a repeat run changes nothing', () => {
  const after = [{ id: 'f', status: 'active', shoot_at: '2026-12-24T08:00:00Z' }];
  assert.deepEqual(autoShootPlan({ clients: after, events: [sure('f', '2026-12-24T08:00:00Z')], now: NOW }).changes, []);
});

test('auto: a name-only match, a meeting, "לא קשור": never; nor a round on that day, nor "later"', () => {
  const clients = [{ id: 'n', status: 'active' }, { id: 'r', status: 'active', shoot_at: '2026-11-02T10:00:00+02:00', rounds: [{ n: 2, shoot_at: '2026-12-21T11:00:00+02:00' }] },
    { id: 'l', status: 'active', shoot_at: '2026-11-10T10:00:00+02:00', rounds: [{ n: 2 }] }, { id: 'x', status: 'archived' }];
  const events = [
    { client_id: 'n', starts_at: '2026-12-24T08:00:00Z', kind_guess: 'shoot' },          // by name only: the card's button
    sure('n', '2026-12-25T08:00:00Z', { kind_guess: 'char' }),
    sure('n', '2026-12-26T08:00:00Z', { dismissed_at: '2026-12-27T00:00:00Z' }),
    sure('r', '2026-12-21T07:00:00Z'), sure('l', '2027-01-05T08:00:00Z'), sure('x', '2026-12-24T08:00:00Z'),
  ];
  assert.deepEqual(autoShootPlan({ clients, events, now: NOW }), { changes: [], held: 0, skipped: [] });
});

test('auto: a shoot day behind it and marked shot (p19 / p19b) is never moved', () => {
  const c = { id: 'd', status: 'active', shoot_at: '2026-12-20T10:00:00+02:00' };
  const plan = autoShootPlan({ clients: [c], events: [sure('d', '2026-12-24T08:00:00Z')], checksOf: () => ({ 'p19b.handed': { state: 'done' } }), now: NOW });
  assert.deepEqual([plan.changes, plan.skipped], [[], [{ client_id: 'd', why: 'shot' }]]);
  assert.equal(shootDone({ 'p19.all': { state: 'done' } }), true);
  assert.equal(shootDone({ 'p19.all': { state: 'na' }, 'r2-p19.all': { state: 'done' }, 'p18.x': { state: 'done' } }), false);
  // Not marked: the calendar wins.
  assert.equal(autoShootPlan({ clients: [c], events: [sure('d', '2026-12-24T08:00:00Z')], now: NOW }).changes.length, 1);
});

test('auto: more changes than the cap in one run: none, held with the count', () => {
  const clients = Array.from({ length: AUTO_CAP + 1 }, (_, k) => ({ id: `c${k}`, status: 'active' }));
  const events = clients.map((c) => sure(c.id, '2026-12-24T08:00:00Z'));
  assert.deepEqual(autoShootPlan({ clients, events, now: NOW }), { changes: [], held: AUTO_CAP + 1, skipped: [] });
  assert.equal(autoShootPlan({ clients: clients.slice(0, AUTO_CAP), events, now: NOW }).changes.length, AUTO_CAP);
});
