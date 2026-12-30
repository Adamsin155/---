// my-table.html, "הטבלה שלי" (the owner, 30.12.2026, as in Ofir's own table; docs/ops.md, section 169):
// the management table of owner.html#process cut to the domains this person owns a step in (from the
// office's step settings, app/process-mine.js), with the client column and its "גאנט" and "תכנים".
// The person marks only their own steps; any other cell opens read only. No prices anywhere.
// Who gets it: everyone who owns at least one step; anyone else sees a short word and the way back.
import { loadDirectory } from './protocol-data.js';
import { $, toast, mountSession, directory, viewerOf } from './protocol-ui.js';
import { headIcon } from './kit.js';
import { hasMyTable, cacheSettingRows } from './process-mine.js';
import { loadSettings } from './process-settings-data.js';
import { mountProcessTable } from './process-table-ui.js';

headIcon($('my-h1'), 'grid', 'blue', { size: 'md' });
headIcon($('na-h'), 'lock', 'navy', { size: 'md' });

mountSession(async (staff) => {
  const [dir, v, rows] = await Promise.all([loadDirectory(), viewerOf(staff.email), loadSettings().catch(() => null)]);
  Object.assign(directory, dir);
  if (rows && !rows.missing) cacheSettingRows(rows);
  if (!hasMyTable(v, rows || [])) { $('no-access').hidden = false; return; }
  $('mt-page').hidden = false;
  const ui = mountProcessTable($('view-mine'), { viewer: v, toast, mine: v.me });
  await ui.show();
});
