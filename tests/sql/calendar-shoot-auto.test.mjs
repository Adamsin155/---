// The shoot day from the Google calendar, by itself (the owner, 30.12.2026;
// 20270103120200_calendar_shoot_auto.sql; docs/ops.md, section 165), in a real Postgres (PGlite, every
// migration applied): a first date and a move, each with the note "עודכן לפי היומן" on the date-change
// history and a row for the reminders; only while the client still has the date the plan saw (a
// change by hand in between wins, a repeat does nothing); not an archived client; the shoot type is
// kept; the held row; the service role only. Invented clients.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDatabase, as, migrationSql } from './pg.mjs';

const FILE = '20270103120200_calendar_shoot_auto.sql';
let db;
const ids = {};
const users = {};
async function service(sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query('set local role service_role');
    return (await tx.query(sql, params)).rows;
  });
}
const apply = (client, from, to) => service('select public.calendar_shoot_apply($1, $2, $3) as id', [client, from, to]).then((r) => r[0].id);
const client = (k) => db.query('select shoot_at, shoot_type from public.clients where id = $1', [ids[k]]).then((r) => r.rows[0]);
const changes = (k) => db.query("select old_value, new_value, by_email, note from public.client_date_changes where client_id = $1 and field = 'shoot_at' order by id", [ids[k]]).then((r) => r.rows);

before(async () => {
  db = await freshDatabase();
  const { rows } = await db.query("insert into auth.users (email, email_confirmed_at) values ('irit@astrateg.test', now()) returning id");
  users.irit = { id: rows[0].id, email: 'irit@astrateg.test' };
  await db.query("insert into public.staff (email, person) values ('irit@astrateg.test', 'irit')");
  for (const [k, extra] of Object.entries({ a: "null, null", b: "'2026-12-28T08:00:00Z', 'natali'", c: "null, null", d: "null, null" })) {
    const r = await db.query(`insert into public.clients (name, business, status, shoot_at, shoot_type) values ($1, $1, 'active', ${extra}) returning id`, [`לקוח ${k}`]);
    ids[k] = r.rows[0].id;
  }
  await db.transaction(async (tx) => {
    await tx.query("select set_config('astrateg.archiving', 'on', true)");
    await tx.query('update public.clients set archived_at = now() where id = $1', [ids.d]);
  });
});

test('the file only adds and runs again', async () => {
  const sql = readFileSync(new URL(`../../supabase/migrations/${FILE}`, import.meta.url), 'utf8');
  assert.equal(sql.match(/\bdelete\b|\btruncate\b|\bdrop\b/gi), null);
  await db.exec(migrationSql(FILE));
});

test('a first date: set, a history row with the note (no old value), a row for the reminders; a repeat does nothing', async () => {
  const id = await apply(ids.a, null, '2026-12-24T08:00:00Z');
  assert.ok(id);
  assert.equal((await client('a')).shoot_at.toISOString(), '2026-12-24T08:00:00.000Z');
  assert.deepEqual((await changes('a')).map((r) => [r.old_value, r.by_email, r.note]), [[null, 'system', 'עודכן לפי היומן']]);
  assert.equal(await apply(ids.a, null, '2026-12-24T08:00:00Z'), null, 'it has a date now: nothing');
  const auto = await db.query('select client_id, old_value, new_value, change_id, held from public.calendar_shoot_auto where client_id = $1', [ids.a]);
  assert.equal(auto.rows.length, 1);
  assert.equal(Number(auto.rows[0].change_id), Number(id));
});

test('a move: the calendar wins, the trigger\'s row gets the note, the shoot type is kept; a stale plan does nothing', async () => {
  assert.equal(await apply(ids.b, '2026-12-20T08:00:00Z', '2026-12-29T08:00:00Z'), null, 'the client no longer has the date the plan saw');
  assert.ok(await apply(ids.b, '2026-12-28T08:00:00Z', '2026-12-29T08:00:00Z'));
  const c = await client('b');
  assert.deepEqual([c.shoot_at.toISOString(), c.shoot_type], ['2026-12-29T08:00:00.000Z', 'natali']);
  const ch = await changes('b');
  assert.equal(ch.length, 1);
  assert.equal(ch[0].note, 'עודכן לפי היומן');
  assert.ok(ch[0].old_value.startsWith('2026-12-28'));
  assert.equal(await apply(ids.b, '2026-12-29T08:00:00Z', '2026-12-29T08:00:00Z'), null, 'the same: nothing');
});

test('an archived client is never changed; the held row; a browser may call neither', async () => {
  assert.equal(await apply(ids.d, null, '2026-12-24T08:00:00Z'), null);
  assert.equal((await client('d')).shoot_at, null);
  await service('select public.calendar_shoot_held(14)');
  assert.equal((await db.query('select held from public.calendar_shoot_auto where held is not null')).rows[0].held, 14);
  for (const sql of ["select public.calendar_shoot_apply($1, null, '2026-12-24T08:00:00Z')", 'select public.calendar_shoot_held(1)', 'select * from public.calendar_shoot_auto']) {
    const out = await as(db, users.irit, async (tx) => (await tx.query(sql, sql.includes('$1') ? [ids.c] : [])).rows);
    assert.match(out.error || '', /permission denied/, sql);
  }
  assert.equal((await client('c')).shoot_at, null);
});
