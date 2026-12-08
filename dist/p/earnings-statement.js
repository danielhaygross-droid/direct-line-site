// Our earnings, day by day and month by month, and what the supplier has already paid us (Erwin, 6 Dec 2026). Shared by
// the admin cards, the admin "By month" table and the supplier portal's "What to send Direct Line", so all three agree.
// All money from clients lands with the supplier (Ye), so our fees, the supplier share and the subscriptions are with the
// supplier until it pays us. Its payments go to the oldest earnings first, by itself (Erwin: "make the system detect it
// automatically"): a payment that covers November and half of December shows as November paid, December partly paid.
// Earnings follow the Our earnings card (src/admin/02-card-window.js kpiFacts): our fee on every order that isn't
// cancelled + the supplier share per such order + our fee kept on a cancelled order + the subscriptions on clients' bills.
(function (root) {
  const cents = n => Math.round(Number(n || 0) * 100);
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const dateKey = o => isDay(o.orderDate) ? o.orderDate : new Date(Number(o.createdAt) * 1000).toISOString().slice(0, 10);
  // Our fee kept on a cancelled order: the admin's pick in the cancel window (yes / no), or by itself when it was paid.
  const keptFee = o => o.status === 'cancelled' && cents(o.commission) > 0 && (o.keepFee === 'yes' || (o.keepFee !== 'no' && !!o.paymentId));

  // A period: 'all', a month 'YYYY-MM', or days 'YYYY-MM-DD~YYYY-MM-DD' (both days counted). null when it isn't valid.
  function periodRange(p) {
    const s = String(p || 'all');
    if (s === 'all') return { from: '0000-01-01', to: '9999-12-31' };
    if (/^\d{4}-\d{2}$/.test(s)) { const [y, m] = s.split('-').map(Number); if (m < 1 || m > 12) return null; return { from: s + '-01', to: s + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0') }; }
    const d = /^(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})$/.exec(s);
    if (!d || ![d[1], d[2]].every(x => !Number.isNaN(Date.parse(x + 'T12:00:00Z')) && new Date(x + 'T12:00:00Z').toISOString().slice(0, 10) === x) || d[1] > d[2]) return null;
    return { from: d[1], to: d[2] };
  }
  const inRange = (day, r) => !!r && day >= r.from && day <= r.to;

  // One line per order (and per subscription charge) with what it earns us, oldest first. subs: [{ date, amount }].
  function lines(orders, subs, rateC) {
    const out = [];
    for (const o of orders || []) {
      if (o.archived) continue;
      if (o.status !== 'cancelled') out.push({ date: dateKey(o), feeC: cents(o.commission), shareC: rateC, subC: 0, order: 1 });
      else if (keptFee(o)) out.push({ date: dateKey(o), feeC: cents(o.commission), shareC: 0, subC: 0, order: 0 });
    }
    for (const s of subs || []) if (cents(s.amount) && isDay(s.date)) out.push({ date: s.date, feeC: 0, shareC: 0, subC: cents(s.amount), order: 0 });
    out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    // The supplier's payments, oldest earnings first. What is left after every line is paid ahead.
    return out;
  }
  function allocate(list, paidC) {
    let left = Math.max(0, paidC || 0);
    for (const x of list) { const t = x.feeC + x.shareC + x.subC, got = Math.min(t, left); x.totalC = t; x.gotC = got; left -= got; }
    return left;
  }
  const sum = (list, r) => {
    const s = { feesC: 0, shareC: 0, subsC: 0, totalC: 0, paidC: 0, leftC: 0, orders: 0 };
    for (const x of list) if (!r || inRange(x.date, r)) { s.feesC += x.feeC; s.shareC += x.shareC; s.subsC += x.subC; s.totalC += x.totalC; s.paidC += x.gotC; s.orders += x.order; }
    s.leftC = s.totalC - s.paidC;
    return s;
  };

  // The whole statement: { lines, months: [{ month, feesC, shareC, subsC, totalC, paidC, leftC, orders }] newest first,
  // all: the same for all time, aheadC: paid beyond every earning so far }. The months add up to all.
  // items: ready-made lines [{ date, feeC, shareC, subC, order }] (server/ledger.mjs builds them from the ledger) instead of orders + subs.
  function statement({ orders, subs, rateC, paidC, items }) {
    const list = items ? items.map(x => ({ ...x })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) : lines(orders, subs, rateC), aheadC = allocate(list, paidC);
    const keys = [...new Set(list.map(x => x.date.slice(0, 7)))].sort().reverse();
    return { lines: list, aheadC, all: sum(list, null), months: keys.map(m => ({ month: m, ...sum(list, periodRange(m)) })), period: p => sum(list, periodRange(p)) };
  }

  root.DLEarnings = { cents, dateKey, keptFee, periodRange, inRange, statement };
})(typeof window !== 'undefined' ? window : globalThis);
