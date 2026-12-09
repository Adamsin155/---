// "edit_contract" from Claude (the owner, 8-9.12.2026; docs/ops.md, section 160), driven whole through the mcp
// function's handler with a fake database: whoever builds contracts finds a contract that was sent and is not
// signed (by its number or the client's name; several: which one), reads it, gets a Hebrew preview, and only
// with dry_run false create-quote saves it as a new version of the same quote (revise + the hash it read). A
// signed one is refused. The client's details go to create-quote as the contract holds them, never shown.
// And the rules underneath (app/edit-sent-logic.js): applySentEdit, toAiText, stateFromSelection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler, claimsOf, GATE_HEADER } from '../supabase/functions/mcp/handler.js';
import { EDIT_CONTRACT_TOOL } from '../supabase/functions/mcp/write-tools.js';
import { applySentEdit, toAiText, stateFromSelection, mayEditSent, editSentUrl, editRefusalText, EDIT_KEYS } from '../app/edit-sent-logic.js';
import { editRefusal } from '../supabase/functions/create-quote/http.js';
import { emptySelection, normalizeSelection, buildQuoteModel, validateSelection } from '../app/pricing.js';
import { maxDiscountFor } from '../app/catalog.js';
import { DRAFT_SCHEMA } from '../app/mcp-draft.js';

const BASE = 'https://proj.supabase.co';
const NOW = Date.parse('2026-12-09T08:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenFor = (who) => `${b64({ alg: 'ES256' })}.${b64({
  sub: `id-${who}`, email: `${who}@astrateg.test`, role: 'authenticated', aud: 'authenticated', iss: `${BASE}/auth/v1`, exp: NOW / 1000 + 3600, client_id: 'claude-client',
})}.sig`;
const PEOPLE_ROWS = { owner: { person: null }, ofir: { person: 'ofir' }, ilai: { person: 'ilai' } };
// What must never come out: the client's phone, email and company number.
const CLIENT = { name: 'משה כהן', company: 'מוסך משה', companyId: '514000111', address: 'הרצל 3', phone: '050-7654321', email: 'moshe@garage.test', notes: '' };
const SECRETS = ['050-7654321', 'moshe@garage.test', '514000111'];
const H = (c) => c.repeat(64);

const REGULAR = { ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'natali' };
function quote(id, number, selection, extra = {}) {
  validateSelection(selection);
  const model = { ...buildQuoteModel(selection, CLIENT), number, createdAt: '2026-12-01T08:00:00Z' };
  return { id, number, status: 'sent', token: `tok-${id}`, client_name: CLIENT.name, company: CLIENT.company, created_at: '2026-12-01T08:00:00Z', expires_at: '2026-12-12T08:00:00Z', approval: 'none', doc_hash: H(id.slice(0, 1)), first_viewed_at: null, model, ...extra };
}
const store = () => ({
  quotes: [
    quote('a1', 'AST-2026-0201', REGULAR, { first_viewed_at: '2026-12-02T08:00:00Z' }),
    quote('b2', 'AST-2026-0202', REGULAR, { client_name: 'דנה לוי', company: 'פיצה דנה' }),
    quote('c3', 'AST-2026-0203', REGULAR, { client_name: 'דנה לוי', company: 'פיצה דנה' }),
    quote('d4', 'AST-2026-0204', REGULAR, { client_name: 'רות', company: 'שטיחי רות', status: 'signed' }),
  ],
});

function fakeUserClient(db, headers, log) {
  const who = claimsOf(String(headers.Authorization).replace(/^Bearer /, ''))?.sub?.replace(/^id-/, '');
  const me = PEOPLE_ROWS[who];
  function query(table) {
    let cols = null; let max = Infinity; let op = 'select';
    const filters = [];
    const q = {
      select(c) { cols = c; return q; },
      update() { op = 'update'; return q; },
      insert() { op = 'insert'; return q; },
      eq(k, v) { filters.push((r) => r[k] === v); return q; },
      in(k, vs) { filters.push((r) => vs.includes(r[k])); return q; },
      order() { return q; },
      limit(n) { max = n; return q; },
      then(ok, bad) {
        log.push({ method: op === 'select' ? 'GET' : 'WRITE', path: `/${table}`, cols });
        // An alias ("company:model->client->>company") reads the row's own field of that name.
        const pick = (r) => Object.fromEntries(cols.split(',').map((s) => s.trim().split(':')[0]).map((n) => [n, r[n] ?? null]));
        const out = op === 'select' ? (db[table] || []).filter((r) => filters.every((f) => f(r))).slice(0, max).map(pick) : [];
        return Promise.resolve({ data: out, error: null }).then(ok, bad);
      },
    };
    return q;
  }
  const rpcs = { is_office: () => !!me, my_person: () => me?.person ?? null, mcp_allowed: () => !!me, sees_income: () => me?.person === null, sees_money: () => me?.person === null };
  return {
    from: (t) => query(t),
    rpc: async (fn, args) => (fn in rpcs ? { data: rpcs[fn](args || {}), error: null } : { data: null, error: { code: 'PGRST202' } }),
    auth: { getUser: async () => ({ data: { user: me ? { id: `id-${who}`, email: `${who}@astrateg.test` } : null }, error: null }) },
  };
}
function world(opts = {}) {
  const db = store();
  const log = [];
  const fetched = [];
  const deps = {
    env: (k) => ({ SUPABASE_URL: BASE, SUPABASE_ANON_KEY: 'anon' })[k],
    serviceKey: () => 'service',
    now: () => NOW,
    log: () => {},
    fetch: async (url, init) => {
      fetched.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      if (opts.refuse) return new Response(JSON.stringify(editRefusal(opts.refuse)), { status: 409 });
      return new Response(JSON.stringify({ id: init.body && JSON.parse(init.body).revise, token: 'tok-a1', number: 'AST-2026-0201', version: 2, doc_hash: H('f') }), { status: 200 });
    },
    createClient: (_url, key, o) => {
      if (key === 'service') {
        return {
          rpc: async (fn) => (fn === 'mcp_gate_key' ? { data: 'the-gate-key', error: null } : { data: null, error: {} }),
          from: () => ({ insert: async () => ({ error: null }) }),
        };
      }
      return fakeUserClient(db, o.global.headers, log);
    },
  };
  return { handle: makeHandler(deps), db, log, fetched };
}
const call = async (w, who, args) => {
  const res = await w.handle(new Request('http://edge.local/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenFor(who)}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'edit_contract', arguments: args } }),
  }));
  assert.equal(res.status, 200);
  const { result } = await res.json();
  return { ...JSON.parse(result.content[0].text), isError: !!result.isError, raw: result.content[0].text };
};
const list = async (w, who) => (await (await w.handle(new Request('http://edge.local/mcp', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenFor(who)}` },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
}))).json()).result.tools;
const noSecrets = (text) => { for (const s of SECRETS) assert.ok(!String(text).includes(s), `leaked: ${s}`); };

