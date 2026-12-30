// Whoever is late keeps being reminded, the client's fix request reaches Irit, and the
// owners' end-of-day table at 19:00 (the owner's approval of 8.10.2026; docs/ops.md,
// section 48). Fixed Israel times; npm test runs this under UTC, New York and Jerusalem.
//   1  who holds a late item and who waits for it, read from the protocol and its hand-offs;
//   2  the ladder, step by step: "באיחור" at the deadline, the one who waits told once,
//      09:00 and 14:00 every working day, the managers after one business day, the owners
//      after two; an ordinary task follows the same ladder;
//   3  several late things at one moment are ONE message; a day's volume per person;
//   4  what is left out: landing, "ממתין ללקוח", a pause, the client's turn, a snooze,
//      the weekend, erev chag, Lior's shoot day, a process with its own deadline ring;
//   5  the fix request: Irit's ring and the wording of her item;
//   6  the 19:00 table: the rows, the totals, the empty day, landing, erev chag, the push.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeReminders, buildEnv, planDelivery, planDigests, summaryOf } from '../app/reminder-engine.js';
import { RULES, LATE_LADDER, LATE_BATCH_MINUTES, DIGESTS, ownerDigestAt, OWN_LATE, nextNagSlot, NAG_AT } from '../app/reminder-rules.js';
import { lateItems, lateWords, fixTaskOf, fixNote, FIX_ITEM_LABEL, CLIENT_TURN } from '../app/late-chain.js';
import { daySummary, headline, pushLines, waText, EOD, EMPTY_DAY } from '../app/day-summary.js';
import { PROCESSES } from '../app/protocol.js';
import { clientState, IMPORT_NOTE, waitNote } from '../app/protocol-logic.js';
import { importKeys } from '../app/client-open.js';
import { isOwnerView } from '../app/team-rules.js';
import { runTick } from '../supabase/functions/reminders/tick.js';
import { dateIL, partsIL } from '../app/tz.js';
import { clocksFor, fixAnswered } from '../app/clocks.js';
import { NEW_FOR_ALL } from '../app/new-system.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';
// The edge functions run the live system until the new one opens to all (docs/ops.md, section 167):
// these checks of the new server behaviour wait for NEW_FOR_ALL.
const SERVER_LIVE = !NEW_FOR_ALL && 'the server runs the live system until NEW_FOR_ALL (docs/ops.md, section 167)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const hhmm = (d) => { const p = partsIL(d); return `${p.day}.${p.month} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };
const STAFF = [
  { email: 'owner@x', person: null }, { email: 'owner2@x', person: null }, { email: 'irit@x', person: 'irit' }, { email: 'lior@x', person: 'lior' },
  { email: 'ofir@x', person: 'ofir' }, { email: 'ilai@x', person: 'ilai' }, { email: 'nadia@x', person: 'nadia' }, { email: 'eli@x', person: 'eli' },
];
let seq = 0;
const world = () => ({ clients: [], checks: {}, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], subscriptions: [], staff: STAFF, deals: [] });
function client(w, o = {}) {
  seq += 1;
  const c = {
    id: `c${seq}`, name: o.name || `לקוח ${seq}`, status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true,
    rounds: [], contract_end: '2027-12-31', deal_at: IL(2026, 9, 1, 10).toISOString(), created_by_email: 'irit@x', ...o,
  };
  w.clients.push(c);
  return c;
}
const mark = (w, c, key, at, note = null) => { (w.checks[c.id] ||= {})[key] = { client_id: c.id, item_key: key, state: 'done', note, at: at.toISOString(), by_email: 'x@x' }; };
const marks = (w, c, keys, at, note = null) => keys.forEach((k) => mark(w, c, k, at, note));
const itemsOf = (id) => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional).map((i) => i.key);
const importTo = (w, c, station, at = IL(2026, 9, 1, 9)) => marks(w, c, importKeys(station), at, IMPORT_NOTE);
const due = (w, now, log = []) => computeReminders({ ...w, now, log });
const of = (list, rule, person = null) => list.filter((r) => r.rule === rule && (!person || r.person === person));
const stepsOf = (list, rule) => of(list, rule).map((r) => `${r.step}@${r.person}:${r.level}`).sort();
const lateOf = (w, now) => lateItems({ clients: w.clients, checksOf: (c) => w.checks[c.id] || {}, stateOf: (c) => clientState(c, w.checks[c.id] || {}, now), tasks: w.tasks, personOf: (e) => STAFF.find((s) => s.email === e)?.person ?? null, now });

// A client whose characterization ended on Thursday 1.10.2026 at 12:00: the clocks of 5–10
// run from there (5 and 9 by 12:00 and 12:05, the 9 graphics, the Highlights and Meta by 14:00).
// Since section 162 (30.12.2026) none of them is late before the end of the next business day,
// Sunday 4.10 at 18:00 (the deal, 1.9, is long behind its domains' targets): late from Monday 5.10,
// and the ladder starts at 09:15 (the deadline and the grace, in office time).
function afterMeeting(w = world(), o = {}) {
  const c = client(w, { name: 'אלפא', char_at: IL(2026, 10, 1, 10).toISOString(), ...o });
  importTo(w, c, 'char');
  marks(w, c, itemsOf('p04'), IL(2026, 10, 1, 12));
  marks(w, c, itemsOf('p05b'), IL(2026, 10, 1, 12, 10)); // Irit sent the logins link on time (5ב, protocol v8)
  return { w, c };
}
// Everything of the meeting day done on time, but Ilai's 9 graphics.
function onlyGraphicsLate(o = {}) {
  const { w, c } = afterMeeting(world(), o);
  // (11 came in with the history, with no shoot date: marked again by hand it would be open, since protocol v8.)
  // (And the Zoom of the scripts, 13, due the third business day after the meeting: inside this test's week since it starts on 1.10.)
  for (const id of ['p05', 'p05b', 'p06', 'p08', 'p08b', 'p09', 'p10', 'p12a', 'p12', 'p13']) marks(w, c, itemsOf(id), IL(2026, 10, 1, 12, 30));
  return { w, c };
}

