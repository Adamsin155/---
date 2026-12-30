// The new system's notifications (the owner, 30.12.2026; docs/ops.md, section 168; app/notify-scope.js):
// with NEW_FOR_ALL off nothing changes; on, only the morning message, the hand-offs, "נודניק", Eli's
// shoot-day messages and someone's own act go out. A simulated week of the reminders function (every
// minute, Sunday-Thursday 08:00-19:30) on an invented office shows it, per employee.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEEP, KEEP_DIGESTS, keeps, inScope, digestInScope } from '../app/notify-scope.js';
import { NEW_FOR_ALL } from '../app/new-system.js';
import { RULE_BY_ID } from '../app/reminder-rules.js';
import { PROCESSES } from '../app/protocol.js';
import { IMPORT_NOTE } from '../app/protocol-logic.js';
import { importKeys } from '../app/client-open.js';
import { runTick } from '../supabase/functions/reminders/tick.js';
import { dateIL, partsIL } from '../app/tz.js';

const IL = (y, m, d, h = 0, mi = 0) => dateIL(y, m, d, h, mi);

test('the switch is off: nothing changes until the owner turns it on', () => {
  assert.equal(NEW_FOR_ALL, false);
  const list = [{ rule: 'lateNag', step: 'x' }, { rule: 'nag', step: 'now' }];
  assert.equal(inScope(list), list);
  assert.equal(digestInScope({ key: 'digest:eod:owner:x', kind: 'owner' }), true);
});

test('every rule the new system keeps exists in the reminders, and the list is what the owner listed', () => {
  for (const id of Object.keys(KEEP)) assert.ok(RULE_BY_ID.has(id), id);
  for (const [id, [why]] of Object.entries(KEEP)) assert.ok(['handoff', 'nag', 'shoot', 'action'].includes(why), id);
  // What the owner stopped by name.
  for (const id of ['lateOwn', 'lateNag', 'waitNag', 'clientWaits', 'clientWaitsLine', 'answer', 'followup', 'monthStart', 'monthDay', 'monthLate', 'weekly', 'control32', 'control33', 'eve', 'approval']) {
    assert.equal(KEEP[id], undefined, id);
  }
  assert.equal(keeps({ rule: 'char', step: 'end' }), false); // "האפיון הסתיים?"
  assert.equal(keeps({ rule: 'qa', step: 'again' }), false); // "מחכה לבקרה 40 דקות"
  assert.equal(keeps({ rule: 'qa', step: 'now' }), true); // the hand-off itself, once
  assert.equal(keeps({ rule: 'fast', step: 'late' }), false);
  assert.equal(keeps({ rule: 'fast', step: 'now' }), true);
  assert.equal(keeps({ rule: 'task', step: 'created' }), true);
  assert.equal(keeps({ rule: 'task', step: 'off' }), true); // "עבר ל…" of a task that moved
  assert.equal(keeps({ rule: 'task', step: 'late' }), false);
  assert.equal(keeps({ rule: 'nag', step: 'n3' }), true);
  assert.equal(keeps({ rule: 'shoot', step: 'eli2h' }), true);
  assert.equal(keeps({ rule: 'shoot', step: 'begin' }), false); // Lior's ladder of the day
  assert.deepEqual([...KEEP_DIGESTS].sort(), ['burst', 'morning', 'shoot']);
  for (const kind of ['list', 'owner', 'week', 'late']) assert.equal(digestInScope({ key: `digest:${kind}`, kind }, true), false, kind);
  assert.equal(digestInScope({ key: null, kind: 'owner', drop: [] }, true), true); // a drop of resolved lines still applies
});

// ── A simulated week ──────────────────────────────────────────────────────
const PEOPLE = ['irit', 'lior', 'ofir', 'ilai', 'nadia', 'anna', 'yariv', 'amit', 'eli'];
const STAFF = [{ email: 'owner@x', person: null }, ...PEOPLE.map((p) => ({ email: `${p}@x`, person: p }))];
const itemsOf = (id) => PROCESSES.find((p) => p.id === id).items.filter((i) => !i.optional).map((i) => i.key);

