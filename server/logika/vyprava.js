// Výprava – prieskum okolia stanice ako ťahová hra na mriežke (bez čakania na časovač).
//  - mapa sa vygeneruje pri štarte: miestnosti spojené chodbami, prekážky (kryt), schránky s korisťou,
//    udalosť, anomálne polia, nepriatelia (spia, kým ťa nezbadajú), vchod = aj východ,
//  - kým ťa nikto nevidí, chodíš voľne (hmla vojny – vidíš len kam dovidíš),
//  - keď ťa zbadajú, začne boj na ťahy: ty máš 'pohyb' políčok + akčné body (rovnaké akcie ako v boji),
//    potom sa hýbu a útočia nepriatelia. Pásmo boja (blízko/stredne/ďaleko) určuje vzdialenosť na mape,
//    strieľať sa dá len cez priamu viditeľnosť, prekážka medzi tebou a cieľom je kryt (pre obe strany),
//  - pravidlá útoku, zbraní, artefaktov a schopností sú tie isté ako v boji (boj.js: vykonaj, utokNepriatela, zacniTah),
//  - korisť sa zbiera do výsledku výpravy a do batohu ide pri odchode cez vchod (prieskum.dokonci),
//    pri porážke sa polovica stratí (prieskum.poBoji cez boj.ukonci) – ako pri starom prieskume,
//  - obmedzenie: najviac N výprav za hodinu (data/pravidla/prieskum.json → vyprava.limit).
// Všetko počíta server; stav je v aktivite (typ 'prieskum', stav 'taktika' / 'udalost'), mení sa v transakcii.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');
const inventar = require('./inventar');
const postava = require('./postava');
const loot = require('./loot');
const boj = require('./boj');
const P = () => require('./prieskum');
const V = () => data.prieskum.vyprava;
const B = () => data.boj;

const kluc = (x, y) => `${x},${y}`;
const vzd = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
const nahodny = z => z[kocky.medzi([0, z.length - 1])];
const pochodne = c => '.~aD!'.includes(c);   // dá sa po tom chodiť ('k' prekážka a '#' stena nie)

// ---------- Limit výprav ----------
function limit(hracId) {
  const L = V().limit, od = cas.teraz() - cas.minut(L.minut);
  const zoznam = db.prepare("SELECT zaciatok FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND zaciatok > ? ORDER BY zaciatok").all(hracId, od);
  return { pocet: L.pocet, minut: L.minut, pouzite: zoznam.length, zostava: Math.max(0, L.pocet - zoznam.length),
    dalsiaOd: zoznam.length >= L.pocet ? zoznam[0].zaciatok + cas.minut(L.minut) : null };
}

// Pohyb za ťah v boji podľa zručnosti (data: vyprava.pohyb = { zaklad, skill, zaBod, min, max }):
// zaklad + bonus k hodu na zručnosť (stupeň + modifikátor vlastnosti + bonusy) × zaBod.
function pohybHraca(p) {
  const P2 = V().pohyb, b = postava.bonusHodu(p, P2.skill).spolu;
  return Math.max(P2.min, Math.min(P2.max, P2.zaklad + Math.floor(b * P2.zaBod)));
}

