// "המשימות שלי" (clients.html) shows the page's other cards in tabs beside the day's work
// (app/page-tabs.js; the owner, 8.12.2026): Stav's deals and the custom contracts in "עסקאות וחוזים"
// (mdeals), the notes to the staff (mnotes), the month (mmonth), the calendar (mcal), Metricool
// (mmetri); the work itself is "העבודה שלי" (mwork), with the owners' questions in it. Only the open tab is shown,
// so a suite that reads or presses something in a card taps its tab first, as a person would.
// The tab is in the row only while its card has something for this person: this waits for it.
export async function mineTab(page, key) {
  const btn = page.locator(`#tabbtn-${key}`);
  await btn.waitFor({ state: 'visible' });
  if ((await btn.getAttribute('aria-selected')) !== 'true') await btn.click();
  await page.locator(`#tab-${key}`).waitFor({ state: 'visible' });
}
