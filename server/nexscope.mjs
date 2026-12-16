// 1688 data for the shipping calculator (Erwin + Daniel, 17 Dec 2026: "the correct price and the actual weight, not just estimated").
// Nexscope reads 1688 for us: every option's real price (CNY), the seller's package weight and box size, and a photo search.
// The key comes only from process.env.NEXSCOPE_API_KEY and is never logged or returned. Tests replace `hooks.fetch`.
import { hooks, cleanListing } from './listing-reader.mjs';

const BASE = 'https://api.nexscope.ai/alibaba1688/', TIMEOUT_MS = 20000;
export const PHOTO_MATCHES = 6, MAX_PHOTO_B64 = 2_000_000;
export const NEXSCOPE_MSG = {
  nokey: 'The 1688 reader is not set up yet (NEXSCOPE_API_KEY missing in Vercel).',
  setup: 'The 1688 reader is not set up correctly (check NEXSCOPE_API_KEY in Vercel).',
  busy: 'The 1688 reader is busy right now. Try again in a minute or fill in by hand.',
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

async function call(path, body) {
  const key = process.env.NEXSCOPE_API_KEY;
  if (!key) return { ok: false, error: NEXSCOPE_MSG.nokey };
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await hooks.fetch(BASE + path, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    if ([401, 403].includes(res.status)) return { ok: false, error: NEXSCOPE_MSG.setup };
    if (!res.ok) return { ok: false, error: NEXSCOPE_MSG.busy };
    const j = await res.json();
    return j && j.code === 0 && j.data ? { ok: true, data: j.data } : { ok: false, error: NEXSCOPE_MSG.busy };
  } catch { return { ok: false, error: NEXSCOPE_MSG.busy }; } finally { clearTimeout(timer); }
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
  const price = prices.length ? Math.min(...prices) : n(d?.saleInfo?.fenxiaoSaleInfo?.onePiecePrice) ?? n(d?.saleInfo?.retailPrice);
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

// Photo -> the closest 1688 products. image: a data: URL / plain base64 (the screen shrinks the photo first) or an https image link.
export async function photoSearch(image) {
  const raw = String(image || '').trim(), body = { pageSize: PHOTO_MATCHES };
  if (/^https:\/\/\S+$/i.test(raw) && raw.length <= 2000) body.imageUrl = raw;
  else {
    const b64 = raw.replace(/^data:image\/(png|jpe?g|webp|gif);base64,/i, '');
    if (!b64 || b64.length > MAX_PHOTO_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: 'Choose a photo (JPG, PNG or WEBP) or paste an image link that starts with https://' };
    body.imageBase64 = b64;
  }
  const r = await call('imageSearch', body);
  if (!r.ok) return r;
  const matches = (r.data.products || []).filter(p => /^\d{6,20}$/.test(String(p.offerId))).slice(0, PHOTO_MATCHES).map(p => ({
    offerId: String(p.offerId), title: String(p.title || '').replace(/\s+/g, ' ').trim().slice(0, 160), price: n(p.consignPrice) ?? n(p.price),
    image: /^https:\/\//.test(String(p.imageUrl || '')) ? String(p.imageUrl) : /^\/\//.test(String(p.imageUrl || '')) ? 'https:' + p.imageUrl : '', sales: Number(p.salesQuantity) || 0,
  }));
  return matches.length ? { ok: true, matches } : { ok: false, error: NEXSCOPE_MSG.none };
}
