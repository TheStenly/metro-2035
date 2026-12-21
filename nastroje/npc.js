// Administrátorský nástroj pre unikátne NPC (zadanie NPC §19 – zásah správcu). Spúšťa sa z príkazového riadku:
//   npm run npc -- zoznam              všetky postavy: stav, kde sú, komu pracujú
//   npm run npc -- historia            posledných 30 udalostí histórie sveta
//   npm run npc -- ozivit ID           vráti mŕtvu alebo nezvestnú postavu (zapíše sa do histórie s vysvetlením)
//   npm run npc -- zabit ID            trvalá smrť postavy so všetkými následkami (napr. po príbehovej udalosti)
//   npm run npc -- udrzba              spustí hodinovú údržbu hneď (stanice, dopĺňanie rekrutov, platy)
//   npm run npc -- doplnit [STANICA]   doplní ponuku rekrutov na cieľový počet (všetky stanice alebo jednu)
//   npm run npc -- rekruti STANICA N   vygeneruje presne N nových rekrutov na stanicu
//   npm run npc -- limity              limity a rýchlosť dopĺňania pre každú stanicu (nastavenie: data/npc/rekruti.json)
//   npm run npc -- umrtia              prehľad úmrtí (unikátne postavy aj rekruti)
//   npm run npc -- obyvatelia [STANICA] bežní obyvatelia: bez stanice počty (žijúci / cieľ podľa populácie), so stanicou celá kartotéka
//   npm run npc -- pristahuj STANICA N   pošle na stanicu N nových ľudí (aj populáciu: N × 25 obyvateľov)
//   npm run npc -- odisli [STANICA]       kto odišiel alebo zomrel (posledných 30)
// Pozor: smrť unikátnej postavy má byť trvalá. Oživenie použi len pri chybe hry alebo s vierohodným príbehom.

const db = require('../server/db');
const data = require('../server/data');
const npc = require('../server/logika/npc');

const [prikaz, id] = process.argv.slice(2);
const najdi = () => {
  const n = data.npcPodlaId[id];
  if (!n) { console.log(`Postava "${id}" neexistuje. Id nájdeš príkazom: npm run npc -- zoznam`); process.exit(1); }
  return n;
};

