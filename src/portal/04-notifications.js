  // ---------- notifications ----------
  const readKey = () => 'dl_portal_read_' + S.me.id, badgeKey = () => 'dl_portal_badge_' + S.me.id;
  let readIds = null;
  const reads = () => (readIds ||= new Set(store.get(readKey(), [])));
  // Short tag for the Orders list: what changed since the client last looked (2 Nov 2026).
  function noteTag(e) {
    if (e.kind === 'status') return [{ pending: 'Now Pending', processing: 'Now In Progress', shipped: 'Now Shipped', delivered: 'Now Delivered', cancelled: 'Now Cancelled' }[e.detail] || 'Status changed', { processing: 'blue', shipped: 'gold', delivered: 'mint', cancelled: 'red' }[e.detail] || 'orange'];
    if (e.kind === 'revision_answered') { const r = String(e.detail || '').split('|')[0]; return [r === 'lowered' ? 'Cost lowered' : r === 'raised' ? 'Cost changed' : 'Cost kept', r === 'lowered' ? 'mint' : 'gold']; }
    if (e.kind === 'hold_set') return ['Waiting for final price', 'gold'];
    if (e.kind === 'hold_released') return ['Final price ready', 'mint'];
    if (e.kind === 'cancel_fee') return [Number(e.detail) > 0 ? 'Cancellation fee added' : 'Cancellation fee removed', 'red'];
    if (e.kind === 'cancel_declined') return ['Cancel request declined', 'red'];
    return ({ price_changed: ['Cost updated', 'gold'], billed: [e.prevBill ? 'Cost updated' : 'Billed', 'gold'], item_prices: ['Price per product added', 'gold'], delayed: ['Possibly delayed', 'orange'],
      delay_cleared: ['No longer delayed', 'mint'], tracking: ['Tracking added', 'mint'], message: ['New reply', 'blue'], created: ['Added by Direct Line', 'gold'], photo: [e.detail === 'removed' ? 'Photo removed' : 'Photo added', 'orange'], claim: ['Claim updated', 'gold'] })[e.kind] || ['Order updated', 'orange'];
  }
  function noteItem(e) {
    const o = S.orders.find(x => x.id === e.orderId), ref = e.orderRef || (o ? orderName(o) : '#' + e.orderId);
    const base = { id: 'n' + e.id, orderId: e.orderId, time: e.createdAt * 1000, action: 'View order' };
    let it;
    if(e.kind==='product'&&/^revision_kept/.test(e.detail||''))it={...base,product:true,productId:e.productId,action:'View product',icon:'wallet',tone:'gold',title:'Cost revision answered',text:productName(e)};
    else if(e.kind==='product')it={...base,product:true,productId:e.productId,action:'View product',icon:'order',tone:'gold',title:'Product quote updated',text:productName(e)};
    else if (e.kind === 'pay_reminder') it = { ...base, go: 'payments', action: 'View payments', icon: 'wallet', tone: 'red', title: 'Reminder: please pay your bill', text: e.detail || 'You can see what to pay on the Payments page.' };
    else if (e.kind === 'invoice') { const [amt, day] = String(e.detail || '').split('|'); it = {...base, invoice:true, action:'View payments', icon:'wallet',tone:'mint',title:'New receipt',text:day ? `For your ${money(amt)} payment of ${window.DLPayOrders.day(day)}` : e.detail}; }
    else if(e.kind==='claim')it={...base,icon:'alert',tone:'gold',title:'Claim updated',text:ref};
    else if (e.kind === 'subscription' && String(e.detail || '').startsWith('bill|')) { const price = String(e.detail).split('|')[2]; it = { ...base, go: 'home', action: 'View', icon: 'alert', tone: 'gold', title: 'Subscription added to your bill', text: `The subscription (${shekels(price)} / month) is added to your bill every month.` }; }
    else if (e.kind === 'subscription') { const [st, end, price] = String(e.detail || '').split('|'); it = { ...base, go: 'home', action: 'View', icon: 'alert', tone: 'red', title: st === 'overdue' ? 'Subscription payment due' : 'Your free month ended', text: st === 'overdue' ? `The subscription is ${shekels(price)} / month.` : `It ended on ${window.DLi18n?.lang === 'he' ? new Date(end + 'T12:00:00Z').toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : fmtDay(end)}. The subscription is ${shekels(price)} / month.` }; }
    else if (e.kind === 'status') {
      const words = { processing: 'We’re working on it now.', shipped: 'It’s on its way to your customer.', delivered: 'It was delivered to your customer.', cancelled: 'This order was cancelled.', pending: 'It’s back to pending.' };
      it = { ...base, icon: e.detail === 'cancelled' ? 'alert' : e.detail === 'delivered' ? 'check' : 'status', tone: { processing: 'blue', shipped: 'gold', delivered: 'mint', cancelled: 'red' }[e.detail] || 'orange', title: `${ref} is now ${e.detail}`, text: words[e.detail] || '' };
    } else if (e.kind === 'price_changed') { const [was, now] = String(e.detail || '').split('|'); it = { ...base, icon: 'wallet', tone: 'gold', title: 'Product cost updated', text: `${ref} · ⁦${money(was)} → ${money(now)}⁩` }; }
    // Older cost changes were saved as a second "billed": the server sends the bill before it (prevBill).
    else if (e.kind === 'billed') it = { ...base, icon: 'wallet', tone: 'gold', title: e.prevBill ? 'Product cost updated' : 'Order billed', text: e.prevBill ? `${ref} · ⁦${money(e.prevBill)} → ${money(e.detail)}⁩` : `${ref} · ${money(e.detail)}` };
    else if (e.kind === 'revision_answered') { const [res, reply] = String(e.detail || '').split('|'); it = { ...base, icon: 'wallet', tone: res === 'lowered' ? 'mint' : 'gold', title: 'Cost revision answered', text: `${ref} · ${res === 'lowered' ? 'Cost lowered' : res === 'raised' ? 'Cost changed' : 'Cost kept'}${reply ? ' · ' + reply : ''}` }; }
    else if (e.kind === 'hold_set') it = { ...base, icon: 'wallet', tone: 'gold', title: 'Waiting for final price', text: `${ref} · Not due yet. We’ll tell you when the final price is ready.` };
    else if (e.kind === 'hold_released') it = { ...base, icon: 'wallet', tone: 'mint', title: 'Final price ready', text: `${ref} · Now part of your balance.` };
    else if (e.kind === 'item_prices') it = { ...base, icon: 'wallet', tone: 'gold', title: 'Price per product added', text: `${ref} · ⁦${e.detail}⁩` };
    else if (e.kind === 'cancel_fee') it = { ...base, icon: 'wallet', tone: 'red', title: Number(e.detail) > 0 ? 'Cancellation fee added' : 'Cancellation fee removed', text: Number(e.detail) > 0 ? `${ref} · ${money(e.detail)}` : ref };
    // 15 Dec 2026: the cancel request was declined (e.g. already shipped), with the reason.
    else if (e.kind === 'cancel_declined') it = { ...base, icon: 'alert', tone: 'red', title: 'Cancel request declined', text: `${ref} · ⁦${e.detail}⁩` };
    else if (e.kind === 'delayed') it = { ...base, icon: 'alert', tone: 'orange', title: 'Order possibly delayed', text: e.detail ? `${ref} · ${e.detail}` : ref };
    else if (e.kind === 'delay_cleared') it = { ...base, icon: 'check', tone: 'mint', title: 'Order no longer delayed', text: ref };
    else if (e.kind === 'tracking') it = { ...base, icon: 'status', tone: 'mint', title: 'Tracking number added', text: `${ref} · ${e.detail}` };
    else if (e.kind === 'message') it = { ...base, icon: 'message', tone: 'blue', focus: 'chat', action: 'Reply', title: 'Direct Line replied', text: `${ref}: ${e.detail}` };
    else if (e.kind === 'created') it = { ...base, icon: 'order', tone: 'gold', title: 'We added an order for you', text: ref };
    else if (e.kind === 'photo') it = { ...base, icon: 'edit', tone: 'orange', title: e.detail === 'removed' ? 'We removed a product photo' : 'We added a product photo', text: ref };
    else it = { ...base, icon: 'edit', tone: 'orange', title: 'We updated your order', text: ref };
    it.unread = it.time > S.seenAt * 1000 && !reads().has(it.id);
    it.tag = noteTag(e);
    return it;
  }
  const noteItems = () => S.notes.map(noteItem);
  // One bell row per order (QA 19 Nov 2026: the same order showed twice in a row): updates of the same order on the same
  // day, both new or both read, become the newest one + "+N more updates". Opening it marks them all read.
  function bellItems(list) {
    const out = [], byKey = new Map(), day = ms => new Date(ms).toDateString();
    for (const x of list.slice().sort((a, b) => b.time - a.time)) {
      const k = x.orderId && !x.product && !x.invoice && !x.go ? `${x.orderId}|${x.unread ? 1 : 0}|${day(x.time)}` : '';
      const g = k && byKey.get(k);
      if (g) { g.more = (g.more || 0) + 1; g.ids.push(x.id); continue; }
      const it = { ...x, ids: [x.id] }; if (k) byKey.set(k, it); out.push(it);
    }
    return out;
  }
  function markRead(x) { for (const id of x.ids || [x.id]) reads().add(id); store.set(readKey(), [...reads()].slice(-300)); updateChrome(); }
  let panel;

