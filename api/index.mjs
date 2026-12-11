// Vercel entry point: every /api/* request is rewritten here (see vercel.json).
// - /api/portal/*      -> client portal + admin monitoring (server/portal.mjs)
// - /api/auth/*        -> unified login for admins (env or DB) and clients
// - /api/cron/*        -> scheduled jobs (vercel.json "crons"), authorised by CRON_SECRET
// - everything else    -> the original Worker (store dashboard), admins only
import { createHash, timingSafeEqual } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import worker from '../server/worker.mjs';
import { createD1 } from '../server/d1-postgres.mjs';
import { LOCK_MESSAGE } from '../server/login-limit.mjs';
import { startHandoff, acceptHandoff } from '../server/domain-move.mjs';
import { SCHEMA as PORTAL_SCHEMA, handlePortal, signIn, createSessionCookie, readSessionRole, logoutCookie, parseRole, clientSession, adminSession } from '../server/portal.mjs';
import { supplierSession } from '../server/supplier-portal.mjs';
import { syncFileStorage } from '../server/file-storage.mjs';
import { runBackup } from '../server/backup.mjs';
import { pollSupplierSheet, supplierSheetQuickLook, rememberSupplierSheet } from '../server/supplier-sheet.mjs';
import { retryPendingGoogleSheetOrders } from '../server/google-sheets.mjs';
import { saveLead, leadCors } from '../server/leads.mjs';

const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const DB = databaseUrl ? createD1(databaseUrl, undefined, PORTAL_SCHEMA) : undefined;

// If APP_SESSION_SECRET isn't set, derive a stable server-only one from the
// database URL (itself secret), so login sessions work without extra setup.
const sessionSecret = process.env.APP_SESSION_SECRET || (databaseUrl
  ? createHash('sha256').update('direct-line-session:' + databaseUrl).digest('hex')
  : undefined);

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

