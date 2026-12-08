// One ledger for every money movement (Erwin, 8 Dec 2026: "proper counting and graphs ... using the most efficient
// model"). Each row is one movement: type, amount (whole cents, never negative except an adjustment that lowers a bill),
// day ('YYYY-MM-DD', UTC), client and/or the supplier, the order or payment it belongs to, a note, who recorded it and
// an archived flag. Nothing is ever deleted.
//
// Types and where they come from (source = '<table>:<id>[:<part>]', one row per source, so the backfill can run again
// and again without counting anything twice):
//   billed          client_orders            the order price on the client's bill (not cancelled, not on hold unpaid)
//   adjustment      client_balance_adjustments  cancellation fee / our fee kept on a cancel / claim refund (note = kind)
//   subscription    client_charges           the monthly subscription on the bill
//   client_payment  client_payments          money a client paid (a transfer confirmation becomes one of these)
//   refund          client_refunds           money sent back to a client
//   our_fee         client_orders            our fee on an order (live, or kept on a cancelled one)
//   supplier_share  client_orders            the supplier share per order that isn't cancelled (Fees & settings rate)
//   supplier_payment supplier_share_payments what the supplier sent Direct Line
//   transfer_cost   recorded here            e.g. WorldFirst's fee on a supplier transfer (admins add it)
//
// The old tables stay as they are and stay the place where the screens write; syncLedger() copies them in (the one-time
// backfill is simply the first sync) and is run before every ledger read. checks/check-ledger.mjs proves the ledger
// totals equal the old totals.
import '../dist/p/earnings-statement.js';

export const LEDGER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ledger (
     id SERIAL PRIMARY KEY, source TEXT NOT NULL UNIQUE, type TEXT NOT NULL, amount_c BIGINT NOT NULL, day TEXT NOT NULL,
     client_id INTEGER, supplier BOOLEAN NOT NULL DEFAULT FALSE, order_id INTEGER, payment_id INTEGER,
     note TEXT NOT NULL DEFAULT '', recorded_by TEXT NOT NULL DEFAULT 'system', archived BOOLEAN NOT NULL DEFAULT FALSE,
     created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS ledger_type_day_idx ON ledger (type, day)',
  'CREATE INDEX IF NOT EXISTS ledger_client_day_idx ON ledger (client_id, day)',
];

