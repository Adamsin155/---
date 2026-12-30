// The owner's decisions of 3.10.2026, rule by rule, at fixed Israel times (npm test
// runs this under UTC, New York and Jerusalem):
//   1–3  Stav's deals (app/deal-logic.js) and their reminders: Irit's 10-minute office
//        clock, again with Ofir, the seller told quietly when it is signed.
//   4    every late item to Ofir and Lior (quiet). (The owner's 18:00 summary of what is
//        24 hours late was replaced on 8.10.2026 by the owners' end-of-day table at 19:00:
//        docs/ops.md, section 48, and tests/late-ladder.test.mjs.)
//   5    the shoot day right after the group (protocol v6, anchor 'group').
//   6    the editor assignment when the shoot day is closed: automatic until protocol v9; since the
//        owner's decision of 10.10.2026 Ofir assigns, and the same load calculation is a suggestion.
//   7    7ב / 23ב: approved graphics, Ilai's 30-minute ring.
//   8    the station-change message (app/messages-logic.js stationChange): Irit, quietly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeReminders, candidates, buildEnv, summaryOf, planDigests, planDelivery } from '../app/reminder-engine.js';
import { headline, pushLines, EMPTY_DAY } from '../app/day-summary.js';
import { REMINDER_PEOPLE, LATE_GRACE_MINUTES } from '../app/reminder-rules.js';
import { clocksFor, ANSWER_CLOCKS } from '../app/clocks.js';
import { PROCESSES, PEOPLE, STAFF_PEOPLE, TEAM_PEOPLE, scopeOf, isSales, STATIONS } from '../app/protocol.js';
import { clientState, IMPORT_NOTE, isImmediate, IMMEDIATE_MINUTES, clientLabel } from '../app/protocol-logic.js';
import { paramsOf } from '../app/wa-templates.js';
import { importKeys } from '../app/client-open.js';
import { dateIL, partsIL } from '../app/tz.js';
import {
  validateDeal, dealSummary, prefillFromDeal, contractTitle, dealDue, statusText, DEAL_STATUS, addonsFor, pendingDeals, dealUrl, landingOf,
} from '../app/deal-logic.js';
import { autoReasonOf, AUTO_DRIVE_NOTE } from '../app/auto-assign.js';
import { editorLoad, suggestEditor, SUGGESTED_TAG, awaitingEditor } from '../app/qa-logic.js';
import { fastCases } from '../app/fast-ladder.js';
import { stationChange, stationChangeText, suggestFor, templatesByKey, messageText } from '../app/messages-logic.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const hhmm = (d) => { const p = partsIL(d); return `${p.day}.${p.month} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };
const STAFF = [
  { email: 'owner@x', person: null }, { email: 'irit@x', person: 'irit' }, { email: 'lior@x', person: 'lior' }, { email: 'ofir@x', person: 'ofir' },
  { email: 'ilai@x', person: 'ilai' }, { email: 'nirel@x', person: 'nirel' }, { email: 'nadia@x', person: 'nadia' }, { email: 'yariv@x', person: 'yariv' },
  { email: 'anna@x', person: 'anna' }, { email: 'eli@x', person: 'eli' }, { email: 'stav@x', person: 'stav' },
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
const itemsOf = (id, pre = '') => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional).map((i) => pre + i.key);
const importTo = (w, c, station, at = IL(2026, 9, 1, 9)) => marks(w, c, importKeys(station), at, IMPORT_NOTE);
const due = (w, now, log = []) => computeReminders({ ...w, now, log });
// What only Lior's "החלטות" reads (the rule `late` since 5.11.2026, docs/ops.md, section 100): never sent.
const onScreen = (w, now) => candidates(buildEnv({ ...w, now })).filter((r) => r.screen);
const pick = (list, rule, step, person = null) => list.filter((r) => r.rule === rule && r.step === step && (!person || r.person === person));
const one = (list, rule, step, person = null) => {
  const got = pick(list, rule, step, person);
  assert.equal(got.length, 1, `${rule}.${step}${person ? `@${person}` : ''}: ${JSON.stringify(list.filter((r) => r.rule === rule).map((r) => r.key))}`);
  return got[0];
};
const none = (list, rule, step = null) => assert.equal(list.filter((r) => r.rule === rule && (!step || r.step === step)).length, 0,
  `${rule}${step ? `.${step}` : ''} should not be due: ${JSON.stringify(list.filter((r) => r.rule === rule).map((r) => r.key))}`);
const DEAL_FORM = { business_name: '  פיצה   רון ', contact_name: 'רון כהן', phone: '050-7654321', tier: 'social', influencer: 'natali', paid: ['photographer', 'simeon-day'], free: { graphics: 6, simeonJoin: true }, discount: 150, notes: 'לחזור אחרי 17:00' };

// ── 1. Stav ───────────────────────────────
test('Stav: a sales person on the team, not in the protocol; reminders reach him', () => {
  assert.equal(PEOPLE.stav.name, 'סתיו');
  assert.equal(PEOPLE.stav.role, 'סוכן שטח');
  assert.equal(isSales('stav'), true);
  assert.equal(scopeOf('stav'), 'sales');
  assert.ok(!STAFF_PEOPLE().some((p) => p.key === 'stav'), 'no client protocol work for him');
  assert.ok(TEAM_PEOPLE().some((p) => p.key === 'stav'), 'on the team screen');
  assert.ok(REMINDER_PEOPLE.has('stav'));
  // His page, always (not only once per tab): app/office-ui.js and clients.js send him there.
  assert.equal(landingOf('stav'), 'deal.html');
  for (const p of ['irit', 'lior', 'nadia', null]) assert.equal(landingOf(p), null, String(p));
  // No process or item is his.
  assert.ok(!PROCESSES.some((p) => [p.owners, ...p.items.map((i) => i.owners)].flat().includes('stav')));
});

