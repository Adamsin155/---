// The client card shows its blocks in tabs (app/page-tabs.js, 8.12.2026): only the chosen panel is
// visible. A suite that reads or presses something in another tab taps that tab first, as a person
// would. `cardTab(page, 'protocol')` taps a tab by its key; `tabOf(locator)` taps the tab whose panel
// holds that element (it waits for the element to be in the page first). Neither does anything when
// the tab is already open, or when the element is not inside a tab (the head, a dialog).
export async function cardTab(page, key) {
  const btn = page.locator(`#tabbtn-${key}`);
  await btn.waitFor({ state: 'attached' });
  if ((await btn.getAttribute('aria-selected')) !== 'true') await btn.click();
  await page.locator(`#tab-${key}`).waitFor({ state: 'visible' });
}

export async function tabOf(locator) {
  await locator.first().waitFor({ state: 'attached' });
  const key = await locator.first().evaluate((n) => n.closest('.ptab-panel')?.id?.replace(/^tab-/, '') || null);
  if (key) await cardTab(locator.page(), key);
  return locator;
}

// The facts folded under "עוד פרטים…" in the card's head (email, notes, address, the
// characterization meeting…): opened once, as a person taps it.
export async function moreFacts(page) {
  const more = page.locator('#cc-more');
  await more.waitFor({ state: 'attached' });
  if (!(await more.evaluate((d) => d.open))) await page.click('#cc-more > summary');
}

// The same, without waiting: for a block that may be missing from the page altogether (a check
// that it is hidden from this person). When it is there, its tab is opened first, so "hidden"
// still means the block itself and not only a closed tab.
// (A tab with nothing in it for this person is not offered at all: then nothing is opened, and the
// block stays out of sight with its closed panel.)
export async function tabIfThere(locator) {
  if (!(await locator.count())) return locator;
  const key = await locator.first().evaluate((n) => n.closest('.ptab-panel')?.id?.replace(/^tab-/, '') || null);
  if (key && await locator.page().locator(`#tabbtn-${key}`).count()) await cardTab(locator.page(), key);
  return locator;
}

// A closed row moved into a tab keeps its own title for paper only (on screen the tab is its
// title): its words as printed.
export async function printedText(locator) {
  const page = locator.page();
  await page.emulateMedia({ media: 'print' });
  try { return await locator.innerText(); } finally { await page.emulateMedia({ media: 'screen' }); }
}
