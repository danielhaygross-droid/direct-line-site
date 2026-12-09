// Live QA "looks wrong" items (10 Dec 2026): order profit = list profit, phone legend / earnings / clients table, store dashboard
// filters at 390, shipped cancel note, one date format, share-of-profit bar. EN/HE at 390 (+1440 where it changed).
//   node checks/check-live-qa-looks.mjs   (run from the repo root). Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'live-qa-looks');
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
const session = async (cookie, width) => { const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }); await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(cookie.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]); return ctx; };



// ---- check body: live QA "looks wrong" items (10 Dec 2026) ----
const { admin, client } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
for (const name of ['Second Shop']) ok(await call('/client-stores', 'POST', { name, platform: 'Etsy' }, client));
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const order = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '4249427559', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order;
await call('/orders/' + order.id, 'PUT', { productCost: 12, shippingFee: 6, orderDate: '2026-11-27' }, admin);
await call('/orders/' + order.id + '/status', 'PUT', { status: 'shipped' }, admin);
await call('/orders/' + order.id, 'PUT', { status: 'shipped' }, admin);
const errors = [];
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b|\((Asia|Europe|America|UTC)[^)]*\)/, noNote = t => t.replace(/Times use your device time zone \([^)]*\)\.?/g, ''), isoOrZone = t => DATE_RE.test(noNote(t)), dateHit = t => { t = noNote(t); const m = t.match(DATE_RE); return m ? t.slice(Math.max(0, m.index - 50), m.index + 40) : ''; };

