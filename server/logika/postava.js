// Postava: tvorba, atribúty, odvodené štatistiky, úrovne, povolanie a strom schopností.
// Jeden výpočet bonusov (povolanie + rys + výbava) používajú všetky systémy: boj, kocky, obchod, korisť.

const db = require('../db');
const data = require('../data');
const inventar = require('./inventar');
const kocky = require('./kocky');
const cas = require('./cas');

const ATR = () => data.atributy.atributy.map(a => a.id);
// Modifikátor vlastnosti k hodom: 3 = +0, 5 = +1, 7 = +2, 1 = −1 (data/hrac/atributy.json).
const mod = hodnota => Math.floor((hodnota - data.atributy.modZaklad) / data.atributy.modDelitel);
// Stupeň zručnosti z bodov skúseností (10 bodov = 1 stupeň).
const stupen = body => Math.floor((body || 0) / data.skilly.bodovNaStupen);

// ---------- Načítanie ----------
function nacitaj(hracId) {
  const p = db.prepare('SELECT * FROM postavy WHERE hrac_id = ?').get(hracId);
  if (!p) return null;
  for (const k of ['portret', 'volby', 'schopnosti', 'atributy', 'skilly']) p[k] = JSON.parse(p[k]);
  return p;
}

// ---------- Bonusy ----------
function pripocitaj(sucet, efekt) {
  for (const [k, h] of Object.entries(efekt || {})) {
    if (k === 'schopnost') (sucet.schopnosti = sucet.schopnosti || []).push(h);
    else if (h && typeof h === 'object') sucet[k] = pripocitaj(sucet[k] || {}, h);
    else sucet[k] = (sucet[k] || 0) + h;
  }
  return sucet;
}
function bonusy(p) {
  const s = { schopnosti: [] };
  const pov = data.povolaniaPodlaId[p.povolanie];
  if (pov) {
    pripocitaj(s, pov.pasivne);
    for (const v of pov.vetvy) for (let i = 0; i < Math.min(p.schopnosti[v.id] || 0, v.stupne.length); i++) pripocitaj(s, v.stupne[i].efekt);
  }
  if (p.rys) pripocitaj(s, data.rysyPodlaId[p.rys]?.efekt);
  const vybava = inventar.vybava(p.hrac_id);
  for (const r of Object.values(vybava)) if (r.zivotnost === null || r.zivotnost > 0) pripocitaj(s, inventar.def(r.definicia).efekt);
  // Artefakty: synergie, konflikty, rezonancia a tienenie opaska; postihy z ožiarenia (artefakty.js).
  const A = require('./artefakty');
  for (const e of A.extraEfekty(p.hrac_id, vybava).efekty) pripocitaj(s, e);
  const u = A.urovenRadiacie(p.radiacia || 0);
  if (u) pripocitaj(s, u.efekt);
  // Spoločník na prieskume pridáva bonus svojej špecializácie (npc.js).
  pripocitaj(s, require('./npc').bonusSpolocnika(p.hrac_id));
  return s;
}

// ---------- Úrovne ----------
const U = () => data.urovne;
const xpNaUroven = u => (u <= 1 ? 0 : Math.round(U().zaklad * Math.pow(u - 1, U().exponent)));  // celkové XP potrebné na úroveň u
function uroven(xp) { let u = 1; while (u < U().maxUroven && xp >= xpNaUroven(u + 1)) u++; return u; }
const bodyAtributov = p => Math.floor(uroven(p.xp) / data.atributy.atributZaUroven) - p.minute_atributy;
const bodySchopnosti = p => uroven(p.xp) * U().bodySchopnostiZaUroven - Object.values(p.schopnosti).reduce((a, b) => a + b, 0);

// Pridá XP. Vráti novú úroveň, ak hráč postúpil (inak null).
function pridajXp(hracId, n) {
  if (!(n > 0)) return null;
  const p = nacitaj(hracId);
  n = n * (1 + require('./sprava').bonusObcana(p, 'xp') / 100);   // škola na domovskej stanici
  const pred = uroven(p.xp);
  db.prepare('UPDATE postavy SET xp = xp + ? WHERE hrac_id = ?').run(Math.round(n), hracId);
  const po = uroven(p.xp + Math.round(n));
  if (po > pred) zapisDennik(hracId, `Postúpil si na úroveň ${po}.`);
  return po > pred ? po : null;
}

