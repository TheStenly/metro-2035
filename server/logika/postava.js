// Postava: tvorba, atribúty, odvodené štatistiky, úrovne, povolanie a strom schopností.
// Jeden výpočet bonusov (povolanie + rys + výbava) používajú všetky systémy: boj, kocky, obchod, korisť.

const db = require('../db');
const data = require('../data');
const inventar = require('./inventar');
const kocky = require('./kocky');
const cas = require('./cas');

const ATR = () => data.atributy.atributy.map(a => a.id);
const mod = hodnota => Math.floor((hodnota - 10) / 2);

// ---------- Načítanie ----------
function nacitaj(hracId) {
  const p = db.prepare('SELECT * FROM postavy WHERE hrac_id = ?').get(hracId);
  if (!p) return null;
  for (const k of ['portret', 'volby', 'schopnosti', 'atributy', 'skilly']) p[k] = JSON.parse(p[k]);
  return p;
}

// ---------- Bonusy ----------
function pripocitaj(sucet, efekt) {
  for (const [k, h] of Object.entries(efekt || {})) {
    if (k === 'schopnost') (sucet.schopnosti = sucet.schopnosti || []).push(h);
    else if (h && typeof h === 'object') sucet[k] = pripocitaj(sucet[k] || {}, h);
    else sucet[k] = (sucet[k] || 0) + h;
  }
  return sucet;
}
function bonusy(p) {
  const s = { schopnosti: [] };
  const pov = data.povolaniaPodlaId[p.povolanie];
  if (pov) {
    pripocitaj(s, pov.pasivne);
    for (const v of pov.vetvy) for (let i = 0; i < Math.min(p.schopnosti[v.id] || 0, v.stupne.length); i++) pripocitaj(s, v.stupne[i].efekt);
  }
  if (p.rys) pripocitaj(s, data.rysyPodlaId[p.rys]?.efekt);
  for (const r of Object.values(inventar.vybava(p.hrac_id))) if (r.zivotnost === null || r.zivotnost > 0) pripocitaj(s, inventar.def(r.definicia).efekt);
  // Spoločník na prieskume pridáva bonus svojej špecializácie (npc.js).
  pripocitaj(s, require('./npc').bonusSpolocnika(p.hrac_id));
  return s;
}

// ---------- Úrovne ----------
const U = () => data.urovne;
const xpNaUroven = u => (u <= 1 ? 0 : Math.round(U().zaklad * Math.pow(u - 1, U().exponent)));  // celkové XP potrebné na úroveň u
function uroven(xp) { let u = 1; while (u < U().maxUroven && xp >= xpNaUroven(u + 1)) u++; return u; }
const bodyAtributov = p => Math.floor(uroven(p.xp) / data.atributy.atributZaUroven) - p.minute_atributy;
const bodySchopnosti = p => uroven(p.xp) * U().bodySchopnostiZaUroven - Object.values(p.schopnosti).reduce((a, b) => a + b, 0);

// Pridá XP. Vráti novú úroveň, ak hráč postúpil (inak null).
function pridajXp(hracId, n) {
  if (!(n > 0)) return null;
  const p = nacitaj(hracId);
  n = n * (1 + require('./sprava').bonusObcana(p, 'xp') / 100);   // škola na domovskej stanici
  const pred = uroven(p.xp);
  db.prepare('UPDATE postavy SET xp = xp + ? WHERE hrac_id = ?').run(Math.round(n), hracId);
  const po = uroven(p.xp + Math.round(n));
  if (po > pred) zapisDennik(hracId, `Postúpil si na úroveň ${po}.`);
  return po > pred ? po : null;
}

// Skill rastie používaním.
function trenujSkill(hracId, skill, uspech) {
  const S = data.skilly;
  const p = nacitaj(hracId);
  const n = Math.min(S.max, (p.skilly[skill] || 0) + (uspech ? S.prirastokUspech : S.prirastokNeuspech));
  p.skilly[skill] = n;
  db.prepare('UPDATE postavy SET skilly = ? WHERE hrac_id = ?').run(JSON.stringify(p.skilly), hracId);
}

