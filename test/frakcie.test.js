// Testy frakcií: dáta, vlastné mená (nič z oficiálneho Metra), premenovanie cez {id}, reputácia a čo hráč vidí.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { db, data, postava, novaPostava } = require('./pomocnik');
const frakcie = require('../server/logika/frakcie');
const npc = require('../server/logika/npc');

test('6 veľkých a 13 menších frakcií, vzťahy veľkých sú úplné a rovnaké z oboch strán, každá má sprisahanie', () => {
  const hlavne = data.frakcie.filter(f => f.typ === 'hlavna');
  assert.equal(hlavne.length, 6);
  assert.equal(data.frakcie.filter(f => f.typ === 'mensia').length, 13);
  for (const a of hlavne) for (const b of hlavne) if (a !== b) assert.equal(a.vztahy[b.id], b.vztahy[a.id], `${a.id}-${b.id}`);
  for (const a of hlavne) assert.ok(data.frakcieInfo.konflikty.some(k => k.frakcia === a.id), `${a.id} má sprisahanie`);
  assert.equal(data.frakcieInfo.mier.drzi.length, 3);
  assert.equal(data.frakcieInfo.mier.zlomi.length, 3);
  assert.equal(new Set(data.frakcie.map(f => f.hud.farba)).size, data.frakcie.length, 'každá frakcia má inú farbu');
});

test('žiadne mená z oficiálneho Metra v dátach, dokumentácii ani v hre', () => {
  const zakazane = /Hanz|Polis\b|Spartan|Ranger|Červen[áa] lín|Červen[áa] link|Krasn|Štvrt[áa] ríš|Reich|Neviditeľn|VDNCh|VDNKh|Arbat|Bauman|Belorussk|Huľajpole|Moskv|Nosalis|Molodežn|Temní/;
  const subory = ['data/frakcie.json', 'docs/FRAKCIE.md', 'docs/frakcie-seed.json', 'data/npc/postavy.json', 'data/npc/generator.json', 'public/js/obrazovky/menu.js'];
  for (const s of subory) {
    const t = fs.readFileSync(path.join(__dirname, '..', s), 'utf8');
    const m = t.match(zakazane);
    assert.ok(!m, `${s}: „${m?.[0]}“`);
  }
});

test('meno frakcie je na jednom mieste: texty odkazujú {id} a doplní sa aktuálne meno', () => {
  const surove = JSON.stringify(data.frakcieSubor);
  assert.ok(surove.includes('{krizovy_stab}'), 'v dátach sú odkazy');
  const cech = data.frakciePodlaId.cech;
  assert.ok(cech.tajomstvo.includes(data.frakciePodlaId.krizovy_stab.nazov), 'v hre je meno');
  assert.ok(!/\{[a-z_]+\}/.test(JSON.stringify([data.frakcie, data.frakcieInfo])), 'nič nezostalo nedoplnené');
});

test('reputácia: nová postava ju má pri všetkých frakciách, hodnota je −100 až 100', () => {
  const p = novaPostava();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM reputacia WHERE hrac_id = ?').get(p.hrac_id).n, data.frakcie.length);
  frakcie.zmenReputaciu(p.hrac_id, 'cech', 500);
  assert.equal(frakcie.reputacia(p.hrac_id, 'cech'), 100);
  frakcie.zmenReputaciu(p.hrac_id, 'cech', -500);
  assert.equal(frakcie.reputacia(p.hrac_id, 'cech'), -100);
});

test('čo hráč vidí: skrytá frakcia, nástupca od Priateľa, tajomstvo a tajné vzťahy od Dôverníka', () => {
  const p = novaPostava();
  let F = frakcie.prehlad(p.hrac_id);
  assert.ok(!F.frakcie.some(f => f.id === 'krizovy_stab'), 'skrytá frakcia nie je vidieť');
  const cech = () => frakcie.prehlad(p.hrac_id).frakcie.find(f => f.id === 'cech');
  assert.equal(cech().tajomstvo, null);
  assert.equal(cech().nastupnictvo.nastupca, null);
  assert.ok(cech().vztahy.every(v => v.typ !== 'tajna_dohoda'), 'tajná dohoda nie je vidieť');
  frakcie.zmenReputaciu(p.hrac_id, 'cech', 45);
  assert.ok(cech().nastupnictvo.nastupca && cech().problem);
  assert.equal(cech().tajomstvo, null);
  frakcie.zmenReputaciu(p.hrac_id, 'cech', 40);
  assert.ok(cech().tajomstvo);
  assert.ok(cech().vztahy.some(v => v.typ === 'tajna_dohoda'));
  frakcie.zmenReputaciu(p.hrac_id, 'krizovy_stab', -5);
  assert.ok(frakcie.prehlad(p.hrac_id).frakcie.some(f => f.id === 'krizovy_stab'), 'po kontakte sa objaví');
});

test('profil NPC ukáže frakciu bez jej tajomstiev; staré odmeny „Frakcia 1–3“ sú teraz vplyv na stanici', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'florenc' WHERE hrac_id = ?").run(p.hrac_id);
  const prof = npc.profil(postava.nacitaj(p.hrac_id), data.npcPodlaId.fanda_vozik);
  assert.equal(prof.frakcia.id, 'cech');
  assert.equal(prof.frakcia.tajomstvo, undefined);
  assert.ok(!JSON.stringify(data.npc).includes('frakcia1'));
  assert.deepEqual(data.npcPodlaId.zdenek_rataj.verbovanie.vplyv, { florenc: 20 });
  assert.match(npc.podmienkyVerbovania(postava.nacitaj(p.hrac_id), data.npcPodlaId.zdenek_rataj).join(' '), /vplyv na stanici Florenc/);
});