// Skill rastie používaním.
function trenujSkill(hracId, skill, uspech) {
  const S = data.skilly;
  const p = nacitaj(hracId);
  const n = Math.min(S.max, (p.skilly[skill] || 0) + (uspech ? S.prirastokUspech : S.prirastokNeuspech));
  p.skilly[skill] = n;
  db.prepare('UPDATE postavy SET skilly = ? WHERE hrac_id = ?').run(JSON.stringify(p.skilly), hracId);
}

// ---------- Odvodené štatistiky ----------
function statistiky(p) {
  const b = bonusy(p);
  const A = p.atributy;
  const v = inventar.vybava(p.hrac_id);
  const funguje = r => r && (r.zivotnost === null || r.zivotnost > 0);
  const kvalitaBonus = r => data.kvalityPodlaId[r.kvalita]?.bonus || 0;
  let obranaVybavy = 0;
  for (const r of Object.values(v)) if (funguje(r) && inventar.def(r.definicia).obrana) obranaVybavy += inventar.def(r.definicia).obrana + Math.floor(kvalitaBonus(r) / 2);
  const batoh = v.batoh && funguje(v.batoh) ? inventar.def(v.batoh.definicia).nosnost || 0 : 0;
  const u = uroven(p.xp);
  return {
    uroven: u,
    maxZivoty: Math.max(5, Math.round((data.atributy.zivotyZaklad + A.sila * data.atributy.zivotyZaSilu + u * 4 + (b.zivoty || 0)) * (1 + (b.zivotyProc || 0) / 100))),
    obrana: data.boj.zakladObrana + mod(A.obratnost) + obranaVybavy + (b.obrana || 0),
    nosnost: 20 + A.sila * 4 + batoh + (b.nosnost || 0),
    objem: inventar.kapacita(p.hrac_id),
    iniciativa: mod(A.obratnost) + stupen(p.skilly.vsimavost) + (b.iniciativa || 0),
    zraneny: p.zraneny_do > cas.teraz(),
    radiacia: { hladina: Math.round(p.radiacia || 0), uroven: require('./artefakty').urovenRadiacie(p.radiacia || 0)?.nazov || null, max: data.anomalie.radiacia.max, zaHodinu: Math.round(((b.radiacia || 0) + require('./artefakty').ziarenieBatohu(p.hrac_id)) * 10) / 10 },
    odolnost: Object.fromEntries(Object.keys(data.anomalie.odolnosti).map(t => [t, require('./artefakty').odolnost(b, t)])),
    slotyArtefaktov: require('./artefakty').slotyArtefaktov(p.hrac_id),
    synergie: require('./artefakty').extraEfekty(p.hrac_id).aktivne,
    bonusy: b,
  };
}

// Bonus k hodu k20 na skill: mod atribútu + skill/10 + bonus povolania/rysu/výbavy − postih zranenia.
function bonusHodu(p, skill, ine = 0) {
  const s = data.skillyPodlaId[skill];
  const st = statistiky(p);
  const casti = {
    atribut: mod(p.atributy[s.atribut]),
    skill: stupen(p.skilly[skill]),
    bonus: (st.bonusy.kocka?.[skill] || 0) + (st.bonusy.hody || 0) + (skill === 'technika' ? require('./sprava').bonusObcana(p, 'vyrobaBonus') : 0),
    zranenie: st.zraneny ? -data.kocky.zranenyPostih : 0,
    ine,
  };
  return { ...casti, spolu: Object.values(casti).reduce((a, b) => a + b, 0), atributId: s.atribut };
}

// Hod na skill pre postavu (+ tréning skillu).
function hodNaSkill(p, skill, obtiaznost, co, ine = 0) {
  const b = bonusHodu(p, skill, ine);
  const r = kocky.hod(p.hrac_id, b.spolu, obtiaznost, co);
  trenujSkill(p.hrac_id, skill, kocky.uspel(r.vysledok));
  return { ...r, skill, rozpis: b };
}

