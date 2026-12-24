// Testy looting systému: generátor, stav, unikáty, vyčerpanie, inventár so stavom, ekonomika, výroba.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');
const loot = require('../server/logika/loot');
const inventar = require('../server/logika/inventar');
const obchod = require('../server/logika/obchod');
const vyroba = require('../server/logika/vyroba');
const pouzitie = require('../server/logika/pouzitie');
const prieskum = require('../server/logika/prieskum');
const boj = require('../server/logika/boj');

// Vynúti výsledok k20 počas funkcie fn.
function sK20(k, fn) {
  const pov = crypto.randomInt;
  crypto.randomInt = (x, y) => (y === 21 ? k : pov(x, y));
  try { return fn(); } finally { crypto.randomInt = pov; }
}
const riadkyDef = (hracId, id) => inventar.riadky(hracId).filter(r => r.definicia === id);

test('databáza predmetov: dosť predmetov, každý sa dá niekde nájsť', () => {
  assert.ok(data.predmety.length >= 150, `predmetov je ${data.predmety.length}`);
  for (const k of data.KATEGORIE) assert.ok(data.predmety.some(p => p.kategoria === k), `kategória ${k}`);
  for (const r of data.rarity) assert.ok(data.predmety.some(p => p.rarita === r.id), `rarita ${r.id}`);
  const dostupne = new Set(data.lokality.flatMap(l => loot.kandidati(l.id).map(k => k.predmet.id)));
  const nedostupne = data.predmety.filter(p => !dostupne.has(p.id) && (p.lokality || []).length);
  assert.deepEqual(nedostupne.map(p => p.id), [], 'predmety s lokalitou, ktoré nepadajú nikde');
  for (const l of data.lokality) assert.ok(loot.kandidati(l.id).length >= 5, `lokalita ${l.id} má málo predmetov`);
});

test('generátor: predmety len pre určité lokality nepadajú inde', () => {
  for (let i = 0; i < 300; i++) {
    for (const k of loot.generuj('tunel').polozky) assert.ok(!data.predmetyPodlaId[k.definicia].lenLokality || data.predmetyPodlaId[k.definicia].lokality.includes('tunel'), k.definicia);
  }
  // lekáreň dáva hlavne lieky
  const kat = {};
  for (let i = 0; i < 300; i++) for (const k of loot.generuj('lekaren').polozky) kat[data.predmetyPodlaId[k.definicia].kategoria] = (kat[data.predmetyPodlaId[k.definicia].kategoria] || 0) + 1;
  assert.ok(kat.lieky > (kat.suroviny || 0) * 2, JSON.stringify(kat));
});

test('stav: predvojnové veci sú v priemere horšie ako povojnové, životnosť sedí so stavom', () => {
  const index = id => data.stavy.stavy.findIndex(s => s.id === id);
  let pre = 0, po = 0;
  for (let i = 0; i < 2000; i++) { pre += index(loot.nahodnyStav('predvojnovy')); po += index(loot.nahodnyStav('povojnovy')); }
  assert.ok(pre > po, `${pre} vs ${po}`);
  const d = data.predmetyPodlaId.maceta;
  for (const s of data.stavy.stavy) {
    const z = loot.zivotnostPreStav(d, s.id);
    assert.equal(loot.stavZoZivotnosti(d, z).id, s.id, `${s.id}: ${z}`);
  }
});

test('vyčerpanie: vyplienené miesto dá menej a menej vzácnych vecí', () => {
  const zrataj = vynos => {
    let n = 0, vzacne = 0;
    for (let i = 0; i < 1500; i++) for (const k of loot.generuj('bunker', { vynos }).polozky) { n++; if (loot.indexRarity(k.rarita) >= 3) vzacne++; }
    return { n, vzacne };
  };
  const plne = zrataj(1), vyplienene = zrataj(0.4);
  assert.ok(vyplienene.n < plne.n * 0.7, JSON.stringify({ plne, vyplienene }));
  assert.ok(vyplienene.vzacne < plne.vzacne * 0.5, JSON.stringify({ plne, vyplienene }));
  // unikáty sa medzitým mohli rezervovať – vrátime ich
  db.prepare('DELETE FROM unikaty').run();
});

test('unikáty: nikdy viac kusov, ako je limit vo svete', () => {
  db.prepare('DELETE FROM unikaty').run();
  for (let i = 0; i < 3000; i++) loot.generuj('metro2', { sancaRarity: 500 });
  for (const p of data.predmety.filter(x => x.unikatny)) assert.ok(loot.unikatovVoSvete(p.id) <= p.maxVoSvete, `${p.id}: ${loot.unikatovVoSvete(p.id)}`);
  const spis = data.predmetyPodlaId.dokument_metro2;
  assert.equal(loot.unikatovVoSvete(spis.id), 1, 'v metre 2 sa spis za 3000 pokusov nájde, ale len raz');
  db.prepare('DELETE FROM unikaty').run();
});

