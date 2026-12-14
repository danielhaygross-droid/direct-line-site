// Client portal Payments: the date filter (14 Dec 2026), last part after the supplier (#333) and admin (#334) money pages.
// All time, Day, Week, Month, Year, From – to and Pick dates narrow the payment history, the cancelled orders and the
// not-paid orders, and a card adds up what happened in those dates. The account statement, To pay and credit stay all
// time. The client never sees our fee or profit. English + עברית, 1440 + 390 px. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'portal-dates');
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

const flat = s => s.replace(/\s+/g, ' ').trim();
const cents = s => Math.round(Number((s.match(/-?[\d,]+\.\d\d/) || ['0'])[0].replace(/,/g, '')) * 100);
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(client, w), page = await ctx.newPage(), he = lang === 'he';
    await page.goto(`${base}/portal/?lang=${lang}#/payments`); await page.waitForSelector('.pay-tabs'); await page.waitForSelector('[data-df]');
    const balance = flat(await page.locator('[data-statement-result]').innerText());
    const tab = async t => { if (await page.locator(`[data-pay-tab="${t}"].on`).count()) return; await page.locator(`[data-pay-tab="${t}"]`).click(); await page.waitForSelector(`[data-pay-tab="${t}"].on`); };
    const on = async () => !!(await page.locator('[data-df-sum]').count());
    // Rows each list shows for the picked dates: payments (history), cancelled orders, not-paid orders (Pay, while dates are picked).
    const rows = async () => {
      await tab('history'); const pay = await page.locator('.cpay-list .cpay-row').count();
      await tab('cancelled'); const cx = (await on()) ? await page.locator('tr[data-pd-cx]').count() : null;
      await tab('pay'); const open = (await on()) ? await page.locator('[data-unpaid] .po-row').count() : null;
      return { pay, cx, open, sum: await on() };
    };
    const tile = async k => flat(await page.locator(`[data-df-sum] [data-pd="${k}"]`).innerText());
    const tileAmt = async k => cents(flat(await page.locator(`[data-df-sum] [data-pd="${k}"] b`).innerText()));
    // The period card adds up exactly what the lists show.
    const totalsMatch = async t => {
      await tab('history');
      const payN = await page.locator('.cpay-list .cpay-row').count();
      const payC = payN ? cents(flat(await page.locator('[data-pd-pays-total] b').innerText())) : 0;
      assert.equal(await tileAmt('paid'), payC, t + ' paid tile = payments list total');
      assert.ok((await tile('paid')).includes(String(payN)), t + ' paid tile counts the listed payments');
      await tab('cancelled');
      const cxN = await page.locator('tr[data-pd-cx]').count();
      assert.equal(cents(flat(await page.locator('[data-df-sum] [data-pd="cancelled"] b').innerText())) / 100, cxN, t + ' cancelled tile = cancelled rows');
      if (cxN) assert.equal(await tileAmt('back'), cents(flat(await page.locator('[data-pd-back]').innerText())), t + ' back tile = cancelled table total');
      const card = flat(await page.locator('[data-df-sum]').innerText()).toLowerCase();
      for (const bad of ['fee', 'profit', 'commission', 'עמלה', 'רווח']) assert.ok(!card.includes(bad), `${t} the dates card never says "${bad}"`);
      await tab('pay');
      assert.equal(flat(await page.locator('[data-statement-result]').innerText()), balance, t + ' the balance stays all time');
      assert.equal(await page.locator('[data-statement] [data-df-all]').count(), 1, t + ' the statement is tagged All time');
    };
    const mode = async k => { await page.locator(`[data-df-k="${k}"]`).click(); await page.waitForSelector(`[data-df-k="${k}"].on`); };
    const goTo = async d => { await page.locator('[data-df-at]').fill(d); await page.locator('[data-df-at]').dispatchEvent('change'); await page.waitForFunction(v => document.querySelector('[data-df-at]')?.value === v, d); };
    const noSideways = async t => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, t + ' no sideways scroll');

    assert.deepEqual(await rows(), { pay: 2, cx: null, open: null, sum: false }, tag + ' all time: every payment, no period card');
    assert.equal(await page.locator('[data-df-all]').count(), 0, tag + ' no All time tag while no dates are picked');
    if (he) assert.ok(flat(await page.locator('.df-modes').innerText()).includes('בחירת תאריכים'), tag + ' the picker is in Hebrew');
    await noSideways(tag + ' all time');

    await mode('month'); await goTo('2026-11-15');
    if (!he) assert.equal(flat(await page.locator('[data-df-label]').innerText()), 'November 2026', tag + ' month label');
    assert.ok((await page.locator('[data-df-label]').boundingBox()).height < 40, tag + ' the month label stays on one line');
    assert.deepEqual(await rows(), { pay: 1, cx: 0, open: 0, sum: true }, tag + ' November: the 5 Nov payment, nothing open or cancelled');
    assert.ok((await tile('placed')).includes('3'), tag + ' November: 3 orders placed');
    assert.equal(await tileAmt('placed'), await tileAmt('paid'), tag + ' November: what was placed was paid');
    await totalsMatch(tag + ' November');
    await tab('cancelled'); assert.ok(flat(await page.locator('[data-pd-cancelled]').innerText()).includes(he ? 'אין הזמנות שבוטלו בתאריכים האלה' : 'No cancelled orders in these dates'), tag + ' November: no cancels, said plainly');
    await tab('pay'); await noSideways(tag + ' November');
    await page.screenshot({ path: path.join(out, `${tag}-month.png`), fullPage: true });
    await page.locator('[data-df-step="1"]').click(); await page.waitForFunction(() => /Dec|12|דצמ/.test(document.querySelector('[data-df-label]').textContent));
    assert.deepEqual(await rows(), { pay: 1, cx: 1, open: 2, sum: true }, tag + ' › moves to December');
    await totalsMatch(tag + ' December');
    await tab('cancelled'); await noSideways(tag + ' December cancelled');
    await page.screenshot({ path: path.join(out, `${tag}-cancelled.png`), fullPage: true });

    await mode('week'); await goTo('2026-12-08');
    assert.deepEqual(await rows(), { pay: 0, cx: 1, open: 1, sum: true }, tag + ' week of 7–13 Dec: the 10 Dec cancel and the 8 Dec order');
    await totalsMatch(tag + ' week');
    await tab('history'); assert.equal(await page.locator('[data-pd-none]').count(), 1, tag + ' week: no payments, said plainly');
    await mode('day'); await goTo('2026-12-01');
    assert.deepEqual(await rows(), { pay: 0, cx: 0, open: 1, sum: true }, tag + ' day 1 Dec: one order');
    await mode('year'); await goTo('2026-06-01');
    assert.deepEqual(await rows(), { pay: 2, cx: 1, open: 2, sum: true }, tag + ' year 2026: everything');
    await totalsMatch(tag + ' year');

    await mode('range');
    await page.locator('[data-df-from]').fill('2026-11-01'); await page.locator('[data-df-from]').dispatchEvent('change');
    await page.locator('[data-df-to]').fill('2026-12-01'); await page.locator('[data-df-to]').dispatchEvent('change');
    await page.waitForFunction(() => document.querySelector('[data-df-to]')?.value === '2026-12-01');
    assert.deepEqual(await rows(), { pay: 1, cx: 0, open: 1, sum: true }, tag + ' 1 Nov – 1 Dec');
    await totalsMatch(tag + ' from–to');

    await mode('dates');
    assert.deepEqual(await rows(), { pay: 2, cx: null, open: null, sum: false }, tag + ' pick dates, none picked yet: all time');
    const now = new Date(), back = (now.getFullYear() - 2026) * 12 + now.getMonth() - 10;
    for (let i = 0; i < back; i++) await page.locator('[data-df-view="-1"]').click();
    for (let i = 0; i < -back; i++) await page.locator('[data-df-view="1"]').click();
    assert.ok((await page.locator('.df-day.has').count()) >= 2, tag + ' November: days with activity have a dot');
    await page.locator('[data-df-day="2026-11-05"]').click(); await page.waitForSelector('.df-chip');
    await page.locator('[data-df-view="1"]').click(); await page.locator('[data-df-day="2026-12-10"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.df-chip').length === 2);
    assert.deepEqual(await rows(), { pay: 1, cx: 1, open: 0, sum: true }, tag + ' 5 Nov + 10 Dec: the payment and the cancel');
    await totalsMatch(tag + ' picked dates');
    await noSideways(tag + ' picked dates');
    await page.screenshot({ path: path.join(out, `${tag}-dates.png`), fullPage: true });
    await page.locator('[data-dates-card]').screenshot({ path: path.join(out, `${tag}-picker.png`) });
    await page.locator('[data-df-sum]').screenshot({ path: path.join(out, `${tag}-totals.png`) });
    await page.locator('.df-chip').first().click(); await page.waitForFunction(() => document.querySelectorAll('.df-chip').length === 1);
    assert.deepEqual(await rows(), { pay: 0, cx: 1, open: 0, sum: true }, tag + ' tapping a chip removes that day');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.waitForTimeout(150);
    await page.locator('[data-dates-card]').screenshot({ path: path.join(out, `${tag}-picker-dark.png`) });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await mode('all'); assert.deepEqual(await rows(), { pay: 2, cx: null, open: null, sum: false }, tag + ' All time again');
    assert.equal(flat(await page.locator('[data-statement-result]').innerText()), balance, tag + ' balance unchanged at the end');
    await ctx.close();
  }
  console.log('PASS client portal Payments date filter (EN, עברית, 1440 and 390): month, ‹ ›, week, day, year, from–to, pick dates; totals equal the lists, balance stays all time, no fee or profit words');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out);
