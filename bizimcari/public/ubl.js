/* bizimcari.net — UBL-TR e-Fatura / e-Arşiv XML okuyucu.
   Dış paket kullanmaz; hem tarayıcıda (window.UBL) hem Node.js'te (require) çalışır. */
(function (kok, uret) {
  if (typeof module === 'object' && module.exports) module.exports = uret(); else kok.UBL = uret();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- küçük XML ayrıştırıcı (ad alanı önekleri atılır) ---------- */
  const VAR = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const kacis = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (t, k) => {
    if (k[0] === '#') { const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }
    return Object.prototype.hasOwnProperty.call(VAR, k) ? VAR[k] : t;
  });
  const yerel = ad => ad.slice(ad.indexOf(':') + 1);
  function ayristir(x) {
    const kok = { ad: '', oz: {}, c: [], y: '' }, yig = [kok];
    let i = 0;
    const son = (d, b) => { const n = x.indexOf(d, b); if (n < 0) throw new Error('XML dosyası eksik veya bozuk.'); return n; };
    while (i < x.length) {
      const ust = yig[yig.length - 1];
      if (x[i] !== '<') { let n = x.indexOf('<', i); if (n < 0) n = x.length; ust.y += kacis(x.slice(i, n)); i = n; continue; }
      if (x.startsWith('<!--', i)) { i = son('-->', i + 4) + 3; continue; }
      if (x.startsWith('<![CDATA[', i)) { const n = son(']]>', i + 9); ust.y += x.slice(i + 9, n); i = n + 3; continue; }
      if (x.startsWith('<?', i)) { i = son('?>', i + 2) + 2; continue; }
      if (x.startsWith('<!', i)) throw new Error('XML dosyasında izin verilmeyen bir tanım var.');
      let n = i + 1, tirnak = '';                                   // öznitelik içindeki '>' etiketi bitirmez
      for (; n < x.length && (tirnak || x[n] !== '>'); n++) { if (tirnak) { if (x[n] === tirnak) tirnak = ''; } else if (x[n] === '"' || x[n] === "'") tirnak = x[n]; }
      if (n >= x.length) throw new Error('XML dosyası eksik veya bozuk.');
      const et = x.slice(i + 1, n); i = n + 1;
      if (et[0] === '/') { if (yig.length < 2 || ust.ad !== yerel(et.slice(1).trim())) throw new Error('XML dosyası eksik veya bozuk.'); yig.pop(); continue; }
      const kapali = et.endsWith('/'), g = kapali ? et.slice(0, -1) : et, m = g.match(/^[^\s]+/);
      if (!m) throw new Error('XML dosyası eksik veya bozuk.');
      const d = { ad: yerel(m[0]), oz: {}, c: [], y: '' };
      for (const a of g.slice(m[0].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) d.oz[yerel(a[1])] = kacis(a[3] ?? a[4] ?? '');
      ust.c.push(d); if (!kapali) yig.push(d);
      if (yig.length > 200) throw new Error('XML dosyası beklenenden derin.');
    }
    if (yig.length !== 1) throw new Error('XML dosyası eksik veya bozuk.');
    return kok;
  }
  const hep = (d, ad) => d ? d.c.filter(x => x.ad === ad) : [];
  const in_ = (d, yol) => yol.split('/').reduce((a, ad) => a && a.c.find(x => x.ad === ad), d);
  const yz = (d, yol) => { const x = in_(d, yol); return x ? x.y.replace(/\s+/g, ' ').trim() : ''; };
  const sy = (d, yol) => { const t = yz(d, yol), n = Number(t); return t && Number.isFinite(n) ? n : 0; };
  function bul(d, ad, r) { d.c.forEach(x => { if (x.ad === ad) r.push(x); else bul(x, ad, r); }); return r; }

  /* ---------- karakter kodlaması ---------- */
  function metin(b) {
    const u = b instanceof Uint8Array ? b : new Uint8Array(b);
    let k = 'utf-8';
    if (u[0] === 0xff && u[1] === 0xfe) k = 'utf-16le';
    else if (u[0] === 0xfe && u[1] === 0xff) k = 'utf-16be';
    else { const m = String.fromCharCode(...u.slice(0, 200)).match(/encoding\s*=\s*["']([\w-]+)/i); if (m) k = m[1].toLowerCase(); }
    let c; try { c = new TextDecoder(k); } catch { c = new TextDecoder('utf-8'); }
    return c.decode(u).replace(/^\uFEFF/, '');
  }

  /* ---------- fatura ---------- */
  const BIRIM = { C62: 'adet', NIU: 'adet', H87: 'adet', EA: 'adet', KGM: 'kg', GRM: 'g', TNE: 'ton', LTR: 'lt', MLT: 'ml', MTR: 'm', CMT: 'cm', MTK: 'm²', MTQ: 'm³', BX: 'kutu', CT: 'koli', PA: 'paket', PK: 'paket', SET: 'set', PR: 'çift', RO: 'rulo', BG: 'torba', KWH: 'kWh', HUR: 'saat', DAY: 'gün', MON: 'ay', ANN: 'yıl', DZN: 'düzine', PF: 'palet' };
  const KDV = '0015';
  const vergiler = d => hep(d, 'TaxTotal').flatMap(t => hep(t, 'TaxSubtotal')).map(s => ({
    kod: yz(s, 'TaxCategory/TaxScheme/TaxTypeCode'), o: in_(s, 'Percent') ? sy(s, 'Percent') : sy(s, 'TaxCategory/Percent'), m: sy(s, 'TaxableAmount'), k: sy(s, 'TaxAmount')
  }));
  const tarih = s => /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
  function taraf(p) {
    p = in_(p, 'Party'); if (!p) return { ad: '', vkn: '' };
    const no = hep(p, 'PartyIdentification').map(x => in_(x, 'ID')).filter(x => x && /^(VKN|TCKN)$/i.test(x.oz.schemeID || '')).map(x => x.y.trim()).find(x => /^\d{10,11}$/.test(x)) || '';
    return {
      ad: yz(p, 'PartyName/Name') || [yz(p, 'Person/FirstName'), yz(p, 'Person/FamilyName')].filter(Boolean).join(' '),
      vkn: no, vd: yz(p, 'PartyTaxScheme/TaxScheme/Name'),
      adr: [yz(p, 'PostalAddress/StreetName'), yz(p, 'PostalAddress/BuildingNumber')].filter(Boolean).join(' No: '),
      il: yz(p, 'PostalAddress/CityName'), ilce: yz(p, 'PostalAddress/CitySubdivisionName'),
      tel: yz(p, 'Contact/Telephone'), mail: yz(p, 'Contact/ElectronicMail')
    };
  }
  function fatura(f) {
    const no = yz(f, 'ID').replace(/[^\w-]/g, ''), t = tarih(yz(f, 'IssueDate')), top = in_(f, 'LegalMonetaryTotal');
    if (!no || !t || !top) throw new Error('Faturanın numarası, tarihi veya toplamı okunamadı.');
    const sat = taraf(in_(f, 'AccountingSupplierParty')), uuid = yz(f, 'UUID').toLowerCase();
    const V = vergiler(f), kdvler = [];
    V.filter(v => v.kod === KDV).forEach(v => { const e = kdvler.find(x => x.o === v.o); if (e) { e.m += v.m; e.k += v.k; } else kdvler.push({ o: v.o, m: v.m, k: v.k }); });
    const kl = hep(f, 'InvoiceLine').map(l => {
      const net = sy(l, 'LineExtensionAmount'), k = vergiler(l).filter(v => v.kod === KDV), q = sy(l, 'InvoicedQuantity'), br = in_(l, 'InvoicedQuantity'), bk = br ? br.oz.unitCode || '' : '';
      const o = k.length ? k[0].o : kdvler.length === 1 ? kdvler[0].o : 0;
      return { a: yz(l, 'Item/Name') || yz(l, 'Item/Description') || 'Adsız kalem', kod: yz(l, 'Item/SellersItemIdentification/ID'), q: q > 0 ? q : 1, br: BIRIM[bk] || bk, net, o, kdv: k.length ? k.reduce((s, v) => s + v.k, 0) : net * o / 100 };
    });
    const pb = yz(f, 'DocumentCurrencyCode') || 'TRY';
    const m = sy(top, 'TaxExclusiveAmount') || sy(top, 'LineExtensionAmount'), dahil = sy(top, 'TaxInclusiveAmount');
    const tev = hep(f, 'WithholdingTaxTotal').reduce((s, x) => s + sy(x, 'TaxAmount'), 0), odenecek = sy(top, 'PayableAmount');
    const vade = [...hep(f, 'PaymentMeans'), ...hep(f, 'PaymentTerms')].map(x => tarih(yz(x, 'PaymentDueDate'))).filter(Boolean).sort().pop() || '';
    return {
      id: /^[0-9a-f-]{32,36}$/.test(uuid) ? uuid : (sat.vkn + '-' + no), no, t, vade, tip: yz(f, 'InvoiceTypeCode'), sen: yz(f, 'ProfileID'), pb, kur: pb === 'TRY' ? 1 : sy(f, 'PricingExchangeRate/CalculationRate'),
      sat, al: (({ ad, vkn }) => ({ ad, vkn }))(taraf(in_(f, 'AccountingCustomerParty'))), m, kdv: kdvler, dahil, tev, odenecek, on: sy(top, 'PrepaidAmount'), kl
    };
  }
  function oku(x) {
    const kok = ayristir(typeof x === 'string' ? x : metin(x)), F = bul(kok, 'Invoice', []);
    if (!F.length) throw new Error('Dosyada e-Fatura bulunamadı.');
    return F.map(fatura);
  }
  return { oku, ayristir, metin };
});
