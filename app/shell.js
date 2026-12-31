// The app shell of every staff page (the direction approved 5.10.2026): on a wide
// screen a floating side menu (the logo, the screens this person may open with a rail
// on the current one, and the phone card), on a phone a floating bottom bar with the
// role's three screens and "עוד" for the rest. The top bar keeps who is signed in
// (name and avatar) and the way out. Mounted once after sign-in by the shared session
// code (mountSession in app/protocol-ui.js) and by the quote pages; the rules are
// app/shell-rules.js, the styles app/styles/shell.css.
// The two profiles (app/manager-rules.js). The owners, Irit, Ofir and Lior see one
// profile at a time: the menu holds only that profile's screens, and one button in the
// top bar of every page (#profile-switch, the same place on a phone and on a wide
// screen) goes to the other: "מבט מנהל" from the personal profile, "חזרה למשימות שלי"
// from the manager's. It is the only switch (Irit's two menu entries are gone, 7.10.2026).
// Also here: the small motion helpers (page entrance, numbers that count up once,
// view transitions for a filter), all off under prefers-reduced-motion.
import { staffPerson, sessionUser, signOutHere } from './supa.js';
import { startFeel } from './feel.js';
import { shellState, SHELL_KEY } from './shell-state.js';
import './session-store.js'; // every page with the shell: a kept page belongs to one account (docs/ops.md, section 60)
import { h } from './quote-doc.js';
import { mountNoteBanner } from './staff-notes-ui.js';
import { PEOPLE, scopeOf, isSilent, oneScreenOf } from './protocol.js';
import { setMode, modeOf, resetMode } from './manager-rules.js';
import { forgetPlace } from './visit.js';
import { isNewSystem } from './new-system.js';
import { bandHere, bandToolsOf, backHere, titleOf, toolIsHere, BACK_TO_TABLE } from './band-rules.js';
import {
  menuOf, profileMenu, profileOf, profileSwitch, barOf, groupsOf, currentOf, inMenu, avatarFill, initialsOf, nameOf, moreOf, bandMore,
} from './shell-rules.js';

const WIDE = '(min-width: 1024px)';
const RAIL_KEY = 'astrateg.rail';

// Who is signed in, as viewerOf() in app/protocol-ui.js has it. Asked once per page.
const viewers = new Map();
export function viewerFor(email) {
  const key = String(email || '').toLowerCase();
  if (!viewers.has(key)) {
    viewers.set(key, (async () => {
      try {
        const { person, error } = await staffPerson(key);
        if (error) return { me: null, scope: 'own', error };
        return { me: person && person !== 'editor' && PEOPLE[person] ? person : null, scope: scopeOf(person), error: null };
      } catch (error) { return { me: null, scope: 'own', error }; }
    })());
  }
  return viewers.get(key);
}

// ── Avatars ─────────────────────────────────
// A circle with the first two letters of the name on the person's pastel; the name is
// always next to it in text, or in its title when the circle stands alone.
export function avatar(person, { name = PEOPLE[person]?.name || '', size = '' } = {}) {
  return h('span', { class: `ds-av${size ? ` ds-av-${size}` : ''}`, style: `--av:${avatarFill(person)}`, title: name, 'aria-hidden': 'true' }, initialsOf(name));
}

// Runs now, or when the page that is being built out of sight is shown (<html data-boot>,
// mountSession in app/protocol-ui.js); never, when that page leaves for another one.
function whenShown(run) {
  const root = document.documentElement;
  if (!('boot' in root.dataset)) { run(); return; }
  const shown = new MutationObserver(() => { if (!('boot' in root.dataset)) { shown.disconnect(); run(); } });
  shown.observe(root, { attributes: true, attributeFilter: ['data-boot'] });
}

