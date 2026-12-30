// The live system, kept beside the new one while the new one is open to the owner only
// (app/new-system.js; docs/ops.md, section 167). app/ holds the new system; app/live/ holds
// the modules of the live site (a git ref, origin/fix/hide-late by default) that differ
// from it, or that import (at any depth) a module that differs. A module that is the same
// in both, with all it imports, is not copied: the live copies import it from app/
// ('../x.js'). Every page loads app/boot.js, which opens app/live/<page>.js for everyone
// and app/<page>.js for the owner (or for all, once NEW_FOR_ALL is true).
// The copies are the ref's bytes with these changes only (exactly reversible, `pristine`):
//   - an import of a module that is not copied: './x.js' -> '../x.js';
//   - addresses made from the module's own place: new URL('../…', import.meta.url) ->
//     new URL('../../…'), and './styles/', './fonts/', './vendor/' -> '../…/'.
// The edge functions take the live copies too (scripts/sync-functions.mjs, pristine).
// Usage: node scripts/live-snapshot.mjs [--ref <git ref>]   write app/live/
//        node scripts/live-snapshot.mjs --check               exit 1 if app/live/ is not what its ref gives
// When the new system opens for everyone: delete app/live/ and app/boot.js's live branch.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix as pp, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const LIVE_DIR = join(ROOT, 'app/live');
export const REF_FILE = 'ref.json';
export const DEFAULT_REF = 'origin/fix/hide-late';

const IMPORTS = [
  /^(\s*(?:import|export)\b[^'"]*?\bfrom\s*)(['"])([^'"]+)\2/gm,
  /^(\s*import\s*)(['"])([^'"]+)\2/gm,
  /(\bimport\(\s*)(['"])([^'"]+)\2(?=\s*\))/g,
];
export const importsOf = (src) => [...new Set(IMPORTS.flatMap((re) => [...src.matchAll(re)].map((m) => m[3])))];

// The module scripts of the site's pages, as paths relative to app/ (data-entry of app/boot.js too).
export function pageEntries(root = ROOT) {
  const out = new Set();
  for (const f of readdirSync(root).filter((n) => n.endsWith('.html'))) {
    const html = readFileSync(join(root, f), 'utf8');
    for (const m of html.matchAll(/<script\b[^>]*\btype="module"[^>]*>/g)) {
      const tag = m[0];
      const entry = /\bdata-entry="([^"]+)"/.exec(tag)?.[1];
      const src = /\bsrc="app\/([^"]+)"/.exec(tag)?.[1];
      // A page of the new system only (data-new-only): app/boot.js sends the live system away from it.
      if (entry && /\bdata-new-only\b/.test(tag)) continue;
      if (entry) out.add(entry);
      else if (src && src !== 'boot.js') out.add(src);
    }
  }
  return [...out].sort();
}

// The modules the edge functions start from (scripts/sync-functions.mjs ENTRIES, read as text:
// that script imports this one), so the functions' live copies come from here too.
export function serverEntries(root = ROOT) {
  const text = readFileSync(join(root, 'scripts/sync-functions.mjs'), 'utf8');
  const list = /export const ENTRIES = \[([^\]]*)\]/.exec(text)?.[1] || '';
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
export function refReader(ref) {
  const sha = git(['rev-parse', ref]).trim();
  const names = new Set(git(['ls-tree', '-r', '--name-only', sha, '--', 'app']).split('\n').filter(Boolean));
  const cache = new Map();
  return {
    sha,
    has: (rel) => names.has(`app/${rel}`),
    read: (rel) => {
      if (!cache.has(rel)) cache.set(rel, git(['show', `${sha}:app/${rel}`]));
      return cache.get(rel);
    },
  };
}
const target = (from, spec) => pp.normalize(pp.join(pp.dirname(from), spec));

// The plan: { copies: Map rel -> live source }, from a reader of the ref and the working tree's app/.
export function plan(reader, { entries = [...pageEntries(), ...serverEntries().filter((e) => reader.has(e))], appDir = join(ROOT, 'app') } = {}) {
  // Every module the live pages reach.
  const seen = new Set();
  const queue = [...entries];
  const deps = new Map();
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    if (!reader.has(rel)) throw new Error(`app/${rel} is not in the live ref`);
    seen.add(rel);
    const ds = importsOf(reader.read(rel)).filter((s) => s.startsWith('./') || s.startsWith('../')).map((s) => target(rel, s));
    deps.set(rel, ds);
    queue.push(...ds);
  }
  // Same: the same bytes in app/ and the same for everything it imports.
  const sameMemo = new Map();
  const same = (rel, stack = new Set()) => {
    if (sameMemo.has(rel)) return sameMemo.get(rel);
    if (stack.has(rel)) return true; // a cycle: decided by the rest of it
    stack.add(rel);
    const file = join(appDir, rel);
    let ok = existsSync(file) && readFileSync(file, 'utf8') === reader.read(rel);
    if (ok) ok = deps.get(rel).every((d) => same(d, stack));
    stack.delete(rel);
    sameMemo.set(rel, ok);
    return ok;
  };
  const copies = new Map();
  for (const rel of [...seen].sort()) {
    if (same(rel)) continue;
    if (rel.includes('/')) throw new Error(`app/${rel}: only top-level modules can be kept live (its folder differs)`);
    copies.set(rel, liveSource(reader.read(rel), (spec) => same(target(rel, spec))));
  }
  return { copies, modules: [...seen].sort() };
}

