// Testy života bežných obyvateľov: populácia, odchody, smrť, migrácia, príchody, nástupcovia, osadníci, ručne pridaní.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');

// Ručne napísaný obyvateľ (ako keby ho autor pridal do data/npc/obyvatelia.json) – pred prvým použitím.
require('../data/npc/obyvatelia.json').obyvatelia.push({ id: 'test_stara_vrana', stanica: 'andel', meno: 'Anna Vranová', vek: 81, pohlavie: 'žena',
  povolanie: 'rozprávačka', povaha: 'pokojná', pribeh: 'Pamätá si Prahu pred vojnou lepšie ako ktokoľvek iný.', veta: 'Sadni si, poviem ti, aké bolo slnko.', tajomstvo: 'Pozná meno toho, kto zavrel vráta.', chranit: true });

const O = require('../server/logika/obyvatelia');
const sprava = require('../server/logika/sprava');
const npc = require('../server/logika/npc');
const obchod = require('../server/logika/obchod');
const obsadenie = require('../server/logika/obsadenie');
const cas = require('../server/logika/cas');

const STANICE = ['andel', 'florenc', 'hlavni_nadrazi', 'kacerov'];
for (const s of STANICE) sprava.aktualizuj(s);
const populacia = (s, n) => db.prepare('UPDATE sprava_stanice SET obyvatelia = ? WHERE stanica = ?').run(n, s);
const hodnota = (s, k, v) => { const r = sprava.nacitajRiadok(s); r.hodnoty[k] = v; db.prepare('UPDATE sprava_stanice SET hodnoty = ? WHERE stanica = ?').run(JSON.stringify(r.hodnoty), s); };
const zasoba = (s, k, v) => { const r = sprava.nacitajRiadok(s); r.zasoby[k] = v; db.prepare('UPDATE sprava_stanice SET zasoby = ? WHERE stanica = ?').run(JSON.stringify(r.zasoby), s); };
const spolu = () => db.prepare('SELECT COUNT(*) n FROM obyvatelia').get().n;
const synchronizuj = (s, krat = 15) => { for (let i = 0; i < krat; i++) db.transakcia(() => O.zosynchronizuj(s)); };

test('pri prvom spustení sa uložia tí istí ľudia ako v kartotéke, plus ručne napísaní', () => {
  const k = O.kartoteka();
  for (const s of STANICE) for (const x of k[s]) assert.equal(O.riadky(s).find(o => o.id === x.id)?.meno, x.meno, `${s} ${x.id}`);
  const anna = O.riadky('andel').find(o => o.id === 'rucne:test_stara_vrana');
  assert.ok(anna && anna.portret && anna.puvod === 'dospely');
});

test('keď ľudí ubudne, pomenovaní odídu na lepšiu stanicu alebo do tunelov – nikto nezmizne bez stopy', () => {
  const pred = spolu();
  populacia('florenc', 120);   // cieľ 5
  hodnota('florenc', 'spokojnost', 20);
  hodnota('kacerov', 'spokojnost', 80);
  populacia('kacerov', 900);   // na Kačerove je miesto
  synchronizuj('florenc');
  assert.ok(O.riadky('florenc').length <= O.ciel('florenc') + 1, `${O.riadky('florenc').length}`);
  assert.equal(spolu(), pred, 'nikto sa nestratil z databázy');
  assert.ok(db.prepare("SELECT COUNT(*) n FROM obyvatelia WHERE domov = 'florenc' AND stanica = 'kacerov'").get().n > 0, 'niekto sa presťahoval na Kačerov');
  const presunuty = O.riadky('kacerov').find(o => o.domov === 'florenc');
  assert.match(presunuty.zaznamy.map(z => z.text).join(' '), /Presťahoval/);
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'florenc' AND typ = 'obyvatelia' AND text LIKE '%Kačerov%'").get());
});

test('hlad zabíja: pri prázdnych zásobách jedla ľudia umierajú', () => {
  populacia('hlavni_nadrazi', 150);
  zasoba('hlavni_nadrazi', 'jedlo', 0);
  synchronizuj('hlavni_nadrazi');
  assert.ok(db.prepare("SELECT COUNT(*) n FROM obyvatelia WHERE domov = 'hlavni_nadrazi' AND stav = 'mrtvy'").get().n > 0);
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'hlavni_nadrazi' AND text LIKE '%hlad%'").get());
});

test('keď ľudí pribudne, prídu noví s príbehom príchodu a jedinečným menom', () => {
  populacia('kacerov', 1000);   // cieľ 30 (strop)
  synchronizuj('kacerov', 20);
  const tu = O.riadky('kacerov');
  assert.ok(tu.length >= O.ciel('kacerov') - 1, `${tu.length} / ${O.ciel('kacerov')}`);
  const novi = tu.filter(o => o.zdroj === 'pristahovany');
  assert.ok(novi.length > 0);
  for (const o of novi) assert.match(o.pribeh, /Prišiel|Prišla|prišiel|prišla|Utiekol|Utiekla|Priviedli/, o.pribeh);
  const mena = db.prepare('SELECT meno FROM obyvatelia').all().map(r => r.meno);
  assert.equal(new Set(mena).size, mena.length, 'mená sa v metre neopakujú');
  assert.ok(!mena.some(m => data.npc.some(n => n.meno === m)));
  // Na stanici sa neopakuje veta ani tajomstvo.
  for (const k of ['veta', 'tajomstvo']) { const v = tu.map(o => o[k]).filter(Boolean); assert.equal(new Set(v).size, v.length, k); }
});

