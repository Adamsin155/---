// Process 6 passes to Ofir (the owner's decision of 28.10.2026: "להוריד מעילאי את כל עניין הגישות
// לרשתות, זה צריך לעבור לאופיר"; docs/ops.md, section 71). Checking every login, opening new
// networks and setting the pages up are Ofir's; Lior keeps the broken logins; nothing of 6 stays
// Ilai's, who keeps his graphics, the Gantt and his read of the vault. From 1.11 the process
// was shared with Noam, who left on 10.11.2026 (tests/noam.test.mjs): it is Ofir's again.
//   - the protocol: the owners, the work lists, who may write, no new protocol version;
//   - the hand-off of 5 and the reminders go to Ofir, never to Ilai;
//   - Ilai's characterization-day card has no access line and no page line; the vault's statuses
//     still check the access by themselves (app/access-check.js), now from Ofir's list;
//   - the words the client reads in the welcome message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROCESSES, PROTOCOL_VERSION } from '../app/protocol.js';
import { PROTOCOL_HISTORY } from '../app/protocol-versions.js';
import { clientState, openItemsFor } from '../app/protocol-logic.js';
import { HANDOFFS, handoffsFor, describeMark } from '../app/handoffs.js';
import { RULES } from '../app/reminder-rules.js';
import { charDay } from '../app/ilai-logic.js';
import { PAGE_KEYS, ACCESS_KEYS, accessChecked, AUTO_ACCESS_NOTE } from '../app/access-check.js';
import { CLIENT_ROLES } from '../app/messages-logic.js';
import { mayWrite } from '../scripts/protocol-writers.mjs';

