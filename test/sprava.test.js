// Testy správy staníc: prepočet času, občianstvo a vplyv, hlasovanie (aj NPC), formy vlády, funkcie,
// stavby, udalosti, diplomacia a účinky zákonov na hráča (obchod, cesty, dane).
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const sprava = require('../server/logika/sprava');
const obchod = require('../server/logika/obchod');
const npc = require('../server/logika/npc');
const cas = require('../server/logika/cas');

const HODINA = cas.minut(60);            // skutočná hodina (lehoty)
const HERNA = cas.svetMinut(60);         // herná hodina (prepočet stanice)
const obcanom = (p, stanica) => { db.prepare('UPDATE postavy SET stanica = ?, obcan = ? WHERE hrac_id = ?').run(stanica, stanica, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const vplyvom = (p, stanica, v) => { db.prepare('INSERT OR REPLACE INTO sprava_vplyv (hrac_id, stanica, hodnota) VALUES (?, ?, ?)').run(p.hrac_id, stanica, v); };
const vRade = (stanica, vplyv = 60) => { const p = obcanom(novaPostava(), stanica); vplyvom(p, stanica, vplyv); assert.ok(sprava.vstupDoRady(p).ok); return postava.nacitaj(p.hrac_id); };
const posunCas = (stanica, hodin) => db.prepare('UPDATE sprava_stanice SET cas = cas - ? WHERE stanica = ?').run(hodin * HERNA, stanica);
const zakon = (stanica, oblast) => sprava.zakonyStanice(stanica)[oblast];
const posledny = stanica => db.prepare('SELECT * FROM sprava_navrhy WHERE stanica = ? ORDER BY id DESC').get(stanica);

test('dáta: každá stanica má vodcu, radu, zákony a prehľad', () => {
  for (const s of data.stanice.filter(x => !x.kostra)) {
    const p = obcanom(novaPostava(), s.id);
    const v = sprava.prehlad(p);
    assert.ok(!v.chyba, v.chyba);
    assert.ok(v.vodca.npc, 'na začiatku vedie NPC');
    assert.ok(v.rada.length >= (s.mala ? 2 : 4), `${s.id}: rada ${v.rada.length}`);
    assert.equal(v.zakony.length, data.sprava.zakony.length - 1);
    for (const z of v.zakony) assert.ok(z.moznosti.every(m => m.plusy.length && m.minusy.length), `${z.id}: každý zákon má plusy aj mínusy`);
  }
});

test('prepočet času: zásoby, hodnoty idú k cieľu, prepočet sa nezopakuje', () => {
  const st0 = sprava.nacitajRiadok('kacerov');
  db.prepare('UPDATE sprava_stanice SET hodnoty = ? WHERE stanica = ?').run(JSON.stringify({ ...st0.hodnoty, sloboda: 10 }), 'kacerov');
  posunCas('kacerov', 30);
  const st = sprava.aktualizuj('kacerov');
  const ciel = sprava.prehlad(obcanom(novaPostava(), 'kacerov')).hodnoty.find(h => h.id === 'sloboda').ciel;
  assert.equal(st.hodnoty.sloboda, Math.min(ciel, 40), `sloboda ide k cieľu ${ciel} o 1 bod za hodinu`);
  assert.notDeepEqual(st.zasoby, st0.zasoby);
  const znova = sprava.aktualizuj('kacerov');
  assert.deepEqual(znova.zasoby, st.zasoby, 'bez uplynutého času sa nič nezmení');
});

test('občianstvo, vplyv s denným stropom a vstup do rady', () => {
  const p = obcanom(novaPostava(), 'andel');
  db.prepare('UPDATE postavy SET naboje = 1000 WHERE hrac_id = ?').run(p.hrac_id);
  assert.match(sprava.vstupDoRady(p).chyba, /vplyv/);
  const r = sprava.daruj(postava.nacitaj(p.hrac_id), 500);
  assert.ok(r.ok);
  const v = sprava.prehlad(postava.nacitaj(p.hrac_id));
  assert.equal(v.ja.vplyv, data.sprava.pravidla.vplyv.maxZaDen, 'denný strop vplyvu');
  assert.ok(v.rozpocet >= 650);
  // Cudzinec vplyv nezíska, občianstvo sa nedá meniť hneď znova.
  const c = novaPostava({ stanica: 'muzeum' });
  db.prepare("UPDATE postavy SET stanica = 'andel', naboje = 100 WHERE hrac_id = ?").run(c.hrac_id);
  assert.match(sprava.daruj(postava.nacitaj(c.hrac_id), 50).sprava, /len na svojej stanici/);
  assert.ok(sprava.zmenObcianstvo(postava.nacitaj(c.hrac_id)).ok);
  db.prepare("UPDATE postavy SET stanica = 'kacerov' WHERE hrac_id = ?").run(c.hrac_id);
  assert.match(sprava.zmenObcianstvo(postava.nacitaj(c.hrac_id)).chyba, /najviac raz/);
});

test('zákon: NPC hlasujú podľa svojich hodnôt, prijatý zákon mení efekty, jeden hlas na voliča', () => {
  const p = vRade('andel');
  const r = sprava.navrhni(p, { typ: 'zakon', oblast: 'armada', zakon: 'povinna_vojenska' });
  assert.ok(r.ok, r.chyba);
  const n = posledny('andel');
  assert.equal(n.stav, 'prijaty', 'Bém a Navrátil za, Šťastná a Doubková proti');
  const hlasy = db.prepare('SELECT * FROM sprava_hlasy WHERE navrh = ?').all(n.id);
  assert.equal(hlasy.find(h => h.volic === 'npc:alena_stastna').hlas, -1);
  assert.ok(hlasy.find(h => h.volic === 'npc:jaroslav_bem').dovod, 'NPC vysvetlí svoj hlas');
  assert.equal(zakon('andel', 'armada'), 'povinna_vojenska');
  assert.match(sprava.prehlad(p).efekty.join(' '), /produkcia zásob/);
  assert.match(sprava.navrhni(p, { typ: 'zakon', oblast: 'armada', zakon: 'povinna_vojenska' }).chyba, /už platí/);
  assert.match(sprava.hlasuj(p, n.id, 1).chyba, /nehlasuje/);
  // Bez miesta v rade sa návrh podať nedá.
  const obcan = obcanom(novaPostava(), 'andel');
  assert.match(sprava.navrhni(obcan, { typ: 'zakon', oblast: 'tresty', zakon: 'prisne' }).chyba, /členovia rady/);
});

test('hlasovanie čaká na hráčov a skončí časom; kvórum a jeden hlas', () => {
  const a = vRade('andel'), b = vRade('andel');
  assert.ok(sprava.navrhni(a, { typ: 'zakon', oblast: 'tresty', zakon: 'prisne' }).ok);
  const n = posledny('andel');
  assert.equal(n.stav, 'hlasuje', 'hráči v rade ešte nehlasovali');
  const c = obcanom(novaPostava(), 'andel');
  assert.match(sprava.hlasuj(c, n.id, 1).chyba, /právo/);
  assert.ok(sprava.hlasuj(b, n.id, -1).ok);
  assert.match(sprava.hlasuj(b, n.id, 1).chyba, /Už si/);
  // Ostatní hráči z rady (z iného testu) nehlasujú -> rozhodne čas.
  db.prepare('UPDATE sprava_navrhy SET koniec = ? WHERE id = ?').run(cas.teraz() - 1, n.id);
  posunCas('andel', 1);
  sprava.aktualizuj('andel');
  assert.notEqual(posledny('andel').stav, 'hlasuje');
});

test('vodca sa nevolí: po smrti nastúpi ten, koho rada najviac podporuje (aj hráč); potom menuje a stavia', () => {
  const p = obcanom(novaPostava(), 'kacerov');
  vplyvom(p, 'kacerov', 60);
  assert.ok(sprava.vstupDoRady(p).ok);
  assert.match(sprava.navrhni(postava.nacitaj(p.hrac_id), { typ: 'vodca', kandidat: sprava.ktoHrac(p.hrac_id) }).chyba, /nevolí/);
  for (const n of ['hynek_bartos', 'eva_machova', 'karel_bures', 'stanislav_koubek']) { npc.stretni(p.hrac_id, n); db.prepare('UPDATE npc_vztahy SET hodnota = 80 WHERE hrac_id = ? AND npc = ?').run(p.hrac_id, n); }
  db.transakcia(() => npc.zabi('dana_vlckova', null, 'test'));
  posunCas('kacerov', 1);
  sprava.aktualizuj('kacerov');
  assert.equal(sprava.vodcaStanice('kacerov'), sprava.ktoHrac(p.hrac_id), 'rada podporila hráča');
  db.prepare("UPDATE npc_stav SET stav = 'zivy' WHERE npc = 'dana_vlckova'").run();
  const ja = postava.nacitaj(p.hrac_id);
  assert.ok(sprava.menuj(ja, 'hospodarstvo', 'npc:hynek_bartos').ok);
  assert.match(sprava.menuj(ja, 'obrana', 'npc:hynek_bartos').chyba, /inú funkciu/);
  // Stavba: bez surovín len s dokúpením, druhá rovnaká naraz nejde.
  db.prepare("UPDATE sprava_stanice SET rozpocet = 2000 WHERE stanica = 'kacerov'").run();
  const predtym = db.prepare("SELECT uroven FROM sprava_stavby WHERE stanica = 'kacerov' AND stavba = 'farmy'").get().uroven;
  assert.match(sprava.stavba(ja, 'farmy').chyba, /suroviny/);
  assert.ok(sprava.stavba(ja, 'farmy', true).ok);
  assert.match(sprava.stavba(ja, 'farmy', true).chyba, /už stavia/);
  db.prepare("UPDATE sprava_stavby SET stavia_do = ? WHERE stanica = 'kacerov' AND stavba = 'farmy'").run(cas.teraz() - 1);
  posunCas('kacerov', 1);
  sprava.aktualizuj('kacerov');
  assert.equal(db.prepare("SELECT uroven FROM sprava_stavby WHERE stanica = 'kacerov' AND stavba = 'farmy'").get().uroven, predtym + 1);
  // Bežný člen rady stavať nesmie.
  const iny = vRade('kacerov');
  assert.match(sprava.stavba(iny, 'skola', true).chyba, /vodca/);
});

test('autokracia: zákon neprejde bez súhlasu vodcu; smrť vodcu', () => {
  const p = vRade('hlavni_nadrazi');
  const r = sprava.navrhni(p, { typ: 'zakon', oblast: 'protest', zakon: 'povolene' });
  assert.ok(r.ok, r.chyba);
  const n = posledny('hlavni_nadrazi');
  const max = db.prepare("SELECT hlas FROM sprava_hlasy WHERE navrh = ? AND volic = 'npc:max_vondracek'").get(n.id).hlas;
  assert.notEqual(max, 1, 'Vondráček slobodu nechce');
  assert.notEqual(n.stav, 'prijaty');
  assert.equal(zakon('hlavni_nadrazi', 'protest'), 'zakazane');
  // Smrť NPC vodcu: vedenie prevezme ďalší z rady a zapíše sa to do histórie.
  db.transakcia(() => npc.zabi('max_vondracek', null, 'test'));
  posunCas('hlavni_nadrazi', 1);
  sprava.aktualizuj('hlavni_nadrazi');
  assert.notEqual(sprava.vodcaStanice('hlavni_nadrazi'), 'npc:max_vondracek');
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'hlavni_nadrazi' AND text LIKE '%prevzal%'").get());
  db.prepare("UPDATE npc_stav SET stav = 'zivy' WHERE npc = 'max_vondracek'").run();
});

test('udalosť: hráč s právomocou rozhodne, inak rozhodne rada po lehote', () => {
  const p = vRade('florenc');
  sprava.spustUdalost('florenc', 'utecenci');
  const u = db.prepare("SELECT * FROM sprava_udalosti WHERE stanica = 'florenc' AND stav = 'otvorena'").get();
  assert.match(sprava.rozhodni(p, u.id, 'prijat').chyba, /vodca/);
  const pred = sprava.nacitajRiadok('florenc').obyvatelia;
  db.prepare('UPDATE sprava_udalosti SET vznik = ? WHERE id = ?').run(cas.teraz() - 13 * HODINA, u.id);
  posunCas('florenc', 1);
  sprava.aktualizuj('florenc');
  const v = db.prepare('SELECT * FROM sprava_udalosti WHERE id = ?').get(u.id);
  assert.equal(v.stav, 'vyriesena');
  assert.equal(v.rozhodol, 'rada');
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'florenc' AND text LIKE '%rada v zastúpení%'").get());
  assert.ok(sprava.nacitajRiadok('florenc').obyvatelia !== pred || v.volba === 'odmietnut');
});

test('účinky na hráča: monopol a daň do pokladnice, embargo, vstupné, daň z koristi, dohoda s NPC stanicou', () => {
  // Hlavné nádražie má štátny monopol: časť ceny ide do pokladnice.
  const p = obcanom(novaPostava(), 'hlavni_nadrazi');
  db.prepare('UPDATE postavy SET naboje = 500 WHERE hrac_id = ?').run(p.hrac_id);
  const id = data.stanicePodlaId.hlavni_nadrazi.obchodnik.ponuka[0];
  const pred = sprava.nacitajRiadok('hlavni_nadrazi').rozpocet;
  assert.ok(obchod.kup(postava.nacitaj(p.hrac_id), id, 1).ok);
  assert.ok(sprava.nacitajRiadok('hlavni_nadrazi').rozpocet > pred, 'daň z obchodu');
  assert.equal(sprava.danZKoristi(p.hrac_id, 'hlavni_nadrazi', 100), 10, 'obranná daň 10 %');
  // Florenc vyberá vstupné od cudzincov.
  assert.equal(sprava.vstupne(p, 'mustek'), 5);
  assert.equal(sprava.vstupne(obcanom(novaPostava(), 'mustek'), 'mustek'), 0);
  // Embargo Anděla na Hlavné nádražie: jeho občania u Anděla nenakúpia.
  const vodca = vRade('andel');
  db.prepare("UPDATE sprava_funkcie SET kto = ? WHERE stanica = 'andel' AND funkcia = 'vodca'").run(sprava.ktoHrac(vodca.hrac_id));
  assert.ok(sprava.navrhniDohodu(postava.nacitaj(vodca.hrac_id), 'hlavni_nadrazi', 'embargo').ok);
  const host = postava.nacitaj(p.hrac_id);
  db.prepare("UPDATE postavy SET stanica = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  assert.match(obchod.kup(postava.nacitaj(p.hrac_id), data.stanicePodlaId.andel.obchodnik.ponuka[0], 1).chyba, /Embargo/);
  assert.ok(host);
  // Obchodná dohoda s NPC vedenou stanicou: prijme podľa vzťahu.
  const r = sprava.navrhniDohodu(postava.nacitaj(vodca.hrac_id), 'mustek', 'volny_pohyb');
  assert.ok(r.ok, r.chyba);
  assert.match(r.sprava, /prijal/);
});

test('stanica žije bez hráčov: NPC vodca investuje a pri nedostatku zásob vznikne udalosť', () => {
  const crypto = require('crypto'), povodne = crypto.randomInt;
  db.prepare("UPDATE sprava_stanice SET rozpocet = 3000, zasoby = ? WHERE stanica = 'florenc'").run(JSON.stringify({ jedlo: 0, voda: 600, energia: 300 }));
  db.prepare("UPDATE sprava_udalosti SET stav = 'vyriesena' WHERE stanica = 'florenc'").run();
  crypto.randomInt = (a, b) => (b === undefined ? 0 : a);   // šanca vždy padne
  try { posunCas('florenc', 25); sprava.aktualizuj('florenc'); } finally { crypto.randomInt = povodne; }
  assert.ok(db.prepare("SELECT 1 FROM sprava_stavby WHERE stanica = 'florenc' AND (stavia_do > 0 OR uroven > 0) AND stavba = 'farmy'").get(), 'pri nedostatku jedla stavia farmy');
  assert.ok(db.prepare("SELECT 1 FROM sprava_udalosti WHERE stanica = 'florenc' AND udalost = 'nedostatok_jedla'").get(), 'vznikla udalosť o hlade');
});

test('vodca odstúpi sám pri dlhodobo nízkej podpore; hráč môže odstúpiť', () => {
  const st = sprava.nacitajRiadok('andel');
  const stary = sprava.vodcaStanice('andel');
  db.prepare("UPDATE sprava_stanice SET hodnoty = ?, zvysok = ? WHERE stanica = 'andel'")
    .run(JSON.stringify({ ...st.hodnoty, dovera: 5, spokojnost: 5 }), JSON.stringify({ ...st.zvysok, nizkaPodpora: data.sprava.pravidla.podpora.hodin - 1 }));
  posunCas('andel', 1);
  sprava.aktualizuj('andel');
  assert.notEqual(sprava.vodcaStanice('andel'), stary);
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'andel' AND text LIKE '%odstúpil pod tlakom%'").get());
  const p = vRade('florenc');
  db.prepare("UPDATE sprava_funkcie SET kto = ? WHERE stanica = 'florenc' AND funkcia = 'vodca'").run(sprava.ktoHrac(p.hrac_id));
  assert.ok(sprava.odstupVodcu(postava.nacitaj(p.hrac_id)).ok);
  assert.notEqual(sprava.vodcaStanice('florenc'), sprava.ktoHrac(p.hrac_id));
});