test('who: whoever builds contracts lists and runs it; Ilai neither', async () => {
  const w = world();
  for (const who of ['owner', 'ofir']) {
    const t = (await list(w, who)).find((x) => x.name === 'edit_contract');
    assert.ok(t, who);
    assert.equal(t.annotations.readOnlyHint, false);
    assert.match(t.description, /dry_run: true/);
    assert.match(t.description, /NOT signed/);
  }
  assert.ok(!(await list(w, 'ilai')).some((x) => x.name === 'edit_contract'));
  assert.equal((await call(w, 'ilai', { contract: 'מוסך משה', dry_run: true })).code, 'not_allowed');
  assert.deepEqual(w.fetched, []);
  // The schema's changes are the draft's own fields, each one may also be null (back to the package's own).
  assert.deepEqual(Object.keys(EDIT_CONTRACT_TOOL.input_schema.properties.changes.properties), EDIT_KEYS);
  for (const k of EDIT_KEYS) assert.ok(k in DRAFT_SCHEMA.properties, k);
});

test('read, preview, then save on the same quote: revise and the hash it read; the details as the contract holds them', async () => {
  const w = world();
  // Read: the contract as it is, its link, nothing written, nothing private.
  const now = await call(w, 'ofir', { contract: 'מוסך משה', dry_run: true });
  assert.equal(now.isError, false, now.raw);
  assert.equal(now.contract.number, 'AST-2026-0201');
  assert.equal(now.contract.seen_by_client, true);
  assert.equal(now.contract.sign_link, 'https://app.astrateg.tech/q.html#t=tok-a1');
  assert.match(now.contract.document_words, /clauses/);
  noSecrets(now.raw);
  // The preview: what changes, before and after, nothing sent.
  const changes = { months: 6, specialClauses: ['הלקוח יקבל דוח ביצועים חודשי.'] };
  const pre = await call(w, 'ofir', { contract: 'AST-2026-0201', changes, dry_run: true });
  assert.equal(pre.dry_run, true, pre.raw);
  assert.match(pre.preview, /AST-2026-0201/);
  assert.match(pre.preview, /תקופה: 12 ← 6 חודשים/);
  assert.match(pre.preview, /דוח ביצועים חודשי/);
  assert.match(pre.preview, /אותו קישור/);
  assert.match(pre.preview, /הלקוח כבר פתח/);
  assert.equal(pre.summary.after.months, 6);
  noSecrets(pre.raw);
  assert.deepEqual(w.fetched, []);
  assert.deepEqual(w.log.filter((r) => r.method !== 'GET'), []);
  // Saved: create-quote with Ofir's token, the gate's key, revise and the hash; the stored details.
  const out = await call(w, 'ofir', { contract: 'AST-2026-0201', changes, dry_run: false });
  assert.equal(out.done, true, out.raw);
  const [req] = w.fetched;
  assert.equal(req.url, `${BASE}/functions/v1/create-quote`);
  assert.equal(req.headers.Authorization, `Bearer ${tokenFor('ofir')}`);
  assert.equal(req.headers[GATE_HEADER], 'the-gate-key');
  assert.equal(req.body.revise, 'a1');
  assert.equal(req.body.reviseHash, H('a'));
  assert.deepEqual(req.body.client, CLIENT);
  assert.equal(req.body.selection.custom.termMonths, 6);
  assert.equal(req.body.selection.custom.terms, 'הלקוח יקבל דוח ביצועים חודשי.');
  assert.equal(out.sign_link, 'https://app.astrateg.tech/q.html#t=tok-a1');
  assert.match(out.result, /הקישור שנשלח ללקוח לא השתנה/);
  assert.match(out.message, /עדכנו את הסכם ההתקשרות/);
  assert.match(out.whatsapp, /^https:\/\/wa\.me\/\?text=/);
  noSecrets(JSON.stringify({ ...out, message: undefined, whatsapp: undefined }));
  assert.deepEqual(w.log.filter((r) => r.method !== 'GET'), [], 'nothing written but through create-quote');
});

