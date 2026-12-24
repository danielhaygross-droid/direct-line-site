import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hooks, listingUrlError, isKnownListingHost, cleanVariants, fetchListingHtml, pageToText, callGemini, cleanListing, toUsd, listingToFields, FX_DEFAULTS, COPY_BAD } from '../server/listing-reader.mjs';
import { readListing, normalizeOptions, applyOptionsPatch } from '../server/shipping.mjs';

const realFetch = hooks.fetch;
test.afterEach(() => { hooks.fetch = realFetch; });

test('listing reader: any public shop link over https; our server opens only the known listing sites (SSRF guard)', () => {
  for (const ok of ['https://www.aliexpress.com/item/1005001.html', 'https://www.alibaba.com/product-detail/U-Shaped-Memory-Foam-Travel-Neck_1601885093025.html?spm=a2700.x', 'https://m.alibaba.com/product/1601885093025/x.html', 'https://a.aliexpress.com/_abc', 'https://s.click.aliexpress.com/e/_x', 'https://he.aliexpress.com/item/1.html', 'https://item.taobao.com/item.htm?id=1', 'https://detail.tmall.com/item.htm?id=1', 'https://detail.1688.com/offer/1.html', 'https://m.tb.cn/h.abc'])
    assert.equal(listingUrlError(ok), null, ok);
  // 6 Dec 2026: other shops are allowed too (read by the outside page reader, never fetched by our server).
  for (const ok of ['https://www.amazon.com/dp/B0ABC', 'https://www.temu.com/x-g-1.html', 'https://www.etsy.com/listing/1/x', 'https://shop.example.co.uk/products/x', 'https://www.ebay.com/itm/1'])
    { assert.equal(listingUrlError(ok), null, ok); assert.equal(isKnownListingHost(ok), false, ok + ' is not opened by our server'); }
  for (const known of ['https://detail.1688.com/offer/1.html', 'https://www.aliexpress.com/item/1.html', 'https://m.tb.cn/h.abc']) assert.equal(isKnownListingHost(known), true, known);
  for (const bad of ['http://www.aliexpress.com/item/1.html', 'https://foo.internal/x', 'https://printer.local/', 'https://intranet/x', 'https://a.b.localhost/', 'https://127.0.0.1/', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/', 'https://localhost/', 'https://10.0.0.1/', 'https://www.aliexpress.com:8443/x', 'https://user:pw@www.aliexpress.com/', 'ftp://www.aliexpress.com/', 'not a url', '', 'https://0x7f000001/', 'https://2130706433/', 'https://under_score.com/'])
    assert.ok(listingUrlError(bad), 'refused: ' + bad);
});

test('listing reader: redirects are re-checked on every hop and capped at 3', async () => {
  const seen = [];
  hooks.fetch = async u => { seen.push(u); return new Response(null, { status: 302, headers: { location: 'https://evil.com/x' } }); };
  assert.equal(await fetchListingHtml('https://a.aliexpress.com/_abc'), null);
  assert.deepEqual(seen, ['https://a.aliexpress.com/_abc'], 'never requests the off-list host');
  let n = 0; hooks.fetch = async () => { n++; return new Response(null, { status: 302, headers: { location: 'https://a.aliexpress.com/_loop' } }); };
  assert.equal(await fetchListingHtml('https://a.aliexpress.com/_abc'), null); assert.equal(n, 4, '1 request + 3 redirects');
  hooks.fetch = async () => new Response('<html>' + 'x'.repeat(300) + '</html>', { status: 200 });
  assert.match(await fetchListingHtml('https://www.aliexpress.com/item/1.html'), /^<html>/);
});

test('listing reader: page → text keeps embedded price data and drops scripts / styles', () => {
  const html = '<html><head><title>Pillow</title><style>.a{color:red}</style></head><body><script>var x = 1;</script><script>window.runParams = {"data":{"priceModule":{"price":"497.50"},"specsModule":{"props":[{"attrName":"Size","attrValue":"27x27x14cm"}]}}};</script><p>Memory cotton</p></body></html>';
  const t = pageToText(html);
  assert.match(t, /priceModule/); assert.match(t, /Memory cotton/); assert.ok(!/color:red/.test(t) && !/var x = 1/.test(t));
  assert.ok(pageToText('<p>' + 'a '.repeat(40000) + '</p>').length <= 30000);
});

test('listing reader: Gemini JSON → clean fields (mocked fetch, key only in the header)', async () => {
  let seen;
  hooks.fetch = async (url, o) => {
    seen = { url, o };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Memory cotton pillow', price: 497.5, currency: 'PHP', productSizeCm: [27, 27, 14], productWeightKg: null, packageSizeCm: null, packageWeightKg: null, material: 'light', packing: 'squeezed', productType: 'general', notes: '' }) }] } }] }), { status: 200 });
  };
  const r = await callGemini('Product size: 27x27x14cm', 'test-key-123');
  assert.equal(r.ok, true);
  assert.match(seen.url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(seen.o.headers['x-goog-api-key'], 'test-key-123'); assert.ok(!seen.url.includes('test-key-123'));
  const body = JSON.parse(seen.o.body);
  assert.equal(body.generationConfig.temperature, 0); assert.equal(body.generationConfig.responseMimeType, 'application/json'); assert.ok(body.generationConfig.responseSchema.properties.packageSizeCm);
  const f = listingToFields(r.listing, FX_DEFAULTS);
  assert.deepEqual(f.size, { cm: [27, 27, 14], of: 'product' }); assert.equal(f.weight, null, 'weight stays empty when not written');
  assert.equal(f.material, 'light'); assert.equal(f.packing, 'soft'); assert.equal(f.price.usd, 8.62);
});

test('listing reader: package data wins over product data; values are clamped', () => {
  const l = cleanListing({ title: 't', price: 10, currency: 'USD', productSizeCm: [10, 10, 10], productWeightKg: 0.2, packageSizeCm: [12, 12, 12], packageWeightKg: 0.3, material: 'wood', packing: 'x', productType: 'weird', notes: 'n' });
  assert.equal(l.material, 'unknown'); assert.equal(l.packing, 'unknown'); assert.equal(l.productType, 'general');
  const f = listingToFields(l, FX_DEFAULTS); assert.deepEqual(f.size, { cm: [12, 12, 12], of: 'package' }); assert.deepEqual(f.weight, { kg: 0.3, of: 'package' }); assert.equal(f.material, '');
  const c = cleanListing({ title: 't', price: -5, currency: 'EUR', productSizeCm: [0, 5, 5], productWeightKg: 5000, packageSizeCm: [1, 2], packageWeightKg: 'abc' });
  assert.equal(c.price, null); assert.equal(c.currency, 'EUR', 'euro is known now'); assert.equal(cleanListing({ currency: 'XYZ' }).currency, 'other'); assert.equal(c.productSizeCm, null); assert.equal(c.productWeightKg, null); assert.equal(c.packageSizeCm, null); assert.equal(c.packageWeightKg, null);
  assert.equal(cleanListing(null), null); assert.equal(cleanListing([1]), null);
});

hooks.wait = async () => {}; // no real waiting between tries
// 24 Dec 2026: Google answered 503 once and Erwin's pasted text failed at the first try.
test('listing reader: a busy or broken Gemini answer is tried again, then on the backup model', async () => {
  const good = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"title":"Stand","price":499,"currency":"CNY"}' }] } }] }));
  const run = async answers => { const models = []; hooks.fetch = async u => { models.push(u.split('/models/')[1].split(':')[0]); const a = answers.shift(); if (a instanceof Error) throw a; return a; }; return { r: await callGemini('x', 'k'), models }; };
  const busy = () => new Response('{"error":{"message":"overloaded"}}', { status: 503 }), M = 'gemini-3.5-flash-lite', B = 'gemini-flash-latest';
  for (const [name, answers, models] of [
    ['busy once', [busy(), good()], [M, M]], ['busy twice', [busy(), busy(), good()], [M, M, B]],
    ['timeout', [Object.assign(new Error('x'), { name: 'AbortError' }), good()], [M, B]], ['network error', [new TypeError('fetch failed'), good()], [M, B]],
    ['broken answer', [new Response('{"candidates":[]}'), good()], [M, B]], ['model gone', [new Response('{}', { status: 404 }), good()], [M, B]],
  ]) { const x = await run(answers); assert.equal(x.r.listing?.price, 499, name); assert.deepEqual(x.models, models, name); }
  const bad = await run([new Response('{}', { status: 403 })]); assert.equal(bad.r.ok, false); assert.deepEqual(bad.models, [M], 'a wrong key is not tried again');
  const down = await run([busy(), busy(), busy()]); assert.match(down.r.error, /busy/); assert.equal(down.models.length, 3, 'then it stops');
});

test('listing reader: Gemini 429 / errors / bad JSON give friendly messages', async () => {
  hooks.fetch = async () => new Response('{}', { status: 429 });
  assert.match((await callGemini('x', 'k')).error, /free limit/);
  hooks.fetch = async () => new Response('{}', { status: 403 });
  assert.match((await callGemini('x', 'k')).error, /not set up correctly/, 'a wrong key / model is not "busy"');
  hooks.fetch = async () => new Response('{}', { status: 500 });
  assert.match((await callGemini('x', 'k')).error, /busy/);
  hooks.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), { status: 200 });
  assert.match((await callGemini('x', 'k')).error, /could not be understood/);
  hooks.fetch = async () => { throw new Error('network'); };
  assert.equal((await callGemini('x', 'k')).ok, false);
});

