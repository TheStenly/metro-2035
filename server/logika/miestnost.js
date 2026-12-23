// Malá mriežka na preskúmanie miesta (odbočka v tuneli). Čisté funkcie – stav ukladá cesta.js do aktivity.
// Mapa: '#' stena, '.' podlaha, 'x' prekážka (sutina, vagónové sedadlá…), 'D' vchod (zároveň východ).
// Hráč chodí len po podlahe (server overuje celú trasu), vidí do vzdialenosti 'dohlad' (hmla vojny).
// Schránky = miesta s korisťou (otvoria sa raz), stráže = skupina nepriateľov, ktorá zaútočí, keď sa priblížiš.

const kocky = require('./kocky');

const kluc = (x, y) => `${x},${y}`;
const vzdialenost = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

function generuj(cfg, schrankyNazvy, strazcovia) {
  const { sirka: W, vyska: H } = cfg;
  const mapa = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? '#' : '.')));
  const vchod = [0, Math.floor(H / 2)], start = [1, Math.floor(H / 2)];
  mapa[vchod[1]][vchod[0]] = 'D';
  const volne = () => { for (let i = 0; i < 200; i++) { const x = kocky.medzi([2, W - 2]), y = kocky.medzi([1, H - 2]); if (mapa[y][x] === '.' && vzdialenost([x, y], start) > 1) return [x, y]; } return null; };
  // Prekážky – ale tak, aby sa dalo dostať všade (inak sa prekážka vráti).
  const n = kocky.medzi(cfg.prekazky);
  for (let i = 0; i < n; i++) {
    const b = volne();
    if (!b) break;
    mapa[b[1]][b[0]] = 'x';
    if (!vsetkoDosiahnutelne(mapa, start)) mapa[b[1]][b[0]] = '.';
  }
  const schranky = [];
  const pocet = kocky.medzi(cfg.schranky);
  for (let i = 0; i < pocet; i++) {
    const b = volne();
    if (!b) break;
    const [nazov, ikona] = schrankyNazvy[kocky.medzi([0, schrankyNazvy.length - 1])];
    mapa[b[1]][b[0]] = 'x';   // schránka je prekážka (otvára sa zo susedného políčka)
    if (!vsetkoDosiahnutelne(mapa, start) || !maSuseda(mapa, b)) { mapa[b[1]][b[0]] = '.'; continue; }
    schranky.push({ id: i + 1, x: b[0], y: b[1], nazov, ikona, zamknuta: kocky.sanca(cfg.zamknuta.sanca), otvorena: false });
  }
  // Stráže stoja čo najďalej od vchodu.
  let straz = null;
  if (strazcovia) {
    let naj = null;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (mapa[y][x] === '.' && (!naj || vzdialenost([x, y], start) > vzdialenost(naj, start))) naj = [x, y];
    if (naj) straz = { x: naj[0], y: naj[1], skupina: strazcovia, ziva: true };
  }
  const m = { sirka: W, vyska: H, mapa: mapa.map(r => r.join('')), vchod, hrac: start, schranky, straz, videne: [] };
  odhal(m, cfg.dohlad);
  return m;
}

const podlaha = (m, x, y) => x >= 0 && y >= 0 && x < m.sirka && y < m.vyska && ['.', 'D'].includes(m.mapa[y][x]);
function maSuseda(mapa, [x, y]) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => mapa[y + dy]?.[x + dx] === '.');
}
function vsetkoDosiahnutelne(mapa, start) {
  const m = { sirka: mapa[0].length, vyska: mapa.length, mapa: mapa.map(r => r.join('')) };
  const videl = new Set([kluc(...start)]), fronta = [start];
  while (fronta.length) {
    const [x, y] = fronta.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = kluc(x + dx, y + dy); if (!videl.has(k) && m.mapa[y + dy]?.[x + dx] === '.') { videl.add(k); fronta.push([x + dx, y + dy]); } }
  }
  let podlah = 0;
  mapa.forEach(r => r.forEach(c => { if (c === '.') podlah++; }));
  return videl.size === podlah;
}

// Hmla vojny: odhalí políčka v dohľade hráča.
function odhal(m, dohlad) {
  const v = new Set(m.videne);
  for (let y = 0; y < m.vyska; y++) for (let x = 0; x < m.sirka; x++) if (vzdialenost([x, y], m.hrac) <= dohlad) v.add(y * m.sirka + x);
  m.videne = [...v].sort((a, b) => a - b);
}

// Cesta po podlahe (BFS). Stráže sú prekážka.
function trasa(m, ciel) {
  const zakazane = m.straz?.ziva ? kluc(m.straz.x, m.straz.y) : null;
  const odkial = new Map([[kluc(...m.hrac), null]]), fronta = [m.hrac];
  while (fronta.length) {
    const b = fronta.shift();
    if (b[0] === ciel[0] && b[1] === ciel[1]) {
      const out = [];
      for (let k = b; k && kluc(...k) !== kluc(...m.hrac); k = odkial.get(kluc(...k))) out.unshift(k);
      return out;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [b[0] + dx, b[1] + dy], k = kluc(...n);
      if (!odkial.has(k) && podlaha(m, ...n) && k !== zakazane) { odkial.set(k, b); fronta.push(n); }
    }
  }
  return null;
}

// Pohyb: prejde trasu krok po kroku; zastaví sa, keď ho stráže zbadajú. Vráti { kroky, prepadnutie } alebo { chyba }.
function chod(m, ciel, cfg) {
  if (!podlaha(m, ...ciel)) return { chyba: 'Tam sa nedá ísť.' };
  const t = trasa(m, ciel);
  if (!t) return { chyba: 'Tam sa nedostaneš.' };
  const kroky = [];
  for (const k of t) {
    m.hrac = k;
    kroky.push(k);
    odhal(m, cfg.dohlad);
    if (m.straz?.ziva && vzdialenost(k, [m.straz.x, m.straz.y]) <= cfg.dosahStraze) return { kroky, prepadnutie: true };
  }
  return { kroky, prepadnutie: false };
}
const priSchranke = (m, s) => vzdialenost(m.hrac, [s.x, s.y]) <= 1;
const priVchode = m => vzdialenost(m.hrac, m.vchod) <= 1;

// Pohľad pre prehliadač: neodhalené políčka sú '?', stráže a schránky len v odhalenej časti.
function pohlad(m) {
  const v = new Set(m.videne), vid = (x, y) => v.has(y * m.sirka + x);
  return {
    sirka: m.sirka, vyska: m.vyska, hrac: m.hrac, vchod: m.vchod,
    mapa: m.mapa.map((r, y) => [...r].map((c, x) => (vid(x, y) ? c : '?')).join('')),
    schranky: m.schranky.filter(s => vid(s.x, s.y)).map(s => ({ id: s.id, x: s.x, y: s.y, nazov: s.nazov, ikona: s.ikona, zamknuta: s.zamknuta, otvorena: s.otvorena, blizko: priSchranke(m, s) })),
    straz: m.straz?.ziva && vid(m.straz.x, m.straz.y) ? { x: m.straz.x, y: m.straz.y } : null,
    zostava: m.schranky.filter(s => !s.otvorena).length,
    priVchode: priVchode(m),
  };
}

module.exports = { generuj, chod, priSchranke, priVchode, pohlad, odhal, trasa };
