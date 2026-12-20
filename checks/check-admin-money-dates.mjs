// Behaviour check: "Money by dates" at the top of the admin client panel > Money > Payments (Erwin's hand-off, 13 Dec
// 2026; admins only). The shared date picker narrows one client's money to the picked dates: the tiles (orders placed,
// billed, supplier cost, our fee, our profit, paid by the client, cancelled orders, cancel fees) match the API for each
// mode (All time, Day, Week, Month, Year, From – to, Pick dates); the breakdown by day / week / month lists active periods
// newest first and its Total row equals the tiles; "Compare with the period before" shows the earlier value and the
// change (off for Pick dates); the payment cards follow the dates while the statement is tagged All time; Export to Excel
// downloads the breakdown with a Total row (Hebrew headers, right to left in Hebrew). English + Hebrew, 1440 + 390 px.
// No live data.
//   node checks/check-admin-money-dates.mjs   (run from the repo root; screenshots in direct-line-checks/admin-money-dates)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, mkdir } from 'node:fs/promises';
import { DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';

// The .xlsx reader (same as tests/excel-export.test.mjs). Copied, not imported: importing that file starts node:test,
// which keeps a failed check running until the runner's timeout instead of exiting with the failure.
function unzip(buf) {
  const files = new Map(), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let end = buf.length - 22; while (dv.getUint32(end, true) !== 0x06054b50) end--;
  let p = dv.getUint32(end + 16, true);
  for (let i = 0; i < dv.getUint16(end + 10, true); i++) {
    const size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true), local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen)), start = local + 30 + dv.getUint16(local + 26, true);
    files.set(name, { text: new TextDecoder().decode(buf.subarray(start, start + size)) });
    p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return files;
}
// Stop with the step it was on rather than hang (the runner gives a check 6 minutes).
let step = 'start';
setTimeout(() => { console.error('Timed out at: ' + step); process.exit(1); }, 5 * 60 * 1000).unref();
process.on('unhandledRejection', e => { console.error(e); console.error('Failed at: ' + step); process.exit(1); });

const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const { admin, client, id } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const noonUTC = d => Date.parse(d + 'T12:00:00Z') / 1000;
const mk = async (ref, cost, day, created = day) => {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, orderDate: day, buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order;
  ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin));
  await DB.prepare('UPDATE client_orders SET created_at=?, supplier_cost=? WHERE id=?').bind(noonUTC(created), cost, o.id).run();
  return (await call('/orders', 'GET', null, client)).data.orders.find(x => x.id === o.id);
};
// October: two orders. November: three orders, a payment, one order cancelled (with a supplier's fee) on 14 Nov. Fixed dates.
const A = await mk('MD-1', 20, '2026-10-08'), B = await mk('MD-2', 26, '2026-10-21');
await mk('MD-3', 30, '2026-11-03'); const D = await mk('MD-4', 14, '2026-11-12'); await mk('MD-5', 18, '2026-11-26');
ok(await call('/admin/payments', 'POST', { clientId: id, amount: A.price + B.price, paidAt: '2026-11-05', method: 'Bank transfer', orderIds: [A.id, B.id] }, admin));
await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=4 WHERE id=?').bind(D.id).run();
ok(await call('/orders/' + D.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client)); ok(await call('/orders/' + D.id + '/approve-cancellation', 'POST', {}, admin));
await DB.prepare('UPDATE client_orders SET status_changed_at=? WHERE id=?').bind(Date.parse('2026-11-14T04:00:00Z') / 1000, D.id).run(); // 14 Nov, Manila noon
// An order whose order date (28 Nov) and created day (2 Dec) fall in different months: which month it counts in.
const E = await mk('MD-6', 22, '2026-11-28', '2026-12-02');

