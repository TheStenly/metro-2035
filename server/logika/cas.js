// Čas v hre. Sú dva druhy času:
//
//  • SKUTOČNÝ čas (minut, uplynuloMinut) – to, čo hráč čaká: prieskum, cesta, lehoty na reakciu (ohlásený útok,
//    voľba trestu, hlasovanie), cooldowny akcií, mzdy a výroba vlastných ľudí, hojenie hráča.
//  • HERNÝ čas sveta (svetMinut, svetUplynulo, hodiny) – beží 'pomer'-krát rýchlejšie (data/pravidla/cas.json,
//    6 = herný deň trvá 4 skutočné hodiny). Podľa neho žije svet: hodiny a deň/noc, denný rozvrh NPC,
//    prepočet staníc (zásoby, pokladnica, hodnoty, migrácia, stavby), denné odvody ríše, hojenie NPC.
//
// Premenná prostredia METRO_RYCHLOST (napr. 60) zrýchli na testovanie oboje.
const data = require('../data');

const rychlost = () => Number(process.env.METRO_RYCHLOST) || data.cas.rychlost || 1;
const pomer = () => data.cas.pomer || 1;
const minut = n => Math.round((n * 60000) / rychlost());                    // n skutočných minút -> milisekundy
const uplynuloMinut = ms => (ms * rychlost()) / 60000;                      // milisekundy -> skutočné minúty
const svetMinut = n => Math.round((n * 60000) / (rychlost() * pomer()));    // n herných minút -> milisekundy
const svetUplynulo = ms => (ms * rychlost() * pomer()) / 60000;             // milisekundy -> herné minúty
// METRO_POSUN_MS posunie hodiny hry (len na testovanie rôznych denných časov).
const teraz = () => Date.now() + (Number(process.env.METRO_POSUN_MS) || 0);

const DNI = ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'];
// Herné hodiny. Herné minúty sa počítajú od roku 1970 v pražskom čase, aby polnoc v hre sedela s dennými
// prepočtami staníc. 'den' je poradie dňa od začiatku hry (data/pravidla/cas.json → zaciatok).
function hodiny(t = teraz()) {
  const posun = 60 * 60000;   // Praha (zimný čas) – len aby nula hernej epochy bola o polnoci
  const m = Math.floor(svetUplynulo(t + posun));
  const denAbs = Math.floor(m / 1440), min = m - denAbs * 1440;
  const zaciatok = Math.floor(svetUplynulo(Date.parse(data.cas.zaciatok) + posun) / 1440);
  const denTyzdna = ((denAbs + 3) % 7 + 7) % 7 + 1;   // 1.1.1970 bol štvrtok; 1 = pondelok … 7 = nedeľa
  const hodina = Math.floor(min / 60), minuta = min % 60;
  return {
    den: denAbs - zaciatok + 1, denTyzdna, nazovDna: DNI[denTyzdna - 1], hodina, minuta, minutaDna: min,
    noc: hodina >= data.cas.noc.od || hodina < data.cas.noc.do,
    text: `${String(hodina).padStart(2, '0')}:${String(minuta).padStart(2, '0')}`,
    // za koľko skutočných ms bude herná minúta dňa 'm' (najbližšie)
    o: mDna => svetMinut(((mDna - min) % 1440 + 1440) % 1440),
  };
}

module.exports = { rychlost, pomer, minut, uplynuloMinut, svetMinut, svetUplynulo, teraz, hodiny, DNI };
