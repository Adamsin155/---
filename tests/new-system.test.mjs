// The new system first for the owner (app/new-system.js, app/boot.js, scripts/live-snapshot.mjs;
// docs/ops.md, section 167).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { NEW_FOR_ALL, NEW_FIRST, newFirst, systemHere, keptUserId, isNewSystem } from '../app/new-system.js';
import { check as checkLive, pristine, liveSource, readRef } from '../scripts/live-snapshot.mjs';
import { sourceOf, ENTRIES } from '../scripts/sync-functions.mjs';
import { bootEntries } from '../scripts/build-pages.mjs';

const ROOT = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const session = (id) => ({ 'sb-x-auth-token': JSON.stringify({ access_token: 't', user: { id, email: 'x@astrateg.test' } }) });

test('the switch is off: one owner, nobody else, the server live', () => {
  assert.equal(NEW_FOR_ALL, false);
  assert.equal(NEW_FIRST.length, 1);
  assert.match(NEW_FIRST[0], /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'an account id, no address');
  assert.equal(isNewSystem(), false, 'no page: the server');
  assert.equal(isNewSystem({ me: null, scope: 'office' }), false);
});

test('who opens the new system: the account id of NEW_FIRST only, or the device choice', async () => {
  const first = ['00000000-0000-4000-8000-00000000b055'];
  assert.equal(newFirst(first[0], { first }), true);
  assert.equal(newFirst('00000000-0000-4000-8000-0000000001a1', { first }), false);
  assert.equal(newFirst(null, { first }), false);
  assert.equal(newFirst('', { first }), false);
  assert.equal(newFirst('00000000-0000-4000-8000-0000000001a1', { first, all: true }), true, 'open to all');
  assert.equal(await systemHere({ storage: store(session(first[0])), first }), 'new');
  assert.equal(await systemHere({ storage: store(session('00000000-0000-4000-8000-0000000001a1')), first }), 'live');
  assert.equal(await systemHere({ storage: store({}), first }), 'live', 'nobody signed in');
  assert.equal(await systemHere({ storage: store({ ...session('00000000-0000-4000-8000-0000000001a1'), 'astrateg.ns.force': 'new' }), first }), 'new');
  assert.equal(await systemHere({ storage: store({ ...session(first[0]), 'astrateg.ns.force': 'live' }), first }), 'live');
  assert.equal(keptUserId(store(session('u-1'))), 'u-1');
  assert.equal(keptUserId(store({ 'sb-x-auth-token': 'not json' })), null);
});

test('no address and no hash of one in the switch (the repo is public)', () => {
  const src = read('app/new-system.js');
  assert.doesNotMatch(src, /@|[0-9a-f]{64}|sha-?256|subtle\.digest/i);
});

test('every page opens through app/boot.js with its own module', () => {
  const pages = readdirSync(new URL('.', ROOT)).filter((f) => f.endsWith('.html'));
  let n = 0;
  for (const f of pages) {
    const html = read(f);
    const tags = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*>/g)].map((m) => m[0]);
    for (const t of tags) {
      assert.match(t, /src="app\/boot\.js" data-entry="[a-z0-9-]+\.js"/, `${f}: ${t}`);
      const entry = /data-entry="([^"]+)"/.exec(t)[1];
      assert.ok(readdirSync(new URL('app/', ROOT)).includes(entry), `${f}: app/${entry}`);
      n += 1;
    }
  }
  assert.ok(n >= 30, `${n} pages`);
  const boot = read('app/boot.js');
  assert.match(boot, /import\(`\.\/live\/\$\{entry\}`\)/);
  assert.doesNotMatch(boot, /^await /m, 'no top-level await (older Safari)');
});

