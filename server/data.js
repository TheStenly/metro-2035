// Načíta herný obsah z priečinka data/ a skontroluje ho.
// Keď je v dátach chyba (preklep v id, neznámy efekt...), server sa nespustí a napíše presne, kde je chyba.

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
function nacitaj(subor) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, subor), 'utf8')); }
  catch (e) { throw new Error(`Chyba v súbore data/${subor}: ${e.message}`); }
}
const podlaId = zoznam => Object.fromEntries(zoznam.map(x => [x.id, x]));

const data = {
  atributy: nacitaj('hrac/atributy.json'),
  skilly: nacitaj('hrac/skilly.json'),
  povolania: nacitaj('hrac/povolania.json'),
  tvorba: nacitaj('hrac/tvorba.json'),
  uspechy: nacitaj('hrac/uspechy.json'),
  // Všetky súbory v data/predmety/ sa spoja do jedného zoznamu (nový súbor stačí pridať).
  predmety: fs.readdirSync(path.join(DATA, 'predmety')).filter(f => f.endsWith('.json')).sort()
    .flatMap(f => nacitaj('predmety/' + f).predmety.map(p => ({ ...p, _subor: f }))),
  rarity: nacitaj('pravidla/rarita.json').rarity,
  stavy: nacitaj('pravidla/stav.json'),
  ekonomika: nacitaj('pravidla/ekonomika.json'),
  lokality: nacitaj('lokality.json').lokality,
  recepty: nacitaj('recepty.json').recepty,
  npc: nacitaj('npc/postavy.json').postavy,
  npcPravidla: nacitaj('npc/pravidla.json'),
  rekruti: nacitaj('npc/rekruti.json'),
  rozvrhy: nacitaj('npc/rozvrhy.json'),
  linky: nacitaj('stanice/linky.json').linky,
  sablonaStanice: nacitaj('stanice/sablona.json'),
  // Správa staníc (politika, zákony, stavby, udalosti, diplomacia).
  sprava: {
    hodnoty: nacitaj('sprava/hodnoty.json'),
    skupiny: nacitaj('sprava/skupiny.json'),
    formy: nacitaj('sprava/formy.json').formy,
    zakony: nacitaj('sprava/zakony.json').oblasti,
    stavby: nacitaj('sprava/stavby.json').stavby,
    udalosti: nacitaj('sprava/udalosti.json'),
    pravidla: nacitaj('sprava/pravidla.json'),
    stanice: nacitaj('sprava/stanice.json'),
    dohody: nacitaj('sprava/diplomacia.json').dohody,
    moc: nacitaj('sprava/moc.json'),
    rise: nacitaj('sprava/rise.json'),
  },
  kvality: nacitaj('pravidla/kvalita.json').kvality,
  kocky: nacitaj('pravidla/kocky.json'),
  urovne: nacitaj('pravidla/urovne.json'),
  cas: nacitaj('pravidla/cas.json'),
  boj: nacitaj('pravidla/boj.json'),
  anomalie: nacitaj('anomalie.json'),
  prieskum: nacitaj('pravidla/prieskum.json'),
  cesta: nacitaj('pravidla/cesta.json'),
  miestnosti: nacitaj('miestnosti.json'),
  ukryt: nacitaj('pravidla/ukryt.json'),
  skryse: nacitaj('pravidla/skryse.json'),
  mapa: nacitaj('stanice/mapa.json'),
  nepriatelia: nacitaj('nepriatelia.json').nepriatelia,
  korist: nacitaj('korist.json').tabulky,
  stanice: nacitaj('stanice/stanice.json').stanice,
  udalosti: nacitaj('udalosti/udalosti.json').udalosti,
  frakcieSubor: nacitaj('frakcie.json'),
};
// Frakcie: v textoch sa na frakciu odkazuje {id} – doplní sa jej aktuálne meno (premenovanie = zmena jedného poľa 'nazov').
{
  const F = data.frakcieSubor, mena = Object.fromEntries(F.frakcie.map(f => [f.id, f.nazov]));
  const dopln = o => (typeof o === 'string' ? o.replace(/\{([a-z_0-9]+)\}/g, (m, id) => mena[id] ?? m)
    : Array.isArray(o) ? o.map(dopln) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, dopln(v)])) : o);
  data.frakcie = dopln(F.frakcie);
  // Aj texty postáv a staníc môžu odkazovať na frakcie cez {id}.
  data.npc = dopln(data.npc);
  data.stanice = dopln(data.stanice);
  data.tvorba = dopln(data.tvorba);
  data.frakcieInfo = dopln({ vysvetlenieVztahov: F.vysvetlenieVztahov, hrozby: F.hrozby, mier: F.mier, konflikty: F.konflikty, urovne: F.urovne, typyVztahov: F.typyVztahov, tajomstvoOd: F.tajomstvoOd });
}
data.predmetyPodlaId = podlaId(data.predmety);
data.raritaPodlaId = podlaId(data.rarity);
data.stavPodlaId = podlaId(data.stavy.stavy);
data.lokalityPodlaId = podlaId(data.lokality);
data.receptyPodlaId = podlaId(data.recepty);
data.npcPodlaId = podlaId(data.npc);
data.KATEGORIE = ['zbrane', 'municia', 'brnenie', 'oblecenie', 'ochrana', 'batohy', 'naradie', 'jedlo', 'lieky', 'suroviny', 'dokumenty', 'artefakty'];
data.kvalityPodlaId = podlaId(data.kvality);
data.nepriateliaPodlaId = podlaId(data.nepriatelia);
data.koristPodlaId = podlaId(data.korist);
// Stanice-kostry (len názov a linka): doplní ich šablóna. Čo kostra vyplní, prepíše šablónu.
{
  const sab = data.sablonaStanice, vypln = (t, n) => JSON.parse(JSON.stringify(t).replaceAll('{nazov}', n));
  for (const k of nacitaj('stanice/kostry.json').stanice) {
    const z = vypln(sab.stanica, k.nazov);
    const st = { ...z, ...Object.fromEntries(Object.entries(k).filter(([key, v]) => !key.startsWith('_') && v !== '' && v !== null)), kostra: true };
    st.obsadenie = { ...Object.fromEntries(Object.entries(sab.obsadenie).filter(([key]) => !key.startsWith('_'))), ...(k.obsadenie || {}) };
    data.stanice.push(st);
  }
}
data.stanicePodlaId = podlaId(data.stanice);
// Spojenia: susedné stanice na každej linke (predvolený úsek), konkrétne úseky upravuje spojenia.json.
{
  const upravy = nacitaj('stanice/spojenia.json').upravy, Z = data.sablonaStanice.spojenie;
  const najdi = (a, b) => upravy.find(u => (u.z === a && u.do === b) || (u.z === b && u.do === a));
  data.spojenia = [];
  for (const l of data.linky) for (let i = 0; i + 1 < l.stanice.length; i++) {
    const a = l.stanice[i], b = l.stanice[i + 1], u = najdi(a, b);
    data.spojenia.push({ z: a, do: b, linka: l.id, minuty: u?.minuty ?? Z.minuty, dc: u?.dc ?? Z.dc,
      popis: u?.popis || `Úsek ${data.stanicePodlaId[a]?.nazov} – ${data.stanicePodlaId[b]?.nazov}.` });
  }
  data._zleUpravy = upravy.filter(u => !data.spojenia.some(x => (x.z === u.z && x.do === u.do) || (x.z === u.do && x.do === u.z)));
}
data.udalostiPodlaId = podlaId(data.udalosti);
data.povolaniaPodlaId = podlaId(data.povolania.povolania);
data.skillyPodlaId = podlaId(data.skilly.skilly);
data.atributyPodlaId = podlaId(data.atributy.atributy);
data.rysyPodlaId = podlaId(data.tvorba.rysy);
data.uspechyPodlaId = podlaId(data.uspechy.uspechy);
data.frakciePodlaId = podlaId(data.frakcie);
data.schopnostiPodlaId = podlaId(data.boj.schopnosti);
data.SLOTY = ['hlava', 'maska', 'telo', 'brnenie', 'ruky', 'nohy', 'batoh', 'hlavna', 'chladna', 'nastroj', 'opasok', 'detektor', 'artefakt'];
// Artefakty sa nosia na opasku v slotoch artefakt1 … artefaktN (počet dáva opasok a brnenie).
data.SLOTY_ARTEFAKTOV = Array.from({ length: data.anomalie.maxSlotov }, (_, i) => `artefakt${i + 1}`);
data.anomaliePodlaId = podlaId(data.anomalie.anomalie);
data.zonyPodlaId = podlaId(data.anomalie.zony);

