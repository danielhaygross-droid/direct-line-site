  // ---------- boot ----------
  async function boot() {
    let me;
    try { me = await api('/me'); }
    catch (e) {
      if (e.status === 401 || e.status === 403) return renderLogin(document.body, { title: 'Admin sign in', subtitle: 'Direct Line team access.' });
      $('#boot').textContent = e.message; return;
    }
    if (me.role !== 'admin') { location.href = me.role === 'supplier' ? '/supplier/' : '/portal/'; return; }
    shell();
    await loadAll();
    $('#boot').remove(); $('#app').hidden = false;
    renderTab();
    addEventListener('message', onParentMessage);
    window.DLAdminReady = true;
    tell({ type: 'dl-admin-ready' });
    setInterval(poll, 20000);
    document.addEventListener('visibilitychange', poll);
  }

  // What the supplier paid us so far (Supplier share payments): comes off Our earnings (16 Nov 2026).
  // + the subscription charges by day (6 Dec 2026), so Our earnings can count them in any period (dist/p/earnings-statement.js).
  async function loadSharePaid() { try { const d = await api('/admin/supplier-share'); S.sharePaid = d.paid || 0; S.shareSubs = d.subs || []; } catch (e) { S.sharePaid = S.sharePaid || 0; S.shareSubs = S.shareSubs || []; } }
  async function loadAll() {
    // Seen state from the server first (same New orders / New updates on every device, 30 Nov 2026).
    const [ov, o, p, c, stores, archived] = await Promise.all([(window.DLReadSync ? window.DLReadSync.sync(true).then(() => { readCache = null; }, () => {}) : Promise.resolve()).then(() => api('/admin/overview')), api('/admin/orders'),api('/admin/products'),api('/admin/claims'),api('/admin/client-stores'),api('/admin/orders?archived=1'), loadReceipts(), loadSharePaid()]);
    S.ov = ov; S.orders = o.orders;
    // Orders the client's credit already covers are not owed (12 Nov 2026): flagged once here, read by tags and filters.
    window.DLPayOrders.markCovered(S.orders, id => ov.clients.find(c => c.id === id)?.outstanding ?? Infinity, () => [], id => Math.round(((ov.cancelled?.clients || []).find(r => r.clientId === id)?.feesOwed || 0) * 100)); S.archivedOrders = archived.orders; S.products=p.products; S.claims=c.claims;S.stores=stores.stores; window.DL.setRates(ov.rates, ov.shipping?.options);
    if (S.filter === null) S.filter = S.orders.some(x => newUpdates(x).length) ? 'all' : S.orders.some(x => x.status === 'cancellation_requested') ? 'cancellation_requested' : S.orders.some(x => x.unreadMessages) ? 'followups' : S.orders.some(x => x.status === 'pending') ? 'pending' : 'all';
    renderKpis();
    tell({ type: 'dl-followups', unread: unreadTotal() });
  }
  // Refresh lists without wiping what the admin is doing.
  async function poll() {
    if (document.hidden || !S.ov || window.DL.idle()) return;
    const a = document.activeElement;
    const busy = a && a.matches('select, input, textarea') && !a.matches('[data-q],[data-cq]');
    try { await loadAll(); } catch (e) { return; }
    if (!busy) { renderList(); if (S.drawer?.kind==='client' && S.drawer.tab==='payments') await loadPayments(S.drawer.id); else refreshDrawer(); }
  }

