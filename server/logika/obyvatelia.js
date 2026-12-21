// Generátor bežných obyvateľov staníc (zadanie NPC §15). Dopĺňajú populáciu, nie sú to príbehové postavy –
// ale každý má zmysluplný a jedinečný príbeh poskladaný podľa veku (data/npc/generator.json):
//   • mladší ako 22 rokov sa narodili v metre (vojna bola v máji 2013),
//   • 22–35 boli v deň útoku deti – do metra ich niekto priviedol,
//   • 36–41 študovali, starší mali povolanie a deň útoku si pamätajú.
// Ďalej: súčasná práca podľa typu stanice, povaha, osud, veta, ktorú povie, a tajomstvo (to hráč zistí len z klebiet).
//
// Každá stanica má vždy tých istých ľudí (náhoda so semienkom). Vygenerujú sa naraz pre všetkých 58 staníc
// v pevnom poradí, takže meno sa neopakuje v celom metre a nič sa nezmení, keď niekto obsadí novú stanicu.
// Na stanici sa neopakuje osud, tajomstvo, veta ani dvojica povolanie + povaha, a nepoužijú sa mená unikátnych postáv.
// Opustená (neobsadená) stanica nemá obyvateľov.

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
const G = () => require('../../data/npc/generator.json');

// Doplní rod do textu: {a} prežil/prežila, {ho} ho/ju, {y} ý/á…  Tvar „muž|žena“ vyberie podľa pohlavia.
function rod(text, zena) {
  if (text.includes('|') && !text.includes('{')) return text.split('|')[zena ? 1 : 0];
  const T = { a: ['', 'a'], ho: ['ho', 'ju'], mu: ['mu', 'jej'], jeho: ['jeho', 'jej'], Jeho: ['Jeho', 'Jej'], on: ['on', 'ona'], y: ['ý', 'á'], sam: ['sám', 'sama'], Sam: ['Sám', 'Sama'] };
  const t = text.replace(/\{(\w+)\}/g, (_, k) => (T[k] ? T[k][zena ? 1 : 0] : `{${k}}`));
  // Nepravidelné ženské tvary: šiel → šla, zbehol → zbehla, ukradol → ukradla, viezol → viezla, utiekol → utiekla…
  return zena ? t.replace(/(\p{L}*?)(šiel|ehol|ohol|adol|iezol|iekol)a\b/gu, (_, z, k) => z + { šiel: 'šl', ehol: 'ehl', ohol: 'ohl', adol: 'adl', iezol: 'iezl', iekol: 'iekl' }[k] + 'a') : t;
}
const roky = n => `${n} ${n === 1 ? 'rok' : n >= 2 && n <= 4 ? 'roky' : 'rokov'}`;
const veta = s => s.charAt(0).toUpperCase() + s.slice(1);

// Pôvod podľa veku (koľko mal v deň útoku).
function puvod(vek) {
  const vtedy = vek - (G().rokTeraz - G().rokVojny);
  if (vtedy < 0) return 'metro';
  if (vtedy <= 13) return 'dieta';
  if (vtedy <= 19) return 'student';
  return 'dospely';
}
// Spĺňa text podmienky (vek, pohlavie, pôvod)?
const sedi = (x, o) => (!x.minVek || o.vek >= x.minVek) && (!x.maxVek || o.vek <= x.maxVek)
  && (!x.pohlavie || x.pohlavie === (o.zena ? 'z' : 'm')) && (!x.puvod || x.puvod.includes(o.puvod));

// Koľko obyvateľov dostane stanica (podľa jej pôvodnej veľkosti, aby sa zoznam časom nemenil).
function pocet(st) {
  const g = G(), sprava = require('./sprava');
  const zaklad = st.kostra ? st.obsadenie.osadnici : sprava.konfig(st.id)?.obyvatelia || 0;
  return Math.max(g.min, Math.min(g.max, Math.round(zaklad / g.naObyvatelov)));
}

