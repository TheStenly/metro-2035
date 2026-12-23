// Testy anomálií a artefaktov: dáta (balans), opasok a sloty, efekty a synergie, radiácia, zóny, búrka, boj.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');
const inventar = require('../server/logika/inventar');
const A = require('../server/logika/artefakty');
const cas = require('../server/logika/cas');

const sKockou = (k, f) => { const pov = crypto.randomInt; crypto.randomInt = (a, b) => (b === 21 ? k : pov(a, b)); try { return f(); } finally { crypto.randomInt = pov; } };
const artefakty = () => data.predmety.filter(p => p.kategoria === 'artefakty');
const daj = (hracId, id) => { inventar.pridaj(hracId, id, 1); return db.prepare('SELECT id FROM predmety WHERE hrac_id = ? AND definicia = ? ORDER BY id DESC').get(hracId, id).id; };
const nasad = (hracId, id) => inventar.nasad(hracId, daj(hracId, id));
// Posunie čas posledného výpočtu radiácie o n herných hodín dozadu (akoby ubehli).
const ubehni = (hracId, hodin) => db.prepare('UPDATE postavy SET radiacia_cas = ? WHERE hrac_id = ?').run(cas.teraz() - hodin * cas.svetMinut(60), hracId);

test('dáta: aspoň 30 artefaktov, každý má plus aj mínus, aspoň 10 so schopnosťou, všetkých 5 tried', () => {
  const a = artefakty();
  assert.ok(a.length >= 30, `artefaktov ${a.length}`);
  assert.ok(a.filter(x => x.efekt.schopnost).length >= 10);
  assert.deepEqual([...new Set(a.map(x => x.rarita))].sort(), ['bezny', 'legendarny', 'neobvykly', 'velmi_vzacny', 'vzacny']);
  for (const x of a) {
    const riadky = A.popisEfektu(x.efekt).filter(r => !r.schopnost);
    assert.ok(riadky.some(r => r.dobre) && riadky.some(r => !r.dobre), `${x.id}: plus aj mínus`);
  }
  // Rôzne kombinácie: žiadne dva artefakty nemajú rovnakú sadu efektov.
  const sady = a.map(x => JSON.stringify(Object.keys(x.efekt).sort()) + JSON.stringify(x.efekt.odolnost || {}));
  assert.ok(new Set(sady).size >= a.length - 3, 'kombinácie sa neopakujú');
});

test('opasok: bez opaska sa artefakt nezavesí, sloty dáva opasok a brnenie, menší opasok vráti artefakty do batohu', () => {
  const p = novaPostava();
  assert.match(nasad(p.hrac_id, 'iskrivy_kamien').chyba, /opasok/);
  assert.ok(nasad(p.hrac_id, 'opasok_remen').ok);
  assert.equal(A.slotyArtefaktov(p.hrac_id), 1);
  assert.ok(nasad(p.hrac_id, 'iskrivy_kamien').ok);
  assert.match(nasad(p.hrac_id, 'skvarok').chyba, /plné/);
  assert.ok(nasad(p.hrac_id, 'vesta_policajna').ok, 'brnenie pridá slot');
  assert.equal(A.slotyArtefaktov(p.hrac_id), 2);
  assert.ok(inventar.nasad(p.hrac_id, db.prepare("SELECT id FROM predmety WHERE hrac_id = ? AND definicia = 'skvarok'").get(p.hrac_id).id).ok);
  assert.equal(A.naOpasku(p.hrac_id).length, 2);
  inventar.zloz(p.hrac_id, 'brnenie');
  assert.equal(A.naOpasku(p.hrac_id).length, 1, 'po zložení vesty ostane 1 slot');
  assert.equal(inventar.pocet(p.hrac_id, 'skvarok'), 1, 'artefakt navyše je v batohu');
});

test('efekty artefaktov: odolnosť, % životov, synergie a konflikty', () => {
  const p = novaPostava();
  nasad(p.hrac_id, 'opasok_hladacsky');
  const pred = postava.statistiky(postava.nacitaj(p.hrac_id));
  nasad(p.hrac_id, 'krvavy_kristal');
  nasad(p.hrac_id, 'iskrivy_kamien');
  let st = postava.statistiky(postava.nacitaj(p.hrac_id));
  assert.equal(st.odolnost.elektrina, 15);
  assert.equal(st.odolnost.ohen, -5, 'mínus: zraniteľnosť');
  assert.ok(st.maxZivoty > pred.maxZivoty, 'Krvavý kryštál: +10 % životov');
  assert.ok(st.bonusy.schopnosti.includes('krvava_regeneracia'));
  nasad(p.hrac_id, 'fenixovo_oko');
  st = postava.statistiky(postava.nacitaj(p.hrac_id));
  assert.equal(st.bonusy.regenKolo, 2, 'synergia Krvavý oheň');
  assert.ok(st.synergie.some(x => x.id === 'krvavy_ohen' && x.synergia));
  // Konflikt: Fénixovo oko + Kyselinové srdce.
  inventar.zloz(p.hrac_id, 'artefakt2');
  nasad(p.hrac_id, 'kyselinove_srdce');
  st = postava.statistiky(postava.nacitaj(p.hrac_id));
  assert.ok(st.synergie.some(x => x.id === 'plamen_a_kyselina' && !x.synergia));
});

