// One phone design (Erwin, 9 Dec 2026): the supplier portal frame is the standard. Admin at 390 gets the logo top bar and a
// bottom bar (Overview · Orders · + New order · Clients · More); the client portal follows the same frame. EN/HE, 390 + 1440.
//   node checks/check-phone-frame.mjs   (run from the repo root). Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'phone-frame');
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





// ---- check body: one phone frame (9 Dec 2026) ----
const { admin, client, id } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '5550001', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client));
const errors = [];
const L = { en: { overview: 'Overview', orders: 'Orders', new: 'New order', clients: 'Clients', more: 'More' }, he: { overview: 'סקירה', orders: 'הזמנות', new: 'חדשה', clients: 'לקוחות', more: 'עוד' } };

// 1. Admin (Control page) at 390: logo top bar, no ☰, bottom bar with 5 buttons that work.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(admin, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
  await page.goto(base + (lang === 'he' ? '/' : '/en/') + '#client-orders'); await page.waitForFunction(() => document.body.classList.contains('authenticated'));
  const frame = () => page.frame({ url: /\/admin\// });
  await page.waitForFunction(() => document.querySelector('#client-orders iframe')?.dataset.ready === 'true', null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => {
    const bar = document.querySelector('.phone-bar'), r = bar?.getBoundingClientRect(), vis = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
    return { bar: vis(bar), top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth,
      labels: [...document.querySelectorAll('.phone-bar [data-phone] span')].map(s => s.textContent), tall: [...document.querySelectorAll('.phone-bar [data-phone]')].map(b => Math.round(b.getBoundingClientRect().height)),
      small: [...document.querySelectorAll('.phone-bar span, .topbar-brand')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 12).length,
      cut: [...document.querySelectorAll('.phone-bar span')].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent),
      menu: vis(document.querySelector('.mobile-menu')), brand: vis(document.querySelector('.topbar-brand')),
      frameBottom: Math.round(document.querySelector('#client-orders iframe').getBoundingClientRect().bottom),
      current: document.querySelector('.phone-bar [aria-current=page] span')?.textContent };
  });
  assert.ok(m.bar && m.bottom === m.ih, tag + ' bottom bar fixed at the bottom ' + JSON.stringify(m));
  assert.deepEqual(m.labels, Object.values(L[lang]), tag + ' bottom bar buttons');
  assert.ok(m.tall.every(h => h >= 44) && m.small === 0 && m.cut.length === 0, tag + ' tap size 44+, text 12px+, nothing cut ' + JSON.stringify(m));
  assert.ok(!m.menu && m.brand, tag + ' logo in the top bar, no menu button');
  assert.ok(m.frameBottom <= m.top + 1, tag + ' admin page ends above the bottom bar ' + m.frameBottom + ' / ' + m.top);
  assert.ok(m.sw <= m.iw, tag + ' no sideways scroll');
  assert.equal(m.current, L[lang].overview, tag + ' Overview marked');
  const cover = await page.evaluate(() => { const t = document.querySelector('.phone-bar').getBoundingClientRect().top; return [...document.querySelectorAll('.toast, .whatsapp-dock')].filter(e => getComputedStyle(e).display !== 'none' && e.getClientRects().length && e.getBoundingClientRect().bottom > t + 1).map(e => e.className); });
  assert.deepEqual(cover, [], tag + ' toasts and the WhatsApp button sit above the bar');
  await page.screenshot({ path: path.join(out, `${tag}-admin-overview.png`) });
  // Orders
  await page.click('.phone-bar [data-phone=orders]'); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.querySelector('.phone-bar [aria-current=page] span')?.textContent), L[lang].orders, tag + ' Orders marked');
  assert.ok(await frame().locator('.profit-cell, .ord-row, table tbody tr, .order-card').first().isVisible(), tag + ' orders list shown');
  await page.screenshot({ path: path.join(out, `${tag}-admin-orders.png`) });
  // + New order opens the form, and the bar hides behind the open window
  await page.click('.phone-bar [data-phone=new]'); await page.waitForTimeout(900);
  assert.ok(await frame().locator('.drawer.open form, dialog[open] form, .drawer.open [name=orderRef]').first().isVisible(), tag + ' + New order opens the form');
  await page.screenshot({ path: path.join(out, `${tag}-admin-new-order.png`) });
  await frame().locator('.drawer.open [data-d-close], .drawer.open [data-close]').first().click().catch(() => {}); await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  // Clients
  await page.click('.phone-bar [data-phone=clients]'); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.querySelector('.phone-bar [aria-current=page] span')?.textContent), L[lang].clients, tag + ' Clients marked');
  // More opens the full menu with Claims, Products, Fees & settings, Daniel's stores
  await page.click('.phone-bar [data-phone=more]'); await page.waitForTimeout(500);
  const more = await page.evaluate(() => ({ open: document.body.classList.contains('menu-open'), exp: document.querySelector('.phone-bar [data-phone=more]').getAttribute('aria-expanded'),
    items: [...document.querySelectorAll('.sidebar .nav-item[data-client-tab]')].filter(b => b.getBoundingClientRect().right > 0 && b.getBoundingClientRect().left < innerWidth).map(b => b.dataset.clientTab) }));
  assert.ok(more.open && more.exp === 'true' && ['claims', 'products', 'settings'].every(k => more.items.includes(k)), tag + ' More opens the menu ' + JSON.stringify(more));
  await page.screenshot({ path: path.join(out, `${tag}-admin-more.png`) });
  await page.click('.sidebar .nav-item[data-client-tab=claims]'); await page.waitForTimeout(600);
  const after = await page.evaluate(() => ({ open: document.body.classList.contains('menu-open'), more: document.querySelector('.phone-bar [data-phone=more]').classList.contains('on') }));
  assert.ok(!after.open && after.more, tag + ' a More page closes the menu and marks More ' + JSON.stringify(after));
  await ctx.close();
}
console.log('PASS Admin at 390: logo top bar without ☰, bottom bar Overview · Orders · + New order · Clients · More; each button works, 44px taps, page ends above the bar (EN/HE)');

