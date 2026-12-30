#!/usr/bin/env node
// "v17 per Ofir" in a real browser (docs/ops.md, section 170): the owner's preview, "צפייה בתור" each person,
// "המשימות שלי" (clients.html#mine) shows only that person's processes under the v17 owners, on the fake
// database of tests/late-world.mjs. Desktop Chromium 1366 and iPhone 13 WebKit. And the live system (anyone
// else) still shows the v16 owners: Irit keeps the contract (1) and the follow-up (14).
// Since docs/ops.md section 173 everyone in Ofir's table lands on "ניהול תהליכים" and "המשימות שלי" has no entry
// (checked here); Eli keeps it, with his v17 processes.
//
//   npx -y http-server -p 8522 -s -c-1 . &      (this worktree)
//   BASE_URL=http://localhost:8522/ SHOTS_OUT=/tmp/v17 node tests/owners-v17-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld } from './late-world.mjs';
import { writeOf } from '../app/view-as.js';
import { forceOwnersV17 } from '../app/new-system.js';
import { applicableProcesses } from '../app/protocol-logic.js';

const BASE = process.env.BASE_URL || 'http://localhost:8522/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const PEOPLE = (process.env.VIEW || 'stav,omer,ofir,irit,amit,ilai,anna,nadia,lior,yariv,eli').split(',');
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] } },
].filter((s) => !ONLY || ONLY.includes(s.name));

