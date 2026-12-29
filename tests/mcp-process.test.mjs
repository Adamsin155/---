// The management table's tools from Claude (30.12.2026; supabase/functions/mcp/process-tools.js; docs/ops.md,
// section 164): who may use them, the gate's lists, contract_terms with no price, vault_status with no user name
// or password, and the writes: dry_run writes nothing, a repeat of the same update writes nothing, clients by id
// only, a person's mark is not replaced, evidence is kept beside a mark and an unchecked field keeps its value,
// proposals and complaints refuse sums, phones and emails, no delete and no decision tool. Invented clients only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProcess, guardProcess, mayProcess, PROCESS_TOOLS, PROCESS_NAMES, MCP_PROCESS_TOOLS, PROCESS_GATE } from '../supabase/functions/mcp/process-tools.js';

const NOW = new Date('2026-12-30T08:00:00Z');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const client = (id, name, extra = {}) => ({
  id, name, business: null, package_name: 'Social', shoot_type: 'natali', characterizer: 'ofir', has_logo: true, editor_name: null,
  deal_at: '2026-11-01T08:00:00Z', char_at: '2026-11-03T08:00:00Z', shoot_at: '2026-11-20T08:00:00Z', contract_end: '2027-11-01', status: 'active',
  quote_id: 'q-1', created_at: '2026-11-01T08:00:00Z', links: {}, rounds: [], editor: 'nadia', editor2: null, editor_split: null, protocol_version: 14,
  archived_at: null, landing: false, landed_at: null, landing_slot: null,
  deliverables: { videos: 24, graphics: 12, shoot_days: 2, videos_month: 8, price_agorot: 990000, total_price: 9900, extra: [{ label: 'קמפיין ממומן', qty: 1 }, { label: 'תוספת 1,500 ₪', qty: 1 }] },
  ...extra,
});

// A small PostgREST-like client: what the tools use, with the unique keys of the migration.
const UNIQUE = { process_marks: ['update_id'], process_evidence: ['update_id'], process_proposals: ['id'], client_complaints: ['id'], client_complaints_log: ['update_id'] };
function fakeDb(db, { rpc = {} } = {}) {
  const log = [];
  let n = 100;
  const from = (table) => {
    let op = 'select'; let values = null; const filters = []; let lim = null; let rng = null;
    const q = {
      select() { return q; }, order() { return q; },
      limit(k) { lim = k; return q; }, range(a, b) { rng = [a, b]; return q; },
      insert(v) { op = 'insert'; values = v; return q; },
      update(v) { op = 'update'; values = v; return q; },
      eq(k, v) { filters.push((r) => r[k] === v); return q; },
      in(k, v) { filters.push((r) => v.includes(r[k])); return q; },
      then(res, rej) {
        try {
          const rows = db[table] || (db[table] = []);
          let hit = rows.filter((r) => filters.every((f) => f(r)));
          if (op === 'select') {
            if (rng) hit = hit.slice(rng[0], rng[1] + 1);
            if (lim) hit = hit.slice(0, lim);
            return res({ data: hit, error: null });
          }
          log.push({ op, table, values });
          if (op === 'insert') {
            const list = (Array.isArray(values) ? values : [values]).map((v) => ({ id: (n += 1), at: `2026-12-30T08:00:${String(n).padStart(2, '0')}Z`, ...v, source: 'claude', by_email: 'ofir@astrateg.test' }));
            for (const v of list) for (const k of UNIQUE[table] || []) if (v[k] != null && (rows.some((r) => r[k] === v[k]) || list.filter((x) => x[k] === v[k]).length > 1)) return res({ data: null, error: { code: '23505' } });
            rows.push(...list);
            if (table === 'client_complaints') for (const v of list) (db.client_complaints_log ||= []).push({ id: (n += 1), complaint_id: v.id, update_id: `create:${v.id}` });
            return res({ data: list, error: null });
          }
          if (op === 'update') {
            if (table === 'client_complaints' && values.update_id && (db.client_complaints_log || []).some((r) => r.update_id === values.update_id)) return res({ data: null, error: { code: '23505' } });
            for (const r of hit) { Object.assign(r, values); if (table === 'client_complaints') (db.client_complaints_log ||= []).push({ id: (n += 1), complaint_id: r.id, update_id: values.update_id }); }
            return res({ data: hit, error: null });
          }
          return res({ data: null, error: null });
        } catch (e) { return rej(e); }
      },
    };
    return q;
  };
  return { from, rpc: async (fn) => ({ data: rpc[fn] ? rpc[fn]() : null, error: null }), log };
}
const world = (extra = {}) => ({ clients: [client(A, 'לקוח א'), client(B, 'לקוח ב')], protocol_checks: [], client_files: [], process_marks: [], process_evidence: [], process_proposals: [], client_complaints: [], client_complaints_log: [], ...extra });
const ctxOf = (db, opts = {}) => { const raw = fakeDb(db, opts); return { raw, ctx: { db: guardProcess(raw), now: () => NOW, person: 'ofir', tableModule: opts.tableModule } }; };
const call = async (ctx, name, args) => JSON.parse((await runProcess(ctx, name, args)).text);
const writes = (raw) => raw.log.filter((l) => l.op !== 'select');

