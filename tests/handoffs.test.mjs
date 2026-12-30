// Handoff buttons (app/handoffs.js): who is next at each handoff point, the
// WhatsApp message (client, what is needed, the due time in Israel time, a link
// to the card) and the wa.me link. `npm test` runs this file under UTC,
// America/New_York and Asia/Jerusalem: the messages must read the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROCESSES } from '../app/protocol.js';
import { clientState } from '../app/protocol-logic.js';
import {
  HANDOFFS, HANDOFF_MARK, handoffsFor, handoffsOf, handoffMessage, waLink, clientLink, whenText, describeMark, markKeyOf, stillStands,
} from '../app/handoffs.js';

const at = (s) => new Date(s);
const PAGE = 'https://app.astrateg.tech/client.html';
const done = (when, note = null) => ({ state: 'done', at: when, note, by_email: 'x@astrateg.test' });
const all = (id, when, only = null) => Object.fromEntries(PROCESSES.find((p) => p.id === id).items
  .filter((i) => !i.optional && (!only || only.includes(i.key))).map((i) => [i.key, done(when)]));
const client = (o = {}) => ({
  id: 'c-1', name: 'מספרת רון', status: 'active', deal_at: '2026-10-13T09:00:00+03:00', char_at: '2026-10-19T10:00:00+03:00',
  // (The shoot day after the tests' "now": a shoot day behind the client closes what came before it, section 162.)
  characterizer: 'ofir', has_logo: true, shoot_type: 'dms', shoot_at: '2026-11-05T10:00:00+02:00', contract_end: '2027-10-01',
  editor: null, rounds: [], ...o,
});
const offer = (c, checks, key, now, opts = {}) => handoffsFor(c, checks, key, { now: at(now), ...opts });
const msg = (o, now) => handoffMessage(o, { page: PAGE, now: at(now) });
const people = (list) => list.map((o) => o.person);

test('every handoff point uses real protocol keys, and its record fits the database key rule', () => {
  const items = new Set(PROCESSES.flatMap((p) => p.items.map((i) => i.key)));
  const procs = new Set(PROCESSES.map((p) => p.id));
  const dbKey = /^(r[0-9]+\.)?p[0-9]+[ab]?\.[a-z0-9.]+$/; // protocol_checks_item_key_check
  for (const point of HANDOFFS) {
    assert.ok(/^p\d+[a-z]?$/.test(point.on) ? procs.has(point.on) : items.has(point.on), point.on);
    assert.ok(point.label && point.to.length, point.id);
    for (const t of point.to) {
      assert.ok(procs.has(t.proc), `${point.id} → ${t.proc}`);
      for (const u of [t.until || []].flat()) assert.ok(items.has(u), `${point.id}: until ${u}`);
      if (typeof t.person === 'function') assert.ok(t.who, `${point.id}: who that is, in words`);
      assert.match(t.text, /\{client\}/, `${point.id}: the message names the client`);
      assert.doesNotMatch(t.text, /\d{3}-?\d{7}|@/, 'no numbers or emails in the repository');
      for (const d of t.due) if (d.proc) assert.ok(procs.has(d.proc), d.proc);
      for (const pre of ['', 'r2.']) {
        const key = markKeyOf(pre, point, t);
        assert.match(key, dbKey);
        assert.match(key, HANDOFF_MARK);
        assert.ok(!items.has(key.replace(/^r\d+\./, '')), `${key} is not an item`);
      }
    }
  }
  // The points of the plan's reminder matrix, in protocol order.
  // (19, the closing of the shoot day, left with protocol v12: 22א opens on the evening of the shoot day.)
  assert.deepEqual(HANDOFFS.map((p) => p.on), ['p05', /* v14: 5 complete (its one mark p05.got) */ 'p07.made', 'p07.ofir', 'p22a.assigned', 'p23.made', 'p23.ofir', 'p24.notify', 'p25.approved', 'p27.final', 'p28.auto']);
});

