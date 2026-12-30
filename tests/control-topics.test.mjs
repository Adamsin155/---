// Irit's daily control (process 32; her protocol, step 19): the eleven topics and
// what counts as open in each (app/control-topics.js), and the rule of the tick
// "הבקרה היומית בוצעה". Israel time; npm test runs this under UTC, New York and Jerusalem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateIL } from '../app/tz.js';
import { PROCESSES, REVIEW_TOPICS } from '../app/protocol.js';
import { clientState, IMPORT_NOTE } from '../app/protocol-logic.js';
import {
  controlTopics, TOPIC_KEYS, topicLabel, ageText, unseenTopics, topicsRecord, recordText,
} from '../app/control-topics.js';
import { SHOW_LATE } from '../app/late-off.js';

// These pin which items are late; with lateness hidden (app/late-off.js, the owner 30.12.2026) none is,
// and the test at the end of this file says so. They run again when SHOW_LATE is true.
const LATE_SKIP = !SHOW_LATE && 'lateness hidden (app/late-off.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const NOW = IL(2026, 10, 20, 10); // Tuesday
let seq = 0;
const world = () => ({ clients: [], checks: {}, tasks: [], deals: [], work: [] });
function client(w, o = {}) {
  seq += 1;
  const c = {
    id: `c${seq}`, name: o.name || `לקוח ${seq}`, status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true,
    rounds: [], contract_end: '2027-12-31', deal_at: IL(2026, 10, 19, 9).toISOString(), created_by_email: 'irit@x', ...o,
  };
  w.clients.push(c);
  return c;
}
const mark = (w, c, key, at, note = null, state = 'done') => {
  (w.checks[c.id] ||= {})[key] = { client_id: c.id, item_key: key, state, note, at: at.toISOString(), by_email: 'x@x' };
};
const itemsOf = (id, pre = '') => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional).map((i) => pre + i.key);
const all = (w, c, ids, at, note = null) => { for (const id of ids) for (const k of itemsOf(id)) mark(w, c, k, at, note); };
const topics = (w, now = NOW) => {
  const got = controlTopics({ ...w, stateOf: (c) => clientState(c, w.checks[c.id] || {}, now), now });
  return Object.fromEntries(got.map((t) => [t.key, t]));
};
const rows = (t) => t.items.map((x) => [x.client?.name || x.title, x.text, x.late]);
const UPTO_CHAR = ['p01', 'p02', 'p03', 'p04', 'p05', 'p05b', 'p06'];
const UPTO_SHOOT = [...UPTO_CHAR, 'p07', 'p07a', 'p07b', 'p08', 'p08b', 'p09', 'p10', 'p11', 'p12a', 'p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p17b', 'p18', 'p18b', 'p19', 'p19b', 'p21'];

test('the nine topics, in the protocol\'s order and with the protocol\'s own words', () => {
  const got = controlTopics({ clients: [], stateOf: () => ({ states: [] }), now: NOW });
  assert.deepEqual(got.map((t) => t.key), TOPIC_KEYS);
  // (v13: "קבוצות WhatsApp" and "הודעות פתיחה" left the protocol with process 2: eleven topics became nine.)
  assert.equal(got.length, 9);
  // Step 19 of Irit's protocol: process 32's list but its last (the daily messages, which has its own page).
  assert.deepEqual(got.map((t) => t.label), REVIEW_TOPICS.p32.slice(0, 9));
  assert.deepEqual(got.map((t) => t.label), ['חוזים', 'חתימות', 'פגישות אפיון', 'ימי צילום', 'משימות פתוחות', 'אישורי לקוחות', 'תיקונים', 'עובדים שטרם סיימו משימות', 'לקוחות שצריך לחזור אליהם']);
  assert.ok(!TOPIC_KEYS.includes('groups') && !TOPIC_KEYS.includes('intro'));
  assert.ok(got.every((t) => t.count === 0 && t.late === 0 && t.items.length === 0));
  assert.equal(topicLabel('fixes'), 'תיקונים');
});

