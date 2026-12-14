  // ---------- reminders from Direct Line (4 Dec 2026) and answers to cancel requests ----------
  // Admins send the supplier short reminders ("please update tracking for …"). They show as a banner on top of every page
  // and in the bell until the supplier presses Done. Cancel requests: the supplier accepts (with their cancellation fee)
  // or says it can't be cancelled any more, with a reason for Direct Line.
  Object.assign(ZH, {
    'Reminder from Direct Line': 'Direct Line 提醒', 'Reminders from Direct Line': 'Direct Line 提醒', 'Done': '已完成', 'Orders:': '订单：', 'Reminder': '提醒',
    'reminder': '条提醒', 'reminders': '条提醒',
    'The client asked to cancel this order. Can you still cancel it?': '客户申请取消这个订单。您还能取消吗？',
    'Accept cancel': '同意取消', 'Can’t cancel': '无法取消', 'Why can’t it be cancelled?': '为什么无法取消？',
    'e.g. already bought, or already shipped': '例如：已经购买，或已经发货', 'Send to Direct Line': '提交给 Direct Line', 'Back': '返回',
    'Leave the fee empty if there is no fee.': '如果没有取消费，请留空。',
    'Please keep the cancellation fee as low as possible: only charge what you already paid and can’t get back. It helps our clients a lot.': '请尽量降低取消费：只收取您已经支付且无法退回的费用。这对我们的客户帮助很大。',
    'Cancel this order? The client is told right away.': '确定取消这个订单吗？客户会马上收到通知。',
    'Order cancelled': '订单已取消', 'Sent to Direct Line': '已发送给 Direct Line',
    'You said it can’t be cancelled': '您已回复无法取消', 'Direct Line will decide and tell you.': 'Direct Line 会决定并通知您。', 'You can still accept the cancel below.': '您仍然可以在下方同意取消。',
    'This order has no open cancel request.': '这个订单没有待处理的取消申请。', 'Write why it can’t be cancelled.': '请写明无法取消的原因。',
    'Why this fee? (optional)': '为什么收取这笔费用？（可选）', 'e.g. already bought, the seller won’t refund': '例如：已经购买，卖家不退款',
    'Answer': '回复', 'Not answered': '未回复', 'Can’t cancel:': '无法取消：', 'Reason for the fee:': '取消费原因：',
    'Keep the reason under 300 characters.': '原因请少于 300 个字。',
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
  // The cancel box in the order panel.
  function cancelBoxHTML(o) {
    const r = o.cancelReply, no = S.cxlNo === o.id;
    return `<section class="card sp-card sp-cxl"><p class="sp-alert"><b>${t('Cancel requested')}</b><span>${t('The client asked to cancel this order. Can you still cancel it?')}</span></p>
      ${r ? `<p class="sp-cxl-reply"><b>${t('You said it can’t be cancelled')}:</b> <span dir="auto">${esc(r.why)}</span> <small>${esc(fmtTime(r.at))}${r.by ? ' · ' + esc(r.by) : ''}</small><br><small>${t('You can still accept the cancel below.')}</small></p>` : ''}
      ${no ? `<label class="sp-f"><span>${t('Why can’t it be cancelled?')}</span><textarea data-cxl-why maxlength="300" rows="2" placeholder="${esc(t('e.g. already bought, or already shipped'))}"></textarea></label>
        <p class="sp-err" data-cxl-msg role="alert"></p>
        <div class="sp-btnrow"><button type="button" class="btn btn-primary" data-cxl-no="${o.id}">${t('Send to Direct Line')}</button><button type="button" class="btn" data-cxl-back>${t('Back')}</button></div>`
      : `<label class="sp-f sp-cxl-fee"><span>${t('Cancellation fee (USD)')}</span><span class="sp-money"><span>$</span><input data-cxl-fee inputmode="decimal" maxlength="7" value="${esc(o.cells.cancelFee || '')}" placeholder="0.00"></span></label>
        <p class="sp-cxl-low" data-cxl-low>${t('Please keep the cancellation fee as low as possible: only charge what you already paid and can’t get back. It helps our clients a lot.')}</p>
        <p class="muted sp-cxl-hint">${t('Leave the fee empty if there is no fee.')}</p>
        <label class="sp-f"><span>${t('Why this fee? (optional)')}</span><textarea data-cxl-feewhy maxlength="300" rows="2" placeholder="${esc(t('e.g. already bought, the seller won’t refund'))}"></textarea></label>
        <p class="sp-err" data-cxl-msg role="alert"></p>
        <div class="sp-btnrow"><button type="button" class="btn btn-primary" data-cxl-ok="${o.id}">${t('Accept cancel')}</button>${r ? '' : `<button type="button" class="btn" data-cxl-open-no="${o.id}">${t('Can’t cancel')}</button>`}</div>`}</section>`;
  }
  async function cancelAnswer(id, value, btn) {
    const o = S.queue?.orders.find(x => x.id === id), msg = $('[data-cxl-msg]'); if (!o) return;
    btn.disabled = true; if (msg) msg.textContent = '';
    try { const r = await api('/supplier/orders/' + id, { method: 'PUT', body: { field: 'cancelAnswer', value } }); Object.assign(o, r.order); S.cxlNo = null; toast(t(value.accept ? 'Order cancelled' : 'Sent to Direct Line')); drawerFill(); rerenderOrders(); pollAlerts(); }
    catch (e) { btn.disabled = false; if (msg) msg.textContent = e.message; }
  }
  document.addEventListener('click', e => {
    const d = e.target.closest?.('[data-rem-done]');
    if (d) { d.disabled = true; api('/supplier/reminders/' + d.dataset.remDone + '/done', { method: 'POST', body: {} }).then(() => { S.reminders.open = S.reminders.open.filter(r => r.id !== Number(d.dataset.remDone)); if (S.alerts) S.alerts.reminders = S.reminders.open.length; const w = $('.sp-rems-wrap'); if (w) w.outerHTML = remindersHTML(); const b = $('.sp-bell'); if (b && !b.open) b.outerHTML = bellHTML(); }).catch(x => { d.disabled = false; toast(x.message); }); return; }
    const ro = e.target.closest?.('[data-rem-order]');
    if (ro) { const ref = ro.dataset.remOrder.toLowerCase(), o = S.queue?.orders.find(x => x.ref.replace(/^#/, '').toLowerCase() === ref); if (o) openDrawer(o.id, S.page !== 'orders'); else { S.page = 'orders'; S.q = ro.dataset.remOrder; S.tab = 'all'; if (location.hash !== '#orders') location.hash = 'orders'; else render(); } return; }
    const ok = e.target.closest?.('[data-cxl-ok]');
    if (ok) { if (!confirm(t('Cancel this order? The client is told right away.'))) return; cancelAnswer(Number(ok.dataset.cxlOk), { accept: true, fee: ($('[data-cxl-fee]')?.value || '').trim(), feeReason: ($('[data-cxl-feewhy]')?.value || '').trim() }, ok); return; }
    const on = e.target.closest?.('[data-cxl-open-no]'); if (on) { S.cxlNo = Number(on.dataset.cxlOpenNo); drawerFill(); $('[data-cxl-why]')?.focus(); return; }
    if (e.target.closest?.('[data-cxl-back]')) { S.cxlNo = null; drawerFill(); return; }
    const no = e.target.closest?.('[data-cxl-no]'); if (no) { cancelAnswer(Number(no.dataset.cxlNo), { accept: false, reason: ($('[data-cxl-why]')?.value || '').trim() }, no); return; }
  });