// ---------- Generovanie mapy ----------
function generujMapu(cfg, prostredie, anomalia) {
  // Mapa je rozdelená na sektory (stĺpce × riadky). V niektorých sektoroch je miestnosť, v ostatných len
  // križovatka chodieb. Susedné sektory spája chodba (najprv kostra – všetko prepojené, potom pár slučiek navyše),
  // takže aj veľká mapa je prehľadná: miestnosti sú rozložené rovnomerne a chodby vedú rovno medzi nimi.
  const [SX, SY] = cfg.sektory, [sw, sh] = cfg.sektor;   // počet sektorov a veľkosť jedného sektora (políčka)
  const W = SX * sw + 2, H = SY * sh + 2;
  const m = Array.from({ length: H }, () => Array(W).fill('#'));
  const startRiadok = kocky.medzi([0, SY - 1]);
  // Ktoré sektory dostanú miestnosť: štartový (vľavo) vždy, ostatné náhodne.
  const vsetky = [];
  for (let r = 0; r < SY; r++) for (let c = 0; c < SX; c++) vsetky.push([c, r]);
  const ostatneS = vsetky.filter(([c, r]) => !(c === 0 && r === startRiadok)).sort(() => Math.random() - 0.5);
  const pocet = Math.min(vsetky.length, kocky.medzi(cfg.miestnosti));
  const sIzbou = new Set([`0,${startRiadok}`, ...ostatneS.slice(0, pocet - 1).map(([c, r]) => `${c},${r}`)]);
  const izby = [], body = {};   // body[sektor] = bod, kam vedú chodby (stred miestnosti alebo križovatka)
  for (const [c, r] of [[0, startRiadok], ...ostatneS]) {
    const x0 = 1 + c * sw, y0 = 1 + r * sh;
    if (sIzbou.has(`${c},${r}`)) {
      const w = kocky.medzi([3, Math.max(3, Math.min(7, sw - 1))]), h = kocky.medzi([3, Math.max(3, Math.min(5, sh - 1))]);
      const x = x0 + kocky.medzi([0, Math.max(0, sw - w - 1)]), y = y0 + kocky.medzi([0, Math.max(0, sh - h - 1)]);
      const izba = { x, y, w, h, stred: [x + Math.floor(w / 2), y + Math.floor(h / 2)] };
      izby.push(izba);
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) m[yy][xx] = '.';
      body[`${c},${r}`] = izba.stred;
    } else {
      const b = [x0 + Math.floor((sw - 1) / 2), y0 + Math.floor((sh - 1) / 2)];
      m[b[1]][b[0]] = '.';
      body[`${c},${r}`] = b;
    }
  }
  // Chodba v tvare L medzi dvoma bodmi.
  const chodba = ([x1, y1], [x2, y2]) => {
    const vodorovne = kocky.sanca(0.5);
    const yy = vodorovne ? y1 : y2, xx = vodorovne ? x2 : x1;
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) if (m[yy][x] === '#') m[yy][x] = '.';
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) if (m[y][xx] === '#') m[y][xx] = '.';
  };
  // Kostra: náhodné prehľadávanie sektorov do hĺbky (každý sektor je napojený), potom slučky.
  const susedia = ([c, r]) => [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < SX && b < SY);
  const navstivene = new Set([`0,${startRiadok}`]), zasobnik = [[0, startRiadok]], spojene = new Set();
  while (zasobnik.length) {
    const t = zasobnik[zasobnik.length - 1], dalsie = susedia(t).filter(([a, b]) => !navstivene.has(`${a},${b}`));
    if (!dalsie.length) { zasobnik.pop(); continue; }
    const n = nahodny(dalsie);
    navstivene.add(`${n[0]},${n[1]}`); zasobnik.push(n);
    chodba(body[`${t[0]},${t[1]}`], body[`${n[0]},${n[1]}`]);
    spojene.add([`${t[0]},${t[1]}`, `${n[0]},${n[1]}`].sort().join('|'));
  }
  for (const [c, r] of vsetky) for (const n of susedia([c, r])) {
    const k = [`${c},${r}`, `${n[0]},${n[1]}`].sort().join('|');
    if (!spojene.has(k) && kocky.sanca(cfg.slucky ?? 0.2)) { spojene.add(k); chodba(body[`${c},${r}`], body[`${n[0]},${n[1]}`]); }
  }
  // Vchod na ľavom okraji pri prvej miestnosti.
  const prva = izby[0], vchod = [0, prva.stred[1]];
  for (let x = 0; x < prva.x; x++) m[vchod[1]][x] = '.';
  m[vchod[1]][0] = 'D';
  const start = [1, vchod[1]];
  const dosiahnutelne = () => {
    const videl = new Set([kluc(...start)]), fronta = [start];
    while (fronta.length) { const [x, y] = fronta.shift(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = kluc(x + a, y + b); if (!videl.has(k) && pochodne(m[y + b]?.[x + a] ?? '#')) { videl.add(k); fronta.push([x + a, y + b]); } } }
    let pod = 0; m.forEach(r => r.forEach(c => { if (pochodne(c)) pod++; }));
    return videl.size === pod;
  };
  const volnePole = (r, okraj = false) => {
    for (let i = 0; i < 40; i++) {
      const x = kocky.medzi([r.x, r.x + r.w - 1]), y = kocky.medzi([r.y, r.y + r.h - 1]);
      if (m[y][x] === '.' && (!okraj || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => m[y + b][x + a] === '#'))) return [x, y];
    }
    return null;
  };
  // Prekážky (kryt) – len tak, aby sa dalo všade dostať.
  for (const r of izby) for (let i = kocky.medzi(cfg.kryty); i > 0; i--) {
    const b = volnePole(r);
    if (!b || vzd(b, start) <= 1) continue;
    m[b[1]][b[0]] = 'k';
    if (!dosiahnutelne()) m[b[1]][b[0]] = '.';
  }
  // Voda v tuneloch a kanáloch.
  if (['tunel', 'kanal', 'stanica'].includes(prostredie)) for (const r of izby.slice(1)) if (kocky.sanca(0.3)) { const b = volnePole(r); if (b) { m[b[1]][b[0]] = '~'; if (m[b[1]][b[0] + 1] === '.') m[b[1]][b[0] + 1] = '~'; } }
  // Anomálne polia (len v anomálnej zóne).
  if (anomalia) for (let i = kocky.medzi(V().anomalnychPoli); i > 0; i--) { const b = volnePole(nahodny(izby.slice(1).length ? izby.slice(1) : izby)); if (b) m[b[1]][b[0]] = 'a'; }
  return { m, izby, vchod, start, sirka: W, vyska: H };
}

// ---------- Viditeľnosť ----------
const mapaZnak = (v, x, y) => v.mapa[y]?.[x] ?? '#';
function vidno(v, a, b) {
  // Bresenhamova čiara medzi stredmi políčok – stena (#) blokuje, prekážka (k) nie.
  let [x0, y0] = a; const [x1, y1] = b;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (!(x0 === x1 && y0 === y1)) {
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
    if ((x0 !== x1 || y0 !== y1) && mapaZnak(v, x0, y0) === '#') return false;
  }
  return true;
}
// Kryt cieľa proti útočníkovi: prekážky (k) tesne pri cieli na strane útočníka. 1 = čiastočný, 2 = dobrý.
function kryt(v, ciel, utocnik) {
  if (vzd(ciel, utocnik) <= 1) return 0;
  const sx = Math.sign(utocnik[0] - ciel[0]), sy = Math.sign(utocnik[1] - ciel[1]);
  // Susedné polia smerom k útočníkovi (vodorovne, zvisle, šikmo) – bez duplicít a bez samotného cieľa.
  const polia = new Set([[ciel[0] + sx, ciel[1]], [ciel[0], ciel[1] + sy], [ciel[0] + sx, ciel[1] + sy]]
    .filter(([x, y]) => !(x === ciel[0] && y === ciel[1])).map(([x, y]) => kluc(x, y)));
  let n = 0;
  for (const k of polia) { const [x, y] = k.split(',').map(Number); if (mapaZnak(v, x, y) === 'k') n++; }
  return Math.min(2, n);
}
const dohlad = (v, hracId) => (boj.zbrane(hracId).svetlo ? V().videnie : V().videnieTma);
function odhal(v, hracId) {
  const r = dohlad(v, hracId), set = new Set(v.videne);
  for (let y = Math.max(0, v.hrac[1] - r); y <= Math.min(v.vyska - 1, v.hrac[1] + r); y++) for (let x = Math.max(0, v.hrac[0] - r); x <= Math.min(v.sirka - 1, v.hrac[0] + r); x++) {
    if (vzd([x, y], v.hrac) <= r && vidno(v, v.hrac, [x, y])) set.add(y * v.sirka + x);
  }
  v.videne = [...set];
}
const viditelny = (v, hracId, n) => n.hp > 0 && vzd([n.x, n.y], v.hrac) <= dohlad(v, hracId) && vidno(v, v.hrac, [n.x, n.y]);
const zivi = v => v.nepriatelia.filter(n => n.hp > 0);
const bdiaci = v => zivi(v).filter(n => !n.spi);

