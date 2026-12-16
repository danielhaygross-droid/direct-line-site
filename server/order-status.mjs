import { closeRevisionOnCancel } from './cost-revisions.mjs';
export const STATUS_SCHEMA = [
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancellation_previous_status TEXT',
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS cancellation_reason TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS delivered_at INTEGER',
  `CREATE TABLE IF NOT EXISTS client_balance_adjustments (
    id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES users(id), order_id INTEGER NOT NULL REFERENCES client_orders(id),
    kind TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    UNIQUE(order_id,kind))`,
  "UPDATE client_orders SET delivered_at=updated_at WHERE status='delivered' AND delivered_at IS NULL",
  // Our fee on a cancelled order (Erwin, 8 Nov 2026: choose per order in the cancel window): 'auto' = kept only if the
  // client paid the order (the rule since 29 Oct), 'yes' = charged even if not paid, 'no' = not charged even if paid.
  "ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS keep_fee TEXT NOT NULL DEFAULT 'auto'",
  // When the status last changed (Erwin, 8 Nov 2026: sort lists and the sheet by it). Older orders: their last status
  // change in the history, else when they were added. Empty on a new order = its creation time (statusAt).
  'ALTER TABLE client_orders ADD COLUMN IF NOT EXISTS status_changed_at INTEGER',
  "UPDATE client_orders o SET status_changed_at=(SELECT MAX(e.created_at) FROM order_events e WHERE e.order_id=o.id AND e.kind='status') WHERE o.status_changed_at IS NULL AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='status')",
];
export const statusAt = o => Number(o.status_changed_at ?? o.created_at) || 0;
export const KEEP_FEE = ['auto', 'yes', 'no'];
export const ADMIN_STATUS_TARGETS=['pending','processing','shipped','delivered','cancelled'];
// No fee typed by the admin: the supplier's cancellation fee from the sheet (AH), if any (Erwin, 26 Oct 2026).
const feeOrSupplier=(fee,order)=>fee==null||fee===''?order.supplier_cancel_fee??'':fee;
// A fee in dollars with up to two decimals; empty means no fee.
export function parseFee(value) {
  const fee=value==null||value===''?0:Number(value);
  if(!Number.isFinite(fee)||fee<0||fee>=1e7||Math.abs(fee*100-Math.round(fee*100))>1e-7) throw Object.assign(new Error('Enter a cancellation fee with up to two decimal places.'),{status:400});
  return fee;
}
export function statusChange(order, action, body, admin) {
  const status=order.status;
  if(action==='request-cancellation') {
    if(admin) throw Object.assign(new Error('Only clients can request cancellation.'),{status:403});
    if(status==='cancellation_requested') return null;
    if(!['pending','processing','shipped'].includes(status)) throw new Error('Cancellation cannot be requested for this order.');
    return {status:'cancellation_requested',previous:status,reason:String(body.reason||'').trim().slice(0,1000),fee:0};
  }
  if(action==='approve-cancellation'||action==='reject-cancellation') {
    if(!admin) throw Object.assign(new Error('Only admins can decide cancellation requests.'),{status:403});
    if(status!=='cancellation_requested') throw new Error('There is no pending cancellation request.');
    const fee=action==='approve-cancellation'?parseFee(feeOrSupplier(body.fee,order)):0;
    return {status:action==='approve-cancellation'?'cancelled':order.cancellation_previous_status||'pending',previous:order.cancellation_previous_status,reason:order.cancellation_reason,fee:action==='approve-cancellation'?fee:0};
  }
  // Undo an approval (Erwin, 8 Nov 2026: approved by mistake): the order goes back to the client's request, as it was.
  if(action==='undo-cancellation') {
    if(!admin) throw Object.assign(new Error('Only admins can undo a cancellation.'),{status:403});
    if(status!=='cancelled') throw new Error('This order is not cancelled.');
    return {status:'cancellation_requested',previous:order.cancellation_previous_status||'pending',reason:order.cancellation_reason,fee:0};
  }
  const next=action==='mark-delivered'?'delivered':body.status;
  if(next===status) return null;
  if(!admin&&!(next==='delivered'&&status==='shipped')) throw Object.assign(new Error('Only admins can set this status. Request cancellation instead.'),{status:403});
  if(admin) {
    // Admins can set any order to any status: back to Pending, out of Cancelled (reopening it), or cancelled with an optional fee.
    if(!ADMIN_STATUS_TARGETS.includes(next)) throw new Error('Unknown status.');
    if(next!=='cancelled') return {status:next,previous:order.cancellation_previous_status,reason:order.cancellation_reason,fee:0};
    return {status:'cancelled',previous:status,reason:String(body.reason||'').trim().slice(0,1000)||order.cancellation_reason,fee:parseFee(feeOrSupplier(body.fee,order))};
  }
  if(next!=='delivered') throw new Error('Request cancellation instead.');
  return {status:next,previous:order.cancellation_previous_status,reason:order.cancellation_reason,fee:0};
}
// actorName: who is recorded in the activity log (an admin logged in as the client acts with client rights, recorded as admin).
const DECISION={'reject-cancellation':'Cancellation rejected','approve-cancellation':'Cancellation approved','undo-cancellation':'Cancellation approval undone'};
export async function changeStatus(DB, order, action, body, admin, actorName) {
  const change=statusChange(order,action,body,admin);if(!change)return order;
  // Only an approved client request can be undone (an order the admin cancelled directly has no request to go back to).
  // The approval must also be the last status change (not reopened and then cancelled directly since).
  if(action==='undo-cancellation'){const last=await DB.prepare("SELECT detail,created_at FROM order_events WHERE order_id=? AND kind='cancellation' ORDER BY created_at DESC,id DESC LIMIT 1").bind(order.id).first();
    const lastStatus=await DB.prepare("SELECT MAX(created_at) AS t FROM order_events WHERE order_id=? AND kind='status'").bind(order.id).first();
    if(last?.detail!=='Cancellation approved'||Number(lastStatus?.t||0)>Number(last.created_at))throw new Error('This order was not cancelled from a client request, so there is no request to go back to.');}
  const decision=action==='request-cancellation'?change.reason:DECISION[action]||'';
  const t=Math.floor(Date.now()/1000),actor=actorName||(admin?'admin':'client');
  // The fee is cast to NUMERIC: a bare ?>0 made Postgres read it as an integer, so fees with cents (6.50) failed.
  // Status, audit event and fee are one statement: retries/races cannot charge twice or lose the audit entry.
  const row=await DB.prepare(`WITH changed AS (
    UPDATE client_orders SET status=?,cancellation_previous_status=?,cancellation_reason=?,status_changed_at=?,
      delivered_at=CASE WHEN ?='delivered' THEN COALESCE(delivered_at,?) WHEN ? IN ('pending','processing','shipped') THEN NULL ELSE delivered_at END,
      last_tracking_update_at=CASE WHEN ?='shipped' THEN ? ELSE last_tracking_update_at END,
      edit_locked=edit_locked OR ? IN ('processing','shipped','delivered','cancelled'),updated_at=? WHERE id=? AND status=? RETURNING *),
    audit AS (INSERT INTO order_events(order_id,client_id,kind,actor,detail,created_at)
      SELECT id,client_id,'status',?,?,? FROM changed),
    decision AS (INSERT INTO order_events(order_id,client_id,kind,actor,detail,created_at)
      SELECT id,client_id,'cancellation',?,?,? FROM changed WHERE ?<>''),
    fee AS (INSERT INTO client_balance_adjustments(client_id,order_id,kind,amount,note,created_at)
      SELECT client_id,id,'cancellation_fee',?,'Cancellation fee',? FROM changed WHERE CAST(? AS NUMERIC)>0
      ON CONFLICT(order_id,kind) DO UPDATE SET amount=EXCLUDED.amount,created_at=EXCLUDED.created_at)
    SELECT * FROM changed`).bind(change.status,change.previous,change.reason,t,change.status,t,change.status,change.status,t,change.status,t,order.id,order.status,
      actor,change.status,t,actor,decision,t,decision,change.fee,t,change.fee).first();
  if(!row)throw new Error('The order changed. Refresh and try again.');
  // A declined cancel request (Erwin, 15 Dec 2026: the supplier declines it with a reason and the client is told clearly):
  // the reason stays on the order (cancelDeclined) and the client gets a bell item with it. A new request clears it.
  if(action==='reject-cancellation'){const why=String(body?.why||order.cancel_reply||'').replace(/[\r\n]+/g,' ').trim().slice(0,300);
    if(why){await DB.prepare('UPDATE client_orders SET cancel_reply=?,cancel_reply_at=? WHERE id=?').bind(why,t,row.id).run();row.cancel_reply=why;row.cancel_reply_at=t;
      await DB.prepare("INSERT INTO order_events(order_id,client_id,kind,actor,detail,created_at) VALUES (?,?,'cancel_declined','admin',?,?)").bind(row.id,row.client_id,why,t).run();}}
  if(row.status==='cancellation_requested'&&row.cancel_reply_at){await DB.prepare("UPDATE client_orders SET cancel_reply='',cancel_reply_at=NULL,cancel_reply_by='' WHERE id=?").bind(row.id).run();row.cancel_reply='';row.cancel_reply_at=null;row.cancel_reply_by='';}
  // Our fee: the admin's choice when cancelling; back to the usual rule when the order is reopened.
  const keep=row.status==='cancelled'?(admin&&KEEP_FEE.includes(body?.keepFee)?body.keepFee:null):order.status==='cancelled'?'auto':null;
  if(keep&&keep!==row.keep_fee){await DB.prepare('UPDATE client_orders SET keep_fee=? WHERE id=?').bind(keep,row.id).run();row.keep_fee=keep;}
  // Reopened after a cancellation: the cancellation fee no longer applies (the row stays for the record, at 0).
  if(admin&&order.status==='cancelled'&&row.status!=='cancelled') await DB.prepare("UPDATE client_balance_adjustments SET amount=0 WHERE order_id=? AND kind='cancellation_fee'").bind(order.id).run();
  // Cancelled: an open cost revision is closed (the sheet row turns red, not orange).
  if(row.status==='cancelled'&&row.revision_status&&await closeRevisionOnCancel(DB,order.id))row.revision_status='';
  return row;
}
export async function balanceAdjustments(DB,clientId) {
  const rows=(await DB.prepare('SELECT a.*,o.order_ref FROM client_balance_adjustments a JOIN client_orders o ON o.id=a.order_id WHERE a.client_id=? AND a.amount<>0 ORDER BY a.created_at DESC,a.id DESC').bind(clientId).all()).results||[];
  return rows.map(r=>({id:Number(r.id),orderId:Number(r.order_id),orderRef:r.order_ref,kind:r.kind,amount:Number(r.amount),note:r.note,createdAt:Number(r.created_at)}));
}
