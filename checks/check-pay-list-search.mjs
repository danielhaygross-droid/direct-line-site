// Check: the Pay list's search, sort and "New" (Erwin, 7 Dec 2026: two orders priced after Yehuda's transfer were easy to
// miss in a 43-order list). Seven billed orders; the client sends a confirmation for five of them; two more get priced
// later. The list then shows the two as New with a count at the top, newest first by default, a search box that filters
// by order number / buyer / amount (Enter doesn't send the form), and the sort is remembered. EN/HE at 1440 and 390 px.
//   node checks/check-pay-list-search.mjs      (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real client portal in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'pay-list-search');
await mkdir(out, { recursive: true });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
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
const fixture = new URL('./fixtures/en-1440-light-agreement.png', import.meta.url);
const fixturePath = decodeURIComponent(fixture.pathname).replace(/^\/([A-Za-z]:)/, '$1');
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(fixture)).toString('base64') };
const mk = async (ref, date, cost) => {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, orderDate: date, buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order;
  if (cost != null) ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o.id;
};
const ids = [];
for (let i = 1; i <= 5; i++) ids.push(await mk('SHOP-30' + i, '2026-11-0' + i, 10 + i));
const late1 = await mk('SHOP-306', '2026-11-06', null), late2 = await mk('SHOP-307', '2026-11-07', null);
const rows = loc => loc.locator('.po-row:visible').evaluateAll(r => r.map(x => x.querySelector('[name=poOrder]').value).map(Number));

try {
  // The client pays for the five billed orders (all ticked), then the two others get their price.
  {
    const ctx = await session(client, 1440), page = await ctx.newPage();
    await page.goto(`${base}/portal/?lang=en#/payments?pay=1`); await page.reload(); await page.waitForSelector('#pay-flow');
    const f = page.locator('#transfer-form');
    assert.equal(await f.locator('[data-po-fresh]').count(), 0, 'nothing is New before the first payment');
    await f.locator('[name=file]').setInputFiles(fixturePath); await f.locator('[type=submit]').click();
    await page.waitForSelector('.confirmation-row:has-text("Orders you ticked")'); await ctx.close();
  }
  ok(await call('/orders/' + late1, 'PUT', { productCost: 16, shippingFee: 0 }, admin));
  ok(await call('/orders/' + late2, 'PUT', { productCost: 17, shippingFee: 0 }, admin));
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `${lang}-${width}`;
    const ctx = await session(client, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/payments?pay=1`); await page.reload(); await page.waitForSelector('#pay-flow [data-po-q]');
    const f = page.locator('#transfer-form');
    // New: the two orders that were not in the last payment, marked and counted.
    assert.deepEqual(await f.locator('.po-row.po-new [name=poOrder]').evaluateAll(i => i.map(x => Number(x.value)).sort((a, b) => a - b)), [late1, late2], tag + ': the two late orders are New');
    assert.match(await f.locator('[data-po-fresh]').innerText(), lang === 'en' ? /2 orders were not in the last payment/ : /2 הזמנות לא נכללו בתשלום האחרון/, tag);
    // Newest first by default: the late ones on top.
    assert.deepEqual((await rows(f)).slice(0, 2), [late2, late1], tag + ': newest first');
    await f.locator('[data-po-fresh]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-new.png`) });
    // Search by order number, then by amount; Enter doesn't send the form.
    await f.locator('[data-po-q]').fill('303'); await f.locator('[data-po-q]').press('Enter'); await page.waitForTimeout(150);
    assert.deepEqual(await rows(f), [ids[2]], tag + ': search by order number');
    assert.equal(await page.locator('.confirmation-row').count(), 1, tag + ': Enter did not send anything');
    if (lang === 'en') assert.equal(await f.locator('[data-po-shown]').innerText(), '1 of 7 shown');
    await page.screenshot({ path: path.join(out, `${tag}-search.png`) });
    await f.locator('[data-po-q]').fill('17.00'); await page.waitForTimeout(100); assert.deepEqual(await rows(f), [late2], tag + ': search by amount');
    await f.locator('[data-po-q]').fill('nothing-like-this'); await page.waitForTimeout(100); assert.equal((await rows(f)).length, 0);
    if (lang === 'en') assert.equal(await f.locator('[data-po-shown]').innerText(), 'No orders match');
    await f.locator('[data-po-q]').fill(''); await page.waitForTimeout(100); assert.equal((await rows(f)).length, 7, tag + ': cleared search shows all');
    // Searching didn't change the ticks or the amount: all 7 still ticked.
    assert.equal(await f.locator('[name=poOrder]:checked').count(), 7, tag + ': ticks kept');
    // Oldest first, remembered after reload.
    await f.locator('[data-po-sort]').selectOption('old'); await page.waitForTimeout(100);
    assert.deepEqual((await rows(f)).slice(0, 2), [ids[0], ids[1]], tag + ': oldest first');
    await page.reload(); await page.waitForSelector('#pay-flow [data-po-sort]');
    assert.equal(await page.locator('[data-po-sort]').inputValue(), 'old', tag + ': sort remembered');
    await page.locator('[data-po-sort]').selectOption('new');
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
