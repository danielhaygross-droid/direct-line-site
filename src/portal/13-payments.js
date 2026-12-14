  // ---------- Payments: date filter (14 Dec 2026, the last part of Erwin's date filter; supplier #333, admin #334) ----------
  // The shared picker (dist/p/date-filter.js, window.DLDates) at the top of Payments. When it narrows anything, a small card
  // adds up what happened in those dates (orders placed + what the client owes for them, payments, cancelled orders and the
  // money back), and the payment list, the cancelled orders and the orders not paid yet follow the dates, each tagged with
  // them. The account statement, "To pay" and the credit stay all time (tagged "All time"). Clients only: never our fee,
  // profit, supplier cost or "without our fee" here. Orders go by the day the client sees on them (dateKey), payments by
  // the day paid, cancelled orders by the day cancelled, refunds by the day sent. State: S.pdates (00-start.js); events in
  // 16-events.js (pdEvent).
  const pdLang = () => { const he = window.DLi18n?.lang === 'he'; return { t: he ? window.DLi18n.t : s => s, locale: he ? 'he-IL' : 'en-GB' }; };
  const pdOn = () => window.DLDates.active(S.pdates);
  const pdNoon = d => Date.parse(d + 'T12:00:00') / 1000;
  const pdOrderIn = o => window.DLDates.matchDay(window.DLClientStoreMath.dateKey(o), S.pdates);
  const pdIn = sec => window.DLDates.match(sec, S.pdates);
  // The period tag on a list header, and the "All time" tag on what stays all time (nothing while the filter is off).
  const pdTag = () => (pdOn() ? ` <span class="tag df-tag" data-df-tag data-no-i18n>${esc(window.DLDates.label(S.pdates, pdLang()))}</span>` : '');
  const pdAll = () => (pdOn() ? ` <span class="tag df-all" data-df-all data-no-i18n>${esc(pdLang().t('All time'))}</span>` : '');
  const pdPayments = () => (pdOn() ? S.payments.filter(p => pdIn(p.paidAt)) : S.payments);
  // The cancelled orders (and refunds) in the picked dates; all of them while the filter is off.
  function pdCancelled() {
    const c = S.cancelled || { orders: [], refunds: [] };
    if (!pdOn()) return { orders: c.orders || [], refunds: c.refunds || [] };
    return { orders: (c.orders || []).filter(o => window.DLDates.matchDay(o.day, S.pdates)), refunds: (c.refunds || []).filter(r => pdIn(r.refundedAt)) };
  }
  // What the picked dates add up to. Cents, so the card and the lists give the same numbers.
  function pdTotals() {
    const PO = window.DLPayOrders, placed = S.orders.filter(o => !o.archived && pdOrderIn(o)), pays = pdPayments(), cx = pdCancelled().orders;
    const paidCx = cx.filter(o => o.paid > 0);
    return { placed: placed.length, placedC: placed.reduce((n, o) => n + PO.dueCents(o, S.adjustments), 0), paid: pays.length, paidC: pays.reduce((n, p) => n + Math.round(p.amount * 100), 0),
      cancelled: cx.length, cancelledPaid: paidCx.length, backC: paidCx.reduce((n, o) => n + Math.round(o.back * 100), 0) };
  }
  function datesCard() {
    const c = S.cancelled || {}, secs = [...S.orders.filter(o => !o.archived).map(o => pdNoon(window.DLClientStoreMath.dateKey(o))), ...S.payments.map(p => p.paidAt),
      ...(c.orders || []).map(o => pdNoon(o.day)), ...(c.refunds || []).map(r => r.refundedAt)];
    return `<section class="card card-pad pd-dates" data-dates-card><h3 class="sec-title">Dates</h3>${window.DLDates.html(S.pdates, secs, pdLang())}</section>`;
  }
  // "In the dates you picked": only while the filter narrows something. No fee, profit or supplier cost (clients).
  function periodCard() {
    if (!pdOn()) return '';
    const T = pdTotals(), n = (k, one, many) => `<span data-no-i18n>${k}</span> <span>${k === 1 ? one : many}</span>`;
    const tile = (key, label, amountC, sub) => `<div class="pd-tile" data-pd="${key}"><small>${label}</small><b data-no-i18n>${amountC == null ? '' : money(amountC / 100)}</b><span>${sub}</span></div>`;
    return `<section class="card card-pad pd-period" data-df-sum><div class="pd-head"><h3 class="sec-title">In the dates you picked</h3>${pdTag()}</div>
      <p class="muted pd-sub">Only what happened in these dates. Your account statement and what you have to pay stay all time.</p>
      <div class="pd-tiles">${tile('placed', 'Orders placed', T.placedC, n(T.placed, 'order', 'orders'))}${tile('paid', 'Paid', T.paidC, n(T.paid, 'payment', 'payments'))}
        <div class="pd-tile" data-pd="cancelled"><small>Cancelled orders</small><b data-no-i18n>${T.cancelled}</b><span>${T.cancelledPaid ? `<span data-no-i18n>${T.cancelledPaid}</span> <span>were paid</span>` : '<span>none were paid</span>'}</span></div>
        ${tile('back', 'Back from cancelled orders', T.backC, n(T.cancelledPaid, 'paid order', 'paid orders'))}</div></section>`;
  }
  // The cancelled orders of the picked dates (the all-time box with the credit calculation shows while the filter is off).
  function cancelledInDates() {
    const { orders, refunds } = pdCancelled(), usd = v => `<bdi dir="ltr">${money(v)}</bdi>`, day = window.DLPayOrders.day, { t } = pdLang();
    // data-label heads each value when a phone shows a row as a small stacked card (attributes are not translated, so t()).
    const L = k => ` data-label="${esc(t(k))}"`;
    const sumC = f => orders.reduce((n, o) => n + Math.round(f(o) * 100), 0);
    const rows = orders.map(o => `<tr data-pd-cx="${o.id}"><td class="wide"><button type="button" class="link-btn" data-open-order="${o.id}"><bdi data-no-i18n>${esc(o.orderRef || '#' + o.id)}</bdi></button>${o.store ? `<small data-no-i18n>${esc(o.store)}</small>` : ''}</td>
      <td${L('Cancelled on')} data-no-i18n>${esc(day(o.day))}</td><td class="num"${L('Paid')} data-no-i18n>${o.paid ? usd(o.paid) : '—'}</td><td class="num"${L('Fee')} data-no-i18n>${o.fee ? usd(o.fee) : '—'}</td><td class="num"${L('Back')} data-no-i18n><b>${o.paid ? usd(o.back) : '—'}</b></td></tr>`).join('');
    const back = orders.filter(o => o.paid > 0).reduce((n, o) => n + Math.round(o.back * 100), 0);
    const refundRows = refunds.map(r => `<div class="cx-refund" data-pd-refund><span data-no-i18n>${esc(day(r.refundedAt))}</span><b data-no-i18n>${usd(r.amount)}</b><span data-no-i18n>${esc([r.method, r.note].filter(Boolean).join(' · '))}</span></div>`).join('');
    return `<section class="card card-pad cx-box pd-cx" data-cancelled-box data-pd-cancelled><div class="pd-head"><h3 class="sec-title">Cancelled orders</h3>${pdTag()}</div>
      ${orders.length ? `<div class="table-wrap"><table class="tbl stack pd-cx-tbl"><thead><tr><th>Order</th><th>Cancelled on</th><th class="num">Paid</th><th class="num">Fee</th><th class="num">Back</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr data-pd-cx-total><td class="wide"><b><span data-no-i18n>${orders.length}</span> <span>${orders.length === 1 ? 'order' : 'orders'}</span></b></td><td class="hide-sm"></td><td class="num"${L('Paid')} data-no-i18n>${usd(sumC(o => o.paid) / 100)}</td><td class="num"${L('Fee')} data-no-i18n>${usd(sumC(o => o.fee) / 100)}</td><td class="num"${L('Back')} data-no-i18n><b data-pd-back>${usd(back / 100)}</b></td></tr></tfoot></table></div>`
        : '<p class="muted" data-pd-none>No cancelled orders in these dates.</p>'}
      ${refundRows ? `<h4 class="cx-sub">Refunds</h4><div class="cx-refunds">${refundRows}</div>` : ''}
      <p class="note">The credit on your account stays all time: pick All time to see how it adds up.</p></section>`;
  }
  // ---------- payments ----------
  // "How to pay" box: bank details from admin settings, each with a Copy button (item #5).
  function bankRows() {
    const b = S.me.settings || {}, user = S.me.username || '';
    const rows = [['Currency', b.bank_currency], ['Account holder name', b.bank_holder], ['Account number', b.bank_account], ['ACH routing number', b.bank_ach],
      ['Wire routing number', b.bank_wire], ['SWIFT/BIC', b.bank_swift], ['Bank name', b.bank_name], ['Bank address', b.bank_address]].filter(r => r[1]);
    if (!rows.length) return '';
    const line = (label, shown, copy) => `<div class="pay-row"><span>${label}</span><b data-no-i18n>${esc(shown)}</b><button type="button" class="btn btn-sm" data-copy="${esc(copy)}">${ic('copy')}Copy</button></div>`;
    return `<div class="pay-rows">${rows.map(([l, v]) => line(l, v, v)).join('')}
        ${user ? `<div class="pay-row"><span>Payment reference</span><b><span data-no-i18n>${esc(user)}</span><small>${esc(b.bank_reference || 'Use your Direct Line username as the reference')}</small></b><button type="button" class="btn btn-sm" data-copy="${esc(user)}">${ic('copy')}Copy</button></div>` : ''}</div>`;
  }
  const confirmationCards = () => S.transfers.map(t => `<div class="confirmation-row"><div><b>${money(t.amount)}</b> <span class="muted" data-no-i18n>${esc(t.date)}</span><p><a href="/api/portal/files/${t.id}${/\.(png|jpe?g|webp|gif)$/i.test(t.filename||'') ? '?inline=1" data-photo="1' : ''}" target="_blank" rel="noopener"><span>Open confirmation</span> <small data-no-i18n>${esc(t.filename)}</small></a></p>${t.orderIds?.length ? `<small class="dim"><span>Orders you ticked:</span> ${t.orderIds.length}</small>` : ''}</div><span class="tag">${t.status === 'recorded' ? 'Recorded' : t.status === 'archived' ? 'Payment archived' : 'Pending review'}</span></div>`).join('');
  // Billed orders that are not paid yet (all stores), oldest first.
  const unpaidOrders = () => S.orders.filter(o => window.DLPayOrders.state(o, S.adjustments) === 'unpaid').sort((a, b) => window.DLClientStoreMath.dateKey(a).localeCompare(window.DLClientStoreMath.dateKey(b)) || a.createdAt - b.createdAt || a.id - b.id);
  const unpaidCents = () => unpaidOrders().reduce((n, o) => n + window.DLPayOrders.dueCents(o, S.adjustments), 0);
  // Erwin, 5 Nov 2026: what the client already has with us (cancelled-order credit, money not matched to an order) comes
  // off what they send, so "Send the total" = Balance due when every order is ticked.
  const creditCents = () => window.DLPayOrders.creditCents(unpaidCents(), S.me.summary?.outstanding || 0);
  const toSendCents = (sum = unpaidCents()) => Math.max(0, sum - creditCents());
  // Short "N orders not paid yet · $X  [Pay for orders]" line for Home and Orders (nothing when all is paid).
  function payStrip() {
    // Orders credit already pays for are not counted (QA 19 Nov 2026: Home said 11 not paid, Payments 9 + 2 covered by credit).
    const list = unpaidOrders().filter(o => !o.coveredByCredit); if (!list.length || S.me.preview || !toSendCents()) return '';
    // Reminder (portal review, 28 Oct 2026): once the oldest unpaid order is more than 14 days old the strip turns red and
    // says since when. Only a reminder: nothing is blocked or charged.
    const oldest = list.map(o => window.DLClientStoreMath.dateKey(o)).sort()[0], days = oldest ? Math.floor((Date.now() - Date.parse(oldest + 'T12:00:00Z')) / 864e5) : 0, late = days > 14, rem = S.me.payReminder;
    return `<a class="pay-strip${late || rem ? ' late' : ''}" href="#/payments?pay=1" data-pay-go><span class="pay-strip-ic">${ic('wallet')}</span><span class="pay-strip-txt">${rem ? `<em class="pay-strip-remind" data-pay-reminder>Reminder from Direct Line: please pay your bill</em>${rem.note ? `<em class="pay-strip-remind note"><bdi data-no-i18n>${esc(rem.note)}</bdi></em>` : ''}` : ''}<b>${list.length} ${list.length === 1 ? 'order' : 'orders'} not paid yet</b><small>${money(toSendCents() / 100)}${late ? ` · <span>oldest from</span> <span data-no-i18n>${esc(window.DLPayOrders.day(oldest))}</span> (<span>${days} days ago</span>)` : ''}</small></span><span class="btn btn-primary btn-sm">Pay for orders</span></a>`;
  }
  // "Not paid yet": the orders still to pay, so the client can see what the balance is made of (preview mode only;
  // clients get the same list as step 1 of "Pay for your orders").
  function unpaidCard() {
    // With dates picked (14 Dec 2026) the list follows them, is tagged with them and shows for every client, open.
    const list = sortList(unpaidOrders().filter(o => !pdOn() || pdOrderIn(o)), 'portal-unpaid', UNPAID_SORTS);
    if (!list.length) return pdOn() ? `<section class="card card-pad unpaid-card" data-unpaid><div class="pd-head"><h3 class="sec-title">Not paid yet</h3>${pdTag()}</div><p class="muted" data-pd-none>Nothing in these dates.</p></section>` : '';
    const due = list.reduce((n, o) => n + window.DLPayOrders.dueCents(o, S.adjustments), 0) / 100;
    return `<details class="card card-pad unpaid-card" data-unpaid${S.unpaidOpen || pdOn() ? ' open' : ''}><summary><h3 class="sec-title">Not paid yet</h3>${pdTag()}<span class="muted"><b data-no-i18n>${list.length}</b> <span>${list.length === 1 ? 'order' : 'orders'}</span> · <b data-no-i18n data-pd-unpaid-sum>${money(due)}</b></span></summary>
      ${list.length > 1 ? `<div class="list-sort">${sortPick('portal-unpaid', UNPAID_SORTS)}</div>` : ''}<div class="po-list read">${list.map(o => `<a class="po-row" href="#/orders" data-open-order="${o.id}"><span class="po-main"><b data-no-i18n>${esc(orderName(o))}</b><small><span data-no-i18n>${esc(window.DLPayOrders.day(window.DLClientStoreMath.dateKey(o)))}</span>${o.buyerName ? ` · <span data-no-i18n>${esc(o.buyerName)}</span>` : ''}</small></span><b class="po-amt">${money(window.DLPayOrders.dueCents(o, S.adjustments) / 100)}</b></a>`).join('')}</div>
      <p class="note" style="margin:10px 0 0">An order shows as paid once Direct Line records your payment for it.</p></details>`;
  }
  // "Not due yet" (Erwin, 6 Dec 2026): orders on hold while their final price is checked. They are not in Balance due,
  // Send the total or the checklist; the client gets a notice when the price is final.
  function heldCard() {
    const PO = window.DLPayOrders, list = S.orders.filter(o => !o.archived && PO.state(o, S.adjustments) === 'held').sort((a, b) => window.DLClientStoreMath.dateKey(a).localeCompare(window.DLClientStoreMath.dateKey(b)) || a.id - b.id); if (!list.length) return '';
    return `<section class="card card-pad held-card" data-held-card><h3 class="sec-title">Not due yet: price being checked</h3>
      <p class="muted">${list.length === 1 ? 'This order is' : 'These orders are'} not part of your balance. Don’t pay for ${list.length === 1 ? 'it' : 'them'} yet: we’ll let you know when the final price is ready.</p>
      <div class="po-list read">${list.map(o => `<a class="po-row" href="#/orders" data-open-order="${o.id}"><span class="po-main"><b data-no-i18n>${esc(orderName(o))}</b><small><span dir="auto">${esc(o.hold.reason)}</span>${o.hold.until ? ` · <span>expected</span> <span data-no-i18n>${esc(PO.day(o.hold.until))}</span>` : ''}</small></span><span class="pay-tag held">Waiting for final price</span></a>`).join('')}</div></section>`;
  }
  // Billing details for the receipts of paid bills (Ada needs them for the invoice header).
  function billingCard() {
    const b = S.billing, edit = !S.me.preview && (!b || S.billingEdit), v = k => esc(b?.[k] || '');
    const view = b ? `<div class="bill-view"><p><b data-no-i18n>${v('name')}</b>${b.company ? `<br><span data-no-i18n>${v('company')}</span>` : ''}</p><p data-no-i18n style="white-space:pre-line">${v('address')}</p><p data-no-i18n>${[b.email, b.phone].filter(Boolean).map(esc).join(' · ')}</p></div>` : '<p class="muted">No billing details yet.</p>';
    const form = `<form id="billing-form" class="form-grid" novalidate>
        <label class="field"><span>Full name</span><input name="name" maxlength="120" autocomplete="name" value="${v('name')}"></label>
        <label class="field"><span>Company name <small>optional</small></span><input name="company" maxlength="120" autocomplete="organization" value="${v('company')}"></label>
        <label class="field full"><span>Billing address</span><textarea name="address" rows="3" maxlength="400" autocomplete="street-address">${v('address')}</textarea></label>
        <label class="field"><span>Email</span><input name="email" type="email" maxlength="160" autocomplete="email" value="${v('email')}"></label>
        <label class="field"><span>Phone</span><input name="phone" type="tel" maxlength="60" autocomplete="tel" value="${v('phone')}"></label>
        <p class="note full" style="margin:0">Name, address and an email or a phone number are needed.</p>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save billing details</button>${b ? '<button type="button" class="btn" data-billing-cancel>Cancel</button>' : ''}<p class="form-msg" data-billing-msg style="margin:0"></p></div></form>`;
    return `<section class="card card-pad bill-card" data-billing><div class="bill-head"><h3 class="sec-title">Billing details for your receipts</h3>${b && !edit && !S.me.preview ? '<button type="button" class="btn btn-sm" data-billing-edit>Edit</button>' : ''}</div><p class="note">Direct Line puts these details on the receipts for the bills you pay.</p>${edit ? form : view}</section>`;
  }
  /* "Pay for your orders" (Erwin, 23 Oct 2026): 1 tick the orders (all unpaid ones ticked to start), 2 send the total by
     bank transfer, 3 upload the confirmation with the amount filled in from the ticks and the orders attached.
     Typing another amount stops the automatic fill; a note says how it differs from the ticked orders. */
  // The orders of the client's latest transfer confirmation: the others in the list are New (7 Dec 2026).
  const lastPaidIds = () => { const t = [...S.transfers].filter(x => x.status !== 'archived' && x.orderIds?.length).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]; return t ? new Set(t.orderIds) : null; };
  function payFlow() {
    if (S.me.preview) return `${unpaidCard()}${heldCard()}${S.transfers.length ? `<section class="card card-pad"><h3 class="sec-title">Your transfer confirmations</h3>${confirmationCards()}</section>` : ''}`;
    const list = unpaidOrders(), PO = window.DLPayOrders, credit = creditCents(), total = toSendCents(), today = localDay(), bank = bankRows();
    const amt = c => (c / 100).toFixed(2);
    const step = (n, title, body) => `<li class="pf-step"><span class="pf-n">${n}</span><div class="pf-body"><h4>${title}</h4>${body}</div></li>`;
    const ticks = list.length ? step(1, 'Choose the orders you are paying for', PO.checklist({ orders: list, checked: new Set(list.map(o => o.id)), adjustments: S.adjustments, orderName, dateOf: o => PO.day(window.DLClientStoreMath.dateKey(o)), esc, compare: false, credit, lastIds: lastPaidIds() })) : '';
    const n0 = list.length ? 1 : 0;
    const send = step(n0 + 1, list.length ? `<span>Send the total</span> <b class="pf-total" data-pf-total>${money(total / 100)}</b> <span>by bank transfer</span>` : 'Send your payment by bank transfer',
      `${list.length && credit ? `<p class="pf-credit" data-pf-credit><span>Ticked orders</span> <b data-no-i18n data-pf-sum>${money(unpaidCents() / 100)}</b> <span>minus the credit on your account</span> <b data-no-i18n><bdi dir="ltr">-${money(credit / 100)}</bdi></b></p>` : ''}${list.length ? `<p class="pf-copy"><button type="button" class="btn btn-sm" data-copy="${amt(total)}" data-pf-copy>${ic('copy')}Copy amount</button></p>` : ''}${bank || '<p class="muted">Use the bank details Direct Line gave you.</p>'}`);
    const upload = step(n0 + 2, 'Upload the transfer confirmation', `<div class="form-grid">
        <label class="field"><span>Amount you sent (USD)</span><input name="amount" type="number" min="0.01" max="9999999" step="0.01" required value="${list.length ? amt(total) : ''}"></label>
        <label class="field"><span>Transfer date</span><input name="date" type="date" value="${today}" required></label>
        <label class="field full"><span>Confirmation file</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required><small>PDF, JPG, PNG or WebP. Maximum 2 MB.</small></label>
        <p class="po-gap full" data-pf-gap></p>
        <div class="field full"><button type="submit" class="btn btn-primary">Send confirmation</button></div><p class="form-msg full" data-transfer-msg role="status"></p>
        <p class="note full" style="margin:0">Your orders show as paid once Direct Line records your payment.</p></div>`);
    return `${pdOn() ? unpaidCard() : ''}<section class="card card-pad pay-flow" id="pay-flow"><h3 class="sec-title">${list.length ? 'Pay for your orders' : 'Pay Direct Line'}${pdAll()}</h3>${list.length ? '' : '<p class="muted">You have no unpaid orders. You can still send a payment, for example in advance.</p>'}
      <form id="transfer-form" novalidate><ol class="pf-steps">${ticks}${send}${upload}</ol></form></section>
      ${heldCard()}
      ${S.transfers.length ? `<section class="card card-pad"><h3 class="sec-title">Your transfer confirmations</h3>${confirmationCards()}</section>` : ''}`;
  }
  // Keeps the total, the Copy button and (until the client types their own) the amount in step with the ticks.
  function syncPayFlow(f, typed) {
    const on = [...f.querySelectorAll('[name=poOrder]:checked')], ticked = on.reduce((n, i) => n + Number(i.dataset.cents || 0), 0), box = f.querySelector('[data-po]');
    if (!box) return;
    const credit = Number(box.dataset.credit || 0), sum = Math.max(0, ticked - credit), what = credit ? 'the ticked orders minus your credit' : 'the ticked orders';
    if (typed) f.dataset.amountTyped = '1';
    else if (f.dataset.amountTyped !== '1') f.amount.value = sum ? (sum / 100).toFixed(2) : '';
    const t = f.querySelector('[data-pf-total]'); if (t) t.textContent = money(sum / 100);
    const ps = f.querySelector('[data-pf-sum]'); if (ps) ps.textContent = money(ticked / 100);
    const c = f.querySelector('[data-pf-copy]'); if (c) c.dataset.copy = (sum / 100).toFixed(2);
    const g = f.querySelector('[data-pf-gap]'), sent = Math.round(Number(f.amount.value || 0) * 100);
    g.textContent = !on.length ? 'No orders ticked: the payment won’t be linked to orders.' : !(sent > 0) || sent === sum ? '' : sent > sum ? `The amount is ${money((sent - sum) / 100)} more than ${what}.` : `The amount is ${money((sum - sent) / 100)} less than ${what}.`;
    g.className = 'po-gap full' + (g.textContent ? ' warn' : '');
  }
  function bindPayments() {
    const lc = $('[data-client-ledger-chart]'); if (lc) window.DLLedgerUI.clientChart(lc, S.ledgerMonths, { money, key: 'dl-client-ledger-' + S.me.id, title: 'Billed and paid by month' });
    // "Pay now" next to the amount to pay (UX pass, 18 Nov 2026): straight to step 1 of Pay for your orders.
    $('[data-pay-jump]')?.addEventListener('click', () => { if (payTab() !== 'pay') { S.payTab = 'pay'; history.replaceState(null, '', '#/payments?tab=pay'); renderView(); }
      const el = $('#pay-flow'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.querySelector('input,button')?.focus({ preventScroll: true }); } });
    $('.pay-tabs')?.addEventListener('click', e => { const b = e.target.closest('[data-pay-tab]'); if (!b || b.dataset.payTab === payTab()) return;
      S.payTab = b.dataset.payTab; history.replaceState(null, '', '#/payments?tab=' + S.payTab); renderView(); $('[data-pay-tab].on')?.focus(); });
    $('.pay-tabs')?.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const all = $$('[data-pay-tab]'), i = all.indexOf(document.activeElement); if (i < 0) return;
      const step = (e.key === 'ArrowRight') !== (document.documentElement.dir === 'rtl') ? 1 : -1; all[(i + step + all.length) % all.length].click(); e.preventDefault(); });
    const bc=$('[data-billing]');
    bc?.addEventListener('click',e=>{if(e.target.closest('[data-billing-edit]')){S.billingEdit=true;renderView();}else if(e.target.closest('[data-billing-cancel]')){S.billingEdit=false;renderView();}});
    const bf=$('#billing-form');
    if(bf){bf.addEventListener('input',()=>{bf.dataset.dirty='1';});bf.addEventListener('submit',async e=>{e.preventDefault();const b=$('[type=submit]',bf),m=$('[data-billing-msg]',bf);m.textContent='';m.className='form-msg';b.disabled=true;
      try{const r=await api('/billing',{method:'PUT',body:{name:bf.name.value,company:bf.company.value,address:bf.address.value,email:bf.email.value,phone:bf.phone.value}});S.billing=r.billing;S.billingEdit=false;bf.dataset.dirty='';renderView();N.popup({icon:'check',title:'Billing details saved.'});}
      catch(ex){m.textContent=ex.message;m.className='form-msg err';b.disabled=false;}});}
    $('[data-unpaid]')?.addEventListener('toggle',e=>{S.unpaidOpen=e.target.open;});
    const monthly=$('#invoice-month-form');if(monthly)monthly.addEventListener('submit',async e=>{e.preventDefault();const msg=$('[data-month-msg]',monthly),b=$('[type=submit]',monthly);msg.textContent='';b.disabled=true;try{const r=await fetch('/api/portal/invoices/month?month='+encodeURIComponent(monthly.month.value),{credentials:'same-origin'});if(!r.ok)throw new Error(r.status===404?'No receipts for this month.':'Could not download the receipts.');const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='Direct-Line-receipts-'+monthly.month.value+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(ex){msg.textContent=ex.message;}finally{b.disabled=false;}});

    const f=$('#transfer-form'); if (!f) return;
    f.addEventListener('input',e=>{if(e.target.matches('[data-po-q],[data-po-sort]'))return;f.dataset.dirty='1';syncPayFlow(f,e.target===f.amount);});
    if (S.payOpen) { S.payOpen = false; requestAnimationFrame(() => $('#pay-flow')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
    f.addEventListener('submit',async e=>{
      e.preventDefault();const b=$('[type=submit]',f), m=$('[data-transfer-msg]',f), file=f.file.files[0];
      if (!file || !f.amount.value || !f.date.value) {m.textContent='Fill in the amount, date and confirmation file.';return;} if (file.size>2*1024*1024) {m.textContent='The file is too large. Maximum 2 MB.';return;}
      b.disabled=true;f.dataset.dirty='1';
      try {
        const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Could not read the file.'));r.readAsDataURL(file);});
        const result=await api('/transfers',{method:'POST',body:{amount:Number(f.amount.value),date:f.date.value,file:{data,filename:file.name},orderIds:window.DLPayOrders.picked(f)}});
        f.dataset.dirty='';await refresh();N.popup({icon:'check',title:result.transfer.status==='pending' ? 'Confirmation sent for review.' : 'This confirmation is already on file.'});
      } catch(ex) {m.textContent=ex.message;b.disabled=false;}
    });
  }
  const homeRange=()=>window.DLClientStoreMath.periodRange(S.period,S.from,S.to)||window.DLClientStoreMath.periodRange('month');
  const inRange=(o,r)=>{const d=window.DLClientStoreMath.dateKey(o);return d>=r.from&&d<=r.to;};
  const storeOrders=()=>S.orders.filter(o=>!S.storeId||o.storeId===S.storeId);
  function storeSwitcher(){return `<div data-store-switcher>${S.stores.length>1?`<div class="chips store-switcher"><button class="chip${!S.storeId?' on':''}" type="button" data-select-store="0">All stores</button>${S.stores.map(s=>`<button class="chip${s.id===S.storeId?' on':''}" type="button" data-select-store="${s.id}">${window.DLClientStoreUI.label(s)}</button>`).join('')}<a class="chip" href="#/stores">+ Add store</a></div>`:''}</div>`;}
  function selectStore(id){S.storeId=Number(id)||0;store.set('dl-client-store-'+S.me.id,S.storeId);location.hash='#/'+S.route+(S.id?'/'+S.id:'')+'?store='+S.storeId;}
