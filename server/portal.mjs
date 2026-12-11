// Client portal + admin monitoring API.
// Shares the dashboard's signed `dl_session` cookie (same HMAC format as the Worker),
// so one login works across the store dashboard, the client portal and the admin view.
//   role "admin-env"      -> the main admin login (set in Vercel)
//   role "admin-<id>-v<n>" -> an admin user from the DB; ends at once when disabled, its type or password changes
//   (a bare "admin" cookie from before 15 Nov 2026 is no longer accepted: one new sign-in for everyone)
//   role "client-<id>"    -> a client account from the users table
//   role "supplier-<id>"  -> a supplier login (Ada, Ye): only the supplier routes in supplier-portal.mjs

import { timingSafeEqual, randomBytes } from 'node:crypto';
import { serveSheetPhoto, serveSheetProductPhoto, serveSheetCollage } from './sheet-photos.mjs';
import { QUOTE_SHEET_SCHEMA, syncQuoteRow } from './quote-sheet.mjs';
import { SAVED_PRICE_SCHEMA, findSavedPrice, markUsed, savedPricesFor, forgetSavedPrice } from './saved-prices.mjs';
import { googleSheetsConfigured, retryPendingGoogleSheetOrders, syncClientToGoogleSheet, syncPortalOrderToGoogleSheet } from './google-sheets.mjs';

import { TERMS_SCHEMA, currentTerms, termsAcceptance, acceptTerms, publishTerms } from './terms.mjs';

import { FILE_SCHEMA, transfers, saveTransfer, recordTransfer, removeTransfer, downloadFile } from './files.mjs';
import { BILLING_SCHEMA, getBilling, saveBilling } from './billing.mjs';
import { REFUND_SCHEMA, refundedTotal, cancelledSummary, addRefund, withCreditPaid, syncKeptFees, clientCancelled, clientAdjustments, KEPT_FEE } from './cancellations.mjs';
import { cancelledTotals, moneyMonths } from './money-overview.mjs';
import { itemCostList, itemPrices } from './item-costs.mjs';
import { REVISION_SCHEMA, withRevisions, requestRevision, answerOrder, productRequoted, keepProduct } from './cost-revisions.mjs';
import { HOLD_SCHEMA, holdOut, setHold, releaseHold } from './order-holds.mjs';
import { PAYMENT_ORDER_SCHEMA, orderIdList, checkOrders, setPaymentOrders, paymentOrderIds, withPaid, paidOrders, dropTakenOrders } from './payment-orders.mjs';

import { STATUS_SCHEMA, changeStatus, balanceAdjustments, statusAt } from './order-status.mjs';

import { INVOICE_SCHEMA, invoices, saveInvoice, monthlyInvoices } from './invoices.mjs';

import { PRODUCT_SCHEMA, products, addProduct, quoteProduct, productPhoto, productEvents, priceOptions, setCompetitorPrice, competitorText } from './products.mjs';

import { CLAIM_SCHEMA, claims, submitClaim, decideClaim, claimEligibility } from './claims.mjs';
import { SUPPLIER_SCHEMA, LEDGER_SCHEMA, supplierSession, routeSupplier, routeSupplierAdmin } from './supplier-portal.mjs';
import { clientLedgerMonths } from './ledger.mjs';
import { PAY_REMINDER_SCHEMA, clientReminder, reminderBellRows, sendReminder, remindersFor } from './pay-reminders.mjs';
import { LEAD_SCHEMA, listLeads, newLeadInfo, markLead } from './leads.mjs';
import { SUPPLIER_REMINDER_SCHEMA, routeAdminSupplierReminders } from './supplier-reminders.mjs';
import { RECEIPT_SCHEMA, routeReceiptsAdmin, ISSUER, ISSUER_DETAILS } from './supplier-receipts.mjs';

import { guessCourier } from './supplier-queue.mjs';
import { STORE_SCHEMA, ensureStores, clientStores, saveStore, orderStore, clientPerformance, withEtsyRef } from './client-stores.mjs';

import { STORAGE_SCHEMA, photoBytes, syncFileStorage, fileStorageStatus } from './file-storage.mjs';
import { splitNotes } from './order-notes.mjs';
import { SUPPLIER_SHEET_SCHEMA, markPaidDirty, setupSupplierWorkQueue, pollSupplierSheet, supplierSheetStatus, PORTAL_ONLY, applySheetLock, DEFAULT_COURIERS, courierList, updateCourierDropdown } from './supplier-sheet.mjs';
import { runBackup, listBackups, downloadBackup } from './backup.mjs';
import { repairSwitchOrders } from './repair-2026-10-29.mjs';
import { HANDOFF_SCHEMA } from './domain-move.mjs';
import { LOGIN_LIMIT_SCHEMA, LOCK_MESSAGE, clientIp, loginKeys, lockedFor, recordFailure, clearFailures } from './login-limit.mjs';

const utf8 = new TextEncoder();
const SESSION_SECONDS = 43200; // 12h, same as the Worker
const b64url = bytes => Buffer.from(bytes).toString('base64url');
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

