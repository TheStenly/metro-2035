// Generátor koristi (looting systém). Všetko počíta server.
//
// Ako vyberá predmet pre lokalitu (napr. "lekaren"):
//   váha = rarita.vaha × lokalita.rarita[rarita] × lokalita.kategorie[kategória] × lokalita.povod[pôvod]
//          × 3, ak má predmet túto lokalitu v "lokality" (inak × 0.35)
// Predmety s "lenLokality" padajú iba vo svojich lokalitách. Nový predmet v data/predmety sa tak
// sám objaví na správnych miestach – netreba meniť kód ani tabuľky.
//
// Stav (zachovalosť) sa hádže podľa pôvodu: predvojnové veci sú staré a často poškodené.
// Unikáty majú limit kusov vo svete (tabuľka unikaty), vzácne nálezy idú do kroniky (tabuľka nalezy).

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');

const def = id => data.predmetyPodlaId[id];
const PORADIE_RARITY = data.rarity.map(r => r.id);
const indexRarity = id => PORADIE_RARITY.indexOf(id);

// ---------- Stav predmetu ----------
// Má predmet stav? Nestohovateľné so životnosťou áno (zo životnosti), zo stohovateľných jedlo a lieky (uložený).
const maStav = d => !!d && (!d.stack ? !!d.zivotnost : !!(d.jedlo || d.liek));

// Stav podľa % životnosti.
function stavZoZivotnosti(d, zivotnost) {
  if (zivotnost === null || zivotnost === undefined || !d.zivotnost) return null;
  const proc = (zivotnost / d.zivotnost) * 100;
  if (zivotnost <= 0) return data.stavPodlaId.nefunkcny;
  return data.stavy.stavy.find(s => s.id !== 'nefunkcny' && proc >= s.od) || data.stavPodlaId.kriticky;
}
// Stav riadku z databázy (alebo null, ak predmet stav nemá – suroviny, munícia, dokumenty).
function stavRiadku(r) {
  const d = def(r.definicia);
  if (!maStav(d)) return null;
  if (d.stack) return data.stavPodlaId[r.stav] || data.stavPodlaId.dobry;
  return stavZoZivotnosti(d, r.zivotnost);
}

function nahodnyStav(povod) {
  const rozd = data.stavy.rozdelenie[povod] || data.stavy.rozdelenie.povojnovy;
  return vyberVahou(Object.entries(rozd), ([, v]) => v)[0];
}
// Životnosť, ktorá zodpovedá stavu (náhodne v jeho rozmedzí).
function zivotnostPreStav(d, stavId) {
  if (stavId === 'nefunkcny') return 0;
  const zoradene = data.stavy.stavy.filter(s => s.id !== 'nefunkcny');
  const i = zoradene.findIndex(s => s.id === stavId);
  const od = zoradene[i].od, doProc = i === 0 ? 100 : zoradene[i - 1].od - 1;
  return Math.max(1, Math.round(d.zivotnost * kocky.medzi([od, Math.max(od, doProc)]) / 100));
}

function vyberVahou(zoznam, vaha) {
  const spolu = zoznam.reduce((s, x) => s + vaha(x), 0);
  if (spolu <= 0) return zoznam[0];
  let r = (kocky.medzi([1, 1000000]) / 1000000) * spolu;
  for (const x of zoznam) if ((r -= vaha(x)) <= 0) return x;
  return zoznam[zoznam.length - 1];
}

// ---------- Kandidáti pre lokalitu (počíta sa raz, potom z pamäte) ----------
const cache = {};
function kandidati(lokalitaId) {
  if (cache[lokalitaId]) return cache[lokalitaId];
  const L = data.lokalityPodlaId[lokalitaId];
  const zoznam = [];
  for (const p of data.predmety) {
    const kat = L.kategorie[p.kategoria] || 0;
    if (!kat) continue;
    const tu = (p.lokality || []).includes(L.id);
    if (p.lenLokality && !tu) continue;
    const w = data.raritaPodlaId[p.rarita].vaha * (L.rarita[p.rarita] ?? 1) * kat * (L.povod[p.povod] ?? 1) * (tu ? 3 : 0.35);
    if (w > 0) zoznam.push({ predmet: p, vaha: w });
  }
  return (cache[lokalitaId] = zoznam);
}

