/* bizimcari.net — Gelen Faturalar: XML yükleme, eşleştirme, onay ve cari/stok kaydı.
   Ana sayfadaki (index.html) genel değişken ve yardımcıları kullanır. Kayıtlar gelenF, ürün eşleşmeleri urunEs listesindedir. */
const GF_YOK = '-', GF_YENI = '+';                     // kalem hedefi: stoka işleme / yeni stok kartı
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const gfBekleyen = () => gelenF.filter(g => g.d === 'Bekliyor');
const gfAnahtar = (g, l) => [g.sat.vkn || g.sat.ad, l.kod, normH(l.a)].join('|');
const gfYenile = () => { const y = window.scrollY; route(); window.scrollTo(0, y) };
const gfBul = id => gelenF.find(g => g.id === id);
const gfPara = (n, pb) => F(n) + ' ' + (pb === 'TRY' ? '₺' : esc(pb));

/* ---------- dosya yükleme ---------- */
async function gfDosyalar(f) {
  if (/\.zip$/i.test(f.name)) {
    await xlsxHazir();
    const z = XLSX.CFB.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' });
    return z.FileIndex.filter(x => x.type === 2 && /\.xml$/i.test(x.name)).map(x => ({ ad: x.name, b: Uint8Array.from(x.content) }));
  }
  return [{ ad: f.name, b: new Uint8Array(await f.arrayBuffer()) }];
}
async function gfYukle(inp) {
  const fs = [...(inp.files || [])]; if (!fs.length) return;
  let yeni = 0, eski = 0; const hata = [];
  for (const f of fs) {
    if (f.size > 25e6) { hata.push(f.name + ': dosya 25 MB sınırını aşıyor.'); continue }
    let L; try { L = await gfDosyalar(f) } catch (e) { hata.push(f.name + ': dosya açılamadı.'); continue }
    if (!L.length) hata.push(f.name + ': içinde XML dosyası yok.');
    for (const d of L) try {
      UBL.oku(d.b).forEach(g => {
        if (gelenF.some(x => x.id === g.id || (x.no === g.no && x.sat.vkn === g.sat.vkn))) { eski++; return }
        gelenF.push({ ...g, d: 'Bekliyor', gel: BUGUN }); yeni++;
      });
    } catch (e) { hata.push(d.ad + ': ' + e.message) }
  }
  window._gh = hata;
  toast(yeni + ' yeni fatura alındı.' + (eski ? ' ' + eski + ' fatura zaten kayıtlıydı.' : '') + (hata.length ? ' ' + hata.length + ' dosya okunamadı.' : ''));
  route();
}

