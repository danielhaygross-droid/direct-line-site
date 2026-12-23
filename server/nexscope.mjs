// 1688 data for the shipping calculator (Erwin + Daniel, 17 Dec 2026: "the correct price and the actual weight, not just estimated").
// Nexscope reads 1688 for us: every option's real price (CNY), the seller's package weight and box size, and a photo search.
// The key comes only from process.env.NEXSCOPE_API_KEY and is never logged or returned. Tests replace `hooks.fetch`.
import { hooks, cleanListing, DEFAULT_MODEL } from './listing-reader.mjs';

const BASE = 'https://api.nexscope.ai/alibaba1688/', TIMEOUT_MS = 20000;
// 1688 sorts photo results by sales, not by likeness (tested 17 Dec: the exact stand came 15th of 20), so we ask for 20
// (same 10 credits as 6) and let Gemini put the same product first; the screen then shows the best PHOTO_SHOWN.
export const PHOTO_MATCHES = 20, PHOTO_SHOWN = 8, MAX_PHOTO_B64 = 2_000_000;
export const NEXSCOPE_MSG = {
  nokey: 'The 1688 reader is not set up yet (NEXSCOPE_API_KEY missing in Vercel).',
  setup: 'The 1688 reader is not set up correctly (check NEXSCOPE_API_KEY in Vercel).',
  busy: 'The 1688 reader is busy right now. Try again in a minute or fill in by hand.',
  credits: 'The 1688 reader has run out of credits. Fill in by hand for now.',
  creditsAdmin: 'The 1688 reader has run out of credits. Fill in by hand for now. Top up the Nexscope account.',
  // the link was read from the page instead (no real package weight there): said next to the result
  warn: 'The 1688 reader did not answer, so the real 1688 package weight is missing. Check the weight by hand.',
  warnCredits: 'The 1688 reader has run out of credits, so the real 1688 package weight is missing. Check the weight by hand.',
  warnCreditsAdmin: 'The 1688 reader has run out of credits, so the real 1688 package weight is missing. Check the weight by hand. Top up the Nexscope account.',
  none: 'No 1688 products found for this photo. Try a clearer photo of the product alone.',
};
export const nexscopeReady = () => !!process.env.NEXSCOPE_API_KEY;

// detail.1688.com/offer/123.html, m.1688.com/offer/123.html, or ?offerId=123 on any 1688 page.
export function offerIdOf(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (!/(^|\.)1688\.com$/i.test(u.hostname)) return null;
  const m = /\/offer\/(\d{6,20})\.html/.exec(u.pathname) || /^(\d{6,20})$/.exec(u.searchParams.get('offerId') || '');
  return m ? m[1] : null;
}

