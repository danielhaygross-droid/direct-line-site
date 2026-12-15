  // Order on hold (Erwin, 6 Dec 2026; server/order-holds.mjs): the price is still being checked, so the order is not on
  // the client's bill while it is not paid. The supplier's "wait for the item to measure" ends by itself with the final cost.
  function holdCard(o) {
    if (o.status === 'cancelled' || o.archived) return '';
    const h = o.hold;
    if (h) return `<section class="card card-pad hold-card" data-hold-card><h3 class="sec-title">On hold <span class="pay-tag held">${h.kind === 'measure' ? 'Waiting for the item' : 'Price being checked'}</span></h3>
      <p class="hold-why" dir="auto">${esc(h.reason)}</p>${h.until ? `<p class="dim hold-until"><span>Expected:</span> <span data-no-i18n>${esc(window.DLPayOrders.day(h.until))}</span></p>` : ''}
      <p class="note"><span>${o.paymentId ? 'This order is already paid: the hold is only a note.' : 'Not on the client’s bill until the hold ends. The client sees “Waiting for final price” and the reason.'}</span>${h.kind === 'measure' ? ' <span>It ends by itself when the supplier gives the final cost.</span>' : ''}</p>
      <button type="button" class="btn btn-sm" data-hold-release="${o.id}">Release hold</button></section>`;
    return `<details class="hold-add"><summary class="btn btn-sm btn-ghost">Put on hold</summary><form class="form-grid" data-hold-form="${o.id}" novalidate>
      <label class="field full"><span>Reason <small>the client sees it</small></span><input name="reason" maxlength="300" placeholder="e.g. The final price is still being checked."></label>
      <label class="field"><span>Expected date <small>optional</small></span><input name="until" type="date"></label>
      <div class="full form-actions"><button class="btn btn-primary" type="submit">Put on hold</button><p class="form-msg" data-hold-msg></p></div></form></details>`;
  }
  // "Tell the supplier on WhatsApp" (Erwin, 28 Oct 2026): opens the admin's own WhatsApp with the message written;
  // they choose Ye's chat and press Send (automatic sending needs a WhatsApp Business account).
  const usd2 = n => (Number(n || 0) < 0 ? '-$' : '$') + Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function revisionWhatsApp(o, r) {
    const cost = o.supplierCost != null && r.status !== 'offered' ? o.supplierCost : Math.round((Number(o.price || 0) - Number(o.commission || 0)) * 100) / 100;
    const text = `Hi Ye, our client asks for a lower cost on order ${o.orderRef || '#' + o.id} (orange row in the Orders sheet). ${r.items ? `It has several products; their competitor prices: ${r.items}. The Total cost now is ${usd2(cost)}${o.itemCosts?.length ? ` (cost per product ${o.itemCosts.map(usd2).join(', ')})` : ''}` : `They sell it at ${usd2(r.competitorPrice)} (competitor price) and the Total cost now is ${usd2(cost)}`}, so they earn very little. Can you check if you can lower it? If yes, please type the new Total cost${r.items ? ' and the new Cost per product' : ''} in the sheet. Thank you!`;
    return 'https://wa.me/?text=' + encodeURIComponent(text);
  }
  // ---------- side panel: one order ----------
  // Boxes used now and then fold to one line with a short summary (Erwin, 7 Nov 2026: shorter screens). Open or closed is
  // remembered in this browser (foldOpen, 11-client-panel.js). Status, tracking, requests and Money stay open.
  const foldCard = (k, title, sum, body, attrs = '') => `<details class="card card-pad fold" data-fold="${k}"${attrs}${foldOpen(k) ? ' open' : ''}><summary><h3 class="sec-title">${title}</h3><small class="dim">${sum}</small></summary>${body}</details>`;
  let chatCtl = null, events = [];
  function closeChat() { chatCtl?.destroy(); chatCtl = null; }
  // Many cancel requests at once (Erwin, 11 Dec 2026): go to the next open one without closing the panel.
  function nextCancel(o) {
    const open = S.orders.filter(x => x.status === 'cancellation_requested' && !x.archived).sort((a, b) => a.id - b.id), rest = open.filter(x => x.id !== o.id);
    if (!rest.length) return '';
    const nx = rest.find(x => x.id > o.id) || rest[0];
    return `<button type="button" class="btn btn-ghost" data-open-order="${nx.id}" data-next-cancel><span>Next cancel request</span> <span class="dim" data-no-i18n>(${rest.length})</span></button>`;
  }
  function openOrder(id, focus, back) {
    const o = [...S.orders,...S.archivedOrders].find(x => x.id === Number(id)); if (!o) return;
    const d = UI.getDrawer();
    closeChat(); events = [];
    S.drawer = { kind: 'order', id: o.id, back };
    d.onClose = () => { closeChat(); S.drawer = null; };
    d.open('o' + o.id);
    // Back from a panel opened from this order returns here (order-ui.js getDrawer, 6 Dec 2026).
    d.save = () => ({ label: orderName(o), restore: () => openOrder(o.id) });
    d.body.innerHTML = '<div data-d-info style="display:grid;gap:16px"></div><section><h3 class="sec-title">Messages with the client</h3><div data-d-chat></div></section>';
    markSeen(o); invoiceFiles=[];fillOrder(o);
    api('/admin/invoices?clientId='+o.clientId).then(r=>{if(S.drawer?.kind==='order'&&S.drawer.id===o.id){invoiceFiles=r.invoices;fillOrder(o,true);}}).catch(ex=>toast(ex.message));
    chatCtl = UI.chat($('[data-d-chat]', d.body), { orderId: o.id, role: 'admin', readOnly: !!o.archived, onLoad: data => {
      events = data.events || [];
      const cur = [...S.orders,...S.archivedOrders].find(x => x.id === o.id);
      const hadUnread=cur?.unreadMessages,oldCount=cur?.messages;UI.syncConversation(cur,data);
      if (cur && (hadUnread || oldCount!==cur.messages)) { cur.unreadMessages = 0; renderKpis(); renderList(); tell({ type: 'dl-followups', unread: unreadTotal() }); }
      if (cur && S.drawer?.kind === 'order' && S.drawer.id === cur.id) fillOrder(cur, true);
    } });
    if (focus === 'chat') setTimeout(() => { $('[data-d-chat]', d.body)?.scrollIntoView({ block: 'start' }); chatCtl?.focus(); }, 320);
  }
  function fillOrder(o, soft) {
    const d = UI.getDrawer();
    d.head.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><h2>${esc(orderName(o))}</h2>${UI.pill(o.status)}${UI.delayTag(o)}</div><p><bdi>${esc(clientName(o.clientId))}</bdi> · <span>ordered</span> ${esc(o.orderDate ? window.DL.isoDay(o.orderDate) : fullDate(o.createdAt))} · <span>to ${esc(place(o.destination))}</span></p><p><span>Added</span> ${esc(fullDate(o.createdAt))}</p>`;
    const info = $('[data-d-info]', d.body); if (!info) return;
    if (soft && $('[name=invoiceFile]',info)?.files.length) return;
    if (soft && info.contains(document.activeElement) && document.activeElement.matches('input')) return;
    if (o.archived) {
      info.innerHTML = `<section class="card card-pad"><h3 class="sec-title">Archived order</h3><p>This order is hidden from normal order lists. Billing and payment history are preserved.</p><p><span>Archived at</span> ${esc(fullDate(o.archivedAt))}</p>${UI.activity(events)}</section>`;
      d.foot.innerHTML = `<button type="button" class="btn btn-primary" data-restore-order="${o.id}">Restore order</button>`;
      return;
    }
    info.innerHTML = `
      <section class="card card-pad">${UI.delayNote(o)}${UI.cancelDeclinedNote(o)}${UI.tracker(o, events)}</section>
      ${foldCard('op-media', 'Product photos &amp; link', `${(o.photos || []).length ? `<span>${(o.photos || []).length === 1 ? '1 photo' : o.photos.length + ' photos'}</span>` : '<span>No photo yet</span>'}${o.etsyUrl ? ' · <span>link</span>' : ''}`, productMedia(o, { removable: true, canAdd: (o.photos || []).length < 8 }), ' data-d-media')}
      <section class="card card-pad"><h3 class="sec-title op-status-h"><span>Update status</span><button type="button" class="btn btn-ghost btn-sm" data-remind-supplier="${esc((o.orderRef || '').replace(/^#/, ''))}">Remind supplier</button></h3>
        ${o.status==='cancelled' ? '<p class="note">This order is cancelled. Choose a status to reopen it; its cancellation fee is then removed.</p>' : ''}
        ${o.status==='cancelled' && (cx => cx?.detail === 'Cancellation approved' && !events.some(e => e.kind === 'status' && e.createdAt > cx.createdAt))(events.filter(e => e.kind === 'cancellation').at(-1)) ? `<div class="cancel-row undo-cx"><button type="button" class="btn" data-undo-cancel="${o.id}">Undo approval</button><small class="dim">Back to the client’s cancellation request, with no cancellation fee.</small></div>` : ''}
        <div class="status-btns">${ADMIN_STATUSES.map(s => `<button type="button" class="t-${s}${s === o.status ? ' on' : ''}" data-set-status="${s}" data-id="${o.id}">${UI.LABEL[s]}</button>`).join('')}${o.status === 'cancellation_requested' ? '' : `<button type="button" class="t-cancelled${o.status === 'cancelled' ? ' on' : ''}"${o.status === 'cancelled' ? '' : ` data-cancel-window="${o.id}" aria-haspopup="dialog"`}>${UI.LABEL.cancelled}</button>`}</div>
        <form class="track-form" data-track-form="${o.id}"><div class="track-fields"><label class="field"><span>Tracking number</span><input name="trackingNumber" maxlength="120" value="${esc(o.trackingNumber)}" placeholder="e.g. LX123456789CN"></label><label class="field"><span>Courier</span><input name="courier" maxlength="60" list="dl-couriers" value="${esc(o.courier)}" placeholder="e.g. Yanwen"></label><datalist id="dl-couriers">${String(S.ov.settings.couriers || '').split('\n').filter(Boolean).map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>${o.domesticTracking ? `<p class="dom-track"><span>Domestic tracking in China (from the supplier sheet)</span> <b data-no-i18n>${esc(o.domesticTracking)}</b></p>` : ''}<div class="form-actions"><button class="btn" type="submit">Save tracking</button><button type="button" class="btn" data-tracking-update="${o.id}">Tracking update received</button>${o.trackingNumber ? `<a class="btn btn-ghost" href="${trackingUrl(o.trackingNumber)}" target="_blank" rel="noopener">${ic('ext')}Track</a>` : ''}</div></form>
      </section>
      ${foldCard('op-store', 'Store', `<span data-no-i18n>${esc(S.stores.find(s => s.id === o.storeId)?.name || '')}</span>`, `<label class="field"><span>Move to another store</span><select data-move-order="${o.id}">${S.stores.filter(s=>s.clientId===o.clientId&&(!s.archived||s.id===o.storeId)).map(s=>`<option value="${s.id}"${s.id===o.storeId?' selected':''}>${esc(s.name)}</option>`).join('')}</select></label>`)}
      ${adminClaimCard(S.claims.find(c=>c.orderId===o.id))}
      ${o.revision && ['open', 'offered'].includes(o.revision.status) ? (r => `<section class="card card-pad rev-admin" data-rev-admin><h3 class="sec-title">Cost revision requested</h3><div class="money-rows"><div><span>Client’s competitor price</span><span><b data-no-i18n>${r.items ? `<bdi dir="ltr">${esc(r.items)}</bdi>` : money(r.competitorPrice)}</b></span></div><div><span>Client pays now</span><span data-no-i18n>${money(o.price)}</span></div>${r.offeredCost != null ? `<div class="total"><span>Supplier’s new cost (sheet)</span><span><b data-no-i18n>${money(r.offeredCost)}</b> <small class="dim">→ <span>client pays</span> <span data-no-i18n>${money(r.offeredCost + (o.commission || 0))}</span></small></span></div>` : '<div><span>Supplier’s new cost</span><span class="dim">Waiting for the supplier in the sheet</span></div>'}</div>${r.offeredCost != null ? `<p class="note rev-why">${r.offeredCost + (o.commission || 0) >= o.price ? 'Not lower than what the client pays now, so it waits for you.' : 'More than half off: check it isn’t a typo before you approve.'}</p>` : '<p class="dim rev-why">A lower cost from the supplier is approved automatically. The supplier can type NO in the sheet if it can’t be lower.</p>'}${r.note ? `<p class="note" data-no-i18n>${esc(r.note)}</p>` : ''}<form class="form-grid rev-answer" data-rev-answer="${o.id}" novalidate><label class="field"><span>New supplier cost (USD) <small>our fee is added</small></span><span class="money"><input name="cost" type="number" min="0" step="0.01" inputmode="decimal" value="${r.offeredCost ?? ''}"></span></label><label class="field"><span>Reply to the client <small>optional</small></span><input name="reply" maxlength="1000"></label><div class="full form-actions"><a class="btn" href="${revisionWhatsApp(o, r)}" target="_blank" rel="noopener" data-rev-wa>${ic('chat')}Tell the supplier on WhatsApp</a><button type="button" class="btn" data-rev-keep="${o.id}">Keep the price</button><button type="submit" class="btn btn-primary">Approve new cost</button></div></form></section>`)(o.revision) : ''}
      ${o.status==='cancellation_requested' ? `<section class="card card-pad"><h3 class="sec-title">Cancellation request</h3><p data-no-i18n>${esc(o.cancellationReason)}</p>${o.supplierCancelFee != null ? `<p class="note cancel-sup"><span>Supplier's cancellation fee (from the sheet)</span>: <b data-no-i18n>${money(o.supplierCancelFee)}</b></p>` : '<p class="note cancel-sup">No cancellation fee from the supplier yet.</p>'}${o.cancelReply ? `<p class="note cancel-sup cancel-no"><b>Supplier can’t cancel</b>: <span data-no-i18n dir="auto">${esc(o.cancelReply.why)}</span> <small class="dim" data-no-i18n>${esc(o.cancelReply.by)} · ${esc(fullDate(o.cancelReply.at))}</small></p>` : ''}<div class="cancel-row"><button type="button" class="btn btn-danger" data-cancel-window="${o.id}" aria-haspopup="dialog">Approve cancellation…</button><button type="button" class="btn" data-cancel-decision="reject" data-id="${o.id}">Reject cancellation</button><button type="button" class="btn btn-ghost" data-remind-supplier="${esc((o.orderRef || '').replace(/^#/, ''))}">Remind supplier</button>${nextCancel(o)}</div></section>` : ''}
      ${(r => foldCard('op-receipts', 'Receipts', r.length ? `<span>${r.length === 1 ? '1 receipt' : r.length + ' receipts'}</span>` : '<span>None yet</span>', adminInvoiceLinks(r) + invoiceForm(o.clientId, o.id)))(invoiceFiles.filter(f => f.orderIds.includes(o.id)))}
      ${o.quotedUnitPrice!=null ? `<section class="card card-pad"><span>Fixed unit quote</span> <b>${money(o.quotedUnitPrice)}</b> × ${o.quantity} = <b>${money(o.price)}</b></section>` : billHTML(o)}
      ${foldCard('op-details', 'Details', `<span data-no-i18n>${esc(o.buyerName || '')}</span>${o.destination ? ` · <span>${esc(place(o.destination))}</span>` : ''}`, `<dl class="kv">
        <div><dt>Client</dt><dd><button type="button" class="back" style="margin:0" data-open-client="${o.clientId}">${esc(clientName(o.clientId))}</button></dd></div><div><dt>Order number</dt><dd>${esc(o.orderRef) || '—'}${o.source === 'etsy-csv' ? ' <span class="st" style="--tone:var(--blue);text-transform:none">From Etsy file</span>' : ''}</dd></div>
        <div><dt>Order date</dt><dd>${esc(window.DL.isoDay(o.orderDate)) || fullDate(o.createdAt)}</dd></div><div><dt>Customer paid</dt><dd>${customerPaid(o)}</dd></div>
        ${o.itemTitle ? `<div class="full"><dt>Product</dt><dd>${esc(o.itemTitle)}</dd></div>` : ''}<div><dt>Quantity</dt><dd>${esc(o.quantity || 1)}</dd></div><div><dt>SKU / listing ID</dt><dd>${esc(o.sku) || '—'}</dd></div>
        ${o.variant ? `<div class="full"><dt>Variation / personalization</dt><dd style="white-space:pre-line">${esc(o.variant)}</dd></div>` : ''}
        ${o.competitorPrice ? `<div class="full"><dt>Competitor price <small>from the client</small></dt><dd data-no-i18n><bdi>${esc(o.competitorPrice)}</bdi></dd></div>` : ''}
        
        <div class="full"><dt>Recipient</dt><dd>${esc(o.buyerName) || '—'}</dd></div>
        <div class="full"><dt>Delivery address &amp; phone</dt><dd style="white-space:pre-line">${DL.addressLines(o, o.destination ? place(o.destination) : '', false).map(esc).join('\n') || '—'}</dd><button type="button" class="btn btn-sm" data-copy="${esc(DL.addressLines(o, o.destination ? place(o.destination) : '', true).join('\n'))}">Copy full address</button></div><div><dt>Country</dt><dd>${esc(place(o.destination))}</dd></div>
        <div><dt>Product type</dt><dd>${esc(shortCat(o.category))}</dd></div><div><dt>Weight</dt><dd>${o.weightKg != null ? esc(o.weightKg) + ' kg' : 'Not entered yet'}</dd></div><div><dt>Last update</dt><dd>${esc(fullDate(o.updatedAt))}</dd></div>
        <div><dt>Google Sheet</dt><dd>${o.sheetSyncStatus === 'synced' ? 'Synced' : o.sheetSyncStatus === 'error' ? 'Needs retry' : 'Waiting to sync'}</dd></div>
        ${o.sheetSyncError ? `<div class="full"><dt>Sheet sync note</dt><dd>${esc(o.sheetSyncError)}</dd></div>` : ''}
        ${o.taxNumber ? `<div class="full"><dt>Tax number</dt><dd data-no-i18n>${esc(o.taxNumber)}</dd></div>` : ''}${o.giftMessage ? `<div class="full"><dt>Gift message</dt><dd data-no-i18n style="white-space:pre-line">${esc(o.giftMessage)}</dd></div>` : ''}
        ${o.notes ? `<div class="full"><dt>Client’s notes</dt><dd>${esc(o.notes)}</dd></div>` : ''}</dl>`)}
      ${foldCard('op-fee', 'Fee on this order', `<span data-no-i18n>${money(o.commission)}</span>`, `<form class="form-grid" data-fees-form="${o.id}" novalidate>
        <label class="field"><span>Fee <small>kept in the client’s price</small></span><span class="money"><input name="commission" type="number" min="0" step="0.01" inputmode="decimal" value="${Number(o.commission||0).toFixed(2)}"></span></label>
        <p class="note full" style="margin:0">Changes only this order. The default fee in Fees &amp; settings and each client’s own fee apply to new orders.</p>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save fee</button><p class="form-msg" data-fees-msg style="margin:0"></p></div></form>`)}
      ${holdCard(o)}<section class="card card-pad"><h3 class="sec-title">Money</h3><div class="money-rows">
        ${o.supplierCost != null ? `<div><span>Supplier total <span class="dim">(from supplier sheet)</span></span><span>${money(o.supplierCost)}</span></div>` : ''}
        <div><span>Product cost <span class="dim">(fee included)</span></span><span>${money(o.productCost)}</span></div><div><span>Shipping fee</span><span>${money(o.shippingFee)}</span></div>
        <div class="total"><span>Client pays</span><span>${money(o.price)}</span></div>
        <div><span>Payment</span><span>${o.paymentId ? `<span class="pay-tag paid">Paid</span> <small class="dim" data-no-i18n>${esc(window.DLPayOrders.day(o.paidAt))}</small>` : window.DLPayOrders.state(o) === 'held' ? '<span class="pay-tag held">On hold</span> <small class="dim">not on the bill yet</small>' : window.DLPayOrders.state(o) === 'unpaid' ? (o.coveredByCredit ? '<span class="pay-tag credit">Covered by credit</span>' : '<span class="pay-tag unpaid">Not paid</span>') : '<span class="dim">No bill yet</span>'}</span></div>${o.priceSource === 'saved' ? '<p class="note" style="margin:6px 0 0">Priced automatically from an earlier order of this client (same store, product, variation, country and quantity). The supplier can change the total cost in the sheet.</p>' : ''}
        <div><span>Customer paid client</span><span>${customerPaid(o)}</span></div><div><span>Client’s profit</span><span class="${o.profit != null && o.profit > 0 ? 'pos' : o.profit != null && o.profit < 0 ? 'neg' : ''}">${needsCost(o) ? 'Pending costs' : o.profit == null ? ((o.currency || 'USD') !== 'USD' && o.earned != null ? '<span class="dim">Not in USD</span>' : '<span class="dim">Needs the Etsy earnings</span>') : money(o.profit)}</span></div></div>
        ${(p => `<div class="split"><div><small>Fee on this order</small><b>${money(p.fee)}</b></div><div><small>From the supplier</small><b>${money(p.share)}</b></div><div><small>Profit</small><b class="pos" data-order-profit>${money(p.total)}</b></div></div>`)(orderProfitParts(o))}</section>
      ${UI.activity(events)}`; // history last: what needs doing comes first (Erwin, 7 Nov 2026)
    bindBill(o);
    d.foot.innerHTML = `<button type="button" class="btn" data-edit-order="${o.id}">${ic('edit')}Edit order</button><button type="button" class="btn" data-open-client="${o.clientId}">Open client</button><button type="button" class="btn btn-danger" data-archive-order="${o.id}">Archive order</button>`;
  }

  function subscriptionHTML(c) {
    const sub = c.subscription || {}, price = sub.price ?? Number(S.ov.settings.subscription_price ?? 29);
    const opt = (v, l) => `<option value="${v}"${(sub.status || 'trial') === v ? ' selected' : ''}>${l}</option>`;
    return `<section class="card card-pad"><h3 class="sec-title">Subscription</h3>
      <p class="muted" style="margin:0 0 12px;font-size:14px">First month free, then ${esc(shekels(price))} / month. The client sees this in their portal. “On the bill” adds it to the client’s bill every month after the free month, at ${sub.billUsd ? esc(money(sub.billUsd)) : 'the $ amount set in Settings'}; otherwise nothing is charged or blocked automatically.</p>
      <form class="form-grid" data-sub-form="${c.id}" novalidate>
        <label class="field"><span>Status</span><select name="subStatus">${opt('trial', 'Free month (trial)')}${opt('active', 'Active (paying)')}${opt('bill', 'On the bill (added every month)')}${opt('overdue', 'Overdue')}${opt('cancelled', 'Cancelled')}</select></label>
        <label class="field"><span>Last payment <small>optional</small></span><input name="subLastPayment" type="date" value="${esc(sub.lastPayment || '')}"></label>
        <label class="field"><span>Trial start</span><input name="trialStart" type="date" value="${esc(sub.trialStart || '')}"></label>
        <label class="field"><span>Trial end <small>1 month after start</small></span><input name="trialEnd" type="date" value="${esc(sub.trialEnd || '')}"></label>
        <div class="full" style="display:flex;gap:10px;align-items:center"><button class="btn btn-primary" type="submit">Save subscription</button><p class="form-msg" data-sub-msg></p></div></form></section>`;
  }
  document.addEventListener('change', e => {
    const el = e.target; if (!el.matches?.('[data-sub-form] [name=trialStart]') || !el.value) return;
    el.form.trialEnd.value = addMonthIso(el.value);
  });
  const addMonthIso = iso => { const [y, m, d] = iso.split('-').map(Number); const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10); };

  // Bill an order right from its panel: product type + weight (and size) → shipping fee from our rates,
  // plus product cost (our hidden fee included) = what the client pays. Saves onto the order.
  function billHTML(o) {
    const v2 = x => (x != null ? Number(x).toFixed(2) : '');
    const rated = !!RATES[o.destination];
    // Open while the order still needs a cost; once billed it folds to one line (7 Nov 2026: shorter order view).
    const form = `
      <form class="form-grid bill-form" data-bill-form="${o.id}" novalidate>
        <label class="field"><span>Product type</span><select name="category">${categoryOptions(o.category || 'general')}</select></label>
        <label class="field"><span>Weight (kg)</span><input name="weightKg" type="number" min="0" step="0.01" inputmode="decimal" placeholder="e.g. 0.25" value="${o.weightKg ?? ''}"></label>
        <div class="field full"><span>Size L × W × H (cm) <small>optional · big, light boxes are charged by size</small></span><div class="dims"><input name="l" type="number" min="0" placeholder="L" aria-label="Length"><input name="w" type="number" min="0" placeholder="W" aria-label="Width"><input name="h" type="number" min="0" placeholder="H" aria-label="Height"></div></div>
        <label class="field"><span>Product cost <small>fee included</small></span><span class="money"><input name="productCost" type="number" min="0" step="0.01" inputmode="decimal" value="${v2(o.productCost)}"></span></label>
        <label class="field"><span>Shipping fee <small data-bill-hint></small></span><span class="money"><input name="shippingFee" type="number" min="0" step="0.01" inputmode="decimal" value="${v2(o.shippingFee)}"></span></label>
        <div class="full calc-out bill-out" data-bill-out></div>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save bill</button><p class="form-msg" data-bill-msg style="margin:0"></p></div>
        ${rated ? '' : `<p class="note full" style="margin:0">No shipping rate saved for ${esc(place(o.destination))} yet — type the shipping fee.</p>`}
      </form>`;
    return needsCost(o) ? `<section class="card card-pad"><h3 class="sec-title">Bill this order</h3>${form}</section>` : foldCard('op-bill', 'Bill this order', `<span>Billed</span> <span data-no-i18n>${money(o.price)}</span>`, form);
  }
  function bindBill(o) {
    const f = $(`[data-bill-form="${o.id}"]`); if (!f) return;
    let auto = null;
    const upd = () => {
      const q = quote({ country: o.destination, category: f.category.value, weightKg: f.weightKg.value, lengthCm: f.l.value, widthCm: f.w.value, heightCm: f.h.value, divisor: divisor() });
      const qs = q ? q.total.toFixed(2) : null;
      if (q && (f.shippingFee.value === '' || f.shippingFee.value === auto)) { f.shippingFee.value = qs; auto = qs; }
      $('[data-bill-hint]', f).innerHTML = !q ? '' : f.shippingFee.value === qs ? 'from our rates' : `<button type="button" class="back" style="margin:0" data-bill-use="${qs}">use ${money(q.total)}</button>`;
      const pc = parseFloat(f.productCost.value), sh = parseFloat(f.shippingFee.value), have = Number.isFinite(pc) || Number.isFinite(sh);
      $('[data-bill-out]', f).innerHTML = `<small>Client pays</small><strong>${have ? money((pc || 0) + (sh || 0)) : '—'}</strong><div class="bd">${q ? `Shipping: ${q.chargeable} kg${q.usedVolumetric ? ' (by size)' : ''} × ${money(q.perKg)}/kg + ${money(q.registration)} registration${q.euTax ? ` + ${money(q.euTax)} EU tax` : ''}${q.peak ? ' · Q4 peak rate' : ''}${q.estimated ? ' · estimated rate' : ''}` : 'Enter the weight to work out shipping from our rates.'}${Number.isFinite(pc) ? ` · Product ${money(pc)}` : ''}</div>`;
    };
    f.addEventListener('input', e => { if (e.target.name === 'shippingFee') auto = null; upd(); });
    f.addEventListener('change', upd);
    f.addEventListener('click', e => { const u = e.target.closest('[data-bill-use]'); if (u) { f.shippingFee.value = u.dataset.billUse; auto = f.shippingFee.value; upd(); } });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-bill-msg]', f);
      if (f.productCost.value === '' && f.shippingFee.value === '') { m.textContent = 'Enter the product cost and shipping fee.'; m.className = 'form-msg err'; return; }
      const body = { category: f.category.value, weightKg: f.weightKg.value === '' ? null : f.weightKg.value,
        productCost: f.productCost.value === '' ? null : f.productCost.value, shippingFee: f.shippingFee.value === '' ? null : f.shippingFee.value };
      const btn = $('[type=submit]', f); if (btn.disabled) return; btn.disabled = true;
      try {
        await api('/orders/' + o.id, { method: 'PUT', body });
        document.activeElement?.blur(); await loadAll(); renderList(); renderKpis();
        const cur = [...S.orders,...S.archivedOrders].find(x => x.id === o.id); if (cur) fillOrder(cur);
        toast('Bill saved. ' + money(cur?.price) + ' added to what ' + (clientName(o.clientId) || 'the client') + ' owes.');
      } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; btn.disabled = false; }
    });
    upd();
  }

