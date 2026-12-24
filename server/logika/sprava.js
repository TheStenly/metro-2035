// Správa staníc (zadanie "Station governance"): každá stanica je samostatná spoločnosť.
//
// Ako to funguje (jednoducho):
//  - Stanica má hodnoty (sloboda, bezpečnosť…), obyvateľov, rozpočet v nábojoch a zásoby jedla, vody a energie.
//  - Každú hernú hodinu sa stanica „prepočíta“ (nič nebeží na pozadí – prepočet sa dobehne, keď sa niekto pozrie):
//      zásoby sa vyrobia a spotrebujú, hodnoty sa posunú k cieľu, ľudia prichádzajú/odchádzajú,
//      dokončia sa stavby, uzavrú hlasovania, vzniknú udalosti a tie, o ktorých nikto nerozhodol, rozhodne rada.
//  - Cieľ hodnôt = základ stanice + forma vlády + zákony + stavby (+ dočasné opatrenia). Nič sa nemení náhodne bez príčiny.
//  - Zákony a ústava sa menia LEN hlasovaním (žiadna tajná zmena). Všetko sa zapisuje do histórie.
//  - Kto = 'npc:<id>' alebo 'hrac:<id>'. NPC v rade hlasujú podľa svojich hodnôt a vysvetlia prečo.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');

const S = () => data.sprava;
const P = () => data.sprava.pravidla;
const HODINA = () => cas.svetMinut(60);     // herná hodina (svet stanice beží rýchlejšie, pozri cas.js)
const HODINA_SKUT = () => cas.minut(60);    // skutočná hodina: lehoty na reakciu hráča (hlasovanie, udalosti, občianstvo)
const HODNOTY = () => S().hodnoty.hodnoty.map(h => h.id);
const ZASOBY = ['jedlo', 'voda', 'energia'];
const obmedz = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const zaokr = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;

const ktoHrac = id => 'hrac:' + id;
const ktoNpc = id => 'npc:' + id;
function menoKto(k) {
  if (!k) return '—';
  const [t, id] = k.split(':');
  if (t === 'npc') return data.npcPodlaId[id]?.meno || id;
  return db.prepare('SELECT meno FROM postavy WHERE hrac_id = ?').get(Number(id))?.meno || 'neznámy hráč';
}
// Konfigurácia správy stanice. Stanica-kostra ju má, až keď ju niekto obsadí (šablóna z data/stanice/sablona.json).
const obsadena = stanica => !!db.prepare('SELECT 1 FROM stanice_obsadenie WHERE stanica = ?').get(stanica);
const osady = {};
function konfig(stanica) {
  const k = S().staniceSpravaPodlaId[stanica];
  if (k) return k;
  const st = data.stanicePodlaId[stanica];
  if (!st?.kostra || !obsadena(stanica)) return undefined;
  if (!osady[stanica]) {
    const T = data.sablonaStanice.sprava;
    osady[stanica] = { id: stanica, forma: T.forma, vodca: null, rada: [], obyvatelia: st.obsadenie.osadnici, rozpocet: T.rozpocet,
      zaklad: { ...T.zaklad }, produkcia: { ...T.produkcia }, zasoby: { ...T.zasoby }, zakony: { ...T.zakony }, stavby: { ...T.stavby }, osada: true };
  }
  return osady[stanica];
}
const nazovStanice = id => data.stanicePodlaId[id]?.nazov || id;
const zije = k => !k.startsWith('npc:') || require('./npc').zije(k.slice(4));

function historia(stanica, typ, kto, text, t = cas.teraz()) {
  db.prepare('INSERT INTO sprava_historia (stanica, cas, typ, kto, text) VALUES (?, ?, ?, ?, ?)').run(stanica, t, typ, kto || null, text);
}

// ---------- Založenie stavu z dát (len raz) ----------
const doplnene = new Set();
function zaloz(stanica) {
  if (db.prepare('SELECT 1 FROM sprava_stanice WHERE stanica = ?').get(stanica)) {
    // Nová stavba v dátach (napr. umyvárne) → stanica, ktorá už existuje, ju dostane na úrovni 0 (raz za beh servera).
    if (!doplnene.has(stanica)) { doplnene.add(stanica); for (const st of S().stavby) db.prepare('INSERT OR IGNORE INTO sprava_stavby (stanica, stavba, uroven) VALUES (?, ?, 0)').run(stanica, st.id); }
    return;
  }
  const k = konfig(stanica), t = Math.floor(cas.teraz() / HODINA()) * HODINA();
  db.transakcia(() => {
    const hodnoty = { ...k.zaklad, spokojnost: 50 };
    db.prepare('INSERT OR IGNORE INTO sprava_stanice (stanica, forma, hodnoty, zasoby, rozpocet, obyvatelia, cas) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(stanica, k.forma, JSON.stringify(hodnoty), JSON.stringify(k.zasoby), k.rozpocet, k.obyvatelia, t);
    for (const [o, z] of Object.entries(k.zakony)) db.prepare('INSERT OR IGNORE INTO sprava_zakony VALUES (?, ?, ?, ?)').run(stanica, o, z, t);
    if (k.vodca) db.prepare('INSERT OR IGNORE INTO sprava_funkcie VALUES (?, ?, ?, ?)').run(stanica, 'vodca', ktoNpc(k.vodca), t);
    for (const r of k.rada) db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, ktoNpc(r.npc), t);
    for (const st of S().stavby) db.prepare('INSERT OR IGNORE INTO sprava_stavby (stanica, stavba, uroven) VALUES (?, ?, ?)').run(stanica, st.id, k.stavby[st.id] || 0);
    for (const v of S().stanice.vztahy.zoznam) {
      const [a, b] = [v.a, v.b].sort();
      if (db.prepare('INSERT OR IGNORE INTO sprava_vztahy VALUES (?, ?, ?)').run(a, b, v.hodnota).changes)
        for (const d of v.dohody) db.prepare("INSERT INTO sprava_dohody (od, pre, typ, stav, cas) VALUES (?, ?, ?, 'plati', ?)").run(v.a, v.b, d, t);
    }
    historia(stanica, 'zalozenie', null, k.vodca ? `Záznamy rady stanice ${nazovStanice(stanica)} sa začínajú. Vedie ju ${menoKto(ktoNpc(k.vodca))}.` : `Stanicu ${nazovStanice(stanica)} osídlili noví obyvatelia.`, t);
  });
}

function nacitajRiadok(stanica) {
  zaloz(stanica);
  const r = db.prepare('SELECT * FROM sprava_stanice WHERE stanica = ?').get(stanica);
  for (const k of ['hodnoty', 'zasoby', 'sklad', 'docasne', 'zvysok']) r[k] = JSON.parse(r[k]);
  return r;
}
function uloz(st) {
  db.prepare('UPDATE sprava_stanice SET forma = ?, hodnoty = ?, zasoby = ?, sklad = ?, rozpocet = ?, obyvatelia = ?, docasne = ?, zvysok = ?, cas = ? WHERE stanica = ?')
    .run(st.forma, JSON.stringify(st.hodnoty), JSON.stringify(st.zasoby), JSON.stringify(st.sklad), Math.max(0, Math.floor(st.rozpocet)), Math.max(1, Math.round(st.obyvatelia)),
      JSON.stringify(st.docasne), JSON.stringify(st.zvysok), st.cas, st.stanica);
}
// Hodnoty bez prepočtu (pre NPC náladu – aby sa moduly nevolali navzájom dokola).
function hodnotyBezPrepoctu(stanica) {
  if (!konfig(stanica)) return null;
  zaloz(stanica);
  return JSON.parse(db.prepare('SELECT hodnoty FROM sprava_stanice WHERE stanica = ?').get(stanica).hodnoty);
}

const zakonyStanice = stanica => Object.fromEntries(db.prepare('SELECT oblast, zakon FROM sprava_zakony WHERE stanica = ?').all(stanica).map(r => [r.oblast, r.zakon]));
const stavbyStanice = stanica => Object.fromEntries(db.prepare('SELECT * FROM sprava_stavby WHERE stanica = ?').all(stanica).map(r => [r.stavba, r]));
const moznost = (oblast, id) => S().zakonyPodlaId[oblast].moznosti.find(m => m.id === id);
const dohodyStanice = stanica => db.prepare("SELECT * FROM sprava_dohody WHERE (od = ? OR pre = ?) AND stav = 'plati'").all(stanica, stanica);

// ---------- Efekty a ciele ----------
// Sčíta herné účinky formy vlády, zákonov, stavieb, dočasných opatrení a štrajkov. Vráti aj zdroje (pre vysvetlenie v UI).
function zlozEfekty(st, zakony = zakonyStanice(st.stanica), stavby = stavbyStanice(st.stanica), t = cas.teraz()) {
  const e = {}, zdroje = [];
  const pridaj = (ef, odkial) => {
    for (const [k, v] of Object.entries(ef || {})) {
      if (typeof v === 'boolean') e[k] = k in e ? e[k] && v : v;
      else e[k] = (e[k] || 0) + v;
    }
    if (Object.keys(ef || {}).length) zdroje.push({ odkial, efekty: ef });
  };
  const forma = S().formyPodlaId[st.forma];
  pridaj(forma.efekty, `Forma vlády: ${forma.nazov}`);
  for (const [o, z] of Object.entries(zakony)) if (o !== 'ustava') { const m = moznost(o, z); pridaj(m.efekty, `Zákon: ${m.nazov}`); }
  for (const s of S().stavby) for (let i = 0; i < (stavby[s.id]?.uroven || 0); i++) pridaj(s.urovne[i].efekty, `${s.nazov} ${i + 1}`);
  for (const d of st.docasne) if (d.do > t) pridaj(d.efekty, `Dočasne: ${d.nazov}`);
  for (const d of dohodyStanice(st.stanica)) if (d.typ === 'aliancia') pridaj({ bezpecnost: S().dohodyPodlaId.aliancia.efekty.bezpecnost }, `Aliancia s ${nazovStanice(d.od === st.stanica ? d.pre : d.od)}`);
  pridaj(require('./rekruti').efektyStanice(st.stanica), 'Najatí ľudia v službách stanice');
  pridaj(require('./rise').efektyRise(st.stanica), 'Ríša');
  if (e.strajkPovoleny !== false) for (const g of skupiny(st)) if (g.stav === 'strajk') pridaj(g.strajk_efekt, `Štrajk: ${g.nazov}`);
  // Pracovníci na stavbách chýbajú vo výrobe.
  for (const s of S().stavby) {
    const r = stavby[s.id];
    if (r?.stavia_do > 0) pridaj({ produkcia: -Math.round(100 * s.urovne[r.uroven].pracovnici / st.obyvatelia) }, `Stavba: ${s.nazov}`);
  }
  return { e, zdroje };
}

