// End-to-end check of editing a contract that was sent and is not signed yet, on the same link (the owner,
// 8-9.12.2026; docs/ops.md, section 160), against an in-memory fake of Supabase that answers as the database
// (public.quote_edit, get_quote, sign_quote with the version's hash; tested for real in
// tests/sql/edit-sent-quote.test.mjs) and the create-quote function (the engine runs in the fake: app/pricing.js):
//   - "הצעות שנשלחו": "עריכה" on a sent one, not on a signed one;
//   - the builder opens it as it was (a custom contract, its special terms, the client), "שמירת השינויים";
//     saved untouched it sends back the same choices, with revise and the hash it opened;
//   - a change typed key by key is saved on the same quote: the same link, the new version; the dialog says so;
//   - the client's page opened before the edit cannot sign the old words: it loads the new version, then signs;
//   - a signed one: no "עריכה", and the address refuses it; another save in between: said;
//   - phones (390) and the desktop (1366): nothing scrolls sideways.
// Run: python -m http.server 8111 (in the repository)  then
//      BASE_URL=http://localhost:8111/ node tests/edit-sent-e2e.mjs [outDir]
import { chromium, webkit, devices } from 'playwright';
import { watchCsp, noCspViolations } from './csp-watch.mjs';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { withClientColumns } from './fake-clients.mjs';
import { validateSelection, normalizeSelection, exceptionOf, buildQuoteModel, emptySelection } from '../app/pricing.js';

const BASE = process.env.BASE_URL || 'http://localhost:8111/';
const OUT = process.argv[2] || null;
if (OUT) mkdirSync(OUT, { recursive: true });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const NOW = new Date('2026-12-09T08:00:00Z');
const skew = NOW.getTime() - Date.now();
const serverNow = () => new Date(Date.now() + skew).toISOString();