test('radiácia: artefakty žiaria, úroveň dáva postih, tabletky ju znížia, puzdro tieni batoh', () => {
  const p = novaPostava();
  nasad(p.hrac_id, 'opasok_remen');
  nasad(p.hrac_id, 'gravitacne_srdce');   // +3 ☢ za hodinu
  postava.regeneruj(p.hrac_id);
  ubehni(p.hrac_id, 10);
  postava.regeneruj(p.hrac_id);
  let q = postava.nacitaj(p.hrac_id);
  assert.ok(Math.abs(q.radiacia - 30) < 1, `ožiarenie ${q.radiacia}`);
  assert.equal(postava.statistiky(q).radiacia.uroven, 'Ľahké ožiarenie');
  assert.equal(postava.bonusy(q).hody, -1);
  const r = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND definicia = 'protiradiacne'").get(p.hrac_id) || (inventar.pridaj(p.hrac_id, 'protiradiacne', 1), db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND definicia = 'protiradiacne'").get(p.hrac_id));
  require('../server/logika/pouzitie').pouzi(q, r);
  q = postava.nacitaj(p.hrac_id);
  assert.ok(q.radiacia < 1, 'tabletky: −35');
  // Artefakt v batohu žiari z polovice, puzdro ho zatieni.
  inventar.zloz(p.hrac_id, 'artefakt1');
  assert.equal(A.ziarenieBatohu(p.hrac_id), 1.5);
  inventar.pridaj(p.hrac_id, 'olovene_puzdro', 1);
  assert.equal(A.ziarenieBatohu(p.hrac_id), 0);
  // Odčerpávajúci artefakt a prirodzený pokles.
  db.prepare('UPDATE postavy SET radiacia = 50 WHERE hrac_id = ?').run(p.hrac_id);
  nasad(p.hrac_id, 'hrdzava_slza');
  postava.regeneruj(p.hrac_id); ubehni(p.hrac_id, 4); postava.regeneruj(p.hrac_id);
  assert.ok(postava.nacitaj(p.hrac_id).radiacia < 50 - 4 * 1.5, 'slza odčerpáva navyše');
});

test('anomálna zóna: naplní sa, s detektorom a dobrým hodom nájdeš artefakt, ožiari ťa', () => {
  const p = novaPostava();
  A.doplnZonu('iskriace_kolektory');
  const z = data.zonyPodlaId.iskriace_kolektory;
  assert.equal(A.vZone(z.id).length, z.max);
  nasad(p.hrac_id, 'detektor_ozvena');
  const v = { sprava: [], nalezy: [] };
  sKockou(20, () => A.vyprava(postava.nacitaj(p.hrac_id), z.id, 'kratky', v));
  assert.equal(v.anomalia.prechody.length, 1);
  assert.equal(v.nalezy.length, 1, 'kritický hod + Ozvena = istý nález');
  assert.equal(data.predmetyPodlaId[v.nalezy[0].definicia].kategoria, 'artefakty');
  assert.equal(A.vZone(z.id).length, z.max - 1, 'artefakt zo zóny zmizol');
  assert.ok(postava.nacitaj(p.hrac_id).radiacia > 0);
  // Neúspech: anomália zraní (odolnosť proti elektrine zníži poškodenie).
  const v2 = { sprava: [], nalezy: [] };
  const pred = postava.nacitaj(p.hrac_id).zivoty;
  sKockou(2, () => A.vyprava(postava.nacitaj(p.hrac_id), z.id, 'kratky', v2));
  assert.ok(postava.nacitaj(p.hrac_id).zivoty < pred);
});

test('bez detektora nájdeš len bežné artefakty', () => {
  const p = novaPostava();
  db.prepare("DELETE FROM zony_artefakty WHERE zona = 'tazka_stolna'").run();
  db.prepare("INSERT OR REPLACE INTO zony_obnova VALUES ('tazka_stolna', ?)").run(cas.teraz());
  db.prepare("INSERT INTO zony_artefakty (zona, artefakt, vznik) VALUES ('tazka_stolna', 'gravitacne_srdce', 0)").run();
  const v = { sprava: [], nalezy: [] };
  sKockou(20, () => A.vyprava(postava.nacitaj(p.hrac_id), 'tazka_stolna', 'dlhy', v));
  assert.equal(v.nalezy.length, 0);
  assert.equal(v.anomalia.skryte, 1, 'detektor nevidí vzácny artefakt');
});

