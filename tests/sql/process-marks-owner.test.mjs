// supabase/migrations/20270103130000_process_marks_owner.sql in a real Postgres (tests/sql/pg.mjs; docs/ops.md,
// section 169): a step of the management table is marked by its owner (the settings' owner, else the
// default), the owners and the managers mark every step. Invented clients only.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { freshDatabase } from './pg.mjs';
import { DEFAULT_OWNERS } from '../../app/process-settings.js';

let db;
let CID;
const users = {};

before(async () => {
  db = await freshDatabase();
  for (const [key, person] of Object.entries({ owner: null, irit: 'irit', ilai: 'ilai', amit: 'amit', yariv: 'yariv', omer: 'omer', nirel: 'nirel' })) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, false) on conflict (email) do update set person = excluded.person', [email, person]);
  }
  CID = (await db.query("insert into public.clients (name) values ('לקוח בדיקה') returning id")).rows[0].id;
});

async function mark(who, step) {
  const u = users[who];
  let out;
  await db.transaction(async (tx) => {
    await tx.query('set local role authenticated');
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated' })]);
    try { await tx.query("insert into public.process_marks (client_id, step, state) values ($1, $2, 'done')", [CID, step]); out = 'ok'; } catch (err) { out = err.code; }
    await tx.rollback();
  });
  return out;
}

// The newest migration that writes the list (20270103140000_access_owners.sql since v17) is what the database has.
const newestOwnersSql = () => {
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  const file = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort().reverse()
    .find((f) => readFileSync(new URL(f, dir), 'utf8').includes('process-owners:begin'));
  return readFileSync(new URL(file, dir), 'utf8');
};

test('the default owners in the SQL are the app\'s', () => {
  const sql = newestOwnersSql();
  const part = sql.split('process-owners:begin')[1].split('process-owners:end')[0];
  const got = Object.fromEntries([...part.matchAll(/when '([a-z.]+)' then '([a-z,]+)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(got, DEFAULT_OWNERS);
});

test('the owners and the managers mark every step; anyone else only their own (Ofir\'s table)', async () => {
  assert.equal(await mark('owner', 'complaints'), 'ok'); // Adam: the owner account marks everything
  assert.equal(await mark('irit', 'setup.gfx'), 'ok'); // a manager
  assert.equal(await mark('ilai', 'setup.pages'), 'ok');
  assert.equal(await mark('ilai', 'scripts.ok'), '42501');
  assert.equal(await mark('amit', 'setup.gfx'), 'ok');
  assert.equal(await mark('amit', 'ops.gantt'), '42501');
  assert.equal(await mark('omer', 'scripts.written'), 'ok');
  assert.equal(await mark('omer', 'pkg.contract'), 'ok');
  assert.equal(await mark('omer', 'char.done'), '42501');
  assert.equal(await mark('nirel', 'edit.edited'), '42501');
  // v17 (20270103140000_access_owners.sql): the accesses are Anna's, Nadia's and Ofir's; Amit's setup is not theirs.
  assert.equal(await mark('amit', 'char.access'), '42501');
  assert.equal(await db.query("select private.process_default_owner('char.access') as o").then((r) => r.rows[0].o), 'ofir,anna,nadia');
});

test('a change on the settings screen moves who may mark', async () => {
  await db.query("insert into public.process_settings (step, owner) values ('scripts.written', 'amit') on conflict (step) do update set owner = excluded.owner");
  assert.equal(await mark('amit', 'scripts.written'), 'ok');
  assert.equal(await mark('omer', 'scripts.written'), '42501');
  await db.query("update public.process_settings set owner = null where step = 'scripts.written'");
  assert.equal(await mark('omer', 'scripts.written'), 'ok');
  assert.equal(await mark('amit', 'scripts.written'), '42501');
});
