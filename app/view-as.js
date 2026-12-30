// "צפייה בתור" (the owner, 30.12.2026; docs/ops.md, section 167): the owner, in the new system,
// sees the app exactly as one of the staff sees it (their menu, "המשימות שלי", their pages),
// to check each person's screens before the new system opens to all. Read-only:
//   - The owner's own session stays the only one: nobody is signed in as anyone, no token of
//     anyone else is touched. The pages are told the chosen person's address instead of the
//     owner's (currentStaff in app/supa.js), so they work out "me" exactly as for that person;
//     the database answers with the owner's rights, so a list the database narrows for that
//     person (an editor's own clients) may show more than the person sees.
//   - Every request that may change anything is stopped in app/supa.js before it leaves the
//     page (writeOf below) and answered with VIEW_AS_REFUSED; the page shows its usual error.
//     A banner on every page says so, with the way back (app/view-as-ui.js).
//   - Only for whoever may (mayViewAs: the owner of NEW_FIRST, signed in as an owner), and kept
//     for this tab only (sessionStorage), under the owner's account id.
// No imports but app/new-system.js: app/supa.js loads this.
import { NEW_FIRST, NS_FORCE, hashOf, isNewSystem } from './new-system.js';

export const VIEW_AS_KEY = 'astrateg.viewas';
export const VIEW_AS_BLOCKED = 'astrateg:view-as-blocked';
export const VIEW_AS_CODE = 'view_as';
export const refusedText = (name) => `צפייה בתור ${name || 'עובד'} - אי אפשר לסמן או לשנות`;

const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

// { person, email, name, uid } of the person viewed now in this tab, or null. Only in the new system.
export function viewingAs(store = session()) {
  if (!isNewSystem()) return null;
  try {
    const v = JSON.parse(store?.getItem(VIEW_AS_KEY) || 'null');
    return v && typeof v.person === 'string' && typeof v.email === 'string' ? v : null;
  } catch { return null; }
}
export function startViewAs({ person, email, name, uid }, store = session()) {
  store?.setItem(VIEW_AS_KEY, JSON.stringify({ person, email: String(email).toLowerCase(), name: name || '', uid: uid || null }));
}
export function stopViewAs(store = session()) { try { store?.removeItem(VIEW_AS_KEY); } catch { /* no storage */ } }

// Whether this signed-in person may view as others: an owner's account (viewer as in
// app/protocol-ui.js viewerOf: no person, the office's scope) whose address is in NEW_FIRST
// (or a device set to the new system, the browser tests: still an owner only).
export async function mayViewAs(viewer, email, { first = NEW_FIRST, storage = globalThis.localStorage } = {}) {
  if (!viewer || viewer.error || viewer.me || viewer.scope !== 'office') return false;
  let force = null;
  try { force = storage?.getItem(NS_FORCE) || null; } catch { force = null; }
  if (force === 'new') return true;
  const h = await hashOf(email);
  return !!h && first.includes(h);
}

// Who can be chosen: the staff list's people (app/protocol.js PEOPLE), not who left, not "the
// assigned editor", not the influencers (they are not staff), one row each, in PEOPLE's order.
export function viewChoices(staffRows, people) {
  const byPerson = new Map();
  for (const r of staffRows || []) {
    const p = r?.person;
    if (!p || p === 'editor' || !people[p] || people[p].left || byPerson.has(p) || !r.email) continue;
    byPerson.set(p, String(r.email).toLowerCase());
  }
  return Object.keys(people).filter((p) => byPerson.has(p)).map((p) => ({ person: p, name: people[p].name, email: byPerson.get(p) }));
}

// ── Which requests change something ──
// The database's functions that only read (all of them `stable` in supabase/migrations;
// tests/view-as.test.mjs checks it). Any other function is taken for a write.
export const READ_RPCS = new Set([
  'access_form_info', 'access_link_notes', 'access_status_for_work', 'access_status_overview', 'access_work_statuses',
  'bookkeeper_clients', 'calendar_feed_status', 'calendar_feeds_team', 'calendar_shoot_days', 'can_use_client_vault',
  'can_use_vault', 'can_write_scripts', 'clients_contact', 'clients_private', 'content_months', 'content_months_kinds',
  'get_gantt', 'get_scripts', 'google_calendar_status', 'is_staff', 'landing_links', 'makeup_my_days',
  'manager_client_finance', 'mcp_allowed', 'mcp_people', 'metricool_settings', 'ofir_meetings', 'photographer_taken',
  'photographer_taken_by', 'protocol_checks_compact', 'protocol_log_brief', 'push_status', 'quote_facts',
  'sales_shoot_days', 'scripts_client', 'shoot_scripts', 'vault_code_status', 'whatsapp_my_consent',
  'whatsapp_settings', 'whatsapp_team_status', 'work_script_counts', 'work_scripts',
]);
// Edge functions that only read: a client's Drive files, the client's gallery.
export const READ_FUNCTIONS = new Set(['drive', 'client-media']);

// What a request to the project would change: null when nothing, else a short name of it.
export function writeOf(base, url, method = 'GET') {
  let u = null;
  try { u = new URL(String(url)); } catch { return null; }
  try { if (u.origin !== new URL(base).origin) return null; } catch { return null; }
  const m = String(method || 'GET').toUpperCase();
  const read = m === 'GET' || m === 'HEAD' || m === 'OPTIONS';
  const p = u.pathname;
  if (p.startsWith('/auth/v1/')) return p === '/auth/v1/user' && !read ? 'auth/user' : null; // the session's own renewal and sign-out stay
  if (p.startsWith('/rest/v1/rpc/')) {
    const name = p.slice('/rest/v1/rpc/'.length);
    return read || READ_RPCS.has(name) ? null : `rpc/${name}`;
  }
  if (p.startsWith('/rest/v1/')) return read ? null : p.slice('/rest/v1/'.length) || 'rest';
  if (p.startsWith('/functions/v1/')) {
    const name = p.slice('/functions/v1/'.length).split('/')[0];
    return READ_FUNCTIONS.has(name) || (read && name === 'calendar') ? null : `functions/${name}`;
  }
  if (p.startsWith('/storage/v1/')) {
    if (read || /^\/storage\/v1\/object\/(sign|list)\//.test(p) || p === '/storage/v1/object/list') return null;
    return 'storage';
  }
  return read ? null : 'other';
}

// The answer a stopped request gets: what PostgREST, the functions and the storage answer
// with a refusal, so every page shows its own error (and nothing it drew is kept).
export function refusal(name) {
  const message = refusedText(name);
  return new Response(JSON.stringify({ message, error: message, code: VIEW_AS_CODE, hint: null, details: null }), {
    status: 403, headers: { 'Content-Type': 'application/json' },
  });
}
