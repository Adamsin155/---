#!/usr/bin/env node
// "טבלת ניהול" in a real browser (docs/ops.md, section 163), on the fake database of
// tests/late-world.mjs with the four new tables filled with invented rows. Desktop Chromium 1366
// and iPhone 13 WebKit. It checks: the tab is the owners' and the managers' only; the numbers, the
// 11 domains and the client column; a cell's panel (stuck needs a note; a failed save keeps the
// message and what was typed; a good save shows at once); the WhatsApp proposals; the complaints;
// the quotes sent with no amount; real typing in the search; the refresh every 30 seconds.
// Screenshots (SHOTS_OUT) never go into the repository.
//
//   npx -y http-server -p 8493 -s -c-1 . &
//   BASE_URL=http://localhost:8493/ SHOTS_OUT=/tmp/pt node tests/process-table-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, cid } from './late-world.mjs';
import { lateWorld } from './late-world.mjs';
import { clientTools } from '../app/pt-tools.js';
import { scopeOf } from '../app/protocol.js';

const BASE = process.env.BASE_URL || 'http://localhost:8493/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;

function world() {
  const db = lateWorld();
  const c12 = cid(12);
  const c4 = cid(4);
  db.process_marks = [
    { id: 1, client_id: c4, step: 'sched.cmd', state: 'done', done_on: '2026-10-18', note: 'נשלחה פקודה בקבוצה', link: null, source: 'claude', by_email: emailOf('ofir'), at: '2026-10-18T09:00:00Z', update_id: null },
  ];
  db.process_evidence = [
    { id: 1, client_id: c12, kind: 'last_talk', value: { date: '2026-10-19' }, checked_at: '2026-10-20', source: 'claude', by_email: emailOf('ofir'), at: '2026-10-20T06:00:00Z' },
    { id: 2, client_id: c12, kind: 'campaign', value: { state: 'on' }, checked_at: '2026-10-20', source: 'claude', by_email: emailOf('ofir'), at: '2026-10-20T06:00:00Z' },
  ];
  db.process_proposals = [
    { id: 'p-1', client_id: c12, kind: 'דגש', text: 'הלקוח ביקש לא לצלם את המטבח', on_date: '2026-10-19', status: 'waiting', decided_by: null, decided_at: null, created_by: emailOf('ofir'), at: '2026-10-19T10:00:00Z' },
    { id: 'p-2', client_id: c4, kind: 'אישור תסריטים', text: 'הלקוח אישר את התסריטים בקבוצה', on_date: '2026-10-19', status: 'waiting', decided_by: null, decided_at: null, created_by: emailOf('ofir'), at: '2026-10-19T11:00:00Z' },
  ];
  db.client_complaints = [
    { id: 'cr-1', client_id: c12, on_date: '2026-10-18', about: 'עיכוב בסרטונים', said: 'אמרו שבוע ועברו שבועיים', status: 'open', handler: 'irit', what: null, level: 1, created_by: emailOf('ofir'), at: '2026-10-18T10:00:00Z' },
    { id: 'cr-2', client_id: c4, on_date: '2026-10-10', about: 'גרפיקה עם טעות', said: 'מספר הטלפון לא נכון', status: 'handled', handler: 'ilai', what: 'תוקן ועלה מחדש', level: 0, created_by: emailOf('irit'), at: '2026-10-10T10:00:00Z' },
  ];
  db.client_complaints_log = [];
  db.quotes = [
    { id: 'q-1', token: 'a'.repeat(32), number: 'Q-1', client_name: 'עסק בדוי ראשון', created_at: '2026-10-05T09:00:00+03:00', created_by_email: emailOf('irit'), status: 'sent', first_viewed_at: '2026-10-06T09:00:00+03:00', signed_at: null, expires_at: '2026-12-01T09:00:00+02:00', monthly_gross_agorot: 815375 },
    { id: 'q-2', token: 'b'.repeat(32), number: 'Q-2', client_name: 'עסק בדוי שני', created_at: '2026-10-18T09:00:00+03:00', created_by_email: emailOf('irit'), status: 'sent', first_viewed_at: null, signed_at: null, expires_at: '2026-12-01T09:00:00+02:00', monthly_gross_agorot: 100 },
    { id: 'q-3', token: 'c'.repeat(32), number: 'Q-3', client_name: 'חתם כבר', created_at: '2026-10-01T09:00:00+03:00', created_by_email: emailOf('irit'), status: 'signed', signed_at: '2026-10-02T09:00:00+03:00' },
  ];
  return db;
}

const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } }, phone: false },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] }, phone: true },
  // Only the moving of the table (docs/ops.md, section 170): WebKit on a computer.
  { name: 'webkit-1366', engine: webkit, opts: { viewport: { width: 1366, height: 900 } }, phone: false, scrollOnly: true },
].filter((s) => !ONLY || ONLY.includes(s.name));

