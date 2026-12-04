// Reminders from admins to the supplier (Erwin, 4 Dec 2026: "give reminder to supplier to follow up on everything like
// orders and other matters"). An admin writes a short text, optionally with order numbers, to all supplier logins or to
// one. The supplier sees it in the bell and as a banner on top of every page until they press "Done". Admins see when
// it was first seen, and who marked it done and when. Archived, never deleted.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const now = () => Math.floor(Date.now() / 1000);
const norm = v => String(v ?? '').trim();

export const SUPPLIER_REMINDER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS supplier_reminders (
     id SERIAL PRIMARY KEY,
     to_user INTEGER REFERENCES users(id),
     body TEXT NOT NULL,
     orders TEXT NOT NULL DEFAULT '',
     sender_id INTEGER,
     sender_name TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     seen_at INTEGER,
     seen_by TEXT NOT NULL DEFAULT '',
     done_at INTEGER,
     done_by TEXT NOT NULL DEFAULT '',
     archived BOOLEAN NOT NULL DEFAULT FALSE)`,
  'CREATE INDEX IF NOT EXISTS supplier_reminders_open_idx ON supplier_reminders (done_at, created_at)',
];

// Order numbers as typed ("#123, 456 789") -> a clean list (max 10).
const orderList = v => [...new Set(norm(v).split(/[\s,;]+/).map(s => s.replace(/^#/, '')).filter(Boolean))].slice(0, 10);
const out = (r, names) => r && {
  id: Number(r.id), to: r.to_user == null ? null : Number(r.to_user), toName: r.to_user == null ? '' : names?.get(Number(r.to_user)) || '',
  text: r.body, orders: orderList(r.orders), by: r.sender_name || '', at: Number(r.created_at),
  seenAt: r.seen_at == null ? null : Number(r.seen_at), seenBy: r.seen_by || '', doneAt: r.done_at == null ? null : Number(r.done_at), doneBy: r.done_by || '',
};
async function suppliers(DB) {
  const rows = (await DB.prepare("SELECT id, username, display_name FROM users WHERE role = 'supplier' AND NOT archived ORDER BY id").all()).results || [];
  return rows.map(u => ({ id: Number(u.id), name: u.display_name || u.username }));
}
// Supplier side: what one supplier login sees (all-suppliers reminders + their own).
const mine = "NOT archived AND (to_user IS NULL OR to_user = ?)";
export async function openReminderCount(DB, me) {
  return Number((await DB.prepare(`SELECT COUNT(*) AS n FROM supplier_reminders WHERE ${mine} AND done_at IS NULL`).bind(Number(me.id) || 0).first())?.n || 0);
}

export async function routeSupplierReminders(request, path, ctx, me, viewer) {
  const { DB } = ctx, method = request.method;
  if (path === '/supplier/reminders' && method === 'GET') {
    const id = Number(me.id) || 0, by = (me.display_name || me.username || 'Supplier').slice(0, 60);
    // First time a supplier (not an admin looking in) loads them: mark the open ones seen.
    if (!viewer) await DB.prepare(`UPDATE supplier_reminders SET seen_at = ?, seen_by = ? WHERE ${mine} AND seen_at IS NULL`).bind(now(), by, id).run();
    const open = (await DB.prepare(`SELECT * FROM supplier_reminders WHERE ${mine} AND done_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 30`).bind(id).all()).results || [];
    const done = (await DB.prepare(`SELECT * FROM supplier_reminders WHERE ${mine} AND done_at > ? ORDER BY done_at DESC, id DESC LIMIT 10`).bind(id, now() - 7 * 86400).all()).results || [];
    return json({ ok: true, open: open.map(r => out(r)), done: done.map(r => out(r)) });
  }
  const done = /^\/supplier\/reminders\/(\d+)\/done$/.exec(path);
  if (done && method === 'POST') {
    const by = (me.display_name || me.username || 'Supplier').slice(0, 60);
    const row = await DB.prepare(`UPDATE supplier_reminders SET done_at = ?, done_by = ?, seen_at = COALESCE(seen_at, ?), seen_by = CASE WHEN seen_at IS NULL THEN ? ELSE seen_by END WHERE id = ? AND ${mine} AND done_at IS NULL RETURNING *`)
      .bind(now(), by, now(), by, Number(done[1]), Number(me.id) || 0).first();
    if (!row && viewer) { // an admin looking in may close any reminder
      const r = await DB.prepare('UPDATE supplier_reminders SET done_at = ?, done_by = ? WHERE id = ? AND NOT archived AND done_at IS NULL RETURNING *').bind(now(), by, Number(done[1])).first();
      return r ? json({ ok: true, reminder: out(r) }) : json({ ok: false, error: 'Not found' }, 404);
    }
    return row ? json({ ok: true, reminder: out(row) }) : json({ ok: false, error: 'Not found' }, 404);
  }
  return null;
}

// Admin side: send, list (with seen / done), archive.
export async function routeAdminSupplierReminders(request, path, ctx, who) {
  const { DB } = ctx, method = request.method;
  if (path === '/admin/supplier-reminders' && method === 'GET') {
    const sup = await suppliers(DB), names = new Map(sup.map(s => [s.id, s.name]));
    const rows = (await DB.prepare('SELECT * FROM supplier_reminders WHERE NOT archived ORDER BY (done_at IS NULL) DESC, created_at DESC, id DESC LIMIT 50').all()).results || [];
    return json({ ok: true, suppliers: sup, reminders: rows.map(r => out(r, names)) });
  }
  if (path === '/admin/supplier-reminders' && method === 'POST') {
    const body = await request.json().catch(() => ({})), text = norm(body.text);
    if (!text) return json({ ok: false, error: 'Write the reminder.' }, 400);
    if (text.length > 500) return json({ ok: false, error: 'Keep the reminder under 500 characters.' }, 400);
    let to = body.to == null || body.to === '' ? null : Number(body.to);
    if (to != null && !(await DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'supplier' AND NOT archived").bind(to).first())) return json({ ok: false, error: 'Pick a supplier login.' }, 400);
    const a = who.adminId ? await DB.prepare('SELECT display_name, username FROM users WHERE id = ?').bind(who.adminId).first() : null;
    const row = await DB.prepare('INSERT INTO supplier_reminders (to_user, body, orders, sender_id, sender_name, created_at) VALUES (?,?,?,?,?,?) RETURNING *')
      .bind(to, text, orderList(body.orders).join(', '), who.adminId || null, (a?.display_name || a?.username || 'Admin').slice(0, 60), now()).first();
    const sup = await suppliers(DB);
    return json({ ok: true, reminder: out(row, new Map(sup.map(s => [s.id, s.name]))) });
  }
  const arch = /^\/admin\/supplier-reminders\/(\d+)\/archive$/.exec(path);
  if (arch && method === 'POST') {
    const row = await DB.prepare('UPDATE supplier_reminders SET archived = TRUE WHERE id = ? RETURNING id').bind(Number(arch[1])).first();
    return row ? json({ ok: true }) : json({ ok: false, error: 'Not found' }, 404);
  }
  return null;
}