// 20 Dec 2026: every failure said "busy" while the real cause was 0 Nexscope credits. Now the reason is logged (never the key)
// and an empty account says so. shortcut: Nexscope's own credit error code is not known to us, so its message is matched by words; add the code once the logs show it.
const NO_CREDITS = /credit|quota|balance|insufficient|余额|额度|积分|点数/i;
async function call(path, body, retry = true) {
  const key = process.env.NEXSCOPE_API_KEY;
  if (!key) return { ok: false, error: NEXSCOPE_MSG.nokey };
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let status, j;
  try {
    const res = await hooks.fetch(BASE + path, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    status = res.status; j = await res.json().catch(() => null);
    if (res.ok && j && j.code === 0 && j.data) return { ok: true, data: j.data };
  } catch (e) { status = e?.name === 'AbortError' ? 'timeout' : 'network error'; } finally { clearTimeout(timer); }
  const msg = j?.msg ?? j?.message;
  console.warn('nexscope failed:', path, status, j?.code, msg);
  if (status === 'timeout' && retry) return call(path, body, false);
  if ([401, 403].includes(status)) return { ok: false, error: NEXSCOPE_MSG.setup };
  if ([402, 429].includes(status) || (j && j.code !== 0 && NO_CREDITS.test(String(msg ?? '')))) return { ok: false, error: NEXSCOPE_MSG.credits };
  return { ok: false, error: NEXSCOPE_MSG.busy };
}

const n = v => { const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(x) && x > 0 ? x : null; };
// One piece is what one store order costs (dropshipping), so that price wins over the wholesale (2+) price.
const skuPrice = s => n(s?.fenxiaoPriceInfo?.onePiecePrice) ?? n(s?.consignPrice) ?? n(s?.retailPrice) ?? n(s?.price);
// The seller's weighed / written package weight only; aiWeight is Nexscope's guess, so it is never used.
const realKg = d => n(d?.officialWeight) ?? n(d?.weight);
const dimsOf = d => (n(d?.length) && n(d?.width) && n(d?.height) ? [n(d.length), n(d.width), n(d.height)] : null);

// productDetail data -> the same listing shape Gemini gives (cleanListing validates and clamps it), so the calculator needs no new path.
export function detailToListing(d) {
  const ship = d?.shippingInfo || {}, byId = new Map((ship.skuShippingDetails || []).map(x => [String(x.skuId), x]));
  const variants = (d?.skuList || []).map(s => {
    const sh = byId.get(String(s.skuId));
    const name = (s.attributes || []).map(a => String(a.valueTrans || a.value || '').trim()).filter(Boolean).join(' / ') || String(s.cargoNumber || s.specId || '');
    return { name, price: skuPrice(s), sizeCm: dimsOf(sh), weightKg: realKg(sh) };
  });
  const prices = variants.map(v => v.price).filter(Boolean);
  const first = variants.find(v => v.price === Math.min(...prices)) || variants[0] || {};
  const price = prices.length ? Math.min(...prices) : n(d?.saleInfo?.fenxiaoSaleInfo?.onePiecePrice) ?? n(d?.saleInfo?.retailPrice) ?? n(d?.saleInfo?.priceRanges?.[0]?.price); // one-option offers have no skuList: the price is in priceRanges (18 Dec, a ¥97 mouse base read as no price)
  return cleanListing({
    title: d?.subjectTrans || d?.subject || '', price, currency: 'CNY', variants,
    packageWeightKg: realKg(ship) ?? first.weightKg ?? null, packageSizeCm: first.sizeCm || (ship.skuShippingDetails || []).map(dimsOf).find(Boolean) || null,
    material: 'unknown', packing: 'unknown', productType: 'general', notes: '',
  });
}

export async function productDetail(offerId) {
  const r = await call('productDetail', { offerId: String(offerId) });
  return r.ok ? { ok: true, listing: detailToListing(r.data) } : r;
}

// ---------- Gemini looks at the pictures (Erwin, 17 Dec 2026: "I want the calculator to find it") ----------
// Without a Gemini key, or when Gemini fails, the photo search still works: no crop and 1688's own order.
// ms: comparing 21 pictures takes longer than one (17 Dec live: the ranking timed out and 1688's sales order was shown).
// Gemini answers 503 (busy) or 429 at busy times: 17 Dec every photo search failed with HTTP 503, so the photo was never compared.
// So a busy answer is tried again after a short wait, then once on the backup model. geminiJson.why = the last failure in plain
// words (no key or data), sent back with unranked photo results. shortcut: one shared value per server instance, fine for a few users.
const BACKUP_MODEL = 'gemini-flash-latest', BUSY = new Set([429, 500, 503]);
async function geminiJson(parts, schema, ms = TIMEOUT_MS) {
  const key = process.env.GEMINI_API_KEY; if (!key) return null;
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL, tries = [model, model, BACKUP_MODEL].filter((m, i, a) => i < 2 || m !== a[0]);
  for (let i = 0; i < tries.length; i++) {
    if (i) await new Promise(r => setTimeout(r, 1500));
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await hooks.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(tries[i])}:generateContent`, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema } }) });
      if (!res.ok) {
        const m = String((await res.json().catch(() => null))?.error?.message || '').replace(/\s+/g, ' ').slice(0, 100);
        geminiJson.why = `HTTP ${res.status}${m ? ': ' + m : ''}`; console.warn('gemini failed:', tries[i], geminiJson.why);
        if (BUSY.has(res.status)) continue; return null;
      }
      const d = await res.json(), c = d?.candidates?.[0], g = JSON.parse(c?.content?.parts?.map(p => p?.text || '').join('') || 'null');
      if (!g) { geminiJson.why = `no answer (${String(c?.finishReason || d?.promptFeedback?.blockReason || 'empty').slice(0, 40)})`; console.warn('gemini failed:', geminiJson.why); }
      return g;
    } catch (e) { geminiJson.why = e?.name === 'AbortError' ? `timeout ${ms / 1000} s` : 'bad answer'; console.warn('gemini failed:', geminiJson.why); return null; } finally { clearTimeout(timer); }
  }
  return null;
}
// Erwin, 17 Dec 2026: the listing gives the product's weight (or the seller's box); the parcel weighs more once it is packed for the
// trip abroad (Ye: a 1 kg stand ships as 1.5 kg). Gemini judges the extra kg from what the product is; 0 when it can't.
export async function packagingKg(f) {
  const w = f.weight?.kg ?? (f.variants || []).find(v => v.weightKg)?.weightKg;
  if (!(w > 0) && !f.size) return { kg: 0 };
  const g = await geminiJson([{ text: 'A forwarder in China ships one of this product to a customer abroad by air. Estimate how many kg the packing adds on top of the weight below: the outer carton, bubble wrap and filler, plus the retail box when the weight is only the product\'s own. Fragile, bulky or awkwardly shaped items need more. Example: a metal tablet stand listed at 1 kg ships at about 1.5 kg (extraKg 0.5). reason: one short sentence in English.\n'
    + `Product: ${f.title || ''}\nType: ${f.category || ''}, material: ${f.material || ''}\nWeight: ${w > 0 ? `${w} kg (${f.weight?.of || 'product'})` : 'not given'}\nSize: ${f.size ? `${f.size.cm.join(' x ')} cm (${f.size.of})` : 'not given'}` }],
  { type: 'OBJECT', properties: { extraKg: { type: 'NUMBER' }, reason: { type: 'STRING' } }, required: ['extraKg', 'reason'] });
  const kg = Number(g?.extraKg);
  if (!(kg > 0) || kg > Math.max(2, (w || 0) * 2)) return { kg: 0 }; // nonsense answers are ignored
  return { kg: Math.round(kg * 100) / 100, reason: String(g.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200) };
}
const MIME = { '/9j/': 'image/jpeg', iVBOR: 'image/png', UklGR: 'image/webp', R0lGO: 'image/gif' };
const b64Part = b64 => { const k = Object.keys(MIME).find(p => b64.startsWith(p)); return k ? { inlineData: { mimeType: MIME[k], data: b64 } } : null; };
// Only 1688's own picture server is opened by our server (the photo results), never a link someone typed.
async function picturePart(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !/(^|\.)alicdn\.com$/i.test(u.hostname)) return null;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await hooks.fetch(url, { signal: ctl.signal });
    const buf = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    return buf && buf.length <= 1_500_000 ? b64Part(buf.toString('base64')) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
// The small picture 1688 serves for lists (…jpg_220x220.jpg), the full one if that fails.
const thumbPart = async url => (/\.(jpe?g|png)$/i.test(url) && await picturePart(url + '_220x220.jpg')) || picturePart(url);

// A 1688 search word from Gemini or the screen: a few Chinese characters only.
const cleanKeyword = k => (typeof k === 'string' && /^[㐀-鿿]{2,8}$/.test(k.trim()) ? k.trim() : '');
// What Gemini sees in the photo: box = the product for sale (0-1000, Gemini's own scale), or null when the photo is already
// mostly the product; keyword = the kind of product in Chinese. Tested 17 Dec on Daniel's iPad stand: a WhatsApp screenshot matched
// screen protectors, the stand alone matched the stand; and only with the word 平板支架 did 1688 return the stand for the screenshot.
async function productLook(part) {
  const g = await geminiJson([{ text: 'This is a photo or a screenshot of a product for sale (it may show a shop page, text, buttons, prices or small thumbnails). Find the one main product being sold, together with anything shown attached to it, and give its bounding box as box_2d = [ymin, xmin, ymax, xmax] on a 0-1000 scale. Also give keyword: the short, common Chinese name (2 to 4 characters) a 1688 seller would use for this kind of product, for example 平板支架 for a tablet stand or 毛巾架 for a towel rack. Name the product being sold, not the item it holds or shows. Give brand: the brand name printed on the product or named in its title, in Latin letters as written (for example Satechi), or an empty string when it has none or you are not sure. Give price and currency: the selling price shown for this product on the page (the main price, not a crossed-out or coupon price), with currency CNY for ¥ or 元 and USD for $, or price 0 and an empty currency when no price is shown. Give options: the names of the choices the page offers for this product (colour, size, model, plug and so on, for example 红樱桃 USB-C), each one exactly as written, at most 12, or an empty list when no choices are shown.' }, part],
    { type: 'OBJECT', properties: { box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } }, keyword: { type: 'STRING' }, brand: { type: 'STRING' }, price: { type: 'NUMBER' }, currency: { type: 'STRING' }, options: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['box_2d', 'keyword', 'brand', 'price', 'currency', 'options'] });
  const b = g?.box_2d, keyword = cleanKeyword(g?.keyword), look = cleanLook(g);
  if (!Array.isArray(b) || b.length !== 4 || !b.every(v => Number.isInteger(v) && v >= 0 && v <= 1000)) return { box: null, keyword, look };
  const [y0, x0, y1, x1] = b, h = y1 - y0, w = x1 - x0;
  return { box: h >= 80 && w >= 80 && h * w < 0.7 * 1e6 ? b : null, keyword, look }; // tiny boxes are noise; over 70% of the photo is not worth a crop
}
// Brand and price read from the photo (Satechi hub, 18 Dec: 1688 only had ¥37 copies, Ye priced the real one at ¥528 on Tmall).
// The screen sends it back with the cropped photo, so it is checked again here.
const cleanBrand = v => (typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9 &.'+-]{1,29}$/.test(v.trim()) && !/^(none|unknown|n\/?a|generic|no brand)$/i.test(v.trim()) ? v.trim() : '');
function cleanLook(g) {
  const brand = cleanBrand(g?.brand), cur = ['CNY', 'USD'].includes(g?.currency) ? g.currency : '', price = cur && Number.isFinite(g?.price) && g.price > 0 && g.price < 1e6 ? Math.round(g.price * 100) / 100 : 0;
  const options = [...new Set((Array.isArray(g?.options) ? g.options : []).filter(o => typeof o === 'string').map(o => o.trim()).filter(o => o && o.length <= 60 && !/[<>]/.test(o)))].slice(0, 12);
  return { brand, ...(price ? { price, currency: cur } : {}), ...(options.length > 1 ? { options } : {}) };
}
// A branded product is the same item only when the 1688 title names that brand: same-looking offers without it are copies.
const namesBrand = (title, brand) => !brand || title.toLowerCase().includes(brand.toLowerCase());
const toMatches = r => (r.ok ? r.data.products || [] : []).filter(p => /^\d{6,20}$/.test(String(p.offerId))).slice(0, PHOTO_MATCHES).map(p => ({
  offerId: String(p.offerId), title: String(p.title || '').replace(/\s+/g, ' ').trim().slice(0, 160), price: n(p.consignPrice) ?? n(p.price),
  image: /^https:\/\//.test(String(p.imageUrl || '')) ? String(p.imageUrl) : /^\/\//.test(String(p.imageUrl || '')) ? 'https:' + p.imageUrl : '', sales: Number(p.salesQuantity) || 0,
}));

// Gemini compares the photo with each 1688 picture: the same product first (same: true), then the most alike.
async function rankMatches(part, matches) {
  const thumbs = await Promise.all(matches.map(m => (m.image ? thumbPart(m.image) : null)));
  const idx = thumbs.map((t, i) => (t ? i : -1)).filter(i => i >= 0);
  if (!idx.length) { geminiJson.why = 'no 1688 pictures could be opened'; return null; }
  const g = await geminiJson([{ text: `Picture A is the product a customer wants. Products 0 to ${idx.length - 1} are offers on a wholesale site. List in "same" the products that are the SAME item as picture A (same design and shape; colour, angle, background, logo and brand may differ), best first. List in "order" all products from most to least alike to picture A. Judge by the build, not the product type alone: the overall shape and size, how it connects or is held (for example a cable versus plugs fixed to the body), and the number and layout of ports, buttons, arms or parts. A product of the same type but a different build comes after every product with the same build.` },
    { text: 'Picture A:' }, part, ...idx.flatMap((i, k) => [{ text: `Product ${k}:` }, thumbs[i]])],
  { type: 'OBJECT', properties: { same: { type: 'ARRAY', items: { type: 'INTEGER' } }, order: { type: 'ARRAY', items: { type: 'INTEGER' } } }, required: ['same', 'order'] }, 45000);
  if (!g) return null;
  const pick = v => (Array.isArray(v) ? v.filter(k => Number.isInteger(k) && k >= 0 && k < idx.length).map(k => idx[k]) : []);
  const same = new Set(pick(g.same)), seen = new Set();
  return [...same, ...pick(g.order), ...matches.keys()].filter(i => !seen.has(i) && seen.add(i)).map(i => ({ ...matches[i], same: same.has(i) }));
}

// Photo -> the closest 1688 products. image: a data: URL / plain base64 (the screen shrinks the photo first) or an https image link.
// A photo that is mostly not the product comes back as { crop, keyword } once: the screen cuts it out and sends it again with
// cropped: true and the keyword. When Gemini finds no same product in the 20, 1688 is asked once more with the keyword (10 credits).
export async function photoSearch(image, { cropped = false, keyword = '', look: lk = null } = {}) {
  const raw = String(image || '').trim(), body = { pageSize: PHOTO_MATCHES };
  let part = null, kw = cleanKeyword(keyword), look = cleanLook(lk);
  if (/^https:\/\/\S+$/i.test(raw) && raw.length <= 2000) body.imageUrl = raw;
  else {
    const b64 = raw.replace(/^data:image\/(png|jpe?g|webp|gif);base64,/i, '');
    if (!b64 || b64.length > MAX_PHOTO_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: 'Choose a photo (JPG, PNG or WEBP) or paste an image link that starts with https://' };
    body.imageBase64 = b64; part = b64Part(b64);
  }
  if (part && !cropped) { const l = await productLook(part); kw = l.keyword; look = l.look; if (l.box) return { ok: true, crop: l.box, keyword: kw, look }; }
  const r = await call('imageSearch', body);
  if (!r.ok) return r;
  const all = toMatches(r);
  if (!all.length) return { ok: false, error: NEXSCOPE_MSG.none };
  if (!part && body.imageUrl && process.env.GEMINI_API_KEY) part = await picturePart(raw); // a Taobao/1688 picture link (alicdn only)
  const branded = r => r && r.map(m => (m.same && !namesBrand(m.title, look.brand) ? { ...m, same: false } : m));
  let ranked = branded(part && process.env.GEMINI_API_KEY ? await rankMatches(part, all) : null);
  if (ranked && kw && !ranked.some(m => m.same)) {
    const more = toMatches(await call('imageSearch', { ...body, keyword: kw })).filter(m => !all.some(a => a.offerId === m.offerId));
    const rk = branded(more.length ? await rankMatches(part, more) : null);
    if (rk && rk.some(m => m.same)) ranked = [...rk.filter(m => m.same), ...ranked, ...rk.filter(m => !m.same)];
  }
  return ranked ? { ok: true, ranked: true, look, matches: ranked.slice(0, PHOTO_SHOWN) } : { ok: true, look, matches: all, ...(part && process.env.GEMINI_API_KEY ? { unranked: geminiJson.why || 'unknown' } : {}) };
}
