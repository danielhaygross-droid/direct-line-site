// Phone menus and tap sizes (9 Dec 2026, Erwin: the admin menu did not close when tapping outside; QA P1-P5).
// Admin/store menu, admin side panel, client menu, supplier chips/language/bell at 390 px, EN/HE/中文; desktop shell unchanged.
//   node checks/check-phone-menus.mjs   (run from the repo root). Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'phone-menus');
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


// ---- check body: phone menus and tap sizes (9 Dec 2026) ----
const { admin, client } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
ok(await call('/orders', 'POST', { storeId: store.id, orderRef: 'SHOP-77', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [{ filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') }] }, client));
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const errors = [];
const cv = (f, sel) => f.evaluate(s => { const e = document.querySelector(s); return e ? getComputedStyle(e).contentVisibility : 'none'; }, sel);
const vis = (f, sel) => f.evaluate(s => { const e = document.querySelector(s); return e ? getComputedStyle(e).visibility : 'none'; }, sel);

// 1. Admin / store dashboard menu (the shell): tap outside, Esc and picking a page close it; closed = inert. Desktop unchanged.
for (const lang of ['en', 'he']) {
  const shell = lang === 'he' ? '/' : '/en/';
  for (const w of [390, 1440]) {
    const tag = `${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' shell ' + e.message));
    await page.goto(base + shell); await page.waitForFunction(() => document.body.classList.contains('authenticated')); await page.waitForTimeout(600);
    if (w === 1440) {
      assert.ok(await page.locator('.sidebar').isVisible(), tag + ' sidebar shows on desktop');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.menu-scrim')).display), 'none', tag + ' no dim layer on desktop');
      assert.equal(await page.evaluate(() => document.querySelector('.sidebar').inert), false, tag + ' desktop sidebar usable');
      await page.screenshot({ path: path.join(out, `${tag}-shell.png`) });
      await page.locator('.sidebar [data-client-tab=calculator]').click(); // its own menu entry opens the calculator itself
      let shown = false; for (let i = 0; i < 50 && !shown; i++) { await page.waitForTimeout(200); for (const f of page.frames()) if (await f.locator('[data-ship-root] [data-calc] [name=rurl]').isVisible().catch(() => false)) shown = true; }
      assert.ok(shown, tag + ' the Calculator menu entry shows the calculator');
      assert.ok(await page.locator('.sidebar [data-client-tab=calculator]').evaluate(e => e.classList.contains('active')), tag + ' the Calculator entry is the marked one');
      await ctx.close(); continue;
    }
    assert.equal(await page.evaluate(() => document.querySelector('.sidebar').inert), true, tag + ' closed menu is out of the keyboard order');
    const open = async () => { await page.locator('.phone-bar [data-phone=more]:visible, .mobile-menu:visible').first().click(); await page.waitForTimeout(350); assert.ok(await page.evaluate(() => document.body.classList.contains('menu-open')), tag + ' menu opens'); assert.equal(await page.locator('.phone-bar [data-phone=more]:visible, .mobile-menu:visible').first().getAttribute('aria-expanded'), 'true'); };
    const closed = async how => { await page.waitForTimeout(350); assert.ok(!(await page.evaluate(() => document.body.classList.contains('menu-open'))), tag + ' menu closes by ' + how); assert.equal(await page.locator('.phone-bar [data-phone=more]:visible, .mobile-menu:visible').first().getAttribute('aria-expanded'), 'false', tag + ' aria-expanded after ' + how); };
    await open();
    await page.locator('.phone-bar [data-phone=more]:visible').click(); await closed('tapping More again');   // More toggles the menu shut
    await open();
    assert.equal(await page.evaluate(() => { const t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); const d = getComputedStyle(t).display; t.remove(); return d; }), 'none', tag + ' sign-in toast hidden while the menu is open');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.menu-scrim')).opacity), '1', tag + ' page dims behind the open menu');
    assert.equal(await page.evaluate(() => document.querySelector('.sidebar').inert), false, tag + ' open menu usable');
    await page.screenshot({ path: path.join(out, `${tag}-shell-menu-open.png`) });
    const lastItem = page.locator('.sidebar .nav-item:visible').last(); await lastItem.scrollIntoViewIfNeeded(); const lb = await lastItem.boundingBox(), fb = await page.locator('.sidebar-foot').boundingBox();
    assert.ok(lb.y + lb.height <= fb.y + 1, tag + ' last menu item not hidden under the System active card: ' + JSON.stringify([lb, fb]));
    const sb = await page.locator('.sidebar').boundingBox(), x = sb.x > 100 ? 20 : 370;   // tap the dimmed page beside the menu (over the admin frame)
    await page.mouse.click(x, 600); await closed('tapping outside');
    await page.screenshot({ path: path.join(out, `${tag}-shell-menu-closed.png`) });
    await open(); await page.keyboard.press('Escape'); await closed('Esc');
    await open(); await page.locator('.sidebar .nav-item:visible').nth(1).click(); await closed('picking a page');
    await ctx.close();
  }
}
console.log('PASS Admin menu on phones: tapping outside, Esc or picking a page closes it; dimmed page behind it; closed menu skipped by the keyboard; desktop unchanged (EN/HE)');

// 2. Admin side panel: closed = hidden (no grey strip at the edge, no keyboard focus), open = shown. Card pickers 44 px on phones.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(admin, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=overview]'); await page.waitForTimeout(700);
  assert.ok(['none', 'hidden'].includes(await vis(ui, '.drawer')), tag + ' no side panel showing at the start');
  const sel = await ui.locator('.kpi-period select').first().boundingBox(); assert.ok(sel.height >= 44, tag + ' card picker is ' + sel.height + ' px tall');
  await page.screenshot({ path: path.join(out, `${tag}-admin-overview.png`) });
  await ui.locator('[data-tab=orders]:visible').first().click(); await page.waitForTimeout(600);
  await ui.locator('[data-open-order]:visible').first().click(); await page.waitForTimeout(600);
  assert.equal(await cv(ui, '.drawer.open'), 'visible', tag + ' open side panel shows'); assert.ok(await ui.locator('.drawer.open h2').isVisible(), tag + ' open side panel shows the order');
  await ui.locator('.drawer.open [data-close], .drawer.open .icon-btn[aria-label]').first().click(); await page.waitForTimeout(600);
  assert.equal(await cv(ui, '.drawer'), 'hidden', tag + ' side panel hidden again after closing'); assert.equal(await ui.locator('.drawer button:visible').count(), 0, tag + ' no buttons of the closed panel reachable');
  assert.equal(await ui.evaluate(() => getComputedStyle(document.querySelector('.drawer')).boxShadow), 'none', tag + ' closed side panel casts no shadow (no grey strip at the edge)');
  await page.screenshot({ path: path.join(out, `${tag}-admin-orders.png`) });
  await ctx.close();
}
console.log('PASS Admin phones: closed side panel hidden (no shadow strip), opens and closes; card pickers 44 px (EN/HE)');
for (const lang of ['en', 'he']) {
  const tag = `${lang}-1440`, ctx = await session(admin, 1440), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=overview]'); await page.waitForTimeout(900);
  const sel = await ui.locator('.kpi-period select').first().boundingBox(); assert.equal(Math.round(sel.height), 34, tag + ' card picker is 34 px on desktop');
  if (lang === 'he') {
    const notes = await ui.locator('[data-profit-chart] .mc-key[title]').evaluateAll(b => b.map(x => x.title));
    assert.ok(notes.includes('עמלות מלקוחות + חלק הספק + מנויים'), tag + ' profit note in Hebrew: ' + notes);
    await ui.locator('[data-tab=clients]:visible').first().click(); await page.waitForTimeout(700);
    const th = await ui.locator('th[title]').evaluateAll(b => b.map(x => x.title));
    assert.ok(th.includes('חויב פחות מה שהתקבל') && th.includes('החיוב פחות העמלה שלנו: העלות של הספק'), tag + ' client table notes in Hebrew: ' + th);
  }
  await page.screenshot({ path: path.join(out, `${tag}-admin-overview.png`) }); await ctx.close();
}
console.log('PASS Admin desktop: card pickers 34 px; profit and client table hover notes in Hebrew');

// 3. Client portal menu: closed = hidden for the keyboard; tap outside closes it.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(client, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' portal ' + e.message));
  await page.goto(`${base}/portal/?lang=${lang}#/orders`); await page.waitForSelector('.tabs [data-tab=more]'); await page.waitForTimeout(700);
  assert.equal(await vis(page, '.side'), 'hidden', tag + ' closed client menu hidden');
  await page.locator('.tabs [data-tab=more]').click(); await page.waitForTimeout(400);
  assert.equal(await vis(page, '.side'), 'visible', tag + ' open client menu shows');
  await page.screenshot({ path: path.join(out, `${tag}-client-menu-open.png`) });
  const sb = await page.locator('.side').boundingBox(); await page.mouse.click(sb.x > 100 ? 20 : 370, 600); await page.waitForTimeout(400);
  assert.equal(await vis(page, '.side'), 'hidden', tag + ' client menu closes by tapping outside');
  await page.locator('[data-bell]:visible').first().click(); await page.waitForTimeout(400);
  const all = await page.locator('[data-dln-all]').boundingBox(); assert.ok(all && all.height >= 44, tag + ' bell Mark all as read is ' + (all && all.height) + ' px tall');
  await ctx.close();
}
console.log('PASS Client portal phones: menu hidden when closed, opens, closes by tapping outside; bell Mark all as read 44 px (EN/HE)');

// 4. Supplier portal: filter chips and the language switch are 44 px; the bell list stays on the screen.
for (const lang of ['en', 'zh']) {
  const tag = `${lang}-390`, ctx = await session(sup, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' supplier ' + e.message));
  await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-chips .sp-chip'); await page.waitForTimeout(600);
  const chips = await page.locator('.sp-chips .sp-chip:visible').evaluateAll(b => b.map(x => [x.getBoundingClientRect().height, parseFloat(getComputedStyle(x).fontSize)]));
  assert.ok(chips.length && chips.every(([h, f]) => h >= 44 && f >= 12), tag + ' filter chips 44 px, text 12 px or more: ' + JSON.stringify(chips));
  const langs = await page.locator('.sp-lang button').evaluateAll(b => b.map(x => x.getBoundingClientRect().height));
  assert.ok(langs.every(h => h >= 44), tag + ' language buttons 44 px: ' + langs);
  await page.screenshot({ path: path.join(out, `${tag}-supplier-orders.png`) });
  await page.locator('.sp-bell summary').click(); await page.waitForTimeout(300);
  const m = await page.locator('.sp-bell .sp-menu').boundingBox();
  assert.ok(m && m.x >= 0 && m.x + m.width <= 390 + 0.5, tag + ' bell list stays on the screen: ' + JSON.stringify(m));
  await page.screenshot({ path: path.join(out, `${tag}-supplier-bell.png`) });
  await ctx.close();
}
console.log('PASS Supplier phones: filter chips and language switch 44 px, bell list on screen (EN/中文)');
assert.deepEqual(errors, [], 'no page errors');
await browser.close(); server.close(); process.exit(0);