test('chránený ručne napísaný obyvateľ neodíde ani pri veľkom úbytku', () => {
  populacia('andel', 30);
  synchronizuj('andel');
  assert.ok(O.riadky('andel').some(o => o.id === 'rucne:test_stara_vrana'));
  assert.ok(O.riadky('andel').length <= O.ciel('andel') + 1);
  populacia('andel', 420);
  synchronizuj('andel', 20);
});

test('keď zomrie obchodník, obchod prevezme konkrétny obyvateľ; keď zomrie aj on, nastúpi ďalší', () => {
  const p = postava.nacitaj(novaPostava().hrac_id);
  db.prepare("UPDATE postavy SET stanica = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  db.transakcia(() => npc.zabi('pepa_hrdlicka', null, 'test'));
  const n1 = O.nastupca('andel', 'obchod');
  assert.ok(n1, 'má nástupcu');
  assert.equal(obchod.prehlad(postava.nacitaj(p.hrac_id)).obchodnik.meno, n1.meno);
  assert.match(n1.zaznamy.map(z => z.text).join(' '), /Hrdlička/);
  assert.ok(O.prehlad(p.hrac_id, 'andel').find(o => o.meno === n1.meno).funkciaNazov);
  db.prepare("UPDATE obyvatelia SET stav = 'mrtvy', funkcia = NULL WHERE kod = ?").run(n1.id);
  O.doplnNastupcov('andel');
  const n2 = O.nastupca('andel', 'obchod');
  assert.ok(n2 && n2.meno !== n1.meno);
  db.prepare("UPDATE npc_stav SET stav = 'zivy' WHERE npc = 'pepa_hrdlicka'").run();
});

test('osadníci sú skutoční ľudia z kartotéky: odídu s hráčom, usadia sa, pri rozpustení sa vrátia', () => {
  const povodne = crypto.randomInt;
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'andel', naboje = 5000 WHERE hrac_id = ?").run(p.hrac_id);
  sprava.aktualizuj('andel');
  const q = () => postava.nacitaj(p.hrac_id);
  const predAndel = O.riadky('andel').length;
  assert.ok(obsadenie.verbuj(q(), 25).ok);
  const moji = O.osadnici(p.hrac_id);
  assert.equal(moji.length, 1, 'z 25 ľudí je jeden pomenovaný');
  assert.equal(O.riadky('andel').length, predAndel - 1);
  // Rozpustenie: vráti sa domov.
  obsadenie.prepustOsadnikov(q());
  assert.equal(O.osadnici(p.hrac_id).length, 0);
  assert.ok(O.riadky('andel').some(o => o.id === moji[0].id));
  // Nové verbovanie a obsadenie.
  db.prepare("DELETE FROM udrzba WHERE kluc LIKE 'verbovanie:%'").run();
  assert.ok(obsadenie.verbuj(q(), 25).ok);
  db.prepare("UPDATE postavy SET stanica = 'kacerov' WHERE hrac_id = ?").run(p.hrac_id);
  sprava.aktualizuj('kacerov');
  assert.ok(obsadenie.verbuj(q(), 15).ok);
  db.prepare("UPDATE postavy SET stanica = 'narodni_trida' WHERE hrac_id = ?").run(p.hrac_id);
  const t = cas.teraz();
  for (let i = 0; i < 3; i++) db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'prieskum', 'narodni_trida', '{}', ?, ?, 'hotova')").run(p.hrac_id, t, t);
  const mena = O.osadnici(p.hrac_id).map(o => o.meno);
  assert.ok(mena.length >= 1);
  const r = obsadenie.obsad(q());
  assert.ok(r.ok, r.chyba);
  const tu = O.riadky('narodni_trida');
  for (const m of mena) assert.ok(tu.some(o => o.meno === m), `${m} sa usadil`);
  assert.ok(tu.length >= 3, 'nová stanica má obyvateľov (najmenej 3)');
  assert.ok(tu.find(o => o.meno === mena[0]).zaznamy.some(z => /osídliť/.test(z.text)));
  crypto.randomInt = povodne;
});

test('admin: prisťahovať ľudí aj s populáciou', () => {
  const pred = O.riadky('florenc').length, popPred = sprava.nacitajRiadok('florenc').obyvatelia;
  const novi = O.pristahuj('florenc', 3);
  assert.equal(novi.length, 3);
  assert.equal(O.riadky('florenc').length, pred + 3);
  assert.equal(sprava.nacitajRiadok('florenc').obyvatelia, popPred + 75);
});
