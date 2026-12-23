// Local check: admins can set any order to any status, cancel with a fee, reopen, and set a fee per order
// (branch claude/admin-everything). Run from the project root:  node checks/check-admin-orders.mjs
// Real SQL on in-memory Postgres (PGlite) + the real admin screens in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'admin-orders');
await mkdir(out, { recursive: true });

const { admin, client, id } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const mk = async ref => { const o = ok(await call('/orders', 'POST', { clientId: id, orderRef: ref, buyerName: 'Sample', destination: 'IL', address1: '1 Sample St', etsyUrl: 'https://example.com/i', sellingPrice: 40 }, admin)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: 14, shippingFee: 6 }, admin)); return o; };
const status = (o, body, who = admin) => call('/orders/' + o.id, 'PUT', typeof body === 'string' ? { status: body } : body, who);
const row = o => DB.prepare('SELECT * FROM client_orders WHERE id=?').bind(o.id).first();
const owes = async () => Number(ok(await call('/me', 'GET', null, client)).summary.outstanding);
const adjustments = async () => ok(await call('/payments', 'GET', null, client)).adjustments;

// ---- API: any status to any status ----
const a = await mk('STATUS-ALL');
assert.equal(await owes(), 20);
for (const s of ['processing', 'shipped', 'delivered', 'shipped', 'pending', 'delivered', 'processing', 'pending']) { const r = ok(await status(a, s)); assert.equal(r.order.status, s, s); }
assert.equal((await row(a)).delivered_at === null, true, 'delivered date cleared once it is no longer delivered');
ok(await status(a, 'delivered')); assert.ok((await row(a)).delivered_at > 0);
ok(await status(a, 'shipped')); assert.equal((await row(a)).delivered_at, null);
// Clients still can't do any of this.
assert.equal((await status(a, 'pending', client)).status, 403);
assert.equal((await status(a, { status: 'cancelled', fee: 0 }, client)).status, 403);

// ---- cancel directly with a fee, reopen, cancel again with another fee ----
const b = await mk('CANCEL-FEE');
assert.equal(await owes(), 40);
let r = await status(b, { status: 'cancelled', fee: '4.00', reason: 'Customer asked' }); ok(r);
assert.equal((await row(b)).status, 'cancelled'); assert.equal((await row(b)).cancellation_reason, 'Customer asked');
assert.equal(await owes(), 20 + 4, 'a cancelled order is not billed, only its fee');
assert.deepEqual((await adjustments()).map(x => x.amount), [4]);
ok(await status(b, 'processing'));
assert.equal(await owes(), 40, 'reopened: billed again, the cancellation fee is gone');
assert.deepEqual(await adjustments(), [], 'a zero fee is not listed to the client');
for (const fee of ['abc', -1, 1.234]) assert.equal((await status(b, { status: 'cancelled', fee })).status, 400, 'bad fee ' + fee);
ok(await status(b, { status: 'cancelled', fee: 6 })); assert.equal(await owes(), 20 + 6); assert.deepEqual((await adjustments()).map(x => x.amount), [6]);
ok(await status(b, 'shipped')); assert.equal(await owes(), 40);
const ev = (await DB.prepare("SELECT detail FROM order_events WHERE order_id=? AND kind='status' ORDER BY id").bind(b.id).all()).results.map(x => x.detail);
assert.deepEqual(ev, ['cancelled', 'processing', 'cancelled', 'shipped'], 'every change is in the order history');
// Orders waiting for a cancellation decision can also be set straight to another status.
const c = await mk('REQUESTED');
ok(await call('/orders/' + c.id + '/request-cancellation', 'POST', { reason: 'x' }, client));
ok(await status(c, 'processing')); assert.equal((await row(c)).status, 'processing');

