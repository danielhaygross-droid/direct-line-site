// Shipping rates + the smart calculator behind both portals (admin Fees & settings, supplier Calculator).
// Base table, the peak surcharge, custom destinations, the calculator Options (registration fee, EU tax, size divisor,
// rounding, peak dates, edited / hidden rates, admin-only "our fee"), saved presets and the change log.
// Everything lives in portal_settings; the constants below are the defaults, so nothing changes until someone edits.
// STRICT: a supplier login never gets our fee / markup / "client pays" / profit (see supplierSafe + tests/shipping-options.test.mjs).

import { hooks, FX_DEFAULTS, DEFAULT_MODEL, MESSAGES, MAX_PASTED, listingUrlError, productUrl, fetchListingHtml, fetchListingViaReader, shareLinkTarget, taobaoItemUrl, taobaoShareTarget, isTaobaoLoginText, TAOBAO_LOGIN_ERR, COPY_BAD, looksBlocked, pageToText, callGemini, cleanListing, listingToFields } from './listing-reader.mjs';
import { nexscopeReady, offerIdOf, productDetail, photoSearch, packagingKg, NEXSCOPE_MSG } from './nexscope.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const now = () => Math.floor(Date.now() / 1000);
const r2 = v => Math.round(Number(v) * 100) / 100;

