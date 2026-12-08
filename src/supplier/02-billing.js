
  // ---------- Billing: balance per client + supplier share ----------
  const balCell = b => b > 0.004 ? `<span class="sp-bal owe"><small>${t('Still owes')}</small><b>${money(b)}</b></span>`
    : b < -0.004 ? `<span class="sp-bal credit"><small>${t('Credit')}</small><b>${money(-b)}</b></span>`
    : `<span class="sp-bal zero"><small>${t('All paid')}</small><b>${money(0)}</b></span>`;
  const countLine = c => `${c.ordersTotal} ${t(c.ordersTotal === 1 ? 'order' : 'orders')}${c.cancelledCount ? ` · ${c.cancelledCount} ${t('cancelled')}` : ''}`;
  // Pay reminder (4 Dec 2026): when the last one went out, and whether another can be sent (one per 24 hours).
  const remAgo = sec => { const d = Math.max(0, Math.floor(Date.now() / 1000) - sec); return d < 60 ? t('just now') : d < 3600 ? Math.floor(d / 60) + ' ' + t('min ago') : d < 86400 ? Math.floor(d / 3600) + ' ' + t('h ago') : fmtDay(sec); };
  const remRecent = c => !!(c.reminder && Date.now() / 1000 - c.reminder.at < 86400);
  const remTag = c => c.reminder ? `<small class="sp-remind-tag" data-remind-tag>${t('Reminder sent')} ${esc(remAgo(c.reminder.at))}${c.reminder.by ? ` · ${esc(c.reminder.by)}` : ''}</small>` : '';
  Object.assign(ZH, { 'What to send Direct Line': '需要付给 Direct Line 的款项', 'Still to send': '还需支付', 'Direct Line’s part': 'Direct Line 的部分', 'All months': '所有月份',
    'Direct Line fees': 'Direct Line 服务费', 'Supplier share': '供应商分成', 'Subscriptions': '订阅费', 'Month': '月份', 'Total': '合计', 'Paid': '已付',
    'Your payments count for the oldest month first. Direct Line records them.': '您的付款先计入最早的月份。付款由 Direct Line 记录。', 'Counts toward the next months.': '计入之后的月份。', 'Nothing to send yet.': '暂时没有需要支付的款项。' });
  // What to send Direct Line (Erwin, 6 Dec 2026): clients pay the supplier, so Direct Line's fees, the supplier share and the
  // subscriptions are all with the supplier. Month totals only (never our fee on one order); the supplier's payments count
  // for the oldest month first (server/supplier-portal.mjs sendStatement, dist/p/earnings-statement.js).
  const sendIntro = rate => lang === 'zh'
    ? `客户把钱付给您，所以 Direct Line 的部分在您那里，直到您付给 Direct Line：Direct Line 服务费、供应商分成（每个订单 ${money(rate)}，已取消的订单不算）和客户账单上的订阅费。`
    : `Clients pay you, so Direct Line’s part stays with you until you send it: Direct Line’s fees, the supplier share (${money(rate)} for every order, cancelled orders don’t count) and the subscriptions on clients’ bills.`;
  const monthLabel = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  function sendHTML(st, sh) {
    if (!st) return '';
    const A = st.all, ahead = st.paidAhead > 0.004, red = v => v > 0.004 ? 'red' : '';
    const rows = st.months.filter(m => m.total > 0.004).map(m => `<tr><td><b>${esc(monthLabel(m.month))}</b><small class="sp-phone-only">${money(m.ourFees)} ${t('Direct Line fees')} · ${money(m.supplierPart)} ${t('Supplier share')}${m.subscriptions ? ` · ${money(m.subscriptions)} ${t('Subscriptions')}` : ''}</small></td>
        <td class="num">${m.orders}</td><td class="num">${money(m.ourFees)}</td><td class="num">${money(m.supplierPart)}</td><td class="num">${money(m.subscriptions)}</td><td class="num"><b>${money(m.total)}</b></td><td class="num">${money(m.paid)}</td><td class="num"><b class="${red(m.toSend)}">${money(m.toSend)}</b></td></tr>`).join('');
    return `<section class="card sp-card sp-send" data-send><div class="sp-card-h"><h2>${t('What to send Direct Line')}</h2><span class="sp-due">${t(ahead && A.toSend < 0.005 ? 'Paid ahead' : 'Still to send')} · <b class="${ahead && A.toSend < 0.005 ? 'mint' : red(A.toSend)}">${money(ahead && A.toSend < 0.005 ? st.paidAhead : A.toSend)}</b></span></div>
        <p class="sp-sub">${sendIntro(sh.rate)}</p>
        <div class="sp-mini ${ahead ? '' : 'three'}"><div><small>${t('Direct Line’s part')}</small><b>${money(A.total)}</b><span>${t('All months')}</span></div>
          <div><small>${t('Paid to Direct Line')}</small><b>${money(st.paidIn)}</b><span>${sh.lastPaidAt ? t('Last payment') + ' ' + esc(fmtDay(sh.lastPaidAt)) : t('No payment yet')}</span></div>
          <div><small>${t('Still to send')}</small><b class="${red(A.toSend)}">${money(A.toSend)}</b></div>
          ${ahead ? `<div><small>${t('Paid ahead')}</small><b class="mint">${money(st.paidAhead)}</b><span>${t('Counts toward the next months.')}</span></div>` : ''}</div>
        ${rows ? `<div class="sp-table-wrap"><table class="sp-table sp-send-tbl"><thead><tr><th>${t('Month')}</th><th class="num">${t('Orders')}</th><th class="num">${t('Direct Line fees')}</th><th class="num">${t('Supplier share')}</th><th class="num">${t('Subscriptions')}</th><th class="num">${t('Total')}</th><th class="num">${t('Paid')}</th><th class="num">${t('Still to send')}</th></tr></thead><tbody>${rows}</tbody>
          <tfoot><tr><td><b>${t('All months')}</b></td><td class="num">${A.orders}</td><td class="num">${money(A.ourFees)}</td><td class="num">${money(A.supplierPart)}</td><td class="num">${money(A.subscriptions)}</td><td class="num"><b>${money(A.total)}</b></td><td class="num">${money(A.paid)}</td><td class="num"><b class="${red(A.toSend)}">${money(A.toSend)}</b></td></tr></tfoot></table></div>
          <p class="sp-foot">${t('Your payments count for the oldest month first. Direct Line records them.')}</p>` : `<p class="sp-empty">${t('Nothing to send yet.')}</p>`}
      </section>${paysHTML(st)}`;
  }
  // Your payments to Direct Line (9 Dec 2026, from the one ledger server/ledger.mjs): each payment, the months it paid
  // (oldest first) and what was still to send after it, plus a month graph of owed vs paid. Month totals only.
  Object.assign(ZH, { 'Your payments to Direct Line': '您付给 Direct Line 的款项', 'No payment recorded yet.': '还没有付款记录。', 'Paid for': '支付的月份',
    'ahead': '预付', 'Still to send after this payment': '这笔付款后还需支付', 'Owed and paid by month': '每月应付与已付', 'Owed to Direct Line': '应付 Direct Line',
    'Direct Line fees, the supplier share and the subscriptions of that month': '当月的 Direct Line 服务费、供应商分成和订阅费',
    'What the supplier paid for that month (payments go to the oldest month first)': '当月已付的金额（付款先算最早的月份）', 'Owed minus paid': '应付减已付',
    'Range': '范围', '6 months': '6 个月', '12 months': '12 个月', 'All': '全部', 'Point at a month or tap it to see its numbers.': '指向或点按某个月份查看金额。',
    'Show as a table': '以表格显示', 'No money recorded in this range yet.': '这个范围内还没有金额。', 'Switch on at least one line above.': '请至少打开上面的一项。',
    'Use the arrow keys to see each month': '用方向键查看每个月' });
  const isoDay = d => fmtDay(Date.parse(d + 'T12:00:00Z') / 1000);
  function paysHTML(st) {
    if (!st || !st.payments) return '';
    return `<section class="card sp-card" data-ledger-pays><div class="sp-card-h"><h2>${t('Your payments to Direct Line')}</h2><span class="sp-due">${t('Paid to Direct Line')} · <b>${money(st.paidIn)}</b></span></div>
      <div class="mc" data-supplier-ledger-chart></div>
      ${window.DLLedgerUI.paymentsHTML(st.payments, { money, day: isoDay, month: m => monthLabel(m), t })}</section>`;
  }
  function mountLedgerChart() {
    const el = document.querySelector('[data-supplier-ledger-chart]');
    if (el && S.billing?.statement) window.DLLedgerUI.supplierChart(el, S.billing.statement.months, { money, t, locale: lang === 'zh' ? 'zh-CN' : 'en-GB', key: 'dl-supplier-ledger' });
  }
  function tileList(rows, tone) {
    return `<ul class="sp-tile-list ${tone}">${rows.map(c => `<li><span>${esc(c.name)}</span><b>${money(Math.abs(c.balance))}</b></li>`).join('')}</ul>`;
  }
  function billingHTML(d) {
    const T = d.totals, owe = d.clients.filter(c => c.balance > 0.004), cred = d.clients.filter(c => c.balance < -0.004), sh = d.share;
    const bar = owe.length > 1 ? `<div class="sp-split" aria-hidden="true">${owe.map(c => `<span style="flex:${Math.max(1, Math.round(c.balance * 100))}"></span>`).join('')}</div>` : '';
    const net = T.net;
    const rows = d.clients.map(c => `<tr data-client="${c.id}" tabindex="0">
        <td><b>${esc(c.name)}</b><small>${countLine(c)}</small>${remTag(c)}</td><td class="num">${money(c.orders)}</td><td class="num">${money(c.cancelFees)}</td><td class="num">${money(c.paidForYourPart)}</td>
        <td class="num">${balCell(c.balance)}</td><td class="go">${ICON.next}</td></tr>`).join('');
    const cards = d.clients.map(c => `<button type="button" class="sp-ccard" data-client="${c.id}"><span class="sp-ccard-h"><span><b>${esc(c.name)}</b><small>${countLine(c)}</small>${remTag(c)}</span>${balCell(c.balance)}</span>
        <span class="sp-ccard-n"><span><small>${t('Orders')}</small>${money(c.orders)}</span><span><small>${t('Cancellation fees')}</small>${money(c.cancelFees)}</span><span><small>${t('Paid for your part')}</small>${money(c.paidForYourPart)}</span></span></button>`).join('');
    return `<div class="sp-head"><div><h1>${t('Billing')}</h1><p class="sp-intro">${t('What each client has paid for your part of their orders, and what is still open. Direct Line records the payments.')}</p>
        <p class="sp-upd">${t('Updated')} ${esc(fmtTime(d.updatedAt))} ${t('(China time)')}</p></div></div>
      <section class="sp-tiles">
        <div class="sp-tile dark"><span class="sp-tile-k">${t('Clients still owe')}</span><span class="sp-tile-v">${money(T.stillOwed)}</span>${bar}${owe.length ? tileList(owe, 'gold') : `<p class="sp-tile-n">${t('Nobody owes anything.')}</p>`}</div>
        <div class="sp-tile"><span class="sp-tile-k">${t('Credit for clients')}</span><span class="sp-tile-v mint">${money(T.credit)}</span>${cred.length ? tileList(cred, 'mint') : `<p class="sp-tile-n">${t('No client has credit.')}</p>`}</div>
        <div class="sp-tile"><span class="sp-tile-k">${t('Paid for your part so far')}</span><span class="sp-tile-v">${money(T.paidForYourPart)}</span><p class="sp-tile-n">${t('All payments, recorded by Direct Line')}</p></div>
      </section>
      <p class="sp-rule">${ICON.info}<span><b>${t('Credit = Paid − Orders − Cancellation fees.')}</b> ${t('Above zero, the client paid more than they owe and it counts toward their next orders. Below zero, the client still owes that amount.')}</span></p>
      <section class="card sp-card"><div class="sp-card-h"><h2>${t('Balance per client')}</h2><span class="muted">${t('Open a client to see every payment and order')}</span></div>
        ${d.clients.length ? `<div class="sp-table-wrap"><table class="sp-table sp-click"><thead><tr><th>${t('Client')}</th><th class="num">${t('Orders')}</th><th class="num">${t('Cancellation fees')}</th><th class="num">${t('Paid for your part')}</th><th class="num">${t('Still owes / credit')}</th><th></th></tr></thead>
          <tbody>${rows}</tbody><tfoot><tr><td><b>${t('All clients')}</b></td><td class="num">${money(T.orders)}</td><td class="num">${money(T.cancelFees)}</td><td class="num">${money(T.paidForYourPart)}</td>
          <td class="num">${net >= 0 ? `<span class="sp-bal owe"><small>${t('Net still owed')}</small><b>${money(net)}</b></span>` : `<span class="sp-bal credit"><small>${t('Net credit')}</small><b>${money(-net)}</b></span>`}</td><td></td></tr></tfoot></table></div>
          <div class="sp-cards">${cards}</div>
          <p class="sp-foot">${net >= 0 ? t('Net still owed') : t('Net credit')} ${money(Math.abs(net))} = ${money(T.stillOwed)} ${t('still owed')} − ${money(T.credit)} ${t('credit')}</p>` : `<p class="sp-empty">${t('No clients yet.')}</p>`}
      </section>
      ${sendHTML(d.statement, sh)}`;
  }