test('who is next at each point', () => {
  const c = client();
  const now = '2026-10-29T10:05:00+02:00';
  const when = '2026-10-29T10:00:00+02:00';
  const next = (key, extra = {}) => people(offer(c, { [key]: done(when), ...extra }, key, now));
  // The accesses go to Anna or Nadia (v16, 30.12.2026; Ofir's from 28.10.2026, Ilai's before).
  assert.deepEqual(next('p05.got'), ['anna']);
  // Protocol v9: the first 9 graphics go to Ofir's check, and to Irit once he approved.
  assert.deepEqual(next('p07.made'), ['ofir']);
  assert.deepEqual(next('p07.ofir'), ['irit']);
  assert.deepEqual(next('p23.made'), ['ofir']);
  assert.deepEqual(next('p23.ofir'), ['irit']);
  assert.deepEqual(next('p24.notify'), ['ofir']);
  assert.deepEqual(next('p25.approved'), ['irit', 'anna']); // v16: the campaign is Anna's or Nadia's
  assert.deepEqual(next('p27.final'), ['ilai']);
  assert.deepEqual(next('p28.auto'), ['irit']);
  // Until v12 the closing of the shoot day (19) handed the client to Ofir's assignment. Nobody closes
  // the day now: an old mark of it offers nothing.
  const p19 = all('p19', when);
  assert.deepEqual(offer(c, p19, 'p19.took', now), []);
  assert.deepEqual(offer(c, p19, 'p19.all', now), []);
});

test('the assigned editor: Natali\'s (Nirel), the DMS team\'s, and a second shoot round\'s own', () => {
  const when = '2026-10-07T15:00:00+03:00';
  const now = '2026-10-07T15:05:00+03:00';
  const natali = client({ shoot_type: 'natali', editor: 'nirel' });
  const [n] = offer(natali, { 'p22a.assigned': done(when) }, 'p22a.assigned', now);
  assert.deepEqual([n.person, n.name, n.toName, n.procId, n.markKey], ['nirel', 'ניראל', 'לניראל', 'p22', 'p22a.handoff.editor']);
  const [d] = offer(client({ shoot_type: 'dms', editor: 'yariv' }), { 'p22a.assigned': done(when) }, 'p22a.assigned', now);
  assert.equal(d.person, 'yariv');

  const rounds = [{ n: 2, shoot_type: 'dms', shoot_at: '2027-03-09T10:00:00+02:00', start_at: '2027-03-01T10:00:00+02:00', editor: 'anna' }];
  const r = client({ editor: 'nadia', rounds });
  const [r2] = offer(r, { 'r2.p22a.assigned': done('2027-03-10T15:00:00+02:00') }, 'r2.p22a.assigned', '2027-03-10T15:05:00+02:00');
  assert.deepEqual([r2.person, r2.procId, r2.markKey, r2.round], ['anna', 'r2-p22', 'r2.p22a.handoff.editor', 2]);
  assert.match(r2.text, /מספרת רון \(סבב צילום 2\)/);
  // No editor stored: the message still opens, without a name or a number.
  const [none] = offer(client(), { 'p22a.assigned': done(when) }, 'p22a.assigned', now);
  assert.deepEqual([none.person, none.known, none.toName], ['editor', false, 'לעורך המשויך']);
  assert.match(msg(none, now), /^היי,\n/);
});

test('the message: client, what is needed, the due time in Israel time, and the card link', () => {
  const c = client();
  const [o] = offer(c, { 'p05.got': done('2026-10-20T11:00:00+03:00') }, 'p05.got', '2026-10-20T11:01:00+03:00');
  assert.equal(msg(o, '2026-10-20T11:01:00+03:00'), [
    'היי אנה,',
    'גישות התקבלו למספרת רון. יש לך 30 דק׳ לבדוק אותן מהכספת במערכת ולסדר את העמודים.',
    'יעד: היום 11:30',
    'כרטיס הלקוח: https://app.astrateg.tech/client.html?id=c-1#p06',
  ].join('\n'));
  // Winter time (after 25.10), ten minutes before the office closes: the 30 minutes
  // run on the next working morning.
  const [w] = offer(c, { 'p05.got': done('2026-10-26T17:50:00+02:00') }, 'p05.got', '2026-10-26T17:51:00+02:00');
  assert.match(msg(w, '2026-10-26T17:51:00+02:00'), /\nיעד: יום ג׳ 27\.10 09:20\n/);
});