// ── 1. Who holds, who waits ─────────────────────────────────────────────────
test('who holds a late item and who waits for it come from the protocol: its items, its hand-offs and the clocks that start from it', { skip: LATE_SKIP }, () => {
  const { w, c } = afterMeeting();
  // Thursday's minutes are no lateness on Thursday afternoon (section 162).
  assert.deepEqual(lateOf(w, IL(2026, 10, 1, 15)).filter((x) => x.kind === 'proc'), []);
  const now = IL(2026, 10, 5, 10);
  const by = (num) => lateOf(w, now).find((x) => x.num === num);
  // 7: Ilai makes; Ofir checks after him (the hand-off "9 גרפיקות מוכנות" goes to him, protocol
  // v9), and Irit sends once he approved. Lior is not a waiter: he has no item in 7.
  assert.deepEqual([by('7').holders, by('7').waiters.sort()], [['ilai'], ['irit', 'ofir']]);
  // 5: the access is taken by the characterizer and Irit; the 30 minutes of 6 start from it, and
  // 6 is Ofir's since 28.10.2026 (Ilai waited here until then): he holds 5 already, so nobody waits.
  // (v13: Irit's item of 5, the vault, p05.vault, left the protocol: the characterizer holds it alone.)
  assert.deepEqual([by('5').holders.sort(), by('5').waiters], [['anna'], []]);
  // 8 is its owner's alone: nobody waits inside the protocol. (10, Lior's Meta check, left in v12.)
  assert.deepEqual([by('8').holders, by('10')], [['amit'], undefined]);
  assert.equal(hhmm(by('7').dueAt), '4.10 18:00'); // the end of the next business day
  assert.equal(hhmm(by('7').lateAt), '5.10 09:15'); // the deadline and the grace
  // Since 5.11.2026 (docs/ops.md, section 100) the rule `late` sends nothing: Ofir rings for his own
  // late process as everyone (`lateOwn.own`), and nobody gets a copy of someone else's.
  const at1415 = due(w, IL(2026, 10, 5, 9, 15));
  const told = (p, num) => at1415.filter((r) => r.person === p && /^late(Own)?$/.test(r.rule) && new RegExp(` ${num} · `).test(r.title)).map((r) => `${r.rule}.${r.step}`);
  // (v16, section 166: both became late overnight, so the 08:30 morning message told Amit and Ilai; no 09:15 ring.)
  assert.deepEqual([told('amit', '8'), told('lior', '10'), told('ilai', '7'), told('ofir', '7')], [[], [], [], []]);
  assert.equal(LATE_LADDER.graceMinutes, 15);
  // Ilai delivered a day late. The check is Ofir's alone, and it has its own clock from the
  // moment the graphics reach him (protocol v9: ten minutes on his fast ladder), so 7 is not late now.
  mark(w, c, 'p07.made', IL(2026, 10, 5, 9, 45));
  assert.equal(lateOf(w, IL(2026, 10, 5, 9, 50)).find((x) => x.num === '7'), undefined);
  const p7 = clientState(c, w.checks[c.id], IL(2026, 10, 5, 9, 50)).states.find((s) => s.proc.id === 'p07');
  // His ten minutes are the goal; late only from the end of the next business day (section 162).
  assert.deepEqual([hhmm(p7.goalAt), hhmm(p7.dueAt)], ['5.10 09:55', '6.10 18:00']);
  // Nobody is rung "באיחור", told "מתעכב" or reminded "עדיין באיחור" about work that just landed on them.
  assert.deepEqual(due(w, IL(2026, 10, 5, 9, 50)).filter((r) => /^late(Own|Nag)?$/.test(r.rule) && / 7 · /.test(`${r.title} ${r.body}`)), []);
  assert.equal(LATE_LADDER.tellWithinMinutes, 60);
  // His ten minutes passed: not late yet (section 162).
  assert.equal(lateOf(w, IL(2026, 10, 5, 10, 0)).find((x) => x.num === '7'), undefined);
  // Past the end of Tuesday it counts as his lateness (the tab and the owners' table read this), and
  // Irit and Ilai wait. Section 162: the fast ladder's minute rings stay silent, so the late ladder
  // of every late item rings for it from the business-day deadline on (not its own ladder any more).
  const fast = lateOf(w, IL(2026, 10, 7, 10, 0)).find((x) => x.num === '7');
  assert.deepEqual([fast.holders, fast.waiters.sort(), fast.fast, fast.ownLadder], [['ofir'], ['ilai', 'irit'], true, false]);
  const generic = (now) => due(w, now).filter((r) => /^late(Own|Nag)?$/.test(r.rule) && / 7 · /.test(`${r.title} ${r.body}`)).map((r) => `${r.rule}.${r.step}@${r.person}`);
  assert.deepEqual(generic(IL(2026, 10, 6, 17, 59)), []); // before the deadline: nothing
  // (v16: it became late overnight, so the 08:30 morning message told him; the 14:00 reminder rings him.)
  assert.ok(!generic(IL(2026, 10, 7, 9, 15)).some((x) => x.startsWith('lateOwn.') && x.endsWith('@ofir')));
  assert.ok(generic(IL(2026, 10, 7, 14, 0)).some((x) => x.endsWith('@ofir')), 'the late ladder rings him after the deadline');
  // He approves on Wednesday at 10:30: the sending is Irit's, two office hours from his approval (12:30),
  // late from the end of the next business day (Thursday 8.10 18:00): Sunday 11.10, from 09:15.
  marks(w, c, itemsOf('p07').filter((k) => k.startsWith('p07.r.') || k === 'p07.ofir'), IL(2026, 10, 7, 10, 30));
  assert.equal(lateOf(w, IL(2026, 10, 7, 11)).find((x) => x.num === '7'), undefined);
  assert.equal(lateOf(w, IL(2026, 10, 8, 19)).find((x) => x.num === '7'), undefined);
  // (Ilai waits again: his upload, 7ב, starts when the client approves.)
  const after = lateOf(w, IL(2026, 10, 11, 9, 30)).find((x) => x.num === '7');
  assert.deepEqual([after.holders, after.waiters, hhmm(after.lateAt), after.fast], [['irit'], ['ilai'], '11.10 09:15', false]);
  const at12 = due(w, IL(2026, 10, 11, 9, 15)).filter((r) => / 7 · /.test(r.title));
  // (v16: late since the weekend, so Sunday's 08:30 morning message tells her; no 09:15 ring.)
  assert.deepEqual(at12.filter((r) => r.rule === 'lateOwn').map((r) => `${r.step}@${r.person}`).sort(), []);
  assert.deepEqual(at12.filter((r) => r.rule === 'late').map((r) => r.person).sort(), []);
  const nagTo = (now) => due(w, now).filter((r) => r.rule === 'lateNag' && / 7 · /.test(`${r.title} ${r.body}`)).map((r) => r.person).sort();
  assert.deepEqual(nagTo(IL(2026, 10, 11, 9, 0)), []);
  assert.deepEqual(nagTo(IL(2026, 10, 11, 14, 0)), ['irit']);
  // Sent to the client: it is the client's turn, nobody in the office holds it ("תקוע", not late).
  mark(w, c, 'p07.sent', IL(2026, 10, 11, 13));
  const sent = lateOf(w, IL(2026, 10, 11, 14)).find((x) => x.num === '7');
  assert.deepEqual([sent.holders, sent.waiters, sent.clientTurn], [[], [], true]);
  assert.ok(CLIENT_TURN.has('p07.approved') && CLIENT_TURN.has('p27.approved') && CLIENT_TURN.has('p13.approved'));
});

