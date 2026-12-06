// One-time charges in the builder (the owner, 6.12.2026; docs/ops.md, section 157), against the in-memory
// fake of tests/contract-ai-free-e2e.mjs: Ofir's "40,000 חד פעמי" with "בדיוק כמו שכתבתי" fills the
// "תשלומים חד פעמיים" box and a monthly price of 0; a one-time line typed key by key (a mistake taken back
// with Backspace) on a 1280 Chromium and on an iPhone 13 (WebKit); the summary, the bottom bar, the
// preview (never "0 ₪ לחודש"), the link; no sideways scroll, 44px targets, 16px inputs. Screenshots with [outDir].
// Run: npx http-server -p 8418 -s -c-1 . &  then  BASE_URL=http://localhost:8418/ node tests/once-payment-e2e.mjs [outDir]
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { watchCsp, noCspViolations } from './csp-watch.mjs';
import { withClientColumns } from './fake-clients.mjs';
import { validateSelection, normalizeSelection, exceptionOf, buildQuoteModel } from '../app/pricing.js';
import { validateFreeResult, validateAiResult } from '../app/contract-ai-logic.js';

const BASE = process.env.BASE_URL || 'http://localhost:8418/';
const OUT = process.argv[2] || null;
if (OUT) mkdirSync(OUT, { recursive: true });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// Thursday 29.10.2026, 10:00 in Jerusalem (an office day).
const NOW = new Date('2026-10-29T08:00:00Z');
const skew = NOW.getTime() - Date.now();
const serverNow = () => new Date(Date.now() + skew).toISOString();

