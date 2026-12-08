// The one ledger on screen (9 Dec 2026, server/ledger.mjs): the supplier's payments to Direct Line with the months each
// one paid, and the month graphs (supplier: owed vs paid; clients: billed vs paid vs still owed; admins only: our profit).
// Shared by the admin, the client portal and the supplier portal so all three show the same numbers the same way.
//   DLLedgerUI.paymentsHTML(payments, { money, day, month, t })   -> '<ul class="lg-pays">…'
//   DLLedgerUI.supplierChart(el, months, { money, t, locale, key })   months from supplierLedger (newest first is fine)
//   DLLedgerUI.clientChart(el, months, { money, key, title })        months from clientLedgerMonths
//   DLLedgerUI.profitChart(el, months, { money, key })               months from profitMonths (admins only)
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const id = s => s;
  function paymentsHTML(payments, o) {
    // Admin pages translate on screen; text joined with a ':' would not match, so translate here (9 Dec 2026, update-tester).
    const he = !o.t && root.DLi18n && root.DLi18n.lang === 'he', t = o.t || (he ? root.DLi18n.tr : id);
    const day = he ? (iso => iso ? new Date(String(iso).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '') : o.day;
    if (!payments || !payments.length) return `<p class="lg-empty">${esc(t('No payment recorded yet.'))}</p>`;
    return `<ul class="lg-pays">${payments.map(p => `<li class="lg-pay" data-ledger-pay="${p.id}">
      <div class="lg-pay-top"><b class="lg-amt" data-no-i18n>${esc(o.money(p.amount))}</b><span class="lg-day" data-no-i18n>${esc(day(p.date))}</span>${o.remove ? `<button type="button" class="btn btn-sm" data-share-remove="${p.id}">${esc(t('Remove'))}</button>` : ''}</div>
      ${p.note ? `<div class="lg-note" data-no-i18n>${esc(p.note)}</div>` : ''}
      <div class="lg-covers"><span>${esc(t('Paid for'))}:</span> ${p.covers.map(c => `<span class="lg-chip" data-no-i18n>${esc(c.month === 'ahead' ? t('ahead') : o.month(c.month))} ${esc(o.money(c.amount))}</span>`).join(' ')}</div>
      <div class="lg-left"><span>${esc(t('Still to send after this payment'))}:</span> <b data-no-i18n>${esc(o.money(Math.max(0, p.leftAfter)))}</b></div></li>`).join('')}</ul>`;
  }
  const chart = (el, opt) => { if (el && root.DLMoneyChart) root.DLMoneyChart.mount(el, opt); };
  function supplierChart(el, months, o) {
    chart(el, { title: o.title || 'Owed and paid by month', key: o.key || 'dl-ledger-supplier', money: o.money, t: o.t, locale: o.locale, range: 12,
      months: (months || []).map(m => ({ month: m.month, owed: m.total, paid: m.paid, left: m.toSend })),
      series: [
        { key: 'owed', label: 'Owed to Direct Line', tone: 'var(--mc-gold)', note: 'Direct Line fees, the supplier share and the subscriptions of that month' },
        { key: 'paid', label: 'Paid', tone: 'var(--mc-teal)', note: 'What the supplier paid for that month (payments go to the oldest month first)' },
        { key: 'left', label: 'Still to send', tone: 'var(--mc-red)', note: 'Owed minus paid' }] });
  }
  function clientChart(el, months, o) {
    chart(el, { title: o.title || 'Billed and paid by month', key: o.key || 'dl-ledger-client', money: o.money, range: 12,
      months: (months || []).map(m => ({ month: m.month, billed: m.billed, paid: m.paid, balance: Math.max(0, m.balance) })),
      series: [
        { key: 'billed', label: 'Billed', tone: 'var(--mc-gold)', note: 'Orders, changes on the bill and the subscription of that month' },
        { key: 'paid', label: 'Paid', tone: 'var(--mc-teal)', note: 'Payments received that month' },
        { key: 'balance', label: 'Still owed', tone: 'var(--mc-red)', last: true, note: 'What was still owed at the end of that month' }] });
  }
  function profitChart(el, months, o) {
    chart(el, { title: o.title || 'Our profit by month', key: o.key || 'dl-ledger-profit', money: o.money, range: 12,
      months: (months || []).map(m => ({ month: m.month, profit: m.profit, fees: m.fees, share: m.share, subscriptions: m.subscriptions, costs: m.transferCosts })),
      series: [
        { key: 'profit', label: 'Profit', tone: 'var(--mc-blue)', note: 'Client fees + supplier share + subscriptions − transfer costs' },
        { key: 'fees', label: 'Client fees', tone: 'var(--mc-gold)', note: 'Our fee on every order that isn’t cancelled, and the fee we kept on a cancelled one' },
        { key: 'share', label: 'Supplier share', tone: 'var(--mc-teal)', note: 'The supplier share on every order that isn’t cancelled' },
        { key: 'subscriptions', label: 'Subscriptions', tone: 'var(--mc-violet)', note: 'Subscriptions on clients’ bills' },
        { key: 'costs', label: 'Transfer costs', tone: 'var(--mc-red)', note: 'e.g. the WorldFirst fee on a supplier transfer' }] });
  }
  root.DLLedgerUI = { paymentsHTML, supplierChart, clientChart, profitChart };
})(typeof window !== 'undefined' ? window : globalThis);
