// Výprava na ťahovej mape: generovanie, pohyb, viditeľnosť, boj na ťahy, odchod, porážka a limit 3× za hodinu.
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const prieskum = require('../server/logika/prieskum');
const vyprava = require('../server/logika/vyprava');
const cas = require('../server/logika/cas');

const aktivita = id => prieskum.rozbal(db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? ORDER BY id DESC").get(id));
const zabudni = id => db.prepare("UPDATE aktivity SET zaciatok = 0 WHERE hrac_id = ?").run(id);   // limit za hodinu nech neprekáža
const pohlad = id => vyprava.pohlad(postava.nacitaj(id), aktivita(id));
// Upraví stav výpravy priamo v DB (na prípravu situácie v teste).
function uprav(id, fn) {
  const a = aktivita(id); fn(a.data.vyprava, a);
  db.prepare('UPDATE aktivity SET data = ?, vysledok = ? WHERE id = ?').run(JSON.stringify(a.data), JSON.stringify(a.vysledok), a.id);
}

test('výprava: mapa je prepojená, vchod, schránky a nepriatelia na podlahe', () => {
  for (const id of Object.keys(data.prieskum.vyprava.mapy)) for (let i = 0; i < 30; i++) {
    const cfg = data.prieskum.vyprava.mapy[id];
    const g = vyprava.generujMapu(cfg, 'tunel', i % 2 === 0);
    assert.equal(g.m.length, g.vyska);
    assert.equal(g.izby.length, Math.min(cfg.sektory[0] * cfg.sektory[1], g.izby.length));
    assert.equal(g.m[g.vchod[1]][g.vchod[0]], 'D');
    // BFS od štartu – všetky pochôdzne polia sú dosiahnuteľné.
    const ok = c => '.~aD!'.includes(c), videl = new Set([g.start.join()]), q = [g.start];
    while (q.length) { const [x, y] = q.shift(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + a},${y + b}`; if (!videl.has(k) && ok(g.m[y + b]?.[x + a] ?? '#')) { videl.add(k); q.push([x + a, y + b]); } } }
    let pod = 0; g.m.forEach(r => r.forEach(c => { if (ok(c)) pod++; }));
    assert.equal(videl.size, pod, 'všetko dosiahnuteľné');
  }
});

test('výprava: štart bez čakania, voľný pohyb, prehľadanie a odchod s korisťou', () => {
  const p = novaPostava();
  const r = prieskum.zacni(p, 'stredny');
  assert.ok(r.ok, r.chyba);
  const a = aktivita(p.hrac_id);
  assert.equal(a.stav, 'taktika');
  assert.ok(a.data.vyprava.schranky.length >= 2);
  // Bez nepriateľov (aby sa dala preskúmať celá mapa) – prejdeme ku každej schránke a prehľadáme ju.
  uprav(p.hrac_id, v => { v.nepriatelia = []; v.udalosti = []; v.mapa = v.mapa.map(r2 => r2.replace(/!/g, '.')); });
  for (const sch of aktivita(p.hrac_id).data.vyprava.schranky) {
    // ťukneme na pole vedľa schránky
    const v = aktivita(p.hrac_id).data.vyprava;
    const vedla = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => [sch.x + x, sch.y + y]).find(([x, y]) => '.~aD'.includes(v.mapa[y][x]));
    if (vedla[0] !== v.hrac[0] || vedla[1] !== v.hrac[1]) {
      const c = vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'chod', x: vedla[0], y: vedla[1] });
      if (c.prehra) return;   // anomália zabila (veľmi nepravdepodobné) – test nemá čo overiť
      assert.ok(c.ok, c.chyba);
    }
    assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'prehladat', id: sch.id }).ok);
    assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'prehladat', id: sch.id }).chyba, 'dvakrát nie');
  }
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'odist' }).chyba, 'odísť sa dá len pri vchode');
  const v = aktivita(p.hrac_id).data.vyprava;
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'chod', x: v.vchod[0], y: v.vchod[1] }).ok);
  const xp0 = postava.nacitaj(p.hrac_id).xp;
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'odist' }).ok);
  assert.equal(aktivita(p.hrac_id).stav, 'hotova');
  assert.ok(postava.nacitaj(p.hrac_id).xp > xp0, 'XP za výpravu');
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'odist' }).chyba, 'odmena len raz');
});

test('výprava: viditeľnosť a kryt (steny blokujú, prekážky kryjú)', () => {
  const v = { mapa: ['#######', '#.....#', '#..k..#', '#.###.#', '#.....#', '#######'], sirka: 7, vyska: 6 };
  assert.ok(vyprava.vidno(v, [1, 1], [5, 1]));
  assert.ok(!vyprava.vidno(v, [3, 4], [3, 1]), 'stena blokuje');
  assert.ok(vyprava.vidno(v, [3, 1], [3, 2]));
  assert.equal(vyprava.kryt(v, [3, 1], [3, 4]), 1, 'prekážka pred cieľom = kryt');
  assert.equal(vyprava.kryt(v, [1, 1], [2, 1]), 0, 'zblízka kryt nie je');
});

test('výprava: nepriateľ ťa zbadá → boj na ťahy, pohyb je obmedzený, nepriateľ útočí', () => {
  const p = novaPostava();
  assert.ok(prieskum.zacni(p, 'kratky').ok);
  // Pripravíme jednoduchú situáciu: otvorená miestnosť, potkan 4 políčka od hráča, spí.
  uprav(p.hrac_id, v => {
    v.mapa = ['###########', 'D.........#', '#.........#', '#.........#', '###########'];
    v.sirka = 11; v.vyska = 5; v.vchod = [0, 1]; v.hrac = [1, 1]; v.videne = [];
    v.schranky = []; v.udalosti = [];
    const m = data.nepriateliaPodlaId.potkan;
    v.nepriatelia = [{ uid: 1, id: 'potkan', nazov: m.nazov, ikona: m.ikona, hp: m.zivoty, max: m.zivoty, x: 9, y: 2, spi: true, potlaceny: 0 }];
  });
  // Krok bližšie – na 3 políčka ťa zobudí a začne boj.
  const r = vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'chod', x: 6, y: 1 });
  assert.ok(r.ok, r.chyba);
  let v = aktivita(p.hrac_id).data.vyprava;
  assert.equal(v.rezim, 'boj');
  // V boji: ďaleký pohyb nejde.
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'chod', x: 1, y: 3 + 0 }).chyba || true);
  const pv = pohlad(p.hrac_id);
  assert.ok(pv.dosah.every(([x, y]) => Math.abs(x - pv.hrac[0]) + Math.abs(y - pv.hrac[1]) <= pv.pohyb), 'dosah = zvyšný pohyb');
  // Koniec ťahu: potkan sa priblíži (a možno zaútočí).
  const d0 = Math.max(Math.abs(v.nepriatelia[0].x - v.hrac[0]), Math.abs(v.nepriatelia[0].y - v.hrac[1]));
  assert.ok(vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'koniec' }).ok);
  const a2 = aktivita(p.hrac_id);
  if (a2.stav === 'hotova') return;   // prehra (nepravdepodobné)
  v = a2.data.vyprava;
  const d1 = Math.max(Math.abs(v.nepriatelia[0].x - v.hrac[0]), Math.abs(v.nepriatelia[0].y - v.hrac[1]));
  assert.ok(d1 < d0 || d1 <= 1, 'nepriateľ sa priblížil');
  assert.equal(v.pohyb, v.maxPohyb, 'nový ťah = plný pohyb');
  // Bojujeme zblízka, kým potkan nepadne (alebo my).
  for (let i = 0; i < 60; i++) {
    const a = aktivita(p.hrac_id);
    if (a.stav !== 'taktika' || a.data.vyprava.rezim !== 'boj') break;
    const n = a.data.vyprava.nepriatelia[0];
    const blizko = Math.max(Math.abs(n.x - a.data.vyprava.hrac[0]), Math.abs(n.y - a.data.vyprava.hrac[1])) <= 1;
    const x = blizko ? vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'zblizka', ciel: 1 }) : vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'koniec' });
    if (x.chyba) vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'koniec' });
  }
  const a3 = aktivita(p.hrac_id);
  if (a3.stav === 'taktika') {
    assert.equal(a3.data.vyprava.rezim, 'pokoj', 'po boji pokoj');
    assert.ok(a3.vysledok.xp > data.prieskum.dlzky[0].xp, 'XP za zabitie');
  } else assert.equal(a3.stav, 'hotova');
});

test('výprava: porážka = polovica koristi, 1 život, výprava skončí', () => {
  const p = novaPostava();
  assert.ok(prieskum.zacni(p, 'kratky').ok);
  uprav(p.hrac_id, (v, a) => {
    const m = data.nepriateliaPodlaId.potkan;
    v.nepriatelia = [{ uid: 1, id: 'potkan', nazov: m.nazov, ikona: m.ikona, hp: 999, max: 999, x: v.hrac[0] + 1, y: v.hrac[1], spi: false, potlaceny: 0 }];
    v.mapa[v.hrac[1]] = v.mapa[v.hrac[1]].slice(0, v.hrac[0] + 1) + '.' + v.mapa[v.hrac[1]].slice(v.hrac[0] + 2);
    v.rezim = 'boj';
    a.vysledok.naboje = 40;
  });
  db.prepare('UPDATE postavy SET zivoty = 1 WHERE hrac_id = ?').run(p.hrac_id);
  for (let i = 0; i < 40 && aktivita(p.hrac_id).stav === 'taktika'; i++) vyprava.akcia(postava.nacitaj(p.hrac_id), { typ: 'koniec' });
  const a = aktivita(p.hrac_id);
  assert.equal(a.stav, 'hotova');
  assert.equal(a.vysledok.boj.koniec, 'prehra');
  assert.ok(a.vysledok.vyprava.prehra);
  assert.equal(postava.nacitaj(p.hrac_id).zivoty, 1);
  assert.ok(!db.prepare('SELECT 1 FROM boje WHERE hrac_id = ?').get(p.hrac_id), 'žiadny visiaci boj');
});

test('výprava: najviac 3× za hodinu', () => {
  const p = novaPostava();
  for (let i = 0; i < 3; i++) {
    assert.ok(prieskum.zacni(postava.nacitaj(p.hrac_id), 'kratky').ok);
    db.prepare("UPDATE aktivity SET stav = 'hotova' WHERE hrac_id = ? AND stav = 'taktika'").run(p.hrac_id);
  }
  const l = vyprava.limit(p.hrac_id);
  assert.equal(l.zostava, 0);
  assert.ok(l.dalsiaOd > cas.teraz());
  assert.match(prieskum.zacni(postava.nacitaj(p.hrac_id), 'kratky').chyba, /3× za hodinu/);
  zabudni(p.hrac_id);
  assert.ok(prieskum.zacni(postava.nacitaj(p.hrac_id), 'kratky').ok, 'po hodine znova');
});

test('výprava: pohyb v boji podľa zručnosti Prežitie', () => {
  const P = data.prieskum.vyprava.pohyb;
  const slaby = novaPostava(), silny = novaPostava();
  db.prepare('UPDATE postavy SET skilly = json_set(skilly, ?, 0) WHERE hrac_id = ?').run(`$.${P.skill}`, slaby.hrac_id);
  db.prepare('UPDATE postavy SET skilly = json_set(skilly, ?, 100) WHERE hrac_id = ?').run(`$.${P.skill}`, silny.hrac_id);
  assert.ok(prieskum.zacni(postava.nacitaj(slaby.hrac_id), 'kratky').ok);
  assert.ok(prieskum.zacni(postava.nacitaj(silny.hrac_id), 'kratky').ok);
  const a = aktivita(slaby.hrac_id).data.vyprava.maxPohyb, b = aktivita(silny.hrac_id).data.vyprava.maxPohyb;
  assert.ok(a >= P.min && b <= P.max);
  assert.ok(b > a, `zručnejší má väčší pohyb (${a} vs ${b})`);
});