// ---------- Odvodené štatistiky ----------
function statistiky(p) {
  const b = bonusy(p);
  const A = p.atributy;
  const v = inventar.vybava(p.hrac_id);
  const funguje = r => r && (r.zivotnost === null || r.zivotnost > 0);
  const kvalitaBonus = r => data.kvalityPodlaId[r.kvalita]?.bonus || 0;
  let obranaVybavy = 0;
  for (const r of Object.values(v)) if (funguje(r) && inventar.def(r.definicia).obrana) obranaVybavy += inventar.def(r.definicia).obrana + Math.floor(kvalitaBonus(r) / 2);
  const batoh = v.batoh && funguje(v.batoh) ? inventar.def(v.batoh.definicia).nosnost || 0 : 0;
  const u = uroven(p.xp);
  return {
    uroven: u,
    maxZivoty: 20 + A.vydrz * 3 + u * 4 + (b.zivoty || 0),
    obrana: data.boj.zakladObrana + mod(A.obratnost) + obranaVybavy + (b.obrana || 0),
    nosnost: 15 + A.sila * 2 + batoh + (b.nosnost || 0),
    objem: inventar.kapacita(p.hrac_id),
    iniciativa: mod(A.obratnost) + mod(A.vnimanie) + (b.iniciativa || 0),
    zraneny: p.zraneny_do > cas.teraz(),
    bonusy: b,
  };
}

// Bonus k hodu k20 na skill: mod atribútu + skill/10 + bonus povolania/rysu/výbavy − postih zranenia.
function bonusHodu(p, skill, ine = 0) {
  const s = data.skillyPodlaId[skill];
  const st = statistiky(p);
  const casti = {
    atribut: mod(p.atributy[s.atribut]),
    skill: Math.floor((p.skilly[skill] || 0) / 10),
    bonus: (st.bonusy.kocka?.[skill] || 0) + (skill === 'vyroba' ? require('./sprava').bonusObcana(p, 'vyrobaBonus') : 0),
    zranenie: st.zraneny ? -data.kocky.zranenyPostih : 0,
    ine,
  };
  return { ...casti, spolu: Object.values(casti).reduce((a, b) => a + b, 0), atributId: s.atribut };
}

// Hod na skill pre postavu (+ tréning skillu).
function hodNaSkill(p, skill, obtiaznost, co, ine = 0) {
  const b = bonusHodu(p, skill, ine);
  const r = kocky.hod(p.hrac_id, b.spolu, obtiaznost, co);
  trenujSkill(p.hrac_id, skill, kocky.uspel(r.vysledok));
  return { ...r, skill, rozpis: b };
}

// ---------- Životy a regenerácia na stanici ----------
// Na stanici sa životy dopĺňajú v čase (počíta sa pri každom načítaní, aj keď hráč nebol prihlásený).
function regeneruj(hracId) {
  const p = nacitaj(hracId);
  if (!p) return;
  const vBoji = db.prepare('SELECT 1 FROM boje WHERE hrac_id = ?').get(hracId);
  const vPrieskume = db.prepare("SELECT 1 FROM aktivity WHERE hrac_id = ? AND stav != 'hotova'").get(hracId);
  const t = cas.teraz();
  if (vBoji || vPrieskume) { db.prepare('UPDATE postavy SET zivoty_cas = ? WHERE hrac_id = ?').run(t, hracId); return; }
  const max = statistiky(p).maxZivoty;
  const pribudne = Math.floor(cas.uplynuloMinut(t - p.zivoty_cas) * data.cas.regeneraciaZaMinutu / 100 * max);
  if (pribudne > 0 || p.zivoty > max) {
    db.prepare('UPDATE postavy SET zivoty = ?, zivoty_cas = ?, krvacanie = 0 WHERE hrac_id = ?').run(Math.min(max, p.zivoty + Math.max(0, pribudne)), t, hracId);
  }
}
function zmenZivoty(hracId, o) {
  const p = nacitaj(hracId);
  const max = statistiky(p).maxZivoty;
  const n = Math.max(0, Math.min(max, p.zivoty + o));
  db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(n, hracId);
  return n;
}

