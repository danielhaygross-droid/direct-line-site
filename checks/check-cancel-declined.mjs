// Local check: a supplier declines a client's cancel request with a reason (Erwin, 15 Dec 2026).
//   node checks/check-cancel-declined.mjs      (run from the repo root)
// The request closes at once (order back to its earlier status), the client sees "Cancel request declined" with the
// reason in the order and the bell (never the supplier's name), the admin sees it in the order panel, a shipped order
// warns before Accept cancel, and old answered requests close from the banner. Real SQL on PGlite, real screens in Chrome.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
import { CANCEL_REASON_SCHEMA } from '../server/supplier-queue.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'cancel-declined');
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
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=';
const { admin, client } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const mk = async ref => ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, buyerName: 'Buyer ' + ref, address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + ref, photos: [{ filename: 'p.png', data: 'data:image/png;base64,' + png }] }, client)).order;
const E1 = await mk('CD-100'), E2 = await mk('CD-200'), E3 = await mk('CD-300'), E4 = await mk('CD-400');
for (const o of [E1, E3, E4]) ok(await call('/orders/' + o.id + '/request-cancellation', 'POST', { reason: 'Customer changed mind' }, client));
// E2: already shipped when the client asked to cancel (most of Ada's live rows were like this).
await DB.prepare("UPDATE client_orders SET status='cancellation_requested', cancellation_previous_status='shipped', cancellation_reason='Customer changed mind' WHERE id=?").bind(E2.id).run();
// E3, E4: answered "can't cancel" before this change, so the request is still open.
const t0 = Math.floor(Date.now() / 1000);
// E3 like Ada's live rows: typed in Chinese (17 Dec: the client must read it in English / Hebrew).
for (const [o, why] of [[E3, '已经发货。'], [E4, 'Already shipped']]) await DB.prepare("UPDATE client_orders SET cancel_reply=?, cancel_reply_at=?, cancel_reply_by='Ada' WHERE id=?").bind(why, t0, o.id).run();
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const cookieOf = c => ({ name: c.split('=')[0], value: decodeURIComponent(c.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' });
const session = async (cookie, width, name) => { const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ ...cookieOf(cookie), ...(name ? { name } : {}) }]); const page = await ctx.newPage(); page.on('dialog', d => d.accept().catch(() => {})); return { ctx, page }; };
const put = (id, value) => call('/supplier/orders/' + id, 'PUT', { field: 'cancelAnswer', value }, sup);
const order = async id => ok(await call('/admin/orders', 'GET', null, admin)).orders.find(o => o.id === id);
const WHY = 'The parcel already left our warehouse.';
const errors = [];
try {
  // ---- API: decline closes the request, the client gets the reason ----
  ok(await put(E1.id, { accept: false, reason: WHY }));
  const a1 = await order(E1.id);
  assert.equal(a1.status, 'pending', 'back to its earlier status'); assert.equal(a1.cancelDeclined?.why, WHY);
  const c1 = ok(await call('/orders', 'GET', null, client)).orders.find(o => o.id === E1.id);
  assert.equal(c1.status, 'pending'); assert.equal(c1.cancelDeclined?.why, WHY, 'client sees the reason'); assert.ok(!('cancelReply' in c1));
  const bellJson = JSON.stringify(ok(await call('/notifications', 'GET', null, client)));
  assert.ok(bellJson.includes('cancel_declined') && bellJson.includes(WHY), 'client bell item'); assert.ok(!bellJson.includes('Ada'), 'no supplier name');
  console.log('PASS decline closes the request (API)');

  // ---- client portal: order drawer + bell, EN/HE, 1440/390 ----
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, { ctx, page } = await session(client, w, 'dl_session'); page.on('pageerror', e => errors.push('portal-' + tag + ': ' + e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/orders`); await page.waitForSelector(`tr[data-open-order="${E1.id}"]`); await page.waitForTimeout(300);
    await page.locator(`tr[data-open-order="${E1.id}"]`).scrollIntoViewIfNeeded(); await page.locator(`tr[data-open-order="${E1.id}"]`).click();
    await page.waitForSelector('[data-cancel-declined]'); await page.waitForTimeout(400);
    const note = await page.locator('[data-cancel-declined]').innerText();
    assert.ok(note.includes(WHY), tag + ' reason in the order'); if (lang === 'en') assert.match(note, /Cancel request declined/);
    assert.ok(!/Ada/.test(note), tag + ' no supplier name');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ' no sideways scroll');
    await page.locator('[data-cancel-declined]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `portal-${tag}-order.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.locator('[data-bell]').first().click(); await page.waitForTimeout(500);
    if (lang === 'en') assert.match(await page.locator('body').innerText(), /Cancel request declined/, tag + ' bell');
    await page.screenshot({ path: path.join(out, `portal-${tag}-bell.png`) });
    await ctx.close(); console.log('PASS portal', tag);
  }

  // ---- admin order panel ----
  for (const lang of ['en', 'he']) {
    const { ctx, page } = await session(admin, 1440, 'dl_session'); page.on('pageerror', e => errors.push('admin-' + lang + ': ' + e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=orders]');
    await ui.locator('[data-tab=orders]').click(); await ui.locator('[data-filter="all"]').click(); await ui.waitForSelector(`tr[data-open-order="${E1.id}"]`);
    await ui.locator(`tr[data-open-order="${E1.id}"] td.wide`).click(); await ui.waitForSelector('[data-cancel-declined]'); await page.waitForTimeout(400);
    assert.ok((await ui.locator('[data-cancel-declined]').innerText()).includes(WHY), lang + ' admin sees the reason');
    await ui.locator('[data-cancel-declined]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `admin-${lang}-1440-order.png`) });
    await ctx.close(); console.log('PASS admin', lang);
  }

  // ---- supplier: shipped order warns, decline with a preset reason ----
  for (const [lang, w] of [['zh', 390], ['en', 1440]]) { // en last: it sends the decline
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('sup-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-alert [data-cxreq]');
    await page.locator('[data-tab="cxreq"]').click(); await page.locator(`[data-open="${E2.id}"]:visible`).first().click();
    await page.waitForSelector('#sp-drawer [data-cxl-shipped]');
    if (lang === 'en') assert.match(await page.locator('[data-cxl-shipped]').innerText(), /already shipped/i);
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-shipped-warning.png`) });
    await page.locator(`[data-cxl-open-no="${E2.id}"]`).click(); await page.waitForSelector('.sp-cxl-why');
    assert.equal(await page.locator('[name=cxlwhy][value="Already shipped"]').isChecked(), true, 'shipped order: the reason is picked');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-decline-form.png`) });
    if (lang === 'en') { await page.locator(`[data-cxl-no="${E2.id}"]`).click(); await page.waitForSelector('#sp-drawer .sp-cxl-why', { state: 'detached' }); await page.waitForTimeout(400); }
    await ctx.close(); console.log('PASS supplier decline form', lang, w);
  }
  const a2 = await order(E2.id); assert.equal(a2.status, 'shipped', 'shipped order back to shipped'); assert.equal(a2.cancelDeclined?.why, 'Already shipped');

  // ---- supplier: close the requests answered before this change, from the banner ----
  { const { ctx, page } = await session(sup, 1440); page.on('pageerror', e => errors.push('sup-close: ' + e.message));
    // Ada's report (16 Dec): answered requests don't count as open: no red banner, no tab badge, no bell count.
    assert.equal(ok(await call('/supplier/alerts', 'GET', null, sup)).cancelRequests, 0, 'bell: answered requests are not open');
    await page.goto(`${base}/supplier/?lang=en#orders`); await page.waitForSelector('[data-cx-answered] [data-cxreq]');
    assert.equal(await page.locator('[data-cx-open]').count(), 0, 'no red "don\'t buy or ship" banner when all are answered');
    assert.match(await page.locator('[data-cx-answered]').innerText(), /2 answered[\s\S]*can.t be cancelled/);
    assert.equal(await page.locator('[data-tab="cxreq"] .sp-badge').count(), 0, 'tab badge only counts unanswered requests');
    await page.screenshot({ path: path.join(out, 'sup-en-1440-answered-banner.png') });
    await page.locator('[data-tab="cxreq"]').click();
    await page.waitForSelector('[data-cxl-close-all]'); assert.match(await page.locator('[data-cxl-close-all]').innerText(), /Close the answered ones \(2\)/);
    assert.equal(await page.locator('[data-cxl-reopen]').count(), 0, 'no Accept cancel button on answered rows in the list');
    await page.screenshot({ path: path.join(out, 'sup-en-1440-close-answered.png') });
    await page.locator('[data-cxl-close-all]').click(); await page.waitForSelector('[data-cxl-close-all]', { state: 'detached' }); await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, 'sup-en-1440-after-close.png') });
    await ctx.close(); }
  for (const o of [E3, E4]) { const x = await order(o.id); assert.equal(x.status, 'pending', 'closed'); assert.equal(x.cancelDeclined?.why, 'Already shipped'); }
  console.log('PASS close the answered ones');

  // ---- 17 Dec: Chinese reasons already sent to clients are rewritten once to the English preset ----
  await DB.prepare("UPDATE client_orders SET cancel_reply='该订单无法取消，已发货。' WHERE id=?").bind(E4.id).run();
  await DB.prepare("UPDATE order_events SET detail='已经发货' WHERE order_id=? AND kind='cancel_declined'").bind(E4.id).run();
  for (const sql of CANCEL_REASON_SCHEMA) await DB.prepare(sql).run();
  for (const sql of CANCEL_REASON_SCHEMA) await DB.prepare(sql).run(); // runs on every start: must stay harmless
  assert.equal((await order(E4.id)).cancelDeclined?.why, 'Already shipped', 'old Chinese reason rewritten');
  assert.ok(!JSON.stringify(ok(await call('/notifications', 'GET', null, client))).includes('已'), 'no Chinese left in the client bell');
  for (const lang of ['he', 'en']) {
    const { ctx, page } = await session(client, 390, 'dl_session'); page.on('pageerror', e => errors.push('portal-zh-' + lang + ': ' + e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/orders`); await page.waitForSelector(`tr[data-open-order="${E3.id}"]`); await page.waitForTimeout(300);
    await page.locator(`tr[data-open-order="${E3.id}"]`).scrollIntoViewIfNeeded(); await page.locator(`tr[data-open-order="${E3.id}"]`).click();
    await page.waitForSelector('[data-cancel-declined]'); await page.waitForTimeout(400);
    const note = await page.locator('[data-cancel-declined]').innerText(), word = lang === 'he' ? 'ההזמנה כבר נשלחה' : 'Already shipped';
    assert.ok(note.includes(word) && !/[\u4e00-\u9fff]/.test(note), lang + ' order: reason in the client language: ' + note);
    await page.locator('[data-cancel-declined]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `portal-${lang}-390-zh-reason.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.locator('[data-bell]').first().click(); await page.waitForTimeout(500);
    const bell = await page.locator('body').innerText();
    assert.ok(bell.includes(word) && !/[\u4e00-\u9fff]/.test(bell), lang + ' bell: reason in the client language');
    await page.screenshot({ path: path.join(out, `portal-${lang}-390-zh-bell.png`) });
    await ctx.close(); }
  console.log('PASS Chinese reasons reach the client in English / Hebrew');

  // ---- a new request clears the old decline ----
  ok(await call('/orders/' + E1.id + '/request-cancellation', 'POST', { reason: 'Asked again' }, client));
  const again = ok(await call('/orders', 'GET', null, client)).orders.find(o => o.id === E1.id);
  assert.equal(again.status, 'cancellation_requested'); assert.equal(again.cancelDeclined, null, 'new request clears the decline');
  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS cancel declined: supplier declines with a reason, the request closes, the client sees it (order + bell), admin sees it, shipped orders warn, old answers close from the banner. Screenshots: ' + out);
} finally { if (errors.length) console.log('PAGE ERRORS', errors); await browser.close(); server.close(); }
