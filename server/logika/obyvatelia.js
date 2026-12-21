// Bežní obyvatelia staníc – pomenovaní ľudia, ktorí dopĺňajú populáciu (zadanie NPC §15).
//
// 1) GENERÁTOR (data/npc/generator.json): poskladá zmysluplný a jedinečný príbeh podľa veku
//    (narodený v metre / dieťa / študent / dospelý pri útoku v máji 2013), práce na stanici, povahy, osudu,
//    vety a tajomstva. Texty majú podmienky (vek, pohlavie, pôvod) a správny rod.
// 2) ŽIVOT (tabuľka obyvatelia, DB verzia 12): pri prvom spustení sa uložia ľudia z generátora a ručne napísaní
//    z data/npc/obyvatelia.json. Odvtedy žijú:
//    • počet pomenovaných ľudí sleduje počet obyvateľov stanice (1 na 'naObyvatelov'). Keď ľudí ubudne,
//      niekto sa presťahuje na lepšiu stanicu, odíde do tunelov alebo zomrie (podľa stavu stanice); keď pribudne,
//      prídu noví s príbehom príchodu – najprv ľudia z preplnených staníc, inak noví z generátora,
//    • osadníci, ktorých hráč verbuje, sú skutoční ľudia z kartotéky – odídu s ním a usadia sa na novej stanici,
//    • keď zomrie obchodník alebo lekár stanice, jeho službu prevezme konkrétny obyvateľ (nástupca),
//    • všetko sa zapíše do histórie stanice a do záznamov človeka.
// Zmena textov v generátore ovplyvní len nových ľudí – tí, čo už žijú, ostávajú takí, akí sú.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');

const G = () => require('../../data/npc/generator.json');
const RUCNE = () => require('../../data/npc/obyvatelia.json').obyvatelia;
const nazov = id => data.stanicePodlaId[id]?.nazov || id;
const sprava = () => require('./sprava');

