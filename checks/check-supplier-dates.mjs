// Supplier portal, one client's money page: the date filter (13 Dec 2026). All time, Day, Week, Month, Year, From – to
// and Pick dates (several days on a calendar) narrow the payments, cancelled orders and open orders, and a card adds up
// what happened in those dates; the statement and balance stay all time. English + 中文, 1440 + 390 px. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'supplier-dates');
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
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=';
// One client: 3 orders sent 3 Nov and paid 5 Nov; 2 orders sent 1 and 8 Dec, not paid; 1 order sent 2 Dec, paid 3 Dec,
// cancelled 10 Dec with a $4 fee. Times are noon UTC, so the day is the same in every time zone the checks run in.
const FEE = 0.37, at = d => Math.floor(Date.parse(d + 'T12:00:00Z') / 1000);
const { admin, client, id } = await seed();
ok(await call('/admin/users/' + id, 'POST', { commissionPerOrder: FEE, name: 'Juniper & Co.' }, admin));
const setCost = (oid, cost) => DB.prepare('UPDATE client_orders SET supplier_cost = ?, product_cost = ?, shipping_fee = NULL, price = ? WHERE id = ?').bind(cost, cost + FEE, cost + FEE, oid).run();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const mk = async (ref, cost, day) => {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, itemTitle: 'Item ' + ref, buyerName: 'Sample', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + ref, photos: [{ filename: 'p.png', data: 'data:image/png;base64,' + png }] }, client)).order;
  await setCost(o.id, cost); await DB.prepare('UPDATE client_orders SET created_at = ? WHERE id = ?').bind(at(day), o.id).run(); return o.id;
};
const paid = (ids, costs, day) => call('/admin/payments', 'POST', { clientId: id, amount: Math.round((costs + ids.length * FEE) * 100) / 100, paidAt: day, orderIds: ids }, admin).then(ok);
const J = [await mk('NOV-1', 40, '2026-11-03'), await mk('NOV-2', 60, '2026-11-03'), await mk('NOV-3', 25, '2026-11-03')];
await paid(J, 125, '2026-11-05');
await mk('DEC-1', 30, '2026-12-01'); await mk('DEC-8', 20, '2026-12-08');
const K = await mk('DEC-2', 50, '2026-12-02'); await paid([K], 50, '2026-12-03');
ok(await call('/orders/' + K, 'PUT', { status: 'cancelled' }, admin));
await DB.prepare('UPDATE client_orders SET status_changed_at = ?, updated_at = ? WHERE id = ?').bind(at('2026-12-10'), at('2026-12-10'), K).run();
await DB.prepare("INSERT INTO client_balance_adjustments (client_id, order_id, kind, amount, note, created_at) VALUES (?,?,'cancellation_fee',4,'Cancellation fee',?)").bind(id, K, at('2026-12-10')).run();
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;

