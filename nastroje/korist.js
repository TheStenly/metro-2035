// Administrátorský nástroj pre looting (looting §15). Spúšťa sa z príkazového riadku:
//   npm run korist -- report            prehľad lokalít: koľko sa nájde, rarity, hodnota (simulácia 2000 nálezov)
//   npm run korist -- csv               export všetkých predmetov do predmety.csv (otvorí sa v Exceli)
//   npm run korist -- unikaty           koľko unikátov je vo svete
//   npm run korist -- nalezy            posledné vzácne nálezy (kronika)
//   npm run korist -- daj MENO PREDMET [POCET]   dá hráčovi predmet do skladu (zapíše sa do denníka)
//   npm run korist -- obnov             obnoví vyčerpanie všetkých miest (napr. po veľkej udalosti)
// Report beží nad dočasnou databázou, takže neovplyvní hru (unikáty sa nerezervujú naostro).

const fs = require('fs');
const path = require('path');
const prikaz = process.argv[2];
if (prikaz === 'report') process.env.DB_SUBOR = path.join(require('os').tmpdir(), `metro-report-${process.pid}.db`);

const db = require('../server/db');
const data = require('../server/data');
const loot = require('../server/logika/loot');

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + ' %' : '–');

function report() {
  const N = 2000;
  console.log(`Simulácia ${N} nálezov v každej lokalite (plný výnos, bez bonusov):\n`);
  console.log('lokalita'.padEnd(16), 'kusov/nález'.padStart(11), 'náboje'.padStart(7), 'hodnota'.padStart(8), '  ' + data.rarity.map(r => r.nazov.slice(0, 8).padStart(9)).join(''));
  for (const L of data.lokality) {
    let kusy = 0, naboje = 0, hodnota = 0;
    const rar = Object.fromEntries(data.rarity.map(r => [r.id, 0]));
    for (let i = 0; i < N; i++) {
      const g = loot.generuj(L.id);
      naboje += g.naboje;
      for (const k of g.polozky) {
        kusy++; rar[k.rarita]++;
        hodnota += data.predmetyPodlaId[k.definicia].cena * k.n;
      }
    }
    db.prepare('DELETE FROM unikaty').run();
    console.log(L.id.padEnd(16), (kusy / N).toFixed(2).padStart(11), (naboje / N).toFixed(1).padStart(7), (hodnota / N).toFixed(0).padStart(8),
      '  ' + data.rarity.map(r => pct(rar[r.id], kusy).padStart(9)).join(''));
  }
  console.log('\nHodnota = priemerná obchodná hodnota predmetov z jedného nálezu (bez zohľadnenia stavu).');
  fs.rmSync(process.env.DB_SUBOR, { force: true });
}

function csv() {
  const st = ['id', 'nazov', 'kategoria', 'podkategoria', 'povod', 'rarita', 'cena', 'zberatelska', 'vaha', 'objem', 'slot', 'lokality', 'lenLokality', 'unikatny', 'maxVoSvete', 'vyrobca', 'popis', 'pribeh', 'subor'];
  const bunka = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const riadky = data.predmety.map(p => st.map(k => bunka(k === 'lokality' ? (p.lokality || []).join(', ') : k === 'subor' ? p._subor : p[k])).join(';'));
  fs.writeFileSync('predmety.csv', '\ufeff' + [st.join(';'), ...riadky].join('\r\n'));
  console.log(`Zapísaných ${data.predmety.length} predmetov do predmety.csv`);
}

function unikaty() {
  for (const p of data.predmety.filter(x => x.unikatny)) console.log(`${p.nazov.padEnd(36)} ${loot.unikatovVoSvete(p.id)} / ${p.maxVoSvete}`);
}

function nalezy() {
  for (const n of loot.posledneNalezy(30)) {
    const d = data.predmetyPodlaId[n.definicia];
    console.log(new Date(n.cas).toLocaleString('sk-SK'), (n.meno || '?').padEnd(14), (d?.nazov || n.definicia).padEnd(36), n.rarita.padEnd(13), n.stanica || '', n.miesto || '');
  }
}

function daj(meno, id, pocet = 1) {
  const h = db.prepare('SELECT id FROM hraci WHERE meno = ?').get(meno);
  if (!h) return console.log('Hráč neexistuje.');
  if (!data.predmetyPodlaId[id]) return console.log('Predmet neexistuje.');
  const inventar = require('../server/logika/inventar');
  db.transakcia(() => {
    if (data.predmetyPodlaId[id].unikatny) loot.rezervujUnikat(id, Number(pocet));
    inventar.pridaj(h.id, id, Number(pocet), 'sklad', 'bezne', { nalez: { kde: 'dar správcu hry' } });
    require('../server/logika/postava').zapisDennik(h.id, `Správca hry ti dal: ${pocet}× ${data.predmetyPodlaId[id].nazov} (v sklade).`);
  });
  console.log('Hotovo.');
}

function obnov() {
  const n = db.prepare('DELETE FROM miesta').run().changes;
  console.log(`Obnovených ${n} miest.`);
}

const prikazy = { report, csv, unikaty, nalezy, daj: () => daj(...process.argv.slice(3)), obnov };
if (!prikazy[prikaz]) console.log('Použitie: npm run korist -- report | csv | unikaty | nalezy | daj MENO PREDMET [POCET] | obnov');
else prikazy[prikaz]();
