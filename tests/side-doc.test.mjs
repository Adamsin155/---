// "נספח" and "הסכם סיום" (the owner, 6.12.2026; docs/ops.md, section 158): app/side-doc.js and the
// contract-ai function's mode 'doc'. Run: node --test tests/side-doc.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSideWords, wordsToText, textToWords, sideDocModel, openingRecital, validateSideAi, sideUserMessage,
  SIDE_AI_SCHEMA, SIDE_AI_PROMPT, sideClient, SIDE_LIMITS,
} from '../app/side-doc.js';
import { makeHandler, buildDocRequest, MODEL } from '../supabase/functions/contract-ai/handler.js';
import { AI_TEXT_MAX } from '../app/contract-ai-logic.js';

const WORDS = {
  recitals: ['הואיל ובין הצדדים נחתם הסכם התקשרות מספר AST-2026-0147 (להלן: "ההסכם");'],
  clauses: [
    { title: 'ההחזר מאסטרטג לבית העסק', items: ['ביום 9.1.2027 תעביר אסטרטג לבית העסק 3,800 ₪ + מע״מ כחוק.'] },
    { title: 'כללי', items: ['למעט האמור בנספח זה, כל תנאי ההסכם נותרים בתוקף.'] },
  ],
};

test('the words: cleaned and checked; money may be written; nothing to sign without a clause', () => {
  const w = checkSideWords(WORDS);
  assert.deepEqual(w.problems, []);
  assert.equal(w.clauses[0].items[0], 'ביום 9.1.2027 תעביר אסטרטג לבית העסק 3,800 ₪ + מע״מ כחוק.');
  assert.ok(checkSideWords({ clauses: [] }).problems.includes('אין אף סעיף'));
  assert.ok(checkSideWords({ clauses: [{ title: 'א', items: ['<script>'] }] }).problems.some((p) => /תווים/.test(p)));
  assert.ok(checkSideWords({ clauses: [{ title: '', items: ['x'] }] }).problems.some((p) => /אין כותרת/.test(p)));
  assert.ok(checkSideWords({ clauses: [{ title: 'א', items: ['x'.repeat(SIDE_LIMITS.line + 1)] }] }).problems.some((p) => /ארוך/.test(p)));
});

test('the text the office edits, and back: the same words', () => {
  const text = wordsToText(WORDS);
  assert.match(text, /^מבוא:\nהואיל/);
  assert.match(text, /\n1\. ההחזר מאסטרטג לבית העסק\n/);
  assert.deepEqual(textToWords(text), WORDS);
  // A line typed with its own number ("1.1 …") stays a line of its clause.
  assert.deepEqual(textToWords('1. התשלום\n1.1 שורה ראשונה\n1.2 שורה שנייה'), { recitals: [], clauses: [{ title: 'התשלום', items: ['שורה ראשונה', 'שורה שנייה'] }] });
});

test('the model: the kind\'s title, the client from the card (the invoice name first), the parent contract', () => {
  const m = sideDocModel({ kind: 'termination', client: { name: 'דנה', business: 'מאפייה', invoice_name: 'מאפייה בע״מ', company_id: '512345678', phone: '050-0000000' }, parent: { number: 'AST-2026-0147', signedAt: '2026-08-01T10:00:00Z' }, words: WORDS });
  assert.equal(m.docTitle, 'הסכם סיום התקשרות');
  assert.deepEqual(m.client, { name: 'דנה', company: 'מאפייה בע״מ', companyId: '512345678', address: '' });
  assert.equal('phone' in m.client, false, 'no phone in the document');
  assert.equal(m.parent.number, 'AST-2026-0147');
  assert.throws(() => sideDocModel({ kind: 'other', client: {}, words: WORDS }));
  assert.match(openingRecital({ parent: { number: 'AST-2026-0147', signedAt: null } }), /מספר AST-2026-0147 \(להלן: "ההסכם"\);$/);
  assert.deepEqual(sideClient({ business: 'x' }).company, 'x');
});

