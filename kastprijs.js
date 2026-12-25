// Prijs van kasten uit de kasten configurator in het klantenportaal (werkplatform 7.66).
// Zelfde rekenwijze als Prijsaanvraag > Calculatie in het werkplatform voor een kast uit de configurator:
//   platen via het zaagplan (een plaat die ASB op stock houdt: wat gebruikt wordt, het reststuk gaat terug naar de stock;
//   elke andere plaat volledig), zaagtijd, kantenband, lijm, tijd aan de kantenlijmer, beslag, LEGRABOX-laden uit de
//   tabel van de laden, de toeslag van de leverancier, en de uren assemblage als de klant "gemonteerd" kiest.
// Het portaal kent alleen verkoopwaarden per klant; inkoopprijzen en factoren blijven op kantoor.
// De klant krijgt alleen het totaal te zien, nooit een deelprijs.
// kastcfg.js, laden.js en zaagplan.js zijn ongewijzigde kopieën uit het werkplatform (public): hou ze gelijk (node modules.js).
'use strict';
const Zaagplan = require('./zaagplan.js'), KastCfg = require('./kastcfg.js'), Laden = require('./laden.js');
const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
const rond2 = v => Math.round(v * 100) / 100;
const tekst = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const zonderDikte = naam => String(naam || '').replace(/\s*\d+([.,]\d+)?\s*mm\s*$/i, '').trim();
const MAX_KASTEN = 40;

// ---------- wat kantoor stuurt nakijken; bij twijfel geen prijslijst (dan is alles "prijs op aanvraag") ----------
function schoon(p, materialen) {
  if (!p || typeof p !== 'object' || !p.reken || !p.klanten || typeof p.klanten !== 'object' || !Array.isArray(p.beslag) || p.beslag.length > 400) return null;
  const r = p.reken, kb = r.kb || {}, as = r.assemblage || {};
  const reken = { kb: { tot1: n(kb.tot1), pct1: n(kb.pct1), tot2: n(kb.tot2), pct2: n(kb.pct2) }, assemblage: { minPerKast: n(as.minPerKast), minPerOnderdeel: n(as.minPerOnderdeel), minPerDeur: n(as.minPerDeur), minPerLade: n(as.minPerLade) } };
  const platen = {};
  for (const m of materialen || []) { const e = (p.platen || {})[m.id] || {}; platen[m.id] = { stock: e.stock === true, nerf: e.nerf === true, kb: e.kb === true, lev: Math.max(0, Math.min(9, Math.round(n(e.lev)))) }; }
  const beslag = p.beslag.map(b => ({ ref: tekst(b && b.ref, 40), tekst: tekst(b && b.tekst, 120) }));
  const L = p.laden || {}, getalOfLeeg = v => (v == null || v === '' ? '' : n(v));
  const laden = {
    types: (Array.isArray(L.types) ? L.types : []).slice(0, 40).map(t => ({ id: tekst(t && t.id, 20), model: tekst(t && t.model, 20), hoogte: tekst(t && t.hoogte, 10), naam: tekst(t && t.naam, 80), bMin: n(t && t.bMin), bMax: n(t && t.bMax), nls: (Array.isArray(t && t.nls) ? t.nls : []).slice(0, 40).map(n), kgs: (Array.isArray(t && t.kgs) ? t.kgs : []).slice(0, 10).map(n) })).filter(t => t.id),
    basis: (Array.isArray(L.basis) ? L.basis : []).slice(0, 2000).map(b => ({ type: tekst(b && b.type, 20), nl: n(b && b.nl), kg: n(b && b.kg) })),
    toeslagen: (Array.isArray(L.toeslagen) ? L.toeslagen : []).slice(0, 6000).map(t => { const u = { optie: tekst(t && t.optie, 20), waarde: tekst(t && t.waarde, 60) };
      for (const k of ['type', 'tech']) if (t && t[k]) u[k] = tekst(t[k], 30);
      for (const k of ['nl', 'kg', 'bMin', 'bMax']) if (t && t[k] != null && t[k] !== '') u[k] = getalOfLeeg(t[k]);
      for (const k of ['zelf', 'nietMogelijk', 'geschat']) if (t && t[k] === true) u[k] = true;
      return u; })
  };
  const klanten = {};
  for (const afk of Object.keys(p.klanten).slice(0, 500)) {
    const k = p.klanten[afk] || {}, paar = l => (Array.isArray(l) ? l : []).map(x => [n(x && x[0]), n(x && x[1])]);
    const lb = paar(k.lb), lt = paar(k.lt);
    if (lb.length !== laden.basis.length || lt.length !== laden.toeslagen.length) continue;      // de tabel en haar prijzen horen bij elkaar
    klanten[String(afk).toUpperCase().slice(0, 12)] = { kantStd: n(k.kantStd), lever: n(k.lever), beslag: beslag.map((b, i) => n((k.beslag || [])[i])), lb, lt };
  }
  return { reken, platen, beslag, laden, klanten };
}