// ── Motion ──────────────────────────────────
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };
// Under automation (the browser suites) nothing moves: a test reads a list right after
// its click and measures a button while a block would still be rising (a moving box
// measures a hair under its size). tests/shell-e2e.mjs turns the motion on and checks it.
const scripted = () => navigator.webdriver === true && !globalThis.__astrategMotion;
const motionOn = () => !reduced() && !scripted();
// The styles' switch for the motion that needs no script (the dialog's entrance).
document.documentElement.classList.toggle('ds-motion', motionOn());

// A change inside a page (a filter, a day of the calendar): what stays glides to its
// new place when the browser can (document.startViewTransition); otherwise it just changes.
// The rows carry their name as --vt, and are named for the browser only while a glide
// runs (.ds-gliding, shell.css): a row is not a layer of its own the rest of the time,
// and a move to another page (which also is a view transition) fades the page as one.
export function glide(change) {
  if (!motionOn() || typeof document.startViewTransition !== 'function') { change(); return; }
  let ran = false;
  const run = () => { if (!ran) { ran = true; change(); } };
  const root = document.documentElement;
  const done = () => root.classList.remove('ds-gliding');
  root.classList.add('ds-gliding');
  try {
    // A transition the browser gives up on (two things with one name, a hidden tab) still applies the change.
    const t = document.startViewTransition(run);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch?.(() => {});
    if (t.finished) t.finished.then(done, done); else done();
  } catch { run(); done(); }
}

// The entrance of a page, once: the blocks rise in order. Only what is on the screen
// when the page opens (and what the first load reveals within a second); a list that
// is built again later does not move. The resting state is the visible one.
const RISE = '.page-head, .tabs, .me-bar, .stats > .stat, .block, .phase, .summary, .start-card, .ds-tile, .ds-card';
let entered = false;
export function enterPage(root = document.querySelector('main')) {
  if (entered || !root || !motionOn()) return;
  entered = true;
  let i = 0;
  const mark = () => {
    for (const el of root.querySelectorAll(RISE)) {
      if (el.classList.contains('ds-rise') || el.closest('[hidden]') || el.parentElement?.closest('.ds-rise')) continue;
      el.style.setProperty('--i', String(Math.min(i, 8)));
      el.classList.add('ds-rise');
      i += 1;
    }
  };
  mark();
  const watch = new MutationObserver(mark);
  watch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setTimeout(() => {
    watch.disconnect();
    for (const el of root.querySelectorAll('.ds-rise')) { el.classList.remove('ds-rise'); el.style.removeProperty('--i'); }
  }, 1100);
}

// Big numbers count up once (the first time a screen shows them). The element's text
// is never changed: the moving figure is drawn over it (shell.css), so anything that
// reads the page reads the real number from the first moment.
// `startedAt` (performance.now() of the first time) lets a screen that is built again
// within that moment carry on from where the figure was, instead of starting over.
const counted = new WeakSet();
const COUNT_MS = 700;
export function countUp(root, startedAt = performance.now()) {
  const elapsed = Math.max(0, performance.now() - startedAt);
  if (!root || !motionOn() || elapsed >= COUNT_MS) return;
  const els = root.matches?.('.ds-num') ? [root] : [...root.querySelectorAll('.ds-num')];
  for (const el of els) {
    const m = /^(\d{1,6})(%?)$/.exec(el.textContent.trim());
    if (counted.has(el) || !m || el.children.length) continue;
    counted.add(el);
    el.style.setProperty('--ds-count-color', getComputedStyle(el).color);
    el.style.setProperty('--ds-to', m[1]);
    el.style.setProperty('--ds-count-delay', `-${Math.round(elapsed)}ms`);
    el.dataset.suf = m[2];
    el.classList.add('ds-counting');
    const done = () => { el.classList.remove('ds-counting'); el.style.removeProperty('--ds-to'); el.style.removeProperty('--ds-count-delay'); el.style.removeProperty('--ds-count-color'); delete el.dataset.suf; };
    el.addEventListener('animationend', done, { once: true });
    setTimeout(done, 1200);
  }
}
// Bars and meters grow once: `.ds-grow` on their container while they do.
export function growOnce(root) {
  if (!root || !motionOn()) return;
  root.classList.add('ds-grow');
  setTimeout(() => root.classList.remove('ds-grow'), 1200);
}

