// Date filter for the money pages (Erwin, 13 Dec 2026: "a sorting function that is very detailed: by date, week, month,
// year, and choose specific dates, also several dates", to check the money flows in every portal). One picker: All time,
// Day, Week, Month, Year (each with ‹ › and a date to jump to), From – to, or Pick dates (a calendar; tap days to add or
// remove them, a dot marks a day with activity). Days are in the viewer's own time zone; weeks start on Monday.
//   window.DLDates.fresh()                          a new state { k, at, from, to, dates, view }
//   window.DLDates.active(state)                     true when the filter narrows anything
//   window.DLDates.match(seconds, state)             is this moment in the picked dates
//   window.DLDates.matchDay('YYYY-MM-DD', state)     the same for a day
//   window.DLDates.label(state, { t, locale })       "8 – 14 Dec 2026", "December 2026", "3 dates" …
//   window.DLDates.html(state, activitySeconds, { t, locale })   the picker
//   window.DLDates.handle(state, event)              true when a click/change was the picker's (state updated)
//   window.DLDates.previous(state) / span(state)      the period just before (null for All time / Pick dates) / days covered
//   window.DLDates.bucket(seconds|iso, unit), bucketLabel(key, unit, { locale })   day / week / month breakdown keys
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = d => addDays(day0(d), -((d.getDay() + 6) % 7));
  const STEP = ['day', 'week', 'month', 'year'];
  const fresh = () => ({ k: 'all', at: '', from: '', to: '', dates: [], view: '' });
  const anchor = p => parse(p.at) || day0(new Date());
  function range(p) {
    const a = anchor(p);
    if (p.k === 'day') return [a, addDays(a, 1)];
    if (p.k === 'week') { const m = monday(a); return [m, addDays(m, 7)]; }
    if (p.k === 'month') return [new Date(a.getFullYear(), a.getMonth(), 1), new Date(a.getFullYear(), a.getMonth() + 1, 1)];
    if (p.k === 'year') return [new Date(a.getFullYear(), 0, 1), new Date(a.getFullYear() + 1, 0, 1)];
    if (p.k === 'range') { const f = parse(p.from), t = parse(p.to); return [f, t ? addDays(t, 1) : null]; }
    return [null, null];
  }
  const active = p => !!p && !!p.k && p.k !== 'all' && (p.k !== 'dates' || p.dates.length > 0) && (p.k !== 'range' || !!(p.from || p.to));
  function match(sec, p) {
    if (!active(p)) return true;
    const ms = Number(sec) * 1000;
    if (!Number.isFinite(ms) || !ms) return false;
    if (p.k === 'dates') return p.dates.includes(ymd(new Date(ms)));
    const [a, b] = range(p);
    return (!a || ms >= a.getTime()) && (!b || ms < b.getTime());
  }
  function matchDay(iso, p) {
    if (!active(p)) return true;
    if (p.k === 'dates') return p.dates.includes(iso);
    const d = parse(iso); if (!d) return false;
    const [a, b] = range(p);
    return (!a || d >= a) && (!b || d < b);
  }
  function label(p, { t = s => s, locale = 'en-GB' } = {}) {
    const f = (d, o) => d.toLocaleDateString(locale, o), a = anchor(p);
    if (p.k === 'day') return f(a, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    if (p.k === 'week') { const m = monday(a), e = addDays(m, 6); return `${f(m, { day: 'numeric', month: 'short' })} – ${f(e, { day: 'numeric', month: 'short', year: 'numeric' })}`; }
    if (p.k === 'month') return f(a, { month: 'long', year: 'numeric' });
    if (p.k === 'year') return String(a.getFullYear());
    if (p.k === 'range') { const s = x => (parse(x) ? f(parse(x), { day: 'numeric', month: 'short', year: 'numeric' }) : '…'); return `${s(p.from)} – ${s(p.to)}`; }
    if (p.k === 'dates') return p.dates.length === 1 ? f(parse(p.dates[0]), { day: 'numeric', month: 'short', year: 'numeric' }) : `${p.dates.length} ${t('dates')}`;
    return t('All time');
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const MODES = [['all', 'All time'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['range', 'From – to'], ['dates', 'Pick dates']];
  function html(p, secs = [], { t = s => s, locale = 'en-GB' } = {}) {
    const k = p.k || 'all', today = day0(new Date());
    const counts = new Map(); for (const s of secs) if (Number(s)) { const d = ymd(new Date(Number(s) * 1000)); counts.set(d, (counts.get(d) || 0) + 1); }
    const modes = `<div class="df-modes" role="group" aria-label="${esc(t('Dates'))}">${MODES.map(([v, l]) => `<button type="button" class="df-mode${k === v ? ' on' : ''}" data-df-k="${v}" aria-pressed="${k === v}">${esc(t(l))}</button>`).join('')}</div>`;
    let ctl = '';
    if (STEP.includes(k)) {
      ctl = `<div class="df-step"><button type="button" class="df-arrow" data-df-step="-1" aria-label="${esc(t('Earlier'))}">‹</button><b class="df-label" data-df-label>${esc(label(p, { t, locale }))}</b><button type="button" class="df-arrow" data-df-step="1" aria-label="${esc(t('Later'))}">›</button>
        <label class="df-date"><span>${esc(t('Go to date'))}</span><input type="date" data-df-at value="${esc(p.at || ymd(today))}"></label></div>`;
    } else if (k === 'range') {
      ctl = `<div class="df-step"><label class="df-date"><span>${esc(t('From'))}</span><input type="date" data-df-from value="${esc(p.from)}"${p.to ? ` max="${esc(p.to)}"` : ''}></label><label class="df-date"><span>${esc(t('To'))}</span><input type="date" data-df-to value="${esc(p.to)}"${p.from ? ` min="${esc(p.from)}"` : ''}></label></div>`;
    } else if (k === 'dates') {
      const v = parse((p.view || '') + '-01') || (p.dates.length ? parse(p.dates[p.dates.length - 1]) : today), first = new Date(v.getFullYear(), v.getMonth(), 1);
      const start = monday(first), heads = Array.from({ length: 7 }, (_, i) => `<span>${esc(addDays(new Date(2026, 0, 5), i).toLocaleDateString(locale, { weekday: 'narrow' }))}</span>`).join('');
      let cells = '';
      for (let d = start; d < new Date(v.getFullYear(), v.getMonth() + 1, 1) || d.getDay() !== 1; d = addDays(d, 1)) {
        const iso = ymd(d), on = p.dates.includes(iso), n = counts.get(iso) || 0, out = d.getMonth() !== first.getMonth();
        cells += `<button type="button" class="df-day${out ? ' out' : ''}${on ? ' on' : ''}${n ? ' has' : ''}${iso === ymd(today) ? ' today' : ''}" data-df-day="${iso}" aria-pressed="${on}" aria-label="${esc(d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }))}${n ? ` · ${n}` : ''}">${d.getDate()}</button>`;
      }
      const chips = [...p.dates].sort().map(d => `<button type="button" class="df-chip" data-df-day="${d}" aria-label="${esc(t('Remove'))} ${d}">${esc(parse(d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }))} <span aria-hidden="true">×</span></button>`).join('');
      ctl = `<div class="df-pick"><div class="df-cal"><div class="df-cal-h"><button type="button" class="df-arrow" data-df-view="-1" aria-label="${esc(t('Earlier'))}">‹</button><b>${esc(first.toLocaleDateString(locale, { month: 'long', year: 'numeric' }))}</b><button type="button" class="df-arrow" data-df-view="1" aria-label="${esc(t('Later'))}">›</button></div>
        <div class="df-grid">${heads}${cells}</div></div>
        <div class="df-sel"><p class="df-hint">${esc(t('Tap days to add or remove them. A dot means something happened that day.'))}</p><div class="df-chips">${chips}${p.dates.length ? `<button type="button" class="df-clear" data-df-clear>${esc(t('Clear'))}</button>` : ''}</div></div></div>`;
    }
    return `<div class="df${active(p) ? ' is-on' : ''}" data-df data-no-i18n>${modes}${ctl}</div>`;
  }
  function handle(p, e) {
    const el = e.target;
    if (!el?.closest || !el.closest('[data-df]')) return false;
    if (e.type === 'change') {
      if (el.matches('[data-df-at]')) { if (el.value) p.at = el.value; return true; }
      if (el.matches('[data-df-from]')) { p.from = el.value; return true; }
      if (el.matches('[data-df-to]')) { p.to = el.value; return true; }
      return false;
    }
    const m = el.closest('[data-df-k]');
    if (m) {
      p.k = m.dataset.dfK;
      if (STEP.includes(p.k) && !p.at) p.at = ymd(new Date());
      if (p.k === 'range' && !p.from && !p.to) { const n = new Date(); p.from = ymd(new Date(n.getFullYear(), n.getMonth(), 1)); p.to = ymd(n); }
      return true;
    }
    const s = el.closest('[data-df-step]');
    if (s) {
      const n = Number(s.dataset.dfStep), a = anchor(p);
      p.at = ymd(p.k === 'day' ? addDays(a, n) : p.k === 'week' ? addDays(a, 7 * n) : p.k === 'month' ? new Date(a.getFullYear(), a.getMonth() + n, 1) : new Date(a.getFullYear() + n, 0, 1));
      return true;
    }
    const v = el.closest('[data-df-view]');
    if (v) { const b = parse((p.view || '') + '-01') || (p.dates.length ? parse(p.dates[p.dates.length - 1]) : new Date()); const x = new Date(b.getFullYear(), b.getMonth() + Number(v.dataset.dfView), 1); p.view = ymd(x).slice(0, 7); return true; }
    const d = el.closest('[data-df-day]');
    if (d) { const iso = d.dataset.dfDay; p.dates = p.dates.includes(iso) ? p.dates.filter(x => x !== iso) : [...p.dates, iso].sort(); if (!d.classList.contains('df-chip')) p.view = iso.slice(0, 7); return true; }
    if (el.closest('[data-df-clear]')) { p.dates = []; return true; }
    return false;
  }
  // The period just before (admin Money by dates, 13 Dec 2026: "compare with the period before"): the day / week / month /
  // year before, or From – to moved back by its own length. null for All time and Pick dates (no single period before).
  function previous(p) {
    if (!active(p)) return null;
    const a = anchor(p);
    if (p.k === 'day') return { ...fresh(), k: 'day', at: ymd(addDays(a, -1)) };
    if (p.k === 'week') return { ...fresh(), k: 'week', at: ymd(addDays(monday(a), -7)) };
    if (p.k === 'month') return { ...fresh(), k: 'month', at: ymd(new Date(a.getFullYear(), a.getMonth() - 1, 1)) };
    if (p.k === 'year') return { ...fresh(), k: 'year', at: ymd(new Date(a.getFullYear() - 1, 0, 1)) };
    if (p.k === 'range') {
      const f = parse(p.from), t = parse(p.to); if (!f || !t) return null;
      const n = Math.round((day0(t) - day0(f)) / 864e5) + 1, end = addDays(f, -1);
      return { ...fresh(), k: 'range', from: ymd(addDays(end, -(n - 1))), to: ymd(end) };
    }
    return null;
  }
  // How many days the picked dates cover (null for All time or an open From – to).
  function span(p) {
    if (!active(p)) return null;
    if (p.k === 'dates') return p.dates.length;
    const [a, b] = range(p);
    return a && b ? Math.round((b - a) / 864e5) : null;
  }
  // The breakdown period a moment falls in (seconds, or a 'YYYY-MM-DD' day): unit 'day' → that day, 'week' → its Monday,
  // 'month' → 'YYYY-MM'. Keys sort oldest → newest as text. bucketLabel(key, unit, { locale }) names one for a table row.
  function bucket(at, unit) {
    const d = typeof at === 'string' ? parse(at) : new Date(Number(at) * 1000); if (!d || Number.isNaN(+d)) return '';
    if (unit === 'month') return ymd(d).slice(0, 7);
    return ymd(unit === 'week' ? monday(d) : day0(d));
  }
  function bucketLabel(key, unit, { locale = 'en-GB' } = {}) {
    const f = (d, o) => d.toLocaleDateString(locale, o);
    if (unit === 'month') { const d = parse(key + '-01'); return d ? f(d, { month: 'long', year: 'numeric' }) : key; }
    const d = parse(key); if (!d) return key;
    if (unit === 'week') return `${f(d, { day: 'numeric', month: 'short' })} – ${f(addDays(d, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
    return f(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  root.DLDates = { fresh, active, match, matchDay, range, label, html, handle, ymd, previous, span, bucket, bucketLabel };
})(typeof window !== 'undefined' ? window : globalThis);
