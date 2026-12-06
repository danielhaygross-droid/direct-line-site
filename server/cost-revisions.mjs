// Cost revisions (Erwin, 27 Oct 2026): a client asks for a lower cost on an order or a quoted product when the
// supplier's cost leaves little or no profit at their Etsy price. The competitor price (what their listing is based
// on) is required. Decisions:
//   - the supplier gives the new cost in the sheet (the request shows in the Competitor price column); an admin can
//     also answer from the dashboard;
//   - an order's bill only changes after an admin approves the new cost; since 3 Nov 2026 a lower cost from the supplier
//     is approved by itself (see offerFromSheet), and the supplier can type NO when the cost can't be lower;
//   - a revised product quote is the product's price from then on (future orders use it; past orders keep their bill);
//   - a client can ask again any time after an answer (one open request per order or product).
// Requests are kept (cost_revisions), never deleted. status: open (waiting for the supplier) -> offered (supplier gave a
// new cost, waiting for an admin; orders only) -> done (result lowered / kept, with an optional reply).
export const REVISION_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cost_revisions (
     id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES users(id),
     order_id INTEGER REFERENCES client_orders(id), product_id INTEGER REFERENCES portal_products(id),
     competitor_price DOUBLE PRECISION NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open',
     old_price DOUBLE PRECISION, offered_cost DOUBLE PRECISION, new_price DOUBLE PRECISION, result TEXT NOT NULL DEFAULT '',
     reply TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, answered_at INTEGER)`,
  'CREATE INDEX IF NOT EXISTS cost_revisions_order_idx ON cost_revisions (order_id, id)',
  'CREATE INDEX IF NOT EXISTS cost_revisions_product_idx ON cost_revisions (product_id, id)',
  // '' or 'open' / 'offered': quick to read when the sheet rows and lists are built.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS revision_status TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE portal_products ADD COLUMN IF NOT EXISTS revision_status TEXT NOT NULL DEFAULT ''",
  // An order with several products: the client gives a competitor price per product (Erwin, 30 Oct 2026), kept as
  // the text the supplier reads, e.g. "Product 2: $20.00 · Product 3: $25.00"; competitor_price is then their sum.
  "ALTER TABLE cost_revisions ADD COLUMN IF NOT EXISTS items TEXT NOT NULL DEFAULT ''",
  // What the last answered request ended with, for the sheet (3 Nov 2026): 'new cost $15.90' or 'cost kept'; '' when none
  // (or the supplier's cost changed again later).
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS revision_done TEXT NOT NULL DEFAULT ''",
];
const r2 = n => Math.round(Number(n || 0) * 100) / 100;
const now = () => Math.floor(Date.now() / 1000);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const usd = n => '$' + Number(n).toFixed(2);
import { productLinkList } from './item-costs.mjs';
// What the supplier reads in the Competitor price column (Erwin, 3 Nov 2026: in the sheet you can see where each request
// stands): orange while it waits for the supplier, purple once the supplier gave a new cost that waits for us, no
// colour when it is done (the green was taken off on 9 Nov 2026). The sheet's colour rules read the start of the text.
export const REVISION_FLAG = 'COST REVISION REQUESTED', REVISION_SENT = 'NEW COST SENT', REVISION_DONE = '✓ REVISION DONE';
// The second line says it in Chinese (3 Nov 2026); the rules and counters only read the English start.
const doneZh = done => done.replace(/^new cost /, '新成本 ').replace(/^cost kept(: )?/, (m, why) => '成本不变' + (why ? '：' : ''));
export const competitorCell = (text, status, offered = null, done = '') => status === 'offered' && offered != null ? `${REVISION_SENT}: ${usd(offered)}, waiting for Direct Line (client's price: ${text || '—'})\n已报新价，等待 Direct Line 确认`
  : status ? `${`${REVISION_FLAG}: ${text || ''}`.trim()}\n客户请求降价` : done ? `${REVISION_DONE}: ${done}${text ? ` (client's price: ${text})` : ''}\n降价请求已完成：${doneZh(done)}` : text || '';
// "The cost can't be lower": the supplier types NO and the reason in Total cost on an orange row (Erwin, 3 Nov 2026:
// "they need to give a reason why it's not accepted"), e.g. "NO: factory price went up". KEEP / SAME work like NO, and
// so do 不能降价 / 不能 / 无法 ("不能降价：工厂涨价"), with Chinese punctuation too.
export const NO_WORD = /^\s*(?:(?:no|keep|same)\b|不能降价|不能|无法降价|无法)[\s:：.,，、\-–]*([\s\S]*)$/i;
export const noReason = v => (NO_WORD.exec(String(v ?? '')) || [])[1]?.replace(/\s+/g, ' ').trim().slice(0, 300) || '';

const out = r => r ? { id: Number(r.id), status: r.status, competitorPrice: Number(r.competitor_price), note: r.note || '', oldPrice: r.old_price == null ? null : Number(r.old_price),
  offeredCost: r.offered_cost == null ? null : Number(r.offered_cost), newPrice: r.new_price == null ? null : Number(r.new_price), result: r.result || '', reply: r.reply || '',
  items: r.items || '', createdAt: Number(r.created_at), answeredAt: r.answered_at == null ? null : Number(r.answered_at) } : null;

const amount = v => { const raw = String(v ?? '').replace(/[$,\s]/g, ''), n = Number(raw); return raw && Number.isFinite(n) && n > 0 && n < 1e6 ? r2(n) : null; };
// { price, note, items }: one competitor price, or (several products) body.items = [{ n: 2, competitorPrice: 20 }, …]
// for the products the client asks about (at least one; products = how many product links the order has).
function input(body, products = 1) {
  const note = String(body?.note || '').trim().slice(0, 1000);
  if (products > 1 && Array.isArray(body?.items)) {
    const list = body.items.filter(x => String(x?.competitorPrice ?? '').trim() !== '').map(x => ({ n: Number(x.n), price: amount(x.competitorPrice) }));
    if (!list.length) throw fail('Enter the competitor price of at least one product (USD).');
    if (list.some(x => x.price == null)) throw fail('Enter the competitor price in USD (the price your listing is based on).');
    if (list.some(x => !Number.isInteger(x.n) || x.n < 1 || x.n > products) || new Set(list.map(x => x.n)).size !== list.length) throw fail('Choose the products from this order.');
    list.sort((a, b) => a.n - b.n);
    return { price: r2(list.reduce((t, x) => t + x.price, 0)), note, items: list.map(x => `Product ${x.n}: ${usd(x.price)}`).join(' · ') };
  }
  const price = amount(body?.competitorPrice);
  if (price == null) throw fail('Enter the competitor price in USD (the price your listing is based on).');
  return { price, note, items: '' };
}

// Latest request of each order / product (or null): { [id]: revision }.
export async function latestRevisions(DB, kind, clientId = null) {
  const col = kind === 'order' ? 'order_id' : 'product_id';
  const rows = (await DB.prepare(`SELECT DISTINCT ON (${col}) * FROM cost_revisions WHERE ${col} IS NOT NULL ${clientId == null ? '' : 'AND client_id = ?'} ORDER BY ${col}, id DESC`).bind(...(clientId == null ? [] : [clientId])).all()).results || [];
  return new Map(rows.map(r => [Number(r[col]), out(r)]));
}
export async function withRevisions(DB, list, kind, clientId = null) {
  const map = await latestRevisions(DB, kind, clientId);
  return list.map(x => ({ ...x, revision: map.get(Number(x.id)) || null }));
}

// The client asks. Orders: priced, not cancelled or delivered. Products: quoted (approved).
export async function requestRevision(DB, kind, id, clientId, body, t = now()) {
  if (kind === 'order') {
    const o = await DB.prepare('SELECT * FROM client_orders WHERE id = ? AND client_id = ? AND NOT archived').bind(id, clientId).first();
    if (!o) throw fail('Not found', 404);
    const f = input(body, productLinkList(o.etsy_url).length), asked = f.items || usd(f.price);
    if (!(Number(o.price) > 0)) throw fail('This order has no cost yet. You can ask once it’s priced.');
    if (['cancelled', 'cancellation_requested', 'delivered'].includes(o.status)) throw fail('A cost revision isn’t possible for this order any more.');
    if (o.revision_status) throw fail('You already asked for a revision of this order. We’ll let you know.', 409);
    await DB.prepare('INSERT INTO cost_revisions (client_id, order_id, competitor_price, note, old_price, items, created_at) VALUES (?,?,?,?,?,?,?)').bind(clientId, id, f.price, f.note, r2(o.price), f.items, t).run();
    await DB.prepare("UPDATE client_orders SET revision_status='open', revision_done='', competitor_price=?, sheet_sync_status='waiting', updated_at=? WHERE id=?").bind(asked, t, id).run();
    await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'revision_requested','client',?,?)").bind(id, clientId, asked + (f.note ? ' · ' + f.note : ''), t).run();
    return;
  }
  const f = input(body);
  const p = await DB.prepare('SELECT * FROM portal_products WHERE id = ? AND client_id = ?').bind(id, clientId).first();
  if (!p) throw fail('Not found', 404);
  if (p.status !== 'approved') throw fail('You can ask for a revision once this product has a price.');
  if (p.revision_status) throw fail('You already asked for a revision of this product. We’ll let you know.', 409);
  await DB.prepare('INSERT INTO cost_revisions (client_id, product_id, competitor_price, note, old_price, created_at) VALUES (?,?,?,?,?,?)').bind(clientId, id, f.price, f.note, p.unit_price == null ? null : r2(p.unit_price), t).run();
  await DB.prepare("UPDATE portal_products SET revision_status='open', competitor_price=?, updated_at=? WHERE id=?").bind(usd(f.price), t, id).run();
  await DB.prepare("INSERT INTO portal_product_events (product_id, client_id, actor, detail, created_at) VALUES (?,?,'client',?,?)").bind(id, clientId, 'Cost revision requested · ' + usd(f.price), t).run();
}

// Supplier sheet: a new Total cost on an order with an open request (Erwin, 3 Nov 2026: "do the change right away
// without me needing to click a button"). When the client's price (cost + our fee) goes down, by less than half, it is
// approved at once, like an admin's Approve. A higher or equal price, or a drop of more than half (probably a typo),
// waits for an admin. Returns { auto: true, from, to } or { auto: false, why: 'higher' | 'same' | 'half' }.
export function offerCheck(order, cost) {
  const price = r2(Number(cost) + Number(order.commission || 0)), before = r2(order.price);
  if (price < before && price >= before / 2) return { auto: true, from: before, to: price };
  return { auto: false, why: price > before ? 'higher' : price === before ? 'same' : 'half', to: price };
}
export async function offerFromSheet(DB, order, cost, t = now()) {
  const check = offerCheck(order, cost);
  if (check.auto) { await answerOrder(DB, order.id, { action: 'approve', cost }, t); return check; }
  await DB.prepare("UPDATE cost_revisions SET status='offered', offered_cost=? WHERE id = (SELECT id FROM cost_revisions WHERE order_id=? AND status IN ('open','offered') ORDER BY id DESC LIMIT 1)").bind(r2(cost), order.id).run();
  await DB.prepare("UPDATE client_orders SET revision_status='offered', supplier_cost=?, sheet_sync_status='waiting' WHERE id=?").bind(r2(cost), order.id).run();
  return check;
}
// The supplier typed NO and the reason (the cost can't be lower): the price is kept and the client gets the reason as
// the answer, like an admin's Keep the price with a reply. The cost before the request goes back into the sheet (see
// websiteSupplierCells in supplier-sheet.mjs) and the reason shows in the Competitor price cell.
export async function supplierKeeps(DB, order, reason = '', t = now()) {
  const was = order.revision_status === 'offered' && order.quoted_unit_price == null ? r2(Number(order.price) - Number(order.commission || 0)) : order.supplier_cost == null ? null : r2(order.supplier_cost);
  if (was != null) await DB.prepare('UPDATE client_orders SET supplier_cost=? WHERE id=?').bind(was, order.id).run();
  await answerOrder(DB, order.id, { action: 'keep', reply: reason }, t);
  if (reason) await DB.prepare('UPDATE client_orders SET revision_done=? WHERE id=?').bind('cost kept: ' + reason, order.id).run();
  return was;
}

// Admin answers an order: approve a new supplier cost (bill = cost + our fee) or keep the price (with a reply).
// Returns { oldPrice, newPrice } when the bill changed.
export async function answerOrder(DB, id, body, t = now()) {
  const o = await DB.prepare('SELECT * FROM client_orders WHERE id=?').bind(id).first();
  if (!o) throw fail('Not found', 404);
  const rev = await DB.prepare("SELECT * FROM cost_revisions WHERE order_id=? AND status IN ('open','offered') ORDER BY id DESC LIMIT 1").bind(id).first();
  if (!rev) throw fail('There is no open cost revision on this order.', 409);
  const reply = String(body?.reply || '').trim().slice(0, 1000);
  let changed = null;
  if (body?.action === 'approve') {
    const cost = Number(body.cost ?? rev.offered_cost);
    if (!Number.isFinite(cost) || cost < 0 || cost >= 1e7) throw fail('Enter the new supplier cost (USD).');
    const price = r2(cost + Number(o.commission || 0)), before = r2(o.price);
    await DB.prepare('UPDATE client_orders SET supplier_cost=?, product_cost=?, shipping_fee=NULL, price=?, quoted_unit_price=NULL, price_source=NULL, updated_at=? WHERE id=?').bind(r2(cost), price, price, t, id).run();
    if (price !== before) { await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'price_changed','admin',?,?)").bind(id, o.client_id, before.toFixed(2) + '|' + price.toFixed(2), t).run(); changed = { oldPrice: before, newPrice: price }; }
    await DB.prepare("UPDATE cost_revisions SET status='done', result=?, new_price=?, offered_cost=?, reply=?, answered_at=? WHERE id=?").bind(price < before ? 'lowered' : price > before ? 'raised' : 'kept', price, r2(cost), reply, t, rev.id).run();
  } else if (body?.action === 'keep') {
    await DB.prepare("UPDATE cost_revisions SET status='done', result='kept', new_price=?, reply=?, answered_at=? WHERE id=?").bind(r2(o.price), reply, t, rev.id).run();
  } else throw fail('Choose Approve or Keep the price.');
  const done = await DB.prepare('SELECT * FROM cost_revisions WHERE id=?').bind(rev.id).first();
  await DB.prepare("UPDATE client_orders SET revision_status='', revision_done=?, competitor_price=?, sheet_sync_status='waiting', updated_at=? WHERE id=?").bind(doneText(done), rev.items || usd(rev.competitor_price), t, id).run();
  await DB.prepare("INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,'revision_answered','admin',?,?)").bind(id, o.client_id, done.result + (reply ? '|' + reply : ''), t).run();
  // The final price is known: a "wait for the item to measure" hold ends (the answer above is the client's notice).
  if (o.hold_kind === 'measure') await DB.prepare("UPDATE client_orders SET hold_kind = '', hold_reason = '', hold_until = '', hold_at = NULL, hold_by = '' WHERE id = ?").bind(id).run();
  return changed;
}

// What the sheet shows on a finished request (see competitorCell).
export const doneText = r => !r || r.status !== 'done' ? '' : ['lowered', 'raised'].includes(r.result) && r.offered_cost != null ? 'new cost ' + usd(r.offered_cost) : ['lowered', 'raised', 'kept'].includes(r.result) ? 'cost kept' : '';
// A cancelled order closes its open request (result 'closed'), so the sheet row shows the red "cancelled" colour, not
// the orange revision one (Erwin, 28 Oct 2026).
export async function closeRevisionOnCancel(DB, orderId, t = now()) {
  const r = await DB.prepare("UPDATE cost_revisions SET status='done', result='closed', answered_at=? WHERE order_id=? AND status IN ('open','offered') RETURNING competitor_price").bind(t, orderId).first();
  if (!r) return false;
  await DB.prepare("UPDATE client_orders SET revision_status='', revision_done='' WHERE id=?").bind(orderId).run();
  return true;
}
// Products: a new quote (sheet or admin) answers an open request; an admin can also keep the price with a reply.
export async function productRequoted(DB, productId, t = now()) {
  const rev = await DB.prepare("SELECT r.*, p.unit_price, p.status AS pstatus FROM cost_revisions r JOIN portal_products p ON p.id = r.product_id WHERE r.product_id=? AND r.status IN ('open','offered') ORDER BY r.id DESC LIMIT 1").bind(productId).first();
  if (!rev) return false;
  const price = rev.unit_price == null ? null : r2(rev.unit_price), before = rev.old_price == null ? null : Number(rev.old_price);
  const result = rev.pstatus !== 'approved' ? 'kept' : price != null && before != null && price < before ? 'lowered' : price != null && before != null && price > before ? 'raised' : 'kept';
  await DB.prepare("UPDATE cost_revisions SET status='done', result=?, new_price=?, answered_at=? WHERE id=?").bind(result, price, t, rev.id).run();
  await DB.prepare("UPDATE portal_products SET revision_status='' WHERE id=?").bind(productId).run();
  return true;
}
export async function keepProduct(DB, productId, body, t = now()) {
  const rev = await DB.prepare("SELECT r.*, p.unit_price, p.client_id AS pclient FROM cost_revisions r JOIN portal_products p ON p.id = r.product_id WHERE r.product_id=? AND r.status IN ('open','offered') ORDER BY r.id DESC LIMIT 1").bind(productId).first();
  if (!rev) throw fail('There is no open cost revision on this product.', 409);
  const reply = String(body?.reply || '').trim().slice(0, 1000);
  await DB.prepare("UPDATE cost_revisions SET status='done', result='kept', new_price=?, reply=?, answered_at=? WHERE id=?").bind(rev.unit_price == null ? null : r2(rev.unit_price), reply, t, rev.id).run();
  await DB.prepare("UPDATE portal_products SET revision_status='', updated_at=? WHERE id=?").bind(t, productId).run();
  await DB.prepare("INSERT INTO portal_product_events (product_id, client_id, actor, detail, created_at) VALUES (?,?,'admin',?,?)").bind(productId, rev.pclient, 'revision_kept' + (reply ? '|' + reply : ''), t).run();
}