export const SCHEMA = [

  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY,
     username TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('admin','client','supplier')),
     display_name TEXT NOT NULL,
     commission_per_order DOUBLE PRECISION,
     supplier_share_per_order DOUBLE PRECISION,
     active BOOLEAN NOT NULL DEFAULT TRUE,
     created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS client_orders (
     id SERIAL PRIMARY KEY,
     client_id INTEGER NOT NULL REFERENCES users(id),
     order_ref TEXT NOT NULL DEFAULT '',
     tracking_number TEXT NOT NULL DEFAULT '',
     destination TEXT NOT NULL DEFAULT '',
     category TEXT NOT NULL DEFAULT '',
     weight_kg DOUBLE PRECISION,
     price DOUBLE PRECISION NOT NULL DEFAULT 0,
     selling_price DOUBLE PRECISION,
     commission DOUBLE PRECISION NOT NULL DEFAULT 0,
     notes TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'pending',
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS client_orders_client_idx ON client_orders (client_id, created_at)',
  `CREATE TABLE IF NOT EXISTS client_payments (
     id SERIAL PRIMARY KEY,
     client_id INTEGER NOT NULL REFERENCES users(id),
     amount DOUBLE PRECISION NOT NULL,
     method TEXT NOT NULL DEFAULT '',
     note TEXT NOT NULL DEFAULT '',
     paid_at INTEGER NOT NULL,
     created_at INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS portal_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  // Follow-ups / nudges on an order, between the client and us.
  `CREATE TABLE IF NOT EXISTS order_messages (
     id SERIAL PRIMARY KEY,
     order_id INTEGER NOT NULL REFERENCES client_orders(id),
     client_id INTEGER NOT NULL REFERENCES users(id),
     author TEXT NOT NULL CHECK (author IN ('client','admin')),
     body TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     read_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
     read_by_client BOOLEAN NOT NULL DEFAULT FALSE)`,
  'CREATE INDEX IF NOT EXISTS order_messages_order_idx ON order_messages (order_id, created_at)',
  // Fee split: of the per-order fee ("commission"), this part goes to the supplier; the rest is ours.
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS supplier_share DOUBLE PRECISION NOT NULL DEFAULT 1',
  // A client can have their own supplier share (e.g. 0 when the supplier's quoted price is already the final price). Empty = the default in Fees & settings.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS supplier_share_per_order DOUBLE PRECISION',
  // What the client sees on each order: product cost (our $2 fee is already inside it) + shipping fee = price.
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS product_cost DOUBLE PRECISION',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS shipping_fee DOUBLE PRECISION',
  // Client-provided Etsy sale details. Fulfilment values above are completed by the Direct Line team.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS order_date TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD'",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS buyer_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS buyer_phone TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS address_line_1 TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS address_line_2 TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS item_title TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sku TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1',
  // One line per product / colour of an order (JSON [{link, quantity, variant}]); see orderItems().
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS items TEXT',
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS etsy_url TEXT NOT NULL DEFAULT ''",
  // Google Sheets is an operations mirror. The database remains authoritative if the external sync is unavailable.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sheet_sync_status TEXT NOT NULL DEFAULT 'waiting'",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sheet_synced_at INTEGER',
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sheet_sync_error TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sheet_sync_attempts INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS sheet_next_try INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS address_changed_at INTEGER',
  // From the customer's Etsy order, kept apart from the notes: a tax number (e.g. Etsy's IOSS number) and a gift message.
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS tax_number TEXT',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS gift_message TEXT',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS etsy_fee DOUBLE PRECISION',
  // What Etsy says the client earned on the order (Etsy's Earnings tab, after Etsy's fees). Another way to enter
  // the numbers: when set it is used instead of customer paid - Etsy fee.
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS etsy_earned DOUBLE PRECISION',
  // Activity log: what happened to each order and when (powers notifications and the order timeline).
  `CREATE TABLE IF NOT EXISTS order_events (
     id SERIAL PRIMARY KEY,
     order_id INTEGER NOT NULL REFERENCES client_orders(id),
     client_id INTEGER NOT NULL REFERENCES users(id),
     kind TEXT NOT NULL,
     actor TEXT NOT NULL CHECK (actor IN ('client','admin')),
     detail TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS order_events_client_idx ON order_events (client_id, created_at)',
  'CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events (order_id, created_at)',
  'CREATE INDEX IF NOT EXISTS order_events_actor_idx ON order_events (actor, created_at)',
  // Hidden from the client (Erwin, 13 Nov 2026: cost notices on cancelled orders "will cause confusion"): the entry stays
  // in the order's history for admins, but the client's notifications and order timeline leave it out. Never deleted.
  'ALTER TABLE order_events ADD COLUMN IF NOT EXISTS client_hidden BOOLEAN NOT NULL DEFAULT FALSE',
  // When the client last opened their notifications (everything newer shows as "New").
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_seen_at INTEGER NOT NULL DEFAULT 0',
  // Archived clients (e.g. test accounts) are hidden from lists, totals and notifications and can't sign in.
  // Nothing is deleted: an admin can restore them.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS archived_at INTEGER',
  // Client subscription (first month free, then a monthly price). Dates are YYYY-MM-DD.
  // Tracked by hand for now: nothing is charged or blocked automatically.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_required BOOLEAN NOT NULL DEFAULT FALSE',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0',
  // Position shown next to a team member (Erwin, 15 Nov 2026: "to know who is who").
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS position TEXT NOT NULL DEFAULT ''",
  // Owners (Erwin, Shahar, Daniel; 15 Nov 2026): only they add, change or remove team logins. The main login is always one.
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS owner BOOLEAN NOT NULL DEFAULT FALSE',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login INTEGER',
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS edit_locked BOOLEAN NOT NULL DEFAULT FALSE',
  "UPDATE client_orders SET edit_locked=TRUE WHERE NOT edit_locked AND (status <> 'pending' OR EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=client_orders.id AND e.kind='status' AND e.detail IN ('processing','shipped','delivered')))",
  // Where an order came from: '' = typed in the portal, 'etsy-csv' = imported from an Etsy orders file.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_start TEXT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_end TEXT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS sub_status TEXT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS sub_last_payment TEXT',
  // The subscription on the client's bill (Erwin, 18 Nov 2026: "we just include yehuda subscription to his future bill").
  // One row per month once the free month is over, in dollars (Settings > subscription on the bill). See subscriptionCharges().
  `CREATE TABLE IF NOT EXISTS client_charges (
    id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, period TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, archived BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE(client_id, kind, period))`,
  // Screenshots / photos of the product that was ordered. The client attaches them with the order;
  // admins can add more. Stored as base64 (the browser shrinks them first), with a small thumbnail.
  `CREATE TABLE IF NOT EXISTS order_photos (
     id SERIAL PRIMARY KEY,
     order_id INTEGER NOT NULL REFERENCES client_orders(id),
     client_id INTEGER NOT NULL REFERENCES users(id),
     mime TEXT NOT NULL,
     data TEXT NOT NULL,
     thumb_mime TEXT NOT NULL DEFAULT '',
     thumb TEXT NOT NULL DEFAULT '',
     width INTEGER,
     height INTEGER,
     bytes INTEGER NOT NULL DEFAULT 0,
     added_by TEXT NOT NULL CHECK (added_by IN ('client','admin')),
     created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS order_photos_order_idx ON order_photos (order_id, id)',
  // Photo per order line (Erwin, 1 Nov 2026): which line (1 = the first product / variation) a photo shows; null = the
  // whole order (e.g. a screenshot of the store order).
  'ALTER TABLE order_photos ADD COLUMN IF NOT EXISTS item_index INTEGER',
  // Daniel's own stores shown in the dashboard: stores added by an admin, and removed (hidden) ones.
  // Built-in stores (zroyal, cursed, select, nerd) only get a row here when they are hidden/renamed.
  `CREATE TABLE IF NOT EXISTS dashboard_stores (
     key TEXT PRIMARY KEY,
     name TEXT NOT NULL DEFAULT '',
     platform TEXT NOT NULL DEFAULT '',
     url TEXT NOT NULL DEFAULT '',
     builtin BOOLEAN NOT NULL DEFAULT FALSE,
     hidden BOOLEAN NOT NULL DEFAULT FALSE,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL)`,
];

// Supplier shipping rates (USD per kg) — from the supplier's rate sheet. Admin-only: sent with
// /admin/overview so the admin pages can work out shipping. Clients never receive them.
// Total = rate × chargeable kg + $4 registration (+ $4 EU tax where marked).
SCHEMA.push(...TERMS_SCHEMA, ...FILE_SCHEMA, ...STATUS_SCHEMA, ...INVOICE_SCHEMA, ...PRODUCT_SCHEMA, ...CLAIM_SCHEMA, ...STORE_SCHEMA, ...STORAGE_SCHEMA, ...LOGIN_LIMIT_SCHEMA, ...SUPPLIER_SHEET_SCHEMA, ...HANDOFF_SCHEMA);
SCHEMA.push(...QUOTE_SHEET_SCHEMA, ...SAVED_PRICE_SCHEMA);
// Supplier receipts (16 Nov 2026), after portal_files and client_payments exist.
SCHEMA.push(...RECEIPT_SCHEMA);
// "Log in as client": every change an admin makes while logged in as a client is kept here (who it was for, what, when).
SCHEMA.push(`CREATE TABLE IF NOT EXISTS admin_impersonation_log (
  id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES users(id), method TEXT NOT NULL, path TEXT NOT NULL,
  status INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS admin_impersonation_log_client_idx ON admin_impersonation_log (client_id, created_at)',
  // When the client last used the portal (updated at most every 5 minutes; admins viewing it don't count).
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at INTEGER');
// Seen / not seen for the admin bell and Client orders (30 Nov 2026: "New orders" showed 43 on Erwin's phone, 3 on his PC):
// kept per admin login on the server, so every device shows the same. read_at (ms): everything older is seen; ids: 'ev-<event id>' opened one by one.
SCHEMA.push(`CREATE TABLE IF NOT EXISTS admin_read_state (
  admin_id INTEGER PRIMARY KEY, read_at DOUBLE PRECISION NOT NULL, ids TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL)`);
// Every change to a recorded payment is kept: what it was, what it became, and when.
SCHEMA.push(`CREATE TABLE IF NOT EXISTS payment_edits (
  id SERIAL PRIMARY KEY, payment_id INTEGER NOT NULL REFERENCES client_payments(id), field TEXT NOT NULL,
  old_value TEXT NOT NULL DEFAULT '', new_value TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`);
// Which orders each payment is for (payment-orders.mjs).
SCHEMA.push(...PAYMENT_ORDER_SCHEMA, ...BILLING_SCHEMA, ...REFUND_SCHEMA, ...REVISION_SCHEMA, ...HOLD_SCHEMA, ...PAY_REMINDER_SCHEMA, ...SUPPLIER_REMINDER_SCHEMA, ...LEAD_SCHEMA);
// Supplier logins (supplier portal phase 1, 14 Nov 2026): the role list gets 'supplier'.
SCHEMA.push('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check',
  "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','client','supplier'))", ...SUPPLIER_SCHEMA);
// The one ledger (server/ledger.mjs, 9 Dec 2026), after every table it copies from.
SCHEMA.push(...LEDGER_SCHEMA);
// One time (15 Nov 2026, Erwin from his phone: no Edit buttons, nobody but the main login was an owner yet): Erwin's and
// Shahar's admin logins become owners, and the supplier's Ye, who had been made an ADMIN login by mistake, becomes a
// supplier login (signed out at once). Logins are matched by the SHA-256 of their lower-case username, so no username is
// in this public repo. Runs once (portal_settings 'team_seed_v1'); an owner can change any of it in Edit afterwards.
SCHEMA.push(`WITH flag AS (INSERT INTO portal_settings (key, value) VALUES ('team_seed_v1', '1') ON CONFLICT (key) DO NOTHING RETURNING key),
  own AS (UPDATE users SET owner = TRUE WHERE EXISTS (SELECT 1 FROM flag) AND role = 'admin'
    AND encode(sha256(convert_to(LOWER(username), 'UTF8')), 'hex') IN ('f811fb9d95719fe1baa2db603fe39db637622852b724e2169e677a5832d28bcf', '4f6e92b16887c73ce2260f4862bf16c0c68ba14a918135e93d9fe7ede8809747') RETURNING id)
  UPDATE users SET role = 'supplier', owner = FALSE, session_version = session_version + 1 WHERE EXISTS (SELECT 1 FROM flag) AND role = 'admin'
    AND encode(sha256(convert_to(LOWER(username), 'UTF8')), 'hex') = '243a5a4f4e3a27de86391f07cf058a7b0b73ce46069bf84df749306298560f4f'`);

// Shipping rates, the peak surcharge, the calculator Options and the supplier / admin calculator routes live in server/shipping.mjs.
import { SHIPPING_RATES, SHIPPING_PEAK, shippingRatesNow, CUSTOM_RATES_KEY, CUSTOM_COUNTRIES, customShippingRates, shippingRatesForAdmin, customRateError, shippingCatalog, routeShipping } from './shipping.mjs';
export { SHIPPING_RATES, SHIPPING_PEAK, shippingRatesNow, CUSTOM_RATES_KEY, CUSTOM_COUNTRIES, customShippingRates, shippingRatesForAdmin, customRateError };
// Bank details clients see on Payments → "How to pay" (item #5). Editable in admin Fees & settings.
export function addressError(body) {
  if (!String(body.destination || '').trim() || body.destination === '__other') return 'Please choose a country.';
  if (['buyerName','address1'].some(k => !String(body[k] || '').trim())) return 'Please fill in the customer name and full address.';
  return null;
}
export const BANK_FIELDS = ['bank_currency', 'bank_holder', 'bank_account', 'bank_ach', 'bank_wire', 'bank_swift', 'bank_name', 'bank_address', 'bank_reference'];
const BANK_DEFAULTS = {
  bank_currency: 'USD', bank_holder: 'Guangzhou Huadu Beyond E-Commerce Firm', bank_account: '20000013048280',
  bank_ach: '028000024', bank_wire: '021000021', bank_swift: 'CHASUS33', bank_name: 'JP MORGAN CHASE BANK, N.A.',
  bank_address: '383 MADISON AVENUE, NEW YORK, NY 10179', bank_reference: 'Use your Direct Line username as the reference',
};
// supplier_bonus_per_order (Shahar, 5 Nov 2026): what the supplier pays us for every order, apart from the client's fee.
// Admin only, never shown to clients.
export const DEFAULT_SETTINGS = { commission_per_order: '2', supplier_bonus_per_order: '1', supplier_share_per_order: '1', volumetric_divisor: '6000', subscription_price: '29', couriers: DEFAULT_COURIERS, ...BANK_DEFAULTS };
// ---------- subscription (first month free, then monthly) ----------
// 'bill' = on the bill: every month after the free month, the subscription is added to the client's bill (18 Nov 2026).
export const SUB_STATUSES = ['trial', 'active', 'overdue', 'cancelled', 'bill'];
export const isoDate = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v ? v : null);
// Today in Israel (the business runs on Israeli dates).
export const todayIso = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
// Same day next month (Jan 31 -> Feb 28/29).
export function addMonth(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}
export function subscriptionOut(u, settings, today = todayIso()) {
  const price = Number(settings.subscription_price ?? DEFAULT_SETTINGS.subscription_price);
  if (!u.trial_start && !u.sub_status) return { status: null, trialStart: null, trialEnd: null, lastPayment: u.sub_last_payment || null, price, currency: 'ILS' };
  const trialEnd = u.trial_end || null;
  const daysLeft = trialEnd ? Math.round((Date.parse(trialEnd + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000) : null;
  const usd = Number(settings.subscription_usd || 0) > 0 ? Number(settings.subscription_usd) : null;
  return { status: u.sub_status || 'trial', trialStart: u.trial_start || null, trialEnd, lastPayment: u.sub_last_payment || null, price, currency: 'ILS',
    trialDaysLeft: daysLeft, trialEnded: daysLeft !== null && daysLeft < 0, billUsd: usd };
}
// The subscription on the bill (18 Nov 2026). Status 'bill': one charge per month from the day the free month ended
// (13 Nov, 13 Dec, ...; the first once that day is over), each added on its day, at the dollar amount in Settings on that day. Charges already added stay
// if the status changes later. Returns { total, months, ils } of the client's charges.
export async function subscriptionCharges(DB, clientId, settings, today = todayIso()) {
  const u = await DB.prepare('SELECT trial_end, sub_status FROM users WHERE id = ?').bind(clientId).first();
  const usd = Number(settings.subscription_usd || 0), ils = Number(settings.subscription_price ?? DEFAULT_SETTINGS.subscription_price);
  if (u?.sub_status === 'bill' && isoDate(u.trial_end) && u.trial_end < today && usd > 0) { // its last day is still free
    for (let p = u.trial_end, i = 0; p <= today && i < 120; p = addMonth(p), i++)
      await DB.prepare("INSERT INTO client_charges (client_id, kind, period, amount, note, created_at) VALUES (?, 'subscription', ?, ?, ?, ?) ON CONFLICT (client_id, kind, period) DO NOTHING")
        .bind(clientId, p, usd, `Direct Line subscription (${ils} ILS)`, Math.floor(Date.parse(p + 'T12:00:00Z') / 1000)).run();
  }
  const r = await DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM client_charges WHERE client_id = ? AND kind = 'subscription' AND NOT archived").bind(clientId).first();
  return { total: round2(r?.total), months: Number(r?.n || 0), ils };
}
const now = () => Math.floor(Date.now() / 1000);

export const EDIT_WINDOW_SECONDS = 72 * 3600;
// The client can edit every detail of an order until it ships (Erwin, 4 Nov 2026: an In Progress order had a wrong
// order number and only the customer details could be changed). Each edit tells us and rewrites the supplier sheet row.
export function canEditOrder(order) {
  return ['pending', 'processing'].includes(order.status) && !order.archived;
}
// Customer details (name, address, phone, country) stay editable by the client until the parcel ships, even after the
// 72-hour / Pending window closed. Everything else about the order keeps canEditOrder().
export const CUSTOMER_BODY_KEYS = ['buyerName', 'buyerPhone', 'address1', 'address2', 'city', 'region', 'postalCode', 'destination', 'taxNumber', 'giftMessage'];
export const CUSTOMER_COLUMNS = ['buyer_name', 'buyer_phone', 'address_line_1', 'address_line_2', 'city', 'region', 'postal_code', 'destination'];
// Same customer and address, written differently? (spaces, line breaks, CRLF, "us"/"US", the address in one box or in parts)
// Only a real change may rewrite the stored address or put "ADDRESS CHANGED" on the supplier's row.
const squash = v => String(v ?? '').replace(/\s+/g, ' ').trim();
export function sameCustomer(a, b) {
  const where = r => ['address_line_1', 'address_line_2', 'city', 'region', 'postal_code', 'buyer_phone'].map(k => String(r[k] ?? '')).join('\n').split(/\r?\n|\r/).map(squash).filter(Boolean).join(' | ');
  return squash(a.buyer_name) === squash(b.buyer_name) && squash(a.destination).toUpperCase() === squash(b.destination).toUpperCase() && where(a) === where(b);
}
// The client's own accounting (what their customer paid, in which currency, and the Etsy fee) never affects the bill,
// so it can be entered or corrected at any time, also on shipped orders.
// competitorPrice: what other shops charge (for the supplier); like the accounting numbers it never changes the bill.
export const ACCOUNTING_BODY_KEYS = ['sellingPrice', 'currency', 'etsyFee', 'etsyEarned', 'competitorPrice'];
async function saveCompetitorPrice(DB, id, body) {
  if (body.competitorPrice === undefined) return undefined;
  const v = competitorText(body.competitorPrice);
  await DB.prepare('UPDATE client_orders SET competitor_price=? WHERE id=?').bind(v, id).run();
  return v;
}
export const accountingOnlyEdit = body => { const keys = Object.keys(body || {}); return keys.length > 0 && keys.every(k => ACCOUNTING_BODY_KEYS.includes(k)); };
// The Etsy fee is stored on its own (the long order INSERT/UPDATE stay as they are). Empty clears it.
async function saveEtsyFee(DB, id, body) {
  if (body.etsyFee === undefined) return undefined;
  const fee = money(body.etsyFee);
  await DB.prepare('UPDATE client_orders SET etsy_fee=? WHERE id=?').bind(fee, id).run();
  return fee;
}
// "You earned" from Etsy, stored on its own like the fee. Empty clears it.
async function saveEtsyEarned(DB, id, body) {
  if (body.etsyEarned === undefined) return undefined;
  const earned = money(body.etsyEarned);
  await DB.prepare('UPDATE client_orders SET etsy_earned=? WHERE id=?').bind(earned, id).run();
  return earned;
}
const etsyFeeProblem = body => (body.etsyFee !== undefined && !isMoney(money(body.etsyFee)) ? 'The Etsy fee must be zero or more'
  : body.etsyEarned !== undefined && !isMoney(money(body.etsyEarned)) ? 'What you earned must be zero or more' : '');
// Which existing orders get a client's new fee (client account form): status lists; [] = every status except cancelled.
export const FEE_SCOPES = { new: null, pending: ['pending'], processing: ['processing'], open: ['pending', 'processing'], all: [] };
// What the client earned on an order after Etsy's fees: Etsy's own "You earned", else customer paid - Etsy fee.
export function earnedAfterFee(r) {
  if (r.etsy_earned != null) return round2(Number(r.etsy_earned));
  return r.selling_price != null && r.etsy_fee != null ? round2(Number(r.selling_price) - Number(r.etsy_fee)) : null;
}
export function canEditCustomer(order) { return ['pending', 'processing'].includes(order.status) && !order.archived; }
export const customerOnlyEdit = body => { const keys = Object.keys(body || {}); return keys.length > 0 && keys.every(k => CUSTOMER_BODY_KEYS.includes(k)); };
export async function clientSession(DB, who) {
  const u = await DB.prepare("SELECT active, archived, password_reset_required, session_version FROM users WHERE id = ? AND role = 'client'").bind(who.clientId).first();
  return u && u.active && !u.archived && (who.preview || who.acting || Number(u.session_version || 0) === Number(who.sessionVersion || 0)) ? u : null;
}
// Who an action is recorded as. An admin logged in as a client works with the client's rights but is recorded as admin.
export const actorOf = who => (who.admin || who.acting ? 'admin' : 'client');
export const ACTING_LOG_LIMIT = 20;

// ---------- passwords (PBKDF2-SHA256) ----------
export async function hashPassword(password, iterations = 210000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${b64url(salt)}$${b64url(bits)}`;
}
export async function verifyPassword(password, stored) {
  const [scheme, iter, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2') return false;
  const key = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(saltB64, 'base64url'), iterations: Number(iter) }, key, 256);
  const a = Buffer.from(bits), b = Buffer.from(hashB64, 'base64url');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- sessions (compatible with the Worker's dl_session) ----------
async function sign(value, secret) {
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, utf8.encode(value)));
}
export const REMEMBER_SECONDS = 30 * 24 * 3600; // "Remember me": 30 days
export const ENV_ADMIN_ROLE = 'admin-env';
// Only owners manage team logins (admins and suppliers). The main admin login (set in Vercel) is always an owner.
export async function isOwner(DB, who) {
  if (!who?.admin) return false;
  if (!who.adminId) return true;
  return !!(await DB.prepare("SELECT owner FROM users WHERE id = ? AND role = 'admin'").bind(who.adminId).first())?.owner;
}
const OWNERS_ONLY = 'Only the owners (Erwin, Shahar, Daniel) can add, change or remove team logins.';
// An admin user from the DB is signed in only while active, not archived, still an admin and on the same session version.
export async function adminSession(DB, who) {
  if (!who?.admin) return false;
  if (!who.adminId) return true;
  const u = DB && await DB.prepare("SELECT active, archived, session_version FROM users WHERE id = ? AND role = 'admin'").bind(who.adminId).first();
  return !!u && !!u.active && !u.archived && Number(u.session_version || 0) === Number(who.sessionVersion || 0);
}
export async function createSessionCookie(role, secret, { remember = false } = {}) {
  const seconds = remember ? REMEMBER_SECONDS : SESSION_SECONDS;
  const payload = role + '.' + (now() + seconds);
  const token = payload + '.' + await sign(payload, secret);
  return cookieFor(role) + '=' + encodeURIComponent(token) + `; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}
// One sign-in per portal in the same browser (Erwin, 16 Nov 2026: signing in as the supplier or a client signed him out of
// admin). Admin logins live in dl_session (the cookie the store dashboard reads), clients in dl_client, suppliers in
// dl_supplier. Each request reads the cookie of the portal it comes from; older sign-ins (everything in dl_session) keep working.
export const COOKIES = { admin: 'dl_session', client: 'dl_client', supplier: 'dl_supplier' };
export const cookieFor = role => (/^supplier-/.test(role || '') ? COOKIES.supplier : /^client-/.test(role || '') ? COOKIES.client : COOKIES.admin);
// Which portal a request comes from: the page says so (x-dl-portal), else the page's address (Referer), else the API path.
export function portalOf(request) {
  const h = (request.headers.get('x-dl-portal') || '').toLowerCase();
  if (h === 'admin' || h === 'client' || h === 'supplier') return h;
  if (request.headers.get('x-dl-view-as')) return 'admin';
  try {
    const ref = request.headers.get('referer'); const r = ref ? new URL(ref) : null;
    if (r && r.pathname.startsWith('/supplier')) return 'supplier';
    if (r && r.pathname.startsWith('/portal')) return r.searchParams.get('as') ? 'admin' : 'client'; // ?as= is the admin's preview of a client
    if (r && r.pathname.startsWith('/admin')) return 'admin';
  } catch (e) { /* no usable Referer */ }
  try { const u = new URL(request.url), p = u.searchParams.get('__path') != null ? '/api/' + u.searchParams.get('__path') : u.pathname; if (!p.startsWith('/api/portal')) return 'admin'; } catch (e) { /* fall through */ }
  return '';
}
const ORDER = { admin: ['admin'], client: ['client', 'admin'], supplier: ['supplier', 'admin'], '': ['admin', 'client', 'supplier'] };
// The signed role for this request and the cookie it came from ({ role, name }), or null.
export async function readSession(request, secret) {
  if (!secret) return null;
  const header = request.headers.get('cookie') || '';
  for (const k of ORDER[portalOf(request)]) {
    const match = header.match(new RegExp('(?:^|;\\s*)' + COOKIES[k] + '=([^;]+)'));
    if (!match) continue;
    let parts; try { parts = decodeURIComponent(match[1]).split('.'); } catch (e) { continue; }
    if (parts.length !== 3 || Number(parts[1]) < now()) continue;
    if ((await sign(parts[0] + '.' + parts[1], secret)) === parts[2]) return { role: parts[0], name: COOKIES[k] };
  }
  return null;
}
export async function readSessionRole(request, secret) { return (await readSession(request, secret))?.role ?? null; }
// Log out: ends the sign-in of the portal the request comes from, and only that one.
export async function logoutCookie(request, secret) {
  const s = await readSession(request, secret), name = s?.name || COOKIES[portalOf(request) || 'admin'];
  return name + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}
export function parseRole(role) {
  if (role === ENV_ADMIN_ROLE) return { admin: true };
  const a = /^admin-(\d+)-v(\d+)$/.exec(role || '');
  if (a) return { admin: true, adminId: Number(a[1]), sessionVersion: Number(a[2]) };
  const s = /^supplier-(\d+)-v(\d+)$/.exec(role || '');
  if (s) return { admin: false, supplier: true, supplierId: Number(s[1]), sessionVersion: Number(s[2]) };
  const m = /^client-(\d+)(?:-v(\d+))?$/.exec(role || '');
  return m ? { admin: false, clientId: Number(m[1]), sessionVersion: Number(m[2] || 0) } : null;
}

// ---------- helpers ----------
// The client's price for an order whose cost came from the supplier's sheet is the supplier's cost + our fee on that order.
// When the fee changes, that price follows. Orders with a fixed quote or typed-in prices are left alone.
const followsSupplierCost = o => o.supplier_cost != null && o.quoted_unit_price == null;
const money = v => (v === null || v === undefined || v === '' ? null : Number(v));
const isMoney = v => v === null || (Number.isFinite(v) && v >= 0 && v < 1e7);
const text = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const round2 = v => Math.round(Number(v || 0) * 100) / 100;

async function getSettings(DB) {
  const rows = (await DB.prepare('SELECT key, value FROM portal_settings').all()).results || [];
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.filter(r => r.key !== 'custom_shipping_rates' && !r.key.startsWith('shipping_')).map(r => [r.key, r.value])) };
}
function orderOut(r) {
  const price = Number(r.price || 0), sell = r.selling_price === null ? null : Number(r.selling_price);
  return {
    id: r.id, archived: !!r.archived, archivedAt: r.archived_at == null ? null : Number(r.archived_at), clientId: r.client_id, storeId:r.store_id==null?null:Number(r.store_id),productId:r.product_id==null?null:Number(r.product_id), quotedUnitPrice:r.quoted_unit_price==null?null:Number(r.quoted_unit_price), quotedShipping:r.quoted_shipping==null?null:Number(r.quoted_shipping), orderRef: r.order_ref, trackingNumber: r.tracking_number, courier: r.courier || '', delayedAt: r.delayed_at == null ? null : Number(r.delayed_at), delayReason: r.delay_reason || '', domesticTracking: r.domestic_tracking || '', priceSource: r.price_source || '', taxNumber: r.tax_number || '', giftMessage: r.gift_message || '',
    destination: r.destination, category: r.category, weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
    // price = what the client pays for the order = product cost (incl. our hidden fee) + shipping fee.
    productCost: r.product_cost === null || r.product_cost === undefined ? null : Number(r.product_cost),
    shippingFee: r.shipping_fee === null || r.shipping_fee === undefined ? null : Number(r.shipping_fee),
    price, sellingPrice: sell, etsyFee: r.etsy_fee == null ? null : Number(r.etsy_fee), etsyEarned: r.etsy_earned == null ? null : Number(r.etsy_earned), competitorPrice: r.competitor_price || '',
    // Profit = what the client earned after Etsy's fees - what they pay Direct Line.
    // Profit only for USD orders: an EUR/GBP… earning is not compared with a USD bill (no exchange rate is guessed).
    earned: earnedAfterFee(r), profit: earnedAfterFee(r) === null || (r.currency || 'USD') !== 'USD' ? null : round2(earnedAfterFee(r) - price),
    orderDate: r.order_date || '', currency: r.currency || 'USD', buyerName: r.buyer_name || '', buyerPhone: r.buyer_phone || '',
    addressChangedAt: r.address_changed_at == null ? null : Number(r.address_changed_at),
    address1: r.address_line_1 || '', address2: r.address_line_2 || '', city: r.city || '', region: r.region || '', postalCode: r.postal_code || '',
    itemTitle: r.item_title || '', sku: r.sku || '', variant: r.variant || '', quantity: Number(r.quantity || 1), items: itemsOut(r.items), etsyUrl: r.etsy_url || '', productLinks: String(r.etsy_url || '').split(/\s+/).filter(Boolean),
    commission: Number(r.commission || 0), supplierShare: 0, // the supplier is paid inside their own price: nothing is taken out of our fee
    ourShare: round2(Number(r.commission || 0)),
    reshipmentOf:r.reshipment_of==null?null:Number(r.reshipment_of),lastTrackingUpdateAt:r.last_tracking_update_at==null?null:Number(r.last_tracking_update_at),claimEligibility:claimEligibility(r),notes: r.notes, status: r.status, deliveredAt: r.delivered_at == null ? null : Number(r.delivered_at), cancellationReason: r.cancellation_reason || '', cancellationPreviousStatus: r.cancellation_previous_status || '', editLocked: !!r.edit_locked, source: r.source || '',
    sheetSyncStatus: r.sheet_sync_status || 'waiting',
    // On hold (6 Dec 2026, order-holds.mjs): the price is still being checked; not part of the bill while not paid.
    hold: holdOut(r),
    sheetSyncedAt: r.sheet_synced_at == null ? null : Number(r.sheet_synced_at),
    sheetSyncError: r.sheet_sync_error || '',
    // Supplier's total for the whole order (product + shipping), from the supplier Work Queue. Admin only.
    supplierCost: r.supplier_cost == null ? null : Number(r.supplier_cost),
    supplierCancelFee: r.supplier_cancel_fee == null ? null : Number(r.supplier_cancel_fee), keepFee: r.keep_fee || 'auto',
    // The supplier said a cancel request can't be done (4 Dec 2026). Admin only.
    cancelReply: r.status === 'cancellation_requested' && r.cancel_reply_at ? { why: r.cancel_reply || '', at: Number(r.cancel_reply_at), by: r.cancel_reply_by || '' } : null,
    // Cost per product: the supplier's (admin only) and each product's share of the price (client and admin).
    itemCosts: r.item_costs ? itemCostList(r.item_costs) : null, itemPrices: r.status === 'cancelled' ? null : itemPrices(r),
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), statusChangedAt: statusAt(r),
  };
}
// What a client may see of an order: total only, never the product vs shipping breakdown (item #6).
const CLIENT_HIDDEN = ['addressChangedAt', 'itemCosts', 'commission', 'supplierShare', 'ourShare', 'sheetSyncStatus', 'sheetSyncedAt', 'sheetSyncError', 'productCost', 'shippingFee', 'supplierCost', 'priceSource', 'supplierCancelFee', 'keepFee', 'cancelReply'];
function clientOrder(o) {
  const out = { ...o, priced: o.productCost != null || o.shippingFee != null || o.quotedUnitPrice != null };
  for (const k of CLIENT_HIDDEN) delete out[k];
  if (out.hold) out.hold = { kind: out.hold.kind, reason: out.hold.reason, until: out.hold.until, at: out.hold.at }; // never who set it
  return out;
}
// Adds message counts to orders: messages, unread (for the viewer's side).
// Order lists have no row limit, so IN (...) lookups go in parts to stay well under the database's bind limit.
const ID_PART = 300;
async function byIdParts(ids, query) {
  const out = [];
  for (let i = 0; i < ids.length; i += ID_PART) out.push(...await query(ids.slice(i, i + ID_PART)));
  return out;
}
async function withMessages(DB, orders, forAdmin) {
  if (!orders.length) return orders;
  const ids = orders.map(o => o.id);
  const rows = await byIdParts(ids, async part => (await DB.prepare(`SELECT order_id, COUNT(*) AS total,
      COUNT(*) FILTER (WHERE author = 'client' AND NOT read_by_admin) AS unread_admin,
      COUNT(*) FILTER (WHERE author = 'admin' AND NOT read_by_client) AS unread_client,
      MAX(created_at) AS last_at
    FROM order_messages WHERE order_id IN (${part.map(() => '?').join(',')}) GROUP BY order_id`).bind(...part).all()).results || []);
  const by = new Map(rows.map(r => [Number(r.order_id), r]));
  const withMsgs = rows.map(r => Number(r.order_id));
  const last = await byIdParts(withMsgs, async part => (await DB.prepare(`SELECT DISTINCT ON (order_id) order_id, author, body FROM order_messages
    WHERE order_id IN (${part.map(() => '?').join(',')}) ORDER BY order_id, created_at DESC, id DESC`).bind(...part).all()).results || []);
  const lastBy = new Map(last.map(r => [Number(r.order_id), r]));
  return orders.map(o => {
    const r = by.get(o.id), m = lastBy.get(o.id);
    return { ...o, messages: Number(r?.total || 0), unreadMessages: Number((forAdmin ? r?.unread_admin : r?.unread_client) || 0), lastMessageAt: r ? Number(r.last_at) : null,
      lastMessage: m ? { author: m.author, body: String(m.body).slice(0, 160) } : null };
  });
}
const messageOut = m => ({ id: m.id, orderId: m.order_id, author: m.author, body: m.body, createdAt: Number(m.created_at) });
// What the admin is told about: anything a client did, and the supplier changing a cost or a cancellation fee in the sheet.
// rev_*: a cost revision the supplier answered in the sheet (approved by itself, kept, or waiting for an admin).
const ADMIN_FEED = "(e.actor = 'client' OR e.kind = 'supplier_sheet' AND (e.detail LIKE ? OR e.detail LIKE ? OR e.detail LIKE ? OR e.detail LIKE ? OR e.detail LIKE ?))";
const ADMIN_FEED_ARGS = ['{"f":"cost","from":"_%', '{"f":"cancel_fee",%"to":"_%', '{"f":"dup_%', '{"f":"rev_%', '{"f":"cxl_%'];
// Each admin order carries its updates from the last 30 days (same feed as the bell), so the Client orders list can put
// orders with unseen updates first and say what changed (Erwin, 2 Nov 2026). Seen / not seen is the bell's read state.
async function withUpdates(DB, orders) {
  if (!orders.length) return orders;
  const rows = await byIdParts(orders.map(o => o.id), async part => (await DB.prepare(`SELECT e.id, e.order_id, e.kind, e.detail, e.created_at FROM order_events e
    WHERE e.order_id IN (${part.map(() => '?').join(',')}) AND e.created_at > ? AND ${ADMIN_FEED} ORDER BY e.created_at DESC, e.id DESC`).bind(...part, now() - 30 * 86400, ...ADMIN_FEED_ARGS).all()).results || []);
  const by = new Map();
  for (const r of rows) { const k = Number(r.order_id); if (!by.has(k)) by.set(k, []); by.get(k).push({ id: Number(r.id), kind: r.kind, detail: r.kind === 'message' ? '' : r.detail, at: Number(r.created_at) }); }
  return orders.map(o => ({ ...o, updates: by.get(o.id) || [] }));
}
const eventOut = e => ({ id: e.id, orderId: e.order_id, clientId: e.client_id, kind: e.kind, actor: e.actor, detail: e.detail, createdAt: Number(e.created_at), ...(e.prev_bill ? { prevBill: e.prev_bill } : {}),
  ...(e.order_ref !== undefined ? { orderRef: e.order_ref, status: e.status } : {}), ...(e.client_name !== undefined ? { clientName: e.client_name } : {}) });
// The client's other live orders (not cancelled or archived): one with the same Etsy order number, or the same
// customer and first product link within a day, is a possible duplicate. except: the order just saved.
const refKey = s => String(s || '').toLowerCase().replace(/[#\s]/g, '');
const nameKey = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const firstLink = s => String(s || '').split(/\s+/).filter(Boolean)[0] || '';
export async function findDuplicate(DB, clientId, f, except = 0) {
  const rows = (await DB.prepare("SELECT id, order_ref, buyer_name, etsy_url, created_at FROM client_orders WHERE client_id = ? AND id <> ? AND NOT archived AND status <> 'cancelled' AND created_at > ? ORDER BY created_at DESC, id DESC")
    .bind(clientId, except, now() - 120 * 86400).all()).results || [];
  const ref = refKey(f.order_ref), name = nameKey(f.buyer_name), link = firstLink(f.etsy_url);
  const sameRef = ref && rows.find(r => refKey(r.order_ref) === ref);
  const sameBuy = !sameRef && name && link && rows.find(r => nameKey(r.buyer_name) === name && firstLink(r.etsy_url) === link && now() - Number(r.created_at) < 86400);
  const hit = sameRef || sameBuy;
  return hit ? { why: sameRef ? 'ref' : 'customer', id: Number(hit.id), ref: hit.order_ref || '#' + hit.id, createdAt: Number(hit.created_at) } : null;
}
async function logEvent(DB, orderId, clientId, kind, actor, detail = '') {
  await DB.prepare('INSERT INTO order_events (order_id, client_id, kind, actor, detail, created_at) VALUES (?,?,?,?,?,?)')
    .bind(orderId, clientId, kind, actor, String(detail).slice(0, 200), now()).run();
}
const EDIT_FIELDS = ['store_id','order_ref', 'destination', 'category', 'weight_kg', 'product_cost', 'shipping_fee', 'selling_price', 'notes', 'order_date', 'currency', 'buyer_name', 'buyer_phone', 'address_line_1', 'address_line_2', 'city', 'region', 'postal_code', 'item_title', 'sku', 'variant', 'quantity', 'etsy_url'];
async function readBody(request) { return request.json().catch(() => ({})); }

// ---------- product photos ----------
export const MAX_PHOTOS_PER_ORDER = 8;
const PHOTO_MAX_BYTES = 1_500_000, THUMB_MAX_BYTES = 200_000;
function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
function decodeImage(dataUrl, maxBytes) {
  const m = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Photos must be JPG, PNG or WebP images');
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length) throw new Error('That photo is empty');
  if (buf.length > maxBytes) throw new Error('That photo is too large. Please use a smaller screenshot.');
  const mime = sniffImage(buf);
  if (!mime) throw new Error('That file isn’t a valid image');
  return { mime, b64: buf.toString('base64'), bytes: buf.length };
}
// Accepts { data, thumb?, width?, height?, item? } (data URLs) and returns a row ready to insert.
const lineOf = v => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 10 ? Number(v) : null);
function photoInput(p) {
  const full = decodeImage(p?.data, PHOTO_MAX_BYTES);
  const thumb = p?.thumb ? decodeImage(p.thumb, THUMB_MAX_BYTES) : full;
  const dim = v => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 20000 ? Number(v) : null);
  return { ...full, thumbMime: thumb.mime, thumbB64: thumb.b64, width: dim(p?.width), height: dim(p?.height), item: lineOf(p?.item) };
}
async function insertPhoto(DB, orderId, clientId, photo, by) {
  const row = await DB.prepare('INSERT INTO order_photos (order_id, client_id, mime, data, thumb_mime, thumb, width, height, bytes, added_by, created_at, blob_path, item_index) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id, order_id, width, height, added_by, created_at, item_index')
    .bind(orderId, clientId, photo.mime, photo.b64, photo.thumbMime, photo.thumbB64, photo.width, photo.height, photo.bytes, by, now(), photo.blobPath || null, photo.item ?? null).first();
  return photoOut(row);
}
const photoOut = r => ({ id: Number(r.id), orderId: Number(r.order_id), width: r.width == null ? null : Number(r.width), height: r.height == null ? null : Number(r.height), addedBy: r.added_by, createdAt: Number(r.created_at), itemIndex: r.item_index == null ? null : Number(r.item_index) });
async function withPhotos(DB, orders) {
  if (!orders.length) return orders;
  const ids = orders.map(o => o.id);
  const rows = await byIdParts(ids, async part => (await DB.prepare(`SELECT id, order_id, width, height, added_by, created_at, item_index FROM order_photos WHERE order_id IN (${part.map(() => '?').join(',')}) ORDER BY order_id, id`).bind(...part).all()).results || []);
  const by = new Map();
  for (const r of rows) { const k = Number(r.order_id); if (!by.has(k)) by.set(k, []); by.get(k).push(photoOut(r)); }
  return orders.map(o => ({ ...o, photos: by.get(o.id) || [] }));
}
// ---------- Daniel's dashboard stores ----------
const BUILTIN_STORES = ['zroyal', 'cursed', 'select', 'nerd'];
const STORE_PLATFORMS = ['Etsy', 'Shopify', 'Amazon', 'eBay', 'TikTok Shop', 'Website', 'Other'];
const storeOut = r => ({ key: r.key, name: r.name, platform: r.platform, url: r.url, builtin: !!r.builtin, hidden: !!r.hidden, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) });
function storeFields(body, needName) {
  const f = { name: text(body.name, 80), platform: text(body.platform, 30), url: text(body.url, 300) };
  if (needName && !f.name) throw new Error('Please enter the store name');
  if (f.platform && !STORE_PLATFORMS.includes(f.platform)) throw new Error('Unknown platform');
  if (f.url && !validLink(f.url)) throw new Error('Store link must start with https://');
  return f;
}
// The product link must be a real web address (usually the Etsy listing).
export const MAX_LINK_CHARS = 2000;
function validLink(value) {
  const v = String(value || '').trim();
  if (!/^https?:\/\//i.test(v) || v.length > MAX_LINK_CHARS) return false;
  try { const u = new URL(v); return /\./.test(u.hostname); } catch (e) { return false; }
}

// Up to 10 links, one per line. Links are kept whole (a cut-off link would still look valid), and a
// link pasted without https:// ("www.etsy.com/listing/…") is completed.
// Order lines (Pauline, 22 Oct 2026): each product / colour of an order has its own link, quantity and colour / size.
// Saved as JSON in client_orders.items; the order's links, quantity (the sum) and variation text are worked out from
// them, so the supplier sheet, saved prices and exports keep working ("3 × Black Walnut, 7 Hooks" one line each).
// Pieces in one order: up to 10,000 (Erwin, 3 Nov 2026: a client's bulk order of 3,000 bracelets did not fit in 999).
export const MAX_QTY = 10000;
export function orderItems(value) {
  if (!Array.isArray(value)) return null;
  if (!value.length || value.length > 10) throw new Error('Add one to ten products.');
  const items = value.map(it => ({ link: productLinks(it?.link).split('\n')[0] || '', quantity: Number(it?.quantity), variant: text(it?.variant, 500) }));
  items.forEach((it, i) => { if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > MAX_QTY) throw new Error(items.length > 1 ? `How many: use a whole number from 1 to 10,000 (product ${i + 1}).` : 'How many: use a whole number from 1 to 10,000.'); });
  return items;
}
export function itemsSummary(items) {
  const links = [...new Set(items.map(i => i.link).filter(Boolean))];
  const line = i => i.variant ? `${i.quantity} × ${i.variant}` : `${i.quantity} pcs`;
  // One product: a line per colour. Several products: "Product 1:" then its colours, "Product 2:" … (numbered like the links).
  const text = links.length > 1 ? links.map((l, n) => [`Product ${n + 1}:`, ...items.filter(i => i.link === l).map(line)].join('\n')).join('\n') : items.map(line).join('\n');
  return { etsyUrl: links.join('\n'), quantity: items.reduce((n, i) => n + i.quantity, 0), variant: items.length === 1 ? items[0].variant : text };
}
function itemsOut(v) {
  try { const a = v ? JSON.parse(v) : null; return Array.isArray(a) && a.length ? a.map(i => ({ link: String(i.link || ''), quantity: Number(i.quantity) || 1, variant: String(i.variant || '') })) : null; } catch { return null; }
}
export { itemCostList, itemPrices } from './item-costs.mjs';
// Reads body.items: turns them into etsyUrl / quantity / variant (or returns an error text).
function applyItems(body, admin) {
  let items;
  try { items = orderItems(body.items); } catch (e) { return { error: e.message }; }
  delete body.items;
  if (!items) return { items: null };
  if (!admin && items.some(i => !i.link)) return { error: 'Please add the product link for each product.' };
  Object.assign(body, itemsSummary(items));
  return { items };
}
const saveItems = (DB, id, items) => DB.prepare('UPDATE client_orders SET items=? WHERE id=?').bind(items ? JSON.stringify(items) : null, id).run();
export function productLinks(value) {
  return String(value ?? '').split(/\s+/).map(v => v.trim()).filter(Boolean).slice(0, 10)
    .map(v => !/^[a-z][a-z0-9+.-]*:/i.test(v) && /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(v) ? 'https://' + v : v).join('\n');
}

