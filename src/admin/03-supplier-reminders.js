  // ---------- reminders to the supplier (Erwin, 4 Dec 2026: "give reminder to supplier to follow up on everything like
  // orders and other matters") ----------
  // An admin writes a short reminder, optionally with order numbers, to all supplier logins or one. The supplier sees it on
  // top of every page and in the bell until they press Done. This window also lists the recent ones: sent, seen, done.
  let srWin = null;
  const srState = r => r.doneAt ? ['Done', 'mint', r.doneBy, r.doneAt] : r.seenAt ? ['Seen', 'gold', r.seenBy, r.seenAt] : ['Not seen yet', 'red', '', 0];
  function srItem(r) {
    const [label, tone, who, at] = srState(r);
    return `<li class="srw-item" data-sr="${r.id}"><div class="srw-t"><p dir="auto" data-no-i18n>${esc(r.text)}</p>
        ${r.orders.length ? `<small><span>Orders</span>: <span data-no-i18n>${esc(r.orders.join(', '))}</span></small>` : ''}
        <small><span>${r.to ? 'Sent to' : 'To all suppliers'}</span>${r.to ? ` <span data-no-i18n>${esc(r.toName)}</span>` : ''} · <span>by</span> <span data-no-i18n>${esc(r.by)}</span> · <time data-no-i18n>${esc(fullDate(r.at))}</time></small></div>
      <div class="srw-s"><span class="upd-tag t-${tone}">${label}</span>${at ? `<small data-no-i18n>${esc(who ? who + ' · ' : '')}${esc(fullDate(at))}</small>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-sr-archive="${r.id}">Remove</button></div></li>`;
  }
  async function srList(dlg) {
    const box = dlg.querySelector('[data-sr-list]');
    try {
      const d = await api('/admin/supplier-reminders');
      const sel = dlg.querySelector('[name=to]');
      if (sel && sel.options.length === 1) sel.insertAdjacentHTML('beforeend', d.suppliers.map(s => `<option value="${s.id}" data-no-i18n>${esc(s.name)}</option>`).join(''));
      box.innerHTML = d.reminders.length ? `<ul class="srw-list">${d.reminders.map(srItem).join('')}</ul>` : '<p class="muted" style="margin:0">No reminders yet.</p>';
    } catch (e) { box.innerHTML = `<p class="form-msg err">${esc(e.message)}</p>`; }
  }
  function openSupplierReminders(orders = '') {
    srWin?.remove();
    const dlg = srWin = document.createElement('dialog');
    dlg.className = 'cxw srw'; dlg.setAttribute('aria-labelledby', 'srw-h');
    dlg.innerHTML = `<form method="dialog" class="cxw-box" novalidate>
      <div class="kw-head"><h3 id="srw-h">Remind the supplier</h3><button type="button" class="kw-x" data-sr-close aria-label="Close">${UI.svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      <p class="muted cxw-lead">The supplier sees it on top of every page of the supplier portal and in the bell, until they press Done. Write it in simple English.</p>
      <div class="form-grid">
        <label class="field full"><span>Reminder</span><textarea name="text" rows="3" maxlength="500" required placeholder="e.g. Please add the tracking numbers for these orders today."></textarea></label>
        <label class="field"><span>Order numbers <small>optional</small></span><input name="orders" maxlength="200" value="${esc(orders)}" placeholder="e.g. 4264509782, 4263568254" data-no-i18n></label>
        <label class="field"><span>Send to</span><select name="to"><option value="">All supplier logins</option></select></label>
      </div>
      <p class="form-msg" data-sr-msg role="alert"></p>
      <div class="cxw-actions"><button type="button" class="btn btn-ghost" data-sr-close>Close</button><button type="submit" class="btn btn-primary">Send reminder</button></div>
      <h4 class="srw-h">Recent reminders</h4><div data-sr-list><p class="muted" style="margin:0">Loading…</p></div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('click', async e => {
      if (e.target.closest('[data-sr-close]') || e.target === dlg) { dlg.close(); return; }
      const a = e.target.closest('[data-sr-archive]');
      if (a) { if (!confirm('Remove this reminder? The supplier won’t see it any more.')) return; a.disabled = true; try { await api('/admin/supplier-reminders/' + a.dataset.srArchive + '/archive', { method: 'POST', body: {} }); a.closest('li')?.remove(); } catch (ex) { a.disabled = false; toast(ex.message); } }
    });
    dlg.addEventListener('close', () => { dlg.remove(); if (srWin === dlg) srWin = null; });
    dlg.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, msg = dlg.querySelector('[data-sr-msg]'), btn = f.querySelector('[type=submit]');
      if (!f.text.value.trim()) { msg.className = 'form-msg err'; msg.textContent = 'Write the reminder.'; f.text.focus(); return; }
      btn.disabled = true; msg.className = 'form-msg'; msg.textContent = '';
      try { await api('/admin/supplier-reminders', { method: 'POST', body: { text: f.text.value, orders: f.orders.value, to: f.to.value || null } }); f.text.value = ''; f.orders.value = ''; msg.textContent = 'Reminder sent. The supplier sees it now.'; await srList(dlg); }
      catch (ex) { msg.className = 'form-msg err'; msg.textContent = ex.message; }
      btn.disabled = false;
    });
    dlg.showModal(); dlg.querySelector('textarea').focus(); srList(dlg);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-remind-supplier]'); if (!b) return;
    e.preventDefault(); openSupplierReminders(b.dataset.remindSupplier || '');
  });
