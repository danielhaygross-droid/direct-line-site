// Smart shipping calculator: compare all countries, size helper, order check, presets, Options (rates, fees, peak, our fee), supplier copy without our fee.
//   node checks/check-smart-calculator.mjs   (run from the repo root)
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
const root = path.resolve(here, '../dist'), out_ = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'smart-calculator');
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
const FEE = 7.77; // a recognisable number: it must never reach the supplier
const num = s => Number(String(s).replace(/[^\d.]/g, ''));
const defaults = { registration: 4, euTax: 4, divisor: null, rounding: 'none', peakOn: true, peakPerKg: 1, peakFrom: '', peakUntil: '2027-01-01', rates: { US: null }, hidden: [], ourFee: null };
// ---------- server rules ----------
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
for (const p of ['/admin/shipping', '/supplier/shipping']) assert.ok([401, 403, 404].includes((await call(p, 'GET', null, client)).status), p + ' is not for clients');
assert.ok([401, 403, 404].includes((await call('/admin/shipping', 'GET', null, sup)).status), 'admin catalog is not for the supplier');
let cat = ok(await call('/admin/shipping', 'GET', null, admin));
assert.equal(cat.options.registration, 4); assert.equal(cat.options.euTax, 4); assert.equal(cat.options.divisorEffective, 6000); assert.equal(cat.options.peakUntil, '2027-01-01'); assert.equal(cat.rates.US.general, 19, 'defaults = today (Q4 +$1)');
for (const bad of [{ registration: -1 }, { registration: 101 }, { euTax: 'abc' }, { peakPerKg: 51 }, { divisor: 10 }, { rounding: 'weird' }, { peakUntil: '2027-13-40' }, { peakFrom: '2027-02-01', peakUntil: '2027-01-01' }, { rates: { US: { general: 201, battery: 1, cosmetic: 1 } } }, { rates: { ZZ: { general: 1, battery: 1, cosmetic: 1 } } }, { hidden: ['ZZ'] }, { ourFee: -3 }, { peakOn: 'yes' }])
  assert.equal((await call('/admin/shipping/options', 'POST', bad, admin)).status, 400, 'rejects ' + JSON.stringify(bad));
