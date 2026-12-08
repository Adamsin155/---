// The client card as tabs (app/page-tabs.js, 8.12.2026): before a test touches a block that now
// sits in another tab, it clicks that tab like a person would; a fact folded in "עוד פרטים…"
// (#cc-more) is reached by opening that row first.

// Waits for the element (in the page, maybe hidden), clicks the tab of the panel that holds it,
// and opens "עוד פרטים…" when it is inside it. Returns the tab's key (or null: not in a tab).
export async function showTabOf(page, selector, { timeout = 15000 } = {}) {
  await page.waitForSelector(selector, { state: 'attached', timeout });
  // The card moves its blocks into the panels after it draws: wait a moment for that move.
  await page.waitForFunction((s) => { const n = document.querySelector(s); return n && (n.closest('.ptab-panel') || n.closest('details#cc-more')); }, selector, { timeout: 5000 }).catch(() => {});
  const where = await page.$eval(selector, (n) => {
    const panel = n.closest('.ptab-panel');
    const more = n.closest('details#cc-more');
    return { key: panel ? panel.id.replace(/^tab-/, '') : null, more: !!(more && !more.open) };
  });
  if (where.key) {
    const btn = `#tabbtn-${where.key}`;
    const selected = await page.$eval(btn, (b) => b.getAttribute('aria-selected') === 'true').catch(() => false);
    if (!selected) await page.click(btn);
  }
  if (where.more) await page.click('#cc-more > summary');
  return where.key;
}

// Clicks a tab by its key (overview, protocol, content, tasks, access, contract, files, status, history).
export async function clickTab(page, key, { timeout = 15000 } = {}) {
  await page.click(`#tabbtn-${key}`, { timeout });
}

// Opens "עוד פרטים…" in the card's head (closed by default).
export async function openMore(page) {
  await page.waitForSelector('#cc-more > summary', { timeout: 15000 });
  if (!(await page.$eval('#cc-more', (d) => d.open))) await page.click('#cc-more > summary');
}