// What the card should show, worked out here from the same API the admin screen reads (same rules as 11-money-dates.js).
const ov = ok(await call('/admin/overview', 'GET', null, admin));
const shareC = Math.round(Number(ov.settings?.supplier_bonus_per_order ?? 1) * 100);
const orders = ok(await call('/admin/orders', 'GET', null, admin)).orders.filter(o => o.clientId === id && !o.archived);
const pay = ok(await call('/admin/payments?clientId=' + id, 'GET', null, admin));
const cents = n => Math.round(Number(n || 0) * 100), dayOf = t => new Date(Number(t) * 1000).toISOString().slice(0, 10);
const items = [
  ...orders.map(o => { const live = o.status !== 'cancelled', fee = cents(o.commission), keep = live || (fee > 0 && (o.keepFee === 'yes' || (o.keepFee !== 'no' && o.paymentId)));
    return { day: /^\d{4}-\d{2}-\d{2}$/.test(o.orderDate || '') ? o.orderDate : dayOf(o.createdAt), v: { orders: 1, billed: live ? cents(o.price) : 0, cost: live ? cents(o.supplierCost) : 0, fee: keep ? fee : 0, profit: (keep ? fee : 0) + (live ? shareC : 0) } }; }),
  ...pay.payments.filter(p => !p.archived).map(p => ({ day: dayOf(p.paidAt), v: { paid: cents(p.amount) } })),
  ...(pay.cancelled?.orders || []).map(o => ({ day: o.day, v: { cancelled: 1, cancelFees: cents(o.fee) } })),
];
const KEYS = ['orders', 'billed', 'cost', 'fee', 'profit', 'paid', 'cancelled', 'cancelFees'], MONEY = new Set(['billed', 'cost', 'fee', 'profit', 'paid', 'cancelFees']);
const inP = (day, p) => !p || (p.dates ? p.dates.includes(day) : day >= p.from && day <= p.to);
const sum = p => { const t = Object.fromEntries(KEYS.map(k => [k, 0])); for (const x of items) if (inP(x.day, p)) for (const k in x.v) t[k] += x.v[k]; return t; };
const nov = sum({ from: '2026-11-01', to: '2026-11-30' });
assert.ok(nov.orders === 4 && nov.paid > 0 && nov.cancelled === 1 && nov.cancelFees > 0 && nov.cost > 0 && nov.fee > 0 && nov.profit > nov.fee, 'seeded November: ' + JSON.stringify(nov));
assert.equal(sum({ from: '2026-10-01', to: '2026-10-31' }).orders, 2, 'seeded October');
// MD-6 counts in November (its order date), not December (the day it was added), as on the client portal's Payments.
assert.ok(orders.find(o => o.id === E.id)?.orderDate === '2026-11-28', 'MD-6 order date');
assert.equal(sum({ from: '2026-12-01', to: '2026-12-31' }).orders, 0, 'MD-6 is not counted in December');
// The picker modes the check walks through, with the period before (null = no compare).
const MODES = [
  { k: 'all', p: null, prev: null },
  { k: 'month', at: '2026-11-15', p: { from: '2026-11-01', to: '2026-11-30' }, prev: { from: '2026-10-01', to: '2026-10-31' }, prevRe: /10|Oct|אוק/ },
  { k: 'day', at: '2026-11-03', p: { from: '2026-11-03', to: '2026-11-03' }, prev: { from: '2026-11-02', to: '2026-11-02' }, prevRe: /2/ },
  { k: 'week', at: '2026-11-12', p: { from: '2026-11-09', to: '2026-11-15' }, prev: { from: '2026-11-02', to: '2026-11-08' }, prevRe: /2/ },
  { k: 'year', at: '2026-06-01', p: { from: '2026-01-01', to: '2026-12-31' }, prev: { from: '2025-01-01', to: '2025-12-31' }, prevRe: /2025/ },
  { k: 'range', from: '2026-10-15', to: '2026-11-10', p: { from: '2026-10-15', to: '2026-11-10' }, prev: { from: '2026-09-18', to: '2026-10-14' }, prevRe: /18/ },
  { k: 'dates', dates: ['2026-10-08', '2026-11-26'], p: { dates: ['2026-10-08', '2026-11-26'] }, prev: null },
];
const paidIn = p => pay.payments.filter(x => !x.archived && inP(dayOf(x.paidAt), p)).length;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'admin-money-dates');
await mkdir(out, { recursive: true });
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
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' })[path.extname(file)] || 'application/octet-stream', 'content-security-policy': "default-src 'self'; connect-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'" });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const num = s => { const n = Number(String(s).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : NaN; };
const val = (k, c) => (MONEY.has(k) ? Math.round(c) / 100 : c);
for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
  const tag = `${lang}-${width}`, errors = [];
  const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce', acceptDownloads: true, timezoneId: 'UTC' });
  await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(admin.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
  ctx.setDefaultTimeout(15000); step = tag + ' open';
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=clients]');
  await ui.locator('[data-tab=clients]').click(); await ui.waitForTimeout(300);
  await page.evaluate(cid => frames[0].postMessage({ type: 'dl-open-client', id: cid, tab: 'payments' }, location.origin), id);
  const card = ui.locator(`[data-money-dates="${id}"]`);
  await card.locator('[data-md="profit"]').waitFor();
  // The card is the first thing on the Money > Payments tab.
  assert.ok(await ui.evaluate(cid => { const c = document.querySelector(`[data-money-dates="${cid}"]`); return c.previousElementSibling?.matches('.subtabs, .gtabs'); }, id), tag + ' Money by dates is the first thing under the tabs');
  const tile = async k => num(await card.locator(`[data-md="${k}"] > b`).innerText());
  const setDate = async (sel, v) => { const el = card.locator(sel); await el.fill(v); await el.dispatchEvent('change'); };
  for (const m of MODES) {
    const t = `${tag} ${m.k}`; step = t; console.log('step ' + t);
    if (m.k !== 'all') await card.locator(`[data-df-k="${m.k}"]`).click();
    if (m.at) await setDate('[data-df-at]', m.at);
    if (m.k === 'range') { await setDate('[data-df-from]', m.from); await setDate('[data-df-to]', m.to); }
    if (m.k === 'dates') for (const d of m.dates) {
      // Step the calendar towards the month of d (back or forward) until that day shows.
      for (let i = 0; i < 24 && !(await card.locator(`.df-cal [data-df-day="${d}"]`).count()); i++) {
        const shown = await card.locator('.df-cal [data-df-day]').first().getAttribute('data-df-day');
        await card.locator(`[data-df-view="${d < shown ? -1 : 1}"]`).first().click();
      }
      await card.locator(`.df-cal [data-df-day="${d}"]`).first().click();
    }
    // Tiles = the API for those dates.
    const now = sum(m.p);
    for (const k of KEYS) assert.equal(await tile(k), val(k, now[k]), `${t}: tile ${k}`);
    // Compare with the period before: on by default, the earlier value and the change; off for Pick dates and All time.
    if (m.prev) {
      assert.ok(await card.locator('[data-md-compare]').isChecked(), t + ' compare is on');
      assert.ok(m.prevRe.test(await card.locator('[data-md-prev]').innerText()), t + ' the period before: ' + await card.locator('[data-md-prev]').innerText());
      const before = sum(m.prev);
      for (const k of KEYS) {
        assert.equal(num(await card.locator(`[data-md="${k}"] [data-md-before]`).innerText()), val(k, before[k]), `${t}: before ${k}`);
        const ch = await card.locator(`[data-md="${k}"] [data-md-change]`).innerText(), d = now[k] - before[k];
        if (!d) assert.equal(ch, '±0', `${t}: no change ${k}`);
        else assert.ok(ch.startsWith(d > 0 ? '+' : '-') && Math.abs(num(ch.split('(')[0])) === val(k, Math.abs(d)), `${t}: change ${k} ${ch}`);
      }
    } else {
      assert.equal(await card.locator('[data-md-compare]').count(), 0, t + ' no compare box');
      assert.equal(await card.locator('[data-md-was]').count(), 0, t + ' no earlier values');
      if (m.k === 'dates') assert.equal(await card.locator('[data-md-cmp-off]').count(), 1, t + ' compare is off for picked dates');
    }
    // The breakdown, by each grouping: active periods only, newest first, rows add up to the Total row = the tiles.
    for (const g of ['day', 'week', 'month']) {
      await card.locator(`[data-md-group="${g}"]`).click();
      const keys = await card.locator('[data-md-row]').evaluateAll(trs => trs.map(tr => tr.dataset.mdRow));
      assert.deepEqual(keys, [...keys].sort().reverse(), `${t} by ${g}: newest first`);
      for (const k of ['orders', 'billed', 'fee', 'profit', 'paid', 'cancelled', 'cancelFees']) {
        const total = num(await card.locator(`[data-md-total] [data-md-col="${k}"]`).innerText());
        assert.equal(total, val(k, now[k]), `${t} by ${g}: Total ${k} = the tile`);
        const rows = await card.locator(`[data-md-row] [data-md-col="${k}"]`).evaluateAll(tds => tds.map(td => Number(td.textContent.replace(/[^\d.-]/g, ''))));
        assert.equal(Math.round(rows.reduce((a, b) => a + b, 0) * 100) / 100, total, `${t} by ${g}: rows add up to the Total ${k}`);
      }
      // The breakdown fits the card with no sideways scrolling: a full table on desktop, one small stacked card per period on phones.
      const fit = await card.evaluate(el => {
        const w = el.querySelector('.md-wrap'), tb = el.querySelector('[data-md-table]'), cr = el.getBoundingClientRect(), tr = tb.getBoundingClientRect();
        const cells = [...tb.querySelectorAll('td, th')].filter(c => c.offsetParent).map(c => c.getBoundingClientRect());
        return { scroll: w.scrollWidth - w.clientWidth, out: Math.max(tr.right - cr.right, cr.left - tr.left, ...cells.map(c => Math.max(c.right - cr.right, cr.left - c.left))),
          head: getComputedStyle(tb.querySelector('thead')).display, row: getComputedStyle(tb.querySelector('tbody tr') || tb.querySelector('tfoot tr')).display };
      });
      assert.ok(fit.scroll <= 1 && fit.out <= 1, `${t} by ${g}: the breakdown fits the card, no sideways scroll ${JSON.stringify(fit)}`);
      if (width >= 1000) assert.ok(fit.head !== 'none' && fit.row === 'table-row', `${t} by ${g}: a table on desktop ${JSON.stringify(fit)}`);
      else assert.ok(fit.head === 'none' && fit.row === 'grid', `${t} by ${g}: stacked cards on the phone ${JSON.stringify(fit)}`);
      if (g === 'day') assert.equal(keys.length, new Set(items.filter(x => inP(x.day, m.p)).map(x => x.day)).size, `${t}: one row per day with activity`);
    }
    // The payment cards follow the dates; the statement is tagged All time.
    assert.equal(num(await ui.locator('.pay-cards-head small').innerText()), paidIn(m.p), t + ' payment cards in the dates');
    assert.equal(await ui.locator('[data-md-alltime]').count(), m.p ? 1 : 0, t + ' the statement says All time');
    if (m.k === 'month') {
      step = tag + ' screenshots + Excel';
      // Screenshots of Month with Compare on, auto grouping (by week), then the table; and the Excel download.
      await card.locator('[data-df-k="month"]').click(); // a mode click goes back to the mode's own grouping
      await ui.evaluate(cid => document.querySelector(`[data-money-dates="${cid}"]`).scrollIntoView({ block: 'start' }), id);
      assert.equal(await card.locator('[data-md-group="week"].on').count(), 1, tag + ' a month breaks down by week');
      await page.screenshot({ path: path.join(out, `${tag}-money-by-dates.png`) });
      await ui.evaluate(cid => document.querySelector(`[data-money-dates="${cid}"] .md-by`).scrollIntoView({ block: 'start' }), id);
      await page.screenshot({ path: path.join(out, `${tag}-money-by-dates-table.png`) });
      const [dl] = await Promise.all([page.waitForEvent('download'), card.locator('[data-md-excel]').click()]);
      const file = path.join(out, `${tag}-money-by-dates.xlsx`); await dl.saveAs(file);
      const sheet = unzip(new Uint8Array(await readFile(file))).get('xl/worksheets/sheet1.xml').text;
      const nRows = await card.locator('[data-md-row]').count(), last = (sheet.match(/<row r="(\d+)"/g) || []).pop();
      assert.equal(last, `<row r="${5 + nRows}"`, tag + ' Excel: the rows and then one Total row');
      assert.ok(sheet.includes(lang === 'he' ? 'סה״כ' : '>Total<'), tag + ' Excel has the Total row');
      assert.ok(sheet.includes(`<v>${val('profit', nov.profit)}</v>`), tag + ' Excel Total: our profit');
      assert.ok(sheet.includes(lang === 'he' ? 'תקופה' : '>Period<') && sheet.includes(lang === 'he' ? 'העמלה שלנו' : '>Our fee<'), tag + ' Excel headers in the screen language');
      if (lang === 'he') assert.ok(sheet.includes('rightToLeft="1"'), tag + ' Excel right to left in Hebrew');
      // Hebrew: the card is in Hebrew.
      const text = await card.innerText();
      if (lang === 'he') {
        assert.ok(['כסף לפי תאריכים', 'הרווח שלנו', 'השוואה לתקופה הקודמת', 'פירוט', 'הזמנות שבוצעו', 'דמי ביטול', 'קודם'].every(w => text.includes(w)), tag + ' Hebrew card: ' + text.slice(0, 300));
        assert.ok(!/Money by dates|Our profit|Our fee|Orders placed|Compare with|Breakdown|Before|Period|Pick dates|Go to date|Cancel fees|Admins only|Paid by client|Supplier cost/.test(text), tag + ' no English left: ' + text.slice(0, 400));
      }
      assert.ok(await ui.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ' no sideways scroll');
    }
  }
  // Pick dates screenshot (compare off), then back to All time: no tag, every payment.
  await ui.evaluate(cid => document.querySelector(`[data-money-dates="${cid}"]`).scrollIntoView({ block: 'start' }), id);
  await page.screenshot({ path: path.join(out, `${tag}-money-by-dates-picked.png`) });
  await card.locator('[data-df-k="all"]').click();
  assert.equal(await ui.locator('[data-md-alltime]').count(), 0, tag + ' All time: no tag');
  assert.equal(num(await ui.locator('.pay-cards-head small').innerText()), paidIn(null), tag + ' All time: every payment');
  // The picked dates stay when another client is opened and this one comes back (S.mdates).
  await card.locator('[data-df-k="month"]').click(); await setDate('[data-df-at]', '2026-10-10');
  await page.evaluate(cid => frames[0].postMessage({ type: 'dl-open-client', id: cid, tab: 'payments' }, location.origin), id);
  await card.locator('[data-md="profit"]').waitFor();
  assert.equal(await tile('orders'), 2, tag + ' the dates stay (October)');
  await card.locator('[data-df-k="all"]').click();
  assert.deepEqual(errors, [], tag + ' page errors'); await ctx.close();
}
console.log('PASS admin Money by dates: tiles = API in every mode, Total = tiles by day / week / month, the breakdown fits (table on desktop, stacked cards on phones), period before, payments follow the dates, Excel, EN/HE, 1440 + 390');
await browser.close(); server.close();
process.exit(0);