test('listing reader: currency conversion to USD', () => {
  assert.deepEqual(toUsd(497.5, 'PHP', { PHP: 0.01733 }), { usd: 8.62, rate: 0.01733 });
  assert.deepEqual(toUsd(100, 'CNY', { CNY: 0.14 }), { usd: 14, rate: 0.14 });
  assert.deepEqual(toUsd(10, 'USD', {}), { usd: 10, rate: 1 });
  assert.equal(toUsd(10, 'other', FX_DEFAULTS), null); assert.equal(toUsd(null, 'USD', FX_DEFAULTS), null); assert.equal(toUsd(10, 'PHP', { PHP: 0 }), null);
});

test('listing reader: currency rates live in the options and are validated', () => {
  const cur = normalizeOptions({});
  assert.deepEqual(cur.fx, FX_DEFAULTS); assert.equal(cur.fxAuto, true);
  assert.deepEqual(normalizeOptions({ fx: { CNY: 'x', PHP: 0.02, ILS: -1 } }).fx, { ...FX_DEFAULTS, PHP: 0.02 }, 'bad rates fall back; new currencies get their default');
  const r = applyOptionsPatch(cur, { fx: { PHP: 0.02 } }, false); assert.deepEqual(r.notes, ['Currency rate PHP 0.01733 → 0.02']); assert.equal(r.next.fx.CNY, FX_DEFAULTS.CNY);
  for (const bad of [{ fx: { PHP: 0 } }, { fx: { CNY: 101 } }, { fx: 'x' }, { fxAuto: 'yes' }]) assert.equal(typeof applyOptionsPatch(cur, bad, true), 'string', JSON.stringify(bad));
});

