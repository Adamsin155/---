#!/usr/bin/env node
// The navy band on every staff page of the new system (docs/ops.md, section 174), in a real browser on the
// fake database of tests/late-world.mjs. Desktop Chromium 1366 and iPhone 13 WebKit. As the owner in the
// new system: gantt.html, calendar.html, clients.html#clients, client.html and tracking.html show the band
// (title, the main buttons, עוד, the way out) and neither the old side menu nor the old top bar; the page's
// own content is there; no sideways scroll; on a phone the band's buttons stay on one row and התראות /
// צפייה בתור / התנתקות are inside "עוד". "חזרה לטבלה" opens my-table.html. With force=live nothing changes.
// SHOTS_OUT: a picture of every page (desk-*.png, phone-*.png). Never into the repository.
//
//   npx -y http-server -p 8551 -s -c-1 . &      (this worktree)
//   BASE_URL=http://localhost:8551/ SHOTS_OUT=/tmp/shots node tests/pt-band-all-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld, cid } from './late-world.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8551/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } }, prefix: 'desk', phone: false },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] }, prefix: 'phone', phone: true },
].filter((s) => !ONLY || ONLY.includes(s.name));
const PAGES = [
  { path: 'gantt.html', name: 'gantt', content: '.gt-shell' },
  { path: 'calendar.html', name: 'calendar', content: 'main #app' },
  { path: 'clients.html#clients', name: 'clients', content: 'main #app' },
  { path: `client.html?id=${cid(12)}`, name: 'client', content: 'main #app' },
  { path: 'tracking.html', name: 'tracking', content: 'main #app' },
];

