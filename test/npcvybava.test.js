// Testy: každé NPC má vlastné veci, schopnosti a príbeh; hráč spravuje výbavu svojich ľudí; príbeh sa dá zistiť
// dôverou, rozhovorom, klebetami aj z osobného predmetu.
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const npc = require('../server/logika/npc');
const rekruti = require('../server/logika/rekruti');
const vyb = require('../server/logika/npcVybava');
const inventar = require('../server/logika/inventar');
const cas = require('../server/logika/cas');

const na = (stanica, naboje = 3000) => { const p = novaPostava(); db.prepare('UPDATE postavy SET stanica = ?, obcan = ?, naboje = ? WHERE hrac_id = ?').run(stanica, stanica, naboje, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const znovu = p => postava.nacitaj(p.hrac_id);

test('unikátne postavy: každá má výbavu, veci, osobný predmet a vlastnú kombináciu schopností', () => {
  const odtlacky = new Set(), osobne = new Set();
  for (const n of data.npc) {
    vyb.zalozVybavu('npc:' + n.id);
    const v = vyb.prehlad('npc:' + n.id, true);
    assert.ok(Object.keys(v.vybava).length >= 1, `${n.id}: má výbavu`);
    assert.ok(v.veci.some(x => x.osobny), `${n.id}: má osobný predmet`);
    osobne.add(n.osobnyPredmet);
    assert.ok(data.predmetyPodlaId[n.osobnyPredmet].pribeh.length > 40, `${n.id}: osobný predmet má príbeh`);
    odtlacky.add(JSON.stringify([npc.skillyNpc(n), n.vybava, n.veci]));
  }
  assert.equal(osobne.size, data.npc.length, 'osobné predmety sa neopakujú');
  assert.equal(odtlacky.size, data.npc.length, 'žiadne dve postavy nemajú rovnaké schopnosti a veci');
  vyb.zalozVybavu('npc:pepa_hrdlicka');
  assert.equal(vyb.riadky('npc:pepa_hrdlicka').filter(r => r.definicia === 'osobne_pepa_hrdlicka').length, 1, 'založenie je len raz');
});

test('rekruti: vlastný príbeh (bez opakovania) a výbava podľa povolania', () => {
  rekruti.vygeneruj('florenc', 30);
  const r = db.prepare("SELECT * FROM rekruti WHERE stav = 'ponuka'").all();
  const kluce = r.map(x => JSON.parse(x.pribeh).kluc);
  assert.equal(new Set(kluce).size, kluce.length, 'príbehy sa neopakujú');
  assert.ok(r.every(x => JSON.parse(x.pribeh).predVojnou && !/\\{/.test(x.pribeh)), 'príbeh je doplnený');
  assert.ok(r.some(x => vyb.riadky('rekrut:' + x.id).length), 'rekruti majú veci');
});

test('správa výbavy: daj, nasaď, vezmi; osobnú vec nevezmeš; nosnosť; prepustenie vráti dary', () => {
  const p = na('florenc');
  const id = rekruti.ponukaStanice('florenc')[0].id;
  assert.ok(rekruti.najmi(p, id).ok);
  const kto = 'rekrut:' + id;
  const cudzi = na('florenc');
  assert.match(vyb.daj(cudzi, kto, 1, 1).chyba, /svojim/);
  inventar.pridaj(p.hrac_id, 'maceta', 1, 'batoh');
  const maceta = inventar.riadky(p.hrac_id).find(r => r.definicia === 'maceta');
  assert.ok(vyb.daj(znovu(p), kto, maceta.id).ok);
  assert.ok(vyb.nasad(znovu(p), kto, maceta.id).ok);
  assert.equal(vyb.vybava(kto).chladna.definicia, 'maceta');
  assert.ok(vyb.efektSprievodu(kto).poskodenie > 0, 'zbraň pridá poškodenie');
  // Príliš ťažké veci neunesie.
  inventar.pridaj(p.hrac_id, 'zelezo', 200, 'sklad');
  const zel = inventar.riadky(p.hrac_id).find(r => r.definicia === 'zelezo');
  assert.match(vyb.daj(znovu(p), kto, zel.id, 200).chyba, /neunesie/);
  // Prepustenie vráti mačetu do skladu.
  rekruti.prirad(znovu(p), id, 'prepustit');
  assert.ok(inventar.riadky(p.hrac_id).some(r => r.id === maceta.id && r.miesto === 'sklad'));
  assert.equal(vyb.riadky(kto).length, 0, 'zvyšok si odniesol');
  // Unikátny spoločník: osobnú vec mu nevezmeš.
  db.prepare("INSERT OR REPLACE INTO npc_spolocnici (npc, hrac_id, praca, od, produkcia_cas, mzda_cas) VALUES ('lenka_paurova', ?, 'odpocinok', ?, ?, ?)").run(p.hrac_id, cas.teraz(), cas.teraz(), cas.teraz());
  vyb.zalozVybavu('npc:lenka_paurova');
  const osobny = vyb.riadky('npc:lenka_paurova').find(r => r.definicia === 'osobne_lenka_paurova');
  assert.match(vyb.vezmi(znovu(p), 'npc:lenka_paurova', osobny.id).chyba, /osobná/);
  const ina = vyb.riadky('npc:lenka_paurova').find(r => !data.predmetyPodlaId[r.definicia].neprenosny);
  assert.ok(vyb.vezmi(znovu(p), 'npc:lenka_paurova', ina.id).ok);
});

test('príbeh rekruta: rozhovory postupne, tajomstvo až pri vysokej lojalite', () => {
  const p = na('kacerov');
  const id = rekruti.vygeneruj('kacerov', 1)[0];
  assert.ok(rekruti.najmi(p, id).ok);
  for (let i = 0; i < 3; i++) {
    db.prepare('UPDATE rekruti SET pribeh_cas = 0, lojalita = 30 WHERE id = ?').run(id);
    assert.ok(rekruti.rozhovor(znovu(p), id).ok);
  }
  assert.match(rekruti.rozhovor(znovu(p), id).chyba, /náladu/);
  db.prepare('UPDATE rekruti SET pribeh_cas = 0 WHERE id = ?').run(id);
  assert.match(rekruti.rozhovor(znovu(p), id).sprava, /viac veriť/);
  db.prepare('UPDATE rekruti SET pribeh_cas = 0, lojalita = 90 WHERE id = ?').run(id);
  rekruti.rozhovor(znovu(p), id);
  const k = rekruti.prehlad(znovu(p)).moji.find(x => x.id === id);
  assert.equal(k.pribeh.length, 4);
  assert.equal(k.pribehZostava, 0);
});

test('príbeh unikátnej postavy inak než dôverou: klebety a osobný predmet; dar ostane postave', () => {
  const p = na('andel', 100);
  const crypto = require('crypto'), povodne = crypto.randomInt;
  crypto.randomInt = (a, b) => (b === undefined ? a - 1 : b - 1);   // náhoda „vysoko“: klebeta o hlavnej postave, nie o obyvateľovi
  let r;
  try { r = npc.klebety(p); } finally { crypto.randomInt = povodne; }
  assert.ok(r.ok, r.chyba);
  assert.ok(r.npc, 'klebeta je o konkrétnej postave');
  const poz = npc.poznatky(p.hrac_id, r.npc);
  assert.equal(Object.values(poz)[0], 'klebety');
  assert.match(npc.klebety(znovu(p)).chyba, /o \d+ h/);
  // Profil ukáže časť príbehu z klebiet aj bez dôvery.
  npc.stretni(p.hrac_id, r.npc);
  const prof = npc.detail(znovu(p), r.npc).profil;
  assert.ok(Object.values(prof.zivotopis).some(Boolean), 'časť príbehu je viditeľná: ' + JSON.stringify([r, npc.poznatky(p.hrac_id, r.npc), prof.zivotopis, prof.pozna]));
  assert.ok(Object.values(prof.zivotopisZdroj).includes('klebety'));
  // Osobný predmet pri dôvere 50+ odhalí jeho časť príbehu.
  npc.stretni(p.hrac_id, 'jaroslav_bem');
  db.prepare("UPDATE npc_vztahy SET hodnota = 55 WHERE hrac_id = ? AND npc = 'jaroslav_bem'").run(p.hrac_id);
  npc.detail(znovu(p), 'jaroslav_bem');
  assert.equal(npc.poznatky(p.hrac_id, 'jaroslav_bem').prveRoky, 'predmet');
  // Dar prejde do vecí postavy.
  inventar.pridaj(p.hrac_id, 'cokolada', 1, 'batoh');
  const c = inventar.riadky(p.hrac_id).find(x => x.definicia === 'cokolada');
  db.prepare("UPDATE npc_vztahy SET dar = 0 WHERE hrac_id = ?").run(p.hrac_id);
  assert.ok(npc.daruj(znovu(p), 'jaroslav_bem', c.id).ok);
  assert.ok(vyb.riadky('npc:jaroslav_bem').some(x => x.definicia === 'cokolada'));
});

test('rekruti na jednej stanici nemajú rovnakú zvláštnosť', () => {
  rekruti.vygeneruj('hlavni_nadrazi', 6);
  const z = db.prepare("SELECT pribeh FROM rekruti WHERE stanica = 'hlavni_nadrazi' AND stav = 'ponuka'").all().map(r => JSON.parse(r.pribeh).zvlastnost);
  assert.equal(new Set(z).size, z.length);
});