test('the editing: the editor holds 22 and 24, and Ofir (quality control) waits for the hand-over', { skip: LATE_SKIP }, () => {
  const w = world();
  const c = client(w, { editor: 'nadia', shoot_at: IL(2026, 10, 15, 11).toISOString() });
  importTo(w, c, 'post');
  for (const id of ['p22a', 'p22', 'p24', 'p25', 'p26', 'p27', 'p28', 'p29', 'p30']) for (const i of PROCESSES.find((p) => p.id === id).items) delete w.checks[c.id][i.key];
  marks(w, c, itemsOf('p22a'), IL(2026, 10, 18, 10)); // assigned Sunday: due the end of Wednesday 21.10 (the goal)
  // (Ofir's own items inside 22 and 24, the drive and the folder, are done.)
  for (const id of ['p22', 'p24']) for (const i of PROCESSES.find((p) => p.id === id).items) if ((i.owners || []).includes('ofir')) mark(w, c, i.key, IL(2026, 10, 18, 11));
  // Late by the domain only (section 162): 14 business days from the shoot day, Wednesday 4.11.
  assert.equal(lateOf(w, IL(2026, 10, 22, 10)).find((x) => x.num === '22'), undefined);
  const late = lateOf(w, IL(2026, 11, 5, 10));
  const p22 = late.find((x) => x.num === '22');
  const p24 = late.find((x) => x.num === '24');
  assert.deepEqual(p22.holders, ['nadia']);
  assert.deepEqual([p24.holders, p24.waiters], [['nadia'], ['ofir']]);
});

// ── 2. The ladder ───────────────────────────────────────────────────────────
test('the ladder of a late item: "באיחור" when the deadline passes, the one who waits told once, 09:00 and 14:00 every working day, the managers after one business day, the owners after two', { skip: LATE_SKIP }, () => {
  const { w, c } = onlyGraphicsLate();
  const log = [];
  const at = (now) => { const got = due(w, now, log); log.push(...got.map((r) => ({ key: r.key }))); return got; };
  // The 9 graphics were due on Thursday 1.10 at 14:00: late from the end of Sunday 4.10 (section 162).
  // Thursday afternoon and Sunday: nothing of the ladder. Monday before the grace: nothing either.
  assert.deepEqual(stepsOf(at(IL(2026, 10, 1, 14, 15)), 'lateOwn'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 4, 18, 30)), 'lateOwn'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 5, 9, 14)), 'lateOwn'), []);
  const first = at(IL(2026, 10, 5, 9, 15));
  // v16 (section 166): it became late overnight, so the 08:30 morning message already told Ilai:
  // no "באיחור" ring at 09:15, and nobody else rings (since 5.11.2026, section 100).
  assert.deepEqual(stepsOf(first, 'lateOwn'), []);
  assert.deepEqual(stepsOf(first, 'late'), []);
  // (Its words, when it does ring: the same deadline, then the 14:00 reminder; the morning one is the message.)
  const x7 = lateOf(w, IL(2026, 10, 5, 9, 15)).find((x) => x.num === '7');
  const ownStep = RULES.find((r) => r.id === 'lateOwn').steps.find((s) => s.id === 'own');
  assert.equal(ownStep.title({ name: 'אלפא', x: x7 }), 'באיחור: אלפא · 7 · הכנת 9 גרפיקות ראשונות');
  assert.match(ownStep.body({ name: 'אלפא', x: x7 }, { now: IL(2026, 10, 5, 9, 15) }), /^היעד היה .*18:00\. תזכורת בבוקר וב־14:00 בכל יום עבודה, עד שזה מסומן\.$/);
  assert.equal(ownStep.batch, true);
  // The same morning: no reminder; at 14:00 the first one (it became late before it).
  assert.deepEqual(stepsOf(at(IL(2026, 10, 5, 11)), 'lateNag'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 5, 14, 0)), 'lateNag'), ['d2026-10-05.1400@ilai:ring']);
  // Tuesday: the 08:30 morning reminder carries it (section 166), so no 09:00 ring; 14:00 one ring, and nothing in between.
  assert.deepEqual(NAG_AT, ['14:00']);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 6, 8, 59)), 'lateNag'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 6, 9, 0)), 'lateNag'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 6, 11)), 'lateNag'), []);
  const two = at(IL(2026, 10, 6, 14, 0));
  assert.deepEqual(stepsOf(two, 'lateNag'), ['d2026-10-06.1400@ilai:ring']);
  assert.equal(of(two, 'lateNag')[0].title, 'עדיין באיחור: אלפא · 7 · הכנת 9 גרפיקות ראשונות');
  assert.match(of(two, 'lateNag')[0].body, /^באיחור 2 ימי עסקים\. מסמנים ב״המשימות שלי״/);
  // One full business day late, then two: since 5.11.2026 no ring to the managers or the owners (their 19:00 table has it).
  assert.deepEqual(stepsOf(at(IL(2026, 10, 6, 14, 15)), 'lateOwn'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 7, 8, 59)), 'lateOwn'), []);
  const mgr = at(IL(2026, 10, 7, 9, 0));
  assert.deepEqual(stepsOf(mgr, 'lateOwn'), []);
  assert.equal(hhmm(nextNagSlot(IL(2026, 10, 6, 14, 15))), '7.10 09:00');
  assert.equal(hhmm(nextNagSlot(IL(2026, 10, 8, 14, 1))), '11.10 09:00'); // Thursday afternoon: Sunday
  assert.equal(hhmm(nextNagSlot(IL(2027, 4, 21, 9, 15))), '25.4 09:00');  // erev Pesach after 09:00: after the holiday and the weekend
  at(IL(2026, 10, 7, 14, 0));
  assert.deepEqual(stepsOf(at(IL(2026, 10, 7, 14, 15)), 'lateOwn'), []);
  const owner = at(IL(2026, 10, 8, 9, 0));
  assert.deepEqual(stepsOf(owner, 'lateOwn'), []);
  // Thursday as every day; Friday and Saturday nothing; Sunday again. Until it is done.
  assert.deepEqual(stepsOf(at(IL(2026, 10, 8, 14, 0)), 'lateNag'), ['d2026-10-08.1400@ilai:ring']);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 9, 14, 0)), 'lateNag'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 10, 14, 0)), 'lateNag'), []);
  assert.deepEqual(stepsOf(at(IL(2026, 10, 11, 14, 0)), 'lateNag').filter((s) => s.includes('@ilai')), ['d2026-10-11.1400@ilai:ring']);
  mark(w, c, 'p07.made', IL(2026, 10, 11, 14, 10));
  // Done: Ilai's ladder stops. The check he handed on is Ofir's, on the fast ladder of protocol v9
  // (its own rings: tests/fast-ladder.test.mjs): the reminder of 14:00 says nothing of 7 to anybody.
  const done = at(IL(2026, 10, 12, 14, 0));
  assert.deepEqual(of(done, 'lateNag').filter((r) => / 7 · /.test(`${r.title} ${r.body}`)), []);
  assert.deepEqual(of(done, 'lateNag').filter((r) => ['irit', 'ilai', 'ofir'].includes(r.person)), []);
  assert.deepEqual(stepsOf(done, 'lateOwn'), []);
  // The numbers are data.
  assert.deepEqual(LATE_LADDER, { graceMinutes: 15, tellWithinMinutes: 60, nagAt: ['09:00', '14:00'], managerAfter: 1, ownerAfter: 2, managers: ['ofir', 'lior'], listMax: 6 });
  for (const id of ['lateOwn', 'lateNag']) assert.ok(RULES.some((r) => r.id === id), id);
});