test('the deal form: cleaned, checked, the catalog\'s rules for add-ons; what Irit reads; the builder prefilled', () => {
  const v = validateDeal(DEAL_FORM);
  assert.equal(v.ok, true);
  assert.equal(v.row.business_name, 'פיצה רון');
  assert.equal(v.row.discount_agorot, 15000);
  // "Another day with Semyon" is not for a Natali package; Semyon joining Natali's day is.
  assert.deepEqual(v.row.paid, ['photographer']);
  assert.equal(v.row.free.simeonJoin, true);
  assert.equal(v.row.free.graphics, 6);
  const bad = validateDeal({ business_name: ' ', contact_name: '', phone: '12', tier: 'gold', influencer: 'x', discount: 250 });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['business_name', 'contact_name', 'discount', 'influencer', 'phone', 'tier']);
  assert.equal(validateDeal({ ...DEAL_FORM, discount: 10.5 }).ok, false);
  assert.equal(validateDeal({ ...DEAL_FORM, phone: '03-1234567' }).ok, true, 'a landline is fine');
  // Add-ons offered by package.
  assert.deepEqual(addonsFor('social', 'simeon').paid.map((a) => a.id), ['photographer', 'simeon-day']);
  assert.deepEqual(addonsFor('social', 'natali').paid.map((a) => a.id), ['photographer', 'natali-reel', 'natali-story']);
  // In words.
  const d = { ...v.row, id: 'd1', created_at: IL(2026, 10, 5, 10).toISOString(), status: 'pending' };
  assert.equal(contractTitle(d), 'להכין חוזה ל־פיצה רון');
  assert.match(dealSummary(d), /^Social · נטלי דדון · תוספות: צלם חודשי, גרפיקות נוספות \(6\), צירוף סמיון ליום הצילום עם נטלי · הנחה 150 ₪ לחודש$/);
  assert.equal(dealUrl(d), 'index.html?deal=d1');
  // 6.10.2026: two more, between "waiting for a contract" and "sent" (an exceptional contract and its approval).
  assert.deepEqual(Object.values(DEAL_STATUS), ['ממתין לחוזה', 'החוזה הוכן', 'לא אושר', 'חוזה נשלח', 'נחתם', 'בוטל']);
  assert.equal(statusText({ status: 'sent' }), 'חוזה נשלח');
  // The builder: an agreement with the deal's selection and the client's details.
  const pre = prefillFromDeal(d);
  assert.equal(pre.selection.docType, 'agreement');
  assert.deepEqual([pre.selection.tier, pre.selection.influencer, pre.selection.paid, pre.selection.discount], ['social', 'natali', ['photographer'], 15000]);
  assert.equal(pre.selection.free.simeonJoin, true);
  assert.deepEqual(pre.client, { 'c-name': 'רון כהן', 'c-company': 'פיצה רון', 'c-companyid': '', 'c-address': '', 'c-phone': '050-7654321', 'c-notes': 'לחזור אחרי 17:00' });
  // Irit's list: the oldest first, only those waiting.
  assert.deepEqual(pendingDeals([{ id: 'b', status: 'pending', created_at: '2026-10-05T10:00:00Z' }, { id: 'a', status: 'pending', created_at: '2026-10-05T09:00:00Z' }, { id: 'c', status: 'sent', created_at: '2026-10-05T08:00:00Z' }]).map((x) => x.id), ['a', 'b']);
});

// ── 2. Irit's 10 minutes, in office hours ──
test('a new deal: Irit and Ofir ring at once, and again every 10 office minutes; the contract sent stops it (tests/deal-pool.test.mjs: taking it)', () => {
  const w = world();
  const d = { ...validateDeal(DEAL_FORM).row, id: 'd1', status: 'pending', created_by_email: 'stav@x', created_at: IL(2026, 10, 5, 10).toISOString() };
  w.deals.push(d);
  const now = one(due(w, IL(2026, 10, 5, 10)), 'dealNew', 'now', 'irit');
  assert.equal(now.level, 'ring');
  assert.equal(now.exempt, 'clock');
  assert.equal(now.title, 'להכין חוזה ל־פיצה רון');
  assert.match(now.body, /^מסתיו: Social · נטלי דדון/);
  assert.match(now.body, /מי שלוקח ראשון מכין/);
  assert.equal(now.url, 'clients.html#mine');
  one(due(w, IL(2026, 10, 5, 10)), 'dealNew', 'now', 'ofir');
  none(due(w, IL(2026, 10, 5, 10, 9)), 'dealNew', 'again1');
  const at10 = due(w, IL(2026, 10, 5, 10, 10));
  assert.equal(one(at10, 'dealNew', 'again1', 'irit').level, 'ring');
  const ofir = one(at10, 'dealNew', 'again1', 'ofir');
  assert.equal(ofir.level, 'ring');
  assert.match(ofir.title, /עוד אף אחד לא לקח: להכין חוזה ל־פיצה רון/);
  // The contract sent (a quote linked, or marked): nothing more.
  d.status = 'sent';
  none(due(w, IL(2026, 10, 5, 10, 10)), 'dealNew');
});