// ── The menu ────────────────────────────────
function linkOf(item) {
  return h('a', { class: 'side-link', id: `side-${item.id}`, href: item.href, 'data-menu': item.id }, h('span', { class: 'side-t' }, item.label));
}

function build(viewer, email) {
  // Everything this person may open; a profile shows its part of it (shell-rules.js profileMenu).
  const all = menuOf(viewer);
  const here = () => profileOf(viewer, location.pathname, location.hash, location.search, modeOf(viewer));
  let profile = here();
  let items = [];
  let bar = [];
  let more = [];
  let groups = { daily: [], rest: [] };
  let links = new Map();
  let restHead = null;
  const rail = h('span', { class: 'side-rail', id: 'side-rail', 'aria-hidden': 'true' });
  const list = h('div', { class: 'side-list', id: 'side-list' });
  const sheet = h('div', { class: 'side-sheet', id: 'side-sheet', hidden: true });
  const moreBtn = h('button', { type: 'button', class: 'side-link side-more', id: 'side-more', 'aria-expanded': 'false', 'aria-controls': 'side-sheet' }, h('span', { class: 'side-t' }, 'עוד'));
  const standalone = (() => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } })();
  const home = all[0].href;
  // Not for whoever gets no notification (Shiel, 9.11.2026): the card promises them.
  const promo = standalone || isSilent(viewer?.me) ? null : h('a', { class: 'side-promo', id: 'side-promo', href: home },
    h('strong', {}, 'אסטרטג בטלפון'), h('small', {}, 'התראות על כל משימה, גם כשהאתר סגור'));
  const nav = h('nav', { class: 'side-nav', id: 'side-nav', 'aria-label': 'תפריט ראשי' }, rail, h('small', { class: 'side-k' }, 'תפריט'), list, sheet);
  const side = document.getElementById('app-side');
  side.replaceChildren(
    h('a', { class: 'side-logo', href: home, 'aria-label': 'astrateg' }, h('img', { src: 'app/assets/logo.png', alt: '', width: '403', height: '280' })),
    nav, ...(promo ? [promo] : []));

  // The screens of the profile shown now. A page that belongs to one profile is
  // remembered as the choice, so the next page opens in the same profile.
  const compose = () => {
    // Remembered once the page is shown: a page that is leaving for the person's first
    // screen (clients.html, by the profile last chosen) must still read that choice.
    if (profile) { const chosen = profile; whenShown(() => setMode(chosen)); }
    items = profileMenu(viewer, profile);
    ({ bar, more } = barOf(items, viewer));
    // A long menu: the daily screens first, the rest under a quiet "עוד" heading (shell-rules.js groupsOf).
    groups = groupsOf(items, viewer);
    restHead = groups.rest.length ? h('small', { class: 'side-k side-k-rest', id: 'side-rest-h' }, 'עוד') : null;
    links = new Map(items.map((it) => [it.id, linkOf(it)]));
    document.body.classList.toggle('has-tabbar', items.length > 1);
    document.documentElement.dataset.profile = profile || '';
    mountSwitch(profileSwitch(viewer, profile));
  };
  const dailyFirst = (its) => [...its.filter((it) => groups.daily.includes(it)), ...its.filter((it) => !groups.daily.includes(it))];
  const place = (parent, its) => {
    for (const it of its) parent.append(links.get(it.id));
  };
  // In the phone's bottom bar a long name is shown short (item.short); the full name
  // stays the link's accessible name. The side menu and the "עוד" sheet show it whole.
  const name = (its, short) => {
    for (const it of its) {
      const a = links.get(it.id);
      const cut = short && !!it.short;
      a.querySelector('.side-t').textContent = cut ? it.short : it.label;
      if (cut) a.setAttribute('aria-label', it.label); else a.removeAttribute('aria-label');
    }
  };
  const setOpen = (open) => {
    sheet.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
    side.classList.toggle('is-open', open);
  };
  // Wide: one list in the menu's order. Narrow: the bar, "עוד", and the rest in a sheet above it.
  const arrange = () => {
    const wide = matchMedia(WIDE).matches;
    setOpen(false);
    list.replaceChildren();
    sheet.replaceChildren();
    if (wide && restHead) { place(list, groups.daily); list.append(restHead); place(list, groups.rest); moreBtn.remove(); }
    else if (wide || !more.length) { place(list, items); moreBtn.remove(); } else { place(list, bar); list.append(moreBtn); place(sheet, dailyFirst(more)); }
    name(items, false);
    if (!wide) name(more.length ? bar : items, true);
    side.style.setProperty('--bar-n', String(wide ? 1 : Math.max(1, (more.length ? bar.length + 1 : items.length))));
    mark();
  };
  const mark = () => {
    const cur = currentOf(items, location.pathname, location.hash, location.search);
    for (const [id, a] of links) {
      if (id === cur.id) a.setAttribute('aria-current', cur.exact ? 'page' : 'true'); else a.removeAttribute('aria-current');
      a.classList.toggle('is-on', id === cur.id);
    }
    moreBtn.classList.toggle('is-on', more.some((it) => it.id === cur.id));
    moveRail(nav, rail);
  };
  // A tab of the page that belongs to the other profile (clients.html) changes the menu with it.
  const moved = () => {
    const now = here();
    if (now === profile) { mark(); return; }
    profile = now;
    compose();
    arrange();
  };
  moreBtn.addEventListener('click', () => {
    const open = moreBtn.getAttribute('aria-expanded') !== 'true';
    setOpen(open);
    if (open) sheet.querySelector('a')?.focus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { setOpen(false); moreBtn.focus(); } });
  document.addEventListener('click', (e) => { if (!sheet.hidden && !side.contains(e.target)) setOpen(false); });
  matchMedia(WIDE).addEventListener('change', arrange);
  window.addEventListener('hashchange', moved);
  window.addEventListener('resize', () => moveRail(nav, rail));
  document.fonts?.ready.then(() => moveRail(nav, rail)).catch(() => {});
  compose();
  arrange();

  mountUser(viewer, email);
  // "הערה מיוחדת" written to this person, at the top of the page (app/staff-notes-ui.js, 9.11.2026).
  mountNoteBanner(viewer);
  // A head link to a screen of either profile is not shown: the menu, or the button, leads there.
  hideRepeats(all);
}

