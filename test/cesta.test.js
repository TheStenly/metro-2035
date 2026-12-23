// Cestovanie tunelom po bodoch: nález, odbočka, udalosť, stretnutie (prekradnutie aj boj), príchod a stará cesta.
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const cesta = require('../server/logika/cesta');
const boj = require('../server/logika/boj');

const na = (p, stanica) => { db.prepare('UPDATE postavy SET stanica = ?, zivoty = 200 WHERE hrac_id = ?').run(stanica, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const akt = p => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova'").get(p.hrac_id);
const nastavBody = (p, body) => { const a = akt(p), d = JSON.parse(a.data); d.body = body; db.prepare('UPDATE aktivity SET data = ? WHERE id = ?').run(JSON.stringify(d), a.id); };
const kBodu = p => { db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND typ = 'cesta' AND stav = 'prebieha'").run(p.hrac_id); return cesta.dalej(postava.nacitaj(p.hrac_id)); };
const q = p => postava.nacitaj(p.hrac_id);

test('cesta má body podľa dĺžky úseku a mapu so všetkými stanicami', () => {
  const p = na(novaPostava(), 'andel');
  assert.ok(cesta.zacni(p, 'karlovo_namesti').ok);
  const d = JSON.parse(akt(p).data);
  assert.ok(d.body.length >= data.cesta.bodyMin && d.body.length <= data.cesta.bodyMax);
  for (const b of d.body) assert.ok(data.cesta.typy.some(t => t.id === b.typ));
  const h = cesta.prehlad(q(p));
  assert.equal(h.aktivna.pocet, d.body.length);
  assert.ok(h.aktivna.body.every(b => b === null), 'body pred tebou sú skryté');
  assert.equal(Object.keys(h.mapa.stanice).length, new Set(data.linky.flatMap(l => l.stanice)).size);
});

test('nález a odbočka: korisť z nálezu ide do batohu, odbočka sa prechádza na mriežke', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  nastavBody(p, [{ typ: 'nalez', lokalita: 'tunel', text: 'x' }, { typ: 'odbocka', miesto: 0 }]);
  assert.ok(kBodu(p).ok);
  assert.equal(cesta.prehlad(q(p)).aktivna.aktualny.typ, 'nalez');
  assert.ok(cesta.volba(q(p), 'prehladat').ok);
  assert.ok(kBodu(p).ok);
  const seg = JSON.parse(akt(p).data).seg;
  assert.ok(cesta.volba(q(p), 'preskumat').ok);
  assert.equal(akt(p).stav, 'miestnost');
  // Bez stráží (aby test nezávisel od náhody), potom k prvej schránke, otvoriť, späť k vchodu a odísť.
  const a = akt(p), d = JSON.parse(a.data);
  d.miestnost.straz = null;
  db.prepare('UPDATE aktivity SET data = ? WHERE id = ?').run(JSON.stringify(d), a.id);
  const m = d.miestnost, s0 = m.schranky[0];
  assert.ok(s0, 'v miestnosti je aspoň jedna schránka');
  const blizko = Math.max(Math.abs(m.hrac[0] - s0.x), Math.abs(m.hrac[1] - s0.y)) <= 1;
  if (!blizko) {
    assert.match(cesta.miestnost(q(p), { akcia: 'otvor', id: s0.id }).chyba || '', /bližšie/);
    const sused = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [s0.x + dx, s0.y + dy]).find(([x, y]) => '.~=U'.includes(m.mapa[y]?.[x]));
    assert.ok(cesta.miestnost(q(p), { akcia: 'chod', x: sused[0], y: sused[1] }).ok);
  }
  assert.ok(cesta.miestnost(q(p), { akcia: 'otvor', id: s0.id }).ok);
  assert.ok(cesta.miestnost(q(p), { akcia: 'otvor', id: s0.id }).chyba, 'schránka sa otvára len raz');
  assert.ok(cesta.miestnost(q(p), { akcia: 'chod', x: 0, y: 0 }).chyba, 'do steny sa nedá');
  const spat = cesta.miestnost(q(p), { akcia: 'chod', x: m.vchod[0] + 1, y: m.vchod[1] });
  assert.ok(spat.ok, spat.chyba + ' ' + m.rozlozenie);
  assert.ok(cesta.miestnost(q(p), { akcia: 'odist' }).ok);
  const po = akt(p);
  assert.equal(po.stav, 'prebieha');
  assert.ok(po.koniec - po.zaciatok > seg, 'odbočka zabrala čas navyše');
  const z = JSON.parse(po.data).zaznam;
  assert.ok(z.length >= 3, 'denník cesty má zápisy');
});

test('mapa: vlastné značky (len vlastné), vrstvy staníc, mriežka stanice a presun stavby', () => {
  const mapa = require('../server/logika/mapa');
  const M = require('../public/js/spolocne/stanica-mriezka.mjs');
  const p = na(novaPostava(), 'andel'), iny = novaPostava();
  assert.ok(mapa.pridajZnacku(p.hrac_id, { x: 100, y: 100, ikona: '💀', text: 'Hniezdo' }).ok);
  assert.ok(mapa.pridajZnacku(p.hrac_id, { x: 5000, y: 1, ikona: '💀' }).chyba);
  assert.ok(mapa.pridajZnacku(p.hrac_id, { x: 1, y: 1, ikona: '<b>' }).chyba);
  const z = mapa.znacky(p.hrac_id);
  assert.equal(z.length, 1);
  assert.equal(mapa.znacky(iny.hrac_id).length, 0, 'značky iných hráčov nevidno');
  assert.ok(mapa.zmazZnacku(iny.hrac_id, z[0].id).chyba, 'cudziu značku nezmažeš');
  assert.ok(mapa.upravZnacku(p.hrac_id, z[0].id, { text: 'Potkany' }).ok);
  assert.ok(mapa.zmazZnacku(p.hrac_id, z[0].id).ok);
  const v = mapa.vrstvy(p);
  assert.ok(v.mustek.some(x => x.typ === 'frakcia'), 'Můstek je hlavné sídlo frakcie');
  assert.ok(v.mustek.some(x => x.typ === 'obchod'));
  // Mriežka: všetky miestnosti sú dosiahnuteľné z nástupišťa.
  for (const id of ['mustek', 'andel', 'luka', 'vltavska']) {
    const m = M.rozlozenie(id, mapa.izby(id));
    for (const r of Object.values(m.miestnosti)) assert.ok(M.cesta(m, [8, 5], r.stred), `${id}: miestnosť je dosiahnuteľná`);
  }
  // Presun stavby: bez práva nie; vodca áno, ale len na voľné nástupište.
  assert.ok(mapa.umiestni(p, 'opevnenie', 1, 1).chyba);
  const sprava = require('../server/logika/sprava');
  sprava.aktualizuj('andel');
  const povodny = sprava.vodcaStanice('andel');
  db.prepare("UPDATE postavy SET obcan = 'andel' WHERE hrac_id = ?").run(p.hrac_id);
  sprava.nastavVodcu('andel', `hrac:${p.hrac_id}`);
  try {
    db.prepare("UPDATE sprava_stavby SET uroven = MAX(uroven, 1) WHERE stanica = 'andel' AND stavba = 'opevnenie'").run();
    const ja = postava.nacitaj(p.hrac_id);
    const m = M.rozlozenie('andel', mapa.izby('andel')), izba = Object.values(m.miestnosti)[0];
    assert.ok(mapa.umiestni(ja, 'opevnenie', izba.x, izba.y).chyba, 'do miestnosti nie');
    assert.ok(mapa.umiestni(ja, 'opevnenie', 2, 2).chyba, 'na stĺp nie');
    assert.ok(mapa.umiestni(ja, 'opevnenie', 3, 1).ok);
    assert.deepEqual(mapa.stavbyNaMriezke('andel').filter(x => x.id === 'opevnenie').map(x => [x.x, x.y]), [[3, 1]]);
  } finally { sprava.nastavVodcu('andel', povodny); }
});

test('stretnutie: boj na ceste sa po víťazstve vráti do cesty, prehra vráti hráča späť', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  nastavBody(p, [{ typ: 'stretnutie', text: 'x', skupina: { nepriatel: 'potkan', pocet: 1 } }, { typ: 'ticho', text: 'x' }]);
  kBodu(p);
  assert.equal(cesta.prehlad(q(p)).aktivna.aktualny.typ, 'stretnutie');
  assert.ok(cesta.volba(q(p), 'bojovat').ok);
  assert.ok(boj.nacitaj(p.hrac_id), 'začal sa boj');
  const r = boj.akcia(p.hrac_id, { typ: 'auto' });
  assert.equal(r.koniec.zdroj, 'cesta');
  if (r.koniec.koniec === 'prehra') {
    assert.ok(!akt(p), 'cesta sa skončila');
    assert.equal(q(p).stanica, 'andel');
  } else {
    assert.equal(akt(p).stav, 'prebieha', 'po boji sa pokračuje');
    kBodu(p); cesta.volba(q(p), 'dalej'); kBodu(p);
    assert.equal(q(p).stanica, 'karlovo_namesti');
  }
});