// A tax number / gift message pasted into the notes is moved to its own field (only into an empty field).
function moveFromNotes(f) {
  const s = splitNotes(f.notes);
  if ((s.taxNumber && f.tax_number) || (s.giftMessage && f.gift_message) || (!s.taxNumber && !s.giftMessage)) return false;
  f.notes = s.notes; if (s.taxNumber) f.tax_number = s.taxNumber; if (s.giftMessage) f.gift_message = s.giftMessage;
  return true;
}
function orderFields(body) {
  const f = {
    order_ref: text(body.orderRef, 120), tracking_number: text(body.trackingNumber, 120),
    destination: (d => (/^[a-z]{2}$/i.test(d) ? d.toUpperCase() : d))(text(body.destination, 60)), category: text(body.category, 20),
    weight_kg: money(body.weightKg), price: money(body.price), selling_price: money(body.sellingPrice),
    product_cost: money(body.productCost), shipping_fee: money(body.shippingFee),
    order_date: text(body.orderDate, 10), currency: text(body.currency || 'USD', 3).toUpperCase(),
    buyer_name: text(body.buyerName, 160), buyer_phone: text(body.buyerPhone, 80),
    address_line_1: text(body.address1, 2000), address_line_2: text(body.address2, 200), city: text(body.city, 100), region: text(body.region, 100), postal_code: text(body.postalCode, 40),
    item_title: text(body.itemTitle, 300), sku: text(body.sku, 120), variant: text(body.variant, 2000), quantity: Number(body.quantity ?? 1), etsy_url: productLinks(body.etsyUrl),
    notes: text(body.notes, 2000), tax_number: text(body.taxNumber, 300) || null, gift_message: text(body.giftMessage, 1000) || null,
  };
  if (![f.weight_kg, f.price, f.selling_price, f.product_cost, f.shipping_fee].every(isMoney)) throw new Error('Numbers must be zero or more');
  if (f.order_date && !/^\d{4}-\d{2}-\d{2}$/.test(f.order_date)) throw new Error('Order date must be a valid date');
  if (!/^[A-Z]{3}$/.test(f.currency)) throw new Error('Currency must use a three-letter code');
  if (!Number.isInteger(f.quantity) || f.quantity < 1 || f.quantity > MAX_QTY) throw new Error('Quantity must be between 1 and 10,000');
  // When the parts are given, the price is their sum.
  if (f.product_cost !== null || f.shipping_fee !== null) f.price = round2((f.product_cost || 0) + (f.shipping_fee || 0));
  if (f.price === null) f.price = 0;
  return f;
}

// Saves one new order (+ photos), logs it and syncs it to the Google Sheet.
async function insertOrder(DB, env, waitUntil, client, f, photos, actor, source, settings) {
  const clientId = client.id;
  const commission = client.commission_per_order ?? Number(settings.commission_per_order);
  const supplierShare = 0;
  const t = now();
  const row = await DB.prepare('INSERT INTO client_orders (client_id, order_ref, tracking_number, destination, category, weight_kg, price, selling_price, product_cost, shipping_fee, commission, supplier_share, notes, status, created_at, updated_at, order_date, currency, buyer_name, buyer_phone, address_line_1, address_line_2, city, region, postal_code, item_title, sku, variant, quantity, etsy_url, source, product_id, quoted_unit_price,store_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *')
    .bind(clientId, f.order_ref, f.tracking_number, f.destination, f.category, f.weight_kg, f.price, f.selling_price, f.product_cost, f.shipping_fee, commission, supplierShare, f.notes, 'pending', t, t, f.order_date, f.currency, f.buyer_name, f.buyer_phone, f.address_line_1, f.address_line_2, f.city, f.region, f.postal_code, f.item_title, f.sku, f.variant, f.quantity, f.etsy_url, source,f.product_id||null,f.quoted_unit_price??null,f.store_id).first();
  if (f.tax_number || f.gift_message) { await DB.prepare('UPDATE client_orders SET tax_number=?, gift_message=? WHERE id=?').bind(f.tax_number, f.gift_message, row.id).run(); row.tax_number = f.tax_number; row.gift_message = f.gift_message; }
  const saved = [];
  for (const p of photos) saved.push(await insertPhoto(DB, row.id, clientId, p, actor));
  await logEvent(DB, row.id, clientId, 'created', actor);
  // Priced before? Same client, store, product, variation, country and quantity: the supplier's last cost + this order's fee.
  if (row.product_id == null && row.product_cost == null && row.shipping_fee == null) {
    const sp = await findSavedPrice(DB, row);
    if (sp) {
      const price = round2(Number(sp.supplier_cost) + Number(row.commission || 0));
      await DB.prepare("UPDATE client_orders SET supplier_cost=?, product_cost=?, shipping_fee=NULL, price=?, price_source='saved' WHERE id=?").bind(sp.supplier_cost, price, price, row.id).run();
      Object.assign(row, { supplier_cost: sp.supplier_cost, product_cost: price, shipping_fee: null, price, price_source: 'saved' });
      await markUsed(DB, sp.id, t); await logEvent(DB, row.id, clientId, 'billed', 'admin', price.toFixed(2));
    }
  }
  const sheetSync = syncPortalOrderToGoogleSheet(DB, env, row.id).catch(error => console.error('Google Sheets order sync failed', error));
  if (waitUntil) waitUntil(sheetSync); else await sheetSync;
  return { row, saved };
}