test('the 10 minutes count office time only: a deal at 17:55 is due at 09:05 the next business day; on erev chag at 13:00', () => {
  assert.equal(hhmm(dealDue({ created_at: IL(2026, 10, 5, 17, 55).toISOString() })), '6.10 09:05');
  // Thursday evening: Sunday morning.
  assert.equal(hhmm(dealDue({ created_at: IL(2026, 10, 8, 20).toISOString() })), '11.10 09:10');
  const w = world();
  w.deals.push({ ...validateDeal(DEAL_FORM).row, id: 'd2', status: 'pending', created_by_email: 'stav@x', created_at: IL(2026, 10, 5, 17, 55).toISOString() });
  none(due(w, IL(2026, 10, 5, 18, 30)), 'dealNew', 'again1');
  one(due(w, IL(2026, 10, 6, 9, 5)), 'dealNew', 'again1', 'ofir');
});

// ── 3. Signed: the seller hears, quietly ──
test('the deal signed: Stav hears quietly, "<עסק> חתם 🎉", once', () => {
  const w = world();
  w.deals.push({ ...validateDeal(DEAL_FORM).row, id: 'd3', status: 'signed', created_by_email: 'stav@x', created_at: IL(2026, 10, 5, 10).toISOString(), signed_at: IL(2026, 10, 5, 15).toISOString() });
  const r = one(due(w, IL(2026, 10, 5, 15)), 'dealSigned', 'seller', 'stav');
  assert.equal(r.level, 'quiet');
  assert.equal(r.title, 'פיצה רון חתם 🎉');
  // Since 7.10.2026 ("אין הודעות שקטות") an update goes to the phone too.
  assert.equal(planDelivery({ reminders: [r], now: IL(2026, 10, 5, 15) })[0].channel, 'push', 'on the phone');
  none(due(w, IL(2026, 10, 5, 15), [r.key]), 'dealSigned');
});

// ── 4. Lateness ───────────────────────────
test('the owners\' end of the day (19:00) replaced the 18:00 summary: everything late, by person, from the first hour; one message', { skip: LATE_SKIP }, () => {
  const w = world();
  const c = client(w, { name: 'אלפא', char_at: IL(2026, 10, 5, 10).toISOString() });
  importTo(w, c, 'char');
  marks(w, c, itemsOf('p04'), IL(2026, 10, 5, 12)); // 7, 8, 10 due 14:00 on Monday 5.10
  marks(w, c, itemsOf('p05b'), IL(2026, 10, 5, 12, 10)); // Irit sent the logins link on time (5ב, protocol v8)
  w.tasks.push({ id: 't1', client_id: c.id, title: 'לשלוח חשבונית', owner: 'irit', due_on: '2026-10-01', created_at: IL(2026, 9, 30, 10).toISOString() });
  const at = (now) => summaryOf(buildEnv({ ...w, now }), now);
  // Monday 19:00: the task (due Thursday 1.10) is days late. The clocks of the meeting (14:00) are goals:
  // section 162 makes them late only after the end of the next business day (Tuesday 6.10).
  const mon = at(IL(2026, 10, 5, 19));
  assert.equal(headline(mon), 'היום: 1 באיחור אצל עובד אחד, כל מה שהיה להיום בוצע');
  assert.deepEqual(mon.rows.map((r) => [r.person, r.late, r.longest]), [['irit', 1, '2 ימי עסקים']]);
  // Tuesday 19:00: their deadline's day, not done: "מהיום לא בוצעו", not late yet.
  const tue = at(IL(2026, 10, 6, 19));
  assert.equal(headline(tue), 'היום: 1 באיחור אצל עובד אחד, 3 מהיום לא בוצעו');
  assert.deepEqual(tue.items.map((x) => `${x.kind}:${x.what}:${x.who}`), [
    'late:לשלוח חשבונית:irit', 'today:5 · לקיחת גישות לרשתות:anna', 'today:7 · הכנת 9 גרפיקות ראשונות:ilai',
    'today:8 · הכנת Highlights:amit',
  ]);
  // Wednesday 19:00: late. (v13: "הכול בכספת", p05.vault, left as Irit's item; v16: 5 is Anna's, 8 Amit's.)
  // (11.11.2026: Ilai's yearly gantt, 9, has no clock and is never late: his one late thing is 7.)
  const wed = at(IL(2026, 10, 7, 19));
  assert.equal(headline(wed), 'היום: 4 באיחור אצל 4 עובדים, אחד מהיום לא בוצע');
  assert.deepEqual(wed.rows.filter((r) => r.late).map((r) => [r.person, r.late, r.longest]), [['irit', 1, '4 ימי עסקים'], ['anna', 1, 'יום עסקים'], ['ilai', 1, 'יום עסקים'], ['amit', 1, 'יום עסקים']]);
  // One message at 19:00 with the numbers in it, none at 18:00.
  const env = buildEnv({ ...w, now: IL(2026, 10, 6, 19) });
  const d = planDigests({ env, now: IL(2026, 10, 6, 19), log: [], active: new Set() }).filter((x) => x.person === 'owner');
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].lines, pushLines(tue));
  assert.equal(d[0].lines[1], 'עירית: 1 באיחור (הארוך: 3 ימי עסקים)');
  const env18 = buildEnv({ ...w, now: IL(2026, 10, 6, 18) });
  assert.equal(planDigests({ env: env18, now: IL(2026, 10, 6, 18), log: [], active: new Set() }).filter((x) => x.person === 'owner').length, 0);
  // Nothing late and nothing left: still sent, one friendly sentence.
  const empty = world();
  const e2 = buildEnv({ ...empty, now: IL(2026, 10, 6, 19) });
  assert.deepEqual(planDigests({ env: e2, now: IL(2026, 10, 6, 19), log: [], active: new Set() }).filter((x) => x.person === 'owner').map((x) => x.lines), [[EMPTY_DAY]]);
});