test('who: the owners and the managers who connect; the tools, their schemas; no delete and no decision tool', () => {
  assert.ok(mayProcess({ owner: true, me: null }));
  for (const me of ['ofir', 'irit', 'lior']) assert.ok(mayProcess({ owner: false, me }), me);
  for (const me of ['ilai', 'nadia', 'yariv', null, undefined]) assert.ok(!mayProcess({ owner: false, me }), String(me));
  assert.deepEqual([...PROCESS_NAMES].sort(), ['client_complaint_add', 'client_complaint_update', 'contract_terms', 'process_client', 'process_evidence_update', 'process_mark', 'process_proposal_add', 'process_table', 'vault_status']);
  for (const t of MCP_PROCESS_TOOLS) {
    assert.equal(t.inputSchema.type, 'object', t.name);
    assert.equal(t.inputSchema.additionalProperties, false, t.name);
    const read = PROCESS_TOOLS.find((p) => p.name === t.name).read === true;
    assert.equal(t.annotations.readOnlyHint, read, t.name);
    if (!read) {
      assert.ok(t.inputSchema.required.includes('dry_run'), t.name);
      const req = [...t.inputSchema.required, ...(t.inputSchema.properties.updates?.items.required || [])];
      assert.ok(req.includes('update_id') || req.includes('id'), `${t.name}: a stable id`);
    }
    assert.doesNotMatch(t.name, /delete|remove|approve|decide|send|message/);
  }
  assert.deepEqual(PROCESS_GATE.update, ['client_complaints']);
  assert.ok(!('delete' in PROCESS_GATE));
});

test('the guard: only these tables and operations; no delete, no proposal update, no other rpc', () => {
  const { ctx } = ctxOf(world());
  assert.throws(() => ctx.db.from('client_access').select('status'), /not allowed/);
  assert.throws(() => ctx.db.from('process_proposals').update({ status: 'approved' }), /not allowed/);
  assert.throws(() => ctx.db.from('process_marks').update({ state: 'na' }), /not allowed/);
  assert.equal(ctx.db.from('process_marks').delete, undefined);
  assert.throws(() => ctx.db.rpc('access_reveal'), /not allowed/);
  assert.throws(() => ctx.db.from('clients').select('*'), /name the columns/);
});

test('contract_terms: quantities, dates, videos per month; no price or amount leaves', async () => {
  const { ctx } = ctxOf(world());
  const out = await call(ctx, 'contract_terms', { client_ids: [A] });
  assert.equal(out.clients, 1);
  const r = out.rows[0];
  assert.equal(r.client_id, A);
  assert.equal(r.videos, 24);
  assert.equal(r.graphics, 12);
  assert.equal(r.shoot_days, 2);
  assert.equal(r.videos_per_month, 8);
  assert.equal(r.start, '2026-11-01');
  assert.equal(r.end, '2027-11-01');
  assert.ok(r.items.some((x) => x.what === 'סרטונים' && x.in_agreement === 24));
  assert.deepEqual(r.extras, ['קמפיין ממומן × 1'], 'a hand-written line with a sum is left out');
  const text = JSON.stringify(out);
  assert.doesNotMatch(text, /price|agorot|amount|total|9900|990000|₪|quote/i);
  const all = await call(ctx, 'contract_terms', {});
  assert.equal(all.clients, 2, 'every current client');
  assert.equal((await call(ctx, 'contract_terms', { client_ids: ['לקוח א'] })).code, 'bad_client_id', 'by id, not by name');
});

