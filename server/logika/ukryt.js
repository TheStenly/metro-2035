// Úkryt hráča v tuneli (data/pravidla/ukryt.json).
//  - postaví sa v odbočke tunela na políčku 'U' (data/miestnosti.json) za náboje a suroviny z batohu,
//  - pri každej ceste týmto úsekom (oboma smermi) je úkryt jednou zo zastávok,
//  - v úkryte: odpočinok (životy, krvácanie, ožiarenie; s čakaním medzi odpočinkami), skrýša na veci, vylepšenie, opustenie,
//  - kým tam hráč nie je, môžu skrýšu vykradnúť (počíta sa až pri ďalšej návšteve, za každý herný deň zvlášť).
// Všetky zmeny peňazí a vecí prebiehajú v transakcii (volá ich cesta.js / API v db.transakcia).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const inventar = require('./inventar');
const postava = require('./postava');

const U = () => data.ukryt;
const uroven = u => U().urovne[u.uroven - 1];
const mojeUkryty = hracId => db.prepare('SELECT * FROM ukryty WHERE hrac_id = ? ORDER BY id').all(hracId);
const naUseku = (hracId, a, b) => db.prepare('SELECT * FROM ukryty WHERE hrac_id = ? AND ((z = ? AND do_stanice = ?) OR (z = ? AND do_stanice = ?))').get(hracId, a, b, b, a);
const nacitaj = (hracId, id) => db.prepare('SELECT * FROM ukryty WHERE hrac_id = ? AND id = ?').get(hracId, Number(id));

// Skrýša: predmety s miesto = 'ukryt' (patria k jedinému úkrytu hráča).
const skrysaRiadky = hracId => db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'ukryt' ORDER BY id").all(hracId);
const vahaSkryse = hracId => Math.round(skrysaRiadky(hracId).reduce((s, r) => s + (inventar.def(r.definicia)?.vaha || 0) * r.mnozstvo, 0) * 100) / 100;

// Má hráč v batohu náboje a suroviny na cenu?
function chyba(p, cena) {
  if (p.naboje < cena.naboje) return `Treba ${cena.naboje} 💰 (máš ${p.naboje}).`;
  const chyba = Object.entries(cena.suroviny).filter(([id, n]) => inventar.pocet(p.hrac_id, id) < n);
  return chyba.length ? `V batohu ti chýba: ${chyba.map(([id, n]) => `${inventar.def(id).nazov} ${inventar.pocet(p.hrac_id, id)}/${n}`).join(', ')}.` : null;
}
function zaplat(p, cena) {
  const ok = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(cena.naboje, p.hrac_id, cena.naboje).changes;
  if (!ok) throw new Error('Nedostatok nábojov.');
  for (const [id, n] of Object.entries(cena.suroviny)) if (!inventar.odoberStack(p.hrac_id, id, n)) throw new Error('Chýbajú suroviny.');
}
const cenaText = cena => [`${cena.naboje} 💰`, ...Object.entries(cena.suroviny).map(([id, n]) => `${n}× ${inventar.def(id).nazov}`)].join(', ');
const cenaPohlad = (p, cena) => ({ naboje: cena.naboje, mamNaboje: p.naboje,
  suroviny: Object.entries(cena.suroviny).map(([id, n]) => ({ id, nazov: inventar.def(id).nazov, ikona: inventar.def(id).ikona, treba: n, mam: inventar.pocet(p.hrac_id, id) })) });