// ---------- Kontrola ----------
const chyby = [];
const EFEKTY = ['utok', 'utokZblizka', 'utokStrelny', 'poskodenie', 'krit', 'zivoty', 'obrana', 'iniciativa', 'liecenie',
  'kocka', 'korist', 'nosnost', 'cenaNakup', 'cenaPredaj', 'oprava', 'schopnost', 'svetlo',
  // anomálie a artefakty (data/anomalie.json → efekty)
  'zivotyProc', 'regeneracia', 'regenKolo', 'zivotyZaHodinu', 'odolnost', 'rychlost', 'hluk', 'rychlePrebitie', 'halucinacie', 'opotrebovanie', 'radiacia', 'hody'];
function overEfekt(kde, efekt) {
  for (const [k, h] of Object.entries(efekt || {})) {
    if (!EFEKTY.includes(k)) chyby.push(`${kde}: neznámy efekt "${k}"`);
    if (k === 'kocka') for (const s of Object.keys(h)) if (!data.skillyPodlaId[s]) chyby.push(`${kde}: neznámy skill "${s}"`);
    if (k === 'schopnost' && !data.schopnostiPodlaId[h]) chyby.push(`${kde}: neznáma schopnosť "${h}"`);
    if (k === 'odolnost') for (const t of Object.keys(h)) if (!data.anomalie.odolnosti[t]) chyby.push(`${kde}: neznámy typ odolnosti "${t}"`);
  }
}
const overPredmet = (kde, id) => { if (!data.predmetyPodlaId[id]) chyby.push(`${kde}: neznámy predmet "${id}"`); };
const overSkill = (kde, id) => { if (!data.skillyPodlaId[id]) chyby.push(`${kde}: neznámy skill "${id}"`); };