// ── 5. The shoot day right after the group ──
// v13 (9.11.2026): the group left the protocol; 11 is counted from the contract's signature (anchor
// 'signed': p01.signed, and without it the deal), due the end of the next business day as before.
test('the shoot day (v6): starts when the group is opened, due the end of the next business day; a v5 client keeps 3 days from the meeting', () => {
  const c = { id: 'x', name: 'x', status: 'active', shoot_type: 'dms', rounds: [], deal_at: IL(2026, 10, 4, 9).toISOString(), char_at: IL(2026, 10, 8, 10).toISOString() };
  const checks = { 'p01.signed': { state: 'done', at: IL(2026, 10, 4, 9, 5).toISOString() } };
  const s = clientState(c, checks, IL(2026, 10, 4, 10)).states.find((x) => x.proc.id === 'p11');
  assert.equal(hhmm(s.startAt), '4.10 09:05');
  assert.equal(hhmm(s.goalAt), '5.10 18:00'); // the end of a business day is the office's close (protocol v8)
  assert.equal(hhmm(s.dueAt), '18.10 18:00'); // late only after 10 business days from the deal (section 162)
  assert.equal(s.proc.phase, 'onboarding');
  assert.ok(STATIONS[0].procs.includes('p11'));
  // Without a signature mark (a client opened by hand): from the deal, never without a clock.
  const unsigned = clientState(c, {}, IL(2026, 10, 4, 10)).states.find((x) => x.proc.id === 'p11');
  assert.equal(hhmm(unsigned.startAt), '4.10 09:00');
  assert.equal(hhmm(unsigned.goalAt), '5.10 18:00');
  // The old group mark no longer starts it.
  const group = { 'p02.opened': { state: 'done', at: IL(2026, 10, 4, 12).toISOString() } };
  assert.equal(hhmm(clientState(c, group, IL(2026, 10, 4, 13)).states.find((x) => x.proc.id === 'p11').startAt), '4.10 09:00');
  // A client that started under version 5: as before.
  const old = clientState({ ...c, protocol_version: 5 }, checks, IL(2026, 10, 4, 10)).states.find((x) => x.proc.id === 'p11');
  assert.equal(hhmm(old.goalAt), '13.10 18:00'); // Thursday 8.10 + 3 business days (Sunday, Monday, Tuesday)
  // A shoot round starts its own 11 when it was added.
  const r = { ...c, rounds: [{ n: 2, start_at: IL(2026, 11, 1, 10).toISOString(), shoot_type: 'dms' }] };
  assert.equal(hhmm(clientState(r, checks, IL(2026, 11, 1, 11)).states.find((x) => x.proc.id === 'r2-p11').goalAt), '2.11 18:00');
});

// ── 6. The editor, assigned when the shoot day is closed ──
function shotClient(w, o = {}) {
  const c = client(w, { shoot_at: IL(2026, 10, 18, 10).toISOString(), char_at: IL(2026, 10, 5, 10).toISOString(), ...o });
  importTo(w, c, 'shoot');
  for (const id of ['p17', 'p17b', 'p18', 'p18b', 'p19', 'p19b', 'p20', 'p21']) for (const k of itemsOf(id)) delete w.checks[c.id][k];
  return c;
}
const closeDay = (w, c, at = IL(2026, 10, 18, 17)) => marks(w, c, itemsOf('p19'), at);
const stateAt = (w, now) => (c) => clientState(c, w.checks[c.id] || {}, now);
const loadOf = (w, now) => editorLoad({ clients: w.clients, stateOf: stateAt(w, now), checks: w.checks, tasks: w.tasks, now });
// (Only the clients of the shoot in question: the "busy" ones of a test were imported into the editing itself.)
const waitingOf = (w, now) => awaitingEditor({ clients: w.clients, stateOf: stateAt(w, now), checks: w.checks }).filter((a) => !a.client.editor || a.client.name === 'קבוע');
const ladderOf = (w, now) => fastCases({ clients: w.clients, stateOf: stateAt(w, now), checksOf: (c) => w.checks[c.id] || {} }).filter((f) => f.kind === 'assign');
// What Ofir's dialog writes when he presses "שיוך" (app/qa.js): the editor, 22א's marks, and Lior's "the drive
// came back" when Lior confirmed it at the closing of the shoot day.
function assignAs(w, c, editor, at) {
  c.editor = editor;
  for (const k of ['p22a.load', 'p22a.assigned']) mark(w, c, k, at);
  mark(w, c, 'p22a.irit', at, 'נסגר לבד: השיוך נרשם במערכת');
  if (w.checks[c.id]['p19.took']?.state === 'done') mark(w, c, 'p22a.drive', at, AUTO_DRIVE_NOTE);
}