// Postavenie úkrytu (volá cesta.js, keď hráč stojí pri 'U' v odbočke). usek = [z, do], miestnost = stav odbočky.
function postav(p, usek, miestnost) {
  if (mojeUkryty(p.hrac_id).length >= U().max) return { chyba: 'Úkryt už máš. Nový postavíš, až keď ten starý opustíš (v úkryte → Opustiť).' };
  const c = U().urovne[0].cena, ch = chyba(p, c);
  if (ch) return { chyba: ch };
  zaplat(p, c);
  const t = cas.teraz();
  const id = db.prepare('INSERT INTO ukryty (hrac_id, z, do_stanice, rozlozenie, nazov, uroven, vytvorene, navsteva) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .run(p.hrac_id, usek[0], usek[1], miestnost.rozlozenie, miestnost.nazov, t, t).lastInsertRowid;
  postava.zapisDennik(p.hrac_id, `Postavil si si úkryt v tuneli ${data.stanicePodlaId[usek[0]].nazov} – ${data.stanicePodlaId[usek[1]].nazov} (${miestnost.nazov}).`);
  return { ok: true, id: Number(id), sprava: `${U().urovne[0].ikona} Postavil si si úkryt: ${miestnost.nazov}. Pri každej ceste týmto tunelom sa tu môžeš zastaviť.` };
}

// Návšteva: vyhodnotí vykradnutie za dni, keď tu hráč nebol. Vráti text (alebo null).
function navsteva(hracId, u) {
  const dni = Math.floor(cas.svetUplynulo(cas.teraz() - u.navsteva) / 1440);
  db.prepare('UPDATE ukryty SET navsteva = ? WHERE id = ?').run(cas.teraz(), u.id);
  if (dni <= 0) return null;
  const sanca = U().lupez.sancaZaDen * (1 - uroven(u).ochrana / 100);
  let vykradnute = false;
  for (let i = 0; i < Math.min(dni, 30); i++) if (kocky.sanca(sanca)) { vykradnute = true; break; }
  if (!vykradnute) return null;
  const zobrali = {};
  for (const r of skrysaRiadky(hracId)) {
    const n = inventar.def(r.definicia).stack ? Math.floor(r.mnozstvo * U().lupez.podiel) : (kocky.sanca(U().lupez.podiel) ? r.mnozstvo : 0);
    if (n > 0) { inventar.odoberRiadok(r, n); zobrali[r.definicia] = (zobrali[r.definicia] || 0) + n; }
  }
  const text = Object.keys(zobrali).length ? `Niekto ti vykradol skrýšu! Zmizlo: ${Object.entries(zobrali).map(([id, n]) => `${inventar.def(id).nazov}${n > 1 ? ` ×${n}` : ''}`).join(', ')}.` : 'Niekto sa ti prehrabával v úkryte, ale nič nenašiel.';
  postava.zapisDennik(hracId, `Úkryt ${u.nazov}: ${text}`);
  return text;
}

// Odpočinok v úkryte. Vráti { ok, sprava, minut } alebo { chyba }.
function odpocinok(p, u) {
  const o = uroven(u).odpocinok, t = cas.teraz(), dalsi = u.odpocinok + cas.svetMinut(o.cooldownHodin * 60);
  if (u.odpocinok && t < dalsi) return { chyba: `Ešte nie si unavený. Ďalší odpočinok o ${Math.ceil(cas.svetUplynulo(dalsi - t) / 60)} h herného času.` };
  const st = postava.statistiky(p), plus = Math.round(st.maxZivoty * o.zivoty / 100);
  const pred = p.zivoty, po = Math.min(st.maxZivoty, p.zivoty + plus);
  db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(po, p.hrac_id);
  const casti = [`+${po - pred} ❤`];
  if (o.krvacanie && p.krvacanie) { db.prepare('UPDATE postavy SET krvacanie = 0 WHERE hrac_id = ?').run(p.hrac_id); casti.push('krvácanie zastavené'); }
  if (o.radiacia && (p.radiacia || 0) > 0) {
    const r = Math.min(p.radiacia, o.radiacia);
    db.prepare('UPDATE postavy SET radiacia = radiacia - ? WHERE hrac_id = ?').run(r, p.hrac_id);
    casti.push(`−${Math.round(r)} ☢`);
  }
  db.prepare('UPDATE ukryty SET odpocinok = ? WHERE id = ?').run(t, u.id);
  return { ok: true, sprava: `Oddýchol si v úkryte: ${casti.join(', ')}.`, minut: o.minut };
}

function vylepsi(p, u) {
  const dalsia = U().urovne[u.uroven];
  if (!dalsia) return { chyba: 'Úkryt je už na najvyššej úrovni.' };
  const ch = chyba(p, dalsia.cena);
  if (ch) return { chyba: ch };
  zaplat(p, dalsia.cena);
  db.prepare('UPDATE ukryty SET uroven = uroven + 1 WHERE id = ?').run(u.id);
  return { ok: true, sprava: `${dalsia.ikona} Úkryt vylepšený: ${dalsia.nazov}.` };
}

function opustit(p, u) {
  if (skrysaRiadky(p.hrac_id).length) return { chyba: 'Najprv si zo skrýše vezmi všetky veci.' };
  db.prepare('DELETE FROM ukryty WHERE id = ?').run(u.id);
  postava.zapisDennik(p.hrac_id, `Opustil si úkryt ${u.nazov}.`);
  return { ok: true, sprava: 'Úkryt si opustil. Môžeš si postaviť nový.' };
}

// Presun medzi batohom a skrýšou (len keď hráč stojí v úkryte – kontroluje cesta.js).
function presun(p, u, predmetId, kam, n) {
  const r = db.prepare('SELECT * FROM predmety WHERE hrac_id = ? AND id = ?').get(p.hrac_id, Number(predmetId));
  if (!r || !((r.miesto === 'batoh' && kam === 'ukryt') || (r.miesto === 'ukryt' && kam === 'batoh'))) return { chyba: 'Tento presun sa nedá.' };
  const d = inventar.def(r.definicia);
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || r.mnozstvo)));
  if (kam === 'ukryt') {
    const volno = uroven(u).skrysaKg - vahaSkryse(p.hrac_id);
    if (d.vaha && d.vaha * n > volno + 1e-9) return { chyba: `Do skrýše sa to nezmestí (voľné ${Math.max(0, Math.round(volno * 10) / 10)} kg).` };
  } else {
    const st = postava.statistiky(p);
    if (inventar.kolkoSaZmesti(p.hrac_id, { nosnost: st.nosnost, objem: st.objem }, r.definicia, n) < n) return { chyba: 'Do batohu sa to nezmestí.' };
  }
  if (d.stack) { inventar.odoberRiadok(r, n); inventar.pridaj(p.hrac_id, r.definicia, n, kam, null, { stav: r.stav }); }
  else db.prepare('UPDATE predmety SET miesto = ? WHERE id = ?').run(kam, r.id);
  return { ok: true, sprava: kam === 'ukryt' ? 'Uložené do skrýše.' : 'Vzaté do batohu.' };
}

