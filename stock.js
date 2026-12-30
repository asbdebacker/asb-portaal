// Module "Resten en platen": een klant koopt resten (oude soorten met korting), laat reststukken verzagen en haalt volle
// platen uit stock af. Kantoor stuurt de stock mee met verkoopprijzen per m² per klant, zonder korting; hier wordt de
// korting (0, 1 of 2 derden) afgetrokken en het zaagwerk gerekend zoals bij een zaaglijst. De klant betaalt het hele
// reststuk en krijgt wat overblijft mee. Een aanvraag houdt de stukken vast tot het bureau ze afhandelt.
'use strict';
const Zaagplan = require('./zaagplan.js');
const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
const tekst = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const r2 = v => Math.round(v * 100) / 100, geheel = v => Math.max(0, Math.round(n(v))), DERDEN = ['', '1/3', '2/3'], MAX_REGELS = 60, MAX_STUKKEN = 60;

// Wat kantoor stuurt nakijken; klopt de vorm niet, dan is er geen stock (de klant krijgt "nu niet beschikbaar").
function schoon(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.soorten) || !Array.isArray(p.resten) || !Array.isArray(p.platen) || !p.klanten || typeof p.klanten !== 'object' || p.soorten.length > 5000 || p.resten.length > 10000 || p.platen.length > 3000) return null;
  const soorten = p.soorten.map(s => ({ naam: tekst(s && s.naam, 110), korting: [1, 2].includes(s && s.korting) ? s.korting : 0 }));
  const resten = p.resten.map(r => ({ id: tekst(r && r.id, 60), s: geheel(r && r.s), d: n(r && r.d), l: n(r && r.l), b: n(r && r.b), n: r && (r.n === 'L' || r.n === 'B') ? r.n : '', a: geheel(r && r.a) })).filter(r => r.id && soorten[r.s] && soorten[r.s].naam && r.l > 0 && r.b > 0 && r.a > 0);
  const platen = p.platen.map((x, i) => ({ i, id: tekst(x && x.id, 60), naam: tekst(x && x.naam, 110), d: n(x && x.d), l: n(x && x.l), b: n(x && x.b), a: geheel(x && x.a) })).filter(x => x.id && x.naam && x.l > 0 && x.b > 0 && x.a > 0);
  const klanten = {}, rij = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).map(x => Math.max(0, n(x)));
  for (const afk of Object.keys(p.klanten).slice(0, 500)) { const k = p.klanten[afk] || {}; klanten[tekst(afk, 12).toUpperCase()] = { s: rij(k.s, soorten.length), sa: rij(Array.isArray(k.sa) ? k.sa : k.s, soorten.length), p: rij(k.p, p.platen.length) }; }
  return { soorten, resten, platen, klanten };
}

// wat in een lopende aanvraag zit (van gelijk welke klant) is niet meer te kiezen, tot het bureau ze op "afgehandeld" zet
function vastgehouden(aanvragen, kent) {
  const m = new Map();
  for (const a of aanvragen || []) { if (a.soort !== 'stock' || ((kent || {})[a.id] || {}).status === 'klaar') continue; for (const r of a.regels || []) { const k = r.soort + ':' + r.id; m.set(k, (m.get(k) || 0) + r.aantal); } }
  return m;
}
// afhalen zonder zagen heeft een eigen marge (sa); laat de klant de rest verzagen, dan geldt de gewone (s)
function restVoor(st, k, r, verzagen) { const s = st.soorten[r.s], gewoon = r2(r.l * r.b / 1e6 * ((verzagen ? k.s : k.sa)[r.s] || 0)); return { id: r.id, naam: s.naam, dikte: r.d, l: r.l, b: r.b, nerf: r.n, korting: DERDEN[s.korting], gewoon: gewoon || null, prijs: gewoon ? r2(gewoon * (3 - s.korting) / 3) : null }; }
function plaatVoor(k, p) { return { id: p.id, naam: p.naam, dikte: p.d, l: p.l, b: p.b, prijs: r2(p.l * p.b / 1e6 * (k.p[p.i] || 0)) || null }; }
function lijst(st, afk, vast) {
  const k = st && st.klanten[afk]; if (!k) return null;
  const vrij = (soort, x) => x.a - (vast.get(soort + ':' + x.id) || 0);
  return { resten: st.resten.map(r => Object.assign(restVoor(st, k, r), { vrij: vrij('rest', r), zaagprijs: restVoor(st, k, r, true).prijs })).filter(r => r.vrij > 0), platen: st.platen.map(p => Object.assign(plaatVoor(k, p), { vrij: vrij('plaat', p) })).filter(p => p.vrij > 0) };
}