test('the suggestion in Ofir\'s dialog (it was the automatic assignment): Natali → Nirel; otherwise the least loaded of Nadia, Yariv and Anna; nothing is assigned by itself', () => {
  const w = world();
  // Nadia holds two editing jobs, Yariv one, Anna none.
  for (const ed of ['nadia', 'nadia', 'yariv']) {
    const busy = client(w, { editor: ed, shoot_at: IL(2026, 10, 11, 10).toISOString() });
    importTo(w, busy, 'post');
    for (const k of itemsOf('p27')) delete w.checks[busy.id][k];
  }
  const dms = shotClient(w, { name: 'דמס' });
  const nat = shotClient(w, { name: 'נטלי', shoot_type: 'natali' });
  // Before the evening of the shoot day nobody waits (v12: 22א opens at 18:00 of the shoot day; until
  // then Lior's closing of the day, 19, opened it). An old closing changes nothing.
  assert.deepEqual(waitingOf(w, IL(2026, 10, 18, 17, 1)), [], 'the shoot day is not over yet');
  closeDay(w, dms);
  closeDay(w, nat);
  assert.deepEqual(waitingOf(w, IL(2026, 10, 18, 17, 1)), []);
  const now = IL(2026, 10, 18, 18, 1);
  assert.deepEqual(ladderOf(w, now), []);
  // Both wait for Ofir, with no clock (30.10.2026); no editor was written anywhere.
  assert.deepEqual(waitingOf(w, now).map((a) => a.client.name).sort(), ['דמס', 'נטלי']);
  assert.deepEqual(ladderOf(w, now), []);
  assert.deepEqual([dms.editor ?? null, nat.editor ?? null, w.checks[dms.id]['p22a.assigned']], [null, null, undefined]);
  // What the dialog marks: by the rule for Natali, by the load otherwise.
  assert.deepEqual(suggestEditor(loadOf(w, now), 'dms'), { editor: 'anna', why: 'load' });
  assert.deepEqual(suggestEditor(loadOf(w, now), 'natali'), { editor: 'nirel', why: 'rule' });
  assert.equal(SUGGESTED_TAG, 'מומלץ לפי עומס');
  // A joint Natali and Semyon day has no rule: the least loaded of the four, Nirel too.
  assert.equal(suggestEditor(loadOf(w, now), 'natali', true).why, 'load');
  // Ofir takes the suggestion: the next suggestion sees it (Anna just got one, so Yariv).
  assignAs(w, dms, 'anna', now);
  const dms2 = shotClient(w, { name: 'דמס 2' });
  closeDay(w, dms2);
  assert.deepEqual(suggestEditor(loadOf(w, now), 'dms'), { editor: 'yariv', why: 'load' });
  // Never the editor being replaced (a swap).
  assert.equal(suggestEditor(loadOf(w, now), 'dms', false, ['yariv']).editor, 'anna');
});

test('the shoot day closed: no ring on the spot (Ofir hears at 12:00); once he assigns, the editor\'s ladder starts; a client assigned automatically before the change stays as it is', () => {
  const w = world();
  const c = shotClient(w);
  closeDay(w, c);
  const now = IL(2026, 10, 18, 17, 1);
  none(due(w, now), 'fast');
  none(due(w, now), 'autoAssigned');
  none(due(w, now), 'editing');
  assignAs(w, c, 'anna', IL(2026, 10, 18, 17, 4));
  const after = due(w, IL(2026, 10, 18, 17, 5));
  none(after, 'fast');
  one(after, 'editing', 'assigned', 'anna');
  // The editing clock starts at the assignment, as before: two business days from 17:04 on Sunday (protocol v11).
  assert.equal(hhmm(clientState(c, w.checks[c.id], IL(2026, 10, 18, 17, 5)).states.find((s) => s.proc.id === 'p24').goalAt), '20.10 18:00');
  // Assigned by the server before protocol v9: the mark still reads as automatic (the tag on Ofir's load
  // list), nothing is sent about it again, and nothing reopens.
  const old = shotClient(w, { name: 'ותיק', editor: 'nadia' });
  closeDay(w, old, IL(2026, 10, 12, 17));
  for (const k of ['p22a.drive', 'p22a.load', 'p22a.assigned', 'p22a.irit']) mark(w, old, k, IL(2026, 10, 12, 17, 1), 'שויך אוטומטית בסיום יום הצילום');
  mark(w, old, 'p22a.reason', IL(2026, 10, 12, 17, 1), JSON.stringify({ editor: 'nadia', reason: 'שיוך אוטומטי בסיום יום הצילום, לפי העומס', preselected: null, joint: false, auto: true, kept: false }));
  assert.equal(autoReasonOf(w.checks[old.id]).editor, 'nadia');
  assert.equal(clientState(old, w.checks[old.id], now).states.find((s) => s.proc.id === 'p22a').complete, true);
  assert.deepEqual(due(w, IL(2026, 10, 18, 17, 5)).filter((r) => r.clientId === old.id && (r.rule === 'fast' || r.rule === 'autoAssigned')), []);
});

