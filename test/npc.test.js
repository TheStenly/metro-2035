// Testy unikátnych NPC: dáta, vzťahy, rozhovory, dary, úlohy, verbovanie, práca, smrť a cestovanie.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava, nastavHodinu } = require('./pomocnik');
const npc = require('../server/logika/npc');
const inventar = require('../server/logika/inventar');
const cesta = require('../server/logika/cesta');
const prieskum = require('../server/logika/prieskum');
const boj = require('../server/logika/boj');
const { obyvatelia } = require('../server/logika/obyvatelia');

const na = (p, stanica) => { db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run(stanica, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const vztah = (p, id, h) => { npc.stretni(p.hrac_id, id); db.prepare('UPDATE npc_vztahy SET hodnota = ? WHERE hrac_id = ? AND npc = ?').run(h, p.hrac_id, id); };
const uloha = (p, id) => db.prepare('SELECT * FROM npc_ulohy WHERE hrac_id = ? AND npc = ?').get(p.hrac_id, id);

test('databáza NPC: aspoň 30 unikátnych postáv, každá stanica má viacero, rôzne povahy', () => {
  assert.ok(data.npc.length >= 30, `${data.npc.length}`);
  for (const s of data.stanice.filter(x => !x.kostra)) assert.ok(data.npc.filter(n => n.stanica === s.id).length >= (s.mala ? 2 : 4), s.id);   // malé (skoro prázdne) stanice majú aspoň 2
  assert.ok(new Set(data.npc.map(n => n.typ)).size >= 15, 'aspoň 15 rôznych typov osobnosti');
  assert.ok(data.npc.filter(n => !n.vzdialeny).every(n => n.uloha), 'každá postava na stanici má osobnú úlohu');
  assert.ok(data.npc.some(n => n.vzdialeny && /Metro 2/.test(n.domov)), 'postava z Metra 2');
  assert.ok(data.npc.some(n => n.vzdialeny && /bunkr|kryt/i.test(n.domov)), 'postava z bunkra');
  assert.ok(data.npc.some(n => n.jazyk === 'sk'), 'Slovák hovorí po slovensky');
});

test('generátor obyvateľov: stále rovnakí, jedineční v celom metre, príbeh sedí s vekom, tajomstvo z klebiet', () => {
  const O = require('../server/logika/obyvatelia');
  const vsetci = Object.values(O.kartoteka()).flat();
  assert.ok(vsetci.length >= 500, `${vsetci.length}`);
  assert.equal(new Set(vsetci.map(x => x.meno)).size, vsetci.length, 'meno sa v metre neopakuje');
  assert.ok(!vsetci.some(x => data.npc.some(n => n.meno === x.meno)), 'nie mená hlavných postáv');
  for (const x of vsetci) {
    assert.ok(!/[{}|]/.test(x.pribeh + x.veta + x.tajomstvo + x.povolanie + x.povaha), `nedoplnený text: ${x.meno}`);
    if (x.vek < 22) assert.match(x.pribeh, /Narodil/, `${x.meno} je mladší ako vojna`);
    if (x.vek >= 42) assert.match(x.pribeh, /Pred vojnou bol/, `${x.meno} mal povolanie`);
    if (x.pohlavie === 'žena') assert.ok(!/(šiela|ehola|adola|iezola|iekola)\b/.test(x.pribeh + x.tajomstvo + x.veta), x.meno);
  }
  for (const s of data.stanice.filter(x => !x.kostra)) {
    const a = obyvatelia(s.id);
    assert.ok(a.length >= 10, s.id);
    for (const k of ['veta', 'tajomstvo']) assert.equal(new Set(a.map(x => x[k])).size, a.length, `${s.id}: ${k} sa opakuje`);
  }
  assert.deepEqual(obyvatelia('andel'), obyvatelia('andel'));
  assert.deepEqual(obyvatelia('radlicka'), [], 'opustená stanica nemá obyvateľov');
  // Tajomstvo sa hráč dozvie z klebiet, dovtedy ho nevidí.
  const p = na(novaPostava(), 'andel');
  db.prepare('UPDATE postavy SET naboje = 100 WHERE hrac_id = ?').run(p.hrac_id);
  assert.ok(O.prehlad(p.hrac_id, 'andel').every(x => x.tajomstvo === null));
  for (const n of data.npc) db.prepare('INSERT OR IGNORE INTO npc_poznatky VALUES (?, ?, ?, ?, ?)').run(p.hrac_id, n.id, 'predVojnou', 'test', 0);
  db.prepare("DELETE FROM udrzba WHERE kluc LIKE 'klebety:%'").run();
  const povodne = crypto.randomInt;
  crypto.randomInt = (a, b) => (b === undefined ? 0 : a);
  try {
    let r, i = 0;
    do { db.prepare("DELETE FROM udrzba WHERE kluc LIKE 'klebety:%'").run(); r = npc.klebety(postava.nacitaj(p.hrac_id)); } while (!r.obyvatel && ++i < 20);
    assert.ok(r.obyvatel, r.sprava || r.chyba);
    assert.ok(O.prehlad(p.hrac_id, 'andel').find(x => x.id === r.obyvatel).tajomstvo);
  } finally { crypto.randomInt = povodne; }
});

test('rozhovor: stretnutie, denný bonus len raz, témy podľa dôvery, len na tej istej stanici', () => {
  const p = na(novaPostava(), 'andel');
  assert.ok(npc.rozhovor(na(p, 'florenc'), 'pepa_hrdlicka').chyba, 'Pepa je na Anděli');
  const r1 = npc.rozhovor(p, 'pepa_hrdlicka');
  assert.ok(r1.ok && r1.novy);
  const h1 = npc.hodnotaVztahu(p.hrac_id, 'pepa_hrdlicka');
  npc.rozhovor(p, 'pepa_hrdlicka');
  assert.equal(npc.hodnotaVztahu(p.hrac_id, 'pepa_hrdlicka'), h1, 'denný bonus len raz');
  assert.match(npc.rozhovor(p, 'pepa_hrdlicka', 'manzelka').chyba, /nebaví/);
  vztah(p, 'pepa_hrdlicka', 45);
  assert.match(npc.rozhovor(p, 'pepa_hrdlicka', 'manzelka').odpoved, /Jarmila/);
});

test('profil: skryté informácie sa odhaľujú s dôverou', () => {
  const p = na(novaPostava(), 'andel');
  npc.rozhovor(p, 'alena_stastna');
  let pr = npc.detail(p, 'alena_stastna').profil;
  assert.equal(pr.zivotopis.straty, null);
  assert.equal(pr.tajomstva.length, 0);
  assert.equal(typeof pr.statistiky.medicina, 'string', 'len odhad');
  vztah(p, 'alena_stastna', 50);
  pr = npc.detail(p, 'alena_stastna').profil;
  assert.ok(pr.zivotopis.straty);
  assert.equal(pr.tajomstva.length, 1);
  assert.equal(pr.statistiky.medicina, 19);
  assert.ok(npc.detail(p, 'tichy').chyba, 'o Tichom ešte nevie');
});

test('dar: obľúbený predmet pomôže viac, raz za deň', () => {
  const p = na(novaPostava(), 'andel');
  npc.rozhovor(p, 'alena_stastna');
  inventar.pridaj(p.hrac_id, 'antibiotika', 2, 'batoh', null, { stav: 'dobry' });
  const pred = npc.hodnotaVztahu(p.hrac_id, 'alena_stastna');
  const id = inventar.riadky(p.hrac_id).find(r => r.definicia === 'antibiotika').id;
  assert.ok(npc.daruj(p, 'alena_stastna', id).ok);
  assert.ok(npc.hodnotaVztahu(p.hrac_id, 'alena_stastna') >= pred + 10);
  assert.match(npc.daruj(p, 'alena_stastna', id).chyba, /dnes/);
  assert.equal(inventar.pocet(p.hrac_id, 'antibiotika'), 1);
});

test('úloha: prijatie podľa dôvery, odovzdanie vecí, odmena raz', () => {
  const p = na(novaPostava(), 'andel');
  assert.ok(npc.prijmiUlohu(p, 'alena_stastna').ok);
  assert.ok(npc.prijmiUlohu(p, 'alena_stastna').chyba, 'dvakrát nie');
  assert.match(npc.pokracujUlohu(p, 'alena_stastna').chyba, /Treba 2/);
  inventar.pridaj(p.hrac_id, 'antibiotika', 2, 'sklad');
  inventar.pridaj(p.hrac_id, 'obvaz_sterilny', 3, 'batoh');
  const naboje = postava.nacitaj(p.hrac_id).naboje;
  assert.ok(npc.pokracujUlohu(p, 'alena_stastna').ok);
  assert.ok(npc.pokracujUlohu(postava.nacitaj(p.hrac_id), 'alena_stastna').ok);
  assert.equal(uloha(p, 'alena_stastna').stav, 'hotova');
  assert.equal(postava.nacitaj(p.hrac_id).naboje, naboje + 80);
  assert.ok(npc.pokracujUlohu(postava.nacitaj(p.hrac_id), 'alena_stastna').chyba, 'odmena len raz');
  // dôvera: Pepova úloha chce dôveru 25
  assert.match(npc.prijmiUlohu(p, 'pepa_hrdlicka').chyba, /nedôveruje/);
});

test('úloha s prieskumom a voľbou; smrť je trvalá a pre celý svet', () => {
  const p = na(novaPostava(), 'hlavni_nadrazi');
  vztah(p, 'sarka_benesova', 40);
  assert.ok(npc.prijmiUlohu(p, 'sarka_benesova').ok);
  inventar.pridaj(p.hrac_id, 'strelivo_pistol', 30, 'sklad');
  inventar.pridaj(p.hrac_id, 'obvaz', 6, 'sklad');
  npc.pokracujUlohu(postava.nacitaj(p.hrac_id), 'sarka_benesova');
  npc.pokracujUlohu(postava.nacitaj(p.hrac_id), 'sarka_benesova');
  assert.equal(uloha(p, 'sarka_benesova').krok, 2);
  const r = npc.pokracujUlohu(postava.nacitaj(p.hrac_id), 'sarka_benesova', 2);   // zrada -> Bača zomrie
  assert.ok(r.ok, r.chyba);
  assert.equal(npc.stavNpc('juraj_hudak').stav, 'mrtvy');
  const iny = na(novaPostava(), 'hlavni_nadrazi');
  assert.match(npc.rozhovor(iny, 'juraj_hudak').chyba, /mŕtvy/, 'mŕtvy aj pre iného hráča');
  assert.ok(db.prepare("SELECT 1 FROM svet_historia WHERE typ = 'smrt' AND npc = 'juraj_hudak'").get());
  // preskúmanie miesta posunie úlohu
  const q = na(novaPostava(), 'hlavni_nadrazi');
  vztah(q, 'roman_liska', 30);
  npc.prijmiUlohu(q, 'roman_liska');
  npc.poPrieskume(q.hrac_id, 'hlavni_nadrazi', 'Kancelárie železníc', null);
  assert.equal(uloha(q, 'roman_liska').krok, 0, 'krok viazaný na čas (4–11) sa poobede nesplní');
  nastavHodinu(8);
  npc.poPrieskume(q.hrac_id, 'hlavni_nadrazi', 'Kancelárie železníc', null);
  assert.equal(uloha(q, 'roman_liska').krok, 1);
  nastavHodinu(14);
  db.prepare("UPDATE npc_stav SET stav = 'zivy' WHERE npc = 'juraj_hudak'").run();   // pre ostatné testy
});

test('verbovanie, práca a bonus spoločníka', () => {
  const p = na(novaPostava(), 'andel');
  db.prepare('UPDATE postavy SET naboje = 500 WHERE hrac_id = ?').run(p.hrac_id);
  npc.rozhovor(p, 'radek_mraz');
  assert.match(npc.naverbuj(postava.nacitaj(p.hrac_id), 'radek_mraz').chyba, /vzťah/);
  vztah(p, 'radek_mraz', 45);
  assert.ok(npc.naverbuj(postava.nacitaj(p.hrac_id), 'radek_mraz').ok);
  assert.equal(postava.nacitaj(p.hrac_id).naboje, 440);
  const iny = na(novaPostava(), 'andel');
  vztah(iny, 'radek_mraz', 90);
  assert.match(npc.naverbuj(postava.nacitaj(iny.hrac_id), 'radek_mraz').chyba, /niekoho iného|nie je na/);
  const pred = postava.bonusHodu(postava.nacitaj(p.hrac_id), 'vsimavost').spolu;
  assert.ok(npc.prirad(postava.nacitaj(p.hrac_id), 'radek_mraz', 'sprievod').ok);
  assert.equal(postava.bonusHodu(postava.nacitaj(p.hrac_id), 'vsimavost').spolu, pred + 3, 'prieskumník dá +3');
  // strach: odmietne dlhý prieskum
  npc.zmenNaladu('radek_mraz', { strach: 100 });
  assert.match(prieskum.zacni(postava.nacitaj(p.hrac_id), 'dlhy').chyba, /bojí/);
  npc.zmenNaladu('radek_mraz', { strach: -100 });
  // práca: zber za 5 hodín vyrobí niečo do skladu
  npc.prirad(postava.nacitaj(p.hrac_id), 'radek_mraz', 'zber');
  db.prepare('UPDATE npc_spolocnici SET produkcia_cas = produkcia_cas - ? WHERE npc = ?').run(require('../server/logika/cas').minut(5 * 60), 'radek_mraz');
  const srot = inventar.pocet(p.hrac_id, 'srot', 'sklad');
  npc.dopocitajPracu(p.hrac_id);
  assert.ok(inventar.pocet(p.hrac_id, 'srot', 'sklad') > srot);
  npc.dopocitajPracu(p.hrac_id);
  const po = inventar.pocet(p.hrac_id, 'srot', 'sklad');
  npc.dopocitajPracu(p.hrac_id);
  assert.equal(inventar.pocet(p.hrac_id, 'srot', 'sklad'), po, 'produkcia sa nepripíše dvakrát');
  assert.ok(npc.prirad(postava.nacitaj(p.hrac_id), 'radek_mraz', 'prepustit').ok);
});

test('cestovanie: len po spojeniach, čas, príchod raz', () => {
  const p = na(novaPostava(), 'andel');
  assert.ok(cesta.zacni(p, 'florenc').chyba, 'z Anděla na Florenc nie priamo – cez stanice linky B');
  assert.ok(cesta.zacni(p, 'karlovo_namesti').ok);
  const a0 = db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova'").get(p.hrac_id);
  assert.equal(a0.koniec, a0.zaciatok, 'bez čakania: prvá zastávka hneď');
  assert.ok(prieskum.zacni(p, 'kratky').chyba, 'počas cesty nie prieskum');
  // Tichá cesta: všetky body „tichý úsek“ – každý bod sa odhalí, potvrdí a ide sa ďalej.
  const a = db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova'").get(p.hrac_id), d = JSON.parse(a.data);
  d.body = d.body.map(() => ({ typ: 'ticho', text: 'ticho' }));
  db.prepare('UPDATE aktivity SET data = ? WHERE id = ?').run(JSON.stringify(d), a.id);
  for (let i = 0; i < d.body.length; i++) {
    db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND typ = 'cesta'").run(p.hrac_id);
    assert.ok(cesta.dalej(p).ok);
    assert.ok(cesta.dalej(p).chyba, 'v bode sa najprv rozhoduje');
    assert.ok(cesta.volba(p, 'dalej').ok);
    assert.ok(cesta.volba(p, 'dalej').chyba, 'bod sa nedá vyriešiť dvakrát');
  }
  db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND typ = 'cesta'").run(p.hrac_id);
  assert.ok(cesta.dorazit(p).ok);
  assert.equal(postava.nacitaj(p.hrac_id).stanica, 'karlovo_namesti');
  assert.ok(cesta.dorazit(postava.nacitaj(p.hrac_id)).chyba);
});

test('smrť obchodníka, lekára a zberateľa: službu prevezme náhradník s horšími cenami, zberateľ zmizne', () => {
  const obchod = require('../server/logika/obchod');
  const p = na(novaPostava(), 'hlavni_nadrazi');
  const id = data.stanicePodlaId.hlavni_nadrazi.obchodnik.ponuka[0];
  const predtym = obchod.cenaNakup(p, id);
  db.prepare('UPDATE postavy SET zivoty = 5 WHERE hrac_id = ?').run(p.hrac_id);
  const liecPred = obchod.prehlad(postava.nacitaj(p.hrac_id)).lekar.cena;
  assert.ok(obchod.prehlad(p).zberatel, 'zberateľ je');
  db.transakcia(() => { npc.zabi('roman_liska', null, 'test'); npc.zabi('ferdinand_vojtisek', null, 'test'); npc.zabi('vlastimil_hejda', null, 'test'); });
  const h = obchod.prehlad(postava.nacitaj(p.hrac_id));
  assert.ok(obchod.cenaNakup(p, id) > predtym, 'náhradník predáva drahšie');
  assert.match(h.obchodnik.popis, /Roman/, 'popis spomína pôvodného obchodníka');
  assert.ok(h.lekar.cena > liecPred, 'ošetrenie je drahšie');
  assert.equal(h.zberatel, null, 'zberateľ bez náhrady');
  db.prepare("UPDATE npc_stav SET stav = 'zivy' WHERE npc IN ('roman_liska', 'ferdinand_vojtisek', 'vlastimil_hejda')").run();
  assert.equal(obchod.cenaNakup(p, id), predtym);
});