test('an ordinary task (a decision\'s task too) that stays open past its due day follows the same ladder; whoever opened it is the one who waits', { skip: LATE_SKIP }, () => {
  const w = world();
  const c = client(w, { name: 'מאפייה' });
  importTo(w, c, 'ongoing');
  // Lior decided an exception and opened the next action for Irit, due Monday 5.10.
  w.tasks.push({ id: 't1', client_id: c.id, title: 'לתאם צילום המלצה', owner: 'irit', due_on: '2026-10-05', urgent: false, source: 'manual', created_at: IL(2026, 10, 4, 11).toISOString(), created_by_email: 'nadia@x' });
  const log = [];
  const at = (now) => { const got = due(w, now, log).filter((r) => /^(lateOwn|lateNag|task)$/.test(r.rule)); log.push(...got.map((r) => ({ key: r.key }))); return got.map((r) => `${r.rule}.${r.step}@${r.person}:${r.level}`).sort(); };
  at(IL(2026, 10, 5, 8, 30));
  assert.deepEqual(at(IL(2026, 10, 5, 19)), []); // the due day itself: not late
  assert.deepEqual(at(IL(2026, 10, 6, 9, 14)), []);
  // Tuesday 09:15: it became late overnight, so Irit's 08:30 morning reminder said it (section 166): no ring of its own.
  assert.deepEqual(at(IL(2026, 10, 6, 9, 15)), []);
  assert.deepEqual(at(IL(2026, 10, 6, 14, 0)), ['lateNag.d2026-10-06.1400@irit:ring']);
  assert.deepEqual(at(IL(2026, 10, 7, 9, 0)), []);
  assert.deepEqual(at(IL(2026, 10, 7, 9, 15)), []);
  // A full business day late, then two: nothing to the managers or the owners (since 5.11.2026).
  assert.deepEqual(at(IL(2026, 10, 7, 14, 0)), ['lateNag.d2026-10-07.1400@irit:ring']);
  assert.deepEqual(at(IL(2026, 10, 8, 14, 0)), ['lateNag.d2026-10-08.1400@irit:ring']);
  // Weeks later it still rings every day (it used to be mentioned once and forgotten).
  assert.deepEqual(at(IL(2026, 11, 2, 14, 0)), ['lateNag.d2026-11-02.1400@irit:ring']);
  assert.match(due(w, IL(2026, 11, 2, 14, 0)).find((r) => r.rule === 'lateNag').body, /^באיחור 20 ימי עסקים/);
  w.tasks[0].done_at = IL(2026, 11, 2, 15).toISOString();
  assert.deepEqual(at(IL(2026, 11, 3, 14, 0)), []);
  // A task of a manager himself: no manager ring for it either (since 5.11.2026 there is none).
  const w2 = world();
  const c2 = client(w2);
  importTo(w2, c2, 'ongoing');
  w2.tasks.push({ id: 't2', client_id: c2.id, title: 'לבדוק קמפיין', owner: 'lior', due_on: '2026-10-05', urgent: false, created_at: IL(2026, 10, 4, 11).toISOString(), created_by_email: 'lior@x' });
  assert.deepEqual(due(w2, IL(2026, 10, 7, 14, 0)).filter((r) => r.rule === 'lateOwn' && r.step === 'mgr').map((r) => r.person), []);
});

// ── 3. One message, and the day's volume ────────────────────────────────────
const KEY = 'B'.repeat(87);
function fakeDb(w) {
  let clock = new Date();
  const db = {
    log: [], nextId: 1,
    subs: STAFF.map((s, i) => ({ id: `s${i}`, email: s.email, endpoint: `https://push.test/${s.email}`, p256dh: KEY, auth: 'A'.repeat(22), fail_count: 0 })),
    at(now) { clock = now; return db; },
    async load() { return { ...w, checks: Object.values(w.checks).flatMap((x) => Object.values(x)), subscriptions: db.subs.map((s) => ({ ...s })), log: db.log.map((r) => ({ ...r })) }; },
    async known(keys) { const set = new Set(keys); return new Set(db.log.map((r) => r.key).filter((k) => set.has(k))); },
    async insertLog(rows) {
      const out = [];
      for (const r of rows) {
        // The table's own checks (20260930110000_reminders.sql): a new rule must fit them.
        assert.ok(/^[a-zA-Z0-9]+$/.test(r.rule) && r.key.length <= 400 && r.title.length <= 300 && ['ring', 'quiet', 'digest', 'board'].includes(r.level), JSON.stringify(r));
        assert.ok(r.ref === null || /^(r[0-9]+\.)?p[0-9]+[ab]?$/.test(r.ref), r.ref);
        if (db.log.some((x) => x.key === r.key)) continue;
        const row = { id: db.nextId++, created_at: clock.toISOString(), claimed_at: clock.toISOString(), attempts: 0, read_at: null, digest_key: null, ...r };
        db.log.push(row);
        out.push({ ...row });
      }
      return out;
    },
    async reclaim() { return []; },
    async updateLog(ids, patch) { for (const r of db.log) if (ids.includes(r.id)) Object.assign(r, patch); },
    async subscriptionOk() {}, async subscriptionFailed() {}, async removeSubscription() {},
  };
  return db;
}
function phones() {
  const sent = [];
  const push = async (sub, payload, opts) => { sent.push({ to: sub.endpoint.split('/').pop().split('@')[0], at: null, ...JSON.parse(payload), urgency: opts.urgency }); return { ok: true, status: 201 }; };
  return { push, sent };
}
// Every minute of the office's day, as the cron does.
async function runDay(db, push, sent, y, m, d, from = [8, 0], to = [19, 30]) {
  for (let t = IL(y, m, d, ...from); t <= IL(y, m, d, ...to); t = new Date(t.getTime() + 6e4)) {
    const before = sent.length;
    await runTick({ db: db.at(t), push, now: t });
    for (const s of sent.slice(before)) s.at = hhmm(t);
  }
}
const fiveLateEach = (dueOn) => {
  const w = world();
  const c = client(w, { name: 'גמא' });
  importTo(w, c, 'ongoing');
  for (const p of ['irit', 'ilai', 'nadia']) for (let i = 1; i <= 5; i += 1) w.tasks.push({ id: `${p}${i}`, client_id: c.id, title: `משימה ${i} של ${p}`, owner: p, due_on: dueOn, urgent: false, created_at: IL(2026, 9, 20, 11).toISOString(), created_by_email: 'owner@x' });
  return w;
};