async function clientSummary(DB, clientId, settings) {
  await syncKeptFees(DB, clientId);
  const o = await DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(price),0) AS billed, COALESCE(SUM(commission),0) AS commission, COALESCE(SUM(LEAST(supplier_share, commission)),0) AS supplier, COALESCE(SUM(selling_price - price) FILTER (WHERE selling_price IS NOT NULL),0) AS profit FROM client_orders WHERE client_id = ? AND status <> 'cancelled'").bind(clientId).first();
  const p = await DB.prepare('SELECT COALESCE(SUM(amount),0) AS paid FROM client_payments WHERE client_id = ? AND NOT archived').bind(clientId).first();
  const performance=await clientPerformance(DB,clientId);
  const paid = round2(p.paid), refunded = await refundedTotal(DB, clientId);
  const commission = round2(o.commission), supplierShare = 0;
  // Our fee kept on paid cancelled orders is ours too (Erwin, 4 Nov 2026: "accurate countings on our profit").
  const kept = round2((await DB.prepare(`SELECT COALESCE(SUM(amount),0) AS n FROM client_balance_adjustments WHERE client_id = ? AND kind = '${KEPT_FEE}'`).bind(clientId).first())?.n);
  // Account statement (Erwin, 12 Nov 2026: "the money flows are all over the place"; Ada's sums did not match the admin).
  // parts: what the bill is made of (orders + cancellation fees + other changes = billed, so the lines always add up).
  // supplier (admin only): the same statement without our fee, which is how the supplier sheet counts.
  const allRows = (await DB.prepare("SELECT id, price, commission, supplier_cost, hold_kind FROM client_orders WHERE client_id = ? AND status <> 'cancelled' AND price > 0").bind(clientId).all()).results || [];
  const kinds = new Map(((await DB.prepare('SELECT kind, COALESCE(SUM(amount),0) AS n FROM client_balance_adjustments WHERE client_id = ? GROUP BY kind').bind(clientId).all()).results || []).map(r => [r.kind, Number(r.n)]));
  const supOf = r => Math.max(0, r.supplier_cost == null ? Number(r.price) - Number(r.commission || 0) : Number(r.supplier_cost));
  // Orders on hold and not paid (order-holds.mjs, 6 Dec 2026) are not billed yet: their price is still being checked.
  const paidIds = await paidOrders(DB, clientId), heldRows = allRows.filter(r => r.hold_kind && !paidIds.has(Number(r.id))), rows = allRows.filter(r => !heldRows.includes(r));
  const held = { count: heldRows.length, amount: round2(heldRows.reduce((n, r) => n + Number(r.price), 0)) }, billed = round2(performance.totals.billed - held.amount);
  const supFees = round2(kinds.get('cancellation_fee') || 0), fees = round2(supFees + kept);
  const ordersBilled = round2(rows.reduce((n, r) => n + Number(r.price), 0)), other = round2(billed - ordersBilled - fees);
  const supOrders = round2(rows.reduce((n, r) => n + supOf(r), 0)), ourPaid = round2(rows.reduce((n, r) => n + (paidIds.has(Number(r.id)) ? Number(r.price) - supOf(r) : 0), 0) + kept);
  const supBilled = round2(supOrders + supFees + other), supReceived = round2(paid - refunded - ourPaid);
  // The subscription on the bill (18 Nov 2026) is ours, not the supplier's: it is on the client's bill but not in the
  // supplier's ("without our fee"). The client pays the supplier, so what was paid of it counts like our fee: paid first
  // from the money received (whatever the client still owes is orders), and the supplier passes it on to us.
  const sub = await subscriptionCharges(DB, clientId, settings), billedAll = round2(billed + sub.total), outstanding = round2(billedAll - paid + refunded);
  const subPaid = round2(Math.max(0, sub.total - Math.max(0, outstanding))), supRecv = round2(supReceived - subPaid);
  const parts = { orders: ordersBilled, fees, other, subscription: sub.total, subscriptionMonths: sub.months, subscriptionIls: sub.ils };
  const supplier = { orders: supOrders, fees: supFees, other, billed: supBilled, received: supRecv, ourFee: round2(ourPaid + subPaid), subscriptionPaid: subPaid, balance: round2(supBilled - supRecv) };
  return { orders: Number(o.n), billed: billedAll, paid, refunded, outstanding, parts, held, supplier, commission, supplierShare, keptFees: kept, ourShare: round2(commission - supplierShare + kept), clientProfit: performance.totals.profit };
}

// One line per client for the supplier sheet's Billing tab (Ada, 13 Nov 2026: "why do I get the feeling that things are
// becoming increasingly complicated?"): the account statement without our fee (clientSummary().supplier), so the
// supplier reads each client's balance instead of adding it up. [name, orders, cancellation fees, paid, still owes, credit].
// Orders include other changes on the bill (e.g. a claim refund), so the line always adds up.
export async function supplierBalances(DB) {
  const settings = await getSettings(DB), out = [];
  const users = (await DB.prepare("SELECT id, username, display_name FROM users WHERE role = 'client' AND NOT archived ORDER BY id").all()).results || [];
  for (const u of users) {
    const s = (await clientSummary(DB, u.id, settings)).supplier;
    if (!s.billed && !s.received) continue;
    // The English name when the name has one in brackets: Hebrew and English in one cell come out jumbled in the sheet.
    const name = u.display_name || u.username, latin = /\(([^()]*[A-Za-z][^()]*)\)/.exec(name)?.[1]?.trim();
    out.push([latin || name, round2(s.orders + s.other), s.fees, s.received, Math.max(0, s.balance), Math.max(0, round2(-s.balance))]);
  }
  return out;
}

