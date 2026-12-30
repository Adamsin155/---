// Shiel (the owner's decision of 9.11.2026; docs/ops.md, section 113): a characterizer like Ofir
// who does ONLY the characterization, and gets no notification at all.
//   - the people: his row, his scope ('own'), the lists the team screen and the function keep, the
//     characterizers Irit can pick (the card, "קביעת מועד", "פגישה חדשה");
//   - the owners: 4 and 5 are his for his client; 6, 8 and 8ב are Ofir's (Noam's until she left on
//     10.11.2026); the hand-off of 5 goes to Ofir;
//   - nothing reaches him: no reminder of any rule, no digest, no line in the owners' 19:00 table, and
//     nobody is reminded instead when his meeting is not marked (the rule `char`, step `irit`);
//   - nobody can give him a task (staff tasks, the card's tasks, decisions, the pass, prep);
//   - the screens: the meeting's form, the whole clients list; not the Gantt, Metricool or the links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PEOPLE, SCOPE, TEAM_PEOPLE, STAFF_PEOPLE, ASSIGNABLE_PEOPLE, PROCESSES, CHARACTERIZERS, SILENT_PEOPLE, isSilent,
  characterizerOf, pagesOwnerOf,
} from '../app/protocol.js';
import { applicableProcesses, clientState, openItemsFor } from '../app/protocol-logic.js';
import { handoffsFor } from '../app/handoffs.js';
import { REMINDER_PEOPLE, lateRungOf } from '../app/reminder-rules.js';
import { computeReminders, candidates, buildEnv, planDigests } from '../app/reminder-engine.js';
import { daySummary } from '../app/day-summary.js';
import { ofirMeetings } from '../app/office-marks.js';
import { mayWrite } from '../scripts/protocol-writers.mjs';
import { writesChar, MEETING_PEOPLE, listsAllClients, seesGantt, CHAR_WRITERS, avatarFill } from '../app/shell-rules.js';
import { canConnect } from '../app/metricool-connect-logic.js';
import { canManageAccessLinks } from '../app/access-data.js';
import { worksCycle } from '../app/month-ui.js';
import { MEET_PEOPLE } from '../app/new-meeting-logic.js';
import { ASSIGNEES } from '../app/staff-tasks-logic.js';
import { intakeShortcut } from '../app/intake-ui.js';
import { OFFICE_PERSONS } from '../app/team-rules.js';
import { PERSONS, OFFICE_PERSONS as FN_OFFICE } from '../supabase/functions/staff-admin/rules.js';
import { importKeys } from '../app/client-open.js';
import { IMPORT_NOTE, CHAR_ENDED } from '../app/protocol-logic.js';
import { dateIL } from '../app/tz.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const STAFF = ['irit', 'lior', 'ofir', 'ilai', 'shiel', 'nadia'].map((p) => ({ email: `${p}@x`, person: p })).concat([{ email: 'owner@x', person: null }]);
const base = { status: 'active', shoot_type: 'dms', has_logo: true, rounds: [], contract_end: '2027-12-31', deal_at: IL(2026, 11, 1, 10).toISOString(), created_by_email: 'irit@x', deliverables: { videos: 25, graphics: 36 } };
const shiels = { ...base, id: 's1', name: 'מספרת שיאל', characterizer: 'shiel' };
// An old client of Noam's (she left on 10.11.2026): Ofir's work now.
const noams = { ...base, id: 'n1', name: 'קפה נעמה', characterizer: 'noam' };
const ownersOf = (c, id) => {
  const p = applicableProcesses(c).find((x) => x.id === id);
  return [...new Set(p.items.filter((i) => !i.optional && !i.when).flatMap((i) => (typeof i.owners === 'function' ? i.owners(c) : i.owners) || (typeof p.owners === 'function' ? p.owners(c) : p.owners)))].sort();
};
const done = (key, at, by = 'irit@x') => ({ client_id: null, item_key: key, state: 'done', at: at.toISOString(), by_email: by, note: null });
// A world with one client whose meeting is at `charAt`, everything before it imported.
function world(c, charAt) {
  const client = { ...c, char_at: charAt.toISOString() };
  const checks = { [client.id]: Object.fromEntries(importKeys('char').map((k) => [k, { ...done(k, IL(2026, 11, 1, 9)), client_id: client.id, note: IMPORT_NOTE }])) };
  return { clients: [client], checks, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], subscriptions: [], staff: STAFF, client };
}
// Every reminder candidate of every rule over a whole working week, minute by quarter hour.
function allWeek(w, from, days = 5) {
  const out = [];
  for (let t = from.getTime(); t < from.getTime() + days * 864e5; t += 15 * 6e4) out.push(...candidates(buildEnv({ ...w, now: new Date(t) })));
  return out;
}

