// Check: orders on hold (Erwin, 6 Dec 2026: "we need to make this easier in the supplier portal, the client portal and
// the admin portal"). A price request the supplier answers with "Wait for the item" puts the order on hold: it leaves
// the client's balance, Send the total and the pay checklist, the admin's Record payment list (shown apart, greyed) and
// "Not paid yet". Giving the final cost lifts the hold. An admin can hold any order with a reason the client sees and
// release it. A paid order on hold keeps its money. Screenshots: client EN/HE 1440 + 390, admin EN 1440 + HE 390,
// supplier EN/ZH 1440 + 390.
//   node checks/check-order-hold.mjs      (run from the repo root)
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'order-hold');
await mkdir(out, { recursive: true });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const resp = await route(new Request(url, { method: req.method, headers: req.headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) }), { db: DB, env });
      res.writeHead(resp.status, Object.fromEntries(resp.headers)); res.end(Buffer.from(await resp.arrayBuffer())); return;
    }
    if (url.pathname === '/test-admin.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html data-theme=light><body style=margin:0><iframe name=admin src="/admin/?lang=${url.searchParams.get('lang') || 'en'}" style="width:100%;height:100vh;border:0"></iframe></body></html>`); return; }
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const data = await readFile(path.join(root, file));
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };

const { admin, client, id } = await seed();
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=', photo = { filename: 'p.png', data: 'data:image/png;base64,' + png };
const mk = async (ref, date, cost) => {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, orderDate: date, itemTitle: 'Walnut stand', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + ref, photos: [photo] }, client)).order;
  ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o.id;
};
const A = await mk('SHOP-301', '2026-11-02', 20), B = await mk('SHOP-302', '2026-11-06', 25), C = await mk('SHOP-303', '2026-11-09', 30);
const summary = async () => ok(await call('/me', 'GET', null, client)).user?.summary || ok(await call('/me', 'GET', null, client)).summary;
const balance = async () => Number((await summary()).outstanding);
const order = async oid => ok(await call('/orders', 'GET', null, client)).orders.find(o => o.id === oid);
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });

