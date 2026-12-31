// Every member of staff reads every client's card (supabase/migrations/20270103150000_all_staff_read_clients.sql;
// the owner, 31.12.2026; docs/ops.md, section 175), on every migration in a real Postgres (PGlite). Invented names.
//   - before it, Yariv reads only the client he edits, Stav none;
//   - after it, Yariv, Eli, Nirel and Stav read every active client, its protocol marks and its table marks;
//     an archived client stays hidden; Tal (the makeup artist) and anon read nothing;
//   - no write: Yariv cannot change a client or mark another's item; the vault, the phone and the contact
//     columns stay closed; the file runs twice.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDatabase, as, migrationSql } from './pg.mjs';

const FILE = '20270103150000_all_staff_read_clients.sql';
const TAL = new URL('../../supabase/pending/makeup_tal_checks.sql', import.meta.url);
const PEOPLE = { owner: null, irit: 'irit', yariv: 'yariv', eli: 'eli', nirel: 'nirel', stav: 'stav', tal: 'tal' };

async function world(db) {
  await db.exec(readFileSync(TAL, 'utf8'));
  const users = {};
  for (const [key, person] of Object.entries(PEOPLE)) {
    const email = `${key}@astrateg.test`;
    const { rows } = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: rows[0].id, email };
    await db.query('insert into public.staff (email, person, vault) values ($1, $2, $3)', [email, person, key === 'owner' || key === 'yariv']);
  }
  const add = async (name, editor = null) => (await db.query(
    "insert into public.clients (name, business, phone, contact_email, status, editor) values ($1, $1, '050-0000000', 'x@example.test', 'active', $2) returning id", [name, editor])).rows[0].id;
  const ids = { his: await add('לקוח של יריב', 'yariv'), other: await add('לקוח אחר', 'nadia'), gone: await add('בארכיון') };
  await db.exec(`begin; set local astrateg.archiving = 'on'; update public.clients set archived_at = now() where id = '${ids.gone}'; commit;`);
  await db.query("insert into public.protocol_checks (client_id, item_key, state) values ($1, 'p04.done', 'done')", [ids.other]);
  await db.query("insert into public.client_access (client_id, network, username) values ($1, 'instagram', 'someone')", [ids.other]);
  await db.query("insert into public.process_marks (client_id, step, state) values ($1, 'char.done', 'done')", [ids.other]);
  return { users, ids };
}
const runAs = (db, user, sql, params = []) => as(db, user, async (tx) => (await tx.query(sql, params)).rows);

let before0;
let after;
before(async () => {
  const d0 = await freshDatabase({ upTo: FILE });
  before0 = { db: d0, ...(await world(d0)) };
  const d1 = await freshDatabase();
  after = { db: d1, ...(await world(d1)) };
});

test('the file: runs twice, adds select policies only', async () => {
  const sql = migrationSql(FILE);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /\b(for (insert|update|delete|all))\b/i);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /\b(drop table|delete from|truncate)\b/i);
  await after.db.exec(sql);
});

test('before it: Yariv reads only the client he edits, Stav none', async () => {
  const { db, users, ids } = before0;
  const y = await runAs(db, users.yariv, 'select id from public.clients');
  assert.deepEqual(y.map((r) => r.id), [ids.his]);
  assert.deepEqual(await runAs(db, users.stav, 'select id from public.clients'), []);
});

test('after it: every member of staff reads every active client and its marks; not the archived one', async () => {
  const { db, users, ids } = after;
  for (const who of ['owner', 'irit', 'yariv', 'eli', 'nirel', 'stav']) {
    const rows = await runAs(db, users[who], 'select id from public.clients order by name');
    assert.equal(rows.error, undefined, `${who}: ${rows.error}`);
    assert.deepEqual(new Set(rows.map((r) => r.id)), new Set([ids.his, ids.other]), who);
    const checks = await runAs(db, users[who], 'select item_key from public.protocol_checks where client_id = $1', [ids.other]);
    assert.ok(checks.map((r) => r.item_key).includes('p04.done'), `${who}: ${JSON.stringify(checks)}`);
    const marks = await runAs(db, users[who], 'select step from public.process_marks where client_id = $1', [ids.other]);
    assert.deepEqual(marks.map((r) => r.step), ['char.done'], who);
  }
});

test('Tal and anon read nothing', async () => {
  const { db, users } = after;
  const t = await runAs(db, users.tal, 'select id from public.clients');
  assert.ok(t.error || t.length === 0, JSON.stringify(t));
  const a = await runAs(db, null, 'select id from public.clients');
  assert.ok(a.error || a.length === 0, JSON.stringify(a));
});

test('no write, no vault, no phone: only reading widened', async () => {
  const { db, users, ids } = after;
  const upd = await runAs(db, users.yariv, "update public.clients set name = 'שונה' where id = $1 returning id", [ids.other]);
  assert.ok(upd.error || upd.length === 0, JSON.stringify(upd));
  const ins = await runAs(db, users.yariv, "insert into public.protocol_checks (client_id, item_key, state) values ($1, 'p05.done', 'done') returning id", [ids.other]);
  assert.ok(ins.error, JSON.stringify(ins));
  const vault = await runAs(db, users.yariv, 'select id from public.client_access where client_id = $1', [ids.other]);
  assert.ok(vault.error || vault.length === 0, `vault: ${JSON.stringify(vault)}`);
  for (const col of ['phone', 'contact_email', 'notes']) {
    const r = await runAs(db, users.stav, `select ${col} from public.clients`);
    assert.match(r.error || '', /permission denied/, col);
  }
  const mark = await runAs(db, users.stav, "insert into public.process_marks (client_id, step, state) values ($1, 'ops.gantt', 'done') returning id", [ids.other]);
  assert.ok(mark.error, JSON.stringify(mark));
});