// Cieľ každej hodnoty + odkiaľ sa berie (vysvetlenie pre hráča).
function ciele(st, zakony = zakonyStanice(st.stanica), stavby = stavbyStanice(st.stanica), e = zlozEfekty(st, zakony, stavby).e) {
  const k = konfig(st.stanica), c = {}, dovody = {};
  for (const h of HODNOTY()) if (h !== 'spokojnost') { c[h] = k.zaklad[h]; dovody[h] = [{ odkial: 'Základ stanice', h: k.zaklad[h] }]; }
  const pridaj = (hod, odkial) => { for (const [h, v] of Object.entries(hod || {})) if (h in c) { c[h] += v; dovody[h].push({ odkial, h: v }); } };
  const forma = S().formyPodlaId[st.forma];
  pridaj(forma.hodnoty, `Forma vlády: ${forma.nazov}`);
  for (const [o, z] of Object.entries(zakony)) if (o !== 'ustava') { const m = moznost(o, z); pridaj(m.hodnoty, `Zákon: ${m.nazov}`); }
  for (const s of S().stavby) for (let i = 0; i < (stavby[s.id]?.uroven || 0); i++) pridaj(s.urovne[i].hodnoty, `${s.nazov} ${i + 1}`);
  if (e.bezpecnost) pridaj({ bezpecnost: e.bezpecnost }, 'Aliancie a štrajky');
  pridaj(require('./rise').hodnotyRise(st.stanica), 'Ríša (veľkosť, odvod, správca)');
  for (const h of Object.keys(c)) c[h] = obmedz(c[h]);
  c.spokojnost = celkovaSpokojnost(st);
  return { c, dovody };
}

// ---------- Obyvateľstvo ----------
const spotrebaZaHodinu = (st, z, e = {}) => {
  const mod = { jedlo: e.spotrebaJedla, voda: e.spotrebaVody, energia: e.spotrebaEnergie }[z] || 0;
  return (st.obyvatelia / 100) * P().zasoby.spotreba[z] * (1 + mod / 100);
};
const dniZasob = (st, z) => st.zasoby[z] / Math.max(0.01, spotrebaZaHodinu(st, z) * 24);

function skupiny(st) {
  const K = S().skupiny, typ = data.stanicePodlaId[st.stanica].typ;
  let postih = 0;
  for (const z of ZASOBY) {
    if (st.zasoby[z] <= 0) postih += K.nedostatok.nula;
    else if (dniZasob(st, z) < 1) postih += K.nedostatok.maloZasob;
  }
  return K.skupiny.map(g => {
    let s = 50 + postih;
    for (const [h, w] of Object.entries(g.vahy)) s += (st.hodnoty[h] - 50) * w;
    s = Math.round(obmedz(s));
    const stav = s < g.strajk ? 'strajk' : s < g.protest ? 'protest' : s >= 60 ? 'podpora' : 'neutralni';
    return { ...g, spokojnost: s, stav, podiel: K.podielPodlaTypu[typ][g.id], pocet: Math.round(st.obyvatelia * K.podielPodlaTypu[typ][g.id]) };
  });
}
const celkovaSpokojnost = st => Math.round(skupiny(st).reduce((a, g) => a + g.spokojnost * g.podiel, 0));
// Denné príjmy a výdavky pokladnice (na celú stanicu).
function financieDen(st, e) {
  const E = P().ekonomika, sto = st.obyvatelia / 100;
  const prijem = (E.zakladnyPrijem + E.obratObchodu * (e.danZObchodu || 0) / 100 + (e.prispevky || 0)) * sto;
  const vydavky = (e.vydavky || 0) * sto;
  return { prijem: Math.round(prijem), vydavky: Math.round(vydavky), spolu: prijem - vydavky };
}
function kapacita(st, e) { return Math.round(konfig(st.stanica).obyvatelia * 1.15 + (e.kapacita || 0)); }

// ---------- Prepočet stanice (každá herná hodina) ----------
function aktualizuj(stanica) {
  if (!konfig(stanica)) return null;
  return db.transakcia(() => {
    const st = nacitajRiadok(stanica);
    const H = HODINA(), teraz = cas.teraz();
    let hodin = Math.floor((teraz - st.cas) / H);
    if (hodin <= 0) {
      const pred = JSON.stringify(st);
      terminy(st, teraz);
      if (JSON.stringify(st) !== pred) uloz(st);
      return st;
    }
    if (hodin > P().tick.maxHodin) { st.cas = teraz - P().tick.maxHodin * H; hodin = P().tick.maxHodin; }   // dlhá pauza: prepočítaj len posledných 20 herných dní
    skontrolujVodcu(stanica);
    for (let i = 0; i < hodin; i++) {
      st.cas += H;
      hodinaStanice(st, st.cas);
    }
    terminy(st, teraz);   // termíny medzi poslednou celou hodinou a teraz
    st.docasne = st.docasne.filter(d => d.do > st.cas);
    uloz(st);
    require('./obyvatelia').zosynchronizuj(stanica);   // pomenovaní obyvatelia sledujú populáciu (odchody, príchody, smrť)
    return st;
  });
}

function hodinaStanice(st, t) {
  const zakony = zakonyStanice(st.stanica), stavby = stavbyStanice(st.stanica);
  const { e } = zlozEfekty(st, zakony, stavby, t);
  const k = konfig(st.stanica), z = st.zvysok;
  // 1) Zásoby: výroba (základ + stavby) × produkcia, spotreba obyvateľov a stavieb. Bez energie farmy a filtre stoja.
  const prod = { ...k.produkcia };
  let energiaStavby = 0;
  for (const s of S().stavby) for (let i = 0; i < (stavby[s.id]?.uroven || 0); i++) {
    for (const [zz, v] of Object.entries(s.urovne[i].produkcia)) prod[zz] = (prod[zz] || 0) + v;
    energiaStavby += s.urovne[i].energia || 0;
  }
  const bezEnergie = st.zasoby.energia <= 0 ? 0.7 : 1;
  for (const zz of ZASOBY) {
    const vyroba = prod[zz] * (1 + (e.produkcia || 0) / 100) * (zz === 'energia' ? 1 : bezEnergie);
    const spotreba = spotrebaZaHodinu(st, zz, e) + (zz === 'energia' ? energiaStavby : 0);
    const max = P().zasoby.maxDni * 24 * spotrebaZaHodinu(st, zz);
    st.zasoby[zz] = zaokr(obmedz(st.zasoby[zz] + vyroba - spotreba, 0, max));
  }
  // 2) Peniaze: príspevky obyvateľov a výdavky (na 100 obyvateľov za deň).
  z.rozpocet = (z.rozpocet || 0) + financieDen(st, e).spolu / 24;
  const cele = Math.trunc(z.rozpocet);
  if (cele) { st.rozpocet += cele; z.rozpocet -= cele; }
  if (st.rozpocet < 0) { st.rozpocet = 0; st.hodnoty.dovera = obmedz(st.hodnoty.dovera - 0.5); st.hodnoty.bezpecnost = obmedz(st.hodnoty.bezpecnost - 0.5); }
  // 3) Hodnoty sa posunú o krok k cieľu.
  const { c } = ciele(st, zakony, stavby, e), krok = S().hodnoty.krok;
  for (const h of HODNOTY()) {
    const v = st.hodnoty[h];
    st.hodnoty[h] = v < c[h] ? Math.min(c[h], v + krok) : Math.max(c[h], v - krok);
  }
  // 4) Migrácia podľa spokojnosti (percent za deň).
  const M = S().skupiny.migracia, sp = st.hodnoty.spokojnost;
  let percent = 0;
  if (sp < M.odchodPod) percent -= Math.max(0, M.odchod - (e.rast || 0));
  if (sp > M.prichodNad && st.obyvatelia < kapacita(st, e)) percent += Math.max(0, M.prichod + (e.rast || 0));
  z.obyvatelia = (z.obyvatelia || 0) + st.obyvatelia * percent / 100 / 24;
  // Dopĺňanie: keď populácia klesne pod minimum (smrť, odchod, vojna), prichádzajú ľudia – rýchlejšie na bezpečnú stanicu s jedlom.
  const O = data.rekruti.obyvatelia, minimum = k.obyvatelia * O.minPodiel;
  if (st.obyvatelia < minimum) z.obyvatelia += st.obyvatelia * O.zaHodinu * (st.hodnoty.bezpecnost / 50) * (dniZasob(st, 'jedlo') >= 1 ? 1 : 0.3);
  const ludia = Math.trunc(z.obyvatelia);
  if (ludia) {
    st.obyvatelia += ludia; z.obyvatelia -= ludia;
    if (Math.abs(ludia) >= 3) historia(st.stanica, 'migracia', null, ludia > 0 ? `Na stanicu sa prisťahovalo ${ludia} ľudí.` : `Zo stanice odišlo ${-ludia} ľudí za lepším životom.`, t);
  }
  // Dlhodobo nízka podpora: vodca po čase odstúpi sám (miesto sa uvoľní len odstúpením alebo smrťou).
  const PO = P().podpora;
  z.nizkaPodpora = st.hodnoty.dovera < PO.doveraPod && st.hodnoty.spokojnost < PO.spokojnostPod ? (z.nizkaPodpora || 0) + 1 : 0;
  if (z.nizkaPodpora >= PO.hodin) { z.nizkaPodpora = 0; zosadVodcu(st.stanica, t); st.hodnoty.dovera = obmedz(st.hodnoty.dovera + 10); }
  // 5) Stavby, hlasovania, udalosti.
  terminy(st, t);
  if (!db.prepare("SELECT 1 FROM sprava_udalosti WHERE stanica = ? AND stav = 'otvorena'").get(st.stanica)) mozno_udalost(st, e, t);
  // 6) NPC vodca raz za deň zváži investíciu (stanica žije aj bez hráčov).
  if (Math.floor(t / HODINA()) % 24 === 0) npcInvestuje(st, t);
  if (Math.floor(t / HODINA()) % 24 === 0) require('./rise').denne(st, t);   // odvod, správca, lojalita
}

// Čo sa má stať k času t: dokončené stavby, skončené hlasovania, udalosti po lehote (rozhodne rada).
function terminy(st, t) {
  for (const r of db.prepare('SELECT * FROM sprava_stavby WHERE stanica = ? AND stavia_do > 0 AND stavia_do <= ?').all(st.stanica, t)) {
    if (db.prepare('UPDATE sprava_stavby SET uroven = uroven + 1, stavia_do = 0 WHERE stanica = ? AND stavba = ? AND stavia_do = ?').run(st.stanica, r.stavba, r.stavia_do).changes)
      historia(st.stanica, 'stavba', null, `Dokončená stavba: ${S().stavbyPodlaId[r.stavba].nazov}, úroveň ${r.uroven + 1}.`, Math.min(t, Math.max(r.stavia_do, 0)));
  }
  for (const n of db.prepare("SELECT * FROM sprava_navrhy WHERE stanica = ? AND stav = 'hlasuje' AND koniec <= ?").all(st.stanica, t)) uzavri(n.id, true, st);
  for (const u of db.prepare("SELECT * FROM sprava_udalosti WHERE stanica = ? AND stav = 'otvorena'").all(st.stanica))
    if (u.vznik + u.lehota * HODINA_SKUT() <= t) vyries(st, u, null, t);
}

