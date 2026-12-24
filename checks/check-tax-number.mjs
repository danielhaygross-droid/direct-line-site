// Local check: Etsy's UK VAT text becomes a short tax number in the admin form, and the supplier sees it.
//   node checks/check-tax-number.mjs      (run from the repo root)
// In-memory Postgres (PGlite) + the real API and pages in Chrome. No live data. The client portal: check-customer-edit.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { pg, DB, env, call, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), out = path.join(process.env.CHECKS_OUT || os.tmpdir(), 'direct-line-checks', 'tax-number');
await mkdir(out, { recursive: true });

const { admin, id } = await seed();
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const BOX = 'Please write Etsy’s UK VAT number, 370 6004 28, on your package (use it only for this purpose). This helps ensure that your buyer won’t be charged VAT twice. Make sure to write the value of this order in pounds, £123.17, on your package, too.';
const SHORT = 'UK VAT 370 6004 28, GBP 123.17';
const mk = async (ref, x = {}) => ok(await call('/orders', 'POST', { clientId: id, orderRef: ref, buyerName: 'Jane Doe', destination: 'GB', address1: '1 High Street, London', etsyUrl: 'https://example.com/i', ...x }, admin)).order;
ok(await call('/admin/users', 'POST', { username: 'sup-ada', name: 'Ada', password: 'supplierpass1', role: 'supplier' }, admin));
const sup = (await call('/login', 'POST', { username: 'sup-ada', password: 'supplierpass1' })).cookie;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/test-admin.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<body style=margin:0><iframe name=admin src="/admin/?lang=${url.searchParams.get('lang')}" style="width:100%;height:100vh;border:0"></iframe>`); return; }
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await route(new Request(url, { method: req.method, headers: req.headers, ...(!['GET','HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) }), { db: DB, env });
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    const f = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const data = await readFile(path.join(root, f));
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(f)] || 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const open = async (cookie, width) => {
  const ctx = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' }), i = cookie.indexOf('=');
  await ctx.addCookies([{ name: cookie.slice(0, i), value: decodeURIComponent(cookie.slice(i + 1)), url: base, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(e.message)); return page;
};
const wide = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
try {
  await Promise.all([1440, 390].flatMap(width => [...['en', 'he'].map(async lang => {
    const tag = `admin ${lang} ${width}px`, o = await mk(`ADM-${lang}-${width}`), page = await open(admin, width);
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForFunction(() => window.DLAdminReady); await ui.locator('[data-tab=orders]').first().evaluate(b => b.click()); await ui.locator('[data-filter="all"]').first().click();
    await ui.locator(`[data-open-order="${o.id}"]`).first().click(); await ui.locator(`[data-edit-order="${o.id}"]`).click();
    const label = ui.locator('label:has([name=taxNumber])'), hint = await label.locator('small').innerText();
    assert.match(hint, /VAT.*IOSS/, tag); assert.equal(/[א-ת]/.test(hint), lang === 'he', tag + ' hint language');
    await label.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, `admin-${lang}-${width}-form.png`) });
    await ui.locator('[name=taxNumber]').fill((BOX + '  Using shipping labels purchased from Etsy? We’ll do this all for you.  Learn More').slice(0, 300)); // what a real paste leaves in the box
    await ui.locator('[data-submit]').click();
    const value = ui.locator('dd', { hasText: SHORT }).first(); await value.waitFor({ state: 'attached' });
    // a real click: the panel draws again when the invoices and the chat arrive, and a section opened by script on the old copy is folded in the new one
    await ui.locator('[data-fold="op-details"] > summary').click(); await value.waitFor(); await value.scrollIntoViewIfNeeded();
    assert.equal((await value.innerText()).trim(), SHORT, tag + ' shown in the order panel');
    await page.screenshot({ path: path.join(out, `admin-${lang}-${width}-panel.png`) });
    assert.equal((await DB.prepare('SELECT tax_number FROM client_orders WHERE id=?').bind(o.id).first()).tax_number, SHORT, tag + ' saved');
    assert.equal(await wide(page), false, tag + ' no sideways scroll'); assert.deepEqual(page.errors, [], tag);
    console.log(`PASS ${tag}: pasted VAT text saved short and shown in the order panel`);
  }), ...['en', 'zh'].map(async lang => {
    const tag = `supplier ${lang} ${width}px`, o = await mk(`SUP-${lang}-${width}`, { notes: 'Gold\n' + BOX }), page = await open(sup, width);
    await page.goto(`${base}/supplier/?lang=${lang}#orders`); await page.locator(`[data-open="${o.id}"]:visible`).first().click();
    const value = page.locator('dd', { hasText: SHORT }); await value.waitFor(); await value.scrollIntoViewIfNeeded();
    assert.equal(await value.evaluate(e => e.previousElementSibling.textContent), lang === 'en' ? 'Tax number' : '税号', tag);
    await page.screenshot({ path: path.join(out, `supplier-${lang}-${width}.png`) });
    assert.equal(await wide(page), false, tag + ' no sideways scroll'); assert.deepEqual(page.errors, [], tag);
    console.log(`PASS ${tag}: sees the tax number and value`);
  })]));
} finally { await browser.close(); await new Promise(r => server.close(r)); await pg.close(); }