test('several things that became late overnight are ONE morning message with the list, not one per item (section 166)', { skip: SERVER_LIVE }, async () => {
  const w = fiveLateEach('2026-10-05'); // due Monday: late from Tuesday morning
  const db = fakeDb(w);
  const { push, sent } = phones();
  await runDay(db, push, sent, 2026, 10, 6, [8, 30], [9, 20]);
  const irit = sent.filter((s) => s.to === 'irit');
  assert.equal(irit.length, 1, irit.map((s) => `${s.at} ${s.title}`).join(' | '));
  assert.equal(irit[0].title, 'הבוקר שלך: 5 באיחור');
  assert.equal(irit[0].at, '6.10 08:30');
  assert.match(irit[0].body, /^באיחור אצלך \(5\):\nגמא · משימה 1 של irit · עבר יום עבודה אחד\nגמא · משימה 2 של irit · עבר יום עבודה אחד\nגמא · משימה 3 של irit · עבר יום עבודה אחד\nגמא · משימה 4 של irit · עבר יום עבודה אחד\nועוד 1\n/);
  // No "באיחור" ring of its own at 09:15: the morning said it.
  assert.equal(db.log.filter((r) => r.rule === 'lateOwn' && r.person === 'irit' && r.status === 'sent').length, 0);
  // Ofir and Lior: nothing about other people's lateness since 5.11.2026 (docs/ops.md, section 100).
  assert.deepEqual(sent.filter((s) => s.to === 'lior' && /איחור/.test(s.title)).map((s) => s.title), []);
  assert.deepEqual(sent.filter((s) => s.to === 'ofir' && /איחור/.test(`${s.title} ${s.body}`)).map((s) => s.title), []);
  assert.equal(LATE_BATCH_MINUTES, 30);
});

test('the volume of a day: with 5 late items each, a person gets the two daily reminders and one "became late" ring, never a message per item', { skip: SERVER_LIVE }, async () => {
  // Day 1 (Tuesday 6.10): the day they become late. Day 2: a full day of lateness. Day 3: the owners' day.
  const w = fiveLateEach('2026-10-05');
  const db = fakeDb(w);
  const { push, sent } = phones();
  const day = async (d) => { const from = sent.length; await runDay(db, push, sent, 2026, 10, d); return sent.slice(from); };
  // (What is about lateness, and the daily digests; the office's other rings of the day are not this test's.)
  const about = (list, p) => list.filter((s) => s.to === p && /איחור|תקציר בוקר|סיכום היום/.test(s.title)).map((s) => `${s.at.split(' ')[1]} ${s.title}`);
  const d1 = await day(6);
  // The late person (section 166): the morning reminder with what is late, and the 14:00 reminder.
  for (const p of ['irit', 'ilai', 'nadia']) assert.deepEqual(about(d1, p), ['08:30 הבוקר שלך: 5 באיחור', '14:00 5 דברים באיחור אצלך'], p);
  // Ofir: no 08:30 line of his own (the pass is Irit's since 26.10.2026), and no notes of other people's lateness since 5.11.2026.
  assert.deepEqual(about(d1, 'ofir'), []);
  assert.deepEqual(about(d1, 'owner'), ['19:00 סיכום היום']);
  assert.equal(d1.filter((s) => s.to === 'owner2').length, 1); // both owners
  assert.match(d1.find((s) => s.to === 'owner').body, /^היום: 15 באיחור אצל 3 עובדים, כל מה שהיה להיום בוצע\n/);
  const d2 = await day(7);
  for (const p of ['irit', 'ilai', 'nadia']) assert.deepEqual(about(d2, p), ['08:30 הבוקר שלך: 5 באיחור', '14:00 5 דברים באיחור אצלך'], p);
  // The managers and the owners: no ring about other people's lateness (since 5.11.2026); the 19:00 table has it.
  assert.deepEqual(about(d2, 'ofir').filter((t) => /איחור/.test(t)), []);
  assert.deepEqual(about(d2, 'lior').filter((t) => /איחור/.test(t)), []);
  const d3 = await day(8);
  assert.deepEqual(about(d3, 'owner').filter((t) => !/סיכום היום/.test(t)), []);
  assert.ok(about(d3, 'owner').some((t) => /^19:00 סיכום היום/.test(t)));
  // Over the three days nobody got more than the two reminders and one batch about lateness a day.
  for (const list of [d1, d2, d3]) {
    for (const p of ['irit', 'ilai', 'nadia', 'ofir', 'lior']) {
      const lateness = list.filter((s) => s.to === p && /איחור/.test(s.title));
      assert.ok(lateness.length <= 3, `${p}: ${lateness.map((s) => s.title).join(' | ')}`);
    }
  }
  // The body of the reminder names the first six and counts the rest (5 here: all named).
  assert.equal(d2.find((s) => s.to === 'irit' && s.at.endsWith('14:00') && /באיחור אצלך/.test(s.title)).body.split('\n').length, 6);
});

test('a deploy on old data: what has been late for days sends no "became late" ring and no manager ring; each late person gets the one grouped reminder', { skip: SERVER_LIVE }, async () => {
  const w = fiveLateEach('2026-09-24'); // late for more than a week
  const db = fakeDb(w);
  const { push, sent } = phones();
  await runDay(db, push, sent, 2026, 10, 6);
  const titles = (p) => sent.filter((s) => s.to === p && /איחור|תקציר בוקר|סיכום היום/.test(s.title)).map((s) => s.title);
  for (const p of ['irit', 'ilai', 'nadia']) assert.deepEqual(titles(p), ['הבוקר שלך: 5 באיחור', '5 דברים באיחור אצלך'], p);
  assert.deepEqual([titles('ofir'), titles('lior')].map((t) => t.filter((x) => /איחור/.test(x))), [[], []]);
  assert.deepEqual(titles('owner'), ['סיכום היום']);
  assert.ok(db.log.filter((r) => r.rule === 'lateOwn').every((r) => r.status === 'suppressed' && r.reason === 'stale'));
});

