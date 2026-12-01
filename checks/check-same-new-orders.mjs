// Same "New orders" / "New updates" on every device (Erwin, 30 Nov 2026: 43 new orders on his phone, 3 on his PC; the
// phone listed orders he had already set to In progress on the PC). Seen state is kept on the server per admin login,
// and an order is only "new" while it is still waiting (pending).
// Two separate browser contexts = two devices of the same admin, each with its own old per-browser state.
//   node checks/check-same-new-orders.mjs   (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real admin screen in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'same-new-orders');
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
// A device: its own browser context (own localStorage), with the old per-browser state it had before this fix.
const device = async (cookie, width, oldState) => {
  const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(s => { if (!sessionStorage.getItem('dl_t')) { sessionStorage.setItem('dl_t', '1'); localStorage.setItem('dl_notif_read_at', JSON.stringify(s.at)); localStorage.setItem('dl_notif_read_ids', JSON.stringify(s.ids)); } }, oldState);
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  return { ctx, page, errors };
};
const openOrders = async (page, lang) => {
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=orders]');
  await ui.locator('[data-tab=orders]').click(); await ui.waitForSelector('[data-filter=neworders]'); await page.waitForTimeout(400);
  return ui;
};
const count = async (ui, f) => { const el = ui.locator(`[data-filter=${f}] span`); return (await el.count()) ? Number(await el.first().innerText()) || 0 : 0; };
const openAndClose = async (page, ui, id) => { await ui.locator(`tr[data-open-order="${id}"] td.wide`).click(); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(500); };

const { admin, client } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const mk = async ref => ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, buyerName: 'Buyer ' + ref, address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order;
const X = await mk('SEEN-1'), Y = await mk('SEEN-2'), Z = await mk('SEEN-3'), W = await mk('SEEN-4');
// Y is set to In progress (on "the PC"): it is not a new order any more, on any device.
ok(await call('/orders/' + Y.id, 'PUT', { productCost: 10, shippingFee: 2 }, admin)); ok(await call('/orders/' + Y.id, 'PUT', { status: 'processing' }, admin));

// API: the server keeps one state per admin login; a "seen up to" time in the future is ignored; ids are only ev-<n>.
let s = ok(await call('/admin/read-state', 'GET', null, admin)); assert.equal(s.at, null, 'nothing saved yet');
s = ok(await call('/admin/read-state', 'POST', { at: Date.now() + 86400000, ids: ['ev-1', 'nonsense', 'ev-1'] }, admin));
assert.ok(s.at <= Date.now() + 1000, 'future time not taken'); assert.deepEqual(s.ids, ['ev-1'], 'only real ids, once');
assert.equal((await call('/admin/read-state', 'GET', null, client)).status === 200, false, 'clients cannot read it');
console.log('PASS read-state API');

try {
  for (const lang of ['en', 'he']) {
    await DB.prepare('DELETE FROM admin_read_state').run();
    // PC: opened nothing yet ("seen up to" long ago). Phone: same old state, never opened anything either.
    const pc = await device(admin, 1440, { at: 1, ids: [] }), phone = await device(admin, 390, { at: 1, ids: [] });
    let uiPc = await openOrders(pc.page, lang);
    assert.equal(await count(uiPc, 'neworders'), 3, lang + ' PC: 3 new orders (Y is In progress)');
    await openAndClose(pc.page, uiPc, X.id);
    assert.equal(await count(uiPc, 'neworders'), 2, lang + ' PC: opening X leaves 2');
    await pc.page.waitForTimeout(400);
    // Phone opened later: the same counts as the PC, X (opened on the PC) and Y (In progress) are not new.
    let uiPh = await openOrders(phone.page, lang);
    assert.equal(await count(uiPh, 'neworders'), await count(uiPc, 'neworders'), lang + ' phone = PC: New orders');
    assert.equal(await count(uiPh, 'updates'), await count(uiPc, 'updates'), lang + ' phone = PC: New updates');
    await uiPh.locator('[data-filter=neworders]').click(); await phone.page.waitForTimeout(300);
    const rows = await uiPh.locator('tbody tr[data-open-order]').evaluateAll(rs => rs.map(r => Number(r.dataset.openOrder)));
    assert.deepEqual(rows.sort(), [Z.id, W.id].sort(), lang + ' phone New orders: only Z and W');
    await phone.page.screenshot({ path: path.join(out, `${lang}-390-phone-neworders.png`) });
    await uiPh.locator('[data-filter=all]').click(); await phone.page.waitForTimeout(200);
    // Phone opens Z: the PC shows it too after its next refresh (reload here).
    await openAndClose(phone.page, uiPh, Z.id);
    assert.equal(await count(uiPh, 'neworders'), 1, lang + ' phone: 1 left');
    await phone.page.waitForTimeout(400);
    uiPc = await openOrders(pc.page, lang);
    assert.equal(await count(uiPc, 'neworders'), 1, lang + ' PC sees what the phone opened');
    assert.equal(await count(uiPc, 'updates'), await count(uiPh, 'updates'), lang + ' PC = phone: New updates');
    await uiPc.locator('[data-filter=neworders]').click(); await pc.page.waitForTimeout(300);
    await pc.page.screenshot({ path: path.join(out, `${lang}-1440-pc-neworders.png`) });
    for (const d of [pc, phone]) {
      assert.equal(await d.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, lang + ' no sideways scroll');
      assert.deepEqual(d.errors, [], lang); await d.ctx.close();
    }
    // Extra screenshots at the other widths (EN + HE at 1440 and 390 for both views).
    for (const width of [390, 1440]) {
      const d = await device(admin, width, { at: 1, ids: [] }); const ui = await openOrders(d.page, lang);
      assert.equal(await count(ui, 'neworders'), 1, `${lang}-${width} a third device agrees`);
      await d.page.screenshot({ path: path.join(out, `${lang}-${width}-orders.png`) }); assert.deepEqual(d.errors, []); await d.ctx.close();
    }
    console.log('PASS', lang);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
