// Admin polish (Erwin, 18 Dec 2026: "polish only"): the Control page's menu names stay on one line, the active item shows its gold
// marker inside the menu, "Log out" never squeezes the status text, Hebrew labels use the normal font, search + Remind supplier sit
// side by side on wide screens, and dark mode is navy like the screens inside. EN/HE 1440 + 390, light + dark (1440).
//   node checks/check-admin-look.mjs   (run from the repo root). Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { pg, DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'admin-look');
await mkdir(out, { recursive: true });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/test-admin.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html data-theme=light><body style=margin:0><iframe name=admin src="/admin/?lang=${url.searchParams.get('lang') || 'en'}" style="width:100%;height:100vh;border:0"></iframe></body></html>`); return; }
  if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const resp = await route(new Request(url, { method: req.method, headers: req.headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) }), { db: DB, env });
      res.writeHead(resp.status, Object.fromEntries(resp.headers)); res.end(Buffer.from(await resp.arrayBuffer())); return;
    }
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const data = await readFile(path.join(root, file));
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream', 'content-security-policy': "default-src 'self'; connect-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'" });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };





const { admin } = await seed();
const errors = [];
const rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
for (const theme of ['light', 'dark']) for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
  if (theme === 'dark' && w === 390) continue;
  const tag = `${lang}-${w}-${theme}`, ctx = await session(admin, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' ' + e.message));
  await page.goto(base + (lang === 'he' ? '/' : '/en/') + '#client-orders'); await page.waitForFunction(() => document.body.classList.contains('authenticated'));
  await page.waitForFunction(() => document.querySelector('#client-orders iframe')?.dataset.ready === 'true', null, { timeout: 20000 });
  await page.waitForTimeout(800);
  if (theme === 'dark') { for (const f of page.frames()) await f.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }).catch(() => {}); await page.waitForTimeout(400); }
  const ui = page.frame({ url: /\/admin\// });
  if (w === 1440) {
    const m = await page.evaluate(() => {
      const side = document.querySelector('.sidebar').getBoundingClientRect(), nav = document.querySelector('.sidebar nav').getBoundingClientRect();
      const items = [...document.querySelectorAll('.sidebar .nav-item>span')].filter(s => s.offsetParent).map(s => ({ t: s.textContent, h: s.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(s).lineHeight) || 24 }));
      const act = document.querySelector('.sidebar .nav-item.active'), mk = getComputedStyle(act, '::before'), ar = act.getBoundingClientRect();
      const foot = document.querySelector('.sidebar-foot'), ft = foot.querySelector('strong').getBoundingClientRect(), fb = foot.querySelector('button').getBoundingClientRect();
      return { items, mark: { w: parseFloat(mk.width), bg: mk.backgroundColor, left: mk.left, right: mk.right, inNav: ar.left >= nav.left - 1 && ar.right <= nav.right + 1 }, footOverlap: !(fb.top >= ft.bottom - 1 || fb.right <= ft.left || fb.left >= ft.right), strongLines: Math.round(ft.height / (parseFloat(getComputedStyle(foot.querySelector('strong')).lineHeight) || 21)),
        groupFont: getComputedStyle(document.querySelector('.nav-group-title')).fontFamily, bg: getComputedStyle(document.body).backgroundColor };
    });
    for (const i of m.items) assert.ok(i.h <= i.lh * 1.5, `${tag}: menu name "${i.t}" on one line (height ${i.h})`);
    const [r, g, b] = rgb(m.mark.bg); assert.ok(m.mark.w >= 2 && r > b + 40 && m.mark.inNav, `${tag}: gold marker on the active menu item, inside the menu ` + JSON.stringify(m.mark));
    assert.equal(m.footOverlap, false, tag + ': Log out does not sit on the status text'); assert.equal(m.strongLines, 1, tag + ': "System online" on one line');
    if (lang === 'he') assert.ok(!/Plex Mono/i.test(m.groupFont), tag + ': Hebrew menu group title in the normal font ' + m.groupFont);
    if (theme === 'dark') { const [br, bg2, bb] = rgb(m.bg); assert.ok(bb > bg2 && bb > br, tag + ': dark mode is navy (blue above green) ' + m.bg); }
    const row = await ui.evaluate(() => { const s = document.querySelector('[data-adm-head] .gs, [data-adm-head] .gs-field'), b = document.querySelector('[data-remind-supplier]'); if (!s || !b) return null; const a = s.getBoundingClientRect(), c = b.getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (c.top + c.bottom) / 2); });
    assert.ok(row !== null && row < 6, `${tag}: search and Remind supplier side by side (${row})`);
  } else {
    const sw = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(sw <= 391, tag + ': no sideways scroll ' + sw);
  }
  await page.screenshot({ path: path.join(out, `${tag}.png`) });
  await ctx.close(); console.log('PASS', tag);
}
assert.deepEqual(errors, [], 'no page errors');
await browser.close(); server.close(); process.exit(0);