if (prikaz === 'zoznam') {
  for (const n of data.npc) {
    const s = npc.stavNpc(n.id);
    const sp = db.prepare('SELECT s.praca, h.meno FROM npc_spolocnici s JOIN hraci h ON h.id = s.hrac_id WHERE s.npc = ?').get(n.id);
    console.log(n.id.padEnd(22), s.stav.padEnd(8), String(s.stanica || n.domov).padEnd(28), n.meno, sp ? `  → pracuje pre ${sp.meno} (${sp.praca})` : '');
  }
} else if (prikaz === 'historia') {
  for (const h of db.prepare('SELECT * FROM svet_historia ORDER BY id DESC LIMIT 30').all())
    console.log(new Date(h.cas).toLocaleString('sk-SK'), h.typ.padEnd(10), h.text);
} else if (prikaz === 'ozivit') {
  const n = najdi();
  db.transakcia(() => {
    db.prepare("UPDATE npc_stav SET stav = 'zivy', stanica = ? WHERE npc = ?").run(n.stanica, n.id);
    npc.historia('navrat', n.id, null, `${n.meno} sa vrátil(a) medzi ľudí. (zásah správcu hry)`);
  });
  console.log(`${n.meno} je späť na stanici ${n.stanica || n.domov}.`);
} else if (prikaz === 'zabit') {
  const n = najdi();
  db.transakcia(() => npc.zabi(n.id, null, `${n.meno} zomrel(a). (zásah správcu hry)`));
  console.log(`${n.meno} je mŕtvy/mŕtva. Následky (nálada blízkych, zlyhané úlohy) sa uplatnili.`);
} else if (prikaz === 'udrzba') {
  const v = require('../server/logika/udrzba').spusti();
  console.log(`Stanice: ${v.stanice}, noví rekruti: ${v.noviRekruti}, hráči s najatými ľuďmi: ${v.hraci}.`, v.spravy.join(' '));
} else if (prikaz === 'doplnit') {
  const rekruti = require('../server/logika/rekruti');
  for (const s of data.stanice.filter(x => !id || x.id === id)) {
    let n = 0;
    db.transakcia(() => { while (rekruti.ponukaStanice(s.id).length < rekruti.cielPonuky(s.id)) { rekruti.generuj(s.id); n++; } });
    console.log(`${s.nazov}: doplnených ${n}, v ponuke ${rekruti.ponukaStanice(s.id).length}.`);
  }
} else if (prikaz === 'rekruti') {
  const n = Number(process.argv[4]);
  if (!data.stanicePodlaId[id] || !(n > 0)) { console.log('Použitie: npm run npc -- rekruti STANICA POČET'); process.exit(1); }
  require('../server/logika/rekruti').vygeneruj(id, n);
  console.log(`Vygenerovaných ${n} rekrutov na stanici ${data.stanicePodlaId[id].nazov}.`);
} else if (prikaz === 'limity') {
  const rekruti = require('../server/logika/rekruti'), sprava = require('../server/logika/sprava');
  console.log('stanica'.padEnd(16), 'obyv.', 'cieľ ponuky', 'v ponuke', 'najatí', 'šanca/h');
  for (const s of data.stanice) {
    const najati = db.prepare("SELECT COUNT(*) n FROM rekruti WHERE stanica = ? AND stav = 'najaty'").get(s.id).n;
    console.log(s.id.padEnd(16), String(sprava.nacitajRiadok(s.id).obyvatelia).padEnd(5), String(rekruti.cielPonuky(s.id)).padEnd(11), String(rekruti.ponukaStanice(s.id).length).padEnd(8), String(najati).padEnd(6), (rekruti.sancaDoplnenia(s.id) * 100).toFixed(0) + ' %');
  }
  console.log('\nNastavenie: data/npc/rekruti.json (ponuka, doplnanie, obyvatelia, maxNajatych, lojalita, cena).');
} else if (prikaz === 'umrtia') {
  for (const h of db.prepare("SELECT * FROM svet_historia WHERE typ = 'smrt' ORDER BY id DESC LIMIT 50").all())
    console.log(new Date(h.cas).toLocaleString('sk-SK'), h.text);
  const r = db.prepare("SELECT stav, COUNT(*) n FROM rekruti WHERE stav IN ('mrtvy', 'odisiel', 'prebehol') GROUP BY stav").all();
  console.log('Rekruti spolu:', r.map(x => `${x.stav} ${x.n}`).join(', ') || 'žiadne straty');
} else if (prikaz === 'obyvatelia') {
  const O = require('../server/logika/obyvatelia'), sprava = require('../server/logika/sprava');
  if (!id) {
    for (const s of data.stanice) if (sprava.konfig(s.id)) {
      sprava.aktualizuj(s.id);
      console.log(`${s.nazov.padEnd(24)} žije ${String(O.riadky(s.id).length).padStart(3)}  (cieľ ${O.ciel(s.id)} pri ${sprava.nacitajRiadok(s.id).obyvatelia} obyvateľoch)`);
    }
    const st = db.prepare('SELECT stav, COUNT(*) n FROM obyvatelia GROUP BY stav').all();
    console.log('Spolu:', st.map(x => `${x.stav} ${x.n}`).join(', '));
  } else {
    if (!data.stanicePodlaId[id]) { console.log(`Stanica "${id}" neexistuje.`); process.exit(1); }
    for (const o of O.riadky(id)) console.log(`\n${o.meno}, ${o.vek} r. – ${o.povolanie}${o.funkcia ? ` [${o.funkcia}]` : ''} (${o.zdroj})\n  ${o.pribeh}\n  „${o.veta}“\n  Tajomstvo: ${o.tajomstvo}${o.zaznamy.map(z => `\n  • ${z.text}`).join('')}`);
  }
} else if (prikaz === 'pristahuj') {
  const n = Number(process.argv[4]);
  if (!data.stanicePodlaId[id] || !(n > 0)) { console.log('Použitie: npm run npc -- pristahuj STANICA POCET'); process.exit(1); }
  const novi = require('../server/logika/obyvatelia').pristahuj(id, n);
  for (const o of novi) console.log(`+ ${o.meno}, ${o.vek} r. – ${o.povolanie}`);
  console.log(`Prisťahovaných: ${novi.length}.`);
} else if (prikaz === 'odisli') {
  const r = id ? db.prepare("SELECT * FROM obyvatelia WHERE stav IN ('odisiel', 'mrtvy') AND domov = ? ORDER BY koniec DESC LIMIT 30").all(id)
    : db.prepare("SELECT * FROM obyvatelia WHERE stav IN ('odisiel', 'mrtvy') ORDER BY koniec DESC LIMIT 30").all();
  for (const o of r) console.log(`${new Date(o.koniec).toLocaleString('sk-SK')}  ${o.stav === 'mrtvy' ? '✝' : '→'} ${o.meno} (${data.stanicePodlaId[o.domov]?.nazov})`);
  if (!r.length) console.log('Nikto zatiaľ neodišiel ani nezomrel.');
} else {
  console.log('Príkazy: zoznam | historia | ozivit ID | zabit ID | udrzba | doplnit [STANICA] | rekruti STANICA N | limity | umrtia | obyvatelia [STANICA] | pristahuj STANICA N | odisli [STANICA]');
}
