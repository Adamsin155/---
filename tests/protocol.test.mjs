// Protocol engine: coverage of the written protocol, conditions, due dates and progress.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROCESSES, PEOPLE, PHASES } from '../app/protocol.js';
import {
  addBusinessDays, applicableProcesses, clientState, openItemsFor, resolveTime, missingFields,
  blockers, bucketOf, businessDaysBetween, addWorkingMinutes, phasesFor, WAIT, upcomingFor, involves, itemsOf, isResolved,
} from '../app/protocol-logic.js';
import { dayKeyIL as day, weekdayIL } from '../app/tz.js';
import { ELI_SIMPLE } from '../app/protocol.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';
// v15: Eli's day (19ב) is only for shoot days from ELI_SIMPLE.from on; these days are in October 2026.
ELI_SIMPLE.from = '2026-01-01T00:00:00Z';

const doc = readFileSync(new URL('../docs/protocols/general.md', import.meta.url), 'utf8');
const base = { deal_at: '2026-10-01T09:00:00+03:00', status: 'active' };
const at = (s) => new Date(s);
const iso = (d) => d.toISOString();
const done = (keys, when = '2026-10-01T10:00:00+03:00') => Object.fromEntries(keys.map((k) => [k, { state: 'done', at: when }]));
const keysOf = (procs) => procs.flatMap((p) => p.items.map((i) => i.key));

