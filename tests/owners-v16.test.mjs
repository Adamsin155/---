// Protocol v16 (the owner, 30.12.2026; docs/ops.md, section 166): who owns each step.
//   - the people's roles, the characterizers (Ofir only; Shiel and Lior keep their own meetings);
//   - the accesses, the connections and the campaigns: Anna and Nadia (the client's editor first);
//   - the pages and the Highlights: Amit; the editing on time: Yariv (the morning message);
//   - the settings screen's default owners agree with the protocol's;
//   - the version, the history entry, the migration file (written, not run; no drop/delete/truncate);
//   - the hand-offs and the new automatic one: the shoot day set -> the scripts (11 -> 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PEOPLE, PROCESSES, PROTOCOL_VERSION, CHARACTERIZERS, CHAR_PAIR, ACCESS_PAIR, EDIT_TIMING, characterizerOf,
  accessOwnerOf, withAccess, pagesOwnerOf, answersFor,
} from '../app/protocol.js';
import { PROTOCOL_HISTORY } from '../app/protocol-versions.js';
import { applicableProcesses } from '../app/protocol-logic.js';
import { HANDOFFS, handoffsFor, describeMark } from '../app/handoffs.js';
import { RULES, HAND_NEXT } from '../app/reminder-rules.js';
import { candidates, buildEnv } from '../app/reminder-engine.js';
import { DEFAULT_OWNERS, OWNER_PROCS, ownersOf } from '../app/process-settings.js';
import { mayWrite } from '../scripts/protocol-writers.mjs';
import { dateIL } from '../app/tz.js';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const base = { id: 'c1', name: 'מאפיית הגבעה', status: 'active', shoot_type: 'dms', has_logo: true, rounds: [], contract_end: '2027-12-31', deliverables: { videos: 20, graphics: 30 } };
const ownersAll = (c, id) => {
  const p = applicableProcesses(c).find((x) => x.id === id);
  return [...new Set(p.items.filter((i) => !i.optional && !i.when).flatMap((i) => (typeof i.owners === 'function' ? i.owners(c) : i.owners) || (typeof p.owners === 'function' ? p.owners(c) : p.owners)))];
};
const procOwners = (c, id) => { const p = applicableProcesses(c).find((x) => x.id === id); return typeof p.owners === 'function' ? p.owners(c) : p.owners; };

test('the version: 16, with its history entry; the database\'s current version too', () => {
  assert.equal(PROTOCOL_VERSION, 16);
  const v16 = PROTOCOL_HISTORY.find((v) => v.version === 16);
  assert.equal(v16.date, '2026-12-30');
  assert.ok(v16.changes.length >= 3);
  assert.doesNotMatch(v16.changes.join(' '), /—/, 'a normal hyphen, not a long dash');
  // The version and the writers wait for the switch (docs/ops.md, section 167); the table is safe now.
  const sw = src('supabase/at-switch/20270103110000_protocol_v16.sql');
  assert.match(sw, /protocol_version_current\(\)[\s\S]*select 16/);
  assert.doesNotMatch(sw.replace(/--[^\n]*/g, ''), /\b(drop|delete|truncate)\b/i);
  const sql = src('supabase/migrations/20270103110000_owners_v16.sql');
  assert.doesNotMatch(sql, /protocol_version_current|protocol_writers/);
  assert.match(sql, /create table if not exists public\.process_settings/);
  assert.match(sql, /enable row level security/);
  // Written, not run; nothing removed.
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ''), /\b(drop|delete|truncate)\b/i);
});

test('the roles: Amit the pages, Anna and Nadia the accesses, connections and campaigns, Yariv the editing on time', () => {
  assert.equal(PEOPLE.amit.role, 'עיצוב עמודים');
  for (const p of ['anna', 'nadia']) assert.match(PEOPLE[p].role, /גישות, חיבורים וקמפיינים/);
  assert.match(PEOPLE.yariv.role, /עמידה בזמני העריכה/);
  assert.equal(EDIT_TIMING, 'yariv');
  // Shiel, Nirel and Eli work as before.
  assert.deepEqual([PEOPLE.shiel.role, PEOPLE.eli.name, PEOPLE.nirel.name], ['אפיונים', 'אלי', 'ניראל']);
});

test('the characterization is Ofir\'s: Amit left the list, her old clients are his; Shiel and Lior keep their meetings', () => {
  assert.deepEqual(CHARACTERIZERS, ['ofir', 'shiel', 'lior']);
  assert.deepEqual(CHAR_PAIR, ['ofir']);
  assert.deepEqual(['amit', 'ofir', 'shiel', 'lior', null, 'noam'].map((characterizer) => characterizerOf({ characterizer })), ['ofir', 'ofir', 'shiel', 'lior', 'ofir', 'ofir']);
  assert.deepEqual(procOwners({ ...base, characterizer: 'amit' }, 'p04'), ['ofir']);
  assert.deepEqual(procOwners({ ...base, characterizer: 'shiel' }, 'p04'), ['shiel']);
  // The pages still list her for the live system (docs/ops.md, section 167); the new system's code removes her.
  for (const [page, code] of [['client.html', 'app/client-card.js'], ['clients.html', 'app/clients.js']]) {
    assert.match(src(page), /<option value="amit">/, page);
    assert.match(src(code), /option\[value="amit"\][^\n]*\?\.remove\(\)/, code);
  }
});