const flat = s => s.replace(/\s+/g, ' ').trim();
try {
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage(), zh = lang === 'zh';
    await page.goto(`${base}/supplier/?lang=${lang}#client/${id}`); await page.waitForSelector('.sp-adds'); await page.waitForSelector('[data-df]');
    const balance = flat(await page.locator('.sp-stmt-v').innerText());
    const rows = async () => ({ pay: await page.locator('.sp-pay > tbody > tr').count(), cx: await page.locator('#sp-cancelled tr.sub').count(),
      open: await page.locator('#sp-notpaid tbody tr').count(), sum: !!(await page.locator('[data-df-sum]').count()) });
    const mode = async k => { await page.locator(`[data-df-k="${k}"]`).click(); await page.waitForSelector(`[data-df-k="${k}"].on`); };
    const goTo = async d => { await page.locator('[data-df-at]').fill(d); await page.locator('[data-df-at]').dispatchEvent('change'); await page.waitForFunction(v => document.querySelector('[data-df-at]')?.value === v, d); };
    const card = async sel => flat(await page.locator(`[data-df-sum] ${sel}`).innerText());
    assert.deepEqual(await rows(), { pay: 2, cx: 1, open: 2, sum: false }, tag + ' all time: every row, no period card');
    if (zh) assert.ok(flat(await page.locator('.df-modes').innerText()).includes('选择日期'), tag + ' the picker is in Chinese');

    await mode('month'); await goTo('2026-11-15');
    assert.equal(flat(await page.locator('[data-df-label]').innerText()), zh ? '2026年11月' : 'November 2026', tag + ' month label');
    assert.deepEqual(await rows(), { pay: 1, cx: 0, open: 0, sum: true }, tag + ' November: the 5 Nov payment only');
    assert.ok((await page.locator('[data-df-label]').boundingBox()).height < 40, tag + ' the month label stays on one line');
    assert.ok((await card('[data-df-placed]')).includes('$125.00') && (await card('[data-df-placed]')).includes('3'), tag + ' November: 3 orders placed, $125');
    assert.ok((await card('[data-df-paid]')).includes('$125.00'), tag + ' November: $125 paid for the supplier part');
    assert.ok(flat(await page.locator('#sp-cancelled').innerText()).includes(zh ? '这些日期内没有取消的订单' : 'No cancelled orders in these dates'), tag + ' November: no cancels, said plainly');
    assert.equal(flat(await page.locator('.sp-stmt-v').innerText()), balance, tag + ' the balance stays all time');
    await page.screenshot({ path: path.join(out, `${tag}-month.png`), fullPage: true });
    await page.locator('[data-df-step="1"]').click(); await page.waitForFunction(() => /Dec|12/.test(document.querySelector('[data-df-label]').textContent));
    assert.deepEqual(await rows(), { pay: 1, cx: 1, open: 2, sum: true }, tag + ' › moves to December');

    await mode('week'); await goTo('2026-12-08');
    assert.deepEqual(await rows(), { pay: 0, cx: 1, open: 1, sum: true }, tag + ' week of 7–13 Dec: the 10 Dec cancel and the 8 Dec order');
    assert.ok((await card('[data-df-fees]')).includes('$4.00'), tag + ' week: the $4 cancellation fee');
    await mode('day'); await goTo('2026-12-01');
    assert.deepEqual(await rows(), { pay: 0, cx: 0, open: 1, sum: true }, tag + ' day 1 Dec: one order');
    await mode('year'); await goTo('2026-06-01');
    assert.deepEqual(await rows(), { pay: 2, cx: 1, open: 2, sum: true }, tag + ' year 2026: everything');

    await mode('range');
    await page.locator('[data-df-from]').fill('2026-11-01'); await page.locator('[data-df-from]').dispatchEvent('change');
    await page.locator('[data-df-to]').fill('2026-12-01'); await page.locator('[data-df-to]').dispatchEvent('change');
    await page.waitForFunction(() => document.querySelector('[data-df-to]')?.value === '2026-12-01');
    assert.deepEqual(await rows(), { pay: 1, cx: 0, open: 1, sum: true }, tag + ' 1 Nov – 1 Dec');

    await mode('dates');
    assert.deepEqual(await rows(), { pay: 2, cx: 1, open: 2, sum: false }, tag + ' pick dates, none picked yet: all time');
    const now = new Date(), back = (now.getFullYear() - 2026) * 12 + now.getMonth() - 10;
    for (let i = 0; i < back; i++) await page.locator('[data-df-view="-1"]').click();
    for (let i = 0; i < -back; i++) await page.locator('[data-df-view="1"]').click();
    assert.ok((await page.locator('.df-day.has').count()) >= 2, tag + ' November: days with activity have a dot');
    await page.locator('[data-df-day="2026-11-05"]').click(); await page.waitForSelector('.df-chip');
    await page.locator('[data-df-view="1"]').click(); await page.locator('[data-df-day="2026-12-10"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.df-chip').length === 2);
    assert.deepEqual(await rows(), { pay: 1, cx: 1, open: 0, sum: true }, tag + ' 5 Nov + 10 Dec: the payment and the cancel');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' no sideways scroll');
    await page.locator('[data-df-sum]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, `${tag}-dates.png`), fullPage: true });
    await page.locator('[data-dates-card]').screenshot({ path: path.join(out, `${tag}-picker.png`) });
    await page.locator('.df-chip').first().click(); await page.waitForFunction(() => document.querySelectorAll('.df-chip').length === 1);
    assert.deepEqual(await rows(), { pay: 0, cx: 1, open: 0, sum: true }, tag + ' tapping a chip removes that day');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.waitForTimeout(150);
    await page.locator('[data-dates-card]').screenshot({ path: path.join(out, `${tag}-picker-dark.png`) });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await mode('all'); assert.deepEqual(await rows(), { pay: 2, cx: 1, open: 2, sum: false }, tag + ' All time again');
    await ctx.close();
  }
  console.log('PASS supplier client money page date filter (EN, 中文, 1440 and 390): month, ‹ ›, week, day, year, from–to, pick dates; totals follow, balance stays all time');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out);
