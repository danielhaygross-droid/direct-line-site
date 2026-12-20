// Public price estimate for the website (direct-line-supply.com, Erwin 20 Dec 2026: "send a link or photo, get a price").
// POST /api/public/estimate { url | image, country } -> { ok, low, high } in USD, nothing else.
// The visitor never sees where we buy, our fee or any split: the answer is the final range only, and every error is a code
// the website words itself. Limits: per visitor (IP, hashed) and for the whole site per day, counted before any paid call.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readListing, readOptions, shippingRatesFor, currentFx, SHIPPING_RATES } from './shipping.mjs';
import { nexscopeReady, productDetail, photoSearch, packagingKg } from './nexscope.mjs';
import { listingToFields } from './listing-reader.mjs';
import { clientIp } from './login-limit.mjs';
import jpeg from 'jpeg-js';

export const PER_VISITOR = 5, PER_DAY = 100, PREFIX = 'shipping_public:';
// The 10 countries on the supplier's sheet (no estimated or custom rates on the public site).
export const COUNTRIES = Object.keys(SHIPPING_RATES).filter(c => !SHIPPING_RATES[c].est);
export const ORIGINS = ['https://direct-line-supply.com', 'https://www.direct-line-supply.com'];
// Same math as both calculators (dist/p/ship-calc.js is the one copy; also loaded like this in tests/shipping-options.test.mjs).
// Loaded on first use, so a missing file can only break this route, never the rest of /api.
let shipCalc = null;
const DLShip = () => shipCalc || (shipCalc = (() => { const w = {}; new Function('window', readFileSync(new URL('../dist/p/ship-calc.js', import.meta.url), 'utf8'))(w); return w.DLShip; })());

const day = () => new Date().toISOString().slice(0, 10);
const r2 = v => Math.round(v * 100) / 100;

// One check for this visitor and for the site: true, or 'limit' / 'busy'. The visitor is counted first, so a visitor
// over their own limit never uses up the site's checks; a site refusal gives the visitor's check back. Old days are removed.
export async function takeCheck(DB, ip, salt) {
  const d = day(), who = createHash('sha256').update(String(salt || '') + '|' + ip).digest('hex').slice(0, 20), mine = `${PREFIX}${d}:${who}`;
  const bump = (key, max) => DB.prepare("INSERT INTO portal_settings (key, value) VALUES (?, '1') ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(portal_settings.value AS INTEGER) + 1 AS TEXT) WHERE CAST(portal_settings.value AS INTEGER) < ? RETURNING value").bind(key, max).first();
  if (!(await bump(mine, PER_VISITOR))) return 'limit';
  if (!(await bump(`${PREFIX}${d}:all`, PER_DAY))) {
    await DB.prepare('UPDATE portal_settings SET value = CAST(CAST(value AS INTEGER) - 1 AS TEXT) WHERE key = ?').bind(mine).run();
    return 'busy';
  }
  await DB.prepare('DELETE FROM portal_settings WHERE key LIKE ? AND key NOT LIKE ?').bind(PREFIX + '%', `${PREFIX}${d}:%`).run();
  return true;
}

// Calculator fields (listingToFields + pack) -> { low, high } "client pays" = product + shipping + our fee, like the admin's Client pays.
// Every option counts; a weight that was only estimated from the size gets the calculator's own 75%-125% band.
export function estimateRange(f, { rates, options, fee }, country) {
  const cat = ['general', 'battery', 'cosmetic'].includes(f.category) ? f.category : 'general', pack = (f.pack && f.pack.kg) || 0;
  const cfg = { rates, options }, dims = f.size ? f.size.cm : [];
  const base = { country, category: cat, lengthCm: dims[0], widthCm: dims[1], heightCm: dims[2], material: f.material, packing: f.packing };
  const opts = (f.variants || []).filter(v => v.usd != null || v.weightKg);
  const list = opts.length ? opts : [{ usd: f.price ? f.price.usd : null, weightKg: null }];
  const totals = [];
  for (const v of list) {
    const usd = v.usd ?? (f.price ? f.price.usd : null), kg = v.weightKg || (f.weight ? f.weight.kg : 0);
    if (usd == null) continue;
    const q = DLShip().quote(cfg, { ...base, weightKg: kg ? kg + pack : '' });
    if (!q) continue;
    totals.push(usd + q.total + fee);
    if (q.basis === 'estimate') for (const w of [q.estLow, q.estHigh]) { const e = DLShip().quote(cfg, { ...base, weightKg: w + pack }); if (e) totals.push(usd + e.total + fee); }
  }
  if (!totals.length) return null;
  return { low: Math.floor(Math.min(...totals)), high: Math.ceil(Math.max(...totals)) };
}

