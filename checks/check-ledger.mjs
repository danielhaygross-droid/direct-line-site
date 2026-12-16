// The one ledger (Erwin, 8 Dec 2026: "proper counting ... every money matter"): every money movement is one row in
// server/ledger.mjs, and the ledger totals must equal the old totals on the same data, for every client and for the
// supplier. Also: the backfill can run again without counting twice, archived payments drop out, transfer costs only
// lower our profit, and the supplier and the client never get our fee or our profit from these routes.
//   node checks/check-ledger.mjs   (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome (admin EN/HE, client EN/HE, supplier EN/中文,
// 1440 and 390 px; screenshots in direct-line-checks/ledger). No live data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, mkdir } from 'node:fs/promises';
import { DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
import { syncLedger, ledgerTotals, supplierLedger, clientLedgerMonths, profitMonths } from '../server/ledger.mjs';
import { sendStatement, sharePayments } from '../server/supplier-portal.mjs';
import { moneyMonths } from '../server/money-overview.mjs';

const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const r2 = n => Math.round(Number(n || 0) * 100) / 100;
const { admin, client, id } = await seed();
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const mk = async (who, st, ref, cost, date) => {
  const o = ok(await call('/orders', 'POST', { storeId: st.id, orderRef: ref, orderDate: date, buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, who)).order;
  ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin));
  return (await call('/orders', 'GET', null, who)).data.orders.find(x => x.id === o.id);
};
// Client one: 4 orders over Sep-Nov, a payment for two of them, one paid order cancelled with a cancellation fee
// (our fee kept), a refund, a subscription month on the bill.
const A = await mk(client, store, 'L-1', 20, '2026-09-10'), B = await mk(client, store, 'L-2', 30, '2026-10-05');
const C = await mk(client, store, 'L-3', 15, '2026-10-06'), D = await mk(client, store, 'L-4', 12, '2026-11-02');
ok(await call('/admin/payments', 'POST', { clientId: id, amount: A.price + B.price, paidAt: '2026-10-20', method: 'Bank transfer', orderIds: [A.id, B.id] }, admin));
await DB.prepare('UPDATE client_orders SET supplier_cancel_fee=5 WHERE id=?').bind(B.id).run();
ok(await call('/orders/' + B.id + '/request-cancellation', 'POST', { reason: 'Store suspended' }, client)); ok(await call('/orders/' + B.id + '/approve-cancellation', 'POST', {}, admin));
ok(await call('/admin/refunds', 'POST', { clientId: id, amount: 10, date: '2026-10-27', method: 'Bank transfer' }, admin));
ok(await call('/admin/settings', 'POST', { subscription_usd: '8' }, admin));
// Fixed trial dates (not relative to today): the subscription always bills from 5 Dec 2026, so its ledger charge lands
// on 5 Dec — in December, before the last supplier payment (8 Dec). Relative dates (trialEnd = yesterday) made the
// charge drift to a December day after the 8th once the date rolled past 8 Dec, which the month-based cross-check on
// "left after the last payment" below could not see, so the check failed by one subscription ($8) every day after.
ok(await call('/admin/users/' + id, 'POST', { subStatus: 'bill', trialStart: '2026-11-05', trialEnd: '2026-12-05' }, admin));
// Client two: one order, paid, then a payment archived (must drop out of every total).
const made = ok(await call('/admin/users', 'POST', { username: 'ledgertwo', name: 'Second Client', password: 'clientpass123', role: 'client' }, admin));
const two = { id: made.id, client: (await call('/login', 'POST', { username: 'ledgertwo', password: 'clientpass123' })).cookie };
{ const t = ok(await call('/terms', 'GET', null, two.client)); ok(await call('/terms/accept', 'POST', { version: t.policy.version, accepted: true }, two.client)); }
const store2 = ok(await call('/client-stores', 'GET', null, two.client)).stores[0];
const E = await mk(two.client, store2, 'M-1', 40, '2026-11-15');
ok(await call('/admin/payments', 'POST', { clientId: two.id, amount: E.price, paidAt: '2026-11-20', method: 'Bank transfer', orderIds: [E.id] }, admin));
const gone = ok(await call('/admin/payments', 'POST', { clientId: two.id, amount: 99, paidAt: '2026-11-21', method: 'Bank transfer' }, admin));
const goneId = gone.id ?? gone.payment?.id;
assert.ok(goneId, 'payment id: ' + JSON.stringify(gone));
ok(await call('/admin/payments/' + goneId + '/delete', 'POST', {}, admin));
// The supplier paid us twice ($80 then $7); one more recorded by mistake and archived.
ok(await call('/admin/supplier-share', 'POST', { amount: 80, paidAt: '2026-11-06', note: 'November' }, admin));
ok(await call('/admin/supplier-share', 'POST', { amount: 7, paidAt: '2026-12-08', note: 'December' }, admin));
const wrong = ok(await call('/admin/supplier-share', 'POST', { amount: 500, paidAt: '2026-12-08', note: 'typo' }, admin));
ok(await call('/admin/supplier-share/' + wrong.id + '/archive', 'POST', {}, admin));

