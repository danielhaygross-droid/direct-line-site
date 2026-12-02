import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SHIPPING_RATES, shippingRatesNow } from '../server/portal.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('shipping rates are no longer in the public files clients download', () => {
  const common = read('dist/p/common.js'), portal = read('dist/portal/portal.js');
  assert.doesNotMatch(common, /general: 18/);
  assert.match(common, /const RATES = \{\};/);
  assert.doesNotMatch(portal, /viewRates|#\/rates|Shipping rates/);
  assert.equal(SHIPPING_RATES.US.general, 18);
  assert.equal(SHIPPING_RATES.FR.eu, true);
  assert.match(read('server/portal.mjs'), /rates: await shippingRatesForAdmin\(DB\)/);
});

test('Q4 peak: +$1/kg on every lane until 1 Jan 2027, then the normal rates (supplier table, 1 Dec 2026)', () => {
  const dec = shippingRatesNow(Date.UTC(2026, 11, 2) / 1000), jan = shippingRatesNow(Date.UTC(2027, 0, 1) / 1000);
  const ye = { US: [19, 21, 24], UK: [11, 13, 16], CA: [16, 18, 21], AU: [16, 18, 21], DE: [11, 13, 16], IT: [11, 13, 16], FR: [14, 16, 18], ES: [16, 18, 21], NL: [16, 18, 21], IL: [19, 21, 23] };
  for (const [c, [g, b, k]] of Object.entries(ye)) assert.deepEqual([dec[c].general, dec[c].battery, dec[c].cosmetic], [g, b, k], c);
  assert.equal(jan, SHIPPING_RATES); assert.equal(jan.US.general, 18);
  // Supplier's examples: 0.1 kg general to US = 5.90; 0.3 kg battery to DE = 11.90; 0.2 kg cosmetic to FR = 11.60.
  const ship = (c, k, w) => Math.round((dec[c][k] * w + 4 + (dec[c].eu ? 4 : 0)) * 100) / 100;
  assert.equal(ship('US', 'general', 0.1), 5.9); assert.equal(ship('DE', 'battery', 0.3), 11.9); assert.equal(ship('FR', 'cosmetic', 0.2), 11.6);
});

test('Hebrew: translator handles fixed text, counts, dates and "a · b" combinations', () => {
  const doc = { documentElement: { lang: 'en', dir: 'ltr' }, querySelector: () => null, body: null, addEventListener() {} };
  const ctx = { window: {}, document: doc, location: { search: '?lang=he', pathname: '/portal/' }, localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'en' }, URLSearchParams, MutationObserver: class { observe() {} }, NodeFilter: {}, WeakMap, Map };
  vm.createContext(ctx);
  vm.runInContext(read('dist/p/i18n.js'), ctx);
  const t = ctx.window.DLi18n.t;
  assert.equal(ctx.window.DLi18n.lang, 'he');
  assert.equal(doc.documentElement.dir, 'rtl');
  assert.equal(t('New order'), 'הזמנה חדשה');
  assert.equal(t('Pending'), 'ממתינה');
  assert.equal(t('3 accounts'), '3 חשבונות');
  assert.equal(t('Oct 8, 2026'), '8 באוקטובר 2026');
  assert.equal(t('Billed $71.70 · paid $40.00'), 'חויב $71.70 · שולם $40.00');
  assert.equal(t('Oak & Ember Co · Oct 8, 2026'), 'Oak & Ember Co · 8 באוקטובר 2026');
  assert.equal(t('United States (US)'), 'ארצות הברית (US)');
  assert.equal(t('Import 3 orders'), 'ייבוא 3 הזמנות');
  assert.equal(t('Blue Fern Studio'), 'Blue Fern Studio'); // customer data stays as typed
  assert.equal(t('Order sent'), 'ההזמנה נשלחה'); // pop-up after sending an order
  assert.equal(t('3412345678 is pending. Direct Line will add the fulfilment details next.'), '3412345678 ממתינה. Direct Line תוסיף את פרטי הטיפול בהמשך.');
  assert.equal(t('3412345678 was saved.'), '3412345678 נשמרה.');
  assert.equal(t('0.5 kg × $18.00/kg = $9.00 + $4.00 registration + $4.00 EU tax'), '0.5 \u2067ק״ג\u2069 × $18.00/\u2067ק״ג\u2069 = $9.00 + $4.00 \u2067רישום\u2069 + $4.00 \u2067מס EU\u2069'); // each Hebrew word is an isolated run so the left-to-right formula reads in order
});

test('admin + portal load the translator first, portal has the language switch', () => {
  for (const p of ['dist/admin/index.html', 'dist/portal/index.html']) {
    const h = read(p);
    assert.ok(h.indexOf('/p/i18n.js') > 0 && h.indexOf('/p/i18n.js') < h.indexOf('/p/common.js'), p);
  }
  assert.match(read('dist/portal/portal.js'), /data-lang-toggle/);
  assert.match(read('dist/p/common.js'), /data-lang-switch/);
});
