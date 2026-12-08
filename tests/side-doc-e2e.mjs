// "נספח או הסכם סיום" in the browser (the owner, 6.12.2026; docs/ops.md, section 158): Irit opens a client's
// card, presses "נספח או הסכם סיום", chooses the kind, writes what was agreed key by key (a mistake taken
// back with Backspace), "ניסוח עם AI" fills the words (the contract-ai function faked, the answer checked by
// the real app/side-doc.js), the preview shows the document, "יצירת קישור לחתימה" gives the link and the
// card lists the document; then the client opens q.html#d=… and signs it. A 1366 Chromium and an
// iPhone 13 (WebKit): 16px fields, 44px targets, nothing sideways. Screenshots with SHOTS=1 SHOTS_OUT=dir.
// Invented clients (tests/flow-world.mjs).
// Run: npx http-server -p 8418 -s -c-1 . &  then  BASE_URL=http://localhost:8418/ node tests/side-doc-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { NOW, SUPA, emailOf, flowWorld, makeFlowFake, cid } from './flow-world.mjs';
import { validateSideAi } from '../app/side-doc.js';

const BASE = process.env.BASE_URL || 'http://localhost:8418/';
const SHOTS = process.env.SHOTS === '1' && !!process.env.SHOTS_OUT;
const OUT = `${String(process.env.SHOTS_OUT || '').replace(/[\\/]+$/, '')}/`;
const errors = [];
const ID = cid(12);
const AGREED = 'אסטרטג מחזירה ללקוח 3,800 + מע״מ ב־9.1.2027 בהעברה, והלקוח מחזיר את הסכום עד סוף ההתקשרות';
const AI = {
  recitals: ['הואיל ובין הצדדים נחתם הסכם התקשרות (להלן: "ההסכם");', 'והואיל והצדדים הסכימו על החזר כספי זמני;'],
  clauses: [
    { title: 'ההחזר מאסטרטג ללקוח', items: ['ביום 9.1.2027 תעביר אסטרטג ללקוח 3,800 ₪ + מע״מ כחוק, בהעברה בנקאית.'] },
    { title: 'השבת הסכום', items: ['הלקוח ישיב לאסטרטג את מלוא הסכום עד תום תקופת ההתקשרות.'] },
    { title: 'כללי', items: ['למעט האמור בנספח זה, כל תנאי ההסכם נותרים בתוקף.'] },
  ],
  questions: [],
};
const TOKEN = '44444444-4444-4444-8444-444444444444';
const PNG_OK = /^data:image\/png;base64,/;