// ---------- Tvorba postavy ----------
// volby: { meno, portret, zivot, prveRoky: { idUdalosti: idMoznosti }, povolanie, atributy: { sila: +n ... } }
function over(v) {
  const T = data.tvorba, A = data.atributy;
  if (typeof v?.meno !== 'string' || v.meno.trim().length < 2 || v.meno.trim().length > 20) return 'Meno musí mať 2 až 20 znakov.';
  if (!T.zivoty.some(z => z.id === v.zivot)) return 'Vyber si predvojnový život.';
  for (const u of T.prveRoky) if (!u.moznosti.some(m => m.id === v.prveRoky?.[u.id])) return `Rozhodni sa: ${u.nazov}.`;
  if (!data.povolaniaPodlaId[v.povolanie]) return 'Vyber si povolanie.';
  if (v.zaciatok !== undefined && !zaciatky().some(z => z.id === v.zaciatok)) return 'Vyber si, kde začneš.';
  let spolu = 0;
  for (const a of ATR()) {
    const n = Number(v.atributy?.[a] || 0);
    if (!Number.isInteger(n) || n < 0) return 'Neplatné rozdelenie atribútov.';
    if (A.zaklad + n > A.maxNaStarte) return `Atribút môže mať na štarte najviac ${A.maxNaStarte}.`;
    spolu += n;
  }
  if (spolu !== A.bodyNaRozdanie) return `Rozdeľ presne ${A.bodyNaRozdanie} bodov atribútov (máš ${spolu}).`;
  return null;
}

// Výsledok tvorby bez zápisu (aj pre náhľad).
// Obývané stanice pre náhodný začiatok (hotové aj osídlené, nie banditské).
const obyvaneStanice = () => data.stanice.filter(s => !s.banditska && (!s.kostra || require('./sprava').konfig(s.id))).map(s => s.id);
// Možnosti začiatku pre posledný krok tvorby (texty v tvorba.json → zaciatok).
function zaciatky() {
  const Z = data.tvorba.zaciatok;
  return [
    { id: 'pribeh', nazov: Z.pribeh.nazov, popis: Z.pribeh.popis },
    ...data.frakcie.filter(f => f.hlavnaStanica).map(f => ({ id: `frakcia:${f.id}`, nazov: `${f.hud.ikona} ${f.nazov} – ${data.stanicePodlaId[f.hlavnaStanica].nazov}`, popis: `${Z.frakcia.popis} ${f.novacik || ''}`.trim(), frakcia: f.id, stanica: f.hlavnaStanica })),
    { id: 'nahodne', nazov: Z.nahodne.nazov, popis: Z.nahodne.popis },
    ...(data.stanice.some(s => s.banditska) ? [{ id: 'banditi', nazov: Z.banditi.nazov, popis: Z.banditi.popis }] : []),
  ];
}
function vypocitaj(v) {
  const T = data.tvorba;
  const zivot = T.zivoty.find(z => z.id === v.zivot);
  const atributy = {};
  for (const a of ATR()) atributy[a] = data.atributy.zaklad + Number(v.atributy?.[a] || 0) + (zivot.atribut === a ? 1 : 0);
  const skilly = Object.fromEntries(data.skilly.skilly.map(s => [s.id, 0]));
  const pridajSkilly = o => { for (const [k, h] of Object.entries(o || {})) skilly[k] += h; };
  pridajSkilly(zivot.skilly);
  const stanice = {}, reputacia = {};
  let rys = null, naboje = T.startNaboje;
  for (const u of T.prveRoky) {
    const m = u.moznosti.find(x => x.id === v.prveRoky[u.id]);
    pridajSkilly(m.skilly);
    for (const [s, n] of Object.entries(m.stanice || {})) stanice[s] = (stanice[s] || 0) + n;
    for (const [f, n] of Object.entries(m.reputacia || {})) reputacia[f] = (reputacia[f] || 0) + n;
    if (m.rys) rys = m.rys;
    naboje += m.naboje || 0;
  }
  // Stanica s najviac bodmi (pri remíze tá, ktorá je v stanice.json skôr).
  let stanica = data.stanice.map(s => s.id).sort((a, b) => (stanice[b] || 0) - (stanice[a] || 0))[0], frakcia = null;
  // Voľba začiatku: podľa príbehu (vyššie), náhodne, na hlavnej stanici frakcie, medzi banditmi.
  const Z = T.zaciatok, z = v.zaciatok || 'pribeh';
  if (z === 'nahodne') stanica = kocky.vyber(obyvaneStanice());
  else if (z === 'banditi') {
    stanica = kocky.vyber(data.stanice.filter(s => s.banditska).map(s => s.id));
    for (const f of data.frakcie.filter(x => x.hlavnaStanica)) reputacia[f.id] = (reputacia[f.id] || 0) + Z.banditi.reputacia;
    naboje += Z.banditi.naboje || 0;
  } else if (z.startsWith('frakcia:')) {
    frakcia = data.frakciePodlaId[z.slice(8)];
    stanica = frakcia.hlavnaStanica;
    reputacia[frakcia.id] = (reputacia[frakcia.id] || 0) + Z.frakcia.reputacia;
  }
  return { atributy, skilly, stanica, reputacia, rys, naboje, predmet: zivot.predmet, frakcia: frakcia?.id || null };
}

