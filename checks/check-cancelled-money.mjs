// Money on cancelled orders, the same for admin and client (Erwin, 27 Oct 2026): what was paid for them, the cancellation
// fees, what goes back, refunds recorded by the admin, and what stays as credit. The balance includes refunds.
//   node checks/check-cancelled-money.mjs   (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'cancelled-money');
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

const { admin, client, id } = await seed();
await mkdir(out, { recursive: true });
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const mk = async (ref, cost) => { const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return (await call('/orders', 'GET', null, client)).data.orders.find(x => x.id === o.id); };
const A = await mk('KUMO-1', 20), B = await mk('KUMO-2', 30), C = await mk('KUMO-3', 15), D = await mk('KEEP-4', 10);
// A, B, C paid; A cancelled free, B cancelled with the supplier's $5 fee, C cancelled with no payment... (C unpaid), D stays.
ok(await call('/admin/payments', 'POST', { clientId: id, amount: A.price + B.price, paidAt: '2026-10-20', method: 'Bank transfer', orderIds: [A.id, B.id] }, admin));
await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=5 WHERE id=?').bind(B.id).run();
await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=3 WHERE id=?').bind(C.id).run(); // C never paid: its fee comes from the credit
for (const o of [A, B, C]) { ok(await call('/orders/' + o.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client)); ok(await call('/orders/' + o.id + '/approve-cancellation', 'POST', {}, admin)); }
let c = ok(await call('/payments', 'GET', null, client)).cancelled;
assert.equal(c.count, 3); assert.equal(c.paidCount, 2);
assert.equal(c.paid, A.price + B.price, 'paid for cancelled orders');
// Our own fee on the paid cancelled orders A and B stays billed (Erwin, 29 Oct 2026); C was never paid, so none on C.
const kept = Number((await DB.prepare('SELECT SUM(commission) AS n FROM client_orders WHERE id IN (?,?)').bind(A.id, B.id).first()).n);
const ac = ok(await call('/admin/payments?clientId=' + id, 'GET', null, admin)).cancelled;
assert.ok(kept > 0); assert.equal(ac.kept, kept, 'our fee kept on A and B only (admin)');
assert.equal(ac.orders.find(o => o.id === C.id).kept, 0, 'nothing kept on the unpaid order');
assert.equal(c.fees, 8 + kept, 'the supplier fees were used at cancellation, plus our fee kept');
assert.equal(c.dueBack, Math.round((A.price + B.price - 8 - kept) * 100) / 100, 'paid minus all the fees (the fee of C taken from the credit), our fee not given back');
assert.equal(c.orders.find(o => o.id === C.id).fromCredit, true);
const cl = ok(await call('/orders', 'GET', null, client)).orders.find(o => o.id === C.id); assert.equal(cl.paidFromCredit, true, 'C counts as paid');
assert.equal(ok(await call('/admin/orders', 'GET', null, admin)).orders.find(o => o.id === C.id).paidFromCredit, true, 'admin sees it too');
assert.equal(c.credit, c.dueBack, 'all kept as credit so far');
const owes0 = ok(await call('/me', 'GET', null, client)).summary.outstanding;
assert.equal(owes0, Math.round((D.price - c.dueBack) * 100) / 100, 'balance: D still owed, minus the credit');
// The admin records a refund of $10: less credit, balance up by 10. Clients cannot.
assert.equal((await call('/admin/refunds', 'POST', { clientId: id, amount: 10 }, client)).status, 403);
assert.equal((await call('/admin/refunds', 'POST', { clientId: id, amount: 0 }, admin)).status, 400);
const rf = ok(await call('/admin/refunds', 'POST', { clientId: id, amount: 10, date: '2026-10-27', method: 'Bank transfer', note: 'KumoBags' }, admin));
assert.equal(rf.cancelled.refunded, 10); assert.equal(rf.cancelled.credit, Math.round((c.dueBack - 10) * 100) / 100);
assert.equal(ok(await call('/me', 'GET', null, client)).summary.outstanding, Math.round((owes0 + 10) * 100) / 100, 'refund raises the balance');
const adm = ok(await call('/admin/payments?clientId=' + id, 'GET', null, admin)).cancelled;
const mine = ok(await call('/payments', 'GET', null, client));
const { kept: _k, ...admNoKept } = adm; admNoKept.orders = adm.orders.map(({ kept: _o, supPaid: _p, supFee: _f, feeWhy: _w, changedAt: _c, feeAt: _a, ...o }) => o);
assert.ok(!JSON.stringify(mine.cancelled).match(/feeWhy|changedAt|feeAt/), 'the client never gets the supplier answer times or reasons');
assert.deepEqual(mine.cancelled, admNoKept, 'admin and client see the same numbers (the client without our kept part)');
// Clients never see that we keep a fee per order (29 Oct 2026): no kept field, no separate line; one fee per order.
assert.ok(!JSON.stringify(mine).includes('kept'), 'nothing about our kept fee in the client data');
await DB.prepare("UPDATE client_orders SET supplier_cost = price - COALESCE(commission, 0) WHERE client_id = ? AND status = 'cancelled'").bind(id).run(); // the sheet's Total cost
// Totals per cancel date (9 Nov 2026): each order has its cancel day (China time); the supplier's side is admin only.
assert.ok(adm.orders.every(o => /^\d{4}-\d{2}-\d{2}$/.test(o.day)), 'every cancelled order has its cancel day');
assert.ok(adm.orders.every(o => 'supPaid' in o && 'supFee' in o) && !/supPaid|supFee/.test(JSON.stringify(mine)), 'supplier side for the admin only');
// Our earnings count the fee we keep on paid cancelled orders (Erwin, 4 Nov 2026).
{ const ov = (await call('/admin/overview', 'GET', null, admin)).data, me = ov.clients.find(x => x.id === id);
  const active = Number((await DB.prepare("SELECT COALESCE(SUM(commission),0) AS n FROM client_orders WHERE client_id=? AND status <> 'cancelled'").bind(me.id).first()).n);
  assert.equal(me.keptFees, kept, 'kept fees on the client'); assert.equal(me.ourShare, Math.round((active + kept) * 100) / 100, 'our earnings = fees on active orders + kept fees');
  assert.ok(!JSON.stringify((await call('/me', 'GET', null, client)).data).includes('kept'), 'never in the client summary'); }