// The live copy of a module (see the top); `shared(spec)` true when the import is not copied.
export function liveSource(src, shared) {
  let out = src;
  for (const re of IMPORTS) {
    out = out.replace(re, (all, head, q, spec) => (spec.startsWith('./') && shared(spec) ? `${head}${q}.${spec}${q}` : all));
  }
  out = out.replace(/new URL\((['"`])\.\.\//g, 'new URL($1../../');
  out = out.replace(/(['"`])\.\/(styles|fonts|vendor)\//g, '$1../$2/');
  return out;
}
// The ref's own bytes back from a live copy (what the edge functions deploy).
export function pristine(src) {
  let out = src;
  for (const re of IMPORTS) out = out.replace(re, (all, head, q, spec) => (spec.startsWith('../') && !spec.startsWith('../../') ? `${head}${q}${spec.slice(1)}${q}` : all));
  out = out.replace(/(['"`])\.\.\/(styles|fonts|vendor)\//g, '$1./$2/');
  out = out.replace(/new URL\((['"`])\.\.\/\.\.\//g, 'new URL($1../');
  return out;
}

const listJs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.js')).sort() : []);

export function check(ref = readRef()?.ref || DEFAULT_REF) {
  const kept = readRef();
  const reader = refReader(kept?.sha || ref);
  const { copies } = plan(reader);
  const problems = [];
  for (const [rel, content] of copies) {
    const file = join(LIVE_DIR, rel);
    if (!existsSync(file)) problems.push(`missing: app/live/${rel}`);
    else if (readFileSync(file, 'utf8') !== content) problems.push(`stale:   app/live/${rel}`);
    if (pristine(content) !== reader.read(rel)) problems.push(`not reversible: app/live/${rel}`);
  }
  for (const rel of listJs(LIVE_DIR)) if (!copies.has(rel)) problems.push(`extra:   app/live/${rel}`);
  return { problems, reader, copies };
}
export function readRef() {
  try { return JSON.parse(readFileSync(join(LIVE_DIR, REF_FILE), 'utf8')); } catch { return null; }
}

export function write(ref, { at = ref } = {}) {
  const reader = refReader(at);
  const { copies } = plan(reader);
  const changed = [];
  mkdirSync(LIVE_DIR, { recursive: true });
  for (const rel of listJs(LIVE_DIR)) if (!copies.has(rel)) { rmSync(join(LIVE_DIR, rel)); changed.push(`-${rel}`); }
  for (const [rel, content] of copies) {
    const file = join(LIVE_DIR, rel);
    if (existsSync(file) && readFileSync(file, 'utf8') === content) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    changed.push(rel);
  }
  writeFileSync(join(LIVE_DIR, REF_FILE), `${JSON.stringify({ ref, sha: reader.sha }, null, 2)}\n`);
  return { copies: [...copies.keys()], sha: reader.sha, changed };
}
// The copies again from the commit they were taken from (after a change in app/: a module that
// was the same may now differ, and the live site must keep its own). scripts/sync-functions.mjs runs it.
export function refresh() {
  const kept = readRef();
  if (!kept?.sha) return { changed: [] };
  return write(kept.ref, { at: kept.sha });
}

function main(args) {
  if (args.includes('--check')) {
    const { problems, copies } = check();
    if (problems.length) {
      console.error(`${problems.join('\n')}\napp/live/ is out of date. Run: node scripts/live-snapshot.mjs --ref <the live ref>`);
      process.exit(1);
    }
    console.log(`app/live is up to date (${copies.size} modules, ${readRef()?.ref} ${readRef()?.sha?.slice(0, 8)})`);
    return;
  }
  const i = args.indexOf('--ref');
  const ref = i >= 0 ? args[i + 1] : (readRef()?.ref || DEFAULT_REF);
  const { copies, sha } = write(ref);
  console.log(`app/live: ${copies.length} modules from ${ref} (${sha.slice(0, 8)})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));
