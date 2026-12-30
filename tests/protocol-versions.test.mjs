// Protocol versions per client (app/protocol-versions.js through
// app/protocol-logic.js; plan stage 5: "פריט חדש לא מסמן לקוחות קיימים כ'באיחור'").
// Items added after a client started are "fresh": never late, still work to do; a
// deadline a later version shortened stays as it was for that client. npm test
// runs this under UTC, New York and Jerusalem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PROCESSES, PROTOCOL_VERSION } from '../app/protocol.js';
import { clientState, openItemsFor, applicableProcesses } from '../app/protocol-logic.js';
import {
  PROTOCOL_HISTORY, LATEST, itemSince, versionOf, adjustForVersion, dueStartedUnder, laterDue, freshText, editingDaysOf,
} from '../app/protocol-versions.js';
import { importKeys } from '../app/client-open.js';
import { dateIL, partsIL } from '../app/tz.js';
// No lateness in the new system (the owner, 30.12.2026; app/late-view.js): the tests of lateness itself
// (and of the reds and the hourly "ממתין ללקוח" ring) skip while the switch is off; tests/late-view.test.mjs checks the off state.
import { SHOW_LATE as NEW_SHOW_LATE, WAITING_RING as NEW_WAITING_RING } from '../app/late-view.js';
const LATE_SKIP = !NEW_SHOW_LATE && 'no lateness in the new system (app/late-view.js)';
const WAIT_SKIP = !NEW_WAITING_RING && 'the hourly "ממתין ללקוח" ring is off (app/late-view.js)';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const day = (d) => { const p = partsIL(d); return `${p.day}.${p.month} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };
const KEYS = PROCESSES.flatMap((p) => p.items.map((i) => i.key));
const client = (o = {}) => ({
  id: 'c1', name: 'לקוח', status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true, rounds: [],
  deal_at: IL(2026, 10, 11, 9).toISOString(), char_at: IL(2026, 10, 12, 10).toISOString(), contract_end: '2027-10-11', ...o,
});
const CLIENT = client;
const imported = (station, at = IL(2026, 10, 12, 12)) => Object.fromEntries(importKeys(station).map((k) => [k, { state: 'done', at: at.toISOString(), note: 'ייבוא' }]));
const stateOf = (c, checks, now) => clientState(c, checks, now);
const proc = (s, id) => s.states.find((x) => x.proc.id === id);

test('the history covers the protocol: one entry per version up to PROTOCOL_VERSION, every recorded key and process exists', () => {
  assert.deepEqual(PROTOCOL_HISTORY.map((v) => v.version), Array.from({ length: PROTOCOL_VERSION }, (_, i) => i + 1));
  assert.equal(LATEST, PROTOCOL_VERSION, 'add the new version to PROTOCOL_HISTORY in app/protocol-versions.js');
  for (const v of PROTOCOL_HISTORY) {
    assert.ok(v.title && v.changes.length && /^\d{4}-\d{2}-\d{2}$/.test(v.date), `v${v.version}`);
    for (const k of [...(v.items || []), ...(v.always || [])]) assert.ok(KEYS.includes(k), `v${v.version}: ${k} is not in the protocol`);
    for (const id of Object.keys(v.due || {})) assert.ok(PROCESSES.some((p) => p.id === id), `v${v.version}: ${id}`);
  }
  // Every item the first protocol did not have is recorded with the version that added it:
  // 139 items of version 1 are still in the protocol. A new item not recorded fails here.
  // (`always`: an item a version added for every client, whatever version it started under. Version 9's
  // one new item, Ofir's approval of the first graphics, is recorded so, and is not "חדש בפרוטוקול".)
  const recorded = new Set(PROTOCOL_HISTORY.flatMap((v) => [...(v.items || []), ...(v.always || [])]));
  assert.equal(KEYS.filter((k) => !recorded.has(k)).length, 139, 'record the new items in PROTOCOL_HISTORY (items, or always) with the version that added them');
  assert.deepEqual(PROTOCOL_HISTORY.find((v) => v.version === 9).always, ['p07.ofir']);
});

test('the database stamps the same current version (the latest migration that sets it)', () => {
  // With what runs when the new system opens to all (supabase/at-switch/; docs/ops.md, section 167).
  let last = null;
  const files = ['migrations', 'at-switch'].flatMap((d) => { const dir = new URL(`../supabase/${d}/`, import.meta.url); return readdirSync(dir).filter((x) => x.endsWith('.sql')).map((f) => ({ f, url: new URL(f, dir), sw: d === 'at-switch' })); });
  for (const { url } of files.sort((a, b) => (a.f === b.f ? Number(a.sw) - Number(b.sw) : a.f < b.f ? -1 : 1))) {
    const m = /function private\.protocol_version_current\(\)[^$]*\$\$\s*select\s+(\d+)\s*\$\$/i.exec(readFileSync(url, 'utf8'));
    if (m) last = Number(m[1]);
  }
  assert.equal(last, PROTOCOL_VERSION, 'raise private.protocol_version_current() in a migration');
});

test('the migration sets old rows by the same times the screens read them with', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20260930190000_year.sql', import.meta.url), 'utf8');
  const cuts = [...sql.matchAll(/when created_at < '([^']+)' then (\d)/g)].map((m) => [Date.parse(m[1].replace(' ', 'T').replace('+00', 'Z')), Number(m[2]) + 1]);
  assert.deepEqual(cuts, PROTOCOL_HISTORY.filter((v) => v.since).map((v) => [Date.parse(v.since), v.version]));
});

test('which version an item came in, and which version a client started under', () => {
  assert.equal(itemSince('p01.signed'), 1);
  assert.equal(itemSince('p12a.read'), 2);
  assert.equal(itemSince('r2.p12a.read'), 2);
  assert.equal(itemSince('p17b.arrived'), 4);
  assert.equal(itemSince('p27.toilai'), 2);
  assert.equal(versionOf({ protocol_version: 4 }), 4);
  assert.equal(versionOf({ protocol_version: '3' }), 3);
  for (const bad of [undefined, null, 0, 99, 'x', 2.5]) assert.equal(versionOf({ protocol_version: bad }), PROTOCOL_VERSION, String(bad));
  // A row still at the column's old default (before the migration stamps it) reads as
  // the migration sets it: by when it was opened, never above 4.
  const at = (iso) => versionOf({ protocol_version: 1, created_at: iso });
  assert.deepEqual(['2026-09-29T12:00:00Z', '2026-09-29T13:40:00Z', '2026-09-29T15:00:00Z', '2026-09-29T18:00:00Z', '2026-10-04T09:00:00Z'].map(at), [1, 2, 3, 4, 4]);
  assert.equal(versionOf({ protocol_version: 1 }), 1);
  assert.equal(versionOf({ protocol_version: 5, created_at: '2026-09-29T12:00:00Z' }), 5);
  assert.equal(dueStartedUnder('p12', 4).businessDays, 3);
  assert.equal(dueStartedUnder('p12', 5), null);
  assert.equal(dueStartedUnder('p22', 1).businessDays, 5);
  assert.equal(dueStartedUnder('p22', 2).businessDays, 3);
  // Version 11 (21.10.2026): editing in 2 business days; a client from before keeps 3, a new one has 2.
  assert.equal(dueStartedUnder('p22', 10).businessDays, 3);
  assert.equal(dueStartedUnder('p24', 10).businessDays, 3);
  assert.equal(dueStartedUnder('p22', 11), null);
  assert.equal(editingDaysOf({ protocol_version: 10 }), 3);
  assert.equal(editingDaysOf({ protocol_version: 11 }), 2);
  assert.equal(editingDaysOf({}), 2);
  assert.equal(laterDue(null, null), null);
  assert.equal(laterDue(IL(2026, 1, 1), null).getTime(), IL(2026, 1, 1).getTime());
  assert.equal(laterDue(IL(2026, 1, 1), IL(2026, 1, 2)).getTime(), IL(2026, 1, 2).getTime());
  assert.match(freshText(4), /חדש בפרוטוקול \(גרסה 4\)/);
});

test('a client on the current version (or without one) is untouched', () => {
  for (const v of [PROTOCOL_VERSION, undefined]) {
    const c = client({ protocol_version: v });
    const procs = applicableProcesses(c);
    assert.equal(procs.some((p) => p.dueBefore || p.items.some((i) => i.fresh)), false, String(v));
  }
  const list = [{ id: 'p01', items: [{ key: 'p01.signed' }] }];
  assert.equal(adjustForVersion(list, { protocol_version: PROTOCOL_VERSION }), list);
});

test('v4 client, v5 change: the scripts are due on business day 3 as it started, not day 2; a v5 client is late', { skip: LATE_SKIP }, () => {
  const checks = imported('content'); // everything before the scripts, imported
  delete checks['p12a.read']; delete checks['p12a.call'];
  for (const k of importKeys('content')) if (k.startsWith('p12a.')) checks[k] = { state: 'done', at: IL(2026, 10, 12, 16).toISOString() };
  // Characterization Monday 12.10: day 2 ends Wednesday 14.10, day 3 Thursday 15.10. (A deal long before:
  // the scripts' 7 business days of section 162 passed, so each version's own deadline counts.)
  const now = IL(2026, 10, 15, 10);
  const client = (o) => CLIENT({ deal_at: IL(2026, 9, 1, 9).toISOString(), ...o });
  const v5 = proc(stateOf(client({ protocol_version: 5 }), checks, now), 'p12');
  const v4 = proc(stateOf(client({ protocol_version: 4 }), checks, now), 'p12');
  assert.equal(day(v5.dueAt), '14.10 18:00');
  assert.equal(v5.status, 'overdue');
  assert.equal(day(v4.dueAt), '15.10 18:00');
  assert.equal(v4.status, 'today');
  assert.equal(stateOf(client({ protocol_version: 4 }), checks, IL(2026, 10, 16, 10)).overdue >= 1, true, 'late after its own deadline');
  // The same inside a shoot round (r2-p12, counted from the round's start).
  const round = { n: 2, start_at: IL(2026, 11, 2, 10).toISOString(), shoot_type: 'dms', shoot_at: null };
  const r4 = proc(stateOf(client({ protocol_version: 4, rounds: [round] }), checks, IL(2026, 11, 5, 10)), 'r2-p12');
  const r5 = proc(stateOf(client({ protocol_version: 5, rounds: [round] }), checks, IL(2026, 11, 5, 10)), 'r2-p12');
  // (A round's scripts are late only 7 business days from the round's start, section 162: the goals differ.)
  assert.deepEqual([day(r4.goalAt), day(r5.goalAt)], ['5.11 18:00', '4.11 18:00']);
  assert.deepEqual([r4.status, r5.status], ['open', 'open']);
});

test('v15: the photographer\'s old steps left; his day is two marks, only from ELI_SIMPLE.from on', () => {
  // An old shoot day (before 27.12.2026), never marked: nothing of Eli's is there, nothing is late.
  const old = IL(2026, 10, 20, 10);
  const checks = imported('shoot', IL(2026, 10, 19, 12));
  const sOld = stateOf(client({ protocol_version: 3, shoot_at: old.toISOString() }), checks, IL(2026, 10, 21, 12));
  for (const id of ['p17b', 'p18b', 'p19b']) assert.equal(proc(sOld, id), undefined, `old day: no ${id}`);
  assert.equal(proc(sOld, 'p19'), undefined);
  // A new day: 19ב with "בוצע יום צילום" and "חומרים הועלו לדרייב", never late (no time limit, the owner 27.12), for any version.
  const shoot = IL(2027, 1, 4, 10);
  const c = client({ protocol_version: 3, shoot_at: shoot.toISOString() });
  const s = stateOf(c, {}, IL(2027, 1, 6, 12));
  const p = proc(s, 'p19b');
  assert.deepEqual(p.proc.items.filter((i) => !i.optional).map((i) => i.item?.key || i.key), ['p19b.shot', 'p19b.drive']);
  assert.notEqual(p.status, 'overdue');
  assert.equal(p.dueAt, null);
  assert.equal(proc(stateOf(c, {}, IL(2027, 3, 1, 12)), 'p19b').status === 'overdue', false); // weeks later, still not late
  // "אני לא ביום הצילום הזה": the two are not asked, nothing is late or open.
  const away = stateOf(c, { 'p19b.absent': { state: 'done', at: IL(2027, 1, 3, 9).toISOString() } }, IL(2027, 1, 6, 12));
  assert.equal(proc(away, 'p19b').complete, true);
  assert.equal(openItemsFor('eli', c, { 'p19b.absent': { state: 'done', at: IL(2027, 1, 3, 9).toISOString() } }, away, IL(2027, 1, 6, 12)).length, 0);
});

test('a process late on items the client started with stays late, whatever was added later', { skip: LATE_SKIP }, () => {
  // Process 5 (the accesses): p05.access and the brand files are from version 1, p05.vault from
  // version 2 and p05.allnets from version 8 (fresh for a v1 client). (It was 19 until v12.)
  const checks = imported('join', IL(2026, 10, 11, 12));
  const c1 = client({ protocol_version: 1, deal_at: IL(2026, 9, 1, 9).toISOString() }); // (the characterization's 3 business days passed)
  const now = IL(2026, 10, 14, 12); // the day after its deadline (section 162)
  const s = stateOf(c1, checks, now);
  assert.equal(proc(s, 'p05').status, 'overdue');
  const done = { ...checks, ...Object.fromEntries(['p05.access', 'p05.logo', 'p05.colors', 'p05.photos', 'p05.videos'].map((k) => [k, { state: 'done', at: now.toISOString() }])) };
  const s2 = stateOf(c1, done, now);
  assert.equal(proc(s2, 'p05').status === 'overdue', false, 'only p05.vault (version 2) and p05.allnets (version 8) are open');
  // v14: 5 is one mark (p05.got), passed by the old items the client started with (p05.vault left in
  // v13; p05.allnets came in version 8, after this client's): the process is complete.
  assert.equal(proc(s2, 'p05').complete, true);
});

test('v12 (Lior\'s four things): what left applies to no client of any version; the new items are every client\'s, not "new in the protocol"', () => {
  const v12 = PROTOCOL_HISTORY.find((v) => v.version === 12);
  assert.deepEqual(v12.always, ['p36.form', 'p12.link']);
  assert.equal(v12.items, undefined);
  assert.equal(v12.due, undefined);
  const byId = new Map(PROCESSES.map((p) => [p.id, p]));
  const byKey = new Map(PROCESSES.flatMap((p) => p.items.map((i) => [i.key, i])));
  for (const k of v12.retired) assert.equal((byId.get(k) || byKey.get(k))?.retired, 12, k);
  const shoot = IL(2026, 10, 20, 10);
  for (const v of [1, 3, 4, 8, 11, 12]) {
    const c = client({ protocol_version: v, shoot_at: shoot.toISOString(), shoot_type: 'natali' });
    const procs = applicableProcesses(c);
    const ids = new Set(procs.map((p) => p.id));
    const keys = new Set(procs.flatMap((p) => p.items.map((i) => i.key)));
    for (const k of v12.retired) assert.ok(!ids.has(k) && !keys.has(k), `v${v} ${k}`);
    for (const k of v12.always) {
      const item = procs.flatMap((p) => p.items).find((i) => i.key === k);
      assert.ok(item, `v${v} ${k}`);
      assert.equal(item.fresh, undefined, `v${v} ${k} is not "new in the protocol"`);
    }
    // Lior's open work on a client of any version: only the four things (and 34/35 when they come).
    const s = stateOf(c, {}, IL(2026, 10, 22, 10));
    const procsOfLior = new Set(openItemsFor('lior', c, {}, s, IL(2026, 10, 22, 10)).map((e) => e.proc.id));
    for (const id of procsOfLior) assert.ok(['p12', 'p13', 'p36', 'p30', 'p34', 'p35'].includes(id), `v${v} ${id}`);
  }
});

test('v1 client: editing is due 5 business days from the shoot as it started, even before an editor is assigned (22א came in v2)', () => {
  const shoot = IL(2026, 10, 20, 10);
  const checks = imported('post', IL(2026, 10, 20, 20));
  for (const k of Object.keys(checks)) if (/^p22a\./.test(k)) delete checks[k];
  const c1 = client({ protocol_version: 1, shoot_at: shoot.toISOString() });
  const s = stateOf(c1, checks, IL(2026, 10, 22, 10));
  const p22 = proc(s, 'p22');
  // Shoot Tuesday 20.10: 5 business days end Tuesday 27.10 (its goal; late only after editing's 14, section 162).
  assert.equal(day(p22.goalAt), '27.10 18:00');
  assert.equal(day(p22.dueAt), '9.11 18:00');
  // 22א itself (all of it from version 2) is open work, never late.
  const p22a = proc(stateOf(c1, checks, IL(2026, 11, 20, 10)), 'p22a');
  assert.equal(p22a.status === 'overdue', false);
  // No client's 22א is late since 30.10.2026 (the owner: no clock on the assignment).
  assert.notEqual(proc(stateOf(client({ protocol_version: 2, shoot_at: shoot.toISOString() }), checks, IL(2026, 11, 20, 10)), 'p22a').status, 'overdue');
});