test('inventár: rovnaké jedlo v inom stave je zvlášť, presun stav zachová, odber berie najhoršie', () => {
  const p = novaPostava();
  db.prepare("DELETE FROM predmety WHERE hrac_id = ? AND definicia = 'konzerva'").run(p.hrac_id);   // bez konzervy zo štartového balíčka
  inventar.pridaj(p.hrac_id, 'konzerva', 2, 'batoh', null, { stav: 'dobry' });
  inventar.pridaj(p.hrac_id, 'konzerva', 1, 'batoh', null, { stav: 'poskodeny' });
  inventar.pridaj(p.hrac_id, 'konzerva', 1, 'batoh', null, { stav: 'dobry' });
  assert.equal(riadkyDef(p.hrac_id, 'konzerva').length, 2);
  assert.equal(inventar.pocet(p.hrac_id, 'konzerva'), 4);
  const zla = riadkyDef(p.hrac_id, 'konzerva').find(r => r.stav === 'poskodeny');
  assert.ok(inventar.presun(p.hrac_id, zla.id, 'sklad', 1, 999).ok);
  assert.equal(riadkyDef(p.hrac_id, 'konzerva').find(r => r.miesto === 'sklad').stav, 'poskodeny');
  inventar.pridaj(p.hrac_id, 'konzerva', 1, 'batoh', null, { stav: 'kriticky' });
  assert.ok(inventar.odoberStack(p.hrac_id, 'konzerva', 1));
  assert.ok(!riadkyDef(p.hrac_id, 'konzerva').some(r => r.stav === 'kriticky'), 'najprv sa minie najhorší kus');
  assert.ok(!inventar.odoberStack(p.hrac_id, 'konzerva', 99), 'priveľa sa nedá a nič sa nezmení');
  assert.equal(inventar.pocet(p.hrac_id, 'konzerva'), 3);
});

test('inventár: objem batohu obmedzuje, čo uneseš', () => {
  const p = novaPostava();
  const st = postava.statistiky(p);
  assert.ok(st.objem > 8 && st.objem <= 30, `objem ${st.objem}`);
  // ľahké, ale objemné veci (izolácia 0,2 kg, 0,6 l): zastaví ich objem, nie váha
  const k = inventar.kolkoSaZmesti(p.hrac_id, { nosnost: st.nosnost, objem: st.objem }, 'izolacia', 500);
  assert.ok(k < 60, `zmestí sa ${k}`);
  assert.ok(k * 0.2 < st.nosnost);
});

test('použitie: skazené jedlo nelieči, liek v dobrom stave áno, otrava ubližuje', () => {
  const p = novaPostava();
  db.prepare('UPDATE postavy SET zivoty = 10 WHERE hrac_id = ?').run(p.hrac_id);
  inventar.pridaj(p.hrac_id, 'obvaz_sterilny', 1, 'batoh', null, { stav: 'dobry' });
  const r1 = pouzitie.pouzi(p, riadkyDef(p.hrac_id, 'obvaz_sterilny')[0]);
  assert.ok(r1.ok);
  assert.ok(postava.nacitaj(p.hrac_id).zivoty > 10, r1.text);
  inventar.pridaj(p.hrac_id, 'konzerva_fazula', 1, 'batoh', null, { stav: 'nefunkcny' });
  const pred = postava.nacitaj(p.hrac_id).zivoty;
  const r2 = pouzitie.pouzi(p, riadkyDef(p.hrac_id, 'konzerva_fazula')[0]);
  assert.match(r2.text, /skazené/);
  assert.ok(postava.nacitaj(p.hrac_id).zivoty <= pred);
  assert.ok(pouzitie.rizikoOtravy(data.predmetyPodlaId.konzerva, data.stavPodlaId.kriticky) > pouzitie.rizikoOtravy(data.predmetyPodlaId.konzerva, data.stavPodlaId.dobry));
});