test('the accesses (5), the pages\' setup with Metricool (6) and the campaign (30): Anna and Nadia, the client\'s editor first', () => {
  assert.deepEqual(ACCESS_PAIR, ['anna', 'nadia']);
  const anna = { ...base, editor: 'yariv' };
  const nadia = { ...base, editor: 'nirel', editor2: 'nadia' };
  assert.deepEqual([accessOwnerOf(anna), accessOwnerOf(nadia), accessOwnerOf({})], ['anna', 'nadia', 'anna']);
  assert.deepEqual(withAccess(nadia), ['nadia', 'anna']);
  assert.equal(pagesOwnerOf(nadia), 'nadia');
  for (const id of ['p05', 'p06', 'p30']) {
    assert.deepEqual(procOwners(anna, id), ['anna', 'nadia'], id);
    assert.deepEqual(procOwners(nadia, id), ['nadia', 'anna'], id);
  }
  // One of the two answers (the reminders, the lateness): the first; the other still sees and marks it.
  assert.deepEqual(answersFor(['nadia', 'anna']), ['nadia']);
  assert.deepEqual(answersFor(['anna', 'nadia', 'irit']), ['anna', 'irit']);
  for (const key of ['p05.got', 'p06.ok']) for (const p of ['anna', 'nadia']) assert.equal(mayWrite({ person: p, client: anna, key }), true, `${p} ${key}`);
});

test('the Highlights (8) are Amit\'s; the graphics (7) Ilai\'s; the scripts (12) Lior\'s, as before', () => {
  for (const c of [base, { ...base, characterizer: 'shiel' }]) {
    assert.deepEqual(ownersAll(c, 'p08'), ['amit']);
    assert.ok(ownersAll(c, 'p07').includes('ilai'));
    assert.deepEqual(procOwners(c, 'p12'), ['lior']);
  }
  assert.equal(mayWrite({ person: 'amit', client: base, key: 'p08.ok' }), true);
});

// Since 30.12.2026 (the owner: "בדיוק כמו האיפיון של אופיר") the table's default owners are Ofir's table, per
// domain, not the protocol's processes (the protocol's own owners, its reminders and its writers, are unchanged).
test('the settings screen\'s default owners are Ofir\'s table, domain by domain', () => {
  const dom = (k) => [...new Set(Object.entries(DEFAULT_OWNERS).filter(([id]) => (id === 'complaints' ? 'complaints' : id.split('.')[0]) === k).map(([, o]) => o))];
  assert.deepEqual(dom('pkg'), ['omer']);
  assert.deepEqual(dom('sales'), ['stav']);
  assert.deepEqual(dom('char'), ['ofir', 'ofir,anna,nadia']); // v17 (30.12.2026): the accesses are Anna's, Nadia's and Ofir's
  assert.deepEqual(dom('sched'), ['irit']);
  assert.deepEqual(dom('setup'), ['amit,ilai,anna,nadia']);
  assert.deepEqual(dom('scripts'), ['omer']);
  assert.deepEqual(dom('shoot'), ['lior']);
  assert.deepEqual(dom('edit'), ['yariv,anna,nadia']);
  assert.deepEqual(dom('ops'), ['irit,ilai,anna,nadia']);
  assert.deepEqual(dom('complaints'), ['irit,anna,nadia,lior,ofir']);
  assert.deepEqual(dom('keep'), ['stav']);
  for (const [step, o] of Object.entries(DEFAULT_OWNERS)) assert.ok(ownersOf(o).length > 0, step);
  // OWNER_PROCS still names the process behind a step (for reading), every one a step with an owner.
  for (const step of Object.keys(OWNER_PROCS)) assert.ok(DEFAULT_OWNERS[step], step);
});

