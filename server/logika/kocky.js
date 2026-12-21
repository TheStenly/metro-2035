// Hody k20 (GAME_DESIGN §4). Hádže VŽDY server (crypto.randomInt), každý hod sa zapíše do tabuľky "hody".
// Výsledok = k20 + mod atribútu + skill/10 + bonusy vs obtiažnosť (DC):
//   kritickyUspech (20 alebo >= DC+10) / uspech / ciastocny (chýba max 4) / neuspech / kritickyNeuspech (1)

const crypto = require('crypto');
const db = require('../db');
const data = require('../data');

const VYSLEDKY = ['kritickyNeuspech', 'neuspech', 'ciastocny', 'uspech', 'kritickyUspech'];
const k20 = () => crypto.randomInt(1, 21);
const kocka = (pocet, strany) => { let s = 0; for (let i = 0; i < pocet; i++) s += crypto.randomInt(1, strany + 1); return s; };
const medzi = ([min, max]) => crypto.randomInt(min, max + 1);
const sanca = p => crypto.randomInt(0, 1000000) / 1000000 < p;   // true s pravdepodobnosťou p (0–1)

const dc = o => (typeof o === 'number' ? o : data.kocky.obtiaznosti[o] ?? data.kocky.obtiaznosti.bezna);

// Čisté vyhodnotenie (bez náhody) – kvôli testom a výpočtu šancí.
function vyhodnot(hod, bonus, obtiaznost) {
  const K = data.kocky, ciel = dc(obtiaznost), spolu = hod + bonus;
  let vysledok;
  if (hod === 1) vysledok = 'kritickyNeuspech';
  else if (hod === 20 || spolu >= ciel + K.kritickyRozdiel) vysledok = 'kritickyUspech';
  else if (spolu >= ciel) vysledok = 'uspech';
  else if (spolu >= ciel - K.ciastocnyRozsah) vysledok = 'ciastocny';
  else vysledok = 'neuspech';
  return { k20: hod, bonus, spolu, dc: ciel, vysledok };
}
const uspel = v => v === 'uspech' || v === 'kritickyUspech';
const aspoňCiastocne = v => uspel(v) || v === 'ciastocny';

// Šanca (v %) na aspoň čiastočný a na plný úspech.
function sance(bonus, obtiaznost) {
  let c = 0, u = 0;
  for (let h = 1; h <= 20; h++) {
    const v = vyhodnot(h, bonus, obtiaznost).vysledok;
    if (aspoňCiastocne(v)) c++;
    if (uspel(v)) u++;
  }
  return { ciastocny: c * 5, uspech: u * 5 };
}

// Hod pre hráča: bonus (už spočítaný) + log do DB.
function hod(hracId, bonus, obtiaznost, co) {
  const r = vyhodnot(k20(), bonus, obtiaznost);
  db.prepare('INSERT INTO hody (hrac_id, cas, co, k20, bonus, dc, vysledok) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(hracId, Date.now(), String(co).slice(0, 60), r.k20, r.bonus, r.dc, r.vysledok);
  return r;
}

const vyber = pole => pole[crypto.randomInt(0, pole.length)];   // náhodný prvok poľa
module.exports = { vyber, k20, kocka, medzi, sanca, dc, vyhodnot, sance, hod, uspel, aspoňCiastocne, VYSLEDKY };
