  // ---------- Money > Payments: "Money by dates" (Erwin's hand-off, 13 Dec 2026; admins only) ----------
  // The shared date picker (DLDates, as on the supplier's Billing > client page) on one client's money: tiles for the
  // picked dates (orders placed, billed, supplier cost, our fee, our profit, paid by the client, cancelled, cancel fees),
  // "Compare with the period before", a breakdown by day / week / month whose Total row equals the tiles, and Export to
  // Excel. The payment cards below follow the dates; the statement and balance stay all time. State: S.mdates, kept
  // across clients. Events: src/admin/14-events.js (mdEvent).
  //   orders placed  orders by order date, else created day (DLClientStoreMath.dateKey, same as the client portal; cancelled ones included)
  //   billed / supplier cost  not cancelled
  //   our fee / our profit  orderProfitParts / orderProfit (00-start.js)    paid  live payments by paidAt
  //   cancelled / cancel fees  cancelledMoney.orders by the day cancelled (matchDay)
  const MD_KEYS = ['orders', 'billed', 'cost', 'fee', 'profit', 'paid', 'cancelled', 'cancelFees'];
  const MD_TILES = [['orders', 'Orders placed', 0], ['billed', 'Billed', 1], ['cost', 'Supplier cost', 1], ['fee', 'Our fee', 1], ['profit', 'Our profit', 1], ['paid', 'Paid by client', 1], ['cancelled', 'Cancelled orders', 0], ['cancelFees', 'Cancel fees', 1]];
  const MD_COLS = [['orders', 'Orders', 0], ['billed', 'Billed', 1], ['fee', 'Our fee', 1], ['profit', 'Profit', 1], ['paid', 'Paid', 1], ['cancelled', 'Cancelled orders', 0], ['cancelFees', 'Cancel fees', 1]];
  const MD_UNIT = { day: 'Day', week: 'Week', month: 'Month' };
  function mdState() { if (!S.mdates) S.mdates = { p: window.DLDates.fresh(), group: '', compare: true }; return S.mdates; }
  const mdLang = () => { const he = window.DLi18n?.lang === 'he'; return { he, t: he ? window.DLi18n.t : s => s, locale: he ? 'he-IL' : 'en-GB' }; };
  const mdC = n => Math.round(Number(n || 0) * 100);
  // Everything of this client that can land in a period, each with its moment (seconds) or its day (orders, cancellations).
  function mdItems(c) {
    const orders = S.orders.filter(o => o.clientId === c.id && !o.archived).map(o => {
      const live = o.status !== 'cancelled', pp = orderProfitParts(o);
      const day = window.DLClientStoreMath.dateKey(o);
      return { day, at: Date.parse(day + 'T12:00:00') / 1000, v: { orders: 1, billed: live ? mdC(o.price) : 0, cost: live ? mdC(o.supplierCost) : 0, fee: mdC(pp.fee), profit: mdC(orderProfit(o)) } };
    });
    const paid = payments.filter(p => !p.archived).map(p => ({ at: Number(p.paidAt), v: { paid: mdC(p.amount) } }));
    const cx = (cancelledMoney?.orders || []).map(o => ({ day: o.day, at: Date.parse(o.day + 'T12:00:00') / 1000, v: { cancelled: 1, cancelFees: mdC(o.fee) } }));
    return [...orders, ...paid, ...cx];
  }
  const mdIn = (x, p) => (x.day ? window.DLDates.matchDay(x.day, p) : window.DLDates.match(x.at, p));
  function mdSum(items, p) {
    const t = Object.fromEntries(MD_KEYS.map(k => [k, 0]));
    for (const x of items) if (mdIn(x, p)) for (const k in x.v) t[k] += x.v[k];
    return t;
  }
  // Auto breakdown (hand-off): by day for a day or week, by week for a month, by month for a year, all time or longer.
  function mdAutoGroup(p) {
    if (p.k === 'day' || p.k === 'week' || p.k === 'dates') return 'day';
    if (p.k === 'month') return 'week';
    if (p.k === 'range') { const n = window.DLDates.span(p); return n == null ? 'month' : n <= 14 ? 'day' : n <= 62 ? 'week' : 'month'; }
    return 'month';
  }
  function mdRows(items, p, unit) {
    const map = new Map();
    for (const x of items) {
      if (!mdIn(x, p)) continue;
      const key = window.DLDates.bucket(x.day || x.at, unit); if (!key) continue;
      if (!map.has(key)) map.set(key, Object.fromEntries([['key', key], ...MD_KEYS.map(k => [k, 0])]));
      const r = map.get(key); for (const k in x.v) r[k] += x.v[k];
    }
    return [...map.values()].sort((a, b) => b.key.localeCompare(a.key)); // newest first
  }
  function mdView(c) {
    const DF = window.DLDates, st = mdState(), L = mdLang(), items = mdItems(c);
    const prevP = DF.previous(st.p), cmp = !!prevP && st.compare, unit = st.group || mdAutoGroup(st.p);
    return { DF, st, ...L, items, now: mdSum(items, st.p), prevP, cmp, before: cmp ? mdSum(items, prevP) : null, unit, rows: mdRows(items, st.p, unit),
      label: DF.active(st.p) ? DF.label(st.p, L) : L.t('All time') };
  }
  const mdVal = (isMoney, v) => (isMoney ? money(v / 100) : String(v));
  function mdTile(v, [k, label, isMoney]) {
    let was = '';
    if (v.cmp) {
      const d = v.now[k] - v.before[k], pct = v.before[k] ? Math.round((d / Math.abs(v.before[k])) * 100) : null;
      const sign = d > 0 ? '+' : d < 0 ? '-' : '', tone = ['cancelled', 'cancelFees', 'cost'].includes(k) ? '' : d > 0 ? ' pos' : d < 0 ? ' neg' : '';
      was = `<small class="md-was" data-md-was><span>Before</span> <span data-md-before data-no-i18n>${esc(mdVal(isMoney, v.before[k]))}</span> · <span class="md-d${tone}" data-md-change data-no-i18n>${d ? sign + esc(mdVal(isMoney, Math.abs(d))) : '±0'}${pct != null && d ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}</span></small>`;
    }
    return `<div class="md-tile${k === 'profit' ? ' md-profit' : ''}" data-md="${k}"><span>${label}</span><b data-no-i18n>${esc(mdVal(isMoney, v.now[k]))}</b>${was}</div>`;
  }
  function mdTable(v) {
    if (!v.rows.length) return `<p class="note" data-md-empty>Nothing in these dates.</p>`;
    // data-label (already in the screen language) heads each line when a narrow card shows a row as a small stacked card.
    const cells = r => MD_COLS.map(([k, l, m]) => `<td class="num" data-md-col="${k}" data-label="${esc(v.t(l))}" data-no-i18n>${esc(mdVal(m, r[k]))}</td>`).join('');
    return `<div class="table-wrap md-wrap"><table class="tbl md-tbl" data-md-table><thead><tr><th>Period</th>${MD_COLS.map(([, l]) => `<th class="num">${l}</th>`).join('')}</tr></thead>
      <tbody>${v.rows.map(r => `<tr data-md-row="${esc(r.key)}"><td class="md-per" data-no-i18n>${esc(v.DF.bucketLabel(r.key, v.unit, { locale: v.locale }))}</td>${cells(r)}</tr>`).join('')}</tbody>
      <tfoot><tr data-md-total><th>Total</th>${cells(v.now)}</tr></tfoot></table></div>`;
  }
  function moneyDatesHTML(c) {
    const v = mdView(c), secs = v.items.map(x => x.at).filter(Boolean);
    const groups = ['day', 'week', 'month'].map(u => `<button type="button" class="${v.unit === u ? 'on' : ''}" data-md-group="${u}" aria-pressed="${v.unit === u}">${MD_UNIT[u]}</button>`).join('');
    return `<section class="card card-pad md" data-money-dates="${c.id}">
      <div class="md-head"><h3 class="sec-title">Money by dates</h3><span class="md-label" data-md-label data-no-i18n>${esc(v.label)}</span>
        <button type="button" class="btn btn-sm" data-md-excel${v.rows.length ? '' : ' disabled'}>${ic('doc')}Export to Excel</button></div>
      <p class="note md-note">Admins only: the client never sees our fee or our profit.</p>
      ${v.DF.html(v.st.p, secs, { t: v.t, locale: v.locale })}
      ${v.prevP ? `<label class="md-cmp-toggle"><input type="checkbox" data-md-compare${v.cmp ? ' checked' : ''}> <span>Compare with the period before</span>${v.cmp ? ` <span class="md-prev" data-md-prev data-no-i18n>(${esc(v.DF.label(v.prevP, { t: v.t, locale: v.locale }))})</span>` : ''}</label>`
        : `<p class="note md-cmp-off" data-md-cmp-off>${v.st.p.k === 'dates' ? 'Compare with the period before is off for picked dates.' : 'Pick a day, week, month, year or From – to to compare with the period before.'}</p>`}
      <div class="md-tiles">${MD_TILES.map(x => mdTile(v, x)).join('')}</div>
      <div class="md-by"><span class="md-by-l">Breakdown</span><div class="seg" role="group">${groups}</div></div>
      ${mdTable(v)}</section>`;
  }
  // The payment cards follow the picked dates (by the day paid); the statement and the balance stay all time.
  const mdPayments = list => { const p = mdState().p; return window.DLDates.active(p) ? list.filter(x => window.DLDates.match(x.paidAt, p)) : list; };
  const mdAllTimeTag = () => (window.DLDates.active(mdState().p) ? `<p class="md-alltime" data-md-alltime><span class="df-all">All time</span> <span>The statement and the balance count every date.</span></p>` : '');
  function mdExcel(c) {
    const v = mdView(c), X = window.DLExcelExport;
    const head = [v.t('Period'), ...MD_COLS.map(([, l]) => v.t(l))], money = MD_COLS.map(([, , m], i) => (m ? i + 1 : -1)).filter(i => i > 0);
    const row = r => MD_COLS.map(([k, , m]) => (m ? r[k] / 100 : r[k]));
    const rows = [...v.rows.map(r => [v.DF.bucketLabel(r.key, v.unit, { locale: v.locale }), ...row(r)]), [v.t('Total'), ...row(v.now)]];
    const blob = X.table({ title: v.t('Money by dates') + ' — ' + c.name, subtitle: v.label + ' · ' + v.t('Admins only') + ' · ' + new Date().toLocaleDateString(v.locale),
      sheetName: v.t('Money by dates'), head, rows, money, widths: [28, ...MD_COLS.map(() => 14)], rtl: v.he });
    X.download(blob, `Direct-Line-money-${String(c.username || c.id).replace(/[^\w-]+/g, '')}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
  // From 14-events.js: true when the click / change was this card's (the drawer is redrawn).
  function mdEvent(e) {
    const box = e.target.closest?.('[data-money-dates]'); if (!box) return false;
    const st = mdState(), c = clientOf(box.dataset.moneyDates); if (!c) return false;
    let hit = window.DLDates.handle(st.p, e);
    if (hit && e.target.closest('[data-df-k]')) st.group = ''; // a new mode starts on its own grouping again
    if (!hit && e.type === 'click') { const g = e.target.closest('[data-md-group]'); if (g) { st.group = g.dataset.mdGroup; hit = true; } }
    if (!hit && e.type === 'change' && e.target.matches('[data-md-compare]')) { st.compare = e.target.checked; hit = true; }
    if (!hit && e.type === 'click' && e.target.closest('[data-md-excel]')) { mdExcel(c); return true; }
    if (!hit) return false;
    // A soft redraw skips while an input in the panel has focus, so let go of the picker's date box / Compare box first.
    if (box.contains(document.activeElement)) document.activeElement.blur?.();
    fillClient(clientOf(S.drawer.id), true);
    return true;
  }
