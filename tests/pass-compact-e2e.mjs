#!/usr/bin/env node
// pass.html, compact (the owner, 9.12.2026: "the page is too full"). What is checked:
//   - the top is the title and one short line; whoever only looks at Irit's pass reads that it
//     is hers in that line (no blue bar);
//   - each person's stuck clients are one folded row, closed when the page opens: the tag, the
//     person and a count; a click (or Enter on the keyboard) opens it, again closes it, and it
//     stays open while Irit works in it;
//   - each client is one low row: the dot, the name and one line (the step, how late), with its
//     buttons; the buttons still work (a task, the update to Lior about the whole group);
//   - "תקינות הנתונים": each kind folded, its fix still one tap once open;
//   - a phone (390) and a computer (1366): no sideways scrolling, 44px targets on the phone.
// The data is the worst-case office (tests/worst-case-data.mjs), the database a fake in the
// browser; nothing touches the live site.
//
//   npx http-server -p 8703 -c-1 -s . &   then   BASE_URL=http://localhost:8703/ node tests/pass-compact-e2e.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { NOW, SUPA, emailOf, makeFlowFake } from './late-world.mjs';
import { world, extraRoutes } from './worst-case-data.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8703/';
let passed = 0;
const step = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`ok - ${name}`); } catch (e) { console.log(`not ok - ${name}`); throw e; }
};