for (const zoznam of ['predmety', 'nepriatelia', 'korist', 'stanice', 'udalosti', 'lokality', 'recepty']) {
  const videne = new Set();
  for (const x of data[zoznam]) {
    if (!x.id) chyby.push(`${zoznam}: záznam bez id`);
    if (videne.has(x.id)) chyby.push(`${zoznam}: id "${x.id}" je dvakrát`);
    videne.add(x.id);
  }
}
for (const s of data.skilly.skilly) if (!data.atributyPodlaId[s.atribut]) chyby.push(`hrac/skilly.json ${s.id}: neznámy atribút "${s.atribut}"`);
for (const p of data.povolania.povolania) {
  overEfekt(`hrac/povolania.json ${p.id}`, p.pasivne);
  for (const v of p.vetvy) v.stupne.forEach((st, i) => overEfekt(`hrac/povolania.json ${p.id}/${v.id}/${i + 1}`, st.efekt));
}
for (const r of data.tvorba.rysy) overEfekt(`hrac/tvorba.json rys ${r.id}`, r.efekt);
// Anomálie, zóny a artefakty (anomalie.json, predmety/artefakty.json).
{
  const AN = data.anomalie, kde0 = 'anomalie.json';
  for (const a of data.predmety.filter(p => p.kategoria === 'artefakty')) {
    overEfekt(`artefakt ${a.id}`, a.efekt);
    if (!data.anomaliePodlaId[a.anomalia]) chyby.push(`artefakt ${a.id}: neznáma anomália "${a.anomalia}"`);
    // Každý artefakt má aspoň jeden plus a aspoň jeden mínus (balans).
    const plus = new Set(a.plus || []), minus = Object.keys(a.efekt).filter(k => !plus.has(k) && k !== 'schopnost');
    if (!plus.size || !minus.length) chyby.push(`artefakt ${a.id}: potrebuje aspoň 1 kladný a 1 záporný efekt`);
    if (a.slot !== 'artefakt') chyby.push(`artefakt ${a.id}: slot musí byť "artefakt"`);
  }
  for (const z of AN.zony) {
    const st = data.stanicePodlaId[z.stanica];
    if (!st) { chyby.push(`${kde0} zóna ${z.id}: neznáma stanica "${z.stanica}"`); continue; }
    if (!st.prieskum?.miesta?.some(m => m.anomalia === z.id)) chyby.push(`${kde0} zóna ${z.id}: chýba miesto v prieskume stanice ${z.stanica}`);
    z.anomalie.forEach(a => { if (!data.anomaliePodlaId[a]) chyby.push(`${kde0} zóna ${z.id}: neznáma anomália "${a}"`); });
    z.artefakty.forEach(a => { if (data.predmetyPodlaId[a.id]?.kategoria !== 'artefakty') chyby.push(`${kde0} zóna ${z.id}: "${a.id}" nie je artefakt`); });
    z.strazcovia.forEach(s => { if (!data.nepriateliaPodlaId[s.nepriatel]) chyby.push(`${kde0} zóna ${z.id}: neznámy nepriateľ "${s.nepriatel}"`); });
    if (!z.povrch && !z.obnovaHodin) chyby.push(`${kde0} zóna ${z.id}: podzemná zóna potrebuje "obnovaHodin"`);
    if (z.povrch && !z.poBurke) chyby.push(`${kde0} zóna ${z.id}: povrchová zóna potrebuje "poBurke"`);
  }
  for (const s of data.stanice) for (const m of s.prieskum?.miesta || []) if (m.anomalia && !data.zonyPodlaId[m.anomalia]) chyby.push(`stanice ${s.id}: neznáma anomálna zóna "${m.anomalia}"`);
  for (const x of [...AN.synergie, ...AN.konflikty]) {
    x.artefakty.forEach(a => { if (data.predmetyPodlaId[a]?.kategoria !== 'artefakty') chyby.push(`${kde0} ${x.id}: "${a}" nie je artefakt`); });
    overEfekt(`${kde0} ${x.id}`, x.efekt);
  }
  for (const n of data.nepriatelia) if (n.poskodenieTyp && !AN.odolnosti[n.poskodenieTyp]) chyby.push(`nepriatelia ${n.id}: neznámy typ poškodenia "${n.poskodenieTyp}"`);
  for (const u of AN.radiacia.urovne) overEfekt(`${kde0} radiácia ${u.nazov}`, u.efekt);
}
// Tvorba postavy: kroky, veky, možnosti, balíčky, povahy a vzhľad (hrac/tvorba.json).
{
  const T = data.tvorba, kde0 = 'hrac/tvorba.json';
  const text = (kde, t) => { if (!t?.sk || !t?.en) chyby.push(`${kde}: text potrebuje "sk" aj "en"`); };
  const overBonusy = (kde, m) => {
    Object.keys(m.atributy || {}).forEach(a => { if (!data.atributyPodlaId[a]) chyby.push(`${kde}: neznáma vlastnosť "${a}"`); });
    Object.keys(m.zrucnosti || {}).forEach(s => overSkill(kde, s));
    Object.keys(m.reputacia || {}).forEach(f => { if (!data.frakciePodlaId[f]) chyby.push(`${kde}: neznáma frakcia "${f}"`); });
    for (const [os, n] of Object.entries(m.povaha || {})) if (!T.osi[os] || ![-1, 0, 1].includes(n)) chyby.push(`${kde}: povaha "${os}" musí byť os z 'osi' a hodnota −1, 0 alebo +1`);
  };
  const veky = new Set(T.veky.map(v => v.id));
  for (const v of T.veky) { text(`${kde0} vek ${v.id}`, v.nazov); overBonusy(`${kde0} vek ${v.id}`, v); }
  const kroky = new Set();
  for (const k of T.kroky) {
    const kde = `${kde0} krok ${k.id}`;
    if (kroky.has(k.id)) chyby.push(`${kde}: id je dvakrát`); kroky.add(k.id);
    if (!T.fazy.some(f => f.id === k.faza)) chyby.push(`${kde}: neznáma fáza "${k.faza}"`);
    (k.veky || []).forEach(v => { if (!veky.has(v)) chyby.push(`${kde}: neznámy vek "${v}"`); });
    text(kde, k.otazka);
    const ids = new Set();
    for (const m of k.moznosti) {
      const kdeM = `${kde}/${m.id}`;
      if (ids.has(m.id)) chyby.push(`${kdeM}: id je dvakrát`); ids.add(m.id);
      text(kdeM, m.nazov); text(kdeM, m.text); overBonusy(kdeM, m);
      if (k.vyvazeny) {
        const atr = Object.values(m.atributy || {}), zr = Object.values(m.zrucnosti || {}).reduce((x, y) => x + y, 0);
        if (atr.length !== 1 || atr[0] !== 1 || zr !== 2) chyby.push(`${kdeM}: vyvážená možnosť dáva presne +1 k jednej vlastnosti a spolu +2 do zručností`);
      }
      if (k.typ === 'start') {
        if (!data.stanicePodlaId[m.stanica]) chyby.push(`${kdeM}: neznáma stanica "${m.stanica}"`);
        else if (data.stanicePodlaId[m.stanica].kostra) chyby.push(`${kdeM}: stanica "${m.stanica}" je len kostra – na štart musí byť dokončená`);
        if (!T.balicky[m.balicek]) chyby.push(`${kdeM}: neznámy balíček "${m.balicek}"`);
      }
    }
  }
  if (T.kroky.filter(k => k.typ === 'start').length !== 1) chyby.push(`${kde0}: práve jeden krok musí mať "typ": "start"`);
  for (const [id, b] of Object.entries(T.balicky)) {
    for (const [slot, p] of Object.entries(b.vybava)) {
      overPredmet(`${kde0} balíček ${id}`, p);
      if (data.predmetyPodlaId[p] && data.predmetyPodlaId[p].slot !== slot) chyby.push(`${kde0} balíček ${id}: "${p}" nepatrí do slotu "${slot}"`);
    }
    Object.keys(b.inventar).forEach(p => overPredmet(`${kde0} balíček ${id}`, p));
  }
  if (T.povahy.at(-1).svedomie || T.povahy.at(-1).poriadok) chyby.push(`${kde0}: posledná povaha musí byť bez podmienok`);
  for (const v of T.vzhlad.vrstvy) for (const m of v.moznosti) if (m.uspech && !data.uspechyPodlaId[m.uspech]) chyby.push(`${kde0} vzhľad ${v.id}/${m.id}: neznámy úspech "${m.uspech}"`);
  for (const v of T.vzhlad.vrstvy) if (v.moznosti[0].uspech) chyby.push(`${kde0} vzhľad ${v.id}: prvá možnosť nesmie byť zamknutá`);
  for (const p of data.predmety) if (p.kresba && !T.vzhlad.vybava[p.slot]?.[p.kresba.tvar]) chyby.push(`predmety ${p.id}: neznámy tvar kresby "${p.kresba.tvar}" pre slot "${p.slot}"`);
}
for (const p of data.povolania.povolania) (p.zrucnosti || []).forEach(s => overSkill(`hrac/povolania.json ${p.id} zrucnosti`, s));

