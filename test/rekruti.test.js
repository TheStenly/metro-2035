// Testy rekrutov: generátor (skilly, ceny, duplicity mien), ponuka podľa stanice, najatie, plat a lojalita,
// odchod / krádež / prebehnutie, výroba, práca pre stanicu, sprievod na výprave, dopĺňanie za čas.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');
const rekruti = require('../server/logika/rekruti');
const sprava = require('../server/logika/sprava');
const inventar = require('../server/logika/inventar');
const cas = require('../server/logika/cas');

const DEN = cas.minut(24 * 60), HODINA = cas.minut(60);
const na = (p, stanica, naboje = 500) => { db.prepare('UPDATE postavy SET stanica = ?, obcan = ?, naboje = ? WHERE hrac_id = ? ').run(stanica, stanica, naboje, p.hrac_id); return postava.nacitaj(p.hrac_id); };
const najmiPrveho = p => { const r = rekruti.prehlad(p).ponuka[0]; assert.ok(rekruti.najmi(postava.nacitaj(p.hrac_id), r.id).ok); return r.id; };
const posunDni = (id, dni) => db.prepare('UPDATE rekruti SET mzda_cas = mzda_cas - ?, produkcia_cas = produkcia_cas - ? WHERE id = ?').run(dni * DEN, dni * DEN, id);

test('ponuka: počet podľa stanice, skilly 2–4 v rozsahu 1–10, žiadne rovnaké mená', () => {
  for (const s of data.stanice.filter(x => !x.kostra)) {
    const p = na(novaPostava(), s.id);
    const v = rekruti.prehlad(p);
    assert.equal(v.ponuka.length, rekruti.cielPonuky(s.id));
    assert.ok(v.ponuka.length >= 3 && v.ponuka.length <= 6);
    for (const r of v.ponuka) {
      assert.ok(r.skilly.length >= 2 && r.skilly.length <= 4);
      assert.ok(r.skilly.every(x => x.hodnota >= 1 && x.hodnota <= 10));
      assert.ok(r.cena > 0 && r.plat > 0);
    }
  }
  rekruti.vygeneruj('andel', 40);
  const mena = db.prepare("SELECT meno FROM rekruti WHERE stav = 'ponuka'").all().map(r => r.meno);
  assert.equal(new Set(mena).size, mena.length, 'mená sa neopakujú');
  assert.ok(mena.every(m => !data.npc.some(n => n.meno === m)), 'žiadne meno unikátnej postavy');
});

test('najatie: cena, limit, nedá sa najať dvakrát', () => {
  const p = na(novaPostava(), 'florenc', 5);
  const r = rekruti.prehlad(p).ponuka[0];
  assert.match(rekruti.najmi(p, r.id).chyba, /stojí/);
  const q = na(p, 'florenc', 2000);
  assert.ok(rekruti.najmi(q, r.id).ok);
  assert.equal(postava.nacitaj(p.hrac_id).naboje, 2000 - r.cena);
  const iny = na(novaPostava(), 'florenc');
  assert.match(rekruti.najmi(iny, r.id).chyba, /už nie je/);
  rekruti.vygeneruj('florenc', 10);
  while (rekruti.moji(p.hrac_id).length < data.rekruti.maxNajatych) najmiPrveho(p);
  assert.match(rekruti.najmi(postava.nacitaj(p.hrac_id), rekruti.prehlad(p).ponuka[0].id).chyba, /neuživíš/);
});

test('plat a lojalita: zaplatené dni zvyšujú lojalitu, výroba podľa skillu', () => {
  const p = na(novaPostava(), 'kacerov', 1000);
  const id = najmiPrveho(p);
  assert.ok(rekruti.prirad(postava.nacitaj(p.hrac_id), id, 'zber').ok);
  const pred = rekruti.nacitaj(id);
  posunDni(id, 1);
  rekruti.dopocitaj(p.hrac_id);
  const po = rekruti.nacitaj(id);
  assert.equal(po.lojalita, Math.min(100, pred.lojalita + data.rekruti.lojalita.zaplateny));
  assert.equal(postava.nacitaj(p.hrac_id).naboje, 1000 - pred.cena - pred.plat);
  const zber = Object.keys(data.npcPravidla.prace.zber.produkcia);
  assert.ok(inventar.riadky(p.hrac_id).some(x => x.miesto === 'sklad' && zber.includes(x.definicia)), 'zber niečo priniesol');
  rekruti.dopocitaj(p.hrac_id);
  assert.equal(rekruti.nacitaj(id).lojalita, po.lojalita, 'ten istý deň sa nezaplatí dvakrát');
});