// ── 4. What is left out ─────────────────────────────────────────────────────
test('not for a client in landing, not while "ממתין ללקוח" or a pause, not on the weekend; erev chag has the morning only; a snooze holds it', { skip: LATE_SKIP }, () => {
  const ladder = (w, now) => due(w, now).filter((r) => r.rule === 'lateOwn' || r.rule === 'lateNag').map((r) => `${r.rule}.${r.step}@${r.person}`);
  const tue = IL(2026, 10, 6, 14, 0);
  const base = onlyGraphicsLate();
  assert.ok(ladder(base.w, tue).includes('lateNag.d2026-10-06.1400@ilai'));
  // In landing: nothing of it, and nothing in the table (ops §41).
  const landing = onlyGraphicsLate({ landing: true });
  assert.deepEqual(ladder(landing.w, tue), []);
  assert.equal(summaryOf(buildEnv({ ...landing.w, now: tue })).empty, true);
  // "ממתין ללקוח" on the process: the clock stopped, and so did the reminders.
  const waiting = onlyGraphicsLate();
  mark(waiting.w, waiting.c, 'p07.wait', IL(2026, 10, 5, 13), waitNote('הלקוח לא שלח לוגו', null));
  assert.deepEqual(ladder(waiting.w, tue), []);
  // "לדחות עד…" on the process: held until that moment.
  const snoozed = onlyGraphicsLate();
  mark(snoozed.w, snoozed.c, 'p07.snooze', IL(2026, 10, 6, 8), IL(2026, 10, 7, 12).toISOString());
  assert.deepEqual(ladder(snoozed.w, tue).filter((k) => k.startsWith('lateNag')), []);
  assert.ok(ladder(snoozed.w, IL(2026, 10, 7, 14, 0)).includes('lateNag.d2026-10-07.1400@ilai'));
  // Erev Pesach (Wednesday 21.4.2027, the window ends at 13:00): the 08:30 morning reminder says it (section 166),
  // so no 09:00 ring, and 14:00 does not exist.
  const erev = world();
  const ce = client(erev, { name: 'חג' });
  importTo(erev, ce, 'ongoing');
  erev.tasks.push({ id: 'e1', client_id: ce.id, title: 'משימה', owner: 'irit', due_on: '2027-04-19', urgent: false, created_at: IL(2027, 4, 18, 11).toISOString(), created_by_email: 'lior@x' });
  assert.deepEqual(ladder(erev, IL(2027, 4, 21, 9, 0)).filter((k) => k.startsWith('lateNag')), []);
  const erevMorning = planDigests({ env: buildEnv({ ...erev, now: IL(2027, 4, 21, 8, 30) }), log: [], active: new Set(), lookahead: [] }).find((d) => d.person === 'irit');
  assert.match(erevMorning.lines.join('\n'), /^באיחור אצלך:\nחג · משימה · /);
  assert.deepEqual(ladder(erev, IL(2027, 4, 21, 14, 0)).filter((k) => k.includes('.1400')), []);
  assert.deepEqual(ladder(erev, IL(2027, 4, 22, 9, 0)).filter((k) => k.startsWith('lateNag')), []); // the holiday itself
  // The reminder is never one line inside the 08:30 digest: it is not folded into it.
  const fold = computeReminders({ ...base.w, now: IL(2026, 10, 6, 8, 30), until: IL(2026, 10, 6, 9, 30) }).filter((r) => r.rule === 'lateNag');
  assert.deepEqual(fold.map((r) => r.noFold), []);
  const nine = due(base.w, IL(2026, 10, 6, 14, 0)).find((r) => r.rule === 'lateNag');
  assert.equal(nine.noFold, true);
  const digests = planDigests({ env: buildEnv({ ...base.w, now: IL(2026, 10, 6, 8, 30) }), log: [], active: new Set(), lookahead: [{ ...nine, at: IL(2026, 10, 6, 9, 0) }] });
  assert.deepEqual(digests.filter((d) => d.person === 'ilai').flatMap((d) => d.fold || []), []);
  // Outside the sending hours and on Lior's shoot day it waits like every ring.
  const [night] = planDelivery({ reminders: [{ ...nine, at: IL(2026, 10, 6, 20) }], now: IL(2026, 10, 6, 20) });
  assert.deepEqual([night.status, night.reason], ['queued', 'quiet_hours']);
  const [held] = planDelivery({ reminders: [{ ...nine, person: 'lior' }], now: IL(2026, 10, 6, 9, 0), liorShoot: { active: true, cids: new Set(['other']) } });
  assert.deepEqual([held.status, held.reason], ['queued', 'shoot_mode']);
});

test('the client\'s fixes (27) are not the editor\'s before the client answered, even when the videos were never marked sent (Nirel, 8.11.2026)', { skip: LATE_SKIP }, () => {
  const w = world();
  // (Shot in August: the editing's domain target, 14 business days from the shoot, is long behind, so 27 is late by its own deadline; section 162.)
  const c = client(w, { name: 'מוסך', editor: 'nirel', shoot_type: 'natali', shoot_at: IL(2026, 8, 20, 11).toISOString() });
  importTo(w, c, 'ongoing');
  for (const k of ['p26.sent', 'p26.call', 'p27.approved', 'p27.final', 'p27.fixes', 'p27.toilai', 'p27.notes', 'p28.scheduled', 'p29.filled', 'p29.sent']) delete w.checks[c.id][k];
  for (const id of ['p28', 'p29']) for (const k of itemsOf(id)) delete w.checks[c.id][k];
  mark(w, c, 'p22a.assigned', IL(2026, 10, 12, 10)); // 27's day 4 ends on Sunday 18.10
  const now = IL(2026, 10, 21, 9, 30);
  const p27 = lateOf(w, now).find((x) => x.num === '27');
  assert.ok(!p27 || !p27.holders.includes('nirel'), 'nothing of 27 is Nirel\'s');
  assert.deepEqual(due(w, now).filter((r) => r.person === 'nirel' && /27 ·/.test(`${r.title}${r.body}`)), []);
  // The client answers with notes: the fixes are Nirel's again, with 27's own deadline.
  mark(w, c, 'p26.sent', IL(2026, 10, 19, 9));
  mark(w, c, 'p27.notes', IL(2026, 10, 20, 10), 'סרטון 2: לקצר');
  assert.ok(lateOf(w, now).find((x) => x.num === '27').holders.includes('nirel'));
});

