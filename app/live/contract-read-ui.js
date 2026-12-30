// "קריאת חוזה חתום" (the owner, 5.11.2026; docs/ops.md, section 104): a signed contract uploaded by
// hand is read by the contract-ai function, and the uploader sees what was found in one short
// screen: business, company id, contact, package, price, months, signing day. Every field can be
// corrected; nothing is kept until "אישור ושמירה". Then a row goes to public.manual_contracts
// (quotes.html lists it as "נחתם · חוזה ידני") and what is missing in the client is filled in
// (app/contract-read-logic.js clientPatchFromRead). Used by the card (app/client-card.js), also
// right after "לקוח חדש" with a contract (client.html?id=…#read-<file>).
import { supabase } from './supa.js';
import { updateClient } from './protocol-data.js';
import { $, h, toast, errorText } from './protocol-ui.js';
import { PACKAGE_OPTIONS, packageName, dealDeliverables } from './client-open.js';
import { checkReadForm, clientPatchFromRead, keepableRow, LIMITS } from '../contract-read-logic.js';
// Asking contract-ai and adding the row: shared with "הצעות שנשלחו", which reads a new file by itself.
import { askContractRead, insertManualContract } from './contract-read-api.js';

export const MANUAL_COLS = 'id, client_id, file_id, business, company_id, contact_name, phone, email, address, package_id, package_name, monthly_net_agorot, term_months, signed_on, read_by_ai, created_by_email, created_at';

// The confirmed readings of one client: { fileId: row }. Empty when the table is not there yet, or
// for whoever may not see them (row level security answers no rows).
export async function loadManualContracts(clientId) {
  const { data, error } = await supabase.from('manual_contracts').select(MANUAL_COLS).eq('client_id', clientId);
  if (error) return {};
  return Object.fromEntries((data || []).map((r) => [r.file_id, r]));
}

const READ_ERRORS = {
  ai_not_configured: 'החיבור ל־AI עוד לא הוגדר. אפשר למלא את הפרטים ידנית.',
  rate_limited: 'היו הרבה בקשות בדקה האחרונה. אפשר לנסות שוב בעוד דקה, או למלא ידנית.',
  ai_timeout: 'ה־AI לא ענה בזמן. אפשר לנסות שוב, או למלא ידנית.',
  ai_busy: 'ה־AI עמוס כרגע. אפשר לנסות שוב בעוד רגע, או למלא ידנית.',
  read_unsupported: 'את הקובץ הזה ה־AI לא קורא (למשל HEIC). אפשר למלא את הפרטים ידנית.',
  read_too_big: 'הקובץ גדול מדי לקריאה. אפשר למלא את הפרטים ידנית.',
  file_not_found: 'הקובץ לא נמצא. אפשר למלא את הפרטים ידנית.',
  not_allowed: 'אין לך הרשאה לקרוא את החוזה של הלקוח הזה.',
};
const READ_FAILED = 'לא הצלחנו לקרוא את החוזה. אפשר לנסות שוב, או למלא את הפרטים ידנית.';

const field = (id, label, input, hint = null) => h('div', { class: 'field cr-field' },
  h('label', { for: id }, label), input, hint ? h('p', { class: 'hint' }, hint) : null,
  h('p', { class: 'cr-ferr err', id: `${id}-err`, role: 'alert', hidden: true }));
const text = (id, max, extra = {}) => h('input', { class: 'input', id, type: 'text', maxlength: String(max), autocomplete: 'off', ...extra });

