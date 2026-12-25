// Tafelconfigurator Atelier BB: stuklijst, platen en prijs van een tafel uit de catalogus (tafels.json).
// Alleen voor de server (Node): de prijs wordt nooit in de browser berekend.
//
// Verkoop excl. btw = eindfactor x ( uren x uurtarief x factorUren + beslag x factorBeslag + plaatkost x factorPlaat )
// Plaatkost = platen uit Zaagplan.bereken met de zaaginstellingen van de app, maal lengte x breedte x prijs per m2 uit de
// platenlijst (materialen-eigen.json), plus de transportkost van het bladmateriaal als die erbij hoort. Nooit resten uit het restenbeheer.
// Versie 2 (16/12/2026, Axel): elke maat mag, de grens is de grootste plaat van het materiaal; een blad in lagen die overlappend
// verlijmd worden mag groter zijn dan één plaat; bodemplaat en montageplaat van een poot zijn te kiezen.
'use strict';

const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
const cent = v => Math.round(v * 100 + 1e-7) / 100;
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// De rekenregel zelf. inst = instellingen uit de catalogus.
function formule(uren, beslag, plaat, inst) {
  const i = inst || {};
  const kostUren = n(uren) * n(i.uurtarief) * n(i.factorUren);
  const kostBeslag = n(beslag) * n(i.factorBeslag);
  const kostPlaat = n(plaat) * n(i.factorPlaat);
  return cent(n(i.eindfactor) * (kostUren + kostBeslag + kostPlaat));
}

// datum "dd-mm-jjjj" naar een getal om te vergelijken
function datumGetal(d) { const m = String(d || '').match(/(\d{2})-(\d{2})-(\d{4})/); return m ? +(m[3] + m[2] + m[1]) : 0; }

// Alle formaten van een plaat in de platenlijst. Staat hetzelfde formaat er meer dan eens in, dan telt de recentste prijs.
function formatenVan(platen, naam, dikte) {
  const perFormaat = new Map();
  for (const p of platen || []) {
    if (norm(p.naam) !== norm(naam) || Math.abs(n(p.dikte) - n(dikte)) > 0.35) continue;
    const l = Math.max(n(p.l), n(p.b)), b = Math.min(n(p.l), n(p.b));
    const s = l + 'x' + b, oud = perFormaat.get(s);
    if (!oud || datumGetal(p.datum) > datumGetal(oud.datum)) perFormaat.set(s, { id: p.id, l, b, prijs: n(p.prijs), datum: p.datum || '', opStock: !!p.opStock });
  }
  return [...perFormaat.values()];
}
const metPrijs = (formaten, onbekend) => formaten.filter(f => f.prijs > 0 && f.prijs < n(onbekend || 9999));

// De grootste bladen die uit één plaat van dit materiaal kunnen: [{l, b}], zonder de formaten die in een ander passen.
// Bij lagen van verschillende platen moet het blad in elke laag passen. Overlappend verlijmd: geen grens (null).
function maxBlad(mat, platen, inst, zaag) {
  if (!mat || !Array.isArray(mat.lagen) || !mat.lagen.length) return [];
  if (mat.overlappend) return null;
  const af = 2 * n(zaag && zaag.boord) + n(inst.overmaat);
  let samen = null;
  for (const laag of mat.lagen) {
    const f = metPrijs(formatenVan(platen, laag.plaat, laag.dikte), inst.onbekendePrijs).map(x => ({ l: Math.floor(x.l - af), b: Math.floor(x.b - af) }));
    if (!samen) samen = f;
    else { const nieuw = []; for (const a of samen) for (const b of f) nieuw.push({ l: Math.min(a.l, b.l), b: Math.min(a.b, b.b) }); samen = nieuw; }
  }
  samen = (samen || []).filter(x => x.l > 0 && x.b > 0);
  return samen.filter((x, i) => !samen.some((y, j) => j !== i && y.l >= x.l && y.b >= x.b && (y.l > x.l || y.b > x.b || j < i))).sort((a, b) => b.l - a.l);
}