test('the client\'s turn: work that was sent and waits for the client is nobody\'s lateness, also when it is only inherited (report 4.7); a fix request makes it work again', { skip: LATE_SKIP }, () => {
  const w = world();
  // (Shot in August: the editing's domain target, 14 business days from the shoot, is long behind, so 27 is late by its own deadline; section 162.)
  const c = client(w, { name: 'דקל', editor: 'nadia', shoot_at: IL(2026, 8, 20, 11).toISOString() });
  importTo(w, c, 'ongoing');
  for (const k of ['p26.sent', 'p27.approved', 'p27.final', 'p27.fixes', 'p27.toilai', 'p27.notes', 'p28.scheduled', 'p29.filled', 'p29.sent']) delete w.checks[c.id][k];
  for (const id of ['p28', 'p29']) for (const k of itemsOf(id)) delete w.checks[c.id][k];
  mark(w, c, 'p22a.assigned', IL(2026, 10, 12, 10)); // day 4 ends on Sunday 18.10
  mark(w, c, 'p26.sent', IL(2026, 10, 19, 9, 30));    // the editing ran late; sent to the client on Monday
  const now = IL(2026, 10, 19, 14, 0);
  const p27 = lateOf(w, now).find((x) => x.num === '27');
  assert.deepEqual([p27.clientTurn, p27.holders, p27.waiters], [true, [], []]);
  // Irit is no longer rung to call the client who did not answer (v13: the call, 7/23/26, left the protocol; CALL_CLOCKS).
  assert.equal(due(w, now).filter((r) => r.rule === 'answer' && r.person === 'irit').length, 0);
  assert.deepEqual(due(w, now).filter((r) => (r.rule === 'lateOwn' || r.rule === 'lateNag') && /27 ·/.test(`${r.title}${r.body}`)), []);
  // Ofir and Lior are not told "באיחור: … · נדיה" either: nobody in the office is late there.
  assert.deepEqual(due(w, now).filter((r) => r.rule === 'late' && / 27 · /.test(r.title)), []);
  // In the owners' table it is listed apart, and counted for nobody.
  const sum = summaryOf(buildEnv({ ...w, now }));
  assert.deepEqual(sum.waiting.map((x) => x.what), ['27 · תיקוני הלקוח וסגירת העריכה']);
  assert.equal(sum.items.filter((x) => /^27 /.test(x.what)).length, 0);
  // The client asks for a fix on the status page (Tuesday 10:00): the task is Nadia's, due the same day.
  mark(w, c, 'p27.notes', IL(2026, 10, 20, 10), JSON.stringify({ text: 'סרטון 3: להחליף מוזיקה', via: 'status' }));
  w.tasks.push({ id: 'fix1', client_id: c.id, title: 'תיקון לבקשת הלקוח: הסרטונים · סבב 1', owner: 'nadia', due_on: '2026-10-20', urgent: false, source: 'client_fix', created_at: IL(2026, 10, 20, 10).toISOString(), created_by_email: '', brief: { problem: 'סרטון 3: להחליף מוזיקה', item: 'videos', item_key: 'p27.approved', round: 1, notes_marked: true } });
  const at10 = due(w, IL(2026, 10, 20, 10, 1));
  // The old deadline of 27 is not announced to Ofir and Lior as Nadia's lateness in the minute the client asks.
  assert.deepEqual(at10.filter((r) => r.rule === 'late' && / 27 · /.test(r.title)), []);
  // Nadia rings as before (the protocol's own ladder), and Irit rings at the same moment with the client's words.
  assert.deepEqual(at10.filter((r) => r.rule === 'clientFixes').map((r) => `${r.person}:${r.level}`), ['nadia:ring']);
  const irit = at10.find((r) => r.rule === 'clientFix' && r.person === 'irit');
  assert.deepEqual([irit.level, irit.title], ['ring', 'הלקוח ביקש תיקון: דקל']);
  assert.match(irit.body, /^הלקוח כתב: ״סרטון 3: להחליף מוזיקה״\. לברר שההערות ברורות ולתעד\. נדיה מתקן\/ת עד ג׳ 20\.10\.$/);
  // A fix request is an answer: the "client did not answer, call" ring and clock of that sending stop.
  assert.deepEqual(at10.filter((r) => r.rule === 'answer'), []);
  const clocks = (tasks) => clocksFor('irit', w.clients, w.checks, { now: IL(2026, 10, 20, 10, 1), tasks }).filter((x) => x.kind === 'answer').length;
  assert.equal(clocks(w.tasks), 0);
  assert.equal(fixAnswered(w.tasks, c.id, 'p27.approved', IL(2026, 10, 19, 9, 30)), true);
  assert.equal(fixAnswered(w.tasks, c.id, 'p27.approved', IL(2026, 10, 21, 9, 30)), false); // sent again after the fix: a new wait
  // Her item says what there is to do, with the client's words under it, until the fix is done.
  assert.equal(FIX_ITEM_LABEL, 'הלקוח ביקש תיקונים: לברר ולתעד');
  assert.equal(fixTaskOf(w.tasks, c.id, 'p27.approved').id, 'fix1');
  assert.equal(fixTaskOf(w.tasks, c.id, 'p07.approved'), null);
  assert.equal(fixNote(w.tasks[0], () => 'נדיה'), 'הלקוח כתב: ״סרטון 3: להחליף מוזיקה״. נדיה מתקן/ת. מסמנים כאן רק כשהלקוח מאשר אחרי התיקון.');
  // The fix has its own due day. Since protocol v10 it is also the deadline of 27 itself, counted
  // from the moment the notes were recorded (10:00, so that day's close): 27 is not late meanwhile…
  assert.equal(lateOf(w, IL(2026, 10, 20, 14)).find((x) => x.num === '27'), undefined);
  // …and past it, the old deadline is not rung on the editor: the fix's task carries the lateness.
  const p27b = lateOf(w, IL(2026, 10, 21, 9)).find((x) => x.num === '27');
  assert.deepEqual([p27b.clientTurn, p27b.holders, p27b.fixing], [false, [], true]);
  // …and when the fix is late (Wednesday 09:15), Nadia rings (Irit, who waits, is not told since 5.11.2026).
  const wed = due(w, IL(2026, 10, 21, 9, 15), at10.map((r) => ({ key: r.key }))).filter((r) => r.rule === 'lateOwn');
  // (v16: lateness that began overnight is told in the 08:30 morning message, not rung again at 09:15.)
  assert.deepEqual(wed.map((r) => `${r.step}@${r.person}:${r.level}`).sort(), []);
  assert.equal(lateOf(w, IL(2026, 10, 21, 9, 15)).some((x) => x.fixing), true);
  // Fixed: the task closes and the item is the approval again.
  w.tasks[0].done_at = IL(2026, 10, 21, 11).toISOString();
  assert.equal(fixTaskOf(w.tasks, c.id, 'p27.approved'), null);
});

test('a process whose own ladder rings at its deadline gets no second "באיחור" then, and joins the reminders from the next day; process 3 with no date keeps its own daily ring', { skip: LATE_SKIP }, () => {
  // A new deal on Monday 09:00 with nothing done: the deal's ladder rings Irit at 5, 10 and 30 minutes.
  const w = world();
  const c = client(w, { name: 'פיצה', deal_at: IL(2026, 10, 5, 9).toISOString() });
  const mon = due(w, IL(2026, 10, 5, 14, 0)).filter((r) => r.rule === 'lateOwn' || r.rule === 'lateNag');
  assert.deepEqual(mon.filter((r) => r.person === 'irit').map((r) => r.step), []);
  for (const b of ['p01', 'p02', 'p03']) assert.ok(OWN_LATE.has(b));
  // Section 162: the contract's 10 minutes are late from the end of the next business day (Tuesday 6.10),
  // so Wednesday is the day it became late (its own ladder rang): no reminder of it then.
  assert.equal(due(w, IL(2026, 10, 6, 9, 0)).find((r) => r.rule === 'lateNag' && r.person === 'irit'), undefined);
  assert.equal(due(w, IL(2026, 10, 7, 14, 0)).find((r) => r.rule === 'lateNag' && r.person === 'irit'), undefined);
  // Thursday: one reminder with what she holds (1; v13: the group, 2, left the protocol); process 3
  // has its own 10:00 ring (section 47), from the day after its goal. (v16: the 09:00 one is the 08:30
  // morning message, so the reminder rings at 14:00.)
  assert.equal(due(w, IL(2026, 10, 8, 9, 0)).find((r) => r.rule === 'lateNag' && r.person === 'irit'), undefined);
  const tue = due(w, IL(2026, 10, 8, 14, 0)).find((r) => r.rule === 'lateNag' && r.person === 'irit');
  assert.equal(tue.title, 'עדיין באיחור: פיצה · 1 · הכנת חוזה');
  assert.doesNotMatch(`${tue.title} ${tue.body}`, /2 · פתיחת קבוצת WhatsApp/);
  assert.doesNotMatch(`${tue.title} ${tue.body}`, /3 · קביעת פגישת אפיון/);
  assert.equal(due(w, IL(2026, 10, 6, 10, 0)).filter((r) => r.rule === 'meetingDate' && r.person === 'irit').length > 0, true);
  assert.equal(c.id.length > 0, true);
});