test('contracts and signatures: Stav\'s deals before there is a client, and process 1 in a client opened by hand', { skip: LATE_SKIP }, () => {
  const w = world();
  const a = client(w, { name: 'חדש' });
  const b = client(w, { name: 'נשלח' });
  mark(w, b, 'p01.prepared', IL(2026, 10, 15, 9));
  mark(w, b, 'p01.sent', IL(2026, 10, 15, 9, 5));
  const p = client(w, { name: 'הוכן' });
  mark(w, p, 'p01.prepared', IL(2026, 10, 20, 9, 30));
  const done = client(w, { name: 'חתום' });
  all(w, done, ['p01'], IL(2026, 10, 19, 9, 3));
  client(w, { name: 'מבוטל', status: 'cancelled' });
  w.deals = [
    { id: 'd1', business_name: 'פיצה רמי', status: 'pending', created_at: IL(2026, 10, 20, 9).toISOString() },
    { id: 'd2', business_name: 'מוסך דוד', status: 'sent', created_at: IL(2026, 10, 19, 9).toISOString(), sent_at: IL(2026, 10, 19, 9, 8).toISOString(), signed_at: null },
    { id: 'd3', business_name: 'נחתם כבר', status: 'signed', created_at: IL(2026, 10, 12, 9).toISOString(), sent_at: IL(2026, 10, 12, 9, 8).toISOString(), signed_at: IL(2026, 10, 12, 12).toISOString() },
    { id: 'd4', business_name: 'בוטל', status: 'cancelled', created_at: IL(2026, 10, 12, 9).toISOString() },
    { id: 'd5', business_name: 'חריג', status: 'approval', created_at: IL(2026, 10, 20, 9, 40).toISOString() },
  ];
  void a; void p;
  const t = topics(w);
  // Stav's deals only. (v13: a client's "the contract was not prepared / prepared and not sent" left
  // the protocol; its unsigned contract is in "חתימות".)
  assert.deepEqual(rows(t.contracts), [
    ['פיצה רמי', 'עסקה מהשטח: להכין חוזה', true], // the 10 office minutes ran out at 09:10
    ['חריג', 'חוזה מותאם: מוכן לשליחה', false],
  ]);
  assert.equal(t.contracts.items[0].href, 'clients.html'); // nobody took it: the card, where the button is
  assert.equal(t.contracts.late, 1);
  // Signatures: every client in work not signed yet (since the sending when it was marked, else the
  // deal), oldest first; Stav's sent deal too.
  assert.deepEqual(rows(t.signatures), [
    ['נשלח', 'החוזה נשלח ולא נחתם', true],   // sent on Thursday: three business days
    ['חדש', 'החוזה נשלח ולא נחתם', false],   // the deal was yesterday
    ['הוכן', 'החוזה נשלח ולא נחתם', false],
    ['מוסך דוד', 'החוזה נשלח ולא נחתם', false], // sent yesterday
  ]);
  assert.equal(ageText(t.signatures.items[0].since, NOW), '3 ימי עסקים');
  assert.equal(ageText(t.signatures.items[1].since, NOW), 'מאתמול');
  assert.equal(t.signatures.items[0].hash, 'p01');
  assert.equal(t.signatures.items.find((x) => x.title === 'מוסך דוד').href, 'quotes.html');
  assert.ok(!t.signatures.items.some((x) => x.client?.name === 'חתום' || x.client?.name === 'מבוטל'));
  // Without the deals (a viewer who may not read them): no contracts row at all.
  assert.deepEqual(rows(topics({ ...w, deals: null }).contracts), []);
});