/* ---------- eşleştirme ---------- */
const gfCari = g => (g.sat.vkn && hesaplar.find(h => h.vkn === g.sat.vkn)) || hesaplar.find(h => h.ad === g.sat.ad && (!h.vkn || !g.sat.vkn)) || null;
const gfSiparisler = c => alis.filter(o => o.c === c && !o.ms && !faturalar.some(f => f.sp === o.no));
function gfAc(id) {
  const g = gfBul(id); if (!g) return;
  if (window._ge && window._ge.id === id) { window._ge = null; return route() }
  const h = gfCari(g);
  window._ge = {
    id, c: h ? h.ad : '', sip: '', kur: g.kur || '',
    s: g.kl.map(l => {
      const e = urunEs.find(x => x.id === gfAnahtar(g, l));
      if (e && (e.k === GF_YOK || sk(e.k))) return { h: e.k, x: e.x || 1 };
      const st = stok.find(x => normH(x.a) === normH(l.a)); return { h: st ? st.k : '', x: 1 };
    })
  };
  route(); const b = document.getElementById('gfform'); if (b) b.scrollIntoView();
}
function gfUyari(g, e) {
  const u = [], kal0 = sum(g.kl, l => l.net), ver = sum(g.kdv, x => x.k);
  if (/IADE/i.test(g.tip)) u.push('Bu bir iade faturası. Onaylarsanız tutar, hesabın alacağına yazılır ve ürünler stoka girer.');
  if (g.tev) u.push('Tevkifatlı fatura. Cariye, tevkifat düşülmüş ödenecek tutar yazılır.');
  if (g.pb !== 'TRY') u.push('Dövizli fatura (' + g.pb + '). Tutarlar aşağıdaki kurla ₺’ye çevrilir.');
  if (g.on) u.push('Faturada ' + gfPara(g.on, g.pb) + ' ön ödeme görünüyor. Cariye yazılacak tutarı kontrol edin.');
  if (Math.abs(kal0 - g.m) > .05) u.push('Kalemlerin toplamı ile matrah farklı (' + gfPara(g.m - kal0, g.pb) + '). Fark, belge altı iskonto veya masraf olabilir; ayrı satır olarak yazılır.');
  if (Math.abs(g.m + ver - g.tev - gfOdenecek(g)) > .05) u.push('Matrah ve KDV toplamı ödenecek tutarla aynı değil. Faturada başka vergi, yuvarlama veya ön ödeme olabilir.');
  if (e && !e.sip) { const t = gfOdenecek(g) * (+e.kur || 0), b = alis.find(o => o.c === e.c && !o.gf && Math.abs(o.v - t) < 1 && Math.abs(gunFark(g.t, o.t)) <= 30); if (b) u.push('Aynı tutarda bir alım kaydı zaten var: ' + b.no + ' (' + b.t + '). Aynı alım ise aşağıdan o siparişe bağlayın.') }
  return u;
}
const gfOdenecek = g => g.odenecek > 0 ? g.odenecek : r2(g.dahil - g.tev);