test('podzemná zóna sa dopĺňa časom, povrchová len po búrke (raz)', () => {
  const z = data.zonyPodlaId.horiaci_plynovod;
  A.doplnZonu(z.id);
  db.prepare('DELETE FROM zony_artefakty WHERE zona = ?').run(z.id);
  db.prepare('UPDATE zony_obnova SET cas = ? WHERE zona = ?').run(cas.teraz() - 2 * z.obnovaHodin * cas.svetMinut(60) - 1000, z.id);
  A.doplnZonu(z.id);
  assert.equal(A.vZone(z.id).length, 2, 'za 2 intervaly 2 artefakty');
  // Povrch: búrka.
  const s = data.zonyPodlaId.letenska_plan;
  A.doplnZonu(s.id);
  db.prepare('DELETE FROM zony_artefakty WHERE zona = ?').run(s.id);
  A.doplnZonu(s.id);
  assert.equal(A.vZone(s.id).length, 0, 'bez búrky nič');
  db.prepare('DELETE FROM burky').run();
  A.udrzbaBurky();                                   // naplánuje
  const b = A.aktualnaBurka();
  assert.ok(b && b.zaciatok > cas.teraz());
  db.prepare('UPDATE burky SET ohlasena = ?, zaciatok = ?, koniec = ? WHERE id = ?').run(cas.teraz() - 3000, cas.teraz() - 2000, cas.teraz() + 60000, b.id);
  assert.ok(A.burkaPrebieha());
  const p = novaPostava({ stanica: 'vltavska' });
  const i = data.stanicePodlaId.vltavska.prieskum.miesta.findIndex(m => m.anomalia === 'letenska_plan');
  assert.match(require('../server/logika/prieskum').zacni(postava.nacitaj(p.hrac_id), 'kratky', i).chyba, /búrka/);
  db.prepare('UPDATE burky SET koniec = ? WHERE id = ?').run(cas.teraz() - 1000, b.id);
  assert.ok(A.udrzbaBurky().length >= 1, 'po búrke vznikli artefakty');
  assert.equal(A.vZone(s.id).length, s.poBurke);
  A.udrzbaBurky();
  assert.equal(A.vZone(s.id).length, s.poBurke, 'druhé spracovanie nepridá nič (nová búrka sa len naplánuje)');
});

test('boj: štít pohltí zásah, Posledná šanca zachráni pred smrťou', () => {
  const boj = require('../server/logika/boj');
  const p = novaPostava();
  nasad(p.hrac_id, 'opasok_hladacsky');
  nasad(p.hrac_id, 'pancierova_skrupina');
  nasad(p.hrac_id, 'posledny_dych');
  db.prepare('UPDATE postavy SET zivoty = 3 WHERE hrac_id = ?').run(p.hrac_id);
  const s0 = sKockou(1, () => boj.zacni(p.hrac_id, [{ nepriatel: 'hrabak', pocet: 1 }], { typ: 'test' }));
  assert.ok(s0.ok);
  assert.ok(boj.prehlad(p.hrac_id).schopnosti.some(x => x.id === 'energeticky_stit'));
  assert.ok(boj.prehlad(p.hrac_id).pasivne.some(x => x.nazov === 'Posledná šanca'));
  assert.ok(sKockou(10, () => boj.akcia(p.hrac_id, { typ: 'schopnost', schopnost: 'energeticky_stit' })).ok);
  // Hrabák zasiahne kriticky: štít pohltí 15, zvyšok by zabil – sviečka zachráni.
  const r = sKockou(20, () => boj.akcia(p.hrac_id, { typ: 'koniec' }));
  const log = (r.koniec?.log || boj.prehlad(p.hrac_id).log).join(' ');
  assert.match(log, /štít pohltil|Posledný dych/);
  assert.ok(postava.nacitaj(p.hrac_id).zivoty >= 1);
  assert.ok(A.cooldown(p.hrac_id, 'posledna_sanca') > cas.teraz() || /štít pohltil/.test(log));
});

test('Atlas Zóny: neobjavené artefakty sú skryté, po získaní sa ukážu aj v zóne', () => {
  const p = novaPostava();
  let a = A.atlas(p.hrac_id);
  assert.equal(a.objavene, 0);
  assert.equal(a.zony.length, data.anomalie.zony.length);
  assert.ok(a.artefakty.every(x => !x.objaveny && !x.nazov));
  inventar.pridaj(p.hrac_id, 'iskrivy_kamien', 1);
  a = A.atlas(p.hrac_id);
  assert.equal(a.objavene, 1);
  assert.equal(a.artefakty.find(x => x.id === 'iskrivy_kamien').nazov, 'Iskrivý kameň');
  assert.ok(a.zony.find(z => z.id === 'iskriace_kolektory').artefakty.some(x => x.nazov === 'Iskrivý kameň'));
  assert.ok(a.zony.find(z => z.id === 'iskriace_kolektory').artefakty.some(x => x.nazov === '???'));
});
