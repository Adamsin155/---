// supabase/migrations/20261227100000_mcp_ilai_gantt.sql in a real Postgres (tests/sql/pg.mjs; docs/ops.md,
// section 156): a connected app's token (with the mcp function's key) may write the content Gantt when
// its person edits the Gantt in the app (Ilai, Irit, Ofir, Lior, the owners), not an editor; Ilai's own
// writes (protocol items, his tasks) open for him alone; Ilai may be switched on for Claude. Nothing else opens.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDatabase, migrationSql } from './pg.mjs';
import { GATE_HEADER } from '../../supabase/functions/mcp/handler.js';

const FILE = '20261227100000_mcp_ilai_gantt.sql';
let db;
let KEY;
const users = {};

before(async () => {
  db = await freshDatabase();
  await db.exec(migrationSql(FILE)); // runs again safely
  KEY = (await db.query('select public.mcp_gate_key() as k')).rows[0].k;
  for (const [key, person] of Object.entries({ ilai: 'ilai', nadia: 'nadia', irit: 'irit' })) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, false) on conflict (email) do update set person = excluded.person', [email, person]);
  }
});

async function gate(who, method, path, key = true) {
  const u = users[who];
  try {
    await db.transaction(async (tx) => {
      await tx.query('set local role authenticated');
      const set = (k, v) => tx.query('select set_config($1, $2, true)', [k, v]);
      await set('request.jwt.claims', JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', client_id: 'claude-client' }));
      await set('request.method', method);
      await set('request.path', path);
      await set('request.headers', JSON.stringify(key ? { [GATE_HEADER]: KEY } : {}));
      await tx.query('select public.mcp_request_gate()');
    });
    return 'ok';
  } catch (err) { return err.code; }
}

test('the Gantt: its editors write it from Claude, an editor does not; never without the key', async () => {
  for (const m of ['POST', 'PATCH']) {
    assert.equal(await gate('ilai', m, '/client_gantt'), 'ok', `ilai ${m}`);
    assert.equal(await gate('irit', m, '/client_gantt'), 'ok', `irit ${m}`);
    assert.equal(await gate('nadia', m, '/client_gantt'), '42501', `nadia ${m}`);
    assert.equal(await gate('ilai', m, '/client_gantt', false), '42501');
  }
  assert.equal(await gate('ilai', 'DELETE', '/client_gantt'), '42501', 'nothing is deleted from Claude');
});

test('Ilai: his protocol items and his tasks; not for others; nothing else opens', async () => {
  for (const [m, p] of [['POST', '/protocol_checks'], ['DELETE', '/protocol_checks'], ['PATCH', '/client_tasks'], ['POST', '/rpc/staff_task_done'], ['GET', '/client_scripts']]) {
    assert.equal(await gate('ilai', m, p), 'ok', `ilai ${m} ${p}`);
    assert.equal(await gate('nadia', m, p), '42501', `nadia ${m} ${p}`);
  }
  for (const [m, p] of [['PATCH', '/clients'], ['POST', '/staff_notes'], ['POST', '/rpc/staff_task_cancel'], ['POST', '/rpc/clients_private'], ['GET', '/client_access'], ['POST', '/quotes']]) {
    assert.equal(await gate('ilai', m, p), '42501', `ilai ${m} ${p}`);
  }
});

test('Ilai may be switched on for Claude; the file drops and deletes nothing', async () => {
  await db.query("insert into public.mcp_access (email, enabled) values ('ilai@astrateg.test', true), ('nadia@astrateg.test', true) on conflict (email) do update set enabled = true");
  const on = async (who) => db.transaction(async (tx) => {
    await tx.query('set local role authenticated');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users[who].id, email: users[who].email, role: 'authenticated', aud: 'authenticated' })]);
    return (await tx.query('select public.mcp_allowed() as ok')).rows[0].ok;
  });
  assert.equal(await on('ilai'), true);
  assert.equal(await on('nadia'), false);
  const sql = readFileSync(new URL(`../../supabase/migrations/${FILE}`, import.meta.url), 'utf8');
  assert.equal(sql.match(/\bdrop\s|\bdelete\s+from\b|\btruncate\b/gi), null);
});
