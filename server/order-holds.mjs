// Orders on hold (Erwin, 6 Dec 2026: "we need to make this thing easier to do both on Supplier portal and in Client
// portal and admin portal"). An order whose price is still being checked is put on hold, so it is not part of what the
// client has to pay yet:
//   - the supplier answers a price request with "Wait: need the item in the warehouse to measure" (kind 'measure'),
//     with an optional expected date; giving the final cost (or keeping the price) lifts the hold by itself;
//   - an admin can hold any order by hand with a reason the client sees (kind 'admin') and release it.
// Money rule: an order on hold that is not paid is left out of what was billed (so out of Balance due, Send the total,
// the pay checklist and "Not paid"). A paid order on hold keeps its money as it is; the hold is only a note then.
// The hold is kept on the order (hold_* columns); setting and lifting it are order events the client sees.
export const HOLD_SCHEMA = [
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS hold_kind TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS hold_reason TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS hold_until TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS hold_at INTEGER',
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS hold_by TEXT NOT NULL DEFAULT ''",
];
export const HOLD_KINDS = ['measure', 'admin'];
export const MEASURE_REASON = 'The item must reach the warehouse to be measured and weighed before the final price is known.';
const now = () => Math.floor(Date.now() / 1000);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const norm = v => String(v ?? '').replace(/\s+/g, ' ').trim();

// 'YYYY-MM-DD' or '' (no date). A real calendar day, not in the past by more than a day, at most a year ahead.
export function holdDate(v) {
  const s = norm(v);
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T12:00:00Z')) || new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) !== s) throw fail('Choose a valid date.');
  const ms = Date.parse(s + 'T12:00:00Z'), today = Date.now();
  if (ms < today - 2 * 864e5 || ms > today + 366 * 864e5) throw fail('Choose a date within the next year.');
  return s;
}

// The hold as the API gives it (null when the order is not on hold). by: who set it, admin only (see CLIENT_HIDDEN).
export const holdOut = r => r && r.hold_kind ? { kind: r.hold_kind, reason: r.hold_reason || (r.hold_kind === 'measure' ? MEASURE_REASON : ''), until: r.hold_until || '', at: r.hold_at == null ? null : Number(r.hold_at), by: r.hold_by || '' } : null;

// Puts an order on hold (or changes the hold's reason / date). kind 'admin' needs a reason; 'measure' has its own.
export async function setHold(DB, id, { kind, reason = '', until = '', by = 'admin' }, t = now()) {
  if (!HOLD_KINDS.includes(kind)) throw fail('Unknown hold.');
  const o = await DB.prepare('SELECT id, client_id, status, archived, hold_kind FROM client_orders WHERE id = ?').bind(id).first();
  if (!o) throw fail('Not found', 404);
  if (o.archived) throw fail('This order is archived.', 409);
  if (o.status === 'cancelled') throw fail('A cancelled order can’t be put on hold.', 409);
  const why = norm(reason).slice(0, 300), day = holdDate(until);
  if (kind === 'admin' && !why) throw fail('Write the reason the client will see.');
  await DB.prepare('UPDATE client_orders SET hold_kind = ?, hold_reason = ?, hold_until = ?, hold_at = ?, hold_by = ?, updated_at = ? WHERE id = ?').bind(kind, why, day, t, by, t, id).run();
  // The client sees it in the bell (actor 'admin': everything from our side, the supplier included, is "Direct Line").
  await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'hold_set','admin',?,?)").bind(id, o.client_id, [kind, day, why].join('|'), t).run();
  return { changed: !o.hold_kind };
}

// Lifts the hold. quiet: no event (the price answer that lifted it is already one). Returns true when there was a hold.
export async function releaseHold(DB, id, { quiet = false, onlyKind = '' } = {}, t = now()) {
  const o = await DB.prepare('SELECT id, client_id, hold_kind FROM client_orders WHERE id = ?').bind(id).first();
  if (!o) throw fail('Not found', 404);
  if (!o.hold_kind || (onlyKind && o.hold_kind !== onlyKind)) return false;
  await DB.prepare("UPDATE client_orders SET hold_kind = '', hold_reason = '', hold_until = '', hold_at = NULL, hold_by = '', updated_at = ? WHERE id = ?").bind(t, id).run();
  if (!quiet) await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'hold_released','admin',?,?)").bind(id, o.client_id, o.hold_kind, t).run();
  return true;
}
