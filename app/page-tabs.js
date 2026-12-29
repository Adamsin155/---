// Tabs instead of one long page (the owner, 8.12.2026; docs/ops.md, section 159): "I don't want to
// scroll 700 times to reach the vault". A page names its parts (the blocks it already draws, by
// selector) and the tab each one belongs to; after every drawing `arrange()` puts each part in its
// tab's panel, shows only the chosen panel, and hides a tab with nothing in it for this viewer.
// Nothing is drawn differently and no block loses a button: the blocks only move. A closed row
// (details.cc-fold) inside a panel is opened, and its own summary is hidden: the tab is its title.
//
// tabs: [{ key, label, parts: [selector…], badge?: () => number|string|null }]
// A part that is drawn again later (a new node with the same id) replaces the one already moved.
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'onclick') n.addEventListener('click', v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return n;
};

// Which tab is open is kept for this browser tab only (a link with #tab-<key> opens that tab).
const memory = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private window */ } },
};

// A part counts when it is in the page and not hidden (an empty slot counts as nothing).
const shows = (n) => !n.hidden && n.getAttribute('aria-hidden') !== 'true' && (n.childElementCount > 0 || n.textContent.trim() !== '');

export function mountTabs({ bar, panels, root = document, tabs, storeKey, first = tabs[0].key, label = 'חלקי העמוד' }) {
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', label);
  bar.classList.add('ptabs');
  panels.classList.add('ptab-panels');
  const box = new Map();
  for (const t of tabs) {
    let p = panels.querySelector(`:scope > #tab-${t.key}`);
    if (!p) {
      p = el('section', { id: `tab-${t.key}`, class: 'ptab-panel', role: 'tabpanel', 'aria-labelledby': `tabbtn-${t.key}`, tabindex: '-1' });
      panels.append(p);
    }
    box.set(t.key, p);
  }
  let current = null;
  const fromHash = () => {
    const m = /^#tab-([\w-]+)$/.exec(location.hash);
    return m && box.has(m[1]) ? m[1] : null;
  };
  let wanted = fromHash() || memory.get(storeKey) || first;
  const visible = new Set();

  function show(key, { focus = false, remember = true } = {}) {
    if (!box.has(key)) return;
    current = key;
    if (remember) memory.set(storeKey, key);
    for (const [k, p] of box) p.hidden = k !== key;
    for (const b of bar.querySelectorAll('[role="tab"]')) {
      const on = b.dataset.tab === key;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
  }

  function drawBar() {
    const btns = tabs.filter((t) => visible.has(t.key)).map((t) => {
      const n = t.badge?.();
      return el('button', {
        type: 'button', role: 'tab', id: `tabbtn-${t.key}`, class: 'ptab', 'data-tab': t.key, 'aria-controls': `tab-${t.key}`,
        onclick: () => { wanted = t.key; show(t.key); },
      }, el('span', {}, t.label), n ? el('span', { class: 'ptab-n' }, String(n)) : null);
    });
    bar.replaceChildren(...btns);
    bar.hidden = btns.length < 2;
  }

  // Arrows move between the tabs (the usual keys of a tab row).
  bar.addEventListener('keydown', (e) => {
    const list = [...bar.querySelectorAll('[role="tab"]')];
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    // RTL: the arrow to the left is the next tab.
    const step = { ArrowLeft: 1, ArrowRight: -1, Home: -i, End: list.length - 1 - i }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const b = list[(i + step + list.length) % list.length];
    wanted = b.dataset.tab;
    show(b.dataset.tab, { focus: true });
  });

  // A node of the place a part is taken from that is not a part itself: while it is still there,
  // that place was not drawn again.
  const stayer = (n) => [...(n.parentNode?.children || [])].find((x) => x !== n && !x.dataset.part && !tabs.some((t) => t.parts.some((sel) => x.matches(sel)))) || null;
  const redrawn = (n) => !n._from?.sib || !n._from.parent.contains(n._from.sib);
  function arrange() {
    visible.clear();
    for (const t of tabs) {
      const p = box.get(t.key);
      const keep = [];
      for (const sel of t.parts) {
        // A part moved before carries its selector: a block drawn again (a new node where the page
        // draws it) replaces the copy already in the panel, which no longer matches the selector.
        // A block the page no longer draws (nothing matches) is taken out of the panel too; a block that
        // is always the same node (#tasks, a fold in the page) still matches where it was moved.
        const moved = [...p.querySelectorAll(':scope > [data-part]')].filter((n) => n.dataset.part === sel);
        const all = [...root.querySelectorAll(sel)];
        // A part named by its place ('#cc-head > .cm') no longer matches once moved: with nothing
        // new drawn, it stays while the place it came from was not drawn again (30.12.2026: an
        // arrange() of a "hidden" change took the card's Metricool line and "תכנים מול החוזה" away).
        const fresh = all.find((n) => !p.contains(n)) || all[0] || moved.find((n) => !redrawn(n)) || null;
        for (const n of moved) if (n !== fresh) n.remove();
        if (!fresh) continue;
        if (fresh.parentNode !== p) fresh._from = { parent: fresh.parentNode, sib: stayer(fresh) };
        fresh.dataset.part = sel;
        keep.push(fresh);
      }
      // In order, without moving a node that is already in its place (no lost focus or scroll).
      let at = null;
      for (const n of keep) {
        const want = at ? at.nextSibling : p.firstChild;
        if (n !== want) p.insertBefore(n, want);
        at = n;
        if (n.matches('details.cc-fold')) { n.open = true; n.classList.add('in-tab'); }
      }
      if (keep.some(shows)) visible.add(t.key);
    }
    drawBar();
    const key = visible.has(wanted) ? wanted : (visible.has(first) ? first : [...visible][0]);
    if (key) show(key, { remember: key === wanted });
  }

  // Opens the tab that holds this node (a link to #p24, the vault from a notice, a search result).
  function reveal(node) {
    if (!node) return false;
    for (const [k, p] of box) {
      if (p.contains(node)) { wanted = k; show(k); return true; }
    }
    return false;
  }

  // A block that shows itself later (it was hidden at the drawing and its data came after: the
  // vault's form link, the old system's contracts) puts its tab in the row then, without a new drawing.
  let soon = 0;
  new MutationObserver((list) => {
    if (!list.some((m) => !m.target.classList?.contains('ptab-panel') && !bar.contains(m.target))) return;
    cancelAnimationFrame(soon);
    soon = requestAnimationFrame(() => arrange());
  }).observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden'] });

  window.addEventListener('hashchange', () => {
    const k = fromHash();
    if (k) { wanted = k; show(k); return; }
    const t = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (t && reveal(t)) t.scrollIntoView({ block: 'start' });
  });

  return { arrange, show: (k) => { wanted = k; show(k); }, reveal, get current() { return current; } };
}
