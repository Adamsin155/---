// The navy band of "ניהול תהליכים" on every staff page of the new system (the owner, 31.12.2026;
// docs/ops.md, section 174). my-table.html has it in its own markup; every other page opened from the
// table gets the same band from app/shell.js instead of the old side menu and top bar, with
// "חזרה לטבלה". Only in the new system, and only for whoever lands on the table (landsOnTable): Eli, the
// makeup artist, the bookkeeper and whoever owns no step keep their pages exactly as they are.
// No DOM here, so node can test it (tests/pt-band-all.test.mjs).
import * as rules from './shell-rules.js';

export const BACK_TO_TABLE = 'חזרה לטבלה';
// Pages that are one person's single screen, or a page of a shared link: never the staff band.
// (The client-facing pages, q.html, access.html, gallery.html, status.html, legacy-contract.html,
// mcp-consent.html, scripts-view.html, have no staff shell at all; landing.html opened from a link
// does not mount it either.)
export const NO_BAND_PAGES = new Set(['makeup.html', 'bookkeeper.html', 'intake-link.html', 'staff-privacy.html']);

// Whether this page, for this viewer, shows the band instead of the old frame.
export function bandHere(viewer, page, { newSystem = false } = {}) {
  if (!newSystem || !viewer || viewer.error) return false;
  if (NO_BAND_PAGES.has(page)) return false;
  return rules.landsOnTable(viewer);
}

// The band's main buttons: shell-rules.js bandTools(viewer) when it is there (the per-person tools:
// גאנט תוכן, הכנת חוזה, יומן, לקוחות ...), otherwise "גאנט תוכן" alone for whoever has it.
export function bandToolsOf(viewer, ns = rules) {
  if (typeof ns.bandTools === 'function') return (ns.bandTools(viewer) || []).filter((t) => t && t.href && t.label);
  const g = typeof ns.bandGantt === 'function' ? ns.bandGantt(viewer) : null;
  return g ? [g] : [];
}

// "חזרה לטבלה" on every band page but the table itself.
export const backHere = (page) => page !== rules.TABLE_HOME;

// The band's title on a page that has none of its own: the page's product name in the old top bar,
// or the document's title before " · astrateg".
export function titleOf({ product = '', docTitle = '' } = {}) {
  const p = String(product || '').trim();
  if (p) return p;
  return String(docTitle || '').split('·')[0].trim() || 'astrateg';
}

// Whether a tool is the page open now (its file, and the client's id when the tool has one).
export function toolIsHere(tool, pathname) {
  const file = String(tool?.href || '').split(/[?#]/)[0];
  return !!file && rules.pageOf(file) === rules.pageOf(pathname);
}
