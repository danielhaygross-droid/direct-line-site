/* Shared order UI: status pill, status tracker, side drawer and the order conversation.
   Used by the client portal and the admin Clients & orders view. Needs common.js (window.DL). */
(function () {
  const { api, esc } = window.DL;
  const STEPS = ['pending', 'processing', 'shipped', 'delivered'];
  const LABEL = { pending: 'Pending', processing: 'In Progress', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', cancellation_requested: 'Cancellation Requested' };
  const ICON = {
    pending: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>',
    processing: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    shipped: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
    delivered: '<path d="M5 12l5 5 9-10"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const pill = s => `<span class="st st-${esc(s)}">${esc(LABEL[s] || s)}</span>`;
  // Possibly delayed: set by the supplier in the sheet (Delayed? + Delay reason). Only shown until the parcel ships.
  const isLate = o => !!o?.delayedAt && ['pending', 'processing', 'cancellation_requested'].includes(o.status);
  // Cost revision at a glance (Pauline, 2 Nov 2026: "did we already ask, and was it approved?"): a small tag on the
  // order / product in the lists. Waiting → "Revision requested"; answered → "Cost lowered" / "Cost kept" / "Cost changed".
  const REV = { lowered: ['Cost lowered', 'ok'], kept: ['Cost kept', 'kept'], raised: ['Cost changed', 'kept'] };
  const revTag = x => { const r = x?.revision; if (!r) return '';
    const [t, c] = ['open', 'offered'].includes(r.status) ? ['Revision requested', 'wait'] : r.status === 'done' ? REV[r.result] || [] : [];
    return t ? `<span class="rev-tag ${c}">${t}</span>` : ''; };
  const delayTag = o => isLate(o) ? `<span class="delay-tag" title="${esc(o.delayReason || 'Possibly delayed')}">Possibly delayed</span>` : '';
  const delayNote = o => isLate(o) ? `<div class="delay-note" role="status"><b>Possibly delayed</b>${o.delayReason ? `<span data-no-i18n>${esc(o.delayReason)}</span>` : ''}<small><span>Marked</span> <time data-no-i18n>${esc(when(o.delayedAt))}</time></small></div>` : '';
  // A tracking number is given before the parcel leaves: it must not go on Etsy until the order is Shipped.
  // The cancel request was declined (15 Dec 2026, Erwin: "clearly give notice"): why, and that the order goes on as before.
  const cancelDeclinedNote = o => o?.cancelDeclined ? `<div class="delay-note cancel-declined" role="status" data-cancel-declined><b>Cancel request declined</b><span dir="auto">${esc(o.cancelDeclined.why)}</span><small><span>The order goes on as before.</span> <time data-no-i18n>${esc(when(o.cancelDeclined.at))}</time></small></div>` : '';
  const notShippedYet = o => !!o?.trackingNumber && ['pending', 'processing', 'cancellation_requested'].includes(o.status);
  const when = sec => window.DL.shortTime ? window.DL.shortTime(sec) : window.DL.displayTime(sec);
  const day = sec => window.DL.shortTime ? window.DL.shortTime(sec, false) : window.DL.displayTime(sec);
  // Claim problem types and decisions as people read them (stored as keys like 'missing_parts').
  const CLAIM_LABEL = { damaged: 'Damaged', defective: 'Defective', missing_parts: 'Missing parts', wrong_item: 'Wrong item', lost: 'Lost parcel', approved: 'Approved', rejected: 'Rejected', resolved: 'Resolved' };
  // A claim's two files: the photo/video of the problem and the shipping label.
  const claimFiles = c => (c.fileIds || []).map((id, i) => ({ id, label: (c.fileKinds?.[i] || (i ? 'label' : 'problem')) === 'label' ? 'Shipping label' : 'Problem photo' }));
  // A change the supplier made in their Google Sheet (admins only): which cell, old -> new.
  const SHEET_FIELD = { cost: 'Total cost', tracking: 'Tracking number', courier: 'Courier', shipped: 'Shipping status', delayed: 'Delayed?', reason: 'Delay reason', cancel_fee: 'Cancellation fee' };
  function sheetEdit(e) {
    let d; try { d = JSON.parse(e.detail); } catch (x) { return ''; }
    // Cost revision answered in the sheet (3 Nov 2026).
    if (/^rev_/.test(d.f || '')) { const m = x => `<bdi data-no-i18n>${esc(/^\d+(\.\d+)?$/.test(x || '') ? '$' + Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : x || '')}</bdi>`;
      const what = d.f === 'rev_auto' ? `<span>Approved automatically</span>: ${m(d.from)} <span class="act-arrow"></span> ${m(d.to)}` : d.f === 'rev_no' ? `<span>Supplier typed NO: price kept</span>${d.why ? ` · <bdi data-no-i18n>${esc(d.why)}</bdi>` : ''}` : `<span>${d.why === 'half' ? 'Less than half the price: waiting for you' : d.why === 'same' ? 'Same price: waiting for you' : 'Higher price: waiting for you'}</span> · ${m(d.to)}`;
      return `<li class="act-supplier act-cost"><b>Cost revision</b><span><span>Supplier sheet</span> · ${what}</span><time datetime="${new Date(e.createdAt*1000).toISOString()}">${esc(when(e.createdAt))}</time></li>`; }
    // Cancel request answered in the supplier portal (4 Dec 2026).
    if (d.f === 'cxl_ok' || d.f === 'cxl_no') return `<li class="act-supplier"><b>${d.f === 'cxl_ok' ? 'Supplier accepted the cancel request' : 'Supplier can’t cancel'}</b><span><span>Supplier portal</span>${d.by ? ` · <bdi data-no-i18n>${esc(d.by)}</bdi>` : ''} · ${d.f === 'cxl_ok' ? `<span>Cancellation fee</span>: <bdi data-no-i18n>${esc(d.to ? '$' + Number(d.to).toFixed(2) : '$0.00')}</bdi>${d.why ? ` · <span>Reason</span>: <bdi data-no-i18n dir="auto">${esc(d.why)}</bdi>` : ''}` : `<bdi data-no-i18n>${esc(d.why || '')}</bdi>`}</span><time datetime="${new Date(e.createdAt*1000).toISOString()}">${esc(when(e.createdAt))}</time></li>`;
    const v = x => x === '' ? '<i>empty</i>' : `<bdi data-no-i18n>${esc(['cost', 'cancel_fee'].includes(d.f) && /^\d+(\.\d+)?$/.test(x) ? '$' + Number(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : x)}</bdi>`;
    return `<li class="act-supplier${d.f === 'cost' ? ' act-cost' : ''}"><b>Supplier sheet change</b><span><span>Supplier sheet</span> · <span>${SHEET_FIELD[d.f] || esc(d.f)}</span>: ${v(d.from)} <span class="act-arrow"></span> ${v(d.to)}</span><time datetime="${new Date(e.createdAt*1000).toISOString()}">${esc(when(e.createdAt))}</time></li>`;
  }
  // The newest 3 events, the rest behind "Show all" (Erwin, 7 Nov 2026: the order view needed a long scroll to see the details).
  const ACT_SHOWN = 3;
  function activity(events=[]) {
    const labels={duplicate:'Sent after the duplicate warning',delayed:'Marked possibly delayed',delay_cleared:'No longer delayed',created:'Order created',edited:'Order edited',status:'Status changed',tracking:'Tracking number changed',tracking_update:'Tracking update received',photo:'Photo changed',claim:'Claim updated',billed:'Order billed',price_changed:'Product cost updated',item_prices:'Price per product added',revision_requested:'Cost revision requested',revision_answered:'Cost revision answered',cancellation:'Cancellation request',cancel_declined:'Cancel request declined',archived:'Order archived',restored:'Order restored'};
    return `<section class="card card-pad"><h3 class="sec-title">Order activity</h3><p class="muted" data-no-i18n>${esc(window.DL.timeZoneNote())}</p>${events.length ? (items => `<ol class="order-activity">${items.slice(0, ACT_SHOWN).join('')}</ol>${items.length > ACT_SHOWN ? `<details class="act-more"><summary>Show all (${items.length})</summary><ol class="order-activity">${items.slice(ACT_SHOWN).join('')}</ol></details>` : ''}`)([...events].reverse().map(e=>e.kind==='supplier_sheet' ? sheetEdit(e) : `<li><b>${esc(e.kind==='edited'&&e.detail==='customer' ? 'Customer details changed' : labels[e.kind]||e.kind)}</b><span><span>${e.actor==='admin'?'Direct Line':'Client'}</span>${e.detail && e.kind!=='edited' ? ' · '+(e.kind==='status' ? `<span>${esc(LABEL[e.detail]||e.detail)}</span>` : (e.kind==='cancellation'||e.kind==='cancel_declined') ? `<span dir="auto">${esc(e.detail)}</span>` : e.kind==='claim' && CLAIM_LABEL[e.detail] ? `<span>${CLAIM_LABEL[e.detail]}</span>` : e.kind==='price_changed' ? `<span data-no-i18n>${esc(String(e.detail).split('|').join(' → '))}</span>` : e.kind==='revision_answered' ? `<span data-no-i18n>${esc(String(e.detail).split('|').join(' · '))}</span>` : `<span data-no-i18n>${esc(e.detail)}</span>`) : ''}</span><time datetime="${new Date(e.createdAt*1000).toISOString()}">${esc(when(e.createdAt))}</time></li>`)) : '<p class="muted">No activity recorded yet.</p>'}</section>`;
  }
  function syncConversation(order,data) {
    if(!order)return;
    const messages=data.messages||[],last=messages.at(-1);
    order.messages=messages.length;order.unreadMessages=0;
    if(last){order.lastMessageAt=last.createdAt;order.lastMessage={author:last.author,body:last.body,createdAt:last.createdAt};}
  }

  // Pending → Processing → Shipped → Delivered, with the date each step happened (when we know it).
  function tracker(order, events = []) {
    if (order.status === 'cancellation_requested') return `<div class="track-cancel"><span>Cancellation Requested</span></div>`;
    if (order.status === 'cancelled') {
      const ev = [...events].reverse().find(e => e.kind === 'status' && e.detail === 'cancelled');
      return `<div class="track-cancel">${svg(ICON.x).replace('<svg', '<svg style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2"')}<span>Cancelled${ev ? ' · ' + esc(when(ev.createdAt)) : ''}${ev ? `<br><small style="font-weight:500;opacity:.8">by ${ev.actor === 'admin' ? 'Direct Line' : 'the client'}</small>` : ''}</span></div>`;
    }
    const cur = STEPS.indexOf(order.status);
    const at = s => {
      if (s === 'pending') return (events.find(e => e.kind === 'created') || {}).createdAt || order.createdAt;
      const ev = [...events].reverse().find(e => e.kind === 'status' && e.detail === s);
      return ev ? ev.createdAt : (s === order.status ? order.updatedAt : null);
    };
    return `<div class="track" role="list" aria-label="Order progress">${STEPS.map((s, i) => {
      const cls = i < cur ? 'done' : i === cur ? (s === 'delivered' ? 'done' : 'now') : '';
      const t = i <= cur ? at(s) : null;
      return `<div class="track-step ${cls}" role="listitem"><i>${svg(i < cur || (i === cur && s === 'delivered') ? ICON.check : ICON[s])}</i><b>${LABEL[s]}</b><small>${t ? esc(day(t)) : '&nbsp;'}</small></div>`;
    }).join('')}</div>`;
  }

  // ----- side drawer (one at a time) -----
  let drawer;
  function getDrawer() {
    if (drawer) return drawer;
    const scrim = document.createElement('div'); scrim.className = 'drawer-scrim';
    const el = document.createElement('aside'); el.className = 'drawer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="drawer-resizer" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize panel" title="Drag to resize. Double-click to reset."></div><div class="drawer-head"><div><div data-d-backbar></div><div data-d-title></div></div><button type="button" class="icon-btn" data-d-close aria-label="Close">' + svg(ICON.x) + '</button></div><div class="drawer-body" data-d-body></div><div class="drawer-foot" data-d-foot></div>';
    document.body.append(scrim, el);
    const resizer=el.querySelector('.drawer-resizer'),widthKey='dl_drawer_width';
    let preferredWidth=760;
    try{const saved=Number(localStorage.getItem(widthKey));if(Number.isFinite(saved)&&saved>=560)preferredWidth=saved;}catch(e){}
    const limits=()=>({min:Math.min(560,innerWidth),max:Math.min(1100,Math.max(0,innerWidth-24))});
    const setWidth=(width,persist=false)=>{
      const {min,max}=limits();const next=innerWidth>=900?Math.max(min,Math.min(max,width)):innerWidth;
      el.style.setProperty('--dl-drawer-width',next+'px');
      resizer.setAttribute('aria-valuemin',String(min));resizer.setAttribute('aria-valuemax',String(max));resizer.setAttribute('aria-valuenow',String(Math.round(next)));
      if(persist&&innerWidth>=900){preferredWidth=next;try{localStorage.setItem(widthKey,String(next));}catch(e){}}
    };
    const notifyParent=open=>{if(window.parent!==window)parent.postMessage({type:'dl-drawer-state',open},location.origin);};
    resizer.addEventListener('pointerdown',e=>{
      if(e.button!==0||innerWidth<900)return;e.preventDefault();
      const start=e.clientX,width=el.getBoundingClientRect().width,rtl=getComputedStyle(el).direction==='rtl';
      resizer.setPointerCapture(e.pointerId);el.classList.add('resizing');
      const move=event=>setWidth(width+(rtl?event.clientX-start:start-event.clientX));
      const finish=event=>{resizer.removeEventListener('pointermove',move);resizer.removeEventListener('pointerup',finish);resizer.removeEventListener('pointercancel',finish);el.classList.remove('resizing');setWidth(el.getBoundingClientRect().width,true);if(resizer.hasPointerCapture(event.pointerId))resizer.releasePointerCapture(event.pointerId);};
      resizer.addEventListener('pointermove',move);resizer.addEventListener('pointerup',finish);resizer.addEventListener('pointercancel',finish);
    });
    resizer.addEventListener('dblclick',()=>setWidth(760,true));
    resizer.addEventListener('keydown',e=>{
      const rtl=getComputedStyle(el).direction==='rtl';let width=el.getBoundingClientRect().width;
      if(e.key==='ArrowLeft')width+=rtl?-32:32;else if(e.key==='ArrowRight')width+=rtl?32:-32;else if(e.key==='Home')width=760;else if(e.key==='End')width=limits().max;else return;
      e.preventDefault();setWidth(width,true);
    });
    addEventListener('resize',()=>setWidth(preferredWidth));setWidth(preferredWidth);

    // Inside the store dashboard this page is a tall iframe: keep the panel in the part the user can see.
    const fit = () => {
      const area = window.DL.visibleArea?.();
      if (!area) return;
      if (el.classList.contains('floating')) {
        const phone = innerWidth < 700, pad = phone ? 0 : Math.max(24, area.height * 0.05), h = Math.round(phone ? area.height * 0.92 : Math.min(880, area.height - 2 * pad));
        el.style.top = (phone ? area.top + area.height - h : area.top + pad) + 'px'; el.style.bottom = 'auto'; el.style.height = h + 'px';
        return;
      }
      el.style.top = area.top + 'px'; el.style.bottom = 'auto'; el.style.height = area.height + 'px';
    };
    try { if (window.frameElement) { window.parent.addEventListener('scroll', () => d.isOpen && fit(), { passive: true }); window.parent.addEventListener('resize', () => d.isOpen && fit()); } } catch (e) { /* not same-origin */ }
    // Back to where you were (Erwin, 6 Dec 2026: "when I open one of the orders and exit I'm back at the start and need to
    // open Yehuda's profile again, go to Money and find the receipts again"). Opening another panel from inside a panel
    // keeps the one you were on: its tab (the app's d.save), which lists were open and how far it was scrolled. Close, Esc
    // and the Back button then return to it, exactly as it was; with nothing to go back to they close the panel.
    // The app sets d.save after d.open: () => ({ label, restore }) where restore() reopens that panel in that state.
    const stack = [], keepSel = '.po-names, .table-wrap, .po-list, [data-keep-scroll]';
    // Floating window (Erwin, 6 Dec 2026: "I was hoping that when I open something a floating window appears"): a panel
    // opened from inside a panel shows as a window in the middle of the screen (a sheet from the bottom on phones) over
    // the panel it came from, which stays where it was, dimmed. That panel behind is a still copy (ghost); Close, Esc,
    // Back or a click outside the window bring the real one back exactly as it was.
    let ghost = null;
    // Client portal (Erwin, 6 Dec 2026: "I can't see the new floating window in the client portal"): every panel there
    // opens as the window, not only one opened from inside a panel. dist/portal/index.html sets <html data-panels="float">.
    const always = document.documentElement.dataset.panels === 'float';
    // The phone's Back button closes the window instead of leaving the page (update-tester, 6 Dec 2026): opening adds one
    // history step (same address); Back takes it away and closes; closing with X / Esc / outside takes it away too, unless
    // the page has moved on (a link in the panel), so it never undoes a navigation.
    let hist = false;
    const histOpen = () => { if (always && !hist) { history.pushState({ dlPanel: 1 }, ''); hist = true; } };
    // A moment later, so a link that closed the panel (Edit order, Order this product) has already moved the page on: then
    // the step is left alone (update-tester, 6 Dec 2026: Back undid Edit order). Not when the panel was opened again.
    const histClose = () => { if (!hist) return; hist = false; setTimeout(() => { if (!hist && history.state && history.state.dlPanel) history.back(); }, 0); };
    addEventListener('popstate', () => { if (hist && d.isOpen) { hist = false; d.close(); } });
    const fscrim = document.createElement('div'); fscrim.className = 'float-scrim'; el.after(fscrim);
    const scrolls = root => [...root.querySelectorAll('.drawer-body, ' + keepSel)];
    const float = on => {
      if (on && !ghost) {
        const ys = scrolls(el).map(x => x.scrollTop);
        ghost = el.cloneNode(true); ghost.className = 'drawer open drawer-ghost'; ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
        ['role', 'aria-modal'].forEach(a => ghost.removeAttribute(a));
        ghost.querySelectorAll('*').forEach(x => { for (const at of [...x.attributes]) if (at.name === 'id' || at.name === 'name' || at.name.startsWith('data-d-')) x.removeAttribute(at.name); });
        el.after(ghost); scrolls(ghost).forEach((x, i) => { x.scrollTop = ys[i] || 0; });
        el.classList.add('floating'); fscrim.classList.add('open'); fit();
      } else if (!on && ghost) {
        ghost.remove(); ghost = null; el.classList.remove('float-out'); if (!always) el.classList.remove('floating'); fscrim.classList.remove('open'); fit();
      }
    };
    const snap = () => {
      const s = d.save && d.save(); if (!s) return null;
      return { ...s, key: d.key, y: d.body.scrollTop, open: [...d.body.querySelectorAll('details')].map(x => x.open), inner: [...d.body.querySelectorAll(keepSel)].map(x => x.scrollTop) };
    };
    const put = e => {
      const details = [...d.body.querySelectorAll('details')];
      if (details.length === e.open.length) details.forEach((x, i) => { x.open = e.open[i]; });
      const inner = [...d.body.querySelectorAll(keepSel)]; if (inner.length === e.inner.length) inner.forEach((x, i) => { if (e.inner[i]) x.scrollTop = e.inner[i]; });
      d.body.scrollTop = e.y;
    };
    const backbar = () => {
      const bar = el.querySelector('[data-d-backbar]'), top = stack[stack.length - 1], label = top && (window.DLi18n?.lang === 'he' ? 'חזרה' : 'Back') + (top.label ? ': ' : '');
      bar.innerHTML = top ? `<button type="button" class="back drawer-back" data-d-back><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg><span data-no-i18n>${esc(label)}</span><bdi data-no-i18n>${esc(top.label || '')}</bdi></button>` : '';
      el.querySelector('[data-d-close]').setAttribute('aria-label', top ? (window.DLi18n?.lang === 'he' ? 'חזרה' : 'Back') + (top.label ? ': ' + top.label : '') : (window.DLi18n?.lang === 'he' ? 'סגירה' : 'Close'));
    };
    let restoring = false;
    async function back() {
      const e = stack.pop(); if (!e) { d.close(); return; }
      // Back to the panel behind: the window fades out while the copy behind stays until the real panel is back.
      const last = !stack.length; if (last && ghost) el.classList.add('float-out');
      restoring = true;
      try { await e.restore(); } finally { restoring = false; }
      if (last) float(false);
      backbar(); put(e);
      // Lists that load a moment later (payments, receipts): put the place back once more when they are in.
      setTimeout(() => d.isOpen && d.key === e.key && put(e), 350); setTimeout(() => d.isOpen && d.key === e.key && put(e), 1000);
    }
    const close = () => (stack.length ? back() : d.close());
    // Click outside or Esc: ask first when a form in the panel has typing that isn't saved (dismiss.js, 17 Nov 2026).
    const softClose = () => { if (window.DLDismiss && !window.DLDismiss.ok(el)) return; close(); };
    scrim.addEventListener('click', softClose); fscrim.addEventListener('click', softClose);
    el.querySelector('[data-d-close]').addEventListener('click', close);
    el.addEventListener('click', e => { if (e.target.closest('[data-d-back]')) { e.preventDefault(); close(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && d.isOpen && !document.querySelector('.dln-panel.open')) softClose(); });
    const d = drawer = {
      el, isOpen: false, onClose: null, key: null,
      head: el.querySelector('[data-d-title]'), body: el.querySelector('[data-d-body]'), foot: el.querySelector('[data-d-foot]'),
      // Every panel opened goes on top of the one it was opened from (not when it is the same one, refreshed).
      // Opening one that is already lower down goes back to it instead of piling up.
      open(key) {
        if (!restoring) {
          const at = stack.findIndex(e => e.key === key);
          if (at >= 0) { stack.length = at; if (!at) float(false); }
          else if (d.isOpen && d.key !== key) { const e = snap(); if (e) { stack.push(e); float(true); } }
        }
        d.save = null;
        d.key = key; d.isOpen = true; histOpen();setWidth(preferredWidth); scrim.classList.add('open'); el.classList.add('open'); if (always) el.classList.add('floating');notifyParent(true);document.body.classList.add('dl-drawer-open');
        document.documentElement.style.overflow = 'hidden';
        d.body.scrollTop = 0; backbar();
        // Inside the dashboard, make the frame at least a screen tall so the panel has room.
        try { if (window.frameElement) document.body.style.minHeight = (window.parent.innerHeight + 20) + 'px'; } catch (e) { /* ignore */ }
        fit(); setTimeout(fit, 120);
        setTimeout(() => el.querySelector('[data-d-close]').focus({ preventScroll: true }), 50);
      },
      back,
      get depth() { return stack.length; },
      close() {
        if (!d.isOpen) return;
        stack.length = 0; restoring = false; float(false); histClose();
        d.isOpen = false; d.key = null; scrim.classList.remove('open'); el.classList.remove('open', 'floating');notifyParent(false);document.body.classList.remove('dl-drawer-open');
        document.documentElement.style.overflow = '';
        document.body.style.minHeight = '';
        const cb = d.onClose; d.onClose = null; cb && cb();
      },
    };
    return d;
  }

  // ----- conversation about one order -----
  // role: 'client' | 'admin'. onLoad(data) gets { messages, events } each time it loads.
  function chat(root, { orderId, role, onLoad, onSent, readOnly=false }) {
    const quick = role === 'client'
      ? ['Any update on this order?', 'Can you please check this order?', 'My customer is asking where the parcel is.']
      : ['We’re checking this now.', 'Shipped, the tracking is updated.', 'Delayed at the supplier, we’ll update you soon.'];
    root.innerHTML = `<div class="chat" aria-live="polite"><div class="chat-empty">Loading messages…</div></div>
      <div class="quick">${quick.map(q => `<button type="button" data-q>${esc(q)}</button>`).join('')}</div>
      <form class="composer"><textarea name="body" rows="1" maxlength="2000" placeholder="${role === 'client' ? 'Write a message to Direct Line…' : 'Write a reply to the client…'}" aria-label="Message"></textarea><button class="btn btn-primary" type="submit">Send</button></form>
      <p class="form-msg" data-chat-msg></p>`;
    const list = root.querySelector('.chat'), form = root.querySelector('form'), ta = form.elements.namedItem('body'), msg = root.querySelector('[data-chat-msg]');
    if(readOnly){ta.readOnly=true;form.querySelector('button').disabled=true;root.querySelectorAll('[data-q]').forEach(b=>b.disabled=true);msg.textContent='Preview is read only. Sign in as the client to send messages.';}
    let count = -1;
    const render = msgs => {
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      list.innerHTML = msgs.length ? msgs.map(m => `<div class="bubble ${m.author === role ? 'mine' : 'theirs'}"><span>${esc(m.body)}</span><small>${m.author === 'admin' ? 'Direct Line' : role === 'admin' ? 'Client' : 'You'} · ${esc(when(m.createdAt))}</small></div>`).join('')
        : `<div class="chat-empty">${role === 'client' ? 'No messages yet. Ask us anything about this order and we’ll reply here.' : 'No messages on this order yet.'}</div>`;
      if (atBottom || msgs.length !== count) list.scrollTop = list.scrollHeight;
      count = msgs.length;
    };
    let alive = true, sending = false, generation = 0;
    const load = async () => {
      if(sending)return;const version=generation;
      try { const data = await api(`/orders/${orderId}/messages`); if (!alive || version!==generation) return; render(data.messages); onLoad && onLoad(data); }
      catch (e) { if (alive) list.innerHTML = `<div class="chat-empty neg">${esc(e.message)}</div>`; }
    };
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight + 2) + 'px'; };
    ta.addEventListener('input', grow);
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    root.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { ta.value = b.textContent; grow(); ta.focus(); }));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if(sending || readOnly)return;
      const body = ta.value.trim();
      if (!body) { msg.textContent = 'Please write a message.'; msg.className = 'form-msg err'; ta.focus(); return; }
      const btn = form.querySelector('button'); sending=true;generation++;btn.disabled = true;ta.readOnly=true; msg.textContent = '';
      try {
        const data = await api(`/orders/${orderId}/messages`, { method: 'POST', body: { body } });
        ta.value = ''; grow(); render(data.messages); list.scrollTop = list.scrollHeight;
        msg.textContent = 'Sent.'; msg.className = 'form-msg ok'; setTimeout(() => { if (msg.textContent === 'Sent.') msg.textContent = ''; }, 2500);
        onLoad && onLoad(data); onSent && onSent(data);
      } catch (ex) { msg.textContent = ex.message; msg.className = 'form-msg err'; }
      finally { sending=false;btn.disabled = false;ta.readOnly=readOnly; }
    });
    const timer = setInterval(() => { if (!document.hidden && !window.DL?.idle?.()) load(); }, 15000);
    load();
    return { reload: load, focus: () => ta.focus(), destroy() { alive = false; clearInterval(timer); } };
  }

  // Keep existing structured data when the combined text is unchanged.
  const addressKeys = ['address1','address2','city','region','postalCode','buyerPhone'];
  const addressText = order => addressKeys.map(k=>String(order?.[k]||'')).filter(Boolean).join('\n');
  function addressFields(value,order){
    if(order && value===addressText(order))return Object.fromEntries(addressKeys.map(k=>[k,order[k]||'']));
    return {address1:value,address2:'',city:'',region:'',postalCode:'',buyerPhone:''};
  }
  window.DLOrderUI = { CLAIM_LABEL, claimFiles, addressText, addressFields, STEPS, LABEL, pill, isLate, revTag, delayTag, delayNote, cancelDeclinedNote, notShippedYet, tracker, getDrawer, chat, svg, when, day, activity, syncConversation };
})();
