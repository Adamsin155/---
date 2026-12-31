// "הטבלה שלי" and "העולם של" (the owner, 30.12.2026, as Ofir's own table; docs/ops.md, section 169):
// each employee sees the management table cut to the domains they own a step in, and marks only the
// steps that are theirs; the owners and the managers pick a person at the top of "טבלת ניהול" and see
// exactly that person's table (and still mark everything). Who owns a step is the office's own
// settings (app/process-settings.js settingsFor: the defaults, with a change made on the settings
// screen on top), never a list of its own here.
//
// Pure: no DOM, no network (tests/process-mine.test.mjs). `rows` are public.process_settings' rows
// (loadSettings); with none, the defaults.
import { PEOPLE } from './protocol.js';
import { isTableManager } from './manager-rules.js';
import { isOwnerView } from './team-rules.js';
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
// Who may mark a step on the screen: the owners and the table's managers (Irit, Ofir, Lior; section 175)
// every step, everyone else their own (Anna and Nadia too).
// (The database decides as well: supabase/migrations/20270103130000_process_marks_owner.sql.)
export function canMarkStep(viewer, step, rows = []) {
  if (!viewer || viewer.error) return false;
  if (isTableManager(viewer)) return true;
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

// ── One person's world, exactly as Ofir's table gives it (the owner, 30.12.2026; docs/ops.md, section 173) ──
// A step a person shares outside their own domains is shown inside one of their domains, never as a tab of
// its own: the accesses ("גישות התקבלו", char.access) are Anna's and Nadia's with Ofir's (v17), but Anna and
// Nadia have no "3. אפיון" in Ofir's table, so the column stands at the start of their "5. הקמה" (the
// accesses come before the pages are set up). `host`: the domain it goes into when the person has it,
// else the person's first domain.
export const BORROWED_STEPS = { 'char.access': 'setup' };
// { domains: [domain keys: the tabs, in the table's order], extra: { domain key: [step ids shown in it] } }.
export function worldOf(person, rows = []) {
  const steps = stepsOf(person, rows);
  const own = (k) => [...steps].some((id) => domainOfStep(id) === k && !BORROWED_STEPS[id]);
  let domains = DOMAIN_ORDER.filter(own);
  const extra = {};
  for (const id of steps) {
    const host = BORROWED_STEPS[id];
    if (!host || own(domainOfStep(id))) continue;
    if (!domains.length) { domains = DOMAIN_ORDER.filter((k) => k === domainOfStep(id)); continue; } // nothing else of theirs: its own tab
    const at = domains.includes(host) ? host : domains[0];
    (extra[at] ||= []).push(id);
  }
  return { domains, extra };
}

// Who edits a client's highlight ("דגש") in the table: whom the database lets add and approve a proposal
// (public.is_manager(): the owners, Irit, Ofir and Lior; not Anna and Nadia). In "צפייה בתור" nobody (no writes).
export const HIGHLIGHT_EDITORS = ['irit', 'ofir', 'lior'];
export const canEditHighlight = (v) => isOwnerView(v) || (!!v && !v.error && HIGHLIGHT_EDITORS.includes(v.me));

// ── Only one's own clients (the owner, 31.12.2026; docs/ops.md, section 175) ──
// An editor whose whole world is "8. עריכה" (Yariv) sees in the table only the clients he edits: the
// client's editor or second editor, or the editor of one of its shoot rounds (as private.my_assigned_clients
// in the database). A client assigned to him shows on the next refresh (every 30 seconds).
export const editsClient = (client, person) => !!person && !!client && (
  client.editor === person || client.editor2 === person
  || (Array.isArray(client.rounds) && client.rounds.some((r) => r && (r.editor === person || r.editor2 === person))));
export function onlyOwnClients(person, rows = []) {
  if (!person || !PEOPLE[person]?.editor) return false;
  const { domains, extra } = worldOf(person, rows);
  return domains.length === 1 && domains[0] === 'edit' && !Object.keys(extra).length;
}