// ---------- request handler ----------
// Returns a Response for /api/portal/* routes, or null if the path isn't ours.
export async function handlePortal(request, url, ctx) {
  const meta = {};
  const res = await routePortal(request, url, ctx, meta);
  // Log in as client: keep a record of every change the admin made in the client's portal.
  if (meta.actingFor && request.method !== 'GET' && ctx.DB) {
    await ctx.DB.prepare('INSERT INTO admin_impersonation_log (client_id, method, path, status, created_at) VALUES (?,?,?,?,?)')
      .bind(meta.actingFor, request.method, url.pathname.replace(/^\/api\/portal/, '').slice(0, 200), res.status, now()).run()
      .catch(e => console.error('Impersonation log failed', e));
  }
  return res;
}
async function routePortal(request, url, ctx, meta) {
  const { DB, env, waitUntil } = ctx;
  const path = url.pathname.replace(/^\/api\/portal/, '') || '/';
  const method = request.method;
  if (!DB) return json({ ok: false, error: 'Database is not configured' }, 503);

  const sheetCollage = /^\/sheet-photos\/([1-9]\d*)\/lines$/.exec(path);
  if (sheetCollage && method === 'GET') return serveSheetCollage(DB, env, url, Number(sheetCollage[1]));
  const sheetPhoto = /^\/sheet-photos\/([1-9]\d*)\/([1-9]\d*)$/.exec(path);
  if (sheetPhoto && method === 'GET') return serveSheetPhoto(DB,env,url,Number(sheetPhoto[1]),Number(sheetPhoto[2]));
  const sheetProductPhoto = /^\/sheet-product-photos\/([1-9]\d*)\/([1-9]\d*)$/.exec(path);
  if (sheetProductPhoto && method === 'GET') return serveSheetProductPhoto(DB,env,url,Number(sheetProductPhoto[1]),Number(sheetProductPhoto[2]));

  // Public: login
  if (path === '/login' && method === 'POST') {
    const body = await readBody(request);
    const signed = await signIn(DB, env, request, text(body.username, 120), String(body.password || ''));
    if (signed.retryAfter) return json({ ok: false, error: LOCK_MESSAGE }, 429, { 'retry-after': String(signed.retryAfter) });
    const role = signed.role;
    if (!role) return json({ ok: false, error: 'Invalid credentials' }, 401);
    const info = parseRole(role);
    return json({ ok: true, role: info.admin ? 'admin' : info.supplier ? 'supplier' : 'client', redirect: info.admin ? '/admin/' : info.supplier ? '/supplier/' : '/portal/' }, 200,
      { 'set-cookie': await createSessionCookie(role, env.APP_SESSION_SECRET, { remember: body.remember === true }) });
  }

  const role = await readSessionRole(request, env.APP_SESSION_SECRET);
  let who = parseRole(role);
  if (!who) return json({ ok: false, error: 'Unauthorized' }, 401);
  if (who.admin && !await adminSession(DB, who)) return json({ ok: false, error: 'Please sign in again.' }, 401);
  // A supplier login reaches the supplier routes and nothing else.
  if (who.supplier) return routeSupplier(request, path, ctx, who, { clientSummary, getSettings, hashPassword, verifyPassword, createSessionCookie });
  // Admins in the supplier portal ("Open supplier portal" in Fees & settings): the same screens and answers as the supplier,
  // and they can edit too (Erwin, 15 Nov 2026: "we have full access to this portal"). Each edit is recorded under the admin's name.
  if (who.admin && path.startsWith('/supplier/')) {
    const a = who.adminId ? await DB.prepare('SELECT display_name FROM users WHERE id = ?').bind(who.adminId).first() : null;
    return routeSupplier(request, path, ctx, who, { clientSummary, getSettings, hashPassword, verifyPassword, createSessionCookie },
      { id: Number(who.adminId || 0), username: 'admin', display_name: (a?.display_name || 'Direct Line') + ' (admin)' });
  }
  // Admin preview of a client's portal ("see what the client sees"): read-only.
  // With x-dl-act: 1 the admin is logged in as the client: same rights as the client, every change logged and recorded as admin.
  const viewAs = request.headers.get('x-dl-view-as');
  if (who.admin && viewAs) {
    const acting = request.headers.get('x-dl-act') === '1';
    if (!acting && method !== 'GET') return json({ ok: false, error: 'Preview is view only. Use “Log in as client” to make changes.' }, 403);
    const vid = Number(viewAs);
    const c = Number.isInteger(vid) && vid > 0 ? await DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'client'").bind(vid).first() : null;
    if (!c) return json({ ok: false, error: 'Unknown client' }, 404);
    who = acting ? { admin: false, clientId: c.id, acting: true } : { admin: false, clientId: c.id, preview: true };
    if (acting) meta.actingFor = c.id;
  }
  if (!who.admin) {
    const me = await clientSession(DB, who);
    if (!me) return json({ ok: false, error: 'Please sign in again.' }, 401);
    if (!who.preview && !who.acting && me.password_reset_required) {
      if (path === '/me' && method === 'GET') return json({ ok: true, role: 'client', passwordResetRequired: true });
      if (path !== '/password') return json({ ok: false, error: 'Choose a new password to continue.' }, 423);
    }
    if (!who.preview && !who.acting) {
      const policy = await currentTerms(DB), accepted = await termsAcceptance(DB,who.clientId,policy.version);
      if (!accepted) {
        if (path === '/me' && method === 'GET') return json({ ok: true, role: 'client', termsRequired: true });
        if (!['/terms', '/terms/accept', '/password'].includes(path)) return json({ ok: false, error: 'Please accept the Terms of Service to continue.' }, 423);
      }
    }
  }
  if (path === '/terms' && method === 'GET') {
    const policy = await currentTerms(DB), accepted = who.admin ? null : await termsAcceptance(DB,who.clientId,policy.version);
    return json({ ok: true, policy, accepted });
  }
  if (path === '/terms/accept' && method === 'POST' && !who.admin && !who.preview && !who.acting) {
    const policy = await currentTerms(DB), body = (await readBody(request)) || {};
    if (body.accepted !== true) return json({ ok: false, error: 'Please tick the agreement checkbox.' }, 400);
    if (body.version !== policy.version) return json({ ok: false, error: 'The terms have changed. Please reload and read the current version.' }, 409);
    return json({ ok: true, accepted: await acceptTerms(DB,who.clientId,policy.version,request) });
  }
  const fileMatch=/^\/files\/(\d+)$/.exec(path);
  if (fileMatch && method === 'GET') return downloadFile(DB,Number(fileMatch[1]),who,url,env);
  if (path === '/transfers' && method === 'GET' && !who.admin) return json({ ok:true, transfers:await transfers(DB,who.clientId) });
  // Billing details for receipts (the client, or an admin logged in as the client).
  if (path === '/billing' && method === 'PUT' && !who.admin && !who.preview) {
    try { return json({ ok:true, billing:await saveBilling(DB,who.clientId,await readBody(request),who.acting ? 'admin' : 'client') }); }
    catch(e) { return json({ ok:false,error:e.message },400); }
  }
  if (path === '/transfers' && method === 'POST' && !who.admin && !who.preview) {
    try { return json({ ok:true, transfer:await saveTransfer(DB,who.clientId,await readBody(request)) }); }
    catch(e) { return json({ ok:false,error:e.message },400); }
  }
  if ((path === '/password' || path === '/terms/accept') && method === 'POST' && who.acting) return json({ ok: false, error: 'Only the client can do this from their own account.' }, 403);
  if (path === '/password' && method === 'POST' && !who.admin && !who.preview) {
    const u = await DB.prepare('SELECT password_hash, password_reset_required, session_version FROM users WHERE id = ?').bind(who.clientId).first();
    const body = await readBody(request), password = String(body.password || '');
    if (password.length < 8 || password.length > 128) return json({ ok: false, error: 'Use 8 to 128 characters for your password.' }, 400);
    if (!u.password_reset_required && !await verifyPassword(String(body.currentPassword || ''), u.password_hash)) return json({ ok: false, error: 'Wrong current password.' }, 400);
    if (await verifyPassword(password, u.password_hash)) return json({ ok: false, error: 'Choose a different password.' }, 400);
    const changed = await DB.prepare('UPDATE users SET password_hash=?, password_reset_required=FALSE, session_version=session_version+1 WHERE id=? AND session_version=? RETURNING session_version').bind(await hashPassword(password), who.clientId, Number(u.session_version || 0)).first();
    if (!changed) return json({ ok: false, error: 'Please sign in again.' }, 401);
    return json({ ok: true }, 200, { 'set-cookie': await createSessionCookie('client-' + who.clientId + '-v' + changed.session_version, env.APP_SESSION_SECRET) });
  }

  if (path === '/acting/start' && method === 'POST' && who.acting) return json({ ok: true });
  if (path === '/me' && method === 'GET') {
    const settings = await getSettings(DB);
    if (who.admin) return json({ ok: true, role: 'admin', name: 'Admin', owner: await isOwner(DB, who), settings });
    if (!who.preview && !who.acting) await DB.prepare('UPDATE users SET last_seen_at=? WHERE id=? AND COALESCE(last_seen_at,0)<?').bind(now(), who.clientId, now() - 300).run();
    const u = await DB.prepare('SELECT id, username, display_name, active, trial_start, trial_end, sub_status, sub_last_payment FROM users WHERE id = ?').bind(who.clientId).first();
    if (!u || !u.active) return json({ ok: false, error: 'Account disabled' }, 403);
    return json({ ok: true, role: 'client', preview: !!who.preview, acting: !!who.acting, id: u.id, username: u.username, name: u.display_name, settings: { volumetric_divisor: settings.volumetric_divisor, ...Object.fromEntries(BANK_FIELDS.map(k => [k, settings[k] || ''])) }, subscription: subscriptionOut(u, settings), payReminder: await clientReminder(DB, u.id), summary: (({ commission, supplierShare, ourShare, keptFees, supplier, ...rest }) => rest)(await clientSummary(DB, u.id, settings)) });
  }

  // Archived orders are read-only for admins and unavailable to clients.
  const scopedOrder = /^\/orders\/(\d+)(?:\/|$)/.exec(path);
  if (scopedOrder) {
    const order = await DB.prepare('SELECT archived FROM client_orders WHERE id=?').bind(Number(scopedOrder[1])).first();
    if (order?.archived && (!who.admin || method !== 'GET')) return json({ok:false,error:who.admin ? 'Restore this order before making changes.' : 'Not found'},who.admin ? 409 : 404);
  }
  // ----- client routes -----
  if (path === '/orders' && method === 'GET' && !who.admin) {
    const rows = (await DB.prepare('SELECT * FROM client_orders WHERE client_id = ? AND NOT archived ORDER BY created_at DESC, id DESC').bind(who.clientId).all()).results || [];
    const revs = (await withRevisions(DB, rows.map(r => ({ id: r.id })), 'order', who.clientId)).map(x => x.revision && { ...x.revision, offeredCost: undefined });
    return json({ ok: true, orders: (await withCreditPaid(DB, await withPaid(DB, await withPhotos(DB, await withMessages(DB, rows.map(orderOut).map(clientOrder), false)), who.clientId))).map((o, i) => ({ ...o, revision: revs[i] || null })) });
  }
  if (path === '/payments' && method === 'GET' && !who.admin) {
    const rows = (await DB.prepare('SELECT * FROM client_payments WHERE client_id = ? AND NOT archived ORDER BY paid_at DESC, id DESC').bind(who.clientId).all()).results || [];
    const linked = await paymentOrderIds(DB, who.clientId);
    return json({ ok: true, months: await clientLedgerMonths(DB, who.clientId), cancelled: clientCancelled(await cancelledSummary(DB, who.clientId)), billing: await getBilling(DB, who.clientId), payments: rows.map(r => ({ id: r.id, amount: Number(r.amount), method: r.method, note: r.note, paidAt: Number(r.paid_at), orderIds: linked.get(Number(r.id)) || [] })), invoices: await invoices(DB,who.clientId), adjustments: clientAdjustments(await balanceAdjustments(DB,who.clientId)), transfers: await transfers(DB,who.clientId) });
  }
  if (path==='/invoices/month' && method==='GET' && !who.admin) return monthlyInvoices(DB,who.clientId,url.searchParams.get('month'),env);
  if(path==='/client-stores'&&!who.admin){if(method==='GET')return json({ok:true,stores:await clientStores(DB,who.clientId)});if(method==='POST'){try{const store=await saveStore(DB,who.clientId,null,await readBody(request));return store?json({ok:true,store}):json({ok:false,error:'Not found'},404);}catch(e){return json({ok:false,error:e.message},400);}}}
  const storeEdit=/^\/client-stores\/(\d+)$/.exec(path);if(storeEdit&&method==='POST'&&!who.admin){try{const store=await saveStore(DB,who.clientId,Number(storeEdit[1]),await readBody(request));return store?json({ok:true,store}):json({ok:false,error:'Not found'},404);}catch(e){return json({ok:false,error:e.message},400);}}
  if(path==='/products' && !who.admin){if(method==='GET')return json({ok:true,products:await withRevisions(DB,await products(DB,who.clientId),'product',who.clientId)});if(method==='POST'){let product;try{product=await addProduct(DB,who.clientId,await readBody(request));}catch(e){return json({ok:false,error:e.message},400);}const qs=syncQuoteRow(DB,env,product.id).catch(e=>console.error('Product Quotes row failed',e));if(waitUntil)waitUntil(qs);else await qs;return json({ok:true,product});}}
  // The client (or an admin) sets the competitor price of a product; the Product Quotes row follows.
  const productComp=/^\/products\/(\d+)$/.exec(path);
  if(productComp&&method==='PUT'&&!who.preview){const body=(await readBody(request))||{};if(Object.keys(body).some(k=>k!=='competitorPrice'))return json({ok:false,error:'Only the competitor price can be changed here.'},400);const product=await setCompetitorPrice(DB,Number(productComp[1]),who.admin?null:who.clientId,body.competitorPrice);if(!product)return json({ok:false,error:'Not found'},404);const qs=syncQuoteRow(DB,env,product.id).catch(e=>console.error('Product Quotes row failed',e));if(waitUntil)waitUntil(qs);else await qs;return json({ok:true,product});}
  const productImage=/^\/products\/(\d+)\/photos\/(\d+)$/.exec(path);if(productImage&&method==='GET')return productPhoto(DB,Number(productImage[1]),Number(productImage[2]),who,env);
  if (path === '/orders' && method === 'POST') {
    const body = await readBody(request);
    const lines = applyItems(body, who.admin); if (lines.error) return json({ ok: false, error: lines.error }, 400);
    const clientId = who.admin ? Number(body.clientId) : who.clientId;
    const client = await DB.prepare("SELECT id, commission_per_order, supplier_share_per_order, active FROM users WHERE id = ? AND role = 'client'").bind(clientId).first();
    if (!client || !client.active) return json({ ok: false, error: 'Unknown client' }, 400);
    if (!text(body.destination, 60) || text(body.destination, 60) === '__other') return json({ ok: false, error: 'Please choose a country.' }, 400);
    const addressProblem = addressError(body);
    if (addressProblem) return json({ ok: false, error: addressProblem }, 400);
    let f; try { f = orderFields(body); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    moveFromNotes(f);
    if (!who.admin) {
      f.tracking_number = ''; f.category = ''; f.weight_kg = null;
      f.product_cost = null; f.shipping_fee = null; f.price = 0;
    }
    try{f.store_id=await orderStore(DB,clientId,body.storeId);}catch(e){return json({ok:false,error:e.message},400);}
    f.order_ref=await withEtsyRef(DB,f.store_id,f.order_ref);
    let savedProduct=null,productPhotos=[];
    if(body.productId){
      savedProduct=await DB.prepare("SELECT * FROM portal_products WHERE id=? AND client_id=? AND status='approved'").bind(Number(body.productId),clientId).first();
      if(!savedProduct)return json({ok:false,error:'Choose an approved product belonging to your account.'},400);
      // A product with several prices: the client picks one option; its price is the fixed price per item.
      const options=priceOptions(savedProduct.price_options),option=options?options.find(o=>o.label===String(body.productOption||'')):null;
      if(options&&!option)return json({ok:false,error:'Choose which option of this product the customer bought.'},400);
      if(options&&lines.items?.length>1)return json({ok:false,error:'This product has several prices: add one option per order.'},400);
      const unit=option?option.unitPrice:Number(savedProduct.unit_price);
      // Shipping per order from the supplier (one parcel): added once, whatever the quantity.
      const ship=savedProduct.supplier_shipping==null?null:Number(savedProduct.supplier_shipping);
      if((body.quotedUnitPrice!==undefined && Number(body.quotedUnitPrice)!==unit)||(body.quotedShipping!==undefined && (body.quotedShipping==null?null:Number(body.quotedShipping))!==ship))return json({ok:false,error:'The product quote changed. Refresh and review the price before sending.'},409);
      if(option)f.variant=text(option.label+(f.variant&&f.variant!==option.label?' · '+f.variant:''),500);
      f.product_id=savedProduct.id;f.quoted_unit_price=unit;f.quoted_shipping=ship;f.price=round2(f.quoted_unit_price*f.quantity+(ship||0));if(f.price>=1e7)return json({ok:false,error:'Order total is too large.'},400);f.product_cost=null;f.shipping_fee=null;f.etsy_url=savedProduct.link;f.item_title=savedProduct.name;
      productPhotos=(await DB.prepare('SELECT * FROM portal_product_photos WHERE product_id=? ORDER BY id').bind(savedProduct.id).all()).results||[];
    }
    // Clients must show us what was ordered: the product link plus at least one photo / screenshot.
    if (f.etsy_url && !f.etsy_url.split('\n').every(validLink)) return json({ ok: false, error: 'Please paste each product link in full, starting with https://' }, 400);
    if (!who.admin && !f.etsy_url) return json({ ok: false, error: 'Please add the product link from your store.' }, 400);
    const photoBodies = savedProduct ? [] : Array.isArray(body.photos) ? body.photos : [];
    if (photoBodies.length > MAX_PHOTOS_PER_ORDER) return json({ ok: false, error: `Up to ${MAX_PHOTOS_PER_ORDER} photos per order` }, 400);
    let photos; try { photos = savedProduct ? productPhotos.map(p=>({mime:p.mime,b64:p.data,blobPath:p.blob_path,bytes:p.bytes,thumbMime:'',thumbB64:'',width:null,height:null})) : photoBodies.map(photoInput); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    if (!who.admin && !photos.length) return json({ ok: false, error: 'Please add at least one photo or screenshot of the product.' }, 400);
    if (etsyFeeProblem(body)) return json({ ok: false, error: etsyFeeProblem(body) }, 400);
    // A possible duplicate (Erwin, 2 Nov 2026): the client is asked first; sent anyway, the admin is told.
    const dup = body.confirmDuplicate ? null : await findDuplicate(DB, clientId, f);
    if (dup) return json({ ok: false, duplicate: dup, error: dup.why === 'ref' ? 'You already sent this order number. Send it again anyway?' : 'You already sent an order for this customer with this product in the last day. Send it again anyway?' }, 409);
    const settings = await getSettings(DB);
    const { row, saved } = await insertOrder(DB, env, waitUntil, client, f, photos, actorOf(who), '', settings);
    if (body.confirmDuplicate && actorOf(who) === 'client') { const was = await findDuplicate(DB, clientId, f, row.id); if (was) await logEvent(DB, row.id, clientId, 'duplicate', actorOf(who), `${was.why === 'ref' ? 'same order number as' : 'same customer and product as'} ${was.ref}`); }
    if (lines.items) { await saveItems(DB, row.id, lines.items); row.items = JSON.stringify(lines.items); }
    if (f.quoted_shipping != null) { await DB.prepare('UPDATE client_orders SET quoted_shipping=? WHERE id=?').bind(f.quoted_shipping, row.id).run(); row.quoted_shipping = f.quoted_shipping; }
    const newFee = await saveEtsyFee(DB, row.id, body); if (newFee !== undefined) row.etsy_fee = newFee;
    const newEarned = await saveEtsyEarned(DB, row.id, body); if (newEarned !== undefined) row.etsy_earned = newEarned;
    const newComp = await saveCompetitorPrice(DB, row.id, body); if (newComp !== undefined) { row.competitor_price = newComp; if (newComp) { const s2 = syncPortalOrderToGoogleSheet(DB, env, row.id).catch(() => {}); if (waitUntil) waitUntil(s2); else await s2; } }
    const out = { ...orderOut(row), photos: saved };
    return json({ ok: true, order: who.admin ? out : clientOrder(out) });
  }
  // ----- notifications: what the other side did, newest first -----
  if (path === '/notifications' && method === 'GET' && !who.admin) {
    // prev_bill: for a "billed" event, the order's bill before it (an earlier billed / price change), so a later
    // cost change reads "Product cost updated" even when the first bill is no longer among the latest 50 (Erwin, 28 Oct 2026).
    const rows = (await DB.prepare("SELECT e.*, o.order_ref, o.status, CASE WHEN e.kind = 'billed' THEN (SELECT CASE WHEN p.kind = 'price_changed' THEN split_part(p.detail, '|', 2) ELSE p.detail END FROM order_events p WHERE p.order_id = e.order_id AND p.kind IN ('billed', 'price_changed') AND NOT p.client_hidden AND p.id < e.id ORDER BY p.id DESC LIMIT 1) END AS prev_bill FROM order_events e JOIN client_orders o ON o.id = e.order_id WHERE e.client_id = ? AND NOT o.archived AND e.actor = 'admin' AND e.kind <> 'supplier_sheet' AND NOT e.client_hidden ORDER BY e.created_at DESC, e.id DESC LIMIT 50").bind(who.clientId).all()).results || [];
    // A receipt: "amount|YYYY-MM-DD" of its payment (the portal shows "For your $1301.00 payment of 21 Oct 2026"), else the file name.
    const pays = new Map((((await DB.prepare('SELECT id, amount, paid_at FROM client_payments WHERE client_id = ? AND NOT archived').bind(who.clientId).all()).results) || []).map(p => [Number(p.id), p]));
    for(const f of await invoices(DB,who.clientId)) { const p = pays.get(f.paymentId); rows.push({id:'invoice-'+f.id,order_id:f.orderIds[0]||null,client_id:who.clientId,kind:'invoice',actor:'admin',detail:p ? Number(p.amount).toFixed(2) + '|' + new Date(Number(p.paid_at) * 1000).toISOString().slice(0, 10) : f.filename,created_at:f.createdAt}); }
    // Free month over / subscription due (17 Nov 2026, Erwin: Yehuda's free month ended and he didn't know): one bell item,
    // dated the first time the bell is read after that, so it shows as new once.
    const subU = await DB.prepare('SELECT trial_start, trial_end, sub_status, sub_last_payment FROM users WHERE id = ?').bind(who.clientId).first();
    const sub = subU ? subscriptionOut(subU, await getSettings(DB)) : null;
    if (sub && ((sub.status === 'trial' && sub.trialEnded) || sub.status === 'overdue' || (sub.status === 'bill' && sub.trialEnded))) {
      const key = `sub_notice_${who.clientId}_${sub.status === 'overdue' ? 'overdue' : sub.status === 'bill' ? 'bill' : sub.trialEnd}`;
      await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING').bind(key, String(now())).run();
      const at = Number((await DB.prepare('SELECT value FROM portal_settings WHERE key = ?').bind(key).first())?.value || now());
      rows.push({ id: 'sub-' + who.clientId, order_id: null, client_id: who.clientId, kind: 'subscription', actor: 'admin', detail: [sub.status, sub.trialEnd || '', sub.price].join('|'), created_at: at });
    }
    rows.push(...await reminderBellRows(DB, who.clientId)); // pay reminders (4 Dec 2026), always from "Direct Line"
    rows.sort((a,b)=>Number(b.created_at)-Number(a.created_at));
    const u = await DB.prepare('SELECT notif_seen_at FROM users WHERE id = ?').bind(who.clientId).first();
    return json({ ok: true, items: [...rows.map(eventOut),...await productEvents(DB,who.clientId)].sort((a,b)=>b.createdAt-a.createdAt).slice(0,50), seenAt: Number(u?.notif_seen_at || 0), now: now() });
  }
  if (path === '/notifications/seen' && method === 'POST' && who.acting) return json({ ok: true, seenAt: 0 });
  if (path === '/notifications/seen' && method === 'POST' && !who.admin) {
    await DB.prepare('UPDATE users SET notif_seen_at = ? WHERE id = ?').bind(now(), who.clientId).run();
    return json({ ok: true, seenAt: now() });
  }
  // ----- follow-up messages on an order (client ↔ us) -----
  const msgMatch = /^\/orders\/(\d+)\/messages$/.exec(path);
  if (msgMatch) {
    const id = Number(msgMatch[1]);
    const order = await DB.prepare('SELECT id, client_id FROM client_orders WHERE id = ?').bind(id).first();
    if (!order || (!who.admin && order.client_id !== who.clientId)) return json({ ok: false, error: 'Not found' }, 404);
    if (method === 'POST' && who.acting) return json({ ok: false, error: 'Reply from the admin dashboard, so the client sees the message comes from Direct Line.' }, 403);
    if (method === 'POST') {
      const body = await readBody(request);
      const msg = text(body.body, 2000);
      if (!msg) return json({ ok: false, error: 'Please write a message' }, 400);
      await DB.prepare('INSERT INTO order_messages (order_id, client_id, author, body, created_at, read_by_admin, read_by_client) VALUES (?,?,?,?,?,?,?)')
        .bind(id, order.client_id, who.admin ? 'admin' : 'client', msg, now(), who.admin, !who.admin).run();
      await logEvent(DB, id, order.client_id, 'message', who.admin ? 'admin' : 'client', msg);
    } else if (method !== 'GET') return json({ ok: false, error: 'Method not allowed' }, 405);
    // Reading the thread marks the other side's messages as read (not in admin preview).
    if (!who.preview && !who.acting) await DB.prepare(who.admin ? "UPDATE order_messages SET read_by_admin = TRUE WHERE order_id = ? AND author = 'client'"
      : "UPDATE order_messages SET read_by_client = TRUE WHERE order_id = ? AND author = 'admin'").bind(id).run();
    const rows = (await DB.prepare('SELECT * FROM order_messages WHERE order_id = ? ORDER BY created_at, id').bind(id).all()).results || [];
    // The supplier-sheet audit is for the Direct Line team only (not clients, not admins viewing the client's portal).
    const team = !!who.admin && !who.preview && !who.acting;
    const events = (await DB.prepare("SELECT * FROM order_events WHERE order_id = ? AND kind <> 'message' AND (? OR kind NOT IN ('supplier_sheet', 'duplicate')) AND (? OR NOT client_hidden) ORDER BY created_at, id").bind(id, team, team).all()).results || [];
    return json({ ok: true, messages: rows.map(messageOut), events: events.map(eventOut) });
  }
  if(path==='/claims'&&method==='GET'&&!who.admin)return json({ok:true,claims:await claims(DB,who.clientId)});
  const newClaim=/^\/orders\/(\d+)\/claims$/.exec(path);if(newClaim&&method==='POST'&&!who.admin){const order=await DB.prepare('SELECT * FROM client_orders WHERE id=? AND client_id=?').bind(Number(newClaim[1]),who.clientId).first();if(!order)return json({ok:false,error:'Not found'},404);try{return json({ok:true,claim:await submitClaim(DB,order,await readBody(request))});}catch(e){return json({ok:false,error:e.message},409);}}
  // Cost revisions (Erwin, 27 Oct 2026): the client asks (competitor price required); the admin answers.
  const askRevision = /^\/(orders|products)\/(\d+)\/cost-revision$/.exec(path);
  if (askRevision && method === 'POST' && !who.admin && !who.preview) {
    const kind = askRevision[1] === 'orders' ? 'order' : 'product', id = Number(askRevision[2]);
    try { await requestRevision(DB, kind, id, who.clientId, await readBody(request)); } catch (e) { return json({ ok: false, error: e.message }, e.status || 400); }
    const sync = (kind === 'order' ? syncPortalOrderToGoogleSheet(DB, env, id) : syncQuoteRow(DB, env, id)).catch(e => console.error('Cost revision sheet sync failed', e)); if (waitUntil) waitUntil(sync); else await sync;
    return json({ ok: true });
  }
  // Order on hold (6 Dec 2026): the admin holds an order with a reason the client sees, or releases it.
  const holdRoute = /^\/admin\/orders\/(\d+)\/hold$/.exec(path);
  if (holdRoute && method === 'POST' && who.admin) {
    const id = Number(holdRoute[1]), body = await readBody(request);
    try { if (body.release) await releaseHold(DB, id); else await setHold(DB, id, { kind: body.kind === 'measure' ? 'measure' : 'admin', reason: body.reason, until: body.until, by: 'admin' }); } catch (e) { return json({ ok: false, error: e.message }, e.status || 400); }
    return json({ ok: true });
  }
  const answerRevision = /^\/admin\/(orders|products)\/(\d+)\/cost-revision$/.exec(path);
  if (answerRevision && method === 'POST' && who.admin) {
    const kind = answerRevision[1] === 'orders' ? 'order' : 'product', id = Number(answerRevision[2]), body = await readBody(request);
    try { if (kind === 'order') await answerOrder(DB, id, body); else await keepProduct(DB, id, body); } catch (e) { return json({ ok: false, error: e.message }, e.status || 400); }
    const sync = (kind === 'order' ? syncPortalOrderToGoogleSheet(DB, env, id) : syncQuoteRow(DB, env, id)).catch(e => console.error('Cost revision sheet sync failed', e)); if (waitUntil) waitUntil(sync); else await sync;
    return json({ ok: true });
  }
  const statusAction = /^\/orders\/(\d+)\/(request-cancellation|approve-cancellation|reject-cancellation|undo-cancellation|mark-delivered)$/.exec(path);
  if (statusAction && method === 'POST') {
    const existing = await DB.prepare('SELECT * FROM client_orders WHERE id=?').bind(Number(statusAction[1])).first();
    if (!existing || !who.admin && Number(existing.client_id)!==Number(who.clientId)) return json({ok:false,error:'Not found'},404);
    try {
      const row = await changeStatus(DB,existing,statusAction[2],await readBody(request),who.admin,actorOf(who));
      const sync = syncPortalOrderToGoogleSheet(DB,env,row.id).catch(()=>{});if(waitUntil)waitUntil(sync);
      const out=orderOut(row);return json({ok:true,order:who.admin?out:clientOrder(out)});
    } catch(e) {return json({ok:false,error:e.message},e.status||409);}
  }
  const orderMatch = /^\/orders\/(\d+)$/.exec(path);
  if (orderMatch && (method === 'PUT' || method === 'POST')) {
    const id = Number(orderMatch[1]);
    let existing = await DB.prepare('SELECT * FROM client_orders WHERE id = ?').bind(id).first();
    if (!existing || (!who.admin && existing.client_id !== who.clientId)) return json({ ok: false, error: 'Not found' }, 404);
    const body = await readBody(request);
    const lines = applyItems(body, who.admin); if (lines.error) return json({ ok: false, error: lines.error }, 400);
    // Admin: the supplier has seen the "ADDRESS CHANGED" warning (or it was a false alarm): take it off the row.
    if (body.clearAddressFlag !== undefined) {
      if (!who.admin) return json({ ok: false, error: 'Not found' }, 404);
      if (body.clearAddressFlag !== true || Object.keys(body).length !== 1) return json({ ok: false, error: 'Clear the address warning on its own.' }, 400);
      const row = await DB.prepare('UPDATE client_orders SET address_changed_at=NULL WHERE id=? RETURNING *').bind(id).first();
      const sync = syncPortalOrderToGoogleSheet(DB, env, id).catch(() => {}); if (waitUntil) waitUntil(sync); else await sync;
      const [out] = await withPhotos(DB, [orderOut(row)]);
      return json({ ok: true, order: out });
    }
    if (body.status !== undefined) {
      if (Object.keys(body).some(k=>!['status','fee','reason','keepFee'].includes(k))) return json({ok:false,error:'Change status separately from order details.'},400);
      try { const row=await changeStatus(DB,existing,'status',body,who.admin,actorOf(who));const out=orderOut(row);const sync=syncPortalOrderToGoogleSheet(DB,env,row.id).catch(()=>{});if(waitUntil)waitUntil(sync);return json({ok:true,order:who.admin?out:clientOrder(out)}); }
      catch(e){return json({ok:false,error:e.message},e.status||409);}
    }
    const locked = !who.admin && !canEditOrder(existing);
    const accountingOnly = locked && accountingOnlyEdit(body);
    const customerOnly = locked && !accountingOnly && customerOnlyEdit(body) && canEditCustomer(existing);
    if (locked && !accountingOnly && !customerOnly) {
      return json({ ok: false, error: customerOnlyEdit(body) ? 'This order has already shipped, so the customer details can no longer be changed. Need help? Send us a message.' : 'This order is already being processed. Need a change? Send us a message.' }, 409);
    }
    if (etsyFeeProblem(body)) return json({ ok: false, error: etsyFeeProblem(body) }, 400);
    if (!accountingOnly && (!who.admin || body.destination !== undefined) && (!text(body.destination ?? existing.destination, 60) || text(body.destination ?? existing.destination, 60) === '__other')) return json({ ok: false, error: 'Please choose a country.' }, 400);
    // Partial status/billing updates leave historical addresses untouched. Detail edits need complete shipping fields.
    if (!accountingOnly && (!who.admin || ['buyerName','address1','address2','city','region','postalCode','buyerPhone','destination'].some(k => body[k] !== undefined))) {
      const addressProblem = addressError({ ...orderOut(existing), ...body });
      if (addressProblem) return json({ ok: false, error: addressProblem }, 400);
    }
    let f; try { f = orderFields({ ...orderOut(existing), ...body }); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    if (body.notes !== undefined && moveFromNotes(f)) { body.taxNumber = f.tax_number || ''; body.giftMessage = f.gift_message || ''; }
    // Nothing really changed in the customer's name / address / country: keep it exactly as stored.
    if (sameCustomer(existing, f)) for (const k of CUSTOMER_COLUMNS) f[k] = existing[k];
    const status = existing.status;
    let commission = existing.commission; const supplierShare = 0;
    if (who.admin) {
      // The fee on this order and what the supplier gets can be set per order; the rest of the fee is ours.
      if (body.commission != null && body.commission !== '' && !isMoney(money(body.commission))) return json({ ok: false, error: 'Invalid fee' }, 400);
      if (body.commission != null && body.commission !== '') commission = money(body.commission);
    }
    if (!who.admin) {
      f.tracking_number = existing.tracking_number; f.category = existing.category; f.weight_kg = existing.weight_kg;
      f.product_cost = existing.product_cost; f.shipping_fee = existing.shipping_fee; f.price = existing.price;
    }
    try{f.store_id=await orderStore(DB,existing.client_id,body.storeId,Number(existing.store_id),who.admin);}catch(e){return json({ok:false,error:e.message},400);}
    f.order_ref=await withEtsyRef(DB,f.store_id,f.order_ref);
    if(existing.quoted_unit_price!=null){f.price=round2(Number(existing.quoted_unit_price)*f.quantity+Number(existing.quoted_shipping||0));if(f.price>=1e7)return json({ok:false,error:'Order total is too large.'},400);f.product_cost=existing.product_cost;f.shipping_fee=existing.shipping_fee;f.etsy_url=existing.etsy_url;f.item_title=existing.item_title;}
    if (who.admin && followsSupplierCost(existing) && Number(commission) !== Number(existing.commission) && body.productCost == null && body.shippingFee == null) {
      f.price = round2(Number(existing.supplier_cost) + Number(commission)); f.product_cost = f.price; f.shipping_fee = null;
    }
    if (body.etsyUrl !== undefined) {
      if (f.etsy_url && !f.etsy_url.split('\n').every(validLink)) return json({ ok: false, error: 'Please paste each product link in full, starting with https://' }, 400);
      if (!who.admin && !f.etsy_url) return json({ ok: false, error: 'Please add the product link from your store.' }, 400);
    }
    const row = await DB.prepare('UPDATE client_orders SET order_ref=?, tracking_number=?, destination=?, category=?, weight_kg=?, price=?, selling_price=?, product_cost=?, shipping_fee=?, notes=?, status=?, commission=?, supplier_share=?, updated_at=?, order_date=?, currency=?, buyer_name=?, buyer_phone=?, address_line_1=?, address_line_2=?, city=?, region=?, postal_code=?, item_title=?, sku=?, variant=?, quantity=?, etsy_url=?, store_id=?,edit_locked=edit_locked OR ?,last_tracking_update_at=CASE WHEN tracking_number<>? THEN ? ELSE last_tracking_update_at END WHERE id = ? AND status=? AND (? OR ? OR (? AND status IN (\'pending\',\'processing\')) OR status IN (\'pending\',\'processing\')) RETURNING *')
      .bind(f.order_ref, f.tracking_number, f.destination, f.category, f.weight_kg, f.price, f.selling_price, f.product_cost, f.shipping_fee, f.notes, status, commission, supplierShare, now(), f.order_date, f.currency, f.buyer_name, f.buyer_phone, f.address_line_1, f.address_line_2, f.city, f.region, f.postal_code, f.item_title, f.sku, f.variant, f.quantity, f.etsy_url, f.store_id,['processing','shipped','delivered','cancelled'].includes(status),f.tracking_number,now(), id, existing.status, who.admin, accountingOnly, customerOnly).first();
    if (!row) return json({ ok: false, error: customerOnlyEdit(body) && !who.admin ? 'This order has already shipped, so the customer details can no longer be changed. Need help? Send us a message.' : 'This order is already being processed. Need a change? Send us a message.' }, 409);
    const actor = actorOf(who);
    if (row.status !== existing.status) await logEvent(DB, id, existing.client_id, 'status', actor, row.status);
    if (row.tracking_number !== existing.tracking_number && row.tracking_number) await logEvent(DB, id, existing.client_id, 'tracking', actor, row.tracking_number);
    if (who.admin && body.courier !== undefined) { const c = text(body.courier, 60) || null; await DB.prepare('UPDATE client_orders SET courier=? WHERE id=?').bind(c, id).run(); row.courier = c; }
    // A tracking number with no courier: the courier from its format (19 Nov 2026, as in the supplier portal).
    if (who.admin && row.tracking_number && !row.courier) { const g = await guessCourier(DB, row.tracking_number); if (g) { await DB.prepare('UPDATE client_orders SET courier=? WHERE id=?').bind(g, id).run(); row.courier = g; } }
    // Tax number / gift message: saved with the same rights as the rest of this edit (the update above passed).
    if (body.taxNumber !== undefined || body.giftMessage !== undefined) {
      const tax = body.taxNumber !== undefined ? f.tax_number : existing.tax_number, gift = body.giftMessage !== undefined ? f.gift_message : existing.gift_message;
      if ((tax || null) !== (existing.tax_number || null) || (gift || null) !== (existing.gift_message || null)) {
        await DB.prepare('UPDATE client_orders SET tax_number=?, gift_message=? WHERE id=?').bind(tax, gift, id).run(); row.tax_number = tax; row.gift_message = gift;
        // one activity line per save: only here when nothing else on the order changed
        if (!EDIT_FIELDS.some(k => String(row[k] ?? '') !== String(existing[k] ?? ''))) await logEvent(DB, id, existing.client_id, 'edited', actorOf(who), 'customer');
      }
    }
    // Order lines: saved with the order; an edit of the link / quantity / variation without lines (admin form) drops them,
    // the variation text keeps what they said.
    if (lines.items || body.quantity !== undefined || body.variant !== undefined || body.etsyUrl !== undefined) { await saveItems(DB, id, lines.items); row.items = lines.items ? JSON.stringify(lines.items) : null; }
    // Photo per line: the form says which line each photo now belongs to (lines can be added or removed in an edit).
    if (Array.isArray(body.photoLines)) for (const pl of body.photoLines.slice(0, MAX_PHOTOS_PER_ORDER)) {
      if (Number.isSafeInteger(Number(pl?.id))) await DB.prepare('UPDATE order_photos SET item_index=? WHERE id=? AND order_id=?').bind(lineOf(pl.item), Number(pl.id), id).run();
    }
    const fee = await saveEtsyFee(DB, id, body); if (fee !== undefined) row.etsy_fee = fee;
    const earnedNow = await saveEtsyEarned(DB, id, body); if (earnedNow !== undefined) row.etsy_earned = earnedNow;
    const compNow = await saveCompetitorPrice(DB, id, body); if (compNow !== undefined) row.competitor_price = compNow;
    const changed = EDIT_FIELDS.filter(k => String(row[k] ?? '') !== String(existing[k] ?? ''));
    if (changed.length && !accountingOnly) await logEvent(DB, id, existing.client_id, 'edited', actor, changed.every(k => CUSTOMER_COLUMNS.includes(k)) ? 'customer' : '');
    const sheetSync = syncPortalOrderToGoogleSheet(DB, env, id).catch(error => console.error('Google Sheets order update failed', error));
    if (waitUntil) waitUntil(sheetSync); else await sheetSync;
    const [out] = await withPhotos(DB, [orderOut(row)]);
    return json({ ok: true, order: who.admin ? out : clientOrder(out) });
  }

  // ----- product photos on an order -----
  const photoAdd = /^\/orders\/(\d+)\/photos$/.exec(path);
  const photoOne = /^\/orders\/(\d+)\/photos\/(\d+)(\/delete)?$/.exec(path);
  if (photoAdd || photoOne) {
    const id = Number((photoAdd || photoOne)[1]);
    const order = await DB.prepare('SELECT id, client_id, status, created_at, edit_locked, items FROM client_orders WHERE id = ?').bind(id).first();
    if (!order || (!who.admin && order.client_id !== who.clientId)) return json({ ok: false, error: 'Not found' }, 404);
    const actor = actorOf(who);
    // A missing variation photo may still be added on any order except a cancelled one (Erwin, 1-2 Nov 2026: the
    // supplier needs a photo per variation); the rest of the order stays locked after the edit window.
    const lineFill = photoAdd && method === 'POST' && !who.admin && !canEditOrder(order) && order.status !== 'cancelled' && (itemsOut(order.items)?.length || 0) > 1;
    if (method === 'POST' && !who.admin && !canEditOrder(order) && !lineFill) return json({ ok: false, error: 'This order is already being processed. Need a change? Send us a message.' }, 409);
    if (photoAdd && method === 'POST') {
      if (!who.admin && order.status === 'cancelled') return json({ ok: false, error: 'This order was cancelled.' }, 409);
      const count = Number((await DB.prepare('SELECT COUNT(*) AS n FROM order_photos WHERE order_id = ?').bind(id).first()).n);
      if (count >= MAX_PHOTOS_PER_ORDER) return json({ ok: false, error: `Up to ${MAX_PHOTOS_PER_ORDER} photos per order` }, 400);
      let photo; try { photo = photoInput(await readBody(request)); } catch (e) { return json({ ok: false, error: e.message }, 400); }
      if (lineFill) {
        const lines = itemsOut(order.items)?.length || 0;
        if (!photo.item || photo.item > lines) return json({ ok: false, error: 'This order is already being processed. Need a change? Send us a message.' }, 409);
        if (await DB.prepare('SELECT id FROM order_photos WHERE order_id = ? AND item_index = ?').bind(id, photo.item).first()) return json({ ok: false, error: 'This variation already has a photo. Need to change it? Send us a message.' }, 409);
      }
      const out = await insertPhoto(DB, id, order.client_id, photo, actor);
      await logEvent(DB, id, order.client_id, 'photo', actor, 'added');
      await DB.prepare("UPDATE client_orders SET sheet_sync_status='waiting' WHERE id=?").bind(id).run();
      const sync = syncPortalOrderToGoogleSheet(DB,env,id).catch(error=>console.error('Photo sheet sync failed',error));
      if(waitUntil)waitUntil(sync);else await sync;
      return json({ ok: true, photo: out });
    }
    if (photoOne && photoOne[3] && method === 'POST') {
      const pid = Number(photoOne[2]);
      const photo = await DB.prepare('SELECT id FROM order_photos WHERE id = ? AND order_id = ?').bind(pid, id).first();
      if (!photo) return json({ ok: false, error: 'Not found' }, 404);
      if (!who.admin) {
        if (['shipped', 'delivered', 'cancelled'].includes(order.status)) return json({ ok: false, error: 'This order is already being handled. Message us if a photo needs to change.' }, 409);
        const count = Number((await DB.prepare('SELECT COUNT(*) AS n FROM order_photos WHERE order_id = ?').bind(id).first()).n);
        if (count <= 1) return json({ ok: false, error: 'An order needs at least one photo. Add the new one first, then remove this one.' }, 409);
      }
      await DB.prepare('DELETE FROM order_photos WHERE id = ? AND order_id = ?').bind(pid, id).run();
      await logEvent(DB, id, order.client_id, 'photo', actor, 'removed');
      await DB.prepare("UPDATE client_orders SET sheet_sync_status='waiting' WHERE id=?").bind(id).run();
      const sync = syncPortalOrderToGoogleSheet(DB,env,id).catch(error=>console.error('Photo sheet sync failed',error));
      if(waitUntil)waitUntil(sync);else await sync;
      return json({ ok: true });
    }
    if (photoOne && !photoOne[3] && method === 'GET') {
      const row = await DB.prepare('SELECT mime, data, blob_path, thumb_mime, thumb, thumb_blob_path FROM order_photos WHERE id = ? AND order_id = ?').bind(Number(photoOne[2]), id).first();
      const image = row && await photoBytes(env, row, url.searchParams.get('size') === 'thumb');
      if (!image?.bytes) return new Response('Not found', { status: 404 });
      return new Response(image.bytes, { headers: {
        'content-type': image.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'content-disposition': 'inline',
      } });
    }
    return json({ ok: false, error: 'Method not allowed' }, 405);
  }

  // ----- admin-only routes -----
  if (!who.admin) return json({ ok: false, error: 'Forbidden' }, 403);
  { const r = await routeSupplierAdmin(request, path, ctx, { adminName: who.name || who.username || 'admin' }); if (r) return r; }
  if (path.startsWith('/admin/supplier-reminders')) { const r = await routeAdminSupplierReminders(request, path, ctx, who); if (r) return r; }
  // Pay reminders (4 Dec 2026): admins see who sent which reminder and send one (optional note) from the client panel.
  // Website contact form messages (server/leads.mjs, 11 Dec 2026).
  if (path === '/admin/leads' && method === 'GET') return json({ ok: true, leads: await listLeads(DB) });
  const leadMark = /^\/admin\/leads\/(\d+)$/.exec(path);
  if (leadMark && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const a = who.adminId ? await DB.prepare('SELECT display_name, username FROM users WHERE id = ?').bind(who.adminId).first() : null;
    const lead = await markLead(DB, leadMark[1], body.handled !== false, a?.display_name || a?.username || 'Admin');
    return lead ? json({ ok: true, lead }) : json({ ok: false, error: 'Not found' }, 404);
  }
  if (path === '/admin/pay-reminders' && method === 'GET') return json({ ok: true, reminders: await remindersFor(DB, Number(url.searchParams.get('clientId'))) });
  if (path === '/admin/pay-reminders' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const a = who.adminId ? await DB.prepare('SELECT display_name, username FROM users WHERE id = ?').bind(who.adminId).first() : null;
    return sendReminder(DB, { clientId: Number(body.clientId), role: 'admin', senderId: who.adminId || null, senderName: a?.display_name || a?.username || 'Admin', note: body.note });
  }
  // Receipts made in the supplier portal: preview, approve (sent to the client) or send back.
  if (path.startsWith('/admin/receipts')) {
    const a = who.adminId ? await DB.prepare('SELECT display_name FROM users WHERE id = ?').bind(who.adminId).first() : null;
    const r = await routeReceiptsAdmin(request, path, ctx, { adminName: a?.display_name || 'Direct Line' }); if (r) return r;
  }
  // Smart shipping calculator: Options, presets, order check (admins only). server/shipping.mjs
  if (path.startsWith('/admin/shipping/') || path === '/admin/shipping') {
    const a = who.adminId ? await DB.prepare('SELECT display_name FROM users WHERE id = ?').bind(who.adminId).first() : null;
    const r = await routeShipping(request, path, ctx, { admin: true, by: a?.display_name || 'Admin' }); if (r) return r;
  }
  // Custom shipping destinations (admins only; never sent to clients).
  if (path === '/admin/shipping-rates' && method === 'POST') {
    const b = await readBody(request), v = customRateError(b);
    if (typeof v === 'string') return json({ ok: false, error: v }, 400);
    const all = await customShippingRates(DB); all[v.code] = v.rate;
    await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(CUSTOM_RATES_KEY, JSON.stringify(all)).run();
    return json({ ok: true, rates: await shippingRatesForAdmin(DB) });
  }
  if (path === '/admin/shipping-rates/remove' && method === 'POST') {
    const code = String((await readBody(request)).country || '').toUpperCase(), all = await customShippingRates(DB);
    if (!all[code]) return json({ ok: false, error: 'No custom rate for this country.' }, 404);
    delete all[code];
    await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(CUSTOM_RATES_KEY, JSON.stringify(all)).run();
    return json({ ok: true, rates: await shippingRatesForAdmin(DB) });
  }
  // Name and details printed at the top of every receipt (Fees & settings > Supplier).
  if (path === '/admin/receipt-issuer' && method === 'GET') { const v = async k => (await DB.prepare('SELECT value FROM portal_settings WHERE key = ?').bind(k).first())?.value || ''; return json({ ok: true, name: await v(ISSUER), details: await v(ISSUER_DETAILS) }); }
  if (path === '/admin/receipt-issuer' && method === 'POST') {
    const b = await readBody(request), name = String(b.name || '').trim().slice(0, 120), details = String(b.details || '').trim().slice(0, 400);
    for (const [k, v] of [[ISSUER, name], [ISSUER_DETAILS, details]]) await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(k, v).run();
    return json({ ok: true, name, details });
  }

  if (path === '/admin/terms' && method === 'POST') {
    try { return json({ ok: true, policy: await publishTerms(DB,await readBody(request)) }); }
    catch (e) { return json({ ok: false, error: e.message }, 400); }
  }
  if (path === '/admin/transfers' && method === 'GET') return json({ ok:true, transfers:await transfers(DB,Number(url.searchParams.get('clientId') || 0)) });
  const removeMatch=/^\/admin\/transfers\/(\d+)\/remove$/.exec(path);
  if (removeMatch && method === 'POST') return await removeTransfer(DB,Number(removeMatch[1])) ? json({ok:true}) : json({ok:false,error:'This confirmation already has a payment, or it is gone.'},400);
  const recordMatch=/^\/admin\/transfers\/(\d+)\/record$/.exec(path);
  if (recordMatch && method === 'POST') {
    try {
      const transfer=await recordTransfer(DB,Number(recordMatch[1]),(await readBody(request))||{});
      if (transfer) await markPaidDirty(DB, env);
      return transfer ? json({ok:true,transfer}) : json({ok:false,error:'Not found'},404);
    } catch (e) { return json({ ok:false, error:e.message }, 400); }
  }
  const restorePayment=/^\/admin\/payments\/(\d+)\/restore$/.exec(path);
  if (restorePayment && method === 'POST') {
    const p=await DB.prepare('SELECT id, client_id, archived FROM client_payments WHERE id=?').bind(Number(restorePayment[1])).first();
    if (!p) return json({ ok:false, error:'Payment not found' }, 404);
    // Orders paid by another payment while this one was archived are taken off it (checked while still archived).
    const dropped=p.archived ? await dropTakenOrders(DB,Number(p.id),Number(p.client_id)) : 0;
    await DB.prepare('UPDATE client_payments SET archived=FALSE WHERE id=?').bind(Number(p.id)).run();
    await markPaidDirty(DB, env);
    return json({ok:true,dropped});
  }
  // ----- file storage + backups (admin Settings → Storage & backups) -----
  // ----- supplier Work Queue in the Google Sheet (admin Settings → Supplier sheet) -----
  if (path === '/admin/supplier-sheet' && method === 'GET') return json({ ok: true, ...(await supplierSheetStatus(DB, env)) });
  if (path === '/admin/supplier-sheet/setup' && method === 'POST') {
    try { return json(await setupSupplierWorkQueue(DB, env)); } catch (e) { console.error('Supplier sheet setup failed', e); return json({ ok: false, error: 'Setup failed: ' + e.message }, 500); }
  }
  if (path === '/admin/supplier-sheet/check' && method === 'POST') return json(await pollSupplierSheet(DB, env, { waitUntil }));
  // Supplier portal phase 3b: owners switch the supplier to the portal only (the sheet becomes a backup) and back.
  if (path === '/admin/supplier-sheet/portal-only' && method === 'POST') {
    if (!await isOwner(DB, who)) return json({ ok: false, error: 'Only the owners (Erwin, Shahar, Daniel) can change this.' }, 403);
    const on = (await request.json().catch(() => ({}))).on === true;
    await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(PORTAL_ONLY, on ? '1' : '0').run();
    // Lock / unlock the sheet right away (17 Nov 2026); if Google is slow or down, the minute check does it.
    let lock = null; try { lock = await applySheetLock(DB, env); } catch (e) { lock = 'later: ' + (e?.message || e); }
    return json({ ok: true, portalOnly: on, lock });
  }
  // One-time repair of 9 orders after the 29 Oct 2026 sheet switch (see repair-2026-10-29.mjs).
  if (path === '/admin/repair/2026-10-29' && method === 'POST') return json(await repairSwitchOrders(DB));
  if (path === '/admin/storage' && method === 'GET') {
    let backups = [], backupError = null;
    try { backups = await listBackups(env); } catch (e) { backupError = 'Could not list backups'; console.error('List backups failed', e); }
    return json({ ok: true, storage: await fileStorageStatus(DB, env), backups, backupError });
  }
  if (path === '/admin/storage/sync' && method === 'POST') return json(await syncFileStorage(DB, env));
  if (path === '/admin/backups/run' && method === 'POST') {
    try { return json(await runBackup(DB, env)); } catch (e) { console.error('Backup failed', e); return json({ ok: false, error: 'Backup failed: ' + e.message }, 500); }
  }
  const backupFile = /^\/admin\/backups\/([\w.-]+)$/.exec(path);
  if (backupFile && method === 'GET') return downloadBackup(env, backupFile[1]);
  if (path === '/admin/overview' && method === 'GET') {
    const pendingSync = retryPendingGoogleSheetOrders(DB, env).catch(error => console.error('Google Sheets pending-order retry failed', error));
    if (waitUntil) waitUntil(pendingSync);
    const settings = await getSettings(DB);
    const termsPolicy = await currentTerms(DB);
    const termsRows = (await DB.prepare('SELECT DISTINCT ON (client_id) client_id,version,accepted_at FROM client_terms_acceptances ORDER BY client_id,version DESC').all()).results || [];
    const acceptedTerms = new Map(termsRows.map(r => [r.client_id, { version: Number(r.version), acceptedAt: Number(r.accepted_at) }]));
    const users = (await DB.prepare('SELECT id, username, role, display_name, position, owner, commission_per_order, supplier_share_per_order, active, archived, created_at, trial_start, trial_end, sub_status, sub_last_payment, last_login, password_reset_required FROM users ORDER BY role, display_name').all()).results || [];
    const pendingTransfers = new Map(((await DB.prepare("SELECT f.client_id,COUNT(*) AS n FROM portal_files f LEFT JOIN client_payments p ON p.confirmation_id=f.id WHERE f.kind='confirmation' AND NOT f.archived AND p.id IS NULL GROUP BY f.client_id").all()).results || []).map(r=>[r.client_id,Number(r.n)]));
    const clients = [];
    const archived = [];
    for (const u of users.filter(u => u.role === 'client' && u.archived)) archived.push({ id: u.id, username: u.username, name: u.display_name, orders: Number((await DB.prepare('SELECT COUNT(*) AS n FROM client_orders WHERE client_id = ?').bind(u.id).first()).n) });
    for (const u of users.filter(u => u.role === 'client' && !u.archived)) clients.push({ id: u.id, username: u.username, name: u.display_name, active: u.active, pendingTransfers: pendingTransfers.get(u.id) || 0, termsAccepted: acceptedTerms.get(u.id) || null, termsRequired: acceptedTerms.get(u.id)?.version !== termsPolicy.version, lastLogin: u.last_login == null ? null : Number(u.last_login), passwordResetRequired: !!u.password_reset_required, commissionPerOrder: u.commission_per_order, supplierSharePerOrder: u.supplier_share_per_order, subscription: subscriptionOut(u, settings), ...(await clientSummary(DB, u.id, settings)) });
    const keys = ['billed', 'paid', 'outstanding', 'commission', 'supplierShare', 'keptFees', 'ourShare'];
    const totals = clients.reduce((t, c) => { t.orders += c.orders; for (const k of keys) t[k] = round2(t[k] + c[k]); return t; },
      { orders: 0, ...Object.fromEntries(keys.map(k => [k, 0])) });
    const admins = users.filter(u => u.role === 'admin' && !u.archived).map(u => ({ id: u.id, username: u.username, name: u.display_name, position: u.position || '', role: 'admin', owner: !!u.owner, active: u.active }));
    const me = { id: who.adminId || null, owner: await isOwner(DB, who) };
    const suppliers = users.filter(u => u.role === 'supplier').map(u => ({ id: u.id, username: u.username, name: u.display_name, position: u.position || '', role: 'supplier', active: u.active, archived: !!u.archived, lastLogin: u.last_login == null ? null : Number(u.last_login) }));
    // All clients together for the Overview: cancelled-order money and money per month (Erwin, 27 Oct 2026).
    const cancelled = await cancelledTotals(DB, clients), months = await moneyMonths(DB);
    // Supplier receipts waiting for an admin (bell to-do, 7 Dec 2026).
    const receipts = (((await DB.prepare("SELECT r.id, r.client_id, u.display_name FROM supplier_receipts r JOIN users u ON u.id = r.client_id WHERE r.status = 'submitted' AND NOT r.archived ORDER BY r.id").all()).results) || []).map(r => ({ id: Number(r.id), clientId: Number(r.client_id), client: r.display_name, status: 'submitted' }));
    return json({ ok: true, settings, termsPolicy, totals, clients, admins, suppliers, me, archived, cancelled, months, receipts, ...await newLeadInfo(DB), rates: await shippingRatesForAdmin(DB), shipping: await shippingCatalog(DB, { admin: true }), googleSheets: { configured: googleSheetsConfigured(env) } });
  }
  // ----- Daniel's stores (dashboard store list) -----
  if (path === '/admin/stores' && method === 'GET') {
    const rows = (await DB.prepare('SELECT * FROM dashboard_stores ORDER BY created_at, key').all()).results || [];
    return json({ ok: true, stores: rows.map(storeOut) });
  }
  if (path === '/admin/stores' && method === 'POST') {
    let f; try { f = storeFields(await readBody(request), true); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    const key = 's' + now().toString(36) + Math.random().toString(36).slice(2, 6);
    const row = await DB.prepare('INSERT INTO dashboard_stores (key, name, platform, url, builtin, hidden, created_at, updated_at) VALUES (?,?,?,?,FALSE,FALSE,?,?) RETURNING *')
      .bind(key, f.name, f.platform, f.url, now(), now()).first();
    return json({ ok: true, store: storeOut(row) });
  }
  const storeUpd = /^\/admin\/stores\/([a-z0-9]{2,24})$/.exec(path);
  if (storeUpd && method === 'POST') {
    const key = storeUpd[1], body = await readBody(request), builtin = BUILTIN_STORES.includes(key);
    const existing = await DB.prepare('SELECT * FROM dashboard_stores WHERE key = ?').bind(key).first();
    if (!existing && !builtin) return json({ ok: false, error: 'Not found' }, 404);
    let f; try { f = storeFields({ ...(existing ? storeOut(existing) : {}), ...body }, !builtin); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    const hidden = body.hidden !== undefined ? Boolean(body.hidden) : Boolean(existing?.hidden);
    const row = await DB.prepare('INSERT INTO dashboard_stores (key, name, platform, url, builtin, hidden, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name, platform=excluded.platform, url=excluded.url, hidden=excluded.hidden, updated_at=excluded.updated_at RETURNING *')
      .bind(key, f.name, f.platform, f.url, builtin, hidden, now(), now()).first();
    return json({ ok: true, store: storeOut(row) });
  }
  if (path === '/admin/google-sheets/retry' && method === 'POST') {
    return json({ ok: true, ...(await retryPendingGoogleSheetOrders(DB, env)) });
  }
  // Admin seen state (shared by all devices of the same admin login). POST { at?, ids? } merges: the later read_at wins, ids are added.
  if (path === '/admin/read-state' && (method === 'GET' || method === 'POST')) {
    const me = Number(who.adminId || 0), row = await DB.prepare('SELECT read_at, ids FROM admin_read_state WHERE admin_id = ?').bind(me).first();
    let at = row ? Number(row.read_at) : 0, ids = []; try { ids = row ? JSON.parse(row.ids) : []; } catch (e) { ids = []; }
    if (method === 'POST') {
      const body = await readBody(request), t = Number(body?.at);
      if (Number.isFinite(t) && t > 0 && t <= Date.now() + 60000) at = Math.max(at, t);
      if (!at) at = Date.now();
      const add = (Array.isArray(body?.ids) ? body.ids : []).map(String).filter(x => /^ev-\d{1,12}$/.test(x));
      const have = new Set(ids); for (const x of add) if (!have.has(x)) { have.add(x); ids.push(x); }
      ids = ids.slice(-3000);
      await DB.prepare('INSERT INTO admin_read_state (admin_id, read_at, ids, updated_at) VALUES (?,?,?,?) ON CONFLICT(admin_id) DO UPDATE SET read_at=excluded.read_at, ids=excluded.ids, updated_at=excluded.updated_at')
        .bind(me, at, JSON.stringify(ids), now()).run();
    }
    return json({ ok: true, at: at || null, ids });
  }
  // Admin bell (2 Nov 2026: "very difficult to re-track old notifications"): ?before=&beforeId= (the oldest one shown) loads
  // older pages, ?q= searches
  // every notification ever (order number, client, text), ?limit= up to 200.
  if (path === '/admin/notifications' && method === 'GET') {
    const before = Number(url.searchParams.get('before') || 0) || null, beforeId = Number(url.searchParams.get('beforeId') || 0) || null, q = String(url.searchParams.get('q') || '').trim().slice(0, 80);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 60) || 60)), like = '%' + q + '%';
    const rows = (await DB.prepare(`SELECT e.*, o.order_ref, o.status, u.display_name AS client_name FROM order_events e JOIN client_orders o ON o.id = e.order_id JOIN users u ON u.id = e.client_id WHERE ${ADMIN_FEED} AND NOT u.archived AND NOT o.archived ${before ? (beforeId ? 'AND (e.created_at < ? OR e.created_at = ? AND e.id < ?)' : 'AND e.created_at < ?') : ''} ${q ? "AND (o.order_ref ILIKE ? OR u.display_name ILIKE ? OR e.detail ILIKE ? OR CAST(o.id AS TEXT) = ?)" : ''} ORDER BY e.created_at DESC, e.id DESC LIMIT ?`)
      .bind(...ADMIN_FEED_ARGS, ...(before ? (beforeId ? [before, before, beforeId] : [before]) : []), ...(q ? [like, like, like, q.replace(/^#/, '')] : []), limit + 1).all()).results || [];
    const all = [...rows.map(eventOut), ...await productEvents(DB, null, 'client', { before: before && beforeId ? before + 1 : before, q, limit: limit + 1 })].sort((a, b) => b.createdAt - a.createdAt);
    return json({ ok: true, items: all.slice(0, limit), hasMore: all.length > limit, now: now() });
  }
  const archiveOrder = /^\/admin\/orders\/(\d+)\/archive$/.exec(path);
  if (archiveOrder && method === 'POST') {
    const body = await readBody(request), id = Number(archiveOrder[1]);
    if (typeof body?.archived !== 'boolean') return json({ok:false,error:'Choose archive or restore.'},400);
    const old = await DB.prepare('SELECT * FROM client_orders WHERE id=?').bind(id).first();
    if (!old) return json({ok:false,error:'Not found'},404);
    if (!!old.archived !== body.archived) {
      const row = await DB.prepare("UPDATE client_orders SET archived=?,archived_at=?,updated_at=?,sheet_sync_status='waiting' WHERE id=? AND archived<>? RETURNING *").bind(body.archived,body.archived ? now() : null,now(),id,body.archived).first();
      if (row) await logEvent(DB,id,row.client_id,body.archived ? 'archived' : 'restored','admin');
    }
    const sync = syncPortalOrderToGoogleSheet(DB,env,id).catch(error=>console.error('Archived order sheet sync failed',error));
    if (waitUntil) waitUntil(sync); else await sync;
    return json({ok:true,archived:body.archived});
  }
  if (path === '/admin/orders' && method === 'GET') {
    const clientId = Number(url.searchParams.get('clientId') || 0), archived = url.searchParams.get('archived') === '1';
    const rows = (await DB.prepare(`SELECT * FROM client_orders WHERE archived=? ${clientId ? 'AND client_id=?' : 'AND client_id NOT IN (SELECT id FROM users WHERE archived)'} ORDER BY created_at DESC, id DESC`).bind(archived,...(clientId ? [clientId] : [])).all()).results;
    return json({ ok: true, orders: await withUpdates(DB, await withRevisions(DB, await withCreditPaid(DB, await withPaid(DB, await withPhotos(DB, await withMessages(DB, (rows || []).map(orderOut), true)), clientId || null, { cost: true })), 'order')) });
  }
  if(path==='/admin/client-stores'&&method==='GET'){const clientId=url.searchParams.has('clientId')?Number(url.searchParams.get('clientId')):null;return json({ok:true,stores:await clientStores(DB,clientId)});}
  const adminStore=/^\/admin\/client-stores(?:\/(\d+))?$/.exec(path);if(adminStore&&method==='POST'){const body=await readBody(request);try{const store=await saveStore(DB,Number(body.clientId),adminStore[1]?Number(adminStore[1]):null,body);return store?json({ok:true,store}):json({ok:false,error:'Not found'},404);}catch(e){return json({ok:false,error:e.message},400);}}
  if(path==='/admin/claims'&&method==='GET')return json({ok:true,claims:await claims(DB)});
  const claimDecision=/^\/admin\/claims\/(\d+)$/.exec(path);if(claimDecision&&method==='POST'){try{const claim=await decideClaim(DB,Number(claimDecision[1]),await readBody(request));if(claim.reshipmentOrderId){const sync=syncPortalOrderToGoogleSheet(DB,env,claim.reshipmentOrderId).catch(()=>{});if(waitUntil)waitUntil(sync);}return json({ok:true,claim});}catch(e){return json({ok:false,error:e.message},409);}}
  const trackingUpdate=/^\/admin\/orders\/(\d+)\/tracking-update$/.exec(path);if(trackingUpdate&&method==='POST'){const order=await DB.prepare('UPDATE client_orders SET last_tracking_update_at=?,updated_at=? WHERE id=? AND NOT archived RETURNING *').bind(now(),now(),Number(trackingUpdate[1])).first();if(!order)return json({ok:false,error:'Not found'},404);await logEvent(DB,order.id,order.client_id,'tracking_update','admin');return json({ok:true,order:orderOut(order)});}
  if(path==='/admin/products'&&method==='GET')return json({ok:true,products:await withRevisions(DB,await products(DB),'product')});
  // Saved prices of one client (admin → client → Saved prices).
  // A client's activity: when they last signed in / used the portal, what they did, and what admins did logged in as them.
  const activity = /^\/admin\/clients\/(\d+)\/activity$/.exec(path);
  if (activity && method === 'GET') {
    const cid = Number(activity[1]);
    const u = await DB.prepare("SELECT id, last_login, last_seen_at FROM users WHERE id = ? AND role = 'client'").bind(cid).first();
    if (!u) return json({ ok: false, error: 'Not found' }, 404);
    const events = (await DB.prepare("SELECT e.*, o.order_ref FROM order_events e JOIN client_orders o ON o.id = e.order_id WHERE e.client_id = ? AND e.actor = 'client' ORDER BY e.created_at DESC, e.id DESC LIMIT 30").bind(cid).all()).results || [];
    const acted = (await DB.prepare('SELECT method, path, status, created_at FROM admin_impersonation_log WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT ?').bind(cid, ACTING_LOG_LIMIT).all()).results || [];
    return json({ ok: true, lastLogin: u.last_login == null ? null : Number(u.last_login), lastSeen: u.last_seen_at == null ? null : Number(u.last_seen_at),
      events: [...events.map(e => ({ ...eventOut(e), orderRef: e.order_ref })), ...await productEvents(DB, cid, 'client')].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30),
      adminActions: acted.map(a => ({ method: a.method, path: a.path, ok: Number(a.status) < 400, createdAt: Number(a.created_at) })) });
  }
  if (path === '/admin/saved-prices' && method === 'GET') { const cid = Number(url.searchParams.get('clientId')); if (!(cid > 0)) return json({ ok: false, error: 'Choose a client' }, 400); return json({ ok: true, prices: await savedPricesFor(DB, cid) }); }
  const spForget = /^\/admin\/saved-prices\/(\d+)\/forget$/.exec(path);
  if (spForget && method === 'POST') return (await forgetSavedPrice(DB, Number(spForget[1]))) ? json({ ok: true }) : json({ ok: false, error: 'Not found' }, 404);
  const productQuote=/^\/admin\/products\/(\d+)$/.exec(path);if(productQuote&&method==='POST'){try{const product=await quoteProduct(DB,Number(productQuote[1]),await readBody(request));if(!product)return json({ok:false,error:'Not found'},404);await productRequoted(DB,product.id);const qs=syncQuoteRow(DB,env,product.id).catch(e=>console.error('Product Quotes row failed',e));if(waitUntil)waitUntil(qs);else await qs;return json({ok:true,product});}catch(e){return json({ok:false,error:e.message},400);}}
  if (path==='/admin/invoices' && method==='GET') return json({ok:true,invoices:await invoices(DB,Number(url.searchParams.get('clientId')))});
  // Remove a receipt sent by mistake: archived (kept in the database), the client no longer sees it.
  const receiptArchive = /^\/admin\/invoices\/(\d+)\/archive$/.exec(path);
  if (receiptArchive && method === 'POST') {
    await DB.prepare("UPDATE portal_files SET archived=TRUE WHERE id=? AND kind='invoice'").bind(Number(receiptArchive[1])).run();
    return json({ ok: true });
  }
  if (path==='/admin/invoices' && method==='POST') {try{return json({ok:true,invoice:await saveInvoice(DB,await readBody(request))});}catch(e){return json({ok:false,error:e.message},400);}}
  // Hide (or show again) one order history entry for the client: notifications and the order timeline (13 Nov 2026).
  const eventHide = /^\/admin\/order-events\/(\d+)\/client-hidden$/.exec(path);
  if (eventHide && method === 'POST') {
    const body = await readBody(request);
    const row = await DB.prepare('UPDATE order_events SET client_hidden = ? WHERE id = ? RETURNING id, order_id, kind, client_hidden').bind(body.hidden !== false, Number(eventHide[1])).first();
    if (!row) return json({ ok: false, error: 'Not found' }, 404);
    return json({ ok: true, id: Number(row.id), orderId: Number(row.order_id), kind: row.kind, clientHidden: !!row.client_hidden });
  }
  // Search from anywhere in admin (QA item 17): payments by amount, method or note, newest first, 6 at most.
  if (path === '/admin/search-payments' && method === 'GET') {
    if (!who.admin) return json({ ok: false, error: 'Not found' }, 404);
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
    if (!q) return json({ ok: true, payments: [] });
    const n = Number(q.replace(/[$,\s]/g, '')), like = '%' + q.replace(/[%_\\]/g, m => '\\' + m) + '%';
    const rows = (await DB.prepare("SELECT id, client_id, amount, method, note, paid_at FROM client_payments WHERE NOT COALESCE(archived, FALSE) AND (LOWER(COALESCE(note, '')) LIKE ? OR LOWER(COALESCE(method, '')) LIKE ? OR (? AND ABS(amount - ?) < 0.005)) ORDER BY paid_at DESC, id DESC LIMIT 6")
      .bind(like, like, Number.isFinite(n) && n > 0, Number.isFinite(n) ? n : 0).all()).results || [];
    return json({ ok: true, payments: rows.map(r => ({ id: r.id, clientId: r.client_id, amount: Number(r.amount), method: r.method, note: r.note, paidAt: Number(r.paid_at) })) });
  }
  if (path === '/admin/payments' && method === 'GET') {
    const clientId = Number(url.searchParams.get('clientId') || 0);
    const rows = (await DB.prepare('SELECT * FROM client_payments WHERE client_id = ? ORDER BY paid_at DESC, id DESC').bind(clientId).all()).results || [];
    const linked = await paymentOrderIds(DB, clientId);
    return json({ ok: true, cancelled: await cancelledSummary(DB, clientId), payments: rows.map(r => ({ id: r.id, clientId: r.client_id, amount: Number(r.amount), method: r.method, note: r.note, paidAt: Number(r.paid_at), archived: !!r.archived, confirmationId: r.confirmation_id == null ? null : Number(r.confirmation_id), orderIds: linked.get(Number(r.id)) || [] })),adjustments:await balanceAdjustments(DB,clientId),billing:await getBilling(DB,clientId) });
  }
  const billingMatch = /^\/admin\/billing\/(\d+)$/.exec(path);
  if (billingMatch && method === 'POST') {
    const client = await DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'client'").bind(Number(billingMatch[1])).first();
    if (!client) return json({ ok: false, error: 'Unknown client' }, 400);
    try { return json({ ok: true, billing: await saveBilling(DB, Number(client.id), await readBody(request), 'admin') }); }
    catch (e) { return json({ ok: false, error: e.message }, 400); }
  }
  // Refunds: money sent back to a client (credit from cancelled orders). Archived, never deleted (Erwin, 27 Oct 2026).
  if (path === '/admin/refunds' && method === 'POST') {
    const body = await readBody(request);
    try { const id = await addRefund(DB, body); return json({ ok: true, id, cancelled: await cancelledSummary(DB, Number(body.clientId)) }); }
    catch (e) { return json({ ok: false, error: e.message }, e.status || 400); }
  }
  const refundArchive = /^\/admin\/refunds\/(\d+)\/archive$/.exec(path);
  if (refundArchive && method === 'POST') {
    const row = await DB.prepare('UPDATE client_refunds SET archived = TRUE WHERE id = ? RETURNING client_id').bind(Number(refundArchive[1])).first();
    if (!row) return json({ ok: false, error: 'Refund not found' }, 404);
    return json({ ok: true, cancelled: await cancelledSummary(DB, Number(row.client_id)) });
  }
  if (path === '/admin/payments' && method === 'POST') {
    const body = await readBody(request);
    const clientId = Number(body.clientId), amount = money(body.amount);
    const client = await DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'client'").bind(clientId).first();
    if (!client) return json({ ok: false, error: 'Unknown client' }, 400);
    if (!(amount > 0) || !isMoney(amount)) return json({ ok: false, error: 'Amount must be more than 0' }, 400);
    const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paidAt || '')) ? Math.floor(new Date(body.paidAt + 'T12:00:00Z').getTime() / 1000) : now();
    // The orders this payment is for (optional), checked before anything is saved.
    let orderIds;
    try { orderIds = orderIdList(body.orderIds) || []; await checkOrders(DB, clientId, orderIds); } catch (e) { return json({ ok: false, error: e.message }, 400); }
    const row = await DB.prepare('INSERT INTO client_payments (client_id, amount, method, note, paid_at, created_at) VALUES (?,?,?,?,?,?) RETURNING id').bind(clientId, amount, text(body.method, 60), text(body.note, 500), Number.isFinite(paidAt) ? paidAt : now(), now()).first();
    if (orderIds.length) { await setPaymentOrders(DB, Number(row.id), clientId, orderIds, { log: false }); await markPaidDirty(DB, env); }
    return json({ ok: true, id: row.id });
  }
  // Edit a recorded payment (amount, date, method, note). The old values are kept in payment_edits.
  const payEdit = /^\/admin\/payments\/(\d+)$/.exec(path);
  if (payEdit && method === 'POST') {
    const id = Number(payEdit[1]), body = await readBody(request);
    const old = await DB.prepare('SELECT * FROM client_payments WHERE id = ?').bind(id).first();
    if (!old) return json({ ok: false, error: 'Payment not found' }, 404);
    const amount = body.amount === undefined ? Number(old.amount) : money(body.amount);
    if (!(amount > 0) || !isMoney(amount)) return json({ ok: false, error: 'Amount must be more than 0' }, 400);
    let paidAt = Number(old.paid_at);
    if (body.paidAt !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.paidAt))) return json({ ok: false, error: 'Date: use a valid date' }, 400);
      paidAt = Math.floor(new Date(body.paidAt + 'T12:00:00Z').getTime() / 1000);
      if (!Number.isFinite(paidAt)) return json({ ok: false, error: 'Date: use a valid date' }, 400);
    }
    const methodText = body.method === undefined ? old.method : text(body.method, 60), note = body.note === undefined ? old.note : text(body.note, 500);
    const day = sec => new Date(Number(sec) * 1000).toISOString().slice(0, 10);
    const changes = [['amount', Number(old.amount), amount], ['date', day(old.paid_at), day(paidAt)], ['method', old.method, methodText], ['note', old.note, note]].filter(([, a, b]) => String(a) !== String(b));
    // The orders this payment is for: checked before anything is saved (orders already on it may stay).
    let orderIds = null;
    try {
      orderIds = orderIdList(body.orderIds);
      if (orderIds) await checkOrders(DB, Number(old.client_id), orderIds, { paymentId: id, keep: (await paymentOrderIds(DB, Number(old.client_id))).get(id) || [] });
    } catch (e) { return json({ ok: false, error: e.message }, 400); }
    const linkChange = orderIds ? await setPaymentOrders(DB, id, Number(old.client_id), orderIds) : { added: 0, removed: 0 };
    if (linkChange.added || linkChange.removed) { changes.push(['orders']); await markPaidDirty(DB, env); }
    if (changes.some(c => c[0] !== 'orders')) {
      await DB.prepare('UPDATE client_payments SET amount=?, method=?, note=?, paid_at=? WHERE id=?').bind(amount, methodText, note, paidAt, id).run();
      for (const [field, a, b] of changes.filter(c => c[0] !== 'orders')) await DB.prepare('INSERT INTO payment_edits (payment_id, field, old_value, new_value, created_at) VALUES (?,?,?,?,?)').bind(id, field, String(a), String(b), now()).run();
    }
    return json({ ok: true, changed: changes.map(c => c[0]) });
  }
  const payDel = /^\/admin\/payments\/(\d+)\/delete$/.exec(path);
  if (payDel && method === 'POST') {
    await DB.prepare('UPDATE client_payments SET archived=TRUE WHERE id = ?').bind(Number(payDel[1])).run();
    await markPaidDirty(DB, env);
    return json({ ok: true });
  }
  if (path === '/admin/users' && method === 'POST') {
    const body = await readBody(request);
    const username = text(body.username, 60), password = String(body.password || ''), userRole = ['admin', 'supplier'].includes(body.role) ? body.role : 'client';
    if (userRole !== 'client' && !await isOwner(DB, who)) return json({ ok: false, error: OWNERS_ONLY }, 403);
    if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) return json({ ok: false, error: 'Username: 3-60 letters, numbers, . _ - @' }, 400);
    if (password.length < 8) return json({ ok: false, error: 'Password must be at least 8 characters' }, 400);
    if (env.ADMIN_USERNAME && username.toLowerCase() === env.ADMIN_USERNAME.toLowerCase()) return json({ ok: false, error: 'Username already taken' }, 409);
    const exists = await DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').bind(username).first();
    if (exists) return json({ ok: false, error: 'Username already taken' }, 409);
    const cpo = money(body.commissionPerOrder);
    if (!isMoney(cpo)) return json({ ok: false, error: 'Invalid commission' }, 400);
    // New clients start their free month today (an admin can change the dates later).
    let trialStart = null, trialEnd = null, subStatus = null;
    if (userRole === 'client') {
      trialStart = body.trialStart ? isoDate(body.trialStart) : todayIso();
      if (!trialStart) return json({ ok: false, error: 'Trial start: use a valid date' }, 400);
      trialEnd = addMonth(trialStart); subStatus = 'trial';
    }
    const row = await DB.prepare('INSERT INTO users (username, password_hash, role, display_name, commission_per_order, active, created_at, trial_start, trial_end, sub_status) VALUES (?,?,?,?,?,TRUE,?,?,?,?) RETURNING id')
      .bind(username, await hashPassword(password), userRole, text(body.name, 120) || username, userRole === 'client' ? cpo : null, now(), trialStart, trialEnd, subStatus).first();
    if (userRole === 'client') {
      await ensureStores(DB,row.id);
      const sheetSync = syncClientToGoogleSheet(DB, env, row.id).catch(error => console.error('Google Sheets client sync failed', error));
      if (waitUntil) waitUntil(sheetSync); else await sheetSync;
    }
    return json({ ok: true, id: row.id });
  }
  const resetMatch = /^\/admin\/users\/(\d+)\/reset-password$/.exec(path);
  if (resetMatch && method === 'POST') {
    const password = randomBytes(18).toString('base64url');
    const changed = await DB.prepare("UPDATE users SET password_hash=?, password_reset_required=TRUE, session_version=session_version+1 WHERE id=? AND role='client' AND NOT archived RETURNING id").bind(await hashPassword(password), Number(resetMatch[1])).first();
    if (!changed) return json({ ok: false, error: 'Unknown client' }, 404);
    return json({ ok: true, temporaryPassword: password });
  }
  const userUpd = /^\/admin\/users\/(\d+)$/.exec(path);
  if (userUpd && method === 'POST') {
    const id = Number(userUpd[1]);
    const u = await DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
    if (!u) return json({ ok: false, error: 'Not found' }, 404);
    const body = await readBody(request);
    // Team logins (admins, suppliers): owners only. Nobody removes, disables, demotes or un-owns themselves (no lock-out).
    if (u.role !== 'client') {
      if (!await isOwner(DB, who)) return json({ ok: false, error: OWNERS_ONLY }, 403);
      const self = who.adminId === Number(u.id);
      if (self && ((body.archived === true) || body.active === false || (body.role !== undefined && body.role !== u.role) || body.owner === false))
        return json({ ok: false, error: 'You can’t remove, disable or demote your own login. Ask another owner.' }, 400);
      if (body.owner !== undefined && u.role !== 'admin' && body.owner) return json({ ok: false, error: 'Only admins can be owners.' }, 400);
    }
    const name = body.name !== undefined ? text(body.name, 120) || u.display_name : u.display_name;
    const active = body.active !== undefined ? Boolean(body.active) : u.active;
    let cpo = u.commission_per_order;
    if (body.commissionPerOrder !== undefined) { cpo = money(body.commissionPerOrder); if (!isMoney(cpo)) return json({ ok: false, error: 'Invalid commission' }, 400); }
    let hash = u.password_hash;
    if (body.password) { if (String(body.password).length < 8) return json({ ok: false, error: 'Password must be at least 8 characters' }, 400); hash = await hashPassword(String(body.password)); }
    const archived = body.archived !== undefined && ['client', 'supplier', 'admin'].includes(u.role) ? Boolean(body.archived) : u.archived;
    // A new username: signs the person in from now on (and is a client's payment reference).
    let username = u.username;
    if (body.username !== undefined && String(body.username).trim() !== u.username) {
      username = text(body.username, 60);
      if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) return json({ ok: false, error: 'Username: 3-60 letters, numbers, . _ - @' }, 400);
      const taken = (env.ADMIN_USERNAME && username.toLowerCase() === env.ADMIN_USERNAME.toLowerCase()) || await DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ?').bind(username, id).first();
      if (taken) return json({ ok: false, error: 'Username already taken' }, 409);
    }
    // Subscription fields (clients only). '' clears a date.
    let trialStart = u.trial_start, trialEnd = u.trial_end, subStatus = u.sub_status, lastPay = u.sub_last_payment;
    if (u.role === 'client') {
      const dateIn = (v, label) => { if (v === '' || v === null) return null; const d = isoDate(String(v)); if (!d) throw new Error(label + ': use a valid date'); return d; };
      try {
        if (body.trialStart !== undefined) trialStart = dateIn(body.trialStart, 'Trial start');
        if (body.trialEnd !== undefined) trialEnd = dateIn(body.trialEnd, 'Trial end');
        else if (body.trialStart !== undefined && trialStart && !trialEnd) trialEnd = addMonth(trialStart);
        if (body.subLastPayment !== undefined) lastPay = dateIn(body.subLastPayment, 'Last payment');
      } catch (e) { return json({ ok: false, error: e.message }, 400); }
      if (body.subStatus !== undefined) { if (!SUB_STATUSES.includes(body.subStatus)) return json({ ok: false, error: 'Unknown subscription status' }, 400); subStatus = body.subStatus; }
      if (trialStart && trialEnd && trialEnd < trialStart) return json({ ok: false, error: 'Trial end must be after the trial start' }, 400);
      if (!subStatus && trialStart) subStatus = 'trial';
    }
    await DB.prepare('UPDATE users SET display_name=?, active=?, commission_per_order=?, password_hash=CASE WHEN ? THEN ? ELSE password_hash END, archived=?, trial_start=?, trial_end=?, sub_status=?, sub_last_payment=?, password_reset_required=CASE WHEN ? THEN ? ELSE password_reset_required END, session_version=session_version+? WHERE id = ?').bind(name, active, cpo, !!body.password, hash, archived, trialStart, trialEnd, subStatus, lastPay, !!body.password, u.role === 'client', body.password ? 1 : 0, id).run();
    if (username !== u.username) await DB.prepare('UPDATE users SET username=? WHERE id=?').bind(username, id).run();
    if (body.position !== undefined) await DB.prepare('UPDATE users SET position=? WHERE id=?').bind(text(body.position, 60), id).run();
    // Change a team login's type (admin <-> supplier); clients can't be changed. Signs the person out at once.
    if (body.role !== undefined && body.role !== u.role) {
      if (!['admin', 'supplier'].includes(u.role) || !['admin', 'supplier'].includes(body.role)) return json({ ok: false, error: 'Only admin and supplier logins can change type.' }, 400);
      await DB.prepare('UPDATE users SET role=?, session_version=session_version+1 WHERE id=?').bind(body.role, id).run();
    }
    if (body.owner !== undefined && u.role === 'admin') await DB.prepare('UPDATE users SET owner=? WHERE id=?').bind(!!body.owner, id).run();
    if (body.role === 'supplier' && u.role === 'admin') await DB.prepare('UPDATE users SET owner=FALSE WHERE id=?').bind(id).run();
    // Removing (archiving) a team login signs it out at once; it is kept, never deleted.
    if (u.role !== 'client' && !u.archived && archived) await DB.prepare('UPDATE users SET session_version=session_version+1, owner=FALSE WHERE id=?').bind(id).run();
    // Disabling a team login signs it out at once.
    if (u.role !== 'client' && u.active && !active) await DB.prepare('UPDATE users SET session_version=session_version+1 WHERE id=?').bind(id).run();
    // Bulk: put this client's fee on existing orders too, by status (Erwin): "new" = only new orders (nothing changes now),
    // "pending", "processing" (In progress), "open" (Pending + In progress) or "all" (every order except cancelled ones).
    let ordersUpdated = 0;
    const applyTo = body.applyFeeToOrders === true ? 'all' : String(body.applyFeeTo || 'new');
    if (!Object.hasOwn(FEE_SCOPES, applyTo)) return json({ ok: false, error: 'Choose which orders get the new fee.' }, 400);
    if (u.role === 'client' && applyTo !== 'new') {
      const settings = await getSettings(DB), fee = cpo ?? Number(settings.commission_per_order), share = 0;
      const statuses = FEE_SCOPES[applyTo];
      const rows = (await DB.prepare(`SELECT id, supplier_cost, quoted_unit_price FROM client_orders WHERE client_id=? AND status<>'cancelled' AND NOT archived${statuses.length ? ` AND status IN (${statuses.map(() => '?').join(',')})` : ''}`).bind(id, ...statuses).all()).results || [];
      for (const o of rows) {
        await DB.prepare('UPDATE client_orders SET commission=?, supplier_share=? WHERE id=?').bind(fee, share, o.id).run();
        // the client's price follows the new fee (supplier's cost + fee)
        if (followsSupplierCost(o)) { const price = round2(Number(o.supplier_cost) + fee); await DB.prepare("UPDATE client_orders SET price=?, product_cost=?, shipping_fee=NULL, sheet_sync_status='waiting', updated_at=? WHERE id=?").bind(price, price, now(), o.id).run(); }
      }
      ordersUpdated = rows.length;
    }
    if (u.role === 'client') {
      if (archived !== u.archived) await DB.prepare("UPDATE client_orders SET sheet_sync_status='waiting' WHERE client_id=?").bind(id).run();
      const sheetSync = syncClientToGoogleSheet(DB, env, id).catch(error => console.error('Google Sheets client update failed', error));
      if (waitUntil) waitUntil(sheetSync); else await sheetSync;
    }
    return json({ ok: true, ordersUpdated });
  }
  if (path === '/admin/settings' && method === 'POST') {
    const body = await readBody(request);
    const updates = {};
    if (body.commission_per_order !== undefined) { const v = money(body.commission_per_order); if (v === null || !isMoney(v)) return json({ ok: false, error: 'Invalid commission' }, 400); updates.commission_per_order = String(v); }
    if (body.supplier_bonus_per_order !== undefined) { const v = money(body.supplier_bonus_per_order); if (v === null || !isMoney(v) || v > 1000) return json({ ok: false, error: 'Invalid amount from the supplier' }, 400); updates.supplier_bonus_per_order = String(v); }
    if (body.monthly_order_goal !== undefined) { const v = Number(body.monthly_order_goal); if (!(Number.isInteger(v) && v >= 0 && v <= 1e6)) return json({ ok: false, error: 'Goal must be a whole number' }, 400); updates.monthly_order_goal = String(v); }
    if (body.subscription_price !== undefined) { const v = money(body.subscription_price); if (v === null || !isMoney(v) || v > 100000) return json({ ok: false, error: 'Invalid subscription price' }, 400); updates.subscription_price = String(v); }
    if (body.subscription_usd !== undefined) { const v = body.subscription_usd === '' ? 0 : money(body.subscription_usd); if (v === null || !isMoney(v) || v > 10000) return json({ ok: false, error: 'Invalid subscription amount in $' }, 400); updates.subscription_usd = v ? String(v) : ''; }
    if (body.volumetric_divisor !== undefined) { const v = Number(body.volumetric_divisor); if (!(v >= 1000 && v <= 10000)) return json({ ok: false, error: 'Divisor must be 1000-10000' }, 400); updates.volumetric_divisor = String(v); }
    for (const k of BANK_FIELDS) if (body[k] !== undefined) updates[k] = text(body[k], 200);
    // Couriers the supplier can pick in the sheet (one per line). The dropdown in the sheet is updated right away.
    if (body.couriers !== undefined) { const list = courierList(body.couriers); if (!list.length) return json({ ok: false, error: 'Add at least one courier' }, 400); updates.couriers = list.join('\n'); }
    for (const [k, v] of Object.entries(updates)) await DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(k, v).run();
    if (updates.couriers) { const dd = updateCourierDropdown(DB, env).catch(e => console.error('Courier dropdown update failed', e)); if (waitUntil) waitUntil(dd); else await dd; }
    return json({ ok: true, settings: await getSettings(DB) });
  }

  return json({ ok: false, error: 'Not found' }, 404);
}