const PEOPLE = { owner: null, irit: 'irit', ofir: 'ofir', stav: 'stav' };
const OFFICE = new Set([null, 'irit', 'ofir', 'lior', 'ilai']);
const users = new Map();
const staff = [];
for (const [k, person] of Object.entries(PEOPLE)) {
  const email = `${k}@astrateg.test`;
  users.set(email, { id: randomUUID(), email, aud: 'authenticated', role: 'authenticated', email_confirmed_at: NOW.toISOString() });
  staff.push({ email, person, vault: false });
}
const EXP = Math.floor(NOW / 1000) + 3 * 3600;
const jwtFor = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp: EXP })}.sig`;
const sessionFor = (u) => ({ access_token: jwtFor(u), token_type: 'bearer', expires_in: 3 * 3600, expires_at: EXP, refresh_token: `r-${u.id}`, user: u });
const userOf = (headers) => {
  const token = /^Bearer (.+)$/.exec(headers.authorization || '')?.[1];
  return [...users.values()].find((u) => jwtFor(u) === token) || null;
};
const personOf = (u) => staff.find((s) => s.email === u?.email)?.person;
const isOffice = (u) => !!u && staff.some((s) => s.email === u.email) && OFFICE.has(personOf(u));

// The texts, and what the model answers for each in free mode (structured outputs: every key).
const OFIR = 'תוציא לי הצעת מחיר 4,900 עם שתי דפי נחיתה\nסתיו מכירות: בלי משפיען 4,900 בחודש\nסתיו מכירות: צילום כל חודש 8 תכנים';
const TWO = 'שתי הצעות: אחת 4,900 בלי משפיען, אחת 6,500 עם נטלי';
const STAV = 'בלי משפיען 4,900 בחודש\nצילום כל חודש 8 תכנים\n2 דפי נחיתה';
const NO_CLIENT = { name: '', company: '', companyId: '', phone: '', email: '' };
const draft = (o) => ({
  title: '', docType: null, influencer: null, tier: null, monthlyPrice: null, priceIncludesVat: false, monthlyShoot: false, monthlyContents: null,
  quantities: [], addons: [], months: null, extraLines: [], specialClauses: [], discount: null, client: NO_CLIENT, ...o,
});
const EXAMPLE = draft({ title: '4,900 בלי משפיען', docType: 'quote', influencer: 'none', monthlyPrice: 490000, monthlyShoot: true, monthlyContents: 8, extraLines: [{ label: 'דפי נחיתה', qty: 2, monthly: null }] });
const ONCE = 'חוזה נטלי דדון רגיל 12 חודשים, תשלום חד פעמי 40,000 + מע"מ בהעברה בנקאית מראש עם החתימה.';
const FREE_ANSWERS = {
  [ONCE]: { drafts: [draft({ title: 'נטלי חד פעמי', docType: 'agreement', influencer: 'natali', monthlyPrice: 0, months: 12,
    once: [{ label: 'תמורה לכל תקופת ההתקשרות', qty: null, amount: 4000000 }], specialClauses: ['התשלום יתבצע בהעברה בנקאית מראש, עם החתימה על ההסכם.'] })], questions: [], notes: null },
  [OFIR]: { drafts: [EXAMPLE], questions: [], notes: 'המחיר שנכתב הוא המחיר החודשי לפני מע״מ, והכול כלול בו.' },
  [TWO]: {
    drafts: [
      draft({ title: '4,900 בלי משפיען', docType: 'quote', influencer: 'none', monthlyPrice: 490000 }),
      draft({ title: '6,500 עם נטלי', docType: 'quote', influencer: 'natali', tier: 'social', monthlyPrice: 650000 }),
    ],
    questions: [], notes: null,
  },
  // Stav's words: no document in them, so the one he chose stays.
  [STAV]: { drafts: [{ ...EXAMPLE, title: '', docType: null }], questions: [], notes: null },
};

const quotes = [];
const runs = [];
const calls = [];
const deals = [];
let seq = 80;

async function contractAi(body, me, json) {
  calls.push({ contractAi: body });
  if (!me) return json(401, { error: 'not signed in' });
  if (!isOffice(me)) return json(403, { error: 'not staff: contracts are prepared by the office' });
  await new Promise((r) => setTimeout(r, 350)); // the model takes a moment: the busy state shows
  const text = String(body?.text || '').trim();
  if (body?.mode === 'free') {
    const { result, dropped } = validateFreeResult(FREE_ANSWERS[text] || { drafts: [], questions: ['לא הובן מה נמכר.'], notes: null });
    const runIds = result.drafts.map(() => { const r = { id: randomUUID(), user_id: me.id, status: 'ok', created_at: serverNow() }; runs.push(r); return r.id; });
    return json(200, { mode: 'free', runId: runIds[0] ?? null, runIds, result, dropped, model: 'claude-sonnet-5-5' });
  }
  const { result, dropped } = validateAiResult({ questions: ['לא הובן מה נמכר.'] });
  return json(200, { runId: null, result, dropped, model: 'claude-sonnet-5-5' });
}

// create-quote: validates, computes the model, stores; never pending since 29.10.2026.
function createQuote(body, me, json) {
  calls.push({ createQuote: body });
  if (!me) return json(401, { error: 'not signed in' });
  let selection;
  try { validateSelection(body.selection); selection = normalizeSelection(body.selection); } catch (e) { return json(400, { error: e.message }); }
  const exceptions = exceptionOf(selection);
  const ai = !!body.aiRun && runs.some((r) => r.id === body.aiRun && r.user_id === me.id) && !quotes.some((q) => q.ai_run_id === body.aiRun);
  const model = buildQuoteModel(selection, body.client);
  const q = {
    id: randomUUID(), token: randomUUID(), number: `AST-2026-${String(++seq).padStart(4, '0')}`, created_at: serverNow(), created_by: me.id, created_by_email: me.email,
    model: { ...model }, client_name: model.client.name, monthly_gross_agorot: model.totals.monthlyGross, term_gross_agorot: model.totals.termGross, status: 'sent',
    first_viewed_at: null, signed_at: null, signer_name: null, approval: 'none', approval_by: null, approval_note: null, approval_at: null,
    exceptions: exceptions.length ? exceptions : null, prepared_by: ai ? 'ai' : null, ai_run_id: ai ? body.aiRun : null,
    expires_at: new Date(Date.parse(serverNow()) + model.validHours * 3600e3).toISOString(),
  };
  q.model.number = q.number;
  quotes.push(q);
  return json(200, { id: q.id, token: q.token, number: q.number, created_at: q.created_at, approval: 'none', ...(ai ? { prepared_by: 'ai' } : {}) });
}

// deal_requests as the table answers (row level security, the stamping trigger, the checks).
function dealsRoute(req, url, me, json) {
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const filters = [...url.searchParams.entries()].filter(([k]) => !['select', 'order', 'limit'].includes(k));
  const match = (d) => filters.every(([k, v]) => (v.startsWith('eq.') ? String(d[k]) === v.slice(3) : true));
  const mine = (d) => isOffice(me) || (personOf(me) === 'stav' && d.created_by_email === me.email);
  const one = (req.headers().accept || '').includes('vnd.pgrst.object');
  const out = (rows) => (one ? (rows.length ? json(200, rows[0]) : json(406, { message: 'no rows' })) : json(200, rows));
  if (req.method() === 'GET') return out(deals.filter(mine).filter(match).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
  if (req.method() === 'POST') {
    calls.push({ insert: body });
    if (personOf(me) !== 'stav') return json(403, { code: '42501', message: 'new row violates row-level security policy' });
    // The checks of 20261118100000_no_manager_approval.sql.
    const c = body.custom;
    const okCustom = c == null || (Object.keys(c).every((k) => k === 'text') && typeof c.text === 'string' && c.text.trim().length >= 1 && c.text.length <= 2000);
    if (!okCustom || !(body.doc_type == null || ['agreement', 'quote'].includes(body.doc_type))) return json(400, { code: '23514', message: 'new row violates check constraint' });
    const d = { ...body, id: randomUUID(), created_at: serverNow(), created_by_email: me.email, seller: 'stav', status: 'pending', quote_id: null, sent_at: null, signed_at: null, status_by_email: null };
    deals.push(d);
    return out([d]);
  }
  if (req.method() === 'PATCH') {
    calls.push({ update: body, where: Object.fromEntries(filters) });
    if (!isOffice(me)) return out([]);
    const rows = deals.filter(match);
    for (const d of rows) {
      Object.assign(d, body);
      if (body.quote_id && d.status === 'pending') { d.status = 'sent'; d.sent_at = serverNow(); }
    }
    return out(rows);
  }
  return json(405, {});
}

const quoteRow = (q) => ({
  ...q, tier: q.model.package.tierName, influencer: q.model.package.influencer, doc: q.model.docTitle, signable: String(q.model.signable),
  phone: q.model.client.phone, email: q.model.client.email, company: q.model.client.company, term: String(q.model.termMonths), valid: String(q.model.validHours),
});
const view = (q) => ({
  number: q.number, createdAt: q.created_at, model: q.model, docHash: 'ab'.repeat(32), expiresAt: q.expires_at, expired: false,
  consentText: `קראתי ואני מאשר/ת את הסכם ההתקשרות ${q.number}`, signatureHash: null, status: q.status, signerName: null, signedAt: null, signaturePng: null,
});

async function fakeSupabase(route) {
  const req = route.request();
  const url = new URL(req.url());
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const json = (status, data) => route.fulfill({
    status, contentType: 'application/json', body: JSON.stringify(data),
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
  });
  if (req.method() === 'OPTIONS') return json(200, {});
  const p = url.pathname;
  const me = userOf(req.headers());
  if (p === '/auth/v1/token') {
    const u = users.get(String(body?.email || '').toLowerCase());
    if (!u || body.password !== 'correct-horse') return json(400, { error: 'invalid_grant', msg: 'Invalid login credentials' });
    return json(200, sessionFor(u));
  }
  if (p === '/auth/v1/user') return me ? json(200, me) : json(401, { msg: 'invalid JWT' });
  if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  if (p === '/functions/v1/contract-ai') return contractAi(body, me, json);
  if (p === '/functions/v1/create-quote') return createQuote(body, me, json);
  if (p.startsWith('/rest/v1/rpc/')) {
    const name = p.slice('/rest/v1/rpc/'.length);
    if (name === 'is_staff') return json(200, !!me && staff.some((s) => s.email === me.email));
    if (name === 'is_office') return json(200, isOffice(me));
    if (name === 'deal_take') {
      const d = deals.find((x) => x.id === body.p_id);
      const who = personOf(me);
      if (!d.taken_by && d.status === 'pending' && ['irit', 'ofir'].includes(who)) Object.assign(d, { taken_by: who, taken_at: serverNow() });
      return json(200, { ok: !d.taken_by || d.taken_by === who, taken_by: d.taken_by ?? null, status: d.status });
    }
    if (name === 'my_person') return json(200, personOf(me) ?? null);
    if (name === 'get_quote') {
      const q = quotes.find((x) => x.token === body.p_token);
      if (!q) return json(200, null);
      if (!me) q.first_viewed_at ||= serverNow();
      return json(200, view(q));
    }
    return json(200, []);
  }
  if (!me) return json(401, { message: 'permission denied' });
  const m = /^\/rest\/v1\/(\w+)$/.exec(p);
  if (!m) return json(404, { message: 'not found' });
  const many = (rows) => ((req.headers().accept || '').includes('vnd.pgrst.object') ? (rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116' })) : json(200, rows));
  if (m[1] === 'deal_requests') return dealsRoute(req, url, me, json);
  if (m[1] === 'quotes') return many(isOffice(me) ? quotes.map(quoteRow).reverse() : []);
  if (m[1] === 'staff') {
    const eq = url.searchParams.get('email');
    return many(eq?.startsWith('eq.') ? staff.filter((s) => s.email === eq.slice(3)) : staff);
  }
  return many([]);
}

const errors = [];
const watch = (page) => {
  page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => errors.push(String(e)));
  watchCsp(page);
  page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  page.on('dialog', (d) => d.accept());
};
async function newPage(browser, options) {
  // No service worker: in WebKit its requests would not pass through the fake below.
  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block', ...options });
  await ctx.clock.install({ time: new Date(serverNow()) });
  await ctx.route('https://czncjzziqrqtezpwxxpz.supabase.co/**', withClientColumns(fakeSupabase, { clients: () => [], staff: () => staff }));
  const page = await ctx.newPage();
  watch(page);
  return page;
}
async function signIn(page, who, path = 'quotes.html', ready = '#list-block') {
  await page.goto(`${BASE}${path}`);
  await page.fill('#lg-email', `${who}@astrateg.test`);
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
  if (ready) await page.locator(ready).first().waitFor();
  // The sign-in card's goodbye (the door) is over before anything is looked at.
  await page.waitForFunction(() => !document.querySelector('#lg-email')?.offsetParent, null, { timeout: 15000 });
  await page.waitForTimeout(400);
}
async function freshBuilder(page, doc = 'agreement') {
  await page.goto(`${BASE}index.html`);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.locator(`#start-${doc}`).click();
  await page.locator('#ai-box').waitFor();
}
// Key by key, as a person types (a new line is Enter, as on a phone's keyboard).
async function typeKeys(page, sel, value) {
  await page.locator(sel).click();
  await page.keyboard.type(value, { delay: 6 });
  assert.equal(await page.locator(sel).inputValue(), value);
}
// The switch "בדיוק כמו שכתבתי": a tap on its label.
async function freeOn(page, tap = false) {
  assert.equal(await page.locator('#ai-free').isChecked(), false, 'off by default: the catalog mode stays the default');
  await page.locator('label.ai-free')[tap ? 'tap' : 'click']();
  assert.equal(await page.locator('#ai-free').isChecked(), true);
  assert.equal(await text(page, '#ai-go'), 'הכנה בדיוק כמו שכתבתי');
  assert.ok(await page.locator('#ai-free-hint').isVisible());
}
const shot = async (page, name, fullPage = false) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage }); };
const text = (page, sel) => page.locator(sel).first().innerText();
const texts = (page, sel) => page.locator(sel).allInnerTexts();
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const smallTargets = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5)
  .map((el) => `${el.id || el.className || el.textContent.trim().slice(0, 20)}:${Math.round(el.getBoundingClientRect().height)}`), sel);
