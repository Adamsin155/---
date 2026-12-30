#!/usr/bin/env node
// Editing a client's highlight ("דגש") in "ניהול תהליכים" (the owner, 30.12.2026; docs/ops.md, section 173),
// on the fake database of tests/late-world.mjs (invented data):
//   - the owner opens the highlight of a client (the table's cell on a computer, the card's line on a phone),
//     types key by key in Hebrew, deletes with Backspace, the counter follows, saves: the text shows at once,
//     the database has a new proposal row approved, and the text stays after the 30 s refresh;
//   - an empty highlight says "הוספת דגש";
//   - Anna and Ilai (no is_manager()) see the text, no button; "צפייה בתור" Irit: read only.
//   BASE_URL=http://localhost:8541/ SHOTS_OUT=/tmp/x node tests/pt-highlight-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld } from './late-world.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8541/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } }, phone: false, prefix: 'desk' },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] }, phone: true, prefix: 'phone' },
].filter((s) => !ONLY || ONLY.includes(s.name));

const errors = [];
let failed = 0;
const step = async (name, fn, page) => {
  try { await fn(); console.log(`ok  ${name}`); } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${String(e.message || e).split('\n').slice(0, 4).join('\n     ')}`);
    await page?.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }
};
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !('boot' in document.documentElement.dataset), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
}
async function open(browser, size, person, db) {
  const fake = makeFlowFake(db);
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.addInitScript(() => { try { localStorage.setItem('astrateg.ns.force', 'new'); } catch { /* none */ } });
  await ctx.clock.install({ time: NOW });
  let failNext = 0;
  await ctx.route(`${SUPA}/**`, (r) => {
    if (failNext > 0 && r.request().method() === 'POST' && /\/rest\/v1\/process_proposals/.test(r.request().url())) {
      failNext -= 1;
      return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}', headers: { 'access-control-allow-origin': '*' } });
    }
    return fake.route(r);
  });
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  let reads = 0;
  page.on('request', (q) => { if (q.method() === 'GET' && /\/rest\/v1\/process_proposals/.test(q.url())) reads += 1; });
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person}: ${e}`); });
  await page.goto(`${BASE}my-table.html`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
  }
  await settle(page);
  await page.waitForSelector('.pt-kp, .pt-list', { timeout: 15000 });
  return { ctx, page, fake, reads: () => reads, failSave: () => { failNext = 1; } };
}
// The visible place of the highlights: the table on a computer, the cards on a phone.
const hlSel = (size) => (size.phone ? '.pt-cards .pt-card-hl' : '.pt-table tbody td.pt-hl');
const area = '#pt-hl-text';
const counter = (page) => page.locator('#pt-hl-count').innerText();
const value = (page) => page.locator(area).inputValue();

const browsers = {};
for (const size of SIZES) {
  browsers[size.name] ||= await size.engine.launch();
  const browser = browsers[size.name];
  const db = lateWorld();
  const o = await open(browser, size, 'owner', db);
  const page = o.page;
  const typed = 'לצלם רק בבוקר';
  await step(`${size.name}: owner: an empty highlight says "הוספת דגש", a click opens the editor with the counter`, async () => {
    const adds = page.locator(`${hlSel(size)} .pt-hl-btn.is-add`);
    assert.ok(await adds.count() > 0, 'an empty highlight');
    assert.equal((await adds.first().innerText()).trim(), 'הוספת דגש');
    await adds.first().scrollIntoViewIfNeeded();
    await adds.first().click();
    await page.waitForSelector(`dialog.pt-dlg[open] ${area}`);
    assert.match(await page.locator('#pt-dlg-h').innerText(), /^דגש · /);
    assert.equal(await value(page), '');
    assert.equal(await counter(page), '0/160');
    assert.equal(await page.locator(area).getAttribute('maxlength'), '160');
  }, page);
  await step(`${size.name}: real typing key by key in Hebrew, Backspace, the counter follows`, async () => {
    await page.locator(area).click();
    for (const ch of typed) await page.keyboard.type(ch, { delay: 25 });
    assert.equal(await value(page), typed);
    assert.equal(await counter(page), `${typed.length}/160`);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    assert.equal(await value(page), typed.slice(0, -2));
    assert.equal(await counter(page), `${typed.length - 2}/160`);
    await page.keyboard.type('קר', { delay: 25 });
    assert.equal(await value(page), typed);
    assert.equal(await counter(page), `${typed.length}/160`);
    if (OUT) await page.screenshot({ path: `${OUT}${size.prefix}-highlight-dialog.png` });
  }, page);
  let client = null;
  await step(`${size.name}: "שמירה": the text shows at once, a proposal row approved in the database`, async () => {
    client = await page.evaluate(() => document.querySelector('#pt-dlg-h').textContent.replace(/^דגש · /, ''));
    await page.click('#pt-hl-save');
    await page.waitForSelector('dialog.pt-dlg[open]', { state: 'detached', timeout: 3000 }).catch(() => {});
    assert.equal(await page.locator('dialog.pt-dlg[open]').count(), 0, 'closed');
    await page.waitForFunction(([sel, t]) => [...document.querySelectorAll(sel)].some((x) => x.textContent.includes(t)), [hlSel(size), typed], { timeout: 5000 });
    await page.waitForTimeout(800);
    const rows = db.process_proposals.filter((p) => p.kind === 'דגש' && p.text === typed);
    assert.equal(rows.length, 1, 'one new row');
    assert.equal(rows[0].status, 'approved');
    assert.match(String(rows[0].id), /^web-dg-/);
    assert.equal(await page.locator('.pt-hl-btn.is-unsaved').count(), 0, 'saved');
    if (OUT) { await page.locator(`${hlSel(size)} .pt-hl-btn`, { hasText: typed }).first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${OUT}${size.prefix}-highlight-saved.png` }); }
  }, page);
  await step(`${size.name}: after the 30 s refresh the new highlight is still there`, async () => {
    const before = o.reads();
    await page.clock.runFor(31000);
    await page.waitForFunction((n) => n, null, { timeout: 100 }).catch(() => {});
    await page.waitForTimeout(1500);
    assert.ok(o.reads() > before, `the proposals were read again (${before} → ${o.reads()})`);
    const texts = await page.locator(hlSel(size)).allInnerTexts();
    assert.ok(texts.some((t) => t.includes(typed)), 'still shown');
  }, page);
  await step(`${size.name}: editing the same highlight again opens with its text; "ביטול" changes nothing`, async () => {
    const btn = page.locator(`${hlSel(size)} .pt-hl-btn`, { hasText: typed }).first();
    await btn.click();
    await page.waitForSelector(`dialog.pt-dlg[open] ${area}`);
    assert.equal(await value(page), typed);
    assert.equal(await counter(page), `${typed.length}/160`);
    await page.locator('dialog.pt-dlg[open] .dlg-foot .btn-ghost').click();
    assert.equal(db.process_proposals.filter((p) => p.kind === 'דגש' && p.text === typed).length, 1, 'no new row');
  }, page);
  await step(`${size.name}: a save that fails keeps the text on screen with "לא נשמר"; a click saves it again`, async () => {
    const other = 'בלי מוזיקה ברקע';
    o.failSave();
    await page.locator(`${hlSel(size)} .pt-hl-btn`, { hasText: typed }).first().click();
    await page.waitForSelector(`dialog.pt-dlg[open] ${area}`);
    await page.locator(area).fill(other);
    await page.click('#pt-hl-save');
    await page.waitForSelector(`${hlSel(size)} .pt-hl-btn.is-unsaved`, { timeout: 5000 });
    assert.ok((await page.locator(`${hlSel(size)} .pt-hl-btn.is-unsaved`).first().innerText()).includes(other), 'kept');
    assert.match(await page.locator(`${hlSel(size)} .pt-hl-btn.is-unsaved`).first().innerText(), /לא נשמר/);
    await page.locator(`${hlSel(size)} .pt-hl-btn.is-unsaved`).first().click();
    await page.waitForSelector(`dialog.pt-dlg[open] ${area}`);
    assert.equal(await value(page), other);
    await page.click('#pt-hl-save');
    await page.waitForFunction(() => !document.querySelector('.pt-hl-btn.is-unsaved'), null, { timeout: 5000 });
    assert.equal(db.process_proposals.filter((p) => p.text === other && p.status === 'approved').length, 1);
  }, page);
  await step(`${size.name}: "צפייה בתור" Irit: read only, no highlight button`, async () => {
    if (await page.locator('#ptb-more-top #view-as-btn').count() && !(await page.locator('#view-as-btn:visible').count())) await page.click('#ptb-more');
    await page.click('#view-as-btn:visible');
    await page.waitForSelector('#va-list [data-person="irit"]', { timeout: 10000 });
    await Promise.all([page.waitForNavigation().catch(() => {}), page.click('#va-list [data-person="irit"]')]);
    await settle(page);
    await page.waitForSelector('.pt-kp, .pt-list', { timeout: 15000 });
    assert.ok(await page.locator('#view-as-band').count(), 'viewing as');
    assert.equal(await page.locator('.pt-hl-btn').count(), 0);
  }, page);
  await o.ctx.close();

  for (const person of ['anna', 'ilai']) {
    const x = await open(browser, size, person, lateWorld());
    await step(`${size.name}: ${person}: no highlight editing (the database would refuse)`, async () => {
      assert.equal(await x.page.locator('.pt-hl-btn').count(), 0);
    }, x.page);
    await x.ctx.close();
  }
}
for (const b of Object.values(browsers)) await b.close();
if (errors.length) { console.log('page errors:'); for (const e of errors) console.log(`  ${e}`); }
if (failed || errors.length) { console.log(`${failed + errors.length} failed`); process.exit(1); }
console.log('all passed');