test('the hand-offs: the accesses to Anna or Nadia, the approved videos to whoever runs the campaign; old records keep their words', () => {
  const point = HANDOFFS.find((p) => p.id === 'access');
  assert.deepEqual(point.to.map((t) => t.id), ['anna', 'nadia']);
  const got = { 'p05.got': { state: 'done', at: IL(2026, 12, 30, 11).toISOString(), by_email: 'irit@x', note: null } };
  const offer = (c) => handoffsFor(c, got, 'p05.got', { now: IL(2026, 12, 30, 11, 1), from: 'irit' }).map((o) => o.person);
  assert.deepEqual(offer(base), ['anna']);
  assert.deepEqual(offer({ ...base, editor: 'nadia' }), ['nadia']);
  const ok = { 'p25.approved': { state: 'done', at: IL(2026, 12, 30, 11).toISOString(), by_email: 'ofir@x', note: null } };
  const campaign = handoffsFor({ ...base, editor: 'nadia' }, ok, 'p25.approved', { now: IL(2026, 12, 30, 11, 1), from: 'ofir' });
  assert.deepEqual(campaign.map((o) => [o.person, o.markKey]), [['irit', 'p25.handoff.irit'], ['nadia', 'p25.handoff.campaign']]);
  assert.equal(describeMark('p25.handoff.lior'), 'אופיר אישר את הסרטונים ← ליאור');
  assert.equal(describeMark('p05.handoff.ofir'), 'גישות התקבלו ← אופיר');
  assert.equal(describeMark('p05.handoff.amit'), 'גישות התקבלו ← עמית');
});

test('the reminders follow: the access check, the campaign, the approved videos', () => {
  const to = (rule, step, i) => { const s = RULES.find((r) => r.id === rule).steps.find((x) => x.id === step); return typeof s.to === 'function' ? s.to(i) : s.to; };
  const c = { ...base, editor: 'nadia' };
  assert.equal(to('access', 'now', { client: c, checker: pagesOwnerOf(c) }), 'nadia');
  assert.equal(to('approved', 'lior', { client: c, ctx: c }), 'nadia');
  assert.equal(to('campaign', 'next', { client: c, ctx: c }), 'nadia');
  assert.equal(RULES.find((r) => r.id === 'access').steps.find((s) => s.id === 'lior').body({ checker: 'nadia' }), 'עבר היעד לבדיקת הגישות ונדיה עוד לא סימנה שבדקה.');
});

test('the automatic hand-off: the shoot day set (11) tells the scripts\' writer (12), once per day set, in the morning message', () => {
  assert.deepEqual(HAND_NEXT.map((h) => [h.id, h.from, h.to]), [['handScripts', 'p11', 'p12']]);
  const rule = RULES.find((r) => r.id === 'handScripts');
  assert.equal(rule.steps.length, 1);
  assert.equal(rule.steps[0].level, 'digest'); // a line of the 08:30 message, not a push of its own
  const staff = ['irit', 'lior', 'ofir', 'anna'].map((p) => ({ email: `${p}@x`, person: p }));
  const ended = { state: 'done', at: IL(2026, 12, 28, 12).toISOString(), by_email: 'ofir@x', note: null };
  const signed = { state: 'done', at: IL(2026, 12, 27, 10).toISOString(), by_email: 'irit@x', note: null };
  const run = (client, now) => {
    const checks = { 'p01.signed': signed, 'p04.ended': ended };
    for (const i of PROCESSES.find((p) => p.id === 'p04').items.filter((x) => !x.optional)) checks[i.key] = ended;
    return candidates(buildEnv({ clients: [client], checks: { [client.id]: checks }, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], subscriptions: [], staff, now }))
      .filter((r) => r.rule === 'handScripts');
  };
  const c = { ...base, deal_at: IL(2026, 12, 27, 9).toISOString(), char_at: IL(2026, 12, 28, 10).toISOString() };
  // No shoot day yet: nothing.
  assert.deepEqual(run({ ...c, shoot_at: null }, IL(2026, 12, 29, 10)), []);
  // The day is set: Lior hears it, with the day.
  const set = { ...c, shoot_at: IL(2027, 1, 12, 10).toISOString() };
  const got = run(set, IL(2026, 12, 29, 10));
  assert.equal(got.length, 1);
  assert.equal(got[0].person, 'lior');
  assert.equal(got[0].title, 'נקבע יום צילום: מאפיית הגבעה');
  assert.match(got[0].body, /אפשר להתחיל לכתוב את התסריטים\.$/);
  // Once per day set: the same day has the same key; a moved day is a new one.
  assert.deepEqual(run(set, IL(2026, 12, 29, 11)).map((r) => r.key), got.map((r) => r.key));
  const moved = run({ ...set, shoot_at: IL(2027, 1, 14, 10).toISOString() }, IL(2026, 12, 29, 11));
  assert.notEqual(moved[0].key, got[0].key);
  // A shoot day that passed is not news.
  assert.deepEqual(run(set, IL(2027, 1, 13, 10)), []);
  // The scripts written: nothing more.
  const written = { ...set };
  const checks = { 'p01.signed': signed, 'p04.ended': ended, 'p12.link': { state: 'done', at: IL(2026, 12, 29, 9).toISOString(), by_email: 'lior@x', note: null } };
  for (const i of PROCESSES.find((p) => p.id === 'p04').items.filter((x) => !x.optional)) checks[i.key] = ended;
  const after = candidates(buildEnv({ clients: [written], checks: { c1: checks }, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], subscriptions: [], staff, now: IL(2026, 12, 29, 10) })).filter((r) => r.rule === 'handScripts');
  assert.deepEqual(after, []);
});
