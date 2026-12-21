// Obsadenie neobsadenej stanice (stanice-kostry z data/stanice/kostry.json) a verbovanie osadníkov.
//
// Každá stanica metra je v hre. Kým ju autor nedokončí, je to „opustená“ stanica: dá sa preskúmať a obsadiť.
// Dve cesty (podmienky v data/stanice/sablona.json → obsadenie, každá kostra ich môže prepísať):
//  1) VODCA STANICE: zaplatí pokladnica hlavnej stanice, osadníci prídu z jej obyvateľov (alebo jeho vlastní
//     naverbovaní osadníci). Stanica sa pripojí k jeho ríši a prevezme jej zákony – hlavná stanica ju riadi ako svoju.
//  2) BEŽNÝ HRÁČ: zaplatí zo svojich nábojov a privedie vlastných naverbovaných osadníkov. Stanica je jeho nová
//     samostatná stanica a on jej vodca (stáva sa jej občanom). Takto sa aj obyčajný hráč dostane k vlastnej stanici.
// Osadníkov hráč verbuje na obývaných staniciach (verbuj): stojí to náboje, ľudia odídu z tej stanice
// (na nespokojnej stanici sa verbuje ľahšie) a kto čaká priveľmi dlho, začne odchádzať.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const sprava = require('./sprava');

const st = id => data.stanicePodlaId[id];
const V = () => data.sablonaStanice.verbovanie;
const DEN = () => cas.minut(24 * 60);
const obsadena = stanica => db.prepare('SELECT * FROM stanice_obsadenie WHERE stanica = ?').get(stanica);
const prieskumov = (hracId, stanica) => db.prepare("SELECT COUNT(*) n FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stanica = ? AND stav = 'hotova'").get(hracId, stanica).n;

// Hlavná stanica hráča: vedie svoju stanicu (alebo celú ríšu). Správca členskej stanice ríšu nevedie.
function hlavnaHraca(p) {
  if (!p.obcan || !sprava.konfig(p.obcan) || sprava.vodcaStanice(p.obcan) !== sprava.ktoHrac(p.hrac_id)) return null;
  return require('./rise').clenstvo(p.obcan) ? null : p.obcan;
}

