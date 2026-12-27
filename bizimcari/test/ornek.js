'use strict';
/* Testler için uydurma UBL-TR fatura üretir. */
const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const vergi = (o, m, k, kod = '0015') => `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="TRY">${m}</cbc:TaxableAmount><cbc:TaxAmount currencyID="TRY">${k}</cbc:TaxAmount><cbc:Percent>${o}</cbc:Percent><cac:TaxCategory><cac:TaxScheme><cbc:Name>KDV</cbc:Name><cbc:TaxTypeCode>${kod}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;
const taraf = (et, ad, vkn) => `<cac:${et}><cac:Party><cac:PartyIdentification><cbc:ID schemeID="MERSISNO">0123456789012345</cbc:ID></cac:PartyIdentification><cac:PartyIdentification><cbc:ID schemeID="VKN">${vkn}</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>${e(ad)}</cbc:Name></cac:PartyName><cac:PostalAddress><cbc:StreetName>Örnek Sk.</cbc:StreetName><cbc:CitySubdivisionName>Seyhan</cbc:CitySubdivisionName><cbc:CityName>Adana</cbc:CityName></cac:PostalAddress><cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>Seyhan</cbc:Name></cac:TaxScheme></cac:PartyTaxScheme></cac:Party></cac:${et}>`;
/* kl: [ad, kod, miktar, birim, net, kdv oranı] */
module.exports = function ornek({ no, uuid, t = '2026-12-20', vade = '', tip = 'SATIS', pb = 'TRY', kur = '', satici = 'Örnek Ambalaj A.Ş.', vkn = '1234567890', kl, isk = 0, tev = 0, kodlama = 'UTF-8' }) {
  const net = kl.reduce((s, l) => s + l[4], 0), m = net - isk, oran = {};
  kl.forEach(l => oran[l[5]] = (oran[l[5]] || 0) + l[4] * m / net);
  const top = Object.entries(oran), kdv = top.reduce((s, [o, x]) => s + x * o / 100, 0), f = n => n.toFixed(2);
  return `<?xml version="1.0" encoding="${kodlama}"?>
<!-- örnek --><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:a" xmlns:cbc="urn:b"><cbc:ProfileID>TICARIFATURA</cbc:ProfileID><cbc:ID>${no}</cbc:ID><cbc:UUID>${uuid}</cbc:UUID><cbc:IssueDate>${t}</cbc:IssueDate><cbc:InvoiceTypeCode>${tip}</cbc:InvoiceTypeCode><cbc:Note><![CDATA[a < b & c]]></cbc:Note><cbc:DocumentCurrencyCode>${pb}</cbc:DocumentCurrencyCode>
${taraf('AccountingSupplierParty', satici, vkn)}${taraf('AccountingCustomerParty', 'Alıcı Ltd.', '9876543210')}
${vade ? `<cac:PaymentMeans><cbc:PaymentDueDate>${vade}</cbc:PaymentDueDate></cac:PaymentMeans>` : ''}${kur ? `<cac:PricingExchangeRate><cbc:CalculationRate>${kur}</cbc:CalculationRate></cac:PricingExchangeRate>` : ''}
<cac:TaxTotal><cbc:TaxAmount>${f(kdv)}</cbc:TaxAmount>${top.map(([o, x]) => vergi(o, f(x), f(x * o / 100))).join('')}</cac:TaxTotal>${tev ? `<cac:WithholdingTaxTotal><cbc:TaxAmount>${f(tev)}</cbc:TaxAmount></cac:WithholdingTaxTotal>` : ''}
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount>${f(net)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount>${f(m)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount>${f(m + kdv)}</cbc:TaxInclusiveAmount><cbc:PayableAmount>${f(m + kdv - tev)}</cbc:PayableAmount></cac:LegalMonetaryTotal>
${kl.map((l, i) => `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="${l[3]}">${l[2]}</cbc:InvoicedQuantity><cbc:LineExtensionAmount>${f(l[4])}</cbc:LineExtensionAmount><cac:TaxTotal>${vergi(l[5], f(l[4]), f(l[4] * l[5] / 100))}</cac:TaxTotal><cac:Item><cbc:Name>${e(l[0])}</cbc:Name>${l[1] ? `<cac:SellersItemIdentification><cbc:ID>${l[1]}</cbc:ID></cac:SellersItemIdentification>` : ''}</cac:Item><cac:Price><cbc:PriceAmount>${l[4] / l[2]}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`).join('')}</Invoice>`;
};
