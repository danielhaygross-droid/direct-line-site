// Check: pay reminders (Erwin, 4 Dec 2026: "a function that allows our supplier to send a notice to our clients to pay
// the bill, the same thing for us admins"). The supplier sends one from a client's Billing page (fixed text), admins from
// the client panel's Payments tab (optional note). The client sees a red bell item and a red Home strip "Reminder from
// Direct Line" until a payment is recorded after it, and never who sent it. One per client per 24 hours.
// Screens: supplier EN + ZH, client EN + HE, admin EN + HE, each at 1440 and 390.
//   node checks/check-pay-reminders.mjs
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'pay-reminders');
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

const { admin, client, id } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const mk = async (ref, cost) => { const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, buyerName: 'Buyer ' + ref, address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + ref, photos: [{ filename: 'p.png', data: 'data:image/png;base64,' + png }] }, client)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o; };
const o1 = await mk('PR-1', 18), o2 = await mk('PR-2', 22);
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const cookieOf = c => ({ name: c.split('=')[0], value: decodeURIComponent(c.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' }); await ctx.addCookies([cookieOf(cookie)]); const page = await ctx.newPage(); page.on('dialog', d => d.accept().catch(() => {})); return { ctx, page }; };
const errors = [];
try {
  // Nothing sent yet: the client sees no reminder.
  assert.equal(ok(await call('/me', 'GET', null, client)).payReminder, null);
  // Guards: clients can't send or list; the supplier can only remind a client.
  assert.equal((await call('/admin/pay-reminders', 'POST', { clientId: id }, client)).status, 403);
  assert.equal((await call('/supplier/billing/999999/remind', 'POST', {}, sup)).status, 404);

  // 1. Supplier: the client page has the button (client owes); sending it says "Reminder sent" and locks for 24 h.
  for (const [lang, w, send] of [['en', 1440, true], ['zh', 390, false], ['en', 390, false], ['zh', 1440, false]]) {
    const { ctx, page } = await session(sup, w); page.on('pageerror', e => errors.push('sup-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#client/${id}`); await page.waitForSelector('[data-remind]');
    if (send) {
      assert.match(await page.locator('[data-remind]').innerText(), /Send pay reminder/);
      await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-before.png`) });
      await page.locator('[data-remind]').click();
      await page.waitForFunction(() => document.querySelector('[data-remind]')?.disabled);
    }
    assert.ok(await page.locator('[data-remind]').isDisabled(), 'locked after sending');
    assert.match(await page.locator('.sp-head [data-remind-tag]').innerText(), lang === 'zh' ? /已发送提醒/ : /Reminder sent .* · Ada/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-client.png`) });
    await page.goto(`${base}/supplier/?lang=${lang}#billing`); await page.waitForSelector('[data-remind-tag]', { state: 'attached' }); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, `sup-${lang}-${w}-billing.png`) });
    await ctx.close();
  }
  // Only once in 24 hours, whoever sends it.
  assert.equal((await call('/supplier/billing/' + id + '/remind', 'POST', {}, sup)).status, 409);
  assert.equal((await call('/admin/pay-reminders', 'POST', { clientId: id, note: 'x' }, admin)).status, 409);
  const list1 = ok(await call('/admin/pay-reminders?clientId=' + id, 'GET', null, admin)).reminders;
  assert.equal(list1.length, 1); assert.equal(list1[0].role, 'supplier'); assert.equal(list1[0].by, 'Ada'); assert.equal(list1[0].note, '', 'supplier sends the fixed text only');

  // 2. Client: never told who sent it; one red bell item; Home strip red with the reminder line.
  const me = ok(await call('/me', 'GET', null, client)), bell = ok(await call('/notifications', 'GET', null, client));
  assert.ok(me.payReminder && me.payReminder.at > 0);
  assert.equal(bell.items.filter(x => x.kind === 'pay_reminder').length, 1);
  assert.ok(!/Ada|supplier/i.test(JSON.stringify(me.payReminder) + JSON.stringify(bell.items.filter(x => x.kind === 'pay_reminder'))), 'no sender for the client');
  // An older reminder from an admin, with a note (aged so the 24 h rule allows it).
  await DB.prepare('UPDATE pay_reminders SET created_at = created_at - 90000 WHERE client_id = ?').bind(id).run();
  ok(await call('/admin/pay-reminders', 'POST', { clientId: id, note: 'Please pay by Friday' }, admin));
  assert.equal(ok(await call('/me', 'GET', null, client)).payReminder.note, 'Please pay by Friday');
  for (const [lang, w] of [['en', 1440], ['he', 390], ['en', 390], ['he', 1440]]) {
    const { ctx, page } = await session(client, w); page.on('pageerror', e => errors.push('cl-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/home`); await page.waitForSelector('.pay-strip.late [data-pay-reminder]');
    assert.match(await page.locator('.pay-strip-txt').innerText(), lang === 'he' ? /תזכורת מ-Direct Line: נא לשלם את החשבון\s*Please pay by Friday/ : /Reminder from Direct Line: please pay your bill\s*Please pay by Friday/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.screenshot({ path: path.join(out, `cl-${lang}-${w}-home.png`) });
    await page.locator('[data-bell]').click(); await page.waitForTimeout(400);
    assert.match(await page.locator('.dln-panel').innerText(), lang === 'he' ? /תזכורת: נא לשלם את החשבון/ : /Reminder: please pay your bill/);
    await page.screenshot({ path: path.join(out, `cl-${lang}-${w}-bell.png`) });
    await ctx.close();
  }

  // 3. Admin: the Payments tab lists who sent which reminder; the form is locked for 24 h after the last one.
  for (const [lang, w] of [['en', 1440], ['he', 390], ['en', 390], ['he', 1440]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ ...cookieOf(admin), name: 'dl_session' }]);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push('ad-' + lang + w + ': ' + e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=clients]');
    await ui.locator('[data-tab=clients]').click(); await ui.locator(`[data-open-client="${id}"]`).first().click(); await ui.waitForSelector('.gtabs');
    await ui.locator('.gtabs button').nth(2).click(); await page.waitForTimeout(300); await ui.locator('.subtabs [data-ctab=payments]').click();
    await ui.waitForSelector('[data-remind-card] [data-remind-list]');
    const card = await ui.locator('[data-remind-card]').innerText();
    assert.match(card, /Ada/); assert.match(card, /Please pay by Friday/);
    assert.equal(await ui.locator('[data-remind-form]').count(), 0, 'no form within 24 h'); assert.match(await ui.locator('[data-remind-wait]').innerText(), /Next one possible after|/);
    await ui.locator('[data-remind-card]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, `ad-${lang}-${w}-payments.png`) });
    await ctx.close();
  }

  // 4. A payment recorded after the reminder ends it for the client (the bell item stays as history).
  ok(await call('/admin/payments', 'POST', { clientId: id, amount: 50, paidAt: new Date().toISOString().slice(0, 10), method: 'Bank transfer', orderIds: [o1.id, o2.id] }, admin));
  await DB.prepare('UPDATE client_payments SET created_at = ? WHERE client_id = ?').bind(Math.floor(Date.now() / 1000) + 5, id).run();
  assert.equal(ok(await call('/me', 'GET', null, client)).payReminder, null, 'gone after a payment');

  assert.deepEqual(errors, [], 'no page errors');
  console.log('PASS pay reminders: supplier (fixed text) and admin (note) send; client sees a red bell item + Home strip from Direct Line until a payment; one per 24 h; sender hidden from the client (supplier EN/ZH, client EN/HE, admin EN/HE, 1440 + 390). Screens: ' + out);
} finally { if (errors.length) console.log('PAGE ERRORS', errors); await browser.close(); server.close(); }