// ---------- Osadníci ----------
// Koľko osadníkov hráč má. Po dniCakania z nich každý deň časť odíde (nečakajú večne).
function osadnici(hracId) {
  const r = db.prepare('SELECT * FROM hrac_osadnici WHERE hrac_id = ?').get(hracId);
  if (!r || !r.pocet) return 0;
  const t = cas.teraz(), dni = Math.floor((t - Math.max(r.cas, r.od + V().dniCakania * DEN())) / DEN());
  if (dni > 0 && t > r.od + V().dniCakania * DEN()) {
    let n = r.pocet;
    for (let i = 0; i < dni; i++) n = Math.floor(n * (1 - V().odchodZaDen / 100));
    db.prepare('UPDATE hrac_osadnici SET pocet = ?, cas = ? WHERE hrac_id = ?').run(n, Math.max(r.cas, r.od + V().dniCakania * DEN()) + dni * DEN(), hracId);
    if (n < r.pocet) {
      require('./postava').zapisDennik(hracId, `Osadníci strácajú trpezlivosť: ${r.pocet - n} z nich sa vrátilo domov.`);
      require('./obyvatelia').vratOsadnikov(hracId, n);   // aj pomenovaní ľudia z kartotéky sa vracajú domov
    }
    return n;
  }
  return r.pocet;
}
const dnesNaverbovane = (hracId, stanica) => {
  const den = Math.floor(cas.teraz() / DEN());
  return db.prepare('SELECT cas FROM udrzba WHERE kluc = ?').get(`verbovanie:${hracId}:${stanica}:${den}`)?.cas || 0;
};
function cenaOsadnika(stanica) {
  const s = sprava.nacitajRiadok(stanica);
  const povolenky = sprava.zakonyStanice(stanica).pohyb === 'povolenky' ? V().povolenky : 0;
  return Math.max(1, Math.round(V().cena * (1 + (s.hodnoty.spokojnost - 50) * V().zaSpokojnost) + povolenky));
}
function volnychNaVerbovanie(p, stanica) {
  const s = sprava.nacitajRiadok(stanica), k = sprava.konfig(stanica);
  const nadMinimum = Math.max(0, s.obyvatelia - Math.ceil(k.obyvatelia * V().minPodiel));
  return Math.max(0, Math.min(nadMinimum, V().maxZaDen - dnesNaverbovane(p.hrac_id, stanica), V().max - osadnici(p.hrac_id)));
}
function verbuj(p, n) {
  const stanica = p.stanica;
  if (!sprava.konfig(stanica)) return { chyba: 'Tu nie sú ľudia, ktorých by si mohol naverbovať.' };
  sprava.aktualizuj(stanica);
  n = Math.floor(Number(n));
  if (!(n > 0)) return { chyba: 'Koľko ľudí chceš naverbovať?' };
  const volni = volnychNaVerbovanie(p, stanica);
  if (n > volni) return { chyba: volni ? `Dnes tu presvedčíš najviac ${volni} ľudí.` : 'Dnes tu už nikto ďalší nechce odísť (alebo máš osadníkov dosť).' };
  const cena = cenaOsadnika(stanica) * n;
  return db.transakcia(() => {
    if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(cena, p.hrac_id, cena).changes) return { chyba: `Na ${n} osadníkov treba ${cena} 💰 (zásoby na cestu, sľuby, výbava).` };
    if (!db.prepare('UPDATE sprava_stanice SET obyvatelia = obyvatelia - ? WHERE stanica = ? AND obyvatelia >= ?').run(n, stanica, n).changes) return { chyba: 'Toľko ľudí tu nie je.' };
    const den = Math.floor(cas.teraz() / DEN()), t = cas.teraz();
    db.prepare('INSERT INTO udrzba VALUES (?, ?) ON CONFLICT (kluc) DO UPDATE SET cas = cas + excluded.cas').run(`verbovanie:${p.hrac_id}:${stanica}:${den}`, n);
    require('./obyvatelia').odvedOsadnikov(stanica, n, p.hrac_id, p.meno);   // skutoční ľudia z kartotéky odchádzajú s hráčom
    const mal = osadnici(p.hrac_id);
    db.prepare('INSERT INTO hrac_osadnici (hrac_id, pocet, od, cas) VALUES (?, ?, ?, ?) ON CONFLICT (hrac_id) DO UPDATE SET pocet = pocet + excluded.pocet, od = CASE WHEN pocet = 0 THEN excluded.od ELSE od END')
      .run(p.hrac_id, n, t, t);
    sprava.historia(stanica, 'obyvatelia', sprava.ktoHrac(p.hrac_id), `${p.meno} naverboval ${n} ľudí, aby s ním osídlili novú stanicu.`);
    return { ok: true, sprava: `Naverboval si ${n} osadníkov za ${cena} 💰. Spolu ich máš ${mal + n}. Nečakajú večne – po ${V().dniCakania} dňoch začnú odchádzať.` };
  });
}
function prepustOsadnikov(p) {
  db.transakcia(() => {
    db.prepare('UPDATE hrac_osadnici SET pocet = 0 WHERE hrac_id = ?').run(p.hrac_id);
    require('./obyvatelia').vratOsadnikov(p.hrac_id, 0);
  });
  return { ok: true, sprava: 'Osadníci sa rozišli domov.' };
}