test('the people: Shiel on the team, an own screen, a characterizer Irit can pick everywhere', () => {
  assert.deepEqual(PEOPLE.shiel, { key: 'shiel', name: 'שיאל', role: 'אפיונים' });
  assert.equal(SCOPE.shiel, 'own');
  assert.ok(TEAM_PEOPLE().some((p) => p.key === 'shiel'), 'the team screen has his row');
  assert.deepEqual(PERSONS, TEAM_PEOPLE().map((p) => p.key));
  assert.ok(CHARACTERIZERS.includes('shiel'));
  assert.equal(CHARACTERIZERS.at(-1), 'lior', 'Lior stays last: only when nobody else can');
  assert.deepEqual(MEET_PEOPLE, CHARACTERIZERS); // "קביעת מועד" and "פגישה חדשה"
  for (const page of ['client.html', 'clients.html']) {
    assert.match(readFileSync(new URL(`../${page}`, import.meta.url), 'utf8'), /<option value="shiel">שיאל<\/option>/, page);
  }
  assert.ok(OFFICE_PERSONS.includes('shiel'));
  assert.deepEqual(FN_OFFICE, OFFICE_PERSONS);
  assert.notEqual(avatarFill('shiel'), avatarFill('nobody'), 'a colour of his own');
  assert.deepEqual(SILENT_PEOPLE, ['shiel', 'gal', 'omer']); // Gal, the bookkeeper (16.11.2026), Omer (9.12.2026): no notifications either
  assert.equal(isSilent('noam'), false);
});

test('the owners (v16, 30.12.2026): the meeting (4) is his; the logins and the pages (5, 6) Anna\'s and Nadia\'s; the Highlights (8) Amit\'s', () => {
  assert.equal(characterizerOf(shiels), 'shiel');
  assert.equal(pagesOwnerOf(shiels), 'anna');
  assert.deepEqual(ownersOf(shiels, 'p04').filter((p) => p !== 'irit'), ['shiel']);
  assert.deepEqual(ownersOf(shiels, 'p05'), ['anna', 'nadia']);
  assert.deepEqual(ownersOf(shiels, 'p06'), ['anna', 'nadia']);
  assert.deepEqual(ownersOf(shiels, 'p08'), ['amit']); // (v14: 8ב left, one mark in 8)
  assert.equal(lateRungOf('p08b', shiels), 'anna');
  // Everyone's client: the same.
  assert.equal(pagesOwnerOf(noams), 'anna');
  assert.equal(pagesOwnerOf({ characterizer: 'lior' }), 'anna');
  assert.equal(pagesOwnerOf({ characterizer: 'ofir', editor: 'nadia' }), 'nadia');
  // Not Ofir's meeting: his fast ladder does not wait for it.
  assert.equal(ofirMeetings([{ ...shiels, char_at: IL(2026, 11, 2, 10).toISOString() }], () => ({})).length, 0);
  // His list: process 4 of his client; never 6.
  const checks = {};
  for (const id of ['p01', 'p02', 'p03']) for (const i of PROCESSES.find((p) => p.id === id).items.filter((x) => !x.optional && !x.when)) checks[i.key] = done(i.key, IL(2026, 11, 2, 8));
  const now = IL(2026, 11, 2, 9);
  const c = { ...shiels, char_at: IL(2026, 11, 2, 8, 30).toISOString() };
  const mine = openItemsFor('shiel', c, checks, clientState(c, checks, now), now).map((e) => e.proc.id);
  assert.ok(mine.includes('p04'));
  assert.ok(!mine.includes('p06'));
});

