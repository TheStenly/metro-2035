// Malá mriežka na preskúmanie miesta (odbočka v tuneli). Čisté funkcie – stav ukladá cesta.js do aktivity.
// Mapa: '#' stena, '.' podlaha, 'x' prekážka (aj schránka), 'D' vchod (zároveň východ), '~' voda, '=' koľaje, 'U' miesto na úkryt.
// Rozloženia sú v data/miestnosti.json (server ich pri štarte overí).
// Hráč chodí len po podlahe (server overuje celú trasu), vidí do vzdialenosti 'dohlad' (hmla vojny).
// Schránky = miesta s korisťou (otvoria sa raz), stráže = skupina nepriateľov, ktorá zaútočí, keď sa priblížiš.

const kocky = require('./kocky');

const kluc = (x, y) => `${x},${y}`;
const vzdialenost = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

// Miestnosť podľa rozloženia z data/miestnosti.json: zo 'S' sa vyberú schránky, zo 'Z' miesto stráže, 'U' ostane (úkryt).
function generuj(cfg, schrankyNazvy, strazcovia, rozlozenie) {
  const mapa = rozlozenie.mapa.map(r => [...r]), H = mapa.length, W = mapa[0].length;
  const najdi = c => { const out = []; mapa.forEach((r, y) => r.forEach((z, x) => { if (z === c) out.push([x, y]); })); return out; };
  const vchod = najdi('D')[0];
  const start = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [vchod[0] + dx, vchod[1] + dy]).find(([x, y]) => '.~=U'.includes(mapa[y]?.[x] ?? '#'));
  const zamiesaj = z => { for (let i = z.length - 1; i > 0; i--) { const j = kocky.medzi([0, i]); [z[i], z[j]] = [z[j], z[i]]; } return z; };
  // Schránky: náhodný výber z miest 'S' (zvyšok je podlaha).
  const miestaS = zamiesaj(najdi('S')), pocet = Math.min(miestaS.length, kocky.medzi(cfg.schranky));
  const schranky = [];
  miestaS.forEach(([x, y], i) => {
    if (i < pocet) {
      const [nazov, ikona] = schrankyNazvy[kocky.medzi([0, schrankyNazvy.length - 1])];
      mapa[y][x] = 'x';
      schranky.push({ id: i + 1, x, y, nazov, ikona, zamknuta: kocky.sanca(cfg.zamknuta.sanca), otvorena: false });
    } else mapa[y][x] = '.';
  });
  // Stráž: jedno z miest 'Z' (inak čo najďalej od vchodu); ostatné 'Z' sú podlaha.
  const miestaZ = najdi('Z');
  miestaZ.forEach(([x, y]) => { mapa[y][x] = '.'; });
  let straz = null;
  if (strazcovia) {
    let b = miestaZ.length ? miestaZ[kocky.medzi([0, miestaZ.length - 1])] : null;
    if (!b) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mapa[y][x] === '.' && (!b || vzdialenost([x, y], start) > vzdialenost(b, start))) b = [x, y];
    if (b) straz = { x: b[0], y: b[1], skupina: strazcovia, ziva: true };
  }
  const ukryt = najdi('U')[0] || null;
  const m = { sirka: W, vyska: H, mapa: mapa.map(r => r.join('')), vchod, hrac: start, schranky, straz, videne: [], rozlozenie: rozlozenie.id, ukrytMiesto: ukryt };
  odhal(m, cfg.dohlad);
  return m;
}

const podlaha = (m, x, y) => x >= 0 && y >= 0 && x < m.sirka && y < m.vyska && ['.', 'D', '~', '=', 'U'].includes(m.mapa[y][x]);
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
    ukrytMiesto: m.ukrytMiesto && vid(...m.ukrytMiesto) ? m.ukrytMiesto : null,
    priUkryte: !!m.ukrytMiesto && vzdialenost(m.hrac, m.ukrytMiesto) <= 1,
  };
}

const priUkryte = m => !!m.ukrytMiesto && vzdialenost(m.hrac, m.ukrytMiesto) <= 1;

module.exports = { generuj, chod, priSchranke, priVchode, priUkryte, pohlad, odhal, trasa };