// 1. The backfill runs twice without new rows.
await syncLedger(DB); const n1 = Number((await DB.prepare('SELECT COUNT(*) AS n FROM ledger').first()).n);
await syncLedger(DB); const n2 = Number((await DB.prepare('SELECT COUNT(*) AS n FROM ledger').first()).n);
assert.ok(n1 > 0 && n1 === n2, `backfill is idempotent (${n1} then ${n2} rows)`);
console.log('PASS backfill runs again without double rows:', n1);

// 2. Per client: ledger billed / paid / refunded = the account statement the client sees (clientSummary via /me).
for (const [cookie, cid, name] of [[client, id, 'client one'], [two.client, two.id, 'client two']]) {
  const s = ok(await call('/me', 'GET', null, cookie)).summary, t = await ledgerTotals(DB, cid);
  const billed = r2((t.billed || 0) + (t.adjustment || 0) + (t.subscription || 0));
  assert.equal(billed, r2(s.billed), `${name}: ledger billed ${billed} = statement billed ${s.billed}`);
  assert.equal(r2(t.client_payment || 0), r2(s.paid), `${name}: paid`);
  assert.equal(r2(t.refund || 0), r2(s.refunded || 0), `${name}: refunded`);
  const months = await clientLedgerMonths(DB, cid), last = months[months.length - 1];
  assert.equal(r2(last.balance), r2(s.outstanding), `${name}: running balance ${last.balance} = still owed ${s.outstanding}`);
  for (const m of months) assert.equal(r2(m.owed), r2(m.billed - m.paid + m.refunds), `${name} ${m.month}: owed = billed - paid + refunds`);
}
console.log('PASS each client: ledger billed, paid, refunded and balance = the account statement');

// 3. All clients by month: paid and refunds per month = moneyMonths (the admin Overview chart).
{
  const mm = await moneyMonths(DB), lm = await clientLedgerMonths(DB);
  for (const m of mm) {
    const l = lm.find(x => x.month === m.month) || { paid: 0, refunds: 0 };
    assert.equal(r2(l.paid), r2(m.paid), m.month + ' paid'); assert.equal(r2(l.refunds), r2(m.refunds), m.month + ' refunds');
  }
  assert.ok(!lm.some(m => m.paid === 99 || m.paid === 99 + E.price), 'the archived $99 payment is not counted');
}
console.log('PASS all clients: paid and refunds per month = the Overview money chart');

// 4. Supplier: the statement from the ledger = the old statement (orders + subscriptions), months and all.
{
  const pays = await sharePayments(DB), paid = r2(pays.reduce((n, p) => n + p.amount, 0));
  assert.equal(paid, 87, 'archived supplier payment left out');
  const old = await sendStatement(DB, paid, 1), now = await supplierLedger(DB);
  assert.deepEqual(now.all, old.all, 'all time: ' + JSON.stringify([now.all, old.all]));
  assert.deepEqual(now.months, old.months, 'every month');
  assert.equal(now.paidAhead, old.paidAhead); assert.equal(now.paidIn, 87);
  // Payments newest first, each with the months it paid (oldest first) adding up to the payment.
  assert.deepEqual(now.payments.map(p => [p.date, p.amount]), [['2026-12-08', 7], ['2026-11-06', 80]]);
  for (const p of now.payments) assert.equal(r2(p.covers.reduce((n, c) => n + c.amount, 0)), p.amount, 'covers add up: ' + JSON.stringify(p));
  assert.equal(now.payments[1].covers[0].month, now.months[now.months.length - 1].month, 'the first payment starts with the oldest month');
  const months = [...now.months].reverse(); let left = 87;
  for (const m of months) { const want = r2(Math.min(m.total, left)); assert.equal(m.paid, want, m.month + ' paid oldest first'); left = r2(left - want); }
  assert.equal(r2(now.payments[0].leftAfter), r2(now.all.total - 87 - now.months.filter(m => m.month > '2026-12').reduce((n, m) => n + m.total, 0)), 'left after the last payment');
}
console.log('PASS supplier: ledger statement = old statement; each payment shows the months it paid, oldest first');

