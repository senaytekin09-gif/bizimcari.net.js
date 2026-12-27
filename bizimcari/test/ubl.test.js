'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const UBL = require('../public/ubl.js'), ornek = require('./ornek.js');
const uuid = 'A1B2C3D4-0000-4000-8000-000000000001', kl = [['Koli Bandı', 'KB1', 10, 'C62', 1000, 20], ['Un & şeker', '', 5, 'KGM', 500, 1]];

test('satıcı, kalem, KDV ve toplamlar okunur', () => {
  const [g] = UBL.oku(ornek({ no: 'ABC2026000000001', uuid, kl, vade: '2027-01-15' }));
  assert.equal(g.id, uuid.toLowerCase()); assert.equal(g.sat.vkn, '1234567890'); assert.equal(g.sat.ad, 'Örnek Ambalaj A.Ş.');
  assert.equal(g.al.vkn, '9876543210'); assert.equal(g.vade, '2027-01-15'); assert.equal(g.m, 1500); assert.equal(g.odenecek, 1705);
  assert.deepEqual(g.kdv.map(x => [x.o, x.k]).sort((a, b) => a[0] - b[0]), [[1, 5], [20, 200]]);
  assert.deepEqual(g.kl.map(l => [l.a, l.kod, l.q, l.br, l.net, l.o, l.kdv]), [['Koli Bandı', 'KB1', 10, 'adet', 1000, 20, 200], ['Un & şeker', '', 5, 'kg', 500, 1, 5]]);
});
test('tevkifat ve döviz kuru okunur', () => {
  const [g] = UBL.oku(ornek({ no: 'T1', uuid, kl, tev: 100 })); assert.equal(g.tev, 100); assert.equal(g.odenecek, 1605);
  const [d] = UBL.oku(ornek({ no: 'D1', uuid, kl, pb: 'USD', kur: '42.5' })); assert.equal(d.kur, 42.5);
  assert.equal(UBL.oku(ornek({ no: 'D2', uuid, kl, pb: 'USD' }))[0].kur, 0);
});
test('zarf içindeki fatura ve ISO-8859-9 kodlama okunur', () => {
  const x = ornek({ no: 'Z1', uuid, kl });
  assert.equal(UBL.oku('<sh:Zarf>' + x.replace(/<\?.*?\?>/, '') + '</sh:Zarf>').length, 1);
  const T = { 'İ': 0xDD, 'ı': 0xFD, 'Ş': 0xDE, 'ş': 0xFE, 'Ğ': 0xD0, 'ğ': 0xF0 }, b = Uint8Array.from([...ornek({ no: 'I1', uuid, kl, kodlama: 'ISO-8859-9' })].map(c => T[c] || c.charCodeAt(0)));
  assert.equal(UBL.oku(b)[0].kl[0].a, 'Koli Bandı');
});
test('bozuk, yarım veya fatura olmayan dosya reddedilir', () => {
  const x = ornek({ no: 'B1', uuid, kl });
  assert.throws(() => UBL.oku(x.slice(0, 900))); assert.throws(() => UBL.oku('<ApplicationResponse/>'), /bulunamadı/);
  assert.throws(() => UBL.oku('<!DOCTYPE a [<!ENTITY b "c">]>' + x), /izin/); assert.throws(() => UBL.oku('merhaba'));
});
