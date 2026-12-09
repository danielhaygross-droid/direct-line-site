/* Shared helpers for the client portal and admin view. */
(function () {
  // Supplier shipping rates (USD per kg) are only sent to admins (from /api/portal/admin/overview),
  // so clients never see how shipping is priced. Admin pages fill this in with setRates().
  const RATES = {};
  let OPTS = null; // calculator Options from the server (admin pages only); see dist/p/ship-calc.js
  const setRates = (r, o) => { for (const k of Object.keys(RATES)) delete RATES[k]; Object.assign(RATES, r || {}); OPTS = o || null; };
  // Countries clients can pick, in order of how often we ship there. Ones without a
  // supplier rate yet still work: the client enters the price and we confirm shipping.
  const COUNTRIES = [
    ['US', 'United States'], ['DE', 'Germany'], ['CA', 'Canada'], ['AU', 'Australia'], ['UK', 'United Kingdom'],
    ['NL', 'Netherlands'], ['CH', 'Switzerland'], ['IT', 'Italy'], ['NO', 'Norway'], ['AT', 'Austria'],
    ['DK', 'Denmark'], ['ES', 'Spain'], ['FR', 'France'], ['PL', 'Poland'], ['BE', 'Belgium'],
    ['BG', 'Bulgaria'], ['CZ', 'Czechia'], ['LV', 'Latvia'], ['PT', 'Portugal'], ['SK', 'Slovakia'],
    ['IL', 'Israel'],
  ];
  // Extra destinations an admin can add in the shipping calculator (same codes as CUSTOM_COUNTRIES in server/portal.mjs). Not offered to clients.
  const MORE_COUNTRIES = [
    ['JP', 'Japan'], ['KR', 'South Korea'], ['SG', 'Singapore'], ['HK', 'Hong Kong'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['TR', 'Turkey'], ['IN', 'India'], ['TH', 'Thailand'], ['MY', 'Malaysia'],
    ['NZ', 'New Zealand'], ['ZA', 'South Africa'], ['MX', 'Mexico'], ['BR', 'Brazil'], ['SE', 'Sweden'], ['FI', 'Finland'], ['IE', 'Ireland'], ['GR', 'Greece'], ['RO', 'Romania'], ['HU', 'Hungary'],
    ['HR', 'Croatia'], ['SI', 'Slovenia'], ['LT', 'Lithuania'], ['EE', 'Estonia'], ['LU', 'Luxembourg'], ['CY', 'Cyprus'], ['MT', 'Malta'], ['IS', 'Iceland'], ['UA', 'Ukraine'], ['RS', 'Serbia'],
  ];
  const OTHER = '__other';
  const countryName = code => (COUNTRIES.find(([c]) => c === code) || MORE_COUNTRIES.find(([c]) => c === code) || [])[1] || code;
  const CATEGORIES = {
    general: 'General goods',
    battery: 'Battery / sensitive (electronics, magnets)',
    cosmetic: 'Cosmetics / liquids / food',
  };
  const round2 = v => Math.round(v * 100) / 100;

  function quote({ country, category, weightKg, lengthCm, widthCm, heightCm, divisor = 6000 }) {
    const rate = RATES[country], perKg = rate && rate[category];
    if (!perKg || !(Number(weightKg) > 0)) return null;
    // One calculation for every screen: dist/p/ship-calc.js (registration fee, EU tax, divisor, rounding come from the Options).
    return window.DLShip.quote({ rates: RATES, options: { ...(OPTS || {}), divisorEffective: (OPTS && OPTS.divisor) || divisor } }, { country, category, weightKg, lengthCm, widthCm, heightCm });
  }

  // Thousands separators (4 Nov 2026): $1,829.20, the same in English and Hebrew.
  const money = v => (v === null || v === undefined || v === '' ? '—' : (Number(v) < 0 ? '-$' : '$') + Math.abs(Number(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hebrewTime = () => window.DLi18n?.lang === 'he' || (!window.DLi18n && document.documentElement.lang === 'he');
  const displayTimeZone = () => hebrewTime() ? 'Asia/Jerusalem' : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timeZoneNote = () => hebrewTime() ? 'כל הזמנים מוצגים לפי שעון ישראל.' : `Times use your device time zone (${displayTimeZone()}).`;
  const displayTime = sec => {
    if (!Number.isFinite(Number(sec)) || Number(sec) <= 0) return '';
    const zone = displayTimeZone();
    const f = new Intl.DateTimeFormat('en-GB', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    // Hebrew: the date and time stay one left-to-right run (U+2066 … U+2069), so "04/11/2026, 19:56" doesn't flip (5 Nov 2026).
    return hebrewTime() ? '\u2066' + f.format(new Date(Number(sec)*1000)) + '\u2069 (שעון ישראל)' : f.format(new Date(Number(sec)*1000)) + ` (${zone})`;
  };
  // Short date (and time) for lists, the order panel and the timeline (UI UX Pro Max, 5 Nov 2026): "5 Nov 2026, 19:56";
  // Hebrew "05/11/2026 19:56" in one left-to-right run. No seconds and no zone on every line: the zone note is shown once.
  const shortTime = (sec, withTime = true) => {
    if (!Number.isFinite(Number(sec)) || Number(sec) <= 0) return '';
    const he = hebrewTime(), t = withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {};
    const s = new Intl.DateTimeFormat('en-GB', { timeZone: displayTimeZone(), day: he ? '2-digit' : 'numeric', month: he ? '2-digit' : 'short', year: 'numeric', ...t }).format(new Date(Number(sec) * 1000));
    return he ? '\u2066' + s.replace(',', '') + '\u2069' : s;
  };
  const isoDay = iso => { if (typeof iso === 'number') return shortTime(iso, false); const k = String(iso || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(k) ? shortTime(Date.parse(k + 'T12:00:00Z') / 1000, false) : String(iso || ''); };
  const date = s => (s ? shortTime(s, false) : ''); // same format as everywhere else (10 Dec 2026)
  const trackingUrl = n => 'https://t.17track.net/en#nums=' + encodeURIComponent(n);
  // A product link pasted without https:// ("www.etsy.com/listing/…") is completed. Same rule as productLinks() on the server.
  // address-lines:start
  // The client types ONE box (street, city, state, postal code, phone), often pasted from Etsy with the customer's name and country inside.
  // The name and the country are saved separately too, so show/copy them only when the address text does not already have them.
  const addressLines = (o, country, withName) => {
    const body = [o.address1, o.address2, o.city, o.region, o.postalCode, o.buyerPhone].flatMap(v => String(v || '').split(/\r?\n/)).map(x => x.trim()).filter(Boolean);
    const key = x => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const keys = body.map(key);
    const aliases = { us: ['usa', 'united states', 'united states of america', 'u s a'], gb: ['uk', 'united kingdom', 'great britain'], uk: ['gb', 'united kingdom'] };
    const names = [key(country), key(o.destination), ...(aliases[key(o.destination)] || [])].filter(Boolean);
    const hasCountry = keys.some(k => names.some(n => k === n || k.endsWith(' ' + n)));
    const hasName = !withName || !o.buyerName || keys.some(k => k === key(o.buyerName));
    return [withName && o.buyerName && !hasName ? o.buyerName : '', ...body, country && country !== '—' && !hasCountry ? country : ''].filter(Boolean);
  };
  // address-lines:end
  const fullLink = v => { const t = String(v || '').trim(); return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) && /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(t) ? 'https://' + t : t; };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Which portal this page is (each keeps its own sign-in): the admin's preview of a client (?as=) counts as admin.
  const PORTAL = typeof location === 'undefined' ? 'admin' : location.pathname.startsWith('/supplier') ? 'supplier' : location.pathname.startsWith('/portal') ? (new URLSearchParams(location.search).get('as') ? 'admin' : 'client') : 'admin';
  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch('/api/portal' + path, {
      method, credentials: 'same-origin',
      headers: { 'x-dl-portal': PORTAL, ...(body ? { 'content-type': 'application/json' } : {}), ...(window.DL_VIEW_AS ? { 'x-dl-view-as': String(window.DL_VIEW_AS) } : {}), ...(window.DL_VIEW_AS && window.DL_ACT ? { 'x-dl-act': '1' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || 'Something went wrong (' + res.status + ')');
      err.status = res.status; err.data = data; throw err;
    }
    return data;
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'x-dl-portal': PORTAL } }).catch(() => {});
    location.reload();
  }

  function countryOptions(selected) {
    return '<option value="">Select country…</option>' + COUNTRIES
      .map(([code, name]) => `<option value="${code}"${code === selected ? ' selected' : ''}>${esc(name)} (${code})</option>`).join('')
      + `<option value="${OTHER}">Other (type the country)</option>`;
  }

  // Wires a destination <select> to an "Other" text box. Returns get/set helpers.
  function destinationPicker(select, otherWrap) {
    const input = otherWrap.querySelector('input');
    const sync = () => { otherWrap.hidden = select.value !== OTHER; };
    select.innerHTML = countryOptions('');
    select.addEventListener('change', () => { sync(); if (select.value === OTHER) input.focus(); });
    return {
      get: () => (select.value === OTHER ? input.value.trim() : select.value),
      isOther: () => select.value === OTHER,
      label: () => (select.value === OTHER ? input.value.trim() : select.value ? countryName(select.value) : ''),
      set(value) {
        const v = String(value || '');
        if (!v) { select.value = ''; input.value = ''; }
        else if (COUNTRIES.some(([c]) => c === v.toUpperCase())) { select.value = v.toUpperCase(); input.value = ''; }
        else { select.value = OTHER; input.value = v; }
        sync();
      },
      reset() { select.value = ''; input.value = ''; sync(); },
    };
  }
  const hasRate = code => !!RATES[code];
  function categoryOptions(selected) {
    return Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}"${k === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
  }

  // Login screen. On success, follows the server's redirect if it points elsewhere.
  function renderLogin(root, { title = 'Sign in', subtitle = '', portal = false } = {}) {
    document.body.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'login-wrap';
    const tag = portal ? 'CLIENT PORTAL' : 'CONTROL';
    wrap.innerHTML = `<section class="login-art"><span class="brand"><span>direct<b>↗</b>line.</span><small>${tag}</small></span>
      <div><h2>Your orders, <em>shipped and tracked</em> in one place.</h2>
      <ul class="login-points"><li>Send us your orders in a minute</li><li>Follow every order from pending to delivered</li><li>Message our team about any order</li></ul></div>
      <p>Direct Line · fulfilment and shipping</p></section>
      <div class="login-card">${portal && window.DLi18n ? `<button type="button" class="btn btn-sm lang-switch" data-lang-switch>${window.DLi18n.lang === 'he' ? 'English' : 'עברית'}</button>` : ''}<span class="brand login-brand"><span>direct<b>↗</b>line.</span><small>${tag}</small></span>
      <div><h1>${esc(title)}</h1><p class="sub">${esc(subtitle)}</p></div>
      <form novalidate>
        <label class="field">Username<input name="username" autocomplete="username" required></label>
        <label class="field">Password<input name="password" type="password" autocomplete="current-password" required></label>
        <label class="check"><input name="remember" type="checkbox" checked>Remember me for 30 days</label>
        <button class="btn btn-primary btn-block" type="submit">Sign in</button>
        <p class="form-msg err" hidden></p>
      </form></div>`;
    document.body.appendChild(wrap);
    const form = $('form', wrap), err = $('.form-msg', wrap);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('button[type=submit]', form); err.hidden = true;
      if (!form.username.value.trim() || !form.password.value) { err.textContent = 'Enter your username and password.'; err.hidden = false; return; }
      btn.disabled = true;
      try {
        const data = await api('/login', { method: 'POST', body: { username: form.username.value.trim(), password: form.password.value, remember: form.remember.checked } });
        if (data.redirect && !location.pathname.startsWith(data.redirect)) location.href = data.redirect; else location.reload();
      } catch (ex) {
        err.textContent = ex.status === 401 ? 'Wrong username or password.' : ex.message; err.hidden = false;
      } finally { btn.disabled = false; }
    });
    window.DLEnhancePasswords?.(wrap);
    $('[data-lang-switch]', wrap)?.addEventListener('click', () => window.DLi18n.setLang(window.DLi18n.lang === 'he' ? 'en' : 'he'));
    form.username.focus();
  }

  // Shipping calculator panel. onUse(total) is called by the "Use as order price" button.
  function mountCalculator(el, { divisor = 6000, onUse } = {}) {
    el.innerHTML = `<div class="panel-head"><h2>Shipping quote calculator</h2></div>
      <div class="form">
        <label class="field">Destination<select name="country">${COUNTRIES.filter(([c]) => RATES[c]).map(([c, n]) => `<option value="${c}"${c === 'US' ? ' selected' : ''}>${esc(n)} (${c})</option>`).join('')}</select></label>
        <label class="field">Product type<select name="category">${categoryOptions('general')}</select></label>
        <label class="field">Weight (kg)<input name="weight" type="number" min="0" step="0.01" inputmode="decimal" placeholder="e.g. 0.25"></label>
        <label class="field">Size L × W × H (cm, optional)<span style="display:flex;gap:6px"><input name="l" type="number" min="0" step="0.1" placeholder="L"><input name="w" type="number" min="0" step="0.1" placeholder="W"><input name="h" type="number" min="0" step="0.1" placeholder="H"></span></label>
      </div>
      <div class="quote" aria-live="polite"><span class="hint">Enter a weight to get a quote.</span></div>
      ${onUse ? '<div style="margin-top:10px"><button class="btn btn-small" type="button" data-use disabled>Use as order price</button></div>' : ''}
      <p class="note-box">Supplier rates: rate per kg × chargeable weight + $4 registration, plus $4 tax for Germany, Italy, France, Spain and the Netherlands. Very large packages can get a $10–$50 surcharge — confirm those with the supplier.</p>`;
    let last = null;
    const out = $('.quote', el), use = $('[data-use]', el);
    const update = () => {
      const q = quote({ country: el.querySelector('[name=country]').value, category: el.querySelector('[name=category]').value, weightKg: el.querySelector('[name=weight]').value, lengthCm: el.querySelector('[name=l]').value, widthCm: el.querySelector('[name=w]').value, heightCm: el.querySelector('[name=h]').value, divisor });
      last = q;
      if (use) use.disabled = !q;
      if (!q) { out.innerHTML = '<span class="hint">Pick a destination and enter a weight to get a quote.</span>'; return; }
      out.innerHTML = `<span class="hint">Estimated shipping cost</span><strong>${money(q.total)}</strong>
        <div class="breakdown">$${q.perKg}/kg × ${q.chargeable} kg${q.usedVolumetric ? ' (size-based weight)' : ''} = ${money(q.freight)} + $${q.registration} registration${q.euTax ? ' + $' + q.euTax + ' EU tax' : ''}${q.peak ? '<br>Includes the Q4 peak rate (+$' + q.peak + '/kg until 1 January).' : ''}${q.estimated ? '<br><b>Estimated rate</b>: the supplier hasn’t confirmed this country yet.' : ''}</div>`;
    };
    $$('input,select', el).forEach(i => i.addEventListener('input', update));
    if (use) use.addEventListener('click', () => last && onUse(last.total));
    update();
    return { setDivisor(d) { divisor = Number(d) || 6000; update(); } };
  }

  // Inside the dashboard the admin view is a tall iframe, so "fixed" means the middle of the
  // whole frame. This returns the part of the frame the user can actually see.
  function visibleArea() {
    try {
      if (window.top === window.self || !window.frameElement) return null;
      const r = window.frameElement.getBoundingClientRect(), vh = window.parent.innerHeight;
      const bar = window.parent.document.querySelector('.topbar'); // the dashboard's sticky top bar
      const barBottom = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
      const top = Math.max(0, barBottom - r.top), bottom = Math.min(window.innerHeight, vh - r.top);
      return { top, height: Math.max(240, bottom - top) };
    } catch (e) { return null; }
  }

  // Small toast at the bottom of the page.
  function toast(text) {
    let el = document.querySelector('.dl-toast');
    if (!el) { el = document.createElement('div'); el.className = 'dl-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    const area = visibleArea();
    if (area) { el.style.top = (area.top + area.height - 70) + 'px'; el.style.bottom = 'auto'; }
    el.textContent = text; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 4000);
  }

  // Follow-up thread for one order (client ↔ Direct Line). role: 'client' | 'admin'.
  function openThread({ orderId, title, subtitle = '', role, onChange }) {
    let dlg = document.querySelector('dialog.dl-thread');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.className = 'dl-thread'; document.body.appendChild(dlg); }
    const quick = role === 'client'
      ? ['Any update on this order?', 'Can you please check this order?', 'The customer is asking where the parcel is.']
      : ['We’re checking this now.', 'Shipped, tracking is updated.', 'Delayed at the supplier, we’ll update you soon.'];
    dlg.innerHTML = `<div class="dl-thread-head"><div><small>${role === 'client' ? 'Follow up with Direct Line' : 'Follow-ups from the client'}</small><h3>${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><button type="button" class="btn btn-small" data-close aria-label="Close">✕</button></div>
      <div class="dl-thread-list" aria-live="polite"><p class="hint">Loading…</p></div>
      <div class="dl-quick">${quick.map(q => `<button type="button" class="chip" data-quick>${esc(q)}</button>`).join('')}</div>
      <form class="dl-thread-form"><textarea name="body" maxlength="2000" rows="3" placeholder="${role === 'client' ? 'Write your follow-up…' : 'Write a reply…'}" aria-label="Message"></textarea>
      <div class="dl-thread-actions"><button class="btn btn-gold" type="submit">Send</button><p class="msg" data-thread-msg></p></div></form>`;
    const list = dlg.querySelector('.dl-thread-list'), form = dlg.querySelector('form'), msg = dlg.querySelector('[data-thread-msg]');
    const render = msgs => {
      list.innerHTML = msgs.length ? msgs.map(m => `<div class="dl-bubble ${m.author === role ? 'mine' : 'theirs'}"><span>${esc(m.body)}</span><small>${m.author === 'admin' ? 'Direct Line' : 'Client'} · ${esc(displayTime(m.createdAt))}</small></div>`).join('')
        : `<p class="hint">No messages yet. ${role === 'client' ? 'Send a follow-up and we’ll get back to you here.' : ''}</p>`;
      list.scrollTop = list.scrollHeight;
    };
    const load = async () => { try { render((await api(`/orders/${orderId}/messages`)).messages); onChange && onChange(); } catch (e) { list.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; } };
    dlg.querySelector('[data-close]').onclick = () => dlg.close();
    dlg.querySelectorAll('[data-quick]').forEach(b => { b.onclick = () => { form.body.value = b.textContent; form.body.focus(); }; });
    form.onsubmit = async e => {
      e.preventDefault();
      const body = form.body.value.trim(); if (!body) { msg.textContent = 'Please write a message.'; msg.className = 'msg err'; return; }
      const btn = form.querySelector('[type=submit]'); btn.disabled = true;
      try { render((await api(`/orders/${orderId}/messages`, { method: 'POST', body: { body } })).messages); form.body.value = ''; msg.textContent = 'Sent.'; msg.className = 'msg okm'; onChange && onChange(); }
      catch (ex) { msg.textContent = ex.message; msg.className = 'msg err'; }
      finally { btn.disabled = false; }
    };
    clearInterval(openThread.timer);
    openThread.timer = setInterval(() => { if (dlg.open && !document.hidden && !idle()) load(); }, 15000);
    dlg.addEventListener('close', () => clearInterval(openThread.timer), { once: true });
    if (!dlg.open) dlg.showModal();
    // Inside the dashboard: keep the box in the part of the page the user is looking at, even while they scroll.
    const place = () => { const area = visibleArea(); if (area) Object.assign(dlg.style, { top: area.top + 12 + 'px', bottom: 'auto', margin: '0 auto', maxHeight: Math.min(720, area.height - 24) + 'px' }); };
    place();
    if (visibleArea()) {
      const host = window.parent;
      host.addEventListener('scroll', place, { passive: true }); host.addEventListener('resize', place);
      dlg.addEventListener('close', () => { host.removeEventListener('scroll', place); host.removeEventListener('resize', place); }, { once: true });
    }
    load();
  }

  // ---------- product photos (client orders) ----------
  // Shrinks a picked/pasted image in the browser so uploads stay small: a full view (max 1600px) and a thumbnail.
  // No blob: URLs here: the site's security policy (img-src 'self' data: https:) blocks them,
  // so decode with createImageBitmap, falling back to a data: URL.
  async function loadImage(file) {
    const fail = () => new Error('This picture format can’t be read here. Please use a screenshot, JPG or PNG.');
    if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(file); } catch (e) { /* try the data URL route */ } }
    const url = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(fail()); r.readAsDataURL(file); });
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(fail()); img.src = url; });
  }
  function drawScaled(img, max, quality) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const k = Math.min(1, max / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', quality), width: w, height: h };
  }
  const dataBytes = d => Math.floor((d.length - d.indexOf(',') - 1) * 3 / 4);
  async function shrinkImage(file) {
    if (!file || !/^image\//.test(file.type || '')) throw new Error('Please choose a photo or screenshot (JPG, PNG or WebP).');
    if (file.size > 30e6) throw new Error('That picture is over 30 MB. Please use a smaller one.');
    const img = await loadImage(file);
    let full = null;
    for (const [max, q] of [[1600, 0.85], [1600, 0.72], [1280, 0.7], [1024, 0.65]]) { full = drawScaled(img, max, q); if (dataBytes(full.data) <= 1_100_000) break; }
    if (dataBytes(full.data) > 1_400_000) throw new Error('That picture is too large. Please use a smaller screenshot.');
    const thumb = drawScaled(img, 360, 0.78);
    return { data: full.data, thumb: thumb.data, width: full.width, height: full.height };
  }
  const photoUrl = (orderId, photoId, thumb) => `/api/portal/orders/${orderId}/photos/${photoId}${thumb ? '?size=thumb' : ''}`;
  // Thumbnails + product link, shown in order drawers (client and admin).
  function productMedia(o, { removable = false, canAdd = false, lineAdd = false } = {}) {
    // Photo per variation (Erwin, 1 Nov 2026): on an order with several lines, each line's photo shows next to it,
    // numbered like the supplier sheet (#1, #2…); the photos above are the ones for the whole order.
    const lines = (o.items?.length || 0) > 1 ? o.items : null, all = o.photos || [];
    const photos = lines ? all.filter(p => p.itemIndex == null) : all;
    const links = (o.productLinks || String(o.etsyUrl || '').split(/\s+/)).filter(Boolean);
    // Each product's price on an order with several products (the supplier's cost per product, 30 Oct 2026).
    const prices = o.itemPrices?.length === links.length ? o.itemPrices : null;
    const ext = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
    const link = links.length ? links.map((u, i) => `<div class="pm-linkline"><a class="btn btn-sm" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${ext}${links.length > 1 ? 'Open product ' + (i + 1) : 'Open product link'}</a><span class="pm-link" title="${esc(u)}">${esc(u.replace(/^https?:\/\/(www\.)?/, ''))}</span>${prices ? `<b class="pm-price" data-no-i18n>$${prices[i].toFixed(2)}</b>` : ''}</div>`).join('')
      : '<span class="muted">No product link added.</span>';
    return `<div class="pm-photos">${photos.map(p => `<figure class="pm-photo"><a href="${photoUrl(o.id, p.id)}" title="Open full size"><img src="${photoUrl(o.id, p.id, true)}" alt="Product photo" loading="lazy"></a>${removable ? `<button type="button" class="pm-remove" data-photo-remove="${p.id}" data-order="${o.id}" aria-label="Remove photo">×</button>` : ''}</figure>`).join('')}
      ${canAdd ? `<span class="pm-addwrap"><label class="pm-add" title="Add a photo"><input type="file" accept="image/*" multiple hidden data-photo-add="${o.id}"><span>+</span><small>Add photo</small></label><button type="button" class="pm-paste" data-paste title="Paste a copied image">Paste</button></span>` : ''}
      ${!photos.length && !canAdd ? '<span class="muted">No photos added.</span>' : ''}</div>
      <div class="pm-linkrow">${link}</div>${lines ? lineMedia(o, lines, all, { removable, canAdd: canAdd || lineAdd, hint: lineAdd }) : ''}`;
  }
  // hint: the client's order panel (also In Progress) asks for the variation photos still missing.
  function lineMedia(o, lines, all, { removable, canAdd, hint }) {
    const room = all.length < 8, missing = hint && lines.some((_, i) => !all.some(x => x.itemIndex === i + 1));
    return `<div class="pm-lines" data-pm-lines><b class="pm-lines-t">Photo per variation</b>${missing ? '<p class="pm-lines-hint">Add a photo of each variation, so the right item is made.</p>' : ''}${lines.map((it, i) => {
      const p = all.find(x => x.itemIndex === i + 1), txt = it.variant ? `${it.quantity} × ${it.variant}` : `${it.quantity} pcs`;
      const pic = p ? `<figure class="pm-photo sm"><a href="${photoUrl(o.id, p.id)}" title="Open full size"><img src="${photoUrl(o.id, p.id, true)}" alt="Photo of #${i + 1}" loading="lazy"></a>${removable ? `<button type="button" class="pm-remove" data-photo-remove="${p.id}" data-order="${o.id}" aria-label="Remove photo">×</button>` : ''}</figure>`
        : canAdd && room ? `<span class="pm-addwrap"><label class="pm-add sm" title="Add a photo of this variation"><input type="file" accept="image/*" hidden data-photo-add="${o.id}" data-photo-item="${i + 1}"><span>+</span><small>Add photo</small></label><button type="button" class="pm-paste" data-paste title="Paste a copied image">Paste</button></span>`
        : '<span class="pm-line-none">No photo yet</span>';
      return `<div class="pm-line${p ? '' : ' missing'}"><b class="pm-line-n" data-no-i18n>#${i + 1}</b><span class="pm-line-t" data-no-i18n><bdi dir="auto">${esc(txt)}</bdi></span>${pic}</div>`;
    }).join('')}</div>`;
  }

  // ---------- paste a copied image into a photo box (Erwin, 2 Nov 2026) ----------
  // Every "Add photo" box has a Paste button beside it; Ctrl+V fills the box clicked last, else the first variation
  // still without a photo, else the order's photo box. The image goes into that box's file input, so each screen's own
  // upload code runs as if the file had been picked.
  function putFiles(input, files) {
    const dt = new DataTransfer(); files.slice(0, input.multiple ? files.length : 1).forEach(f => dt.items.add(f));
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const boxInput = box => box?.isConnected ? box.querySelector('input[type=file]') : null;
  let lastBox = null;
  document.addEventListener('pointerdown', e => { const b = e.target.closest?.('[data-var], [data-f="photos"], .pm-line, .pm-addwrap'); if (b) lastBox = b; }, true);
  function pasteTarget() {
    const own = boxInput(lastBox); if (own) return own;
    const form = document.querySelector('#order-form');
    const scope = form || document.querySelector('.drawer.open');
    if (!scope) return null;
    return scope.querySelector('[data-var] [data-line-input], .pm-line.missing input[type=file]') || scope.querySelector('[data-pick-input], input[data-photo-add]:not([data-photo-item])');
  }
  async function clipboardFiles() {
    if (!navigator.clipboard?.read) throw new Error('This browser can’t paste here. Use Add photo, or press Ctrl+V.');
    let items; try { items = await navigator.clipboard.read(); } catch { throw new Error('Allow the browser to use the clipboard to paste, or use Add photo.'); }
    const files = [];
    for (const it of items) { const type = it.types.find(t => /^image\//.test(t)); if (type) { const b = await it.getType(type); files.push(new File([b], 'pasted.' + type.split('/')[1], { type })); } }
    if (!files.length) throw new Error('No image copied. Copy the image itself (right-click → Copy image), then press Paste.');
    return files;
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest?.('[data-paste]'); if (!b) return;
    e.preventDefault(); lastBox = b.closest('[data-var], [data-f="photos"], .pm-line, .pm-addwrap');
    const input = b.parentElement.querySelector('input[type=file]'); if (!input) return;
    try { putFiles(input, await clipboardFiles()); } catch (ex) { toast(ex.message); }
  });
  document.addEventListener('paste', e => {
    if (e.defaultPrevented) return;
    const items = [...(e.clipboardData?.items || [])];
    const files = items.filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile()).filter(Boolean);
    if (!files.length) return;
    if (e.target.matches?.('input, textarea') && items.some(i => i.type === 'text/plain')) return;
    const input = pasteTarget(); if (!input) return;
    e.preventDefault(); putFiles(input, files);
  });

  // ---------- photo viewer ----------
  // Photos open on top of the page (same tab) instead of a new tab: order photos, product photos and image
  // confirmations, in the client portal and the admin. Arrows / swipe-free buttons step through the photos next to it.
  const PHOTO_RE = /\/api\/portal\/(?:orders\/\d+\/photos\/\d+|products\/\d+\/photos\/\d+|sheet-photos\/\d+\/\d+|sheet-product-photos\/\d+\/\d+)/;
  const fullSize = src => String(src || '').replace(/([?&])size=thumb(&|$)/, (m, a, b) => (b ? a : '')).replace(/[?&]$/, '');
  const isPhoto = el => {
    if (!el) return false;
    if (el.matches('a[data-photo]')) return true;
    if (el.matches('a[href]')) return PHOTO_RE.test(el.getAttribute('href'));
    return el.matches('img') && (PHOTO_RE.test(el.getAttribute('src') || '') || el.matches('img[data-photo]'));
  };
  const photoSrc = el => fullSize(el.matches('a') ? el.getAttribute('href') : (el.dataset.full || el.getAttribute('src')));
  let viewer = null, shots = [], at = 0, lastFocus = null;
  function showShot() {
    const img = viewer.querySelector('img'), many = shots.length > 1;
    img.src = shots[at]; viewer.querySelector('[data-pv-count]').textContent = many ? `${at + 1} / ${shots.length}` : '';
    viewer.querySelectorAll('[data-pv-step]').forEach(b => { b.hidden = !many; });
  }
  function openPhoto(list, index) {
    if (!viewer) {
      viewer = document.createElement('div'); viewer.className = 'pv'; viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true'); viewer.setAttribute('aria-label', 'Photo');
      viewer.innerHTML = '<button type="button" class="pv-btn pv-close" data-pv-close aria-label="Close photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>'
        + '<button type="button" class="pv-btn pv-prev" data-pv-step="-1" aria-label="Previous photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>'
        + '<figure class="pv-fig"><img alt="Photo"><figcaption data-pv-count dir="ltr"></figcaption></figure>'
        + '<button type="button" class="pv-btn pv-next" data-pv-step="1" aria-label="Next photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>';
      document.body.append(viewer);
      viewer.addEventListener('click', e => {
        const step = e.target.closest('[data-pv-step]'); if (step) { at = (at + Number(step.dataset.pvStep) + shots.length) % shots.length; showShot(); return; }
        if (e.target.closest('[data-pv-close]') || !e.target.closest('img')) closePhoto();
      });
    }
    shots = list; at = index; lastFocus = document.activeElement;
    showShot(); viewer.classList.add('open'); document.documentElement.classList.add('pv-on');
    viewer.querySelector('[data-pv-close]').focus();
  }
  function closePhoto() { if (!viewer?.classList.contains('open')) return; viewer.classList.remove('open'); document.documentElement.classList.remove('pv-on'); viewer.querySelector('img').removeAttribute('src'); lastFocus?.focus?.(); }
  // Keys while open: Esc closes the photo only (not the side panel underneath), arrows step.
  if (typeof window.addEventListener === 'function') window.addEventListener('keydown', e => {
    if (!viewer?.classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePhoto(); }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && shots.length > 1) { e.preventDefault(); e.stopImmediatePropagation(); const rtl = document.documentElement.dir === 'rtl'; at = (at + ((e.key === 'ArrowRight') !== rtl ? 1 : -1) + shots.length) % shots.length; showShot(); }
  }, true);
  // Clicks on a photo (or a link to one) anywhere: rows that open something else keep doing that.
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target, link = t.closest('a'), el = link && isPhoto(link) ? link : !link && t.matches('img') && isPhoto(t) ? t : null;
    if (!el || el.closest('.pv, [data-open-order], [data-open-product], [data-open-client], tr.click, summary, label, button')) return;
    e.preventDefault();
    const box = el.closest('.pm-photos, .mp-photos, .pick-zone') || el.closest('td, section, form, article') || el.parentElement;
    const items = [...box.querySelectorAll('a, img')].filter(x => isPhoto(x) && !(x.matches('img') && x.closest('a')) && !x.closest('[data-open-order], [data-open-product], summary, label'));
    const list = [...new Set(items.map(photoSrc))], index = Math.max(0, list.indexOf(photoSrc(el)));
    openPhoto(list.length ? list : [photoSrc(el)], list.length ? index : 0);
  });

  // ---------- sorting: a small "Sort" dropdown per list, remembered in this browser ----------
  // sorts = { key: [label, compare] }; the first one is the default.
  function sortKey(list, sorts) { let v = null; try { v = localStorage.getItem('dl-sort-' + list); } catch (e) { /* private mode */ } return sorts[v] ? v : Object.keys(sorts)[0]; }
  function setSort(list, v) { try { localStorage.setItem('dl-sort-' + list, v); } catch (e) { /* private mode */ } }
  function sortPick(list, sorts) {
    const v = sortKey(list, sorts);
    return `<label class="sort-pick"><span>Sort</span><select data-sort="${list}" aria-label="Sort">${Object.entries(sorts).map(([k, [label]]) => `<option value="${k}"${k === v ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`;
  }
  const sortList = (items, list, sorts) => [...items].sort(sorts[sortKey(list, sorts)][1]);
  // Building blocks for the compare functions: newest / oldest first, by number (missing values last), by text.
  // Cost revision first (2 Nov 2026): waiting for an answer, then answered, then the rest; newest first inside each.
  const revRank = x => { const r = x?.revision; return !r ? 2 : ['open', 'offered'].includes(r.status) ? 0 : r.status === 'done' && r.result !== 'closed' ? 1 : 2; };
  // Sorts shared by client and admin lists (Erwin, 2 Nov 2026: every list on the site can be sorted).
  const LIST_SORTS = {
    payments: {
      newest: ['Newest first', (a, b) => (b.paidAt || 0) - (a.paidAt || 0) || (b.id || 0) - (a.id || 0)],
      oldest: ['Oldest first', (a, b) => (a.paidAt || 0) - (b.paidAt || 0) || (a.id || 0) - (b.id || 0)],
      amount_desc: ['Amount: high to low', (a, b) => (b.amount || 0) - (a.amount || 0)], amount_asc: ['Amount: low to high', (a, b) => (a.amount || 0) - (b.amount || 0)],
    },
    stores: {
      name: ['Name A–Z', (a, b) => String(a.name || '').localeCompare(String(b.name || ''))],
      newest: ['Newest first', (a, b) => (b.id || 0) - (a.id || 0)], oldest: ['Oldest first', (a, b) => (a.id || 0) - (b.id || 0)],
    },
  };
  // Status changed (Erwin, 8 Nov 2026): when the order's status last changed (its creation if it never changed).
  const statusAt = o => Number(o.statusChangedAt || o.createdAt) || 0;
  const bySort = {
    revision: (a, b) => revRank(a) - revRank(b) || bySort.newest(a, b),
    changed: (a, b) => statusAt(b) - statusAt(a) || bySort.newest(a, b),
    changedOld: (a, b) => statusAt(a) - statusAt(b) || bySort.oldest(a, b),
    newest: (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) || (b.id || 0) - (a.id || 0),
    oldest: (a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) || (a.id || 0) - (b.id || 0),
    num: (get, desc) => (a, b) => { const x = get(a), y = get(b), nx = x == null || x === '' || Number.isNaN(Number(x)), ny = y == null || y === '' || Number.isNaN(Number(y)); return nx !== ny ? (nx ? 1 : -1) : nx ? 0 : desc ? Number(y) - Number(x) : Number(x) - Number(y); },
    text: get => (a, b) => String(get(a) || '').localeCompare(String(get(b) || ''), undefined, { sensitivity: 'base', numeric: true }),
  };

  // Neon free plan (26 Oct 2026): a tab left open must not keep the database awake. After 10 minutes without
  // mouse / keyboard / touch the screens stop refreshing; the next refresh after any activity brings them up to date.
  let lastActive = Date.now();
  if (typeof addEventListener === 'function') {
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focus']) addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lastActive = Date.now(); });
  }

  // ---------- click a column header to sort any table (Erwin, 2 Nov 2026: "all table header must have this function") ----------
  // Works on every .tbl / .ls-table in the portal and admin. Click once: A–Z / high to low; again: the other way.
  // A cell can give its own value with data-sort-value; otherwise money, numbers and dates are read from the text.
  // Empty cells ("—", "Not yet", "Pending" in a number column) always go last. Total and "nothing here" rows stay put.
  // The choice is kept while the page is open, so the table stays sorted when it refreshes; a "Sort" dropdown resets it.
  const headSorts = new Map();
  const SORT_TABLES = 'table.tbl, table.ls-table';
  const headKey = t => [...t.tHead.rows[0].cells].map(c => c.textContent.trim()).join('|');
  const sortableTh = th => th && th.closest('thead') && th.textContent.trim() && !th.matches('.no-sort') && th.closest(SORT_TABLES);
  const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
  function cellValue(td) {
    if (!td) return null;
    if (td.dataset.sortValue != null && td.dataset.sortValue !== '') { const n = Number(td.dataset.sortValue); return Number.isNaN(n) ? { t: td.dataset.sortValue } : { n }; }
    const text = td.textContent.replace(/\s+/g, ' ').trim();
    if (!text || /^[—–-]$/.test(text)) return null;
    const d = DMY.exec(text);
    if (d) return { n: Date.UTC(d[3], d[2] - 1, d[1], d[4] || 0, d[5] || 0, d[6] || 0) };
    const m = /^(?:[-−]\s?)?[$₪€£]?\s?[-−]?\d[\d,]*(?:\.\d+)?\s?%?/.exec(text);
    if (m) return { n: Number(m[0].replace(/−/g, '-').replace(/[^\d.-]/g, '')), text };
    if (/^[A-Z][a-z]{2} \d{1,2}, \d{4}/.test(text)) { const t = Date.parse(text.slice(0, 12)); if (!Number.isNaN(t)) return { n: t }; }
    return { t: text };
  }
  function sortTable(table, col, dir) {
    const body = table.tBodies[0]; if (!body) return;
    const width = table.tHead.rows[0].cells.length;
    const groups = [], pinned = [];
    for (const tr of [...body.rows]) {
      const wide = tr.cells.length === 1 && tr.cells[0].colSpan > 1;
      if (/(^|\s)(store-total|total|ls-empty)(\s|$)/.test(tr.className) || (wide && !groups.length)) pinned.push(tr);
      else if ((wide || tr.cells.length < width - 1) && groups.length) groups[groups.length - 1].push(tr);
      else groups.push([tr]);
    }
    if (groups.length < 2) return;
    const vals = groups.map((g, i) => ({ g, i, v: cellValue(g[0].cells[col]) }));
    const numeric = vals.filter(x => x.v).every(x => x.v.n != null) || vals.filter(x => x.v && x.v.n != null).length > vals.filter(x => x.v).length / 2;
    const val = x => !x.v ? null : numeric ? (x.v.n != null ? x.v.n : null) : (x.v.t ?? x.v.text ?? String(x.v.n));
    vals.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null || y == null) return x == null && y == null ? a.i - b.i : x == null ? 1 : -1;
      const c = numeric ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true });
      return (dir === 'desc' ? -c : c) || a.i - b.i;
    });
    body.append(...vals.flatMap(x => x.g), ...pinned);
    [...table.tHead.rows[0].cells].forEach((th, i) => { th.classList.remove('sort-asc', 'sort-desc'); th.removeAttribute('aria-sort'); if (i === col) { th.classList.add('sort-' + dir); th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); } });
    table.dataset.headSorted = col + dir;
  }
  function markSortable(root) {
    for (const t of (root.querySelectorAll ? root.querySelectorAll(SORT_TABLES) : [])) {
      if (!t.tHead?.rows[0]) continue;
      for (const th of t.tHead.rows[0].cells) if (sortableTh(th) && !th.hasAttribute('tabindex')) { th.classList.add('th-sort'); th.tabIndex = 0; }
      const s = headSorts.get(headKey(t));
      if (s && t.dataset.headSorted !== s.col + s.dir) sortTable(t, s.col, s.dir);
    }
  }
  function headClick(th) {
    const table = th.closest(SORT_TABLES), col = th.cellIndex, key = headKey(table), now = headSorts.get(key);
    const first = (() => { const v = [...table.tBodies[0]?.rows || []].map(r => cellValue(r.cells[col])).filter(Boolean); return v.length && v.filter(x => x.n != null).length > v.length / 2 ? 'desc' : 'asc'; })();
    const dir = now && now.col === col ? (now.dir === 'asc' ? 'desc' : 'asc') : first;
    headSorts.set(key, { col, dir }); delete table.dataset.headSorted; sortTable(table, col, dir);
  }
  document.addEventListener('click', e => { const th = e.target.closest?.('th'); if (sortableTh(th) && !e.target.closest('button, a, input, select, label')) headClick(th); });
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const th = e.target.closest?.('th'); if (sortableTh(th) && e.target === th) { e.preventDefault(); headClick(th); } });
  document.addEventListener('change', e => { if (e.target.closest?.('[data-sort]')) headSorts.clear(); }, true);
  let markQueued = false;
  if (typeof MutationObserver === 'function') new MutationObserver(() => { if (markQueued) return; markQueued = true; requestAnimationFrame(() => { markQueued = false; markSortable(document); }); }).observe(document.documentElement, { childList: true, subtree: true });
  const idle = () => Date.now() - lastActive > 10 * 60 * 1000;
  // Products saved without a name (9 Dec 2026): "Product #12" / "מוצר #12" instead of an empty name.
  const productName = p => (p && (p.name || p.productName)) || ((/^he/.test(document.documentElement.lang || '') ? 'מוצר' : 'Product') + ' #' + (p ? (p.productId || p.id) : ''));
  window.DL = { productName, idle, shortTime, isoDay, sortPick, sortList, setSort, sortKey, bySort, LIST_SORTS, openPhoto, closePhoto, addressLines, setRates, shrinkImage, photoUrl, productMedia, visibleArea, toast, openThread, RATES, COUNTRIES, MORE_COUNTRIES, OTHER, countryName, destinationPicker, hasRate, CATEGORIES, quote, money, esc, date, displayTime, displayTimeZone, timeZoneNote, trackingUrl, fullLink, api, logout, renderLogin, mountCalculator, countryOptions, categoryOptions, $, $$ };
})();