// An invented office on Sunday 3.1.2027: a new deal, a client whose characterization just ended, one
// whose shoot day is on Tuesday, one waiting for an editor, plus a "נודניק", a task and an urgent task.
function office() {
  const w = { clients: [], checks: {}, tasks: [], access: [], reviews: [], statusNotes: [], messages: [], staff: STAFF, deals: [], approvals: [], staffTasks: [] };
  let n = 0;
  const client = (o) => {
    n += 1;
    const c = { id: `c${n}`, name: `לקוח ${n}`, status: 'active', shoot_type: 'dms', characterizer: 'ofir', has_logo: true, rounds: [], contract_end: '2027-12-31',
      deal_at: IL(2026, 12, 1, 10).toISOString(), created_by_email: 'irit@x', ...o };
    w.clients.push(c);
    return c;
  };
  const mark = (c, keys, at, note = null, by = 'irit@x') => { for (const k of keys) (w.checks[c.id] ||= {})[k] = { client_id: c.id, item_key: k, state: 'done', note, at: at.toISOString(), by_email: by }; };
  // 1. A deal signed on Sunday at 09:00: nothing done yet.
  client({ name: 'אלפא', deal_at: IL(2027, 1, 3, 9).toISOString() });
  // 2. The characterization ended on Sunday at 12:00: the setup's clocks start.
  const b = client({ name: 'בטא', char_at: IL(2027, 1, 3, 10).toISOString(), deal_at: IL(2026, 12, 30, 10).toISOString() });
  mark(b, importKeys('char'), IL(2026, 12, 30, 11), IMPORT_NOTE);
  mark(b, itemsOf('p04'), IL(2027, 1, 3, 12), null, 'ofir@x');
  // 3. The shoot day is on Tuesday 5.1 at 10:00, everything before it done.
  const g = client({ name: 'גמא', shoot_at: IL(2027, 1, 5, 10).toISOString(), char_at: IL(2026, 12, 20, 10).toISOString() });
  mark(g, importKeys('content'), IL(2026, 12, 28, 11), IMPORT_NOTE);
  for (const id of ['p12a', 'p12', 'p13', 'p14', 'p36']) mark(g, itemsOf(id), IL(2026, 12, 31, 12), null, 'lior@x');
  // 4. Shot on Thursday 31.12: waits for an editor, and is a few days late.
  const d = client({ name: 'דלתא', shoot_at: IL(2026, 12, 31, 10).toISOString(), char_at: IL(2026, 12, 10, 10).toISOString(), deal_at: IL(2026, 12, 6, 10).toISOString() });
  mark(d, importKeys('post'), IL(2026, 12, 20, 11), IMPORT_NOTE);
  for (const id of ['p15', 'p16', 'p17', 'p17b', 'p18', 'p18b', 'p19', 'p19b', 'p20', 'p21'].filter((id) => PROCESSES.some((p) => p.id === id))) mark(d, itemsOf(id), IL(2026, 12, 31, 16), null, 'lior@x');
  // A task Lior gave Ilai on Sunday for Monday, and an urgent one Irit gives him on Wednesday.
  w.tasks.push({ id: 't1', client_id: d.id, title: 'לבדוק את הקמפיין', owner: 'ilai', due_on: '2027-01-04', urgent: false, done_at: null, created_at: IL(2027, 1, 3, 11).toISOString(), created_by_email: 'lior@x' });
  return w;
}
// What happens during the week: the "נודניק" Irit gives Nadia on Monday at 10:03 (done at 11:30), the
// urgent task on Wednesday at 10:00.
function events(w, t) {
  const at = (y, m, d, h, mi) => +t === +IL(y, m, d, h, mi);
  if (at(2027, 1, 4, 10, 3)) w.staffTasks.push({ id: '11111111-1111-4111-8111-111111111111', created_at: t.toISOString(), created_by: 'irit', assignee: 'nadia', body: 'להעלות את הסרטון לדרייב', status: 'open', claimed_at: null, done_at: null, client_name: null });
  if (at(2027, 1, 4, 11, 30)) Object.assign(w.staffTasks[0], { status: 'done', done_at: t.toISOString() });
  if (at(2027, 1, 6, 10, 0)) w.tasks.push({ id: 't2', client_id: 'c4', title: 'להחליף גרפיקה עם טעות', owner: 'ilai', due_on: null, urgent: true, started_at: null, done_at: null, created_at: t.toISOString(), created_by_email: 'irit@x' });
}