// The one button between the two profiles, in the top bar of every page, before the
// person's name: the same place on a phone and on a wide screen. Choosing is remembered
// (setMode), and the link itself opens the other profile's first screen.
const switched = new WeakSet();
function mountSwitch(sw) {
  const session = document.querySelector('.topbar .session');
  let a = document.getElementById('profile-switch');
  if (!sw || !session) { a?.remove(); return; }
  // The button may be there already, drawn before the modules ran (app/shell-gate.js).
  if (!a) { a = h('a', { class: 'profile-switch', id: 'profile-switch' }); session.before(a); }
  if (!switched.has(a)) { switched.add(a); a.addEventListener('click', () => setMode(a.dataset.to)); }
  a.removeAttribute('data-early');
  a.href = sw.href;
  a.dataset.to = sw.to;
  a.textContent = sw.label;
}

// The rail slides to the current item; arriving from another page it starts where it was.
function moveRail(nav, rail) {
  const cur = nav.querySelector('.side-list [aria-current]');
  if (!cur || !matchMedia(WIDE).matches) { rail.style.opacity = '0'; return; }
  const y = Math.round(cur.offsetTop + (cur.offsetHeight - rail.offsetHeight) / 2);
  let from = null;
  try { from = sessionStorage.getItem(RAIL_KEY); sessionStorage.setItem(RAIL_KEY, String(y)); } catch { /* no storage */ }
  if (!rail.dataset.placed && from !== null && Number(from) !== y && motionOn()) {
    rail.style.transition = 'none';
    rail.style.transform = `translateY(${Number(from)}px)`;
    rail.style.opacity = '1';
    rail.getBoundingClientRect(); // the starting place is taken before the move
    rail.style.transition = '';
  }
  rail.dataset.placed = '1';
  rail.style.opacity = '1';
  rail.style.transform = `translateY(${y}px)`;
}

