/* Direct Line client portal: Home, Orders (with order details + chat), New order, Messages, Payments. */
(function () {
  const { productName, api, money, esc, trackingUrl, fullLink, logout, renderLogin, quote, destinationPicker, hasRate, categoryOptions, countryName, shrinkImage, photoUrl, productMedia, RATES, COUNTRIES, sortPick, sortList, setSort, bySort, $, $$ } = window.DL;
  const MAX_PHOTOS = 8;
  const UI = window.DLOrderUI, N = window.DLNotify;
  const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancellation_requested', 'cancelled'];
  // "Sort" dropdowns for Orders and My Products (remembered in this browser). The first one is the default.
  const rank = (list, k) => { const i = list.indexOf(k); return i < 0 ? list.length : i; };
  // Updates first (2 Nov 2026): orders with something new since the client last looked, latest change on top.
  const ORDER_SORTS = {
    updates: ['Updates first', (a, b) => lastNewNote(b) - lastNewNote(a) || bySort.newest(a, b)],
    newest: ['Newest first', bySort.newest], oldest: ['Oldest first', bySort.oldest],
    changed: ['Status changed: newest', bySort.changed], changed_old: ['Status changed: oldest', bySort.changedOld],
    total_desc: ['Total: high to low', bySort.num(o => o.price, true)], total_asc: ['Total: low to high', bySort.num(o => o.price)],
    status: ['Status', (a, b) => rank(STATUSES, a.status) - rank(STATUSES, b.status) || bySort.newest(a, b)],
    revision: ['Cost revision first', bySort.revision],
  };
  const MSG_SORTS = {
    unread: ['Unread first', (a, b) => (b.unreadMessages > 0) - (a.unreadMessages > 0) || (b.lastMessageAt || 0) - (a.lastMessageAt || 0)],
    latest: ['Latest message first', (a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0)],
    oldest: ['Oldest message first', (a, b) => (a.lastMessageAt || 0) - (b.lastMessageAt || 0)],
    order: ['Order number', (a, b) => bySort.text(o => orderName(o))(a, b)],
  };
  const UNPAID_SORTS = {
    oldest: ['Oldest first', bySort.oldest], newest: ['Newest first', bySort.newest],
    total_desc: ['Total: high to low', bySort.num(o => o.price, true)], total_asc: ['Total: low to high', bySort.num(o => o.price)],
  };
  const PRODUCT_SORTS = {
    updated: ['Recently updated', (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || (b.id || 0) - (a.id || 0)],
    newest: ['Newest first', bySort.newest], oldest: ['Oldest first', bySort.oldest],
    name: ['Name A–Z', (a, b) => bySort.text(p => productName(p))(a, b) || bySort.newest(a, b)],
    price_asc: ['Price: low to high', bySort.num(p => p.unitPrice)], price_desc: ['Price: high to low', bySort.num(p => p.unitPrice, true)],
    revision: ['Cost revision first', bySort.revision],
  };
  const S = { me: null, orders: [], payments: [], transfers: [], adjustments: [], invoices: [], products: [], claims: [], stores: [], storeId:0, ordersPeriod: window.DLPeriod.fresh(), pdates: window.DLDates.fresh(), period:'month', from:'', to:'', notes: [], seenAt: 0, route: 'home', id: null, filter: 'all', q: '' };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const P = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    orders: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
    logout: '<path d="M15 4h4v16h-4M10 16l-4-4 4-4M6 12h10"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    money: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6.5v11"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    store: '<path d="M4 9l1.5-5h13L20 9"/><path d="M5 9v11h14V9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M10 20v-5h4v5"/>',
    tag: '<path d="M20 12l-8 8-8-8V4h8z"/><circle cx="8.5" cy="8.5" r="1.5"/>',
    doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    play: '<circle cx="12" cy="12" r="9" fill="none"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>',
  };
  const ic = n => UI.svg(P[n]);
  const ROUTES = {
    stores: {title:'My Stores',sub:'Manage stores and keep their order history'},
    products: {title:'My Products',sub:'Check product prices before you sell them'},
    home: { title: 'Home', sub: 'Your orders at a glance' },
    orders: { title: 'Orders', sub: 'Every order you’ve sent us' },
    new: { title: 'Send a new order', sub: 'Fill in 3 short steps and press Send' },
    edit: { title: 'Edit order', sub: 'Change the details of an order' },
    messages: { title: 'Messages', sub: 'Your conversations with Direct Line' },
    guides: { title: 'Video guides', sub: 'Short videos that show how the portal works' },
    terms: { title: 'Terms of Service', sub: 'Service, fulfillment and after-sales policy' },
    payments: { title: 'Payments', sub: 'What you’ve been billed and paid' },
  };
  const NAV = [['home', 'Home', 'home'], ['orders', 'Orders', 'orders'], ['new', 'New order', 'plus'], ['messages', 'Messages', 'chat'], ['payments', 'Payments', 'wallet'], ['stores','My Stores','store'], ['products','My Products','tag'], ['guides', 'Video guides', 'play'], ['terms', 'Terms of Service', 'doc']];
  const shortCat = c => ({ general: 'General goods', battery: 'Battery / sensitive', cosmetic: 'Cosmetics / liquids' }[c] || c || '—');
  const place = d => (d ? countryName(d) : '—');
  const ago = sec => N.timeAgo(sec * 1000);
  const fullDate = sec => window.DL.shortTime(sec); // exact time + zone: window.DL.displayTime (tooltips, Order activity note)
  const orderName = o => o.orderRef || 'Order #' + o.id;
  // Every detail can be edited until the order ships (Erwin, 4 Nov 2026).
  const editable = o => !S.me?.preview && ['pending', 'processing'].includes(o.status) && !o.archived;
  const hoursLeft = o => Math.ceil(((Number(o.createdAt) + 72 * 3600) * 1000 - Date.now()) / 3600000);
  const divisor = () => Number(S.me?.settings?.volumetric_divisor) || 6000;
  // Today's date on this device (toISOString alone gives the UTC date, which is yesterday after midnight in Israel).
  const localDay = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  // Customer details can be changed until the parcel ships, also after the full-edit window closed.
  const canChangeCustomer = o => !S.me?.preview && ['pending', 'processing'].includes(o.status) && !editable(o);
  // Earned = what the client earned on Etsy after Etsy’s fees: Etsy's own "You earned", or customer paid - the Etsy fee.
  // Profit = earned - what the client pays Direct Line. (Same as our own profit tracker: Buyer Paid - Etsy Fee - Product Cost.)
  // Nothing is estimated: without the Etsy fee (or "You earned") there is no profit figure.
  const earnedOf = o => o.earned ?? null;
  const profitOf = o => o.status === 'cancelled' || !o.priced || earnedOf(o) == null ? null : o.profit;
  const money2 = (v, o) => (o.currency || 'USD') === 'USD' ? money(v) : `${o.currency} ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const earnedCell = o => earnedOf(o) != null ? `<b>${esc(money2(earnedOf(o), o))}</b>` : o.sellingPrice != null && o.status !== 'cancelled' ? '<span class="dim">Add Etsy fee</span>' : '<span class="dim">—</span>';
  const notUsd = o => (o.currency || 'USD') !== 'USD';
  const profitCell = o => o.status === 'cancelled' ? '<span class="dim">—</span>' : !o.priced ? '<span class="dim">Pending</span>' : notUsd(o) && earnedOf(o) != null ? '<span class="dim" title="Profit is only worked out for orders in USD">Not in USD</span>' : profitOf(o) == null ? '<span class="dim">—</span>' : `<b>${money(profitOf(o))}</b>`;
  const customerPaid = o => o.sellingPrice == null ? '' : `${o.currency || 'USD'} ${Number(o.sellingPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // In progress = not shipped yet (live QA 11 Dec 2026: shipped orders are rarely marked delivered, so a client with
  // 92 shipped orders read "128 orders in progress").
  const inProgress = o => !['shipped', 'delivered', 'cancelled'].includes(o.status);

  // ---------- boot ----------
  async function boot() {
    try { S.me = await api('/me'); }
    catch (e) {
      if (e.status === 401 || e.status === 403) return renderLogin(document.body, { title: 'Welcome back', subtitle: 'Sign in to add and track your orders.', portal: true });
      return bootError(e);
    }
    if (S.me.role === 'supplier') { location.href = '/supplier/'; return; }
    if (S.me.termsRequired) return termsScreen();
    if (S.me.passwordResetRequired) return passwordScreen();
    if (S.me.role === 'admin') {
      // Admins don't get bounced to the dashboard any more: they pick a client and preview their portal (view only).
      // ?act=1: "Log in as client" — the admin uses the portal with the client's rights (changes are real, logged, recorded as Direct Line).
      const params = new URLSearchParams(location.search), as = Number(params.get('as'));
      if (!as) return adminScreen();
      window.DL_VIEW_AS = as; window.DL_ACT = params.get('act') === '1';
      try { S.me = await api('/me'); } catch (e) { return adminScreen(e.message); }
    }
    shell();
    if (S.me.preview) previewBanner();
    if (S.me.acting) actingBanner();
    $('#boot').remove(); $('#app').hidden = false;
    if (await refresh(true) === false) return;
    route();
    addEventListener('hashchange', route);
    setInterval(() => { if (!document.hidden && !window.DL.idle()) refresh().catch(() => {}); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh().catch(() => {}); });
  }

  const acceptedText = a => a ? `<span>Terms accepted:</span> <time data-no-i18n>${esc(fullDate(a.accepted_at))} · v${a.version}</time>` : '<span>Not accepted yet</span>';
  function policyHTML(data) {
    const text = window.DLi18n?.lang === 'he' ? data.policy.hebrew : data.policy.english;
    return `<article class="card card-pad terms-paper"><h2 id="terms-title">${esc(data.policy.title)}</h2><p class="muted"><span>Version</span> <b data-no-i18n>${data.policy.version}</b></p><div class="terms-content" tabindex="0" aria-labelledby="terms-title" data-no-i18n>${termsText(text)}</div></article>`;
  }
  // Lines broken mid-sentence in the stored text (the next line starts in lower case) are joined back up.
  // Numbered section titles ("2. Order Cancellation …") stand out from the text (Erwin, 23 Oct 2026).
  function termsText(text) {
    return esc(text).replace(/\n(?=[a-z(])/g, ' ').split('\n').map(l => /^\s*\d+\.\s+\S/.test(l) ? `<strong class="terms-h">${l.trim()}</strong>` : l).join('\n');
  }
  async function termsScreen() {
    try {
      const data = await api('/terms');
      document.body.innerHTML = `<main class="terms-page"><div class="terms-top"><span class="brand"><span>direct<b>↗</b>line.</span></span><button type="button" class="btn btn-sm" data-terms-lang>${window.DLi18n?.lang === 'he' ? 'EN' : 'עב'}</button></div><h1>Terms of Service</h1><p>Please read and accept before using the portal.</p>${policyHTML(data)}<form id="terms-agreement"><label class="terms-check"><input type="checkbox" name="accepted"> <span>I have read and agree to the Terms of Service</span></label><div class="terms-actions"><button type="submit" class="btn btn-primary" disabled>Accept &amp; continue</button><button type="button" class="btn" data-terms-logout>Log out</button></div><p class="form-msg err" role="alert"></p></form></main>`;
      const f = $('#terms-agreement'), b = $('[type=submit]', f);
      f.accepted.addEventListener('change', () => { b.disabled = !f.accepted.checked; });
      f.addEventListener('submit', async e => {
        e.preventDefault(); if (!f.accepted.checked) return; b.disabled = true;
        try { await api('/terms/accept', { method: 'POST', body: { version: data.policy.version, accepted: true } }); location.reload(); }
        catch (ex) { $('.form-msg', f).textContent = ex.message; b.disabled = false; }
      });
      $('[data-terms-lang]').addEventListener('click', () => window.DLi18n.setLang(window.DLi18n.lang === 'he' ? 'en' : 'he'));
      $('[data-terms-logout]').addEventListener('click', logout);
    } catch (ex) { bootError(ex); }
  }
  // Loading failed: say what to do and offer a retry (a dropped connection only gives "Failed to fetch").
  function bootError(ex) {
    const msg = ex.status ? ex.message : 'Couldn’t connect. Check your internet connection and try again.', b = $('#boot');
    if (!b) return N.popup({ icon: 'alert', title: msg });
    $('[data-boot-error]', b)?.remove(); b.style.alignContent = 'center'; b.style.gap = '8px';
    b.insertAdjacentHTML('beforeend', `<div data-boot-error style="display:grid;gap:12px;justify-items:center;text-align:center;padding:24px"><p style="margin:0">${esc(msg)}</p><button type="button" class="btn btn-primary" data-boot-retry>Try again</button></div>`);
    $('[data-boot-retry]', b).addEventListener('click', () => location.reload());
  }
  const viewTerms = () => '<section data-terms-view><p>Loading…</p></section>';
  async function bindTerms() {
    const target = $('[data-terms-view]');
    try { const data = await api('/terms'); if (target.isConnected) target.innerHTML = policyHTML(data) + `<p class="note">${acceptedText(data.accepted)}</p>`; }
    catch (ex) { if (target.isConnected) target.textContent = ex.message; }
  }

  function passwordScreen() {
    document.body.innerHTML = `<div class="login-wrap" style="display:grid;grid-template-columns:1fr;place-items:center"><section class="login-card"><h1>Choose a new password</h1><p>Your temporary password must be replaced before you can use the portal.</p><form id="password-form"><label class="field">New password<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label><label class="field">Confirm new password<input name="confirmPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label><button type="submit" class="btn btn-primary">Save password</button><p class="form-msg" role="alert"></p></form><button type="button" class="btn" data-password-logout>Log out</button></section></div>`;
    const f = $('#password-form');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const m = $('.form-msg', f), b = $('[type=submit]', f);
      if (f.password.value !== f.confirmPassword.value) { m.textContent = 'Passwords do not match.'; return; }
      b.disabled = true;
      try { await api('/password', { method: 'POST', body: { password: f.password.value } }); location.reload(); }
      catch (ex) { m.textContent = ex.message; b.disabled = false; }
    });
    $('[data-password-logout]').addEventListener('click', logout);
  }

  // ---------- admin opening the client portal ----------
  async function adminScreen(err) {
    let clients = [];
    try { clients = (await api('/admin/overview')).clients; } catch (e) { /* ignore */ }
    $('#boot')?.remove();
    const app = $('#app'); app.hidden = false; app.className = 'admin-pick';
    app.innerHTML = `<div class="pick-card card">
      <a class="brand" href="/portal/" style="color:var(--text)"><span>direct<b>↗</b>line.</span><small>CLIENT PORTAL</small></a>
      <div><h1>You’re signed in as the Direct Line admin</h1><p class="muted">This page is the client portal, what your clients see. Pick a client to see their portal exactly as they do, or go back to the admin dashboard.</p></div>
      ${err ? `<p class="form-msg err">${esc(err)}</p>` : ''}
      <div class="pick-list">${clients.length ? clients.map(c => `<a class="pick-row" href="/portal/?as=${c.id}"><span class="avatar">${esc((c.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span><span><b>${esc(c.name)}</b><small>@${esc(c.username)} · ${c.orders} order${c.orders === 1 ? '' : 's'}${c.active ? '' : ' · disabled'}</small></span><em>See their portal →</em></a>`).join('')
        : '<p class="muted">No client accounts yet. Add one in the admin dashboard → Clients & orders.</p>'}</div>
      <div class="pick-actions"><a class="btn btn-primary" href="/en/#client-orders">Go to admin dashboard</a><button type="button" class="btn" data-pick-login>Sign in with a client login</button></div>
      <p class="note">Their portal opens view only. To add orders, photos, products or stores for them, press “Log in as client” at the top of their portal.</p>
    </div>`;
    // The admin stays signed in on the admin pages; the client login gets its own sign-in for this portal.
    $('[data-pick-login]').addEventListener('click', () => renderLogin(document.body, { title: 'Welcome back', subtitle: 'Sign in to add and track your orders.', portal: true }));
  }
  function previewBanner() {
    const bar = document.createElement('div');
    bar.className = 'preview-bar';
    bar.innerHTML = `<span><b>Preview:</b> you’re seeing ${esc(S.me.name)}’s portal as admin. View only, nothing you click here changes their account.</span><a href="/portal/?as=${S.me.id}&act=1">Log in as client</a><a href="/portal/">Pick another client</a><a href="${window.DLi18n?.lang === 'he' ? '/' : '/en/'}#client-orders">Back to admin dashboard</a>`;
    document.body.prepend(bar);
    document.body.classList.add('is-preview');
  }
  // Logged in as the client: everything works as for the client (except messages, password and terms), so say clearly that changes are real.
  function actingBanner() {
    const bar = document.createElement('div');
    bar.className = 'preview-bar acting-bar';
    bar.innerHTML = `<span><b>Logged in as ${esc(S.me.name)}.</b> Changes you make here are real and saved to their account. They are recorded as Direct Line.</span><a href="/portal/?as=${S.me.id}">Switch to view only</a><a href="${window.DLi18n?.lang === 'he' ? '/' : '/en/'}#client-orders">Back to admin dashboard</a>`;
    document.body.prepend(bar);
    document.body.classList.add('is-acting');
    // One "logged in" line in the client's activity per tab, not one per reload.
    const key = 'dl-acting-' + S.me.id;
    let logged = false; try { logged = sessionStorage.getItem(key) === '1'; sessionStorage.setItem(key, '1'); } catch (e) { /* private mode */ }
    if (!logged) api('/acting/start', { method: 'POST', body: {} }).catch(() => {});
  }

  // ---------- data ----------
  let known = null;
  async function refresh(first) {
    if (S.me?.termsRequired) return false;
    const me = await api('/me');
    if (me.termsRequired) { S.me = { ...S.me, ...me }; await termsScreen(); return false; }
    const [o, p, n, products, claims, stores] = await Promise.all([api('/orders'), api('/payments'), api('/notifications').catch(() => null),api('/products'),api('/claims'),api('/client-stores')]);
    S.me = { ...S.me, ...me }; S.orders = o.orders; S.payments = p.payments; S.cancelled = p.cancelled || null; S.transfers = p.transfers || []; S.adjustments = p.adjustments || []; S.ledgerMonths = p.months || [];
    // Orders your credit already covers are not owed (12 Nov 2026): flagged here, read by the tags and the Not paid filter.
    window.DLPayOrders.markCovered(S.orders, () => S.me.summary?.outstanding ?? Infinity, () => S.adjustments); S.invoices=p.invoices || []; S.billing=p.billing || null; S.products=products.products || [];S.claims=claims.claims || [];S.stores=stores.stores || [];if(first)S.storeId=Number(store.get('dl-client-store-'+S.me.id,0));if(S.storeId&&!S.stores.some(s=>s.id===S.storeId))S.storeId=0;
    if (!first && S.route === 'edit' && !S.orders.some(o => o.id === S.id && editable(o))) { go('orders'); N.popup({ icon: 'alert', title: 'This order is already being processed. Need a change? Send us a message.' }); }
    if (n) { S.notes = n.items; S.seenAt = n.seenAt; }
    const fresh = known ? S.notes.filter(x => !known.has(x.id)) : [];
    known = new Set(S.notes.map(x => x.id));
    updateChrome();
    if (!first) {
      if (S.route !== 'new' && S.route !== 'edit') renderView(true);
      refreshDrawer();
      fresh.slice(0, 3).reverse().map(noteItem).filter(x => x.unread)
        .forEach(x => N.popup(x, { onClick: () => { markRead(x); x.go ? go(x.go) : x.product ? go('products') : x.invoice ? go('payments') : openOrder(x.orderId, x.focus); }, duration: 10000 }));
    }
  }

  // ---------- notifications ----------
  const readKey = () => 'dl_portal_read_' + S.me.id, badgeKey = () => 'dl_portal_badge_' + S.me.id;
  let readIds = null;
  const reads = () => (readIds ||= new Set(store.get(readKey(), [])));
  // Short tag for the Orders list: what changed since the client last looked (2 Nov 2026).
  function noteTag(e) {
    if (e.kind === 'status') return [{ pending: 'Now Pending', processing: 'Now In Progress', shipped: 'Now Shipped', delivered: 'Now Delivered', cancelled: 'Now Cancelled' }[e.detail] || 'Status changed', { processing: 'blue', shipped: 'gold', delivered: 'mint', cancelled: 'red' }[e.detail] || 'orange'];
    if (e.kind === 'revision_answered') { const r = String(e.detail || '').split('|')[0]; return [r === 'lowered' ? 'Cost lowered' : r === 'raised' ? 'Cost changed' : 'Cost kept', r === 'lowered' ? 'mint' : 'gold']; }
    if (e.kind === 'hold_set') return ['Waiting for final price', 'gold'];
    if (e.kind === 'hold_released') return ['Final price ready', 'mint'];
    if (e.kind === 'cancel_fee') return [Number(e.detail) > 0 ? 'Cancellation fee added' : 'Cancellation fee removed', 'red'];
    if (e.kind === 'cancel_declined') return ['Cancel request declined', 'red'];
    return ({ price_changed: ['Cost updated', 'gold'], billed: [e.prevBill ? 'Cost updated' : 'Billed', 'gold'], item_prices: ['Price per product added', 'gold'], delayed: ['Possibly delayed', 'orange'],
      delay_cleared: ['No longer delayed', 'mint'], tracking: ['Tracking added', 'mint'], message: ['New reply', 'blue'], created: ['Added by Direct Line', 'gold'], photo: [e.detail === 'removed' ? 'Photo removed' : 'Photo added', 'orange'], claim: ['Claim updated', 'gold'] })[e.kind] || ['Order updated', 'orange'];
  }
  function noteItem(e) {
    const o = S.orders.find(x => x.id === e.orderId), ref = e.orderRef || (o ? orderName(o) : '#' + e.orderId);
    const base = { id: 'n' + e.id, orderId: e.orderId, time: e.createdAt * 1000, action: 'View order' };
    let it;
    if(e.kind==='product'&&/^revision_kept/.test(e.detail||''))it={...base,product:true,productId:e.productId,action:'View product',icon:'wallet',tone:'gold',title:'Cost revision answered',text:productName(e)};
    else if(e.kind==='product')it={...base,product:true,productId:e.productId,action:'View product',icon:'order',tone:'gold',title:'Product quote updated',text:productName(e)};
    else if (e.kind === 'pay_reminder') it = { ...base, go: 'payments', action: 'View payments', icon: 'wallet', tone: 'red', title: 'Reminder: please pay your bill', text: e.detail || 'You can see what to pay on the Payments page.' };
    else if (e.kind === 'invoice') { const [amt, day] = String(e.detail || '').split('|'); it = {...base, invoice:true, action:'View payments', icon:'wallet',tone:'mint',title:'New receipt',text:day ? `For your ${money(amt)} payment of ${window.DLPayOrders.day(day)}` : e.detail}; }
    else if(e.kind==='claim')it={...base,icon:'alert',tone:'gold',title:'Claim updated',text:ref};
    else if (e.kind === 'subscription' && String(e.detail || '').startsWith('bill|')) { const price = String(e.detail).split('|')[2]; it = { ...base, go: 'home', action: 'View', icon: 'alert', tone: 'gold', title: 'Subscription added to your bill', text: `The subscription (${shekels(price)} / month) is added to your bill every month.` }; }
    else if (e.kind === 'subscription') { const [st, end, price] = String(e.detail || '').split('|'); it = { ...base, go: 'home', action: 'View', icon: 'alert', tone: 'red', title: st === 'overdue' ? 'Subscription payment due' : 'Your free month ended', text: st === 'overdue' ? `The subscription is ${shekels(price)} / month.` : `It ended on ${window.DLi18n?.lang === 'he' ? new Date(end + 'T12:00:00Z').toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : fmtDay(end)}. The subscription is ${shekels(price)} / month.` }; }
    else if (e.kind === 'status') {
      const words = { processing: 'We’re working on it now.', shipped: 'It’s on its way to your customer.', delivered: 'It was delivered to your customer.', cancelled: 'This order was cancelled.', pending: 'It’s back to pending.' };
      it = { ...base, icon: e.detail === 'cancelled' ? 'alert' : e.detail === 'delivered' ? 'check' : 'status', tone: { processing: 'blue', shipped: 'gold', delivered: 'mint', cancelled: 'red' }[e.detail] || 'orange', title: `${ref} is now ${e.detail}`, text: words[e.detail] || '' };
    } else if (e.kind === 'price_changed') { const [was, now] = String(e.detail || '').split('|'); it = { ...base, icon: 'wallet', tone: 'gold', title: 'Product cost updated', text: `${ref} · ⁦${money(was)} → ${money(now)}⁩` }; }
    // Older cost changes were saved as a second "billed": the server sends the bill before it (prevBill).
    else if (e.kind === 'billed') it = { ...base, icon: 'wallet', tone: 'gold', title: e.prevBill ? 'Product cost updated' : 'Order billed', text: e.prevBill ? `${ref} · ⁦${money(e.prevBill)} → ${money(e.detail)}⁩` : `${ref} · ${money(e.detail)}` };
    else if (e.kind === 'revision_answered') { const [res, reply] = String(e.detail || '').split('|'); it = { ...base, icon: 'wallet', tone: res === 'lowered' ? 'mint' : 'gold', title: 'Cost revision answered', text: `${ref} · ${res === 'lowered' ? 'Cost lowered' : res === 'raised' ? 'Cost changed' : 'Cost kept'}${reply ? ' · ' + reply : ''}` }; }
    else if (e.kind === 'hold_set') it = { ...base, icon: 'wallet', tone: 'gold', title: 'Waiting for final price', text: `${ref} · Not due yet. We’ll tell you when the final price is ready.` };
    else if (e.kind === 'hold_released') it = { ...base, icon: 'wallet', tone: 'mint', title: 'Final price ready', text: `${ref} · Now part of your balance.` };
    else if (e.kind === 'item_prices') it = { ...base, icon: 'wallet', tone: 'gold', title: 'Price per product added', text: `${ref} · ⁦${e.detail}⁩` };
    else if (e.kind === 'cancel_fee') it = { ...base, icon: 'wallet', tone: 'red', title: Number(e.detail) > 0 ? 'Cancellation fee added' : 'Cancellation fee removed', text: Number(e.detail) > 0 ? `${ref} · ${money(e.detail)}` : ref };
    // 15 Dec 2026: the cancel request was declined (e.g. already shipped), with the reason.
    else if (e.kind === 'cancel_declined') it = { ...base, icon: 'alert', tone: 'red', title: 'Cancel request declined', text: `${ref} · ⁦${e.detail}⁩` };
    else if (e.kind === 'delayed') it = { ...base, icon: 'alert', tone: 'orange', title: 'Order possibly delayed', text: e.detail ? `${ref} · ${e.detail}` : ref };
    else if (e.kind === 'delay_cleared') it = { ...base, icon: 'check', tone: 'mint', title: 'Order no longer delayed', text: ref };
    else if (e.kind === 'tracking') it = { ...base, icon: 'status', tone: 'mint', title: 'Tracking number added', text: `${ref} · ${e.detail}` };
    else if (e.kind === 'message') it = { ...base, icon: 'message', tone: 'blue', focus: 'chat', action: 'Reply', title: 'Direct Line replied', text: `${ref}: ${e.detail}` };
    else if (e.kind === 'created') it = { ...base, icon: 'order', tone: 'gold', title: 'We added an order for you', text: ref };
    else if (e.kind === 'photo') it = { ...base, icon: 'edit', tone: 'orange', title: e.detail === 'removed' ? 'We removed a product photo' : 'We added a product photo', text: ref };
    else it = { ...base, icon: 'edit', tone: 'orange', title: 'We updated your order', text: ref };
    it.unread = it.time > S.seenAt * 1000 && !reads().has(it.id);
    it.tag = noteTag(e);
    return it;
  }
  const noteItems = () => S.notes.map(noteItem);
  // One bell row per order (QA 19 Nov 2026: the same order showed twice in a row): updates of the same order on the same
  // day, both new or both read, become the newest one + "+N more updates". Opening it marks them all read.
  function bellItems(list) {
    const out = [], byKey = new Map(), day = ms => new Date(ms).toDateString();
    for (const x of list.slice().sort((a, b) => b.time - a.time)) {
      const k = x.orderId && !x.product && !x.invoice && !x.go ? `${x.orderId}|${x.unread ? 1 : 0}|${day(x.time)}` : '';
      const g = k && byKey.get(k);
      if (g) { g.more = (g.more || 0) + 1; g.ids.push(x.id); continue; }
      const it = { ...x, ids: [x.id] }; if (k) byKey.set(k, it); out.push(it);
    }
    return out;
  }
  function markRead(x) { for (const id of x.ids || [x.id]) reads().add(id); store.set(readKey(), [...reads()].slice(-300)); updateChrome(); }
  let panel;

  // ---------- layout ----------
  function shell() {
    const me = S.me, initials = (me.name || me.username || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    $('#app').innerHTML = `
      <aside class="side" id="side">
        <a class="brand" href="#/home"><span>direct<b>↗</b>line.</span><small>CLIENT PORTAL</small></a>
        <nav class="nav" aria-label="Main">${NAV.map(([r, label, icon]) => `<a href="#/${r}" data-nav="${r}">${ic(icon)}<span>${label}</span><em data-nav-badge="${r}"></em></a>`).join('')}</nav>
        <div class="side-foot">
          <div class="help"><b>Questions about an order?</b>Open the order and send us a message. <a class="help-link" href="#/messages">Messages</a></div>
          <div class="me"><span class="avatar">${esc(initials)}</span><div><b>${esc(me.name)}</b><small>@${esc(me.username)}</small></div><button type="button" data-theme-toggle title="Light / dark" aria-label="Switch light/dark">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button><button type="button" data-logout title="Log out" aria-label="Log out">${ic('logout')}</button></div>
        </div>
      </aside>
      <div class="scrim" data-close-menu></div>
      <div class="main">
        <header class="top">
          <button type="button" class="icon-btn menu-btn" data-menu aria-label="Menu">${ic('menu')}</button>
          <a class="top-brand" href="#/home" aria-label="Home" dir="ltr" data-no-i18n><span>direct<b>↗</b>line.</span></a>
          <div class="title"><h1 data-title>Home</h1><p data-sub></p></div>
          <span class="spacer"></span>
          <div class="top-actions">
            <button type="button" class="icon-btn lang-btn" data-lang-toggle aria-label="Language">${window.DLi18n?.lang === 'he' ? 'EN' : 'עב'}</button>
            <button type="button" class="icon-btn theme-btn" data-theme-toggle aria-label="Switch light/dark">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
            ${S.me.preview || S.me.acting ? '' : `<a class="icon-btn wa-top" href="https://wa.me/972553031093" target="_blank" rel="noopener" aria-label="Contact Direct Line on WhatsApp" title="Contact Direct Line on WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.6A8 8 0 0 1 8.1 18.5L4 20l1.4-4A8 8 0 1 1 20 11.6Z"/><path d="M9 8.5c.5 2 2 3.5 4 4l1-1c.4-.4.8-.2 1.1 0l1.5.7c.4.2.5.5.4.9-.4 1.2-1.5 1.9-2.7 1.7-3.6-.5-6.8-3.7-7.3-7.3-.2-1.2.5-2.3 1.7-2.7.4-.1.7 0 .9.4l.7 1.5c.2.3.4.7 0 1.1l-1.3.7Z"/></svg></a>`}
            <button type="button" class="icon-btn" data-bell aria-label="Notifications">${ic('bell')}<span class="count" dir="ltr" data-bell-count hidden></span></button>
            <a class="btn btn-primary new-btn" href="#/new">${ic('plus')}New order</a>
          </div>
        </header>
        <div class="phone-title"><h1 data-title>Home</h1><p data-sub></p></div>
        <main class="view" id="view" tabindex="-1"></main>
      </div>
      <nav class="tabs" aria-label="Quick">
        <a href="#/home" data-tab="home">${ic('home')}Home</a>
        <a href="#/orders" data-tab="orders">${ic('orders')}Orders</a>
        <a href="#/new" data-tab="new" class="fab" aria-label="New order"><span>${ic('plus')}</span>${window.DLi18n?.lang === 'he' ? '<b data-no-i18n>חדשה</b>' : 'New order'}</a>
        <a href="#/messages" data-tab="messages">${ic('chat')}Messages<em data-tab-badge></em></a>
        <a href="#/payments" data-tab="payments">${ic('wallet')}Payments</a>
        <button type="button" data-menu data-tab="more" aria-label="More">${ic('more')}More</button>
      </nav>${S.me.preview || S.me.acting ? '' : `<a class="client-support" data-client-support href="https://wa.me/972553031093" target="_blank" rel="noopener" aria-label="Contact Direct Line on WhatsApp" title="Contact Direct Line on WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.6A8 8 0 0 1 8.1 18.5L4 20l1.4-4A8 8 0 1 1 20 11.6Z"/><path d="M9 8.5c.5 2 2 3.5 4 4l1-1c.4-.4.8-.2 1.1 0l1.5.7c.4.2.5.5.4.9-.4 1.2-1.5 1.9-2.7 1.7-3.6-.5-6.8-3.7-7.3-7.3-.2-1.2.5-2.3 1.7-2.7.4-.1.7 0 .9.4l.7 1.5c.2.3.4.7 0 1.1l-1.3.7Z"/></svg></a>`}`;
    const bell = $('[data-bell]');
    panel = N.panel({
      anchor: bell,
      onItem: x => { markRead(x); x.go ? go(x.go) : x.product ? showProduct(x.productId) : x.invoice ? go('payments') : openOrder(x.orderId, x.focus); },
      onMarkAll: async () => { try { const r = await api('/notifications/seen', { method: 'POST' }); S.seenAt = r.seenAt; readIds = new Set(); store.set(readKey(), []); updateChrome(); if (S.route === 'home' || S.route === 'orders') renderView(true); } catch (e) { /* offline */ } },
      onOpen: () => { store.set(badgeKey(), Date.now()); updateChrome(); },
      footer: 'Updates come in by themselves every 20 seconds.',
    });
    bell.addEventListener('click', () => panel.toggle());
    $('#app').addEventListener('click', onClick);
    $('#app').addEventListener('input', onInput);
  }

  function updateChrome() {
    if (!panel) return;
    const items = bellItems(noteItems());
    panel.set(items);
    const badgeAt = store.get(badgeKey(), 0);
    const n = items.filter(x => x.unread && x.time > badgeAt).length;
    const c = $('[data-bell-count]'); c.textContent = n > 9 ? '9+' : n; c.hidden = !n;
    const unreadMsgs = S.orders.reduce((t, o) => t + (o.unreadMessages || 0), 0);
    const badge = v => (v ? `<span class="badge-new">${v}</span>` : '');
    $('[data-nav-badge="messages"]').innerHTML = badge(unreadMsgs);
    const ob = $('[data-nav-badge="orders"]'); ob.className = 'n'; ob.textContent = S.orders.length || '';
    $('[data-tab-badge]').innerHTML = badge(unreadMsgs);
    const unreadAll = items.filter(x => x.unread).length;
    document.title = (unreadAll ? `(${unreadAll}) ` : '') + 'Direct Line · Client Portal';
  }

  // ---------- routing ----------
  function route() {
    panel?.close();
    if (S.me?.termsRequired) return;
    const [hashPath,query='']=location.hash.replace(/^#\/?/,'').split('?');
    const [r,id]=hashPath.split('/');
    const selected=new URLSearchParams(query).get('store');if(selected!==null){S.storeId=Number(selected)||0;if(S.storeId&&!S.stores.some(s=>s.id===S.storeId))S.storeId=0;store.set('dl-client-store-'+S.me.id,S.storeId);}
    if (r === 'import') { location.replace('#/home'); return; }
    S.route = ROUTES[r] ? r : 'home'; S.id = id ? Number(id) : null;
    S.payOpen = S.route === 'payments' && new URLSearchParams(query).get('pay') === '1';
    // Payments sections (Erwin, 5 Nov 2026: "hard to scroll very long"): #/payments?tab=history opens that section.
    if (S.route === 'payments') { const tab = new URLSearchParams(query).get('tab'); if (S.payOpen) S.payTab = 'pay'; else if (tab) S.payTab = tab; }
    if (S.route === 'edit' && !S.orders.some(o => o.id === S.id && editable(o))) { location.hash = '#/orders'; return; }
    // Admin preview is view only: no forms for adding or editing orders.
    if (S.me?.preview && ['new', 'edit'].includes(S.route)) { location.hash = '#/home'; return; }
    document.body.classList.remove('menu-open');
    $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === S.route || (S.route === 'edit' && a.dataset.nav === 'orders')));
    // More (phone bottom bar, 9 Dec 2026) is marked on the pages that live in the menu: stores, products, guides, terms.
    $$('[data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === S.route || (a.dataset.tab === 'more' && !['home', 'orders', 'new', 'edit', 'messages', 'payments'].includes(S.route))));
    $$('[data-title]').forEach(e => { e.textContent = ROUTES[S.route].title; });
    $$('[data-sub]').forEach(e => { e.textContent = ROUTES[S.route].sub; });
    $('.phone-title').hidden = S.route === 'home'; // Home opens with its own greeting
    $('.new-btn').hidden = S.route === 'new' || S.route === 'edit' || S.route === 'home';
    renderView();
    if (S.route === 'messages' && S.id) openOrder(S.id, 'chat');
    scrollTo({ top: 0 });
  }
  const go = path => { location.hash = '#/' + path; };
  function renderView(soft) {
    const view = $('#view');
    if(soft && S.route==='products' && ($('#product-form')?.dataset.dirty || document.activeElement?.matches?.('[data-pq]')))return;
    if (soft && S.route === 'payments' && !S.pdRedraw && ($('#transfer-form')?.dataset.dirty || $('#billing-form')?.dataset.dirty)) return;
    if(soft && S.route==='stores' && [...document.querySelectorAll('[data-client-store-form]')].some(f=>f.dataset.dirty))return;
    if (soft && S.route === 'orders' && $('[data-orders-list]')) {const sw=$('[data-store-switcher]');if(sw)sw.outerHTML=storeSwitcher(); renderChips(); renderOrdersList(); return; }
    if (!soft && S.route === 'products' && !S.me.preview) { S.productsSeenBefore = store.get(productsSeenKey(), 0); store.set(productsSeenKey(), Math.floor(Date.now() / 1000)); }
    view.innerHTML = { home: viewHome, orders: viewOrders, new: viewForm, edit: viewForm, messages: viewMessages, payments: viewPayments, products:viewProducts, stores:viewStores, guides: viewGuides, terms: viewTerms }[S.route]();
    if(['home','orders','payments'].includes(S.route))view.insertAdjacentHTML('afterbegin',storeSwitcher());
    if (soft) view.querySelectorAll(':scope > *').forEach(el => { el.style.animation = 'none'; });
    mountClientChart();
    ({ orders: bindOrders, new: bindForm, edit: bindForm, terms: bindTerms, payments: bindPayments, products:bindProducts, stores:bindStores })[S.route]?.();
    if (S.route === 'products' && S.openProductId) { const id = S.openProductId; S.openProductId = null; openProduct(id); }
  }
  const empty = (icon, title, text, extra = '') => `<div class="empty"><span class="empty-ic">${ic(icon)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${extra}</div>`;

  // ---------- subscription banner (first month free, then monthly) ----------
  const fmtDay = iso => { const d = new Date(iso + 'T12:00:00Z'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const shekels = n => (Number(n) % 1 ? Number(n).toFixed(2) : String(Number(n))) + ' ₪';
  function subBanner(sub) {
    if (!sub || !sub.status || sub.status === 'cancelled') return '';
    const price = `<b>${shekels(sub.price)} / month</b>`;
    if (sub.status === 'trial' && sub.trialEnd && !sub.trialEnded) {
      const left = sub.trialDaysLeft, days = left === 0 ? 'last day today' : `${left} day${left === 1 ? '' : 's'} left`;
      return `<section class="sub-banner"><span class="sub-tag">First month free</span><p>Your free month runs until <b>${fmtDay(sub.trialEnd)}</b> (${days}). After that the subscription is ${price}.</p></section>`;
    }
    if (sub.status === 'trial' && sub.trialEnded) return `<section class="sub-banner due"><span class="sub-tag">Free month ended</span><p>Your free month ended on <b>${fmtDay(sub.trialEnd)}</b>. The subscription is ${price}. Questions? <a href="#/messages">Message us</a>.</p></section>`;
    // On the bill (18 Nov 2026): added to the bill every month, so nothing to do apart from paying the bill.
    if (sub.status === 'bill') return `<section class="sub-banner ok"><span class="sub-tag">Subscription</span><p>${sub.trialEnd && sub.trialEnded ? `Your free month ended on <b>${fmtDay(sub.trialEnd)}</b>. ` : ''}The subscription (${price}) is added to your bill every month. Questions? <a href="#/messages">Message us</a>.</p></section>`;
    if (sub.status === 'overdue') return `<section class="sub-banner due"><span class="sub-tag">Payment due</span><p>Your subscription payment (${price}) is due. Questions? <a href="#/messages">Message us</a>.</p></section>`;
    if (sub.status === 'active') return `<section class="sub-banner ok"><span class="sub-tag">Subscription active</span><p>${price}${sub.lastPayment ? ` · last payment ${fmtDay(sub.lastPayment)}` : ''}</p></section>`;
    return '';
  }

  // ---------- home ----------
  // "Your money" (Erwin, 29 Oct 2026: "all money matters should be clearly seen first even at home"): the account's
  // balance, what was billed and paid, and the cancellation fees and credit, at the top of Home. Account-wide, like
  // the Payments page; every tile opens Payments for the details.
  function moneyNow() {
    // Cancellation tiles show only while a fee is owed or credit is left (Erwin, 6–7 Nov 2026: settled money clears).
    // One result here (12 Nov 2026): a second "Credit left" tile showed a different credit than the hero; the full
    // statement is on Payments.
    const s = S.me.summary, credit = s.outstanding < 0, n = (k, one, many) => `<b data-no-i18n>${k}</b> <span>${k === 1 ? one : many}</span>`;
    const tile = (cls, label, value, note, tone = '') => `<a class="mn-tile ${cls}" href="#/payments"><small>${label}</small><strong class="${tone}" data-no-i18n>${value}</strong><em>${note}</em></a>`;
    return `<section class="card card-pad money-now" data-money-now><div class="mn-head"><h3 class="sec-title">Your money</h3><a class="link" href="#/payments">Payments details</a></div><div class="mn-grid">
      ${tile('hero', credit ? 'Credit on your account' : 'Balance due', money(Math.abs(s.outstanding)), credit ? 'It counts toward your next orders' : s.outstanding > 0 ? 'Please send this to Direct Line' : 'You’re all paid up')}
      ${tile('', 'Total billed', money(s.billed), s.parts && s.parts.subscription > 0 ? (s.parts.fees > 0 ? 'Orders, fees and subscription' : 'Orders and subscription') : s.parts && s.parts.fees > 0 ? 'Orders and cancellation fees' : n(window.DLPayOrders.billedCount(S.orders, S.adjustments), 'order', 'orders'))}
      ${tile('', 'Paid', money(s.paid), n(S.payments.length, 'payment', 'payments'), 'pos')}
    </div></section>`;
  }
  function viewHome() {
    const me = S.me, range=homeRange(), stats=window.DLClientStoreMath.performance(S.stores,S.orders,S.adjustments,range),selected=S.storeId?stats.rows.find(s=>s.id===S.storeId):stats.totals, s={...me.summary,orders:selected?.orders||0,billed:selected?.billed||0,clientProfit:selected?.profit||0};
    const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    // "In progress" and "latest orders" describe the account now, not the selected period: an order sent last
    // month that is still being processed counts, and older orders are never shown as "no orders yet".
    const all = storeOrders(), active = all.filter(inProgress).length;
    const credit = s.outstanding < 0;
    const items = noteItems().filter(x=>(!S.storeId||S.orders.some(o=>o.id===x.orderId&&o.storeId===S.storeId)) && x.time/1000>=Date.parse(range.from+'T00:00:00Z')/1000 && x.time/1000<Date.parse(range.to+'T23:59:59Z')/1000).slice(0,4); // 3 orders + 4 updates keep Home short (7 Nov 2026); See all opens the rest
    const newbie = me.summary.orders < 3;
    return `
      <section data-home-hello class="tw:flex tw:items-end tw:justify-between tw:gap-5 tw:flex-wrap"><div><h2 class="tw:mt-2 tw:text-[clamp(26px,3vw,36px)] tw:font-semibold tw:tracking-[-.02em]">${hello}, <span class="tw:text-gold"><bdi>${esc((me.name || '').split(' ')[0] || me.username)}</bdi></span></h2><p class="tw:m-0 tw:mt-1 tw:text-muted">${all.length ? `You have ${active} order${active === 1 ? '' : 's'} in progress.` : 'Send us your first order to get started.'}</p></div>
        <div class="hello-actions tw:flex tw:gap-2 tw:flex-wrap tw:max-md:hidden"><a class="btn btn-primary btn-big" href="#/new">${ic('plus')}Send a new order</a></div></section>
      ${payStrip()}
      ${guideHomeCard()}
      ${subBanner(me.subscription)}
      ${moneyNow()}
      ${window.DLClientStoreUI.periodFields(S.period,S.from,S.to,window.DLClientStoreMath.monthsOf(S.orders))}
      ${!S.storeId&&S.stores.length>1?`<section class="card card-pad"><h3 class="sec-title">Performance by store</h3>${window.DLClientStoreUI.table(stats)}</section>`:''}
      ${newbie ? `<section class="card card-pad"><h3 class="tw:m-0 tw:mb-3.5 tw:text-17">How it works</h3>
        <ol class="tw:grid tw:grid-cols-3 tw:gap-3.5 tw:m-0 tw:p-0 tw:list-none tw:max-[901px]:grid-cols-1">
          <li class="tw:flex tw:gap-3 tw:items-start tw:p-3.5 tw:border tw:border-solid tw:border-line tw:rounded-2xl tw:bg-surface-2"><b class="tw:flex-none tw:grid tw:place-items-center tw:size-[30px] tw:rounded-full tw:bg-gold tw:text-(--on-gold) tw:text-14">1</b><div><strong class="tw:block tw:mb-[3px] tw:text-[14.5px]">Send us the order</strong><span class="tw:text-muted tw:text-[13.5px] tw:leading-[1.45]">Had a sale in your store? Click “Send a new order” and fill in what your customer bought and where to ship it.</span></div></li>
          <li class="tw:flex tw:gap-3 tw:items-start tw:p-3.5 tw:border tw:border-solid tw:border-line tw:rounded-2xl tw:bg-surface-2"><b class="tw:flex-none tw:grid tw:place-items-center tw:size-[30px] tw:rounded-full tw:bg-gold tw:text-(--on-gold) tw:text-14">2</b><div><strong class="tw:block tw:mb-[3px] tw:text-[14.5px]">We pack and ship it</strong><span class="tw:text-muted tw:text-[13.5px] tw:leading-[1.45]">We buy the product, ship it to your customer and add the tracking number here.</span></div></li>
          <li class="tw:flex tw:gap-3 tw:items-start tw:p-3.5 tw:border tw:border-solid tw:border-line tw:rounded-2xl tw:bg-surface-2"><b class="tw:flex-none tw:grid tw:place-items-center tw:size-[30px] tw:rounded-full tw:bg-gold tw:text-(--on-gold) tw:text-14">3</b><div><strong class="tw:block tw:mb-[3px] tw:text-[14.5px]">Pay your balance</strong><span class="tw:text-muted tw:text-[13.5px] tw:leading-[1.45]">We add the order total to your balance. Payment by bank transfer.</span></div></li>
        </ol>
        <div class="tw:flex tw:flex-wrap tw:gap-2.5 tw:mt-4"><a class="btn btn-primary btn-big tw:max-[901px]:flex-[1_1_100%] tw:max-[901px]:justify-center" href="#/new">${ic('plus')}Send a new order</a></div></section>` : ''}
      ${statCardsHTML()}
      <div data-home-grid class="tw:grid tw:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] tw:gap-4 tw:max-lg:grid-cols-1">
        <section class="card tw:col-span-full"><div class="card-head"><h3>Your latest orders</h3><a class="link" href="#/orders">See all ${all.length ? '(' + all.length + ')' : ''}</a></div>
          ${all.length ? `<div class="table-wrap">${ordersTable(all.slice(0, 3), true)}</div>` : empty('orders', 'No orders yet', 'When you get a sale in your store, send it to us here. We take care of the rest.', '<a class="btn btn-primary" href="#/new">Send a new order</a>')}
        </section>
        <section class="card tw:col-span-full"><div class="card-head"><h3>Latest updates</h3><button type="button" class="link" data-open-bell>See all</button></div>
          ${items.length ? `<div data-home-feed class="tw:grid tw:px-2.5 tw:pt-2 tw:pb-3">${items.map(x => `<button type="button" class="tw:grid tw:grid-cols-[36px_1fr] tw:gap-3 tw:items-start tw:px-3 tw:py-2.5 tw:border-0 tw:rounded-xl tw:bg-transparent tw:text-start tw:cursor-pointer tw:hover:bg-surface-2" ${x.go ? `data-go-note="${x.go}"` : x.product ? 'data-product-note="1"' : x.invoice ? 'data-invoice-note="1"' : `data-open-order="${x.orderId}"`} data-focus="${x.focus || ''}" data-note="${x.id}"><span class="dln-ic t-${x.tone} tw:size-9!">${N.icon(x.icon)}</span><span class="tw:grid tw:min-w-0"><b class="tw:block tw:text-14 tw:font-semibold${x.unread ? ' tw:after:inline-block tw:after:size-[7px] tw:after:ms-[7px] tw:after:rounded-full tw:after:bg-gold tw:after:align-middle' : ''}">${esc(x.title)}</b><span class="tw:block tw:text-muted tw:text-13 tw:truncate">${esc(x.text)}</span><time class="tw:block tw:text-dim tw:text-12">${esc(N.timeAgo(x.time))}</time></span></button>`).join('')}</div>`
            : empty('bell', 'No updates yet', 'When we change an order’s status or reply to you, it shows up here.')}
        </section>
        <section class="card card-pad mc tw:col-span-full" data-client-chart></section>
      </div>`;
  }

  // ---------- earnings block: the same cards and profit chart on Home and on Orders ----------
  function earnedNumbers() {
    const range = homeRange(), stats = window.DLClientStoreMath.performance(S.stores, S.orders, S.adjustments, range);
    const selected = S.storeId ? stats.rows.find(x => x.id === S.storeId) : stats.totals;
    return { range, stats, selected, s: { ...S.me.summary, orders: selected?.orders || 0, billed: selected?.billed || 0, clientProfit: selected?.profit || 0 } };
  }
  function statCardsHTML() {
    const me = S.me, { selected, s } = earnedNumbers(), active = storeOrders().filter(inProgress).length;
    return `<section class="stats stats-3">
        <div class="stat hero"><span class="stat-ic">${ic('wallet')}</span><small>${S.storeId?'Billed for this store':'Billed in selected period'}</small><strong>${money(s.billed)}</strong><em><span>Overall account balance</span>: ${money(me.summary.outstanding)}</em></div>
        <div class="stat" style="--tone:var(--blue)"><span class="stat-ic">${ic('orders')}</span><small>Orders in progress</small><strong>${active}</strong><em>${s.orders} order${s.orders === 1 ? '' : 's'} in total</em></div>
        <div class="stat" style="--tone:var(--gold)"><span class="stat-ic">${ic('chart')}</span><small>Your profit</small><strong class="${s.clientProfit < 0 ? 'neg' : ''}">${money(s.clientProfit)}</strong><em>What you earned after Etsy fees, minus our bill</em>${selected && (selected.missingSalePrice || selected.otherCurrency) ? `<small data-profit-of>From ${selected.orders - selected.missingSalePrice - selected.otherCurrency} of ${selected.orders} orders</small>` : ''}${selected?.missingSalePrice ? `<small><b data-no-i18n>${selected.missingSalePrice}</b> <span>orders missing Etsy earnings</span></small>` : ''}${selected?.otherCurrency ? `<small><b data-no-i18n>${selected.otherCurrency}</b> <span>orders in other currencies not counted</span></small>` : ''}</div>
      </section>`;
  }
  // 29 Oct 2026 (Erwin: "remove duplicate graphs that shows the same thing even if you go to other sections"): the
  // Orders page has only the orders; the store table, cards and charts live on Home. The old "Profit over selected
  // period" bars are gone too: Money by month shows the profit.
  // Money by month (Erwin, 27 Oct 2026: "upgrade their graphs"): what the client earned on Etsy, our bill, their profit
  // and what they paid us, per order month, for the shop picked at the top (payments are for the whole account, so
  // that line shows only with All stores). Same math as the cards: cancelled orders and other currencies left out.
  function mountClientChart() {
    const el = $('[data-client-chart]'); if (!el) return;
    const M = window.DLClientStoreMath, c = n => Math.round(n) / 100, by = new Map(), at = k => { if (!by.has(k)) by.set(k, { month: k, earned: 0, billed: 0, profit: 0, paid: 0 }); return by.get(k); };
    for (const o of storeOrders()) { if (o.status === 'cancelled') continue; const r = at(M.dateKey(o).slice(0, 7)), e = (o.currency || 'USD') === 'USD' ? M.earnedCents(o) : null; r.billed += Math.round(Number(o.price || 0) * 100); if (e != null) { r.earned += e; r.profit += e - Math.round(Number(o.price || 0) * 100); } }
    // Cancellation fees and other bill changes count against the order's month, as in the cards above.
    const mine = new Map(storeOrders().map(o => [o.id, o]));
    for (const a of S.adjustments) { const o = mine.get(a.orderId); if (!o) continue; const r = at(M.dateKey(o).slice(0, 7)), v = Math.round(Number(a.amount || 0) * 100); r.billed += v; r.profit -= v; }
    if (!S.storeId) for (const p of S.payments) at(new Date(p.paidAt * 1000).toISOString().slice(0, 7)).paid += Math.round(p.amount * 100);
    const months = [...by.values()].map(r => ({ month: r.month, earned: c(r.earned), billed: c(r.billed), profit: c(r.profit), paid: c(r.paid) }));
    window.DLMoneyChart.mount(el, { title: 'Money by month', key: 'dl-client-money-' + S.me.id, months, money, series: [
      { key: 'earned', label: 'Earned on Etsy', tone: 'var(--mc-gold)', note: 'What you earned on your orders after Etsy’s fees' },
      { key: 'billed', label: 'Our bill', tone: 'var(--mc-blue)', note: 'What Direct Line billed you for these orders' },
      { key: 'profit', label: 'Your profit', tone: 'var(--mc-teal)', note: 'Earned minus our bill (orders with Etsy earnings filled in)' },
      ...(S.storeId ? [] : [{ key: 'paid', label: 'You paid us', tone: 'var(--mc-orange)', note: 'Payments we received from you' }])] });
  }

  // Unread notifications per order: the "new" dot, the update tags and the "Updates first" sort (2 Nov 2026).
  let newByOrder = new Map();
  function refreshNew() { newByOrder = new Map(); for (const x of noteItems()) if (x.unread && x.orderId) { if (!newByOrder.has(x.orderId)) newByOrder.set(x.orderId, []); newByOrder.get(x.orderId).push(x); } return newByOrder; }
  const unreadOrderIds = () => new Set(refreshNew().keys());
  const lastNewNote = o => Math.max(0, ...(newByOrder.get(o.id) || []).map(x => x.time));
  // One tag per kind of change, newest first (×2 when it happened more than once).
  function updateTags(o) {
    const seen = new Map();
    // "Now Delivered" next to the Delivered pill says the same thing twice: the pill is enough (the dot still marks the update).
    const same = noteTag({ kind: 'status', detail: o.status })[0];
    for (const x of (newByOrder.get(o.id) || []).slice().sort((a, b) => b.time - a.time)) { const [label, tone] = x.tag; if (label === same) continue; const y = seen.get(label); if (y) y.n++; else seen.set(label, { tone, n: 1 }); }
    return seen.size ? `<span class="upd-tags">${[...seen].map(([label, y]) => `<span class="upd-tag t-${y.tone}">${esc(label)}${y.n > 1 ? `<span data-no-i18n> ×${y.n}</span>` : ''}</span>`).join('')}</span>` : '';
  }
  function ordersTable(list, compact) {
    const fresh = unreadOrderIds(), byChanged = window.DL.sortKey('portal-orders-2', ORDER_SORTS).startsWith('changed'); // date under the status
    // Status must be on screen without scrolling sideways (QA 19 Nov 2026): Earned and Profit are left out while the client has
    // not entered a single Etsy number, columns are tighter, and Customer / Destination give way on narrower screens (ui: orders-tbl).
    const noEarn = !S.orders.some(o => earnedOf(o) != null);
    return `<table class="tbl stack orders-tbl${noEarn ? ' no-earn' : ''}"><thead><tr><th>Order</th><th class="col-cust">Customer</th><th>Store</th>${compact ? '' : '<th class="col-dest">Destination</th><th>Tracking</th>'}<th class="num col-earn col-earned" title="What you earned on Etsy after Etsy’s fees">Earned</th><th class="num" title="What you pay Direct Line">Cost</th><th class="num col-earn" title="Earned minus cost">Profit</th><th>Status</th><th class="hide-sm"></th></tr></thead><tbody>
      ${list.map(o => `<tr class="click${fresh.has(o.id) ? ' is-new' : ''}" data-open-order="${o.id}" tabindex="0">
        <td class="wide" data-sort-value="${Number(o.createdAt) || 0}"><div class="ord-ref">${o.photos?.length ? `<img class="ord-thumb" src="${photoUrl(o.id, o.photos[0].id, true)}" alt="" loading="lazy">` : `<span class="ord-ic t-${o.status}">${ic('orders')}</span>`}<span class="t-main"><b>${esc(orderName(o))}${fresh.has(o.id) ? '<span class="dot-new" title="Updated"></span>' : ''}</b><small title="${esc(window.DL.displayTime(o.createdAt))}">${esc(fullDate(o.createdAt))}</small>${updateTags(o)}</span></div></td>
        <td data-label="Customer" class="col-cust"><span data-no-i18n>${esc(o.buyerName) || '—'}</span></td>
        <td data-label="Store">${window.DLClientStoreUI.label(S.stores.find(s=>s.id===o.storeId))}</td>${compact ? '' : `<td data-label="Destination" class="hide-sm col-dest">${esc(place(o.destination))}</td>
        <td data-label="Tracking"${o.trackingNumber ? '' : ' class="empty-sm"'}>${o.trackingNumber ? `<span class="tracking">${esc(o.trackingNumber)}</span>${o.courier ? `<br><small class="dim" data-no-i18n>${esc(o.courier)}</small>` : ''}${UI.notShippedYet(o) ? '<small class="ship-warn">Not shipped yet</small>' : ''}` : '<span class="dim">Not yet</span>'}</td>`}
        <td data-label="Earned" class="num col-earn col-earned${earnedOf(o) == null ? ' empty-sm' : ''}">${earnedCell(o)}</td>
        <td data-label="Cost" class="num">${o.status === 'cancelled' ? '<span class="dim">—</span>' : !o.priced ? '<span class="dim">Pending</span>' : `<b>${money(o.price)}</b>`}${window.DLPayOrders.tag(o, S.adjustments, true)}</td>
        <td data-label="Profit" class="num col-earn ${profitOf(o) > 0 ? 'pos' : profitOf(o) < 0 ? 'neg' : ''}${profitOf(o) == null ? ' empty-sm' : ''}">${profitCell(o)}</td>
        <td data-label="Status" data-sort-value="${STATUSES.indexOf(o.status)} ${o.status}">${UI.pill(o.status)}${byChanged ? `<small class="st-when" data-no-i18n>${window.DL.shortTime(o.statusChangedAt || o.createdAt)}</small>` : ''}${UI.delayTag(o)}${UI.revTag(o)}</td>
        <td class="num hide-sm">${o.messages ? `<span class="msg-count${o.unreadMessages ? ' unread' : ''}" title="Messages">${ic('chat')}${o.unreadMessages || o.messages}</span> ` : ''}${UI.svg(P.chev).replace('<svg', '<svg class="chev"')}</td>
      </tr>`).join('')}</tbody></table>`;
  }
  // Orders page (Erwin, 28 Oct 2026: "he cant even properly sort out the orders"): the list and its filters come first;
  // the earnings (store table, cards, profit chart) are folded below it and closed until the client opens them.
  // No unpaid strip here (5 Nov 2026): it is on Home and Payments; the "Not paid" chip filters the unpaid orders.
  const viewOrders = () => `<div class="toolbar"><div class="chips" data-chips></div><label class="search"><span class="sr">Search orders</span>${ic('search')}<input type="search" placeholder="Search order, product, customer…" value="${esc(S.q)}" data-q></label><span data-period-slot></span>${sortPick('portal-orders-2', ORDER_SORTS)}<button type="button" class="btn btn-sm" data-excel-export title="An Excel file with the orders on screen, their prices and a Paid column (Yes / No)">${ic('doc')}Export to Excel</button></div>
      <section class="card" data-orders-list></section>`;
  const isUnpaid = o => window.DLPayOrders.owes(o, S.adjustments);
  // "Cost revisions": every order the client asked a cost revision on (waiting or answered).
  const hasRevision = o => !!UI.revTag(o);
  const byFilter = (o, f) => f === 'all' || (f === 'updates' ? newByOrder.has(o.id) : f === 'unpaid' ? isUnpaid(o) : f === 'revision' ? hasRevision(o) : o.status === f);
  // The week / month picker (19 Nov 2026): an order belongs to the day it was sent to us; the chip counts follow it.
  const periodOrders = () => storeOrders().filter(o => window.DLPeriod.match(o.createdAt, S.ordersPeriod));
  const periodOpts = () => window.DLi18n?.lang === 'he' ? { t: window.DLi18n.t, locale: 'he-IL' } : { locale: 'en-GB' };
  function renderPeriod() { const el = $('[data-period-slot]'); if (el) el.innerHTML = window.DLPeriod.html(S.ordersPeriod, S.orders.map(o => o.createdAt), periodOpts()); }
  function renderChips() {
    refreshNew();
    const c = st => periodOrders().filter(o => byFilter(o, st)).length;
    // Shipped is always there, like in admin (29 Oct 2026), even before anything ships.
    $('[data-chips]').innerHTML = ['all', 'updates', 'unpaid', ...STATUSES, 'revision'].filter(st => st === 'all' || st === 'shipped' || c(st) || st === S.filter)
      .map(st => `<button type="button" class="chip${S.filter === st ? ' on' : ''} t-${st}" data-filter="${st}" aria-pressed="${S.filter === st}">${st !== 'all' ? '<i class="dot"></i>' : ''}${st === 'all' ? 'All' : st === 'updates' ? 'New updates' : st === 'unpaid' ? 'Not paid' : st === 'revision' ? 'Cost revisions' : UI.LABEL[st]} <span>${c(st)}</span></button>`).join('');
  }
  // The orders on screen: store, status chip, search and sort (also what "Export to Excel" exports).
  function shownOrders() {
    refreshNew();
    const q = S.q.toLowerCase();
    return sortList(periodOrders().filter(o => byFilter(o, S.filter)
      && (!q || [o.orderRef, o.trackingNumber, o.itemTitle, o.sku, o.buyerName, o.notes, o.destination, place(o.destination),S.stores.find(s=>s.id===o.storeId)?.name].join(' ').toLowerCase().includes(q))), 'portal-orders-2', ORDER_SORTS);
  }
  // "Export to Excel": the orders on screen as an .xlsx with prices, a Yes / No "Paid" column and paid / not paid totals.
  function exportOrdersToExcel() {
    const list = shownOrders(); if (!list.length) { N.popup({ icon: 'alert', title: 'No orders to export' }); return; }
    const he = window.DLi18n?.lang === 'he', t = he ? window.DLi18n.t : s => s;
    const storeName = S.storeId ? S.stores.find(s => s.id === S.storeId)?.name : t('All stores');
    const parts = [storeName, S.filter === 'all' ? t('All statuses') : S.filter === 'unpaid' ? t('Not paid') : t(UI.LABEL[S.filter]), S.q ? `"${S.q}"` : '', [t('Exported'), new Date().toLocaleDateString('en-GB')]].filter(Boolean);
    const blob = window.DLExcelExport.orders({ title: t('Orders') + ' — ' + S.me.name, subtitle: parts.map(p => Array.isArray(p) ? p.join(' ') : p).join(' · '), orders: list, statusLabel: s => t(UI.LABEL[s] || s), t, rtl: he });
    window.DLExcelExport.download(blob, `Direct-Line-orders-${localDay()}.xlsx`);
  }
  // Several parcels arrived (portal review, 28 Oct 2026): on the Shipped filter the client ticks the orders their
  // customers received and marks them delivered at once (the same action as one order's "Mark as delivered").
  function bulkDelivered(list) {
    const shipped = list.filter(o => o.status === 'shipped'); if (S.filter !== 'shipped' || shipped.length < 2 || S.me.preview) return '';
    return `<details class="card card-pad bulk-deliver" data-bulk-deliver><summary><b>Mark several as delivered</b><small class="muted">Tick the orders your customers received.</small></summary>
      <form data-bulk-form><div class="po-list">${shipped.map(o => `<label class="po-row"><input type="checkbox" name="id" value="${o.id}"><span class="po-main"><b data-no-i18n>${esc(orderName(o))}</b><small data-no-i18n>${esc(o.buyerName || '')}${o.trackingNumber ? ' · ' + esc(o.trackingNumber) : ''}</small></span></label>`).join('')}</div>
      <div class="form-actions"><button type="submit" class="btn btn-primary" data-bulk-go disabled>Mark as delivered</button><p class="form-msg" data-bulk-msg role="status"></p></div></form></details>`;
  }
  // Long lists show the first rows, then "Show N more" (Erwin, 7 Nov 2026: shorter screens; 100+ orders made Orders
  // 22,000 px long on a phone). Search, filters, counts and the Excel file still use every order. S.shown keeps how many
  // rows a list shows until its filter, search or store changes.
  const LIST_PAGE = { orders: 30, products: 20 };
  const listShown = (k, sig) => { const sh = S.shown ||= {}; if (sh[k]?.sig !== sig) sh[k] = { sig, n: LIST_PAGE[k] }; return sh[k].n; };
  const listMore = (k, shown, n) => n > shown ? `<div class="list-more" data-list-more-bar="${k}"><button type="button" class="btn btn-sm" data-list-more="${k}"><span>Show ${Math.min(LIST_PAGE[k], n - shown)} more</span></button><small class="dim">${shown} of ${n} shown</small></div>` : '';
  function renderOrdersList() {
    const all = shownOrders(), list = all.slice(0, listShown('orders', [S.filter, S.q, S.storeId, S.ordersPeriod.k, S.ordersPeriod.from, S.ordersPeriod.to].join('|')));
    $('[data-orders-list]').innerHTML = list.length ? `${bulkDelivered(all)}<div class="table-wrap">${ordersTable(list)}</div>${listMore('orders', list.length, all.length)}`
      : S.orders.length ? empty('search', 'No orders match', S.ordersPeriod.k !== 'all' ? 'Try another search, status or period.' : 'Try another search or status.') : empty('orders', 'No orders yet', 'Add your first order and we’ll take it from there.', '<a class="btn btn-primary" href="#/new">New order</a>');
  }
  function bindOrders() { renderPeriod(); renderChips(); renderOrdersList(); }

  // ---------- order drawer ----------
  let chatCtl = null, drawerEvents = [];
  function openOrder(id, focus) {
    const o = S.orders.find(x => x.id === Number(id));
    if (!o) return;
    const d = UI.getDrawer();
    chatCtl?.destroy(); drawerEvents = [];
    d.foot.dataset.confirm = '';
    d.onClose = () => { chatCtl?.destroy(); chatCtl = null; };
    d.open(o.id);
    d.save = () => ({ label: orderName(o), restore: () => openOrder(o.id) });
    d.body.innerHTML = '<div data-d-info style="display:grid;gap:16px"></div><section><h3 class="sec-title">Messages with Direct Line</h3><div data-d-chat></div></section>';
    fillDrawer(o);
    chatCtl = UI.chat($('[data-d-chat]', d.body), { orderId: o.id, role: 'client', readOnly:!!(S.me.preview || S.me.acting), onLoad: data => {
      drawerEvents = data.events || [];
      const cur = S.orders.find(x => x.id === o.id);
      const hadUnread=cur?.unreadMessages,oldCount=cur?.messages;UI.syncConversation(cur,data);
      if (cur && hadUnread) { cur.unreadMessages = 0; updateChrome(); if (S.route !== 'new' && S.route !== 'edit') renderView(true); }
      if(cur && oldCount!==cur.messages){updateChrome();if(S.route==='messages')renderView(true);}
      if (cur && d.isOpen && d.key === cur.id) fillDrawer(cur, true);
    } });
    // Opening an order marks its notifications as read.
    noteItems().filter(x => x.orderId === o.id && x.unread).forEach(x => reads().add(x.id));
    store.set(readKey(), [...reads()].slice(-300)); updateChrome();
    if (S.route === 'home' || S.route === 'orders') renderView(true);
    if (focus === 'chat') setTimeout(() => { $('[data-d-chat]', d.body)?.scrollIntoView({ block: 'start' }); chatCtl?.focus(); }, 320);
  }
  function fillDrawer(o, keepFoot) {
    if(keepFoot && ($('#claim-form')?.dataset.dirty || $('#customer-form')?.dataset.dirty || $('#numbers-form')?.dataset.dirty))return;
    const d = UI.getDrawer();
    d.head.innerHTML = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><h2>${esc(orderName(o))}</h2>${UI.pill(o.status)}${UI.delayTag(o)}</div><p>Added ${esc(fullDate(o.createdAt))} · to ${esc(place(o.destination))}</p>`;
    $('[data-d-info]', d.body).innerHTML = `
      <section class="card card-pad">${UI.delayNote(o)}${UI.cancelDeclinedNote(o)}${UI.tracker(o, drawerEvents)}</section>
      <section class="card card-pad"><h3 class="sec-title">Tracking</h3>${o.trackingNumber
        ? `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="tracking" style="font-size:16px;font-weight:600">${esc(o.trackingNumber)}</span>${o.courier ? `<span class="courier-tag"><small>Courier</small> <b data-no-i18n>${esc(o.courier)}</b></span>` : ''}<span style="flex:1"></span><button type="button" class="btn btn-sm" data-copy="${esc(o.trackingNumber)}">${ic('copy')}Copy</button><a class="btn btn-sm" href="${trackingUrl(o.trackingNumber)}" target="_blank" rel="noopener">${ic('ext')}Track parcel</a></div>${UI.notShippedYet(o) ? '<p class="ship-warn-box"><b>Not shipped yet.</b> <span>Please don’t add this tracking number to Etsy until the status here says Shipped.</span></p>' : ''}`
        : '<p class="muted" style="margin:0">No tracking number yet. Direct Line will add it after the parcel ships.</p>'}</section>
      <section class="card card-pad"><h3 class="sec-title">Sale &amp; cost</h3><div class="money-rows">
        <div class="total"><span>Customer paid</span><span>${o.sellingPrice == null ? '<span class="dim">Not entered</span>' : esc(customerPaid(o))}</span></div>
        <div><span>Etsy fee</span><span>${o.etsyFee == null ? '<span class="dim">Not entered</span>' : `-${esc(o.currency || 'USD')} ${Number(o.etsyFee).toFixed(2)}`}</span></div>
        <div class="total"><span>You earned <small class="dim">after Etsy fees</small></span><span>${earnedOf(o) == null ? '<span class="dim">Not entered</span>' : esc(money2(earnedOf(o), o))}</span></div>
        <div><span>Total you pay</span><span>${!o.priced ? 'Pending Direct Line' : money(o.price)}</span></div>
        ${(st => st ? `<div><span>Payment</span><span>${o.status === 'cancelled' && o.paymentId ? '<span class="pay-tag refunded">Refunded</span>' : st === 'paid' ? `<span class="pay-tag paid">Paid</span> ${o.paidFromCredit && !o.paymentId ? '<small class="dim">from your cancellation credit</small>' : `<small class="dim" data-no-i18n>${esc(window.DL.isoDay(o.paidAt))}</small>`}` : st === 'held' ? `<span class="pay-tag held">Waiting for final price</span> <small class="dim">not due yet</small>` : st === 'unpaid' ? (o.coveredByCredit ? '<span class="pay-tag credit">Covered by credit</span> <small class="dim">nothing to send for this order</small>' : '<span class="pay-tag unpaid">Not paid yet</span>') : '<span class="dim">No bill yet</span>'}</span></div>` : '')(window.DLPayOrders.state(o, S.adjustments))}${o.hold && o.status !== 'cancelled' && !o.paymentId ? `<div class="full hold-note"><span>Why</span><span><bdi dir="auto">${esc(o.hold.reason)}</bdi>${o.hold.until ? ` <small class="dim"><span>expected</span> <span data-no-i18n>${esc(window.DL.isoDay(o.hold.until))}</span></small>` : ''}</span></div>` : ''}
        ${o.priced && o.quotedUnitPrice != null ? `<div><span><span>Per item</span> <small class="dim" data-no-i18n>× ${esc(o.quantity || 1)}</small></span><span>${money(o.quotedUnitPrice)}</span></div>${o.quotedShipping != null ? `<div><span>Shipping per order</span><span>${money(o.quotedShipping)}</span></div>` : ''}` : o.priced ? `<div><span><span>Per item</span> <small class="dim" data-no-i18n>× ${esc(o.quantity || 1)}</small></span><span>${money(Math.round(o.price / (o.quantity || 1) * 100) / 100)}</span></div>` : ''}
        ${profitOf(o) == null ? '' : `<div><span>Your profit</span><span class="${profitOf(o) > 0 ? 'pos' : profitOf(o) < 0 ? 'neg' : ''}"><b>${money(profitOf(o))}</b></span></div>`}</div>
        ${o.priced && earnedOf(o) == null && o.status !== 'cancelled' ? '<p class="note" style="margin:10px 0 0">Add the Etsy fee, or what Etsy says you earned, to see your profit.</p><button type="button" class="btn btn-sm" data-open-numbers style="margin-top:8px">Add your numbers</button>' : o.priced && notUsd(o) && o.status !== 'cancelled' ? '<p class="note" style="margin:10px 0 0">Profit is only worked out for orders in USD, so this order is not in your profit totals.</p>' : ''}${o.priced || o.revision ? revisionBlock('order', o, o.priced && !['cancelled', 'cancellation_requested', 'delivered'].includes(o.status)) : ''}</section>
      ${claimCard(S.claims.find(c=>c.orderId===o.id))}
      <section class="card card-pad"><h3 class="sec-title">Receipts</h3>${invoiceLinks(S.invoices.filter(f=>f.orderIds.includes(o.id)))}</section>
      <section class="card card-pad" data-d-media><h3 class="sec-title">Product photos &amp; link</h3>${productMedia(o, { lineAdd: !S.me.preview && o.status !== 'cancelled' && (o.items?.length || 0) > 1 })}</section>
      <section class="card card-pad"><h3 class="sec-title">Details</h3><dl class="kv">
        <div><dt>Order number</dt><dd>${esc(o.orderRef) || '—'}</dd></div>${o.deliveredAt ? `<div><dt>Delivered date</dt><dd>${esc(fullDate(o.deliveredAt))}</dd></div>` : ''}${o.cancellationReason ? `<div class="full"><dt>Cancellation reason</dt><dd data-no-i18n>${esc(o.cancellationReason)}</dd></div>` : ''}<div><dt>Order date</dt><dd>${/^\d{4}-\d{2}-\d{2}$/.test(o.orderDate || '') ? new Date(o.orderDate + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : esc(window.DL.isoDay(o.orderDate)) || fullDate(o.createdAt)}</dd></div>
        ${o.itemTitle ? `<div class="full"><dt>Product</dt><dd>${esc(o.itemTitle)}</dd></div>` : ''}<div><dt>Quantity</dt><dd>${esc(o.quantity || 1)}</dd></div><div><dt>SKU / listing ID</dt><dd>${esc(o.sku) || '—'}</dd></div>
        ${o.variant ? `<div class="full"><dt>Variation / personalization</dt><dd style="white-space:pre-line">${esc(o.variant)}</dd></div>` : ''}
        <div><dt>Customer</dt><dd>${esc(o.buyerName) || '—'}</dd></div><div><dt>Country</dt><dd>${esc(place(o.destination))}</dd></div>
        <div class="full"><dt>Delivery address &amp; phone</dt><dd style="white-space:pre-line">${DL.addressLines(o, o.destination ? place(o.destination) : '', true).map(esc).join('\n') || '—'}</dd></div>
        ${o.taxNumber ? `<div class="full"><dt>Tax number</dt><dd data-no-i18n>${esc(o.taxNumber)}</dd></div>` : ''}${o.giftMessage ? `<div class="full"><dt>Gift message</dt><dd data-no-i18n style="white-space:pre-line">${esc(o.giftMessage)}</dd></div>` : ''}
        ${o.notes ? `<div class="full"><dt>Notes</dt><dd>${esc(o.notes)}</dd></div>` : ''}</dl></section>
      ${UI.activity(drawerEvents)}
      ${S.me.preview || o.status === 'cancelled' ? '' : `<details class="card card-pad more" data-numbers-fold><summary><span class="form-sec"><i>+</i>Your numbers <small>Etsy price and fee, for your profit</small></span></summary><p class="note">Copy these from your Etsy order screen: what the buyer paid and the Etsy fee, or just what Etsy says you earned (Earnings tab). They only change your profit figures, never your bill.</p>
        <form id="numbers-form" class="form-grid" novalidate>
          <label class="field"><span>Customer paid <small>what the buyer paid</small></span><input name="sellingPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${o.sellingPrice == null ? '' : Number(o.sellingPrice).toFixed(2)}"></label>
          <label class="field"><span>Currency</span><select name="currency">${['USD', 'EUR', 'GBP', 'ILS', 'CAD', 'AUD'].map(c => `<option${c === (o.currency || 'USD') ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
          <label class="field"><span>Etsy fee <small>fees Etsy took from this order</small></span><input name="etsyFee" type="number" min="0" step="0.01" inputmode="decimal" value="${o.etsyFee == null ? '' : Number(o.etsyFee).toFixed(2)}"></label>
          <label class="field"><span>Or: You earned <small>Etsy › order › Earnings</small></span><input name="etsyEarned" type="number" min="0" step="0.01" inputmode="decimal" value="${o.etsyEarned == null ? '' : Number(o.etsyEarned).toFixed(2)}"></label>
          <label class="field full"><span>Competitor price <small>what other shops charge · our supplier sees it</small></span><input name="competitorPrice" dir="auto" maxlength="200" autocomplete="off" placeholder="e.g. $24.90 on Etsy shop X" value="${esc(o.competitorPrice)}"></label>
          <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="submit" class="btn btn-primary">Save numbers</button><p class="form-msg" data-numbers-msg style="margin:0" role="status"></p></div>
        </form></details>`}`;
    bindNumbers(o);
    if (keepFoot && d.foot.dataset.confirm) return;
    d.foot.innerHTML = `${editable(o) ? `<div><a class="btn" href="#/edit/${o.id}" data-close-drawer>${ic('edit')}Edit order</a><p class="muted" style="font-size:12px">${o.status === 'processing' ? 'In progress: we pass your changes on to the supplier.' : 'You can edit until it ships.'}</p></div>` : `<a class="btn" href="#/messages/${o.id}" data-close-drawer>${ic('chat')}Message us</a>`}${!S.me.preview && o.status !== 'cancelled' ? `<a class="btn" style="align-self:flex-start" href="#/new" data-reorder="${o.id}" data-close-drawer>${ic('plus')}Send this product again</a>` : ''}${canChangeCustomer(o) ? `<button type="button" class="btn" data-change-customer="${o.id}">${ic('edit')}Change customer details</button>` : ''}<span class="spacer"></span>${['pending','processing','shipped'].includes(o.status) ? `<div><button type="button" class="btn btn-danger" data-cancel-order="${o.id}">Request cancellation</button><p class="muted" style="font-size:12px">${o.status === 'shipped' ? '$4: the parcel has to be intercepted.' : 'Free before the item reaches our warehouse. $4 after it arrives at the warehouse, or if the parcel is intercepted.'}</p></div>` : ''}${o.status === 'shipped' ? `<button type="button" class="btn btn-primary" data-delivered="${o.id}">Mark as delivered</button>` : ''}${!S.claims.some(c=>c.orderId===o.id) && (o.claimEligibility?.problem || o.claimEligibility?.lost) ? `<button type="button" class="btn" data-report-claim="${o.id}">${o.claimEligibility.lost ? 'Report lost parcel' : 'Report a problem'}</button>` : ''}`;
  }
  // ---------- cost revision (Erwin, 27 Oct 2026) ----------
  // The client asks for a lower cost on a priced order or a quoted product; the competitor price (what their Etsy
  // listing is based on) is required. Shows the open request, or the last answer, and the "Ask" button.
  function revisionBlock(kind, item, canAsk) {
    const r = item.revision, waiting = r && ['open', 'offered'].includes(r.status);
    const asked = r ? `<span class="rev-meta"><span>Your competitor price</span>: <b data-no-i18n>${r.items ? `<bdi dir="ltr">${esc(r.items)}</bdi>` : money(r.competitorPrice)}</b></span>` : '';
    const answer = r && r.status === 'done' ? `<p class="rev-line ${r.result === 'lowered' ? 'pos' : ''}"><b>${r.result === 'lowered' ? 'Cost lowered' : r.result === 'raised' ? 'Cost changed' : r.result === 'closed' ? 'Cost revision closed (order cancelled)' : 'Cost kept'}</b>${r.newPrice != null ? `<span class="rev-meta" data-no-i18n><bdi dir="ltr">${money(r.oldPrice)} → ${money(r.newPrice)}</bdi></span>` : ''}${r.reply ? `<span class="rev-reply" data-no-i18n>${esc(r.reply)}</span>` : ''}</p>` : '';
    return `<div class="rev-box" data-rev-box>${waiting ? `<p class="rev-line wait"><b>Cost revision requested</b>${asked}<span class="rev-reply">We’re checking it with the supplier. We’ll let you know.</span></p>` : answer}
      ${!waiting && canAsk && !S.me.preview ? `<div class="rev-ask"><span class="rev-ask-txt"><b>Is our cost too high for your Etsy price?</b><small>Tell us your competitor price and we’ll ask the supplier for a lower cost.</small></span><button type="button" class="btn btn-primary btn-sm" data-ask-revision="${kind}:${item.id}">${ic('chart')}Ask for a cost revision</button></div>` : ''}</div>`;
  }
  // An order with several products asks per product (Erwin, 30 Oct 2026): a competitor price for each product that is
  // too expensive (at least one); the others stay empty.
  function revisionForm(kind, id) {
    const foot = UI.getDrawer().foot; foot.dataset.confirm = '1';
    const o = kind === 'order' ? S.orders.find(x => x.id === Number(id)) : null, links = o ? (o.productLinks || []) : [];
    const one = `<label class="field"><span>Competitor price (USD) <small>the price your listing is based on</small></span><span class="money"><input name="competitorPrice" type="number" min="0.01" step="0.01" inputmode="decimal" required></span></label>`;
    const many = `<p class="rev-hint">Fill in only the products whose cost is too high: your competitor price (USD) for each.</p><div class="rev-items">${links.map((u, i) => `<label class="field rev-item"><span><b>Product ${i + 1}</b>${o.itemPrices?.length === links.length ? ` <small><span>now</span> <bdi data-no-i18n>${money(o.itemPrices[i])}</bdi></small>` : ''}</span><span class="money"><input name="item${i + 1}" data-rev-item="${i + 1}" type="number" min="0.01" step="0.01" inputmode="decimal" aria-label="Product ${i + 1}"></span></label>`).join('')}</div>`;
    foot.innerHTML = `<form class="rev-form" data-rev-form="${kind}:${id}" novalidate><b class="rev-title">Ask for a cost revision</b>
      ${links.length > 1 ? many : one}
      <label class="field"><span>Note <small>optional</small></span><input name="note" maxlength="1000" placeholder="e.g. Sold for $24.90 on Etsy, link…"></label>
      <div class="form-actions"><button type="button" class="btn" data-keep>Cancel</button><button type="submit" class="btn btn-primary">Send request</button></div><p class="form-msg" data-rev-msg role="alert"></p></form>`;
    $('[name=competitorPrice], [data-rev-item]', foot).focus();
  }
  // "Your numbers": the client's own accounting for one order. Allowed at any time (it never changes the bill).
  function bindNumbers(o) {
    const f = $('#numbers-form'); if (!f) return;
    f.addEventListener('input', () => { f.dataset.dirty = '1'; const m = $('[data-numbers-msg]', f); if (m.classList.contains('err')) { m.textContent = ''; m.className = 'form-msg'; } });
    f.addEventListener('submit', async e => {
      e.preventDefault(); const b = $('[type=submit]', f), m = $('[data-numbers-msg]', f); if (b.disabled) return;
      b.disabled = true; m.textContent = ''; m.className = 'form-msg';
      try {
        await api('/orders/' + o.id, { method: 'PUT', body: { sellingPrice: f.sellingPrice.value, currency: f.currency.value, etsyFee: f.etsyFee.value, etsyEarned: f.etsyEarned.value, competitorPrice: f.competitorPrice.value } });
        f.dataset.dirty = ''; await refresh(); N.popup({ icon: 'check', title: 'Numbers saved' }, { duration: 4000 });
      } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
    });
  }
  function refreshDrawer() {
    const d = UI.getDrawer();
    if (!d.isOpen) return;
    const o = S.orders.find(x => x.id === d.key);
    if (o) fillDrawer(o, true);
  }

  // ---------- new / edit order ----------
  function viewForm() {
    const ed = S.route === 'edit' ? S.orders.find(o => o.id === S.id) : null;
    const today = localDay();
    const currencies = ['USD', 'EUR', 'GBP', 'ILS', 'CAD', 'AUD'];
    const extra = !!(ed && (ed.sellingPrice != null || ed.etsyFee != null || ed.etsyEarned != null || ed.sku || ed.notes || (ed.currency && ed.currency !== 'USD')));
    return `<form class="form-layout" id="order-form" novalidate>
      <div class="form-main">
        ${ed && ed.status === 'processing' ? '<p class="note" data-edit-progress>Your order is already in progress. Direct Line is told about every change and passes it on to the supplier. If the product is already bought or packed, we will message you.</p>' : ''}
        <section class="card card-pad"><h3 class="form-sec"><i>1</i>Store order number</h3><div class="form-grid">
          <label class="field full" data-f="storeId"${S.stores.filter(s=>!s.archived).length===1&&(!ed||!S.stores.find(s=>s.id===ed.storeId)?.archived)?' hidden':''}><span>Store</span><select name="storeId" required><option value="">Choose a store</option>${S.stores.filter(s=>!s.archived||s.id===ed?.storeId).map(st=>`<option value="${st.id}"${st.id===(ed?.storeId||(S.stores.some(s=>s.id===S.storeId&&!s.archived)?S.storeId:0)||(S.stores.filter(s=>!s.archived).length===1?S.stores.find(s=>!s.archived).id:0))?' selected':''}>${esc(st.name)}${st.status==='suspended'?' · Suspended':''}</option>`).join('')}</select></label>
          <label class="field" data-f="orderRef"><span>Order number</span><input name="orderRef" required maxlength="120" inputmode="text" placeholder="e.g. 3412345678" value="${esc(ed?.orderRef)}">
            <em class="help">The order number from your store’s order page.</em></label>
          <label class="field" data-f="orderDate"><span>Order date</span><input name="orderDate" required type="date" value="${esc(ed?.orderDate || today)}"></label>
        </div></section>
        <section class="card card-pad"><h3 class="form-sec"><i>2</i>What did the customer buy?</h3><div class="form-grid">
          ${!ed ? `<label class="field full"><span>Choose from My Products</span><select name="productId"><option value="">Free-form order</option>${S.products.filter(p=>p.status==='approved').map(p=>`<option value="${p.id}">${esc(productName(p))} · ${p.priceOptions?'from '+money(p.unitPrice):money(p.unitPrice)} / unit</option>`).join('')}</select><small data-product-price></small></label><label class="field full" data-f="productOption" hidden><span>Which option did the customer buy?</span><select name="productOption"></select></label>` : ed.quotedUnitPrice!=null ? `<p class="note full"><span>Fixed unit quote</span> <b>${money(ed.quotedUnitPrice)}</b></p>` : ''}
          <div class="field full" data-f="links"><span>What the customer ordered <small>each product, with its variations</small></span><div class="prod-list" data-prods></div>
            <p class="pick-hint" data-line-tip hidden>Tip: copy an image and press Paste next to its variation (or click the variation, then Ctrl+V).</p>
            <button type="button" class="btn btn-sm link-add" data-prod-add>+ Add another product</button><em class="help">Same product in different variations (e.g. 3 × Black Walnut, 7 Hooks and 2 × Black Walnut, 6 Hooks)? Add a row per variation inside its box. A different product (another link)? “+ Add another product”.</em></div>
          <div class="field full photo-field" data-f="photos"><span>Photo or screenshot of the product <small data-pick-count></small></span>
            <div class="pm-photos pick-zone" data-picks></div>
            <p class="pick-hint">A screenshot of your store order is perfect. You can add up to ${MAX_PHOTOS}.</p>
            <p class="pick-hint" data-paste-tip>Tip: copy an image and press Paste (or Ctrl+V).</p>
            <p class="pick-hint" data-pick-lines hidden>This order has several variations: add each photo next to its variation above.</p></div>
          <label class="field full"><span>Competitor price <small>optional · what other shops charge</small></span><input name="competitorPrice" dir="auto" maxlength="200" autocomplete="off" placeholder="e.g. $24.90 on Etsy shop X" value="${esc(ed?.competitorPrice)}"></label>
        </div></section>
        <section class="card card-pad"><h3 class="form-sec"><i>3</i>Customer &amp; delivery address</h3><div class="form-grid">
          <label class="field full" data-f="buyerName"><span>Customer name</span><input name="buyerName" required maxlength="160" autocomplete="off" value="${esc(ed?.buyerName)}"></label>
          <label class="field full" data-f="address1"><span>Full address and phone <small>street, city, state, postal code, phone</small></span><textarea name="address1" required maxlength="2000" rows="3" placeholder="Paste the full delivery address and phone number here" autocomplete="off">${esc(UI.addressText(ed))}</textarea></label>
          <label class="field full" data-f="destination"><span>Country <small data-country-auto></small></span><select name="destination" required aria-describedby="country-error" autocomplete="off"></select><small id="country-error" class="err-text" role="alert" hidden>Please choose a country.</small></label>
          <label class="field full" data-other-country hidden><span>Country name</span><input name="otherCountry" maxlength="60" placeholder="e.g. Sweden" autocomplete="off"></label>
          <label class="field full" data-f="taxNumber"><span>Tax number <small>optional · the VAT or IOSS number on the order (Etsy, eBay, Amazon)</small></span><input name="taxNumber" maxlength="300" autocomplete="off" data-no-i18n value="${esc(ed?.taxNumber)}" placeholder="e.g. IOSS IM3720000224, EUR 72.37"></label><label class="field full" data-f="giftMessage"><span>Gift message <small>optional · the supplier adds it to the parcel</small></span><textarea name="giftMessage" maxlength="1000" rows="3" autocomplete="off" data-no-i18n>${esc(ed?.giftMessage)}</textarea></label>
        </div></section>
        <details class="card card-pad more"${extra ? ' open' : ''}><summary><span class="form-sec"><i>+</i>More details <small>optional</small></span></summary><div class="form-grid">
          <label class="field"><span>Customer paid <small>for your profit numbers</small></span><span class="money"><input name="sellingPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${ed?.sellingPrice == null ? '' : Number(ed.sellingPrice).toFixed(2)}"></span></label>
          <label class="field"><span>Currency</span><select name="currency">${currencies.map(c => `<option${c === (ed?.currency || 'USD') ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
          <label class="field"><span>Etsy fee <small>for your profit</small></span><input name="etsyFee" type="number" min="0" step="0.01" inputmode="decimal" value="${ed?.etsyFee == null ? '' : Number(ed.etsyFee).toFixed(2)}"></label>
          <label class="field"><span>Or: You earned <small>Etsy › order › Earnings</small></span><input name="etsyEarned" type="number" min="0" step="0.01" inputmode="decimal" value="${ed?.etsyEarned == null ? '' : Number(ed.etsyEarned).toFixed(2)}"></label>
          <label class="field full"><span>SKU or listing ID</span><input name="sku" maxlength="120" placeholder="e.g. LIGHTER-01" value="${esc(ed?.sku)}"></label>
          <label class="field full"><span>Note for Direct Line</span><textarea name="notes" maxlength="2000" placeholder="Deadline, gift wrap, special packaging…">${esc(ed?.notes)}</textarea></label>
        </div></details>
      </div>
      <aside class="form-side">
        <section class="card card-pad order-submit-card"><h3>Check and send</h3>
          <div class="client-order-summary" data-sum></div>
          <div class="next-steps"><b>Then Direct Line will</b><ul><li>Buy and pack the product</li><li>Ship it to your customer</li><li>Add the tracking number here</li></ul></div>
          <div class="dup-box" data-dup hidden></div>
          <button class="btn btn-primary btn-block btn-big" type="submit" data-submit>${ed ? 'Save changes' : 'Send order'}</button>
          <a class="btn btn-ghost btn-block" href="${ed ? '#/orders' : '#/home'}">Cancel</a>
          <p class="form-msg" data-form-msg></p>
        </section>
      </aside></form>`;
  }
  function bindForm() {
    const form = $('#order-form'), ed = S.route === 'edit' ? S.orders.find(o => o.id === S.id) : null;
    const dest = destinationPicker(form.destination, $('[data-other-country]', form));
    dest.set(ed?.destination || '');
    const setMsg = (t, k) => { const m = $('[data-form-msg]'); m.textContent = t; m.className = 'form-msg ' + (k || ''); };
    // ----- product photos: existing ones (edit) + new picks, uploaded after the order is saved -----
    const locked = ed && ['shipped', 'delivered'].includes(ed.status);
    let picks = (ed?.photos || []).filter(p => p.itemIndex == null || (ed.items?.length || 0) < 2).map(p => ({ key: 'p' + p.id, id: p.id }));
    // Photo per variation (Erwin, 1 Nov 2026): the supplier picks the product by its photo, so on an order with several
    // lines each line needs its own photo. linePicks: row key → photo (an existing one has an id).
    const linePicks = new Map();
    let rowSeq = 0;
    const removed = [];
    let selectedProduct=null;
    let pickSeq = 0;
    const zone = $('[data-picks]', form);
    function renderPicks() {
      // Several variations (Erwin, 2 Nov 2026): photos go next to each variation only, so this box takes no new ones;
      // it's hidden, or only shows the photos already added (they can still be removed).
      const lineMode = linesOn(), field = form.querySelector('[data-f="photos"]');
      field.hidden = lineMode && !picks.length; $('[data-pick-lines]', form).hidden = !lineMode; field.querySelector('.pick-hint:not([data-pick-lines])').hidden = lineMode;
      zone.innerHTML = picks.map(p => `<figure class="pm-photo"><img src="${p.id ? photoUrl(ed.id, p.id, true) : p.thumb}" alt="Product photo">${p.productFrom || p.id && locked ? '' : `<button type="button" class="pm-remove" data-pick-remove="${p.key}" aria-label="Remove photo">×</button>`}</figure>`).join('')
        + (picks.length < MAX_PHOTOS && !lineMode ? `<span class="pm-addwrap${picks.length ? '' : ' big'}"><label class="pm-add${picks.length ? '' : ' big'}"><input type="file" accept="image/*" multiple hidden data-pick-input><span>+</span><small>${picks.length ? 'Add more' : 'Add photo or screenshot'}</small></label><button type="button" class="pm-paste" data-paste title="Paste a copied image">Paste</button></span>` : '');
      $('[data-pick-count]', form).textContent = picks.length ? `${picks.length + linePicks.size} of ${MAX_PHOTOS}` : (ed?.source === 'etsy-csv' || linesOn() ? 'optional' : 'required');
      if (picks.length) form.querySelector('[data-f="photos"]')?.classList.remove('bad');
      updateSum();
    }
    async function addFiles(files) {
      if (linesOn()) { setMsg('This order has several variations: add each photo next to its variation.', 'err'); return; }
      const list = [...files].filter(f => /^image\//.test(f.type || ''));
      if (!list.length) { setMsg('Please choose a photo or screenshot (JPG, PNG or WebP).', 'err'); return; }
      const room = MAX_PHOTOS - picks.length - linePicks.size;
      if (room <= 0) { setMsg(`You can add up to ${MAX_PHOTOS} photos.`, 'err'); return; }
      zone.classList.add('busy');
      let failed = '';
      for (const file of list.slice(0, room)) {
        try { picks.push({ key: 'n' + (++pickSeq), ...(await shrinkImage(file)) }); renderPicks(); }
        catch (ex) { failed = ex.message; }
      }
      zone.classList.remove('busy');
      if (list.length > room) setMsg(`Only ${MAX_PHOTOS} photos fit on one order, so ${list.length - room} weren’t added.`, 'err');
      else setMsg(failed, failed ? 'err' : '');
    }
    form._addFiles = addFiles;
    zone.addEventListener('change', e => { if (e.target.matches('[data-pick-input]')) { addFiles(e.target.files); e.target.value = ''; } });
    zone.addEventListener('click', e => {
      const b = e.target.closest('[data-pick-remove]'); if (!b) return;
      const p = picks.find(x => x.key === b.dataset.pickRemove); if (!p) return;
      if (p.id) removed.push(p.id);
      picks = picks.filter(x => x !== p); renderPicks();
    });
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('drag'); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
    renderPicks();
    // ----- what the customer ordered (Pauline, 22 Oct 2026): a box per product (its link), and inside it one row per
    // colour / size with its own quantity. Sent as flat lines {link, quantity, variant}; the server adds them up.
    const prodBox = $('[data-prods]', form);
    const varRow = (v = {}) => `<div class="var-row" data-var data-rk="r${++rowSeq}">
      <label class="field item-qty"><span>How many?</span><input data-qty type="number" min="1" max="10000" step="1" inputmode="numeric" value="${v.quantity ?? 1}"></label>
      <label class="field item-var"><span>Variation <small>as on your store order: colour, size, hooks…</small></span><input data-variant dir="auto" maxlength="500" placeholder="e.g. Black Walnut, 7 Hooks" value="${esc(v.variant || '')}"></label>
      <button type="button" class="btn btn-sm btn-ghost var-remove" data-var-remove aria-label="Remove this variation">×</button>
      <div class="var-photo" data-var-photo hidden></div></div>`;
    const prodBlock = (p = {}) => `<div class="prod-block" data-prod>
      <div class="prod-head"><b class="prod-no"><span>Product</span> <span data-no-i18n data-prod-n>1</span></b><button type="button" class="btn btn-sm btn-ghost" data-prod-remove>Remove product</button></div>
      <label class="field item-link"><span>Product link <small>copy from your store</small></span><input data-link type="url" inputmode="url" maxlength="2000" placeholder="https://..." value="${esc(p.link || '')}"></label>
      <div class="var-list" data-vars>${(p.vars?.length ? p.vars : [{}]).map(varRow).join('')}</div>
      <button type="button" class="btn btn-sm link-add" data-var-add>+ Add another variation of this product</button></div>`;
    // Lines grouped by link (in order). Editing an older order: its first link with its quantity; other links need their own.
    const groups = list => { const out = []; for (const it of list) { const g = out.find(x => x.link === it.link && it.link); if (g) g.vars.push(it); else out.push({ link: it.link, vars: [it] }); } return out; };
    const oldLinks = ed?.productLinks?.length ? ed.productLinks : String(ed?.etsyUrl || '').split(/\s+/).filter(Boolean);
    // "Send this product again" (portal review, 28 Oct 2026): a new order starts with the products of an earlier one; the
    // customer, address and photo are new every time.
    const again = !ed && S.reorderFrom ? S.orders.find(o => o.id === S.reorderFrom) : null; S.reorderFrom = null;
    const src = ed || again, srcLinks = src?.productLinks?.length ? src.productLinks : String(src?.etsyUrl || '').split(/\s+/).filter(Boolean);
    const start = src?.items?.length ? groups(src.items) : src ? [{ link: srcLinks[0] || '', vars: [{ quantity: src.quantity || 1, variant: src.variant || '' }] }, ...srcLinks.slice(1).map(link => ({ link, vars: [{ quantity: '', variant: '' }] }))] : [{}];
    prodBox.innerHTML = start.map(prodBlock).join('');
    // Editing: each line keeps the photo saved for it.
    if (ed && (ed.items?.length || 0) > 1) $$('[data-var]', form).forEach((r, i) => { const ph = ed.photos?.find(x => x.itemIndex === i + 1); if (ph) linePicks.set(r.dataset.rk, { key: 'p' + ph.id, id: ph.id }); });
    // Function declarations: the photo box updates the summary before the boxes are drawn.
    function prodRows() { return $$('[data-prod]', form); }
    function itemRows() { return $$('[data-var]', form); }
    function items() { return prodRows().flatMap(b => { const link = b.querySelector('[data-link]').value.trim(); return $$('[data-var]', b).map(r => ({ link, quantity: parseInt(r.querySelector('[data-qty]').value, 10), variant: r.querySelector('[data-variant]').value.trim() })); }); }
    function totalQty() { return items().reduce((n, i) => n + (i.quantity > 0 ? i.quantity : 0), 0); }
    function linesOn() { return !selectedProduct && itemRows().length > 1; }
    function renderLines() {
      const on = linesOn(); $('[data-line-tip]', form).hidden = !on;
      itemRows().forEach((r, i) => {
        const box = r.querySelector('[data-var-photo]'), pk = linePicks.get(r.dataset.rk); box.hidden = !on; if (!on) return;
        box.innerHTML = `<span class="var-photo-t"><b data-no-i18n>#${i + 1}</b> <span>Photo of this variation</span></span>` + (pk
          ? `<figure class="pm-photo sm"><img src="${pk.id ? photoUrl(ed.id, pk.id, true) : pk.thumb}" alt="Photo of this variation">${pk.id && locked ? '' : `<button type="button" class="pm-remove" data-line-remove aria-label="Remove photo">×</button>`}</figure>`
          : `<span class="pm-addwrap"><label class="pm-add sm"><input type="file" accept="image/*" hidden data-line-input><span>+</span><small>Add photo</small></label><button type="button" class="pm-paste" data-paste title="Paste a copied image">Paste</button></span>`);
        if (pk) r.classList.remove('photo-bad');
      });
    }
    const syncItems = () => {
      const blocks = prodRows(), one = !!selectedProduct?.priceOptions;
      prodBox.classList.toggle('many', blocks.length > 1);
      blocks.forEach((b, i) => { b.querySelector('[data-prod-n]').textContent = i + 1; b.querySelector('[data-prod-remove]').hidden = blocks.length < 2; const vars = $$('[data-var]', b); vars.forEach(v => { v.querySelector('[data-var-remove]').hidden = vars.length < 2; }); b.querySelector('[data-var-add]').hidden = one || vars.length >= 10; });
      $('[data-prod-add]', form).hidden = one || blocks.length >= 10;
      renderLines(); renderPicks();
    };
    syncItems();
    form.addEventListener('click', e => {
      const va = e.target.closest('[data-var-add]');
      if (va) { const list = va.closest('[data-prod]').querySelector('[data-vars]'); list.insertAdjacentHTML('beforeend', varRow()); syncItems(); list.lastElementChild.querySelector('[data-variant]').focus(); updateSum(); return; }
      if (e.target.closest('[data-prod-add]')) { prodBox.insertAdjacentHTML('beforeend', prodBlock()); syncItems(); prodRows().at(-1).querySelector('[data-link]').focus(); updateSum(); return; }
      const dropLine = r => { const pk = linePicks.get(r.dataset.rk); if (pk?.id) removed.push(pk.id); linePicks.delete(r.dataset.rk); };
      const lr = e.target.closest('[data-line-remove]'); if (lr) { dropLine(lr.closest('[data-var]')); syncItems(); updateSum(); return; }
      const vr = e.target.closest('[data-var-remove]'); if (vr) { const r = vr.closest('[data-var]'); dropLine(r); r.remove(); syncItems(); updateSum(); return; }
      const pr = e.target.closest('[data-prod-remove]'); if (pr) { const b = pr.closest('[data-prod]'); $$('[data-var]', b).forEach(dropLine); b.remove(); syncItems(); updateSum(); }
    });
    prodBox.addEventListener('change', async e => {
      const inp = e.target.closest('[data-line-input]'); if (!inp) return;
      const file = inp.files?.[0], r = inp.closest('[data-var]'); inp.value = ''; if (!file) return;
      if (picks.length + linePicks.size >= MAX_PHOTOS) { setMsg(`You can add up to ${MAX_PHOTOS} photos.`, 'err'); return; }
      try { linePicks.set(r.dataset.rk, { key: 'n' + (++pickSeq), ...(await shrinkImage(file)) }); setMsg(''); } catch (ex) { setMsg(ex.message, 'err'); }
      renderLines(); renderPicks();
    });
    form.productId?.addEventListener('change',()=>{
      selectedProduct=S.products.find(p=>p.id===Number(form.productId.value))||null;
      linePicks.clear();prodBox.innerHTML=prodBlock({link:selectedProduct?.link||'',vars:[{variant:selectedProduct?.variant||''}]});syncItems();
      picks=selectedProduct ? selectedProduct.photoIds.map(id=>({key:'product-'+id,productFrom:true,thumb:'/api/portal/products/'+selectedProduct.id+'/photos/'+id})) : [];
      if(selectedProduct?.competitorPrice&&!form.competitorPrice.value)form.competitorPrice.value=selectedProduct.competitorPrice;
      const opts=selectedProduct?.priceOptions||null,optBox=$('[data-f="productOption"]',form);
      optBox.hidden=!opts;form.productOption.innerHTML=opts?`<option value="">Choose an option…</option>`+opts.map(o=>`<option value="${esc(o.label)}">${esc(o.label)} · ${money(o.unitPrice)}</option>`).join(''):'';
      showUnit();renderPicks();updateSum();
    });
    // The fixed price per item: the chosen option's price when the product has several.
    function chosenOption(){return selectedProduct?.priceOptions?.find(o=>o.label===form.productOption.value)||null;}
    function unitPrice(){return selectedProduct ? (selectedProduct.priceOptions ? chosenOption()?.unitPrice ?? null : selectedProduct.unitPrice) : ed?.quotedUnitPrice ?? null;}
    function shippingNow(){return selectedProduct ? selectedProduct.shipping ?? null : ed?.quotedShipping ?? null;}
    function showUnit(){const box=$('[data-product-price]',form);if(!box)return;const u=unitPrice();box.innerHTML=selectedProduct&&u!=null?`<span>Fixed unit quote</span> <b>${money(u)}</b>${shippingNow()!=null?` · <span>Shipping per order</span> <b>${money(shippingNow())}</b>`:''}`:'';}
    form.productOption?.addEventListener('change',()=>{showUnit();updateSum();});
    // ----- check everything at once, mark what's missing -----
    const mark = (key, bad) => { const f = form.querySelector(`[data-f="${key}"]`); if (f) { f.classList.toggle('bad', !!bad); if (!bad) f.querySelector('.field-err')?.remove(); } };
    form.addEventListener('input', e => { const f = e.target.closest('[data-f]'); if (f) { f.classList.remove('bad'); f.querySelector('.field-err')?.remove(); } });
    // Expected profit (portal review, 28 Oct 2026): with a quoted product, what the client earns on Etsy (after fees, in USD)
    // minus the order total. Only an estimate in the summary; nothing is saved from it.
    function profitRow(total) {
      const n = v => v === '' || v == null ? null : Number(v), cur = form.currency?.value || 'USD', earned = n(form.etsyEarned?.value) ?? (n(form.sellingPrice?.value) != null && n(form.etsyFee?.value) != null ? n(form.sellingPrice.value) - n(form.etsyFee.value) : null);
      if (cur !== 'USD') return '';
      if (earned == null) return `<div class="sum-hint"><span>Your profit</span><em class="miss">fill in your Etsy earnings under More details</em></div>`;
      const p = Math.round((earned - total) * 100) / 100;
      return `<div class="sum-profit ${p < 0 ? 'neg' : 'pos'}"><span>Your profit <small>estimate</small></span><b data-no-i18n>${money(p)}</b></div>`;
    }
    function updateSum() {
      const qty = totalQty() || 1, links = prodRows().filter(b => b.querySelector('[data-link]').value.trim()).length;
      const where = [form.buyerName.value.trim(), dest.label()].filter(Boolean).join(' · ');
      const row = (label, value) => `<div><span>${label}</span><b>${value ? esc(value) : '<em class="miss">not filled in yet</em>'}</b></div>`;
      $('[data-sum]').innerHTML = row('Order number', form.orderRef.value.trim()) + row('Product', links ? `${links} product${links > 1 ? 's' : ''} · ${qty} item${qty > 1 ? 's' : ''}` : '')
        + (unitPrice()!=null ? row('Order total',money(Math.round((unitPrice()*qty+(shippingNow()||0))*100)/100)) + profitRow(Math.round((unitPrice()*qty+(shippingNow()||0))*100)/100) : '') + row('Photo', picks.length + linePicks.size ? `${picks.length + linePicks.size} added` : (ed?.source === 'etsy-csv' ? 'not needed' : '')) + row('Ship to', where && form.address1.value.trim() && dest.get() ? where : '');
    }
    form.addEventListener('input', updateSum);
    form.addEventListener('change', updateSum);
    // A possible duplicate (2 Nov 2026): the server says which earlier order looks the same; the client decides.
    let dupOk = false;
    function askDuplicate(d) {
      const box = $('[data-dup]');
      box.innerHTML = `<b>Looks like a duplicate</b><p>${d.why === 'ref' ? 'You already sent this order number.' : 'You already sent an order for this customer with this product in the last day.'}</p>
        <p class="dup-ref"><span data-no-i18n>${esc(d.ref)} · ${esc(fullDate(d.createdAt))}</span></p>
        <div class="dup-actions"><button type="button" class="btn btn-primary btn-sm" data-dup-send>Send it anyway</button><button type="button" class="btn btn-ghost btn-sm" data-dup-cancel>Don’t send</button></div>`;
      box.hidden = false; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      $('[data-dup-send]', box).onclick = () => { dupOk = true; box.hidden = true; form.requestSubmit(); };
      $('[data-dup-cancel]', box).onclick = () => { box.hidden = true; };
    }
    form.addEventListener('submit', async e => {
      e.preventDefault();
      // A link pasted without https:// (e.g. "www.etsy.com/listing/…") is completed rather than refused.
      $$('[data-link]', form).forEach(i => { i.value = fullLink(i.value); });
      const linkInputs = $$('[data-link]', form), links = linkInputs.map(i => i.value.trim()).filter(Boolean);
      const badLink = linkInputs.find(i => i.value.trim() && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(i.value.trim()));
      const missing = [];
      const check = (key, ok, label) => { mark(key, !ok); if (!ok) missing.push([key, label]); };
      check('storeId',form.storeId.value,'store');
      if(selectedProduct?.priceOptions)check('productOption',chosenOption(),'product option');
      check('orderRef', form.orderRef.value.trim(), 'order number');
      check('orderDate', form.orderDate.value, 'order date');
      check('links', links.length && !badLink, badLink ? 'a full product link (starting with https://)' : 'product link');
      if (linesOn()) {
        const noPhoto = itemRows().filter(r => !linePicks.has(r.dataset.rk));
        itemRows().forEach(r => r.classList.toggle('photo-bad', noPhoto.includes(r)));
        if (noPhoto.length) { mark('links', true); missing.push(['links', 'a photo of each variation']); }
        if (picks.length + linePicks.size > MAX_PHOTOS) { mark('photos', true); missing.push(['photos', `at most ${MAX_PHOTOS} photos in one order`]); }
      } else check('photos', picks.length || linePicks.size || ed?.source === 'etsy-csv', 'photo or screenshot');
      const badQty = itemRows().filter(r => { const q = parseInt(r.querySelector('[data-qty]').value, 10); return !(q >= 1 && q <= 10000); });
      itemRows().forEach(r => r.querySelector('.item-qty').classList.toggle('bad', badQty.includes(r)));
      const noLink = prodRows().filter(b => !b.querySelector('[data-link]').value.trim());
      prodRows().forEach(b => { const v = b.querySelector('[data-link]').value.trim(); b.querySelector('.item-link').classList.toggle('bad', !v || !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(v)); });
      if (badQty.length) { missing.push(['links', 'how many (each variation)']); }
      if (noLink.length && links.length) { mark('links', true); missing.push(['links', 'a product link for each product']); }
      if (totalQty() > 10000) { mark('links', true); missing.push(['links', 'at most 10,000 items in one order']); }
      check('buyerName', form.buyerName.value.trim(), 'customer name');
      check('address1', form.address1.value.trim(), 'full address');
      check('destination', dest.get(), 'country');
      $('#country-error').hidden = !!dest.get();
      // What is missing, right under each field too (UI UX Pro Max, 5 Nov 2026: errors next to the field, not only at the bottom).
      $$('.field-err', form).forEach(x => x.remove());
      for (const key of [...new Set(missing.map(m => m[0]))]) {
        const f = form.querySelector(`[data-f="${key}"]`); if (!f) continue;
        f.insertAdjacentHTML('beforeend', `<small class="field-err" role="alert">${esc('Please fill in: ' + missing.filter(m => m[0] === key).map(m => m[1]).join(', ') + '.')}</small>`);
      }
      form.classList.toggle('tried', missing.length > 0);
      if (missing.length) {
        setMsg('Please fill in: ' + missing.map(m => m[1]).join(', ') + '.', 'err');
        const first = form.querySelector(`[data-f="${missing[0][0]}"]`);
        first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => first?.querySelector('input:not([type=file]),textarea,select')?.focus({ preventScroll: true }), 350);
        return;
      }
      const body = {
        storeId:Number(form.storeId.value),orderRef: form.orderRef.value, orderDate: form.orderDate.value, sellingPrice: form.sellingPrice.value, currency: form.currency.value, etsyFee: form.etsyFee.value, etsyEarned: form.etsyEarned.value,
        sku: form.sku.value, items: items(), competitorPrice: form.competitorPrice.value, ...(dupOk ? { confirmDuplicate: true } : {}),
        buyerName: form.buyerName.value, ...UI.addressFields(form.address1.value,ed), destination: dest.get(), notes: form.notes.value, taxNumber: form.taxNumber.value, giftMessage: form.giftMessage.value,
      };
      const btn = $('[data-submit]'); btn.disabled = true; setMsg('');
      if(selectedProduct){body.productId=selectedProduct.id;body.quotedUnitPrice=unitPrice();body.quotedShipping=selectedProduct.shipping??null;if(selectedProduct.priceOptions)body.productOption=chosenOption().label;}
      // Line photos carry their line number (1 = first variation row); with one line they count as whole-order photos.
      const on = linesOn(), lineNo = new Map(itemRows().map((r, i) => [r.dataset.rk, i + 1]));
      const lineFresh = [...linePicks].filter(([, p]) => !p.id).map(([rk, p]) => ({ ...p, item: on ? lineNo.get(rk) : null }));
      if (ed) body.photoLines = [...linePicks].filter(([, p]) => p.id).map(([rk, p]) => ({ id: p.id, item: on ? lineNo.get(rk) ?? null : null }));
      const fresh = [...lineFresh, ...picks.filter(p => !p.id && !p.productFrom)], photoBody = p => ({ data: p.data, thumb: p.thumb, width: p.width, height: p.height, item: p.item ?? null });
      let r;
      try {
        r = ed ? await api('/orders/' + ed.id, { method: 'PUT', body })
          : await api('/orders', { method: 'POST', body: { ...body, photos: fresh.slice(0, 1).map(photoBody) } });
      } catch (ex) { btn.disabled = false; if (!ed && ex.data?.duplicate) { askDuplicate(ex.data.duplicate); return; } setMsg(ex.message, 'err'); return; }
      // The order is saved. Upload the remaining photos one by one (keeps each request small), then remove the ones taken out.
      const orderId = r.order.id, queue = ed || selectedProduct ? fresh : fresh.slice(1);
      let failed = 0;
      for (let i = 0; i < queue.length; i++) {
        setMsg(`Uploading photos… ${i + 1} of ${queue.length}`);
        try { await api(`/orders/${orderId}/photos`, { method: 'POST', body: photoBody(queue[i]) }); } catch (ex) { failed++; }
      }
      for (const id of removed) { try { await api(`/orders/${orderId}/photos/${id}/delete`, { method: 'POST' }); } catch (ex) { failed++; } }
      setMsg('');
      await refresh(true);
      S.filter = 'all'; go('orders');
      if (failed) N.popup({ icon: 'alert', tone: 'red', title: 'Some photos didn’t save', text: `${orderName(r.order)} was saved, but ${failed} photo change${failed > 1 ? 's' : ''} didn’t go through. Open the order and edit it to try again.` }, { duration: 12000 });
      else N.popup({ icon: 'check', tone: 'mint', title: ed ? 'Order updated' : 'Order sent', text: ed ? orderName(r.order) + ' was saved.' : `${orderName(r.order)} is pending. Direct Line will add the fulfilment details next.` }, { duration: 6000 });
      setTimeout(() => openOrder(orderId), 200);
    });
    updateSum();
    // Came from "Order this product": that product is already chosen.
    if (again) { if (form.storeId && S.stores.some(s => s.id === again.storeId && !s.archived)) form.storeId.value = String(again.storeId); if (form.competitorPrice && again.competitorPrice) form.competitorPrice.value = again.competitorPrice; if (again.productId && S.products.some(p => p.id === again.productId && p.status === 'approved')) S.orderProduct = again.productId; N.popup({ icon: 'order', title: 'Products copied from ' + orderName(again), text: 'Add the new order number, customer and a screenshot.' }, { duration: 6000 }); }
    if (!ed && S.orderProduct && form.productId && S.products.some(p => p.id === S.orderProduct && p.status === 'approved')) { form.productId.value = String(S.orderProduct); form.productId.dispatchEvent(new Event('change')); }
    S.orderProduct = null;
    if (!ed) form.orderRef.focus({ preventScroll: true });
  }

  // ---------- messages ----------
  function viewMessages() {
    const list = sortList(S.orders.filter(o => o.messages > 0), 'portal-messages', MSG_SORTS);
    const open = S.orders.filter(o => o.status !== 'cancelled');
    return `<section class="card">${list.length > 1 ? `<div class="card-head list-sort">${sortPick('portal-messages', MSG_SORTS)}</div>` : ''}
      ${list.length ? `<div class="convos">${list.map(o => `<button type="button" class="convo${o.unreadMessages ? ' unread' : ''}" data-open-order="${o.id}" data-focus="chat">
        <span class="ord-ic t-${o.status}">${ic('chat')}</span>
        <span style="min-width:0"><b>${esc(orderName(o))} ${UI.pill(o.status)}</b><p>${o.lastMessage ? (o.lastMessage.author === 'client' ? 'You: ' : 'Direct Line: ') + esc(o.lastMessage.body) : ''}</p></span>
        <aside><time>${o.lastMessageAt ? esc(ago(o.lastMessageAt)) : ''}</time>${o.unreadMessages ? `<span class="badge-new">${o.unreadMessages}</span>` : ''}</aside></button>`).join('')}</div>`
        : empty('chat', 'No conversations yet', 'Have a question about an order? Pick it below and send us a message.')}
      ${open.length ? `<div class="ask"><span class="muted" style="font-size:14px">Ask about an order:</span><select data-ask aria-label="Choose an order">${open.map(o => `<option value="${o.id}">${esc(orderName(o))} · ${esc(UI.LABEL[o.status])}</option>`).join('')}</select><button type="button" class="btn btn-primary" data-ask-go>${ic('chat')}Message us</button></div>` : ''}
    </section>`;
  }

  // ---------- Payments: date filter (14 Dec 2026, the last part of Erwin's date filter; supplier #333, admin #334) ----------
  // The shared picker (dist/p/date-filter.js, window.DLDates) at the top of Payments. When it narrows anything, a small card
  // adds up what happened in those dates (orders placed + what the client owes for them, payments, cancelled orders and the
  // money back), and the payment list, the cancelled orders and the orders not paid yet follow the dates, each tagged with
  // them. The account statement, "To pay" and the credit stay all time (tagged "All time"). Clients only: never our fee,
  // profit, supplier cost or "without our fee" here. Orders go by the day the client sees on them (dateKey), payments by
  // the day paid, cancelled orders by the day cancelled, refunds by the day sent. State: S.pdates (00-start.js); events in
  // 16-events.js (pdEvent).
  const pdLang = () => { const he = window.DLi18n?.lang === 'he'; return { t: he ? window.DLi18n.t : s => s, locale: he ? 'he-IL' : 'en-GB' }; };
  const pdOn = () => window.DLDates.active(S.pdates);
  const pdNoon = d => Date.parse(d + 'T12:00:00') / 1000;
  const pdOrderIn = o => window.DLDates.matchDay(window.DLClientStoreMath.dateKey(o), S.pdates);
  const pdIn = sec => window.DLDates.match(sec, S.pdates);
  // The period tag on a list header, and the "All time" tag on what stays all time (nothing while the filter is off).
  const pdTag = () => (pdOn() ? ` <span class="tag df-tag" data-df-tag data-no-i18n>${esc(window.DLDates.label(S.pdates, pdLang()))}</span>` : '');
  const pdAll = () => (pdOn() ? ` <span class="tag df-all" data-df-all data-no-i18n>${esc(pdLang().t('All time'))}</span>` : '');
  const pdPayments = () => (pdOn() ? S.payments.filter(p => pdIn(p.paidAt)) : S.payments);
  // The cancelled orders (and refunds) in the picked dates; all of them while the filter is off.
  function pdCancelled() {
    const c = S.cancelled || { orders: [], refunds: [] };
    if (!pdOn()) return { orders: c.orders || [], refunds: c.refunds || [] };
    return { orders: (c.orders || []).filter(o => window.DLDates.matchDay(o.day, S.pdates)), refunds: (c.refunds || []).filter(r => pdIn(r.refundedAt)) };
  }
  // What the picked dates add up to. Cents, so the card and the lists give the same numbers.
  function pdTotals() {
    const PO = window.DLPayOrders, placed = S.orders.filter(o => !o.archived && pdOrderIn(o)), pays = pdPayments(), cx = pdCancelled().orders;
    const paidCx = cx.filter(o => o.paid > 0);
    return { placed: placed.length, placedC: placed.reduce((n, o) => n + PO.dueCents(o, S.adjustments), 0), paid: pays.length, paidC: pays.reduce((n, p) => n + Math.round(p.amount * 100), 0),
      cancelled: cx.length, cancelledPaid: paidCx.length, backC: paidCx.reduce((n, o) => n + Math.round(o.back * 100), 0) };
  }
  function datesCard() {
    const c = S.cancelled || {}, secs = [...S.orders.filter(o => !o.archived).map(o => pdNoon(window.DLClientStoreMath.dateKey(o))), ...S.payments.map(p => p.paidAt),
      ...(c.orders || []).map(o => pdNoon(o.day)), ...(c.refunds || []).map(r => r.refundedAt)];
    return `<section class="card card-pad pd-dates" data-dates-card><h3 class="sec-title">Dates</h3>${window.DLDates.html(S.pdates, secs, pdLang())}</section>`;
  }
  // "In the dates you picked": only while the filter narrows something. No fee, profit or supplier cost (clients).
  function periodCard() {
    if (!pdOn()) return '';
    const T = pdTotals(), n = (k, one, many) => `<span data-no-i18n>${k}</span> <span>${k === 1 ? one : many}</span>`;
    const tile = (key, label, amountC, sub) => `<div class="pd-tile" data-pd="${key}"><small>${label}</small><b data-no-i18n>${amountC == null ? '' : money(amountC / 100)}</b><span>${sub}</span></div>`;
    return `<section class="card card-pad pd-period" data-df-sum><div class="pd-head"><h3 class="sec-title">In the dates you picked</h3>${pdTag()}</div>
      <p class="muted pd-sub">Only what happened in these dates. Your account statement and what you have to pay stay all time.</p>
      <div class="pd-tiles">${tile('placed', 'Orders placed', T.placedC, n(T.placed, 'order', 'orders'))}${tile('paid', 'Paid', T.paidC, n(T.paid, 'payment', 'payments'))}
        <div class="pd-tile" data-pd="cancelled"><small>Cancelled orders</small><b data-no-i18n>${T.cancelled}</b><span>${T.cancelledPaid ? `<span data-no-i18n>${T.cancelledPaid}</span> <span>were paid</span>` : '<span>none were paid</span>'}</span></div>
        ${tile('back', 'Back from cancelled orders', T.backC, n(T.cancelledPaid, 'paid order', 'paid orders'))}</div></section>`;
  }
  // The cancelled orders of the picked dates (the all-time box with the credit calculation shows while the filter is off).
  function cancelledInDates() {
    const { orders, refunds } = pdCancelled(), usd = v => `<bdi dir="ltr">${money(v)}</bdi>`, day = window.DLPayOrders.day, { t } = pdLang();
    // data-label heads each value when a phone shows a row as a small stacked card (attributes are not translated, so t()).
    const L = k => ` data-label="${esc(t(k))}"`;
    const sumC = f => orders.reduce((n, o) => n + Math.round(f(o) * 100), 0);
    const rows = orders.map(o => `<tr data-pd-cx="${o.id}"><td class="wide"><button type="button" class="link-btn" data-open-order="${o.id}"><bdi data-no-i18n>${esc(o.orderRef || '#' + o.id)}</bdi></button>${o.store ? `<small data-no-i18n>${esc(o.store)}</small>` : ''}</td>
      <td${L('Cancelled on')} data-no-i18n>${esc(day(o.day))}</td><td class="num"${L('Paid')} data-no-i18n>${o.paid ? usd(o.paid) : '—'}</td><td class="num"${L('Fee')} data-no-i18n>${o.fee ? usd(o.fee) : '—'}</td><td class="num"${L('Back')} data-no-i18n><b>${o.paid ? usd(o.back) : '—'}</b></td></tr>`).join('');
    const back = orders.filter(o => o.paid > 0).reduce((n, o) => n + Math.round(o.back * 100), 0);
    const refundRows = refunds.map(r => `<div class="cx-refund" data-pd-refund><span data-no-i18n>${esc(day(r.refundedAt))}</span><b data-no-i18n>${usd(r.amount)}</b><span data-no-i18n>${esc([r.method, r.note].filter(Boolean).join(' · '))}</span></div>`).join('');
    return `<section class="card card-pad cx-box pd-cx" data-cancelled-box data-pd-cancelled><div class="pd-head"><h3 class="sec-title">Cancelled orders</h3>${pdTag()}</div>
      ${orders.length ? `<div class="table-wrap"><table class="tbl stack pd-cx-tbl"><thead><tr><th>Order</th><th>Cancelled on</th><th class="num">Paid</th><th class="num">Fee</th><th class="num">Back</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr data-pd-cx-total><td class="wide"><b><span data-no-i18n>${orders.length}</span> <span>${orders.length === 1 ? 'order' : 'orders'}</span></b></td><td class="hide-sm"></td><td class="num"${L('Paid')} data-no-i18n>${usd(sumC(o => o.paid) / 100)}</td><td class="num"${L('Fee')} data-no-i18n>${usd(sumC(o => o.fee) / 100)}</td><td class="num"${L('Back')} data-no-i18n><b data-pd-back>${usd(back / 100)}</b></td></tr></tfoot></table></div>`
        : '<p class="muted" data-pd-none>No cancelled orders in these dates.</p>'}
      ${refundRows ? `<h4 class="cx-sub">Refunds</h4><div class="cx-refunds">${refundRows}</div>` : ''}
      <p class="note">The credit on your account stays all time: pick All time to see how it adds up.</p></section>`;
  }
  // ---------- payments ----------
  // "How to pay" box: bank details from admin settings, each with a Copy button (item #5).
  function bankRows() {
    const b = S.me.settings || {}, user = S.me.username || '';
    const rows = [['Currency', b.bank_currency], ['Account holder name', b.bank_holder], ['Account number', b.bank_account], ['ACH routing number', b.bank_ach],
      ['Wire routing number', b.bank_wire], ['SWIFT/BIC', b.bank_swift], ['Bank name', b.bank_name], ['Bank address', b.bank_address]].filter(r => r[1]);
    if (!rows.length) return '';
    const line = (label, shown, copy) => `<div class="pay-row"><span>${label}</span><b data-no-i18n>${esc(shown)}</b><button type="button" class="btn btn-sm" data-copy="${esc(copy)}">${ic('copy')}Copy</button></div>`;
    return `<div class="pay-rows">${rows.map(([l, v]) => line(l, v, v)).join('')}
        ${user ? `<div class="pay-row"><span>Payment reference</span><b><span data-no-i18n>${esc(user)}</span><small>${esc(b.bank_reference || 'Use your Direct Line username as the reference')}</small></b><button type="button" class="btn btn-sm" data-copy="${esc(user)}">${ic('copy')}Copy</button></div>` : ''}</div>`;
  }
  const confirmationCards = () => S.transfers.map(t => `<div class="confirmation-row"><div><b>${money(t.amount)}</b> <span class="muted" data-no-i18n>${esc(t.date)}</span><p><a href="/api/portal/files/${t.id}${/\.(png|jpe?g|webp|gif)$/i.test(t.filename||'') ? '?inline=1" data-photo="1' : ''}" target="_blank" rel="noopener"><span>Open confirmation</span> <small data-no-i18n>${esc(t.filename)}</small></a></p>${t.orderIds?.length ? `<small class="dim"><span>Orders you ticked:</span> ${t.orderIds.length}</small>` : ''}</div><span class="tag">${t.status === 'recorded' ? 'Recorded' : t.status === 'archived' ? 'Payment archived' : 'Pending review'}</span></div>`).join('');
  // Billed orders that are not paid yet (all stores), oldest first.
  const unpaidOrders = () => S.orders.filter(o => window.DLPayOrders.state(o, S.adjustments) === 'unpaid').sort((a, b) => window.DLClientStoreMath.dateKey(a).localeCompare(window.DLClientStoreMath.dateKey(b)) || a.createdAt - b.createdAt || a.id - b.id);
  const unpaidCents = () => unpaidOrders().reduce((n, o) => n + window.DLPayOrders.dueCents(o, S.adjustments), 0);
  // Erwin, 5 Nov 2026: what the client already has with us (cancelled-order credit, money not matched to an order) comes
  // off what they send, so "Send the total" = Balance due when every order is ticked.
  const creditCents = () => window.DLPayOrders.creditCents(unpaidCents(), S.me.summary?.outstanding || 0);
  const toSendCents = (sum = unpaidCents()) => Math.max(0, sum - creditCents());
  // Short "N orders not paid yet · $X  [Pay for orders]" line for Home and Orders (nothing when all is paid).
  function payStrip() {
    // Orders credit already pays for are not counted (QA 19 Nov 2026: Home said 11 not paid, Payments 9 + 2 covered by credit).
    const list = unpaidOrders().filter(o => !o.coveredByCredit); if (!list.length || S.me.preview || !toSendCents()) return '';
    // Reminder (portal review, 28 Oct 2026): once the oldest unpaid order is more than 14 days old the strip turns red and
    // says since when. Only a reminder: nothing is blocked or charged.
    const oldest = list.map(o => window.DLClientStoreMath.dateKey(o)).sort()[0], days = oldest ? Math.floor((Date.now() - Date.parse(oldest + 'T12:00:00Z')) / 864e5) : 0, late = days > 14, rem = S.me.payReminder;
    return `<a class="pay-strip${late || rem ? ' late' : ''}" href="#/payments?pay=1" data-pay-go><span class="pay-strip-ic">${ic('wallet')}</span><span class="pay-strip-txt">${rem ? `<em class="pay-strip-remind" data-pay-reminder>Reminder from Direct Line: please pay your bill</em>${rem.note ? `<em class="pay-strip-remind note"><bdi data-no-i18n>${esc(rem.note)}</bdi></em>` : ''}` : ''}<b>${list.length} ${list.length === 1 ? 'order' : 'orders'} not paid yet</b><small>${money(toSendCents() / 100)}${late ? ` · <span>oldest from</span> <span data-no-i18n>${esc(window.DLPayOrders.day(oldest))}</span> (<span>${days} days ago</span>)` : ''}</small></span><span class="btn btn-primary btn-sm">Pay for orders</span></a>`;
  }
  // "Not paid yet": the orders still to pay, so the client can see what the balance is made of (preview mode only;
  // clients get the same list as step 1 of "Pay for your orders").
  function unpaidCard() {
    // With dates picked (14 Dec 2026) the list follows them, is tagged with them and shows for every client, open.
    const list = sortList(unpaidOrders().filter(o => !pdOn() || pdOrderIn(o)), 'portal-unpaid', UNPAID_SORTS);
    if (!list.length) return pdOn() ? `<section class="card card-pad unpaid-card" data-unpaid><div class="pd-head"><h3 class="sec-title">Not paid yet</h3>${pdTag()}</div><p class="muted" data-pd-none>Nothing in these dates.</p></section>` : '';
    const due = list.reduce((n, o) => n + window.DLPayOrders.dueCents(o, S.adjustments), 0) / 100;
    return `<details class="card card-pad unpaid-card" data-unpaid${S.unpaidOpen || pdOn() ? ' open' : ''}><summary><h3 class="sec-title">Not paid yet</h3>${pdTag()}<span class="muted"><b data-no-i18n>${list.length}</b> <span>${list.length === 1 ? 'order' : 'orders'}</span> · <b data-no-i18n data-pd-unpaid-sum>${money(due)}</b></span></summary>
      ${list.length > 1 ? `<div class="list-sort">${sortPick('portal-unpaid', UNPAID_SORTS)}</div>` : ''}<div class="po-list read">${list.map(o => `<a class="po-row" href="#/orders" data-open-order="${o.id}"><span class="po-main"><b data-no-i18n>${esc(orderName(o))}</b><small><span data-no-i18n>${esc(window.DLPayOrders.day(window.DLClientStoreMath.dateKey(o)))}</span>${o.buyerName ? ` · <span data-no-i18n>${esc(o.buyerName)}</span>` : ''}</small></span><b class="po-amt">${money(window.DLPayOrders.dueCents(o, S.adjustments) / 100)}</b></a>`).join('')}</div>
      <p class="note" style="margin:10px 0 0">An order shows as paid once Direct Line records your payment for it.</p></details>`;
  }
  // "Not due yet" (Erwin, 6 Dec 2026): orders on hold while their final price is checked. They are not in Balance due,
  // Send the total or the checklist; the client gets a notice when the price is final.
  function heldCard() {
    const PO = window.DLPayOrders, list = S.orders.filter(o => !o.archived && PO.state(o, S.adjustments) === 'held').sort((a, b) => window.DLClientStoreMath.dateKey(a).localeCompare(window.DLClientStoreMath.dateKey(b)) || a.id - b.id); if (!list.length) return '';
    return `<section class="card card-pad held-card" data-held-card><h3 class="sec-title">Not due yet: price being checked</h3>
      <p class="muted">${list.length === 1 ? 'This order is' : 'These orders are'} not part of your balance. Don’t pay for ${list.length === 1 ? 'it' : 'them'} yet: we’ll let you know when the final price is ready.</p>
      <div class="po-list read">${list.map(o => `<a class="po-row" href="#/orders" data-open-order="${o.id}"><span class="po-main"><b data-no-i18n>${esc(orderName(o))}</b><small><span dir="auto">${esc(o.hold.reason)}</span>${o.hold.until ? ` · <span>expected</span> <span data-no-i18n>${esc(PO.day(o.hold.until))}</span>` : ''}</small></span><span class="pay-tag held">Waiting for final price</span></a>`).join('')}</div></section>`;
  }
  // Billing details for the receipts of paid bills (Ada needs them for the invoice header).
  function billingCard() {
    const b = S.billing, edit = !S.me.preview && (!b || S.billingEdit), v = k => esc(b?.[k] || '');
    const view = b ? `<div class="bill-view"><p><b data-no-i18n>${v('name')}</b>${b.company ? `<br><span data-no-i18n>${v('company')}</span>` : ''}</p><p data-no-i18n style="white-space:pre-line">${v('address')}</p><p data-no-i18n>${[b.email, b.phone].filter(Boolean).map(esc).join(' · ')}</p></div>` : '<p class="muted">No billing details yet.</p>';
    const form = `<form id="billing-form" class="form-grid" novalidate>
        <label class="field"><span>Full name</span><input name="name" maxlength="120" autocomplete="name" value="${v('name')}"></label>
        <label class="field"><span>Company name <small>optional</small></span><input name="company" maxlength="120" autocomplete="organization" value="${v('company')}"></label>
        <label class="field full"><span>Billing address</span><textarea name="address" rows="3" maxlength="400" autocomplete="street-address">${v('address')}</textarea></label>
        <label class="field"><span>Email</span><input name="email" type="email" maxlength="160" autocomplete="email" value="${v('email')}"></label>
        <label class="field"><span>Phone</span><input name="phone" type="tel" maxlength="60" autocomplete="tel" value="${v('phone')}"></label>
        <p class="note full" style="margin:0">Name, address and an email or a phone number are needed.</p>
        <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save billing details</button>${b ? '<button type="button" class="btn" data-billing-cancel>Cancel</button>' : ''}<p class="form-msg" data-billing-msg style="margin:0"></p></div></form>`;
    return `<section class="card card-pad bill-card" data-billing><div class="bill-head"><h3 class="sec-title">Billing details for your receipts</h3>${b && !edit && !S.me.preview ? '<button type="button" class="btn btn-sm" data-billing-edit>Edit</button>' : ''}</div><p class="note">Direct Line puts these details on the receipts for the bills you pay.</p>${edit ? form : view}</section>`;
  }
  /* "Pay for your orders" (Erwin, 23 Oct 2026): 1 tick the orders (all unpaid ones ticked to start), 2 send the total by
     bank transfer, 3 upload the confirmation with the amount filled in from the ticks and the orders attached.
     Typing another amount stops the automatic fill; a note says how it differs from the ticked orders. */
  // The orders of the client's latest transfer confirmation: the others in the list are New (7 Dec 2026).
  const lastPaidIds = () => { const t = [...S.transfers].filter(x => x.status !== 'archived' && x.orderIds?.length).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]; return t ? new Set(t.orderIds) : null; };
  function payFlow() {
    if (S.me.preview) return `${unpaidCard()}${heldCard()}${S.transfers.length ? `<section class="card card-pad"><h3 class="sec-title">Your transfer confirmations</h3>${confirmationCards()}</section>` : ''}`;
    const list = unpaidOrders(), PO = window.DLPayOrders, credit = creditCents(), total = toSendCents(), today = localDay(), bank = bankRows();
    const amt = c => (c / 100).toFixed(2);
    const step = (n, title, body) => `<li class="pf-step"><span class="pf-n">${n}</span><div class="pf-body"><h4>${title}</h4>${body}</div></li>`;
    const ticks = list.length ? step(1, 'Choose the orders you are paying for', PO.checklist({ orders: list, checked: new Set(list.map(o => o.id)), adjustments: S.adjustments, orderName, dateOf: o => PO.day(window.DLClientStoreMath.dateKey(o)), esc, compare: false, credit, lastIds: lastPaidIds() })) : '';
    const n0 = list.length ? 1 : 0;
    const send = step(n0 + 1, list.length ? `<span>Send the total</span> <b class="pf-total" data-pf-total>${money(total / 100)}</b> <span>by bank transfer</span>` : 'Send your payment by bank transfer',
      `${list.length && credit ? `<p class="pf-credit" data-pf-credit><span>Ticked orders</span> <b data-no-i18n data-pf-sum>${money(unpaidCents() / 100)}</b> <span>minus the credit on your account</span> <b data-no-i18n><bdi dir="ltr">-${money(credit / 100)}</bdi></b></p>` : ''}${list.length ? `<p class="pf-copy"><button type="button" class="btn btn-sm" data-copy="${amt(total)}" data-pf-copy>${ic('copy')}Copy amount</button></p>` : ''}${bank || '<p class="muted">Use the bank details Direct Line gave you.</p>'}`);
    const upload = step(n0 + 2, 'Upload the transfer confirmation', `<div class="form-grid">
        <label class="field"><span>Amount you sent (USD)</span><input name="amount" type="number" min="0.01" max="9999999" step="0.01" required value="${list.length ? amt(total) : ''}"></label>
        <label class="field"><span>Transfer date</span><input name="date" type="date" value="${today}" required></label>
        <label class="field full"><span>Confirmation file</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required><small>PDF, JPG, PNG or WebP. Maximum 2 MB.</small></label>
        <p class="po-gap full" data-pf-gap></p>
        <div class="field full"><button type="submit" class="btn btn-primary">Send confirmation</button></div><p class="form-msg full" data-transfer-msg role="status"></p>
        <p class="note full" style="margin:0">Your orders show as paid once Direct Line records your payment.</p></div>`);
    return `${pdOn() ? unpaidCard() : ''}<section class="card card-pad pay-flow" id="pay-flow"><h3 class="sec-title">${list.length ? 'Pay for your orders' : 'Pay Direct Line'}${pdAll()}</h3>${list.length ? '' : '<p class="muted">You have no unpaid orders. You can still send a payment, for example in advance.</p>'}
      <form id="transfer-form" novalidate><ol class="pf-steps">${ticks}${send}${upload}</ol></form></section>
      ${heldCard()}
      ${S.transfers.length ? `<section class="card card-pad"><h3 class="sec-title">Your transfer confirmations</h3>${confirmationCards()}</section>` : ''}`;
  }
  // Keeps the total, the Copy button and (until the client types their own) the amount in step with the ticks.
  function syncPayFlow(f, typed) {
    const on = [...f.querySelectorAll('[name=poOrder]:checked')], ticked = on.reduce((n, i) => n + Number(i.dataset.cents || 0), 0), box = f.querySelector('[data-po]');
    if (!box) return;
    const credit = Number(box.dataset.credit || 0), sum = Math.max(0, ticked - credit), what = credit ? 'the ticked orders minus your credit' : 'the ticked orders';
    if (typed) f.dataset.amountTyped = '1';
    else if (f.dataset.amountTyped !== '1') f.amount.value = sum ? (sum / 100).toFixed(2) : '';
    const t = f.querySelector('[data-pf-total]'); if (t) t.textContent = money(sum / 100);
    const ps = f.querySelector('[data-pf-sum]'); if (ps) ps.textContent = money(ticked / 100);
    const c = f.querySelector('[data-pf-copy]'); if (c) c.dataset.copy = (sum / 100).toFixed(2);
    const g = f.querySelector('[data-pf-gap]'), sent = Math.round(Number(f.amount.value || 0) * 100);
    g.textContent = !on.length ? 'No orders ticked: the payment won’t be linked to orders.' : !(sent > 0) || sent === sum ? '' : sent > sum ? `The amount is ${money((sent - sum) / 100)} more than ${what}.` : `The amount is ${money((sum - sent) / 100)} less than ${what}.`;
    g.className = 'po-gap full' + (g.textContent ? ' warn' : '');
  }
  function bindPayments() {
    const lc = $('[data-client-ledger-chart]'); if (lc) window.DLLedgerUI.clientChart(lc, S.ledgerMonths, { money, key: 'dl-client-ledger-' + S.me.id, title: 'Billed and paid by month' });
    // "Pay now" next to the amount to pay (UX pass, 18 Nov 2026): straight to step 1 of Pay for your orders.
    $('[data-pay-jump]')?.addEventListener('click', () => { if (payTab() !== 'pay') { S.payTab = 'pay'; history.replaceState(null, '', '#/payments?tab=pay'); renderView(); }
      const el = $('#pay-flow'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.querySelector('input,button')?.focus({ preventScroll: true }); } });
    $('.pay-tabs')?.addEventListener('click', e => { const b = e.target.closest('[data-pay-tab]'); if (!b || b.dataset.payTab === payTab()) return;
      S.payTab = b.dataset.payTab; history.replaceState(null, '', '#/payments?tab=' + S.payTab); renderView(); $('[data-pay-tab].on')?.focus(); });
    $('.pay-tabs')?.addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const all = $$('[data-pay-tab]'), i = all.indexOf(document.activeElement); if (i < 0) return;
      const step = (e.key === 'ArrowRight') !== (document.documentElement.dir === 'rtl') ? 1 : -1; all[(i + step + all.length) % all.length].click(); e.preventDefault(); });
    const bc=$('[data-billing]');
    bc?.addEventListener('click',e=>{if(e.target.closest('[data-billing-edit]')){S.billingEdit=true;renderView();}else if(e.target.closest('[data-billing-cancel]')){S.billingEdit=false;renderView();}});
    const bf=$('#billing-form');
    if(bf){bf.addEventListener('input',()=>{bf.dataset.dirty='1';});bf.addEventListener('submit',async e=>{e.preventDefault();const b=$('[type=submit]',bf),m=$('[data-billing-msg]',bf);m.textContent='';m.className='form-msg';b.disabled=true;
      try{const r=await api('/billing',{method:'PUT',body:{name:bf.name.value,company:bf.company.value,address:bf.address.value,email:bf.email.value,phone:bf.phone.value}});S.billing=r.billing;S.billingEdit=false;bf.dataset.dirty='';renderView();N.popup({icon:'check',title:'Billing details saved.'});}
      catch(ex){m.textContent=ex.message;m.className='form-msg err';b.disabled=false;}});}
    $('[data-unpaid]')?.addEventListener('toggle',e=>{S.unpaidOpen=e.target.open;});
    const monthly=$('#invoice-month-form');if(monthly)monthly.addEventListener('submit',async e=>{e.preventDefault();const msg=$('[data-month-msg]',monthly),b=$('[type=submit]',monthly);msg.textContent='';b.disabled=true;try{const r=await fetch('/api/portal/invoices/month?month='+encodeURIComponent(monthly.month.value),{credentials:'same-origin'});if(!r.ok)throw new Error(r.status===404?'No receipts for this month.':'Could not download the receipts.');const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='Direct-Line-receipts-'+monthly.month.value+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(ex){msg.textContent=ex.message;}finally{b.disabled=false;}});

    const f=$('#transfer-form'); if (!f) return;
    f.addEventListener('input',e=>{if(e.target.matches('[data-po-q],[data-po-sort]'))return;f.dataset.dirty='1';syncPayFlow(f,e.target===f.amount);});
    if (S.payOpen) { S.payOpen = false; requestAnimationFrame(() => $('#pay-flow')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
    f.addEventListener('submit',async e=>{
      e.preventDefault();const b=$('[type=submit]',f), m=$('[data-transfer-msg]',f), file=f.file.files[0];
      if (!file || !f.amount.value || !f.date.value) {m.textContent='Fill in the amount, date and confirmation file.';return;} if (file.size>2*1024*1024) {m.textContent='The file is too large. Maximum 2 MB.';return;}
      b.disabled=true;f.dataset.dirty='1';
      try {
        const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Could not read the file.'));r.readAsDataURL(file);});
        const result=await api('/transfers',{method:'POST',body:{amount:Number(f.amount.value),date:f.date.value,file:{data,filename:file.name},orderIds:window.DLPayOrders.picked(f)}});
        f.dataset.dirty='';await refresh();N.popup({icon:'check',title:result.transfer.status==='pending' ? 'Confirmation sent for review.' : 'This confirmation is already on file.'});
      } catch(ex) {m.textContent=ex.message;b.disabled=false;}
    });
  }
  const homeRange=()=>window.DLClientStoreMath.periodRange(S.period,S.from,S.to)||window.DLClientStoreMath.periodRange('month');
  const inRange=(o,r)=>{const d=window.DLClientStoreMath.dateKey(o);return d>=r.from&&d<=r.to;};
  const storeOrders=()=>S.orders.filter(o=>!S.storeId||o.storeId===S.storeId);
  function storeSwitcher(){return `<div data-store-switcher>${S.stores.length>1?`<div class="chips store-switcher"><button class="chip${!S.storeId?' on':''}" type="button" data-select-store="0">All stores</button>${S.stores.map(s=>`<button class="chip${s.id===S.storeId?' on':''}" type="button" data-select-store="${s.id}">${window.DLClientStoreUI.label(s)}</button>`).join('')}<a class="chip" href="#/stores">+ Add store</a></div>`:''}</div>`;}
  function selectStore(id){S.storeId=Number(id)||0;store.set('dl-client-store-'+S.me.id,S.storeId);location.hash='#/'+S.route+(S.id?'/'+S.id:'')+'?store='+S.storeId;}
  // Shop status filter (Erwin, 27 Oct 2026): All / Active / Suspended, remembered on this device.
  function viewStores(){const f=store.get('dl-store-status','all'),n=k=>S.stores.filter(s=>k==='all'||s.status===k).length,shown=sortList(S.stores.filter(s=>f==='all'||s.status===f),'portal-stores',window.DL.LIST_SORTS.stores);
    return `<div class="chips store-filter" role="group" aria-label="Shop status">${[['all','All'],['active','Active'],['suspended','Suspended']].map(([k,t])=>`<button type="button" class="chip${f===k?' on':''}" aria-pressed="${f===k}" data-store-status="${k}">${t}</span> <b data-no-i18n>${n(k)}</b></button>`).join('')}${S.stores.length>1?sortPick('portal-stores',window.DL.LIST_SORTS.stores):''}</div>${S.me.preview?'':`<details class="card card-pad store-add"><summary class="btn btn-primary">${ic('plus')}<span>Add store</span></summary>${window.DLClientStoreUI.form(null,S.me.id)}</details>`}${shown.length?shown.map(s=>`<section class="card card-pad store-card${s.status==='suspended'?' is-suspended':''}">${window.DLClientStoreUI.label(s)}${S.me.preview?'':`<details class="store-edit"><summary class="btn btn-sm" data-store-edit="${s.id}">${ic('edit')}<span>Edit store</span></summary>${window.DLClientStoreUI.form(s,S.me.id)}</details>`}</section>`).join(''):'<p class="muted card card-pad">No shops with this status.</p>'}`;}
  function bindStores(){
    for(const b of $$('[data-store-status]'))b.addEventListener('click',()=>{store.set('dl-store-status',b.dataset.storeStatus);renderView();});
    for(const f of $$('[data-client-store-form]')){
      f.addEventListener('input',e=>{f.dataset.dirty='1';if(e.target.name==='color')f.dataset.colourEdited='1';});
      f.addEventListener('submit',async e=>{
        e.preventDefault();const b=$('[type=submit]',f),m=$('[data-store-msg]',f);
        if(b.disabled)return;
        b.disabled=true;f.dataset.dirty='1';m.textContent='Saving store...';
        try{
          const result=await api('/client-stores'+(f.dataset.clientStoreForm?'/'+f.dataset.clientStoreForm:''),{method:'POST',body:{name:f.storeName.value,platform:f.platform.value,link:f.link.value,color:f.dataset.clientStoreForm||f.dataset.colourEdited?f.color.value:undefined,archived:!!f.archived?.checked,status:f.status?.value||'active'}});
          // Save succeeds independently of unrelated background requests. Keep other drafts.
          const drafts=$$('[data-client-store-form]').filter(other=>other!==f&&other.dataset.dirty).map(other=>({id:other.dataset.clientStoreForm,colourEdited:other.dataset.colourEdited,values:[...other.elements].filter(el=>el.name).map(el=>[el.name,el.type==='checkbox'?el.checked:el.value])}));
          S.stores=S.stores.filter(s=>s.id!==result.store.id).concat(result.store).sort((a,b)=>a.id-b.id);
          if(S.route==='stores'){
            renderView();
            for(const draft of drafts){
              const other=$$('[data-client-store-form]').find(el=>el.dataset.clientStoreForm===draft.id);if(!other)continue;
              for(const [name,value] of draft.values){const el=other.elements.namedItem(name);if(el.type==='checkbox')el.checked=value;else el.value=value;}
              other.dataset.dirty='1';if(draft.colourEdited)other.dataset.colourEdited='1';
            }
            const saved=$$('[data-client-store-form]').find(el=>el.dataset.clientStoreForm===String(result.store.id));
            if(saved)$('[data-store-msg]',saved).textContent='Store saved.';
          }
          N.popup({icon:'check',title:'Store saved.'});
        }catch(ex){m.textContent=ex.message;b.disabled=false;}
      });
    }
  }
  // Hebrew: a claim is feminine (תביעה פתוחה), unlike the admin's filter chips (QA 19 Nov 2026).
  const claimStatus=s=>{const he=window.DLi18n?.lang==='he'&&{open:'פתוחה',approved:'אושרה',rejected:'נדחתה',resolved:'טופלה'}[s];return he?`<span data-no-i18n>${he}</span>`:({open:'Open',approved:'Approved',rejected:'Rejected',resolved:'Resolved'}[s]||s);};
  function claimCard(c){return c?`<section class="card card-pad"><h3 class="sec-title">Claim</h3><p><span>${claimStatus(c.status)}</span> · <span>${c.resolution==='refund'?'Refund':'Reshipment'}</span>${UI.CLAIM_LABEL[c.problem]?` · <span>${UI.CLAIM_LABEL[c.problem]}</span>`:''}</p><p data-no-i18n>${esc(c.description)}</p>${c.reply?`<p><span>Admin reply</span>: <span data-no-i18n>${esc(c.reply)}</span></p>`:''}${c.reshipmentOrderId?`<button class="btn btn-sm" type="button" data-open-order="${c.reshipmentOrderId}">Open reshipment</button>`:''}${c.fileIds.length?`<div class="claim-files">${UI.claimFiles(c).map(f=>`<a class="btn btn-sm" href="/api/portal/files/${f.id}" target="_blank" rel="noopener">${f.label}</a>`).join('')}</div>`:''}</section>`:'';}
  function showClaimForm(o){
    const lost=o.claimEligibility.lost,refund=lost||o.claimEligibility.refund;
    $('#claim-form')?.remove();const info=$('[data-d-info]',UI.getDrawer().body);info.insertAdjacentHTML('beforeend',`<section class="card card-pad"><form id="claim-form" class="form-grid" data-order-id="${o.id}"><h3 class="full">${lost?'Report lost parcel':'Report a problem'}</h3>${lost?'':`<p class="note full">${refund?`<b data-no-i18n>${o.claimEligibility.daysLeft}</b> <span>days left to choose a full refund or a reshipment</span>`:'Refunds are available within 7 days of delivery.'}</p><label class="field full"><span>Problem type</span><select name="problem"><option value="damaged">Damaged</option><option value="defective">Defective</option><option value="missing_parts">Missing parts</option><option value="wrong_item">Wrong item</option></select></label>`}<label class="field full"><span>Description</span><textarea name="description" maxlength="2000"${lost?'':' required'}></textarea></label><label class="field full"><span>Resolution</span><select name="resolution">${refund?'<option value="refund">Refund</option>':''}<option value="reshipment">Reshipment</option></select></label>${lost?'':`<label class="field full"><span>Photo or video of the problem</span><input name="proof" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" required><small>Maximum 2 MB per file; 3 MB total.</small></label><label class="field full"><span>Photo of the shipping label</span><input name="label" type="file" accept="image/jpeg,image/png,image/webp" required></label>`}<button type="submit" class="btn btn-primary">Submit claim</button><p class="form-msg full" data-claim-msg></p></form></section>`);
    const f=$('#claim-form');f.dataset.dirty='1';f.scrollIntoView({block:'start',behavior:'smooth'});f.addEventListener('submit',async e=>{e.preventDefault();const b=$('[type=submit]',f),m=$('[data-claim-msg]',f);b.disabled=true;try{const read=async input=>{const file=input.files[0];if(!file)throw new Error('Add the required evidence files.');if(file.size>2*1024*1024)throw new Error('The file is too large. Maximum 2 MB.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});return{filename:file.name,data};};const body={problem:lost?'lost':f.problem.value,description:f.description.value,resolution:f.resolution.value};if(!lost){body.proof=await read(f.proof);body.label=await read(f.label);}await api('/orders/'+o.id+'/claims',{method:'POST',body});f.dataset.dirty='';await refresh();N.popup({icon:'check',title:'Claim submitted.'});}catch(ex){m.textContent=ex.message;b.disabled=false;}});
  }
  // Customer name, address, phone and country: editable by the client until the parcel ships.
  function showCustomerForm(o){
    $('#customer-form')?.closest('section')?.remove();
    const info=$('[data-d-info]',UI.getDrawer().body),running=o.status==='processing';
    info.insertAdjacentHTML('afterbegin',`<section class="card card-pad"><form id="customer-form" class="form-grid" novalidate><h3 class="full">Change customer details</h3>
      <p class="note full"><span>${running?'Your order is already in progress. Direct Line is told about the change and passes it on to the supplier. If the parcel is already packed, we will message you.':'Direct Line is told about the change straight away.'}</span> <span>You can change these until the parcel ships.</span></p>
      <label class="field full" data-f="buyerName"><span>Customer name</span><input name="buyerName" required maxlength="160" autocomplete="off" value="${esc(o.buyerName)}"></label>
      <label class="field full" data-f="address1"><span>Full address and phone <small>street, city, state, postal code, phone</small></span><textarea name="address1" required maxlength="2000" rows="4" autocomplete="off">${esc(UI.addressText(o))}</textarea></label>
      <label class="field full" data-f="destination"><span>Country</span><select name="destination" required autocomplete="off"></select></label>
      <label class="field full" data-other-country hidden><span>Country name</span><input name="otherCountry" maxlength="60" autocomplete="off" placeholder="e.g. Sweden"></label>
      <label class="field full" data-f="taxNumber"><span>Tax number <small>optional · the VAT or IOSS number on the order (Etsy, eBay, Amazon)</small></span><input name="taxNumber" maxlength="300" autocomplete="off" data-no-i18n value="${esc(o?.taxNumber)}" placeholder="e.g. IOSS IM3720000224, EUR 72.37"></label><label class="field full" data-f="giftMessage"><span>Gift message <small>optional · the supplier adds it to the parcel</small></span><textarea name="giftMessage" maxlength="1000" rows="3" autocomplete="off" data-no-i18n>${esc(o?.giftMessage)}</textarea></label>
      <div class="full" style="display:flex;gap:10px;flex-wrap:wrap"><button type="submit" class="btn btn-primary">Save customer details</button><button type="button" class="btn" data-customer-cancel>Cancel</button></div>
      <p class="form-msg full" data-customer-msg role="alert"></p></form></section>`);
    const f=$('#customer-form'),dest=window.DL.destinationPicker(f.destination,$('[data-other-country]',f));dest.set(o.destination||'');
    f.dataset.dirty='1';f.scrollIntoView({block:'start',behavior:'smooth'});
    f.addEventListener('input',e=>{e.target.closest('[data-f]')?.classList.remove('bad');const m=$('[data-customer-msg]',f);if(m.classList.contains('err')){m.textContent='';m.className='form-msg full';}});
    f.addEventListener('submit',async e=>{
      e.preventDefault();const b=$('[type=submit]',f),m=$('[data-customer-msg]',f);if(b.disabled)return;
      const name=f.buyerName.value.trim(),address=f.address1.value.trim(),country=dest.get(),missing=[];
      for(const [key,ok,label] of [['buyerName',name,'customer name'],['address1',address,'full address'],['destination',country,'country']]){f.querySelector(`[data-f="${key}"]`)?.classList.toggle('bad',!ok);if(!ok)missing.push(label);}
      if(missing.length){m.textContent='Please fill in: '+missing.join(', ')+'.';m.className='form-msg full err';return;}
      b.disabled=true;m.textContent='';
      try{
        await api('/orders/'+o.id,{method:'PUT',body:{buyerName:name,...UI.addressFields(address,o),destination:country,taxNumber:f.taxNumber.value,giftMessage:f.giftMessage.value}});
        f.dataset.dirty='';await refresh();chatCtl?.reload?.();
        N.popup({icon:'check',title:'Customer details updated',text:running?'Direct Line has been told. If the parcel is already packed, we will message you.':'Direct Line has been told about the change.'},{duration:7000});
      }catch(ex){m.textContent=ex.message;m.className='form-msg full err';b.disabled=false;}
    });
  }
  // My Products: filter by status (remembered), search, newest change first; "Updated" marks prices set since the last visit.
  const P_FILTERS=[['all','All'],['awaiting_quote','Waiting for price'],['approved','Priced'],['not_available','Not available']];
  const P_TONE={awaiting_quote:'t-pending',approved:'t-delivered',not_available:'t-cancelled'};
  const productStatus=s=>({awaiting_quote:'Waiting for price',approved:'Priced',not_available:'Not available'}[s]||s);
  const productsSeenKey=()=>'dl-products-seen-'+S.me.id;
  // Shipping per order (one parcel) from the supplier, added once to an order of this product.
  const shipLine=p=>p.shipping!=null?`<small class="mp-ship"><span>Shipping per order</span> <b>${money(p.shipping)}</b></small>`:'<small class="dim">Shipping not added yet</small>';
  function productRow(p){
    const fresh=S.productsSeenBefore&&p.status!=='awaiting_quote'&&p.updatedAt>S.productsSeenBefore;
    const price=p.status==='not_available'?'':p.priceOptions?`<ul class="price-options">${p.priceOptions.map(o=>`<li><span data-no-i18n>${esc(o.label)}</span> <b>${money(o.unitPrice)}</b></li>`).join('')}</ul>${shipLine(p)}`:p.unitPrice!=null?`<b class="mp-price">${money(p.unitPrice)}</b><small class="dim">per item</small>${shipLine(p)}`:'<small class="dim">Our supplier is checking the price.</small>';
    return `<article class="mp-row${fresh?' is-new':''}" data-open-product="${p.id}">${p.photoIds[0]?`<img src="/api/portal/products/${p.id}/photos/${p.photoIds[0]}" width="112" height="112" alt="Product photo" loading="lazy">`:'<span class="mp-ph"></span>'}<div class="mp-main"><button type="button" class="mp-name" data-open-product="${p.id}" data-no-i18n>${esc(productName(p))}</button>${p.variant?`<small data-no-i18n>${esc(p.variant)}</small>`:''}${p.competitorPrice?`<small class="mp-comp"><span>Competitor price</span>: <b data-no-i18n><bdi>${esc(p.competitorPrice)}</bdi></b></small>`:''}<small><a href="${esc(p.link)}" target="_blank" rel="noopener">Product link</a> · <span>Updated</span> <time data-no-i18n datetime="${new Date(p.updatedAt*1000).toISOString()}" title="${esc(fullDate(p.updatedAt))}">${esc(new Date(p.updatedAt*1000).toLocaleDateString('en-GB',{timeZone:window.DL.displayTimeZone()}))}</time></small>${p.note?`<p class="mp-note" data-no-i18n>${esc(p.note)}</p>`:''}</div><div class="mp-side"><span class="chip mp-status ${P_TONE[p.status]||''}"><i class="dot"></i>${productStatus(p.status)}</span>${window.DLOrderUI.revTag(p)}${fresh?`<span class="tag tag-gold">${p.status==='approved'?'New price':'Updated'}</span>`:''}${price}</div></article>`;
  }
  // Product details in the side panel: all photos, price (or each option), supplier note, dates, and "Order this product".
  // From a notification: the products page, then that product's panel (opened after the page renders).
  function showProduct(id){ if (S.route === 'products' && id) { openProduct(id); return; } S.openProductId = id || null; go('products'); }
  function openProduct(id){
    const p=S.products.find(x=>x.id===Number(id));if(!p)return;
    const d=UI.getDrawer();chatCtl?.destroy();chatCtl=null;d.foot.dataset.confirm='';d.onClose=null;d.open('p'+p.id);d.save=()=>({label:productName(p),restore:()=>openProduct(p.id)});
    d.head.innerHTML=`<h2 data-no-i18n>${esc(productName(p))}</h2><p><span class="chip mp-status ${P_TONE[p.status]||''}"><i class="dot"></i>${productStatus(p.status)}</span></p>`;
    const row=(label,value)=>value?`<div><dt>${label}</dt><dd>${value}</dd></div>`:'';
    const price=p.status==='not_available'?'<span class="dim">—</span>':p.priceOptions?`<ul class="price-options">${p.priceOptions.map(o=>`<li><span data-no-i18n>${esc(o.label)}</span> <b>${money(o.unitPrice)}</b></li>`).join('')}</ul>`:p.unitPrice!=null?`<b>${money(p.unitPrice)}</b>`:'<span class="dim">Our supplier is checking the price.</span>';
    d.body.innerHTML=`${p.photoIds.length?`<section class="mp-photos">${p.photoIds.map(ph=>`<a href="/api/portal/products/${p.id}/photos/${ph}" title="Open full size"><img src="/api/portal/products/${p.id}/photos/${ph}" alt="Product photo"></a>`).join('')}</section>`:''}
      <section class="card card-pad"><h3 class="sec-title">Price per item</h3>${price}${p.status==='approved'?`<div class="money-rows" style="margin-top:10px"><div><span>Shipping per order</span><span>${p.shipping!=null?`<b>${money(p.shipping)}</b>`:'<span class="dim">Not added yet</span>'}</span></div></div><p class="note" style="margin:10px 0 0">Shipping is added once to each order, whatever the quantity.</p>`:''}${p.note?`<p class="mp-note" data-no-i18n>${esc(p.note)}</p>`:''}${p.status==='approved'||p.revision?revisionBlock('product',p,p.status==='approved'):''}</section>
      <section class="card card-pad"><h3 class="sec-title">Competitor price</h3>${S.me.preview?(p.competitorPrice?`<p data-no-i18n><bdi>${esc(p.competitorPrice)}</bdi></p>`:'<p class="dim">Not added</p>'):`<form id="comp-form" class="comp-form"><input name="competitorPrice" dir="auto" maxlength="200" autocomplete="off" aria-label="Competitor price" placeholder="e.g. $24.90 on Etsy shop X" value="${esc(p.competitorPrice)}"><button type="submit" class="btn">Save</button></form><p class="form-msg" data-comp-msg></p>`}<p class="note" style="margin:6px 0 0">What other shops charge for this product. Our supplier sees it next to your product.</p></section>
      <section class="card card-pad"><dl class="kv">${row('Variation',p.variant?`<span data-no-i18n>${esc(p.variant)}</span>`:'')}${row('Expected per month',p.expectedQuantity?String(p.expectedQuantity):'')}${row('Sent for quote',`<time data-no-i18n>${esc(fullDate(p.createdAt))}</time>`)}${row('Updated',`<time data-no-i18n>${esc(fullDate(p.updatedAt))}</time>`)}${row('Product link',`<a href="${esc(p.link)}" target="_blank" rel="noopener" data-no-i18n>${esc(p.link)}</a>`)}</dl></section>`;
    const cf=$('#comp-form',d.body);if(cf)cf.addEventListener('submit',async e=>{e.preventDefault();const b=$('[type=submit]',cf),m=$('[data-comp-msg]',d.body);b.disabled=true;m.textContent='';m.className='form-msg';try{await api('/products/'+p.id,{method:'PUT',body:{competitorPrice:cf.competitorPrice.value}});await refresh();N.popup({icon:'check',title:'Competitor price saved'},{duration:4000});}catch(ex){m.textContent=ex.message;m.className='form-msg err';}b.disabled=false;});
    d.foot.innerHTML=p.status==='approved'&&!S.me.preview?`<a class="btn btn-primary" href="#/new" data-order-product="${p.id}" data-close-drawer>${ic('plus')}Order this product</a><button type="button" class="btn" data-close-drawer>Close</button>`:`<button type="button" class="btn" data-close-drawer>Close</button>`;
  }
  function productListHTML(){
    const f=S.productFilter,q=(S.productQ||'').trim().toLowerCase();
    const shown=S.products.filter(p=>(f==='all'||p.status===f)&&(!q||[productName(p),p.variant,p.link].join(' ').toLowerCase().includes(q)));
    const sorted=sortList(shown,'portal-products',PRODUCT_SORTS);
    const first=sorted.slice(0,listShown('products',[f,q].join('|')));
    return sorted.length?first.map(productRow).join('')+listMore('products',first.length,sorted.length):empty('tag',S.products.length?'No products match':'No products yet',S.products.length?'Try another filter or search.':'Send a product for a quote and its price shows up here.');
  }
  function productChips(){const n=k=>k==='all'?S.products.length:S.products.filter(p=>p.status===k).length;return P_FILTERS.map(([k,l])=>`<button type="button" class="chip${S.productFilter===k?' on':''} ${P_TONE[k]||''}" data-pfilter="${k}" aria-pressed="${S.productFilter===k}">${k!=='all'?'<i class="dot"></i>':''}${l} <span>${n(k)}</span></button>`).join('');}
  function viewProducts(){
    if(!S.productFilter)S.productFilter=store.get('dl-products-filter','all');
    const add=S.me.preview?'':`<details class="card card-pad add-product" data-add-product${S.addProductOpen||!S.products.length?' open':''}><summary><span><b>Send a product for a quote</b><small class="dim">Check product prices before you sell them</small></span><span class="btn btn-primary btn-sm">${ic('plus')}Add product</span></summary><form id="product-form" class="form-grid"><label class="field"><span>Product name <small>optional</small></span><input name="name" maxlength="160"></label><label class="field"><span>Product link</span><input name="link" type="url" maxlength="1000" required></label><label class="field"><span>Variant notes</span><input name="variant" maxlength="500"></label><label class="field"><span>Expected monthly quantity <small>optional</small></span><input name="expectedQuantity" type="number" min="1" step="1"></label><label class="field full"><span>Competitor price <small>optional · what other shops charge</small></span><input name="competitorPrice" dir="auto" maxlength="200" autocomplete="off" placeholder="e.g. $24.90 on Etsy shop X"></label><label class="field full"><span>Product photos <small>one to three</small></span><input name="photos" type="file" accept="image/*" multiple required></label><button type="submit" class="btn btn-primary">Send for quote</button><p class="form-msg" data-product-msg></p><p class="note full" style="margin:0">Our supplier checks the product price. You’ll see it here as the price per item; shipping is added on each order.</p></form></details>`;
    return `${add}<section class="card card-pad"><h3 class="sec-title">My Products</h3><div class="toolbar mp-toolbar"><div class="chips" data-pchips>${productChips()}</div><label class="search"><span class="sr">Search products</span>${ic('search')}<input type="search" placeholder="Search products…" value="${esc(S.productQ||'')}" data-pq></label>${sortPick('portal-products',PRODUCT_SORTS)}</div><div data-plist>${productListHTML()}</div></section>`;
  }
  function bindProducts(){
    $('[data-pchips]')?.addEventListener('click',e=>{const b=e.target.closest('[data-pfilter]');if(!b)return;S.productFilter=b.dataset.pfilter;store.set('dl-products-filter',S.productFilter);$('[data-pchips]').innerHTML=productChips();$('[data-plist]').innerHTML=productListHTML();});
    $('[data-pq]')?.addEventListener('input',e=>{S.productQ=e.target.value;$('[data-plist]').innerHTML=productListHTML();});
    $('[data-add-product]')?.addEventListener('toggle',e=>{S.addProductOpen=e.target.open;});
    const f=$('#product-form');if(!f)return;f.addEventListener('input',()=>{f.dataset.dirty='1';});f.addEventListener('change',()=>{f.dataset.dirty='1';});f.addEventListener('submit',async e=>{e.preventDefault();const b=$('[type=submit]',f),m=$('[data-product-msg]',f);b.disabled=true;m.textContent='';try{const files=[...f.photos.files];if(!files.length||files.length>3)throw new Error('Add one to three product photos.');const photos=[];for(const file of files){const p=await shrinkImage(file);photos.push({filename:file.name,data:p.data});}await api('/products',{method:'POST',body:{name:f.name.value,link:f.link.value,variant:f.variant.value,expectedQuantity:f.expectedQuantity.value,competitorPrice:f.competitorPrice.value,photos}});f.dataset.dirty='';await refresh();N.popup({icon:'check',title:'Product sent for quote.'});}catch(ex){m.textContent=ex.message;b.disabled=false;}});}
  // Receipts Direct Line sent for money already paid (stored as kind 'invoice').
  function invoiceLinks(files) {
    return files.length ? files.map(f=>`<p><a class="btn btn-sm" href="/api/portal/files/${f.id}" target="_blank" rel="noopener">${ic('doc')}<span>Download receipt</span> <small data-no-i18n>${esc(f.filename)}</small></a></p>`).join('') : '<span class="muted">Receipt not ready yet</span>';
  }
  // Payment history: one row per payment — amount and date, the orders it paid, and its receipt to download.
  function paymentRow(p) {
    const files = S.invoices.filter(f => f.paymentId === p.id);
    return `<div class="cpay-row"><div class="cpay-main"><b class="pos">${money(p.amount)}</b><small><span data-no-i18n>${esc(window.DLPayOrders.day(p.paidAt))}</span> · <span>${esc(p.method) || '—'}</span>${p.note ? ` · <span data-no-i18n>${esc(p.note)}</span>` : ''}</small></div>
      <div class="cpay-orders">${window.DLPayOrders.linked({ payment: p, orders: S.orders, adjustments: S.adjustments, orderName, esc })}</div>
      <div class="cpay-receipt">${files.length ? files.map(f => `<a class="btn btn-sm btn-primary" href="/api/portal/files/${f.id}" target="_blank" rel="noopener" title="${esc(f.filename)}">${ic('doc')}<span>Download receipt</span></a>`).join('') : '<span class="muted">Receipt not ready yet</span>'}</div></div>`;
  }
  // All payments as an Excel file (portal review, 28 Oct 2026): date, amount, method, note, the orders paid, receipt ready.
  function exportPaymentsToExcel() {
    const he = window.DLi18n?.lang === 'he', t = he ? window.DLi18n.t : s => s;
    const rows = S.payments.map(p => ({ paidAt: new Date(p.paidAt * 1000).toISOString().slice(0, 10), amount: p.amount, method: p.method, note: p.note,
      orders: (p.orderIds || []).map(id => { const o = S.orders.find(x => x.id === id); return o ? orderName(o) : '#' + id; }).join(', '), receipt: S.invoices.some(f => f.paymentId === p.id) }));
    const blob = window.DLExcelExport.payments({ title: t('Payments') + ' — ' + S.me.name, subtitle: [t('Exported'), new Date().toLocaleDateString('en-GB')].join(' '), rows, t, rtl: he });
    window.DLExcelExport.download(blob, `Direct-Line-payments-${localDay()}.xlsx`);
  }
  /* Payments in 4 sections (Erwin, 5 Nov 2026: "hard to scroll very long every time I need to find some details";
     UI UX Pro Max: content-priority, progressive-disclosure, deep-linking). The money tiles stay on top; a tab bar picks
     Pay / Payment history / Cancelled orders / Billing details, so only one long part is on the page at a time. Opens on
     Pay while something is unpaid, else on Payment history; ?tab=… and ?pay=1 open a section; the choice is kept. */
  const PAY_TABS = ['pay', 'history', 'cancelled', 'billing'];
  function payTab() {
    const has = t => t !== 'cancelled' || !!(S.cancelled?.count || S.cancelled?.refunds?.length);
    return PAY_TABS.includes(S.payTab) && has(S.payTab) ? S.payTab : unpaidOrders().length && !S.me.preview ? 'pay' : 'history';
  }
  function viewPayments() {
    const s = S.me.summary, credit = s.outstanding < 0, adjustments=S.adjustments.filter(a=>!S.storeId||S.orders.some(o=>o.id===a.orderId&&o.storeId===S.storeId));
    const tab = payTab(), c = S.cancelled, pays = pdPayments(), nUnpaid = unpaidOrders().filter(o => !o.coveredByCredit).length;
    const tabBtn = (id, label, extra = '') => `<button type="button" role="tab" class="pay-tab${tab === id ? ' on' : ''}" aria-selected="${tab === id}" aria-controls="pay-panel" data-pay-tab="${id}"><span>${label}</span>${extra}</button>`;
    const count = n => n ? `<small class="pay-tab-n" data-no-i18n>${n}</small>` : '';
    const tabs = `<nav class="pay-tabs" role="tablist" aria-label="Payments sections">${tabBtn('pay', S.me.preview ? 'Not paid yet' : 'Pay', count(nUnpaid))}${tabBtn('history', 'Payment history', count(pays.length))}${c?.count || c?.refunds?.length ? tabBtn('cancelled', 'Cancelled orders', count(pdCancelled().orders.length)) : ''}${tabBtn('billing', 'Billing details', S.billing ? '' : '<i class="pay-tab-dot" aria-label="Missing"></i>')}</nav>`;
    const body = {
      pay: () => payFlow(),
      // Billed / paid / still owed by month from the one ledger (9 Dec 2026). The whole account, so not with one store picked.
      history: () => `${S.ledgerMonths?.length && !S.storeId ? '<section class="card card-pad mc" data-client-ledger-chart></section>' : ''}<section class="card"><div class="card-head" style="padding-bottom:6px"><h3>Payment history${pdTag()}</h3>${pays.length > 1 ? sortPick('portal-payments', window.DL.LIST_SORTS.payments) : ''}${S.payments.length ? `<button type="button" class="btn btn-sm" data-pay-excel title="An Excel file with all your payments">${ic('doc')}<span>Download Excel</span></button>` : ''}<form id="invoice-month-form" class="month-receipts"><label class="field"><span>Receipts for a month</span><input type="month" name="month" value="${localDay().slice(0,7)}" required></label><button class="btn btn-sm" type="submit">Download all</button><p data-month-msg class="form-msg"></p></form></div>
        ${pays.length ? `<div class="cpay-list" data-pd-pays>${sortList(pays, 'portal-payments', window.DL.LIST_SORTS.payments).map(paymentRow).join('')}</div>${pdOn() ? `<p class="pd-sum-line" data-pd-pays-total><span>Total</span> <b data-no-i18n>${money(pays.reduce((n, p) => n + Math.round(p.amount * 100), 0) / 100)}</b></p>` : ''}` : pdOn() ? '<p class="muted pd-none" data-pd-none>No payments in these dates.</p>' : empty('wallet', 'No payments yet', 'When we receive a payment from you, we record it here.')}
      </section>`,
      cancelled: () => pdOn() ? cancelledInDates() : `${window.DLPayOrders.cancelledBox(c, { creditLeft: creditCents(), balance: S.me.summary?.outstanding, unpaidC: unpaidCents() })}${adjustments.length ? `<details class="card card-pad adj-card"><summary><h3 class="sec-title">Balance adjustments</h3><small class="pay-tab-n" data-no-i18n>${adjustments.length}</small></summary>${adjustments.map(a=>`<div class="confirmation-row"><a href="#/orders" data-open-order="${a.orderId}">${esc(a.orderRef || '#'+a.orderId)}</a><span>${esc(a.note)}</span><b>${money(a.amount)}</b></div>`).join('')}</details>` : ''}`,
      billing: () => billingCard(),
    }[tab]();
    // One account statement (12 Nov 2026): billed - paid = to pay / credit, the same block the admin sees.
    // Dates on top (14 Dec 2026); the statement stays all time and says so while dates are picked.
    return `${datesCard()}${periodCard()}${window.DLPayOrders.statement({ summary: s, orders: S.orders, adjustments: S.adjustments, cancelled: c, payments: S.payments.length }).replace('</h3>', pdAll() + '</h3>')}
      ${S.storeId ? `<section class="card card-pad"><span>Billed for this store</span>: <b>${money(window.DLClientStoreMath.performance(S.stores,S.orders,S.adjustments).rows.find(s=>s.id===S.storeId)?.billed||0)}</b><p class="muted">Payments cover all stores in this account.</p></section>` : ''}
      ${tabs}
      <div id="pay-panel" role="tabpanel" class="pay-panel">${body}</div>
      <p class="note">Your bill is the total of each order. The Direct Line team records payments when they arrive.</p>`;
  }




  // ---------- video guides (26 Nov 2026) ----------
  // Erwin + Daniel: the 7 portal guides live inside the portal. Hebrew videos (Daniel's voice) when the portal is in
  // Hebrew, English otherwise. Files: /p/guides/<lang>-<nn>.mp4 + .webp poster (720p, captions burned in, sample data,
  // no prices or bank details). Videos load only when played. Home shows a card for the tour until the client closes it.
  const GUIDES = [
    ['00', 'Portal tour', 'Everything in your portal in two minutes', { en: '1:48', he: '1:58' }],
    ['01', 'Send a new order', 'The three steps to send us an order', { en: '0:46', he: '0:51' }],
    ['02', 'Follow your orders and tracking', 'Filters, search, status and tracking', { en: '0:45', he: '0:50' }],
    ['03', 'Send us a message', 'Ask us about an order and read our reply', { en: '0:31', he: '0:32' }],
    ['04', 'Pay for your orders', 'Tick the orders, transfer, upload the confirmation', { en: '0:38', he: '0:47' }],
    ['05', 'Add your stores', 'Add a store and switch between stores', { en: '0:31', he: '0:37' }],
    ['06', 'Check a product price', 'Get a price before you start selling', { en: '0:35', he: '0:43' }],
  ];
  const guideLang = () => (window.DLi18n?.lang === 'he' ? 'he' : 'en');
  const guideCardKey = () => 'dl-guide-card-' + S.me.id;
  function viewGuides() {
    const L = guideLang();
    return `<section class="guides-grid" data-guides>${GUIDES.map(([n, title, sub, len]) => `
      <article class="card guide-card" data-guide="${n}">
        <div class="guide-media"><button class="guide-play" type="button" data-guide-play="/p/guides/${L}-${n}.mp4" aria-label="${esc(title)}"><img src="/p/guides/${L}-${n}.webp?v=2" alt="" width="640" height="360" loading="lazy"><span class="guide-play-dot" aria-hidden="true">${UI.svg('<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>')}</span></button></div>
        <div class="guide-body"><h3>${esc(title)}</h3><p class="muted">${esc(sub)}</p><span class="guide-len" data-no-i18n>${len[L]}</span></div>
      </article>`).join('')}</section>`;
  }
  // The cover (title card) with a play button; the video loads and starts only when it is clicked. One plays at a time.
  document.addEventListener('play', e => { if (e.target.closest?.('[data-guides]')) document.querySelectorAll('[data-guides] video').forEach(v => { if (v !== e.target) v.pause(); }); }, true);
  function guideHomeCard() {
    if (store.get(guideCardKey(), 0)) return '';
    return `<section class="card card-pad guide-home" data-guide-home>
      <div class="guide-home-icon" aria-hidden="true">${UI.svg('<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>')}</div>
      <div class="guide-home-text"><h3>New here? Watch the 2-minute tour</h3><p class="muted">A quick look at everything you can do in your portal.</p></div>
      <div class="guide-home-actions"><a class="btn btn-primary" href="#/guides">${ic('play')}Watch the tour</a><a class="btn btn-ghost" href="#/guides">All video guides</a></div>
      <button class="guide-home-close" type="button" data-guide-home-close aria-label="Close">${UI.svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
    </section>`;
  }
  document.addEventListener('click', e => {
    const play = e.target.closest('[data-guide-play]');
    if (play) {
      const v = document.createElement('video');
      Object.assign(v, { controls: true, autoplay: true, playsInline: true, src: play.dataset.guidePlay });
      v.setAttribute('aria-label', play.getAttribute('aria-label'));
      play.replaceWith(v); v.focus();
      return;
    }
    if (e.target.closest('[data-guide-home-close]')) { store.set(guideCardKey(), 1); e.target.closest('[data-guide-home]')?.remove(); }
  });
  // ---------- events ----------
  function onClick(e) {
    const t = e.target;
    if (t.closest('[data-menu]')) { document.body.classList.toggle('menu-open'); return; }
    if (t.closest('[data-close-menu]')) { document.body.classList.remove('menu-open'); return; }
    if (t.closest('[data-logout]')) { logout(); return; }
    const lm = t.closest('[data-list-more]');
    if (lm) { const k = lm.dataset.listMore; S.shown[k].n += LIST_PAGE[k]; if (k === 'orders') renderOrdersList(); else $('[data-plist]').innerHTML = productListHTML(); return; }
    if (t.closest('[data-lang-toggle]')) { window.DLi18n?.setLang(window.DLi18n.lang === 'he' ? 'en' : 'he'); return; }
    if (t.closest('[data-theme-toggle]')) {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('dl_portal_theme', next); } catch (ex) { /* private mode */ }
      $$('[data-theme-toggle]').forEach(b => { b.innerHTML = ic(next === 'dark' ? 'sun' : 'moon'); });
      return;
    }
    if (t.closest('[data-open-bell]')) { e.stopPropagation(); panel.open(); return; }
    const st=t.closest('[data-select-store]');if(st){selectStore(st.dataset.selectStore);return;}
    const f = t.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; renderChips(); renderOrdersList(); return; }
    const gf = t.closest('[data-go-filter]'); if (gf) { S.filter = gf.dataset.goFilter; S.q = ''; go('orders'); return; }
    if (t.closest('[data-ask-go]')) { openOrder($('[data-ask]').value, 'chat'); return; }
    const productNote=t.closest('[data-product-note]');if(productNote){const note=noteItems().find(x=>x.id===productNote.dataset.note);if(note)markRead(note);showProduct(note?.productId);return;}
    const goNote=t.closest('[data-go-note]');if(goNote){const note=noteItems().find(x=>x.id===goNote.dataset.note);if(note)markRead(note);go(goNote.dataset.goNote);return;}
    const invoiceNote=t.closest('[data-invoice-note]');if(invoiceNote){const note=noteItems().find(x=>x.id===invoiceNote.dataset.note);if(note)markRead(note);go('payments');return;}
    const oo = t.closest('[data-open-order]');
    // A row that is itself a link (Payments lists, 6 Dec 2026): open the order here, over the page, instead of jumping to
    // Orders, so closing it leaves the client where they were. A real link inside a row still works as a link.
    if (oo && (!t.closest('a') || t.closest('a') === oo)) {
      if (oo.matches('a')) e.preventDefault();
      const note = oo.dataset.note && noteItems().find(x => x.id === oo.dataset.note);
      if (note) markRead(note);
      openOrder(oo.dataset.openOrder, oo.dataset.focus);
    }
  }
  // The earnings block on Orders can be folded away; the choice is remembered on this device.
  // Bulk "Mark as delivered": the button counts the ticked orders; each is marked like a single one.
  document.addEventListener('change', e => { const f = e.target.closest?.('[data-bulk-form]'); if (!f) return; const n = $$('[name=id]:checked', f).length, b = $('[data-bulk-go]', f); b.disabled = !n; b.textContent = n ? (window.DLi18n?.lang === 'he' ? `סימון ${n} כנמסרו` : `Mark ${n} as delivered`) : (window.DLi18n?.lang === 'he' ? 'סימון כנמסרו' : 'Mark as delivered'); });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-bulk-form]'); if (!f) return; e.preventDefault();
    const ids = $$('[name=id]:checked', f).map(i => i.value), b = $('[data-bulk-go]', f), m = $('[data-bulk-msg]', f); if (!ids.length) return; b.disabled = true; let done = 0;
    for (const id of ids) { try { await api('/orders/' + id + '/mark-delivered', { method: 'POST', body: {} }); done++; } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; } }
    await refresh(); N.popup({ icon: 'check', title: done === 1 ? '1 order marked as delivered' : `${done} orders marked as delivered` });
  });
  document.addEventListener('click',e=>{if(e.target.closest?.('[data-excel-export]'))exportOrdersToExcel();if(e.target.closest?.('[data-pay-excel]'))exportPaymentsToExcel();});
  // A "Sort" dropdown changed: remember it and redraw that list.
  // Photo per variation from the order panel (also on In Progress orders): one photo for that line.
  document.addEventListener('change', async e => {
    const inp = e.target.closest?.('[data-photo-add][data-photo-item]'); if (!inp) return;
    const file = inp.files?.[0], id = Number(inp.dataset.photoAdd), item = Number(inp.dataset.photoItem); inp.value = ''; if (!file) return;
    const box = inp.closest('.pm-add'); box?.classList.add('busy');
    try { await api(`/orders/${id}/photos`, { method: 'POST', body: { ...(await shrinkImage(file)), item } }); await refresh(); N.popup({ icon: 'check', title: 'Photo added' }); }
    catch (ex) { box?.classList.remove('busy'); N.popup({ icon: 'alert', title: ex.message }); }
  });
  document.addEventListener('change',e=>{const s=e.target.closest?.('[data-sort]');if(!s)return;setSort(s.dataset.sort,s.value);if(s.dataset.sort==='portal-orders-2')renderOrdersList();else if(s.dataset.sort==='portal-products'){const l=$('[data-plist]');if(l)l.innerHTML=productListHTML();}else renderView(true);});
  document.addEventListener('change',e=>{const f=e.target.closest('[data-period-form]');if(!f)return;if(e.target.name==='period'){S.period=f.period.value;renderView();}else {S.from=f.from.value;S.to=f.to.value;if(window.DLClientStoreMath.periodRange('custom',S.from,S.to))renderView();}});
  document.addEventListener('submit',e=>{if(e.target.matches('[data-period-form]'))e.preventDefault();});
  // Order window: "Add your numbers" opens the folded Etsy numbers form (QA 19 Nov 2026, item 15).
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-open-numbers]'); if (!b) return; const f = document.querySelector('[data-numbers-fold]'); if (!f) return; f.open = true; f.scrollIntoView({ block: 'start', behavior: 'smooth' }); f.querySelector('input')?.focus({ preventScroll: true }); });
  // Payments: the date filter (14 Dec 2026). A click or change in the picker redraws the page where it was, and the
  // control that was used keeps the focus (the picker is drawn again, so the old element is gone).
  function pdEvent(e) {
    if (S.route !== 'payments' || !window.DLDates.handle(S.pdates, e)) return;
    const el = e.target, keep = ['data-df-k', 'data-df-step', 'data-df-view', 'data-df-at', 'data-df-from', 'data-df-to'].find(a => el.closest(`[${a}]`));
    const sel = keep ? `[${keep}="${el.closest(`[${keep}]`).getAttribute(keep)}"]` : el.closest('[data-df-day]') && !el.closest('.df-chip') ? `.df-day[data-df-day="${el.closest('[data-df-day]').dataset.dfDay}"]` : '';
    const y = scrollY; S.pdRedraw = true; try { renderView(true); } finally { S.pdRedraw = false; }
    scrollTo({ top: y }); if (sel) document.querySelector(sel)?.focus({ preventScroll: true });
  }
  document.addEventListener('click', pdEvent);
  document.addEventListener('change', pdEvent);
  // Orders list: week / month picker (19 Nov 2026).
  document.addEventListener('change', e => { if (S.route !== 'orders' || !window.DLPeriod.read(S.ordersPeriod, e.target)) return; if (e.target.matches('[data-period-pick]')) renderPeriod(); renderChips(); renderOrdersList(); });
  document.addEventListener('input', e => { const f = e.target.closest?.('[data-rev-form]'); if (!f) return; $$('.field.bad', f).forEach(x => x.classList.remove('bad')); const m = $('[data-rev-msg]', f); m.textContent = ''; m.className = 'form-msg'; });
  // Cost revision request: the competitor price is required (the server checks it too).
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-rev-form]'); if (!f) return; e.preventDefault();
    const [kind, id] = f.dataset.revForm.split(':'), m = $('[data-rev-msg]', f), b = $('[type=submit]', f), bad = (el, text) => { m.textContent = text; m.className = 'form-msg err'; el.closest('.field').classList.add('bad'); el.focus(); };
    // Several products: one competitor price per product the client asks about (at least one).
    const boxes = $$('[data-rev-item]', f), items = boxes.filter(x => x.value.trim() !== '').map(x => ({ n: Number(x.dataset.revItem), competitorPrice: Number(x.value) }));
    let body;
    if (boxes.length) {
      if (!items.length) return bad(boxes[0], 'Enter the competitor price of at least one product (USD).');
      const wrong = boxes.find(x => x.value.trim() !== '' && !(Number(x.value) > 0)); if (wrong) return bad(wrong, 'Enter the competitor price in USD (the price your listing is based on).');
      body = { items, note: f.note.value };
    } else {
      const v = Number(f.competitorPrice.value);
      if (!(v > 0)) return bad(f.competitorPrice, 'Enter the competitor price in USD (the price your listing is based on).');
      body = { competitorPrice: v, note: f.note.value };
    }
    b.disabled = true; m.textContent = '';
    try {
      await api(`/${kind === 'order' ? 'orders' : 'products'}/${id}/cost-revision`, { method: 'POST', body });
      const d = UI.getDrawer(); d.foot.dataset.confirm = ''; await refresh();
      if (kind === 'product') openProduct(id); else fillDrawer(S.orders.find(x => x.id === Number(id)));
      N.popup({ icon: 'check', title: 'Cost revision requested', text: 'We’ll check it with the supplier and let you know.' }, { duration: 6000 });
    } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; b.disabled = false; }
  });
  function onInput(e) { if (e.target.matches('[data-q]')) { S.q = e.target.value; renderOrdersList(); } }
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('tr[data-open-order]')) openOrder(e.target.dataset.openOrder); });
  // Pasting a copied image (Paste button or Ctrl+V) is handled for every photo box in common.js.
  // Drawer actions (the drawer lives outside #app).
  document.addEventListener('click', async e => {
    const t = e.target;
    const reorder = t.closest('[data-reorder]'); if (reorder) S.reorderFrom = Number(reorder.dataset.reorder);
    const orderProduct = t.closest('[data-order-product]'); if (orderProduct) S.orderProduct = Number(orderProduct.dataset.orderProduct);
    if (t.closest('[data-close-drawer]')) { UI.getDrawer().close(); return; }
    const openP = t.closest('[data-open-product]'); if (openP && !t.closest('a')) { openProduct(openP.dataset.openProduct); return; }
    const cp = t.closest('[data-copy]');
    if (cp) {
      try {
        await navigator.clipboard.writeText(cp.dataset.copy);
        const before = cp.dataset.copyLabel ?? (cp.dataset.copyLabel = cp.innerHTML);
        cp.innerHTML = ic('check') + 'Copied';
        clearTimeout(cp._copyTimer); cp._copyTimer = setTimeout(() => { if (cp.isConnected) cp.innerHTML = before; }, 2000);
      } catch (ex) { /* no clipboard */ }
      return;
    }
    const changeCustomer=t.closest('[data-change-customer]');if(changeCustomer){const o=S.orders.find(o=>o.id===Number(changeCustomer.dataset.changeCustomer));if(o&&canChangeCustomer(o))showCustomerForm(o);return;}
    const cancelCustomer=t.closest('[data-customer-cancel]');if(cancelCustomer){$('#customer-form')?.closest('section')?.remove();refreshDrawer();return;}
    const report=t.closest('[data-report-claim]');if(report){const o=S.orders.find(o=>o.id===Number(report.dataset.reportClaim));if(o)showClaimForm(o);return;}
    // Marking delivered starts the claim window, so it is confirmed first (like a cancellation request).
    const delivered=t.closest('[data-delivered]');
    if(delivered){const foot=UI.getDrawer().foot;foot.dataset.confirm='1';foot.innerHTML=`<span style="font-weight:600">Has your customer received the parcel?</span><p class="muted" style="font-size:12px;margin:0">Only mark it as delivered once it has arrived.</p><span class="spacer"></span><button type="button" class="btn" data-keep>Not yet</button><button type="button" class="btn btn-primary" data-really-delivered="${delivered.dataset.delivered}">Yes, mark as delivered</button>`;return;}
    const reallyDelivered=t.closest('[data-really-delivered]');
    if(reallyDelivered){reallyDelivered.disabled=true;try{await api('/orders/'+reallyDelivered.dataset.reallyDelivered+'/mark-delivered',{method:'POST',body:{}});UI.getDrawer().foot.dataset.confirm='';await refresh();N.popup({icon:'check',title:'Marked as delivered'});}catch(ex){reallyDelivered.disabled=false;N.popup({icon:'alert',title:ex.message});}return;}
    const ar = t.closest('[data-ask-revision]'); if (ar) { const [k, id] = ar.dataset.askRevision.split(':'); revisionForm(k, id); return; }
    const c = t.closest('[data-cancel-order]');
    if (c) {
      const foot = UI.getDrawer().foot; foot.dataset.confirm = '1';
      foot.innerHTML = `<span style="font-weight:600">Request cancellation?</span><label class="field"><span>Reason <small>optional</small></span><input name="cancellationReason" maxlength="1000"></label><span class="spacer"></span><button type="button" class="btn" data-keep>Keep it</button><button type="button" class="btn btn-danger" data-really-cancel="${c.dataset.cancelOrder}">Send cancellation request</button>`;
      return;
    }
    if (t.closest('[data-keep]')) { const d = UI.getDrawer(); d.foot.dataset.confirm = ''; if (String(d.key).startsWith('p')) openProduct(String(d.key).slice(1)); else fillDrawer(S.orders.find(x => x.id === d.key)); return; }
    const rc = t.closest('[data-really-cancel]');
    if (rc) {
      rc.disabled = true;
      try {
        await api('/orders/' + rc.dataset.reallyCancel + '/request-cancellation', { method: 'POST', body: { reason: $('[name=cancellationReason]',UI.getDrawer().foot).value } });
        UI.getDrawer().foot.dataset.confirm = '';
        await refresh();
        N.popup({ icon: 'alert', tone: 'red', title: 'Cancellation requested' }, { duration: 5000 });
      } catch (ex) { rc.disabled = false; N.popup({ icon: 'alert', tone: 'red', title: 'Couldn’t request cancellation', text: ex.message }); }
    }
  });

  boot();
})();
