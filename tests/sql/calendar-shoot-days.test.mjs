// The shoot day from the calendar (30.12.2026; 20270103120100_calendar_shoot_days.sql; docs/ops.md,
// section 165), in a real Postgres (PGlite, every migration applied): the office reads every calendar's
// shoot days matched to a client (client, start, whole day: nothing else); not an event that left its
// calendar nor one answered "לא קשור"; an editor and anon get nothing. Invented people and clients.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDatabase, as, migrationSql } from './pg.mjs';

const FILE = '20270103120100_calendar_shoot_days.sql';
const PEOPLE = { owner: null, irit: 'irit', lior: 'lior', yariv: 'yariv' };
let db;
const users = {};
const ids = {};
const run = (who, sql, params = []) => as(db, who ? users[who] : null, async (tx) => (await tx.query(sql, params)).rows);
const event = (email, uid, f = {}) => db.query(`insert into public.calendar_external_events (email, uid, starts_at, all_day, summary, client_id, kind_guess, gone_at, dismissed_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [email, uid, f.at || '2026-12-24T08:00:00Z', !!f.allDay, f.summary || 'יום צילום', f.client ?? null, f.kind === undefined ? 'shoot' : f.kind, f.gone || null, f.dismissed || null]);

before(async () => {
  db = await freshDatabase();
  for (const [key, person] of Object.entries(PEOPLE)) {
    const email = `${key}@astrateg.test`;
    const { rows } = await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    users[key] = { id: rows[0].id, email };
    await db.query('insert into public.staff (email, person) values ($1, $2)', [email, person]);
  }
  for (const k of ['a', 'b']) {
    const { rows } = await db.query("insert into public.clients (name, business, status) values ($1, $1, 'active') returning id", [`לקוח ${k}`]);
    ids[k] = rows[0].id;
  }
  await event('irit@astrateg.test', 'e1', { client: ids.a });
  await event('irit@astrateg.test', 'e2', { client: ids.a, at: '2026-12-24T08:00:00Z', summary: 'עוד אחד באותו רגע' });
  await event('lior@astrateg.test', 'e3', { client: ids.b, at: '2026-12-29T22:00:00Z', allDay: true });
  await event('irit@astrateg.test', 'e4', { client: ids.b, kind: 'char' });
  await event('irit@astrateg.test', 'e5', { client: ids.b, gone: '2026-12-25T00:00:00Z' });
  await event('irit@astrateg.test', 'e6', { client: ids.b, dismissed: '2026-12-25T00:00:00Z' });
  await event('irit@astrateg.test', 'e7', { client: null });
});

test('the file only adds and runs again', async () => {
  const sql = readFileSync(new URL(`../../supabase/migrations/${FILE}`, import.meta.url), 'utf8');
  assert.equal(sql.match(/\bdelete\b|\btruncate\b|\bdrop\b/gi), null);
  await db.exec(migrationSql(FILE));
});

test('the office reads every calendar\'s shoot days of clients: client, start, whole day only', async () => {
  for (const who of ['lior', 'owner', 'irit']) {
    const rows = await run(who, 'select * from public.calendar_shoot_days()');
    assert.deepEqual(rows.map((r) => [r.client_id, r.starts_at.toISOString(), r.all_day]), [
      [ids.a, '2026-12-24T08:00:00.000Z', false],
      [ids.b, '2026-12-29T22:00:00.000Z', true],
    ].sort((x, y) => (x[0] < y[0] ? -1 : 1)), who);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['all_day', 'client_id', 'starts_at']);
  }
  const one = await run('lior', 'select * from public.calendar_shoot_days($1)', [ids.b]);
  assert.deepEqual(one.map((r) => r.client_id), [ids.b]);
});

test('an editor gets nothing; anon may not call it', async () => {
  assert.deepEqual(await run('yariv', 'select * from public.calendar_shoot_days()'), []);
  assert.match((await run(null, 'select * from public.calendar_shoot_days()')).error || '', /permission denied/);
});
