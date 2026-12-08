// Check: the admin Overview shows all clients' cancelled-order money and a "Money by month" chart (Erwin, 27 Oct 2026).
// Two clients with orders, payments, a cancellation with a fee and a refund; the API totals add up over the clients,
// the chart has the right month values, its range and line switches work, and a client row opens that client's
// Payments. Screenshots EN/HE at 1440 and 390 px.
//   node checks/check-overview-money.mjs      (run from the repo root)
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'overview-money');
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
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const mk = async (who, st, ref, cost, date) => { const o = ok(await call('/orders', 'POST', { storeId: st.id, orderRef: ref, orderDate: date, buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, who)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return (await call('/orders', 'GET', null, who)).data.orders.find(x => x.id === o.id); };
const A = await mk(client, store, 'ONE-1', 20, '2026-09-10'), B = await mk(client, store, 'ONE-2', 30, '2026-10-05'), C = await mk(client, store, 'ONE-3', 15, '2026-10-06');
ok(await call('/admin/payments', 'POST', { clientId: id, amount: A.price + B.price, paidAt: '2026-10-20', method: 'Bank transfer', orderIds: [A.id, B.id] }, admin));
await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=5 WHERE id=?').bind(B.id).run();
ok(await call('/orders/' + B.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client)); ok(await call('/orders/' + B.id + '/approve-cancellation', 'POST', {}, admin));
ok(await call('/admin/refunds', 'POST', { clientId: id, amount: 10, date: '2026-10-27', method: 'Bank transfer' }, admin));
// A second client with one cancelled paid order.
const made = ok(await call('/admin/users', 'POST', { username: 'secondclient', name: 'Second Client', password: 'clientpass123', role: 'client' }, admin));
const two = { id: made.id, client: (await call('/login', 'POST', { username: 'secondclient', password: 'clientpass123' })).cookie };
{ const t = ok(await call('/terms', 'GET', null, two.client)); ok(await call('/terms/accept', 'POST', { version: t.policy.version, accepted: true }, two.client)); }
const store2 = ok(await call('/client-stores', 'GET', null, two.client)).stores[0];
const E = await mk(two.client, store2, 'TWO-1', 40, '2026-10-08');
ok(await call('/admin/payments', 'POST', { clientId: two.id, amount: E.price, paidAt: '2026-10-21', method: 'Bank transfer', orderIds: [E.id] }, admin));
ok(await call('/orders/' + E.id + '/request-cancellation', 'POST', { reason: 'Changed mind' }, two.client)); ok(await call('/orders/' + E.id + '/approve-cancellation', 'POST', {}, admin));

const ov = ok(await call('/admin/overview', 'GET', null, admin)), cx = ov.cancelled;
const one = ok(await call('/admin/payments?clientId=' + id, 'GET', null, admin)).cancelled, other = ok(await call('/admin/payments?clientId=' + two.id, 'GET', null, admin)).cancelled;
for (const k of ['count', 'paid', 'fees', 'dueBack', 'refunded', 'credit']) assert.equal(cx[k], Math.round((one[k] + other[k]) * 100) / 100, 'total ' + k + ' = sum of the clients');
assert.equal(cx.count, 2); assert.equal(cx.clients.length, 2);
const m = k => ov.months.find(r => r.month === k) || {};
assert.equal(m('2026-09').billed, A.price); assert.equal(m('2026-10').billed, C.price, 'October billed: cancelled B and E not counted');
assert.equal(m('2026-10').paid, Math.round((A.price + B.price + E.price) * 100) / 100); assert.equal(m(new Date().toISOString().slice(0, 7)).fees, 5, 'cancellation fees count in the month the cancellation was approved (today)'); assert.equal(m('2026-10').refunds, 10);
assert.equal(m('2026-10').cancelled, 2); assert.ok(m('2026-09').earned > 0, 'our earnings');
console.log('PASS overview API: cancelled totals = sum of clients; months: billed, paid, fees, refunds, earned');
// Our earnings (16 Nov 2026): client fees + the supplier share on every order that isn't cancelled, minus what the supplier
// already paid us (all money goes to the supplier first). The numbers on the card add up.
ok(await call('/admin/supplier-share', 'POST', { amount: 3, paidAt: '2026-11-06', note: 'test' }, admin));
{
  const ctx = await session(admin, 1440), page = await ctx.newPage();
  await page.goto(`${base}/test-admin.html?lang=en`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-kpi-card=earnings]');
  const card = await ui.locator('[data-kpi-card=earnings]').innerText(), n = re => Number((re.exec(card)?.[1] || 'NaN').replace(/,/g, ''));
  const total = n(/Our earnings\s*\$([\d,.]+)/), fees = n(/\$([\d,.]+) client fees/), share = n(/\$([\d,.]+) supplier share/), paid = n(/\$([\d,.]+) paid to us by the supplier/), left = n(/\$([\d,.]+) still to receive/);
  const live = (await DB.prepare("SELECT COUNT(*) AS n FROM client_orders WHERE NOT archived AND status <> 'cancelled'").first()).n;
  assert.equal(share, Number(live) * 1, 'share = $1 × every order that is not cancelled: ' + card);
  assert.equal(Math.round((fees + share) * 100), Math.round(total * 100), 'fees + share = total: ' + card);
  assert.equal(paid, 3); assert.equal(Math.round((total - paid) * 100), Math.round(left * 100), 'total − paid = still to receive: ' + card);
  await ui.locator('[data-kpi-card=earnings]').click(); await ui.waitForSelector('.kw-row, [data-kw]'); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, 'en-1440-earnings-window.png') });
  // Clients table (17 Nov 2026, Erwin: one meaning everywhere): each client's Our earnings = its fees + its share, and all
  // clients together = the Overview card's total; the client panel shows the same number.
  await page.keyboard.press('Escape'); await ui.locator('[data-tab=clients]').click(); await ui.waitForSelector('[data-earn]');
  const cells = await ui.locator('[data-earn]').allInnerTexts(), num = t => Number(t.replace(/[$,]/g, ''));
  let sum = 0; for (const c of cells) { const [tot, f, sh] = [/^\s*\$([\d,.]+)/, /\$([\d,.]+) client fees/, /\$([\d,.]+) supplier share/].map(r => num(r.exec(c)?.[1] || 'NaN')); assert.equal(Math.round((f + sh) * 100), Math.round(tot * 100), 'client: fees + share = earnings: ' + c); sum += tot; }
  assert.equal(Math.round(sum * 100), Math.round(total * 100), 'all clients = Overview Our earnings');
  await ui.locator('[data-earn]').first().click(); await ui.waitForSelector('[data-earn-panel]');
  assert.equal(await ui.locator('[data-earn-panel]').innerText(), cells[0].trim().split(/\s/)[0], 'client panel shows the same');
  await page.screenshot({ path: path.join(out, 'en-1440-client-panel-earnings.png') });
  await ctx.close(); console.log('PASS our earnings: fees + share (every order not cancelled) = total; total − paid by the supplier = still to receive');
}
try {
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `${lang}-${width}`;
    const ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=overview]');
    await ui.locator('[data-tab=overview]').click(); await ui.waitForSelector('[data-money-chart] .mc-svg'); await page.waitForTimeout(400);
    // Admin only (Erwin, 4 Nov 2026): the unpaid bills without our fee, under "Not paid yet".
    if (lang === 'en') { const k = await ui.locator('[data-kpis]').innerText(); if (/order/.test(await ui.locator('[data-kpis] .stat').nth(2).innerText())) { const n = s => Number(s.replace(/[$,]/g, '')), big = n((await ui.locator('[data-kpis] .stat').nth(2).locator('strong').innerText())), m = k.match(/Without our fee (\$[\d,.]+) · our fee (\$[\d,.]+)/); assert.ok(m, tag + ' bill without our fee'); assert.ok(Math.abs(n(m[1]) + n(m[2]) - big) < 0.01, tag + ' without our fee + our fee = what clients owe'); } }
    await ui.locator('[data-kpis]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-kpis.png`) });
    await ui.locator('[data-money-chart]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-chart.png`) });
    assert.equal(await ui.locator('[data-money-chart] [data-mc-key]').count(), 3, tag + ': 3 lines: billed, paid, our earnings');
    // v2 (29 Oct 2026): the month card shows at once, on hover (desktop) or tap (phone), with every series of that month.
    const plot = ui.locator('[data-money-chart] .mc-plot'), box = await plot.boundingBox();
    const tapX = box.x + box.width - 30, tapY = box.y + box.height / 2;
    if (width === 1440) await page.mouse.move(tapX, tapY); else await page.mouse.click(tapX, tapY);
    await ui.waitForSelector('[data-money-chart] .mc-tip.show', { timeout: 400 });
    // 3 series since 5 Nov 2026: unpaid money is the Not paid yet card; cancellation fees and refunds are in Clients & payments.
    assert.equal(await ui.locator('[data-money-chart] .mc-tip-row').count(), 3, tag + ' every series in the month card');
    assert.equal(await ui.locator('[data-cancelled-all], .ovw-grid, .mini-orders').count(), 0, tag + ' Overview: no cancelled box, Your clients or Latest orders');
    assert.match(await ui.locator('.adm-head h1').innerText(), lang === 'en' ? /^Clients overview$/ : /^סקירת לקוחות$/, tag + ' its own title');
    assert.equal(await ui.locator('.adm-head [data-new-order], .adm-head [data-add-account]').count(), 0, tag + ' no buttons on the Overview header');
    assert.equal(await ui.locator('[data-money-chart] .mc-month.on').count(), 1, tag + ' the month is highlighted');
    { const t = await ui.locator('[data-money-chart] .mc-tip').boundingBox(), bars = await ui.locator('[data-money-chart] .mc-month.on .mc-bar').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
      await page.waitForTimeout(250); const t2 = await ui.locator('[data-money-chart] .mc-tip').boundingBox();
      if (width === 1440) assert.ok(bars.every(([l, r]) => r <= t2.x || l >= t2.x + t2.width), tag + ' the card does not cover the month bars'); }
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, `${tag}-chart-tip.png`) });
    if (width === 1440) await page.mouse.move(box.x + box.width / 2, box.y - 60); else await page.mouse.click(tapX, tapY);
    await ui.waitForSelector('[data-money-chart] .mc-tip[hidden]', { state: 'attached', timeout: 400 });
    await ui.locator('[data-money-chart] [data-mc-key="billed"]').click(); assert.equal(await ui.locator('[data-money-chart] [data-mc-key="billed"].off').count(), 1, tag + ' line off');
    await ui.locator('[data-money-chart] [data-mc-key="billed"]').click(); await ui.locator('[data-money-chart] [data-mc-range="6"]').click(); assert.equal(await ui.locator('[data-money-chart] [data-mc-range="6"].on').count(), 1, tag + ' range');
    // Cancelled orders, all clients: under the clients table in Clients & payments, with its own title and Add client.
    await ui.locator('[data-tab=clients]').click(); await ui.waitForSelector('[data-cancelled-all]');
    await ui.locator('[data-list]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-clients-earnings.png`) });
    assert.match(await ui.locator('.adm-head h1').innerText(), lang === 'en' ? /^Clients & payments$/ : /^לקוחות ותשלומים$/, tag + ' Clients & payments title');
    assert.equal(await ui.locator('.adm-head [data-add-account=client]').count(), 1, tag + ' Add client on Clients & payments'); assert.equal(await ui.locator('.adm-head [data-new-order]').count(), 0, tag + ' no New order there');
    await ui.locator('[data-tab=orders]').click(); await ui.waitForFunction(() => document.querySelector('[data-tab=orders]')?.classList.contains('on'));
    assert.equal(await ui.locator('.adm-head [data-new-order]').count(), 1, tag + ' New order on Client orders'); assert.equal(await ui.locator('.adm-head [data-add-account]').count(), 0, tag + ' no Add client there');
    await ui.locator('[data-tab=clients]').click(); await ui.waitForSelector('[data-cancelled-all]');
    await ui.locator('[data-cancelled-all]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await page.screenshot({ path: path.join(out, `${tag}-cancelled.png`) });
    assert.equal(await ui.locator('[data-cancelled-all] tbody tr').count(), 2, tag);
    assert.equal(await ui.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' no sideways scroll');
    await ui.locator(`[data-cancelled-all] [data-open-client="${id}"]`).click(); await ui.waitForSelector('.cx-fold > summary');
    if (!(await ui.locator('.cx-fold').evaluate(d => d.open))) await ui.locator('.cx-fold > summary').click(); // folded in the panel since 7 Nov 2026
    await ui.waitForSelector('[data-cancelled-box]');
    assert.equal(await ui.locator('.subtabs [data-ctab=payments].on').count(), 1, tag + ' opens the client on Payments');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
