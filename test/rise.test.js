// Testy ríše: pripojenie dohodou (NPC odpovie podľa ochoty), prevzatie bez boja, politický zisk prevratom,
// útok ohlásený vopred, správcovia (poctivosť, krádež, kontrola, odtrhnutie), bremeno veľkosti, jeden vodca.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');
const sprava = require('../server/logika/sprava');
const rise = require('../server/logika/rise');
const moc = require('../server/logika/moc');
const rekruti = require('../server/logika/rekruti');
const cas = require('../server/logika/cas');

const HODINA = cas.svetMinut(60);   // herná hodina (denné odvody bežia v hernom čase)
function kocky(k20 = []) {
  const povodne = crypto.randomInt;
  crypto.randomInt = (a, b) => (a === 1 && b === 21 ? (k20.length ? k20.shift() : 10) : a);
  return () => { crypto.randomInt = povodne; };
}
// Hráč, ktorý vedie stanicu (občan, v rade, vodca).
function vodcaStanice(stanica) {
  const p = novaPostava();
  db.prepare('UPDATE postavy SET stanica = ?, obcan = ?, naboje = 5000 WHERE hrac_id = ?').run(stanica, stanica, p.hrac_id);
  sprava.aktualizuj(stanica);
  db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, sprava.ktoHrac(p.hrac_id), cas.teraz());
  db.prepare("UPDATE sprava_funkcie SET kto = ? WHERE stanica = ? AND funkcia = 'vodca'").run(sprava.ktoHrac(p.hrac_id), stanica);
  return postava.nacitaj(p.hrac_id);
}
const nastav = (stanica, h) => { const st = sprava.nacitajRiadok(stanica); Object.assign(st.hodnoty, h); sprava.uloz(st); };
const znovu = p => postava.nacitaj(p.hrac_id);

test('pripojenie dohodou: NPC stanica súhlasí len pri dostatočnej ochote; bremeno veľkosti', () => {
  const p = vodcaStanice('andel');
  sprava.aktualizuj('kacerov');
  nastav('kacerov', { spokojnost: 70 });
  db.prepare("UPDATE sprava_vztahy SET hodnota = 0 WHERE (a, b) IN (VALUES ('andel', 'kacerov'))").run();
  const r1 = rise.ponukniPripojenie(p, 'kacerov');
  assert.match(r1.sprava, /odmietol/);
  db.prepare("UPDATE sprava_vztahy SET hodnota = 80 WHERE a = 'andel' AND b = 'kacerov'").run();
  const r2 = rise.ponukniPripojenie(p, 'kacerov');
  assert.match(r2.sprava, /pripojila/);
  assert.equal(rise.hlavnaPre('kacerov'), 'andel');
  assert.ok(sprava.vodcaStanice('kacerov').startsWith('npc:'), 'správca je NPC z rady');
  // Vodca ríše má na členskej stanici práva vodcu, ríša je jedna.
  assert.ok(sprava.smie(znovu(p), 'kacerov', 'stavba'));
  // Bremeno veľkosti: cieľ dôvery hlavnej stanice klesne.
  const v = sprava.prehlad(znovu(p), 'andel');
  assert.ok(v.hodnoty.find(h => h.id === 'dovera').dovody.some(d => /Ríša/.test(d.odkial)));
  assert.match(rise.ponukniPripojenie(p, 'kacerov').chyba, /už patrí/);
});

test('správca: odvod ide do hlavnej stanice, nepoctivý kradne, kontrola to odhalí, nelojálny odtrhne nespokojnú stanicu', () => {
  const p = postava.nacitaj(db.prepare("SELECT kto FROM sprava_funkcie WHERE stanica = 'andel' AND funkcia = 'vodca'").get().kto.slice(5));
  db.prepare("UPDATE rise_stanice SET poctivost = 10, odvod = 20 WHERE stanica = 'kacerov'").run();
  db.prepare("UPDATE sprava_stanice SET rozpocet = 1000 WHERE stanica = 'kacerov'").run();
  const pred = sprava.nacitajRiadok('andel').rozpocet;
  const st = sprava.nacitajRiadok('kacerov');
  rise.denne(st, cas.teraz() + 24 * HODINA);
  sprava.uloz(st);
  const c = rise.clenstvo('kacerov');
  assert.ok(c.ukradnute > 0, 'nepoctivý správca kradne');
  assert.equal(sprava.nacitajRiadok('andel').rozpocet, pred + 200 - c.ukradnute);
  rise.denne(st, cas.teraz() + 24 * HODINA);
  assert.equal(rise.clenstvo('kacerov').ukradnute, c.ukradnute, 'v ten istý deň sa nespracuje dvakrát');
  const k = rise.kontrola(p, 'kacerov');
  assert.match(k.sprava, /nechal/);
  // Odtrhnutie: nízka lojalita + nespokojná stanica.
  db.prepare("UPDATE rise_stanice SET lojalita = 5 WHERE stanica = 'kacerov'").run();
  const st2 = sprava.nacitajRiadok('kacerov'); st2.hodnoty.spokojnost = 20;
  rise.denne(st2, cas.teraz() + 48 * HODINA);
  assert.equal(rise.hlavnaPre('kacerov'), null);
  assert.ok(db.prepare("SELECT 1 FROM sprava_historia WHERE stanica = 'andel' AND text LIKE '%odtrhla%'").get());
});

