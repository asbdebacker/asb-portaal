// Prijs van een tafel uit de tafelconfigurator in het klantenportaal (werkplatform 7.66).
// tafel.js is een ongewijzigde kopie uit het werkplatform: dezelfde rekenregels als de configurator op kantoor.
// Kantoor stuurt de catalogus met verkoopwaarden: de uren staan er als bedrag in (uren × uurtarief × factoren), de prijzen
// van de platen, het beslag en het transport zijn verkoopprijzen, en alle factoren staan op 1. Zo geeft tafel.js meteen de
// verkoopprijs, en kent het portaal geen inkoopprijs, geen uren en geen factor. De klant ziet alleen het totaal.
'use strict';
const TAFEL = require('./tafel.js'), Zaagplan = require('./zaagplan.js');
const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
const tekst = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// wat kantoor stuurt nakijken; bij twijfel geen catalogus (dan is er geen tafelconfigurator)
function schoon(p) {
  if (!p || typeof p !== 'object' || !p.cat || typeof p.cat !== 'object' || !Array.isArray(p.platen) || p.platen.length > 3000 || !p.zaag || typeof p.zaag !== 'object') return null;
  const c = p.cat;
  if (!Array.isArray(c.bladtypes) || !Array.isArray(c.bladmaterialen) || !Array.isArray(c.poottypes) || !c.instellingen || typeof c.instellingen !== 'object') return null;
  if (JSON.stringify(c).length > 400000) return null;
  const platen = p.platen.map(x => ({ id: tekst(x && x.id, 60), naam: tekst(x && x.naam, 90), dikte: n(x && x.dikte), l: n(x && x.l), b: n(x && x.b), prijs: n(x && x.prijs), datum: tekst(x && x.datum, 12), opStock: !!(x && x.opStock) })).filter(x => x.naam && x.l > 0 && x.b > 0);
  const zaag = {}; for (const k of ['snede', 'boord', 'secPerSnede', 'zaagMeterPerMin', 'secPerPlaat']) zaag[k] = n(p.zaag[k]);
  return { cat: JSON.parse(JSON.stringify(c)), platen, zaag };
}

// de configuratie zoals de klant ze instuurt: alleen de gekende velden. Een zelf samengesteld blad kan niet in het portaal.
function schoonConfig(c) {
  c = c && typeof c === 'object' ? c : {};
  const u = { blad: tekst(c.blad, 40), materiaal: tekst(c.materiaal, 40), tgroeven: c.tgroeven === true };
  for (const m of ['l', 'b', 'd']) if (c[m] != null && c[m] !== '') u[m] = n(c[m]);
  const p = typeof c.poot === 'string' ? { type: c.poot } : (c.poot && typeof c.poot === 'object' ? c.poot : null);
  u.poot = p && p.type ? { type: tekst(p.type, 40), bodem: tekst(p.bodem, 90), montage: tekst(p.montage, 90) } : { type: '' };
  if (!u.poot.bodem) delete u.poot.bodem; if (!u.poot.montage) delete u.poot.montage;
  if (c.aantalPoten != null && c.aantalPoten !== '') u.aantalPoten = Math.round(n(c.aantalPoten));
  if (Array.isArray(c.plaatsen)) u.plaatsen = c.plaatsen.slice(0, 8).map(q => ({ x: n(q && q.x), y: n(q && q.y) }));
  return u;
}

const opt = t => ({ Zaagplan, zaag: t.zaag });
// Geeft wat de klant mag zien: fouten, prijs op aanvraag of de verkoopprijs, en de parameters voor de tekening.
function bereken(t, config) {
  const c = schoonConfig(config);
  if (!t) return { fouten: ['De tafelconfigurator is nu niet beschikbaar.'], opAanvraag: true, verkoop: null, parameters: null };
  if (c.materiaal === 'eigen') return { fouten: ['Kies een bladmateriaal uit de lijst.'], opAanvraag: true, verkoop: null, parameters: null };
  const r = TAFEL.bereken(c, t.cat, t.platen, opt(t)), k = TAFEL.voorKlant(r);
  k.aanvraag = r.opAanvraag ? ['Voor deze tafel maken wij een prijs op aanvraag.'] : [];
  if (!k.fouten.length && k.parameters) k.omschrijving = omschrijving(t.cat, k.parameters);
  return { config: c, klant: k };
}
function omschrijving(cat, p) {
  const blad = cat.bladtypes.find(x => x.id === p.blad) || { naam: 'Tafel', maten: [] }, maat = (blad.maten || []).includes('d') ? 'Ø' + p.l : p.l + 'x' + p.b;
  const namen = [...new Set((p.poten || []).map(x => (cat.poottypes.find(q => q.id === x.type) || {}).naam || 'poot'))];
  const poten = !(p.poten || []).length ? 'geen poot' : (namen.length === 1 ? p.poten.length + ' x ' + namen[0] : namen.join(' + '));
  return tekst(`Tafel ${String(blad.naam).replace(/\s*\(.*\)/, '')} ${maat} ${String(p.materiaalNaam || '')}, ${poten}`, 120);
}

// Wat de pagina van de klant nodig heeft om te kiezen en te tekenen: namen, maten en vormen. Geen bedragen.
function voorPagina(t) {
  if (!t) return null;
  const c = t.cat, i = c.instellingen || {};
  const cat = {
    instellingen: { overmaat: n(i.overmaat), maxPoten: n(i.maxPoten) || 4, pootPlaats: n(i.pootPlaats), pootOpties: { bodem: ((i.pootOpties || {}).bodem || []).map(o => ({ plaat: o.plaat, dikte: o.dikte })), montage: ((i.pootOpties || {}).montage || []).map(o => ({ plaat: o.plaat, dikte: o.dikte })) } },
    bladtypes: c.bladtypes.map(b => ({ id: b.id, naam: b.naam, maten: b.maten, grenzen: b.grenzen, poten: b.poten, r20: !!b.r20 })),
    bladmaterialen: c.bladmaterialen.map(m => ({ id: m.id, naam: m.naam, dikte: m.dikte, lagen: (m.lagen || []).map(l => ({ plaat: l.plaat, dikte: l.dikte })), overlappend: !!m.overlappend })),
    poottypes: c.poottypes.map(p => ({ id: p.id, naam: p.naam, hoogte: p.hoogte, kamer: p.kamer, alleenMet: p.alleenMet, profiel: p.profiel, stuklijst: (p.stuklijst || []).map(s => ({ naam: s.naam, plaat: s.plaat, dikte: s.dikte, l: s.l, b: s.b, aantal: s.aantal, rol: s.rol })) }))
  };
  const maxBlad = {}; for (const m of c.bladmaterialen) maxBlad[m.id] = TAFEL.maxBlad(m, t.platen, i, t.zaag);
  return { catalogus: cat, platen: [], maxBlad, plaatNamen: [], projecten: [] };
}

module.exports = { schoon, schoonConfig, bereken, voorPagina, omschrijving };