export const TRANSFER_COST_DEFAULT = 7;
const now = () => Math.floor(Date.now() / 1000);
const c2 = n => Math.round(Number(n || 0) * 100) / 100;
const DAY_RE = '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
const utcDay = col => `to_char(to_timestamp(${col}) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
const orderDay = `CASE WHEN o.order_date ~ '${DAY_RE}' THEN o.order_date ELSE ${utcDay('o.created_at')} END`;
const deadClient = 'EXISTS (SELECT 1 FROM users u WHERE u.id = o.client_id AND u.archived)';
const paidOrder = 'EXISTS (SELECT 1 FROM payment_orders po JOIN client_payments p ON p.id = po.payment_id AND NOT p.archived WHERE po.order_id = o.id)';
// Our fee kept on a cancelled order: the admin's pick (yes / no), or by itself when the order was paid (same rule as
// cancellations.mjs syncKeptFees and dist/p/earnings-statement.js keptFee).
const keepsFee = `(o.keep_fee = 'yes' OR (o.keep_fee <> 'no' AND ${paidOrder}))`;
const UPSERT = `ON CONFLICT (source) DO UPDATE SET type = EXCLUDED.type, amount_c = EXCLUDED.amount_c, day = EXCLUDED.day,
  client_id = EXCLUDED.client_id, order_id = EXCLUDED.order_id, payment_id = EXCLUDED.payment_id, note = EXCLUDED.note,
  archived = EXCLUDED.archived
  WHERE (ledger.type, ledger.amount_c, ledger.day, ledger.client_id, ledger.order_id, ledger.payment_id, ledger.note, ledger.archived)
    IS DISTINCT FROM (EXCLUDED.type, EXCLUDED.amount_c, EXCLUDED.day, EXCLUDED.client_id, EXCLUDED.order_id, EXCLUDED.payment_id, EXCLUDED.note, EXCLUDED.archived)`;
const INTO = 'INSERT INTO ledger (source, type, amount_c, day, client_id, supplier, order_id, payment_id, note, recorded_by, archived, created_at)';

async function shareRateC(DB) {
  const row = await DB.prepare("SELECT value FROM portal_settings WHERE key = 'supplier_bonus_per_order'").first();
  const v = Number(row?.value ?? 1);
  return Math.round((Number.isFinite(v) && v >= 0 ? v : 1) * 100);
}

// Copies every money movement from the old tables into the ledger (and keeps it up to date). Safe to run any time.
export async function syncLedger(DB) {
  const t = now(), rateC = await shareRateC(DB);
  const run = (sql, ...b) => DB.prepare(sql).bind(...b).run();
  await run(`${INTO} SELECT 'client_orders:' || o.id || ':billed', 'billed', ROUND(o.price * 100), ${orderDay}, o.client_id, FALSE, o.id, NULL, '', 'system',
      (o.archived OR o.status = 'cancelled' OR o.price <= 0 OR ${deadClient} OR (o.hold_kind <> '' AND NOT ${paidOrder})), ${t}
    FROM client_orders o ${UPSERT}`);
  await run(`${INTO} SELECT 'client_orders:' || o.id || ':fee', 'our_fee', ROUND(COALESCE(o.commission, 0) * 100), ${orderDay}, o.client_id, FALSE, o.id, NULL,
      CASE WHEN o.status = 'cancelled' THEN 'kept_fee' ELSE '' END, 'system',
      (o.archived OR ${deadClient} OR COALESCE(o.commission, 0) <= 0 OR (o.status = 'cancelled' AND NOT ${keepsFee})), ${t}
    FROM client_orders o ${UPSERT}`);
  await run(`${INTO} SELECT 'client_orders:' || o.id || ':share', 'supplier_share', ?, ${orderDay}, o.client_id, TRUE, o.id, NULL, '', 'system',
      (o.archived OR ${deadClient} OR o.status = 'cancelled'), ${t}
    FROM client_orders o ${UPSERT}`, rateC);
  await run(`${INTO} SELECT 'client_balance_adjustments:' || a.id, 'adjustment', ROUND(a.amount * 100), ${orderDay}, a.client_id, FALSE, a.order_id, NULL, a.kind, 'system',
      (a.amount = 0 OR COALESCE(o.archived, FALSE) OR EXISTS (SELECT 1 FROM users u WHERE u.id = a.client_id AND u.archived)), ${t}
    FROM client_balance_adjustments a LEFT JOIN client_orders o ON o.id = a.order_id ${UPSERT}`);
  await run(`UPDATE ledger SET archived = TRUE WHERE source LIKE 'client_balance_adjustments:%' AND NOT archived
    AND NOT EXISTS (SELECT 1 FROM client_balance_adjustments a WHERE 'client_balance_adjustments:' || a.id = ledger.source)`);
  await run(`${INTO} SELECT 'client_charges:' || c.id, 'subscription', ROUND(c.amount * 100), ${utcDay('c.created_at')}, c.client_id, FALSE, NULL, NULL, c.kind || ' ' || c.period, 'system',
      (c.archived OR EXISTS (SELECT 1 FROM users u WHERE u.id = c.client_id AND u.archived)), ${t}
    FROM client_charges c ${UPSERT}`);
  await run(`${INTO} SELECT 'client_payments:' || p.id, 'client_payment', ROUND(p.amount * 100), ${utcDay('p.paid_at')}, p.client_id, FALSE, NULL, p.id, COALESCE(p.note, ''), 'system',
      (p.archived OR EXISTS (SELECT 1 FROM users u WHERE u.id = p.client_id AND u.archived)), ${t}
    FROM client_payments p ${UPSERT}`);
  await run(`${INTO} SELECT 'client_refunds:' || r.id, 'refund', ROUND(r.amount * 100), ${utcDay('r.refunded_at')}, r.client_id, FALSE, NULL, NULL, COALESCE(r.note, ''), 'system',
      (r.archived OR EXISTS (SELECT 1 FROM users u WHERE u.id = r.client_id AND u.archived)), ${t}
    FROM client_refunds r ${UPSERT}`);
  await run(`${INTO} SELECT 'supplier_share_payments:' || s.id, 'supplier_payment', ROUND(s.amount * 100), ${utcDay('s.paid_at')}, NULL, TRUE, NULL, NULL, s.note, 'system', s.archived, ${t}
    FROM supplier_share_payments s ${UPSERT}`);
}

async function rows(DB, where = '', ...b) {
  await syncLedger(DB);
  return ((await DB.prepare(`SELECT id, type, amount_c, day, client_id, order_id, payment_id, note, recorded_by, created_at FROM ledger WHERE NOT archived ${where} ORDER BY day, id`).bind(...b).all()).results || [])
    .map(r => ({ id: Number(r.id), type: r.type, c: Number(r.amount_c), day: r.day, clientId: r.client_id == null ? null : Number(r.client_id), orderId: r.order_id == null ? null : Number(r.order_id), note: r.note || '', by: r.recorded_by, createdAt: Number(r.created_at) }));
}

// Totals per type (dollars). clientId: one client only.
export async function ledgerTotals(DB, clientId = null) {
  const list = await rows(DB, clientId ? 'AND client_id = ?' : '', ...(clientId ? [clientId] : []));
  const t = {};
  for (const r of list) t[r.type] = (t[r.type] || 0) + r.c;
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 100]));
}

// The supplier side (what the supplier owes Direct Line and what it sent), from the ledger only:
//   months   newest first: { month, orders, ourFees, supplierPart, subscriptions, total, paid, toSend }
//   payments newest first: { id, date, amount, note, covers: [{ month, amount }] oldest first, leftAfter }
// The supplier's payments go to the oldest earnings first (dist/p/earnings-statement.js), so every payment says which
// months it paid. leftAfter = what was still to send on that day, after that payment.
export async function supplierLedger(DB) {
  const list = await rows(DB, "AND type IN ('our_fee', 'supplier_share', 'subscription', 'supplier_payment', 'transfer_cost')");
  const items = [], pays = [], costs = [];
  for (const r of list) {
    if (r.type === 'supplier_payment') pays.push(r);
    else if (r.type === 'transfer_cost') costs.push(r);
    else items.push({ date: r.day, feeC: r.type === 'our_fee' ? r.c : 0, shareC: r.type === 'supplier_share' ? r.c : 0, subC: r.type === 'subscription' ? r.c : 0, order: r.type === 'supplier_share' ? 1 : 0 });
  }
  // Every live order has a supplier_share row (amount 0 when the rate is 0), so that row counts the order.
  const paidC = pays.reduce((n, p) => n + p.c, 0);
  const st = globalThis.DLEarnings.statement({ items, paidC });
  const c = n => n / 100;
  const row = s => ({ orders: s.orders, ourFees: c(s.feesC), supplierPart: c(s.shareC), subscriptions: c(s.subsC), total: c(s.totalC), paid: c(s.paidC), toSend: c(s.leftC) });
  // Each payment's months: walk the earnings oldest first with the payments oldest first.
  const monthsOld = [...st.months].reverse().map(m => ({ month: m.month, leftC: m.totalC }));
  let mi = 0;
  const payments = pays.map(p => {
    let left = p.c; const covers = [];
    while (left > 0 && mi < monthsOld.length) {
      const m = monthsOld[mi], take = Math.min(left, m.leftC);
      if (take > 0) { covers.push({ month: m.month, amount: c(take) }); m.leftC -= take; left -= take; }
      if (m.leftC <= 0) mi++;
    }
    if (left > 0) covers.push({ month: 'ahead', amount: c(left) });
    const earnedToDay = st.lines.filter(x => x.date <= p.day).reduce((n, x) => n + x.totalC, 0);
    const paidToDay = pays.filter(q => q.day < p.day || (q.day === p.day && q.id <= p.id)).reduce((n, q) => n + q.c, 0);
    return { id: p.id, date: p.day, amount: c(p.c), note: p.note, covers, leftAfter: c(earnedToDay - paidToDay) };
  }).reverse();
  return { months: st.months.map(m => ({ month: m.month, ...row(m) })), all: row(st.all), paidAhead: c(st.aheadC), paidIn: c(paidC), payments,
    transferCosts: costs.map(r => ({ id: r.id, date: r.day, amount: c(r.c), note: r.note, by: r.by })).reverse() };
}

// Client money per month from the ledger, oldest first: billed (orders + changes on the bill + subscription), paid,
// refunds, owed = billed - paid + refunds that month, balance = what was still owed at the end of that month.
// clientId null = every client together. Our fee, the supplier share and transfer costs are not in here.
export async function clientLedgerMonths(DB, clientId = null) {
  const list = await rows(DB, `AND type IN ('billed', 'adjustment', 'subscription', 'client_payment', 'refund')${clientId ? ' AND client_id = ?' : ''}`, ...(clientId ? [clientId] : []));
  const map = new Map();
  const at = m => { if (!map.has(m)) map.set(m, { month: m, billedC: 0, paidC: 0, refundsC: 0 }); return map.get(m); };
  for (const r of list) {
    const x = at(r.day.slice(0, 7));
    if (r.type === 'client_payment') x.paidC += r.c; else if (r.type === 'refund') x.refundsC += r.c; else x.billedC += r.c;
  }
  let bal = 0;
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month)).map(x => {
    const owedC = x.billedC - x.paidC + x.refundsC; bal += owedC;
    return { month: x.month, billed: x.billedC / 100, paid: x.paidC / 100, refunds: x.refundsC / 100, owed: owedC / 100, balance: bal / 100 };
  });
}

// Direct Line's profit per month (admins only): our fees + supplier share + subscriptions - transfer costs. Oldest first.
export async function profitMonths(DB) {
  const list = await rows(DB, "AND type IN ('our_fee', 'supplier_share', 'subscription', 'transfer_cost')");
  const map = new Map();
  const at = m => { if (!map.has(m)) map.set(m, { month: m, feesC: 0, shareC: 0, subsC: 0, costsC: 0 }); return map.get(m); };
  for (const r of list) { const x = at(r.day.slice(0, 7)); x[{ our_fee: 'feesC', supplier_share: 'shareC', subscription: 'subsC', transfer_cost: 'costsC' }[r.type]] += r.c; }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month)).map(x => ({ month: x.month, fees: x.feesC / 100, share: x.shareC / 100, subscriptions: x.subsC / 100, transferCosts: x.costsC / 100, profit: (x.feesC + x.shareC + x.subsC - x.costsC) / 100 }));
}

// A transfer cost (admins). amount in dollars, day 'YYYY-MM-DD'. Returns the new row id.
export async function addTransferCost(DB, { amount, day, note = '', by = 'admin' }) {
  const a = c2(amount);
  if (!(a > 0) || a > 100000) return { error: 'Enter an amount above $0.' };
  if (!new RegExp(DAY_RE).test(String(day || ''))) return { error: 'Pick the day.' };
  const t = now(), src = `manual:transfer_cost:${t}:${Math.random().toString(36).slice(2, 10)}`;
  const row = await DB.prepare(`${INTO} VALUES (?, 'transfer_cost', ?, ?, NULL, TRUE, NULL, NULL, ?, ?, FALSE, ?) RETURNING id`)
    .bind(src, Math.round(a * 100), day, String(note || '').trim().slice(0, 300), String(by || 'admin').slice(0, 80), t).first();
  return { id: Number(row.id) };
}
export async function archiveTransferCost(DB, id) {
  const row = await DB.prepare("UPDATE ledger SET archived = TRUE WHERE id = ? AND type = 'transfer_cost' RETURNING id").bind(Number(id)).first();
  return !!row;
}