ok(await call('/admin/shipping/options', 'POST', { ourFee: FEE }, admin));
await DB.prepare("INSERT INTO portal_settings (key, value) VALUES ('commission_per_order', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(FEE)).run();
// the supplier never gets our fee, markup, client price or profit
for (const r of [await call('/supplier/shipping', 'GET', null, sup), await call('/supplier/shipping/options', 'POST', { registration: 5 }, sup), await call('/supplier/shipping', 'GET', null, sup)]) {
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t = JSON.stringify(r.data);
  assert.ok(!/7\.77|ourFee|commission|profit|clientPays|client pays|markup/i.test(t), 'supplier response has no fee: ' + t.slice(0, 200));
  assert.equal(r.data.log, undefined, 'no admin log for the supplier'); assert.equal(r.data.options.ourFee, undefined);
}
assert.equal((await call('/supplier/shipping/options', 'POST', { ourFee: 1 }, sup)).status, 403, 'the supplier cannot set our fee');
// the supplier changed a fee: the admin is told (notice + log)
cat = ok(await call('/admin/shipping', 'GET', null, admin));
assert.equal(cat.unseen, 1, 'admin is told about the supplier change'); assert.match(cat.log[0].text, /Registration fee \$4 → \$5/); assert.equal(cat.log[0].role, 'supplier'); assert.equal(cat.log[0].by, 'Ada');
assert.equal(ok(await call('/admin/shipping/ack', 'POST', {}, admin)).unseen, 0, 'Got it clears the notice');
ok(await call('/admin/shipping/options', 'POST', { registration: 4 }, admin));
assert.equal(ok(await call('/admin/shipping', 'GET', null, admin)).unseen, 0, 'an admin change is not a supplier notice');
assert.match(JSON.stringify(ok(await call('/admin/overview', 'GET', null, admin)).shipping), /7\.77/, 'admin sees our fee');
// peak off / edited rate / hidden country change the rates the screens get
ok(await call('/admin/shipping/options', 'POST', { peakOn: false, rates: { US: { general: 20, battery: 22, cosmetic: 25 } }, hidden: ['NO'] }, admin));
cat = ok(await call('/admin/shipping', 'GET', null, admin));
assert.equal(cat.rates.US.general, 20); assert.equal(cat.rates.US.peak, undefined); assert.equal(cat.rates.US.edited, true); assert.equal(cat.rates.NO.hidden, true); assert.equal(cat.rates.DE.general, 10);
assert.equal(ok(await call('/admin/overview', 'GET', null, admin)).rates.US.general, 20, 'the admin screens use the same rates');
ok(await call('/admin/shipping/options', 'POST', defaults, admin));
cat = ok(await call('/admin/shipping', 'GET', null, admin)); assert.equal(cat.rates.US.general, 19); assert.equal(cat.rates.NO.hidden, undefined);
// presets (shared), destination, order lookup
assert.equal((await call('/admin/shipping/presets', 'POST', { name: '', country: 'US', category: 'general', weight: 1 }, admin)).status, 400);
assert.equal((await call('/admin/shipping/presets', 'POST', { name: 'x', country: 'US', category: 'general', weight: '' }, admin)).status, 400);
const pr = ok(await call('/supplier/shipping/presets', 'POST', { name: 'Lighter 0.1 kg battery', country: 'US', category: 'battery', weight: 0.1, l: '', w: '', h: '' }, sup)).presets;
assert.equal(pr.length, 1); assert.equal(ok(await call('/admin/shipping', 'GET', null, admin)).presets[0].name, 'Lighter 0.1 kg battery');
ok(await call('/admin/shipping/presets/remove', 'POST', { id: pr[0].id }, admin));
const pil = { name: 'Neck pillow', country: 'US', category: 'general', weight: '', l: 27, w: 27, h: 14, material: 'light', packing: 'vacuum' };
let pm = ok(await call('/supplier/shipping/presets', 'POST', pil, sup)).presets; assert.equal(pm[0].material, 'light'); assert.equal(pm[0].packing, 'vacuum');
pm = ok(await call('/admin/shipping/presets', 'POST', { ...pil, material: 'gold', packing: 'x' }, admin)).presets; assert.equal(pm[0].material, '', 'unknown material is dropped'); assert.equal(pm[0].packing, '', 'unknown packing is dropped');
ok(await call('/admin/shipping/presets/remove', 'POST', { id: pm[0].id }, admin));
assert.equal(ok(await call('/supplier/shipping/destination', 'POST', { country: 'JP', general: 20, battery: 22, cosmetic: 25 }, sup)).rates.JP.custom, true);
const mk = async (ref, fee, kg = 0.1) => { const o = ok(await call('/orders', 'POST', { clientId: id, orderRef: ref, buyerName: 'Jane', destination: 'US', address1: '1 Test St', city: 'City', postalCode: '10001', etsyUrl: 'https://example.com/p' }, admin)).order.id; await DB.prepare("UPDATE client_orders SET category='general', weight_kg=?, shipping_fee=? WHERE id=?").bind(kg, fee, o).run(); };
await mk('SC-1', 5.9); await mk('SC-2', 7); await mk('SC-3', 4.57, 0.03);
const found = ok(await call('/admin/shipping/order?q=SC-2', 'GET', null, admin)).orders[0]; assert.equal(found.country, 'US'); assert.equal(found.weightKg, 0.1); assert.equal(found.shippingFee, 7);
assert.ok([401, 403, 404].includes((await call('/supplier/shipping/order?q=SC-2', 'GET', null, sup)).status), 'order lookup is admin only');
ok(await call('/admin/shipping/options', 'POST', { ourFee: 3 }, admin));
// the estimate options: defaults, validation, supplier may edit them (logged + admin notified), admin puts them back
cat = ok(await call('/supplier/shipping', 'GET', null, sup));
assert.deepEqual([cat.options.densityLight, cat.options.densityMedium, cat.options.densityHeavy, cat.options.packSoft, cat.options.packVacuum, cat.options.sizeBased], [0.05, 0.2, 0.6, 0.5, 0.25, true]);
for (const bad of [{ densityLight: 0 }, { densityHeavy: 3.1 }, { packSoft: 0.04 }, { packVacuum: 1.1 }, { sizeBased: 'yes' }]) assert.equal((await call('/supplier/shipping/options', 'POST', bad, sup)).status, 400, 'rejects ' + JSON.stringify(bad));
await new Promise(r => setTimeout(r, 1100)); // the notice counts changes made after the last "Got it" (whole seconds)
ok(await call('/supplier/shipping/options', 'POST', { densityLight: 0.08, sizeBased: false }, sup));
cat = ok(await call('/admin/shipping', 'GET', null, admin)); assert.ok(cat.unseen >= 1); const lt = cat.log.slice(0, 2).map(e => e.text).join(' | '); assert.match(lt, /Light \/ soft density 0\.05 g\/cm³ → 0\.08 g\/cm³/); assert.match(lt, /Size-based weight off/); assert.equal(cat.log[0].role, 'supplier');
ok(await call('/admin/shipping/options', 'POST', { densityLight: 0.05, sizeBased: true }, admin)); ok(await call('/admin/shipping/ack', 'POST', {}, admin));

// ---------- screens ----------
const opened = async f => { for (const d of ['[data-sc-more]', '[data-sc-past]']) await f.locator(d + ':not([open]) > summary').click(); };
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `admin-${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); let ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=calculator]'); await ui.locator('[data-tab=calculator] >> visible=true').first().click();
    await ui.waitForSelector('[data-calc]');
    const calc = ui.locator('[data-calc]'), card = ui.locator('[data-calc-out]'),
      out = { innerText: async () => (await card.innerText()) + '\n' + (await ui.locator('[data-sc-how]').innerText()), scrollIntoViewIfNeeded: () => card.scrollIntoViewIfNeeded() }; // the price card + "How the price is made"
    await opened(ui);
    const run = async (c, k, kg, l = '', wd = '', h = '', price = '') => { await calc.locator('[name=country]').selectOption(c); await calc.locator('[name=category]').selectOption(k); await calc.locator('[name=weight]').fill(String(kg)); await calc.locator('[name=l]').fill(String(l)); await calc.locator('[name=w]').fill(String(wd)); await calc.locator('[name=h]').fill(String(h)); await calc.locator('[name=price]').fill(String(price)); await ui.waitForTimeout(150); return flat(await out.innerText()); };
    // 1) compare all countries: cheapest first, peak note once
    assert.match(await run('US', 'general', 0.5), /\$13\.50/, tag + ': US 0.5 kg = 19 x 0.5 + 4');
    await ui.locator('[data-sc-compare]').click(); await ui.waitForSelector('.sc-table tbody tr');
    const totals = (await ui.locator('.sc-table tbody tr td:last-child').allInnerTexts()).map(num);
    assert.ok(totals.length >= 21 && totals.every((v, i) => i === 0 || v >= totals[i - 1]), tag + ': sorted cheapest first ' + totals.join(','));
    assert.equal(totals[0], 9.5, tag + ': cheapest is UK / CH / NO at $9.50');
    assert.equal(await ui.locator('.sc-compare .sc-empty').count(), 1, tag + ': peak note once');
    // 2) size helper
    await run('US', 'general', 0.5, 40, 30, 20);
    const size = flat(await ui.locator('[data-sc-size]').innerText());
    assert.ok(/4/.test(size) && !/2\.5/.test(size), tag + ': size-based 4 kg charged, and no tip to shrink the box by 87% (QA 3 Dec 2026) ' + size);
    await run('US', 'general', 2.5, 40, 30, 20);
    const size2 = flat(await ui.locator('[data-sc-size]').innerText());
    assert.ok(/12\.5/.test(size2) && /7\.5/.test(size2), tag + ': a realistic tip: height 20 -> 12.5 (-7.5) ' + size2);
    // 2b) the neck pillow: only the product size is listed. Light / soft is packed in a squeezed bag by default; vacuum-packed -> estimated weight is charged
    await run('US', 'general', '', 27, 27, 14);
    assert.match(await out.innerText(), /36\.32/, tag + ': a rigid box would be the maximum $36.32');
    await calc.locator('[name=material]').selectOption('light'); await ui.waitForTimeout(150);
    assert.equal(await calc.locator('[name=packing]').inputValue(), 'soft', tag + ': light / soft defaults to squeezed');
    assert.match(flat(await out.innerText()), /\$20\.16/, tag + ': squeezed = 19 x 0.851 + 4');
    await calc.locator('[name=packing]').selectOption('vacuum'); await ui.waitForTimeout(150);
    const pillow = flat(await out.innerText()); assert.ok(pillow.includes('$13.69') && pillow.includes('0.51') && pillow.includes('0.38') && pillow.includes('0.64'), tag + ': pillow $13.69, 0.51 kg (0.38-0.64) ' + pillow);
    assert.ok(lang === 'en' ? /Weight estimated from the size and material/.test(pillow) && /vacuum-packed/.test(pillow) : /המשקל מוערך/.test(pillow) && /ארוז בוואקום/.test(pillow) && !/Size-based weight uses/.test(pillow), tag + ': says what was estimated ' + pillow);
    const psize = flat(await ui.locator('[data-sc-size]').innerText()); assert.ok(psize.includes('0.51') && psize.includes('0.425'), tag + ': size panel: estimated vs packed vs charged ' + psize);
    await calc.locator('[name=material]').selectOption('heavy'); await ui.waitForTimeout(150); assert.equal(await calc.locator('[name=packing]').inputValue(), 'vacuum', tag + ': a picked packing is kept');
    await calc.locator('[name=material]').selectOption('light'); await ui.waitForTimeout(150);
    await ui.locator('[data-sc-size]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-pillow.png`) });
    if (w === 390) assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': pillow, no horizontal scroll');
    await ui.waitForSelector('.sc-table tbody tr'); assert.ok(flat(await ui.locator('[data-sc-row=US]').innerText()).includes('$13.69'), tag + ': compare (already open) uses the same estimate');
    await calc.locator('[name=material]').selectOption(''); await calc.locator('[name=packing]').selectOption('rigid'); await ui.waitForTimeout(100);
    // 3) order check (admin only)
    await run('US', 'general', '', '', '', '');
    // the calculator is for quotes before an order exists: the order check is optional and closed at first
    assert.equal(await ui.locator('details.sc-order').evaluate(d => d.open), false, tag + ': order check closed by default');
    await ui.locator('details.sc-order > summary').click();
    await ui.locator('[data-sc-order]').fill('SC-1'); await ui.locator('[data-sc-fill]').click(); await ui.waitForSelector('[data-sc-check]:not([hidden])');
    assert.equal(await calc.locator('[name=weight]').inputValue(), '0.1'); assert.equal(await calc.locator('[name=country]').inputValue(), 'US');
    const m1 = flat(await ui.locator('[data-sc-check]').innerText()); assert.ok(m1.includes('$5.90') && await ui.locator('[data-sc-check].ok').count() === 1, tag + ': matches ' + m1);
    await ui.locator('[data-sc-order]').fill('SC-2'); await ui.locator('[data-sc-fill]').click(); await ui.waitForSelector('[data-sc-check].warn');
    const m2 = flat(await ui.locator('[data-sc-check]').innerText()); assert.ok(m2.includes('$7.00') && m2.includes('$5.90') && m2.includes('$1.10'), tag + ': both amounts + difference ' + m2);
    await ui.locator('[data-sc-check]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-order-check.png`) });
    assert.equal(await ui.locator('[data-sc-copyclient]').count(), 0, tag + ': shipping alone (no fee in it) is never offered as a client price');
    // the 0.05 kg minimum is for typing: a real order that is lighter is still compared (25 Dec 2026)
    await ui.locator('[data-sc-order]').fill('SC-3'); await ui.locator('[data-sc-fill]').click(); await ui.waitForSelector('[data-sc-check].ok'); assert.equal(await calc.locator('[name=weight]').inputValue(), '0.03'); assert.ok(flat(await ui.locator('[data-sc-check]').innerText()).includes('$4.57'), tag + ': a 0.03 kg order is compared');
    // 4) our fee used in "Client pays": 15.90 + 3.00
    const t4 = await run('US', 'general', 0.1, '', '', '', 10); assert.ok(t4.includes('$18.90') && t4.includes('$3.00'), tag + ': client pays 18.90 with our fee 3.00 ' + t4);
    // 5) history + presets
    await calc.locator('[name=price]').fill(''); await calc.locator('[name=weight]').fill('0.2'); await ui.waitForTimeout(1800);
    assert.ok(await ui.locator('[data-sc-hist]').count() >= 1, tag + ': history chip');
    if (w === 1440 && lang === 'en') {
      // a too light weight is not saved as a preset and it says why, from the button and from a form that was already open
      const light = async what => { assert.match(await ui.locator('[data-sc-presetmsg]').innerText(), /^The packed weight must be at least 0\.05 kg\.$/, what); assert.equal(await ui.locator('[data-sc-preset]').count(), 0, what + ': nothing saved'); };
      await ui.locator('[data-sc-save]').click(); await calc.locator('[name=weight]').fill('0.02'); await ui.locator('[name=pname]').fill('Too light'); await ui.locator('[data-sc-presetform] [type=submit]').click(); await light('open form');
      await ui.locator('[data-sc-save-cancel]').click(); await ui.locator('[data-sc-save]').click(); await light('button'); await ui.locator('[data-sc-presetform]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-preset-too-light.png`) }); await calc.locator('[name=weight]').fill('0.2');
      await ui.locator('[data-sc-save]').click(); await ui.locator('[name=pname]').fill('Lighter 0.1 kg battery'); await ui.locator('[data-sc-presetform] [type=submit]').click(); await ui.waitForSelector('[data-sc-preset]');
      await page.reload(); ui = page.frame({ name: 'admin' }); const u2 = ui; await u2.waitForSelector('[data-tab=calculator]'); await u2.locator('[data-tab=calculator] >> visible=true').first().click(); await u2.waitForSelector('[data-calc]'); await opened(u2); await u2.waitForSelector('[data-sc-preset]');
      await u2.locator('[data-sc-preset]').first().click(); assert.equal(await u2.locator('[data-calc] [name=weight]').inputValue(), '0.2', 'preset reused in one click');
      await u2.locator('[data-sc-hist]').first().click(); assert.ok(await u2.locator('[data-calc] [name=weight]').inputValue(), 'history reused in one click');
      await u2.locator('[data-sc-preset-del]').first().click(); await u2.waitForFunction(() => !document.querySelector('[data-sc-preset]'));
      await u2.locator('[data-sc-options]').click(); await u2.waitForSelector('dialog.sc-dlg[open]'); await u2.locator('dialog.sc-dlg').screenshot({ path: path.join(out_, `${tag}-options-1.png`) });
      // 6) Options: US general rate 20, hide Norway, peak off, round up to $1 -> result changes, no peak note
      const dlg = u2.locator('dialog.sc-dlg');
      await dlg.locator('[name=r_US_general]').fill('20'); await dlg.locator('[data-hide=NO]').click(); await dlg.locator('[name=peakOn]').uncheck(); await dlg.locator('[name=rounding]').selectOption('up1');
      for (const n of ['densityLight', 'densityMedium', 'densityHeavy', 'packSoft', 'packVacuum', 'sizeBased']) assert.equal(await dlg.locator(`[name=${n}]`).count(), 1, 'Options has ' + n);
      await dlg.locator('[name=densityLight]').fill('0.1');
      await dlg.locator('[type=submit]').click(); await u2.waitForFunction(() => !document.querySelector('dialog.sc-dlg'));
      const c2 = u2.locator('[data-calc]'); await c2.locator('[name=country]').selectOption('US'); await c2.locator('[name=category]').selectOption('general'); await c2.locator('[name=weight]').fill('0.12'); await c2.locator('[name=price]').fill(''); await u2.waitForTimeout(200);
      const o2 = flat(await u2.locator('[data-calc-out]').innerText() + ' ' + await u2.locator('[data-sc-how]').innerText());
      assert.ok(o2.includes('$7.00') && !/peak/i.test(o2) && o2.includes('$2.40') && o2.includes('$0.60'), 'US 0.12 kg: 20 x 0.12 + 4 = 6.40, rounded up to $7.00 (+$0.60), no peak note: ' + o2);
      assert.equal(await c2.locator('[name=country] option[value=NO]').count(), 0, 'hidden country is not offered');
      assert.equal(ok(await call('/admin/overview', 'GET', null, admin)).rates.US.general, 20, 'saved on the server');
      assert.equal(ok(await call('/admin/shipping', 'GET', null, admin)).options.densityLight, 0.1, 'density saved');
      await u2.locator('[data-sc-options]').click(); await u2.waitForSelector('dialog.sc-dlg[open]');
      await u2.locator('dialog.sc-dlg [name=rounding]').selectOption('none'); await u2.locator('dialog.sc-dlg [name=peakOn]').check(); await u2.locator('dialog.sc-dlg [data-hide=NO]').click(); await u2.locator('dialog.sc-dlg [name=r_US_general]').fill('18'); await u2.locator('dialog.sc-dlg [name=densityLight]').fill('0.05');
      await u2.locator('dialog.sc-dlg [type=submit]').click(); await u2.waitForFunction(() => !document.querySelector('dialog.sc-dlg'));
      assert.equal(ok(await call('/admin/shipping', 'GET', null, admin)).rates.US.general, 19, 'back to the standard');
    }
    await ui.locator('[data-sc-options]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-calculator.png`) });
    await ui.locator('[data-sc-options]').click(); await ui.waitForSelector('dialog.sc-dlg[open]');
    if (w === 390) {
      const b = await ui.locator('dialog.sc-dlg [type=submit]').boundingBox(), vh = await ui.evaluate(() => innerHeight);
      assert.ok(b && b.y + b.height <= vh + 1, tag + ': Save is visible in the dialog without scrolling');
      assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no horizontal scroll');
    }
    await page.screenshot({ path: path.join(out_, `${tag}-options.png`) });
    await ui.locator('dialog.sc-dlg [name=densityLight]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-options-estimates.png`) });
    await ui.locator('dialog.sc-dlg [data-od-close]').first().click();
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  // supplier: same calculator, no fee anywhere
  for (const lang of ['en', 'zh']) for (const w of [1440, 390]) {
    const tag = `supplier-${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/supplier/?lang=${lang}#calculator`); await page.waitForSelector('.sc-sup [data-calc]');
    const calc = page.locator('[data-calc]'), card = page.locator('[data-calc-out]'),
      out = { innerText: async () => (await card.innerText()) + '\n' + (await page.locator('[data-sc-how]').innerText()), scrollIntoViewIfNeeded: () => card.scrollIntoViewIfNeeded() }; // the price card + "How the price is made"
    await opened(page);
    await calc.locator('[name=country]').selectOption('FR'); await calc.locator('[name=category]').selectOption('cosmetic'); await calc.locator('[name=weight]').fill('0.2'); await page.waitForTimeout(150);
    assert.match(flat(await out.innerText()), /\$11\.60/, tag + ': FR 0.2 kg cosmetic = $11.60');
    await calc.locator('[name=price]').fill('10'); await page.waitForTimeout(150);
    const cost = flat(await out.innerText());
    assert.match(cost, /\$21\.60/, tag + ': product $10 + shipping $11.60 = cost $21.60'); const all = flat(await page.locator('[data-ship-root]').innerText()); assert.ok(!/client|our fee|our cost|支付|佣金/i.test(cost + all), tag + ': cost only, no client price or fee anywhere ' + all);
    assert.equal(await card.locator('strong').innerText(), '$21.60', tag + ': the total cost is the big number');
    assert.equal(await page.locator('[data-sc-order]').count(), 0, tag + ': no order check');
    await calc.locator('[name=l]').fill('45'); await calc.locator('[name=w]').fill('30'); await calc.locator('[name=h]').fill('20'); await page.waitForTimeout(150);
    assert.ok(/4\.5/.test(flat(await page.locator('[data-sc-size]').innerText())), tag + ': size helper (27000 / 6000 = 4.5 kg)');
    // every side under 40 cm with a real weight: weight only (Ye, 6 Dec 2026)
    await calc.locator('[name=l]').fill('30'); await calc.locator('[name=w]').fill('30'); await calc.locator('[name=h]').fill('30'); await page.waitForTimeout(150);
    const small = flat(await out.innerText()); assert.ok(small.includes('$21.60') && (lang === 'en' ? /under 40 cm: charged by weight only/ : /小于 40 厘米/).test(small), tag + ': under 40 cm, weight only ' + small);
    await out.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-small-parcel.png`) });
    // the neck pillow: size only, light / soft, vacuum-packed -> $13.69
    await calc.locator('[name=weight]').fill(''); await calc.locator('[name=l]').fill('27'); await calc.locator('[name=w]').fill('27'); await calc.locator('[name=h]').fill('14');
    await calc.locator('[name=country]').selectOption('US'); await calc.locator('[name=category]').selectOption('general'); await calc.locator('[name=price]').fill('');
    await calc.locator('[name=material]').selectOption('light'); await calc.locator('[name=packing]').selectOption('vacuum'); await page.waitForTimeout(150);
    const pillow = flat(await out.innerText()); assert.ok(pillow.includes('$13.69') && pillow.includes('0.51') && pillow.includes('0.38') && pillow.includes('0.64'), tag + ': pillow $13.69, 0.51 kg (0.38-0.64) ' + pillow);
    assert.ok(lang === 'en' ? /Weight estimated from the size and material/.test(pillow) : /按尺寸和材质估算重量/.test(pillow), tag + ': says what was estimated ' + pillow);
    assert.ok(!/client pays|our fee|支付|佣金/i.test(pillow), tag + ': no client price');
    await page.locator('[data-sc-size]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-pillow.png`) });
    if (w === 390) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': pillow, no horizontal scroll');
    await calc.locator('[name=material]').selectOption(''); await calc.locator('[name=packing]').selectOption('rigid'); await calc.locator('[name=country]').selectOption('FR'); await calc.locator('[name=category]').selectOption('cosmetic'); await page.waitForTimeout(100);
    // listings with only the size or only the weight: an estimate from what is there
    await calc.locator('[name=weight]').fill(''); await page.waitForTimeout(150);
    assert.match(flat(await out.innerText()), /size only|仅按尺寸/, tag + ': size-only estimate');
    await page.locator('[data-sc-size]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-size-only.png`) });
    await calc.locator('[name=weight]').fill('0.2'); await calc.locator('[name=l]').fill(''); await page.waitForTimeout(150);
    assert.match(flat(await out.innerText()), /weight only|仅按重量/, tag + ': weight-only estimate');
    await calc.locator('[name=l]').fill('30'); await page.waitForTimeout(150);
    await page.locator('[data-sc-compare]').click(); await page.waitForSelector('.sc-table tbody tr');
    await page.locator('[data-sc-compare]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-calculator.png`) });
    await page.locator('[data-sc-options]').click(); await page.waitForSelector('dialog.sc-dlg[open]');
    assert.equal(await page.locator('dialog.sc-dlg [name=ourFee]').count(), 0, tag + ': Options has no "our fee"');
    const body = await page.evaluate(() => document.body.innerText + document.body.innerHTML);
    assert.ok(!/7\.77|client pays|our fee|commission|markup|profit/i.test(body), tag + ': no fee / client price / profit on the page');
    if (w === 390) { const b = await page.locator('dialog.sc-dlg [type=submit]').boundingBox(), vh = await page.evaluate(() => innerHeight); assert.ok(b && b.y + b.height <= vh + 1, tag + ': Save visible'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no horizontal scroll'); }
    await page.screenshot({ path: path.join(out_, `${tag}-options.png`) });
    await page.locator('dialog.sc-dlg [name=densityLight]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-options-estimates.png`) });
    await page.locator('dialog.sc-dlg [data-od-close]').first().click();
    if (lang === 'zh') assert.ok(/运费|公斤/.test(await page.locator('main').innerText()), tag + ': Chinese text');
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  console.log('PASS smart calculator: compare sorted, size helper, order check, presets + history, Options change the result (rate, peak off, rounding, hide), our fee admin only, supplier copy without any fee (EN, HE, ZH, 1440, 390)');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out_);
