import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHIPPING_RATES, shippingRatesNow, normalizeOptions, applyOptionsPatch, OPTION_DEFAULTS } from '../server/shipping.mjs';

const load = () => { const w = {}; new Function('window', readFileSync(new URL('../dist/p/ship-calc.js', import.meta.url), 'utf8'))(w); return w.DLShip; };

test('shipping options: defaults change nothing (rates, peak until 1 Jan 2027)', () => {
  const o = normalizeOptions({});
  assert.deepEqual(o, OPTION_DEFAULTS);
  assert.equal(shippingRatesNow(Date.UTC(2026, 11, 2) / 1000, o).US.general, 19);
  assert.equal(shippingRatesNow(Date.UTC(2027, 0, 1) / 1000, o), SHIPPING_RATES);
});

test('shipping options: peak off / dates / edited rate feed shippingRatesNow', () => {
  const t = Date.UTC(2026, 11, 2) / 1000;
  assert.equal(shippingRatesNow(t, { ...OPTION_DEFAULTS, peakOn: false }).US.general, 18);
  assert.equal(shippingRatesNow(t, { ...OPTION_DEFAULTS, peakFrom: '2026-12-10' }).US.general, 18, 'not started yet');
  assert.equal(shippingRatesNow(t, { ...OPTION_DEFAULTS, peakPerKg: 2.5 }).US.general, 20.5);
  assert.equal(shippingRatesNow(t, { ...OPTION_DEFAULTS, rates: { US: { general: 20, battery: 22, cosmetic: 25 } } }).US.general, 21);
});

test('shipping options: numbers are validated and our fee is admin only', () => {
  const cur = normalizeOptions({});
  for (const bad of [{ registration: -1 }, { euTax: 1000 }, { peakPerKg: 'x' }, { divisor: 5 }, { rounding: 'x' }, { peakUntil: 'nope' }, { rates: { US: { general: -1, battery: 1, cosmetic: 1 } } }]) assert.equal(typeof applyOptionsPatch(cur, bad, true), 'string', JSON.stringify(bad));
  assert.equal(applyOptionsPatch(cur, { ourFee: 2 }, false), 'Not allowed.');
  assert.equal(applyOptionsPatch(cur, { ourFee: 2 }, true).next.ourFee, 2);
  const r = applyOptionsPatch(cur, { registration: 5 }, false); assert.deepEqual(r.notes, ['Registration fee $4 → $5']);
});

test('calculator math: size-based weight, rounding, how much smaller the box must be', () => {
  const { quote, shrink } = load();
  const cfg = { rates: shippingRatesNow(Date.UTC(2026, 11, 2) / 1000), options: { registration: 4, euTax: 4, divisorEffective: 6000, rounding: 'none' } };
  const q = quote(cfg, { country: 'US', category: 'general', weightKg: 0.5, lengthCm: 40, widthCm: 30, heightCm: 20 });
  assert.equal(q.chargeable, 4); assert.equal(q.usedVolumetric, true); assert.equal(q.total, 19 * 4 + 4);
  assert.equal(shrink(q).height.to, 2.5); assert.equal(shrink(q).height.by, 17.5);
  assert.equal(quote(cfg, { country: 'DE', category: 'general', weightKg: 0.3 }).total, 11 * 0.3 + 4 + 4);
  assert.equal(quote({ ...cfg, options: { ...cfg.options, rounding: 'up1' } }, { country: 'US', category: 'general', weightKg: 0.12 }).total, 7);
  assert.equal(quote({ ...cfg, options: { ...cfg.options, rounding: 'up50' } }, { country: 'US', category: 'general', weightKg: 0.12 }).total, 6.5);
});

test('calculator estimates from weight only or size only (Taobao / AliExpress listings)', () => {
  const { quote, shrink } = load();
  const cfg = { rates: shippingRatesNow(Date.UTC(2026, 11, 2) / 1000), options: { registration: 4, euTax: 4, divisorEffective: 6000, rounding: 'none' } };
  const s = quote(cfg, { country: 'US', category: 'general', weightKg: '', lengthCm: 27, widthCm: 27, heightCm: 14 });
  assert.equal(s.basis, 'size'); assert.equal(s.chargeable, 1.701); assert.equal(s.total, Math.round((19 * 1.701 + 4) * 100) / 100); assert.equal(shrink(s), null);
  const w = quote(cfg, { country: 'US', category: 'general', weightKg: 0.3, lengthCm: '', widthCm: '', heightCm: '' });
  assert.equal(w.basis, 'weight'); assert.equal(w.total, 19 * 0.3 + 4); assert.equal(w.maxCm3, 1800); assert.equal(w.cube, 12);
  assert.equal(quote(cfg, { country: 'US', category: 'general', weightKg: '', lengthCm: 27, widthCm: '', heightCm: 14 }), null, 'part of the size alone is not enough');
});

test('supplier code never mentions our fee, markup, client price or profit', () => {
  for (const f of ['../src/supplier/05-calculator.js']) assert.ok(!/ourFee|commission|client pays|markup|profit/i.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
  const server = readFileSync(new URL('../server/shipping.mjs', import.meta.url), 'utf8');
  assert.match(server, /if \(admin\) \{\s*options\.ourFee = o\.ourFee;/, 'ourFee only added to the admin catalog');
});