async function run(name, engine, opts) {
  const db = flowWorld({ landing: false, queues: false });
  const fake = makeFlowFake(db);
  const docs = [];
  const calls = [];
  const browser = await engine.launch();
  try {
    const ctx = opts.device
      ? await browser.newContext({ ...opts.device, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block' })
      : await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem', viewport: { width: opts.width, height: 900 }, serviceWorkers: 'block' });
    await ctx.clock.install({ time: NOW });
    await ctx.route(`${SUPA}/**`, async (r) => {
      const req = r.request();
      const p = new URL(req.url()).pathname;
      const json = (status, data) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (req.method() === 'OPTIONS') return json(200, {});
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      if (p === '/functions/v1/contract-ai') { calls.push(body); const v = validateSideAi(AI); return json(200, { mode: 'doc', kind: body.kind, words: v.words, questions: v.questions, problems: v.problems }); }
      if (p === '/rest/v1/rpc/create_client_doc') {
        calls.push({ create: body });
        const d = { id: 'd1', kind: body.p_kind, number: 'AST-2026-0300', status: 'sent', token: TOKEN, created_at: NOW.toISOString(), signed_at: null,
          model: { ...body.p_model, number: 'AST-2026-0300', createdAt: NOW.toISOString(), client: { name: 'דנה', company: 'מאפיית הדגמה', companyId: '512345678', address: '' } } };
        docs.push(d);
        return json(200, { id: d.id, number: d.number, token: d.token });
      }
      if (p === '/rest/v1/client_docs') return json(200, docs.map(({ model, ...x }) => x));
      if (p === '/rest/v1/rpc/get_client_doc' || p === '/rest/v1/rpc/sign_client_doc') {
        const d = docs.find((x) => x.token === body.p_token);
        if (!d) return json(200, null);
        if (p.endsWith('sign_client_doc')) { assert.match(body.p_signature, PNG_OK); Object.assign(d, { status: 'signed', signed_at: NOW.toISOString(), signer_name: body.p_name }); }
        return json(200, { kind: 'side', number: d.number, createdAt: d.created_at, model: d.model, docHash: 'ab'.repeat(32), status: d.status, expired: false, expiresAt: null,
          consentText: `קראתי ואני מאשר/ת את הנספח להסכם ${d.number}, הבנתי את תנאיו ואני מסכים/ה להם.`, signerName: d.signer_name || null, signedAt: d.signed_at, signaturePng: d.status === 'signed' ? 'data:image/png;base64,iVBORw0KGgo=' : null, signatureHash: d.status === 'signed' ? 'cd'.repeat(32) : null });
      }
      return fake.route(r);
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
    await page.goto(`${BASE}client.html?id=${ID}`);
    await page.fill('#lg-email', emailOf('irit'));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
    await page.waitForSelector('#btn-edit');
    // The contract is in its tab ("חוזה ומסמכים", 8.12.2026): opened as a person taps it.
    // The card is drawn again once its documents are read: tap after that.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const tabBtn = page.locator('#tabbtn-contract');
    await tabBtn.scrollIntoViewIfNeeded();
    await (opts.device ? tabBtn.tap() : tabBtn.click());
    const add = page.locator('#cd-side-add');
    await add.waitFor();
    await add.scrollIntoViewIfNeeded();
    await (opts.device ? add.tap() : add.click());
    await page.waitForSelector('#dlg-side[open]');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-agreed');
    await page.keyboard.type(`${AGREED}X`, { delay: 4 });
    await page.keyboard.press('Backspace');
    assert.equal(await page.locator('#side-agreed').inputValue(), AGREED);
    for (const id of ['side-agreed', 'side-words']) assert.equal(await page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).fontSize), '16px', id);
    await page.locator('#side-ai').click();
    await page.waitForFunction(() => document.getElementById('side-words').value.includes('1. ההחזר מאסטרטג ללקוח'));
    assert.deepEqual([calls[0].mode, calls[0].kind, calls[0].text], ['doc', 'addendum', AGREED]);
    // A change by hand, in the words box: a line added to clause 3.
    await page.locator('#side-words').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nבכל סתירה, יגבר האמור בנספח זה.', { delay: 4 });
    if (SHOTS) await page.locator('#dlg-side').screenshot({ path: `${OUT}side-dialog-${name}.png` });
    await page.locator('#side-show').click();
    await page.locator('#side-preview:not([hidden])').waitFor();
    const doc = await page.locator('#side-preview').innerText();
    assert.match(doc, /נספח להסכם ההתקשרות/);
    assert.match(doc, /3\.2\s*בכל סתירה, יגבר האמור בנספח זה\./);
    assert.match(doc, /לפיכך הוסכם/);
    if (SHOTS) await page.locator('#side-preview').screenshot({ path: `${OUT}side-preview-${name}.png` });
    await page.locator('#side-make').click();
    await page.locator('#side-done:not([hidden])').waitFor();
    assert.equal(await page.locator('#side-url').inputValue(), `${BASE}q.html#d=${TOKEN}`);
    const made = calls.find((c) => c.create).create;
    assert.deepEqual([made.p_client, made.p_kind, made.p_model.clauses.length, made.p_model.clauses[2].items.length], [ID, 'addendum', 3, 2]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
    const small = await page.evaluate(() => [...document.querySelectorAll('#dlg-side button, #dlg-side a.btn, #dlg-side .side-kind')]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5).map((el) => el.id || el.textContent.trim().slice(0, 20)));
    assert.deepEqual(small, []);
    if (SHOTS) await page.locator('#dlg-side').screenshot({ path: `${OUT}side-done-${name}.png` });
    await page.locator('#dlg-side [data-close]').first().click();
    await page.locator(`#cd-side-d1`).waitFor();
    assert.match(await page.locator('#cd-side-d1').innerText(), /נספח\s*AST-2026-0300\s*·\s*ממתין לחתימה/);
    if (SHOTS) await page.locator('#contract-docs').screenshot({ path: `${OUT}side-card-${name}.png` });
    // The client signs (signed out, another context).
    const cctx = opts.device ? await browser.newContext({ ...opts.device, locale: 'he-IL', serviceWorkers: 'block' }) : await browser.newContext({ locale: 'he-IL', viewport: { width: opts.width, height: 900 }, serviceWorkers: 'block' });
    await cctx.route(`${SUPA}/**`, async (r) => {
      const req = r.request(); const p = new URL(req.url()).pathname;
      const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: hdr, body: '' });
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      const d = docs[0];
      if (p.endsWith('sign_client_doc')) Object.assign(d, { status: 'signed', signed_at: NOW.toISOString(), signer_name: body.p_name });
      if (p.endsWith('get_client_doc') || p.endsWith('sign_client_doc')) {
        return r.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify({ kind: 'side', number: d.number, createdAt: d.created_at, model: d.model, docHash: 'ab'.repeat(32), status: d.status, expired: false, expiresAt: null,
          consentText: `קראתי ואני מאשר/ת את הנספח להסכם ${d.number}.`, signerName: d.signer_name || null, signedAt: d.signed_at, signaturePng: d.status === 'signed' ? 'data:image/png;base64,iVBORw0KGgo=' : null, signatureHash: d.status === 'signed' ? 'cd'.repeat(32) : null }) });
      }
      return r.fulfill({ status: 404, headers: hdr, body: '{}' });
    });
    const cp = await cctx.newPage();
    cp.on('pageerror', (e) => errors.push(`${name} client: ${e}`));
    await cp.goto(`${BASE}q.html#d=${TOKEN}`);
    await cp.locator('#doc:not([hidden])').waitFor();
    assert.ok(await cp.locator('#strip').isHidden(), 'no price strip on a נספח');
    assert.equal(await cp.locator('#sign-h').innerText(), 'אישור וחתימה על הנספח');
    assert.ok(await cp.locator('.wa-consent').isHidden());
    assert.match(await cp.locator('#doc').innerText(), /ההחזר מאסטרטג ללקוח/);
    await cp.locator('#s-name').click();
    await cp.keyboard.type('דנה כהן', { delay: 10 });
    const pad = await cp.locator('#pad').boundingBox();
    await cp.mouse.move(pad.x + 20, pad.y + 20); await cp.mouse.down(); await cp.mouse.move(pad.x + 120, pad.y + 60, { steps: 6 }); await cp.mouse.up();
    await cp.locator('#s-consent').check();
    if (SHOTS) await cp.screenshot({ path: `${OUT}side-sign-${name}.png` });
    await cp.locator('#btn-sign').click();
    await cp.locator('#signed:not([hidden])').waitFor();
    assert.equal(docs[0].status, 'signed');
    assert.equal(await cp.locator('#signed h2').innerText(), 'הנספח נחתם');
    assert.ok(await cp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll on the client\'s page');
    if (SHOTS) await cp.screenshot({ path: `${OUT}side-signed-${name}.png`, fullPage: true });
    console.log(`ok - ${name}`);
  } finally { await browser.close(); }
}

await run('chromium-1366', chromium, { width: 1366 });
await run('webkit-iphone13', webkit, { device: devices['iPhone 13'] });
assert.deepEqual(errors, []);
console.log('2 passed');
