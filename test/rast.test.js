// Testy rastu frakcií: hlavné stanice, osídlenie susednej opustenej stanice, raz za herný deň, len pod vedením NPC.
const test = require('node:test');
const assert = require('node:assert');
const { db, data } = require('./pomocnik');
const sprava = require('../server/logika/sprava');
const rast = require('../server/logika/frakcieRast');
const kocky = require('../server/logika/kocky');

const F = id => data.frakcie.find(f => f.id === id);

test('3 frakcie majú hlavnú stanicu, tá im patrí', () => {
  assert.equal(F('cech').hlavnaStanica, 'mustek');
  assert.equal(F('ruda_zastava').hlavnaStanica, 'muzeum');
  assert.equal(F('zelezny_poriadok').hlavnaStanica, 'florenc');
  assert.equal(rast.frakciaStanice('mustek').id, 'cech');
  assert.equal(rast.frakciaStanice('andel'), null);
});

test('frakcia osídli susednú opustenú stanicu, iba raz za herný deň', () => {
  const f = F('zelezny_poriadok');
  sprava.aktualizuj('florenc');
  db.prepare('UPDATE sprava_stanice SET rozpocet = 5000, obyvatelia = 900 WHERE stanica = ?').run('florenc');
  const povodne = kocky.sanca; kocky.sanca = () => true;
  const sposoby = f.rast.sposoby; f.rast.sposoby = ['osidlovanie'];
  try {
    const r = db.transakcia(() => rast.krok(f));
    assert.ok(r, 'niečo urobila');
    assert.equal(r.sposob, 'osidlovanie');
    assert.ok(rast.susedia(['florenc']).includes(r.ciel));
    assert.equal(rast.frakciaStanice(r.ciel).id, 'zelezny_poriadok', 'nová stanica patrí frakcii');
    assert.ok(sprava.vodcaStanice(r.ciel).startsWith('npc:'), 'správcom je človek frakcie');
    assert.equal(db.transakcia(() => rast.krok(f)), null, 'v ten istý herný deň už nič');
  } finally { kocky.sanca = povodne; f.rast.sposoby = sposoby; }
});

test('keď hlavnú stanicu vedie hráč, frakcia sama nerastie', () => {
  const f = F('cech');
  sprava.aktualizuj('mustek');
  const povodny = sprava.vodcaStanice('mustek');
  db.prepare('DELETE FROM udrzba WHERE kluc LIKE ?').run('rast:cech:%');
  sprava.nastavVodcu('mustek', 'hrac:999999');
  const povodne = kocky.sanca; kocky.sanca = () => true;
  try { assert.equal(db.transakcia(() => rast.krok(f)), null); }
  finally { kocky.sanca = povodne; sprava.nastavVodcu('mustek', povodny); }
});
