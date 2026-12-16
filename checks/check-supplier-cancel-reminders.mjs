// Check: the supplier answers cancel requests, and admins send the supplier reminders (Erwin, 4 Dec 2026: "give an option
// to suppliers to accept cancellation request" + "a feature in the admin portal to give reminders to the supplier to
// follow up on everything like orders and other matters"; the supplier enters the cancellation fee).
//  - Supplier, order panel: Accept cancel (with fee) cancels the order at once and bills the fee; Can't cancel (with a
//    reason) keeps the request open and shows the reason to admins (order panel + bell). The client never sees the supplier.
//  - Admin: Remind supplier (Overview / Orders / order panel) -> the supplier sees a banner on every page and a bell item
//    until Done; admins see Seen / Done.
// Screens: supplier EN + ZH, admin EN + HE, each at 1440 and 390.
//   node checks/check-supplier-cancel-reminders.mjs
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'supplier-cancel-reminders');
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
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=';

const { admin, client } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const mk = async (ref, cost) => { const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, buyerName: 'Buyer ' + ref, address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + ref, photos: [{ filename: 'p.png', data: 'data:image/png;base64,' + png }] }, client)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o; };
const A = await mk('CX-100', 18), B = await mk('CX-200', 22), C = await mk('CX-300', 25), D = await mk('CX-400', 20);
for (const o of [A, B, C, D]) ok(await call('/orders/' + o.id + '/request-cancellation', 'POST', { reason: 'Customer changed mind' }, client));
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
ok(await call('/admin/users', 'POST', { username: 'sup-ye', name: 'Ye', password: 'supplierpass2', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const ye = (await call('/login', 'POST', { username: 'sup-ye', password: 'supplierpass2' })).cookie;
const cookieOf = c => ({ name: c.split('=')[0], value: decodeURIComponent(c.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' }); await ctx.addCookies([cookieOf(cookie)]); const page = await ctx.newPage(); page.on('dialog', d => d.accept().catch(() => {})); return { ctx, page }; };
const put = (id, value, who = sup) => call('/supplier/orders/' + id, 'PUT', { field: 'cancelAnswer', value }, who);
const order = async id => ok(await call('/admin/orders', 'GET', null, admin)).orders.find(o => o.id === id);
const errors = [];
try {
  // ---- API guards ----
  assert.equal((await put(A.id, { accept: true, fee: 'abc' })).status, 400, 'fee must be dollars');
  assert.equal((await put(A.id, { accept: false, reason: '' })).status, 400, 'reason required');
  assert.equal((await call('/admin/supplier-reminders', 'POST', { text: 'x' }, client)).status, 403, 'clients cannot send reminders');
  assert.equal((await call('/admin/supplier-reminders', 'POST', { text: '' }, admin)).status, 400);

  // ---- 1. Can't cancel (API). 15 Dec 2026 (Erwin): it declines the request: the order goes back to how it was, the
  //      request closes, and the client sees "Cancel request declined" with the reason (never the supplier's name). ----
  ok(await put(B.id, { accept: false, reason: 'Already shipped' }));
  const b1 = await order(B.id);
  assert.equal(b1.status, 'pending', 'declined: back to the status before the request'); assert.equal(b1.cancelReply, null, 'no open request');
  assert.equal(b1.cancelDeclined.why, 'Already shipped');
  const feed = ok(await call('/admin/notifications', 'GET', null, admin));
  assert.ok(JSON.stringify(feed).includes('cxl_no'), 'admin feed has the answer');
  const cl = ok(await call('/orders', 'GET', null, client)).orders.find(o => o.id === B.id);
  assert.ok(!('cancelReply' in cl), 'client never gets the supplier answer'); assert.equal(cl.cancelDeclined.why, 'Already shipped', 'client gets the reason');
  const cnotes = JSON.stringify(ok(await call('/notifications', 'GET', null, client)));
  assert.ok(cnotes.includes('cancel_declined') && cnotes.includes('Already shipped'), 'client bell: cancel declined + reason');
  assert.ok(!cnotes.includes('Ada'), 'client bell has no supplier');
  assert.equal((await put(B.id, { accept: false, reason: 'again' })).status, 409, 'the request is closed');
  // D: answered "can't cancel" before 15 Dec 2026, so its request is still open (as Ada's 20 live rows were).
  await DB.prepare("UPDATE client_orders SET cancel_reply=?, cancel_reply_at=?, cancel_reply_by='Ada' WHERE id=?").bind('Already shipped to the warehouse', Math.floor(Date.now() / 1000), D.id).run();

  // ---- 1b. Floating window (6 Dec 2026): an order opened from the bell on another page opens over that page ----
  for (const [lang, w] of [['en', 1440], ['zh', 390]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('float-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#quotes`); await page.waitForSelector('.sp-bell summary'); await page.waitForTimeout(400);
    await page.locator('.sp-bell summary').click(); await page.locator(`[data-bell-go="cancel:${A.id}"]`).click();
    await page.waitForSelector('#sp-drawer.sp-floating');
    assert.match(await page.evaluate(() => location.hash), /quotes/, 'stays on the page under the window');
    const box = await page.locator('#sp-drawer').boundingBox();
    if (w >= 700) assert.ok(box.x > 40 && box.x + box.width < w - 40, 'window in the middle'); else assert.ok(box.y > 40, 'sheet from the bottom');
    assert.equal(await page.locator('#sp-drawer [data-next]').count(), 0, 'no Next order in the window');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-floating.png`) });
    await page.locator('#sp-drawer .sp-dfoot [data-close]').click(); await page.waitForTimeout(300);
    assert.equal(await page.locator('#sp-drawer').count(), 0, 'closed'); assert.match(await page.evaluate(() => location.hash), /quotes/, 'still on the page');
    await ctx.close(); console.log('PASS floating window', lang, w);
  }

  // ---- 2. Supplier UI: accept A with a fee from the order panel ----
  for (const [lang, w, act] of [['en', 1440, true], ['zh', 390, false], ['en', 390, false], ['zh', 1440, false]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('sup-' + lang + w + ': ' + e.message));
    const id = act ? A.id : C.id;
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-bell summary');
    await page.locator('.sp-bell summary').click(); await page.locator(`[data-bell-go="cancel:${id}"]`).click();
    await page.waitForSelector('#sp-drawer .sp-cxl [data-cxl-ok]');
    assert.equal(await page.locator('[data-tab="cxreq"]').getAttribute('aria-pressed'), 'true', 'bell opens the Cancel requests tab behind the order');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    assert.match(await page.locator('[data-cxl-low]').innerText(), lang === 'zh' ? /尽量降低取消费/ : /as low as possible/, 'asks to keep the fee low');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-cancel-box.png`) });
    if (act) {
      await page.locator('[data-cxl-fee]').fill('4.50');
      // 11 Dec 2026: an optional reason for the fee.
      await page.locator('[data-cxl-feewhy]').fill('Already bought, the seller won’t refund'); await page.locator('[data-cxl-ok]').click();
      await page.waitForSelector('#sp-drawer .sp-cxl', { state: 'detached' });
      await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-after-accept.png`) });
    } else if (lang === 'zh' && w === 390) {
      await page.locator('[data-cxl-open-no]').click(); await page.waitForSelector('[data-cxl-why]');
      assert.match(await page.locator('.sp-cxl').innerText(), /为什么无法取消/);
      await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-cant-cancel.png`) });
    }
    // B: already answered "can't cancel" -> the panel shows it.
    if (!act && w === 1440) {
      await page.keyboard.press('Escape').catch(() => {}); await page.evaluate(() => document.querySelector('[data-close]')?.click());
      await page.locator('.sp-bell summary').click(); await page.locator(`[data-bell-go="cancel:${D.id}"]`).click();
      await page.waitForSelector('#sp-drawer .sp-cxl-reply'); assert.match(await page.locator('.sp-cxl-reply').innerText(), /Already shipped/);
      // 10 Dec 2026: the list row says it was answered, so 35 requests at once are not answered twice.
      assert.match(await page.locator(`[data-row="${D.id}"] [data-cxl-replied]`).first().innerText(), lang === 'zh' ? /无法取消/ : /Can’t cancel/, 'row shows the reply');
      assert.equal(await page.locator(`[data-row="${C.id}"] [data-cxl-replied]`).count(), 0, 'unanswered row has no reply tag');
      await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-replied.png`) });
    }
    await ctx.close();
  }

  // ---- 2b. "Cancel requests" is a real tab (Erwin, 11 Dec 2026: the old Show them / Show all switch was confusing) ----
  for (const [lang, w] of [['en', 1440], ['zh', 1440], ['en', 390], ['zh', 390]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('cxtab-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('[data-cx-open] [data-cxreq]');
    const alert = await page.locator('[data-cx-open]').innerText();
    assert.match(alert, lang === 'zh' ? /1\s*个取消申请[\s\S]*逐个打开订单/ : /1 cancel request[\s\S]*Open each one to accept the cancel/, 'banner counts only the unanswered request');
    // 16 Dec 2026 (Ada): the answered one is in a calm line of its own, not in the red count.
    assert.match(await page.locator('[data-cx-answered]').innerText(), lang === 'zh' ? /1\s*个已回复/ : /1 answered/, 'answered line');
    assert.doesNotMatch(alert, /Wait for Direct Line/, 'banner no longer says wait');
    const tab = page.locator('[data-tab="cxreq"]');
    assert.match(await tab.innerText(), lang === 'zh' ? /取消申请\s*1/ : /Cancel requests\s*1/, 'tab badge counts only unanswered');
    assert.equal(await tab.getAttribute('aria-pressed'), 'false');
    await page.locator('[data-cx-open] [data-cxreq]').click(); await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-tab="cxreq"]').getAttribute('aria-pressed'), 'true', 'tab is on');
    assert.equal(await page.locator('[data-tab="new"]').getAttribute('aria-pressed'), 'false', 'other tabs off');
    assert.equal(await page.locator('.sp-alert [data-cxreq]').count(), 0, 'no button while on the tab');
    const rows = await page.locator('[data-row]:visible').evaluateAll(els => els.map(e => Number(e.dataset.row)));
    assert.deepEqual([...rows].sort(), [D.id, C.id].sort(), 'only the open requests');
    // 11 Dec 2026: an Answer column instead of the help line in every row; no tracking / cost per product / domestic boxes.
    assert.equal(await page.locator('[data-row]:visible .sp-warn').count(), 0, 'no help line in the rows');
    assert.match(await page.locator(`[data-row="${C.id}"]:visible`).innerText(), lang === 'zh' ? /未回复[\s\S]*回复/ : /Not answered[\s\S]*Answer/, 'unanswered row: Not answered + Answer button');
    assert.match(await page.locator(`[data-row="${D.id}"]:visible .sp-ans`).innerText(), /Already shipped to the warehouse/, 'answered row shows the reason');
    assert.match(await page.locator(`[data-row="${D.id}"]:visible [data-cxl-replied]`).innerText(), lang === 'zh' ? /无法取消/ : /Can’t cancel/, 'answered row: Can’t cancel');
    // 15 Dec 2026 (Erwin): an answer from before the change closes from the row; no easy Accept cancel next to it.
    assert.match(await page.locator(`[data-row="${D.id}"]:visible [data-cxl-close]`).innerText(), lang === 'zh' ? /关闭申请/ : /Close request/, 'answered row: Close request button');
    assert.equal(await page.locator(`[data-row="${D.id}"]:visible [data-cxl-reopen]`).count(), 0, 'no Accept cancel in the row');
    for (const k of ['tracking', 'domestic', 'itemCosts', 'ship', 'courier']) assert.equal(await page.locator(`[data-row]:visible [data-f="${k}"]`).count(), 0, 'no ' + k + ' box on the tab');
    if (w === 1440) { const h = await page.locator('.sp-q thead').innerText(); assert.match(h, lang === 'zh' ? /回复/ : /Answer/i, 'Answer column'); assert.doesNotMatch(h, lang === 'zh' ? /物流单号|单价/ : /Tracking|Cost per product|Domestic/i, 'no tracking or cost per product columns'); }
    assert.deepEqual(rows, [C.id, D.id], 'unanswered request first');
    assert.equal(await page.locator(`[data-row="${C.id}"]:visible .sp-tag.gold`).count(), 0, 'no New tag on a cancel request');
    assert.equal(await page.locator('.sp-alert-refs').isVisible(), w >= 700, 'order numbers in the banner only on wide screens');
    if (w === 1440) assert.match(await page.locator('.sp-q thead').innerText(), lang === 'zh' ? /取消费/ : /Cancellation fee/i, 'fee column on the tab');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-cxreq-tab.png`) });
    if (lang === 'en') { await page.locator(`[data-row="${C.id}"]:visible .sp-ocard-ans [data-open], [data-row="${C.id}"]:visible td.ans [data-open]`).first().click(); await page.waitForSelector('#sp-drawer .sp-cxl [data-cxl-feewhy]'); await page.evaluate(() => document.querySelector('#sp-drawer [data-close]')?.click()); await page.waitForTimeout(300); }
    await page.locator('[data-tab="all"]').click(); await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-tab="cxreq"]').getAttribute('aria-pressed'), 'false', 'back to All');
    assert.equal(await page.locator('.sp-alert [data-cxreq]').count(), 1, 'button back');
    await ctx.close(); console.log('PASS cancel requests tab', lang, w);
  }
  const a1 = await order(A.id);
  assert.equal(a1.status, 'cancelled', 'accepted -> cancelled'); assert.equal(a1.supplierCancelFee, 4.5);
  // The fee reason: admins see it (bell feed), the supplier sees it on the cancelled order, the client never does.
  assert.ok(JSON.stringify(ok(await call('/admin/notifications', 'GET', null, admin))).includes('the seller won’t refund'), 'admin feed has the fee reason');
  assert.equal(ok(await call('/supplier/orders', 'GET', null, sup)).orders.find(o => o.id === A.id).cancelFeeWhy, 'Already bought, the seller won’t refund');
  assert.ok(!JSON.stringify(ok(await call('/orders/' + A.id + '/messages', 'GET', null, client))).includes('seller won'), 'client never sees the fee reason');
  assert.ok(!JSON.stringify(ok(await call('/orders', 'GET', null, client))).includes('seller won'), 'client order list has no fee reason');
  // On screen: the supplier sees the reason under the fee in the Cancelled tab; admins in the order history (EN + HE).
  for (const [lang, w] of [['en', 1440], ['zh', 390]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('feewhy-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('[data-tab="cancelled"]');
    await page.locator('[data-tab="cancelled"]').click(); await page.waitForSelector(`[data-row="${A.id}"]:visible [data-fee-why]`);
    assert.match(await page.locator(`[data-row="${A.id}"]:visible [data-fee-why]`).innerText(), lang === 'zh' ? /取消费原因：[\s\S]*seller won’t refund/ : /Reason for the fee:[\s\S]*seller won’t refund/, 'Cancelled tab shows the fee reason');
    await page.locator(`[data-row="${A.id}"]:visible [data-fee-why]`).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-fee-why.png`) });
    await ctx.close();
  }
  for (const [lang, w] of [['en', 1440], ['he', 390]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ ...cookieOf(admin), name: 'dl_session' }]);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push('ad-feewhy-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=orders]');
    await ui.locator('[data-tab=orders]').click(); await ui.locator('[data-filter=cancelled]').first().click(); await ui.locator(`[data-open-order="${A.id}"]`).first().click();
    const line = ui.locator('.act-supplier', { hasText: 'seller won’t refund' }).first(); await line.waitFor();
    assert.match(await line.innerText(), lang === 'he' ? /סיבה[\s\S]*seller won’t refund/ : /Reason[\s\S]*seller won’t refund/, 'admin history shows the fee reason');
    // 11 Dec 2026: the cancel decision row is translated too (was 'cancellation' / 'Cancellation approved' in Hebrew).
    const dec = await ui.locator('.order-activity li', { hasText: lang === 'he' ? 'הביטול אושר' : 'Cancellation approved' }).first().innerText();
    assert.match(dec, lang === 'he' ? /בקשת ביטול[\s\S]*הביטול אושר/ : /Cancellation request[\s\S]*Cancellation approved/, 'cancel decision row labelled + translated');
    await line.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-fee-why.png`) });
    await ctx.close();
  }
  console.log('PASS fee reason on screen (supplier Cancelled tab, admin history)');
  const adj = ok(await call('/me', 'GET', null, client)); // client billed the fee as "Cancellation fee" from Direct Line
  const hist = ok(await call('/orders/' + A.id + '/messages', 'GET', null, client));
  assert.ok(!/Ada|supplier/i.test(JSON.stringify(hist.events || [])), 'client history has no supplier');
  assert.ok(adj);
  assert.equal((await put(A.id, { accept: true, fee: '' })).status, 409, 'no request any more');

  // ---- 3. Reminders: admin sends (UI), supplier sees banner + bell, Done; admin sees Seen / Done ----
  ok(await call('/admin/supplier-reminders', 'POST', { text: 'Only for Ye: check the quotes', to: ok(await call('/admin/supplier-reminders', 'GET', null, admin)).suppliers.find(s => s.name === 'Ye').id }, admin));
  for (const [lang, w, send] of [['en', 1440, true], ['he', 390, false], ['en', 390, false], ['he', 1440, false]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ ...cookieOf(admin), name: 'dl_session' }]);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push('ad-' + lang + w + ': ' + e.message)); page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=orders]');
    if (send) {
      await ui.locator('[data-tab=orders]').click(); await ui.locator('[data-filter=cancellation_requested]').click(); await ui.locator(`[data-open-order="${D.id}"]`).click();
      await ui.waitForSelector('.cancel-no'); assert.match(await ui.locator('.cancel-no').innerText(), /Supplier can’t cancel: Already shipped/);
      await ui.locator('.cancel-no').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-order-cant-cancel.png`) });
      // 10 Dec 2026: the approve window shows the supplier's refusal too.
      await ui.locator(`[data-cancel-window="${D.id}"]`).click(); await ui.waitForSelector('[data-cxw-refused]');
      assert.match(await ui.locator('[data-cxw-refused]').innerText(), /Supplier can’t cancel: Already shipped/, 'cancel window shows the refusal');
      await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-cancel-window-refused.png`) });
      await ui.locator('[data-cw-close]').first().click(); await ui.waitForSelector('[data-cxw-refused]', { state: 'detached' });
      // 11 Dec 2026: "Next cancel request" walks through the open requests without closing the panel.
      assert.match(await ui.locator('.drawer:not(.drawer-ghost) .cancel-row [data-next-cancel]').innerText(), /Next cancel request\s*\(1\)/, 'next button with the count of the others');
      await ui.locator('.drawer:not(.drawer-ghost) .cancel-row [data-next-cancel]').click(); await ui.waitForSelector('.drawer:not(.drawer-ghost) .cancel-row [data-remind-supplier="CX-300"]');
      await ui.locator('.drawer:not(.drawer-ghost) .cancel-row [data-next-cancel]').click(); await ui.waitForSelector('.drawer:not(.drawer-ghost) .cancel-row [data-remind-supplier="CX-400"]');
      await ui.locator('.cancel-row [data-remind-supplier]').click(); await ui.waitForSelector('dialog.srw [data-sr-list] ul, dialog.srw [data-sr-list] p');
      assert.equal(await ui.locator('dialog.srw [name=orders]').inputValue(), 'CX-400', 'order number filled in');
      await ui.locator('dialog.srw textarea').fill('Please tell us when you can cancel this one.');
      await ui.locator('dialog.srw [type=submit]').click(); await ui.waitForSelector('dialog.srw .srw-item >> text=Please tell us');
      await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-remind-window.png`) });
    } else {
      await ui.waitForSelector('.adm-actions [data-remind-supplier]'); await ui.locator('.adm-actions [data-remind-supplier]').click();
      await ui.waitForSelector('dialog.srw .srw-item'); await page.waitForTimeout(200);
      assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
      await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-remind-window.png`) });
    }
    await ctx.close();
  }
  const list = ok(await call('/admin/supplier-reminders', 'GET', null, admin)).reminders;
  const mineR = list.find(r => /Please tell us/.test(r.text)), yeR = list.find(r => /Only for Ye/.test(r.text));
  assert.deepEqual(mineR.orders, ['CX-400']); assert.equal(mineR.seenAt, null);
  // Ada sees the all-suppliers reminder, not Ye's.
  const adaList = ok(await call('/supplier/reminders', 'GET', null, sup));
  assert.equal(adaList.open.length, 1); assert.equal(adaList.open[0].id, mineR.id);
  assert.equal(ok(await call('/supplier/alerts', 'GET', null, sup)).reminders, 1);
  assert.equal(ok(await call('/supplier/reminders', 'GET', null, ye)).open.length, 2);
  assert.equal((await call('/supplier/reminders/' + yeR.id + '/done', 'POST', {}, sup)).status, 404, 'Ada cannot close Ye’s reminder');
  for (const [lang, w, done] of [['en', 1440, false], ['zh', 390, false], ['en', 390, true]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('supr-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#billing`); await page.waitForSelector('.sp-rems .sp-rem');
    assert.match(await page.locator('.sp-rems').innerText(), lang === 'zh' ? /Direct Line 提醒[\s\S]*Please tell us[\s\S]*CX-400/i : /Reminder from Direct Line[\s\S]*Please tell us[\s\S]*CX-400/i);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-reminder.png`) });
    if (done) { await page.locator('[data-rem-done]').click(); await page.waitForSelector('.sp-rems', { state: 'detached' }); }
    await ctx.close();
  }
  const after = ok(await call('/admin/supplier-reminders', 'GET', null, admin)).reminders.find(r => r.id === mineR.id);
  assert.ok(after.seenAt && after.seenBy === 'Ada'); assert.ok(after.doneAt && after.doneBy === 'Ada');
  assert.equal(ok(await call('/supplier/alerts', 'GET', null, sup)).reminders, 0);
  ok(await call('/admin/supplier-reminders/' + yeR.id + '/archive', 'POST', {}, admin));
  assert.equal(ok(await call('/supplier/reminders', 'GET', null, ye)).open.length, 0, 'archived reminder gone');

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS supplier cancel answers (accept with fee / can’t cancel with reason, client never sees the supplier) and admin reminders to the supplier (banner + bell until Done, Seen/Done for admins, per login) — supplier EN/ZH, admin EN/HE, 1440 + 390. Screenshots: ' + out);
} finally { if (errors.length) console.log('PAGE ERRORS', errors); await browser.close(); server.close(); }