try {
  // ---------- API ----------
  assert.equal(await balance(), 75, 'three billed orders');
  ok(await call('/orders/' + B + '/cost-revision', 'POST', { competitorPrice: 18 }, client));
  const answer = body => call(`/supplier/price-requests/order/${B}`, 'POST', body, sup);
  assert.equal((await answer({ action: 'wait', until: '2020-01-01' })).status, 400, 'a date far in the past is refused');
  const until = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10);
  assert.equal(ok(await answer({ action: 'wait', until })).wait, true);
  let r = ok(await call('/supplier/price-requests', 'GET', null, sup));
  assert.deepEqual([r.toAnswer.length, r.waitItem.map(x => [x.id, x.wait.until])], [0, [[B, until]]], 'shown apart as Waiting for the item');
  assert.equal(ok(await call('/supplier/alerts', 'GET', null, sup)).requests, 1, 'still in the red badge until the final cost is given (Erwin, 6 Dec 2026)');
  let ob = await order(B);
  assert.deepEqual([ob.hold.kind, ob.hold.until, ob.hold.by], ['measure', until, undefined], 'the client sees the hold, not who set it');
  assert.match(ob.hold.reason, /measured and weighed/);
  let s = await summary();
  assert.deepEqual([Number(s.outstanding), Number(s.billed), s.held.count, Number(s.held.amount)], [50, 50, 1, 25], 'the held order is not billed yet');
  assert.equal(Number(s.parts.orders) + Number(s.parts.fees) + Number(s.parts.other) + Number(s.parts.subscription || 0), Number(s.billed), 'the bill parts still add up');
  assert.ok(await DB.prepare("SELECT 1 AS x FROM order_events WHERE order_id = ? AND kind = 'hold_set'").bind(B).first(), 'the client is told');
  // Paying for a held order is refused; admins see it apart.
  const pay = await call('/admin/payments', 'POST', { clientId: id, amount: 25, paidAt: '2026-11-20', method: 'Bank transfer', orderIds: [B] }, admin);
  assert.equal(pay.status, 400); assert.match(pay.data.error, /on hold/);
  // Admin hold by hand: reason required; release puts it back on the bill.
  assert.equal((await call('/admin/orders/' + C + '/hold', 'POST', { reason: '' }, admin)).status, 400, 'reason needed');
  ok(await call('/admin/orders/' + C + '/hold', 'POST', { reason: 'Checking the final shipping price.' }, admin));
  assert.equal(await balance(), 20, 'two orders on hold');
  ok(await call('/admin/orders/' + C + '/hold', 'POST', { release: true }, admin));
  assert.equal(await balance(), 50, 'released: on the bill again');
  assert.ok(await DB.prepare("SELECT 1 AS x FROM order_events WHERE order_id = ? AND kind = 'hold_released'").bind(C).first());
  ok(await call('/admin/orders/' + C + '/hold', 'POST', { reason: 'Checking the final shipping price.', until }, admin));
  console.log('PASS API: supplier wait = on hold, left out of the bill, payments refused for it; admin hold / release');

  // ---------- client portal ----------
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `client-${lang}-${width}`, ctx = await session(client, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=pay`); await page.reload(); await page.waitForSelector('#pay-flow', { timeout: 8000 }).catch(async e => { console.log(errors, (await page.locator('body').innerText()).slice(0, 600)); throw e; });
    const ticks = await page.locator('#transfer-form [name=poOrder]').evaluateAll(i => i.map(x => Number(x.value)));
    assert.deepEqual(ticks, [A], tag + ': only the order not on hold can be paid');
    assert.equal(await page.locator('#transfer-form [name=amount]').inputValue(), '20.00', tag);
    const held = page.locator('[data-held-card]');
    assert.equal(await held.locator('.po-row').count(), 2, tag);
    if (lang === 'en') assert.match(await held.innerText(), /Not due yet: price being checked[\s\S]*SHOP-302[\s\S]*Waiting for final price[\s\S]*SHOP-303[\s\S]*Checking the final shipping price/i);
    else assert.match(await held.innerText(), /עוד לא לתשלום: המחיר בבדיקה[\s\S]*ממתינה למחיר סופי/);
    await held.scrollIntoViewIfNeeded(); await shot(page, tag + '-payments');
    // Statement tile.
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=statement`); await page.waitForTimeout(400);
    if (await page.locator('[data-statement]').count()) { if (lang === 'en') assert.match(await page.locator('[data-statement]').innerText(), /Waiting for final price\s*2/); await page.locator('[data-statement]').scrollIntoViewIfNeeded(); await shot(page, tag + '-statement'); }
    // Order drawer: tag + why.
    await page.goto(`${base}/portal/?lang=${lang}#/orders`); await page.waitForSelector(`[data-open-order="${B}"]`);
    await page.locator(`[data-open-order="${B}"]`).first().click(); await page.waitForSelector('.hold-note');
    if (lang === 'en') assert.match(await page.locator('.hold-note').innerText(), /measured and weighed/);
    await shot(page, tag + '-drawer');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }

  // ---------- admin ----------
  for (const [lang, width] of [['en', 1440], ['he', 390]]) {
    const tag = `admin-${lang}-${width}`, ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); await page.waitForTimeout(300); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=clients]');
    await ui.locator('[data-tab=clients]').click(); await ui.locator(`[data-open-client="${id}"]`).first().click();
    await ui.locator('.gtabs button').nth(2).click(); await page.waitForTimeout(300); await ui.locator('.subtabs [data-ctab=payments]').click();
    await ui.waitForSelector('.pay-cards'); await page.waitForTimeout(400);
    await ui.locator('[data-pay-new]').first().click(); await ui.waitForSelector('[data-pay-form] [data-po-held]');
    const pf = ui.locator('[data-pay-form]');
    assert.deepEqual(await pf.locator('[name=poOrder]').evaluateAll(i => i.map(x => Number(x.value))), [A], tag + ': held orders are not in the checklist');
    assert.equal(await pf.locator('[data-po-held] input[disabled]').count(), 2, tag + ': shown apart, can’t be ticked');
    await pf.locator('[data-po-held]').scrollIntoViewIfNeeded(); await shot(page, tag + '-record-payment');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await ui.locator('[data-tab=orders]').click(); await page.waitForTimeout(300);
    await ui.locator(`[data-open-order="${C}"]`).first().click(); await ui.waitForSelector('[data-hold-card]');
    if (lang === 'en') assert.match(await ui.locator('[data-hold-card]').innerText(), /On hold[\s\S]*Price being checked[\s\S]*Checking the final shipping price[\s\S]*Release hold/i);
    await ui.locator('[data-hold-card]').scrollIntoViewIfNeeded(); await shot(page, tag + '-order-panel');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }

  // ---------- supplier ----------
  for (const lang of ['en', 'zh']) for (const width of [1440, 390]) {
    const tag = `supplier-${lang}-${width}`, ctx = await session(sup, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#requests`); await page.waitForSelector('[data-rtab=waititem]');
    await page.click('[data-rtab=waititem]'); await page.waitForSelector('.sp-waititem');
    if (lang === 'zh') assert.match(await page.locator('.sp-waititem').innerText(), /等待商品到货/);
    assert.equal(await page.locator('input[value=wait]').count(), 0, tag + ': already waiting, no second wait');
    await shot(page, tag + '-waiting');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
  // A new request shows the third choice.
  ok(await call('/orders/' + A + '/cost-revision', 'POST', { competitorPrice: 15 }, client));
  {
    const ctx = await session(sup, 1440), page = await ctx.newPage();
    await page.goto(`${base}/supplier/?lang=en#requests`); await page.waitForSelector('form[data-req]');
    await page.locator('input[value=wait]').check(); await page.waitForSelector('form[data-req] [name=until]');
    await shot(page, 'supplier-en-1440-wait-choice'); await ctx.close();
  }

  // ---------- the final cost lifts the hold ----------
  ok(await answer({ action: 'accept', cost: '22' }));
  ob = await order(B);
  assert.equal(ob.hold, null, 'final cost given: no longer on hold');
  assert.equal(await balance(), Math.round((20 + Number(ob.price)) * 100) / 100, 'A + B with its new price (C still held by the admin)'); assert.ok(Number(ob.price) < 25, 'the new cost is on the bill');
  console.log('PASS final cost lifts the supplier hold; the order is on the bill with its new price');
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
