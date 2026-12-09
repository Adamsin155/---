// supabase/migrations/20261231100000_edit_sent_quote.sql in a real Postgres with every migration
// (tests/sql/pg.mjs; docs/ops.md, section 160): a contract that was sent and is not signed is edited on the
// same link; a signed one never; the client signs only the version on the screen. Invented people and clients.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDatabase, migrationSql } from './pg.mjs';
import { emptySelection, buildQuoteModel, validateSelection, normalizeSelection, exceptionOf } from '../../app/pricing.js';

const FILE = '20261231100000_edit_sent_quote.sql';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const CLIENT = { name: 'רות', company: 'שטיחי רות', companyId: '512345678' };
let db;
const users = {};

const REGULAR = { ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'natali' };
const EDITED = normalizeSelection({ ...REGULAR, custom: { qty: { videos: 20 }, terms: 'הלקוח יקבל דוח חודשי מפורט.', discount: 0 } });

async function create(selection = REGULAR) {
  validateSelection(selection);
  const model = buildQuoteModel(selection, CLIENT);
  const { rows } = await db.query(
    `insert into public.quotes (model, client_name, monthly_gross_agorot, term_gross_agorot, created_by, created_by_email)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [JSON.stringify(model), CLIENT.name, model.totals.monthlyGross, model.totals.termGross, users.irit.id, users.irit.email]);
  return rows[0];
}
async function call(who, sql, params = []) {
  const user = who === 'anon' || who === 'service' ? null : users[who];
  const role = who === 'service' ? 'service_role' : user ? 'authenticated' : 'anon';
  const claims = user ? { sub: user.id, email: user.email, role, aud: 'authenticated' } : { role };
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      return { rows: (await tx.query(sql, params)).rows };
    });
  } catch (err) {
    return { error: err.message };
  }
}
const row = async (id) => (await db.query('select * from public.quotes where id = $1', [id])).rows[0];
const history = async (id) => (await db.query('select version, event, at, by_email, note, model, doc_hash from public.quote_versions where quote_id = $1 order by id', [id])).rows;
function edit(id, selection = EDITED, { who = 'service', hash = null, by = 'ofir@astrateg.test' } = {}) {
  const model = buildQuoteModel(selection, CLIENT);
  return call(who, 'select public.quote_edit($1, $2::jsonb, $3, $4, $5, $6::jsonb, $7, $8) r', [
    id, JSON.stringify(model), CLIENT.name, model.totals.monthlyGross, model.totals.termGross,
    JSON.stringify(exceptionOf(selection)), by, hash,
  ]);
}
const sign = (token, hash, who = 'anon') => call(who, 'select public.sign_quote($1, $2, $3, true, false, $4) r', [token, 'רות כהן', PNG, hash]);
const signOld = (token) => call('anon', 'select public.sign_quote($1, $2, $3, true, false) r', [token, 'רות כהן', PNG]);

before(async () => {
  db = await freshDatabase();
  await db.exec(migrationSql(FILE)); // runs again safely
  for (const [key, person] of Object.entries({ owner: null, irit: 'irit', ofir: 'ofir' })) {
    const email = `${key}@astrateg.test`;
    const r = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: r.rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, false) on conflict (email) do update set person = excluded.person', [email, person]);
  }
});

test('the file: none of the refused words, every update with a where', () => {
  const sql = migrationSql(FILE);
  assert.equal(sql.match(/drop|delete|truncate/gi), null);
  for (const m of sql.replace(/--[^\n]*/g, '').matchAll(/\bupdate\s+[a-z_.]+\s+set[^;]*;/gi)) assert.match(m[0], /\bwhere\b/i, m[0].slice(0, 80));
});

test('an edit keeps the link: the same id, number, date and token; a new version, hash and window; the sent one kept in the history', async () => {
  const q = await create();
  // The client opened it already: it stays "נצפה".
  await db.query('update public.quotes set first_viewed_at = now() where id = $1', [q.id]);
  const r = await edit(q.id, EDITED, { hash: q.doc_hash });
  assert.equal(r.error, undefined, r.error);
  const out = r.rows[0].r;
  const after = await row(q.id);
  assert.deepEqual([out.id, out.number, out.token, out.version], [q.id, q.number, q.token, 2]);
  assert.deepEqual([after.token, after.number, after.status, after.version, after.approval], [q.token, q.number, 'sent', 2, 'none']);
  assert.equal(new Date(after.created_at).getTime(), new Date(q.created_at).getTime());
  assert.notEqual(after.doc_hash, q.doc_hash);
  assert.equal(out.doc_hash, after.doc_hash);
  assert.equal(after.model.number, q.number);
  assert.equal(after.model.selection.custom.qty.videos, 20);
  assert.match(after.model.legal.at(-1).title, /תנאים מיוחדים/);
  assert.ok(after.first_viewed_at, 'still seen');
  assert.ok(new Date(after.expires_at) > new Date(q.expires_at), 'the signing window from now');
  assert.ok(Array.isArray(after.exceptions) && after.exceptions.length > 0);
  const h = await history(q.id);
  assert.deepEqual(h.map((x) => [x.version, x.event, x.by_email, x.note]), [[1, 'submitted', 'irit@astrateg.test', null], [2, 'revised', 'ofir@astrateg.test', 'נערך אחרי השליחה']]);
  assert.equal(h[0].doc_hash, q.doc_hash);
  assert.deepEqual(h[0].model, q.model, 'the version that was sent, word for word');
  assert.equal(new Date(h[0].at).getTime(), new Date(q.created_at).getTime());
  // A second edit: the sent one is not logged again.
  const again = await edit(q.id, REGULAR, { hash: after.doc_hash, by: 'owner@astrateg.test' });
  assert.equal(again.error, undefined, again.error);
  assert.deepEqual((await history(q.id)).map((x) => [x.version, x.event]), [[1, 'submitted'], [2, 'revised'], [3, 'revised']]);
  assert.equal((await row(q.id)).exceptions, null, 'back to the package: nothing differs');
});

test('refused: a signed one, a cancelled one, one changed since it was opened, and anyone but the function', async () => {
  const signed = await create();
  assert.equal((await sign(signed.token, signed.doc_hash)).error, undefined);
  assert.match((await edit(signed.id)).error, /quote already signed/);
  assert.equal((await row(signed.id)).version, 1);
  const cancelled = await create();
  await db.query("update public.quotes set status = 'cancelled' where id = $1", [cancelled.id]);
  assert.match((await edit(cancelled.id)).error, /quote not found/);
  const q = await create();
  assert.match((await edit(q.id, EDITED, { hash: 'a'.repeat(64) })).error, /quote changed/);
  for (const who of ['irit', 'owner', 'anon']) assert.match((await edit(q.id, EDITED, { who })).error, /permission denied/);
  assert.deepEqual([(await row(q.id)).version, (await history(q.id)).length], [1, 0]);
  // Never by hand, even by the database's owner.
  await assert.rejects(db.query("update public.quotes set model = model || '{\"x\":1}' where id = $1", [q.id]), /immutable/);
});

test('the client signs only the version on the screen; the new version signs', async () => {
  const q = await create();
  await edit(q.id);
  const now = await row(q.id);
  assert.match((await sign(q.token, q.doc_hash)).error, /quote changed/);
  assert.match((await sign(q.token, null)).error, /quote changed/);
  assert.equal((await row(q.id)).status, 'sent');
  const seen = (await call('anon', 'select public.get_quote($1) v', [q.token])).rows[0].v;
  assert.equal(seen.docHash, now.doc_hash);
  const r = await sign(q.token, seen.docHash);
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.rows[0].r.status, 'signed');
  const done = await row(q.id);
  assert.equal(done.signature_hash.length, 64);
  // Signed: no more edits.
  assert.match((await edit(q.id)).error, /quote already signed/);
  assert.match((await sign(q.token, seen.docHash, 'irit')).error, /staff cannot sign|already signed/);
});

test('a page from before (five arguments): signs a quote never edited, not one edited after it was sent', async () => {
  const plain = await create();
  const r = await signOld(plain.token);
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.rows[0].r.status, 'signed');
  const edited = await create();
  await edit(edited.id);
  assert.match((await signOld(edited.token)).error, /quote changed/);
  assert.equal((await row(edited.id)).status, 'sent');
});