// ---------- Udalosti ----------
function splna(st, u, e) {
  const p = u.podmienky, riziko = u.id === 'povstanie' ? (e.povstanieRiziko || 0) : 0;
  if (p.len_nasledok) return false;
  for (const [z, dni] of Object.entries(p.zasobyPod || {})) if (dniZasob(st, z) >= dni) return false;
  for (const [h, v] of Object.entries(p.hodnotaPod || {})) if (st.hodnoty[h] >= v + riziko) return false;
  for (const [h, v] of Object.entries(p.hodnotaNad || {})) if (st.hodnoty[h] <= v) return false;
  if (p.skupinaPod) { const g = skupiny(st); for (const [id, v] of Object.entries(p.skupinaPod)) if (g.find(x => x.id === id).spokojnost >= v) return false; }
  const zak = zakonyStanice(st.stanica);
  for (const [o, z] of Object.entries(p.zakon || {})) if (zak[o] !== z) return false;
  if (p.rozpocetNad && st.rozpocet <= p.rozpocetNad) return false;
  return true;
}
function mozno_udalost(st, e, t) {
  const U = S().udalosti;
  if (!kocky.sanca(U.sancaZaHodinu * require('./rise').nasobokUdalosti(st.stanica))) return;   // väčšia ríša = viac žiadostí
  const nedavne = new Set(db.prepare('SELECT udalost FROM sprava_udalosti WHERE stanica = ? AND vznik > ?').all(st.stanica, t - 72 * HODINA_SKUT()).map(r => r.udalost));
  const mozne = U.udalosti.filter(u => u.vaha > 0 && !nedavne.has(u.id) && splna(st, u, e));
  if (!mozne.length) return;
  let r = kocky.medzi([1, mozne.reduce((a, u) => a + u.vaha, 0)]);
  const u = mozne.find(x => (r -= x.vaha) <= 0);
  spustUdalost(st.stanica, u.id, t);
}
function spustUdalost(stanica, id, t = cas.teraz()) {
  const u = S().udalostiPodlaId[id];
  db.prepare('INSERT INTO sprava_udalosti (stanica, udalost, vznik, lehota) VALUES (?, ?, ?, ?)').run(stanica, id, t, S().udalosti.lehota);
  historia(stanica, 'udalost', null, `Nová situácia: ${u.nazov}.`, t);
}
// Skóre možnosti podľa hodnôt rady (tak rozhoduje NPC vodca alebo rada v zastúpení).
function skoreMoznosti(stanica, v, rozpocet) {
  const k = konfig(stanica), vodca = vodcaStanice(stanica);
  const pref = vodca.startsWith('npc:') ? k.rada.find(r => ktoNpc(r.npc) === vodca)?.preferencie : null;
  const prefy = pref ? [pref] : k.rada.length ? k.rada.map(r => r.preferencie) : [{ spokojnost: 1, bezpecnost: 1 }];   // osada bez NPC rady
  if (v.vyzaduje?.rozpocet > rozpocet) return -Infinity;
  let s = 0;
  for (const p of prefy) for (const [h, d] of Object.entries(v.dosledky.hodnoty || {})) s += d * (p[h] || 0) / prefy.length;
  s += (v.dosledky.hodnoty?.spokojnost || 0) * 0.5 + (v.dosledky.obyvatelia || 0) * 0.5 - (v.dosledky.rozpocet < 0 ? -v.dosledky.rozpocet / 20 : 0);
  return s;
}
function vyries(st, u, volbaId, t = cas.teraz(), kto = null) {
  const def = S().udalostiPodlaId[u.udalost];
  let v = def.moznosti.find(m => m.id === volbaId);
  if (!v) v = [...def.moznosti].sort((a, b) => skoreMoznosti(st.stanica, b, st.rozpocet) - skoreMoznosti(st.stanica, a, st.rozpocet))[0];
  if (v.vyzaduje?.rozpocet > st.rozpocet) return { chyba: `Na to nemá stanica v pokladnici dosť (treba ${v.vyzaduje.rozpocet} 💰).` };
  const ok = db.prepare("UPDATE sprava_udalosti SET stav = 'vyriesena', volba = ?, rozhodol = ? WHERE id = ? AND stav = 'otvorena'").run(v.id, kto || 'rada', u.id);
  if (!ok.changes) return { chyba: 'O tejto situácii už niekto rozhodol.' };
  const d = v.dosledky;
  for (const [h, x] of Object.entries(d.hodnoty || {})) st.hodnoty[h] = obmedz(st.hodnoty[h] + x);
  for (const [z, x] of Object.entries(d.zasoby || {})) st.zasoby[z] = Math.max(0, st.zasoby[z] + x);
  st.rozpocet = Math.max(0, st.rozpocet + (d.rozpocet || 0));
  st.obyvatelia = Math.max(10, st.obyvatelia + (d.obyvatelia || 0));
  if (d.docasne) st.docasne.push({ nazov: d.docasne.nazov, efekty: d.docasne.efekty, do: t + d.docasne.hodin * HODINA() });
  const kdo = kto ? menoKto(kto) : `${menoKto(vodcaStanice(st.stanica))} (rada v zastúpení)`;
  historia(st.stanica, 'rozhodnutie', kto, `${def.nazov}: ${kdo} rozhodol – „${v.text}“.`, t);
  if (d.zosadVodcu) zosadVodcu(st.stanica, t);
  if (d.nasleduje && kocky.sanca(d.nasleduje.sanca / 100)) spustUdalost(st.stanica, d.nasleduje.udalost, t);
  return { ok: true, text: v.text };
}

// ---------- Vodca, rada, funkcie ----------
const vodcaStanice = stanica => db.prepare("SELECT kto FROM sprava_funkcie WHERE stanica = ? AND funkcia = 'vodca'").get(stanica)?.kto;
const clenoviaRady = stanica => db.prepare('SELECT kto FROM sprava_rada WHERE stanica = ? ORDER BY od, kto').all(stanica).map(r => r.kto).filter(zije);
// Nástupca: člen rady s najväčšou podporou ostatných NPC v rade (hráč aj NPC).
// NPC podporí kandidáta, ktorého pozná alebo s ktorým zdieľa hodnoty; hráča podľa vzťahu s ním.
function podpora(stanica, kandidat, okrem) {
  const k = konfig(stanica), pref = id => k.rada.find(r => r.npc === id)?.preferencie || {};
  let za = 0;
  for (const m of clenoviaRady(stanica)) {
    if (!m.startsWith('npc:') || m === okrem) continue;
    if (m === kandidat) { za++; continue; }
    const id = m.slice(4);
    let skore = 0;
    if (kandidat.startsWith('hrac:')) {
      skore = (db.prepare('SELECT hodnota FROM npc_vztahy WHERE hrac_id = ? AND npc = ?').get(Number(kandidat.slice(5)), id)?.hodnota || 0) / 20;
      // Záväzok z vydierania: musí podporiť vydierača.
      if (db.prepare('SELECT 1 FROM moc_zavazky WHERE kto = ? AND hrac_id = ? AND stanica = ? AND do > ?').get(m, Number(kandidat.slice(5)), stanica, cas.teraz())) skore = 99;
    }
    else {
      const c = kandidat.slice(4), a = pref(id), b = pref(c);
      skore = Object.keys(a).reduce((x, h) => x + a[h] * (b[h] || 0), 0) / 3 + (data.npcPodlaId[id].vztahy.some(v => v.npc === c) ? 1 : 0);
    }
    if (skore >= 1) za++;
  }
  return za;
}
function nahradnyVodca(stanica, okrem) {
  const poradie = konfig(stanica).rada.map(r => ktoNpc(r.npc));
  const kandidati = clenoviaRady(stanica).filter(k => k !== okrem && zije(k));
  return kandidati.map(k => ({ k, za: podpora(stanica, k, okrem), i: poradie.includes(k) ? poradie.indexOf(k) : 99 }))
    .sort((a, b) => b.za - a.za || a.i - b.i)[0]?.k;
}
// Vodca odstúpi sám (hráč tlačidlom). Nástupcu vyberie podpora v rade.
function odstupVodcu(p) {
  const stanica = p.obcan;
  if (!stanica || vodcaStanice(stanica) !== ktoHrac(p.hrac_id)) return { chyba: 'Nie si vodca tejto stanice.' };
  const novy = nahradnyVodca(stanica, ktoHrac(p.hrac_id));
  if (!novy) return { chyba: 'Nie je nikto, kto by stanicu prevzal.' };
  nastavVodcu(stanica, novy);
  historia(stanica, 'vodca', ktoHrac(p.hrac_id), `${p.meno} odstúpil z čela stanice. Vedenie prevzal ${menoKto(novy)}.`);
  return { ok: true, sprava: `Odstúpil si. Stanicu vedie ${menoKto(novy)}.` };
}
function nastavVodcu(stanica, kto, t = cas.teraz()) {
  db.prepare("INSERT INTO sprava_funkcie VALUES (?, 'vodca', ?, ?) ON CONFLICT (stanica, funkcia) DO UPDATE SET kto = excluded.kto, od = excluded.od").run(stanica, kto, t);
  // Nový vodca nemôže zároveň zastávať inú funkciu.
  db.prepare("DELETE FROM sprava_funkcie WHERE stanica = ? AND funkcia != 'vodca' AND kto = ?").run(stanica, kto);
  if (kto?.startsWith('hrac:')) require('./uspechy').udalost(Number(kto.slice(5)), 'vodca');
}
function zosadVodcu(stanica, t = cas.teraz(), dovod = 'odstúpil pod tlakom') {
  const stary = vodcaStanice(stanica), novy = nahradnyVodca(stanica, stary);
  if (!novy) return null;
  nastavVodcu(stanica, novy, t);
  historia(stanica, 'vodca', null, `${menoKto(stary)} ${dovod}. Stanicu vedie ${menoKto(novy)}.`, t);
  return novy;
}
// Mŕtvy alebo nezvestný NPC vodca: nastúpi ďalší z rady.
function skontrolujVodcu(stanica) {
  const v = vodcaStanice(stanica);
  if (v && !zije(v)) {
    const novy = nahradnyVodca(stanica, v);
    if (novy) { nastavVodcu(stanica, novy); historia(stanica, 'vodca', null, `${menoKto(v)} už nemôže viesť stanicu. Vedenie prevzal ${menoKto(novy)}.`); }
  }
  for (const f of db.prepare("SELECT * FROM sprava_funkcie WHERE stanica = ? AND funkcia != 'vodca'").all(stanica))
    if (!zije(f.kto)) db.prepare('DELETE FROM sprava_funkcie WHERE stanica = ? AND funkcia = ?').run(stanica, f.funkcia);
}

function funkcieHraca(stanica, hracId) {
  const k = ktoHrac(hracId);
  const f = db.prepare('SELECT funkcia FROM sprava_funkcie WHERE stanica = ? AND kto = ?').all(stanica, k).map(r => r.funkcia);
  if (db.prepare('SELECT 1 FROM sprava_rada WHERE stanica = ? AND kto = ?').get(stanica, k)) f.push('rada');
  return f;
}
function pravaHraca(p, stanica) {
  // Vodca ríše má na členských staniciach práva vodcu.
  if (require('./rise').vediemRisu(p, stanica)) return [...new Set(S().funkciePodlaId.vodca.prava)];
  if (p.obcan !== stanica) return [];
  return [...new Set(funkcieHraca(stanica, p.hrac_id).flatMap(f => S().funkciePodlaId[f].prava))];
}
function smie(p, stanica, pravo, oblast) {
  const pr = pravaHraca(p, stanica);
  return pr.includes(pravo) || (oblast && pr.includes(`${pravo}:${oblast}`));
}