test('listing reader: no key → a clear error, nothing is fetched', async () => {
  const keep = process.env.GEMINI_API_KEY; delete process.env.GEMINI_API_KEY;
  let called = false; hooks.fetch = async () => { called = true; return new Response('{}'); };
  try {
    const r = await readListing(null, { text: 'Product size: 27x27x14cm' }, { admin: true, by: 'x' });
    assert.deepEqual(r, { ok: false, error: 'The listing reader is not set up yet (GEMINI_API_KEY missing in Vercel).' }); assert.equal(called, false);
    assert.equal((await callGemini('x', '')).ok, false);
    assert.equal((await readListing(null, {}, { admin: true, by: 'x' })).ok, false);
  } finally { if (keep !== undefined) process.env.GEMINI_API_KEY = keep; }
});

test('the free page reader: blocked known sites and every other public shop, never private hosts', async () => {
  const { fetchListingViaReader, READER_BASE } = await import('../server/listing-reader.mjs');
  const old = hooks.fetch, seen = [];
  try {
    hooks.fetch = async (u) => { seen.push(u); return new Response('Packaging and delivery Single package size 30X30X10 cm Single gross weight 0.5 kg '.repeat(10)); };
    const t = await fetchListingViaReader('https://www.alibaba.com/product-detail/x_1601427042464.html');
    assert.match(t, /Single gross weight 0\.5 kg/); assert.equal(seen[0], READER_BASE + 'https://www.alibaba.com/product-detail/x_1601427042464.html');
    assert.equal(await fetchListingViaReader('https://foo.internal/x'), null); assert.equal(seen.length, 1, 'not called for private hosts');
    assert.match(await fetchListingViaReader('https://www.amazon.com/dp/B0ABC'), /Single gross/, 'other shops are read through the page reader'); assert.equal(seen[1], READER_BASE + 'https://www.amazon.com/dp/B0ABC');
    hooks.fetch = async () => new Response('Page under maintenance. We are working hard to fix this problem.');
    assert.equal(await fetchListingViaReader('https://www.aliexpress.com/item/1.html'), null, 'a block page is not read');
  } finally { hooks.fetch = old; }
});

