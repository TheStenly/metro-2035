// Inventár (GAME_DESIGN §9, looting §12). Batoh (nosí so sebou: limit nosnosti v kg a objemu v litroch),
// sklad (veci ležia na konkrétnej stanici – predmety.stanica; vidno a použiť sa dá len sklad stanice, kde hráč
// práve je, a zmestí sa toľko kg, koľko dávajú jeho skrýše tam – server/logika/skryse.js) a nasadená výbava (sloty).
// Stohovateľné veci majú jeden riadok s počtom pre každý stav (jedlo "dobré" a "poškodené" sú dva riadky),
// ostatné majú každý kus zvlášť s kvalitou a životnosťou (z nej sa počíta stav).
// Všetky presuny sú v transakcii, predmet nemôže byť na dvoch miestach naraz.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const loot = require('./loot');

const def = id => data.predmetyPodlaId[id];
// Sklad, ku ktorému má hráč práve prístup: stanica, kde je (nie v tuneli), a skrýša tam nie je zamknutá (nezaplatený nájom).
function skladTu(hracId) {
  const S = require('./skryse'), st = S.tuStanica(hracId);
  return st && !S.zamknute(hracId, st) ? st : null;
}
// Predmety hráča pri ňom: batoh, výbava a sklad stanice, kde je (skrýša v úkryte je v tuneli – rieši ju ukryt.js,
// sklady na iných staniciach sú ďaleko).
const TU = "miesto != 'ukryt' AND (miesto != 'sklad' OR stanica IS ?)";
const riadky = hracId => db.prepare(`SELECT * FROM predmety WHERE hrac_id = ? AND ${TU} ORDER BY id`).all(hracId, skladTu(hracId) ?? '-');
const kusDb = (hracId, id) => db.prepare(`SELECT * FROM predmety WHERE hrac_id = ? AND id = ? AND ${TU}`).get(hracId, Number(id), skladTu(hracId) ?? '-');

// Bez batohu sa zmestí len to, čo máš vo vreckách (litre).
const OBJEM_VRECIEK = 8;

// Náhodná kvalita spracovania pre korisť (váhy z pravidla/kvalita.json).
function nahodnaKvalita() {
  const spolu = data.kvality.reduce((s, k) => s + k.sanca, 0);
  let r = kocky.medzi([1, spolu]);
  for (const k of data.kvality) if ((r -= k.sanca) <= 0) return k.id;
  return 'bezne';
}