// ---------- Podmienky a obsadenie ----------
function podmienky(p, stanica) {
  const s = st(stanica), O = s.obsadenie, hlavna = hlavnaHraca(p), moji = osadnici(p.hrac_id);
  const preskum = { text: `Dokončené prieskumy tu: ${prieskumov(p.hrac_id, stanica)} / ${O.prieskumov}`, splnene: prieskumov(p.hrac_id, stanica) >= O.prieskumov };
  const tu = { text: 'Si na stanici', splnene: p.stanica === stanica };
  if (hlavna) {
    const h = sprava.nacitajRiadok(hlavna);
    return { cesta: 'risa', hlavna: st(hlavna).nazov, zoznam: [
      { text: `Vedieš stanicu ${st(hlavna).nazov} – nová stanica sa pripojí k tvojej ríši a prevezme jej zákony`, splnene: true },
      preskum,
      { text: `Pokladnica hlavnej stanice: ${O.cena} 💰 (je ${h.rozpocet})`, splnene: h.rozpocet >= O.cena },
      { text: moji >= O.osadnici ? `Osadníci: tvoji naverbovaní (${moji} / ${O.osadnici})` : `Osadníci: ${O.osadnici} z hlavnej stanice (musí mať aspoň ${O.minObyvatelov}, má ${h.obyvatelia}) alebo tvoji naverbovaní (${moji})`,
        splnene: moji >= O.osadnici || h.obyvatelia >= O.minObyvatelov },
      tu,
    ] };
  }
  return { cesta: 'samostatne', zoznam: [
    preskum,
    { text: `Naverbovaní osadníci: ${moji} / ${O.osadnici} (verbuj na obývaných staniciach)`, splnene: moji >= O.osadnici },
    { text: `Tvoje náboje: ${O.cenaSamostatne} 💰 (máš ${p.naboje})`, splnene: p.naboje >= O.cenaSamostatne },
    tu,
  ] };
}

// Založí na opustenej stanici osadu: správa zo šablóny, ľudia, vodca, pripojenie k ríši (ak je hlavná stanica).
// Spoločné pre hráča aj pre frakciu, ktorá sa rozrastá (jeden systém pre hráčov aj NPC).
//   vodca = 'hrac:ID' alebo 'npc:ID'; zHlavnej = osadníci (pomenovaní ľudia) prídu z hlavnej stanice, inak hráčovi osadníci
function zalozOsadu({ stanica, hlavna = null, vodca, pocet, hracId = null, zHlavnej = false }) {
  if (!db.prepare('INSERT OR IGNORE INTO stanice_obsadenie VALUES (?, ?, ?, ?)').run(stanica, hracId, hlavna || stanica, cas.teraz()).changes) return false;
  sprava.aktualizuj(stanica);   // založí správu zo šablóny
  db.prepare('UPDATE sprava_stanice SET obyvatelia = ? WHERE stanica = ?').run(pocet, stanica);
  const O2 = require('./obyvatelia');
  if (zHlavnej) O2.presunLudi(hlavna, stanica, pocet); else if (hracId) O2.usad(hracId, stanica);
  O2.zosynchronizuj(stanica, true);
  db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, vodca, cas.teraz());
  sprava.nastavVodcu(stanica, vodca);
  if (hlavna) require('./rise').pripoj(hlavna, stanica, 'osidlenie');
  return true;
}

