// "צפייה בתור" (app/view-as.js, app/view-as-ui.js, the guard in app/supa.js; docs/ops.md, section 167).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { writeOf, READ_RPCS, READ_FUNCTIONS, viewChoices, mayViewAs, refusal, refusedText, viewingAs, startViewAs, stopViewAs, VIEW_AS_KEY } from '../app/view-as.js';
import { PEOPLE } from '../app/protocol.js';

const ROOT = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const B = 'https://x.supabase.co';
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('what is a write: tables, functions, storage, the password; reads pass', () => {
  assert.equal(writeOf(B, `${B}/rest/v1/clients?select=*`, 'GET'), null);
  assert.equal(writeOf(B, `${B}/rest/v1/clients?select=*`, 'HEAD'), null);
  assert.equal(writeOf(B, `${B}/rest/v1/protocol_checks`, 'POST'), 'protocol_checks');
  assert.equal(writeOf(B, `${B}/rest/v1/clients?id=eq.1`, 'PATCH'), 'clients');
  assert.equal(writeOf(B, `${B}/rest/v1/client_tasks?id=eq.1`, 'DELETE'), 'client_tasks');
  assert.equal(writeOf(B, `${B}/rest/v1/process_marks`, 'PUT'), 'process_marks');
  assert.equal(writeOf(B, `${B}/rest/v1/rpc/is_staff`, 'POST'), null);
  assert.equal(writeOf(B, `${B}/rest/v1/rpc/protocol_checks_compact`, 'POST'), null);
  assert.equal(writeOf(B, `${B}/rest/v1/rpc/reminders_mark_read`, 'POST'), 'rpc/reminders_mark_read');
  assert.equal(writeOf(B, `${B}/rest/v1/rpc/push_subscribe`, 'POST'), 'rpc/push_subscribe');
  assert.equal(writeOf(B, `${B}/rest/v1/rpc/anything_new`, 'POST'), 'rpc/anything_new', 'an unknown function is a write');
  assert.equal(writeOf(B, `${B}/functions/v1/reminders`, 'POST'), 'functions/reminders');
  assert.equal(writeOf(B, `${B}/functions/v1/create-quote`, 'POST'), 'functions/create-quote');
  assert.equal(writeOf(B, `${B}/functions/v1/ask`, 'POST'), 'functions/ask');
  assert.equal(writeOf(B, `${B}/functions/v1/drive`, 'POST'), null);
  assert.equal(writeOf(B, `${B}/storage/v1/object/files/a.png`, 'POST'), 'storage');
  assert.equal(writeOf(B, `${B}/storage/v1/object/sign/files/a.png`, 'POST'), null);
  assert.equal(writeOf(B, `${B}/auth/v1/token?grant_type=refresh_token`, 'POST'), null, 'the session renews');
  assert.equal(writeOf(B, `${B}/auth/v1/logout`, 'POST'), null);
  assert.equal(writeOf(B, `${B}/auth/v1/user`, 'PUT'), 'auth/user', 'no new password');
  assert.equal(writeOf(B, 'https://elsewhere.example/x', 'POST'), null, 'not the project');
});

test('the reading functions are all `stable` in the migrations, and none writes', () => {
  const dir = new URL('supabase/migrations/', ROOT);
  const sql = readdirSync(dir).sort().map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const name of READ_RPCS) {
    const defs = [...sql.matchAll(new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${name}\\s*\\(([\\s\\S]*?)\\bas\\s+\\$`, 'gi'))];
    assert.ok(defs.length, `${name} defined`);
    assert.match(defs.at(-1)[1], /\b(stable|immutable)\b/i, `${name} is stable`);
  }
  assert.deepEqual([...READ_FUNCTIONS].sort(), ['client-media', 'drive']);
});

test('who can be chosen: the staff, one each, not who left, not "the assigned editor"', () => {
  const rows = [
    { email: 'Irit@x.test', person: 'irit' }, { email: 'irit2@x.test', person: 'irit' }, { email: 'o@x.test', person: null },
    { email: 'n@x.test', person: 'noam' }, { email: 'e@x.test', person: 'editor' }, { email: 's@x.test', person: 'semion' }, { email: 'y@x.test', person: 'yariv' },
  ];
  assert.deepEqual(viewChoices(rows, PEOPLE), [
    { person: 'irit', name: 'עירית', email: 'irit@x.test' },
    { person: 'yariv', name: 'יריב', email: 'y@x.test' },
  ]);
});

test('only an owner of NEW_FIRST may view as others', async () => {
  const first = [createHash('sha256').update('boss@x.test').digest('hex')];
  const owner = { me: null, scope: 'office', error: null };
  assert.equal(await mayViewAs(owner, 'boss@x.test', { first, storage: store() }), true);
  assert.equal(await mayViewAs(owner, 'other-owner@x.test', { first, storage: store() }), false, 'the other owner');
  assert.equal(await mayViewAs({ me: 'irit', scope: 'office' }, 'boss@x.test', { first, storage: store() }), false, 'not an owner account');
  assert.equal(await mayViewAs({ me: null, scope: 'office', error: new Error('x') }, 'boss@x.test', { first, storage: store() }), false);
  assert.equal(await mayViewAs({ me: 'irit', scope: 'office' }, 'irit@x.test', { first, storage: store({ 'astrateg.ns.force': 'new' }) }), false, 'a device choice is still an owner only');
  assert.equal(await mayViewAs(owner, 'x@x.test', { first, storage: store({ 'astrateg.ns.force': 'new' }) }), true, 'the tests');
});

test('the refusal reads as PostgREST\'s, with the words of the band', async () => {
  const r = refusal('עירית');
  assert.equal(r.status, 403);
  const body = await r.json();
  assert.equal(body.code, 'view_as');
  assert.equal(body.message, 'צפייה בתור עירית - אי אפשר לסמן או לשנות');
  assert.equal(refusedText('יריב'), 'צפייה בתור יריב - אי אפשר לסמן או לשנות');
});

test('kept for the tab, and only in the new system', () => {
  const s = store();
  startViewAs({ person: 'irit', email: 'Irit@x.test', name: 'עירית', uid: 'u1' }, s);
  assert.deepEqual(JSON.parse(s.getItem(VIEW_AS_KEY)), { person: 'irit', email: 'irit@x.test', name: 'עירית', uid: 'u1' });
  assert.equal(viewingAs(s), null, 'no page of the new system here (node): nothing');
  stopViewAs(s);
  assert.equal(s.getItem(VIEW_AS_KEY), null);
});

test('the data layer stops writes before they leave, and tells the pages the viewed address', () => {
  const supa = read('app/supa.js').replace(/\r\n/g, '\n');
  const at = supa.indexOf('async function countedFetch(input, init) {');
  const guard = supa.indexOf('const writes = as ? writeOf(SUPABASE_URL, urlOf(input), method) : null;', at);
  const send = supa.indexOf('const res = await plainFetch(input, init, method);', at);
  assert.ok(at > 0 && guard > at && guard < send, 'the guard comes before the request');
  assert.match(supa, /if \(as && as\.uid === session\.user\.id\) return \{ email: as\.email, isStaff: true, viewAs: as \};/);
  assert.match(supa, /const gone = \['astrateg\.shell', VIEW_AS_KEY\];/, 'signing out forgets it');
  // Only the new system has it: the live copy of supa.js is the live site's.
  assert.doesNotMatch(read('app/live/supa.js'), /view-as/);
  assert.match(read('app/shell.js'), /import\('\.\/view-as-ui\.js'\)\.then\(\(m\) => m\.mountViewAs\(\)\)/);
});