// ---------- Štart výpravy ----------
function zacni(p, dlzkaId, miestoI) {
  const d = data.prieskum.dlzky.find(x => x.id === dlzkaId);
  if (!d) return { chyba: 'Vyber dĺžku výpravy.' };
  const pr = P(), z = pr.zona(p);
  if (miestoI !== null && miestoI !== undefined && miestoI !== '' && !pr.dostupneMiesta(p.hrac_id, p.stanica).some(m => m.i === Number(miestoI))) return { chyba: 'Toto miesto nepoznáš.' };
  if (pr.aktivna(p.hrac_id)) return { chyba: 'Už si na výprave.' };
  if (require('./cesta').aktivna(p.hrac_id)) return { chyba: 'Práve cestuješ.' };
  const odmieta = require('./npc').odmietaPrieskum(p.hrac_id, dlzkaId);
  if (odmieta) return { chyba: odmieta };
  if (boj.nacitaj(p.hrac_id)) return { chyba: 'Práve bojuješ.' };
  const st = postava.statistiky(p);
  if (p.zivoty < st.maxZivoty * 0.25) return { chyba: 'Si príliš zranený. Odpočiň si alebo choď na ošetrovňu.' };
  if (inventar.nesena(p.hrac_id) > st.nosnost) return { chyba: 'Nesieš priveľa. Daj niečo do skladu.' };
  const l = limit(p.hrac_id);
  if (!l.zostava) return { chyba: `Na výpravu môžeš ${l.pocet}× za hodinu. Ďalšia bude možná o ${Math.ceil(cas.uplynuloMinut(l.dalsiaOd - cas.teraz()))} min.` };
  const vybrane = miestoI === null || miestoI === undefined || miestoI === '' ? null : z.miesta[Number(miestoI)];
  const zon = vybrane?.anomalia ? data.zonyPodlaId[vybrane.anomalia] : null;
  if (zon?.povrch && require('./artefakty').burkaPrebieha()) return { chyba: 'Na povrchu zúri radiačná búrka. Počkaj, kým prejde.' };

  return db.transakcia(() => {
    const b = postava.bonusy(p), stn = data.stanicePodlaId[p.stanica];
    const v = { korist: {}, nalezy: [], naboje: 0, xp: d.xp, sprava: [] };
    // Hod na Všímavosť: objavenie skrytého miesta, schránka navyše, skrytá priehradka (ako pri starom prieskume).
    const h = postava.hodNaSkill(p, 'vsimavost', 'bezna', 'prieskum');
    v.hod = h;
    v.sprava.push(`🎲 Prieskum: ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}.`);
    const ob = pr.objavene(p.hrac_id, p.stanica);
    let miesto = null;
    const skryte = vybrane?.anomalia ? [] : z.miesta.map((m, i) => ({ ...m, i })).filter(m => m.skryte && !ob.has(m.i));
    for (const m of skryte) if (h.k20 === 20 || h.spolu >= m.pristup.dc) {
      db.prepare('INSERT OR IGNORE INTO objavy (hrac_id, stanica, miesto) VALUES (?, ?, ?)').run(p.hrac_id, p.stanica, m.i);
      v.sprava.push(`🔍 Objavil si skryté miesto: ${m.nazov}! Môžeš sa sem vracať.`);
      postava.zapisDennik(p.hrac_id, `Objavil si skryté miesto pri stanici ${stn.nazov}: ${m.nazov}.`);
      miesto = m; break;
    }
    if (!miesto) {
      const mm = pr.dostupneMiesta(p.hrac_id, p.stanica);
      miesto = vybrane ? mm.find(m => m.i === Number(miestoI)) : pr.vyberVahou(mm, m => m.vaha);
    }
    v.miesto = { nazov: miesto.nazov, typ: data.lokalityPodlaId[miesto.typ].nazov, typId: miesto.typ };
    let lokalita = miesto.typ, vnutri = true;
    if (miesto.pristup) {
      const z2 = postava.hodNaSkill(p, miesto.pristup.skill, miesto.pristup.dc, 'zamok:' + miesto.nazov);
      v.zamok = { popis: miesto.pristup.popis, hod: z2 };
      const text = `🔐 ${miesto.pristup.popis}: ${z2.k20}${z2.bonus >= 0 ? '+' : ''}${z2.bonus}=${z2.spolu} vs ${z2.dc}`;
      if (kocky.aspoňCiastocne(z2.vysledok)) v.sprava.push(`${text} – dnu si sa dostal.`);
      else { vnutri = false; lokalita = 'tunel'; v.sprava.push(`${text} – nepodarilo sa. Prehľadáš aspoň okolie.`); }
    }
    const vynos = (100 - pr.vycerpanieMiesta(p.stanica, miesto.i)) / 100;
    if (vnutri) pr.vycerpajMiesto(p.stanica, miesto.i);
    v.vynos = Math.round(vynos * 100);
    // Anomálna zóna: artefakty a ožiarenie (rovnaké ako predtým), jej strážcovia namiesto bežných nepriateľov.
    let strazcovia = z.stretnutia;
    if (miesto.anomalia) strazcovia = require('./artefakty').vyprava(p, miesto.anomalia, d.id, v).strazcovia;

    // Mapa
    const cfg = V().mapy[d.id];
    const g = generujMapu(cfg, z.prostredie, !!miesto.anomalia);
    const ostatne = g.izby.slice(1).length ? g.izby.slice(1) : g.izby;
    const obsadene = new Set([kluc(...g.start)]);
    const poleV = (r, okraj) => { for (let i = 0; i < 60; i++) { const x = kocky.medzi([r.x, r.x + r.w - 1]), y = kocky.medzi([r.y, r.y + r.h - 1]); if (g.m[y][x] === '.' && !obsadene.has(kluc(x, y)) && (!okraj || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => g.m[y + c][x + a] === '#'))) { obsadene.add(kluc(x, y)); return [x, y]; } } return null; };
    // Schránky: koľko hodov koristi (dĺžka + úspech hodu), každá = 1 hod generátora.
    const hodov = d.hody + (kocky.uspel(h.vysledok) ? 1 : 0);
    const schranky = [];
    const nazvySchranok = (data.cesta.typy.find(t => t.id === 'odbocka').schranky[lokalita] || data.cesta.typy.find(t => t.id === 'odbocka').schranky._inak);
    for (let i = 0; i < hodov + (h.vysledok === 'kritickyUspech' ? 1 : 0); i++) {
      const b2 = poleV(nahodny(ostatne), true) || poleV(nahodny(ostatne));
      if (!b2) continue;
      const [nazov, ikona] = i >= hodov ? ['Skrytá priehradka', '🍀'] : nahodny(nazvySchranok);
      schranky.push({ id: i + 1, x: b2[0], y: b2[1], nazov, ikona, otvorena: false, skryta: i >= hodov, prva: i === 0 });
    }
    // Udalosť na mape (ako pri starom prieskume – šanca podľa dĺžky).
    const udalosti = [];
    const kandidati = data.udalosti.filter(u => u.prostredie.includes(z.prostredie) || u.prostredie.includes('vsade'));
    if (kandidati.length && kocky.sanca(d.udalost)) { const b3 = poleV(nahodny(ostatne)); if (b3) { g.m[b3[1]][b3[0]] = '!'; udalosti.push({ x: b3[0], y: b3[1], udalost: pr.vyberVahou(kandidati, u => u.vaha || 1).id, hotova: false }); } }
    // Nepriatelia: skupiny podľa dĺžky výpravy, spia v miestnostiach mimo vchodu.
    const nepriatelia = [];
    const skupin = strazcovia.length ? kocky.medzi(cfg.skupiny) : 0;
    for (let i = 0; i < skupin; i++) {
      const sk = pr.vyberVahou(strazcovia, s => s.vaha), m = data.nepriateliaPodlaId[sk.nepriatel], r = nahodny(ostatne);
      for (let k = kocky.medzi(sk.pocet); k > 0; k--) {
        const b4 = poleV(r) || poleV(nahodny(ostatne));
        if (!b4) continue;
        nepriatelia.push({ uid: nepriatelia.length + 1, id: m.id, nazov: m.nazov, ikona: m.ikona, hp: m.zivoty, max: m.zivoty, x: b4[0], y: b4[1], spi: true, potlaceny: 0 });
      }
    }
    // Stav boja (rovnaký tvar ako v boj.js – akcie z boja naň fungujú bez zmeny).
    const zb = boj.zbrane(p.hrac_id);
    const s = { kolo: 1, ab: B().akcneBody, kryt: 0, obrana: false, pasca: false, cooldowny: {},
      zasobnik: zb.strelna ? Math.min(inventar.def(zb.strelna.definicia).zasobnik, inventar.pocet(p.hrac_id, inventar.def(zb.strelna.definicia).strelivo)) : 0,
      nepriatelia: [], log: [], tma: true, zdroj: null, koniec: null, statistika: { strelba: 0, zblizka: 0 } };
    if (s.zasobnik) inventar.odoberStack(p.hrac_id, inventar.def(zb.strelna.definicia).strelivo, s.zasobnik);
    const vy = { mapa: g.m.map(r => r.join('')), sirka: g.sirka, vyska: g.vyska, vchod: g.vchod, hrac: g.start, videne: [],
      schranky, udalosti, nepriatelia, s, pohyb: pohybHraca(p), maxPohyb: pohybHraca(p), rezim: 'pokoj', lokalita, vnutri, vynosK: vnutri ? vynos : 1, miestoNazov: miesto.nazov, prostredie: z.prostredie, zabitych: 0 };
    boj.log(s, `Vstupuješ: ${miesto.nazov}. ${v.sprava.join(' ')}`);
    odhal(vy, p.hrac_id);
    const t = cas.teraz();
    db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav, vysledok) VALUES (?, 'prieskum', ?, ?, ?, ?, 'taktika', ?)")
      .run(p.hrac_id, p.stanica, JSON.stringify({ dlzka: d.id, miesto: miesto.i, vyprava: vy }), t, t, JSON.stringify(v));
    return { ok: true };
  });
}