// Een laag die groter is dan de plaat, in stukken: de naden van de oneven lagen liggen een halve plaat verschoven (overlappend verlijmen).
function tegels(L, B, maxL, maxB, verschoven) {
  const delen = (totaal, max) => {
    if (totaal <= max) return [totaal];
    const uit = []; let rest = totaal;
    if (verschoven) { const eerst = Math.min(Math.round(max / 2), rest); uit.push(eerst); rest -= eerst; }
    while (rest > max) { uit.push(max); rest -= max; }
    if (rest > 0.5) uit.push(rest);
    return uit;
  };
  const uit = [];
  for (const l of delen(L, maxL)) for (const b of delen(B, maxB)) uit.push({ l: cent(l), b: cent(b) });
  return uit;
}

// Kiest voor één materiaal het formaat waarop alles past met de laagste kost.
// stukkenVoor(f) geeft de stukken voor dat formaat (een overlappend blad wordt per formaat anders verdeeld).
function kiesPlaat(naam, dikte, stukkenVoor, platen, opt) {
  const formaten = formatenVan(platen, naam, dikte);
  if (!formaten.length) return { naam, dikte, fout: 'staat niet in de platenlijst' };
  const goed = metPrijs(formaten, opt.onbekendePrijs);
  if (!goed.length) return { naam, dikte, fout: 'heeft geen prijs' };
  const zaagStuk = s => ({ l: s.l, b: s.b, aantal: s.aantal, nerf: false, id: s.naam });
  let beste = null, pastNergens = true;
  for (const f of goed) {
    const stukken = typeof stukkenVoor === 'function' ? stukkenVoor(f) : stukkenVoor;
    const r = opt.Zaagplan.bereken(stukken.map(zaagStuk), { l: f.l, b: f.b }, opt.zaag);
    if (r.fout || !r.platen) continue;
    if (opt.eenPlaat && r.platen > opt.eenPlaat) continue;
    pastNergens = false;
    let aantal = r.platen;
    // Halve plaat (Axel 16/12/2026): past alles op één helft van de plaat (in de lengte doorgezaagd), dan telt een halve plaat.
    if (aantal === 1 && opt.halvePlaat && opt.halvePlaat(naam)) {
      const h = opt.Zaagplan.bereken(stukken.map(zaagStuk), { l: (f.l - n(opt.zaag && opt.zaag.snede)) / 2, b: f.b }, opt.zaag);
      if (!h.fout && h.platen === 1) aantal = 0.5;
    }
    let kost = aantal * f.l * f.b / 1e6 * f.prijs;
    // Stockplaat, zelfde regel als de calculatie van de app (prijs.html, 5.03 en 5.32): de volle plaat min de reststukken die terug
    // naar de stock gaan (vanaf 400 x 800 mm); een rest kleiner dan een halve plaat telt in verhouding (aandeel / 50 %).
    if (aantal >= 1 && (f.opStock || (opt.stock && opt.stock(naam)))) {
      const opp = f.l * f.b / 1e6, netto = stukken.reduce((s, x) => s + x.aantal * x.l * x.b / 1e6, 0);
      const resten = (r.resten || []).reduce((s, pl) => s.concat((pl || []).filter(v => v.stock)), []);
      const af = resten.reduce((s, v) => s + v.l * v.b / 1e6 * Math.min(1, (v.l * v.b / 1e6) / opp / 0.5), 0);
      kost = Math.max(netto, r.platen * opp - af) * f.prijs;
    }
    if (!beste || kost < beste.kost - 1e-9) beste = { naam, dikte, l: f.l, b: f.b, prijsM2: f.prijs, datum: f.datum, platen: aantal, kost, stukken };
  }
  if (!beste) return { naam, dikte, fout: pastNergens ? 'past niet op een volle plaat' : 'geen plan gevonden' };
  return beste;
}

