// Live QA fixes (9 Dec 2026): supplier top bar on tablets, unnamed products, client messages row.
// Supplier 390-1440 px EN/中文 (no sideways scroll), product names EN/HE 390+1440, messages EN/HE 390+1440.
//   node checks/check-live-qa-fixes.mjs   (run from the repo root). Real SQL on in-memory Postgres (PGlite) + the real screens in Chrome.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'live-qa-fixes');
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



// ---- check body: live QA fixes (9 Dec 2026) ----
const { admin, client } = await seed();
const ok = r => { assert.ok(r.status === 200, JSON.stringify(r.data)); return r.data; };
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };
const store = ok(await call('/client-stores', 'GET', null, client)).stores[0];
const order = ok(await call('/orders', 'POST', { storeId: store.id, orderRef: '4264509782', buyerName: 'Sample Buyer', address1: '1 Sample St', destination: 'US', etsyUrl: 'https://example.com/i', photos: [photo] }, client)).order;
await call('/orders/' + order.id + '/status', 'PUT', { status: 'shipped' }, admin);
await call('/orders/' + order.id, 'PUT', { status: 'shipped' }, admin);
ok(await call('/orders/' + order.id + '/messages', 'POST', { body: 'Hello, can you please check the cost of this order?' }, client));
ok(await call('/orders/' + order.id + '/messages', 'POST', { body: 'Yes, we are on it.' }, admin));
await DB.prepare('UPDATE order_messages SET created_at = created_at - 3 * 86400000').run();  // an older message shows a long date ("Dec 7, 2:40 AM"), like live
// A product saved without a name used to be named after the link's website.
const unnamed = ok(await call('/products', 'POST', { link: 'https://detail.1688.com/offer/777.html', photos: [photo] }, client)).product;
const named = ok(await call('/products', 'POST', { name: 'Leather keychain', link: 'https://detail.1688.com/offer/2', photos: [photo] }, client)).product;
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const errors = [];

// 1. API: no product name is the website any more; real names stay.
const mine = ok(await call('/products', 'GET', null, client)).products;
assert.equal(mine.find(p => p.id === unnamed.id).name, '', 'unnamed product has no website name');
assert.equal(mine.find(p => p.id === named.id).name, 'Leather keychain', 'a real name stays');
console.log('PASS API: a product saved without a name no longer gets the website as its name');