test('the WhatsApp group and the intro message: no topic any more (v13: process 2 left the protocol)', () => {
  const w = world();
  client(w, { name: 'בלי קבוצה' });
  const g = client(w, { name: 'בלי הודעה' });
  mark(w, g, 'p02.opened', IL(2026, 10, 19, 9, 4));
  const t = topics(w);
  assert.equal(t.groups, undefined);
  assert.equal(t.intro, undefined);
  // Nothing about a group anywhere in the control.
  assert.ok(!Object.values(t).some((x) => x.items.some((i) => /קבוצה|הודעת היכרות/.test(i.text) || i.hash === 'p02')));
});

test('characterization meetings: today and the next business day, none set, and a meeting that passed without being saved', { skip: LATE_SKIP }, () => {
  const w = world();
  client(w, { name: 'לא נקבעה' });
  client(w, { name: 'היום', char_at: IL(2026, 10, 20, 14).toISOString() });
  client(w, { name: 'מחר', char_at: IL(2026, 10, 21, 9).toISOString(), characterizer: 'lior' });
  client(w, { name: 'בשבוע הבא', char_at: IL(2026, 10, 27, 9).toISOString() });
  client(w, { name: 'עברה', char_at: IL(2026, 10, 18, 10).toISOString() });
  const saved = client(w, { name: 'נשמר', char_at: IL(2026, 10, 18, 10).toISOString() });
  all(w, saved, ['p04'], IL(2026, 10, 18, 12));
  const t = topics(w);
  assert.deepEqual(rows(t.chars), [
    ['היום', 'פגישת אפיון · אופיר', false],
    ['מחר', 'פגישת אפיון · ליאור', false],
    ['עברה', 'הפגישה עברה והאפיון לא נשמר · אופיר', true],
    ['לא נקבעה', 'לא נקבעה פגישת אפיון', true],
  ]);
  assert.deepEqual(t.chars.items.map((x) => [x.info, x.hash]), [[true, 'p04'], [true, 'p04'], [false, 'p04'], [false, 'p03']]);
  // On Thursday the next business day is Sunday.
  const thu = topics(world_with((x) => { client(x, { name: 'ראשון', char_at: IL(2026, 10, 25, 9).toISOString() }); }), IL(2026, 10, 22, 10));
  assert.deepEqual(rows(thu.chars).map((x) => x[0]), ['ראשון']);
});
function world_with(fn) { const w = world(); fn(w); return w; }

test('shoot days: the coming week, and a client whose day should have been set', { skip: LATE_SKIP }, () => {
  const w = world();
  const soon = client(w, { name: 'ביום חמישי', shoot_at: IL(2026, 10, 22, 10).toISOString(), char_at: IL(2026, 10, 12, 10).toISOString() });
  all(w, soon, [...UPTO_CHAR, 'p11'], IL(2026, 10, 13, 9), IMPORT_NOTE);
  // (v13: a date in the system is the closed shoot day: no "עוד לא סגור מול כולם".)
  client(w, { name: 'נקבע', shoot_at: IL(2026, 10, 26, 10).toISOString() });
  client(w, { name: 'רחוק', shoot_at: IL(2026, 11, 20, 10).toISOString() });
  client(w, { name: 'לא נקבע', deal_at: IL(2026, 10, 13, 9).toISOString() });
  // (v13: 11 counts from the signing, or the deal: a client without a group is listed too, due today.)
  client(w, { name: 'עסקה אתמול' });
  const t = topics(w);
  assert.deepEqual(rows(t.shoots), [
    ['ביום חמישי', 'יום צילום', false],
    ['נקבע', 'יום צילום', false],
    ['לא נקבע', 'לא נקבע יום צילום', true], // due the business day after the deal: a week ago
    ['עסקה אתמול', 'לא נקבע יום צילום', false],
  ]);
  assert.deepEqual(t.shoots.items.map((x) => x.info), [true, true, false, false]);
  // An extra round's shoot day is a shoot day too.
  const r = client(w, { name: 'סבב', char_at: IL(2026, 9, 1, 10).toISOString(), shoot_at: IL(2026, 9, 10, 10).toISOString(), rounds: [{ n: 2, shoot_type: 'dms', shoot_at: IL(2026, 10, 21, 10).toISOString(), start_at: IL(2026, 10, 12, 10).toISOString(), editor: null }] });
  all(w, r, UPTO_SHOOT, IL(2026, 9, 10, 18), IMPORT_NOTE);
  assert.deepEqual(rows(topics(w).shoots)[0], ['סבב', 'יום צילום · סבב 2', false]);
});