function markup() {
  return h('dialog', { id: 'dlg-cread', class: 'dlg-wide cr-dlg', 'aria-labelledby': 'cr-h' },
    h('form', { id: 'cr-form', novalidate: true },
      h('div', { class: 'dlg-head' },
        h('h2', { id: 'cr-h' }, 'מה מצאנו בחוזה'),
        h('button', { type: 'button', class: 'close', 'data-close': true, 'aria-label': 'סגירה' }, '×')),
      h('div', { class: 'dlg-body' },
        h('p', { class: 'cr-state', id: 'cr-state', role: 'status' }),
        h('ul', { class: 'cr-notes', id: 'cr-notes', hidden: true }),
        field('cr-business', 'שם העסק', text('cr-business', LIMITS.business)),
        field('cr-company', 'ח.פ / ע.מ', text('cr-company', 12, { inputmode: 'numeric', dir: 'ltr' })),
        field('cr-contact', 'איש קשר', text('cr-contact', LIMITS.contact)),
        // 25.11.2026 (docs/ops.md, section 153): filled in the client's card where it is empty.
        field('cr-phone', 'טלפון', text('cr-phone', LIMITS.phone, { type: 'tel', inputmode: 'tel', dir: 'ltr', autocomplete: 'off' })),
        field('cr-email', 'מייל', text('cr-email', LIMITS.email, { type: 'email', inputmode: 'email', dir: 'ltr', autocapitalize: 'off', spellcheck: 'false' })),
        field('cr-address', 'כתובת העסק', text('cr-address', LIMITS.address)),
        field('cr-package', 'חבילה', h('select', { class: 'input', id: 'cr-package' },
          h('option', { value: '' }, 'לא ידוע / אחר'),
          ...PACKAGE_OPTIONS.map((p) => h('option', { value: p.id }, p.name)))),
        h('div', { class: 'cr-pair' },
          field('cr-monthly', 'מחיר לחודש, לפני מע״מ (₪)', text('cr-monthly', 9, { inputmode: 'numeric', dir: 'ltr' })),
          field('cr-term', 'חודשים', text('cr-term', 3, { inputmode: 'numeric', dir: 'ltr' }))),
        field('cr-signed', 'תאריך החתימה', h('input', { class: 'input', id: 'cr-signed', type: 'date', dir: 'ltr' })),
        h('p', { class: 'hint', id: 'cr-hint' }, 'זה נקרא אוטומטית מהקובץ ונשמר ב״הצעות שנשלחו״. כדאי לעבור על כל שדה; תיקון נשמר ב״אישור ושמירה״.'),
        h('div', { class: 'err', id: 'cr-err', role: 'alert', hidden: true })),
      h('div', { class: 'dlg-foot' },
        h('button', { type: 'button', class: 'btn btn-ghost', 'data-close': true }, 'סגירה'),
        h('button', { type: 'button', class: 'btn btn-ghost', id: 'cr-again', hidden: true }, 'לקרוא שוב'),
        h('button', { type: 'submit', class: 'btn btn-primary', id: 'cr-submit' }, 'אישור ושמירה'))));
}

const FIELDS = { business: 'cr-business', company_id: 'cr-company', contact_name: 'cr-contact', phone: 'cr-phone', email: 'cr-email', address: 'cr-address', package_id: 'cr-package', monthly_net: 'cr-monthly', term_months: 'cr-term', signed_on: 'cr-signed' };
function setForm(v = {}) {
  $('cr-business').value = v.business || '';
  $('cr-company').value = v.company_id || '';
  $('cr-contact').value = v.contact_name || '';
  $('cr-phone').value = v.phone || '';
  $('cr-email').value = v.email || '';
  $('cr-address').value = v.address || '';
  $('cr-package').value = v.package_id || '';
  $('cr-monthly').value = v.monthly_net ? String(v.monthly_net) : '';
  $('cr-term').value = v.term_months ? String(v.term_months) : '';
  $('cr-signed').value = v.signed_on || '';
}
const formValues = () => Object.fromEntries(Object.entries(FIELDS).map(([k, id]) => [k, $(id).value]));
function showErrors(errors) {
  for (const [k, id] of Object.entries(FIELDS)) {
    const e = $(`${id}-err`);
    const msg = errors[k] || '';
    e.textContent = msg; e.hidden = !msg;
    if (msg) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid');
  }
}