test('a package size from the listing is the parcel: packing is rigid (no second squeeze)', async () => {
  const { listingToFields } = await import('../server/listing-reader.mjs');
  const f = listingToFields({ title: 'Pillow', notes: '', price: 3.7, currency: 'USD', productSizeCm: [30, 30, 10], productWeightKg: null, packageSizeCm: [35, 12, 12], packageWeightKg: 0.4, material: 'light', packing: 'squeezed', productType: 'general' }, {});
  assert.deepEqual(f.size, { cm: [35, 12, 12], of: 'package' }); assert.equal(f.weight.kg, 0.4); assert.equal(f.packing, 'rigid');
  assert.equal(listingToFields({ title: 'P', notes: '', price: null, currency: 'USD', productSizeCm: [27, 27, 14], productWeightKg: null, packageSizeCm: null, packageWeightKg: null, material: 'light', packing: 'squeezed', productType: 'general' }, {}).packing, 'soft');
});

test('1688 share links lead to the real product page', async () => {
  const { shareLinkTarget } = await import('../server/listing-reader.mjs');
  const app = 'wireless1688://ma.m.1688.com/offer?id=762160719699.html?share_token=x&amp;rpg-cnt=share.offerDetail&amp;offerId=762160719699&amp;__zhi_token=1';
  assert.equal(shareLinkTarget(app), 'https://detail.1688.com/offer/762160719699.html');
  assert.equal(shareLinkTarget('<html>a normal page offerId=123456789</html>'), null, 'only app share pages');
  assert.equal(shareLinkTarget(null), null);
});

test('variants: every named option with its own price, in dollars', () => {
  assert.deepEqual(cleanVariants([{ name: ' 30 min ', price: 58 }, { name: '60 min', price: '81', weightKg: 0.9, sizeCm: [14, 14, 30] }, { name: '30 MIN', price: 1 }, { name: '', price: 3 }, { name: 'Bad', price: -2, weightKg: 500 }]),
    [{ name: '30 min', price: 58, sizeCm: null, weightKg: null }, { name: '60 min', price: 81, sizeCm: [14, 14, 30], weightKg: 0.9 }, { name: 'Bad', price: null, sizeCm: null, weightKg: null }]);
  assert.deepEqual(cleanVariants([{ name: 'Only one', price: 5 }]), [], 'one option is not a choice');
  assert.equal(cleanVariants(Array.from({ length: 50 }, (_, i) => ({ name: 'v' + i, price: i + 1 }))).length, 30, 'at most 30');
  const l = cleanListing({ title: 'Hourglass', price: 58, currency: 'CNY', variants: [{ name: '30 min', price: 58 }, { name: '60 min', price: 81, weightKg: 0.9 }] });
  const f = listingToFields(l, { ...FX_DEFAULTS, CNY: 0.14 });
  assert.deepEqual(f.variants, [{ name: '30 min', original: 58, usd: 8.12, sizeCm: null, weightKg: null }, { name: '60 min', original: 81, usd: 11.34, sizeCm: null, weightKg: 0.9 }]);
  assert.deepEqual(listingToFields(cleanListing({ title: 'x', price: 1, currency: 'USD' }), FX_DEFAULTS).variants, []);
});

