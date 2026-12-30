#!/usr/bin/env node
// The new system first for the owner, and "צפייה בתור" (docs/ops.md, section 167), in a real
// browser on the fake database of tests/late-world.mjs. Desktop Chromium 1366 and iPhone 13 WebKit.
//  1. Everyone else opens the live system (app/live/), and sees exactly what the live site shows:
//     the menu and the page's text are compared with the live ref served by BASE_LIVE_URL (a
//     checkout of origin/fix/hide-late), page by page and role by role.
//  2. The owner's device (NS_FORCE 'new': the owner of the tests is not the account of NEW_FIRST) opens
//     the new system: "טבלת ניהול" and "הגדרות שלבים", the "צפייה בתור" button.
//  3. Viewing as each person: the band, their own menu (as when they open the new system
//     themselves), their "המשימות שלי"; a write tried from the page and from the data layer never
//     reaches the server; "חזרה אליי" ends it.
// Screenshots (SHOTS_OUT) never go into the repository.
//
//   npx -y http-server -p 8502 -s -c-1 . &                   (this branch)
//   npx -y http-server -p 8503 -s -c-1 <live checkout> &      (origin/fix/hide-late)
//   BASE_URL=http://localhost:8502/ BASE_LIVE_URL=http://localhost:8503/ SHOTS_OUT=/tmp/ns node tests/new-system-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, lateWorld } from './late-world.mjs';
import { writeOf } from '../app/view-as.js';

const BASE = process.env.BASE_URL || 'http://localhost:8502/';
const LIVE = process.env.BASE_LIVE_URL || null;
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const PEOPLE_TO_VIEW = (process.env.VIEW || 'irit,lior,ofir,ilai,nirel,nadia,yariv,anna,eli,stav,omer,amit').split(',');

const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] } },
].filter((s) => !ONLY || ONLY.includes(s.name));

const errors = [];
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log(`ok  ${name}`); } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${String(e.message || e).split('\n').slice(0, 6).join('\n     ')}`);
  }
};

async function open(browser, size, person, { base = BASE, path = 'clients.html#mine', force = null } = {}) {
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
  const loaded = [];
  page.on('request', (q) => { try { const u = new URL(q.url()); if (u.pathname.endsWith('.js')) loaded.push(u.pathname); } catch { /* not a URL */ } });
  page.on('pageerror', (e) => { if (!/Skipping view transition|Transition was|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person}: ${e}`); });
  await page.goto(`${base}${path}`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form && await page.locator('#lg-email').isVisible()) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
    await settle(page);
    // Opened again, signed in: what anyone sees on opening the page (not the sign-in's own walk).
    await page.goto(`${base}${path}`);
  }
  await settle(page);
  return { ctx, page, writes, loaded };
}
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => !('boot' in document.documentElement.dataset), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
}
const shot = async (page, name) => { if (OUT) await page.screenshot({ path: `${OUT}${name}.png`, fullPage: false }); };
// What the person sees: the menu's entries and the page's text (numbers that tick are kept: the clock is fixed).
const seen = (page) => page.evaluate(() => {
  const menu = [...document.querySelectorAll('#app-side .side-link, #app-side .side-k')].map((a) => a.textContent.trim()).filter(Boolean);
  // The running clocks tick between two pages opened one after the other.
  const main = (document.querySelector('main') || document.body).innerText.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '#').replace(/\s+/g, ' ').trim();
  const sw = document.getElementById('profile-switch')?.textContent || '';
  return { menu, main, sw };
});
// The way in: the top bar's button on a wide screen; on a phone the slim line, or "החלפה" in the band.
const ENTRY = '#view-as-btn:visible, #va-strip-open:visible, #va-band-change:visible, #ptb-more-top #view-as-btn';
// On a phone "צפייה בתור" sits in the band's "עוד" list (my-table.html, docs/ops.md section 173): open it first.
async function clickEntry(page) {
  if (await page.locator('#va-band-change:visible, #va-strip-open:visible').count()) return page.click('#va-band-change:visible, #va-strip-open:visible');
  if (await page.locator('#ptb-more-top #view-as-btn').count() && !(await page.locator('#view-as-btn:visible').count())) await page.click('#ptb-more');
  return page.click('#view-as-btn:visible');
}
const systemOf = (page) => page.evaluate(() => document.documentElement.dataset.system || '');

