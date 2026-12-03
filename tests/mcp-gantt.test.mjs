// The content Gantt from Claude, and Ilai's own writes (3.12.2026; supabase/functions/mcp/write-tools.js
// GANTT_TOOLS and ctx.person; docs/ops.md, section 156): build from the template (insert only), add rows
// "like this" (numbered after what is there), change rows (one row each, Metricool's date kept), pull the
// Drive's links (never over a link); dry_run writes nothing; every answer ends with the Gantt's link. Ilai
// marks only his own protocol items and closes only his own tasks. Invented clients only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runWrite, GANTT_NAMES, MCP_GANTT_TOOLS, ILAI_TOOL_NAMES, WRITE_GATE, guardWrite } from '../supabase/functions/mcp/write-tools.js';

const NOW = new Date('2026-12-03T08:00:00Z');
const CID = '11111111-1111-4111-8111-111111111111';
const client = () => ({
  id: CID, name: 'רון כהן', business: 'מספרת רון', address: null, package_name: 'Social', shoot_type: 'natali', characterizer: 'ofir', has_logo: true,
  editor_name: null, deal_at: '2026-11-01T08:00:00Z', char_at: '2026-11-03T08:00:00Z', shoot_at: '2026-11-20T08:00:00Z', contract_end: '2027-11-01', status: 'active', quote_id: null,
  created_at: '2026-11-01T08:00:00Z', links: { drive: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr' }, deliverables: { videos: 24, graphics: 24, shoot_days: 1 }, rounds: [],
  editor: 'nadia', editor2: null, editor_split: null, protocol_version: 14, archived_at: null, landing: false, landed_at: null, landing_slot: null,
});

// A small in-memory PostgREST-like client: the operations the tools use.
function fakeDb(db) {
  const log = [];
  let n = 0;
  const from = (table) => {
    let op = 'select'; let values = null; let opts = null; const filters = []; let orNull = null;
    const q = {
      select() { return q; }, order() { return q; }, limit() { return q; },
      insert(v, o) { op = 'insert'; values = v; opts = o; return q; },
      upsert(v, o) { op = 'insert'; values = v; opts = o; return q; },
      update(v) { op = 'update'; values = v; return q; },
      delete() { op = 'delete'; return q; },
      eq(k, v) { filters.push((r) => r[k] === v); return q; },
      is(k, v) { filters.push((r) => (r[k] ?? null) === v); return q; },
      or(expr) { orNull = expr; return q; },
      single() { return q; },
      then(res, rej) {
        try {
          const rows = db[table] || (db[table] = []);
          const hit = rows.filter((r) => filters.every((f) => f(r)) && (!orNull || !r.link));
          if (op === 'select') return res({ data: hit, error: null });
          log.push({ op, table, values });
          if (op === 'insert') {
            const list = (Array.isArray(values) ? values : [values]).map((v) => ({ id: `row-${(n += 1)}`, ...v }));
            for (const v of list) {
              if (table === 'client_gantt' && rows.some((r) => r.client_id === v.client_id && r.key === v.key)) {
                if (opts?.ignoreDuplicates) continue;
                return res({ data: null, error: { code: '23505' } });
              }
              rows.push(v);
            }
            return res({ data: list, error: null });
          }
          if (op === 'update') { for (const r of hit) Object.assign(r, values); return res({ data: hit, error: null }); }
          if (op === 'delete') { db[table] = rows.filter((r) => !hit.includes(r)); return res({ data: hit, error: null }); }
          return res({ data: null, error: null });
        } catch (e) { return rej(e); }
      },
    };
    return q;
  };
  return { from, rpc: async (fn, args) => { log.push({ op: 'rpc', fn, args }); return { data: null, error: null }; }, log };
}
const world = (extra = {}) => ({ clients: [client()], client_gantt: [], protocol_checks: [], staff_tasks: [], client_tasks: [], client_scripts: [], client_files: [], ...extra });
const ctxOf = (db, { person = null, files = [] } = {}) => {
  const raw = fakeDb(db);
  return { raw, ctx: { db: guardWrite(raw), now: () => NOW, person, drive: { list: async () => ({ files, truncated: false }) } } };
};
const call = async (ctx, name, args) => JSON.parse((await runWrite(ctx, name, args)).text);

test('the four Gantt tools are listed with their schemas, and the gate lets only the Gantt be written by them', () => {
  assert.deepEqual([...GANTT_NAMES].sort(), ['gantt_add_rows', 'gantt_build', 'gantt_pull_drive', 'gantt_update_rows']);
  for (const t of MCP_GANTT_TOOLS) { assert.equal(t.inputSchema.type, 'object'); assert.equal(t.annotations.readOnlyHint, false); assert.match(t.description, /dry_run: true/); }
  assert.deepEqual(WRITE_GATE.gantt, { insert: ['client_gantt'], update: ['client_gantt'] });
  assert.deepEqual([...ILAI_TOOL_NAMES].sort(), ['close_task', 'mark_protocol_item']);
});

test('gantt_build: the template rows that are missing, insert only; dry_run writes nothing; the link at the end', async () => {
  const db = world();
  const { raw, ctx } = ctxOf(db);
  const pre = await call(ctx, 'gantt_build', { client: 'רון', dry_run: true });
  assert.equal(pre.dry_run, true);
  assert.match(pre.preview, /יתווספו \d+ פריטים מהתבנית/);
  assert.equal(raw.log.length, 0);
  const done = await call(ctx, 'gantt_build', { client: 'רון', dry_run: false });
  assert.equal(done.done, true);
  assert.equal(done.gantt_link, `https://app.astrateg.tech/gantt.html?id=${CID}`);
  const made = db.client_gantt.length;
  assert.ok(made > 0);
  assert.ok(db.client_gantt.every((r) => r.kind !== 'video' && r.kind !== 'graphic'), 'videos and graphics are not the template\'s');
  // Again: nothing more.
  const again = await call(ctx, 'gantt_build', { client: 'רון', dry_run: false });
  assert.match(again.result, /כבר כולל/);
  assert.equal(db.client_gantt.length, made);
});

test('gantt_add_rows: rows "like this", numbered after the ones there; a clash is refused; bad input says which row', async () => {
  const db = world({ client_gantt: [{ id: 'g1', client_id: CID, key: 'video.1', kind: 'video', num: 1, title: 'סרטון 1', day: '2026-12-01', time_il: '19:00', state: 'posted', link: null }] });
  const { ctx } = ctxOf(db);
  const rows = [{ kind: 'video', day: '2026-12-06', time: '19:00' }, { kind: 'video', day: '2026-12-08', time: '19:00' }, { kind: 'graphic', day: '2026-12-07' }];
  const pre = await call(ctx, 'gantt_add_rows', { client: 'מספרת רון', rows, dry_run: true });
  assert.match(pre.preview, /יתווספו 3 שורות/);
  assert.match(pre.preview, /סרטון 2 6\.12 19:00/);
  const done = await call(ctx, 'gantt_add_rows', { client: 'מספרת רון', rows, dry_run: false });
  assert.equal(done.done, true);
  assert.deepEqual(db.client_gantt.filter((r) => r.kind === 'video').map((r) => [r.key, r.title, r.day]), [['video.1', 'סרטון 1', '2026-12-01'], ['video.2', 'סרטון 2', '2026-12-06'], ['video.3', 'סרטון 3', '2026-12-08']]);
  assert.equal(db.client_gantt.find((r) => r.kind === 'graphic').title, 'גרפיקה 1');
  const clash = await call(ctx, 'gantt_add_rows', { client: 'רון', rows: [{ kind: 'video', day: '2026-12-10', num: 2 }], dry_run: false });
  assert.equal(clash.code, 'exists');
  const bad = await call(ctx, 'gantt_add_rows', { client: 'רון', rows: [{ kind: 'video', day: '2026-12-10' }, { kind: 'video', day: '10.12' }], dry_run: true });
  assert.match(bad.error, /^שורה 2: התאריך/);
});

test('gantt_update_rows: one row each, by its day (and kind or number); "תוזמן"; a Metricool post keeps its date', async () => {
  const db = world({ client_gantt: [
    { id: 'g1', client_id: CID, key: 'video.1', kind: 'video', num: 1, title: 'סרטון 1', day: '2026-12-06', time_il: '19:00', state: 'planned', link: null, mc_post_id: null },
    { id: 'g2', client_id: CID, key: 'graphic.1', kind: 'graphic', num: 1, title: 'גרפיקה 1', day: '2026-12-06', time_il: null, state: 'planned', link: null, mc_post_id: null },
    { id: 'g3', client_id: CID, key: 'video.2', kind: 'video', num: 2, title: 'סרטון 2', day: '2026-12-08', time_il: '19:00', state: 'scheduled', link: null, mc_post_id: '123' },
  ] });
  const { ctx } = ctxOf(db);
  const two = await call(ctx, 'gantt_update_rows', { client: 'רון', changes: [{ day: '2026-12-06', set: { state: 'scheduled' } }], dry_run: true });
  assert.equal(two.code, 'ambiguous');
  const pre = await call(ctx, 'gantt_update_rows', { client: 'רון', changes: [{ day: '2026-12-06', kind: 'video', set: { state: 'scheduled', time: '20:00' } }], dry_run: true });
  assert.match(pre.preview, /סרטון 1 \(6\.12\): סטטוס ״תוזמן״, שעה 20:00/);
  assert.equal(db.client_gantt[0].state, 'planned', 'dry_run');
  const done = await call(ctx, 'gantt_update_rows', { client: 'רון', changes: [{ day: '2026-12-06', kind: 'video', set: { state: 'scheduled', time: '20:00' } }], dry_run: false });
  assert.equal(done.done, true);
  assert.deepEqual([db.client_gantt[0].state, db.client_gantt[0].time_il, db.client_gantt[0].edited], ['scheduled', '20:00', true]);
  const mc = await call(ctx, 'gantt_update_rows', { client: 'רון', changes: [{ day: '2026-12-08', set: { day: '2026-12-09' } }], dry_run: true });
  assert.equal(mc.code, 'metricool');
});

test('gantt_pull_drive: a dated file into the empty row of its day; never over a link; a dated file with no row gets one', async () => {
  const db = world({ client_gantt: [
    { id: 'g1', client_id: CID, key: 'video.1', kind: 'video', num: 1, title: 'סרטון 1', day: '2026-12-06', time_il: '19:00', state: 'planned', link: null },
    { id: 'g2', client_id: CID, key: 'video.2', kind: 'video', num: 2, title: 'סרטון 2', day: '2026-12-08', time_il: '19:00', state: 'planned', link: 'https://drive.google.com/file/d/KEEP/view' },
  ] });
  const files = [
    { name: '06.12.2026.mp4', mimeType: 'video/mp4', createdTime: '2026-12-01T08:00:00Z', link: 'https://drive.google.com/file/d/A6/view', path: 'סרטונים מוכנים' },
    { name: '08.12.2026.mp4', mimeType: 'video/mp4', createdTime: '2026-12-01T08:00:00Z', link: 'https://drive.google.com/file/d/A8/view', path: 'סרטונים מוכנים' },
    { name: '12.12.2026.mp4', mimeType: 'video/mp4', createdTime: '2026-12-01T08:00:00Z', link: 'https://drive.google.com/file/d/A12/view', path: 'סרטונים מוכנים' },
  ];
  const { ctx } = ctxOf(db, { files });
  const pre = await call(ctx, 'gantt_pull_drive', { client: 'רון', dry_run: true });
  assert.match(pre.preview, /1 שורות יקבלו קישור/);
  const done = await call(ctx, 'gantt_pull_drive', { client: 'רון', dry_run: false });
  assert.equal(done.done, true);
  assert.equal(db.client_gantt.find((r) => r.id === 'g1').link, 'https://drive.google.com/file/d/A6/view');
  assert.equal(db.client_gantt.find((r) => r.id === 'g2').link, 'https://drive.google.com/file/d/KEEP/view', 'a link is never replaced');
  assert.ok(db.client_gantt.some((r) => r.day === '2026-12-12' && r.link === 'https://drive.google.com/file/d/A12/view'), 'a new row for the dated file');
  assert.equal(done.gantt_link, `https://app.astrateg.tech/gantt.html?id=${CID}`);
  // No folder in the card: said, nothing listed.
  const db2 = world(); db2.clients[0].links = {};
  assert.equal((await call(ctxOf(db2).ctx, 'gantt_pull_drive', { client: 'רון', dry_run: true })).code, 'no_folder');
});

test('Ilai: marks only his own protocol items; closes only his own tasks', async () => {
  const db = world({ staff_tasks: [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', assignee: 'ilai', body: 'לתזמן את הסרטונים של רון', client_id: CID, client_name: 'מספרת רון', created_by: 'irit', status: 'open' },
    { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', assignee: 'nadia', body: 'לערוך את הסרטון של רון', client_id: CID, client_name: 'מספרת רון', created_by: 'irit', status: 'open' },
  ] });
  const { raw, ctx } = ctxOf(db, { person: 'ilai' });
  // Another person's item (the characterization is Ofir's).
  const notHis = await call(ctx, 'mark_protocol_item', { client: 'רון', item: 'p04.address', state: 'done', dry_run: true });
  assert.equal(notHis.code, 'not_yours');
  const mine = await call(ctx, 'close_task', { text: 'לתזמן את הסרטונים', dry_run: false });
  assert.equal(mine.done, true);
  assert.deepEqual(raw.log.filter((l) => l.op === 'rpc').map((l) => [l.fn, l.args.p_id]), [['staff_task_done', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']]);
  const other = await call(ctx, 'close_task', { text: 'לערוך את הסרטון', dry_run: true });
  assert.equal(other.code, 'not_yours');
});
