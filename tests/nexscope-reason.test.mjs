// 20 Dec 2026: the calculator said "busy" for every Nexscope failure; the real cause was 0 credits.
// Each failure now gives its true message, is logged once (never the key), and a timeout is tried once more.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hooks } from '../server/listing-reader.mjs';
import { productDetail, photoSearch, NEXSCOPE_MSG } from '../server/nexscope.mjs';

const realFetch = hooks.fetch, realWarn = console.warn;
let logs;
test.beforeEach(() => { process.env.NEXSCOPE_API_KEY = 'nx-secret-not-real'; logs = []; console.warn = (...a) => logs.push(a.map(String).join(' ')); });
test.afterEach(() => { hooks.fetch = realFetch; console.warn = realWarn; delete process.env.NEXSCOPE_API_KEY; });
const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });
const err = async () => (await productDetail('623456789012')).error;
const noKeyLogged = () => assert.ok(!logs.some(l => /nx-secret|Bearer/.test(l)), 'the key is never logged');

test('HTTP 402 and 429 say the reader is out of credits', async () => {
  for (const s of [402, 429]) { hooks.fetch = answer(s, {}); assert.equal(await err(), NEXSCOPE_MSG.credits, `HTTP ${s}`); }
  assert.equal(logs.length, 2); assert.match(logs[0], /nexscope failed: productDetail 402/); noKeyLogged();
});

test("Nexscope's own credit error (code != 0, message about credits) says out of credits", async () => {
  hooks.fetch = answer(200, { code: 4002, msg: 'Insufficient credits' });
  assert.equal(await err(), NEXSCOPE_MSG.credits);
  assert.match(logs[0], /productDetail 200 4002 Insufficient credits/);
  hooks.fetch = answer(200, { code: 1, message: '余额不足' });
  assert.equal(await err(), NEXSCOPE_MSG.credits, 'Chinese balance message');
  noKeyLogged();
});

test('401/403 still say set up wrong; other errors still say busy', async () => {
  for (const s of [401, 403]) { hooks.fetch = answer(s, {}); assert.equal(await err(), NEXSCOPE_MSG.setup, `HTTP ${s}`); }
  hooks.fetch = answer(500, { code: 500, msg: 'internal error' }); assert.equal(await err(), NEXSCOPE_MSG.busy);
  hooks.fetch = answer(200, { code: 7, msg: 'offer not found' }); assert.equal(await err(), NEXSCOPE_MSG.busy);
  hooks.fetch = async () => new Response('not json', { status: 502 }); assert.equal(await err(), NEXSCOPE_MSG.busy);
  hooks.fetch = async () => { throw new TypeError('fetch failed'); }; assert.equal(await err(), NEXSCOPE_MSG.busy);
  assert.equal(logs.length, 6, 'each failure logged once'); assert.match(logs[5], /network error/); noKeyLogged();
});

test('a timeout is tried once more: success the second time, busy after two timeouts', async () => {
  const abort = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
  let n = 0;
  hooks.fetch = async () => { if (++n === 1) throw abort(); return new Response(JSON.stringify({ code: 0, data: { subject: 'Towel bar', skuList: [] } }), { status: 200 }); };
  const r = await productDetail('623456789012');
  assert.equal(r.ok, true); assert.equal(n, 2); assert.equal(logs.length, 1); assert.match(logs[0], /productDetail timeout/);
  n = 0; hooks.fetch = async () => { n++; throw abort(); };
  assert.equal(await err(), NEXSCOPE_MSG.busy); assert.equal(n, 2, 'only one retry');
  noKeyLogged();
});

test('the supplier message names no account; only the admin one says to top up', () => {
  assert.ok(!/Nexscope|account|top up/i.test(NEXSCOPE_MSG.credits));
  assert.ok(NEXSCOPE_MSG.creditsAdmin.startsWith(NEXSCOPE_MSG.credits) && /Top up the Nexscope account/.test(NEXSCOPE_MSG.creditsAdmin));
});

// 24 Dec 2026, live: "13011 Not enough credits" with HTTP 200. The photo search failed and threw away what Gemini had read in the photo.
test('photo without 1688 credits: the price, options and written weight in the photo are kept', async () => {
  process.env.GEMINI_API_KEY = 'gem-not-real';
  const seen = { box_2d: [0, 0, 1000, 1000], keyword: 'x', brand: '', price: 499, currency: 'CNY', options: ['Black', 'White'], title: 'Laptop stand', weight_kg: 0 };
  const run = look => { hooks.fetch = async u => (String(u).includes('nexscope') ? answer(200, { code: 13011, msg: 'x' })() : answer(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(look) }] } }] })()); return photoSearch('iVBORw0KGgo' + 'A'.repeat(401)); }; // starts like a PNG
  const r = await run(seen);
  assert.equal(r.ok, true); assert.deepEqual(r.matches, []); assert.equal(r.warn, NEXSCOPE_MSG.credits, 'code 13011 = no credits');
  assert.deepEqual([r.look.price, r.look.currency, r.look.options, r.look.title, r.look.weight_kg], [499, 'CNY', ['Black', 'White'], 'Laptop stand', undefined], 'no weight written: none given');
  assert.equal((await run({ ...seen, weight_kg: 0.65 })).look.weight_kg, 0.65);
  assert.deepEqual(await run({ ...seen, price: 0 }), { ok: false, error: NEXSCOPE_MSG.credits }, 'nothing useful in the photo: the reason is shown');
  delete process.env.GEMINI_API_KEY;
});