// ---------- Vplyv a občianstvo ----------
function vplyv(hracId, stanica) { return db.prepare('SELECT hodnota FROM sprava_vplyv WHERE hrac_id = ? AND stanica = ?').get(hracId, stanica)?.hodnota || 0; }
function pridajVplyv(hracId, stanica, n, bezStropu = false) {
  const den = new Date(cas.teraz()).toISOString().slice(0, 10);
  db.prepare("INSERT OR IGNORE INTO sprava_vplyv (hrac_id, stanica) VALUES (?, ?)").run(hracId, stanica);
  const r = db.prepare('SELECT * FROM sprava_vplyv WHERE hrac_id = ? AND stanica = ?').get(hracId, stanica);
  const dnes = r.den === den ? r.dnes : 0;
  const pridat = bezStropu ? n : Math.max(0, Math.min(n, P().vplyv.maxZaDen - dnes));
  db.prepare('UPDATE sprava_vplyv SET hodnota = hodnota + ?, den = ?, dnes = ? WHERE hrac_id = ? AND stanica = ?').run(pridat, den, dnes + pridat, hracId, stanica);
  require('./clenstvo').zaVplyv(hracId, stanica, pridat);   // člen frakcie si tým zlepšuje aj reputáciu
  return pridat;
}

function zmenObcianstvo(p) {
  const stanica = p.stanica;
  if (!konfig(stanica)) return { chyba: 'Táto stanica občianstvo neudeľuje.' };
  if (p.obcan === stanica) return { chyba: 'Tu už si občan.' };
  const k = P().obcianstvo.zmenaKazdychHodin;
  if (p.obcan_cas && cas.teraz() - p.obcan_cas < k * HODINA_SKUT()) return { chyba: `Občianstvo sa dá meniť najviac raz za ${k} hodín.` };
  return db.transakcia(() => {
    const stara = p.obcan;
    if (stara && konfig(stara)) opustiFunkcie(stara, p);
    db.prepare('UPDATE postavy SET obcan = ?, obcan_cas = ? WHERE hrac_id = ?').run(stanica, cas.teraz(), p.hrac_id);
    historia(stanica, 'obcan', ktoHrac(p.hrac_id), `${p.meno} sa stal občanom stanice.`);
    return { ok: true, sprava: `Si občanom stanice ${nazovStanice(stanica)}. Vplyv získaš darmi a pomocou stanici.` };
  });
}
function opustiFunkcie(stanica, p) {
  const k = ktoHrac(p.hrac_id);
  const bolVodca = vodcaStanice(stanica) === k;
  db.prepare("DELETE FROM sprava_funkcie WHERE stanica = ? AND kto = ? AND funkcia != 'vodca'").run(stanica, k);
  db.prepare('DELETE FROM sprava_rada WHERE stanica = ? AND kto = ?').run(stanica, k);
  if (bolVodca) zosadVodcu(stanica);
  historia(stanica, 'rada', k, `${p.meno} opustil radu stanice.`);
}

function vstupDoRady(p) {
  const stanica = p.obcan, R = P().rada;
  if (!stanica || !konfig(stanica)) return { chyba: 'Najprv sa staň občanom niektorej stanice.' };
  aktualizuj(stanica);
  if (funkcieHraca(stanica, p.hrac_id).includes('rada')) return { chyba: 'V rade už si.' };
  const zaHodnost = require('./clenstvo').radaZaHodnost(p.hrac_id, stanica);   // radca frakcie nepotrebuje vplyv
  if (!zaHodnost && vplyv(p.hrac_id, stanica) < R.vplyvNaVstup) return { chyba: `Do rady treba vplyv ${R.vplyvNaVstup} (máš ${Math.floor(vplyv(p.hrac_id, stanica))}).` };
  if (clenoviaRady(stanica).length >= R.maxClenov) return { chyba: 'Rada je plná.' };
  db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, ktoHrac(p.hrac_id), cas.teraz());
  historia(stanica, 'rada', ktoHrac(p.hrac_id), `${p.meno} vstúpil do rady stanice.`);
  return { ok: true, sprava: 'Si členom rady. Môžeš navrhovať zákony a hlasovať.' };
}
function odstupZRady(p) {
  if (!p.obcan || !funkcieHraca(p.obcan, p.hrac_id).includes('rada')) return { chyba: 'Nie si v rade.' };
  return db.transakcia(() => { opustiFunkcie(p.obcan, p); return { ok: true, sprava: 'Odstúpil si z rady.' }; });
}

function menuj(p, funkcia, kto) {
  const stanica = p.obcan;
  if (!stanica || !smie(p, stanica, 'menovanie')) return { chyba: 'Funkcie menuje len vodca stanice.' };
  const f = S().funkciePodlaId[funkcia];
  if (!f || ['vodca', 'rada'].includes(funkcia)) return { chyba: 'Takú funkciu nemožno menovať.' };
  return db.transakcia(() => {
    if (!kto) {
      const stary = db.prepare('SELECT kto FROM sprava_funkcie WHERE stanica = ? AND funkcia = ?').get(stanica, funkcia);
      if (!stary) return { chyba: 'Funkcia je neobsadená.' };
      db.prepare('DELETE FROM sprava_funkcie WHERE stanica = ? AND funkcia = ?').run(stanica, funkcia);
      historia(stanica, 'funkcia', ktoHrac(p.hrac_id), `${p.meno} odvolal ${menoKto(stary.kto)} z funkcie ${f.nazov}.`);
      return { ok: true, sprava: 'Funkcia je voľná.' };
    }
    if (!clenoviaRady(stanica).includes(kto)) return { chyba: 'Menovať sa dá len člen rady.' };
    if (kto === vodcaStanice(stanica)) return { chyba: 'Vodca nemôže zastávať ďalšiu funkciu.' };
    if (db.prepare("SELECT 1 FROM sprava_funkcie WHERE stanica = ? AND kto = ? AND funkcia != 'vodca'").get(stanica, kto)) return { chyba: 'Tento človek už má inú funkciu.' };
    db.prepare('INSERT INTO sprava_funkcie VALUES (?, ?, ?, ?) ON CONFLICT (stanica, funkcia) DO UPDATE SET kto = excluded.kto, od = excluded.od').run(stanica, funkcia, kto, cas.teraz());
    historia(stanica, 'funkcia', ktoHrac(p.hrac_id), `${p.meno} vymenoval ${menoKto(kto)} za: ${f.nazov}.`);
    return { ok: true, sprava: `${menoKto(kto)} je ${f.nazov.toLowerCase()}.` };
  });
}

// ---------- Návrhy a hlasovanie ----------
function volici(stanica, forma) {
  const f = S().formyPodlaId[forma];
  const rada = clenoviaRady(stanica);
  if (f.volici !== 'obcania') return rada;
  const obcania = db.prepare('SELECT hrac_id FROM postavy WHERE obcan = ?').all(stanica).map(r => ktoHrac(r.hrac_id));
  return [...new Set([...rada, ...obcania])];
}
// Zmena hodnôt, ktorú návrh spôsobí (nová možnosť − súčasná).
function zmenaHodnot(stanica, typ, obsah) {
  const d = {};
  const pridaj = (h, z) => { for (const [k, v] of Object.entries(h || {})) d[k] = (d[k] || 0) + v * z; };
  if (typ === 'zakon') { pridaj(moznost(obsah.oblast, obsah.zakon).hodnoty, 1); pridaj(moznost(obsah.oblast, zakonyStanice(stanica)[obsah.oblast]).hodnoty, -1); }
  if (typ === 'ustava') { pridaj(S().formyPodlaId[obsah.forma].hodnoty, 1); pridaj(S().formyPodlaId[nacitajRiadok(stanica).forma].hodnoty, -1); }
  return d;
}
// Ako hlasuje NPC: hodnoty, ktoré mu záležia + postoj k vedeniu + vzťah k navrhovateľovi. Vráti aj dôvod.
function hlasNpc(stanica, npcId, navrh) {
  const k = konfig(stanica), pref = k.rada.find(r => r.npc === npcId)?.preferencie || {};
  const n = data.npcPodlaId[npcId], obsah = JSON.parse(navrh.obsah);
  let s = 0, dovod = '';
  if (navrh.typ === 'vodca') {
    const vodca = vodcaStanice(stanica);
    if (obsah.kandidat === ktoNpc(npcId)) return { hlas: 1, dovod: 'volí sám seba' };
    if (vodca === ktoNpc(npcId)) return { hlas: -1, dovod: 'nechce sa vzdať vedenia' };
    s = -(n.politika.vedenie || 0) * 1.5;
    dovod = s < 0 ? 'je verný súčasnému vedeniu' : 'chce zmenu vo vedení';
    if (obsah.kandidat.startsWith('hrac:')) {
      const v = db.prepare('SELECT hodnota FROM npc_vztahy WHERE hrac_id = ? AND npc = ?').get(Number(obsah.kandidat.slice(5)), npcId)?.hodnota || 0;
      s += v / 20;
      if (Math.abs(v) >= 20) dovod = v > 0 ? 'dôveruje kandidátovi' : 'kandidátovi neverí';
    } else if (n.vztahy.some(x => x.npc === obsah.kandidat.slice(4))) { s += 2; dovod = 'kandidáta dobre pozná'; }
  } else {
    const d = zmenaHodnot(stanica, navrh.typ, obsah);
    let naj = null;
    for (const [h, v] of Object.entries(d)) {
      const prinos = v * (pref[h] || 0) / 4;
      s += prinos;
      if (!naj || Math.abs(prinos) > Math.abs(naj.prinos)) naj = { h, v, prinos };
    }
    if (naj && naj.prinos) dovod = `${naj.v > 0 ? 'zvýši' : 'zníži'} ${S().hodnoty.hodnoty.find(x => x.id === naj.h).nazov.toLowerCase()}`;
    // Návrh od vodcu: lojálni ho podporia, opozícia nie. Návrh od hráča: vzťah s ním.
    if (navrh.navrhol === vodcaStanice(stanica)) s += (n.politika.vedenie || 0) * 0.75;
    if (navrh.navrhol.startsWith('hrac:')) s += (db.prepare('SELECT hodnota FROM npc_vztahy WHERE hrac_id = ? AND npc = ?').get(Number(navrh.navrhol.slice(5)), npcId)?.hodnota || 0) / 25;
  }
  const prah = P().npcHlasovanie.prah;
  return { hlas: s >= prah ? 1 : s <= -prah ? -1 : 0, dovod: dovod || 'nemá jasný názor' };
}

