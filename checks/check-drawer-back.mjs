// Check: back to where you were (Erwin, 6 Dec 2026: opening an order from Yehuda's payments and closing it went back to
// the start: open the client again, Money, find the receipts again). Admin: an order opened from a client's payment comes
// back, on close or Back, to the same client, tab, open order list and scroll. Client portal: an order row on Payments
// opens the order there (no jump to Orders) and closing it stays on Payments. Screenshots EN + HE, 1440 + 390.
//   node checks/check-drawer-back.mjs      (run from the repo root)
// (old header below kept for the server setup)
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'drawer-back');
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
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kQQAAAAASUVORK5CYII=', photo = { filename: 'p.png', data: 'data:image/png;base64,' + png };
const ids = [];
for (let i = 0; i < 14; i++) {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: 'SHOP-' + (500 + i), orderDate: '2026-11-' + String(1 + i).padStart(2, '0'), itemTitle: 'Walnut stand', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/' + i, photos: [photo] }, client)).order;
  ok(await call('/orders/' + o.id, 'PUT', { productCost: 10 + i, shippingFee: 0 }, admin)); ids.push(o.id);
}
ok(await call('/admin/payments', 'POST', { clientId: id, amount: 200, paidAt: '2026-11-20', method: 'Bank transfer', orderIds: ids.slice(0, 10) }, admin));
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });
try {
  for (const [lang, width] of [['en', 1440], ['he', 390]]) {
    const tag = `admin-${lang}-${width}`, ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); await page.waitForTimeout(300); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=clients]');
    await ui.locator('[data-tab=clients]').click(); await ui.locator(`[data-open-client="${id}"]`).first().click();
    await ui.locator('.gtabs button').nth(2).click(); await page.waitForTimeout(300); await ui.locator('.subtabs [data-ctab=payments]').click();
    await ui.waitForSelector('.pay-cards'); await page.waitForTimeout(600);
    const linked = ui.locator('.pay-cards .po-linked').first();
    await linked.locator('summary').click(); await linked.scrollIntoViewIfNeeded();
    const body = ui.locator('.drawer-body'), y0 = await body.evaluate(b => b.scrollTop);
    assert.ok(y0 > 0, tag + ': scrolled down to the payment');
    await shot(page, tag + '-1-payments');
    const chip = linked.locator('[data-open-order]').nth(3), chipId = Number(await chip.getAttribute('data-open-order'));
    await chip.click(); await ui.waitForSelector('[data-d-back]');
    assert.match(await ui.locator('[data-d-back]').innerText(), lang === 'en' ? /Back:\s*/ : /חזרה/, tag);
    assert.ok((await ui.locator('.drawer.floating .drawer-head').innerText()).includes('SHOP-' + (500 + ids.indexOf(chipId))), tag + ': the order opened');
    // Floating window (6 Dec 2026): the order opens as a window over the client's panel, which stays behind it.
    assert.equal(await ui.locator('.drawer-ghost').count(), 1, tag + ': the client panel stays behind');
    const box = await ui.locator('.drawer.floating').boundingBox(), vw = width;
    if (width >= 700) assert.ok(box.x > 40 && box.x + box.width < vw - 40, tag + ': window in the middle'); else assert.ok(box.y > 40, tag + ': sheet from the bottom');
    await shot(page, tag + '-2-order');
    // Close (X) goes back to the client, same tab, list open, same place.
    await ui.locator('[data-d-close]').click(); await page.waitForTimeout(800); await ui.waitForSelector('.pay-cards .po-linked'); await page.waitForTimeout(1200);
    assert.equal(await ui.locator('.subtabs [data-ctab=payments].on').count(), 1, tag + ': still on Payments');
    assert.equal(await ui.locator('.pay-cards .po-linked').first().evaluate(x => x.open), true, tag + ': the order list is still open');
    const y1 = await body.evaluate(b => b.scrollTop);
    assert.ok(Math.abs(y1 - y0) < 40, `${tag}: same place (${y0} → ${y1})`);
    assert.equal(await ui.locator('[data-d-back]').count(), 0, tag + ': nothing more to go back to');
    assert.equal(await ui.locator('.drawer-ghost, .drawer.floating').count(), 0, tag + ': back to the plain side panel');
    await shot(page, tag + '-3-back');
    // The Back button does the same; Esc too. Then a plain close closes.
    await ui.locator('.pay-cards .po-linked [data-open-order]').nth(1).click(); await ui.waitForSelector('[data-d-back]');
    await ui.locator('[data-d-back]').click(); await ui.waitForSelector('.pay-cards'); await page.waitForTimeout(400);
    assert.equal(await ui.locator('.subtabs [data-ctab=payments].on').count(), 1, tag + ': Back returns to Payments');
    await ui.locator('[data-d-close]').click(); await page.waitForTimeout(400);
    assert.equal(await ui.locator('.drawer.open').count(), 0, tag + ': closed');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
  for (const [lang, width] of [['en', 1440], ['he', 390]]) {
    const tag = `client-${lang}-${width}`, ctx = await session(client, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    // Preview-free client view: Payments' order rows (held card) are links; they open the order over Payments.
    ok(await call('/admin/orders/' + ids[12] + '/hold', 'POST', { reason: 'Checking the final shipping price.' }, admin));
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=pay`); await page.reload(); await page.waitForSelector('[data-held-card] [data-open-order]');
    await page.locator('[data-held-card] [data-open-order]').first().click(); await page.waitForSelector('.drawer.open');
    assert.match(page.url(), /#\/payments/, tag + ': still on Payments');
    // Every panel in the client portal is the floating window (6 Dec 2026): centred on desktop, a sheet from the bottom on phones.
    await page.waitForTimeout(350); const fb = await page.locator('.drawer.open.floating').boundingBox();
    assert.ok(fb, tag + ': the order opens as a floating window');
    if (width > 700) assert.ok(Math.abs(fb.x + fb.width / 2 - width / 2) < 4 && fb.y > 10, tag + ': centred');
    else assert.ok(fb.width >= width - 2 && fb.y > 40, tag + ': a sheet from the bottom');
    await shot(page, tag + '-order-over-payments');
    await page.locator('[data-d-close]').click(); await page.waitForTimeout(300);
    assert.equal(await page.locator('.drawer.floating, .drawer.open').count(), 0, tag + ': the window is gone');
    // The phone's Back button closes the window and stays on the page; after X, Back is not used up by the window.
    await page.locator('[data-held-card] [data-open-order]').first().click(); await page.waitForSelector('.drawer.open.floating');
    await page.goBack(); await page.waitForTimeout(300);
    assert.equal(await page.locator('.drawer.open').count(), 0, tag + ': Back closes the window'); assert.match(page.url(), /#\/payments/, tag + ': Back stays on Payments');
    // A link in the window that moves the page on (Edit order) is not undone when the window closes.
    await page.locator('[data-held-card] [data-open-order]').first().click(); await page.waitForSelector('.drawer.open.floating');
    await page.locator('.drawer.open a[href^="#/edit/"]').first().click(); await page.waitForTimeout(800);
    assert.match(page.url(), /#\/edit\/\d+/, tag + ': Edit order opens the edit page'); assert.equal(await page.locator('.drawer.open').count(), 0, tag + ': window closed');
    await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=pay`); await page.waitForSelector('[data-held-card]');
    assert.match(page.url(), /#\/payments/, tag); assert.equal(await page.locator('[data-held-card]').count(), 1, tag);
    ok(await call('/admin/orders/' + ids[12] + '/hold', 'POST', { release: true }, admin));
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