test('the hand-off of 5: to Anna (v16), also when Shiel marked it', () => {
  // v14: offered when 5 is complete, by its one mark (p05.got).
  const checks = { 'p05.got': done('p05.got', IL(2026, 11, 2, 11), 'shiel@x') };
  const offers = (from) => handoffsFor(shiels, checks, 'p05.got', { now: IL(2026, 11, 2, 11, 1), from }).map((o) => [o.person, o.markKey]);
  assert.deepEqual(offers('shiel'), [['anna', 'p05.handoff.anna']]);
  assert.deepEqual(offers('irit'), [['anna', 'p05.handoff.anna']]);
});

test('no reminder reaches Shiel, and nobody is told instead that his meeting is not marked', () => {
  // Sunday 8.11.2026 at 11:00, nothing marked after it, for a whole week.
  const meeting = IL(2026, 11, 8, 11);
  const w = world(shiels, meeting);
  const got = allWeek(w, IL(2026, 11, 5, 8));
  assert.deepEqual(got.filter((r) => r.person === 'shiel').map((r) => r.key), []);
  assert.deepEqual(got.filter((r) => r.rule === 'char').map((r) => r.key), [], 'no "האפיון לא סומן" to Irit');
  assert.deepEqual(computeReminders({ ...w, now: IL(2026, 11, 8, 13, 45) }).filter((r) => r.rule === 'char'), []);
  // The same week for Noam's old client: Ofir and Irit are told (the rule still works for everyone else).
  const n = allWeek(world(noams, meeting), IL(2026, 11, 7, 18), 2);
  assert.ok(n.some((r) => r.rule === 'char' && r.step === 'end' && r.person === 'ofir'));
  assert.ok(n.some((r) => r.rule === 'char' && r.step === 'irit' && r.person === 'irit'));
});

test('after his meeting the work goes on: the access to check to Anna, the Highlights\' clock to Amit (v16)', () => {
  const meeting = IL(2026, 11, 8, 10);
  const w = world(shiels, meeting);
  const ck = w.checks[w.client.id];
  for (const i of PROCESSES.find((p) => p.id === 'p04').items.filter((x) => !x.optional)) ck[i.key] = { ...done(i.key, IL(2026, 11, 8, 11, 30), 'shiel@x'), client_id: w.client.id };
  ck[CHAR_ENDED] = { ...done(CHAR_ENDED, IL(2026, 11, 8, 11, 30), 'shiel@x'), client_id: w.client.id };
  ck['p05.access'] = { ...done('p05.access', IL(2026, 11, 8, 11, 30), 'shiel@x'), client_id: w.client.id };
  const at = candidates(buildEnv({ ...w, now: IL(2026, 11, 8, 11, 31) }));
  assert.ok(at.some((r) => r.rule === 'access' && r.step === 'now' && r.person === 'anna'), JSON.stringify(at.map((r) => r.key)));
  assert.ok(at.some((r) => r.rule === 'started' && r.person === 'amit'));
  assert.deepEqual(at.filter((r) => r.person === 'shiel'), []);
});

test('no digest, no table row: the morning digest and the owners\' 19:00 table leave him out', { skip: LATE_SKIP }, () => {
  const w = world(shiels, IL(2026, 11, 2, 10)); // a week before: his meeting is long late
  const now = IL(2026, 11, 9, 8, 30);
  const env = buildEnv({ ...w, now, staff: STAFF.map((s) => s) });
  const digests = planDigests({ env, now });
  assert.deepEqual(digests.filter((d) => d.person === 'shiel'), []);
  const at19 = IL(2026, 11, 9, 19);
  const e19 = buildEnv({ ...w, now: at19 });
  const sum = daySummary({ clients: e19.clients, checksOf: e19.checksOf, stateOf: e19.stateOf, tasks: [], personOf: e19.personOf, now: at19 });
  assert.deepEqual(sum.rows.filter((r) => r.person === 'shiel'), []);
  assert.ok(sum.items.every((x) => !x.who.includes('shiel')));
  // The same for Noam's old client: the late meeting is in the table, as Ofir's (the table still works).
  const n = buildEnv({ ...world(noams, IL(2026, 11, 2, 10)), now: at19 });
  const nsum = daySummary({ clients: n.clients, checksOf: n.checksOf, stateOf: n.stateOf, tasks: [], personOf: n.personOf, now: at19 });
  assert.ok(nsum.rows.some((r) => r.person === 'ofir'), JSON.stringify(nsum.rows));
});

