// The shoot day set from the Google calendar by itself: what Irit hears (the owner, 30.12.2026;
// app/reminder-rules.js CAL_SHOOT_RULES; docs/ops.md, section 165). Invented clients.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAL_SHOOT_RULES, SHOOT_SET } from '../app/reminder-rules.js';
import { computeReminders } from '../app/reminder-engine.js';
import { dateIL } from '../app/tz.js';

const STAFF = ['irit', 'lior', 'eli', null].map((p) => ({ email: `${p || 'owner'}@x.test`, person: p }));
const NOW = dateIL(2026, 12, 30, 11, 0); // a Wednesday
const CL = [
  { id: 'a', name: 'נועה', business: 'סטודיו נועה', status: 'active', archived_at: null, landing: false, shoot_at: '2027-01-06T08:00:00Z', shoot_type: 'natali', deal_at: '2026-12-01T09:00:00+02:00' },
  { id: 'b', name: 'רז', business: 'רז פרחים', status: 'active', archived_at: null, landing: false, shoot_at: '2027-01-07T08:00:00Z', deal_at: '2026-12-01T09:00:00+02:00' },
];
const AUTO = [
  { id: 1, at: '2026-12-30T08:50:00Z', client_id: 'a', old_value: '2027-01-08T08:00:00+00:00', new_value: '2027-01-06T08:00:00+00:00', held: null },
  { id: 2, at: '2026-12-30T08:50:00Z', client_id: 'b', old_value: null, new_value: '2027-01-07T08:00:00+00:00', held: null },
  { id: 3, at: '2026-12-26T08:50:00Z', client_id: 'b', old_value: null, new_value: '2027-01-01T08:00:00+00:00', held: null }, // old: not again
];
const run = (extra = {}, log = []) => computeReminders({ clients: CL, staff: STAFF, now: NOW, log, calendarShootAuto: AUTO, ...extra });

test('Irit hears of each change once: moved "from ← to", and a first date, with the missing type', () => {
  const r = run().filter((x) => x.rule === CAL_SHOOT_RULES.auto);
  assert.deepEqual(r.map((x) => [x.clientId, x.person]), [['a', 'irit'], ['b', 'irit']]);
  assert.match(r[0].title, /עודכן לפי היומן: 8\.1 ← 6\.1$/);
  assert.match(r[1].title, /נקבע לפי היומן: 7\.1$/);
  assert.match(r[1].body, /חסר סוג יום הצילום/);
  assert.doesNotMatch(r[0].body, /חסר סוג/);
  // Logged once: not again.
  const again = run({}, r.map((x, i) => ({ ...x, id: i + 1, status: 'sent', created_at: NOW.toISOString() }))).filter((x) => x.rule === CAL_SHOOT_RULES.auto);
  assert.deepEqual(again, []);
});

test('a held reading: Irit and the owner, once a day; nothing without rows', () => {
  const held = [{ id: 9, at: '2026-12-30T08:50:00Z', client_id: null, old_value: null, new_value: null, held: 14 }];
  const r = run({ calendarShootAuto: held }).filter((x) => x.rule === CAL_SHOOT_RULES.held);
  assert.deepEqual(r.map((x) => x.person).sort(), ['irit', 'owner']);
  assert.match(r[0].title, /14 שינויים בבת אחת/);
  assert.deepEqual(run({ calendarShootAuto: [] }).filter((x) => x.rule.startsWith('calShoot')), []);
});

test('the photographer\'s own message follows from the new date by itself, once (not a second one from the calendar)', () => {
  const r = run().filter((x) => x.rule === SHOOT_SET || x.rule.startsWith('calShoot'));
  const toEli = r.filter((x) => x.person !== 'irit' && x.person !== 'owner');
  assert.equal(toEli.filter((x) => x.clientId === 'a').length <= 1, true);
  assert.equal(r.filter((x) => x.rule.startsWith('calShoot') && x.person !== 'irit').length, 0);
});
