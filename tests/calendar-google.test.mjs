// Reading the staff's own Google calendars on the server (supabase/functions/calendar/google.js;
// the owner, 21.10.2026): Google's address only, a time limit, a size limit, a short code
// on failure (never the address), and one database call per person with their rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFeed, runGoogle, codeOf } from '../supabase/functions/calendar/google.js';
import { NEW_FOR_ALL } from '../app/new-system.js';
// The edge functions run the live system until the new one opens to all (docs/ops.md, section 167):
// these checks of the new server behaviour wait for NEW_FOR_ALL.
const SERVER_LIVE = !NEW_FOR_ALL && 'the server runs the live system until NEW_FOR_ALL (docs/ops.md, section 167)';

const URL_OK = 'https://calendar.google.com/calendar/ical/irit%40gmail.com/private-0123456789abcdef0123456789abcdef/basic.ics';
const URL_2 = 'https://calendar.google.com/calendar/ical/lior%40gmail.com/private-fedcba9876543210/basic.ics';
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:m1', 'DTSTART;TZID=Asia/Jerusalem:20261105T100000', 'DTEND;TZID=Asia/Jerusalem:20261105T120000',
  'SUMMARY:פגישת אפיון קפה דנה', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const NOW = new Date('2026-10-21T09:00:00+03:00');
const fetchOf = (map) => async (url, opts) => {
  const r = map[url];
  if (typeof r === 'function') return r(opts);
  if (!r) throw new Error('no network in tests');
  return new Response(r.body ?? ICS, { status: r.status ?? 200, headers: r.headers ?? {} });
};
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return codeOf(e); } };

test('readFeed: the text of Google\'s address; anything else is a short code', async () => {
  assert.match(await readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: {} }) }), /BEGIN:VEVENT/);
  let asked = false;
  assert.equal(await code(readFeed('https://evil.com/a.ics', { fetch: async () => { asked = true; return new Response(ICS); } })), 'bad_url');
  assert.equal(asked, false, 'nothing is fetched from another host');
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: { status: 404 } }) })), 'gone');
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: { status: 503 } }) })), 'http_503');
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: { body: '<html>sign in</html>' } }) })), 'not_ics');
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: { body: `BEGIN:VCALENDAR\r\n${'X'.repeat(5000)}` } }), maxBytes: 1000 })), 'too_big');
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: { headers: { 'content-length': '999999999' } } }) })), 'too_big');
  // A server that never answers: stopped at the time limit.
  const hang = (opts) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  assert.equal(await code(readFeed(URL_OK, { fetch: fetchOf({ [URL_OK]: hang }), timeoutMs: 20 })), 'timeout');
});

test('runGoogle: each connected person\'s rows in one call; a failure is a code on that person only', async () => {
  const applied = [];
  const db = {
    feeds: async () => [{ email: 'irit@astrateg.test', url: URL_OK }, { email: 'lior@astrateg.test', url: URL_2 }],
    clients: async () => [{ id: 'c1', name: 'דנה', business: 'קפה דנה' }],
    apply: async (email, rows, ok, error) => { applied.push({ email, rows, ok, error }); },
  };
  const stats = await runGoogle({ db, fetch: fetchOf({ [URL_OK]: {}, [URL_2]: { status: 404 } }), now: NOW });
  assert.deepEqual(stats, { people: 2, ok: 1, failed: 1, events: 1 });
  assert.equal(applied[0].email, 'irit@astrateg.test');
  assert.equal(applied[0].ok, true);
  assert.deepEqual(applied[0].rows.map((r) => [r.uid, r.client_id, r.kind_guess, r.starts_at]), [['m1', 'c1', 'char', '2026-11-05T08:00:00.000Z']]);
  assert.deepEqual(applied[1], { email: 'lior@astrateg.test', rows: null, ok: false, error: 'gone' });
  assert.ok(!JSON.stringify(stats).includes('private-'), 'the counts carry no address');
  // Nobody connected: the clients are not even read.
  let read = false;
  assert.deepEqual(await runGoogle({ db: { feeds: async () => [], clients: async () => { read = true; return []; }, apply: async () => {} }, fetch: fetchOf({}) }), { people: 0, ok: 0, failed: 0, events: 0 });
  assert.equal(read, false);
});

