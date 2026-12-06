// generated — edit app/ instead. Source: app/quote-doc.js. Regenerate: node scripts/sync-functions.mjs
// Renders the client-facing quote document from a quote model.
// All user-provided text goes through text nodes, never innerHTML.

import { formatILS, termsText } from './pricing.js';
import { validityWords } from './catalog.js';

// An address that may go into an attribute the browser follows or loads. A stored
// value (a client's link, a notification's page) must never run as script: anything
// with a scheme outside this list (javascript:, vbscript:, data: in a link…) is left
// out, and the element is built without the attribute. A relative address has no
// scheme and passes. Browsers ignore control characters and spaces inside a scheme
// ("java\tscript:"), so they are taken out before looking.
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);
const URL_SCHEMES = new Set(['http', 'https', 'mailto', 'tel', 'sms', 'blob', 'webcal', 'whatsapp']);
export function safeUrlAttr(name, value) {
  const s = String(value ?? '').replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]+/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s)?.[1].toLowerCase();
  if (!scheme || URL_SCHEMES.has(scheme)) return true;
  // A picture or a video made in the page itself (the signature, a preview).
  return scheme === 'data' && (name === 'src' || name === 'poster') && /^data:(image\/(png|jpeg|gif|webp)|video\/(mp4|webm))[;,]/i.test(s);
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (URL_ATTRS.has(k) && !safeUrlAttr(k, v)) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const dateFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('he-IL', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export function formatDate(value, withTime = false) {
  const d = value ? new Date(value) : new Date();
  return (withTime ? dateTimeFmt : dateFmt).format(d);
}

// WhatsApp link, straight to the client's chat when the phone number is usable.
export function whatsappLink(phone, text) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  const to = d.length >= 11 && d.length <= 15 ? d : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

const money = (agorot) => h('span', { class: 'num', dir: 'ltr' }, formatILS(agorot));

// Provider details for documents saved before they were stored in the model.
const PROVIDER_FALLBACK = {
  name: 'אסטרטג טכנולוגיות בע״מ', companyId: '514729938',
  addresses: ['הבונים 5, רמת גן', 'האורזים 23, נתניה'], email: 'info@astrateg.com',
};

function party(label, lines) {
  return h('div', { class: 'qd-party' },
    h('div', { class: 'qd-label' }, label),
    lines.filter(Boolean),
  );
}

function sectionHead(title, aside, edit = null) {
  return h('div', { class: 'qd-sec-head' }, h('h2', {}, title), aside ? h('span', { class: 'qd-aside' }, aside) : null, edit);
}

// meta: { number, createdAt, validUntil, docHash, logoSrc, signOnline,
//         signature: { name, signedAt, png, hash, consent } }
export function renderQuoteDoc(model, meta = {}) {
  // The builder's preview only (meta.onEdit, 17.11.2026): an "עריכה" button at each part of the words. The
  // document itself (the client's page, the PDF, the file) never has one.
  const edit = (part) => (typeof meta.onEdit === 'function'
    ? h('button', { type: 'button', class: 'qd-edit', 'data-part': part, onclick: () => meta.onEdit(part) }, 'עריכה') : null);
  const t = model.totals;
  const c = model.client;
  const pkg = model.package;
  const number = meta.number || model.number;
  const createdAt = meta.createdAt || model.createdAt;
  const title = model.docTitle || 'הצעת מחיר';
  const isAgreement = model.docType === 'agreement';
  const provider = model.provider || PROVIDER_FALLBACK;
  const validUntil = meta.validUntil || model.validUntil;
  const validity = validUntil
    ? `${isAgreement ? 'לחתימה עד' : 'בתוקף עד'} ${formatDate(validUntil, true)}`
    : model.validHours ? `${isAgreement ? 'לחתימה בתוך' : 'בתוקף'} ${validityWords(model.validHours)} מההפקה` : null;

  const header = h('header', { class: 'qd-top' },
    h('div', { class: 'qd-titles' },
      h('span', { class: 'qd-type' }, isAgreement ? 'מסמך לחתימה' : 'לעיון'),
      h('h1', {}, title),
      h('div', { class: 'qd-meta' },
        h('span', {}, 'מס׳ ', h('b', { class: 'num', dir: 'ltr' }, number || 'טיוטה')),
        h('span', {}, formatDate(createdAt)),
        h('span', {}, `${model.termMonths} חודשים`),
        validity ? h('span', { class: 'qd-valid' }, validity) : null,
      ),
    ),
    h('img', { class: 'qd-logo', src: meta.logoSrc || 'app/assets/logo.png', alt: 'astrateg' }),
  );

  const parties = h('section', { class: 'qd-parties' },
    party('מאת', [
      h('div', { class: 'qd-party-name' }, provider.name),
      h('div', {}, 'ח.פ ', h('span', { class: 'num', dir: 'ltr' }, provider.companyId)),
      h('div', {}, provider.addresses.join(' · ')),
      h('div', { dir: 'ltr', class: 'qd-ltr' }, provider.email),
    ]),
    // A price offer may go without the client's details (29.10.2026): then there is no "לכבוד".
    (c.name || c.company || c.companyId || c.address || c.phone || c.email) ? party('לכבוד', [
      h('div', { class: 'qd-party-name qd-client' }, c.name || c.company || '—'),
      // Only the business (the owner, 18.11.2026): its name once, not twice.
      c.company && c.name ? h('div', {}, c.company) : null,
      c.companyId ? h('div', {}, 'ח.פ ', h('span', { class: 'num', dir: 'ltr' }, c.companyId)) : null,
      c.address ? h('div', { dir: 'auto' }, c.address) : null,
      c.phone ? h('div', { dir: 'ltr', class: 'qd-ltr num' }, c.phone) : null,
      c.email ? h('div', { dir: 'ltr', class: 'qd-ltr' }, c.email) : null,
    ]) : null,
  );

  const stat = (label, value, sub, cls = '') => h('div', { class: `qd-stat ${cls}` },
    h('div', { class: 'qd-stat-label' }, label), h('div', { class: 'qd-stat-value' }, money(value)),
    sub ? h('div', { class: 'qd-stat-sub' }, sub) : null);
  // One-time charges (6.12.2026): the whole price paid once, or next to the monthly one.
  const once = model.onceLines || [];
  const onlyOnce = !!t.onceNet && !(t.monthlyNet > 0);
  const hero = h('section', { class: 'qd-hero' },
    onlyOnce ? stat('תשלום חד פעמי', t.onceNet, '+ מע״מ', 'is-main') : stat('לחודש', t.monthlyNet, '+ מע״מ', 'is-main'),
    onlyOnce ? stat('חד פעמי כולל מע״מ', t.onceGross, `מע״מ ${model.vatRate}%`)
      : t.onceNet ? stat('ועוד חד פעמי', t.onceNet, '+ מע״מ')
        : stat('לחודש כולל מע״מ', t.monthlyGross, `מע״מ ${model.vatRate}%`),
    stat(`סה״כ ל־${model.termMonths} חודשים`, t.termGross, 'כולל מע״מ'),
  );

  const counted = pkg.includes.filter((i) => i.qty !== null);
  // The package's numbers: written by hand (model.tiles, custom.text, 17.11.2026) or the counted lines.
  const tiles = model.tiles || counted.map((i) => ({ n: String(i.qty), label: i.label }));
  const tileGrid = () => h('div', { class: 'qd-grid' }, tiles.map((i) => h('div', { class: 'qd-cell' },
    h('div', { class: 'qd-cell-n num' }, i.n),
    h('div', { class: 'qd-cell-l' }, i.label),
  )));
  const services = pkg.includes.filter((i) => i.qty === null);
  const pkgSection = h('section', { class: 'qd-section' },
    sectionHead('החבילה', model.termMonths === 12 ? 'כמויות לשנה' : 'כמויות לכל התקופה'),
    h('div', { class: 'qd-pkg' },
      h('div', {},
        h('div', { class: 'qd-pkg-name', dir: 'auto' }, pkg.tierName),
        h('div', { class: 'qd-pkg-inf' }, pkg.shownInfluencer || pkg.influencer),
      ),
      onlyOnce ? h('div', { class: 'qd-pkg-price' }, money(t.onceNet), h('small', {}, 'חד פעמי · לפני מע״מ'))
        : h('div', { class: 'qd-pkg-price' }, money(pkg.monthly), h('small', {}, 'לחודש · לפני מע״מ')),
    ),
    tileGrid(),
    services.length ? h('ul', { class: 'qd-checks' }, services.map((i) => h('li', {}, i.label))) : null,
  );

  const paidSection = model.paid.length ? h('section', { class: 'qd-section' },
    // Included in the monthly price (a free contract, 29.10.2026): no price of their own.
    model.paid.every((p) => p.included) ? sectionHead('כלול במחיר') : sectionHead('תוספות בתשלום', 'לפני מע״מ'),
    h('div', { class: 'qd-rows' }, model.paid.map((p) => h('div', { class: 'qd-row' },
      h('div', {}, h('div', { class: 'qd-strong' }, p.name), h('div', { class: 'qd-muted' }, p.detail)),
      p.included ? h('span', { class: 'qd-tag' }, 'כלול במחיר')
        : h('div', { class: 'qd-row-price' }, money(p.monthly), h('small', {}, 'לחודש')),
    ))),
  ) : null;

  const freeSection = model.free.length ? h('section', { class: 'qd-section' },
    sectionHead('הטבות ללא עלות'),
    h('div', { class: 'qd-rows' }, model.free.map((f) => h('div', { class: 'qd-row' },
      h('div', {},
        h('div', { class: 'qd-strong' }, f.qty ? `${f.name} · ${f.qty}` : f.name),
        f.detail ? h('div', { class: 'qd-muted' }, f.detail) : null,
      ),
      h('span', { class: 'qd-tag' }, 'ללא עלות'),
    ))),
  ) : null;

  const priceRow = (label, m, cls = '') => h('tr', { class: cls },
    h('th', { scope: 'row' }, label),
    h('td', { class: 'amt' }, money(m)),
    h('td', { class: 'amt' }, money(m * model.termMonths)),
  );
  const priceTable = () => h('table', { class: 'qd-table' },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'פריט'),
      h('th', { scope: 'col', class: 'amt' }, 'לחודש'),
      h('th', { scope: 'col', class: 'amt' }, `ל־${model.termMonths} חודשים`),
    )),
    h('tbody', {},
      priceRow(`חבילה · ${pkg.shownName || pkg.tierName}`, pkg.monthly),
      model.paid.filter((p) => !p.included).map((p) => priceRow(p.name, p.monthly)),
      // A contract changed by hand: the added lines that carry a price.
      (model.extraLines || []).filter((l) => l.monthly).map((l) => priceRow(l.label, l.monthly)),
      t.discount ? h('tr', { class: 'discount' },
        h('th', { scope: 'row' }, 'הנחה'),
        h('td', { class: 'amt' }, h('span', { class: 'num', dir: 'ltr' }, `−${formatILS(t.discount)}`)),
        h('td', { class: 'amt' }, h('span', { class: 'num', dir: 'ltr' }, `−${formatILS(t.discount * model.termMonths)}`)),
      ) : null,
      onlyOnce ? null : priceRow('סה״כ לפני מע״מ', t.monthlyNet, 'sub'),
      onlyOnce ? null : priceRow(`מע״מ ${model.vatRate}%`, t.monthlyVat),
      onlyOnce ? null : priceRow('סה״כ כולל מע״מ', t.monthlyGross, 'total'),
    ),
  );
  // Paid once only: no monthly table when nothing in it has a price (never "0 ₪ לחודש").
  const priceTables = () => [
    onlyOnce && !pkg.monthly && !model.paid.some((p) => !p.included && p.monthly) && !(model.extraLines || []).some((l) => l.monthly) ? null : priceTable(),
    onceTable(),
  ];
  // The one-time charges: their own table (no monthly column).
  const onceRow = (label, m, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, label), h('td', { class: 'amt' }, money(m)));
  const onceTable = () => (once.length ? h('table', { class: 'qd-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'תשלום חד פעמי'), h('th', { scope: 'col', class: 'amt' }, 'סכום'))),
    h('tbody', {},
      once.map((l) => onceRow(l.qty ? `${l.label} · ${l.qty}` : l.label, l.amount)),
      onceRow('סה״כ לפני מע״מ', t.onceNet, 'sub'),
      onceRow(`מע״מ ${model.vatRate}%`, t.onceVat),
      onceRow('סה״כ כולל מע״מ', t.onceGross, 'total'),
      t.monthlyNet > 0 ? onceRow(`סה״כ ההתקשרות (${model.termMonths} חודשים + חד פעמי), כולל מע״מ`, t.termGross, 'total') : null,
    ),
  ) : null);
  const pricing = h('section', { class: 'qd-section qd-pricing' },
    sectionHead('פירוט מחיר'),
    priceTables(),
    h('p', { class: 'qd-terms' }, model.terms || termsText(model.selection)),
    isAgreement ? null : h('p', { class: 'qd-disclaimer' },
      'מסמך זה הוא הצעת מחיר לעיון בלבד, ואינו הצעה לכריתת חוזה. ההתקשרות תיכנס לתוקף רק בחתימה על הסכם ההתקשרות של אסטרטג. '
      + `ההצעה בתוקף ${validityWords(model.validHours || 48)} ממועד הפקתה, וזמינות המשפיענים כפופה לאישור במועד החתימה.`),
  );

  const notes = c.notes ? h('section', { class: 'qd-section' },
    sectionHead('הערות'),
    h('p', { class: 'qd-notes' }, c.notes),
  ) : null;

  // Special terms of a contract changed by hand. In an agreement they are its last chapter.
  const special = !isAgreement && model.specialTerms ? h('section', { class: 'qd-section' },
    sectionHead('תנאים מיוחדים'),
    h('p', { class: 'qd-notes' }, model.specialTerms),
  ) : null;

  // The old system's words (app/legal.js agreementWording, LEGAL_VERSION 3), stored in the model.
  // A model without them (made before 9.11.2026, sent or signed) is drawn exactly as before. Since
  // 9.11.2026 a price offer has them too (the owner: the quote in the old document's order).
  const w = model.wording || null;
  const legal = isAgreement && model.legal ? h('section', { class: 'qd-section qd-legal' },
    sectionHead(w ? w.agreementTitle : 'תנאי ההסכם', null, w ? edit('clauses') : null),
    h('ol', { class: 'qd-clauses' }, model.legal.map((sec, i) => h('li', {},
      h('h3', {}, h('span', { class: 'num qd-cl-h' }, `${i + 1}.`), sec.title),
      h('ol', {}, sec.items.map((item, j) => h('li', {},
        h('span', { class: 'qd-cl-n num' }, `${i + 1}.${j + 1}`), h('span', {}, item),
      ))),
    ))),
  ) : null;

  const sig = meta.signature;
  const clientSign = sig
    ? h('div', { class: 'qd-sign-box is-signed' },
      h('div', { class: 'qd-label' }, 'הלקוח'),
      h('div', { class: 'qd-strong' }, sig.name),
      h('img', { src: sig.png, alt: `חתימה של ${sig.name}` }),
      h('div', { class: 'qd-muted' }, `נחתם ב־${formatDate(sig.signedAt, true)}`),
      sig.consent ? h('p', { class: 'qd-consent' }, `החותם אישר: ״${sig.consent}״`) : null,
    )
    : h('div', { class: 'qd-sign-box' },
      h('div', { class: 'qd-label' }, 'הלקוח'),
      meta.signOnline
        ? h('p', { class: 'qd-muted' }, 'החתימה מתבצעת אונליין, בטופס שבהמשך העמוד.')
        : [h('div', { class: 'qd-line' }), h('div', { class: 'qd-muted' }, 'שם, חתימה ותאריך')],
    );
  const signature = isAgreement ? h('section', { class: 'qd-section qd-sign' },
    sectionHead('חתימות הצדדים'),
    h('div', { class: 'qd-sign-grid' },
      clientSign,
      h('div', { class: 'qd-sign-box' },
        h('div', { class: 'qd-label' }, 'הספק'),
        h('div', { class: 'qd-strong' }, provider.name),
        h('div', { class: 'qd-muted' }, 'ח.פ ', h('span', { class: 'num', dir: 'ltr' }, provider.companyId)),
      ),
    ),
  ) : null;

  const foot = h('footer', { class: 'qd-foot' },
    h('span', {}, `${provider.name} · ${provider.email}`),
    h('span', { class: 'qd-hashes' },
      meta.docHash ? h('span', { class: 'num', dir: 'ltr', title: 'טביעת המסמך (SHA-256)' }, `DOC ${meta.docHash.slice(0, 12)}`) : null,
      meta.signature?.hash ? h('span', { class: 'num', dir: 'ltr', title: 'טביעת החתימה (SHA-256)' }, `SIG ${meta.signature.hash.slice(0, 12)}`) : null,
    ),
  );

  if (w) {
    // The old document's order (the owner, 9.11.2026), in our design: the cover, "מי אנחנו", "מה
    // כוללת חבילת …", "למה לבחור בנו", "פירוט החבילה" (with our numbers and price table), the
    // agreement's clauses (an agreement only), the signatures and the closing words.
    const pkgName = pkg.shownName || pkg.tierName;
    const groups = (list) => list.filter((g) => g.items?.length).map((g) => [
      // A group written by hand may have no title of its own (custom.text, 17.11.2026).
      g.title ? h('h3', { class: 'qd-words-h' }, g.title) : null,
      h('ul', { class: 'qd-checks qd-words-list' }, g.items.map((i) => h('li', {}, i))),
    ]);
    const cover = h('header', { class: 'qd-cover' },
      h('div', { class: 'qd-cover-top' },
        h('img', { class: 'qd-logo', src: meta.logoSrc || 'app/assets/logo.png', alt: 'astrateg' }),
        h('span', { class: 'qd-type' }, isAgreement ? 'מסמך לחתימה' : 'לעיון'),
      ),
      h('h1', { class: 'qd-cover-title' }, w.cover?.title || title),
      edit('cover'),
      h('div', { class: 'qd-cover-pkg', dir: 'auto' }, w.cover?.packageName || pkgName),
      // The influencer when the title does not name one ("משפיען לבחירה …", "בלי משפיענים"); a cover
      // written by hand (custom.text, 17.11.2026) has its own line, or none.
      w.cover && 'influencer' in w.cover
        ? (w.cover.influencer ? h('div', { class: 'qd-cover-inf' }, w.cover.influencer) : null)
        : !(w.cover?.title || '').includes(pkg.shownInfluencer || pkg.influencer) ? h('div', { class: 'qd-cover-inf' }, pkg.shownInfluencer || pkg.influencer) : null,
      h('div', { class: 'qd-meta' },
        h('span', {}, 'מס׳ ', h('b', { class: 'num', dir: 'ltr' }, number || 'טיוטה')),
        h('span', {}, formatDate(createdAt)),
        h('span', {}, `${model.termMonths} חודשים`),
        validity ? h('span', { class: 'qd-valid' }, validity) : null,
      ),
    );
    const intro = h('section', { class: 'qd-section qd-words qd-intro' },
      sectionHead(w.intro.title, 'אסטרטג+'),
      h('p', { class: 'qd-words-p' }, w.intro.text),
      groups([{ title: w.intro.strengthsTitle, items: w.intro.strengths }]),
      h('p', { class: 'qd-words-p' }, w.intro.after),
    );
    const pkgWords = h('section', { class: 'qd-section qd-words' },
      sectionHead(w.package.title, null, edit('package')),
      groups(w.package.groups),
    );
    const why = h('section', { class: 'qd-section qd-words' },
      sectionHead(w.why.title), h('p', { class: 'qd-words-p' }, w.why.text));
    const details = h('section', { class: 'qd-section qd-words' },
      sectionHead(w.details.title, null, edit('details')),
      groups(w.details.groups),
      hero,
      // The numbers of the package, as the old page's tiles under "פירוט החבילה".
      tiles.length ? [
        h('h3', { class: 'qd-words-h' }, model.termMonths === 12 ? 'הכמויות בחבילה, לשנה:' : 'הכמויות בחבילה, לכל התקופה:', edit('tiles')),
        tileGrid(),
      ] : null);
    const notesWords = c.notes ? h('section', { class: 'qd-section' },
      sectionHead('הערות נוספות'), h('p', { class: 'qd-notes' }, c.notes)) : null;
    const pricingWords = h('section', { class: 'qd-section qd-pricing' },
      sectionHead('פירוט מחיר', 'לפני מע״מ ואחריו'), priceTables(),
      h('p', { class: 'qd-terms' }, model.terms || termsText(model.selection)),
      isAgreement ? null : h('p', { class: 'qd-disclaimer' },
        'מסמך זה הוא הצעת מחיר לעיון בלבד, ואינו הצעה לכריתת חוזה. ההתקשרות תיכנס לתוקף רק בחתימה על הסכם ההתקשרות של אסטרטג. '
        + `ההצעה בתוקף ${validityWords(model.validHours || 48)} ממועד הפקתה, וזמינות המשפיענים כפופה לאישור במועד החתימה.`));
    // A model of 9.11.2026 holds the closing in one sentence (closingBig came after): drawn as it is.
    const closing = h('section', { class: 'qd-closing' },
      h('p', { class: 'qd-closing-text' }, w.closing),
      w.closingBig ? h('p', { class: 'qd-closing-big' }, w.closingBig) : null,
      h('img', { class: 'qd-closing-logo', src: meta.logoSrc || 'app/assets/logo.png', alt: 'astrateg' }),
      h('p', { class: 'qd-closing-contact' },
        h('span', { dir: 'ltr' }, provider.email),
        provider.addresses.map((a) => [h('span', { class: 'qd-dot', 'aria-hidden': 'true' }, '·'), h('span', {}, a)])),
    );
    return h('article', { class: `qd qd--${isAgreement ? 'agreement' : 'quote'} qd--words`, dir: 'rtl', lang: 'he' },
      cover, parties, intro, pkgWords, why, details, paidSection, freeSection, pricingWords, special, notesWords, legal, signature, closing, foot);
  }

  return h('article', { class: `qd qd--${isAgreement ? 'agreement' : 'quote'}`, dir: 'rtl', lang: 'he' },
    header, parties, hero, pkgSection, paidSection, freeSection, pricing, special, notes, legal, signature, foot);
}