for (const p of data.predmety) {
  if (p.slot && !data.SLOTY.includes(p.slot)) chyby.push(`predmety ${p.id}: neznámy slot "${p.slot}"`);
  if (p.strelivo) overPredmet(`predmety ${p.id} strelivo`, p.strelivo);
  if (p.typ && !data.boj.typyZbrani[p.typ]) chyby.push(`predmety ${p.id}: neznámy typ zbrane "${p.typ}"`);
  if (!p.stack && !p.zivotnost) chyby.push(`predmety ${p.id}: nestohovateľný predmet potrebuje "zivotnost"`);
  overEfekt(`predmety ${p.id}`, p.efekt);
  const kde = `predmety/${p._subor} ${p.id}`;
  if (!data.KATEGORIE.includes(p.kategoria)) chyby.push(`${kde}: neznáma kategória "${p.kategoria}"`);
  if (!data.raritaPodlaId[p.rarita]) chyby.push(`${kde}: neznáma rarita "${p.rarita}"`);
  if (!['predvojnovy', 'povojnovy'].includes(p.povod)) chyby.push(`${kde}: pôvod musí byť predvojnovy alebo povojnovy`);
  for (const l of p.lokality || []) if (!data.lokalityPodlaId[l]) chyby.push(`${kde}: neznáma lokalita "${l}"`);
  for (const id of Object.keys(p.recyklacia || {})) overPredmet(`${kde} recyklacia`, id);
  if (p.plan && !data.recepty.some(r => r.vysledok === p.plan)) chyby.push(`${kde}: plán "${p.plan}" nemá recept v recepty.json`);
  if (p.unikatny && !p.maxVoSvete) chyby.push(`${kde}: unikátny predmet potrebuje "maxVoSvete"`);
  if (!(p.vaha >= 0) || !(p.cena >= 0)) chyby.push(`${kde}: chýba váha alebo cena`);
  if (p.vaha > 0 && !(p.objem > 0)) chyby.push(`${kde}: chýba objem`);
}
for (const l of data.lokality) {
  for (const k of Object.keys(l.kategorie)) if (!data.KATEGORIE.includes(k)) chyby.push(`lokality ${l.id}: neznáma kategória "${k}"`);
  for (const r of Object.keys(l.rarita)) if (!data.raritaPodlaId[r]) chyby.push(`lokality ${l.id}: neznáma rarita "${r}"`);
}
for (const r of data.recepty) {
  overPredmet(`recepty ${r.id}`, r.vysledok); overSkill(`recepty ${r.id}`, r.skill);
  Object.keys(r.suroviny).forEach(id => overPredmet(`recepty ${r.id} suroviny`, id));
  r.naradie.forEach(id => overPredmet(`recepty ${r.id} naradie`, id));
  if (r.plan) overPredmet(`recepty ${r.id} plan`, r.plan);
}
for (const id of data.ekonomika.opravaVlastna.naradie) overPredmet('pravidla/ekonomika.json opravaVlastna', id);
for (const [povod, rozd] of Object.entries(data.stavy.rozdelenie)) for (const st of Object.keys(rozd)) if (!data.stavPodlaId[st]) chyby.push(`pravidla/stav.json rozdelenie ${povod}: neznámy stav "${st}"`);
for (const t of data.korist) for (const p of t.polozky) overPredmet(`korist ${t.id}`, p.predmet);
for (const n of data.nepriatelia) {
  if (!data.koristPodlaId[n.korist]) chyby.push(`nepriatelia ${n.id}: neznáma tabuľka koristi "${n.korist}"`);
  if (n.vybava && !data.lokalityPodlaId[n.vybava.lokalita]) chyby.push(`nepriatelia ${n.id}: neznáma lokalita výbavy "${n.vybava.lokalita}"`);
}
// Cestovanie po bodoch a mapa metra.
for (const t of data.cesta.typy) {
  if (!['ticho', 'nalez', 'odbocka', 'udalost', 'stretnutie', 'ukryt'].includes(t.id)) chyby.push(`pravidla/cesta.json: neznámy typ bodu "${t.id}"`);
  for (const l of t.lokality || []) if (!data.lokalityPodlaId[l]) chyby.push(`pravidla/cesta.json ${t.id}: neznáma lokalita "${l}"`);
  for (const m of t.miesta || []) if (!data.lokalityPodlaId[m.typ]) chyby.push(`pravidla/cesta.json ${t.id}: neznáma lokalita "${m.typ}"`);
  if (t.skill && !data.skillyPodlaId[t.skill]) chyby.push(`pravidla/cesta.json ${t.id}: neznámy skill "${t.skill}"`);
  if (t.id === 'odbocka') {
    if (!t.mriezka || !t.schranky?._inak?.length) chyby.push('pravidla/cesta.json odbocka: chýba mriezka alebo schranky._inak');
    else if (!data.skillyPodlaId[t.mriezka.zamknuta?.skill]) chyby.push(`pravidla/cesta.json odbocka: neznámy skill zámku "${t.mriezka.zamknuta?.skill}"`);
  }
  if (t.obtiaznost && data.kocky.obtiaznosti[t.obtiaznost] === undefined) chyby.push(`pravidla/cesta.json ${t.id}: neznáma obtiažnosť "${t.obtiaznost}"`);
}
// Rozloženia miest v tuneloch: rovnaká šírka riadkov, jeden vchod na okraji, všetko dosiahnuteľné (aj keď sú na všetkých 'S' schránky).
for (const [typ, zoznam] of Object.entries(data.miestnosti.rozlozenia)) {
  if (typ !== '_inak' && !data.lokalityPodlaId[typ]) chyby.push(`miestnosti.json: neznámy typ lokality "${typ}"`);
  for (const r of zoznam) {
    const kde = `miestnosti.json ${r.id}`, m = r.mapa, W = m[0]?.length;
    if (!m.length || m.some(x => x.length !== W)) { chyby.push(`${kde}: riadky nemajú rovnakú dĺžku`); continue; }
    if (/[^#.xSZDU~=]/.test(m.join(''))) chyby.push(`${kde}: neznámy znak v mape`);
    const dvere = [];
    m.forEach((riadok, y) => [...riadok].forEach((c, x) => { if (c === 'D') dvere.push([x, y]); }));
    if (dvere.length !== 1 || !(dvere[0][0] === 0 || dvere[0][1] === 0 || dvere[0][0] === W - 1 || dvere[0][1] === m.length - 1)) { chyby.push(`${kde}: musí mať presne jeden vchod 'D' na okraji`); continue; }
    if (!m.join('').includes('S')) chyby.push(`${kde}: chýba miesto na schránku 'S'`);
    const pod = (x, y) => '.ZU~=D'.includes(m[y]?.[x] ?? '#');
    const [dx, dy] = dvere[0], videl = new Set([`${dx},${dy}`]), fronta = [[dx, dy]];
    while (fronta.length) { const [x, y] = fronta.shift(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + a},${y + b}`; if (!videl.has(k) && pod(x + a, y + b)) { videl.add(k); fronta.push([x + a, y + b]); } } }
    m.forEach((riadok, y) => [...riadok].forEach((c, x) => {
      if (pod(x, y) && !videl.has(`${x},${y}`)) chyby.push(`${kde}: políčko ${x},${y} je nedosiahnuteľné`);
      if (c === 'S' && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => videl.has(`${x + a},${y + b}`))) chyby.push(`${kde}: k schránke ${x},${y} sa nedá prísť`);
    }));
  }
}
if (!data.miestnosti.rozlozenia._inak?.length) chyby.push('miestnosti.json: chýba všeobecné rozloženie _inak');
data.rozlozeniaPodlaId = Object.fromEntries(Object.values(data.miestnosti.rozlozenia).flat().map(r => [r.id, r]));
for (const k of data.ukryt.vybavenie || []) for (const [i, u] of k.urovne.entries()) {
  for (const id of Object.keys(u.cena.suroviny)) if (!data.predmetyPodlaId[id]) chyby.push(`pravidla/ukryt.json vybavenie ${k.id} ${i + 1}: neznámy predmet "${id}"`);
  for (const e of Object.keys(u.ucinok)) if (!['skrysaKg', 'ochrana', 'odpocinokZivoty', 'odpocinokRadiacia', 'cooldown'].includes(e)) chyby.push(`pravidla/ukryt.json vybavenie ${k.id}: neznámy účinok "${e}"`);
}
// Skrýše na staniciach (pravidla/skryse.json)
{
  const K = data.skryse;
  for (const [i, u] of K.bedna.urovne.entries()) for (const id of Object.keys(u.cena.suroviny)) if (!data.predmetyPodlaId[id]) chyby.push(`pravidla/skryse.json bedňa ${i + 1}: neznámy predmet "${id}"`);
  for (const t of ['bar', 'umyvaren']) if (!['jednorazovo', 'najom'].includes(K[t].predvolene.platba)) chyby.push(`pravidla/skryse.json ${t}: platba musí byť jednorazovo alebo najom`);
  if (!(K.najom.dni > 0)) chyby.push('pravidla/skryse.json: najom.dni musí byť kladné');
}
for (const u of data.ukryt.urovne) for (const id of Object.keys(u.cena.suroviny)) if (!data.predmetyPodlaId[id]) chyby.push(`pravidla/ukryt.json úroveň ${u.uroven}: neznámy predmet "${id}"`);
for (const l of data.linky) for (const s of l.stanice) if (!data.mapa.stanice[s]) chyby.push(`stanice/mapa.json: chýbajú súradnice stanice "${s}"`);
for (const s of Object.keys(data.mapa.stanice)) if (!data.stanicePodlaId[s]) chyby.push(`stanice/mapa.json: neznáma stanica "${s}"`);
for (const u of data._zleUpravy) chyby.push(`stanice/spojenia.json: úsek ${u.z} – ${u.do} nie sú susedné stanice na linke`);
for (const l of data.linky) for (const id of l.stanice) if (!data.stanicePodlaId[id]) chyby.push(`stanice/linky.json ${l.id}: neznáma stanica "${id}"`);
for (const s of data.stanice) if (!data.linky.some(l => l.stanice.includes(s.id))) chyby.push(`stanice ${s.id}: nie je na žiadnej linke (stanice/linky.json)`);
for (const s of data.stanice) {
  (s.obchodnik?.ponuka || []).forEach(id => overPredmet(`stanice ${s.id} obchodnik`, id));
  (s.obchodnik?.vykupuje || []).forEach(k => { if (!data.KATEGORIE.includes(k)) chyby.push(`stanice ${s.id} obchodnik vykupuje: neznáma kategória "${k}"`); });
  (s.zberatel?.kategorie || []).forEach(k => { if (!data.KATEGORIE.includes(k)) chyby.push(`stanice ${s.id} zberatel: neznáma kategória "${k}"`); });
  if (!s.prieskum?.miesta?.length) chyby.push(`stanice ${s.id}: prieskum potrebuje aspoň jedno miesto`);
  for (const m of s.prieskum?.miesta || []) {
    if (!data.lokalityPodlaId[m.typ]) chyby.push(`stanice ${s.id} miesto "${m.nazov}": neznámy typ lokality "${m.typ}"`);
    if (m.pristup) overSkill(`stanice ${s.id} miesto "${m.nazov}"`, m.pristup.skill);
  }
  for (const k of Object.keys(s.dopyt || {})) if (!data.KATEGORIE.includes(k)) chyby.push(`stanice ${s.id} dopyt: neznáma kategória "${k}"`);
  for (const st of s.prieskum?.stretnutia || []) if (!data.nepriateliaPodlaId[st.nepriatel]) chyby.push(`stanice ${s.id}: neznámy nepriateľ "${st.nepriatel}"`);
  if (s.frakcia && !data.frakciePodlaId[s.frakcia]) chyby.push(`stanice ${s.id}: neznáma frakcia "${s.frakcia}"`);
}
for (const u of data.udalosti) for (const v of u.volby) {
  if (v.hod) overSkill(`udalosti ${u.id}`, v.hod.skill);
  for (const vetva of [v.uspech, v.neuspech].filter(Boolean)) {
    Object.keys(vetva.odmena?.predmety || {}).forEach(id => overPredmet(`udalosti ${u.id}`, id));
    if (vetva.nasledky?.boj && !data.nepriateliaPodlaId[vetva.nasledky.boj.nepriatel]) chyby.push(`udalosti ${u.id}: neznámy nepriateľ "${vetva.nasledky.boj.nepriatel}"`);
  }
  if (v.hod && !v.neuspech) chyby.push(`udalosti ${u.id}: voľba s hodom potrebuje "neuspech"`);
}
// ---------- NPC ----------
{
  const NP = data.npcPravidla, STAT = ['sila', 'obratnost', 'intelekt', 'charizma', 'vsimavost', 'technika', 'medicina', 'boj', 'obchod', 'remeslo', 'zakradanie', 'prezitie', 'vyjednavanie', 'vedenie'];
  for (const sp of Object.values(NP.specializacie)) overEfekt('npc/pravidla.json specializacie', sp.efekt);
  for (const pr of Object.values(NP.prace)) Object.keys(pr.produkcia).forEach(id => overPredmet('npc/pravidla.json prace', id));
  const mena = new Set(), texty = new Set(), povahy = new Set(), ids = new Set();
  const miestaStanice = st => (data.stanicePodlaId[st]?.prieskum?.miesta || []).map(m => m.nazov);
  for (const n of data.npc) {
    const kde = `npc/postavy.json ${n.id}`;
    if (ids.has(n.id)) chyby.push(`${kde}: id je dvakrát`); ids.add(n.id);
    if (mena.has(n.meno)) chyby.push(`${kde}: meno "${n.meno}" už má iná postava`); mena.add(n.meno);
    const povaha = [n.typ, ...n.osobnost].join('|');
    if (povahy.has(povaha)) chyby.push(`${kde}: rovnaká kombinácia osobnosti ako iná postava`); povahy.add(povaha);
    for (const t of Object.values(n.zivotopis)) { if (t !== 'Neznáme.' && texty.has(t)) chyby.push(`${kde}: rovnaký text životopisu ako iná postava`); texty.add(t); }
    if (n.vzdialeny ? n.stanica : !data.stanicePodlaId[n.stanica]) chyby.push(`${kde}: stanica "${n.stanica}" (vzdialené postavy majú stanica null a domov)`);
    if (n.frakcia && !data.frakciePodlaId[n.frakcia]) chyby.push(`${kde}: neznáma frakcia "${n.frakcia}"`);
    if (n.specializacia && !NP.specializacie[n.specializacia]) chyby.push(`${kde}: neznáma špecializácia "${n.specializacia}"`);
    for (const st of STAT) if (!(n.statistiky[st] >= 1 && n.statistiky[st] <= 20)) chyby.push(`${kde}: štatistika ${st} musí byť 1–20`);
    const vz = new Set();
    for (const v of n.vztahy) { if (!ids.has(v.npc) && !data.npc.some(x => x.id === v.npc)) chyby.push(`${kde}: vzťah k neznámej postave "${v.npc}"`); if (vz.has(v.npc)) chyby.push(`${kde}: dva vzťahy k "${v.npc}"`); vz.add(v.npc); }
    [...n.obluba.predmety].forEach(id => overPredmet(`${kde} obluba`, id));
    for (const k of n.obluba.kategorie) if (!data.KATEGORIE.includes(k)) chyby.push(`${kde}: obľúbená kategória "${k}"`);
    if (n.verbovanie) Object.keys(n.verbovanie.vplyv || {}).forEach(st => { if (!data.stanicePodlaId[st]) chyby.push(`${kde} verbovanie: neznáma stanica "${st}"`); });
    if (n.verbovanie) Object.keys(n.verbovanie.vyzaduje || {}).forEach(id => { if (!data.npc.some(x => x.id === id)) chyby.push(`${kde} verbovanie: neznáma postava "${id}"`); });
    if (n.sluzba && !n.stanica) chyby.push(`${kde}: služba bez stanice`);
    const overEfekty = (k2, e) => {
      if (!e) return;
      for (const id of Object.keys(e.dovera || {})) if (!data.npc.some(x => x.id === id)) chyby.push(`${k2}: dôvera k neznámej postave "${id}"`);
      for (const id of Object.keys({ ...e.predmety, ...e.minPredmety })) overPredmet(k2, id);
      for (const f of Object.keys(e.reputacia || {})) if (!data.frakciePodlaId[f]) chyby.push(`${k2}: neznáma frakcia "${f}"`);
      for (const st of Object.keys(e.vplyv || {})) if (!data.stanicePodlaId[st]) chyby.push(`${k2}: vplyv na neznámej stanici "${st}"`);
      for (const id of [e.smrt, e.zmizne].filter(Boolean)) if (!data.npc.some(x => x.id === id)) chyby.push(`${k2}: neznáma postava "${id}"`);
      if (e.odomkni) { const t = data.npc.find(x => x.id === e.odomkni.npc); if (!t?.tajomstva.some(x => x.id === e.odomkni.tajomstvo)) chyby.push(`${k2}: neznáme tajomstvo ${JSON.stringify(e.odomkni)}`); }
      Object.keys(e.odmenaSkill || {}).forEach(sk => overSkill(k2, sk));
    };
    if (n.uloha) {
      const u = n.uloha;
      u.kroky.forEach((k, i) => {
        const k2 = `${kde} úloha krok ${i + 1}`;
        if (!['doniest', 'preskumaj', 'nastanici', 'rozhovor', 'naboje', 'volba'].includes(k.typ)) chyby.push(`${k2}: neznámy typ "${k.typ}"`);
        if (k.typ === 'doniest') overPredmet(k2, k.predmet);
        if ((k.typ === 'preskumaj' || k.typ === 'nastanici') && !data.stanicePodlaId[k.stanica]) chyby.push(`${k2}: neznáma stanica "${k.stanica}"`);
        if (k.typ === 'preskumaj' && !miestaStanice(k.stanica).includes(k.miesto)) chyby.push(`${k2}: stanica ${k.stanica} nemá miesto "${k.miesto}"`);
        if (k.typ === 'rozhovor' && !data.npc.some(x => x.id === k.npc)) chyby.push(`${k2}: neznáma postava "${k.npc}"`);
        if (k.typ === 'volba') { if (i !== u.kroky.length - 1) chyby.push(`${k2}: voľba musí byť posledný krok`); k.moznosti.forEach((m, j) => { overEfekty(`${k2} možnosť ${j + 1}`, m.efekty); Object.keys(m.vyzaduje || {}).forEach(id => overPredmet(k2, id)); }); }
      });
      overEfekty(`${kde} úloha odmena`, u.odmena);
      if (u.kroky[u.kroky.length - 1].typ !== 'volba' && !u.odmena) chyby.push(`${kde}: úloha bez voľby potrebuje "odmena"`);
    }
  }
  for (const sp of data.spojenia) for (const s of [sp.z, sp.do]) if (!data.stanicePodlaId[s]) chyby.push(`stanice/spojenia.json: neznáma stanica "${s}"`);
}

// ---------- Rekruti ----------
{
  const R = data.rekruti;
  for (const pov of R.povolania) {
    const kde = `npc/rekruti.json ${pov.id}`;
    if (!data.npcPravidla.specializacie[pov.specializacia]) chyby.push(`${kde}: neznáma špecializácia "${pov.specializacia}"`);
    const n = Object.keys(pov.skilly).length;
    if (n < 2 || n > 4) chyby.push(`${kde}: rekrut má mať 2–4 skilly`);
    for (const [sk, [a, b]] of Object.entries(pov.skilly)) { overSkill(kde, sk); if (!(a >= 1 && b <= 10 && a <= b)) chyby.push(`${kde}: skill ${sk} musí byť v rozsahu 1–10`); }
    for (const t of Object.keys(pov.vaha)) if (!data.stanice.some(s => s.typ === t)) chyby.push(`${kde}: neznámy typ stanice "${t}"`);
  }
  for (const [pr, sk] of Object.entries(R.praceZoSkillu).filter(([k]) => !k.startsWith("_"))) { if (!data.npcPravidla.prace[pr]) chyby.push(`npc/rekruti.json praceZoSkillu: neznáma práca "${pr}"`); overSkill('npc/rekruti.json praceZoSkillu', sk); }
}

// ---------- Správa staníc ----------
{
  const S = data.sprava, HOD = S.hodnoty.hodnoty.map(h => h.id);
  S.formyPodlaId = podlaId(S.formy); S.stavbyPodlaId = podlaId(S.stavby); S.zakonyPodlaId = podlaId(S.zakony);
  S.udalostiPodlaId = podlaId(S.udalosti.udalosti); S.dohodyPodlaId = podlaId(S.dohody);
  S.staniceSpravaPodlaId = podlaId(S.stanice.stanice);
  S.funkciePodlaId = podlaId(S.pravidla.funkcie);
  // Oblasť "ustava" má za možnosti formy vlády.
  S.zakonyPodlaId.ustava.moznosti = S.formy.map(f => ({ id: f.id, nazov: f.nazov, popis: f.popis, hodnoty: f.hodnoty, efekty: f.efekty || {} }));
  const EF = ['cenaNakup', 'cenaVykup', 'lekarCena', 'opravaCena', 'danZKoristi', 'danZObchodu', 'vstupne', 'cudzinciObchod', 'poplatokOdchod',
    'produkcia', 'spotrebaJedla', 'spotrebaVody', 'spotrebaEnergie', 'prispevky', 'vydavky', 'rast', 'cenaZbrani', 'cestaDc', 'cestaCas',
    'kapacita', 'xp', 'vyrobaBonus', 'strajkPovoleny', 'povstanieRiziko', 'bezpecnost', 'skrinkyKg'];
  const overH = (kde, h) => Object.keys(h || {}).forEach(k => { if (!HOD.includes(k)) chyby.push(`${kde}: neznáma hodnota "${k}"`); });
  const overE = (kde, e) => Object.keys(e || {}).forEach(k => { if (!EF.includes(k)) chyby.push(`${kde}: neznámy efekt "${k}"`); });
  for (const f of S.formy) { overH(`sprava/formy.json ${f.id}`, f.hodnoty); overE(`sprava/formy.json ${f.id}`, f.efekty); }
  for (const o of S.zakony) for (const m of o.moznosti) { overH(`sprava/zakony.json ${o.id}.${m.id}`, m.hodnoty); overE(`sprava/zakony.json ${o.id}.${m.id}`, m.efekty); }
  for (const st of S.stavby) st.urovne.forEach((u, i) => {
    const kde = `sprava/stavby.json ${st.id} úroveň ${i + 1}`;
    overH(kde, u.hodnoty); overE(kde, u.efekty);
    Object.keys(u.suroviny).forEach(id => overPredmet(kde, id));
    Object.keys(u.produkcia).forEach(z => { if (!['jedlo', 'voda', 'energia'].includes(z)) chyby.push(`${kde}: neznáma zásoba "${z}"`); });
  });
  for (const sk of S.skupiny.skupiny) overH(`sprava/skupiny.json ${sk.id}`, sk.vahy);
  for (const u of S.udalosti.udalosti) {
    const kde = `sprava/udalosti.json ${u.id}`;
    const p = u.podmienky;
    overH(kde, p.hodnotaPod); overH(kde, p.hodnotaNad);
    for (const [o, z] of Object.entries(p.zakon || {})) if (!S.zakonyPodlaId[o]?.moznosti.some(m => m.id === z)) chyby.push(`${kde}: neznámy zákon ${o}.${z}`);
    for (const g of Object.keys(p.skupinaPod || {})) if (!S.skupiny.skupiny.some(x => x.id === g)) chyby.push(`${kde}: neznáma skupina "${g}"`);
    for (const v of u.moznosti) {
      overH(`${kde}.${v.id}`, v.dosledky.hodnoty);
      if (v.dosledky.docasne) overE(`${kde}.${v.id}`, v.dosledky.docasne.efekty);
      if (v.dosledky.nasleduje && !S.udalosti.udalosti.some(x => x.id === v.dosledky.nasleduje.udalost)) chyby.push(`${kde}.${v.id}: neznáma udalosť "${v.dosledky.nasleduje.udalost}"`);
    }
  }
  for (const d of S.dohody) overE(`sprava/diplomacia.json ${d.id}`, Object.fromEntries(Object.entries(d.efekty).filter(([k]) => !['bezVstupneho', 'minVztah', 'zakazObchodu', 'clo'].includes(k))));
  for (const st of data.stanice) if (!st.kostra && !S.staniceSpravaPodlaId[st.id]) chyby.push(`sprava/stanice.json: chýba stanica "${st.id}"`);
  for (const k of ['skandal', 'vydieranie']) overSkill(`sprava/moc.json ${k}`, S.moc[k].skill);
  overSkill('sprava/moc.json tresty.poprava', S.moc.tresty.moznosti.poprava.utekSkill);
  for (const s of S.stanice.stanice) {
    const kde = `sprava/stanice.json ${s.id}`;
    if (!data.stanicePodlaId[s.id]) chyby.push(`${kde}: neznáma stanica`);
    if (!S.formyPodlaId[s.forma]) chyby.push(`${kde}: neznáma forma "${s.forma}"`);
    overH(kde, s.zaklad);
    for (const h of HOD) if (h !== 'spokojnost' && !(h in s.zaklad)) chyby.push(`${kde}: chýba základ hodnoty "${h}"`);
    for (const o of S.zakony) if (o.id !== 'ustava' && !o.moznosti.some(m => m.id === s.zakony[o.id])) chyby.push(`${kde}: chýba alebo neznámy zákon v oblasti "${o.id}"`);
    for (const [st2, u] of Object.entries(s.stavby)) if (!S.stavbyPodlaId[st2] || u > S.stavbyPodlaId[st2].urovne.length) chyby.push(`${kde}: stavba "${st2}"`);
    if (!s.rada.some(r => r.npc === s.vodca)) chyby.push(`${kde}: vodca musí byť v rade`);
    for (const r of s.rada) { if (data.npcPodlaId[r.npc]?.stanica !== s.id) chyby.push(`${kde}: člen rady "${r.npc}" nie je postava z tejto stanice`); overH(kde, r.preferencie); }
  }
  for (const v of S.stanice.vztahy.zoznam) {
    for (const x of [v.a, v.b]) if (!data.stanicePodlaId[x]) chyby.push(`sprava/stanice.json vztahy: neznáma stanica "${x}"`);
    for (const d of v.dohody) if (!S.dohodyPodlaId[d]?.obojstranna) chyby.push(`sprava/stanice.json vztahy: dohoda "${d}" musí byť obojstranná`);
  }
}

// Ručne napísaní obyvatelia (data/npc/obyvatelia.json).
{
  const R = nacitaj('npc/obyvatelia.json').obyvatelia, videne = new Set();
  for (const o of R) {
    const kde = `npc/obyvatelia.json ${o.id || '?'}`;
    if (!/^[a-z0-9_]+$/.test(o.id || '')) chyby.push(`${kde}: id musí byť z malých písmen, číslic a _`);
    if (videne.has(o.id)) chyby.push(`${kde}: id je dvakrát`);
    videne.add(o.id);
    for (const k of ['stanica', 'meno', 'vek', 'pohlavie', 'povolanie', 'povaha', 'pribeh']) if (o[k] === undefined || o[k] === '') chyby.push(`${kde}: chýba "${k}"`);
    if (o.stanica && !data.stanicePodlaId[o.stanica]) chyby.push(`${kde}: neznáma stanica "${o.stanica}"`);
    if (o.pohlavie && !['muž', 'žena'].includes(o.pohlavie)) chyby.push(`${kde}: pohlavie je "muž" alebo "žena"`);
    if (o.vek !== undefined && !(Number.isInteger(o.vek) && o.vek >= 5 && o.vek <= 100)) chyby.push(`${kde}: vek 5–100`);
    if (data.npc.some(n => n.meno === o.meno)) chyby.push(`${kde}: meno "${o.meno}" má už hlavná postava`);
  }
}

// Denné rozvrhy NPC (data/npc/rozvrhy.json + rezim v postavách).
{
  const RZ = data.rozvrhy;
  const overBloky = (kde, bloky) => {
    if (!Array.isArray(bloky) || !bloky.length) return chyby.push(`${kde}: rozvrh je prázdny`);
    for (const b of bloky) {
      if (typeof b.od !== 'number' || b.od < 0 || b.od >= 24) chyby.push(`${kde}: zlá hodina "od" ${b.od}`);
      if (!RZ.cinnosti[b.typ]) chyby.push(`${kde}: neznámy typ činnosti "${b.typ}"`);
      if (b.miesto !== '@praca' && !RZ.miesta[b.miesto]) chyby.push(`${kde}: neznáme miesto "${b.miesto}"`);
      if (b.kde && !data.stanicePodlaId[b.kde]) chyby.push(`${kde}: neznáma stanica "${b.kde}"`);
      if (!b.text) chyby.push(`${kde}: blok bez textu`);
    }
    if (new Set(bloky.map(b => b.od)).size !== bloky.length) chyby.push(`${kde}: dva bloky začínajú v rovnakú hodinu`);
  };
  for (const n of data.npc) {
    overBloky(`npc/postavy.json ${n.id} rezim`, n.rezim);
    for (const [d, b] of Object.entries(n.rezimDni || {})) {
      if (!/^[1-7]$/.test(d)) chyby.push(`npc/postavy.json ${n.id}: rezimDni "${d}" (deň 1–7)`);
      overBloky(`npc/postavy.json ${n.id} rezimDni ${d}`, b);
    }
    if (n.chronotyp && !(n.chronotyp in RZ.chronotypy)) chyby.push(`npc/postavy.json ${n.id}: neznámy chronotyp "${n.chronotyp}"`);
    for (const k of n.uloha?.kroky || []) if (k.hodiny && (!Array.isArray(k.hodiny) || k.hodiny.length !== 2 || k.hodiny.some(x => !Number.isInteger(x) || x < 0 || x > 24))) chyby.push(`npc/postavy.json ${n.id}: krok úlohy má zlé "hodiny" (napr. [23, 2])`);
    if (n.domovStanica && !data.stanicePodlaId[n.domovStanica]) chyby.push(`npc/postavy.json ${n.id}: neznáma domovStanica "${n.domovStanica}"`);
  }
  for (const z of ['denna', 'nocna', 'odpocinok']) overBloky(`npc/rozvrhy.json rekruti.${z}`, RZ.rekruti[z]);
  for (const [pr, m] of Object.entries(RZ.rekruti.miestoPrace)) if (!RZ.miesta[m]) chyby.push(`npc/rozvrhy.json rekruti.miestoPrace ${pr}: neznáme miesto "${m}"`);
  for (const s of data.stanice) for (const m of Object.keys(s.priestory || {})) if (!RZ.miesta[m]) chyby.push(`stanica ${s.id}: neznámy priestor "${m}"`);
}

// Frakcie: vzťahy, odkazy na mená, znaky.
{
  const F = data.frakcieSubor, typy = Object.keys(F.typyVztahov), hlavne = F.frakcie.filter(f => f.typ === 'hlavna');
  for (const f of F.frakcie) {
    const kde = `frakcie.json ${f.id}`;
    if (!['hlavna', 'mensia'].includes(f.typ)) chyby.push(`${kde}: typ je "hlavna" alebo "mensia"`);
    if (!f.nazov || !f.hud?.farba || !f.hud?.ikona) chyby.push(`${kde}: chýba nazov alebo hud (farba, ikona)`);
    for (const [id, t] of Object.entries(f.vztahy || {})) {
      if (!data.frakciePodlaId[id]) chyby.push(`${kde}: vzťah k neznámej frakcii "${id}"`);
      if (!typy.includes(t)) chyby.push(`${kde}: neznámy typ vzťahu "${t}" (${typy.join(', ')})`);
    }
  }
  for (const a of hlavne) for (const b of hlavne) if (a !== b) {
    if (!a.vztahy?.[b.id]) chyby.push(`frakcie.json: chýba vzťah ${a.id} → ${b.id} (hlavné frakcie musia mať vzťah s každou)`);
    else if (a.vztahy[b.id] !== b.vztahy?.[a.id]) chyby.push(`frakcie.json: vzťah ${a.id} ↔ ${b.id} nie je rovnaký z oboch strán`);
  }
  for (const k of F.konflikty) if (!data.frakciePodlaId[k.frakcia]) chyby.push(`frakcie.json konflikt ${k.id}: neznáma frakcia "${k.frakcia}"`);
  const zvysne = JSON.stringify([data.frakcie, data.frakcieInfo]).match(/\{[a-z_0-9]+\}/g);
  if (zvysne) chyby.push(`frakcie.json: odkaz na neznámu frakciu ${[...new Set(zvysne)].join(', ')}`);
}

if (chyby.length) {
  console.error('\nCHYBY V HERNÝCH DÁTACH:\n - ' + chyby.join('\n - ') + '\n');
  throw new Error(`V dátach je ${chyby.length} chýb (pozri vyššie).`);
}

module.exports = data;