test('open tasks, late first; corrections the client asked for; client approvals', { skip: LATE_SKIP }, () => {
  const w = world();
  const g = client(w, { name: 'גרפיקות', char_at: IL(2026, 10, 12, 10).toISOString() });
  all(w, g, UPTO_CHAR, IL(2026, 10, 12, 13), IMPORT_NOTE);
  for (const k of itemsOf('p07').filter((x) => x !== 'p07.approved')) mark(w, g, k, IL(2026, 10, 14, 15));
  const v = client(w, { name: 'סרטונים', editor: 'nadia', char_at: IL(2026, 10, 5, 10).toISOString(), shoot_at: IL(2026, 10, 11, 10).toISOString() });
  all(w, v, [...UPTO_SHOOT, 'p22a', 'p22', 'p23', 'p24', 'p25', 'p26'], IL(2026, 10, 15, 9));
  const n = client(w, { name: 'הערות', editor: 'yariv', char_at: IL(2026, 10, 5, 10).toISOString(), shoot_at: IL(2026, 10, 11, 10).toISOString() });
  all(w, n, [...UPTO_SHOOT, 'p22a', 'p22', 'p23', 'p24', 'p25', 'p26'], IL(2026, 10, 15, 9));
  mark(w, n, 'p27.notes', IL(2026, 10, 19, 11));
  for (const c of [v, n]) mark(w, c, 'p23.approved', IL(2026, 10, 15, 12));
  // An imported client: its history says "sent", and nothing is waiting for an approval.
  const old = client(w, { name: 'ייבוא', editor: 'anna', char_at: IL(2026, 6, 5, 10).toISOString(), shoot_at: IL(2026, 6, 11, 10).toISOString() });
  all(w, old, [...UPTO_SHOOT, 'p22a', 'p22', 'p23', 'p24', 'p25', 'p26'], IL(2026, 10, 6, 9), IMPORT_NOTE);
  const ended = client(w, { name: 'הסתיים', status: 'ended' });
  w.tasks = [
    { id: 't1', client_id: g.id, title: 'לשלוח לוגו מעודכן', owner: 'ilai', due_on: '2026-10-22', created_at: IL(2026, 10, 19, 9).toISOString(), done_at: null },
    { id: 't2', client_id: v.id, title: 'לבדוק כתוביות', owner: 'nadia', due_on: '2026-10-19', created_at: IL(2026, 10, 16, 9).toISOString(), done_at: null },
    { id: 't3', client_id: g.id, title: 'להחליף צבע בגרפיקה 3', owner: 'ilai', due_on: '2026-10-21', created_at: IL(2026, 10, 19, 15).toISOString(), done_at: null, source: 'client_fix', brief: { notes_marked: false } },
    { id: 't4', client_id: g.id, title: 'בלי תאריך', owner: 'irit', due_on: null, created_at: IL(2026, 10, 20, 9).toISOString(), done_at: null },
    { id: 't5', client_id: ended.id, title: 'של לקוח שהסתיים', owner: 'irit', due_on: '2026-10-01', created_at: IL(2026, 10, 1, 9).toISOString(), done_at: null },
  ];
  const t = topics(w);
  assert.deepEqual(rows(t.tasks), [
    ['סרטונים', 'לבדוק כתוביות · נדיה', true],
    ['גרפיקות', 'להחליף צבע בגרפיקה 3 · עילאי', false],
    ['גרפיקות', 'לשלוח לוגו מעודכן · עילאי', false],
    ['גרפיקות', 'בלי תאריך · עירית · בלי מועד', false],
  ]);
  assert.equal(t.tasks.late, 1);
  assert.ok(t.tasks.items.every((x) => x.hash === 'tasks'));
  // The graphics were sent on Wednesday and are not approved; the videos were sent on Thursday.
  assert.deepEqual(rows(t.approvals), [
    ['גרפיקות', '9 הגרפיקות הראשונות: ממתין לאישור הלקוח', true],
    ['סרטונים', 'הסרטונים: ממתין לאישור הלקוח', true],
  ]);
  assert.deepEqual(t.approvals.items.map((x) => x.hash), ['p07', 'p27']);
  // The client's notes arrived: a correction with the editor, not an approval we wait for.
  // (Protocol v10: the fix is due from the moment the notes were recorded. They came on Monday at
  // 11:00, so by that day's close; on Tuesday morning the correction is late. Until v10 it stayed
  // "day 4 from the assignment", Wednesday.)
  assert.deepEqual(rows(t.fixes), [
    ['הערות', 'תיקוני הלקוח בסרטונים · יריב', true],
    ['גרפיקות', 'להחליף צבע בגרפיקה 3 · עילאי', false],
  ]);
  assert.equal(ageText(t.fixes.items[0].since, NOW), 'מאתמול');
  // The status page marks the notes and opens the task together: one row.
  w.tasks.push({ id: 't6', client_id: n.id, title: 'תיקוני סרטונים: 3, 7', owner: 'yariv', due_on: '2026-10-20', created_at: IL(2026, 10, 19, 11).toISOString(), done_at: null, source: 'client_fix', brief: { notes_marked: true } });
  assert.deepEqual(rows(topics(w).fixes).map((x) => x[1]), ['תיקוני סרטונים: 3, 7 · יריב', 'להחליף צבע בגרפיקה 3 · עילאי']);
  // Once the client approved, nothing waits.
  mark(w, v, 'p27.approved', IL(2026, 10, 20, 9));
  assert.deepEqual(rows(topics(w).approvals).map((x) => x[0]), ['גרפיקות']);
});

