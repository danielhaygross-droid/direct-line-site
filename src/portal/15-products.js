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



