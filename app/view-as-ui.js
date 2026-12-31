// "צפייה בתור" on the screen (app/view-as.js; docs/ops.md, section 167): for the owner in the new
// system, a button in the top bar of every page that opens the list of the staff; choosing one
// opens their first screen as they see it. While viewing, a band at the top of every page says
// so ("צפייה בתור X - אי אפשר לסמן או לשנות") with the way back, and every change that the
// page tried and app/supa.js stopped is said there at once.
import { sessionUser, staffList } from './supa.js';
import { h } from './quote-doc.js';
import { PEOPLE } from './protocol.js';
import { viewerFor } from './shell.js';
import { viewingAs, startViewAs, stopViewAs, mayViewAs, viewChoices, refusedText, VIEW_AS_BLOCKED } from './view-as.js';

export const VIEW_AS_LABEL = 'צפייה בתור';
export const BACK_LABEL = 'חזרה אליי';
export const STOPPED_TEXT = 'לא נשמר: זו צפייה בלבד.';
const HOME = 'clients.html';

function css() {
  if (document.querySelector('link[data-view-as-css]')) return;
  document.head.append(h('link', { rel: 'stylesheet', href: new URL('./styles/view-as.css', import.meta.url).href, 'data-view-as-css': '' }));
}

let mounted = false;
// Called by app/shell.js once the menu is drawn. Nothing for anyone who may not view as others
// (and a choice kept in this tab by someone who may not is dropped, and the page opened again).
export async function mountViewAs() {
  if (mounted) return;
  mounted = true;
  const user = await sessionUser();
  const real = user?.email ? await viewerFor(user.email) : null;
  const may = !!user && await mayViewAs(real, user.id);
  const as = viewingAs();
  if (!may) {
    if (as) { stopViewAs(); location.reload(); }
    return;
  }
  if (as && as.uid !== user.id) { stopViewAs(); location.reload(); return; }
  css();
  mountButton(user, as);
  mountBand(user, as);
}

// "ניהול תהליכים" (my-table.html, data-band; docs/ops.md, section 173): the button stands in the page's band.
const inBand = () => document.documentElement.hasAttribute('data-band');
function mountButton(user, as) {
  const band = inBand() ? document.getElementById('btn-logout') : null;
  const session = band || document.querySelector('.topbar .session');
  if (!session || document.getElementById('view-as-btn')) return;
  const btn = h('button', { type: 'button', class: band ? 'ptb-btn va-btn' : 'profile-switch va-btn', id: 'view-as-btn', 'aria-haspopup': 'dialog' }, as ? `${VIEW_AS_LABEL}: ${as.name}` : VIEW_AS_LABEL);
  btn.addEventListener('click', () => openPicker(user, as));
  (band || document.getElementById('profile-switch') || session).before(btn);
}

async function openPicker(user, as) {
  let dlg = document.getElementById('dlg-view-as');
  if (!dlg) {
    dlg = h('dialog', { id: 'dlg-view-as', class: 'va-dlg', 'aria-labelledby': 'va-h' });
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  const list = h('div', { class: 'va-list', id: 'va-list' }, h('p', { class: 'va-wait' }, 'טוען את הצוות…'));
  dlg.replaceChildren(
    h('div', { class: 'dlg-head' }, h('h2', { id: 'va-h' }, VIEW_AS_LABEL), h('button', { type: 'button', class: 'close', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '×')),
    h('div', { class: 'dlg-body' },
      h('p', { class: 'va-lede' }, 'רואים את המערכת בדיוק כמו העובד: התפריט, המשימות והמסכים שלו. אי אפשר לסמן או לשנות כלום.'),
      list),
  );
  dlg.showModal();
  const { data, error } = await staffList();
  if (error) { list.replaceChildren(h('p', { class: 'va-err', role: 'alert' }, 'לא הצלחנו לטעון את הצוות. מנסים שוב.')); return; }
  const choices = viewChoices(data, PEOPLE);
  list.replaceChildren(
    ...(as ? [h('button', { type: 'button', class: 'va-pick va-me', id: 'va-back', onclick: back }, BACK_LABEL)] : []),
    ...choices.map((c) => h('button', {
      type: 'button', class: `va-pick${as?.person === c.person ? ' is-on' : ''}`, 'data-person': c.person,
      onclick: () => { startViewAs({ ...c, uid: user.id }); location.assign(HOME); },
    }, h('strong', {}, c.name), h('small', {}, PEOPLE[c.person]?.role || ''))),
  );
}

function back() { stopViewAs(); location.assign(HOME); }

// While viewing: the band on every page. Otherwise, on a phone only (the top bar has no room there for
// the button): a slim line at the top with the button.
function mountBand(user, as) {
  if (document.getElementById('view-as-band') || document.getElementById('view-as-strip')) return;
  if (!as) {
    if (inBand()) return; // the band has the button, on a phone too
    const open = h('button', { type: 'button', class: 'va-back va-open', id: 'va-strip-open', 'aria-haspopup': 'dialog', onclick: () => openPicker(user, as) }, VIEW_AS_LABEL);
    document.body.prepend(h('div', { class: 'va-strip', id: 'view-as-strip' }, open));
    return;
  }
  const said = h('span', { class: 'va-said', id: 'va-said', role: 'status', 'aria-live': 'polite' });
  const band = h('div', { class: 'va-band', id: 'view-as-band', role: 'region', 'aria-label': VIEW_AS_LABEL },
    h('strong', { class: 'va-t' }, refusedText(as.name)),
    said,
    h('span', { class: 'va-acts' },
      h('button', { type: 'button', class: 'va-back va-change', id: 'va-band-change', 'aria-haspopup': 'dialog', onclick: () => openPicker(user, as) }, 'החלפה'),
      h('button', { type: 'button', class: 'va-back', id: 'va-band-back', onclick: back }, BACK_LABEL)));
  document.body.prepend(band);
  document.documentElement.classList.add('va-on');
  let clear = null;
  window.addEventListener(VIEW_AS_BLOCKED, () => {
    said.textContent = STOPPED_TEXT;
    clearTimeout(clear);
    clear = setTimeout(() => { said.textContent = ''; }, 6000);
  });
}