// 5. Profit per month = fees + share + subscriptions - transfer costs; a transfer cost changes only the profit.
{
  const before = await supplierLedger(DB);
  const tc = ok(await call('/admin/ledger/transfer-cost', 'POST', { amount: 7, date: '2026-12-08', note: 'WorldFirst' }, admin));
  assert.equal((await call('/admin/ledger/transfer-cost', 'POST', { amount: 0, date: '2026-12-08' }, admin)).status, 400);
  const after = await supplierLedger(DB); assert.deepEqual(after.months, before.months, 'a transfer cost does not change what the supplier owes');
  const pm = await profitMonths(DB);
  for (const m of pm) assert.equal(r2(m.profit), r2(m.fees + m.share + m.subscriptions - m.transferCosts), m.month + ' profit adds up');
  const dec = pm.find(m => m.month === '2026-12'); assert.equal(dec.transferCosts, 7);
  const sum = k => r2(pm.reduce((n, m) => n + m[k], 0));
  assert.equal(r2(sum('fees') + sum('share') + sum('subscriptions')), r2(before.all.total), 'profit before costs = everything the supplier owes us');
  ok(await call('/admin/ledger/transfer-cost/' + tc.id + '/archive', 'POST', {}, admin));
  assert.equal((await profitMonths(DB)).find(m => m.month === '2026-12')?.transferCosts || 0, 0, 'archived cost drops out');
  const api = ok(await call('/admin/ledger', 'GET', null, admin));
  assert.ok(api.supplier.payments.length === 2 && api.profit.length && api.clients.length, 'admin ledger route');
}
console.log('PASS profit = fees + share + subscriptions - transfer costs; transfer costs never reach the supplier side');

// 6. Nothing leaks: the client gets 403, the supplier billing has payments + months but no profit / transfer costs.
assert.equal((await call('/admin/ledger', 'GET', null, client)).status, 403, 'clients cannot read the ledger');
{
  const su = ok(await call('/admin/users', 'POST', { username: 'ledgersup', name: 'Supplier', password: 'supplierpass1', role: 'supplier' }, admin));
  const sc = (await call('/login', 'POST', { username: 'ledgersup', password: 'supplierpass1' })).cookie;
  const b = ok(await call('/supplier/billing', 'GET', null, sc)), txt = JSON.stringify(b);
  assert.ok(su && b.statement.payments.length === 2 && b.statement.payments[0].covers.length, 'supplier sees each payment and its months');
  assert.ok(!/transferCost|profit|commission/i.test(txt), 'no transfer costs / profit / commission in the supplier billing');
  assert.equal((await call('/admin/ledger', 'GET', null, sc)).status >= 400, true, 'the supplier cannot read the admin ledger');
}
console.log('PASS the ledger stays admin-only; the supplier sees its payments and month totals only');

