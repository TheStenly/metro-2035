// Obsadenie neobsadenej stanice (stanice-kostry z data/stanice/kostry.json).
//
// Každá stanica metra je v hre. Kým ju autor nedokončí, je to „divoká“ stanica: dá sa preskúmať (prieskum podľa šablóny)
// a obsadiť, keď hráč splní podmienky (data/stanice/sablona.json → obsadenie, každá kostra ich môže prepísať):
//  - je vodcom stanice (obsadená stanica sa pripojí k jeho ríši – vodca je vždy jeden),
//  - na stanici dokončil aspoň N prieskumov (pozná ju),
//  - pokladnica jeho hlavnej stanice zaplatí výpravu osadníkov,
//  - hlavná stanica má dosť ľudí a časť z nich sa presťahuje.
// Obsadená stanica dostane vlastnú správu (hodnoty, zásoby, zákony) a vedie ju vodca ríše, kým nevymenuje správcu.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const sprava = require('./sprava');

const st = id => data.stanicePodlaId[id];
const obsadena = stanica => db.prepare('SELECT * FROM stanice_obsadenie WHERE stanica = ?').get(stanica);
const prieskumov = (hracId, stanica) => db.prepare("SELECT COUNT(*) n FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stanica = ? AND stav = 'hotova'").get(hracId, stanica).n;

// Hlavná stanica hráča: vedie svoju stanicu (alebo celú ríšu). Správca členskej stanice ríšu nevedie.
function hlavnaHraca(p) {
  if (!p.obcan || !sprava.konfig(p.obcan) || sprava.vodcaStanice(p.obcan) !== sprava.ktoHrac(p.hrac_id)) return null;
  return require('./rise').clenstvo(p.obcan) ? null : p.obcan;
}

function podmienky(p, stanica) {
  const s = st(stanica), O = s.obsadenie, hlavna = hlavnaHraca(p);
  const h = hlavna ? sprava.nacitajRiadok(hlavna) : null;
  return [
    { text: 'Vedieš stanicu (obsadená stanica sa pripojí k tvojej ríši)', splnene: !!hlavna },
    { text: `Dokončené prieskumy tu: ${prieskumov(p.hrac_id, stanica)} / ${O.prieskumov}`, splnene: prieskumov(p.hrac_id, stanica) >= O.prieskumov },
    { text: `Pokladnica hlavnej stanice: ${O.cena} 💰${h ? ` (je ${h.rozpocet})` : ''}`, splnene: !!h && h.rozpocet >= O.cena },
    { text: `Hlavná stanica má aspoň ${O.minObyvatelov} obyvateľov, ${O.osadnici} sa presťahuje${h ? ` (má ${h.obyvatelia})` : ''}`, splnene: !!h && h.obyvatelia >= O.minObyvatelov },
    { text: 'Si na stanici', splnene: p.stanica === stanica },
  ];
}

function obsad(p) {
  const stanica = p.stanica, s = st(stanica);
  if (!s?.kostra) return { chyba: 'Túto stanicu už niekto vedie (obsadiť sa dá len opustená stanica).' };
  if (obsadena(stanica)) return { chyba: 'Stanica je už obsadená.' };
  const chyba = podmienky(p, stanica).find(x => !x.splnene);
  if (chyba) return { chyba: `Ešte nie: ${chyba.text}.` };
  const hlavna = hlavnaHraca(p), O = s.obsadenie;
  return db.transakcia(() => {
    // Platba a osadníci z hlavnej stanice (podmienené zmeny – nedá sa zaplatiť dvakrát).
    if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ?, obyvatelia = obyvatelia - ? WHERE stanica = ? AND rozpocet >= ? AND obyvatelia >= ?')
      .run(O.cena, O.osadnici, hlavna, O.cena, O.minObyvatelov).changes) return { chyba: 'Hlavná stanica na to nemá.' };
    if (!db.prepare('INSERT OR IGNORE INTO stanice_obsadenie VALUES (?, ?, ?, ?)').run(stanica, p.hrac_id, hlavna, cas.teraz()).changes) return { chyba: 'Stanica je už obsadená.' };
    sprava.aktualizuj(stanica);   // založí správu z šablóny
    db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, sprava.ktoHrac(p.hrac_id), cas.teraz());
    sprava.nastavVodcu(stanica, sprava.ktoHrac(p.hrac_id));
    require('./rise').pripoj(hlavna, stanica, 'osidlenie');
    sprava.historia(hlavna, 'rise', sprava.ktoHrac(p.hrac_id), `${p.meno} vyslal ${O.osadnici} osadníkov a obsadil stanicu ${s.nazov}.`);
    require('./postava').zapisDennik(p.hrac_id, `Obsadil si stanicu ${s.nazov}. Patrí k tvojej ríši.`);
    return { ok: true, sprava: `Stanica ${s.nazov} je tvoja. ${O.osadnici} osadníkov tu začína nový život.` };
  });
}

function prehlad(p, stanica) {
  const s = st(stanica), o = obsadena(stanica);
  return {
    divoka: true, stanica, nazov: s.nazov, linka: s.linka, popis: s.popis,
    obsadena: o ? { hlavna: st(o.hlavna)?.nazov, cas: o.cas } : null,
    podmienky: o ? [] : podmienky(p, stanica),
    obsadenie: s.obsadenie,
  };
}

module.exports = { obsad, podmienky, prehlad, obsadena, prieskumov };
