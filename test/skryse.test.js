// Skrýše na staniciach: sklad občana, bedňa v bare (nájom), skrinka v umyvárňach (podľa stavby), nocľah,
// vlastná bedňa na prázdnej stanici (vykradnutie), sklad len na stanici, kde je, zhabanie po nezaplatenom nájme.
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const inventar = require('../server/logika/inventar');
const skryse = require('../server/logika/skryse');
const cas = require('../server/logika/cas');

const nacitaj = id => postava.nacitaj(id);
const presunNa = (id, stanica) => db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run(stanica, id);
const naboje = (id, n) => db.prepare('UPDATE postavy SET naboje = ? WHERE hrac_id = ?').run(n, id);
const rozpocet = st => db.prepare('SELECT rozpocet FROM sprava_stanice WHERE stanica = ?').get(st)?.rozpocet;
const vBatohu = (id, def) => db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = 'batoh'").get(id, def);
const doSkladu = (id, r, n) => inventar.presun(id, r.id, 'sklad', n, 999);

test('skrýše: občan má sklad doma, inde ho nevidí; bedňa v bare na nájom', () => {
  const p = novaPostava();   // občan Anděla
  assert.equal(p.obcan, 'andel');
  inventar.pridaj(p.hrac_id, 'drevo', 5);
  let r = vBatohu(p.hrac_id, 'drevo');
  assert.ok(doSkladu(p.hrac_id, r, 5).ok, 'doma sklad občana');
  assert.equal(inventar.pocet(p.hrac_id, 'drevo', 'sklad'), 5);
  assert.equal(skryse.kapacita(p.hrac_id, 'andel').kg, data.skryse.clen.kg);

  // Na Můstku sklad z Anděla nevidno a bez skrýše sa tam nič neodloží.
  presunNa(p.hrac_id, 'mustek');
  assert.equal(inventar.pocet(p.hrac_id, 'drevo', 'sklad'), 0);
  assert.equal(inventar.prehlad(p.hrac_id).sklad.length, 0);
  inventar.pridaj(p.hrac_id, 'drevo', 2);
  r = vBatohu(p.hrac_id, 'drevo');
  assert.match(doSkladu(p.hrac_id, r, 2).chyba, /nemáš skrýšu/);
  assert.equal(inventar.pridaj(p.hrac_id, 'drevo', 1, 'sklad'), 'batoh', 'bez skrýše ide výroba do batohu');

  // Bedňa v bare: predvolene nájom, peniaze do pokladnice stanice.
  naboje(p.hrac_id, 100);
  require('../server/logika/sprava').aktualizuj('mustek');
  const pred = rozpocet('mustek');
  const o = skryse.ponuka('mustek', 'bar');
  const x = skryse.prenajmi(nacitaj(p.hrac_id), 'bar');
  assert.ok(x.ok, x.chyba);
  assert.equal(nacitaj(p.hrac_id).naboje, 100 - o.cena);
  assert.equal(rozpocet('mustek'), pred + o.cena);
  const s = db.prepare("SELECT * FROM skryse WHERE hrac_id = ? AND typ = 'bar'").get(p.hrac_id);
  assert.ok(s.plati_do > cas.teraz(), 'nájom má dátum');
  assert.ok(doSkladu(p.hrac_id, vBatohu(p.hrac_id, 'drevo'), 3).ok);
  assert.equal(inventar.pocet(p.hrac_id, 'drevo', 'sklad'), 3);
  // predĺženie nájmu posunie dátum
  assert.ok(skryse.prenajmi(nacitaj(p.hrac_id), 'bar').ok);
  assert.ok(db.prepare('SELECT plati_do FROM skryse WHERE id = ?').get(s.id).plati_do > s.plati_do);

  // Späť doma: vidno len domáci sklad (5 dreva).
  presunNa(p.hrac_id, 'andel');
  assert.equal(inventar.pocet(p.hrac_id, 'drevo', 'sklad'), 5);
});

