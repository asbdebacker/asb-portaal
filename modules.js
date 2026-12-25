// Neemt de modules voor het klantenportaal over uit het werkplatform (7.66).
// Gebruik: node modules.js <map van het werkplatform>      bv.  node modules.js W:\
// Doe dit na elke wijziging aan een module in het werkplatform, en publiceer daarna de site opnieuw.
//
// Wat het doet:
//  1. Ongewijzigde kopieën naast server.js (alleen voor de server van het portaal, niet op te vragen):
//       kastcfg.js (de kastmotor), laden.js (de ladeprijs), zaagplan.js (het zaagplan), tafel.js (de rekenregels van de tafel)
//  2. De map modules (alleen op te vragen door een aangemelde klant die de module heeft, via /portaal/module/...):
//       kast.html    de kasten configurator, uit public\kastcfg.html
//       kastcfg.js   de kastmotor voor de browser (ongewijzigd)
//       tafel.html   de tafelconfigurator, uit public\tafel.html
//       basis.css    de opmaak van het werkplatform (ongewijzigd)
//     De twee pagina's draaien in een venster van portaal.html, op dezelfde manier als in de calculatie van het werkplatform
//     (?module=1). Ze worden hier op vaste plaatsen aangepast voor de klant: geen menu van het werkplatform, geen stuklijst
//     voor de nesting, geen opbouw van de prijs, geen catalogus. Wordt een plaats niet precies één keer gevonden (de pagina in
//     het werkplatform is gewijzigd), dan stopt dit script met een melding en schrijft het niets.
'use strict';
const fs = require('fs'), path = require('path');
const APP = process.argv[2];
if (!APP || !fs.existsSync(path.join(APP, 'public', 'kastcfg.html'))) { console.error('Gebruik: node modules.js <map van het werkplatform>'); process.exit(2); }
const lees = rel => fs.readFileSync(path.join(APP, rel), 'utf8').replace(/\r\n/g, '\n');
function pas(naam, t, lijst) { for (const [van, naar] of lijst) { if (t.split(van).length !== 2) throw new Error(naam + ': plaats niet precies één keer gevonden: ' + van.slice(0, 90)); t = t.replace(van, () => naar); } return t; }

// ---------- de kasten configurator voor de klant ----------
const kast = pas('kastcfg.html', lees('public/kastcfg.html'), [
  [`<title>`, `<meta name="robots" content="noindex">\n<title>`],
  [`</style>`, `  /* klantenportaal: geen stuklijst voor de nesting, geen telling van programma's */
  .tab[data-tab="lijst"], #p-lijst, #stand, #k-voorbeeld{display:none !important}
</style>`],
  [`<script src="nav.js"></script>\n`, ``],
  [`<button class="knop" id="k-module" hidden>Zet in de calculatie</button>`, `<button class="knop hoofd" id="k-module" hidden>Naar de bestelling</button>`],
  [`<button class="knop klein" id="k-moduleweg" hidden>Sluiten zonder bewaren</button>`, `<button class="knop klein" id="k-moduleweg" hidden>Sluiten</button>`],
  [`'Stel de kasten samen. "Zet in de calculatie" rekent de stukken en het beslag in de prijs. Bij "Naar productie" schrijft de app de programma\\'s voor de nesting.'`, `'Stel uw kasten samen: eerst de buitenmaten, dan de opties. De prijs onderaan volgt uw keuzes. Klik op "Naar de bestelling" als de kasten goed zijn.'`],
  // de platen waaruit de klant kiest: wat ASB online zet
  [`nummer(); naarForm(); toon(); }
  fetch(`, `nummer(); naarForm(); toon(); bewaarLokaal(); }
  fetch(`],      // ook bij het openen: de pagina van het portaal vraagt dan meteen de prijs
  [`fetch('/api/materialen')`, `fetch('/api/portaal/kast/materialen', {credentials: 'same-origin'})`],
  // elke wijziging gaat naar de pagina van het portaal, die de prijs vraagt (alleen het totaal)
  [`function bewaarLokaal(){ if (!MODULE){ try { localStorage.setItem(BEWAAR, JSON.stringify({kasten: kasten, ruimte: ruimte})); } catch (e) {} } }`,
   `var standKlok = null;
  function bewaarLokaal(){ if (!MODULE) return; clearTimeout(standKlok); standKlok = setTimeout(function(){ window.parent.postMessage({asbKast: 'stand', kasten: kasten, ruimte: ruimte, fouten: K.project(kasten).fouten.length}, location.origin); }, 300); }`]
]);

