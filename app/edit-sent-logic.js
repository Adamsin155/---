// Editing a contract or a price offer that was sent and is not signed yet, on the same link (the owner,
// 8-9.12.2026: "חוזה שנשלח ועדיין לא נחתם אפשר לערוך, והקישור נשאר אותו קישור"; docs/ops.md, section 160).
// The plain part, shared by "הצעות שנשלחו" (app/dashboard.js), the builder (app/builder.js) and the
// tests. The server decides (create-quote with `revise`, public.quote_edit): a signed one is never edited.

// Sent and not signed (and not cancelled): it can be edited. An expired one too: the edit gives it a new
// window to sign. Not one of the old system or uploaded by hand.
export const mayEditSent = (q) => !!q && !q.legacy && !q.manual && q.status === 'sent';
// The builder, opened on it (the same address as a correction of the old manager's approval).
export const editSentUrl = (q) => `index.html?revise=${encodeURIComponent(q.id)}`;

// The quote's saved choices (model.selection, as create-quote stored them) as the builder's own state:
// { ...selection, custom?, edit }. What the builder sends back (selectionToSend) makes the same document.
//   - no `custom`: a regular quote;
//   - only the price, the package's name or the influencers' name ("שינויים להצעה הזו", the managers'):
//     a regular quote with those in `edit`;
//   - anything else: "חוזה מותאם אישית" on, its discount back in the discount field, the two names in `edit`.
const EDIT_ONLY = ['price', 'packageName', 'influencerName'];
export function stateFromSelection(saved) {
  const sel = saved && typeof saved === 'object' ? JSON.parse(JSON.stringify(saved)) : {};
  const { custom, edit: _drop, ...rest } = sel;
  if (!custom || typeof custom !== 'object' || !Object.keys(custom).length) return { ...rest, edit: {} };
  const named = (c) => ({
    ...(typeof c.packageName === 'string' && c.packageName ? { name: c.packageName } : {}),
    ...(typeof c.influencerName === 'string' && c.influencerName ? { inf: c.influencerName } : {}),
  });
  if (Object.keys(custom).every((k) => EDIT_ONLY.includes(k))) {
    return { ...rest, edit: { ...(Number.isInteger(custom.price) ? { price: custom.price } : {}), ...named(custom) } };
  }
  const { discount, packageName: _n, influencerName: _i, ...own } = custom;
  return { ...rest, discount: Number.isInteger(discount) ? discount : rest.discount || 0, custom: own, edit: named(custom) };
}

// The builder's words for a refusal of create-quote (editRefusal in supabase/functions/create-quote/http.js).
export function editRefusalText(message) {
  const m = String(message ?? '');
  if (/changed since it was opened/.test(m)) return 'מישהו שמר גרסה אחרת של המסמך הזה בינתיים. לפתוח אותו שוב מ״הצעות שנשלחו״ ולערוך מחדש.';
  if (/can no longer be changed/.test(m)) return 'אי אפשר לערוך את המסמך הזה: הוא כבר נחתם או בוטל. מסמך חתום לא משנים.';
  return null;
}
