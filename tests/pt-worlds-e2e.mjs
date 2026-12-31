#!/usr/bin/env node
// Every person's own world (the owner, 31.12.2026; docs/ops.md, section 175), in a real browser on the fake
// database of tests/late-world.mjs; desktop Chromium 1366 and iPhone 13 WebKit. The owner signs in, then
// "צפייה בתור" each person:
//   - the table managers (the owners, Irit, Ofir, Lior) land on the whole table, with "הטבלה שלי" / "כל הטבלה";
//   - Anna and Nadia: their four tabs only, no choice of world, no contract and no "הלקוחות שלי בעריכה";
//   - Omer and Amit: no contract in "עוד"; nobody has מבט מנהל, מעקב לקוחות, החלטות, תובנות, שנת החבילה;
//     the owners have "הגדרות שלבים", which opens owner.html#settings;
//   - Yariv's table: only the clients he edits, "נערכו X מתוך Y" on the cell;
//   - a cell of the person's own step opens its page (desktop: the link under the cell; a phone: the panel);
//   - the client's name offers the card to everyone.
// SHOTS_OUT: a picture per person and size.
//
//   npx -y http-server -p 8561 -s -c-1 . &
//   BASE_URL=http://localhost:8561/ SHOTS_OUT=/tmp/shots node tests/pt-worlds-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld, cid } from './late-world.mjs';
import { writeOf } from '../app/view-as.js';

