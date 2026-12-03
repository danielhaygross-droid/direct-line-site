// Old address -> portal.direct-line-supply.com, signed in (Erwin, 4 Dec 2026). See server/domain-move.mjs.
// Runs only on the old address and only in the top window; if anything fails the page just keeps working here.
(function () {
  try {
    if (location.hostname !== 'direct-line-control.vercel.app' || window.top !== window) return;
    if (/[?&]stay=1(?:&|$)/.test(location.search)) return; // escape hatch: ?stay=1 keeps the old address
    var next = location.pathname + location.search + location.hash;
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 5000);
    fetch('/api/auth/handoff/start', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ next: next }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { clearTimeout(timer); if (d && d.ok && typeof d.url === 'string' && d.url.indexOf('https://portal.direct-line-supply.com/') === 0) location.replace(d.url); })
      .catch(function () { clearTimeout(timer); });
  } catch (e) { /* stay on the old address */ }
})();
