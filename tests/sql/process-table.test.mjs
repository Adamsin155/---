// supabase/migrations/20270103100000_process_table.sql in a real Postgres (tests/sql/pg.mjs; docs/ops.md,
// section 164): the management table's marks, evidence, proposals and complaints. Append-only (no delete),
// who wrote it is the database's (by_email, and 'claude' for a connected app), update_id makes a repeat do
// nothing, a proposal is decided only in the app, every complaint change is logged, and the gate opens the
// tables to the owners and the managers only. Invented clients only.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, migrationSql } from './pg.mjs';
import { GATE_HEADER } from '../../supabase/functions/mcp/handler.js';
import { STEP_IDS } from '../../app/process-rules.js';
import { PROCESS_GATE } from '../../supabase/functions/mcp/process-tools.js';

const FILE = '20270103100000_process_table.sql';
let db;
let KEY;
let CID;
let OTHER;
const users = {};

before(async () => {
  db = await freshDatabase();
  await db.exec(migrationSql(FILE)); // runs again safely
  KEY = (await db.query('select public.mcp_gate_key() as k')).rows[0].k;
  for (const [key, person] of Object.entries({ owner: null, ofir: 'ofir', irit: 'irit', ilai: 'ilai', nadia: 'nadia', yariv: 'yariv' })) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, false) on conflict (email) do update set person = excluded.person', [email, person]);
  }
  CID = (await db.query("insert into public.clients (name) values ('לקוח בדיקה') returning id")).rows[0].id;
  OTHER = (await db.query("insert into public.clients (name) values ('לקוח אחר') returning id")).rows[0].id;
});