// The top bar: the person's name and avatar next to the sign-in state.
function mountUser(viewer, email) {
  const session = document.querySelector('.topbar .session');
  // What was drawn before the modules ran (app/shell-gate.js) is replaced in the same frame.
  for (const early of session?.querySelectorAll('[data-early]') || []) early.remove();
  if (!session || session.querySelector('.ds-av')) return;
  const name = nameOf(viewer, email);
  session.append(h('span', { class: 'who-name', id: 'who-name' }, name), avatar(viewer?.me || null, { name }));
  session.title = email || '';
}

// A link in a page head to a screen the menu offers is not shown twice (.in-menu,
// protocol.css). Pages add their links after sign-in, so the head is watched.
function hideRepeats(items) {
  const sweep = () => {
    for (const a of document.querySelectorAll('.head-actions a[href]')) {
      let url = null;
      try { url = new URL(a.getAttribute('href'), location.href); } catch { /* not a link */ }
      // A page of this app, next to this one (payouts/ is another app and stays a link).
      const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);
      const same = !!url && url.origin === location.origin && dir(url.pathname) === dir(location.pathname) && !a.target && !a.hasAttribute('download');
      a.classList.toggle('in-menu', same && inMenu(items, url.pathname, url.hash));
    }
  };
  sweep();
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sweep(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
}

// Mounts the shell for a signed-in member of staff. The frame (the room for the menu)
// is there at once, so the page does not jump when the answer about who it is arrives.
export async function mountShell(email) {
  // "ניהול תהליכים" (my-table.html, <html data-band>; docs/ops.md, section 173): Ofir's full-width page has no
  // side menu and no bottom bar. Its band holds "עוד" (every other page of the person's menu) instead.
  if (document.documentElement.hasAttribute('data-band')) { await mountBandShell(email); return; }
  // Every other staff page in the new system, for whoever lands on the table (docs/ops.md, section 174):
  // the same band at the top with "חזרה לטבלה", and no old side menu or top bar. The page itself stays.
  if (isNewSystem()) {
    const viewer = await viewerFor(email);
    if (bandHere(viewer, pageOf(location.pathname), { newSystem: true })) { await mountBandShell(email, { page: true }); return; }
  }
  // The frame may be there already, as it was last drawn for this person in this tab
  // (app/shell-gate.js put it into the first paint): it is taken over, and drawn again
  // from the server's answer.
  let side = document.getElementById('app-side');
  if (side && !('early' in side.dataset)) return;
  if (!side) {
    side = h('aside', { class: 'side', id: 'app-side' });
    (document.querySelector('header.topbar') || document.body.firstElementChild).before(side);
  }
  delete side.dataset.early;
  document.body.classList.add('has-shell');
  startFeel(); // the worker that keeps the site's files, the next page fetched early (app/feel.js)
  // The entrance starts when the page is shown (it is built out of sight: data-boot, protocol-ui.js).
  whenShown(() => enterPage());
  const viewer = await viewerFor(email);
  // Whoever has one screen and nothing else (Tal, 15.11.2026; Gal, 16.11.2026) is on it, whatever
  // page was opened (a saved link, the address bar). The database answers them nothing elsewhere.
  const one = viewer && !viewer.error ? oneScreenOf(viewer.me) : null;
  if (one && location.pathname.split('/').pop() !== one) { location.replace(one); return; }
  build(viewer, email);
  remember(viewer, email);
  // "צפייה בתור" for the owner in the new system (app/view-as-ui.js; nothing for anyone else).
  import('./view-as-ui.js').then((m) => m.mountViewAs()).catch(() => {});
}

