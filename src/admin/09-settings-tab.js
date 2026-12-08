  // ---------- settings tab ----------
  // Supplier logins (supplier portal, 14 Nov 2026): only admins add or remove them; a removed login is disabled, never deleted.
  function suppliersHTML() {
    const list = (S.ov.suppliers || []).filter(x => !x.archived);
    return list.length ? list.map(x => `<div><span class="ava">${esc(initials(x.name))}</span><span class="who"><span><b>${esc(x.name)}</b>${posTag(x, 'Supplier')}<small><span data-no-i18n>@${esc(x.username)}</span>${x.active ? '' : ' · <span>disabled</span>'}${x.lastLogin ? ` · <span>last sign-in</span> <span data-no-i18n>${esc(fmtDay(new Date(x.lastLogin * 1000).toLocaleDateString('en-CA', { timeZone: window.DL.displayTimeZone() })))}</span>` : ''}</small></span></span>${canManage() ? `<button type="button" class="btn btn-sm" data-edit-admin="${x.id}" style="margin-inline-start:auto">Edit</button>` : ''}</div>`).join('')
      : '<p class="note" style="margin:0">No supplier logins yet.</p>';
  }
  // What the supplier paid us for the supplier share (their own amount per paid order).
  // Supplier share payments from the one ledger (9 Dec 2026): each payment with the months it paid (oldest first) and
  // what was still to send after it, a month graph (owed vs paid) and the transfer costs (WorldFirst), which lower our
  // profit only and never reach the supplier.
  const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(window.DLi18n?.lang === 'he' ? 'he-IL' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  function shareHTML(d) {
    const L = d.supplier, A = L.all;
    const tiles = `<div class="lg-tiles"><div><small>Owed to us, all months</small><b data-no-i18n>${money(A.total)}</b></div><div><small>Paid by the supplier</small><b data-no-i18n>${money(L.paidIn)}</b></div><div><small>${L.paidAhead > 0.004 ? 'Paid ahead' : 'Still to send'}</small><b data-no-i18n class="${L.paidAhead > 0.004 ? 'mint' : A.toSend > 0.004 ? 'red' : ''}">${money(L.paidAhead > 0.004 ? L.paidAhead : A.toSend)}</b></div></div>`;
    const pays = window.DLLedgerUI.paymentsHTML(L.payments, { money, day: fmtDay, month: monthName, remove: true });
    const costs = L.transferCosts.length ? `<ul class="lg-pays">${L.transferCosts.map(c => `<li class="lg-pay" data-ledger-cost="${c.id}"><div class="lg-pay-top"><b class="lg-amt" data-no-i18n>${money(c.amount)}</b><span class="lg-day" data-no-i18n>${esc(fmtDay(c.date))}</span><button type="button" class="btn btn-sm" data-cost-remove="${c.id}">Remove</button></div>${c.note ? `<div class="lg-note" data-no-i18n>${esc(c.note)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="lg-empty">No transfer costs recorded yet.</p>';
    return `${tiles}<div class="card-pad-0 mc" data-share-chart></div><h4 class="lg-h">Payments from the supplier</h4>${pays}<h4 class="lg-h">Transfer costs</h4><p class="muted" style="margin:0 0 8px;font-size:14px">What a transfer cost us (e.g. the $7 WorldFirst fee). Lowers our profit only; the supplier never sees it.</p>${costs}`;
  }
  async function loadShare() {
    const box = $('[data-share]'); if (!box) return;
    try { const d = await api('/admin/ledger'); box.innerHTML = shareHTML(d); window.DLLedgerUI.supplierChart($('[data-share-chart]'), d.supplier.months, { money, key: 'dl-admin-ledger-supplier' }); }
    catch (ex) { box.innerHTML = `<p class="note" style="margin:0">${esc(ex.message)}</p>`; }
  }
  function bindShare() {
    loadShare();
    const f = $('#share-form'); if (!f) return;
    f.paidAt.value = new Date().toLocaleDateString('en-CA', { timeZone: window.DL.displayTimeZone() });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-share-msg]'), b = $('[type=submit]', f); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg full';
      try { await api('/admin/supplier-share', { method: 'POST', body: { amount: f.amount.value, paidAt: f.paidAt.value, note: f.note.value } }); f.amount.value = ''; f.note.value = ''; m.textContent = 'Saved. The supplier sees it in their Billing.'; m.className = 'form-msg full ok'; await loadShare(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg full err'; }
      b.disabled = false;
    });
    $('[data-share]').addEventListener('click', async e => {
      const r = e.target.closest('[data-share-remove]'); if (!r) return;
      if (!confirm('Remove this supplier share payment? It is kept in the records, only no longer counted.')) return;
      try { await api('/admin/supplier-share/' + r.dataset.shareRemove + '/archive', { method: 'POST' }); await loadShare(); } catch (ex) { toast(ex.message); }
    });
    $('[data-share]').addEventListener('click', async e => {
      const r = e.target.closest('[data-cost-remove]'); if (!r) return;
      if (!confirm('Remove this transfer cost? It is kept in the records, only no longer counted.')) return;
      try { await api('/admin/ledger/transfer-cost/' + r.dataset.costRemove + '/archive', { method: 'POST' }); await loadShare(); } catch (ex) { toast(ex.message); }
    });
    const cf = $('#cost-form');
    if (cf) {
      cf.date.value = f.paidAt.value; cf.amount.value = '7';
      cf.addEventListener('submit', async e => {
        e.preventDefault();
        const m = $('[data-cost-msg]'), b = $('[type=submit]', cf); if (b.disabled) return; b.disabled = true; m.textContent = ''; m.className = 'form-msg full';
        try { await api('/admin/ledger/transfer-cost', { method: 'POST', body: { amount: cf.amount.value, date: cf.date.value, note: cf.note.value } }); cf.note.value = ''; m.textContent = 'Saved. It lowers our profit on the Overview.'; m.className = 'form-msg full ok'; await loadShare(); }
        catch (ex) { m.textContent = ex.message; m.className = 'form-msg full err'; }
        b.disabled = false;
      });
    }
  }
  // The position on the right of each team login (Erwin, 15 Nov 2026: "to know who is who"); empty = the login type.
  // Only owners (Erwin, Shahar, Daniel; the main login always) add, change or remove team logins (15 Nov 2026).
  const canManage = () => !!S.ov.me?.owner;
  const ownersNote = () => canManage() ? '' : '<p class="note" style="margin:10px 0 0">Only the owners (Erwin, Shahar, Daniel) can add, change or remove team logins.</p>';
  function posTag(x, type) { return `<span class="tag${x.position ? ' tag-gold' : ''}" style="margin:3px 0 1px"${x.position ? ' data-no-i18n' : ''}>${esc(x.position || type)}</span>`; }
  function adminsHTML() {
    return S.ov.admins.map(x => `<div><span class="ava">${esc(initials(x.name))}</span><span class="who"><span><b>${esc(x.name)}</b><span>${posTag(x, 'Admin')}${x.owner ? ' <span class="tag" style="margin:3px 0 1px">Owner</span>' : ''}</span><small>@${esc(x.username)}${x.active ? '' : ' · disabled'}</small></span></span>${canManage() ? `<button type="button" class="btn btn-sm" data-edit-admin="${x.id}" style="margin-inline-start:auto">Edit</button>` : ''}</div>`).join('')
      + `<div><span class="ava">DL</span><span class="who"><span><b>Main admin login</b><span>${posTag({}, 'Admin')} <span class="tag" style="margin:3px 0 1px">Owner</span></span><small>set in Vercel</small></span></span></div>`;
  }
  const BANK_UI = [['bank_currency', 'Currency'], ['bank_holder', 'Account holder name'], ['bank_account', 'Account number'], ['bank_ach', 'ACH routing number'],
    ['bank_wire', 'Wire routing number'], ['bank_swift', 'SWIFT/BIC'], ['bank_name', 'Bank name'], ['bank_address', 'Bank address'], ['bank_reference', 'Payment reference note']];
  // Erwin, 6 Nov 2026: Fees & settings "took so much space, needs to scroll so far down". The page is in sections with a
  // tab bar (same pattern as the client Payments page): only one section shows. All sections stay in the page (hidden), so
  // every form keeps what was typed when the admin switches. The last section is remembered in this browser.
  const SET_TABS = [['fees', 'Fees'], ['bank', 'Bank details'], ['supplier', 'Supplier'], ['terms', 'Terms'], ['team', 'Team & tools']];
  const SET_KEY = 'dl-admin-settings-tab';
  function setTab() {
    let t = S.setTab; if (!t) try { t = localStorage.getItem(SET_KEY); } catch { t = null; }
    return SET_TABS.some(([k]) => k === t) ? t : 'fees';
  }
  function settingsHTML() {
    const s = S.ov.settings, rated = COUNTRIES.filter(([c]) => RATES[c]), on = setTab();
    const tabs = `<nav class="set-tabs" role="tablist" aria-label="Settings sections">${SET_TABS.map(([k, l]) => `<button type="button" class="set-tab${k === on ? ' on' : ''}" role="tab" id="set-tab-${k}" aria-controls="set-panel-${k}" aria-selected="${k === on}" tabindex="${k === on ? 0 : -1}" data-set-tab="${k}">${l}${k === 'bank' && !String(s.bank_account || '').trim() ? '<span class="set-tab-dot" role="img" aria-label="Missing"></span>' : ''}</button>`).join('')}</nav>`;
    const panel = (k, cls, body) => `<div class="settings-grid${cls}" role="tabpanel" id="set-panel-${k}" aria-labelledby="set-tab-${k}" data-set-panel="${k}"${k === on ? '' : ' hidden'}>${body}</div>`;
    return tabs + panel('fees', '', `
      <section class="card card-pad"><h3 class="form-sec">Fee per order</h3>
        <form class="form-grid" id="settings-form" novalidate>
          <label class="field"><span>Fee per order (USD)</span><span class="money"><input name="commission_per_order" type="number" min="0" step="0.01" value="${esc(s.commission_per_order)}"></span></label>
          <label class="field"><span>From the supplier per order (USD) <small>the supplier pays us this for every order, apart from the client's fee</small></span><span class="money"><input name="supplier_bonus_per_order" type="number" min="0" step="0.01" value="${esc(s.supplier_bonus_per_order ?? 1)}"></span></label>
          <div class="full split" data-split></div>
          <label class="field"><span>Client subscription <small>₪ / month, after the free month</small></span><input name="subscription_price" type="number" min="0" step="0.01" value="${esc(s.subscription_price ?? 29)}"></label>
          <label class="field"><span>Subscription on the bill (USD) <small>added each month for clients set to “On the bill”</small></span><span class="money"><input name="subscription_usd" type="number" min="0" step="0.01" value="${esc(s.subscription_usd ?? '')}"></span></label>
          <label class="field"><span>Size-to-weight divisor <small>cm³ per kg</small></span><input name="volumetric_divisor" type="number" min="1000" max="10000" step="1" value="${esc(s.volumetric_divisor)}"></label>
          <div class="full set-actions"><button class="btn btn-primary" type="submit">Save settings</button><p class="form-msg" data-settings-msg></p></div>
        </form>
        <p class="note set-note">The fee is already inside the product cost the client pays, so clients don’t see it. Changes apply to new orders only. Size-based weight = L × W × H ÷ divisor (6000 until the supplier confirms).</p>
      </section>
      <section class="card card-pad" data-calc-card><h3 class="form-sec">Shipping calculator</h3><div data-ship-root></div></section>`) + panel('bank', ' one', `
      <section class="card card-pad"><h3 class="form-sec">How clients pay (bank details)</h3>
        <form class="form-grid set-bank" id="bank-form" novalidate>
          ${BANK_UI.map(([k, label]) => `<label class="field${k === 'bank_address' || k === 'bank_reference' ? ' wide' : ''}"><span>${label}</span><input name="${k}" type="text" maxlength="200" value="${esc(s[k] ?? '')}"></label>`).join('')}
          <div class="full set-actions"><button class="btn btn-primary" type="submit">Save bank details</button><p class="form-msg" data-bank-msg></p></div>
        </form>
        <p class="note set-note">Clients see these on their Payments page under “How to pay”, each with a Copy button. Leave a field empty to hide it.</p>
      </section>`) + panel('supplier', '', `
      <section class="card card-pad"><h3 class="form-sec">Supplier sheet</h3><div data-supplier-sheet><p class="muted" style="margin:0">Loading…</p></div>
        <div class="row-actions" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-supplier-setup>Set up supplier sheet</button><button type="button" class="btn btn-sm" data-supplier-check hidden>Check sheet now</button></div>
        <div data-portal-only hidden style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line,#e7e1d6)"><h3 class="form-sec" style="margin-top:0">Where the supplier works</h3>
          <p class="muted" style="margin:0 0 10px;font-size:14px" data-portal-only-text></p>
          <button type="button" class="btn btn-sm" data-portal-only-btn></button></div>
        <p class="form-msg" data-supplier-msg role="status"></p></section>
      <section class="card card-pad"><h3 class="form-sec">Couriers</h3>
        <form class="form-grid" id="couriers-form" novalidate>
          <label class="field full"><span>Couriers the supplier can pick <small>one per line</small></span><textarea name="couriers" rows="4" maxlength="1000" data-no-i18n>${esc(String(s.couriers || ''))}</textarea></label>
          <div class="full set-actions"><button class="btn btn-primary" type="submit">Save couriers</button><p class="form-msg" data-couriers-msg></p></div>
        </form>
        <p class="note set-note">The supplier picks from this list in the supplier portal (and in the sheet’s Courier column) and can add a new name there with “+ Add courier…”. Clients see the courier next to the tracking number.</p>
      </section>
      <section class="card card-pad"><h3 class="form-sec">Receipts</h3>
        <form class="form-grid" id="issuer-form" novalidate>
          <label class="field full"><span>Name at the top of every receipt</span><input name="name" maxlength="120" placeholder="Direct Line" data-issuer-name></label>
          <label class="field full"><span>Details under the name <small>optional, e.g. address or company number</small></span><textarea name="details" rows="2" maxlength="400" data-issuer-details></textarea></label>
          <div class="full set-actions"><button class="btn btn-primary" type="submit">Save</button><p class="form-msg" data-issuer-msg></p></div>
        </form>
        <p class="note set-note">The supplier makes a receipt for a client payment in the supplier portal. You check it under Clients &amp; payments and send it to the client. Empty: the receipt says Direct Line.</p>
      </section>
`) + panel('terms', ' one', `
      <section class="card card-pad"><h3 class="form-sec">Terms of Service</h3><p class="note">Publishing a new version requires every client to accept again. Previous versions and acceptance records are preserved.</p>
        <form id="terms-publish" class="form-grid"><label class="field set-ver"><span>New version number</span><input name="version" type="number" min="${S.ov.termsPolicy.version + 1}" value="${S.ov.termsPolicy.version + 1}" required></label>
          <label class="field full-sm"><span>English policy text</span><textarea name="english" rows="12" maxlength="18000" required>${esc(S.ov.termsPolicy.english)}</textarea></label>
          <label class="field full-sm"><span>Hebrew policy text</span><textarea name="hebrew" rows="12" maxlength="18000" dir="rtl" required>${esc(S.ov.termsPolicy.hebrew)}</textarea></label>
          <div class="field full"><button type="submit" class="btn btn-primary">Publish new terms version</button></div><p class="form-msg full" data-terms-msg role="status"></p></form></section>`) + panel('team', '', `
      <section class="card card-pad"><h3 class="form-sec">Team accounts</h3><div class="acc-list" data-admins>${adminsHTML()}</div>
        ${canManage() ? `<button type="button" class="btn" style="margin-top:12px" data-add-account="admin">${ic('plus')}Add admin</button>` : ownersNote()}</section>
      <section class="card card-pad"><h3 class="form-sec">Supplier logins</h3><p class="muted" style="margin:0 0 10px;font-size:14px">The supplier (Ada, Ye) signs in at the same address and only sees the supplier portal: their costs, cancellation fees and what was paid for their part. Never our fee or client prices.</p>
        <div class="acc-list" data-suppliers>${suppliersHTML()}</div>
        ${canManage() ? `<button type="button" class="btn" style="margin-top:12px" data-add-account="supplier">${ic('plus')}Add supplier login</button>` : ownersNote()}
        <h3 class="form-sec" style="margin-top:20px">Supplier portal link</h3><p class="muted" style="margin:0 0 10px;font-size:14px">Open it to see and edit what the supplier sees. The supplier signs in at this address.</p>
        <div class="copy-line"><span style="flex:1">${esc(location.origin)}/supplier/</span><button type="button" class="btn btn-sm" data-copy="${esc(location.origin)}/supplier/">${ic('copy')}Copy</button></div>
        <a class="btn" style="margin-top:12px" href="/supplier/" target="_blank" rel="noopener">Open supplier portal</a></section>
      <section class="card card-pad"><h3 class="form-sec">Supplier share payments</h3><p class="muted" style="margin:0 0 10px;font-size:14px">What the supplier sends us: our fees, the supplier share per order (every order except cancelled ones, set in Fees) and the subscriptions. Each payment goes to the oldest month first; the supplier sees the same list in their Billing.</p>
        <div data-share><p class="muted" style="margin:0">Loading…</p></div>
        <form id="share-form" class="form-grid" novalidate style="margin-top:12px"><label class="field"><span>Amount (USD)</span><span class="money"><input name="amount" type="number" min="0.01" step="0.01" required></span></label>
          <label class="field"><span>Paid on</span><input name="paidAt" type="date" required></label>
          <label class="field full"><span>Note <small>optional</small></span><input name="note" maxlength="300"></label>
          <div class="field full"><button type="submit" class="btn btn-primary">Record supplier payment</button></div><p class="form-msg full" data-share-msg role="status"></p></form>
        <form id="cost-form" class="form-grid" novalidate style="margin-top:12px"><label class="field"><span>Transfer cost (USD)</span><span class="money"><input name="amount" type="number" min="0.01" step="0.01" required></span></label>
          <label class="field"><span>Day</span><input name="date" type="date" required></label>
          <label class="field full"><span>Note <small>optional</small></span><input name="note" maxlength="300" placeholder="WorldFirst"></label>
          <div class="field full"><button type="submit" class="btn">Record transfer cost</button></div><p class="form-msg full" data-cost-msg role="status"></p></form></section>
      <section class="card card-pad"><h3 class="form-sec">Client portal link</h3><p class="muted" style="margin:0 0 10px;font-size:14px">Clients sign in here with the username and password you give them.</p>
        <div class="copy-line"><span style="flex:1">${esc(location.origin)}/portal/</span><button type="button" class="btn btn-sm" data-copy="${esc(location.origin)}/portal/">${ic('copy')}Copy</button></div></section>
      <section class="card card-pad"><h3 class="form-sec">Storage &amp; backups</h3><div data-storage><p class="muted" style="margin:0">Loading…</p></div>
        <div class="row-actions" data-storage-actions hidden style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-backup-now>Back up now</button><button type="button" class="btn btn-sm" data-copy-files>Copy files now</button></div>
        <p class="form-msg" data-storage-msg role="status"></p></section>`);
  }
  function bindSetTabs() {
    const tabs = $$('[data-set-tab]');
    const show = (k, focus) => {
      S.setTab = k; try { localStorage.setItem(SET_KEY, k); } catch { /* private window: the choice lasts for this visit */ }
      tabs.forEach(b => { const on = b.dataset.setTab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
      $$('[data-set-panel]').forEach(p => { p.hidden = p.dataset.setPanel !== k; });
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => show(b.dataset.setTab));
      b.addEventListener('keydown', e => {
        const rtl = document.documentElement.dir === 'rtl', step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        const to = step ? (i + step + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
        if (to < 0) return; e.preventDefault(); show(tabs[to].dataset.setTab, true);
      });
    });
  }
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  function storageHTML(d) {
    const s = d.storage;
    if (!s.configured) return '<p class="note" style="margin:0">File storage isn’t connected yet. Photos and documents stay in the database as before. Connect a private Blob store in Vercel to turn on file storage and daily backups.</p>';
    const total = s.kinds.reduce((n, k) => n + k.total, 0), copied = s.kinds.reduce((n, k) => n + k.copied, 0), cleared = s.kinds.reduce((n, k) => n + k.cleared, 0);
    const dbBytes = s.kinds.reduce((n, k) => n + k.databaseBytes, 0);
    const files = `<p style="margin:0 0 6px"><b>${copied} of ${total} files copied to file storage.</b></p>
      <p class="note" style="margin:0"><span>${s.clearing ? `${cleared} database copies removed after checking.` : 'Database copies are kept for safety.'}</span> <span>Files still in the database: ${kb(dbBytes)}</span></p>`;
    const list = d.backups.length ? `<div class="acc-list">${d.backups.slice(0, 7).map(b => `<div><span class="who"><span><b>${esc(fmtDay(b.date))}</b><small>${kb(b.bytes)}</small></span></span><a class="btn btn-sm" style="margin-inline-start:auto" href="/api/portal/admin/backups/${encodeURIComponent(b.name)}" target="_blank" rel="noopener" data-backup-link>Download</a></div>`).join('')}</div>`
      : `<p class="note" style="margin:0">${d.backupError ? esc(d.backupError) : 'No backups yet. The first one runs automatically within a day, or press Back up now.'}</p>`;
    return files + '<p style="margin:12px 0 6px"><b>Daily backups</b> <small class="muted">kept for 30 days</small></p>' + list;
  }
  async function loadStorage() {
    const box = $('[data-storage]'); if (!box) return;
    try { const d = await api('/admin/storage'); box.innerHTML = storageHTML(d); $('[data-storage-actions]').hidden = !d.storage.configured; }
    catch (ex) { box.innerHTML = `<p class="note" style="margin:0">${esc(ex.message)}</p>`; }
  }
  function bindStorage() {
    loadStorage();
    const m = $('[data-storage-msg]');
    const run = (sel, path, done) => { const b = $(sel); if (b) b.addEventListener('click', async () => {
      b.disabled = true; m.textContent = 'Working…'; m.className = 'form-msg';
      try { const r = await api(path, { method: 'POST' }); m.textContent = done(r); m.className = 'form-msg ok'; await loadStorage(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      b.disabled = false;
    }); };
    run('[data-backup-now]', '/admin/backups/run', r => r.configured === false ? 'File storage isn’t connected yet.' : 'Backup saved.');
    run('[data-copy-files]', '/admin/storage/sync', r => r.configured === false ? 'File storage isn’t connected yet.' : `${r.copied} files copied.${r.failed ? ` ${r.failed} will be retried.` : ''}${r.more ? ' More remain; they continue automatically every hour.' : ''}`);
  }
  // Supplier Work Queue: suppliers fill in total cost, tracking and shipping status in the Google Sheet.
  function supplierSheetHTML(d) {
    if (!d.configured) return '<p class="note" style="margin:0">The Google Sheet isn’t connected.</p>';
    if (!d.enabled) return '<p class="note" style="margin:0">Set up adds three yellow columns to the Orders tab for the supplier: Total cost (whole order, USD), Tracking number and Shipping status. The website then bills clients (total + fee), adds tracking and marks orders Shipped within a minute. The current tab is kept as a hidden backup tab.</p>';
    const l = d.last;
    return `<p style="margin:0 0 6px"><b>On.</b> <span>${d.portalOnly ? 'Backup only: the supplier works in the supplier portal. The website keeps the sheet up to date and does not read what is typed in it.' : 'The website reads the supplier columns every minute.'}</span></p>${l ? `<p class="note" style="margin:0"><span>Last check</span> <span data-no-i18n>${esc(fullDate(l.at))}</span>: ${l.ok ? `<span data-no-i18n>${l.checked}</span> <span>orders checked</span>, <span data-no-i18n>${l.changed}</span> <span>updated</span>` : `<span>error</span> <span data-no-i18n>${esc(l.error)}</span>`}</p>${(l.skipped || []).length ? `<p class="note" style="margin:6px 0 0"><b>Needs a look:</b> <span data-no-i18n>${l.skipped.map(s => esc((s.ref || '#' + s.orderId) + ' — ' + s.why.join(', '))).join('; ')}</span></p>` : ''}` : ''}`;
  }
  async function loadSupplierSheet() {
    const box = $('[data-supplier-sheet]'); if (!box) return;
    try { const d = await api('/admin/supplier-sheet'); box.innerHTML = supplierSheetHTML(d); const setupBtn = $('[data-supplier-setup]'); setupBtn.hidden = !d.configured; setupBtn.textContent = d.enabled ? 'Rebuild supplier sheet' : 'Set up supplier sheet'; $('[data-supplier-check]').hidden = !d.enabled;
      const po = $('[data-portal-only]'); po.hidden = !d.enabled || !canManage(); S.portalOnly = !!d.portalOnly;
      $('[data-portal-only-text]').textContent = d.portalOnly ? 'Portal only. The Google Sheet is a locked, read-only backup: Ada and Ye can look but not type in it, and the website keeps it up to date.' : 'Sheet and portal. The supplier can type in the Google Sheet or in the supplier portal; both are read. Switch to portal only when Ada and Ye have stopped using the sheet.';
      $('[data-portal-only-btn]').textContent = d.portalOnly ? 'Let the supplier use the sheet again' : 'Switch to portal only'; }
    catch (ex) { box.innerHTML = `<p class="note" style="margin:0">${esc(ex.message)}</p>`; }
  }
  function bindSupplierSheet() {
    loadSupplierSheet();
    const m = $('[data-supplier-msg]');
    const run = (sel, path, done) => { const b = $(sel); if (b) b.addEventListener('click', async () => {
      b.disabled = true; m.textContent = 'Working…'; m.className = 'form-msg';
      try { const r = await api(path, { method: 'POST' }); m.textContent = done(r); m.className = r.ok === false ? 'form-msg err' : 'form-msg ok'; await loadSupplierSheet(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      b.disabled = false;
    }); };
    run('[data-supplier-setup]', '/admin/supplier-sheet/setup', r => `Supplier sheet is set up with ${r.rows} orders.`);
    run('[data-supplier-check]', '/admin/supplier-sheet/check', r => r.ok ? (r.portalOnly ? `Backup checked: ${r.restored.length} rows put back.` : `${r.changed.length} orders updated from the sheet.`) : r.error);
    const pb = $('[data-portal-only-btn]'); if (pb) pb.addEventListener('click', async () => {
      const on = !S.portalOnly;
      if (on && !confirm('Switch to portal only? The Google Sheet becomes a locked, read-only backup (the website keeps updating it). Ada and Ye must work in the supplier portal.')) return;
      pb.disabled = true;
      try { await api('/admin/supplier-sheet/portal-only', { method: 'POST', body: { on } }); m.textContent = on ? 'The supplier now works in the portal only.' : 'The sheet is read again.'; m.className = 'form-msg ok'; await loadSupplierSheet(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      pb.disabled = false;
    });
  }
  // Shipping calculator (Fees & settings): the shared smart calculator (dist/p/ship-calc.js): compare countries, size helper,
  // order check, presets, Options. Admin sees our fee ("Client pays"); the supplier's copy never does.
  const shipState = {};
  function bindCalc() {
    const root = $('[data-ship-root]'); if (!root || !window.DLShip) return;
    const adopt = d => { S.ov.shipping = { ...(S.ov.shipping || {}), ...d }; S.ov.rates = d.rates; window.DL.setRates(d.rates, d.options); };
    window.DLShip.mount(root, { role: 'admin', money, toast, base: '/admin/shipping', state: shipState, storageKey: 'dl_calc_history_admin',
      data: S.ov.shipping, onData: adopt, call: (path, o) => api(path, o),
      fee: () => { const v = S.ov.shipping?.options?.ourFee; return v != null ? Number(v) : (Number(S.ov.settings?.commission_per_order) || 0); } });
  }
  function bindSettings() {
    bindSetTabs();
    bindStorage();
    bindShare();
    bindSupplierSheet();
    const tf = $('#terms-publish');
    if (tf) tf.addEventListener('submit', async e => {
      e.preventDefault(); const b = $('[type=submit]', tf), m = $('[data-terms-msg]'); b.disabled = true;
      try { await api('/admin/terms', { method: 'POST', body: { version: Number(tf.version.value), english: tf.english.value, hebrew: tf.hebrew.value } }); m.textContent = 'Published. Clients must accept the new version.'; m.className = 'form-msg full ok'; await loadAll(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg full err'; b.disabled = false; }
    });
    const bf = $('#bank-form');
    if (bf) bf.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-bank-msg]');
      try { await api('/admin/settings', { method: 'POST', body: Object.fromEntries(BANK_UI.map(([k]) => [k, bf[k].value])) }); m.textContent = 'Saved. Clients see the new details right away.'; m.className = 'form-msg ok'; await loadAll(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
    });
    // Name and details printed at the top of every receipt (supplier receipts, 16 Nov 2026).
    const isf = $('#issuer-form');
    if (isf) api('/admin/receipt-issuer').then(d => { isf.name.value = d.name || ''; isf.details.value = d.details || ''; }).catch(() => {});
    isf?.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-issuer-msg]'), b = $('[type=submit]', isf); if (b.disabled) return; b.disabled = true;
      try { await api('/admin/receipt-issuer', { method: 'POST', body: { name: isf.name.value, details: isf.details.value } }); m.textContent = 'Saved. New receipts use it.'; m.className = 'form-msg ok'; }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      finally { b.disabled = false; }
    });
    const cf = $('#couriers-form');
    cf?.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-couriers-msg]'), b = $('[type=submit]', cf); if (b.disabled) return; b.disabled = true;
      try { await api('/admin/settings', { method: 'POST', body: { couriers: cf.couriers.value } }); m.textContent = 'Saved. The supplier sheet dropdown is updated.'; m.className = 'form-msg ok'; await loadAll(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
      finally { b.disabled = false; }
    });
    const f = $('#settings-form');
    const split = () => {
      const fee = parseFloat(f.commission_per_order.value), sup = parseFloat(f.supplier_bonus_per_order.value) || 0;
      $('[data-split]').innerHTML = `<div><small>Client pays (inside product cost)</small><b>${Number.isFinite(fee) ? money(fee) : '—'}</b></div><div><small>The supplier pays us</small><b>${money(sup)}</b></div><div><small>We earn per order</small><b class="pos">${Number.isFinite(fee) ? money(fee + sup) : '—'}</b></div>`;
    };
    f.addEventListener('input', split); split();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('[data-settings-msg]');
      try { await api('/admin/settings', { method: 'POST', body: { commission_per_order: f.commission_per_order.value, supplier_bonus_per_order: f.supplier_bonus_per_order.value, volumetric_divisor: f.volumetric_divisor.value, subscription_price: f.subscription_price.value, subscription_usd: f.subscription_usd.value } }); m.textContent = 'Saved. New orders use the new fee.'; m.className = 'form-msg ok'; await loadAll(); }
      catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
    });
    bindCalc();
  }