// Erwin, 14 Dec 2026: a Taobao link copied with its tracking codes "could not be read". This is his link (cut at 600 characters
// by the old box, as he pasted it).
const ERWIN_TAOBAO = 'https://item.taobao.com/item.htm?ali_trackid=2%3Amm_26632943_457000242_108858100157%2Cas1885d419d2383437db14cb9fa1fe8b879%3A1797237187071_556545474_0&bxsign=tbkM4ZUEuRjufaYseKyH8D8xbYLam2bMDTjp_jlREcbhy23ymBgYNB5R0Sb7IR94VL14NKGn9kNfwBlv_3cFAWK0hTN2wpHPU7QGUqCRTOfCQGw2OXk7r2PaoT_eFxEdZ96UYYo_nI8fb8lk27oKqPFIvDIVSeWR9-BqK7FENj-VJOPfTRbutZI7MHODEku-Npp&id=695187295066&pvid=bcf16598-e8f0-4612-8c51-092fd53fc340&relationId=2719376805&rid=2719376805&scm=1007.15348.109552.0_117761_bcf16598-e8f0-4612-8c51-092fd53fc340&skuId=5105868151540&spm=undefined.topbrand_item&unid=as1885d419d2383437db14cb9fa1fe8';

test('any pasted link is cut to the product part (Erwin, 17 Dec 2026)', async () => {
  const { productUrl } = await import('../server/listing-reader.mjs');
  const cases = [
    [ERWIN_TAOBAO, 'https://item.taobao.com/item.htm?id=695187295066&skuId=5105868151540'],
    ['【淘宝】https://item.taobao.com/item.htm?id=612345678901&spm=a1z0d 「Tablet stand」点击链接直接打开', 'https://item.taobao.com/item.htm?id=612345678901'],
    ['https://m.tb.cn/h.5abc?tk=xyz', 'https://m.tb.cn/h.5abc?tk=xyz'],
    ['https://www.amazon.com/Tablet-Stand-Adjustable/dp/b08abc1234/ref=sr_1_3?crid=2X&keywords=stand&qid=1&sr=8-3&th=1', 'https://www.amazon.com/dp/B08ABC1234'],
    ['https://www.amazon.co.uk/gp/product/B08ABC1234?psc=1', 'https://www.amazon.co.uk/dp/B08ABC1234'],
    ['https://he.aliexpress.com/item/1005006123456789.html?spm=a2g0o.productlist&algo_pvid=abc&pdp_npi=4', 'https://he.aliexpress.com/item/1005006123456789.html'],
    ['https://www.etsy.com/il-en/listing/1234567890/wooden-hourglass?ga_order=most_relevant&ref=sr_gallery-1-3&click_key=abc', 'https://www.etsy.com/listing/1234567890'],
    ['https://www.ebay.com/itm/Stand-for-iPad/123456789012?hash=item1&_trkparms=x', 'https://www.ebay.com/itm/123456789012'],
    ['https://m.1688.com/offer/800612116311.html?spm=a26352&sk=consign', 'https://detail.1688.com/offer/800612116311.html'],
    ['https://shop.example-store.com/products/desk-lamp?variant=4455667788&utm_source=fb&fbclid=AbC&_pos=1&_sid=9&srsltid=x#reviews', 'https://shop.example-store.com/products/desk-lamp?variant=4455667788'],
    ['www.temu.com/goods.html?goods_id=601099512345678&_x_ads_channel=x&refer_page_name=home', 'https://www.temu.com/goods.html?goods_id=601099512345678'],
    ['http://item.taobao.com/item.htm?id=612345678901', 'https://item.taobao.com/item.htm?id=612345678901'],
  ];
  for (const [raw, want] of cases) { assert.equal(productUrl(raw), want, raw.slice(0, 60)); assert.equal(listingUrlError(productUrl(raw)), null); }
  // Not a usable link: returned as typed, so the usual "paste a full link" message still explains it.
  for (const bad of ['', 'hello', 'https://localhost/x', 'https://10.0.0.1/item']) assert.equal(productUrl(bad), bad.trim());
  assert.ok(listingUrlError(productUrl('https://localhost/x')));
});