// Eén reststuk (of enkele gelijke) verzagen. Ligt de nerf in de breedte van de rest, dan draait de rest een kwartslag:
// de lengte van een stuk met "nerf volgen" loopt altijd met de nerf mee.
function zaagRest(prijs, afk, rest, aantal, stukken) {
  const r = prijs && prijs.reken, k = prijs && prijs.klanten[afk]; if (!r || !k) return { fout: 'Voor dit zaagwerk maken wij een prijs op aanvraag.' };
  const vlak = rest.nerf === 'B' ? { l: rest.b, b: rest.l } : { l: rest.l, b: rest.b };
  const z = Zaagplan.bereken(stukken.map((s, i) => ({ l: s.l, b: s.b, aantal: s.aantal, nerf: s.nerf, id: String(i) })), vlak, { snede: r.snede, boord: r.boord, secPerSnede: r.secPerSnede, zaagMeterPerMin: r.meterPerMin, secPerPlaat: r.secPerPlaat });
  if (z.fout) { const d = (z.nietPassend || [])[0]; return { fout: d ? `Een stuk van ${d.l} × ${d.b} mm past niet op dit reststuk. Rondom gaat ${r.boord} mm verloren om de randen recht te zagen.` : 'Deze stukken passen niet op het reststuk.' }; }
  if (z.platen > aantal) return { fout: 'Deze stukken passen niet samen op ' + (aantal === 1 ? 'dit reststuk.' : 'deze ' + aantal + ' reststukken.') };
  return { zaag: r2(z.zaagtijdSec / 3600 * k.zaagUur), plan: { l: vlak.l, b: vlak.b, boord: r.boord, vellen: z.tekening.map(v => v.map(s => ({ x: r2(s.x), y: r2(s.y), l: s.l, b: s.b }))) } };
}

// regels: [{ soort: 'rest' | 'plaat', id, aantal, verzagen, stukken: [{l, b, aantal, nerf, ref}] }]. Een regel met een fout houdt de bestelling tegen.
function reken(st, prijs, afk, regels, vast) {
  const k = st && st.klanten[afk], uit = { regels: [], totaal: 0, fout: '' }; if (!k) return { regels: [], totaal: null, fout: 'De stock is nu niet beschikbaar.' };
  if (!Array.isArray(regels) || !regels.length) return { regels: [], totaal: null, fout: 'Kies minstens één stuk.' };
  if (regels.length > MAX_REGELS) return { regels: [], totaal: null, fout: 'Kies hoogstens ' + MAX_REGELS + ' stukken per aanvraag.' };
  const gezien = new Set();
  for (const v of regels) {
    const soort = v && v.soort === 'plaat' ? 'plaat' : 'rest', id = tekst(v && v.id, 60), sleutel = soort + ':' + id, bron = (soort === 'rest' ? st.resten : st.platen).find(x => x.id === id), o = { soort, id, fout: '' }; uit.regels.push(o);
    if (gezien.has(sleutel)) { o.fout = 'Dit stuk staat er twee keer in.'; continue; } gezien.add(sleutel);
    const vrij = bron ? bron.a - (vast.get(sleutel) || 0) : 0; if (vrij <= 0) { o.fout = 'Dit stuk is intussen niet meer beschikbaar.'; continue; }
    Object.assign(o, soort === 'rest' ? restVoor(st, k, bron, v.verzagen === true) : plaatVoor(k, bron)); o.stuk = o.prijs; o.aantal = Math.round(n(v.aantal)); o.stukken = []; o.zaag = null; o.plan = null;
    if (!(o.aantal >= 1)) { o.fout = 'Vul het aantal in.'; continue; }
    if (o.aantal > vrij) { o.fout = 'Hiervan ' + (vrij === 1 ? 'is er nog 1' : 'zijn er nog ' + vrij) + ' beschikbaar.'; continue; }
    o.prijs = o.stuk == null ? null : r2(o.stuk * o.aantal);
    if (soort === 'rest' && v.verzagen === true) {
      const s = Array.isArray(v.stukken) ? v.stukken : []; if (!s.length) { o.fout = 'Vul in welke stukken wij moeten zagen.'; continue; }
      if (s.length > MAX_STUKKEN) { o.fout = 'Hoogstens ' + MAX_STUKKEN + ' maten per reststuk.'; continue; }
      o.stukken = s.map(x => ({ l: Math.round(n(x && x.l) * 10) / 10, b: Math.round(n(x && x.b) * 10) / 10, aantal: Math.round(n(x && x.aantal)), nerf: !!(x && x.nerf === true), ref: tekst(x && x.ref, 60) }));
      if (o.stukken.some(x => !(x.l >= 10 && x.l <= 6000 && x.b >= 10 && x.b <= 6000))) { o.fout = 'Lengte en breedte moeten minstens 10 mm zijn.'; continue; }
      if (o.stukken.some(x => !(x.aantal >= 1)) || o.stukken.reduce((t, x) => t + x.aantal, 0) > 300) { o.fout = 'Vul bij elke maat het aantal in, samen hoogstens 300.'; continue; }
      const z = zaagRest(prijs, afk, o, o.aantal, o.stukken); if (z.fout) { o.fout = z.fout; continue; } o.zaag = z.zaag; o.plan = z.plan;
    }
    if (o.prijs == null) uit.totaal = null; else if (uit.totaal != null) uit.totaal = r2(uit.totaal + o.prijs + (o.zaag || 0));
  }
  const f = uit.regels.find(o => o.fout); if (f) { uit.fout = (f.naam ? f.naam + ': ' : '') + f.fout; uit.totaal = null; }
  return uit;
}
// voor de aanvraag die naar kantoor gaat
const bestelRegels = r => r.regels.map(o => ({ soort: o.soort, id: o.id, naam: o.naam, dikte: o.dikte, l: o.l, b: o.b, nerf: o.nerf || '', aantal: o.aantal, korting: o.korting || '', prijs: o.prijs, zaag: o.zaag, stukken: o.stukken }));
module.exports = { schoon, vastgehouden, lijst, reken, bestelRegels };
