// "v17 per Ofir" (the owner, 30.12.2026; docs/ops.md, section 170; app/owners-v17.js): in the new system each
// protocol process belongs to the people of Ofir's domain for it, so "המשימות שלי" agrees with "הטבלה שלי".
//   - the per-person table (the domains), the live owners untouched while it is off;
//   - every v17 owner owns that domain in Ofir's table (app/process-mine.js domainsOf), with the listed exceptions;
//   - "המשימות שלי" (openItemsFor) gives each person only their own items;
//   - the hand-offs and the cards' "העברות" follow; Omer is no longer silent; the accesses' trio;
//   - the menu: "המשימות שלי" for Omer and Stav; the live tree is not touched.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { forceOwnersV17 } from '../app/new-system.js';
import { answersFor, isSilent, PROCESSES } from '../app/protocol.js';
import { applicableProcesses, clientState, openItemsFor } from '../app/protocol-logic.js';
import { OWNERS_V17, doerOf, doesWork } from '../app/owners-v17.js';
import { domainsOf } from '../app/process-mine.js';
import { RULES } from '../app/reminder-rules.js';
import { HANDOFFS } from '../app/handoffs.js';
import { menuOf, homeHref } from '../app/shell-rules.js';
import { dateIL } from '../app/tz.js';

afterEach(() => forceOwnersV17(null));
const ROOT = new URL('../', import.meta.url);
const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);
const client = (extra = {}) => ({
  id: 'c1', name: 'מאפיית הגבעה', status: 'ending', shoot_type: 'dms', has_logo: false, characterizer: 'ofir', rounds: [],
  deal_at: IL(2026, 12, 1, 10).toISOString(), contract_start: '2026-12-01', contract_end: '2027-12-01', deliverables: { videos: 20, graphics: 30 }, ...extra,
});
// person -> the processes they own at least one item of, over clients edited by Nadia, Anna and Yariv.
function table(on) {
  forceOwnersV17(on);
  const by = {};
  for (const editor of ['nadia', 'anna', 'yariv']) {
    for (const p of applicableProcesses(client({ editor }))) for (const i of p.items) for (const o of i.owners) (by[o] ||= new Set()).add(p.id);
  }
  return Object.fromEntries(Object.entries(by).map(([k, s]) => [k, [...s].sort()]));
}
const sorted = (l) => [...l].sort();

test('v17: each person\'s processes, exactly Ofir\'s domains', () => {
  const t = table(true);
  const office = ['p05', 'p05b', 'p06', 'p07', 'p22a', 'p23', 'p25', 'p26', 'p27', 'p30'];
  assert.deepEqual(t.stav, sorted(['p01', 'p03', 'p34', 'p35'])); // מכירות, שימור
  assert.deepEqual(t.omer, sorted(['p12', 'p13'])); // תסריטים
  assert.deepEqual(t.ofir, sorted(['p04', 'p05', 'p05b', 'p06'])); // אפיון, with the accesses
  assert.deepEqual(t.irit, sorted(['p11', 'p23', 'p29'])); // קביעת יום צילום; ניהול שוטף (sending the rest of the graphics, the Gantt)
  assert.deepEqual(t.amit, ['p08']); // הקמה
  assert.deepEqual(t.ilai, sorted(['p05', 'p07', 'p07b', 'p09', 'p23', 'p23b', 'p27', 'p28', 'p29b'])); // הקמה, ניהול שוטף (+ the logo in 5, "קיבלתי" in 27)
  assert.deepEqual(t.anna, sorted([...office, 'p22', 'p24'])); // אפיון (גישות), הקמה, עריכה, ניהול שוטף; her own editing
  assert.deepEqual(t.nadia, sorted([...office, 'p22', 'p24']));
  assert.deepEqual(t.lior, sorted(['p14', 'p36'])); // יום צילום
  assert.deepEqual(t.yariv, sorted(['p22', 'p24', 'p27'])); // עריכה: his own editing (and the timing, in his morning message)
  assert.deepEqual(t.eli, ['p19b']); // his own marks of the day, as before
});

