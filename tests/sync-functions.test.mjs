// The edge functions deploy with their own copy of app/ (supabase/functions/_shared/app/).
// These tests fail when that copy drifts from app/, so the server never prices differently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_DIR, OUT_DIR, MARK, header, modules, importsOf, check, sync, FUNCTIONS as FUNCTION_NAMES, deployFiles, sourceOf,
} from '../scripts/sync-functions.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FUNCTIONS = join(ROOT, 'supabase/functions');

test('shared copy covers pricing.js, the reminder engine and everything they import', () => {
  assert.deepEqual(modules({ entries: ['pricing.js'] }), ['catalog.js', 'contract-text.js', 'legal.js', 'pricing.js']);
  assert.deepEqual(modules(), [
    'access-logic.js', 'access-nudge.js', 'approvals-logic.js', 'ask-guide.js', 'ask-logic.js', 'availability-logic.js', 'calendar-feed.js', 'catalog.js', 'characterization.js', 'client-waits.js', 'clocks.js', 'content-month-logic.js', 'contract-ai-logic.js', 'contract-end.js', 'contract-file.js', 'contract-read-logic.js', 'contract-summary.js', 'contract-text.js', 'day-summary.js', 'deal-logic.js', 'drive-auto-logic.js', 'drive-autolink-logic.js', 'drive-class.js', 'drive-guard-logic.js', 'drive-links.js', 'edit-count.js', 'edit-sent-logic.js', 'editor-auto.js', 'fast-ladder.js', 'files-logic.js', 'gantt-auto.js', 'gantt-logic.js', 'gantt-template.js', 'gcal-logic.js', 'gfx-auto-logic.js', 'handoffs.js', 'health.js', 'holidays.js', 'ics.js', 'late-chain.js', 'late-off.js', 'legal.js', 'makeup-logic.js', 'manager-rules.js', 'manager-table.js', 'mark-guard-rules.js', 'mcp-draft.js', 'mcp-logic.js', 'messages-logic.js', 'metricool-logic.js', 'monthly-rounds.js', 'monthly-shoot.js', 'new-system.js', 'office-marks.js', 'package-parts.js', 'pricing.js',
    'process-rules.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'push-config.js', 'qa-logic.js', 'quote-doc.js', 'reminder-engine.js', 'reminder-rules.js',
    'shell-rules.js', 'shoot-crew.js', 'shoot-from-calendar.js', 'shoot-plan.js', 'shoot-prep.js', 'shoot-table.js', 'side-doc.js', 'staff-notes-logic.js', 'staff-tasks-logic.js', 'status-rules.js', 'team-rules.js', 'tracking-fix-logic.js', 'tracking-logic.js', 'tz.js', 'unsigned-logic.js', 'wa-logic.js', 'wa-templates.js', 'year-logic.js', 'year-rules.js',
  ]);
});

test('every shared copy equals its app/ source under the generated header', () => {
  for (const rel of modules()) {
    const copy = readFileSync(join(OUT_DIR, rel), 'utf8');
    assert.ok(copy.startsWith(MARK), `${rel} lacks the generated header`);
    // While the new system is the owner's only, the live copy (app/live, docs/ops.md section 167).
    assert.equal(copy, header(rel) + sourceOf(rel),
      `supabase/functions/_shared/app/${rel} is stale: run node scripts/sync-functions.mjs`);
  }
  assert.deepEqual(check(), { missing: [], stale: [], extra: [] });
});

// Every relative import of a function's files stays inside supabase/functions/
// and reaches app/ only through the shared copy.
function localImports(fn, file, seen = new Set()) {
  const path = join(FUNCTIONS, fn, file);
  for (const spec of importsOf(readFileSync(path, 'utf8'))) {
    assert.ok(!/githubusercontent|github\.com/.test(spec), `remote import ${spec}`);
    if (!spec.startsWith('.')) continue;
    const target = resolve(dirname(path), spec);
    assert.ok(target.startsWith(FUNCTIONS + sep), `${spec} leaves supabase/functions/`);
    assert.ok(existsSync(target), `${spec} does not exist`);
    seen.add(target.slice(FUNCTIONS.length + 1).split(sep).join('/'));
  }
  return seen;
}

