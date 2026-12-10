// Guard: a Hebrew string must not END in a Latin/number run without a directional isolate.
// In an RTL sentence a trailing Latin run (a brand, a name, "USD"…) reorders to the wrong end unless it is
// wrapped in a first-strong isolate U+2068…U+2069 (FSI…PDI). This bit us with "…ל-Direct Line" on the client
// Home card (9 Dec live QA #7). This guard fails the build so the bug cannot come back.
//   node scripts/check-hebrew-bidi.mjs
// Scans dist/p/i18n.js (the only translations file). An intentional exception goes in scripts/hebrew-bidi-allow.txt.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const file = path.join(root, 'dist/p/i18n.js');
const allowFile = path.join(root, 'scripts/hebrew-bidi-allow.txt');

const HE = '֐-׿';            // Hebrew block
const FSI = '⁨', PDI = '⁩';  // first-strong isolate … pop directional isolate
const text = readFileSync(file, 'utf8');

// Intentional exceptions: the exact Latin tail (what follows the last Hebrew char), one per line.
const allow = new Set(
  (existsSync(allowFile) ? readFileSync(allowFile, 'utf8') : '')
    .split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
);

// A Hebrew-string tail: a Hebrew letter, then optional connectors ("-", space, isolates), then a Latin/number run,
// then the string's closing quote (' or "). We flag it when the Latin run is NOT inside an isolate — i.e. the
// connector sequence does not contain U+2068. Runs already written as …U+2068Latin…U+2069" never match, because the
// isolate pushes U+2069 between the Latin run and the quote.
// We only flag MULTI-WORD Latin tails (2+ Latin words, e.g. "Direct Line", "CSV Type"). A single foreign token at an
// RTL line's edge ("…עמלות Etsy", "…קובץ PDF") reads fine; a multi-word phrase is where the reorder looks broken
// (the 9 Dec live-QA #7 bug). Wrap a flagged phrase in U+2068…U+2069 (FSI…PDI).
const re = new RegExp(`[${HE}]([-\\s]*)([A-Za-z][A-Za-z0-9 .,&/()'’+-]*?)(['"])`, 'g');
const lineOf = i => text.slice(0, i).split('\n').length;
const latinWords = s => (s.replace(/[.,)]+$/, '').trim().split(/\s+/).filter(w => /[A-Za-z]/.test(w)).length);

const bad = [];
let m;
while ((m = re.exec(text))) {
  const [, gap, latin] = m;
  if (gap.includes(FSI)) continue;          // already opened an isolate before the Latin run
  const tail = latin.trim();
  if (!tail || /^[.,&/()'’+-]+$/.test(tail)) continue;  // pure punctuation is not a Latin run
  if (latinWords(tail) < 2) continue;       // single foreign token at the edge is fine
  if (allow.has(tail)) continue;            // intentional exception
  bad.push({ line: lineOf(m.index), tail, ctx: text.slice(Math.max(0, m.index - 24), m.index + m[0].length).replace(/\s+/g, ' ') });
}

if (bad.length) {
  console.error(`Hebrew bidi guard: FAIL — ${bad.length} Hebrew string(s) end in Latin/number text with no directional isolate.`);
  console.error(`Wrap the Latin run in ${JSON.stringify(FSI)}…${JSON.stringify(PDI)} (FSI…PDI) in dist/p/i18n.js, or, if it is intentional, add the tail to scripts/hebrew-bidi-allow.txt.`);
  for (const b of bad.slice(0, 50)) console.error(`  line ${b.line}: ends "…${b.tail}"   ·   …${b.ctx}`);
  process.exit(1);
}
console.log(`Hebrew bidi guard: OK — no Hebrew string ends in an unisolated Latin/number run (${allow.size} allowed tail(s)).`);