test('udalosť na ceste a prekradnutie popri nepriateľoch', () => {
  const p = na(novaPostava(), 'andel');
  cesta.zacni(p, 'karlovo_namesti');
  const u = data.udalosti.find(x => x.prostredie.includes('tunel') && x.volby.some(v => !v.hod && !(v.uspech.nasledky || {}).boj));
  const i = u.volby.findIndex(v => !v.hod && !(v.uspech.nasledky || {}).boj);
  nastavBody(p, [{ typ: 'udalost', udalost: u.id }, { typ: 'stretnutie', text: 'x', skupina: { nepriatel: 'potkan', pocet: 1 } }]);
  kBodu(p);
  const v = cesta.prehlad(q(p)).aktivna.aktualny;
  assert.equal(v.nazov, u.nazov);
  assert.ok(cesta.volba(q(p), i).ok);
  kBodu(p);
  const r = cesta.volba(q(p), 'prekradnut');
  assert.ok(r.ok, r.chyba);
  assert.ok(['prebieha', 'boj'].includes(akt(p).stav));
});

test('stará cesta (bez bodov) sa dokončí pôvodne', () => {
  const p = na(novaPostava(), 'andel');
  const t = Date.now();
  db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'cesta', 'andel', ?, ?, 0, 'prebieha')").run(p.hrac_id, JSON.stringify({ ciel: 'karlovo_namesti', dc: 10 }), t);
  assert.ok(cesta.dalej(q(p)).ok);
  assert.equal(q(p).stanica, 'karlovo_namesti');
});