test('skrýše: limit kg, vypršaný nájom zamkne skrýšu, po dlhom čase stanica veci zhabe', () => {
  const p = novaPostava();
  presunNa(p.hrac_id, 'mustek');
  naboje(p.hrac_id, 500);
  assert.ok(skryse.prenajmi(nacitaj(p.hrac_id), 'bar').ok);
  // Limit: ťažké veci nad kapacitu sa nezmestia.
  const zelezo = inventar.def('zelezo');
  const kolko = Math.floor(data.skryse.bar.kg / zelezo.vaha) + 2;
  inventar.pridaj(p.hrac_id, 'zelezo', kolko);
  assert.match(doSkladu(p.hrac_id, vBatohu(p.hrac_id, 'zelezo'), kolko).chyba, /nezmestí/);
  assert.ok(doSkladu(p.hrac_id, vBatohu(p.hrac_id, 'zelezo'), 1).ok);

  // Nájom vypršal → zamknuté (veci nevidno), po zaplatení znova dostupné.
  db.prepare("UPDATE skryse SET plati_do = ? WHERE hrac_id = ?").run(cas.teraz() - 1000, p.hrac_id);
  assert.ok(skryse.zamknute(p.hrac_id, 'mustek'));
  assert.equal(inventar.pocet(p.hrac_id, 'zelezo', 'sklad'), 0);
  assert.ok(skryse.prenajmi(nacitaj(p.hrac_id), 'bar').ok);
  assert.equal(inventar.pocet(p.hrac_id, 'zelezo', 'sklad'), 1);

  // Dlho nezaplatené → pri návšteve zhabanie.
  db.prepare("UPDATE skryse SET plati_do = ? WHERE hrac_id = ?").run(cas.teraz() - cas.svetMinut(1440 * (data.skryse.najom.zhabanie + 1)), p.hrac_id);
  const spr = skryse.navsteva(p.hrac_id);
  assert.match(spr.join(' '), /zhabala/);
  assert.ok(!db.prepare("SELECT 1 FROM predmety WHERE hrac_id = ? AND miesto = 'sklad' AND stanica = 'mustek'").get(p.hrac_id));
  assert.ok(!db.prepare('SELECT 1 FROM skryse WHERE hrac_id = ?').get(p.hrac_id));
});

test('skrýše: skrinka v umyvárňach len so stavbou, veľkosť podľa úrovne; jednorazová kúpa; ceny nastavuje stanica', () => {
  const p = novaPostava();
  presunNa(p.hrac_id, 'mustek');
  naboje(p.hrac_id, 500);
  db.prepare("DELETE FROM sprava_stavby WHERE stanica = 'mustek' AND stavba = 'umyvarne'").run();
  assert.match(skryse.prenajmi(nacitaj(p.hrac_id), 'umyvaren').chyba, /nemá umyvárne/);
  db.prepare("INSERT INTO sprava_stavby (stanica, stavba, uroven) VALUES ('mustek', 'umyvarne', 2)").run();
  const U = data.sprava.stavbyPodlaId.umyvarne.urovne;
  assert.equal(skryse.skrinkyKg('mustek'), U[0].efekty.skrinkyKg + U[1].efekty.skrinkyKg);
  assert.ok(skryse.prenajmi(nacitaj(p.hrac_id), 'umyvaren').ok);   // predvolene jednorazovo
  assert.equal(db.prepare("SELECT plati_do FROM skryse WHERE hrac_id = ? AND typ = 'umyvaren'").get(p.hrac_id).plati_do, null);
  assert.match(skryse.prenajmi(nacitaj(p.hrac_id), 'umyvaren').chyba, /natrvalo/);
  assert.equal(skryse.kapacita(p.hrac_id, 'mustek').kg, skryse.skrinkyKg('mustek'));
  // Bežný hráč ceny meniť nesmie; nastavená ponuka platí.
  assert.ok(skryse.nastav(nacitaj(p.hrac_id), 'bar', 'jednorazovo', 99).chyba);
  db.prepare("INSERT OR REPLACE INTO skryse_ponuky (stanica, typ, platba, cena) VALUES ('mustek', 'bar', 'jednorazovo', 99)").run();
  assert.deepEqual(skryse.ponuka('mustek', 'bar'), { platba: 'jednorazovo', cena: 99 });
  db.prepare("DELETE FROM skryse_ponuky WHERE stanica = 'mustek'").run();
});

