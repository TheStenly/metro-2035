// Hodinová údržba sveta (zadanie „NPC, frakcie a politika“ §2). Spúšťa ju server sám (server/index.js),
// správca ju môže spustiť aj ručne: npm run npc -- udrzba
//
// Čo robí (každá časť je idempotentná – dvojité spustenie nič nepokazí, lebo všetko sa počíta podľa času):
//  1) prepočíta všetky stanice (zásoby, hodnoty, obyvatelia, udalosti, stavby) – aj keď sa na ne nikto nepozerá,
//  2) doplní ponuku rekrutov podľa stavu stanice (jedlo, bezpečnosť, spokojnosť, ubytovanie),
//  3) strhne platy a dopočíta výrobu najatých ľudí a spoločníkov všetkých hráčov.

const db = require('../db');
const data = require('../data');
const sprava = require('./sprava');
const rekruti = require('./rekruti');
const npc = require('./npc');

function spusti() {
  const vysledok = { stanice: 0, noviRekruti: 0, hraci: 0, spravy: [] };
  for (const s of data.stanice) {
    if (!sprava.konfig(s.id)) continue;   // neobsadené stanice nemajú správu
    sprava.aktualizuj(s.id);
    vysledok.noviRekruti += rekruti.doplnPonuku(s.id);
    vysledok.stanice++;
  }
  require('./moc').spracujTresty();
  require('./artefakty').udrzbaBurky();   // radiačná búrka: plán, a po nej nové artefakty na povrchu
  require('./frakcieRast').spusti();   // frakcie sa rozrastajú (osídlenie, diplomacia, nátlak, útok)
  require('./rise').spracujUtoky();   // ohlásené útoky po lehote   // tresty po lehote, prepustenie z väzenia
  const hraci = db.prepare("SELECT DISTINCT hrac_id FROM rekruti WHERE stav = 'najaty' UNION SELECT DISTINCT hrac_id FROM npc_spolocnici").all();
  for (const { hrac_id } of hraci) {
    db.transakcia(() => {
      vysledok.spravy.push(...rekruti.dopocitaj(hrac_id));
      npc.dopocitajPracu(hrac_id);
    });
    vysledok.hraci++;
  }
  return vysledok;
}

// Spustí sa pri štarte servera a potom pravidelne. V testoch sa nespúšťa.
let casovac = null;
function naplanuj() {
  if (process.env.METRO_BEZ_UDRZBY) return;
  const ms = require('./cas').minut(data.rekruti.udrzba.minut);
  const beh = () => {
    try { const v = spusti(); if (v.noviRekruti || v.spravy.length) console.log(`[údržba] staníc ${v.stanice}, noví rekruti ${v.noviRekruti}, hráči ${v.hraci}${v.spravy.length ? ': ' + v.spravy.join(' ') : ''}`); }
    catch (e) { console.error('[údržba] chyba:', e); }
  };
  setTimeout(beh, 5000);
  casovac = setInterval(beh, ms);
}

module.exports = { spusti, naplanuj, zastav: () => clearInterval(casovac) };
