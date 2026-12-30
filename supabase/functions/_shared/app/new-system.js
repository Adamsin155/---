// generated — edit app/ instead. Source: app/new-system.js. Regenerate: node scripts/sync-functions.mjs
// The new system (טבלת ניהול, late by business days, the v16 owners, videos and graphics apart,
// the shoot day from the calendar, the morning digest; docs/ops.md, sections 162-167) is open
// first to the owner only (30.12.2026). Everyone else keeps the live system exactly as it is,
// until one switch opens it to all:
//   NEW_FOR_ALL = true   everyone, and the edge functions, run the new system.
// How (docs/ops.md, section 167):
//   - app/ is the new system; app/live/ is the live one (scripts/live-snapshot.mjs copies the
//     live site's modules that differ). Every page loads app/boot.js, which opens the page's
//     module from app/ for whom newFirst() says, from app/live/ for everyone else.
//   - The choice is made before the page's code runs, from the account kept on this device
//     (its account id against NEW_FIRST). It only picks which code draws the screens:
//     what anyone may read or change is decided by the database, the same either way.
//   - The edge functions take the live copies while NEW_FOR_ALL is false
//     (scripts/sync-functions.mjs), and their new parts check NEW_FOR_ALL.
//   - 'astrateg.ns.force' = 'new' | 'live' on a device picks the system there whoever is
//     signed in (the browser tests, a look at the live screens). A choice of code only.
// No imports: app/boot.js loads this before anything else, and the functions use it too.
export const NEW_FOR_ALL = false;
// The sign-in account id (Supabase auth user id) of whoever sees it first: the owner (Idan).
export const NEW_FIRST = ['014536a9-ab6d-45a2-8765-2badbb3494a7'];
export const NS_FORCE = 'astrateg.ns.force';
export const NS_CLASS = 'ns-on';

// Whether this account id sees the new system now.
export function newFirst(uid, { all = NEW_FOR_ALL, first = NEW_FIRST } = {}) {
  if (all) return true;
  return typeof uid === 'string' && !!uid && first.includes(uid);
}

// The account id of the session kept on this device (supabase-js keeps it in localStorage), or null.
export function keptUserId(storage = globalThis.localStorage) {
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const name = storage.key(i) || '';
      if (!/^sb-.+-auth-token$/.test(name)) continue;
      const kept = JSON.parse(storage.getItem(name) || 'null');
      if (typeof kept?.user?.id === 'string' && kept.user.id) return kept.user.id;
    }
  } catch { /* no storage */ }
  return null;
}
// Which system this device opens: 'new' or 'live' (app/boot.js).
export async function systemHere({ storage = globalThis.localStorage, all = NEW_FOR_ALL, first = NEW_FIRST } = {}) {
  let force = null;
  try { force = storage.getItem(NS_FORCE); } catch { force = null; }
  if (force === 'new' || force === 'live') return force;
  return newFirst(keptUserId(storage), { all, first }) ? 'new' : 'live';
}

// Whether the code running now is the new system: on the page, what app/boot.js chose;
// on the server (no page), NEW_FOR_ALL. `viewer` is taken for the callers' sake and does not
// change the answer: the owner viewing as someone else ("צפייה בתור", app/view-as.js) still
// sees the new system, as that person will.
export function isNewSystem(viewer = null) { // eslint-disable-line no-unused-vars
  if (NEW_FOR_ALL) return true;
  try { return typeof document !== 'undefined' && document.documentElement.classList.contains(NS_CLASS); } catch { return false; }
}

// Who owns which protocol process: "v17 per Ofir" (app/owners-v17.js; docs/ops.md, section 170) in the
// new system, the v16 owners otherwise. The tests and the generator of the at-switch writers
// (scripts/protocol-writers.mjs) pick one with forceOwnersV17(true | false); null goes back to the page's.
let ownersForced = null;
export function forceOwnersV17(on) { ownersForced = on === null || on === undefined ? null : !!on; }
export const ownersV17 = () => (ownersForced ?? isNewSystem());