// ── The shoot day set from the calendar by itself (the owner, 30.12.2026; google.js autoShoot) ──
test('runGoogle: our own invite\'s shoot day is set by itself; name-only and "לא קשור" are not; a repeat changes nothing; over the cap none', { skip: SERVER_LIVE }, async () => {
  const A = '0b5e8f3c-1a2b-4c3d-8e9f-0123456789ab';
  const B = '1c6f9a4d-2b3c-4d4e-9f0a-123456789abc';
  const ev = (uid, day, id, title = 'יום צילום') => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART:${day}T070000Z`, `DTEND:${day}T100000Z`, `SUMMARY:${title}`,
    ...(id ? [`DESCRIPTION:כרטיס הלקוח: https://app.example/client.html?id=${id}`] : []), 'END:VEVENT'];
  const feed = ['BEGIN:VCALENDAR', 'VERSION:2.0', ...ev('own', '20261024', A), ...ev('named', '20261025', null, 'יום צילום קפה דנה'), ...ev('no', '20261026', B), 'END:VCALENDAR'].join('\r\n');
  const state = { [A]: { id: A, name: 'נועה', business: 'סטודיו נועה', status: 'active', shoot_at: null }, c1: { id: 'c1', name: 'דנה', business: 'קפה דנה', status: 'active', shoot_at: null },
    [B]: { id: B, name: 'רז', business: 'רז פרחים', status: 'active', shoot_at: null } };
  const set = [];
  const held = [];
  const db = {
    feeds: async () => [{ email: 'irit@astrateg.test', url: URL_OK }],
    clients: async () => Object.values(state).map(({ id, name, business }) => ({ id, name, business })),
    apply: async () => {},
    dismissed: async () => ['no'],
    shootClients: async (ids) => ids.map((id) => ({ ...state[id] })),
    shootChecks: async () => ({}),
    setShoot: async (id, from, to) => { if ((state[id].shoot_at || null) !== from) return false; state[id].shoot_at = to; set.push([id, from, to]); return true; },
    held: async (n) => { held.push(n); },
  };
  const f = fetchOf({ [URL_OK]: { body: feed } });
  const stats = await runGoogle({ db, fetch: f, now: NOW });
  assert.deepEqual(stats.auto, { planned: 1, applied: 1, held: 0 });
  assert.deepEqual(set, [[A, null, '2026-10-24T07:00:00.000Z']]);
  assert.equal(state.c1.shoot_at, null, 'a name-only match is the card\'s button');
  assert.equal(state[B].shoot_at, null, '"לא קשור"');
  assert.deepEqual((await runGoogle({ db, fetch: f, now: NOW })).auto, { planned: 0, applied: 0, held: 0 }, 'a repeat changes nothing');
  // Over the cap: nothing, and the office is told.
  const { autoShoot } = await import('../supabase/functions/calendar/google.js');
  state[A].shoot_at = null;
  set.length = 0;
  const out = await autoShoot({ db, events: [{ client_id: A, starts_at: '2026-10-24T07:00:00.000Z', all_day: false, kind_guess: 'shoot', sure: true }], now: NOW, cap: 0 });
  assert.deepEqual([out, set, held], [{ planned: 1, applied: 0, held: 1 }, [], [1]]);
  // Without the new database helpers (before the migration): the reading as before, no automatic step.
  const plain = { feeds: db.feeds, clients: db.clients, apply: async () => {} };
  assert.equal((await runGoogle({ db: plain, fetch: f, now: NOW })).auto, undefined);
  // The database refuses (the migration not run yet): the calendar is still read and saved, nothing changes.
  const boom = async () => { throw new Error('no function'); };
  const applied = [];
  const broken = { ...db, apply: async (email, rows, ok) => { applied.push(ok); }, setShoot: boom, held: boom };
  state[A].shoot_at = null;
  const s1 = await runGoogle({ db: broken, fetch: f, now: NOW });
  assert.deepEqual([s1.ok, s1.failed, s1.auto, applied, state[A].shoot_at], [1, 0, { planned: 1, applied: 0, held: 0 }, [true], null]);
  const s2 = await runGoogle({ db: { ...broken, dismissed: boom }, fetch: f, now: NOW });
  assert.deepEqual([s2.ok, s2.failed, s2.auto], [1, 0, undefined], 'a failed "לא קשור" look-up skips the automatic step only');
  const s3 = await runGoogle({ db: { ...broken, shootClients: boom }, fetch: f, now: NOW });
  assert.deepEqual([s3.ok, s3.failed, s3.auto], [1, 0, { error: true }]);
});

// The automatic shoot day is the new system's (docs/ops.md, section 167): off on the server until NEW_FOR_ALL.
test('runGoogle: no shoot day is set by itself while the new system is the owner\'s only', async () => {
  const id = '0b5e8f3c-1a2b-4c3d-8e9f-0123456789ab';
  const feed = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:own', 'DTSTART:20261024T070000Z', 'DTEND:20261024T100000Z', 'SUMMARY:יום צילום',
    `DESCRIPTION:כרטיס הלקוח: https://app.example/client.html?id=${id}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const asked = [];
  const db = {
    feeds: async () => [{ email: 'irit@astrateg.test', url: URL_OK }],
    clients: async () => [{ id, name: 'נועה', business: 'סטודיו נועה' }],
    apply: async () => {},
    dismissed: async () => { asked.push('dismissed'); return []; },
    shootClients: async () => { asked.push('shootClients'); return []; },
    shootChecks: async () => ({}),
    setShoot: async () => { asked.push('setShoot'); return true; },
    held: async () => { asked.push('held'); },
  };
  const stats = await runGoogle({ db, fetch: fetchOf({ [URL_OK]: { body: feed } }), now: NOW });
  assert.equal(NEW_FOR_ALL, false);
  assert.equal(stats.auto, undefined);
  assert.deepEqual(asked, []);
  assert.equal(stats.ok, 1, 'the calendar itself is still read');
});