export const SHIPPING_RATES = {
    US: { name: 'United States', general: 18, battery: 20, cosmetic: 23 },
    UK: { name: 'United Kingdom', general: 10, battery: 12, cosmetic: 15 },
    CA: { name: 'Canada', general: 15, battery: 17, cosmetic: 20 },
    AU: { name: 'Australia', general: 15, battery: 17, cosmetic: 20 },
    DE: { name: 'Germany', general: 10, battery: 12, cosmetic: 15, eu: true },
    IT: { name: 'Italy', general: 10, battery: 12, cosmetic: 15, eu: true },
    FR: { name: 'France', general: 13, battery: 15, cosmetic: 17, eu: true },
    ES: { name: 'Spain', general: 15, battery: 17, cosmetic: 20, eu: true },
    NL: { name: 'Netherlands', general: 15, battery: 17, cosmetic: 20, eu: true },
    IL: { name: 'Israel', general: 18, battery: 20, cosmetic: 22 },
    // Not on the supplier's sheet yet. Estimated from the supplier's own rates:
    // EU countries use the highest EU level (+ EU tax); non-EU Europe uses the UK level.
    AT: { name: 'Austria', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    BE: { name: 'Belgium', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    BG: { name: 'Bulgaria', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    CZ: { name: 'Czechia', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    DK: { name: 'Denmark', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    LV: { name: 'Latvia', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    PL: { name: 'Poland', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    PT: { name: 'Portugal', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    SK: { name: 'Slovakia', general: 15, battery: 17, cosmetic: 20, eu: true, est: true },
    CH: { name: 'Switzerland', general: 10, battery: 12, cosmetic: 15, est: true },
    NO: { name: 'Norway', general: 10, battery: 12, cosmetic: 15, est: true },
  };
// Q4 peak (supplier, 1 Dec 2026): +$1 per kg on every country and product type, back to SHIPPING_RATES in January.
// The calculators get the rates of the moment (shippingRatesNow); the base table above stays the normal rates.
export const SHIPPING_PEAK = { perKg: 1, until: Date.UTC(2027, 0, 1) / 1000, label: 'Q4 peak' };
// Extra destinations (portal_settings 'custom_shipping_rates', JSON). The real rate is typed in, so the peak is NOT added to these.
// Same country list as MORE_COUNTRIES in dist/p/common.js.
export const CUSTOM_RATES_KEY = 'custom_shipping_rates';
export const CUSTOM_COUNTRIES = {
  JP: 'Japan', KR: 'South Korea', SG: 'Singapore', HK: 'Hong Kong', AE: 'United Arab Emirates', SA: 'Saudi Arabia', TR: 'Turkey', IN: 'India', TH: 'Thailand', MY: 'Malaysia',
  NZ: 'New Zealand', ZA: 'South Africa', MX: 'Mexico', BR: 'Brazil', SE: 'Sweden', FI: 'Finland', IE: 'Ireland', GR: 'Greece', RO: 'Romania', HU: 'Hungary',
  HR: 'Croatia', SI: 'Slovenia', LT: 'Lithuania', EE: 'Estonia', LU: 'Luxembourg', CY: 'Cyprus', MT: 'Malta', IS: 'Iceland', UA: 'Ukraine', RS: 'Serbia',
};
const KINDS = ['general', 'battery', 'cosmetic'];
const knownCode = c => !!(SHIPPING_RATES[c] || CUSTOM_COUNTRIES[c]);

// ---------- Options (defaults = what the calculator did before there were Options) ----------
export const FX_META_KEY = 'shipping_fx_meta', READS_PREFIX = 'shipping_reads:', READS_PER_DAY = 100;
export const OPTIONS_KEY = 'shipping_options', PRESETS_KEY = 'shipping_presets', LOG_KEY = 'shipping_log', ACK_KEY = 'shipping_log_ack';
const isoDay = unix => new Date(unix * 1000).toISOString().slice(0, 10);
export const OPTION_DEFAULTS = { registration: 4, euTax: 4, divisor: null, rounding: 'none', peakOn: true, peakPerKg: SHIPPING_PEAK.perKg, peakFrom: '', peakUntil: isoDay(SHIPPING_PEAK.until), rates: {}, hidden: [], ourFee: null, densityLight: 0.05, densityMedium: 0.2, densityHeavy: 0.6, packSoft: 0.5, packVacuum: 0.25, sizeBased: true, fx: FX_DEFAULTS, fxAuto: true };
const ROUNDING = ['none', 'up1', 'up50'], MATERIALS = ['light', 'medium', 'heavy'], PACKINGS = ['rigid', 'soft', 'vacuum'];
const dayToUnix = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000);
const validDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(dayToUnix(v)) && isoDay(dayToUnix(v)) === v;
const cleanRates = obj => {
  const out = {};
  for (const [c, r] of Object.entries(obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {})) {
    if (!knownCode(c) || !r || typeof r !== 'object') continue;
    const o = {}; for (const k of KINDS) { const n = Number(r[k]); if (Number.isFinite(n) && n >= 0 && n <= 200) o[k] = r2(n); }
    if (KINDS.every(k => k in o)) out[c] = o;
  }
  return out;
};
const r6 = v => Math.round(Number(v) * 1e6) / 1e6;
const FX_CODES = Object.keys(FX_DEFAULTS);
const fxNum = v => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return Number.isFinite(n) && n >= 0.0001 && n <= 100 ? r6(n) : null; };
const cleanFx = raw => Object.fromEntries(FX_CODES.map(c => [c, fxNum(raw && raw[c]) ?? FX_DEFAULTS[c]]));
// Stored JSON → a complete, safe options object (anything odd falls back to the default).
export function normalizeOptions(raw) {
  const d = OPTION_DEFAULTS, o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const num = (v, lo, hi, def) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return Number.isFinite(n) && n >= lo && n <= hi ? r2(n) : def; };
  const div = o.divisor === null || o.divisor === undefined ? null : num(o.divisor, 1000, 20000, null);
  return {
    registration: num(o.registration, 0, 100, d.registration), euTax: num(o.euTax, 0, 100, d.euTax), divisor: div === null ? null : Math.round(div),
    rounding: ROUNDING.includes(o.rounding) ? o.rounding : d.rounding, peakOn: o.peakOn === undefined ? d.peakOn : o.peakOn === true,
    peakPerKg: num(o.peakPerKg, 0, 50, d.peakPerKg), peakFrom: validDay(String(o.peakFrom || '')) ? o.peakFrom : '', peakUntil: validDay(String(o.peakUntil || '')) ? o.peakUntil : d.peakUntil,
    rates: cleanRates(o.rates), hidden: [...new Set((Array.isArray(o.hidden) ? o.hidden : []).filter(c => typeof c === 'string' && knownCode(c)))],
    ourFee: o.ourFee === null || o.ourFee === undefined ? null : num(o.ourFee, 0, 100, null),
    densityLight: num(o.densityLight, 0.01, 3, d.densityLight), densityMedium: num(o.densityMedium, 0.01, 3, d.densityMedium), densityHeavy: num(o.densityHeavy, 0.01, 3, d.densityHeavy),
    packSoft: num(o.packSoft, 0.05, 1, d.packSoft), packVacuum: num(o.packVacuum, 0.05, 1, d.packVacuum), sizeBased: o.sizeBased === undefined ? d.sizeBased : o.sizeBased !== false,
    fx: cleanFx(o.fx), fxAuto: o.fxAuto === undefined ? d.fxAuto : o.fxAuto !== false,
  };
}
const setting = async (DB, key) => (await DB.prepare('SELECT value FROM portal_settings WHERE key = ?').bind(key).first())?.value;
const save = (DB, key, value) => DB.prepare('INSERT INTO portal_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, typeof value === 'string' ? value : JSON.stringify(value)).run();
const readJson = async (DB, key, fallback) => { try { const v = JSON.parse((await setting(DB, key)) || 'null'); return v ?? fallback; } catch { return fallback; } };
export const readOptions = async DB => normalizeOptions(await readJson(DB, OPTIONS_KEY, {}));

// Rates of the moment. No options = the built-in table + the Q4 peak, exactly as before.
// Edited rates replace the table's numbers, then the peak (on / off, +$/kg, from, until) is added on the built-in countries.
export function shippingRatesNow(at = Date.now() / 1000, o = null) {
  const table = o && Object.keys(o.rates).length ? Object.fromEntries(Object.entries(SHIPPING_RATES).map(([c, r]) => [c, o.rates[c] ? { ...r, ...o.rates[c] } : r])) : SHIPPING_RATES;
  const p = o ? o.peakPerKg : SHIPPING_PEAK.perKg, until = o ? dayToUnix(o.peakUntil) : SHIPPING_PEAK.until, from = o && o.peakFrom ? dayToUnix(o.peakFrom) : 0;
  if (!(o ? o.peakOn : true) || !(p > 0) || at >= until || at < from) return table;
  return Object.fromEntries(Object.entries(table).map(([c, r]) => [c, { ...r, general: r.general + p, battery: r.battery + p, cosmetic: r.cosmetic + p, peak: p, peakUntil: until }]));
}
export async function customShippingRates(DB) {
  try { const v = JSON.parse((await setting(DB, CUSTOM_RATES_KEY)) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
// Everything the calculators need per country (built-in + custom). Hidden countries stay in the list, flagged, so Options can show them again.
export async function shippingRatesFor(DB, o, at) {
  const custom = await customShippingRates(DB), cur = shippingRatesNow(at, o), out = { ...cur };
  for (const [c, r] of Object.entries(custom)) if (!cur[c] && CUSTOM_COUNTRIES[c]) out[c] = { name: CUSTOM_COUNTRIES[c], general: r.general, battery: r.battery, cosmetic: r.cosmetic, ...(r.eu ? { eu: true } : {}), custom: true, ...(o.rates[c] || {}) };
  for (const c of Object.keys(out)) {
    const base = o.rates[c] || (SHIPPING_RATES[c] ? { general: SHIPPING_RATES[c].general, battery: SHIPPING_RATES[c].battery, cosmetic: SHIPPING_RATES[c].cosmetic } : { general: out[c].general, battery: out[c].battery, cosmetic: out[c].cosmetic });
    out[c] = { ...out[c], base, ...(o.rates[c] ? { edited: true } : {}), ...(o.hidden.includes(c) ? { hidden: true } : {}) };
  }
  return out;
}
export async function shippingRatesForAdmin(DB) { return shippingRatesFor(DB, await readOptions(DB)); }
export function customRateError(b) {
  const code = String(b?.country || '').toUpperCase();
  if (!CUSTOM_COUNTRIES[code]) return 'Choose a country from the list.';
  if (SHIPPING_RATES[code]) return 'This country already has a built-in rate.';
  const rates = {};
  for (const k of KINDS) {
    const raw = b[k], n = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
    if (!Number.isFinite(n) || n < 0 || n > 200) return 'Each rate must be a number from 0 to 200 ($ per kg).';
    rates[k] = r2(n);
  }
  return { code, rate: { ...rates, eu: b.eu === true || b.eu === 'true' || b.eu === 1 || b.eu === '1' } };
}

// ---------- change log, presets ----------
const readLog = DB => readJson(DB, LOG_KEY, []);
async function addLog(DB, who, text) {
  const log = (await readLog(DB)).filter(e => e && typeof e.text === 'string');
  log.unshift({ at: now(), by: who.by.slice(0, 60), role: who.admin || who.notify === false ? 'admin' : 'supplier', text: text.slice(0, 400) });
  await save(DB, LOG_KEY, log.slice(0, 100));
}
const readPresets = async DB => { const v = await readJson(DB, PRESETS_KEY, []); return Array.isArray(v) ? v.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string') : []; };
const kg = v => String(r2(v));

// What the screen gets. The supplier version has no fee, no log, no admin settings.
export async function shippingCatalog(DB, { admin = false } = {}, at) {
  const o = await readOptions(DB), divisorSetting = Number(await setting(DB, 'volumetric_divisor')) || 6000;
  const rates = await shippingRatesFor(DB, o, at);
  const options = { registration: o.registration, euTax: o.euTax, divisor: o.divisor, divisorEffective: o.divisor || divisorSetting, rounding: o.rounding, peakOn: o.peakOn, peakPerKg: o.peakPerKg, peakFrom: o.peakFrom, peakUntil: o.peakUntil, hidden: o.hidden, densityLight: o.densityLight, densityMedium: o.densityMedium, densityHeavy: o.densityHeavy, packSoft: o.packSoft, packVacuum: o.packVacuum, sizeBased: o.sizeBased, fx: o.fx, fxAuto: o.fxAuto, fxMeta: await readJson(DB, FX_META_KEY, null) };
  const out = { rates, options, photo: nexscopeReady(), presets: await readPresets(DB), addable: Object.entries(CUSTOM_COUNTRIES).filter(([c]) => !rates[c]) };
  if (admin) {
    options.ourFee = o.ourFee;
    const ack = Number(await setting(DB, ACK_KEY)) || 0, log = await readLog(DB);
    out.log = log.slice(0, 20); out.unseen = log.filter(e => e.role === 'supplier' && e.at > ack).length;
  }
  return out;
}

// Validates a patch of options. Returns { next, notes } or a message. Admin-only fields are refused for a supplier.
export function applyOptionsPatch(cur, b, admin) {
  if (!b || typeof b !== 'object') return 'Nothing to save.';
  const next = { ...cur, rates: { ...cur.rates } }, notes = [];
  const num = (k, lo, hi, label, nullable = false) => {
    if (!(k in b)) return null;
    if (nullable && (b[k] === null || b[k] === '')) return { v: null };
    const raw = b[k], n = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
    if (!Number.isFinite(n) || n < lo || n > hi) return { err: `${label} must be a number from ${lo} to ${hi}.` };
    return { v: r2(n) };
  };
  for (const [k, lo, hi, label, nullable, shown] of [['registration', 0, 100, 'Registration fee', false, v => '$' + kg(v)], ['euTax', 0, 100, 'EU tax', false, v => '$' + kg(v)], ['divisor', 1000, 20000, 'Size divisor', true, v => (v === null ? 'default' : kg(v))], ['peakPerKg', 0, 50, 'Peak surcharge', false, v => '+$' + kg(v) + '/kg'], ['densityLight', 0.01, 3, 'Light / soft density', false, v => kg(v) + ' g/cm³'], ['densityMedium', 0.01, 3, 'Medium density', false, v => kg(v) + ' g/cm³'], ['densityHeavy', 0.01, 3, 'Heavy density', false, v => kg(v) + ' g/cm³'], ['packSoft', 0.05, 1, 'Squeezed-bag packing factor', false, v => kg(v)], ['packVacuum', 0.05, 1, 'Vacuum-pack factor', false, v => kg(v)], ['ourFee', 0, 100, 'Our fee', true, v => (v === null ? 'default' : '$' + kg(v))]]) {
    if (k === 'ourFee' && !admin && k in b) return 'Not allowed.';
    const r = num(k, lo, hi, label, nullable); if (!r) continue; if (r.err) return r.err;
    const v = r.v === null ? null : (k === 'divisor' ? Math.round(r.v) : r.v);
    if (v !== cur[k]) { next[k] = v; notes.push(k === 'ourFee' ? 'Our fee changed' : `${label} ${shown(cur[k])} → ${shown(v)}`); }
  }
  if ('fxAuto' in b) { if (typeof b.fxAuto !== 'boolean') return 'Automatic currency rates must be on or off.'; if (b.fxAuto !== cur.fxAuto) { next.fxAuto = b.fxAuto; notes.push(`Automatic currency rates ${b.fxAuto ? 'on' : 'off'}`); } }
  if ('fx' in b) {
    if (!b.fx || typeof b.fx !== 'object' || Array.isArray(b.fx)) return 'Currency rates must be numbers from 0.0001 to 100.';
    next.fx = { ...cur.fx };
    for (const c of FX_CODES) { if (!(c in b.fx)) continue; const n = fxNum(b.fx[c]); if (n === null) return 'Currency rates must be numbers from 0.0001 to 100.'; if (n !== cur.fx[c]) { next.fx[c] = n; notes.push(`Currency rate ${c} ${cur.fx[c]} → ${n}`); } }
  }
  if ('rounding' in b) { if (!ROUNDING.includes(b.rounding)) return 'Choose a rounding option from the list.'; if (b.rounding !== cur.rounding) { next.rounding = b.rounding; notes.push(`Rounding ${cur.rounding} → ${b.rounding}`); } }
  if ('sizeBased' in b) { if (typeof b.sizeBased !== 'boolean') return 'Size-based weight must be on or off.'; if (b.sizeBased !== cur.sizeBased) { next.sizeBased = b.sizeBased; notes.push(`Size-based weight ${b.sizeBased ? 'on' : 'off'}`); } }
  if ('peakOn' in b) { if (typeof b.peakOn !== 'boolean') return 'Peak surcharge must be on or off.'; if (b.peakOn !== cur.peakOn) { next.peakOn = b.peakOn; notes.push(`Peak surcharge ${b.peakOn ? 'on' : 'off'}`); } }
  for (const [k, label] of [['peakFrom', 'Peak start date'], ['peakUntil', 'Peak end date']]) {
    if (!(k in b)) continue;
    const v = String(b[k] ?? '').trim();
    if (v && !validDay(v)) return `${label} must be a date (YYYY-MM-DD).`;
    if (k === 'peakUntil' && !v) return 'Peak end date is needed.';
    if (v !== cur[k]) { next[k] = v; notes.push(`${label} ${cur[k] || 'none'} → ${v || 'none'}`); }
  }
  if (next.peakFrom && next.peakFrom >= next.peakUntil) return 'The peak must start before it ends.';
  if ('rates' in b) {
    if (!b.rates || typeof b.rates !== 'object' || Array.isArray(b.rates)) return 'Rates must be a list per country.';
    for (const [c, r] of Object.entries(b.rates)) {
      if (!knownCode(c)) return 'Choose a country from the list.';
      if (r === null) { if (next.rates[c]) { delete next.rates[c]; notes.push(`${c} rates back to the standard`); } continue; }
      const one = {};
      for (const k of KINDS) { const n = typeof r?.[k] === 'number' ? r[k] : (typeof r?.[k] === 'string' && r[k].trim() !== '' ? Number(r[k]) : NaN); if (!Number.isFinite(n) || n < 0 || n > 200) return 'Each rate must be a number from 0 to 200 ($ per kg).'; one[k] = r2(n); }
      if (SHIPPING_RATES[c] && KINDS.every(k => SHIPPING_RATES[c][k] === one[k])) { if (next.rates[c]) { delete next.rates[c]; notes.push(`${c} rates back to the standard`); } continue; }
      const was = next.rates[c] || (SHIPPING_RATES[c] ? { general: SHIPPING_RATES[c].general, battery: SHIPPING_RATES[c].battery, cosmetic: SHIPPING_RATES[c].cosmetic } : null);
      if (!was || KINDS.some(k => was[k] !== one[k])) { next.rates[c] = one; notes.push(`${c} rate ${was ? KINDS.map(k => kg(was[k])).join('/') + ' → ' : ''}${KINDS.map(k => kg(one[k])).join('/')}`); }
    }
  }
  if ('hidden' in b) {
    if (!Array.isArray(b.hidden) || b.hidden.some(c => typeof c !== 'string' || !knownCode(c))) return 'Choose countries from the list.';
    const h = [...new Set(b.hidden)];
    for (const c of h) if (!cur.hidden.includes(c)) notes.push(`${c} hidden`);
    for (const c of cur.hidden) if (!h.includes(c)) notes.push(`${c} shown again`);
    next.hidden = h;
  }
  return { next, notes };
}

// An order for "fill from order" (admin only): its country, weight and type, and what was billed for shipping.
const catOf = v => { const s = String(v || '').toLowerCase(); return KINDS.includes(s) ? s : /batter|magnet|electr/.test(s) ? 'battery' : /cosmetic|liquid|food/.test(s) ? 'cosmetic' : 'general'; };
async function orderLookup(DB, q) {
  const ref = String(q || '').trim(); if (!ref) return [];
  const cols = 'o.id, o.order_ref, o.destination, o.category, o.weight_kg, o.shipping_fee, u.display_name, u.username FROM client_orders o JOIN users u ON u.id = o.client_id WHERE NOT o.archived AND';
  let rows = ((await DB.prepare(`SELECT ${cols} lower(o.order_ref) = lower(?) ORDER BY o.id DESC LIMIT 5`).bind(ref).all()).results) || [];
  if (!rows.length && /^\d{1,9}$/.test(ref)) rows = ((await DB.prepare(`SELECT ${cols} o.id = ? LIMIT 1`).bind(Number(ref)).all()).results) || [];
  return rows.map(r => ({ id: Number(r.id), ref: r.order_ref, client: r.display_name || r.username, country: String(r.destination || '').toUpperCase(), category: catOf(r.category), weightKg: r.weight_kg == null ? null : Number(r.weight_kg), shippingFee: r.shipping_fee == null ? null : Number(r.shipping_fee) }));
}

// ---------- currency rates (USD per 1 unit): stored in the options, refreshed from a free keyless source at most once a day ----------
export const FX_URL = 'https://open.er-api.com/v6/latest/USD';
export async function currentFx(DB, o) {
  const meta = await readJson(DB, FX_META_KEY, null), t = now();
  if (o.fxAuto && !(meta && meta.at && t - meta.at < 86400)) {
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000);
      const res = await hooks.fetch(FX_URL, { signal: ctl.signal }).finally(() => clearTimeout(timer)), d = res.ok ? await res.json() : null;
      const fx = { ...o.fx };
      for (const c of FX_CODES) { const per = Number(d?.rates?.[c]); if (per > 0) fx[c] = fxNum(1 / per) ?? fx[c]; }
      if (d?.result === 'success' || d?.rates) { o = { ...o, fx }; await save(DB, OPTIONS_KEY, { ...(await readJson(DB, OPTIONS_KEY, {})), fx }); await save(DB, FX_META_KEY, { at: t, source: 'auto' }); return { fx, meta: { at: t, source: 'auto' } }; }
    } catch { /* keep the stored rates */ }
    await save(DB, FX_META_KEY, { at: t, source: meta?.source || 'stored', failed: true });
    return { fx: o.fx, meta: { at: meta?.at || null, source: meta?.source || 'stored', failed: true } };
  }
  return { fx: o.fx, meta: { at: meta?.at || null, source: meta?.source || 'stored', ...(meta?.failed ? { failed: true } : {}) } };
}

// ---------- "Read a product listing": at most READS_PER_DAY reads per user per day so the free quota is not burned (30 until 24 Dec 2026: a Taobao link plus its copied page is 2 reads) ----------
async function takeRead(DB, who) {
  const day = isoDay(now()), key = `${READS_PREFIX}${day}:${who.admin ? 'a' : 's'}:${who.by}`.slice(0, 120);
  const row = await DB.prepare("INSERT INTO portal_settings (key, value) VALUES (?, '1') ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(portal_settings.value AS INTEGER) + 1 AS TEXT) WHERE CAST(portal_settings.value AS INTEGER) < ? RETURNING value").bind(key, READS_PER_DAY).first();
  if (!row) return false;
  await DB.prepare('DELETE FROM portal_settings WHERE key LIKE ? AND key NOT LIKE ?').bind(READS_PREFIX + '%', `${READS_PREFIX}${day}:%`).run();
  return true;
}
const READS_FULL = `You already read ${READS_PER_DAY} listings today. Try again tomorrow or fill in by hand.`;
async function from1688(DB, oid, url) {
  const d = await productDetail(oid);
  if (!d.ok) return d;
  const { fx, meta } = await currentFx(DB, await readOptions(DB));
  const fields = listingToFields(d.listing, fx); fields.pack = await packagingKg(fields);
  return { ok: true, fields, fxMeta: meta, link: url, source: '1688' };
}
export async function readListing(DB, b, who) {
  let url = String(b?.url || '').trim(); const pasted = String(b?.text || '').trim();
  if (!url && !pasted) return { ok: false, error: 'Paste a link or the listing text.' };
  if (!pasted) url = productUrl(url);
  const key = process.env.GEMINI_API_KEY, oid = !pasted && nexscopeReady() ? offerIdOf(url) : null;
  if (!key && !oid) return { ok: false, error: MESSAGES.nokey };
  if (!pasted) { const bad = listingUrlError(url); if (bad) return { ok: false, error: bad }; }
  // Counted before any page is fetched (QA 3 Dec 2026: blocked pages used to never count, so fetches were unlimited).
  if (!(await takeRead(DB, who))) return { ok: false, error: READS_FULL };
  // A 1688 product: its real price, package weight and box size for every option (no page reading, no Gemini).
  let nxError = '';
  const warned = r => (nxError ? { ...r, warn: nxError === NEXSCOPE_MSG.credits ? NEXSCOPE_MSG.warnCredits : NEXSCOPE_MSG.warn } : r);
  const failed = r => (nxError === NEXSCOPE_MSG.credits ? { ...r, error: nxError } : r); // nothing read at all: the credits are the reason to show
  if (oid) { const r = await from1688(DB, oid, url); if (r.ok || !key) return r; nxError = r.error; }
  let text;
  if (pasted) text = pasted.slice(0, MAX_PASTED);
  else {
    url = taobaoItemUrl(url) || url; // Taobao / Tmall: only the item id (+ skuId), without the long tracking codes
    let html = await fetchListingHtml(url);
    // a 1688 share link or a Taobao app share link (m.tb.cn): go to the real product page
    const real = shareLinkTarget(html) || (new URL(url).hostname.toLowerCase() === 'm.tb.cn' ? taobaoShareTarget(html) : null);
    if (real) {
      const id = nexscopeReady() ? offerIdOf(real) : null;
      if (id) { const r = await from1688(DB, id, real); if (r.ok) return r; nxError = r.error; }
      url = real; html = await fetchListingHtml(url);
    }
    const taobao = !!taobaoItemUrl(url);
    if (html && !looksBlocked(html) && !(taobao && isTaobaoLoginText(pageToText(html)))) text = pageToText(html);
    else {
      // Blocked: try the free page reader, but not for Taobao, Tmall and 1688. It only ever gets their login page, after 9 to 20 seconds (24 Dec 2026).
      if (!taobao && !offerIdOf(url)) text = await fetchListingViaReader(url);
      if (!text) return failed({ ok: false, needText: true, link: url, error: taobao ? TAOBAO_LOGIN_ERR : 'The page could not be read from the link.' });
    }
  }
  const g = await callGemini(text, key, process.env.GEMINI_MODEL || DEFAULT_MODEL);
  if (!g.ok) return failed(g);
  const { fx, meta } = await currentFx(DB, await readOptions(DB));
  const fields = listingToFields(g.listing, fx);
  // Only the top of the page was copied (24 Dec 2026: a search word from 1688's top bar came back as the product name): say so.
  if (pasted && !fields.price && !fields.weight && !fields.size && !fields.variants.length) return { ok: false, needText: true, error: COPY_BAD };
  fields.pack = await packagingKg(fields);
  return warned({ ok: true, fields, fxMeta: meta, ...(pasted ? {} : { link: url }) });
}

// No 1688 match for a photo: the price, options and weight Gemini read in it fill the calculator like a listing does.
async function photoFields(DB, k) {
  const { fx } = await currentFx(DB, await readOptions(DB));
  const listing = cleanListing({ title: k.title || k.brand, price: k.price, currency: k.currency, productWeightKg: k.weight_kg, variants: (k.options || []).map(name => ({ name })), material: 'unknown', packing: 'unknown', productType: 'general', notes: '' });
  const fields = listing && listingToFields(listing, fx); if (fields) fields.pack = await packagingKg(fields);
  return fields;
}

// Routes for both logins. ctx.admin = true for /admin/shipping..., false for /supplier/shipping... (caller decides who may get here).
// who = { admin, by (display name), notify (an admin working in the supplier portal does not raise the "supplier changed" notice) }.
// Shared calculator history (Erwin, 18 Dec 2026): admins and suppliers both see who quoted what and the result.
// Product + shipping only: our fee is never stored here, because suppliers read this list.
export const CALC_HISTORY_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS calc_history (id SERIAL PRIMARY KEY, at INTEGER NOT NULL, by_name TEXT NOT NULL, role TEXT NOT NULL, data TEXT NOT NULL)',
];
export function cleanHistoryEntry(b) {
  const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const num = v => { if (v === '' || v === null || v === undefined) return null; const x = Number(v); return Number.isFinite(x) && x >= 0 && x <= 100000 ? r2(x) : null; };
  const country = s(b?.country, 4).toUpperCase(), shipping = num(b?.shipping), link = s(b?.link, 300);
  if (!/^[A-Z]{2,4}$/.test(country) || shipping === null) return null;
  return { country, category: KINDS.includes(b.category) ? b.category : 'general', weight: num(b.weight), l: num(b.l), w: num(b.w), h: num(b.h),
    price: num(b.price), shipping, title: s(b.title, 120), variant: s(b.variant, 80), link: /^https:\/\//.test(link) ? link : '', ...(b.old === true ? { old: true } : {}) };
}
export async function routeShipping(request, path, ctx, who) {
  const m = /^\/(admin|supplier)\/shipping(\/[a-z/]*)?$/.exec(path); if (!m) return null;
  if ((m[1] === 'admin') !== !!who.admin) return null;
  const { DB } = ctx, method = request.method, sub = m[2] || '', admin = !!who.admin;
  const body = async () => (await request.json().catch(() => ({}))) || {};
  const done = async extra => json({ ok: true, ...(await shippingCatalog(DB, { admin })), ...extra });
  if (sub === '' && method === 'GET') return done();
  if (sub === '/options' && method === 'POST') {
    const r = applyOptionsPatch(await readOptions(DB), await body(), admin);
    if (typeof r === 'string') return json({ ok: false, error: r }, r === 'Not allowed.' ? 403 : 400);
    if (r.notes.length) {
      await save(DB, OPTIONS_KEY, r.next);
      if (r.notes.some(n => n.startsWith('Currency rate '))) await save(DB, FX_META_KEY, { at: now(), source: 'manual' });
      // The supplier's changes are told to the admin (settings notice + log); our fee is admin-only and never written to the supplier-visible text.
      await addLog(DB, who, r.notes.join('; '));
    }
    return done();
  }
  if (sub === '/history' && method === 'GET') {
    const rows = ((await DB.prepare('SELECT at, by_name, role, data FROM calc_history ORDER BY id DESC LIMIT 50').all()).results) || [];
    return json({ ok: true, history: rows.map(r => { let d = {}; try { d = JSON.parse(r.data); } catch (e) { /* skip */ } return { ...d, at: Number(r.at), by: r.by_name, role: r.role }; }) });
  }
  if (sub === '/history' && method === 'POST') {
    const e = cleanHistoryEntry(await body()); if (!e) return json({ ok: false, error: 'Nothing to save.' }, 400);
    const by = String(who.by).slice(0, 60), role = admin || who.notify === false ? 'admin' : 'supplier';
    // An earlier quote sent again (the import was cut off and retried) is already there: keep one.
    if (e.old && await DB.prepare('SELECT id FROM calc_history WHERE by_name = ? AND role = ? AND data = ?').bind(by, role, JSON.stringify(e)).first()) return json({ ok: true });
    // Still editing the same quote (same person, product and country, recently): update that row instead of adding near-copies.
    const last = await DB.prepare('SELECT id, at, data FROM calc_history WHERE by_name = ? AND role = ? ORDER BY id DESC LIMIT 1').bind(by, role).first();
    let p = {}; try { p = last ? JSON.parse(last.data) : {}; } catch (x) { /* new row */ }
    const same = !e.old && last && ['country', 'title', 'variant', 'link'].every(k => (p[k] || '') === (e[k] || '')) && now() - Number(last.at) <= (e.title ? 600 : 60);
    if (same) await DB.prepare('UPDATE calc_history SET at = ?, data = ? WHERE id = ?').bind(now(), JSON.stringify(e), last.id).run();
    else await DB.prepare('INSERT INTO calc_history (at, by_name, role, data) VALUES (?, ?, ?, ?)').bind(now(), by, role, JSON.stringify(e)).run();
    return json({ ok: true });
  }
  // Only an admin is told to top up the account; a supplier sees no account details.
  const forWho = r => (!admin ? r : r.error === NEXSCOPE_MSG.credits ? { ...r, error: NEXSCOPE_MSG.creditsAdmin } : r.warn === NEXSCOPE_MSG.credits ? { ...r, warn: NEXSCOPE_MSG.creditsAdmin } : r.warn === NEXSCOPE_MSG.warnCredits ? { ...r, warn: NEXSCOPE_MSG.warnCreditsAdmin } : r);
  if (sub === '/read' && method === 'POST') { const r = forWho(await readListing(DB, await body(), who)); return json(r, r.ok ? 200 : r.needText ? 200 : /not set up/.test(r.error || '') ? 503 : 400); }
  if (sub === '/photo' && method === 'POST') {
    if (!nexscopeReady()) return json({ ok: false, error: NEXSCOPE_MSG.nokey }, 503);
    if (!(await takeRead(DB, who))) return json({ ok: false, error: READS_FULL }, 400);
    const b = await body(), r = forWho(await photoSearch(b.image, { cropped: b.cropped === true, keyword: b.keyword, look: b.look }));
    if (r.ok && !r.crop && !r.matches.length) r.fields = await photoFields(DB, r.look);
    return json(r, r.ok ? 200 : 400);
  }
  if (sub === '/destination' && method === 'POST') {
    const b = await body(), v = customRateError(b);
    if (typeof v === 'string') return json({ ok: false, error: v }, 400);
    const all = await customShippingRates(DB); all[v.code] = v.rate; await save(DB, CUSTOM_RATES_KEY, all);
    await addLog(DB, who, `Destination added: ${CUSTOM_COUNTRIES[v.code]} (${v.code}) ${KINDS.map(k => kg(v.rate[k])).join('/')}`);
    return done();
  }
  if (sub === '/presets' && method === 'POST') {
    const b = await body(), name = String(b.name || '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > 40) return json({ ok: false, error: 'Give the preset a name (up to 40 characters).' }, 400);
    const num = v => { if (v === '' || v === null || v === undefined) return ''; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100000 ? String(r2(n)) : null; };
    const p = { country: String(b.country || '').toUpperCase().slice(0, 4), category: KINDS.includes(b.category) ? b.category : 'general', weight: num(b.weight), l: num(b.l), w: num(b.w), h: num(b.h), material: MATERIALS.includes(b.material) ? b.material : '', packing: PACKINGS.includes(b.packing) ? b.packing : '' };
    if (Object.values(p).includes(null) || !knownCode(p.country)) return json({ ok: false, error: 'Check the country, weight and size.' }, 400);
    if (!(Number(p.weight) > 0) && ![p.l, p.w, p.h].every(v => Number(v) > 0)) return json({ ok: false, error: 'Enter the weight or the size first.' }, 400);
    const list = await readPresets(DB), same = list.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (same) Object.assign(same, p, { name }); else { if (list.length >= 40) return json({ ok: false, error: 'Too many presets: remove one first.' }, 400); list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, ...p }); }
    await save(DB, PRESETS_KEY, list); return done();
  }
  if (sub === '/presets/remove' && method === 'POST') {
    const id = String((await body()).id || ''), list = await readPresets(DB);
    if (!list.some(p => p.id === id)) return json({ ok: false, error: 'No such preset.' }, 404);
    await save(DB, PRESETS_KEY, list.filter(p => p.id !== id)); return done();
  }
  if (!admin) return null;
  if (sub === '/order' && method === 'GET') return json({ ok: true, orders: await orderLookup(DB, new URL(request.url).searchParams.get('q')) });
  if (sub === '/ack' && method === 'POST') { await save(DB, ACK_KEY, String(now())); return done(); }
  return null;
}
