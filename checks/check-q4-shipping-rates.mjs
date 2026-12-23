// Shipping calculator with the supplier's Q4 peak rates (+$1/kg until 1 Jan 2027; supplier message 1 Dec 2026).
//   node checks/check-q4-shipping-rates.mjs   (run from the repo root)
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
const root = path.resolve(here, '../dist'), out_ = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'q4-shipping-rates');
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
const photo = { filename: 'p.png', data: 'data:image/png;base64,' + (await readFile(new URL('./fixtures/en-1440-light-agreement.png', import.meta.url))).toString('base64') };

const { admin } = await seed();
const flat = s => s.replace(/\s+/g, ' ');
try {
  for (const lang of ['en', 'he']) for (const w of [1440, 390]) {
    const tag = `${lang}-${w}`, ctx = await session(admin, w), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    await ui.waitForSelector('[data-tab=calculator]'); await ui.locator('[data-tab=calculator] >> visible=true').first().click();
    await ui.waitForSelector('[data-calc]'); await ui.locator('[data-sc-more] > summary').click();
    const calc = ui.locator('[data-calc]'), out = ui.locator('[data-calc-out]');
    const run = async (c, k, kg) => { await calc.locator('[name=country]').selectOption(c); await calc.locator('[name=category]').selectOption(k); await calc.locator('[name=weight]').fill(String(kg)); await ui.waitForTimeout(150); return flat(await out.innerText() + ' ' + await ui.locator('[data-sc-how]').innerText()); };
    // The supplier's own Q4 examples (1 Dec 2026).
    assert.match(await run('US', 'general', 0.1), /\$5\.90/, tag + ': 0.1 kg general to US = $5.90');
    assert.match(await run('FR', 'cosmetic', 0.2), /\$11\.60/, tag + ': 0.2 kg cosmetic to FR = $11.60');
    const de = await run('DE', 'battery', 0.3);
    assert.match(de, /\$11\.90/, tag + ': 0.3 kg battery to DE = $11.90');
    assert.match(de, lang === 'en' ? /Q4 peak rate \(\+\$1\.00\/kg until 1 January\)/ : /תעריף שיא רבעון 4/, tag + ': says the Q4 rate is included ' + de);
    await out.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out_, `${tag}-calculator.png`) });
    assert.deepEqual(errors, [], tag + ': no page errors'); await ctx.close();
  }
  console.log('PASS admin shipping calculator: Q4 rates (+$1/kg) match the supplier examples, note shown (EN, HE, 1440, 390)');
} finally { await browser.close(); server.close(); }
console.log('Screenshots:', out_);