// 7. The screens: every new list and graph shows the ledger's numbers (EN/HE admin + client, EN/中文 supplier, 1440 + 390).
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'ledger');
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
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };
const L = await supplierLedger(DB), P = await profitMonths(DB), profitAll = r2(P.reduce((n, m) => n + m.profit, 0));
const fmt = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const noScroll = async (fr, tag) => assert.ok(await fr.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + ': no sideways scroll');
const supCookie = (await call('/login', 'POST', { username: 'ledgersup', password: 'supplierpass1' })).cookie;
for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
  const tag = `${lang}-${width}`, errors = [];
  // Admin: Fees & settings > Supplier
  let ctx = await session(admin, width), page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); let ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=settings]');
  await ui.locator('[data-tab=settings]').click(); await ui.waitForSelector('.set-tabs'); await ui.locator('[data-set-tab=team]').click();
  await ui.waitForSelector('[data-share] .lg-pays'); await ui.waitForSelector('[data-share-chart] svg');
  const st = await ui.locator('[data-share]').innerText();
  assert.ok(st.includes(fmt(87)) && st.includes(fmt(80)) && st.includes(fmt(7)), tag + ' settings: payments and total paid: ' + st.slice(0, 300));
  assert.equal(await ui.locator('[data-share] [data-ledger-pay]').count(), 2, tag + ' two payments listed');
  const chips = await ui.locator('[data-ledger-pay] .lg-chip').allInnerTexts();
  const chipSum = r2(chips.reduce((n, c) => n + Number((/\$([\d,.]+)/.exec(c) || [])[1]?.replace(/,/g, '') || 0), 0));
  assert.equal(chipSum, 87, tag + ' the months each payment paid add up to the payments: ' + chips.join(' | '));
  assert.equal(await ui.locator('#cost-form, [data-ledger-cost]').count(), 0, tag + ' no transfer costs on screen (Erwin, 9 Dec 2026)');
  assert.ok(!/Transfer cost|עלויות העברה/i.test(st), tag + ' no transfer cost words');
  { const left = await ui.locator('[data-share] [data-ledger-pay] .lg-left').first().innerText(); assert.match(left, lang === 'he' ? /נשאר לשלוח אחרי התשלום הזה/ : /Still to send after this payment/, tag + ' still to send on each payment: ' + left);
    if (lang === 'he') assert.match(await ui.locator('[data-share] .lg-covers').first().innerText(), /שולם עבור/, tag + ' paid for in Hebrew'); }
  await ui.locator('[data-share]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-admin-settings.png`) });
  await noScroll(ui, tag + ' admin settings');
  // Admin: Overview
  await ui.locator('[data-tab=overview]').click(); await ui.waitForSelector('[data-profit-chart] svg'); await ui.waitForSelector('[data-clients-ledger-chart] svg');
  const sum = await ui.locator('[data-profit-sum]').innerText();
  assert.ok(sum.includes(fmt(profitAll)), tag + ' overview profit = ledger profit ' + profitAll + ': ' + sum);
  assert.ok((await ui.locator('[data-ledger-supplier]').innerText()).includes(fmt(87)), tag + ' overview: paid by the supplier');
  await ui.locator('[data-ledger-profit]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-admin-overview-profit.png`) });
  await ui.locator('[data-ledger-supplier]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-admin-overview-supplier.png`) });
  await noScroll(ui, tag + ' admin overview');
  // Admin: one client's Money > Payments
  await ui.locator('[data-tab=clients]').click(); await ui.waitForTimeout(300);
  await page.evaluate(cid => frames[0].postMessage({ type: 'dl-open-client', id: cid, tab: 'payments' }, location.origin), id);
  await ui.waitForSelector(`[data-client-ledger="${id}"] svg`); // the chart keys render after the svg; reading at once was flaky in CI (17 Dec)
  await ui.waitForFunction(i => /Billed|חויב/.test(document.querySelector(`[data-client-ledger="${i}"]`)?.innerText || ''), id);
  const cl = await ui.locator(`[data-client-ledger="${id}"]`).innerText();
  assert.ok(/Billed|חויב/.test(cl) && /Still owed|עוד חוב/.test(cl), tag + ' client panel chart keys: ' + cl.slice(0, 200));
  await page.screenshot({ path: path.join(out, `${tag}-admin-client.png`) });
  assert.deepEqual(errors, [], tag + ' admin errors'); await ctx.close();
  // Client portal: Payments > Payment history
  ctx = await session(client, width); page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/portal/?lang=${lang}#/payments?tab=history`); await page.waitForSelector('[data-client-ledger-chart] svg');
  const pc = await page.locator('[data-client-ledger-chart]').innerText();
  const months = await clientLedgerMonths(DB, id), billedAll = r2(months.reduce((n, m) => n + m.billed, 0));
  assert.ok(pc.includes(fmt(billedAll)) || pc.includes(fmt(months.filter(m => m.month >= months[Math.max(0, months.length - 12)].month).reduce((n, m) => n + m.billed, 0))), tag + ' client chart billed total ' + billedAll + ': ' + pc.slice(0, 250));
  const owedNow = (/(?:Still owed|עוד חוב)\s*\$([\d,.]+)/.exec(pc) || [])[1];
  assert.equal(Number(owedNow), r2(months[months.length - 1].balance), tag + ' Still owed shows the latest balance, not a sum: ' + pc.slice(0, 250));
  assert.ok(!/fee|commission|supplier|עמלה|ספק/i.test(pc), tag + ' client chart: no fee / supplier words: ' + pc);
  await page.locator('[data-client-ledger-chart]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-client-payments.png`) });
  await noScroll(page, tag + ' client payments');
  assert.deepEqual(errors, [], tag + ' client errors'); await ctx.close();
  // Supplier: Billing (EN, and 中文 instead of Hebrew)
  const sl = lang === 'he' ? 'zh' : 'en', stag = `${sl}-${width}`;
  ctx = await session(supCookie, width); page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/supplier/?lang=${sl}#billing`); await page.waitForSelector('[data-ledger-pays] .lg-pays'); await page.waitForSelector('[data-supplier-ledger-chart] svg');
  const sp = await page.locator('[data-ledger-pays]').innerText();
  assert.ok(sp.includes(fmt(80)) && sp.includes(fmt(7)) && sp.includes(fmt(87)), stag + ' supplier sees each payment: ' + sp.slice(0, 300));
  if (sl === 'zh') assert.ok(sp.includes('您付给 Direct Line 的款项') && sp.includes('支付的月份') && sp.includes('应付 Direct Line'), stag + ' 中文: ' + sp.slice(0, 300));
  assert.ok(!/profit|transfer cost|commission|利润/i.test(await page.locator('body').innerText()), stag + ' no profit or transfer costs for the supplier');
  await page.locator('[data-ledger-pays]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${stag}-supplier-billing.png`) });
  await noScroll(page, stag + ' supplier billing');
  assert.deepEqual(errors, [], stag + ' supplier errors'); await ctx.close();
}
console.log('PASS screens: admin settings + overview + client panel, client Payments, supplier Billing show the ledger numbers (EN/HE/中文, 1440 + 390)');
await browser.close(); server.close();
process.exit(0);