const IL = (y, m, d, h = 0, min = 0) => new Date(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00+03:00`);
const P06 = PROCESSES.find((p) => p.id === 'p06');
const src = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
const done = (at, by = 'irit@x') => ({ state: 'done', at: at.toISOString(), by_email: by, note: null });
const client = { id: 'c1', name: 'מאפיית שחר', status: 'active', characterizer: 'ofir', has_logo: true, char_at: IL(2026, 10, 20, 8).toISOString(), deal_at: IL(2026, 10, 19, 9).toISOString(), created_at: IL(2026, 10, 19, 9).toISOString(), rounds: [], deliverables: { videos: 25, graphics: 36 } };
const itemsOf = (id) => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional && !i.when).map((i) => i.key);

test('the protocol: the whole of 6 is Ofir\'s; Lior keeps the broken logins; nothing of it is Ilai\'s', () => {
  // v16 (30.12.2026): 6 is Anna's and Nadia's (the client's editor first, else Anna); it was Ofir's (and Amit's).
  assert.deepEqual(P06.owners(client), ['anna', 'nadia']);
  assert.deepEqual(P06.owners({ ...client, editor: 'nadia' }), ['nadia', 'anna']);
  const st = clientState(client, {}, IL(2026, 10, 20, 12));
  const p06 = st.states.find((s) => s.proc.id === 'p06');
  const by = Object.fromEntries(p06.proc.items.map((i) => [i.key, i.owners]));
  for (const k of [...ACCESS_KEYS, ...PAGE_KEYS]) assert.deepEqual(by[k], ['anna', 'nadia'], k);
  assert.equal(by['p06.recovered'], undefined); // Lior's broken logins left the protocol in v12 (to nobody)
  assert.ok(!Object.values(by).flat().includes('ilai'));
  // Who owns an item is not a protocol version (app/protocol-versions.js): still 11, no new entry.
  assert.equal(PROTOCOL_VERSION, 16); // 16 since 30.12.2026 (owners of every step, docs/ops.md section 166); 15 since 27.12.2026 (Eli: two marks, tests/protocol-versions.test.mjs); 14 since 10.11.2026 (the editors' marks, docs/ops.md section 126); 12 since 3.11.2026 (Lior's four things), 13 since 9.11.2026; this change did not move it
  assert.equal(PROTOCOL_HISTORY.at(-1).version, 16); // (v16: the owners, 30.12.2026; v15: Eli's two marks, 27.12.2026)
  // A new network to open is for Anna and Nadia (v16): 5's own note says so.
  assert.match(PROCESSES.find((p) => p.id === 'p05').ownerNote, /אין רשתות: משימה להן לפתוח/);
});

test('the lists: after the accesses, 6 is on Ofir\'s list and not on Ilai\'s', () => {
  const checks = {};
  for (const id of ['p01', 'p02', 'p03', 'p04']) for (const k of itemsOf(id)) checks[k] = done(IL(2026, 10, 20, 8, 55));
  checks['p05.access'] = done(IL(2026, 10, 20, 9), 'ofir@x');
  const now = IL(2026, 10, 20, 9, 10);
  const st = clientState(client, checks, now);
  const open = (who) => openItemsFor(who, client, checks, st, now).filter((e) => e.proc.id === 'p06').map((e) => e.item.key);
  assert.deepEqual(open('anna'), ['p06.ok']); // v14 (Ofir: "לאחד"): one mark for the nine; v16: Anna's
  assert.deepEqual(open('ofir'), []);
  assert.deepEqual(open('ilai'), []);
  // Ilai's characterization day: his graphics and the Gantt skeleton only.
  const [card] = charDay({ clients: [client], stateOf: (c) => clientState(c, checks, now), checks: { c1: checks }, now });
  assert.deepEqual(card.lines.map((l) => l.key), ['graphics', 'gantt']);
});

test('who writes 6: the office (Ofir among them); Ilai no more, and still his own items elsewhere', () => {
  for (const k of [...P06.items.map((i) => i.key), 'p06.claim', 'p06.handoff.ofir']) {
    assert.equal(mayWrite({ person: 'ofir', client, key: k }), true, k);
    assert.equal(mayWrite({ person: 'ilai', client, key: k }), false, k);
  }
  // (v13: p29.filled left the protocol; the Gantt's close is p28.auto, which the system writes in Ilai's name.)
  for (const k of ['p05.newlogo', 'p07.made', 'p07b.posted', 'p23b.posted', 'p28.auto']) assert.equal(mayWrite({ person: 'ilai', client, key: k }), true, k);
});

test('the hand-off of 5: to Ofir, never to himself; an old record to Ilai keeps its words', () => {
  const point = HANDOFFS.find((p) => p.id === 'access');
  const UNTIL = ['p06.ok', 'p06.verified']; // v14: the one mark, or the old check
  // v16: to Anna, or to Nadia on a client she edits.
  assert.deepEqual(point.to.map((t) => [t.id, t.person(client), t.proc, t.until]), [['anna', 'anna', 'p06', UNTIL], ['nadia', null, 'p06', UNTIL]]);
  const checks = { 'p05.got': done(IL(2026, 10, 20, 11)) };
  const at = { now: IL(2026, 10, 20, 11, 1) };
  assert.deepEqual(handoffsFor(client, checks, 'p05.got', { ...at, from: 'irit' }).map((o) => [o.person, o.markKey]), [['anna', 'p05.handoff.anna']]);
  assert.deepEqual(handoffsFor(client, checks, 'p05.got', { ...at, from: 'anna' }), []);
  assert.equal(describeMark('p05.handoff.ofir'), 'גישות התקבלו ← אופיר');
  assert.equal(describeMark('p05.handoff.ilai'), 'גישות התקבלו ← עילאי');
});

test('the reminders of the accesses go to Ofir; none of them to Ilai', () => {
  // Since 1.11.2026 to the client's characterizer (here Ofir): the steps name the person from the case.
  // v16: to Anna or Nadia (pagesOwnerOf); the steps keep their ids.
  const i = { client, checker: 'anna' };
  const steps = (id) => RULES.find((r) => r.id === id).steps.map((s) => [s.id, typeof s.to === 'function' ? s.to(i) : s.to]);
  assert.deepEqual(steps('access'), [['now', 'anna'], ['ofir30', 'anna'], ['lior', 'lior']]);
  assert.deepEqual(steps('accessForm'), [['irit', 'irit'], ['ofir', 'anna'], ['lior', 'lior']]);
  assert.deepEqual(steps('accessClosed'), [['irit', 'irit'], ['ofir', 'anna']]);
  assert.equal(RULES.find((r) => r.id === 'access').steps.find((s) => s.id === 'lior').body(i), 'עברו 30 דקות מקבלת הגישות ואנה עוד לא סימנה שבדקה.');
});

test('the vault\'s statuses say how far the check is; since v14 they close nothing (6 is one mark with the pages and Metricool)', () => {
  const at = IL(2026, 10, 20, 12);
  assert.equal(accessChecked([{ status: 'ok', updated_at: IL(2026, 10, 20, 12, 5).toISOString() }, { status: 'missing', updated_at: IL(2026, 10, 20, 12, 6).toISOString() }], at), true);
  assert.equal(accessChecked([{ status: 'new', updated_at: IL(2026, 10, 20, 12, 5).toISOString() }], at), false);
  assert.equal(AUTO_ACCESS_NOTE, 'נסגר לבד: כל הרשתות בכספת קיבלו סטטוס');
  // The pages: Ilai's card has no access line and no page line, and marks nothing of 6 itself.
  const card = src('ilai-card.js');
  assert.doesNotMatch(card.replace(/\/\/[^\n]*/g, ''), /p06\.|loadAccessStatusForWork|AUTO_ACCESS_NOTE/);
  // Ofir's list lays 6 out in its two parts and marks the check from the statuses; the client
  // card's vault marks it for the office only.
  assert.match(src('clients.js'), /accessPanel\(g, \{ checks: checks\[g\.client\.id\] \|\| \{\}, row: rowOf \}\)/);
  // v14: nothing is written from the statuses any more, on the list or in the card.
  assert.match(src('client-card.js'), /async function autoAccessCheck\(\) \{\}/);
  assert.doesNotMatch(src('access-check-ui.js').replace(/\/\/[^\n]*/g, ''), /setCheck|AUTO_ACCESS_NOTE/);
  // A network to open, from the vault's dialog, is a task for whoever sets the pages up (Ofir, or Noam since 1.11.2026).
  assert.match(src('client-card.js'), /const owner = st === 'broken' \? 'lior' : pagesOwnerOf\(client\);/);
});

test('the welcome message: the pages are Ofir\'s, Ilai makes the graphics', () => {
  const roles = Object.fromEntries(CLIENT_ROLES);
  assert.match(roles.ofir, /סידור העמודים/);
  assert.doesNotMatch(roles.ilai, /עמוד/);
});
