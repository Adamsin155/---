// app/process-data.js and app/process-rules.js (the management table, 30.12.2026; docs/ops.md, section 164)
// on a fake client: what each function asks, its checks before asking, and its Hebrew errors. Invented data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProcessData, WORDS } from '../app/process-data.js';
import { textProblem, authorWords, latestBy, STEP_IDS, DOMAINS, stepWords, isDay, isStableId } from '../app/process-rules.js';

// A PostgREST-like fake: records each request; answers from `tables`, or with `error`.
function fakeDb(tables = {}, { error = null, pageOf = null } = {}) {
  const log = [];
  const from = (table) => {
    const req = { table, op: 'select', filters: [], range: null };
    const q = {
      select(cols) { req.cols = cols; return q; },
      insert(v) { req.op = 'insert'; req.values = v; return q; },
      update(v) { req.op = 'update'; req.values = v; return q; },
      delete() { throw new Error('no delete in this module'); },
      eq(k, v) { req.filters.push(['eq', k, v]); return q; },
      in(k, v) { req.filters.push(['in', k, v]); return q; },
      order() { return q; },
      range(a, b) { req.range = [a, b]; return q; },
      then(res) {
        log.push(req);
        if (error) return res({ data: null, error });
        let rows = (tables[table] || []).filter((r) => req.filters.every(([op, k, v]) => (op === 'eq' ? r[k] === v : v.includes(r[k]))));
        if (req.op === 'insert') { const row = { id: 1, ...req.values }; (tables[table] ||= []).push(row); return res({ data: [row], error: null }); }
        if (req.op === 'update') { for (const r of rows) Object.assign(r, req.values); return res({ data: rows, error: null }); }
        if (req.range) rows = pageOf ? pageOf(rows, req.range) : rows.slice(req.range[0], req.range[1] + 1);
        return res({ data: rows, error: null });
      },
    };
    return q;
  };
  return { from, log };
}
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

test('the rules: a short text with no phone, email, amount or password', () => {
  assert.equal(textProblem('הלקוח ביקש להחליף מוזיקה בסרטון 4'), null);
  assert.equal(textProblem('הלקוח חיובי מאוד, משחק עם הרעיונות'), null, 'Hebrew words that contain a money word stay');
  assert.equal(textProblem('אישר את התסריטים ב-28.12'), null);
  for (const [t, code] of [['', 'empty'], ['א'.repeat(161), 'too_long'], ['תתקשרו 050-1234567', 'personal'], ['כתב ל-a@b.co', 'personal'],
    ['ביקש החזר', 'amount'], ['3,500 לחודש', 'amount'], ['מחיר חדש', 'amount'], ['200 ₪', 'amount'], ['5 אלף', 'amount'], ['300 ש"ח', 'amount'], ['שלח את הסיסמה', 'secret']]) {
    assert.equal(textProblem(t), code, t);
  }
  assert.equal(textProblem('', { required: false }), null);
  assert.equal(authorWords('claude', 'אופיר'), 'קלוד, בשם אופיר');
  assert.equal(authorWords('manual', 'עירית'), 'עירית');
  assert.equal(STEP_IDS.length, 30);
  assert.deepEqual(DOMAINS.flatMap((d) => (d.id === 'complaints' ? ['complaints'] : Object.keys(d.steps).map((k) => `${d.id}.${k}`))), STEP_IDS, 'the 11 domains, in order');
  assert.equal(DOMAINS.length, 11);
  assert.equal(stepWords('shoot.confirm'), 'יום צילום - אישור הגעה יום לפני');
  assert.ok(isDay('2026-12-29') && !isDay('2026-02-30') && !isDay('29.12'));
  assert.ok(isStableId('demo-music-1228') && !isStableId('a b') && !isStableId('x'));
  const cur = latestBy([{ id: 1, client_id: A, step: 's', at: '2026-12-01' }, { id: 2, client_id: A, step: 's', at: '2026-12-02' }], (r) => `${r.client_id}|${r.step}`);
  assert.equal(cur.get(`${A}|s`).id, 2);
});