// ---------- Životy a regenerácia na stanici ----------
// Na stanici sa životy dopĺňajú v čase (počíta sa pri každom načítaní, aj keď hráč nebol prihlásený).
function regeneruj(hracId) {
  if (!nacitaj(hracId)) return;
  require('./artefakty').aktualizuj(hracId);   // radiácia a pomalé účinky artefaktov
  const p = nacitaj(hracId);
  const vBoji = db.prepare('SELECT 1 FROM boje WHERE hrac_id = ?').get(hracId);
  const vPrieskume = db.prepare("SELECT 1 FROM aktivity WHERE hrac_id = ? AND stav != 'hotova'").get(hracId);
  const t = cas.teraz();
  if (vBoji || vPrieskume) { db.prepare('UPDATE postavy SET zivoty_cas = ? WHERE hrac_id = ?').run(t, hracId); return; }
  const max = statistiky(p).maxZivoty;
  const rychlost = Math.max(0, 1 + (bonusy(p).regeneracia || 0) / 100);   // artefakty a ožiarenie menia rýchlosť hojenia
  const pribudne = Math.floor(cas.uplynuloMinut(t - p.zivoty_cas) * data.cas.regeneraciaZaMinutu / 100 * max * rychlost);
  if (pribudne > 0 || p.zivoty > max) {
    db.prepare('UPDATE postavy SET zivoty = ?, zivoty_cas = ?, krvacanie = 0 WHERE hrac_id = ?').run(Math.min(max, p.zivoty + Math.max(0, pribudne)), t, hracId);
  }
}
function zmenZivoty(hracId, o) {
  const p = nacitaj(hracId);
  const max = statistiky(p).maxZivoty;
  const n = Math.max(0, Math.min(max, p.zivoty + o));
  db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(n, hracId);
  return n;
}

// ---------- Tvorba postavy ----------
// volby: { meno, portret, zivot, prveRoky: { idUdalosti: idMoznosti }, povolanie, atributy: { sila: +n ... } }
// Výpočet tvorby je spoločný pre prehliadač (náhľad) aj server: public/js/spolocne/tvorba-vypocet.mjs.
const TV = require('../../public/js/spolocne/tvorba-vypocet.mjs');
const P = () => ({ atributy: data.atributy, skilly: data.skilly, povolania: data.povolania.povolania });

// volby: { meno, vzhlad: { vrstva: idMoznosti }, vek: '40', kroky: { idKroku: idMoznosti } }
function over(v, hracId = null) {
  const T = data.tvorba;
  if (typeof v?.meno !== 'string' || v.meno.trim().length < T.meno.min || v.meno.trim().length > T.meno.max) return `Meno musí mať ${T.meno.min} až ${T.meno.max} znakov.`;
  const vz = TV.overVzhlad(T, v.vzhlad, hracId ? require('./uspechy').ziskane(hracId) : []);
  if (vz.chyba) return vz.chyba;
  const r = TV.vypocitajPostavu(T, P(), v, true);
  return r.chyba || null;
}

// Výsledok tvorby bez zápisu: vlastnosti, zručnosti (stupne), reputácia, náboje, stanica, balíček, povaha, povolanie.
function vypocitaj(v) {
  return TV.vypocitajPostavu(data.tvorba, P(), v, true);
}

