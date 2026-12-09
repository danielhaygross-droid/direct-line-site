// Check: a receipt the supplier made waits for an admin, and the admin is told (Erwin, 7 Dec 2026: Ye sent Yehuda's
// receipt, the client's payment card said "Not sent yet" and nothing pointed at the waiting receipt, so it never reached
// the client). The admin bell lists "1 receipt from the supplier to send" with the client's name; clicking it opens the
// client's Payments, where the payment card shows the waiting receipt with Open PDF / Send to the client / Send back.
// Send to the client puts the receipt on the card, the client's Payment history and the client's bell. EN 1440, HE 390.
//   node checks/check-receipt-waiting.mjs      (run from the repo root)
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'receipt-waiting');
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
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const mk = async (ref, cost, date) => { const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, orderDate: date, buyerName: 'Buyer ' + ref, address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order; ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o.id; };
const A = await mk('RC-1', 20, day(6)), B = await mk('RC-2', 15, day(5));
const pid = ok(await call('/admin/payments', 'POST', { clientId: id, amount: 35, paidAt: day(1), method: 'Bank transfer', note: '', orderIds: [A, B] }, admin)).payment?.id
  ?? Number((await DB.prepare('SELECT id FROM client_payments WHERE client_id = ? ORDER BY id DESC').bind(id).first()).id);