// Reads `file` (a row of public.client_files) of `client` and opens the review. `onSaved(row, client)`
// after a confirmed save; `existing`: a row already kept for that file (a correction: no reading).
export function readSignedContract({ client, file, existing = null, onSaved = () => {} }) {
  if (!document.getElementById('dlg-cread')) document.body.append(markup());
  const dlg = $('dlg-cread');
  const returnTo = document.activeElement;
  let readByAi = false;
  let busy = false;
  const state = (t) => { $('cr-state').textContent = t; };
  const fail = (t) => { $('cr-err').textContent = t; $('cr-err').hidden = !t; };
  showErrors({}); fail(''); setForm({}); $('cr-notes').hidden = true;

  const read = async () => {
    busy = true;
    $('cr-submit').disabled = true; $('cr-again').hidden = true;
    state('קורא את החוזה… זה לוקח כמה שניות.');
    try {
      const { data, code } = await askContractRead(file.id);
      if (!data) {
        state(''); fail(READ_ERRORS[code] || READ_FAILED); $('cr-again').hidden = false;
        setForm({ business: client.business || client.name || '', company_id: client.company_id || '' });
        await keepNow();
        return;
      }
      const r = data?.result || {};
      readByAi = true;
      setForm(r);
      await keepNow();
      const notes = Array.isArray(r.notes) ? r.notes : [];
      const dropped = (Array.isArray(data?.dropped) ? data.dropped : []).map((d) => d.text).filter(Boolean);
      const all = [...notes, ...dropped];
      $('cr-notes').replaceChildren(...all.map((n) => h('li', {}, n)));
      $('cr-notes').hidden = !all.length;
      state(all.length ? 'נקרא מהחוזה. כדאי לבדוק במיוחד:' : 'נקרא מהחוזה. כדאי לעבור על כל שדה לפני השמירה.');
    } catch (err) {
      state(''); fail(errorText(err)); $('cr-again').hidden = false;
    } finally {
      busy = false;
      $('cr-submit').disabled = false;
    }
  };

  // The owner, 9.11.2026: "a contract uploaded by hand shows at once in הצעות שנשלחו". What was read
  // is kept right away (a field that does not pass the checks is left empty, the business falls back
  // to the client's name); the dialog stays open to check and correct, as a correction of that row.
  const keepNow = async () => {
    if (existing) return;
    const row = keepableRow(formValues(), client.business || client.name);
    if (!row) return;
    try {
      // Kept a moment before by someone else ("הצעות שנשלחו" reads a new file by itself): that row
      // is shown, and this review corrects it.
      const { row: saved, already } = await insertManualContract({ clientId: client.id, fileId: file.id, row, readByAi });
      existing = saved;
      if (already) setForm({ ...saved, monthly_net: saved.monthly_net_agorot ? saved.monthly_net_agorot / 100 : null });
      $('cr-hint').textContent = 'נשמר ב״הצעות שנשלחו״. כדאי לעבור על כל שדה; תיקון נשמר ב״אישור ושמירה״.';
      onSaved(saved, client);
    } catch (err) {
      fail(`עוד לא נשמר ב״הצעות שנשלחו״: ${errorText(err)}. ״אישור ושמירה״ ינסה שוב.`);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const c = checkReadForm(formValues());
    showErrors(c.errors);
    if (!c.ok) { fail('יש שדות לתקן.'); $(FIELDS[Object.keys(c.errors)[0]])?.focus(); return; }
    fail('');
    busy = true;
    $('cr-submit').disabled = true;
    $('cr-submit').textContent = 'שומר…';
    try {
      const row = { ...c.row, package_name: c.row.package_id ? packageName(c.row.package_id) : null, read_by_ai: readByAi || !!existing?.read_by_ai };
      const update = async (id) => {
        const { data, error } = await supabase.from('manual_contracts').update(row).eq('id', id).select().single();
        if (error) throw error;
        return data;
      };
      // A file with no row yet gets one; when someone else kept it a moment before, this corrects theirs.
      let saved;
      if (existing) saved = await update(existing.id);
      else {
        const kept = await insertManualContract({ clientId: client.id, fileId: file.id, row: c.row, readByAi });
        saved = kept.already ? await update(kept.row.id) : kept.row;
      }
      const patch = clientPatchFromRead(c.row, client, { packageName, dealDeliverables });
      let next = client;
      if (Object.keys(patch).length) {
        try {
          next = await updateClient(client.id, patch);
        } catch (err) {
          toast(`החוזה נשמר, אבל פרטי הלקוח לא עודכנו: ${errorText(err)}`);
        }
      }
      dlg.close();
      toast(existing ? 'פרטי החוזה עודכנו.' : 'החוזה נשמר. הוא מופיע ב״הצעות שנשלחו״ כחוזה ידני.');
      onSaved(saved, next);
    } catch (err) {
      fail(`לא נשמר: ${errorText(err)}`);
    } finally {
      busy = false;
      $('cr-submit').disabled = false;
      $('cr-submit').textContent = 'אישור ושמירה';
    }
  };

  const form = $('cr-form');
  form.onsubmit = save;
  $('cr-again').onclick = () => { fail(''); read(); };
  dlg.onclick = (e) => { if (e.target.closest('[data-close]')) dlg.close(); };
  dlg.oncancel = (e) => { if (busy) e.preventDefault(); };
  dlg.onclose = () => { if (returnTo?.isConnected) returnTo.focus(); };
  dlg.showModal();
  if (existing) {
    setForm({ ...existing, monthly_net: existing.monthly_net_agorot ? existing.monthly_net_agorot / 100 : null });
    state('הפרטים שנשמרו מהחוזה. אפשר לתקן.');
    $('cr-business').focus();
  } else {
    read().then(() => $('cr-business').focus());
  }
}
