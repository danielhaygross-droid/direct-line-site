import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { estimateRange, COUNTRIES, cropJpeg } from '../server/public-estimate.mjs';
import { SHIPPING_RATES } from '../server/shipping.mjs';

const pricing = { rates: SHIPPING_RATES, options: { registration: 4, euTax: 4, divisorEffective: 6000, densityMedium: 0.2 }, fee: 2 };

test('public estimate: only the 10 sheet countries', () => {
  assert.deepEqual(COUNTRIES, ['US', 'UK', 'CA', 'AU', 'DE', 'IT', 'FR', 'ES', 'NL', 'IL']);
});

test('public estimate: range covers every option, product + shipping + fee', () => {
  // US general 18/kg: $5 + 0.5 kg -> 5 + 9 + 4 + 2 = 20; $12 + 2 kg -> 12 + 36 + 4 + 2 = 54
  const f = { category: 'general', variants: [{ usd: 5, weightKg: 0.5 }, { usd: 12, weightKg: 2 }], weight: null, size: null, price: { usd: 5 } };
  assert.deepEqual(estimateRange(f, pricing, 'US'), { low: 20, high: 54 });
});

test('public estimate: a weight guessed from the size widens the range (75%-125%)', () => {
  // 10x10x10 cm medium -> 0.2 kg guessed: 0.15 .. 0.25 kg at 18/kg
  const f = { category: 'general', variants: [], weight: null, size: { cm: [10, 10, 10], of: 'product' }, material: 'medium', packing: 'rigid', price: { usd: 3 } };
  assert.deepEqual(estimateRange(f, pricing, 'US'), { low: Math.floor(3 + 0.15 * 18 + 4 + 2), high: Math.ceil(3 + 0.25 * 18 + 4 + 2) });
});

test('public estimate: no price or no weight -> no estimate', () => {
  assert.equal(estimateRange({ category: 'general', variants: [], weight: { kg: 1 }, price: null }, pricing, 'US'), null);
  assert.equal(estimateRange({ category: 'general', variants: [], weight: null, size: null, price: { usd: 3 } }, pricing, 'US'), null);
});

test('public estimate: a screenshot is cut to the box on the server', () => {
  const w = 200, h = 100, data = Buffer.alloc(w * h * 4, 255);
  const src = 'data:image/jpeg;base64,' + jpeg.encode({ data, width: w, height: h }, 90).data.toString('base64');
  const out = jpeg.decode(Buffer.from(cropJpeg(src, [0, 500, 1000, 1000]), 'base64'));
  assert.deepEqual([out.width, out.height], [100, 100]);
  assert.equal(cropJpeg('data:image/png;base64,iVBORw0KGgo=', [0, 0, 1000, 1000]), null, 'not a JPEG: no crop');
  assert.equal(cropJpeg(src, [0, 0, 10, 10]), null, 'a tiny box is noise');
});
