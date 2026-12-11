// Website contact form (modernize sprint, Erwin 11 Dec 2026: "Admin portal"): the form on direct-line-supply.com posts here
// (POST /api/leads, no sign-in). Each message is saved for admins: the Overview "Website messages" card and a bell to-do
// until an admin marks it answered. Spam guards: a hidden field real people leave empty, a minimum fill time, and at most
// 5 messages per sender address per hour. Nothing is ever deleted; answered messages stay (handled_at).
import { createHash } from 'node:crypto';

const now = () => Math.floor(Date.now() / 1000);
export const LEAD_ORIGINS = ['https://direct-line-supply.com', 'https://www.direct-line-supply.com'];
const LIMIT_PER_HOUR = 5;

export const LEAD_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS website_leads (
     id SERIAL PRIMARY KEY,
     name TEXT NOT NULL,
     contact TEXT NOT NULL,
     store TEXT NOT NULL DEFAULT '',
     message TEXT NOT NULL DEFAULT '',
     lang TEXT NOT NULL DEFAULT 'he',
     page TEXT NOT NULL DEFAULT '',
     sender_hash TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     handled_at INTEGER,
     handled_by TEXT NOT NULL DEFAULT '',
     archived BOOLEAN NOT NULL DEFAULT FALSE)`,
  'CREATE INDEX IF NOT EXISTS website_leads_new_idx ON website_leads (handled_at, created_at)',
];

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const out = r => ({ id: Number(r.id), name: r.name, contact: r.contact, store: r.store || '', message: r.message || '', lang: r.lang, page: r.page || '',
  at: Number(r.created_at), handledAt: r.handled_at == null ? null : Number(r.handled_at), handledBy: r.handled_by || '' });

export function leadCors(request, extra = []) {
  const origin = request.headers.get('origin') || '';
  const ok = [...LEAD_ORIGINS, ...extra].includes(origin);
  return ok ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' } : { vary: 'origin' };
}

// Returns { status, body }. A bot that fills the hidden field gets a quiet "ok" so it learns nothing.
export async function saveLead(DB, request, body) {
  if (!body || typeof body !== 'object') return { status: 400, body: { ok: false, error: 'bad_request' } };
  if (clean(body.website, 200)) return { status: 200, body: { ok: true } };
  const elapsed = Number(body.elapsed);
  if (!Number.isFinite(elapsed) || elapsed < 3000) return { status: 200, body: { ok: true } };
  const name = clean(body.name, 80), contact = clean(body.contact, 120), store = clean(body.store, 160), message = clean(body.message, 1500);
  if (name.length < 2 || contact.length < 5) return { status: 400, body: { ok: false, error: 'missing' } };
  const lang = body.lang === 'en' ? 'en' : 'he', page = clean(body.page, 120);
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const sender = createHash('sha256').update('dl-lead:' + ip).digest('hex').slice(0, 32);
  const recent = await DB.prepare('SELECT COUNT(*) AS n FROM website_leads WHERE sender_hash = ? AND created_at > ?').bind(sender, now() - 3600).first();
  if (Number(recent?.n || 0) >= LIMIT_PER_HOUR) return { status: 429, body: { ok: false, error: 'too_many' } };
  await DB.prepare('INSERT INTO website_leads (name, contact, store, message, lang, page, sender_hash, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .bind(name, contact, store, message, lang, page, sender, now()).run();
  return { status: 200, body: { ok: true } };
}

export async function listLeads(DB) {
  const rows = (await DB.prepare('SELECT * FROM website_leads WHERE NOT archived ORDER BY (handled_at IS NULL) DESC, created_at DESC, id DESC LIMIT 60').all()).results || [];
  return rows.map(out);
}

// For the admin overview: how many are new, and when the newest came (the bell's to-do turns unread again on a new one).
export async function newLeadInfo(DB) {
  const r = await DB.prepare('SELECT COUNT(*) AS n, MAX(created_at) AS at FROM website_leads WHERE handled_at IS NULL AND NOT archived').first().catch(() => null);
  return { newLeads: Number(r?.n || 0), newLeadsAt: r?.at == null ? null : Number(r.at) };
}

export async function markLead(DB, id, handled, by) {
  const row = await DB.prepare('UPDATE website_leads SET handled_at = ?, handled_by = ? WHERE id = ? AND NOT archived RETURNING *')
    .bind(handled ? now() : null, handled ? clean(by, 80) : '', Number(id)).first();
  return row ? out(row) : null;
}
