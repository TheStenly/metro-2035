// Vytvorí dokumentáciu frakcií z dát: docs/FRAKCIE.md a docs/frakcie-seed.json.
//   npm run frakcie
// Po premenovaní frakcie v data/frakcie.json (pole 'nazov') spusti znova – mená sa doplnia všade.
const fs = require('fs'), path = require('path');
const data = require('../server/data');

const F = data.frakcie, I = data.frakcieInfo, T = I.typyVztahov;
const hlavne = F.filter(f => f.typ === 'hlavna'), mensie = F.filter(f => f.typ === 'mensia');
const n = (x, s) => (x?.navrh ? `${s} *(návrh)*` : s);
const r = [];
r.push('# Frakcie podzemia', '',
  '> Tento súbor sa **vytvára automaticky** z `data/frakcie.json` príkazom `npm run frakcie`. Neupravuj ho ručne – zmeny rob v dátach.',
  '> Meno frakcie zmeníš v poli `nazov`; v textoch sa na frakcie odkazuje `{id}`, takže sa nové meno doplní všade.', '',
  'Vlastný svet: podstata a ideológie podľa zadania autora, mená a obsah vlastné (žiadne mená ani texty z oficiálneho Metra).',
  'Frakcie **zatiaľ nemajú stanice ani územie** – to doplní autor. Mená vodcov, nástupcov a sprisahania sú **návrh**.', '');
r.push('## Veľké frakcie', '');
for (const f of hlavne) {
  const N = f.nastupnictvo;
  r.push(`### ${f.hud.ikona} ${f.nazov}${f.celyNazov ? ` (${f.celyNazov})` : ''}${f.skryta ? ' – skrytá' : ''}`, '',
    `**Ideológia:** ${f.ideologia}`, '',
    `| | |`, `|---|---|`,
    `| Typ vlády | ${f.vlada.typ} |`, `| Kto rozhoduje | ${f.vlada.rozhoduje} |`,
    `| Nástupníctvo | ${N.pravidlo} |`, `| Pri náhlej smrti vodcu | ${N.priSmrti} |`,
    `| Pri moci | ${n(N.drzitel, N.drzitel.meno)} – ${N.drzitel.popis} |`,
    `| Najpravdepodobnejší nástupca | ${n(N.nastupca, N.nastupca.meno)} – ${N.nastupca.popis} |`,
    `| Prečo je to nebezpečné | ${N.nebezpecenstvo} |`,
    `| Čím sa živí | ${f.zivi} |`, `| Čím sa bráni | ${f.brani} |`, `| K novému človeku | ${f.novacik} |`,
    `| Tajomstvo (nikto vonku nevie) | ${f.tajomstvo} |`, `| Najväčší vnútorný problém | ${f.problem} |`,
    `| Prvá veta k hráčovi | „${f.uvitanie}“ |`, '',
    '**V hre:**', '', `- Úlohy: ${f.hrac.ulohy.join('; ')}.`, `- Dá sa získať: ${f.hrac.tovar.join('; ')}.`,
    `- Cudzinec v plynovej maske: ${f.hrac.cudzinec}`, `- HUD: znak „${f.hud.znak}“, ikona ${f.hud.ikona}, farba \`${f.hud.farba}\`.`, '');
}
r.push('## Menšie frakcie', '');
for (const f of mensie) r.push(`- **${f.hud.ikona} ${f.nazov}** – ${f.kto} ${f.zivi} ${f.chce}`);
r.push('', '## Skupiny bez štátu (hrozby a zdroje)', '');
for (const h of I.hrozby) r.push(`- **${h.nazov}** (nebezpečenstvo: ${h.nebezpecenstvo}) – ${h.popis} *Zdroj:* ${h.zdroj}`);
r.push('', '## Vzťahy veľkých frakcií', '', `| | ${hlavne.map(f => f.hud.ikona + ' ' + f.nazov).join(' | ')} |`, `|---|${hlavne.map(() => '---').join('|')}|`);
for (const a of hlavne) r.push(`| **${a.nazov}** | ${hlavne.map(b => (a === b ? '—' : T[a.vztahy[b.id]])).join(' | ')} |`);
r.push('', 'Prečo:', '');
const D = I.vysvetlenieVztahov || {};
for (let i = 0; i < hlavne.length; i++) for (let j = i + 1; j < hlavne.length; j++) {
  const a = hlavne[i], b = hlavne[j], k = `${a.id}|${b.id}`;
  r.push(`- **${a.nazov} – ${b.nazov}: ${T[a.vztahy[b.id]]}.** ${(D[k] || D[`${b.id}|${a.id}`] || '').replace(/\{([a-z_0-9]+)\}/g, (m, id) => data.frakciePodlaId[id]?.nazov || m)}`);
}
r.push('', '### Čo drží krehký mier', '', ...I.mier.drzi.map(x => `1. ${x}`), '', '### Čo ho môže zlomiť do troch herných dní', '', ...I.mier.zlomi.map(x => `1. ${x}`), '');
r.push('## Sprisahania (budúce dejové línie hráča)', '');
for (const k of I.konflikty) r.push(`### ${k.nazov} – ${data.frakciePodlaId[k.frakcia].nazov} *(návrh)*`, '', k.popis, '',
  `- **Vedie:** ${k.vedie}`, `- **Chce:** ${k.chce}`, `- **Zradí:** ${k.zradi}`, `- **Ak hráč pomôže:** ${k.odmena.pomoc}`, `- **Ak sa postaví proti:** ${k.odmena.proti}`, '');
r.push('## Reputácia hráča', '', I.urovne.map(u => `${u.nazov} (od ${u.od})`).join(' → '),
  '', `Od úrovne Priateľ hráč vidí vnútorný problém frakcie a nástupcu vodcu, od ${I.tajomstvoOd} jej tajomstvo a tajné dohody. Skrytá frakcia sa ukáže, až keď s ňou má hráč reputáciu.`, '',
  '## Seed dáta', '', 'Kompaktné dáta podľa zadania (`id`, `nazov`, `vlada`, `nastupnictvo`, `vztahy`, `tajomstvo`, `hud`, `uvitanie` a `konflikty`) sú v `docs/frakcie-seed.json`. Hra používa úplné dáta z `data/frakcie.json`.', '');
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'FRAKCIE.md'), r.join('\n'));
const seed = {
  frakcie: F.map(f => ({ id: f.id, nazov: f.nazov, typ: f.typ, vlada: f.vlada || null, nastupnictvo: f.nastupnictvo || null, vztahy: f.vztahy || {}, tajomstvo: f.tajomstvo || null, hud: f.hud, uvitanie: f.uvitanie || null })),
  konflikty: I.konflikty,
};
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'frakcie-seed.json'), JSON.stringify(seed, null, 2) + '\n');
console.log('Hotovo: docs/FRAKCIE.md a docs/frakcie-seed.json');
