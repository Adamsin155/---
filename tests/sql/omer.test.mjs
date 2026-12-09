// Omer, the clients' desk (supabase/migrations/20261231110000_omer_role.sql; the owner, 9.12.2026), on
// every migration in a real Postgres (PGlite):
//   - the file runs twice;
//   - before it no staff row could be 'omer'; after it one can;
//   - he sees and edits every client and the characterization, reads every quote with its amounts,
//     may type a price (can_edit_quotes), reads and writes the scripts but deletes none;
//   - he is not a manager: no archive, no income, no money, no client payments;
//   - no vault, even when his staff row has the flag;
//   - nobody else moved (Amit, Ilai, Irit, the owner).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, as, migrationSql } from './pg.mjs';
import { emptySelection, buildQuoteModel, validateSelection } from '../../app/pricing.js';

const FILE = '20261231110000_omer_role.sql';
const PEOPLE = { owner: null, irit: 'irit', amit: 'amit', ilai: 'ilai', omer: 'omer' };
const ROLES = Object.keys(PEOPLE);
let db;
const users = {};
let clientId;
let quoteId;
let rejectedBefore = null;

const q = async (who, sql, params = []) => {
  const out = await as(db, users[who], async (tx) => ({ rows: (await tx.query(sql, params)).rows }));
  return out;
};
const ok = async (who, sql, params = []) => {
  const out = await q(who, sql, params);
  assert.equal(out.error, undefined, `${who}: ${out.error}`);
  return out.rows;
};

before(async () => {
  db = await freshDatabase({ upTo: FILE });
  try {
    await db.query("insert into public.staff (email, person, vault) values ('omer-early@astrateg.test', 'omer', false)");
  } catch (err) { rejectedBefore = err.message; }
  await db.exec(migrationSql(FILE));
  await db.exec(migrationSql(FILE)); // safe to run again
  for (const [key, person] of Object.entries(PEOPLE)) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    // Every row with the vault flag: Omer's too, to see the database refuse him anyway.
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, true)', [email, person]);
  }
  clientId = (await db.query("insert into public.clients (name) values ('קפה דנה') returning id")).rows[0].id;
  await db.query("insert into public.client_scripts (client_id, round, n, title, body) values ($1, 1, 1, 'פתיח', 'שלום')", [clientId]);
  await db.query("insert into public.client_access (client_id, network, username, secret_id) values ($1, 'instagram', 'user', vault.create_secret('x'))", [clientId]);
  const selection = { ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'simeon' };
  validateSelection(selection);
  const model = buildQuoteModel(selection, { name: 'דנה לוי', company: 'קפה דנה', phone: '050-1234567' });
  quoteId = (await db.query(
    'insert into public.quotes (model, client_name, monthly_gross_agorot, term_gross_agorot, created_by, created_by_email) values ($1, $2, $3, $4, $5, $6) returning id',
    [JSON.stringify(model), 'דנה לוי', model.totals.monthlyGross, model.totals.termGross, users.irit.id, users.irit.email])).rows[0].id;
  await db.query("insert into public.client_payments (client_id, source) values ($1, 'old_crm')", [clientId]).catch(() => {});
});

test('before the file no staff row could be Omer; after it one can', () => {
  assert.match(String(rejectedBefore), /staff_person_check/);
  assert.ok(users.omer.id);
});

test('what each one is: Omer is the office with the quotes\' money and the scripts, not a manager', async () => {
  const want = {
    owner: { o: true, m: true, i: true, mo: true, qm: true, eq: true, s: true, v: true, ar: true },
    irit: { o: true, m: true, i: true, mo: false, qm: true, eq: true, s: true, v: true, ar: false }, // the purge is the owners'
    amit: { o: true, m: false, i: false, mo: false, qm: true, eq: true, s: false, v: true, ar: false },
    ilai: { o: true, m: false, i: false, mo: false, qm: false, eq: false, s: false, v: true, ar: false },
    omer: { o: true, m: false, i: false, mo: false, qm: true, eq: true, s: true, v: false, ar: false },
  };
  for (const who of ROLES) {
    const [r] = await ok(who, `select public.is_office() o, public.is_manager() m, public.sees_income() i, public.sees_money() mo,
      public.sees_quote_money() qm, public.can_edit_quotes() eq, public.can_manage_scripts() s, public.can_use_vault() v,
      public.can_archive_clients() ar`);
    assert.deepEqual(r, want[who], who);
  }
});

test('Omer sees and edits the client and its characterization; he deletes no client', async () => {
  assert.equal((await ok('omer', 'select id from public.clients')).length, 1);
  const upd = await ok('omer', "update public.clients set address = 'הרצל 1' where id = $1 returning id", [clientId]);
  assert.equal(upd.length, 1);
  const del = await q('omer', 'delete from public.clients where id = $1 returning id', [clientId]);
  assert.ok(del.error || del.rows.length === 0, 'no client is deleted');
  const ch = await ok('omer', "insert into public.characterizations (client_id, fields) values ($1, '{}'::jsonb) returning client_id", [clientId]);
  assert.equal(ch.length, 1);
});

test('Omer reads the quotes with their amounts', async () => {
  const rows = await ok('omer', 'select term_gross_agorot from public.quotes where id = $1', [quoteId]);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].term_gross_agorot > 0);
});

test('the scripts: Omer reads and edits, he does not delete; Irit still deletes', async () => {
  assert.equal((await ok('omer', 'select n from public.client_scripts')).length, 1);
  assert.equal((await ok('omer', "update public.client_scripts set title = 'פתיח חדש' returning n")).length, 1);
  assert.equal((await ok('omer', 'delete from public.client_scripts returning n')).length, 0);
  assert.equal((await ok('irit', 'delete from public.client_scripts returning n')).length, 1); // rolled back by `as`
});

test('no vault for Omer, no client payments', async () => {
  assert.equal((await ok('omer', 'select id from public.client_access')).length, 0);
  assert.equal((await ok('irit', 'select id from public.client_access')).length, 1);
  assert.equal((await ok('omer', 'select public.can_use_client_vault($1) v', [clientId]))[0].v, false);
  const pay = await q('omer', 'select * from public.client_payments');
  assert.ok(pay.error || pay.rows.length === 0, 'no client payments');
});