// Returns the session role string for valid credentials, or null.
export async function authenticate(DB, env, username, password) {
  if (!username || !password) return null;
  if (env.ADMIN_USERNAME && env.ADMIN_PASSWORD && username === env.ADMIN_USERNAME && password === env.ADMIN_PASSWORD) return ENV_ADMIN_ROLE;
  if (!DB) return null;
  const u = await DB.prepare('SELECT id, role, password_hash, active, archived, session_version FROM users WHERE LOWER(username) = LOWER(?)').bind(username).first();
  if (!u || !u.active || u.archived || !(await verifyPassword(password, u.password_hash))) return null;
  await DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(now(), u.id).run();
  if (u.role === 'supplier') return 'supplier-' + u.id + '-v' + Number(u.session_version || 0);
  return (u.role === 'admin' ? 'admin-' : 'client-') + u.id + '-v' + Number(u.session_version || 0);
}

// authenticate() behind the failed sign-in limits (server/login-limit.mjs). Returns { role } —
// role is null for wrong details — or { retryAfter } in seconds while the sign-in is locked.
export async function signIn(DB, env, request, username, password) {
  if (!DB || !username || !password) return { role: await authenticate(DB, env, username, password) };
  const keys = loginKeys(username, clientIp(request)), at = now();
  const wait = await lockedFor(DB, keys, at);
  if (wait) return { retryAfter: wait };
  const role = await authenticate(DB, env, username, password);
  if (role) await clearFailures(DB, keys);
  else await recordFailure(DB, keys, at);
  return { role };
}
