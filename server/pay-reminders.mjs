// Pay reminders (Erwin, 4 Dec 2026): the supplier (Billing) and admins (client panel) can send a client a notice to
// pay the bill. The client sees one red bell item and the Home pay strip turns red with "Reminder from Direct Line"
// until a payment is recorded after it. The client is never told who sent it (always "Direct Line"). Admins may add a
// short note; the supplier sends the fixed text only. One reminder per client per 24 hours, whoever sends it.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const now = () => Math.floor(Date.now() / 1000);

export const PAY_REMINDER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pay_reminders (
     id SERIAL PRIMARY KEY,
     client_id INTEGER NOT NULL REFERENCES users(id),
     sender_role TEXT NOT NULL CHECK (sender_role IN ('admin','supplier')),
     sender_id INTEGER,
     sender_name TEXT NOT NULL DEFAULT '',
     note TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     archived BOOLEAN NOT NULL DEFAULT FALSE)`,
  'CREATE INDEX IF NOT EXISTS pay_reminders_client_idx ON pay_reminders (client_id, created_at)',
];

export const REMIND_EVERY = 24 * 3600; // seconds between two reminders to the same client

const out = r => r && { id: Number(r.id), at: Number(r.created_at), role: r.sender_role, by: r.sender_name || '', note: r.note || '' };

// Latest reminder per client: Map(clientId -> reminder).
export async function latestReminders(DB, clientIds) {
  const ids = [...new Set(clientIds.map(Number).filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = (await DB.prepare(`SELECT DISTINCT ON (client_id) * FROM pay_reminders WHERE NOT archived AND client_id IN (${ids.map(() => '?').join(',')}) ORDER BY client_id, created_at DESC, id DESC`).bind(...ids).all()).results || [];
  return new Map(rows.map(r => [Number(r.client_id), out(r)]));
}

// What the client gets: the latest reminder (no sender), only while no payment was recorded after it.
export async function clientReminder(DB, clientId) {
  const r = (await latestReminders(DB, [clientId])).get(Number(clientId));
  if (!r) return null;
  const p = await DB.prepare('SELECT MAX(created_at) AS at FROM client_payments WHERE client_id = ? AND NOT archived').bind(clientId).first();
  if (p && Number(p.at || 0) >= r.at) return null;
  return { id: r.id, at: r.at, note: r.note };
}

// A reminder as a client bell row (same shape as order_events rows in /notifications).
export async function reminderBellRows(DB, clientId) {
  const rows = (await DB.prepare('SELECT id, note, created_at FROM pay_reminders WHERE client_id = ? AND NOT archived ORDER BY created_at DESC LIMIT 5').bind(clientId).all()).results || [];
  return rows.map(r => ({ id: 'remind-' + r.id, order_id: null, client_id: clientId, kind: 'pay_reminder', actor: 'admin', detail: r.note || '', created_at: Number(r.created_at) }));
}

export async function sendReminder(DB, { clientId, role, senderId, senderName, note }) {
  const u = await DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'client' AND NOT archived").bind(Number(clientId)).first();
  if (!u) return json({ ok: false, error: 'Not found' }, 404);
  const last = (await latestReminders(DB, [clientId])).get(Number(clientId));
  if (last && now() - last.at < REMIND_EVERY) return json({ ok: false, error: 'A reminder was already sent to this client in the last 24 hours.', reminder: last }, 409);
  const text = role === 'admin' ? String(note || '').trim().slice(0, 300) : '';
  const row = await DB.prepare('INSERT INTO pay_reminders (client_id, sender_role, sender_id, sender_name, note, created_at) VALUES (?,?,?,?,?,?) RETURNING *')
    .bind(Number(clientId), role, senderId ? Number(senderId) : null, String(senderName || '').slice(0, 80), text, now()).first();
  return json({ ok: true, reminder: out(row) });
}

// Admin: every reminder sent to one client, newest first (who sent it and when).
export async function remindersFor(DB, clientId) {
  const rows = (await DB.prepare('SELECT * FROM pay_reminders WHERE client_id = ? AND NOT archived ORDER BY created_at DESC, id DESC LIMIT 20').bind(clientId).all()).results || [];
  return rows.map(out);
}