test('ekonomika: stav, dopyt a nasýtenie trhu menia ceny, zberateľ platí viac', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'hlavni_nadrazi', naboje = 5000 WHERE hrac_id = ?").run(p.hrac_id);
  const q = postava.nacitaj(p.hrac_id);
  inventar.pridaj(q.hrac_id, 'maceta', 1, 'batoh', 'bezne', { zivotnost: 90 });
  inventar.pridaj(q.hrac_id, 'maceta', 1, 'batoh', 'bezne', { zivotnost: 20 });
  const [dobra, zla] = riadkyDef(q.hrac_id, 'maceta');
  assert.ok(obchod.cenaVykup(q, dobra) > obchod.cenaVykup(q, zla), 'poškodená vec má nižšiu cenu');
  // dopyt: Hlavné nádražie platí za jedlo viac ako Kačerov (pri rovnakej prirážke by bol rozdiel vidieť priamo)
  assert.ok(obchod.dopyt('hlavni_nadrazi', 'jedlo') > obchod.dopyt('andel', 'jedlo'));
  // nasýtenie: veľa predaných mačiet = nižšia výkupná cena
  const pred = obchod.cenaVykup(q, dobra);
  obchod.zmenTrh(q.stanica, 'maceta', 10);
  assert.ok(obchod.cenaVykup(q, dobra) < pred);
  // nákupy zdražujú
  const cena1 = obchod.cenaNakup(q, 'obvaz');
  for (let i = 0; i < 5; i++) assert.ok(obchod.kup(postava.nacitaj(q.hrac_id), 'obvaz', 3).ok);
  assert.ok(obchod.cenaNakup(q, 'obvaz') > cena1);
  // zberateľ
  inventar.pridaj(q.hrac_id, 'hodinky', 1, 'batoh', 'bezne', { zivotnost: 100 });
  const h = riadkyDef(q.hrac_id, 'hodinky')[0];
  assert.ok(obchod.cenaZberatel(q, h) > obchod.cenaVykup(q, h));
  const naboje = postava.nacitaj(q.hrac_id).naboje;
  assert.ok(obchod.predajZberatelovi(q, h.id).ok);
  assert.ok(postava.nacitaj(q.hrac_id).naboje > naboje);
  assert.ok(obchod.predajZberatelovi(q, h.id).chyba, 'predaj sa nedá zopakovať');
});

test('výroba: chýbajúce suroviny, úspech, neúspech minie polovicu', () => {
  const p = novaPostava();
  assert.match(vyroba.vyrob(p, 'r_obvaz').chyba, /suroviny/);
  inventar.pridaj(p.hrac_id, 'textil', 4, 'sklad');
  const ok = sK20(15, () => vyroba.vyrob(p, 'r_obvaz'));
  assert.ok(ok.ok, ok.chyba);
  assert.equal(inventar.pocet(p.hrac_id, 'textil', 'sklad'), 3);
  assert.ok(inventar.pocet(p.hrac_id, 'obvaz', 'sklad') >= 2);
  inventar.pridaj(p.hrac_id, 'obvaz', 2, 'sklad');
  inventar.pridaj(p.hrac_id, 'palenka_hubova', 1, 'sklad');
  const zle = sK20(2, () => vyroba.vyrob(postava.nacitaj(p.hrac_id), 'r_lekarnicka'));
  assert.match(zle.sprava, /nepodarilo/);
  assert.equal(inventar.pocet(p.hrac_id, 'palenka_hubova', 'sklad'), 0, 'polovica z 1 = 1 (zaokrúhľuje sa nahor)');
  assert.equal(inventar.pocet(p.hrac_id, 'lekarnicka_improv', 'sklad'), 0);
  // náradie a dielňa
  db.prepare("UPDATE postavy SET stanica = 'hlavni_nadrazi' WHERE hrac_id = ?").run(p.hrac_id);
  inventar.pridaj(p.hrac_id, 'zelezo', 5, 'sklad'); inventar.pridaj(p.hrac_id, 'pruzina', 2, 'sklad');
  assert.match(vyroba.vyrob(postava.nacitaj(p.hrac_id), 'r_pistol_rurkova').chyba, /náradie|dielňa/);
});

test('plány: recept je zamknutý, kým neprečítaš plán; plán sa minie', () => {
  const p = novaPostava();
  assert.ok(!vyroba.prehlad(p).recepty.some(r => r.id === 'r_filter'));
  inventar.pridaj(p.hrac_id, 'plan_filter', 1, 'batoh');
  const plan = riadkyDef(p.hrac_id, 'plan_filter')[0];
  assert.ok(vyroba.naucPlan(p, plan.id).ok);
  assert.equal(inventar.pocet(p.hrac_id, 'plan_filter'), 0);
  assert.ok(vyroba.prehlad(p).recepty.some(r => r.id === 'r_filter'));
  inventar.pridaj(p.hrac_id, 'plan_filter', 1, 'batoh');
  assert.match(vyroba.naucPlan(p, riadkyDef(p.hrac_id, 'plan_filter')[0].id).chyba, /poznáš/);
});

