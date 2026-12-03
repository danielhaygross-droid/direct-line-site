// Moving everyone from the old address (direct-line-control.vercel.app) to portal.direct-line-supply.com (Erwin, 4 Dec 2026).
// A browser keeps logins per address, so on the new address people would have to sign in again. Instead:
//   1. On the old address, /p/domain-move.js asks POST /api/auth/handoff/start. The server checks the browser's login cookies
//      (admin, client, supplier: signature + expiry) and stores them under a random one-time code that lives 2 minutes.
//   2. The page goes to https://portal.direct-line-supply.com/api/auth/handoff?t=<code>&next=<same page>. That URL uses the
//      code once (deleted in the same SQL statement), checks the cookies again and sets them on the new address, then opens
//      the same page there. No password is moved; a wrong, used or expired code just opens the page (normal login).
// Old links keep working forever: anything that fails leaves the person on the old address, signed in as before.
// Same names as COOKIES in portal.mjs (not imported: portal.mjs imports this file's schema).
const COOKIE_NAMES = ['dl_session', 'dl_client', 'dl_supplier'];

export const OLD_HOST = 'direct-line-control.vercel.app';
export const NEW_ORIGIN = 'https://portal.direct-line-supply.com';
export const HANDOFF_SECONDS = 120;
export const HANDOFF_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS login_handoffs (
    token TEXT PRIMARY KEY,
    cookies TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
];

const utf8 = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sign(value, secret) {
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, utf8.encode(value)));
}
// A cookie value is "role.expiry.signature". Returns its expiry when it is genuine and not expired, else 0.
export async function validCookieExpiry(value, secret) {
  let parts; try { parts = decodeURIComponent(String(value || '')).split('.'); } catch { return 0; }
  if (parts.length !== 3 || !(Number(parts[1]) > now())) return 0;
  return (await sign(parts[0] + '.' + parts[1], secret)) === parts[2] ? Number(parts[1]) : 0;
}
// Only a page path on our own site: "/admin/#client-orders", never "//evil.com" or "https://...".
export function safeNext(next) {
  const s = String(next || '/');
  return s.length <= 2000 && /^\/(?![/\\])/.test(s) && !/[\r\n]/.test(s) ? s : '/';
}
const hostOf = request => { try { return (request.headers.get('x-forwarded-host') || new URL(request.url).host).split(',')[0].trim().toLowerCase(); } catch { return ''; } };

// Step 1, on the old address. Returns { url } to go to, or { ok: false } (stay where you are).
export async function startHandoff(request, DB, secret, { oldHost = OLD_HOST, newOrigin = NEW_ORIGIN } = {}) {
  if (hostOf(request) !== oldHost) return { ok: false };
  const body = await request.json().catch(() => ({}));
  const next = safeNext(body?.next);
  const header = request.headers.get('cookie') || '', cookies = [];
  for (const name of COOKIE_NAMES) {
    const m = header.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
    const exp = m && secret ? await validCookieExpiry(m[1], secret) : 0;
    if (exp) cookies.push({ name, value: m[1], exp });
  }
  if (!cookies.length || !DB) return { ok: true, url: newOrigin + next }; // not signed in: just open the new address
  const token = b64url(crypto.getRandomValues(new Uint8Array(32))), t = now();
  await DB.prepare('DELETE FROM login_handoffs WHERE expires_at < ?').bind(t).run();
  await DB.prepare('INSERT INTO login_handoffs (token, cookies, expires_at) VALUES (?,?,?)').bind(token, JSON.stringify(cookies), t + HANDOFF_SECONDS).run();
  return { ok: true, url: newOrigin + '/api/auth/handoff?t=' + encodeURIComponent(token) + '&next=' + encodeURIComponent(next) };
}

// Step 2, on the new address. Always answers with a redirect to the page; with Set-Cookie when the code was good.
export async function acceptHandoff(url, DB, secret) {
  const next = safeNext(url.searchParams.get('next'));
  const headers = new Headers({ location: next, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  const token = String(url.searchParams.get('t') || '');
  if (DB && secret && /^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    const row = await DB.prepare('DELETE FROM login_handoffs WHERE token = ? RETURNING cookies, expires_at').bind(token).first().catch(() => null);
    if (row && Number(row.expires_at) >= now()) {
      let list = []; try { list = JSON.parse(row.cookies); } catch { list = []; }
      for (const c of Array.isArray(list) ? list : []) {
        if (!COOKIE_NAMES.includes(c?.name)) continue;
        const exp = await validCookieExpiry(c.value, secret);
        if (exp) headers.append('set-cookie', `${c.name}=${c.value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${exp - now()}`);
      }
    }
  }
  return new Response(null, { status: 302, headers });
}
