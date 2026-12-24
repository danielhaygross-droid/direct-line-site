// Shipping calculator: product price (cost + client price) and custom destinations (admin only).
//   node checks/check-calculator-price.mjs   (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome. No live data.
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
const root = path.resolve(here, '../dist'), out_ = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'calculator-price');
await mkdir(out_, { recursive: true });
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
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream', 'content-security-policy': "default-src 'self'; connect-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; worker-src 'self'" });
    res.end(data);
  } catch (e) { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); if (cookie) await ctx.addCookies([{ name: cookie.split('=')[0], value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };

const { admin, client } = await seed();
const flat = s => s.replace(/\s+/g, ' ');
const body = { country: 'JP', general: 20, battery: 22, cosmetic: 25, eu: false };
// Server rules: admin only, validated.
for (const [p, b] of [['/admin/shipping-rates', body], ['/admin/shipping-rates/remove', { country: 'JP' }]]) { const r = await call(p, 'POST', b, client); assert.ok([401, 403, 404].includes(r.status), p + ' as client: ' + r.status); }
assert.equal((await call('/admin/shipping-rates', 'POST', { ...body, country: 'ZZ' }, admin)).status, 400, 'unknown country');
assert.equal((await call('/admin/shipping-rates', 'POST', { ...body, country: 'US' }, admin)).status, 400, 'built-in country');
assert.equal((await call('/admin/shipping-rates', 'POST', { ...body, general: 201 }, admin)).status, 400, 'rate above 200');
assert.equal((await call('/admin/shipping-rates', 'POST', { ...body, battery: 'abc' }, admin)).status, 400, 'not a number');
assert.equal((await call('/admin/shipping-rates', 'POST', { ...body, cosmetic: -1 }, admin)).status, 400, 'negative');
assert.equal((await call('/admin/shipping-rates/remove', 'POST', { country: 'US' }, admin)).status, 404, 'cannot remove a built-in rate');
const ov = ok(await call('/admin/overview', 'GET', null, admin));
assert.equal(ov.rates.US.general, 19, 'built-in US keeps the Q4 +$1');
const fee = Number(ov.settings.commission_per_order);
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=calculator]'); await ui.locator('[data-tab=calculator] >> visible=true').first().click();
    await ui.waitForSelector('[data-calc]');
    // the simple screen (23 Dec 2026): two steps and one price; the technical fields start closed
    await page.waitForTimeout(300); await page.screenshot({ path: path.join(out_, `${tag}-start.png`), fullPage: true });
    for (const n of ['category', 'l', 'material', 'packing']) assert.equal(await ui.locator(`[data-calc] [name=${n}]`).isVisible(), false, tag + ': ' + n + ' starts closed');
    for (const n of ['country', 'weight', 'price', 'rurl']) assert.equal(await ui.locator(`[data-calc] [name=${n}]`).isVisible(), true, tag + ': ' + n + ' is on the screen');
    await ui.locator('[data-calc] [name=weight]').fill('0.1'); await ui.locator('[data-calc] [name=price]').fill('10');
    await page.waitForTimeout(150); await page.screenshot({ path: path.join(out_, `${tag}-simple.png`), fullPage: true });
    await ui.locator('[data-sc-more] > summary').click(); // and stays open while typing
    const calc = () => ui.locator('[data-calc]'), out = ui.locator('[data-calc-out]');
    const run = async (c, k, kg, price) => { await calc().locator('[name=country]').selectOption(c); await calc().locator('[name=category]').selectOption(k); await calc().locator('[name=weight]').fill(String(kg)); await calc().locator('[name=price]').fill(price === undefined ? '' : String(price)); await ui.waitForTimeout(150); return flat(await out.innerText()); };
    // 1) product price
    assert.match(await run('US', 'general', 0.1), /\$5\.90/, tag + ': no price = shipping fee');
    const t = await run('US', 'general', 0.1, 10), pay = (15.9 + fee).toFixed(2), feeS = fee.toFixed(2);
    assert.match(t, /\$15\.90/, tag + ': our cost 15.90 ' + t);
    assert.ok(t.includes('$10.00') && t.includes('$5.90'), tag + ': product + shipping shown ' + t);
    assert.ok(t.includes('$' + pay) && t.includes('$' + feeS), tag + ': client pays ' + pay + ' with fee ' + feeS + ' | ' + t);
    assert.equal(flat(await out.locator('strong').innerText()), '$' + pay, tag + ': what the client pays is the big number');
    // typed, then one click on Copy: leaving the field must not redraw the card under the mouse (the click was lost)
    await ui.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async x => { window.__copied.push(x); }; });
    await calc().locator('[name=price]').click(); await page.keyboard.press('Control+A'); await page.keyboard.type('10'); await ui.locator('[data-sc-copyclient]').click(); await page.waitForTimeout(150);
    assert.deepEqual(await ui.evaluate(() => window.__copied), ['Price delivered to United States: $' + pay], tag + ': the first click after typing copies the client price');
    // the sum under the big number, and every line in More details, add up to it
    const money = async sel => (await out.locator(sel).allInnerTexts()).map(x => Number(x.replace(/[^\d.]/g, '')));
    const parts = await money('.sc-sum bdi'); assert.equal(parts.length, 3); assert.equal(parts.reduce((a, b) => a + b, 0).toFixed(2), pay, tag + ': product + shipping + fee = client pays');
    assert.equal((await money('.sc-ours bdi'))[0], 15.9, tag + ': our cost is the smaller line');
    const rows = (await ui.locator('[data-sc-how] .sc-row b').allInnerTexts()).map(x => Number(x.split('=').pop().replace(/[^\d.]/g, '')));
    assert.equal(rows.slice(0, -1).reduce((a, b) => a + b, 0).toFixed(2), pay, tag + ': the lines in More details add up ' + rows); assert.equal(rows.at(-1).toFixed(2), pay);
    // Erwin, 24 Dec 2026: no price without a weight. The size alone gives only a shipping estimate: no client price, nothing to copy for the client
    const size = async v => { for (const n of ['l', 'w', 'h']) await calc().locator(`[name=${n}]`).fill(v); }; await size('20'); await calc().locator('[name=weight]').fill(''); await ui.waitForTimeout(150);
    assert.equal(await out.locator('.sc-sum, .sc-ours, [data-sc-copyclient]').count(), 0, tag + ': size only: no client price and nothing to copy'); const est = flat(await out.locator('strong').innerText()), more = (await ui.locator('[data-sc-how] .sc-row b').allInnerTexts()).map(x => flat(x));
    assert.ok(/^\$\d/.test(est) && more.at(-1) === est && !more.includes('$10.00'), tag + ': size only: More details ends in the same shipping estimate ' + more);
    // the shared history had a total for the same entry; an entry with a weight keeps its total
    const newest = ui.locator('[data-sc-shared] li').first(); if (w === 1440) { await newest.filter({ hasText: /20 × 20 × 20|20×20×20/ }).waitFor({ state: 'attached', timeout: 8000 }); const h = flat(await newest.textContent()); assert.ok(h.includes('$10.00') && h.includes(est), tag + ': history: product and shipping ' + h); assert.equal(await newest.locator('.sc-hres b').count(), 0, tag + ': history: no total without a weight ' + h); }
    await calc().locator('[name=weight]').fill('0.1'); await size(''); if (w === 1440) { await newest.filter({ hasText: '$15.90' }).waitFor({ state: 'attached', timeout: 8000 }); }
    // layout: phone fields stack full width, size boxes as tall as the others, Hebrew placeholder
    const box = async sel => calc().locator(sel).boundingBox(), full = (await box('[name=country]')).width;
    if (w === 390) { for (const n of ['category', 'material']) assert.ok(Math.abs((await box(`[name=${n}]`)).width - full) < 4, tag + ': ' + n + ' full width'); for (const n of ['weight', 'price']) assert.ok((await box(`[name=${n}]`)).width > 120, tag + ': ' + n + ' wide enough'); assert.ok(full > 280, tag + ': destination wide enough'); }
    assert.ok((await box('[name=l]')).height >= 43, tag + ': size boxes tall enough');
    if (lang === 'he') assert.equal(await calc().locator('[name=price]').getAttribute('placeholder'), 'למשל 10', tag + ': price placeholder in Hebrew');
    await out.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-price.png`) });
    // 2) estimates are marked
    assert.match(await calc().locator('[name=country] option[value=AT]').innerText(), lang === 'en' ? /\(estimate\)/ : /הערכה/, tag + ': estimate marked');
    // 3) add a custom destination through the UI
    await ui.locator('[data-dest-open]').click();
    const df = ui.locator('[data-dest-form]');
    await df.locator('[name=country]').selectOption('JP'); await df.locator('[name=general]').fill('20'); await df.locator('[name=battery]').fill('22'); await df.locator('[name=cosmetic]').fill('25');
    await df.screenshot({ path: path.join(out_, `${tag}-add-form.png`) });
    await df.locator('[type=submit]').click(); await ui.waitForSelector('[data-dest-remove=JP]');
    assert.match(await run('JP', 'general', 0.5), /\$14\.00/, tag + ': JP 0.5 kg general = $14.00 (no Q4 added, no EU tax)');
    assert.match(await calc().locator('[name=country] option[value=JP]').innerText(), lang === 'en' ? /\(custom\)/ : /מותאם/, tag + ': custom marked');
    await ui.locator('[data-calc-card]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-custom.png`) });
    // 4) it survives a reload
    await page.reload(); const ui2 = page.frame({ name: 'admin' }); await ui2.waitForSelector('[data-tab=calculator]'); await ui2.locator('[data-tab=calculator] >> visible=true').first().click(); await ui2.waitForSelector('[data-sc-more]'); await ui2.locator('[data-sc-more] > summary').click(); await ui2.waitForSelector('[data-dest-remove=JP]');
    // 5) remove it (only the custom one)
    await ui2.locator('[data-dest-remove=JP]').click(); await ui2.waitForFunction(() => !document.querySelector('[data-dest-remove=JP]'));
    assert.equal(await ui2.locator('[data-calc] [name=country] option[value=JP]').count(), 0, tag + ': removed');
    assert.equal(await ui2.locator('[data-calc] [name=country] option[value=US]').count(), 1, tag + ': built-in stays');
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  assert.equal(ok(await call('/admin/overview', 'GET', null, admin)).rates.JP, undefined, 'removed on the server');
  console.log('PASS calculator: one simple screen, the big number is what the client pays and its parts add up, custom destinations add/reload/remove, admin only (EN, HE, 1440, 390)');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out_);