test('priestory frakcií na stanici a príspevky frakcii s denným limitom', () => {
  const mapa = require('../server/logika/mapa');
  const frakcie = require('../server/logika/frakcie');
  const M = require('../public/js/spolocne/stanica-mriezka.mjs');
  const pr = mapa.priestoryFrakcii('mustek');
  assert.ok(pr.some(x => x.frakcia === 'cech' && x.typ === 'sidlo'), 'Můstek má sídlo Cechu');
  assert.ok(mapa.izby('mustek').includes('frakcia:cech'));
  // Stavby nesmú do slotov miestností.
  const m = M.rozlozenie('mustek', mapa.izby('mustek'));
  for (const [sx, sy] of M.SLOTY) assert.ok(!M.miestoNaStavbu(m, sx, sy), 'slot miestnosti nie je miesto na stavbu');
  const p = na(novaPostava(), 'mustek');
  db.prepare('UPDATE postavy SET naboje = 1000 WHERE hrac_id = ?').run(p.hrac_id);
  const pred = frakcie.reputacia(p.hrac_id, 'cech');
  assert.ok(frakcie.prispej(q(p), 'cech', 10).chyba, 'pod minimum nie');
  assert.ok(frakcie.prispej(q(p), 'cech', 50).ok);
  assert.equal(frakcie.reputacia(p.hrac_id, 'cech'), pred + 2);
  const max = data.frakcieSubor.priestoryPravidla.maxRepZaDen;
  frakcie.prispej(q(p), 'cech', 10000);
  assert.equal(frakcie.reputacia(p.hrac_id, 'cech'), pred + max, 'denný limit');
  assert.ok(frakcie.prispej(q(p), 'cech', 100).chyba, 'nad limit nie');
  assert.ok(frakcie.prispej(q(p), 'ruda_zastava', 100).chyba || !mapa.priestoryFrakcii('mustek').some(x => x.frakcia === 'ruda_zastava'), 'frakcia bez priestoru na stanici nie');
  const v = frakcie.priestor(q(p), 'cech');
  assert.equal(v.prispevok.zostava, 0);
});