function generujStanicu(st, pouziteMena) {
  const g = G(), r = nahoda('obyvatelia:' + st.id);
  const vyber = z => z[Math.floor(r() * z.length)];
  const vyberSediace = (zoznam, o, pouzite) => {
    const moznosti = zoznam.filter(x => sedi(x, o) && !pouzite.has(x.t));
    return moznosti.length ? vyber(moznosti) : null;
  };
  const unikatne = new Set(data.npc.map(n => n.meno));
  const pouz = { osud: new Set(), taj: new Set(), veta: new Set(), komb: new Set() };
  const vysledok = [];
  const ciel = pocet(st);
  for (let pokus = 0; vysledok.length < ciel && pokus < 2000; pokus++) {
    const zena = r() < 0.5;
    const vek = 16 + Math.floor(r() * 62);
    const o = { zena, vek, puvod: puvod(vek) };
    const i = Math.floor(r() * g.priezviskaM.length);
    const meno = `${vyber(zena ? g.menaZeny : g.menaMuzi)} ${zena ? g.priezviskaZ[i] : g.priezviskaM[i]}`;
    if (pouziteMena.has(meno) || unikatne.has(meno)) continue;
    const povolanie = rod(vyber(g.teraz[st.typ] || g.teraz.obytna), zena);
    if (vysledok.filter(x => x.povolanie === povolanie).length >= 2) continue;
    const povaha = rod(vyber(g.povahy), zena);
    if (pouz.komb.has(povolanie + povaha)) continue;
    const osud = vyberSediace(g.osudy, o, pouz.osud), taj = vyberSediace(g.tajomstva, o, pouz.taj), v = vyberSediace(g.vety, o, pouz.veta);
    if (!osud || !taj || !v) continue;
    // Príbeh podľa pôvodu.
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
    const pribeh = rod(`${zaciatok} Dnes je ${povolanie} a ľudia o ${zena ? 'nej' : 'ňom'} hovoria, že je ${povaha}. ${osud.t}`, zena);
    pouziteMena.add(meno); pouz.osud.add(osud.t); pouz.taj.add(taj.t); pouz.veta.add(v.t); pouz.komb.add(povolanie + povaha);
    vysledok.push({
      id: `${st.id}:${vysledok.length + 1}`, meno, vek, pohlavie: zena ? 'žena' : 'muž', puvod: o.puvod, povolanie, povaha,
      pribeh, veta: rod(v.t, zena), tajomstvo: veta(rod(taj.t, zena)),
      portret: { tvar: Math.floor(r() * 4), plet: Math.floor(r() * 3), vlasy: zena ? 3 + Math.floor(r() * 3) : Math.floor(r() * 5),
        farbaVlasov: vek > 55 ? 5 : Math.floor(r() * 5), brada: zena || vek < 18 ? 0 : Math.floor(r() * 5), oci: Math.floor(r() * 4) },
    });
  }
  return vysledok;
}

let vsetci = null;
function kartoteka() {
  if (vsetci) return vsetci;
  const mena = new Set();
  vsetci = {};
  for (const st of data.stanice) vsetci[st.id] = generujStanicu(st, mena);
  return vsetci;
}
// Obyvatelia stanice. Opustená stanica (neobsadená kostra) nemá nikoho.
function obyvatelia(stanicaId) {
  if (!require('./sprava').konfig(stanicaId)) return [];
  return kartoteka()[stanicaId] || [];
}
// Všetky mená v kartotéke (aj na zatiaľ opustených staniciach) – aby ich rekruti nepoužili.
const vsetkyMena = () => Object.values(kartoteka()).flat().map(o => o.meno);
const kluc = o => `obyv:${o.id}`;

// Pre prehliadač: tajomstvo len ak ho hráč už zistil (z klebiet).
function prehlad(hracId, stanicaId) {
  const db = require('../db');
  const zname = new Set(db.prepare("SELECT npc FROM npc_poznatky WHERE hrac_id = ? AND npc LIKE 'obyv:%' AND diel = 'tajomstvo'").all(hracId).map(r => r.npc));
  return obyvatelia(stanicaId).map(({ tajomstvo, ...o }) => ({ ...o, tajomstvo: zname.has(kluc(o)) ? tajomstvo : null }));
}

module.exports = { obyvatelia, prehlad, kartoteka, vsetkyMena, kluc, puvod };