// ---------- Pomocné pre ťah ----------
const nacitajA = hracId => P().rozbal(db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stav IN ('taktika', 'udalost') ORDER BY id DESC").get(hracId));
const uloz = (a, stav = 'taktika') => P().ulozAktivitu(a, stav);
const obsadenePolia = (v, bez = null) => new Set(zivi(v).filter(n => n !== bez).map(n => kluc(n.x, n.y)));
// BFS: cesta po pochôdznych poliach (nie cez nepriateľov). Vráti kroky bez štartu alebo null.
function trasa(v, z, ciel, { prekazky = obsadenePolia(v), doSusedstva = false, max = Infinity } = {}) {
  if (doSusedstva && vzd(z, ciel) <= 1) return [];
  if (doSusedstva) prekazky = new Set([...prekazky, kluc(...ciel)]);
  const odkial = new Map([[kluc(...z), null]]), fronta = [[...z, 0]];
  while (fronta.length) {
    const [x, y, d] = fronta.shift();
    if (doSusedstva ? vzd([x, y], ciel) <= 1 : x === ciel[0] && y === ciel[1]) {
      const out = [];
      for (let k = [x, y]; k && kluc(...k) !== kluc(...z); k = odkial.get(kluc(...k))) out.unshift(k);
      return out;
    }
    if (d >= max) continue;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [x + a, y + b], k = kluc(...n);
      if (!odkial.has(k) && pochodne(mapaZnak(v, ...n)) && !prekazky.has(k)) { odkial.set(k, [x, y]); fronta.push([...n, d + 1]); }
    }
  }
  return null;
}
// Polia, kam sa hráč dostane za zvyšný pohyb (pre zvýraznenie v prehliadači).
function dosah(v) {
  const out = [], prek = obsadenePolia(v), videl = new Set([kluc(...v.hrac)]), fronta = [[...v.hrac, 0]];
  const max = v.rezim === 'boj' ? v.pohyb : 99;
  while (fronta.length) {
    const [x, y, d] = fronta.shift();
    if (d > 0) out.push([x, y]);
    if (d >= max) continue;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [x + a, y + b], k = kluc(...n);
      if (!videl.has(k) && pochodne(mapaZnak(v, ...n)) && !prek.has(k) && v.videne.includes(n[1] * v.sirka + n[0])) { videl.add(k); fronta.push([...n, d + 1]); }
    }
  }
  return out;
}
const pasmo = d => (d <= V().blizko ? 0 : d <= V().stredne ? 1 : 2);
// Pripraví nepriateľov pre akcie z boja: viditeľní (cieľ) s pásmom podľa vzdialenosti a krytom.
function pripravCiele(v, hracId) {
  v.s.nepriatelia = zivi(v).filter(n => viditelny(v, hracId, n) && vzd([n.x, n.y], v.hrac) <= V().dosahStrelby)
    .map(n => ({ ...n, pasmo: pasmo(vzd([n.x, n.y], v.hrac)), kryt: kryt(v, [n.x, n.y], v.hrac) }));
}
// Prenesie výsledky akcie (životy, omráčenie…) späť na mapu.
function synchronizuj(v) {
  for (const c of v.s.nepriatelia) {
    const n = v.nepriatelia.find(x => x.uid === c.uid);
    if (!n) continue;
    n.hp = c.hp; n.potlaceny = c.potlaceny || 0; n.omraceny = c.omraceny || 0;
  }
}
// Zobudenie: nepriatelia, ktorí hráča vidia (alebo počuli výstrel).
function zobud(v, hracId, hluk = 0) {
  let nikto = true;
  for (const n of zivi(v).filter(x => x.spi)) {
    const d = vzd([n.x, n.y], v.hrac);
    if ((d <= V().budenie && vidno(v, [n.x, n.y], v.hrac)) || (hluk && d <= hluk)) { n.spi = false; nikto = false; }
  }
  return !nikto;
}
// Odmena za zabitých (ako v boj.ukonci) – do výsledku výpravy.
function odmenaZaZabitych(a, hracId) {
  const v = a.data.vyprava, w = a.vysledok, b = postava.bonusy(postava.nacitaj(hracId));
  for (const n of v.nepriatelia.filter(x => x.hp <= 0 && !x.odmena)) {
    n.odmena = true;
    v.zabitych++;
    const m = data.nepriateliaPodlaId[n.id];
    w.xp += m.xp;
    const r = boj.hodKoristi(m.korist, b.korist || 0);
    w.naboje += r.naboje;
    for (const [id, k] of Object.entries(r.predmety)) w.korist[id] = (w.korist[id] || 0) + k;
    if (m.vybava) loot.generuj(m.vybava.lokalita, { pocet: kocky.medzi(m.vybava.pocet), kvalitaFn: inventar.nahodnaKvalita }).polozky.forEach(k => w.nalezy.push({ ...k, nalez: { kde: `pri tele: ${m.nazov}`, cas: cas.teraz() } }));
    boj.log(v.s, `☠ ${n.nazov} padol. +${m.xp} XP.`);
  }
}
// Začiatok boja (niekto ťa zbadal): iniciatíva rozhodne, kto ide prvý.
function zacniBoj(a, hracId) {
  const v = a.data.vyprava;
  if (v.rezim === 'boj') return;
  v.rezim = 'boj';
  v.s.kolo = 1; v.s.ab = B().akcneBody; v.pohyb = v.maxPohyb ?? 4;
  const st = postava.statistiky(postava.nacitaj(hracId));
  const ja = kocky.k20() + st.iniciativa;
  const oni = Math.max(...bdiaci(v).map(n => kocky.k20() + data.nepriateliaPodlaId[n.id].iniciativa));
  boj.log(v.s, `⚠ Zbadali ťa: ${[...new Set(bdiaci(v).map(n => `${n.ikona} ${n.nazov}`))].join(', ')}!`);
  if (oni > ja) { boj.log(v.s, `Sú rýchlejší (iniciatíva ${oni} vs ${ja}).`); tahNepriatelov(a, hracId); }
  else boj.log(v.s, `Si rýchlejší (iniciatíva ${ja} vs ${oni}). Tvoj ťah.`);
}