async function pricing(DB) {
  const options = await readOptions(DB), rates = await shippingRatesFor(DB, options);
  const div = Number((await DB.prepare("SELECT value FROM portal_settings WHERE key = 'volumetric_divisor'").first())?.value) || 6000;
  const per = Number((await DB.prepare("SELECT value FROM portal_settings WHERE key = 'commission_per_order'").first())?.value);
  const fee = options.ourFee != null ? Number(options.ourFee) : Number.isFinite(per) ? per : 2; // same as the admin's "Client pays"
  return { rates, options: { ...options, divisorEffective: options.divisor || div }, fee: r2(fee) };
}

// Cut box [y0, x0, y1, x1] (0-1000) out of a JPEG data URL / base64 -> base64 JPEG, or null when it isn't a JPEG we can read.
export function cropJpeg(image, box) {
  try {
    const src = jpeg.decode(Buffer.from(String(image).replace(/^data:image\/jpe?g;base64,/i, ''), 'base64'), { maxMemoryUsageInMB: 64 });
    const [y0, x0, y1, x1] = box.map(v => Math.min(1000, Math.max(0, Number(v) || 0)));
    const sx = Math.floor(src.width * x0 / 1000), sy = Math.floor(src.height * y0 / 1000), w = Math.floor(src.width * (x1 - x0) / 1000), h = Math.floor(src.height * (y1 - y0) / 1000);
    if (w < 16 || h < 16) return null;
    const data = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) src.data.copy(data, y * w * 4, ((sy + y) * src.width + sx) * 4, ((sy + y) * src.width + sx + w) * 4);
    return jpeg.encode({ data, width: w, height: h }, 85).data.toString('base64');
  } catch { return null; }
}

// A photo: the best 1688 match (Gemini's "same product" first), read like a 1688 link. A screenshot is cut to the product here
// (the portal calculator does it in the browser), so the visitor makes one call and never sees the crop hints.
async function fromPhoto(DB, b) {
  let r = await photoSearch(b.image);
  if (r.ok && r.crop) r = await photoSearch(cropJpeg(b.image, r.crop) || b.image, { cropped: true, keyword: r.keyword, look: r.look });
  if (!r.ok || r.crop) return { error: 'read' };
  const top = (r.matches || []).find(m => m.same) || (r.matches || [])[0];
  if (!top || !top.offerId) return { error: 'read' };
  const d = await productDetail(top.offerId);
  if (!d.ok) return { error: 'read' };
  const { fx } = await currentFx(DB, await readOptions(DB));
  const fields = listingToFields(d.listing, fx); fields.pack = await packagingKg(fields);
  return { fields };
}

const cors = origin => (ORIGINS.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } : {});
const out = (data, status, origin) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(origin) } });

export async function routePublicEstimate(request, DB, env) {
  const origin = request.headers.get('origin') || '';
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (request.method !== 'POST') return out({ ok: false, error: 'input' }, 405, origin);
  if (!ORIGINS.includes(origin)) return out({ ok: false, error: 'input' }, 403, origin);
  if (!DB) return out({ ok: false, error: 'busy' }, 503, origin);
  const b = (await request.json().catch(() => null)) || {}, country = String(b.country || '').toUpperCase();
  const url = typeof b.url === 'string' ? b.url.trim().slice(0, 4000) : '', image = typeof b.image === 'string' ? b.image : '';
  if (!COUNTRIES.includes(country) || (await readOptions(DB)).hidden.includes(country) || (!url && !image)) return out({ ok: false, error: 'input' }, 400, origin);
  if (image && !nexscopeReady()) return out({ ok: false, error: 'busy' }, 503, origin);
  const took = await takeCheck(DB, clientIp(request), env.APP_SESSION_SECRET);
  if (took !== true) return out({ ok: false, error: took }, 429, origin);
  try {
    let fields;
    if (image) {
      const p = await fromPhoto(DB, b);
      if (p.error) return out({ ok: false, error: p.error }, 200, origin);
      fields = p.fields;
    } else {
      const r = await readListing(DB, { url }, { public: true });
      if (!r.ok) return out({ ok: false, error: /not set up/.test(r.error || '') ? 'busy' : 'read' }, 200, origin);
      fields = r.fields;
    }
    const range = estimateRange(fields, await pricing(DB), country);
    return range ? out({ ok: true, ...range }, 200, origin) : out({ ok: false, error: 'read' }, 200, origin);
  } catch (e) {
    console.error('Public estimate failed', e && e.message);
    return out({ ok: false, error: 'busy' }, 500, origin);
  }
}