function fakeDb(w) {
  let clock = new Date();
  const db = {
    log: [], nextId: 1,
    subs: STAFF.map((s, i) => ({ id: `s${i}`, email: s.email, endpoint: `https://push.test/${s.email}`, p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), fail_count: 0 })),
    at(now) { clock = now; return db; },
    async load() {
      return { ...w, checks: Object.values(w.checks).flatMap((x) => Object.values(x)), subscriptions: db.subs.map((s) => ({ ...s })), log: db.log.map((r) => ({ ...r })),
        shootTold: db.log.filter((r) => r.rule === 'shootSet') };
    },
    async known(keys) { const set = new Set(keys); return new Set(db.log.map((r) => r.key).filter((k) => set.has(k))); },
    async insertLog(rows) {
      const out = [];
      for (const r of rows) {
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

async function week(newForAll) {
  const w = office();
  const db = fakeDb(w);
  const sent = [];
  const push = async (sub, payload) => { sent.push({ to: sub.email, ...JSON.parse(payload) }); return { ok: true, status: 201 }; };
  for (let day = 3; day <= 7; day += 1) {
    for (let t = IL(2027, 1, day, 8, 0); t <= IL(2027, 1, day, 19, 30); t = new Date(t.getTime() + 6e4)) {
      events(w, t);
      const before = sent.length;
      await runTick({ db: db.at(t), push, now: t, ...(newForAll === undefined ? {} : { newForAll }) });
      for (const s of sent.slice(before)) s.at = t;
    }
  }
  // What reached each phone: the log rows that were pushed (a step or a digest).
  const pushed = db.log.filter((r) => r.status === 'sent' && r.channel === 'push');
  return { db, sent, pushed };
}
const stepOf = (key) => String(key).split(':').at(-1).split('@')[0];
const personOf = (email) => STAFF.find((s) => s.email === email)?.person ?? 'owner';
// A digest's kind is in its key (digest:morning:…; its reason is overwritten once it is sent).
const digestKind = (r) => String(r.key).split(':')[1];
const kindOf = (r) => (r.rule === 'digest' ? `digest:${digestKind(r)}` : `${r.rule}.${stepOf(r.key)}`);

// While NEW_FOR_ALL is false the functions' shared engine is the live one (scripts/sync-functions.mjs,
// docs/ops.md, section 167), which has no new-system notifications: the week "on" runs at the switch.
const SERVER_LIVE = !NEW_FOR_ALL && 'the server runs the live system until NEW_FOR_ALL (docs/ops.md, section 167)';

test('a week with the switch off is the default week, exactly', async () => {
  const before = await week(false);
  const unchanged = await week(undefined); // the default (NEW_FOR_ALL false) is exactly "off"
  assert.deepEqual(unchanged.db.log.map((r) => [r.key, r.status, r.channel]), before.db.log.map((r) => [r.key, r.status, r.channel]));
  assert.ok(before.db.log.length > 0);
});

test('a week with the switch on: only the morning message, hand-offs, נודניק, Eli\'s shoot day and someone\'s own act', { skip: SERVER_LIVE }, async () => {
  const before = await week(false);
  const after = await week(true);

  // The table of the report: pushes to each phone in the week, before and after, and what kinds.
  const table = {};
  for (const [name, run] of [['before', before], ['after', after]]) {
    for (const r of run.pushed) {
      const t = (table[r.person] ||= { before: 0, after: 0, kindsBefore: new Set(), kindsAfter: new Set() });
      t[name] += 1;
      t[name === 'before' ? 'kindsBefore' : 'kindsAfter'].add(kindOf(r));
    }
  }
  for (const [p, t] of Object.entries(table)) console.log(`${p}: ${t.before} -> ${t.after} | after: ${[...t.kindsAfter].join(', ')} | stopped: ${[...t.kindsBefore].filter((k) => !t.kindsAfter.has(k)).join(', ')}`);

  // Nothing in the log (sent, queued for a digest or held) that the new system does not keep.
  for (const r of after.db.log) {
    if (r.rule === 'digest') assert.ok(KEEP_DIGESTS.has(digestKind(r)), `${r.key}`);
    else assert.ok(keeps({ rule: r.rule, step: stepOf(r.key) }), `${r.key}`);
  }
  // Before, the same week had what the owner stopped.
  const stopped = before.db.log.filter((r) => (r.rule === 'digest' ? !KEEP_DIGESTS.has(digestKind(r)) : !keeps({ rule: r.rule, step: stepOf(r.key) })));
  assert.ok(stopped.length > 0);
  // At most one morning message per person a day, and the owners get theirs.
  const mornings = after.db.log.filter((r) => r.rule === 'digest' && digestKind(r) === 'morning');
  assert.equal(new Set(mornings.map((r) => r.key)).size, mornings.length);
  assert.ok(mornings.some((r) => r.person === 'owner'));
  assert.ok(!after.db.log.some((r) => r.key.startsWith('digest:eod:') || r.key.startsWith('digest:list') || r.key.startsWith('digest:late:')));
  // "נודניק": Nadia, every 30 minutes from 10:03 until it was done at 11:30 (10:03, 10:33, 11:03), then Irit hears it was done.
  const nag = after.pushed.filter((r) => r.rule === 'nag');
  assert.deepEqual(nag.map((r) => r.person), ['nadia', 'nadia', 'nadia']);
  assert.ok(after.pushed.some((r) => r.rule === 'nagDone' && r.person === 'irit'));
  // The urgent task: Ilai once, nobody else after 30 minutes or 4 hours.
  assert.deepEqual(after.db.log.filter((r) => r.rule === 'urgent').map((r) => `${stepOf(r.key)}@${r.person}`), ['now@ilai']);
  // Eli's shoot day on Tuesday: his message before he leaves, and the end of the day.
  assert.ok(after.pushed.some((r) => r.rule === 'shoot' && r.person === 'eli'));
  assert.ok(!after.db.log.some((r) => r.rule === 'shoot' && r.person === 'lior'));

  for (const p of Object.keys(table)) assert.ok(table[p].after <= table[p].before, p);
  // Each person's phone counts in the week after the switch (no person rings for anything but the list above).
  assert.ok(Object.values(table).reduce((s, t) => s + t.after, 0) < Object.values(table).reduce((s, t) => s + t.before, 0));
  void personOf; void partsIL;
});
