  // ---------- side panel: one client ----------
  let payReminders = [];
  let cancelledMoney = null, payments = [], transferProofs = [], invoiceFiles=[], balanceAdjustments=[], billing = null, savedPrices = null, clientActivity = null;
  async function openClient(id, tab = 'orders', state = null) {
    const c = clientOf(id); if (!c) return;
    const d = UI.getDrawer();
    closeChat(); payReminders = []; payments = []; transferProofs = []; invoiceFiles=[];balanceAdjustments=[]; billing = null; savedPrices = null; clientActivity = null;
    const cur = S.drawer = state ? { ...state } : { kind: 'client', id: c.id, tab };
    d.onClose = () => { S.drawer = null; };
    d.open('c' + c.id);
    // Opening an order (or anything) from here and closing it comes back to this client, same tab and place (6 Dec 2026).
    d.save = () => { const st = JSON.parse(JSON.stringify(cur)); return { label: c.name || c.username || '', restore: () => openClient(c.id, st.tab, st) }; };
    fillClient(c);
    await loadPayments(c.id);
  }
  async function loadSavedPrices(id) {
    try { savedPrices = (await api('/admin/saved-prices?clientId=' + id)).prices; } catch (ex) { savedPrices = []; toast(ex.message); }
    if (S.drawer?.kind === 'client' && S.drawer.id === id) fillClient(clientOf(id), true);
  }
  // Prices the supplier gave before, used automatically for the same order again (same store, product, variation, country, quantity).
  function savedPricesHTML(c) {
    const fee = Number(c.commissionPerOrder ?? S.ov.settings.commission_per_order ?? 0);
    const intro = '<p class="note" style="margin:0 0 12px">When the supplier fills in the total cost of an order, it is saved here. The next order with the same store, product, variation, country and quantity gets that price straight away. The supplier can still change it in the sheet, and the newest cost is kept.</p>';
    if (savedPrices === null) return `<section class="card card-pad"><h3 class="sec-title">Saved prices</h3>${intro}<p class="muted">Loading…</p></section>`;
    if (!savedPrices.length) return `<section class="card card-pad"><h3 class="sec-title">Saved prices</h3>${intro}${empty('No saved prices yet', 'They appear after the supplier prices this client’s orders.')}</section>`;
    return `<section class="card card-pad" style="padding-bottom:6px"><div class="sec-head"><h3 class="sec-title">Saved prices</h3>${savedPrices.length > 1 ? sortPick('client-saved-prices', SAVED_PRICE_SORTS) : ''}</div>${intro}</section><section class="card"><div class="table-wrap"><table class="tbl stack"><thead><tr><th>Product</th><th>Country</th><th class="num">Qty</th><th class="num">Supplier cost</th><th class="num">Client pays</th><th>Used</th><th></th></tr></thead><tbody>
      ${firstRows(sortList(savedPrices, 'client-saved-prices', SAVED_PRICE_SORTS), 'prices').map(p => `<tr><td data-label="Product"><b data-no-i18n>${esc(p.label) || '—'}</b>${p.variant ? `<br><small class="dim" data-no-i18n>${esc(p.variant)}</small>` : ''}${p.storeName ? `<br><small class="dim" data-no-i18n>${esc(p.storeName)}</small>` : ''}${p.link ? `<br><a href="${esc(p.link)}" target="_blank" rel="noopener"><small>Product link</small></a>` : ''}</td>
        <td data-label="Country">${esc(place(p.destination))}</td><td data-label="Qty" class="num">${p.quantity}</td>
        <td data-label="Supplier cost" class="num">${money(p.supplierCost)}</td><td data-label="Client pays" class="num"><b>${money(p.supplierCost + fee)}</b></td>
        <td data-label="Used"><small class="dim">${p.uses ? `${p.uses}×` : 'Not yet'}${p.lastUsedAt ? ` · ${esc(fmtDay(new Date(p.lastUsedAt * 1000).toISOString().slice(0, 10)))}` : ''}</small></td>
        <td class="num"><button type="button" class="btn btn-sm" data-forget-price="${p.id}">Forget</button></td></tr>`).join('')}
    </tbody></table></div>${moreRows(savedPrices.length, 'prices')}</section>`;
  }
  // Client activity: last sign-in / last time in the portal, what the client did, and what admins changed logged in as them.
  async function loadActivity(id) {
    try { clientActivity = await api('/admin/clients/' + id + '/activity'); } catch (ex) { clientActivity = { lastLogin: null, lastSeen: null, events: [], adminActions: [] }; toast(ex.message); }
    if (S.drawer?.kind === 'client' && S.drawer.id === id) fillClient(clientOf(id), true);
  }
  const CLIENT_DID = { duplicate: 'Sent a possible duplicate order', revision_requested: 'Asked for a cost revision', created: 'Added an order', edited: 'Edited an order', status: 'Changed an order status', cancellation: 'Asked to cancel an order', photo: 'Added a product photo', claim: 'Opened a claim', message: 'Sent a message', product: 'Sent a product for a quote' };
  const clientDid = e => e.kind === 'edited' && e.detail === 'customer' ? 'Changed customer details' : e.kind === 'photo' && e.detail === 'removed' ? 'Removed a product photo' : CLIENT_DID[e.kind] || e.kind;
  function adminDid(a) {
    const p = a.path, m = /^\/orders\/(\d+)/.exec(p);
    const label = p === '/acting/start' ? 'Logged in as this client'
      : p === '/orders' ? 'Added an order' : /\/photos\/\d+\/delete$/.test(p) ? 'Removed a product photo' : /\/photos$/.test(p) ? 'Added a product photo'
      : /\/request-cancellation$/.test(p) ? 'Asked to cancel an order' : /\/mark-delivered$/.test(p) ? 'Marked an order delivered' : /\/claims$/.test(p) ? 'Opened a claim'
      : /^\/orders\/\d+$/.test(p) ? 'Edited an order' : p.startsWith('/products') ? 'Sent a product for a quote' : p.startsWith('/client-stores') ? 'Saved a store'
      : p.startsWith('/transfers') ? 'Uploaded a transfer confirmation' : p === '/billing' ? 'Saved billing details' : /\/messages$/.test(p) ? 'Sent a message' : p === '/password' ? 'Changed the password'
      : p === '/terms/accept' ? 'Accepted the terms' : 'Other change';
    const order = m ? S.orders.find(o => o.id === Number(m[1])) : null;
    return { label, ref: order ? orderName(order) : m ? '#' + m[1] : '' };
  }
  const actRow = (label, ref, at, extra = '') => `<li><b>${esc(label)}</b>${ref ? ` <span class="dim" data-no-i18n>${esc(ref)}</span>` : ''}${extra}<time datetime="${new Date(at * 1000).toISOString()}">${esc(fullDate(at))}</time></li>`;
  // Client panel: 4 tabs, each with its own sections (sub-tabs) — Orders · Shop · Money · Account.
  const CLIENT_GROUPS = [['orders', 'Orders', ['orders']], ['shop', 'Shop', ['stores', 'products']], ['money', 'Money', ['payments', 'prices']], ['account', 'Account', ['account', 'activity']]];
  const groupOf = sec => (CLIENT_GROUPS.find(x => x[2].includes(sec)) || CLIENT_GROUPS[0])[0];
  // "Export to Excel" in the client panel: this client's orders (store filter and sort as on screen) with prices and a Paid column.
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-excel-export]'); if (!b || S.drawer?.kind !== 'client') return;
    const c = clientOf(S.drawer.id); if (!c) return;
    const list = sortList(S.orders.filter(o => o.clientId === c.id && (!S.drawer.storeId || o.storeId === S.drawer.storeId)), 'client-orders', ORDER_SORTS);
    const he = window.DLi18n?.lang === 'he', t = he ? window.DLi18n.t : s => s;
    const storeName = S.drawer.storeId ? S.stores.find(s => s.id === S.drawer.storeId)?.name : t('All stores');
    const blob = window.DLExcelExport.orders({ title: t('Orders') + ' — ' + c.name, subtitle: [storeName, t('Exported') + ' ' + new Date().toLocaleDateString('en-GB')].join(' · '), orders: list, statusLabel: s => t(UI.LABEL[s] || s), t, rtl: he });
    window.DLExcelExport.download(blob, `Direct-Line-orders-${String(c.username || c.id).replace(/[^\w-]+/g, '')}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });
  // A "Sort" dropdown changed: remember it and redraw that list (client panel, Products tab, or the Orders / Clients list).
  document.addEventListener('change', e => {
    const s = e.target.closest?.('[data-sort]'); if (!s) return;
    setSort(s.dataset.sort, s.value);
    if (s.closest('.drawer') && S.drawer?.kind === 'client') fillClient(clientOf(S.drawer.id)); else if (S.tab === 'products') renderProducts(); else if (S.tab === 'claims') renderClaims(); else renderList();
  });
  document.addEventListener('change', e => { const sel = e.target.closest?.('[data-client-store]'); if (sel && S.drawer?.kind === 'client') { S.drawer.storeId = Number(sel.value); fillClient(clientOf(S.drawer.id)); } });
  // Long lists: the newest 8, the rest behind "Show all".
  const foldList = rows => `<ol class="order-activity">${rows.slice(0, 8).join('')}</ol>` + (rows.length > 8 ? `<details class="fold-more" data-keep="more${rows.length}"><summary>Show all (${rows.length})</summary><ol class="order-activity">${rows.slice(8).join('')}</ol></details>` : '');
  // Folded sections remember whether they were open (this browser only).
  const foldOpen = k => { try { return localStorage.getItem('dl-fold-' + k) === '1'; } catch (e) { return false; } };
  document.addEventListener('toggle', e => { const k = e.target?.dataset?.fold; if (k) try { localStorage.setItem('dl-fold-' + k, e.target.open ? '1' : '0'); } catch (x) { /* private mode */ } }, true);
  // Long lists in the client panel show 20 rows, then "Show 20 more" (Erwin, 7 Nov 2026: shorter screens; a client with
  // 100+ orders made the Orders tab 7,000 px long). S.drawer.more keeps how many rows each list shows while the panel is open.
  const PANEL_PAGE = 20;
  const shownOf = k => (S.drawer.more ||= {})[k] || PANEL_PAGE;
  const firstRows = (list, k) => list.slice(0, shownOf(k));
  const moreRows = (n, k) => n > shownOf(k) ? `<div class="panel-more"><button type="button" class="btn btn-sm" data-panel-more="${k}"><span>Show ${Math.min(PANEL_PAGE, n - shownOf(k))} more</span></button><small class="dim">${shownOf(k)} of ${n} shown</small></div>` : '';
  // Client panel → Products: one short row per product; the price form opens on click. Waiting ones first.
  function productsPane(list) {
    if (!list.length) return `<section class="card card-pad"><h3 class="sec-title">My Products</h3><p class="muted">No products yet.</p></section>`;
    const sorted = sortList(list, 'client-products', PRODUCT_SORTS);
    const price = p => (p.status === 'not_available' ? '<span class="dim">—</span>' : p.unitPrice == null ? '<span class="dim">No price yet</span>' : p.priceOptions ? `<span>from</span> <b>${money(p.unitPrice)}</b>` : `<b>${money(p.unitPrice)}</b>`) + (p.status === 'approved' && p.shipping != null ? `<small class="dim" style="display:block">+ ${money(p.shipping)} <span>shipping</span></small>` : '');
    const status = p => p.status === 'awaiting_quote' ? '<span class="tag tag-gold">Waiting for price</span>' : p.status === 'approved' ? '<span class="tag">Approved</span>' : '<span class="tag">Not available</span>';
    return `<section class="card card-pad"><div class="sec-head"><h3 class="sec-title">My Products</h3>${sortPick('client-products', PRODUCT_SORTS)}</div>${firstRows(sorted, 'products').map(p => `<details class="prod-row" data-keep="p${p.id}"><summary>${p.photoIds[0] ? `<img src="/api/portal/products/${p.id}/photos/${p.photoIds[0]}" width="64" height="64" alt="" loading="lazy">` : '<span class="prod-ph"></span>'}<span class="prod-name"><b data-no-i18n>${esc(productName(p))}</b>${p.variant ? `<small class="dim" data-no-i18n>${esc(p.variant)}</small>` : ''}</span>${status(p)}<span class="prod-price">${price(p)}</span></summary>${productQuoteForm(p)}</details>`).join('')}${moreRows(sorted.length, 'products')}</section>`;
  }
  function activityHTML(c) {
    const a = clientActivity;
    if (!a) return `<section class="card card-pad"><p class="muted">Loading…</p></section>`;
    const when = s => s ? `<time datetime="${new Date(s * 1000).toISOString()}">${esc(fullDate(s))}</time>` : '<span class="dim">Never</span>';
    return `<section class="card card-pad"><dl class="kv" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><dt>Last sign-in</dt><dd>${when(a.lastLogin)}</dd></div><div><dt>Last active in the portal</dt><dd>${when(a.lastSeen)}</dd></div></dl></section>
      <section class="card card-pad"><h3 class="sec-title">What the client did</h3>${a.events.length ? foldList(a.events.map(e => actRow(clientDid(e), e.orderRef || (e.kind === 'product' ? productName(e) : '') || (e.orderId ? '#' + e.orderId : ''), e.createdAt))) : '<p class="muted">Nothing yet.</p>'}</section>
      <section class="card card-pad"><h3 class="sec-title">Changes made by admins logged in as this client</h3>${a.adminActions.length ? foldList(a.adminActions.map(x => { const d = adminDid(x); return actRow(d.label, d.ref, x.createdAt, x.ok ? '' : ' <span class="neg">Didn’t go through</span>'); })) : '<p class="muted">None yet.</p>'}</section>`;
  }
  async function loadPayments(id) {
    try { const [p,t,f] = await Promise.all([api('/admin/payments?clientId=' + id), api('/admin/transfers?clientId=' + id),api('/admin/invoices?clientId='+id)]); payReminders = (await api('/admin/pay-reminders?clientId=' + id).catch(() => ({ reminders: [] }))).reminders || []; payments=p.payments; cancelledMoney=p.cancelled||null; transferProofs=t.transfers;invoiceFiles=f.invoices;balanceAdjustments=p.adjustments||[];billing=p.billing||null; } catch (e) { payments = []; transferProofs = []; invoiceFiles=[]; toast('Couldn’t load payments: ' + e.message); }
    if (S.drawer?.kind === 'client' && S.drawer.id === id) fillClient(clientOf(id), true);
  }
  // Receipts (stored as portal_files kind 'invoice'): the file Direct Line sends the client for money already paid.
  const adminInvoiceLinks=files=>files.length ? files.map(f=>`<p><a href="/api/portal/files/${f.id}" target="_blank" rel="noopener"><span>Download receipt</span> <span data-no-i18n>${esc(f.filename)}</span></a></p>`).join('') : '<span class="muted">No receipt yet</span>';
  function invoiceFields(clientId,orderId,withOrders){
    return `<label class="field full"><span>Receipt file <small>PDF or image, maximum 2 MB</small></span><input name="invoiceFile" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label>${withOrders ? `<div class="field full"><span>Orders on this receipt <small>optional</small></span>${poList(clientId,{all:true,compare:false})}</div>` : ''}`;
  }
  function invoiceForm(clientId,orderId){
    const today=new Date().toLocaleDateString('en-CA');
    return `<form class="form-grid" data-invoice-form="${clientId}" data-order-id="${orderId||''}">${invoiceFields(clientId,orderId,!orderId)}<label class="field"><span>Receipt date</span><input name="invoiceDate" type="date" value="${today}" required></label>${orderId ? '' : `<label class="field"><span>Linked payment <small>optional</small></span><select name="invoicePayment"><option value="">No payment link</option>${payments.map(p=>`<option value="${p.id}">${money(p.amount)} · ${esc(fullDate(p.paidAt))}${p.archived?' · Archived':''}</option>`).join('')}</select></label>`}<button type="submit" class="btn btn-primary">Save receipt</button><p class="form-msg" data-invoice-msg></p></form>`;
  }
  async function invoiceFile(f){
    const file=f.invoiceFile.files[0];if(!file)return null;if(file.size>2*1024*1024)throw new Error('The file is too large. Maximum 2 MB.');
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});return {filename:file.name,data};
  }
  // ---------- which orders a payment is for (Erwin, 21 Oct 2026) ----------
  // An order is paid while it is linked to a payment that is not archived; the balance itself is unchanged.
  const PO = window.DLPayOrders;
  const oldestFirst = (a, b) => window.DLClientStoreMath.dateKey(a).localeCompare(window.DLClientStoreMath.dateKey(b)) || a.createdAt - b.createdAt || a.id - b.id;
  const dayOf = o => PO.day(window.DLClientStoreMath.dateKey(o));
  // Orders a payment can be for: billed and not paid yet (plus the ones already on this payment), oldest first.
  // A cancellation fee the credit already paid (paidFromCredit) is paid: not in the list and not owed (7 Nov 2026).
  const payableOrders = (clientId, paymentId = null) => S.orders.filter(o => o.clientId === clientId && !o.archived && (paymentId && o.paymentId === paymentId || !o.paymentId && !o.paidFromCredit && !PO.held(o) && PO.dueCents(o, balanceAdjustments) > 0)).sort(oldestFirst);
  // Orders on hold (6 Dec 2026): price still being checked, not due yet. Shown under the checklist, greyed, can't be ticked.
  const heldOrders = clientId => S.orders.filter(o => o.clientId === clientId && !o.archived && PO.held(o)).sort(oldestFirst);
  const heldList = clientId => { const l = heldOrders(clientId); return l.length ? `<div class="po-held" data-po-held><p class="po-held-h"><b>On hold, not due yet</b> <small>price still being checked: leave these out of the payment</small></p>${l.map(o => `<div class="po-row po-row-held" aria-disabled="true"><input type="checkbox" disabled aria-label="On hold"><span class="po-main"><b data-no-i18n dir="auto">${esc(orderName(o))}</b><small><span data-no-i18n>${esc(dayOf(o))}</span> · <span data-no-i18n dir="auto">${esc(o.hold.reason)}</span>${o.hold.until ? ` · <span>expected</span> <span data-no-i18n>${esc(PO.day(o.hold.until))}</span>` : ''}</small></span><span class="pay-tag held">On hold</span><b class="po-amt" data-no-i18n>${money(o.price)}</b></div>`).join('')}</div>` : ''; };
  // A new payment: the client's credit (balance lower than their unpaid orders) is taken off, as in the client's pay box.
  // Credit still on the account for the Cancelled orders box, worked out like the client's pay box: unpaid orders plus the
  // cancellation fees nobody paid yet (fees the credit already took are paid), minus the balance (6 Nov 2026).
  const creditLeftC = (c, feesOwed = 0) => PO.creditCents(S.orders.filter(o => o.clientId === c.id && !o.archived && o.status !== 'cancelled' && PO.state(o, []) === 'unpaid').reduce((n, o) => n + PO.dueCents(o, []), 0) + Math.round((Number(feesOwed) || 0) * 100), c.outstanding || 0);
  const clientCredit = c => PO.creditCents(payableOrders(c.id).reduce((n, o) => n + PO.dueCents(o, balanceAdjustments), 0), c.outstanding || 0);
  function poList(clientId, { paymentId = null, checked = [], amount = 0, compare = true, all = false, credit = 0 } = {}) {
    const orders = all ? S.orders.filter(o => o.clientId === clientId && !o.archived && o.status !== 'cancelled').sort(oldestFirst) : payableOrders(clientId, paymentId);
    // New = not in the client's latest transfer confirmation other than the one being recorded (7 Dec 2026).
    const prev = transferProofs.filter(t => t.clientId === clientId && t.status !== 'archived' && t.orderIds?.length && t.id !== S.drawer?.transferId).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    return PO.checklist({ orders, checked: new Set(checked), adjustments: balanceAdjustments, orderName, dateOf: dayOf, esc, amount, compare, credit, lastIds: all ? null : prev ? new Set(prev.orderIds) : null, empty: all ? 'No orders yet.' : 'No billed orders are waiting for payment.' }) + (all ? '' : heldList(clientId));
  }
  const pendingTransfer = () => transferProofs.find(t => t.id === S.drawer?.transferId && t.status === 'pending');
  // Paid / not paid at a glance, and payments that still need their orders ticked.
  // What the client owes without our fee (admin only): the balance minus our fee on their unpaid orders (credit and
  // earlier payments lower the supplier's part; our fee stays ours). Same rule as the Overview's Not paid yet card.
  function owedNoFee(c) {
    const fee = S.orders.filter(o => o.clientId === c.id && !o.archived && PO.state(o) === 'unpaid').reduce((n, o) => n + Math.round(Number(o.commission || 0) * 100), 0);
    const owed = Math.round(Math.max(0, Number(c.outstanding || 0)) * 100);
    return Math.max(0, owed - fee) / 100;
  }
  // Pay reminder (4 Dec 2026): the client sees a red bell item and a red Home strip from "Direct Line" until a payment
  // is recorded after it. Admins may add a note; the supplier sends one from its Billing page. One per client per 24 hours.
  function remindHTML(c, due) {
    const last = payReminders[0], recent = last && Date.now() / 1000 - last.at < 86400;
    const who = r => `${esc(r.by || (r.role === 'supplier' ? 'Supplier' : 'Admin'))} <span class="dim">(${r.role === 'supplier' ? 'supplier' : 'admin'})</span>`;
    const list = payReminders.length ? `<ul class="remind-list" data-remind-list>${payReminders.slice(0, 5).map(r => `<li><span><b>${who(r)}</b> <small class="dim"><time datetime="${new Date(r.at * 1000).toISOString()}">${esc(fullDate(r.at))}</time></small></span>${r.note ? `<bdi data-no-i18n>${esc(r.note)}</bdi>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No reminders sent yet.</p>';
    return `<section class="card card-pad" data-remind-card><h3 class="sec-title">Pay reminders</h3>
      <p class="note">The client sees a red reminder in the bell and on Home until they pay. Sent as Direct Line.</p>
      ${due > 0.004 && recent ? `<p class="remind-wait" data-remind-wait><b>Reminder sent</b> <span class="dim">Next one possible after ${esc(fullDate(last.at + 86400))}</span></p>` : ''}
      ${due > 0.004 && !recent ? `<form class="form-grid" data-remind-form="${c.id}" novalidate><label class="field full"><span>Note to the client (optional)</span><input name="note" maxlength="300" autocomplete="off"></label>
        <div class="full pay-actions"><button class="btn btn-primary" type="submit">Send pay reminder</button><p class="form-msg" data-remind-msg></p></div></form>` : ''}
      ${list}</section>`;
  }
  function paySummary(c) {
    const mine = S.orders.filter(o => o.clientId === c.id && !o.archived), st = o => PO.state(o, balanceAdjustments);
    const unpaid = mine.filter(o => st(o) === 'unpaid'), due = unpaid.reduce((n, o) => n + PO.dueCents(o, balanceAdjustments), 0) / 100;
    const unpaidFee = unpaid.reduce((n, o) => n + Math.round(Number(o.commission || 0) * 100), 0) / 100;
    const live = payments.filter(p => !p.archived), loose = live.filter(p => !p.orderIds?.length), noReceipt = live.filter(p => !receiptsOf(p).length);
    const todo = [[loose, 'payment is not linked to orders yet', 'payments are not linked to orders yet', 'Press Edit on it and tick its orders.'],
      [noReceipt, 'payment has no receipt yet', 'payments have no receipt yet', 'Press Attach receipt: the client gets it in their portal.']].filter(([l]) => l.length);
    // One account statement instead of four separate tiles (12 Nov 2026): billed - received = to pay / credit, with the
    // same statement without our fee next to it (the supplier sheet's way of counting).
    return `${PO.statement({ summary: c, orders: mine, adjustments: balanceAdjustments, cancelled: cancelledMoney, payments: live.length, admin: true })}
      ${remindHTML(c, due)}
      ${todo.length ? `<section class="card card-pad"><div class="pay-todo"><b class="pay-todo-title">To do</b>${todo.map(([l, one, many, hint]) => `<p><button type="button" class="link-btn" data-scroll-pay="pay-${l[0].id}"><b>${l.length}</b> <span>${l.length === 1 ? one : many}</span></button> <span class="dim">${hint}</span></p>`).join('')}</div></section>` : ''}`;
  }
  // Billing details for receipts (the client fills them in on their Payments page; Ada uses them for the invoice header).
  function billingHTML(c) {
    const b = billing, v = k => esc(b?.[k] || ''), copy = b ? [b.name, b.company, b.address, b.email, b.phone].filter(Boolean).join('\n') : '';
    return `<section class="card card-pad"><div class="bill-head"><h3 class="sec-title">Billing details for receipts</h3>${b ? `<button type="button" class="btn btn-sm" data-copy="${esc(copy)}">${ic('copy')}Copy</button>` : ''}</div>
      ${b ? `<div class="bill-view"><p><b data-no-i18n>${v('name')}</b>${b.company ? `<br><span data-no-i18n>${v('company')}</span>` : ''}</p><p data-no-i18n style="white-space:pre-line">${v('address')}</p><p data-no-i18n>${[b.email, b.phone].filter(Boolean).map(esc).join(' · ')}</p><small class="dim"><span>${b.updatedBy === 'admin' ? 'Last saved by Direct Line' : 'Last saved by the client'}</span> · <span data-no-i18n>${esc(PO.day(b.updatedAt))}</span></small></div>` : '<p class="muted">The client hasn’t added billing details yet. They can add them on their Payments page.</p>'}
      <details class="fold-row" data-keep="billing"><summary><b>${b ? 'Edit billing details' : '+ Add billing details'}</b></summary><form class="form-grid" data-admin-billing="${c.id}" novalidate>
        <label class="field"><span>Full name</span><input name="name" maxlength="120" value="${v('name')}"></label>
        <label class="field"><span>Company name <small>optional</small></span><input name="company" maxlength="120" value="${v('company')}"></label>
        <label class="field full"><span>Billing address</span><textarea name="address" rows="3" maxlength="400">${v('address')}</textarea></label>
        <label class="field"><span>Email</span><input name="email" type="email" maxlength="160" value="${v('email')}"></label>
        <label class="field"><span>Phone</span><input name="phone" type="tel" maxlength="60" value="${v('phone')}"></label>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save billing details</button><p class="form-msg" data-billing-msg style="margin:0"></p></div></form></details></section>`;
  }
  function transferProofHTML() {
    const list = transferProofs.filter(t => t.status !== 'recorded');
    return list.length ? `<section class="card card-pad attn-card"><h3 class="sec-title">Transfer confirmations to check</h3><p class="note">The client sent these. Check that the money arrived, then record the payment.</p>${list.map(t=>`<div class="confirmation-row"><div><b>${money(t.amount)}</b> <small data-no-i18n>${esc(PO.day(t.date))}</small><p><a href="/api/portal/files/${t.id}${t.mime.startsWith('image/') ? '?inline=1" data-photo="1' : ''}" target="_blank" rel="noopener">Open confirmation</a></p>${t.orderIds?.length ? `<small class="dim"><span>Orders ticked by the client:</span> ${t.orderIds.length}</small>` : ''}${t.mime.startsWith('image/') ? `<img data-photo src="/api/portal/files/${t.id}?inline=1" style="max-width:160px;max-height:120px;object-fit:contain" alt="Transfer confirmation">` : ''}</div>${t.status==='pending' ? `<button type="button" class="btn btn-primary" data-record-transfer="${t.id}">Record this payment</button><button type="button" class="btn btn-ghost" data-remove-transfer="${t.id}" title="For a confirmation sent twice or by mistake. Nothing is paid or deleted.">Remove</button>` : `<button type="button" class="btn" data-restore-payment="${t.paymentId}">Restore payment</button>`}</div>`).join('')}</section>` : '';
  }
  // ---------- Money > Payments (Erwin, 21 Oct 2026): one card per payment — the amount, the orders it pays and its
  // receipt. "Attach receipt" sends the receipt to the client (notification + download on their Payments page). ----------
  const receiptsOf = p => invoiceFiles.filter(f => f.paymentId === p.id);
  const dayInput = sec => new Date(Number(sec) * 1000).toISOString().slice(0, 10);
  const methods = m => { const base = ['Bank transfer', 'PayPal', 'Wise', 'Other']; return !m || base.includes(m) ? base : [m, ...base]; };
  const receiptInput = (required = false) => `<label class="field full"><span>Receipt file <small>PDF or image, maximum 2 MB</small></span><input name="invoiceFile" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"${required ? ' required' : ''}></label>`;
  function recordForm(c, iso) {
    const tr = pendingTransfer();
    return `<form class="form-grid pay-form" data-pay-form="${c.id}"${tr ? ` data-transfer="${tr.id}"` : ''} novalidate>
      ${tr ? `<div class="pay-from full"><span><b>From the client’s transfer confirmation</b> <span data-no-i18n>${money(tr.amount)} · ${esc(PO.day(tr.date))}</span></span></div>` : ''}
      <p class="pay-step full"><b>1</b><span>How much arrived, and when</span></p>
      <label class="field"><span>Amount received</span><span class="money"><input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal"${tr ? ` value="${Number(tr.amount).toFixed(2)}"` : ''}></span></label>
      <label class="field"><span>Date</span><input name="paidAt" type="date" value="${tr ? esc(tr.date) : iso}"></label>
      <label class="field"><span>Method</span><select name="method">${methods('').map(m => `<option value="${m}">${m}</option>`).join('')}</select></label>
      <label class="field"><span>Note <small>optional</small></span><input name="note" maxlength="500"${tr ? ` placeholder="Transfer confirmation #${tr.id}"` : ''}></label>
      <p class="pay-step full"><b>2</b><span>Which orders it pays</span></p>
      <div class="full">${poList(c.id, { checked: tr ? tr.orderIds || [] : [], amount: tr ? tr.amount : 0, credit: clientCredit(c) })}</div>
      <p class="pay-step full"><b>3</b><span>Receipt for the client <small>optional: you can also attach it later</small></span></p>
      ${receiptInput()}
      <div class="full pay-actions"><button class="btn btn-primary" type="submit">Record payment</button><button type="button" class="btn" data-pay-cancel>Cancel</button><p class="form-msg" data-pay-msg></p></div></form>`;
  }
  function attachForm(p) {
    const b = billing, copy = b ? [b.name, b.company, b.address, b.email, b.phone].filter(Boolean).join('\n') : '';
    return `<form class="form-grid pay-inline" data-receipt-form="${p.id}" novalidate>
      <p class="pay-step full"><b>${ic('doc')}</b><span>Send a receipt for this payment</span></p>
      <div class="full bill-to">${b ? `<div><small class="dim">Bill to</small><p><b data-no-i18n>${esc(b.name)}</b>${b.company ? ` · <span data-no-i18n>${esc(b.company)}</span>` : ''}</p><p data-no-i18n style="white-space:pre-line">${esc(b.address)}</p><p data-no-i18n>${[b.email, b.phone].filter(Boolean).map(esc).join(' · ')}</p></div><button type="button" class="btn btn-sm" data-copy="${esc(copy)}">${ic('copy')}Copy</button>` : '<p class="pay-warn" style="margin:0">No billing details yet. The client can add them on their Payments page, or you can add them in Billing details below.</p>'}</div>
      ${receiptInput(true)}
      <label class="field"><span>Receipt date</span><input name="invoiceDate" type="date" value="${dayInput(p.paidAt)}"></label>
      <p class="note full" style="margin:0">The client gets a notification and can download the receipt on their Payments page.</p>
      <div class="full pay-actions"><button class="btn btn-primary" type="submit">Send receipt to the client</button><button type="button" class="btn" data-receipt-cancel>Cancel</button><p class="form-msg" data-receipt-msg></p></div></form>`;
  }
  function editForm(p) {
    return `<form class="form-grid pay-inline" data-payment-edit-form="${p.id}" novalidate>
      <label class="field"><span>Amount received</span><span class="money"><input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${Number(p.amount).toFixed(2)}"></span></label>
      <label class="field"><span>Date</span><input name="paidAt" type="date" value="${dayInput(p.paidAt)}"></label>
      <label class="field"><span>Method</span><select name="method">${methods(p.method).map(m => `<option value="${esc(m)}"${m === p.method ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="field"><span>Note <small>optional</small></span><input name="note" maxlength="500" value="${esc(p.note)}"></label>
      <div class="field full"><span>Orders this payment is for <small>tick the orders the money is for</small></span>${poList(p.clientId, { paymentId: p.id, checked: p.orderIds || [], amount: p.amount })}</div>
      <div class="full pay-actions"><button class="btn btn-primary" type="submit">Save payment</button><button type="button" class="btn" data-pay-edit="${p.id}">Cancel</button><p class="form-msg" data-payment-edit-msg></p><span class="pay-spacer"></span><button type="button" class="btn btn-sm btn-danger" data-del-payment="${p.id}">Archive payment</button></div></form>`;
  }
  function paymentCard(c, p) {
    const files = receiptsOf(p), editing = S.drawer.payEdit === p.id, attaching = S.drawer.payAttach === p.id;
    const tr = p.confirmationId ? transferProofs.find(t => t.id === p.confirmationId) : null;
    return `<article class="card pay-card${p.archived ? ' archived' : ''}${editing || attaching ? ' open' : ''}" id="pay-${p.id}">
      <div class="pay-card-head"><div class="pay-main"><b class="pay-amt">${money(p.amount)}</b><small><span data-no-i18n>${esc(PO.day(p.paidAt))}</span> · <span>${esc(p.method) || '—'}</span>${p.note ? ` · <span data-no-i18n>${esc(p.note)}</span>` : ''}</small></div>
        <div class="pay-tools">${p.archived ? `<span class="tag">Archived</span><button type="button" class="btn btn-sm" data-restore-payment="${p.id}">Restore payment</button>` : `<button type="button" class="btn btn-sm" data-pay-edit="${p.id}">${ic('edit')}${editing ? 'Close' : 'Edit'}</button>`}</div></div>
      <div class="pay-line"><span class="pay-label">Orders</span><div>${PO.linked({ payment: p, orders: S.orders.filter(o => o.clientId === c.id), adjustments: balanceAdjustments, orderName, esc, admin: true })}</div></div>
      <div class="pay-line"><span class="pay-label">Receipt</span><div class="receipt-cell">${files.length ? files.map(f => `<div class="receipt-file">${ic('doc')}<a href="/api/portal/files/${f.id}" target="_blank" rel="noopener" data-no-i18n>${esc(f.filename)}</a><small class="dim"><span>Sent to the client</span> · <span data-no-i18n>${esc(PO.day(f.createdAt))}</span></small><button type="button" class="btn btn-sm btn-ghost" data-receipt-remove="${f.id}">Remove</button></div>`).join('') : '<span class="pay-tag unpaid">Not sent yet</span>'}${p.archived || attaching ? '' : `<button type="button" class="btn btn-sm${files.length || rcFor(p.id) ? '' : ' btn-primary'}" data-pay-attach="${p.id}">${ic(files.length ? 'plus' : 'doc')}${files.length ? 'Attach another file' : 'Attach receipt'}</button>`}${files.length ? '' : rcWaitHTML(p.id)}</div></div>
      ${tr ? `<div class="pay-line"><span class="pay-label">Source</span><div><a href="/api/portal/files/${tr.id}${tr.mime.startsWith('image/') ? '?inline=1" data-photo="1' : ''}" target="_blank" rel="noopener">The client’s transfer confirmation</a></div></div>` : ''}
      ${attaching ? attachForm(p) : ''}${editing ? editForm(p) : ''}
    </article>`;
  }
  // Cancelled orders in the panel fold to one line with the count and the credit left (7 Nov 2026: shorter Payments tab).
  function cancelledFold(c) {
    const box = PO.cancelledBox(cancelledMoney, { admin: true, creditLeft: creditLeftC(c, cancelledMoney?.feesOwed), balance: c.outstanding, unpaidC: PO.cover(S.orders.filter(o => o.clientId === c.id && !o.archived), balanceAdjustments, c.outstanding).unpaidC }); if (!box) return '';
    const st = PO.cxSettle(cancelledMoney, creditLeftC(c, cancelledMoney?.feesOwed), c.outstanding), n = cancelledMoney.count, recentN = PO.recentCancels(cancelledMoney).length;
    return `<details class="cx-fold" data-fold="cx"${foldOpen('cx') ? ' open' : ''}><summary class="card card-pad"><h3 class="sec-title">Cancelled orders</h3><span class="cx-fold-sum"><span>${n === 1 ? '1 order' : n + ' orders'}</span> · <span>Credit left</span> <b data-no-i18n>${money(st.leftC / 100)}</b>${st.feesOpen ? ' · <span class="neg">Fees owed</span>' : ''}${recentN ? ` · <span class="cx-fold-new" data-cx-recent-n>${recentN === 1 ? '1 updated this week' : recentN + ' updated this week'}</span>` : ''}</span>${UI.svg('<path d="m6 9 6 6 6-6"/>')}</summary>${box}</details>`;
  }
  // Billed / paid / still owed by month for this client, from the one ledger (9 Dec 2026, server/ledger.mjs).
  async function mountClientLedger(id) {
    const el = document.querySelector(`[data-client-ledger="${id}"]`); if (!el) return;
    try { const d = await api('/admin/ledger?clientId=' + id); if (el.isConnected) window.DLLedgerUI.clientChart(el, d.clients, { money, key: 'dl-admin-ledger-client', title: 'Billed and paid by month' }); }
    catch (ex) { el.innerHTML = `<p class="note" style="margin:0">${esc(ex.message)}</p>`; }
  }
  function paymentsPane(c, iso) {
    const adding = S.drawer.payNew || pendingTransfer(), other = invoiceFiles.filter(f => !f.paymentId || !payments.some(p => p.id === f.paymentId));
    const shown = mdPayments(payments); // the payment cards follow the Money by dates picker; the statement stays all time
    setTimeout(() => mountClientLedger(c.id));
    return `${moneyDatesHTML(c)}${mdAllTimeTag()}${paySummary(c)}<section class="card card-pad mc" data-client-ledger="${c.id}"></section>${cancelledFold(c)}${transferProofHTML()}
      ${adding ? `<section class="card card-pad" data-pay-card><h3 class="sec-title">Record a payment</h3>${recordForm(c, iso)}</section>` : ''}
      <section class="pay-cards"><div class="pay-cards-head"><h3 class="sec-title">Payments <small>${shown.length}</small></h3>${shown.length > 1 ? sortPick('client-payments', window.DL.LIST_SORTS.payments) : ''}${adding ? '' : `<button type="button" class="btn btn-primary btn-sm" data-pay-new>${ic('plus')}Record a payment</button>`}</div>
        ${shown.length ? sortList(shown, 'client-payments', window.DL.LIST_SORTS.payments).map(p => paymentCard(c, p)).join('') : payments.length ? `<div class="card" data-md-nopay>${empty('No payments in these dates', 'Clear the dates to see every payment.')}</div>` : `<div class="card">${empty('No payments yet', 'Payments you record show up here and lower what the client owes.')}</div>`}</section>
      ${other.length ? `<section class="card card-pad"><h3 class="sec-title">Other receipts</h3>${adminInvoiceLinks(other)}</section>` : ''}
      ${billingHTML(c)}`;
  }

  // Account form: which existing orders also get the fee when it is saved, with how many orders each choice changes.
  function feeScopes(c) {
    const os = S.orders.filter(o => o.clientId === c.id && o.status !== 'cancelled' && !o.archived), n = st => os.filter(o => st.includes(o.status)).length;
    return [['new', 'New orders only', null], ['pending', 'New + Pending orders', n(['pending'])], ['processing', 'New + In progress orders', n(['processing'])],
      ['open', 'New + Pending + In progress orders', n(['pending', 'processing'])], ['all', 'All orders (also shipped and delivered)', os.length]];
  }
  function fillClient(c, soft) {
    const d = UI.getDrawer(), tab = S.drawer.tab, allOrders=S.orders.filter(o=>o.clientId===c.id),orders=allOrders.filter(o=>!S.drawer.storeId||o.storeId===S.drawer.storeId),stores=S.stores.filter(s=>s.clientId===c.id),products=S.products.filter(p=>p.clientId===c.id),stats=window.DLClientStoreMath.performance(stores,allOrders,balanceAdjustments,window.DLClientStoreMath.periodRange(S.period,S.from,S.to)||window.DLClientStoreMath.periodRange('month'));
    d.head.innerHTML = `<div class="who"><span class="ava" style="width:44px;height:44px;border-radius:14px;font-size:14px">${esc(initials(c.name))}</span><div><h2 style="font-size:20px">${esc(c.name)}</h2><small>@${esc(c.username)} · ${c.active ? 'active' : 'disabled'}</small></div></div>`;
    if (soft && [...d.body.querySelectorAll('[name=invoiceFile]')].some(f=>f.files.length)) return;
    if (soft && $('[data-reset-result] input', d.body)) return;
    if (soft && d.body.querySelector('[data-payment-edit-form]')) return;
    if (soft && d.body.querySelector('form[data-dirty] [data-po], form[data-admin-billing][data-dirty], [data-receipt-form]')) return;
    if (soft && d.body.contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) return;
    const t = new Date(), iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    const pane = tab === 'orders'
      // Orders tab: the order list, with the store performance folded away (one line until opened).
      ? `<div class="list-tools">${stores.length > 1 ? `<label class="store-pick"><span>Store</span><select data-client-store>${[`<option value="0">All stores (${stores.length})</option>`, ...stores.map(s => `<option value="${s.id}"${S.drawer.storeId === s.id ? ' selected' : ''} data-no-i18n>${esc(s.name)}</option>`)].join('')}</select></label>` : ''}${orders.length > 1 ? sortPick('client-orders', ORDER_SORTS) : ''}${orders.length ? `<button type="button" class="btn btn-sm" data-excel-export="${c.id}" title="An Excel file with these orders, their prices and a Paid column (Yes / No)">${ic('doc')}Export to Excel</button>` : ''}</div>`
        + `<details class="card card-pad fold" data-fold="perf"${foldOpen('perf') ? ' open' : ''}><summary><h3 class="sec-title">Performance by store</h3><small class="dim">${S.drawer.storeId ? 'One store shown' : 'All stores'}</small></summary>${window.DLClientStoreUI.periodFields(S.period,S.from,S.to,window.DLClientStoreMath.monthsOf(allOrders))}${window.DLClientStoreUI.table(stats,'data-admin-select-store')}</details>`
        // One compact row per order (order number, customer and store; total and status on the right).
        + (orders.length ? `<section class="card ord-list">${firstRows(sortList(orders, 'client-orders', ORDER_SORTS), 'orders').map(o=>`<button type="button" class="ord-row" data-open-order="${o.id}" data-back="${c.id}"><span class="ord-main"><span class="ord-title"><b>${esc(orderName(o))}</b><span class="ord-date" data-no-i18n title="Order date">${esc(dayOf(o))}</span></span><small><span data-no-i18n>${esc(o.buyerName) || '—'}</span> · ${window.DLClientStoreUI.label(stores.find(s=>s.id===o.storeId))}</small></span><span class="ord-side"><b class="ord-amt">${money(o.price)}</b><span class="ord-pay">${PO.tag(o, balanceAdjustments)}</span><span class="ord-st">${UI.pill(o.status)}</span></span></button>`).join('')}${moreRows(orders.length, 'orders')}</section>` : empty('No orders yet', 'Orders this client adds show up here.'))
      : tab === 'stores'
        ? `<section class="card card-pad"><div class="sec-head"><h3 class="sec-title">My Stores</h3>${stores.length > 1 ? sortPick('client-stores', window.DL.LIST_SORTS.stores) : ''}</div>${stores.length ? sortList(stores, 'client-stores', window.DL.LIST_SORTS.stores).map(s=>`<details class="fold-row" data-keep="s${s.id}"><summary>${window.DLClientStoreUI.label(s)}</summary>${window.DLClientStoreUI.form(s,c.id)}</details>`).join('') : '<p class="muted">No stores yet.</p>'}<details class="fold-row" data-keep="s-new"><summary><b>+ Add store</b></summary>${window.DLClientStoreUI.form(null,c.id)}</details></section>`
      : tab === 'products' ? productsPane(products)
      : tab === 'payments' ? paymentsPane(c, iso)
        : tab === 'prices' ? savedPricesHTML(c)
        : tab === 'activity' ? activityHTML(c)
        : `<section class="card card-pad"><form class="form-grid" data-account-form="${c.id}" novalidate>
            <label class="field full"><span>Name</span><input name="name" maxlength="120" value="${esc(c.name)}"></label>
            <label class="field"><span>Fee per order <small>empty = default</small></span><span class="money"><input name="commissionPerOrder" type="number" min="0" step="0.01" value="${c.commissionPerOrder ?? ''}"></span></label>
            <label class="field full"><span>Use this fee for <small>when you save</small></span><select name="applyFeeTo">${feeScopes(c).map(([v, l, n]) => `<option value="${v}">${l}${n == null ? '' : ` (${n})`}</option>`).join('')}</select></label>
            <label class="field"><span>Status</span><select name="active"><option value="true"${c.active ? ' selected' : ''}>Active</option><option value="false"${c.active ? '' : ' selected'}>Disabled (can’t sign in)</option></select></label>
            <div class="field full"><span>Username <small>used to sign in, and as the payment reference</small></span><div style="display:flex;gap:8px;align-items:center"><input name="username" maxlength="60" autocomplete="off" data-no-i18n value="${esc(c.username)}" style="flex:1;min-width:0"><button type="button" class="btn btn-sm" data-copy="${esc(c.username)}">Copy</button></div><p><span>Last login:</span> ${c.lastLogin ? esc(fullDate(c.lastLogin)) : 'Never'}</p><p>${c.termsAccepted ? `<span>Terms accepted:</span> <time data-no-i18n>${esc(fullDate(c.termsAccepted.acceptedAt))} · v${c.termsAccepted.version}</time>` : 'Not accepted yet'}</p>${c.termsAccepted && c.termsRequired ? '<p class="note">Current terms not accepted yet.</p>' : ''}<button type="button" class="btn" data-reset-password="${c.id}">Reset password</button><div data-reset-result role="status"></div></div>
            <div class="full" style="display:flex;gap:10px;align-items:center"><button class="btn btn-primary" type="submit">Save account</button><p class="form-msg" data-account-msg></p></div></form>
            <p class="note" style="margin-top:12px">New orders always get this client’s fee. To change orders already in the system, choose which ones above before saving: prices that come from the supplier’s cost (cost + fee) follow the new fee. Cancelled and archived orders never change.</p></section>
          ${subscriptionHTML(c)}
          <details class="card card-pad fold" data-keep="archive"><summary><h3 class="sec-title">Archive</h3></summary><p class="muted" style="margin:0 0 12px;font-size:14px">For test accounts or clients you no longer work with. It hides this client, their orders and payments from every list and total, and stops them signing in. Nothing is deleted, and you can restore them any time from the Clients tab.</p><button type="button" class="btn btn-danger" data-archive="${c.id}">Archive client</button></details>`;
    const group = groupOf(tab), subs = CLIENT_GROUPS.find(x => x[0] === group)[2], waiting = products.some(p => p.status === 'awaiting_quote');
    const subLabel = Object.fromEntries([['stores', `Stores (${stores.length})`], ['products', `Products (${products.length})`], ['payments', `Payments (${payments.length})`], ['prices', savedPrices ? `Saved prices (${savedPrices.length})` : 'Saved prices'], ['account', 'Details'], ['activity', 'Activity']]);
    // The 20-second refresh redraws the panel: keep open rows open.
    const keep = soft ? [...d.body.querySelectorAll('details[open][data-keep]')].map(x => x.dataset.keep) : [];
    d.body.innerHTML = `
      <div class="kpis">
        <div><span>Orders</span><b>${c.orders}</b></div>
        <div><span>${c.outstanding < 0 ? 'Credit' : 'To pay'}</span><b class="${c.outstanding > 0 ? 'neg' : c.outstanding < 0 ? 'pos' : ''}">${money(Math.abs(c.outstanding))}</b><small><span>Billed</span> ${money(c.billed)}</small>${c.supplier ? `<small><span>Without our fee</span> ${money(Math.abs(c.supplier.balance))}</small>` : ''}</div>
        <div><span>Paid</span><b class="pos">${money(c.paid)}</b></div>
        <div><span>Our earnings</span>${(e => `<b data-earn-panel>${money(e.total)}</b>${earningsSplit(e)}`)(clientEarnings(c))}<small><span>Client’s profit</span> ${money(c.clientProfit)}</small></div></div>
      <div class="gtabs" role="tablist">${CLIENT_GROUPS.map(([g, label, secs]) => `<button type="button" role="tab" aria-selected="${group === g}" class="${group === g ? 'on' : ''}" data-ctab="${S.drawer.last?.[g] || secs[0]}">${label}${g === 'orders' ? ` <small>${orders.length}</small>` : ''}${g === 'shop' && waiting ? '<i class="tab-dot" title="Waiting for a price"></i>' : ''}</button>`).join('')}</div>
      ${subs.length > 1 ? `<div class="subtabs">${subs.map(k => `<button type="button" class="${tab === k ? 'on' : ''}" data-ctab="${k}">${subLabel[k]}${k === 'products' && waiting ? '<i class="tab-dot" title="Waiting for a price"></i>' : ''}</button>`).join('')}</div>` : ''}
      ${pane}`;
    keep.forEach(k => { const x = d.body.querySelector(`details[data-keep="${k}"]`); if (x) x.open = true; });
    window.DLEnhancePasswords?.(d.body);
    d.foot.innerHTML = `<button type="button" class="btn btn-primary" data-new-order="${c.id}">${ic('plus')}Add order for ${esc(c.name)}</button><a class="btn" href="/portal/?as=${c.id}&act=1" target="_blank" rel="noopener" data-login-as="${c.id}">${ic('ext')}Log in as client</a><a class="btn" href="/portal/?as=${c.id}" target="_blank" rel="noopener">See their portal</a>`;
  }