test('nobody can give him a task', () => {
  assert.ok(!REMINDER_PEOPLE.has('shiel'));
  assert.ok(!ASSIGNEES().some((p) => p.key === 'shiel'), 'staff tasks ("נודניק")');
  assert.ok(!ASSIGNABLE_PEOPLE().some((p) => p.key === 'shiel'), 'the card\'s tasks, decisions, the pass, prep');
  assert.ok(STAFF_PEOPLE().some((p) => p.key === 'shiel'), 'still on the office\'s work lists and filters');
  assert.ok(ASSIGNEES().some((p) => p.key === 'ofir'));
  assert.ok(!ASSIGNEES().some((p) => p.key === 'noam'), 'Noam left on 10.11.2026');
  // The pickers use the list without him.
  for (const f of ['app/client-card.js', 'app/decisions.js', 'app/pass.js', 'app/prep.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(src.includes('ASSIGNABLE_PEOPLE()'), f);
  }
});

test('the screens: the meeting\'s form and every client; not the Gantt, Metricool or the clients\' links', () => {
  const shiel = { me: 'shiel', scope: 'own', error: null };
  assert.ok(MEETING_PEOPLE.includes('shiel'));
  assert.ok(CHAR_WRITERS.includes('shiel'));
  assert.equal(writesChar(shiel), true); // "אפיון חדש" and the form
  assert.equal(listsAllClients('shiel'), true);
  // (The card's shortcut to the meeting's form, intakeShortcut in app/intake-ui.js, reads MEETING_PEOPLE; it needs a page.)
  assert.equal(intakeShortcut('p06', 's1', { scope: 'own', me: 'shiel' }), null);
  assert.equal(seesGantt(shiel), false);
  assert.equal(worksCycle(shiel), false);
  assert.equal(canConnect(shiel), false);
  assert.equal(canManageAccessLinks({ me: 'shiel', scope: 'own' }), false);
});

test('who writes: Shiel the items of 4 and the meeting\'s marks of 5; not 5\'s one mark (v16), 6, 8 or the office\'s', () => {
  for (const key of ['p04.address', 'p04.saved', 'p05.access', 'p05.logo', 'p05.colors', 'p05.photos', 'p05.videos']) assert.equal(mayWrite({ person: 'shiel', client: shiels, key }), true, key);
  // v16: p05.got is Anna's and Nadia's; the meeting's own marks above still pass 5 when all are in.
  for (const key of ['p05.got', 'p06.ok', 'p08.ok', 'p06.verified', 'p08.done', 'p08b.posted', 'p04.followup', 'p07.made', 'p22a.assigned']) assert.equal(mayWrite({ person: 'shiel', client: shiels, key }), false, key);
  // 17.11.2026: the end of his meeting and the vault mark the same tap writes (docs/ops.md, section 139).
  for (const key of ['p04.ended', 'p05.vault']) assert.equal(mayWrite({ person: 'shiel', client: shiels, key }), true, key);
  assert.equal(mayWrite({ person: 'shiel', client: shiels, key: 'p04.saved', note: 'ייבוא' }), false, 'no imported history');
  assert.equal(mayWrite({ person: 'ofir', client: shiels, key: 'p06.ok' }), true); // v14: one mark
  assert.equal(mayWrite({ person: 'noam', client: shiels, key: 'p06.ok' }), false, 'Noam left on 10.11.2026');
});
