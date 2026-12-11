// Website contact form -> admin (modernize sprint, 11 Dec 2026), run from the project root:
//   node checks/check-website-leads.mjs
// PGlite + Playwright. POST /api/leads (CORS for direct-line-supply.com only, spam guards, 5 per sender per hour), then the
// admin Overview: "Website messages" card + "Needs your attention" row, Mark answered / Mark as new, EN + HE at 1440 and 390.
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
const root = path.resolve(here, '../dist'), out = path.join(process.env.CHECKS_OUT || (await import('node:os')).tmpdir(), 'direct-line-checks', 'website-leads');
await mkdir(out, { recursive: true });

const { admin } = await seed();
const lead = (body, { origin = 'https://direct-line-supply.com', ip = '5.5.5.5', method = 'POST' } = {}) => route(new Request('http://localhost/api/leads', {
  method, headers: { 'content-type': 'application/json', origin, 'x-forwarded-for': ip }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), { db: DB, env });
const count = async () => Number((await DB.prepare('SELECT COUNT(*) AS n FROM website_leads').first()).n);
const good = { name: 'Dana Cohen', contact: '+972 50 123 4567', store: 'Etsy: Dana Gifts', message: 'Hi, I ship about 40 orders a week.\nCan you help?', lang: 'he', page: '/', elapsed: 9000, website: '' };

// CORS: the website may post, other sites get no permission.
let r = await lead(null, { method: 'OPTIONS' });
assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'https://direct-line-supply.com');
r = await lead(null, { method: 'OPTIONS', origin: 'https://evil.example' });
assert.equal(r.headers.get('access-control-allow-origin'), null, 'other sites are not allowed');
// Spam guards: hidden field filled, or sent in under 3 seconds: answered "ok", nothing saved. Missing name/contact: 400.
assert.equal((await lead({ ...good, website: 'http://spam' })).status, 200);
assert.equal((await lead({ ...good, elapsed: 800 })).status, 200);
assert.equal(await count(), 0, 'bots leave no row');
assert.equal((await lead({ ...good, contact: '' })).status, 400);
// Real messages are saved.
r = await lead(good); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
assert.equal(r.headers.get('access-control-allow-origin'), 'https://direct-line-supply.com');
assert.equal((await lead({ ...good, name: 'Mark Lee', contact: 'mark@example.com', store: '', message: 'Shopify store, 200 orders a month.', lang: 'en', page: '/en/' }, { ip: '6.6.6.6' })).status, 200);
assert.equal(await count(), 2);
// Five per sender per hour.
for (let i = 0; i < 4; i++) assert.equal((await lead({ ...good, name: 'Flood ' + i }, { ip: '7.7.7.7' })).status, 200);
assert.equal((await lead({ ...good, name: 'Flood 5' }, { ip: '7.7.7.7' })).status, 200);
assert.equal((await lead({ ...good, name: 'Flood 6' }, { ip: '7.7.7.7' })).status, 429, 'sixth message in an hour is refused');
// Keep only the two real ones visible (archive, never delete).
await DB.prepare("UPDATE website_leads SET archived = TRUE WHERE name LIKE 'Flood%'").run();
const ov = (await call('/admin/overview', 'GET', null, admin)).data;
assert.equal(ov.newLeads, 2, 'overview counts new messages'); assert.ok(ov.newLeadsAt > 0);
// Clients and suppliers can't read them.
assert.notEqual((await call('/admin/leads', 'GET', null, null)).status, 200);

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
    res.writeHead(200, { 'content-type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise(res => server.listen(0, '127.0.0.1', res));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
try {
  for (const lang of ['en', 'he']) for (const width of [1440, 390]) {
    const tag = `${lang}-${width}`;
    const ctx = await browser.newContext({ viewport: { width, height: 950 } });
    await ctx.addCookies([{ name: 'dl_session', value: decodeURIComponent(admin.split('=').slice(1).join('=')), url: base, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/test-admin.html?lang=${lang}`); const ui = page.frame({ name: 'admin' });
    const card = ui.locator('[data-leads]');
    await card.locator('[data-lead]').first().waitFor();
    assert.equal(await card.locator('[data-lead]').count(), 2, tag + ': both messages listed');
    const text = await card.innerText();
    assert.ok(text.includes('Dana Cohen') && text.includes('Etsy: Dana Gifts') && text.includes('Can you help?') && text.includes('mark@example.com'), tag + ': name, store, message, contact shown');
    assert.equal(await card.locator('a[href^="https://wa.me/972501234567"]:not(.btn)').count(), 1, tag + ': phone opens WhatsApp');
    assert.equal(await card.locator('a[href="mailto:mark@example.com"]:not(.btn)').count(), 1, tag + ': email opens mail');
    // One-click reply with a greeting in the visitor's language (Dana wrote in Hebrew, Mark in English).
    const wa = await card.locator('[data-lead] a.btn[href*="wa.me/972501234567?text="]').getAttribute('href');
    assert.ok(decodeURIComponent(wa).includes('היי Dana Cohen'), tag + ': Hebrew greeting ' + wa);
    const em = await card.locator('[data-lead] a.btn[href^="mailto:mark@example.com?"]').getAttribute('href');
    assert.ok(decodeURIComponent(em).includes('Hi Mark Lee, this is Direct Line'), tag + ': English greeting');
    assert.match(await card.locator('[data-lead] a.btn').first().innerText(), lang === 'en' ? /Reply (on WhatsApp|by email)/ : /לענות (בוואטסאפ|במייל)/, tag + ': reply label');
    // Phone and email read left to right in Hebrew too (update-tester, 11 Dec: the phone showed reversed).
    assert.equal(await card.locator('a[href^="https://wa.me/"]:not(.btn)').getAttribute('dir'), 'ltr', tag + ': phone ltr');
    assert.equal(await card.locator('.lead-msg').first().getAttribute('dir'), 'auto', tag + ': message keeps its own direction');
    const attn = ui.locator('[data-attn-slot] [data-leads-scroll]');
    assert.match(await attn.innerText(), lang === 'en' ? /2\s*website messages to answer/ : /2\s*הודעות מהאתר לענות עליהן/, tag + ': attention row');
    assert.match(await card.locator('h3').innerText(), lang === 'en' ? /Website messages/i : /הודעות מהאתר/, tag + ': card title translated');
    await page.waitForTimeout(400);
    await card.screenshot({ path: path.join(out, `${tag}-card.png`) });
    if (width === 390) for (const b of await card.locator('[data-lead-mark]').all()) assert.ok((await b.boundingBox()).height >= 44, tag + ': 44px tap');
    // Mark answered: the row moves down, the attention count drops to 1.
    await card.locator('[data-lead-mark][data-handled="1"]').first().click();
    await card.locator('.lead.done').waitFor();
    assert.match(await ui.locator('[data-attn-slot] [data-leads-scroll]').innerText(), lang === 'en' ? /1\s*website message to answer/ : /1\s*הודעה מהאתר/, tag + ': count drops');
    assert.match(await card.locator('.lead.done').innerText(), lang === 'en' ? /Answered/ : /נענתה/, tag + ': marked answered, with who');
    await card.locator('.lead.done').scrollIntoViewIfNeeded(); await card.screenshot({ path: path.join(out, `${tag}-answered.png`) });
    // Mark as new puts it back (and resets for the next run).
    await card.locator('[data-lead-mark][data-handled="0"]').click();
    await ui.waitForFunction(() => !document.querySelector('[data-leads] .lead.done'));
    assert.equal((await call('/admin/overview', 'GET', null, admin)).data.newLeads, 2, tag + ': back to two new');
    assert.equal(await ui.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ': no sideways scroll');
    assert.deepEqual(errors, [], tag + ': no page errors');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
console.log('PASS website leads: CORS, spam guards, limit; admin card + attention row + mark answered (EN + HE, 1440 + 390). Screens:', out);
