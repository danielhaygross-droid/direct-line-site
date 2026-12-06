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

test('calculator: weight from size + material, packing for soft items (AliExpress neck pillow 27x27x14)', () => {
  const { quote } = load();
  const cfg = { rates: shippingRatesNow(Date.UTC(2026, 11, 2) / 1000), options: { ...normalizeOptions({}), divisorEffective: 6000 } };
  const pillow = { country: 'US', category: 'general', weightKg: '', lengthCm: 27, widthCm: 27, heightCm: 14, material: 'light' };
  const v = quote(cfg, { ...pillow, packing: 'vacuum' });
  assert.equal(v.basis, 'estimate'); assert.equal(v.weight, 0.51); assert.equal(v.estLow, 0.38); assert.equal(v.estHigh, 0.64);
  assert.equal(v.volumetric, 0.425); assert.equal(v.chargeable, 0.51); assert.equal(v.usedVolumetric, false); assert.equal(v.total, 13.69, '19 x 0.51 + 4');
  const sq = quote(cfg, { ...pillow, packing: 'soft' }); assert.equal(sq.volumetric, 0.851); assert.equal(sq.usedVolumetric, true); assert.equal(sq.total, 20.16);
  assert.equal(quote(cfg, pillow).packing, 'soft', 'light material defaults to squeezed when no packing is picked');
  const rigid = quote(cfg, { ...pillow, packing: 'rigid' }); assert.equal(rigid.total, 36.32, 'rigid box = the old maximum');
  const none = quote(cfg, { ...pillow, material: '' }); assert.equal(none.basis, 'size'); assert.equal(none.packing, 'rigid'); assert.equal(none.total, 36.32);
  // a real weight beats the estimate; heavy material estimates more
  // a real weight on a parcel with every side under 40 cm: weight only (Ye, 6 Dec 2026)
  const sm = quote(cfg, { ...pillow, weightKg: 0.3, packing: 'rigid' }); assert.equal(sm.small, true); assert.equal(sm.volumetric, 1.701); assert.equal(sm.usedVolumetric, false); assert.equal(sm.chargeable, 0.3); assert.equal(sm.basis, 'both'); assert.equal(sm.total, 19 * 0.3 + 4);
  assert.equal(quote(cfg, { ...pillow, weightKg: 0.3, lengthCm: 40, packing: 'rigid' }).usedVolumetric, true, 'a side of 40 cm or more counts the size');
  assert.equal(quote(cfg, { ...pillow, material: 'heavy', packing: 'rigid' }).weight, 6.12);
  // size-based off: only the real or estimated weight is charged
  const off = { ...cfg, options: { ...cfg.options, sizeBased: false } };
  assert.equal(quote(off, { ...pillow, packing: 'rigid' }).total, 13.69); assert.equal(quote(off, { ...pillow, weightKg: 2, packing: 'rigid' }).chargeable, 2);
  assert.equal(quote(off, { ...pillow, material: '' }), null, 'nothing to charge without a weight');
  // the densities and factors are options
  const dens = { ...cfg, options: { ...cfg.options, densityLight: 0.1 } }; assert.equal(quote(dens, { ...pillow, packing: 'vacuum' }).weight, 1.02);
});

test('shipping options: estimate fields are validated, logged and supplier-editable', () => {
  const cur = normalizeOptions({});
  assert.equal(cur.densityLight, 0.05); assert.equal(cur.densityMedium, 0.2); assert.equal(cur.densityHeavy, 0.6); assert.equal(cur.packSoft, 0.5); assert.equal(cur.packVacuum, 0.25); assert.equal(cur.sizeBased, true);
  for (const bad of [{ densityLight: 0 }, { densityHeavy: 3.5 }, { densityMedium: 'x' }, { packSoft: 0.01 }, { packVacuum: 1.5 }, { sizeBased: 'no' }]) assert.equal(typeof applyOptionsPatch(cur, bad, false), 'string', JSON.stringify(bad));
  const r = applyOptionsPatch(cur, { densityLight: 0.08, packSoft: 0.6, sizeBased: false }, false);
  assert.equal(r.next.densityLight, 0.08); assert.equal(r.next.packSoft, 0.6); assert.equal(r.next.sizeBased, false); assert.equal(r.notes.length, 3);
  assert.equal(normalizeOptions({ densityLight: 99, packVacuum: 0 }).densityLight, 0.05, 'bad stored values fall back to the defaults');
});
