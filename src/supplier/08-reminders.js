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
    'Please keep the cancellation fee as low as possible: only charge what you already paid and can’t get back. It helps our clients a lot.': '请尽量降低取消费：只收取您已经支付且无法退回的费用。这对我们的客户帮助很大。',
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
    'This order was already shipped. Only accept the cancel if you can still stop the parcel.': '这个订单已经发货。只有在还能拦截包裹时才同意取消。',
    'This order was already shipped. Cancel it anyway? The client is told right away.': '这个订单已经发货。仍然要取消吗？客户会马上收到通知。',
    'This request is still open. Close it to tell the client the cancel is declined.': '这个申请还没有关闭。请关闭它，客户会收到拒绝取消的通知。',
    'Close the request': '关闭申请', 'Close request': '关闭申请',
    'Close the request? The client is told the cancel is declined, with your reason.': '确定关闭申请吗？客户会收到拒绝取消的通知和您的原因。',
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
