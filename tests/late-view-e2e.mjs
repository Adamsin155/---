#!/usr/bin/env node
// The new system without lateness (the owner, 30.12.2026; app/late-view.js SHOW_LATE=false), in a
// real browser on the fake database of tests/late-world.mjs (a world full of passed deadlines), with
// the device forced into the new system (localStorage astrateg.ns.force = 'new'; docs/ops.md, section
// 167). Each person signs in as themselves (the same new-system code "צפייה בתור" opens). On every
// page: no "באיחור" in the page's text, and no element painted in the late tones (--ds-hot-text,
// --ds-hot-soft) that the late, stuck and missing marks used. The brand pink (--ds-hot: the main
// buttons, the chosen tab) is not lateness. "דחוף" (an urgent task) keeps its mark: it is not
// lateness, and is listed apart ("kept"), with the year tag and the plain counters. Desktop Chromium 1366
// and iPhone 13 WebKit. Screenshots (SHOTS_OUT) never go into the repository.
//
//   npx -y http-server -p 8523 -s -c-1 . &
//   BASE_URL=http://localhost:8523/ SHOTS_OUT=/tmp/nolate node tests/late-view-e2e.mjs
import { chromium, webkit, devices } from 'playwright';
import { mkdirSync } from 'node:fs';
import { NOW, SUPA, emailOf, makeFlowFake, cid, lateWorld } from './late-world.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:8523/';
const OUT = process.env.SHOTS_OUT ? `${process.env.SHOTS_OUT.replace(/\/+$/, '')}/` : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [
  { name: 'chromium-1366', engine: chromium, opts: { viewport: { width: 1366, height: 900 } } },
  { name: 'webkit-iphone13', engine: webkit, opts: { ...devices['iPhone 13'] } },
].filter((s) => !ONLY || ONLY.includes(s.name));

// [person, page]: the owner's own screens, then each role's first screens.
const PAGES = [
  ['owner', 'owner.html#process'], ['owner', 'clients.html#mine'], ['owner', 'clients.html#late'], ['owner', 'pass.html'],
  ['owner', `client.html?id=${cid(12)}`], ['owner', `client.html?id=${cid(4)}`],
  ['ofir', 'my-table.html'], ['ofir', 'clients.html#mine'], ['ofir', 'clients.html#late'], ['ofir', 'pass.html'], ['ofir', 'qa.html'],
  ['irit', 'my-table.html'], ['irit', 'clients.html#mine'], ['irit', 'pass.html'], ['irit', `client.html?id=${cid(12)}`],
  ['lior', 'owner.html#process'], ['lior', 'clients.html#mine'], ['lior', 'decisions.html'],
  ['anna', 'my-table.html'], ['anna', 'clients.html#mine'], ['nadia', 'my-table.html'], ['nadia', 'clients.html#mine'],
  ['ilai', 'clients.html#mine'], ['nirel', 'clients.html#mine'], ['yariv', 'my-table.html'], ['yariv', 'clients.html#mine'],
];

let failed = 0;
const errors = [];
async function open(browser, size, person, path) {
  const fake = makeFlowFake(lateWorld());
  const ctx = await browser.newContext({ ...size.opts, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.addInitScript(() => { try { localStorage.setItem('astrateg.ns.force', 'new'); } catch { /* none */ } });
  await ctx.clock.install({ time: NOW });
  await ctx.route(`${SUPA}/**`, (r) => fake.route(r));
  await ctx.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/Skipping view transition|whatsapp_my_consent|due to access control checks/.test(String(e))) errors.push(`${size.name} ${person} ${path}: ${e}`); });
  await page.goto(`${BASE}${path}`);
  const form = await page.waitForSelector('#lg-email', { timeout: 8000 }).catch(() => null);
  if (form) {
    await page.fill('#lg-email', emailOf(person));
    await page.fill('#lg-pass', 'correct-horse');
    await page.click('#lg-submit');
  }
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page };
}

// The page's own words and the elements painted hot.
const look = (page) => page.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  const toRgb = (v) => { const d = document.createElement('i'); d.style.color = v; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
  const hot = new Set(['--ds-hot-text', '--ds-hot-soft'].map((n) => root.getPropertyValue(n).trim()).filter(Boolean).map(toRgb));
  const out = [];
  const kept = [];
  // Kept, not lateness: urgent tasks and reported exceptions (their groups, lines and badges), the
  // year tag of the table ("שנתי"), the plain counters of the tabs and chips, and the kit's decorative icon squares.
  const isUrgent = (el) => !!el.closest('.k-ico, [class*="urgent"], .g-urgent, .g-escalation, .s-urgent, .s-escalation, .mc-urgent, .mc-escalation, .is-urgent, .pt-tag.is-year, .ptab-n, span.n')
    || /^(דחוף|חריג)/.test((el.textContent || '').trim())
    || !!el.closest('li')?.querySelector('.s-urgent, .s-escalation')
    || /^(דחוף|חריג)/.test((el.closest('h2, h3, .k-h, .wgroup-h')?.textContent || el.parentElement?.textContent || '').trim());
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const painted = [cs.color, cs.backgroundColor, cs.outlineColor && cs.outlineStyle !== 'none' ? cs.outlineColor : '', cs.borderTopColor && cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) ? cs.borderTopColor : '']
      .filter((c) => hot.has(c));
    const shadow = [...hot].some((c) => cs.boxShadow.includes(c));
    // Text colour counts only for elements that hold text themselves.
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if ((painted.length && (ownText || painted.some((c) => c !== cs.color))) || shadow) {
      (isUrgent(el) ? kept : out).push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).trim().replace(/\s+/g, '.')} "${(el.textContent || '').trim().slice(0, 30)}" in ${String(el.parentElement?.className || '')} < ${String(el.parentElement?.parentElement?.className || '')}`);
    }
  }
  return { text: document.body.innerText, url: location.href, system: document.documentElement.dataset.system || '', hot: [...new Set(out)], kept: [...new Set(kept)].length };
});

for (const size of SIZES) {
  const browser = await size.engine.launch();
  try {
    for (const [person, path] of PAGES) {
      const { ctx, page } = await open(browser, size, person, path);
      try {
        const l = await look(page);
        const late = (l.text.match(/באיחור/g) || []).length;
        const words = (l.text.match(/איחור|תקוע|אדום/g) || []).length;
        const bad = late > 0 || l.hot.length > 0 || l.system !== 'new';
        if (bad) failed += 1;
        console.log(`${bad ? 'FAIL' : 'ok  '} ${size.name} ${person} ${path} → ${l.url.replace(BASE, '')} [${l.system}] באיחור=${late} words=${words} hot=${l.hot.length} kept=${l.kept}${l.hot.length ? `\n       ${l.hot.slice(0, 6).join('\n       ')}` : ''}`);
        if (OUT) await page.screenshot({ path: `${OUT}${size.name}--${person}--${path.replace(/[^\w]+/g, '_')}.png`, fullPage: true });
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
}
for (const e of errors) console.log(`page error: ${e}`);
console.log(failed ? `${failed} page(s) with lateness or red` : 'no lateness and no red on any page');
process.exit(failed || errors.length ? 1 : 0);
