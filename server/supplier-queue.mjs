// Supplier portal, phase 2 (docs/supplier-portal.md): the work queue. The supplier (Ada, Ye) sees the orders the sheet's
// Orders / Shipped / Cancelled tabs show, with the same customer and product details, and types their own cells there
// (total cost, cost per product, tracking, courier, shipped, delayed + reason, domestic tracking, cancellation fee) plus
// a Bought step. Like phase 1, every answer is built field by field: no client price, fee, selling price, competitor price
// or client contact detail is ever sent.
// A save goes through applySupplierRow (server/supplier-sheet.mjs), exactly like an edit typed in the sheet (billing,
// cost revisions, shipped, delays, cancellation fees), then the new cells are written into the sheet row.

import { paidOrders } from './payment-orders.mjs';
import { changeStatus } from './order-status.mjs';
import { applySupplierRow, writeSupplierCells, withOrderLock, addressLines, savedPriceFlag, numberedLines, SHIPPED, NOT_SHIPPED, DELAYED, ON_TIME, DEFAULT_COURIERS, updateCourierDropdown } from './supplier-sheet.mjs';
import { syncPortalOrderToGoogleSheet, googleSheetsConfigured } from './google-sheets.mjs';
import { photoSignature } from './sheet-photos.mjs';
import { photoBytes } from './file-storage.mjs';
import { itemPrices } from './item-costs.mjs';
import { NO_WORD } from './cost-revisions.mjs';
import { clientLabel } from './supplier-portal.mjs';

export const QUEUE_SCHEMA = [
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS bought_at INTEGER',
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS bought_by TEXT NOT NULL DEFAULT ''",
  // The supplier's answer when a cancel request can't be done (4 Dec 2026), cleared when the order is cancelled.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancel_reply TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancel_reply_at INTEGER',
  // Why the supplier charges a cancellation fee (optional, 11 Dec 2026): the admin sees it in the order history and bell.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancel_fee_reason TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancel_reply_by TEXT NOT NULL DEFAULT ''",
  // Who saved what in the supplier portal, and when (shown next to each box).
  `CREATE TABLE IF NOT EXISTS supplier_edits (
     id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES client_orders(id), field TEXT NOT NULL,
     user_id INTEGER, by_name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS supplier_edits_order_idx ON supplier_edits (order_id, created_at)',
];

const now = () => Math.floor(Date.now() / 1000);
const norm = v => (v === null || v === undefined ? '' : String(v).trim());
// Ada typed "can't cancel" reasons in Chinese before the preset buttons (11-12 Dec 2026), and the client read them raw.
// Known phrases become the English preset, which the portals translate (Erwin, 17 Dec 2026). Other free text stays as typed.
const ZH_REASON = { 'Already shipped': ['已经发货', '已经发货。', '已发货', '已发货。', '该订单无法取消，已发货。'], 'Already bought, the seller won’t take it back': ['已经购买，卖家不接受退货', '已经购买，卖家不接受退货。'] };
const toEnglishReason = s => Object.keys(ZH_REASON).find(k => ZH_REASON[k].includes(s)) || s;
const sqlIn = a => a.map(x => `'${x}'`).join(',');
export const CANCEL_REASON_SCHEMA = Object.entries(ZH_REASON).flatMap(([en, zh]) => [
  `UPDATE client_orders SET cancel_reply='${en.replace(/'/g, "''")}' WHERE cancel_reply IN (${sqlIn(zh)})`,
  `UPDATE order_events SET detail='${en.replace(/'/g, "''")}' WHERE kind='cancel_declined' AND detail IN (${sqlIn(zh)})`]);