test('prevzatie bez boja: stanica v zlej morálke prijme ochranu, hráč vodca je zosadený', () => {
  const p = vodcaStanice('hlavni_nadrazi');
  const q = vodcaStanice('kacerov');
  nastav('hlavni_nadrazi', { bezpecnost: 80 });
  nastav('kacerov', { dovera: 60, bezpecnost: 20 });
  assert.match(rise.prevezmi(p, 'kacerov').chyba, /núdzi/);
  nastav('kacerov', { dovera: 10 });
  assert.ok(rise.prevezmi(znovu(p), 'kacerov').ok);
  assert.equal(rise.hlavnaPre('kacerov'), 'hlavni_nadrazi');
  assert.notEqual(sprava.vodcaStanice('kacerov'), sprava.ktoHrac(q.hrac_id));
  // Vodca ríše menuje správcu: hráča – občana stanice.
  assert.ok(rise.menujSpravcu(znovu(p), 'kacerov', sprava.ktoHrac(q.hrac_id)).ok);
  assert.equal(sprava.vodcaStanice('kacerov'), sprava.ktoHrac(q.hrac_id));
  // Hráč správca sa môže odtrhnúť (zrada).
  assert.ok(rise.odtrhniSa(znovu(q)).ok);
  assert.equal(rise.hlavnaPre('kacerov'), null);
});

test('útok: ohlásenie vopred, pakt bráni útoku, obrana sa dá pripraviť, víťaz pripojí stanicu', () => {
  const p = postava.nacitaj(db.prepare("SELECT kto FROM sprava_funkcie WHERE stanica = 'hlavni_nadrazi' AND funkcia = 'vodca'").get().kto.slice(5));
  db.prepare("UPDATE sprava_stanice SET rozpocet = 1000 WHERE stanica = 'hlavni_nadrazi'").run();
  db.prepare("INSERT INTO sprava_dohody (od, pre, typ, stav, cas) VALUES ('hlavni_nadrazi', 'florenc', 'neutocenie', 'plati', ?)").run(cas.teraz());
  assert.match(rise.ohlasUtok(p, 'florenc').chyba, /neútočení/);
  db.prepare("UPDATE sprava_dohody SET stav = 'zrusena' WHERE typ = 'neutocenie' AND od = 'hlavni_nadrazi'").run();
  assert.ok(rise.ohlasUtok(p, 'florenc').ok);
  assert.match(rise.ohlasUtok(p, 'florenc').chyba, /už útočíš/);
  const u = db.prepare("SELECT * FROM rise_utoky WHERE ciel = 'florenc'").get();
  rise.spracujUtoky();
  assert.equal(db.prepare('SELECT stav FROM rise_utoky WHERE id = ?').get(u.id).stav, 'ohlaseny', 'pred lehotou sa nebojuje');
  db.prepare('UPDATE rise_utoky SET kedy = ? WHERE id = ?').run(cas.teraz() - 1, u.id);
  const spat = kocky([20, 1]);
  db.prepare("UPDATE sprava_stanice SET obyvatelia = 3000 WHERE stanica = 'hlavni_nadrazi'").run();
  nastav('hlavni_nadrazi', { militarizacia: 90 });
  try { rise.spracujUtoky(); } finally { spat(); }
  assert.equal(db.prepare('SELECT stav FROM rise_utoky WHERE id = ?').get(u.id).stav, 'vyhra');
  assert.equal(rise.hlavnaPre('florenc'), 'hlavni_nadrazi');
  assert.ok(sprava.vztah('hlavni_nadrazi', 'florenc') < 0);
});

test('politicky: vodca ríše uspeje s prevratom na cudzej stanici – stanica sa pripojí so správcom, vodca zostáva jeden', () => {
  const p = vodcaStanice('kacerov');
  db.prepare("UPDATE postavy SET stanica = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  rekruti.vygeneruj('andel', 3);
  for (let i = 0; i < 2; i++) assert.ok(rekruti.najmi(znovu(p), rekruti.ponukaStanice('andel')[0].id).ok);
  db.prepare(`UPDATE rekruti SET skilly = '{"boj_zblizka":10,"prezitie":5}' WHERE hrac_id = ?`).run(p.hrac_id);
  const spat = kocky([20, 1]);
  let r;
  try { r = moc.prevrat(znovu(p)); } finally { spat(); }
  assert.match(r.sprava, /podaril/);
  assert.equal(rise.hlavnaPre('andel'), 'kacerov', 'Anděl patrí do ríše Kačerova');
  assert.notEqual(sprava.vodcaStanice('andel'), sprava.ktoHrac(p.hrac_id), 'Anděl vedie správca, nie druhý vodca');
  assert.equal(znovu(p).obcan, 'kacerov', 'občianstvo zostáva v hlavnej stanici');
  assert.ok(sprava.smie(znovu(p), 'andel', 'menovanie'), 'vodca ríše riadi aj Anděl');
});
