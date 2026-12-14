  // ---------- events ----------
  function onClick(e) {
    const t = e.target;
    if (t.closest('[data-menu]')) { document.body.classList.toggle('menu-open'); return; }
    if (t.closest('[data-close-menu]')) { document.body.classList.remove('menu-open'); return; }
    if (t.closest('[data-logout]')) { logout(); return; }
    const lm = t.closest('[data-list-more]');
    if (lm) { const k = lm.dataset.listMore; S.shown[k].n += LIST_PAGE[k]; if (k === 'orders') renderOrdersList(); else $('[data-plist]').innerHTML = productListHTML(); return; }
    if (t.closest('[data-lang-toggle]')) { window.DLi18n?.setLang(window.DLi18n.lang === 'he' ? 'en' : 'he'); return; }
    if (t.closest('[data-theme-toggle]')) {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('dl_portal_theme', next); } catch (ex) { /* private mode */ }
      $$('[data-theme-toggle]').forEach(b => { b.innerHTML = ic(next === 'dark' ? 'sun' : 'moon'); });
      return;
    }
    if (t.closest('[data-open-bell]')) { e.stopPropagation(); panel.open(); return; }
    const st=t.closest('[data-select-store]');if(st){selectStore(st.dataset.selectStore);return;}
    const f = t.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; renderChips(); renderOrdersList(); return; }
    const gf = t.closest('[data-go-filter]'); if (gf) { S.filter = gf.dataset.goFilter; S.q = ''; go('orders'); return; }
    if (t.closest('[data-ask-go]')) { openOrder($('[data-ask]').value, 'chat'); return; }
    const productNote=t.closest('[data-product-note]');if(productNote){const note=noteItems().find(x=>x.id===productNote.dataset.note);if(note)markRead(note);showProduct(note?.productId);return;}
    const goNote=t.closest('[data-go-note]');if(goNote){const note=noteItems().find(x=>x.id===goNote.dataset.note);if(note)markRead(note);go(goNote.dataset.goNote);return;}
    const invoiceNote=t.closest('[data-invoice-note]');if(invoiceNote){const note=noteItems().find(x=>x.id===invoiceNote.dataset.note);if(note)markRead(note);go('payments');return;}
    const oo = t.closest('[data-open-order]');
    // A row that is itself a link (Payments lists, 6 Dec 2026): open the order here, over the page, instead of jumping to
    // Orders, so closing it leaves the client where they were. A real link inside a row still works as a link.
    if (oo && (!t.closest('a') || t.closest('a') === oo)) {
      if (oo.matches('a')) e.preventDefault();
      const note = oo.dataset.note && noteItems().find(x => x.id === oo.dataset.note);
      if (note) markRead(note);
      openOrder(oo.dataset.openOrder, oo.dataset.focus);
    }
  }
  // The earnings block on Orders can be folded away; the choice is remembered on this device.
  // Bulk "Mark as delivered": the button counts the ticked orders; each is marked like a single one.
  document.addEventListener('change', e => { const f = e.target.closest?.('[data-bulk-form]'); if (!f) return; const n = $$('[name=id]:checked', f).length, b = $('[data-bulk-go]', f); b.disabled = !n; b.textContent = n ? (window.DLi18n?.lang === 'he' ? `סימון ${n} כנמסרו` : `Mark ${n} as delivered`) : (window.DLi18n?.lang === 'he' ? 'סימון כנמסרו' : 'Mark as delivered'); });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-bulk-form]'); if (!f) return; e.preventDefault();
    const ids = $$('[name=id]:checked', f).map(i => i.value), b = $('[data-bulk-go]', f), m = $('[data-bulk-msg]', f); if (!ids.length) return; b.disabled = true; let done = 0;
    for (const id of ids) { try { await api('/orders/' + id + '/mark-delivered', { method: 'POST', body: {} }); done++; } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; } }
    await refresh(); N.popup({ icon: 'check', title: done === 1 ? '1 order marked as delivered' : `${done} orders marked as delivered` });
  });
  document.addEventListener('click',e=>{if(e.target.closest?.('[data-excel-export]'))exportOrdersToExcel();if(e.target.closest?.('[data-pay-excel]'))exportPaymentsToExcel();});
  // A "Sort" dropdown changed: remember it and redraw that list.
  // Photo per variation from the order panel (also on In Progress orders): one photo for that line.
  document.addEventListener('change', async e => {
    const inp = e.target.closest?.('[data-photo-add][data-photo-item]'); if (!inp) return;
    const file = inp.files?.[0], id = Number(inp.dataset.photoAdd), item = Number(inp.dataset.photoItem); inp.value = ''; if (!file) return;
    const box = inp.closest('.pm-add'); box?.classList.add('busy');
    try { await api(`/orders/${id}/photos`, { method: 'POST', body: { ...(await shrinkImage(file)), item } }); await refresh(); N.popup({ icon: 'check', title: 'Photo added' }); }
    catch (ex) { box?.classList.remove('busy'); N.popup({ icon: 'alert', title: ex.message }); }
  });
  document.addEventListener('change',e=>{const s=e.target.closest?.('[data-sort]');if(!s)return;setSort(s.dataset.sort,s.value);if(s.dataset.sort==='portal-orders-2')renderOrdersList();else if(s.dataset.sort==='portal-products'){const l=$('[data-plist]');if(l)l.innerHTML=productListHTML();}else renderView(true);});
  document.addEventListener('change',e=>{const f=e.target.closest('[data-period-form]');if(!f)return;if(e.target.name==='period'){S.period=f.period.value;renderView();}else {S.from=f.from.value;S.to=f.to.value;if(window.DLClientStoreMath.periodRange('custom',S.from,S.to))renderView();}});
  document.addEventListener('submit',e=>{if(e.target.matches('[data-period-form]'))e.preventDefault();});
  // Order window: "Add your numbers" opens the folded Etsy numbers form (QA 19 Nov 2026, item 15).
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-open-numbers]'); if (!b) return; const f = document.querySelector('[data-numbers-fold]'); if (!f) return; f.open = true; f.scrollIntoView({ block: 'start', behavior: 'smooth' }); f.querySelector('input')?.focus({ preventScroll: true }); });
  // Payments: the date filter (14 Dec 2026). A click or change in the picker redraws the page where it was, and the
  // control that was used keeps the focus (the picker is drawn again, so the old element is gone).
  function pdEvent(e) {
    if (S.route !== 'payments' || !window.DLDates.handle(S.pdates, e)) return;
    const el = e.target, keep = ['data-df-k', 'data-df-step', 'data-df-view', 'data-df-at', 'data-df-from', 'data-df-to'].find(a => el.closest(`[${a}]`));
    const sel = keep ? `[${keep}="${el.closest(`[${keep}]`).getAttribute(keep)}"]` : el.closest('[data-df-day]') && !el.closest('.df-chip') ? `.df-day[data-df-day="${el.closest('[data-df-day]').dataset.dfDay}"]` : '';
    const y = scrollY; S.pdRedraw = true; try { renderView(true); } finally { S.pdRedraw = false; }
    scrollTo({ top: y }); if (sel) document.querySelector(sel)?.focus({ preventScroll: true });
  }
  document.addEventListener('click', pdEvent);
  document.addEventListener('change', pdEvent);
  // Orders list: week / month picker (19 Nov 2026).
  document.addEventListener('change', e => { if (S.route !== 'orders' || !window.DLPeriod.read(S.ordersPeriod, e.target)) return; if (e.target.matches('[data-period-pick]')) renderPeriod(); renderChips(); renderOrdersList(); });
  document.addEventListener('input', e => { const f = e.target.closest?.('[data-rev-form]'); if (!f) return; $$('.field.bad', f).forEach(x => x.classList.remove('bad')); const m = $('[data-rev-msg]', f); m.textContent = ''; m.className = 'form-msg'; });
  // Cost revision request: the competitor price is required (the server checks it too).
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-rev-form]'); if (!f) return; e.preventDefault();
    const [kind, id] = f.dataset.revForm.split(':'), m = $('[data-rev-msg]', f), b = $('[type=submit]', f), bad = (el, text) => { m.textContent = text; m.className = 'form-msg err'; el.closest('.field').classList.add('bad'); el.focus(); };
    // Several products: one competitor price per product the client asks about (at least one).
    const boxes = $$('[data-rev-item]', f), items = boxes.filter(x => x.value.trim() !== '').map(x => ({ n: Number(x.dataset.revItem), competitorPrice: Number(x.value) }));
    let body;
    if (boxes.length) {
      if (!items.length) return bad(boxes[0], 'Enter the competitor price of at least one product (USD).');
      const wrong = boxes.find(x => x.value.trim() !== '' && !(Number(x.value) > 0)); if (wrong) return bad(wrong, 'Enter the competitor price in USD (the price your listing is based on).');
      body = { items, note: f.note.value };
    } else {
      const v = Number(f.competitorPrice.value);
      if (!(v > 0)) return bad(f.competitorPrice, 'Enter the competitor price in USD (the price your listing is based on).');
      body = { competitorPrice: v, note: f.note.value };
    }
    b.disabled = true; m.textContent = '';
    try {
      await api(`/${kind === 'order' ? 'orders' : 'products'}/${id}/cost-revision`, { method: 'POST', body });
      const d = UI.getDrawer(); d.foot.dataset.confirm = ''; await refresh();
      if (kind === 'product') openProduct(id); else fillDrawer(S.orders.find(x => x.id === Number(id)));
      N.popup({ icon: 'check', title: 'Cost revision requested', text: 'We’ll check it with the supplier and let you know.' }, { duration: 6000 });
    } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
  });
  function onInput(e) { if (e.target.matches('[data-q]')) { S.q = e.target.value; renderOrdersList(); } }
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('tr[data-open-order]')) openOrder(e.target.dataset.openOrder); });
  // Pasting a copied image (Paste button or Ctrl+V) is handled for every photo box in common.js.
  // Drawer actions (the drawer lives outside #app).
  document.addEventListener('click', async e => {
    const t = e.target;
    const reorder = t.closest('[data-reorder]'); if (reorder) S.reorderFrom = Number(reorder.dataset.reorder);
    const orderProduct = t.closest('[data-order-product]'); if (orderProduct) S.orderProduct = Number(orderProduct.dataset.orderProduct);
    if (t.closest('[data-close-drawer]')) { UI.getDrawer().close(); return; }
    const openP = t.closest('[data-open-product]'); if (openP && !t.closest('a')) { openProduct(openP.dataset.openProduct); return; }
    const cp = t.closest('[data-copy]');
    if (cp) {
      try {
        await navigator.clipboard.writeText(cp.dataset.copy);
        const before = cp.dataset.copyLabel ?? (cp.dataset.copyLabel = cp.innerHTML);
        cp.innerHTML = ic('check') + 'Copied';
        clearTimeout(cp._copyTimer); cp._copyTimer = setTimeout(() => { if (cp.isConnected) cp.innerHTML = before; }, 2000);
      } catch (ex) { /* no clipboard */ }
      return;
    }
    const changeCustomer=t.closest('[data-change-customer]');if(changeCustomer){const o=S.orders.find(o=>o.id===Number(changeCustomer.dataset.changeCustomer));if(o&&canChangeCustomer(o))showCustomerForm(o);return;}
    const cancelCustomer=t.closest('[data-customer-cancel]');if(cancelCustomer){$('#customer-form')?.closest('section')?.remove();refreshDrawer();return;}
    const report=t.closest('[data-report-claim]');if(report){const o=S.orders.find(o=>o.id===Number(report.dataset.reportClaim));if(o)showClaimForm(o);return;}
    // Marking delivered starts the claim window, so it is confirmed first (like a cancellation request).
    const delivered=t.closest('[data-delivered]');
    if(delivered){const foot=UI.getDrawer().foot;foot.dataset.confirm='1';foot.innerHTML=`<span style="font-weight:600">Has your customer received the parcel?</span><p class="muted" style="font-size:12px;margin:0">Only mark it as delivered once it has arrived.</p><span class="spacer"></span><button type="button" class="btn" data-keep>Not yet</button><button type="button" class="btn btn-primary" data-really-delivered="${delivered.dataset.delivered}">Yes, mark as delivered</button>`;return;}
    const reallyDelivered=t.closest('[data-really-delivered]');
    if(reallyDelivered){reallyDelivered.disabled=true;try{await api('/orders/'+reallyDelivered.dataset.reallyDelivered+'/mark-delivered',{method:'POST',body:{}});UI.getDrawer().foot.dataset.confirm='';await refresh();N.popup({icon:'check',title:'Marked as delivered'});}catch(ex){reallyDelivered.disabled=false;N.popup({icon:'alert',title:ex.message});}return;}
    const ar = t.closest('[data-ask-revision]'); if (ar) { const [k, id] = ar.dataset.askRevision.split(':'); revisionForm(k, id); return; }
    const c = t.closest('[data-cancel-order]');
    if (c) {
      const foot = UI.getDrawer().foot; foot.dataset.confirm = '1';
      foot.innerHTML = `<span style="font-weight:600">Request cancellation?</span><label class="field"><span>Reason <small>optional</small></span><input name="cancellationReason" maxlength="1000"></label><span class="spacer"></span><button type="button" class="btn" data-keep>Keep it</button><button type="button" class="btn btn-danger" data-really-cancel="${c.dataset.cancelOrder}">Send cancellation request</button>`;
      return;
    }
    if (t.closest('[data-keep]')) { const d = UI.getDrawer(); d.foot.dataset.confirm = ''; if (String(d.key).startsWith('p')) openProduct(String(d.key).slice(1)); else fillDrawer(S.orders.find(x => x.id === d.key)); return; }
    const rc = t.closest('[data-really-cancel]');
    if (rc) {
      rc.disabled = true;
      try {
        await api('/orders/' + rc.dataset.reallyCancel + '/request-cancellation', { method: 'POST', body: { reason: $('[name=cancellationReason]',UI.getDrawer().foot).value } });
        UI.getDrawer().foot.dataset.confirm = '';
        await refresh();
        N.popup({ icon: 'alert', tone: 'red', title: 'Cancellation requested' }, { duration: 5000 });
      } catch (ex) { rc.disabled = false; N.popup({ icon: 'alert', tone: 'red', title: 'Couldn’t request cancellation', text: ex.message }); }
    }
  });

  boot();
})();