// ---------- Unikáty ----------
const unikatovVoSvete = id => db.prepare('SELECT pocet FROM unikaty WHERE definicia = ?').get(id)?.pocet || 0;
const unikatVolny = d => !d.unikatny || unikatovVoSvete(d.id) < d.maxVoSvete;
function rezervujUnikat(id, n = 1) {
  db.prepare('INSERT INTO unikaty (definicia, pocet) VALUES (?, ?) ON CONFLICT (definicia) DO UPDATE SET pocet = pocet + excluded.pocet').run(id, n);
}
// Unikát sa stratil (nezmestil sa, prepadol pri porážke) – vráti sa do sveta.
function uvolniUnikat(id, n = 1) {
  db.prepare('UPDATE unikaty SET pocet = MAX(0, pocet - ?) WHERE definicia = ?').run(n, id);
}

// Koľko kusov stohovateľného predmetu sa nájde naraz.
function mnozstvo(d) {
  if (!d.stack) return 1;
  if (d.kategoria === 'municia') return kocky.medzi([3, 12]);
  if (d.kategoria === 'suroviny') return kocky.medzi(indexRarity(d.rarita) >= 3 ? [1, 1] : [1, 3]);
  if (d.kategoria === 'jedlo' || d.kategoria === 'lieky' || d.kategoria === 'ochrana') return kocky.medzi([1, 2]);
  return 1;
}

// Vytvorí jeden kus nálezu (stav, životnosť, kvalita).
function vytvorKus(d, kvalitaFn) {
  const stav = maStav(d) ? nahodnyStav(d.povod) : null;
  return {
    definicia: d.id, n: mnozstvo(d), rarita: d.rarita,
    stav: d.stack ? stav : null,
    zivotnost: !d.stack && d.zivotnost ? zivotnostPreStav(d, stav || 'dobry') : null,
    kvalita: d.stack ? null : kvalitaFn(),
  };
}

// Vygeneruje nález pre lokalitu.
//   vynos   0–1: vyčerpanie miesta (menej nálezov a vzácne veci miznú ako prvé)
//   sancaRarity: bonus k vzácnym (z výbavy/povolania v %, z kritického hodu)
function generuj(lokalitaId, { vynos = 1, sancaRarity = 0, pocet = null, kvalitaFn } = {}) {
  const L = data.lokalityPodlaId[lokalitaId];
  const kandidatiL = kandidati(lokalitaId);
  const nasobokRarity = r => {
    const i = indexRarity(r);
    let m = 1;
    if (i >= 2) m *= 1 + sancaRarity / 100;
    if (i >= 3) m *= vynos * vynos;               // vyplienené miesto: vzácne veci už ktosi odniesol
    return m;
  };
  const vysledok = { polozky: [], naboje: Math.round(kocky.medzi(L.naboje) * vynos) };
  const kolko = pocet ?? kocky.medzi(L.pocet);
  for (let i = 0; i < kolko; i++) {
    if (!kocky.sanca(Math.max(0.15, vynos))) continue;
    let k = null;
    for (let pokus = 0; pokus < 6 && !k; pokus++) {
      const c = vyberVahou(kandidatiL, x => x.vaha * nasobokRarity(x.predmet.rarita));
      if (unikatVolny(c.predmet)) k = c.predmet;
    }
    if (!k) continue;
    if (k.unikatny) rezervujUnikat(k.id);
    vysledok.polozky.push(vytvorKus(k, kvalitaFn || (() => 'bezne')));
  }
  return vysledok;
}

// Pevne určený predmet (odmena z udalosti, korisť z tabuľky) dostane stav a životnosť podľa pôvodu.
function kusZDefinicie(id, n, kvalitaFn) {
  const d = def(id);
  const k = vytvorKus(d, kvalitaFn || (() => 'bezne'));
  k.n = n;
  return k;
}

// Zapíše vzácne nálezy do kroniky sveta.
function zapisNalez(hracId, kus, stanica, miesto) {
  const r = data.raritaPodlaId[def(kus.definicia).rarita];
  if (!r?.logovat) return false;
  db.prepare('INSERT INTO nalezy (cas, hrac_id, definicia, rarita, stanica, miesto) VALUES (?, ?, ?, ?, ?, ?)')
    .run(cas.teraz(), hracId, kus.definicia, r.id, stanica || null, miesto || null);
  return true;
}
const posledneNalezy = (limit = 20) => db.prepare(`SELECT n.*, h.meno FROM nalezy n LEFT JOIN hraci h ON h.id = n.hrac_id ORDER BY n.id DESC LIMIT ?`).all(limit);

module.exports = {
  generuj, kusZDefinicie, kandidati, stavRiadku, stavZoZivotnosti, maStav, nahodnyStav, zivotnostPreStav,
  rezervujUnikat, uvolniUnikat, unikatovVoSvete, zapisNalez, posledneNalezy, vyberVahou, indexRarity,
};
