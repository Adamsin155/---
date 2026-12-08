// The client card shows its blocks in tabs (app/page-tabs.js, 8.12.2026): only the chosen panel is
// visible. A suite that reads or presses something in another tab taps that tab first, as a person
// would. `openTab(page, 'protocol')` taps a tab by its key; `openTabOf(locator)` taps the tab whose
// panel holds that element. Neither does anything when the tab is already open, or when the tab row
// is hidden (a single tab for this viewer, already shown).
export async function openTab(page, key, { timeout = 15000 } = {}) {
  const btn = page.locator(`#tabbtn-${key}`);
  await btn.waitFor({ state: 'attached', timeout });
  if ((await btn.getAttribute('aria-selected')) !== 'true') await btn.click();
  await page.locator(`#tab-${key}`).waitFor({ state: 'visible', timeout });
}

export async function openTabOf(locator, { timeout = 15000 } = {}) {
  await locator.first().waitFor({ state: 'attached', timeout });
  const key = await locator.first().evaluate((n) => n.closest('.ptab-panel')?.id?.replace(/^tab-/, '') || null);
  if (key) await openTab(locator.page(), key, { timeout });
  return locator;
}

// The facts folded under "עוד פרטים…" in the card's head (email, ח.פ, notes, address, the
// characterization meeting…): opened as a person taps it, when it is closed.
export async function openMore(page, { timeout = 15000 } = {}) {
  const more = page.locator('#cc-more');
  await more.waitFor({ state: 'attached', timeout });
  if (!(await more.evaluate((d) => d.open))) await page.click('#cc-more > summary');
  await page.waitForFunction(() => document.getElementById('cc-more')?.open);
}
