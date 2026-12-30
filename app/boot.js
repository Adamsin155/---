// Every page's one module script: <script type="module" src="app/boot.js" data-entry="<page>.js">.
// It opens the page's module from the new system (app/) for whom app/new-system.js says, and
// from the live system (app/live/) for everyone else, before any of the page's code runs
// (docs/ops.md, section 167). When the new system is open to all, the pages go back to
// <script type="module" src="app/<page>.js"> and this file goes.
// (No top-level await: the older Safari of the office's Macs.)
import { systemHere, keptUserId, NS_CLASS, NEW_FOR_ALL } from './new-system.js';

const root = document.documentElement;
const tag = document.querySelector('script[type="module"][data-entry]');
const entry = tag?.dataset.entry || '';

export const opened = (NEW_FOR_ALL ? Promise.resolve('new') : systemHere()).catch(() => 'live').then((system) => {
  root.classList.toggle(NS_CLASS, system === 'new');
  root.dataset.system = system;
  if (!/^[a-z0-9-]+\.js$/.test(entry)) return system;
  // A page that only the new system has (data-new-only, e.g. my-table.html): the live system has
  // no such page, so whoever is in it goes to the first page instead.
  if (system !== 'new' && tag?.hasAttribute('data-new-only')) { location.replace('clients.html'); return system; }
  const load = system === 'new' ? import(`./${entry}`) : import(`./live/${entry}`);
  return load.then(() => system);
});

// Nobody was signed in when the page opened (the sign-in screen): once someone signs in here
// and that account opens the other system, the page is opened again in it.
opened.then((system) => {
  if (NEW_FOR_ALL || system !== 'live' || keptUserId()) return;
  const started = Date.now();
  const look = setInterval(() => {
    if (Date.now() - started > 10 * 60 * 1000) { clearInterval(look); return; }
    if (!keptUserId()) return;
    clearInterval(look);
    systemHere().then((now) => { if (now === 'new') location.reload(); }, () => {});
  }, 700);
}, () => {});
