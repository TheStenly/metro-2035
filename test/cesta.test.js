// Cestovanie tunelom po bodoch: nález, odbočka, udalosť, stretnutie (prekradnutie aj boj), príchod a stará cesta.
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const cesta = require('../server/logika/cesta');
const boj = require('../server/logika/boj');

const na = (p, stanica) => { db.prepare('UPDATE postavy SET stanica = ?, zivoty = 200 WHERE hrac_id = ?').run(stanica, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const akt = p => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova'").get(p.hrac_id);
const nastavBody = (p, body) => { const a = akt(p), d = JSON.parse(a.data); d.body = body; db.prepare('UPDATE aktivity SET data = ? WHERE id = ?').run(JSON.stringify(d), a.id); };
const kBodu = p => { db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND typ = 'cesta' AND stav = 'prebieha'").run(p.hrac_id); return cesta.dalej(postava.nacitaj(p.hrac_id)); };
const q = p => postava.nacitaj(p.hrac_id);

test('cesta má body podľa dĺžky úseku a mapu so všetkými stanicami', () => {
  const p = na(novaPostava(), 'andel');
  assert.ok(cesta.zacni(p, 'karlovo_namesti').ok);
  const d = JSON.parse(akt(p).data);
  assert.ok(d.body.length >= data.cesta.bodyMin && d.body.length <= data.cesta.bodyMax);
  for (const b of d.body) assert.ok(data.cesta.typy.some(t => t.id === b.typ));
  const h = cesta.prehlad(q(p));
  assert.equal(h.aktivna.pocet, d.body.length);
  assert.ok(h.aktivna.body.every(b => b === null), 'body pred tebou sú skryté');
  assert.equal(Object.keys(h.mapa.stanice).length, new Set(data.linky.flatMap(l => l.stanice)).size);
});

test('nález a odbočka: korisť ide do batohu, odbočka predĺži cestu', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  nastavBody(p, [{ typ: 'nalez', lokalita: 'tunel', text: 'x' }, { typ: 'odbocka', miesto: 0 }]);
  assert.ok(kBodu(p).ok);
  assert.equal(cesta.prehlad(q(p)).aktivna.aktualny.typ, 'nalez');
  assert.ok(cesta.volba(q(p), 'prehladat').ok);
  assert.ok(kBodu(p).ok);
  const pred = JSON.parse(akt(p).data).seg;
  const r = cesta.volba(q(p), 'preskumat');
  assert.ok(r.ok, r.chyba);
  const a = akt(p);
  if (a.stav === 'prebieha') assert.ok(a.koniec - a.zaciatok > pred, 'odbočka zabrala čas navyše');
  else { assert.equal(a.stav, 'boj'); boj.akcia(p.hrac_id, { typ: 'auto' }); }
  const z = JSON.parse((akt(p) || db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' ORDER BY id DESC").get(p.hrac_id)).data).zaznam;
  assert.ok(z.length >= 2, 'denník cesty má zápisy');
});

test('stretnutie: boj na ceste sa po víťazstve vráti do cesty, prehra vráti hráča späť', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  nastavBody(p, [{ typ: 'stretnutie', text: 'x', skupina: { nepriatel: 'potkan', pocet: 1 } }, { typ: 'ticho', text: 'x' }]);
  kBodu(p);
  assert.equal(cesta.prehlad(q(p)).aktivna.aktualny.typ, 'stretnutie');
  assert.ok(cesta.volba(q(p), 'bojovat').ok);
  assert.ok(boj.nacitaj(p.hrac_id), 'začal sa boj');
  const r = boj.akcia(p.hrac_id, { typ: 'auto' });
  assert.equal(r.koniec.zdroj, 'cesta');
  if (r.koniec.koniec === 'prehra') {
    assert.ok(!akt(p), 'cesta sa skončila');
    assert.equal(q(p).stanica, 'andel');
  } else {
    assert.equal(akt(p).stav, 'prebieha', 'po boji sa pokračuje');
    kBodu(p); cesta.volba(q(p), 'dalej'); kBodu(p);
    assert.equal(q(p).stanica, 'karlovo_namesti');
  }
});

test('udalosť na ceste a prekradnutie popri nepriateľoch', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  const u = data.udalosti.find(x => x.prostredie.includes('tunel') && x.volby.some(v => !v.hod && !(v.uspech.nasledky || {}).boj));
  const i = u.volby.findIndex(v => !v.hod && !(v.uspech.nasledky || {}).boj);
  nastavBody(p, [{ typ: 'udalost', udalost: u.id }, { typ: 'stretnutie', text: 'x', skupina: { nepriatel: 'potkan', pocet: 1 } }]);
  kBodu(p);
  const v = cesta.prehlad(q(p)).aktivna.aktualny;
  assert.equal(v.nazov, u.nazov);
  assert.ok(cesta.volba(q(p), i).ok);
  kBodu(p);
  const r = cesta.volba(q(p), 'prekradnut');
  assert.ok(r.ok, r.chyba);
  assert.ok(['prebieha', 'boj'].includes(akt(p).stav));
});

test('stará cesta (bez bodov) sa dokončí pôvodne', () => {
  const p = na(novaPostava(), 'andel');
  const t = Date.now();
  db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'cesta', 'andel', ?, ?, 0, 'prebieha')").run(p.hrac_id, JSON.stringify({ ciel: 'karlovo_namesti', dc: 10 }), t);
  assert.ok(cesta.dalej(q(p)).ok);
  assert.equal(q(p).stanica, 'karlovo_namesti');
});
