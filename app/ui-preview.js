// The new compact design (tabs instead of one long page, the owner, 8.12.2026) is shown
// first to the people named here, and to everyone else only once the owner says so. The
// rest of the staff keep the pages exactly as they were. Nothing here decides what anyone
// may see: only how the same blocks are laid out.
//  - app/shell-gate.js puts the class "ui-compact" on <html> before the first paint when
//    the account signed in on this device is the one kept here (localStorage 'astrateg.ui').
//  - app/shell.js keeps it (keepUi) once the server said who is signed in, and loads the
//    page again once if the answer differs from what was drawn (the first visit only).
//  - The pages read compactUi() to mount their tabs; their styles hang on .ui-compact.
//  - 'astrateg.ui.force' = 'compact' | 'classic' sets it on this device whoever is signed
//    in (the tests, a look at the other design). A design choice only.
// To open it for everyone: compactFor() returns true for all (and the gate's class with it).
export const COMPACT_FIRST = ['idan'];
export const UI_KEY = 'astrateg.ui';
export const UI_FORCE = 'astrateg.ui.force';

export const compactFor = (me) => COMPACT_FIRST.includes(me);
export const compactUi = () => typeof document !== 'undefined' && document.documentElement.classList.contains('ui-compact');

// Keeps the choice for this account on this device; true when the page drawn does not match it.
export function keepUi(me, uid, { storage = globalThis.localStorage, drawn = compactUi() } = {}) {
  try {
    if (!uid) return false;
    const want = compactFor(me);
    if (want) storage.setItem(UI_KEY, JSON.stringify({ uid }));
    else storage.removeItem(UI_KEY);
    if (storage.getItem(UI_FORCE)) return false;
    return want !== drawn;
  } catch { return false; }
}
