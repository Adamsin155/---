// generated — edit app/ instead. Source: app/side-doc.js. Regenerate: node scripts/sync-functions.mjs
// "נספח להסכם" and "הסכם סיום התקשרות" (the owner, 6.12.2026; docs/ops.md, section 158): the two
// documents Ofir made in the old system next to the contracts (4 addenda and 3 terminations in five
// weeks: a refund and its return, five more videos with Natali, an end with no more payments). Made
// from the client's card or from Claude, worded by "הכנה עם AI" from the office's own words, signed by
// the client on the same page and in the same way as a contract (q.html#d=…). They live in their own
// table (public.client_docs, supabase/migrations/20261229100000_client_docs.sql): a signed one never
// opens a client, counts as income or asks for a signature reminder, as a contract does.
//
// The model (stored, frozen at creation, hashed):
//   { version: 1, kind, docTitle, number?, createdAt?, provider, client: { name, company, companyId, address },
//     parent: { number, signedAt } | null, recitals: [text], clauses: [{ title, items: [text] }] }
// Money may be written here (a refund, what was paid): nothing in these documents is computed.
// Pure: no DOM except renderSideDoc (which builds elements with app/quote-doc.js h()).
import { h, formatDate } from './quote-doc.js';
import { PROVIDER } from './legal.js';

export const SIDE_KINDS = {
  addendum: { id: 'addendum', name: 'נספח להסכם ההתקשרות', short: 'נספח', consentWord: 'הנספח להסכם' },
  termination: { id: 'termination', name: 'הסכם סיום התקשרות', short: 'הסכם סיום', consentWord: 'הסכם סיום ההתקשרות' },
};
export const SIDE_LIMITS = { recitals: 8, clauses: 14, items: 12, line: 700, title: 120, total: 12000 };