test('off (the live system, the server until NEW_FOR_ALL): the v16 owners, unchanged', () => {
  const t = table(false);
  assert.deepEqual(t.irit, sorted(['p01', 'p03', 'p05b', 'p07', 'p11', 'p14', 'p22a', 'p23', 'p26', 'p27', 'p29']));
  assert.deepEqual(t.lior, sorted(['p12', 'p13', 'p34', 'p35', 'p36']));
  assert.deepEqual(t.ofir, sorted(['p04', 'p07', 'p22a', 'p23', 'p25']));
  assert.equal(t.stav, undefined);
  assert.equal(t.omer, undefined);
  // The words that name the old owner stay too.
  const p07 = applicableProcesses(client()).find((p) => p.id === 'p07');
  assert.equal(p07.items.find((i) => i.key === 'p07.r.logo').label, 'אופיר בדק: לוגו');
});

const DOMAIN = {
  p01: 'sales', p03: 'sales', p04: 'char', p05: 'char', p05b: 'char', p06: 'char', p11: 'sched', p07: 'setup', p07b: 'setup', p08: 'setup',
  p12: 'scripts', p13: 'scripts', p36: 'shoot', p14: 'shoot', p19b: 'shoot', p22: 'edit', p22a: 'edit', p24: 'edit', p25: 'edit', p26: 'edit', p27: 'edit',
  p09: 'ops', p23: 'ops', p23b: 'ops', p28: 'ops', p29: 'ops', p29b: 'ops', p30: 'ops', p34: 'keep', p35: 'keep',
};
// Not in the owner's domains, on purpose (docs/ops.md, section 170, "לאישור"): Ilai's new logo (5) and his "קיבלתי"
// of the final versions (27); Eli (not on Ofir's table) keeps his day.
const EXCEPT = new Set(['ilai:p05', 'ilai:p27', 'eli:p19b']);
test('every v17 owner owns that domain in "הטבלה שלי" (Ofir\'s table)', () => {
  for (const [person, procs] of Object.entries(table(true))) {
    for (const id of procs) {
      if (EXCEPT.has(`${person}:${id}`)) continue;
      assert.ok(DOMAIN[id], `${id} has a domain`);
      assert.ok(domainsOf(person).includes(DOMAIN[id]), `${person} owns ${id} (${DOMAIN[id]}) but the table gives ${domainsOf(person).join(',')}`);
    }
  }
  // Every process of the mapping is somebody's.
  const all = new Set(Object.values(table(true)).flat());
  for (const id of Object.keys(DOMAIN)) assert.ok(all.has(id), id);
});

test('"המשימות שלי": each person gets only their own items (a client just signed, characterized, a shoot day set)', () => {
  forceOwnersV17(true);
  const now = IL(2026, 12, 30, 11);
  const c = client({ editor: 'nadia', char_at: IL(2026, 12, 3, 10).toISOString(), shoot_at: IL(2027, 1, 12, 10).toISOString(), contract_end: '2027-02-01' });
  const st = clientState(c, {}, now);
  const procsOf = (p) => new Set(table(true)[p] || []);
  forceOwnersV17(true);
  const seen = {};
  for (const p of ['stav', 'omer', 'ofir', 'irit', 'amit', 'ilai', 'anna', 'nadia', 'lior', 'yariv', 'eli']) {
    const items = openItemsFor(p, c, {}, st, now);
    seen[p] = [...new Set(items.map((x) => x.proc.id))];
    for (const x of items) {
      assert.ok(x.item.owners.includes(p), `${p}: ${x.item.key}`);
      assert.ok(procsOf(p).has(x.proc.id), `${p}: ${x.proc.id} is not theirs in v17`);
    }
  }
  assert.ok(seen.stav.includes('p01'), 'Stav: the signature');
  assert.ok(seen.omer.includes('p12'), 'Omer: the scripts');
  assert.ok(!seen.irit.includes('p01') && !seen.irit.includes('p14'), 'Irit: not the contract, not the follow-up');
  assert.ok(!seen.lior.includes('p12'), 'Lior: not the scripts');
});