// ── 7. Approved graphics: Ilai, 30 minutes ──
test('graphics approved (the status page or Irit): Ilai rings at once with 30 office minutes; late, Ofir and Lior', { skip: LATE_SKIP }, () => {
  const w = world();
  const c = client(w, { name: 'גרפיקה', char_at: IL(2026, 10, 5, 10).toISOString() });
  importTo(w, c, 'char');
  for (const k of [...itemsOf('p07'), ...itemsOf('p07b')]) delete w.checks[c.id][k];
  marks(w, c, itemsOf('p07').filter((k) => k !== 'p07.approved'), IL(2026, 10, 5, 12));
  mark(w, c, 'p07.approved', IL(2026, 10, 5, 13), 'אושר בדף המצב על ידי דנה');
  const r = one(due(w, IL(2026, 10, 5, 13)), 'graphicsUpload', 'now', 'ilai');
  assert.equal(r.title, 'הגרפיקות של גרפיקה אושרו — להעלות לרשתות');
  assert.equal(r.exempt, 'clock');
  assert.match(r.body, /יעד היום 13:30/);
  // Its goal is 13:30; late only after the end of the next business day (Tuesday 6.10, section 162); on
  // Lior's screen 15 office minutes into Wednesday; sent to nobody (5.11.2026).
  assert.ok(!onScreen(w, IL(2026, 10, 5, 13, 46)).some((x) => x.rule === 'late' && x.key.includes(':p07b@')));
  assert.ok(!onScreen(w, IL(2026, 10, 7, 9, 14)).some((x) => x.rule === 'late' && x.key.includes(':p07b@')));
  assert.ok(pick(onScreen(w, IL(2026, 10, 7, 9, 16)), 'late', 'lior').some((x) => x.key.includes(':p07b@')));
  assert.ok(!due(w, IL(2026, 10, 7, 9, 16)).some((x) => x.rule === 'late'));
  mark(w, c, 'p07b.posted', IL(2026, 10, 5, 13, 20));
  none(due(w, IL(2026, 10, 5, 13, 31)), 'graphicsUpload');
  // The rest of the graphics: Irit marks "אושר" in the app (p23.approved).
  const g = client(w, { name: 'יתרה', shoot_at: IL(2026, 10, 12, 10).toISOString() });
  importTo(w, g, 'post');
  for (const k of [...itemsOf('p23b')]) delete w.checks[g.id][k];
  mark(w, g, 'p23.approved', IL(2026, 10, 14, 17, 50));
  const r2 = one(due(w, IL(2026, 10, 14, 17, 50)), 'graphicsUpload', 'now', 'ilai');
  assert.match(r2.body, /יעד מחר 09:20/, 'office time: 10 minutes today, 20 tomorrow');
});

// ── 8. The next station ───────────────────
test('the client moved to the next station: the ready text for Irit (quiet) and a milestone in the queue', () => {
  const w = world();
  const c = client(w, { name: 'דנה', deal_at: IL(2026, 10, 4, 9).toISOString(), char_at: IL(2026, 10, 6, 10).toISOString() });
  marks(w, c, [...itemsOf('p01'), ...itemsOf('p02'), ...itemsOf('p03'), ...itemsOf('p11')], IL(2026, 10, 4, 9, 30));
  // Tuesday 10:00: the meeting began, the client is in "אפיון".
  // (Fails under v13: 14 has no required item left and counts as complete from the start, which moves every
  // client to "תוכן ואישור". An app bug, reported; not an outdated expectation.)
  const now = IL(2026, 10, 6, 10, 1);
  const st = clientState(c, w.checks[c.id], now);
  const m = stationChange(c, w.checks[c.id], st, now);
  assert.deepEqual([m.from, m.to, m.ref, hhmm(m.at)], ['הצטרפות', 'אפיון', 'station.char', '6.10 10:00']);
  assert.equal(m.text, 'היי, אנחנו כרגע לאחר שלב הצטרפות, ומתקדמים לשלב אפיון');
  assert.equal(stationChangeText('אפיון', 'תוכן ואישור'), 'היי, אנחנו כרגע לאחר שלב אפיון, ומתקדמים לשלב תוכן ואישור');
  const r = one(due(w, now), 'stationChange', 'irit', 'irit');
  assert.equal(r.level, 'digest'); // her morning list, not a push per client (5.11.2026)
  assert.equal(r.title, 'דנה עבר/ה לשלב אפיון');
  assert.equal(r.body, 'לשלוח בקבוצה: היי, אנחנו כרגע לאחר שלב הצטרפות, ומתקדמים לשלב אפיון');
  assert.equal(r.url, 'messages.html');
  // Once per station.
  none(due(w, IL(2026, 10, 6, 11), [r.key]), 'stationChange');
  // In the queue, as a milestone with the owner's words (when no other milestone is due that day).
  const s = suggestFor(c, w.checks[c.id], [{ kind: 'milestone', template_key: 'welcome', ref: 'welcome', sent_at: IL(2026, 10, 4, 10).toISOString() }, { kind: 'milestone', template_key: 'access', ref: 'access', sent_at: IL(2026, 10, 5, 10).toISOString() }, { kind: 'milestone', template_key: 'summary', ref: 'summary', sent_at: IL(2026, 10, 5, 11).toISOString() }], now);
  const o = s.options.find((x) => x.key === 'station_change');
  assert.ok(o, JSON.stringify(s.options.map((x) => x.key)));
  assert.equal(messageText(o, templatesByKey()), 'היי, אנחנו כרגע לאחר שלב הצטרפות, ומתקדמים לשלב אפיון');
  // Sent: not again.
  assert.ok(!suggestFor(c, w.checks[c.id], [{ kind: 'milestone', template_key: 'station_change', ref: 'station.char', sent_at: IL(2026, 10, 5, 9).toISOString() }], now).options.some((x) => x.key === 'station_change'));
  // A client opened (imported) in a later station: nothing happened today.
  const imp = client(w, { name: 'מיובא', char_at: IL(2026, 10, 1, 10).toISOString() });
  importTo(w, imp, 'content', IL(2026, 10, 6, 9));
  assert.equal(stationChange(imp, w.checks[imp.id], null, IL(2026, 10, 6, 9, 30)), null);
  // The first station has no "before".
  const fresh = client(w, { name: 'חדש', char_at: null });
  assert.equal(stationChange(fresh, {}, null, IL(2026, 10, 6, 10)), null);
});