/* ---------- onay ---------- */
function gfOnayla() {
  const e = window._ge, g = e && gfBul(e.id); if (!g || g.d !== 'Bekliyor') return;
  const kur = g.pb === 'TRY' ? 1 : +e.kur; if (!(kur > 0)) return toast('Döviz kurunu girin.');
  const v = r2(gfOdenecek(g) * kur); if (!(v > 0)) return toast('Faturanın ödenecek tutarı okunamadı.');
  if (alis.some(o => o.gf === g.id) || faturalar.some(f => f.gf === g.id)) return toast('Bu fatura zaten işlenmiş.');
  const bagli0 = e.sip ? alis.find(o => o.no === e.sip) : null;
  if (e.sip && !bagli0) return toast('Seçilen alım siparişi bulunamadı.');
  if (!bagli0) for (let i = 0; i < g.kl.length; i++) {
    if (!e.s[i].h) return toast((i + 1) + '. kalem için stok kartı seçin.');
    if (e.s[i].h !== GF_YOK && !(e.s[i].x > 0)) return toast((i + 1) + '. kalemin çarpanı sıfırdan büyük olmalı.');
    if (![GF_YOK, GF_YENI].includes(e.s[i].h) && !sk(e.s[i].h)) return toast((i + 1) + '. kalemin stok kartı artık yok, yeniden seçin.');
  }
  /* cari */
  let c = e.c;
  if (!c) {
    if (!g.sat.ad) return toast('Satıcı ünvanı okunamadı. Listeden bir cari seçin.');
    c = tum().includes(g.sat.ad) ? g.sat.ad + ' (' + (g.sat.vkn || g.no) + ')' : g.sat.ad;
    const iade = /IADE/i.test(g.tip), { ad, ...b } = g.sat;
    hesaplar.push({ ad: c, tip: iade ? 'Müşteri' : 'Tedarikçi', ...b, vade: 30, risk: 0, durum: 'Aktif' }); (iade ? cariler : tedarik).push(c);
  }
  const h = hesaplar.find(x => x.ad === c); if (!h) return toast('Seçilen cari bulunamadı.');
  if (!h.vkn && g.sat.vkn) h.vkn = g.sat.vkn;
  const vade = g.vade || gunEkle(g.t, h.vade || 30), kd = g.kdv.map(x => ({ o: x.o, m: r2(x.m * kur), k: r2(x.k * kur) })), m = r2(g.m * kur), kt = r2(sum(kd, x => x.k)), oran = kd.map(x => x.o).sort((a, b) => a - b);
  const gv = { y: oran.join(', ') || '0', bt: m, kd: kt }, fno0 = 'FTR-' + YIL + '-' + pad(sn(faturalar)), iz = { c, f: fno0, sv: [], st: [] };
  /* alış kaydı ve stok */
  let o = bagli0;
  if (o) {
    iz.es = { v: o.v, vade: o.vade, gv: o.gv || null }; o.v = v; o.gv = gv; if (g.vade) o.vade = g.vade;
  } else {
    const no = 'ALS-' + YIL + '-' + pad(sn(alis)), s = [];
    g.kl.forEach((l, i) => {
      const sc = e.s[i], tut = r2((l.net + l.kdv) * kur), anahtar = gfAnahtar(g, l); let st = null, a = l.a, q = l.q;
      if (sc.h === GF_YOK) { if (stok.some(x => x.a === a)) a += ' (hizmet / masraf)' }
      else {
        q = l.q * sc.x;
        if (sc.h === GF_YENI) {
          st = stok.find(x => normH(x.a) === normH(l.a));                     // aynı faturada ikinci kez geçen yeni ürün
          if (!st) { st = { k: kodYeni(), a: l.a, d: depolar[0], q: 0, m: 0, f: r2(tut / q), b2b: true }; stok.push(st) }
        } else st = sk(sc.h);
        a = st.a; st.q = +(st.q + q).toFixed(6);
        const sv = 'SVK-' + pad(sn(sevkler)); sevkler.push({ no: sv, t: g.t, sip: no, a, q, tur: 'Alış', ir: fno0 });
        iz.sv.push(sv); iz.st.push({ k: st.k, q });
      }
      s.push({ a, q, f: tut / q });
      const es = { id: anahtar, k: st ? st.k : GF_YOK, x: sc.x || 1 }, ix = urunEs.findIndex(x => x.id === anahtar); if (ix < 0) urunEs.push(es); else urunEs[ix] = es;
    });
    const fark = r2(v - sum(s, x => x.q * x.f)); if (fark) s.push({ a: 'Fatura farkı (iskonto / tevkifat / yuvarlama)', q: 1, f: fark });
    o = { no, t: g.t, c, v, d: 'Teslim alındı', s, vade, od: false, gv, gf: g.id }; alis.push(o);
  }
  /* fatura */
  faturalar.push({
    no: fno0, tur: 'Alış', c, m, kdv: oran.length === 1 ? oran[0] : gv.y, t: g.t, vade: o.vade, eb: 'Gelen', sp: o.no, gf: g.id, gno: g.no, kd, kt, tp: v,
    kl: g.kl.map(l => ({ a: l.a, q: l.q, f: l.net * kur / l.q }))
  });
  iz.o = o.no; g.d = 'İşlendi'; g.iz = iz; window._ge = null;
  toast(g.no + ' işlendi: ' + c + ' hesabına ' + TL(v) + ' yazıldı.'); route();
}
function gfGeriAl(id) {
  const g = gfBul(id); if (!g || g.d !== 'İşlendi') return;
  const z = g.iz, o = alis.find(x => x.no === z.o && (z.es || x.gf === id));
  if (o && o.od && !z.es) return toast('Bu alış ödendi olarak işaretli, geri alınamaz.');
  if (window._gq !== id) { window._gq = id; toast('Cari ve stok kaydı silinecek. Onaylamak için bir kez daha basın.'); return gfYenile() }
  window._gq = null;
  if (o && z.es) { o.v = z.es.v; o.vade = z.es.vade; if (z.es.gv) o.gv = z.es.gv; else delete o.gv }
  else if (o) alis.splice(alis.indexOf(o), 1);
  faturalar = faturalar.filter(f => f.gf !== id);
  sevkler = sevkler.filter(s => !(z.sv.includes(s.no) && s.sip === z.o));
  z.st.forEach(x => { const s = sk(x.k); if (s) s.q = +(s.q - x.q).toFixed(6) });
  g.d = 'Bekliyor'; delete g.iz; toast(g.no + ' geri alındı, yeniden onay bekliyor.'); route();
}
function gfDurum(id, d) { const g = gfBul(id); if (!g || g.d === 'İşlendi') return; g.d = d; window._ge = null; toast(g.no + (d === 'Yok sayıldı' ? ' yok sayıldı.' : ' yeniden onay bekliyor.')); route() }

