// Guardrail (Erwin, 10 Dec 2026): when a built dist JS/CSS file changes, the `?v=` number next to it in every HTML
// that loads it must change too — otherwise browsers keep the old cached file and users see a stale page. This is the
// bug a session forgets by hand; here CI fails instead of relying on anyone remembering.
//
// How: compare this branch against main. For every MODIFIED dist/**/*.js|css, find each dist/**/*.html that loads it
// with `?v=`, and check that file's `?v=` value differs from main's. Added assets and ones no HTML loads with `?v=`
// are skipped. No browser, no database.
//   node scripts/check-version-bumps.mjs            (from the repo root; needs origin/main fetched)
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const shOk = (cmd) => { try { return sh(cmd); } catch { return null; } };

// Base to compare against: the merge-base of this branch and main. If main is not fetched (shallow CI checkout), try
// to fetch it; if it still can't be found, skip rather than block a PR on a setup problem.
const baseRef = process.env.VERSION_BUMP_BASE || 'origin/main';
if (!shOk(`git rev-parse --verify ${baseRef}`)) shOk('git fetch --no-tags --depth=200 origin main');
const base = shOk(`git merge-base ${baseRef} HEAD`) || shOk(`git rev-parse ${baseRef}`);
if (!base) { console.log('version-bump guard: no base (origin/main) to compare — skipped.'); process.exit(0); }
if (base === shOk('git rev-parse HEAD')) { console.log('version-bump guard: base is HEAD, nothing to compare — skipped.'); process.exit(0); }

// Modified (not added/deleted) built assets on this branch.
const status = (shOk(`git diff --name-status ${base} HEAD`) || '').split('\n').filter(Boolean);
const changedAssets = status
  .map((l) => l.split('\t'))
  .filter(([s, f]) => /^M/.test(s) && /^dist\/.*\.(js|css)$/.test(f || ''))
  .map(([, f]) => f);
if (changedAssets.length === 0) { console.log('version-bump guard: no modified dist JS/CSS — nothing to check.'); process.exit(0); }

// Every dist HTML that carries a `?v=` query.
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name).replace(/\\/g, '/');
  return e.isDirectory() ? walk(p) : [p];
});
const htmls = walk('dist').filter((f) => f.endsWith('.html') && readFileSync(f, 'utf8').includes('?v='));

// The `?v=` token a given HTML text uses for a given asset basename, or null if it doesn't load it with ?v=.
const vFor = (text, assetBase) => {
  const re = new RegExp('(?:^|["\'/=\\s])' + assetBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=([^"\'&\\s>]+)');
  const m = re.exec(text);
  return m ? m[1] : null;
};

const problems = [];
let checked = 0;
for (const asset of changedAssets) {
  const assetBase = path.basename(asset);
  for (const html of htmls) {
    const nowV = vFor(readFileSync(html, 'utf8'), assetBase);
    if (nowV === null) continue; // this HTML doesn't load this asset with ?v=
    const baseText = shOk(`git show ${base}:"${html}"`);
    const baseV = baseText == null ? null : vFor(baseText, assetBase);
    checked++;
    if (baseV !== null && baseV === nowV) problems.push(`${assetBase} changed but ${html} still loads it at ?v=${nowV} — bump it.`);
  }
}

if (problems.length) {
  console.error('\nVERSION BUMP MISSING — a changed built file is still loaded at its old ?v= (users would get a stale cached page):');
  for (const p of problems) console.error('  - ' + p);
  console.error('\nFix: raise the ?v= number for each file above in the HTML that loads it (see CLAUDE.md "Shipping a change").\n');
  process.exit(1);
}
console.log(`version-bump guard: OK — ${changedAssets.length} modified asset(s), ${checked} HTML reference(s) checked, all bumped.`);
process.exit(0);