const lastCreate = () => calls.filter((c) => c.createQuote).at(-1).createQuote;
let passed = 0;
async function step(name, fn) {
  try { await fn(); } catch (err) {
    console.error(`not ok - ${name}\n  page errors: ${JSON.stringify(errors)}\n  last calls: ${JSON.stringify(calls.slice(-2)).slice(0, 900)}`);
    throw err;
  }
  passed += 1;
  console.log(`ok - ${name}`);
}


let exitCode = 0;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const ofir = await newPage(browser, { viewport: { width: 1280, height: 900 } });
  await signIn(ofir, 'ofir');
  await step('"40,000 חד פעמי": the one-time box, a monthly price of 0, the totals, the summary', async () => {
    await freshBuilder(ofir, 'agreement');
    await ofir.locator('#c-name').fill('רות');
    await ofir.locator('#c-companyid').fill('512345678');
    await freeOn(ofir);
    await typeKeys(ofir, '#ai-text', ONCE);
    await ofir.locator('#ai-go').click();
    await ofir.locator('#ai-result:not([hidden])').waitFor();
    assert.equal(await ofir.locator('#custom-price').inputValue(), '0');
    assert.equal(await ofir.locator('#co-label-0').inputValue(), 'תמורה לכל תקופת ההתקשרות');
    assert.equal(await ofir.locator('#co-amount-0').inputValue(), '40000');
    assert.ok(await ofir.locator('#custom-once-ai').isVisible());
    assert.ok((await texts(ofir, '#ai-summary li')).includes('אין תשלום חודשי: כל התמורה בתשלום חד פעמי'));
    assert.equal(await text(ofir, '#t-ynet'), '40,000 ₪');
    assert.equal(await text(ofir, '#t-ygross'), '47,200 ₪');
    assert.match(await text(ofir, '#sum-lines'), /תמורה לכל תקופת ההתקשרות · חד פעמי/);
    assert.equal(await noSideScroll(ofir), true);
    await ofir.locator('#custom-once').scrollIntoViewIfNeeded();
    await shot(ofir, '01-once-builder-1280');
  });
  await step('a one-time line typed key by key, a mistake taken back with Backspace', async () => {
    await ofir.locator('#custom-add-once').click();
    assert.equal(await ofir.evaluate(() => document.activeElement.id), 'co-label-1');
    await ofir.keyboard.type('סטוריז אצל נטליX', { delay: 20 });
    await ofir.keyboard.press('Backspace');
    assert.equal(await ofir.locator('#co-label-1').inputValue(), 'סטוריז אצל נטלי');
    await typeKeys(ofir, '#co-qty-1', '3');
    await ofir.locator('#co-amount-1').click();
    await ofir.keyboard.type('180009', { delay: 20 });
    await ofir.keyboard.press('Backspace');
    assert.equal(await ofir.locator('#co-amount-1').inputValue(), '18000');
    assert.equal(await text(ofir, '#t-ynet'), '58,000 ₪');
    await shot(ofir, '02-once-typed-1280');
  });
  await step('the preview says a one-time payment, never "0 ₪ לחודש"; the link', async () => {
    await ofir.locator('#btn-preview').click();
    await ofir.locator('#dlg-preview[open]').waitFor();
    const doc = await ofir.locator('#preview-body').innerText();
    assert.match(doc, /תשלום חד פעמי/);
    assert.match(doc, /58,000 ₪ \+ מע״מ כחוק, בתשלום חד פעמי, עבור כל תקופת ההתקשרות \(12 חודשים\)/);
    assert.doesNotMatch(doc, /(^|[^0-9,])0 ₪/m, 'no 0 ₪ anywhere in the document');
    assert.equal(await text(ofir, '#t-grand-label'), 'חד פעמי, כולל מע״מ');
    assert.equal(await text(ofir, '#t-mgross'), '68,440 ₪');
    await shot(ofir, '03-once-preview-1280');
    await ofir.locator('#preview-body').evaluate((el) => el.querySelector('.qd-pricing')?.scrollIntoView());
    await shot(ofir, '04-once-preview-pricing-1280');
    await ofir.locator('#dlg-preview .close').click();
    await ofir.locator('#btn-link').click();
    await ofir.locator('#dlg-share[open]').waitFor();
    const q = quotes.at(-1);
    assert.deepEqual([q.model.totals.monthlyNet, q.model.totals.onceNet, q.model.totals.termGross], [0, 5800000, 6844000]);
    assert.deepEqual(lastCreate().selection.custom.once, [{ label: 'תמורה לכל תקופת ההתקשרות', amount: 4000000 }, { label: 'סטוריז אצל נטלי', qty: 3, amount: 1800000 }]);
  });
} catch (err) { console.error(err); exitCode = 1; } finally { await browser.close(); }