test('both editing deadlines go to the editor, counted in business days from the assignment', () => {
  const c = client({ shoot_type: 'natali', editor: 'nirel' });
  const [o] = offer(c, { 'p22a.assigned': done('2026-10-07T15:00:00+03:00') }, 'p22a.assigned', '2026-10-07T15:05:00+03:00');
  assert.equal(msg(o, '2026-10-07T15:05:00+03:00'), [
    'היי ניראל,',
    'הלקוח מספרת רון עובר לעריכה אצלך. הכונן, התסריטים והלוגו בכרטיס הלקוח.',
    'בדרייב של הלקוח ואצל אופיר לבקרה: יום א׳ 11.10 18:00',
    'סגירה, כולל תיקוני הלקוח: יום ג׳ 13.10 18:00',
    'כרטיס הלקוח: https://app.astrateg.tech/client.html?id=c-1#p22',
  ].join('\n'));
});

test('due times: none on the assignment, the fast ladder\'s ten minutes, office hours, right away, already late, or the protocol\'s words', () => {
  const c = client();
  // Ofir checks the rest of the graphics within the same ten minutes.
  const [g] = offer(c, { 'p23.made': done('2026-10-29T10:00:00+02:00') }, 'p23.made', '2026-10-29T10:00:00+02:00');
  assert.match(msg(g, '2026-10-29T10:00:00+02:00'), /\nיעד: היום 10:10\n/);
  const [ok] = offer(c, { 'p23.ofir': done('2026-10-29T10:00:00+02:00') }, 'p23.ofir', '2026-10-29T10:00:00+02:00');
  assert.match(msg(ok, '2026-10-29T10:00:00+02:00'), /\nיעד: מיד\n/);
  // Ready for review late on Thursday (before the folder is marked): the hour runs
  // on into Sunday, the next working day.
  const [qa] = offer(c, { 'p24.notify': done('2026-10-29T17:30:00+02:00') }, 'p24.notify', '2026-10-29T17:31:00+02:00');
  assert.match(msg(qa, '2026-10-29T17:31:00+02:00'), /\nיעד: יום א׳ 1\.11 09:30\n.*#p25$/);
  // Ofir approved on Thursday: Irit sends now, Lior's campaign by the end of Sunday.
  const [irit, lior] = offer(c, all('p25', '2026-10-29T10:00:00+02:00'), 'p25.approved', '2026-10-29T10:01:00+02:00');
  assert.match(msg(irit, '2026-10-29T10:01:00+02:00'), /^היי עירית,\nאופיר אישר את הסרטונים של מספרת רון\. לשלוח אותם ללקוח לאישור\.\nיעד: מיד\n.*#p26$/);
  assert.match(msg(lior, '2026-10-29T10:01:00+02:00'), /\nיעד: יום א׳ 1\.11 18:00\n.*#p30$/);
  // Nine graphics handed over after their own deadline: Ofir's check has its own ten minutes
  // from the moment they reach him (protocol v9), whenever Ilai delivered.
  const [late] = offer(c, { 'p07.made': done('2026-10-19T15:00:00+03:00') }, 'p07.made', '2026-10-19T15:01:00+03:00');
  assert.match(msg(late, '2026-10-19T15:01:00+03:00'), /^היי אופיר,\n9 הגרפיקות הראשונות של מספרת רון מוכנות לבדיקה שלך\.\nיעד: היום 15:10\n/);
  const [early] = offer(c, { 'p07.made': done('2026-10-19T13:00:00+03:00') }, 'p07.made', '2026-10-19T13:01:00+03:00');
  assert.match(msg(early, '2026-10-19T13:01:00+03:00'), /\nיעד: היום 13:10\n/);
  // He approved: Irit sends them, two office hours from his approval.
  const [send] = offer(c, { 'p07.made': done('2026-10-19T13:00:00+03:00'), 'p07.ofir': done('2026-10-19T13:08:00+03:00') }, 'p07.ofir', '2026-10-19T13:09:00+03:00');
  assert.match(msg(send, '2026-10-19T13:09:00+03:00'), /^היי עירית,\nאופיר אישר את 9 הגרפיקות הראשונות של מספרת רון\. אפשר לשלוח אותן ללקוח\.\nיעד: היום 15:08\n/);
  assert.equal(send.markKey, 'p07.handoff.send');
  // Final versions before the client approved: no clock yet, so the protocol's words.
  const [fin] = offer(c, { 'p27.final': done('2026-10-29T10:00:00+02:00') }, 'p27.final', '2026-10-29T10:01:00+02:00');
  assert.match(msg(fin, '2026-10-29T10:01:00+02:00'), /\nיעד: עד שעתיים מרגע שהתוכן מוכן ומאושר\n/);
  const approved = all('p27', '2026-10-29T10:00:00+02:00');
  const { 'p27.toilai': got, ...finals } = approved;
  // Approved too: Ilai's two hours start with his "קיבלתי" (p27.toilai closes 27), so still the words.
  const [fin2] = offer(c, finals, 'p27.final', '2026-10-29T10:01:00+02:00');
  assert.match(msg(fin2, '2026-10-29T10:01:00+02:00'), /\nיעד: עד שעתיים מרגע שהתוכן מוכן ומאושר\n/);
  // Ilai already marked "קיבלתי" (p27.toilai, protocol v5): nothing to send him.
  assert.deepEqual(offer(c, approved, 'p27.final', '2026-10-29T10:01:00+02:00'), []);
  assert.ok(got);
  const [gantt] = offer(c, { ...approved, 'p28.auto': done('2026-10-29T11:00:00+02:00') }, 'p28.auto', '2026-10-29T11:01:00+02:00');
  assert.match(msg(gantt, '2026-10-29T11:01:00+02:00'), /^היי עירית,\nהגאנט של מספרת רון מוכן: כל התכנים תוזמנו\. לשלוח אותו ללקוח\.\nיעד: היום 11:30\n/); // protocol v10: her 30 office minutes, from the Gantt ready (11:00; v13: the system's p28.auto, it was Ilai's p29.filled)
});

test('nothing to offer: another item, an unchecked one, a mark, or a message to oneself', () => {
  const c = client();
  const when = '2026-10-29T10:00:00+02:00';
  assert.deepEqual(offer(c, { 'p05.logo': done(when) }, 'p05.logo', when), []);
  assert.deepEqual(offer(c, {}, 'p05.got', when), []);
  assert.deepEqual(offer(c, { 'p05.got': { state: 'na', at: when } }, 'p05.got', when), []);
  assert.deepEqual(offer(c, { ...all('p19', when), 'p19.claim': done(when, 'lior') }, 'p19.claim', when), []);
  assert.deepEqual(offer(c, { 'p05.handoff.anna': done(when) }, 'p05.handoff.anna', when), []);
  // Anna took the accesses herself: no message to herself.
  assert.deepEqual(offer(c, { 'p05.got': done(when) }, 'p05.got', when, { from: 'anna' }), []);
  assert.deepEqual(people(offer(c, { 'p05.got': done(when) }, 'p05.got', when, { from: 'irit' })), ['anna']);
  assert.deepEqual(offer(c, { 'p28.auto': done(when) }, 'p28.auto', when, { from: 'irit' }), []);
  assert.deepEqual(people(offer(c, { 'p25.approved': done(when) }, 'p25.approved', when, { from: 'anna' })), ['irit']);
  assert.deepEqual(offer(c, { 'p05.got': done(when) }, 'nonsense', when), []);
});

test('the card\'s "העברות" line: what went to whom, and whether WhatsApp was opened', () => {
  const c = client();
  const now = at('2026-10-20T12:00:00+03:00');
  const checks = { 'p05.got': done('2026-10-20T11:00:00+03:00') };
  const line = (ch, id) => { const s = clientState(c, ch, now); return handoffsOf(c, ch, s, s.states.find((x) => x.proc.id === id), now); };
  const [o] = line(checks, 'p05');
  assert.deepEqual([o.person, o.done, o.sent, o.triggerKey], ['anna', true, null, 'p05.got']);
  assert.deepEqual(line(checks, 'p06'), []);
  const sent = { ...checks, 'p05.handoff.anna': done('2026-10-20T11:02:00+03:00') };
  assert.equal(line(sent, 'p05')[0].sent.at, '2026-10-20T11:02:00+03:00');
  // (The one process trigger, 19's closing of the shoot day, left with v12: no card shows it.)
  assert.equal(clientState(c, all('p19', '2026-10-08T19:00:00+03:00'), now).states.find((x) => x.proc.id === 'p19'), undefined);
  assert.equal(describeMark('p05.handoff.ofir'), 'גישות התקבלו ← אופיר');
  // A record from before 28.10.2026, when the accesses went to Ilai, keeps its words.
  assert.equal(describeMark('p05.handoff.ilai'), 'גישות התקבלו ← עילאי');
  assert.equal(describeMark('r2.p22a.handoff.editor'), 'עורך שויך ← העורך המשויך');
  assert.equal(describeMark('p25.handoff.lior'), 'אופיר אישר את הסרטונים ← ליאור');
  assert.equal(describeMark('p05.got'), null);
});

test('the record names whom WhatsApp was opened for: the editor by name; an old record of Lior\'s 22א keeps his name', () => {
  const c = client({ shoot_type: 'natali', editor: 'nirel' });
  const when = '2026-10-08T19:00:00+03:00';
  // The closing of the shoot day (19) left with v12, and its hand-off with it; its old records keep
  // their words, and one written when Lior had taken the assignment still names him.
  assert.equal(describeMark('p19.handoff.assigner', 'lior'), 'יום הצילום הסתיים ← ליאור');
  assert.equal(describeMark('p19.handoff.assigner', 'ofir'), 'יום הצילום הסתיים ← אופיר');
  assert.equal(describeMark('p19.handoff.assigner'), 'יום הצילום הסתיים ← אופיר');
  // The record of the hand-off that is gone (the first graphics to Irit's check) keeps its words.
  assert.equal(describeMark('p07.handoff.irit'), '9 גרפיקות מוכנות לבדיקה ← עירית');
  assert.equal(describeMark('p07.handoff.ofir'), '9 גרפיקות מוכנות לבדיקה ← אופיר');
  assert.equal(describeMark('p07.handoff.send'), 'אופיר אישר את 9 הגרפיקות ← עירית');
  assert.equal(describeMark('p22a.handoff.editor', 'nirel'), 'עורך שויך ← ניראל');
  assert.equal(describeMark('p22a.handoff.editor', 'editor'), 'עורך שויך ← העורך המשויך');
  // The card's line says whom it was opened for when the editor was changed since.
  const now = at('2026-10-09T10:00:00+03:00');
  const checks = { 'p22a.assigned': done(when), 'p22a.handoff.editor': done('2026-10-08T19:05:00+03:00', 'nirel') };
  const moved = client({ shoot_type: 'natali', editor: 'nadia' });
  const s = clientState(moved, checks, now);
  const [line] = handoffsOf(moved, checks, s, s.states.find((x) => x.proc.id === 'p22a'), now);
  assert.deepEqual([line.person, line.sentTo, line.live], ['nadia', 'ניראל', true]);
});

test('closed clients and finished work: nothing to hand over', () => {
  const when = '2026-10-20T11:00:00+03:00';
  const now = at('2026-10-21T12:00:00+03:00');
  const line = (c, ch, id) => { const s = clientState(c, ch, now); return handoffsOf(c, ch, s, s.states.find((x) => x.proc.id === id), now); };
  const finished = { ...all('p05', when), ...all('p06', when), ...all('p07', when) };
  // A cancelled or ended client: no prompt and no line (with nothing sent).
  for (const status of ['cancelled', 'ended']) {
    const c = client({ status });
    assert.deepEqual(offer(c, { 'p05.got': done(when) }, 'p05.got', when), [], status);
    assert.deepEqual(line(c, finished, 'p05'), [], status);
    assert.deepEqual(line(c, finished, 'p07'), [], status);
    // What was opened in WhatsApp stays as a record, without a button.
    const sent = { ...finished, 'p05.handoff.anna': done(when, 'anna') };
    assert.deepEqual(line(c, sent, 'p05').map((o) => [o.markKey, o.live]), [['p05.handoff.anna', false]], status);
  }
  const c = client({ status: 'ending' });
  assert.deepEqual(people(offer(c, { 'p05.got': done(when) }, 'p05.got', when)), ['anna'], 'a client in its last month is still in work');
  // The next person already did their part: Ofir checked the access (6), Irit sent
  // the graphics (7), the editor was assigned (22א), the gantt went out (29).
  const active = client();
  assert.deepEqual(line(active, finished, 'p05'), []);
  assert.deepEqual(line(active, { 'p05.got': done(when), 'p06.ok': done(when) }, 'p05'), []);
  assert.deepEqual(offer(active, { 'p05.got': done(when), 'p06.ok': done(when) }, 'p05.got', when), []);
  assert.deepEqual(line(active, { 'p07.made': done(when), 'p07.sent': done(when) }, 'p07'), []);
  const shoot = all('p19', when);
  assert.deepEqual(offer(active, { ...shoot, 'p22a.assigned': done(when) }, 'p19.took', when), []);
  assert.deepEqual(line(active, { 'p28.auto': done(when), 'p29.sent': done(when) }, 'p28'), []); // (v13: the line sits with the trigger, 28's p28.auto)
  const rounds = [{ n: 2, shoot_type: 'dms', shoot_at: '2027-03-09T10:00:00+02:00', start_at: '2027-03-01T10:00:00+02:00', editor: 'anna' }];
  const r = client({ rounds });
  assert.deepEqual(line(r, { 'r2.p28.auto': done(when) }, 'r2-p28').map((o) => o.markKey), ['r2.p28.handoff.irit']); // (v13: the mark follows the trigger's process; it was r2.p29.handoff.irit)
  assert.deepEqual(line(r, { 'r2.p28.auto': done(when), 'r2.p29.sent': done(when) }, 'r2-p28'), [], 'a round\'s own items');
  assert.deepEqual(line(r, { 'r2.p28.auto': done(when), 'p29.sent': done(when) }, 'r2-p28').length, 1, 'not the first round\'s');
  // Still open: the line offers it, with a button.
  assert.deepEqual(line(active, { 'p05.got': done(when) }, 'p05').map((o) => [o.person, o.live]), [['anna', true]]);
  // Undone after WhatsApp was opened: the record stays, the button goes.
  assert.deepEqual(line(active, { 'p05.handoff.anna': done(when, 'anna') }, 'p05').map((o) => [o.done, o.live]), [[false, false]]);
});

test('an offer stands while its check does', () => {
  const when = '2026-10-29T10:00:00+02:00';
  const c = client();
  const checks = { 'p05.got': done(when) };
  const [o] = offer(c, checks, 'p05.got', when);
  // (At the test's moment: today the shoot day is behind the client, and that closes 5 as passed.)
  assert.equal(stillStands(o, c, checks, at(when)), true);
  assert.equal(stillStands(o, c, {}, at(when)), false);
  assert.equal(stillStands(o, { ...c, status: 'cancelled' }, checks), false);
  assert.equal(stillStands(o, c, null), false);
  // (The one process trigger, 19's closing of the shoot day, left with v12.)
});

test('wa.me links: straight to the number when known, otherwise WhatsApp asks whom to send to', () => {
  const text = 'היי עילאי,\nגישות התקבלו & הכול טוב?';
  const direct = waLink('972501234567', text);
  assert.ok(direct.startsWith('https://wa.me/972501234567?text='));
  assert.equal(decodeURIComponent(direct.split('?text=')[1]), text);
  assert.ok(waLink('+972-50-123-4567', text).startsWith('https://wa.me/972501234567?text='));
  for (const none of [null, '', 'abc', '12']) assert.ok(waLink(none, text).startsWith('https://wa.me/?text='), String(none));
  assert.equal(clientLink(PAGE, 'a b', 'r2-p24'), 'https://app.astrateg.tech/client.html?id=a%20b#r2-p24');
  assert.equal(clientLink(PAGE, 'c-1'), 'https://app.astrateg.tech/client.html?id=c-1');
});

test('due times are written on the office clock, whatever the zone of the machine', () => {
  const now = at('2026-10-25T23:30:00+02:00'); // Sunday night, just after the move to winter time
  assert.equal(whenText(at('2026-10-25T23:59:00+02:00'), now), 'סוף היום');
  assert.equal(whenText(at('2026-10-26T00:30:00+02:00'), now), 'יום ב׳ 26.10 00:30');
  assert.equal(whenText(at('2026-10-24T22:30:00Z'), now), 'היום 01:30'); // still summer time: 01:30, the same Sunday
  assert.equal(whenText(at('2026-10-31T22:30:00Z'), now), 'יום א׳ 1.11 00:30'); // Saturday in UTC, Sunday in Israel
  assert.equal(whenText(at('2026-11-05T21:59:00Z'), now), 'סוף יום ה׳ 5.11');
});
