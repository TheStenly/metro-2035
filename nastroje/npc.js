// Administrátorský nástroj pre unikátne NPC (zadanie NPC §19 – zásah správcu). Spúšťa sa z príkazového riadku:
//   npm run npc -- zoznam              všetky postavy: stav, kde sú, komu pracujú
//   npm run npc -- historia            posledných 30 udalostí histórie sveta
//   npm run npc -- ozivit ID           vráti mŕtvu alebo nezvestnú postavu (zapíše sa do histórie s vysvetlením)
//   npm run npc -- zabit ID            trvalá smrť postavy so všetkými následkami (napr. po príbehovej udalosti)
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
} else {
  console.log('Príkazy: zoznam | historia | ozivit ID | zabit ID');
}