const dikteUitNaam = naam => { const m = String(naam || '').match(/(\d+(?:[.,]\d+)?)\s*mm\s*$/i); return m ? n(m[1]) : 0; };

// Het bladmateriaal van een configuratie: uit de catalogus, of zelf samengesteld (materiaal "eigen" met lagen).
function bladMateriaal(c, cat) {
  if (c.materiaal !== 'eigen') return (cat.bladmaterialen || []).find(x => x.id === c.materiaal) || null;
  const lagen = (Array.isArray(c.lagen) ? c.lagen : []).map(l => ({ plaat: String((l && l.plaat) || '').replace(/\s+/g, ' ').trim(), dikte: n(l && l.dikte) || dikteUitNaam(l && l.plaat) })).filter(l => l.plaat);
  if (!lagen.length || lagen.length > 5 || lagen.some(l => !(l.dikte > 0))) return null;
  return { id: 'eigen', naam: 'Zelf samengesteld: ' + lagen.map(l => l.plaat).join(' + '), dikte: cent(lagen.reduce((t, l) => t + l.dikte, 0)), lagen, overlappend: !!c.overlappend, eigen: true };
}

// config = { blad, materiaal (of "eigen" met lagen: [{plaat, dikte}] en overlappend), l, b, d,
//            poot: { type, bodem, montage } of null (geen poot), aantalPoten, plaatsen: [{x, y}] (midden van elke poot, vanaf links en vanaf voor; weglaten = voorstel),
//            tgroeven }. De oude vorm poten: [..] blijft werken.
// opt = { Zaagplan, zaag: {snede, boord, ...} }
function bereken(config, cat, platen, opt) {
  const inst = cat.instellingen || {}, c = config || {}, aanvraag = [], fouten = [];
  const stop = () => ({ fouten, aanvraag, opAanvraag: true, verkoop: null });
  const blad = (cat.bladtypes || []).find(x => x.id === c.blad);
  const mat = bladMateriaal(c, cat);
  if (!blad) fouten.push('Onbekend bladtype.');
  if (!mat) fouten.push(c.materiaal === 'eigen' ? 'Kies voor elke laag van het blad een plaat (hoogstens vijf lagen).' : 'Onbekend bladmateriaal.');
  if (fouten.length) return stop();

  // maten: elke maat mag. De grens is de plaat van het materiaal (verder), en gezond verstand hier.
  const maat = {};
  for (const m of blad.maten) { maat[m] = Math.round(n(c[m]) * 100) / 100; if (!(maat[m] >= 300 && maat[m] <= 8000)) fouten.push(`Vul de maat ${m.toUpperCase()} in (tussen 300 en 8000 mm).`); }
  if (fouten.length) return stop();
  const L = blad.maten.includes('d') ? maat.d : maat.l, B = blad.maten.includes('d') ? maat.d : maat.b;
  if (B > L) { fouten.push('De breedte kan niet groter zijn dan de lengte.'); return stop(); }
  // alle poten van een tafel zijn dezelfde en het aantal is een keuze (Axel 16/12/2026)
  const nieuw = c.poot !== undefined || c.aantalPoten !== undefined;
  if (!nieuw && blad.aanvraagBovenL && L > blad.aanvraagBovenL) aanvraag.push(`Lengte boven ${blad.aanvraagBovenL} mm: aantal poten ligt niet vast.`);

  // poten: een poottype, met eventueel een andere bodemplaat of montageplaat uit de lijsten van de catalogus
  const keuzes = inst.pootOpties || {};
  let vraagPoten = (Array.isArray(c.poten) ? c.poten : []).map(p => typeof p === 'string' ? { type: p } : (p || {}));
  if (nieuw) {
    const v = typeof c.poot === 'string' ? { type: c.poot } : (c.poot || {}), max = Math.round(n(inst.maxPoten)) || 4;
    const a = v.type ? (c.aantalPoten == null || c.aantalPoten === '' ? (blad.poten || 1) : Math.round(n(c.aantalPoten))) : 0;
    if (v.type && !(a >= 1 && a <= max)) { fouten.push(`Kies 1 tot ${max} poten.`); return stop(); }
    vraagPoten = Array.from({ length: a }, () => v);
  }
  const poten = [];
  for (const v of vraagPoten) {
    const t = (cat.poottypes || []).find(p => p.id === v.type);
    if (!t) { fouten.push('Onbekend poottype.'); return stop(); }
    const kies = (rol, naam) => { if (!naam) return null; const o = (keuzes[rol] || []).find(x => norm(x.plaat) === norm(naam)); if (!o) fouten.push(`"${naam}" staat niet in de keuzes voor de ${rol === 'bodem' ? 'bodemplaat' : 'montageplaat'}.`); return o || null; };
    const bodem = kies('bodem', v.bodem), montage = kies('montage', v.montage);
    poten.push({ t, bodem, montage, stuklijst: t.stuklijst.map(s => { const o = s.rol === 'bodem' ? bodem : (s.rol === 'montage' ? montage : null); return o ? Object.assign({}, s, { plaat: o.plaat, dikte: n(o.dikte) || dikteUitNaam(o.plaat) }) : s; }) });
  }
  if (fouten.length) return stop();
  if (!nieuw && poten.length && poten.length !== blad.poten) fouten.push(`Dit blad heeft ${blad.poten} ${blad.poten === 1 ? 'poot' : 'poten'}.`);
  const soorten = [...new Set(poten.map(p => p.t.id))];
  if (soorten.length > 1) {
    const vlak = poten.find(p => p.t.alleenMet);
    if (!(soorten.length === 2 && vlak && soorten.includes(vlak.t.alleenMet))) fouten.push('Deze poten kunnen niet gecombineerd worden.');
  } else if (poten.length && poten[0].t.alleenMet) fouten.push(`"${poten[0].t.naam}" kan alleen samen met de andere ronde poot.`);
  if (fouten.length) return stop();

  // stuklijst (netto maten; LMIN/BMIN = netto + overmaat)
  const over = n(inst.overmaat), stuklijst = [];
  mat.lagen.forEach((laag, i) => stuklijst.push({ naam: 'Werkblad' + (mat.lagen.length > 1 ? ' laag ' + (i + 1) : ''), plaat: laag.plaat, dikte: laag.dikte, l: L, b: B, aantal: 1, blad: true, laag: i }));
  for (const p of poten) for (const s of p.stuklijst) {
    const zelfde = stuklijst.find(x => !x.blad && x.naam === s.naam && x.plaat === s.plaat && x.l === s.l && x.b === s.b && x.poot === p.t.naam);
    if (zelfde) zelfde.aantal += s.aantal; else stuklijst.push({ naam: s.naam, plaat: s.plaat, dikte: s.dikte, l: s.l, b: s.b, aantal: s.aantal, poot: p.t.naam });
  }
  for (const s of stuklijst) { s.lmin = cent(s.l + over); s.bmin = cent(s.b + over); }

  // platen per materiaal
  // Halve plaat (Axel 16/12/2026): alleen voor het materiaal van het werkblad. Stockplaten: de pootmaterialen uit instellingen.stockPlaten.
  const bladPlaten = stuklijst.filter(s => s.blad).map(s => norm(s.plaat));
  const stockLijst = (inst.stockPlaten || []).map(norm);
  opt = Object.assign({}, opt, { onbekendePrijs: inst.onbekendePrijs, halvePlaat: naam => inst.halvePlaat === 'werkblad' && bladPlaten.includes(norm(naam)),
    stock: naam => !bladPlaten.includes(norm(naam)) && stockLijst.includes(norm(naam)) });
  const af = 2 * n(opt.zaag && opt.zaag.boord);
  const groepen = new Map();
  for (const s of stuklijst) { const k = norm(s.plaat) + '|' + s.dikte; if (!groepen.has(k)) groepen.set(k, []); groepen.get(k).push(s); }
  const materialen = [], ontbreekt = [];
  let plaatkost = 0;
  for (const delen of groepen.values()) {
    const bladStuk = delen.filter(s => s.blad), rest = delen.filter(s => !s.blad).map(s => ({ naam: s.naam, l: s.lmin, b: s.bmin, aantal: s.aantal }));
    let stukkenVoor;
    if (bladStuk.length && mat.overlappend) {
      // overlappend verlijmd: een laag die niet uit één plaat kan, wordt in stukken gelegd met verschoven naden
      stukkenVoor = f => { const uit = rest.slice(); for (const s of bladStuk) tegels(s.lmin, s.bmin, f.l - af, f.b - af, s.laag % 2 === 1).forEach((t, i, a) => uit.push({ naam: s.naam + (a.length > 1 ? ' deel ' + (i + 1) : ''), l: t.l, b: t.b, aantal: 1, laag: s.laag })); return uit; };
    } else {
      // het blad moet in één volle plaat passen: eerst alleen het blad proberen
      if (bladStuk.length) {
        const alleen = kiesPlaat(delen[0].plaat, delen[0].dikte, [{ naam: 'Werkblad', l: bladStuk[0].lmin, b: bladStuk[0].bmin, aantal: 1 }], platen, Object.assign({}, opt, { eenPlaat: 1 }));
        if (alleen.fout === 'past niet op een volle plaat') { aanvraag.push(`Het blad past niet in één volle plaat ${delen[0].plaat}.`); materialen.push({ naam: delen[0].plaat, dikte: delen[0].dikte, fout: alleen.fout }); continue; }
      }
      stukkenVoor = rest.concat(bladStuk.map(s => ({ naam: s.naam, l: s.lmin, b: s.bmin, aantal: 1 })));
    }
    const r = kiesPlaat(delen[0].plaat, delen[0].dikte, stukkenVoor, platen, opt);
    if (r.fout) { ontbreekt.push(r.naam); aanvraag.push(`${r.naam} ${r.fout}.`); materialen.push(r); continue; }
    // de delen van een overlappend blad komen in de stuklijst in de plaats van de hele laag
    if (bladStuk.length && mat.overlappend) for (const s of bladStuk) {
      const d = r.stukken.filter(x => x.laag === s.laag);
      if (d.length > 1) { const i = stuklijst.indexOf(s); stuklijst.splice(i, 1, ...d.map(x => ({ naam: x.naam, plaat: s.plaat, dikte: s.dikte, l: cent(x.l - over), b: cent(x.b - over), aantal: 1, blad: true, laag: s.laag, lmin: x.l, bmin: x.b, deel: true }))); }
    }
    delete r.stukken; materialen.push(r); plaatkost += r.kost;
  }

  // transport van het bladmateriaal (een plaat die niet met de gewone levering meekomt)
  let transport = 0;
  if (mat.transportNodig) {
    if (mat.transport == null || mat.transport === '' || !(n(mat.transport) >= 0)) aanvraag.push(`De transportkost voor ${mat.naam} is niet ingevuld in de catalogus.`);
    else transport = n(mat.transport);
  }
  plaatkost += transport;

  // uren en beslag
  const urenBlad = n(blad.uren) + n(mat.urenExtra), uren = urenBlad + poten.reduce((t, p) => t + n(p.t.uren), 0);
  const beslag = poten.reduce((m, p) => Math.max(m, n(p.t.beslag)), 0);   // één forfait per tafel, volgens het poottype
  const opAanvraag = aanvraag.length > 0;
  const kost = cent(uren * n(inst.uurtarief) + beslag + plaatkost);
  const bedrag = formule(uren, beslag, plaatkost, inst);

  // voorstel voor de plaats van de poten en parameters voor de latere CNC-programma's
  const plaats = n(inst.pootPlaats) || 1 / 3;
  let pootPlaatsen = poten.length === 1 ? [{ x: cent(L / 2), y: cent(B / 2) }]
    : poten.length === 2 ? [{ x: cent(L * plaats), y: cent(B / 2) }, { x: cent(L - L * plaats), y: cent(B / 2) }]
    : poten.map((p, i) => ({ x: cent(L * (i + 1) / (poten.length + 1)), y: cent(B / 2) }));
  let eigenPlaats = false;
  if (nieuw && Array.isArray(c.plaatsen) && poten.length) {
    const getal = v => v !== '' && v != null && isFinite(Number(v));
    if (c.plaatsen.length !== poten.length || c.plaatsen.some(q => !q || !getal(q.x) || !getal(q.y))) fouten.push('Vul voor elke poot de plaats in.');
    else {
      pootPlaatsen = c.plaatsen.map(q => ({ x: cent(Number(q.x)), y: cent(Number(q.y)) })); eigenPlaats = true;
      const k = poten[0].t.kamer || [0, 0];
      pootPlaatsen.forEach((q, i) => { if (q.x < k[0] / 2 || q.x > L - k[0] / 2 || q.y < k[1] / 2 || q.y > B - k[1] / 2) fouten.push(`Poot ${i + 1} valt buiten het blad.`); });
      for (let i = 0; i < pootPlaatsen.length; i++) for (let j = i + 1; j < pootPlaatsen.length; j++)
        if (Math.abs(pootPlaatsen[i].x - pootPlaatsen[j].x) < (k[0] || 1) && Math.abs(pootPlaatsen[i].y - pootPlaatsen[j].y) < (k[1] || 1)) fouten.push(`Poot ${i + 1} en poot ${j + 1} staan op dezelfde plaats.`);
    }
    if (fouten.length) return stop();
  }
  const hoogtes = [...new Set(poten.map(p => p.t.hoogte).filter(h => h))];
  const plaatVan = (p, rol) => { const s = p.stuklijst.find(x => x.rol === rol); return s ? s.plaat : null; };

  return {
    fouten, aanvraag, opAanvraag,
    stuklijst, materialen, ontbreekt,
    uren, beslag, transport, plaatkost: cent(plaatkost), kost,
    verkoop: opAanvraag ? null : bedrag,
    // alleen voor het bureau: het bedrag met wat wel gekend is (geen prijs voor de klant)
    verkoopRichting: opAanvraag ? bedrag : null,
    parameters: {
      blad: blad.id, materiaal: mat.id, materiaalNaam: mat.naam, lagen: mat.lagen.map(l => ({ plaat: l.plaat, dikte: l.dikte })), overlappend: !!mat.overlappend,
      l: L, b: B, dikte: mat.dikte, kopradius: blad.id === 'column' ? B / 2 : null,
      r20: !!blad.r20, tgroeven: !!c.tgroeven,
      poten: poten.map((p, i) => ({ type: p.t.id, hoogte: p.t.hoogte, kamer: p.t.kamer, plaats: pootPlaatsen[i], bodemplaat: plaatVan(p, 'bodem'), montageplaat: plaatVan(p, 'montage') })),
      pootPlaats: eigenPlaats ? 'eigen' : 'voorstel',
      tafelhoogte: hoogtes.length === 1 ? hoogtes[0] + mat.dikte : null
    }
  };
}

// Wat de klant mag zien: alleen de verkoopprijs of "prijs op aanvraag". Geen kost, uren, factoren of marge.
function voorKlant(r) {
  return { fouten: r.fouten || [], opAanvraag: !!r.opAanvraag, verkoop: r.opAanvraag ? null : r.verkoop, parameters: r.parameters || null };
}

module.exports = { formule, bereken, voorKlant, formatenVan, kiesPlaat, maxBlad, tegels, cent, dikteUitNaam };
