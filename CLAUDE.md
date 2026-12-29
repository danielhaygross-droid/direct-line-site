# Direct Line — how to work here (repo copy: works on Erwin's computer AND in cloud sessions)

Erwin builds and runs the **Direct Line** client portal + admin dashboard (owner of the GitHub/Vercel: Daniel; client requests come via Shahar on WhatsApp). Work continuously; don't ask for permission for normal development steps — the user wants things done end to end.

## Start of every session
1. **Read `HANDOFF.md` (repo root) first** — Goal · Current state · Active files · Changes · Failed attempts · Next steps · Skills — and continue from it without asking Erwin to explain again.
2. **Keep it current:** every PR that ships (or work that stops halfway) also updates `HANDOFF.md` sections 2, 4, 5, 6 (and 7 if skills change), in the same PR. The file travels with the code, so the next session (local or cloud) sees it.
3. Older history: `docs/handoff/HISTORY.md` (newest on top), `git log`, the PR descriptions. Working rules learned with Erwin: `docs/handoff/RULES.md` (follow them). Subagents: `.claude/agents/`. **The repo is public:** never commit personal data (emails, usernames, phone numbers), login/security details or money figures; the full notes stay in `../CONTINUE_HERE.md` on Erwin's computer.
4. **Admin and portal code is one file per screen**: edit `src/admin/NN-*.js` / `src/portal/NN-*.js`, then run `node scripts/build-screens.mjs` (joins them into `dist/admin/admin.js` / `dist/portal/portal.js`). Never edit those two dist files by hand: `npm test` and GitHub fail if they aren't built from `src/`.
5. **Skills (19 Nov 2026, Erwin: every Direct Line session must know the skills we need):** QA, UX scans and every UI change → `direct-line-qa` (`.claude/skills/`: click every control on every screen, measure layout, all languages/widths; say which screens you did not check). Browser testing → `webapp-testing` (`.claude/skills/`, Anthropic, Apache 2.0). The full list and when to use each: `HANDOFF.md` section 7.

## Where you are
- **Erwin's computer:** the repo is `C:\Users\erwin\Downloads\Direct Line\direct-line-control\continuation` (git worktree). In Bash: `export PATH="$PATH:/c/Program Files/GitHub CLI"`. Code map: `graphify` (exe `/c/Users/erwin/AppData/Roaming/Python/Python314/Scripts/graphify.exe`, output `graphify-out/`, git-ignored): `graphify query "<question>"`, `graphify explain "<fn>"`; refresh after merges with `graphify update . && graphify cluster-only . --no-label`.
- **Erwin's computer, second clone (15 Dec 2026):** `%USERPROFILE%\Downloads\Direct Line\direct-line-site` (plain clone of this repo; Windows PowerShell 5.1, so no `&&`; Python is `python`). graphify is installed but not on PATH. Refresh after `git pull`: `$g = Join-Path (python -c "import sysconfig; print(sysconfig.get_path('scripts'))") "graphify.exe"` then `& $g update .` and `& $g cluster-only . --no-label`.
- **Cloud session:** you have only this repo. Run `npm ci` first. No `../CONTINUE_HERE.md`, no graphify, no local memory: `HANDOFF.md`, this file and `docs/handoff/` are the whole briefing. Some skills/connectors (Google Sheets, PDFs) may be missing; say so and do what the repo allows. Push a `claude/<name>` branch and open the PR as below.

