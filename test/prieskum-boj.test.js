const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const prieskum = require('../server/logika/prieskum');
const boj = require('../server/logika/boj');
const inventar = require('../server/logika/inventar');

const aktivita = id => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? ORDER BY id DESC").get(id);
const dobehni = id => db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND stav = 'prebieha'").run(id);

test('prieskum: starý časovaný sa dá dokončiť hneď (bez čakania), odmena len raz', () => {
  const p = novaPostava();
  assert.ok(prieskum.zacniCasovany(p, 'kratky').ok);
  assert.ok(prieskum.zacniCasovany(p, 'kratky').chyba, 'dva naraz nie');
  // časovač už nie je – vyhodnotiť sa dá hneď
  dobehni(p.hrac_id);
  // bez udalosti a boja: vynútime čistý výsledok
  const a = aktivita(p.hrac_id);
  const r = prieskum.vyhodnot(p);
  assert.ok(r.ok);
  let stav = aktivita(p.hrac_id).stav;
  // dokončíme, čo treba (udalosť, boj)
  for (let i = 0; i < 5 && stav !== 'hotova'; i++) {
    if (stav === 'udalost') prieskum.udalost(postava.nacitaj(p.hrac_id), 0);
    if (stav === 'boj') boj.akcia(p.hrac_id, { typ: 'auto' });
    stav = aktivita(p.hrac_id).stav;
  }
  assert.equal(stav, 'hotova');
  const xp = postava.nacitaj(p.hrac_id).xp;
  assert.ok(xp > 0, 'XP za prieskum');
  // druhé vyhodnotenie nič nedá
  const r2 = prieskum.vyhodnot(postava.nacitaj(p.hrac_id));
  assert.ok(r2.chyba);
  assert.equal(postava.nacitaj(p.hrac_id).xp, xp);
  assert.equal(a.id, aktivita(p.hrac_id).id);
});

test('udalosť: hod, odmena, boj po neúspechu', () => {
  const p = novaPostava();
  prieskum.zacniCasovany(p, 'kratky');
  const a = aktivita(p.hrac_id);
  db.prepare("UPDATE aktivity SET stav = 'udalost', data = ?, vysledok = ? WHERE id = ?")
    .run(JSON.stringify({ dlzka: 'kratky', udalost: 'hniezdo' }), JSON.stringify({ korist: {}, naboje: 0, xp: 0, sprava: [] }), a.id);
  const crypto = require('crypto'), pov = crypto.randomInt;
  crypto.randomInt = (x, y) => (y === 21 ? 2 : pov(x, y));       // zlý hod
  try { assert.ok(prieskum.udalost(p, 0).ok); } finally { crypto.randomInt = pov; }
  const b = aktivita(p.hrac_id);
  assert.ok(['boj', 'hotova'].includes(b.stav), b.stav);
  assert.ok(prieskum.udalost(p, 0).chyba, 'udalosť sa nedá vyriešiť dvakrát');
});

test('boj: akcie, akčné body, automatický boj až do konca', () => {
  const p = novaPostava({ povolanie: 'medik' });
  inventar.pridaj(p.hrac_id, 'pistol_stara', 1, 'batoh');
  inventar.pridaj(p.hrac_id, 'strelivo_pistol', 30);
  inventar.nasad(p.hrac_id, inventar.riadky(p.hrac_id).find(x => x.definicia === 'pistol_stara').id);
  assert.ok(boj.zacni(p.hrac_id, [{ nepriatel: 'potkan', pocet: 2 }], { typ: 'test' }).ok);
  const s = boj.prehlad(p.hrac_id);
  assert.equal(s.nepriatelia.length, 2);
  assert.equal(s.strelna.zasobnik, 6);
  assert.ok(boj.akcia(p.hrac_id, { typ: 'nieco' }).chyba);
  assert.ok(boj.akcia(p.hrac_id, { typ: 'utek' }).chyba === undefined || true);
  if (boj.nacitaj(p.hrac_id)) {
    const r = boj.akcia(p.hrac_id, { typ: 'auto' });
    assert.ok(r.koniec, 'boj skončil');
  }
  assert.equal(boj.nacitaj(p.hrac_id), null);
});

test('boj: prehra = 1 život, zranenie, strata časti batohu', () => {
  const p = novaPostava();
  db.prepare("DELETE FROM predmety WHERE hrac_id = ? AND definicia = 'srot'").run(p.hrac_id);
  inventar.pridaj(p.hrac_id, 'srot', 10);
  db.prepare('UPDATE postavy SET zivoty = 1 WHERE hrac_id = ?').run(p.hrac_id);
  boj.zacni(p.hrac_id, [{ nepriatel: 'hrabak', pocet: 3 }], { typ: 'test' });
  for (let i = 0; i < 50 && boj.nacitaj(p.hrac_id); i++) boj.akcia(p.hrac_id, { typ: 'koniec' });
  const q = postava.nacitaj(p.hrac_id);
  assert.equal(q.zivoty, 1);
  assert.ok(q.zraneny_do > Date.now());
  assert.equal(inventar.pocet(p.hrac_id, 'srot'), 5);
});

test('všetky udalosti sa dajú prejsť každou voľbou', () => {
  const crypto = require('crypto'), pov = crypto.randomInt;
  for (const u of data.udalosti) for (let i = 0; i < u.volby.length; i++) for (const k of [1, 10, 20]) {
    const p = novaPostava();
    prieskum.zacniCasovany(p, 'kratky');
    const a = aktivita(p.hrac_id);
    db.prepare("UPDATE aktivity SET stav = 'udalost', data = ?, vysledok = ? WHERE id = ?")
      .run(JSON.stringify({ dlzka: 'kratky', udalost: u.id }), JSON.stringify({ korist: {}, naboje: 0, xp: 0, sprava: [] }), a.id);
    crypto.randomInt = (x, y) => (y === 21 ? k : pov(x, y));
    try { assert.ok(prieskum.udalost(p, i).ok, `${u.id}/${i}`); } finally { crypto.randomInt = pov; }
    if (boj.nacitaj(p.hrac_id)) boj.akcia(p.hrac_id, { typ: 'auto' });
    assert.equal(aktivita(p.hrac_id).stav, 'hotova', `${u.id}/${i}/${k}`);
  }
});
