// Obchod, ošetrovňa a opravy na stanici (GAME_DESIGN §13). Platí sa armádnymi nábojmi.
// Cena = základ × kvalita × prirážka obchodníka × bonusy povolania. Výkup = základ × kvalita × výkupná cena × stav predmetu.

const db = require('../db');
const data = require('../data');
const inventar = require('./inventar');
const postava = require('./postava');

const stanica = p => data.stanicePodlaId[p.stanica];
const zaokruhli = n => Math.max(1, Math.round(n));

function cenaNakup(p, id) {
  const o = stanica(p).obchodnik, b = postava.bonusy(p);
  return zaokruhli(inventar.def(id).cena * o.prirazka * (1 - (b.cenaNakup || 0) / 100));
}
function cenaVykup(p, r) {
  const d = inventar.def(r.definicia), o = stanica(p).obchodnik, b = postava.bonusy(p);
  const q = data.kvalityPodlaId[r.kvalita]?.nasobokCeny || 1;
  const stav = d.stack || !d.zivotnost ? 1 : Math.max(0.1, r.zivotnost / d.zivotnost);
  return Math.max(1, Math.floor(d.cena * q * o.vykupnaCena * stav * (1 + (b.cenaPredaj || 0) / 100)));
}
function cenaOpravy(p, r) {
  const d = inventar.def(r.definicia), o = stanica(p).obchodnik, b = postava.bonusy(p);
  const chyba = 1 - r.zivotnost / d.zivotnost;
  if (chyba <= 0) return 0;
  const q = data.kvalityPodlaId[r.kvalita]?.nasobokCeny || 1;
  return zaokruhli(d.cena * q * chyba * 0.5 * (o.opravaNasobok || 1) * Math.max(0.1, 1 - (b.oprava || 0) / 100));
}
const vykupuje = (p, id) => stanica(p).obchodnik.vykupuje.includes(inventar.def(id).kategoria);

function kup(p, id, n = 1) {
  const o = stanica(p).obchodnik;
  if (!o.ponuka.includes(id)) return { chyba: 'Toto obchodník nepredáva.' };
  n = Math.max(1, Math.min(99, Math.floor(Number(n) || 1)));
  const spolu = cenaNakup(p, id) * n;
  if (p.naboje < spolu) return { chyba: `Nemáš dosť nábojov (treba ${spolu}).` };
  return db.transakcia(() => {
    const zmen = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(spolu, p.hrac_id, spolu);
    if (!zmen.changes) return { chyba: 'Nemáš dosť nábojov.' };
    // Do batohu, ak sa zmestí, inak do skladu na stanici.
    const zmesti = inventar.kolkoSaZmesti(p.hrac_id, postava.statistiky(p).nosnost, id, n);
    inventar.pridaj(p.hrac_id, id, zmesti, 'batoh');
    inventar.pridaj(p.hrac_id, id, n - zmesti, 'sklad');
    return { ok: true, cena: spolu, doSkladu: n - zmesti };
  });
}

function predaj(p, predmetId, n = 1) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  if (!vykupuje(p, r.definicia)) return { chyba: 'Toto obchodník nekupuje.' };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || 1)));
  const spolu = cenaVykup(p, r) * n;
  return db.transakcia(() => {
    if (inventar.def(r.definicia).stack) { if (!inventar.odoberStack(p.hrac_id, r.definicia, n, r.miesto)) return { chyba: 'Nemáš toľko kusov.' }; }
    else db.prepare('DELETE FROM predmety WHERE id = ? AND hrac_id = ?').run(r.id, p.hrac_id);
    db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(spolu, p.hrac_id);
    postava.trenujSkill(p.hrac_id, 'obchod', spolu >= 20);
    if (spolu >= 10) postava.pridajXp(p.hrac_id, Math.floor(spolu / 10));   // XP aj za obchod (nielen za boj)
    return { ok: true, cena: spolu };
  });
}

function oprav(p, predmetId) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.zivotnost === null) return { chyba: 'Tento predmet sa neopravuje.' };
  const cena = cenaOpravy(p, r);
  if (!cena) return { chyba: 'Predmet je v poriadku.' };
  if (p.naboje < cena) return { chyba: `Oprava stojí ${cena} nábojov.` };
  return db.transakcia(() => {
    db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ?').run(cena, p.hrac_id);
    db.prepare('UPDATE predmety SET zivotnost = ? WHERE id = ?').run(inventar.def(r.definicia).zivotnost, r.id);
    postava.pridajXp(p.hrac_id, 2);
    return { ok: true, cena };
  });
}

// Ošetrovňa: doplní životy za náboje a zruší zranenie.
function liecenie(p) {
  const st = postava.statistiky(p), l = stanica(p).lekar;
  const chyba = st.maxZivoty - p.zivoty;
  if (chyba <= 0 && !st.zraneny) return { chyba: 'Si zdravý.' };
  const cena = Math.max(1, chyba * l.cenaZaZivot) + (st.zraneny ? 10 : 0);
  if (p.naboje < cena) return { chyba: `Ošetrenie stojí ${cena} nábojov.` };
  db.prepare('UPDATE postavy SET naboje = naboje - ?, zivoty = ?, zraneny_do = 0, krvacanie = 0 WHERE hrac_id = ?').run(cena, st.maxZivoty, p.hrac_id);
  return { ok: true, cena };
}

function prehlad(p) {
  const s = stanica(p), st = postava.statistiky(p);
  const moje = inventar.riadky(p.hrac_id).filter(r => r.miesto !== 'vybava');
  return {
    obchodnik: { meno: s.obchodnik.meno, popis: s.obchodnik.popis },
    ponuka: s.obchodnik.ponuka.map(id => ({ ...inventar.def(id), cena: cenaNakup(p, id) })),
    vykup: moje.filter(r => vykupuje(p, r.definicia)).map(r => ({ id: r.id, cena: cenaVykup(p, r) })),
    opravy: inventar.riadky(p.hrac_id).filter(r => r.zivotnost !== null && cenaOpravy(p, r) > 0).map(r => ({ id: r.id, cena: cenaOpravy(p, r) })),
    lekar: { meno: s.lekar.meno, cena: Math.max(0, st.maxZivoty - p.zivoty) * s.lekar.cenaZaZivot + (st.zraneny ? 10 : 0) },
  };
}

module.exports = { kup, predaj, oprav, liecenie, prehlad, cenaNakup, cenaVykup, cenaOpravy };