const errors = [];
let failed = 0;
let current = null; // the page of the run, to close a panel a failed step left open
const tabNames = (page) => page.locator('.pt-tab').evaluateAll((b) => b.map((x) => x.firstChild.textContent));
const step = async (name, fn) => {
  try { await fn(); console.log(`ok  ${name}`); } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${String(e.message || e).split('\n').slice(0, 4).join('\n     ')}`);
    await current?.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }
};

async function open(browser, size, person, db, hash = 'owner.html#process') {
  const fake = makeFlowFake(db);
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  // The new system (app/new-system.js; docs/ops.md, section 167): the owner's device only, so the tests choose it.
  await ctx.addInitScript((f) => { try { localStorage.setItem('astrateg.ns.force', f); } catch { /* none */ } }, process.env.NS_FORCE || 'new');
  await ctx.clock.install({ time: NOW });
  let failNext = 0;
  await ctx.route(`${SUPA}/**`, (r) => {
    if (failNext > 0 && r.request().method() === 'POST' && /\/rest\/v1\/process_marks/.test(r.request().url())) {
      failNext -= 1;
      return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}', headers: { 'access-control-allow-origin': '*' } });
    }
    return fake.route(r);
  });
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  // Not this screen: the shell's page move, and WebKit's word for the WhatsApp consent check cut off when a test closes its page.
  page.on('pageerror', (e) => { if (!/Skipping view transition|whatsapp_my_consent|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person}: ${e}`); });
  await page.goto(`${BASE}${hash}`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
  }
  await page.waitForLoadState('networkidle').catch(() => {});
  return { ctx, page, fake, failSave: (n = 1) => { failNext = n; } };
}
const shot = async (page, name, full = true) => { if (OUT) await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full }); };

// The table moves with the mouse, never flashes, never jumps (the owner, 30.12.2026).
async function scrollSteps(page, size, db) {
  const wrap = page.locator('.pt-list > .pt-wrap');
  const left = () => wrap.evaluate((w) => w.scrollLeft);
  await step(`${size.name}: press-and-drag with the mouse moves the table sideways`, async () => {
    await wrap.evaluate((w) => { w.scrollLeft = 0; window.scrollBy({ top: w.getBoundingClientRect().top - 8, behavior: 'instant' }); });
    const b = await wrap.boundingBox();
    const y = b.y + 120;
    await page.mouse.move(b.x + 900, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i += 1) await page.mouse.move(b.x + 900 + i * 50, y);
    assert.equal(await wrap.evaluate((w) => w.classList.contains('is-dragging')), true);
    await page.mouse.up();
    const l = await left();
    // RTL: the table's start is on the right, scrollLeft goes negative to the left.
    assert.ok(Math.abs(l + 500) < 30, `scrollLeft ${l}`);
    assert.equal(await page.locator('dialog.pt-dlg[open]').count(), 0, 'the drag opened no panel');
    assert.equal(await page.evaluate(() => String(getSelection())), '');
    await shot(page, `drag--${size.name}`, false);
    // And back.
    await page.mouse.move(b.x + 600, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i += 1) await page.mouse.move(b.x + 600 - i * 50, y);
    await page.mouse.up();
    assert.ok(Math.abs((await left()) + 200) < 30, `scrollLeft ${await left()}`);
  });
  await step(`${size.name}: a click without a drag still opens a cell's panel`, async () => {
    await page.locator('.pt-table tbody tr:first-child td:nth-child(12) .pt-cell').click();
    await page.waitForSelector('dialog.pt-dlg[open] .pt-states');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog.pt-dlg').open);
  });
  await step(`${size.name}: Shift+wheel scrolls sideways, the header row and client column stay`, async () => {
    await wrap.evaluate((w) => { w.scrollLeft = 0; });
    const b = await wrap.boundingBox();
    await page.mouse.move(b.x + 700, b.y + 200);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 300);
    await page.keyboard.up('Shift');
    await page.waitForTimeout(300);
    assert.ok((await left()) < -100, `scrollLeft ${await left()}`);
    // The sideways scrollbar is on the screen once the table is.
    assert.ok(b.y + b.height <= 900 + 1, `bottom ${b.y + b.height} top ${b.y} scrollY ${await page.evaluate(() => `${scrollY}/${document.documentElement.scrollHeight}`)}`);
    await wrap.evaluate((w) => { w.scrollTop = 400; });
    const head = await page.locator('.pt-table thead tr:first-child th').first().boundingBox();
    assert.ok(Math.abs(head.y - b.y) < 4, `head ${head.y} vs ${b.y}`);
    const cl = await page.locator('.pt-table tbody tr:first-child .pt-client').boundingBox();
    assert.ok(Math.abs(cl.x + cl.width - (b.x + b.width)) < 4);
    await shot(page, `sticky--${size.name}`, false);
    await wrap.evaluate((w) => { w.scrollTop = 0; });
  });
  await step(`${size.name}: the refresh with the same data touches nothing; one new mark changes one cell`, async () => {
    await wrap.evaluate((w) => { w.scrollLeft = -700; window.__pt = { table: w.querySelector('.pt-table'), changed: [] };
      window.__ptObs = new MutationObserver((ms) => { for (const m of ms) window.__pt.changed.push(m.target.nodeType === 1 ? m.target : m.target.parentElement); });
      window.__ptObs.observe(w, { subtree: true, childList: true, attributes: true, characterData: true }); });
    const yBefore = await page.evaluate(() => window.scrollY);
    await page.clock.runFor(31000);
    await page.waitForTimeout(1200);
    const same = await page.evaluate(() => ({ same: document.querySelector('.pt-list > .pt-wrap .pt-table') === window.__pt.table, n: window.__pt.changed.length }));
    assert.deepEqual(same, { same: true, n: 0 }, await page.evaluate(() => window.__pt.changed.map((n) => `${n.tagName}.${n.className}`).join(' | ')));
    assert.equal(await left(), -700);
    assert.equal(await page.evaluate(() => window.scrollY), yBefore);
    // One mark in the database: the next round changes that cell only.
    const r1 = await page.locator('.pt-table tbody tr:first-child').getAttribute('data-k');
    db.process_marks.push({ id: 77, client_id: r1, step: 'scripts.ok', state: 'work', done_on: null, note: 'בדיקת תא אחד', link: null, source: 'manual', by_email: emailOf('irit'), at: '2026-10-20T07:00:00Z' });
    await page.clock.runFor(31000);
    await page.waitForTimeout(1200);
    const res = await page.evaluate(() => {
      const cells = new Set(window.__pt.changed.map((n) => n.closest('td, th')).filter(Boolean));
      window.__ptObs.disconnect();
      return { same: document.querySelector('.pt-list > .pt-wrap .pt-table') === window.__pt.table, n: window.__pt.changed.length, cells: [...cells].map((c) => c.textContent.trim().slice(0, 30)), outside: window.__pt.changed.filter((n) => !n.closest('td, th')).length, what: window.__pt.changed.filter((n) => !n.closest('td, th')).map((n) => `${n.tagName}.${n.className}`).join('|') };
    });
    assert.equal(res.same, true);
    assert.ok(res.n > 0, 'nothing changed');
    assert.equal(res.outside, 0, res.what);
    assert.equal(res.cells.length, 1, res.cells.join(' | '));
    assert.match(res.cells[0], /ידני/);
    assert.equal(await left(), -700);
    await wrap.evaluate((w) => { w.scrollLeft = 0; });
  });
}

// A client's tools from the table (docs/ops.md, section 171): the owner, and Irit, Ofir and Nadia by "צפייה בתור".
async function toolSteps(browser, size) {
  const db = world();
  const o = await open(browser, size, 'owner', db);
  current = o.page;
  const page = o.page;
  const toolsOf = async () => page.locator('dialog.pt-dlg[open] .pt-tool').evaluateAll((a) => a.map((x) => [x.dataset.tool, x.getAttribute('href')]));
  try {
    for (const person of ['owner', 'irit', 'ofir', 'nadia']) {
      await step(`${size.name}: ${person}: the client's name opens the tools this person may open, and each opens`, async () => {
        if (person !== 'owner') {
          await page.evaluate(async ({ person, email }) => {
            const { supabase } = await import(new URL('app/supa.js', location.href).href);
            const { data } = await supabase.auth.getSession();
            sessionStorage.setItem('astrateg.viewas', JSON.stringify({ person, email, name: person, uid: data.session.user.id }));
          }, { person, email: emailOf(person) });
          await page.reload();
          await page.waitForSelector('#view-as-band', { timeout: 10000 });
        }
        await page.waitForSelector('#view-process .pt-stats', { timeout: 15000 });
        await page.waitForTimeout(500);
        const name = page.locator('.pt-cn:visible').first();
        await name.click();
        await page.waitForSelector('dialog.pt-dlg.is-pop[open]');
        const got = await toolsOf();
        const me = person === 'owner' ? null : person;
        const viewer = { me, scope: scopeOf(me), error: null };
        const vault = !!db.staff.find((x) => x.email === emailOf(person))?.vault;
        const want = clientTools(viewer, 'X', { vault }).map((t) => t.key);
        assert.deepEqual(got.map(([k]) => k), want, `${got.map(([k]) => k)} vs ${want}`);
        assert.equal(got.some(([k]) => k === 'contract'), person !== 'nadia', 'no contract without money');
        assert.ok(['card', 'gantt', 'content', 'char', 'vault'].every((k) => got.some(([x]) => x === k)), got.join('|'));
        for (const [, href] of got) {
          const res = await page.request.get(new URL(href.split('#')[0], BASE).href);
          assert.equal(res.status(), 200, href);
        }
        if (person === 'owner' || person === 'nadia') await shot(page, `tools-${person}--${size.name}`, false);
        await page.keyboard.press('Escape');
        // A step's panel: "פתיחת טופס איפיון" on "אפיון בוצע".
        if (!size.phone) {
          await page.locator('.pt-table tbody tr:first-child td:nth-child(12) .pt-cell').click();
          await page.waitForSelector('dialog.pt-dlg[open] .pt-tool-go');
          const go = await page.locator('dialog.pt-dlg[open] .pt-tool-go').evaluateAll((as) => as.map((a) => [a.dataset.tool, a.textContent.trim()]));
          // The table managers get the step's own pages (section 175): to fill the form, or to read it; anyone else the old tool.
          if (['owner', 'irit', 'ofir', 'lior'].includes(person)) assert.deepEqual(go, [['char-fill', 'ביצוע אפיון'], ['char-read', 'צפייה בטופס האפיון']]);
          else assert.deepEqual(go, [['char', 'פתיחת טופס איפיון']]);
          if (person === 'owner') await shot(page, `step-tool--${size.name}`, false);
          await page.keyboard.press('Escape');
        }
        // "יצירת חוזה חדש" for whoever builds quotes: in the new system the owners, Irit, Ofir and Lior (section 173), not Nadia.
        if (person === 'nadia') assert.equal(await page.locator('#pt-new-contract').count(), 0);
        else assert.equal(await page.locator('#pt-new-contract').getAttribute('href'), 'index.html');
      });
    }
    await step(`${size.name}: the old tabs and "מעבר על הלקוחות" are gone from the new system`, async () => {
      await page.evaluate(() => sessionStorage.removeItem('astrateg.viewas'));
      await page.reload();
      await page.waitForSelector('#view-process .pt-stats', { timeout: 15000 });
      for (const t of ['eod', 'work', 'table', 'archive']) assert.equal(await page.locator(`#tab-${t}`).isVisible(), false, t);
      await page.waitForTimeout(800);
      assert.equal(await page.locator('a[href="pass.html"]').count(), 0);
    });
    await step(`${size.name}: the archive is on the clients list: open, restore`, async () => {
      const gone = db.clients.find((c) => c.status === 'active');
      const archived = [{ id: gone.id, label: 'לקוח בארכיון לבדיקה', package_name: 'חבילה', archived_at: '2026-10-01T09:00:00Z', archived_by: emailOf('irit') }];
      const restored = [];
      await o.ctx.route(`${SUPA}/rest/v1/rpc/archived_clients`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(archived), headers: { 'access-control-allow-origin': '*' } }));
      await o.ctx.route(`${SUPA}/rest/v1/rpc/restore_client`, (r) => {
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
        restored.push(JSON.parse(r.request().postData() || '{}').p_client);
        return r.fulfill({ status: 200, contentType: 'application/json', body: 'null', headers: { 'access-control-allow-origin': '*' } });
      });
      await page.goto(`${BASE}clients.html#clients`);
      await page.waitForSelector('#ar-fold', { timeout: 15000 });
      await page.locator('#ar-fold summary').click();
      await page.waitForSelector('.ar-item');
      assert.equal(await page.locator(`#ar-purge-${gone.id}`).count(), 1, 'the owner purges');
      await page.locator('#ar-fold').scrollIntoViewIfNeeded();
      await shot(page, `archive--${size.name}`, false);
      await page.click(`#ar-restore-${gone.id}`);
      await page.waitForFunction(() => !document.querySelector('.ar-item'));
      assert.deepEqual(restored, [gone.id]);
    });
  } finally { await o.ctx.close(); }
}

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    const db = world();
    const { ctx, page, failSave } = await open(browser, size, 'owner', db);
    current = page;
    await step(`${size.name}: the tab opens with the numbers and the domains`, async () => {
      await page.waitForSelector('#view-process .pt-stats', { timeout: 15000 });
      assert.equal(await page.locator('#tab-process').isVisible(), true);
      assert.equal(await page.locator('#ow-title').textContent(), 'טבלת ניהול');
      const stats = await page.locator('.pt-stat span').allTextContents();
      // No lateness in the new system (docs/ops.md, section 162ב): two plain tiles, no "באיחור" anywhere, nothing pink.
      assert.deepEqual(stats, ['לקוחות פעילים', 'חסרים סרטונים החודש']);
      assert.equal(await page.locator('.pt-stat.is-hot').count(), 0);
      assert.equal(await page.locator('#pt-f-late').count(), 0);
      assert.doesNotMatch(await page.locator('#view-process').textContent(), /באיחור/);
      assert.equal(await page.locator('#view-process .is-late').count(), 0);
      const tabs = await page.locator('.pt-tab').allTextContents();
      assert.ok(tabs[0].startsWith('טבלת ניהול'));
      assert.ok(tabs.some((t) => t.startsWith('10. תלונות לקוח')), tabs.join('|'));
      assert.ok(tabs.some((t) => t.startsWith('הצעות שנשלחו')));
      const body = await page.locator('#view-process').textContent();
      assert.doesNotMatch(body, /₪|agorot|815,?375/);
    });
    await shot(page, `process--${size.name}`);
    if (!size.phone) await scrollSteps(page, size, db);
    if (size.scrollOnly) { await ctx.close(); continue; }
    if (!size.phone) {
      await step('desktop: every step is a column, the client column stays on the right', async () => {
        assert.equal(await page.locator('.pt-table thead tr:nth-child(2) th').count(), 30);
        const wrap = page.locator('.pt-list > .pt-wrap');
        await wrap.evaluate((w) => { w.scrollLeft = -1500; });
        const box = await page.locator('.pt-table tbody tr:first-child .pt-client').boundingBox();
        const wbox = await wrap.boundingBox();
        assert.ok(Math.abs(box.x + box.width - (wbox.x + wbox.width)) < 4, `${box.x + box.width} vs ${wbox.x + wbox.width}`);
        await shot(page, `process-scrolled--${size.name}`, false);
        await wrap.evaluate((w) => { w.scrollLeft = 0; });
        const links = await page.locator('.pt-table tbody tr:first-child .pt-link').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
        assert.match(links[0], /^gantt\.html\?id=/);
        assert.match(links[1], /^client\.html\?id=.*#content-months$/);
      });
      await step('desktop: stuck needs a note, a failed save keeps the message, a good one shows at once', async () => {
        const cell = page.locator('.pt-table tbody tr:first-child td:nth-child(12) .pt-cell'); // 3. אפיון: אפיון בוצע
        const name = (await page.locator('.pt-table tbody tr:first-child .pt-cn').textContent()).trim();
        await cell.click();
        await page.waitForSelector('dialog.pt-dlg[open]');
        assert.match(await page.locator('.pt-dlg-sub').textContent(), /אפיון - אפיון בוצע/);
        await shot(page, `process-panel--${size.name}`, false);
        await page.click('.pt-states [data-state="stuck"]');
        await page.click('dialog.pt-dlg [type="submit"]');
        assert.match(await page.locator('dialog.pt-dlg .err').textContent(), /תקוע צריך הערה/);
        await page.fill('#pt-s-note', 'הלקוח לא עונה לטלפון');
        failSave(1);
        await page.click('dialog.pt-dlg [type="submit"]');
        await page.waitForTimeout(600);
        assert.equal(await page.locator('dialog.pt-dlg').evaluate((d) => d.open), true);
        assert.equal(await page.locator('dialog.pt-dlg .err').isVisible(), true);
        assert.equal(await page.inputValue('#pt-s-note'), 'הלקוח לא עונה לטלפון');
        await page.click('dialog.pt-dlg [type="submit"]');
        await page.waitForFunction(() => !document.querySelector('dialog.pt-dlg').open);
        const row = page.locator('.pt-table tbody tr', { has: page.locator('.pt-cn', { hasText: name }) }).first();
        assert.equal((await row.locator('td:nth-child(12) .pt-face').textContent()).trim(), 'תקוע');
        assert.equal(db.process_marks.filter((m) => m.state === 'stuck').length, 1);
        assert.equal(db.process_marks.at(-1).note, 'הלקוח לא עונה לטלפון');
      });
      await step('desktop: the client map', async () => {
        await page.locator('.pt-table tbody tr:first-child .pt-cn').click();
        await page.click('dialog.pt-dlg[open] .pt-tool-map');
        await page.waitForSelector('dialog.pt-dlg[open] .pt-map-list');
        assert.equal(await page.locator('.pt-map-d').count(), 11);
        await shot(page, `process-map--${size.name}`, false);
        await page.keyboard.press('Escape');
      });
      await step('desktop: the compact view and a domain tab', async () => {
        await page.click('#pt-compact');
        assert.equal(await page.locator('.pt-table.is-compact thead th.grp').count(), 11);
        await shot(page, `process-compact--${size.name}`);
        await page.click('#pt-compact');
        await page.click('#pt-tab-char');
        await page.waitForSelector('.pt-domain');
        const heads = await page.locator('.pt-domain thead th').allTextContents();
        assert.deepEqual(heads.slice(-4), ['יעד', 'בפועל', 'מצב', 'הערות']);
        await shot(page, `process-domain--${size.name}`);
        await page.click('#pt-tab-table');
      });
    }
    await step(`${size.name}: the WhatsApp proposals: approve one`, async () => {
      await page.waitForSelector('.pt-wa');
      assert.match(await page.locator('#pt-wa-h').textContent(), /2 הצעות מהוואטסאפ מחכות לאישור/);
      await page.click('#pt-wa-toggle');
      await page.locator('.pt-wa-list li').first().locator('button', { hasText: 'אישור' }).click();
      await page.waitForFunction(() => /הצעה אחת/.test(document.querySelector('#pt-wa-h')?.textContent || ''));
      assert.equal(db.process_proposals.filter((p) => p.status === 'approved').length, 1);
    });
    await step(`${size.name}: the search, typed key by key and deleted`, async () => {
      const name = (await page.locator(size.phone ? '.pt-card .pt-cn' : '.pt-table tbody .pt-cn').first().textContent()).trim();
      const word = name.slice(0, 3);
      await page.click('#pt-q');
      await page.keyboard.type(word, { delay: 40 });
      assert.equal(await page.inputValue('#pt-q'), word);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'pt-q');
      const sel = size.phone ? '.pt-card' : '.pt-table tbody tr';
      const n = await page.locator(sel).count();
      assert.ok(n >= 1);
      for (let i = 0; i < word.length; i += 1) await page.keyboard.press('Backspace');
      assert.equal(await page.inputValue('#pt-q'), '');
      assert.ok(await page.locator(sel).count() >= n);
    });
    await step(`${size.name}: the filters`, async () => {
      const all = await page.locator(size.phone ? '.pt-card' : '.pt-table tbody tr').count();
      assert.equal(await page.locator('#pt-f-late').count(), 0, 'no "באיחור" filter');
      await page.click('#pt-f-noShoot');
      const some = await page.locator(size.phone ? '.pt-card' : '.pt-table tbody tr').count();
      assert.ok(some <= all);
      await page.click('#pt-more');
      await page.click('#pt-f-half');
      await page.click('#pt-f-all');
    });
    await step(`${size.name}: complaints, and an edit`, async () => {
      await page.click('#pt-tab-complaints');
      await page.waitForSelector('.pt-cr-list');
      assert.equal(await page.locator('.pt-cr').count(), 2);
      await shot(page, `process-complaints--${size.name}`);
      await page.locator('.pt-cr').first().locator('button', { hasText: 'עריכה' }).click();
      await page.selectOption('#pt-cr-status', 'check');
      await page.click('dialog.pt-dlg [type="submit"]');
      await page.waitForFunction(() => !document.querySelector('dialog.pt-dlg').open);
      assert.ok(db.client_complaints.some((c) => c.id === 'cr-1' && c.status === 'check'));
    });
    await step(`${size.name}: quotes sent, no amounts, no pink (no lateness)`, async () => {
      await page.click('#pt-tab-quotes');
      await page.waitForSelector('.pt-quotes');
      assert.equal(await page.locator('.pt-quotes tbody tr').count(), 2);
      const text = await page.locator('#view-process').textContent();
      assert.doesNotMatch(text, /₪|8,?153|815375/);
      assert.equal(await page.locator('.pt-quotes .is-late').count(), 0);
      assert.match(text, /נפתחה/);
      await shot(page, `process-quotes--${size.name}`);
      await page.click('#pt-tab-table');
    });
    if (size.phone) {
      await step('phone: a card per client, the map from a tile', async () => {
        assert.equal(await page.locator('.pt-list > .pt-wrap').isVisible(), false);
        assert.ok(await page.locator('.pt-card').count() > 3);
        await page.locator('.pt-card').first().locator('.pt-tile').first().click();
        await page.waitForSelector('dialog.pt-dlg[open] .pt-map-list');
        await shot(page, `process-map--${size.name}`, false);
        await page.locator('dialog.pt-dlg .pt-map-step').first().click();
        await page.waitForSelector('dialog.pt-dlg[open] .pt-states');
        await shot(page, `process-panel--${size.name}`, false);
        await page.keyboard.press('Escape');
      });
    }
    await step(`${size.name}: a new mark in the database shows after 30 seconds, the filter kept`, async () => {
      await page.click('#pt-f-all');
      const before = db.process_marks.length;
      const target = db.clients.find((c) => c.status === 'active' && !c.archived_at && !c.landing) || db.clients[0];
      db.process_marks.push({ id: 99, client_id: target.id, step: 'shoot.confirm', state: 'stuck', done_on: null, note: 'בדיקת רענון', link: null, source: 'manual', by_email: emailOf('irit'), at: '2026-10-20T07:10:00Z' });
      if (!(await page.locator('#pt-f-stuck').count())) await page.click('#pt-more');
      await page.click('#pt-f-stuck');
      const stuckBefore = await page.locator(size.phone ? '.pt-card' : '.pt-table tbody tr').count();
      await page.clock.runFor(31000);
      await page.waitForTimeout(1500);
      assert.equal(await page.locator('#pt-f-stuck').getAttribute('aria-pressed'), 'true');
      assert.ok(db.process_marks.length === before + 1);
      // The stuck mark came in: its client is now among "תקועים" (plain words, not pink).
      const name = target.business || target.name;
      const rows = page.locator(size.phone ? '.pt-card' : '.pt-table tbody tr', { has: page.locator('.pt-cn', { hasText: name }) });
      assert.ok(await rows.count() >= 1, `${name} not among the stuck (${stuckBefore} before)`);
      assert.equal(await page.locator('#view-process .is-late').count(), 0);
      await page.click('#pt-f-all');
    });
    await ctx.close();
    await toolSteps(browser, size);
    // The tab is the owners' and the managers' only.
    for (const [person, sees] of [['irit', true], ['lior', true], ['nadia', true], ['ilai', false]]) {
      await step(`${size.name}: ${person} ${sees ? 'sees' : 'does not see'} the tab`, async () => {
        const o = await open(browser, size, person, world(), 'owner.html#all');
        await o.page.waitForSelector('#ow-tabs', { timeout: 10000 }).catch(() => {});
        await o.page.waitForTimeout(800);
        const visible = await o.page.locator('#tab-process').isVisible().catch(() => false);
        await o.ctx.close();
        assert.equal(visible, sees);
      });
    }
    // owner.html (30.12.2026): "מה דורש אותי" and "כל הלקוחות במבט" are hidden; no address, #now and #all open "טבלת ניהול".
    for (const hash of ['owner.html', 'owner.html#now', 'owner.html#all']) {
      await step(`${size.name}: ${hash} opens "טבלת ניהול"`, async () => {
        const o = await open(browser, size, 'irit', world(), hash);
        await o.page.waitForSelector('#view-process .pt-stats', { timeout: 15000 });
        assert.equal(await o.page.locator('#tab-now').isVisible(), false);
        assert.equal(await o.page.locator('#tab-all').isVisible(), false);
        assert.equal(await o.page.locator('#tab-process').getAttribute('aria-selected'), 'true');
        assert.match(await o.page.evaluate(() => location.hash), /^#process$/);
        await o.ctx.close();
      });
    }
    // "העולם של": the owner picks Ilai and sees exactly his table; the owner still marks every step.
    await step(`${size.name}: "העולם של" shows one person's table, and the manager still marks all`, async () => {
      const o = await open(browser, size, 'owner', world());
      current = o.page;
      await o.page.waitForSelector('#pt-world', { timeout: 15000 });
      assert.equal(await o.page.inputValue('#pt-world'), '');
      const names = await o.page.locator('#pt-world option').allTextContents();
      assert.equal(names[0], 'כולם');
      // Ofir's table (30.12.2026): these ten, never Eli, Shiel, Nirel, Semion or someone who left.
      assert.deepEqual([...names.slice(1)].sort(), ['אופיר', 'אנה', 'יריב', 'נדיה', 'סתיו', 'עומר', 'עילאי', 'עירית', 'עמית', 'ליאור'].sort());
      await o.page.selectOption('#pt-world', 'ilai');
      await o.page.waitForFunction(() => document.querySelector('.pt-tab')?.textContent.startsWith('הטבלה של עילאי'));
      assert.deepEqual(await tabNames(o.page), ['הטבלה של עילאי', '5. הקמה', '9. ניהול שוטף']);
      assert.equal(await o.page.locator('.pt-wa').count(), 0);
      // A lone "הכול" chip filters nothing: not shown in one person's table.
      assert.equal(await o.page.locator('#pt-f-all').count(), 0);
      if (!size.phone) assert.equal(await o.page.locator('.pt-table thead tr:nth-child(2) th').count(), 7);
      await o.page.waitForTimeout(1500); // the sign-in's door closes first
      await shot(o.page, `world-ilai--${size.name}`, false);
      // A step that is not Ilai's (עיצוב עמודים, Amit's): the owner gets the full panel.
      await o.page.locator('.pt-cn:visible').first().click();
      await o.page.click('dialog.pt-dlg[open] .pt-tool-map');
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-map-list');
      assert.equal(await o.page.locator('.pt-map-d').count(), 2);
      await o.page.locator('dialog.pt-dlg .pt-map-step', { hasText: 'עיצוב עמודים' }).click();
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-states');
      await o.page.keyboard.press('Escape');
      await o.page.selectOption('#pt-world', '');
      await o.page.waitForFunction(() => document.querySelector('.pt-tab')?.textContent.startsWith('טבלת ניהול'));
      assert.ok((await o.page.locator('.pt-tab').count()) >= 12);
      await o.ctx.close();
    });
    // "הטבלה שלי": Ilai's own domains; his step he marks, someone else's opens read only.
    await step(`${size.name}: Ilai's "הטבלה שלי": his domains, his steps only`, async () => {
      const db = world();
      // In Ofir's table every step of a domain is its owners'; the settings screen gave "עיצוב עמודים" to Amit alone.
      db.process_settings = [{ step: 'setup.pages', owner: 'amit', target_days: null, label: null, updated_by: emailOf('irit'), updated_at: '2026-12-30T08:00:00Z' }];
      const o = await open(browser, size, 'ilai', db, 'my-table.html');
      current = o.page;
      // "ניהול תהליכים" (section 173): Ofir's band, "טבלת ניהול" and his two domains, his own world (no choice).
      await o.page.waitForSelector('#view-mine .pt-kp', { timeout: 15000 });
      assert.equal(await o.page.locator('#no-access').isVisible(), false);
      assert.deepEqual(await tabNames(o.page), ['טבלת ניהול', '5. הקמה', '9. ניהול שוטף']);
      assert.equal(await o.page.locator('#pt-world').count(), 0);
      assert.match(await o.page.locator('#ptb-world').innerText(), /העולם של\s*עילאי/);
      assert.equal(await o.page.locator('.pt-wa').count(), 0);
      assert.doesNotMatch(await o.page.locator('#view-mine').textContent(), /₪|agorot|815,?375/);
      // גאנט and תכנים: on a phone's card; on a computer from the client's name (the tools), as in Ofir's column.
      let links = await o.page.locator('.pt-card .pt-card-links a:visible').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
      if (!size.phone) {
        await o.page.locator('.pt-cn:visible').first().click();
        links = await o.page.locator('dialog.pt-dlg[open] .pt-tools-list a').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
        await o.page.keyboard.press('Escape');
      }
      assert.ok(links.some((x) => /^gantt\.html\?id=/.test(x)) && links.some((x) => /#content-months$/.test(x)), links.join('|'));
      await o.page.waitForTimeout(1500); // the sign-in's door closes first
      await shot(o.page, `mine-ilai--${size.name}`, false);
      await o.page.locator('.pt-cn:visible').first().click();
      await o.page.click('dialog.pt-dlg[open] .pt-tool-map');
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-map-list');
      await o.page.locator('dialog.pt-dlg .pt-map-step', { hasText: 'עיצוב עמודים' }).click();
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-readonly');
      assert.equal(await o.page.locator('dialog.pt-dlg .pt-states').count(), 0);
      assert.match(await o.page.locator('dialog.pt-dlg .pt-readonly').textContent(), /עמית/);
      await shot(o.page, `mine-ilai-readonly--${size.name}`, false);
      await o.page.keyboard.press('Escape');
      const before = db.process_marks.length;
      await o.page.locator('.pt-cn:visible').first().click();
      await o.page.click('dialog.pt-dlg[open] .pt-tool-map');
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-map-list');
      await o.page.locator('dialog.pt-dlg .pt-map-step', { hasText: 'גרפיקות ראשונות' }).click();
      await o.page.waitForSelector('dialog.pt-dlg[open] .pt-states');
      await o.page.click('.pt-states [data-state="work"]');
      // The note, typed key by key and partly deleted.
      await o.page.click('#pt-s-note');
      await o.page.keyboard.type('מחכה ללוגו', { delay: 30 });
      for (let i = 0; i < 4; i += 1) await o.page.keyboard.press('Backspace');
      assert.equal(await o.page.inputValue('#pt-s-note'), 'מחכה ל');
      await o.page.click('dialog.pt-dlg [type="submit"]');
      await o.page.waitForFunction(() => !document.querySelector('dialog.pt-dlg').open);
      assert.equal(db.process_marks.length, before + 1);
      const m = db.process_marks.at(-1);
      assert.equal(m.step, 'setup.gfx');
      assert.equal(m.state, 'work');
      assert.equal(m.note, 'מחכה ל');
      await o.ctx.close();
    });
    await step(`${size.name}: Ilai starts on "ניהול תהליכים" (his "המשימות שלי" address opens it), not Nirel; Nirel's page says so`, async () => {
      const a = await open(browser, size, 'ilai', world(), 'clients.html#mine');
      await a.page.waitForURL(/my-table\.html/, { timeout: 15000 }).catch(() => {});
      const landed = /my-table\.html/.test(a.page.url());
      await a.ctx.close();
      assert.ok(landed, 'Ilai lands on the table');
      // Nirel owns no step: the page refuses, and the sign-in takes him to his own tasks (as every page does).
      const b = await open(browser, size, 'nirel', world(), 'my-table.html');
      await b.page.waitForFunction(() => !/my-table\.html/.test(location.pathname) || !document.getElementById('no-access')?.hidden, null, { timeout: 15000 });
      const onPage = /my-table\.html/.test(await b.page.evaluate(() => location.pathname));
      if (onPage) assert.equal(await b.page.locator('#view-mine .pt-tab').count(), 0);
      await b.page.waitForTimeout(800);
      const offered = await b.page.locator('a[href="my-table.html"]:visible').count();
      await shot(b.page, `mine-nirel--${size.name}`, false);
      await b.ctx.close();
      assert.equal(onPage ? offered <= 1 : offered === 0, true, `offered ${offered}`);
    });
  } finally {
    await browser.close();
  }
}
if (errors.length) { console.log('page errors:\n' + errors.join('\n')); failed += 1; }
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