test('every numbered process in the written protocol exists, except the office-wide reviews', () => {
  const nums = [...doc.matchAll(/^### תהליך (\d+)( ב)?/gm)].map((m) => m[1] + (m[2] ? 'ב' : ''));
  assert.equal(nums.length, 37); // 29 ב (Ilai's final check) since protocol v10
  const have = new Set(PROCESSES.map((p) => p.num));
  for (const n of nums) if (n !== '32' && n !== '33') assert.ok(have.has(n), `process ${n} missing`);
});

test('keys are unique and every owner is a known person', () => {
  const keys = PROCESSES.flatMap((p) => p.items.map((i) => i.key));
  assert.equal(new Set(keys).size, keys.length);
  const all = [{}, { characterizer: 'ofir' }, { characterizer: 'lior' }];
  for (const c of all) for (const p of applicableProcesses({ ...c, shoot_type: 'natali', has_logo: false, status: 'ending' })) {
    for (const o of p.owners) assert.ok(PEOPLE[o], `${p.id} owner ${o}`);
    for (const i of p.items) for (const o of i.owners) assert.ok(PEOPLE[o], `${i.key} owner ${o}`);
  }
  for (const p of PROCESSES) assert.ok(PHASES.some((ph) => ph.key === p.phase));
});

test('whatsapp group and characterization checklists match the document', () => {
  const p2 = PROCESSES.find((p) => p.id === 'p02');
  for (const who of ['ליאור', 'עירית', 'אופיר', 'עילאי', 'הלקוח']) assert.ok(p2.items.some((i) => i.label.startsWith(who)), who);
  const p4 = PROCESSES.find((p) => p.id === 'p04');
  assert.equal(p4.items.filter((i) => !['p04.saved', 'p04.followup', 'p04.tasks'].includes(i.key)).length, 11);
  // Lists in the document are separate items, not one combined check.
  const count = (id, prefix) => PROCESSES.find((p) => p.id === id).items.filter((i) => i.key.startsWith(prefix)).length;
  assert.equal(count('p07', 'p07.r.'), 7);
  assert.equal(count('p09', 'p09.c.'), 7);
  assert.equal(count('p12a', 'p12a.t.'), 10); // Lior's content call: ten topics
  assert.equal(count('p15', 'p15.d.'), 4);
});

test('sequence rules: send only after the review, calendar only with shoot details', () => {
  // Protocol v9: the graphics are sent only after Ofir approved, and he approves only after his seven checks.
  const p7sent = PROCESSES.find((p) => p.id === 'p07').items.find((i) => i.key === 'p07.sent');
  const p7ofir = PROCESSES.find((p) => p.id === 'p07').items.find((i) => i.key === 'p07.ofir');
  assert.deepEqual(blockers(p7sent, {}, {}).items, ['p07.ofir']);
  assert.equal(blockers(p7ofir, {}, {}).items.length, 7);
  const allReviewed = Object.fromEntries(p7ofir.requires.map((k) => [k, { state: 'done', at: '2026-10-01T10:00:00+03:00' }]));
  assert.equal(blockers(p7ofir, {}, allReviewed), null);
  assert.deepEqual(blockers(p7sent, {}, allReviewed).items, ['p07.ofir'], 'the checks alone do not open the sending');
  assert.equal(blockers(p7sent, {}, { ...allReviewed, 'p07.ofir': { state: 'done', at: '2026-10-01T10:05:00+03:00' } }), null);
  const naReview = { ...allReviewed, 'p07.r.logo': { state: 'na', at: '2026-10-01T10:00:00+03:00' } };
  assert.equal(blockers(p7ofir, {}, naReview), null); // a review item that does not apply does not hold the approval
  const p26sent = PROCESSES.find((p) => p.id === 'p26').items.find((i) => i.key === 'p26.sent');
  assert.deepEqual(blockers(p26sent, {}, {}).items, ['p25.approved']);
  const cal = PROCESSES.find((p) => p.id === 'p11').items.find((i) => i.key === 'p11.calendar');
  assert.deepEqual(blockers(cal, { shoot_type: 'dms' }, {}).fields, ['shoot_at']);
  // Blocked items are not offered in "my work".
  const c = { ...base, id: 'c', char_at: '2026-10-01T08:00:00+03:00' };
  const now = at('2026-10-01T12:00:00+03:00');
  const irit = openItemsFor('irit', c, {}, clientState(c, {}, now), now).map((x) => x.item.key);
  // The review needs the graphics first (protocol v8): nothing of it before Ilai hands them over.
  assert.ok(!irit.includes('p07.r.logo') && !irit.includes('p07.sent'));
  const made = { 'p07.made': { state: 'done', at: '2026-10-01T11:30:00+03:00' } };
  const after = openItemsFor('ofir', c, made, clientState(c, made, now), now).map((x) => x.item.key);
  assert.ok(after.includes('p07.r.logo') && !after.includes('p07.ofir') && !after.includes('p07.sent'));
  for (const p of ['irit', 'lior']) assert.ok(!openItemsFor(p, c, made, clientState(c, made, now), now).some((x) => x.item.key.startsWith('p07.')), `the review is Ofir's alone: ${p}`);
});

test('22א is Ofir\'s alone (protocol v9), and opens on the evening of the shoot day (v12: Lior has no item in it), and an old "אני על זה" of his changes nothing', () => {
  // Process 22א (assigning the editor) belonged to Ofir or Lior until protocol v9; Lior kept "the
  // drive came back" until v12, and the process waited for his closing of the day (19).
  const c = { ...base, id: 'c', char_at: '2026-10-01T08:00:00+03:00', shoot_type: 'dms', shoot_at: '2026-10-05T10:00:00+03:00' };
  const checks = {};
  const now = at('2026-10-05T18:30:00+03:00');
  const st = clientState(c, checks, now);
  assert.equal(iso(st.states.find((x) => x.proc.id === 'p22a').startAt), iso(at('2026-10-05T18:00:00+03:00')));
  assert.equal(st.states.find((x) => x.proc.id === 'p22a').ready, true);
  assert.equal(clientState(c, checks, at('2026-10-05T17:00:00+03:00')).states.find((x) => x.proc.id === 'p22a').ready, false);
  const before = (p) => openItemsFor(p, c, checks, clientState(c, checks, now), now).map((x) => x.item.key);
  assert.ok(before('ofir').includes('p22a.load') && !before('lior').includes('p22a.load'));
  assert.deepEqual(before('lior').filter((k) => k.startsWith('p22a.')), []); // v12: "ליאור החזיר את הכונן" left
  // A claim Lior made before the change (the mark is still there) does not take the assignment from Ofir.
  checks['p22a.claim'] = { state: 'done', note: 'lior', at: '2026-10-05T16:30:00+03:00' };
  const s = clientState(c, checks, now);
  assert.equal(s.states.find((x) => x.proc.id === 'p22a').claim, null);
  const keys = (p) => openItemsFor(p, c, checks, s, now).map((x) => x.item.key);
  assert.ok(keys('ofir').includes('p22a.load'));
  assert.ok(!keys('lior').includes('p22a.load'));
  assert.ok(!keys('lior').includes('p22a.drive'));
});

test('my-work buckets and business-day lateness', () => {
  const now = at('2026-10-01T10:00:00+03:00'); // Thursday
  assert.equal(bucketOf('overdue', at('2026-09-30T10:00:00+03:00'), now), 'overdue');
  assert.equal(bucketOf('today', at('2026-10-01T18:00:00+03:00'), now), 'today');
  assert.equal(bucketOf('open', at('2026-10-02T11:00:00+03:00'), now), 'tomorrow');
  assert.equal(bucketOf('open', at('2026-10-05T11:00:00+03:00'), now), 'week');
  assert.equal(bucketOf('open', at('2026-10-20T11:00:00+03:00'), now), 'later');
  assert.equal(bucketOf('open', null, now), 'later');
  // Thursday to Sunday is one business day, not three calendar days.
  assert.equal(businessDaysBetween(at('2026-10-01T10:00:00+03:00'), at('2026-10-04T10:00:00+03:00')), 1);
});

test('shoot type decides which shoot-day processes apply (v12: none of Lior\'s, whatever the type; Eli\'s as before)', () => {
  const ids = (c) => applicableProcesses(c).map((p) => p.id);
  // Lior's shoot day (11ב, 15–21) left the protocol in v12, for every type and every version.
  for (const type of ['natali', 'niro', 'hatzel', 'arik', 'dms', undefined]) {
    const list = ids({ ...base, shoot_type: type });
    for (const gone of ['p11b', 'p15', 'p16', 'p17', 'p18', 'p19', 'p20', 'p21']) assert.ok(!list.includes(gone), `${type} ${gone}`);
    for (const eli of ['p19b']) assert.ok(list.includes(eli), `${type} ${eli}`);
    for (const gone of ['p17b', 'p18b']) assert.ok(!list.includes(gone), `${type} ${gone} (v15)`);
    assert.ok(list.includes('p36'), 'the pre-shoot form, for every shoot');
  }
  for (const v of [1, 5, 11, 12]) assert.ok(!ids({ ...base, shoot_type: 'natali', protocol_version: v }).includes('p11b'), `version ${v}`);
  assert.ok(!keysOf(applicableProcesses({ ...base, shoot_type: 'natali' })).includes('p15.natali.makeup'));
  assert.deepEqual(missingFields(PROCESSES.find((p) => p.id === 'p11'), base), ['shoot_type', 'shoot_at']);
});

test('characterizer decides who takes the network access; no logo adds a logo task', () => {
  const p5 = (c) => applicableProcesses(c).find((p) => p.id === 'p05');
  // v16 (30.12.2026): the accesses are Anna's and Nadia's whoever ran the meeting.
  assert.deepEqual(p5({ characterizer: 'ofir' }).owners, ['anna', 'nadia']);
  assert.deepEqual(p5({}).owners, ['anna', 'nadia']);
  assert.deepEqual(p5({ characterizer: 'lior' }).owners, ['anna', 'nadia']);
  assert.deepEqual(p5({ characterizer: 'noam', editor: 'nadia' }).owners, ['nadia', 'anna']);
  const p6 = applicableProcesses({}).find((p) => p.id === 'p06');
  assert.equal(p6.items.find((i) => i.key === 'p06.recovered'), undefined); // v12: the broken logins left Lior, to nobody
  // The whole of 6 is Anna's and Nadia's since v16 (Ofir's from 28.10.2026), new networks too; 4 is Ofir's only.
  // Ofir's whoever ran the meeting (Noam's too from 1.11 until she left on 10.11.2026).
  // v14 (Ofir: "לאחד"): 6 is one mark, p06.ok.
  assert.deepEqual(p6.items.map((i) => i.key), ['p06.ok']);
  assert.deepEqual(p6.items[0].owners, ['anna', 'nadia']);
  assert.deepEqual(applicableProcesses({ characterizer: 'ofir' }).find((p) => p.id === 'p06').items[0].owners, ['anna', 'nadia']);
  assert.deepEqual(applicableProcesses({ characterizer: 'lior' }).find((p) => p.id === 'p06').items[0].owners, ['anna', 'nadia']);
  assert.deepEqual(applicableProcesses({ characterizer: 'lior' }).find((p) => p.id === 'p04').owners, ['lior']);
  assert.deepEqual(applicableProcesses({}).find((p) => p.id === 'p04').owners, ['ofir']); // Ofir characterizes by default (Noam 1.11 to 10.11.2026)
  assert.deepEqual(applicableProcesses({ characterizer: 'ofir' }).find((p) => p.id === 'p04').owners, ['ofir']);
  assert.ok(p5({ has_logo: false }).items.some((i) => i.key === 'p05.newlogo' && i.owners[0] === 'ilai'));
  assert.ok(!p5({ has_logo: true }).items.some((i) => i.key === 'p05.newlogo'));
});

test('business days skip Friday and Saturday', () => {
  // Thursday + 3 business days -> Tuesday.
  assert.equal(day(addBusinessDays(at('2026-10-01T12:00:00+03:00'), 3)), '2026-10-06');
  // Wednesday shoot + 5, counting from the next business day -> next Wednesday.
  assert.equal(day(addBusinessDays(at('2026-10-07T10:00:00+03:00'), 5)), '2026-10-14');
});

test('due dates follow the protocol anchors', () => {
  const c = { ...base, char_at: '2026-10-01T10:00:00+03:00', shoot_at: '2026-10-07T10:00:00+03:00', contract_end: '2027-10-01', shoot_type: 'natali' };
  const procs = applicableProcesses(c);
  const due = (id) => resolveTime(procs.find((p) => p.id === id).due, c, procs, {}, at('2026-10-01T09:00:00+03:00'));
  assert.equal(iso(due('p01')), iso(at('2026-10-01T09:10:00+03:00'))); // the contract: 10 office minutes
  // v13: the group (2) left the protocol; the meeting's line (3) keeps its 5 office minutes from the deal.
  assert.equal(procs.find((p) => p.id === 'p02'), undefined);
  assert.equal(iso(due('p03')), iso(at('2026-10-01T09:05:00+03:00')));
  assert.equal(iso(due('p04')), iso(at('2026-10-01T12:00:00+03:00')));
  assert.equal(iso(due('p07')), iso(at('2026-10-01T14:00:00+03:00'))); // 2h after the meeting's window
  assert.equal(day(due('p12')), '2026-10-05'); // end of business day 2 (decision 14)
  assert.equal(day(due('p13')), '2026-10-06'); // the Zoom on day 3
  // v12: 15 and 16 (the eve of the shoot) left with Lior's shoot day; 22א opens at 18:00 of the shoot day.
  assert.equal(procs.find((p) => p.id === 'p15'), undefined);
  assert.equal(iso(resolveTime(procs.find((p) => p.id === 'p22a').start, c, procs, {})), iso(at('2026-10-07T18:00:00+03:00')));
  // Eli's day (v15: 19ב, his two marks) starts at the shoot.
  assert.equal(iso(resolveTime(procs.find((p) => p.id === 'p19b').start, c, procs, {})), iso(at(c.shoot_at)));
  assert.equal(due('p22'), null); // editing counts from the editor assignment, not the shoot
  // Assigned on Wednesday: videos with Ofir by Sunday (2 business days, protocol v11), client closed by Tuesday (4).
  const assigned = { 'p22a.assigned': { state: 'done', at: '2026-10-07T15:00:00+03:00' } };
  const due2 = (id) => resolveTime(procs.find((p) => p.id === id).due, c, procs, assigned, at('2026-10-07T16:00:00+03:00'));
  assert.equal(day(due2('p22')), '2026-10-11');
  assert.equal(day(due2('p24')), '2026-10-11');
  assert.equal(day(due2('p27')), '2026-10-13');
  const p34 = procs.find((p) => p.id === 'p34');
  assert.equal(day(resolveTime(p34.start, c, procs, {})), '2027-08-02');
  // Missing anchors give no due date rather than a wrong one.
  const bare = { ...base };
  const bp = applicableProcesses(bare);
  assert.equal(resolveTime(bp.find((p) => p.id === 'p12').due, bare, bp, {}), null);
});

test('short deadlines run on office hours', () => {
  const c = { ...base, deal_at: '2026-10-08T18:30:00+03:00' }; // Thursday evening
  const procs = applicableProcesses(c);
  const due = resolveTime(procs.find((p) => p.id === 'p01').due, c, procs, {});
  assert.equal(iso(due), iso(at('2026-10-11T09:10:00+03:00'))); // Sunday 09:10 (the contract: 10 office minutes)
  // Not late on Sunday morning before the office opens.
  const s = clientState(c, {}, at('2026-10-11T08:30:00+03:00'));
  assert.notEqual(s.states.find((x) => x.proc.id === 'p01').status, 'overdue');
  // Two hours from 17:00 carry over to the next working morning.
  assert.equal(iso(addWorkingMinutes(at('2026-10-07T17:00:00+03:00'), 120)), iso(at('2026-10-08T10:00:00+03:00')));
  // A meeting on the real clock is not shifted.
  const m = { ...base, char_at: '2026-10-07T19:00:00+03:00' };
  const mp = applicableProcesses(m);
  assert.equal(iso(resolveTime(mp.find((p) => p.id === 'p04').due, m, mp, {})), iso(at('2026-10-07T21:00:00+03:00')));
});

test('a finished characterization moves the parallel deadlines to its real end', () => {
  const c = { ...base, char_at: '2026-10-01T10:00:00+03:00' };
  const p4keys = PROCESSES.find((p) => p.id === 'p04').items.map((i) => i.key);
  const checks = done(p4keys, '2026-10-01T11:00:00+03:00');
  const s = clientState(c, checks, at('2026-10-01T11:30:00+03:00'));
  const p7 = s.states.find((x) => x.proc.id === 'p07');
  assert.equal(iso(p7.goalAt), iso(at('2026-10-01T13:00:00+03:00')));
  // Late only by the domain's target (section 162): הקמה, 4 business days from the deal (Wednesday 7.10, 18:00).
  assert.equal(iso(p7.dueAt), iso(at('2026-10-07T18:00:00+03:00')));
  assert.equal(p7.ready, true);
});

test('status: overdue only for unfinished work past its due date', { skip: LATE_SKIP }, () => {
  const c = { ...base };
  // Section 162: 10 minutes for the contract is late only from the end of the next business day (Sunday 4.10).
  assert.equal(clientState(c, {}, at('2026-10-01T10:00:00+03:00')).states.find((x) => x.proc.id === 'p01').status, 'open');
  assert.equal(clientState(c, {}, at('2026-10-04T19:00:00+03:00')).states.find((x) => x.proc.id === 'p01').status, 'today');
  const late = clientState(c, {}, at('2026-10-05T10:00:00+03:00'));
  assert.equal(late.states.find((x) => x.proc.id === 'p01').status, 'overdue');
  const p1 = PROCESSES.find((p) => p.id === 'p01').items.map((i) => i.key);
  const fin = clientState(c, done(p1, '2026-10-01T11:00:00+03:00'), at('2026-10-01T12:00:00+03:00'));
  assert.equal(fin.states.find((x) => x.proc.id === 'p01').status, 'done');
  // Shoot not scheduled: shoot-day processes (Eli's, since v12) wait instead of showing late.
  assert.equal(late.states.find((x) => x.proc.id === 'p19b').status, 'waiting');
});

test('not relevant resolves a required item; optional items never block', () => {
  const c = { ...base };
  // (Process 10, Lior's Meta check, until v12; 9, the Gantt's frame, since.)
  const p09 = Object.fromEntries(PROCESSES.find((p) => p.id === 'p09').items.filter((i) => !i.optional)
    .map((i) => [i.key, { state: i.key === 'p09.c.time' ? 'na' : 'done', at: '2026-10-01T10:00:00+03:00' }]));
  const s = clientState(c, p09, at('2026-10-01T10:30:00+03:00'));
  assert.equal(s.states.find((x) => x.proc.id === 'p09').complete, true);
});

test('open items per person follow owners and readiness', () => {
  const c = { ...base, id: 'c1', characterizer: 'lior', char_at: '2026-10-01T10:00:00+03:00' };
  const now = at('2026-10-01T10:30:00+03:00');
  const s = clientState(c, {}, now);
  const irit = openItemsFor('irit', c, {}, s, now);
  assert.ok(irit.some((x) => x.item.key === 'p01.signed'));
  assert.ok(!irit.some((x) => x.item.key === 'p05.got')); // v16: the accesses are Anna's and Nadia's (v14: 5 is one mark)
  const lior = openItemsFor('lior', c, {}, s, now);
  assert.ok(lior.some((x) => x.item.key === 'p04.address'));
  assert.ok(!lior.some((x) => x.item.key === 'p05.got'));
  assert.ok(openItemsFor('anna', c, {}, s, now).some((x) => x.item.key === 'p05.got'));
  assert.ok(!lior.some((x) => x.item.key === 'p17.place')); // shoot not scheduled yet
  assert.ok(!openItemsFor('ofir', c, {}, s, now).some((x) => x.item.key === 'p04.address'));
});

test('renewal talk opens at the 60-day mark and is late 14 days after it (protocol v10)', { skip: LATE_SKIP }, () => {
  const c = { ...base, contract_end: '2026-12-31' };
  const p34 = (now) => clientState(c, {}, at(now)).states.find((x) => x.proc.id === 'p34');
  // 60 days before the end is Sunday 1.11; until v10 that same evening was the deadline.
  assert.deepEqual([p34('2026-11-02T10:00:00+02:00').ready, p34('2026-11-02T10:00:00+02:00').status], [true, 'open']);
  assert.equal(p34('2026-11-15T10:00:00+02:00').status, 'today');
  assert.equal(p34('2026-11-16T10:00:00+02:00').status, 'overdue');
});

test('the weekly call (31) left the protocol in v12: no process, whatever was marked and whatever the version', () => {
  const c = { ...base };
  for (const v of [1, 10, 11, 12]) {
    for (const checks of [{}, { 'p31.call': { state: 'na', at: '2026-10-01T10:00:00+03:00' } }, { 'p31.call': { state: 'done', at: '2026-10-01T10:00:00+03:00' } }]) {
      const s = clientState({ ...c, protocol_version: v }, checks, at('2026-10-09T10:00:00+03:00'));
      assert.equal(s.states.find((x) => x.proc.id === 'p31'), undefined);
      assert.ok(!openItemsFor('lior', c, checks, s, at('2026-10-09T10:00:00+03:00')).some((x) => x.item.key === 'p31.call'));
    }
  }
});

test('a weekly item is due again seven days after the last one (the rule, kept without a process of its own)', () => {
  const item = { key: 'x.call', recurring: 'weekly' };
  assert.equal(isResolved(item, { state: 'na', at: '2026-10-01T10:00:00+03:00' }, at('2026-10-02T10:00:00+03:00')), false);
  const check = { state: 'done', at: '2026-10-01T10:00:00+03:00' };
  assert.equal(isResolved(item, check, at('2026-10-05T10:00:00+03:00')), true);
  assert.equal(isResolved(item, check, at('2026-10-09T10:00:00+03:00')), false);
});

test('renewal and ending processes', () => {
  const ids = (c) => applicableProcesses(c).map((p) => p.id);
  assert.ok(!ids({ ...base }).includes('p35'));
  assert.ok(ids({ ...base, status: 'ending' }).includes('p35'));
});

test('an extra shoot round repeats the shoot processes with their own keys and dates', () => {
  const c = { ...base, id: 'c', shoot_type: 'dms', char_at: '2026-10-01T10:00:00+03:00', shoot_at: '2026-10-07T10:00:00+03:00',
    rounds: [{ n: 2, start_at: '2027-03-01T09:00:00+02:00', shoot_at: '2027-03-10T10:00:00+02:00', shoot_type: 'natali' }] };
  const procs = applicableProcesses(c);
  const r2 = procs.filter((p) => p.phase === 'round-2');
  // v12: Lior's shoot day left (11ב, 21, …): a Natali round has Eli's steps and the pre-shoot form.
  assert.ok(!r2.some((p) => p.id === 'r2-p11b' || p.id === 'r2-p21' || p.id === 'r2-p19'));
  assert.ok(r2.some((p) => p.id === 'r2-p19b') && r2.some((p) => p.id === 'r2-p36'));
  assert.deepEqual(r2.find((p) => p.id === 'r2-p36').items.map((i) => i.key), ['r2.p36.form']);
  assert.ok(!r2.some((p) => p.id === 'r2-p04' || p.id === 'r2-p23'));
  assert.ok(r2.every((p) => p.items.every((i) => i.key.startsWith('r2.'))));
  assert.deepEqual(r2.find((p) => p.id === 'r2-p26').items.find((i) => i.key === 'r2.p26.sent').requires, ['r2.p25.approved']);
  assert.deepEqual(phasesFor(c).map((p) => p.key).slice(-4), ['publish', 'round-2', 'ongoing', 'renewal']);
  const s = clientState(c, {}, at('2027-03-02T10:00:00+02:00'));
  const sa = clientState(c, { 'r2.p22a.assigned': { state: 'done', at: '2027-03-10T15:00:00+02:00' } }, at('2027-03-11T10:00:00+02:00'));
  const r2p22 = sa.states.find((x) => x.proc.id === 'r2-p22');
  assert.equal(day(r2p22.goalAt), '2027-03-14'); // 2 business days from the round's own assignment
  assert.equal(day(r2p22.dueAt), '2027-03-30'); // late: 14 business days from the round's shoot day (section 162)
  assert.equal(sa.states.find((x) => x.proc.id === 'p22').dueAt, null); // round 1 is not assigned yet
  const r2p12 = s.states.find((x) => x.proc.id === 'r2-p12');
  assert.equal(day(r2p12.goalAt), '2027-03-03'); // 2 business days from the round start (decision 14)
  assert.equal(day(r2p12.dueAt), '2027-03-10'); // late: 7 business days from the round start (section 162)
  // Round 1 progress is unaffected by round 2 checks and vice versa.
  const checks = { 'r2.p12.link': { state: 'done', at: '2027-03-01T10:00:00+02:00' } };
  const s2 = clientState(c, checks, at('2027-03-02T10:00:00+02:00'));
  assert.equal(s2.states.find((x) => x.proc.id === 'p12').resolved, 0);
  assert.equal(s2.states.find((x) => x.proc.id === 'r2-p12').resolved, 1);
});

test('waiting on the client is shown apart from our own delays', { skip: LATE_SKIP }, () => {
  const c = { ...base, id: 'c' };
  const p1 = applicableProcesses(c).find((p) => p.id === 'p01');
  const checks = { [WAIT(p1)]: { state: 'done', note: 'הלקוח לא חתם עדיין', at: '2026-10-01T09:10:00+03:00' } };
  const s = clientState(c, checks, at('2026-10-05T12:00:00+03:00'));
  const x = s.states.find((y) => y.proc.id === 'p01');
  assert.equal(x.status, 'client');
  assert.equal(x.late, true);
  assert.equal(x.stuck, true); // "תקוע", counted apart (section 162)
  assert.equal(s.stuck, 1);
  assert.equal(s.overdue, 1); // process 3 (no meeting date) is late on us; process 1 is not (v13: 2 left)
  assert.equal(s.waitingOnClient, 1);
  assert.equal(bucketOf('client', x.dueAt), 'client');
});

test('completion time is kept for the performance report', () => {
  const c = { ...base };
  const keys = PROCESSES.find((p) => p.id === 'p01').items.map((i) => i.key);
  const s = clientState(c, done(keys, '2026-10-01T09:04:00+03:00'), at('2026-10-01T12:00:00+03:00'));
  const x = s.states.find((y) => y.proc.id === 'p01');
  assert.equal(iso(x.completedAt), iso(at('2026-10-01T09:04:00+03:00')));
  assert.ok(x.completedAt <= x.dueAt);
});

test('package quantities in the database match the catalog', async () => {
  const { SPECS } = await import('../app/catalog.js');
  // The latest definition of public.package_deliverables (with Niro's and "הצל"'s packages, 28.10.2026,
  // "משפיען לבחירה", 5.11.2026, and Arik Mishali's, 8.11.2026).
  const sql = readFileSync(new URL('../supabase/migrations/20261202100000_influencer_arik.sql', import.meta.url), 'utf8');
  const rows = Object.fromEntries([...sql.matchAll(/\('([a-z-]+)', (\d+), (\d+), (\d+), (\d+), (\d+), (\d+), \d+\)/g)].map((m) => [m[1], m.slice(2, 8).map(Number)]));
  assert.deepEqual(Object.keys(rows).sort(), Object.keys(SPECS).sort());
  for (const [id, s] of Object.entries(SPECS)) assert.deepEqual(rows[id], [s.videos, s.graphics, s.shootDays, s.collabs, s.stories, s.ch14], id);
});

test('calendar: Google link and a valid .ics with Hebrew text', async () => {
  const { googleCalendarUrl, icsText } = await import('../app/calendar.js');
  const ev = { uid: 'c1-shoot@astrateg', title: 'יום צילום: מספרת רון, דניס', start: '2026-10-07T10:00:00+03:00', minutes: 300, details: 'שורה 1\nשורה 2; עם, פסיקים', location: 'הבונים 5, רמת גן' };
  const url = new URL(googleCalendarUrl(ev));
  assert.equal(url.searchParams.get('dates'), '20261007T070000Z/20261007T120000Z');
  assert.equal(url.searchParams.get('text'), ev.title);
  const ics = icsText(ev);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261007T070000Z\r\n/);
  assert.match(ics, /DTEND:20261007T120000Z\r\n/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('DESCRIPTION:שורה 1\\nשורה 2\\; עם\\, פסיקים\r\n'));
  assert.ok(unfolded.includes('SUMMARY:יום צילום: מספרת רון\\, דניס\r\n'));
});

test('performance report: on-time rate and median time per process and person', async () => {
  const { performanceReport } = await import('../app/protocol-logic.js');
  const p1 = PROCESSES.find((p) => p.id === 'p01').items.map((i) => i.key);
  const a = { ...base, id: 'a', deal_at: '2026-10-01T09:00:00+03:00' };
  const b = { ...base, id: 'b', deal_at: '2026-10-01T10:00:00+03:00' };
  // (b: after its deadline, the end of the next business day, Sunday 4.10: section 162.)
  const checks = { a: done(p1, '2026-10-01T09:03:00+03:00'), b: done(p1, '2026-10-05T09:00:00+03:00') };
  const r = performanceReport([a, b], checks, { days: 30, now: at('2026-10-05T10:00:00+03:00') });
  const p = r.processes.find((x) => x.key === 'p01');
  assert.deepEqual([p.done, p.onTime, p.late], [2, 1, 1]);
  assert.equal(r.people.find((x) => x.key === 'irit').rate, 0.5);
});

test('holidays: Yom Kippur and Pesach are not business days', () => {
  // Characterization on Thursday 17.9.2026: Sun 20 (1), Yom Kippur Mon 21 skipped, Tue 22 (2), Wed 23 (3).
  assert.equal(day(addBusinessDays(at('2026-09-17T10:00:00+03:00'), 3)), '2026-09-23');
  // A deal on erev Pesach 2027 evening is due after the holiday.
  assert.equal(addWorkingMinutes(at('2027-04-21T19:00:00+03:00'), 5).toISOString(), at('2027-04-25T09:05:00+03:00').toISOString());
});

test('bulk marking never marks a confirmation by the client or others', async () => {
  const { bulkEligible } = await import('../app/protocol-logic.js');
  const c = { ...base, id: 'c', char_at: '2026-10-01T08:00:00+03:00' };
  const now = at('2026-10-01T12:00:00+03:00');
  const made = { 'p07.made': { state: 'done', at: '2026-10-01T11:30:00+03:00' } };
  const s = clientState(c, made, now);
  const p7 = s.states.find((x) => x.proc.id === 'p07');
  // The seven checks are Ofir's (protocol v9); nothing of 7 is Irit's to mark in bulk before he approved.
  const keys = bulkEligible(p7, 'ofir', c, made, now).map((i) => i.key);
  assert.ok(keys.includes('p07.r.logo'));
  assert.ok(!keys.includes('p07.ofir'), 'his approval needs the checks first');
  const irit = bulkEligible(p7, 'irit', c, made, now).map((i) => i.key);
  assert.ok(!irit.includes('p07.approved') && !irit.includes('p07.sent') && !irit.includes('p07.r.logo'));
  const p13 = s.states.find((x) => x.proc.id === 'p13');
  assert.ok(!bulkEligible(p13, 'lior', c, {}, now).some((i) => i.key === 'p13.approved'));
});

test('process 6 starts when access arrives, not when all brand materials are in', { skip: LATE_SKIP }, () => {
  const c = { ...base };
  const checks = { 'p05.access': { state: 'done', at: '2026-10-20T11:00:00+03:00' } };
  const s = clientState(c, checks, at('2026-10-27T10:00:00+02:00'));
  const p6 = s.states.find((x) => x.proc.id === 'p06');
  assert.equal(p6.goalAt.toISOString(), at('2026-10-20T11:30:00+03:00').toISOString());
  // Late from the end of the next business day (its domain's target, 3 days from the deal, is long past).
  assert.equal(p6.dueAt.toISOString(), at('2026-10-21T18:00:00+03:00').toISOString());
  assert.equal(p6.status, 'overdue');
});

test('a not-relevant review item unblocks sending; a not-relevant approval does not', () => {
  const allNa = Object.fromEntries(['spelling', 'phone', 'address', 'logo', 'details', 'wording', 'design'].map((k) => [`p07.r.${k}`, { state: 'na', at: '2026-10-01T10:00:00+03:00' }]));
  // (Since protocol v9 the checks open Ofir's approval, and his approval opens the sending.)
  const ofirOk = PROCESSES.find((p) => p.id === 'p07').items.find((i) => i.key === 'p07.ofir');
  assert.equal(blockers(ofirOk, {}, allNa), null);
  const p26 = PROCESSES.find((p) => p.id === 'p26').items.find((i) => i.key === 'p26.sent');
  assert.deepEqual(blockers(p26, {}, { 'p25.approved': { state: 'na', at: '2026-10-01T10:00:00+03:00' } }).items, ['p25.approved']);
});

test('package quantities include add-ons', async () => {
  const { packageDeliverables } = await import('../app/protocol-logic.js');
  const d = packageDeliverables({ package: { id: 'social-tv-simeon' }, selection: { paid: ['simeon-day', 'photographer'], free: { graphics: 5, simeonStories: 2, extraCh14: true } } });
  assert.deepEqual(d, { videos: 42, graphics: 47, shoot_days: 3, collabs: 3, stories: 5, ch14: 2, monthly: 96 });
  const n = packageDeliverables({ package: { id: 'social-natali' }, selection: { paid: ['natali-reel', 'natali-story'], free: {} } });
  assert.equal(n.collabs, 1);
  assert.equal(n.stories, 1);
});

test('renewal deadline never falls on a day off', () => {
  const c = { ...base, contract_end: '2027-09-29' };
  const procs = applicableProcesses(c);
  const d = resolveTime(procs.find((p) => p.id === 'p34').due, c, procs, {});
  assert.ok(weekdayIL(d) !== 5 && weekdayIL(d) !== 6, d.toISOString());
});

test('employee protocol details: who assigns the editor, Irit checks, Nirel brief', async () => {
  const { BRIEF_FIELDS, BRIEF_MUST } = await import('../app/protocol.js');
  const p22a = PROCESSES.find((p) => p.id === 'p22a');
  assert.deepEqual(p22a.owners, ['ofir']); // Ofir alone assigns the editor (protocol v9)
  assert.deepEqual(p22a.items.find((i) => i.key === 'p22a.drive').owners, ['lior']);
  assert.deepEqual(p22a.items.find((i) => i.key === 'p22a.irit').owners, ['irit']);
  const keys = PROCESSES.flatMap((p) => p.items.map((i) => i.key));
  for (const k of ['p02.team', 'p04.tasks', 'p17.plan']) assert.ok(keys.includes(k), k);
  assert.deepEqual(BRIEF_MUST, ['problem', 'change', 'keep', 'result']);
  assert.ok(BRIEF_FIELDS.some(([k]) => k === 'disliked'));
  for (const k of BRIEF_MUST) assert.ok(BRIEF_FIELDS.some(([f]) => f === k), k);
});

test('photographer: his own shoot-day processes, due around the shoot, in every round', () => {
  const c = { ...base, id: 'c', shoot_type: 'natali', shoot_at: '2026-10-05T10:00:00+03:00' };
  const mine = applicableProcesses(c).filter((p) => p.owners.includes('eli')).map((p) => p.id);
  assert.deepEqual(mine, ['p19b']); // v15: his day is two marks (17ב and 18ב left)
  // No time limit (the owner 27.12): it starts at the shoot and is never late.
  const now = at('2026-10-05T12:30:00+03:00');
  const s = clientState(c, {}, now).states.find((x) => x.proc.id === 'p19b');
  assert.equal(s.dueAt, null);
  assert.notEqual(clientState(c, {}, at('2026-12-01T12:00:00+02:00')).states.find((x) => x.proc.id === 'p19b').status, 'overdue');
  assert.equal(s.startAt.toISOString(), new Date('2026-10-05T10:00:00+03:00').toISOString());
  assert.deepEqual(openItemsFor('eli', c, {}, clientState(c, {}, now), now).map((x) => x.item.key), ['p19b.shot', 'p19b.drive']);
  assert.equal(PEOPLE.eli.name, 'אלי');
  const r2 = { ...c, rounds: [{ n: 2, shoot_type: 'dms', shoot_at: '2026-11-05T10:00:00+02:00' }] };
  assert.deepEqual(applicableProcesses(r2).filter((p) => p.owners.includes('eli')).map((p) => p.id), ['p19b', 'r2-p19b']);
});

test('role views: coming shoot days, "my clients", items of a taken shared process', async () => {
  const { SCOPE, scopeOf } = await import('../app/protocol.js');
  assert.equal(scopeOf(null), 'office'); // the owner
  for (const p of ['irit', 'lior', 'ofir']) assert.equal(scopeOf(p), 'office', p);
  for (const p of ['ilai', 'nirel', 'yariv', 'eli']) assert.equal(scopeOf(p), 'own', p);
  for (const p of ['nadia', 'anna']) assert.equal(scopeOf(p), 'office', p); // Nadia and Anna: managers since 8.12.2026
  assert.equal(scopeOf('someone-new'), 'own'); // unknown people see only their own work
  assert.ok(Object.keys(SCOPE).every((k) => PEOPLE[k]));

  const c = { ...base, id: 'c', shoot_type: 'dms', characterizer: 'ofir', char_at: '2026-10-01T12:00:00+03:00', shoot_at: '2026-10-12T10:00:00+03:00' };
  const now = at('2026-10-05T12:00:00+03:00');
  const st = clientState(c, {}, now);
  // The photographer: nothing to check yet, but the shoot day is coming (v15: his one process of that day).
  assert.deepEqual(openItemsFor('eli', c, {}, st, now), []);
  assert.deepEqual(upcomingFor('eli', c, st, now).map((s) => s.proc.id), ['p19b']);
  assert.deepEqual(upcomingFor('eli', c, st, now, 5), []); // beyond the window
  assert.equal(involves('eli', c, {}, st, now), true);
  // No shoot date: not his client yet.
  const noShoot = { ...c, shoot_at: null };
  assert.equal(involves('eli', noShoot, {}, clientState(noShoot, {}, now), now), false);
  // Editors: the client is theirs once assigned, not before.
  // (v16: Anna and Nadia share the accesses (5, 6) of every client, so Yariv is the example.)
  assert.equal(involves('yariv', c, {}, st, now), false);
  const edited = { ...c, editor: 'yariv' };
  assert.equal(involves('yariv', edited, {}, clientState(edited, {}, now), now), true);
  assert.equal(involves('nirel', edited, {}, clientState(edited, {}, now), now), false);
  const cancelled = { ...edited, status: 'cancelled' };
  assert.equal(involves('yariv', cancelled, {}, clientState(cancelled, {}, now), now), false);
  // Ilai works on a client whose processes of his have started, until his items there are done.
  assert.equal(involves('ilai', c, {}, st, now), true);
  const ilaiKeys = st.states.filter((s) => s.ready || s.startAt).flatMap((s) => itemsOf('ilai', s)).filter((i) => !i.optional).map((i) => i.key);
  const allDone = done(ilaiKeys, '2026-10-02T10:00:00+03:00');
  assert.equal(involves('ilai', c, allDone, clientState(c, allDone, now), now), false);
  // 22א is Ofir's alone (protocol v9): the assignment is his whatever was claimed before; Lior has nothing in it (v12).
  const p22a = (checks) => clientState(c, checks, now).states.find((s) => s.proc.id === 'p22a');
  assert.deepEqual(itemsOf('ofir', p22a({})).map((i) => i.key), ['p22a.load', 'p22a.assigned']);
  const claimed = { 'p22a.claim': { state: 'done', note: 'lior', at: '2026-10-02T10:00:00+03:00' } };
  assert.deepEqual(itemsOf('ofir', p22a(claimed)).map((i) => i.key), ['p22a.load', 'p22a.assigned']);
  assert.deepEqual(itemsOf('lior', p22a(claimed)).map((i) => i.key), []);
  assert.deepEqual(itemsOf(null, p22a({})), []);
});
