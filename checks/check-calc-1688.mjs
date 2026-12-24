// Calculator with real 1688 data (17 Dec 2026): a 1688 link gives every option's real price, package weight and box size;
// "Find by photo" shows the closest 1688 products and Use reads the chosen one. Nexscope and Gemini are stubbed: no real network.
//   node checks/check-calc-1688.mjs   (run from the repo root)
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
const root = path.resolve(here, '../dist'), out_ = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'calc-1688');
await mkdir(out_, { recursive: true });
const CSP = "default-src 'self'; connect-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'"; // as on Vercel
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/test-admin.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html data-theme=light><meta name=viewport content="width=device-width,initial-scale=1"><body style=margin:0><iframe name=admin src="/admin/?lang=${url.searchParams.get('lang') || 'en'}" style="width:100%;height:100vh;border:0"></iframe></body></html>`); return; }
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const resp = await route(new Request(url, { method: req.method, headers: req.headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) }), { db: DB, env });
      res.writeHead(resp.status, Object.fromEntries(resp.headers)); res.end(Buffer.from(await resp.arrayBuffer())); return;
    }
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const data = await readFile(path.join(root, file));
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream', 'content-security-policy': CSP });
    res.end(data);
  } catch (e) { if (!res.headersSent) res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
// A small real photo (red square), and the 1688 product pictures served locally instead of from alicdn.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGElEQVR4nGP4z8BAEmIY1TCqYVTDcNUAAHZp/wHXyfOYAAAAAElFTkSuQmCC', 'base64');
const session = async (cookie, width) => {
  const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce', hasTouch: width < 500, isMobile: width < 500 });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.route(/alicdn\.com/, r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  return ctx;
};
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const { admin, client } = await seed();
const flat = s => s.replace(/\s+/g, ' ');

// ---------- stubs ----------
process.env.GEMINI_API_KEY = 'gem-test-not-real'; process.env.NEXSCOPE_API_KEY = 'nx-test-not-real'; hooks.wait = async () => {}; // no real waiting between tries
const calls = { pack: [], gemini: 0, detail: 0, search: 0, image: '', b64: '', status: 200, page: 0, crop: 0, rank: 0, rankImages: 0, models: [], thumbs: [], urls: [] };
// What Gemini 'sees': box = where the product is in a screenshot (null = the whole photo), same/order = indexes of the 1688 pictures.
// keyword = the Chinese word Gemini gives for the kind of product; sameKw = same products among the results of the search with that word.
const vision = { box: null, same: [], order: [0, 1], fail: false, keyword: '', sameKw: [], brand: '', price: 0, currency: '', options: [] };
const jpegSize = b64 => { const b = Buffer.from(b64, 'base64'); for (let i = 2; i < b.length - 9; i++) if (b[i] === 0xff && (b[i + 1] === 0xc0 || b[i + 1] === 0xc2)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; return null; };
// skuId 11: seller weight; 12: official weight wins over weight; 13: only Nexscope's AI guess, so no weight.
const DETAIL = { offerId: '623456789012', subject: '不锈钢毛巾架', subjectTrans: 'Stainless steel towel bar', skuList: [
  { skuId: '11', price: '30.00', fenxiaoPriceInfo: { onePiecePrice: '32.50' }, attributes: [{ attributeName: '长度', value: '40cm', valueTrans: '40 cm' }] },
  { skuId: '12', price: '35.00', fenxiaoPriceInfo: { onePiecePrice: '38.00' }, attributes: [{ attributeName: '长度', value: '60cm', valueTrans: '60 cm' }] },
  { skuId: '13', price: '40.00', consignPrice: '45.00', attributes: [{ attributeName: '长度', value: '80cm' }] }],
  shippingInfo: { weight: 0.9, pkgSizeSource: 'seller', skuShippingDetails: [{ skuId: '11', weight: 0.82, length: 45, width: 10, height: 6 }, { skuId: '12', weight: 1.0, officialWeight: 1.1, length: 65, width: 10, height: 6 }, { skuId: '13', aiWeight: 1.4 }] } };
const MATCHES = [{ offerId: 623456789012, title: 'Stainless steel towel bar 40-80cm', price: '30.00', consignPrice: '32.50', imageUrl: '//cbu01.alicdn.com/img/a.jpg', salesQuantity: 1200 },
  { offerId: 'not-an-id', title: 'broken row' }, { offerId: '723456789012', title: 'Black shower rack', price: '28', imageUrl: 'https://cbu01.alicdn.com/img/b.jpg' },
  { offerId: '823456789012', title: 'Towel ring', price: '12.8', imageUrl: '' }];
const MATCHES_KW = [{ offerId: '923456789012', title: 'Towel rack wall mounted', price: '20', imageUrl: '//cbu01.alicdn.com/img/c.jpg', salesQuantity: 3 }, MATCHES[0]];
const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
hooks.fetch = async (url, o = {}) => {
  const u = String(url); calls.urls.push(u);
  if (u.startsWith('https://api.nexscope.ai/alibaba1688/')) {
    assert.equal(o.headers.authorization, 'Bearer nx-test-not-real'); assert.ok(!u.includes('nx-test'), 'key never in the URL');
    if (calls.status !== 200) return reply(calls.status, {});
    const b = JSON.parse(o.body);
    if (u.endsWith('/productDetail') && b.offerId === '523456789012') return reply(200, { code: 0, data: { offerId: b.offerId, subject: '木底座', subjectTrans: 'Wooden mouse base', skuList: [], saleInfo: { priceRanges: [{ startQuantity: 1, price: '97.00' }, { startQuantity: 10, price: '90.00' }] }, shippingInfo: { weight: 0.096 } } });
    if (u.endsWith('/productDetail')) { calls.detail++; assert.equal(typeof b.offerId, 'string', 'offerId sent as a string'); return reply(200, { code: 0, data: { ...DETAIL, offerId: b.offerId } }); }
    if (u.endsWith('/imageSearch')) { if (vision.slow) await new Promise(r => setTimeout(r, 1500)); calls.search++; calls.image = b.imageBase64 ? 'b64:' + b.imageBase64.slice(0, 12) : 'url:' + b.imageUrl; calls.b64 = b.imageBase64 || ''; assert.equal(b.pageSize, 20, '20 results for the same 10 credits'); if (b.keyword) { calls.keyword = b.keyword; return reply(200, { code: 0, data: { products: MATCHES_KW } }); } return reply(200, { code: 0, data: { products: MATCHES } }); }
  }
  if (/^https:\/\/(cbu01|img)\.alicdn\.com\//.test(u)) { calls.thumbs.push(u); return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }); }
  if (u.startsWith('https://generativelanguage.googleapis.com/')) {
    assert.equal(o.headers['x-goog-api-key'], 'gem-test-not-real'); const parts = JSON.parse(o.body).contents[0].parts, t = parts[0].text || '';
    if (t.startsWith('A forwarder')) { if (calls.packBusy) return reply(503, { error: { message: 'high demand' } }); calls.pack.push(t); return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ extraKg: calls.extra ?? 0.4, reason: 'Outer carton and bubble wrap for a long metal bar.' }) }] } }] }); }
    if (t.startsWith('This is a photo')) { calls.crop++; assert.equal(parts.filter(p => p.inlineData).length, 1); return vision.fail ? reply(500, {}) : reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ box_2d: vision.box || [0, 0, 1000, 1000], keyword: vision.keyword, brand: vision.brand, price: vision.price, currency: vision.currency, options: vision.options }) }] } }] }); }
    if (t.startsWith('Picture A') && vision.busy) { vision.busy--; calls.models.push(u.split('/models/')[1].split(':')[0]); return reply(503, { error: { message: 'The model is overloaded. Please try again later.' } }); }
    if (t.startsWith('Picture A')) { calls.models.push(u.split('/models/')[1].split(':')[0]); assert.match(t, /cable versus plugs fixed to the body/, 'rank compares the build, not just the type'); calls.rank++; calls.rankImages = parts.filter(p => p.inlineData).length; return vision.fail ? reply(500, {}) : reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(/Products 0 to 0 /.test(t) ? { same: vision.sameKw, order: [0] } : { same: vision.same, order: vision.order }) }] } }] }); }
    if (/Page of another product/.test(t)) return reply(503, { error: { message: 'The model is overloaded. Please try again later.' } });
    if (/Only the top of the page/.test(t)) return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Search word', notes: '' }) }] } }] });
    if (/Weight \(g\) 285/.test(t)) return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Copied 1688 page', price: 10, currency: 'CNY', productWeightKg: calls.light ? 0.02 : 0.285, ...(calls.optWeights ? { variants: [{ name: '40 cm', price: 10, weightKg: 0.285 }, { name: '60 cm', price: 12, weightKg: 0.3 }, { name: '80 cm', price: 14 }] } : {}), material: 'medium', packing: 'rigid', productType: 'general', notes: '' }) }] } }] });
    calls.gemini++; return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Read by Gemini', price: 10, currency: 'CNY', material: 'medium', packing: 'rigid', productType: 'general', notes: '' }) }] } }] }); }
  if (u.startsWith('https://open.er-api.com/')) return reply(200, { result: 'success', rates: { CNY: 7.2, PHP: 57.7, ILS: 3.2 } });
  if (u.startsWith('https://detail.1688.com/')) { calls.page++; return new Response(calls.noPage ? '<html><title>captcha</title></html>' : `<html><body><p>${'Towel bar 1688 page text. Price ¥10. '.repeat(20)}</p></body></html>`, { status: 200, headers: { 'content-type': 'text/html' } }); }
  throw new Error('unexpected fetch ' + u);
};
const read = (cookie, role, body) => call(`/${role}/shipping/read`, 'POST', body, cookie);
const photo = (cookie, role, body) => call(`/${role}/shipping/photo`, 'POST', body, cookie);

// ---------- server rules ----------
ok(await call('/admin/users', 'POST', { username: 'sup-ye', name: 'Ye', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ye', password: 'supplierpass1' })).cookie;
ok(await call('/admin/shipping/options', 'POST', { ourFee: 7.77 }, admin));
// shared calculator history: saved by anyone, read by admins and suppliers; cleaned, never a fee
{ const bad = await call('/admin/shipping/history', 'POST', { country: 'not a code', shipping: 5 }, admin); assert.equal(bad.status, 400, 'history: a bad country is refused');
  ok(await call('/admin/shipping/history', 'POST', { country: 'us', shipping: 5.52, price: 16.39, weight: 0.08, fee: 7.77, ourFee: 7.77, title: '  Wooden   mouse base ', variant: 'Red cherry lightning', link: 'javascript:alert(1)' }, admin));
  const h = await call('/supplier/shipping/history', 'GET', undefined, sup); assert.equal(h.status, 200);
  const e = h.data.history[0]; assert.equal(e.country, 'US'); assert.equal(e.title, 'Wooden mouse base'); assert.equal(e.link, '', 'history: only https links are kept'); assert.equal(e.role, 'admin'); assert.ok(e.by, 'history: says who');
  assert.ok(!/7\.77|fee/i.test(JSON.stringify(h.data)), 'history: the supplier never gets our fee ' + JSON.stringify(e));
  ok(await call('/supplier/shipping/history', 'POST', { country: 'GB', shipping: 9, weight: 1 }, sup)); const h2 = await call('/admin/shipping/history', 'GET', undefined, admin);
  ok(await call('/supplier/shipping/history', 'POST', { country: 'GB', shipping: 9, weight: 1.5 }, sup)); assert.equal((await call('/admin/shipping/history', 'GET', undefined, admin)).data.history.length, 2, 'history: an edit of the same quote updates its row');
  ok(await call('/supplier/shipping/history', 'POST', { country: 'GB', shipping: 9, weight: 1.5, old: true }, sup)); assert.equal((await call('/admin/shipping/history', 'GET', undefined, admin)).data.history[0].old, true, 'history: an earlier quote is its own row, marked old');
  ok(await call('/supplier/shipping/history', 'POST', { country: 'GB', shipping: 9, weight: 1.5, old: true }, sup)); assert.equal((await call('/admin/shipping/history', 'GET', undefined, admin)).data.history.filter(x => x.old).length, 1, 'history: an earlier quote sent twice (a retried import) is kept once');
  await DB.prepare("DELETE FROM calc_history WHERE data LIKE '%\"old\":true%'").run();
  assert.equal(h2.data.history[0].by, 'Ye'); assert.equal(h2.data.history[0].role, 'supplier'); assert.equal(h2.data.history.length, 2, 'history: admins see the supplier quote too'); }
assert.equal(ok(await call('/supplier/shipping', 'GET', null, sup)).photo, true, 'the screen is told photo search is on');
for (const [c, role] of [[client, 'admin'], [client, 'supplier'], [sup, 'admin']]) assert.ok([401, 403, 404].includes((await photo(c, role, { image: PNG.toString('base64') })).status), `${role} photo is not for this login`);
assert.equal(calls.search, 0, 'a refused login never reaches 1688');
let r = ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html?spm=a26352.13672862.0' }));
assert.equal(calls.gemini, 0, 'a 1688 link needs no Gemini'); assert.equal(calls.page, 0, 'and no page fetch'); assert.equal(calls.detail, 1);
assert.equal(r.source, '1688'); assert.equal(r.fields.title, 'Stainless steel towel bar');
// Erwin, 17 Dec 2026: the listed weight + the packing for the trip abroad (judged by Gemini from the product), and a clean link.
assert.deepEqual(r.fields.pack, { kg: 0.4, reason: 'Outer carton and bubble wrap for a long metal bar.' }); assert.equal(r.link, 'https://detail.1688.com/offer/623456789012.html', 'tracking codes cut off');
assert.ok(/Stainless steel towel bar/.test(calls.pack[0]) && /0\.9 kg \(package\)/.test(calls.pack[0]), 'Gemini is told the product and its listed weight');
assert.equal(r.fields.price.original, 32.5, 'the one-piece price of the cheapest option'); assert.equal(r.fields.price.currency, 'CNY');
assert.ok(Math.abs(r.fields.price.rate - 1 / 7.2) < 1e-6); assert.equal(r.fields.price.usd, Math.round(32.5 / 7.2 * 100) / 100);
assert.deepEqual(r.fields.weight, { kg: 0.9, of: 'package' }); assert.deepEqual(r.fields.size, { cm: [45, 10, 6], of: 'package' });
assert.deepEqual(r.fields.variants.map(v => [v.name, v.original, v.weightKg]), [['40 cm', 32.5, 0.82], ['60 cm', 38, 1.1], ['80cm', 45, null]], 'each option: its price and real weight (official wins, AI guess never used)');
assert.ok(!/nx-test|7\.77|ourFee|commission|profit/i.test(JSON.stringify(r)), 'no key and no fee in the answer');
// m.1688.com and ?offerId= links are 1688 products too
{ const one = ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/523456789012.html' })); assert.equal(one.fields.price.original, 97, 'a one-option offer: price from priceRanges'); } ok(await read(sup, 'supplier', { url: 'https://m.1688.com/offer/623456789012.html' })); ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/page/index.html?offerId=623456789012' }));
assert.equal(calls.detail, 3); assert.equal(calls.gemini, 0);
// 1688 down: the normal page reader takes over (Gemini key set); without Gemini the 1688 error is shown
calls.status = 500; r = ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' })); assert.equal(r.fields.title, 'Read by Gemini'); assert.equal(r.source, undefined);
// 23 Dec 2026: the page reader taking over is never silent: the weight is not the real 1688 one. Only an admin hears about the account.
assert.match(r.warn, /did not answer.*the real 1688 package weight is missing/, 'busy: warned');
calls.status = 402; r = ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' })); assert.ok(/the real 1688 package weight is missing/.test(r.warn) && !/Nexscope|account|credits/i.test(r.warn), 'no credits: warned, no account details');
r = ok(await read(admin, 'admin', { url: 'https://detail.1688.com/offer/623456789012.html' })); assert.ok(/the real 1688 package weight is missing/.test(r.warn) && !/Nexscope|account|credits/i.test(r.warn), 'the admin sees the same (Erwin, 24 Dec 2026)');
calls.status = 200; r = ok(await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' })); assert.equal(r.warn, undefined, 'real 1688 data: no warning'); calls.detail--; calls.status = 500;
delete process.env.GEMINI_API_KEY; let x = await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' }); assert.match(x.data.error, /1688 reader is busy/);
calls.status = 401; x = await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' }); assert.match(x.data.error, /not set up correctly \(check NEXSCOPE_API_KEY/);
// 0 Nexscope credits is not "busy, try again in a minute". Nobody is told to top up (24 Dec 2026): the screen gives the steps that work today, the reason is in the server log.
calls.status = 402; x = await read(sup, 'supplier', { url: 'https://detail.1688.com/offer/623456789012.html' }); assert.match(x.data.error, /^The 1688 reader is not available right now\.$/, 'supplier: 1688 is off, no account details');
x = await photo(sup, 'supplier', { image: PNG.toString('base64') }); assert.match(x.data.error, /^The 1688 reader is not available right now\.$/, 'supplier photo: same message');
x = await read(admin, 'admin', { url: 'https://detail.1688.com/offer/623456789012.html' }); assert.match(x.data.error, /^The 1688 reader is not available right now\.$/, 'admin: same message');
x = await photo(admin, 'admin', { image: PNG.toString('base64') }); assert.match(x.data.error, /^The 1688 reader is not available right now\.$/, 'admin photo: same message');
x = await read(sup, 'supplier', { url: 'https://www.aliexpress.com/item/1.html' }); assert.match(x.data.error, /GEMINI_API_KEY missing/, 'other shops still need Gemini');
process.env.GEMINI_API_KEY = 'gem-test-not-real'; calls.status = 200;
// photo search
const s0 = calls.search;
for (const bad of [{}, { image: 'not base64 !!' }, { image: 'http://x.com/a.jpg' }, { image: 'A'.repeat(2_000_004) }]) { x = await photo(sup, 'supplier', bad); assert.equal(x.status, 400, JSON.stringify(bad).slice(0, 40)); assert.match(x.data.error, /Choose a photo/); }
assert.equal(calls.search, s0, 'a bad photo never reaches 1688');
r = ok(await photo(sup, 'supplier', { image: 'data:image/jpeg;base64,' + PNG.toString('base64') }));
assert.equal(calls.image, 'b64:' + PNG.toString('base64').slice(0, 12), 'only the base64 part is sent');
assert.deepEqual(r.matches.map(m => m.offerId), ['623456789012', '723456789012', '823456789012'], 'rows without a real id are dropped');
assert.equal(r.matches[0].image, 'https://cbu01.alicdn.com/img/a.jpg', '//links get https'); assert.equal(r.matches[0].price, 32.5, 'the dropshipping price'); assert.equal(r.matches[0].sales, 1200); assert.equal(r.matches[2].image, '');
ok(await photo(sup, 'supplier', { image: 'https://example-shop.com/p/towel.webp' })); assert.equal(calls.image, 'url:https://example-shop.com/p/towel.webp', 'an image link is passed on');
assert.ok(!/7\.77|ourFee|commission|profit/i.test(JSON.stringify(r)), 'supplier photo answer has no fee');
assert.ok(!calls.urls.some(u => u.includes('example-shop.com')), 'our server never opens a picture link someone typed');
// Gemini compares the photo with the 1688 pictures: the same product first (1688 itself sorts by sales)
await DB.prepare("DELETE FROM portal_settings WHERE key LIKE 'shipping_reads:%'").run(); // many photo calls below
vision.same = [1]; vision.order = [1, 0]; let k = { ...calls };
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') }));
assert.deepEqual(r.matches.map(m => [m.offerId, m.same]), [['723456789012', true], ['623456789012', false], ['823456789012', false]], 'the same product first');
assert.equal(r.ranked, true); assert.equal(calls.rank, k.rank + 1); assert.equal(calls.rankImages, 3, 'the photo + the 2 product pictures (one has none)');
assert.ok(calls.thumbs.slice(-2).every(u => u.endsWith('.jpg_220x220.jpg')), 'small 1688 pictures ' + calls.thumbs.slice(-2));
// a screenshot: cut to the product first (no 1688 call), then the cut photo is searched once, without a second cut
vision.box = [100, 200, 600, 700]; k = { ...calls };
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.crop, [100, 200, 600, 700]); assert.equal(r.matches, undefined); assert.equal(calls.search, k.search, 'not searched before the cut');
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64'), cropped: true })); assert.equal(calls.crop, k.crop + 1, 'cut once'); assert.equal(calls.search, k.search + 1); assert.equal(r.matches.length, 3);
for (const box of [[0, 0, 50, 50], [-5, 0, 500, 500], [0, 0, 1200, 500], [1, 2, 3], 'x', [0, 0, 950, 950]]) { vision.box = box; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.crop, undefined, 'no cut for ' + JSON.stringify(box)); assert.equal(r.matches.length, 3); }
vision.box = null; vision.same = [99, -1, 'x', 0]; vision.order = [7, 'y'];
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.matches.map(m => [m.offerId, m.same]), [['623456789012', true], ['723456789012', false], ['823456789012', false]], 'bad numbers from Gemini are dropped');
vision.fail = true; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.ranked, undefined); assert.match(r.unranked, /^HTTP 500/, 'Gemini down: the reason comes back'); assert.deepEqual(r.matches.map(m => m.offerId), ['623456789012', '723456789012', '823456789012'], 'Gemini down: 1688 order'); vision.fail = false;
// Gemini busy (HTTP 503, seen live 17 Dec): tried again, then on the backup model; still ranked
for (const [busy, last] of [[1, 'gemini-3.5-flash-lite'], [2, 'gemini-flash-latest']]) { vision.busy = busy; calls.models = []; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.ranked, true, `busy ${busy}x: still ranked`); assert.equal(calls.models.at(-1), last, `busy ${busy}x: answered by ${last}`); assert.equal(r.unranked, undefined); }
vision.busy = 3; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.ranked, undefined); assert.match(r.unranked, /^HTTP 503: The model is overloaded/, 'busy every time: says why'); vision.busy = 0;
delete process.env.GEMINI_API_KEY; k = { ...calls }; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') }));
assert.equal(calls.crop + calls.rank, k.crop + k.rank, 'no Gemini key: no Gemini call'); assert.equal(r.matches.length, 3); process.env.GEMINI_API_KEY = 'gem-test-not-real';
vision.same = [0]; vision.order = [1, 0]; r = ok(await photo(sup, 'supplier', { image: 'https://img.alicdn.com/imgextra/i1/taobao-item.jpg' }));
assert.equal(r.ranked, true, 'a Taobao picture link is compared too'); assert.equal(r.matches[0].same, true); assert.ok(calls.thumbs.includes('https://img.alicdn.com/imgextra/i1/taobao-item.jpg'));
vision.same = []; vision.order = [0, 1];
// no same product in the 20: 1688 is asked once more with Gemini's word; a same product found there comes first
vision.keyword = '毛巾架'; vision.sameKw = [0]; k = { ...calls };
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(calls.search, k.search + 2, 'asked again with the word'); assert.equal(calls.keyword, '毛巾架');
assert.deepEqual(r.matches.map(m => [m.offerId, m.same]), [['923456789012', true], ['623456789012', false], ['723456789012', false], ['823456789012', false]], 'the same product from the second search first, no double rows');
vision.sameKw = []; k = { ...calls }; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(calls.search, k.search + 2);
assert.deepEqual(r.matches.map(m => m.offerId), ['623456789012', '723456789012', '823456789012'], 'nothing the same there either: the first order stays');
vision.same = [0]; k = { ...calls }; ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(calls.search, k.search + 1, 'a same product in the 20: no second search'); vision.same = [];
vision.box = [100, 200, 600, 700]; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.keyword, '毛巾架', 'the word comes back with the cut'); vision.box = null;
vision.keyword = ''; k = { ...calls }; ok(await photo(sup, 'supplier', { image: PNG.toString('base64'), cropped: true, keyword: '毛巾架' })); assert.equal(calls.search, k.search + 2, 'the word sent back with the cut photo is used');
for (const bad of ['DROP TABLE x', '毛', 'towel 毛巾', 42, '毛巾架毛巾架毛巾架']) { k = { ...calls }; ok(await photo(sup, 'supplier', { image: PNG.toString('base64'), cropped: true, keyword: bad })); assert.equal(calls.search, k.search + 1, 'a bad word is not used: ' + bad); }
await DB.prepare("DELETE FROM portal_settings WHERE key LIKE 'shipping_reads:%'").run(); // A branded product (Satechi, 18 Dec): copies on 1688 lose the 'Same product' mark; brand and price in the photo come back
vision.brand = 'Satechi'; vision.price = 528; vision.currency = 'CNY'; vision.same = [0, 1]; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') }));
assert.deepEqual(r.look, { brand: 'Satechi', price: 528, currency: 'CNY' }, 'brand and photo price come back');
vision.options = ['红樱桃 USB-C', '胡桃木 Lightning', ' 胡桃木 Lightning ', '<b>x</b>', 'a'.repeat(61), 5]; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.look.options, ['红樱桃 USB-C', '胡桃木 Lightning'], 'options in the photo come back cleaned');
vision.options = ['only one']; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.equal(r.look.options, undefined, 'one option is no choice'); vision.options = []; assert.ok(r.matches.every(m => !m.same), 'no copy is called the same product');
vision.brand = 'stainless'; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.matches.filter(m => m.same).map(m => m.offerId), ['623456789012'], 'the offer named after the brand stays the same product');
vision.box = [100, 200, 600, 700]; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.look, { brand: 'stainless', price: 528, currency: 'CNY' }, 'the look comes back with the cut'); vision.box = null;
vision.brand = ''; r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64'), cropped: true, look: { brand: 'Satechi', price: 528, currency: 'CNY' } })); assert.ok(r.matches.every(m => !m.same), 'the look sent back with the cut photo is used');
r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64'), cropped: true, look: { brand: '<b>x</b>', price: -5, currency: 'MOP' } })); assert.deepEqual(r.look, { brand: '' }, 'a bad look from the screen is dropped');
for (const [brand, price, currency] of [['none', 528, 'MOP'], ['Unknown', 'x', 'CNY'], ['a'.repeat(40), 1e7, 'USD']]) { Object.assign(vision, { brand, price, currency }); r = ok(await photo(sup, 'supplier', { image: PNG.toString('base64') })); assert.deepEqual(r.look, { brand: '' }, 'bad look: ' + brand); }
Object.assign(vision, { brand: '', price: 0, currency: '', same: [] });
vision.keyword = '毛巾架 '; k = { ...calls }; ok(await photo(sup, 'supplier', { image: 'https://img.alicdn.com/imgextra/i1/taobao-item.jpg' })); assert.equal(calls.search, k.search + 1, 'a picture link has no word'); vision.keyword = '';
// it counts toward the 100 reads a day
let used = 0; for (let i = 0; i < 110; i++) { const y = await photo(admin, 'admin', { image: PNG.toString('base64') }); if (y.status !== 200) { assert.match(y.data.error, /100 listings/); break; } used++; }
assert.equal(used, 100, 'photo searches share the 100 a day'); await DB.prepare("DELETE FROM portal_settings WHERE key LIKE 'shipping_reads:%'").run();
// no Nexscope key: no photo button, 1688 links go the old way
delete process.env.NEXSCOPE_API_KEY; const d0 = calls.detail;
assert.equal(ok(await call('/admin/shipping', 'GET', null, admin)).photo, false); x = await photo(admin, 'admin', { image: PNG.toString('base64') }); assert.equal(x.status, 503); assert.match(x.data.error, /NEXSCOPE_API_KEY missing/);
ok(await read(admin, 'admin', { url: 'https://detail.1688.com/offer/623456789012.html' })); assert.equal(calls.detail, d0, 'no key: 1688 data service not called');
process.env.NEXSCOPE_API_KEY = 'nx-test-not-real';

// ---------- screens ----------
const BUSY = { en: 'Comparing your photo with products on 1688.', he: 'משווה את התמונה שלכם למוצרים ב-1688.', zh: '正在把你的图片和1688上的商品对比。' }, DROP = { en: /Drag it here, paste it with Ctrl\+V/, he: /גררו לכאן, הדביקו עם Ctrl\+V/, zh: /拖到这里、按 Ctrl\+V 粘贴/ };
const PACK = { en: 'packaging, estimated by AI', he: 'אריזה, הערכה של AI', zh: '包装，AI估算' }, FROM = { en: 'from 1688', he: 'מ-1688', zh: '来自1688' }, SAME = { en: 'Same product', he: 'אותו מוצר', zh: '同款' };
// the technical fields and the history start closed on the simple screen
const opened = async f => { for (const d of ['[data-sc-more]', '[data-sc-past]']) await f.locator(d + ':not([open]) > summary').click(); };
async function flow(ui, page, tag, lang, w) {
  assert.equal(await ui.locator('[data-sc-photo]').count(), 1, tag + ': photo button shown');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-photo-button.png`) });
  vision.box = [250, 250, 750, 750]; vision.same = []; vision.keyword = '毛巾架'; vision.sameKw = [0]; const k = { ...calls }; calls.keyword = '';
  await ui.locator('[data-sc-photo]').setInputFiles({ name: 'towel.png', mimeType: 'image/png', buffer: PNG });
  await ui.waitForSelector('.sc-match:not(.sc-skel)', { timeout: 8000 }).catch(async () => { throw new Error(tag + ': no matches: ' + await ui.locator('[data-sc-rmsg]').innerText()); });
  assert.match(calls.image, /^b64:\/9j\//, tag + ': the photo is sent shrunk as a JPEG');
  assert.equal(calls.crop, k.crop + 1, tag + ': Gemini found the product'); assert.equal(calls.search, k.search + 2, tag + ': 1688 asked again with the word'); assert.equal(calls.keyword, '毛巾架', tag + ': the screen sends the word with the cut photo');
  const sz = jpegSize(calls.b64); assert.ok(sz && sz[0] >= 8 && sz[0] <= 10 && sz[1] >= 8 && sz[1] <= 10, tag + ': only the product part (16 px photo, half of it + margin) is searched ' + sz); vision.box = null; vision.keyword = ''; vision.same = [0]; vision.sameKw = [];
  assert.equal(await ui.locator('.sc-match.is-same').count(), 1, tag + ': one same product'); assert.equal((await ui.locator('.sc-match').first().locator('.sc-same').innerText()).trim(), SAME[lang], tag + ': its badge comes first');
  const cards = await ui.locator('.sc-match').allInnerTexts(); assert.equal(cards.length, 4, tag + ' ' + cards); assert.ok(/Towel rack wall/.test(cards[0]), tag + ': the same product from the second search first ' + cards[0]);
  assert.ok(/¥32\.50/.test(cards[1]) && /4\.51/.test(cards[1]) && /1200/.test(cards[1]) && /towel bar/i.test(cards[1]), tag + ': yuan and dollar price, sales ' + cards[1]);
  assert.equal(await ui.locator('.sc-match img').count(), 3, tag + ': product pictures'); assert.ok(await ui.locator('.sc-match img').first().evaluate(i => i.complete && i.naturalWidth > 0), tag + ': picture loads under the page rules');
  if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': matches: no horizontal scroll');
  await ui.locator('[data-sc-matches]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-matches.png`) });
  const d0 = calls.detail; await ui.locator('[data-sc-match="623456789012"]').click();
  await ui.waitForSelector('.sc-opt'); assert.equal(calls.detail, d0 + 1, tag + ': Use reads that 1688 product');
  assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), 'https://detail.1688.com/offer/623456789012.html');
  assert.equal(await ui.locator('.sc-match.is-on').count(), 1, tag + ': the chosen match is marked');
  const calc = ui.locator('[data-calc]');
  assert.equal(await calc.locator('[name=weight]').inputValue(), '1.22', tag + ': the cheapest option: its real weight 0.82 + 0.4 kg packaging'); assert.equal(await calc.locator('[name=price]').inputValue(), '4.51');
  const tbl = flat(await ui.locator('.sc-srctable').innerText()); assert.ok(tbl.includes(FROM[lang]) && tbl.includes('¥32.50 → $4.51'), tag + ': says the data is from 1688 ' + tbl);
  assert.ok(tbl.includes('0.9 kg') && tbl.includes('+ 0.4 kg') && tbl.includes(PACK[lang]), tag + ': the packaging is shown next to the listed weight ' + tbl);
  assert.equal(await ui.locator('[data-sc-packnote]').innerText(), 'Outer carton and bubble wrap for a long metal bar.', tag + ': and why');
  const vrows = await ui.locator('.sc-opt').allInnerTexts(); assert.equal(vrows.length, 3, tag + ': three options ' + vrows); assert.ok(vrows.slice(0, 2).every(v => /\$\d+\.\d\d/.test(v)), tag + ': each option shows its own price ' + vrows);
  await ui.locator('[data-sc-var="1"]').click(); await ui.waitForTimeout(150); assert.equal(await calc.locator('[name=weight]').inputValue(), '1.5', tag + ': the 60 cm option uses its own weight 1.1 + 0.4 kg packaging'); const optPrice = (await ui.locator('.sc-opt[aria-pressed=true] b').innerText()).trim(); assert.equal((await ui.locator('[data-calc-out] strong').innerText()).trim(), optPrice, tag + ': the option costs the same as the big number (packaging included)');
  const rowCost = tag.startsWith('admin') ? (await ui.locator('.sc-ours bdi').innerText()).trim() : optPrice; // the shared history keeps our cost, never our fee
  // the finished quote lands in the shared history at the bottom, with who made it and its result
  await ui.waitForFunction(c => [...document.querySelectorAll('.sc-hist li')].some(li => li.innerText.includes(c) && /towel/i.test(li.innerText)), rowCost, { timeout: 8000 });
  const hist = flat(await ui.locator('.sc-shared').innerText()); assert.match(hist, { en: /Calculator history/, he: /היסטוריית המחשבון/, zh: /计算器记录/ }[lang], tag + ': history heading in the page language');
  assert.ok(hist.includes(tag.startsWith('supplier') ? 'Ye' : 'Wooden mouse base') && hist.includes('Wooden mouse base'), tag + ': everyone’s quotes are listed, with names ' + hist.slice(0, 300));
  if (tag.startsWith('supplier')) assert.ok(hist.includes('Admin') && !/7\.77|Client pays/i.test(hist), tag + ': the supplier sees the admin quotes too, and no fee');
  await ui.locator('.sc-shared').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-history.png`) });
  if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': read: no horizontal scroll');
  await ui.locator('[data-sc-rsrc]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-read-1688.png`) });
  await ui.locator('.sc-vars').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-variants.png`) });
  // an image link in the link box searches by photo too
  const s1 = calls.search; await ui.locator('[data-sc-rurl]').fill('https://example-shop.com/p/towel.jpg?w=800'); await ui.locator('[data-sc-read]').click();
  await ui.waitForFunction(n => document.querySelectorAll('.sc-match:not(.sc-skel)').length === n, 3); assert.equal(calls.search, s1 + 1); assert.equal(calls.image, 'url:https://example-shop.com/p/towel.jpg?w=800');
  // a copied photo pasted anywhere on the page (Ctrl+V, nothing focused) searches by photo, with a clear busy card
  const drop = ui.locator('[data-sc-drop]'); assert.ok(await drop.isVisible(), tag + ': photo drop box'); assert.match(await drop.innerText(), DROP[lang], tag + ': drop box says drag, Ctrl+V or upload');
  if (lang === 'en' && w === 1440) { const bb = await drop.boundingBox(), fb = await ui.locator('[data-sc-photo]').boundingBox(); assert.ok(fb.width >= bb.width - 4 && fb.height >= bb.height - 4, tag + ': the file input covers the whole box, so a click or a dropped photo anywhere on it works'); }
  const s2 = calls.search; await ui.locator('[data-sc-rurl]').fill(''); vision.slow = true;
  await ui.evaluate(b64 => { document.activeElement && document.activeElement.blur(); const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, PNG.toString('base64'));
  await ui.waitForSelector('.sc-searching .sc-busy', { timeout: 3000 }); assert.equal(await ui.locator('.sc-searching img').count(), 1, tag + ': the pasted photo is shown while searching'); assert.equal(await ui.locator('.sc-skel').count(), 6, tag + ': empty cards where results come');
  assert.equal(await ui.locator('[data-sc-photo]').isDisabled(), true, tag + ': buttons wait'); assert.ok(flat(await ui.locator('.sc-searching').innerText()).includes(BUSY[lang]), tag + ': busy text in the page language');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-searching.png`) }); vision.slow = false;
  for (let i = 0; i < 80 && calls.search === s2; i++) await ui.waitForTimeout(100);
  assert.equal(calls.search, s2 + 1, tag + ': a pasted screenshot is searched'); assert.match(calls.image, /^b64:\/9j\//); assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), '', tag + ': nothing pasted as text');
  await ui.waitForSelector('.sc-match:not(.sc-skel)');
  if (lang === 'he') assert.match(await ui.locator('[data-sc-matches]').innerText(), /המוצרים הכי דומים/, tag + ': Hebrew results heading');
  assert.equal(await ui.locator('.sc-brand, [data-sc-photoprice]').count(), 0, tag + ': no brand note or photo price for an unbranded photo');
  // the AI comparison busy every time: results still show, with a note and the reason
  vision.busy = 3; await ui.evaluate(b64 => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, PNG.toString('base64'));
  await ui.waitForSelector('[data-sc-why]', { timeout: 15000 }); assert.match(await ui.locator('[data-sc-why]').innerText(), /HTTP 503/, tag + ': failed comparison says why'); assert.ok(await ui.locator('.sc-match:not(.sc-skel)').count() > 0, tag + ': results still shown'); vision.busy = 0;
  assert.match(await ui.locator('[data-sc-matches] .sc-empty').innerText(), { en: /^Sorted by sales on 1688/, he: /^ממוין לפי מכירות ב-1688/, zh: /^按1688销量排序/ }[lang], tag + ': the note in the page language');
  // a branded product: a note that 1688 has copies, and a button that puts the price in the photo into the calculator
  Object.assign(vision, { brand: 'Satechi', price: 528, currency: 'CNY', same: [0], options: ['红樱桃 USB-C', '胡桃木 Lightning'] }); await ui.locator('[data-calc] [name=price]').fill('');
  await ui.evaluate(b64 => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, PNG.toString('base64'));
  await ui.waitForSelector('.sc-brand', { timeout: 15000 }); const bn = flat(await ui.locator('.sc-brand').innerText());
  assert.ok(bn.includes('Satechi') && { en: /look-alike copies/, he: /העתקים דומים/, zh: /仿款/ }[lang].test(bn), tag + ': brand note in the page language: ' + bn);
  assert.equal(await ui.locator('.sc-match.is-same').count(), 0, tag + ': no copy marked the same product');
  const po = flat(await ui.locator('.sc-popts').innerText()); assert.ok(po.includes('红樱桃 USB-C') && po.includes('胡桃木 Lightning') && { en: /Options in your photo \(2\)/, he: /אפשרויות שבתמונה \(2\)/, zh: /图片中的选项 \(2\)/ }[lang].test(po), tag + ': the options in the photo: ' + po);
  const pb = ui.locator('[data-sc-photoprice]'); assert.match(flat(await pb.innerText()), /¥528(\.00)? → /, tag + ': the photo price on the button');
  assert.match(flat(await pb.innerText()), { en: /^Use the price in your photo/, he: /^להשתמש במחיר שבתמונה/, zh: /^使用图片中的价格/ }[lang], tag + ': button in the page language');
  const want = await pb.getAttribute('data-sc-photoprice'); assert.ok(Number(want) > 50 && Number(want) < 100, tag + ': ¥528 in dollars ' + want);
  await ui.locator('[data-sc-matches]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-brand.png`) });
  await pb.click(); assert.equal(await ui.locator('[data-calc] [name=price]').inputValue(), want, tag + ': the photo price goes into the product price');
  if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no sideways scroll with the brand note');
  // a brand but no price in the photo: the note, no price button
  await DB.prepare("DELETE FROM portal_settings WHERE key LIKE 'shipping_reads:%'").run(); // the daily limit, not under test here
  Object.assign(vision, { price: 0, currency: '' }); await ui.evaluate(b64 => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, PNG.toString('base64'));
  await ui.waitForSelector('[data-sc-photoprice]', { state: 'detached', timeout: 15000 }); await ui.waitForSelector('.sc-brand', { timeout: 15000 }); assert.ok((await ui.locator('.sc-brand').innerText()).includes('Satechi'), tag + ': brand note without a price');
  Object.assign(vision, { brand: '', price: 0, currency: '', same: [0], options: [] });
  // no 1688 credits: the link is still read from the page, with a warning in the page language
  const msg = ui.locator('[data-sc-rmsg]'), how = ui.locator('[data-sc-copypage]'), L = o => o[lang], said = re => ui.waitForFunction(([x, f]) => new RegExp(x, f).test(document.querySelector('[data-sc-rmsg]').innerText) && !document.querySelector('[data-sc-read]').disabled, [re.source, re.flags], { timeout: 15000 }).catch(async () => { throw new Error(`${tag}: waited for ${re}, got: ${await msg.innerText()}`); });
  const pasted = (type, data) => ui.evaluate(([k, d]) => { document.activeElement && document.activeElement.blur(); const dt = new DataTransfer(); if (k === 'image') dt.items.add(new File([Uint8Array.from(atob(d), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); else dt.setData('text/plain', d); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [type, data]);
  const LINK = 'https://detail.1688.com/offer/623456789012.html', noOther = async (what) => { if (lang !== 'en') assert.ok(!/[a-z]{4,}/i.test((await ui.locator('[data-sc-rmsg]').innerText() + (await how.count() ? await how.innerText() : '')).replace(/1688|Nexscope|Taobao|Tmall|Ctrl\+[ACV]/g, '')), `${tag}: ${what}: no English left`); };
  calls.status = 402; await ui.locator('[data-sc-rurl]').fill(LINK); await ui.locator('[data-sc-read]').click();
  await said(L({ en: /the real 1688 package weight is missing/, he: /חסר משקל החבילה האמיתי/, zh: /缺少1688的真实包装重量/ })); assert.match(await msg.getAttribute('class'), /sc-next/, tag + ': a warning, not a failure');
  const warn = await msg.innerText(); assert.ok(!/Nexscope/.test(warn), tag + ': no account name'); await noOther('warning');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-no-credits.png`) });
  // 24 Dec 2026 (Erwin): the page can't be read either. The credits are the reason, and three steps to copy the page, which has the real weights.
  calls.noPage = true; await ui.locator('[data-sc-read]').click(); await said(L({ en: /^The 1688 reader is not available right now\.$/, he: /^קורא 1688 לא זמין כרגע\.$/, zh: /^1688读取功能目前不可用。$/ })); calls.noPage = false;
  assert.equal(await how.locator('a').getAttribute('href'), LINK, tag + ': a button to the product page'); assert.ok((await how.locator('a').evaluate(e => e.offsetHeight)) >= (w === 390 ? 40 : 32), tag + ': big enough to tap'); assert.deepEqual(await how.locator('kbd').allInnerTexts(), ['Ctrl+A', 'Ctrl+C', 'Ctrl+V'], tag + ': the three key presses'); await noOther('steps');
  assert.equal(await ui.locator('[data-sc-rtext]').isVisible(), false, tag + ': no extra text box in the way');
  assert.deepEqual(await how.locator('li').evaluateAll(l => l.map(x => x.checkVisibility())), w === 390 ? [true, false, false] : [true, true, true], tag + ': a phone has no Ctrl key, so only the button'); assert.equal(await how.locator('small').isVisible(), true, tag + ': the screenshot tip');
  if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': steps: no sideways scroll');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-copy-steps.png`) });
  // 24 Dec 2026: a bad copy is never silent and never shows a search word as the product. Ctrl+C in the shop's search box copies nothing (or the link is still on the clipboard).
  const bad = L({ en: /^The price and weight are not in this copy\. Click the product name/, he: /^המחיר והמשקל לא נמצאים/, zh: /^复制的内容里没有价格和重量/ }), again = async what => { await said(bad); assert.match(await msg.getAttribute('class'), /sc-next/, `${tag}: ${what}: a next step`); assert.equal(await how.locator('a').getAttribute('href'), LINK, `${tag}: ${what}: the steps are there`); await noOther(what); };
  const g0 = calls.gemini; for (const x of ['', LINK]) { await ui.evaluate(() => { document.querySelector('[data-sc-rmsg]').textContent = ''; }); await pasted('text', x); await again('nothing copied'); } assert.equal(calls.gemini, g0, tag + ': no read is used up');
  await pasted('text', 'Only the top of the page\n' + 'Search\n'.repeat(40)); await ui.waitForFunction(() => !document.querySelector('[data-sc-read]').disabled); await again('half a page'); assert.ok(!/Search word/.test(await ui.locator('[data-calc-out]').innerText()), tag + ': no made-up product name'); assert.equal(await ui.locator('[data-sc-rtext]').isVisible(), false, tag + ': half a page: no extra text box');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-bad-copy.png`) });
  await pasted('text', 'Copied 1688 page\nPackaging Information\nLength 20\nWidth 10\nHeight 5\nVolume 1000\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12));
  await said(L({ en: /^Done\. The weight and the price are filled in\.$/, he: /המשקל והמחיר/, zh: /重量和价格|重量与价格/ })); assert.match(await msg.getAttribute('class'), /\bok\b/, tag + ': no warning, the copied page has the real weight');
  assert.equal(await calc.locator('[name=weight]').inputValue(), '0.685', tag + ': 285 g from the page + 0.4 kg packaging'); assert.equal(await how.count(), 0, tag + ': the steps are gone'); assert.equal(await ui.locator('[data-sc-rurl]').inputValue(), LINK, tag + ': the link stays');
  // 24 Dec 2026: Gemini was busy for the packing question and the price went out too low without a word
  calls.packBusy = true; await pasted('text', 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12)); await said(L({ en: /^The packing weight is missing, so there is no price yet\. Try again in a minute, or type the packed weight\.$/, he: /^משקל האריזה חסר/, zh: /^缺少包装重量/ })); calls.packBusy = false;
  assert.match(await msg.getAttribute('class'), /sc-next/, tag + ': packing missing: a warning'); assert.equal(await calc.locator('[name=weight]').inputValue(), '', tag + ': the "packed weight" box is empty, never the weight without the packing'); await noOther('packing missing');
  const wl = calc.locator('label', { has: ui.locator('[name=weight]') }); assert.match(await wl.innerText(), L({ en: /^Packed weight \(kg\)/, he: /^משקל כולל אריזה/, zh: /^含包装重量/ }), tag + ': the box says what to type'); /* both in one step: the page can still move a little right after a read */ const lineUp = async why => { const y = await calc.evaluate(f => ['weight', 'price'].map(n => f.elements[n].getBoundingClientRect().top)); assert.ok(Math.abs(y[0] - y[1]) < 1, `${tag}: weight and price line up${why} (${y})`); }; await lineUp('');
  // another font (GitHub, some phones) wraps the longer label: the two boxes must still line up
  const label = wl.locator('span').first(); await label.evaluate(x => { x.style.maxWidth = '60px'; }); await lineUp(' when the label takes two lines'); if (w === 390) await calc.locator('.sc-type').screenshot({ path: path.join(out_, `${tag}-label-wraps.png`) }); await label.evaluate(x => { x.style.maxWidth = ''; });
  // Erwin, 24 Dec 2026: "we cant give prices without the packing and weight". No price anywhere, nothing to copy, nothing saved, until the packing is in.
  const out1 = ui.locator('[data-calc-out]'), need = L({ en: /Type the packed weight to see the price\./, he: /הקלידו את המשקל כולל האריזה כדי לראות את המחיר/, zh: /输入含包装的重量，即可看到价格/ }), COPY = '[data-sc-copyclient],[data-sc-copy],[data-sc-copyvars]';
  const noPrice = async (what, why = need) => { const t = await out1.innerText(); assert.ok(why.test(t) && !/\$\s?\d/.test(t), `${tag}: ${what}: no price, only what to do: ${t}`); assert.equal(await ui.locator(COPY).count(), 0, `${tag}: ${what}: nothing to copy`); };
  const noSave = async what => { if (w !== 1440 || lang !== 'en') return; const last = async () => JSON.stringify(await DB.prepare('SELECT id, at, data FROM calc_history ORDER BY id').all()), before = await last(); await ui.waitForTimeout(1800); assert.equal(await last(), before, `${tag}: ${what}: nothing is saved to the history`); };
  await noPrice('packing missing'); await noSave('packing missing');
  await ui.locator('[data-sc-more]').evaluate(d => { d.open = true; }); await ui.locator('[data-sc-compare]').click(); assert.match(await ui.locator('[data-sc-comparebox]').innerText(), need, tag + ': no prices per country either'); assert.equal(await ui.locator('[data-sc-comparebox] .sc-table').count(), 0); await ui.locator('[data-sc-compare]').click();
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-no-packing.png`) });
  // 25 Dec 2026: one press of the arrow in the empty box is 0.01 kg. A weight typed by hand under 0.05 kg gives no price either, and the card says why.
  const kgBox = calc.locator('[name=weight]'), min = L({ en: /The packed weight must be at least 0\.05 kg\./, he: /המשקל כולל האריזה חייב להיות לפחות 0\.05 ק״ג/, zh: /含包装的重量至少要 0\.05 公斤/ }), sides = async v => { for (const n of ['l', 'w', 'h']) await calc.locator(`[name=${n}]`).fill(v); };
  await kgBox.press('ArrowUp'); assert.equal(await kgBox.inputValue(), '0.01', tag + ': one press of the arrow'); await noPrice('0.01 kg from the arrow', min); await noSave('0.01 kg from the arrow');
  await ui.locator('[data-sc-compare]').click(); assert.match(await ui.locator('[data-sc-comparebox]').innerText(), min, tag + ': too light: no prices per country'); assert.equal(await ui.locator('[data-sc-comparebox] .sc-table').count(), 0); await ui.locator('[data-sc-compare]').click();
  await out1.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-too-light.png`) }); await kgBox.fill('0.049'); await noPrice('0.049 kg', min);
  await sides('20'); const big = await out1.innerText(); assert.ok(min.test(big) && !/\+/.test(big), `${tag}: too light with a box size: the shipping estimate only: ${big}`); await sides(''); await noPrice('the size is gone again', min);
  await kgBox.fill('0.05'); assert.match(await out1.innerText(), /\$\d/, tag + ': 0.05 kg gives a price'); assert.ok(!min.test(await out1.innerText()), tag + ': the note is gone');
  await calc.locator('[name=weight]').fill('0.6'); assert.match(await out1.innerText(), /\$\d/, tag + ': the weight typed with the packing gives the price'); assert.equal(await msg.innerText(), '', tag + ': the warning is gone'); assert.ok(await ui.locator(COPY).count() > 0, tag + ': and it can be copied');
  // options with their own listed weight: no price on any of them, and picking one after typing takes the price away again
  Object.assign(calls, { packBusy: true, optWeights: true }); await pasted('text', 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12)); await said(L({ en: /there is no price yet/, he: /עדיין אין מחיר/, zh: /暂时无法给出价格/ })); Object.assign(calls, { packBusy: false, optWeights: false });
  await noPrice('options'); const opts = ui.locator('.sc-opt b'); const noOpts = async what => assert.deepEqual(await opts.allInnerTexts(), ['—', '—', '—'], `${tag}: ${what}: no price on the options`); await noOpts('packing missing'); await kgBox.fill('0.02'); await noPrice('options, typed too light', min); await noOpts('typed too light');
  await calc.locator('[name=weight]').fill('0.6'); assert.match(await out1.innerText(), /\$\d/); assert.deepEqual((await opts.allInnerTexts()).map(x => /\$\d/.test(x)), [false, false, true], tag + ': the typed weight is only for the option without a weight of its own');
  await ui.locator('[data-sc-var="1"]').click(); await noPrice('another option'); assert.equal(await calc.locator('[name=weight]').inputValue(), '', tag + ': another option: the box is empty again'); await said(L({ en: /there is no price yet/, he: /עדיין אין מחיר/, zh: /暂时无法给出价格/ })); await ui.locator('[data-sc-var="2"]').click(); assert.match(await out1.innerText(), /\$\d/, tag + ': the option that uses the typed weight has a price');
  // Gemini says 0 kg extra: that is an answer, so there is a price and no warning. No weight on the page: only the weight is asked.
  calls.extra = 0; await pasted('text', 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12)); await said(L({ en: /^Done\./, he: /המשקל והמחיר/, zh: /重量和价格|重量与价格/ })); assert.equal(await calc.locator('[name=weight]').inputValue(), '0.285'); assert.match(await out1.innerText(), /\$\d/, tag + ': 0 kg packing is an answer'); delete calls.extra;
  // read from its page, a light product has its own weight and the packing: the minimum is only for typing
  Object.assign(calls, { extra: 0.01, light: true }); await pasted('text', 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12)); await said(L({ en: /^Done\./, he: /המשקל והמחיר/, zh: /重量和价格|重量与价格/ })); assert.equal(await kgBox.inputValue(), '0.03'); assert.match(await out1.innerText(), /\$\d/, tag + ': 0.02 kg from the page + 0.01 kg packing has a price'); await kgBox.fill('0.02'); await noPrice('the same product, typed too light', min); delete calls.extra; delete calls.light;
  await pasted('text', 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12)); await said(L({ en: /^Done\./, he: /המשקל והמחיר/, zh: /重量和价格|重量与价格/ })); assert.equal(await calc.locator('[name=weight]').inputValue(), '0.685', tag + ': trying again adds the packing');
  // the same link fails again: this product's numbers stay. Another link fails: they go, so they can't be quoted for the wrong product.
  calls.noPage = true; await ui.locator('[data-sc-read]').click(); await how.waitFor(); assert.equal(await calc.locator('[name=weight]').inputValue(), '0.685', tag + ': the same product keeps its weight');
  // another product's page is pasted and can't be read: the last product goes too
  const PAGE = 'Copied 1688 page\nWeight (g) 285\n' + 'Shipping from Yiwu\n'.repeat(12), nums = async () => [await calc.locator('[name=weight]').inputValue(), await calc.locator('[name=price]').inputValue()];
  await pasted('text', 'Page of another product\n' + 'Shipping from Yiwu\n'.repeat(12)); await ui.waitForFunction(() => document.querySelector('[data-calc] [name=price]').value === '' && !document.querySelector('[data-sc-read]').disabled, null, { timeout: 15000 });
  assert.deepEqual(await nums(), ['', ''], tag + ': a failed paste clears the last product'); assert.ok(!/Copied 1688 page|\$\d/.test(await ui.locator('[data-calc-out]').innerText()), tag + ': no old price on the card after a failed paste');
  // a long text pasted into the order box stays there: it is not read as a product page
  if (tag.startsWith('admin')) assert.equal(await ui.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); return document.querySelector('[data-sc-order]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, PAGE), true, tag + ': the order box keeps its own paste');
  await pasted('text', PAGE); await ui.waitForFunction(() => document.querySelector('[data-calc] [name=weight]').value === '0.685', null, { timeout: 15000 });
  await ui.locator('[data-sc-rurl]').fill(LINK.replace('623456789012', '700000000001')); await ui.locator('[data-sc-read]').click(); await ui.locator('[data-sc-copypage] a[href*="700000000001"]').waitFor(); calls.noPage = false;
  assert.deepEqual([await calc.locator('[name=weight]').inputValue(), await calc.locator('[name=price]').inputValue()], ['', ''], tag + ': the last product is cleared'); const card = await ui.locator('[data-calc-out]').innerText(); assert.ok(!/Copied 1688 page|\$\d/.test(card), tag + ': no old name or price on the card ' + card); assert.equal(await ui.locator('.sc-opt').count(), 0);
  // a photo without 1688 credits: its price and options are used, only the weight is asked
  Object.assign(vision, { price: 499, currency: 'CNY', options: ['红樱桃 USB-C', '胡桃木 Lightning'] }); await pasted('image', PNG.toString('base64'));
  await said(L({ en: /^The price is filled in\. The 1688 reader is not available right now\. No weight found\. Type it below\.$/, he: /המחיר מולא\.[\s\S]*לא נמצא משקל/, zh: /价格已填好。[\s\S]*没有找到重量/ })); await noOther('photo');
  assert.equal(await calc.locator('[name=price]').inputValue(), '69.31', tag + ': ¥499 from the photo in dollars'); assert.equal(await calc.locator('[name=weight]').inputValue(), '', tag + ': no weight is made up');
  const po2 = await ui.locator('.sc-opt').allInnerTexts(); assert.ok(po2.length === 2 && /红樱桃 USB-C/.test(po2[0]), tag + ': the options in the photo ' + po2); assert.equal(await calc.locator('[name=weight]').evaluate(e => e === document.activeElement), true, tag + ': ready to type the weight');
  await ui.locator('[data-sc-readbox]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-photo-no-credits.png`) });
  await calc.locator('[name=weight]').fill('0.5'); await ui.locator('[data-sc-var="1"]').click(); await ui.waitForTimeout(100);
  assert.equal(await calc.locator('[name=price]').inputValue(), '69.31', tag + ': an option without its own price keeps the photo price'); assert.match(await msg.innerText(), L({ en: /no price of its own/, he: /אין כאן מחיר משלה/, zh: /没有单独的价格/ }), tag + ': and says to check it');
  assert.match(await ui.locator('[data-calc-out]').innerText(), /\$\d/, tag + ': a total to quote');
  calls.status = 200; Object.assign(vision, { price: 0, currency: '', options: [] });
}
// a quote saved only in this browser before the shared list existed (once per new browser)
const seedOld = (page, key, q) => page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [key, JSON.stringify([q])]);
const dateRe = { en: /^\d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/, he: /^\d{1,2} \u05D1[\u0590-\u05FF]+\u05F3?, \d\d:\d\d$/, zh: /^\d{1,2}\u6708\d{1,2}\u65E5 \d\d:\d\d$/ };
const earlier = async (ui, tag, lang, result) => {
  const label = { en: 'Earlier quote', he: 'חישוב קודם', zh: '早前的报价' }[lang];
  await ui.waitForFunction(l => (document.querySelector('.sc-shared')?.innerText || '').includes(l), label, { timeout: 8000 });
  const li = flat(await ui.locator('.sc-hist li', { hasText: label }).first().innerText()); assert.ok(result.test(li), `${tag}: an earlier quote from this browser is in the shared list, labelled "${label}" ` + li);
};
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `admin-${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    if (w === 1440) await seedOld(page, 'dl_calc_history_admin', { country: 'GB', category: 'general', weight: '0.5', total: 6.4 });
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=calculator]'); await ui.locator('[data-tab=calculator] >> visible=true').first().click(); await ui.waitForSelector('[data-calc]'); await opened(ui);
    if (w === 1440) await earlier(ui, tag, lang, /0\.5 kg[\s\S]*\$6\.40/);
    await flow(ui, page, tag, lang, w);
    { const d = await ui.locator('.sc-hwho small[dir=auto]').first().innerText(); assert.ok(dateRe[lang].test(d), tag + ': history date in this language ' + d); }
    if (lang === 'he') assert.ok(/הוסיפו תמונה/.test(await ui.locator('[data-sc-drop] b').innerText()), tag + ': Hebrew');
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `supplier-${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    if (w === 1440) await seedOld(page, 'dl_calc_history_supplier', { country: 'US', category: 'general', weight: '0.2', total: 7.8 });
    await page.goto(`${base}/supplier/?lang=${lang}#calculator`); await page.waitForSelector('.sc-sup [data-calc]'); await opened(page);
    if (w === 1440) await earlier(page, tag, lang, /0\.2 kg[\s\S]*\$7\.80/);
    { const d = await page.locator('.sc-hwho small[dir=auto]').first().innerText(); assert.ok(dateRe[lang].test(d), tag + ': history date in this language ' + d); }
    if (lang === 'en' && w === 1440) { await page.reload(); await page.waitForSelector('.sc-sup [data-calc]'); await opened(page); await page.waitForSelector('.sc-hist li'); assert.equal(await page.locator('.sc-hist li', { hasText: 'Earlier quote' }).filter({ hasText: '0.2 kg' }).count(), 1, tag + ': after a reload the earlier quote is not sent again'); }
    await flow(page, page, tag, lang, w);
    if (lang === 'zh') assert.ok(/添加照片/.test(await page.locator('[data-sc-drop] b').innerText()), tag + ': Chinese');
    assert.ok(!/7\.77|Client pays|our fee/i.test(await page.locator('.sc-sup').innerText()), tag + ': no fee on the supplier screen');
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  // no key: no photo button
  delete process.env.NEXSCOPE_API_KEY;
  { const ctx = await session(sup, 1440), page = await ctx.newPage(); await page.goto(`${base}/supplier/?lang=en#calculator`); await page.waitForSelector('.sc-sup [data-calc]'); assert.equal(await page.locator('[data-sc-photo]').count(), 0, 'no key: no photo button'); await ctx.close(); }
  console.log('PASS calc 1688: 1688 links give real price + package weight + box size per option (official weight wins, AI guess never used, no Gemini), falls back to the page reader, photo search (validated, shrunk to JPEG, 20 results, screenshots cut to the product, the same product first with a badge, a second search with the Chinese word from Gemini when none is the same, pasted screenshots, works without Gemini, counted in the 30 a day, no fee for the supplier), screens admin EN/HE + supplier EN/中文 at 1440 + 390');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out_);
