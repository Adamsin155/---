// supabase/migrations/20261229100000_client_docs.sql in a real Postgres (tests/sql/pg.mjs; docs/ops.md,
// section 158): the office makes a "נספח" or a "הסכם סיום" for a client, the client opens and signs it by
// its token, as a contract; it never opens a client nor touches public.quotes. Invented people and clients.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, migrationSql } from './pg.mjs';
import { sideDocModel } from '../../app/side-doc.js';

const FILE = '20261229100000_client_docs.sql';
let db;
const users = {};
let clientId;
let quoteId;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function as(who, sql, params = []) {
  const u = who ? users[who] : null;
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`set local role ${u ? 'authenticated' : 'anon'}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(u ? { sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated' } : { role: 'anon' })]);
      return { rows: (await tx.query(sql, params)).rows };
    });
  } catch (err) { return { error: err.message }; }
}
const model = (kind = 'addendum') => sideDocModel({ kind, client: {}, words: {
  recitals: ['הואיל והצדדים הסכימו על החזר;'],
  clauses: [{ title: 'ההחזר', items: ['ביום 9.1.2027 תעביר אסטרטג ללקוח 3,800 ₪ + מע״מ.'] }],
} });

before(async () => {
  db = await freshDatabase();
  await db.exec(migrationSql(FILE)); // runs again safely
  for (const [key, person] of Object.entries({ ofir: 'ofir', nadia: 'nadia' })) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, false) on conflict (email) do update set person = excluded.person', [email, person]);
  }
  clientId = (await db.query("insert into public.clients (name, business, company_id, status, shoot_type) values ('דנה', 'מאפיית הדגמה', '512345678', 'active', 'natali') returning id")).rows[0].id;
  quoteId = (await db.query("insert into public.quotes (client_name, model, status, monthly_gross_agorot, term_gross_agorot) values ('דנה', '{\"docType\":\"agreement\"}', 'sent', 460200, 5522400) returning id")).rows[0].id;
  await db.query("update public.quotes set status = 'signed', signed_at = now(), signer_name = 'דנה' where id = $1", [quoteId]);
});

test('the office makes one: a number of the contracts\' series, the client from the card, the parent contract', async () => {
  const before = (await db.query('select count(*)::int n from public.clients')).rows[0].n;
  const r = await as('ofir', 'select public.create_client_doc($1, $2, $3, $4::jsonb) d', [clientId, 'addendum', quoteId, JSON.stringify(model())]);
  assert.equal(r.error, undefined, r.error);
  const d = r.rows[0].d;
  assert.match(d.number, /^AST-\d{4}-\d{4}$/);
  const row = (await db.query('select * from public.client_docs where id = $1', [d.id])).rows[0];
  assert.equal(row.model.client.company, 'מאפיית הדגמה');
  assert.equal(row.model.client.companyId, '512345678');
  assert.equal(row.model.parent.number.startsWith('AST-'), true);
  assert.equal(row.model.docTitle, 'נספח להסכם ההתקשרות');
  assert.equal(row.doc_hash.length, 64);
  assert.equal((await db.query('select count(*)::int n from public.clients')).rows[0].n, before);
});

test('not the office, and not anyone signed out: refused; nobody writes the table directly', async () => {
  assert.match((await as('nadia', 'select public.create_client_doc($1, $2, null, $3::jsonb)', [clientId, 'addendum', JSON.stringify(model())])).error, /not staff/);
  assert.ok((await as(null, 'select public.create_client_doc($1, $2, null, $3::jsonb)', [clientId, 'addendum', JSON.stringify(model())])).error);
  assert.ok((await as('ofir', "insert into public.client_docs (client_id, kind, number, model, doc_hash) values ($1, 'addendum', 'X', '{}', 'x')", [clientId])).error);
  assert.deepEqual((await as('nadia', 'select * from public.client_docs')).rows, []);
});

test('the client opens it by its token and signs it, once; a cancelled one is gone', async () => {
  // as() rolls back: make it for real as the office's function would (owner of the database).
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: users.ofir.id, email: users.ofir.email, role: 'authenticated' })]);
  const made = (await db.query("select public.create_client_doc($1, 'termination', null, $2::jsonb) d", [clientId, JSON.stringify(model('termination'))])).rows[0].d;
  await db.query("select set_config('request.jwt.claims', '{}', false)");
  const view = (await as(null, 'select public.get_client_doc($1) v', [made.token])).rows[0].v;
  assert.equal(view.model.docTitle, 'הסכם סיום התקשרות');
  assert.match(view.consentText, /^קראתי ואני מאשר\/ת את הסכם סיום ההתקשרות AST-/);
  assert.match(view.consentText, /בשם מאפיית הדגמה, ח\.פ 512345678 ולחייב אותו\.$/);
  assert.match((await as(null, 'select public.sign_client_doc($1, $2, $3, false)', [made.token, 'דנה כהן', PNG])).error, /consent required/);
  assert.match((await as('ofir', 'select public.sign_client_doc($1, $2, $3, true)', [made.token, 'דנה כהן', PNG])).error, /staff cannot sign/);
  await db.query('select public.sign_client_doc($1, $2, $3, true)', [made.token, 'דנה כהן', PNG]);
  const row = (await db.query('select status, signer_name, signature_hash, consent_text from public.client_docs where token = $1', [made.token])).rows[0];
  assert.deepEqual([row.status, row.signer_name, row.signature_hash.length], ['signed', 'דנה כהן', 64]);
  await assert.rejects(db.query('select public.sign_client_doc($1, $2, $3, true)', [made.token, 'דנה כהן', PNG]), /already signed/);
  // Cancel: only one not signed.
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: users.ofir.id, email: users.ofir.email, role: 'authenticated' })]);
  const other = (await db.query("select public.create_client_doc($1, 'addendum', null, $2::jsonb) d", [clientId, JSON.stringify(model())])).rows[0].d;
  assert.equal((await db.query('select public.cancel_client_doc($1) ok', [made.id])).rows[0].ok, false);
  assert.equal((await db.query('select public.cancel_client_doc($1) ok', [other.id])).rows[0].ok, true);
  await db.query("select set_config('request.jwt.claims', '{}', false)");
  assert.equal((await as(null, 'select public.get_client_doc($1) v', [other.token])).rows[0].v, null);
});

test('a bad document is refused: no clause, an unknown kind, a contract that is not signed', async () => {
  const bad = { ...model(), clauses: [] };
  assert.match((await as('ofir', 'select public.create_client_doc($1, $2, null, $3::jsonb)', [clientId, 'addendum', JSON.stringify(bad)])).error, /invalid document/);
  assert.match((await as('ofir', 'select public.create_client_doc($1, $2, null, $3::jsonb)', [clientId, 'other', JSON.stringify(model())])).error, /unknown kind/);
  const draftQ = (await db.query("insert into public.quotes (client_name, model, status, monthly_gross_agorot, term_gross_agorot) values ('x', '{}', 'sent', 1, 1) returning id")).rows[0].id;
  assert.match((await as('ofir', 'select public.create_client_doc($1, $2, $3, $4::jsonb)', [clientId, 'addendum', draftQ, JSON.stringify(model())])).error, /contract not found/);
});

test('the AI\'s words may be 6,000 characters', async () => {
  const id = users.ofir.id;
  await db.query('insert into public.contract_ai_runs (user_id, status, deal_text) values ($1, $2, $3)', [id, 'ok', 'א'.repeat(6000)]);
  await assert.rejects(db.query('insert into public.contract_ai_runs (user_id, status, deal_text) values ($1, $2, $3)', [id, 'ok', 'א'.repeat(6001)]));
});