test('skrýše: nocľah v bare lieči za poplatok, potom cooldown', () => {
  const p = novaPostava();
  naboje(p.hrac_id, 100);
  db.prepare('UPDATE postavy SET zivoty = 5, krvacanie = 1 WHERE hrac_id = ?').run(p.hrac_id);
  const r = skryse.nocleh(nacitaj(p.hrac_id));
  assert.ok(r.ok, r.chyba);
  assert.ok(nacitaj(p.hrac_id).zivoty > 5);
  assert.equal(nacitaj(p.hrac_id).krvacanie, 0);
  assert.equal(nacitaj(p.hrac_id).naboje, 100 - skryse.ponuka('andel', 'nocleh').cena);
  assert.match(skryse.nocleh(nacitaj(p.hrac_id)).chyba, /unavený/);
});

test('skrýše: na prázdnej stanici vlastná bedňa (stavba, vylepšenie, vykradnutie)', () => {
  const p = novaPostava();
  const prazdna = 'nemocnice_motol';
  assert.ok(!skryse.obyvana(prazdna));
  presunNa(p.hrac_id, prazdna);
  assert.match(skryse.prenajmi(nacitaj(p.hrac_id), 'bar').chyba, /prázdnej/);
  assert.match(skryse.bedna(nacitaj(p.hrac_id)).chyba, /chýba/);
  for (const u of data.skryse.bedna.urovne) for (const [id, n] of Object.entries(u.cena.suroviny)) inventar.pridaj(p.hrac_id, id, n);
  naboje(p.hrac_id, 100);
  assert.ok(skryse.bedna(nacitaj(p.hrac_id)).ok);
  assert.equal(skryse.kapacita(p.hrac_id, prazdna).kg, data.skryse.bedna.urovne[0].kg);
  assert.ok(skryse.bedna(nacitaj(p.hrac_id)).ok, 'vylepšenie');
  assert.equal(skryse.kapacita(p.hrac_id, prazdna).kg, data.skryse.bedna.urovne[1].kg);
  assert.ok(skryse.bedna(nacitaj(p.hrac_id)).chyba, 'viac úrovní nie je');
  // Na obývanej stanici bedňu postaviť nejde.
  presunNa(p.hrac_id, 'mustek');
  assert.match(skryse.bedna(nacitaj(p.hrac_id)).chyba, /obývanej/);
  presunNa(p.hrac_id, prazdna);
  // Vykradnutie: istá šanca, dlho bez návštevy.
  inventar.pridaj(p.hrac_id, 'drevo', 10);
  assert.ok(doSkladu(p.hrac_id, vBatohu(p.hrac_id, 'drevo'), 10).ok);
  const L = data.skryse.lupez, staraSanca = L.sancaZaDen, staraOchrana = data.skryse.bedna.urovne[1].ochrana;
  L.sancaZaDen = 1; data.skryse.bedna.urovne[1].ochrana = 0;
  db.prepare('UPDATE skryse SET navsteva = ? WHERE hrac_id = ?').run(cas.teraz() - cas.svetMinut(1440 * 3), p.hrac_id);
  try {
    assert.match(skryse.navsteva(p.hrac_id).join(' '), /vykradol/);
    assert.equal(inventar.pocet(p.hrac_id, 'drevo', 'sklad'), 10 - Math.floor(10 * L.podiel));
  } finally { L.sancaZaDen = staraSanca; data.skryse.bedna.urovne[1].ochrana = staraOchrana; }
});

test('skrýše: obchod – čo neunesieš, ide do skrýše; bez skrýše sa nekúpi', () => {
  const p = novaPostava();
  presunNa(p.hrac_id, 'mustek');
  naboje(p.hrac_id, 100000);
  const obchod = require('../server/logika/obchod');
  const tovar = obchod.prehlad(nacitaj(p.hrac_id)).ponuka?.find?.(x => inventar.def(x.id)?.vaha >= 1) || null;
  if (!tovar) return;   // obchodník nemá nič ťažké
  const r = obchod.kup(nacitaj(p.hrac_id), tovar.id, 99);
  if (r.ok) assert.fail('99 ks ťažkého tovaru by sa nemalo dať kúpiť bez skrýše');
  else assert.match(r.chyba, /skrýšu|nábojov|nemá/);
});