const ROLE_PAGES = {
  irit: ['clients.html#mine', 'owner.html'], lior: ['clients.html#mine', 'owner.html'], ofir: ['clients.html#mine'],
  ilai: ['clients.html#mine'], nadia: ['clients.html#mine'], yariv: ['editor.html'], eli: ['clients.html#mine'],
  stav: ['clients.html#mine'], omer: ['clients.html#mine'], amit: ['clients.html#mine'], owner: ['clients.html#mine', 'owner.html'],
};

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    // 1. Everyone but the owner of NEW_FIRST: the live system, the same as the live ref.
    for (const [person, pages] of Object.entries(ROLE_PAGES)) {
      for (const path of pages) {
        await step(`${size.name}: ${person} ${path} opens the live system${LIVE ? ', as the live site' : ''}`, async () => {
          const a = await open(browser, size, person, { path });
          try {
            assert.equal(await systemOf(a.page), 'live');
            assert.equal(await a.page.locator('#view-as-btn, #view-as-strip, #view-as-band').count(), 0, 'no view-as');
            assert.equal(await a.page.evaluate(() => document.documentElement.classList.contains('ns-on')), false);
            const { loaded } = a;
            const entry = path.split(/[#?]/)[0].replace('.html', '');
            assert.ok(loaded.some((p) => p.includes('/app/live/')), 'live modules loaded');
            assert.ok(!loaded.some((p) => /\/app\/(process-table|process-settings|morning-digest|view-as-ui)/.test(p)), `no new-system module: ${loaded.filter((p) => /process|view-as/.test(p)).join(',')}`);
            if (person === 'irit' || person === 'owner') await shot(a.page, `${size.name}-live-${person}-${entry}`);
            if (LIVE) {
              const b = await open(browser, size, person, { base: LIVE, path });
              try {
                const [x, y] = [await seen(a.page), await seen(b.page)];
                assert.deepEqual(x.menu, y.menu, 'the same menu');
                assert.equal(x.sw, y.sw, 'the same profile switch');
                assert.equal(x.main, y.main, 'the same page text');
              } finally { await b.ctx.close(); }
            }
          } finally { await a.ctx.close(); }
        });
      }
    }

    // 1b. A page only the new system has (my-table.html, data-new-only): the live system goes to clients.html.
    await step(`${size.name}: irit opening my-table.html in the live system lands on clients.html`, async () => {
      const a = await open(browser, size, 'irit', { path: 'my-table.html' });
      try {
        await a.page.waitForURL(/clients\.html/, { timeout: 10000 });
        assert.equal(await systemOf(a.page), 'live');
        assert.ok(!a.loaded.some((p) => /\/app\/(my-table|process-mine)\.js/.test(p)), 'no new-system module');
      } finally { await a.ctx.close(); }
    });
    // 1c. The same person in the new system has "הטבלה שלי" and the page opens.
    await step(`${size.name}: irit in the new system: הטבלה שלי opens`, async () => {
      const a = await open(browser, size, 'irit', { path: 'my-table.html', force: 'new' });
      try {
        assert.equal(await systemOf(a.page), 'new');
        assert.match(a.page.url(), /my-table\.html/);
        await shot(a.page, `${size.name}-new-irit-my-table`);
      } finally { await a.ctx.close(); }
    });

    // 2. The owner's device: the new system.
    const o = await open(browser, size, 'owner', { path: 'owner.html', force: 'new' });
    await step(`${size.name}: the owner sees the new system and the view-as button`, async () => {
      assert.equal(await systemOf(o.page), 'new');
      await o.page.waitForSelector(ENTRY, { timeout: 10000, state: 'attached' });
      assert.equal(await o.page.locator('#tab-process').isVisible(), true, 'טבלת ניהול');
      await shot(o.page, `${size.name}-new-owner-owner`);
    });

    // 3. Viewing as each person.
    for (const person of PEOPLE_TO_VIEW) {
      await step(`${size.name}: view as ${person}: their menu, the band, no write leaves the page`, async () => {
        const before = o.writes.length;
        await clickEntry(o.page);
        await o.page.waitForSelector(`#va-list [data-person="${person}"]`, { timeout: 10000 });
        if (person === PEOPLE_TO_VIEW[0]) await shot(o.page, `${size.name}-view-as-picker`);
        await Promise.all([o.page.waitForNavigation().catch(() => {}), o.page.click(`#va-list [data-person="${person}"]`)]);
        await settle(o.page);
        await o.page.waitForSelector('#view-as-band', { timeout: 10000 });
        const band = await o.page.locator('#view-as-band .va-t').textContent();
        assert.match(band, /^צפייה בתור .+ - אי אפשר לסמן או לשנות$/);
        const viewed = await seen(o.page);
        // The person's own new-system screen, signed in as themselves.
        const d = await open(browser, size, person, { path: new URL(o.page.url()).pathname.split('/').pop() + new URL(o.page.url()).hash, force: 'new' });
        try {
          const own = await seen(d.page);
          assert.deepEqual(viewed.menu, own.menu, 'the same menu as theirs');
          assert.equal(viewed.sw, own.sw, 'the same profile switch');
        } finally { await d.ctx.close(); }
        await shot(o.page, `${size.name}-view-as-${person}`);
        // A write from the page: the first "done"-like button, then the data layer itself.
        const btn = o.page.locator('main button:visible', { hasText: /סיימתי|בוצע|שמירה|סימון/ }).first();
        if (await btn.count()) {
          await btn.click({ timeout: 3000 }).catch(() => {});
          await o.page.waitForTimeout(600);
          const confirm = o.page.locator('dialog[open] button:visible', { hasText: /סיימתי|בוצע|שמירה|כן|אישור/ }).first();
          if (await confirm.count()) { await confirm.click({ timeout: 2000 }).catch(() => {}); await o.page.waitForTimeout(600); }
        }
        const tried = await o.page.evaluate(async () => {
          const { supabase } = await import(new URL('app/supa.js', location.href).href);
          const ins = await supabase.from('client_tasks').insert({ title: 'x' });
          const rpc = await supabase.rpc('reminders_mark_read', {});
          const upd = await supabase.from('clients').update({ name: 'x' }).eq('id', '0');
          const read = await supabase.rpc('is_staff');
          return { ins: ins.error?.code, rpc: rpc.error?.code, upd: upd.error?.code, read: read.error ? 'error' : 'ok' };
        });
        assert.deepEqual(tried, { ins: 'view_as', rpc: 'view_as', upd: 'view_as', read: 'ok' });
        await o.page.waitForFunction(() => document.getElementById('va-said')?.textContent, null, { timeout: 3000 });
        assert.deepEqual(o.writes.slice(before), [], 'no write reached the server');
        // Back to the owner (a panel the refused save left open first: "ניהול תהליכים", section 173, keeps it open with "לא נשמר").
        await o.page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((x) => x.close()));
        await Promise.all([o.page.waitForNavigation().catch(() => {}), o.page.click('#va-band-back')]);
        await settle(o.page);
        assert.equal(await o.page.locator('#view-as-band').count(), 0);
        assert.equal((await o.page.locator(ENTRY).textContent()).trim(), 'צפייה בתור');
      });
    }
    await o.ctx.close();
  } finally { await browser.close(); }
}

if (errors.length) { console.log(`page errors:\n  ${errors.join('\n  ')}`); failed += errors.length; }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