const feeB = mine.adjustments.filter(x => x.orderId === B.id); assert.deepEqual(feeB.map(x => [x.kind, x.amount]), [['cancellation_fee', 5 + Number(adm.orders.find(o => o.id === B.id).kept)]], 'one cancellation fee line for B');
console.log('PASS cancelled money: paid, fees, due back, refund, credit; balance includes refunds; admin = client');
// Compact per-date table (Erwin, 10 Nov 2026: "are you planning to just stack this every time"): four cancel dates, the
// newest 3 shown, the oldest behind "Show all 4 dates". E is cancelled without payment or fee (a short row like the others).
const E = await mk('KUMO-5', 12);
ok(await call('/orders/' + E.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client)); ok(await call('/orders/' + E.id + '/approve-cancellation', 'POST', {}, admin));
for (const [o, d] of [[A, 10], [B, 9], [C, 2], [E, 1]]) await DB.prepare('UPDATE client_orders SET status_changed_at=COALESCE(status_changed_at, created_at)-86400*? WHERE id=?').bind(d, o.id).run();
// Updated in the last 7 days (13 Dec 2026): A was cancelled 10 days ago (left out); B was cancelled 9 days ago but its fee was set an hour ago with Ada's
// reason (newest); E and C were cancelled 1 and 2 days ago (C's fee row is old). Expected order: B, E, C.
{ const now = Math.floor(Date.now() / 1000);
  await DB.prepare("UPDATE client_balance_adjustments SET created_at=? WHERE order_id=? AND kind='cancellation_fee'").bind(now - 3600, B.id).run();
  await DB.prepare("UPDATE client_balance_adjustments SET created_at=? WHERE order_id=? AND kind='cancellation_fee'").bind(now - 8 * 86400, C.id).run();
  await DB.prepare("UPDATE client_orders SET cancel_fee_reason='Already bought' WHERE id=?").bind(B.id).run(); }
