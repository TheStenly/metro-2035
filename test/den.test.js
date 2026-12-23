// Testy herného času a denného cyklu NPC (server/logika/cas.js, den.js).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava, nastavHodinu } = require('./pomocnik');
const cas = require('../server/logika/cas');
const den = require('../server/logika/den');
const npc = require('../server/logika/npc');
const obchod = require('../server/logika/obchod');
const rekruti = require('../server/logika/rekruti');
const sprava = require('../server/logika/sprava');

const na = (p, stanica) => { db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run(stanica, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const NPC = id => data.npcPodlaId[id];
test.after(() => nastavHodinu(14));

test('herný čas: deň trvá 4 skutočné hodiny, týždeň 28 hodín; svet beží 6× rýchlejšie', () => {
  assert.equal(cas.pomer(), 6);
  const t = cas.teraz(), h = cas.hodiny(t), h2 = cas.hodiny(t + 4 * 3600000);
  assert.equal(h2.den, h.den + 1);
  assert.equal(h2.minutaDna, h.minutaDna);
  assert.equal(cas.hodiny(t + 28 * 3600000).denTyzdna, h.denTyzdna);
  assert.equal(cas.svetMinut(60), 600000, 'herná hodina = 10 skutočných minút');
  assert.equal(cas.minut(60), 3600000, 'akcie hráča a lehoty bežia v skutočnom čase');
});

test('každá postava má po celý týždeň platný blok, aspoň raz spí a rozvrh je pre všetkých hráčov rovnaký', () => {
  const t0 = cas.teraz();
  for (const n of data.npc) {
    let spal = false;
    for (let m = 0; m < 7 * 1440; m += 60) {
      const v = den.teraz(n, t0 + cas.svetMinut(m));
      assert.ok(v && v.text && v.miesto.nazov, `${n.id} v minúte ${m}`);
      if (v.spi) spal = true;
    }
    assert.ok(spal, `${n.id} niekedy spí`);
    assert.deepEqual(den.teraz(n, t0), den.teraz(n, t0), 'deterministické');
  }
});

test('obchod v noci: obchodník spí, zaklopať sa dá za príplatok a vzťah sa zhorší raz za noc', () => {
  const id = data.stanicePodlaId.andel.obchodnik.ponuka[0];
  const p = na(novaPostava(), 'andel');
  db.prepare('UPDATE postavy SET naboje = 5000 WHERE hrac_id = ?').run(p.hrac_id);
  nastavHodinu(11);
  const denne = obchod.cenaNakup(p, id);
  assert.ok(obchod.prehlad(p).hodiny.otvorene);
  nastavHodinu(3);
  assert.ok(den.teraz(NPC('pepa_hrdlicka')).spi, 'Pepa o 3:00 spí');
  const h = obchod.prehlad(postava.nacitaj(p.hrac_id)).hodiny;
  assert.equal(h.otvorene, false);
  assert.ok(h.spi && h.otvori, 'vieme, kedy otvorí');
  assert.ok(obchod.cenaNakup(p, id) > denne, 'v noci drahšie');
  npc.stretni(p.hrac_id, 'pepa_hrdlicka');
  const v0 = npc.hodnotaVztahu(p.hrac_id, 'pepa_hrdlicka');
  assert.ok(obchod.kup(postava.nacitaj(p.hrac_id), id).ok);
  assert.ok(obchod.kup(postava.nacitaj(p.hrac_id), id).ok);
  assert.equal(npc.hodnotaVztahu(p.hrac_id, 'pepa_hrdlicka'), v0 + data.rozvrhy.sluzby.obchod.vztahSpanok, 'mrzutý len raz');
});

test('rozhovor so spiacou postavou ju zobudí (horší vzťah); postava v tuneli nie je na stanici', () => {
  const p = na(novaPostava(), 'andel');
  nastavHodinu(3);
  npc.stretni(p.hrac_id, 'jaroslav_bem');
  const v0 = npc.hodnotaVztahu(p.hrac_id, 'jaroslav_bem');
  const r = npc.rozhovor(postava.nacitaj(p.hrac_id), 'jaroslav_bem');
  assert.match(r.sprava, /Zobudil/);
  assert.ok(npc.hodnotaVztahu(p.hrac_id, 'jaroslav_bem') < v0);
  // Radek je od polnoci v tuneloch.
  assert.equal(den.teraz(NPC('radek_mraz')).stanica, null);
  assert.match(npc.rozhovor(postava.nacitaj(p.hrac_id), 'radek_mraz').chyba, /nie je na tejto stanici/);
});

test('vzdialené postavy: Tichý chodí v noci na Hlavné nádražie; Zuzana z Můstku chodí v utorok na Hlavné nádražie', () => {
  const p = na(novaPostava(), 'hlavni_nadrazi');
  nastavHodinu(0, 3);
  assert.equal(den.teraz(NPC('tichy')).stanica, 'hlavni_nadrazi');
  assert.ok(npc.rozhovor(postava.nacitaj(p.hrac_id), 'tichy').ok, 'v noci sa s ním dá rozprávať');
  nastavHodinu(14, 3);
  assert.equal(den.teraz(NPC('tichy')).stanica, null);
  assert.match(npc.rozhovor(postava.nacitaj(p.hrac_id), 'tichy').chyba, /mimo staníc/);
  nastavHodinu(11, 2);
  assert.equal(den.teraz(NPC('zuzana_pospisilova')).stanica, 'hlavni_nadrazi');
  nastavHodinu(11, 3);
  assert.equal(den.teraz(NPC('zuzana_pospisilova')).stanica, 'mustek', 'v stredu je doma na Můstku');
  const prof = npc.profil(postava.nacitaj(p.hrac_id), NPC('tichy'));
  assert.ok(prof.rozvrh.bloky.some(b => /Hlavné|Hlavní/.test(b.miesto)), 'v profile vidno, kedy chodí na stanicu');
});

test('vzdialenú postavu stretneš pri prieskume okolia jej domova, keď je doma', () => {
  const p = na(novaPostava(), 'hlavni_nadrazi');
  nastavHodinu(16, 3);   // Tichý chodí chodbami druhej siete
  const povodne = crypto.randomInt;
  crypto.randomInt = (a, b) => (b === undefined ? 0 : a);
  try {
    const t = npc.stretnutieDoma(p.hrac_id, 'hlavni_nadrazi');
    assert.match(t, /Tichý/);
    assert.equal(npc.poznana(p.hrac_id, NPC('tichy')), 'stretnuta');
    assert.equal(npc.stretnutieDoma(p.hrac_id, 'andel'), null);
  } finally { crypto.randomInt = povodne; }
});

test('rekrut: nočná zmena – v noci pracuje, má vyšší plat', () => {
  const p = na(novaPostava(), 'andel');
  db.prepare('UPDATE postavy SET naboje = 2000 WHERE hrac_id = ?').run(p.hrac_id);
  rekruti.vygeneruj('andel');
  const ponuka = rekruti.prehlad(postava.nacitaj(p.hrac_id)).ponuka;
  assert.ok(rekruti.najmi(postava.nacitaj(p.hrac_id), ponuka[0].id).ok);
  const r = rekruti.moji(p.hrac_id)[0];
  assert.ok(rekruti.prirad(postava.nacitaj(p.hrac_id), r.id, 'dielna').ok);
  nastavHodinu(23);
  assert.equal(den.rekrut(rekruti.nacitaj(r.id)).typ, 'spanok', 'denná zmena v noci spí');
  assert.ok(rekruti.zmena(postava.nacitaj(p.hrac_id), r.id, 'nocna').ok);
  assert.equal(den.rekrut(rekruti.nacitaj(r.id)).typ, 'praca', 'nočná zmena v noci pracuje');
  const k = rekruti.prehlad(postava.nacitaj(p.hrac_id)).moji[0];
  assert.equal(k.plat, r.plat + data.rozvrhy.nocnaZmena.priplatok);
});

test('tajné činy: spiaci cieľ je ľahší, nočná hliadka ťažšia; klebety v krčme lacnejšie', () => {
  nastavHodinu(3);
  const u = den.upravaDc('andel', 'npc:jaroslav_bem');
  assert.ok(u.dovody.some(d => /spí/.test(d)));
  nastavHodinu(14);
  assert.equal(den.upravaDc('andel', 'npc:jaroslav_bem').dovody.some(d => /spí/.test(d)), false);
  // Večer je v krčme vždy niekto (Klára vedie schôdzu opozície).
  nastavHodinu(19);
  assert.ok(npc.cenaKlebiet('andel') < data.npcPravidla.klebety.cena);
});

test('svet stanice beží v hernom čase: 1 skutočná hodina = 6 herných hodín prepočtu', () => {
  // Posledný prepočet nastavíme presne hodinu do minulosti (iné testy posúvajú hodiny hry, preto nie relatívne k starému času).
  sprava.aktualizuj('kacerov');
  const pred = cas.teraz() - cas.minut(60);
  db.prepare("UPDATE sprava_stanice SET cas = ? WHERE stanica = 'kacerov'").run(pred);
  sprava.aktualizuj('kacerov');
  const po = db.prepare("SELECT cas FROM sprava_stanice WHERE stanica = 'kacerov'").get().cas;
  assert.ok(po - pred >= 6 * cas.svetMinut(60) - 1, 'prepočítalo sa 6 herných hodín');
});
