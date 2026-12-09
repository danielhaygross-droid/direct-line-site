// Phone frame for the admin (Erwin, 9 Dec 2026: one phone design, the supplier portal is the standard).
// On phones the Control page gets the logo in the top bar and a bottom bar instead of the ☰ menu:
// Overview · Orders · + New order · Clients · More (More opens the full menu: Claims, Products,
// Fees & settings, Daniel's stores). The buttons reuse the sidebar's own buttons, so nothing is duplicated.
(function () {
  const sb = document.querySelector('.sidebar'), top = document.querySelector('.topbar');
  if (!sb || !top || document.querySelector('.phone-bar')) return;
  const he = document.documentElement.lang === 'he';
  const L = he ? { overview: 'סקירה', orders: 'הזמנות', new: 'חדשה', clients: 'לקוחות', more: 'עוד', nav: 'ניווט ראשי' }
    : { overview: 'Overview', orders: 'Orders', new: 'New order', clients: 'Clients', more: 'More', nav: 'Main' };
  const icon = tab => (sb.querySelector(`.nav-item[data-client-tab="${tab}"] svg`) || {}).outerHTML || '';
  const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const MORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>';
  const items = [['overview', icon('overview')], ['orders', icon('orders')], ['new', PLUS], ['clients', icon('clients')], ['more', MORE]];
  const bar = document.createElement('nav');
  bar.className = 'phone-bar'; bar.setAttribute('aria-label', L.nav);
  bar.innerHTML = items.map(([k, ic]) => `<button type="button" data-phone="${k}"${k === 'new' ? ` aria-label="${he ? 'הזמנה חדשה' : 'New order'}"` : ''}${k === 'more' ? ' aria-expanded="false"' : ''}>${ic}<span>${L[k]}</span>${k === 'orders' ? '<b data-phone-badge hidden></b>' : ''}</button>`).join('');
  document.body.appendChild(bar);

  const brand = sb.querySelector('.brand');
  if (brand) { const b = brand.cloneNode(true); b.className = 'topbar-brand'; b.removeAttribute('style'); top.prepend(b); }

  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-phone]'); if (!b) return;
    const k = b.dataset.phone;
    if (k === 'more') { document.querySelector('.mobile-menu')?.click(); return; }
    document.body.classList.remove('menu-open');
    if (k === 'new') { if (window.DLClientsNewOrder) window.DLClientsNewOrder(); return; }
    sb.querySelector(`.nav-item[data-client-tab="${k}"]`)?.click();
  });

  const MAIN = ['overview', 'orders', 'clients'];
  function sync() {
    const act = sb.querySelector('.nav-item.active'), tab = act && act.dataset.clientTab, open = document.body.classList.contains('menu-open');
    bar.querySelectorAll('[data-phone]').forEach(b => {
      const k = b.dataset.phone, on = k === 'more' ? open || (!!act && !MAIN.includes(tab)) : !open && k === tab;
      b.classList.toggle('on', on);
      if (k === 'more') b.setAttribute('aria-expanded', String(open)); else if (k !== 'new') b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const src = sb.querySelector('[data-client-badge]'), dst = bar.querySelector('[data-phone-badge]');
    if (src && dst) { dst.textContent = src.textContent; dst.hidden = src.hidden || !src.textContent.trim(); }
    // The admin frame stops above the bar: tell it when the bar appears, hides or changes height.
    const h = bar.offsetHeight; if (h !== lastH) { lastH = h; window.dispatchEvent(new Event('resize')); }
  }
  let lastH = -1;
  new MutationObserver(sync).observe(sb, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'], childList: true, characterData: true });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  if (window.ResizeObserver) { new ResizeObserver(sync).observe(bar); new ResizeObserver(() => window.dispatchEvent(new Event('resize'))).observe(top); }
  sync();
})();
