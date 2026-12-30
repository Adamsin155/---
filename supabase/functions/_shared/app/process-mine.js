// generated — edit app/ instead. Source: app/process-mine.js. Regenerate: node scripts/sync-functions.mjs
// "הטבלה שלי" and "העולם של" (the owner, 30.12.2026, as Ofir's own table; docs/ops.md, section 167):
// each employee sees the management table cut to the domains they own a step in, and marks only the
// steps that are theirs; the owners and the managers pick a person at the top of "טבלת ניהול" and see
// exactly that person's table (and still mark everything). Who owns a step is the office's own
// settings (app/process-settings.js settingsFor: the defaults, with a change made on the settings
// screen on top), never a list of its own here.
//
// Pure: no DOM, no network (tests/process-mine.test.mjs). `rows` are public.process_settings' rows
// (loadSettings); with none, the defaults.
import { PEOPLE } from './protocol.js';
import { isManager } from './manager-rules.js';
import { DEFAULT_OWNERS, SETTINGS_STEPS, settingsByStep, settingsFor } from './process-settings.js';

// The domains in the table's order, and the steps that have an owner (the package's steps are nobody's).
const DOMAIN_ORDER = ['pkg', 'sales', 'char', 'sched', 'setup', 'scripts', 'shoot', 'edit', 'ops', 'complaints', 'keep'];
const OWNED = SETTINGS_STEPS.map((s) => s.id);
const domainOfStep = (id) => (id === 'complaints' ? 'complaints' : String(id).split('.')[0]);

// step id -> [person keys], for every step that can have an owner.
export function stepOwners(rows = []) {
  const by = settingsByStep(rows);
  return new Map(OWNED.map((id) => [id, settingsFor(id, { owner: DEFAULT_OWNERS[id] }, by).owners]));
}
// The steps of one person: a Set of step ids.
export function stepsOf(person, rows = []) {
  const out = new Set();
  if (!person) return out;
  for (const [id, owners] of stepOwners(rows)) if (owners.includes(person)) out.add(id);
  return out;
}
// The domains of one person, in the table's order.
export function domainsOf(person, rows = []) {
  const mine = new Set([...stepsOf(person, rows)].map(domainOfStep));
  return DOMAIN_ORDER.filter((k) => mine.has(k));
}
// Who owns at least one step, for the "העולם של" choice: [{ key, name, domains }] in the team's order.
export function peopleWithSteps(rows = []) {
  const owners = new Set([...stepOwners(rows).values()].flat());
  return Object.values(PEOPLE).filter((p) => owners.has(p.key) && !p.left && p.key !== 'editor')
    .map((p) => ({ key: p.key, name: p.name, domains: domainsOf(p.key, rows) }));
}
// "הטבלה שלי" in the menu: a known person who owns a step.
export const hasMyTable = (viewer, rows = []) => !!viewer && !viewer.error && !!viewer.me && stepsOf(viewer.me, rows).size > 0;
// Who may mark a step on the screen: the owners and the managers every step, everyone else their own.
// (The database decides as well: supabase/migrations/20270103130000_process_marks_owner.sql.)
export function canMarkStep(viewer, step, rows = []) {
  if (!viewer || viewer.error) return false;
  if (isManager(viewer)) return true;
  return stepsOf(viewer.me, rows).has(step);
}
// The names of a step's owners, "אנה, נדיה" ('' for nobody's).
export const ownerWords = (step, rows = []) => (stepOwners(rows).get(step) || []).map((k) => PEOPLE[k]?.name || k).join(', ');

// The settings as last read on this device, so that the menu (which is drawn before any data) knows a
// change made on the settings screen. Never a secret: steps and person keys only.
export const SETTINGS_CACHE = 'astrateg:process-settings';
export function cachedSettingRows() {
  try {
    const raw = globalThis.window?.localStorage?.getItem(SETTINGS_CACHE);
    const rows = raw ? JSON.parse(raw) : [];
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r.step === 'string').map((r) => ({ step: r.step, owner: r.owner ?? null, updated_at: r.updated_at ?? null })) : [];
  } catch { return []; }
}
export function cacheSettingRows(rows) {
  try { globalThis.window?.localStorage?.setItem(SETTINGS_CACHE, JSON.stringify((rows || []).map((r) => ({ step: r.step, owner: r.owner ?? null, updated_at: r.updated_at ?? null })))); } catch { /* private window */ }
}

// owner.html's tab when the address names none, or a hidden one (#now and #all left the tabs on
// 30.12.2026): "טבלת ניהול" for whoever sees it, else the first tab shown; 'all' when none is shown.
export const HIDDEN_OWNER_TABS = ['now', 'all'];
export const firstOwnerTab = (shown = []) => (shown.includes('process') ? 'process' : shown[0] || 'all');
export const ownerTabFor = (hash, shown = []) => {
  const want = String(hash || '').replace(/^#/, '');
  return shown.includes(want) && !HIDDEN_OWNER_TABS.includes(want) ? want : firstOwnerTab(shown);
};
