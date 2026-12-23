  // ---------- layout ----------
  // Each section its own title, one line and only its own button (Erwin, 5 Nov 2026: no duplications on each section).
  // Titles are the Control sidebar names.
  const HEADS = {
    overview: ['Clients overview', 'What needs you today, and how the money stands.'],
    orders: ['Client orders', 'Every order your clients send in. Filter, search or open one.', 'order'],
    clients: ['Clients & payments', 'Each client’s account: billed, paid, still owed, and cancelled orders.', 'client'],
    claims: ['Claims', 'Problems clients report with an order, and what we decided.'],
    products: ['Client products', 'Products clients sent for a price, and their cost revision requests.'],
    calculator: ['Calculator', 'Paste a product link or type the weight, and see what the client pays.'],
    settings: ['Fees & settings', 'Our fee per order, how clients pay, the supplier sheet and team accounts.'],
  };
  function headHTML(tab) {
    const [title, line, act] = HEADS[tab] || HEADS.overview;
    // English keeps the gold "&"; Hebrew gets the whole title as one phrase, so it is translated as one.
    const h1 = document.documentElement.lang !== 'he' && title.includes(' & ') ? title.split(' & ').map(esc).join(' <span>&amp;</span> ') : esc(title);
    // Each card has its own time picker since 6 Dec 2026 (renderKpis), so the title line has no picker any more.
    const btn = act === 'order' ? `<button type="button" class="btn btn-primary" data-new-order>${ic('plus')}New order</button>` : act === 'client' ? `<button type="button" class="btn btn-primary" data-add-account="client">${ic('users')}Add client</button>` : '';
    // Reminders to the supplier (4 Dec 2026): from Overview and Orders.
    const rem = ['overview', 'orders'].includes(tab) ? `<button type="button" class="btn" data-remind-supplier>${ic('bell')}Remind supplier</button>` : '';
    return `<div><p class="eyebrow">Direct Line clients</p><h1>${h1}</h1><p>${esc(line)}</p></div><div class="adm-actions">${gsHTML()}${rem}${btn}</div>`;
  }
  function shell() {
    $('#app').innerHTML = `
      <section class="adm-head" data-adm-head>${headHTML(S.tab)}</section>
      <div class="attn-slot" data-attn-slot></div>
      <div class="kpi-wrap" data-kpi-wrap><section class="kpis" data-kpis></section></div>
      <div class="seg" role="tablist" data-main-tabs>${[['overview', 'Overview'], ['orders', 'Orders'], ['clients', 'Clients'], ['claims','Claims'], ['products','Products'], ['calculator', 'Calculator'], ['settings', 'Fees & settings']].map(([k, l]) => `<button type="button" role="tab" data-tab="${k}">${l}<span data-tab-badge="${k}"></span></button>`).join('')}</div>
      <section data-tab-body style="display:grid;gap:14px"></section>`;
    // Inside the Control page its sidebar is the navigation (Erwin, 23 Oct 2026): no second row of tabs here.
    try { if (window.parent !== window && window.parent.document.querySelector('.nav-item[data-client-tab]')) document.body.classList.add('in-control'); } catch (e) { /* another origin */ }
    $('#app').addEventListener('click', onClick);
    $('#app').addEventListener('input', onInput);
    $('#app').addEventListener('change', onChange);
  }
  // One time picker per card (Erwin, 6 Dec 2026: "separate the sorting of time date and month"): each card shows All time,
  // one calendar month or chosen days (from–to), on its own; orders count by their order date. Remembered per card on this
  // device; the old shared month picker's choice is where every card starts.
  const kpiKey = k => 'dl-admin-kpi-period-' + k;
  function kpiPeriod(k) {
    let v = 'all';
    try { v = localStorage.getItem(kpiKey(k)) || localStorage.getItem('dl-admin-kpi-month') || 'all'; } catch (e) { /* private mode */ }
    return window.DLEarnings.periodRange(v) ? v : 'all';
  }
  function setKpiPeriod(k, v) { try { localStorage.setItem(kpiKey(k), v); } catch (e) { /* private mode */ } }
  // The name of a period: a month by name, days as "1 Nov 2026 – 15 Dec 2026".
  function periodName(p) {
    if (p === 'all') return '';
    if (/^\d{4}-\d{2}$/.test(p)) return window.DLClientStoreUI.monthName(p);
    const r = window.DLEarnings.periodRange(p), d = s => window.DL.isoDay(s);
    return r ? (r.from === r.to ? d(r.from) : `${d(r.from)} – ${d(r.to)}`) : '';
  }
  function periodPicker(key, label, p, months) {
    const days = p !== 'all' && !/^\d{4}-\d{2}$/.test(p);
    return `<label class="kpi-period"><span class="kpi-period-k">Period</span><select data-kpi-period="${key}" aria-label="${esc(label)}">`
      + `<option value="all"${p === 'all' ? ' selected' : ''}>All time</option>`
      + (days ? `<option value="${esc(p)}" selected data-no-i18n>${esc(periodName(p))}</option>` : '')
      + `<option value="dates">Choose dates…</option>`
      + months.map(m => `<option value="${m}"${m === p ? ' selected' : ''} data-no-i18n>${esc(window.DLClientStoreUI.monthName(m))}</option>`).join('')
      + `</select></label>`;
  }
  // "Choose dates…": a From / To line under the cards (never squeezed into a small card on a phone).
  function showKpiDates(key) {
    closeCardWindow(false);
    const wrap = $('[data-kpi-wrap]'); wrap.querySelector('[data-kpi-dates]')?.remove();
    const now = new Date(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const r = window.DLEarnings.periodRange(kpiPeriod(key)), cur = kpiPeriod(key) === 'all' ? null : r;
    const from = cur ? cur.from : iso(new Date(now.getFullYear(), now.getMonth(), 1)), to = cur ? cur.to : iso(now);
    const name = { clients: 'Clients', orders: 'Orders', unpaid: 'Not paid yet', earnings: 'Our earnings' }[key];
    wrap.querySelector('[data-kpis]').insertAdjacentHTML('afterend', `<form class="kpi-dates" data-kpi-dates="${key}" novalidate><b>${esc(name)}</b>
      <label><span>From</span><input type="date" data-kd-from value="${from}" required></label><label><span>To</span><input type="date" data-kd-to value="${to}" required></label>
      <span class="kpi-dates-act"><button type="submit" class="btn btn-primary">Show</button><button type="button" class="btn" data-kd-cancel>Cancel</button></span><span class="kpi-dates-err" role="alert" data-kd-err></span></form>`);
    wrap.querySelector('[data-kd-from]').focus();
  }
  document.addEventListener('change', e => {
    const sel = e.target.closest?.('[data-kpi-period]'); if (!sel) return;
    if (sel.value === 'dates') { showKpiDates(sel.dataset.kpiPeriod); return; }
    $('[data-kpi-dates]')?.remove(); setKpiPeriod(sel.dataset.kpiPeriod, sel.value); renderKpis();
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest?.('[data-kpi-dates]'); if (!form) return;
    e.preventDefault();
    const from = form.querySelector('[data-kd-from]').value, to = form.querySelector('[data-kd-to]').value, p = `${from}~${to}`;
    if (!window.DLEarnings.periodRange(p)) { form.querySelector('[data-kd-err]').textContent = (window.DLi18n?.t || (x => x))(from && to && from > to ? 'The start date must be before the end date.' : 'Choose both dates.'); return; }
    setKpiPeriod(form.dataset.kpiDates, p); form.remove(); renderKpis();
  });
  document.addEventListener('click', e => { if (!e.target.closest?.('[data-kd-cancel]')) return; $('[data-kpi-dates]')?.remove(); renderKpis(); });
  function renderKpis() {
    // Four cards (Erwin, 23 Oct 2026); a click opens the details window with one smart button (02-card-window.js, 5 Nov).
    // Every card works out its numbers for its own period (6 Dec 2026).
    const F = { clients: kpiFacts(kpiPeriod('clients')), orders: kpiFacts(kpiPeriod('orders')), unpaid: kpiFacts(kpiPeriod('unpaid')), earnings: kpiFacts(kpiPeriod('earnings')) };
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, money2 = c => money(c / 100);
    const fc = F.clients, fo = F.orders, fu = F.unpaid, fe = F.earnings;
    // Orders: how many are shipped (the jobs, like waiting or need cost, are in "Needs your attention" under the cards).
    const shipped = fo.os.filter(o => ['shipped', 'delivered'].includes(o.status)).length, notShipped = fo.os.length - shipped;
    const earnSub = [...(fe.supC ? [`${money2(fe.feesC)} client fees`, `${money2(fe.supC)} supplier share`] : []), ...(fe.subC ? [`${money2(fe.subC)} subscriptions`] : []),
      ...(fe.hasPays ? [`${money2(fe.supPaidC)} paid to us by the supplier`, `${money2(fe.leftC)} still to receive`, ...(fe.aheadC ? [`${money2(fe.aheadC)} paid ahead`] : [])] : [`${money2(fe.collectedC)} collected`, `${money2(fe.feesC - fe.collectedC - fe.noBillC)} not paid yet`, ...(fe.noBillC ? [`${money2(fe.noBillC)} not billed yet`] : [])]),
      fe.keptOn.length ? `${plural(fe.os.length, 'order')} + ${fe.keptOn.length} cancelled with a fee kept` : `${plural(fe.os.length, 'order')}`];
    const cards = [
      { key: 'clients', k: 'Clients', v: fc.clientsN, sub: [fc.month === 'all' ? (fc.owing ? `${plural(fc.owing, 'client')} with unpaid orders` : plural(fc.cl.length, 'account')) : 'with orders in this period'], icon: 'users', tone: 'var(--blue)' },
      { key: 'orders', k: 'Orders', v: fo.os.length, sub: fo.os.length ? [`${fo.paidOs.length} paid`, notShipped ? `${notShipped} not shipped yet` : '', shipped ? `${shipped} shipped` : ''].filter(Boolean) : ['No orders yet'], sub2: fo.cxN ? `${fo.cxN} cancelled, not counted` : '', icon: 'orders', tone: 'var(--orange)' },
      { key: 'unpaid', k: 'Not paid yet', v: money2(fu.balanceC), sub: fu.owesL.length ? [plural(fu.owesL.length, 'order'), plural(fu.owing, 'client'), fu.oldest ? `oldest ${fu.PO.day(fu.oldest)}` : ''].filter(Boolean) : [fu.month === 'all' ? 'Every billed order is paid' : 'Nothing unpaid in this period'], sub3: fu.balanceC > 0 ? `Without our fee ${money2(fu.balanceC - fu.feePartC)} · our fee ${money2(fu.feePartC)}` : '', icon: 'money', tone: fu.late ? 'var(--red)' : fu.balanceC > 0 ? 'var(--orange)' : 'var(--mint)', owe: fu.balanceC > 0, late: fu.late },
      { key: 'earnings', k: 'Our earnings', v: money2(fe.totalC), sub: earnSub, icon: 'check', tone: 'var(--gold)', hero: true },
    ];
    $('[data-kpis]').innerHTML = cards.map(c => `<div class="kpi-cell${c.hero ? ' hero' : ''}" data-kpi-cell="${c.key}"><button type="button" class="stat stat-go${c.hero ? ' hero' : ''}${c.owe ? ' owe' : ''}${c.late ? ' late' : ''}" style="--tone:${c.tone}" data-kpi-card="${c.key}" aria-haspopup="dialog" aria-expanded="${kpiWin === c.key}" title="Show details"><span class="stat-ic">${ic(c.icon)}</span><small>${esc(c.k)}</small><strong>${c.v}</strong><em>${c.sub.map(x => `<span>${esc(x)}</span>`).join(' · ')}</em>${c.sub2 ? `<em class="stat-note">${esc(c.sub2)}</em>` : ''}${c.sub3 ? `<em class="stat-fee">${esc(c.sub3)}</em>` : ''}</button>${periodPicker(c.key, c.k, F[c.key].month, F[c.key].months)}</div>`).join('');
    if (kpiWin) showCardWindow(kpiWin, false);
    const unread = S.orders.filter(o => o.unreadMessages).length;
    const b = $('[data-tab-badge="orders"]'); if (b) b.innerHTML = unread ? `<span class="badge-new">${unread}</span>` : '';
  }
  function renderTab() {
    $$('[data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === S.tab); b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)); });
    // The summary cards (and their month picker) belong to Clients overview only (Erwin, 4 Nov 2026), not to every section.
    for (const el of $$('[data-kpis]')) el.style.display = S.tab === 'overview' ? '' : 'none';
    for (const el of $$('[data-attn-slot]')) { el.style.display = S.tab === 'overview' ? '' : 'none'; if (S.tab !== 'overview') el.innerHTML = ''; }
    if (S.tab !== 'overview') closeCardWindow(false);
    const head = $('[data-adm-head]'); if (head) head.innerHTML = headHTML(S.tab);
    if (S.tab === 'overview' && S.ov) renderKpis();
    if(S.tab==='claims'){renderClaims();return;}
    if(S.tab==='products'){renderProducts();return;}
    const body = $('[data-tab-body]');
    if (S.tab === 'orders') {
      body.innerHTML = `<div class="bar"><div class="chips" data-chips></div><div class="bar-r">${sortPick('admin-orders-2', ADMIN_ORDER_SORTS)}<span data-period-slot></span><select data-client-filter aria-label="Client"></select><label class="search"><span class="sr">Search orders</span>${ic('search')}<input type="search" placeholder="Search order, tracking, client…" value="${esc(S.q)}" data-q></label></div></div>
        <section class="card" data-list></section>`;
    } else if (S.tab === 'clients') {
      body.innerHTML = `<div class="bar"><label class="search"><span class="sr">Search clients</span>${ic('search')}<input type="search" placeholder="Search clients…" value="${esc(S.cq)}" data-cq></label>${sortPick('admin-clients', CLIENT_SORTS)}</div>
        <div data-receipts-slot></div><section class="card" data-list></section><div data-cancelled-slot></div>`;
    } else if (S.tab === 'overview') body.innerHTML = '<div class="ovw" data-overview></div>';
    else if (S.tab === 'calculator') { body.innerHTML = '<section class="card card-pad" data-calc-card><div data-ship-root></div></section>'; bindCalc(); return; }
    else body.innerHTML = settingsHTML();
    renderList();
    if (S.tab === 'settings') bindSettings();
  }
