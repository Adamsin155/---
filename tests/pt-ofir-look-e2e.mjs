#!/usr/bin/env node
// "ניהול תהליכים" in Ofir's layout (docs/ops.md, section 173), in a real browser on the fake database of
// tests/late-world.mjs. Desktop Chromium 1366 and iPhone 13 WebKit. The owner signs in and lands on the
// table ("כולם", every domain); then "צפייה בתור" each person in Ofir's table: they land on the table of
// their own world, with exactly Ofir's tabs, no "המשימות שלי" anywhere in the band or in "עוד", "עוד"
// lists their pages (shell-rules.js moreOf), "גאנט תוכן" in the band for whoever has it (Ilai: it opens
// the content Gantt), "יצירת חוזה חדש" for the owners, Irit, Ofir and Lior only, and the accesses of
// Anna and Nadia as a column of "5. הקמה" (no "3. אפיון"). Eli keeps his page. index.html for Amit,
// Omer, Anna or Nadia says it is not theirs. The live system has no such page and keeps "המשימות שלי".
// SHOTS_OUT: a picture of every person's every tab, named as Ofir's (desk-NN.png, phone-NN.png, his
// list.tsv numbers), and list.tsv beside them. Never into the repository.
//
//   npx -y http-server -p 8541 -s -c-1 . &      (this worktree)
//   BASE_URL=http://localhost:8541/ SHOTS_OUT=/tmp/shots node tests/pt-ofir-look-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld } from './late-world.mjs';
import { writeOf } from '../app/view-as.js';
import { scopeOf } from '../app/protocol.js';

const BASE = process.env.BASE_URL || 'http://localhost:8541/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } }, prefix: 'desk' },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] }, prefix: 'phone' },
].filter((s) => !ONLY || ONLY.includes(s.name));

// Ofir's worlds (his list.tsv; the owner, 30.12.2026), in our words ("10. תלונות" for his "משברים").
// `no`: the number of his first picture of that person. Semion is not shown (the owner); Adam is an owner account.
const ALL = ['table', 'pkg', 'sales', 'char', 'sched', 'setup', 'scripts', 'shoot', 'edit', 'ops', 'complaints', 'keep'];
const WORLDS = [
  { person: 'owner', heb: 'כל התחומים', tabs: ALL, no: 1 },
  { person: 'omer', heb: 'עומר', tabs: ['table', 'pkg', 'scripts'], no: 13 },
  { person: 'stav', heb: 'סתיו', tabs: ['table', 'sales', 'keep'], no: 16 },
  { person: 'ofir', heb: 'אופיר', tabs: ['table', 'char', 'complaints'], no: 19 },
  { person: 'irit', heb: 'עירית', tabs: ['table', 'sched', 'ops', 'complaints'], no: 22 },
  { person: 'amit', heb: 'עמית', tabs: ['table', 'setup'], no: 26 },
  { person: 'ilai', heb: 'עילאי', tabs: ['table', 'setup', 'ops'], no: 28 },
  { person: 'anna', heb: 'אנה', tabs: ['table', 'setup', 'edit', 'ops', 'complaints'], no: 31 },
  { person: 'nadia', heb: 'נדיה', tabs: ['table', 'setup', 'edit', 'ops', 'complaints'], no: 36 },
  { person: 'lior', heb: 'ליאור', tabs: ['table', 'shoot', 'complaints'], no: 41 },
  { person: 'yariv', heb: 'יריב', tabs: ['table', 'edit'], no: 44 },
].filter((w) => !process.env.VIEW || process.env.VIEW.split(',').includes(w.person));
const TAB_WORDS = { table: 'טבלת ניהול', pkg: '1. חבילה', sales: '2. מכירות', char: '3. אפיון', sched: '4. קביעת יום צילום', setup: '5. הקמה', scripts: '6. תסריטים', shoot: '7. יום צילום', edit: '8. עריכה', ops: '9. ניהול שוטף', complaints: '10. תלונות', keep: '11. שימור' };
const BUILDERS = new Set(['owner', 'irit', 'ofir', 'lior']);

