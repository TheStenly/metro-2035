const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, volby, novaPostava } = require('./pomocnik');
const kocky = require('../server/logika/kocky');
const inventar = require('../server/logika/inventar');
const obchod = require('../server/logika/obchod');

const sKockou = (k, f) => { const pov = crypto.randomInt; crypto.randomInt = (a, b) => (b === 21 ? k : pov(a, b)); try { return f(); } finally { crypto.randomInt = pov; } };

test('k20: päť výsledkov podľa DC', () => {
  assert.equal(kocky.vyhodnot(1, 50, 10).vysledok, 'kritickyNeuspech');
  assert.equal(kocky.vyhodnot(20, -10, 25).vysledok, 'kritickyUspech');
  assert.equal(kocky.vyhodnot(10, 2, 12).vysledok, 'uspech');
  assert.equal(kocky.vyhodnot(10, -1, 12).vysledok, 'ciastocny');
  assert.equal(kocky.vyhodnot(5, 0, 12).vysledok, 'neuspech');
  assert.equal(kocky.vyhodnot(15, 7, 12).vysledok, 'kritickyUspech');
  assert.equal(kocky.dc('tazka'), 16);
  const s = kocky.sance(3, 12);
  assert.ok(s.ciastocny >= s.uspech && s.uspech > 0 && s.ciastocny <= 95);
});

test('tvorba postavy: kontrola volieb', () => {
  assert.match(postava.over(volby({ meno: 'X' })), /Meno/);
  assert.match(postava.over(volby({ povolanie: 'kuchar' })), /povolanie/);
  assert.match(postava.over(volby({ atributy: { sila: 20 } })), /najviac|Rozdeľ/);
  assert.match(postava.over(volby({ atributy: { sila: 5, obratnost: 5 } })), /Rozdeľ presne/);
  assert.equal(postava.over(volby()), null);
});

test('tvorba postavy: atribúty, štart, výbava v rukách, plné životy', () => {
  const p = novaPostava();
  const zivot = data.tvorba.zivoty[0];
  assert.equal(p.atributy.sila, 11 + (zivot.atribut === 'sila' ? 1 : 0));
  assert.equal(p.stanica, 'mustek');                // prvé možnosti: Můstek 4 body (komunita z Florenca), Anděl 2
  const v = inventar.vybava(p.hrac_id);
  assert.equal(v.chladna.definicia, 'noz');
  assert.equal(p.zivoty, postava.statistiky(p).maxZivoty);
  assert.ok(postava.statistiky(p).bonusy.utok >= 1, 'vojak má pasívny bonus');
});

test('úrovne: XP, body schopností a atribútov', () => {
  const p = novaPostava();
  assert.equal(postava.uroven(0), 1);
  assert.equal(postava.bodySchopnosti(p), 1);
  assert.ok(postava.zlepsiSchopnost(p, 'obrana').ok);
  assert.ok(postava.zlepsiSchopnost(postava.nacitaj(p.hrac_id), 'obrana').chyba);
  const nova = postava.pridajXp(p.hrac_id, postava.xpNaUroven(2));
  assert.equal(nova, 2);
  const q = postava.nacitaj(p.hrac_id);
  assert.equal(postava.bodySchopnosti(q), 1);
  assert.equal(postava.bodyAtributov(q), 1);
  assert.ok(postava.zlepsiAtribut(q, 'sila').ok);
  assert.ok(postava.zlepsiAtribut(postava.nacitaj(p.hrac_id), 'sila').chyba);
  assert.equal(postava.statistiky(postava.nacitaj(p.hrac_id)).bonusy.zivoty, 10 + 12);
});

test('hod na skill: server počíta bonus a skill rastie', () => {
  const p = novaPostava();
  const pred = p.skilly.prieskum;
  const r = sKockou(15, () => postava.hodNaSkill(p, 'prieskum', 12, 'test'));
  assert.equal(r.k20, 15);
  assert.equal(r.bonus, postava.mod(p.atributy.vnimanie) + Math.floor(pred / 10));
  assert.ok(postava.nacitaj(p.hrac_id).skilly.prieskum > pred);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM hody WHERE hrac_id = ?').get(p.hrac_id).n, 1);
});

test('obchod: nákup, predaj, peniaze sedia', () => {
  const p = novaPostava();
  const pred = p.naboje;
  const cena = obchod.cenaNakup(p, 'obvaz');
  assert.ok(obchod.kup(p, 'obvaz', 2).ok);
  const q = postava.nacitaj(p.hrac_id);
  assert.equal(q.naboje, pred - 2 * cena);
  assert.ok(obchod.kup(q, 'lovecka_puska').chyba, 'na Anděli puška nie je / nemá peniaze');
  const r = inventar.riadky(p.hrac_id).find(x => x.definicia === 'obvaz' && x.miesto === 'batoh');
  const predaj = obchod.predaj(q, r.id, 1);
  assert.ok(predaj.ok);
  assert.equal(postava.nacitaj(p.hrac_id).naboje, q.naboje + predaj.cena);
  assert.ok(obchod.predaj(q, 999999).chyba);
});

test('inventár: nasadenie a nosnosť', () => {
  const p = novaPostava();
  inventar.pridaj(p.hrac_id, 'maceta', 1, 'batoh');
  const m = inventar.riadky(p.hrac_id).find(x => x.definicia === 'maceta');
  assert.ok(inventar.nasad(p.hrac_id, m.id).ok);
  const v = inventar.vybava(p.hrac_id);
  assert.equal(v.chladna.definicia, 'maceta');
  assert.ok(inventar.riadky(p.hrac_id).some(x => x.definicia === 'noz' && x.miesto === 'batoh'), 'nôž ide do batohu');
  inventar.pridaj(p.hrac_id, 'vesta_plechova', 12, 'sklad');
  const vesta = inventar.riadky(p.hrac_id).filter(x => x.definicia === 'vesta_plechova');
  const nosnost = postava.statistiky(p).nosnost;
  let chyba = null;
  for (const x of vesta) { const r = inventar.presun(p.hrac_id, x.id, 'batoh', 1, nosnost); if (r.chyba) chyba = r.chyba; }
  assert.match(chyba, /nezmestí/);
});
