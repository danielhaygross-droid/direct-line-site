/* Direct Line supplier portal (phase 1): Billing for the supplier's part, the supplier share, own password.
   English and Simplified Chinese. The server only ever sends supplier-safe numbers (server/supplier-portal.mjs). */
(function () {
  'use strict';
  const S = { me: null, period: window.DLPeriod.fresh(), dates: window.DLDates.fresh(), page: 'orders', clientId: null, billing: null, client: null, open: new Set(),
    queue: null, tab: 'new', q: '', f: {}, limit: 50, pinned: new Set(), pinnedTab: null, saving: {}, pending: {}, warn: {}, err: {}, drawer: null, alerts: null, seenAt: null,
    quotes: null, requests: null, qtab: 'answer', rtab: 'answer', qEdit: new Set(), qAvail: {}, rChoice: {}, formErr: {} };
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = v => { const n = Number(v || 0); return (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const signed = v => (Number(v) > 0 ? '+' : '') + money(v);

  // ---------- language: English / 简体中文 (words from the supplier sheet where it has them) ----------
  let lang = 'en';
  try { lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('dl_supplier_lang') || 'en'; } catch (e) { /* private mode */ }
  if (lang !== 'zh') lang = 'en';
  const ZH = {
    'Send pay reminder': '发送付款提醒', 'Reminder sent': '已发送提醒',
    'Send this client a reminder to pay their bill? They see it from Direct Line, in the bell and on their Home page.': '给这个客户发付款提醒？客户会在铃铛和首页看到（由 Direct Line 发送）。',
    'A reminder was already sent to this client in the last 24 hours.': '过去 24 小时内已给这个客户发过提醒。',
    'Admin view': '管理员查看', 'Sign in with a supplier login': '用供应商账号登录', 'Back to admin': '返回管理后台', 'Admin view: this is the supplier portal. Your changes are saved, like the supplier’s.': '管理员查看供应商平台：您的修改同样会保存。',
    'SUPPLIER PORTAL': '供应商平台', 'Billing': '账单', 'Sign in': '登录', 'Username': '用户名', 'Password': '密码', 'Keep me signed in': '保持登录',
    'Sign in to see your billing.': '登录查看您的账单。', 'Wrong username or password.': '用户名或密码不正确。', 'Too many tries. Please wait 15 minutes.': '尝试次数过多，请等待 15 分钟。',
    'Could not connect. Please try again.': '无法连接，请重试。', 'Log out': '退出登录', 'Light / dark': '浅色 / 深色', 'Change password': '修改密码', 'Supplier': '供应商',
    'What each client has paid for your part of their orders, and what is still open. Direct Line records the payments.': '每个客户已付和未付的金额（您的部分）。由 Direct Line 记录。',
    'Updated': '更新于', '(China time)': '（中国时间）', 'Clients still owe': '客户还需付', 'Credit for clients': '客户余额', 'Paid for your part so far': '您的部分已付合计',
    'Nobody owes anything.': '没有人欠款。', 'No client has credit.': '没有客户有余额。', 'All payments, recorded by Direct Line': '所有付款，由 Direct Line 记录',
    'Credit = Paid − Orders − Cancellation fees.': '余额 = 已付 − 订单 − 取消费。',
    'Above zero, the client paid more than they owe and it counts toward their next orders. Below zero, the client still owes that amount.': '大于零：客户多付，抵下次订单。小于零：客户还欠。',
    'Balance per client': '每个客户的余额', 'Open a client to see every payment and order': '点开客户查看每笔付款和订单',
    'Client': '客户', 'Orders': '订单', 'Cancellation fees': '取消费', 'Paid for your part': '您的部分已付', 'Still owes / credit': '还需付 / 余额',
    'Still owes': '还需付', 'order': '个订单', 'Credit': '余额', 'All paid': '已付清', 'orders': '个订单', 'cancelled': '已取消', 'All clients': '所有客户', 'Net still owed': '净欠款', 'Net credit': '净余额',
    'still owed': '还需付', 'credit': '余额', 'Your supplier share': '您的供应商分成', 'Still to pay Direct Line': '还需付给 Direct Line', 'Paid ahead': '已预付', 'Counts toward your next orders.': '计入您之后的订单。',
    
    'You pay Direct Line': '您付给 Direct Line', 'Orders counted': '计入的订单', 'Paid to Direct Line': '已付给 Direct Line', 'Last payment': '最近付款', 'No payment yet': '还没有付款',
    'Share': '分成', 'orders −': '个订单 −', 'Every order counts, except cancelled ones.': '每个订单都计入，已取消的订单除外。',
    'All clients ': '所有客户', 'Loading…': '加载中…', 'No clients yet.': '还没有客户。', 'Something went wrong.': '出错了。', 'Try again': '重试',
    // one client
    'All clients': '所有客户', 'Account statement': '对账单', 'Orders and fees': '订单和费用', 'Other changes': '其他调整', 'Total': '合计', 'What the client paid for your part': '客户为您的部分已付',
    'payments': '笔付款', 'payment': '笔付款', 'Paid − orders and fees': '已付 − 订单和费用', 'owes nothing. The credit counts toward their next orders.': '没有欠款。余额会用于下次订单。',
    'still owes this amount.': '还需付这个金额。', 'is all paid.': '已付清。',
    'How the balance adds up': '余额是怎么算的', 'The same amount, made from the blocks on this page.': '同一个金额，由本页的各部分组成。',
    'Orders not paid yet': '未付款的订单', 'Cost changed after payment': '付款后成本有变动', 'Back from cancelled orders': '已取消订单退回',
    'Payments not matched to orders, earlier credit': '未对应订单的付款、之前的余额',
    'Below zero means the client paid more.': '小于零表示客户多付了。',
    'Payments': '付款', 'Payments Direct Line recorded for your part of this client’s orders. Open a payment to see the orders it paid.': 'Direct Line 记录的该客户付款（您的部分）。点开查看对应订单。',
    'Paid on': '付款日期', 'Recorded by': '记录人', 'Orders it paid': '支付的订单', 'Cost when paid': '付款时的成本', 'Sent back to the client': '退还给客户',
    'No payments yet.': '还没有付款。', 'Cancelled': '已取消',
    'Cancelled orders': '已取消的订单', 'Back to the client': '退回给客户', 'Paid for the cancelled orders': '已取消订单的已付金额', 'Kept as credit on the client’s account (no money is sent back).': '作为客户的余额保留（不退钱）。',
    'By cancel date': '按取消日期', 'Cancelled on': '取消日期', 'Paid for it': '已付金额', 'Cancellation fee': '取消费', 'Refund': '退款', 'paid': '已付款', 'not paid': '未付款',
    'No cancelled orders.': '没有已取消的订单。', 'Fee added to the bill': '费用加到账单上',
    'Billed to the client, no payment yet.': '已向客户出账单，还没付款。', 'Order': '订单号', 'Ordered': '下单日期', 'Your cost': '您的成本', 'Nothing open.': '没有未付款的订单。',
    'The client paid the old cost. The difference is on this balance, so nobody has to find it by hand.': '客户按旧成本付款，差额已计入余额。',
    'Paid cost': '已付成本', 'Cost now': '现在的成本', 'Difference': '差额', 'Client owes it': '客户需补', 'Credit for the client': '客户的余额', 'No cost changes.': '没有成本变动。',
    'Your supplier share for this client': '该客户的供应商分成', 'Not part of the client’s balance.': '不计入客户的余额。',
    'Shown in Billing for all clients together.': '总数显示在账单页（所有客户）。',
    // password
    'Current password': '当前密码', 'New password': '新密码', 'Confirm new password': '确认新密码', 'Save password': '保存密码', '8 characters or more': '至少 8 个字符',
    'The new passwords don’t match.': '两次输入的新密码不一样。', 'Password changed.': '密码已修改。', 'Back to Billing': '返回账单',
    'Only Direct Line can add or remove supplier logins.': '只有 Direct Line 可以添加或删除供应商账号。',
    'Wrong current password.': '当前密码不正确。', 'Use 8 to 128 characters for your password.': '密码请使用 8 到 128 个字符。', 'Choose a different password.': '请选择一个不同的密码。',
    'Please sign in again.': '请重新登录。',
  };
  const t = s => (lang === 'zh' && ZH[s]) || s;
  const setLang = l => { lang = l; try { localStorage.setItem('dl_supplier_lang', l); } catch (e) { /* private mode */ } document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'; render(); };
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  const fmtDay = sec => { if (!sec) return ''; return new Date(sec * 1000).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-GB', { timeZone: 'Asia/Shanghai', day: 'numeric', month: 'short', ...(new Date(sec * 1000).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
  const fmtIsoDay = iso => (iso ? fmtDay(Math.floor(Date.parse(iso + 'T12:00:00Z') / 1000)) : '');
  const fmtTime = sec => new Date(sec * 1000).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-GB', { timeZone: 'Asia/Shanghai', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  async function api(path, { method = 'GET', body } = {}) {
    const r = await fetch('/api/portal' + path, { method, credentials: 'same-origin', headers: { 'x-dl-portal': 'supplier', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.ok === false) { const e = new Error(t(data.error || 'Something went wrong.')); e.status = r.status; e.data = data; throw e; }
    return data;
  }
  const ICON = {
    tag: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
    swap: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
    box: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></svg>',
    bill: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  };

  // ---------- sign in, top bar ----------
  function brand() { return `<span class="brand"><span>direct<b>↗</b>line.</span><small>${t('SUPPLIER PORTAL')}</small></span>`; }
  function langSwitch() {
    return `<div class="sp-lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="${lang === 'en'}">EN</button><button type="button" data-lang="zh" aria-pressed="${lang === 'zh'}">中文</button></div>`;
  }
  function loginScreen() {
    document.body.innerHTML = `<main class="sp-login"><div class="sp-login-top">${brand()}${langSwitch()}</div>
      <section class="sp-login-card card card-pad"><h1>${t('Sign in')}</h1><p class="muted">${t('Sign in to see your billing.')}</p>
        <form id="sp-login" novalidate><label class="field"><span>${t('Username')}</span><input name="username" autocomplete="username" required></label>
          <label class="field"><span>${t('Password')}</span><input name="password" type="password" autocomplete="current-password" required></label>
          <label class="sp-check"><input type="checkbox" name="remember"> <span>${t('Keep me signed in')}</span></label>
          <button type="submit" class="btn btn-primary btn-block">${t('Sign in')}</button><p class="form-msg" role="alert"></p></form></section></main>`;
    const f = $('#sp-login');
    f.username.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const b = $('[type=submit]', f), m = $('.form-msg', f); if (b.disabled) return; b.disabled = true; m.textContent = '';
      try {
        const r = await fetch('/api/portal/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: f.username.value.trim(), password: f.password.value, remember: f.remember.checked }) });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok) { if (d.role !== 'supplier') { location.href = d.redirect || '/'; return; } return boot(); }
        m.textContent = t(r.status === 401 ? 'Wrong username or password.' : r.status === 429 ? 'Too many tries. Please wait 15 minutes.' : 'Could not connect. Please try again.'); m.className = 'form-msg err';
      } catch (ex) { m.textContent = t('Could not connect. Please try again.'); m.className = 'form-msg err'; }
      b.disabled = false;
    });
  }
  // Orders · Quotes · Price requests · Billing, each with what waits for the supplier.
  function navItems(cls) {
    const A = S.alerts || {}, items = [['orders', 'Orders', ICON.box, A.newOrders, ['orders']], ['quotes', 'Quotes', ICON.tag, A.quotes, ['quotes']], ['requests', 'Price requests', ICON.swap, A.requests, ['requests']], ['receipts', 'Receipts', ICON.receipt, A.receiptsSentBack, ['receipts']], ['calculator', 'Calculator', ICON.calc, 0, ['calculator']], ['billing', 'Billing', ICON.bill, 0, ['billing', 'client']]];
    return items.map(([h, l, ic, n, pages]) => `<a href="#${h}"${cls ? ` class="${cls}"` : ''} aria-current="${pages.includes(S.page) ? 'page' : 'false'}">${ic}<span>${t(l)}</span>${n ? `<b class="sp-badge">${n}</b>` : ''}</a>`).join('');
  }
  // Light / dark (3 Dec 2026): same choice as the client portal; saved per browser, applied before paint by /supplier/boot.js.
  const themeIcon = () => (document.documentElement.dataset.theme === 'dark' ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>');
  const themeBtn = () => `<button type="button" class="icon-btn sp-theme" data-theme-toggle aria-label="${esc(t('Light / dark'))}" title="${esc(t('Light / dark'))}">${themeIcon()}</button>`;
  function shell(inner) {
    const name = S.me?.name || '', ini = name.trim().slice(0, 1).toUpperCase() || 'S';
    return `<header class="sp-top"><a class="sp-home" href="#orders" aria-label="${esc(t('Billing'))}">${brand()}</a>
      <nav class="sp-nav">${navItems('sp-tab')}</nav>
      <div class="sp-right">${langSwitch()}${themeBtn()}${bellHTML()}
        <details class="sp-me"><summary aria-label="${esc(t('Supplier'))}"><span class="sp-ava">${esc(ini)}</span><span class="sp-who"><b>${esc(name)}</b><small>${t('Supplier')}</small></span></summary>
          <div class="sp-menu">${S.view ? `<a href="/admin/">${t('Back to admin')}</a><button type="button" data-supplier-login>${t('Sign in with a supplier login')}</button>` : `<a href="#password">${t('Change password')}</a>`}<button type="button" data-logout>${t('Log out')}</button></div></details></div></header>
      ${S.view ? `<div class="sp-view" role="status"><span>${t('Admin view: this is the supplier portal. Your changes are saved, like the supplier’s.')}</span><a href="/admin/">${t('Back to admin')}</a></div>` : ''}
      <main class="sp-main${S.page === 'orders' ? ' wide' : ''}" id="sp-main">${S.page === 'password' ? '' : remindersHTML()}${inner}</main>
      <nav class="sp-bottom">${navItems('')}</nav>`;
  }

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
    'Your payments count for the oldest month first. Direct Line records them.': '付款先计入最早的月份，由 Direct Line 记录。', 'Counts toward the next months.': '计入之后的月份。', 'Nothing to send yet.': '暂时没有需要支付的款项。' });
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

  // ---------- date filter on one client's money page (13 Dec 2026) ----------
  Object.assign(ZH, {
    'Dates': '日期', 'Day': '日', 'Week': '周', 'Month': '月', 'Year': '年', 'From – to': '从 – 到', 'Pick dates': '选择日期',
    'Earlier': '往前', 'Later': '往后', 'Go to date': '跳到日期', 'To': '到', 'Clear': '清除', 'Remove': '移除', 'dates': '个日期',
    'Tap days to add or remove them. A dot means something happened that day.': '点日期添加或移除。圆点表示当天有记录。',
    'In the dates you picked': '所选日期内', 'Only what happened in these dates. The account statement and how the balance adds up stay all time.': '只算所选日期。对账单和余额构成仍是全部时间。',
    'Orders placed': '下单', 'Nothing in these dates.': '这些日期内没有记录。', 'No cancelled orders in these dates.': '这些日期内没有取消的订单。',
  });
  const DF = window.DLDates, r2 = v => Math.round(v * 100) / 100;
  const dfOpts = () => ({ t, locale: lang === 'zh' ? 'zh-CN' : 'en-GB' });
  const dfTag = c => (c.filtered ? `<span class="sp-tag df-tag" data-df-tag>${esc(DF.label(S.dates, dfOpts()))}</span>` : '');
  const allTag = () => (DF.active(S.dates) ? ` <span class="sp-tag df-all">${t('All time')}</span>` : '');
  // The same client, but only what happened in the picked dates: payments by the day paid, cancelled orders by the day
  // cancelled, orders by the day they were sent. The statement and the balance stay all time.
  function inDates(c) {
    const p = S.dates, m = s => DF.match(s, p), sum = (a, f) => r2(a.reduce((n, x) => n + f(x), 0));
    const cancelled = c.cancelled.filter(d => DF.matchDay(d.day, p)), cx = cancelled.flatMap(d => d.orders);
    const notPaid = c.notPaid.filter(o => m(o.orderedAt)), costChanged = c.costChanged.filter(o => m(o.orderedAt));
    return { ...c, filtered: true, payments: c.payments.filter(x => m(x.paidAt)), sentBack: 0, cancelled,
      cancelledTotals: { count: cx.length, paidCount: cx.filter(o => o.paid).length, paidFor: sum(cx, o => o.paidFor), cancelFees: sum(cx, o => o.cancelFee), back: sum(cx, o => o.back) },
      notPaid, notPaidSum: sum(notPaid, o => o.cost), costChanged, costChangedSum: sum(costChanged, o => o.difference),
      placed: (c.orderDates || []).filter(o => m(o[0])) };
  }
  function datesHTML(c) {
    const noon = d => Date.parse(d + 'T12:00:00') / 1000;
    const secs = [...c.payments.map(p => p.paidAt), ...(c.orderDates || []).map(o => o[0]), ...c.cancelled.flatMap(d => d.orders.map(() => noon(d.day)))];
    return `<section class="card sp-card sp-dates" data-dates-card><h2>${t('Dates')}</h2>${DF.html(S.dates, secs, dfOpts())}</section>`;
  }
  function periodHTML(f) {
    const T = f.cancelledTotals, paid = r2(f.payments.reduce((n, p) => n + p.yourPart, 0)), placed = r2(f.placed.reduce((n, o) => n + o[1], 0));
    const cnt = (k, one, many) => `${k} ${t(k === 1 ? one : many)}`;
    return `<section class="card sp-card sp-period" data-df-sum><div class="sp-card-h"><h2>${t('In the dates you picked')}</h2>${dfTag(f)}</div>
      <p class="sp-sub">${t('Only what happened in these dates. The account statement and how the balance adds up stay all time.')}</p>
      <div class="sp-mini"><div data-df-placed><small>${t('Orders placed')}</small><b>${money(placed)}</b><span>${cnt(f.placed.length, 'order', 'orders')}</span></div>
        <div data-df-paid><small>${t('Paid for your part')}</small><b>${money(paid)}</b><span>${cnt(f.payments.length, 'payment', 'payments')}</span></div>
        <div data-df-fees><small>${t('Cancellation fees')}</small><b>${money(T.cancelFees)}</b><span>${T.count} ${t('cancelled')}</span></div>
        <div data-df-back><small>${t('Back from cancelled orders')}</small><b>${money(T.back)}</b><span>${T.paidCount} ${t('paid')}</span></div></div></section>`;
  }

  // ---------- one client: statement, how it adds up, payments, cancelled, not paid, cost changes, share ----------
  function statementHTML(c) {
    const s = c.statement, b = c.balance;
    const head = b > 0.004 ? `<span class="sp-stmt-v owe">${t('Still owes')} ${money(b)}</span>` : b < -0.004 ? `<span class="sp-stmt-v credit">${t('Credit')} ${money(-b)}</span>` : `<span class="sp-stmt-v">${t('All paid')} ${money(0)}</span>`;
    const say = b > 0.004 ? t('still owes this amount.') : b < -0.004 ? t('owes nothing. The credit counts toward their next orders.') : t('is all paid.');
    const live = c.ordersTotal - c.cancelledCount;
    return `<section class="card sp-card"><span class="sp-eyebrow">${t('Account statement')}${allTag()}</span>${head}<p class="sp-sub">${esc(c.name)} ${say}</p>
      <div class="sp-lines"><p class="sp-lh">1 · ${t('Orders and fees')}</p>
        <div><span>${live} ${t(live === 1 ? 'order' : 'orders')}</span><b>${money(s.orders)}</b></div>
        <div><span>${t('Cancellation fees')} <small>(${c.cancelledCount} ${t('cancelled')})</small></span><b>${money(s.cancelFees)}</b></div>
        ${Math.abs(s.other) > 0.004 ? `<div><span>${t('Other changes')}</span><b>${money(s.other)}</b></div>` : ''}
        <div class="tot"><span>${t('Total')}</span><b>${money(s.billed)}</b></div>
        <p class="sp-lh">2 · ${t('What the client paid for your part')}</p>
        <div class="tot"><span>${c.payments.length} ${t(c.payments.length === 1 ? 'payment' : 'payments')}</span><b>${money(s.paid)}</b></div>
        <div class="res ${b > 0.004 ? 'owe' : b < -0.004 ? 'credit' : ''}"><span>3 · ${t('Paid − orders and fees')}</span><b>${b > 0.004 ? t('Still owes') + ' ' + money(b) : b < -0.004 ? t('Credit') + ' ' + money(-b) : money(0)}</b></div></div></section>`;
  }
  function addsHTML(c) {
    const a = c.adds, row = (label, n, v, target) => `<a class="sp-add" href="#${target}"><span><u>${label}</u>${n != null ? `<small>${n} ${t(n === 1 ? 'order' : 'orders')}</small>` : ''}</span><b>${v}</b></a>`;
    return `<section class="card sp-card"><h2>${t('How the balance adds up')}${allTag()}</h2><p class="sp-sub">${t('The same amount, made from the blocks on this page.')}</p>
      <div class="sp-adds">${row(t('Orders not paid yet'), c.notPaid.length, money(a.notPaid), 'sp-notpaid')}
        ${row(t('Cost changed after payment'), c.costChanged.length, signed(a.costChanged), 'sp-changed')}
        ${row(t('Back from cancelled orders'), c.cancelledTotals.count, money(-a.cancelledBack), 'sp-cancelled')}
        ${Math.abs(a.other) > 0.004 ? `<div class="sp-add"><span>${t('Payments not matched to orders, earlier credit')}</span><b>${signed(a.other)}</b></div>` : ''}
        <div class="sp-add tot"><span>= ${c.balance < -0.004 ? t('Credit') : t('Still owes')}</span><b class="${c.balance < -0.004 ? 'mint' : c.balance > 0.004 ? 'red' : ''}">${money(Math.abs(c.balance))}</b></div></div></section>`;
  }
  function paymentsHTML(c) {
    const rows = c.payments.map(p => {
      const open = S.open.has(p.id), cx = p.orders.filter(o => o.cancelled).length;
      return `<tr><td>${esc(fmtDay(p.paidAt))}</td><td class="num"><b>${money(p.yourPart)}</b></td><td class="dl">Direct Line</td>
        <td>${p.orders.length ? `<button type="button" class="btn btn-sm sp-exp" data-pay="${p.id}" aria-expanded="${open}">${ICON.next}${p.orders.length} ${t(p.orders.length === 1 ? 'order' : 'orders')}</button>${cx ? ` <small class="muted">${cx} ${t('cancelled')}</small>` : ''}` : '—'}
        ${open ? `<div class="sp-paid-list">${p.orders.map(o => `<div><span><b>${esc(o.ref)}</b>${o.cancelled ? ` <span class="sp-tag red">${t('Cancelled')}</span>` : ''}${o.item ? `<small>${esc(o.item)}</small>` : ''}</span><b>${money(o.cost)}</b></div>`).join('')}<p class="sp-note">${t('Cost when paid')}</p></div>` : ''}</td></tr>`;
    }).join('');
    const total = c.payments.reduce((n, p) => n + p.yourPart, 0);
    return `<section class="card sp-card"><div class="sp-card-h"><h2>${t('Payments')} ${dfTag(c)}</h2><b>${c.payments.length} ${t(c.payments.length === 1 ? 'payment' : 'payments')} · ${money(total - c.sentBack)}</b></div>
      <p class="sp-sub">${t('Payments Direct Line recorded for your part of this client’s orders. Open a payment to see the orders it paid.')}</p>
      ${c.payments.length ? `<div class="sp-table-wrap"><table class="sp-table sp-pay"><thead><tr><th>${t('Paid on')}</th><th class="num">${t('Paid for your part')}</th><th>${t('Recorded by')}</th><th>${t('Orders it paid')}</th></tr></thead><tbody>${rows}</tbody>
        <tfoot>${c.sentBack > 0.004 ? `<tr><td>${t('Sent back to the client')}</td><td class="num">${money(-c.sentBack)}</td><td></td><td></td></tr>` : ''}<tr><td><b>${t('Total')}</b></td><td class="num"><b>${money(total - c.sentBack)}</b></td><td></td><td></td></tr></tfoot></table></div>` : `<p class="sp-empty">${t(c.filtered ? 'Nothing in these dates.' : 'No payments yet.')}</p>`}</section>`;
  }
  function cancelledHTML(c) {
    const T = c.cancelledTotals;
    if (!T.count) return `<section class="card sp-card" id="sp-cancelled"><h2>${t('Cancelled orders')} ${dfTag(c)}</h2><p class="sp-empty">${t(c.filtered ? 'No cancelled orders in these dates.' : 'No cancelled orders.')}</p></section>`;
    const days = c.cancelled.map(d => `<tr class="day"><td><b>${esc(fmtIsoDay(d.day))}</b></td><td>${d.orders.length} · ${d.orders.filter(o => o.paid).length} ${t('paid')}</td><td class="num">${d.paidFor ? money(d.paidFor) : '—'}</td><td class="num">${money(d.cancelFee)}</td><td class="num"><b>${money(d.back)}</b></td></tr>`
      + d.orders.map(o => `<tr class="sub"><td colspan="2">${esc(o.ref)}${o.store ? ' · ' + esc(o.store) : ''}${o.paid ? '' : ` <small class="muted">(${t('not paid')})</small>`}</td><td class="num">${o.paid ? money(o.paidFor) : '—'}</td><td class="num">${money(o.cancelFee)}</td><td class="num">${money(o.back)}${!o.paid && o.cancelFee ? `<small>${t('Fee added to the bill')}</small>` : ''}</td></tr>`).join('')).join('');
    return `<section class="card sp-card" id="sp-cancelled"><div class="sp-card-h"><h2>${t('Cancelled orders')} ${dfTag(c)}</h2><b>${t('Back to the client')} · ${money(T.back)}</b></div>
      <p class="sp-sub">${T.count} ${t('cancelled')} · ${T.paidCount} ${t('paid')}</p>
      <div class="sp-calc"><div><span>${t('Paid for the cancelled orders')}</span><b>${money(T.paidFor)}</b></div><div><span>− ${t('Cancellation fees')}</span><b>${money(-T.cancelFees)}</b></div>
        <div class="tot"><span>= ${t('Back to the client')}</span><b class="mint">${money(T.back)}</b></div><p class="sp-note">${t('Kept as credit on the client’s account (no money is sent back).')}</p></div>
      <p class="sp-lh">${t('By cancel date')}</p>
      <div class="sp-table-wrap"><table class="sp-table sp-cx"><thead><tr><th>${t('Cancelled on')}</th><th>${t('Orders')}</th><th class="num">${t('Paid for it')}</th><th class="num">${t('Cancellation fee')}</th><th class="num">${t('Refund')}</th></tr></thead>
        <tbody>${days}</tbody><tfoot><tr><td><b>${t('Total')}</b></td><td>${T.count}</td><td class="num">${money(T.paidFor)}</td><td class="num">${money(T.cancelFees)}</td><td class="num"><b>${money(T.back)}</b></td></tr></tfoot></table></div></section>`;
  }
  function notPaidHTML(c) {
    return `<section class="card sp-card" id="sp-notpaid"><div class="sp-card-h"><h2>${t('Orders not paid yet')} ${dfTag(c)}</h2><b>${money(c.notPaidSum)}</b></div><p class="sp-sub">${t('Billed to the client, no payment yet.')}</p>
      ${c.notPaid.length ? `<div class="sp-table-wrap"><table class="sp-table"><thead><tr><th>${t('Order')}</th><th>${t('Ordered')}</th><th class="num">${t('Your cost')}</th></tr></thead>
        <tbody>${c.notPaid.map(o => `<tr><td><b>${esc(o.ref)}</b>${o.item ? `<small>${esc(o.item)}</small>` : ''}</td><td>${esc(fmtDay(o.orderedAt))}</td><td class="num">${money(o.cost)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td><b>${c.notPaid.length} ${t(c.notPaid.length === 1 ? 'order' : 'orders')}</b></td><td></td><td class="num"><b>${money(c.notPaidSum)}</b></td></tr></tfoot></table></div>` : `<p class="sp-empty">${t(c.filtered ? 'Nothing in these dates.' : 'Nothing open.')}</p>`}</section>`;
  }
  function changedHTML(c) {
    return `<section class="card sp-card" id="sp-changed"><div class="sp-card-h"><h2>${t('Cost changed after payment')} ${dfTag(c)}</h2><b>${signed(c.costChangedSum)}</b></div><p class="sp-sub">${t('The client paid the old cost. The difference is on this balance, so nobody has to find it by hand.')}</p>
      ${c.costChanged.length ? `<div class="sp-table-wrap"><table class="sp-table"><thead><tr><th>${t('Order')}</th><th class="num">${t('Paid cost')}</th><th class="num">${t('Cost now')}</th><th class="num">${t('Difference')}</th></tr></thead>
        <tbody>${c.costChanged.map(o => `<tr><td><b>${esc(o.ref)}</b>${o.item ? `<small>${esc(o.item)}</small>` : ''}</td><td class="num">${money(o.paidCost)}</td><td class="num">${money(o.costNow)}</td><td class="num"><b class="${o.difference > 0 ? 'red' : 'mint'}">${signed(o.difference)}</b><small>${t(o.difference > 0 ? 'Client owes it' : 'Credit for the client')}</small></td></tr>`).join('')}</tbody>
        <tfoot><tr><td><b>${c.costChanged.length} ${t(c.costChanged.length === 1 ? 'order' : 'orders')}</b></td><td></td><td></td><td class="num"><b>${signed(c.costChangedSum)}</b></td></tr></tfoot></table></div>` : `<p class="sp-empty">${t(c.filtered ? 'Nothing in these dates.' : 'No cost changes.')}</p>`}</section>`;
  }
  function clientHTML(c) {
    const f = DF.active(S.dates) ? inDates(c) : c;
    return `<a class="sp-backlink" href="#billing">${ICON.back}${t('All clients')}</a>
      <div class="sp-head"><div><h1>${esc(c.name)}</h1><p class="sp-upd">${countLine(c)} · ${t('Updated')} ${esc(fmtTime(S.clientAt))} ${t('(China time)')}</p>${remTag(c)}</div>
        ${c.balance > 0.004 ? `<div class="sp-head-a"><button type="button" class="btn btn-primary" data-remind="${c.id}"${remRecent(c) ? ' disabled' : ''}>${t(remRecent(c) ? 'Reminder sent' : 'Send pay reminder')}</button></div>` : ''}</div>
      ${datesHTML(c)}${f.filtered ? periodHTML(f) : ''}
      <div class="sp-grid2">${statementHTML(c)}${addsHTML(c)}</div>
      ${paymentsHTML(f)}${cancelledHTML(f)}
      <div class="sp-grid2">${notPaidHTML(f)}${changedHTML(f)}</div>
      <section class="card sp-card"><h2>${t('Your supplier share for this client')}</h2><p class="sp-sub">${t('Every order counts, except cancelled ones.')} ${t('Not part of the client’s balance.')} ${t('Shown in Billing for all clients together.')}</p>
        <div class="sp-mini two"><div><small>${t('Orders counted')}</small><b>${c.share.counted}</b></div><div><small>${money(c.share.rate)} × ${t('orders')}</small><b>${money(c.share.amount)}</b></div></div></section>`;
  }

  // ---------- change password ----------
  function passwordHTML() {
    return `<a class="sp-backlink" href="#billing">${ICON.back}${t('Back to Billing')}</a>
      <div class="sp-head"><div><h1>${t('Change password')}</h1><p class="sp-intro">${t('Only Direct Line can add or remove supplier logins.')}</p></div></div>
      <section class="card sp-card sp-narrow"><form id="sp-password" novalidate>
        <label class="field"><span>${t('Current password')}</span><input name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label class="field"><span>${t('New password')} <small>${t('8 characters or more')}</small></span><input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label>
        <label class="field"><span>${t('Confirm new password')}</span><input name="confirm" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label>
        <button type="submit" class="btn btn-primary">${t('Save password')}</button><p class="form-msg" role="status"></p></form></section>`;
  }
  function bindPassword() {
    const f = $('#sp-password'); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const b = $('[type=submit]', f), m = $('.form-msg', f); if (b.disabled) return; m.className = 'form-msg';
      if (f.password.value !== f.confirm.value) { m.textContent = t('The new passwords don’t match.'); m.className = 'form-msg err'; return; }
      b.disabled = true;
      try { await api('/supplier/password', { method: 'POST', body: { currentPassword: f.currentPassword.value, password: f.password.value } }); f.reset(); m.textContent = t('Password changed.'); m.className = 'form-msg ok'; }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      b.disabled = false;
    });
  }
  // ---------- Calculator: the shared smart shipping calculator (dist/p/ship-calc.js) ----------
  // Rates, fees, peak surcharge, presets. The server never sends the supplier any fee or client price (server/shipping.mjs).
  ICON.calc = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2M16 16h0"/></svg>';
  const CALC_ZH = {
    // The simple calculator (23 Dec 2026)
    // A copied page instead of a login-only link (24 Dec 2026)
    'No weight found. Type it below.': '没有找到重量，请在下面输入。', 'No price found. Type it below.': '没有找到价格，请在下面输入。', 'This option has no price of its own here. Check it and type it below.': '这个选项在这里没有单独的价格，请核对后在下面输入。', 'The price is filled in.': '价格已填好。', 'Copy the page instead': '请改为复制页面', 'Open the product page': '打开商品页面', 'Click the product name on that page, then press': '在该页面点一下商品名称，然后按', 'The price and weight are not in this copy. Click the product name on that page, select all, copy, and paste again. On a phone, add a screenshot instead.': '复制的内容里没有价格和重量。请在商品页面点一下商品名称，全选、复制，再粘贴一次。手机上请改为添加截图。', 'The packing weight is missing, so the price may be too low. Try again in a minute, or add it to the weight by hand.': '缺少包装重量，价格可能偏低。请过一分钟再试，或手动把包装重量加到重量里。', 'then': '然后按', 'Come back here and press': '回到这里按', 'On a phone: add a screenshot of the page as a photo instead.': '手机上：请把页面截图作为图片添加。', 'Paste the product link or type the weight.': '请粘贴商品链接或输入重量。', 'Taobao and Tmall open only after a login, so the link alone cannot be read.': '淘宝和天猫需要登录才能打开，所以无法只用链接读取。', 'The page could not be read from the link.': '无法通过链接读取该页面。', 'The 1688 reader has run out of credits.': '1688读取功能的额度已用完。', 'You already read 100 listings today. Try again tomorrow or fill in by hand.': '今天已读取 100 个页面。请明天再试或手动填写。',
    'What is the product?': '是什么商品？', 'Paste a product link': '粘贴商品链接', 'Get price': '获取价格', 'Or add a photo': '或添加照片', 'Drag it here, paste it with Ctrl+V, or click to choose one.': '拖到这里、按 Ctrl+V 粘贴，或点击选择。', 'Link not working? Paste the page text': '链接打不开？粘贴页面文字', 'No link? Type the weight': '没有链接？直接输入重量', 'Product price ($)': '商品价格（$）', 'Where is it going?': '寄到哪里？', 'Rates and fees': '费率和费用', 'Type the weight to see the price.': '输入重量即可看到价格。', 'Paste a link, or type the weight, to see the price.': '粘贴链接或输入重量，即可看到价格。', 'packing included': '含包装', 'Total cost': '总成本', 'Add the product price to see the total cost.': '输入商品价格，即可看到总成本。', 'Charged as': '计费重量', 'because the box is big': '（箱子较大）', 'Copy': '复制', 'Pick the option': '选择款式', 'More details': '更多详情', 'Box size, type of product and how the price is made': '箱子尺寸、商品类型、价格怎么算', 'Past prices': '以往价格', 'Prices made before, and your saved presets': '以前算过的价格和保存的预设', 'How the price is made': '价格怎么算', 'Weight × price per kg': '重量 × 每公斤价格', 'Fixed fee per parcel': '每个包裹固定费', 'fixed fee per parcel': '每个包裹固定费', 'Copy all options': '复制全部款式', 'Done. The weight and the price are filled in.': '完成。重量和价格已填好。', 'Paste a product link or type the weight, and see the total cost.': '粘贴商品链接或输入重量，即可看到总成本。',
    'Calculator': '运费计算器', 
    'Options': '设置', 'Calculator options': '计算器设置', 'Destination': '目的地', 'Product type': '产品类型', 'Weight (kg)': '重量（公斤）', 'Size L × W × H (cm)': '尺寸 长 × 宽 × 高（厘米）',
    'e.g. 0.25': '例如 0.25', 'Length': '长', 'Width': '宽', 'Height': '高', 'Shipping fee': '运费', 'Enter a weight.': '请输入重量。', 
    'General goods': '普通货物', 'Battery / sensitive': '带电 / 敏感货', 'Cosmetics / liquids / food': '化妆品 / 液体 / 食品', 'General': '普通', 'Battery': '带电', 'Cosmetics': '化妆品',
    'kg': '公斤', 'cm': '厘米', 'by box size': '体积重', 'EU tax': '欧盟税', 'Includes the Q4 peak rate': '含第四季度旺季价', 'until 1 January': '至1月1日', 'Includes the peak rate': '含旺季价', 'until': '至',
    'Estimated rate (not confirmed by the supplier yet).': '估算价（尚未确认）。', 'Rounded up': '已进位', 'per kg': '每公斤', '$ per kg': '美元/公斤',
    'Compare all countries': '比较所有国家', 'Save as preset': '保存为预设', 'Preset name, e.g. Lighter 0.1 kg battery': '预设名称，例如 打火机 0.1 公斤带电', 'Preset name': '预设名称', 'Save': '保存', 'Cancel': '取消',
    'Enter a weight first.': '请先输入重量。', 'Saved presets': '已保存的预设', 'No presets yet. Fill the calculator and press Save as preset.': '还没有预设。填好后点“保存为预设”。', 'Remove preset': '删除预设',
    'Last quotes': '最近报价', 'Your last 10 quotes show here.': '这里显示最近 10 次报价。', 
    'Real weight vs weight by box size': '实际重量与体积重', 'Real weight': '实际重量', 'Weight by box size': '体积重', 'Charged': '计费重量', 'The weight by box size is charged.': '按体积重计费。', 'The real weight is charged.': '按实际重量计费。',
    'To be charged the real weight, make the box smaller:': '要按实际重量计费，需把箱子做小：', 'Shrink any one of these.': '缩小其中任意一个即可。', 'Enter a weight to compare the countries.': '输入重量即可比较各国。',
    'Country': '国家', 'Rate per kg': '每公斤价格', 'Total': '合计', '+ Add destination': '+ 添加目的地', 'Save destination': '保存目的地', 'Destination saved.': '目的地已保存。', 'EU tax (adds $4.00 per parcel)': '欧盟税（每个包裹加 $4.00）',
    'Type the real rate per kg. The Q4 +$1 is not added to custom destinations.': '请输入真实的每公斤价格。自定义目的地不加第四季度的 +$1。', 'Custom destinations': '自定义目的地', 'Remove': '删除', 'Close': '关闭',
    'Rates per country': '各国费率', '$ per kg, normal rates. The peak surcharge is added on top. A hidden country is not offered in the calculator.': '美元/公斤，正常价格，旺季加价另加。隐藏的国家不在计算器里显示。',
    'edited': '已修改', 'Hidden': '已隐藏', 'Shown': '显示中', 'Fees': '费用', 'Registration fee (USD)': '挂号费（美元）', 'EU tax (USD)': '欧盟税（美元）', 'Size divisor': '体积重除数', 'cm³ per kg. Empty = the standard value.': '立方厘米/公斤。留空 = 标准值。',
    'Rounding': '进位', 'No rounding': '不进位', 'Up to the next $0.50': '进位到下一个 $0.50', 'Up to the next $1': '进位到下一个 $1', 'Peak / season surcharge': '旺季加价', 'Peak surcharge is on': '旺季加价已开启', 'Extra per kg (USD)': '每公斤加价（美元）',
    'Starts on': '开始日期', 'optional': '可选', 'Normal rates are back on': '恢复正常价格的日期', 'could not be refreshed today': '今天无法更新', 'added on the built-in countries, not on countries you added': '加在内置国家上，不加在你添加的国家上', 'Save options': '保存设置',
    'e.g. 10': '例如 10', 'Product': '产品', 'shipping': '运费', 'Cost': '总成本',
    'Enter the weight or the size to compare the countries.': '输入重量或尺寸即可比较各国。', 'Enter the weight or the size first.': '请先输入重量或尺寸。', 'Estimate from the size only (weight unknown).': '仅按尺寸估算（重量未知）。', 'It costs more if the parcel is heavier than': '如果包裹重于以下重量，运费会更高：', 'Estimate from the weight only (size unknown).': '仅按重量估算（尺寸未知）。', 'Same price if the box is at most': '箱子不超过以下尺寸时价格不变：', 'unknown': '未知', 'Estimated from the size. Add the weight when you know it.': '按尺寸估算。知道重量后请补上。',
    'for reference only, not used in the price': '仅供参考，不计入价格', 'not on the listing: type the weight': '页面上没有：请输入重量',
    'Registration fee must be a number from 0 to 100.': '挂号费必须是 0 到 100 的数字。', 'Each rate must be a number from 0 to 200 ($ per kg).': '每个价格必须是 0 到 200 的数字（美元/公斤）。', 'Choose a country from the list.': '请从列表中选择国家。',
    'Give the preset a name (up to 40 characters).': '请给预设起个名字（最多 40 个字符）。', 'Check the country, weight and size.': '请检查国家、重量和尺寸。', 'The peak must start before it ends.': '旺季必须先开始再结束。',
    'What is it made of?': '是什么材质？',
    'estimates the weight when it is empty': '未填重量时用来估算重量',
    'Not sure': '不确定',
    'Light / soft (foam, fabric, plush, paper)': '轻 / 软（海绵、布料、毛绒、纸）',
    'Medium (plastic, wood, mixed)': '中等（塑料、木头、混合）',
    'Heavy (metal, glass, ceramic, liquids)': '重（金属、玻璃、陶瓷、液体）',
    'How is it packed?': '怎么包装？',
    'Rigid box (keeps its size)': '硬盒（尺寸不变）',
    'Soft, squeezed into a bag': '软物，压缩装袋',
    'Soft, vacuum-packed': '软物，真空压缩',
    'Weight estimated from the size and material:': '按尺寸和材质估算重量：',
    'about': '约',
    'Weight by box size uses the packed size': '体积重按包装后的尺寸计算', 'Every side is under 40 cm: charged by weight only.': '每边都小于 40 厘米：只按实际重量计费。',
    'squeezed into a bag': '压缩装袋',
    'vacuum-packed': '真空压缩',
    'of the product size': '占产品尺寸',
    'This is the maximum if shipped as a rigid box.': '这是按硬盒寄送时的最高价。',
    'Estimated weight': '估算重量',
    'Packed weight by box size': '包装后体积重',
    'off': '已关闭',
    'The estimated weight is charged.': '按估算重量计费。',
    'Estimates': '估算',
    'Used when the weight is empty or the item is soft. Estimated weight = size × density, shown as a range of ±25%.': '重量为空或物品较软时使用。估算重量 = 尺寸 × 密度（±25%）。',
    'Light / soft density (g/cm³)': '轻 / 软 密度（克/立方厘米）',
    'Medium density (g/cm³)': '中等密度（克/立方厘米）',
    'Heavy density (g/cm³)': '重 密度（克/立方厘米）',
    'Squeezed-bag factor': '压缩装袋系数',
    'Vacuum-pack factor': '真空压缩系数',
    'share of the product size, 0.05 to 1': '占产品尺寸的比例，0.05 到 1',
    'Use weight by box size': '使用体积重',
    'turn off for lines that charge the real weight only': '只按实际重量计费的线路请关闭',
    'Light / soft density must be a number from 0.01 to 3.': '轻 / 软 密度必须是 0.01 到 3 的数字。',
    'Medium density must be a number from 0.01 to 3.': '中等密度必须是 0.01 到 3 的数字。',
    'Heavy density must be a number from 0.01 to 3.': '重 密度必须是 0.01 到 3 的数字。',
    'Squeezed-bag packing factor must be a number from 0.05 to 1.': '压缩装袋系数必须是 0.05 到 1 的数字。',
    'Vacuum-pack factor must be a number from 0.05 to 1.': '真空压缩系数必须是 0.05 到 1 的数字。',
    'Size-based weight must be on or off.': '体积重必须选择开启或关闭。',
    
    'Paste an AliExpress, Alibaba, Taobao or 1688 link. The calculator fills in only what the listing says and estimates the rest.': '粘贴速卖通、阿里巴巴、淘宝或1688链接。只填页面写明的内容，其余为估算。',
    'Product link': '商品链接',
    'Read': '读取',
    
    'Use a link instead': '改用链接',
    'Paste the product page text here: title, price, size, weight, packaging': '在此粘贴商品页面文字：标题、价格、尺寸、重量、包装',
    'Listing text': '页面文字',
    'Read the text': '读取文字',
    'Paste the listing text first.': '请先粘贴页面文字。',
    'Paste a link first.': '请先粘贴链接。',
    'Reading the listing…': '正在读取…',
    
    'not on the listing': '页面上没有',
    'from listing': '来自页面',
    'from 1688': '来自1688',
    'Options in your photo': '图片中的选项', 'Calculator history': '计算器记录', 'Earlier quote': '早前的报价', 'No quotes yet.': '还没有报价。', 'Everyone’s quotes, newest first: who used the calculator and what it gave.': '所有人的报价，最新的在前：谁用了计算器，算出了什么。', 'Press Use on a 1688 product to see its own options with their prices.': '在1688商品上点“使用”可查看它自己的选项和价格。', 'Sorted by sales on 1688: the AI photo comparison failed, so these may not match. Try again in a minute.': '按1688销量排序：AI图片对比失败，可能不准。请一分钟后再试。', 'packaging, estimated by AI': '包装，AI估算',
    'Comparing your photo with products on 1688.': '正在把你的图片和1688上的商品对比。', 
    'Same product': '同款',
    'Branded product:': '品牌商品：',
    '1688 only shows look-alike copies, so their price is much lower than the real one.': '1688上只有外观相似的仿款，价格比正品低很多。',
    'Use the price in your photo': '使用图片中的价格',
    'Looking for the product…': '正在查找商品…',
    'Could not open this photo. Try another one.': '无法打开这张图片。请换一张试试。',
    'Closest products on 1688. Press Use on the right one.': '1688上最相似的商品。在正确的商品上点"使用"。',
    'Sold': '已售',
    'The 1688 reader is not set up yet (NEXSCOPE_API_KEY missing in Vercel).': '1688读取功能尚未设置（Vercel 中缺少 NEXSCOPE_API_KEY）。',
    'The 1688 reader is not set up correctly (check NEXSCOPE_API_KEY in Vercel).': '1688读取功能设置有误（请检查 Vercel 中的 NEXSCOPE_API_KEY）。',
    'The 1688 reader is busy right now. Try again in a minute or fill in by hand.': '1688读取功能目前繁忙。请一分钟后再试或手动填写。',
    'The 1688 reader did not answer, so the real 1688 package weight is missing. Check the weight by hand.': '1688读取功能没有响应，缺少1688的真实包装重量，请手动核对重量。',
    'The 1688 reader has run out of credits, so the real 1688 package weight is missing. Check the weight by hand.': '1688读取额度已用完，缺少1688的真实包装重量，请手动核对重量。',
    'The 1688 reader has run out of credits, so the real 1688 package weight is missing. Check the weight by hand. Top up the Nexscope account.': '1688读取额度已用完，缺少1688的真实包装重量，请手动核对重量。请为 Nexscope 账户充值。',
    'No 1688 products found for this photo. Try a clearer photo of the product alone.': '没找到匹配的1688商品。请换一张只有商品的清晰图片。',
    'Choose a photo (JPG, PNG or WEBP) or paste an image link that starts with https://': '请选择图片（JPG、PNG、WEBP），或粘贴 https:// 图片链接。',
    'estimated': '估算',
    'Currency rate used': '使用的汇率',
    'updated automatically': '自动更新',
    'set in Options': '在设置中设定',
    'stored rate': '已保存的汇率',
    'unknown currency: enter the price in dollars': '货币未知：请输入美元价格',
    'package': '包装',
    'product': '产品',
    'not on the listing, estimated from the size and material': '页面上没有，按尺寸和材质估算',
    'What was read': '读取的内容',
    'Value': '数值',
    'Source': '来源',
    'Price': '价格',
    'Size': '尺寸',
    'Weight': '重量',
    'Material': '材质',
    'Packing': '包装方式',
    
    'Currency rates': '汇率',
    'US dollars for 1 unit of the currency. Used to turn a listing price into dollars.': '1 单位该货币对应的美元。用于把页面价格换算成美元。',
    
    'Paste a full product link that starts with https://': '请粘贴以 https:// 开头的完整商品链接。',
    
    
    'Copied': '已复制',
    'Could not copy': '无法复制',
    'Variants': '款式',
    'Variant': '款式',
    'Use': '使用',
    
    
    'Weight / size': '重量 / 尺寸',
    'Shipping': '运费',
    'Euro (EUR)': '欧元 (EUR)',
    'British pound (GBP)': '英镑 (GBP)',
    'Canadian dollar (CAD)': '加元 (CAD)',
    'Australian dollar (AUD)': '澳元 (AUD)',
    'Japanese yen (JPY)': '日元 (JPY)',
    'Hong Kong dollar (HKD)': '港元 (HKD)',
    'Singapore dollar (SGD)': '新加坡元 (SGD)',
    'Chinese yuan (CNY)': '人民币 (CNY)',
    'Philippine peso (PHP)': '菲律宾比索 (PHP)',
    'Israeli shekel (ILS)': '以色列新谢克尔 (ILS)',
    'Update the rates automatically once a day': '每天自动更新一次汇率',
    'From a free public source. A rate you type here is kept for a day.': '来自免费公开来源。你在这里输入的汇率会保留一天。',
    'Paste a link or the listing text.': '请粘贴链接或页面文字。',
    'Paste a full link that starts with https://': '请粘贴以 https:// 开头的完整链接。',
    'This link is not from AliExpress, Alibaba, Taobao, Tmall or 1688.': '这个链接不是速卖通、阿里巴巴、淘宝、天猫或1688的。',
   
   
    'The listing reader is not set up yet (GEMINI_API_KEY missing in Vercel).': '页面读取功能尚未设置（Vercel 中缺少 GEMINI_API_KEY）。',
    'The free daily limit of the listing reader is reached. Try again later or fill in by hand.': '今日免费读取额度已用完。请稍后再试或手动填写。',
    'The listing reader is busy right now. Try again in a minute or fill in by hand.': '页面读取功能目前繁忙。请一分钟后再试或手动填写。',
    'The listing could not be understood. Fill in by hand.': '无法理解该页面。请手动填写。',
   
    'Automatic currency rates must be on or off.': '自动汇率必须选择开启或关闭。',
    'Currency rates must be numbers from 0.0001 to 100.': '汇率必须是 0.0001 到 100 的数字。',
  };
  const CALC_COUNTRY_ZH = {
    'United States': '美国', 'United Kingdom': '英国', 'Canada': '加拿大', 'Australia': '澳大利亚', 'Germany': '德国', 'Italy': '意大利', 'France': '法国', 'Spain': '西班牙', 'Netherlands': '荷兰', 'Israel': '以色列',
    'Austria': '奥地利', 'Belgium': '比利时', 'Bulgaria': '保加利亚', 'Czechia': '捷克', 'Denmark': '丹麦', 'Latvia': '拉脱维亚', 'Poland': '波兰', 'Portugal': '葡萄牙', 'Slovakia': '斯洛伐克', 'Switzerland': '瑞士', 'Norway': '挪威',
    'Japan': '日本', 'South Korea': '韩国', 'Singapore': '新加坡', 'Hong Kong': '中国香港', 'United Arab Emirates': '阿联酋', 'Saudi Arabia': '沙特阿拉伯', 'Turkey': '土耳其', 'India': '印度', 'Thailand': '泰国', 'Malaysia': '马来西亚',
    'New Zealand': '新西兰', 'South Africa': '南非', 'Mexico': '墨西哥', 'Brazil': '巴西', 'Sweden': '瑞典', 'Finland': '芬兰', 'Ireland': '爱尔兰', 'Greece': '希腊', 'Romania': '罗马尼亚', 'Hungary': '匈牙利',
    'Croatia': '克罗地亚', 'Slovenia': '斯洛文尼亚', 'Lithuania': '立陶宛', 'Estonia': '爱沙尼亚', 'Luxembourg': '卢森堡', 'Cyprus': '塞浦路斯', 'Malta': '马耳他', 'Iceland': '冰岛', 'Ukraine': '乌克兰', 'Serbia': '塞尔维亚',
  };
  for (const [k, v] of Object.entries(CALC_ZH)) if (!(k in ZH)) ZH[k] = v;
  const calcT = s => {
    if (lang !== 'zh') return s;
    const m = /^(.*?)( \((?:estimate|custom)\))?$/.exec(s), base = CALC_COUNTRY_ZH[m[1]];
    if (base) return base + (m[2] ? (m[2].includes('estimate') ? '（估算）' : '（自定义）') : '');
    return ZH[s] || s;
  };
  const calculatorHTML = () => `<div class="sp-head"><div><h1>${t('Calculator')}</h1><p class="sp-intro">${t('Paste a product link or type the weight, and see the total cost.')}</p></div></div>
    <section class="card card-pad sp-shipcalc" data-ship-root>${S.ship ? '' : (S.error || loading())}</section>`;
  function mountCalculator() {
    const root = $('[data-ship-root]'); if (!root || !S.ship || !window.DLShip) return;
    S.shipState ||= {};
    window.DLShip.mount(root, { role: 'supplier', t: calcT, money, lang: () => lang, base: '/supplier/shipping', state: S.shipState, storageKey: 'dl_calc_history_supplier',
      data: S.ship, onData: d => { S.ship = d; }, call: (path, o) => api(path, o) });
  }

  // ---------- Orders: the work queue (phase 2) ----------
  Object.assign(ZH, {
    'Orders': '订单', 'Newest first. Type in the gold columns: each change saves by itself.': '最新的在最上面。在金色栏里填写：每次修改都会自动保存。',
    'New': '新订单', 'Bought': '已购买', 'Shipped': '已发货', 'Cancelled': '已取消', 'Not bought': '未购买', 'Cancel requested': '客户申请取消',
    'cancel requests': '个取消申请', 'cancel request': '个取消申请', 'answered': '个已回复', 'You said these can’t be cancelled. Close them: the client is told why and the orders go back to normal.': '您已回复无法取消。关闭后客户会收到原因，订单恢复正常。', 'don’t buy or ship them. Wait for Direct Line.': '不要购买或发货。请等 Direct Line 通知。', 'Cancel requests': '取消申请', 'Open them': '查看', 'Don’t buy or ship them. Open each one to accept the cancel or say why it can’t be cancelled.': '不要购买或发货。请逐个打开，同意取消或说明无法取消的原因。', 'Don’t buy or ship them. Open each one to accept the cancel or decline it with a reason.': '不要购买或发货。请逐个打开，同意取消或填写原因拒绝。', 'Close the answered ones': '关闭已回复的申请', 'Open the order to close the request.': '请打开订单关闭申请。', 'Cancel declined': '已拒绝取消', 'Don’t buy or ship it. Open the order to answer.': '不要购买或发货。请打开订单回复。', 'Don’t buy or ship it. Wait for Direct Line.': '不要购买或发货。请等 Direct Line 通知。',
    'Order, shop or tracking': '订单、店铺或物流单号', 'Show them': '查看', 'Show all': '显示全部', 'More': '更多', 'Accept': '接单', 'Accept all new': '全部接单', 'Edit details': '修改信息', 'Save': '保存', 'Cancel': '取消', 'City': '城市', 'Postal code': '邮编', 'Address line 1': '地址1', 'Address line 2': '地址2', 'State / region': '州/省', 'Change what was ordered or where it ships. Direct Line and the client see the change.': '修改商品或收货地址。Direct Line 和客户会看到。', 'Set this order back to not shipped? The client will see it as processing again.': '改回未发货？客户会看到订单回到处理中。', 'This order is already accepted.': '这个订单已接单。', 'Quantity must be a whole number from 1 to 999.': '数量请填1到999的整数。', 'Nothing to save.': '没有要保存的内容。', 'This order is not shipped.': '这个订单还没发货。', 'Filled in': '已填写', 'All': '全部', 'Period': '时间段', 'All time': '全部时间', 'This week': '本周', 'Last week': '上周', 'This month': '本月', 'Last month': '上个月', 'Custom range': '自定义日期', 'From': '从', 'To': '到', 'Order number, shop, product or tracking': '订单号、店铺、商品或运单号', 'Filters': '筛选', 'Clear filters': '清除筛选',
    'All clients': '所有客户', 'All countries': '所有国家', 'Only orders without a total cost': '只看没有总成本的订单',
    'Order': '订单号', 'Product / variation': '商品 / 款式', 'Qty': '数量', 'Ship to': '寄往', 'Total cost (USD)': '总成本（美元）', 'Cost per product (USD)': '每件成本（美元）',
    'Shipping status': '发货状态', 'Tracking number': '运单号', 'Courier': '快递公司', 'Delayed? + reason': '延迟？+ 原因', 'Domestic express tracking': '国内快递单号',
    'Cancellation fee (USD)': '取消费（美元）', 'Pick': '选择', 'On time': '准时', 'Possibly delayed': '可能延迟', 'Reason': '原因', 'If there is one': '如果有的话',
    'Nothing typed yet': '还没有填写', 'Saved': '已保存', 'Not saved': '未保存', 'Saving…': '保存中…', 'just now': '刚刚', 'min ago': '分钟前', 'h ago': '小时前',
    'Also on': '也在', 'Check the number.': '请检查号码。', 'No orders here.': '这里没有订单。', 'No orders match.': '没有符合的订单。',
    'Gold columns are yours to fill in': '金色栏由您填写', 'Red row: cancel requested': '红色行：客户申请取消', 'Enter saves and jumps to the same box in the next order.': '按回车保存并跳到下一个订单的同一格。',
    'Export to Excel': '导出 Excel', 'Money is only your part.': '金额只包含您的部分。', 'Show more': '显示更多',
    'Product': '商品', 'Variation': '款式', 'Open': '打开', 'Copy link': '复制链接', 'Copied': '已复制', 'Download all photos (zip)': '下载全部图片（zip）', 'All photos (zip)': '全部图片（zip）',
    'Customer': '收件人', 'Delivery address & phone': '收货地址和电话', 'Copy address': '复制地址', 'Tax number': '税号', 'Gift message': '礼物留言', 'Notes from Direct Line': 'Direct Line 备注',
    'Your part': '您的部分', 'Close': '关闭', 'Next order': '下一个订单', 'Client paid': '客户付款', 'Paid': '已付款', 'Client paid: all': '客户付款：全部', 'Not paid': '未付款', 'No bill yet': '还没有账单',
    'No photos': '没有图片', 'Client': '客户', 'Shop': '店铺', 'Cost revision requested': '客户请求降价',
    'new orders': '个新订单', 'new order': '个新订单', 'Sound for new orders': '新订单提示音', 'No new orders.': '没有新订单。', 'See new orders': '查看新订单',
    'Type one cost per product, separated by commas, e.g. 10.90, 9.00.': '每件商品一个成本，用逗号分开，例如 10.90, 9.00。',
    'Add the tracking number first.': '请先填写运单号。', 'A shipped order can’t be set back here. Ask Direct Line.': '已发货的订单不能在这里改回。请联系 Direct Line。',
    'The client asked to cancel this order: don’t ship it. Direct Line will tell you.': '客户申请取消：不要发货，等 Direct Line 通知。',
    'The client asked to cancel this order: don’t buy it. Direct Line will tell you.': '客户申请取消：不要购买，等 Direct Line 通知。',
    'Type the total cost in US dollars, e.g. 17.90.': '请填写美元总成本，例如 17.90。', 'Type one tracking number, without spaces.': '请填写一个运单号，不要空格。',
    'Pick a courier from the list.': '请从列表中选择快递公司。', '+ Add courier…': '+ 添加快递公司…', 'Name of the new courier': '新快递公司名称', 'Type the courier name (up to 40 characters).': '请填写快递公司名称（最多40个字符）。', 'Type the fee in US dollars, e.g. 4.': '请填写美元费用，例如 4。', 'Mark the order as possibly delayed first.': '请先标记为可能延迟。',
    'This order is cancelled: its cost can’t change.': '这个订单已取消：成本不能修改。', 'This order is cancelled.': '这个订单已取消。',
    'A cancellation fee is only for cancelled orders or cancel requests.': '取消费只用于已取消或申请取消的订单。', 'Only orders that are not shipped yet can be delayed.': '只有还没发货的订单可以标记延迟。',
    'Only orders not shipped yet can be marked bought.': '只有还没发货的订单可以标记为已购买。', 'This order is shipped: its tracking number can’t be cleared.': '这个订单已发货：运单号不能清空。',
  });
  const SHIP_OPTS = [['not_bought', 'Not bought'], ['bought', 'Bought'], ['shipped', 'Shipped']];
  const shipState = o => (o.ship === 'shipped' ? 'shipped' : o.boughtAt || o.tab === 'bought' ? 'bought' : 'not_bought');
  const ago = sec => { const d = Math.max(0, Math.floor(Date.now() / 1000) - sec); return d < 60 ? t('just now') : d < 3600 ? Math.floor(d / 60) + ' ' + t('min ago') : d < 86400 ? Math.floor(d / 3600) + ' ' + t('h ago') : fmtDay(sec); };
  const lastEdit = o => Object.values(o.edits || {}).sort((a, b) => b.at - a.at)[0];
  const isNew = o => S.seenAt != null && o.createdAt > S.seenAt && o.tab === 'new';
  // "Product 1:" / "Product 2:" in an order with several products is built on the server (also for the sheet); in 中文 it
  // reads 商品 1：(QA 19 Nov 2026).
  const prodText = s => (lang === 'zh' ? String(s || '').replace(/Product (\d+):/g, '商品 $1：') : s);
  const searchText = o => [o.ref, o.shop, o.client, o.product, o.buyer, o.cells.tracking, o.cells.domestic, o.country].join(' ').toLowerCase();

  function visibleOrders() {
    const q = (S.q || '').trim().toLowerCase(), f = S.f || {};
    return (S.queue?.orders || []).filter(o => {
      if (S.tab === 'cxreq') { if (!o.cancelRequested) return false; } // every open cancel request, any date
      else if (S.tab !== 'all' && !(o.tab === S.tab || S.pinned.has(o.id) && S.pinnedTab === S.tab)) return false;
      if (S.tab !== 'cxreq' && !window.DLPeriod.match(o.createdAt, S.period)) return false;
      if (q && !searchText(o).includes(q)) return false;
      if (f.client && o.client !== f.client) return false;
      if (f.country && o.country !== f.country) return false;
      if (f.noCost && o.cells.cost !== '') return false;
      if (f.paid && o.clientPaid !== f.paid) return false;
      return true;
    }).sort((a, b) => (S.tab === 'cxreq' ? (a.cancelReply ? 1 : 0) - (b.cancelReply ? 1 : 0) : 0));
  }
  // The courier Ada picked last (UX pass, 18 Nov 2026): shown in empty courier boxes and saved with the tracking number.
  const LAST_COURIER = 'dl_supplier_last_courier';
  const lastCourier = () => { try { const v = localStorage.getItem(LAST_COURIER) || ''; return S.queue?.couriers?.includes(v) ? v : ''; } catch (e) { return ''; } };
  const flashSaved = (id, f) => { for (const el of document.querySelectorAll(`[data-o="${id}"][data-f="${f}"]`)) { el.classList.add('sp-just-saved'); setTimeout(() => el.classList.remove('sp-just-saved'), 1600); } };
  // Tab counts follow the week / month picker (19 Nov 2026).
  const tabCount = tab => (S.queue?.orders || []).filter(o => (tab === 'all' || o.tab === tab) && window.DLPeriod.match(o.createdAt, S.period)).length;
  const disabledFor = (o, field) => {
    // Erwin, 25 Nov 2026: Ada and Ye can change prices, tracking and details at any time (shipped, paid, cancelled).
    // Only "possibly delayed" stays for orders still on their way to being shipped.
    if (field === 'cancelFee') return !(o.status === 'cancelled' || o.cancelRequested);
    if (field === 'delayed' || field === 'reason') return o.ship === 'shipped' || o.status === 'cancelled';
    return false;
  };
  const dis = (o, f) => (disabledFor(o, f) ? ' disabled' : '');
  // The gold boxes. data-f = field, data-o = order id.
  function cellBox(o, field) {
    const c = o.cells, id = o.id;
    if (field === 'cost') return `<span class="sp-money"><span>$</span><input inputmode="decimal" data-o="${id}" data-f="cost" value="${esc(c.cost)}" placeholder="0.00" aria-label="${esc(t('Total cost (USD)'))}"${dis(o, 'cost')}></span>`;
    if (field === 'itemCosts') return `<input data-o="${id}" data-f="itemCosts" value="${esc(c.itemCosts)}" placeholder="—" aria-label="${esc(t('Cost per product (USD)'))}"${dis(o, 'itemCosts')}>`;
    if (field === 'ship') return `<select data-o="${id}" data-f="ship" aria-label="${esc(t('Shipping status'))}"${o.status === 'cancelled' || o.cancelRequested ? ' disabled' : ''}>${SHIP_OPTS.map(([v, l]) => `<option value="${v}"${shipState(o) === v ? ' selected' : ''}>${t(l)}</option>`).join('')}</select>`;
    if (field === 'tracking') return `<input class="mono" data-o="${id}" data-f="tracking" value="${esc(c.tracking)}" placeholder="${esc(t('Tracking number'))}" aria-label="${esc(t('Tracking number'))}"${dis(o, 'tracking')}>`;
    if (field === 'courier') { const list = S.queue.couriers.includes(c.courier) || !c.courier ? S.queue.couriers : [c.courier, ...S.queue.couriers], sug = !c.courier && !disabledFor(o, 'courier') ? lastCourier() : '', pick = c.courier || sug;
      return `<select data-o="${id}" data-f="courier" aria-label="${esc(t('Courier'))}"${pick ? ` title="${esc(pick)}"` : ''}${sug ? ' class="sp-suggest"' : ''}${dis(o, 'courier')}><option value="">${t('Pick')}</option>${list.map(v => `<option${v === pick ? ' selected' : ''}>${esc(v)}</option>`).join('')}<option value="__add">${t('+ Add courier…')}</option></select>`; }
    if (field === 'delayed') return `<select data-o="${id}" data-f="delayed" aria-label="${esc(t('Delayed? + reason'))}"${dis(o, 'delayed')}><option value="0">${t('On time')}</option><option value="1"${c.delayed ? ' selected' : ''}>${t('Possibly delayed')}</option></select>${c.delayed ? `<input data-o="${id}" data-f="reason" value="${esc(c.reason)}" placeholder="${esc(t('Reason'))}" aria-label="${esc(t('Reason'))}"${dis(o, 'reason')}>` : ''}`;
    if (field === 'domestic') return `<input class="mono" data-o="${id}" data-f="domestic" value="${esc(c.domestic)}" placeholder="${esc(t('If there is one'))}" aria-label="${esc(t('Domestic express tracking'))}"${dis(o, 'domestic')}>`;
    if (field === 'cancelFee') return `<span class="sp-money"><span>$</span><input inputmode="decimal" data-o="${id}" data-f="cancelFee" value="${esc(c.cancelFee)}" placeholder="0" aria-label="${esc(t('Cancellation fee (USD)'))}"${dis(o, 'cancelFee')}></span>`;
    return '';
  }
  const savedLine = o => { const st = S.saving[o.id]; if (st === 'saving') return `<span class="sp-saved">${t('Saving…')}</span>`; if (st === 'err') return `<span class="sp-saved err">⚠ ${t('Not saved')}</span>`;
    const e = lastEdit(o); return e ? `<span class="sp-saved ok">✓ ${t('Saved')} · ${esc(e.by)} · ${esc(ago(e.at))}</span>` : ''; };
  const warnLine = o => { const w = S.warn[o.id]; return w?.length ? `<p class="sp-warn">${t('Also on')} ${w.map(esc).join(', ')}. ${t('Check the number.')}</p>` : ''; };
  const errLine = o => (S.err[o.id] ? `<p class="sp-warn">${esc(S.err[o.id])}</p>` : '');
  const thumb = o => (o.photos[0] ? `<img class="sp-thumb" src="${esc(o.photos[0].thumb)}" alt="" loading="lazy">` : '<span class="sp-thumb none"></span>');
  // Client paid (Erwin, 16 Nov 2026: the supplier confirms which orders are paid already). Cancelled orders don't need it.
  const PAID = { paid: ['Paid', 'mint'], not_paid: ['Not paid', 'red'], no_bill: ['No bill yet', ''] };
  const paidTag = o => (o.status === 'cancelled' || o.clientPaid === 'no_bill' || !PAID[o.clientPaid] ? '' : ` <span class="sp-tag ${PAID[o.clientPaid][1]}" data-paid="${o.clientPaid}">${t(PAID[o.clientPaid][0])}</span>`);
  // New orders wait for Accept (25 Nov 2026): the order moves to Processing, the client and admin see it.
  const acceptBtn = o => (o.status === 'pending' ? ` <button type="button" class="btn btn-sm btn-primary sp-accept" data-accept="${o.id}">${t('Accept')}</button>` : '');
  const orderHead = o => `<span class="sp-oh1"><button type="button" class="sp-ref" data-open="${o.id}">${esc(o.ref)}${ICON.next}</button>${o.status === 'pending' ? acceptBtn(o) : isNew(o) && !o.cancelRequested ? ` <span class="sp-tag gold">${t('New')}</span>` : ''}</span>${paidTag(o)}
    <small>${esc(o.client)}${o.shop ? ' · ' + esc(o.shop) : ''} · <span class="nw">${esc(fmtDay(o.createdAt))}</span></small>${savedLine(o)}`;
  const cancelNote = o => (S.tab === 'cxreq' ? '' : S.tab === 'all' && o.status === 'cancelled' ? `<span class="sp-tag red">${t('Cancelled')}</span>` : o.cancelRequested ? `<span class="sp-tag red">${t('Cancel requested')}</span>${o.cancelReply ? `<span class="sp-tag orange" data-cxl-replied>${t('You said it can’t be cancelled')}</span>` : ''}<p class="sp-warn">${t(o.cancelReply ? 'Open the order to close the request.' : 'Don’t buy or ship it. Open the order to answer.')}</p>` : o.cancelDeclined && o.status !== 'cancelled' ? `<span class="sp-tag" data-cxl-declined>${t('Cancel declined')}</span>` : o.revision ? `<span class="sp-tag orange">${t('Cost revision requested')}</span>` : '');
  // Cancel requests tab (Erwin, 11 Dec 2026): only what answering needs (cost, fee and the answer); the reason for a
  // cancellation fee shows under the fee in the Cancelled tab.
  const answerCell = o => (o.cancelReply
    ? `<span class="sp-tag orange" data-cxl-replied>${t('Can’t cancel:')}</span><p class="sp-ans" dir="auto">${esc(t(o.cancelReply.why))}</p><small class="muted">${esc(fmtTime(o.cancelReply.at))}${o.cancelReply.by ? ' · ' + esc(o.cancelReply.by) : ''}</small> <button type="button" class="btn btn-sm btn-primary" data-cxl-close="${o.id}">${t('Close request')}</button> <button type="button" class="btn btn-sm" data-open="${o.id}">${t('Open')}</button>`
    : `<span class="sp-tag red">${t('Not answered')}</span> <button type="button" class="btn btn-sm" data-open="${o.id}">${t('Answer')}</button>`);
  const feeWhy = o => (o.cancelFeeWhy ? `<p class="sp-ans muted" dir="auto" data-fee-why><span>${t('Reason for the fee:')}</span> ${esc(o.cancelFeeWhy)}</p>` : '');
  function rowHTML(o) {
    const cx = S.tab === 'cancelled' || S.tab === 'cxreq';
    if (S.tab === 'cxreq') return `<tr data-row="${o.id}" class="cxreq">
      <td class="ord">${orderHead(o)}</td>
      <td class="prod"><div class="sp-prod">${thumb(o)}<span><b>${esc(prodText(o.product) || '—')}</b></span></div></td>
      <td class="num">${o.qty}</td><td>${esc(o.country)}</td>
      <td class="g">${cellBox(o, 'cost')}${errLine(o)}</td><td class="g">${cellBox(o, 'cancelFee')}</td><td class="ans">${answerCell(o)}</td></tr>`;
    return `<tr data-row="${o.id}" class="${o.cancelRequested ? 'cxreq' : ''}${isNew(o) ? ' isnew' : ''}">
      <td class="ord">${orderHead(o)}</td>
      <td class="prod"><div class="sp-prod">${thumb(o)}<span><b>${esc(prodText(o.product) || '—')}</b>${cancelNote(o)}</span></div></td>
      <td class="num">${o.qty}</td><td>${esc(o.country)}</td>
      <td class="g">${cellBox(o, 'cost')}${errLine(o)}</td><td class="g">${cellBox(o, 'itemCosts')}</td>
      ${cx ? `<td class="g">${cellBox(o, 'cancelFee')}${feeWhy(o)}</td><td class="g">${cellBox(o, 'tracking')}</td>` : `<td class="g">${cellBox(o, 'ship')}</td><td class="g">${cellBox(o, 'tracking')}${warnLine(o)}</td><td class="g">${cellBox(o, 'courier')}</td><td class="g dl">${cellBox(o, 'delayed')}</td>`}
      <td class="g">${cellBox(o, 'domestic')}</td></tr>`;
  }
  // Phone card (QA 19 Nov 2026, item 5): cost, shipping status, tracking and courier first; the rest under "More", with a
  // dot when something is filled in there. What is open stays open while she types (S.moreOpen).
  const moreFilled = o => !!(o.cells.itemCosts || o.cells.domestic || (o.cells.delayed && o.cells.delayed !== 'On time'));
  function cardHTML(o) {
    const cx = S.tab === 'cancelled' || S.tab === 'cxreq' || (S.tab === 'all' && o.status === 'cancelled'), st = shipState(o), f = (label, box) => `<label class="sp-f"><span>${label}</span>${box}</label>`;
    if (S.tab === 'cxreq') return `<article class="sp-ocard cxreq" data-row="${o.id}">
      <div class="sp-ocard-h"><div>${orderHead(o)}</div></div>
      <div class="sp-prod">${thumb(o)}<span><b>${esc(prodText(o.product) || '—')}</b><small class="sp-qty">${t('Qty')} ${o.qty} · ${t('Ship to')} ${esc(o.country)}</small></span></div>
      <div class="sp-fgrid">${f(t('Total cost (USD)'), cellBox(o, 'cost') + errLine(o))}${f(t('Cancellation fee (USD)'), cellBox(o, 'cancelFee'))}</div>
      <div class="sp-ocard-ans">${answerCell(o)}</div></article>`;
    return `<article class="sp-ocard${o.cancelRequested ? ' cxreq' : ''}" data-row="${o.id}">
      <div class="sp-ocard-h"><div>${orderHead(o)}</div><span class="sp-pill ${o.status === 'cancelled' ? 'red' : st}">${t(o.status === 'cancelled' ? 'Cancelled' : SHIP_OPTS.find(x => x[0] === st)[1])}</span></div>
      <div class="sp-prod">${thumb(o)}<span><b>${esc(prodText(o.product) || '—')}</b><small class="sp-qty">${t('Qty')} ${o.qty} · ${t('Ship to')} ${esc(o.country)}</small>${cancelNote(o)}</span></div>
      <div class="sp-fgrid">${f(t('Total cost (USD)'), cellBox(o, 'cost') + errLine(o))}${cx ? f(t('Cancellation fee (USD)'), cellBox(o, 'cancelFee') + feeWhy(o)) : f(t('Shipping status'), cellBox(o, 'ship'))}
        ${f(t('Tracking number'), cellBox(o, 'tracking') + warnLine(o))}${cx ? '' : f(t('Courier'), cellBox(o, 'courier'))}</div>
      <details class="sp-fold" data-more-fold="${o.id}"${S.moreOpen?.has(o.id) ? ' open' : ''}><summary>${t('More')}${moreFilled(o) ? ` <span class="sp-dot" title="${esc(t('Filled in'))}"></span>` : ''}</summary>
        <div class="sp-fgrid">${f(t('Cost per product (USD)'), cellBox(o, 'itemCosts'))}${cx ? '' : f(t('Delayed? + reason'), cellBox(o, 'delayed'))}${f(t('Domestic express tracking'), cellBox(o, 'domestic'))}</div>
        <div class="sp-ocard-a"><button type="button" class="btn btn-sm" data-edit-details="${o.id}">${t('Edit details')}</button><button type="button" class="btn btn-sm" data-copy-address="${o.id}">${t('Copy address')}</button>${o.photos.length ? `<a class="btn btn-sm" href="/api/portal/supplier/orders/${o.id}/photos.zip">${t('All photos (zip)')}</a>` : ''}</div></details></article>`;
  }
  function ordersHTML() {
    const Q = S.queue; if (!Q) return S.error || `<p class="sp-empty">${t('Loading…')}</p>`;
    const req = Q.orders.filter(o => o.cancelRequested), open = req.filter(o => !o.cancelReply), answered = req.filter(o => o.cancelReply), list = visibleOrders(), shown = list.slice(0, S.limit), f = S.f || {};
    const clients = [...new Set(Q.orders.map(o => o.client))].sort(), countries = [...new Set(Q.orders.map(o => o.country).filter(Boolean))].sort();
    const filtered = !!(S.q || f.client || f.country || f.noCost || f.paid || S.period.k !== 'all');
    const period = window.DLPeriod.html(S.period, Q.orders.map(o => o.createdAt), { t, locale: lang === 'zh' ? 'zh-CN' : 'en-GB' });
    // "All" (Erwin, 19 Nov 2026: "there is no all in the supplier portal"): every order, newest first; New stays the start tab.
    const tabs = [['all', 'All'], ['new', 'New'], ['bought', 'Bought'], ['shipped', 'Shipped'], ['cancelled', 'Cancelled']].map(([k, l]) => {
      const n = tabCount(k), extra = k === 'new' ? Q.orders.filter(o => isNew(o) && window.DLPeriod.match(o.createdAt, S.period)).length : k === 'cancelled' ? 0 : 0;
      return `<button type="button" class="sp-chip" data-tab="${k}" aria-pressed="${S.tab === k}">${t(l)} ${extra && extra === n ? `<b class="sp-badge">${n}</b>` : `<span>${n}</span>${extra ? `<b class="sp-badge">${extra}</b>` : ''}`}</button>`; }).join('')
      + (req.length || S.tab === 'cxreq' ? `<button type="button" class="sp-chip cxtab" data-tab="cxreq" aria-pressed="${S.tab === 'cxreq'}">${t('Cancel requests')} ${open.length ? `<b class="sp-badge">${open.length}</b>` : `<span>${req.length}</span>`}</button>` : '');
    const cx = S.tab === 'cancelled' || S.tab === 'cxreq';
    const head = S.tab === 'cxreq' ? `<tr><th>${t('Order')}</th><th>${t('Product / variation')}</th><th class="num">${t('Qty')}</th><th>${t('Ship to')}</th><th class="g">${t('Total cost (USD)')}</th><th class="g">${t('Cancellation fee (USD)')}</th><th>${t('Answer')}</th></tr>` : `<tr><th>${t('Order')}</th><th>${t('Product / variation')}</th><th class="num">${t('Qty')}</th><th>${t('Ship to')}</th><th class="g">${t('Total cost (USD)')}</th><th class="g">${t('Cost per product (USD)')}</th>
      ${cx ? `<th class="g">${t('Cancellation fee (USD)')}</th><th class="g">${t('Tracking number')}</th>` : `<th class="g">${t('Shipping status')}</th><th class="g">${t('Tracking number')}</th><th class="g">${t('Courier')}</th><th class="g">${t('Delayed? + reason')}</th>`}<th class="g">${t('Domestic express tracking')}</th></tr>`;
    return `<div class="sp-head"><div><h1>${t('Orders')}</h1><p class="sp-intro">${t('Newest first. Type in the gold columns: each change saves by itself.')}</p></div>
        <div class="sp-head-a">${Q.orders.some(o => o.status === 'pending') ? `<button type="button" class="btn btn-primary" data-accept-all>${t('Accept all new')} (${Q.orders.filter(o => o.status === 'pending').length})</button>` : ''}<button type="button" class="btn" data-export-orders>${t('Export to Excel')}</button></div></div>
      ${notifyBannerHTML()}
      ${open.length ? `<div class="sp-alert" data-cx-open><b>${open.length} ${t(open.length === 1 ? 'cancel request' : 'cancel requests')}</b><span><i class="sp-alert-refs">${open.slice(0, 4).map(o => esc(o.ref)).join(', ')}${open.length > 4 ? '…' : ''}: </i>${t('Don’t buy or ship them. Open each one to accept the cancel or decline it with a reason.')}</span>${S.tab === 'cxreq' ? '' : `<button type="button" class="btn btn-sm" data-cxreq>${t('Open them')}</button>`}</div>` : ''}
      ${answered.length ? `<div class="sp-alert sp-alert-done" data-cx-answered><b>${answered.length} ${t('answered')}</b><span>${t('You said these can’t be cancelled. Close them: the client is told why and the orders go back to normal.')}</span>${S.tab === 'cxreq' || open.length ? '' : `<button type="button" class="btn btn-sm" data-cxreq>${t('Open them')}</button>`}<button type="button" class="btn btn-sm btn-primary" data-cxl-close-all>${t('Close the answered ones')} (${answered.length})</button></div>` : ''}
      <div class="sp-bar"><div class="sp-chips">${tabs}</div>
        <div class="sp-tools">${period}<label class="sp-search"><input type="search" data-q value="${esc(S.q || '')}" placeholder="${esc(t('Order, shop or tracking'))}" aria-label="${esc(t('Order number, shop, product or tracking'))}"></label>
          <button type="button" class="btn" data-filters aria-expanded="${!!S.showFilters}">${t('Filters')}${f.client || f.country || f.noCost || f.paid ? ' •' : ''}</button></div></div>
      ${S.showFilters ? `<div class="sp-filters"><select data-fl="client"><option value="">${t('All clients')}</option>${clients.map(c => `<option${f.client === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select data-fl="country"><option value="">${t('All countries')}</option>${countries.map(c => `<option${f.country === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select data-fl="paid"><option value="">${t('Client paid: all')}</option>${['paid', 'not_paid', 'no_bill'].map(k => `<option value="${k}"${f.paid === k ? ' selected' : ''}>${t(PAID[k][0])}</option>`).join('')}</select>
        <label class="sp-check"><input type="checkbox" data-fl="noCost"${f.noCost ? ' checked' : ''}> <span>${t('Only orders without a total cost')}</span></label>
        ${filtered ? `<button type="button" class="btn btn-sm" data-clear>${t('Clear filters')}</button>` : ''}</div>` : ''}
      <section class="card sp-qcard">${list.length ? `<div class="sp-qwrap"><table class="sp-q"><thead>${head}</thead><tbody>${shown.map(rowHTML).join('')}</tbody></table></div>
        <div class="sp-qcards">${shown.map(cardHTML).join('')}</div>${list.length > shown.length ? `<div class="sp-more"><button type="button" class="btn" data-more>${t('Show more')} (${list.length - shown.length})</button></div>` : ''}`
        : `<div class="sp-empty center"><p>${t(filtered ? 'No orders match.' : 'No orders here.')}</p>${filtered ? `<button type="button" class="btn" data-clear>${t('Clear filters')}</button>` : ''}</div>`}
        <p class="sp-legend"><span><i class="g"></i>${t('Gold columns are yours to fill in')}</span><span><i class="r"></i>${t('Red row: cancel requested')}</span><span>${t('Not bought')} → ${t('Bought')} → ${t('Shipped')}</span><span class="end">${t('Enter saves and jumps to the same box in the next order.')}</span></p></section>`;
  }
  // One box saved: the order comes back from the server; only its row (and the open drawer) is redrawn, focus stays.
  async function saveBox(el) {
    const id = Number(el.dataset.o), f = el.dataset.f, o = S.queue.orders.find(x => x.id === id); if (!o) return;
    let field = f, value = el.value.trim();
    // "+ Add courier…" (19 Nov 2026): the new name goes on the courier list, then on this order.
    if (f === 'courier' && value === '__add') {
      const name = (window.prompt(t('Name of the new courier')) || '').trim();
      if (!name) { redrawOrder(id); return; }
      try { const r = await api('/supplier/couriers', { method: 'POST', body: { name } }); S.queue.couriers = r.couriers; value = r.courier;
        for (const sel of document.querySelectorAll('select[data-f="courier"]')) if (![...sel.options].some(op => op.value === value)) sel.querySelector('option[value="__add"]')?.before(new Option(value, value)); }
      catch (e) { S.err[id] = e.message; redrawOrder(id); return; }
    }
    if (f === 'ship' && o.ship === 'shipped' && value !== 'shipped') {
      // Set back from Shipped (a mistake): ask first, the client sees the status go back to Processing.
      if (!window.confirm(t('Set this order back to not shipped? The client will see it as processing again.'))) { redrawOrder(id); return; }
      field = 'shipped'; value = false;
    } else if (f === 'ship') { field = value === 'shipped' ? 'shipped' : 'bought'; value = value === 'shipped' ? true : value === 'bought'; if (field === 'bought' && !!o.boughtAt === value) return; }
    else if (f === 'delayed') { value = value === '1'; if (value === o.cells.delayed) return; }
    else if ((o.cells[f] ?? '') === value) return;
    const key = id + ':' + f, sent = JSON.stringify(value); if (S.pending[key] === sent) return; S.pending[key] = sent;
    S.saving[id] = 'saving'; delete S.err[id]; redrawOrder(id);
    try {
      const r = await api('/supplier/orders/' + id, { method: 'PUT', body: { field, value } });
      Object.assign(o, r.order); delete S.saving[id];
      if (field === 'tracking') S.warn[id] = r.warn?.sameTracking || [];
      if (field === 'courier' && value) try { localStorage.setItem(LAST_COURIER, value); } catch (e) { /* private mode */ }
      // A tracking number saved with no courier yet: the last courier goes with it (Ada can still change it).
      if (field === 'tracking' && value && !o.cells.courier && lastCourier()) {
        try { const r2 = await api('/supplier/orders/' + id, { method: 'PUT', body: { field: 'courier', value: lastCourier() } }); Object.assign(o, r2.order); setTimeout(() => flashSaved(id, 'courier')); } catch (e) { /* she picks it herself */ }
      }
      if (S.tab !== 'all' && o.tab !== S.tab) { S.pinned.add(id); S.pinnedTab = S.tab; }
    } catch (e) { S.saving[id] = 'err'; S.err[id] = e.message; }
    delete S.pending[key];
    redrawOrder(id);
    if (!S.err[id]) flashSaved(id, f);
  }
  function redrawOrder(id) {
    const o = S.queue.orders.find(x => x.id === id), active = document.activeElement, keep = active?.dataset?.o == id && !active.closest('#sp-drawer') ? active.dataset.f : null, sel = keep && active.closest('.sp-ocard') ? '.sp-ocard' : 'tr';
    // A phone card's open "More" stays open, read from the card itself (the toggle event can come after a quick save).
    for (const el of document.querySelectorAll(`[data-row="${id}"]`)) { if (el.querySelector('details[data-more-fold][open]')) (S.moreOpen ||= new Set()).add(id); el.outerHTML = el.matches('tr') ? rowHTML(o) : cardHTML(o); }
    if (S.drawer === id) drawerFill();
    if (keep) { const el = document.querySelector(`${sel}[data-row="${id}"] [data-f="${keep}"]`); if (el) { if (el.value !== active.value) el.value = active.value; el.focus(); } }
  }
  // ---------- Accept new orders and edit details (Erwin, 25 Nov 2026) ----------
  async function acceptOrders(ids) {
    for (const id of ids) {
      const o = S.queue.orders.find(x => x.id === id); if (!o || o.status !== 'pending') continue;
      S.saving[id] = 'saving'; delete S.err[id];
      try { const r = await api('/supplier/orders/' + id, { method: 'PUT', body: { field: 'accept', value: true } }); Object.assign(o, r.order); delete S.saving[id]; }
      catch (e) { S.saving[id] = 'err'; S.err[id] = e.message; }
    }
    render();
  }
  function detailsWindow(o) {
    document.querySelector('dialog.sp-dw')?.remove();
    const d = o.details || {}, dlg = document.createElement('dialog'); dlg.className = 'sp-dw'; dlg.setAttribute('aria-labelledby', 'sp-dw-h');
    const fld = (k, label, attrs = '') => `<label class="sp-f"><span>${t(label)}</span><input name="${k}" value="${esc(d[k] ?? '')}"${attrs}></label>`;
    dlg.innerHTML = `<form method="dialog" class="sp-dw-box" novalidate>
      <h3 id="sp-dw-h">${t('Edit details')} · <span data-no-i18n>${esc(o.ref)}</span></h3>
      <p class="sp-intro">${t('Change what was ordered or where it ships. Direct Line and the client see the change.')}</p>
      <div class="sp-dw-sec"><b>${t('Product')}</b>${fld('itemTitle', 'Product', ' maxlength="300" required')}${d.multi ? '' : fld('variant', 'Variation', ' maxlength="300"')}${fld('qty', 'Qty', ' inputmode="numeric" maxlength="3" required')}</div>
      <div class="sp-dw-sec"><b>${t('Ship to')}</b>${fld('buyer', 'Customer', ' maxlength="120" required')}${fld('address1', 'Address line 1', ' maxlength="200" required')}${fld('address2', 'Address line 2', ' maxlength="200"')}
        <div class="sp-dw-row">${fld('city', 'City', ' maxlength="120" required')}${fld('region', 'State / region', ' maxlength="120"')}${fld('zip', 'Postal code', ' maxlength="40"')}</div></div>
      <p class="sp-err" data-dw-msg role="alert"></p>
      <div class="sp-dw-a"><button type="submit" class="btn btn-primary">${t('Save')}</button><button type="button" class="btn" data-dw-close>${t('Cancel')}</button></div></form>`;
    const f = dlg.querySelector('form'), close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
    dlg.addEventListener('click', e => { if (e.target.closest('[data-dw-close]') || e.target === dlg) close(); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); const msg = dlg.querySelector('[data-dw-msg]'), body = {};
      for (const el of f.querySelectorAll('input[name]')) body[el.name] = el.name === 'qty' ? Number(el.value) : el.value.trim();
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; msg.textContent = '';
      try { const r = await api('/supplier/orders/' + o.id, { method: 'PUT', body: { field: 'details', value: body } }); Object.assign(o, r.order); close(); redrawOrder(o.id); flashSaved(o.id, 'cost'); }
      catch (ex) { msg.textContent = t(ex.message); btn.disabled = false; }
    });
    document.body.append(dlg); dlg.showModal(); f.itemTitle.focus();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest?.('[data-accept]'); if (a) { e.preventDefault(); e.stopPropagation(); a.disabled = true; acceptOrders([Number(a.dataset.accept)]); return; }
    const all = e.target.closest?.('[data-accept-all]'); if (all) { all.disabled = true; acceptOrders(S.queue.orders.filter(o => o.status === 'pending').map(o => o.id)); return; }
    const ed = e.target.closest?.('[data-edit-details]'); if (ed) { const o = S.queue?.orders.find(x => x.id === Number(ed.dataset.editDetails)); if (o) detailsWindow(o); }
  }, true);
  function exportOrders() {
    const X = window.DLExcelExport; if (!X) return;
    const list = visibleOrders(), stateL = o => t(o.status === 'cancelled' ? 'Cancelled' : o.cancelRequested ? 'Cancel requested' : SHIP_OPTS.find(x => x[0] === shipState(o))[1]);
    const rows = list.map(o => [o.date, o.ref, o.client, o.shop, o.product, o.qty, o.country, stateL(o), o.cells.cost === '' ? '' : Number(o.cells.cost), o.cells.itemCosts, o.cells.tracking, o.cells.courier, o.cells.domestic, o.cells.cancelFee === '' ? '' : Number(o.cells.cancelFee)]);
    const head = ['Date', 'Order', 'Client', 'Shop', 'Product / variation', 'Qty', 'Ship to', 'Shipping status', 'Total cost (USD)', 'Cost per product (USD)', 'Tracking number', 'Courier', 'Domestic express tracking', 'Cancellation fee (USD)'].map(t);
    X.download(X.table({ title: 'Direct Line · ' + t('Orders'), subtitle: t('Money is only your part.') + ' ' + fmtTime(Math.floor(Date.now() / 1000)) + ' ' + t('(China time)'), sheetName: t('Orders'), head, rows, money: [8, 13], widths: [12, 16, 18, 16, 40, 6, 16, 14, 14, 18, 22, 14, 22, 14] }), `direct-line-orders-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  // ---------- one order: drawer with photos, links, address, notes and the same gold boxes ----------
  const addressText = o => [o.buyer, o.address].filter(Boolean).join('\n');
  async function copyText(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch (e) { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); try { document.execCommand('copy'); } catch (x) { /* nothing */ } a.remove(); }
    if (btn) { const was = btn.textContent; btn.textContent = t('Copied'); setTimeout(() => { btn.textContent = was; }, 1400); }
  }
  function drawerHTML(o) {
    const big = o.photos[S.photo || 0] || o.photos[0], f = (label, box) => `<label class="sp-f"><span>${label}</span>${box}</label>`, cx = o.status === 'cancelled';
    const paidL = { paid: 'Paid', not_paid: 'Not paid', no_bill: 'No bill yet' }[o.clientPaid];
    return `<div class="sp-dhead"><div><h2>${esc(o.ref)}</h2><p class="muted">${esc(o.client)}${o.shop ? ' · ' + esc(o.shop) : ''} · ${esc(fmtDay(o.createdAt))} · ${t('Ship to')} ${esc(o.country)}</p></div>
        <button type="button" class="icon-btn" data-close aria-label="${esc(t('Close'))}">✕</button></div>
      <div class="sp-dbody">
        ${o.cancelRequested ? cancelBoxHTML(o) : ''}
        <section class="card sp-card"><span class="sp-eyebrow">${t('Product')}</span>
          <div class="sp-dprod"><div class="sp-gallery">${big ? `<a href="${esc(big.url)}" target="_blank" rel="noopener"><img class="sp-big" src="${esc(big.url)}" alt=""></a>` : `<div class="sp-big none">${t('No photos')}</div>`}
            ${o.photos.length > 1 ? `<div class="sp-thumbs">${o.photos.map((p, i) => `<button type="button" data-photo="${i}" aria-pressed="${(S.photo || 0) === i}"><img src="${esc(p.thumb)}" alt="">${p.label ? `<span>${esc(p.label)}</span>` : ''}</button>`).join('')}</div>` : ''}
            ${o.photos.length ? `<a class="btn btn-sm" href="/api/portal/supplier/orders/${o.id}/photos.zip">${t('Download all photos (zip)')}</a>` : ''}</div>
            <dl class="sp-kv"><dt>${t('Product')}</dt><dd>${esc(prodText(o.product) || '—')}</dd><dt>${t('Qty')}</dt><dd>${o.qty}</dd>
              ${o.links.map((l, i) => `<dt>${o.links.length > 1 ? t('Product') + ' ' + (i + 1) : t('Product link')}</dt><dd class="sp-link"><span>${esc(l)}</span><button type="button" class="btn btn-sm" data-copy="${esc(l)}">${t('Copy link')}</button><a class="btn btn-sm" href="${esc(l)}" target="_blank" rel="noopener noreferrer">${t('Open')}</a></dd>`).join('')}
              <dt>${t('Client paid')}</dt><dd>${t(paidL)}</dd></dl></div></section>
        <section class="card sp-card"><span class="sp-eyebrow">${t('Ship to')}</span>
          <dl class="sp-kv"><dt>${t('Customer')}</dt><dd>${esc(o.buyer || '—')}</dd><dt>${t('Delivery address & phone')}</dt><dd class="pre">${esc(o.address || '—')}</dd><dt></dt><dd><button type="button" class="btn btn-sm" data-edit-details="${o.id}">${t('Edit details')}</button></dd>
            ${o.taxNumber ? `<dt>${t('Tax number')}</dt><dd>${esc(o.taxNumber)}</dd>` : ''}</dl>
          <button type="button" class="btn btn-sm" data-copy-address="${o.id}">${t('Copy address')}</button></section>
        ${o.notes || o.giftMessage ? `<section class="card sp-card">${o.notes ? `<span class="sp-eyebrow">${t('Notes from Direct Line')}</span><p class="sp-note-box">${esc(o.notes)}</p>` : ''}${o.giftMessage ? `<span class="sp-eyebrow">${t('Gift message')}</span><p class="sp-note-box">${esc(o.giftMessage)}</p>` : ''}</section>` : ''}
        <section class="card sp-card"><span class="sp-eyebrow">${t('Your part')}</span>
          <div class="sp-fgrid">${f(t('Total cost (USD)'), cellBox(o, 'cost') + errLine(o))}${cx ? f(t('Cancellation fee (USD)'), cellBox(o, 'cancelFee')) : o.cancelRequested ? '' : f(t('Shipping status'), cellBox(o, 'ship'))}
            ${f(t('Cost per product (USD)'), cellBox(o, 'itemCosts'))}${f(t('Tracking number'), cellBox(o, 'tracking') + warnLine(o))}
            ${cx ? '' : f(t('Courier'), cellBox(o, 'courier')) + f(t('Delayed? + reason'), cellBox(o, 'delayed'))}${f(t('Domestic express tracking'), cellBox(o, 'domestic'))}</div></section>
      </div>
      <div class="sp-dfoot">${savedLine(o)}<span class="sp-dbtns"><button type="button" class="btn" data-close>${S.returnTo ? '← ' + t('Back') : t('Close')}</button>${S.float ? '' : `<button type="button" class="btn btn-dark" data-next>${t('Next order')} ${ICON.next}</button>`}</span></div>`;
  }
  function drawerFill() {
    const d = $('#sp-drawer'), o = S.queue?.orders.find(x => x.id === S.drawer); if (!d || !o) return;
    const active = document.activeElement, keep = d.contains(active) && active.dataset?.f ? active.dataset.f : null, val = keep ? active.value : null, y = $('.sp-dbody', d)?.scrollTop || 0;
    d.innerHTML = drawerHTML(o); $('.sp-dbody', d).scrollTop = y;
    if (keep) { const el = d.querySelector(`[data-f="${keep}"]`); if (el) { if (el.value !== val) el.value = val; el.focus(); } }
  }
  // Floating window (Erwin, 6 Dec 2026): every order opens as a window over the page (a sheet from the bottom on phones).
  // One opened from another page (an alert, a reminder) stays on that page (float = true: no Next order); closing it leaves
  // the page as it was.
  function openDrawer(id, float = false) {
    S.drawer = id; S.photo = 0; S.float = float;
    // The phone's Back button closes the window instead of leaving the page (update-tester, 6 Dec 2026).
    if (!S.hist) { history.pushState({ spPanel: 1 }, ''); S.hist = true; }
    let d = $('#sp-drawer');
    if (!d) { document.body.insertAdjacentHTML('beforeend', '<div class="sp-scrim" data-close></div><aside id="sp-drawer" class="sp-drawer" role="dialog" aria-modal="true"></aside>'); d = $('#sp-drawer'); }
    d.classList.add('sp-floating'); $('.sp-scrim')?.classList.add('sp-float');
    drawerFill(); document.body.classList.add('sp-noscroll'); $('[data-close]', d)?.focus();
  }
  // Back to where you were (Erwin, 6 Dec 2026): an order opened from another page (an alert, a reminder) closes back to
  // that page at the same place, not to the Orders list.
  function backHere() { if (S.page !== 'orders') S.returnTo = { hash: location.hash || '#' + S.page, y: window.scrollY }; }
  function closeDrawer() {
    S.drawer = null; S.cxlNo = null; S.float = false; $('#sp-drawer')?.remove(); $('.sp-scrim')?.remove(); document.body.classList.remove('sp-noscroll');
    const r = S.returnTo; S.returnTo = null;
    // Take away the history step the window added (not when the page has moved on, or is about to: never undo a navigation).
    if (S.hist) { S.hist = false; if (r && r.hash !== location.hash) history.replaceState(null, ''); else setTimeout(() => { if (!S.hist && history.state?.spPanel) history.back(); }, 0); }
    if (r && r.hash !== location.hash) { S.restoreY = r.y; location.hash = r.hash; }
  }
  function nextOrder() { const list = visibleOrders(), i = list.findIndex(o => o.id === S.drawer); if (list[i + 1]) { S.drawer = list[i + 1].id; S.photo = 0; drawerFill(); } else closeDrawer(); }
  // ---------- alerts: badge on the bell, a short message, an optional sound, and a notification on this computer / phone ----------
  // Device notifications (16 Nov 2026, Erwin: no email, "just send a notification on their pc or phone when they use the
  // portal"). While the portal is open (also in a background tab), it checks every minute; when something new waits (new
  // orders, cancel requests, quotes, price requests, receipts sent back) the computer or phone shows a notification. No push
  // service: Google's push servers are blocked in China, so nothing arrives when the portal is closed.
  Object.assign(ZH, {
    'Notifications on this device': '在此设备上通知', 'Notifications are on for this device.': '此设备已开启通知。',
    'Notifications are blocked in this browser. Allow them in the browser settings (the lock icon next to the address).': '浏览器已阻止通知。请在设置中允许（地址栏旁的锁形图标）。',
    'This browser can’t show notifications. On iPhone: Share, Add to Home Screen, then open the portal from the Home Screen.': '此浏览器无法显示通知。iPhone：“分享”→“添加到主屏幕”，再从主屏幕打开。',
    'Get a notification on this computer or phone when a new order, cancel request, quote or price request comes in (while the portal is open).': '有新订单、取消申请、询价或降价请求时，此设备会收到通知（平台需打开）。',
    'Turn on': '开启', 'Not now': '以后再说',
    'quote to answer': '个询价待回复', 'quotes to answer': '个询价待回复',
    'New order': '新订单', 'Cancel request': '取消申请', 'Quote': '询价', 'Price request': '降价请求', 'Receipt sent back': '收据被退回', 'Nothing new.': '没有新内容。',
    'price request': '个降价请求', 'price requests': '个降价请求', 'receipt sent back': '张收据被退回', 'receipts sent back': '张收据被退回',
  });
  let soundOn = false;
  try { soundOn = localStorage.getItem('dl_supplier_sound') === '1'; } catch (e) { /* private mode */ }
  const canNotify = 'Notification' in window;
  const notifyWanted = () => { try { return localStorage.getItem('dl_supplier_notify') === '1'; } catch (e) { return false; } };
  const notifyOn = () => canNotify && Notification.permission === 'granted' && notifyWanted();
  let swReg = null;
  async function registerWorker() {
    if (swReg || !('serviceWorker' in navigator)) return swReg;
    try { swReg = await navigator.serviceWorker.register('/supplier/sw.js', { scope: '/supplier/' }); await navigator.serviceWorker.ready; } catch (e) { swReg = null; }
    return swReg;
  }
  // A click on the notification (handled in sw.js) brings the portal forward and opens the page it is about.
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.hash) location.hash = e.data.hash; });
  async function deviceNotify(body, hash) {
    if (!notifyOn()) return;
    const opts = { body, tag: 'dl-supplier', renotify: true, data: { hash } };
    try {
      const reg = await registerWorker();
      if (reg) { await reg.showNotification('Direct Line', opts); return; }
      const n = new Notification('Direct Line', opts); n.onclick = () => { window.focus(); location.hash = hash; n.close(); };
    } catch (e) { /* the phone's browser can't: the bell and the message still show it */ }
  }
  async function setNotify(on) {
    if (!on) { try { localStorage.setItem('dl_supplier_notify', '0'); } catch (e) { /* private mode */ } return; }
    if (!canNotify) { toast(t('This browser can’t show notifications. On iPhone: Share, Add to Home Screen, then open the portal from the Home Screen.')); return; }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') { toast(t('Notifications are blocked in this browser. Allow them in the browser settings (the lock icon next to the address).')); return; }
    try { localStorage.setItem('dl_supplier_notify', '1'); } catch (e) { /* private mode */ }
    await registerWorker(); toast(t('Notifications are on for this device.')); deviceNotify(t('Notifications are on for this device.'), 'orders');
  }
  function beep() {
    if (!soundOn) return;
    try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.2, a.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.4); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.45); } catch (e) { /* no sound */ }
  }
  function toast(text) {
    $('.sp-toast')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="sp-toast" role="status">${esc(text)}</div>`);
    setTimeout(() => $('.sp-toast')?.remove(), 4000);
  }
  const newCountText = n => `${n} ${t(n === 1 ? 'new order' : 'new orders')}`;
  // What became new since the last check, e.g. "2 new orders · 1 cancel request", and the page to open for it.
  const KINDS = [['newOrders', 'new order', 'new orders', 'orders'], ['cancelRequests', 'cancel request', 'cancel requests', 'orders'], ['quotes', 'quote to answer', 'quotes to answer', 'quotes'], ['requests', 'price request', 'price requests', 'requests'], ['receiptsSentBack', 'receipt sent back', 'receipts sent back', 'receipts'], ['reminders', 'reminder', 'reminders', '']];
  function whatIsNew(before, now) {
    const parts = [], pages = [];
    for (const [k, one, many, page] of KINDS) { const d = Number(now[k] || 0) - Number(before[k] || 0); if (d > 0) { parts.push(`${d} ${t(d === 1 ? one : many)}`); pages.push(page); } }
    return { text: parts.join(' · '), page: pages[0] || 'orders' };
  }
  // The bell lists what waits (17 Nov 2026): each new order, cancel request, quote, price request and receipt sent back; a
  // click opens it. The badge counts all of them.
  const KIND_LABEL = { order: 'New order', cancel: 'Cancel request', quote: 'Quote', request: 'Price request', receipt: 'Receipt sent back', reminder: 'Reminder from Direct Line' };
  const bellCount = A => ['newOrders', 'cancelRequests', 'quotes', 'requests', 'receiptsSentBack', 'reminders'].reduce((n, k) => n + Number(A?.[k] || 0), 0);
  function bellItem(x) {
    const line = [x.ref, x.title].filter(Boolean).join(' · ') || '—';
    return `<button type="button" class="sp-bitem k-${esc(x.kind)}" data-bell-go="${esc(x.kind)}:${x.id}"><small>${t(KIND_LABEL[x.kind] || '')}</small><span dir="auto">${esc(line)}</span></button>`;
  }
  function bellHTML() {
    const n = bellCount(S.alerts), newN = S.alerts?.newOrders || 0, items = [...(S.reminders?.open || []).map(r => ({ kind: 'reminder', id: r.id, ref: '', title: r.text })), ...(S.alerts?.items || [])];
    return `<details class="sp-bell"><summary class="icon-btn" aria-label="${esc(n ? `${n} · ${t('Notifications on this device')}` : t('Nothing new.'))}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>${n ? `<b class="sp-badge">${n}</b>` : ''}</summary>
      <div class="sp-menu sp-bellmenu"><p class="sp-menu-h">${newN ? esc(newCountText(newN)) : t(items.length ? 'No new orders.' : 'Nothing new.')}</p>
        ${items.length ? `<div class="sp-blist">${items.map(bellItem).join('')}</div>` : ''}${newN ? `<button type="button" data-see-new>${t('See new orders')}</button>` : ''}
        <label class="sp-check"><input type="checkbox" data-notify${notifyOn() ? ' checked' : ''}> <span>${t('Notifications on this device')}</span></label>
        <label class="sp-check"><input type="checkbox" data-sound${soundOn ? ' checked' : ''}> <span>${t('Sound for new orders')}</span></label></div></details>`;
  }
  // Shown on Orders until the supplier turns notifications on or says not now (per browser).
  function notifyBannerHTML() {
    let dismissed = false; try { dismissed = localStorage.getItem('dl_supplier_notify_ask') === 'no'; } catch (e) { /* private mode */ }
    if (S.view || !canNotify || dismissed || notifyOn() || Notification.permission === 'denied') return '';
    return `<div class="sp-notify" role="region" aria-label="${esc(t('Notifications on this device'))}"><p>${t('Get a notification on this computer or phone when a new order, cancel request, quote or price request comes in (while the portal is open).')}</p>
      <div class="sp-btnrow"><button type="button" class="btn btn-primary btn-sm" data-notify-on>${t('Turn on')}</button><button type="button" class="btn btn-sm" data-notify-later>${t('Not now')}</button></div></div>`;
  }
  async function pollAlerts(first = false) {
    try {
      const a = await api('/supplier/alerts'), before = S.alerts;
      S.alerts = a; if (S.seenAt == null) S.seenAt = a.seenAt;
      if (first || a.reminders !== (before?.reminders ?? -1) || (S.reminders?.open?.length || 0) !== a.reminders) await loadReminders();
      const bell = $('.sp-bell'); if (bell && !bell.open) bell.outerHTML = bellHTML();
      const nav = $('.sp-nav'); if (nav) nav.innerHTML = navItems('sp-tab'); const bot = $('.sp-bottom'); if (bot) bot.innerHTML = navItems('');
      if (first && a.newOrders) toast(newCountText(a.newOrders));
      if (!first && before) {
        const fresh = whatIsNew(before, a);
        if (fresh.text) {
          toast(fresh.text); beep();
          if (document.hidden || !document.hasFocus()) deviceNotify(fresh.text, fresh.page);
        }
        if (a.newOrders > (before.newOrders || 0) && S.page === 'orders' && !document.activeElement?.dataset?.f) { const d = await api('/supplier/orders'); S.queue = d; render(); }
      }
    } catch (e) { /* try again next minute */ }
  }
  // A click on a line in the bell: open that order, or the page for quotes, price requests or receipts.
  function bellGo(v) {
    const [kind, idText] = v.split(':'), id = Number(idText), page = { quote: 'quotes', receipt: 'receipts' }[kind] || (kind === 'request' ? 'requests' : 'orders');
    $('.sp-bell')?.removeAttribute('open');
    if (kind === 'reminder') { window.scrollTo({ top: 0, behavior: 'smooth' }); $('.sp-rems')?.classList.add('flash'); setTimeout(() => $('.sp-rems')?.classList.remove('flash'), 1200); return; }
    const isOrder = kind === 'order' || kind === 'cancel';
    if (isOrder && location.hash !== '#orders') {
      (async () => { try { if (!S.queue) S.queue = await api('/supplier/orders'); } catch (e) { /* open it on Orders instead */ }
        if (S.queue?.orders.some(o => o.id === id)) openDrawer(id, true); else { S.openAfter = id; backHere(); location.hash = 'orders'; } })();
      return;
    }
    if (kind === 'cancel' && S.queue?.orders.some(o => o.id === id && o.cancelRequested)) { S.tab = 'cxreq'; S.pinned.clear(); if (location.hash === '#orders' && S.page === 'orders') rerenderOrders(); }
    if (isOrder) { S.openAfter = id; if (location.hash !== '#orders') { backHere(); location.hash = 'orders'; return; } if (S.queue?.orders.some(o => o.id === id)) { S.openAfter = null; openDrawer(id); } else load(); return; }
    if (location.hash !== '#' + page) location.hash = page;
  }
  async function seeNew() {
    S.page = 'orders'; S.tab = 'new';
    if (location.hash !== '#orders') location.hash = 'orders'; else render();
    if (S.view) return;
    try { await api('/supplier/alerts/seen', { method: 'POST' }); S.alerts = { ...(S.alerts || {}), newOrders: 0 }; } catch (e) { /* later */ }
    const bell = $('.sp-bell'); if (bell) bell.outerHTML = bellHTML();
  }
  if (notifyOn()) registerWorker();
  setInterval(() => { if (S.me) pollAlerts(); }, 60000);
  // ---------- receipts (16 Nov 2026): the supplier makes the receipt for a payment, Direct Line approves, the client gets it ----------
  // The supplier sees only its own part; the PDF with the client's amounts is made when Direct Line approves it.
  Object.assign(ZH, {
    'Receipts': '收据', 'To make': '待开收据', 'Sent to the client': '已发给客户',
    'Make the receipt for a client payment. Direct Line checks it and sends it to the client.': '为客户的付款开收据。Direct Line 核对后发给客户。',
    'Paid on': '付款日期', 'Paid for your part': '您的部分已付', 'Orders it paid': '这笔付款包含的订单',
    'Note on the receipt': '收据备注', 'optional, e.g. bank reference': '选填，例如银行流水号', 'Send to Direct Line': '提交给 Direct Line', 'Send to the client': '发给客户', 'Waiting for the client’s billing details': '等待客户填写账单信息', 'Send now': '立即发送', 'The client has no billing details for receipts yet. Ask them to fill them in on their Payments page (or log in as the client and add them).': '客户还没填收据的账单信息。请客户在“付款”页面填写（或以客户身份登录后填写）。',
    'Sent back by Direct Line': 'Direct Line 退回', 'Fix it and send it again.': '请修改后重新提交。', 'Send again': '重新提交',
    'Waiting for Direct Line since': '等待 Direct Line 确认，提交于', 'Sent to the client on': '已于此日期发给客户：', 'Receipt': '收据',
    'Nothing to make.': '没有需要开的收据。', 'Earlier payments that already have a receipt from Direct Line': '之前的付款，Direct Line 已经开过收据', 'Payment towards the balance': '付款计入余额', 'by': '提交人',
  });
  ICON.receipt = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>';
  S.receipts = null; S.rcTab = 'make';
  const rcOrders = r => (r.orders.length ? `<ul class="sp-rclist">${r.orders.map(o => `<li><b>${esc(o.ref)}</b><span>${esc(o.item || '')}${o.cancelled ? ` · ${t('Cancelled')}` : ''}</span><span class="num">${money(o.cost)}</span></li>`).join('')}</ul>`
    : `<p class="muted">${t('Payment towards the balance')}</p>`);
  function receiptCard(r) {
    const head = `<div class="sp-rctop"><div><small class="muted">${esc(r.client)} · ${t('Paid on')} ${esc(fmtDay(r.paidAt))}</small><h3>${t('Paid for your part')} <b>${money(r.yourPart)}</b></h3></div>${r.number ? `<span class="sp-tag">${esc(r.number)}</span>` : ''}</div>
      <p class="sp-rcsub">${t('Orders it paid')} (${r.orders.length})</p>${rcOrders(r)}`;
    if (r.status === 'submitted') return `<article class="card sp-rcard" data-rc="${r.paymentId}">${head}<p class="sp-wait">${t('Waiting for Direct Line since')} ${esc(fmtDay(r.submittedAt))}${r.submittedBy ? ` · ${t('by')} ${esc(r.submittedBy)}` : ''}</p>${r.note ? `<p class="muted">${t('Note')}: ${esc(r.note)}</p>` : ''}${!r.billingReady ? `<p class="muted" data-rc-nobill>${t('Waiting for the client’s billing details')}</p>` : S.view ? `<form class="sp-rcform" data-receipt="${r.paymentId}" novalidate>${formErr('rc' + r.paymentId)}<div><button type="submit" class="btn btn-primary" data-rc-send-now>${ICON.receipt} ${t('Send now')}</button></div></form>` : ''}</article>`;
    if (r.status === 'approved') return `<article class="card sp-rcard" data-rc="${r.paymentId}">${head}<p class="sp-done">✓ ${t('Sent to the client on')} ${esc(fmtDay(r.decidedAt))}</p></article>`;
    return `<article class="card sp-rcard" data-rc="${r.paymentId}">${head}
      ${r.status === 'rejected' ? `<div class="sp-back"><b>${t('Sent back by Direct Line')}:</b> ${esc(r.reason)}<br><span>${t('Fix it and send it again.')}</span></div>` : ''}
      <form class="sp-rcform" data-receipt="${r.paymentId}" novalidate><label class="field"><span>${t('Note on the receipt')} <small>${t('optional, e.g. bank reference')}</small></span><input name="note" maxlength="500" value="${esc(r.note || '')}"></label>
        ${formErr('rc' + r.paymentId)}<div><button type="submit" class="btn btn-primary">${ICON.receipt} ${t(S.view ? 'Send to the client' : r.status === 'rejected' ? 'Send again' : 'Send to Direct Line')}</button></div></form></article>`;
  }
  function receiptsHTML() {
    const R = S.receipts; if (!R) return S.error || `<p class="sp-empty">${t('Loading…')}</p>`;
    const list = S.rcTab === 'waiting' ? R.waiting : S.rcTab === 'sent' ? R.sent : R.toMake;
    return `<div class="sp-head"><div><h1>${t('Receipts')}</h1><p class="sp-intro">${t('Make the receipt for a client payment. Direct Line checks it and sends it to the client.')}</p></div></div>
      ${subTabs('rcTab', [['make', 'To make', R.toMake.length, true], ['waiting', 'Waiting for Direct Line', R.waiting.length], ['sent', 'Sent to the client', R.sent.length]])}
      <div class="sp-rlist">${list.length ? list.map(receiptCard).join('') : `<p class="sp-empty">${t(S.rcTab === 'make' ? 'Nothing to make.' : 'Nothing here yet.')}</p>`}</div>
      ${R.earlier ? `<p class="sp-intro" data-rc-earlier>${t('Earlier payments that already have a receipt from Direct Line')}: ${R.earlier}</p>` : ''}`;
  }
  async function sendReceipt(form) {
    const id = Number(form.dataset.receipt), b = $('[type=submit]', form);
    if (b.disabled) return; b.disabled = true; delete S.formErr['rc' + id];
    try { const res = await api('/supplier/receipts', { method: 'POST', body: { paymentId: id, note: form.note ? form.note.value : '' } }); S.receipts = res;
      // An admin's Send goes straight to the client (7 Dec 2026); if it can't yet, the reason shows and it waits.
      toast(res.sentNow ? t('Sent to the client') : res.warning ? t(res.warning) : t('Waiting for Direct Line')); pollAlerts(); }
    catch (e) { S.formErr['rc' + id] = e.message; }
    rerenderOrders();
  }
  // ---------- reminders from Direct Line (4 Dec 2026) and answers to cancel requests ----------
  // Admins send the supplier short reminders ("please update tracking for …"). They show as a banner on top of every page
  // and in the bell until the supplier presses Done. Cancel requests: the supplier accepts (with their cancellation fee)
  // or declines it with a reason (15 Dec 2026: the request closes and the client sees the reason).
  Object.assign(ZH, {
    'Reminder from Direct Line': 'Direct Line 提醒', 'Reminders from Direct Line': 'Direct Line 提醒', 'Done': '已完成', 'Orders:': '订单：', 'Reminder': '提醒',
    'reminder': '条提醒', 'reminders': '条提醒',
    'The client asked to cancel this order. Can you still cancel it?': '客户申请取消这个订单。您还能取消吗？',
    'Accept cancel': '同意取消', 'Can’t cancel': '无法取消', 'Why can’t it be cancelled?': '为什么无法取消？',
    'e.g. already bought, or already shipped': '例如：已经购买，或已经发货', 'Send to Direct Line': '提交给 Direct Line', 'Back': '返回',
    'Leave the fee empty if there is no fee.': '如果没有取消费，请留空。',
    'Please keep the cancellation fee as low as possible: only charge what you already paid and can’t get back. It helps our clients a lot.': '请尽量降低取消费：只收您已付且退不回的费用。这对客户帮助很大。',
    'Cancel this order? The client is told right away.': '确定取消这个订单吗？客户会马上收到通知。',
    'Order cancelled': '订单已取消', 'Sent to Direct Line': '已发送给 Direct Line',
    'You said it can’t be cancelled': '您已回复无法取消', 'Direct Line will decide and tell you.': 'Direct Line 会决定并通知您。', 'You can still accept the cancel below.': '您仍然可以在下方同意取消。',
    'This order has no open cancel request.': '这个订单没有待处理的取消申请。', 'Write why it can’t be cancelled.': '请写明无法取消的原因。',
    'Why this fee? (optional)': '为什么收取这笔费用？（可选）', 'e.g. already bought, the seller won’t refund': '例如：已经购买，卖家不退款',
    'Answer': '回复', 'Not answered': '未回复', 'Can’t cancel:': '无法取消：', 'Reason for the fee:': '取消费原因：',
    'Keep the reason under 300 characters.': '原因请少于 300 个字。',
    // 15 Dec 2026: "can't cancel" declines the request (it closes; the client sees the reason).
    'Decline the cancel': '拒绝取消申请', 'Already shipped': '已经发货', 'Already bought, the seller won’t take it back': '已经购买，卖家不接受退货',
    'Other reason': '其他原因', 'Write the reason': '请写明原因',
    'The order goes back to how it was before the request, and the client sees this reason.': '订单恢复到申请前的状态，客户会看到这个原因。',
    'Cancel request declined. The client is told.': '已拒绝取消申请，客户会收到通知。',
    'This order was already shipped. Only accept the cancel if you can still stop the parcel.': '订单已发货。还能拦截包裹时才同意取消。',
    'This order was already shipped. Cancel it anyway? The client is told right away.': '订单已发货，仍要取消吗？客户会马上收到通知。',
    'This request is still open. Close it to tell the client the cancel is declined.': '申请还没关闭。关闭后，客户会收到拒绝取消的通知。',
    'Close the request': '关闭申请', 'Close request': '关闭申请',
    'Close the request? The client is told the cancel is declined, with your reason.': '关闭申请？客户会收到拒绝取消的通知和您的原因。',
  });
  async function loadReminders() {
    try { S.reminders = await api('/supplier/reminders'); } catch (e) { /* next minute */ }
    const w = $('.sp-rems-wrap'); if (w) w.outerHTML = remindersHTML();
  }
  function reminderItem(r) {
    const orders = r.orders.length ? `<span class="sp-rem-orders">${t('Orders:')} ${r.orders.map(x => `<button type="button" class="sp-chip" data-rem-order="${esc(x)}" data-no-i18n>${esc(x)}</button>`).join('')}</span>` : '';
    return `<li class="sp-rem"><div class="sp-rem-t"><p dir="auto">${esc(r.text)}</p>${orders}<small>${esc(fmtTime(r.at))}</small></div>
      <button type="button" class="btn btn-sm" data-rem-done="${r.id}">${t('Done')}</button></li>`;
  }
  function remindersHTML() {
    const list = S.reminders?.open || [];
    if (!list.length) return '<div class="sp-rems-wrap"></div>';
    return `<div class="sp-rems-wrap"><section class="sp-rems" role="region" aria-label="${esc(t('Reminders from Direct Line'))}">
      <span class="sp-eyebrow">${t(list.length > 1 ? 'Reminders from Direct Line' : 'Reminder from Direct Line')}</span><ul>${list.map(reminderItem).join('')}</ul></section></div>`;
  }
  // The cancel box in the order panel. 15 Dec 2026 (Erwin): "can't cancel" declines the request with a reason: the request
  // closes, the order goes back to how it was and the client is told why. A shipped order leads with "Can't cancel".
  const PRESETS = ['Already shipped', 'Already bought, the seller won’t take it back'];
  function cancelBoxHTML(o) {
    const r = o.cancelReply, no = S.cxlNo === o.id, shipped = o.cancelFrom === 'shipped', pick = shipped ? PRESETS[0] : '';
    const declineBtn = `<button type="button" class="btn${shipped ? ' btn-primary' : ''}" data-cxl-open-no="${o.id}">${t('Can’t cancel')}</button>`;
    const acceptBtn = `<button type="button" class="btn${shipped || r ? '' : ' btn-primary'}" data-cxl-ok="${o.id}">${t('Accept cancel')}</button>`;
    return `<section class="card sp-card sp-cxl"><p class="sp-alert"><b>${t('Cancel requested')}</b><span>${t('The client asked to cancel this order. Can you still cancel it?')}</span></p>
      ${r && !no ? `<p class="sp-cxl-reply"><b>${t('You said it can’t be cancelled')}:</b> <span dir="auto">${esc(t(r.why))}</span> <small>${esc(fmtTime(r.at))}${r.by ? ' · ' + esc(r.by) : ''}</small><br><small>${t('This request is still open. Close it to tell the client the cancel is declined.')}</small></p>
        <p class="sp-err" data-cxl-msg role="alert"></p>
        <div class="sp-btnrow"><button type="button" class="btn btn-primary" data-cxl-close="${o.id}">${t('Close the request')}</button>${acceptBtn}</div>` : ''}
      ${no ? `<fieldset class="sp-f sp-cxl-why"><legend>${t('Why can’t it be cancelled?')}</legend>
          ${PRESETS.map(x => `<label class="sp-check"><input type="radio" name="cxlwhy" value="${esc(x)}"${x === pick ? ' checked' : ''}> <span>${t(x)}</span></label>`).join('')}
          <label class="sp-check"><input type="radio" name="cxlwhy" value=""${pick ? '' : ' checked'}> <span>${t('Other reason')}</span></label>
          <textarea data-cxl-why maxlength="300" rows="2" placeholder="${esc(t('Write the reason'))}"${pick ? ' hidden' : ''}></textarea></fieldset>
        <p class="muted sp-cxl-hint">${t('The order goes back to how it was before the request, and the client sees this reason.')}</p>
        <p class="sp-err" data-cxl-msg role="alert"></p>
        <div class="sp-btnrow"><button type="button" class="btn btn-primary" data-cxl-no="${o.id}">${t('Decline the cancel')}</button><button type="button" class="btn" data-cxl-back>${t('Back')}</button></div>`
      : r ? '' : `${shipped ? `<p class="sp-warn" data-cxl-shipped>${t('This order was already shipped. Only accept the cancel if you can still stop the parcel.')}</p>` : ''}
        <label class="sp-f sp-cxl-fee"><span>${t('Cancellation fee (USD)')}</span><span class="sp-money"><span>$</span><input data-cxl-fee inputmode="decimal" maxlength="7" value="${esc(o.cells.cancelFee || '')}" placeholder="0.00"></span></label>
        <p class="sp-cxl-low" data-cxl-low>${t('Please keep the cancellation fee as low as possible: only charge what you already paid and can’t get back. It helps our clients a lot.')}</p>
        <p class="muted sp-cxl-hint">${t('Leave the fee empty if there is no fee.')}</p>
        <label class="sp-f"><span>${t('Why this fee? (optional)')}</span><textarea data-cxl-feewhy maxlength="300" rows="2" placeholder="${esc(t('e.g. already bought, the seller won’t refund'))}"></textarea></label>
        <p class="sp-err" data-cxl-msg role="alert"></p>
        <div class="sp-btnrow">${shipped ? declineBtn + acceptBtn : acceptBtn + declineBtn}</div>`}</section>`;
  }
  async function cancelAnswer(id, value, btn) {
    const o = S.queue?.orders.find(x => x.id === id), msg = $('[data-cxl-msg]'); if (!o) return;
    btn.disabled = true; if (msg) msg.textContent = '';
    try { const r = await api('/supplier/orders/' + id, { method: 'PUT', body: { field: 'cancelAnswer', value } }); Object.assign(o, r.order); S.cxlNo = null; toast(t(value.accept ? 'Order cancelled' : 'Cancel request declined. The client is told.')); drawerFill(); rerenderOrders(); pollAlerts(); }
    catch (e) { btn.disabled = false; if (msg) msg.textContent = e.message; }
  }
  // Close every request answered before 15 Dec 2026 at once (Ada had 20 waiting), each with the reason she gave.
  async function closeAnswered(btn) {
    const list = (S.queue?.orders || []).filter(o => o.cancelRequested && o.cancelReply);
    if (!list.length || !confirm(`${t('Close the request? The client is told the cancel is declined, with your reason.')} (${list.length})`)) return;
    btn.disabled = true; let done = 0, err = '';
    for (const o of list) { try { const r = await api('/supplier/orders/' + o.id, { method: 'PUT', body: { field: 'cancelAnswer', value: { accept: false, reason: o.cancelReply.why } } }); Object.assign(o, r.order); done++; } catch (e) { err = e.message; } }
    toast(err ? `${done}/${list.length} · ${err}` : t('Cancel request declined. The client is told.') + ` (${done})`); rerenderOrders(); pollAlerts();
  }
  document.addEventListener('change', e => { if (e.target.name === 'cxlwhy') { const w = $('[data-cxl-why]'); if (w) { w.hidden = !!e.target.value; if (!e.target.value) w.focus(); } } });
  document.addEventListener('click', e => {
    const d = e.target.closest?.('[data-rem-done]');
    if (d) { d.disabled = true; api('/supplier/reminders/' + d.dataset.remDone + '/done', { method: 'POST', body: {} }).then(() => { S.reminders.open = S.reminders.open.filter(r => r.id !== Number(d.dataset.remDone)); if (S.alerts) S.alerts.reminders = S.reminders.open.length; const w = $('.sp-rems-wrap'); if (w) w.outerHTML = remindersHTML(); const b = $('.sp-bell'); if (b && !b.open) b.outerHTML = bellHTML(); }).catch(x => { d.disabled = false; toast(x.message); }); return; }
    const ro = e.target.closest?.('[data-rem-order]');
    if (ro) { const ref = ro.dataset.remOrder.toLowerCase(), o = S.queue?.orders.find(x => x.ref.replace(/^#/, '').toLowerCase() === ref); if (o) openDrawer(o.id, S.page !== 'orders'); else { S.page = 'orders'; S.q = ro.dataset.remOrder; S.tab = 'all'; if (location.hash !== '#orders') location.hash = 'orders'; else render(); } return; }
    const ok = e.target.closest?.('[data-cxl-ok]');
    if (ok) { const sh = S.queue?.orders.find(x => x.id === Number(ok.dataset.cxlOk))?.cancelFrom === 'shipped'; if (!confirm(t(sh ? 'This order was already shipped. Cancel it anyway? The client is told right away.' : 'Cancel this order? The client is told right away.'))) return; cancelAnswer(Number(ok.dataset.cxlOk), { accept: true, fee: ($('[data-cxl-fee]')?.value || '').trim(), feeReason: ($('[data-cxl-feewhy]')?.value || '').trim() }, ok); return; }
    const on = e.target.closest?.('[data-cxl-open-no]'); if (on) { S.cxlNo = Number(on.dataset.cxlOpenNo); drawerFill(); $('[data-cxl-why]')?.focus(); return; }
    if (e.target.closest?.('[data-cxl-back]')) { S.cxlNo = null; drawerFill(); return; }
    const no = e.target.closest?.('[data-cxl-no]'); if (no) { cancelAnswer(Number(no.dataset.cxlNo), { accept: false, reason: $('[name=cxlwhy]:checked')?.value || ($('[data-cxl-why]')?.value || '').trim() }, no); return; }
    // An answer from before 15 Dec 2026 left the request open: close it with the reason already given.
    const ca = e.target.closest?.('[data-cxl-close-all]'); if (ca) { closeAnswered(ca); return; }
    const cl = e.target.closest?.('[data-cxl-close]');
    if (cl) { const o = S.queue?.orders.find(x => x.id === Number(cl.dataset.cxlClose)); if (!o?.cancelReply || !confirm(t('Close the request? The client is told the cancel is declined, with your reason.'))) return; cancelAnswer(o.id, { accept: false, reason: o.cancelReply.why }, cl); return; }
  });

  // ---------- phase 3: product quotes and price requests ----------
  Object.assign(ZH, {
    // Wait for the item to measure (6 Dec 2026).
    'Back': '返回', 'Wait for the item': '等待商品到货', 'Need the item in the warehouse to measure and weigh it first. The client is not billed for this order until you give the final cost.': '商品需先到仓库测量称重。您给出最终成本前，此订单不会向客户收费。',
    'Expected date (optional)': '预计日期（可选）', 'Waiting for the item': '等待商品到货', 'Expected': '预计', 'Saved. The order waits for the item.': '已保存。订单等待商品到货。',
    'Give the final cost once the item is measured and weighed.': '商品测量和称重后，请填写最终成本。',
    'Quotes': '询价', 'Price requests': '降价请求', 'Product quotes': '商品询价',
    'Clients ask Direct Line what a new product would cost. Answer with your price; Direct Line passes it on.': '客户询问新商品的价格。请填写您的价格，由 Direct Line 转告。',
    'A client asks for a lower cost. Accept with a new cost, or keep the price and say why.': '客户请求降价。接受并填写新成本，或保持价格并说明原因。',
    'To answer': '待回复', 'Answered': '已回复', 'Waiting for Direct Line': '等待 Direct Line 确认',
    'Price per item (USD)': '单价（美元）', 'product only': '只含商品', 'Shipping per order (USD)': '每单运费（美元）', 'one parcel': '一个包裹',
    'Available?': '有货吗？', 'Yes': '有货', 'No': '没货', 'Note': '备注', 'optional, Direct Line passes it on': '选填，Direct Line 会转告', 'Why not available?': '为什么没货？',
    'Several prices? One per line, e.g. Small: 3.20': '多个价格？每行一个，例如 Small: 3.20', 'Send answer': '提交回复', 'Change answer': '修改回复', 'Sent': '已提交',
    'Expected per month': '每月预计', 'Competitor price': '客户售价', 'Product link': '商品链接', 'Not available': '没货', 'Quoted': '已报价',
    'Nothing to answer.': '没有需要回复的。', 'Nothing here yet.': '这里还没有内容。',
    'Order': '订单', 'Product': '商品', 'Asked': '请求日期', 'Cost now': '现在的成本', 'Price now': '现在的单价',
    'Accept with a new cost': '接受并填写新成本', 'The new cost is billed to the client right away (a higher cost waits for Direct Line).': '新成本会立即向客户收费（更高的需 Direct Line 确认）。',
    'Keep the price': '保持价格', 'Say why. Direct Line sends your reason to the client.': '请说明原因。Direct Line 会把原因转告客户。',
    'New total cost (USD)': '新总成本（美元）', 'New price per item (USD)': '新单价（美元）', 'Reason': '原因', 'e.g. the factory price went up': '例如：工厂涨价了',
    'You offered': '您报的价格', 'Direct Line is checking it.': 'Direct Line 正在确认。', 'New cost': '新成本', 'Cost kept': '成本不变', 'Order cancelled': '订单已取消',
    'Type the price per item (USD).': '请填写单价（美元）。', 'Price not clear: write one price, or Name: price on each line.': '价格不清楚：请写一个价格，或每行写 名称: 价格。',
    'Type the shipping per order in US dollars, e.g. 4.50.': '请填写美元每单运费，例如 4.50。', 'Say why it is not available.': '请说明为什么没货。',
    'Say why the cost can’t be lower.': '请说明为什么成本不能降低。', 'This request is already answered.': '这个请求已经回复了。',
    'Type the new total cost in US dollars, e.g. 17.90.': '请填写美元新总成本，例如 17.90。', 'That is the same price. To keep it, choose Keep the price and say why.': '价格相同。要保持价格，请选「保持价格」并说明原因。',
  });
  const linkOut = l => (l ? `<a class="sp-plink" href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}</a> <button type="button" class="btn btn-sm" data-copy="${esc(l)}">${t('Copy link')}</button>` : '');
  const pic = src => (src ? `<img class="sp-rpic" src="${esc(src)}" alt="" loading="lazy">` : '<span class="sp-rpic none"></span>');
  const subTabs = (key, list) => `<div class="sp-chips">${list.map(([k, l, n, red]) => `<button type="button" class="sp-chip" data-${key}="${k}" aria-pressed="${S[key] === k}">${t(l)} ${red && n ? `<b class="sp-badge">${n}</b>` : `<span>${n}</span>`}</button>`).join('')}</div>`;
  const formErr = k => (S.formErr[k] ? `<p class="sp-warn">${esc(t(S.formErr[k]))}</p>` : '');

  // Quotes
  function quoteForm(p) {
    const a = p.answer, avail = S.qAvail[p.id] ?? a.available;
    return `<form class="sp-qform" data-quote="${p.id}" novalidate>
      <div class="sp-qgrid ${avail ? '' : 'na'}">
        ${avail ? `<label class="sp-f"><span>${t('Price per item (USD)')} <small>${t('product only')}</small></span><textarea name="price" rows="${a.price.includes('\n') ? 3 : 1}" placeholder="0.00">${esc(a.price)}</textarea><small class="muted">${t('Several prices? One per line, e.g. Small: 3.20')}</small></label>
        <label class="sp-f"><span>${t('Shipping per order (USD)')} <small>${t('one parcel')}</small></span><span class="sp-money"><span>$</span><input name="shipping" inputmode="decimal" value="${esc(a.shipping)}" placeholder="0.00"></span></label>` : ''}
        <div class="sp-f"><span>${t('Available?')}</span><div class="sp-seg" role="group"><button type="button" data-avail="${p.id}:1" aria-pressed="${!!avail}">${t('Yes')}</button><button type="button" data-avail="${p.id}:0" aria-pressed="${!avail}">${t('No')}</button></div></div>
      </div>
      <label class="sp-f"><span>${avail ? t('Note') + ` <small>${t('optional, Direct Line passes it on')}</small>` : t('Why not available?')}</span><input name="note" value="${esc(a.note === 'Not available from the supplier.' ? '' : a.note)}" placeholder="${esc(avail ? 'e.g. ships in 3 days' : '')}"></label>
      ${formErr('q' + p.id)}<div><button type="submit" class="btn btn-primary">✓ ${t('Send answer')}</button></div></form>`;
  }
  function quoteCard(p, answered) {
    const a = p.answer, editing = !answered || S.qEdit.has(p.id);
    return `<article class="card sp-rcard" data-qcard="${p.id}"><div class="sp-rtop">${pic(p.photos[0])}<div class="sp-rinfo">
        <small class="muted">${esc(p.ref)} · ${esc(fmtDay(p.createdAt))} · ${esc(p.client)}</small><h3>${esc(p.name)}</h3>${p.variant ? `<p class="muted">${esc(p.variant)}</p>` : ''}
        <dl class="sp-rkv">${p.expected != null ? `<div><dt>${t('Expected per month')}</dt><dd>${p.expected}</dd></div>` : ''}${p.competitor ? `<div><dt>${t('Competitor price')}</dt><dd>${esc(p.competitor)}</dd></div>` : ''}<div class="wide"><dt>${t('Product link')}</dt><dd>${linkOut(p.link)}</dd></div></dl>
        ${p.photos.length > 1 ? `<div class="sp-rthumbs">${p.photos.slice(1).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join('')}</div>` : ''}</div></div>
      ${answered && !editing ? `<div class="sp-rans"><span class="sp-pill ${p.status === 'approved' ? 'shipped' : 'red'}">${t(p.status === 'approved' ? 'Quoted' : 'Not available')}</span>
          ${p.status === 'approved' ? `<span><small>${t('Price per item (USD)')}</small><b class="pre">${esc(usd2(a.price))}</b></span>${a.shipping ? `<span><small>${t('Shipping per order (USD)')}</small><b>${esc(usd2(a.shipping))}</b></span>` : ''}` : ''}
          ${a.note ? `<span><small>${t('Note')}</small><b>${esc(a.note)}</b></span>` : ''}<button type="button" class="btn btn-sm" data-qedit="${p.id}">${t('Change answer')}</button></div>` : quoteForm(p)}</article>`;
  }
  function quotesHTML() {
    const Q = S.quotes; if (!Q) return S.error || `<p class="sp-empty">${t('Loading…')}</p>`;
    const list = S.qtab === 'answered' ? Q.answered : Q.toAnswer;
    return `<div class="sp-head"><div><h1>${t('Product quotes')}</h1><p class="sp-intro">${t('Clients ask Direct Line what a new product would cost. Answer with your price; Direct Line passes it on.')}</p></div></div>
      ${subTabs('qtab', [['answer', 'To answer', Q.toAnswer.length, true], ['answered', 'Answered', Q.answered.length]])}
      <div class="sp-rlist">${list.length ? list.map(p => quoteCard(p, S.qtab === 'answered')).join('') : `<p class="sp-empty">${t(S.qtab === 'answered' ? 'Nothing here yet.' : 'Nothing to answer.')}</p>`}</div>`;
  }

  // Price requests
  const usd2 = v => { const s = String(v).trim().replace(/^\$\s*/, '').replace(/^(\d+),(\d{1,2})$/, '$1.$2'); return s && Number.isFinite(Number(s)) ? '$' + Number(s).toFixed(2) : String(v); }; // "3.5", "$3.5", "3,5" -> $3.50; "Small: 3.20" lines stay as typed
  function reqCard(r) {
    const key = r.kind + r.id, choice = S.rChoice[key] || 'accept', isOrder = r.kind === 'order', canWait = isOrder && !r.wait;
    const now = isOrder ? (r.costNow == null ? '—' : money(r.costNow)) : (r.answer?.price ? usd2(r.answer.price) : '—');
    return `<article class="card sp-rcard"><div class="sp-rtop">${pic(isOrder ? r.photo : r.photos?.[0])}<div class="sp-rinfo">
        <small class="muted">${t(isOrder ? 'Order' : 'Product')} <b>${esc(r.ref)}</b> · ${esc(r.client)}${isOrder && r.askedAt ? ' · ' + t('Asked') + ' ' + esc(fmtDay(r.askedAt)) : ''}</small>
        <h3 class="pre">${esc(isOrder ? r.product : r.name)}</h3>${!isOrder && r.variant ? `<p class="muted">${esc(r.variant)}</p>` : ''}
        <dl class="sp-rkv"><div><dt>${t(isOrder ? 'Cost now' : 'Price now')}</dt><dd class="pre"><b>${esc(now)}</b></dd></div><div><dt>${t('Competitor price')}</dt><dd><b>${esc(r.competitor || '—')}</b></dd></div></dl>
        ${r.wait ? `<p class="sp-wait sp-waititem"><b>${t('Waiting for the item')}</b>${r.wait.until ? ` · ${t('Expected')} <b>${esc(fmtDay(Date.parse(r.wait.until + 'T12:00:00Z') / 1000))}</b>` : ''}. ${t('Give the final cost once the item is measured and weighed.')}</p>` : ''}</div></div>
      <form class="sp-reqform" data-req="${r.kind}:${r.id}" novalidate>
        <div class="sp-choices"><label class="sp-choice${choice === 'accept' ? ' on' : ''}"><input type="radio" name="action" value="accept" data-rchoice="${key}"${choice === 'accept' ? ' checked' : ''}><span><b>${t('Accept with a new cost')}</b><small>${t('The new cost is billed to the client right away (a higher cost waits for Direct Line).')}</small></span></label>
          <label class="sp-choice${choice === 'keep' ? ' on' : ''}"><input type="radio" name="action" value="keep" data-rchoice="${key}"${choice === 'keep' ? ' checked' : ''}><span><b>${t('Keep the price')}</b><small>${t('Say why. Direct Line sends your reason to the client.')}</small></span></label>
          ${canWait ? `<label class="sp-choice${choice === 'wait' ? ' on' : ''}"><input type="radio" name="action" value="wait" data-rchoice="${key}"${choice === 'wait' ? ' checked' : ''}><span><b>${t('Wait for the item')}</b><small>${t('Need the item in the warehouse to measure and weigh it first. The client is not billed for this order until you give the final cost.')}</small></span></label>` : ''}</div>
        ${choice === 'accept' ? (isOrder ? `<label class="sp-f sp-narrowf"><span>${t('New total cost (USD)')}</span><span class="sp-money"><span>$</span><input name="cost" inputmode="decimal" placeholder="0.00"></span></label>`
          : `<label class="sp-f sp-narrowf"><span>${t('New price per item (USD)')}</span><textarea name="price" rows="1" placeholder="0.00"></textarea><small class="muted">${t('Several prices? One per line, e.g. Small: 3.20')}</small></label>`)
          : choice === 'wait' && canWait ? `<label class="sp-f sp-narrowf"><span>${t('Expected date (optional)')}</span><input name="until" type="date"></label>`
          : `<label class="sp-f"><span>${t('Reason')}</span><input name="reason" maxlength="300" placeholder="${esc(t('e.g. the factory price went up'))}"></label>`}
        ${formErr('r' + key)}<div><button type="submit" class="btn btn-primary">✓ ${t('Send answer')}</button></div></form></article>`;
  }
  const resultText = a => (a.result === 'closed' ? t('Order cancelled') : a.result === 'kept' ? t('Cost kept') : a.newCost != null ? `${t('New cost')} ${money(a.newCost)}` : t('Answered'));
  function requestsHTML() {
    const R = S.requests; if (!R) return S.error || `<p class="sp-empty">${t('Loading…')}</p>`;
    const body = S.rtab === 'waiting' ? R.waiting.map(r => `<article class="card sp-rcard"><div class="sp-rtop">${pic(r.photo)}<div class="sp-rinfo"><small class="muted">${t('Order')} <b>${esc(r.ref)}</b> · ${esc(r.client)}</small><h3 class="pre">${esc(r.product)}</h3>
          <p class="sp-wait">${t('You offered')} <b>${money(r.offered)}</b>. ${t('Direct Line is checking it.')}</p></div></div></article>`)
      : S.rtab === 'answered' ? [`<section class="card sp-card"><div class="sp-table-wrap"><table class="sp-table"><tbody>${R.answered.map(a => `<tr><td><b>${esc(a.ref)}</b><small>${esc(a.name)}</small></td><td>${esc(resultText(a))}${a.reply ? `<small>${esc(a.reply)}</small>` : ''}</td><td class="num">${esc(fmtDay(a.answeredAt))}</td></tr>`).join('')}</tbody></table></div></section>`]
      : S.rtab === 'waititem' ? (R.waitItem || []).map(reqCard) : R.toAnswer.map(reqCard);
    const empty = S.rtab === 'answered' ? !R.answered.length : !body.length;
    return `<div class="sp-head"><div><h1>${t('Price requests')}</h1><p class="sp-intro">${t('A client asks for a lower cost. Accept with a new cost, or keep the price and say why.')}</p></div></div>
      ${subTabs('rtab', [['answer', 'To answer', R.toAnswer.length, true], ...((R.waitItem || []).length || S.rtab === 'waititem' ? [['waititem', 'Waiting for the item', (R.waitItem || []).length, true]] : []), ['waiting', 'Waiting for Direct Line', R.waiting.length], ['answered', 'Answered', R.answered.length]])}
      <div class="sp-rlist">${empty ? `<p class="sp-empty">${t(S.rtab === 'answer' ? 'Nothing to answer.' : 'Nothing here yet.')}</p>` : body.join('')}</div>`;
  }
  async function sendQuote(form) {
    const id = Number(form.dataset.quote), b = $('[type=submit]', form), avail = S.qAvail[id] ?? (S.quotes.toAnswer.concat(S.quotes.answered).find(p => p.id === id)?.answer.available ?? true);
    if (b.disabled) return; b.disabled = true; delete S.formErr['q' + id];
    try {
      await api('/supplier/quotes/' + id, { method: 'PUT', body: { price: form.price?.value || '', shipping: form.shipping?.value || '', available: !!avail, note: form.note.value } });
      S.qEdit.delete(id); delete S.qAvail[id]; S.quotes = await api('/supplier/quotes'); toast(t('Sent')); pollAlerts();
    } catch (e) { S.formErr['q' + id] = e.message; }
    rerenderOrders();
  }
  async function sendRequest(form) {
    const [kind, id] = form.dataset.req.split(':'), key = kind + id, b = $('[type=submit]', form), action = S.rChoice[key] || 'accept';
    if (b.disabled) return; b.disabled = true; delete S.formErr['r' + key];
    try {
      const r = await api(`/supplier/price-requests/${kind}/${id}`, { method: 'POST', body: { action, cost: form.cost?.value || '', price: form.price?.value || '', reason: form.reason?.value || '', until: form.until?.value || '' } });
      delete S.rChoice[key]; S.requests = await api('/supplier/price-requests'); toast(r.wait ? t('Saved. The order waits for the item.') : r.waiting ? t('Waiting for Direct Line') : t('Sent')); pollAlerts();
    } catch (e) { S.formErr['r' + key] = e.message; }
    rerenderOrders();
  }

  // ---------- pages, events, boot ----------
  function readHash() {
    const h = location.hash.replace(/^#/, ''), m = /^client\/(\d+)$/.exec(h);
    if (m) { S.page = 'client'; S.clientId = Number(m[1]); } else if (h === 'password') S.page = 'password'; else if (['billing', 'quotes', 'requests', 'receipts', 'calculator'].includes(h)) S.page = h; else S.page = 'orders';
  }
  const loading = () => `<p class="sp-empty">${t('Loading…')}</p>`;
  const failed = e => `<div class="sp-empty"><p>${esc(e.message)}</p><button type="button" class="btn" data-retry>${t('Try again')}</button></div>`;
  function render() {
    if (!S.me) return loginScreen();
    const body = S.page === 'password' ? passwordHTML()
      : S.page === 'client' ? (S.client && S.client.id === S.clientId ? clientHTML(S.client) : S.error || loading())
      : S.page === 'orders' ? ordersHTML() : S.page === 'quotes' ? quotesHTML() : S.page === 'requests' ? requestsHTML() : S.page === 'receipts' ? receiptsHTML() : S.page === 'calculator' ? calculatorHTML()
      : S.billing ? billingHTML(S.billing) : S.error || loading();
    // The Orders table scrolls inside its own box (sticky header, QA 19 Nov 2026): keep that box's place too.
    const y = window.scrollY, drawer = S.drawer, qw = document.querySelector('.sp-qwrap'), qy = qw?.scrollTop || 0, qx = qw?.scrollLeft || 0;
    document.body.innerHTML = shell(body);
    document.title = (S.page === 'client' && S.client ? S.client.name + ' · ' : '') + 'Direct Line · ' + t({ orders: 'Orders', quotes: 'Quotes', requests: 'Price requests', receipts: 'Receipts', calculator: 'Calculator' }[S.page] || 'Billing');
    if (S.keepScroll) { window.scrollTo(0, y); const q = document.querySelector('.sp-qwrap'); if (q) { q.scrollTop = qy; q.scrollLeft = qx; } }
    S.keepScroll = false;
    // Back from an order opened on another page (closeDrawer): the same place, also after the page's data comes in.
    if (S.restoreY != null) { window.scrollTo(0, S.restoreY); if (!S.restoreT) S.restoreT = setTimeout(() => { S.restoreY = null; S.restoreT = null; }, 1500); }
    bindPassword();
    if (S.page === 'calculator') mountCalculator();
    if (S.page === 'billing') mountLedgerChart();
    if (drawer && (S.page === 'orders' || S.float)) openDrawer(drawer, S.float && S.page !== 'orders');
    else if (S.openAfter && S.page === 'orders' && S.queue?.orders.some(o => o.id === S.openAfter)) { const id = S.openAfter; S.openAfter = null; openDrawer(id); }
  }
  async function load() {
    S.error = null;
    try {
      if (S.page === 'client') { if (!S.client || S.client.id !== S.clientId) { render(); const d = await api('/supplier/billing/' + S.clientId); S.client = d.client; S.clientAt = d.updatedAt; } }
      else if (S.page === 'billing') { if (!S.billing) render(); const d = await api('/supplier/billing'); S.billing = d; }
      else if (S.page === 'orders') { if (!S.queue) render(); S.queue = await api('/supplier/orders'); S.pinned.clear(); }
      else if (S.page === 'quotes') { if (!S.quotes) render(); S.quotes = await api('/supplier/quotes'); }
      else if (S.page === 'requests') { if (!S.requests) render(); S.requests = await api('/supplier/price-requests'); }
      else if (S.page === 'calculator') { if (!S.ship) render(); S.ship = await api('/supplier/shipping'); }
      else if (S.page === 'receipts') { if (!S.receipts) render(); S.receipts = await api('/supplier/receipts'); }
    } catch (e) { if (e.status === 401) { S.me = null; return render(); } S.error = failed(e); }
    render();
  }
  const rerenderOrders = () => { S.keepScroll = true; render(); };
  document.addEventListener('click', async e => {
    if (S.page === 'client' && window.DLDates.handle(S.dates, e)) { S.keepScroll = true; render(); return; }
    const l = e.target.closest('[data-lang]'); if (l) { setLang(l.dataset.lang); return; }
    if (e.target.closest('[data-theme-toggle]')) {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('dl_supplier_theme', next); } catch (ex) { /* private mode */ }
      document.querySelectorAll('[data-theme-toggle]').forEach(b => { b.innerHTML = themeIcon(); });
      return;
    }
    const rb = e.target.closest('[data-remind]');
    if (rb) { // pay reminder to a client (4 Dec 2026): fixed text, the client sees it from "Direct Line"
      if (!confirm(t('Send this client a reminder to pay their bill? They see it from Direct Line, in the bell and on their Home page.'))) return;
      rb.disabled = true;
      try { const d = await api('/supplier/billing/' + rb.dataset.remind + '/remind', { method: 'POST', body: {} }); if (S.client) S.client.reminder = { at: d.reminder.at, by: d.reminder.by }; S.billing = null; toast(t('Reminder sent')); render(); }
      catch (err) { rb.disabled = false; toast(err.message); }
      return;
    }
    if (e.target.closest('[data-supplier-login]')) { S.me = null; S.view = false; render(); return; }
    if (e.target.closest('[data-logout]')) { await fetch('/api/auth/logout', { method: 'POST', headers: { 'x-dl-portal': S.view ? 'admin' : 'supplier' } }).catch(() => {}); location.href = S.view ? '/' : '/supplier/'; return; }
    if (e.target.closest('[data-retry]')) { load(); return; }
    if (e.target.closest('[data-see-new]')) { seeNew(); return; }
    const bg = e.target.closest('[data-bell-go]'); if (bg) { bellGo(bg.dataset.bellGo); return; }
    if (e.target.closest('[data-notify-on]')) { setNotify(true).then(() => { $('.sp-notify')?.remove(); const b = $('.sp-bell'); if (b && !b.open) b.outerHTML = bellHTML(); }); return; }
    if (e.target.closest('[data-notify-later]')) { try { localStorage.setItem('dl_supplier_notify_ask', 'no'); } catch (x) { /* private mode */ } $('.sp-notify')?.remove(); return; }
    const p = e.target.closest('[data-pay]'); if (p) { const id = Number(p.dataset.pay); S.open.has(id) ? S.open.delete(id) : S.open.add(id); S.keepScroll = true; render(); return; }
    const c = e.target.closest('[data-client]'); if (c) { location.hash = 'client/' + c.dataset.client; return; }
    // Orders
    const qt = e.target.closest('[data-qtab]'); if (qt) { S.qtab = qt.dataset.qtab; rerenderOrders(); return; }
    const rt = e.target.closest('[data-rtab]'); if (rt) { S.rtab = rt.dataset.rtab; rerenderOrders(); return; }
    const rct = e.target.closest('[data-rctab]'); if (rct) { S.rcTab = rct.dataset.rctab; rerenderOrders(); return; }
    const qe = e.target.closest('[data-qedit]'); if (qe) { S.qEdit.add(Number(qe.dataset.qedit)); rerenderOrders(); return; }
    const av = e.target.closest('[data-avail]'); if (av) { const [pid, v] = av.dataset.avail.split(':'); S.qAvail[pid] = v === '1'; rerenderOrders(); return; }
    const tb = e.target.closest('[data-tab]'); if (tb) { S.tab = tb.dataset.tab; S.pinned.clear(); S.limit = 50; rerenderOrders(); return; }
    if (e.target.closest('[data-cxreq]')) { S.tab = 'cxreq'; S.pinned.clear(); S.limit = 50; rerenderOrders(); return; }
    if (e.target.closest('[data-filters]')) { S.showFilters = !S.showFilters; rerenderOrders(); return; }
    if (e.target.closest('[data-clear]')) { S.q = ''; S.f = {}; S.period = window.DLPeriod.fresh(); rerenderOrders(); return; }
    if (e.target.closest('[data-more]')) { S.limit += 50; rerenderOrders(); return; }
    if (e.target.closest('[data-export-orders]')) { exportOrders(); return; }
    const op = e.target.closest('[data-open]'); if (op) { openDrawer(Number(op.dataset.open)); return; }
    if (e.target.closest('[data-close]')) { closeDrawer(); return; }
    if (e.target.closest('[data-next]')) { nextOrder(); return; }
    const ph = e.target.closest('[data-photo]'); if (ph) { S.photo = Number(ph.dataset.photo); drawerFill(); return; }
    const ca = e.target.closest('[data-copy-address]'); if (ca) { const o = S.queue?.orders.find(x => x.id === Number(ca.dataset.copyAddress)); if (o) copyText(addressText(o), ca); return; }
    const cp = e.target.closest('[data-copy]'); if (cp) { copyText(cp.dataset.copy, cp); return; }
  });
  // Gold boxes save when they change (selects) or when you leave them (text); Enter saves and jumps to the same box in the next order.
  // Phone cards: remember which "More" folds are open across redraws (toggle does not bubble: capture).
  document.addEventListener('toggle', e => { const d = e.target; if (!d.matches?.('details[data-more-fold]')) return; const id = Number(d.dataset.moreFold); S.moreOpen ||= new Set(); if (d.open) S.moreOpen.add(id); else S.moreOpen.delete(id); }, true);
  document.addEventListener('change', e => {
    const el = e.target;
    if (S.page === 'client' && window.DLDates.handle(S.dates, e)) { S.keepScroll = true; render(); return; }
    if (el.matches('[data-notify]')) { setNotify(el.checked).then(() => { el.checked = notifyOn(); }); return; }
    if (window.DLPeriod.read(S.period, el)) { S.limit = 50; rerenderOrders(); return; }
    if (el.matches('[data-sound]')) { soundOn = el.checked; try { localStorage.setItem('dl_supplier_sound', soundOn ? '1' : '0'); } catch (x) { /* private mode */ } if (soundOn) beep(); return; }
    if (el.matches('[data-fl]')) { S.f = { ...S.f, [el.dataset.fl]: el.type === 'checkbox' ? el.checked : el.value }; S.limit = 50; rerenderOrders(); return; }
    if (el.matches('[data-rchoice]')) { S.rChoice[el.dataset.rchoice] = el.value; rerenderOrders(); return; }
    if (el.matches('[data-o][data-f]')) saveBox(el);
  });
  let qTimer;
  document.addEventListener('input', e => {
    if (e.target.matches('[data-q]')) { clearTimeout(qTimer); const v = e.target.value; qTimer = setTimeout(() => { S.q = v; S.limit = 50; rerenderOrders(); const q = $('[data-q]'); if (q) { q.focus(); q.setSelectionRange(v.length, v.length); } }, 250); }
  });
  document.addEventListener('keydown', e => {
    const c = e.target.closest?.('tr[data-client]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); location.hash = 'client/' + c.dataset.client; return; }
    if (e.key === 'Escape' && S.drawer) { closeDrawer(); return; }
    const el = e.target; if (e.key !== 'Enter' || !el.matches?.('input[data-o][data-f]')) return;
    e.preventDefault();
    saveBox(el);
    const f = el.dataset.f, scope = el.closest('#sp-drawer') ? null : el.closest('.sp-qcards') ? '.sp-ocard' : 'tr', id = el.dataset.o;
    if (scope) { const boxes = [...document.querySelectorAll(`${scope}[data-row] input[data-f="${f}"]:not([disabled])`)], i = boxes.findIndex(b => b.dataset.o === id); (boxes[i + 1] || el).focus(); boxes[i + 1]?.select(); }
    else el.blur();
  });
  document.addEventListener('submit', e => {
    const q = e.target.closest('form[data-quote]'); if (q) { e.preventDefault(); sendQuote(q); return; }
    const r = e.target.closest('form[data-req]'); if (r) { e.preventDefault(); sendRequest(r); return; }
    const rc = e.target.closest('form[data-receipt]'); if (rc) { e.preventDefault(); sendReceipt(rc); return; }
  });
  window.addEventListener('hashchange', () => { readHash(); closeDrawer(); window.scrollTo(0, 0); load(); });
  window.addEventListener('popstate', () => { if (S.hist && S.drawer) { S.hist = false; closeDrawer(); } });
  async function boot() {
    readHash();
    try { S.me = await api('/me'); }
    catch (e) { S.me = null; return render(); }
    // An admin works in the supplier portal with the supplier's screens (edits are recorded under the admin's name).
    if (S.me.role === 'admin') { S.view = true; S.me = { ...S.me, name: t('Admin view') }; }
    else if (S.me.role !== 'supplier') { location.href = '/portal/'; return; }
    S.billing = null; S.client = null; S.queue = null;
    await pollAlerts(true);
    load();
  }

  boot();
})();
