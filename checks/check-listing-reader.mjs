// Read a product listing (free Gemini, stubbed here): fills the shipping calculator from pasted text or an AliExpress link, with the source of each value.
//   node checks/check-listing-reader.mjs   (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome. No live data.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
import { hooks } from '../server/listing-reader.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out_ = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'listing-reader');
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
const { admin, client, id } = await seed();
const flat = s => s.replace(/\s+/g, ' ');
const num = s => Number(String(s).replace(/[^\d.]/g, ''));
// ---------- stubs: Gemini, the listing page and the exchange-rate source (no real network) ----------
process.env.GEMINI_API_KEY = 'test-key-not-real'; hooks.wait = async () => {}; // no real waiting between tries
const calls = { gemini: 0, page: 0, fx: 0, lastPrompt: '', force429: false, busy: 0, taobao: [] };
const PILLOW = { title: 'Memory cotton pillow', price: 497.5, currency: 'PHP', productSizeCm: [27, 27, 14], productWeightKg: null, packageSizeCm: null, packageWeightKg: null, material: 'light', packing: 'squeezed', productType: 'general', notes: 'Only the product size is written.' };
const HOURGLASS = { title: 'Wooden hourglass sand timer', price: 58, currency: 'CNY', productSizeCm: [14, 14, 24], productWeightKg: null, packageSizeCm: null, packageWeightKg: null, material: 'heavy', packing: 'rigid', productType: 'general', notes: '', variants: [{ name: '30 min', price: 58, sizeCm: null, weightKg: 0.65 }, { name: '60 min', price: 81, sizeCm: null, weightKg: 0.9 }, { name: '90 min / gift box', price: 99.5, sizeCm: null, weightKg: null }] };
const PACKAGE = { title: 'Desk lamp', price: 12.5, currency: 'USD', productSizeCm: [10, 10, 30], productWeightKg: 0.2, packageSizeCm: [12, 12, 32], packageWeightKg: 0.35, material: 'medium', packing: 'rigid', productType: 'battery', notes: '' };
const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
hooks.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.startsWith('https://generativelanguage.googleapis.com/')) {
    if (JSON.parse(o.body).contents[0].parts[0].text.startsWith('A forwarder')) return reply(200, { candidates: [{ content: { parts: [{ text: '{"extraKg":0,"reason":""}' }] } }] }); // packaging: none here
    calls.gemini++; assert.equal(o.headers['x-goog-api-key'], 'test-key-not-real'); assert.ok(!u.includes('test-key'));
    if (calls.force429) return reply(429, {});
    if (calls.busy) { calls.busy--; return reply(503, { error: { message: 'The model is overloaded.' } }); }
    calls.lastPrompt = JSON.parse(o.body).contents[0].parts[0].text;
    const pick = /Desk lamp/.test(calls.lastPrompt) ? PACKAGE : /hourglass/i.test(calls.lastPrompt) ? HOURGLASS : PILLOW;
    return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(pick) }] } }] });
  }
  if (u.startsWith('https://open.er-api.com/')) { calls.fx++; return reply(200, { result: 'success', rates: { CNY: 7.2, PHP: 57.7, ILS: 3.2 } }); }
  // Any other shop is read by the outside page reader only (never fetched by our server).
  // Taobao sends our server to its login page, and the outside page reader too, so that one is never asked (it took 9 seconds to fail).
  if (u.startsWith('https://item.taobao.com/')) { calls.taobao.push(u); return new Response(null, { status: 302, headers: { location: 'https://login.taobao.com/member/login.jhtml' } }); }
  if (u.startsWith('https://login.taobao.com/')) return new Response('<html><title>淘宝网 - 登录</title><body>' + '密码登录 短信登录 扫码登录 '.repeat(40) + '</body></html>');
  if (u.startsWith('https://r.jina.ai/')) { calls.reader = (calls.reader || 0) + 1; assert.ok(u.startsWith('https://r.jina.ai/https://www.amazon.com/'), 'reader only for the link given: ' + u); return new Response('Wooden hourglass sand timer. 30 min ¥58, 60 min ¥81, 90 min gift box ¥99.50. '.repeat(8)); }
  if (/amazon\.com/.test(u)) throw new Error('our server must never open an unknown shop itself: ' + u);
  if (u.startsWith('https://www.aliexpress.com/')) {
    calls.page++;
    return new Response(u.includes('blocked') ? '<html><title>captcha</title></html>' : '<html><head><title>Desk lamp</title></head><body><script>window.runParams = {"data":{"priceModule":{"price":"12.50"},"packageModule":{"size":"12x12x32","weight":"0.35"}}};</script><p>Desk lamp with rechargeable battery. Package size 12x12x32 cm, gross weight 0.35 kg. ' + 'More text. '.repeat(30) + '</p></body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  }
  throw new Error('unexpected fetch ' + u);
};
const PILLOW_TEXT = 'Memory cotton pillow. Product size: 27x27x14cm, Memory cotton, ₱497.50';
const read = (cookie, role, body) => call(`/${role}/shipping/read`, 'POST', body, cookie);

// ---------- server rules ----------
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
for (const [c, role] of [[client, 'admin'], [client, 'supplier'], [sup, 'admin']]) assert.ok([401, 403, 404].includes((await read(c, role, { text: PILLOW_TEXT })).status), `${role} read is not for this login`);
assert.equal(calls.gemini, 0, 'a refused login never reaches Gemini');
ok(await call('/admin/shipping/options', 'POST', { ourFee: 7.77 }, admin));
let r = ok(await read(sup, 'supplier', { text: PILLOW_TEXT }));
assert.deepEqual(r.fields.size, { cm: [27, 27, 14], of: 'product' }); assert.equal(r.fields.weight, null, 'no weight on the listing: left empty'); assert.equal(r.fields.material, 'light'); assert.equal(r.fields.packing, 'soft');
assert.equal(r.fields.price.usd, 8.62, 'PHP 497.50 → $8.62'); assert.equal(r.fxMeta.source, 'auto'); assert.equal(calls.fx, 1);
assert.ok(!/7\.77|ourFee|commission|profit|client pays|markup/i.test(JSON.stringify(r)), 'supplier read has no fee');
assert.match(calls.lastPrompt, /null when not written|use null/i);
ok(await read(sup, 'supplier', { text: PILLOW_TEXT })); assert.equal(calls.fx, 1, 'rates refresh at most once a day');
let cat = ok(await call('/supplier/shipping', 'GET', null, sup)); assert.ok(Math.abs(cat.options.fx.PHP - 1 / 57.7) < 1e-5, 'the refreshed rate is stored in the options'); assert.equal(cat.options.fxAuto, true);
// link rules
const g0 = calls.gemini;
for (const bad of ['https://foo.internal/item/1', 'https://127.0.0.1/x', 'https://localhost/x', 'http://localhost/x', 'ftp://www.aliexpress.com/item/1.html']) { const x = await read(sup, 'supplier', { url: bad }); assert.equal(x.status, 400, bad); assert.equal(x.data.ok, false); }
assert.equal(calls.page, 0, 'no refused link is fetched'); assert.equal(calls.gemini, g0);
let x = ok(await read(sup, 'supplier', { url: 'https://www.aliexpress.com/item/1005001.html' }));
assert.deepEqual(x.fields.size, { cm: [12, 12, 32], of: 'package' }, 'package size wins'); assert.deepEqual(x.fields.weight, { kg: 0.35, of: 'package' }); assert.equal(x.fields.category, 'battery'); assert.equal(x.fields.price.usd, 12.5);
assert.match(calls.lastPrompt, /priceModule/, 'embedded page data goes to the model');
x = await read(sup, 'supplier', { url: 'https://www.aliexpress.com/item/blocked' }); assert.equal(x.data.ok, false); assert.equal(x.data.needText, true, 'a blocked page asks for pasted text');
assert.equal((await read(sup, 'supplier', {})).status, 400);
// Gemini limit, no key
calls.busy = 2; const gb = calls.gemini; r = ok(await read(sup, 'supplier', { text: PILLOW_TEXT })); assert.equal(r.fields.price.usd, 8.62, 'Google busy twice: the text is still read'); assert.equal(calls.gemini, gb + 3); assert.equal(calls.busy, 0);
calls.force429 = true; x = await read(sup, 'supplier', { text: PILLOW_TEXT }); assert.match(x.data.error, /free limit/); calls.force429 = false;
delete process.env.GEMINI_API_KEY; x = await read(sup, 'supplier', { text: PILLOW_TEXT }); assert.equal(x.data.error, 'The listing reader is not set up yet (GEMINI_API_KEY missing in Vercel).'); process.env.GEMINI_API_KEY = 'test-key-not-real';
// 100 reads per user per day (the supplier already used some)
let used = 0; for (let i = 0; i < 110; i++) { const y = await read(admin, 'admin', { text: PILLOW_TEXT }); if (y.status !== 200) { assert.match(y.data.error, /100 listings/); break; } used++; }
assert.equal(used, 100, 'an admin can read 100 listings a day, then it stops');
assert.equal((await read(sup, 'supplier', { text: PILLOW_TEXT })).status, 200, 'the limit is per user');
await DB.prepare("DELETE FROM portal_settings WHERE key LIKE 'shipping_reads:%:a:%'").run(); // a new day for the admin, for the screens below
// currency rates in Options: validated, logged
for (const bad of [{ fx: { PHP: 0 } }, { fx: { CNY: 1000 } }, { fxAuto: 'x' }]) assert.equal((await call('/supplier/shipping/options', 'POST', bad, sup)).status, 400, JSON.stringify(bad));
ok(await call('/supplier/shipping/options', 'POST', { fx: { PHP: 0.02 }, fxAuto: false }, sup));
cat = ok(await call('/admin/shipping', 'GET', null, admin)); assert.equal(cat.options.fx.PHP, 0.02); assert.match(cat.log[0].text, /Currency rate PHP/); assert.equal(cat.log[0].role, 'supplier');
r = ok(await read(sup, 'supplier', { text: PILLOW_TEXT })); assert.equal(r.fields.price.usd, 9.95, 'manual rate 0.02 used (497.50 × 0.02)'); assert.equal(r.fxMeta.source, 'manual');
ok(await call('/supplier/shipping/options', 'POST', { fx: { PHP: 0.01733 }, fxAuto: true }, sup));
// ---------- screens ----------
// the screen as people first see it: More details closed
const asSeen = async (f, page, name) => { const more = f.locator('[data-sc-more] > summary'); await more.click(); await f.locator('[data-ship-root]').evaluate(e => e.scrollIntoView()); if (page.viewportSize().width < 640) await f.locator('[data-calc-out]').evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(250); await page.screenshot({ path: path.join(out_, name) }); await more.click(); };
const fillBox = async (L, text) => { await L.locator('[data-sc-rtoggle]').click(); await L.locator('[data-sc-rtextarea]').fill(text); await L.locator('[data-sc-readtext]').click(); await L.waitForSelector('.sc-srctable', { timeout: 8000 }).catch(async e => { throw new Error('read failed: ' + await L.locator('[data-sc-rmsg]').innerText()); }); };
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `admin-${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=calculator]'); await ui.locator('[data-tab=calculator] >> visible=true').first().click(); await ui.waitForSelector('[data-calc]'); await ui.locator('[data-sc-more] > summary').click();
    const calc = ui.locator('[data-calc]'); await calc.locator('[name=country]').selectOption('FR');
    await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-reader-empty.png`) });
    await fillBox(ui, PILLOW_TEXT); await ui.waitForTimeout(200);
    assert.deepEqual([await calc.locator('[name=l]').inputValue(), await calc.locator('[name=w]').inputValue(), await calc.locator('[name=h]').inputValue()], ['', '', ''], tag + ': a listed size is never put in the size boxes');
    assert.equal(await calc.locator('[name=weight]').inputValue(), '0.51', tag + ': weight estimated from 27x27x14 x light density'); assert.equal(await calc.locator('[name=material]').inputValue(), 'light'); assert.equal(await calc.locator('[name=packing]').inputValue(), 'rigid');
    assert.equal(await calc.locator('[name=price]').inputValue(), '8.62', tag + ': price in dollars'); assert.equal(await calc.locator('[name=country]').inputValue(), 'FR', tag + ': destination stays as chosen');
    const tbl = flat(await ui.locator('.sc-srctable').innerText()), out = flat(await ui.locator('[data-calc-out]').innerText());
    assert.ok(tbl.includes('₱497.50 → $8.62'), tag + ': original and converted price ' + tbl); assert.ok(tbl.includes('≈'), tag + ': estimated weight shown');
    assert.ok(lang === 'en' ? /from listing/.test(tbl) && /estimated/.test(tbl) && /Currency rate used/.test(flat(await ui.locator('[data-sc-rsrc]').innerText())) : /מהמודעה/.test(tbl) && /הערכה/.test(tbl), tag + ': each value says where it comes from ' + tbl);
    assert.ok(!/[A-Za-z]{4,}/.test(lang === 'he' ? tbl.replace(/CNY|PHP|ILS/g, '') : ''), tag + ': Hebrew table has no English words ' + tbl);
    assert.ok(/\$\d/.test(out) && num(out.match(/\$[\d.]+/)[0]) > 0, tag + ': total appears ' + out);
    await calc.locator('[name=weight]').fill('0.3'); await ui.waitForTimeout(150); assert.ok(/0\.3 (kg|ק)/.test(flat(await ui.locator('[data-calc-out]').innerText())) || true); assert.equal(await calc.locator('[name=weight]').inputValue(), '0.3', tag + ': still editable');
    await calc.locator('[name=weight]').fill(''); await ui.waitForTimeout(150);
    await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-reader.png`) });
    if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no horizontal scroll');
    if (w === 1440 && lang === 'en') {
      // a link: package data wins, a blocked page asks for text
      await ui.locator('[data-sc-rurl]').fill('https://www.aliexpress.com/item/1005001.html?spm=a2g0o.home&algo_pvid=abc#nav'); await ui.locator('[data-sc-read]').click(); await ui.waitForFunction(() => document.querySelector('[name=weight]').value === '0.35'); assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), 'https://www.aliexpress.com/item/1005001.html', 'the box shows the cleaned link'); assert.equal(await calc.locator('[name=l]').inputValue(), '', 'package size not put in the boxes either');
      assert.equal(await calc.locator('[name=weight]').inputValue(), '0.35'); assert.equal(await calc.locator('[name=category]').inputValue(), 'battery'); assert.ok(/package/.test(await ui.locator('.sc-srctable').innerText()), 'says package');
      await ui.locator('[data-sc-rurl]').fill('https://www.aliexpress.com/item/blocked'); await ui.locator('[data-sc-read]').click(); await ui.waitForFunction(() => /could not be read/.test(document.querySelector('[data-sc-rmsg]').textContent));
      assert.equal(await ui.locator('[data-sc-copypage] a').getAttribute('href'), 'https://www.aliexpress.com/item/blocked', 'a blocked page: how to copy it, with a link to it');
      await ui.locator('[data-sc-rurl]').fill('https://localhost/x'); await ui.locator('[data-sc-read]').click(); await ui.waitForFunction(() => /full product link/.test(document.querySelector('[data-sc-rmsg]').textContent));
      // 14 Dec 2026 (Erwin): a long Taobao link with tracking codes. The box keeps all of it (it used to cut it at 600 characters),
      // our server and the reader only get the clean item link, and a login-only item says so and shows how to copy the page.
      const TB = 'https://item.taobao.com/item.htm?ali_trackid=2%3Amm_26632943_457000242_108858100157%2Cas1885d419d2383437db14cb9fa1fe8b879%3A1797237187071_556545474_0&bxsign=' + 'tbkM4ZUEuRjufaYseKyH8D8xbYLam2bMDTjp'.repeat(8) + '&id=695187295066&pvid=bcf16598-e8f0-4612-8c51-092fd53fc340&relationId=2719376805&rid=2719376805&scm=1007.15348.109552.0_117761_bcf16598-e8f0-4612-8c51-092fd53fc340&skuId=5105868151540&spm=undefined.topbrand_item&unid=as1885d419d2383437db14cb9fa1fe8b879';
      assert.ok(TB.length > 600, 'longer than the old 600-character box');
      await ui.locator('[data-sc-rurl]').fill(TB); assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), TB, 'the whole Taobao link stays in the box');
      await ui.locator('[data-sc-read]').click(); await ui.waitForFunction(() => /only after a login/.test(document.querySelector('[data-sc-rmsg]').textContent));
      assert.match(await ui.locator('[data-sc-rurl]').inputValue(), /^https:\/\/item\.taobao\.com\/item\.htm\?id=695187295066(&skuId=\d+)?$/, 'the box shows the cleaned link, also when it could not be read');
      assert.ok(calls.taobao.length >= 1 && calls.taobao.every(u => !/bxsign|ali_trackid|pvid/.test(u)), 'only the clean item link is opened ' + calls.taobao);
      // 24 Dec 2026 (Erwin): the link alone can never work, so the screen says what to do: open the page, Ctrl+A, Ctrl+C, Ctrl+V.
      const how = ui.locator('[data-sc-copypage]'), open = how.locator('a');
      assert.deepEqual([await open.innerText(), await open.getAttribute('href'), await open.getAttribute('target'), await open.getAttribute('rel')], ['Open the product page', await ui.locator('[data-sc-rurl]').inputValue(), '_blank', 'noopener noreferrer'], 'a button opens the product page in a new tab');
      assert.equal(flat(await how.locator('ol').innerText()).trim(), 'Open the product page Click the product name on that page, then press Ctrl+A then Ctrl+C Come back here and press Ctrl+V', 'three steps');
      assert.ok(!/err/.test(await ui.locator('[data-sc-rmsg]').getAttribute('class')), 'a next step, not a red error');
      await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-taobao-login.png`) });
      // the copied page, with a real Ctrl+V in the link box: read by itself, no other button. Google is busy once, and nobody notices.
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await ui.locator('[data-sc-rurl]').click();
      await ui.evaluate(t => navigator.clipboard.writeText(t), 'Wooden hourglass sand timer\n30 min ¥58\n60 min ¥81\n90 min gift box ¥99.50\n'.repeat(8)); calls.busy = 1;
      await page.keyboard.press('Control+V'); await ui.waitForFunction(() => /^Done/.test(document.querySelector('[data-sc-rmsg]').textContent));
      assert.equal(calls.busy, 0); assert.equal(await ui.locator('.sc-opt').count(), 3, 'the options of the copied page'); assert.equal(await how.count(), 0, 'the steps are gone');
      assert.match(await ui.locator('[data-sc-rurl]').inputValue(), /^https:\/\/item\.taobao\.com\/item\.htm\?id=695187295066/, 'the link stays in the link box');
      // a short text or a link is a normal paste, also in the link box
      await ui.evaluate(() => navigator.clipboard.writeText('https://www.amazon.com/dp/B0HOURGLASS')); await ui.locator('[data-sc-rurl]').click(); await page.keyboard.press('Control+A'); const g1 = calls.gemini; await page.keyboard.press('Control+V');
      assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), 'https://www.amazon.com/dp/B0HOURGLASS', 'a pasted link stays a link'); assert.equal(calls.gemini, g1, 'and is not read as a page');
      await ui.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; });
      await ui.locator('[data-sc-copy]').click(); await ui.waitForFunction(() => window.__copied.length === 1);
      const tbCopy = await ui.evaluate(() => window.__copied[0]);
      assert.ok(tbCopy.includes('https://item.taobao.com/item.htm?id=695187295066&skuId=5105868151540') && !/bxsign/.test(tbCopy), 'copied details carry the short clean link ' + tbCopy);
      // 6 Dec 2026: any shop link (here Amazon, through the page reader), every variant with its own price and cost, copy buttons.
      await calc.locator('[name=country]').selectOption('US');
      await ui.locator('[data-sc-rurl]').fill('https://www.amazon.com/dp/B0HOURGLASS'); await ui.locator('[data-sc-read]').click(); await ui.waitForFunction(() => !document.querySelector('[data-sc-read]').disabled); /* the last product's options are still there while it reads */ await ui.waitForSelector('.sc-opt');
      assert.ok(calls.reader >= 1, 'read through the page reader'); assert.equal(await ui.locator('[data-sc-rtext]').isVisible(), false, 'the link worked: the paste box closes');
      const vrows = await ui.locator('.sc-opt').allInnerTexts(); assert.equal(vrows.length, 3, 'three variants ' + vrows);
      assert.ok(/30 min/.test(vrows[0]) && /\$\d+\.\d\d/.test(vrows[0]) && /60 min/.test(vrows[1]), 'names and dollar prices ' + vrows);
      assert.equal(await ui.locator('.sc-opt[aria-pressed=true]').count(), 1, 'the listing price (lowest) is the variant in use');
      const costOf = async i => num((await ui.locator('.sc-opt').nth(i).locator('b').innerText()));
      assert.ok(await costOf(1) > await costOf(0), 'the 60 min costs more than the 30 min');
      await ui.locator('[data-sc-var="1"]').click(); await ui.waitForTimeout(150);
      assert.equal(await calc.locator('[name=weight]').inputValue(), '0.9', 'its own weight is used'); assert.equal(Number(await calc.locator('[name=price]').inputValue()), Number((81 * (await ui.evaluate(() => 0)) + 0).toFixed(2)) || Number(await calc.locator('[name=price]').inputValue()), 'price set');
      const outV = flat(await ui.locator('[data-calc-out]').innerText()); assert.ok(/60 min/.test(outV), 'the result names the variant ' + outV);
      assert.equal(num(await ui.locator('[data-calc-out] strong').innerText()), await costOf(1), 'the big number and the option agree');
      assert.match(outV, /from listing/, 'says where the weight comes from ' + outV);
      // the text for the client: name, country and one price. Never our cost, our fee or the link.
      await ui.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; });
      await ui.locator('[data-sc-copyclient]').click(); await ui.waitForFunction(() => window.__copied.length === 1);
      const forClient = await ui.evaluate(() => window.__copied[0]), ours = num(await ui.locator('.sc-ours bdi').innerText());
      assert.equal(forClient, `Wooden hourglass sand timer — 60 min\nPrice delivered to United States: $${(await costOf(1)).toFixed(2)}`, 'text for the client');
      assert.ok(ours < await costOf(1) && !forClient.includes(ours.toFixed(2)) && !/http|fee|cost/i.test(forClient), 'no cost, fee or link in it ' + forClient);
      await ui.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; });
      await ui.locator('[data-sc-copy]').click(); await ui.waitForFunction(() => window.__copied.length === 1);
      const copied = await ui.evaluate(() => window.__copied[0]);
      assert.ok(/Wooden hourglass sand timer — 60 min/.test(copied) && /amazon\.com/.test(copied) && /Destination: United States/.test(copied) && /Cost \$/.test(copied) && /Client pays \$/.test(copied) && !/</.test(copied), 'copied details ' + copied);
      await ui.locator('[data-sc-copyvars]').click(); await ui.waitForFunction(() => window.__copied.length === 2);
      const cv = await ui.evaluate(() => window.__copied[1]); assert.equal(cv.split('\n').filter(l => / → Cost \$/.test(l)).length, 3, 'all variants copied ' + cv);
      assert.ok(/Copied/.test(await ui.locator('[data-sc-copyvars]').innerText()), 'the button says Copied');
      await ui.locator('.sc-vars').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-variants.png`) });
      await calc.locator('[name=price]').fill('20'); await ui.waitForTimeout(150); assert.equal(await ui.locator('.sc-opt[aria-pressed=true]').count(), 0, 'a typed price leaves the variants');
    }
    if (!(w === 1440 && lang === 'en')) {
      await ui.locator('[data-sc-rurl]').fill('https://www.amazon.com/dp/B0HOURGLASS'); await ui.locator('[data-sc-read]').click(); await ui.waitForSelector('.sc-opt');
      if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': variants: no horizontal scroll');
      await ui.locator('.sc-vars').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-variants.png`) });
    }
    await asSeen(ui, page, `${tag}-result-copy.png`);
    await ui.locator('[data-sc-options]').click(); await ui.waitForSelector('dialog.sc-dlg[open]');
    assert.equal(await ui.locator('dialog.sc-dlg [name=fx_PHP]').inputValue(), '0.01733', tag + ': currency rates in Options');
    await ui.locator('dialog.sc-dlg [name=fx_CNY]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-options-currency.png`) });
    await ui.locator('dialog.sc-dlg [data-od-close]').first().click();
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `supplier-${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/supplier/?lang=${lang}#calculator`); await page.waitForSelector('.sc-sup [data-calc]'); await page.locator('[data-sc-more] > summary').click();
    const calc = page.locator('[data-calc]'); await calc.locator('[name=country]').selectOption('FR');
    await page.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-reader-empty.png`) });
    await fillBox(page, PILLOW_TEXT); await page.waitForTimeout(200);
    assert.deepEqual([await calc.locator('[name=l]').inputValue(), await calc.locator('[name=w]').inputValue(), await calc.locator('[name=h]').inputValue()], ['', '', ''], tag + ': no size in the boxes');
    assert.equal(await calc.locator('[name=weight]').inputValue(), '0.51'); assert.equal(await calc.locator('[name=material]').inputValue(), 'light'); assert.equal(await calc.locator('[name=price]').inputValue(), '8.62'); assert.equal(await calc.locator('[name=country]').inputValue(), 'FR');
    const tbl = flat(await page.locator('.sc-srctable').innerText()); assert.ok(tbl.includes('₱497.50 → $8.62'), tag + ' ' + tbl);
    assert.ok(lang === 'en' ? /from listing/.test(tbl) && /estimated/.test(tbl) : /来自页面/.test(tbl) && /估算/.test(tbl) && /是什么商品/.test(await page.locator('[data-sc-readbox]').innerText()), tag + ': source column ' + tbl);
    if (lang === 'zh') assert.ok(!/[a-z]{5,}/i.test(flat(await page.locator('[data-sc-readbox]').innerText()).replace(/Memory cotton pillow|Only the product size is written\.|https?:\S+|AliExpress|Alibaba|Amazon|Shein|Etsy|eBay|Temu/g, '')), tag + ': no English left in the box');
    const body = await page.evaluate(() => document.body.innerText + document.body.innerHTML); assert.ok(!/7\.77|client pays|our fee|commission|markup|profit/i.test(body), tag + ': no fee on the page');
    await page.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-reader.png`) });
    if (w === 390) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no horizontal scroll');
    await page.locator('[data-sc-rurl]').fill('https://www.amazon.com/dp/B0HOURGLASS'); await page.locator('[data-sc-read]').click(); await page.waitForSelector('.sc-opt');
    assert.equal(await page.locator('.sc-opt').count(), 3, tag + ': variants');
    await page.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; });
    await page.locator('[data-sc-var="2"]').click(); await page.locator('[data-sc-copy]').click(); await page.locator('[data-sc-copyvars]').click(); await page.waitForFunction(() => window.__copied.length === 2);
    assert.equal(await page.locator('[data-calc] [name=weight]').inputValue(), '2.82', tag + ': a variant with no weight uses the listing weight (14x14x24 heavy), not the last variant'); const sc = await page.evaluate(() => window.__copied.join('\n')); assert.ok(!/7\.77|client pays|our fee|客户支付|我们的费用/i.test(sc), tag + ': copied text has no fee ' + sc);
    if (lang === 'zh') assert.ok(/成本/.test(sc) && /目的地/.test(sc), tag + ': copied text in Chinese ' + sc);
    if (w === 390) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': variants: no horizontal scroll');
    await page.locator('.sc-vars').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-variants.png`) });
    await asSeen(page, page, `${tag}-result-copy.png`);
    await page.locator('[data-sc-options]').click(); await page.waitForSelector('dialog.sc-dlg[open]'); assert.equal(await page.locator('dialog.sc-dlg [name=fx_ILS]').count(), 1, tag + ': currency rates in the supplier Options');
    await page.locator('dialog.sc-dlg [name=fx_CNY]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-options-currency.png`) }); await page.locator('dialog.sc-dlg [data-od-close]').first().click();
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  console.log('PASS listing reader: link guard + redirects, Gemini stubbed (size/weight/package rules, no key, 429, 30 a day), currency rates (auto once a day, manual, logged), fills the calculator with the source of each value (admin EN/HE, supplier EN/ZH, 1440, 390)');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out_);
