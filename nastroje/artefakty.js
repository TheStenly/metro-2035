// Vytvorí prehľad anomálií a artefaktov z dát: docs/ARTEFAKTY.md (aj s návodom, ako pridať nové).
//   npm run artefakty
// Server pri štarte kontroluje dáta – ak niečo pokazíš, napíše presne čo a kde.
const fs = require('fs'), path = require('path');
const data = require('../server/data');
const { popisEfektu } = require('../server/logika/artefakty');

const AN = data.anomalie, T = AN.triedy;
const art = data.predmety.filter(p => p.kategoria === 'artefakty');
const r = [];
r.push('# Anomálie a artefakty', '',
  '> Tento súbor sa **vytvára automaticky** príkazom `npm run artefakty`. Neupravuj ho ručne – zmeny rob v dátach a príkaz spusti znova.', '',
  `V hre je **${art.length} artefaktov**, **${AN.anomalie.length} anomálií** a **${AN.zony.length} anomálnych zón**.`, '');

r.push('## Ako pridať alebo upraviť', '',
  '| Čo | Súbor | Pole |', '|---|---|---|',
  '| Artefakt (meno, efekty, cena, žiarenie) | `data/predmety/artefakty.json` | `predmety` |',
  '| Kde artefakt vzniká a ako často | `data/anomalie.json` | `zony[].artefakty` (`id`, `vaha`, voliteľne `podmienka`: `{"noc": true}`, `{"burka": true}`) |',
  '| Anomália (meno, poškodenie, DC, radiácia) | `data/anomalie.json` | `anomalie` |',
  '| Anomálna zóna | `data/anomalie.json` | `zony` + miesto v prieskume stanice (`data/stanice/stanice.json`, `prieskum.miesta`: `{"typ": "anomalia", "nazov": "…", "vaha": 0, "anomalia": "id_zony"}`) |',
  '| Schopnosť artefaktu | `data/pravidla/boj.json` | `schopnosti` (typ musí poznať boj – nové typy treba doprogramovať) |',
  '| Synergie a konflikty | `data/anomalie.json` | `synergie`, `konflikty` |',
  '| Radiácia, búrka, sloty | `data/anomalie.json` | `radiacia`, `burka`, `maxSlotov` |',
  '| Obrázky | `public/obrazky/artefakty/<id>.png`, `public/obrazky/anomalie/<id>.png`, `public/obrazky/zony/<id>.png` | zoznam: `npm run obrazky` |', '',
  '**Pravidlá, ktoré server kontroluje:** artefakt má slot `artefakt`, aspoň jeden plus (zoznam `plus`) a aspoň jeden mínus; anomália, zóna, nepriatelia a schopnosti musia existovať; podzemná zóna potrebuje `obnovaHodin`, povrchová `poBurke`.', '',
  '### Vzor nového artefaktu', '', '```json', JSON.stringify({
    id: 'novy_artefakt', nazov: 'Nový artefakt', kategoria: 'artefakty', podkategoria: 'elektricka', povod: 'povojnovy', rarita: 'neobvykly',
    slot: 'artefakt', anomalia: 'elektricka', detektor: 1, vaha: 0.3, objem: 0.3, cena: 250, ikona: '🔹', lokality: [], lenLokality: true, recyklacia: {},
    efekt: { odolnost: { elektrina: 20 }, iniciativa: 1, hluk: 10, radiacia: 2 }, plus: ['odolnost', 'iniciativa'],
    popis: 'Čo hráč vidí na karte.', pribeh: 'Legenda o artefakte.', zivotnost: 100 }, null, 2), '```', '',
  '`detektor` = aká trieda detektora ho odhalí (0 bežné, 1 neobvyklé, 2 vzácne a epické, 3 legendárne). `plus` = ktoré efekty sú výhody (ostatné sú nevýhody).', '');
r.push('### Efekty, ktoré môžeš použiť', '', '| Kľúč | Význam |', '|---|---|',
  ...Object.entries(AN.efekty).map(([k, v]) => `| \`${k}\` | ${v.replace('{n}', 'n').replace('{typ}', 'typ').replace('{skill}', 'zručnosť')} |`),
  '| `schopnost` | id schopnosti z `boj.json` |', '',
  `Typy odolnosti: ${Object.entries(AN.odolnosti).map(([k, v]) => `\`${k}\` (${v})`).join(', ')}.`, '');

r.push('## Anomálie', '', '| | Anomália | Typ zásahu | Poškodenie | ☢ | DC |', '|---|---|---|---|---|---|',
  ...AN.anomalie.map(a => `| ${a.ikona} | **${a.nazov}** (\`${a.id}\`) | ${AN.odolnosti[a.typ]} | ${a.poskodenie.join('–')} | ${a.radiacia} | ${a.dc} |`), '');
r.push('## Zóny', '');
for (const z of AN.zony) {
  r.push(`### ${z.povrch ? '🏚️' : '🕳️'} ${z.nazov} (\`${z.id}\`)`, '', z.popis, '',
    `- Stanica: ${data.stanicePodlaId[z.stanica].nazov} · ${z.povrch ? 'povrch' : 'podzemie'} · nebezpečnosť ${'☠'.repeat(z.nebezpecnost)} · ☢ ${z.radiacia}`,
    `- Anomálie: ${z.anomalie.map(a => data.anomaliePodlaId[a].nazov).join(', ')}`,
    `- Obnova: ${z.povrch ? `po radiačnej búrke ${z.poBurke} ks` : `1 artefakt za ${z.obnovaHodin} herných hodín`}, najviac ${z.max}`,
    `- Strážcovia: ${z.strazcovia.map(s => data.nepriateliaPodlaId[s.nepriatel].nazov).join(', ')}`,
    `- Artefakty: ${z.artefakty.map(a => `${data.predmetyPodlaId[a.id].nazov} (váha ${a.vaha}${a.podmienka?.noc ? ', v noci' : ''}${a.podmienka?.burka ? ', po búrke' : ''})`).join(', ')}`, '');
}
r.push('## Artefakty', '');
for (const t of Object.keys(T)) {
  const zoz = art.filter(a => a.rarita === t);
  if (!zoz.length) continue;
  r.push(`### ${T[t]} (${zoz.length})`, '', '| | Artefakt | Anomália | Výhody | Nevýhody | Cena |', '|---|---|---|---|---|---|');
  for (const a of zoz) {
    const e = popisEfektu(a.efekt);
    r.push(`| ${a.ikona} | **${a.nazov}** (\`${a.id}\`) | ${data.anomaliePodlaId[a.anomalia].nazov} | ${e.filter(x => x.dobre).map(x => x.text).join('<br>')} | ${e.filter(x => !x.dobre).map(x => x.text).join('<br>')} | ${a.cena} |`);
  }
  r.push('');
}
r.push('## Synergie a konflikty', '', ...[...AN.synergie.map(x => ({ ...x, s: '✦' })), ...AN.konflikty.map(x => ({ ...x, s: '⚠' }))]
  .map(x => `- ${x.s} **${x.nazov}** (${x.artefakty.map(a => data.predmetyPodlaId[a].nazov).join(' + ')}): ${x.popis}`), '', `- ✦ **Rezonancia**: ${AN.rezonancia.popis}`, '');
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'ARTEFAKTY.md'), r.join('\n'));
console.log('Hotovo: docs/ARTEFAKTY.md');