// ---------- Ťah nepriateľov ----------
function tahNepriatelov(a, hracId) {
  const v = a.data.vyprava, s = v.s, R = V().rychlostNepriatela;
  for (const n of bdiaci(v)) {
    if (s.koniec) break;
    const m = data.nepriateliaPodlaId[n.id];
    if (n.omraceny) { n.omraceny = 0; boj.log(s, `${n.ikona} ${n.nazov} sa zbiera zo zeme.`); continue; }
    const kroky = R.zaklad + (m.rychlost || 1) * R.zaRychlost;
    const strelec = m.typ === 'strelec';
    const mozeUtocit = () => { const d = vzd([n.x, n.y], v.hrac); return strelec ? d <= V().dosahStrelby && vidno(v, [n.x, n.y], v.hrac) : d <= 1; };
    if (s.neviditelny && !strelec && !mozeUtocit()) { boj.log(s, `${n.ikona} ${n.nazov} ťa hľadá v tme.`); continue; }
    if (!mozeUtocit()) {
      // Pohyb k hráčovi (strelec len kým nemá výhľad, zblízka až k nemu).
      const t = trasa(v, [n.x, n.y], v.hrac, { prekazky: obsadenePolia(v, n), doSusedstva: true });
      if (t) for (const k of t.slice(0, kroky)) {
        if (k[0] === v.hrac[0] && k[1] === v.hrac[1]) break;
        n.x = k[0]; n.y = k[1];
        if (strelec && mozeUtocit() && vzd([n.x, n.y], v.hrac) >= 2) break;
      }
      if (vzd([n.x, n.y], v.hrac) <= 1 && s.pasca) {
        const dmg = kocky.kocka(2, 6); n.hp -= dmg; s.pasca = false;
        boj.log(s, `🪤 ${n.nazov} šliapol do pasce: ${dmg} poškodenia.${n.hp <= 0 ? ' Padá.' : ''}`);
        if (n.hp <= 0) continue;
      }
      if (!mozeUtocit()) { boj.log(s, `${n.ikona} ${n.nazov} sa blíži.`); continue; }
    }
    // Útok: rovnaké pravidlá ako v boji, pásmo a tvoj kryt podľa mapy.
    const d = vzd([n.x, n.y], v.hrac);
    s.kryt = kryt(v, v.hrac, [n.x, n.y]);
    const nb = { ...n, pasmo: pasmo(d) };
    boj.utokNepriatela(hracId, s, nb, m);
    n.hp = nb.hp; n.potlaceny = 0;
  }
  s.obrana = false; s.neviditelny = 0; s.faza = 0; s.hora = 0; s.stit = 0; s.kryt = 0;
  odmenaZaZabitych(a, hracId);
  if (s.koniec === 'prehra') return;
  // Nový ťah hráča (krvácanie, artefakty, akčné body – boj.zacniTah).
  pripravCiele(v, hracId);
  boj.zacniTah(hracId, s);
  synchronizuj(v);
  odmenaZaZabitych(a, hracId);
  v.pohyb = v.maxPohyb ?? 4;
  if (s.koniec === 'utek') { s.koniec = null; for (const n of bdiaci(v)) n.spi = true; v.rezim = 'pokoj'; boj.log(s, 'Nepriatelia sa stiahli do tmy.'); }
  if (s.koniec === 'vyhra') s.koniec = null;
}