QUEUE_SCHEMA.push(...CANCEL_REASON_SCHEMA); // after the cancel_reply columns above; harmless on every start
const r2 = v => Math.round(Number(v || 0) * 100) / 100;
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
// Shipped and cancelled orders older than this leave the queue (search still covers everything open).
const KEEP_DONE_DAYS = 120;
const COUNTRY = { US: 'United States', UK: 'United Kingdom', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', IL: 'Israel' };
const lines = o => { try { const a = o.items ? JSON.parse(o.items) : null; return Array.isArray(a) ? a : []; } catch { return []; } };
const statusAt = o => Number(o.status_changed_at ?? o.created_at) || 0;
export const tabOf = o => (['cancelled'].includes(o.status) ? 'cancelled' : ['shipped', 'delivered'].includes(o.status) ? 'shipped' : o.bought_at || norm(o.tracking_number) ? 'bought' : 'new'); // a tracking number means it was bought
const shipWord = o => (['shipped', 'delivered'].includes(o.status) ? 'shipped' : o.status === 'cancelled' ? 'cancelled' : o.status === 'cancellation_requested' ? 'cancel_requested' : 'not_shipped');

// The courier from the tracking number (Erwin, 19 Nov 2026: "UL706844450YP = Yanwen, ZS35381739099 = China Post").
// Known formats first; otherwise the courier earlier orders with the same format had (letters + digit count + letters),
// only when they all agree, so a new courier is learned after it was picked twice. Only names on the courier list.
export const COURIER_RULES = [[/^[A-Z]{2}\d{9}YP$/i, 'Yanwen'], [/^ZS\d{11}$/i, 'China Post']];
export const trackingShape = t => { const m = /^([A-Z]*)(\d+)([A-Z]*)$/i.exec(norm(t)); return m ? `${m[1].toUpperCase()}|${m[2].length}|${m[3].toUpperCase()}` : ''; };
export async function guessCourier(DB, tracking) {
  const t = norm(tracking), list = await courierList(DB), has = c => list.find(x => x.toLowerCase() === String(c).toLowerCase()) || '';
  if (!t) return '';
  for (const [re, c] of COURIER_RULES) if (re.test(t)) return has(c);
  const shape = trackingShape(t); if (!shape) return '';
  const rows = (await DB.prepare("SELECT tracking_number, courier FROM client_orders WHERE COALESCE(courier, '') <> '' AND COALESCE(tracking_number, '') <> '' AND NOT archived ORDER BY id DESC LIMIT 400").all()).results || [];
  const same = rows.filter(r => trackingShape(r.tracking_number) === shape), names = [...new Set(same.map(r => norm(r.courier).toLowerCase()))];
  return same.length >= 2 && names.length === 1 ? has(same[0].courier) : '';
}
export async function courierList(DB) {
  const row = await DB.prepare("SELECT value FROM portal_settings WHERE key = 'couriers'").first();
  return String(row?.value ?? DEFAULT_COURIERS).split(/\r?\n/).map(norm).filter(Boolean);
}

// One order as the supplier sees it (allow-list).
function queueOrder(env, o, photos, paid, edits) {
  const its = lines(o), product = [o.item_title, its.length > 1 ? numberedLines(its) : o.variant].map(norm).filter(Boolean).join(its.length > 1 ? '\n' : ' · ');
  const label = p => (p.item_index != null && its.length > 1 ? '#' + p.item_index : '');
  const cost = o.supplier_cost != null && (norm(o.sheet_cost) === '' || Number(norm(o.sheet_cost)) === Number(o.supplier_cost)) ? Number(o.supplier_cost).toFixed(2) : norm(o.sheet_cost);
  const fee = o.supplier_cancel_fee != null ? Number(o.supplier_cancel_fee).toFixed(2) : norm(o.sheet_cancel_fee);
  return {
    id: Number(o.id), ref: norm(o.order_ref) || '#' + o.id, date: norm(o.order_date) || new Date(Number(o.created_at) * 1000).toISOString().slice(0, 10), createdAt: Number(o.created_at),
    client: clientLabel({ display_name: o.client_name, username: o.client_username }), shop: norm(o.shop), status: o.status, statusAt: statusAt(o), tab: tabOf(o), ship: shipWord(o),
    cancelRequested: o.status === 'cancellation_requested',
    cancelReply: o.status === 'cancellation_requested' && o.cancel_reply_at ? { why: norm(o.cancel_reply), at: Number(o.cancel_reply_at), by: norm(o.cancel_reply_by) } : null,
    // What the order was before the request (e.g. shipped): the panel warns before accepting a cancel of a shipped order.
    cancelFrom: o.status === 'cancellation_requested' ? norm(o.cancellation_previous_status) : '',
    cancelDeclined: o.cancel_reply_at && !['cancellation_requested', 'cancelled'].includes(o.status) ? { why: norm(o.cancel_reply), at: Number(o.cancel_reply_at) } : null,
    cancelFeeWhy: o.status === 'cancelled' ? norm(o.cancel_fee_reason) : '',
    boughtAt: o.bought_at == null ? null : Number(o.bought_at), boughtBy: norm(o.bought_by),
    qty: Number(o.quantity || 1), product, links: String(o.etsy_url || '').split(/\s+/).filter(Boolean),
    photos: photos.map(p => { const u = `/api/portal/sheet-photos/${o.id}/${p.id}?key=${photoSignature(env, o.id, p.id)}`; return { url: u, thumb: u + '&size=thumb', label: label(p) }; }),
    buyer: norm(o.buyer_name), address: addressLines(o), country: COUNTRY[norm(o.destination).toUpperCase()] || norm(o.destination),
    taxNumber: norm(o.tax_number), giftMessage: norm(o.gift_message), notes: (savedPriceFlag(o) + norm(o.notes)).trim(),
    clientPaid: paid.has(Number(o.id)) ? 'paid' : Number(o.price) > 0 ? 'not_paid' : 'no_bill',
    revision: !!o.revision_status,
    cells: { cost, itemCosts: norm(o.item_costs), tracking: norm(o.tracking_number), courier: norm(o.courier), delayed: !!o.delayed_at, reason: norm(o.delay_reason), domestic: norm(o.domestic_tracking), cancelFee: fee },
    edits: edits || {},
    // Prefill for "Edit details" (25 Nov 2026): the same product and ship-to the card already shows, field by field.
    details: { itemTitle: norm(o.item_title), variant: norm(o.variant), qty: Number(o.quantity || 1), multi: its.length > 1, buyer: norm(o.buyer_name), address1: norm(o.address_line_1), address2: norm(o.address_line_2), city: norm(o.city), region: norm(o.region), zip: norm(o.postal_code) },
  };
}

async function loadOrders(DB, where = '', binds = []) {
  return (await DB.prepare(`SELECT o.*, u.display_name AS client_name, u.username AS client_username, s.name AS shop FROM client_orders o
    JOIN users u ON u.id = o.client_id AND u.role = 'client' AND NOT u.archived LEFT JOIN client_stores s ON s.id = o.store_id
    WHERE NOT o.archived ${where} ORDER BY o.created_at DESC, o.id DESC`).bind(...binds).all()).results || [];
}
async function withDetails(DB, env, rows) {
  const ids = rows.map(r => Number(r.id)), photos = new Map(), edits = new Map();
  for (let i = 0; i < ids.length; i += 300) {
    const part = ids.slice(i, i + 300), q = part.map(() => '?').join(',');
    if (!part.length) continue;
    for (const p of (await DB.prepare(`SELECT id, order_id, item_index FROM order_photos WHERE order_id IN (${q}) ORDER BY id`).bind(...part).all()).results || [])
      photos.set(Number(p.order_id), [...(photos.get(Number(p.order_id)) || []), p].slice(0, 8));
    for (const e of (await DB.prepare(`SELECT order_id, field, by_name, created_at FROM supplier_edits WHERE order_id IN (${q}) ORDER BY created_at, id`).bind(...part).all()).results || [])
      edits.set(Number(e.order_id), { ...(edits.get(Number(e.order_id)) || {}), [e.field]: { by: e.by_name, at: Number(e.created_at) } });
  }
  const paid = await paidOrders(DB);
  return rows.map(o => queueOrder(env, o, photos.get(Number(o.id)) || [], paid, edits.get(Number(o.id))));
}
export async function queueList(DB, env) {
  const since = now() - KEEP_DONE_DAYS * 86400;
  const rows = await loadOrders(DB, `AND (o.status NOT IN ('shipped','delivered','cancelled') OR COALESCE(o.status_changed_at, o.updated_at, o.created_at) >= ?)`, [since]);
  return withDetails(DB, env, rows);
}
async function queueOne(DB, env, id) {
  const rows = await loadOrders(DB, 'AND o.id = ?', [id]);
  return rows.length ? (await withDetails(DB, env, rows))[0] : null;
}
// Other orders (not cancelled) with the same tracking number: a warning while typing, never a block.
async function sameTracking(DB, id, tracking) {
  if (!norm(tracking)) return [];
  const rows = (await DB.prepare("SELECT id, order_ref FROM client_orders WHERE id <> ? AND NOT archived AND status <> 'cancelled' AND LOWER(TRIM(tracking_number)) = LOWER(?) LIMIT 5").bind(id, norm(tracking)).all()).results || [];
  return rows.map(r => norm(r.order_ref) || '#' + r.id);
}

const FIELDS = ['cost', 'itemCosts', 'tracking', 'courier', 'shipped', 'delayed', 'reason', 'domestic', 'cancelFee', 'bought', 'accept', 'details', 'cancelAnswer'];
// Erwin, 25 Nov 2026: Ada and Ye may change prices, tracking and details at any time (shipped, paid or cancelled too);
// every change is logged for the admin bell. They also accept new orders (pending -> processing).
const DETAIL_COLS = { itemTitle: ['item_title', 300], variant: ['variant', 300], qty: ['quantity', 0], buyer: ['buyer_name', 120], address1: ['address_line_1', 200], address2: ['address_line_2', 200], city: ['city', 120], region: ['region', 120], zip: ['postal_code', 40] };
const ADDRESS_KEYS = ['buyer', 'address1', 'address2', 'city', 'region', 'zip'];
async function adminNote(DB, o, detail, t) { await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'supplier_sheet','admin',?,?)").bind(o.id, o.client_id, JSON.stringify(detail), t).run(); }
// Saves one box. Returns { order, warn } or throws { status, message }.
export async function saveCell(DB, env, waitUntil, me, id, field, value) {
  const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
  if (!FIELDS.includes(field)) fail(400, 'Unknown field.');
  return withOrderLock(DB, 'supplier-edit:' + id, async () => {
    const o = (await loadOrders(DB, 'AND o.id = ?', [id]))[0];
    if (!o) fail(404, 'Not found');
    const t = now(), by = me.display_name || me.username, open = ['pending', 'processing', 'cancellation_requested'].includes(o.status);
    const cancelled = ['cancelled', 'cancellation_requested'].includes(o.status), shipped = ['shipped', 'delivered'].includes(o.status);
    const v = typeof value === 'boolean' ? value : norm(value);
    // What the website holds now; the saved box replaces one of them.
    const cells = { cost: o.sheet_cost, tracking: o.sheet_tracking, courier: o.sheet_courier, shipped: o.sheet_shipped, delayed: o.sheet_delayed, reason: o.sheet_delay_reason, cancelFee: o.sheet_cancel_fee, by };
    let sheetField = true;
    if (field === 'cost') {
      if (v !== '' && !(/^\d{1,5}(\.\d{1,2})?$/.test(v)) && !(o.revision_status && NO_WORD.test(v))) fail(400, 'Type the total cost in US dollars, e.g. 17.90.');
      if (o.status === 'cancelled') {
        // A cancelled order is not billed again: the cost is recorded for the team, the admin is told.
        const n = v === '' ? null : Number(v);
        await DB.prepare('UPDATE client_orders SET supplier_cost=?, sheet_cost=?, updated_at=? WHERE id=?').bind(n, v, t, id).run();
        await adminNote(DB, o, { f: 'cost', from: norm(o.sheet_cost), to: v, by: by.slice(0, 60) }, t); sheetField = false;
      } else cells.cost = v;
    } else if (field === 'tracking') {
      if (v.length > 120 || /\s/.test(v)) fail(400, 'Type one tracking number, without spaces.');
      if (shipped && !v) fail(409, 'This order is shipped: its tracking number can’t be cleared.');
      cells.tracking = v;
      if (v && !norm(o.sheet_courier) && !norm(o.courier)) { const g = await guessCourier(DB, v); if (g) cells.courier = g; }
    } else if (field === 'courier') {
      if (v && !(await courierList(DB)).includes(v)) fail(400, 'Pick a courier from the list.');
      cells.courier = v;
    } else if (field === 'shipped') {
      if (value !== true) {
        // Set back to not shipped (a mistake): the order is open again, the client and admin see the status change.
        if (!shipped) fail(409, 'This order is not shipped.');
        await changeStatus(DB, o, 'status', { status: 'processing' }, true, 'admin');
        await DB.prepare("UPDATE client_orders SET sheet_shipped='' WHERE id=?").bind(id).run();
        await adminNote(DB, o, { f: 'unshipped', by: by.slice(0, 60) }, t);
        sheetField = false;
      } else {
      if (o.status === 'cancellation_requested') fail(409, 'The client asked to cancel this order: don’t ship it. Direct Line will tell you.');
      if (!['pending', 'processing'].includes(o.status)) fail(409, 'This order can’t be shipped.');
      if (!norm(o.tracking_number)) fail(409, 'Add the tracking number first.');
      cells.shipped = SHIPPED; }
    } else if (field === 'accept') {
      if (o.status !== 'pending') fail(409, 'This order is already accepted.');
      await changeStatus(DB, o, 'status', { status: 'processing' }, true, 'admin');
      await adminNote(DB, o, { f: 'accepted', by: by.slice(0, 60) }, t);
      sheetField = false;
    } else if (field === 'cancelAnswer') {
      // The supplier answers a client's cancel request (Erwin, 4 Dec 2026): accept it with their cancellation fee (the
      // order is cancelled at once, the client is told by "Direct Line"), or say it can't be cancelled any more, with a
      // reason the admins and the client see (the request closes, see below). Our own fee on the order stays the usual rule (admins decide it, see order-status.mjs).
      if (o.status !== 'cancellation_requested') fail(409, 'This order has no open cancel request.');
      const a = value && typeof value === 'object' ? value : fail(400, 'Nothing to save.');
      if (a.accept === true) {
        const fee = norm(a.fee);
        if (fee !== '' && !/^\d{1,4}(\.\d{1,2})?$/.test(fee)) fail(400, 'Type the fee in US dollars, e.g. 4.');
        const feeWhy = norm(a.feeReason).replace(/[\r\n]+/g, ' ');
        if (feeWhy.length > 300) fail(400, 'Keep the reason under 300 characters.');
        if (fee !== norm(o.sheet_cancel_fee)) { const res = await applySupplierRow(DB, o, { ...cells, cancelFee: fee }, t); if (res.skipped.length) fail(400, res.skipped.join('; ')); }
        const fresh = await DB.prepare('SELECT * FROM client_orders WHERE id = ?').bind(id).first();
        await changeStatus(DB, fresh, 'approve-cancellation', {}, true, 'admin');
        await DB.prepare("UPDATE client_orders SET cancel_reply='', cancel_reply_at=NULL, cancel_reply_by='', cancel_fee_reason=? WHERE id=?").bind(feeWhy, id).run();
        await adminNote(DB, o, { f: 'cxl_ok', to: fee, ...(feeWhy ? { why: feeWhy } : {}), by: by.slice(0, 60) }, t);
      } else {
        const why = toEnglishReason(norm(a.reason).replace(/[\r\n]+/g, ' '));
        if (!why) fail(400, 'Write why it can’t be cancelled.');
        if (why.length > 300) fail(400, 'Keep the reason under 300 characters.');
        // 15 Dec 2026 (Erwin): "can't cancel" now closes the request. The order goes back to where it was (e.g. Shipped) and
        // the client sees "Cancel request declined" with this reason (never the supplier's name). Before, the request stayed
        // open until an admin rejected it, so answered requests piled up in the supplier's list.
        await DB.prepare('UPDATE client_orders SET cancel_reply_by=? WHERE id=?').bind(by.slice(0, 60), id).run();
        await changeStatus(DB, o, 'reject-cancellation', { why }, true, 'admin');
        await adminNote(DB, o, { f: 'cxl_no', why, by: by.slice(0, 60) }, t);
      }
      sheetField = false;
    } else if (field === 'details') {
      const d = value && typeof value === 'object' ? value : fail(400, 'Nothing to save.'), set = [], binds = [], changed = [];
      for (const [k, [col, max]] of Object.entries(DETAIL_COLS)) {
        if (d[k] === undefined) continue;
        let nv;
        if (k === 'qty') { nv = Number(d[k]); if (!Number.isInteger(nv) || nv < 1 || nv > 999) fail(400, 'Quantity must be a whole number from 1 to 999.'); }
        else { nv = norm(d[k]).replace(/[\r\n]+/g, ' '); if (nv.length > max) fail(400, 'Too long: ' + k + '.'); if (['itemTitle', 'buyer', 'address1', 'city'].includes(k) && !nv) fail(400, 'This can’t be empty: ' + k + '.'); }
        if (String(nv) === String(k === 'qty' ? Number(o.quantity || 1) : norm(o[col]))) continue;
        set.push(col + '=?'); binds.push(nv); changed.push(k);
      }
      if (!changed.length) return { order: await queueOne(DB, env, id), warn: null };
      if (changed.some(k => ADDRESS_KEYS.includes(k))) { set.push('address_changed_at=?'); binds.push(t); }
      await DB.prepare(`UPDATE client_orders SET ${set.join(', ')}, updated_at=? WHERE id=?`).bind(...binds, t, id).run();
      await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'edited','admin',?,?)").bind(id, o.client_id, changed.every(k => ADDRESS_KEYS.includes(k)) ? 'customer' : '', t).run();
      await adminNote(DB, o, { f: 'details', fields: changed, by: by.slice(0, 60) }, t);
      sheetField = false;
    } else if (field === 'delayed') {
      if (!open) fail(409, 'Only orders that are not shipped yet can be delayed.');
      cells.delayed = value === true ? DELAYED : ON_TIME; cells.reason = value === true ? norm(o.delay_reason) : '';
    } else if (field === 'reason') {
      if (!o.delayed_at) fail(409, 'Mark the order as possibly delayed first.');
      if (v.length > 300) fail(400, 'Keep the reason under 300 characters.');
      cells.delayed = DELAYED; cells.reason = v;
    } else if (field === 'cancelFee') {
      if (!cancelled) fail(409, 'A cancellation fee is only for cancelled orders or cancel requests.');
      if (v !== '' && !/^\d{1,4}(\.\d{1,2})?$/.test(v)) fail(400, 'Type the fee in US dollars, e.g. 4.');
      cells.cancelFee = v;
    } else sheetField = false;

    if (sheetField) {
      const out = await applySupplierRow(DB, o, cells, t);
      if (out.skipped.length) fail(400, out.skipped.join('; '));
    } else if (field === 'domestic') {
      if (v.length > 120) fail(400, 'Type one tracking number.');
      await DB.prepare('UPDATE client_orders SET domestic_tracking=? WHERE id=?').bind(v || null, id).run();
    } else if (field === 'itemCosts') {
      if (v.length > 300 || (v && !/^[\d.,\s$]+$/.test(v))) fail(400, 'Type one cost per product, separated by commas, e.g. 10.90, 9.00.');
      const before = itemPrices(o), after = itemPrices({ ...o, item_costs: v });
      await DB.prepare('UPDATE client_orders SET item_costs=? WHERE id=?').bind(v || null, id).run();
      // The client gets a bell when the prices per product appear or change, as from the sheet.
      if (after && o.status !== 'cancelled' && JSON.stringify(after) !== JSON.stringify(before))
        await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'item_prices','admin',?,?)").bind(id, o.client_id, after.map(n => '$' + n.toFixed(2)).join(' · '), t).run();
    } else if (field === 'bought') {
      if (value === true && o.status === 'cancellation_requested') fail(409, 'The client asked to cancel this order: don’t buy it. Direct Line will tell you.');
      if (!['pending', 'processing'].includes(o.status)) fail(409, 'Only orders not shipped yet can be marked bought.');
      await DB.prepare('UPDATE client_orders SET bought_at=?, bought_by=? WHERE id=?').bind(value === true ? t : null, value === true ? by.slice(0, 60) : '', id).run();
    }
    await DB.prepare('INSERT INTO supplier_edits (order_id, field, user_id, by_name, created_at) VALUES (?,?,?,?,?)').bind(id, field, Number(me.id), by.slice(0, 60), t).run();
    // The sheet keeps up while both exist: the supplier's cells first, then the row (status, tab moves).
    if (googleSheetsConfigured(env) && field !== 'bought') {
      const sync = (async () => { await writeSupplierCells(DB, env, id); await syncPortalOrderToGoogleSheet(DB, env, id); })().catch(e => console.error('Supplier portal edit: sheet write failed', e));
      if (waitUntil) waitUntil(sync); else await sync;
    }
    const order = await queueOne(DB, env, id);
    return { order, warn: field === 'tracking' ? { sameTracking: await sameTracking(DB, id, v) } : null };
  });
}