test('employees who have not finished, and the clients to get back to', { skip: LATE_SKIP }, () => {
  const w = world();
  w.work = [{ key: 'irit', late: 0, urgent: 0, today: 2, open: 3 }, { key: 'nadia', late: 2, urgent: 0, today: 0, open: 5 }, { key: 'ilai', late: 0, urgent: 1, today: 1, open: 2 }, { key: 'yariv', late: 4, urgent: 1, today: 0, open: 6 }];
  const a = client(w, { name: 'הגיע מועד' });
  mark(w, a, 'p01.wait', IL(2026, 10, 19, 16), JSON.stringify({ reason: 'חוזר מחו״ל', recheck: '2026-10-20' }));
  const b = client(w, { name: 'מזמן' });
  mark(w, b, 'p01.wait', IL(2026, 10, 14, 9), JSON.stringify({ reason: 'לא עונה', recheck: '2026-10-25' }));
  mark(w, b, 'p03.wait', IL(2026, 10, 15, 9), JSON.stringify({ reason: '', recheck: null })); // (v13: 3, since 2 left the protocol)
  const c = client(w, { name: 'מאתמול' });
  mark(w, c, 'p01.wait', IL(2026, 10, 19, 9, 30), JSON.stringify({ reason: 'חוזה אצל השותף', recheck: '2026-10-22' }));
  client(w, { name: 'לא ממתין' });
  const t = topics(w);
  assert.deepEqual(rows(t.staff), [['יריב', 'באיחור 4 · דחוף 1 · פתוחים 6', true], ['נדיה', 'באיחור 2 · פתוחים 5', true], ['עילאי', 'דחוף 1 · פתוחים 2', false]]);
  assert.deepEqual(t.staff.items.map((x) => x.person), ['yariv', 'nadia', 'ilai']);
  assert.deepEqual(rows(t.back), [
    ['הגיע מועד', 'הגיע מועד הבדיקה · ממתין ללקוח: הכנת חוזה · ״חוזר מחו״ל״', true],
    ['מזמן', 'ממתין ללקוח ב־2 תהליכים · ״לא עונה״', true],
    ['מאתמול', 'ממתין ללקוח: הכנת חוזה · ״חוזה אצל השותף״', false],
  ]);
  assert.equal(ageText(t.back.items[1].since, NOW), '4 ימי עסקים');
});