test('create-quote imports only the shared copy, never the repository', () => {
  assert.ok(importsOf(readFileSync(join(FUNCTIONS, 'create-quote/index.ts'), 'utf8')).includes('../_shared/app/pricing.js'));
  assert.deepEqual([...localImports('create-quote', 'index.ts')].filter((f) => !f.startsWith('_shared/app/')).sort(), ['_shared/oauth-token.js', 'create-quote/http.js']);
  assert.deepEqual([...localImports('create-quote', 'http.js')], []);
});

test('contract-ai imports only its handler and the shared copy; the key never leaves the environment', () => {
  const files = new Set(['index.ts', 'handler.js'].flatMap((f) => [...localImports('contract-ai', f)]));
  assert.deepEqual([...files].filter((f) => !f.startsWith('_shared/app/')).sort(), ['_shared/oauth-token.js', 'contract-ai/handler.js']);
  for (const f of files) if (f.startsWith('_shared/app/')) assert.ok(modules().includes(f.slice('_shared/app/'.length)), f);
  const src = readFileSync(join(FUNCTIONS, 'contract-ai/index.ts'), 'utf8') + readFileSync(join(FUNCTIONS, 'contract-ai/handler.js'), 'utf8');
  // The SDK pinned to an exact release; the key read once, never logged or answered.
  assert.match(src, /from 'npm:@anthropic-ai\/sdk@\d+\.\d+\.\d+'/);
  assert.equal(src.match(/ANTHROPIC_API_KEY'\)/g).length, 1);
  assert.doesNotMatch(src, /log\([^)]*apiKey/);
  assert.doesNotMatch(src, /json\([^)]*apiKey/);
  // The gateway checks the caller's token too (verify_jwt stays on, as create-quote).
  assert.doesNotMatch(readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8'), /\[functions\.contract-ai\]/);
});

test('the reminders function imports only its own files and the shared copy', () => {
  const files = new Set(['index.ts', 'tick.js', 'webpush.js', 'http.js', 'wa-server.ts', 'whatsapp.js', 'wa-poll.js'].flatMap((f) => [...localImports('reminders', f)]));
  assert.deepEqual([...files].filter((f) => !f.startsWith('_shared/app/')).sort(), [
    '_shared/oauth-token.js', '_shared/wa-graph.js', '_shared/wa-jako-reply.js', '_shared/wa-jako.js', 'reminders/http.js', 'reminders/tick.js', 'reminders/wa-poll.js', 'reminders/wa-server.ts', 'reminders/webpush.js', 'reminders/whatsapp.js',
  ]);
  for (const f of files) if (f.startsWith('_shared/app/')) assert.ok(modules().includes(f.slice('_shared/app/'.length)), f);
});

test('the whatsapp-webhook function imports only its own files and the shared copies', () => {
  const files = new Set(['index.ts', 'webhook.js', 'jako-hook.js'].flatMap((f) => [...localImports('whatsapp-webhook', f)]));
  assert.deepEqual([...files].filter((f) => !f.startsWith('_shared/app/')).sort(), ['_shared/wa-graph.js', '_shared/wa-jako-reply.js', '_shared/wa-jako.js', 'whatsapp-webhook/jako-hook.js', 'whatsapp-webhook/webhook.js']);
  for (const f of files) if (f.startsWith('_shared/app/')) assert.ok(modules().includes(f.slice('_shared/app/'.length)), f);
});

test('the calendar function imports only its own reader of Google calendars and the shared copy', () => {
  const files = new Set(['index.ts', 'google.js'].flatMap((f) => [...localImports('calendar', f)]));
  assert.deepEqual([...files].sort(), ['_shared/app/calendar-feed.js', '_shared/app/gcal-logic.js', '_shared/app/ics.js', '_shared/app/new-system.js', '_shared/app/shoot-from-calendar.js', 'calendar/google.js']);
  for (const f of files) if (f.startsWith('_shared/')) assert.ok(modules().includes(f.slice('_shared/app/'.length)), f);
  const config = readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8');
  assert.match(config, /\[functions\.calendar\]\s*\nverify_jwt = false/);
});

// What each function deploys (supabase functions deploy <name> uploads these; docs/ops.md).
const APP = (...xs) => xs.map((x) => `_shared/app/${x}`);
const DEPLOY = {
  // "שאלו את המערכת" (docs/ops.md, section 74): who asks, the protocol's names, a monthly client's
  // videos; the Drive listing and the sites it answers, hand-written in _shared/.
  ask: [
    '_shared/oauth-token.js',
    ...APP('access-logic.js', 'access-nudge.js', 'ask-guide.js', 'ask-logic.js', 'catalog.js', 'characterization.js', 'contract-summary.js', 'edit-count.js', 'health.js', 'holidays.js', 'contract-text.js', 'legal.js', 'manager-rules.js', 'messages-logic.js', 'office-marks.js', 'pricing.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'quote-doc.js', 'shell-rules.js', 'shoot-prep.js', 'team-rules.js', 'tz.js', 'drive-class.js', 'manager-table.js', 'package-parts.js', 'shoot-table.js', 'tracking-fix-logic.js', 'tracking-logic.js', 'late-off.js'),
    '_shared/cors.js',
    '_shared/drive.js',
    'ask/handler.js',
    'ask/index.ts',
    'ask/tools.js',
  ],
  // Claude accounts of the owners, Lior and Ofir (docs/ops.md, section 84): ask's tools and walls, imported;
  // and the owner's write tools (section 116) with the card's own rules; the content Gantt's tools (section 156).
  mcp: [
    '_shared/oauth-token.js',
    ...APP('access-logic.js', 'access-nudge.js', 'ask-guide.js', 'ask-logic.js', 'availability-logic.js', 'catalog.js', 'characterization.js', 'contract-ai-logic.js', 'contract-summary.js', 'edit-count.js', 'edit-sent-logic.js', 'fast-ladder.js', 'gantt-template.js', 'gfx-auto-logic.js', 'health.js', 'holidays.js', 'contract-text.js', 'legal.js', 'manager-rules.js', 'mark-guard-rules.js', 'mcp-draft.js', 'mcp-logic.js', 'messages-logic.js', 'office-marks.js', 'pricing.js', 'process-rules.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'qa-logic.js', 'quote-doc.js', 'shell-rules.js', 'shoot-crew.js', 'shoot-prep.js', 'staff-tasks-logic.js', 'team-rules.js', 'tz.js', 'year-logic.js', 'drive-class.js', 'drive-guard-logic.js', 'package-parts.js', 'gantt-logic.js', 'drive-links.js', 'files-logic.js', 'side-doc.js', 'manager-table.js', 'shoot-table.js', 'tracking-fix-logic.js', 'tracking-logic.js', 'late-off.js', 'new-system.js'),
    '_shared/cors.js',
    '_shared/drive.js',
    'ask/handler.js',
    'ask/tools.js',
    'mcp/handler.js',
    'mcp/index.ts',
    'mcp/process-tools.js',
    'mcp/write-tools.js',
  ],
  // "משיכת קישורים מהדרייב" in the Gantt: the client's Drive folder, names and links only.
  drive: [
    '_shared/oauth-token.js',
    ...APP('drive-class.js'),
    '_shared/cors.js',
    '_shared/drive.js',
    'drive/handler.js',
    'drive/index.ts',
  ],
  calendar: [
    ...APP('calendar-feed.js', 'catalog.js', 'gcal-logic.js', 'holidays.js', 'ics.js', 'metricool-logic.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'shoot-from-calendar.js', 'shoot-plan.js', 'tz.js', 'late-off.js', 'new-system.js'),
    'calendar/google.js',
    'calendar/index.ts',
  ],
  'client-media': [
    ...APP('files-logic.js'),
    'client-media/index.ts',
    'client-media/media.js',
  ],
  // "הכנת חוזה עם AI" (docs/ops.md, section 68): the prompt and the check of the answer, from app/.
  'contract-ai': [
    '_shared/oauth-token.js',
    ...APP('catalog.js', 'contract-ai-logic.js', 'contract-file.js', 'contract-read-logic.js', 'contract-text.js', 'legal.js', 'pricing.js', 'quote-doc.js', 'side-doc.js'),
    'contract-ai/handler.js',
    'contract-ai/index.ts',
  ],
  'create-quote': [
    '_shared/oauth-token.js',
    ...APP('catalog.js', 'contract-text.js', 'legal.js', 'pricing.js'),
    'create-quote/http.js',
    'create-quote/index.ts',
  ],
  'drive-scan': [
    ...APP('access-logic.js', 'access-nudge.js', 'catalog.js', 'characterization.js', 'drive-auto-logic.js', 'drive-class.js', 'drive-guard-logic.js', 'drive-links.js', 'edit-count.js', 'files-logic.js', 'gantt-logic.js', 'gantt-template.js', 'gfx-auto-logic.js', 'holidays.js', 'contract-text.js', 'legal.js', 'messages-logic.js', 'office-marks.js', 'package-parts.js', 'pricing.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'quote-doc.js', 'tz.js', 'year-logic.js', 'late-off.js'),
    '_shared/drive.js',
    'drive-scan/index.ts',
    'drive-scan/scan.js',
  ],
  // The clients' Drive folders found by themselves (docs/ops.md, section 143): the Drive robot, the logic.
  'drive-link': [
    ...APP('drive-autolink-logic.js', 'drive-class.js'),
    '_shared/drive.js',
    'drive-link/index.ts',
    'drive-link/run.js',
  ],
  // Graphics tasks that close by themselves (docs/ops.md, section 138): the rules, the Drive robot, and
  // contract-ai's reading of Claude's answer.
  'gfx-auto': [
    '_shared/oauth-token.js',
    ...APP('catalog.js', 'contract-ai-logic.js', 'contract-file.js', 'contract-read-logic.js', 'gfx-auto-logic.js', 'contract-text.js', 'legal.js', 'pricing.js', 'protocol.js', 'tz.js', 'drive-class.js', 'quote-doc.js', 'side-doc.js'),
    '_shared/drive.js',
    'contract-ai/handler.js',
    'gfx-auto/index.ts',
    'gfx-auto/run.js',
  ],
  metricool: [
    '_shared/oauth-token.js',
    ...APP('metricool-logic.js', 'tz.js'),
    'metricool/index.ts',
    'metricool/sync.js',
  ],
  reminders: [
    '_shared/oauth-token.js',
    ...APP('access-logic.js', 'access-nudge.js', 'approvals-logic.js', 'availability-logic.js', 'catalog.js', 'characterization.js', 'client-waits.js', 'clocks.js', 'contract-end.js', 'day-summary.js', 'deal-logic.js', 'edit-count.js', 'editor-auto.js', 'fast-ladder.js', 'gantt-auto.js', 'gantt-template.js', 'gfx-auto-logic.js', 'handoffs.js', 'holidays.js', 'late-chain.js', 'contract-text.js', 'legal.js', 'messages-logic.js', 'monthly-rounds.js', 'monthly-shoot.js', 'office-marks.js', 'pricing.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'push-config.js', 'qa-logic.js', 'quote-doc.js', 'reminder-engine.js', 'reminder-rules.js', 'shoot-plan.js', 'shoot-prep.js', 'staff-notes-logic.js', 'staff-tasks-logic.js', 'status-rules.js', 'tz.js', 'unsigned-logic.js', 'wa-logic.js', 'wa-templates.js', 'year-logic.js', 'year-rules.js', 'makeup-logic.js', 'drive-autolink-logic.js', 'content-month-logic.js', 'late-off.js', 'new-system.js'),
    '_shared/wa-graph.js',
    '_shared/wa-jako-reply.js',
    '_shared/wa-jako.js',
    'reminders/http.js',
    'reminders/index.ts',
    'reminders/tick.js',
    'reminders/wa-poll.js',
    'reminders/wa-server.ts',
    'reminders/webpush.js',
    'reminders/whatsapp.js',
  ],
  // The sales CRM's videos (docs/ops.md, "סרטונים לדוגמה"): server to server, the Drive robot only.
  'sales-samples': [
    ...APP('drive-class.js'),
    '_shared/drive.js',
    'sales-samples/handler.js',
    'sales-samples/index.ts',
  ],
  'staff-admin': [
    '_shared/oauth-token.js',
    'staff-admin/index.ts',
    'staff-admin/rules.js',
  ],
  'whatsapp-webhook': [
    ...APP('qa-logic.js', 'edit-count.js', 'access-logic.js', 'access-nudge.js', 'approvals-logic.js', 'availability-logic.js', 'catalog.js', 'characterization.js', 'client-waits.js', 'clocks.js', 'contract-end.js', 'day-summary.js', 'deal-logic.js', 'fast-ladder.js', 'gfx-auto-logic.js', 'handoffs.js', 'holidays.js', 'late-chain.js', 'contract-text.js', 'legal.js', 'messages-logic.js', 'monthly-shoot.js', 'office-marks.js', 'pricing.js', 'production.js', 'protocol-logic.js', 'protocol-versions.js', 'protocol.js', 'quote-doc.js', 'reminder-rules.js', 'shoot-plan.js', 'shoot-prep.js', 'staff-notes-logic.js', 'staff-tasks-logic.js', 'status-rules.js', 'tz.js', 'unsigned-logic.js', 'wa-logic.js', 'wa-templates.js', 'year-logic.js', 'year-rules.js', 'makeup-logic.js', 'drive-autolink-logic.js', 'content-month-logic.js', 'late-off.js'),
    '_shared/wa-graph.js',
    '_shared/wa-jako-reply.js',
    '_shared/wa-jako.js',
    'whatsapp-webhook/index.ts',
    'whatsapp-webhook/jako-hook.js',
    'whatsapp-webhook/webhook.js',
  ],
};
test('every function, and every file it deploys (the shared copies it reaches are all generated)', () => {
  const dirs = readdirSync(FUNCTIONS, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '_shared').map((e) => e.name).sort();
  assert.deepEqual(FUNCTION_NAMES, dirs);
  assert.deepEqual(Object.keys(DEPLOY).sort(), dirs);
  const reached = new Set();
  for (const fn of FUNCTION_NAMES) {
    const files = deployFiles(fn);
    assert.deepEqual(files, [...DEPLOY[fn]].sort(), fn);
    for (const f of files) if (f.startsWith('_shared/app/')) reached.add(f.slice('_shared/app/'.length));
  }
  // The copies are exactly what the functions reach: nothing generated for nobody.
  for (const rel of reached) assert.ok(modules().includes(rel), rel);
  for (const rel of modules()) assert.ok(reached.has(rel), `${rel} is copied but no function reaches it`);
  // The hand-written shared files are not in the generated folder.
  for (const f of ['_shared/wa-graph.js', '_shared/wa-jako.js', '_shared/wa-jako-reply.js', '_shared/drive.js', '_shared/cors.js', '_shared/oauth-token.js']) assert.ok(!readFileSync(join(FUNCTIONS, f), 'utf8').startsWith(MARK), f);
});

test('verify_jwt: off for the functions that check their caller themselves', () => {
  const config = readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8');
  const off = [...config.matchAll(/\[functions\.([a-z-]+)\]\s*\nverify_jwt = false/g)].map((m) => m[1]).sort();
  assert.deepEqual(off, ['calendar', 'client-media', 'drive-link', 'drive-scan', 'gfx-auto', 'mcp', 'metricool', 'reminders', 'sales-samples', 'staff-admin', 'whatsapp-webhook']);
});

test('the shared pricing engine computes the same quote as app/', async () => {
  const app = await import('../app/pricing.js');
  const shared = await import('../supabase/functions/_shared/app/pricing.js');
  const sel = {
    ...app.emptySelection(),
    docType: 'agreement', tier: 'social-tv', influencer: 'natali',
    paid: ['photographer', 'natali-reel'],
  };
  const client = { name: 'לקוח בדיקה', company: 'חברה' };
  app.validateSelection(sel);
  shared.validateSelection(sel);
  assert.deepEqual(shared.buildQuoteModel(sel, client), app.buildQuoteModel(sel, client));
  assert.throws(() => shared.validateSelection({ ...sel, tier: 'nope' }));
});

test('--check logic reports stale, missing and extra copies; sync repairs them', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sync-fn-'));
  try {
    const appDir = join(tmp, 'app');
    const outDir = join(tmp, 'out');
    for (const rel of ['pricing.js', 'catalog.js', 'legal.js', 'contract-text.js']) cpSync(join(APP_DIR, rel), join(appDir, rel));
    const opts = { appDir, outDir, entries: ['pricing.js'] };
    assert.deepEqual(check(opts).missing, ['catalog.js', 'contract-text.js', 'legal.js', 'pricing.js']);
    sync(opts);
    assert.deepEqual(check(opts), { missing: [], stale: [], extra: [] });

    writeFileSync(join(appDir, 'catalog.js'), `${readFileSync(join(appDir, 'catalog.js'), 'utf8')}\n// changed\n`);
    writeFileSync(join(outDir, 'old.js'), `${header('old.js')}export const x = 1;\n`);
    assert.deepEqual(check(opts), { missing: [], stale: ['catalog.js'], extra: ['old.js'] });
    assert.deepEqual(sync(opts).removed, ['old.js']);
    assert.deepEqual(check(opts), { missing: [], stale: [], extra: [] });
    assert.deepEqual(readdirSync(outDir).sort(), ['catalog.js', 'contract-text.js', 'legal.js', 'pricing.js']);

    writeFileSync(join(outDir, 'notes.js'), '// hand written\n');
    assert.throws(() => sync(opts), /not generated/);
    assert.ok(existsSync(join(outDir, 'notes.js')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('imports are followed into sub-folders and must stay inside app/', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sync-fn-'));
  try {
    const appDir = join(tmp, 'app');
    const write = (rel, src) => {
      mkdirSync(join(appDir, dirname(rel)), { recursive: true });
      writeFileSync(join(appDir, rel), src);
    };
    write('a.js', "import {\n  b,\n} from './lib/b.js';\nexport * from \"./c.js\";\nconst d = () => import('./d.js');\n// import x from './not-a-file.js' is a comment\n");
    write('lib/b.js', "import { c } from '../c.js';\nexport const b = c;\n");
    write('c.js', 'export const c = 1;\n');
    write('d.js', "import 'npm:left-alone';\nexport const d = 1;\n");
    assert.deepEqual(modules({ appDir, entries: ['a.js'] }), ['a.js', 'c.js', 'd.js', 'lib/b.js']);
    write('e.js', "import { x } from '../outside.js';\n");
    assert.throws(() => modules({ appDir, entries: ['e.js'] }), /outside app/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
