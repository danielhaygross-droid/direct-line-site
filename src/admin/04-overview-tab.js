  // ---------- overview tab: what needs doing for clients today ----------
  // "Needs your attention": the jobs waiting, most urgent first. key = the job, so a card's button never repeats one
  // (cardActions in 02-card-window.js). Money owed is not a row here: it is the "Not paid yet" card (Erwin, 5 Nov 2026).
  function todoRows() {
    const os = S.orders, cl = S.ov.clients, n = (list, w) => `${w}${list.length === 1 ? '' : 's'}`;
    const cxReq = os.filter(o => o.status === 'cancellation_requested' && !o.archived), pending = os.filter(o => o.status === 'pending'), follow = os.filter(o => o.unreadMessages > 0);
    const noTrack = os.filter(o => o.status === 'processing' && !o.trackingNumber), noCost = os.filter(needsCost), revs = os.filter(o => ['open', 'offered'].includes(o.revision?.status)), revProducts = (S.products || []).filter(p => ['open', 'offered'].includes(p.revision?.status));
    const trialSoon = cl.filter(c => c.subscription?.status === 'trial' && c.subscription.trialDaysLeft !== null && c.subscription.trialDaysLeft >= 0 && c.subscription.trialDaysLeft <= 7);
    const rcs = typeof rcWaiting === 'function' ? rcWaiting() : [];
    const leads = Array(Number(S.ov.newLeads || 0)).fill(0);
    const subDue = cl.filter(c => (c.subscription?.status === 'trial' && c.subscription.trialEnded) || c.subscription?.status === 'overdue');
    return [
      [leads, `${n(leads, 'website message')} to answer`, 'data-leads-scroll', 'var(--gold)', 'job:leads'],
      [cxReq, `${n(cxReq, 'order')} with a cancel request`, 'data-go-filter="cancellation_requested"', 'var(--red)', 'job:cancelreq'],
      [pending, `${n(pending, 'order')} waiting to be processed`, 'data-go-filter="pending"', 'var(--orange)', 'job:pending'],
      [follow, `${n(follow, 'order')} with unread client messages`, 'data-go-filter="followups"', 'var(--red)', 'job:followups'],
      [revs, `${n(revs, 'order')} with a cost revision request`, 'data-go-filter="revision"', 'var(--orange)', 'job:revision'],
      [revProducts, `${n(revProducts, 'product')} with a cost revision request`, 'data-go-tab="products"', 'var(--orange)', 'job:product-revision'],
      [noCost, `${n(noCost, 'order')} still need product + shipping cost`, 'data-go-filter="needscost"', 'var(--gold)', 'job:needscost'],
      [noTrack, `${n(noTrack, 'order')} in processing without tracking`, 'data-go-filter="processing"', 'var(--blue)', 'job:notrack'],
      [rcs, `${n(rcs, 'receipt')} from the supplier to check and send`, 'data-go-tab="clients"', 'var(--violet)', 'job:receipts'],
      [trialSoon, `${n(trialSoon, 'client')} with the free month ending in the next 7 days`, 'data-go-tab="clients"', 'var(--gold)', 'job:plans'],
      [subDue, `${n(subDue, 'client')} with the free month over or the subscription overdue`, 'data-go-tab="clients"', 'var(--red)', 'job:plans'],
    ].filter(x => x[0].length > 0).map(([list, text, attrs, tone, key]) => ({ n: list.length, text, attrs, tone, key }));
  }
  // ---------- overview tab: what needs doing for clients today ----------
  // Only what no other section shows (Erwin, 5 Nov 2026): the cards, the jobs and money by month. The client list and the
  // cancelled orders are in Clients & payments (and the cards' windows); the latest orders are Client orders and the bell.
  function renderOverview() {
    const box = $('[data-overview]'); if (!box) return;
    const todo = todoRows();
    // UX pass (18 Nov 2026): "Needs your attention" sits above the summary cards, so the work comes first.
    renderOverviewAttn(todo);
    box.innerHTML = `
      <section class="card card-pad" data-leads hidden></section>
      <section class="card card-pad mc" data-money-chart></section>
      <section class="card card-pad" data-ledger-overview><p class="muted" style="margin:0">Loading…</p></section>`;
    loadLedgerOverview();
    loadLeads();
    // Three lines (Erwin, 5 Nov 2026): no "Unpaid orders" (the Not paid yet card explains it), no cancellation fees or refunds
    // (they are in Cancelled orders, all clients, in Clients & payments).
    // Our earnings = client fees + the supplier share on every order that isn't cancelled (16 Nov 2026; before: paid orders
    // only), the same rule as the Our earnings card (kpiFacts); per month by order date.
    const M = window.DLClientStoreMath, PO = window.DLPayOrders, rateC = Math.round(Number(S.ov.settings?.supplier_bonus_per_order ?? 1) * 100), sup = {};
    for (const o of S.orders) if (!o.archived && o.status !== 'cancelled') { const k = M.dateKey(o).slice(0, 7); sup[k] = (sup[k] || 0) + rateC; }
    // Billed includes cancellation fees (17 Nov 2026, Erwin: same as Billed in the Clients table).
    const months = (S.ov.months || []).map(m => ({ ...m, billed: Math.round(Number(m.billed || 0) * 100 + Number(m.fees || 0) * 100) / 100, earned: Math.round(Number(m.earned || 0) * 100 + (sup[m.month] || 0)) / 100 }));
    window.DLMoneyChart.mount($('[data-money-chart]'), { title: 'Money by month, all clients', key: 'dl-admin-money', months, money, series: [
      { key: 'billed', label: 'Billed', tone: 'var(--mc-gold)', note: 'What clients were billed: their orders (cancelled orders not counted) plus cancellation fees' },
      { key: 'paid', label: 'Paid', tone: 'var(--mc-teal)', note: 'Payments received from clients' },
      { key: 'earned', label: 'Our earnings', tone: 'var(--mc-blue)', note: 'Client fees on those orders, plus the supplier share on every order that isn’t cancelled' }] });
  }
  // Website messages (11 Dec 2026): what visitors sent with the contact form on direct-line-supply.com. New ones first;
  // "Mark answered" after replying by WhatsApp or email. The card hides until the first message ever arrives.
  async function loadLeads() {
    const box = $('[data-leads]'); if (!box) return;
    let d; try { d = await api('/admin/leads'); } catch (ex) { return; }
    if (!box.isConnected) return;
    S.leads = d.leads || [];
    renderLeads();
  }
  function renderLeads() {
    const box = $('[data-leads]'); if (!box) return;
    const list = S.leads || [];
    box.hidden = !list.length;
    const fresh = list.filter(l => !l.handledAt), shown = [...fresh, ...list.filter(l => l.handledAt).slice(0, 5)];
    const when = s => new Date(s * 1000).toLocaleString(window.DLi18n?.lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    // One-click reply (11 Dec 2026): WhatsApp or email with a greeting already written in the visitor's language.
    const greet = l => l.lang === 'en' ? `Hi ${l.name}, this is Direct Line. Thanks for your message on our website.` : `היי ${l.name}, כאן Direct Line. תודה על ההודעה שהשארת באתר.`;
    const isPhone = c => /^[+\d][\d\s()-]{6,}$/.test(c);
    const reply = l => isPhone(l.contact) ? `<a class="btn btn-sm" href="https://wa.me/${esc(l.contact.replace(/\D/g, ''))}?text=${encodeURIComponent(greet(l))}" target="_blank" rel="noopener">Reply on WhatsApp</a>`
      : /@/.test(l.contact) ? `<a class="btn btn-sm" href="mailto:${esc(l.contact)}?subject=${encodeURIComponent('Direct Line')}&body=${encodeURIComponent(greet(l))}">Reply by email</a>` : '';
    const link = c => /^[+\d][\d\s()-]{6,}$/.test(c) ? `<a href="https://wa.me/${esc(c.replace(/\D/g, ''))}" target="_blank" rel="noopener" dir="ltr" data-no-i18n>${esc(c)}</a>` : /@/.test(c) ? `<a href="mailto:${esc(c)}" dir="ltr" data-no-i18n>${esc(c)}</a>` : `<span dir="ltr" data-no-i18n>${esc(c)}</span>`;
    box.innerHTML = `<h3 class="sec-title">Website messages</h3><p class="muted lead-sub">${fresh.length ? `<span>${fresh.length === 1 ? '1 new message' : fresh.length + ' new messages'}</span> ·` : '<span>No new messages.</span>'} <span>From the contact form on direct-line-supply.com.</span></p>
      <div class="lead-list">${shown.map(l => `<article class="lead${l.handledAt ? ' done' : ''}" data-lead="${l.id}"><div class="lead-top"><b dir="auto" data-no-i18n>${esc(l.name)}</b>${link(l.contact)}<span class="dim lead-when" data-no-i18n>${when(l.at)} · ${l.lang === 'en' ? 'EN' : 'HE'}</span></div>
        ${l.store ? `<p class="lead-store" dir="auto" data-no-i18n>${esc(l.store)}</p>` : ''}${l.message ? `<p class="lead-msg" dir="auto" data-no-i18n>${esc(l.message)}</p>` : ''}
        <div class="lead-act">${l.handledAt ? `<span class="dim"><span>Answered</span> <span data-no-i18n>· ${esc(l.handledBy)}</span></span><button type="button" class="btn btn-sm btn-ghost" data-lead-mark="${l.id}" data-handled="0">Mark as new</button>` : `${reply(l)}<button type="button" class="btn btn-sm btn-ghost" data-lead-mark="${l.id}" data-handled="1">Mark answered</button>`}</div></article>`).join('')}</div>`;
  }
  // "Needs your attention" alone, so marking a website message answered updates it without redrawing the charts.
  function renderOverviewAttn(todo = todoRows()) {
    const attn = $('[data-attn-slot]'); if (attn) attn.innerHTML = `<section class="card card-pad"><h3 class="sec-title">Needs your attention</h3>${todo.length ? `<div class="todo-list">${todo.map(({ n, text, attrs, tone }) => `<button type="button" class="todo" ${attrs} style="--tone:${tone}"><b>${n}</b><span>${esc(text)}</span>${UI.svg(P.chev)}</button>`).join('')}</div>` : '<p class="muted" style="margin:0">All caught up. Nothing is waiting for you.</p>'}</section>`;
  }
  // The one ledger on the Overview (9 Dec 2026, server/ledger.mjs): our profit by month (admins only), what the supplier owes
  // us vs what it paid (with its latest payments and the months each paid), and all clients' billed / paid / still owed.
  async function loadLedgerOverview() {
    const box = $('[data-ledger-overview]'); if (!box) return;
    let d; try { d = await api('/admin/ledger'); } catch (ex) { box.innerHTML = `<p class="note" style="margin:0">${esc(ex.message)}</p>`; return; }
    if (!box.isConnected) return;
    const L = d.supplier, monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString(window.DLi18n?.lang === 'he' ? 'he-IL' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
    const P = d.profit.reduce((a, m) => ({ fees: a.fees + m.fees, share: a.share + m.share, subs: a.subs + m.subscriptions, costs: a.costs + m.transferCosts, profit: a.profit + m.profit }), { fees: 0, share: 0, subs: 0, costs: 0, profit: 0 });
    box.outerHTML = `<section class="card card-pad" data-ledger-overview data-ledger-profit><h3 class="sec-title">Our profit</h3>
        <p class="lg-sum" data-profit-sum><b data-no-i18n>${money(P.profit)}</b> <span>all time</span> = <span data-no-i18n>${money(P.fees)}</span> <span>client fees</span> + <span data-no-i18n>${money(P.share)}</span> <span>supplier share</span> + <span data-no-i18n>${money(P.subs)}</span> <span>subscriptions</span></p>
        <div class="mc" data-profit-chart></div></section>
      <section class="card card-pad" data-ledger-supplier><h3 class="sec-title">The supplier and us</h3>
        <div class="lg-tiles"><div><small>Owed to us, all months</small><b data-no-i18n>${money(L.all.total)}</b></div><div><small>Paid by the supplier</small><b data-no-i18n>${money(L.paidIn)}</b></div><div><small>${L.paidAhead > 0.004 ? 'Paid ahead' : 'Still to send'}</small><b data-no-i18n class="${L.paidAhead > 0.004 ? 'mint' : L.all.toSend > 0.004 ? 'red' : ''}">${money(L.paidAhead > 0.004 ? L.paidAhead : L.all.toSend)}</b></div></div>
        <div class="mc" data-supplier-chart></div>
        <h4 class="lg-h">Latest payments from the supplier</h4>${window.DLLedgerUI.paymentsHTML(L.payments.slice(0, 3), { money, day: fmtDay, month: monthName })}
        ${L.payments.length > 3 ? `<button type="button" class="btn btn-sm" data-go-tab="settings">All ${L.payments.length} payments</button>` : ''}</section>
      <section class="card card-pad mc" data-clients-ledger-chart></section>`;
    window.DLLedgerUI.profitChart($('[data-profit-chart]'), d.profit, { money, key: 'dl-admin-ledger-profit' });
    window.DLLedgerUI.supplierChart($('[data-supplier-chart]'), L.months, { money, key: 'dl-admin-ledger-supplier-ov' });
    window.DLLedgerUI.clientChart($('[data-clients-ledger-chart]'), d.clients, { money, key: 'dl-admin-ledger-clients', title: 'All clients: billed, paid and still owed' });
  }