// de tabel van de laden met de verkoopwaarden van één klant (onthouden zolang de prijslijst dezelfde is)
const tabelOnthoud = new WeakMap();
function ladenTabel(kast, afk) {
  let per = tabelOnthoud.get(kast); if (!per) { per = {}; tabelOnthoud.set(kast, per); }
  if (!per[afk]) { const k = kast.klanten[afk];
    per[afk] = { types: kast.laden.types, basis: kast.laden.basis.map((b, i) => Object.assign({}, b, { basis: k.lb[i][0], perMeter: k.lb[i][1] })), toeslagen: kast.laden.toeslagen.map((t, i) => Object.assign({}, t, { vast: k.lt[i][0], perMeter: k.lt[i][1] })) }; }
  return per[afk];
}

// ---------- een kast zoals de klant ze instuurt: alleen de gekende velden, in de vorm van de kastmotor ----------
const getalVelden = ['b', 'h', 'd', 'sokkel', 'greepH', 'greepD', 'rugTerug', 'rugDikte', 'greepFront', 'leggers'];
const keuzeVelden = ['verbinder', 'boven', 'rug', 'front', 'scharnier', 'scharnierType', 'drager', 'legraKleur'];
const lijstGetal = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).map(n);
const lijstTekst = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).map(x => tekst(x, 4));
function schoonKast(k) {
  k = k && typeof k === 'object' ? k : {};
  const u = {};
  for (const f of getalVelden) if (k[f] != null && k[f] !== '') u[f] = n(k[f]);
  for (const f of keuzeVelden) if (k[f] != null && k[f] !== '') u[f] = tekst(k[f], 30);
  for (const f of ['greep', 'nerf', 'perZone', 'tipon']) u[f] = k[f] === true;
  for (const f of ['corpus', 'frontMat', 'rugMat']) u[f] = tekst(k[f], 90);
  u.naam = tekst(k.naam, 60); u.aantal = Math.max(1, Math.min(99, Math.round(n(k.aantal)) || 1));
  u.laden = lijstGetal(k.laden, 12); u.ladeH = lijstTekst(k.ladeH, 12); u.vast = lijstGetal(k.vast, 8);
  u.zones = (Array.isArray(k.zones) ? k.zones : []).slice(0, 9).map(z => { z = z && typeof z === 'object' ? z : {}; return { front: tekst(z.front, 20), scharnier: z.scharnier === 'R' ? 'R' : 'L', laden: lijstGetal(z.laden, 12), ladeH: lijstTekst(z.ladeH, 12), leggers: Math.max(0, Math.min(20, Math.round(n(z.leggers)))) }; });
  const p = k.plaats && typeof k.plaats === 'object' ? k.plaats : null;
  if (p) u.plaats = { x: Math.round(n(p.x)), y: Math.round(n(p.y)), hoek: Math.round(n(p.hoek)), z: Math.max(0, Math.round(n(p.z))) };
  return u;
}
function schoonKasten(lijst) { return (Array.isArray(lijst) ? lijst : []).slice(0, MAX_KASTEN).map(schoonKast); }
function schoonRuimte(r) { return { b: Math.max(500, Math.min(30000, Math.round(n(r && r.b)) || 4000)), d: Math.max(500, Math.min(30000, Math.round(n(r && r.d)) || 3000)) }; }

