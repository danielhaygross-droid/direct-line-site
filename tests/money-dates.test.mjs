import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Admin "Money by dates" (client panel > Money, 13 Dec 2026): the date picker's period before (Compare with the
// period before) and the breakdown periods (bucket / bucketLabel) that the table groups by.
async function load() {
  const window = {};
  new Function('window', 'document', await readFile(new URL('../dist/p/date-filter.js', import.meta.url), 'utf8'))(window, {});
  return window.DLDates;
}
const sec = iso => Date.parse(iso) / 1000; // a local moment, as the admin stores createdAt / paidAt

test('Money by dates: the period before is the one right before, the same length', async () => {
  const D = await load();
  assert.equal(D.previous({ ...D.fresh(), k: 'month', at: '2026-01-15' }).at.slice(0, 7), '2025-12');
  assert.equal(D.previous({ ...D.fresh(), k: 'day', at: '2026-03-01' }).at, '2026-02-28');
  assert.equal(D.previous({ ...D.fresh(), k: 'week', at: '2026-12-10' }).at, '2026-11-30'); // Monday of the week before
  assert.equal(D.previous({ ...D.fresh(), k: 'year', at: '2026-07-04' }).at, '2025-01-01');
  const r = D.previous({ ...D.fresh(), k: 'range', from: '2026-12-01', to: '2026-12-10' });
  assert.equal(r.from, '2026-11-21'); assert.equal(r.to, '2026-11-30');
  assert.equal(D.previous(D.fresh()), null); // All time
  assert.equal(D.previous({ ...D.fresh(), k: 'dates', dates: ['2026-12-01'] }), null); // Pick dates: compare is off
  assert.equal(D.previous({ ...D.fresh(), k: 'range', from: '2026-12-01', to: '' }), null);
});

test('Money by dates: how many days the picked dates cover', async () => {
  const D = await load();
  assert.equal(D.span({ ...D.fresh(), k: 'month', at: '2026-02-10' }), 28);
  assert.equal(D.span({ ...D.fresh(), k: 'week', at: '2026-12-10' }), 7);
  assert.equal(D.span({ ...D.fresh(), k: 'range', from: '2026-11-01', to: '2026-11-30' }), 30);
  assert.equal(D.span({ ...D.fresh(), k: 'dates', dates: ['2026-11-01', '2026-11-09'] }), 2);
  assert.equal(D.span(D.fresh()), null);
});

test('Money by dates: breakdown periods by day, week (from Monday) and month, for moments and days', async () => {
  const D = await load();
  const t = sec('2026-12-10T15:30:00'); // a Thursday
  assert.equal(D.bucket(t, 'day'), '2026-12-10');
  assert.equal(D.bucket(t, 'week'), '2026-12-07');
  assert.equal(D.bucket(t, 'month'), '2026-12');
  assert.equal(D.bucket('2026-11-01', 'week'), '2026-10-26'); // a Sunday counts in the week from the Monday before
  assert.equal(D.bucket('2026-11-01', 'month'), '2026-11');
  assert.equal(D.bucket('', 'day'), '');
});

test('Money by dates: row names in English and Hebrew', async () => {
  const D = await load();
  assert.match(D.bucketLabel('2026-11', 'month'), /November 2026/);
  assert.match(D.bucketLabel('2026-12-07', 'week'), /7 Dec.*13 Dec 2026/);
  assert.match(D.bucketLabel('2026-12-10', 'day'), /Thu.*10 Dec.*2026/);
  assert.match(D.bucketLabel('2026-11', 'month', { locale: 'he-IL' }), /נובמבר/);
});