const browser = await chromium.launch();
async function open(person, width) {
  const db = world();
  const fake = makeFlowFake(db);
  const extra = extraRoutes(db);
  const phone = width < 800;
  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem', viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
  await ctx.clock.install({ time: NOW });
  await ctx.route(`${SUPA}/**`, async (r) => (await extra(r)) ?? fake.route(r));
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}pass.html`);
  await page.waitForSelector('#lg-email');
  await page.fill('#lg-email', emailOf(person));
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
  await page.waitForSelector('#ps-list > li');
  await page.waitForLoadState('networkidle').catch(() => {});
  return { ctx, page, db, errors };
}
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

try {
  await step('the owner looks at Irit\'s pass: one short line on top, the groups folded, no button of the pass', async () => {
    const { ctx, page, errors } = await open('owner', 1366);
    assert.equal(await page.innerText('#ps-sub'), 'המעבר של עירית. כאן רואים איפה הוא עומד.');
    assert.equal(await page.locator('#ps-banners .of-banner, .kicker').count(), 0, 'no blue bar, no kicker');
    const groups = page.locator('#ps-list .ps-group');
    assert.ok(await groups.count() >= 2, 'the worst-case office has stuck clients at two people at least');
    for (const g of await groups.all()) {
      assert.equal(await g.locator('details').getAttribute('open'), null, 'closed when the page opens');
      assert.match(await g.locator('summary').innerText(), /^לקוחות תקועים\s*אצל \S+.*\s*\d+ לקוחות$/s);
      assert.equal(await g.locator('.ps-row').first().isVisible(), false);
    }
    assert.equal(await page.locator('#ps-list button:not(.more-btn)').count(), 0);
    assert.ok(await noSideways(page));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await step('Irit: a click opens a group, each client one row with one line; a task from inside keeps it open; again closes it', async () => {
    const { ctx, page, db, errors } = await open('irit', 1366);
    assert.equal(await page.locator('#ps-view').count(), 0);
    assert.equal(await page.innerText('#ps-sub'), 'פעם ביומיים, ובחמישי מעבר מלא.');
    const g = page.locator('#ps-list .ps-group').first();
    const gid = await g.getAttribute('id');
    await g.locator('summary').click();
    assert.equal(await g.locator('details').getAttribute('open'), '');
    const rows = g.locator('.ps-row');
    const n = await rows.count();
    assert.match(await g.locator('summary').innerText(), new RegExp(`${n} לקוחות`));
    for (const r of await rows.all()) {
      assert.equal(await r.locator('.ps-line').count(), 1, 'one line');
      assert.equal(await r.locator('.hbadge').count(), 1, 'the dot');
      // Low: the name, the line and the buttons fit in a few lines, not a card of five.
      const box = await r.boundingBox();
      assert.ok(box.height < 130, `row ${await r.getAttribute('id')} is ${Math.round(box.height)}px high`);
    }
    // A task from inside the group: the dialog, then the row is gone over and the group stays open.
    const first = rows.first();
    const rid = await first.getAttribute('id');
    await first.locator('button', { hasText: 'פתח משימה' }).click();
    await page.waitForSelector('#dlg-task[open]');
    await page.fill('#tk-title', 'לבדוק מה חסר');
    await page.selectOption('#tk-owner', 'lior');
    await page.click('#tk-submit');
    await page.waitForSelector(`#${rid}.is-seen`);
    assert.equal(await page.locator(`#${gid} > details`).getAttribute('open'), '', 'stays open after the redraw');
    assert.ok(db.client_tasks.some((t) => t.title === 'לבדוק מה חסר' && t.source === 'p33'));
    // The update to Lior about the whole group is still there.
    assert.match(await page.innerText(`#${gid}-lior`), /^עדכון לליאור על \d+ שנשארו$/);
    await page.click(`#${gid}-lior`);
    await page.waitForSelector('#dlg-task[open]');
    assert.match(await page.innerText('#tk-h'), /^עדכון לליאור · \d+ לקוחות תקועים אצל /);
    await page.click('#dlg-task [data-close].btn');
    await page.waitForSelector('#dlg-task[open]', { state: 'detached' });
    // Again closes it.
    await page.locator(`#${gid} summary`).click();
    assert.equal(await page.locator(`#${gid} > details`).getAttribute('open'), null);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await step('the keyboard: Tab reaches a group\'s row, Enter opens it and Enter closes it', async () => {
    const { ctx, page } = await open('irit', 1366);
    const sum = page.locator('#ps-list .ps-group summary').first();
    await sum.focus();
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#ps-list .ps-group details').first().getAttribute('open'), '');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#ps-list .ps-group details').first().getAttribute('open'), null);
    await ctx.close();
  });

  await step('"תקינות הנתונים": each kind folded; opened, a fix is still one tap', async () => {
    const { ctx, page, db } = await open('irit', 1366);
    const kinds = page.locator('#hl-body details.ps-health-group');
    assert.ok(await kinds.count() >= 1);
    for (const k of await kinds.all()) assert.equal(await k.getAttribute('open'), null);
    const k = kinds.last();
    await k.locator('summary').click();
    const btn = k.locator('.of-acts button').first();
    const id = await btn.getAttribute('id');
    await btn.click();
    await page.waitForFunction((x) => !document.getElementById(x), id);
    if (id.startsWith('hl-due-')) assert.ok(db.client_tasks.find((t) => t.id === id.slice(7)).due_on);
    await ctx.close();
  });

  await step('a phone (390): no sideways scrolling and 44px targets, closed and with a group open', async () => {
    for (const who of ['irit', 'owner']) {
      const { ctx, page } = await open(who, 390);
      const small = () => page.evaluate(() => [...document.querySelectorAll('#ps-page button, #ps-page a.btn, #ps-page summary, #ps-page .chip, #ps-list .ps-row a')]
        .filter((e) => e.getClientRects().length && e.checkVisibility() && e.getBoundingClientRect().height < 44)
        .map((e) => `${e.tagName}#${e.id}:${e.textContent.trim().slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`));
      assert.deepEqual(await small(), [], `${who}: closed`);
      assert.ok(await noSideways(page));
      await page.locator('#ps-list .ps-group summary').first().click();
      assert.deepEqual(await small(), [], `${who}: a group open`);
      assert.ok(await noSideways(page));
      await ctx.close();
    }
  });
} finally {
  await browser.close();
}
console.log(`pass compact e2e: ${passed} steps passed`);