function navrhni(p, b) {
  const stanica = p.obcan;
  if (!stanica || !smie(p, stanica, 'navrh')) return { chyba: 'Návrhy podávajú len členovia rady.' };
  const clen = require('./rise').clenstvo(stanica);
  if (clen && ['zakon', 'ustava'].includes(b.typ)) return { chyba: `Zákony tejto stanice určuje hlavná stanica ríše (${nazovStanice(clen.hlavna)}).` };
  aktualizuj(stanica);
  const st = nacitajRiadok(stanica), k = ktoHrac(p.hrac_id);
  let typ = b.typ, obsah, text;
  if (typ === 'zakon') {
    const o = S().zakonyPodlaId[b.oblast];
    if (!o || o.id === 'ustava') return { chyba: 'Neznáma oblasť zákona.' };
    const m = moznost(o.id, b.zakon);
    if (!m) return { chyba: 'Neznámy zákon.' };
    if (zakonyStanice(stanica)[o.id] === m.id) return { chyba: 'Tento zákon už platí.' };
    obsah = { oblast: o.id, zakon: m.id }; text = `${o.nazov}: ${m.nazov}`;
  } else if (typ === 'ustava') {
    const f = S().formyPodlaId[b.forma];
    if (!f) return { chyba: 'Neznáma forma vlády.' };
    if (st.forma === f.id) return { chyba: 'Stanica už má túto formu vlády.' };
    obsah = { oblast: 'ustava', forma: f.id }; text = `Zmena ústavy: ${f.nazov}`;
  } else if (typ === 'vodca') return { chyba: 'Vodca sa nevolí. Miesto sa uvoľní len jeho smrťou alebo odstúpením.' };
  else return { chyba: 'Neznámy typ návrhu.' };
  // Ochrana: jeden otvorený návrh v oblasti, strop návrhov na hráča.
  const otvorene = db.prepare("SELECT obsah, navrhol FROM sprava_navrhy WHERE stanica = ? AND stav = 'hlasuje'").all(stanica);
  if (otvorene.some(n => JSON.parse(n.obsah).oblast === obsah.oblast)) return { chyba: 'O tejto oblasti sa už hlasuje.' };
  if (otvorene.filter(n => n.navrhol === k).length >= P().rada.maxNavrhovHraca) return { chyba: `Naraz môžeš mať najviac ${P().rada.maxNavrhovHraca} návrhy.` };
  return db.transakcia(() => {
    const t = cas.teraz();
    const id = Number(db.prepare('INSERT INTO sprava_navrhy (stanica, typ, obsah, navrhol, cas, koniec) VALUES (?, ?, ?, ?, ?, ?)')
      .run(stanica, typ, JSON.stringify(obsah), k, t, t + P().hlasovanie.hodin * HODINA_SKUT()).lastInsertRowid);
    historia(stanica, 'navrh', k, `${p.meno} podal návrh: ${text}.`);
    db.prepare('INSERT INTO sprava_hlasy VALUES (?, ?, 1, ?, ?)').run(id, k, 'navrhovateľ', t);
    hlasujuNpc(stanica, id);
    const v = uzavri(id, false);
    return { ok: true, sprava: v ? `Hlasovanie skončilo: ${v}.` : 'Návrh je podaný, rada hlasuje.' };
  });
}
function hlasujuNpc(stanica, navrhId) {
  const n = db.prepare('SELECT * FROM sprava_navrhy WHERE id = ?').get(navrhId);
  for (const k of volici(stanica, nacitajRiadok(stanica).forma).filter(x => x.startsWith('npc:'))) {
    const h = hlasNpc(stanica, k.slice(4), n);
    db.prepare('INSERT OR IGNORE INTO sprava_hlasy VALUES (?, ?, ?, ?, ?)').run(navrhId, k, h.hlas, h.dovod, cas.teraz());
  }
}
function hlasuj(p, navrhId, hlas) {
  hlas = Number(hlas);
  if (![1, 0, -1].includes(hlas)) return { chyba: 'Hlas: za, proti alebo zdržať sa.' };
  const n = db.prepare('SELECT * FROM sprava_navrhy WHERE id = ?').get(Number(navrhId));
  if (!n || n.stav !== 'hlasuje') return { chyba: 'O tomto návrhu sa už nehlasuje.' };
  aktualizuj(n.stanica);
  const k = ktoHrac(p.hrac_id);
  if (p.obcan !== n.stanica || !volici(n.stanica, nacitajRiadok(n.stanica).forma).includes(k)) return { chyba: 'Nemáš právo hlasovať o tomto návrhu.' };
  return db.transakcia(() => {
    const r = db.prepare('INSERT OR IGNORE INTO sprava_hlasy VALUES (?, ?, ?, NULL, ?)').run(n.id, k, hlas, cas.teraz());
    if (!r.changes) return { chyba: 'Už si hlasoval.' };
    const v = uzavri(n.id, false);
    return { ok: true, sprava: v ? `Hlasovanie skončilo: ${v}.` : 'Hlas je zapísaný.' };
  });
}
// Uzavrie hlasovanie, keď hlasovali všetci alebo uplynul čas. Stav ide len dopredu (podmienený UPDATE).
function uzavri(navrhId, casVyprsal, stHotovy) {
  const n = db.prepare('SELECT * FROM sprava_navrhy WHERE id = ?').get(navrhId);
  if (!n || n.stav !== 'hlasuje') return null;
  const st = stHotovy || nacitajRiadok(n.stanica);
  const f = S().formyPodlaId[st.forma], obsah = JSON.parse(n.obsah);
  const vol = volici(n.stanica, st.forma);
  const hlasy = db.prepare('SELECT * FROM sprava_hlasy WHERE navrh = ?').all(n.id).filter(h => vol.includes(h.volic));
  if (!casVyprsal && hlasy.length < vol.length) return null;
  const za = hlasy.filter(h => h.hlas === 1).length, proti = hlasy.filter(h => h.hlas === -1).length;
  const potreba = n.typ === 'zakon' ? f.vacsina : n.typ === 'ustava' ? f.zmenaUstavy : f.zmenaVodcu;
  const vodca = vodcaStanice(n.stanica), hlasVodcu = hlasy.find(h => h.volic === vodca)?.hlas;
  let stav, dovod;
  if (hlasy.length < vol.length * f.kvorum) { stav = 'neplatny'; dovod = 'nehlasovalo dosť členov'; }
  else if (!(za + proti) || (potreba <= 0.5 ? za <= (za + proti) * potreba : za < (za + proti) * potreba)) { stav = 'zamietnuty'; dovod = `${za} za, ${proti} proti (treba ${Math.round(potreba * 100)} %)`; }
  else if (f.vodcaRozhoduje && n.typ !== 'vodca' && hlasVodcu !== 1) { stav = 'zamietnuty'; dovod = 'vodca nesúhlasil (autokracia)'; }
  else if (f.veto && n.typ === 'zakon' && hlasVodcu === -1 && n.navrhol !== vodca) { stav = 'vetovany'; dovod = `${menoKto(vodca)} použil veto`; }
  else { stav = 'prijaty'; dovod = `${za} za, ${proti} proti`; }
  const zmena = db.prepare("UPDATE sprava_navrhy SET stav = ?, vysledok = ? WHERE id = ? AND stav = 'hlasuje'").run(stav, JSON.stringify({ za, proti, zdrzali: hlasy.length - za - proti, dovod }), n.id);
  if (!zmena.changes) return null;
  const t = Math.min(cas.teraz(), Math.max(n.koniec, n.cas));
  const nazov = n.typ === 'zakon' ? `${S().zakonyPodlaId[obsah.oblast].nazov}: ${moznost(obsah.oblast, obsah.zakon).nazov}`
    : n.typ === 'ustava' ? `ústava – ${S().formyPodlaId[obsah.forma].nazov}` : `vodca ${menoKto(obsah.kandidat)}`;
  if (stav === 'prijaty') {
    if (n.typ === 'zakon') db.prepare('UPDATE sprava_zakony SET zakon = ?, od = ? WHERE stanica = ? AND oblast = ?').run(obsah.zakon, t, n.stanica, obsah.oblast);
    if (n.typ === 'ustava') { st.forma = obsah.forma; if (!stHotovy) uloz(st); }
    // Zákony hlavnej stanice platia v celej ríši.
    if (n.typ === 'zakon') require('./rise').rozsirZakon(n.stanica, obsah.oblast, obsah.zakon, null, t);
    if (n.typ === 'ustava') require('./rise').rozsirZakon(n.stanica, null, null, obsah.forma, t);
    if (n.typ === 'vodca') nastavVodcu(n.stanica, obsah.kandidat, t);
    // Hlasujúcim hráčom, ktorí boli na víťaznej strane, pribudne vplyv.
    for (const h of hlasy) if (h.volic.startsWith('hrac:') && h.hlas === 1) pridajVplyv(Number(h.volic.slice(5)), n.stanica, P().vplyv.zaRozhodnutie);
  }
  const slovo = { prijaty: 'PRIJATÝ', zamietnuty: 'ZAMIETNUTÝ', vetovany: 'VETOVANÝ', neplatny: 'NEPLATNÝ' }[stav];
  historia(n.stanica, 'hlasovanie', null, `Návrh „${nazov}“ ${slovo} (${dovod}).`, t);
  return `${slovo.toLowerCase()} – ${dovod}`;
}

// ---------- Rozpočet, dary, stavby ----------
function daruj(p, naboje) {
  const stanica = p.stanica;
  naboje = Math.floor(Number(naboje));
  if (!konfig(stanica)) return { chyba: 'Tu nie je komu darovať.' };
  if (!(naboje >= 1)) return { chyba: 'Zadaj počet nábojov.' };
  return db.transakcia(() => {
    aktualizuj(stanica);
    const z = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(naboje, p.hrac_id, naboje);
    if (!z.changes) return { chyba: 'Nemáš toľko nábojov.' };
    db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet + ? WHERE stanica = ?').run(naboje, stanica);
    const v = p.obcan === stanica ? pridajVplyv(p.hrac_id, stanica, naboje * P().vplyv.zaNaboje) : 0;
    historia(stanica, 'dar', ktoHrac(p.hrac_id), `${p.meno} daroval pokladnici ${naboje} 💰.`);
    return { ok: true, sprava: `Daroval si ${naboje} 💰.${v ? ` Vplyv +${zaokr(v)}.` : p.obcan !== stanica ? ' (Vplyv získavaš len na svojej stanici.)' : ' (Dnes už ďalší vplyv nezískaš.)'}` };
  });
}
// Ktoré suroviny stanica potrebuje na stavby (len tie sa dajú darovať do skladu).
const potrebneSuroviny = () => new Set(S().stavby.flatMap(s => s.urovne.flatMap(u => Object.keys(u.suroviny))));
function darujSuroviny(p, predmetId, n) {
  const stanica = p.stanica;
  if (!konfig(stanica)) return { chyba: 'Tu nie je komu darovať.' };
  const inventar = require('./inventar');
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš.' };
  if (!potrebneSuroviny().has(r.definicia)) return { chyba: 'Toto stanica na stavby nepotrebuje.' };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || 1)));
  return db.transakcia(() => {
    aktualizuj(stanica);
    if (inventar.def(r.definicia).stack) inventar.odoberRiadok(r, n);
    else db.prepare('DELETE FROM predmety WHERE id = ? AND hrac_id = ?').run(r.id, p.hrac_id);
    const st = nacitajRiadok(stanica);
    st.sklad[r.definicia] = (st.sklad[r.definicia] || 0) + n;
    db.prepare('UPDATE sprava_stanice SET sklad = ? WHERE stanica = ?').run(JSON.stringify(st.sklad), stanica);
    const hodnota = inventar.def(r.definicia).cena * n;
    const v = p.obcan === stanica ? pridajVplyv(p.hrac_id, stanica, hodnota * P().vplyv.zaSurovinu) : 0;
    historia(stanica, 'dar', ktoHrac(p.hrac_id), `${p.meno} daroval do skladu: ${inventar.def(r.definicia).nazov} ×${n}.`);
    return { ok: true, sprava: `Darované do skladu stanice.${v ? ` Vplyv +${zaokr(v)}.` : ''}` };
  });
}

