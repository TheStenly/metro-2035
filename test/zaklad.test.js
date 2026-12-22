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
  assert.match(postava.over(volby({ vek: '99' })), /vek/);
  assert.match(postava.over(volby({ kroky: { povod: 'mars' } })), /Chýba voľba/);
  assert.match(postava.over(volby({ vzhlad: { vlasy: 'ciro' } })), /zamknuté/, 'zamknutý vzhľad bez úspechu');
  assert.equal(postava.over(volby({ vek: '30', kroky: { mladost: 'mars' } })), null, '30-ročný mladosť nemá – zlá voľba v nej nevadí');
  assert.equal(postava.over(volby()), null);
});

test('tvorba postavy: vlastnosti, zručnosti, povaha, povolanie, štart, balíček', () => {
  const p = novaPostava();
  // 50 rokov, prvé možnosti: Charizma (pôvod), Sila (detstvo), Intelekt (mladosť), Obratnosť (povolanie), Sila ×3 (bomby, metro, vojny)
  assert.deepEqual(p.atributy, { sila: 7, obratnost: 4, intelekt: 4, charizma: 4 });
  assert.equal(p.skilly.technika, 20, '+2 stupne techniky = 20 bodov');
  assert.equal(p.skilly.medicina, 20);
  assert.equal(p.povolanie, 'technik', 'najsilnejšie zručnosti: technika a medicína (priemer 2, súčet 2), pri zhode skoršie v zozname');
  assert.equal(p.stanica, 'andel');
  assert.equal(p.naboje, 10, '10 armádnych nábojov');
  const v = inventar.vybava(p.hrac_id);
  assert.equal(v.chladna.definicia, 'noz');
  assert.equal(v.batoh.definicia, 'vrece');
  assert.equal(inventar.pocet(p.hrac_id, 'hubova_polievka'), 3, 'civil: 3 polievky');
  assert.equal(p.zivoty, postava.statistiky(p).maxZivoty);
  assert.equal(db.prepare("SELECT hodnota FROM reputacia WHERE hrac_id = ? AND frakcia = 'strazny_rad'").get(p.hrac_id).hodnota, 15, 'hliadka v tuneli +15');
  assert.equal(db.prepare("SELECT hodnota FROM reputacia WHERE hrac_id = ? AND frakcia = 'zelezny_poriadok'").get(p.hrac_id).hodnota, -15, 'vojny na strane Rudej zástavy');
  assert.equal(postava.pribehPostavy(p).povaha.id, 'sivy');
  // Divočina: pištoľ, 18 nábojov, turistický batoh.
  const d = novaPostava({ stanica: 'vltavska' });
  assert.equal(inventar.vybava(d.hrac_id).hlavna.definicia, 'pistol_stara');
  assert.equal(inventar.pocet(d.hrac_id, 'strelivo_pistol'), 18);
  assert.equal(inventar.vybava(d.hrac_id).batoh.definicia, 'batoh_turisticky');
});

test('tvorba postavy: vek mení telo a skúsenosti, vlastnosť neklesne pod 1', () => {
  const T = require('../public/js/spolocne/tvorba-vypocet.mjs');
  const P = { atributy: data.atributy, skilly: data.skilly, povolania: data.povolania.povolania };
  const k = volby().kroky;
  const mlady = T.vypocitajPostavu(data.tvorba, P, { vek: '30', kroky: k });
  const stary = T.vypocitajPostavu(data.tvorba, P, { vek: '62', kroky: k });
  assert.equal(mlady.pribeh.length, 6, '30: pôvod, detstvo + 3 kroky po výbuchu + 2035');
  assert.equal(stary.pribeh.length, 8);
  assert.equal(mlady.atributy.obratnost, 4, '30 rokov: Obratnosť +1');
  assert.equal(stary.zrucnosti.vsimavost, 3, '62: Všímavosť +1 (+ ranný vlak + hliadka)');
  // Samé mínusy v sile: nikdy pod 1.
  const T2 = JSON.parse(JSON.stringify(data.tvorba)); T2.veky.find(v => v.id === '62').atributy.sila = -20;
  assert.equal(T.vypocitajPostavu(T2, P, { vek: '62', kroky: k }).atributy.sila, 1);
});

test('povaha: súčty osí určia typ', () => {
  const T = require('../public/js/spolocne/tvorba-vypocet.mjs');
  assert.equal(T.typPovahy(data.tvorba, { svedomie: 3, poriadok: 2 }).id, 'svatec');
  assert.equal(T.typPovahy(data.tvorba, { svedomie: 2, poriadok: 0 }).id, 'dobrak_vytrznik');
  assert.equal(T.typPovahy(data.tvorba, { svedomie: -2, poriadok: 1 }).id, 'maly_tyran');
  assert.equal(T.typPovahy(data.tvorba, { svedomie: -3, poriadok: -1 }).id, 'mily_potkan');
  assert.equal(T.typPovahy(data.tvorba, { svedomie: 1, poriadok: 3 }).id, 'sivy');
});

test('každá vyvážená možnosť dáva +1 vlastnosť a +2 zručnosti (pravidlo dát)', () => {
  for (const k of data.tvorba.kroky.filter(x => x.vyvazeny)) for (const m of k.moznosti) {
    assert.equal(Object.values(m.atributy).reduce((a, b) => a + b, 0), 1, `${k.id}/${m.id}`);
    assert.equal(Object.values(m.zrucnosti).reduce((a, b) => a + b, 0), 2, `${k.id}/${m.id}`);
  }
});

test('úspech odomkne zamknutý vzhľad', () => {
  const p = novaPostava();
  assert.match(postava.zmenVzhlad(p, { vlasy: 'ciro' }).chyba, /zamknuté/);
  require('../server/logika/uspechy').udalost(p.hrac_id, 'boj_vyhra');
  assert.ok(postava.zmenVzhlad(p, { vlasy: 'ciro' }).ok);
  assert.equal(postava.nacitaj(p.hrac_id).portret.vlasy, 'ciro');
});

test('úrovne: XP, body schopností a atribútov', () => {
  const p0 = novaPostava();
  db.prepare("UPDATE postavy SET povolanie = 'vojak' WHERE hrac_id = ?").run(p0.hrac_id);
  const p = postava.nacitaj(p0.hrac_id);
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
  const pred = p.skilly.vsimavost;
  const r = sKockou(15, () => postava.hodNaSkill(p, 'vsimavost', 12, 'test'));
  assert.equal(r.k20, 15);
  assert.equal(r.bonus, postava.mod(p.atributy.intelekt) + Math.floor(pred / 10) + r.rozpis.bonus, 'vlastnosť + stupeň + bonus výbavy (baterka)');
  assert.ok(postava.nacitaj(p.hrac_id).skilly.vsimavost > pred);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM hody WHERE hrac_id = ?').get(p.hrac_id).n, 1);
});

test('obchod: nákup, predaj, peniaze sedia', () => {
  const p0 = novaPostava();
  db.prepare('UPDATE postavy SET naboje = 100 WHERE hrac_id = ?').run(p0.hrac_id);
  const p = postava.nacitaj(p0.hrac_id);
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
