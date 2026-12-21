// Generátor bežných obyvateľov stanice (zadanie NPC §15). Dopĺňajú populáciu, nie sú to príbehové postavy.
// Každá stanica dostane vždy tých istých ľudí (náhoda so semienkom z id stanice), takže sa nemenia pri každom načítaní.
// Kontrola duplicít: meno ani dvojica (povolanie, povaha) sa na stanici neopakujú a nepoužijú sa mená unikátnych postáv.

const data = require('../data');

// Jednoduchý generátor náhodných čísel so semienkom (mulberry32) – rovnaké semienko = rovnaké čísla.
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
const cache = {};

function obyvatelia(stanicaId) {
  if (cache[stanicaId]) return cache[stanicaId];
  const G = require('../../data/npc/generator.json');
  const s = data.stanicePodlaId[stanicaId];
  const r = nahoda('obyvatelia:' + stanicaId);
  const vyber = z => z[Math.floor(r() * z.length)];
  const unikatneMena = new Set(data.npc.map(n => n.meno));
  const mena = new Set(), kombinacie = new Set(), vety = new Set();
  const vysledok = [];
  for (let pokus = 0; vysledok.length < G.pocet && pokus < 500; pokus++) {
    const zena = r() < 0.5;
    const i = Math.floor(r() * G.priezviskaM.length);
    const meno = `${vyber(zena ? G.menaZeny : G.menaMuzi)} ${zena ? G.priezviskaZ[i] : G.priezviskaM[i]}`;
    const povolanie = vyber(G.povolania[s.typ] || G.povolania.obytna);
    const povaha = zena ? vyber(G.povahy).replace(/ý$/, 'á') : vyber(G.povahy);
    const veta = vyber(G.vety);
    const rovnakehoPovolania = vysledok.filter(x => x.povolanie === povolanie).length;
    if (mena.has(meno) || unikatneMena.has(meno) || kombinacie.has(povolanie + povaha) || vety.has(veta) || rovnakehoPovolania >= 2) continue;
    mena.add(meno); kombinacie.add(povolanie + povaha); vety.add(veta);
    vysledok.push({ meno, vek: 18 + Math.floor(r() * 60), pohlavie: zena ? 'žena' : 'muž', povolanie, povaha, veta,
      portret: { tvar: Math.floor(r() * 4), plet: Math.floor(r() * 3), vlasy: zena ? 3 + Math.floor(r() * 3) : Math.floor(r() * 5), farbaVlasov: Math.floor(r() * 6), brada: zena ? 0 : Math.floor(r() * 5), oci: Math.floor(r() * 4) } });
  }
  return (cache[stanicaId] = vysledok);
}

module.exports = { obyvatelia };