// What each person may have on "המשימות שלי" in the new system: the processes they own an item of, on the
// world's clients, under v17 (and, to tell the two apart, under v16).
const world = lateWorld();
const ownedBy = (on) => {
  forceOwnersV17(on);
  const by = {};
  for (const c of world.clients) for (const p of applicableProcesses(c)) for (const i of p.items) for (const o of i.owners) (by[o] ||= new Set()).add(String(p.id).replace(/^r\d+-/, ''));
  forceOwnersV17(null);
  return by;
};
const V17 = ownedBy(true);
// Moved away from them by v17: never on their screen in the new system.
const GONE = { irit: ['p01', 'p03', 'p05b', 'p14', 'p26'], lior: ['p12', 'p13', 'p34', 'p35'], ofir: ['p22a', 'p25', 'p07', 'p23'] };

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
async function open(browser, size, person, { path = 'clients.html#mine', force = null } = {}) {
  const fake = makeFlowFake(lateWorld());
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.clock.install({ time: NOW });
  if (force) await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, force);
  const writes = [];
  await ctx.route(`${SUPA}/**`, (r) => {
    const w = writeOf(SUPA, r.request().url(), r.request().method());
    if (w) writes.push(`${r.request().method()} ${w}`);
    return fake.route(r);
  });
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person}: ${e}`); });
  await page.goto(`${BASE}${path}`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form && await page.locator('#lg-email').isVisible()) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
    await settle(page);
    await page.goto(`${BASE}${path}`);
  }
  await settle(page);
  return { ctx, page, writes };
}
const shot = async (page, name) => { if (OUT) await page.screenshot({ path: `${OUT}${name}.png`, fullPage: false }); };
// The processes of the cards on "המשימות שלי" (data-key "<client>:<process>"), and the open "הצג עוד" folds first.
async function shownProcs(page) {
  for (let n = 0; n < 6; n += 1) {
    const more = page.locator('#view-mine button:visible', { hasText: /^הצג עוד|^עוד \d|דברים באיחור/ }).first();
    if (!(await more.count())) break;
    await more.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(250);
  }
  return page.evaluate(() => [...new Set([...document.querySelectorAll('#view-mine li[data-key], main li[data-key]')]
    .map((li) => /:(?:r\d+-)?(p\d+[a-z]?)$/.exec(li.dataset.key || '')?.[1]).filter(Boolean))].sort());
}
const ENTRY = '#view-as-btn:visible, #va-strip-open:visible, #va-band-change:visible, #ptb-more-top #view-as-btn';
// On a phone "צפייה בתור" sits in the band's "עוד" list (my-table.html, docs/ops.md section 173): open it first.
async function clickEntry(page) {
  if (await page.locator('#va-band-change:visible, #va-strip-open:visible').count()) return page.click('#va-band-change:visible, #va-strip-open:visible');
  if (await page.locator('#ptb-more-top #view-as-btn').count() && !(await page.locator('#view-as-btn:visible').count())) await page.click('#ptb-more');
  return page.click('#view-as-btn:visible');
}

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    // The live system: Irit still holds the v16 owners' work.
    await step(`${size.name}: the live system keeps the v16 owners (Irit)`, async () => {
      const a = await open(browser, size, 'irit');
      try {
        assert.equal(await a.page.evaluate(() => document.documentElement.dataset.system), 'live');
        const got = await shownProcs(a.page);
        assert.ok(got.some((p) => ['p03', 'p05b', 'p14', 'p26', 'p01'].includes(p)) || got.length === 0, `live irit: ${got.join(',')}`);
      } finally { await a.ctx.close(); }
    });

    const o = await open(browser, size, 'owner', { path: 'clients.html#mine', force: 'new' });
    for (const person of PEOPLE) {
      await step(`${size.name}: view as ${person}: "המשימות שלי" only their v17 processes`, async () => {
        await clickEntry(o.page);
        await o.page.waitForSelector(`#va-list [data-person="${person}"]`, { timeout: 10000 });
        await Promise.all([o.page.waitForNavigation().catch(() => {}), o.page.click(`#va-list [data-person="${person}"]`)]);
        await settle(o.page);
        await o.page.waitForSelector('#view-as-band', { timeout: 10000 });
        // "ניהול תהליכים" (docs/ops.md, section 173): everyone in Ofir's table lands on the table of their world and has
        // no "המשימות שלי" entry; its address opens the table. Only Eli (not in Ofir's table) keeps it.
        if (person !== 'eli') {
          assert.match(o.page.url(), /my-table\.html/, `${person} lands on the table`);
          const menu = await o.page.evaluate(() => [...document.querySelectorAll('#ptb-more-list a, #app-side .side-link')].map((a) => (a.getAttribute('href') || '')));
          assert.ok(!menu.some((h) => /clients\.html(#mine)?$/.test(h)), `${person}: no "המשימות שלי" (${menu.join(' ')})`);
          await o.page.goto(`${BASE}clients.html#mine`);
          await o.page.waitForURL(/my-table\.html/, { timeout: 10000 });
          await settle(o.page);
          await shot(o.page, `${size.name}-v17-${person}`);
          await Promise.all([o.page.waitForNavigation().catch(() => {}), o.page.click('#va-band-back')]);
          await settle(o.page);
          assert.deepEqual(o.writes, [], 'no write reached the server');
          return;
        }
        if (!/clients\.html/.test(o.page.url()) || !/#mine|clients\.html$/.test(o.page.url())) {
          await o.page.goto(`${BASE}clients.html#mine`);
          await settle(o.page);
        }
        const got = await shownProcs(o.page);
        const mine = V17[person] || new Set();
        const foreign = got.filter((p) => !mine.has(p));
        assert.deepEqual(foreign, [], `${person} sees processes that are not theirs in v17: ${foreign.join(',')} (shown: ${got.join(',')})`);
        for (const p of GONE[person] || []) assert.ok(!got.includes(p), `${person} still has ${p}`);
        console.log(`    ${person}: ${got.join(' ') || '(nothing open)'}`);
        await shot(o.page, `${size.name}-v17-${person}`);
        await Promise.all([o.page.waitForNavigation().catch(() => {}), o.page.click('#va-band-back')]);
        await settle(o.page);
        assert.deepEqual(o.writes, [], 'no write reached the server');
      });
    }
    await o.ctx.close();
  } finally { await browser.close(); }
}

if (errors.length) { console.log(`page errors:\n  ${errors.join('\n  ')}`); failed += errors.length; }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
