// Rozloženia miest v tuneloch a úkryt hráča (postavenie, zastávka na ceste, skrýša, odpočinok, vylepšenie, vykradnutie, opustenie).
const test = require('node:test');
const assert = require('node:assert');
const { db, data, postava, novaPostava } = require('./pomocnik');
const cesta = require('../server/logika/cesta');
const MN = require('../server/logika/miestnost');
const UK = require('../server/logika/ukryt');
const inventar = require('../server/logika/inventar');
const cas = require('../server/logika/cas');

const q = p => postava.nacitaj(p.hrac_id);
const akt = p => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova'").get(p.hrac_id);
const uprav = (p, f) => { const a = akt(p), d = JSON.parse(a.data); f(d); db.prepare('UPDATE aktivity SET data = ? WHERE id = ?').run(JSON.stringify(d), a.id); };
const kBodu = p => { db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND typ = 'cesta' AND stav = 'prebieha'").run(p.hrac_id); return cesta.dalej(q(p)); };
const daj = (p, veci) => { for (const [id, n] of Object.entries(veci)) inventar.pridaj(p.hrac_id, id, n); };
const cena1 = () => data.ukryt.urovne[0].cena;

test('každé rozloženie sa dá vygenerovať: vchod, štart, schránky na miestach S, všetko dosiahnuteľné', () => {
  const cfg = data.cesta.typy.find(t => t.id === 'odbocka').mriezka;
  for (const r of Object.values(data.miestnosti.rozlozenia).flat()) {
    for (let i = 0; i < 5; i++) {
      const m = MN.generuj(cfg, [['Debna', '📦']], { nepriatel: 'potkan', pocet: 1 }, r);
      assert.ok(m.hrac, `${r.id}: má štart`);
      assert.ok(m.schranky.length >= 1, `${r.id}: má schránku`);
      for (const s of m.schranky) assert.ok(r.mapa[s.y][s.x] === 'S', `${r.id}: schránka je na mieste S`);
      for (const s of m.schranky) {
        const sused = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [s.x + a, s.y + b]).find(([x, y]) => '.~=U'.includes(m.mapa[y]?.[x]));
        if (sused) { const z = { ...m, straz: null }; assert.ok(MN.trasa(z, sused), `${r.id}: k schránke sa dá dôjsť`); }
      }
      assert.equal(m.ukrytMiesto ? 'U' : null, r.mapa.join('').includes('U') ? 'U' : null);
    }
  }
});