test('Taobao / Tmall links: only the item id and the chosen option are kept', async () => {
  const { taobaoItemUrl, taobaoShareTarget, isTaobaoLoginText } = await import('../server/listing-reader.mjs');
  assert.equal(listingUrlError(ERWIN_TAOBAO), null);
  assert.equal(taobaoItemUrl(ERWIN_TAOBAO), 'https://item.taobao.com/item.htm?id=695187295066&skuId=5105868151540');
  assert.equal(taobaoItemUrl('https://detail.tmall.com/item.htm?spm=a1z10&id=612345678901&sku_properties=1'), 'https://detail.tmall.com/item.htm?id=612345678901');
  assert.equal(taobaoItemUrl('https://a.m.taobao.com/i612345678901.htm?sid=x'), 'https://item.taobao.com/item.htm?id=612345678901');
  assert.equal(taobaoItemUrl('https://h5.m.taobao.com/awp/core/detail.htm?id=612345678901'), 'https://item.taobao.com/item.htm?id=612345678901');
  for (const no of ['https://www.aliexpress.com/item/1005001.html', 'https://shop123.taobao.com/', 'https://item.taobao.com/item.htm?id=abc', 'https://item.taobao.com.evil.com/item.htm?id=612345678901', 'http://item.taobao.com/item.htm?id=612345678901'])
    assert.equal(taobaoItemUrl(no), null, no);
  // Taobao app share link page (m.tb.cn): the item link sits in its script.
  assert.equal(taobaoShareTarget('<script>var url = \'https://a.m.taobao.com/i695187295066.htm?price=1&amp;sourceType=item\';</script>'), 'https://item.taobao.com/item.htm?id=695187295066');
  assert.equal(taobaoShareTarget('<html>nothing here</html>'), null);
  assert.equal(isTaobaoLoginText('Taobao login 密码登录 短信登录 forgot password'), true);
  assert.equal(isTaobaoLoginText('亲，请登录 免费注册 ... 价格 ¥39.90 月销 200 尺寸 30x20cm'), false, 'an item page with the login link in its top bar is still read');
});

const fakeDb = () => ({ prepare: sql => ({ bind: () => ({ first: async () => (/^INSERT/.test(sql) ? { value: '1' } : null), run: async () => ({}) }) }) });
const GEMINI_OK = { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Lighter', price: 39.9, currency: 'CNY', productSizeCm: null, productWeightKg: 0.12, packageSizeCm: null, packageWeightKg: null, variants: [], material: 'heavy', packing: 'rigid', productType: 'general', notes: '' }) }] } }] };

test('readListing: Erwin\'s Taobao link is read from the clean item link, the long codes never leave our server', async () => {
  const keep = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = 'test-key';
  const seen = [];
  hooks.fetch = async u => {
    u = String(u); seen.push(u);
    if (u.startsWith('https://item.taobao.com/')) return new Response('<html><title>商品</title><body>' + '月销 200 价格 ¥39.90 重量 120g '.repeat(20) + '</body></html>');
    if (u.includes('generativelanguage')) return new Response(JSON.stringify(GEMINI_OK));
    return new Response('nope', { status: 500 });
  };
  try {
    const r = await readListing(fakeDb(), { url: ERWIN_TAOBAO }, { admin: true, by: 'x' });
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.link, 'https://item.taobao.com/item.htm?id=695187295066&skuId=5105868151540');
    assert.equal(seen[0], r.link, 'our server opens the clean link'); assert.ok(!seen.some(u => /bxsign|ali_trackid/.test(u)), 'tracking codes are never sent');
    assert.equal(r.fields.weight.kg, 0.12);
  } finally { if (keep !== undefined) process.env.GEMINI_API_KEY = keep; else delete process.env.GEMINI_API_KEY; }
});

