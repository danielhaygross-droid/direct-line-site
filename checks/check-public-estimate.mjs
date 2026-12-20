// Public website price estimate (20 Dec 2026): POST /api/public/estimate answers only { ok, low, high } (product + shipping
// + our fee, never split), only to direct-line-supply.com, with 5 checks per visitor and 100 per day for the whole site.
// Nexscope and the currency rates are stubbed: no real network, no API credit.
//   node checks/check-public-estimate.mjs   (run from the repo root)
import assert from 'node:assert/strict';
import { DB, env } from './lib.mjs';
import { route } from '../api/index.mjs';
import { hooks } from '../server/listing-reader.mjs';
import { PER_VISITOR, PER_DAY, PREFIX } from '../server/public-estimate.mjs';

delete process.env.GEMINI_API_KEY; process.env.NEXSCOPE_API_KEY = 'nx-test-not-real';
const reply = data => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
// One option, ¥73 (= $10.14 at 7.2 per dollar), 1 kg package, no size.
const DETAIL = { offerId: '523456789012', subject: '木底座', skuList: [], saleInfo: { priceRanges: [{ startQuantity: 1, price: '73.00' }] }, shippingInfo: { weight: 1 } };
let paid = 0;
hooks.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.startsWith('https://open.er-api.com/')) return reply({ result: 'success', rates: { CNY: 7.2, PHP: 57.7, ILS: 3.2 } });
  if (u.startsWith('https://api.nexscope.ai/alibaba1688/')) {
    paid++;
    if (u.endsWith('/productDetail')) return reply({ code: 0, data: DETAIL });
    if (u.endsWith('/imageSearch')) return reply({ code: 0, data: { products: [{ offerId: '523456789012', title: 'Wooden base', price: '73', imageUrl: '' }] } });
  }
  throw new Error('unexpected fetch ' + u);
};

const SITE = 'https://direct-line-supply.com', LINK = 'https://detail.1688.com/offer/523456789012.html';
const ask = async (body, { origin = SITE, ip = '203.0.113.7', method = 'POST' } = {}) => {
  const r = await route(new Request('http://localhost/api/public/estimate', { method, headers: { origin, 'x-real-ip': ip, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), { db: DB, env });
  const text = method === 'OPTIONS' ? '' : await r.text();
  return { status: r.status, text, data: text ? JSON.parse(text) : null, headers: r.headers };
};
const clean = r => {
  assert.deepEqual(Object.keys(r.data).sort(), ['high', 'low', 'ok'], 'only the final range goes out: ' + r.text);
  assert.ok(!/1688|nexscope|taobao|fee|commission|offer|supplier/i.test(r.text), 'no source, fee or split in the answer: ' + r.text);
};

// Preflight + origin: only the website may ask.
{ const p = await ask(null, { method: 'OPTIONS' }); assert.equal(p.status, 204); assert.equal(p.headers.get('access-control-allow-origin'), SITE);
  const other = await ask({ url: LINK, country: 'US' }, { origin: 'https://evil.example' }); assert.equal(other.status, 403); assert.equal(other.headers.get('access-control-allow-origin'), null); }

// Bad input is refused before anything is counted.
assert.equal((await ask({ url: LINK, country: 'AT' })).status, 400, 'estimated-rate countries are not on the public site');
assert.equal((await ask({ country: 'US' })).status, 400, 'a link or a photo is needed');
assert.equal(paid, 0, 'nothing paid for refused input');

// The price: product $10.14 + US shipping (1 kg x rate + $4 registration) + our fee ($2 default), whole dollars down / up.
const perKg = Date.now() < Date.UTC(2027, 0, 1) ? 19 : 18; // Q4 peak +$1/kg until 1 Jan 2027
const want = 10.14 + perKg + 4 + 2;
{ const r = await ask({ url: LINK, country: 'US' }); assert.equal(r.status, 200, r.text); clean(r);
  assert.equal(r.data.low, Math.floor(want)); assert.equal(r.data.high, Math.ceil(want)); }
// EU destination adds the EU tax ($4) and uses its own rate (Germany general 10 + peak).
{ const r = await ask({ url: LINK, country: 'DE' }, { ip: '203.0.113.8' }); clean(r);
  const de = 10.14 + (perKg - 8) + 4 + 4 + 2; assert.equal(r.data.low, Math.floor(de)); assert.equal(r.data.high, Math.ceil(de)); }
// A photo: the best match is read and priced the same way.
{ const r = await ask({ image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', country: 'US' }, { ip: '203.0.113.9' });
  assert.equal(r.status, 200, r.text); clean(r); assert.equal(r.data.low, Math.floor(want)); }

// Limits: 5 per visitor per day (the 6th is refused and costs nothing), then another visitor still gets one.
{ for (let i = 1; i < PER_VISITOR; i++) assert.equal((await ask({ url: LINK, country: 'US' })).status, 200, 'check ' + (i + 1));
  const day = new Date().toISOString().slice(0, 10), siteCount = async () => Number((await DB.prepare('SELECT value FROM portal_settings WHERE key = ?').bind(`${PREFIX}${day}:all`).first())?.value);
  const before = paid, site = await siteCount();
  for (let i = 0; i < 3; i++) { const r = await ask({ url: LINK, country: 'US' }); assert.equal(r.status, 429); assert.deepEqual(r.data, { ok: false, error: 'limit' }); }
  assert.equal(paid, before, 'a refused check costs nothing');
  assert.equal(await siteCount(), site, "a visitor over their own limit doesn't use up the site's checks (update-tester 20 Dec)");
  assert.equal((await ask({ url: LINK, country: 'UK' }, { ip: '198.51.100.4' })).status, 200, 'another visitor is not blocked'); }
// Whole site: 100 a day, then everyone waits for tomorrow.
{ const day = new Date().toISOString().slice(0, 10);
  await DB.prepare("UPDATE portal_settings SET value = ? WHERE key = ?").bind(String(PER_DAY), `${PREFIX}${day}:all`).run();
  const r = await ask({ url: LINK, country: 'US' }, { ip: '198.51.100.99' }); assert.equal(r.status, 429); assert.deepEqual(r.data, { ok: false, error: 'busy' });
  const left = await DB.prepare('SELECT key, value FROM portal_settings WHERE key LIKE ? AND key NOT LIKE ?').bind(`${PREFIX}${day}:%`, '%:all').all();
  assert.ok((left.results || []).some(x => x.value === '0'), 'a site refusal gives the visitor their check back');
  const keys = ((await DB.prepare('SELECT key FROM portal_settings WHERE key LIKE ?').bind(PREFIX + '%').all()).results || []).map(x => x.key);
  assert.ok(keys.every(k => !k.includes('203.0.113') && !k.includes('198.51.100')), 'visitor IPs are stored hashed, never as typed'); }

console.log('check-public-estimate: PASS');
