// Richtprijs van een gemonteerde LEGRABOX-lade (Optimastore / LMC), uit de tabel laden-prijzen.json.
// Werkt in de browser (window.Laden) en in Node (module.exports), net als reken.js.
//
// De prijs van een lade = basis + perMeter x binnenbreedte / 1000           (regel uit "basis")
//                       + per gekozen optie: vast + perMeter x breedte / 1000 (regel uit "toeslagen")
// Een basisregel geldt voor één type (model + hoogte), één nominale lengte (NL) en één belasting (kg),
// met BLUMOTION, EXPANDO (binnenlade: vaste frontbevestiging), oriongrijs/antraciet en zonder extra's.
// Een toeslag kan gelden voor alle types ("*") of voor één type, en eventueel alleen voor één NL of één kg.
// De meest precieze regel wint. Een optie zonder regel, of met "zelf": true, krijgt het label
// "prijs zelf invullen": de app rekent ze niet mee en de lade blijft dan oranje.
(function (root) {
  'use strict';

  const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
  const rond = v => Math.round(v * 100) / 100;

  // de opties die de configurator kent, met wat de lade zonder die optie heeft
  const OPTIES = [
    { optie: 'tech', naam: 'Technologie', standaard: 'BLUMOTION', waarden: ['BLUMOTION', 'TIP-ON BLUMOTION', 'TIP-ON'] },
    { optie: 'zij', naam: 'Kleur zijwanden', standaard: 'Oriongrijs', waarden: ['Oriongrijs', 'Zijdewit', 'Carbonzwart mat', 'Inox'] },
    { optie: 'bodem', naam: 'Kleur bodem en rugwand', standaard: 'Antraciet', waarden: ['Antraciet', 'Wit', 'Zwart'] },
    { optie: 'front', naam: 'Frontbevestiging', standaard: 'EXPANDO', waarden: ['EXPANDO', 'Te schroeven', 'EXPANDO T'], alleen: 'standaard' },
    { optie: 'mat', naam: 'Inlegmat', standaard: '', waarden: ['', 'Nano - Wit', 'Nano - Zwart', 'Nano - Antracietgrijs', 'Geruit - Wit', 'Geruit - Antracietgrijs', 'Geruit - Zwart'] },
    { optie: 'bestek', naam: 'Besteklade AMBIA-LINE', standaard: '', waarden: ['', 'Voor bestek', 'Voor werkbestek'] },
    { optie: 'fs', naam: 'Frontstabilisator', standaard: false, waarden: [false, true], alleen: 'standaard' },
    { optie: 'zs', naam: 'Zijdelingse stabilisatie', standaard: false, waarden: [false, true] },
    { optie: 'opvul', naam: 'Opvullijst', standaard: '0', waarden: ['0', '1', '2'], alleen: 'binnen' }
  ];

  function typeVan(tabel, id) { return (tabel.types || []).find(t => t.id === id) || null; }

  // de basisregel voor type, NL en kg. Staat de NL er niet in, dan lineair tussen de twee dichtste NL's (geschat).
  function zoekBasis(tabel, type, nl, kg) {
    const rijen = (tabel.basis || []).filter(r => r.type === type && n(r.kg) === n(kg));
    const exact = rijen.find(r => n(r.nl) === n(nl));
    if (exact) return { rij: exact, geschat: false };
    const lager = rijen.filter(r => n(r.nl) < n(nl)).sort((a, b) => n(b.nl) - n(a.nl))[0];
    const hoger = rijen.filter(r => n(r.nl) > n(nl)).sort((a, b) => n(a.nl) - n(b.nl))[0];
    if (!lager || !hoger) return null;
    const f = (n(nl) - n(lager.nl)) / (n(hoger.nl) - n(lager.nl));
    return { rij: { type, nl: n(nl), kg: n(kg), basis: n(lager.basis) + f * (n(hoger.basis) - n(lager.basis)), perMeter: n(lager.perMeter) + f * (n(hoger.perMeter) - n(lager.perMeter)), datum: lager.datum }, geschat: true };
  }

  // de meest precieze toeslag voor één optie.
  // Volgorde: eigen type boven "*", eigen kg boven zonder kg. Regels met een NL: de exacte NL, anders lineair
  // tussen de twee dichtste gemeten NL's (buiten het bereik: de dichtste). Zonder regels met een NL: de regel zonder NL.
  const heeft = v => v != null && v !== '';
  // Een regel met bMin/bMax geldt alleen voor die binnenbreedtes (bv. een tweede TIP-ON-eenheid vanaf een bepaalde breedte).
  function zoekToeslag(tabel, type, optie, waarde, nl, kg, tech, b) {
    let c = (tabel.toeslagen || []).filter(r => r.optie === optie && String(r.waarde) === String(waarde)
      && (!r.type || r.type === '*' || r.type === type) && (!heeft(r.kg) || n(r.kg) === n(kg)) && (!r.tech || r.tech === tech)
      && (!heeft(r.bMin) || b == null || n(b) >= n(r.bMin)) && (!heeft(r.bMax) || b == null || n(b) <= n(r.bMax)));
    if (!c.length) return null;
    if (c.some(r => r.type === type)) c = c.filter(r => r.type === type);
    if (c.some(r => heeft(r.kg))) c = c.filter(r => heeft(r.kg));
    if (c.some(r => r.tech)) c = c.filter(r => r.tech);
    const metNl = c.filter(r => heeft(r.nl));
    if (!metNl.length) return c[0];
    const exact = metNl.find(r => n(r.nl) === n(nl));
    if (exact) return exact;
    const lager = metNl.filter(r => n(r.nl) < n(nl)).sort((a, b) => n(b.nl) - n(a.nl))[0];
    const hoger = metNl.filter(r => n(r.nl) > n(nl)).sort((a, b) => n(a.nl) - n(b.nl))[0];
    if (!lager || !hoger) return lager || hoger;
    if (lager.zelf || hoger.zelf) return lager.zelf ? lager : hoger;
    const f = (n(nl) - n(lager.nl)) / (n(hoger.nl) - n(lager.nl));
    return Object.assign({}, lager, { nl: n(nl), vast: n(lager.vast) + f * (n(hoger.vast) - n(lager.vast)), perMeter: n(lager.perMeter) + f * (n(hoger.perMeter) - n(lager.perMeter)), tussen: [n(lager.nl), n(hoger.nl)] });
  }

  // lade: { type, b (binnenbreedte corpus), nl, kg, tech, zij, bodem, front, mat, bestek, fs, zs, opvul }
  // uit:  { prijs, delen: [{naam, bedrag}], geschat, zelf: [namen], fouten: [teksten], omschrijving }
  function ladePrijs(lade, tabel) {
    const uit = { prijs: 0, delen: [], geschat: false, geschatReden: [], zelf: [], fouten: [], omschrijving: '' };
    const l = Object.assign({}, lade || {});
    const t = typeVan(tabel || {}, l.type);
    if (!t) { uit.fouten.push('Kies het type lade.'); return uit; }
    const b = n(l.b), nl = n(l.nl), kg = n(l.kg) || 40, tech = l.tech || 'BLUMOTION';
    if (!(b > 0)) uit.fouten.push('Vul de binnenbreedte van het corpus in.');
    else if ((t.bMin && b < t.bMin) || (t.bMax && b > t.bMax)) uit.fouten.push(`De binnenbreedte moet tussen ${t.bMin} en ${t.bMax} mm liggen.`);
    if (t.nls && t.nls.length && !t.nls.includes(nl)) uit.fouten.push(`NL ${nl} bestaat niet voor ${t.naam}. Kies ${t.nls.join(', ')}.`);
    if (t.kgs && t.kgs.length && !t.kgs.includes(kg)) uit.fouten.push(`${kg} kg bestaat niet voor ${t.naam}${nl ? ' bij NL ' + nl : ''}.`);
    const basis = zoekBasis(tabel, t.id, nl, kg);
    if (!basis && !uit.fouten.length) {
      const andere = (tabel.basis || []).filter(r => r.type === t.id && n(r.nl) === nl).map(r => n(r.kg));
      uit.fouten.push(andere.length ? `${kg} kg bestaat niet bij ${t.naam}, NL ${nl}. Kies ${[...new Set(andere)].join(' of ')} kg.` : `Geen prijs in de tabel voor ${t.naam}, NL ${nl}, ${kg} kg.`);
    }
    if (uit.fouten.length) { uit.omschrijving = omschrijving(l, t); return uit; }
    if (basis.geschat) { uit.geschat = true; uit.geschatReden.push('de NL staat niet in de tabel'); }
    const bm = b / 1000;
    uit.delen.push({ naam: `${t.naam}, NL ${nl}, ${kg} kg, BLUMOTION`, bedrag: n(basis.rij.basis) + n(basis.rij.perMeter) * bm });
    for (const o of OPTIES) {
      if (o.alleen && o.alleen !== t.model) continue;
      let w = l[o.optie];
      if (w == null || w === '') w = o.standaard;
      if (o.optie === 'fs' || o.optie === 'zs') w = w === true || w === 'true' || w === 'Ja';
      if (w === o.standaard || (w === false && o.standaard === false)) continue;
      const r = zoekToeslag(tabel, t.id, o.optie, w, nl, kg, tech, b);
      const label = o.naam + (typeof w === 'boolean' ? '' : ': ' + w);
      if (!r || r.zelf) { uit.zelf.push(label); continue; }
      if (r.nietMogelijk) { uit.fouten.push(`${label} kan niet bij ${t.naam}${r.opmerking ? ' (' + r.opmerking + ')' : ''}.`); continue; }
      uit.delen.push({ naam: label, bedrag: n(r.vast) + n(r.perMeter) * bm });
      if (r.geschat) uit.geschat = true;
    }
    // stabilisatie in een andere kleur dan oriongrijs kost meer: toeslag "zsKleur" / "fsKleur" per kleur van de zijwand
    const zij = l.zij || 'Oriongrijs';
    for (const [o, k, naam] of [['zs', 'zsKleur', 'Zijdelingse stabilisatie'], ['fs', 'fsKleur', 'Frontstabilisator']]) {
      const aan = l[o] === true || l[o] === 'true' || l[o] === 'Ja';
      if (!aan || zij === 'Oriongrijs' || (o === 'fs' && t.model !== 'standaard')) continue;
      const r = zoekToeslag(tabel, t.id, k, zij, nl, kg, tech, b);
      if (r && !r.zelf && !r.nietMogelijk) uit.delen.push({ naam: `${naam} in ${zij}`, bedrag: n(r.vast) + n(r.perMeter) * bm });
    }
    // TIP-ON in een andere kleur dan oriongrijs: toeslag "techKleur" met waarde "technologie|kleur"
    if (tech !== 'BLUMOTION' && zij !== 'Oriongrijs') {
      const r = zoekToeslag(tabel, t.id, 'techKleur', tech + '|' + zij, nl, kg, tech, b);
      if (r && r.zelf) uit.zelf.push(`${tech} in ${zij}`);
      else if (r && !r.nietMogelijk) uit.delen.push({ naam: `${tech} in ${zij}`, bedrag: n(r.vast) + n(r.perMeter) * bm });
    }
    // combinaties die samen meer kosten dan apart (gemeten): toeslag "combi"
    const aanFs = l.fs === true || l.fs === 'true', aanZs = l.zs === true || l.zs === 'true', front = l.front || 'EXPANDO';
    const combis = [];
    if (t.model === 'standaard' && front === 'EXPANDO T' && aanFs) combis.push('EXPANDO T+fs');
    if (t.model === 'standaard' && front === 'EXPANDO T' && tech !== 'BLUMOTION') combis.push('EXPANDO T+' + tech);
    if (aanZs && tech !== 'BLUMOTION') combis.push('zs+' + tech);
    for (const c of combis) {
      const r = zoekToeslag(tabel, t.id, 'combi', c, nl, kg, tech, b);
      if (r && !r.zelf && !r.nietMogelijk) uit.delen.push({ naam: 'Combinatie ' + c.replace('fs', 'frontstabilisator').replace('zs', 'zijdelingse stabilisatie'), bedrag: n(r.vast) + n(r.perMeter) * bm });
    }
    // TIP-ON samen met EXPANDO T, inox of stabilisatie: de configurator telt bij zulke combinaties soms nog iets bij
    // dat niet in de tabel zit (gemeten tot ongeveer 2 euro). Daarom krijgt zo'n lade het label "geschat".
    if (tech !== 'BLUMOTION') {
      const mee = [];
      if (t.model === 'standaard' && front === 'EXPANDO T') mee.push('EXPANDO T');
      if (zij === 'Inox') mee.push('inox');
      if (aanZs || (aanFs && t.model === 'standaard')) mee.push('stabilisatie');
      if (mee.length) { uit.geschat = true; uit.geschatReden.push(`${tech} met ${mee.join(', ')}: mogelijk tot ongeveer 2 euro meer`); }
    }
    // breedtegrenzen van de technologie: onder of boven een bepaalde breedte een ander onderdeel, of niet mogelijk
    const tb = zoekToeslag(tabel, t.id, 'techBreed', tech, nl, kg, tech, b);
    if (tb && (heeft(tb.bMin) || heeft(tb.bMax))) {
      const bereik = heeft(tb.bMin) ? `vanaf ${tb.bMin} mm` : `tot ${tb.bMax} mm`;
      if (tb.nietMogelijk) uit.fouten.push(`${tech} kan niet bij een binnenbreedte ${bereik} (${t.naam}).`);
      else if (tb.zelf) uit.zelf.push(`${tech} bij een binnenbreedte ${bereik}`);
      else uit.delen.push({ naam: `${tech} bij een binnenbreedte ${bereik}`, bedrag: n(tb.vast) + n(tb.perMeter) * bm });
    }
    uit.prijs = rond(uit.delen.reduce((s, d) => s + d.bedrag, 0));
    uit.omschrijving = omschrijving(l, t);
    if (uit.fouten.length) uit.prijs = 0;
    return uit;
  }

  function omschrijving(l, t) {
    if (!t) return 'Lade';
    const d = [t.naam, (l.zij || 'Oriongrijs') + '/' + (l.bodem || 'Antraciet'), 'BB ' + n(l.b), 'NL ' + n(l.nl), l.tech || 'BLUMOTION', (n(l.kg) || 40) + ' kg'];
    if (t.model === 'standaard') d.push(l.front || 'EXPANDO');
    if (l.mat) d.push('mat ' + l.mat);
    if (l.bestek) d.push('besteklade ' + l.bestek);
    if (l.fs === true || l.fs === 'true') d.push('frontstabilisator');
    if (l.zs === true || l.zs === 'true') d.push('zijdelingse stabilisatie');
    if (l.opvul && String(l.opvul) !== '0') d.push('opvullijst ' + l.opvul);
    return 'LEGRABOX ' + d.join(', ');
  }

  const api = { OPTIES, ladePrijs, zoekBasis, zoekToeslag, omschrijving, typeVan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Laden = api;
})(typeof window !== 'undefined' ? window : this);
