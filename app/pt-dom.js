// The management table's drawing without a flash (app/process-table-ui.js; docs/ops.md, section 172):
//   - h(): the page's h() (app/quote-doc.js), with its handlers kept on the element, so a redraw can
//     hand an element that stays the new handlers (they close over the fresh rows);
//   - patch(el, ...kids): makes el's children look like kids, touching only what differs. An element
//     with data-k is matched by that key (a client's row, a block of the page); the rest by place.
//     What stays keeps its scroll, its focus and its node: nothing jumps and nothing flickers;
//   - dragScroll(root): a mouse press-and-drag on a .pt-wrap pans it (sideways and down), a click
//     without a drag still clicks; Shift+wheel scrolls it sideways.
import { h as baseH } from './quote-doc.js';

const ON = Symbol('pt-on');
const TYPES = Symbol('pt-types');
function dispatch(e) { this[ON]?.[e.type]?.call(this, e); }
function listen(el, type) {
  if (!el[TYPES]) el[TYPES] = new Set();
  if (el[TYPES].has(type)) return;
  el[TYPES].add(type);
  el.addEventListener(type, dispatch);
}

export function h(tag, attrs = {}, ...kids) {
  let on = null;
  const rest = {};
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on') && typeof v === 'function') (on ||= {})[k.slice(2)] = v;
    else rest[k] = v;
  }
  const el = baseH(tag, rest, ...kids);
  if (on) { el[ON] = on; for (const t of Object.keys(on)) listen(el, t); }
  return el;
}

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-k') : null);
const sameKind = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

// Makes `from` (in the page) look like `to` (just built). Returns the node in the page.
export function morph(from, to) {
  if (!sameKind(from, to)) { from.replaceWith(to); return to; }
  if (from.nodeType !== 1) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return from;
  }
  for (const a of [...from.attributes]) if (!to.hasAttribute(a.name)) from.removeAttribute(a.name);
  for (const a of to.attributes) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  if (to[ON] || from[ON]) {
    from[ON] = to[ON] || null;
    for (const t of Object.keys(to[ON] || {})) listen(from, t);
  }
  morphChildren(from, to);
  // The live state the attributes do not carry: a field's value (never the one being typed in), a box's tick, a list's choice.
  if (from.tagName === 'INPUT' || from.tagName === 'TEXTAREA') {
    if (from !== document.activeElement && from.value !== to.value) from.value = to.value;
    if (from.type === 'checkbox' && from.checked !== to.checked) from.checked = to.checked;
  } else if (from.tagName === 'SELECT' && from.value !== to.value) from.value = to.value;
  return from;
}

function morphChildren(from, to) {
  const next = [...to.childNodes];
  const keyed = new Map();
  for (const c of from.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let cur = from.firstChild;
  for (const n of next) {
    const k = keyOf(n);
    let match = null;
    if (k) { match = keyed.get(k) || null; if (match) keyed.delete(k); }
    else if (cur && !keyOf(cur) && sameKind(cur, n)) match = cur;
    if (!match) { from.insertBefore(n, cur); continue; }
    if (match === cur) cur = cur.nextSibling;
    else from.insertBefore(match, cur);
    morph(match, n);
  }
  while (cur) { const nx = cur.nextSibling; cur.remove(); cur = nx; }
}

// el's children become kids (null/false skipped), by morph.
export function patch(el, ...kids) {
  const box = document.createElement(el.nodeName);
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) box.append(k);
  morphChildren(el, box);
}

// Press-and-drag with the mouse pans the .pt-wrap under it; past its top or bottom the page moves.
// `onDrag(true|false)`: the drag started or ended (the refresh waits for it).
export function dragScroll(root, { threshold = 6, onDrag = () => {} } = {}) {
  let st = null;
  let swallow = false;
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const wrap = e.target.closest?.('.pt-wrap');
    if (!wrap || !root.contains(wrap) || e.target.closest('input, select, textarea, [contenteditable]')) return;
    st = { wrap, id: e.pointerId, x: e.clientX, y: e.clientY, left: wrap.scrollLeft, top: wrap.scrollTop, page: window.scrollY, on: false };
  });
  const move = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (!st.on) {
      if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
      st.on = true;
      st.wrap.classList.add('is-dragging');
      try { st.wrap.setPointerCapture(st.id); } catch { /* the pointer is gone */ }
      window.getSelection?.()?.removeAllRanges();
      onDrag(true);
    }
    e.preventDefault();
    // scrollLeft runs the same way in both directions of writing (negative to the left in RTL), so this holds for both.
    st.wrap.scrollLeft = st.left - dx;
    const want = st.top - dy;
    st.wrap.scrollTop = want;
    const spill = want - st.wrap.scrollTop;
    if (spill || window.scrollY !== st.page) window.scrollTo({ top: st.page + spill, behavior: 'instant' });
  };
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const was = st.on;
    st.wrap.classList.remove('is-dragging');
    try { st.wrap.releasePointerCapture(st.id); } catch { /* released */ }
    st = null;
    if (!was) return;
    swallow = true; // the click that ends a drag is not a click
    setTimeout(() => { swallow = false; }, 0);
    onDrag(false);
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  root.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  // A link or a word dragged inside the table would start the browser's own drag.
  root.addEventListener('dragstart', (e) => { if (e.target.closest?.('.pt-wrap')) e.preventDefault(); });
  root.addEventListener('selectstart', (e) => { if (st?.on) e.preventDefault(); });
  // Shift+wheel: sideways (a trackpad's own sideways move is the browser's). Down goes on with the reading, to the left in RTL.
  root.addEventListener('wheel', (e) => {
    if (!e.shiftKey || e.ctrlKey || e.metaKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const wrap = e.target.closest?.('.pt-wrap');
    if (!wrap || wrap.scrollWidth <= wrap.clientWidth) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? wrap.clientWidth : 1;
    const rtl = getComputedStyle(wrap).direction === 'rtl';
    wrap.scrollLeft += (rtl ? -1 : 1) * e.deltaY * unit;
    e.preventDefault();
  }, { passive: false });
}