// de namen waaruit de klant kiest: de platen die online staan, met hun dikte in de naam (de kastmotor leest de dikte uit de naam)
const metDikte = m => (/\d\s*mm\s*$/i.test(m.naam) ? m.naam : m.naam + ' ' + String(m.dikte).replace('.', ',') + 'mm');
function materiaalNamen(prijs) { const uit = []; for (const m of (prijs && prijs.materialen) || []) { const nm = metDikte(m); if (!uit.includes(nm)) uit.push(nm); } return uit; }
// de platen die bij een stuk passen: dezelfde naam (zonder dikte) en dezelfde dikte. Het corpus rekent de kastmotor altijd
// op 18 mm; een plaat die tot 1 mm dikker is (laminaat 18,6 of fineer 19) telt daarom ook.
function platenVoor(prijs, materiaal, dikte) {
  const naam = norm(zonderDikte(materiaal)), alle = ((prijs && prijs.materialen) || []).filter(m => norm(zonderDikte(m.naam)) === naam);
  const juist = alle.filter(m => Math.abs(m.dikte - dikte) < 0.35);
  return juist.length ? juist : alle.filter(m => m.dikte - dikte >= 0 && m.dikte - dikte <= 1.01);
}

// ---------- de prijs ----------
// kasten: de kasten zoals de configurator ze geeft. opties: { assemblage: 'met' | 'zonder' }.
// Geeft { totaal (null = prijs op aanvraag), waarom: [...], fouten: [...], stukken, kasten, platen: {sleutel: plaat-id}, posten }.
// posten is alleen voor het bureau (het komt bij de bestelling), nooit voor de browser van de klant.
function bereken(prijs, kast, afk, kasten, opties) {
  const uit = { totaal: null, waarom: [], fouten: [], stukken: 0, kasten: 0, platen: {}, posten: null };
  const k = prijs && prijs.klanten[afk], kk = kast && kast.klanten[afk];
  const lijst = schoonKasten(kasten);
  if (!lijst.length) { uit.fouten.push('Stel eerst een kast samen.'); return uit; }
  const artikelen = kast && kk ? kast.beslag.map((b, i) => ({ ref: b.ref, tekst: b.tekst, prijs: kk.beslag[i] })) : [];
  const onderdelen = [], beslag = [], laden = []; let nKasten = 0, nDeuren = 0, nLaden = 0;
  lijst.forEach((c, i) => {
    const r = KastCfg.bouw(Object.assign({}, c, { nr: 'K' + (i + 1) }), { artikelen });
    if (r.fouten.length) { uit.fouten.push('Kast K' + (i + 1) + ': ' + r.fouten.join(' ')); return; }
    const keer = c.aantal; nKasten += keer; nDeuren += keer * Math.max(0, Math.round(n(r.deuren))); nLaden += keer * Math.max(0, Math.round(n(r.laden)));
    for (const o of r.onderdelen) onderdelen.push({ materiaal: o.materiaal, dikte: o.dikte, nerf: !!o.nerf, aantal: o.aantal, l: o.l, b: o.b, kanten: o.kanten || {}, id: 'K' + (i + 1) + ' ' + o.naam });
    for (const b of r.beslag) if (!b.legrabox) beslag.push({ tekst: b.tekst, aantal: n(b.aantal), prijs: n(b.prijs) });
    for (const id of Object.keys(r.legra || {})) laden.push({ kast: i + 1, type: id, aantal: Math.max(0, Math.round(n(r.legra[id]))) * keer, b: c.b, d: c.d, opt: r.legraOpt || {} });
  });
  if (uit.fouten.length) return uit;
  uit.kasten = nKasten; uit.stukken = onderdelen.reduce((t, o) => t + o.aantal, 0);
  if (!prijs || !k || !kast || !kk) { uit.waarom.push('Voor deze kasten maken wij een prijs op aanvraag.'); return uit; }
  const r = prijs.reken, opZaag = { snede: r.snede, boord: r.boord, secPerSnede: r.secPerSnede, zaagMeterPerMin: r.meterPerMin, secPerPlaat: r.secPerPlaat };
  const min100 = v => (v > 0 && v < 100 ? 100 : v);

  // platen, zaagwerk en kanten per materiaal en dikte
  const groepen = new Map();
  for (const o of onderdelen) { const s = norm(o.materiaal) + '|' + o.dikte; if (!groepen.has(s)) groepen.set(s, []); groepen.get(s).push(o); }
  let plaat = 0, zaagSec = 0, kantMat = 0, kantStuks = 0, kantMeter = 0, mmMeter = 0, soorten = 0, nPlaten = 0; const lever = new Set();
  for (const [sleutel, delen] of groepen) {
    const eerste = delen[0], kand = platenVoor(prijs, eerste.materiaal, eerste.dikte).filter(m => k.pm2[m.id] > 0);
    if (!kand.length) { uit.waarom.push(`${eerste.materiaal} ${String(eerste.dikte).replace('.', ',')} mm: voor dit materiaal maken wij een prijs op aanvraag.`); continue; }
    const netto = delen.reduce((t, o) => t + o.aantal * min100(o.l) * min100(o.b) / 1e6, 0);
    const plan = m => {
      const e = kast.platen[m.id] || {}, UL = m.l - 2 * r.boord, UB = m.b - 2 * r.boord;
      // een stuk dat niet op de plaat past, telt als gelijke delen die wel passen (zoals in de calculatie)
      const koppel = o => {
        const nerf = o.nerf || e.nerf; let l = min100(o.l), b = min100(o.b), keer = 1;
        const past = () => (l <= UL && b <= UB) || (!nerf && b <= UL && l <= UB);
        for (let i = 0; i < 6 && UL > 0 && UB > 0 && !past(); i++) {
          if (nerf) { if (l > UL) { const d = Math.ceil(l / UL); l /= d; keer *= d; } else { const d = Math.ceil(b / UB); b /= d; keer *= d; } }
          else { const groot = Math.max(UL, UB), klein = Math.min(UL, UB);
            if (Math.max(l, b) > groot) { const d = Math.ceil(Math.max(l, b) / groot); if (l >= b) l /= d; else b /= d; keer *= d; }
            else { const d = Math.ceil(Math.min(l, b) / klein); if (l < b) l /= d; else b /= d; keer *= d; } }
        }
        return keer === 1 ? { l, b, aantal: o.aantal, nerf, id: o.id } : { l: Math.round(l * 10) / 10, b: Math.round(b * 10) / 10, aantal: o.aantal * keer, nerf, id: o.id + ' (1/' + keer + ')' };
      };
      const z = Zaagplan.bereken(delen.map(koppel), { l: m.l, b: m.b }, opZaag);
      if (z.fout) return { m, fout: true, kost: Infinity, platen: 0 };
      const opp = m.l * m.b / 1e6, resten = e.stock ? (z.resten || []).reduce((a, pl) => a.concat((pl || []).filter(v => v.stock)), []) : [];
      const restOpp = resten.reduce((t, v) => t + v.l * v.b / 1e6 * (opp > 0 ? Math.min(1, (v.l * v.b / 1e6) / opp / 0.5) : 1), 0);
      const aanrekenen = e.stock ? Math.max(netto, z.bruto - restOpp) : z.bruto;
      const toeslag = !e.stock && e.kb && z.platen > 0 ? (z.platen <= kast.reken.kb.tot1 ? kast.reken.kb.pct1 : z.platen <= kast.reken.kb.tot2 ? kast.reken.kb.pct2 : 0) : 0;
      return { m, e, z, platen: z.platen, kost: rond2(aanrekenen * k.pm2[m.id] * (1 + toeslag / 100)) };
    };
    // een plaat die ASB op stock houdt gaat voor (de grootste); anders het formaat met de laagste kost
    const stock = kand.filter(m => (kast.platen[m.id] || {}).stock).sort((a, b) => b.l * b.b - a.l * a.b);
    const keuze = stock.length ? plan(stock[0]) : kand.map(plan).sort((a, b) => a.kost - b.kost || a.platen - b.platen || a.m.l * a.m.b - b.m.l * b.m.b)[0];
    if (keuze.fout) { uit.waarom.push(`${eerste.materiaal}: een stuk past niet op een plaat van ${keuze.m.l} × ${keuze.m.b} mm.`); continue; }
    const m = keuze.m; uit.platen[sleutel] = m.id;
    plaat += keuze.kost; zaagSec += keuze.z.zaagtijdSec; nPlaten += keuze.platen;
    if (!keuze.e.stock && keuze.e.lev) lever.add(keuze.e.lev);
    let stuks = 0, meter = 0;
    for (const o of delen) for (const [zijde, lengte] of [['l1', o.l], ['l2', o.l], ['b1', o.b], ['b2', o.b]]) if (o.kanten[zijde]) { stuks += o.aantal; meter += o.aantal * (lengte + r.kantToeslag) / 1000; }
    if (stuks) {
      const kp = (m.kant && (k.kant[m.id] || {})[m.kant]) || kk.kantStd;            // de standaardkant van de plaat; zonder: de standaardprijs per meter
      const mtr = rond2(meter); soorten++; kantStuks += stuks; kantMeter += mtr; mmMeter += rond2(meter * eerste.dikte); kantMat += mtr * kp;
    }
  }
  // beslag en laden
  let beslagSom = 0, ladenSom = 0;
  for (const b of beslag) { if (!(b.aantal > 0)) continue; if (!(b.prijs > 0)) { uit.waarom.push(`${b.tekst}: voor dit beslag maken wij een prijs op aanvraag.`); continue; } beslagSom += b.aantal * b.prijs; }
  if (laden.length) {
    const tabel = ladenTabel(kast, afk);
    for (const l of laden) {
      if (!l.aantal) continue;
      const t = Laden.typeVan(tabel, l.type), ruimte = l.d - 19, nls = (t && t.nls && t.nls.length ? t.nls : [270, 300, 350, 400, 450, 500, 550, 600, 650]).filter(x => x <= ruimte);
      const cfg = { type: l.type, b: Math.round(l.b - 36), nl: nls.length ? Math.max(...nls) : 0, kg: 40, tech: l.opt.tech || 'BLUMOTION', zij: l.opt.zij || 'Oriongrijs', bodem: 'Antraciet', front: 'EXPANDO', mat: '', bestek: '', fs: false, zs: false, opvul: '0' };
      const lp = t ? Laden.ladePrijs(cfg, tabel) : { fouten: ['onbekend type'], prijs: 0 };
      if (lp.fouten.length || !(lp.prijs > 0)) { uit.waarom.push(`Kast K${l.kast}: voor deze lade maken wij een prijs op aanvraag.`); continue; }
      ladenSom += l.aantal * lp.prijs;
    }
  }
  if (uit.waarom.length) { uit.waarom = [...new Set(uit.waarom)]; return uit; }
  // uren: de kantenlijmer, en de assemblage als de klant "gemonteerd" kiest
  const nettoMeter = Math.max(0, kantMeter - kantStuks * r.kantToeslag / 1000);
  const kantUren = kantStuks ? (kantStuks * r.secPerKant + (nettoMeter + kantStuks * r.tussenruimte) / Math.max(1, r.snelheid) * 60 + soorten * r.wisselMin * 60) / 3600 : 0;
  const as = kast.reken.assemblage, gemonteerd = !(opties && opties.assemblage === 'zonder');
  const assemblage = gemonteerd ? rond2((uit.stukken * as.minPerOnderdeel + nKasten * as.minPerKast + nDeuren * as.minPerDeur + nLaden * as.minPerLade) / 60) : 0;
  const posten = { plaat: rond2(plaat), zaag: rond2(zaagSec / 3600 * k.zaagUur), lever: rond2(lever.size * kk.lever), kant: rond2(kantMat + mmMeter * k.lijm), uren: rond2((kantUren + assemblage) * k.kantUur), beslag: rond2(beslagSom), laden: rond2(ladenSom),
    platen: nPlaten, urenAssemblage: assemblage };
  uit.posten = posten;
  uit.totaal = rond2(plaat + zaagSec / 3600 * k.zaagUur + lever.size * kk.lever + kantMat + mmMeter * k.lijm + (kantUren + assemblage) * k.kantUur + beslagSom + ladenSom);
  return uit;
}

// een korte regel per kast, voor de lijst van de klant en van het bureau
function omschrijf(kasten) { return schoonKasten(kasten).map((c, i) => 'K' + (i + 1) + (c.naam ? ' ' + c.naam : '') + ': ' + c.aantal + ' × ' + n(c.b) + ' × ' + n(c.h) + ' × ' + n(c.d) + ' mm, ' + KastCfg.omschrijf(c)); }

module.exports = { schoon, bereken, schoonKasten, schoonRuimte, materiaalNamen, omschrijf, MAX_KASTEN };