// ── The live run of 6.10.2026: "late" in the minute a handoff landed ──
test('"מיד" gets 15 office minutes before it is late anywhere; Ofir and Lior hear 15 more after; the minute clocks are as they were', { skip: LATE_SKIP }, () => {
  assert.deepEqual([IMMEDIATE_MINUTES, LATE_GRACE_MINUTES], [15, 15]);
  // Exactly the processes whose deadline is the event that starts them.
  // (5 starts with the meeting and is due at its end: it has the meeting's two hours, not zero.)
  // (22א left the list with protocol v9: it has its own ten minutes, on Ofir's fast ladder.)
  assert.deepEqual(PROCESSES.filter((p) => isImmediate(p)).map((p) => p.id).sort(), ['p11b', 'p26']);
  const w = world();
  const c = client(w, { name: 'מיידי', editor: 'nadia', shoot_at: IL(2026, 10, 15, 11).toISOString(), char_at: IL(2026, 10, 5, 10).toISOString() });
  importTo(w, c, 'post');
  for (const id of ['p25', 'p26', 'p27']) for (const i of PROCESSES.find((p) => p.id === id).items) delete w.checks[c.id][i.key];
  marks(w, c, itemsOf('p25'), IL(2026, 10, 20, 10)); // Ofir approved at 10:00
  const p26 = (now) => clientState(c, w.checks[c.id], now).states.find((x) => x.proc.id === 'p26');
  // Section 162: the 15 minutes are its goal; it is late only after editing's deadline (14 business days
  // from the shoot, Wednesday 4.11).
  assert.equal(hhmm(p26(IL(2026, 10, 20, 10, 1)).goalAt), '20.10 10:15');
  assert.equal(hhmm(p26(IL(2026, 10, 20, 10, 1)).dueAt), '4.11 18:00');
  for (const m of [1, 15, 16]) assert.notEqual(p26(IL(2026, 10, 20, 10, m)).status, 'overdue');
  assert.equal(p26(IL(2026, 11, 5, 9)).status, 'overdue');
  // Irit's "עכשיו" clock: 14 minutes left a minute after the approval, not "נגמר לפני 1 דק׳".
  const clock = clocksFor('irit', [c], w.checks, { now: IL(2026, 10, 20, 10, 1) }).find((k) => k.proc.id === 'p26');
  assert.deepEqual([clock.state, Math.round(clock.remaining / 6e4), clock.office], ['running', 14, true]);
  // On Lior's screen: not when the handoff lands, not when the allowance ends, only 15 office minutes later (sent to nobody since 5.11.2026).
  const lateOf = (now) => onScreen(w, now).filter((r) => r.rule === 'late' && r.key.includes(':p26@'));
  assert.ok(!due(w, IL(2026, 10, 20, 10, 30)).some((r) => r.rule === 'late'));
  for (const m of [0, 1, 14, 16, 29, 30]) assert.deepEqual(lateOf(IL(2026, 10, 20, 10, m)), [], `10:${m}`);
  assert.deepEqual(lateOf(IL(2026, 11, 5, 9, 16)).map((r) => [r.person, r.level]).sort(), [['lior', 'quiet']]);
  // Sent in time: never a note.
  mark(w, c, 'p26.sent', IL(2026, 10, 20, 10, 12));
  assert.deepEqual(lateOf(IL(2026, 11, 5, 9, 16)), []);
  // After hours the allowance is office time: approved Thursday 17:55, late from Sunday 09:10.
  const w2 = world();
  const d = client(w2, { name: 'ערב', editor: 'nadia', shoot_at: IL(2026, 10, 15, 11).toISOString(), char_at: IL(2026, 10, 5, 10).toISOString() });
  importTo(w2, d, 'post');
  for (const id of ['p25', 'p26', 'p27']) for (const i of PROCESSES.find((p) => p.id === id).items) delete w2.checks[d.id][i.key];
  marks(w2, d, itemsOf('p25'), IL(2026, 10, 22, 17, 55));
  assert.equal(hhmm(clientState(d, w2.checks[d.id], IL(2026, 10, 22, 18)).states.find((x) => x.proc.id === 'p26').goalAt), '25.10 09:10');
  // The protocol's own short clocks did not move: 5 minutes for a deal, 30 for the access
  // check and the approved graphics, 10 / 10 / 5 for "the client did not answer".
  const n = client(w2, { name: 'חדש', deal_at: IL(2026, 10, 20, 10).toISOString() });
  const fresh = clientState(n, { 'p05.access': { state: 'done', at: IL(2026, 10, 20, 12).toISOString() }, 'p07.approved': { state: 'done', at: IL(2026, 10, 20, 13).toISOString() } }, IL(2026, 10, 20, 13));
  const dueOf = (id) => hhmm(fresh.states.find((x) => x.proc.id === id).goalAt); // the goals; late by section 162
  // (v13: the group, 2, left the protocol.)
  assert.equal(fresh.states.find((x) => x.proc.id === 'p02'), undefined);
  assert.deepEqual(['p01', 'p03', 'p06', 'p07b'].map(dueOf), ['20.10 10:10', '20.10 10:05', '20.10 12:30', '20.10 13:30']); // the contract: 10
  assert.deepEqual(Object.fromEntries(Object.entries(ANSWER_CLOCKS).map(([k, v]) => [k, v.minutes])), { p07: 10, p23: 10, p26: 5 });
});