test('úkryt: postavenie v odbočke, zastávka na ďalšej ceste, skrýša, odpočinok, vylepšenie, opustenie', () => {
  const p = novaPostava();
  db.prepare("UPDATE postavy SET stanica = 'andel', naboje = 1000, zivoty = 200 WHERE hrac_id = ?").run(p.hrac_id);
  assert.ok(cesta.zacni(q(p), 'karlovo_namesti').ok);
  uprav(p, d => { d.body = [{ typ: 'odbocka', miesto: 1 }, { typ: 'ticho', text: 'x' }]; });
  kBodu(p);
  assert.ok(cesta.volba(q(p), 'preskumat').ok);
  // Vynútime rozloženie s miestom na úkryt a bez stráží.
  uprav(p, d => { d.miestnost = { ...MN.generuj(data.cesta.typy.find(t => t.id === 'odbocka').mriezka, [['Debna', '📦']], null, data.rozlozeniaPodlaId.servis_sachta), lokalita: 'servis', nazov: 'Servisná chodba', otvorene: 0 }; });
  const m = JSON.parse(akt(p).data).miestnost;
  assert.match(cesta.miestnost(q(p), { akcia: 'ukryt' }).chyba, /označenom/);
  const pri = [[1, 0], [0, -1], [0, 1], [-1, 0]].map(([a, b]) => [m.ukrytMiesto[0] + a, m.ukrytMiesto[1] + b]).find(([x, y]) => '.~=U'.includes(m.mapa[y]?.[x])) || m.ukrytMiesto;
  assert.ok(cesta.miestnost(q(p), { akcia: 'chod', x: pri[0], y: pri[1] }).ok);
  const mal = Object.fromEntries(Object.keys(cena1().suroviny).map(id => [id, inventar.pocet(p.hrac_id, id)]));
  daj(p, Object.fromEntries(Object.entries(cena1().suroviny).map(([id, n]) => [id, Math.max(0, n - mal[id])])));
  const pred = q(p).naboje;
  const r = cesta.miestnost(q(p), { akcia: 'ukryt' });
  assert.ok(r.ok, r.chyba);
  assert.equal(q(p).naboje, pred - cena1().naboje);
  for (const [id, n] of Object.entries(cena1().suroviny)) assert.equal(inventar.pocet(p.hrac_id, id), Math.max(0, mal[id] - n), 'suroviny sa minuli');
  assert.match(cesta.miestnost(q(p), { akcia: 'ukryt' }).chyba, /už máš/, 'druhý úkryt nie');
  // Dokončenie cesty.
  assert.ok(cesta.miestnost(q(p), { akcia: 'chod', x: m.vchod[0] + 1, y: m.vchod[1] }).ok);
  assert.ok(cesta.miestnost(q(p), { akcia: 'odist' }).ok);
  kBodu(p); cesta.volba(q(p), 'dalej'); kBodu(p);
  assert.equal(q(p).stanica, 'karlovo_namesti');
  // Cesta späť tým istým tunelom: úkryt je zastávka.
  assert.ok(cesta.zacni(q(p), 'andel').ok);
  const body = JSON.parse(akt(p).data).body;
  const i = body.findIndex(b => b.typ === 'ukryt');
  assert.ok(i >= 0, 'úkryt je medzi zastávkami');
  uprav(p, d => { d.body = d.body.map(b => (b.typ === 'ukryt' ? b : { typ: 'ticho', text: 'x' })); });
  for (let k = 0; k < i; k++) { kBodu(p); cesta.volba(q(p), 'dalej'); }
  kBodu(p);
  const v = cesta.prehlad(q(p)).aktivna.aktualny;
  assert.equal(v.typ, 'ukryt');
  // Skrýša: veci do úkrytu a späť, nevidno ich v inventári.
  inventar.pridaj(p.hrac_id, 'textil', 5);
  const riadok = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND definicia = 'textil' AND miesto = 'batoh'").get(p.hrac_id);
  assert.ok(cesta.skrysa(q(p), { predmet: riadok.id, kam: 'ukryt', mnozstvo: 3 }).ok);
  assert.equal(inventar.pocet(p.hrac_id, 'textil', 'ukryt'), 3);
  assert.equal(inventar.prehlad(p.hrac_id).batoh.filter(x => x.definicia === 'textil').reduce((n, x) => n + x.mnozstvo, 0), 2);
  assert.ok(!inventar.prehlad(p.hrac_id).sklad.some(x => x.definicia === 'textil'), 'skrýša nie je sklad');
  const vSkryse = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'ukryt'").get(p.hrac_id);
  assert.ok(inventar.presun(p.hrac_id, vSkryse.id, 'batoh', 1, 999).chyba, 'zo skrýše len v úkryte');
  assert.ok(cesta.skrysa(q(p), { predmet: vSkryse.id, kam: 'batoh', mnozstvo: 1 }).ok);
  // Odpočinok: lieči, potom čakanie.
  db.prepare('UPDATE postavy SET zivoty = 5, krvacanie = 1 WHERE hrac_id = ?').run(p.hrac_id);
  assert.ok(cesta.volba(q(p), 'odpocinok').ok);
  assert.ok(q(p).zivoty > 5);
  assert.equal(q(p).krvacanie, 0);
  assert.ok(cesta.volba(q(p), 'odpocinok').chyba, 'odpočinok má čakanie');
  // Vylepšenie.
  assert.ok(cesta.volba(q(p), 'vylepsit').chyba, 'bez surovín nie');
  daj(p, data.ukryt.urovne[1].cena.suroviny);
  assert.ok(cesta.volba(q(p), 'vylepsit').ok);
  assert.equal(UK.mojeUkryty(p.hrac_id)[0].uroven, 2);
  // Opustenie: len s prázdnou skrýšou.
  assert.ok(cesta.volba(q(p), 'opustit').chyba);
  const zvysok = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'ukryt'").get(p.hrac_id);
  assert.ok(cesta.skrysa(q(p), { predmet: zvysok.id, kam: 'batoh' }).ok);
  assert.ok(cesta.volba(q(p), 'opustit').ok);
  assert.equal(UK.mojeUkryty(p.hrac_id).length, 0);
});