// ── 6. The owners' end of the day ───────────────────────────────────────────
test('the 19:00 table: a row per employee with what is late, what was for today and the longest lateness; the totals; the items worst first', { skip: LATE_SKIP }, () => {
  const { w, c } = afterMeeting();
  // (Lior's scripts and their Zoom are done: the meeting was on Thursday, so they would be his lateness by now.)
  marks(w, c, [...itemsOf('p12'), ...itemsOf('p13')], IL(2026, 10, 1, 13));
  w.tasks.push({ id: 't1', client_id: c.id, title: 'לשלוח חשבונית', owner: 'irit', due_on: '2026-10-01', created_at: IL(2026, 9, 30, 10).toISOString() });
  w.tasks.push({ id: 't2', client_id: c.id, title: 'להתקשר ללקוח', owner: 'irit', due_on: '2026-10-06', created_at: IL(2026, 10, 5, 10).toISOString() });
  const now = IL(2026, 10, 6, 19);
  const sum = summaryOf(buildEnv({ ...w, now }));
  // (Lior had a row until v12: his Meta check, 10, late, and the focus call, 12א, for today. Both left.)
  // (v13: Irit's vault, p05.vault, left the protocol: 5 is Ofir's alone, and her row has the late task only.)
  assert.deepEqual(sum.rows.map((r) => [r.person, r.late, r.today, r.longest]), [
    // (v16: 5-6 are Anna's (the accesses) and 8 is Amit's (the pages), no longer Ofir's.)
    ['irit', 1, 1, '3 ימי עסקים'], ['anna', 1, 0, '2 ימי עסקים'], ['ilai', 1, 0, '2 ימי עסקים'], ['amit', 1, 0, '2 ימי עסקים'],
  ]);
  // (11.11.2026: Ilai's yearly gantt, 9, has no clock and is never late: his row has 7 only.)
  assert.deepEqual([sum.totals.late, sum.totals.today, sum.totals.people, sum.totals.longest], [4, 1, 4, '3 ימי עסקים']);
  assert.equal(sum.items[0].what, 'לשלוח חשבונית');
  assert.deepEqual(sum.items.map((x) => x.kind), ['late', 'late', 'late', 'late', 'today']);
  assert.deepEqual(sum.items.filter((x) => x.kind === 'late').map((x) => +x.dueAt), sum.items.filter((x) => x.kind === 'late').map((x) => +x.dueAt).sort((a, b) => a - b));
  // The push says the numbers by itself.
  assert.equal(headline(sum), 'היום: 4 באיחור אצל 4 עובדים, אחד מהיום לא בוצע');
  assert.deepEqual(pushLines(sum).slice(1), [
    'עירית: 1 באיחור (הארוך: 3 ימי עסקים), אחד מהיום לא בוצע', 'אנה: 1 באיחור (הארוך: 2 ימי עסקים)', 'עילאי: 1 באיחור (הארוך: 2 ימי עסקים)', 'עמית: 1 באיחור (הארוך: 2 ימי עסקים)',
  ]);
  // The page computes the same from what it loaded (no engine, no env): the same numbers.
  const page = daySummary({ clients: w.clients, checksOf: (x) => w.checks[x.id] || {}, stateOf: (x) => clientState(x, w.checks[x.id] || {}, now), tasks: w.tasks, now });
  assert.deepEqual([page.rows, page.totals], [sum.rows, sum.totals]);
  // The WhatsApp text of the same day is ready for when the channel is connected; nothing sends it now.
  const wa = waText(sum, { link: 'https://example.test/owner.html#eod' });
  assert.match(wa, /^סיכום היום\nהיום: 4 באיחור אצל 4 עובדים, אחד מהיום לא בוצע\n\nעירית: 1 באיחור/);
  assert.match(wa, /• אלפא · לשלוח חשבונית · עירית · באיחור 3 ימי עסקים/);
  // No money anywhere in it.
  assert.doesNotMatch(JSON.stringify(sum) + wa + pushLines(sum).join(' '), /₪|מחיר|agorot|monthly/);
  assert.equal(lateWords(IL(2026, 10, 6, 9), IL(2026, 10, 6, 12)), '3 שעות');
});

test('the 19:00 message: every working day at the end of the sending window, to both owners, also on a day with nothing late; not on the weekend; erev chag at 13:00', { skip: SERVER_LIVE }, async () => {
  assert.deepEqual([EOD.at, EOD.erevAt, EOD.url, DIGESTS.owner], ['19:00', '13:00', 'owner.html#eod', '19:00']);
  assert.deepEqual([ownerDigestAt(IL(2026, 10, 6, 12)), ownerDigestAt(IL(2027, 4, 21, 12))], ['19:00', '13:00']);
  const w = world();
  const c = client(w, { name: 'שקט' });
  importTo(w, c, 'ongoing');
  const db = fakeDb(w);
  const { push, sent } = phones();
  // A quiet Tuesday: nothing at 18:00 or 18:59; at 19:00 one message to each owner, sent at once (not held for the morning).
  await runDay(db, push, sent, 2026, 10, 6, [17, 55], [18, 59]);
  assert.deepEqual(sent.filter((s) => s.to.startsWith('owner')), []);
  await runDay(db, push, sent, 2026, 10, 6, [19, 0], [19, 59]);
  const got = sent.filter((s) => s.to.startsWith('owner'));
  assert.deepEqual(got.map((s) => [s.to, s.at, s.title, s.body, s.url]), [
    ['owner', '6.10 19:00', 'סיכום היום', EMPTY_DAY, 'owner.html#eod'], ['owner2', '6.10 19:00', 'סיכום היום', EMPTY_DAY, 'owner.html#eod'],
  ]);
  const row = db.log.find((r) => r.key === 'digest:eod:owner:2026-10-06');
  assert.deepEqual([row.status, row.channel, row.person], ['sent', 'push', 'owner']);
  // Nobody else gets it.
  assert.deepEqual(sent.filter((s) => s.title === 'סיכום היום').map((s) => s.to).sort(), ['owner', 'owner2']);
  // Friday and Saturday: none.
  const plan = (now) => planDigests({ env: buildEnv({ ...w, now }), now, log: [], active: new Set() }).filter((d) => d.person === 'owner' && d.kind === 'owner').map((d) => d.key);
  assert.deepEqual([plan(IL(2026, 10, 9, 19)), plan(IL(2026, 10, 10, 19))], [[], []]);
  // Erev Pesach: at 13:00, the end of that day's window; not at 19:00.
  assert.deepEqual([plan(IL(2027, 4, 21, 12, 59)), plan(IL(2027, 4, 21, 13)), plan(IL(2027, 4, 21, 19))], [[], ['digest:eod:owner:2027-04-21'], []]);
});

test('the table is the owners\' alone: the two staff rows with no person', () => {
  assert.equal(isOwnerView({ me: null, scope: 'office' }), true);
  for (const me of ['irit', 'lior', 'ofir', 'ilai', 'nadia', 'eli', 'stav']) assert.equal(isOwnerView({ me, scope: 'office' }), false, me);
  assert.equal(isOwnerView({ error: true }), false);
  assert.equal(isOwnerView(null), false);
});