// Po akcii: koniec boja (všetci padli), porážka, alebo nič.
function poAkcii(a, hracId) {
  const v = a.data.vyprava;
  odmenaZaZabitych(a, hracId);
  if (v.s.koniec === 'prehra') return prehra(a, hracId);
  if (v.s.koniec === 'vyhra') v.s.koniec = null;
  if (v.rezim === 'boj' && !bdiaci(v).length) {
    v.rezim = 'pokoj'; v.s.kolo = 1;
    boj.log(v.s, '✔ Okolie je čisté. Môžeš sa voľne pohybovať.');
    require('./uspechy').udalost(hracId, 'boj_vyhra');
  }
  uloz(a);
  return { ok: true };
}

// ---------- Akcie hráča ----------
function akcia(p, b = {}) {
  return db.transakcia(() => {
    const a = nacitajA(p.hrac_id);
    if (!a) return { chyba: 'Nie si na výprave.' };
    const v = a.data.vyprava, s = v.s, hracId = p.hrac_id;
    if (a.stav === 'udalost') {
      if (b.typ !== 'volba') return { chyba: 'Najprv sa rozhodni.' };
      const u = v.udalosti.find(x => !x.hotova && x.x === v.hrac[0] && x.y === v.hrac[1]);
      if (!u) return { chyba: 'Žiadna udalosť.' };
      const r = P().vyhodnotVolbu(postava.nacitaj(hracId), u.udalost, b.volba, a.vysledok);
      if (r.chyba) return r;
      u.hotova = true;
      v.mapa[u.y] = v.mapa[u.y].slice(0, u.x) + '.' + v.mapa[u.y].slice(u.x + 1);
      a.vysledok.udalost = r.zaznam;
      boj.log(s, `❗ ${r.zaznam.nazov}: ${r.zaznam.text}${r.zaznam.zranenie ? ` (−${r.zaznam.zranenie} ❤)` : ''}`);
      if (r.boj) {
        // Z udalosti vznikol boj: nepriatelia sa objavia blízko.
        const m = data.nepriateliaPodlaId[r.boj.nepriatel];
        for (let i = 0; i < r.boj.pocet; i++) {
          const pole = dosah({ ...v, rezim: 'boj', pohyb: 4 }).filter(([x, y]) => vzd([x, y], v.hrac) >= 2).sort(() => Math.random() - 0.5)[0];
          if (pole) v.nepriatelia.push({ uid: v.nepriatelia.length + 1, id: m.id, nazov: m.nazov, ikona: m.ikona, hp: m.zivoty, max: m.zivoty, x: pole[0], y: pole[1], spi: false, potlaceny: 0 });
        }
        uloz(a); zacniBoj(a, hracId);
      }
      if (postava.nacitaj(hracId).zivoty <= 0) { s.koniec = 'prehra'; return prehra(a, hracId); }
      return poAkcii(a, hracId);
    }
    if (b.typ === 'chod') {
      const ciel = [Number(b.x), Number(b.y)];
      if (!pochodne(mapaZnak(v, ...ciel))) return { chyba: 'Tam sa nedá ísť.' };
      const t = trasa(v, v.hrac, ciel, { max: v.rezim === 'boj' ? v.pohyb : Infinity });
      if (!t) return { chyba: v.rezim === 'boj' ? `Tak ďaleko nedôjdeš (pohyb ${v.pohyb}).` : 'Tam sa nedostaneš.' };
      const kroky = [];
      for (const k of t) {
        v.hrac = k; kroky.push(k);
        if (v.rezim === 'boj') v.pohyb--;
        odhal(v, hracId);
        const c = mapaZnak(v, ...k);
        if (c === 'a') {
          const r = require('./artefakty').ozar(hracId, V().radiaciaZaPole);
          const dmg = kocky.medzi([1, 4]);
          postava.zmenZivoty(hracId, -dmg);
          boj.log(s, `☢ Anomália! −${dmg} ❤, ožiarenie +${Math.round(r || V().radiaciaZaPole)}.`);
          if (postava.nacitaj(hracId).zivoty <= 0) { s.koniec = 'prehra'; return prehra(a, hracId); }
        }
        if (c === '!' && v.udalosti.some(u => !u.hotova && u.x === k[0] && u.y === k[1])) { uloz(a, 'udalost'); return { ok: true, kroky, udalost: true }; }
        if (v.rezim === 'pokoj' && zobud(v, hracId)) { zacniBoj(a, hracId); break; }
      }
      if (v.rezim === 'boj') zobud(v, hracId);
      if (s.koniec === 'prehra') return prehra(a, hracId);
      const r = poAkcii(a, hracId);
      return { ...r, kroky };
    }
    if (b.typ === 'prehladat') {
      const sch = v.schranky.find(x => x.id === Number(b.id));
      if (!sch || sch.otvorena) return { chyba: 'Toto je už prehľadané.' };
      if (vzd(v.hrac, [sch.x, sch.y]) > 1) return { chyba: 'Najprv prídi bližšie.' };
      if (v.rezim === 'boj') { if (s.ab < 1) return { chyba: 'Nemáš akčný bod.' }; s.ab--; }
      sch.otvorena = true;
      const bon = postava.bonusy(postava.nacitaj(hracId)), L = data.lokalityPodlaId[v.lokalita];
      const r = loot.generuj(v.lokalita, { vynos: sch.skryta ? 1 : v.vynosK, sancaRarity: (bon.korist || 0) + (sch.skryta ? 150 : 0), pocet: sch.prva ? null : (sch.skryta ? 1 : kocky.medzi([1, Math.max(1, L.pocet[1] - 1)])), kvalitaFn: inventar.nahodnaKvalita });
      const nalez = { kde: v.miestoNazov, stanica: data.stanicePodlaId[a.stanica].nazov, cas: cas.teraz(), ...(sch.skryta ? { skryte: true } : {}) };
      r.polozky.forEach(k => a.vysledok.nalezy.push({ ...k, nalez }));
      a.vysledok.naboje += r.naboje;
      const text = [...r.polozky.map(k => `${inventar.def(k.definicia).ikona} ${inventar.def(k.definicia).nazov}${k.n > 1 ? ` ×${k.n}` : ''}`), r.naboje ? `${r.naboje} 💰` : ''].filter(Boolean).join(', ');
      boj.log(s, `${sch.ikona} ${sch.nazov}: ${text || 'nič užitočné'}.`);
      return poAkcii(a, hracId);
    }
    if (b.typ === 'odist') {
      if (vzd(v.hrac, v.vchod) > 1) return { chyba: 'Odísť sa dá len pri vchode 🚪.' };
      return koniec(a, hracId, v.rezim === 'boj');
    }
    if (b.typ === 'koniec') {
      if (v.rezim !== 'boj') return { chyba: 'Nikto ťa neohrozuje – ťahy sa nepočítajú.' };
      tahNepriatelov(a, hracId);
      if (s.koniec === 'prehra') return prehra(a, hracId);
      return poAkcii(a, hracId);
    }
    // Akcie z boja (streľba, mierená, zblízka, prebiť, liek, obrana, schopnosti, útek nie – utečieš cez vchod).
    if (!['strela', 'mierena', 'zblizka', 'prebit', 'liek', 'obrana', 'schopnost'].includes(b.typ)) return { chyba: 'Neznáma akcia.' };
    pripravCiele(v, hracId);
    // Aj spiaceho nepriateľa môžeš napadnúť (prekvapenie +2 k útoku).
    if (b.ciel !== undefined && !v.s.nepriatelia.some(n => n.uid === Number(b.ciel))) return { chyba: 'Na tento cieľ nevidíš alebo je priďaleko.' };
    const ch = boj.vykonaj(hracId, s, { typ: b.typ, predmet: b.predmet, schopnost: b.schopnost, ciel: b.ciel !== undefined && b.ciel !== null ? Number(b.ciel) : undefined });
    if (ch) { synchronizuj(v); return { chyba: ch }; }
    synchronizuj(v);
    // Hluk: výstrel zobudí okolie, útok na spiaceho zobudí jeho skupinu.
    if (['strela', 'mierena'].includes(b.typ) || (b.typ === 'schopnost' && b.ciel !== undefined)) zobud(v, hracId, V().hluk);
    const ciel = b.ciel !== undefined && b.ciel !== null ? v.nepriatelia.find(q => q.uid === Number(b.ciel)) : null;
    if (ciel) for (const n of zivi(v).filter(x => x.spi && vzd([x.x, x.y], [ciel.x, ciel.y]) <= 4)) n.spi = false;
    if (v.rezim === 'pokoj' && bdiaci(v).length) { v.rezim = 'boj'; v.s.kolo = 1; v.pohyb = v.maxPohyb ?? 4; boj.log(s, '⚠ Začína boj!'); }
    // Mimo boja sa akčné body hneď dopĺňajú (ťahy sa nepočítajú). V boji: keď dôjdu, idú nepriatelia.
    if (v.rezim === 'pokoj') s.ab = B().akcneBody;
    else if (s.ab <= 0 && !s.koniec) tahNepriatelov(a, hracId);
    if (s.koniec === 'prehra') return prehra(a, hracId);
    return poAkcii(a, hracId);
  });
}