const BIDI = /[‎‏‪-‮⁦-⁩]/g;
const BAD = /[<>`\u0000-\u0009\u000b-\u001f\u007f]/;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const cleanLine = (v) => String(v ?? '').replace(BIDI, '').replace(/\s+/g, ' ').trim();

// The words of a document from the office or from the model: { recitals, clauses } cleaned, with the list
// of problems (empty: it can be made). Never throws.
export function checkSideWords(raw) {
  const r = isObject(raw) ? raw : {};
  const problems = [];
  const line = (v, max, where) => {
    const t = cleanLine(v);
    if (typeof v !== 'string' && v !== undefined && v !== null) { problems.push(`${where}: לא טקסט`); return ''; }
    if (BAD.test(String(v ?? ''))) { problems.push(`${where}: תווים שאסור`); return ''; }
    if (t.length > max) { problems.push(`${where}: ארוך מ־${max} תווים`); return t.slice(0, max); }
    return t;
  };
  const recitals = (Array.isArray(r.recitals) ? r.recitals : []).map((x, i) => line(x, SIDE_LIMITS.line, `מבוא ${i + 1}`)).filter(Boolean);
  if (recitals.length > SIDE_LIMITS.recitals) problems.push(`יותר מ־${SIDE_LIMITS.recitals} שורות מבוא`);
  const clauses = (Array.isArray(r.clauses) ? r.clauses : []).map((c, i) => ({
    title: line(isObject(c) ? c.title : '', SIDE_LIMITS.title, `כותרת סעיף ${i + 1}`),
    items: (isObject(c) && Array.isArray(c.items) ? c.items : []).map((x, j) => line(x, SIDE_LIMITS.line, `סעיף ${i + 1}.${j + 1}`)).filter(Boolean),
  })).filter((c) => c.title || c.items.length);
  if (!clauses.length) problems.push('אין אף סעיף');
  if (clauses.length > SIDE_LIMITS.clauses) problems.push(`יותר מ־${SIDE_LIMITS.clauses} סעיפים`);
  clauses.forEach((c, i) => {
    if (!c.title) problems.push(`לסעיף ${i + 1} אין כותרת`);
    if (!c.items.length) problems.push(`בסעיף ${i + 1} אין שורות`);
    if (c.items.length > SIDE_LIMITS.items) problems.push(`בסעיף ${i + 1} יותר מ־${SIDE_LIMITS.items} שורות`);
  });
  const total = [...recitals, ...clauses.flatMap((c) => [c.title, ...c.items])].join('').length;
  if (total > SIDE_LIMITS.total) problems.push(`המסמך ארוך מ־${SIDE_LIMITS.total} תווים`);
  return { recitals: recitals.slice(0, SIDE_LIMITS.recitals), clauses: clauses.slice(0, SIDE_LIMITS.clauses), problems };
}

// The words as one text the office edits by hand (a phone's keyboard, no table of fields):
//   מבוא:
//   הואיל ו…
//   1. כותרת
//   שורה
//   שורה
// and back. A line "N. …" starts a clause; lines before the first clause are the recitals.
export function wordsToText({ recitals = [], clauses = [] } = {}) {
  return [
    ...(recitals.length ? ['מבוא:', ...recitals, ''] : []),
    ...clauses.flatMap((c, i) => [`${i + 1}. ${c.title}`, ...c.items, '']),
  ].join('\n').trim();
}
export function textToWords(text) {
  const recitals = [];
  const clauses = [];
  for (const raw of String(text ?? '').split('\n')) {
    const l = cleanLine(raw);
    if (!l || /^מבוא:?$/.test(l)) continue;
    const head = /^(\d{1,2})[.)]\s+(.+)$/.exec(l);
    // "1.2 שורה" is a line of a clause (its number is drawn by the document), not a new clause.
    if (head && !/^\d{1,2}\.\d/.test(l)) { clauses.push({ title: head[2], items: [] }); continue; }
    const item = l.replace(/^\d{1,2}\.\d{1,2}\s+/, '');
    if (clauses.length) clauses.at(-1).items.push(item); else recitals.push(item);
  }
  return { recitals, clauses };
}

// The client as the document names it, from the client's card (the business's name for the invoice first).
export function sideClient(card = {}) {
  return {
    name: cleanLine(card.name),
    company: cleanLine(card.invoice_name || card.business),
    companyId: cleanLine(card.company_id),
    address: cleanLine(card.address),
  };
}

// The model to store. `parent`: the signed contract it belongs to ({ number, signedAt }) or null.
export function sideDocModel({ kind, client, parent = null, words }) {
  const k = SIDE_KINDS[kind];
  if (!k) throw new Error('unknown kind');
  const w = checkSideWords(words);
  return {
    version: 1,
    kind: k.id,
    docTitle: k.name,
    provider: PROVIDER,
    client: sideClient(client),
    parent: parent && parent.number ? { number: cleanLine(parent.number), signedAt: parent.signedAt || null } : null,
    recitals: w.recitals,
    clauses: w.clauses,
  };
}

// The first recital every document opens with (the old system's words), when the office wrote none.
export function openingRecital(model) {
  const p = model.parent;
  return p
    ? `הואיל ובין הצדדים נחתם הסכם התקשרות מספר ${p.number}${p.signedAt ? ` מיום ${formatDate(p.signedAt)}` : ''} (להלן: "ההסכם");`
    : 'הואיל ובין הצדדים קיים הסכם התקשרות למתן שירותי שיווק דיגיטלי והפקת תוכן (להלן: "ההסכם");';
}

// meta: { number, createdAt, docHash, signOnline, signature: { name, signedAt, png, hash, consent } }
export function renderSideDoc(model, meta = {}) {
  const provider = model.provider || PROVIDER;
  const c = model.client || {};
  const number = meta.number || model.number;
  const recitals = model.recitals?.length ? model.recitals : [openingRecital(model)];
  const head = h('header', { class: 'qd-top' },
    h('div', { class: 'qd-titles' },
      h('span', { class: 'qd-type' }, 'מסמך לחתימה'),
      h('h1', {}, model.docTitle),
      h('div', { class: 'qd-meta' },
        h('span', {}, 'מס׳ ', h('b', { class: 'num', dir: 'ltr' }, number || 'טיוטה')),
        h('span', {}, formatDate(meta.createdAt || model.createdAt)),
        model.parent ? h('span', {}, 'להסכם מס׳ ', h('b', { class: 'num', dir: 'ltr' }, model.parent.number)) : null,
      ),
    ),
    h('img', { class: 'qd-logo', src: meta.logoSrc || 'app/assets/logo.png', alt: 'astrateg' }),
  );
  const party = (label, lines) => h('div', { class: 'qd-party' }, h('div', { class: 'qd-label' }, label), lines.filter(Boolean));
  const parties = h('section', { class: 'qd-parties' },
    party('בין', [
      h('div', { class: 'qd-party-name' }, provider.name),
      h('div', {}, 'ח.פ ', h('span', { class: 'num', dir: 'ltr' }, provider.companyId)),
      h('div', {}, (provider.addresses || []).join(' · ')),
    ]),
    party('לבין', [
      h('div', { class: 'qd-party-name qd-client' }, c.company || c.name || '—'),
      c.company && c.name ? h('div', {}, c.name) : null,
      c.companyId ? h('div', {}, 'ח.פ / ת.ז ', h('span', { class: 'num', dir: 'ltr' }, c.companyId)) : null,
      c.address ? h('div', { dir: 'auto' }, c.address) : null,
    ]),
  );
  const intro = h('section', { class: 'qd-section qd-words' },
    h('ul', { class: 'qd-recitals' }, recitals.map((r) => h('li', {}, r))),
    h('p', { class: 'qd-words-p' }, 'לפיכך הוסכם, הותנה והוצהר בין הצדדים כדלקמן:'),
  );
  const clauses = h('section', { class: 'qd-section qd-legal' },
    h('ol', { class: 'qd-clauses' }, model.clauses.map((sec, i) => h('li', {},
      h('h3', {}, h('span', { class: 'num qd-cl-h' }, `${i + 1}.`), sec.title),
      h('ol', {}, sec.items.map((item, j) => h('li', {}, h('span', { class: 'qd-cl-n num' }, `${i + 1}.${j + 1}`), h('span', {}, item)))),
    ))),
  );
  const sig = meta.signature;
  const clientSign = sig
    ? h('div', { class: 'qd-sign-box is-signed' },
      h('div', { class: 'qd-label' }, 'הלקוח'),
      h('div', { class: 'qd-strong' }, sig.name),
      h('img', { src: sig.png, alt: `חתימה של ${sig.name}` }),
      h('div', { class: 'qd-muted' }, `נחתם ב־${formatDate(sig.signedAt, true)}`),
      sig.consent ? h('p', { class: 'qd-consent' }, `החותם אישר: ״${sig.consent}״`) : null)
    : h('div', { class: 'qd-sign-box' },
      h('div', { class: 'qd-label' }, 'הלקוח'),
      meta.signOnline ? h('p', { class: 'qd-muted' }, 'החתימה מתבצעת אונליין, בטופס שבהמשך העמוד.')
        : [h('div', { class: 'qd-line' }), h('div', { class: 'qd-muted' }, 'שם, חתימה ותאריך')]);
  const signature = h('section', { class: 'qd-section qd-sign' },
    h('div', { class: 'qd-sec-head' }, h('h2', {}, 'ולראיה באו הצדדים על החתום')),
    h('div', { class: 'qd-sign-grid' },
      clientSign,
      h('div', { class: 'qd-sign-box' },
        h('div', { class: 'qd-label' }, 'הספק'),
        h('div', { class: 'qd-strong' }, provider.name),
        h('div', { class: 'qd-muted' }, 'ח.פ ', h('span', { class: 'num', dir: 'ltr' }, provider.companyId))),
    ),
  );
  const foot = h('footer', { class: 'qd-foot' },
    h('span', {}, `${provider.name} · ${provider.email}`),
    h('span', { class: 'qd-hashes' },
      meta.docHash ? h('span', { class: 'num', dir: 'ltr', title: 'טביעת המסמך (SHA-256)' }, `DOC ${meta.docHash.slice(0, 12)}`) : null,
      sig?.hash ? h('span', { class: 'num', dir: 'ltr', title: 'טביעת החתימה (SHA-256)' }, `SIG ${sig.hash.slice(0, 12)}`) : null),
  );
  return h('article', { class: 'qd qd--agreement qd-side', dir: 'rtl', lang: 'he' }, head, parties, intro, clauses, signature, foot);
}

// The WhatsApp words that go with the link.
export function sideShareText(model, url) {
  const who = model.client?.name || model.client?.company || '';
  return `${who ? `היי ${who}, ` : ''}מצורף ${model.docTitle} מאסטרטג לעיון ולחתימה:\n${url}`;
}

/* ── "הכנה עם AI" for a נספח or a הסכם סיום (the contract-ai function, mode 'doc') ──
   The office writes what was agreed in its own words; the model writes the document's recitals and
   clauses in the style of the old system's documents. Nothing is computed: sums are written as given. */
export const SIDE_AI_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['recitals', 'clauses', 'questions'],
  properties: {
    recitals: { type: 'array', items: { type: 'string' } },
    clauses: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'items'], properties: { title: { type: 'string' }, items: { type: 'array', items: { type: 'string' } } } } },
    questions: { type: 'array', items: { type: 'string' } },
  },
};
export const SIDE_AI_PROMPT = `You write a short Hebrew legal document for Astrateg Technologies Ltd. (אסטרטג טכנולוגיות בע״מ), an Israeli social media agency, from what the office agreed with a client, written in free Hebrew (often a WhatsApp thread).
The document is either an addendum to the client's signed engagement agreement ("נספח להסכם ההתקשרות") or an agreement ending the engagement ("הסכם סיום התקשרות").
Write in formal, clear Israeli contract Hebrew, as the office's own documents read:
- recitals: 1 to 4 lines, each starting "הואיל ו…" and ending with ";". The first one names the signed engagement agreement (its number and date when given: 'הואיל ובין הצדדים נחתם הסכם התקשרות מספר AST-2026-0147 מיום 1.8.2026 (להלן: "ההסכם");'). The others say what the parties wish now.
- clauses: numbered by the system (do not number them yourself), each { title, items }, every item one full sentence. Write exactly what was agreed: dates, sums ("3,800 ₪ + מע״מ כחוק"), who pays whom, how and when. Never add a sum, a date or a duty that was not written.
- An addendum usually has: what changes or is added, its terms (payment, dates), and a last clause "כללי" (except for what is said here, all the terms of the agreement stay in force; in a contradiction, this addendum prevails).
- A termination usually has: "סיום ההתקשרות" (the end date; from then Astrateg owes no service), "התשלומים" (what was paid and what is or is not owed, as written), "זכויות בתכנים" (as the agreement says since 9.12.2026: the rights to use the contents Astrateg made end with the end of the agreement, after 12 months, for paid and for organic posting alike, and they are for the social networks only), "ויתור על טענות" (the client has no claims), "איסור פגיעה בשם הטוב", and "כללי" (given beyond the letter of the law, no precedent; this agreement exhausts the matter). Include only the ones that fit what was agreed, and anything else that was.
- Never write the client's phone, email or id: the document's parties are filled by the system.
- questions: at most 2 short Hebrew questions, only when something needed is truly missing (for example a sum with no date); otherwise [].
Answer with the JSON only.`;
const KIND_WORDS = { addendum: 'נספח להסכם ההתקשרות', termination: 'הסכם סיום התקשרות' };
// The user's message: the kind, what the system knows of the contract, and the office's words.
export function sideUserMessage(kind, text, context = {}) {
  const facts = [
    `Document: ${KIND_WORDS[kind] || KIND_WORDS.addendum}`,
    context.business ? `Client's business: ${cleanLine(context.business).slice(0, 120)}` : null,
    context.parentNumber ? `Signed agreement: ${cleanLine(context.parentNumber).slice(0, 30)}${context.parentDate ? ` of ${cleanLine(context.parentDate).slice(0, 20)}` : ''}` : null,
    context.package ? `Its package: ${cleanLine(context.package).slice(0, 160)}` : null,
  ].filter(Boolean).join('\n');
  return `${facts}\n\nWhat was agreed (the office's words):\n<<<\n${String(text ?? '').trim()}\n>>>`;
}
// The model's answer, checked: { words: { recitals, clauses }, questions, problems }.
export function validateSideAi(raw) {
  const r = isObject(raw) ? raw : {};
  const w = checkSideWords({ recitals: r.recitals, clauses: r.clauses });
  const questions = (Array.isArray(r.questions) ? r.questions : []).map((q) => cleanLine(q).slice(0, 300)).filter(Boolean).slice(0, 2);
  return { words: { recitals: w.recitals, clauses: w.clauses }, questions, problems: w.problems };
}