const adm2 = ok(await call('/admin/payments?clientId=' + id, 'GET', null, admin)).cancelled;
assert.equal(new Set(adm2.orders.map(o => o.day)).size, 4, 'four cancel dates'); assert.equal(adm2.fees, adm.fees, 'E adds no fee');
// 4 dates: 3 rows visible, the button opens the 4th and folds it again; the fees of all the date rows add up to all the fees.
const cxDates = async (ui, page, tag, who) => {
  const box = ui.locator('[data-cancelled-box] .cx-dates'), rows = box.locator('tr[data-cx-date]');
  assert.equal(await rows.count(), 4, tag + ' one row per cancel date');
  const shown = async () => (await rows.evaluateAll(r => r.map(x => x.offsetParent !== null))).filter(Boolean).length;
  assert.equal(await shown(), 3, tag + ' newest 3 dates shown');
  const days = await rows.evaluateAll(r => r.map(x => x.dataset.cxDate)); assert.deepEqual(days, [...days].sort().reverse(), tag + ' newest first');
  const btn = box.locator('[data-cx-more]'); if (tag.startsWith('en')) assert.equal(await btn.innerText(), 'Show all 4 dates', tag);
  await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: path.join(out, `${tag}-${who}-dates.png`) });
  await btn.click(); assert.equal(await shown(), 4, tag + ' all dates after Show all');
  const f = (await box.locator('td.cx-dfee').evaluateAll(t => t.map(x => Number(x.dataset.cents)))).reduce((a, b) => a + b, 0);
  assert.equal(f, Math.round(adm2.fees * 100), tag + ' the dates add up to all the fees');
  if (tag.startsWith('en')) { const shownFees = (await box.locator('td.cx-dfee').allInnerTexts()).map(t => /\$([\d,.]+)/.exec(t)).reduce((n, m) => n + (m ? Math.round(Number(m[1].replace(/,/g, '')) * 100) : 0), 0); assert.equal(shownFees, f, tag + ' the shown fees add up to all the fees'); }
  await box.screenshot({ path: path.join(out, `${tag}-${who}-dates-all.png`) });
  if (tag.startsWith('en')) assert.equal(await btn.innerText(), 'Show fewer', tag);
  await btn.click(); assert.equal(await shown(), 3, tag + ' folded again');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' no sideways scroll');
};
try {
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `${lang}-${width}`;
    let ctx = await session(client, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=cancelled`); await page.reload(); await page.waitForSelector('[data-cancelled-box]'); await page.waitForTimeout(400);
    await page.locator('[data-cancelled-box]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-client.png`) }); await page.locator('[data-cancelled-box]').screenshot({ path: path.join(out, `${tag}-client-box.png`) });
    assert.equal(await page.locator('[data-cancelled-box] .cx-table tbody tr').count(), 4, tag); assert.equal(await page.locator('[data-refund-form]').count(), 0, tag + ' client cannot record refunds');
    assert.equal(await page.locator('[data-cancelled-box] .cx-ours').count(), 0, tag + ' the client never sees our fee');
    assert.equal(await page.locator('[data-cx-recent]').count(), 0, tag + ' the client never sees the updated-this-week list');
    await cxDates(page, page, tag, 'client');
    { const t = (await page.locator('[data-cancelled-box] .cx-calc').innerText()).replace(/\s+/g, ' '), u = n => '$' + Number(n).toFixed(2);
      assert.ok(t.includes(u(c.paid)) && t.includes(u(c.dueBack)), tag + ' the calculation shows paid and due back: ' + t); }
    // Refunded (29 Oct 2026): the paid cancelled orders (A, B) say Refunded; C (paid from the credit) does not.
    await page.locator(`[data-cancelled-box] [data-open-order="${A.id}"]`).click(); await page.waitForSelector('.pay-tag.refunded'); await page.waitForTimeout(300);
    await page.locator('.pay-tag.refunded').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-refunded.png`) });
    assert.equal(await page.locator('.pay-tag.refunded').first().innerText(), lang === 'he' ? 'הוחזר' : 'Refunded', tag);
    // Home starts with the money, cancellation fees and credit included (29 Oct 2026).
    await page.goto(`${base}/portal/?lang=${lang}#/home`); await page.waitForSelector('[data-money-now]'); await page.waitForTimeout(600);
    // 12 Nov 2026: Home shows one result (balance, billed, paid); the fees and the credit are on the Payments statement.
    const tiles = await page.locator('[data-money-now] .mn-tile').allInnerTexts(); assert.equal(tiles.length, 3, tag + ' balance, billed, paid');
    await page.screenshot({ path: path.join(out, `${tag}-home.png`) });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' no sideways scroll');
    assert.deepEqual(errors, [], tag); await ctx.close();
    ctx = await session(admin, width); page = await ctx.newPage(); errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=clients]');
    await ui.locator('[data-tab=clients]').click(); await ui.locator(`[data-open-client="${id}"]`).first().click(); await ui.waitForSelector('.gtabs');
    await ui.locator('.gtabs button').nth(2).click(); await ui.locator('.subtabs [data-ctab=payments]').click(); await ui.waitForSelector('.cx-fold > summary');
    assert.equal(await ui.locator('.cx-fold > summary [data-cx-recent-n]').innerText(), lang === 'he' ? '3 עודכנו השבוע' : '3 updated this week', tag + ' the closed fold says how many changed this week');
    if (!(await ui.locator('.cx-fold').evaluate(d => d.open))) await ui.locator('.cx-fold > summary').click(); // folded in the panel since 7 Nov 2026
    await ui.waitForSelector('[data-cancelled-box]'); await page.waitForTimeout(400);
    { const rec = ui.locator('[data-cancelled-box] [data-cx-recent]'); await rec.scrollIntoViewIfNeeded();
      assert.deepEqual(await rec.locator('tr[data-cx-recent-row]').evaluateAll(r => r.map(x => Number(x.dataset.cxRecentRow))), [B.id, E.id, C.id], tag + ' updated this week: B, E, C, newest first, A (10 days) left out');
      const rb = (await rec.locator(`tr[data-cx-recent-row="${B.id}"]`).innerText()).replace(/\s+/g, ' ');
      assert.ok(rb.includes('Already bought') && rb.includes('$') && rb.includes(lang === 'he' ? 'נקבעה עמלה' : 'Fee set'), tag + ' B shows fee set, the amount and the reason: ' + rb);
      const rt = async o => (await rec.locator(`tr[data-cx-recent-row="${o.id}"]`).innerText()).replace(/\s+/g, ' '), cx = lang === 'he' ? 'בוטלה' : 'Cancelled';
      { const t = await rt(E); assert.ok(t.includes(lang === 'he' ? 'בלי עמלה' : 'No fee') && t.includes(cx), tag + ' E: cancelled, no fee: ' + t); }
      { const t = await rt(C); assert.ok(t.includes(cx) && t.includes('$3.00') && !t.includes(lang === 'he' ? 'נקבעה עמלה' : 'Fee set'), tag + ' C: cancelled 2 days ago, its old $3 fee: ' + t); }
      assert.match(await rt(B), /\b\d\d\/\d\d \d\d:\d\d\b/, tag + ' the time reads as plain numbers (dd/mm hh:mm) in both languages');
      await rec.locator(`[data-open-order="${C.id}"]`).click(); await ui.waitForSelector('.order-activity, [data-order-panel], .drawer-head'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      if (!(await ui.locator('.cx-fold').evaluate(d => d.open))) await ui.locator('.cx-fold > summary').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' recent list: no sideways scroll');
      await page.screenshot({ path: path.join(out, `${tag}-admin-recent.png`) }); await rec.screenshot({ path: path.join(out, `${tag}-admin-recent-box.png`) }); }
    await ui.locator('.cx-add > summary').click(); await ui.locator('[data-cancelled-box]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, `${tag}-admin.png`) }); await ui.locator('[data-cancelled-box]').screenshot({ path: path.join(out, `${tag}-admin-box.png`) });
    assert.equal(await ui.locator('[data-refund-undo]').count(), 1, tag);
    if (lang === 'en') assert.match(await ui.locator('[data-cancelled-box] .cx-calc').innerText(), /includes \$[\d.]+ of our fee/, tag + ' admin sees our fee kept');
    // By cancel date: one table row per day, newest 3 shown, the rest behind "Show all 4 dates"; the admin sees a small
    // "without our fee" line (like the supplier sheet), the client never.
    await cxDates(ui, page, tag, 'admin');
    if (lang === 'en') assert.match(await ui.locator('[data-cancelled-box] .cx-dates').innerText(), /without our fee: \$[\d.]+ · \$[\d.]+ · \$[\d.]+/, tag + ' admin: without our fee');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await ui.locator('[data-tab=orders]').click(); await ui.locator('[data-filter=cancelled]').first().click(); await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, `${tag}-admin-orders.png`) }); assert.equal(await ui.locator('.pay-tag.refunded').count(), 2, tag + ' admin Orders: A and B Refunded');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