// As a person (in the app), or as their connected app (client_id in the token). { rows } or { code }.
async function as(who, sql, params = [], { app = false } = {}) {
  const u = users[who];
  let out;
  await db.transaction(async (tx) => {
    await tx.query('set local role authenticated');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', ...(app ? { client_id: 'claude-client' } : {}) })]);
    try { out = { rows: (await tx.query(sql, params)).rows }; } catch (err) { out = { code: err.code, error: err.message }; }
    await tx.rollback();
  });
  return out;
}
// The same, kept (committed), for the steps that build on each other.
async function keep(who, sql, params = [], { app = false } = {}) {
  const u = users[who];
  try {
    return await db.transaction(async (tx) => {
      await tx.query('set local role authenticated');
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', ...(app ? { client_id: 'claude-client' } : {}) })]);
      return { rows: (await tx.query(sql, params)).rows };
    });
  } catch (err) { return { code: err.code, error: err.message }; }
}
async function gate(who, method, path) {
  const u = users[who];
  try {
    await db.transaction(async (tx) => {
      await tx.query('set local role authenticated');
      const set = (k, v) => tx.query('select set_config($1, $2, true)', [k, v]);
      await set('request.jwt.claims', JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', client_id: 'claude-client' }));
      await set('request.method', method);
      await set('request.path', path);
      await set('request.headers', JSON.stringify({ [GATE_HEADER]: KEY }));
      await tx.query('select public.mcp_request_gate()');
    });
    return 'ok';
  } catch (err) { return err.code; }
}

test('the step ids in the table check are the shared ones', async () => {
  const { rows } = await db.query("select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'public.process_marks'::regclass and conname = 'process_marks_step_check'");
  const ids = [...rows[0].d.matchAll(/'([a-z.]+)'/g)].map((m) => m[1]);
  assert.deepEqual(ids.sort(), [...STEP_IDS].sort());
});

test('a mark: the office writes it, the database stamps who and the source; an editor cannot', async () => {
  const ins = "insert into public.process_marks (client_id, step, state, by_email, source) values ($1, 'sched.cmd', 'done', 'someone@else.test', 'auto') returning by_email, source";
  const mine = await as('irit', ins, [CID]);
  assert.deepEqual(mine.rows, [{ by_email: 'irit@astrateg.test', source: 'manual' }]);
  const app = await as('ofir', ins, [CID], { app: true });
  assert.deepEqual(app.rows, [{ by_email: 'ofir@astrateg.test', source: 'claude' }], 'shown as "קלוד, בשם אופיר"');
  assert.equal((await as('yariv', ins, [CID])).code, '42501');
  assert.equal((await as('irit', "insert into public.process_marks (client_id, step, state) values ($1, 'shoot.confirm', 'stuck')", [CID])).code, '23514', 'stuck needs a note');
  assert.equal((await as('irit', "insert into public.process_marks (client_id, step, state) values ($1, 'no.such', 'done')", [CID])).code, '23514');
});

test('append-only: no update and no delete of marks or evidence, by anyone in the app', async () => {
  await keep('irit', "insert into public.process_marks (client_id, step, state, update_id) values ($1, 'ops.talk', 'done', 'u-keep-1')", [CID]);
  for (const who of ['owner', 'irit']) {
    assert.equal((await as(who, 'update public.process_marks set state = $1', ['na'])).code, '42501', who);
    assert.equal((await as(who, 'delete from public.process_marks')).code, '42501', who);
    assert.equal((await as(who, 'delete from public.process_evidence')).code, '42501', who);
    assert.equal((await as(who, 'delete from public.client_complaints')).code, '42501', who);
    assert.equal((await as(who, 'delete from public.process_proposals')).code, '42501', who);
  }
});

test('update_id: the same update twice is kept once', async () => {
  const ins = "insert into public.process_marks (client_id, step, state, update_id) values ($1, 'pkg.videos', 'done', 'u-twice')";
  assert.ok((await keep('ofir', ins, [CID], { app: true })).rows);
  assert.equal((await keep('ofir', ins, [CID], { app: true })).code, '23505');
  const n = (await db.query("select count(*)::int as n from public.process_marks where update_id = 'u-twice'")).rows[0].n;
  assert.equal(n, 1);
});

test('evidence: the managers add it (Claude too), the office staff and editors do not; read by whoever sees the client', async () => {
  const ins = "insert into public.process_evidence (client_id, kind, value, checked_at) values ($1, 'campaign', '{\"state\":\"on\"}', '2026-12-29') returning source";
  assert.deepEqual((await as('ofir', ins, [CID], { app: true })).rows, [{ source: 'claude' }]);
  assert.ok((await as('owner', ins, [CID])).rows);
  assert.equal((await as('ilai', ins, [CID])).code, '42501', 'office, not a manager');
  assert.equal((await as('yariv', ins, [CID])).code, '42501');
  assert.equal((await as('ofir', "insert into public.process_evidence (client_id, kind, value) values ($1, 'money', '{}')", [CID])).code, '23514');
  const seen = await as('yariv', 'select count(*)::int as n from public.process_evidence e where e.client_id not in (select id from public.clients)');
  assert.deepEqual(seen.rows, [{ n: 0 }], 'an editor sees only the clients they see');
});

test('proposals: added waiting (whatever was sent), decided once in the app, never by a connected app', async () => {
  const add = (id, extra = '') => `insert into public.process_proposals (id, client_id, kind, text, on_date, status, decided_by${extra}) values ('${id}', $1, 'בקשה', 'הלקוח ביקש להחליף מוזיקה בסרטון 4', '2026-12-28', 'approved', 'x@y.test') returning status, decided_by, source, created_by`;
  const got = await keep('ofir', add('demo-p1'), [CID], { app: true });
  assert.deepEqual(got.rows, [{ status: 'waiting', decided_by: null, source: 'claude', created_by: 'ofir@astrateg.test' }]);
  assert.equal((await keep('ofir', add('demo-p1'), [CID], { app: true })).code, '23505', 'the same id twice: once');
  assert.equal((await as('ofir', "update public.process_proposals set status = 'approved' where id = 'demo-p1' returning status", [], { app: true })).code, '42501');
  assert.equal((await as('ilai', "update public.process_proposals set status = 'approved' where id = 'demo-p1' returning status")).rows?.length ?? 0, 0, 'not a manager: nothing');
  assert.equal((await as('irit', "update public.process_proposals set text = 'אחר' where id = 'demo-p1'")).code, '42501', 'only the status column');
  const ok = await keep('irit', "update public.process_proposals set status = 'approved' where id = 'demo-p1' returning status, decided_by, decided_at is not null as at");
  assert.deepEqual(ok.rows, [{ status: 'approved', decided_by: 'irit@astrateg.test', at: true }]);
  assert.equal((await as('irit', "update public.process_proposals set status = 'rejected' where id = 'demo-p1' returning id")).rows.length, 0, 'decided once');
  assert.equal((await as('ofir', "insert into public.process_proposals (id, client_id, kind, text) values ('demo-p2', $1, 'סכום', 'x')", [CID])).code, '23514');
  assert.equal((await as('ofir', "insert into public.process_proposals (id, client_id, kind, text) values ('demo-p3', $1, 'דגש', $2)", [CID, 'א'.repeat(161)])).code, '22001');
});

test('complaints: the office adds and changes them, Claude too; never deleted; every change in the log', async () => {
  const add = "insert into public.client_complaints (id, client_id, on_date, about, said, status) values ('cr-1229-1', $1, '2026-12-29', 'תוכן', 'לא עולה תוכן', 'open') returning source, created_by";
  const first = await keep('ofir', add, [CID], { app: true });
  assert.deepEqual(first.rows, [{ source: 'claude', created_by: 'ofir@astrateg.test' }], first.error);
  assert.equal((await keep('ofir', add, [CID], { app: true })).code, '23505');
  const upd = (u) => keep('ofir', `update public.client_complaints set status = 'check', what = 'נדיה בודקת', update_id = '${u}' where id = 'cr-1229-1' returning status, updated_by`, [], { app: true });
  assert.deepEqual((await upd('cr-1229-1-u1')).rows, [{ status: 'check', updated_by: 'ofir@astrateg.test' }]);
  assert.equal((await upd('cr-1229-1-u1')).code, '23505', 'the same change twice: refused whole');
  assert.ok((await keep('irit', "update public.client_complaints set status = 'handled' where id = 'cr-1229-1' returning id")).rows.length);
  const log = (await db.query("select action, source, by_email, row ->> 'status' as status from public.client_complaints_log where complaint_id = 'cr-1229-1' order by id")).rows;
  assert.deepEqual(log, [
    { action: 'create', source: 'claude', by_email: 'ofir@astrateg.test', status: 'open' },
    { action: 'update', source: 'claude', by_email: 'ofir@astrateg.test', status: 'check' },
    { action: 'update', source: 'manual', by_email: 'irit@astrateg.test', status: 'handled' },
  ]);
  assert.equal((await as('irit', "update public.client_complaints set client_id = $1 where id = 'cr-1229-1'", [OTHER])).code, '42501', 'the client is not a column one changes');
  assert.equal((await as('yariv', add.replace('cr-1229-1', 'cr-x'), [CID])).code, '42501');
  assert.equal((await as('owner', 'insert into public.client_complaints_log (complaint_id, client_id, action, row, source, by_email) values ($1, $2, $3, $4, $5, $6)', ['cr-1229-1', CID, 'update', '{}', 'manual', 'x'])).code, '42501', 'the log is the trigger\'s');
});

test('an archived client is hidden from the new tables', async () => {
  const id = (await db.query("insert into public.clients (name) values ('לקוח בארכיון') returning id")).rows[0].id;
  await keep('irit', "insert into public.process_marks (client_id, step, state) values ($1, 'ops.gantt', 'done')", [id]);
  // Archived as archive_client() does it (the guard keeps archived_at otherwise).
  await db.exec(`begin; set local astrateg.archiving = 'on'; update public.clients set archived_at = now() where id = '${id}'; commit;`);
  assert.deepEqual((await as('irit', 'select id from public.process_marks where client_id = $1', [id])).rows, []);
  assert.equal((await as('irit', "insert into public.process_marks (client_id, step, state) values ($1, 'ops.gantt', 'done')", [id])).code, '42501');
});

test('the gate: the owners and the managers reach the tables and the logins\' status; no delete, no decision', async () => {
  // The code's own lists (supabase/functions/mcp/process-tools.js PROCESS_GATE).
  const opens = [...PROCESS_GATE.read.map((t) => ['GET', `/${t}`]), ...PROCESS_GATE.insert.map((t) => ['POST', `/${t}`]),
    ...PROCESS_GATE.update.map((t) => ['PATCH', `/${t}`]), ...PROCESS_GATE.rpcs.map((f) => ['POST', `/rpc/${f}`])];
  assert.equal(opens.length, 11);
  for (const [m, p] of opens) {
    assert.equal(await gate('owner', m, p), 'ok', `owner ${m} ${p}`);
    assert.equal(await gate('ofir', m, p), 'ok', `ofir ${m} ${p}`);
    assert.equal(await gate('ilai', m, p), '42501', `ilai ${m} ${p}`);
    assert.equal(await gate('yariv', m, p), '42501', `yariv ${m} ${p}`);
  }
  for (const [m, p] of [['PATCH', '/process_proposals'], ['PATCH', '/process_marks'], ['DELETE', '/process_marks'], ['DELETE', '/client_complaints'], ['DELETE', '/process_proposals'], ['POST', '/client_complaints_log'], ['GET', '/client_access']]) {
    assert.equal(await gate('owner', m, p), '42501', `owner ${m} ${p}`);
    assert.equal(await gate('ofir', m, p), '42501', `ofir ${m} ${p}`);
  }
  // What was open before stays open.
  assert.equal(await gate('ofir', 'GET', '/clients'), 'ok');
  assert.equal(await gate('ilai', 'POST', '/client_gantt'), 'ok');
});