function vytvor(hracId, v) {
  const chyba = over(v, hracId);
  if (chyba) return { chyba };
  if (nacitaj(hracId)) return { chyba: 'Postavu už máš.' };
  const r = vypocitaj(v), T = data.tvorba, B = T.balicky[r.balicek];
  const vzhlad = TV.overVzhlad(T, v.vzhlad, require('./uspechy').ziskane(hracId)).vzhlad;
  // Zručnosti sa ukladajú ako body skúseností (1 stupeň = bodovNaStupen bodov), rastú používaním.
  const skilly = Object.fromEntries(Object.entries(r.zrucnosti).map(([k, n]) => [k, n * data.skilly.bodovNaStupen]));
  db.transakcia(() => {
    db.prepare(`INSERT INTO postavy (hrac_id, meno, portret, volby, rys, povolanie, atributy, skilly, naboje, stanica, obcan, zivoty, zivoty_cas, vytvorene)
                VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .run(hracId, v.meno.trim(), JSON.stringify(vzhlad), JSON.stringify({ vek: r.vekId, kroky: Object.fromEntries(r.pribeh.map(x => [x.krok, x.moznost])) }),
           r.povolanie, JSON.stringify(r.atributy), JSON.stringify(skilly), r.naboje, r.stanica, r.stanica, cas.teraz(), cas.teraz());
    for (const [slot, id] of Object.entries(B.vybava)) {
      inventar.pridaj(hracId, id, 1, 'vybava');
      db.prepare("UPDATE predmety SET slot = ? WHERE hrac_id = ? AND definicia = ? AND miesto = 'vybava' AND slot IS NULL").run(slot, hracId, id);
    }
    for (const [id, n] of Object.entries(B.inventar)) inventar.pridaj(hracId, id, n);
    for (const f of data.frakcie) db.prepare('INSERT INTO reputacia (hrac_id, frakcia, hodnota) VALUES (?, ?, ?)').run(hracId, f.id, r.reputacia[f.id] || 0);
    // plné životy
    const p = nacitaj(hracId);
    db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(statistiky(p).maxZivoty, hracId);
    const povaha = T.povahy.find(x => x.id === r.povaha);
    zapisDennik(hracId, `${v.meno.trim()} (${r.vek} r., ${povaha.nazov.sk.toLowerCase()}) začína v roku 2035 na stanici ${data.stanicePodlaId[r.stanica].nazov}.`);
  });
  return { ok: true };
}

// Zmena vzhľadu neskôr (zamknuté možnosti odomknú úspechy).
function zmenVzhlad(p, vzhlad) {
  const r = TV.overVzhlad(data.tvorba, vzhlad, require('./uspechy').ziskane(p.hrac_id));
  if (r.chyba) return r;
  db.prepare('UPDATE postavy SET portret = ? WHERE hrac_id = ?').run(JSON.stringify(r.vzhlad), p.hrac_id);
  return { ok: true, sprava: 'Vzhľad je zmenený.' };
}

// Príbeh postavy pre prehľad: vek, povaha a vybrané možnosti (len pre postavy z novej tvorby).
function pribehPostavy(p) {
  const T = data.tvorba, v = p.volby;
  if (!v?.vek) return null;
  const r = TV.vypocitajPostavu(T, P(), v, false);
  if (r.chyba) return null;
  return {
    vek: r.vek, povaha: T.povahy.find(x => x.id === r.povaha), osi: r.osi,
    kroky: r.pribeh.map(x => { const k = T.kroky.find(y => y.id === x.krok); const m = k.moznosti.find(y => y.id === x.moznost); return { faza: k.faza, nazov: m.nazov, text: m.text }; }),
  };
}

// ---------- Body z úrovní ----------
function zlepsiAtribut(p, atribut) {
  if (!data.atributyPodlaId[atribut]) return { chyba: 'Neznámy atribút.' };
  if (bodyAtributov(p) < 1) return { chyba: 'Nemáš body atribútov.' };
  if (p.atributy[atribut] >= data.atributy.max) return { chyba: 'Atribút je na maxime.' };
  p.atributy[atribut]++;
  db.prepare('UPDATE postavy SET atributy = ?, minute_atributy = minute_atributy + 1 WHERE hrac_id = ?').run(JSON.stringify(p.atributy), p.hrac_id);
  return { ok: true };
}
function zlepsiSchopnost(p, vetvaId) {
  const vetva = data.povolaniaPodlaId[p.povolanie].vetvy.find(v => v.id === vetvaId);
  if (!vetva) return { chyba: 'Neznáma vetva.' };
  if ((p.schopnosti[vetvaId] || 0) >= vetva.stupne.length) return { chyba: 'Vetva je naplno.' };
  if (bodySchopnosti(p) < 1) return { chyba: 'Nemáš body schopností.' };
  p.schopnosti[vetvaId] = (p.schopnosti[vetvaId] || 0) + 1;
  db.prepare('UPDATE postavy SET schopnosti = ? WHERE hrac_id = ?').run(JSON.stringify(p.schopnosti), p.hrac_id);
  return { ok: true };
}
function zmenPovolanie(p, nove) {
  if (!data.povolaniaPodlaId[nove] || nove === p.povolanie) return { chyba: 'Vyber iné povolanie.' };
  const cena = data.povolania.zmenaCena;
  if (p.naboje < cena) return { chyba: `Zmena stojí ${cena} nábojov.` };
  db.prepare("UPDATE postavy SET povolanie = ?, schopnosti = '{}', naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?").run(nove, cena, p.hrac_id, cena);
  zapisDennik(p.hrac_id, `Zmenil si povolanie na ${data.povolaniaPodlaId[nove].nazov}.`);
  return { ok: true };
}

function zapisDennik(hracId, text) {
  db.prepare('INSERT INTO dennik (hrac_id, cas, text) VALUES (?, ?, ?)').run(hracId, cas.teraz(), text);
}

// Prehľad pre prehliadač.
function prehlad(p) {
  const st = statistiky(p);
  return {
    meno: p.meno, portret: p.portret, povolanie: p.povolanie, schopnosti: p.schopnosti, rys: p.rys ? data.rysyPodlaId[p.rys] : null,
    pribeh: pribehPostavy(p), vybavaKresba: kresbaVybavy(p.hrac_id),
    atributy: p.atributy, modifikatory: Object.fromEntries(ATR().map(a => [a, mod(p.atributy[a])])), skilly: p.skilly,
    naboje: p.naboje, stanica: p.stanica, zivoty: p.zivoty, krvacanie: !!p.krvacanie,
    xp: p.xp, xpOd: xpNaUroven(st.uroven), xpDo: xpNaUroven(st.uroven + 1),
    bodyAtributov: bodyAtributov(p), bodySchopnosti: bodySchopnosti(p),
    ...st,
  };
}

// Čo z výbavy sa kreslí na postave: { slot: { tvar, farba } } (oblečenie, brnenie, maska, prilba, batoh).
function kresbaVybavy(hracId) {
  const k = {};
  for (const [slot, r] of Object.entries(inventar.vybava(hracId))) { const d = inventar.def(r.definicia); if (d?.kresba) k[slot] = d.kresba; }
  return k;
}

// Oddych (úkryt v tuneli, nocľah v bare): o = { zivoty (% max.), krvacanie (zastaví), radiacia (koľko ubrať) }. Vráti zoznam zmien.
function oddychni(p, o) {
  const st = statistiky(p), plus = Math.round(st.maxZivoty * o.zivoty / 100);
  const pred = p.zivoty, po = Math.min(st.maxZivoty, p.zivoty + plus);
  db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(po, p.hrac_id);
  const casti = [`+${po - pred} ❤`];
  if (o.krvacanie && p.krvacanie) { db.prepare('UPDATE postavy SET krvacanie = 0 WHERE hrac_id = ?').run(p.hrac_id); casti.push('krvácanie zastavené'); }
  if (o.radiacia && (p.radiacia || 0) > 0) {
    const r = Math.min(p.radiacia, o.radiacia);
    db.prepare('UPDATE postavy SET radiacia = radiacia - ? WHERE hrac_id = ?').run(r, p.hrac_id);
    casti.push(`−${Math.round(r)} ☢`);
  }
  return casti;
}

module.exports = { oddychni, kresbaVybavy, zmenVzhlad, pribehPostavy, nacitaj, bonusy, statistiky, bonusHodu, hodNaSkill, pridajXp, trenujSkill, regeneruj, zmenZivoty, vytvor, over, vypocitaj,
  zlepsiAtribut, zlepsiSchopnost, zmenPovolanie, zapisDennik, prehlad, uroven, xpNaUroven, mod, stupen, bodySchopnosti, bodyAtributov };