function obsad(p) {
  const stanica = p.stanica, s = st(stanica);
  if (!s?.kostra) return { chyba: 'Túto stanicu už niekto vedie (obsadiť sa dá len opustená stanica).' };
  if (obsadena(stanica)) return { chyba: 'Stanica je už obsadená.' };
  const pod = podmienky(p, stanica);
  const chyba = pod.zoznam.find(x => !x.splnene);
  if (chyba) return { chyba: `Ešte nie: ${chyba.text}.` };
  const O = s.obsadenie, hlavna = hlavnaHraca(p), moji = osadnici(p.hrac_id);
  return db.transakcia(() => {
    let pocet;
    if (hlavna) {
      // Ríša: platí pokladnica hlavnej stanice; osadníci vlastní alebo z hlavnej stanice.
      if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ? WHERE stanica = ? AND rozpocet >= ?').run(O.cena, hlavna, O.cena).changes) return { chyba: 'Pokladnica na to nemá.' };
      if (moji >= O.osadnici) { pocet = moji; db.prepare('UPDATE hrac_osadnici SET pocet = 0 WHERE hrac_id = ?').run(p.hrac_id); }
      else {
        if (!db.prepare('UPDATE sprava_stanice SET obyvatelia = obyvatelia - ? WHERE stanica = ? AND obyvatelia >= ?').run(O.osadnici, hlavna, O.minObyvatelov).changes) return { chyba: 'Hlavná stanica nemá dosť ľudí.' };
        pocet = O.osadnici;
      }
    } else {
      // Bežný hráč: platí sám a vedie vlastných osadníkov.
      if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(O.cenaSamostatne, p.hrac_id, O.cenaSamostatne).changes) return { chyba: 'Nemáš dosť nábojov.' };
      pocet = moji;
      db.prepare('UPDATE hrac_osadnici SET pocet = 0 WHERE hrac_id = ?').run(p.hrac_id);
    }
    if (!zalozOsadu({ stanica, hlavna, vodca: sprava.ktoHrac(p.hrac_id), pocet, hracId: p.hrac_id, zHlavnej: !!hlavna && moji < O.osadnici })) return { chyba: 'Stanica je už obsadená.' };
    if (!hlavna) {
      // Nová samostatná stanica: hráč sa stáva jej občanom (inde stráca funkcie).
      if (p.obcan && p.obcan !== stanica && sprava.konfig(p.obcan)) sprava.opustiFunkcie(p.obcan, p);
      db.prepare('UPDATE postavy SET obcan = ?, obcan_cas = ? WHERE hrac_id = ?').run(stanica, cas.teraz(), p.hrac_id);
    }
    sprava.historia(stanica, 'zalozenie', sprava.ktoHrac(p.hrac_id), `${p.meno} priviedol ${pocet} osadníkov a založil tu novú komunitu.`);
    require('./postava').zapisDennik(p.hrac_id, hlavna ? `Obsadil si stanicu ${s.nazov}. Patrí k tvojej ríši a platia v nej tvoje zákony.` : `Založil si vlastnú stanicu ${s.nazov}. Si jej vodca.`);
    return { ok: true, sprava: hlavna ? `Stanica ${s.nazov} je súčasťou tvojej ríše. ${pocet} osadníkov tu začína nový život.` : `Stanica ${s.nazov} je tvoja! ${pocet} osadníkov ti verí – si ich vodca.` };
  });
}

// Pre záložku Správa na opustenej stanici a pre verbovanie na obývanej.
function prehlad(p, stanica) {
  const s = st(stanica), o = obsadena(stanica), pod = o ? null : podmienky(p, stanica);
  return {
    divoka: true, stanica, nazov: s.nazov, linka: s.linka, popis: s.popis,
    obsadena: o ? { hlavna: st(o.hlavna)?.nazov, cas: o.cas } : null,
    cesta: pod?.cesta || null, hlavna: pod?.hlavna || null, podmienky: pod?.zoznam || [],
    obsadenie: s.obsadenie, osadnici: osadnici(p.hrac_id),
  };
}
function verbovaniePrehlad(p) {
  if (!sprava.konfig(p.stanica)) return { mozne: false, osadnici: osadnici(p.hrac_id), max: V().max };
  sprava.aktualizuj(p.stanica);
  return { mozne: true, osadnici: osadnici(p.hrac_id), cena: cenaOsadnika(p.stanica), volni: volnychNaVerbovanie(p, p.stanica), max: V().max, dniCakania: V().dniCakania };
}

module.exports = { zalozOsadu, obsad, podmienky, prehlad, obsadena, prieskumov, verbuj, osadnici, prepustOsadnikov, verbovaniePrehlad, cenaOsadnika };
