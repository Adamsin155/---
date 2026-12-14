// Amit as the office on the screens (supabase/migrations/20261231130000_amit_office.sql; the owner,
// 14.12.2026), on every migration in a real Postgres (PGlite):
//   - the file runs twice and is only the writers block the app generates;
//   - Amit reads every client's characterization and opens the vault (her staff flag);
//   - she marks every item of the protocol, as the card now offers her (the office's '@office');
//   - she is still no manager: no income, no money beyond the quotes, no client payments, no archive.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, as, migrationSql } from './pg.mjs';
import { sqlBlock } from '../../scripts/protocol-writers.mjs';

const FILE = '20261231130000_amit_office.sql';
let db;
const users = {};
let clientId;
const q = (who, sql, params = []) => as(db, users[who], async (tx) => ({ rows: (await tx.query(sql, params)).rows }));

before(async () => {
  db = await freshDatabase({ upTo: FILE });
  await db.exec(migrationSql(FILE));
  await db.exec(migrationSql(FILE));
  for (const person of ['amit', 'shiel']) {
    const email = `${person}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[person] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, true)', [email, person]);
  }
  clientId = (await db.query("insert into public.clients (name, characterizer) values ('קפה דנה', 'ofir') returning id")).rows[0].id;
  await db.query("insert into public.characterizations (client_id, fields) values ($1, '{\"goals\":\"x\"}'::jsonb)", [clientId]);
});

test('the file is the writers block of app/protocol.js and nothing else', () => {
  const file = migrationSql(FILE);
  assert.ok(file.includes(sqlBlock()));
  assert.equal(file.replace(sqlBlock(), '').replace(/--[^\n]*/g, '').trim(), '');
});

test('Amit reads the characterization of a client that is not hers and opens its vault', async () => {
  const c = await q('amit', 'select count(*)::int n from public.characterizations where client_id = $1', [clientId]);
  assert.equal(c.error, undefined, c.error);
  assert.equal(c.rows[0].n, 1);
  const v = await q('amit', 'select public.can_use_client_vault($1) v', [clientId]);
  assert.equal(v.rows[0].v, true);
});

test('Amit marks every item as the office does; Shiel still does not', async () => {
  for (const key of ['p04.followup', 'p07.ofir', 'p22a.assigned', 'p25.q.sound', 'p04.saved']) {
    const r = await q('amit', "insert into public.protocol_checks (client_id, item_key, state) values ($1, $2, 'done') returning item_key", [clientId, key]);
    assert.equal(r.error, undefined, `${key}: ${r.error}`);
    assert.equal(r.rows.length, 1, key);
    await db.query('delete from public.protocol_checks where client_id = $1 and item_key = $2', [clientId, key]);
  }
  const s = await q('shiel', "insert into public.protocol_checks (client_id, item_key, state) values ($1, 'p07.ofir', 'done') returning item_key", [clientId]);
  assert.ok(s.error || !s.rows.length, 'Shiel is refused');
});

test('Amit is still no manager: no income, no money, no archive', async () => {
  const r = await q('amit', 'select public.is_manager() m, public.sees_income() i, public.sees_money() mo, public.can_archive_clients() ar');
  assert.deepEqual(r.rows[0], { m: false, i: false, mo: false, ar: false });
});