async function mountBandShell(email, { page = false } = {}) {
  startFeel();
  whenShown(() => enterPage());
  const viewer = await viewerFor(email);
  const one = viewer && !viewer.error ? oneScreenOf(viewer.me) : null;
  if (one && pageOf(location.pathname) !== one) { location.replace(one); return; }
  if (page) await bandMarkup();
  buildBand(viewer);
  mountNoteBanner(viewer);
  if (page) hideRepeats(menuOf(viewer));
  remember(viewer, email);
  import('./view-as-ui.js').then((m) => m.mountViewAs()).catch(() => {});
}

const pageOf = (pathname) => String(pathname || '').split('/').pop() || 'index.html';

// The band of my-table.html, on a page that has the old top bar (docs/ops.md, section 174): the same
// elements (#ptb-head, #ptb-acts, #ptb-more, #ptb-more-list) and the same styles (pt-band.css). What
// the page's code already wired in its top bar (the way out, "התראות", who is signed in) moves into
// the band as it is; the old top bar and the side menu drawn early (shell-gate.js) go.
async function bandMarkup() {
  const root = document.documentElement;
  if (document.getElementById('ptb-head')) return;
  // The band's styles first (the buttons are measured to fit one row on a phone); never held for long.
  if (!document.querySelector('link[data-pt-band-css]')) {
    const link = h('link', { rel: 'stylesheet', href: new URL('./styles/pt-band.css', import.meta.url).href, 'data-pt-band-css': '' });
    const loaded = new Promise((done) => { link.addEventListener('load', done); link.addEventListener('error', done); setTimeout(done, 3000); });
    document.head.append(link);
    await loaded;
  }
  root.setAttribute('data-band', '');
  root.setAttribute('data-band-page', '');
  const top = document.querySelector('header.topbar');
  const title = titleOf({ product: top?.querySelector('.brand-product')?.textContent, docTitle: document.title });
  const acts = h('div', { class: 'ptb-acts session', id: 'ptb-acts' });
  if (backHere(pageOf(location.pathname))) acts.append(h('a', { class: 'ptb-btn ptb-back', id: 'ptb-back', href: 'my-table.html' }, BACK_TO_TABLE));
  let inbox = document.getElementById('btn-inbox');
  if (inbox) inbox.classList.add('ptb-btn');
  else inbox = ownInbox();
  if (inbox) acts.append(inbox);
  acts.append(h('div', { class: 'ptb-more-wrap' },
    h('button', { type: 'button', class: 'ptb-btn', id: 'ptb-more', 'aria-expanded': 'false', 'aria-controls': 'ptb-more-list', hidden: true }, 'עוד'),
    h('nav', { class: 'ptb-more-list', id: 'ptb-more-list', 'aria-label': 'עוד עמודים', hidden: true })));
  // Who is signed in (the page's code writes it): kept, out of sight, as on my-table.html.
  const who = h('span', { class: 'ptb-who', hidden: true });
  for (const id of ['session-dot', 'session-who']) { const el = document.getElementById(id); if (el) who.append(el); }
  acts.append(who);
  let out = document.getElementById('btn-logout');
  if (!out) {
    // index.html and quotes.html have no way out in their bar: the band's own, as the session code does it.
    out = h('button', { type: 'button', id: 'btn-logout' }, 'התנתקות');
    out.addEventListener('click', async () => { resetMode(); forgetPlace(); await signOutHere(); location.reload(); });
  }
  out.className = 'ptb-btn ptb-out';
  out.hidden = false;
  out.removeAttribute('data-early-shown');
  acts.append(out);
  const head = h('header', { class: 'ptb-head ptb-page', id: 'ptb-head' },
    h('div', { class: 'ptb-row' },
      h('div', { class: 'ptb-title', id: 'ptb-title' }, title),
      h('div', { class: 'ptb-side' }, h('div', { class: 'ptb-world', id: 'ptb-world' }), acts)));
  document.body.prepend(head);
  // Edge to edge: the band reaches over the body's own margin, whatever it is on this page and screen.
  const bleed = () => {
    const cs = getComputedStyle(document.body);
    head.style.setProperty('--bleed-l', cs.paddingLeft);
    head.style.setProperty('--bleed-r', cs.paddingRight);
  };
  bleed();
  window.addEventListener('resize', bleed);
  if (top) { top.hidden = true; top.style.display = 'none'; }
  document.getElementById('app-side')?.remove();
  document.getElementById('profile-switch')?.remove();
  for (const early of document.querySelectorAll('[data-early]')) early.remove();
  document.body.classList.remove('has-shell', 'has-tabbar');
  root.removeAttribute('data-band-early');
  // "המשימות שלי" left the new system (the owner, 31.12.2026): a page's own link to it goes back to the table.
  for (const a of document.querySelectorAll('a[href="clients.html#mine"]')) {
    a.setAttribute('href', 'my-table.html');
    if (/המשימות שלי/.test(a.textContent)) a.textContent = 'חזרה לטבלה';
  }
  const stray = document.querySelector('#no-access p');
  if (stray && /העבודה שלך נמצאת ב״המשימות שלי״/.test(stray.textContent)) stray.textContent = stray.textContent.replace('העבודה שלך נמצאת ב״המשימות שלי״', 'העבודה שלך נמצאת בטבלה');
}

