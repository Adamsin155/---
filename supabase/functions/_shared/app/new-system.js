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
//     (its address, hashed, against NEW_FIRST). It only picks which code draws the screens:
//     what anyone may read or change is decided by the database, the same either way.
//   - The edge functions take the live copies while NEW_FOR_ALL is false
//     (scripts/sync-functions.mjs), and their new parts check NEW_FOR_ALL.
//   - 'astrateg.ns.force' = 'new' | 'live' on a device picks the system there whoever is
//     signed in (the browser tests, a look at the live screens). A choice of code only.
// No imports: app/boot.js loads this before anything else, and the functions use it too.
export const NEW_FOR_ALL = false;
// SHA-256 of the lower-case sign-in address of whoever sees it first: the owner (Idan).
export const NEW_FIRST = ['a63af65e86c4b91681a96123a5c30a7e62524a3f4b5c6f4ec31f59768a3f5d38'];
export const NS_FORCE = 'astrateg.ns.force';
export const NS_CLASS = 'ns-on';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function hashOf(email) {
  const text = String(email || '').trim().toLowerCase();
  if (!text || !globalThis.crypto?.subtle) return '';
  return hex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
// Whether this address sees the new system now.
export async function newFirst(email, { all = NEW_FOR_ALL, first = NEW_FIRST } = {}) {
  if (all) return true;
  const h = await hashOf(email);
  return !!h && first.includes(h);
}

// The address of the session kept on this device (supabase-js keeps it in localStorage), or null.
export function keptEmail(storage = globalThis.localStorage) {
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const name = storage.key(i) || '';
      if (!/^sb-.+-auth-token$/.test(name)) continue;
      const kept = JSON.parse(storage.getItem(name) || 'null');
      if (typeof kept?.user?.email === 'string') return kept.user.email;
    }
  } catch { /* no storage */ }
  return null;
}
// Which system this device opens: 'new' or 'live' (app/boot.js).
export async function systemHere({ storage = globalThis.localStorage, all = NEW_FOR_ALL, first = NEW_FIRST } = {}) {
  let force = null;
  try { force = storage.getItem(NS_FORCE); } catch { force = null; }
  if (force === 'new' || force === 'live') return force;
  return (await newFirst(keptEmail(storage), { all, first })) ? 'new' : 'live';
}

// Whether the code running now is the new system: on the page, what app/boot.js chose;
// on the server (no page), NEW_FOR_ALL. `viewer` is taken for the callers' sake and does not
// change the answer: the owner viewing as someone else ("צפייה בתור", app/view-as.js) still
// sees the new system, as that person will.
export function isNewSystem(viewer = null) { // eslint-disable-line no-unused-vars
  if (NEW_FOR_ALL) return true;
  try { return typeof document !== 'undefined' && document.documentElement.classList.contains(NS_CLASS); } catch { return false; }
}