if (!exitCode) {
  const safari = await webkit.launch();
  try {
    await step('iPhone 13 (WebKit): typing in the one-time box, 16px, 44px, nothing sideways', async () => {
      const p = await newPage(safari, { ...devices['iPhone 13'] });
      await signIn(p, 'ofir');
      await freshBuilder(p, 'agreement');
      await p.locator('#custom-on').check().catch(() => {});
      await p.locator('#custom-add-once').scrollIntoViewIfNeeded();
      await p.locator('#custom-add-once').tap();
      await p.locator('#co-label-0').tap();
      await p.keyboard.type('אתר תדמיתX', { delay: 20 });
      await p.keyboard.press('Backspace');
      assert.equal(await p.locator('#co-label-0').inputValue(), 'אתר תדמית');
      await p.locator('#co-amount-0').tap();
      await p.keyboard.type('50000', { delay: 20 });
      await p.keyboard.press('Backspace');
      assert.equal(await p.locator('#co-amount-0').inputValue(), '5000');
      for (const id of ['co-label-0', 'co-qty-0', 'co-amount-0']) assert.equal(await p.locator(`#${id}`).evaluate((el) => getComputedStyle(el).fontSize), '16px', id);
      assert.deepEqual(await smallTargets(p, '#custom-once input, #custom-once button, #custom-add-once'), []);
      assert.equal(await noSideScroll(p), true);
      await p.locator('#custom-once').scrollIntoViewIfNeeded();
      await shot(p, '05-once-iphone13');
      await p.context().close();
    });
  } catch (err) { console.error(err); exitCode = 1; } finally { await safari.close(); }
}
try { assert.deepEqual(errors, [], 'no page errors'); noCspViolations(); } catch (err) { console.error(err); exitCode = 1; }
console.log(`\n${passed} steps passed`);
process.exit(exitCode);
