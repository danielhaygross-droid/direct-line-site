/* Smart shipping calculator, shared by the admin dashboard (Calculator) and the supplier portal (Calculator).
   window.DLShip.quote(cfg, input)  pure math (rates + options come from the server: /shipping)
   window.DLShip.mount(el, cfg)     the whole calculator: link/photo/weight, country, one price; the rest is closed under More details and Past prices.
   cfg: { role: 'admin' | 'supplier', t(text), money(n), base ('/admin/shipping' or '/supplier/shipping'), call(path, {method, body}),
          data (server catalog), onData(catalog), state (kept between redraws), storageKey, fee() (admin: our fee), lang() }.
   The supplier catalog never has our fee; the admin-only blocks below only render for role 'admin'. */
(function () {
  'use strict';
  const round2 = v => Math.round(v * 100) / 100, round3 = v => Math.round(v * 1000) / 1000;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const KINDS = ['general', 'battery', 'cosmetic'], MATERIALS = ['light', 'medium', 'heavy'], PACKINGS = ['rigid', 'soft', 'vacuum'];
  const MATERIAL_LABEL = { light: 'Light / soft (foam, fabric, plush, paper)', medium: 'Medium (plastic, wood, mixed)', heavy: 'Heavy (metal, glass, ceramic, liquids)' };
  const PACKING_LABEL = { rigid: 'Rigid box (keeps its size)', soft: 'Soft, squeezed into a bag', vacuum: 'Soft, vacuum-packed' };
  const defaultPacking = m => (m === 'light' ? 'soft' : 'rigid');
  const fraction = f => (f === 0.5 ? '½' : f === 0.25 ? '¼' : f === 0.75 ? '¾' : Math.round(f * 100) + '%');
  const FX_NAMES = [['CNY', 'Chinese yuan (CNY)'], ['PHP', 'Philippine peso (PHP)'], ['ILS', 'Israeli shekel (ILS)'], ['EUR', 'Euro (EUR)'], ['GBP', 'British pound (GBP)'], ['CAD', 'Canadian dollar (CAD)'], ['AUD', 'Australian dollar (AUD)'], ['JPY', 'Japanese yen (JPY)'], ['HKD', 'Hong Kong dollar (HKD)'], ['SGD', 'Singapore dollar (SGD)']];
  const SMALL_CM = 40; // every side under this: charged by weight only (Ye, 6 Dec 2026)
  const MIN_KG = 0.05; // typed by hand under this: no price. One press of the arrow in the empty box is 0.01 (25 Dec 2026). The message in needKg names it too
  const KIND_LABEL = { general: 'General goods', battery: 'Battery / sensitive', cosmetic: 'Cosmetics / liquids / food' };

  // ---------- math ----------
  function quote(cfg, i) {
    const rate = cfg.rates[i.country], perKg = rate && rate[i.category], o = cfg.options || {};
    // Taobao / AliExpress listings often give only the weight or only the size: estimate from what is there.
    const actual = Number(i.weightKg) || 0;
    if (!perKg) return null;
    if (actual > 1000 || [i.lengthCm, i.widthCm, i.heightCm].some(d => Number(d) > 500)) return null; // over 1000 kg or a side over 500 cm: a typo
    const divisor = Number(o.divisorEffective) || 6000, dims = [i.lengthCm, i.widthCm, i.heightCm].map(Number);
    const vol = dims.every(d => d > 0) ? dims[0] * dims[1] * dims[2] : 0;
    // Material -> weight when the weight is empty (volume x density); packing -> how much of the product size the parcel really takes.
    const material = MATERIALS.includes(i.material) ? i.material : '', packing = PACKINGS.includes(i.packing) ? i.packing : (material === 'light' ? 'soft' : 'rigid');
    const factor = packing === 'soft' ? (o.packSoft ?? 0.5) : packing === 'vacuum' ? (o.packVacuum ?? 0.25) : 1, sizeOn = o.sizeBased !== false;
    const density = { light: o.densityLight ?? 0.05, medium: o.densityMedium ?? 0.2, heavy: o.densityHeavy ?? 0.6 }[material];
    const estWeight = !(actual > 0) && vol > 0 && density ? Math.max(0.01, round2(vol * density / 1000)) : 0;
    // Small parcel (Ye, 6 Dec 2026: "For products with the longest side measuring less than 40 cm, you usually only need to
    // enter the weight"): when every side is under 40 cm and the real weight is typed in, the size is not charged.
    const weight = actual > 0 ? actual : estWeight, small = vol > 0 && Math.max(...dims) < SMALL_CM && actual > 0;
    const volumetric = vol > 0 && sizeOn ? vol * factor / divisor : 0, charged = small ? 0 : volumetric;
    if (!(weight > 0) && !(volumetric > 0)) return null;
    const basis = actual > 0 ? (vol > 0 ? 'both' : 'weight') : estWeight > 0 ? 'estimate' : 'size';
    const chargeable = Math.max(weight, charged), freight = round2(perKg * chargeable);
    const registration = o.registration ?? 4, euTax = rate.eu ? (o.euTax ?? 4) : 0, raw = round2(freight + registration + euTax);
    const total = o.rounding === 'up1' ? Math.ceil(raw - 1e-9) : o.rounding === 'up50' ? Math.ceil(raw * 2 - 1e-9) / 2 : raw;
    return { total: round2(total), rounded: round2(total - raw), estimated: !!rate.est, peak: rate.peak || 0, perKg, actual, volumetric: round3(volumetric), chargeable: round3(chargeable),
      usedVolumetric: charged > weight, freight, registration, euTax, divisor, dims, basis,
      weight: round3(weight), estLow: round2(estWeight * 0.75), estHigh: round2(estWeight * 1.25), material, packing, factor, sizeOn, small,
      maxCm3: basis === 'weight' && !(vol > 0) ? Math.floor(actual * divisor) : 0, cube: basis === 'weight' && !(vol > 0) ? Math.floor(Math.cbrt(actual * divisor)) : 0 };
  }
  // How much smaller the box must be to be charged the real weight (L x W x H <= weight x divisor). Null when the real weight is already charged.
  function shrink(q) {
    if (!q || !q.usedVolumetric || q.basis !== 'both') return null;
    const [l, w, h] = q.dims, room = q.actual * q.divisor / (q.factor || 1), one = (x, others) => { const n = Math.floor(room / others * 10) / 10; return { from: x, to: n, by: round2(x - n) }; };
    return { height: one(h, l * w), length: one(l, w * h), width: one(w, l * h) };
  }
  const loc = (l) => (l === 'zh' ? 'zh-CN' : l === 'he' ? 'he-IL' : 'en-GB');
  const dayText = (iso, lang) => { try { return new Date(iso + 'T12:00:00Z').toLocaleDateString(loc(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return iso; } };
  const hidden = (cfg, c) => (cfg.data.options.hidden || []).includes(c);
  const sortedCodes = rates => { const g = c => (rates[c].custom ? 2 : rates[c].est ? 1 : 0); return Object.keys(rates).map((c, i) => [c, i]).sort((a, b) => g(a[0]) - g(b[0]) || a[1] - b[1]).map(x => x[0]); };
  const nameOf = (rates, c) => (rates[c] && rates[c].name) || c;

  function mount(el, cfg) {
    const T = cfg.t || (s => s), M = cfg.money, admin = cfg.role === 'admin', st = cfg.state || (cfg.state = {});
    const lang = () => (cfg.lang ? cfg.lang() : 'en');
    const rates = () => cfg.data.rates, opts = () => cfg.data.options;
    const label = c => nameOf(rates(), c) + (rates()[c].custom ? ' (custom)' : rates()[c].est ? ' (estimate)' : '');
    const short = c => (c === 'general' ? 'General goods' : c === 'battery' ? 'Battery / sensitive' : 'Cosmetics / liquids / food');
    let history = [];
    const hkey = cfg.storageKey || 'dl_calc_history';
    try { history = JSON.parse(localStorage.getItem(hkey) || '[]').filter(h => h && h.country && (h.weight || h.l)).slice(0, 10); } catch (e) { history = []; }
    const saveHistory = () => { try { localStorage.setItem(hkey, JSON.stringify(history.slice(0, 10))); } catch (e) { /* private mode */ } };

    const input = () => { const f = el.querySelector('[data-calc]'); return { country: f.country.value, category: f.category.value, weightKg: st.light ? '' : f.weight.value, lengthCm: f.l.value, widthCm: f.w.value, heightCm: f.h.value, material: f.material.value, packing: f.packing.value }; };
    const remember = () => { const f = el.querySelector('[data-calc]'); Object.assign(st, { country: f.country.value, category: f.category.value, weight: f.weight.value, l: f.l.value, w: f.w.value, h: f.h.value, material: f.material.value, packing: f.packing.value, price: f.price ? f.price.value : '' }); };
    const feeNow = () => { if (!admin) return null; const v = cfg.fee ? cfg.fee() : null; return Number.isFinite(v) ? v : 0; };

    const what = p => (Number(p.weight) > 0 ? `${p.weight} kg` : `${p.l}×${p.w}×${p.h} cm`);
    function chips() {
      const L = cfg.data.presets || [];
      const pre = L.map(p => `<span class="sc-chipbox"><button type="button" class="sc-chip" data-sc-preset="${esc(p.id)}"><b data-no-i18n>${esc(p.name)}</b><small data-no-i18n>${esc(p.country)} · ${esc(what(p))}</small></button><button type="button" class="sc-x" data-sc-preset-del="${esc(p.id)}" aria-label="${esc(T('Remove preset'))}">×</button></span>`).join('');
      const his = history.map((h, i) => `<button type="button" class="sc-chip" data-sc-hist="${i}" title="${esc(T(short(h.category)))}"><b data-no-i18n>${esc(h.country)} · ${esc(what(h))}</b><small data-no-i18n>${esc(M(h.total))}</small></button>`).join('');
      return `<div class="sc-sec"><h4>${T('Saved presets')}</h4><div class="sc-chips">${pre || `<span class="sc-empty">${T('No presets yet. Fill the calculator and press Save as preset.')}</span>`}</div></div>
        <div class="sc-sec"><h4>${T('Last quotes')}</h4><div class="sc-chips">${his || `<span class="sc-empty">${T('Your last 10 quotes show here.')}</span>`}</div></div>`;
    }

    function html() {
      const R = rates(), codes = sortedCodes(R).filter(c => !hidden(cfg, c) || c === st.country);
      if (!R[st.country] || (hidden(cfg, st.country) && !codes.includes(st.country))) st.country = codes.includes('US') ? 'US' : codes[0];
      const addable = cfg.data.addable || [];
      const cat = k => `<option value="${k}"${(st.category || 'general') === k ? ' selected' : ''}>${esc(T(KIND_LABEL[k]))}</option>`;
      const rate = (k, t) => `<label class="field"><span>${T(t)} (${T('$ per kg')})</span><input name="${k}" type="number" min="0" max="200" step="0.01" inputmode="decimal"></label>`;
      const customs = Object.keys(R).filter(c => R[c].custom);
      const mat = `<option value=""${!st.material ? ' selected' : ''}>${esc(T('Not sure'))}</option>` + MATERIALS.map(k => `<option value="${k}"${st.material === k ? ' selected' : ''}>${esc(T(MATERIAL_LABEL[k]))}</option>`).join('');
      const pk = st.packing || defaultPacking(st.material), pack = PACKINGS.map(k => `<option value="${k}"${pk === k ? ' selected' : ''}>${esc(T(PACKING_LABEL[k]))}</option>`).join('');
      return `<div class="sc${admin ? '' : ' sc-sup'}">
        ${admin && cfg.data.unseen ? `<div class="sc-notice" role="status"><b>${T('The supplier changed the calculator')}</b><ul>${(cfg.data.log || []).filter(e => e.role === 'supplier').slice(0, cfg.data.unseen).map(e => `<li data-no-i18n>${esc(e.text)} · ${esc(e.by)} · ${esc(new Date(e.at * 1000).toLocaleDateString(loc(lang()), { day: 'numeric', month: 'short' }))}</li>`).join('')}</ul><button type="button" class="btn btn-sm" data-sc-ack>${T('Got it')}</button></div>` : ''}
        <form class="sc-main" data-calc onsubmit="return false">
          <div class="sc-steps">
            <section class="sc-step" data-sc-readbox>
              <h4><i aria-hidden="true">1</i><span>${T('What is the product?')}</span></h4>
              <div class="sc-readrow"><input type="url" name="rurl" data-sc-rurl inputmode="url" autocomplete="off" maxlength="4000" placeholder="${esc(T('Paste a product link'))}" aria-label="${esc(T('Product link'))}"><button type="button" class="btn btn-primary" data-sc-read>${T('Get price')}</button></div>
              ${cfg.data.photo ? `<label class="sc-drop" data-sc-drop><input type="file" accept="image/*" data-sc-photo class="sc-file"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg><span><b>${T('Or add a photo')}</b><small>${T('Drag it here, paste it with Ctrl+V, or click to choose one.')}</small></span></label>` : ''}
              <button type="button" class="sc-linkbtn" data-sc-rtoggle aria-expanded="false">${T('Link not working? Paste the page text')}</button>
              <div class="sc-rtext" data-sc-rtext hidden><textarea name="rtext" rows="5" maxlength="30000" data-sc-rtextarea placeholder="${esc(T('Paste the product page text here: title, price, size, weight, packaging'))}" aria-label="${esc(T('Listing text'))}"></textarea><button type="button" class="btn btn-primary" data-sc-readtext>${T('Read the text')}</button></div>
              <p class="form-msg" data-sc-rmsg role="status"></p>
              <div class="sc-matches" data-sc-matches></div>
              <p class="sc-or">${T('No link? Type the weight')}</p>
              <div class="sc-type">
                <label class="field"><span>${T('Packed weight (kg)')}</span><input name="weight" type="number" min="0" max="1000" step="0.01" inputmode="decimal" placeholder="${esc(T('e.g. 0.25'))}" value="${esc(st.weight || '')}"></label>
                <label class="field"><span>${T('Product price ($)')}</span><input name="price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="${esc(T('e.g. 10'))}" value="${esc(st.price || '')}"></label>
              </div>
            </section>
            <section class="sc-step">
              <h4><i aria-hidden="true">2</i><span>${T('Where is it going?')}</span></h4>
              <div class="field"><select name="country" aria-label="${esc(T('Destination'))}">${codes.map(c => `<option value="${c}"${c === st.country ? ' selected' : ''}>${esc(T(label(c)))}</option>`).join('')}</select></div>
            </section>
          </div>
          <div class="sc-price">
            <div class="calc-out" data-calc-out aria-live="polite"></div>
            <div class="sc-check" data-sc-check hidden></div>
            <div class="sc-vars" data-sc-vars></div>
          </div>
          <details class="sc-fold" data-sc-more${st.more ? ' open' : ''}><summary><b>${T('More details')}</b><small>${T('Box size, type of product and how the price is made')}</small></summary>
            <div class="sc-foldin">
            <div class="form-grid">
              <label class="field"><span>${T('Product type')}</span><select name="category">${KINDS.map(cat).join('')}</select></label>
              <div class="field"><span>${T('Size L × W × H (cm)')}</span><div class="dims"><input name="l" type="number" min="0" max="500" placeholder="${esc(T('Length'))}" aria-label="${esc(T('Length'))}" value="${esc(st.l || '')}"><input name="w" type="number" min="0" max="500" placeholder="${esc(T('Width'))}" aria-label="${esc(T('Width'))}" value="${esc(st.w || '')}"><input name="h" type="number" min="0" max="500" placeholder="${esc(T('Height'))}" aria-label="${esc(T('Height'))}" value="${esc(st.h || '')}"></div></div>
              <label class="field"><span>${T('What is it made of?')} <small>${T('estimates the weight when it is empty')}</small></span><select name="material">${mat}</select></label>
              <label class="field"><span>${T('How is it packed?')}</span><select name="packing">${pack}</select></label>
            </div>
            <div class="sc-size" data-sc-how></div>
            <div class="sc-size" data-sc-size hidden></div>
            <div data-sc-rsrc></div>
            <div class="sc-actions"><button type="button" class="btn btn-sm" data-sc-compare aria-expanded="false">${T('Compare all countries')}</button><button type="button" class="btn btn-sm" data-dest-open>${T('+ Add destination')}</button><button type="button" class="btn btn-sm sc-gear" data-sc-options aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg><span>${T('Rates and fees')}</span></button></div>
            <div class="sc-compare" data-sc-comparebox hidden></div>
            ${admin ? `<details class="sc-order"><summary>${T('Check an existing order (optional)')}</summary><label class="field"><span>${T('Order number')} <small>${T('only for an order already placed: fills the country, weight and type, and checks the shipping billed')}</small></span><span class="sc-orderrow"><input name="order" data-sc-order type="text" inputmode="text" autocomplete="off" placeholder="${esc(T('e.g. 1042'))}" maxlength="60"><button type="button" class="btn" data-sc-fill>${T('Fill from order')}</button></span></label><p class="form-msg" data-sc-ordermsg role="status"></p></details>` : ''}
            ${customs.length ? `<div class="dest-list"><h4>${T('Custom destinations')}</h4>${customs.map(c => `<div class="dest-row"><span>${esc(T(nameOf(R, c)))} (${c})</span><small dir="ltr">${M(R[c].general)} / ${M(R[c].battery)} / ${M(R[c].cosmetic)} ${T('per kg')}</small>${R[c].eu ? `<small>${T('EU tax')}</small>` : ''}${admin ? `<button type="button" class="btn btn-sm" data-dest-remove="${c}">${T('Remove')}</button>` : ''}</div>`).join('')}</div>` : ''}
            ${admin && (cfg.data.log || []).length ? `<details class="sc-log"><summary>${T('Change log')}</summary><ul>${cfg.data.log.map(e => `<li data-no-i18n>${esc(e.text)} · ${esc(e.by)} (${esc(e.role)}) · ${esc(new Date(e.at * 1000).toLocaleString(loc(lang()), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</li>`).join('')}</ul></details>` : ''}
            </div>
          </details>
        </form>
        <form class="form-grid dest-form" data-dest-form hidden novalidate>
          <label class="field"><span>${T('Country')}</span><select name="country">${addable.map(([c, n]) => `<option value="${c}">${esc(T(n))}</option>`).join('')}</select></label>
          ${rate('general', 'General goods')}${rate('battery', 'Battery / sensitive')}${rate('cosmetic', 'Cosmetics / liquids / food')}
          <label class="check-row"><input type="checkbox" name="eu"><span>${T('EU tax (adds $4.00 per parcel)')}</span></label>
          <div class="full set-actions"><button class="btn btn-primary" type="submit">${T('Save destination')}</button><button class="btn" type="button" data-dest-cancel>${T('Cancel')}</button><p class="form-msg" data-dest-msg></p></div>
          <p class="note full">${T('Type the real rate per kg. The Q4 +$1 is not added to custom destinations.')}</p>
        </form>
        <details class="sc-fold" data-sc-past${st.past ? ' open' : ''}><summary><b>${T('Past prices')}</b><small>${T('Prices made before, and your saved presets')}</small></summary>
          <div class="sc-foldin">
          <div data-sc-chips>${chips()}</div>
          <div class="sc-actions"><button type="button" class="btn btn-sm" data-sc-save>${T('Save as preset')}</button></div>
          <form class="sc-presetform" data-sc-presetform hidden novalidate><input name="pname" maxlength="40" placeholder="${esc(T('Preset name, e.g. Lighter 0.1 kg battery'))}" aria-label="${esc(T('Preset name'))}"><button class="btn btn-primary btn-sm" type="submit">${T('Save')}</button><button class="btn btn-sm" type="button" data-sc-save-cancel>${T('Cancel')}</button><p class="form-msg" data-sc-presetmsg></p></form>
          <div class="sc-sec sc-shared" data-sc-shared>${sharedHtml()}</div>
          </div>
        </details>
      </div>`;
    }

    // ----- result -----
    const peakNote = q => {
      if (!q.peak) return '';
      const o = opts(), jan = o.peakUntil === '2027-01-01';
      return `${jan ? `${T('Includes the Q4 peak rate')} (+${M(q.peak)}/${T('kg')} ${T('until 1 January')}).` : T('Includes the peak rate') + ` (+${M(q.peak)}/${T('kg')} ${T('until')} ${dayText(o.peakUntil, lang())}).`}`;
    };
    const row = (a, b, cls = '') => `<div class="sc-row ${cls}"><span>${T(a)}</span><b dir="ltr">${b}</b></div>`;
    // The big number (Erwin, 23 Dec 2026): what the client pays for admins, product + shipping for the supplier (who never gets our fee).
    const bigPrice = cost => round2(cost + (feeNow() || 0));
    const priceNow = () => { const v = el.querySelector('[data-calc]').price.value.trim(); return v !== '' && Number(v) >= 0 ? Number(v) : null; };
    const FROM = { 1688: 'from 1688', listing: 'from listing', est: 'estimated' };
    // Erwin, 24 Dec 2026: no price without the weight and the packing. A listed weight whose packing could not be estimated gives none until it is read again or typed.
    const noPack = (from = st.weightFrom) => !!(from && st.read?.fields.pack?.failed);
    const needKg = () => T(st.light ? 'The packed weight must be at least 0.05 kg.' : 'Type the packed weight to see the price.');
    function result() {
      const out = el.querySelector('[data-calc-out]'), f = el.querySelector('[data-calc]'), q = noPack() ? null : quote(cfg.data, input()), typed = priceNow(), price = q && !q.actual ? null : typed; // from the size alone: the shipping only
      st.last = q;
      variants(); how(q, price); check(q); size(q);
      const v = st.read && st.variant != null ? st.read.fields.variants[st.variant] : null, title = st.read ? [st.read.fields.title, v && v.name].filter(Boolean).join(' · ') : '';
      const vname = title ? `<span class="sc-vname" dir="auto" data-no-i18n>${esc(title)}</span>` : '';
      if (!q) { out.innerHTML = `${vname}<small>${T('Price')}</small><strong>—</strong><div class="bd">${typed != null || noPack() || st.light ? needKg() : T('Paste a link, or type the weight, to see the price.')}</div>`; return; }
      const cost = price != null ? round2(price + q.total) : null, fee = feeNow(), part = (a, n) => `<span><span>${T(a)}</span> <bdi>${M(n)}</bdi></span>`;
      const weight = q.basis === 'size' ? `<b>${T('Estimate from the size only (weight unknown).')}</b>`
        : q.basis === 'estimate' ? `<b>${T('Weight estimated from the size and material:')}</b> ${T('about')} <span dir="ltr">${q.weight} ${T('kg')} (${q.estLow}–${q.estHigh} ${T('kg')})</span>`
        : `<span>${T('Weight')}</span> <bdi>${q.actual} ${T('kg')}</bdi>${st.weightFrom ? ` · <span>${T(FROM[st.weightFrom])}</span>${st.pack ? ` · <span>${T('packing included')}</span>` : ''}` : ''}`;
      out.innerHTML = `${vname}<small><span>${T(cost == null ? 'Shipping' : admin ? 'The client pays' : 'Total cost')}</span> · <span>${esc(T(nameOf(rates(), f.country.value)))}</span></small><strong>${M(cost == null ? q.total : bigPrice(cost))}</strong>
        ${cost == null ? `<div class="bd">${typed != null || st.light ? needKg() : T(admin ? 'Add the product price to see what the client pays.' : 'Add the product price to see the total cost.')}</div>` : `<div class="sc-sum">${part('Product', price)}<i>+</i>${part('Shipping', q.total)}${admin ? `<i>+</i>${part('Our fee', fee)}` : ''}</div>`}
        ${cost != null && admin ? `<div class="sc-ours">${part('Our cost', cost)} <small>${T('only our team sees this')}</small></div>` : ''}
        <div class="bd">${weight}${q.usedVolumetric && q.basis === 'both' ? `<br><span>${T('Charged as')}</span> <bdi>${q.chargeable} ${T('kg')}</bdi> <span>${T('because the box is big')}</span>` : ''}${q.estimated ? `<br>${T('Estimated rate (not confirmed by the supplier yet).')}` : ''}</div>
        ${admin && cost == null ? '' : `<div class="sc-copyrow"><button type="button" class="btn btn-sm sc-copy" ${admin ? 'data-sc-copyclient' : 'data-sc-copy'}>${T(admin ? 'Copy for the client' : 'Copy')}</button></div>`}`;
    }
    // More details: every line that makes the price; the lines add up to the big number.
    function how(q, price) {
      const box = el.querySelector('[data-sc-how]'); box.hidden = !q; if (!q) { box.innerHTML = ''; return; }
      const notes = [
        q.basis === 'size' && q.packing === 'rigid' ? T('This is the maximum if shipped as a rigid box.') : '',
        q.basis === 'weight' ? `<b>${T('Estimate from the weight only (size unknown).')}</b> ${T('Same price if the box is at most')} <span dir="ltr">${q.cube} × ${q.cube} × ${q.cube} ${T('cm')} (${q.maxCm3} cm³)</span>.` : '',
        q.packing !== 'rigid' && q.volumetric > 0 && !q.small ? `<span>${T('Weight by box size uses the packed size')}</span> (<span>${T(q.packing === 'soft' ? 'squeezed into a bag' : 'vacuum-packed')}</span>, <span dir="ltr">${fraction(q.factor)}</span> <span>${T('of the product size')}</span>).` : '',
        q.small ? T('Every side is under 40 cm: charged by weight only.') : '', peakNote(q)].filter(Boolean);
      const has = price != null, many = st.read && (st.read.fields.variants || []).length;
      box.innerHTML = `<h4>${T('How the price is made')}</h4>${has ? row('Product', M(price)) : ''}${row('Weight × price per kg', `${q.chargeable} ${T('kg')} × ${M(q.perKg)}/${T('kg')} = ${M(q.freight)}`)}${row('Fixed fee per parcel', M(q.registration))}${q.euTax ? row('EU tax', M(q.euTax)) : ''}${q.rounded ? row('Rounded up', M(q.rounded)) : ''}${has && admin ? row('Our fee', M(feeNow())) : ''}${row(!has ? 'Shipping' : admin ? 'The client pays' : 'Total cost', M(has ? bigPrice(round2(price + q.total)) : q.total), 'strong')}
        ${notes.map(n => `<p class="sc-empty">${n}</p>`).join('')}
        ${admin || many ? `<div class="sc-copyrow">${admin ? `<button type="button" class="btn btn-sm" data-sc-copy>${T('Copy all details')}</button>` : ''}${many ? `<button type="button" class="btn btn-sm" data-sc-copyvars>${T('Copy all options')}</button>` : ''}</div>${admin ? `<p class="sc-empty">${T('For our team only: it shows our cost and our fee.')}</p>` : ''}` : ''}`;
    }
    function check(q) {
      const box = el.querySelector('[data-sc-check]'); if (!box) return;
      const o = st.order; if (!admin || !o || o.billed == null || !q) { box.hidden = true; box.innerHTML = ''; return; }
      const d = round2(o.billed - q.total), same = Math.abs(d) < 0.005;
      box.hidden = false; box.className = 'sc-check ' + (same ? 'ok' : 'warn');
      box.innerHTML = `<div><span>${T('Billed on this order')}</span><b dir="ltr">${M(o.billed)}</b></div><div><span>${T('Calculator')}</span><b dir="ltr">${M(q.total)}</b></div><div class="sc-verdict">${same ? `<span>${T('Matches')}</span>` : `<span>${T('Differs by')}</span> <b dir="ltr">${M(Math.abs(d))}</b> <span>(<span>${d > 0 ? T('billed is higher') : T('billed is lower')}</span>)</span>`}</div>`;
    }
    function size(q) {
      const box = el.querySelector('[data-sc-size]'), f = el.querySelector('[data-calc]');
      const has = [f.l, f.w, f.h].every(x => Number(x.value) > 0);
      box.hidden = !q || !has; if (box.hidden) { box.innerHTML = ''; return; }
      const s = shrink(q);
      box.innerHTML = `<h4>${T('Real weight vs weight by box size')}</h4>${row(q.basis === 'estimate' ? 'Estimated weight' : 'Real weight', q.basis === 'size' ? T('unknown') : q.basis === 'estimate' ? `${q.weight} ${T('kg')} (${q.estLow}–${q.estHigh})` : q.actual + ' ' + T('kg'))}${row(q.factor < 1 ? 'Packed weight by box size' : 'Weight by box size', !q.sizeOn ? T('off') : `${q.volumetric} ${T('kg')} (${q.dims.join(' × ')}${q.factor < 1 ? ' × ' + fraction(q.factor) : ''} ÷ ${q.divisor})`)}${row('Charged', `${q.chargeable} ${T('kg')}`, 'strong')}<p class="sc-verdict">${q.basis === 'size' ? T('Estimated from the size. Add the weight when you know it.') : q.usedVolumetric ? T('The weight by box size is charged.') : q.basis === 'estimate' ? T('The estimated weight is charged.') : T('The real weight is charged.')}</p>${s && [s.height, s.length, s.width].some(x => x.to >= x.from / 2) ? `<p class="sc-tip">${T('To be charged the real weight, make the box smaller:')}</p>${row('Height', `${s.height.from} → ${s.height.to} ${T('cm')} (−${s.height.by} ${T('cm')})`)}${row('Length', `${s.length.from} → ${s.length.to} ${T('cm')} (−${s.length.by} ${T('cm')})`)}${row('Width', `${s.width.from} → ${s.width.to} ${T('cm')} (−${s.width.by} ${T('cm')})`)}<p class="sc-empty">${T('Shrink any one of these.')}</p>` : ''}`;
    }
    function compare() {
      const box = el.querySelector('[data-sc-comparebox]'), i = input(), rows = [];
      let peak = 0;
      for (const c of Object.keys(rates())) { if (hidden(cfg, c)) continue; const q = noPack() ? null : quote(cfg.data, { ...i, country: c }); if (q) { rows.push([c, q]); peak = peak || q.peak; } }
      if (!rows.length) { box.innerHTML = `<p class="sc-empty">${noPack() || st.light ? needKg() : T('Enter the weight or the size to compare the countries.')}</p>`; return; }
      rows.sort((a, b) => a[1].total - b[1].total || a[0].localeCompare(b[0]));
      box.innerHTML = `<table class="sc-table"><thead><tr><th>${T('Country')}</th><th>${T('Rate per kg')}</th><th>${T('Total')}</th></tr></thead><tbody>${rows.map(([c, q], n) => `<tr${n === 0 ? ' class="best"' : ''}${c === i.country ? ' aria-current="true"' : ''} data-sc-row="${c}"><td>${esc(T(label(c)))}</td><td dir="ltr">${M(q.perKg)}</td><td dir="ltr"><b>${M(q.total)}</b></td></tr>`).join('')}</tbody></table>${peak ? `<p class="sc-empty">${peakNote(rows.find(r => r[1].peak)[1])}</p>` : ''}`;
    }

    // ----- wiring -----
    function setHistory() {
      const q = st.last, i = input(); if (!q) return;
      const e = { country: i.country, category: i.category, weight: i.weightKg, l: i.lengthCm, w: i.widthCm, h: i.heightCm, material: i.material, packing: i.packing, total: q.total };
      if (history[0] && ['country', 'category', 'weight', 'l', 'w', 'h', 'material', 'packing'].every(k => (history[0][k] || '') === (e[k] || ''))) { history[0].total = e.total; } else history.unshift(e);
      history = history.slice(0, 10); saveHistory(); refreshChips();
      const f = el.querySelector('[data-calc]'), pr = f.price && f.price.value.trim() !== '' ? Number(f.price.value) : null, v = st.read && st.variant != null ? (st.read.fields.variants || [])[st.variant] : null;
      const sh = { country: e.country, category: e.category, weight: e.weight, l: e.l, w: e.w, h: e.h, price: pr >= 0 ? pr : null, shipping: q.total, title: st.read ? st.read.fields.title || '' : '', variant: v ? v.name : '', link: st.read ? st.readUrl || '' : '' }, key = JSON.stringify(sh);
      if (key !== st.sharedKey) { st.sharedKey = key; api('/history', 'POST', sh).then(loadShared, () => {}); }
    }
    // Shared history (Erwin, 18 Dec 2026): everyone's last quotes, with who made them. Product + shipping only, never our fee.
    const sharedHtml = () => {
      const list = st.shared || [];
      const row = h => { const cost = h.price != null && h.weight ? h.price + h.shipping : null, prod = h.title || h.variant ? `<span class="sc-hprod" dir="auto" data-no-i18n>${h.link ? `<a href="${esc(h.link)}" target="_blank" rel="noopener noreferrer">${esc(h.title || h.link)}</a>` : esc(h.title)}${h.variant ? ` · ${esc(h.variant)}` : ''}</span>` : '';
        return `<li><div class="sc-hwho"><b data-no-i18n>${esc(h.by)}</b>${h.old ? `<small>${T('Earlier quote')}</small>` : `<small dir="auto" data-no-i18n>${esc(new Date(h.at * 1000).toLocaleString(loc(lang()), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small>`}</div>${prod}<div class="sc-hres"><span>${esc(T(nameOf(rates(), h.country)))}</span><span dir="ltr" data-no-i18n>${esc(what(h))}</span>${h.price != null ? `<span><span>${T('Product')}</span> <bdi data-no-i18n>${M(h.price)}</bdi></span>` : ''}<span><span>${T('shipping')}</span> <bdi data-no-i18n>${M(h.shipping)}</bdi></span>${cost != null ? `<span><span>${T(admin ? 'Our cost' : 'Cost')}</span> <b dir="ltr" data-no-i18n>${M(cost)}</b></span>` : ''}</div></li>`; };
      return `<h4>${T('Calculator history')}</h4><p class="sc-empty">${T('Everyone’s quotes, newest first: who used the calculator and what it gave.')}</p>${list.length ? `<ul class="sc-hist">${list.map(row).join('')}</ul>` : `<p class="sc-empty">${T('No quotes yet.')}</p>`}`;
    };
    // Quotes saved in this browser before the shared list existed: sent once, marked "Earlier quote" (they have no date or product).
    const importOld = async () => {
      const k = hkey + ':shared'; try { if (localStorage.getItem(k) || !history.length) return; } catch (e) { return; }
      // Marked done only once every quote was sent; a cut-off import is retried next time (the server skips ones it already has).
      let sent = true;
      for (const h of history.slice().reverse()) { try { await api('/history', 'POST', { country: h.country, category: h.category, weight: h.weight, l: h.l, w: h.w, h: h.h, shipping: h.total, old: true }); } catch (e) { if (!(e.status >= 400 && e.status < 500)) sent = false; } }
      if (sent) try { localStorage.setItem(k, '1'); } catch (e) { /* tried again next time */ }
    };
    const refreshShared = () => { const c = el.querySelector('[data-sc-shared]'); if (c) c.innerHTML = sharedHtml(); };
    const loadShared = async () => { try { const d = await api('/history', 'GET'); st.shared = d.history || []; refreshShared(); } catch (e) { /* the list stays as it was */ } };
    const refreshChips = () => { const c = el.querySelector('[data-sc-chips]'); if (c) c.innerHTML = chips(); };
    let timer; const saveLater = () => { clearTimeout(timer); timer = setTimeout(setHistory, 1500); };
    const fill = p => { const f = el.querySelector('[data-calc]'); st.weightFrom = st.baseFrom = ''; st.light = false; if (p.country && f.country.querySelector(`option[value="${p.country}"]`)) f.country.value = p.country; f.category.value = p.category || 'general'; f.weight.value = p.weight || ''; f.l.value = p.l || ''; f.w.value = p.w || ''; f.h.value = p.h || ''; f.material.value = MATERIALS.includes(p.material) ? p.material : ''; f.packing.value = PACKINGS.includes(p.packing) ? p.packing : defaultPacking(f.material.value); st.packPicked = PACKINGS.includes(p.packing); remember(); result(); if (!el.querySelector('[data-sc-comparebox]').hidden) compare(); };
    // A preset, a past price or an order replaces the product that was read, so its name and price must not stay on the card.
    const forget = () => { st.read = st.variant = null; st.readUrl = ''; st.pack = 0; st.readBaseWeight = null; el.querySelector('[data-calc]').price.value = ''; sources(); };
    // The next product could not be read (or is still to be picked): the last one's numbers must not be quoted for it (24 Dec 2026).
    const dropLast = () => { if (st.read) { forget(); fill({}); } };
    const reuse = p => {
      if (st.read) { forget(); el.querySelector('[data-sc-rurl]').value = ''; el.querySelector('[data-sc-rmsg]').textContent = ''; }
      fill(p); el.querySelector('[data-calc-out]').scrollIntoView({ block: 'nearest' });
    };
    async function api(path, method, body) { return cfg.call(cfg.base + path, { method, body }); }
    const adopt = d => { cfg.data = { ...cfg.data, ...d }; if (cfg.onData) cfg.onData(cfg.data); };
    // ----- read a product listing -----
    const SYM = { USD: '$', CNY: '¥', PHP: '₱', ILS: '₪', EUR: '€', GBP: '£', CAD: 'C$', AUD: 'A$', JPY: '¥', HKD: 'HK$', SGD: 'S$' };
    // ----- variants: every option of the listing with its own price and full cost to the chosen country -----
    // A variant's own weight wins; one without a weight uses the listing's weight (or the weight typed by hand), never another variant's.
    const readFrom = () => (st.read.source === '1688' ? '1688' : 'listing');
    const baseWeight = () => (st.readBaseWeight != null ? st.readBaseWeight : input().weightKg);
    const variantInput = v => ({ ...input(), weightKg: v && v.weightKg ? round3(v.weightKg + (st.pack || 0)) : baseWeight() });
    const variantCost = v => { const q = noPack(v.weightKg ? readFrom() : st.baseFrom) ? null : quote(cfg.data, variantInput(v)); return q && q.actual && v.usd != null ? { ship: q.total, cost: round2(v.usd + q.total) } : q ? { ship: q.total, cost: null } : null; };
    function variants() {
      const box = el.querySelector('[data-sc-vars]'), list = st.read ? st.read.fields.variants || [] : [];
      if (!list.length) { box.innerHTML = ''; return; }
      box.innerHTML = `<h4><span>${T('Pick the option')}</span> <span dir="ltr">(${list.length})</span></h4><div class="sc-opts">${list.map((v, n) => {
        const c = variantCost(v), on = st.variant === n;
        return `<button type="button" class="sc-opt" data-sc-var="${n}" aria-pressed="${on}"><span dir="auto" data-no-i18n>${esc(v.name)}</span> <b dir="ltr" data-no-i18n>${c && c.cost != null ? M(bigPrice(c.cost)) : '—'}</b></button>`;
      }).join('')}</div>`;
    }
    function useVariant(n) {
      const v = st.read && (st.read.fields.variants || [])[n], f = el.querySelector('[data-calc]'); if (!v) return;
      // an option without its own price: when no option has one, the page's single price stays; otherwise it is another option's price, so never used
      st.variant = n; f.price.value = v.usd != null ? v.usd : st.read.fields.variants.some(x => x.usd != null) ? '' : (st.read.fields.price || {}).usd ?? '';
      st.weightFrom = v.weightKg ? readFrom() : st.baseFrom; f.weight.value = noPack() ? '' : v.weightKg ? round3(v.weightKg + (st.pack || 0)) : baseWeight(); st.light = false;
      remember(); result(); saveLater(); if (!el.querySelector('[data-sc-comparebox]').hidden) compare();
    }
    // ----- copy as plain text -----
    const plainMoney = v => String(M(v)).replace(/<[^>]*>/g, '');
    function detailsText() {
      const q = st.last, f = el.querySelector('[data-calc]'); if (!q) return '';
      const r = st.read, v = r && st.variant != null ? (r.fields.variants || [])[st.variant] : null, L = [];
      if (r && r.fields.title) L.push(r.fields.title + (v ? ' — ' + v.name : ''));
      else if (v) L.push(v.name);
      if (st.readUrl) L.push(st.readUrl);
      L.push(`${T('Destination')}: ${T(nameOf(rates(), f.country.value))} · ${T(KIND_LABEL[f.category.value] || KIND_LABEL.general)}`);
      const what = [q.actual ? `${q.actual} ${T('kg')}` : '', [f.l.value, f.w.value, f.h.value].every(x => Number(x) > 0) ? `${f.l.value} × ${f.w.value} × ${f.h.value} ${T('cm')}` : ''].filter(Boolean).join(', ');
      if (what) L.push(`${T('Weight / size')}: ${what}`);
      const price = f.price.value.trim() !== '' ? Number(f.price.value) : NaN;
      if (price >= 0 && q.actual) {
        const cost = round2(price + q.total);
        L.push(`${T('Product')} ${plainMoney(price)} + ${T('shipping')} ${plainMoney(q.total)} = ${T('Cost')} ${plainMoney(cost)}`);
        if (admin) { const fee = feeNow(); L.push(`${T('Client pays')} ${plainMoney(round2(cost + fee))} (${T('with our fee')} ${plainMoney(fee)})`); }
      } else L.push(`${T('Shipping fee')}: ${plainMoney(q.total)}`);
      L.push(`${T('Shipping')}: ${q.chargeable} ${T('kg')}${q.usedVolumetric ? ` (${T('by box size')})` : ''} × ${plainMoney(q.perKg)}/${T('kg')} = ${plainMoney(q.freight)} + ${plainMoney(q.registration)} ${T('fixed fee per parcel')}${q.euTax ? ` + ${plainMoney(q.euTax)} ${T('EU tax')}` : ''}`);
      return L.join('\n');
    }
    // Ready to send: the name and the price only. No link, cost or fee, and no Chinese name (it would show where we buy).
    function clientText() {
      const r = st.read, v = r && st.variant != null ? (r.fields.variants || [])[st.variant] : null, price = priceNow(), q = st.last; if (!q || !q.actual || price == null) return ''; // shipping alone has no fee in it: never quoted
      const name = [r && r.fields.title, v && v.name].filter(s => s && !/[\u3400-\u9fff]/.test(s)).join(' — '), to = T(nameOf(rates(), input().country));
      return [name, `Price delivered to ${to}: ${plainMoney(bigPrice(round2(price + q.total)))}`].filter(Boolean).join('\n');
    }
    function variantsText() {
      const r = st.read, list = r ? r.fields.variants || [] : [], f = el.querySelector('[data-calc]'); if (!list.length) return '';
      const L = [r.fields.title || '', st.readUrl || '', `${T('Destination')}: ${T(nameOf(rates(), f.country.value))}`].filter(Boolean);
      for (const v of list) { const c = variantCost(v); L.push(`${v.name}: ${v.usd != null ? plainMoney(v.usd) : '—'}${c && c.cost != null ? ` → ${T('Cost')} ${plainMoney(c.cost)}` + (admin ? ` (${T('Client pays')} ${plainMoney(round2(c.cost + feeNow()))})` : '') : ''}`); }
      return L.join('\n');
    }
    async function copyText(text, btn) {
      if (!text) return;
      let ok = false;
      try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
      if (!ok) { const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); }
      if (btn) { const was = btn.textContent; btn.textContent = T(ok ? 'Copied' : 'Could not copy'); btn.classList.toggle('is-done', ok); setTimeout(() => { btn.textContent = was; btn.classList.remove('is-done'); }, 1600); }
    }
    const num2 = v => (Math.round(v * 100) / 100).toFixed(2);
    function sources() {
      const box = el.querySelector('[data-sc-rsrc]'), r = st.read; if (!box) return;
      if (!r) { box.innerHTML = ''; return; }
      const d = r.fields, q = st.last, from = r.source === '1688' ? 'from 1688' : 'from listing', row = (a, b, src) => `<tr><th scope="row">${T(a)}</th><td>${b}</td><td>${src ? `<span class="sc-src ${src !== 'estimated' ? 'is-listing' : 'is-est'}">${T(src)}</span>` : ''}</td></tr>`;
      const ltr = v => `<span dir="ltr" data-no-i18n>${esc(v)}</span>`, of = o => ` (<span>${T(o)}</span>)`;
      let price = `<span>${T('not on the listing')}</span>`, priceSrc = '', rate = '';
      if (d.price) {
        priceSrc = from;
        if (d.price.currency === 'USD') price = ltr('$' + num2(d.price.original));
        else if (d.price.usd != null) { price = ltr(`${SYM[d.price.currency] || ''}${num2(d.price.original)} → $${num2(d.price.usd)}`); rate = `<p class="sc-rate"><span>${T('Currency rate used')}</span>: ${ltr(`1 ${d.price.currency} = $${d.price.rate}`)} (<span>${T(r.fxMeta && r.fxMeta.source === 'auto' ? 'updated automatically' : r.fxMeta && r.fxMeta.source === 'manual' ? 'set in Options' : 'stored rate')}</span>)${r.fxMeta && r.fxMeta.failed ? ` · <span>${T('could not be refreshed today')}</span>` : ''}</p>`; }
        else price = `${ltr(num2(d.price.original) + ' ' + d.price.currency)} (<span>${T('unknown currency: enter the price in dollars')}</span>)`;
      }
      const size = d.size ? ltr(d.size.cm.join(' × ') + ' cm') + of(d.size.of) + ` · <span>${T('for reference only, not used in the price')}</span>` : `<span>${T('not on the listing')}</span>`;
      const weight = d.weight ? ltr(d.weight.kg + ' kg') + of(d.weight.of) : st.readEst ? ltr('≈ ' + st.readEst + ' kg') + ` (<span>${T('not on the listing, estimated from the size and material')}</span>)` : `<span>${T('not on the listing: type the weight')}</span>`;
      const pk = d.pack && d.pack.kg ? ` + ${ltr(d.pack.kg + ' kg')} (<span>${T('packaging, estimated by AI')}</span>)` : '';
      box.innerHTML = `<table class="sc-table sc-srctable"><thead><tr><th>${T('What was read')}</th><th>${T('Value')}</th><th>${T('Source')}</th></tr></thead><tbody>
        ${row('Price', price, priceSrc)}${row('Size', size, d.size ? from : '')}${row('Weight', weight + pk, d.weight ? from : st.readEst ? 'estimated' : '')}
        ${row('Product type', `<span>${T(KIND_LABEL[d.category] || KIND_LABEL.general)}</span>`, 'estimated')}
        ${row('Material', `<span>${d.material ? T(MATERIAL_LABEL[d.material]) : '—'}</span>`, d.material ? 'estimated' : '')}</tbody></table>${rate}
        ${d.notes ? `<p class="sc-rnote" dir="auto" data-no-i18n>${esc(d.notes)}</p>` : ''}${d.pack && d.pack.kg && d.pack.reason ? `<p class="sc-rnote" dir="auto" data-no-i18n data-sc-packnote>${esc(d.pack.reason)}</p>` : ''}`;
    }
    function applyRead(r) {
      const f = el.querySelector('[data-calc]'), d = r.fields;
      f.price.value = d.price && d.price.usd != null ? d.price.usd : '';
      st.read = r; st.packPicked = false;
      // The listing's own price is the lowest option: mark that variant as the one in use.
      const vs = d.variants || [], lowest = d.price && d.price.usd != null ? vs.findIndex(v => v.usd === d.price.usd) : -1;
      st.variant = lowest >= 0 ? lowest : null;
      // Erwin, 3 Dec: a link fills the WEIGHT only. A listed size is the product's, not the parcel's, so it is shown for reference
      // and never put in the size boxes. No weight on the listing: estimate it from that size x the material density.
      const o = opts(), dens = { light: o.densityLight ?? 0.05, medium: o.densityMedium ?? 0.2, heavy: o.densityHeavy ?? 0.6 }[d.material];
      const vol = d.size ? d.size.cm.reduce((a, b) => a * b, 1) : 0;
      st.readEst = !d.weight && vol > 0 && dens ? Math.max(0.01, Math.round(vol * dens / 1000 * 100) / 100) : 0;
      st.pack = (d.pack && d.pack.kg) || 0; // packing for the trip abroad, added to every listed weight
      fill({ category: d.category, weight: d.pack?.failed ? '' : d.weight ? round3(d.weight.kg + st.pack) : st.readEst ? round3(st.readEst + st.pack) : '', l: '', w: '', h: '', material: d.material, packing: 'rigid' });
      st.readBaseWeight = f.weight.value; st.weightFrom = st.baseFrom = d.weight ? readFrom() : st.readEst ? 'est' : '';
      result(); if (st.variant != null) useVariant(st.variant); // its own weight too, when the listing gives one
      sources();
    }
    // What was filled in and the one thing still to type. Not in red: a page without a weight is normal, not a failure (24 Dec 2026).
    function readDone(r) {
      const m = el.querySelector('[data-sc-rmsg]'), kg = noPack() || el.querySelector('[data-calc]').weight.value > 0, usd = priceNow() != null;
      const next = [r.warn, noPack() && 'The packing weight is missing, so there is no price yet. Try again in a minute, or type the packed weight.', !kg && 'No weight found. Type it below.', r.option ? 'This option has no price of its own here. Check it and type it below.' : !usd && 'No price found. Type it below.'].filter(Boolean);
      m.innerHTML = next.length ? `${!kg && usd && !r.option ? `<span>${T('The price is filled in.')}</span> ` : ''}${next.map(x => `<b>${esc(T(x))}</b>`).join(' ')}` : `<span>${T('Done. The weight and the price are filled in.')}</span>`;
      m.className = 'form-msg ' + (next.length ? 'sc-next' : 'ok');
      return next.length;
    }
    // Taobao, Tmall and 1688 open only for a logged-in person, which our server never is but the user's own browser can be.
    // So the user copies the open page: 3 key presses, and Ctrl+V anywhere on the calculator reads it (onPaste).
    const keys = k => `<kbd dir="ltr" data-no-i18n>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}+${k}</kbd>`;
    const copySteps = link => `<div class="sc-copypage" data-sc-copypage><b>${T('Copy the page instead')}</b><ol><li><a class="btn btn-sm" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${T('Open the product page')}</a></li><li><span>${T('Click the product name on that page, then press')}</span> ${keys('A')} <span>${T('then')}</span> ${keys('C')}</li><li><span>${T('Come back here and press')}</span> ${keys('V')}</li></ol>${cfg.data.photo ? `<small>${T('On a phone: add a screenshot of the page as a photo instead.')}</small>` : ''}</div>`;
    async function runRead(useText) {
      const q = s => el.querySelector(s), m = q('[data-sc-rmsg]'), box = q('[data-sc-matches]'), btns = el.querySelectorAll('[data-sc-read],[data-sc-readtext]');
      const body = useText ? { text: q('[data-sc-rtextarea]').value } : { url: q('[data-sc-rurl]').value };
      if (!(useText ? body.text : body.url).trim()) { m.textContent = T(useText ? 'Paste the listing text first.' : 'Paste a link first.'); m.className = 'form-msg err'; return; }
      if (!useText && cfg.data.photo && /^https:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(body.url.trim())) return runPhoto(body.url.trim());
      btns.forEach(b => { b.disabled = true; }); const old = q('[data-sc-copypage]'); if (old) old.remove(); if (useText || ![...box.querySelectorAll('[data-sc-match]')].some(b => body.url.includes(b.dataset.scMatch))) box.innerHTML = ''; /* the photo matches of another product */ m.textContent = T('Reading the listing…'); m.className = 'form-msg sc-busy';
      const steps = link => { st.copyLink = q('[data-sc-rurl]').value; box.insertAdjacentHTML('afterbegin', copySteps(link)); };
      try {
        const r = await api('/read', 'POST', body);
        if (r.link) q('[data-sc-rurl]').value = r.link;
        st.readUrl = !useText ? String(r.link || body.url).trim() : st.copyLink && st.copyLink === q('[data-sc-rurl]').value ? st.copyLink : ''; // the copied page belongs to the link just tried
        applyRead(r); saveLater(); if (!useText && !q('[data-sc-rtext]').hidden) q('[data-sc-rtoggle]').click(); // the link worked: the paste box closes
        if (r.warn && r.link) steps(r.link);
        if (!readDone(r)) q('[data-calc-out]').scrollIntoView({ block: 'nearest' }); else if (!q('[data-calc]').weight.value) q('[data-calc]').weight.focus();
      } catch (ex) {
        const d = ex.data || {};
        if (!useText && d.link) q('[data-sc-rurl]').value = d.link; // the cleaned link, also when it can't be read
        if (useText || !st.readUrl || st.readUrl !== q('[data-sc-rurl]').value.trim()) dropLast(); // only the same link again keeps what is there; a pasted page may be another product
        const link = d.needText && (d.link || (st.copyLink === q('[data-sc-rurl]').value && st.copyLink)); // a bad copy: the same steps again
        m.textContent = ex.message; m.className = 'form-msg ' + (link ? 'sc-next' : 'err');
        if (link) steps(link);
        else { const tb = q('[data-sc-rtext]'); tb.hidden = false; const tg = q('[data-sc-rtoggle]'); tg.setAttribute('aria-expanded', 'true'); tg.textContent = T('Use a link instead'); }
      }
      btns.forEach(b => { b.disabled = false; });
    }
    // ----- a photo -> the same product on 1688, with its real weight and price (Erwin + Daniel, 17 Dec 2026) -----
    // The photo is shrunk to 800 px here (a data: URL, allowed by the page rules) so the upload stays small.
    const loadImg = src => new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = no; img.src = src; });
    const toJpeg = (img, sx, sy, sw, sh, k) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k)); c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85); };
    async function shrinkPhoto(file) {
      const img = await loadImg(await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(file); }));
      return toJpeg(img, 0, 0, img.naturalWidth, img.naturalHeight, Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight)));
    }
    // A screenshot: the server says where the product is (box_2d, 0-1000) and the search runs again on that part only.
    async function cropPhoto(src, [y0, x0, y1, x1]) {
      const img = await loadImg(src), W = img.naturalWidth, H = img.naturalHeight, p = 30; // a small margin around the product
      const sx = Math.max(0, (x0 - p) / 1000 * W), sy = Math.max(0, (y0 - p) / 1000 * H), sw = Math.min(W, (x1 + p) / 1000 * W) - sx, sh = Math.min(H, (y1 + p) / 1000 * H) - sy;
      return toJpeg(img, sx, sy, sw, sh, 1);
    }
    async function runPhoto(image) {
      const q = s => el.querySelector(s), m = q('[data-sc-rmsg]'), box = q('[data-sc-matches]'), ctl = el.querySelectorAll('[data-sc-read],[data-sc-photo]');
      ctl.forEach(b => { b.disabled = true; }); box.innerHTML = ''; m.textContent = ''; m.className = 'form-msg';
      try {
        let img; try { img = typeof image === 'string' ? image : await shrinkPhoto(image); } catch (e) { throw new Error(T('Could not open this photo. Try another one.')); }
        // A clear 'busy' card with the photo being searched, and empty cards where the results will come (Erwin, 17 Dec 2026).
        box.innerHTML = `<div class="sc-searching" role="status"><img src="${esc(img)}" alt="" referrerpolicy="no-referrer"><div class="form-msg sc-busy"><span><b>${T('Looking for the product…')}</b><small>${T('Comparing your photo with products on 1688.')}</small></span></div></div><ul class="sc-mgrid" aria-hidden="true">${'<li class="sc-match sc-skel"></li>'.repeat(6)}</ul>`;
        let r = await api('/photo', 'POST', { image: img });
        if (r.crop) r = await api('/photo', 'POST', { image: await cropPhoto(img, r.crop), cropped: true, keyword: r.keyword, look: r.look });
        if (r.fields) { st.readUrl = ''; applyRead(r); saveLater(); box.innerHTML = ''; if (readDone(r) && !q('[data-calc]').weight.value) q('[data-calc]').weight.focus(); ctl.forEach(b => { b.disabled = false; }); return; } // no 1688 match: what the photo itself says
        dropLast();
        const cny = Number((opts().fx || {}).CNY) || 0.138, lk = r.look || {}, usd = lk.price ? round2(lk.currency === 'CNY' ? lk.price * cny : lk.price) : 0;
        // A branded product (Satechi, 18 Dec): 1688 has copies at a fraction of the price, so say so and offer the price in the photo.
        const note = (lk.brand && !r.matches.some(p => p.same) ? `<p class="sc-brand" role="note"><b>${T('Branded product:')} <span data-no-i18n>${esc(lk.brand)}</span></b> ${T('1688 only shows look-alike copies, so their price is much lower than the real one.')}</p>` : '')
          + (usd ? `<button type="button" class="btn btn-sm" data-sc-photoprice="${usd}">${T('Use the price in your photo')} <span dir="ltr" data-no-i18n>${lk.currency === 'CNY' ? esc('¥' + num2(lk.price)) + ' → ' : ''}${M(usd)}</span></button>` : '')
          + (Array.isArray(lk.options) && lk.options.length ? `<div class="sc-popts"><b><span>${T('Options in your photo')}</span> (${lk.options.length})</b><ul>${lk.options.map(o => `<li dir="auto" data-no-i18n>${esc(o)}</li>`).join('')}</ul><small>${T('Press Use on a 1688 product to see its own options with their prices.')}</small></div>` : '');
        box.innerHTML = `${note}<p class="sc-empty">${r.unranked ? `${T('Sorted by sales on 1688: the AI photo comparison failed, so these may not match. Try again in a minute.')} <small data-sc-why>(${esc(r.unranked)})</small>` : T('Closest products on 1688. Press Use on the right one.')}</p><ul class="sc-mgrid">${r.matches.map(p => `<li class="sc-match${p.same ? ' is-same' : ''}">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sc-noimg"></span>'}${p.same ? `<span class="sc-same">${T('Same product')}</span>` : ''}<p class="sc-mtitle" dir="auto" data-no-i18n>${esc(p.title)}</p><p dir="ltr"><b>${p.price != null ? `${esc('¥' + num2(p.price))} → ${M(round2(p.price * cny))}` : '—'}</b>${p.sales ? `<small class="sc-sold"><span>${T('Sold')}</span> ${esc(p.sales)}</small>` : ''}</p><button type="button" class="btn btn-sm" data-sc-match="${esc(p.offerId)}">${T('Use')}</button></li>`).join('')}</ul>`;
        m.textContent = ''; m.className = 'form-msg';
      } catch (ex) { dropLast(); box.innerHTML = ''; m.innerHTML = `<span>${esc(ex.message)}</span> <b>${T('Paste the product link or type the weight.')}</b>`; m.className = 'form-msg err'; }
      ctl.forEach(b => { b.disabled = false; });
    }
    // A copied photo or a whole copied page (many lines, so never a link): Ctrl+V anywhere on the page while the calculator shows (like Google Lens). Dropping a photo on the box works natively: the file input covers it.
    const clipImage = e => [...((e.clipboardData || {}).files || [])].find(x => /^image\//.test(x.type));
    function onPaste(e) {
      if (!el.isConnected) return document.removeEventListener('paste', onPaste);
      if (el.offsetParent === null || el.querySelector('[data-sc-read]').disabled) return;
      const f = el.querySelector('[data-sc-photo]') && clipImage(e); if (f) { e.preventDefault(); runPhoto(f); return; }
      const t = e.clipboardData ? e.clipboardData.getData('text/plain').trim() : '', at = e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
      if (t.length > 200 && t.split('\n').length > 5 && (!at || at.closest('[data-sc-readbox]'))) { e.preventDefault(); el.querySelector('[data-sc-rtextarea]').value = t.slice(0, 30000); runRead(true); }
      // The steps are on screen but the page was not copied (Ctrl+C with the cursor in the shop's search box copies nothing): say so, not silence.
      else if (el.querySelector('[data-sc-copypage]') && (!at || (at.matches('[data-sc-rurl]') && !t.includes('.')))) { e.preventDefault(); const m = el.querySelector('[data-sc-rmsg]'); m.textContent = T('The price and weight are not in this copy. Click the product name on that page, select all, copy, and paste again. On a phone, add a screenshot instead.'); m.className = 'form-msg sc-next'; }
    }
    function draw() {
      el.innerHTML = html(); const f = el.querySelector('[data-calc]');
      const mine = e => ['country', 'category', 'weight', 'l', 'w', 'h', 'material', 'packing', 'price'].includes(e.target.name); // the link, photo and order boxes sit in the same form
      const link = e => { if (e.target.name === 'price') st.variant = null; if (e.target.name === 'weight') { if (noPack()) el.querySelector('[data-sc-rmsg]').textContent = ''; st.weightFrom = st.baseFrom = ''; st.light = f.weight.value > 0 && f.weight.value < MIN_KG; if (st.read) st.readBaseWeight = input().weightKg; } if (e.target.name === 'packing') st.packPicked = true; else if (e.target.name === 'material' && !st.packPicked) f.packing.value = defaultPacking(f.material.value); };
      f.addEventListener('input', e => { if (!mine(e)) return; link(e); remember(); result(); saveLater(); if (!el.querySelector('[data-sc-comparebox]').hidden) compare(); });
      // a typed box already redrew on input; redrawing again as it loses focus would swap the button being clicked
      f.addEventListener('change', e => { if (!mine(e) || (e.isTrusted && e.target.tagName === 'INPUT')) return; link(e); remember(); result(); if (!el.querySelector('[data-sc-comparebox]').hidden) compare(); });
      for (const [k, d] of [['more', '[data-sc-more]'], ['past', '[data-sc-past]']]) el.querySelector(d).addEventListener('toggle', e => { st[k] = e.target.open; });
      result(); bind(); sources();
    }
    function bind() {
      const q = s => el.querySelector(s), msg = q('[data-dest-msg]'), df = q('[data-dest-form]');
      q('[data-sc-options]').addEventListener('click', openOptions);
      q('[data-sc-read]').addEventListener('click', () => runRead(false));
      q('[data-sc-readtext]').addEventListener('click', () => runRead(true));
      if (q('[data-sc-photo]')) {
        q('[data-sc-photo]').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) runPhoto(f); });
        const drop = q('[data-sc-drop]'), hot = on => () => drop.classList.toggle('is-hot', on);
        ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, hot(true))); ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, hot(false)));
      }
      if (!el.dataset.scPaste) { el.dataset.scPaste = '1'; document.addEventListener('paste', onPaste); }
      q('[data-sc-matches]').addEventListener('click', e => {
        const pp = e.target.closest('[data-sc-photoprice]'), f = q('[data-calc]');
        if (pp) { st.variant = null; f.price.value = pp.dataset.scPhotoprice; f.price.dispatchEvent(new Event('change', { bubbles: true })); return; }
        const b = e.target.closest('[data-sc-match]'); if (!b) return;
        el.querySelectorAll('.sc-match.is-on').forEach(x => x.classList.remove('is-on')); b.closest('.sc-match').classList.add('is-on');
        q('[data-sc-rurl]').value = `https://detail.1688.com/offer/${b.dataset.scMatch}.html`; runRead(false);
      });
      q('[data-sc-rurl]').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runRead(false); } });
      q('[data-sc-rtoggle]').addEventListener('click', e => { const b = q('[data-sc-rtext]'); b.hidden = !b.hidden; e.currentTarget.setAttribute('aria-expanded', String(!b.hidden)); e.currentTarget.textContent = T(b.hidden ? 'Link not working? Paste the page text' : 'Use a link instead'); if (!b.hidden) q('[data-sc-rtextarea]').focus(); });
      q('[data-sc-compare]').addEventListener('click', e => { const b = q('[data-sc-comparebox]'); b.hidden = !b.hidden; e.currentTarget.setAttribute('aria-expanded', String(!b.hidden)); if (!b.hidden) compare(); });
      const pf = q('[data-sc-presetform]');
      const canSave = () => { if (st.last) return true; const m = q('[data-sc-presetmsg]'); pf.hidden = false; m.textContent = st.light ? needKg() : T('Enter the weight or the size first.'); m.className = 'form-msg err'; return false; };
      q('[data-sc-save]').addEventListener('click', () => { if (!canSave()) return; pf.hidden = false; q('[data-sc-presetmsg]').textContent = ''; pf.pname.focus(); });
      q('[data-sc-save-cancel]').addEventListener('click', () => { pf.hidden = true; });
      pf.addEventListener('submit', async e => {
        e.preventDefault(); if (!canSave()) return; const i = input(), m = q('[data-sc-presetmsg]'), b = pf.querySelector('[type=submit]'); b.disabled = true;
        try { adopt(await api('/presets', 'POST', { name: pf.pname.value, country: i.country, category: i.category, weight: i.weightKg, l: i.lengthCm, w: i.widthCm, h: i.heightCm, material: i.material, packing: i.packing })); pf.hidden = true; pf.pname.value = ''; refreshChips(); }
        catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
        b.disabled = false;
      });
      el.addEventListener('click', async e => {
        const vb = e.target.closest('[data-sc-var]'); if (vb) { const n = Number(vb.dataset.scVar); useVariant(n); readDone({ warn: st.read.warn, option: st.read.fields.variants[n].usd == null }); el.querySelector(`[data-sc-var="${n}"]`).focus(); return; }
        const cp = e.target.closest('[data-sc-copy]'); if (cp) { copyText(detailsText(), cp); return; }
        const cc = e.target.closest('[data-sc-copyclient]'); if (cc) { copyText(clientText(), cc); return; }
        const cv = e.target.closest('[data-sc-copyvars]'); if (cv) { copyText(variantsText(), cv); return; }
        const pr = e.target.closest('[data-sc-preset]'); if (pr) { const p = (cfg.data.presets || []).find(x => x.id === pr.dataset.scPreset); if (p) reuse(p); return; }
        const del = e.target.closest('[data-sc-preset-del]'); if (del) { try { adopt(await api('/presets/remove', 'POST', { id: del.dataset.scPresetDel })); refreshChips(); } catch (ex) { /* already gone */ } return; }
        const h = e.target.closest('[data-sc-hist]'); if (h) { const x = history[Number(h.dataset.scHist)]; if (x) reuse(x); return; }
        if (e.target.closest('[data-sc-ack]')) { try { adopt(await api('/ack', 'POST', {})); draw(); } catch (ex) { /* try later */ } }
      });
      q('[data-dest-open]').addEventListener('click', () => { df.hidden = !df.hidden; if (!df.hidden) df.country.focus(); });
      q('[data-dest-cancel]').addEventListener('click', () => { df.hidden = true; msg.textContent = ''; });
      df.addEventListener('submit', async e => {
        e.preventDefault(); const b = df.querySelector('[type=submit]'); if (b.disabled) return; b.disabled = true; const code = df.country.value;
        try { adopt(await api('/destination', 'POST', { country: code, general: df.general.value, battery: df.battery.value, cosmetic: df.cosmetic.value, eu: df.eu.checked })); st.country = code; remember(); draw(); const m2 = q('[data-dest-msg]'); m2.textContent = T('Destination saved.'); m2.className = 'form-msg ok'; }
        catch (ex) { msg.textContent = ex.message; msg.className = 'form-msg err'; b.disabled = false; }
      });
      el.querySelectorAll('[data-dest-remove]').forEach(btn => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { await cfg.call('/admin/shipping-rates/remove', { method: 'POST', body: { country: btn.dataset.destRemove } }); adopt(await cfg.call(cfg.base, { method: 'GET' })); st.country = 'US'; draw(); if (cfg.toast) cfg.toast(T('Destination removed.')); }
        catch (ex) { btn.disabled = false; if (cfg.toast) cfg.toast(ex.message); }
      }));
      const fill2 = q('[data-sc-fill]');
      if (fill2) {
        const go = async () => {
          const m = q('[data-sc-ordermsg]'), ref = q('[data-sc-order]').value.trim(); if (!ref) return; fill2.disabled = true; m.className = 'form-msg'; m.textContent = '';
          try {
            const d = await cfg.call(cfg.base + '/order?q=' + encodeURIComponent(ref), { method: 'GET' }), o = (d.orders || [])[0];
            if (!o) { st.order = null; m.textContent = T('No order with this number.'); m.className = 'form-msg err'; check(null); }
            else {
              st.order = { ref: o.ref, billed: o.shippingFee };
              reuse({ country: o.country, category: o.category, weight: o.weightKg == null ? '' : String(o.weightKg), l: '', w: '', h: '' });
              m.className = 'form-msg ok'; m.innerHTML = `<span data-no-i18n>${esc(o.ref)} · ${esc(o.client)}</span>${d.orders.length > 1 ? ' · ' + esc(T('more orders have this number')) : ''}`;
              if (!rates()[o.country]) { m.className = 'form-msg err'; m.textContent = T('This order’s country has no rate in the calculator.'); }
              else if (!(o.weightKg > 0)) { m.className = 'form-msg err'; m.textContent = T('This order has no weight yet: enter it above.'); }
              else if (o.shippingFee == null) { m.className = 'form-msg err'; m.textContent = T('No shipping amount is billed on this order yet.'); }
              check(st.last);
            }
          } catch (ex) { m.textContent = ex.message; m.className = 'form-msg err'; }
          fill2.disabled = false;
        };
        fill2.addEventListener('click', go);
        q('[data-sc-order]').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      }
    }

    // ----- Options dialog -----
    function openOptions() {
      const o = opts(), R = rates(), dlg = document.createElement('dialog'); dlg.className = 'sc-dlg';
      const hid = new Set(o.hidden || []), codes = sortedCodes(R), ni = (n, v, extra = '') => `<input name="${n}" type="number"${/ min=/.test(extra) ? '' : ' min="0"'} step="0.01" inputmode="decimal" value="${esc(v ?? '')}"${extra}>`;
      const ratesRows = codes.map(c => `<div class="sc-rrow" data-code="${c}"><div class="sc-rname"><b>${esc(T(label(c)))}</b>${R[c].edited ? `<small>${T('edited')}</small>` : ''}</div>${KINDS.map(k => `<label><small>${T(k === 'general' ? 'General' : k === 'battery' ? 'Battery' : 'Cosmetics')}</small>${ni(`r_${c}_${k}`, R[c].base[k], ' max="200" aria-label="' + esc(T(KIND_LABEL[k])) + ' ' + c + '"')}</label>`).join('')}<button type="button" class="btn btn-sm sc-hide" data-hide="${c}" aria-pressed="${hid.has(c)}">${T(hid.has(c) ? 'Hidden' : 'Shown')}</button></div>`).join('');
      dlg.innerHTML = `<form class="sc-dbox" novalidate><div class="sc-dhead"><h3>${T('Calculator options')}</h3><button type="button" class="btn btn-sm btn-ghost" data-od-close aria-label="${esc(T('Close'))}">×</button></div>
        <div class="sc-dbody">
        <section><h4>${T('Rates per country')}</h4><p class="sc-empty">${T('$ per kg, normal rates. The peak surcharge is added on top. A hidden country is not offered in the calculator.')}</p><div class="sc-rates">${ratesRows}</div><button type="button" class="btn btn-sm" data-od-add>${T('+ Add destination')}</button></section>
        <section><h4>${T('Fees')}</h4><div class="form-grid">
          <label class="field"><span>${T('Registration fee (USD)')}</span>${ni('registration', o.registration, ' max="100"')}</label>
          <label class="field"><span>${T('EU tax (USD)')}</span>${ni('euTax', o.euTax, ' max="100"')}</label>
          <label class="field"><span>${T('Size divisor')} <small>${T('cm³ per kg. Empty = the standard value.')}</small></span><input name="divisor" type="number" min="1000" max="20000" step="1" inputmode="numeric" value="${esc(o.divisor ?? '')}" placeholder="${esc(o.divisorEffective)}"></label>
          <label class="field"><span>${T('Rounding')}</span><select name="rounding"><option value="none"${o.rounding === 'none' ? ' selected' : ''}>${T('No rounding')}</option><option value="up50"${o.rounding === 'up50' ? ' selected' : ''}>${T('Up to the next $0.50')}</option><option value="up1"${o.rounding === 'up1' ? ' selected' : ''}>${T('Up to the next $1')}</option></select></label></div></section>
        <section><h4>${T('Estimates')}</h4><p class="sc-empty">${T('Used when the weight is empty or the item is soft. Estimated weight = size × density, shown as a range of ±25%.')}</p><div class="form-grid">
          <label class="field"><span>${T('Light / soft density (g/cm³)')}</span>${ni('densityLight', o.densityLight, ' min="0.01" max="3"')}</label>
          <label class="field"><span>${T('Medium density (g/cm³)')}</span>${ni('densityMedium', o.densityMedium, ' min="0.01" max="3"')}</label>
          <label class="field"><span>${T('Heavy density (g/cm³)')}</span>${ni('densityHeavy', o.densityHeavy, ' min="0.01" max="3"')}</label>
          <label class="field"><span>${T('Squeezed-bag factor')} <small>${T('share of the product size, 0.05 to 1')}</small></span>${ni('packSoft', o.packSoft, ' min="0.05" max="1"')}</label>
          <label class="field"><span>${T('Vacuum-pack factor')} <small>${T('share of the product size, 0.05 to 1')}</small></span>${ni('packVacuum', o.packVacuum, ' min="0.05" max="1"')}</label>
          <label class="check-row full"><input type="checkbox" name="sizeBased"${o.sizeBased !== false ? ' checked' : ''}><span>${T('Use weight by box size')} <small>${T('turn off for lines that charge the real weight only')}</small></span></label></div></section>
        <section><h4>${T('Currency rates')}</h4><p class="sc-empty">${T('US dollars for 1 unit of the currency. Used to turn a listing price into dollars.')}</p><div class="form-grid">
          ${FX_NAMES.map(([c, n]) => `<label class="field"><span>${T(n)}</span><input name="fx_${c}" type="number" min="0.0001" max="100" step="any" inputmode="decimal" value="${esc((o.fx || {})[c] ?? '')}"></label>`).join('')}
          <label class="check-row full"><input type="checkbox" name="fxAuto"${o.fxAuto !== false ? ' checked' : ''}><span>${T('Update the rates automatically once a day')} <small>${T('From a free public source. A rate you type here is kept for a day.')}</small></span></label></div></section>
        <section><h4>${T('Peak / season surcharge')}</h4><div class="form-grid">
          <label class="check-row full"><input type="checkbox" name="peakOn"${o.peakOn ? ' checked' : ''}><span>${T('Peak surcharge is on')}</span></label>
          <label class="field"><span>${T('Extra per kg (USD)')} <small>${T('added on the built-in countries, not on countries you added')}</small></span>${ni('peakPerKg', o.peakPerKg, ' max="50"')}</label>
          <label class="field"><span>${T('Starts on')} <small>${T('optional')}</small></span><input name="peakFrom" type="date" value="${esc(o.peakFrom || '')}"></label>
          <label class="field"><span>${T('Normal rates are back on')}</span><input name="peakUntil" type="date" value="${esc(o.peakUntil || '')}"></label></div></section>
        ${admin ? `<section><h4>${T('Our fee')}</h4><label class="field"><span>${T('Our fee in “Client pays” (USD)')} <small>${T('Empty = the fee per order in Fees & settings')}</small></span>${ni('ourFee', o.ourFee, ' max="100" placeholder="' + esc(String(Number.isFinite(cfg.fee && cfg.fee()) && o.ourFee == null ? cfg.fee() : '')) + '"')}</label></section>` : ''}
        </div>
        <p class="form-msg" data-od-msg role="alert"></p>
        <div class="sc-dact"><button type="submit" class="btn btn-primary">${T('Save options')}</button><button type="button" class="btn" data-od-close>${T('Cancel')}</button></div></form>`;
      const f = dlg.querySelector('form'), close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
      dlg.addEventListener('click', e => {
        if (e.target === dlg || e.target.closest('[data-od-close]')) { close(); return; }
        const hb = e.target.closest('[data-hide]'); if (hb) { const c = hb.dataset.hide; if (hid.has(c)) hid.delete(c); else hid.add(c); hb.setAttribute('aria-pressed', String(hid.has(c))); hb.textContent = T(hid.has(c) ? 'Hidden' : 'Shown'); return; }
        if (e.target.closest('[data-od-add]')) { close(); const b = el.querySelector('[data-dest-open]'); if (b) { const df = el.querySelector('[data-dest-form]'); if (df.hidden) b.click(); df.scrollIntoView({ block: 'center' }); } }
      });
      f.addEventListener('submit', async e => {
        e.preventDefault(); const m = dlg.querySelector('[data-od-msg]'), b = f.querySelector('[type=submit]'); m.textContent = ''; b.disabled = true;
        const body = { registration: f.registration.value, euTax: f.euTax.value, divisor: f.divisor.value.trim() === '' ? null : f.divisor.value, rounding: f.rounding.value, peakOn: f.peakOn.checked, peakPerKg: f.peakPerKg.value, peakFrom: f.peakFrom.value, peakUntil: f.peakUntil.value, hidden: [...hid], densityLight: f.densityLight.value, densityMedium: f.densityMedium.value, densityHeavy: f.densityHeavy.value, packSoft: f.packSoft.value, packVacuum: f.packVacuum.value, sizeBased: f.sizeBased.checked, fx: Object.fromEntries(FX_NAMES.filter(([c]) => f['fx_' + c]).map(([c]) => [c, f['fx_' + c].value])), fxAuto: f.fxAuto.checked, rates: {} };
        if (admin) body.ourFee = f.ourFee.value.trim() === '' ? null : f.ourFee.value;
        for (const c of codes) { const row = {}; let changed = false; for (const k of KINDS) { row[k] = f[`r_${c}_${k}`].value; if (Number(row[k]) !== R[c].base[k]) changed = true; } if (changed) body.rates[c] = row; }
        try { adopt(await api('/options', 'POST', body)); close(); draw(); }
        catch (ex) { m.textContent = ex.message; b.disabled = false; }
      });
      document.body.append(dlg); dlg.showModal();
    }

    draw(); importOld().then(loadShared);
    return { redraw: draw, setData(d) { cfg.data = d; draw(); } };
  }

  window.DLShip = { quote, shrink, mount };
})();