const errors = [];
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`ok  ${name}`); } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${String(e.message || e).split('\n').slice(0, 6).join('\n     ')}`);
  }
};
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !('boot' in document.documentElement.dataset), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
}
async function open(browser, size, force) {
  const fake = makeFlowFake(lateWorld());
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.clock.install({ time: NOW });
  await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, force);
  await ctx.route(`${SUPA}/**`, (r) => fake.route(r));
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name} ${force}: ${e}`); });
  await page.goto(`${BASE}gantt.html`);
  await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (await page.locator('#lg-email').isVisible().catch(() => false)) {
    await page.fill('#lg-email', emailOf('owner'));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
  }
  await settle(page);
  return { ctx, page };
}
const visibleActs = (page) => page.evaluate(() => [...document.querySelectorAll('#ptb-acts > *')]
  .filter((el) => !el.hidden && el.offsetParent !== null && !el.classList.contains('ptb-who'))
  .map((el) => ({ id: el.id || el.className, top: Math.round(el.getBoundingClientRect().top), right: Math.round(el.getBoundingClientRect().right), left: Math.round(el.getBoundingClientRect().left) })));

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    const o = await open(browser, size, 'new');
    for (const p of PAGES) {
      await step(`${size.name}: ${p.name}: the band, no old side menu or top bar, the page itself`, async () => {
        await o.page.goto(`${BASE}${p.path}`);
        await settle(o.page);
        assert.ok(o.page.url().includes(p.path.split('#')[0]), `stayed on ${p.path}: ${o.page.url()}`);
        assert.ok(await o.page.locator('#ptb-head').isVisible(), 'the band');
        assert.equal(await o.page.locator('#app-side').count(), 0, 'no side menu');
        assert.equal(await o.page.locator('header.topbar:visible').count(), 0, 'no old top bar');
        assert.equal(await o.page.locator('#side-nav, .side-k').count(), 0, 'no "תפריט"/"עוד" side sections');
        assert.ok((await o.page.locator('#ptb-title').innerText()).trim().length > 0, 'a title');
        assert.ok(await o.page.locator(p.content).first().isVisible(), 'the page\'s own content');
        assert.ok(await o.page.locator('#ptb-back').isVisible(), '"חזרה לטבלה"');
        assert.equal((await o.page.locator('#ptb-back').innerText()).trim(), 'חזרה לטבלה');
        assert.equal(await o.page.locator('#ptb-back').getAttribute('href'), 'my-table.html');
        assert.ok(await o.page.locator('#ptb-gantt').isVisible(), '"גאנט תוכן" (the owner)');
        assert.ok(await o.page.locator('#ptb-more').isVisible(), '"עוד"');
        const sw = await o.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(sw <= 1, `no sideways scroll (${sw}px)`);
        const acts = await visibleActs(o.page);
        assert.ok(acts.every((a) => a.top === acts[0].top), `the band's buttons on one row: ${JSON.stringify(acts)}`);
        const vw = await o.page.evaluate(() => innerWidth);
        assert.ok(acts.every((a) => a.left >= 0 && a.right <= vw), 'inside the screen');
        if (size.phone) {
          assert.equal(await o.page.locator('#btn-logout:visible').count(), 0, 'התנתקות inside "עוד" on a phone');
          await o.page.click('#ptb-more');
          assert.ok(await o.page.locator('#ptb-more-top #btn-logout').isVisible(), 'התנתקות at the top of "עוד"');
          assert.ok(await o.page.locator('#ptb-more-top #view-as-btn').isVisible(), 'צפייה בתור at the top of "עוד"');
          const box = await o.page.locator('#ptb-more-list').boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= vw + 1, 'the list inside the screen');
          if (OUT && p.name === 'gantt') await o.page.screenshot({ path: `${OUT}${size.prefix}-gantt-more.png` });
          await o.page.keyboard.press('Escape');
        } else {
          assert.ok(await o.page.locator('#btn-logout').isVisible(), 'התנתקות in the band');
          assert.ok(await o.page.locator('#view-as-btn').isVisible(), 'צפייה בתור in the band');
        }
        if (OUT) { await o.page.evaluate(() => window.scrollTo(0, 0)); await o.page.screenshot({ path: `${OUT}${size.prefix}-${p.name}.png` }); }
      });
    }
    await step(`${size.name}: "חזרה לטבלה" opens my-table.html`, async () => {
      await o.page.goto(`${BASE}calendar.html`);
      await settle(o.page);
      await Promise.all([o.page.waitForURL(/my-table\.html/, { timeout: 10000 }), o.page.click('#ptb-back')]);
      await settle(o.page);
      assert.ok(await o.page.locator('#ptb-head').isVisible());
      assert.equal(await o.page.locator('#ptb-back').count(), 0, 'no "חזרה לטבלה" on the table itself');
    });
    await step(`${size.name}: "גאנט תוכן" in the band opens the content Gantt, with the band`, async () => {
      await o.page.goto(`${BASE}tracking.html`);
      await settle(o.page);
      await Promise.all([o.page.waitForURL(/gantt\.html/, { timeout: 10000 }), o.page.click('#ptb-gantt')]);
      await settle(o.page);
      assert.ok(await o.page.locator('#ptb-head').isVisible());
      assert.equal(await o.page.locator('#ptb-gantt').getAttribute('aria-current'), 'page');
    });
    await o.ctx.close();

    const l = await open(browser, size, 'live');
    for (const p of PAGES.slice(0, 3)) {
      await step(`${size.name}: force=live: ${p.name} keeps the old frame, no band`, async () => {
        await l.page.goto(`${BASE}${p.path}`);
        await settle(l.page);
        assert.equal(await l.page.locator('#ptb-head').count(), 0, 'no band');
        assert.equal(await l.page.locator('#app-side').count(), 1, 'the side menu');
        assert.ok(await l.page.locator('header.topbar').isVisible(), 'the old top bar');
        assert.equal(await l.page.evaluate(() => document.documentElement.hasAttribute('data-band') || document.documentElement.hasAttribute('data-band-early')), false);
      });
    }
    await l.ctx.close();
  } finally {
    await browser.close();
  }
}
if (errors.length) { failed += 1; console.log(`FAIL page errors:\n  ${errors.join('\n  ')}`); }
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
