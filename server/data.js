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
  predmety: nacitaj('predmety/predmety.json').predmety,
  kvality: nacitaj('pravidla/kvalita.json').kvality,
  kocky: nacitaj('pravidla/kocky.json'),
  urovne: nacitaj('pravidla/urovne.json'),
  cas: nacitaj('pravidla/cas.json'),
  boj: nacitaj('pravidla/boj.json'),
  prieskum: nacitaj('pravidla/prieskum.json'),
  nepriatelia: nacitaj('nepriatelia.json').nepriatelia,
  korist: nacitaj('korist.json').tabulky,
  stanice: nacitaj('stanice/stanice.json').stanice,
  udalosti: nacitaj('udalosti/udalosti.json').udalosti,
  frakcie: nacitaj('frakcie.json').frakcie,
};
data.predmetyPodlaId = podlaId(data.predmety);
data.kvalityPodlaId = podlaId(data.kvality);
data.nepriateliaPodlaId = podlaId(data.nepriatelia);
data.koristPodlaId = podlaId(data.korist);
data.stanicePodlaId = podlaId(data.stanice);
data.udalostiPodlaId = podlaId(data.udalosti);
data.povolaniaPodlaId = podlaId(data.povolania.povolania);
data.skillyPodlaId = podlaId(data.skilly.skilly);
data.atributyPodlaId = podlaId(data.atributy.atributy);
data.rysyPodlaId = podlaId(data.tvorba.rysy);
data.frakciePodlaId = podlaId(data.frakcie);
data.schopnostiPodlaId = podlaId(data.boj.schopnosti);
data.SLOTY = ['hlava', 'maska', 'telo', 'brnenie', 'ruky', 'nohy', 'batoh', 'hlavna', 'chladna', 'nastroj'];

// ---------- Kontrola ----------
const chyby = [];
const EFEKTY = ['utok', 'utokZblizka', 'utokStrelny', 'poskodenie', 'krit', 'zivoty', 'obrana', 'iniciativa', 'liecenie',
  'kocka', 'korist', 'nosnost', 'cenaNakup', 'cenaPredaj', 'oprava', 'schopnost', 'svetlo'];
function overEfekt(kde, efekt) {
  for (const [k, h] of Object.entries(efekt || {})) {
    if (!EFEKTY.includes(k)) chyby.push(`${kde}: neznámy efekt "${k}"`);
    if (k === 'kocka') for (const s of Object.keys(h)) if (!data.skillyPodlaId[s]) chyby.push(`${kde}: neznámy skill "${s}"`);
    if (k === 'schopnost' && !data.schopnostiPodlaId[h]) chyby.push(`${kde}: neznáma schopnosť "${h}"`);
  }
}
const overPredmet = (kde, id) => { if (!data.predmetyPodlaId[id]) chyby.push(`${kde}: neznámy predmet "${id}"`); };
const overSkill = (kde, id) => { if (!data.skillyPodlaId[id]) chyby.push(`${kde}: neznámy skill "${id}"`); };

for (const zoznam of ['predmety', 'nepriatelia', 'korist', 'stanice', 'udalosti']) {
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
for (const z of data.tvorba.zivoty) {
  if (!data.atributyPodlaId[z.atribut]) chyby.push(`hrac/tvorba.json ${z.id}: neznámy atribút "${z.atribut}"`);
  Object.keys(z.skilly || {}).forEach(s => overSkill(`hrac/tvorba.json ${z.id}`, s));
  if (z.predmet) overPredmet(`hrac/tvorba.json ${z.id}`, z.predmet);
}
for (const u of data.tvorba.prveRoky) for (const m of u.moznosti) {
  Object.keys(m.stanice || {}).forEach(s => { if (!data.stanicePodlaId[s]) chyby.push(`hrac/tvorba.json ${u.id}/${m.id}: neznáma stanica "${s}"`); });
  Object.keys(m.skilly || {}).forEach(s => overSkill(`hrac/tvorba.json ${u.id}/${m.id}`, s));
  if (m.rys && !data.rysyPodlaId[m.rys]) chyby.push(`hrac/tvorba.json ${u.id}/${m.id}: neznámy rys "${m.rys}"`);
  Object.keys(m.reputacia || {}).forEach(f => { if (!data.frakciePodlaId[f]) chyby.push(`hrac/tvorba.json ${u.id}/${m.id}: neznáma frakcia "${f}"`); });
}
for (const [slot, id] of Object.entries(data.tvorba.startVybava)) {
  overPredmet('hrac/tvorba.json startVybava', id);
  if (data.predmetyPodlaId[id] && data.predmetyPodlaId[id].slot !== slot) chyby.push(`hrac/tvorba.json startVybava: "${id}" nepatrí do slotu "${slot}"`);
}
Object.keys(data.tvorba.startInventar).forEach(id => overPredmet('hrac/tvorba.json startInventar', id));
for (const p of data.predmety) {
  if (p.slot && !data.SLOTY.includes(p.slot)) chyby.push(`predmety ${p.id}: neznámy slot "${p.slot}"`);
  if (p.strelivo) overPredmet(`predmety ${p.id} strelivo`, p.strelivo);
  if (p.typ && !data.boj.typyZbrani[p.typ]) chyby.push(`predmety ${p.id}: neznámy typ zbrane "${p.typ}"`);
  if (!p.stack && !p.zivotnost) chyby.push(`predmety ${p.id}: nestohovateľný predmet potrebuje "zivotnost"`);
  overEfekt(`predmety ${p.id}`, p.efekt);
}
for (const t of data.korist) for (const p of t.polozky) overPredmet(`korist ${t.id}`, p.predmet);
for (const n of data.nepriatelia) if (!data.koristPodlaId[n.korist]) chyby.push(`nepriatelia ${n.id}: neznáma tabuľka koristi "${n.korist}"`);
for (const s of data.stanice) {
  (s.obchodnik?.ponuka || []).forEach(id => overPredmet(`stanice ${s.id} obchodnik`, id));
  if (!data.koristPodlaId[s.prieskum?.korist]) chyby.push(`stanice ${s.id}: neznáma tabuľka koristi prieskumu`);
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
if (chyby.length) {
  console.error('\nCHYBY V HERNÝCH DÁTACH:\n - ' + chyby.join('\n - ') + '\n');
  throw new Error(`V dátach je ${chyby.length} chýb (pozri vyššie).`);
}

module.exports = data;