// 2. Desktop keeps the sidebar: no bottom bar at 1440.
for (const lang of ['en', 'he']) {
  const ctx = await session(admin, 1440), page = await ctx.newPage(); page.on('pageerror', e => errors.push(lang + '-1440 ' + e.message));
  await page.goto(base + (lang === 'he' ? '/' : '/en/') + '#client-orders'); await page.waitForFunction(() => document.body.classList.contains('authenticated')); await page.waitForTimeout(800);
  const d = await page.evaluate(() => ({ bar: getComputedStyle(document.querySelector('.phone-bar')).display, brand: getComputedStyle(document.querySelector('.topbar-brand')).display, side: document.querySelector('.sidebar').getBoundingClientRect().width }));
  assert.ok(d.bar === 'none' && d.brand === 'none' && d.side > 150, lang + '-1440 desktop unchanged ' + JSON.stringify(d));
  await ctx.close();
}
console.log('PASS Desktop (1440) unchanged: sidebar, no bottom bar (EN/HE)');
// 3. Client portal at 390: same frame. Logo top bar (no ☰), big page heading under it, bottom bar with More.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(client, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' client ' + e.message));
  await page.goto(`${base}/portal/?lang=${lang}#/home`); await page.waitForSelector('.tabs [data-tab=home]'); await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.phone-title')).display), 'none', tag + ' client: Home has its greeting, no extra heading');
  assert.equal(await page.evaluate(() => document.querySelector('.top-brand').innerText.trim()), 'direct↗line.', tag + ' client: logo reads left to right');
  await page.click('.tabs [data-tab=payments]'); await page.waitForTimeout(700);
  const m = await page.evaluate(() => {
    const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0, h1 = document.querySelector('.phone-title h1');
    const tabs = [...document.querySelectorAll('.tabs [data-tab]')];
    return { menu: vis(document.querySelector('.menu-btn')), brand: vis(document.querySelector('.top-brand')), h1: vis(h1) ? h1.textContent : null, h1size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
      topTitle: vis(document.querySelector('.top .title')), labels: tabs.map(t => t.textContent.trim()), tall: tabs.map(t => Math.round(t.getBoundingClientRect().height)),
      small: tabs.filter(t => parseFloat(getComputedStyle(t).fontSize) < 12).length, cut: tabs.filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent.trim()),
      sw: document.documentElement.scrollWidth, iw: innerWidth };
  });
  assert.ok(!m.menu && m.brand && !m.topTitle, tag + ' client: logo in the top bar, no menu button ' + JSON.stringify(m));
  assert.ok(m.h1 && m.h1size >= 22, tag + ' client: big page heading under the bar ' + JSON.stringify(m));
  assert.equal(m.labels.length, 6, tag + ' client: 6 bottom buttons ' + m.labels);
  assert.equal(m.labels[5], lang === 'he' ? 'עוד' : 'More', tag + ' client: More is last');
  assert.equal(m.labels[2], lang === 'he' ? 'חדשה' : 'New order', tag + ' client: short New label');
  assert.equal(await page.evaluate(() => window.DL.isoDay('2026-11-27').replace(/[\u2066\u2069]/g, '')), lang === 'he' ? '27/11/2026' : '27 Nov 2026', tag + ' one date style per language');
  assert.ok(m.tall.every(h => h >= 44) && m.small === 0 && m.cut.length === 0 && m.sw <= m.iw, tag + ' client: 44px taps, 12px+ text, nothing cut ' + JSON.stringify(m));
  await page.screenshot({ path: path.join(out, `${tag}-client-payments.png`) });
  await page.click('.tabs [data-tab=more]'); await page.waitForTimeout(500);
  const menu = await page.evaluate(() => ({ open: document.body.classList.contains('menu-open'), links: [...document.querySelectorAll('.side [data-nav]')].filter(a => { const r = a.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.height > 0; }).map(a => a.dataset.nav) }));
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.tabs')).display), 'none', tag + ' client: bottom bar hides under the open menu');
  assert.ok(menu.open && ['stores', 'products', 'guides', 'terms'].every(k => menu.links.includes(k)), tag + ' client: More opens the menu ' + JSON.stringify(menu));
  await page.screenshot({ path: path.join(out, `${tag}-client-more.png`) });
  await page.click('.side [data-nav=stores]'); await page.waitForTimeout(700);
  const st = await page.evaluate(() => ({ open: document.body.classList.contains('menu-open'), more: document.querySelector('.tabs [data-tab=more]').classList.contains('on'), h1: document.querySelector('.phone-title h1').textContent }));
  assert.ok(!st.open && st.more && st.h1, tag + ' client: a menu page closes the menu, marks More and sets the heading ' + JSON.stringify(st));
  await page.click('.tabs [data-tab=orders]'); await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() => document.querySelector('.tabs [data-tab=orders]').classList.contains('on') && !document.querySelector('.tabs [data-tab=more]').classList.contains('on')), tag + ' client: Orders marked');
  await page.screenshot({ path: path.join(out, `${tag}-client-orders.png`) });
  await ctx.close();
  const d = await session(client, 1440), p2 = await d.newPage(); p2.on('pageerror', e => errors.push(lang + '-1440 client ' + e.message));
  await p2.goto(`${base}/portal/?lang=${lang}#/home`); await p2.waitForSelector('.top .title'); await p2.waitForTimeout(500);
  const dk = await p2.evaluate(() => ({ tabs: getComputedStyle(document.querySelector('.tabs')).display, brand: getComputedStyle(document.querySelector('.top-brand')).display, pt: getComputedStyle(document.querySelector('.phone-title')).display, title: getComputedStyle(document.querySelector('.top .title')).display }));
  assert.ok(dk.tabs === 'none' && dk.brand === 'none' && dk.pt === 'none' && dk.title !== 'none', lang + '-1440 client desktop unchanged ' + JSON.stringify(dk));
  await d.close();
}
// Admin preview (?as=) hides the + New order FAB, so the bottom bar has 5 items, not 6: no empty cell on the right.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390-preview`, ctx = await session(admin, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' ' + e.message));
  await page.goto(`${base}/portal/?as=${id}&lang=${lang}#/home`); await page.waitForSelector('.preview-bar'); await page.waitForSelector('.tabs [data-tab=home]'); await page.waitForTimeout(700);
  const pv = await page.evaluate(() => {
    const bar = document.querySelector('.tabs'), br = bar.getBoundingClientRect();
    const tabs = [...bar.querySelectorAll('[data-tab]')].filter(t => getComputedStyle(t).display !== 'none');
    const fab = document.querySelector('.tabs .fab'), fabShown = fab && getComputedStyle(fab).display !== 'none';
    const rects = tabs.map(t => t.getBoundingClientRect());
    const cols = getComputedStyle(bar).gridTemplateColumns.split(' ').length;
    // direction-agnostic: the tabs must span the whole bar, no empty track on either side
    const gapL = Math.round(Math.min(...rects.map(r => r.left)) - br.left), gapR = Math.round(br.right - Math.max(...rects.map(r => r.right)));
    return { fabShown, cols, visible: tabs.length, gapL, gapR };
  });
  assert.ok(!pv.fabShown, tag + ': + New order hidden in preview');
  assert.equal(pv.cols, 5, tag + ': bottom bar has 5 columns in preview, got ' + pv.cols);
  assert.equal(pv.visible, 5, tag + ': 5 tabs shown in preview');
  assert.ok(pv.gapL <= 12 && pv.gapR <= 12, tag + ': tabs span the bar, no empty cell (gaps ' + pv.gapL + '/' + pv.gapR + 'px)');
  await page.screenshot({ path: path.join(out, `${tag}.png`) });
  await ctx.close();
}
console.log('PASS Client portal preview (?as=) at 390: no empty cell — bottom bar is 5 columns with the + New order FAB hidden (EN/HE)');
console.log('PASS Client portal at 390: logo top bar without ☰, big heading, bottom bar Home · Orders · + New order · Messages · Payments · More; More opens the menu; desktop unchanged (EN/HE)');

// 4. Supplier Orders search hint fits at 390 (QA 9 Dec 2026, P8), EN and 中文.
for (const lang of ['en', 'zh']) {
  const ctx = await session(admin, 390), page = await ctx.newPage();
  await page.goto(`${base}/supplier/?lang=${lang}#orders`); const q = page.locator('[data-q]'); await q.waitFor({ state: 'visible' });
  const fit = await q.evaluate(el => { const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(el); c.font = `${cs.fontSize} ${cs.fontFamily}`; return { need: c.measureText(el.placeholder).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), have: el.clientWidth, hint: el.placeholder }; });
  assert.ok(fit.need <= fit.have, lang + '-390 supplier search hint fits ' + JSON.stringify(fit));
  await ctx.close();
}
console.log('PASS Supplier search hint fits at 390 (EN/中文)');
assert.deepEqual(errors, [], 'no page errors');
await browser.close(); server.close(); process.exit(0);