// Vercel sends "Authorization: Bearer $CRON_SECRET" on scheduled calls. Without the secret set, jobs are refused.
export function cronAuthorized(request, secret) {
  if (!secret) return false;
  const supplied = Buffer.from(request.headers.get('authorization') || ''), expected = Buffer.from('Bearer ' + secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
const CRON_JOBS = {
  '/api/cron/file-storage': (db, env) => syncFileStorage(db, env),
  '/api/cron/backup': (db, env) => runBackup(db, env),
  // Every minute: read the supplier's columns, then rewrite rows still waiting for the sheet (after a layout change or
  // a failed write). Before 23 Oct 2026 only an open, visible admin dashboard rewrote them.
  // Since 26 Oct 2026 (Neon free plan): a quick look at the Google Sheet first; the database is only woken when the
  // supplier changed something, or at least every 3 hours (see supplierSheetQuickLook).
  '/api/cron/supplier-sheet': async (db, env) => {
    const look = await supplierSheetQuickLook(env).catch(e => ({ unchanged: false, error: e.message }));
    if (look.unchanged) return { ok: true, unchanged: true };
    const result = await pollSupplierSheet(db, env);
    const retry = await retryPendingGoogleSheetOrders(db, env).catch(e => ({ error: e.message }));
    // Rows still waiting for the sheet (retried a few per run): keep doing full checks until none are left.
    const rowsLeft = !!(await db.prepare("SELECT 1 AS x FROM client_orders WHERE sheet_sync_status='waiting' AND NOT archived LIMIT 1").first().catch(() => null));
    // A row out of line (its B no longer matches the order) is not read. Keep doing full checks while one exists, so the row is
    // read the minute it is fixed (16 Nov 2026: the supplier's tracking + Shipped on BULK-BRACELETS-3000 waited for the 3-hour
    // check, because the sheet had not changed since the row was skipped).
    if (result.ok && result.enabled && look.fingerprint && !rowsLeft && !result.outOfLine) await rememberSupplierSheet(env, look).catch(e => console.error('Supplier sheet mark not saved', e));
    return { ...result, retry, ...(look.error ? { quickLook: look.error } : {}) };
  },
};

export async function route(request, { db = DB, env: baseEnv = process.env } = {}) {
  const url = new URL(request.url);
  const routed = url.searchParams.get('__path');
  if (routed !== null) {
    url.pathname = '/api/' + routed;
    url.searchParams.delete('__path');
  }
  const env = { ...baseEnv, APP_SESSION_SECRET: sessionSecret ?? baseEnv.APP_SESSION_SECRET, DB: db };
  const path = url.pathname;

  try {
    // The website's contact form (direct-line-supply.com, no sign-in): server/leads.mjs. LEAD_EXTRA_ORIGINS (comma list) adds
    // origins for previews and checks.
    if (path === '/api/leads') {
      const cors = leadCors(request, String(env.LEAD_EXTRA_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405, cors);
      if (!db) return json({ ok: false, error: 'unavailable' }, 503, cors);
      const saved = await saveLead(db, request, await request.json().catch(() => null));
      return json(saved.body, saved.status, cors);
    }
    if (CRON_JOBS[path]) {
      if (!cronAuthorized(request, env.CRON_SECRET)) return json({ ok: false, error: 'Unauthorized' }, 401);
      const result = await CRON_JOBS[path](db, env);
      console.log('Cron', path, JSON.stringify(result));
      return json(result, result.ok || result.configured === false ? 200 : 500);
    }
    if (path.startsWith('/api/portal/') || path === '/api/portal') {
      return await handlePortal(request, url, { DB: db, env, waitUntil });
    }

    // Move to portal.direct-line-supply.com without signing in again (server/domain-move.mjs).
    if (path === '/api/auth/handoff/start' && request.method === 'POST') return json(await startHandoff(request, db, env.APP_SESSION_SECRET), 200, { 'cache-control': 'no-store' });
    if (path === '/api/auth/handoff' && request.method === 'GET') return await acceptHandoff(url, db, env.APP_SESSION_SECRET);
    if (path === '/api/auth/login' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const signed = await signIn(db, env, request, String(body.username || '').trim().slice(0, 120), String(body.password || ''));
      if (signed.retryAfter) return json({ ok: false, error: LOCK_MESSAGE }, 429, { 'retry-after': String(signed.retryAfter) });
      const role = signed.role;
      if (!role) return json({ ok: false, error: 'Invalid credentials' }, 401);
      const who = parseRole(role);
      return json({ ok: true, role: who.admin ? 'admin' : who.supplier ? 'supplier' : 'client', ...(who.admin ? {} : { redirect: who.supplier ? '/supplier/' : '/portal/' }) }, 200,
        { 'set-cookie': await createSessionCookie(role, env.APP_SESSION_SECRET, { remember: body.remember === true }) });
    }
    // Log out ends only the sign-in of the portal it was pressed in (admin, client or supplier).
    if (path === '/api/auth/logout') return json({ ok: true }, 200, { 'set-cookie': await logoutCookie(request, env.APP_SESSION_SECRET), 'cache-control': 'no-store' });
    if (path === '/api/auth/session') {
      const who = parseRole(await readSessionRole(request, env.APP_SESSION_SECRET));
      if (!who) return json({ ok: false }, 401);
      if (who.supplier) return (await supplierSession(db, who)) ? json({ ok: true, role: 'supplier', redirect: '/supplier/' }) : json({ ok: false }, 401);
      if (who.admin && !await adminSession(db, who)) return json({ ok: false }, 401);
      if (!who.admin) {
        const user = await clientSession(db, who);
        if (!user) return json({ ok: false }, 401);
        return json({ ok: true, role: 'client', redirect: '/portal/', passwordResetRequired: !!user.password_reset_required });
      }
      // Team admins see their own name and position at the top; the main login (set in Vercel) keeps the page's own (Daniel).
      const me = who.adminId ? await db.prepare('SELECT display_name, position FROM users WHERE id = ?').bind(who.adminId).first().catch(() => null) : null;
      return json({ ok: true, role: 'admin', ...(me ? { name: String(me.display_name || ''), position: String(me.position || '') } : {}) });
    }

    // Store dashboard endpoints: admins only (the Etsy OAuth callback is validated by its own state).
    if (path !== '/api/auth/logout' && path !== '/api/etsy/callback') {
      // Any signed cookie that is not a current admin (a client, a supplier, a disabled admin, an old bare "admin") stops here.
      const raw = await readSessionRole(request, env.APP_SESSION_SECRET), who = parseRole(raw);
      if (raw && !(who?.admin && await adminSession(db, who))) return json({ ok: false, error: who && !who.admin ? 'Forbidden' : 'Please sign in again.' }, who && !who.admin ? 403 : 401);
    }
  } catch (error) {
    console.error('API error', error);
    return json({ ok: false, error: 'Server error' }, 500);
  }

  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const forwarded = new Request(url, {
    method: request.method,
    headers: request.headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
  });
  return worker.fetch(forwarded, env, { waitUntil });
}

const handle = request => route(request);
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
export const OPTIONS = handle;