// Náboje zo zásobníka späť do batohu a tréning zručností (ako na konci boja).
function upratBoj(v, hracId) {
  const z = boj.zbrane(hracId).strelna || inventar.vybava(hracId).hlavna;
  if (z && v.s.zasobnik > 0) inventar.pridaj(hracId, inventar.def(z.definicia).strelivo, v.s.zasobnik);
  v.s.zasobnik = 0;
  if (v.s.statistika.strelba) postava.trenujSkill(hracId, 'strelba', true);
  if (v.s.statistika.zblizka) postava.trenujSkill(hracId, 'boj_zblizka', true);
}
// Odchod cez vchod: korisť do batohu (prieskum.dokonci – daň, NPC, úspechy…).
function koniec(a, hracId, uteklSom) {
  const v = a.data.vyprava;
  upratBoj(v, hracId);
  odmenaZaZabitych(a, hracId);
  a.vysledok.vyprava = { zabitych: v.zabitych, schranky: `${v.schranky.filter(x => x.otvorena).length}/${v.schranky.length}`, utek: !!uteklSom, log: v.s.log.slice(-8) };
  if (v.zabitych || uteklSom) a.vysledok.boj = { koniec: uteklSom ? 'utek' : 'vyhra', xp: 0, log: [], stratene: {} };
  if (uteklSom) a.vysledok.sprava.push('Utiekol si z boja cez vchod.');
  return P().dokonci(hracId, a);
}
// Porážka: rovnaké následky ako prehratý boj (boj.ukonci → prieskum.poBoji: polovica koristi, 1 život, zranenie).
function prehra(a, hracId) {
  const v = a.data.vyprava;
  a.vysledok.vyprava = { zabitych: v.zabitych, schranky: `${v.schranky.filter(x => x.otvorena).length}/${v.schranky.length}`, prehra: true, log: v.s.log.slice(-8) };
  uloz(a, 'boj');
  // boj.ukonci: následky porážky, náboje zo zásobníka späť, tréning; potom prieskum.poBoji (polovica koristi) a dokonci.
  const s = { ...v.s, koniec: 'prehra', nepriatelia: zivi(v).map(n => ({ ...n, pasmo: 1 })), zdroj: { typ: 'prieskum', aktivita: a.id } };
  boj.ukonci(hracId, s);
  return { ok: true, prehra: true };
}

