// Supplier portal, phase 2 screens (work queue) (docs/supplier-portal.md): sign in, Billing, one client's billing, change password
// (English + 中文, 1440 + 390 px) and the admin's Supplier logins / Supplier share payments (English + Hebrew).
//   node checks/check-supplier-portal.mjs   (run from the repo root)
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'supplier-queue-ui');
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
  } catch (e) { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); if (cookie) await ctx.addCookies([{ name: cookie.split('=')[0], value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const FEE = 0.37;
const { admin, client, id } = await seed();
ok(await call('/admin/users/' + id, 'POST', { commissionPerOrder: FEE, name: 'Juniper & Co. Handmade' }, admin));
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const mk = async (ref, extra = {}) => ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, itemTitle: 'Wool felt slippers', variant: 'EU 41 / Chestnut', buyerName: 'Jane Buyer', buyerPhone: '+1 555 0100', address1: '1 Sample St', city: 'Austin', region: 'TX', postalCode: '78701', destination: 'US', etsyUrl: 'https://example.com/' + ref, notes: 'Please wrap each pair separately.', giftMessage: 'Happy birthday!', photos: [photo], ...extra }, client)).order.id;
const ids = [];
for (let i = 1; i <= 5; i++) ids.push(await mk('4221' + (900000 + i), { destination: ['US', 'DE', 'UK', 'AU', 'CA'][i - 1] }));
const multi = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '4221999999', buyerName: 'Sam Buyer', address1: '2 Sample Rd', city: 'Leeds', destination: 'UK', photos: [photo, photo],
  items: [{ link: 'https://example.com/candle', quantity: 2, variant: 'Fig & cedar' }, { link: 'https://example.com/snuffer', quantity: 1, variant: 'Brass' }] }, client)).order.id;
const req = await mk('4221800001'); ok(await call('/orders/' + req + '/request-cancellation', 'POST', { reason: 'Buyer changed mind' }, client));
const cx = await mk('4221700001'); ok(await call('/orders/' + cx + '/request-cancellation', 'POST', { reason: 'Wrong size' }, client)); ok(await call('/orders/' + cx + '/approve-cancellation', 'POST', {}, admin));
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const put = (oid, field, value) => call('/supplier/orders/' + oid, 'PUT', { field, value }, sup).then(ok);
// One order bought with a cost, one shipped.
await put(ids[3], 'cost', '24.60'); await put(ids[3], 'bought', true);
await put(ids[4], 'cost', '17.10'); await put(ids[4], 'tracking', 'YT2611390044851'); await put(ids[4], 'courier', 'Yanwen'); await put(ids[4], 'shipped', true);