function vytvor(hracId, v) {
  const chyba = over(v);
  if (chyba) return { chyba };
  if (nacitaj(hracId)) return { chyba: 'Postavu už máš.' };
  const r = vypocitaj(v);
  const T = data.tvorba;
  db.transakcia(() => {
    db.prepare(`INSERT INTO postavy (hrac_id, meno, portret, volby, rys, povolanie, atributy, skilly, naboje, stanica, obcan, zivoty, zivoty_cas, vytvorene)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .run(hracId, v.meno.trim(), JSON.stringify(cistyPortret(v.portret)), JSON.stringify({ zivot: v.zivot, prveRoky: v.prveRoky }), r.rys,
           v.povolanie, JSON.stringify(r.atributy), JSON.stringify(r.skilly), r.naboje, r.stanica, r.stanica, cas.teraz(), cas.teraz());
    for (const [slot, id] of Object.entries(T.startVybava)) {
      inventar.pridaj(hracId, id, 1, 'vybava');
      db.prepare("UPDATE predmety SET slot = ? WHERE hrac_id = ? AND definicia = ? AND miesto = 'vybava' AND slot IS NULL").run(slot, hracId, id);
    }
    for (const [id, n] of Object.entries(T.startInventar)) inventar.pridaj(hracId, id, n);
    if (r.predmet) inventar.pridaj(hracId, r.predmet, 1, 'batoh', 'kvalitne');
    for (const f of data.frakcie) db.prepare('INSERT INTO reputacia (hrac_id, frakcia, hodnota) VALUES (?, ?, ?)').run(hracId, f.id, Math.max(-100, Math.min(100, r.reputacia[f.id] || 0)));
    // plné životy
    const p = nacitaj(hracId);
    db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(statistiky(p).maxZivoty, hracId);
    zapisDennik(hracId, `${v.meno.trim()} začína v roku 2035 na stanici ${data.stanicePodlaId[r.stanica].nazov}.`);
    if (r.frakcia) require('./clenstvo').zapis(nacitaj(hracId), data.frakciePodlaId[r.frakcia]);
  });
  return { ok: true };
}

// Portrét: len známe vrstvy a čísla v rozsahu (kreslí ho prehliadač).
const PORTRET = { tvar: 4, plet: 5, vlasy: 7, farbaVlasov: 6, brada: 5, oci: 4, jazva: 4, spina: 3 };
function cistyPortret(p) {
  const v = {};
  for (const [k, max] of Object.entries(PORTRET)) { const n = Math.floor(Number(p?.[k]) || 0); v[k] = n >= 0 && n < max ? n : 0; }
  return v;
}

// ---------- Body z úrovní ----------
function zlepsiAtribut(p, atribut) {
  if (!data.atributyPodlaId[atribut]) return { chyba: 'Neznámy atribút.' };
  if (bodyAtributov(p) < 1) return { chyba: 'Nemáš body atribútov.' };
  if (p.atributy[atribut] >= data.atributy.max) return { chyba: 'Atribút je na maxime.' };
  p.atributy[atribut]++;
  db.prepare('UPDATE postavy SET atributy = ?, minute_atributy = minute_atributy + 1 WHERE hrac_id = ?').run(JSON.stringify(p.atributy), p.hrac_id);
  return { ok: true };
}
function zlepsiSchopnost(p, vetvaId) {
  const vetva = data.povolaniaPodlaId[p.povolanie].vetvy.find(v => v.id === vetvaId);
  if (!vetva) return { chyba: 'Neznáma vetva.' };
  if ((p.schopnosti[vetvaId] || 0) >= vetva.stupne.length) return { chyba: 'Vetva je naplno.' };
  if (bodySchopnosti(p) < 1) return { chyba: 'Nemáš body schopností.' };
  p.schopnosti[vetvaId] = (p.schopnosti[vetvaId] || 0) + 1;
  db.prepare('UPDATE postavy SET schopnosti = ? WHERE hrac_id = ?').run(JSON.stringify(p.schopnosti), p.hrac_id);
  return { ok: true };
}
function zmenPovolanie(p, nove) {
  if (!data.povolaniaPodlaId[nove] || nove === p.povolanie) return { chyba: 'Vyber iné povolanie.' };
  const cena = data.povolania.zmenaCena;
  if (p.naboje < cena) return { chyba: `Zmena stojí ${cena} nábojov.` };
  db.prepare("UPDATE postavy SET povolanie = ?, schopnosti = '{}', naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?").run(nove, cena, p.hrac_id, cena);
  zapisDennik(p.hrac_id, `Zmenil si povolanie na ${data.povolaniaPodlaId[nove].nazov}.`);
  return { ok: true };
}

function zapisDennik(hracId, text) {
  db.prepare('INSERT INTO dennik (hrac_id, cas, text) VALUES (?, ?, ?)').run(hracId, cas.teraz(), text);
}

// Prehľad pre prehliadač.
function prehlad(p) {
  const st = statistiky(p);
  return {
    meno: p.meno, portret: p.portret, povolanie: p.povolanie, schopnosti: p.schopnosti, rys: p.rys ? data.rysyPodlaId[p.rys] : null,
    zivot: data.tvorba.zivoty.find(z => z.id === p.volby.zivot)?.nazov,
    atributy: p.atributy, modifikatory: Object.fromEntries(ATR().map(a => [a, mod(p.atributy[a])])), skilly: p.skilly,
    naboje: p.naboje, stanica: p.stanica, zivoty: p.zivoty, krvacanie: !!p.krvacanie,
    xp: p.xp, xpOd: xpNaUroven(st.uroven), xpDo: xpNaUroven(st.uroven + 1),
    bodyAtributov: bodyAtributov(p), bodySchopnosti: bodySchopnosti(p),
    ...st,
  };
}

module.exports = { zaciatky, nacitaj, bonusy, statistiky, bonusHodu, hodNaSkill, pridajXp, trenujSkill, regeneruj, zmenZivoty, vytvor, over, vypocitaj,
  zlepsiAtribut, zlepsiSchopnost, zmenPovolanie, zapisDennik, prehlad, uroven, xpNaUroven, mod, bodySchopnosti, bodyAtributov };
