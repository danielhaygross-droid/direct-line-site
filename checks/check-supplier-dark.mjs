// Supplier portal dark mode (3 Dec 2026): the moon / sun button in the top bar switches light / dark, the choice is kept
// after a reload (applied before paint by /supplier/boot.js), text stays readable on Orders, Billing and the calculator.
// English + 中文, 1440 + 390 px.
//   node checks/check-supplier-dark.mjs
// Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome. No live data.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'supplier-dark');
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
ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '4221900001', itemTitle: 'Wool felt slippers', buyerName: 'Jane Buyer', address1: '1 Sample St', city: 'Austin', destination: 'US', etsyUrl: 'https://example.com/i', photos: [{ filename: 'p.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=' }] }, client));
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
// contrast of the text against the page, both as rgb() strings
const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
try {
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 950 }, reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: sup.split('=')[0], value: decodeURIComponent(sup.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/supplier/?lang=${lang}`); await page.waitForSelector('.sp-chips');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light', `${tag}: starts light`);
    const ava = () => page.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
      const lum = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const e = document.querySelector('.sp-ava'), cs = getComputedStyle(e), bg = over(rgba(cs.backgroundColor), rgba(getComputedStyle(document.body).backgroundColor)), fg = over(rgba(cs.color), bg);
      const l1 = lum(fg), l2 = lum(bg); return { color: cs.color, bg: cs.backgroundColor, r: (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05) };
    });
    { const a = await ava(); assert.ok(a.r >= 4.5, `${tag}: light avatar initial ${a.color} on ${a.bg} (${a.r.toFixed(2)})`); }
    const btn = page.locator('.sp-top [data-theme-toggle]');
    assert.equal(await btn.count(), 1, `${tag}: one light / dark button in the top bar`);
    const box = await btn.boundingBox(); assert.ok(box.width >= 40 && box.height >= 40, `${tag}: button big enough to tap: ${box.width}x${box.height}`);
    await btn.click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', `${tag}: dark after a click`);
    await page.reload(); await page.waitForSelector('.sp-chips');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', `${tag}: still dark after a reload`);
    { const a = await ava(); assert.ok(a.r >= 4.5, `${tag}: dark avatar initial ${a.color} on ${a.bg} (${a.r.toFixed(2)})`); }
    for (const [hash, name] of [['#orders', 'orders'], ['#billing', 'billing'], ['#calculator', 'calculator']]) {
      await page.goto(`${base}/supplier/?lang=${lang}${hash}`); await page.waitForTimeout(700);
      const c = await page.evaluate(() => { const bg = getComputedStyle(document.body).backgroundColor, main = document.querySelector('#sp-main') || document.body;
        const els = [...main.querySelectorAll('h1,h2,h3,p,td,th,label,span,b')].filter(e => e.offsetWidth && e.textContent.trim() && !e.closest('.calc-out,.sp-badge,button'));
        return { bg, colors: [...new Set(els.slice(0, 60).map(e => getComputedStyle(e).color))] }; });
      assert.ok(lum(c.bg) < 0.05, `${tag} ${name}: dark page background ${c.bg}`);
      for (const col of c.colors) assert.ok(ratio(col, c.bg) >= 3, `${tag} ${name}: text ${col} readable on ${c.bg} (${ratio(col, c.bg).toFixed(2)})`);
      await page.screenshot({ path: path.join(out, `${tag}-dark-${name}.png`), fullPage: false });
    }
    await page.locator('.sp-top [data-theme-toggle]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('dl_supplier_theme')), 'light', `${tag}: back to light, saved`);
    assert.deepEqual(errors, [], `${tag}: no page errors`);
    await ctx.close();
  }
  // Orders toolbar + top nav at desktop / tablet / small-laptop widths (9 Dec 2026 live QA):
  //  - the search box must be wide enough AND its placeholder text must actually fit (measured with
  //    the input's own font — placeholder text does not count toward scrollWidth, so a width check
  //    alone misses a clipped placeholder like "Order number, shop, pro…" / "订单、");
  //  - the top nav must not overflow its own box (EN "Billing" was cut to "Billi" at ~1114 px).
  const PH = { en: 'Order, shop or tracking', zh: '订单、店铺或物流单号' };
  const ARIA = { en: 'Order number, shop, product or tracking', zh: '订单号、店铺、商品或运单号' };
  for (const lang of ['en', 'zh']) for (const w of [390, 760, 900, 1140, 1440]) {
    const tag = `${lang}-${w}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: sup.split('=')[0], value: decodeURIComponent(sup.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage();
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-search input');
    const m = await page.evaluate(() => {
      const i = document.querySelector('.sp-search input'), cs = getComputedStyle(i);
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = cs.font && cs.font !== '' ? cs.font : `${cs.fontSize} ${cs.fontFamily}`;
      const textW = cv.measureText(i.placeholder).width;
      const innerW = i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const nav = document.querySelector('.sp-nav');
      const ns = getComputedStyle(nav), faded = (ns.maskImage && ns.maskImage !== 'none') || (ns.webkitMaskImage && ns.webkitMaskImage !== 'none');
      return { w: i.clientWidth, placeholder: i.placeholder, aria: i.getAttribute('aria-label'), textW, innerW, navScrolls: nav.scrollWidth > nav.clientWidth + 1, faded };
    });
    // Placeholder is always the short string (so a resize/rotate can't bring back a clipped long one); the full text lives in aria-label.
    assert.equal(m.placeholder, PH[lang], `${tag}: short placeholder`);
    assert.equal(m.aria, ARIA[lang], `${tag}: full aria-label kept`);
    assert.ok(m.w >= 160, `${tag}: search box wide enough (${m.w}px, need ≥160)`);
    assert.ok(m.textW <= m.innerW + 1, `${tag}: search placeholder "${m.placeholder}" fits (${m.textW.toFixed(0)}px text ≤ ${m.innerW.toFixed(0)}px box)`);
    // Below ~860px the top bar can't hold brand + 6 tabs + language/theme/bell/avatar, so the nav
    // scrolls sideways by design; from 900px up it must fit without cutting a label (EN "Billing").
    if (w >= 900) assert.ok(!m.navScrolls, `${tag}: top nav not clipped (EN "Billing" was cut to "Billi")`);
    // EN at 760px is the width where the nav genuinely overflows: it MUST scroll AND carry the edge-fade hint.
    if (lang === 'en' && w === 760) { assert.ok(m.navScrolls, `${tag}: nav scrolls at 760`); assert.ok(m.faded, `${tag}: scrolling nav has an edge-fade hint`); }
    await ctx.close();
  }
  console.log('PASS supplier dark mode: toggle, kept after reload, readable on Orders / Billing / Calculator (EN + 中文, 1440 + 390); search placeholder fits + top nav not clipped at 760/900/1140');
} finally { await browser.close(); server.close(); }