// "התראות" on a page whose own code has none (every page but clients, deal, editor and shoot): the
// button and the list of today's notifications, as on my-table.html (app/push.js).
function ownInbox() {
  const btn = h('button', { type: 'button', class: 'ptb-btn inbox-btn', id: 'btn-inbox', 'aria-haspopup': 'dialog', hidden: true }, 'התראות');
  if (!document.getElementById('dlg-inbox')) {
    document.body.append(h('dialog', { id: 'dlg-inbox', class: 'dlg-inbox', 'aria-labelledby': 'inbox-h' },
      h('div', { class: 'dlg-head' },
        h('h2', { id: 'inbox-h', tabindex: '-1' }, 'התראות היום'),
        h('button', { type: 'button', class: 'close', 'data-close': '', 'aria-label': 'סגירה' }, '×')),
      h('div', { class: 'dlg-body' },
        h('div', { class: 'inbox-tools' }, h('p', { class: 'muted', id: 'inbox-sum' }), h('button', { type: 'button', class: 'btn-text', id: 'inbox-read' }, 'סימון הכול כנקרא')),
        h('ul', { class: 'inbox-list', id: 'inbox-list' }))));
  }
  const dialog = document.getElementById('dlg-inbox');
  btn.dataset.band = 'own';
  queueMicrotask(async () => {
    try {
      const user = await sessionUser();
      const v = user?.email ? await viewerFor(user.email) : null;
      const who = v?.me || (v && v.scope === 'office' && !v.error ? 'owner' : null);
      const { mountPush } = await import('./push.js');
      await mountPush({ who, card: h('section', { class: 'push-card', hidden: true }), button: btn, dialog });
    } catch { /* no notifications here: the button stays hidden */ }
  });
  return btn;
}

