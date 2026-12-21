// Testy staníc: všetky stanice liniek A, B, C sú v hre, spojenia idú po linkách, opustené stanice sa dajú
// preskúmať a po splnení podmienok obsadiť (pripoja sa k ríši hráča).
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const sprava = require('../server/logika/sprava');
const obsadenie = require('../server/logika/obsadenie');
const rise = require('../server/logika/rise');
const prieskum = require('../server/logika/prieskum');
const cesta = require('../server/logika/cesta');
const obchod = require('../server/logika/obchod');
const cas = require('../server/logika/cas');

test('všetky stanice: A 17, B 24, C 20, prestupy Můstek, Muzeum, Florenc; spojenia len medzi susedmi', () => {
  const L = Object.fromEntries(data.linky.map(l => [l.id, l.stanice]));
  assert.equal(L.A.length, 17); assert.equal(L.B.length, 24); assert.equal(L.C.length, 20);
  assert.equal(data.stanice.length, 58);
  for (const [s, linky] of [['mustek', 'A/B'], ['muzeum', 'A/C']]) assert.equal(data.stanicePodlaId[s].linka, linky);
  assert.equal(data.spojenia.length, 16 + 23 + 19);
  assert.ok(data.spojenia.some(x => x.z === 'vysehrad' && x.do === 'prazskeho_povstani' && x.dc === 13), 'úprava úseku platí');
  for (const s of data.stanice) assert.ok(data.spojenia.some(x => x.z === s.id || x.do === s.id), `${s.id} má spojenie`);
});

test('opustená stanica: dá sa prísť, preskúmať, nie je tu obchod ani správa', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'smichovske_nadrazi' WHERE hrac_id = ?").run(p.hrac_id);
  const q = postava.nacitaj(p.hrac_id);
  assert.equal(obchod.prehlad(q), null);
  assert.ok(prieskum.zacni(q, 'kratky').ok, 'prieskum podľa šablóny');
  const v = sprava.prehlad(q, 'smichovske_nadrazi');
  assert.ok(v.divoka);
  assert.ok(v.podmienky.some(x => !x.splnene));
  assert.equal(sprava.konfig('smichovske_nadrazi'), undefined);
});

test('obsadenie: podmienky, platba z hlavnej stanice, osadníci, pripojenie k ríši', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'karlovo_namesti', obcan = 'andel', naboje = 500 WHERE hrac_id = ?").run(p.hrac_id);
  sprava.aktualizuj('andel');
  assert.match(obsadenie.obsad(postava.nacitaj(p.hrac_id)).chyba, /Vedieš/);
  db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run('andel', sprava.ktoHrac(p.hrac_id), cas.teraz());
  db.prepare("UPDATE sprava_funkcie SET kto = ? WHERE stanica = 'andel' AND funkcia = 'vodca'").run(sprava.ktoHrac(p.hrac_id));
  assert.match(obsadenie.obsad(postava.nacitaj(p.hrac_id)).chyba, /prieskumy/);
  const t = cas.teraz();
  for (let i = 0; i < 3; i++) db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'prieskum', 'karlovo_namesti', '{}', ?, ?, 'hotova')").run(p.hrac_id, t, t);
  db.prepare("UPDATE sprava_stanice SET rozpocet = 1000, obyvatelia = 400 WHERE stanica = 'andel'").run();
  const r = obsadenie.obsad(postava.nacitaj(p.hrac_id));
  assert.ok(r.ok, r.chyba);
  assert.equal(sprava.nacitajRiadok('andel').rozpocet, 1000 - 150);
  assert.equal(sprava.nacitajRiadok('andel').obyvatelia, 400 - 40);
  assert.equal(sprava.nacitajRiadok('karlovo_namesti').obyvatelia, 40);
  assert.equal(rise.hlavnaPre('karlovo_namesti'), 'andel');
  assert.equal(sprava.vodcaStanice('karlovo_namesti'), sprava.ktoHrac(p.hrac_id));
  assert.ok(sprava.prehlad(postava.nacitaj(p.hrac_id), 'karlovo_namesti').zakony, 'obsadená stanica má plnú správu');
  assert.match(obsadenie.obsad(postava.nacitaj(p.hrac_id)).chyba, /obsadená/);
  // Obsadená stanica sa prepočítava ako ostatné.
  db.prepare("UPDATE sprava_stanice SET cas = cas - ? WHERE stanica = 'karlovo_namesti'").run(cas.minut(600));
  assert.ok(sprava.aktualizuj('karlovo_namesti'));
});

test('cesta po linke cez opustené stanice', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  const r = cesta.zacni(postava.nacitaj(p.hrac_id), 'smichovske_nadrazi');
  assert.ok(r.ok, r.chyba);
});