test('the accesses: Anna or Nadia (the client\'s editor first) answers, Ofir shares; Omer hears of his scripts', () => {
  forceOwnersV17(true);
  const p05 = (c) => applicableProcesses(c).find((p) => p.id === 'p05').owners;
  assert.deepEqual(p05(client()), ['anna', 'nadia', 'ofir']);
  assert.deepEqual(p05(client({ editor: 'nadia' })), ['nadia', 'anna', 'ofir']);
  assert.deepEqual(answersFor(p05(client({ editor: 'nadia' }))), ['nadia']);
  // The quality control: the one who did not edit it first.
  assert.deepEqual(applicableProcesses(client({ editor: 'nadia' })).find((p) => p.id === 'p25').owners, ['anna', 'nadia']);
  assert.deepEqual(applicableProcesses(client({ editor: 'anna' })).find((p) => p.id === 'p25').owners, ['nadia', 'anna']);
  assert.equal(isSilent('omer'), false);
  assert.equal(isSilent('shiel'), true);
  forceOwnersV17(false);
  assert.equal(isSilent('omer'), true);
  assert.deepEqual(answersFor(['nadia', 'anna', 'ofir']), ['nadia', 'ofir']);
});

test('the hand-offs follow: the new deal to Stav, the graphics and the videos to Anna or Nadia', () => {
  const to = (rule, step, i) => { const r = RULES.find((x) => x.id === rule); const s = r.steps.find((x) => x.id === step); return typeof s.to === 'function' ? s.to(i) : s.to; };
  const c = client({ editor: 'nadia' });
  const i = { client: c, ctx: c };
  forceOwnersV17(true);
  assert.equal(to('deal', 'now', i), 'stav');
  assert.equal(to('graphics9', 'irit', i), 'nadia');
  assert.deepEqual(to('qa', 'now', i), ['anna']);
  assert.equal(to('approved', 'irit', i), 'nadia');
  const person = (id, tid) => HANDOFFS.find((h) => h.id === id).to.find((t) => t.id === tid).person(c, {}, '');
  assert.equal(person('graphics9', 'ofir'), 'nadia');
  assert.equal(person('qa', 'ofir'), 'anna');
  assert.equal(person('approved', 'irit'), 'nadia');
  assert.equal(doerOf('p14', 'irit', c), 'lior');
  assert.ok(doesWork('anna', 'p22a', 'ofir') && !doesWork('ofir', 'p22a', 'ofir'));
  forceOwnersV17(false);
  assert.equal(to('deal', 'now', i), 'irit');
  assert.deepEqual(to('qa', 'now', i), ['ofir', 'irit']);
  assert.equal(person('qa', 'ofir'), 'ofir');
  assert.ok(doesWork('ofir', 'p22a', 'ofir'));
});

test('the menu: "המשימות שלי" for Omer (his first screen) and Stav (she still starts on her deals)', () => {
  const v = (me, scope) => ({ me, scope, error: null, email: `${me}@x` });
  forceOwnersV17(true);
  assert.ok(menuOf(v('omer', 'office')).some((x) => x.id === 'mine'));
  assert.ok(menuOf(v('stav', 'sales')).some((x) => x.id === 'mine'));
  assert.match(homeHref(v('omer', 'office')), /clients\.html(#mine)?$/);
  assert.equal(homeHref(v('stav', 'sales')), 'deal.html');
  forceOwnersV17(false);
  assert.ok(!menuOf(v('omer', 'office')).some((x) => x.id === 'mine'));
  assert.ok(!menuOf(v('stav', 'sales')).some((x) => x.id === 'mine'));
});

test('the live tree does not change, and has no v17', () => {
  const out = execFileSync('node', ['scripts/live-snapshot.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /up to date/);
  for (const f of ['protocol.js', 'protocol-logic.js', 'reminder-rules.js', 'mine-flow.js', 'handoffs.js', 'clients.js', 'shell-rules.js']) {
    assert.doesNotMatch(readFileSync(new URL(`app/live/${f}`, ROOT), 'utf8'), /owners-v17|ownersV17/, f);
  }
  // Every key named in the map is a process or an item of the protocol.
  const keys = new Set(PROCESSES.flatMap((p) => [p.id, ...p.items.map((i) => i.key)]));
  for (const k of Object.keys(OWNERS_V17)) assert.ok(keys.has(k), k);
});