// The band's tools: the person's main buttons (band-rules.js bandToolsOf: "גאנט תוכן" for whoever has it in
// the menu, or the per-person tools of shell-rules.js bandTools), and "עוד": the list of every other page
// (shell-rules.js moreOf), opened under the button.
function buildBand(viewer) {
  const acts = document.getElementById('ptb-acts');
  const tools = bandToolsOf(viewer);
  const toolEls = [];
  const staticGantt = document.getElementById('ptb-gantt');
  for (const t of tools) {
    const id = t.id === 'gantt' ? 'ptb-gantt' : `ptb-t-${t.id}`;
    let a = document.getElementById(id);
    if (!a) a = h('a', { class: 'ptb-btn ptb-tool', id });
    a.classList.add('ptb-tool');
    a.href = t.href;
    a.textContent = t.label;
    a.dataset.menu = t.id;
    a.hidden = false;
    if (toolIsHere(t, location.pathname)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    toolEls.push(a);
  }
  if (staticGantt && !toolEls.includes(staticGantt)) staticGantt.hidden = true;
  // In order, right after "חזרה לטבלה" (or first in the band).
  const putTools = () => {
    if (!acts) return;
    const back = document.getElementById('ptb-back');
    if (back) { let at = back; for (const a of toolEls) { at.after(a); at = a; } } else acts.prepend(...toolEls);
  };
  putTools();
  const btn = document.getElementById('ptb-more');
  const list = document.getElementById('ptb-more-list');
  if (!btn || !list) return;
  const items = typeof bandMore === "function" ? bandMore(viewer) : moreOf(viewer);
  const top = h('div', { class: 'ptb-more-top', id: 'ptb-more-top' });
  const spill = h('div', { class: 'ptb-more-spill', id: 'ptb-more-spill' });
  list.replaceChildren(top, spill, ...items.map((it) => h('a', { class: 'ptb-more-a', href: it.href, 'data-menu': it.id }, it.label)));
  // On a phone the band keeps only the main buttons and "עוד": התראות, צפייה בתור and התנתקות move to the top
  // of the list (view-as-ui.js puts its button before #btn-logout, so it follows it there too). A main button
  // that would push the row into a second line goes to the list as well, last first.
  const wrap = btn.parentElement;
  const phone = window.matchMedia('(max-width: 700px)');
  const oneRow = () => {
    const shown = [...acts.children].filter((el) => !el.hidden && el.offsetParent !== null && !el.classList.contains('ptb-who'));
    return shown.every((el) => Math.abs(el.offsetTop - shown[0].offsetTop) < 4);
  };
  const place = () => {
    const moved = ['btn-inbox', 'view-as-btn', 'btn-logout'].map((id) => document.getElementById(id)).filter(Boolean);
    // The main buttons back in the band, in order, before the list is fitted again.
    for (const a of toolEls) { a.classList.remove('ptb-more-a'); a.classList.add('ptb-btn'); }
    putTools();
    if (phone.matches) top.append(...moved);
    else if (acts && wrap) {
      const [inbox, ...rest] = moved[0]?.id === 'btn-inbox' ? moved : [null, ...moved];
      if (inbox) wrap.before(inbox);
      acts.append(...rest);
    }
    btn.hidden = !items.length && !phone.matches && !spill.children.length;
    if (phone.matches && acts) {
      for (let i = toolEls.length - 1; i >= 0 && !oneRow(); i -= 1) {
        const a = toolEls[i];
        a.classList.remove('ptb-btn');
        a.classList.add('ptb-more-a');
        spill.prepend(a);
      }
    }
  };
  place();
  phone.addEventListener?.('change', place);
  document.fonts?.ready.then(place).catch(() => {});
  // A phone turned, or a window made narrower: fitted again (only when the width changed).
  let width = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== width) { width = window.innerWidth; place(); } });
  const setOpen = (open) => { list.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  top.addEventListener('click', (e) => { if (e.target.closest('button')) setOpen(false); });
  btn.addEventListener('click', () => { const open = list.hidden; setOpen(open); if (open) list.querySelector('a')?.focus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !list.hidden) { setOpen(false); btn.focus(); } });
  document.addEventListener('click', (e) => { if (!list.hidden && !btn.contains(e.target) && !list.contains(e.target)) setOpen(false); });
}

// The frame of the next page: kept for this tab under the account's id, so that
// app/shell-gate.js can draw it before that page's modules run (docs/ops.md, section 60).
// Nobody identified: nothing is kept, and the next page draws its menu when it knows.
async function remember(viewer, email) {
  try {
    const user = await sessionUser();
    if (!user?.id || !viewer || viewer.error || String(user.email || '').toLowerCase() !== String(email || '').toLowerCase()) { sessionStorage.removeItem(SHELL_KEY); return; }
    sessionStorage.setItem(SHELL_KEY, JSON.stringify(shellState(viewer, { email, uid: user.id })));
  } catch { /* no storage */ }
}