test('which one: several open for the name; a signed one refused; none found; nothing to change', async () => {
  const w = world();
  const many = await call(w, 'ofir', { contract: 'פיצה דנה', dry_run: true });
  assert.equal(many.code, 'ambiguous');
  assert.equal(many.candidates.length, 2);
  assert.match(many.candidates[0], /^AST-2026-020[23] · פיצה דנה/);
  assert.equal((await call(w, 'ofir', { contract: 'AST-2026-0203', dry_run: true })).contract.number, 'AST-2026-0203');
  const signed = await call(w, 'ofir', { contract: 'שטיחי רות', changes: { months: 6 }, dry_run: false });
  assert.equal(signed.code, 'signed');
  assert.match(signed.error, /נספח/);
  assert.equal((await call(w, 'ofir', { contract: 'אין כזה', dry_run: true })).code, 'not_found');
  assert.equal((await call(w, 'ofir', { contract: 'מוסך משה', changes: {}, dry_run: true })).code, 'nothing_to_change');
  assert.equal((await call(w, 'ofir', { contract: 'מוסך משה', changes: { months: 12 }, dry_run: true })).code, 'nothing_to_change');
  assert.equal((await call(w, 'ofir', { contract: 'מוסך משה', changes: { vault: 1 }, dry_run: true })).code, 'unknown_field');
  assert.equal((await call(w, 'ofir', { contract: 'מוסך משה', changes: { specialClauses: ['טלפון 0529998888'] }, dry_run: true })).code, 'personal_details');
  assert.deepEqual(w.fetched, []);
});

test('create-quote refuses (signed meanwhile, changed meanwhile): said in Hebrew, nothing claimed', async () => {
  for (const [msg, code] of [['quote already signed', 'signed'], ['quote changed', 'changed'], ['quote not found', 'gone']]) {
    const w = world({ refuse: msg });
    const out = await call(w, 'ofir', { contract: 'מוסך משה', changes: { months: 6 }, dry_run: false });
    assert.equal(out.code, code, out.raw);
    assert.equal(out.isError, true);
  }
});

