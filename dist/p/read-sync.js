// Seen / not seen of admin updates, shared by every device of the same admin login (30 Nov 2026: "New orders" showed
// 43 on Erwin's phone and 3 on his PC, because seen state lived only in each browser).
// The server keeps it (/api/portal/admin/read-state); this browser keeps a copy in localStorage (dl_notif_read_at,
// dl_notif_read_ids) so the bell and Clients & orders read it instantly and other tabs/frames get a storage event.
// Load this before real-ui.js and admin.js: the first time on a device it adds that device's old per-browser state.
(function () {
  if (window.DLReadSync) return;
  const K_AT = 'dl_notif_read_at', K_IDS = 'dl_notif_read_ids', K_DONE = 'dl_notif_server';
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  // What this browser had before the server kept it (only read once per device).
  const legacy = get(K_DONE, 0) ? null : { at: get(K_AT, null), ids: get(K_IDS, []) };
  const pending = new Set();
  let busy = null, last = 0;
  async function call(body) {
    try {
      const r = await fetch('/api/portal/admin/read-state', body
        ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
        : { credentials: 'same-origin' });
      const j = r.ok ? await r.json() : null;
      return j && j.ok ? j : null;
    } catch (e) { return null; }
  }
  // Server state -> this browser. Returns true when something changed (the caller redraws).
  function apply(s) {
    if (!s || !s.at) return false;
    const ids = [...new Set([...(s.ids || []), ...pending])];
    const changed = get(K_AT, null) !== s.at || JSON.stringify(get(K_IDS, [])) !== JSON.stringify(ids);
    if (changed) { set(K_AT, s.at); set(K_IDS, ids); }
    set(K_DONE, 1);
    return changed;
  }
  function sync(force) {
    if (busy) return busy;
    if (!force && Date.now() - last < 15000) return Promise.resolve(false);
    last = Date.now();
    busy = (async () => {
      let s = await call();
      if (s && legacy && !get(K_DONE, 0)) {
        // First time on this device: add what it had already seen (the later "seen up to" time wins on the server).
        s = (await call({ ...(legacy.at ? { at: legacy.at } : {}), ids: (legacy.ids || []).slice(-2000) })) || s;
      } else if (s && !s.at) s = (await call({})) || s; // nobody has a saved state yet: start from now
      return apply(s);
    })().finally(() => { busy = null; });
    return busy;
  }
  // An order / notification was opened here: tell the server (the caller already saved it locally).
  async function seen(ids) {
    ids = (ids || []).filter(Boolean); if (!ids.length) return false;
    ids.forEach(x => pending.add(x));
    const s = await call({ ids });
    if (s) ids.forEach(x => pending.delete(x));
    return apply(s);
  }
  // "Mark all as read": everything up to now is seen on every device.
  async function markAll(at) { const s = await call({ at: at || Date.now() }); return apply(s); }
  window.DLReadSync = { sync, seen, markAll };
})();