// ---------- Pohľad pre prehliadač ----------
function pohlad(p, a) {
  const v = a.data.vyprava, s = v.s, hracId = p.hrac_id;
  const vid = new Set(v.videne), teraz = new Set();
  const r = dohlad(v, hracId);
  for (const i of v.videne) { const x = i % v.sirka, y = Math.floor(i / v.sirka); if (vzd([x, y], v.hrac) <= r && vidno(v, v.hrac, [x, y])) teraz.add(i); }
  const st = postava.statistiky(postava.nacitaj(hracId)), zb = boj.zbrane(hracId);
  const d = zb.strelna ? inventar.def(zb.strelna.definicia) : null;
  const u = a.stav === 'udalost' ? v.udalosti.find(x => !x.hotova && x.x === v.hrac[0] && x.y === v.hrac[1]) : null;
  const ud = u ? data.udalostiPodlaId[u.udalost] : null;
  return {
    sirka: v.sirka, vyska: v.vyska, hrac: v.hrac, vchod: v.vchod, rezim: v.rezim, pohyb: v.pohyb, maxPohyb: v.maxPohyb ?? 4, pohybSkill: data.skillyPodlaId[V().pohyb.skill].nazov, miesto: v.miestoNazov,
    mapa: v.mapa.map((riadok, y) => [...riadok].map((c, x) => (vid.has(y * v.sirka + x) ? c : '?')).join('')),
    vidno: [...teraz],
    schranky: v.schranky.filter(x => vid.has(x.y * v.sirka + x.x)).map(x => ({ id: x.id, x: x.x, y: x.y, nazov: x.nazov, ikona: x.ikona, otvorena: x.otvorena, blizko: vzd(v.hrac, [x.x, x.y]) <= 1 })),
    nepriatelia: zivi(v).filter(n => viditelny(v, hracId, n)).map(n => {
      const m = data.nepriateliaPodlaId[n.id], dd = vzd([n.x, n.y], v.hrac);
      return { uid: n.uid, id: n.id, nazov: n.nazov, ikona: n.ikona, hp: n.hp, max: n.max, x: n.x, y: n.y, spi: n.spi, typ: m.typ, obrana: m.obrana, popis: m.popis,
        vzdialenost: dd, pasmo: pasmo(dd), kryt: kryt(v, [n.x, n.y], v.hrac), dostrel: dd <= V().dosahStrelby };
    }),
    dosah: dosah(v),
    pri: { vchod: vzd(v.hrac, v.vchod) <= 1 },
    boj: { kolo: s.kolo, ab: s.ab, maxAb: B().akcneBody, obrana: s.obrana, pasca: s.pasca, zasobnik: s.zasobnik, log: s.log.slice(-8),
      zivoty: postava.nacitaj(hracId).zivoty, maxZivoty: st.maxZivoty, obranaHraca: st.obrana, krvacanie: !!postava.nacitaj(hracId).krvacanie,
      strelna: d ? { nazov: d.nazov, typ: d.typ, zasobnik: s.zasobnik, max: d.zasobnik, vBatohu: inventar.pocet(hracId, d.strelivo), mody: B().typyZbrani[d.typ] } : null,
      chladna: zb.chladna ? inventar.def(zb.chladna.definicia).nazov : null, akcie: B().akcie, krytHraca: 0,
      lieky: inventar.riadky(hracId).filter(r2 => r2.miesto === 'batoh' && inventar.def(r2.definicia).pouzitie?.zivoty).map(r2 => ({ id: r2.definicia, nazov: inventar.def(r2.definicia).nazov, ikona: inventar.def(r2.definicia).ikona, mnozstvo: r2.mnozstvo })),
      schopnosti: postava.bonusy(postava.nacitaj(hracId)).schopnosti.filter(id => !data.schopnostiPodlaId[id].pasivna).map(id => ({ ...data.schopnostiPodlaId[id], cooldown: s.cooldowny[id] || 0 })) },
    korist: { nalezy: a.vysledok.nalezy.length + Object.keys(a.vysledok.korist).length, naboje: a.vysledok.naboje, xp: a.vysledok.xp, zabitych: v.zabitych },
    udalost: ud ? { id: ud.id, nazov: ud.nazov, text: ud.text, volby: P().volbyUdalosti(postava.nacitaj(hracId), ud) } : null,
  };
}

module.exports = { zacni, akcia, pohlad, limit, nacitajA, generujMapu, vidno, kryt };