// Pohľad pre prehliadač (zastávka „úkryt“ na ceste).
function pohlad(p, u) {
  const ur = uroven(u), dalsia = U().urovne[u.uroven], t = cas.teraz();
  const dalsiOdpocinok = u.odpocinok ? u.odpocinok + cas.svetMinut(ur.odpocinok.cooldownHodin * 60) : 0;
  const opis = r => ({ ...inventar.opis(r), miesto: r.miesto });
  return {
    id: u.id, nazov: u.nazov, uroven: u.uroven, urovenNazov: ur.nazov, ikona: ur.ikona, popis: ur.popis, ochrana: ur.ochrana,
    odpocinok: { ...ur.odpocinok, mozne: !dalsiOdpocinok || t >= dalsiOdpocinok, zaHodin: dalsiOdpocinok > t ? Math.ceil(cas.svetUplynulo(dalsiOdpocinok - t) / 60) : 0 },
    skrysa: { kapacita: ur.skrysaKg, vaha: vahaSkryse(p.hrac_id), veci: skrysaRiadky(p.hrac_id).map(opis) },
    batoh: db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'batoh' ORDER BY id").all(p.hrac_id).map(opis),
    dalsia: dalsia ? { uroven: dalsia.uroven, nazov: dalsia.nazov, ikona: dalsia.ikona, popis: dalsia.popis, cena: cenaPohlad(p, dalsia.cena), skrysaKg: dalsia.skrysaKg, ochrana: dalsia.ochrana, odpocinok: dalsia.odpocinok } : null,
  };
}
// Čo stojí postaviť úkryt (pre tlačidlo v odbočke).
const cenaStavby = p => ({ ...cenaPohlad(p, U().urovne[0].cena), text: cenaText(U().urovne[0].cena), maUkryt: mojeUkryty(p.hrac_id).length >= U().max });

module.exports = { mojeUkryty, naUseku, nacitaj, postav, navsteva, odpocinok, vylepsi, opustit, presun, pohlad, cenaStavby };