// The outside page reader only ever gets Taobao's login page too, after 7 to 20 seconds, so it is not asked (24 Dec 2026).
test('readListing: Taobao behind its login → a clear message at once, the outside page reader is not asked', async () => {
  const keep = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = 'test-key';
  const { READER_BASE, TAOBAO_LOGIN_ERR } = await import('../server/listing-reader.mjs');
  const login = '<html><title>淘宝网 - 登录</title><body>' + '密码登录 短信登录 扫码登录 忘记密码 免费注册 '.repeat(30) + '</body></html>';
  const seen = [];
  hooks.fetch = async u => {
    u = String(u); seen.push(u);
    if (u.startsWith('https://item.taobao.com/')) return new Response(null, { status: 302, headers: { location: 'https://login.taobao.com/member/login.jhtml?redirectURL=x' } });
    if (u.startsWith('https://login.taobao.com/')) return new Response(login);
    if (u.includes('generativelanguage')) return new Response(JSON.stringify(GEMINI_OK));
    return new Response('nope', { status: 500 });
  };
  try {
    const r = await readListing(fakeDb(), { url: ERWIN_TAOBAO }, { admin: true, by: 'x' });
    assert.deepEqual(r, { ok: false, needText: true, link: 'https://item.taobao.com/item.htm?id=695187295066&skuId=5105868151540', error: TAOBAO_LOGIN_ERR });
    assert.ok(!seen.some(u => u.startsWith(READER_BASE)), 'not asked: ' + seen);
    // other shops still go through the page reader
    hooks.fetch = async u => { seen.push(String(u)); return new Response('', { status: 500 }); };
    assert.equal((await readListing(fakeDb(), { url: 'https://www.aliexpress.com/item/1.html' }, { admin: true, by: 'x' })).error, 'The page could not be read from the link.');
    assert.ok(seen.some(u => u.startsWith(READER_BASE)), 'other shops: asked');
  } finally { if (keep !== undefined) process.env.GEMINI_API_KEY = keep; else delete process.env.GEMINI_API_KEY; }
});

// 24 Dec 2026: only the top of a 1688 page was copied, and a search word came back as the product.
test('a pasted page with no price, weight, size or options is called a bad copy', async () => {
  const keep = process.env.GEMINI_API_KEY, keepFetch = hooks.fetch; process.env.GEMINI_API_KEY = 'test-only';
  const read = async l => { hooks.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(l) }] } }] })); return readListing(fakeDb(), { text: 'x' }, { admin: true, by: 'x' }); };
  try {
    const r = await read({ title: 'Search word' }); assert.deepEqual([r.ok, r.needText, r.error], [false, true, COPY_BAD]);
    assert.ok(readFileSync(new URL('../dist/p/ship-calc.js', import.meta.url), 'utf8').includes(COPY_BAD), 'the calculator says the same words');
    for (const l of [{ price: 10, currency: 'CNY' }, { productWeightKg: 0.2 }, { productSizeCm: [10, 5, 2] }]) assert.equal((await read({ title: 'Lighter', ...l })).ok, true, JSON.stringify(l));
  } finally { hooks.fetch = keepFetch; if (keep === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = keep; }
});
