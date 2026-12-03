// Check for the move from direct-line-control.vercel.app to portal.direct-line-supply.com (server/domain-move.mjs):
// people signed in on the old address arrive on the new one signed in, once, safely. Run: node checks/check-domain-move.mjs
import assert from 'node:assert/strict';
import { DB, env, seed } from './lib.mjs';
import { route } from '../api/index.mjs';
import { safeNext } from '../server/domain-move.mjs';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const OLD = 'https://direct-line-control.vercel.app', NEW = 'https://portal.direct-line-supply.com';
const send = (base, path, { method = 'GET', body, cookie = '', portal = '' } = {}) => route(new Request(base + path, {
  method, headers: { 'content-type': 'application/json', 'x-real-ip': '9.9.9.9', ...(cookie ? { cookie } : {}), ...(portal ? { 'x-dl-portal': portal } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual',
}), { db: DB, env });
const cookiesOf = res => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean)).map(c => c.split(';')[0]);
const login = async (u, p) => cookiesOf(await send(OLD, '/api/auth/login', { method: 'POST', body: { username: u, password: p } }))[0];
const start = async (cookie, next, base = OLD) => (await send(base, '/api/auth/handoff/start', { method: 'POST', body: { next }, cookie })).json();
const accept = url => { const u = new URL(url); return send(u.origin, u.pathname + u.search); };
const session = async (cookie, portal) => (await send(NEW, '/api/auth/session', { cookie, portal })).json();

await seed();
const admin = await login(env.ADMIN_USERNAME, env.ADMIN_PASSWORD), client = await login('localclient', 'clientpass123');
assert.match(admin, /^dl_session=/); assert.match(client, /^dl_client=/);

// 1. Admin + client signed in on the old address -> the new address, same page (with #section), both signed in.
const s1 = await start(admin + '; ' + client, '/admin/#client-orders');
assert.ok(s1.ok && s1.url.startsWith(NEW + '/api/auth/handoff?t='), JSON.stringify(s1));
const a1 = await accept(s1.url);
assert.equal(a1.status, 302); assert.equal(a1.headers.get('location'), '/admin/#client-orders');
const moved = cookiesOf(a1);
assert.deepEqual(moved.map(c => c.split('=')[0]).sort(), ['dl_client', 'dl_session']);
assert.ok(moved.includes(admin) && moved.includes(client), 'the same signed cookies');
const raw = a1.headers.getSetCookie().join('\n');
assert.match(raw, /HttpOnly; Secure; SameSite=Lax; Max-Age=\d+/);
assert.equal((await session(moved.find(c => c.startsWith('dl_session')))).role, 'admin');
assert.equal((await session(moved.find(c => c.startsWith('dl_client')), 'client')).role, 'client');

// 2. The code works once only.
const again = await accept(s1.url);
assert.equal(again.status, 302); assert.equal(cookiesOf(again).length, 0, 'used code gives no login');
assert.equal(await DB.prepare('SELECT token FROM login_handoffs').first(), null, 'code deleted');

// 3. Expired codes give no login.
const s3 = await start(admin, '/portal/');
await DB.prepare('UPDATE login_handoffs SET expires_at = ?').bind(Math.floor(Date.now() / 1000) - 1).run();
assert.equal(cookiesOf(await accept(s3.url)).length, 0, 'expired');

// 4. Not signed in: straight to the same page on the new address, no code.
assert.deepEqual(await start('', '/supplier/'), { ok: true, url: NEW + '/supplier/' });
// A forged or tampered cookie is not moved.
const forged = admin.replace(/.$/, c => (c === 'A' ? 'B' : 'A'));
assert.deepEqual(await start(forged, '/admin/'), { ok: true, url: NEW + '/admin/' });
assert.deepEqual(await start('dl_session=admin.99999999999.fake', '/'), { ok: true, url: NEW + '/' });

// 5. Only on the old address (the new address and previews never start a move).
assert.deepEqual(await start(admin, '/admin/', NEW), { ok: false });
assert.deepEqual(await start(admin, '/admin/', 'http://localhost'), { ok: false });

// 6. Never to another site, and junk codes are ignored.
for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', 'admin', '', '/x\r\nSet-Cookie: a=b']) assert.equal(safeNext(bad), '/', bad);
const s6 = await start(admin, '//evil.com/x');
assert.ok(s6.url.endsWith('&next=%2F'), s6.url);
const junk = await send(NEW, '/api/auth/handoff?t=nope&next=' + encodeURIComponent('https://evil.com'));
assert.equal(junk.status, 302); assert.equal(junk.headers.get('location'), '/'); assert.equal(cookiesOf(junk).length, 0);

// 7. The page script (dist/p/domain-move.js): only on the old address, only in the top window, only to the new address.
const SCRIPT = readFileSync(new URL('../dist/p/domain-move.js', import.meta.url), 'utf8');
async function page({ host = 'direct-line-control.vercel.app', search = '', framed = false, reply = { ok: true, url: NEW + '/admin/' }, fail = false } = {}) {
  const calls = [], went = [];
  const win = {}; win.top = framed ? {} : win;
  const ctx = vm.createContext({ window: win, location: { hostname: host, pathname: '/admin/', search, hash: '#client-orders', replace: u => went.push(u) },
    fetch: async (u, o) => { calls.push([u, JSON.parse(o.body)]); if (fail) throw new Error('offline'); return { ok: true, json: async () => reply }; },
    AbortController, setTimeout, clearTimeout, JSON });
  vm.runInContext(SCRIPT, ctx); await new Promise(r => setTimeout(r, 20));
  return { calls, went };
}
let p = await page();
assert.deepEqual(p.calls, [['/api/auth/handoff/start', { next: '/admin/#client-orders' }]]); assert.deepEqual(p.went, [NEW + '/admin/']);
assert.equal((await page({ host: 'portal.direct-line-supply.com' })).calls.length, 0, 'new address: nothing');
assert.equal((await page({ host: 'localhost' })).calls.length, 0, 'local / previews: nothing');
assert.equal((await page({ framed: true })).calls.length, 0, 'inside a frame: nothing');
assert.equal((await page({ search: '?stay=1' })).calls.length, 0, '?stay=1 stays');
assert.deepEqual((await page({ reply: { ok: true, url: 'https://evil.com/' } })).went, [], 'never another site');
assert.deepEqual((await page({ reply: { ok: false } })).went, [], 'server says no: stay');
assert.deepEqual((await page({ fail: true })).went, [], 'network error: stay');

console.log('Domain move check passed: signed-in move, one-time code, expiry, not signed in, forged cookie, hosts, safe paths, page script.');
