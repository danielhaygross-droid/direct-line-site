// Check: the supplier portal has its own TEAL identity (modernize sprint, 13 Dec 2026).
// The three portals used to share one dark logo header and differ only by a label; the supplier top bar's active tab
// was a neutral grey pill. Now the supplier nav carries a teal accent (active tab tint + teal underline, teal brand
// arrow, teal avatar), WHILE the "yours to fill in" data columns stay GOLD (legend: "Gold columns are yours to fill in").
// Asserts the VISIBLE result: the active-tab underline / brand arrow / bottom-bar active link are teal (green+blue
// dominant), the gold legend swatch is still warm gold (red dominant) so teal≠gold, and the active-tab text + avatar
// initial clear WCAG AA (>=4.5:1). English + 中文 at 1440 + 390 px, plus a dark-mode shot.
//   node checks/check-supplier-identity.mjs      (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real supplier portal in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'supplier-identity');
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
  } catch (e) { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };

const { admin, client } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '4221900002', itemTitle: 'Wool felt slippers', buyerName: 'Jane Buyer', address1: '1 Sample St', city: 'Austin', destination: 'US', etsyUrl: 'https://example.com/i', photos: [{ filename: 'p.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=' }] }, client));
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;

// Reads the nav accent + gold legend and checks contrast. All colors returned as rgb() strings.
const audit = (phone) => {
  const top = document.querySelector('.sp-top');
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const bodyBg = rgba(getComputedStyle(document.body).backgroundColor);
  const ratio = (fg, bgEl) => { const bg = over(rgba(getComputedStyle(bgEl).backgroundColor), bodyBg); const f = over(rgba(getComputedStyle(fg).color), bg); const l1 = lum(f), l2 = lum(bg); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const r = {};
  const brandB = document.querySelector('.sp-home .brand b');
  r.brandB = brandB ? getComputedStyle(brandB).color : '';
  const ava = document.querySelector('.sp-ava');
  if (ava) { const cs = getComputedStyle(ava); const bg = over(rgba(cs.backgroundColor), bodyBg), fg = over(rgba(cs.color), bg); r.avaInk = cs.color; r.avaBg = cs.backgroundColor; r.avaR = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05); }
  const leg = document.querySelector('.sp-legend i.g');
  r.goldSwatch = leg ? getComputedStyle(leg).backgroundColor : '';
  if (phone) {
    const on = document.querySelector('.sp-bottom a[aria-current=page]');
    r.activeKind = 'bottom'; r.activeInk = on ? getComputedStyle(on).color : ''; r.activeR = on ? ratio(on, on) : 99;
  } else {
    const on = document.querySelector('.sp-tab[aria-current=page]');
    r.activeKind = 'tab';
    r.activeInk = on ? getComputedStyle(on).color : '';
    r.underline = on ? getComputedStyle(on, '::after').backgroundColor : '';
    r.activeR = on ? ratio(on, on) : 99;
  }
  return r;
};

// Parse "rgb(r, g, b)" -> [r,g,b]; teal = green & blue clearly above red; warm gold = red above green & blue.
const ch = s => (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
const isTeal = s => { const [r, g, b] = ch(s); return g > r + 12 && b > r + 12; };
const isGold = s => { const [r, g, b] = ch(s); return r > g + 12 && r > b + 12; };

try {
  for (const lang of ['en', 'zh']) for (const [width, theme] of [[1440, 'light'], [390, 'light'], [1440, 'dark']]) {
    const tag = `${lang}-${width}-${theme}`, phone = width < 860;
    const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: sup.split('=')[0], value: decodeURIComponent(sup.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-chips');
    await page.waitForSelector('.sp-legend', { state: 'attached' }).catch(() => {});
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(400);
    const r = await page.evaluate(audit, phone);

    // Teal identity on the nav
    assert.ok(isTeal(r.brandB), `${tag}: brand arrow is teal (got ${r.brandB})`);
    if (phone) {
      assert.ok(isTeal(r.activeInk), `${tag}: bottom-bar active link is teal (got ${r.activeInk})`);
    } else {
      assert.ok(isTeal(r.underline), `${tag}: active-tab underline is teal (got ${r.underline})`);
      assert.ok(r.activeR >= 4.5, `${tag}: active-tab text clears AA (${r.activeR.toFixed(2)})`);
    }
    // Avatar is teal-tinted and its initial clears AA
    assert.ok(isTeal(r.avaBg) || isTeal(r.avaInk), `${tag}: avatar is teal (bg ${r.avaBg}, ink ${r.avaInk})`);
    assert.ok(r.avaR >= 4.5, `${tag}: avatar initial clears AA (${r.avaR.toFixed(2)})`);
    // Gold "yours to fill in" columns are kept: the legend swatch is still warm gold, distinct from the teal accent
    assert.ok(isGold(r.goldSwatch), `${tag}: gold column legend swatch is still gold (got ${r.goldSwatch})`);

    await page.screenshot({ path: path.join(out, `${tag}.png`) });
    assert.deepEqual(errors, [], tag); await ctx.close();
    console.log('PASS', tag, `${r.activeKind} active AA ${Number(r.activeR).toFixed(1)}, avatar AA ${Number(r.avaR).toFixed(1)}, gold ${r.goldSwatch}`);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
