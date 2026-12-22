// Testy členstva vo frakcii (vstup, hodnosť, rada, odchod).
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const clenstvo = require('../server/logika/clenstvo');
const frakcie = require('../server/logika/frakcie');
const sprava = require('../server/logika/sprava');

test('vstup do frakcie na jej stanici, radca smie do rady bez vplyvu, odchod zníži reputáciu', () => {
  const p = novaPostava();
  db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run('mustek', p.hrac_id);
  let q = postava.nacitaj(p.hrac_id);
  assert.match(db.transakcia(() => clenstvo.vstup(q)).chyba || '', /reputáciu/);
  frakcie.zmenReputaciu(p.hrac_id, 'cech', 80 - frakcie.reputacia(p.hrac_id, 'cech'));
  assert.ok(clenstvo.vstup(q).ok);
  q = postava.nacitaj(p.hrac_id);
  assert.equal(q.obcan, 'mustek');
  assert.ok(clenstvo.vstup(q).chyba, 'dvakrát nie');
  assert.equal(clenstvo.prehlad(q).clen.hodnost, 'radca');
  assert.ok(clenstvo.radaZaHodnost(p.hrac_id, 'mustek'));
  sprava.aktualizuj('mustek');
  const r = db.transakcia(() => sprava.vstupDoRady(q));
  assert.ok(r.ok || /plná/.test(r.chyba), JSON.stringify(r));
  assert.ok(db.transakcia(() => clenstvo.odchod(q)).ok);
  assert.equal(frakcie.reputacia(p.hrac_id, 'cech'), 65);
  assert.equal(clenstvo.clenom(p.hrac_id), null);
});

test('vplyv na stanici frakcie zvyšuje členovi reputáciu', () => {
  const p = novaPostava({ stanica: 'namesti_republiky' });   // trh Cechu
  db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run('mustek', p.hrac_id);
  frakcie.zmenReputaciu(p.hrac_id, 'cech', 20);
  assert.ok(clenstvo.vstup(postava.nacitaj(p.hrac_id)).ok);
  const pred = frakcie.reputacia(p.hrac_id, 'cech');
  db.transakcia(() => sprava.pridajVplyv(p.hrac_id, 'mustek', 10));
  assert.ok(frakcie.reputacia(p.hrac_id, 'cech') > pred);
});
