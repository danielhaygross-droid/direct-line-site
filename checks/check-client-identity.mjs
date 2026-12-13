// Check: the client portal has its own LIGHT-rail identity (modernize sprint, 12 Dec 2026).
// The client shell used to copy the admin dark navy sidebar; now .side is a light white/surface rail with navy
// ink and small gold accents, so the client portal reads as a different product from the admin control room.
// Asserts the VISIBLE result: in light mode the rail is a light surface (not the old navy), the brand arrow and the
// active-item marker are gold, and the rail's nav + ink text clear WCAG AA (>=4.5:1) against the rail — EN + HE at
// 1440 and 390 px, plus a dark-mode shot. Screenshots land in direct-line-checks/client-identity.
//   node checks/check-client-identity.mjs      (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real client portal in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'client-identity');
await mkdir(out, { recursive: true });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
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

const { client } = await seed();

// Reads the sidebar's look and checks its text clears WCAG AA against the rail surface.
const audit = () => {
  const side = document.getElementById('side');
  const cs = getComputedStyle(side);
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const lum = c => { const v = rgb(c).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const probe = v => { const i = document.createElement('i'); i.style.color = `var(${v})`; side.appendChild(i); const c = getComputedStyle(i).color; i.remove(); return c; };
  const bg = cs.backgroundColor;
  const on = side.querySelector('.nav a.on'), navA = side.querySelector('.nav a:not(.on)') || side.querySelector('.nav a'), brandB = side.querySelector('.brand b');
  const helpA = side.querySelector('.help a'), helpBox = side.querySelector('.help');
  const b = side.getBoundingClientRect();
  return {
    bg, bgLum: lum(bg),
    navL: ratio(getComputedStyle(navA).color, bg),
    inkL: ratio(cs.color, bg),
    helpL: helpA && helpBox ? ratio(getComputedStyle(helpA).color, getComputedStyle(helpBox).backgroundColor) : 99,
    box: { left: b.left, width: b.width }, vw: window.innerWidth,
    marker: on ? getComputedStyle(on, '::before').backgroundColor : '',
    brandB: brandB ? getComputedStyle(brandB).color : '',
    gold: probe('--gold'), gold2: probe('--gold-2'),
    links: side.querySelectorAll('.nav a').length,
    brand: side.querySelector('.brand')?.innerText.trim() || '',
    visible: cs.visibility,
  };
};

try {
  for (const lang of ['en', 'he']) for (const [width, theme] of [[1440, 'light'], [390, 'light'], [1440, 'dark']]) {
    const tag = `${lang}-${width}-${theme}`, ctx = await session(client, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/home`); await page.waitForSelector('[data-nav]', { state: 'attached' });
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(400);
    if (width < 860) { await page.click('[data-menu]:visible'); await page.waitForTimeout(350); }  // open the drawer with the real (visible) menu button
    const r = await page.evaluate(audit);
    const goldWanted = theme === 'dark' ? r.gold : r.gold2;
    assert.ok(!r.bg.includes('rgb(17, 27, 39)') && !r.bg.includes('rgb(7, 12, 18)'), `${tag}: NOT the old navy rail (got ${r.bg})`);
    if (theme === 'light') assert.ok(r.bgLum > 0.7, `${tag}: light rail surface (lum ${r.bgLum.toFixed(2)}, bg ${r.bg})`);
    else assert.ok(r.bgLum < 0.2, `${tag}: dark rail follows the theme (lum ${r.bgLum.toFixed(2)})`);
    assert.equal(r.marker, goldWanted, `${tag}: active marker is gold (got ${r.marker}, want ${goldWanted})`);
    assert.equal(r.brandB, goldWanted, `${tag}: brand arrow is gold (got ${r.brandB}, want ${goldWanted})`);
    assert.ok(r.navL >= 4.5, `${tag}: nav text clears AA on the rail (${r.navL.toFixed(2)})`);
    assert.ok(r.inkL >= 4.5, `${tag}: brand/me ink clears AA on the rail (${r.inkL.toFixed(2)})`);
    assert.ok(r.helpL >= 4.5, `${tag}: help link clears AA on the help card (${r.helpL.toFixed(2)})`);
    assert.ok(r.links >= 3 && /line/i.test(r.brand), `${tag}: brand + nav render (${r.links} links, "${r.brand}")`);
    if (width < 860) { assert.equal(r.visible, 'visible', `${tag}: drawer shows when the real menu button is clicked`); assert.ok(r.box.width > 0 && r.box.left >= -2 && r.box.left < r.vw, `${tag}: drawer is on-screen (left ${r.box.left.toFixed(0)}, width ${r.box.width.toFixed(0)}, vw ${r.vw})`); }
    await page.screenshot({ path: path.join(out, `${tag}.png`) });
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag, `nav ${r.navL.toFixed(1)} ink ${r.inkL.toFixed(1)} help ${r.helpL.toFixed(1)}`);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