test('the AI: a strict small schema, the kind and the contract in the message, the answer checked', () => {
  const req = buildDocRequest('addendum', 'החזר 3,800 ב־9.1', { business: 'מאפייה', parentNumber: 'AST-2026-0147', parentDate: '1.8.2026' });
  assert.equal(req.model, MODEL);
  assert.deepEqual(req.output_config.format, { type: 'json_schema', schema: SIDE_AI_SCHEMA });
  assert.equal(req.system[0].text, SIDE_AI_PROMPT);
  assert.match(req.messages[0].content, /Document: נספח להסכם ההתקשרות\nClient's business: מאפייה\nSigned agreement: AST-2026-0147 of 1\.8\.2026/);
  assert.match(sideUserMessage('termination', 'x'), /^Document: הסכם סיום התקשרות/);
  const v = validateSideAi({ ...WORDS, questions: ['מתי?', 'ועוד?', 'שלישית'] });
  assert.deepEqual(v.words, WORDS);
  assert.deepEqual(v.questions, ['מתי?', 'ועוד?']);
  assert.ok(validateSideAi(null).problems.length);
  assert.equal(AI_TEXT_MAX, 6000);
});

function world(reply) {
  const w = { calls: [], inserts: [] };
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', ANTHROPIC_API_KEY: 'sk-ant-secret' };
  const createClient = (url, k, opts) => ({
    auth: { getUser: async () => ({ data: { user: opts?.global?.headers?.Authorization ? { id: 'u-ofir', email: 'ofir@x' } : null } }) },
    rpc: async (fn) => (fn === 'is_office' ? { data: true, error: null } : { data: null, error: { message: 'no' } }),
    from: (t) => ({
      select: () => ({ eq: () => ({ gte: async () => ({ count: 0, error: null }) }) }),
      insert: (row) => ({ select: () => ({ single: async () => { w.inserts.push({ t, row }); return { data: { id: '11111111-1111-4111-8111-111111111111' }, error: null }; } }) }),
    }),
  });
  const makeClient = () => ({ beta: { messages: { create: async (params) => { w.calls.push(params); return reply; } } } });
  w.handle = makeHandler({ env: (k) => env[k], serviceKey: () => 's', createClient, makeClient, Errors: {}, log: () => {} });
  return w;
}
const post = (body) => new Request('https://db.example/functions/v1/contract-ai', { method: 'POST', headers: { Authorization: 'Bearer t', origin: 'https://app.astrateg.tech', 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('the function, mode doc: the words back, checked, and kept as a run; an unknown kind refused', async () => {
  const w = world({ id: 'm', model: MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ...WORDS, questions: [] }) }] });
  const res = await w.handle(post({ text: 'החזר 3,800 ב־9.1', mode: 'doc', kind: 'addendum', context: { parentNumber: 'AST-2026-0147' } }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual([body.mode, body.kind, body.words, body.questions, body.problems], ['doc', 'addendum', WORDS, [], []]);
  assert.deepEqual(w.calls[0], buildDocRequest('addendum', 'החזר 3,800 ב־9.1', { parentNumber: 'AST-2026-0147' }));
  assert.equal(w.inserts[0].row.result.mode, 'doc');
  const bad = world({});
  assert.equal((await bad.handle(post({ text: 'x', mode: 'doc', kind: 'wild' }))).status, 400);
  assert.equal(bad.calls.length, 0);
});

// Claude's create_side_document (supabase/functions/mcp/write-tools.js): the client by name, the words
// checked, a preview first, then public.create_client_doc with the person's own client.
import { runWrite, SIDE_DOC_TOOL } from '../supabase/functions/mcp/write-tools.js';
function mcpDb() {
  const calls = [];
  const clients = [{ id: 'c1', name: 'דנה', business: 'מאפיית הדגמה', quote_id: 'q1', status: 'active' }];
  const chain = (data) => { const c = { select: () => c, order: () => c, limit: () => c, eq: () => c, then: (r) => r({ data, error: null }) }; return c; };
  return {
    calls,
    from: (t) => chain(t === 'clients' ? clients : []),
    rpc: async (fn, args) => { calls.push({ fn, args }); return { data: { id: 'd1', number: 'AST-2026-0300', token: '33333333-3333-4333-8333-333333333333' }, error: null }; },
  };
}
test('Claude: a preview first, then the document and its signing link; a phone in the words refused', async () => {
  const db = mcpDb();
  const args = { client: 'מאפיית הדגמה', kind: 'addendum', recitals: WORDS.recitals, clauses: WORDS.clauses };
  const pre = JSON.parse((await runWrite({ db }, SIDE_DOC_TOOL.name, { ...args, dry_run: true })).text);
  assert.equal(pre.dry_run, true);
  assert.match(pre.preview, /^ייווצר נספח להסכם ההתקשרות למאפיית הדגמה, להסכם שנחתם במערכת/);
  assert.match(pre.preview, /1\. ההחזר מאסטרטג לבית העסק/);
  assert.equal(db.calls.length, 0, 'nothing made on a preview');
  const out = JSON.parse((await runWrite({ db }, SIDE_DOC_TOOL.name, { ...args, dry_run: false })).text);
  assert.equal(out.done, true);
  assert.equal(out.sign_link, 'https://app.astrateg.tech/q.html#d=33333333-3333-4333-8333-333333333333');
  assert.deepEqual([db.calls[0].fn, db.calls[0].args.p_client, db.calls[0].args.p_kind, db.calls[0].args.p_model.clauses], ['create_client_doc', 'c1', 'addendum', WORDS.clauses]);
  const bad = JSON.parse((await runWrite({ db: mcpDb() }, SIDE_DOC_TOOL.name, { ...args, clauses: [{ title: 'קשר', items: ['הטלפון 050-1234567'] }], dry_run: true })).text);
  assert.equal(bad.code, 'personal_details');
  const wrongKind = JSON.parse((await runWrite({ db: mcpDb() }, SIDE_DOC_TOOL.name, { ...args, kind: 'other', dry_run: true })).text);
  assert.equal(wrongKind.code, 'bad_input');
});

// create_contract's preview names every influencer of the contract on the package's line (6.12.2026:
// "סמיון, מישל ודניס" alone, with הצל only under "משפיענים נוספים").
test('Claude\'s create_contract: the package line names all the influencers', async () => {
  const out = JSON.parse((await runWrite({ db: mcpDb() }, 'create_contract', { dry_run: true,
    client: { company: 'עסק לבדיקה', company_id: '000000018' },
    contract: { mode: 'free', docType: 'agreement', influencer: 'simeon', alsoInfluencers: ['hatzel'], monthlyPrice: 390000 } })).text);
  assert.match(out.summary.package, /סמיון, מישל ודניס.*הצל/);
  assert.match(out.preview, /Social all in one · סמיון, מישל ודניס.*הצל, 12 חודשים/);
});