test('"הבקרה היומית בוצעה": which topics with something in them were not opened, and what the record keeps', () => {
  const t = (key, count) => ({ key, label: topicLabel(key), count, late: 0, items: [] });
  const list = [t('contracts', 2), t('signatures', 0), t('fixes', 1), t('back', 3)];
  assert.deepEqual(unseenTopics(list, []).map((x) => x.key), ['contracts', 'fixes', 'back']);
  assert.deepEqual(unseenTopics(list, ['contracts', 'signatures']).map((x) => x.key), ['fixes', 'back']);
  assert.deepEqual(unseenTopics(list, ['contracts', 'fixes', 'back']), []);
  // A topic with nothing open never has to be opened.
  assert.deepEqual(unseenTopics([t('contracts', 0), t('tasks', 0)], []), []);
  const rec = topicsRecord(list, ['contracts']);
  assert.deepEqual(rec, { open: { contracts: 2, fixes: 1, back: 3 }, unseen: ['fixes', 'back'] });
  assert.equal(recordText(rec), 'חוזים 2 · תיקונים 1 · לקוחות שצריך לחזור אליהם 3');
  assert.equal(recordText({ open: {} }), '');
  // It fits the review's note (2,000 characters) with room for the notes.
  const full = topicsRecord(TOPIC_KEYS.map((k) => t(k, 999)), []);
  assert.ok(JSON.stringify({ general: '', clients: {}, ...full }).length < 500);
});

test('how long: today, since yesterday, business days', () => {
  assert.equal(ageText(IL(2026, 10, 20, 8), NOW), 'מהיום');
  assert.equal(ageText(IL(2026, 10, 19, 23), NOW), 'מאתמול');
  assert.equal(ageText(IL(2026, 10, 18, 9), NOW), '2 ימי עסקים');
  assert.equal(ageText(IL(2026, 10, 16, 9), NOW), '3 ימי עסקים'); // since Friday: Sunday, Monday and today
  assert.equal(ageText(IL(2026, 10, 15, 9), IL(2026, 10, 18, 9)), 'יום עסקים אחד'); // Thursday to Sunday
  assert.equal(ageText(null, NOW), '');
});

test('lateness hidden (app/late-off.js, the owner 30.12.2026): no topic item is late and no topic counts "באיחור"', { skip: SHOW_LATE }, () => {
  const w = world();
  const b = client(w, { name: 'נשלח' });
  mark(w, b, 'p01.prepared', IL(2026, 10, 15, 9));
  mark(w, b, 'p01.sent', IL(2026, 10, 15, 9, 5));
  const late = client(w, { name: 'בלי פגישה', deal_at: IL(2026, 10, 1, 9).toISOString() });
  all(w, late, ['p01', 'p02'], IL(2026, 10, 1, 10));
  w.tasks = [{ id: 't1', client_id: late.id, title: 'משימה', owner: 'irit', due_on: '2026-10-12', done_at: null, source: 'manual' }];
  const t = topics(w);
  assert.ok(Object.values(t).some((x) => x.count > 0));
  for (const x of Object.values(t)) {
    assert.equal(x.late, 0, x.key);
    assert.ok(x.items.every((i) => i.late === false), x.key);
  }
});
