// Rozloženie stanice na mriežke (rovnaký kód pre prehliadač aj server – server ním overuje, kam sa dá postaviť stavba).
// Ostrovné nástupište: hore a dole koľaje s tunelmi na koncoch, pri okrajoch stĺpy, v strede miestnosti
// (priestory stanice z data/npc/rozvrhy.json → miesta) a medzi nimi chodba. Poradie miestností sa pre každú
// stanicu zamieša podľa jej ID, takže každá stanica vyzerá trochu inak, ale vždy rovnako.
//
// Kódy dlaždíc: k = koľaj, t = ústie tunela, h = hrana nástupišťa, p = nástupište, s = stĺp, r = podlaha miestnosti.

export const SIRKA = 21, VYSKA = 11;
// Sloty miestností (x, y, šírka, výška): 5 hore a 5 dole, medzi nimi chodba v riadku 5.
export const SLOTY = [[1, 3, 3, 2], [5, 3, 3, 2], [9, 3, 3, 2], [13, 3, 3, 2], [17, 3, 3, 2], [1, 6, 3, 2], [5, 6, 3, 2], [9, 6, 3, 2], [13, 6, 3, 2], [17, 6, 3, 2]];
// Predvolené miesta stavieb (pri hranách nástupišťa, mimo stĺpov a miestností).
export const MIESTA_STAVIEB = [[1, 1], [4, 1], [7, 1], [10, 1], [13, 1], [16, 1], [1, 9], [4, 9], [7, 9], [10, 9], [13, 9], [16, 9], [19, 1], [19, 9], [4, 2], [12, 8]];

// Jednoduchý deterministický generátor (z ID stanice).
function seed(text) {
  let h = 2166136261;
  for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

// izby = zoznam ID priestorov (najviac 10, v poradí dôležitosti). Vráti mriežku a polohy miestností.
export function rozlozenie(stanicaId, izby = []) {
  const r = seed(stanicaId);
  const d = Array.from({ length: VYSKA }, (_, y) => Array.from({ length: SIRKA }, (_, x) => {
    if (y === 0 || y === VYSKA - 1) return x === 0 || x === SIRKA - 1 ? 't' : 'k';
    if (y === 1 || y === VYSKA - 2) return 'h';
    if ((y === 2 || y === VYSKA - 3) && x % 3 === 2) return 's';
    return 'p';
  }));
  const sloty = SLOTY.map(s => [...s]);
  for (let i = sloty.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sloty[i], sloty[j]] = [sloty[j], sloty[i]]; }
  const miestnosti = {};
  izby.slice(0, sloty.length).forEach((id, i) => {
    const [x, y, w, h] = sloty[i];
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) d[yy][xx] = 'r';
    miestnosti[id] = { x, y, w, h, stred: [x + 1, y < 5 ? y + h - 1 : y] };   // pult je pri chodbe (riadok 5)
  });
  // Tunely: ľavý horný a pravý dolný vedú „k susedom“ (ktorý kam, určí prehliadač podľa smeru na mape).
  const tunely = [[0, 0], [SIRKA - 1, 0], [0, VYSKA - 1], [SIRKA - 1, VYSKA - 1]];
  return { sirka: SIRKA, vyska: VYSKA, dlazdice: d, miestnosti, tunely };
}

// Dá sa na dlaždicu stúpiť? (Stavby a stĺpy sú prekážky, miestnosti sú priechodné.)
export const priechodna = (m, x, y, prekazky = new Set()) => x >= 0 && y >= 0 && x < m.sirka && y < m.vyska && ['p', 'h', 'r'].includes(m.dlazdice[y][x]) && !prekazky.has(`${x},${y}`);
// Dá sa sem postaviť stavba? (voľné nástupište, nie miestnosť, nie chodba v strede, nie obsadené)
// Stavby nesmú ani do voľných slotov miestností – keď stanica získa nový priestor (napr. frakcie), miestnosť sa tam zmestí.
const vSlote = (x, y) => SLOTY.some(([sx, sy, w, h]) => x >= sx && x < sx + w && y >= sy && y < sy + h);
export const miestoNaStavbu = (m, x, y, obsadene = new Set()) => x >= 0 && y >= 0 && x < m.sirka && y < m.vyska
  && ['p', 'h'].includes(m.dlazdice[y][x]) && !vSlote(x, y) && !obsadene.has(`${x},${y}`);

// Najkratšia cesta po mriežke (BFS, 4 smery). Vráti zoznam krokov [[x, y], …] bez štartu, alebo null.
export function cesta(m, z, ciel, prekazky = new Set(), doSusedstva = false) {
  const kluc = (x, y) => `${x},${y}`, odkial = new Map([[kluc(...z), null]]), fronta = [z];
  const hotovo = ([x, y]) => (doSusedstva ? Math.abs(x - ciel[0]) + Math.abs(y - ciel[1]) <= 1 : x === ciel[0] && y === ciel[1]);
  while (fronta.length) {
    const b = fronta.shift();
    if (hotovo(b)) {
      const out = [];
      for (let k = b; k && kluc(...k) !== kluc(...z); k = odkial.get(kluc(...k))) out.unshift(k);
      return out;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [b[0] + dx, b[1] + dy];
      if (!odkial.has(kluc(...n)) && priechodna(m, n[0], n[1], prekazky)) { odkial.set(kluc(...n), b); fronta.push(n); }
    }
  }
  return null;
}