/* ---------- ekran ---------- */
function gfForm(g) {
  const e = window._ge, kur = g.pb === 'TRY' ? 1 : +e.kur || 0, sip = e.c ? gfSiparisler(e.c) : [], u = gfUyari(g, e), h = gfCari(g);
  const sec = (v, m, s) => `<option value="${esc(v)}" ${s ? 'selected' : ''}>${esc(m)}</option>`;
  const kart0 = (l, i) => e.sip ? '—' : `<select aria-label="${i + 1}. kalemin stok kartı" onchange="window._ge.s[${i}].h=this.value">${sec('', 'Seçin…', !e.s[i].h)}${sec(GF_YENI, '+ Yeni stok kartı aç', e.s[i].h === GF_YENI)}${sec(GF_YOK, 'Stoka işleme (hizmet / masraf)', e.s[i].h === GF_YOK)}${stok.map(s => sec(s.k, s.a + ' — ' + s.d, e.s[i].h === s.k)).join('')}</select>`;
  const carpan = (l, i) => e.sip ? '—' : `<input type="number" min="0" step="any" value="${e.s[i].x}" style="width:80px" aria-label="${i + 1}. kalemin çarpanı" onchange="window._ge.s[${i}].x=+this.value">`;
  return `<div class="card" id="gfform" style="scroll-margin-top:90px"><div class="bar" style="justify-content:space-between"><h2 style="margin:0">${esc(g.no)} — ${esc(g.sat.ad || 'Ünvan yok')}</h2><button class="btn o s" onclick="gfAc('${g.id}')">Kapat</button></div>
<p class="lead">Satıcı vergi no: ${esc(g.sat.vkn || '—')} · Tarih: ${g.t} · Vade: ${g.vade || 'faturada yok'} · Tür: ${esc(g.tip || '—')}<br>Alıcı: ${esc(g.al.ad || '—')} (${esc(g.al.vkn || '—')})</p>
${u.length ? `<div class="err">${u.map(esc).join('<br>')}</div>` : ''}
<div class="fg"><label class="fl">Cari hesap<select onchange="window._ge.c=this.value;window._ge.sip='';gfYenile()">${sec('', '+ Yeni hesap aç: ' + (g.sat.ad || '—'), !e.c)}${hesaplar.map(x => sec(x.ad, x.ad + (h && x.ad === h.ad ? ' (eşleşti)' : ''), x.ad === e.c)).join('')}</select></label>
<label class="fl">Alış kaydı<select onchange="window._ge.sip=this.value;gfYenile()">${sec('', 'Yeni alış kaydı aç, ürünleri stoka ekle', !e.sip)}${sip.map(o => sec(o.no, o.no + ' siparişine bağla (' + o.t + ', ' + TL(o.v) + ')', e.sip === o.no)).join('')}</select></label>
${g.pb === 'TRY' ? '' : `<label class="fl">${esc(g.pb)} kuru (₺)<input type="number" min="0" step="any" value="${e.kur}" onchange="window._ge.kur=this.value;gfYenile()"></label>`}</div>
${e.sip ? '<p class="small" style="text-align:left">Siparişin tutarı fatura tutarıyla güncellenir. Stok değişmez; ürünleri Sevkiyat sayfasından teslim alırsınız.</p>' : '<p class="small" style="text-align:left">Çarpan: faturadaki 1 birimin stokta kaç birim ettiği. Örneğin 24’lük koli için 24 yazın. Seçimleriniz bu satıcının sonraki faturalarında hatırlanır. Yeni kartın birim fiyatı KDV dahil alış fiyatıdır, satış fiyatınızı sonra düzenleyin.</p>'}
${tablo(['Faturadaki ürün', 'Miktar', 'Tutar (KDV hariç)', 'KDV', 'Stok kartı', 'Çarpan'], g.kl.map((l, i) => [esc(l.a) + (l.kod ? `<br><small>${esc(l.kod)}</small>` : ''), qf(l.q) + ' ' + esc(l.br), gfPara(l.net, g.pb), '%' + l.o, kart0(l, i), carpan(l, i)]), [1, 2, 3])}
<table class="kt" style="margin:12px 0 12px auto;width:auto;font-size:15px"><tr><td>Matrah</td><td class="r">${gfPara(g.m, g.pb)}</td></tr>${g.kdv.map(x => `<tr><td>KDV (%${x.o})</td><td class="r">${gfPara(x.k, g.pb)}</td></tr>`).join('')}${g.tev ? `<tr><td>Tevkifat</td><td class="r">−${gfPara(g.tev, g.pb)}</td></tr>` : ''}<tr><td><b>Cariye yazılacak</b></td><td class="r"><b>${kur ? TL(gfOdenecek(g) * kur) : 'Kur girin'}</b></td></tr></table>
<div class="bar"><button class="btn" onclick="gfOnayla()">Onayla ve işle</button><button class="btn o" onclick="gfDurum('${g.id}','Yok sayıldı')">Yok say</button></div></div>`;
}
function gelenFaturaS() {
  const f = window._gs || 'Bekliyor', g = window._ge && gfBul(window._ge.id), L = gelenF.filter(x => f === 'Tümü' || x.d === f).sort((a, b) => a.t < b.t ? 1 : -1), hata = window._gh || [];
  return bas('Gelen Faturalar', 'Tedarikçi e-Faturalarını yükleyin, kontrol edip onaylayın. Onaylamadan cari ve stok değişmez.') +
    `<div class="card"><div class="bar"><label class="btn" style="cursor:pointer">XML veya ZIP yükle<input id="gfdosya" type="file" accept=".xml,.zip" multiple style="display:none" onchange="gfYukle(this)"></label><select aria-label="Durum filtresi" onchange="window._gs=this.value;route()">${['Bekliyor', 'İşlendi', 'Yok sayıldı', 'Tümü'].map(x => `<option ${x === f ? 'selected' : ''}>${x}</option>`).join('')}</select></div>${hata.length ? `<div class="err">${hata.map(esc).join('<br>')}</div>` : ''}
${L.length ? tablo(['Fatura no', 'Tarih', 'Satıcı', 'Kalem', 'Ödenecek', 'Durum', ''], L.map(x => [esc(x.no), x.t, esc(x.sat.ad), x.kl.length, gfPara(gfOdenecek(x), x.pb), rozet(x.d === 'İşlendi' ? 'Onaylandı' : 'Bekliyor').replace(/Onaylandı|Bekliyor/, x.d),
      x.d === 'Bekliyor' ? `<button class="btn s" onclick="gfAc('${x.id}')">İncele</button>` : x.d === 'İşlendi' ? `<button class="btn o s" onclick="window._fd='${x.iz.f}';go('fatura')">Faturayı aç</button> <button class="btn s ${window._gq === x.id ? 'red' : ''}" onclick="gfGeriAl('${x.id}')">${window._gq === x.id ? 'Evet, geri al' : 'Geri al'}</button>` : `<button class="btn o s" onclick="gfDurum('${x.id}','Bekliyor')">Onaya geri koy</button>`]), [3, 4]) : '<p class="lead">Bu listede fatura yok.</p>'}</div>` + (g && g.d === 'Bekliyor' ? gfForm(g) : '');
}
const gfBildirim = () => { const n = gfBekleyen().length; return n ? `<div class="ais"><div class="t"><b>${n} gelen fatura onayınızı bekliyor</b><br>Toplam ${TL(sum(gfBekleyen(), g => gfOdenecek(g) * (g.kur || 0)))}</div><button onclick="go('gelenbelge')">Faturaları gör</button></div>` : '' };