test('the shoot day closed and the editor assigned by Ofir: 22א is whole; while it waits it is never a note of the rule `late`', () => {
  const w = world();
  const c = shotClient(w);
  closeDay(w, c, IL(2026, 10, 18, 16)); // Sunday 16:00
  const lateOf = (now) => due(w, now).filter((r) => r.rule === 'late' && r.key.includes(':p22a@'));
  // The minute the day closed: not late (it was, in the live run of 6.10.2026).
  const now = IL(2026, 10, 18, 16, 1);
  assert.deepEqual(lateOf(now), []);
  assignAs(w, c, 'anna', now);
  assert.equal(w.checks[c.id]['p22a.drive'].note, AUTO_DRIVE_NOTE);
  assert.equal(clientState(c, w.checks[c.id], now).states.find((x) => x.proc.id === 'p22a').complete, true);
  for (const t of [now, IL(2026, 10, 18, 16, 31), IL(2026, 10, 18, 17, 30), IL(2026, 10, 19, 9, 30), IL(2026, 10, 19, 12)]) assert.deepEqual(lateOf(t), [], hhmm(t));
  // A drive Lior never confirmed: since v12 "ליאור החזיר את הכונן" is no item of anybody's, so the
  // assignment alone makes 22א whole.
  const w2 = world();
  const d = shotClient(w2);
  assignAs(w2, d, 'anna', now);
  assert.equal(w2.checks[d.id]['p22a.drive'], undefined);
  assert.equal(clientState(d, w2.checks[d.id], now).states.find((x) => x.proc.id === 'p22a').complete, true);
  // Nobody assigns: it is never late (no clock since 30.10.2026), and neither the ladder nor the rule `late` says anything.
  const w3 = world();
  const e = shotClient(w3);
  closeDay(w3, e, IL(2026, 10, 18, 16));
  const late3 = (t) => due(w3, t).filter((r) => r.rule === 'late' && r.key.includes(':p22a@')).map((r) => r.person).sort();
  for (const t of [IL(2026, 10, 18, 16, 29), IL(2026, 10, 18, 16, 30), IL(2026, 10, 19, 9, 0), IL(2026, 10, 19, 14, 0)]) assert.deepEqual(late3(t), [], hhmm(t));
  assert.deepEqual(due(w3, IL(2026, 10, 18, 16, 15)).filter((r) => r.rule === 'fast'), []);
});

// Found live (6.10.2026): lists, clocks, the Thursday summary and reminder titles named
// a client by the contact only; two clients with the same contact could not be told apart.
test('a client is named by the business first, then the contact: in reminder titles, the summaries and the WhatsApp variables', { skip: LATE_SKIP }, () => {
  assert.equal(clientLabel({ name: 'דנה', business: 'קפה דנה' }), 'קפה דנה · דנה');
  assert.equal(clientLabel({ name: 'דנה', business: null }), 'דנה');
  assert.equal(clientLabel({ name: 'קפה דנה', business: ' קפה דנה ' }), 'קפה דנה');
  assert.equal(clientLabel({ name: '', business: 'קפה דנה' }), 'קפה דנה');
  assert.equal(clientLabel(null), '');
  const w = world();
  const a = client(w, { name: 'דנה', business: 'קפה דנה', deal_at: IL(2026, 10, 20, 10).toISOString() });
  const b = client(w, { name: 'דנה', business: 'סטודיו דנה', deal_at: IL(2026, 10, 20, 10).toISOString() });
  const now = IL(2026, 10, 20, 10);
  const titles = due(w, now).filter((r) => r.rule === 'deal' && r.step === 'now').map((r) => r.title).sort();
  assert.deepEqual(titles, ['עסקה חדשה: סטודיו דנה · דנה', 'עסקה חדשה: קפה דנה · דנה']);
  // The WhatsApp template's first variable is the reminder's title: the same name.
  const row = due(w, now).find((r) => r.rule === 'deal' && r.step === 'now' && r.clientId === a.id);
  assert.equal(paramsOf(row)[0], 'עסקה חדשה: קפה דנה · דנה');
  // Every reminder of these clients that names them names the business (no title with the bare contact).
  const later = due(w, IL(2026, 10, 21, 12)).filter((r) => [a.id, b.id].includes(r.clientId));
  assert.ok(later.length > 2);
  for (const r of later) assert.ok(!/(^|[^·] )דנה($|[ :])/.test(r.title.replace(/(קפה|סטודיו) דנה · דנה/g, '')), r.title);
  // The owners' end-of-day table names them the same way.
  const late = summaryOf(buildEnv({ ...w, now: IL(2026, 10, 22, 19) }), IL(2026, 10, 22, 19)).items.filter((x) => [a.id, b.id].includes(x.cid)).map((x) => x.name);
  assert.ok(late.length > 0 && late.every((n) => /^(קפה|סטודיו) דנה · דנה$/.test(n)), late.join(' | '));
});