// ---------- Generátor ----------
// Náhoda so semienkom (mulberry32) – rovnaké semienko = rovnaké čísla.
function nahoda(semienko) {
  let a = 0;
  for (const z of semienko) a = (a * 31 + z.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Doplní rod do textu: {a} prežil/prežila, {ho} ho/ju, {y} ý/á…  Tvar „muž|žena“ vyberie podľa pohlavia.
function rod(text, zena) {
  if (text.includes('|') && !text.includes('{')) return text.split('|')[zena ? 1 : 0];
  const T = { a: ['', 'a'], ho: ['ho', 'ju'], mu: ['mu', 'jej'], jeho: ['jeho', 'jej'], Jeho: ['Jeho', 'Jej'], on: ['on', 'ona'], y: ['ý', 'á'], sam: ['sám', 'sama'], Sam: ['Sám', 'Sama'] };
  const t = text.replace(/\{(\w+)\}/g, (_, k) => (T[k] ? T[k][zena ? 1 : 0] : `{${k}}`));
  // Nepravidelné ženské tvary: šiel → šla, zbehol → zbehla, ukradol → ukradla, viezol → viezla, utiekol → utiekla…
  return zena ? t.replace(/(\p{L}*?)(šiel|ehol|ohol|adol|iezol|iekol)a\b/gu, (_, z, k) => z + { šiel: 'šl', ehol: 'ehl', ohol: 'ohl', adol: 'adl', iezol: 'iezl', iekol: 'iekl' }[k] + 'a') : t;
}
const roky = n => `${n} ${n === 1 ? 'rok' : n >= 2 && n <= 4 ? 'roky' : 'rokov'}`;
const velke = s => s.charAt(0).toUpperCase() + s.slice(1);
const doplnMeno = (text, o, extra = {}) => rod(Object.entries({ meno: o.meno, vek: o.vek, povolanie: o.povolanie, ...extra })
  .reduce((t, [k, v]) => t.replaceAll(`{${k}}`, v), text), o.pohlavie === 'žena');

// Pôvod podľa veku (koľko mal v deň útoku).
function puvod(vek) {
  const vtedy = vek - (G().rokTeraz - G().rokVojny);
  if (vtedy < 0) return 'metro';
  if (vtedy <= 13) return 'dieta';
  if (vtedy <= 19) return 'student';
  return 'dospely';
}
const sedi = (x, o) => (!x.minVek || o.vek >= x.minVek) && (!x.maxVek || o.vek <= x.maxVek)
  && (!x.pohlavie || x.pohlavie === (o.zena ? 'z' : 'm')) && (!x.puvod || x.puvod.includes(o.puvod));

// Vytvorí jedného človeka. 'pouzite' = čo sa už vyskytuje (mená v celom metre; osud, tajomstvo, veta, práca na stanici).
// 'prichod' = odkiaľ prišiel (pre nových ľudí). Vráti null, ak sa nepodarilo – volajúci skúsi znova.
function vytvor(r, typStanice, pouzite, prichod = null) {
  const g = G();
  const vyber = z => z[Math.floor(r() * z.length)];
  const vyberSediace = (zoznam, o, pouz) => {
    const m = zoznam.filter(x => sedi(x, o) && !pouz.has(x.t));
    return m.length ? vyber(m) : null;
  };
  const zena = r() < 0.5, vek = 16 + Math.floor(r() * 62);
  const o = { zena, vek, puvod: puvod(vek) };
  const i = Math.floor(r() * g.priezviskaM.length);
  const meno = `${vyber(zena ? g.menaZeny : g.menaMuzi)} ${zena ? g.priezviskaZ[i] : g.priezviskaM[i]}`;
  if (pouzite.mena.has(meno)) return null;
  const povolanie = rod(vyber(g.teraz[typStanice] || g.teraz.obytna), zena);
  if ((pouzite.povolania.get(povolanie) || 0) >= 2) return null;
  const povaha = rod(vyber(g.povahy), zena);
  if (pouzite.komb.has(povolanie + povaha)) return null;
  const osud = vyberSediace(g.osudy, o, pouzite.osud), taj = vyberSediace(g.tajomstva, o, pouzite.taj), v = vyberSediace(g.vety, o, pouzite.veta);
  if (!osud || !taj || !v) return null;
  const stvrt = vyber(o.puvod === 'dospely' ? g.stvrte : g.stvrte.filter(x => !x.cudzi)), vtedy = vek - (g.rokTeraz - g.rokVojny);
  let zaciatok;
  if (o.puvod === 'metro') {
    zaciatok = `Narodil{a} sa v metre v roku ${g.rokTeraz - vek}. ${vyber(g.detstvo)} Matka bola pred vojnou ${rod(vyber(g.profesie), true)}.`;
  } else if (o.puvod === 'dieta') {
    const p = vyber(g.pribuzni);
    zaciatok = `${vtedy === 0 ? 'Keď prišla vojna, mal{a} len pár mesiacov.' : `Keď prišla vojna, mal{a} ${roky(vtedy)}.`} Do metra {ho} ${p.r === 'z' ? 'priviedla' : 'priviedol'} ${p.n} ${stvrt.gen}.`;
  } else if (o.puvod === 'student') {
    zaciatok = `Pred vojnou ${vyber(g.studium)} ${stvrt.lok}. ${vyber(g.katastrofa)}`;
  } else {
    zaciatok = `Pred vojnou bol{a} ${rod(vyber(g.profesie), zena)} ${stvrt.lok}${stvrt.cudzi ? ' a do Prahy prišiel{a} len na pár dní' : ''}. ${vyber(g.katastrofa)}`;
  }
  const pribeh = rod(`${zaciatok}${prichod ? ` ${vyber(g.prichody).replace('{odkial}', prichod)}` : ''} Dnes je ${povolanie} a ľudia o ${zena ? 'nej' : 'ňom'} hovoria, že je ${povaha}. ${osud.t}`, zena);
  return {
    meno, vek, pohlavie: zena ? 'žena' : 'muž', puvod: o.puvod, povolanie, povaha, pribeh, veta: rod(v.t, zena), tajomstvo: velke(rod(taj.t, zena)),
    portret: { tvar: Math.floor(r() * 4), plet: Math.floor(r() * 3), vlasy: zena ? 3 + Math.floor(r() * 3) : Math.floor(r() * 5),
      farbaVlasov: vek > 55 ? 5 : Math.floor(r() * 5), brada: zena || vek < 18 ? 0 : Math.floor(r() * 5), oci: Math.floor(r() * 4) },
    // pôvodné (neohýbané) texty – aby sa na stanici neopakovali
    zdrojTextov: { osud: osud.t, tajomstvo: taj.t, veta: v.t },
  };
}
const prazdnePouzite = mena => ({ mena, povolania: new Map(), komb: new Set(), osud: new Set(), taj: new Set(), veta: new Set() });
function zapamataj(pouz, x) {
  pouz.mena.add(x.meno); pouz.povolania.set(x.povolanie, (pouz.povolania.get(x.povolanie) || 0) + 1);
  pouz.komb.add(x.povolanie + x.povaha);
  if (x.zdrojTextov) { pouz.osud.add(x.zdrojTextov.osud); pouz.taj.add(x.zdrojTextov.tajomstvo); pouz.veta.add(x.zdrojTextov.veta); }
}

// Pôvodná kartotéka: pre všetkých 58 staníc naraz v pevnom poradí. Uloží sa do databázy pri prvom spustení.
function pocetPovodny(st) {
  const g = G();
  const zaklad = st.kostra ? st.obsadenie.osadnici : sprava().konfig(st.id)?.obyvatelia || 0;
  return Math.max(g.min, Math.min(g.max, Math.round(zaklad / g.naObyvatelov)));
}
let povodna = null;
function kartoteka() {
  if (povodna) return povodna;
  const mena = new Set(data.npc.map(n => n.meno));
  povodna = {};
  for (const st of data.stanice) {
    const r = nahoda('obyvatelia:' + st.id), pouz = prazdnePouzite(mena), ciel = pocetPovodny(st), zoznam = [];
    for (let pokus = 0; zoznam.length < ciel && pokus < 2000; pokus++) {
      const x = vytvor(r, st.typ, pouz);
      if (!x) continue;
      zapamataj(pouz, x);
      zoznam.push({ ...x, id: `${st.id}:${zoznam.length + 1}` });
    }
    povodna[st.id] = zoznam;
  }
  return povodna;
}

// ---------- Databáza ----------
function rozbal(r) {
  const d = JSON.parse(r.data);
  return { ...d, id: r.kod, rid: r.id, meno: r.meno, stanica: r.stanica, domov: r.domov, stav: r.stav, funkcia: r.funkcia, zdroj: r.zdroj, zaznamy: JSON.parse(r.zaznamy), hrac_id: r.hrac_id };
}
function vloz(kod, meno, stanica, x, zdroj, stav = 'zivy') {
  const { id, meno: _m, ...udaje } = x;
  return db.prepare('INSERT OR IGNORE INTO obyvatelia (kod, meno, stanica, domov, stav, zdroj, data, od) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(kod, meno, stanica, stanica, stav, zdroj, JSON.stringify(udaje), cas.teraz()).changes;
}
// Prvé spustenie: uloží pôvodnú kartotéku obývaných staníc. Vždy: pridá nových ručne napísaných ľudí.
let pripravene = false;
function priprav() {
  if (pripravene) return;
  pripravene = true;
  db.transakcia(() => {
    if (!db.prepare('SELECT 1 FROM obyvatelia LIMIT 1').get()) {
      const k = kartoteka();
      for (const st of data.stanice) if (sprava().konfig(st.id)) for (const x of k[st.id]) vloz(x.id, x.meno, st.id, x, 'generator');
    }
    for (const x of RUCNE()) {
      const r = nahoda('rucne:' + x.id), zena = x.pohlavie === 'žena';   // portrét podľa id, ak ho autor nezadal
      const portret = { tvar: Math.floor(r() * 4), plet: Math.floor(r() * 3), vlasy: zena ? 3 + Math.floor(r() * 3) : Math.floor(r() * 5), farbaVlasov: x.vek > 55 ? 5 : Math.floor(r() * 5), brada: zena ? 0 : Math.floor(r() * 5), oci: Math.floor(r() * 4) };
      vloz(`rucne:${x.id}`, x.meno, x.stanica, { puvod: puvod(x.vek), veta: '', tajomstvo: null, portret, ...x }, 'rucne');
    }
  });
}
// Po vytvorení novej databázy (testy, reset).
const reset = () => { pripravene = false; };

function riadky(stanica, stav = 'zivy') {
  priprav();
  return db.prepare('SELECT * FROM obyvatelia WHERE stanica = ? AND stav = ? ORDER BY id').all(stanica, stav).map(rozbal);
}
// Obyvatelia stanice. Opustená (neobsadená) stanica nemá nikoho.
function obyvatelia(stanica) {
  if (!sprava().konfig(stanica)) return [];
  return riadky(stanica);
}
// Všetky mená (aj mŕtvych, tých, čo odišli, a celej pôvodnej kartotéky) – aby sa nikde neopakovali.
function vsetkyMena() {
  priprav();
  const m = new Set(db.prepare('SELECT meno FROM obyvatelia').all().map(r => r.meno));
  for (const z of Object.values(kartoteka())) for (const x of z) m.add(x.meno);
  return [...m];
}
const kluc = o => `obyv:${o.id}`;
function zaznam(o, text) {
  db.prepare("UPDATE obyvatelia SET zaznamy = json_insert(zaznamy, '$[#]', json(?)) WHERE id = ?").run(JSON.stringify({ cas: cas.teraz(), hernyDen: cas.hodiny().den, text }), o.rid);
}
const historia = (stanica, text) => sprava().historia(stanica, 'obyvatelia', null, text);

// ---------- Život: počet pomenovaných ľudí sleduje populáciu ----------
function ciel(stanica) {
  const g = G(), st = db.prepare('SELECT obyvatelia FROM sprava_stanice WHERE stanica = ?').get(stanica);
  if (!st || st.obyvatelia <= 0) return 0;
  return Math.max(g.minZivy, Math.min(g.maxZivy, Math.round(st.obyvatelia / g.naObyvatelov)));
}
const chraneny = o => !!(o.funkcia || o.chranit);
const hodnoty = stanica => sprava().nacitajRiadok(stanica);

// Čo sa na stanici už vyskytuje (aby sa nový človek neopakoval).
function pouziteNaStanici(stanica) {
  const pouz = prazdnePouzite(new Set([...vsetkyMena(), ...data.npc.map(n => n.meno), ...require('./rekruti').obsadeneMena()]));
  for (const o of riadky(stanica)) zapamataj(pouz, o);
  return pouz;
}
// Nový človek (prisťahovaný). Meno je jedinečné v celom metre a na stanici sa nič neopakuje.
function novy(stanica, odkial) {
  const st = data.stanicePodlaId[stanica], pouz = pouziteNaStanici(stanica);
  const poradie = db.prepare("SELECT COUNT(*) n FROM obyvatelia WHERE zdroj = 'pristahovany'").get().n + 1;
  const r = nahoda(`novy:${poradie}:${stanica}:${cas.teraz()}`);
  for (let pokus = 0; pokus < 400; pokus++) {
    const x = vytvor(r, st.typ, pouz, odkial);
    if (!x) continue;
    vloz(`novy:${poradie}`, x.meno, stanica, x, 'pristahovany');
    return rozbal(db.prepare('SELECT * FROM obyvatelia WHERE kod = ?').get(`novy:${poradie}`));
  }
  return null;
}
// Mal by na stanici rovnakú vetu, tajomstvo alebo osud ako niekto, kto tam už žije? (Pri sťahovaní sa tomu vyhneme.)
function koliduje(o, stanica) {
  return riadky(stanica).some(x => x.rid !== o.rid && ((o.veta && x.veta === o.veta) || (o.tajomstvo && x.tajomstvo === o.tajomstvo)
    || (o.zdrojTextov && x.zdrojTextov && x.zdrojTextov.osud === o.zdrojTextov.osud)));
}
// Presun človeka (migrácia, osadníci, usadenie, návrat).
function presun(o, kam, stav = 'zivy', hracId = null) {
  db.prepare('UPDATE obyvatelia SET stanica = ?, stav = ?, hrac_id = ? WHERE id = ?').run(kam, stav, hracId, o.rid);
}
function ukonci(o, stav) {
  db.prepare('UPDATE obyvatelia SET stav = ?, koniec = ?, funkcia = NULL WHERE id = ?').run(stav, cas.teraz(), o.rid);
}

// Zosúladí počet pomenovaných ľudí s populáciou stanice. Volá sa po prepočte stanice (sprava.aktualizuj).
// 'presne' = bez tolerancie (napr. hneď po založení novej stanice).
function zosynchronizuj(stanica, presne = false) {
  if (!sprava().konfig(stanica)) return;
  priprav();
  const g = { ...G() }, c = ciel(stanica), v = hodnoty(stanica), O = g.odchody;
  if (presne) { g.tolerancia = 0; g.zmienZaPrepocet = g.maxZivy; }
  let zmeny = 0;
  // Ubudlo ľudí: niekto odíde alebo zomrie – podľa toho, čo sa na stanici deje.
  if (riadky(stanica).length > c + g.tolerancia) {
    const kandidati = riadky(stanica).filter(o => !chraneny(o));
    while (kandidati.length && riadky(stanica).length > c && zmeny < g.zmienZaPrepocet) {
      const o = kandidati.splice(kocky.medzi([0, kandidati.length - 1]), 1)[0];
      const hlad = v.zasoby.jedlo <= 0, nebezpecne = v.hodnoty.bezpecnost < 25;
      const kam = data.stanice.filter(s => s.id !== stanica && sprava().konfig(s.id) && riadky(s.id).length < ciel(s.id) && !koliduje(o, s.id))
        .sort((a, b) => hodnoty(b.id).hodnoty.spokojnost - hodnoty(a.id).hodnoty.spokojnost)[0];
      if (o.vek >= 70 && kocky.sanca(0.5)) {
        ukonci(o, 'mrtvy'); historia(stanica, doplnMeno(O.smrt_vek, o));
      } else if (hlad || (nebezpecne && kocky.sanca(0.5))) {
        ukonci(o, 'mrtvy'); historia(stanica, doplnMeno(hlad ? O.smrt_hlad : kocky.sanca(0.5) ? O.smrt_tunel : O.smrt_choroba, o));
      } else if (kam && hodnoty(kam.id).hodnoty.spokojnost > v.hodnoty.spokojnost) {
        presun(o, kam.id);
        zaznam(o, doplnMeno(g.zaznamy.migracia, o, { odkial: nazov(stanica), kam: nazov(kam.id) }));
        historia(stanica, doplnMeno(O.migracia, o, { kam: kam.nazov }));
        historia(kam.id, doplnMeno(O.prichod, o, { odkial: nazov(stanica) }));
      } else {
        ukonci(o, 'odisiel'); historia(stanica, doplnMeno(O.tunel, o));
      }
      zmeny++;
    }
  }
  // Pribudlo ľudí: najprv prídu ľudia z preplnených staníc, potom noví odinakiaľ.
  while (riadky(stanica).length < c - g.tolerancia && zmeny < g.zmienZaPrepocet) {
    const zdroj = data.stanice.find(s => s.id !== stanica && sprava().konfig(s.id) && riadky(s.id).length > ciel(s.id) + g.tolerancia);
    const o = zdroj ? riadky(zdroj.id).filter(x => !chraneny(x) && !koliduje(x, stanica))[0] : null;
    if (o) {
      presun(o, stanica);
      zaznam(o, doplnMeno(g.zaznamy.migracia, o, { odkial: zdroj.nazov, kam: nazov(stanica) }));
      historia(zdroj.id, doplnMeno(O.migracia, o, { kam: nazov(stanica) }));
      historia(stanica, doplnMeno(O.prichod, o, { odkial: zdroj.nazov }));
    } else {
      const obyvane = data.stanice.filter(s => s.id !== stanica && sprava().konfig(s.id));
      const odkial = obyvane.length && kocky.sanca(0.6) ? obyvane[kocky.medzi([0, obyvane.length - 1])].nazov : g.odkialMimo[kocky.medzi([0, g.odkialMimo.length - 1])];
      const n = novy(stanica, odkial);
      if (!n) break;
      historia(stanica, doplnMeno(O.prichod, n, { odkial }));
    }
    zmeny++;
  }
  doplnNastupcov(stanica);
}

// ---------- Nástupcovia po mŕtvych postavách ----------
// Keď zomrie (alebo zmizne) obchodník či lekár stanice, službu prevezme obyvateľ s najbližšou prácou (najstarší).
function doplnNastupcov(stanica) {
  const g = G(), npc = require('./npc');
  for (const n of data.npc.filter(x => x.stanica === stanica && ['obchod', 'lekar'].includes(x.sluzba) && !npc.zije(x.id))) {
    if (db.prepare("SELECT 1 FROM obyvatelia WHERE stanica = ? AND stav = 'zivy' AND funkcia = ?").get(stanica, n.sluzba)) continue;
    const tu = riadky(stanica).filter(o => !o.funkcia && o.vek >= 18);
    if (!tu.length) continue;
    const vhodni = tu.filter(o => g.nastupcaPovolania[n.sluzba].some(k => o.povolanie.includes(k)));
    const o = (vhodni.length ? vhodni : tu).sort((a, b) => b.vek - a.vek)[0];
    db.prepare('UPDATE obyvatelia SET funkcia = ? WHERE id = ?').run(n.sluzba, o.rid);
    const zenaM = n.pohlavie === 'žena';
    zaznam(o, doplnMeno(g.zaznamy.nastupca.replace('{a_mrtvy}', zenaM ? 'a' : '').replace('{nom}', zenaM ? 'nej' : 'ňom'), o, { mrtvy: n.meno, co: g.sluzbaMiesto[n.sluzba] }));
    historia(stanica, `${o.meno} prevzal${o.pohlavie === 'žena' ? 'a' : ''} ${g.sluzbaMiesto[n.sluzba]} po postave ${n.meno}.`);
  }
}
const nastupca = (stanica, sluzba) => riadky(stanica).find(o => o.funkcia === sluzba) || null;

// ---------- Osadníci: skutoční ľudia odchádzajú s hráčom a usadia sa ----------
// Hráč naverboval n ľudí: z kartotéky stanice s ním odíde zodpovedajúci počet pomenovaných (1 na naObyvatelov).
function odvedOsadnikov(stanica, n, hracId, menoHraca) {
  const g = G(), tu = riadky(stanica).filter(o => !chraneny(o));
  let pocetMien = Math.floor(n / g.naObyvatelov) + (kocky.sanca((n % g.naObyvatelov) / g.naObyvatelov) ? 1 : 0);
  while (pocetMien-- > 0 && tu.length) {
    const o = tu.splice(kocky.medzi([0, tu.length - 1]), 1)[0];
    presun(o, stanica, 'osadnik', hracId);   // 'stanica' ostáva = odkiaľ je (kam sa vráti)
    zaznam(o, doplnMeno(g.zaznamy.osadnik, o, { odkial: nazov(stanica) }));
    historia(stanica, doplnMeno(g.odchody.osadnik, o, { hrac: menoHraca }));
  }
}
const osadnici = hracId => (priprav(), db.prepare("SELECT * FROM obyvatelia WHERE hrac_id = ? AND stav = 'osadnik' ORDER BY id").all(hracId).map(rozbal));
// Osadníci sa usadia na novej stanici (hráč ju obsadil).
function usad(hracId, stanica) {
  const g = G();
  for (const o of osadnici(hracId)) {
    presun(o, stanica);
    zaznam(o, doplnMeno(g.zaznamy.usadenie, o, { kam: nazov(stanica) }));
    historia(stanica, doplnMeno(g.odchody.usadenie, o));
  }
}
// Osadníci sa vrátia domov (rozpustení alebo stratili trpezlivosť). 'zostava' = koľko ľudí ešte čaká.
function vratOsadnikov(hracId, zostava = 0) {
  const g = G(), ponechat = Math.round(zostava / g.naObyvatelov);
  for (const o of osadnici(hracId).slice(ponechat)) {
    presun(o, o.stanica);
    zaznam(o, doplnMeno(g.zaznamy.navrat, o));
    historia(o.stanica, doplnMeno(g.odchody.navrat, o));
  }
}
// Vodca ríše osídlil stanicu ľuďmi z hlavnej stanice: presunú sa aj pomenovaní.
function presunLudi(z, kam, n) {
  const g = G(), tu = riadky(z).filter(o => !chraneny(o));
  for (let i = 0; i < Math.round(n / g.naObyvatelov) && tu.length; i++) {
    const o = tu.splice(kocky.medzi([0, tu.length - 1]), 1)[0];
    presun(o, kam);
    zaznam(o, doplnMeno(g.zaznamy.usadenie, o, { kam: nazov(kam) }));
    historia(kam, doplnMeno(g.odchody.usadenie, o));
  }
}

// ---------- Prehľady a správa ----------
// Pre prehliadač: tajomstvo len ak ho hráč už zistil (z klebiet).
function prehlad(hracId, stanica) {
  const zname = new Set(db.prepare("SELECT npc FROM npc_poznatky WHERE hrac_id = ? AND npc LIKE 'obyv:%' AND diel = 'tajomstvo'").all(hracId).map(r => r.npc));
  const FUNKCIE = { obchod: 'vedie obchod', lekar: 'vedie ošetrovňu' };
  return obyvatelia(stanica).map(({ tajomstvo, hrac_id, rid, zdrojTextov, chranit, ...o }) => ({
    ...o, funkciaNazov: FUNKCIE[o.funkcia] || null, tajomstvo: zname.has(kluc(o)) ? tajomstvo : null,
    obr: require('./obrazky').ludia(o.meno, o.pohlavie, o.vek),   // nahraný portrét (public/obrazky/ludia), inak kreslený
    zaznamy: o.zaznamy.map(z => z.text),
  }));
}
// Pridá na stanicu N nových ľudí aj s populáciou (admin príkaz pristahuj).
function pristahuj(stanica, n) {
  const g = G(), novi = [];
  db.transakcia(() => {
    db.prepare('UPDATE sprava_stanice SET obyvatelia = obyvatelia + ? WHERE stanica = ?').run(n * g.naObyvatelov, stanica);
    for (let i = 0; i < n; i++) {
      const odkial = g.odkialMimo[kocky.medzi([0, g.odkialMimo.length - 1])];
      const o = novy(stanica, odkial);
      if (o) { novi.push(o); historia(stanica, doplnMeno(g.odchody.prichod, o, { odkial })); }
    }
  });
  return novi;
}

module.exports = {
  obyvatelia, prehlad, kartoteka, vsetkyMena, kluc, puvod, priprav, reset, riadky, ciel, zosynchronizuj,
  nastupca, doplnNastupcov, odvedOsadnikov, osadnici, usad, vratOsadnikov, presunLudi, pristahuj, rod,
};