// Cena ďalšej úrovne stavby; chýbajúce suroviny sa dajú dokúpiť od karaván za dvojnásobok ceny.
function cenaStavby(st, stavbaId) {
  const s = S().stavbyPodlaId[stavbaId], r = stavbyStanice(st.stanica)[stavbaId];
  const u = s.urovne[r.uroven];
  if (!u) return null;
  let dokupit = 0;
  const chyba = {};
  for (const [id, n] of Object.entries(u.suroviny)) {
    const ch = Math.max(0, n - (st.sklad[id] || 0));
    if (ch) { chyba[id] = ch; dokupit += ch * data.predmetyPodlaId[id].cena * 2; }
  }
  return { uroven: r.uroven + 1, ...u, chyba, dokupit, spolu: u.naboje + dokupit };
}
function zacniStavbu(stanica, stavbaId, kto, dokupit, t = cas.teraz(), stHotovy) {
  const st = stHotovy || nacitajRiadok(stanica);
  const s = S().stavbyPodlaId[stavbaId];
  if (!s) return { chyba: 'Neznáma stavba.' };
  const r = stavbyStanice(stanica)[stavbaId];
  if (r.stavia_do > 0) return { chyba: 'Táto stavba sa už stavia.' };
  const c = cenaStavby(st, stavbaId);
  if (!c) return { chyba: 'Stavba má najvyššiu úroveň.' };
  if (Object.keys(c.chyba).length && !dokupit) return { chyba: 'V sklade chýbajú suroviny. Daruj ich alebo ich dokúp od karaván.' };
  const cena = dokupit ? c.spolu : c.naboje;
  if (st.rozpocet < cena) return { chyba: `V pokladnici chýbajú náboje (treba ${cena} 💰, je ${st.rozpocet}).` };
  const ok = db.prepare('UPDATE sprava_stavby SET stavia_do = ? WHERE stanica = ? AND stavba = ? AND stavia_do = 0').run(t + c.hodin * HODINA(), stanica, stavbaId);
  if (!ok.changes) return { chyba: 'Táto stavba sa už stavia.' };
  st.rozpocet -= cena;
  for (const [id, n] of Object.entries(c.suroviny)) { st.sklad[id] = Math.max(0, (st.sklad[id] || 0) - n); if (!st.sklad[id]) delete st.sklad[id]; }
  if (!stHotovy) uloz(st);
  historia(stanica, 'stavba', kto, `${menoKto(kto)} spustil stavbu: ${s.nazov} ${c.uroven} (${cena} 💰, ${c.hodin} h).`, t);
  return { ok: true, sprava: `Stavba ${s.nazov} ${c.uroven} sa začala, potrvá ${c.hodin} h.` };
}
function stavba(p, stavbaId, dokupit) {
  const stanica = p.obcan;
  if (!stanica || !smie(p, stanica, 'stavba')) return { chyba: 'Stavby spúšťa vodca, zástupca alebo správca ekonomiky.' };
  aktualizuj(stanica);
  return db.transakcia(() => zacniStavbu(stanica, stavbaId, ktoHrac(p.hrac_id), !!dokupit));
}
// NPC vodca: keď nejaká zásoba dochádza, postaví zdroj. Inak stavbu, ktorá najviac sedí jeho hodnotám. Necháva si rezervu.
function npcInvestuje(st, t) {
  const vodca = vodcaStanice(st.stanica);
  if (!vodca?.startsWith('npc:')) return;
  if (db.prepare('SELECT 1 FROM sprava_stavby WHERE stanica = ? AND stavia_do > 0').get(st.stanica)) return;
  const pref = konfig(st.stanica).rada.find(r => ktoNpc(r.npc) === vodca)?.preferencie || {};
  const zdroj = { jedlo: 'farmy', voda: 'vodne_filtre', energia: 'generator' };
  let kandidati = ZASOBY.filter(z => dniZasob(st, z) < 3).map(z => zdroj[z]);
  if (!kandidati.length) kandidati = [...S().stavby].sort((a, b) => {
    const sk = s => Object.entries(s.urovne[0].hodnoty).reduce((x, [h, v]) => x + v * (pref[h] || 0), 0);
    return sk(b) - sk(a);
  }).map(s => s.id);
  const nudza = ZASOBY.some(z => dniZasob(st, z) < 3);
  for (const id of kandidati) {
    const c = cenaStavby(st, id);
    if (c && st.rozpocet >= c.spolu + (nudza ? 0 : 60)) { zacniStavbu(st.stanica, id, vodca, true, t, st); return; }   // v núdzi bez rezervy
  }
}

// ---------- Rozhodnutia o udalostiach ----------
function rozhodni(p, udalostId, volba) {
  const u = db.prepare('SELECT * FROM sprava_udalosti WHERE id = ?').get(Number(udalostId));
  if (!u || u.stav !== 'otvorena') return { chyba: 'Táto situácia už je vyriešená.' };
  const def = S().udalostiPodlaId[u.udalost];
  if (!smie(p, u.stanica, 'udalost', def.oblast)) return { chyba: 'O tom rozhoduje vodca, zástupca alebo príslušný minister.' };
  aktualizuj(u.stanica);
  return db.transakcia(() => {
    const st = nacitajRiadok(u.stanica);
    if (!def.moznosti.some(m => m.id === volba)) return { chyba: 'Neznáma možnosť.' };
    const v = vyries(st, u, volba, cas.teraz(), ktoHrac(p.hrac_id));
    if (v.chyba) return v;
    uloz(st);
    pridajVplyv(p.hrac_id, u.stanica, P().vplyv.zaRozhodnutie);
    return { ok: true, sprava: `Rozhodnuté: ${v.text}` };
  });
}

// ---------- Diplomacia ----------
const par = (a, b) => [a, b].sort();
function vztah(a, b) { const [x, y] = par(a, b); return db.prepare('SELECT hodnota FROM sprava_vztahy WHERE a = ? AND b = ?').get(x, y)?.hodnota ?? 0; }
function zmenVztah(a, b, d) {
  const [x, y] = par(a, b);
  const min = dohodyMedzi(a, b).some(d2 => d2.typ === 'neutocenie') ? S().dohodyPodlaId.neutocenie.efekty.minVztah : -100;
  db.prepare('INSERT OR IGNORE INTO sprava_vztahy VALUES (?, ?, 0)').run(x, y);
  db.prepare('UPDATE sprava_vztahy SET hodnota = MAX(?, MIN(100, hodnota + ?)) WHERE a = ? AND b = ?').run(min, d, x, y);
}
const dohodyMedzi = (a, b) => db.prepare("SELECT * FROM sprava_dohody WHERE stav = 'plati' AND ((od = ? AND pre = ?) OR (od = ? AND pre = ?))").all(a, b, b, a);
function navrhniDohodu(p, ciel, typ) {
  const stanica = p.obcan;
  if (!stanica || !smie(p, stanica, 'diplomacia')) return { chyba: 'Diplomaciu vedie vodca, zástupca alebo minister diplomacie.' };
  const d = S().dohodyPodlaId[typ];
  if (!d) return { chyba: 'Neznámy druh dohody.' };
  if (require('./rise').clenstvo(stanica)) return { chyba: 'Diplomaciu ríše vedie hlavná stanica.' };
  if (!konfig(ciel) || ciel === stanica) return { chyba: 'Neznáma stanica.' };
  zaloz(ciel);
  const plati = dohodyMedzi(stanica, ciel);
  const rovnaka = d.obojstranna ? plati.find(x => x.typ === typ) : plati.find(x => x.typ === typ && x.od === stanica);
  if (rovnaka) return { chyba: 'Táto dohoda už platí.' };
  if (plati.some(x => d.vylucuje.includes(x.typ))) return { chyba: `Nedá sa, kým platí: ${plati.filter(x => d.vylucuje.includes(x.typ)).map(x => S().dohodyPodlaId[x.typ].nazov).join(', ')}.` };
  if (db.prepare("SELECT 1 FROM sprava_dohody WHERE stav = 'ponuka' AND od = ? AND pre = ? AND typ = ?").get(stanica, ciel, typ)) return { chyba: 'Túto ponuku si už poslal.' };
  return db.transakcia(() => {
    const k = ktoHrac(p.hrac_id), t = cas.teraz();
    if (!d.obojstranna) {
      db.prepare("INSERT INTO sprava_dohody (od, pre, typ, stav, cas, navrhol) VALUES (?, ?, ?, 'plati', ?, ?)").run(stanica, ciel, typ, t, k);
      zmenVztah(stanica, ciel, d.vztah);
      for (const s of [stanica, ciel]) historia(s, 'diplomacia', k, `${nazovStanice(stanica)} uvalila na ${nazovStanice(ciel)}: ${d.nazov}.`);
      return { ok: true, sprava: `${d.nazov} platí.` };
    }
    const id = Number(db.prepare("INSERT INTO sprava_dohody (od, pre, typ, stav, cas, navrhol) VALUES (?, ?, ?, 'ponuka', ?, ?)").run(stanica, ciel, typ, t, k).lastInsertRowid);
    historia(stanica, 'diplomacia', k, `${p.meno} ponúkol stanici ${nazovStanice(ciel)}: ${d.nazov}.`);
    // Ak cieľ vedie NPC, odpovie hneď podľa vzťahu.
    const vodcaCiela = vodcaStanice(ciel);
    if (vodcaCiela.startsWith('npc:')) {
      const prijme = vztah(stanica, ciel) >= d.minVztah;
      odpovedz(id, prijme, vodcaCiela);
      return { ok: true, sprava: prijme ? `${menoKto(vodcaCiela)} ponuku prijal: ${d.nazov} platí.` : `${menoKto(vodcaCiela)} odmietol – vzťahy sú na to príliš zlé (treba ${d.minVztah}, je ${vztah(stanica, ciel)}).` };
    }
    return { ok: true, sprava: 'Ponuka je odoslaná, čaká na vedenie druhej stanice.' };
  });
}
function odpovedz(id, prijat, kto) {
  const x = db.prepare('SELECT * FROM sprava_dohody WHERE id = ?').get(id);
  const ok = db.prepare("UPDATE sprava_dohody SET stav = ? WHERE id = ? AND stav = 'ponuka'").run(prijat ? 'plati' : 'odmietnuta', id);
  if (!ok.changes) return false;
  const d = S().dohodyPodlaId[x.typ];
  if (prijat) zmenVztah(x.od, x.pre, d.vztah);
  for (const s of [x.od, x.pre]) historia(s, 'diplomacia', kto, `${d.nazov} medzi ${nazovStanice(x.od)} a ${nazovStanice(x.pre)}: ${prijat ? 'PRIJATÁ' : 'odmietnutá'} (${menoKto(kto)}).`);
  return true;
}
function prijmiDohodu(p, id, prijat) {
  const x = db.prepare("SELECT * FROM sprava_dohody WHERE id = ? AND stav = 'ponuka'").get(Number(id));
  if (!x) return { chyba: 'Taká ponuka nie je.' };
  if (!smie(p, x.pre, 'diplomacia')) return { chyba: 'O ponukách rozhoduje vodca, zástupca alebo minister diplomacie tejto stanice.' };
  const d = S().dohodyPodlaId[x.typ];
  if (prijat && dohodyMedzi(x.od, x.pre).some(y => d.vylucuje.includes(y.typ))) return { chyba: 'Teraz platí dohoda, ktorá to vylučuje.' };
  return db.transakcia(() => (odpovedz(x.id, !!prijat, ktoHrac(p.hrac_id)) ? { ok: true, sprava: prijat ? 'Dohoda platí.' : 'Ponuka odmietnutá.' } : { chyba: 'Na ponuku už niekto odpovedal.' }));
}
function zrusDohodu(p, id) {
  const x = db.prepare("SELECT * FROM sprava_dohody WHERE id = ? AND stav = 'plati'").get(Number(id));
  if (!x) return { chyba: 'Taká dohoda neplatí.' };
  const d = S().dohodyPodlaId[x.typ];
  const moja = d.obojstranna ? [x.od, x.pre].find(s => smie(p, s, 'diplomacia')) : (smie(p, x.od, 'diplomacia') ? x.od : null);
  if (!moja) return { chyba: 'Dohodu môže zrušiť len vedenie stanice, ktorá ju uzavrela.' };
  return db.transakcia(() => {
    db.prepare("UPDATE sprava_dohody SET stav = 'zrusena' WHERE id = ? AND stav = 'plati'").run(x.id);
    zmenVztah(x.od, x.pre, d.obojstranna ? -10 : 5);   // porušiť dohodu urazí, zrušiť embargo poteší
    for (const s of [x.od, x.pre]) historia(s, 'diplomacia', ktoHrac(p.hrac_id), `${nazovStanice(moja)} zrušila: ${d.nazov} (${nazovStanice(x.od)} – ${nazovStanice(x.pre)}).`);
    return { ok: true, sprava: 'Dohoda zrušená.' };
  });
}

