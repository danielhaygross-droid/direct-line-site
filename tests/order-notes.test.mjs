import test from 'node:test';
import assert from 'node:assert/strict';
import { shortTax, splitNotes } from '../server/order-notes.mjs';

const NL = String.fromCharCode(10);
test('the Etsy IOSS number and gift message come out of the notes; everything else stays', () => {
  const real = ["Etsy's IOSS number: IM3720000224", ' EUR 72.37', '', 'Gift message:', 'Un petit cadeau.', '', '-- Jamel, Driss et Clara'].join(NL);
  assert.deepEqual(splitNotes(real), { notes: '', taxNumber: "Etsy's IOSS number: IM3720000224 EUR 72.37", giftMessage: ['Un petit cadeau.', '', '-- Jamel, Driss et Clara'].join(NL) });
  assert.deepEqual(splitNotes(['Please wrap it', 'Gift note: Happy birthday Mom'].join(NL)), { notes: 'Please wrap it', taxNumber: '', giftMessage: 'Happy birthday Mom' });
  assert.deepEqual(splitNotes(['VAT number: GB123456789', 'Fragile'].join(NL)), { notes: 'Fragile', taxNumber: 'VAT number: GB123456789', giftMessage: '' });
});

test('the UK VAT box from an Etsy order becomes a short tax number with the value in pounds', () => {
  const box = ['Please write Etsy’s UK VAT number, 370 6004 28, on your package (use it only for this purpose). This helps ensure that your buyer won’t be charged VAT twice. Make sure to write the value of this order in pounds, £123.17, on your package, too.', '', 'Using shipping labels purchased from Etsy? We’ll do this all for you.', '', 'Learn More'];
  const short = 'UK VAT 370 6004 28, GBP 123.17';
  assert.deepEqual(splitNotes(['Fragile', ...box, 'Gold please'].join(NL)), { notes: ['Fragile', '', 'Gold please'].join(NL), taxNumber: short, giftMessage: '' });
  // A real paste into the Tax number box: line breaks become spaces and the browser stops at 300 characters, so the value's length moves the cut.
  for (const gap of ['', ' ', '  ']) for (const value of ['£1', '£9.50', '£23.17', '£123.17', '£1,234.50']) for (const lead of ['', '      ', '            '])
    assert.equal(shortTax((lead + box.filter(Boolean).join(gap).replace('£123.17', value)).slice(0, 300)), 'UK VAT 370 6004 28, GBP ' + value.slice(1), JSON.stringify([gap, value, lead.length]));
  assert.equal(shortTax(box[0].replace(/ Make sure.*/, '')), 'UK VAT 370 6004 28', 'no value given: none is made up');
  assert.equal(shortTax('IOSS IM3720000224, EUR 72.37'), 'IOSS IM3720000224, EUR 72.37');
});

test('text typed after the UK VAT box is never lost', () => {
  const box = 'Please write Etsy’s UK VAT number, 370 6004 28, on your package, £9 gift';
  const full = 'Please write Etsy’s UK VAT number, 370 6004 28, on your package (use it only for this purpose). This helps ensure that your buyer won’t be charged VAT twice. Make sure to write the value of this order in pounds, £123.17, on your package, too.';
  for (const mine of ['Using shipping labels? No, send DHL, call me first.', 'Using shipping labels from my own account', 'Using shipping labels purchased from me', 'L', 'US', 'Using', 'Learn']) for (const gap of [' ', NL]) {
    const s = splitNotes(full + gap + mine); assert.equal(s.taxNumber, 'UK VAT 370 6004 28, GBP 123.17'); assert.equal(s.notes, mine);
  }
  assert.match(splitNotes(box).notes, /£9 gift/);
  for (const odd of [full.replaceAll(' ', String.fromCharCode(160)), full.replace('of this order', 'of' + NL + 'this order')]) assert.deepEqual(splitNotes(odd), { notes: '', taxNumber: 'UK VAT 370 6004 28, GBP 123.17', giftMessage: '' });
});

test('VAT lines from Etsy, eBay and Amazon are recognised', () => {
  for (const n of ["Etsy's UK VAT number: 370 6004 28", 'eBay VAT number: GB 123 4567 89', 'Amazon’s UK VAT number: GB123456789', 'Etsy’s IOSS number: IM3720000224', 'UK VAT 370 6004 28', 'Amazon UK VAT: GB123456789', 'eBay VAT number - GB 123 4567 89', 'IOSS IM3720000224', "Etsy's IOSS number, IM3720000224"]) assert.deepEqual(splitNotes(['Fragile', n, '£20.50'].join(NL)), { notes: 'Fragile', taxNumber: n + ' £20.50', giftMessage: '' }, n);
});

test('ordinary notes are left alone', () => {
  for (const n of ['Tax: please add an invoice', 'Fragile', '', 'A gift for my mom', 'The taxi will pick it up', 'Please write my name on your package', 'The buyer asked about the UK VAT number', 'VAT invoice needed, 2 copies', 'VAT 12345678 is wrong on the invoice, please call the buyer', 'IOSS 1234567890 and please make it size 7']) assert.deepEqual(splitNotes(n), { notes: n, taxNumber: '', giftMessage: '' }, n);
});