// New-order alerts: orders created since the supplier last looked, and open cancel requests.
export async function alerts(DB, me) {
  const seen = Number((await DB.prepare('SELECT notif_seen_at FROM users WHERE id = ?').bind(me.id).first())?.notif_seen_at || 0);
  const q = (where, b = []) => DB.prepare(`SELECT COUNT(*) AS n FROM client_orders o JOIN users u ON u.id = o.client_id AND u.role = 'client' AND NOT u.archived WHERE NOT o.archived ${where}`).bind(...b).first();
  const fresh = Number((await q("AND o.created_at > ? AND o.status IN ('pending','processing','cancellation_requested') AND o.bought_at IS NULL AND COALESCE(o.tracking_number, '') = ''", [seen]))?.n || 0);
  const cancelReq = Number((await q("AND o.status = 'cancellation_requested' AND o.cancel_reply_at IS NULL"))?.n || 0); // answered ones wait for a close, not an answer
  return { newOrders: fresh, cancelRequests: cancelReq, seenAt: seen, items: await alertItems(DB, seen) };
}
// What the bell lists (17 Nov 2026, Erwin: the bell only showed a count): newest first, at most 8 of each kind.
// Only order numbers and product names: never prices, our fee or the buyer's details.
async function alertItems(DB, seen) {
  const rows = async (sql, b = []) => ((await DB.prepare(sql).bind(...b).all()).results || []);
  const live = "JOIN users u ON u.id = o.client_id AND u.role = 'client' AND NOT u.archived WHERE NOT o.archived";
  // Product as the Orders list shows it: the item title and the variant (17 Nov 2026: store orders often have only a
  // variant, e.g. "Gold, one size"); several lines: the first variant + how many more.
  const productOf = r => { const its = lines(r); const v = its.length > 1 ? `${norm(its[0].variant) || its[0].quantity + ' pcs'} +${its.length - 1}` : norm(r.variant); return [norm(r.item_title), v].filter(Boolean).join(' · '); };
  const order = kind => r => ({ kind, id: Number(r.id), ref: r.order_ref || '', title: productOf(r), at: Number(r.at || 0) });
  const fresh = await rows(`SELECT o.id, o.order_ref, o.item_title, o.variant, o.items, o.created_at AS at FROM client_orders o ${live} AND o.created_at > ? AND o.status IN ('pending','processing','cancellation_requested') AND o.bought_at IS NULL AND COALESCE(o.tracking_number, '') = '' ORDER BY o.created_at DESC LIMIT 8`, [seen]);
  const cancel = await rows(`SELECT o.id, o.order_ref, o.item_title, o.variant, o.items, o.updated_at AS at FROM client_orders o ${live} AND o.status = 'cancellation_requested' ORDER BY o.updated_at DESC LIMIT 8`);
  const reqOrders = await rows(`SELECT o.id, o.order_ref, o.item_title, o.variant, o.items, o.updated_at AS at FROM client_orders o ${live} AND o.revision_status = 'open' ORDER BY o.updated_at DESC LIMIT 8`);
  const prod = "FROM portal_products p JOIN users u ON u.id = p.client_id AND u.role = 'client' AND NOT u.archived";
  const quotes = await rows(`SELECT p.id, p.name, p.variant FROM portal_products p JOIN users u ON u.id = p.client_id AND u.role = 'client' AND NOT u.archived WHERE p.status = 'awaiting_quote' AND p.revision_status = '' ORDER BY p.id DESC LIMIT 8`);
  const reqProducts = await rows(`SELECT p.id, p.name, p.variant ${prod} WHERE p.revision_status = 'open' ORDER BY p.id DESC LIMIT 8`);
  const back = await rows("SELECT r.id, r.submitted_at, r.reason FROM supplier_receipts r WHERE r.status = 'rejected' AND NOT r.archived ORDER BY r.decided_at DESC LIMIT 8").catch(() => []);
  const product = kind => r => ({ kind, id: Number(r.id), ref: '', title: [r.name, r.variant].filter(Boolean).join(' · '), at: 0 });
  return [...fresh.map(order('order')), ...cancel.map(order('cancel')), ...quotes.map(product('quote')), ...reqOrders.map(order('request')), ...reqProducts.map(product('request')),
    ...back.map(r => ({ kind: 'receipt', id: Number(r.id), ref: 'R-' + new Date(Number(r.submitted_at) * 1000).getUTCFullYear() + '-' + String(r.id).padStart(4, '0'), title: r.reason || '', at: 0 }))];
}