## Shipping a change (do all of it, don't stop halfway)
- Branch from `origin/main` (`git fetch -q && git checkout -q -b claude/<name> origin/main`).
- Bump the `?v=` number in every HTML file that loads a changed JS/CSS file (`dist/admin/index.html`, `dist/portal/index.html`, `dist/index.html`, `dist/en/index.html`).
- New user-visible text → add Hebrew to `dist/p/i18n.js` (anchor line `'Needs cost': 'חסרה עלות',`; dynamic text goes in the regex list `const R = [`).
- Tests: `npm test` (screens built + unit tests) must pass; prefer adding or extending a behaviour check in `checks/` over tests that match code text. `npm run checks` runs all behaviour checks (`npm run checks:api` without a browser; `node scripts/run-checks.mjs <name>` for one). **Speed (17 Nov 2026):** before a PR run only the checks for what changed (`node scripts/run-checks.mjs --parallel=3 <names>`), not all of them: GitHub runs every check in 4 groups side by side (~10 min) before any merge. After adding a check, add its seconds to `scripts/check-times.json` so the groups stay even.
- **Always review the design**: for any UI change, render it with a `checks/check-*.mjs` script (PGlite + Playwright), take screenshots EN + HE at 1440 and 390 px (they land in the temp folder `direct-line-checks/<check>`), look at them and fix what looks off before shipping.
- **Test every update in every portal (Erwin, 6 Dec 2026, standing rule)**: before merging ANY PR that changes the admin, client portal, supplier portal or landing page, run the `update-tester` agent (`.claude/agents/update-tester.md`). It tests each change in every portal it claims (EN/HE or EN/中文, 1440 + 390), flags weak checks (a check must assert the visible result, not just "it opened") and ends with its own Suggestions (fixes + feature ideas). Merge only on ALL PASS; after merge it confirms the live versions. Then refresh graphify.
- **Numbers must add up**: any split shown next to a total (e.g. "without our fee · our fee") must add up to that total; add a check that asserts it.
- GitHub runs `.github/workflows/tests.yml` (unit + checks) on every PR: wait for **unit**, the four **checks (1/4)…(4/4)** groups and the Vercel check to pass before merging.
- Commit with a message file (`git commit -F file`), `git push -u origin <branch>`, then `gh pr create --repo danielhaygross-droid/direct-line-site --base main --head <branch> --title ... --body-file ...`, wait for the checks (`gh pr checks N --repo ...`), merge with `gh pr merge N --repo danielhaygross-droid/direct-line-site --merge`, then confirm the live `?v=` number with curl on https://direct-line-control.vercel.app.
- Use the commit/PR attribution lines the session's system reminder gives. Update `HANDOFF.md` in the same PR.

## Save usage (standard for every session)
- **Ponytail on every coding task** (Erwin, 17 Dec 2026): load the `ponytail` skill (`.claude/skills/ponytail/`, MIT, DietrichGebert) at the start of any code work and keep it on: smallest complete change, reuse what exists, never cut validation/security/tests.
- Graphify first (`graphify query "<question>"` from `continuation/`), then a tight Grep, then Read with offset/limit; never read whole `dist` bundles.
- Cheaper subagents when it fits (sonnet / haiku): `report-writer`, `design-reviewer`, `sheet-checker`, Explore. Do the building yourself.
- **Reports speak for Erwin (Erwin, 30 Dec 2026):** you are Erwin's assistant and make the end-of-day report in Erwin's stead. Erwin is the sender; Shahar and Daniel are the readers. Every line of the PDFs and the WhatsApp text is Erwin ("I") talking to them ("you", "Daniel, please add me..."), never a report written for Erwin and never about them in the third person ("waiting on Daniel", "a call with Daniel", "Daniel has access"). Don't tell them things they did or said themselves, and leave out small test/fix details only Erwin cares about. Before sending, reread it as Daniel.
- Use the skills and md files (`HANDOFF.md`, `docs/handoff/`, `.claude/skills/`) instead of re-deriving how things work.
- Page text (`get_page_text`, Playwright `innerText`) over screenshots; screenshots only for the final design look.
- Batch tool calls; run only the checks for the changed area, once, locally (GitHub runs the rest).
- Short replies.

## Gotchas
- Files use CRLF; Python edit scripts must keep line endings (`newline=''`, detect `\r\n`). Backslashes in shell heredocs get mangled — write scripts with the Write tool, or use `chr(92)`.
- Never inline `<script>` (CSP). Don't touch `claude/VERCEL_MIGRATION_STATUS.md` (another session edits it).
- Supplier Google Sheet id `1L_C87W4jrZGIIrT2Fg_cGowNi3R5fTehdDw8d-vpZag` — read it with the Google Sheets connector to verify live changes. Layout is in `server/supplier-sheet.mjs` / `server/quote-sheet.mjs`; never change columns without a safe one-time switch. Sheet-side changes reach the live sheet after Erwin presses "Check sheet now" in admin.

## Rules
- Never put passwords/secrets in files or chat; never type passwords into the live site.
- No permanent deletes of real data (archive/soft-delete instead). Never touch Byzroyal.
- Don't invent facts for clients (fees, times, promises) — ask or leave them out. Never show our fee/commission to clients.
- Client portal must stay simple; Hebrew and phone layouts matter as much as English desktop.
- Do all work in one session (don't start side sessions).
- Reply to Erwin in short, plain language: what changed, what was checked, what he must do.