// 2. Client portal + admin: unnamed product shows "Product #id" / "מוצר #id", never the website.
for (const lang of ['en', 'he']) {
  const want = (lang === 'he' ? 'מוצר' : 'Product') + ' #' + unnamed.id;
  for (const w of [390, 1440]) {
    const tag = `${lang}-${w}`, ctx = await session(client, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' client ' + e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/products`); await page.waitForSelector('.mp-name'); await page.waitForTimeout(500);
    const names = await page.locator('.mp-name:visible').allInnerTexts();
    assert.ok(names.includes(want) && names.includes('Leather keychain') && !names.some(n => /1688|detail\./.test(n)), tag + ' client product names: ' + names);
    await page.screenshot({ path: path.join(out, `${tag}-client-products.png`) });
    await page.locator(`.mp-name[data-open-product="${unnamed.id}"]`).first().click(); await page.waitForTimeout(600);
    assert.equal((await page.locator('.drawer.open h2').innerText()).trim(), want, tag + ' product panel title');
    await ctx.close();
    const actx = await session(admin, w), ap = await actx.newPage(); ap.on('pageerror', e => errors.push(tag + ' admin ' + e.message));
    await ap.goto(`${base}/test-admin.html?lang=${lang}`); const ui = ap.frame({ name: 'admin' }); await ui.waitForSelector('[data-tab=products]');
    await ui.locator('[data-tab=products]').first().click(); await ap.waitForTimeout(800);
    const an = await ui.locator('.pq-name b:visible').allInnerTexts();
    assert.ok(an.includes(want) && !an.some(n => /1688|detail\./.test(n)), tag + ' admin product names: ' + an);
    await ap.screenshot({ path: path.join(out, `${tag}-admin-products.png`) });
    await actx.close();
  }
}
console.log('PASS Client portal and admin: an unnamed product shows "Product #id" (EN) / "מוצר #id" (HE), never the website, at 390 and 1440');

// 3. Client messages on phones: the status pill never runs into the date.
for (const lang of ['en', 'he']) {
  for (const w of [390, 1440]) {
    const tag = `${lang}-${w}`, ctx = await session(client, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' messages ' + e.message));
    await page.goto(`${base}/portal/?lang=${lang}#/messages`); await page.waitForSelector('.convo'); await page.waitForTimeout(500);
    const boxes = await page.locator('.convo').first().evaluate(c => { const r = e => e.getBoundingClientRect(); const pill = c.querySelector('b .chip, b span, b i') || c.querySelector('b'); const aside = c.querySelector('aside'); const b = c.querySelector('b'); return { b: [r(b).left, r(b).right], pill: [r(pill).left, r(pill).right, r(pill).top, r(pill).bottom], aside: [r(aside).left, r(aside).right, r(aside).top, r(aside).bottom], row: [r(c).left, r(c).right], over: b.scrollWidth > b.clientWidth + 1 }; });
    const [pl, pr, pt, pb] = boxes.pill, [al, ar, at, ab] = boxes.aside;
    const overlap = Math.min(pr, ar) - Math.max(pl, al) > 1 && Math.min(pb, ab) - Math.max(pt, at) > 1;
    assert.ok(!overlap && !boxes.over && ar <= boxes.row[1] + 1 && al >= boxes.row[0] - 1, tag + ' messages row: status and date apart ' + JSON.stringify(boxes));
    await page.screenshot({ path: path.join(out, `${tag}-client-messages.png`) });
    await ctx.close();
  }
}
console.log('PASS Client messages: the status and the date never overlap (EN/HE, 390 + 1440)');

// 4. Supplier portal on tablets and small laptops: nothing scrolls sideways; language, bell and avatar stay on screen.
for (const lang of ['en', 'zh']) {
  for (const w of [701, 761, 820, 900, 1024, 1100, 1180, 1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(sup, w), page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' supplier ' + e.message));
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.waitForSelector('.sp-top'); await page.waitForTimeout(500);
    const m = await page.evaluate(() => { const r = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; }; const tabs = [...document.querySelectorAll('.sp-nav .sp-tab')].filter(t => t.getClientRects().length).map(t => ({ h: t.getBoundingClientRect().height, lines: Math.round(t.querySelector('span').getBoundingClientRect().height / parseFloat(getComputedStyle(t.querySelector('span')).lineHeight || 16)) })); return { sw: document.documentElement.scrollWidth, iw: innerWidth, lang: r('.sp-lang'), bell: r('.sp-bell'), me: r('.sp-me'), tabs }; });
    assert.ok(m.sw <= m.iw, tag + ' no sideways scroll: page ' + m.sw + ' wide');
    for (const k of ['lang', 'bell', 'me']) assert.ok(m[k] && m[k].left >= 0 && m[k].right <= m.iw + 0.5, tag + ' ' + k + ' on screen ' + JSON.stringify(m[k]));
    assert.ok(m.tabs.every(t => t.h <= 60), tag + ' tab names stay on one or two short lines: ' + JSON.stringify(m.tabs));
    if ([761, 1024, 390].includes(w)) await page.screenshot({ path: path.join(out, `${tag}-supplier-top.png`) });
    await ctx.close();
  }
}
console.log('PASS Supplier portal 390-1440 px (EN/中文): no sideways scroll; language, bell and avatar on screen; tab names fit');
assert.deepEqual(errors, [], 'no page errors');
await browser.close(); server.close(); process.exit(0);