// All photos of one order in a zip (files stored, not compressed).
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], central = []; let offset = 0;
  const u16 = n => [n & 0xff, (n >>> 8) & 0xff], u32 = n => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  for (const [name, data] of files) {
    const nameB = Buffer.from(name), crc = crc32(data);
    const local = Buffer.from([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0)]);
    parts.push(local, nameB, data);
    central.push(Buffer.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameB);
    offset += local.length + nameB.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  return Buffer.concat([...parts, ...central, Buffer.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), ...u16(0)])]);
}
export async function photosZip(DB, env, id) {
  const o = (await loadOrders(DB, 'AND o.id = ?', [id]))[0];
  if (!o) return json({ ok: false, error: 'Not found' }, 404);
  const rows = (await DB.prepare('SELECT id, item_index, mime, data, blob_path, thumb_mime, thumb, thumb_blob_path FROM order_photos WHERE order_id = ? ORDER BY id LIMIT 8').bind(id).all()).results || [];
  const safe = (norm(o.order_ref) || 'order-' + id).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'order-' + id, files = [];
  for (const [i, r] of rows.entries()) {
    const img = await photoBytes(env, r, false);
    if (!img.bytes) continue;
    const ext = img.mime === 'image/png' ? 'png' : img.mime === 'image/webp' ? 'webp' : 'jpg';
    files.push([`${safe}-${r.item_index != null ? 'product-' + r.item_index : 'photo-' + (i + 1)}.${ext}`, Buffer.from(img.bytes)]);
  }
  if (!files.length) return json({ ok: false, error: 'This order has no photos.' }, 404);
  return new Response(zip(files), { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${safe}-photos.zip"`, 'cache-control': 'no-store' } });
}

export async function routeQueue(request, path, ctx, me) {
  const { DB, env, waitUntil } = ctx, method = request.method;
  if (path === '/supplier/orders' && method === 'GET') return json({ ok: true, updatedAt: now(), couriers: await courierList(DB), orders: await queueList(DB, env) });
  const one = /^\/supplier\/orders\/(\d+)$/.exec(path);
  if (one && method === 'PUT') {
    const body = await request.json().catch(() => ({}));
    try { return json({ ok: true, ...(await saveCell(DB, env, waitUntil, me, Number(one[1]), String(body.field || ''), body.value)) }); }
    catch (e) { return json({ ok: false, error: e.message }, e.status || (e.busy ? 409 : 500)); }
  }
  // A courier that isn't on the list yet (Erwin, 19 Nov 2026): the supplier adds it from the courier box.
  if (path === '/supplier/couriers' && method === 'POST') {
    const name = norm((await request.json().catch(() => ({}))).name).replace(/\s+/g, ' ');
    if (!name || name.length > 40 || /[\r\n]/.test(name)) return json({ ok: false, error: 'Type the courier name (up to 40 characters).' }, 400);
    const list = await courierList(DB), same = list.find(c => c.toLowerCase() === name.toLowerCase());
    if (same) return json({ ok: true, couriers: list, courier: same });
    await DB.prepare("INSERT INTO portal_settings (key, value) VALUES ('couriers', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind([...list, name].join('\n')).run();
    const dd = updateCourierDropdown(DB, env).catch(e => console.error('Courier dropdown update failed', e)); if (waitUntil) waitUntil(dd); else await dd;
    return json({ ok: true, couriers: await courierList(DB), courier: name });
  }
  const zipM = /^\/supplier\/orders\/(\d+)\/photos\.zip$/.exec(path);
  if (zipM && method === 'GET') return photosZip(DB, env, Number(zipM[1]));
  if (path === '/supplier/alerts' && method === 'GET') return json({ ok: true, ...(await alerts(DB, me)) });
  if (path === '/supplier/alerts/seen' && method === 'POST') { await DB.prepare('UPDATE users SET notif_seen_at=? WHERE id=?').bind(now(), me.id).run(); return json({ ok: true }); }
  return null;
}
