// "נספח או הסכם סיום" in the client's card (the owner, 6.12.2026; docs/ops.md, section 158; app/side-doc.js):
// the office chooses the kind, writes what was agreed in its own words, "ניסוח עם AI" writes the document
// (the contract-ai function, mode 'doc'), the words can be changed by hand in one box, the preview shows the
// document as the client will see it, and "יצירת קישור לחתימה" makes it (public.create_client_doc) with a
// link to copy or to send on WhatsApp. The card lists the documents made, with their state.
import { supabase } from './supa.js';
import { h, whatsappLink } from '../quote-doc.js';
import { SIDE_KINDS, sideDocModel, checkSideWords, wordsToText, textToWords, renderSideDoc, sideShareText } from '../side-doc.js';
import { AI_TEXT_MAX } from '../contract-ai-logic.js';

export const sideLink = (token) => `${new URL('q.html', window.location.href).href}#d=${encodeURIComponent(token)}`;

// The documents of one client, newest first (the office reads them; RLS).
export async function loadSideDocs(clientId) {
  const { data, error } = await supabase.from('client_docs')
    .select('id, kind, number, status, token, created_at, signed_at, signer_name')
    .eq('client_id', clientId).neq('status', 'cancelled').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

// One row of the card's "החוזה החתום" list.
export function sideDocRow(d, { onCancel, formatDay }) {
  const k = SIDE_KINDS[d.kind] || SIDE_KINDS.addendum;
  return h('li', { class: 'cd-row', id: `cd-side-${d.id}` },
    h('span', { class: 'cd-k' }, k.short),
    h('span', { class: 'cd-v' }, h('bdi', { class: 'num', dir: 'ltr' }, d.number),
      d.status === 'signed' ? ` · נחתם ${formatDay(d.signed_at)}` : ' · ממתין לחתימה'),
    h('a', { class: 'btn btn-sm cd-get', href: sideLink(d.token), target: '_blank', rel: 'noopener', 'aria-label': `פתיחת ה${k.short} ${d.number}` }, 'פתיחה'),
    d.status === 'sent' && onCancel ? h('button', { type: 'button', class: 'btn-text cd-fix', id: `cd-side-cancel-${d.id}`, onclick: () => onCancel(d) }, 'ביטול') : null);
}

const ERRORS = {
  text_too_long: `הטקסט ארוך מדי: עד ${AI_TEXT_MAX} תווים.`,
  ai_not_configured: 'הניסוח עם AI לא מוגדר כרגע. אפשר לכתוב את הנוסח ביד.',
  ai_busy: 'יותר מדי בקשות בדקה. נסו שוב בעוד רגע.',
  ai_timeout: 'הניסוח לקח יותר מדי זמן. נסו שוב.',
};

// The dialog. client: the card's row; quote: the signed agreement it was opened from (or null);
// toast(text); onMade(): the card reads its documents again.
export function openSideDoc({ client, quote, toast, onMade }) {
  let kind = 'addendum';
  let made = null;
  const dlg = h('dialog', { id: 'dlg-side', class: 'dlg-wide', 'aria-labelledby': 'side-h' });
  const err = h('div', { class: 'err', id: 'side-err', role: 'alert', hidden: true });
  const say = (t) => { err.textContent = t; err.hidden = !t; };
  const radio = (id, label) => h('label', { class: 'side-kind' },
    h('input', { type: 'radio', name: 'side-kind', id: `side-${id}`, value: id, checked: id === kind, onchange: () => { kind = id; } }), h('span', {}, label));
  const agreed = h('textarea', { class: 'input', id: 'side-agreed', rows: 4, maxlength: AI_TEXT_MAX,
    placeholder: 'למשל: אסטרטג מחזירה ללקוח 3,800 + מע״מ ב־9.1.2027 בהעברה, והלקוח מחזיר את הסכום עד סוף ההתקשרות' });
  const goAi = h('button', { type: 'button', class: 'btn', id: 'side-ai' }, 'ניסוח עם AI');
  const asked = h('ul', { class: 'side-asked', id: 'side-asked', hidden: true });
  const words = h('textarea', { class: 'input side-words', id: 'side-words', rows: 12, dir: 'rtl',
    placeholder: 'מבוא:\nהואיל ו…\n\n1. כותרת הסעיף\nשורה\nשורה' });
  const preview = h('div', { class: 'side-preview', id: 'side-preview', hidden: true });
  const goPreview = h('button', { type: 'button', class: 'btn btn-ghost', id: 'side-show' }, 'תצוגה מקדימה');
  const goMake = h('button', { type: 'submit', class: 'btn btn-primary', id: 'side-make' }, 'יצירת קישור לחתימה');
  const done = h('div', { class: 'side-done', id: 'side-done', hidden: true });

  const parent = quote?.number ? { number: quote.number, signedAt: quote.signed_at || null } : null;
  const modelNow = () => sideDocModel({ kind, client, parent, words: textToWords(words.value) });

  goAi.addEventListener('click', async () => {
    say('');
    const text = agreed.value.trim();
    if (!text) { say('כתבו קודם מה סוכם עם הלקוח.'); agreed.focus(); return; }
    goAi.disabled = true;
    goAi.textContent = 'מנסח…';
    try {
      const { data, error } = await supabase.functions.invoke('contract-ai', { body: {
        mode: 'doc', kind, text,
        context: { business: client.business || client.name || '', parentNumber: parent?.number || '', parentDate: parent?.signedAt ? new Date(parent.signedAt).toLocaleDateString('he-IL') : '', package: client.package_name || '' },
      } });
      if (error) {
        let code = '';
        try { code = (await error.context?.json?.())?.error || ''; } catch { /* no body */ }
        throw new Error(code || 'failed');
      }
      words.value = wordsToText(data.words);
      asked.replaceChildren(...(data.questions || []).map((q) => h('li', {}, q)));
      asked.hidden = !(data.questions || []).length;
      words.focus();
    } catch (e) {
      say(ERRORS[e.message] || 'הניסוח לא הצליח. נסו שוב, או כתבו את הנוסח ביד.');
    } finally {
      goAi.disabled = false;
      goAi.textContent = 'ניסוח עם AI';
    }
  });

  goPreview.addEventListener('click', () => {
    say('');
    const w = checkSideWords(textToWords(words.value));
    if (w.problems.length) { say(w.problems.join(' · ')); words.focus(); return; }
    preview.replaceChildren(renderSideDoc(modelNow(), {}));
    preview.hidden = false;
    preview.scrollIntoView({ block: 'start' });
  });

  const form = h('form', { novalidate: true },
    h('div', { class: 'dlg-head' }, h('h2', { id: 'side-h' }, 'נספח או הסכם סיום'),
      h('button', { type: 'button', class: 'close', 'data-close': '', 'aria-label': 'סגירה' }, '×')),
    h('div', { class: 'dlg-body' },
      h('fieldset', { class: 'side-kinds' }, h('legend', {}, 'מה מכינים?'), radio('addendum', 'נספח להסכם'), radio('termination', 'הסכם סיום התקשרות')),
      h('p', { class: 'hint', id: 'side-parent' }, parent ? `להסכם מס׳ ${parent.number}. פרטי הלקוח נלקחים מהכרטיס.` : 'פרטי הלקוח נלקחים מהכרטיס.'),
      h('div', { class: 'field' }, h('label', { for: 'side-agreed' }, 'מה סוכם עם הלקוח (במילים שלכם)'), agreed),
      h('div', { class: 'side-ai-row' }, goAi, h('span', { class: 'hint' }, 'ה־AI כותב מבוא וסעיפים. אפשר לשנות כל שורה.')),
      asked,
      h('div', { class: 'field' }, h('label', { for: 'side-words' }, 'נוסח המסמך'), words,
        h('small', { class: 'hint' }, 'שורה שמתחילה במספר ונקודה (״2. התשלומים״) פותחת סעיף. השורות שאחריה הן הסעיף. השורות שלפני הסעיף הראשון הן המבוא.')),
      preview, err, done),
    h('div', { class: 'dlg-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', 'data-close': '' }, 'סגירה'), goPreview, goMake));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (made) return;
    say('');
    const w = checkSideWords(textToWords(words.value));
    if (w.problems.length) { say(w.problems.join(' · ')); words.focus(); return; }
    goMake.disabled = true;
    goMake.textContent = 'יוצר…';
    try {
      const model = modelNow();
      const { data, error } = await supabase.rpc('create_client_doc', { p_client: client.id, p_kind: kind, p_parent: quote?.id || null, p_model: model });
      if (error) throw error;
      made = data;
      const url = sideLink(data.token);
      const share = sideShareText({ ...model, client: { ...model.client, name: client.name } }, url);
      done.replaceChildren(
        h('p', { class: 'side-ok' }, `נוצר ${SIDE_KINDS[kind].short} מס׳ `, h('bdi', { class: 'num', dir: 'ltr' }, data.number), '. שלחו ללקוח את הקישור לחתימה:'),
        h('input', { class: 'input', id: 'side-url', readonly: true, dir: 'ltr', value: url }),
        h('div', { class: 'side-share' },
          h('button', { type: 'button', class: 'btn', id: 'side-copy', onclick: async () => {
            try { await navigator.clipboard.writeText(url); toast('הקישור הועתק'); } catch { document.getElementById('side-url').select(); }
          } }, 'העתקת הקישור'),
          h('a', { class: 'btn btn-primary', id: 'side-wa', href: whatsappLink(client.phone || '', share), target: '_blank', rel: 'noopener' }, 'שליחה בוואטסאפ')));
      done.hidden = false;
      // The draft's preview says "טיוטה": the document made is the link.
      preview.hidden = true;
      goMake.hidden = true;
      goPreview.hidden = true;
      done.scrollIntoView({ block: 'center' });
      onMade?.();
    } catch (er) {
      say(/not staff/.test(String(er?.message)) ? 'רק המשרד מכין נספחים והסכמי סיום.' : 'המסמך לא נוצר. בדקו את החיבור ונסו שוב.');
    } finally {
      goMake.disabled = false;
      goMake.textContent = 'יצירת קישור לחתימה';
    }
  });

  dlg.append(form);
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); document.getElementById('cd-side-add')?.focus(); });
  document.body.append(dlg);
  dlg.showModal();
  agreed.focus();
  return dlg;
}

// "ביטול" of a document not signed yet.
export async function cancelSideDoc(id) {
  const { data, error } = await supabase.rpc('cancel_client_doc', { p_id: id });
  if (error) throw error;
  return data === true;
}
