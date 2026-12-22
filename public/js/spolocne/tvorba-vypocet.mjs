// Výpočet postavy z volieb tvorby (vek + možnosti v krokoch).
// Ten istý súbor používa prehliadač (živý náhľad) aj server (skutočná postava – server nedôveruje prehliadaču).
// Nemá žiadne importy, dostane všetky dáta ako parametre.
//
//   T     = data/hrac/tvorba.json
//   P     = { atributy: data/hrac/atributy.json, skilly: data/hrac/skilly.json, povolania: [..povolania.json] }
//   volby = { vek: '40', kroky: { povod: 'panelak', detstvo: '…', … } }
//   prisne = true → chýbajúca alebo neplatná voľba je chyba (server); false → spočíta, čo je vybrané (náhľad)

// Kroky, ktoré patria k danému veku (krok bez 'veky' je pre všetkých).
export function krokyPreVek(T, vekId) {
  return T.kroky.filter(k => !k.veky || k.veky.includes(vekId));
}

// Typ povahy podľa súčtu osí: prvý, ktorého podmienky platia (posledný je bez podmienok).
export function typPovahy(T, osi) {
  const plati = (h, p) => !p || ((p.od === undefined || h >= p.od) && (p.do === undefined || h <= p.do));
  return T.povahy.find(t => Object.keys(T.osi).every(os => plati(osi[os] || 0, t[os]))) || T.povahy.at(-1);
}

// Povolanie (strom schopností) podľa zručností: najvyšší priemer stupňov jeho 'zrucnosti',
// pri zhode vyšší súčet, potom skoršie v zozname.
export function povolaniePodlaZrucnosti(povolania, zrucnosti) {
  let naj = povolania[0], najSkore = [-1, -1];
  for (const p of povolania) {
    const z = p.zrucnosti || [];
    const sucet = z.reduce((a, s) => a + (zrucnosti[s] || 0), 0);
    const skore = [z.length ? sucet / z.length : 0, sucet];
    if (skore[0] > najSkore[0] || (skore[0] === najSkore[0] && skore[1] > najSkore[1])) { naj = p; najSkore = skore; }
  }
  return naj.id;
}

export function vypocitajPostavu(T, P, volby, prisne = true) {
  const vek = T.veky.find(v => v.id === volby?.vek);
  if (!vek) return { chyba: 'Vyber si vek.' };
  const A = P.atributy;
  const atributy = Object.fromEntries(A.atributy.map(a => [a.id, A.zaklad]));
  const zrucnosti = Object.fromEntries(P.skilly.skilly.map(s => [s.id, 0]));
  const osi = Object.fromEntries(Object.keys(T.osi).map(o => [o, 0]));
  const reputacia = {};
  let naboje = T.startNaboje, stanica = null, balicek = null;
  const pribeh = [];

  const pridaj = m => {
    for (const [k, n] of Object.entries(m.atributy || {})) atributy[k] += n;
    for (const [k, n] of Object.entries(m.zrucnosti || {})) zrucnosti[k] += n;
    for (const [k, n] of Object.entries(m.povaha || {})) osi[k] += n;
    for (const [k, n] of Object.entries(m.reputacia || {})) reputacia[k] = (reputacia[k] || 0) + n;
    naboje += m.naboje || 0;
  };
  pridaj(vek);
  for (const k of krokyPreVek(T, vek.id)) {
    const m = k.moznosti.find(x => x.id === volby.kroky?.[k.id]);
    if (!m) {
      if (prisne) return { chyba: `Chýba voľba v kroku „${k.otazka.sk}“.` };
      continue;
    }
    pridaj(m);
    pribeh.push({ krok: k.id, moznost: m.id });
    if (k.typ === 'start') { stanica = m.stanica; balicek = m.balicek; }
  }
  // Vlastnosť nikdy neklesne pod minimum a neprekročí maximum.
  for (const k of Object.keys(atributy)) atributy[k] = Math.max(A.min, Math.min(A.max, atributy[k]));
  for (const k of Object.keys(reputacia)) reputacia[k] = Math.max(-100, Math.min(100, reputacia[k]));
  const povaha = typPovahy(T, osi);
  return {
    vek: vek.vek, vekId: vek.id, atributy, zrucnosti, osi, povaha: povaha.id, reputacia, naboje, stanica, balicek, pribeh,
    povolanie: povolaniePodlaZrucnosti(P.povolania, zrucnosti),
  };
}

// Vzhľad: skontroluje vybrané možnosti (neznáma vrstva/možnosť → prvá možnosť; zamknutá bez úspechu → chyba).
export function overVzhlad(T, vzhlad, uspechy = []) {
  const cisty = {};
  for (const v of T.vzhlad.vrstvy) {
    const m = v.moznosti.find(x => x.id === vzhlad?.[v.id]) || v.moznosti[0];
    if (m.uspech && !uspechy.includes(m.uspech)) return { chyba: `${v.nazov.sk}: „${m.nazov.sk}“ je zamknuté.` };
    cisty[v.id] = m.id;
  }
  return { vzhlad: cisty };
}