const flat = s => s.replace(/\s+/g, ' ');
try {
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/supplier/?lang=${lang}`); await page.waitForSelector('.sp-chips');
    const text = flat(await page.locator('body').innerText());
    for (const n of ['0.37', '24.97', '17.47']) assert.ok(!text.includes(n), `${tag}: shows ${n}`);
    assert.match(text, lang === 'en' ? /1 cancel request/ : /取消申请/);
    await page.screenshot({ path: path.join(out, `${tag}-orders.png`), fullPage: w > 700 });
    if (w > 860) {
      // Short rows + a header that stays (QA 19 Nov 2026: 4 rows per screen, header scrolled away). A plain row (not the
      // cancel request, no two-product order) is at most 80px; with the window made short the table scrolls in its box
      // and the header row stays on top of it.
      const hs = await page.locator('.sp-q tbody tr:not(.cxreq)').evaluateAll(r => r.filter(x => !x.querySelector('.sp-saved')).map(x => Math.round(x.getBoundingClientRect().height)));
      assert.ok(!hs.length || hs.filter(h => h <= 80).length >= Math.min(3, hs.length - 1), `${tag}: rows at most 80px: ${hs}`);
      assert.ok(await page.evaluate(() => { const q = document.querySelector('.sp-qwrap'); return q.scrollWidth <= q.clientWidth + 1; }), `${tag}: every column fits, no sideways scroll`);
      await page.setViewportSize({ width: w, height: 450 }); await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); document.querySelector('.sp-qwrap').scrollTop = 200; }); await page.waitForTimeout(200);
      const st = await page.evaluate(() => { const q = document.querySelector('.sp-qwrap'), th = q.querySelector('thead th'); return { q: q.scrollTop, gap: Math.round(th.getBoundingClientRect().top - q.getBoundingClientRect().top), under: Math.round(document.querySelector('.sp-top').getBoundingClientRect().bottom - th.getBoundingClientRect().top) }; });
      assert.ok(st.q > 0 && Math.abs(st.gap) <= 1 && st.under <= 0, `${tag}: header stays (and is not under the top bar, page scrolled to the end) on top of the scrolled table ${JSON.stringify(st)}`);
      await page.screenshot({ path: path.join(out, `${tag}-sticky.png`) });
      await page.setViewportSize({ width: w, height: 950 }); await page.evaluate(() => { document.querySelector('.sp-qwrap').scrollTop = 0; window.scrollTo(0, 0); });
    }
    const scope = w < 860 ? '.sp-ocard' : 'tr';
    if (lang === 'en' && w === 1440) {
      // Type a cost, Enter: saved, and the next order's cost box has the focus.
      const first = page.locator('tr[data-row] [data-f=cost]:not([disabled])').first(), fid = Number(await first.getAttribute('data-o')); await first.fill('19.90'); await first.press('Enter');
      await page.waitForFunction(id => /Saved · Ada/.test(document.querySelector(`tr[data-row="${id}"]`)?.innerText || ''), fid);
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.f), 'cost', 'Enter jumps to the next cost box');
      assert.notEqual(await page.evaluate(() => document.activeElement?.dataset?.o), String(fid));
      const r = await DB.prepare('SELECT supplier_cost, price FROM client_orders WHERE id = ?').bind(fid).first();
      assert.equal(Number(r.supplier_cost), 19.9, 'saved to the order');
      // Duplicate tracking warning.
      const tr = page.locator(`tr[data-row="${ids[1]}"] [data-f=tracking]`); await tr.fill('YT2611390044851'); await tr.press('Tab');
      await page.waitForFunction(id => /Also on 4221900005/.test(document.querySelector(`tr[data-row="${id}"]`)?.innerText || ''), ids[1]);
      // Bought: the row stays while you work, moves on the next tab click.
      await page.selectOption(`tr[data-row="${ids[1]}"] [data-f=ship]`, 'bought');
      await page.waitForFunction(id => /Saved · Ada/.test(document.querySelector(`tr[data-row="${id}"]`)?.innerText || ''), ids[1]);
      assert.equal(await page.locator(`tr[data-row="${ids[1]}"]`).count(), 1, 'stays in view after Bought');
      // The last courier picked (UX pass 18 Nov): shown in the next empty courier box and saved with its tracking number.
      await page.selectOption(`tr[data-row="${ids[1]}"] [data-f=courier]`, 'Yanwen');
      for (let i = 0; i < 20 && (await DB.prepare('SELECT courier FROM client_orders WHERE id = ?').bind(ids[1]).first()).courier !== 'Yanwen'; i++) await page.waitForTimeout(200);
      const sug = page.locator(`tr[data-row="${ids[2]}"] [data-f=courier]`);
      await page.click('[data-tab=new]'); await page.waitForSelector(`tr[data-row="${ids[2]}"]`);
      assert.equal(await sug.inputValue(), 'Yanwen', 'the last courier is shown in an empty courier box'); assert.match(await sug.getAttribute('class') || '', /sp-suggest/);
      const t2 = page.locator(`tr[data-row="${ids[2]}"] [data-f=tracking]`); await t2.fill('UL720000002YP'); await t2.press('Tab');
      await page.waitForFunction(id => /Saved · Ada/.test(document.querySelector(`tr[data-row="${id}"]`)?.innerText || ''), ids[2]);
      for (let i = 0; i < 20 && (await DB.prepare('SELECT courier FROM client_orders WHERE id = ?').bind(ids[2]).first()).courier !== 'Yanwen'; i++) await page.waitForTimeout(200);
      assert.equal((await DB.prepare('SELECT courier FROM client_orders WHERE id = ?').bind(ids[2]).first()).courier, 'Yanwen', 'the courier is saved with the tracking number');
      assert.ok(!/Nothing typed yet/.test(await page.locator('body').innerText()), 'no "Nothing typed yet" on every row');
      // "+ Add courier…" (19 Nov 2026): the supplier types a new name; it goes on the list and on the order.
      page.once('dialog', d => d.accept('DHL eCommerce')); await page.selectOption(`tr[data-row="${ids[0]}"] [data-f=courier]`, '__add');
      for (let i = 0; i < 25 && (await DB.prepare('SELECT courier FROM client_orders WHERE id = ?').bind(ids[0]).first()).courier !== 'DHL eCommerce'; i++) await page.waitForTimeout(200);
      assert.equal((await DB.prepare('SELECT courier FROM client_orders WHERE id = ?').bind(ids[0]).first()).courier, 'DHL eCommerce', 'the new courier is saved on the order');
      assert.ok((await page.locator(`tr[data-row="${ids[2]}"] [data-f=courier] option`).allInnerTexts()).includes('DHL eCommerce'), 'and offered on the other orders');
      await page.screenshot({ path: path.join(out, `${tag}-orders-typed.png`) });
      // Export.
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-orders]')]);
      assert.match(dl.suggestedFilename(), /^direct-line-orders-.*\.xlsx$/);
      // Bought tab.
      await page.click('[data-tab=bought]'); await page.waitForSelector(`tr[data-row="${ids[1]}"]`);
    }
    // Drawer.
    await page.click('[data-tab=new]').catch(() => {});
    await page.locator(`${scope}[data-row="${multi}"] [data-open]`).first().click(); await page.waitForSelector('#sp-drawer .sp-dbody');
    // Every order opens as the floating window (6 Dec 2026), with Next order kept on the Orders page.
    assert.equal(await page.locator('#sp-drawer.sp-floating').count(), 1, tag + ': floating window'); assert.equal(await page.locator('#sp-drawer [data-next]').count(), 1, tag + ': Next order');
    await page.waitForTimeout(300); const fb = await page.locator('#sp-drawer').boundingBox();
    if (w > 700) assert.ok(Math.abs(fb.x + fb.width / 2 - w / 2) < 4, tag + ': centred'); else assert.ok(fb.width >= w - 2 && fb.y > 40, tag + ': a sheet from the bottom');
    const dt = flat(await page.locator('#sp-drawer').innerText());
    assert.match(dt, lang === 'en' ? /Download all photos \(zip\)/ : /下载全部图片/); assert.match(dt, /Sam Buyer/);
    await page.screenshot({ path: path.join(out, `${tag}-drawer.png`) });
    await page.click('#sp-drawer [data-close]'); await page.waitForFunction(() => !document.querySelector('#sp-drawer'));
    // The phone's Back button closes the window and stays on Orders.
    await page.locator(`${scope}[data-row="${multi}"] [data-open]`).first().click(); await page.waitForSelector('#sp-drawer.sp-floating');
    await page.goBack(); await page.waitForFunction(() => !document.querySelector('#sp-drawer'));
    assert.match(page.url(), /\/supplier\//, tag + ': Back stays in the portal'); assert.ok(await page.locator('.sp-chips').isVisible(), tag + ': Back stays on Orders');
    // Cancelled tab.
    await page.click('[data-tab=cancelled]'); await page.waitForSelector(`${scope}[data-row="${cx}"]`);
    await page.screenshot({ path: path.join(out, `${tag}-cancelled.png`), fullPage: w > 700 });
    // "All" tab (19 Nov 2026): every order from every tab, its count on the tab; a cancelled order says Cancelled.
    const total = ids.length + 3, allTab = page.locator('[data-tab=all]');
    assert.match(await allTab.innerText(), lang === 'en' ? new RegExp(`^All\\s+${total}$`) : new RegExp(`^全部\\s+${total}$`), tag + ': All tab with every order');
    await allTab.click(); await page.waitForSelector(`${scope}[data-row="${cx}"]`);
    assert.equal(await page.locator(`${scope}[data-row]`).count(), total, tag + ': All shows every order');
    for (const id of [ids[3], ids[4], cx, req]) assert.equal(await page.locator(`${scope}[data-row="${id}"]`).count(), 1, tag + ': bought, shipped, cancelled and cancel-requested orders are in All');
    assert.match(await page.locator(`${scope}[data-row="${cx}"]`).innerText(), lang === 'en' ? /Cancelled/ : /已取消/, tag + ': a cancelled order says Cancelled in All');
    await page.screenshot({ path: path.join(out, `${tag}-all.png`), fullPage: w > 700 });
    assert.deepEqual(errors, [], tag + ': no page errors');
    await ctx.close();
  }
  // Client paid on every order (16 Nov 2026): the supplier confirms which orders are paid. Tag in the list + filter.
  for (const w of [1440, 390]) {
    const ctx = await session(sup, w), page = await ctx.newPage();
    await page.goto(`${base}/supplier/?lang=en#orders`); await page.waitForSelector('[data-row] >> visible=true'); // phone: the table copy is hidden, the cards show
    assert.equal(await page.locator('[data-paid=no_bill]').count(), 0, 'no "No bill yet" tag: it is the usual state (UX pass 18 Nov)');
    await page.locator('[data-tab=bought]').click(); await page.waitForTimeout(300);
    assert.ok(await page.locator('[data-paid=not_paid]').count() > 0, 'a billed order not paid yet says Not paid');
    await page.screenshot({ path: path.join(out, `en-${w}-paid-tags.png`) });
    await page.locator('[data-filters]').click(); await page.selectOption('[data-fl=paid]', 'paid'); await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-paid=not_paid]').count(), 0, 'filter Paid hides not paid orders');
    await page.selectOption('[data-fl=paid]', 'not_paid'); await page.waitForTimeout(300);
    assert.ok(await page.locator('[data-paid=not_paid]').count() > 0 && await page.locator('[data-paid=paid]').count() === 0, 'filter Not paid');
    await page.screenshot({ path: path.join(out, `en-${w}-paid-filter.png`) });
    await ctx.close();
  }
  { const ctx = await session(sup, 1440), page = await ctx.newPage(); await page.goto(`${base}/supplier/?lang=zh#orders`); await page.waitForSelector('[data-paid] >> visible=true');
    assert.match(await page.locator('[data-paid]').first().innerText(), /还没有账单|未付款|已付款/); await ctx.close(); }
  // Wide screens (11 Dec 2026): the client · shop · date line stays on one line, and every column still fits.
  { const ctx = await session(sup, 1920), page = await ctx.newPage(); await page.goto(`${base}/supplier/?lang=en`); await page.waitForSelector('.sp-q td.ord small');
    const r = await page.evaluate(() => ({ lines: [...document.querySelectorAll('.sp-q tbody tr:not(.cxreq) td.ord small')].map(s => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight))), fits: (q => q.scrollWidth <= q.clientWidth + 1)(document.querySelector('.sp-qwrap')) }));
    assert.ok(r.lines.length && r.lines.every(n => n === 1), 'client line on one line at 1920: ' + r.lines); assert.ok(r.fits, 'no sideways scroll at 1920');
    await page.screenshot({ path: path.join(out, 'en-1920-orders.png') }); await ctx.close(); }
  console.log('PASS client paid tag on every order and a Client paid filter (EN, 中文, 1440, 390)');
  console.log('PASS work queue screens (EN, 中文, 1440, 390): tabs, cancel request banner, typing saves + Enter jumps, duplicate warning, Bought stays in view, export, drawer, cancelled tab; no fee on screen');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out);