test('app/live is the live ref exactly (reversible), and complete for the pages and the functions', () => {
  const { problems, copies } = checkLive();
  assert.deepEqual(problems, []);
  assert.ok(copies.size > 100);
  const ref = readRef();
  assert.equal(ref.ref, 'origin/fix/hide-late');
  // The live copies never reach the new system's own modules.
  for (const [rel, src] of copies) {
    assert.doesNotMatch(src, /from '\.\.\/(process-table|process-settings|morning-digest|view-as|new-system)/, rel);
  }
});

test('live copies: the rewrite is reversed exactly', () => {
  const src = "import { a } from './a.js';\nimport { b } from './b.js';\nconst u = new URL('../sw.js', import.meta.url);\nconst c = new URL('./styles/x.css', import.meta.url);\nconst d = import('./a.js');\n";
  const live = liveSource(src, (spec) => spec === './a.js');
  assert.equal(live, "import { a } from '../a.js';\nimport { b } from './b.js';\nconst u = new URL('../../sw.js', import.meta.url);\nconst c = new URL('../styles/x.css', import.meta.url);\nconst d = import('../a.js');\n");
  assert.equal(pristine(live), src);
});

test('the functions take the live copies while the switch is off', () => {
  for (const rel of ['protocol.js', 'reminder-engine.js', 'reminder-rules.js', 'protocol-logic.js']) {
    const live = read(`app/live/${rel}`);
    assert.equal(sourceOf(rel), pristine(live), rel);
    assert.equal(read(`supabase/functions/_shared/app/${rel}`).split('\n').slice(1).join('\n'), pristine(live), `_shared/app/${rel}`);
  }
  assert.ok(ENTRIES.includes('new-system.js'));
  // Their new parts wait for NEW_FOR_ALL.
  assert.match(read('supabase/functions/reminders/index.ts'), /NEW_FOR_ALL \? await admin\.rpc\('content_months_kinds'/);
  assert.match(read('supabase/functions/reminders/index.ts'), /loadCalendarShootAuto\(now: Date\): Promise<Row\[\]> \{\r?\n  if \(!NEW_FOR_ALL\) return \[\];/);
  assert.match(read('supabase/functions/calendar/google.js'), /auto = NEW_FOR_ALL/);
  assert.match(read('supabase/functions/mcp/handler.js'), /const processOn = deps\.newSystem \?\? NEW_FOR_ALL;/);
});

test('the publish preloads the live page', () => {
  const files = new Map([['app/live/clients.js', 1], ['app/clients.js', 1], ['app/owner.js', 1]]);
  assert.deepEqual(bootEntries('<script type="module" src="app/boot.js" data-entry="clients.js">', 'app/boot.js', files), ['app/boot.js', 'app/live/clients.js']);
  assert.deepEqual(bootEntries('<script type="module" src="app/boot.js" data-entry="owner.js">', 'app/boot.js', files), ['app/boot.js', 'app/owner.js']);
  assert.deepEqual(bootEntries('<script type="module" src="app/x.js">', 'app/x.js', files), ['app/x.js']);
});

test('what only the new system shows is hidden on the live one', () => {
  assert.match(read('app/styles/tokens.css'), /html:not\(\.ns-on\) \.ns-only \{ display: none !important; \}/);
  // owner.html: the new tabs are there and hidden; the live owner.js never opens them.
  const owner = read('owner.html');
  assert.match(owner, /id="tab-process"[^>]*hidden/);
  assert.match(owner, /id="tab-settings"[^>]*hidden/);
  assert.doesNotMatch(read('app/live/owner.js'), /tab-process|tab-settings/);
});

test('a page only the new system has is marked data-new-only, and the live system is sent away from it', () => {
  const live = new Set(readdirSync(new URL('app/live/', ROOT)));
  const ref = readRef();
  for (const f of readdirSync(new URL('.', ROOT)).filter((n) => n.endsWith('.html'))) {
    for (const t of [...read(f).matchAll(/<script\b[^>]*\btype="module"[^>]*>/g)].map((m) => m[0])) {
      const entry = /data-entry="([^"]+)"/.exec(t)?.[1];
      if (!entry || !/\bdata-new-only\b/.test(t)) continue;
      assert.ok(!live.has(entry), `${f}: no live copy of ${entry}`);
    }
  }
  assert.match(read('my-table.html'), /src="app\/boot\.js" data-entry="my-table\.js" data-new-only/);
  assert.match(read('app/boot.js'), /data-new-only[\s\S]*location\.replace\('clients\.html'\)/);
  assert.ok(ref.sha);
});
