// Obrázky hry: čo všetko treba nakresliť (zoznam z dát) a čo už je nahrané (public/obrazky/<kategória>/<id>.<webp|png|jpg>).
// Nastavenie: data/obrazky.json. Kým obrázok chýba, hra ukazuje doterajšiu ikonu – nič sa nerozbije.

const fs = require('fs');
const path = require('path');
const data = require('../data');

const KORENE = path.join(__dirname, '..', '..', 'public', 'obrazky');
const O = () => require('../../data/obrazky.json');

// Zoznam položiek pre každý zdroj: { id, nazov, popis, ...polia do promptu }.
function polozky(zdroj) {
  const ludia = () => O().ludia.flatMap(s => Array.from({ length: s.pocet }, (_, i) => ({ id: `${s.id}-${String(i + 1).padStart(2, '0')}`, nazov: `${s.id} ${i + 1}`, popis: s.popis })));
  const Z = {
    predmety: () => data.predmety.filter(p => p.kategoria !== 'artefakty').map(p => ({ id: p.id, nazov: p.nazov, popis: p.popis })),
    // Anomálie a artefakty (Atlas Zóny, inventár, prieskum).
    artefakty: () => data.predmety.filter(p => p.kategoria === 'artefakty').map(p => ({ id: p.id, nazov: p.nazov, popis: p.popis, anomalia: data.anomaliePodlaId[p.anomalia].nazov })),
    anomalie: () => data.anomalie.anomalie.map(a => ({ id: a.id, nazov: a.nazov, popis: a.popis })),
    zony: () => data.anomalie.zony.map(z => ({ id: z.id, nazov: z.nazov, popis: z.popis, kde: z.povrch ? 'on the surface of ruined Prague' : 'underground' })),
    nepriatelia: () => data.nepriatelia.map(n => ({ id: n.id, nazov: n.nazov, popis: n.popis })),
    npc: () => data.npc.map(n => ({ id: n.id, nazov: n.meno, popis: n.vzhlad, vzhlad: n.vzhlad, pohlavie: n.pohlavie === 'žena' ? 'woman' : 'man', vek: n.vek ?? 'unknown', povolanie: n.povolanie })),
    ludia,
    stanice: () => data.stanice.map(s => ({ id: s.id, nazov: s.nazov, popis: s.popis || 'abandoned', linka: s.linka })),
    lokality: () => data.lokality.map(l => ({ id: l.id, nazov: l.nazov, popis: l.popis })),
    linky: () => data.linky.map(l => ({ id: `linka-${l.id}`, nazov: l.id, popis: `linka ${l.id}` })),
    spojenia: () => data.spojenia.map(s => ({ id: `${s.z}__${s.do}`, nazov: `${data.stanicePodlaId[s.z].nazov} – ${data.stanicePodlaId[s.do].nazov}`, popis: s.popis || '' })),
    udalosti: () => data.udalosti.map(u => ({ id: u.id, nazov: u.nazov, popis: u.text })),
    spravaUdalosti: () => data.sprava.udalosti.udalosti.map(u => ({ id: u.id, nazov: u.nazov, popis: u.text })),
    stavby: () => data.sprava.stavby.map(s => ({ id: s.id, nazov: s.nazov, popis: s.popis || '' })),
    frakcie: () => data.frakcie.map(f => ({ id: f.id, nazov: f.nazov, popis: f.hud.znak })),
    hrozby: () => data.frakcieInfo.hrozby.map(h => ({ id: h.id, nazov: h.nazov, popis: h.popis })),
    povolania: () => data.povolania.povolania.map(p => ({ id: p.id, nazov: p.nazov, popis: p.popis || '' })),
    // Karty tvorby postavy: každá možnosť každého kroku (id = krok-moznost) a veky.
    tvorba: () => [...data.tvorba.veky.map(v => ({ id: `vek-${v.id}`, nazov: v.nazov.sk, popis: v.text.en })),
      ...data.tvorba.kroky.flatMap(k => k.moznosti.map(m => ({ id: `${k.id}-${m.id}`, nazov: m.nazov.sk, popis: m.text.en })))],
    vzhlad: () => data.tvorba.vzhlad.vrstvy.flatMap(v => v.moznosti.map(m => ({ id: `${v.id}-${m.id}`, nazov: `${v.nazov.sk}: ${m.nazov.sk}`, popis: m.nazov.en }))),
    ikony: () => [...data.atributy.atributy.map(a => ({ id: `atribut-${a.id}`, nazov: a.nazov, popis: a.popis || '' })), ...data.skilly.skilly.map(s => ({ id: `skill-${s.id}`, nazov: s.nazov, popis: s.popis || '' }))],
    ui: () => O().ui.map(u => ({ id: u.id, nazov: u.id, popis: u.popis, rozmer: u.rozmer, kde: u.kde })),
  };
  if (!Z[zdroj]) throw new Error(`obrazky.json: neznámy zdroj "${zdroj}"`);
  return Z[zdroj]();
}

// Čo je nahrané: { kategória: { id: 'subor.webp' } }. Pri webe sa prečíta raz za minútu.
let cache = null, cacheCas = 0;
function nahrane(znova = false) {
  if (!znova && cache && Date.now() - cacheCas < 60000) return cache;
  const vysledok = {};
  for (const k of new Set(O().kategorie.map(k => k.id))) {
    const dir = path.join(KORENE, k);
    vysledok[k] = {};
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const m = f.match(/^(.+)\.(webp|png|jpe?g)$/i);
      if (!m) continue;
      const id = m[1], staryJe = vysledok[k][id];
      // ak je viac formátov, prednosť má webp, potom png, potom jpg
      const poradie = x => ['webp', 'png', 'jpg', 'jpeg'].indexOf(x.split('.').pop().toLowerCase());
      if (!staryJe || poradie(f) < poradie(staryJe)) vysledok[k][id] = f;
    }
  }
  cache = vysledok; cacheCas = Date.now();
  return vysledok;
}

// Úplný zoznam toho, čo treba (pre nástroj npm run obrazky).
function zoznam() {
  const N = nahrane(true), styl = O().styl;
  return O().kategorie.flatMap(k => polozky(k.zdroj).map(x => ({
    kategoria: k.id, kategoriaNazov: k.nazov, id: x.id, nazov: x.nazov, subor: `public/obrazky/${k.id}/${x.id}.webp`,
    rozmer: x.rozmer || k.rozmer, pomer: k.pomer, kde: x.kde || k.kde, volitelne: !!k.volitelne,
    prompt: `${k.prompt.replace(/\{(\w+)\}/g, (_, p) => x[p] ?? '').replace(/[.\s]+$/, '')}. Style: ${styl}`,
    hotovo: !!N[k.id]?.[x.id],
  })));
}

// Portrét bežného človeka (obyvateľ, rekrut): vyberie z nahraných obrázkov skupiny podľa pohlavia a veku,
// vždy ten istý pre to isté meno. Keď v skupine nič nie je, vráti null (ostane kreslený portrét).
function ludia(meno, pohlavie, vek) {
  const s = O().ludia.find(x => x.pohlavie === pohlavie && vek >= x.vek[0] && vek <= x.vek[1]);
  if (!s) return null;
  const moje = Object.keys(nahrane()['ludia'] || {}).filter(id => id.startsWith(s.id + '-')).sort();
  if (!moje.length) return null;
  let h = 0;
  for (const z of meno) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  return moje[h % moje.length];
}

module.exports = { nahrane, zoznam, polozky, KORENE, ludia };