// Pridá predmet. moznosti: { stav, zivotnost, nalez, stanica } (inak dobrý stav a plná životnosť).
// Stohovateľné sa pripočítajú k riadku s rovnakým miestom, stanicou a stavom.
// Do skladu: na stanicu moznosti.stanica (napr. výroba rekrutov doma), inak na stanicu, kde hráč je –
// ak tam skrýšu nemá (alebo je v tuneli), ide to do batohu. Vráti miesto, kam to išlo.
function pridaj(hracId, id, n = 1, miesto = 'batoh', kvalita = null, moznosti = {}) {
  let stanica = null;
  if (miesto === 'sklad') {
    stanica = moznosti.stanica || skladTu(hracId);
    if (!moznosti.stanica && (!stanica || require('./skryse').kapacita(hracId, stanica).kg <= 0)) { miesto = 'batoh'; stanica = null; }
  }
  // Prvý artefakt daného druhu v rukách = objavený v Atlase Zóny.
  if (def(id)?.kategoria === 'artefakty') db.prepare('INSERT OR IGNORE INTO artefakty_objavene VALUES (?, ?, ?)').run(hracId, id, Date.now());
  const d = def(id);
  if (!d || n <= 0) return miesto;
  const nalez = moznosti.nalez ? JSON.stringify(moznosti.nalez) : null;
  if (d.stack) {
    const stav = loot.maStav(d) ? (moznosti.stav || 'dobry') : null;
    const r = db.prepare('SELECT id FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ? AND stav IS ? AND stanica IS ?').get(hracId, id, miesto, stav, stanica);
    if (r) db.prepare('UPDATE predmety SET mnozstvo = mnozstvo + ? WHERE id = ?').run(n, r.id);
    else db.prepare('INSERT INTO predmety (hrac_id, definicia, miesto, mnozstvo, stav, stanica) VALUES (?, ?, ?, ?, ?, ?)').run(hracId, id, miesto, n, stav, stanica);
    return miesto;
  }
  for (let i = 0; i < n; i++) {
    db.prepare('INSERT INTO predmety (hrac_id, definicia, miesto, kvalita, zivotnost, nalez, stanica) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(hracId, id, miesto, kvalita || 'bezne', moznosti.zivotnost ?? d.zivotnost, nalez, stanica);
  }
  return miesto;
}

// Odoberie n kusov stohovateľného predmetu z miesta (zo všetkých stavov, najhorší stav ide prvý –
// na výrobu a do zbrane sa minie to horšie). Vráti false a nič nezmení, ak ich je málo.
function odoberStack(hracId, id, n, miesto = 'batoh') {
  const rr = db.prepare('SELECT * FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ? AND (miesto != \'sklad\' OR stanica IS ?)').all(hracId, id, miesto, skladTu(hracId) ?? '-');
  if (rr.reduce((s, r) => s + r.mnozstvo, 0) < n) return false;
  const poradie = r => -(data.stavy.stavy.findIndex(s => s.id === r.stav));
  rr.sort((a, b) => poradie(a) - poradie(b));
  for (const r of rr) {
    if (n <= 0) break;
    const k = Math.min(n, r.mnozstvo);
    odoberRiadok(r, k);
    n -= k;
  }
  return true;
}
// Odoberie k kusov z konkrétneho riadku.
function odoberRiadok(r, k) {
  if (r.mnozstvo <= k) db.prepare('DELETE FROM predmety WHERE id = ?').run(r.id);
  else db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - ? WHERE id = ?').run(k, r.id);
}
const pocet = (hracId, id, miesto = 'batoh') =>
  db.prepare("SELECT COALESCE(SUM(mnozstvo), 0) AS n FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ? AND (miesto != 'sklad' OR stanica IS ?)").get(hracId, id, miesto, skladTu(hracId) ?? '-').n;
// Má hráč predmet pri sebe (batoh, výbava, sklad tejto stanice)? Na náradie pri výrobe.
const ma = (hracId, id) => !!db.prepare(`SELECT 1 FROM predmety WHERE hrac_id = ? AND definicia = ? AND ${TU} AND (zivotnost IS NULL OR zivotnost > 0)`).get(hracId, id, skladTu(hracId) ?? '-');

const vybava = hracId => Object.fromEntries(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'vybava'").all(hracId).map(r => [r.slot, r]));

const vahaRiadkov = rr => Math.round(rr.reduce((s, r) => s + (def(r.definicia)?.vaha || 0) * r.mnozstvo, 0) * 100) / 100;
const objemRiadkov = rr => Math.round(rr.reduce((s, r) => s + (def(r.definicia)?.objem || 0) * r.mnozstvo, 0) * 10) / 10;
// Váha, ktorú hráč nesie: batoh + nasadená výbava.
const nesena = hracId => vahaRiadkov(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto IN ('batoh', 'vybava')").all(hracId));
// Objem vecí v batohu (výbava sa nosí na sebe, nezaberá miesto v batohu).
const obsadene = hracId => objemRiadkov(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'batoh'").all(hracId));
// Kapacita batohu v litroch.
function kapacita(hracId) {
  const b = vybava(hracId).batoh;
  return OBJEM_VRECIEK + (b && (b.zivotnost === null || b.zivotnost > 0) ? def(b.definicia).kapacita || 0 : 0);
}

// Koľko kusov sa ešte zmestí do batohu. limity = nosnosť (číslo) alebo { nosnost, objem }.
function kolkoSaZmesti(hracId, limity, id, n) {
  const nosnost = typeof limity === 'number' ? limity : limity.nosnost;
  const objem = typeof limity === 'number' ? kapacita(hracId) : (limity.objem ?? kapacita(hracId));
  const d = def(id);
  let k = n;
  if (d?.vaha) k = Math.min(k, Math.floor((nosnost - nesena(hracId) + 1e-9) / d.vaha));
  if (d?.objem) k = Math.min(k, Math.floor((objem - obsadene(hracId) + 1e-9) / d.objem));
  return Math.max(0, k);
}

// Nasadí kus z batohu alebo skladu do jeho slotu. Čo v slote bolo, ide do batohu.
function nasad(hracId, predmetId) {
  const r = kusDb(hracId, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš.' };
  const d = def(r.definicia);
  if (!d.slot) return { chyba: 'Tento predmet sa nedá nasadiť.' };
  if (r.zivotnost !== null && r.zivotnost <= 0) return { chyba: 'Predmet je nefunkčný. Daj ho opraviť.' };
  // Artefakt ide do prvého voľného slotu na opasku (počet slotov dáva opasok a brnenie).
  let slot = d.slot;
  if (slot === 'artefakt') {
    const A = require('./artefakty'), v = vybava(hracId), n = A.slotyArtefaktov(hracId, v);
    if (!n) return { chyba: 'Nemáš kam artefakt zavesiť. Sloty na artefakty dáva opasok (a niektoré brnenia).' };
    slot = data.SLOTY_ARTEFAKTOV.slice(0, n).find(s => !v[s]);
    if (!slot) return { chyba: `Všetky sloty na opasku sú plné (${n}). Najprv nejaký artefakt zlož.` };
  }
  return db.transakcia(() => {
    const stary = vybava(hracId)[slot];
    if (stary) db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL, stanica = NULL WHERE id = ?").run(stary.id);
    if (d.stack && r.mnozstvo > 1) {
      db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - 1 WHERE id = ?').run(r.id);
      db.prepare("INSERT INTO predmety (hrac_id, definicia, miesto, slot, mnozstvo, stav) VALUES (?, ?, 'vybava', ?, 1, ?)").run(hracId, r.definicia, slot, r.stav);
    } else db.prepare("UPDATE predmety SET miesto = 'vybava', slot = ?, stanica = NULL WHERE id = ?").run(slot, r.id);
    require('./artefakty').upratOpasok(hracId);   // menší opasok → artefakty navyše do batohu
    return { ok: true };
  });
}

function zloz(hracId, slot) {
  const r = vybava(hracId)[slot];
  if (!r) return { chyba: 'V tomto slote nič nemáš.' };
  db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE id = ?").run(r.id);
  require('./artefakty').upratOpasok(hracId);
  return { ok: true };
}

// Presun medzi batohom a skladom (n kusov pri stohovateľných).
function presun(hracId, predmetId, kam, n, limity) {
  const r = kusDb(hracId, predmetId);
  if (!r || r.miesto === 'vybava' || r.miesto === kam || !['batoh', 'sklad'].includes(kam)) return { chyba: 'Tento presun sa nedá.' };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || r.mnozstvo)));
  if (kam === 'batoh' && kolkoSaZmesti(hracId, limity, r.definicia, n) < n) return { chyba: 'Do batohu sa to nezmestí (váha alebo objem).' };
  const stanica = kam === 'sklad' ? skladTu(hracId) : null;
  if (kam === 'sklad') {
    // Do skladu len toľko kg, koľko dávajú skrýše na tejto stanici.
    const S = require('./skryse');
    if (!stanica) return { chyba: 'Sklad je na stanici – tu ho nemáš.' };
    const k = S.kapacita(hracId, stanica);
    if (k.kg <= 0) return { chyba: 'Na tejto stanici nemáš skrýšu. Prenajmi si bedňu v bare alebo skrinku v umyvárňach (na prázdnej stanici si postav bedňu).' };
    const vaha = (def(r.definicia).vaha || 0) * n, volne = Math.round((k.kg - S.uzite(hracId, stanica)) * 10) / 10;
    if (vaha > volne + 1e-9) return { chyba: `Do skrýše sa to nezmestí (voľné ${Math.max(0, volne)} kg z ${k.kg} kg).` };
  }
  return db.transakcia(() => {
    if (def(r.definicia).stack) { odoberRiadok(r, n); pridaj(hracId, r.definicia, n, kam, null, { stav: r.stav, ...(stanica ? { stanica } : {}) }); }
    else db.prepare('UPDATE predmety SET miesto = ?, stanica = ? WHERE id = ?').run(kam, stanica, r.id);
    return { ok: true };
  });
}

// Hodnoty predmetu (looting §6): obchodná, zberateľská, výrobná (cena surovín z recyklácie), strategická (0–5).
function hodnoty(d, stav) {
  const E = data.ekonomika;
  const nasobok = stav ? stav.cena : 1;
  const vyrobna = Object.entries(d.recyklacia || {}).reduce((s, [id, n]) => s + (def(id)?.cena || 0) * n, 0);
  return {
    obchodna: Math.max(1, Math.round(d.cena * nasobok)),
    zberatelska: d.zberatelska ? Math.round(d.zberatelska * nasobok) : 0,
    vyrobna: Math.round(vyrobna * (stav ? E.recyklacia[stav.id] : 1)),
    strategicka: E.strategickaPodkategorie[d.podkategoria] ?? E.strategicka[d.kategoria] ?? 1,
  };
}

// Popis jedného riadku pre prehliadač (karta predmetu s príbehom).
function opis(r) {
  const d = def(r.definicia), q = data.kvalityPodlaId[r.kvalita], st = loot.stavRiadku(r), rar = data.raritaPodlaId[d.rarita];
  return { id: r.id, definicia: r.definicia, nazov: d.nazov, ikona: d.ikona, popis: d.popis, pribeh: d.pribeh || null, vyrobca: d.vyrobca || null,
    kategoria: d.kategoria, podkategoria: d.podkategoria || null, povod: d.povod, slot: d.slot || null,
    rarita: { id: rar.id, nazov: rar.nazov, farba: rar.farba }, unikatny: !!d.unikatny,
    stav: st ? { id: st.id, nazov: st.nazov } : null, nalez: r.nalez ? JSON.parse(r.nalez) : null,
    miesto: r.miesto, vybavaSlot: r.slot, mnozstvo: r.mnozstvo, vaha: d.vaha, objem: d.objem || 0, stack: !!d.stack,
    kvalita: d.stack ? null : { id: q.id, nazov: q.nazov, farba: q.farba },
    zivotnost: r.zivotnost, maxZivotnost: d.zivotnost || null,
    zbran: d.typ ? { typ: d.typ, poskodenie: d.poskodenie, zasobnik: d.zasobnik || null, strelivo: d.strelivo ? def(d.strelivo).nazov : null, spolahlivost: d.spolahlivost ?? 100 } : null,
    obrana: d.obrana || 0, nosnost: d.nosnost || 0, kapacita: d.kapacita || 0, pouzitie: d.pouzitie || null,
    artefakt: d.kategoria === 'artefakty' ? { anomalia: data.anomaliePodlaId[d.anomalia].nazov, trieda: data.anomalie.triedy[d.rarita], efekty: require('./artefakty').popisEfektu(d.efekt) } : null,
    slotyArtefaktov: d.slotyArtefaktov || 0, detektor: d.slot === 'detektor' ? d.detektor : null, puzdro: d.puzdro || 0, tienenie: d.tienenie || 0,
    jedlo: d.jedlo || null, liek: d.liek || null, plan: d.plan ? def(d.plan)?.nazov : null,
    recyklacia: Object.keys(d.recyklacia || {}).length ? Object.entries(d.recyklacia).map(([id, n]) => ({ nazov: def(id).nazov, n })) : null,
    hodnoty: hodnoty(d, st) };
}

// Prehľad pre prehliadač.
function prehlad(hracId) {
  const vsetko = riadky(hracId).map(opis);
  return {
    vybava: Object.fromEntries(vsetko.filter(x => x.miesto === 'vybava').map(x => [x.vybavaSlot, x])),
    batoh: vsetko.filter(x => x.miesto === 'batoh'),
    sklad: vsetko.filter(x => x.miesto === 'sklad'),
    skrysa: require('./skryse').prehladSkladu(hracId),   // kde je sklad, koľko kg, kde inde mám veci
    nesene: nesena(hracId),
    objem: obsadene(hracId),
    kapacita: kapacita(hracId),
    filtre: {
      kategorie: data.KATEGORIE,
      rarity: data.rarity.map(r => ({ id: r.id, nazov: r.nazov, farba: r.farba })),
      stavy: data.stavy.stavy.map(s => ({ id: s.id, nazov: s.nazov })),
    },
  };
}

module.exports = { skladTu, def, pridaj, odoberStack, odoberRiadok, pocet, ma, vybava, nesena, obsadene, kapacita, kolkoSaZmesti,
  nasad, zloz, presun, prehlad, opis, hodnoty, nahodnaKvalita, kusDb, riadky };