const PEOPLE = { owner: null, irit: 'irit' };
const users = new Map();
const staff = [];
for (const [k, person] of Object.entries(PEOPLE)) {
  const email = `${k}@astrateg.test`;
  users.set(email, { id: randomUUID(), email, aud: 'authenticated', role: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z' });
  staff.push({ email, person, vault: false });
}
const EXP = Math.floor(NOW / 1000) + 3 * 3600;
const jwtFor = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp: EXP })}.sig`;
const sessionFor = (u) => ({ access_token: jwtFor(u), token_type: 'bearer', expires_in: 3 * 3600, expires_at: EXP, refresh_token: `r-${u.id}`, user: u });
const userOf = (headers) => {
  const token = /^Bearer (.+)$/.exec(headers.authorization || '')?.[1];
  return [...users.values()].find((u) => jwtFor(u) === token) || null;
};
const isOffice = (u) => !!u && staff.some((s) => s.email === u.email);

const CLIENT = { name: 'דנה לוי', company: 'קפה דנה', companyId: '514729938', address: 'הרצל 12, תל אביב', phone: '050-1234567', email: '', notes: '' };
const CUSTOM = normalizeSelection({ ...emptySelection(), docType: 'agreement', tier: 'social', influencer: 'simeon', custom: { qty: { videos: 30 }, termMonths: 6, terms: 'הלקוח רשאי לסיים את ההסכם אחרי 3 חודשים.', discount: 0 } });
const hashOf = (model) => createHash('sha256').update(JSON.stringify(model)).digest('hex');
const quotes = [];
const history = [];
const calls = [];
let seq = 300;
function make(selection, extra = {}) {
  validateSelection(selection);
  const model = buildQuoteModel(selection, CLIENT);
  const q = {
    id: randomUUID(), token: randomUUID(), number: `AST-2026-${++seq}`, created_at: serverNow(), created_by_email: 'irit@astrateg.test', status: 'sent',
    client_name: CLIENT.name, monthly_gross_agorot: model.totals.monthlyGross, term_gross_agorot: model.totals.termGross,
    first_viewed_at: null, signed_at: null, signer_name: null, signature_png: null, approval: 'none', approval_note: null,
    exceptions: exceptionOf(selection).length ? exceptionOf(selection) : null, version: 1, prepared_by: null, ...extra,
  };
  q.expires_at = new Date(Date.parse(q.created_at) + model.validHours * 3600e3).toISOString();
  q.model = { ...model, number: q.number, createdAt: q.created_at, validUntil: q.expires_at };
  q.doc_hash = hashOf(q.model);
  quotes.push(q);
  return q;
}

// create-quote with `revise` and public.quote_edit, as the migration and the function do.
function createQuote(body, me, json) {
  calls.push({ createQuote: body });
  if (!me) return json(401, { error: 'not signed in' });
  if (!isOffice(me)) return json(403, { error: 'not staff: quotes are prepared by the office' });
  let selection;
  try { validateSelection(body.selection); selection = normalizeSelection(body.selection); } catch (e) { return json(400, { error: e.message }); }
  if (!body.revise) return json(400, { error: 'this suite only edits' });
  const q = quotes.find((x) => x.id === body.revise);
  if (!q || q.status === 'cancelled') return json(409, { error: 'this contract can no longer be changed', reason: 'gone' });
  if (q.status === 'signed') return json(409, { error: 'this contract can no longer be changed', reason: 'signed' });
  if (body.reviseHash && body.reviseHash !== q.doc_hash) return json(409, { error: 'this contract changed since it was opened', reason: 'changed' });
  const model = buildQuoteModel(selection, body.client);
  if (!history.some((h) => h.quote_id === q.id)) history.push({ quote_id: q.id, version: q.version, model: q.model });
  q.version += 1;
  q.expires_at = new Date(Date.parse(serverNow()) + model.validHours * 3600e3).toISOString();
  q.model = { ...model, number: q.number, createdAt: q.created_at, validUntil: q.expires_at };
  q.doc_hash = hashOf(q.model);
  Object.assign(q, { client_name: model.client.name, monthly_gross_agorot: model.totals.monthlyGross, term_gross_agorot: model.totals.termGross, exceptions: exceptionOf(selection).length ? exceptionOf(selection) : null });
  history.push({ quote_id: q.id, version: q.version, model: q.model, by: me.email });
  return json(200, { id: q.id, number: q.number, created_at: q.created_at, approval: 'none', version: q.version, token: q.token, doc_hash: q.doc_hash, expires_at: q.expires_at });
}
const view = (q) => ({
  number: q.number, createdAt: q.created_at, model: q.model, docHash: q.doc_hash, expiresAt: q.expires_at, expired: false,
  consentText: `קראתי ואני מאשר/ת את הסכם ההתקשרות ${q.number}`, signatureHash: q.signature_png ? 'cd'.repeat(32) : null,
  status: q.status, signerName: q.signer_name, signedAt: q.signed_at, signaturePng: q.signature_png,
});
function rpc(name, body, me, json) {
  if (name === 'is_staff' || name === 'is_office') return json(200, isOffice(me));
  if (name === 'get_quote') {
    const q = quotes.find((x) => x.token === body.p_token);
    if (!q || q.status === 'cancelled') return json(200, null);
    if (!me) q.first_viewed_at ||= serverNow();
    return json(200, view(q));
  }
  if (name === 'sign_quote') {
    calls.push({ sign: body });
    const q = quotes.find((x) => x.token === body.p_token);
    if (!q || q.status === 'cancelled') return json(404, { code: 'P0002', message: 'quote not found' });
    if (q.status === 'signed') return json(409, { code: '23505', message: 'quote already signed' });
    if (body.p_doc_hash !== q.doc_hash) return json(409, { code: '40001', message: 'quote changed' });
    Object.assign(q, { status: 'signed', signer_name: body.p_name.trim(), signed_at: serverNow(), signature_png: body.p_signature });
    return json(200, view(q));
  }
  if (name === 'cancel_quote') { const q = quotes.find((x) => x.id === body.p_id); if (q) q.status = 'cancelled'; return json(200, null); }
  return json(200, []);
}
const filtersOf = (url) => [...url.searchParams.entries()].filter(([k]) => !['select', 'order', 'limit', 'offset'].includes(k));
const matcher = (filters) => (row) => filters.every(([k, v]) => (v.startsWith('eq.') ? String(row[k]) === v.slice(3) : true));
const answer = (req, json) => (rows) => ((req.headers().accept || '').includes('vnd.pgrst.object')
  ? (rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116', message: 'no rows' })) : json(200, rows));
const quoteRow = (q) => ({
  ...q, tier: q.model.package.tierName, influencer: q.model.package.influencer, doc: q.model.docTitle, signable: String(q.model.signable),
  phone: q.model.client.phone, email: q.model.client.email, company: q.model.client.company, term: String(q.model.termMonths), valid: String(q.model.validHours),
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
    const u = users.get(String(body.email || '').toLowerCase());
    if (!u || body.password !== 'correct-horse') return json(400, { error: 'invalid_grant', msg: 'Invalid login credentials' });
    return json(200, sessionFor(u));
  }
  if (p === '/auth/v1/user') return me ? json(200, me) : json(401, { msg: 'invalid JWT' });
  if (p === '/functions/v1/create-quote') return createQuote(body, me, json);
  if (p.startsWith('/rest/v1/rpc/')) return rpc(p.slice('/rest/v1/rpc/'.length), body || {}, me, json);
  if (!me) return json(401, { message: 'permission denied' });
  const m = /^\/rest\/v1\/(\w+)$/.exec(p);
  if (!m) return json(404, { message: 'not found' });
  if (m[1] === 'quotes') return answer(req, json)(isOffice(me) ? quotes.filter(matcher(filtersOf(url))).map(quoteRow).reverse() : []);
  if (m[1] === 'staff') {
    const eq = url.searchParams.get('email');
    return answer(req, json)(eq?.startsWith('eq.') ? staff.filter((s) => s.email === eq.slice(3)) : staff);
  }
  return answer(req, json)([]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const errors = [];
async function newPage(viewport = { width: 1366, height: 900 }, on = browser, device = {}) {
  const ctx = await on.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem', viewport, serviceWorkers: 'block', ...device });
  await ctx.clock.install({ time: new Date(serverNow()) });
  await ctx.route('https://czncjzziqrqtezpwxxpz.supabase.co/**', withClientColumns(fakeSupabase, { clients: () => [], staff: () => staff }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(String(e)));
  watchCsp(page);
  page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text()); });
  page.on('dialog', (d) => d.accept());
  return page;
}
async function signIn(page, path, who) {
  await page.goto(`${BASE}${path}`);
  await page.fill('#lg-email', `${who}@astrateg.test`);
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
}
const shot = async (page, name, fullPage = false) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage }); };
// The sign-in card leaves with its door animation: the screen after it.
const settled = async (page) => { await page.locator('#login-block').waitFor({ state: 'hidden' }); await page.waitForTimeout(1200); };
const text = (page, sel) => page.locator(sel).first().innerText();
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
let passed = 0;
async function step(name, fn) {
  try { await fn(); } catch (err) {
    console.error(`not ok - ${name}\n  page errors: ${JSON.stringify(errors)}\n  last calls: ${JSON.stringify(calls.slice(-2)).slice(0, 900)}`);
    throw err;
  }
  passed += 1;
  console.log(`ok - ${name}`);
}
const lastCreate = () => calls.filter((c) => c.createQuote).at(-1).createQuote;
async function drawAndSign(page, name) {
  await page.locator('#s-name').fill(name);
  await page.locator('#pad').scrollIntoViewIfNeeded();
  const box = await page.locator('#pad').boundingBox();
  await page.mouse.move(box.x + 40, box.y + 80);
  await page.mouse.down();
  for (let i = 0; i <= 20; i += 1) await page.mouse.move(box.x + 40 + i * 9, box.y + 80 - Math.sin(i / 3) * 25);
  await page.mouse.up();
  await page.locator('#s-consent').check();
  await page.locator('#btn-sign').click();
}

let exitCode = 0;
try {
  const sent = make(CUSTOM);
  const signed = make({ ...emptySelection(), docType: 'agreement' }, { client_name: 'רות', status: 'signed', signed_at: serverNow(), signer_name: 'רות' });
  const irit = await newPage();
  await signIn(irit, 'quotes.html', 'irit');
  await irit.locator('#list-block').waitFor();

  await step('"הצעות שנשלחו": "עריכה" on the sent one, not on the signed one', async () => {
    const row = irit.locator('#rows tr', { hasText: sent.number });
    await row.waitFor();
    assert.deepEqual(await row.locator('.acts .btn').allInnerTexts(), ['תזכורת בוואטסאפ', 'עריכה', 'פתיחה', 'העתקת קישור', 'ביטול']);
    assert.equal(await row.locator('[data-act="edit"]').getAttribute('href'), `index.html?revise=${sent.id}`);
    // The signed one sits in its own tab: no "עריכה" anywhere for it.
    assert.equal(await irit.locator(`a[href="index.html?revise=${signed.id}"]`).count(), 0);
    assert.equal(await noSideScroll(irit), true);
    await settled(irit);
    await shot(irit, '01-quotes-desktop');
  });

  // The client opens the link before anything changes.
  const client = await newPage({ width: 390, height: 844 });
  await client.goto(`${BASE}q.html#t=${sent.token}`);
  await client.locator('#signbox').waitFor();
  const before = await client.locator('.qd-clauses').innerText();
  assert.match(before, /אחרי 3 חודשים/);

  await step('the builder opens it as it was; saved untouched it sends back the same choices, with revise and the hash', async () => {
    await irit.locator(`#rows tr:has-text("${sent.number}") [data-act="edit"]`).click();
    await irit.locator('#revise-note:not([hidden])').waitFor();
    assert.match(await text(irit, '#revise-note'), new RegExp(`עריכת הסכם ${sent.number} · הלקוח עוד לא חתם`));
    assert.equal(await text(irit, '#page-h1'), 'עריכת הסכם התקשרות');
    assert.equal(await text(irit, '#btn-link'), 'שמירת השינויים');
    assert.match(await text(irit, '#act-hint'), /נשאר אותו קישור/);
    assert.equal(await irit.locator('#c-company').inputValue(), 'קפה דנה');
    assert.equal(await irit.locator('#custom-on').isChecked(), true);
    assert.equal(await irit.locator('#cq-videos').inputValue(), '30');
    assert.equal(await irit.locator('#custom-term').inputValue(), '6');
    assert.equal(await irit.locator('#custom-terms').inputValue(), 'הלקוח רשאי לסיים את ההסכם אחרי 3 חודשים.');
    assert.ok(await irit.locator('#ai-box').isHidden(), 'no AI preparation on an edit');
    assert.equal(await noSideScroll(irit), true);
    await shot(irit, '02-builder-edit-desktop');
    const hash = sent.doc_hash;
    await irit.locator('#btn-link').click();
    await irit.locator('#dlg-share[open]').waitFor();
    const req = lastCreate();
    assert.equal(req.revise, sent.id);
    assert.equal(req.reviseHash, hash);
    assert.deepEqual(normalizeSelection(req.selection), CUSTOM, 'the same choices back');
    assert.equal(sent.version, 2);
    assert.equal(await text(irit, '#sh-h'), 'השינויים נשמרו');
    assert.match(await text(irit, '#sh-edited'), /הקישור שכבר נשלח ללקוח לא השתנה/);
    assert.ok(await irit.locator('#sh-saved').isHidden());
    assert.match(await irit.locator('#sh-link').inputValue(), new RegExp(`q\\.html#t=${sent.token}$`));
    assert.match(decodeURIComponent(await irit.locator('#sh-wa').getAttribute('href')), /עדכנו את הסכם ההתקשרות/);
    await shot(irit, '03-saved-dialog-desktop');
    await irit.locator('#dlg-share .close').click();
  });

  await step('a change typed key by key is saved on the same quote; the history keeps the version that was sent', async () => {
    const terms = irit.locator('#custom-terms');
    await terms.click();
    await terms.press('End');
    // Delete the full stop key by key, then type the rest.
    await terms.press('Backspace');
    await terms.pressSequentially(', בהודעה של 30 ימים מראש.', { delay: 15 });
    assert.equal(await terms.inputValue(), 'הלקוח רשאי לסיים את ההסכם אחרי 3 חודשים, בהודעה של 30 ימים מראש.');
    await irit.locator('#btn-link').click();
    await irit.locator('#dlg-share[open]').waitFor();
    const req = lastCreate();
    assert.equal(req.revise, sent.id);
    assert.equal(req.selection.custom.terms, 'הלקוח רשאי לסיים את ההסכם אחרי 3 חודשים, בהודעה של 30 ימים מראש.');
    assert.equal(sent.version, 3);
    assert.equal(sent.status, 'sent');
    assert.deepEqual(history.filter((h) => h.quote_id === sent.id).map((h) => h.version), [1, 2, 3]);
    assert.match(history[0].model.selection.custom.terms, /אחרי 3 חודשים\.$/);
    await irit.locator('#dlg-share .close').click();
  });

  await step('the client\'s page from before cannot sign the old words: it shows the new version, then signs', async () => {
    await drawAndSign(client, 'דנה לוי');
    await client.locator('#sign-err:not([hidden])').waitFor();
    assert.match(await text(client, '#sign-err'), /המסמך עודכן מאז שנפתח/);
    assert.equal(sent.status, 'sent');
    assert.match(await client.locator('.qd-clauses').innerText(), /בהודעה של 30 ימים מראש/);
    assert.equal(calls.filter((c) => c.sign).at(-1).sign.p_doc_hash !== sent.doc_hash, true);
    assert.equal(await noSideScroll(client), true);
    await shot(client, '04-client-updated-phone');
    await client.locator('#btn-sign').click();
    await client.locator('#signed').waitFor();
    assert.equal(sent.status, 'signed');
    assert.equal(calls.filter((c) => c.sign).at(-1).sign.p_doc_hash, sent.doc_hash);
  });

  await step('signed: no "עריכה", the address refuses it, and a save from the open builder is refused', async () => {
    // The builder still open on it: the save is refused, in Hebrew.
    await irit.locator('#btn-link').click();
    await irit.locator('#toast:not([hidden])').waitFor();
    assert.match(await text(irit, '#toast'), /כבר נחתם או בוטל/);
    await irit.goto(`${BASE}quotes.html`);
    await irit.locator('#list-block').waitFor();
    assert.equal(await irit.locator(`a[href="index.html?revise=${sent.id}"]`).count(), 0);
    await irit.goto(`${BASE}index.html?revise=${sent.id}`);
    await irit.locator('#toast:not([hidden])').waitFor();
    assert.match(await text(irit, '#toast'), /כבר נחתם, ומסמך חתום לא עורכים/);
    assert.ok(await irit.locator('#revise-note').isHidden());
  });

  await step('someone saved another version in between: said, nothing overwritten', async () => {
    const other = make(CUSTOM);
    await irit.goto(`${BASE}index.html?revise=${other.id}`);
    await irit.locator('#revise-note:not([hidden])').waitFor();
    // Another save, by someone else, after this page opened it.
    other.doc_hash = 'f'.repeat(64);
    await irit.locator('#custom-term').fill('9');
    await irit.locator('#btn-link').click();
    await irit.locator('#toast:not([hidden])').waitFor();
    assert.match(await text(irit, '#toast'), /מישהו שמר גרסה אחרת/);
    assert.equal(other.version, 1);
  });

  await step('the phone (390): the list and the builder in edit, nothing sideways', async () => {
    const phone = await newPage({ width: 390, height: 844 });
    const third = make(CUSTOM);
    await signIn(phone, 'quotes.html', 'irit');
    await phone.locator('#list-block').waitFor();
    const row = phone.locator('#rows tr', { hasText: third.number });
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    assert.equal(await noSideScroll(phone), true);
    const edit = row.locator('[data-act="edit"]');
    assert.ok((await edit.boundingBox()).height >= 36, 'a button to tap');
    await settled(phone);
    await shot(phone, '05-quotes-phone');
    await edit.click();
    await phone.locator('#revise-note:not([hidden])').waitFor();
    assert.equal(await noSideScroll(phone), true);
    await shot(phone, '06-builder-edit-phone');
    await phone.locator('#btn-link').scrollIntoViewIfNeeded();
    await shot(phone, '07-builder-edit-phone-actions');
    await phone.locator('#btn-link').click();
    await phone.locator('#dlg-share[open]').waitFor();
    assert.equal(await noSideScroll(phone), true);
    await shot(phone, '08-saved-dialog-phone');
    await phone.context().close();
  });

  // The iPhone: WebKit, as the office's phones run Safari; the special terms typed key by key and deleted.
  const safari = await webkit.launch();
  try {
    await step('an iPhone 13 (WebKit): typing and deleting in the special terms of an edit, then saving', async () => {
      const page = await newPage(undefined, safari, { ...devices['iPhone 13'] });
      const fourth = make(CUSTOM);
      await signIn(page, `index.html?revise=${fourth.id}`, 'irit');
      await page.locator('#revise-note:not([hidden])').waitFor();
      const terms = page.locator('#custom-terms');
      await terms.scrollIntoViewIfNeeded();
      assert.equal(await terms.evaluate((el) => getComputedStyle(el).fontSize), '16px', 'Safari does not zoom in');
      await terms.tap();
      await terms.press('End');
      for (let i = 0; i < 'חודשים.'.length; i += 1) await terms.press('Backspace');
      await terms.pressSequentially('שבועות.', { delay: 20 });
      assert.equal(await terms.inputValue(), 'הלקוח רשאי לסיים את ההסכם אחרי 3 שבועות.');
      await page.locator('#btn-link').scrollIntoViewIfNeeded();
      await page.locator('#btn-link').tap();
      await page.locator('#dlg-share[open]').waitFor();
      assert.equal(lastCreate().selection.custom.terms, 'הלקוח רשאי לסיים את ההסכם אחרי 3 שבועות.');
      assert.equal(fourth.version, 2);
      assert.equal(await noSideScroll(page), true);
      await shot(page, '09-saved-iphone13-webkit');
      await page.context().close();
    });
  } finally {
    await safari.close();
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log(`\n${passed} steps passed`);
} catch (err) {
  console.error(err);
  exitCode = 1;
} finally {
  await browser.close();
  noCspViolations();
}
process.exit(exitCode);