const errors = [];
let failed = 0;
const list = [];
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
async function open(browser, size, person, { path = 'clients.html', force = 'new' } = {}) {
  const fake = makeFlowFake(lateWorld());
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.clock.install({ time: NOW });
  await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, force);
  const writes = [];
  await ctx.route(`${SUPA}/**`, (r) => {
    const w = writeOf(SUPA, r.request().url(), r.request().method());
    if (w) writes.push(`${r.request().method()} ${w}`);
    return fake.route(r);
  });
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  // WebKit reports a request cut by leaving the page as "access control checks": not an error of the page.
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person}: ${e}`); });
  await page.goto(`${BASE}${path}`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form && await page.locator('#lg-email').isVisible()) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
  }
  await settle(page);
  return { ctx, page, writes };
}
const tabsOf = (page) => page.locator('#ptb-tabs .pt-tab').evaluateAll((b) => b.map((x) => x.id.replace(/^pt-tab-/, '')));
const pageName = (page) => page.evaluate(() => location.pathname.split('/').pop());
// On a phone "צפייה בתור" sits in the band's "עוד" list (my-table.html, docs/ops.md section 173): open it first.
async function clickEntry(page) {
  if (await page.locator('#va-band-change:visible, #va-strip-open:visible').count()) return page.click('#va-band-change:visible, #va-strip-open:visible');
  if (await page.locator('#ptb-more-top #view-as-btn').count() && !(await page.locator('#view-as-btn:visible').count())) await page.click('#ptb-more');
  return page.click('#view-as-btn:visible');
}
async function viewAs(page, person) {
  await clickEntry(page);
  await page.waitForSelector(`#va-list [data-person="${person}"]`, { timeout: 10000 });
  await Promise.all([page.waitForNavigation().catch(() => {}), page.click(`#va-list [data-person="${person}"]`)]);
  await page.waitForURL(/my-table\.html|clients\.html/, { timeout: 10000 }).catch(() => {});
  await settle(page);
  if (/clients\.html/.test(page.url()) && person !== 'eli') { await page.waitForURL(/my-table\.html/, { timeout: 8000 }).catch(() => {}); await settle(page); }
}
async function shoot(page, size, w, tab, i) {
  if (!OUT) return;
  const no = String(w.no + i).padStart(2, '0');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}${size.prefix}-${no}.png` });
  list.push(`${size.prefix}-${no}.png\t${w.heb}\t${TAB_WORDS[tab]}`);
}

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    const o = await open(browser, size, 'owner');
    await step(`${size.name}: the owner signs in and lands on "ניהול תהליכים", "כולם", every domain`, async () => {
      assert.equal(await pageName(o.page), 'my-table.html');
      assert.equal(await o.page.locator('#app-side').count(), 0, 'no side menu');
      assert.equal(await o.page.locator('#pt-world').inputValue(), '');
      assert.deepEqual(await tabsOf(o.page), ALL);
      assert.ok(await o.page.locator('#pt-new-contract').isVisible(), '"יצירת חוזה חדש"');
    });

    for (const w of WORLDS) {
      await step(`${size.name}: ${w.person}: lands on the table of their world, Ofir's tabs, "עוד", no "המשימות שלי"`, async () => {
        if (w.person !== 'owner') await viewAs(o.page, w.person);
        assert.equal(await pageName(o.page), 'my-table.html', `${w.person} lands on ${o.page.url()}`);
        // The table managers (Irit, Ofir, Lior) land on the whole table (section 175): "הטבלה שלי" shows their world.
        if (['irit', 'ofir', 'lior'].includes(w.person)) {
          assert.deepEqual(await tabsOf(o.page), ALL, `${w.person} lands on the whole table`);
          await o.page.click('#pt-mine-toggle');
          await o.page.waitForTimeout(300);
        }
        assert.deepEqual(await tabsOf(o.page), w.tabs);
        if (w.person !== 'owner') {
          const label = await o.page.locator('#ptb-world').innerText();
          const sel = o.page.locator('#pt-world');
          // A manager may switch ("העולם של" is a choice, on their own world); anyone else sees their name.
          if (await sel.count()) assert.equal(await sel.inputValue(), w.person, 'a manager opens on their own world');
          else assert.match(label, new RegExp(`העולם של[\\s\\S]*${w.heb}`), `the band says whose world: ${label}`);
        }
        const band = await o.page.locator('#ptb-head').innerText();
        assert.ok(!/המשימות שלי/.test(band), 'no "המשימות שלי" in the band');
        const more = await o.page.locator('#ptb-more-list > a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
        const { bandTools } = await import('../app/shell-rules.js');
        assert.ok(!more.some((h) => /clients\.html(#mine)?$|my-table\.html|pass\.html/.test(h)), `no "המשימות שלי", the table or pass.html in "עוד": ${more.join(' ')}`);
        const { bandMore: moreOf } = await import('../app/shell-rules.js'); // "עוד" without the band's own buttons (section 175)
        globalThis.document ||= { documentElement: { classList: { contains: (c) => c === 'ns-on' } } };
        const me = w.person === 'owner' ? null : w.person;
        const want = moreOf({ me, scope: me ? scopeOf(me) : 'office', error: null }).map((it) => it.href);
        assert.deepEqual(more, want, '"עוד" is the person\'s menu without "המשימות שלי"');
        // A phone: only "גאנט תוכן" and "עוד" in the band; התראות, צפייה בתור, התנתקות at the top of "עוד".
        const inBand = await o.page.locator('#ptb-acts .ptb-btn:visible').evaluateAll((b) => b.map((x) => x.id));
        const inTop = await o.page.locator('#ptb-more-top .ptb-btn').evaluateAll((b) => b.map((x) => x.id));
        if (size.prefix === 'phone') {
          assert.ok(inBand.every((id) => id === 'ptb-gantt' || id === 'ptb-more' || id.startsWith('ptb-t-')), `phone band: ${inBand}`);
          assert.ok(inTop.includes('btn-logout') && inTop.includes('btn-inbox'), `phone "עוד" top: ${inTop}`);
        } else {
          assert.equal(inTop.length, 0, `desktop keeps them in the band: ${inTop}`);
          assert.ok(inBand.includes('btn-logout'), `desktop band: ${inBand}`);
        }
        if (!(await o.page.locator('#ptb-more').isVisible())) assert.equal(more.length, 0, 'no "עוד" only when it would be empty');
        else {
        await o.page.click('#ptb-more');
        assert.ok(await o.page.locator('#ptb-more-list').isVisible(), '"עוד" opens');
        if (size.prefix === 'phone') assert.ok(await o.page.locator('#ptb-more-top #btn-logout').isVisible(), 'התנתקות in the open "עוד"');
        if (size.prefix === 'phone' && OUT && w.person === 'ilai') await o.page.screenshot({ path: `${OUT}phone-ilai-more-open.png` });
        await o.page.keyboard.press('Escape');
        }
        assert.equal(await o.page.locator('#pt-new-contract').count(), BUILDERS.has(w.person) ? 1 : 0, `"יצירת חוזה חדש" for ${w.person}`);
        const hasGantt = bandTools({ me, scope: me ? scopeOf(me) : 'office', error: null }).some((t) => t.id === 'gantt');
        assert.equal(await o.page.locator('#ptb-gantt').count() > 0 && await o.page.locator('#ptb-gantt').isVisible(), hasGantt, `"גאנט תוכן" in the band for ${w.person}`);
        if (['anna', 'nadia'].includes(w.person)) {
          const heads = await o.page.locator('#view-mine thead').innerText();
          assert.match(heads, /5\. הקמה[\s\S]*גישות/, 'the accesses are a column of "5. הקמה"');
        }
        for (const [i, tab] of w.tabs.entries()) {
          await o.page.click(`#pt-tab-${tab}`);
          await o.page.waitForTimeout(350);
          assert.equal(await o.page.locator(`#pt-tab-${tab}`).getAttribute('aria-selected'), 'true');
          if (tab !== 'table') assert.ok(await o.page.locator('#view-mine .pt-ah h2').first().isVisible(), `${tab}: the domain's head`);
          if (tab !== 'table') assert.match(await o.page.locator('#view-mine .pt-owners').innerText(), /אחראים/);
          if (tab === 'setup' && ['anna', 'nadia'].includes(w.person)) assert.match(await o.page.locator('#view-mine thead').innerText(), /1\. גישות/);
          await shoot(o.page, size, w, tab, i);
        }
        await o.page.click('#pt-tab-table');
        assert.deepEqual(o.writes, [], 'no write reached the server');
      });
    }

    await step(`${size.name}: view as Ilai: "גאנט תוכן" in the band opens the content Gantt, and the client's tools keep "גאנט"`, async () => {
      await viewAs(o.page, 'ilai');
      await o.page.locator('#view-mine .pt-cn:visible').first().click();
      const tools = await o.page.locator('.pt-tools-list a').evaluateAll((as) => as.map((a) => a.dataset.tool));
      assert.ok(tools.includes('gantt'), `tools: ${tools.join(',')}`);
      await o.page.keyboard.press('Escape');
      await Promise.all([o.page.waitForNavigation(), o.page.click('#ptb-gantt')]);
      assert.equal(await pageName(o.page), 'gantt.html');
      await o.page.goBack();
      await settle(o.page);
    });

    for (const person of ['amit', 'omer', 'nadia']) {
      await step(`${size.name}: view as ${person}: no contract builder (index.html says it is not theirs)`, async () => {
        await viewAs(o.page, person);
        assert.equal(await o.page.locator('#pt-new-contract').count(), 0);
        assert.ok(!(await o.page.locator('#ptb-more-list a[href="index.html"]').count()), 'no builder in "עוד"');
        await o.page.goto(`${BASE}index.html`);
        await settle(o.page);
        await o.page.waitForSelector('#no-access:not([hidden])', { timeout: 8000 });
        await o.page.goto(`${BASE}my-table.html`);
        await settle(o.page);
      });
    }

    await step(`${size.name}: view as Eli: he keeps his own page (not in Ofir's table)`, async () => {
      await viewAs(o.page, 'eli');
      assert.equal(await pageName(o.page), 'clients.html');
    });

    await step(`${size.name}: clients.html#mine in the new system opens the table`, async () => {
      await viewAs(o.page, 'irit');
      await o.page.goto(`${BASE}clients.html#mine`);
      await o.page.waitForURL(/my-table\.html/, { timeout: 10000 });
      await o.page.click('#va-band-back').catch(() => {});
      await settle(o.page);
    });
    await o.ctx.close();

    await step(`${size.name}: the live system: no such page, "המשימות שלי" as before (Irit)`, async () => {
      const a = await open(browser, size, 'irit', { force: 'live' });
      try {
        assert.equal(await a.page.evaluate(() => document.documentElement.dataset.system), 'live');
        assert.equal(await pageName(a.page), 'clients.html');
        await a.page.goto(`${BASE}my-table.html`);
        await a.page.waitForURL(/clients\.html/, { timeout: 10000 });
      } finally { await a.ctx.close(); }
    });
  } finally { await browser.close(); }
}

if (OUT && list.length) writeFileSync(`${OUT}list.tsv`, `${list.join('\n')}\n`);
if (errors.length) { console.log(`page errors:\n  ${errors.join('\n  ')}`); failed += errors.length; }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