test('recyklácia a vlastná oprava', () => {
  const p = novaPostava();
  db.prepare("DELETE FROM predmety WHERE hrac_id = ? AND definicia IN ('srot', 'latka')").run(p.hrac_id);   // bez materiálu zo štartu
  db.prepare("UPDATE postavy SET skilly = '{}', povolanie = 'vojak' WHERE hrac_id = ?").run(p.hrac_id);   // začiatočník bez techniky (oprava ide pomaly)
  inventar.pridaj(p.hrac_id, 'sekera_hasicska', 1, 'batoh', 'bezne', { zivotnost: 120 });
  const s = riadkyDef(p.hrac_id, 'sekera_hasicska')[0];
  assert.ok(sK20(15, () => vyroba.rozober(p, s.id)).ok);
  assert.equal(riadkyDef(p.hrac_id, 'sekera_hasicska').length, 0);
  assert.ok(inventar.pocet(p.hrac_id, 'ocel', 'sklad') >= 1);
  // unikát sa rozobrať nedá
  inventar.pridaj(p.hrac_id, 'pistol_velitela', 1, 'batoh');
  assert.match(vyroba.rozober(p, riadkyDef(p.hrac_id, 'pistol_velitela')[0].id).chyba, /Unikát/);
  // oprava: bez náradia nie, s náradím len po hranicu stavu
  inventar.pridaj(p.hrac_id, 'maceta', 1, 'batoh', 'bezne', { zivotnost: 10 });   // kriticky poškodená (11 %)
  const m = riadkyDef(p.hrac_id, 'maceta')[0];
  assert.match(vyroba.opravSam(p, m.id).chyba, /náradie/);
  inventar.pridaj(p.hrac_id, 'kladivo', 1, 'sklad');
  // presne 2 kusy materiálu (z rozobratia mohlo zostať čokoľvek)
  db.prepare("DELETE FROM predmety WHERE hrac_id = ? AND definicia IN (SELECT definicia FROM predmety WHERE hrac_id = ? AND definicia != 'kladivo' AND definicia != 'maceta' AND miesto != 'vybava')").run(p.hrac_id, p.hrac_id);
  inventar.pridaj(p.hrac_id, 'srot', 2, 'sklad');
  for (let i = 0; i < 6; i++) sK20(15, () => vyroba.opravSam(postava.nacitaj(p.hrac_id), m.id));
  const po = inventar.kusDb(p.hrac_id, m.id).zivotnost;
  assert.ok(po > 10 && po <= 90 * data.stavPodlaId.kriticky.maxOprava / 100, `životnosť ${po}`);
});

test('prieskum: miesto, zámok, skryté miesto a zápis vzácneho nálezu', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  const q = postava.nacitaj(p.hrac_id);
  const pr = prieskum.prehlad(q);
  assert.ok(pr.zona.miesta.length >= 3);
  assert.ok(!pr.zona.miesta.some(m => m.skryte), 'skryté miesto ešte nevidno');
  assert.ok(pr.zona.skrytych >= 1);
  assert.ok(prieskum.zacni(q, 'kratky', 99).chyba, 'neznáme miesto');
  assert.ok(prieskum.zacniCasovany(q, 'kratky', 0).ok);
  db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ?").run(q.hrac_id);
  sK20(20, () => prieskum.vyhodnot(q));    // k20 = 20 → objaví skryté miesto
  assert.ok(prieskum.prehlad(postava.nacitaj(q.hrac_id)).zona.miesta.some(m => m.skryte), 'skryté miesto objavené');
  for (let i = 0; i < 5; i++) {
    const a = prieskum.aktivna(q.hrac_id);
    if (!a) break;
    if (a.stav === 'udalost') prieskum.udalost(postava.nacitaj(q.hrac_id), 0);
    if (a.stav === 'boj') boj.akcia(q.hrac_id, { typ: 'auto' });
  }
  // vzácny nález sa zapíše do kroniky
  const k = { definicia: 'lekarnicka', n: 1, rarita: 'vzacny' };
  assert.ok(loot.zapisNalez(q.hrac_id, k, 'Anděl', 'test'));
  assert.ok(!loot.zapisNalez(q.hrac_id, { definicia: 'srot' }, 'Anděl', 'test'), 'bežné veci sa nezapisujú');
  assert.ok(loot.posledneNalezy(5).some(n => n.definicia === 'lekarnicka'));
});