test('nízka lojalita: bez platu odíde alebo prebehne, krádež', () => {
  const povodne = crypto.randomInt;
  try {
    crypto.randomInt = (a, b) => (b === undefined ? 0 : a);   // každá šanca padne
    const p = na(novaPostava(), 'andel', 1000);
    const id = najmiPrveho(p);
    db.prepare('UPDATE postavy SET naboje = 0 WHERE hrac_id = ?').run(p.hrac_id);
    db.prepare('UPDATE rekruti SET lojalita = 25 WHERE id = ?').run(id);
    posunDni(id, 1);
    rekruti.dopocitaj(p.hrac_id);
    assert.equal(rekruti.nacitaj(id).stav, 'prebehol', '25 − 20 = 5 → prebehne');
    assert.notEqual(rekruti.nacitaj(id).stanica, 'andel');
    const q = na(novaPostava(), 'andel', 1000);
    const id2 = najmiPrveho(q);
    db.prepare('UPDATE rekruti SET lojalita = 16 WHERE id = ?').run(id2);
    db.prepare('UPDATE postavy SET naboje = 500 WHERE hrac_id = ?').run(q.hrac_id);
    posunDni(id2, 1);
    rekruti.dopocitaj(q.hrac_id);
    assert.ok(postava.nacitaj(q.hrac_id).naboje < 500 - rekruti.nacitaj(id2).plat, 'ukradol náboje');
    assert.equal(rekruti.nacitaj(id2).stav, 'odisiel');
  } finally { crypto.randomInt = povodne; }
});

test('práca pre stanicu: stráž zvýši bezpečnosť domovskej stanice, strop', () => {
  const p = na(novaPostava(), 'hlavni_nadrazi', 3000);
  const pred = sprava.prehlad(p).hodnoty.find(h => h.id === 'bezpecnost').ciel;
  const id = najmiPrveho(p);
  assert.ok(rekruti.prirad(postava.nacitaj(p.hrac_id), id, 'straz').ok);
  const po = sprava.prehlad(postava.nacitaj(p.hrac_id)).hodnoty.find(h => h.id === 'bezpecnost').ciel;
  assert.ok(po > pred, `bezpečnosť ${pred} → ${po}`);
  db.prepare("UPDATE postavy SET obcan = NULL WHERE hrac_id = ?").run(p.hrac_id);
  const id2 = najmiPrveho(postava.nacitaj(p.hrac_id));
  assert.match(rekruti.prirad(postava.nacitaj(p.hrac_id), id2, 'straz').chyba, /občan/);
});

test('výprava: jeden sprievod, bonus špecializácie, pri prehre zranenie alebo smrť', () => {
  const p = na(novaPostava(), 'florenc', 3000);
  const a = najmiPrveho(p), b = najmiPrveho(p);
  rekruti.prirad(postava.nacitaj(p.hrac_id), a, 'sprievod');
  rekruti.prirad(postava.nacitaj(p.hrac_id), b, 'sprievod');
  assert.equal(rekruti.nacitaj(a).praca, 'odpocinok', 'sprievod môže byť len jeden');
  assert.ok(require('../server/logika/npc').bonusSpolocnika(p.hrac_id), 'bonus z rekruta');
  const povodne = crypto.randomInt;
  try {
    crypto.randomInt = (x, y) => (y === undefined ? 0 : x);
    assert.match(rekruti.poPrieskume(p.hrac_id, 'prehra'), /padol/);
    assert.equal(rekruti.nacitaj(b).stav, 'mrtvy');
  } finally { crypto.randomInt = povodne; }
});

test('dopĺňanie za čas: ponuka sa doplní, starí čakatelia odídu', () => {
  rekruti.doplnPonuku('kacerov');
  db.prepare("UPDATE rekruti SET stav = 'odisiel' WHERE stanica = 'kacerov' AND stav = 'ponuka'").run();
  db.prepare("UPDATE udrzba SET cas = cas - ? WHERE kluc = 'rekruti:kacerov'").run(40 * HODINA);
  const povodne = crypto.randomInt;
  try { crypto.randomInt = (x, y) => (y === undefined ? 0 : x); rekruti.doplnPonuku('kacerov'); } finally { crypto.randomInt = povodne; }
  assert.equal(rekruti.ponukaStanice('kacerov').length, rekruti.cielPonuky('kacerov'));
  assert.equal(rekruti.doplnPonuku('kacerov'), 0, 'bez uplynutého času nič');
});

test('hodinová údržba: prepočíta stanice, doplní rekrutov, strhne platy; populácia pod minimom rastie', () => {
  const udrzba = require('../server/logika/udrzba');
  const p = na(novaPostava(), 'andel', 2000);
  const id = najmiPrveho(p);
  posunDni(id, 1);
  const v = udrzba.spusti();
  assert.equal(v.stanice, data.stanice.filter(x => !x.kostra).length);
  assert.ok(v.hraci >= 1);
  assert.ok(rekruti.nacitaj(id).mzda_cas > rekruti.nacitaj(id).od - DEN, 'plat strhnutý');
  // Vlastné limity stanice z konfigurácie.
  data.rekruti.ponuka.stanice.andel = { min: 6, max: 6 };
  assert.equal(rekruti.cielPonuky('andel'), 6);
  delete data.rekruti.ponuka.stanice.andel;
  // Populácia pod minimom: pribúdajú prisťahovalci.
  db.prepare("UPDATE sprava_stanice SET obyvatelia = 100, cas = cas - ? WHERE stanica = 'kacerov'").run(48 * HODINA);
  sprava.aktualizuj('kacerov');
  assert.ok(sprava.nacitajRiadok('kacerov').obyvatelia > 100);
});
