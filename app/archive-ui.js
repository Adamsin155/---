// "ארכיון לקוחות" at the bottom of the clients list (clients.html#clients; the owner, 30.12.2026,
// docs/ops.md, section 171; until then a tab of owner.html). The same list and rules: whoever may
// archive (canArchive: the owners and the managers) restores; the permanent purge is the owners'
// only (canPurge), with the business's name typed again. Closed until opened; read on opening.
import { h, fill, who, errorText, formatStamp } from './protocol-ui.js';
import { loadArchived, restoreClient, purgeClient } from './manager-data.js';
import { canArchive, canPurge, sameName } from './manager-rules.js';

// el: an empty element to draw into. onChange(): a client came back (reload the list).
export function mountArchive(el, { viewer, toast = () => {}, onChange = () => {} } = {}) {
  if (!canArchive(viewer)) { el.hidden = true; return null; }
  const mayPurge = canPurge(viewer);
  let archived = null;
  const list = h('ul', { class: 'ar-list', id: 'ar-list', 'aria-labelledby': 'ar-h' });
  const fold = h('details', { class: 'ar-fold', id: 'ar-fold', ontoggle: () => { if (fold.open) draw(); } },
    h('summary', { class: 'ar-sum' }, h('span', { id: 'ar-h' }, 'ארכיון לקוחות')),
    h('p', { class: 'ar-intro' }, 'לקוח בארכיון לא מופיע באף רשימה, הדפים והקישורים שלו (גם דף המצב ללקוח) לא נפתחים, והכספת שלו סגורה. אפשר לשחזר אותו כמו שהיה, או למחוק אותו לצמיתות.'),
    list);
  fill(el, fold);
  el.hidden = false;

  async function draw() {
    if (archived === null) {
      fill(list, h('li', { class: 'muted' }, 'טוען…'));
      try { archived = await loadArchived(); } catch (err) { fill(list, h('li', { class: 'err' }, errorText(err))); return; }
    }
    fill(list, archived.length ? archived.map((a) => h('li', { class: 'ar-item', 'data-id': a.id },
      h('div', {},
        h('p', { class: 'ar-name' }, a.label),
        h('p', { class: 'ar-meta' }, [a.package_name, `בארכיון מ־${formatStamp(a.archived_at)}`, a.archived_by ? `על ידי ${who(a.archived_by) || a.archived_by}` : null].filter(Boolean).join(' · '))),
      h('div', { class: 'ar-acts' },
        h('button', { type: 'button', class: 'btn btn-sm', id: `ar-restore-${a.id}`, 'aria-label': `שחזור: ${a.label}`, onclick: (e) => restore(a, e.currentTarget) }, 'שחזור'),
        mayPurge ? h('button', { type: 'button', class: 'btn btn-sm btn-danger', id: `ar-purge-${a.id}`, 'aria-label': `מחיקה לצמיתות: ${a.label}`, onclick: () => openPurge(a) }, 'מחיקה לצמיתות') : null)))
      : [h('li', { class: 'muted' }, 'אין לקוחות בארכיון.')]);
  }
  async function restore(a, btn) {
    btn.disabled = true;
    try { await restoreClient(a.id); } catch (err) { btn.disabled = false; toast(`השחזור לא נשמר. ${errorText(err)}`); return; }
    archived = archived.filter((x) => x.id !== a.id);
    toast(`${a.label} שוחזר/ה וחזר/ה לכל הרשימות.`);
    draw();
    onChange();
  }

  // The permanent purge (as on owner.html): the name typed again and a tick.
  let purgeFor = null;
  const text = h('input', { class: 'input', id: 'purge-text', autocomplete: 'off', required: true, 'aria-describedby': 'purge-hint' });
  const sure = h('input', { type: 'checkbox', id: 'purge-sure' });
  const err = h('div', { class: 'err', id: 'purge-err', role: 'alert', hidden: true });
  const submit = h('button', { type: 'submit', class: 'btn btn-danger-fill', id: 'purge-submit', disabled: true }, 'מחיקה לצמיתות');
  const nameEl = h('span', { class: 'purge-name', id: 'purge-name' });
  const label = h('label', { for: 'purge-text', id: 'purge-label' }, 'כדי לאשר, הקלידו את שם העסק');
  const ready = () => !!purgeFor && sameName(text.value, purgeFor.label) && sure.checked;
  const sync = () => { submit.disabled = !ready(); };
  text.addEventListener('input', sync);
  sure.addEventListener('change', sync);
  const dlg = h('dialog', { id: 'dlg-purge', 'aria-labelledby': 'purge-h' },
    h('form', { id: 'purge-form', novalidate: true, onsubmit: onPurge },
      h('div', { class: 'dlg-head' }, h('h2', { id: 'purge-h' }, 'מחיקה לצמיתות'), h('button', { type: 'button', class: 'close', 'data-close': true, 'aria-label': 'סגירה' }, '×')),
      h('div', { class: 'dlg-body' },
        h('p', {}, 'המחיקה של ', nameEl, ' סופית ואי אפשר לבטל אותה. יימחקו:'),
        h('ul', { class: 'purge-list' }, ...['הלקוח וכל הפרטים שלו', 'הסימונים בפרוטוקול, ההיסטוריה, המשימות והשאלות', 'ההודעות, ההתראות, האישורים והסקרים',
          'הגישות בכספת והסיסמאות, וקישורי דף המצב', 'רשומות הקבצים (הקבצים עצמם באחסון נמחקים בנפרד)'].map((t) => h('li', {}, t))),
        h('p', {}, 'ההסכם החתום נשאר ברשימת ההצעות. נרשם מי מחק ומתי, עם שם העסק בלבד.'),
        h('div', { class: 'field' }, label, text, h('p', { class: 'hint', id: 'purge-hint' }, 'בדיוק כמו שהוא כתוב כאן.')),
        h('label', { class: 'purge-check' }, sure, ' ', h('span', {}, 'הבנתי שאין דרך לשחזר את הלקוח אחרי המחיקה')),
        err),
      h('div', { class: 'dlg-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', 'data-close': true }, 'ביטול'), submit)));
  if (mayPurge) document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { if (purgeFor) document.getElementById(`ar-purge-${purgeFor.id}`)?.focus(); });
  function openPurge(a) {
    purgeFor = a;
    nameEl.textContent = a.label;
    label.textContent = `כדי לאשר, הקלידו את שם העסק: ${a.label}`;
    text.value = '';
    sure.checked = false;
    err.hidden = true;
    submit.disabled = true;
    dlg.showModal();
    text.focus();
  }
  async function onPurge(e) {
    e.preventDefault();
    if (!ready()) return;
    const a = purgeFor;
    submit.disabled = true;
    try { await purgeClient(a.id, text.value); } catch (ex) {
      err.textContent = `המחיקה לא בוצעה. ${errorText(ex)}`;
      err.hidden = false;
      sync();
      return;
    }
    archived = archived.filter((x) => x.id !== a.id);
    purgeFor = null;
    dlg.close();
    toast(`${a.label} נמחק/ה לצמיתות.`);
    draw();
  }
  return { reload() { archived = null; if (fold.open) draw(); } };
}