ok(await call('/billing', 'PUT', { name: 'Sample Shop Ltd', address: '1 Sample St', email: 'accounts@example.com' }, client));
ok(await call('/admin/users', 'POST', { username: 'sup-rc', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-rc', password: 'supplierpass1' })).cookie;
ok(await call('/supplier/receipts', 'POST', { paymentId: pid }, sup));
try {
  for (const [lang, width] of [['en', 1440], ['he', 390]]) {
    const ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + (lang === 'he' ? '/' : '/en/')); await page.waitForFunction(() => document.body.classList.contains('authenticated')); await page.waitForTimeout(1500);
    await page.locator('.notifications').first().click(); await page.waitForTimeout(600);
    const title = lang === 'en' ? '1 receipt from the supplier to send' : 'קבלה אחת מהספק לשליחה';
    assert.match(await page.evaluate(() => document.body.innerText), new RegExp(title + '[\\s\\S]{0,40}Local Client'), lang + ': bell item with the client');
    await page.screenshot({ path: path.join(out, `${lang}-${width}-bell.png`) });
    // Clicking it opens the client's Payments: the payment card shows the waiting receipt, visible, with its actions.
    await page.getByText(title).first().click();
    const adm = page.frameLocator('#client-orders iframe'), wait = adm.locator('[data-rc-wait]');
    await wait.first().waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await wait.innerText(), /R-\d{4}-0001/, lang + ': receipt number on the card');
    assert.ok(await wait.locator('[data-rc-approve]').isVisible() && await wait.locator('[data-rc-approve]').isEnabled(), lang + ': Send to the client');
    assert.ok(await wait.locator('a[href$="/preview.pdf"]').isVisible(), lang + ': Open PDF');
    await wait.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${lang}-${width}-card.png`) });
    // Send back opens the reason form right there; Cancel closes it.
    await wait.locator('[data-rc-reject]').click(); await adm.locator('[data-rc-wait] [data-rc-reject-form] input').waitFor({ state: 'visible' });
    await adm.locator('[data-rc-wait] [data-rc-cancel]').click(); await page.waitForTimeout(300);
    assert.equal(await adm.locator('[data-rc-wait] [data-rc-reject-form]').count(), 0, lang + ': Cancel closes the form');
    if (lang === 'he') {
      // Send to the client: the card now has the receipt file, the waiting box is gone.
      await adm.locator('[data-rc-wait] [data-rc-approve]').click();
      await adm.locator('.receipt-file').first().waitFor({ state: 'visible', timeout: 10000 });
      assert.equal(await adm.locator('[data-rc-wait]').count(), 0, 'waiting box gone after sending');
      await adm.locator('.receipt-file').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${lang}-${width}-sent.png`) });
    }
    assert.deepEqual(errors.filter(e => !/Shopify|supplier|fetch/i.test(e)), [], lang); await ctx.close(); console.log('PASS', lang, width);
  }
  // The client: Download receipt in Payment history, and "New receipt" in the bell.
  assert.ok(ok(await call('/notifications', 'GET', null, client)).items.some(x => x.kind === 'invoice'), 'client bell has the receipt');
  for (const [lang, width] of [['en', 1440], ['he', 390]]) {
    const ctx = await session(client, width), page = await ctx.newPage();
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=history`); await page.waitForSelector('.cpay-row');
    const link = page.locator('.cpay-receipt a[href^="/api/portal/files/"]').first(); await link.waitFor({ state: 'visible' });
    await link.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `client-${lang}-${width}-history.png`) }); await ctx.close();
    console.log('PASS client', lang, width);
  }
  // An admin pressing Send in the supplier portal sends it straight to the client: nothing left waiting (Erwin, 7 Dec 2026).
  {
    const C = await mk('RC-3', 12, day(2));
    const pid2 = Number((ok(await call('/admin/payments', 'POST', { clientId: id, amount: 12, paidAt: day(0), method: 'Bank transfer', note: '', orderIds: [C] }, admin)), await DB.prepare('SELECT id FROM client_payments WHERE client_id = ? ORDER BY id DESC').bind(id).first()).id);
    const ctx = await session(admin, 1440), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/supplier/?lang=en#receipts`); const form = page.locator(`form[data-receipt="${pid2}"]`); await form.waitFor({ state: 'visible' });
    assert.match(await form.locator('[type=submit]').innerText(), /Send to the client/, 'admin sees Send to the client');
    await page.evaluate(() => { window.__toasts = []; new MutationObserver(m => m.forEach(r => r.addedNodes.forEach(n => n.classList?.contains('sp-toast') && window.__toasts.push(n.textContent)))).observe(document.body, { childList: true }); }); await page.waitForTimeout(3000); await form.locator('[type=submit]').click();
    await page.waitForFunction(() => window.__toasts.includes('Sent to the client'), null, { timeout: 10000 }).catch(async e => { console.log('toasts', await page.evaluate(() => window.__toasts)); throw e; });
    const row = await DB.prepare('SELECT status, file_id FROM supplier_receipts WHERE payment_id = ?').bind(pid2).first();
    assert.equal(row.status, 'approved', 'sent, not waiting'); assert.ok(row.file_id, 'the client has the PDF');
    assert.equal(ok(await call('/admin/receipts', 'GET', null, admin)).receipts.filter(r => r.status === 'submitted').length, 0, 'nothing waiting');
    await page.screenshot({ path: path.join(out, 'admin-in-supplier-sent.png') });
    assert.deepEqual(errors, []); await ctx.close(); console.log('PASS admin sends from the supplier portal');
  }
  // A real supplier's Send still waits for an admin, and says so.
  {
    const D = await mk('RC-4', 11, day(1));
    ok(await call('/admin/payments', 'POST', { clientId: id, amount: 11, paidAt: day(0), method: 'Bank transfer', note: '', orderIds: [D] }, admin));
    const pid3 = Number((await DB.prepare('SELECT id FROM client_payments WHERE client_id = ? ORDER BY id DESC').bind(id).first()).id);
    const ctx = await session(sup, 390), page = await ctx.newPage();
    await page.goto(`${base}/supplier/?lang=en#receipts`); const form = page.locator(`form[data-receipt="${pid3}"]`); await form.waitFor({ state: 'visible' });
    assert.match(await form.locator('[type=submit]').innerText(), /Send to Direct Line/);
    await page.evaluate(() => { window.__toasts = []; new MutationObserver(m => m.forEach(r => r.addedNodes.forEach(n => n.classList?.contains('sp-toast') && window.__toasts.push(n.textContent)))).observe(document.body, { childList: true }); }); await page.waitForTimeout(3000); await form.locator('[type=submit]').click();
    await page.waitForFunction(() => window.__toasts.includes('Waiting for Direct Line'), null, { timeout: 10000 });
    assert.equal((await DB.prepare('SELECT status FROM supplier_receipts WHERE payment_id = ?').bind(pid3).first()).status, 'submitted', 'supplier send waits');
    await ctx.close(); console.log('PASS supplier send still waits');
  }
  // Held for billing details (QA 9 Dec 2026, suggestion g): the waiting card says why; once the client adds them an admin can Send now.
  {
    const pid3 = Number((await DB.prepare("SELECT payment_id FROM supplier_receipts WHERE status = 'submitted' ORDER BY id DESC").first()).payment_id);
    const saved = await DB.prepare('SELECT * FROM client_billing WHERE client_id = ?').bind(id).first();
    await DB.prepare('DELETE FROM client_billing WHERE client_id = ?').bind(id).run();
    let ctx = await session(admin, 390), page = await ctx.newPage();
    await page.goto(`${base}/supplier/?lang=zh#receipts`); await page.locator('[data-rctab="waiting"]').first().click();
    await page.waitForTimeout(1200);
    const card = page.locator(`[data-rc="${pid3}"]`); await card.waitFor({ state: 'visible' });
    assert.equal((await card.locator('[data-rc-nobill]').innerText()).trim(), '等待客户填写账单信息', 'zh: waiting for billing details');
    assert.equal(await card.locator('[data-rc-send-now]').count(), 0, 'no Send now without billing details');
    await page.screenshot({ path: path.join(out, 'zh-390-held-for-billing.png') }); await ctx.close();
    ok(await call('/billing', 'PUT', { name: saved.name, address: saved.address, email: saved.email }, client));
    ctx = await session(admin, 1440); page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/supplier/?lang=en#receipts`); await page.locator('[data-rctab="waiting"]').first().click();
    const btn = page.locator(`[data-rc="${pid3}"] [data-rc-send-now]`); await btn.waitFor({ state: 'visible' });
    assert.match(await btn.innerText(), /Send now/);
    await page.waitForTimeout(3000); await btn.click();
    await page.waitForFunction(id => !document.querySelector(`[data-rc="${id}"] [data-rc-send-now]`), pid3, { timeout: 10000 });
    assert.equal((await DB.prepare('SELECT status FROM supplier_receipts WHERE payment_id = ?').bind(pid3).first()).status, 'approved', 'Send now sent it');
    assert.deepEqual(errors, []); await ctx.close(); console.log('PASS held receipt: says why (中文), Send now once billing details are in');
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
