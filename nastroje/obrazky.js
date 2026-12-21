// Pripraví všetko na nahrávanie obrázkov:
//   npm run obrazky
// • vytvorí priečinky public/obrazky/<kategória>/ (s krátkym návodom NAVOD.txt),
// • docs/OBRAZKY.md – prehľad po kategóriách: čo treba, rozmer, kde sa ukáže, či už je hotové,
// • docs/obrazky.csv – to isté ako tabuľka pre Excel (aj s promptom pre AI).
// Spusti znova vždy, keď nahráš obrázky alebo pribudne nový predmet, postava, stanica…
const fs = require('fs'), path = require('path');
const { zoznam, KORENE } = require('../server/logika/obrazky');
const O = require('../data/obrazky.json');

const Z = zoznam();
for (const k of new Set(O.kategorie.map(k => k.id))) {
  const dir = path.join(KORENE, k);
  fs.mkdirSync(dir, { recursive: true });
  const kat = O.kategorie.filter(x => x.id === k);
  fs.writeFileSync(path.join(dir, 'NAVOD.txt'), [
    `Sem patria obrázky: ${kat.map(x => x.nazov).join(', ')}.`,
    `Rozmer: ${kat[0].rozmer} (pomer ${kat[0].pomer}). Formát: webp, png alebo jpg.`,
    `Názov súboru = ID z hry, napr. ${Z.find(x => x.kategoria === k)?.id || 'id'}.webp`,
    'Úplný zoznam s promptami: docs/OBRAZKY.md a docs/obrazky.csv (vytvorí npm run obrazky).', ''].join('\n'));
}
const csv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'obrazky.csv'), '\ufeff' + [
  ['kategoria', 'id', 'nazov', 'subor', 'rozmer', 'pomer', 'kde_sa_ukaze', 'povinne', 'hotovo', 'prompt'].join(';'),
  ...Z.map(x => [x.kategoriaNazov, x.id, x.nazov, x.subor, x.rozmer, x.pomer, x.kde, x.volitelne ? 'nie' : 'áno', x.hotovo ? 'áno' : '', x.prompt].map(csv).join(';')),
].join('\n') + '\n');

const povinne = Z.filter(x => !x.volitelne), hotove = povinne.filter(x => x.hotovo).length;
const r = ['# Obrázky hry', '',
  '> Vytvára sa automaticky príkazom `npm run obrazky`. Tabuľka pre Excel s promptmi pre AI: `docs/obrazky.csv`.', '',
  `**Hotovo ${hotove} z ${povinne.length}** povinných obrázkov (+ ${Z.length - povinne.length} nepovinných).`, '',
  '## Ako nahrať obrázok', '',
  '1. Nájdi riadok v tabuľke nižšie (alebo v `docs/obrazky.csv`). Prompt je pripravený pre AI, štýl je už v ňom.',
  '2. Ulož obrázok do priečinka z riadku, názov = ID, napr. `public/obrazky/predmety/obvaz.webp`. Formát webp (najmenší), png alebo jpg.',
  '3. Hra ho ukáže sama (do minúty, bez reštartu). Kým obrázok chýba, ukazuje sa doterajšia ikona.',
  '4. Spusti znova `npm run obrazky` – zoznam si odškrtne hotové.', '',
  '**Rady:** dodrž pomer strán (rozmer je odporúčaný, väčší nevadí). Predmety na tmavom jednoliatom pozadí, nech ladia v inventári. Na mobile sa obrázky zmenšujú – rozhodujú obrysy, nie drobné detaily. Webp do ~150 kB na obrázok (veľké pozadia do ~400 kB).',
  '', `Štýl (pridáva sa ku každému promptu): *${O.styl}*`, ''];
for (const k of O.kategorie) {
  const riadky = Z.filter(x => x.kategoria === k.id && x.volitelne === !!k.volitelne && (k.zdroj !== 'spojenia' ? !x.id.includes('__') : x.id.includes('__')));
  r.push(`## ${k.nazov} – \`public/obrazky/${k.id}/\` (${riadky.filter(x => x.hotovo).length}/${riadky.length})`, '',
    `Rozmer **${k.rozmer}** (${k.pomer}) · kde: ${k.kde}${k.volitelne ? ' · **nepovinné**' : ''}`, '',
    '| | súbor | čo | rozmer |', '|---|---|---|---|',
    ...riadky.map(x => `| ${x.hotovo ? '✅' : '⬜'} | \`${x.id}\` | ${String(x.nazov).replace(/\|/g, '/')} | ${x.rozmer} |`), '');
}
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'OBRAZKY.md'), r.join('\n'));
console.log(`Obrázky: hotovo ${hotove} z ${povinne.length} povinných (+${Z.length - povinne.length} nepovinných). Zoznam: docs/OBRAZKY.md, docs/obrazky.csv`);