// ---------- Účinky na hráča (obchod, cesty, korisť) ----------
// Volajú ostatné moduly. Občianstvo a dohody rozhodujú, čo platí pre konkrétneho hráča.
function efektyPre(p, stanica = p.stanica) {
  if (!konfig(stanica)) return { e: {}, cudzinec: false, dohody: [] };
  const st = aktualizuj(stanica) || nacitajRiadok(stanica);
  const { e } = zlozEfekty(st);
  const rise = require('./rise'), h = rise.hlavnaPre(stanica);
  const cudzinec = p.obcan !== stanica && !(h && p.obcan && rise.hlavnaPre(p.obcan) === h);   // občan ríše nie je cudzinec
  // Dohody ríše (embargo, clo…) uzaviera hlavná stanica a platia na všetkých jej staniciach.
  const dohody = cudzinec && p.obcan ? [...dohodyMedzi(stanica, p.obcan), ...(h && h !== stanica ? dohodyMedzi(h, p.obcan).map(d => ({ ...d, od: d.od === h ? stanica : d.od })) : [])] : [];
  return { e, cudzinec, dohody, st };
}
function obchodPre(p, kategoria) {
  const { e, cudzinec, dohody } = efektyPre(p);
  let nakup = (e.cenaNakup || 0), vykup = (e.cenaVykup || 0), clo = 0, zakaz = null;
  if (['zbrane', 'municia'].includes(kategoria)) nakup += e.cenaZbrani || 0;
  if (cudzinec && e.cudzinciObchod === false) zakaz = 'Stanica je uzavretá – cudzinci nesmú k obchodníkovi.';
  for (const d of dohody) {
    const D = S().dohodyPodlaId[d.typ];
    if (d.typ === 'obchodna_dohoda') { nakup += D.efekty.cenaNakup; vykup += D.efekty.cenaVykup; }
    if (d.typ === 'embargo' && d.od === p.stanica) zakaz = `Embargo: občania stanice ${nazovStanice(p.obcan)} tu nesmú obchodovať.`;
    if (d.typ === 'clo' && d.od === p.stanica) clo += D.efekty.clo;
  }
  return { nakup: 1 + (nakup + clo) / 100, vykup: Math.max(0.1, 1 + vykup / 100), clo, dan: e.danZObchodu || 0, zakaz };
}
// Po nákupe: daň a clo idú do pokladnice stanice.
function priNakupe(p, cena, kategoria) {
  const o = obchodPre(p, kategoria);
  const podiel = o.dan / 100 + (o.clo ? o.clo / (100 + o.clo) : 0);
  const doPokladnice = Math.floor(cena * podiel);
  if (doPokladnice > 0) db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet + ? WHERE stanica = ?').run(doPokladnice, p.stanica);
  return doPokladnice;
}
const nasobokSluzby = (p, kluc) => 1 + ((efektyPre(p).e[kluc]) || 0) / 100;
// Daň z koristi: platia občania stanice, kde prieskum začal.
function danZKoristi(hracId, stanica, naboje) {
  const p = require('./postava').nacitaj(hracId);
  if (!konfig(stanica) || p.obcan !== stanica || naboje <= 0) return 0;
  const { e } = efektyPre(p, stanica);
  const dan = Math.floor(naboje * (e.danZKoristi || 0) / 100);
  if (dan > 0) db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet + ? WHERE stanica = ?').run(dan, stanica);
  return dan;
}
// Cesta: úprava DC a času z výstavby tunelov, opevnenia, povinnej služby a aliancie.
function cestaUprava(z, ciel) {
  if (!konfig(z)) return { dc: 0, cas: 1 };
  const ez = zlozEfekty(nacitajRiadok(z)).e, ec = konfig(ciel) ? zlozEfekty(nacitajRiadok(ciel)).e : {};
  let dc = (ez.cestaDc || 0) + (ec.cestaDc || 0);
  if (dohodyMedzi(z, ciel).some(d => d.typ === 'aliancia')) dc += S().dohodyPodlaId.aliancia.efekty.cestaDc;
  return { dc, cas: Math.max(0.4, 1 + (ez.cestaCas || 0) / 100) };
}
function poplatokOdchod(p, ciel) {
  const { e } = efektyPre(p);
  if (p.obcan !== p.stanica || !e.poplatokOdchod) return 0;
  if (dohodyMedzi(p.stanica, ciel).some(d => d.typ === 'volny_pohyb')) return 0;
  return e.poplatokOdchod;
}
function vstupne(p, ciel) {
  if (!konfig(ciel) || p.obcan === ciel) return 0;
  const h = require('./rise').hlavnaPre(ciel);
  if (h && p.obcan && require('./rise').hlavnaPre(p.obcan) === h) return 0;   // vlastná ríša
  const { e } = efektyPre({ ...p, stanica: ciel }, ciel);
  if (!e.vstupne) return 0;
  if (p.obcan && dohodyMedzi(ciel, p.obcan).some(d => d.typ === 'volny_pohyb')) return 0;
  return e.vstupne;
}
const pripisNaboje = (stanica, n) => { if (n > 0 && konfig(stanica)) db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet + ? WHERE stanica = ?').run(n, stanica); };
// Bonusy občanov na domovskej stanici (škola: XP, výskum: výroba).
function bonusObcana(p, kluc) {
  if (!p.obcan || p.obcan !== p.stanica || !konfig(p.stanica)) return 0;
  return zlozEfekty(nacitajRiadok(p.stanica)).e[kluc] || 0;
}

// ---------- Prehľad pre prehliadač ----------
const POPIS_EFEKTOV = {
  cenaNakup: ['ceny u obchodníka', '%'], cenaVykup: ['výkupné ceny', '%'], lekarCena: ['cena ošetrenia', '%'], opravaCena: ['cena opráv', '%'],
  danZKoristi: ['daň z koristi občanov', '%'], danZObchodu: ['z nákupov do pokladnice', '%'], vstupne: ['vstupné pre cudzincov', ' 💰'],
  poplatokOdchod: ['poplatok za odchod', ' 💰'], produkcia: ['produkcia zásob', '%'], spotrebaJedla: ['spotreba jedla', '%'], spotrebaVody: ['spotreba vody', '%'],
  spotrebaEnergie: ['spotreba energie', '%'], prispevky: ['príspevky do pokladnice (na 100 obyv./deň)', ' 💰'], vydavky: ['výdavky (na 100 obyv./deň)', ' 💰'],
  rast: ['prírastok obyvateľov', ' %/deň'], cenaZbrani: ['ceny zbraní a munície', '%'], cestaDc: ['náročnosť ciest (DC)', ''], cestaCas: ['čas ciest', '%'],
  kapacita: ['miesta na bývanie', ''], xp: ['skúsenosti občanov', '%'], vyrobaBonus: ['bonus občanov k výrobe', ''], bezpecnost: ['bezpečnosť', ''],
  povstanieRiziko: ['riziko povstania', ''],
};
function popisEfektov(e) {
  const out = [];
  for (const [k, v] of Object.entries(e || {})) {
    if (k === 'cudzinciObchod') { if (v === false) out.push('cudzinci nesmú obchodovať'); continue; }
    if (k === 'strajkPovoleny') { out.push(v ? 'štrajky sú povolené' : 'štrajky sú zakázané'); continue; }
    const d = POPIS_EFEKTOV[k];
    if (d && v) out.push(`${d[0]} ${v > 0 ? '+' : ''}${v}${d[1]}`);
  }
  return out;
}
const popisHodnot = h => Object.entries(h || {}).filter(([, v]) => v).map(([k, v]) => `${S().hodnoty.hodnoty.find(x => x.id === k)?.nazov || k} ${v > 0 ? '+' : ''}${v}`);
const vysvetliPravo = pravo => S().pravidla.funkcie.filter(f => f.prava.some(x => x === pravo || x.startsWith(pravo + ':'))).map(f => f.nazov);

function prehlad(p, stanica = p.stanica) {
  // Neobsadená stanica (kostra): podmienky obsadenia.
  if (!konfig(stanica) && data.stanicePodlaId[stanica]?.kostra) return require('./obsadenie').prehlad(p, stanica);
  if (!konfig(stanica)) return { chyba: 'Táto stanica nemá správu.' };
  const st = aktualizuj(stanica) || nacitajRiadok(stanica);
  const zakony = zakonyStanice(stanica), stavby = stavbyStanice(stanica);
  const { e, zdroje } = zlozEfekty(st, zakony, stavby);
  const { c, dovody } = ciele(st, zakony, stavby, e);
  const forma = S().formyPodlaId[st.forma], vodca = vodcaStanice(stanica), k = ktoHrac(p.hrac_id);
  const rada = clenoviaRady(stanica);
  const funkcie = db.prepare('SELECT * FROM sprava_funkcie WHERE stanica = ?').all(stanica);
  // Stanica v ríši: zákony, ústavu a diplomaciu určuje hlavná stanica – tu sa nenavrhujú.
  const podRisou = require('./rise').clenstvo(stanica);
  const prava = pravaHraca(p, stanica).filter(x => !podRisou || !['navrh', 'diplomacia'].includes(x));
  const otvoreneNavrhy = db.prepare("SELECT * FROM sprava_navrhy WHERE stanica = ? AND stav = 'hlasuje' ORDER BY id DESC").all(stanica);
  const navrhPre = n => {
    const obsah = JSON.parse(n.obsah), vol = volici(stanica, st.forma);
    const hlasy = db.prepare('SELECT * FROM sprava_hlasy WHERE navrh = ?').all(n.id);
    const nazov = n.typ === 'zakon' ? `${S().zakonyPodlaId[obsah.oblast].nazov}: ${moznost(obsah.oblast, obsah.zakon).nazov}`
      : n.typ === 'ustava' ? `Ústava: ${S().formyPodlaId[obsah.forma].nazov}` : `Vodca: ${menoKto(obsah.kandidat)}`;
    return { id: n.id, typ: n.typ, nazov, navrhol: menoKto(n.navrhol), koniec: n.koniec, stav: n.stav, vysledok: n.vysledok ? JSON.parse(n.vysledok) : null,
      zmena: n.typ === 'vodca' ? [] : popisHodnot(zmenaHodnot(stanica, n.typ, obsah)),
      hlasy: hlasy.map(h => ({ meno: menoKto(h.volic), hlas: h.hlas, dovod: h.dovod })), volicov: vol.length,
      mozemHlasovat: n.stav === 'hlasuje' && p.obcan === stanica && vol.includes(k) && !hlasy.some(h => h.volic === k) };
  };
  const otvUdalosti = db.prepare("SELECT * FROM sprava_udalosti WHERE stanica = ? AND stav = 'otvorena'").all(stanica);
  const druhe = data.stanice.filter(s => s.id !== stanica && konfig(s.id));
  return {
    stanica, nazov: nazovStanice(stanica),
    forma: { ...forma, potrebaZakon: forma.vacsina, potrebaUstava: forma.zmenaUstavy, potrebaVodca: forma.zmenaVodcu },
    formy: S().formy,
    vodca: { kto: vodca, meno: menoKto(vodca), npc: vodca?.startsWith('npc:'), nizkaPodpora: st.zvysok.nizkaPodpora || 0, limit: P().podpora.hodin,
      nastupca: (() => { const n = nahradnyVodca(stanica, vodca); return n ? { meno: menoKto(n), podpora: podpora(stanica, n, vodca) } : null; })() },
    funkcie: S().pravidla.funkcie.filter(f => !['vodca', 'rada'].includes(f.id)).map(f => {
      const r = funkcie.find(x => x.funkcia === f.id);
      return { id: f.id, nazov: f.nazov, kto: r?.kto || null, meno: r ? menoKto(r.kto) : null, prava: f.prava };
    }),
    rada: [...rada].sort((a, b) => (b === vodca) - (a === vodca)).map(x => ({ kto: x, meno: menoKto(x), npc: x.startsWith('npc:'), vodca: x === vodca, funkcia: funkcie.find(f => f.kto === x && f.funkcia !== 'vodca')?.funkcia || null,
      ja: x === k, politika: x.startsWith('npc:') ? data.npcPodlaId[x.slice(4)].politika.smer : null })),
    obyvatelia: st.obyvatelia, kapacita: kapacita(st, e), rozpocet: st.rozpocet, financie: financieDen(st, e),
    zasoby: ZASOBY.map(z => ({ id: z, mnozstvo: Math.floor(st.zasoby[z]), dni: zaokr(dniZasob(st, z)), spotreba: zaokr(spotrebaZaHodinu(st, z, e) * 24) })),
    sklad: Object.entries(st.sklad).map(([id, n]) => ({ id, nazov: data.predmetyPodlaId[id].nazov, ikona: data.predmetyPodlaId[id].ikona, n })),
    hodnoty: S().hodnoty.hodnoty.map(h => ({ ...h, hodnota: Math.round(st.hodnoty[h.id]), ciel: Math.round(c[h.id]), dovody: dovody[h.id] || [] })),
    skupiny: skupiny(st).map(g => ({ id: g.id, nazov: g.nazov, ikona: g.ikona, popis: g.popis, spokojnost: g.spokojnost, stav: g.stav, pocet: g.pocet, zaujmy: popisHodnot(Object.fromEntries(Object.entries(g.vahy).map(([h, w]) => [h, Math.sign(w)]))).map(s => s.replace(/ ([+-])1$/, ' $1')) })),
    efekty: popisEfektov(e), zdroje: zdroje.map(z => ({ odkial: z.odkial, popis: popisEfektov(z.efekty) })),
    docasne: st.docasne.filter(d => d.do > cas.teraz()).map(d => ({ nazov: d.nazov, do: d.do, popis: popisEfektov(d.efekty) })),
    zakony: S().zakony.filter(o => o.id !== 'ustava').map(o => ({ id: o.id, nazov: o.nazov, popis: o.popis, platny: zakony[o.id],
      hlasuje: otvoreneNavrhy.some(n => JSON.parse(n.obsah).oblast === o.id),
      moznosti: o.moznosti.map(m => ({ id: m.id, nazov: m.nazov, popis: m.popis, plusy: m.plusy, minusy: m.minusy, hodnoty: popisHodnot(m.hodnoty), efekty: popisEfektov(m.efekty) })) })),
    stavby: S().stavby.map(s => {
      const r = stavby[s.id], cn = cenaStavby(st, s.id);
      return { id: s.id, nazov: s.nazov, ikona: s.ikona, popis: s.popis, uroven: r.uroven, max: s.urovne.length, staviaDo: r.stavia_do || null,
        aktualne: { hodnoty: popisHodnot(s.urovne.slice(0, r.uroven).reduce((a, u) => { for (const [h, v] of Object.entries(u.hodnoty)) a[h] = (a[h] || 0) + v; return a; }, {})) },
        dalsia: cn && { uroven: cn.uroven, naboje: cn.naboje, dokupit: cn.dokupit, hodin: cn.hodin, pracovnici: cn.pracovnici,
          suroviny: Object.entries(cn.suroviny).map(([id, n]) => ({ id, nazov: data.predmetyPodlaId[id].nazov, n, mame: st.sklad[id] || 0 })),
          hodnoty: popisHodnot(cn.hodnoty), efekty: popisEfektov(cn.efekty), produkcia: Object.entries(cn.produkcia).map(([z, v]) => `${z} +${v * 24}/deň`),
          energia: cn.energia ? `spotreba energie +${cn.energia * 24}/deň` : null } };
    }),
    udalosti: otvUdalosti.map(u => {
      const d = S().udalostiPodlaId[u.udalost];
      return { id: u.id, typ: u.udalost, nazov: d.nazov, text: d.text, oblast: d.oblast, lehota: u.vznik + u.lehota * HODINA_SKUT(), kto: S().pravidla.funkcie.filter(f => f.prava.includes('udalost') || f.prava.includes(`udalost:${d.oblast}`)).map(f => f.nazov),
        moznosti: d.moznosti.map(m => ({ id: m.id, text: m.text, mozne: !(m.vyzaduje?.rozpocet > st.rozpocet), dosledky: [
          ...popisHodnot(m.dosledky.hodnoty),
          ...(m.dosledky.rozpocet ? [`pokladnica ${m.dosledky.rozpocet > 0 ? '+' : ''}${m.dosledky.rozpocet} 💰`] : []),
          ...Object.entries(m.dosledky.zasoby || {}).map(([z, v]) => `${z} ${v > 0 ? '+' : ''}${v}`),
          ...(m.dosledky.obyvatelia ? [`obyvatelia ${m.dosledky.obyvatelia > 0 ? '+' : ''}${m.dosledky.obyvatelia}`] : []),
          ...(m.dosledky.docasne ? [`na ${m.dosledky.docasne.hodin} h: ${popisEfektov(m.dosledky.docasne.efekty).join(', ')}`] : []),
          ...(m.dosledky.nasleduje ? ['môže mať ďalšie následky'] : []),
          ...(m.dosledky.zosadVodcu ? ['vodca odstúpi'] : []) ] })) };
    }),
    mozemRozhodnut: Object.fromEntries(otvUdalosti.map(u => [u.id, smie(p, stanica, 'udalost', S().udalostiPodlaId[u.udalost].oblast)])),
    navrhy: otvoreneNavrhy.map(navrhPre),
    hlasovania: db.prepare("SELECT * FROM sprava_navrhy WHERE stanica = ? AND stav != 'hlasuje' ORDER BY id DESC LIMIT 10").all(stanica).map(navrhPre),
    historia: db.prepare('SELECT cas, typ, text FROM sprava_historia WHERE stanica = ? ORDER BY id DESC LIMIT 40').all(stanica),
    diplomacia: {
      stanice: druhe.map(s => ({ id: s.id, nazov: s.nazov, vztah: vztah(stanica, s.id), vodca: (zaloz(s.id), menoKto(vodcaStanice(s.id))), forma: S().formyPodlaId[nacitajRiadok(s.id).forma].nazov,
        dohody: dohodyMedzi(stanica, s.id).map(d => ({ id: d.id, typ: d.typ, nazov: S().dohodyPodlaId[d.typ].nazov, ikona: S().dohodyPodlaId[d.typ].ikona, smer: S().dohodyPodlaId[d.typ].obojstranna ? 'obe' : d.od === stanica ? 'my' : 'oni' })) })),
      ponuky: db.prepare("SELECT * FROM sprava_dohody WHERE stav = 'ponuka' AND typ != 'pripojenie' AND (od = ? OR pre = ?)").all(stanica, stanica).map(d => ({ id: d.id, od: nazovStanice(d.od), pre: nazovStanice(d.pre), prichadzajuca: d.pre === stanica, nazov: S().dohodyPodlaId[d.typ].nazov })),
      druhy: S().dohody.map(d => ({ id: d.id, nazov: d.nazov, ikona: d.ikona, popis: d.popis, obojstranna: d.obojstranna, minVztah: d.minVztah, vztah: d.vztah })),
    },
    moc: require('./moc').prehlad(p, stanica),
    rise: require('./rise').prehlad(p, stanica),
    podRisou: podRisou ? nazovStanice(podRisou.hlavna) : null,
    opravnenia: {
      navrh: vysvetliPravo('navrh'), stavba: vysvetliPravo('stavba'), udalost: vysvetliPravo('udalost'), diplomacia: vysvetliPravo('diplomacia'), menovanie: vysvetliPravo('menovanie'),
    },
    ja: {
      obcan: p.obcan === stanica, obcanInde: p.obcan && p.obcan !== stanica ? nazovStanice(p.obcan) : null, tuSom: p.stanica === stanica,
      vplyv: zaokr(vplyv(p.hrac_id, stanica)), vplyvNaVstup: P().rada.vplyvNaVstup, vRade: rada.includes(k), vodca: vodca === k,
      funkcie: funkcieHraca(stanica, p.hrac_id), prava, volic: p.obcan === stanica && volici(stanica, st.forma).includes(k),
      darovatelne: require('./inventar').riadky(p.hrac_id).filter(r => r.miesto !== 'vybava' && potrebneSuroviny().has(r.definicia))
        .map(r => ({ id: r.id, nazov: data.predmetyPodlaId[r.definicia].nazov, ikona: data.predmetyPodlaId[r.definicia].ikona, n: r.mnozstvo })),
    },
  };
}

module.exports = {
  aktualizuj, prehlad, zmenObcianstvo, vstupDoRady, odstupZRady, menuj, navrhni, hlasuj, uzavri, daruj, darujSuroviny, stavba, rozhodni,
  navrhniDohodu, prijmiDohodu, zrusDohodu, obchodPre, priNakupe, nasobokSluzby, danZKoristi, cestaUprava, poplatokOdchod, vstupne, pripisNaboje,
  bonusObcana, hodnotyBezPrepoctu, pridajVplyv, odstupVodcu, nastavVodcu, zmenVztah, dohodyMedzi, dohodyStanice, smie, zosadVodcu, opustiFunkcie, historia, menoKto, uloz, konfig, vplyv, nahradnyVodca, podpora, vodcaStanice, clenoviaRady, spustUdalost, vztah, zakonyStanice, nacitajRiadok, skupiny, efektyPre, ktoHrac, ktoNpc,
};