test('marks: loaded by client in pages; saved only when valid, with no author sent (the database stamps it)', async () => {
  const db = fakeDb({ process_marks: [{ id: 5, client_id: A, step: 'ops.talk', state: 'done' }, { id: 6, client_id: B, step: 'ops.talk', state: 'work' }] });
  const d = makeProcessData(db);
  assert.equal((await d.loadProcessMarks([A])).length, 1);
  assert.equal((await d.loadProcessMarks()).length, 2);
  assert.deepEqual(db.log[0].filters, [['in', 'client_id', [A]]]);
  await assert.rejects(d.saveProcessMark({ client_id: A, step: 'nope', state: 'done' }), { message: WORDS.bad_step });
  await assert.rejects(d.saveProcessMark({ client_id: A, step: 'sched.cmd', state: 'maybe' }), { message: WORDS.bad_state });
  await assert.rejects(d.saveProcessMark({ client_id: A, step: 'sched.cmd', state: 'stuck' }), { message: WORDS.stuck_note });
  await assert.rejects(d.saveProcessMark({ client_id: A, step: 'sched.cmd', state: 'done', link: 'http://x' }), { message: WORDS.bad_link });
  const n = db.log.length;
  const row = await d.saveProcessMark({ client_id: A, step: 'sched.cmd', state: 'done', done_on: '2026-12-29', note: ' יצא ' });
  assert.equal(db.log.length, n + 1);
  assert.deepEqual(db.log.at(-1).values, { client_id: A, step: 'sched.cmd', state: 'done', done_on: '2026-12-29', note: 'יצא', link: null });
  assert.equal(row.step, 'sched.cmd');
});

test('many pages and many clients: all rows come back', async () => {
  const many = Array.from({ length: 2300 }, (_, i) => ({ id: i, client_id: A, kind: 'month' }));
  const d = makeProcessData(fakeDb({ process_evidence: many }));
  assert.equal((await d.loadEvidence()).length, 2300);
  const ids = Array.from({ length: 320 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
  const db = fakeDb({ process_evidence: [] });
  await makeProcessData(db).loadEvidence(ids);
  assert.equal(db.log.length, 3, '150 ids per request');
});

test('proposals: waiting by default; decided once', async () => {
  const db = fakeDb({ process_proposals: [{ id: 'p1', status: 'waiting' }, { id: 'p2', status: 'approved' }] });
  const d = makeProcessData(db);
  assert.deepEqual((await d.loadProposals()).map((p) => p.id), ['p1']);
  assert.equal((await d.loadProposals({ status: null })).length, 2);
  await assert.rejects(d.decideProposal('p1', 'maybe'), { message: WORDS.bad_status });
  assert.equal((await d.decideProposal('p1', 'approved')).status, 'approved');
  assert.deepEqual(db.log.at(-1).filters, [['eq', 'id', 'p1'], ['eq', 'status', 'waiting']]);
  await assert.rejects(d.decideProposal('p1', 'rejected'), { message: WORDS.decided });
});

test('complaints: a new one, a change of one, the checks of the text; the log of one', async () => {
  const db = fakeDb({ client_complaints: [], client_complaints_log: [{ id: 1, complaint_id: 'cr-1', action: 'create' }] });
  const d = makeProcessData(db);
  await assert.rejects(d.saveComplaint({ client_id: A, said: 'ביקש החזר של 500' }), { code: 'amount' });
  await assert.rejects(d.saveComplaint({ client_id: A, status: 'closed' }), { message: WORDS.bad_status });
  const made = await d.saveComplaint({ id: 'cr-1', client_id: A, on_date: '2026-12-29', about: 'תוכן', said: 'לא עולה תוכן', status: 'open' });
  assert.equal(made.id, 'cr-1');
  assert.equal(db.log.at(-1).op, 'insert');
  const changed = await d.saveComplaint({ id: 'cr-1', status: 'handled', what: 'עלו שני סרטונים' });
  assert.equal(changed.status, 'handled');
  assert.equal(db.log.at(-1).op, 'update');
  assert.deepEqual(db.log.at(-1).values, { status: 'handled', what: 'עלו שני סרטונים' });
  const fresh = await d.saveComplaint({ client_id: B, said: 'לא חוזרים אליו' });
  assert.match(fresh.id, /^cr-\d{6}-/);
  assert.equal((await d.loadComplaintLog('cr-1')).length, 1);
});

test('errors in Hebrew: the table not there yet, no permission, a repeat', async () => {
  await assert.rejects(makeProcessData(fakeDb({}, { error: { code: 'PGRST205' } })).loadProcessMarks(), { message: WORDS.missing });
  await assert.rejects(makeProcessData(fakeDb({}, { error: { code: '42501' } })).saveProcessMark({ client_id: A, step: 'ops.gantt', state: 'done' }), { message: WORDS.denied, code: '42501' });
  await assert.rejects(makeProcessData(fakeDb({}, { error: { code: '23505' } })).saveProcessMark({ client_id: A, step: 'ops.gantt', state: 'done' }), { message: WORDS.repeat });
});