// ── The rules (app/edit-sent-logic.js) ──
test('applySentEdit: each change onto the saved choices, checked by the engine', () => {
  const saved = normalizeSelection({ ...REGULAR, discount: 10000 });
  const r = applySentEdit(saved, { months: 6, quantities: [{ key: 'videos', value: 20 }], extraLines: [{ label: 'דף נחיתה', qty: 1 }], specialClauses: ['א.', 'ב.'] });
  assert.equal(r.error, undefined, JSON.stringify(r));
  assert.deepEqual([r.selection.custom.termMonths, r.selection.custom.qty.videos, r.selection.custom.lines[0].label, r.selection.custom.terms], [6, 20, 'דף נחיתה', 'א.\nב.']);
  assert.equal(r.selection.discount, 10000, 'a regular discount stays where it was');
  // Back to the package's own.
  const back = applySentEdit(r.selection, { months: null, extraLines: [], specialClauses: [] });
  assert.equal(back.selection.custom?.termMonths, undefined);
  assert.equal(back.selection.custom?.lines, undefined);
  assert.equal(back.selection.custom?.terms, undefined);
  // A discount above the package's limit sits in the custom contract.
  const big = applySentEdit(saved, { discount: maxDiscountFor('social') + 100 });
  assert.equal(big.selection.custom.discount, maxDiscountFor('social') + 100);
  // Words: a part replaced, then put back.
  const t = applySentEdit(saved, { text: { clauses: [{ title: 'התמורה', items: ['{{2.1}}', 'הלקוח ישלם בהעברה בנקאית.'] }] } });
  assert.equal(t.error, undefined, JSON.stringify(t));
  assert.ok(t.selection.custom.text.clauses);
  assert.deepEqual(toAiText(t.selection.custom.text).clauses, t.selection.custom.text.clauses);
  assert.equal(applySentEdit(t.selection, { text: { clauses: null } }).selection.custom?.text, undefined);
  // Refused.
  assert.equal(applySentEdit(saved, { months: 99 }).error, 'bad_input');
  assert.equal(applySentEdit(saved, { addons: ['nothing'] }).error, 'bad_input');
  assert.equal(applySentEdit(saved, { quantities: [{ key: 'x', value: 1 }] }).error, 'bad_input');
  assert.equal(applySentEdit(saved, { text: { clauses: [{ title: 'מחיר', items: ['5,000 ₪ לחודש'] }] } }).error, 'money_in_text');
  assert.equal(applySentEdit(saved, null).error, 'bad_input');
});

test('stateFromSelection: what the builder sends back makes the same document', () => {
  // The builder's own way back (selectionToSend in app/builder.js), for a manager.
  const toSend = (st) => {
    const { custom: c, edit = {}, ...rest } = st;
    const e = { ...(Number.isInteger(edit.price) ? { price: edit.price } : {}), ...(edit.name ? { packageName: edit.name } : {}), ...(edit.inf ? { influencerName: edit.inf } : {}) };
    if (!c) return Object.keys(e).length ? normalizeSelection({ ...rest, custom: e }) : rest;
    const { price: _p, ...e2 } = e;
    return normalizeSelection({ ...rest, discount: 0, custom: { ...c, discount: rest.discount || 0, ...e2 } });
  };
  const cases = [
    REGULAR,
    normalizeSelection({ ...REGULAR, discount: 15000 }),
    normalizeSelection({ ...REGULAR, custom: { price: 300000, packageName: 'חבילה מיוחדת' } }),
    normalizeSelection({ ...REGULAR, custom: { qty: { videos: 20 }, price: 350000, discount: 50000, terms: 'תנאי.' } }),
    normalizeSelection({ ...REGULAR, paid: ['photographer'], custom: { noInfluencer: true, qty: { videos: 0, graphics: 0 }, price: 490000, addonsIncluded: true, lines: [{ label: 'דפי נחיתה', qty: 2 }], discount: 0 } }),
  ];
  for (const sel of cases) {
    const st = stateFromSelection(sel);
    const back = toSend(st);
    assert.deepEqual(buildQuoteModel(back, CLIENT), buildQuoteModel(sel, CLIENT), JSON.stringify(sel));
  }
  assert.deepEqual(stateFromSelection(REGULAR).edit, {});
  assert.equal(stateFromSelection(cases[2]).custom, undefined, 'the managers\' price: a regular quote');
  assert.equal(stateFromSelection(cases[3]).discount, 50000);
});

test('who may be edited, the address, the refusals in Hebrew', () => {
  assert.equal(mayEditSent({ status: 'sent' }), true);
  for (const q of [{ status: 'signed' }, { status: 'cancelled' }, { status: 'sent', legacy: true }, { status: 'sent', manual: true }, null]) assert.equal(mayEditSent(q), false);
  assert.equal(editSentUrl({ id: 'a b' }), 'index.html?revise=a%20b');
  assert.deepEqual(editRefusal('quote already signed'), { error: 'this contract can no longer be changed', reason: 'signed' });
  assert.deepEqual(editRefusal('quote changed'), { error: 'this contract changed since it was opened', reason: 'changed' });
  assert.equal(editRefusal('something else'), null);
  assert.match(editRefusalText('this contract can no longer be changed'), /נחתם או בוטל/);
  assert.match(editRefusalText('this contract changed since it was opened'), /גרסה אחרת/);
  assert.equal(editRefusalText('x'), null);
});
