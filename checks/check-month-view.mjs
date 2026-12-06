// Check: the time picker on each admin card (6 Dec 2026: every card its own period: all time, a month or chosen days),
// the supplier's payments counted for the oldest earnings first (admin card, By month table, supplier statement), and the
// client portal's period picker.
//   node checks/check-month-view.mjs      (run from the repo root)
// Real SQL on in-memory Postgres (PGlite) + the real admin screens in Chrome. No live data.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { pg, DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'month-view');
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
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream', 'content-security-policy': "default-src 'self'; connect-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'" });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 } }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };

const { admin, client, id } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const png = await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url));
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + png.toString('base64') };
const mk = async (ref, date, cost, extra = {}) => {
  const o = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: ref, orderDate: date, buyerName: 'Sample', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo], sellingPrice: 50, etsyFee: 5, ...extra }, client)).order;
  ok(await call('/orders/' + o.id, 'PUT', { productCost: cost, shippingFee: 0 }, admin)); return o;
};
const today = new Date(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const thisMonth = iso(today).slice(0, 7), prev = new Date(today.getFullYear(), today.getMonth() - 1, 15), prevMonth = iso(prev).slice(0, 7);
await mk('SEP-1', prevMonth + '-03', 20); await mk('SEP-2', prevMonth + '-20', 25);      // last month: 2 orders, profit (45-20)+(45-25) = 45
await mk('NOW-1', iso(today), 30);                                                       // this month: 1 order, profit 15
const prevDays = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate();
// The supplier paid us $4: last month earned $6 (2 x ($2 fee + $1 share)), this month $3, so the oldest first gives
// last month $4 paid / $2 to receive and this month nothing paid yet. The supplier sees the same in its statement.
ok(await call('/admin/supplier-share', 'POST', { amount: 4, paidAt: iso(today) }, admin));
{
  const st = ok(await call('/supplier/billing', 'GET', null, admin)).statement;
  assert.deepEqual(st.months.map(m => [m.month, m.total, m.paid, m.toSend]), [[thisMonth, 3, 0, 3], [prevMonth, 6, 4, 2]], 'statement: oldest month paid first');
  assert.deepEqual([st.all.total, st.all.paid, st.all.toSend, st.paidAhead], [9, 4, 5, 0]);
  assert.equal(st.months.reduce((n, m) => n + m.toSend, 0), st.all.toSend, 'the months add up');
}
const flat = s => s.replace(/\s+/g, ' ').trim();

try {
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `${lang}-${width}`;
    // Admin: the four cards for one month.
    let ctx = await session(admin, width), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-kpi-period=earnings] option[value="all"]', { state: 'attached' });
    assert.equal(await ui.locator('[data-kpi-month]').count(), 0, tag + ' no shared month picker any more');
    for (const k of ['clients', 'orders', 'unpaid', 'earnings']) assert.deepEqual(await ui.locator(`[data-kpi-period=${k}] option`).evaluateAll(o => o.map(x => x.value)), ['all', 'dates', thisMonth, prevMonth], tag + ' picker on ' + k);
    const cards = async () => ui.locator('[data-kpis] .stat strong').allInnerTexts(), pick = async (k, v) => { await ui.locator(`[data-kpi-period=${k}]`).selectOption(v); await page.waitForTimeout(200); };
    const usd = s => Math.round(Number(s.replace(/[^\d.]/g, '')) * 100);
    const allTime = await cards(); assert.equal(allTime[1], '3', tag + ' all time: 3 orders'); assert.equal(allTime[3], '$9.00', tag + ' all time earnings');
    // Each card on its own period.
    await pick('orders', prevMonth); let c = await cards();
    assert.deepEqual([c[0], c[1], c[2], c[3]], [allTime[0], '2', allTime[2], allTime[3]], tag + ' only Orders changed: last month 2 orders');
    await pick('earnings', prevMonth); c = await cards(); assert.equal(c[3], '$6.00', tag + ' fees 2 x $2 + supplier share 2 x $1');
    if (lang === 'en') assert.match(flat(await ui.locator('[data-kpi-card=earnings]').innerText()), /\$4\.00 paid to us by the supplier · \$2\.00 still to receive/, tag + ' last month: the supplier paid the oldest first');
    await pick('clients', prevMonth); c = await cards(); assert.equal(c[0], '1', tag + ' clients with orders last month');
    // Not paid yet per period: last month + this month = all time (nothing paid, no credit).
    await pick('unpaid', prevMonth); const owedPrev = usd((await cards())[2]); await pick('unpaid', thisMonth); const owedNow = usd((await cards())[2]);
    assert.ok(owedPrev > 0 && owedNow > 0); assert.equal(owedPrev + owedNow, usd(allTime[2]), tag + ' not paid yet: the months add up to all time');
    await page.screenshot({ path: path.join(out, `${tag}-admin.png`) });
    // Chosen days: the 1st to the 10th of last month = SEP-1 only: $2 fee + $1 share.
    await pick('earnings', 'dates'); await ui.waitForSelector('[data-kpi-dates]');
    await ui.locator('[data-kd-from]').fill(prevMonth + '-01'); await ui.locator('[data-kd-to]').fill(prevMonth + '-10');
    await page.screenshot({ path: path.join(out, `${tag}-admin-dates.png`) });
    await ui.locator('[data-kpi-dates] button[type=submit]').click(); await page.waitForTimeout(200);
    c = await cards(); assert.equal(c[3], '$3.00', tag + ' chosen days'); assert.equal(await ui.locator('[data-kpi-dates]').count(), 0);
    assert.equal(await ui.locator('[data-kpi-period=earnings]').inputValue(), `${prevMonth}-01~${prevMonth}-10`, tag + ' the days show in the picker');
    // By month in the earnings window (all time): each month earned / paid to us / still to receive, adding up.
    await pick('earnings', 'all'); await ui.locator('[data-kpi-card=earnings]').click(); await ui.waitForSelector('.kw-tbl');
    const rows = await ui.locator('.kw-tbl tbody tr').evaluateAll(tr => tr.map(r => [...r.querySelectorAll('td')].slice(1).map(td => td.textContent.trim())));
    assert.deepEqual(rows, [['$3.00', '$0.00', '$3.00'], ['$6.00', '$4.00', '$2.00']], tag + ' by month, newest first');
    assert.deepEqual(await ui.locator('.kw-tbl tfoot td').allInnerTexts(), ['$9.00', '$4.00', '$5.00'], tag + ' by month total = the card');
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, `${tag}-admin-by-month.png`) });
    await page.keyboard.press('Escape');
    await page.reload(); const ui2 = page.frame({ name: 'admin' }); await ui2.waitForSelector('[data-kpi-period=orders] option[value="all"]', { state: 'attached' });
    assert.deepEqual([await ui2.locator('[data-kpi-period=orders]').inputValue(), await ui2.locator('[data-kpi-period=earnings]').inputValue()], [prevMonth, 'all'], 'remembered per card');
    assert.deepEqual(errors, [], tag); await ctx.close();
    // Client portal: pick last month in the Period picker: the cards follow (the per-day bars were removed 29 Oct 2026).
    ctx = await session(client, width); page = await ctx.newPage(); errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/home`); await page.reload(); await page.waitForSelector('[data-period-form] [name=period]');
    await page.locator('[data-period-form] [name=period]').first().selectOption('m:' + prevMonth); await page.waitForTimeout(400);
    assert.ok(prevDays > 27); if (lang === 'en') assert.match(await page.locator('.stats .stat', { hasText: /profit/i }).first().innerText(), /\$45\.00/, tag + ' profit for the month');
    await page.locator('.stats').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `${tag}-portal.png`) });
    assert.deepEqual(errors, [], tag); await ctx.close(); console.log('PASS', tag);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
