// my-table.html, "ניהול תהליכים" (the owner, 30.12.2026: "בדיוק כמו האיפיון של אופיר, בצבעים שלנו";
// docs/ops.md, sections 169 and 173): in the new system everyone in Ofir's table starts here, on the
// management table of their own world: "טבלת ניהול" and their domains' tabs only, exactly the world Ofir
// gave them (app/process-mine.js worldOf). The owners and the managers open on their own world (the
// owners on "כולם") and switch with "העולם של"; anyone else sees their own world only.
// One full-width page with no side menu (app/shell.js draws the band's "עוד" instead, data-band); the
// person marks only their own steps (app/process-mine.js canMarkStep). No prices anywhere.
// Under the band, what used to wait on "המשימות שלי" and has no cell in the table: a task given to the
// person, an exceptional contract to approve, a deal waiting for its contract (each only when it has one).
import { loadDirectory } from './protocol-data.js';
import { $, toast, mountSession, directory, viewerOf } from './protocol-ui.js';
import { hasMyTable, cacheSettingRows } from './process-mine.js';
import { loadSettings } from './process-settings-data.js';
import { mountProcessTable } from './process-table-ui.js';
import { isTableManager } from './manager-rules.js';
import { homeLink } from './shell-rules.js';
import { mountStaffTasks } from './staff-tasks-ui.js';
import { mountApprovals } from './approvals-ui.js';
import { mountDeals, refreshDeals } from './deal-ui.js';
import { mountNotesCard } from './staff-notes-ui.js';
import { mountPush } from './push.js';

mountSession(async (staff) => {
  const [dir, v, rows] = await Promise.all([loadDirectory(), viewerOf(staff.email), loadSettings().catch(() => null)]);
  Object.assign(directory, dir);
  if (rows && !rows.missing) cacheSettingRows(rows);
  // The table's managers (the owners, Irit, Ofir, Lior; docs/ops.md, section 175) land on the whole table and
  // switch to their own world with "הטבלה שלי"; Anna, Nadia and everyone else see their own world only.
  const manager = isTableManager(v);
  if (!manager && !hasMyTable(v, rows || [])) {
    const home = homeLink(v);
    $('na-home').href = home.href === 'my-table.html' ? 'clients.html' : home.href;
    $('no-access').hidden = false;
    return;
  }
  $('mt-page').hidden = false;
  const ui = mountProcessTable($('view-mine'), {
    viewer: v, toast,
    mine: manager ? null : v.me,
    start: manager ? '' : null,
    band: { world: $('ptb-world'), tabs: $('ptb-tabs') },
  });
  const who = { me: v.me, scope: v.scope, error: v.error };
  mountStaffTasks($('staff-tasks-card'), who).catch(() => {});
  mountDeals($('deals-card'), who).catch(() => {});
  mountApprovals($('approvals-card'), who, { mail: staff.email, toast, changed: refreshDeals }).catch(() => {});
  // "הערות לעובדים" (the writers: the owners, Irit, Lior, Ofir) and the phone's notifications with "התראות" in the band.
  mountNotesCard($('staff-notes-card'), who, { toast }).catch(() => {});
  mountPush({ who: v.me || (v.scope === 'office' && !v.error ? 'owner' : null), card: $('push-card'), button: $('btn-inbox'), dialog: $('dlg-inbox') }).catch(() => {});
  inboxBar();
  await ui.show();
});

// The cards stay folded: one quiet line of buttons under the band, one per card that has something
// (its own heading as the words). A task given to this person (with its "בוצע") opens by itself.
const CARDS = ['staff-tasks-card', 'deals-card', 'approvals-card', 'staff-notes-card', 'push-card'];
const opened = new Set();
function inboxBar() {
  const bar = $('ptb-inbox-bar');
  let queued = false;
  const titleOf = (sec) => (sec.querySelector('h2, h3')?.textContent || '').trim();
  const draw = () => {
    queued = false;
    const shown = CARDS.map((id) => $(id)).filter((sec) => sec && !sec.hidden && titleOf(sec));
    for (const sec of shown) {
      if (sec.id === 'staff-tasks-card' && !opened.has(`auto:${sec.id}`) && [...sec.querySelectorAll('button')].some((b) => /בוצע/.test(b.textContent))) {
        opened.add(`auto:${sec.id}`);
        opened.add(sec.id);
      }
    }
    for (const id of CARDS) $(`fold-${id}`).hidden = !opened.has(id) || $(id).hidden;
    bar.hidden = !shown.length;
    bar.replaceChildren(...shown.map((sec) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip ptb-inbox-b';
      b.id = `ptb-open-${sec.id}`;
      b.setAttribute('aria-expanded', String(opened.has(sec.id)));
      b.setAttribute('aria-controls', `fold-${sec.id}`);
      b.textContent = titleOf(sec);
      b.addEventListener('click', () => { if (opened.has(sec.id)) opened.delete(sec.id); else opened.add(sec.id); draw(); });
      return b;
    }));
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const watch = new MutationObserver(later);
  for (const id of CARDS) if ($(id)) watch.observe($(id), { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true, characterData: true });
  draw();
}
