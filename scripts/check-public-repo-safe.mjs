// Guardrail (Erwin, 10 Dec 2026): direct-line-site is a PUBLIC repo. Real emails, credentials/secrets and real money
// figures must never be committed to it (they stay local in ../CONTINUE_HERE.md, ../reports and the memory folder).
// This scans only the lines THIS branch ADDS vs main and fails CI if one looks like a leak, so nobody has to remember.
//
// Hard-fails on: private keys, cloud/API/Git/Slack tokens, database URLs with a password, long secret assignments,
// and real email addresses. Test/sample domains (example.com/.org/.net/.test, *.example, localhost) and the commit
// attribution address are always allowed; add other exceptions to scripts/public-repo-allow.txt. Money amounts in new
// Markdown are only a non-blocking reminder (the code legitimately uses sample $ figures).
//   node scripts/check-public-repo-safe.mjs          (from the repo root; needs origin/main fetched)
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const shOk = (cmd) => { try { return sh(cmd); } catch { return null; } };

const baseRef = process.env.PUBLIC_GUARD_BASE || 'origin/main';
if (!shOk(`git rev-parse --verify ${baseRef}`)) shOk('git fetch --no-tags --depth=200 origin main');
const base = shOk(`git merge-base ${baseRef} HEAD`) || shOk(`git rev-parse ${baseRef}`);
if (!base) { console.log('public-repo guard: no base (origin/main) to compare — skipped.'); process.exit(0); }
if (base === shOk('git rev-parse HEAD')) { console.log('public-repo guard: base is HEAD, nothing to compare — skipped.'); process.exit(0); }

// Added lines per file (unified=0 so only additions), from the branch diff.
const diff = shOk(`git diff --unified=0 --no-color ${base} HEAD`) || '';
const added = []; // { file, line, text }
let file = null, newLine = 0;
for (const raw of diff.split('\n')) {
  if (raw.startsWith('+++ ')) { const m = /^\+\+\+ b\/(.+)$/.exec(raw); file = m ? m[1] : null; continue; }
  if (raw.startsWith('@@')) { const m = /\+(\d+)/.exec(raw); newLine = m ? Number(m[1]) : 0; continue; }
  if (raw.startsWith('+') && !raw.startsWith('+++')) { if (file) added.push({ file, line: newLine, text: raw.slice(1) }); newLine++; continue; }
  if (!raw.startsWith('-') && !raw.startsWith('\\')) newLine++; // context line advances the new-file counter
}

// Allow-list: built-in test/sample patterns, plus any substring listed in the allow file.
const allowFile = 'scripts/public-repo-allow.txt';
const allowList = existsSync(allowFile)
  ? readFileSync(allowFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  : [];
const sampleEmail = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net|test)|example|test|invalid|localhost)$/i;
const alwaysAllowed = (val) => val === 'noreply@anthropic.com' || sampleEmail.test(val);
const allowed = (lineText, val) => alwaysAllowed(val) || allowList.some((a) => lineText.includes(a) || val.includes(a));

const inTestDir = (f) => /^(checks|tests)\//.test(f);
const mask = (s) => s.length <= 6 ? '***' : s.slice(0, 4) + '…(' + s.length + ' chars)';

// Hard-fail detectors. Each returns the offending value (for emails) or a label (for secrets).
const secretChecks = [
  { label: 'private key', re: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/, testDirsToo: true },
  { label: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/, testDirsToo: true },
  { label: 'GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/, testDirsToo: true },
  { label: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, testDirsToo: true },
  { label: 'database URL with password', re: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:'"@/]+:[^\s:'"@/]+@/, testDirsToo: true },
  { label: 'secret assignment', re: /(?:secret|token|api[_-]?key|access[_-]?key|passwd|password|pwd)["'\s]*[:=]\s*["'][^"']{24,}["']/i, testDirsToo: false },
];
const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

const problems = [];
let mdMoney = 0;
for (const { file: f, line, text } of added) {
  for (const s of secretChecks) {
    if (!s.testDirsToo && inTestDir(f)) continue;
    if (s.re.test(text)) {
      // allow-list can clear a secret-looking line too (e.g. a documented example)
      if (allowList.some((a) => text.includes(a))) continue;
      problems.push(`${f}:${line} — looks like a ${s.label} (${mask(text.trim())})`);
    }
  }
  let m;
  emailRe.lastIndex = 0;
  while ((m = emailRe.exec(text))) {
    const val = m[0];
    if (!allowed(text, val)) problems.push(`${f}:${line} — real email address: ${val}`);
  }
  if (/\.md$/.test(f) && /\$\s?\d/.test(text)) mdMoney++;
}

if (mdMoney) console.log(`public-repo guard: note — ${mdMoney} new Markdown line(s) contain a $ amount; make sure they are sample figures, not real client/supplier money (not failing on this).`);

if (problems.length) {
  console.error('\nPOSSIBLE LEAK INTO THE PUBLIC REPO — these newly added lines look like private data:');
  for (const p of problems) console.error('  - ' + p);
  console.error('\nKeep real emails, secrets and money figures out of this public repo (they live in ../CONTINUE_HERE.md,');
  console.error('../reports and the memory folder). If a match is a false alarm, add a line to scripts/public-repo-allow.txt.\n');
  process.exit(1);
}
console.log(`public-repo guard: OK — scanned ${added.length} added line(s), no leaked emails or secrets.`);
process.exit(0);