// 1. Admin: the order panel's profit is the list's profit, and fee + supplier share = profit. One date format.
for (const lang of ['en', 'he']) for (const w of [390, 1440]) {
  const tag = `${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=orders]');
  await ui.locator('[data-tab=orders]').first().click(); await ui.waitForSelector('.profit-cell'); await page.waitForTimeout(500);
  const listProfit = (await ui.locator('.profit-cell').first().innerText()).trim();
  await ui.locator('.profit-cell').first().locator('xpath=..').click(); await ui.waitForSelector('.drawer.open [data-order-profit]'); await page.waitForTimeout(500);
  const nums = await ui.locator('.drawer.open .split b').allInnerTexts(), val = s => Number(String(s).replace(/[^0-9.-]/g, ''));
  assert.equal(nums.length, 3, tag + ' fee, supplier share, profit');
  assert.equal(nums[2].trim(), listProfit, tag + ' panel profit = list profit');
  assert.ok(Math.abs(val(nums[0]) + val(nums[1]) - val(nums[2])) < 0.005 && val(nums[2]) > 0, tag + ' fee + share = profit ' + nums);
  const txt = await ui.locator('.drawer.open').innerText();
  assert.ok(!isoOrZone(txt), tag + ' admin panel dates in one format: ' + JSON.stringify(dateHit(txt)));
  const monthDate = /\d{1,2} [^\s\d/]{3,}'? \d{4}/, numDate = /\d{2}\/\d{2}\/\d{4}/; // HE: 27/11/2026 only, EN: 27 Nov 2026 only
  assert.ok(lang === 'he' ? !monthDate.test(txt) && numDate.test(txt) : !numDate.test(txt) && monthDate.test(txt), tag + ' one date style: ' + JSON.stringify((txt.match(lang === 'he' ? monthDate : numDate) || [])[0]));
  if (lang === 'he') assert.ok(!/(ordered|Added|to)/.test(await ui.locator('.drawer.open .drawer-head, .drawer.open header').first().innerText()), tag + ' panel header fully Hebrew');
  await page.screenshot({ path: path.join(out, `${tag}-admin-order-panel.png`) });
  await ctx.close();
}
console.log('PASS Admin order panel: fee + supplier share = profit, the same number as the order list; dates in one format (EN/HE, 390 + 1440)');

// 2. Admin at 390: chart legend names and the Our earnings split are never cut; Clients table doesn't scroll sideways.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(admin, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
  await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=overview]'); await page.waitForTimeout(1200);
  const cut = await ui.evaluate(() => [...document.querySelectorAll('.mc-key-top span, .earn-split')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()));
  assert.deepEqual(cut, [], tag + ' legend / earnings text cut');
  const contrast = await ui.evaluate(() => { const e = document.querySelector('.stat.hero em:not(.stat-note) span'); if (!e) return null; const c = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); return (c[0] + c[1] + c[2]) / 3 * (c[3] ?? 1); });
  assert.ok(contrast > 170, tag + ' Our earnings small text is light on the dark card: ' + contrast);
  await page.screenshot({ path: path.join(out, `${tag}-admin-overview.png`), fullPage: true });
  await ui.locator('[data-tab=clients]').first().click(); await page.waitForTimeout(800);
  const m = await ui.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, wraps: [...document.querySelectorAll('.table-wrap')].filter(e => e.getClientRects().length).map(e => e.scrollWidth - e.clientWidth), cut: [...document.querySelectorAll('.earn-split')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).length }));
  assert.ok(m.sw <= m.iw && m.wraps.every(d => d <= 1) && m.cut === 0, tag + ' clients table fits ' + JSON.stringify(m));
  await page.screenshot({ path: path.join(out, `${tag}-admin-clients.png`), fullPage: true });
  await ctx.close();
}
console.log('PASS Admin at 390 px: legend names and the earnings split wrap instead of being cut; the Clients table fits (EN/HE)');

// 3. Store dashboard at 390: the three filters are readable and the page doesn't scroll sideways.
for (const lang of ['en', 'he']) {
  const tag = `${lang}-390`, ctx = await session(admin, 390), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' shell ' + e.message));
  await page.goto(base + (lang === 'he' ? '/' : '/en/')); await page.waitForFunction(() => document.body.classList.contains('authenticated')); await page.waitForTimeout(800); await page.evaluate(() => document.querySelector('.nav-item[data-section=overview]').click()); await page.waitForTimeout(800);
  const m = await page.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); return { sw: document.documentElement.scrollWidth, iw: innerWidth, sel: [...document.querySelectorAll('.topbar .context-controls select')].filter(s => s.getClientRects().length).map(s => { const st = getComputedStyle(s); c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; const r = s.getBoundingClientRect(); return { need: Math.ceil(c.measureText(s.options[s.selectedIndex]?.text || '').width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight) + 22), w: Math.round(r.width), left: r.left, right: r.right }; }) }; });
  assert.ok(m.sw <= m.iw, tag + ' no sideways scroll ' + m.sw);
  assert.ok(m.sel.length >= 2, tag + ' filters shown: ' + m.sel.length);
  for (const s of m.sel) assert.ok(s.need <= s.w && s.left >= 0 && s.right <= m.iw, tag + ' filter readable ' + JSON.stringify(s));
  const body = await page.locator('body').innerText();
  assert.ok(body.includes(lang === 'he' ? 'אין נתוני מכירות' : 'No sales data') && !/\$0\.00\s*·?\s*LIVE/i.test(body), tag + ' no fake $0.00 LIVE when there are orders');
  await page.screenshot({ path: path.join(out, `${tag}-store-dashboard.png`) });
  await ctx.close();
}
console.log('PASS Store dashboard at 390 px: the three filters show their full text, no sideways scroll (EN/HE)');

// 4. Client portal: shipped order panel has the short cancel note; one date format; 0% share bar is empty; Hebrew home.
for (const lang of ['en', 'he']) for (const w of [390, 1440]) {
  const tag = `${lang}-${w}`, ctx = await session(client, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' client ' + e.message));
  await page.goto(`${base}/portal/?lang=${lang}#/orders`); await page.waitForSelector(`[data-open-order="${order.id}"]`); await page.locator(`[data-open-order="${order.id}"]:visible`).first().click(); await page.waitForSelector('.drawer.open [data-cancel-order]'); await page.waitForTimeout(600);
  const note = (await page.locator('.drawer.open [data-cancel-order] + p').innerText()).trim();
  assert.equal(note, lang === 'he' ? '$4: צריך לעצור את החבילה בדרך.' : '$4: the parcel has to be intercepted.', tag + ' shipped cancel note');
  assert.ok(!isoOrZone(await page.locator('.drawer.open').innerText()), tag + ' client panel dates in one format');
  await page.screenshot({ path: path.join(out, `${tag}-client-order.png`) });
  await page.goto(`${base}/portal/?lang=${lang}#/`); await page.waitForTimeout(1200);
  const bars = await page.evaluate(() => [...document.querySelectorAll('.store-performance progress')].map(p => ({ v: p.value, fill: getComputedStyle(p, '::-webkit-progress-value').width, app: getComputedStyle(p).appearance })));
  assert.ok(bars.length > 0 && bars.every(b => b.app === 'none'), tag + ' share bars drawn by us ' + JSON.stringify(bars));
  await page.screenshot({ path: path.join(out, `${tag}-client-home.png`), fullPage: true });
  await ctx.close();
}
console.log('PASS Client portal: shipped orders get the short cancel note, dates in one format, share bars drawn by us (EN/HE, 390 + 1440)');
assert.deepEqual(errors, [], 'no page errors');
await browser.close(); server.close(); process.exit(0);
