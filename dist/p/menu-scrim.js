// Admin / store dashboard phone menu (9 Dec 2026, Erwin: "when I open the left panel I can't close it when I tap outside").
// On phones (<= 820 px) the ☰ menu slides over the page with a dimmed layer behind it. Tapping the layer, pressing Esc or
// picking a page closes it. While it is closed it is inert, so the keyboard and screen readers don't land in it.
// The admin screens live in an iframe, so taps on them never reach this page: the layer covers the iframe and catches them.
(function () {
  const body = document.body, side = document.querySelector('.sidebar'), btn = document.querySelector('.mobile-menu');
  if (!side || !btn) return;
  const phone = window.matchMedia('(max-width: 820px)');
  const scrim = document.createElement('div');
  scrim.className = 'menu-scrim'; scrim.setAttribute('aria-hidden', 'true');
  body.appendChild(scrim);
  const sync = () => {
    const open = body.classList.contains('menu-open');
    btn.setAttribute('aria-expanded', String(open));
    side.inert = phone.matches && !open;
  };
  const close = () => { if (!body.classList.contains('menu-open')) return; body.classList.remove('menu-open'); sync(); btn.focus({ preventScroll: true }); };
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  side.addEventListener('click', e => { if (phone.matches && e.target.closest('a[href], .nav-item, [data-section], [data-dl-view]')) { body.classList.remove('menu-open'); sync(); } });
  new MutationObserver(sync).observe(body, { attributes: true, attributeFilter: ['class'] });
  (phone.addEventListener ? phone.addEventListener('change', sync) : phone.addListener(sync));
  sync();
})();
