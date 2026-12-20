// Simulácia vyváženia: 40 prieskumov pre každé povolanie a dĺžku. Spustenie: npm run simulacia
const os = require('os'), path = require('path');
const SUBOR = path.join(os.tmpdir(), 'metro2035-simulacia.db');
process.env.DB_SUBOR = SUBOR;
for (const k of ['', '-wal', '-shm']) require('fs').rmSync(SUBOR + k, { force: true });
const { db, novaPostava, postava } = require('../test/pomocnik');
const prieskum = require('../server/logika/prieskum');
const boj = require('../server/logika/boj');
const obchod = require('../server/logika/obchod');
const inventar = require('../server/logika/inventar');
for (const pov of ['vojak', 'technik', 'medik', 'stalker']) for (const dlzka of ['kratky', 'stredny']) {
  const p0 = novaPostava({ povolanie: pov });
  const id = p0.hrac_id;
  let vyhry = 0, prehry = 0, utek = 0, levelPri = null, naboje = [];
  for (let i = 1; i <= 40; i++) {
    let p = postava.nacitaj(id);
    db.prepare('UPDATE postavy SET zivoty = ?, zraneny_do = 0, krvacanie = 0 WHERE hrac_id = ?').run(postava.statistiky(p).maxZivoty, id); // počkal na regeneráciu
    p = postava.nacitaj(id);
    const z = prieskum.zacni(p, dlzka); if (z.chyba) { console.log('chyba', z.chyba); break; }
    db.prepare("UPDATE aktivity SET koniec = 0 WHERE hrac_id = ? AND stav='prebieha'").run(id);
    prieskum.vyhodnot(postava.nacitaj(id));
    for (let k = 0; k < 6; k++) {
      const a = db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? ORDER BY id DESC").get(id);
      if (a.stav === 'udalost') { const pr = prieskum.prehlad(postava.nacitaj(id)); const best = pr.udalost.volby.filter(v => v.sance).sort((x, y) => y.sance.uspech - x.sance.uspech)[0] || pr.udalost.volby[0]; prieskum.udalost(postava.nacitaj(id), best.index); }
      else if (a.stav === 'boj') { const hp0 = postava.nacitaj(id).zivoty; const r = boj.akcia(id, { typ: 'auto' }); globalThis.hp = (globalThis.hp||[]); globalThis.hp.push(hp0 - postava.nacitaj(id).zivoty); const k2 = r.koniec?.koniec; if (k2 === 'vyhra') vyhry++; else if (k2 === 'prehra') prehry++; else utek++; }
      else break;
    }
    // predaj surovín
    p = postava.nacitaj(id);
    for (const r of inventar.riadky(id).filter(r => r.miesto === 'batoh' && inventar.def(r.definicia).kategoria === 'suroviny')) obchod.predaj(p, r.id, r.mnozstvo);
    p = postava.nacitaj(id);
    if (!levelPri && postava.uroven(p.xp) >= 2) levelPri = i;
    if (i % 10 === 0) naboje.push(p.naboje);
  }
  const p = postava.nacitaj(id);
  console.log(pov.padEnd(8), dlzka.padEnd(8), 'úroveň', postava.uroven(p.xp), 'xp', p.xp, 'lvl2 po', levelPri, 'náboje po 10/20/30/40:', naboje.join('/'), 'boje V/P/U', vyhry, prehry, utek, 'priem. strata HP', Math.round(globalThis.hp.reduce((a,b)=>a+b,0)/Math.max(1,globalThis.hp.length))); globalThis.hp=[];
}
