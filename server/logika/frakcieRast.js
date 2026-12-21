// Rast frakcií: každá veľká frakcia začína jednou hlavnou stanicou a rozrastá sa sama – podľa svojej povahy
// (data/frakcie.json → rast). Používa tie isté mechanizmy ako hráč: osídlenie opustenej stanice, ponuka pripojenia,
// prevzatie stanice v núdzi, ohlásený útok (jeden systém pre hráčov aj NPC).
//
//   osidlovanie – obsadí susednú opustenú stanicu (pokladnica + ľudia z hlavnej stanice)
//   diplomacia  – ponúkne susednej nezávislej stanici pripojenie (prijme, ak má dosť vysokú ochotu)
//   natlak      – propaganda znižuje dôveru suseda; keď je v núdzi, prevezme ho bez boja
//   utok        – ohlási útok na suseda, ak má dobrú šancu vyhrať (cieľ má lehotu na obranu)
//
// Frakcia rastie len vtedy, keď jej hlavnú stanicu vedie NPC. Ak ju vedie hráč, rozhoduje on (Správa → Ríša).
// Frakcia vlastní hlavnú stanicu a všetky stanice ríše tejto hlavnej stanice.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const sprava = require('./sprava');
require('./rekruti');   // založí tabuľku udrzba

const R = () => data.frakcieSubor.rastPravidla;
const rise = () => require('./rise');
const nazov = id => data.stanicePodlaId[id]?.nazov || id;

// Frakcia, ktorej patrí stanica (cez hlavnú stanicu jej ríše), alebo null.
function frakciaStanice(stanica) {
  const h = rise().hlavnaPre(stanica) || stanica;
  return data.frakcie.find(f => f.hlavnaStanica === h) || null;
}
function uzemie(f) {
  if (!f.hlavnaStanica) return [];
  return rise().staniceRise(f.hlavnaStanica);
}
const susedia = stanice => [...new Set(data.spojenia.flatMap(s => (stanice.includes(s.z) ? [s.do] : stanice.includes(s.do) ? [s.z] : [])))].filter(x => !stanice.includes(x));
const jeHlavnaFrakcie = stanica => data.frakcie.some(f => f.hlavnaStanica === stanica);
const vodcaJeNpc = stanica => (sprava.vodcaStanice(stanica) || '').startsWith('npc:');

// Jeden krok rastu frakcie za herný deň. Vráti, čo urobila (alebo null).
function krok(f) {
  const h = f.hlavnaStanica;
  if (!h || !f.rast || !sprava.konfig(h)) return null;
  const den = cas.hodiny().den;
  if (!db.prepare('INSERT OR IGNORE INTO udrzba VALUES (?, ?)').run(`rast:${f.id}:${den}`, cas.teraz()).changes) return null;   // raz za herný deň
  if (!vodcaJeNpc(h)) return null;   // frakciu vedie hráč – rozhoduje on
  if (!kocky.sanca(R().sancaZaDen)) return null;
  sprava.aktualizuj(h);
  const moje = uzemie(f);
  if (moje.length >= R().maxStanic) return null;
  const st = sprava.nacitajRiadok(h), okolie = susedia(moje), vodca = sprava.vodcaStanice(h);
  const O = data.sablonaStanice.obsadenie, U = data.sprava.rise.utok;
  const nezavisla = s => sprava.konfig(s) && !rise().hlavnaPre(s) && !jeHlavnaFrakcie(s);

  for (const sposob of f.rast.sposoby) {
    if (sposob === 'osidlovanie') {
      const ciel = okolie.find(s => data.stanicePodlaId[s].kostra && !sprava.konfig(s));
      if (!ciel || st.rozpocet < O.cena + R().rezervaPokladnice || st.obyvatelia < R().minObyvatelovHlavnej) continue;
      db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ?, obyvatelia = obyvatelia - ? WHERE stanica = ?').run(O.cena, O.osadnici, h);
      require('./obsadenie').zalozOsadu({ stanica: ciel, hlavna: h, vodca, pocet: O.osadnici, zHlavnej: true });
      sprava.historia(ciel, 'zalozenie', vodca, `${f.nazov} osídlil stanicu ${nazov(ciel)}. ${O.osadnici} ľudí z ${nazov(h)} tu začína nový život.`);
      return { sposob, ciel };
    }
    if (sposob === 'diplomacia') {
      const ciel = okolie.find(s => nezavisla(s) && vodcaJeNpc(s) && rise().ochota(h, s) >= data.sprava.rise.pripojenie.prah);
      if (ciel && rise().pripojenieNpc(h, ciel, vodca).ok) return { sposob, ciel };
      continue;
    }
    if (sposob === 'natlak') {
      const ciele = okolie.filter(s => nezavisla(s) && (vodcaJeNpc(s) || R().natlakNaHracov));
      const prevziat = ciele.find(s => rise().mozePrevziat(h, s).mozne);
      if (prevziat) {
        rise().pripoj(h, prevziat, 'prevzatie');
        return { sposob, ciel: prevziat };
      }
      const ciel = ciele[0];
      if (!ciel) continue;
      const c = sprava.nacitajRiadok(ciel);
      c.hodnoty.dovera = Math.max(0, c.hodnoty.dovera + R().natlakDovera);
      sprava.uloz(c);
      return { sposob, ciel, propaganda: true };
    }
    if (sposob === 'utok') {
      if (st.rozpocet < U.cena + R().rezervaPokladnice) continue;
      const ciel = okolie.find(s => sprava.konfig(s) && !jeHlavnaFrakcie(s) && frakciaStanice(s)?.id !== f.id
        && (vodcaJeNpc(s) || R().utokNaHracov)
        && !sprava.dohodyMedzi(h, s).some(d => ['neutocenie', 'aliancia'].includes(d.typ))
        && !db.prepare("SELECT 1 FROM rise_utoky WHERE utocnik = ? AND ciel = ? AND (stav = 'ohlaseny' OR cas > ?)").get(h, s, cas.teraz() - U.cooldownHodin * cas.minut(60))
        && rise().silaRise(h) - rise().obranaCiela(s) >= R().utokMinPrevaha);
      if (ciel && rise().ohlasUtokZa(h, ciel, vodca)) return { sposob, ciel };
      continue;
    }
  }
  return null;
}

// Hodinová údržba: každá frakcia urobí svoj krok.
function spusti() {
  const vysledky = [];
  for (const f of data.frakcie.filter(x => x.hlavnaStanica)) {
    const r = db.transakcia(() => krok(f));
    if (r) vysledky.push({ frakcia: f.id, ...r });
  }
  return vysledky;
}

module.exports = { frakciaStanice, uzemie, susedia, krok, spusti };