test('vault_status: per network only the status; no user name, password or note', async () => {
  const rows = [
    { client_id: A, network: 'facebook', status: 'linked', updated_at: '2026-12-01', username: 'secret-user', password: 'p4ss', note: 'x' },
    { client_id: A, network: 'instagram', status: 'ok', username: 'u2' },
    { client_id: A, network: 'instagram', status: 'broken' },
    { client_id: A, network: 'tiktok', status: 'missing' },
    { client_id: B, network: 'myspace', status: 'weird' },
  ];
  const { ctx } = ctxOf(world(), { rpc: { access_status_overview: () => rows } });
  const out = await call(ctx, 'vault_status', { client_ids: [A, B] });
  const a = out.rows.find((x) => x.client_id === A);
  assert.deepEqual(a.networks, { facebook: 'linked', instagram: 'broken', tiktok: 'missing' }, 'the worse of two rows');
  assert.deepEqual(out.rows.find((x) => x.client_id === B).networks, { other: 'broken' });
  assert.doesNotMatch(JSON.stringify(out), /secret-user|p4ss|username|password|u2"/);
});

test('process_table / process_client: the table\'s own function on the raw rows; until it is wired, a clear no', async () => {
  const { ctx } = ctxOf(world({ client_complaints: [{ id: 'cr-1', client_id: A, status: 'open', said: 'לא עולה תוכן' }, { id: 'cr-2', client_id: A, status: 'handled' }], process_proposals: [{ id: 'p-1', client_id: B, status: 'waiting', kind: 'דגש', text: 'אוהב צבעים בהירים' }] }), { tableModule: null });
  const no = await call(ctx, 'process_table', {});
  assert.equal(no.table_ready, false, 'until it is wired: the open complaints and the waiting proposals');
  assert.deepEqual(no.complaints.map((x) => x.id), ['cr-1']);
  assert.deepEqual(no.proposals_waiting.map((x) => x.id), ['p-1']);
  let got;
  const mod = { processTable: (data, opts) => { got = { data, opts }; return { rows: data.clients.map((c) => ({ client_id: c.id, price_agorot: 1 })) }; } };
  const { ctx: c2 } = ctxOf(world({ process_marks: [{ id: 1, client_id: A, step: 'ops.talk', state: 'done', at: '2026-12-29' }] }), { tableModule: mod });
  const out = await call(c2, 'process_table', { late_only: true });
  assert.equal(out.rows.length, 2);
  assert.equal(out.rows[0].price_agorot, undefined, 'no money key leaves');
  assert.equal(got.opts.late_only, true);
  assert.equal(got.data.marks.length, 1);
  const one = await call(c2, 'process_client', { client_id: A });
  assert.equal(one.rows.length, 1);
  assert.equal(got.opts.history, true);
});

test('process_mark: dry run first; written once per update_id; recorded as Claude for the person', async () => {
  const db = world();
  const { raw, ctx } = ctxOf(db);
  const args = { client_id: A, step: 'sched.cmd', state: 'done', done_on: '2026-12-29', update_id: 'demo-a-cmd-1229', dry_run: true };
  const pre = await call(ctx, 'process_mark', args);
  assert.equal(pre.dry_run, true);
  assert.match(pre.preview, /פקודה להתחיל תסריטים/);
  assert.match(pre.preview, /קלוד, בשם אופיר/);
  assert.equal(writes(raw).length, 0);
  const done = await call(ctx, 'process_mark', { ...args, dry_run: false });
  assert.equal(done.done, true);
  assert.equal(db.process_marks.length, 1);
  assert.deepEqual(writes(raw)[0].values, { client_id: A, step: 'sched.cmd', state: 'done', done_on: '2026-12-29', note: null, link: null, update_id: 'demo-a-cmd-1229' });
  assert.ok(!('by_email' in writes(raw)[0].values) && !('source' in writes(raw)[0].values), 'the database stamps who');
  const again = await call(ctx, 'process_mark', { ...args, dry_run: false });
  assert.equal(again.repeat, true);
  assert.equal(db.process_marks.length, 1, 'the same update twice: once');
});

test('process_mark: refusals: a name for a client, an unknown step, stuck with no note, no update_id, a person\'s mark', async () => {
  const db = world({ process_marks: [{ id: 1, client_id: A, step: 'shoot.confirm', state: 'done', source: 'manual', by_email: 'irit@astrateg.test', at: '2026-12-28T08:00:00Z' }] });
  const { raw, ctx } = ctxOf(db);
  const base = { client_id: A, step: 'edit.sent', state: 'done', update_id: 'demo-u-1', dry_run: false };
  assert.equal((await call(ctx, 'process_mark', { ...base, client_id: 'לקוח א' })).code, 'bad_client_id');
  assert.equal((await call(ctx, 'process_mark', { ...base, client_id: '33333333-3333-4333-8333-333333333333' })).code, 'not_found');
  assert.equal((await call(ctx, 'process_mark', { ...base, step: 'nope' })).code, 'bad_step');
  assert.equal((await call(ctx, 'process_mark', { ...base, state: 'stuck' })).code, 'bad_input');
  assert.equal((await call(ctx, 'process_mark', { ...base, update_id: undefined })).code, 'bad_update_id');
  assert.equal((await call(ctx, 'process_mark', { ...base, note: 'התקשרו 0501234567' })).code, 'personal_details');
  assert.equal((await call(ctx, 'process_mark', { ...base, extra: 1 })).code, 'unknown_field');
  const manual = await call(ctx, 'process_mark', { ...base, step: 'shoot.confirm', state: 'na' });
  assert.equal(manual.code, 'manual_mark', 'a person\'s mark stays');
  assert.equal(writes(raw).length, 0);
  assert.equal((await call(ctx, 'process_mark', { ...base, step: 'shoot.confirm', state: 'na', replace_manual: true })).done, true);
});

test('process_evidence_update: many clients; kept beside the marks; an unchecked field keeps its old value; a repeat once', async () => {
  const db = world({
    process_marks: [{ id: 1, client_id: A, step: 'ops.campaign', state: 'na', source: 'manual', at: '2026-12-01T08:00:00Z' }],
    process_evidence: [{ id: 2, client_id: A, kind: 'access', value: { facebook: 'ok', instagram: 'missing' }, at: '2026-12-20T08:00:00Z', update_id: 'old:access' },
      { id: 3, client_id: A, kind: 'month', value: { '2026-11': { published_or_scheduled: 8, scheduled: 0, failed: 0 } }, at: '2026-12-01T08:00:00Z', update_id: 'old:month' }],
  });
  const { raw, ctx } = ctxOf(db);
  const updates = [
    { client_id: A, update_id: 'demo-a-2026-12-29', checked_at: '2026-12-29', access: { instagram: 'ok' }, campaign: { state: 'on', last_created: '2026-12-01' }, month: { '2026-12': { published_or_scheduled: 6, scheduled: 2, failed: 1 } }, last_talk: { date: '2026-12-28', by: 'client' } },
    { client_id: B, update_id: 'demo-b-2026-12-29', last_talk: { date: '2026-12-27', by: 'team' } },
    { client_id: B, update_id: 'demo-b-bad', campaign: { state: 'on', spend: 500 } },
    { client_id: 'לקוח ב', update_id: 'demo-b-name', last_talk: { date: '2026-12-27' } },
  ];
  const pre = await call(ctx, 'process_evidence_update', { updates, dry_run: true });
  assert.equal(pre.dry_run, true);
  assert.equal(pre.summary.rows, 5);
  assert.equal(pre.summary.skipped.length, 2, 'an amount field and a name are skipped, the rest goes');
  assert.match(pre.preview, /סימון של אדם לא משתנה/);
  assert.equal(writes(raw).length, 0);
  const done = await call(ctx, 'process_evidence_update', { updates, dry_run: false });
  assert.equal(done.summary.written, 5);
  const access = db.process_evidence.filter((r) => r.client_id === A && r.kind === 'access').at(-1);
  assert.deepEqual(access.value, { facebook: 'ok', instagram: 'ok' }, 'facebook was not checked now: it stays');
  const month = db.process_evidence.filter((r) => r.client_id === A && r.kind === 'month').at(-1);
  assert.deepEqual(Object.keys(month.value).sort(), ['2026-11', '2026-12']);
  assert.equal(db.process_marks[0].state, 'na', 'the person\'s mark is untouched');
  assert.equal(writes(raw).filter((w) => w.table === 'process_marks').length, 0);
  const again = await call(ctx, 'process_evidence_update', { updates, dry_run: false });
  assert.equal(again.summary.written, 0);
  assert.equal(again.summary.already_recorded, 5);
  assert.equal(db.process_evidence.length, 7);
  const bad = await call(ctx, 'process_evidence_update', { updates: [{ client_id: A, update_id: 'demo-x', month: { '2026-12': { published_or_scheduled: 1, scheduled: 3 } } }], dry_run: true });
  assert.equal(bad.summary.rows, 0);
  assert.equal((await call(ctx, 'process_evidence_update', { updates: [], dry_run: true })).code, 'bad_input');
});

test('process_proposal_add: waits for a person; refuses sums, phones, emails, passwords and long text; a repeat once', async () => {
  const db = world();
  const { raw, ctx } = ctxOf(db);
  const args = { id: 'demo-music-1228', client_id: A, kind: 'בקשה', text: 'הלקוח ביקש להחליף מוזיקה בסרטון 4', date: '2026-12-28', dry_run: true };
  const pre = await call(ctx, 'process_proposal_add', args);
  assert.match(pre.preview, /מחכה לאישור של אדם/);
  assert.equal(writes(raw).length, 0);
  assert.equal((await call(ctx, 'process_proposal_add', { ...args, dry_run: false })).done, true);
  assert.deepEqual(Object.keys(writes(raw)[0].values).sort(), ['client_id', 'id', 'kind', 'on_date', 'text'], 'no status sent: it waits');
  assert.equal((await call(ctx, 'process_proposal_add', { ...args, dry_run: false })).repeat, true);
  assert.equal(db.process_proposals.length, 1);
  for (const text of ['ביקש החזר על החודש', 'שלם 3,500 עד שישי', '200 ₪ לסרטון', 'הטלפון שלו 052-7654321', 'כתב מ-x@y.co', 'הסיסמה החדשה', 'א'.repeat(161)]) {
    const out = await call(ctx, 'process_proposal_add', { ...args, id: 'demo-p-x', text, dry_run: true });
    assert.equal(out.error !== undefined, true, text);
  }
  assert.equal((await call(ctx, 'process_proposal_add', { ...args, id: 'demo-p-y', kind: 'סכום' })).code, 'bad_kind');
});

test('complaints: added directly, changed by id with an update_id, a repeat once, refused text, never deleted', async () => {
  const db = world();
  const { raw, ctx } = ctxOf(db);
  const add = { id: 'cr-1229-1', client_id: A, date: '2026-12-29', about: 'תוכן', said: 'לא עולה תוכן כבר שבוע', dry_run: false };
  const made = await call(ctx, 'client_complaint_add', add);
  assert.equal(made.done, true);
  assert.equal(db.client_complaints[0].status, 'open');
  assert.equal((await call(ctx, 'client_complaint_add', add)).repeat, true);
  assert.equal(db.client_complaints.length, 1);
  assert.equal((await call(ctx, 'client_complaint_add', { ...add, id: 'cr-1229-2', said: 'רוצה החזר של 2,000' })).code, 'personal_details', 'a money complaint is the owner\'s');
  const upd = { id: 'cr-1229-1', update_id: 'cr-1229-1-1230', status: 'check', what: 'נדיה בודקת עם עילאי', dry_run: true };
  const pre = await call(ctx, 'client_complaint_update', upd);
  assert.match(pre.preview, /לבדוק/);
  const before = writes(raw).length;
  assert.equal((await call(ctx, 'client_complaint_update', { ...upd, dry_run: false })).done, true);
  assert.equal(db.client_complaints[0].status, 'check');
  assert.equal(writes(raw).length, before + 1);
  assert.equal((await call(ctx, 'client_complaint_update', { ...upd, dry_run: false })).repeat, true);
  assert.equal(writes(raw).length, before + 1, 'the same change twice: once');
  assert.equal((await call(ctx, 'client_complaint_update', { id: 'cr-1229-1', update_id: 'cr-x-1', dry_run: false })).code, 'bad_input', 'nothing to change');
  assert.equal((await call(ctx, 'client_complaint_update', { id: 'cr-none', update_id: 'cr-x-2', status: 'handled', dry_run: false })).code, 'not_found');
  assert.equal((await call(ctx, 'client_complaint_update', { ...upd, update_id: 'cr-x-3', status: 'closed' })).code, 'bad_status');
  assert.ok(!raw.log.some((l) => l.op === 'delete'));
});
