// Editing a client's highlight ("דגש") in the management table (the owner, 30.12.2026; docs/ops.md, section 173):
// the save flow of app/process-data.js saveHighlight and who may edit (app/process-mine.js canEditHighlight).
// Invented data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProcessData, WORDS } from '../app/process-data.js';
import { canEditHighlight, HIGHLIGHT_EDITORS } from '../app/process-mine.js';
import { TEXT_WORDS } from '../app/process-rules.js';

// A PostgREST-like fake that acts as the database's guard: an insert waits, an update decides a waiting row once.
function fakeDb({ failInsert = null, failUpdate = null } = {}) {
  const rows = [];
  const log = [];
  const from = (table) => {
    const req = { table, op: 'select', filters: [] };
    const q = {
      select() { return q; },
      insert(v) { req.op = 'insert'; req.values = v; return q; },
      update(v) { req.op = 'update'; req.values = v; return q; },
      eq(k, v) { req.filters.push([k, v]); return q; },
      then(res) {
        log.push(req);
        if (req.op === 'insert') {
          if (failInsert) return res({ data: null, error: failInsert });
          const row = { ...req.values, status: 'waiting', decided_by: null, decided_at: null, source: 'manual', at: '2026-12-30T10:00:00Z' };
          rows.push(row);
          return res({ data: [row], error: null });
        }
        if (req.op === 'update') {
          if (failUpdate) return res({ data: null, error: failUpdate });
          const hit = rows.filter((r) => req.filters.every(([k, v]) => r[k] === v));
          for (const r of hit) Object.assign(r, req.values, { decided_by: 'me@test', decided_at: '2026-12-30T10:00:01Z' });
          return res({ data: hit, error: null });
        }
        return res({ data: rows, error: null });
      },
    };
    return q;
  };
  return { from, rows, log };
}
const A = '11111111-1111-4111-8111-111111111111';

test('a highlight is a new proposal, then approved by the same person: the current one', async () => {
  const db = fakeDb();
  const row = await makeProcessData(db).saveHighlight({ client_id: A, text: '  לצלם רק באור יום  ' });
  assert.equal(row.status, 'approved');
  assert.equal(row.kind, 'דגש');
  assert.equal(row.text, 'לצלם רק באור יום', 'trimmed');
  assert.ok(row.decided_at);
  assert.deepEqual(db.log.map((r) => r.op), ['insert', 'update']);
  const ins = db.log[0];
  assert.equal(ins.table, 'process_proposals');
  assert.match(ins.values.id, /^web-dg-[0-9a-f-]{36}-[0-9a-z]+$/);
  assert.ok(ins.values.id.length <= 120);
  assert.ok(!('created_by' in ins.values) && !('decided_by' in ins.values) && !('source' in ins.values), 'the database stamps who and how');
  assert.deepEqual(db.log[1].values, { status: 'approved' }, 'only the decision is sent');
  assert.deepEqual(db.log[1].filters, [['id', ins.values.id], ['status', 'waiting']]);
});

test('checked before asking: empty, too long, a phone, money or a password; and the Hebrew errors', async () => {
  const db = fakeDb();
  const d = makeProcessData(db);
  await assert.rejects(d.saveHighlight({ client_id: A, text: '   ' }), { message: TEXT_WORDS.empty });
  await assert.rejects(d.saveHighlight({ client_id: A, text: 'א'.repeat(161) }), { message: TEXT_WORDS.too_long });
  await assert.rejects(d.saveHighlight({ client_id: A, text: 'להתקשר 050-1234567' }), { message: TEXT_WORDS.personal });
  await assert.rejects(d.saveHighlight({ text: 'בלי לקוח' }), { message: WORDS.no_client });
  assert.equal(db.log.length, 0, 'nothing asked');
  await makeProcessData(fakeDb()).saveHighlight({ client_id: A, text: 'א'.repeat(160) });
  await assert.rejects(makeProcessData(fakeDb({ failInsert: { code: '42501', message: 'rls' } })).saveHighlight({ client_id: A, text: 'דגש' }), { message: WORDS.denied });
  await assert.rejects(makeProcessData(fakeDb({ failUpdate: { code: 'x', message: 'down' } })).saveHighlight({ client_id: A, text: 'דגש' }), { message: WORDS.save });
});

test('who edits: whom public.is_manager() lets (owners, Irit, Ofir, Lior); not Anna, Nadia or the others', () => {
  assert.deepEqual(HIGHLIGHT_EDITORS, ['irit', 'ofir', 'lior']);
  assert.ok(canEditHighlight({ me: null, scope: 'office', error: null }), 'an owner');
  for (const me of ['irit', 'ofir', 'lior']) assert.ok(canEditHighlight({ me, scope: 'office', error: null }), me);
  for (const me of ['anna', 'nadia', 'amit', 'omer', 'ilai', 'stav', 'yariv', 'eli']) assert.ok(!canEditHighlight({ me, scope: 'own', error: null }), me);
  assert.ok(!canEditHighlight(null) && !canEditHighlight({ error: 'x' }));
});