// ---------- de tafelconfigurator voor de klant ----------
const tafel = pas('tafel.html', lees('public/tafel.html'), [
  [`<title>`, `<meta name="robots" content="noindex">\n<title>`],
  [`</style>`, `  /* klantenportaal: alleen samenstellen, het beeld en de prijs. Geen opbouw van de prijs, geen platen, geen stuklijst, geen catalogus. */
  .vak:has(#u-opbouw), .vak:has(#u-platen), .vak:has(#u-stuk), #u-opbouw, #u-platen, #u-stuk, #tab-catalogus, #tab-gemaakt, #k-project, #u-onder, #dlg{display:none !important}
</style>`],
  [`<script src="nav.js"></script>\n`, ``],
  // geen zelf samengesteld blad in het portaal
  [`\n      + '<option value="eigen">Zelf samenstellen…</option>';`, `;`],
  [`vraag('/api/tafel/bereken', {config: c})`, `vraag('/api/portaal/tafel/bereken', {config: c})`],
  [`return vraag('/api/tafel').then(function(j){`, `return vraag('/api/portaal/tafel').then(function(j){`]
]);
if (/\/api\/(?!portaal\/)/.test(kast.replace(/\/api\/portaal\//g, ''))) throw new Error('kast.html vraagt nog een adres van het werkplatform');
for (const m of tafel.matchAll(/'\/api\/[^']*'/g)) if (!/^'\/api\/(portaal\/|tafel\/(project|catalogus)')/.test(m[0])) throw new Error('tafel.html vraagt nog een adres van het werkplatform: ' + m[0]);

// ---------- schrijven ----------
const HIER = __dirname, MAP = path.join(HIER, 'modules');
fs.mkdirSync(MAP, { recursive: true });
const kopie = (van, naar) => { fs.copyFileSync(path.join(APP, van), naar); console.log('kopie   ' + van + ' -> ' + path.relative(HIER, naar)); };
kopie('public/kastcfg.js', path.join(HIER, 'kastcfg.js')); kopie('public/laden.js', path.join(HIER, 'laden.js')); kopie('public/zaagplan.js', path.join(HIER, 'zaagplan.js')); kopie('tafel.js', path.join(HIER, 'tafel.js'));
kopie('public/kastcfg.js', path.join(MAP, 'kastcfg.js')); kopie('public/basis.css', path.join(MAP, 'basis.css'));
fs.writeFileSync(path.join(MAP, 'kast.html'), kast); console.log('pagina  modules' + path.sep + 'kast.html (uit public/kastcfg.html)');
fs.writeFileSync(path.join(MAP, 'tafel.html'), tafel); console.log('pagina  modules' + path.sep + 'tafel.html (uit public/tafel.html)');
let versie = ''; try { versie = (/APP_VERSIE = '([0-9.]+)'/.exec(fs.readFileSync(path.join(APP, 'server.js'), 'utf8')) || [])[1] || ''; } catch (e) { versie = ''; }
fs.writeFileSync(path.join(HIER, 'modules-versie.txt'), 'Overgenomen uit het werkplatform ' + (versie || '?') + ' op ' + new Date().toISOString().slice(0, 10) + '\n');
console.log('klaar: modules uit het werkplatform ' + (versie || '?'));