const BASE = process.env.BASE_URL || 'http://localhost:8561/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } }, prefix: 'desk' },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] }, prefix: 'phone' },
].filter((s) => !ONLY || ONLY.includes(s.name));
const ALL = ['table', 'pkg', 'sales', 'char', 'sched', 'setup', 'scripts', 'shoot', 'edit', 'ops', 'complaints', 'keep'];
const GONE = /^(owner\.html|tracking\.html|decisions\.html|insights\.html|year\.html)$/;
// Each person's own step and the page its cell opens (the client of the first row).
const OPENS = {
  ofir: { step: 'char.done', many: [/^intake\.html\?id=.+&only=char$/, /^intake\.html\?id=.+&doc=1$/] },
  irit: { step: 'sched.date', href: /^calendar\.html$/ },
  lior: { step: 'shoot.done', href: /^shoot\.html\?id=/ },
  ilai: { step: 'ops.gantt', href: /^gantt\.html\?id=/ },
  omer: { step: 'scripts.written', href: /^scripts\.html\?id=/ },
  amit: { step: 'setup.gfx', href: /^client\.html\?id=[^#]+$/ },
  stav: { step: 'sales.paid', href: /^deal\.html$/ },
  yariv: { step: 'edit.edited', href: /^editor\.html#c-/ },
  anna: { step: 'char.access', href: /^client\.html\?id=/ },
  nadia: { step: 'char.access', href: /^client\.html\?id=/ },
};
const PEOPLE = ['irit', 'ofir', 'lior', 'ilai', 'omer', 'amit', 'stav', 'yariv', 'anna', 'nadia'];
// Yariv edits two clients of this world: one as its editor, one as a later round's.
const YARIV = [cid(12), cid(14)];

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
  await page.waitForTimeout(600);
}
function world() {
  const db = lateWorld();
  for (const c of db.clients) if (c.editor === 'yariv') c.editor = 'nadia';
  const a = db.clients.find((c) => c.id === YARIV[0]);
  const b = db.clients.find((c) => c.id === YARIV[1]);
  a.editor = 'yariv';
  b.editor = 'anna';
  b.rounds = [...(b.rounds || []), { n: 2, editor: 'yariv' }];
  return db;
}
async function open(browser, size) {
  const fake = makeFlowFake(world());
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.clock.install({ time: NOW });
  await ctx.addInitScript(() => { try { localStorage.setItem('astrateg.ns.force', 'new'); } catch { /* none */ } });
  const writes = [];
  await ctx.route(`${SUPA}/**`, (r) => {
    const w = writeOf(SUPA, r.request().url(), r.request().method());
    if (w) writes.push(`${r.request().method()} ${w}`);
    return fake.route(r);
  });
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name}: ${e}`); });
  await page.goto(`${BASE}clients.html`);
  await page.waitForSelector('#lg-email', { timeout: 8000 });
  await page.fill('#lg-email', emailOf('owner'));
  await page.fill('#lg-pass', 'correct-horse');
  await page.click('#lg-submit');
  await settle(page);
  return { ctx, page, writes };
}
const tabsOf = (page) => page.locator('#ptb-tabs .pt-tab').evaluateAll((b) => b.map((x) => x.id.replace(/^pt-tab-/, '')));
const pageName = (page) => page.evaluate(() => location.pathname.split('/').pop());
async function clickEntry(page) {
  if (await page.locator('#va-band-change:visible, #va-strip-open:visible').count()) return page.click('#va-band-change:visible, #va-strip-open:visible');
  if (await page.locator('#ptb-more-top #view-as-btn').count() && !(await page.locator('#view-as-btn:visible').count())) await page.click('#ptb-more');
  return page.click('#view-as-btn:visible');
}
async function viewAs(page, person) {
  await clickEntry(page);
  await page.waitForSelector(`#va-list [data-person="${person}"]`, { timeout: 10000 });
  await Promise.all([page.waitForNavigation().catch(() => {}), page.click(`#va-list [data-person="${person}"]`)]);
  await page.waitForURL(/my-table\.html/, { timeout: 10000 }).catch(() => {});
  await settle(page);
}
const moreHrefs = (page) => page.locator('#ptb-more-list a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
const moreWords = (page) => page.locator('#ptb-more-list a').evaluateAll((as) => as.map((a) => a.textContent.trim()));
async function shot(page, size, name) {
  if (!OUT) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}${size.prefix}-${name}.png` });
}
// The client ids of the rows shown (the computer's table, or the phone's cards).
const rowIds = (page, phone) => page.locator(phone ? '#view-mine .pt-cards > .pt-card' : '#view-mine table.pt-table tbody tr').evaluateAll((rs) => rs.map((r) => r.dataset.k));

for (const size of SIZES) {
  const phone = size.prefix === 'phone';
  const browser = await size.engine.launch();
  try {
    const o = await open(browser, size);
    const page = o.page;
    await step(`${size.name}: the owner: the whole table, no "הטבלה שלי" (no world of his own); "עוד" has "הגדרות שלבים" and none of the five pages`, async () => {
      assert.equal(await pageName(page), 'my-table.html');
      assert.deepEqual(await tabsOf(page), ALL);
      assert.equal(await page.locator('#pt-world').inputValue(), '');
      assert.equal(await page.locator('#pt-mine-toggle').count(), 0);
      const more = await moreHrefs(page);
      assert.ok(more.includes('owner.html#settings'), more.join(' '));
      assert.ok(!more.some((h) => GONE.test(h)), more.join(' '));
      assert.ok((await moreWords(page)).includes('הגדרות שלבים'));
      await shot(page, size, 'owner');
    });
    await step(`${size.name}: the owner: "הגדרות שלבים" opens the step settings`, async () => {
      await page.goto(`${BASE}owner.html#settings`);
      await settle(page);
      await page.waitForSelector('#view-settings:not([hidden])', { timeout: 10000 });
      await page.goto(`${BASE}my-table.html`);
      await settle(page);
    });
    await step(`${size.name}: the client's name offers the card to the owner`, async () => {
      await page.locator('#view-mine .pt-cn:visible').first().click();
      assert.ok(await page.locator('dialog.pt-dlg[open] a[data-tool="card"]').isVisible());
      await page.keyboard.press('Escape');
    });

    for (const p of PEOPLE) {
      await step(`${size.name}: view as ${p}: lands on the right table; "עוד" without the five pages; the cell opens its page; the card from the name`, async () => {
        await viewAs(page, p);
        assert.equal(await pageName(page), 'my-table.html');
        const manager = ['irit', 'ofir', 'lior'].includes(p);
        const tabs = await tabsOf(page);
        const more = await moreHrefs(page);
        assert.ok(!more.some((h) => GONE.test(h)), `${p}: ${more.join(' ')}`);
        assert.ok(!more.includes('owner.html#settings'), `${p}: no settings`);
        if (manager) {
          assert.deepEqual(tabs, ALL, 'a table manager lands on the whole table');
          assert.equal(await page.locator('#pt-world').inputValue(), '', '"העולם של" on "כולם"');
          const flip = page.locator('#pt-mine-toggle');
          assert.equal((await flip.textContent()).trim(), 'הטבלה שלי');
          await flip.click();
          await page.waitForTimeout(300);
          const mine = await tabsOf(page);
          assert.ok(mine.length < ALL.length && mine[0] === 'table', `${p}'s own world: ${mine}`);
          assert.equal((await page.locator('#pt-mine-toggle').textContent()).trim(), 'כל הטבלה');
          assert.equal(await page.locator('#pt-world').inputValue(), p);
          await shot(page, size, `${p}-mine`);
          await page.click('#pt-mine-toggle');
          await page.waitForTimeout(300);
          assert.deepEqual(await tabsOf(page), ALL, 'back to the whole table');
        } else {
          assert.equal(await page.locator('#pt-world').count(), 0, 'no choice of world');
          assert.equal(await page.locator('#pt-mine-toggle').count(), 0);
        }
        if (p === 'anna' || p === 'nadia') {
          assert.deepEqual(tabs, ['table', 'setup', 'edit', 'ops', 'complaints']);
          assert.ok(!more.some((h) => /^(index\.html|quotes\.html|editor\.html)$/.test(h)), `${p}: ${more.join(' ')}`);
          assert.equal(await page.locator('#pt-new-contract').count(), 0);
        }
        if (p === 'omer' || p === 'amit') {
          assert.ok(!more.some((h) => /^(index\.html|quotes\.html)$/.test(h)), `${p}: ${more.join(' ')}`);
          assert.equal(await page.locator('#pt-new-contract').count(), 0);
        }
        if (p === 'yariv') {
          const ids = await rowIds(page, phone);
          assert.deepEqual([...ids].sort(), [...YARIV].sort(), `Yariv's rows: ${ids}`);
        }
        // The step's own page.
        const want = OPENS[p];
        if (!phone) {
          const go = page.locator(`#view-mine table.pt-table tbody tr td .pt-cw > .pt-go[data-step="${want.step}"]`).first();
          await go.waitFor({ timeout: 5000 });
          if (want.many) {
            await go.click();
            const hrefs = await page.locator('dialog.pt-dlg[open] a.pt-open').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
            const words = await page.locator('dialog.pt-dlg[open] a.pt-open').evaluateAll((as) => as.map((a) => a.textContent.trim()));
            assert.deepEqual(words, ['ביצוע אפיון', 'צפייה בטופס האפיון']);
            want.many.forEach((re, i) => assert.match(hrefs[i], re));
            await shot(page, size, `${p}-open`);
            await page.keyboard.press('Escape');
          } else {
            assert.match(await go.getAttribute('href'), want.href);
          }
          // Not one's own step: no link under the cell (a table manager has it in the step's panel).
          const others = await page.locator('#view-mine table.pt-table tbody tr td .pt-cw > .pt-go').evaluateAll((as) => [...new Set(as.map((a) => a.dataset.step))]);
          assert.ok(others.every((s) => s), `${p}: ${others}`);
        } else {
          // A phone: the card's tile, the map, the step: its panel opens the page.
          const tile = page.locator('#view-mine .pt-card:visible .pt-tile').first();
          await tile.click();
          await page.waitForSelector('dialog.pt-dlg[open] .pt-map-step');
          const idx = await page.evaluate((stepId) => {
            const want = { 'char.done': 'אפיון בוצע', 'sched.date': 'תאריך סגור עם כולם', 'shoot.done': 'צולם והחומרים אצלנו', 'ops.gantt': 'גאנט מאושר', 'scripts.written': 'התסריטים נכתבו', 'setup.gfx': 'גרפיקות ראשונות', 'sales.paid': 'סליקה וחוזה', 'edit.edited': 'נערך', 'char.access': 'גישות התקבלו' }[stepId];
            return [...document.querySelectorAll('dialog.pt-dlg[open] .pt-map-step')].findIndex((b) => b.textContent.includes(want));
          }, want.step);
          assert.ok(idx >= 0, `${p}: the step ${want.step} in the client's map`);
          {
            await page.locator('dialog.pt-dlg[open] .pt-map-step').nth(idx).click();
            await page.waitForSelector('dialog.pt-dlg[open] .pt-opens a', { timeout: 5000 });
            const hrefs = await page.locator('dialog.pt-dlg[open] .pt-opens a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
            if (want.many) want.many.forEach((re, i) => assert.match(hrefs[i], re));
            else assert.match(hrefs[0], want.href);
            await shot(page, size, `${p}-open`);
          }
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
          if (await page.locator('dialog.pt-dlg[open]').count()) await page.keyboard.press('Escape');
        }
        await page.locator('#view-mine .pt-cn:visible').first().click();
        assert.ok(await page.locator('dialog.pt-dlg[open] a[data-tool="card"]').isVisible(), 'the card from the name');
        await page.keyboard.press('Escape');
        await shot(page, size, p);
        assert.deepEqual(o.writes, [], 'no write reached the server');
      });
    }
    await step(`${size.name}: Yariv's cell says "נערכו X מתוך Y" when the counters know`, async () => {
      if (phone) return;
      await viewAs(page, 'yariv');
      const subs = await page.locator('#view-mine .pt-edited').allTextContents();
      if (subs.length) assert.ok(subs.every((t) => /^נערכו \d+ מתוך \d+$/.test(t)), subs.join('|'));
    });
    await o.ctx.close();
  } finally { await browser.close(); }
}

if (errors.length) { console.log(`page errors:\n  ${errors.join('\n  ')}`); failed += errors.length; }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