// ---- fee on one order ----
const d = await mk('FEE');
const before = (await row(d)); assert.ok(Number(before.commission) >= 0);
r = ok(await call('/orders/' + d.id, 'PUT', { commission: '3.50' }, admin));
assert.equal(Number(r.order.commission), 3.5); assert.equal(Number(r.order.ourShare), 3.5, 'our earnings = the fee');
assert.equal(Number((await row(d)).price), 20, 'client price does not change');
for (const body of [{ commission: 'abc' }, { commission: '-3' }]) assert.equal((await call('/orders/' + d.id, 'PUT', body, admin)).status, 400, JSON.stringify(body));
assert.equal(Number((await row(d)).commission), 3.5, 'refused changes did not save');
r = await call('/orders/' + d.id, 'PUT', { commission: '9', supplierShare: '0' }, client); // clients can't (the order is locked or the fields are ignored)
assert.equal(Number((await row(d)).commission), 3.5);
console.log('PASS API: any status to any status, cancel with fee, reopen removes the fee, history, per-order fee');

// ---- the admin screens in Chrome ----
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
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 } }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };

try {
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `admin ${lang} ${width}px`, o = await mk(`UI-${lang}-${width}`);
    const ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=orders]'); await ui.locator('[data-tab=orders]').click(); await ui.locator('[data-filter="all"]').click();
    // Paid / Not paid pill sits right under the price (19 Nov 2026: a .pay-line name clash pushed it left with a line above).
    if (width > 700) { const off = await ui.evaluate(() => [...document.querySelectorAll('td .pay-tagline')].map(l => { const b = l.parentElement.querySelector('b').getBoundingClientRect(), p = l.querySelector('.pay-tag').getBoundingClientRect(); const rtl = getComputedStyle(l).direction === 'rtl'; return [Math.round(Math.abs(rtl ? b.left - p.left : b.right - p.right)), getComputedStyle(l).borderTopStyle]; }));
      assert.ok(off.length > 0, tag + ' pills in the list'); for (const [dx, line] of off) { assert.ok(dx <= 3, tag + ' pill under the price, off by ' + dx); assert.equal(line, 'none', tag + ' no line above the pill'); } }
    // Profit per order in the list (Daniel, 26 Nov 2026): our fee + the supplier share, admins only.
    const prof = await ui.locator(`tr[data-open-order="${o.id}"] td.profit-cell`).innerText(); assert.match(prof, /\d/, tag + ' profit on the order: ' + prof);
    await page.screenshot({ path: path.join(out, `${lang}-${width}-profit.png`) });
    await ui.locator(`tr[data-open-order="${o.id}"]`).click(); await ui.waitForSelector('[data-set-status]');
    assert.deepEqual(await ui.locator('[data-set-status]').evaluateAll(b => b.map(x => x.dataset.setStatus)), ['pending', 'processing', 'shipped', 'delivered'], tag + ' all four statuses');
    await ui.locator('[data-set-status="shipped"]').click(); await ui.waitForSelector('dialog.shipw[open]'); await ui.locator('dialog.shipw [data-sw-skip]').click(); // no tracking yet: the ship window asks first (QA batch 3)
    await page.waitForTimeout(900); assert.equal((await row(o)).status, 'shipped', tag);
    // The Shipped filter is always on the chip row and lists the shipped order (29 Oct 2026).
    await page.keyboard.press('Escape'); await ui.locator('[data-filter="shipped"]').click(); await page.waitForTimeout(300);
    assert.ok(await ui.locator(`tr[data-open-order="${o.id}"]`).count(), tag + ' Shipped filter lists it'); await page.screenshot({ path: path.join(out, `${lang}-${width}-shipped.png`) });
    await ui.locator('[data-filter="all"]').click(); await ui.locator(`tr[data-open-order="${o.id}"]`).click(); await ui.waitForSelector('[data-set-status]');
    await ui.locator('[data-set-status="pending"]').click(); await page.waitForTimeout(900); assert.equal((await row(o)).status, 'pending', tag + ' back to pending');
    // Fee on this order.
    await ui.locator('[data-fold="op-fee"]').evaluate(d => { d.open = true; }); // the fee box is folded since 7 Nov 2026
    await ui.locator('[data-fees-form] [name=commission]').fill('5');
    await ui.locator('[data-fees-form] [type=submit]').click(); await page.waitForTimeout(900);
    assert.equal(Number((await row(o)).commission), 5, tag + ' fee on this order');
    // Cancel: "Cancelled" in the status row opens the cancel window (8 Nov 2026); Keep the orders changes nothing.
    const cw = ui.locator('dialog[data-cancel-window]');
    await ui.locator('aside.drawer [data-cancel-window]').click(); await cw.waitFor();
    await cw.locator('.cxw-actions [data-cw-close]').click(); await cw.waitFor({ state: 'detached' });
    assert.equal((await row(o)).status, 'pending', tag + ' Keep the orders does not cancel');
    await ui.locator('aside.drawer [data-cancel-window]').click(); await cw.waitFor();
    await cw.locator('[data-cw-fee]').fill('4'); await page.screenshot({ path: path.join(out, `${lang}-${width}-cancel-window.png`) });
    await cw.locator('[data-cw-go]').click(); await cw.waitFor({ state: 'detached', timeout: 15000 }); await page.waitForTimeout(600);
    assert.equal((await row(o)).status, 'cancelled', tag + ' cancelled');
    assert.equal(Number((await DB.prepare("SELECT amount FROM client_balance_adjustments WHERE order_id=? AND kind='cancellation_fee'").bind(o.id).first()).amount), 4);
    assert.match(await ui.locator('[data-d-info]').innerText(), lang === 'en' ? /This order is cancelled\. Choose a status to reopen it/ : /ההזמנה מבוטלת/, tag + ' reopen hint');
    assert.equal(await ui.locator('aside.drawer [data-cancel-window]').count(), 0, tag + ' no cancel button on a cancelled order');
    await ui.locator('[data-set-status="processing"]').click(); await page.waitForTimeout(1000);
    assert.equal((await row(o)).status, 'processing', tag + ' reopened');
    assert.equal(Number((await DB.prepare("SELECT amount FROM client_balance_adjustments WHERE order_id=? AND kind='cancellation_fee'").bind(o.id).first()).amount), 0, tag + ' fee removed');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' no sideways scroll');
    // Bulk "Cancelled" (Erwin, 26 Oct 2026, KumoBags): requests are approved and others cancelled, each with the supplier's
    // cancellation fee from the sheet (none = free), checked in the cancel window first (8 Nov 2026).
    const rq = await mk(`BULK-REQ-${lang}-${width}`), pd = await mk(`BULK-PEND-${lang}-${width}`);
    ok(await call('/orders/' + rq.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client));
    await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=6.5 WHERE id=?').bind(rq.id).run();
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const u = page.frame({ name: 'admin' }); await u.waitForSelector('[data-tab=orders]'); await u.locator('[data-tab=orders]').click(); await u.locator('[data-filter="all"]').click();
    await u.locator(`tr[data-open-order="${rq.id}"]`).click(); await u.waitForSelector('.cancel-sup');
    assert.match(await u.locator('.cancel-sup').innerText(), /6\.50/, tag + ' request card shows the supplier fee');
    await u.locator('.cancel-sup').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${lang}-${width}-request-supplier-fee.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await u.locator(`[data-pick="${rq.id}"]`).check(); await u.locator(`[data-pick="${pd.id}"]`).check();
    // Phones (QA 19 Nov 2026): the bar is one short line; the edit boxes open under "Change".
    const barH = () => u.locator('[data-bulk-bar]').evaluate(b => Math.round(b.getBoundingClientRect().height));
    if (width < 721) {
      await u.locator('[data-bulk-bar]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${lang}-${width}-bulk-folded.png`) });
      assert.ok(await barH() <= 64, tag + ' folded bulk bar is one line: ' + await barH());
      assert.equal(await u.locator('[data-bulk-status]').isVisible(), false, tag + ' boxes folded');
      await u.locator('[data-bulk-toggle]').click();
      assert.equal(await u.locator('[data-bulk-toggle]').getAttribute('aria-expanded'), 'true', tag);
      await page.screenshot({ path: path.join(out, `${lang}-${width}-bulk-open.png`) });
    } else assert.equal(await u.locator('[data-bulk-toggle]').isVisible(), false, tag + ' no Change button on desktop');
    // Shipped for orders without a tracking number asks first, like one order does (23 Dec 2026).
    await u.locator('[data-bulk-status]').selectOption('shipped'); await u.locator('[data-bulk="status"]').click(); await page.waitForTimeout(300);
    assert.match(await u.locator('[data-bulk="status"]').innerText(), lang === 'en' ? /^Ship 2 without tracking$/ : /2 .*בלי מספר מעקב/, tag + ' bulk Shipped asks first');
    assert.notEqual((await row(pd)).status, 'shipped', tag + ' nothing shipped yet'); await page.screenshot({ path: path.join(out, `${lang}-${width}-bulk-ship-ask.png`) });
    // Another status picked while it asks: the button goes back to "Set status" (it used to save the new status under the old words).
    await u.locator('[data-bulk-status]').selectOption('delivered'); await page.waitForTimeout(200);
    assert.match(await u.locator('[data-bulk="status"]').innerText(), lang === 'en' ? /^Set status$/ : /^(?!.*בלי מספר מעקב)[\u0590-\u05FF ]+$/, tag + ' changing the status ends the question');
    // It also ends by itself after 4 seconds.
    await u.locator('[data-bulk-status]').selectOption('shipped'); await u.locator('[data-bulk="status"]').click();
    await u.waitForFunction(() => !document.querySelector('[data-bulk="status"]').dataset.armed, null, { timeout: 6000 });
    await u.locator('[data-bulk-status]').selectOption('cancelled'); await u.locator('[data-bulk="status"]').click();
    const bw = u.locator('dialog[data-cancel-window]'); await bw.waitFor();
    assert.equal((await row(rq)).status, 'cancellation_requested', tag + ' bulk: the window only asks');
    await page.screenshot({ path: path.join(out, `${lang}-${width}-bulk-cancel.png`) });
    await bw.locator('[data-cw-go]').click(); await bw.waitFor({ state: 'detached', timeout: 15000 }); await page.waitForTimeout(600);
    assert.deepEqual([(await row(rq)).status, (await row(pd)).status], ['cancelled', 'cancelled'], tag + ' bulk cancelled both');
    const feeOf = async x => Number((await DB.prepare("SELECT amount FROM client_balance_adjustments WHERE order_id=? AND kind='cancellation_fee'").bind(x.id).first())?.amount || 0);
    assert.deepEqual([await feeOf(rq), await feeOf(pd)], [6.5, 0], tag + ' each with its supplier fee');
    // Bulk Shipped saves on the second click; with a tracking number one click is enough.
    const s1 = await mk(`BULK-SHIP-${lang}-${width}`), s2 = await mk(`BULK-TRACK-${lang}-${width}`);
    await DB.prepare('UPDATE client_orders SET tracking_number=? WHERE id=?').bind('SAMPLE123456', s2.id).run();
    for (const [x, clicks] of [[s1, 2], [s2, 1]]) {
      await page.goto(`${base}/test-admin.html?lang=${lang}`); const v = page.frame({ name: 'admin' }); await v.waitForSelector('[data-tab=orders]'); await v.locator('[data-tab=orders]').click(); await v.locator('[data-filter="all"]').click();
      await v.locator(`[data-pick="${x.id}"]`).check(); if (await v.locator('[data-bulk-toggle]').isVisible()) await v.locator('[data-bulk-toggle]').click();
      await v.locator('[data-bulk-status]').selectOption('shipped');
      for (let k = 1; k <= clicks; k++) { await v.locator('[data-bulk="status"]').click(); await page.waitForTimeout(700); assert.equal((await row(x)).status === 'shipped', k === clicks, `${tag} bulk Shipped, ${clicks} click(s): after click ${k}`); }
    }
    assert.deepEqual(errors, [], tag); console.log(`PASS ${tag}: all statuses, back to pending, fee on order (+ error), cancel window with fee, reopen`);
    await ctx.close();
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
