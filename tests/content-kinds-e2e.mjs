// "תכנים מול החוזה" with videos and graphics apart (the owner, 30.12.2026; docs/ops.md, section 165),
// against the office of tests/flow-world.mjs (Tuesday 20.10.2026, 10:00 in Israel; invented names).
// public.content_months_kinds and the clients' Metricool brand are answered by this file.
//   1  WebKit as an iPhone 13: Irit opens a client with graphics and no video this month: the card
//      shows videos and graphics apart ("סרטונים: עלו 0 מתוך 5" is short, the graphics are full).
//   2  Chromium at 1366: the same card, and the manager view's list: counted by the videos, the
//      graphics beside them.
//   3  Chromium at 390: the manager view's list on a phone; no sideways scroll.
// Screenshots (SHOTS=1) go to SHOTS_OUT, never into the repository.
// Run: npx http-server -p 8442 -s -c-1 . &  then  BASE_URL=http://localhost:8442/ node tests/content-kinds-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import { cardTab } from './tabs-helper-c.mjs';
import assert from 'node:assert/strict';
import { NOW, SUPA, emailOf, flowWorld, makeFlowFake, cid } from './flow-world.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8442/';
const SHOTS = process.env.SHOTS === '1' && !!process.env.SHOTS_OUT;
const OUT = `${String(process.env.SHOTS_OUT || '').replace(/[\\/]+$/, '')}/`;
const errors = [];
const settle = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(400); };
const shot = async (page, name, full = false) => { if (SHOTS) await page.screenshot({ path: `${OUT}content-kinds-${name}.png`, fullPage: full }); };
const A = cid(12);
const B = cid(13);

const db = flowWorld({ landing: false, queues: false });
const byId = (id) => db.clients.find((c) => c.id === id);
const year = { deal_at: '2026-08-01T09:00:00+03:00', contract_end: '2027-08-01' };
// A: 60 videos and 60 graphics (5 + 5 a month); in October 6 graphics and no video.
Object.assign(byId(A), year, { deliverables: { ...byId(A).deliverables, videos: 60, graphics: 60 }, metricool_blog_id: '501' });
Object.assign(byId(B), year, { deliverables: { ...byId(B).deliverables, videos: 96, graphics: 0 }, metricool_blog_id: '502' });
const ROWS = [
  { client_id: A, first_month: '2026-09', month: '2026-09', kind: 'video', posted: 5, planned: 5 },
  { client_id: A, first_month: '2026-09', month: '2026-09', kind: 'graphic', posted: 5, planned: 5 },
  { client_id: A, first_month: '2026-09', month: '2026-10', kind: 'graphic', posted: 4, planned: 6 },
  { client_id: A, first_month: '2026-09', month: '2026-11', kind: 'video', posted: 0, planned: 2 },
  { client_id: B, first_month: '2026-09', month: '2026-10', kind: 'video', posted: 2, planned: 6 },
  { client_id: B, first_month: '2026-09', month: '2026-11', kind: 'video', posted: 0, planned: 8 },
];

async function signedIn(engine, opts, { who = 'irit', path = `client.html?id=${A}`, ready = '#cc-head h1' } = {}) {
  const fake = makeFlowFake(db);
  const ctx = await engine.newContext({ ...opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  // The new system (app/new-system.js; docs/ops.md, section 167): the owner's device only, so the tests choose it.
  await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, process.env.NS_FORCE || 'new');
  await ctx.clock.install({ time: NOW });
  await ctx.route(`${SUPA}/**`, async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return fake.route(r);
    if (url.pathname === '/rest/v1/rpc/content_months_kinds') {
      const body = JSON.parse(req.postData() || '{}');
      return json(ROWS.filter((x) => !body.p_client || x.client_id === body.p_client));
    }
    // The brand columns (app/gantt-data.js loadBrands, loadConnections).
    if (url.pathname === '/rest/v1/clients' && /metricool_blog_id/.test(url.searchParams.get('select') || '')) {
      const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
      return json(db.clients.filter((c) => !id || c.id === id).map((c) => ({ id: c.id, metricool_blog_id: c.metricool_blog_id || null, metricool_brand: c.metricool_blog_id ? 'מותג' : null, metricool_none: false })));
    }
    return fake.route(r);
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}${path}`);
  await page.fill('#lg-email', emailOf(who));
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
  await page.waitForSelector(ready);
  await settle(page);
  await page.waitForTimeout(1200); // the sign-in panel fades out
  return { page, ctx };
}
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

let passed = 0;
async function step(name, fn) {
  try { await fn(); passed += 1; console.log(`ok - ${name}`); } catch (e) { console.log(`not ok - ${name}`); throw e; }
}

async function cardChecks(page) {
  const box = page.locator('#content-months');
  await cardTab(page, 'content');
  await box.waitFor();
  const rows = (await box.locator('.cm-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.equal(rows.length, 3);
  assert.match(rows[1], /אוקטובר/);
  assert.match(rows[1], /סרטונים: עלו 0 מתוך 5, חסרים 5/);
  assert.match(rows[1], /גרפיקות: עלו 4 מתוך 5, עוד 2 מתוזמנים/);
  assert.equal(await box.locator('.cm-row').nth(1).locator('.cm-part.is-warn').count(), 1, 'only the videos are short');
  assert.match(await box.locator('.cm-basis').innerText(), /60 סרטונים ו-60 גרפיקות בחוזה על 12 חודשים/);
  await box.scrollIntoViewIfNeeded();
  return box;
}

await step('1  iPhone (WebKit): the card shows videos and graphics apart', async () => {
  const wk = await webkit.launch();
  const { page, ctx } = await signedIn(wk, devices['iPhone 13']);
  await cardChecks(page);
  assert.ok(await noSideways(page), 'no sideways scroll');
  await shot(page, 'card-iphone');
  await ctx.close();
  await wk.close();
});

await step('2  Chromium 1366: the card, and the manager list by the videos with the graphics beside', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const { page, ctx } = await signedIn(browser, { viewport: { width: 1366, height: 900 } });
  await cardChecks(page);
  await shot(page, 'card-1366');
  await page.goto(`${BASE}owner.html#content`);
  await page.waitForSelector('#ow-page:not([hidden])');
  await settle(page);
  await page.locator('#tab-content').click();
  const list = page.locator('#view-content .cmo-row');
  await list.first().waitFor();
  const rows = (await list.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.equal(rows.length, 2);
  assert.match(rows[0], /0\/5/, 'A first: 5 videos missing');
  assert.match(rows[1], /6\/8/, 'B: 6 of 8, no graphics in its contract');
  assert.doesNotMatch(rows[1], /גרפיקות/);
  const a = rows[0];
  assert.match(a, /סרטונים: עלו 0 · חסרים 5/);
  assert.match(a, /גרפיקות: 6 מתוך 5/);
  assert.match(await page.locator('#view-content .wgroup-h').innerText(), /חסרים סרטונים באוקטובר/);
  await shot(page, 'manager-1366');
  await ctx.close();
  await browser.close();
});

await step('3  Chromium 390: the manager list on a phone', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const { page, ctx } = await signedIn(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { path: 'owner.html#content', ready: '#ow-page:not([hidden])' });
  await page.locator('#tab-content').click();
  await page.locator('#view-content .cmo-row').first().waitFor();
  assert.ok(await noSideways(page), 'no sideways scroll');
  await page.locator('#view-content').scrollIntoViewIfNeeded();
  await shot(page, 'manager-390');
  await ctx.close();
  await browser.close();
});

assert.deepEqual(errors, [], 'page errors');
console.log(`\n${passed} passed`);

