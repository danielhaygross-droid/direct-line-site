  // ---------- orders tab ----------
  // What the client's customer paid; left blank by many clients (it's optional), so never shown as 0.00.
  const customerPaid = o => o.sellingPrice == null ? '<span class="dim">Not entered</span>' : `${esc(o.currency || 'USD')} ${Number(o.sellingPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // Not billed yet: no product cost or shipping fee, and no fixed unit quote (quoted orders are billed from the quote).
  const needsCost = o => o.status !== 'cancelled' && o.productCost == null && o.shippingFee == null && o.quotedUnitPrice == null;
  const matches = (o, f) => f === 'archived' ? o.archived : !o.archived && (f === 'all' || (f === 'neworders' ? isNewOrder(o) : f === 'updates' ? newUpdates(o).length > 0 : f === 'followups' ? o.unreadMessages > 0 : f === 'needscost' ? needsCost(o) : f === 'revision' ? ['open', 'offered'].includes(o.revision?.status) : f === 'unpaid' ? window.DLPayOrders.owes(o) : o.status === f));
  // Long lists show the first rows, then "Show N more" (Erwin, 7 Nov 2026: shorter screens; 100+ orders made Client orders
  // 12,000 px long, 38,000 px on a phone). Search, filters, counts and sorting still use every row. S.shown keeps how many
  // rows a list shows until its filter, search or client changes.
  const LIST_PAGE = { orders: 50, clients: 20 };
  const listShown = (k, sig) => { const sh = S.shown ||= {}; if (sh[k]?.sig !== sig) sh[k] = { sig, n: LIST_PAGE[k] }; return sh[k].n; };
  const listMore = (k, shown, n) => n > shown ? `<div class="panel-more" data-list-more-bar="${k}"><button type="button" class="btn btn-sm" data-list-more="${k}"><span>Show ${Math.min(LIST_PAGE[k], n - shown)} more</span></button><small class="dim">${shown} of ${n} shown</small></div>` : '';
  // The week / month picker (19 Nov 2026): the day the order was sent in; the chip counts follow it. The picker is drawn
  // again only when its choices change, so a date being typed keeps its focus.
  function renderPeriod(all) {
    const el = $('[data-period-slot]'); if (!el) return;
    const opts = window.DLi18n?.lang === 'he' ? { t: window.DLi18n.t, locale: 'he-IL' } : { locale: 'en-GB' };
    const html = window.DLPeriod.html(S.ordersPeriod, all.map(o => o.createdAt), opts);
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function renderOrders() {
    freshRead();
    const all = [...S.orders,...S.archivedOrders];
    renderPeriod(all);
    const inClient = all.filter(o => (!S.client || String(o.clientId) === S.client) && window.DLPeriod.match(o.createdAt, S.ordersPeriod));
    const count = f => inClient.filter(o => matches(o, f)).length;
    const label = f => (f === 'archived' ? 'Archived orders' : f === 'all' ? 'All' : f === 'neworders' ? 'New orders' : f === 'updates' ? 'New updates' : f === 'followups' ? 'New follow-ups' : f === 'needscost' ? 'Needs cost' : f === 'revision' ? 'Cost revision' : f === 'unpaid' ? 'Not paid' : UI.LABEL[f]);
    // Shipped is always there (Erwin, 29 Oct 2026: "we need a sort view for Shipped order"), even before anything ships.
    $('[data-chips]').innerHTML = ['all', 'neworders', 'updates', 'followups', 'revision', 'needscost', 'unpaid', ...STATUSES, 'archived'].filter(f => ['archived', 'all', 'neworders', 'shipped'].includes(f) || count(f) || f === S.filter)
      .map(f => `<button type="button" class="chip t-${f}${f === 'neworders' ? ' fresh' : f === 'followups' || f === 'updates' ? ' alert' : ''}${S.filter === f ? ' on' : ''}" data-filter="${f}">${!['all', 'neworders', 'followups', 'updates'].includes(f) ? '<i class="dot"></i>' : ''}${label(f)} <span>${count(f)}</span></button>`).join('');
    const sel = $('[data-client-filter]');
    sel.innerHTML = '<option value="">All clients</option>' + S.ov.clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    sel.value = S.client;
    const q = S.q.toLowerCase(), byChanged = window.DL.sortKey('admin-orders-2', ADMIN_ORDER_SORTS).startsWith('changed'); // date under the status
    const rows = sortList(inClient.filter(o => matches(o, S.filter) && (!q || [o.orderRef, o.trackingNumber, o.notes, o.destination, place(o.destination), clientName(o.clientId), o.itemTitle, o.sku, o.buyerName].join(' ').toLowerCase().includes(q))), 'admin-orders-2', ADMIN_ORDER_SORTS);
    // Bulk edit: only rows that are on screen can stay selected.
    const showN = listShown('orders', [S.filter, S.q, S.client, S.ordersPeriod.k, S.ordersPeriod.from, S.ordersPeriod.to].join('|')), seen = rows.slice(0, showN);
    const shown = new Set(seen.map(o => o.id)); for (const id of [...S.picked]) if (!shown.has(id)) S.picked.delete(id);
    const archivedView = S.filter === 'archived', allOn = seen.length > 0 && seen.every(o => S.picked.has(o.id));
    // Our profit on one order (Daniel, 26 Nov 2026), same rule as the Our earnings card: our fee + the supplier share on an order that
    // isn't cancelled; a cancelled order only counts the fee we keep (keepFee yes, or auto when it was paid).
    const shareC = Math.round(Number(S.ov?.settings?.supplier_bonus_per_order ?? 1) * 100), feeC = o => Math.round(Number(o.commission || 0) * 100);
    const orderProfit = o => (o.status !== 'cancelled' ? feeC(o) + shareC : feeC(o) > 0 && (o.keepFee === 'yes' || (o.keepFee !== 'no' && o.paymentId)) ? feeC(o) : 0) / 100;
    $('[data-list]').innerHTML = rows.length ? `${bulkBar(archivedView, allOn)}<div class="table-wrap"><table class="tbl stack"><thead><tr><th class="pick"></th><th>Client</th><th>Order</th><th>Destination</th><th class="num">Total</th><th class="num">Profit</th><th>Status</th><th>Messages</th><th class="hide-sm"></th></tr></thead><tbody>
      ${seen.map(o => `<tr class="click${o.unreadMessages || newUpdates(o).length ? ' is-new' : ''}${S.picked.has(o.id) ? ' picked' : ''}" data-open-order="${o.id}" tabindex="0">
        <td class="pick"><input type="checkbox" data-pick="${o.id}" aria-label="Select ${esc(orderName(o))}"${S.picked.has(o.id) ? ' checked' : ''}></td>
        <td class="wide"><div class="who"><span class="ava">${esc(initials(clientName(o.clientId)))}</span><div><b>${esc(clientName(o.clientId))}</b><small title="${esc(fullDate(o.createdAt))}">${esc(window.DL.shortTime(o.createdAt))}</small></div></div></td>
        <td data-label="Order"><div class="ord-cell">${o.photos?.length ? `<img class="ord-thumb" src="${photoUrl(o.id, o.photos[0].id, true)}" alt="" loading="lazy">` : '<span class="ord-thumb none" title="No photo">—</span>'}<span class="t-main"><b>${esc(orderName(o))}</b>${o.itemTitle ? `<small>${esc(o.itemTitle)}</small>` : ''}${o.trackingNumber ? `<small class="mono">${esc(o.trackingNumber)}</small>` : '<small class="no-trk">No tracking yet</small>'}${updateTags(o)}</span></div></td>
        <td data-label="Destination">${esc(place(o.destination))}</td>
        <td data-label="Total" class="num"><b>${money(o.price)}</b>${window.DLPayOrders.tag(o, [], true)}</td>
        <td data-label="Profit" class="num profit-cell">${(v => v ? `<b class="profit">${money(v)}</b>` : `<span class="dim">${money(0)}</span>`)(orderProfit(o))}</td>
        <td data-label="Status"><select data-status="${o.id}" aria-label="Status of ${esc(orderName(o))}">${[o.status,...ADMIN_STATUSES.filter(s=>s!==o.status)].map(s => `<option value="${s}"${s === o.status ? ' selected' : ''}>${UI.LABEL[s]}</option>`).join('')}</select>${byChanged ? `<small class="st-when" data-no-i18n>${window.DL.shortTime(o.statusChangedAt || o.createdAt)}</small>` : ''}${UI.delayTag(o)}</td>
        <td data-label="Messages">${o.unreadMessages ? `<span class="unread-pill">${ic('chat')}${o.unreadMessages} new</span>` : o.messages ? `<span class="msgs">${ic('chat')}${o.messages}</span>` : '<span class="dim">—</span>'}</td>
        <td class="num hide-sm">${UI.svg(P.chev).replace('<svg', '<svg style="width:18px;height:18px;fill:none;stroke:var(--dim);stroke-width:2"')}</td></tr>`).join('')}
      </tbody></table></div>${listMore('orders', seen.length, rows.length)}`
      : S.orders.length ? empty('No orders here', S.filter === 'followups' ? 'No unread follow-ups. You’re all caught up.' : S.filter === 'neworders' ? 'No new orders. You’re all caught up.' : S.filter === 'updates' ? 'No new updates. You’re all caught up.' : S.filter === 'archived' ? 'No archived orders match this search.' : S.ordersPeriod.k !== 'all' ? 'Try another filter, search or period.' : 'Try another filter or search.')
        : empty('No client orders yet', 'They show up here as soon as a client adds one in their portal. You can also add one for a client.', '<button type="button" class="btn btn-primary" data-new-order>New order</button>');
  }