test('vykradnutie skrýše po dlhej neprítomnosti (bez ochrany)', () => {
  const p = novaPostava();
  const t = cas.teraz();
  const id = db.prepare("INSERT INTO ukryty (hrac_id, z, do_stanice, rozlozenie, nazov, uroven, vytvorene, navsteva) VALUES (?, 'andel', 'karlovo_namesti', 'servis_sachta', 'Test', 1, ?, ?)").run(p.hrac_id, t, t - cas.svetMinut(1440 * 30)).lastInsertRowid;
  inventar.pridaj(p.hrac_id, 'textil', 10, 'ukryt');
  const kocky = require('../server/logika/kocky'), povodne = kocky.sanca;
  kocky.sanca = () => true;
  try { assert.match(UK.navsteva(p.hrac_id, UK.nacitaj(p.hrac_id, id)), /vykradol/); } finally { kocky.sanca = povodne; }
  assert.equal(inventar.pocet(p.hrac_id, 'textil', 'ukryt'), 6);
  assert.equal(UK.navsteva(p.hrac_id, UK.nacitaj(p.hrac_id, id)), null, 'hneď znova už nie');
});

test('vybavenie úkrytu: stavanie na voľnú podlahu, limit podľa úrovne, vylepšenie a účinky', () => {
  const p = novaPostava();
  db.prepare('UPDATE postavy SET naboje = 2000 WHERE hrac_id = ?').run(p.hrac_id);
  const t = cas.teraz();
  const id = db.prepare("INSERT INTO ukryty (hrac_id, z, do_stanice, rozlozenie, nazov, uroven, vytvorene, navsteva) VALUES (?, 'andel', 'karlovo_namesti', 'servis_sachta', 'Test', 1, ?, ?)").run(p.hrac_id, t, t).lastInsertRowid;
  const u = () => UK.nacitaj(p.hrac_id, id);
  const vsetko = {};
  for (const k of data.ukryt.vybavenie) for (const ur of k.urovne) for (const [s, n] of Object.entries(ur.cena.suroviny)) vsetko[s] = (vsetko[s] || 0) + n;
  daj(p, vsetko);
  const zaklad = UK.ucinky(u());
  assert.ok(UK.postavKus(q(p), u(), 'lozko', 0, 0).chyba, 'do steny nie');
  assert.ok(UK.postavKus(q(p), u(), 'lozko', 1, 5).chyba, 'na miesto úkrytu nie');
  assert.ok(UK.postavKus(q(p), u(), 'lozko', 2, 1).ok);
  assert.ok(UK.postavKus(q(p), u(), 'truhla', 2, 1).chyba, 'na obsadené pole nie');
  assert.ok(UK.postavKus(q(p), u(), 'lozko', 3, 1).chyba, 'dvakrát to isté nie');
  assert.ok(UK.postavKus(q(p), u(), 'ohnisko', 3, 1).chyba, 'ohnisko až od úrovne 2');
  assert.ok(UK.postavKus(q(p), u(), 'truhla', 3, 1).ok);
  assert.match(UK.postavKus(q(p), u(), 'pasca', 6, 1).chyba, /nezmestí/, 'úroveň 1 = najviac 2 kusy');
  const e = UK.ucinky(u());
  assert.equal(e.odpocinok.zivoty, zaklad.odpocinok.zivoty + 10);
  assert.equal(e.skrysaKg, zaklad.skrysaKg + 15);
  assert.ok(UK.vylepsiKus(q(p), u(), 'truhla').ok);
  assert.equal(UK.ucinky(u()).skrysaKg, zaklad.skrysaKg + 35);
  assert.ok(UK.vylepsiKus(q(p), u(), 'truhla').chyba, 'nad maximum nie');
  assert.ok(UK.presunKus(u(), 'truhla', 7, 1).ok);
  assert.ok(UK.zburatKus(u(), 'truhla').ok);
  assert.equal(UK.vybavenie(id).length, 1);
});
