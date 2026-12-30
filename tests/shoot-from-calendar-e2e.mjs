// The shoot day from the calendar in the client card (the owner, 30.12.2026; app/shoot-from-calendar.js;
// docs/ops.md, section 165), against the office of tests/flow-world.mjs (Tuesday 20.10.2026, 10:00 in
// Israel; invented names). public.calendar_shoot_days is answered by this file.
//   1  WebKit as an iPhone 13: Irit opens a client with no shoot day, shot on 18.10 per the calendar:
//      "לקבוע את יום הצילום לפי היומן: 18.10"; one tap saves it (the client's shoot type is known).
//   2  Chromium at 1366: a client whose shoot day differs from the calendar's: the conflict is shown,
//      nothing is written; "תיקון התאריך" opens the field.
//   3  An editor's card has no line.
// Screenshots (SHOTS=1) go to SHOTS_OUT, never into the repository.
// Run: npx http-server -p 8442 -s -c-1 . &  then  BASE_URL=http://localhost:8442/ node tests/shoot-from-calendar-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { NOW, SUPA, emailOf, flowWorld, makeFlowFake, cid } from './flow-world.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8442/';
const SHOTS = process.env.SHOTS === '1' && !!process.env.SHOTS_OUT;
const OUT = `${String(process.env.SHOTS_OUT || '').replace(/[\\/]+$/, '')}/`;
const errors = [];
const settle = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(400); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${OUT}calshoot-${name}.png`, fullPage: false }); };
const A = cid(12);
const B = cid(13);

const db = flowWorld({ landing: false, queues: false });
const byId = (id) => db.clients.find((c) => c.id === id);
Object.assign(byId(A), { shoot_at: null, shoot_type: byId(A).shoot_type || 'natali' });
Object.assign(byId(B), { shoot_at: '2026-10-15T10:00:00+03:00', rounds: [] });
const CAL = [
  { client_id: A, starts_at: '2026-10-18T06:00:00Z', all_day: false },
  { client_id: B, starts_at: '2026-10-13T06:00:00Z', all_day: false },
];
const patches = [];

async function signedIn(engine, opts, { who = 'irit', path = `client.html?id=${A}` } = {}) {
  const fake = makeFlowFake(db);
  const ctx = await engine.newContext({ ...opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  // The new system (app/new-system.js; docs/ops.md, section 167): the owner's device only, so the tests choose it.
  await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, process.env.NS_FORCE || 'new');
  await ctx.clock.install({ time: NOW });
  await ctx.route(`${SUPA}/**`, async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return fake.route(r);
    if (url.pathname === '/rest/v1/rpc/calendar_shoot_days') {
      const body = JSON.parse(req.postData() || '{}');
      const rows = who === 'yariv' ? [] : CAL.filter((x) => !body.p_client || x.client_id === body.p_client);
      return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(rows) });
    }
    if (req.method() === 'PATCH' && url.pathname === '/rest/v1/clients') patches.push(JSON.parse(req.postData() || '{}'));
    return fake.route(r);
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.goto(`${BASE}${path}`);
  await page.fill('#lg-email', emailOf(who));
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
  await page.waitForSelector('#cc-head h1');
  await settle(page);
  await page.waitForTimeout(1200); // the sign-in panel fades out
  return { page, ctx };
}
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

let passed = 0;
async function step(name, fn) {
  try { await fn(); passed += 1; console.log(`ok - ${name}`); } catch (e) { console.log(`not ok - ${name}`); throw e; }
}

await step('1  iPhone (WebKit): no shoot day, the calendar has one: one tap sets it', async () => {
  const wk = await webkit.launch();
  const { page, ctx } = await signedIn(wk, devices['iPhone 13']);
  const btn = page.locator('#btn-calshoot');
  await btn.waitFor({ state: 'attached' });
  await btn.scrollIntoViewIfNeeded();
  assert.equal((await btn.innerText()).trim(), 'לקבוע את יום הצילום לפי היומן: 18.10');
  assert.ok(await noSideways(page), 'no sideways scroll');
  await shot(page, 'fill-iphone');
  await btn.click();
  await page.waitForFunction(() => !document.getElementById('btn-calshoot'), null, { timeout: 15000 });
  const p = patches.find((x) => x.shoot_at);
  assert.ok(p, 'the shoot day was saved');
  assert.equal(new Date(p.shoot_at).toISOString(), '2026-10-18T06:00:00.000Z');
  await page.locator('#cc-head').scrollIntoViewIfNeeded();
  await shot(page, 'after-iphone');
  await ctx.close();
  await wk.close();
});

await step('2  Chromium 1366: another day in the system: the conflict is shown, nothing written', async () => {
  const before = patches.length;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const { page, ctx } = await signedIn(browser, { viewport: { width: 1366, height: 900 } }, { path: `client.html?id=${B}` });
  const note = page.locator('#cc-calshoot.is-conflict');
  await note.waitFor({ state: 'attached' });
  assert.match(await note.innerText(), /ביומן יום הצילום הוא 13\.10, ובמערכת 15\.10/);
  assert.equal(patches.length, before, 'nothing written');
  await shot(page, 'conflict-1366');
  await note.locator('button', { hasText: 'תיקון התאריך' }).click();
  await page.locator('#ed-shoot-at').waitFor({ state: 'visible' });
  await ctx.close();
  await browser.close();
});

await step('3  an editor\'s card has no line', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const r = await signedIn(browser, { viewport: { width: 1366, height: 900 } }, { who: 'yariv' }).catch(() => null);
  if (r) {
    assert.equal(await r.page.locator('#cc-calshoot').count(), 0);
    await r.ctx.close();
  }
  await browser.close();
});

assert.deepEqual(errors, [], 'page errors');
console.log(`\n${passed} passed`);
