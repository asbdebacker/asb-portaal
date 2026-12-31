// Kasten configurator (7.59, Axel 23/12/2026; 7.64: tussenruimtes, greeplijst, scharniertype, rugdikte, Legrabox-keuzes): de kastmotor.
// Uit de buitenmaten en de opties van een kast rekent hij de stukken, de kanten, het beslag en elke boring en frezing uit.
// De regels zijn afgeleid uit het voorbeeldproject 001VB van Axel (12 kasten uit TopSolid, met zaaglijst en programma's):
// kasttest.js vergelijkt wat hier uitkomt met die programma's. Elke regel die NIET uit een voorbeeld komt, staat in AANNAMES.
// Werkt in de browser (window.KastCfg) en in Node (require), zodat de server en de pagina hetzelfde rekenen.
(function (root) {
  'use strict';
  const num = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : 0; };
  const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
  const uitTabel = (t, len) => { for (const [tot, n] of t) if (len <= tot) return n; return t[t.length - 1][1]; };
  // aantallen per lengte van de verbinding, uit Propag.cfg van TopSolid ("Fixchip" en "Rugschroeven ASB"); zelfde tabellen als in kast.js
  const FIX = [[50, 0], [100, 1], [250, 2], [450, 3], [650, 4], [900, 5], [1200, 6], [1600, 7], [Infinity, 8]];
  const RUG = [[50, 0], [80, 1], [130, 2], [350, 3], [600, 4], [780, 5], [1000, 6], [1350, 7], [1550, 8], [1800, 9], [2200, 10], [2450, 11], [2800, 12], [Infinity, 13]];
  const scharnieren = hoogte => hoogte <= 900 ? 2 : hoogte <= 1600 ? 3 : hoogte <= 2100 ? 4 : 5;
  const reeks = (van, tot, n) => n <= 0 ? [] : n === 1 ? [(van + tot) / 2] : Array.from({ length: n }, (_, i) => van + (tot - van) * i / (n - 1));

  // De vaste maten. Alles in mm. Uit 001VB, tenzij er "aanname" bij staat.
  const R = {
    dikte: 18, rugDikte: 8,
    frontSpeling: 3,            // front is 3 mm kleiner dan de kast; tussen twee fronten 3 mm
    frontLucht: 2,              // het front staat 2 mm voor het corpus
    fixVoor: 30, fixAchter: 60, // eerste fixchip 30 mm van de voorkant, laatste 60 mm van de achterkant van het liggende stuk
    fixSchroef: 32.5,           // schroefgat 32,5 mm achter elke fixchip
    bladlat: 80, bladlatFix: 25, bladlatSchroef: 57,
    cabRand: 45, cabGat: 6.5, cabDiep: 12,
    rugTerug: 25,               // rug in groef: 25 mm van de achterkant
    groefDiep: 7.9, groefIn: 7.1,
    rugRand: 8.5, rugHoek: 40,
    legRand: 45, legMarge: 176, legMargeZone: 100, legRaster: 32, legDiep: 11, legSpeling: 1.3, legTerug: 10,
    potUit: 96.5, potRand: 23, potDiep: 14, potSchroef: 22.5, potSchroefRand: 32.5, potSchroefDiep: 14,
    plaatY: 19.5, plaatDiep: 13, bufferRand: 10, bufferUit: 8.5, bufferDiep: 9.5,
    legraY: [36.5, 260.5], legraDiep: 12, legraOp: 40.5, legraOnder: 42,
    legraFront: 53.5, legraFrontRand: 30.5, legraFrontDiep: 12,
    movY: [10, 37, 69, 261, 293], movDiep: 15, movZijdeOp: 15.7, movGat: 22.8,
    pootZij: 43, pootVoor: 110, pootAchter: 56, pootRaster: 64, pootDiep: 12.5,
    greepH: 80, greepD: 30, greepStraal: 8.25
  };
  const AANNAMES = [
    'Nerf: de configurator zet de nerf alleen vast als je "Nerf volgen" aanvinkt, en dan voor alle stukken van de kast behalve rug en ladebodem. In het voorbeeld zet TopSolid ze vast bij de ladefronten van K4 en bij één travers van K10.',
    'De diepte die je ingeeft is de diepte van het corpus, zonder het front (front en lucht komen er 20 mm voor).',
    'De rij gaatjes voor de legplankdragers loopt gecentreerd over de hoogte, op raster 32, en blijft 176 mm van boven en onder (zoals in K1). Rond een vaste travers vallen de gaatjes weg.',
    'Een bladlat achter een greeplijst schuift mee naar achter met de diepte van de uitfrezing (in 001VB staat alleen de verticale bladlat met greeplijst, K6).',
    'Greeplijst: het bovenste front stopt zoveel mm onder de bovenkant van de kast als je bij "Front lager" invult (nieuwe kast: 30 mm). In 001VB staat geen kast met greeplijst en front. De greeplijst zelf is een profiel dat je los bestelt: ze staat niet bij het beslag.',
    'Tussenruimtes (7.64): twee fronten boven elkaar komen samen op het midden van de vaste travers, met 3 mm ertussen. De eerste lade boven een vaste travers staat even hoog boven die travers als de onderste lade boven de bodem.',
    'Tussenruimtes (7.64): de rij gaatjes voor legplankdragers staat alleen in een tussenruimte met leggers, gecentreerd in die ruimte op raster 32, en blijft 100 mm van de vaste travers of de bodem.',
    'Scharnier 155° (7.64): zelfde boring in deur en zijde als het scharnier van 110° (zelfde pot en zelfde montageplaat); alleen het artikel verandert.',
    'Rug dikker dan 10 mm (7.64): de gaten in de rug blijven 3 mm, de schroef wordt Spax-M 4x60 in plaats van de rugschroef.',
    'Tip-on (7.64): alleen bij laden, als TIP-ON BLUMOTION. Bij een Legrabox zit dat in de lade zelf; bij Movento komt er per lade een set TIP-ON BLUMOTION bij. De boringen blijven dezelfde.',
    'Hoogte van de Legrabox gekozen (7.64): M en K krijgen één bevestiging in het front, C twee, F drie, zoals bij de automatische keuze.',
    'Cabineo bij een bladlat of een vaste travers: zelfde regel als bij bodem en travers (in 001VB staat Cabineo alleen in K12, met bodem en travers).',
    'Breder dan 900 mm: zes sokkelpoten in plaats van vier (zoals de kasten calculator).',
    'Meer dan twee scharnieren (deur hoger dan 900 mm): gelijk verdeeld tussen het bovenste en het onderste.',
    'Sokkelpoten: de hoogte kies je vrij; de boring in de bodem is voor elke hoogte dezelfde (K7 150 mm en K8 80 mm).',
    'Legrabox: tot 192 mm front hoogte M of K (één bevestiging), vanaf 193 mm hoogte C (twee), vanaf 257 mm hoogte F (drie). In 001VB: 110 en 167 één, 224 twee, 287 onderaan drie.',
    'Legplankdrager 3 mm: zelfde rij, met boor 3 in plaats van boor 5.',
    'Een gaatje voor een legplankdrager dat op de montageplaat van een scharnier zou vallen (minder dan 20 mm ervan), wordt niet geboord (7.64).'
  ];

  const VERBINDERS = { geen: 'Geen', fixchip: 'Fixchip', fixchipschroef: 'Fixchip + schroeven', cabineo: 'Cabineo' };
  const BOVEN = { travers: 'Travers', bladlat: 'Bladlat', bladlatv: 'Bladlat verticaal' };
  const RUGGEN = { op: 'Opgeschroefd', groef: 'In groef', geen: 'Geen rug' };
  const FRONTEN = { geen: 'Geen front', deur1: 'Deur enkel', deur2: 'Deur dubbel', legrabox: 'Laden Legrabox', movento: 'Laden Movento (houten lade)' };
  const SCHARNIEREN = { '110onyx': '110° onyx', '110': '110° gewoon', '155onyx': '155° onyx', '155': '155° gewoon' };
  const LEGRAKLEUREN = { 'Oriongrijs': 'Oriongrijs', 'Zijdewit': 'Zijdewit', 'Carbonzwart mat': 'Carbonzwart mat', 'Inox': 'Inox' };
  const LEGRAHEX = { 'Oriongrijs': '#6f757b', 'Zijdewit': '#e9e7e1', 'Carbonzwart mat': '#2b2d30', 'Inox': '#aeb3b7' };
  const LEGRAHOOGTES = { M: 'M (90,5 mm)', K: 'K (128,5 mm)', C: 'C (177 mm)', F: 'F (241 mm)' };
  const ZONEFRONTEN = ['geen', 'deur1', 'deur2', 'legrabox', 'movento'];
  const DRAGERS = { '5zwart': 'Zwart 5 mm', '5standaard': 'Standaard 5 mm', '3zwart': 'Zwart 3 mm', '3standaard': 'Standaard 3 mm' };
  const STANDAARD = { b: 600, h: 800, d: 570, aantal: 1, verbinder: 'fixchipschroef', sokkel: 0, greep: false, greepH: R.greepH, greepD: R.greepD, boven: 'travers',
    rug: 'op', rugTerug: R.rugTerug, rugDikte: R.rugDikte, front: 'geen', scharnier: 'L', scharnierType: '110onyx', laden: [], ladeH: [], vast: [], perZone: false, zones: [], leggers: 0, drager: '5zwart',
    greepFront: 30, legraKleur: 'Oriongrijs', tipon: false,
    corpus: 'MEL wit silk op VZP', frontMat: '', rugMat: '', nerf: false };

  // een kast zoals ze bewaard is, aangevuld met de standaardwaarden
  function normaal(k) {
    const u = Object.assign({}, STANDAARD, k || {});
    for (const f of ['b', 'h', 'd', 'sokkel', 'greepH', 'greepD', 'rugTerug', 'leggers']) u[f] = num(u[f]);
    u.aantal = Math.max(1, Math.round(num(u.aantal)) || 1); u.leggers = Math.max(0, Math.round(u.leggers));
    if (!VERBINDERS[u.verbinder]) u.verbinder = STANDAARD.verbinder;
    if (!BOVEN[u.boven]) u.boven = 'travers'; if (!RUGGEN[u.rug]) u.rug = 'op'; if (!FRONTEN[u.front]) u.front = 'geen'; if (!DRAGERS[u.drager]) u.drager = '5zwart';
    u.scharnier = u.scharnier === 'R' ? 'R' : 'L'; u.greep = !!u.greep; u.nerf = !!u.nerf;
    // 7.64: wat een kast van voor 7.64 niet heeft, krijgt de waarde van toen (front even hoog, rug 8 mm, scharnier 110° onyx, Legrabox oriongrijs met BLUMOTION)
    u.greepFront = k && k.greepFront != null && k.greepFront !== '' ? Math.max(0, num(k.greepFront)) : 0;
    u.rugDikte = num(u.rugDikte) > 0 ? num(u.rugDikte) : R.rugDikte;
    if (!SCHARNIEREN[u.scharnierType]) u.scharnierType = '110onyx'; if (!LEGRAKLEUREN[u.legraKleur]) u.legraKleur = 'Oriongrijs'; u.tipon = !!u.tipon;
    const hoogtes = l => (Array.isArray(l) ? l : String(l || '').split(/[\s;/+,]+/)).map(x => String(x || '').trim().toUpperCase()).map(x => LEGRAHOOGTES[x] ? x : '');
    const fronten = l => (Array.isArray(l) ? l : String(l || '').split(/[\s;/+]+/)).map(num).filter(x => x > 0);
    u.ladeH = hoogtes(u.ladeH);
    u.zones = (Array.isArray(u.zones) ? u.zones : []).map(z => { z = z || {}; return { front: ZONEFRONTEN.includes(z.front) ? z.front : 'geen', scharnier: z.scharnier === 'R' ? 'R' : 'L', laden: fronten(z.laden), ladeH: hoogtes(z.ladeH), leggers: Math.max(0, Math.round(num(z.leggers))) }; });
    u.perZone = !!u.perZone;
    u.laden = fronten(u.laden);
    u.vast = (Array.isArray(u.vast) ? u.vast : String(u.vast || '').split(/[\s;/+]+/)).map(num).filter(x => x > 0).sort((a, b) => a - b);
    u.corpus = String(u.corpus || '').trim() || STANDAARD.corpus; u.frontMat = String(u.frontMat || '').trim() || u.corpus; u.rugMat = String(u.rugMat || '').trim() || u.corpus;
    if (!u.greepH) u.greepH = R.greepH; if (!u.greepD) u.greepD = R.greepD; if (!u.rugTerug) u.rugTerug = R.rugTerug;
    return u;
  }
  // de dikte uit de naam van het materiaal ("Lam wit skin 18.6mm"), anders de standaard
  const dikteUit = (naam, anders) => { const m = /(\d+(?:[.,]\d+)?)\s*mm\b(?!.*\d\s*mm\b)/i.exec(String(naam || '')); return m ? num(m[1]) : anders; };
  const zonderDikte = naam => String(naam || '').replace(/\s*\d+([.,]\d+)?\s*mm\s*$/i, '').trim();

  // de hoogtes van de ladefronten, van onder naar boven. Leeg of fout: gelijk verdeeld.
  function ladeFronten(k, hs) {
    const vrij = hs - R.frontSpeling;
    let l = k.laden.slice();
    if (!l.length) return [];
    if (l.length === 1 && l[0] <= 12 && Number.isInteger(l[0])) { const n = l[0]; const h = r1((vrij - (n - 1) * R.frontSpeling) / n); l = Array.from({ length: n }, () => h); }
    return l;
  }

  // k: zie STANDAARD. Geeft { fouten, waarschuwingen, onderdelen, beslag, dozen, maten }.
  function bouw(k0, opt) {
    opt = opt || {};
    const k = normaal(k0), nr = String(k0 && k0.nr != null ? k0.nr : '');
    const fouten = [], let_op = [];
    const B = k.b, H = k.h, D = k.d, t = R.dikte, rt = k.rugDikte;   // 7.64: de dikte van de rug kies je
    if (!(B >= 200 && B <= 1200)) fouten.push('De breedte moet tussen 200 en 1200 mm liggen.');
    if (!(H >= 250 && H <= 2700)) fouten.push('De hoogte moet tussen 250 en 2700 mm liggen.');
    if (!(D >= 200 && D <= 800)) fouten.push('De diepte moet tussen 200 en 800 mm liggen.');
    if (k.sokkel && !(k.sokkel >= 40 && k.sokkel <= 250)) fouten.push('De hoogte van de sokkelpoot moet tussen 40 en 250 mm liggen.');
    if (k.rug !== 'geen' && !(rt >= 3 && rt <= 25)) fouten.push('De dikte van de rug moet tussen 3 en 25 mm liggen.');
    if (fouten.length) return { fouten, waarschuwingen: [], onderdelen: [], beslag: [], dozen: [], maten: {} };
    const hs = H - k.sokkel, bb = B - 2 * t;
    const zd = k.rug === 'op' ? D - rt : D;                                   // diepte van de zijde
    const ld = k.rug === 'groef' ? D - k.rugTerug - rt : zd;                  // diepte van bodem en travers
    const g = k.greep ? k.greepD : 0;
    if (k.rug === 'groef' && !(k.rugTerug >= 10 && k.rugTerug <= 100)) fouten.push('De rug in groef moet 10 tot 100 mm van de achterkant zitten.');
    if (k.greep && !(k.greepH >= 30 && k.greepH <= 150 && k.greepD >= 15 && k.greepD <= 60)) fouten.push('De uitfrezing voor de greeplijst: hoogte 30 tot 150 mm, breedte 15 tot 60 mm.');
    if (k.greep && !(k.greepFront >= 0 && k.greepFront <= 150)) fouten.push('Greeplijst: het front mag 0 tot 150 mm lager komen.');
    if (fouten.length) return { fouten, waarschuwingen: [], onderdelen: [], beslag: [], dozen: [], maten: {} };

    const corpus = zonderDikte(k.corpus), frontNaam = zonderDikte(k.frontMat), rugNaam = zonderDikte(k.rugMat);
    const ft = dikteUit(k.frontMat, /^(fin|lam)\b/i.test(frontNaam) ? 18.6 : 18);
    const onderdelen = [], dozen = [];
    const stuk = (rol, naam, mat, dikte, l, b, kanten, doos) => { const o = { rol, naam, materiaal: mat, dikte, l: r1(l), b: r1(b), aantal: 1, kanten: Object.assign({ l1: false, l2: false, b1: false, b2: false }, kanten || {}), ops: [], kast: nr, nerf: k.nerf && dikte > 12 };
      o.route = (o.kanten.l1 || o.kanten.l2 || o.kanten.b1 || o.kanten.b2) ? 'CNCn>Kant' : 'CNCn'; onderdelen.push(o);
      if (doos) dozen.push(Object.assign({ rol, naam }, doos)); return o; };
    const voor = { l1: true }, rond = { l1: true, l2: true, b1: true, b2: true };
    const fix = k.verbinder === 'fixchip' || k.verbinder === 'fixchipschroef', cab = k.verbinder === 'cabineo';

    // ---- de liggende stukken en hun verbinding met de zijden. z = midden van het stuk, gemeten vanaf de onderkant van de zijde.
    const liggers = [];   // {z, y0, y1, soort: 'vol' | 'lat' | 'latv', schroef, stuk}
    const zL = stuk('zijdeL', 'Linkerzijde', corpus, t, hs, zd, voor, { x: 0, y: 0, z: k.sokkel, dx: t, dy: zd, dz: hs });
    const zR = stuk('zijdeR', 'Rechterzijde', corpus, t, hs, zd, voor, { x: B - t, y: 0, z: k.sokkel, dx: t, dy: zd, dz: hs });
    const bodem = stuk('bodem', 'Bodem', corpus, t, bb, ld, voor, { x: t, y: 0, z: k.sokkel, dx: bb, dy: ld, dz: t });
    liggers.push({ z: t / 2, y0: 0, y1: ld, soort: 'vol', schroef: k.verbinder === 'fixchipschroef', stuk: bodem, cabZ: R.cabGat });
    if (k.boven === 'travers') {
      const tr = stuk('travers', 'Travers', corpus, t, bb, ld - g, g ? {} : voor, { x: t, y: g, z: H - t, dx: bb, dy: ld - g, dz: t });
      liggers.push({ z: hs - t / 2, y0: g, y1: ld, soort: 'vol', schroef: k.verbinder === 'fixchipschroef', stuk: tr, cabZ: hs - R.cabGat });
    } else if (k.boven === 'bladlat') {
      const v = stuk('bladlat', 'Bladlat', corpus, t, bb, R.bladlat, { l1: true, l2: true }, { x: t, y: g, z: H - t, dx: bb, dy: R.bladlat, dz: t });
      const a = stuk('bladlat', 'Bladlat', corpus, t, bb, R.bladlat, voor, { x: t, y: ld - R.bladlat, z: H - t, dx: bb, dy: R.bladlat, dz: t });
      liggers.push({ z: hs - t / 2, y0: g, y1: g + R.bladlat, soort: 'lat', kant: 'voor', schroef: k.verbinder === 'fixchipschroef', stuk: v, cabZ: hs - R.cabGat });
      liggers.push({ z: hs - t / 2, y0: ld - R.bladlat, y1: ld, soort: 'lat', kant: 'achter', schroef: k.verbinder === 'fixchipschroef', stuk: a, cabZ: hs - R.cabGat });
    } else {
      const yv = g ? g + 2 : 0;
      const v = stuk('bladlatv', 'Bladlat', corpus, t, bb, R.bladlat, voor, { x: t, y: yv, z: H - R.bladlat, dx: bb, dy: t, dz: R.bladlat });
      const a = stuk('bladlatv', 'Bladlat', corpus, t, bb, R.bladlat, voor, { x: t, y: ld - t, z: H - R.bladlat, dx: bb, dy: t, dz: R.bladlat });
      liggers.push({ soort: 'latv', y: yv + t / 2, schroef: k.verbinder === 'fixchipschroef', stuk: v });
      liggers.push({ soort: 'latv', y: ld - t / 2, schroef: k.verbinder === 'fixchipschroef', stuk: a });
    }
    for (const zv of k.vast) {
      if (!(zv >= t + 40 && zv <= hs - 2 * t - 40)) { let_op.push(`De vaste travers op ${r1(zv)} mm zit te dicht bij de bodem of de bovenkant en is weggelaten.`); continue; }
      const vt = stuk('vast', 'Travers', corpus, t, bb, ld, voor, { x: t, y: 0, z: k.sokkel + zv, dx: bb, dy: ld, dz: t });
      liggers.push({ z: zv + t / 2, y0: 0, y1: ld, soort: 'vol', schroef: fix, stuk: vt, vast: true, cabZ: zv + R.cabGat });   // een vaste travers krijgt altijd schroeven (K10)
    }

    if (k.greep) {   // 7.64: de greeplijst in het 3D-beeld: de zijden met hun uitsparing, en het profiel zelf (alleen beeld, geen stuk)
      for (const dz of dozen.slice()) if (dz.rol === 'zijdeL' || dz.rol === 'zijdeR') { dz.dz = hs - k.greepH; dozen.push({ rol: dz.rol, naam: dz.naam, x: dz.x, y: g, z: k.sokkel + hs - k.greepH, dx: t, dy: zd - g, dz: k.greepH }); }
      dozen.push({ rol: 'greep', naam: 'Greeplijst', x: 0, y: 0, z: H - k.greepH, dx: B, dy: g - 2, dz: 2 }, { rol: 'greep', naam: 'Greeplijst', x: 0, y: g - 2, z: H - k.greepH, dx: B, dy: 2, dz: k.greepH });
    }
    // de bewerkingen op een zijde staan in (z vanaf onder, y vanaf voor); links is x = hoogte - z, rechts is x = z (zoals TopSolid)
    const zijOps = [];
    let nFix = 0, nSchroef = 0, nCab = 0;
    for (const j of liggers) {
      if (j.soort === 'latv') {
        if (fix) { zijOps.push({ t: 'fixsleuf', z: hs - R.bladlatFix, y: j.y, hoek: 90 }); nFix += 2; j.stuk.ops.push({ t: 'fixschijf', kant: 'x0', y: R.bladlat - R.bladlatFix }, { t: 'fixschijf', kant: 'x1', y: R.bladlat - R.bladlatFix });
          if (j.schroef) { zijOps.push({ t: 'gat', z: hs - R.bladlatSchroef, y: j.y, d: 3, door: true }); nSchroef += 2; } }
        else if (cab) { zijOps.push({ t: 'gat', z: hs - R.bladlat / 2, y: j.y - t / 2 + R.cabGat, d: 5, diep: R.cabDiep }); nCab += 2; j.stuk.ops.push({ t: 'cabkamer', kant: 'x0', y: R.bladlat / 2 }, { t: 'cabkamer', kant: 'x1', y: R.bladlat / 2 }); }
        continue;
      }
      const len = j.y1 - j.y0;
      let ys;
      if (j.soort === 'lat') ys = fix ? [j.kant === 'voor' ? j.y0 + R.bladlatFix : j.y1 - R.bladlatFix] : [(j.y0 + j.y1) / 2];
      else ys = fix ? reeks(j.y0 + R.fixVoor, j.y1 - R.fixAchter, uitTabel(FIX, len)) : reeks(j.y0 + R.cabRand, j.y1 - R.cabRand, uitTabel(FIX, len));
      for (const y of ys) {
        if (fix) {
          zijOps.push({ t: 'fixsleuf', z: j.z, y, hoek: 0 }); nFix += 2;
          j.stuk.ops.push({ t: 'fixschijf', kant: 'x0', y: y - j.y0 }, { t: 'fixschijf', kant: 'x1', y: y - j.y0 });
          if (j.schroef) { const ys2 = j.soort === 'lat' ? (j.kant === 'voor' ? j.y0 + R.bladlatSchroef : j.y1 - R.bladlatSchroef) : y + R.fixSchroef; zijOps.push({ t: 'gat', z: j.z, y: ys2, d: 3, door: true }); nSchroef += 2; }
        } else if (cab) {
          zijOps.push({ t: 'gat', z: j.cabZ, y, d: 5, diep: R.cabDiep }); nCab += 2;
          j.stuk.ops.push({ t: 'cabkamer', kant: 'x0', y: y - j.y0 }, { t: 'cabkamer', kant: 'x1', y: y - j.y0 });
        }
      }
    }
    // ---- rug
    let nRug = 0;
    if (k.rug === 'op') {
      const L = hs - 1, W = B - 1, rug = stuk('rug', 'Rug', rugNaam, rt, L, W, {}, { x: 0.5, y: zd, z: k.sokkel + 0.5, dx: W, dy: rt, dz: L });
      if (fix) {
        for (const x of reeks(R.rugHoek, L - R.rugHoek, uitTabel(RUG, L))) rug.ops.push({ t: 'gat', x, y: R.rugRand, d: 3, door: true }, { t: 'gat', x, y: W - R.rugRand, d: 3, door: true });
        const ys = reeks(t + R.rugHoek - 0.5, W - (t + R.rugHoek - 0.5), uitTabel(RUG, W));
        const rijen = [R.rugRand, L - R.rugRand].concat(liggers.filter(j => j.vast).map(j => j.z - 0.5));
        if (k.boven !== 'travers') rijen.splice(1, 1, L - R.rugRand);   // bladlat: de achterste lat krijgt dezelfde rij
        for (const x of rijen) for (const y of ys) rug.ops.push({ t: 'gat', x, y, d: 3, door: true });
        nRug = rug.ops.length;
      }
    } else if (k.rug === 'groef') {
      const L = hs - 1, W = bb + 2 * R.groefIn, rug = stuk('rug', 'Rug', rugNaam, rt, L, W, {}, { x: t - R.groefIn, y: ld, z: k.sokkel + 0.5, dx: W, dy: rt, dz: L });
      zijOps.push({ t: 'groef', y: ld, breedte: rt, diep: R.groefDiep });
      if (fix) { for (const y of reeks(R.groefIn + R.rugHoek, W - R.groefIn - R.rugHoek, uitTabel(RUG, bb))) for (const x of [R.rugRand, L - R.rugRand].concat(liggers.filter(j => j.vast).map(j => j.z - 0.5))) rug.ops.push({ t: 'gat', x, y, d: 3, door: true }); nRug = rug.ops.length; }
    }
    // ---- sokkelpoten: vier gaten per poot in de onderkant van de bodem
    let nPoot = 0;
    if (k.sokkel) {
      const xs = B > 900 ? [R.pootZij, bb / 2, bb - R.pootZij] : [R.pootZij, bb - R.pootZij], ys = [R.pootVoor, ld - R.pootAchter], h = R.pootRaster / 2;
      for (const x of xs) for (const y of ys) dozen.push({ rol: 'poot', naam: 'Sokkelpoot', x: t + x - 19, y: y - 19, z: 0, dx: 38, dy: 38, dz: k.sokkel });   // alleen voor het 3D-beeld
      for (const x of xs) for (const y of ys) { nPoot++; for (const [dx, dy] of [[-h, -h], [h, -h], [h, h], [-h, h]]) bodem.ops.push({ t: 'gat', x: x + dx, y: y + dy, d: 10, diep: R.pootDiep }); }
      if (ld - R.pootAchter - R.pootVoor < 100) let_op.push('De kast is te ondiep voor twee rijen sokkelpoten: kijk de boringen in de bodem na.');
    }
    // ---- fronten, laden en legplanken: over de hele kast, of per tussenruimte tussen de vaste traversen (7.64)
    const topLager = k.greep ? k.greepFront : 0, fy = -(R.frontLucht + ft);
    const vastOk = liggers.filter(j => j.vast).map(j => j.z - t / 2).sort((a, b) => a - b);   // de onderkanten van de vaste traversen die er staan
    const zoneLijst = [];
    if (k.perZone && vastOk.length) {
      for (let i = 0; i <= vastOk.length; i++) zoneLijst.push({ nr: i + 1, heel: false, cfg: k.zones[i] || { front: 'geen', scharnier: 'L', laden: [], ladeH: [], leggers: 0 },
        vloer: i === 0 ? t : vastOk[i - 1] + t, plafond: i === vastOk.length ? hs - t : vastOk[i],
        fOnder: i === 0 ? R.frontSpeling / 2 : vastOk[i - 1] + t / 2 + R.frontSpeling / 2, fBoven: i === vastOk.length ? hs - R.frontSpeling / 2 - topLager : vastOk[i] + t / 2 - R.frontSpeling / 2 });
      if (k.zones.length > zoneLijst.length) let_op.push('Er zijn meer tussenruimtes ingevuld dan er vaste traversen staan: kijk de indeling na.');
    } else zoneLijst.push({ nr: 0, heel: true, cfg: { front: k.front, scharnier: k.scharnier, laden: k.laden, ladeH: k.ladeH, leggers: k.leggers }, vloer: t, plafond: hs - t, fOnder: R.frontSpeling / 2, fBoven: hs - R.frontSpeling / 2 - topLager });
    const waar = zn => zn.heel ? '' : 'Tussenruimte ' + zn.nr + ': ';
    let nScharnier = 0, nLade = 0, nDeur = 0, heeftFront = false;
    const ladeSoorten = [], plaatOps = { L: [], R: [] };
    const deur = (zn, links, breed, x0) => {
      const fh = zn.fBoven - zn.fOnder;
      const d = stuk('deur', 'Deur', frontNaam, ft, fh, breed, rond, { x: x0, y: fy, z: k.sokkel + zn.fOnder, dx: breed, dy: ft, dz: fh, front: true });
      const yk = links ? R.potRand : breed - R.potRand, ys = links ? R.potSchroefRand : breed - R.potSchroefRand, yb = links ? breed - R.bufferRand : R.bufferRand;
      if (fh < 2 * R.potUit + 40) let_op.push(waar(zn) + 'De deur (' + r1(fh) + ' mm) is te laag voor twee scharnieren.');
      for (const z of reeks(zn.fOnder + R.potUit, zn.fBoven - R.potUit, scharnieren(fh))) { const x = z - zn.fOnder;
        d.ops.push({ t: 'pot', x, y: yk }, { t: 'gat', x: x - R.potSchroef, y: ys, d: 8, diep: R.potSchroefDiep }, { t: 'gat', x: x + R.potSchroef, y: ys, d: 8, diep: R.potSchroefDiep }); nScharnier++;
        plaatOps[links ? 'L' : 'R'].push({ t: 'rij', z, y: R.plaatY, hoek: 90, raster: 32, n: 2, d: 5, diep: R.plaatDiep }); }
      d.ops.push({ t: 'gat', x: R.bufferUit, y: yb, d: 5, diep: R.bufferDiep }, { t: 'gat', x: fh - R.bufferUit, y: yb, d: 5, diep: R.bufferDiep });
      d.scharnier = links ? 'L' : 'R'; nDeur++;
    };
    const movNl = [250, 270, 300, 320, 350, 380, 400, 420, 450, 480, 500, 520, 550, 580, 600].filter(x => x <= zd - 10), nl = movNl.length ? movNl[movNl.length - 1] : 0;
    const legNl = [270, 300, 350, 400, 450, 500, 550, 600, 650].filter(x => x <= zd - 10), lnl = legNl.length ? legNl[legNl.length - 1] : 0;
    const doeLaden = (zn, c, fhz) => {
      let l = c.laden.slice();
      if (l.length === 1 && l[0] <= 12 && Number.isInteger(l[0])) { const n = l[0], h = r1((fhz - (n - 1) * R.frontSpeling) / n); l = Array.from({ length: n }, () => h); }
      zn.laden = l.length; zn.ladeLetters = [];
      if (!l.length) { let_op.push(waar(zn) + 'Geef de hoogtes van de ladefronten in, van onder naar boven (bv. 287 157 127 107 107), of alleen het aantal laden.'); return; }
      const som = l.reduce((a, b) => a + b, 0) + (l.length - 1) * R.frontSpeling;
      if (Math.abs(som - fhz) > 0.6) let_op.push(waar(zn) + `De ladefronten zijn samen ${r1(som)} mm hoog (met 3 mm ertussen); ${zn.heel ? 'de kast' : 'deze tussenruimte'} vraagt ${r1(fhz)} mm.`);
      let onder = zn.fOnder; const dek0 = zn.vloer - (zn.fOnder - R.frontSpeling / 2);   // zoveel van het onderste front zit voor de bodem of de vaste travers
      l.forEach((h, i) => {
        const eerste = i === 0, laatste = i === l.length - 1 && l.length > 1, dek = eerste ? dek0 : 0;
        const f = stuk('ladefront', 'Ladefront', frontNaam, ft, h, B - R.frontSpeling, rond, { x: R.frontSpeling / 2, y: fy, z: k.sokkel + onder, dx: B - R.frontSpeling, dy: ft, dz: h, front: true });
        const W = B - R.frontSpeling; nLade++;
        if (c.front === 'legrabox') {
          const zr = eerste ? zn.vloer + R.legraOnder : onder + R.legraOp;
          for (const y of R.legraY) { if (y + 32 > zd - 20) { let_op.push('De kast is te ondiep voor de achterste gaten van de Legrabox.'); continue; } zijOps.push({ t: 'rij', z: zr, y, hoek: 90, raster: 32, n: 2, d: 5, diep: R.legraDiep }); }
          const eff = h - dek, gekozen = c.ladeH[i] || '';
          const paren = gekozen ? (gekozen === 'F' ? 3 : gekozen === 'C' ? 2 : 1) : (eff >= 257 ? 3 : eff >= 193 ? 2 : 1), basis = R.legraFront + dek;
          const letter = gekozen || (paren === 3 ? 'F' : paren === 2 ? 'C' : eff >= 145 ? 'K' : 'M'), lh = { F: 241, C: 177, K: 128.5, M: 90.5 }[letter];
          for (const [x, y] of [[8, 8], [h - 8, 8], [8, W - 8], [h - 8, W - 8]]) f.ops.push({ t: 'gat', x, y, d: 5, diep: R.bufferDiep });
          for (const dx of [0, 32, 96, 128, 160, 192].slice(0, paren * 2)) for (const y of [R.legraFrontRand, W - R.legraFrontRand]) f.ops.push({ t: 'gat', x: basis + dx, y, d: 10, diep: R.legraFrontDiep });
          if (basis + (paren * 2 - 1) * 32 > h - 15) let_op.push(`Ladefront ${i + 1} (${r1(h)} mm) is te laag voor de bevestiging van een Legrabox.`);
          else if (gekozen && lh + 25 > eff) let_op.push(waar(zn) + `Ladefront ${i + 1} (${r1(h)} mm) is te laag voor een Legrabox ${letter}.`);
          ladeSoorten.push({ soort: 'Legrabox ' + letter, nl: lnl, bb }); zn.ladeLetters.push(letter);
          if (lnl) { const z0 = k.sokkel + zr - 14, kleur = LEGRAHEX[k.legraKleur], lade = (x, y, z, dx, dy, dz) => dozen.push({ rol: 'legra', naam: 'Legrabox', kleur, x, y, z, dx, dy, dz });   // de aangekochte lade, alleen voor het 3D-beeld
            lade(t + 3, 0, z0, 13, lnl, lh); lade(B - t - 16, 0, z0, 13, lnl, lh); lade(t + 16, 0, z0 + 8, bb - 32, lnl, 8); lade(t + 16, lnl - 13, z0 + 16, bb - 32, 13, lh - 16); }
        } else {
          const zo = onder + R.movZijdeOp + dek + (laatste ? 3 : 0), zr = zo + R.movGat;
          for (const y of R.movY) { if (y > zd - 20) continue; zijOps.push({ t: 'gat', z: zr, y, d: 5, diep: R.movDiep }); }
          const zh = h - 17 - ((eerste || laatste) ? 2 * t : 0);
          if (zh < 50) let_op.push(`Ladefront ${i + 1} (${r1(h)} mm) is te laag voor een houten lade.`);
          else houtenLade(zh, nl, zo, f, h, W, eerste, onder);
          ladeSoorten.push({ soort: 'Movento', nl, bb });
        }
        onder += h + R.frontSpeling;
      });
    };
    for (const zn of zoneLijst) {
      const c = zn.cfg, fhz = zn.fBoven - zn.fOnder;
      if (c.front === 'geen') continue;
      if (fhz < 60) { let_op.push(waar(zn) + 'te laag voor een front (' + r1(fhz) + ' mm).'); continue; }
      heeftFront = true;
      if (c.front === 'deur1') deur(zn, c.scharnier === 'L', B - R.frontSpeling, R.frontSpeling / 2);
      else if (c.front === 'deur2') { const w = (B - 2 * R.frontSpeling) / 2; deur(zn, true, w, R.frontSpeling / 2); deur(zn, false, w, R.frontSpeling / 2 + w + R.frontSpeling); }
      else doeLaden(zn, c, fhz);
    }
    // de houten lade op Movento (K4): twee zijden, voor, achter en bodem. Verbonden met Cabineo, bodem in een spon.
    function houtenLade(zh, nl, zo, front, fhoogte, W, eerste, fOnder) {
      const ll = nl - 9.5, vb = bb - 50, vh = r1(zh - (zh >= 100 ? 24.7 : 22.7)), x0 = t + 7, yv = 3;
      const geel = { l1: true, l2: true };
      const z1 = stuk('ladezijde', 'ZijdeLade', corpus, t, ll, zh, geel, { x: x0, y: yv, z: k.sokkel + zo, dx: t, dy: ll, dz: zh });
      const z2 = stuk('ladezijde', 'ZijdeLade', corpus, t, ll, zh, geel, { x: B - x0 - t, y: yv, z: k.sokkel + zo, dx: t, dy: ll, dz: zh });
      z1.route = z2.route = 'CNCn>Kant>16mm spon';
      const av = stuk('ladeachter', 'AchterLade', corpus, t, vb, vh, { l2: true }, { x: x0 + t, y: yv + ll - t, z: k.sokkel + zo + 21.7, dx: vb, dy: t, dz: vh });
      const vv = stuk('ladevoor', 'VoorLade', corpus, t, vb, vh, { l2: true }, { x: x0 + t, y: yv, z: k.sokkel + zo + 21.7, dx: vb, dy: t, dz: vh });
      const bo = stuk('ladebodem', 'Bodemlade', 'MEL antracietgrijs skin op VZP', 8.2, 540 + (nl - 550), Math.round((bb - 27.96) * 100) / 100, {}, { x: x0 + 7, y: yv, z: k.sokkel + zo + 13.5, dx: bb - 27.96, dy: 540 + (nl - 550), dz: 8.2 });
      { const W2 = bo.b, L2 = bo.l;   // ladebodem: geschroefd in voor en achter, en vier gaten bij de haken van de geleider (K4)
        for (const y of reeks(41, W2 - 41, uitTabel(RUG, W2))) bo.ops.push({ t: 'gat', x: L2 - 9.3, y, d: 3, door: true });
        for (const y of reeks(91, W2 - 91, 4)) bo.ops.push({ t: 'gat', x: 9.8, y, d: 3, door: true });
        for (const y of [23.5, 46.5, W2 - 46.5, W2 - 23.5]) bo.ops.push({ t: 'gat', x: 6.8, y, d: 3, door: true }); }
      // Cabineo tussen zijde en voor/achter: op de zijde een gat van 5, in voor en achter een kamer. Hoogtes zoals in K4.
      const marge = vh >= 100 ? 35 : vh >= 60 ? 22 : vh / 2, cy = vh < 60 ? [vh / 2] : [marge, vh - marge];
      for (const z of [z1, z2]) { z.ops.push({ t: 'spon' }); for (const y of cy) z.ops.push({ t: 'gat', x: 7.3, y: y + 22.7, d: 5, diep: 12 }, { t: 'gat', x: ll - 7.3, y: y + 22.7, d: 5, diep: 12 }); }
      for (const p of [av, vv]) for (const y of cy) p.ops.push({ t: 'cabkamer', kant: 'x0', y }, { t: 'cabkamer', kant: 'x1', y });
      av.ops.push({ t: 'movhaak' });
      // voorstuk: schroefgaten voor het front en de gaten van de frontkoppeling
      for (const y of (vh >= 150 ? [35, vh - 30] : [vh / 2])) vv.ops.push({ t: 'gat', x: 40, y, d: 3, door: true }, { t: 'gat', x: vb - 40, y, d: 3, door: true });
      const xk = vh >= 100 ? 15 : 35; vv.ops.push({ t: 'gat', x: xk, y: vh - 10, d: 5, diep: 9 }, { t: 'gat', x: vb - xk, y: vh - 10, d: 5, diep: 9 });
      // het ladefront: twee gaten tegenover die van het voorstuk, en vier buffers in de hoeken
      { const xf = fhoogte - ((zo + 21.7 + vh - 10) - fOnder), yf = x0 + t + xk - R.frontSpeling / 2;
        front.ops.push({ t: 'gat', x: xf, y: yf, d: 5, diep: 8.2 }, { t: 'gat', x: xf, y: W - yf, d: 5, diep: 8.2 });
        for (const [x, y] of [[8, 8], [fhoogte - 8, 8], [8, W - 8], [fhoogte - 8, W - 8]]) front.ops.push({ t: 'gat', x, y, d: 5, diep: R.bufferDiep }); }
      nCab += 4 * cy.length;
    }
    // ---- legplanken en de rij gaatjes (per tussenruimte als de kast zo ingedeeld is)
    let nDrager = 0;
    { const rijZ = [];
      for (const zn of zoneLijst) {
        const n = zn.cfg.leggers; if (!(n > 0)) continue;
        if (!zn.heel && zn.laden) { let_op.push(waar(zn) + 'laden en leggers samen kan niet: de leggers zijn weggelaten.'); continue; }
        const vrij = zn.plafond - zn.vloer, tussen = (vrij - n * t) / (n + 1);
        if (!zn.heel && tussen < 20) { let_op.push(waar(zn) + 'te laag voor ' + n + (n === 1 ? ' legger' : ' leggers') + ': weggelaten.'); continue; }
        for (let i = 0; i < n; i++) stuk('legplank', 'Legplank', corpus, t, bb - R.legSpeling, ld - R.legTerug, rond, { x: t + R.legSpeling / 2, y: R.legTerug, z: k.sokkel + zn.vloer + tussen * (i + 1) + t * i, dx: bb - R.legSpeling, dy: ld - R.legTerug, dz: t });
        nDrager += 4 * n;
        const M = zn.heel ? R.legMarge : R.legMargeZone, aantal = Math.floor((vrij + 2 * t - 2 * M) / R.legRaster) + 1;
        if (aantal < 1) let_op.push(zn.heel ? 'De kast is te laag voor een rij gaatjes voor legplankdragers.' : waar(zn) + 'te laag voor een rij gaatjes voor legplankdragers.');
        else { const z0 = zn.vloer - t + (vrij + 2 * t - (aantal - 1) * R.legRaster) / 2;
          for (let i = 0; i < aantal; i++) { const z = z0 + i * R.legRaster; if (!zn.heel || !liggers.some(j => j.vast && Math.abs(z - j.z) < t / 2 + 30)) rijZ.push(z); } }
        if (zn.heel && zn.laden) let_op.push('Legplanken en laden in dezelfde kast: kijk na of de legplanken boven de laden passen.');
      }
      if (rijZ.length) { const d = k.drager[0] === '3' ? 3 : 5; for (const y of [R.legRand, ld - R.legRand]) zijOps.push({ t: 'gatenrij', zs: rijZ, y, d, diep: R.legDiep }); }
    }
    // ---- de zijden afwerken: van (z, y) naar (x, y)
    const naarZijde = (zijde, links) => {
      const X = z => links ? hs - z : z;
      for (const o of zijOps.concat(plaatOps[links ? 'L' : 'R'])) {
        if (o.t === 'groef') zijde.ops.push(Object.assign({}, o));
        else if (o.t === 'gatenrij') { const plaat = plaatOps[links ? 'L' : 'R'];   // 7.64: een gaatje dat op de montageplaat van een scharnier valt, blijft weg
          const xs = o.zs.filter(z => !plaat.some(p => Math.abs(p.z - z) < 20)).map(X).sort((a, b) => a - b); let i = 0;
          while (i < xs.length) { let n = 1; while (n < 3 && i + n < xs.length && Math.abs(xs[i + n] - xs[i + n - 1] - R.legRaster) < 0.01) n++; zijde.ops.push({ t: 'rij', x: xs[i], y: o.y, hoek: 0, raster: R.legRaster, n, d: o.d, diep: o.diep }); i += n; } }
        else { const n = Object.assign({}, o, { x: X(o.z) }); delete n.z; zijde.ops.push(n); }
      }
      if (k.greep) zijde.uitsparing = { kant: links ? 'x0' : 'x1', h: k.greepH, d: k.greepD, straal: R.greepStraal };
    };
    naarZijde(zL, true); naarZijde(zR, false);

    // ---- beslag
    const beslag = [], legra = {}, art = Array.isArray(opt.artikelen) ? opt.artikelen : [];
    const erbij = (re, tekst, aantal) => { if (!(aantal > 0)) return; const a = re ? art.find(x => re.test(String(x.tekst || '').trim())) : null; beslag.push({ ref: a ? a.ref : '', tekst: a ? a.tekst : tekst, aantal: aantal * k.aantal, prijs: a ? num(a.prijs) : 0 }); };
    erbij(/^fixchip$/i, 'Fixchip', nFix);
    erbij(/^spax-m 4x60$/i, 'Spax-M 4x60', nSchroef + (rt > 10 ? nRug : 0));   // 7.64: een rug dikker dan 10 mm wordt met Spax-M 4x60 geschroefd
    erbij(/^cabineo/i, 'Cabineo 8', nCab);
    erbij(/^rugschroef 3,5 x\s+30$/i, 'Rugschroef 3,5 x 30', rt > 10 ? 0 : nRug);
    if (nPoot) erbij(new RegExp('^sokkelpoot ' + Math.round(k.sokkel) + '\\s*mm$', 'i'), 'Sokkelpoot ' + Math.round(k.sokkel) + 'mm', nPoot);
    { const graden = k.scharnierType.slice(0, 3), onyx = /onyx$/.test(k.scharnierType);   // 7.64: het type scharnier kies je
      erbij(new RegExp('^scharnier cliptop\\s+inserta ' + graden + '°' + (onyx ? ' onyx' : '') + '$', 'i'), 'Scharnier ClipTop inserta ' + graden + '°' + (onyx ? ' onyx' : ''), nScharnier); }
    if (nDrager) erbij(new RegExp('schabdrager ' + k.drager[0] + '\\s*mm ' + (k.drager.slice(1) === 'zwart' ? 'zwart' : '(?!zwart)'), 'i'), 'Schabdrager ' + k.drager[0] + 'mm ' + (k.drager.slice(1) === 'zwart' ? 'zwart' : 'standaard'), nDrager);
    for (const l of ladeSoorten) { if (l.soort === 'Movento') { erbij(new RegExp('^movento geleider.*\\b' + l.nl + '\\b', 'i'), 'Movento geleider Blu Motion ' + l.nl, 1); if (k.tipon) erbij(l.nl >= 350 ? /^set tip-on blumotion 350-750/i : /^set tip-on blumotion 270-320/i, 'Set TIP-ON BLUMOTION ' + (l.nl >= 350 ? '350-750 5-40kg' : '270-320 0-20kg'), 1); }
      else { erbij(null, l.soort + ' NL ' + l.nl + ' voor binnenbreedte ' + r1(l.bb) + (k.legraKleur !== 'Oriongrijs' ? ', ' + k.legraKleur : '') + (k.tipon ? ', TIP-ON BLUMOTION' : ''), 1); beslag[beslag.length - 1].legrabox = true; const id = 'S-' + l.soort.slice(-1); legra[id] = (legra[id] || 0) + 1; } }

    for (const o of onderdelen) o.aantal = k.aantal;
    const waarschuwingen = let_op.concat(controle(onderdelen));
    const zones = zoneLijst.map(zn => ({ nr: zn.nr, heel: zn.heel, front: zn.cfg.front, vrij: r1(zn.plafond - zn.vloer), frontHoogte: r1(zn.fBoven - zn.fOnder), laden: zn.laden || 0, ladeLetters: zn.ladeLetters || [] }));
    return { fouten, waarschuwingen, onderdelen, beslag, dozen, legra, deuren: nDeur, laden: nLade, zones,
      legraOpt: { tech: k.tipon ? 'TIP-ON BLUMOTION' : 'BLUMOTION', zij: k.legraKleur },   // 7.64: voor de richtprijs van de LEGRABOX-laden in de calculatie
      maten: { b: B, h: H, d: D, hs, bb, zd, ld, ft, rt, totaalDiep: r1(D + (heeftFront ? R.frontLucht + ft : 0)) }, kast: k };
  }

  // ---------- botsingcontrole: elke bewerking krijgt een vlakje op het stuk; twee vlakjes mogen elkaar niet raken ----------
  function vlak(o, st) {
    const L = st.l, W = st.b;
    if (o.t === 'gat') return { x0: o.x - o.d / 2, x1: o.x + o.d / 2, y0: o.y - o.d / 2, y1: o.y + o.d / 2, naam: 'gat ' + o.d + ' mm' };
    if (o.t === 'rij') { const dx = o.hoek === 90 ? 0 : (o.n - 1) * o.raster, dy = o.hoek === 90 ? (o.n - 1) * o.raster : 0; return { x0: o.x - o.d / 2, x1: o.x + dx + o.d / 2, y0: o.y - o.d / 2, y1: o.y + dy + o.d / 2, naam: 'rij gaten ' + o.d + ' mm' }; }
    if (o.t === 'fixsleuf') return o.hoek === 90 ? { x0: o.x - 20.1, x1: o.x + 20.1, y0: o.y - 3.1, y1: o.y + 3.1, naam: 'fixchip' } : { x0: o.x - 3.1, x1: o.x + 3.1, y0: o.y - 20.1, y1: o.y + 20.1, naam: 'fixchip' };
    if (o.t === 'fixschijf') return o.kant === 'x0' ? { x0: 0, x1: 12.5, y0: o.y - 8, y1: o.y + 8, naam: 'fixchip in de kopse kant', rand: true } : { x0: L - 12.5, x1: L, y0: o.y - 8, y1: o.y + 8, naam: 'fixchip in de kopse kant', rand: true };
    if (o.t === 'cabkamer') return o.kant === 'x0' ? { x0: 0, x1: 34.4, y0: o.y - 8.9, y1: o.y + 8.9, naam: 'Cabineo', rand: true } : { x0: L - 34.4, x1: L, y0: o.y - 8.9, y1: o.y + 8.9, naam: 'Cabineo', rand: true };
    if (o.t === 'pot') return { x0: o.x - 17.5, x1: o.x + 17.5, y0: o.y - 17.5, y1: o.y + 17.5, naam: 'scharnierpot' };
    if (o.t === 'groef') return { x0: 0, x1: L, y0: o.y, y1: o.y + o.breedte, naam: 'groef voor de rug', rand: true };
    return null;
  }
  function controle(onderdelen) {
    const uit = [], gezien = new Set();
    for (const st of onderdelen) {
      const v = st.ops.map(o => vlak(o, st)).filter(Boolean);
      const u = st.uitsparing, xin = p => u.kant === 'x0' ? [p.x0, p.x1] : [st.l - p.x1, st.l - p.x0];   // afstand tot de bovenkant
      const inUit = p => { if (!u) return false; const [a0, a1] = xin(p); return (a0 < u.h && p.y0 < u.d) || (a1 > u.h - 2 * u.straal && a0 < u.h && p.y0 < u.d + u.straal); };
      const meld = t => { const s = st.naam + ': ' + t; if (!gezien.has(s)) { gezien.add(s); uit.push(s); } };
      for (let i = 0; i < v.length; i++) {
        const a = v[i];
        if (!a.rand && (a.x0 < 2 || a.y0 < 2 || a.x1 > st.l - 2 || a.y1 > st.b - 2)) meld(a.naam + ' komt te dicht bij de rand of valt buiten het stuk.');
        if (inUit(a)) meld(a.naam + ' valt in de uitfrezing voor de greeplijst.');
        if (/^lade/.test(st.rol)) continue;   // de houten lade is een vast ontwerp uit TopSolid (K4): daar liggen kamer en gat bewust dicht bij elkaar
        for (let j = i + 1; j < v.length; j++) { const b = v[j]; if ((a.naam === 'scharnierpot' && b.naam === 'gat 8 mm') || (b.naam === 'scharnierpot' && a.naam === 'gat 8 mm')) continue; if (a.x0 < b.x1 + 2 && b.x0 < a.x1 + 2 && a.y0 < b.y1 + 2 && b.y0 < a.y1 + 2) meld(a.naam + ' en ' + b.naam + ' raken elkaar (rond ' + r1((a.x0 + a.x1) / 2) + ' ; ' + r1((a.y0 + a.y1) / 2) + ').'); }
      }
    }
    return uit;
  }

  // ---------- een heel project: alle kasten, gelijke stukken krijgen hetzelfde programma (zoals TopSolid) ----------
  const sleutelVan = o => JSON.stringify([o.naam, o.materiaal, o.dikte, o.l, o.b, o.kanten, o.route, !!o.nerf, o.uitsparing || null, o.ops.map(p => Object.keys(p).sort().map(q => q + '=' + (typeof p[q] === 'number' ? r3(p[q]) : p[q])).join(','))]);
  function project(kasten, opt) {
    const uit = { kasten: [], programmas: [], stukken: [], beslag: [], fouten: [], waarschuwingen: [] }, perSleutel = new Map(), perBeslag = new Map();
    for (const k of kasten || []) {
      const r = bouw(k, opt); uit.kasten.push({ nr: k.nr, r });
      for (const f of r.fouten) uit.fouten.push('Kast ' + k.nr + ': ' + f);
      for (const w of r.waarschuwingen) uit.waarschuwingen.push('Kast ' + k.nr + ': ' + w);
      for (const o of r.onderdelen) {
        const s = sleutelVan(o); let p = perSleutel.get(s);
        if (!p) { p = { nr: uit.programmas.length + 1, naam: o.naam, rol: o.rol, materiaal: o.materiaal, dikte: o.dikte, l: o.l, b: o.b, kanten: o.kanten, route: o.route, ops: o.ops, uitsparing: o.uitsparing || null, aantal: 0, kasten: [] }; perSleutel.set(s, p); uit.programmas.push(p); }
        p.aantal += o.aantal; p.kasten.push({ kast: String(k.nr), aantal: o.aantal });
        uit.stukken.push(Object.assign({}, o, { programma: p.nr }));
      }
      for (const b of r.beslag) { const s = b.ref || b.tekst; if (!perBeslag.has(s)) { const n = Object.assign({}, b, { aantal: 0 }); perBeslag.set(s, n); uit.beslag.push(n); } perBeslag.get(s).aantal += b.aantal; }
    }
    return uit;
  }

  const heeftFront = k0 => { const k = normaal(k0); return k.perZone && k.vast.length ? k.zones.slice(0, k.vast.length + 1).some(z => z.front !== 'geen') : k.front !== 'geen'; };
  function omschrijf(k0) { const k = normaal(k0), d = [], zoneMode = k.perZone && k.vast.length > 0;
    const frontTekst = (f, laden, ladeH) => FRONTEN[f].toLowerCase() + (laden.length ? ' (' + laden.map((h, i) => r1(h) + (f === 'legrabox' && ladeH[i] ? ' ' + ladeH[i] : '')).join(', ') + ')' : '');
    const leggerTekst = n => n + (n === 1 ? ' legger' : ' leggers');
    d.push(VERBINDERS[k.verbinder]); if (k.sokkel) d.push('sokkel ' + r1(k.sokkel)); if (k.greep) d.push('greeplijst ' + r1(k.greepH) + ' × ' + r1(k.greepD) + (k.greepFront ? ', front ' + r1(k.greepFront) + ' lager' : '')); if (k.boven !== 'travers') d.push(BOVEN[k.boven].toLowerCase());
    d.push(k.rug === 'op' ? 'rug opgeschroefd' : k.rug === 'groef' ? 'rug in groef ' + r1(k.rugTerug) : 'geen rug'); if (k.rug !== 'geen' && k.rugDikte !== R.rugDikte) d.push('rug ' + r1(k.rugDikte) + ' mm');
    if (!zoneMode && k.front !== 'geen') d.push(frontTekst(k.front, k.laden, k.ladeH));
    if (k.nerf) d.push('nerf volgt de lengte');
    if (k.vast.length) d.push('vaste travers op ' + k.vast.join(', '));
    if (zoneMode) for (let i = 0; i <= k.vast.length; i++) { const z = k.zones[i] || { front: 'geen', laden: [], ladeH: [], leggers: 0 }, wat = []; if (z.front !== 'geen') wat.push(frontTekst(z.front, z.laden, z.ladeH)); if (z.leggers && !(z.front === 'legrabox' || z.front === 'movento')) wat.push(leggerTekst(z.leggers)); d.push('tussenruimte ' + (i + 1) + ': ' + (wat.join(', ') || 'open')); }
    else if (k.leggers) d.push(leggerTekst(k.leggers) + ', drager ' + DRAGERS[k.drager].toLowerCase());
    const alle = zoneMode ? k.zones.slice(0, k.vast.length + 1) : [{ front: k.front, leggers: k.leggers }];
    if (zoneMode && alle.some(z => z.leggers > 0)) d.push('drager ' + DRAGERS[k.drager].toLowerCase());
    if (alle.some(z => z.front === 'deur1' || z.front === 'deur2') && k.scharnierType !== '110onyx') d.push('scharnier ' + SCHARNIEREN[k.scharnierType]);
    if (alle.some(z => z.front === 'legrabox') && k.legraKleur !== 'Oriongrijs') d.push('Legrabox ' + k.legraKleur.toLowerCase());
    if (alle.some(z => z.front === 'legrabox' || z.front === 'movento') && k.tipon) d.push('Tip-on');
    return d.join(' · '); }
  const api = { omschrijf, heeftFront, bouw, project, normaal, controle, STANDAARD, R, AANNAMES, VERBINDERS, BOVEN, RUGGEN, FRONTEN, DRAGERS, SCHARNIEREN, LEGRAKLEUREN, LEGRAHEX, LEGRAHOOGTES, ZONEFRONTEN, FIX, RUG, scharnieren };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KastCfg = api;
})(typeof window !== 'undefined' ? window : this);
