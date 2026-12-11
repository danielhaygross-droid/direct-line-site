  // ---------- events ----------
  // Shipped with no tracking number yet (QA 19 Nov 2026, item 14): a small window asks for it first, with the courier
  // (left empty, the server fills it in from the tracking number when it knows the format). One save does both;
  // "Ship without tracking" keeps the old way. Resolves { trackingNumber, courier } / {} (no tracking) / null (cancel).
  function shipWindow(o) {
    return new Promise(resolve => {
      document.querySelector('dialog.shipw')?.remove();
      const dlg = document.createElement('dialog'); dlg.className = 'cxw shipw'; dlg.setAttribute('aria-labelledby', 'shipw-h');
      const couriers = String(S.ov?.settings?.couriers || '').split('\n').map(c => c.trim()).filter(Boolean);
      dlg.innerHTML = `<form method="dialog" class="cxw-box" novalidate>
        <div class="kw-head"><h3 id="shipw-h">Mark as shipped</h3><button type="button" class="kw-x" data-sw-close aria-label="Close">${UI.svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
        <p class="muted cxw-lead"><b data-no-i18n>${esc(orderName(o))}</b> · <span>Add the tracking number so the client can follow the parcel.</span></p>
        <div class="track-fields"><label class="field"><span>Tracking number</span><input name="trackingNumber" maxlength="120" autocomplete="off" placeholder="e.g. LX123456789CN"></label>
          <label class="field"><span>Courier <small>empty: filled in from the tracking number</small></span><input name="courier" maxlength="60" list="shipw-couriers" placeholder="e.g. Yanwen"></label>
          <datalist id="shipw-couriers">${couriers.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <p class="form-msg" data-sw-msg role="alert"></p>
        <div class="form-actions"><button type="submit" class="btn btn-primary" value="save">Save and mark shipped</button><button type="button" class="btn" data-sw-skip>Ship without tracking</button><button type="button" class="btn" data-sw-close>Cancel</button></div>
      </form>`;
      let done = false; const finish = v => { if (done) return; done = true; resolve(v); if (dlg.open) dlg.close(); dlg.remove(); };
      const f = dlg.querySelector('form');
      f.addEventListener('submit', e => { e.preventDefault(); const tn = f.trackingNumber.value.trim(); if (!tn) { const m = dlg.querySelector('[data-sw-msg]'); m.textContent = 'Type the tracking number, or choose Ship without tracking.'; m.className = 'form-msg err'; f.trackingNumber.focus(); return; } finish({ trackingNumber: tn, courier: f.courier.value.trim() }); });
      dlg.addEventListener('click', e => { if (e.target.closest('[data-sw-skip]')) finish({}); else if (e.target.closest('[data-sw-close]')) finish(null); });
      dlg.addEventListener('close', () => finish(null));
      document.body.append(dlg); dlg.showModal(); f.trackingNumber.focus();
    });
  }
  async function setStatus(id, status, el) {
    const o = S.orders.find(x => String(x.id) === String(id));
    if (status === 'shipped' && o && !o.trackingNumber) {
      const back = () => { if (el?.matches?.('select')) el.value = o.status; };
      const r = await shipWindow(o); if (!r) { back(); return; }
      if (r.trackingNumber) {
        if (el) el.disabled = true;
        try { await api('/orders/' + id, { method: 'PUT', body: { trackingNumber: r.trackingNumber, courier: r.courier } }); }
        catch (ex) { toast(ex.message); if (el) el.disabled = false; back(); return; }
      }
    }
    if (el) el.disabled = true;
    try { await api('/orders/' + id, { method: 'PUT', body: { status } }); await loadAll(); renderList(); refreshDrawer(); toast(`Status set to ${UI.LABEL[status]}. The client sees it right away.`); }
    catch (ex) { toast(ex.message); if (el) el.disabled = false; }
  }
  function onClick(e) {
    const t = e.target;
    if (cardWindowClick(t)) return;
    const st=t.closest('[data-admin-select-store]');if(st&&S.drawer?.kind==='client'){S.drawer.storeId=Number(st.dataset.adminSelectStore);fillClient(clientOf(S.drawer.id));return;}
    const cf=t.closest('[data-claim-filter]');if(cf){S.claimFilter=cf.dataset.claimFilter;renderClaims();return;}
    const pf=t.closest('[data-pq-filter]');if(pf){S.pqFilter=pf.dataset.pqFilter;renderProducts();return;}
    const tab = t.closest('[data-tab]'); if (tab) { S.tab = tab.dataset.tab; renderTab(); tell({ type: 'dl-tab-changed', tab: S.tab }); return; }
    const gt = t.closest('[data-go-tab]'); if (gt) { S.tab = gt.dataset.goTab; renderTab(); tell({ type: 'dl-tab-changed', tab: S.tab }); return; }
    const gf = t.closest('[data-go-filter]'); if (gf) { S.filter = gf.dataset.goFilter; S.tab = 'orders'; renderTab(); tell({ type: 'dl-tab-changed', tab: S.tab }); return; }
    const f = t.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; renderOrders(); return; }
    if (t.closest('[data-cx-all]')) { S.cxAll = true; renderClients(); return; }
    const lm = t.closest('[data-list-more]'); if (lm) { const k = lm.dataset.listMore; S.shown[k].n += LIST_PAGE[k]; (k === 'orders' ? renderOrders : renderClients)(); return; }
    const ea=t.closest('[data-edit-admin]');
    if(ea){
      const sup=(S.ov.suppliers||[]).some(a=>a.id===Number(ea.dataset.editAdmin)),x=[...S.ov.admins,...(S.ov.suppliers||[])].find(a=>a.id===Number(ea.dataset.editAdmin)),row=ea.parentElement;if(!x)return;
      if(row.nextElementSibling?.matches('[data-admin-form]')){row.nextElementSibling.remove();return;}
      row.insertAdjacentHTML('afterend',`<form class="form-grid" data-admin-form="${x.id}" data-was="${sup?'supplier':'admin'}" novalidate style="padding:12px;border:1px solid var(--line);border-radius:12px">
        <label class="field"><span>Name</span><input name="name" maxlength="120" value="${esc(x.name)}"></label>
        <label class="field"><span>Username</span><input name="username" maxlength="60" autocomplete="off" data-no-i18n value="${esc(x.username)}"></label>
        <label class="field"><span>Position <small>shown next to the name, e.g. Owner, Developer, Supplier</small></span><input name="position" maxlength="60" data-no-i18n value="${esc(x.position||'')}"></label>
        <label class="field"><span>Type</span><select name="role"><option value="admin"${sup?'':' selected'}>Admin (full access)</option><option value="supplier"${sup?' selected':''}>Supplier (supplier portal only)</option></select></label>
        <label class="field"><span>Status</span><select name="active"><option value="true"${x.active?' selected':''}>Active</option><option value="false"${x.active?'':' selected'}>Disabled (can’t sign in)</option></select></label>
        <label class="field"><span>New password <small>leave empty to keep the current one</small></span><input name="password" type="password" maxlength="128" autocomplete="new-password"></label>
        ${sup?'':`<label class="check full"><input type="checkbox" name="owner"${x.owner?' checked':''}${S.ov.me?.id===x.id?' disabled':''}> <span>Owner: can add, change and remove team logins</span></label>`}
        <p class="note full" style="margin:0">${sup?'A disabled supplier login is signed out at once and can’t sign in again (nothing is deleted).':'A disabled admin is signed out at once and can’t sign in again (nothing is deleted).'}</p>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">${sup?'Save supplier login':'Save admin'}</button><button type="button" class="btn" data-admin-cancel>Cancel</button>${S.ov.me?.id===x.id?'':`<button type="button" class="btn btn-danger" data-admin-remove="${x.id}" style="margin-inline-start:auto">${sup?'Remove supplier login':'Remove admin'}</button>`}<p class="form-msg" data-admin-msg style="margin:0"></p></div></form>`);
      row.nextElementSibling.querySelector('[name=name]').focus();return;
    }
    if(t.closest('[data-admin-cancel]')){t.closest('[data-admin-form]').remove();return;}
    const ar=t.closest('[data-admin-remove]');
    if(ar){
      const f=ar.closest('[data-admin-form]'),x=[...S.ov.admins,...(S.ov.suppliers||[])].find(a=>a.id===Number(ar.dataset.adminRemove));if(!x)return;
      if(!confirm(`Remove ${x.name} (@${x.username})? They are signed out at once and can’t sign in again. Nothing is deleted.`))return;
      ar.disabled=true;
      (async()=>{try{await api('/admin/users/'+x.id,{method:'POST',body:{archived:true}});f.remove();await loadAll();renderList();toast('Login removed.');}
      catch(ex){const m=$('[data-admin-msg]',f);m.textContent=ex.message;m.className='form-msg err';ar.disabled=false;}})();
      return;
    }
    const acc = t.closest('[data-add-account]'); if (acc) { openAddAccount(acc.dataset.addAccount); return; }
    const no = t.closest('[data-new-order]'); if (no) { openOrderForm(null, no.dataset.newOrder); return; }
    const rs = t.closest('[data-restore]');
    if (rs) { setArchived(Number(rs.dataset.restore), false, rs); return; }
    const bk = t.closest('[data-bulk]'); if (bk) { runBulk(bk.dataset.bulk, bk); return; }
    const btg = t.closest('[data-bulk-toggle]'); if (btg) { S.bulkOpen = !S.bulkOpen; const bar = btg.closest('[data-bulk-bar]'); bar.classList.toggle('open', S.bulkOpen); btg.setAttribute('aria-expanded', String(S.bulkOpen)); return; }
    if (t.closest('select') || t.closest('[data-bulk-bar]') || t.closest('td.pick, th.pick')) return;
    const oc = t.closest('[data-open-client]'); if (oc) { openClient(oc.dataset.openClient, oc.dataset.clientTab || 'orders'); return; }
    const oo = t.closest('[data-open-order]'); if (oo) openOrder(oo.dataset.openOrder);
  }
  async function setArchived(id, archived, el) {
    if (el) el.disabled = true;
    try {
      await api('/admin/users/' + id, { method: 'POST', body: { archived } });
      tell({ type: 'dl-clients-changed' });
      if (archived) UI.getDrawer().close();
      await loadAll(); renderList();
      toast(archived ? 'Client archived. Their orders and payments no longer count in the totals.' : 'Client restored.');
    } catch (ex) { toast(ex.message); if (el) el.disabled = false; }
  }
  function onInput(e) {
    if (e.target.matches('[data-q]')) { S.q = e.target.value; renderOrders(); }
    if (e.target.matches('[data-cq]')) { S.cq = e.target.value; renderClients(); }
  }
  function onChange(e) {
    if (e.target.matches('[data-client-filter]')) { S.client = e.target.value; renderOrders(); }
    if (window.DLPeriod.read(S.ordersPeriod, e.target)) renderOrders();
    if (e.target.matches('[data-status]')) setStatus(e.target.dataset.status, e.target.value, e.target);
    if (e.target.matches('[data-pick]')) { const id = Number(e.target.dataset.pick); if (e.target.checked) S.picked.add(id); else S.picked.delete(id); renderOrders(); }
    if (e.target.matches('[data-pick-all]')) { $$('[data-pick]').forEach(c => { const id = Number(c.dataset.pick); if (e.target.checked) S.picked.add(id); else S.picked.delete(id); }); renderOrders(); }
  }
  // Client products rows: keep what the admin opened or closed (toggle doesn't bubble, so listen in the capture phase).
  document.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('[data-pq]')) S.pqOpen[d.dataset.pq] = d.open; else if (d.matches?.('[data-cl]')) S.clOpen[d.dataset.cl] = d.open; }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const row = e.target.closest?.('tr[data-open-order], tr[data-open-client]');
    if (row) { if (row.dataset.openOrder) openOrder(row.dataset.openOrder); else openClient(row.dataset.openClient, row.dataset.clientTab || 'orders'); }
  });
  // Admins can add product photos to an order (e.g. when a client sends them on WhatsApp).
  document.addEventListener('change', async e => {
    const inp = e.target.closest?.('[data-photo-add]'); if (!inp) return;
    const id = Number(inp.dataset.photoAdd), item = Number(inp.dataset.photoItem) || null, files = [...inp.files].slice(0, item ? 1 : 8); inp.value = '';
    if (!files.length) return;
    const box = inp.closest('.pm-add'); box?.classList.add('busy');
    let added = 0, err = '';
    // A "Photo per variation" box adds the photo of that line (#1, #2…).
    for (const f of files) {
      try { await api(`/orders/${id}/photos`, { method: 'POST', body: { ...(await shrinkImage(f)), item } }); added++; }
      catch (ex) { err = ex.message; }
    }
    await loadAll(); renderList(); refreshDrawer();
    toast(added ? `${added} photo${added > 1 ? 's' : ''} added.` + (err ? ' ' + err : '') : err || 'No photo added.');
  });
  // Clicks inside the side panel (it lives outside #app), plus copy buttons anywhere.
  document.addEventListener('click', async e => {
    const t = e.target, d = UI.getDrawer();
    // Website messages card (04-overview-tab.js).
    if (t.closest('[data-leads-scroll]')) { $('[data-leads]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const lm = t.closest('[data-lead-mark]');
    if (lm) { lm.disabled = true; try { const r = await api('/admin/leads/' + lm.dataset.leadMark, { method: 'POST', body: { handled: lm.dataset.handled === '1' } }); S.leads = (S.leads || []).map(l => l.id === r.lead.id ? r.lead : l); S.ov.newLeads = S.leads.filter(l => !l.handledAt).length; renderLeads(); renderOverviewAttn(); } catch (ex) { lm.disabled = false; } return; }
    // Receipts from the supplier: send to the client, or send back with a reason.
    const rcA = t.closest('[data-rc-approve]'); if (rcA) { rcA.disabled = true; await receiptAction('/admin/receipts/' + rcA.dataset.rcApprove + '/approve', null, 'Sent to the client. They see it under Payments.'); return; }
    const rcR = t.closest('[data-rc-reject]'); if (rcR && rcR.closest('[data-rc-wait]')) { S.rcReject = Number(rcR.dataset.rcReject); fillClient(clientOf(S.drawer.id), false); $('[data-rc-wait] [data-rc-reject-form] input')?.focus(); return; }
    if (rcR) { S.rcReject = Number(rcR.dataset.rcReject); renderReceipts(); $('[data-rc-reject-form] input')?.focus(); return; }
    if (t.closest('[data-rc-cancel]')) { S.rcReject = null; renderReceipts(); if (t.closest('[data-rc-wait]')) fillClient(clientOf(S.drawer.id), false); return; }
    const reset = t.closest('[data-reset-password]');
    if (reset) {
      reset.disabled = true;
      const result = $('[data-reset-result]'); result.textContent = '';
      api('/admin/users/' + reset.dataset.resetPassword + '/reset-password', { method: 'POST' }).then(r => {
        result.innerHTML = `<p>Temporary password — shown only here. Copy and share it privately.</p><div class="copy-line"><input type="text" readonly data-no-i18n value="${esc(r.temporaryPassword)}" aria-label="Temporary password"><button type="button" class="btn btn-sm" data-copy="${esc(r.temporaryPassword)}">Copy</button></div><p>The client must choose a new password at next login.</p>`;
      }).catch(ex => { result.textContent = ex.message; reset.disabled = false; });
      return;
    }

    const cp = t.closest('[data-copy]');
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast('Copied.'); } catch (ex) { /* no clipboard */ } return; }
    if (!d.el.contains(t)) return;
    if (t.closest('[data-close-drawer]')) { d.close(); return; }
    const pr = t.closest('[data-photo-remove]');
    if (pr) {
      if (!pr.dataset.armed) { pr.dataset.armed = '1'; pr.classList.add('confirm'); pr.textContent = 'Remove?'; setTimeout(() => { if (pr.isConnected) { delete pr.dataset.armed; pr.classList.remove('confirm'); pr.textContent = '×'; } }, 4000); return; }
      pr.disabled = true;
      try { await api(`/orders/${pr.dataset.order}/photos/${pr.dataset.photoRemove}/delete`, { method: 'POST' }); await loadAll(); renderList(); refreshDrawer(); toast('Photo removed.'); }
      catch (ex) { pr.disabled = false; toast(ex.message); }
      return;
    }
    // Money > Payments: which card is open (record / edit / attach a receipt) is kept on the drawer state.
    const pa = t.closest('[data-pay-new],[data-pay-cancel],[data-pay-edit],[data-pay-attach],[data-receipt-cancel],[data-scroll-pay]');
    if (pa && S.drawer?.kind === 'client') {
      const d = S.drawer;
      if (pa.hasAttribute('data-scroll-pay')) { document.getElementById(pa.dataset.scrollPay)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (pa.hasAttribute('data-pay-new')) { d.payNew = true; delete d.payEdit; delete d.payAttach; }
      else if (pa.hasAttribute('data-pay-cancel')) { delete d.payNew; delete d.transferId; }
      else if (pa.hasAttribute('data-pay-edit')) { const id = Number(pa.dataset.payEdit); if (d.payEdit === id) delete d.payEdit; else d.payEdit = id; delete d.payAttach; }
      else if (pa.hasAttribute('data-pay-attach')) { d.payAttach = Number(pa.dataset.payAttach); delete d.payEdit; }
      else delete d.payAttach;
      fillClient(clientOf(d.id), false);
      const go = d.payAttach || d.payEdit ? '#pay-' + (d.payAttach || d.payEdit) : d.payNew ? '[data-pay-card]' : null;
      if (go) setTimeout(() => $(go)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      return;
    }
    // Refunds (cancelled orders box): Undo archives the refund after a second click.
    const ru = t.closest('[data-refund-undo]');
    if (ru) {
      if (!ru.dataset.armed) { ru.dataset.armed = '1'; ru.textContent = 'Click again to undo'; setTimeout(() => { if (ru.isConnected) { delete ru.dataset.armed; ru.textContent = 'Undo'; } }, 4000); return; }
      if (ru.disabled) return; ru.disabled = true;
      try { await api('/admin/refunds/' + ru.dataset.refundUndo + '/archive', { method: 'POST' }); await loadAll(); await loadPayments(S.drawer.id); fillClient(clientOf(S.drawer.id), false); toast('Refund undone.'); }
      catch (ex) { toast(ex.message); ru.disabled = false; }
      return;
    }
    const rr = t.closest('[data-receipt-remove]');
    if (rr) {
      if (!rr.dataset.armed) { rr.dataset.armed = '1'; rr.textContent = 'Click again to remove'; setTimeout(() => { if (rr.isConnected) { delete rr.dataset.armed; rr.textContent = 'Remove'; } }, 4000); return; }
      if (rr.disabled) return; rr.disabled = true;
      try { await api('/admin/invoices/' + rr.dataset.receiptRemove + '/archive', { method: 'POST' }); await loadPayments(S.drawer.id); fillClient(clientOf(S.drawer.id), false); toast('Receipt removed. The client no longer sees it.'); }
      catch (ex) { toast(ex.message); rr.disabled = false; }
      return;
    }
    // "Cancelled" in the status row and "Approve cancellation…" open the cancel window (fees per order, 8 Nov 2026).
    const hr=t.closest('[data-hold-release]');if(hr){hr.disabled=true;try{await api('/admin/orders/'+hr.dataset.holdRelease+'/hold',{method:'POST',body:{release:true}});await loadAll();renderKpis();renderList();refreshDrawer();toast('Hold released. The order is on the client’s bill again.');}catch(ex){toast(ex.message);hr.disabled=false;}return;}
    const cw=t.closest('[data-cancel-window]');if(cw){openCancelWindow([Number(cw.dataset.cancelWindow)]);return;}
    // Cost revision: keep the price (with the optional reply).
    const rkp=t.closest('[data-rev-keep-product]');if(rkp){const f=rkp.closest('form');rkp.disabled=true;try{await api('/admin/products/'+rkp.dataset.revKeepProduct+'/cost-revision',{method:'POST',body:{action:'keep',reply:f.revReply.value}});await loadAll();renderTab();toast('Price kept. The client was told.');}catch(ex){rkp.disabled=false;toast(ex.message);}return;}
    const rk=t.closest('[data-rev-keep]');if(rk){const f=rk.closest('form');rk.disabled=true;try{await api('/admin/orders/'+rk.dataset.revKeep+'/cost-revision',{method:'POST',body:{action:'keep',reply:f.reply.value}});await loadAll();renderList();refreshDrawer();toast('Price kept. The client was told.');}catch(ex){rk.disabled=false;toast(ex.message);}return;}
    const uc=t.closest('[data-undo-cancel]');
    if(uc){uc.disabled=true;try{await api('/orders/'+uc.dataset.undoCancel+'/undo-cancellation',{method:'POST',body:{}});await loadAll();renderList();refreshDrawer();toast('Back to the cancellation request.');}catch(ex){uc.disabled=false;toast(ex.message);}return;}
    const decision=t.closest('[data-cancel-decision]');
    if(decision){decision.disabled=true;try{await api('/orders/'+decision.dataset.id+'/'+decision.dataset.cancelDecision+'-cancellation',{method:'POST',body:{}});await loadAll();renderList();refreshDrawer();toast('Cancellation request updated.');}catch(ex){decision.disabled=false;toast(ex.message);}return;}
    const tracking=t.closest('[data-tracking-update]');if(tracking){tracking.disabled=true;try{await api('/admin/orders/'+tracking.dataset.trackingUpdate+'/tracking-update',{method:'POST',body:{}});await loadAll();refreshDrawer();toast('Tracking update recorded.');}catch(ex){tracking.disabled=false;toast(ex.message);}return;}
    const ss = t.closest('[data-set-status]'); if (ss) { if (!ss.classList.contains('on')) setStatus(ss.dataset.id, ss.dataset.setStatus, ss); return; }
    const eo = t.closest('[data-edit-order]'); if (eo) { openOrderForm(S.orders.find(o => o.id === Number(eo.dataset.editOrder))); return; }
    const no = t.closest('[data-new-order]'); if (no) { openOrderForm(null, no.dataset.newOrder); return; }
    const oc = t.closest('[data-open-client]'); if (oc) { openClient(oc.dataset.openClient, oc.dataset.clientTab || 'orders'); return; }
    const oo = t.closest('[data-open-order]'); if (oo) { openOrder(oo.dataset.openOrder, null, oo.dataset.back ? Number(oo.dataset.back) : null); return; }
    const ct = t.closest('[data-ctab]'); if (ct) { S.drawer.tab = ct.dataset.ctab; S.drawer.last = { ...S.drawer.last, [groupOf(ct.dataset.ctab)]: ct.dataset.ctab }; fillClient(clientOf(S.drawer.id)); if (ct.dataset.ctab==='payments') await loadPayments(S.drawer.id); if (ct.dataset.ctab==='prices') await loadSavedPrices(S.drawer.id); if (ct.dataset.ctab==='activity') await loadActivity(S.drawer.id); return; }
    const pm = t.closest('[data-panel-more]'); if (pm && S.drawer?.kind === 'client') { const k = pm.dataset.panelMore; (S.drawer.more ||= {})[k] = (S.drawer.more[k] || 20) + 20; fillClient(clientOf(S.drawer.id)); return; }
    const fp = t.closest('[data-forget-price]');
    if (fp) {
      if (!fp.dataset.armed) { fp.dataset.armed = '1'; fp.textContent = 'Click again to forget'; setTimeout(() => { if (fp.isConnected) { delete fp.dataset.armed; fp.textContent = 'Forget'; } }, 4000); return; }
      fp.disabled = true;
      try { await api('/admin/saved-prices/' + fp.dataset.forgetPrice + '/forget', { method: 'POST', body: {} }); toast('Saved price forgotten. The next order like this is priced by the supplier again.'); await loadSavedPrices(S.drawer.id); }
      catch (ex) { toast(ex.message); fp.disabled = false; }
      return;
    }
    const ao = t.closest('[data-archive-order],[data-restore-order]');
    if (ao) {
      const archived = !!ao.dataset.archiveOrder, id = Number(ao.dataset.archiveOrder || ao.dataset.restoreOrder);
      if (archived && !ao.dataset.armed) { ao.dataset.armed='1';ao.textContent='Click again to archive';setTimeout(()=>{if(ao.isConnected){delete ao.dataset.armed;ao.textContent='Archive order';}},4000);return; }
      ao.disabled=true;
      try { await api('/admin/orders/'+id+'/archive',{method:'POST',body:{archived}});UI.getDrawer().close();await loadAll();renderList();tell({type:'dl-clients-changed'});toast(archived ? 'Order archived. Billing history is preserved.' : 'Order restored.'); }
      catch(ex){toast(ex.message);ao.disabled=false;}
      return;
    }
    const caf = t.closest('[data-clear-addr-flag]');
    if (caf) {
      caf.disabled = true;
      try { await api('/orders/' + caf.dataset.clearAddrFlag, { method: 'PUT', body: { clearAddressFlag: true } }); await loadAll(); refreshDrawer(); toast('Address warning cleared.'); }
      catch (ex) { toast(ex.message); caf.disabled = false; }
      return;
    }
    const ar = t.closest('[data-archive]');
    if (ar) {
      if (!ar.dataset.armed) { ar.dataset.armed = '1'; ar.textContent = 'Click again to archive'; setTimeout(() => { if (ar.isConnected) { delete ar.dataset.armed; ar.textContent = 'Archive client'; } }, 4000); return; }
      setArchived(Number(ar.dataset.archive), true, ar); return;
    }
    const record=t.closest('[data-record-transfer]'), restore=t.closest('[data-restore-payment]'), rmTr=t.closest('[data-remove-transfer]');
    if (rmTr) {
      if (!confirm('Remove this transfer confirmation? Use it for one sent twice or by mistake. No payment is recorded.')) return;
      rmTr.disabled=true;
      try { await api('/admin/transfers/'+rmTr.dataset.removeTransfer+'/remove',{method:'POST'}); await loadAll();renderList();await loadPayments(S.drawer.id);toast('Transfer confirmation removed.'); }
      catch(ex) {toast(ex.message);rmTr.disabled=false;} return;
    }
    if (record) { S.drawer.transferId=Number(record.dataset.recordTransfer); delete S.drawer.payEdit; delete S.drawer.payAttach; fillClient(clientOf(S.drawer.id), false); setTimeout(()=>$('[data-pay-card]')?.scrollIntoView({behavior:'smooth',block:'start'}),50); return; }
    if (restore) {
      const b=restore;b.disabled=true;
      try { const r=await api('/admin/payments/'+restore.dataset.restorePayment+'/restore',{method:'POST'}); await loadAll();renderList();await loadPayments(S.drawer.id);toast(r.dropped ? `Payment restored. ${r.dropped} of its orders were already paid by another payment and were taken off it.` : 'Payment restored.'); }
      catch(ex) {toast(ex.message);b.disabled=false;} return;
    }
    const dp = t.closest('[data-del-payment]');
    if (dp) {
      if (!dp.dataset.armed) { dp.dataset.armed = '1'; dp.textContent = 'Click again to archive'; setTimeout(() => { if (dp.isConnected) { delete dp.dataset.armed; dp.textContent = 'Archive payment'; } }, 4000); return; }
      if (dp.disabled) return; dp.disabled = true;
      try { await api('/admin/payments/' + dp.dataset.delPayment + '/delete', { method: 'POST' }); await loadAll(); renderList(); await loadPayments(S.drawer.id); toast('Payment archived.'); }
      catch (ex) { toast(ex.message); dp.disabled = false; }
    }
  });
  document.addEventListener('submit', async e => {
    const rcf = e.target.closest('[data-rc-reject-form]');
    if (rcf) { e.preventDefault(); const reason = rcf.reason.value.trim(); if (!reason) { rcf.reason.focus(); return; } await receiptAction('/admin/receipts/' + rcf.dataset.rcRejectForm + '/reject', { reason }, 'Sent back to the supplier.'); return; }
    // Cost revision: approve the new supplier cost (bill = cost + our fee); the client is told.
    const ra = e.target.closest('[data-rev-answer]');
    if (ra) { e.preventDefault(); const b = $('[type=submit]', ra), cost = ra.cost.value; if (cost === '' || !(Number(cost) >= 0)) { toast('Enter the new supplier cost.'); ra.cost.focus(); return; } b.disabled = true;
      try { await api('/admin/orders/' + ra.dataset.revAnswer + '/cost-revision', { method: 'POST', body: { action: 'approve', cost: Number(cost), reply: ra.reply.value } }); await loadAll(); renderList(); refreshDrawer(); toast('New cost approved. The client was told.'); } catch (ex) { b.disabled = false; toast(ex.message); } return; }
    const pe = e.target.closest('[data-payment-edit-form]');
    if (pe) {
      e.preventDefault();
      const b = $('[type=submit]', pe), m = $('[data-payment-edit-msg]', pe); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      const p = payments.find(x => x.id === Number(pe.dataset.paymentEditForm)), listed = new Set([...pe.querySelectorAll('[name=poOrder]')].map(i => Number(i.value)));
      const orderIds = [...PO.picked(pe), ...(p?.orderIds || []).filter(id => !listed.has(id))];
      try { await api('/admin/payments/' + pe.dataset.paymentEditForm, { method: 'POST', body: { amount: pe.amount.value, paidAt: pe.paidAt.value, method: pe.method.value, note: pe.note.value, orderIds } }); delete S.drawer.payEdit; document.activeElement?.blur(); await loadAll(); renderList(); await loadPayments(S.drawer.id); fillClient(clientOf(S.drawer.id), false); toast('Payment updated.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const adf = e.target.closest('[data-admin-form]');
    if (adf) {
      e.preventDefault();
      const b = $('[type=submit]', adf), m = $('[data-admin-msg]', adf); if (b.disabled) return; m.textContent = ''; m.className = 'form-msg';
      if (adf.password.value && adf.password.value.length < 8) { m.textContent = 'Password must be at least 8 characters'; m.className = 'form-msg err'; return; }
      if (adf.role.value !== adf.dataset.was && !confirm(adf.role.value === 'supplier' ? 'Make this login a supplier login? It is signed out at once and from then on only sees the supplier portal.' : 'Make this login an ADMIN? It gets full access, including our fees and client prices.')) return;
      b.disabled = true;
      try { await api('/admin/users/' + adf.dataset.adminForm, { method: 'POST', body: { name: adf.name.value, username: adf.username.value.trim(), position: adf.position.value, role: adf.role.value, ...(adf.owner && !adf.owner.disabled ? { owner: adf.owner.checked } : {}), active: adf.active.value === 'true', ...(adf.password.value ? { password: adf.password.value } : {}) } }); adf.remove(); document.activeElement?.blur(); await loadAll(); renderList(); toast('Saved.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const hf = e.target.closest('[data-hold-form]');
    if (hf) {
      e.preventDefault();
      const b = $('[type=submit]', hf), m = $('[data-hold-msg]', hf); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try { await api('/admin/orders/' + hf.dataset.holdForm + '/hold', { method: 'POST', body: { reason: hf.reason.value, until: hf.until.value } }); await loadAll(); renderKpis(); renderList(); refreshDrawer(); toast('Order on hold. It is not on the client’s bill until you release it.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const ff = e.target.closest('[data-fees-form]');
    if (ff) {
      e.preventDefault();
      const b = $('[type=submit]', ff), m = $('[data-fees-msg]', ff); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try { await api('/orders/' + ff.dataset.feesForm, { method: 'PUT', body: { commission: ff.commission.value } }); document.activeElement?.blur(); await loadAll(); renderKpis(); renderList(); refreshDrawer(); toast('Fee saved for this order.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const tf = e.target.closest('[data-track-form]');
    if (tf) {
      e.preventDefault();
      const b = $('[type=submit]', tf); if (b.disabled) return; b.disabled = true;
      try { await api('/orders/' + tf.dataset.trackForm, { method: 'PUT', body: { trackingNumber: tf.trackingNumber.value, courier: tf.courier.value } }); document.activeElement?.blur(); await loadAll(); renderList(); refreshDrawer(); toast('Tracking saved. The client can see it now.'); }
      catch (ex) { toast(ex.message); }
      finally { b.disabled = false; }
      return;
    }
    const storeForm=e.target.closest('[data-client-store-form]');if(storeForm){e.preventDefault();const sf=storeForm,b=$('[type=submit]',sf),m=$('[data-store-msg]',sf);b.disabled=true;try{await api('/admin/client-stores'+(sf.dataset.clientStoreForm?'/'+sf.dataset.clientStoreForm:''),{method:'POST',body:{clientId:Number(sf.dataset.clientId),name:sf.storeName.value,platform:sf.platform.value,link:sf.link.value,color:sf.dataset.clientStoreForm||sf.dataset.colourEdited?sf.color.value:undefined,archived:!!sf.archived?.checked,status:sf.status?.value||'active'}});document.activeElement?.blur();await loadAll();refreshDrawer();toast('Store saved.');}catch(ex){m.textContent=ex.message;b.disabled=false;}return;}
    const cd=e.target.closest('[data-claim-decision]');if(cd){e.preventDefault();const b=$('[type=submit]',cd),m=$('[data-claim-msg]',cd);b.disabled=true;delete S.clOpen[cd.dataset.claimDecision];try{await api('/admin/claims/'+cd.dataset.claimDecision,{method:'POST',body:{status:cd.status.value,reply:cd.reply.value}});document.activeElement?.blur();await loadAll();if(S.tab==='claims')renderClaims();else refreshDrawer();toast('Claim decision saved.');}catch(ex){m.textContent=ex.message;b.disabled=false;}return;}
    const pq=e.target.closest('[data-product-quote]');if(pq){e.preventDefault();const b=$('[type=submit]',pq),m=$('[data-quote-msg]',pq);b.disabled=true;try{await api('/admin/products/'+pq.dataset.productQuote,{method:'POST',body:{status:pq.status.value,unitPrice:pq.unitPrice.value,shipping:pq.shipping.value,note:pq.note.value}});document.activeElement?.blur();delete S.pqOpen[pq.dataset.productQuote];await loadAll();if(S.tab==='products')renderProducts();else refreshDrawer();toast('Quote saved.');}catch(ex){m.textContent=ex.message;b.disabled=false;}return;}
    const inf=e.target.closest('[data-invoice-form]');
    if(inf){e.preventDefault();const b=$('[type=submit]',inf),m=$('[data-invoice-msg]',inf);b.disabled=true;try{const file=await invoiceFile(inf);if(!file)throw new Error('Choose the receipt file.');await api('/admin/invoices',{method:'POST',body:{clientId:Number(inf.dataset.invoiceForm),orderIds:inf.dataset.orderId?[Number(inf.dataset.orderId)]:PO.picked(inf),paymentId:inf.invoicePayment?.value||null,date:inf.invoiceDate.value,file}});document.activeElement?.blur();inf.reset();invoiceFiles=(await api('/admin/invoices?clientId='+inf.dataset.invoiceForm)).invoices;refreshDrawer();toast('Receipt saved. The client can download it now.');}catch(ex){m.textContent=ex.message;b.disabled=false;}return;}
    // Attach a receipt to a payment: saved with the payment and its orders; the client is notified and can download it.
    // Record refund: money sent back to the client from cancelled orders' credit.
    const rff = e.target.closest('[data-refund-form]');
    if (rff) {
      e.preventDefault(); const b = $('[type=submit]', rff), m = $('[data-refund-msg]', rff); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try { await api('/admin/refunds', { method: 'POST', body: { clientId: S.drawer.id, amount: rff.amount.value, date: rff.date.value, method: rff.method.value, note: rff.note.value } }); await loadAll(); await loadPayments(S.drawer.id); fillClient(clientOf(S.drawer.id), false); toast('Refund recorded. The client sees it on their Payments page.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const rf = e.target.closest('[data-receipt-form]');
    if (rf) {
      e.preventDefault();
      const b = $('[type=submit]', rf), m = $('[data-receipt-msg]', rf); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try {
        const p = payments.find(x => x.id === Number(rf.dataset.receiptForm)), file = await invoiceFile(rf);
        if (!p) throw new Error('Payment not found.'); if (!file) throw new Error('Choose the receipt file.');
        await api('/admin/invoices', { method: 'POST', body: { clientId: S.drawer.id, paymentId: p.id, orderIds: p.orderIds || [], date: rf.invoiceDate.value, file } });
        delete S.drawer.payAttach; rf.reset(); document.activeElement?.blur(); await loadPayments(S.drawer.id); fillClient(clientOf(S.drawer.id), false); toast('Receipt sent. The client can download it now.');
      } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const rmf = e.target.closest('[data-remind-form]');
    if (rmf) { // pay reminder to a client (4 Dec 2026)
      e.preventDefault();
      const b = $('[type=submit]', rmf), m = $('[data-remind-msg]', rmf); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      const id = Number(rmf.dataset.remindForm);
      try { await api('/admin/pay-reminders', { method: 'POST', body: { clientId: id, note: rmf.note.value } }); toast('Reminder sent'); await loadPayments(id); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const abf = e.target.closest('[data-admin-billing]');
    if (abf) {
      e.preventDefault();
      const b = $('[type=submit]', abf), m = $('[data-billing-msg]', abf); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try { const r = await api('/admin/billing/' + abf.dataset.adminBilling, { method: 'POST', body: { name: abf.name.value, company: abf.company.value, address: abf.address.value, email: abf.email.value, phone: abf.phone.value } }); billing = r.billing; delete abf.dataset.dirty; document.activeElement?.blur(); fillClient(clientOf(Number(abf.dataset.adminBilling)), false); toast('Billing details saved.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
      return;
    }
    const pf = e.target.closest('[data-pay-form]');
    if (pf) {
      e.preventDefault();
      const m = $('[data-pay-msg]');
      try {
        const b=$('[type=submit]',pf);if(b.disabled)return;b.disabled=true;
        const file=await invoiceFile(pf);
        let invoiceError='';
        // The ticked orders go with the payment; a transfer confirmation is recorded through its own route (credited once).
        const orderIds=PO.picked(pf), body={ amount: pf.amount.value, method: pf.method.value, note: pf.note.value, paidAt: pf.paidAt.value, orderIds };
        const paymentId=pf.dataset.transfer ? (await api('/admin/transfers/'+pf.dataset.transfer+'/record',{method:'POST',body})).transfer?.paymentId : (await api('/admin/payments', { method: 'POST', body: { clientId: Number(pf.dataset.payForm), ...body } })).id;
        if(file){try{await api('/admin/invoices',{method:'POST',body:{clientId:Number(pf.dataset.payForm),paymentId,orderIds,date:pf.paidAt.value,file}});}catch(ex){invoiceError='Payment recorded; the receipt upload failed. Use Attach receipt on the payment to try again. '+ex.message;}}
        delete S.drawer.transferId; delete S.drawer.payNew; delete pf.dataset.dirty; document.activeElement?.blur();pf.reset(); await loadAll(); renderList(); await loadPayments(Number(pf.dataset.payForm)); fillClient(clientOf(Number(pf.dataset.payForm)), false); toast(invoiceError||(orderIds.length ? `Payment recorded for ${orderIds.length} order${orderIds.length === 1 ? '' : 's'}.` : 'Payment recorded.'));
      } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err';$('[type=submit]',pf).disabled=false; }
      return;
    }
    const sf = e.target.closest('[data-sub-form]');
    if (sf) {
      e.preventDefault();
      const m = $('[data-sub-msg]');
      const body = { subStatus: sf.subStatus.value, trialStart: sf.trialStart.value, trialEnd: sf.trialEnd.value, subLastPayment: sf.subLastPayment.value };
      try { await api('/admin/users/' + sf.dataset.subForm, { method: 'POST', body }); document.activeElement?.blur(); await loadAll(); renderList(); fillClient(clientOf(sf.dataset.subForm)); toast('Subscription saved.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      return;
    }
    const af = e.target.closest('[data-account-form]');
    if (af) {
      e.preventDefault();
      const m = $('[data-account-msg]'), body = { name: af.name.value, username: af.username.value.trim(), active: af.active.value === 'true', commissionPerOrder: af.commissionPerOrder.value === '' ? null : af.commissionPerOrder.value, applyFeeTo: af.applyFeeTo.value };

      try { const r = await api('/admin/users/' + af.dataset.accountForm, { method: 'POST', body }); document.activeElement?.blur(); tell({ type: 'dl-clients-changed' }); await loadAll(); renderList(); fillClient(clientOf(af.dataset.accountForm)); toast(body.applyFeeTo !== 'new' ? `Account saved. Fee updated on ${r.ordersUpdated ?? 0} existing orders.` : 'Account saved.'); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
    }
  });
  function onParentMessage(e) {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const m = e.data || {};
    if (m.type === 'dl-open-client' && clientOf(m.id)) openClient(m.id, m.tab === 'payments' ? 'payments' : 'orders');
    if (m.type === 'dl-add-admin') openAddAccount('admin');
    if (m.type === 'dl-new-order') { if (S.tab !== 'orders') { S.tab = 'orders'; if (S.ov) renderTab(); } openOrderForm(null, ''); }
    if (m.type === 'dl-set-tab' && ['overview', 'orders', 'clients', 'claims', 'products', 'settings'].includes(m.tab) && m.tab !== S.tab) { S.tab = m.tab; if (S.ov) renderTab(); }
    if (m.type === 'dl-open-leads') { const go = () => $('[data-leads]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (S.tab !== 'overview') { S.tab = 'overview'; if (S.ov) renderTab(); } setTimeout(go, 400); return; }
    if(m.type==='dl-open-products'){S.tab='products';loadAll().then(renderTab);return;}
    if (m.type === 'dl-open-order') {
      const go = () => { if (S.orders.some(o => o.id === m.id)) openOrder(m.id, m.focus); };
      if (S.orders.some(o => o.id === m.id)) go(); else loadAll().then(() => { renderList(); go(); });
    }
  }

  // The bell ("Mark all as read", opening a notification) changed what's seen: refresh the update tags.
  addEventListener('storage', e => { if (/^dl_notif_read/.test(e.key || '')) { readCache = null; if (S.ov) { renderKpis(); renderList(); } } });

  boot();
})();
