// Prieskum okolia stanice (GAME_DESIGN §10.1): časovaná aktivita.
//  1. zacni   – hráč vyberie dĺžku, beží časovač (server pozná koniec, hráč môže odísť z hry),
//  2. vyhodnot – po skončení server raz vyhodnotí korisť, prípadnú udalosť s voľbou a stretnutie (boj),
//  3. udalost  – hráč si vyberie možnosť, server hodí k20,
//  4. boj      – ak treba (pozri boj.js), po boji sa vráti sem cez poBoji,
//  5. hotovo   – korisť ide do batohu (čo sa nezmestí, ostane ležať), XP a vyčerpanie zóny.
// Stav aktivity sa mení len dopredu (prebieha -> udalost/boj -> hotova) v transakcii: odmenu nejde vybrať dvakrát.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');
const inventar = require('./inventar');
const postava = require('./postava');
const boj = require('./boj');

const P = () => data.prieskum;
const zona = p => data.stanicePodlaId[p.stanica].prieskum;
const aktivna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stav != 'hotova' ORDER BY id DESC").get(hracId);
const posledna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stav = 'hotova' ORDER BY id DESC").get(hracId);
const rozbal = a => a && { ...a, data: JSON.parse(a.data), vysledok: JSON.parse(a.vysledok) };
const ulozAktivitu = (a, stav) => db.prepare('UPDATE aktivity SET stav = ?, data = ?, vysledok = ? WHERE id = ?').run(stav, JSON.stringify(a.data), JSON.stringify(a.vysledok), a.id);

// Vyčerpanie zóny: koľko % výnosu chýba (obnovuje sa v čase).
function vycerpanie(hracId, stanica) {
  const r = db.prepare('SELECT * FROM zony WHERE hrac_id = ? AND stanica = ?').get(hracId, stanica);
  if (!r) return 0;
  return Math.max(0, r.vycerpanie - cas.uplynuloMinut(cas.teraz() - r.cas) * P().vycerpanie.obnovaZaMinutu);
}
function vycerpaj(hracId, stanica) {
  const V = P().vycerpanie;
  const n = Math.min(100 - V.minimum, vycerpanie(hracId, stanica) + V.zaPrieskum);
  db.prepare(`INSERT INTO zony (hrac_id, stanica, vycerpanie, cas) VALUES (?, ?, ?, ?)
              ON CONFLICT (hrac_id, stanica) DO UPDATE SET vycerpanie = excluded.vycerpanie, cas = excluded.cas`).run(hracId, stanica, n, cas.teraz());
}

function zacni(p, dlzkaId) {
  const d = P().dlzky.find(x => x.id === dlzkaId);
  if (!d) return { chyba: 'Vyber dĺžku prieskumu.' };
  if (aktivna(p.hrac_id)) return { chyba: 'Už si na prieskume.' };
  if (boj.nacitaj(p.hrac_id)) return { chyba: 'Práve bojuješ.' };
  const st = postava.statistiky(p);
  if (p.zivoty < st.maxZivoty * 0.25) return { chyba: 'Si príliš zranený. Odpočiň si alebo choď na ošetrovňu.' };
  if (inventar.nesena(p.hrac_id) > st.nosnost) return { chyba: 'Nesieš priveľa. Daj niečo do skladu.' };
  const t = cas.teraz();
  db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'prieskum', ?, ?, ?, ?, 'prebieha')")
    .run(p.hrac_id, p.stanica, JSON.stringify({ dlzka: d.id }), t, t + cas.minut(d.minuty));
  return { ok: true };
}

// Po skončení časovača: korisť, udalosť, stretnutie.
function vyhodnot(p) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a) return { chyba: 'Nie si na prieskume.' };
    if (a.stav !== 'prebieha') return { ok: true };            // už vyhodnotené (napr. druhé ťuknutie)
    if (cas.teraz() < a.koniec) return { chyba: 'Prieskum ešte nie je hotový.' };
    const d = P().dlzky.find(x => x.id === a.data.dlzka), z = zona(p), b = postava.bonusy(p);
    const vynos = (100 - vycerpanie(p.hrac_id, a.stanica)) / 100;
    vycerpaj(p.hrac_id, a.stanica);

    // Hod na prieskum: úspech = jeden hod koristi navyše, kritický = dva.
    const h = postava.hodNaSkill(p, 'prieskum', 'bezna', 'prieskum');
    const hodov = d.hody + (h.vysledok === 'kritickyUspech' ? 2 : kocky.uspel(h.vysledok) ? 1 : 0);
    const v = { korist: {}, naboje: 0, xp: d.xp, sprava: [], hod: h, vynos: Math.round(vynos * 100) };
    v.sprava.push(`🎲 Prieskum: ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc} – ${hodov > d.hody ? 'našiel si niečo navyše.' : 'nič navyše.'}`);
    if (vynos < 0.99) v.sprava.push(`Zóna je vyčerpaná, výnos ${Math.round(vynos * 100)} %. Časom sa obnoví.`);
    for (let i = 0; i < hodov; i++) {
      const r = boj.hodKoristi(z.korist, b.korist || 0, vynos);
      v.naboje += r.naboje;
      for (const [id, n] of Object.entries(r.predmety)) v.korist[id] = (v.korist[id] || 0) + n;
      if (r.dvojita) v.sprava.push('🍀 Šťastný nález – dvojitá korisť!');
    }
    a.vysledok = v;
    // Udalosť a stretnutie sa rozhodnú hneď (aby sa nedalo "prehadzovať").
    const kandidati = data.udalosti.filter(u => u.prostredie.includes(z.prostredie) || u.prostredie.includes('vsade'));
    if (kandidati.length && kocky.sanca(d.udalost)) a.data.udalost = vyberVahou(kandidati, u => u.vaha || 1).id;
    if (kocky.sanca(d.stretnutie)) {
      const st = vyberVahou(z.stretnutia, s => s.vaha);
      a.data.stretnutie = { nepriatel: st.nepriatel, pocet: kocky.medzi(st.pocet) };
    }
    return pokracuj(p, a);
  });
}

function vyberVahou(zoznam, vaha) {
  const spolu = zoznam.reduce((s, x) => s + vaha(x), 0);
  let r = kocky.medzi([1, Math.max(1, Math.round(spolu * 100))]) / 100;
  for (const x of zoznam) if ((r -= vaha(x)) <= 0) return x;
  return zoznam[zoznam.length - 1];
}

// Ďalší krok: udalosť -> boj -> hotovo.
function pokracuj(p, a) {
  if (a.data.udalost) { ulozAktivitu(a, 'udalost'); return { ok: true, stav: 'udalost' }; }
  if (a.data.stretnutie) {
    const s = a.data.stretnutie;
    delete a.data.stretnutie;
    ulozAktivitu(a, 'boj');
    const r = boj.zacni(p.hrac_id, [s], { typ: 'prieskum', aktivita: a.id }, { tma: true });
    return r.koniec ? { ok: true, stav: 'hotova' } : { ok: true, stav: 'boj' };
  }
  return dokonci(p.hrac_id, a);
}

// Hráč si vybral možnosť v udalosti.
function udalost(p, volba) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a || a.stav !== 'udalost') return { chyba: 'Žiadna udalosť nečaká.' };
    const u = data.udalostiPodlaId[a.data.udalost];
    const vol = u.volby[Number(volba)];
    if (!vol) return { chyba: 'Neznáma voľba.' };
    let h = null, uspech = true;
    if (vol.hod) {
      h = postava.hodNaSkill(p, vol.hod.skill, vol.hod.dc, 'udalost:' + u.id);
      uspech = kocky.aspoňCiastocne(h.vysledok);
    }
    const vetva = uspech ? vol.uspech : vol.neuspech;
    const v = a.vysledok, o = vetva.odmena || {}, n = vetva.nasledky || {};
    for (const [id, k] of Object.entries(o.predmety || {})) v.korist[id] = (v.korist[id] || 0) + k;
    v.naboje += o.naboje || 0;
    let xp = o.xp || 0;
    if (h?.vysledok === 'kritickyUspech') xp *= 2;
    v.xp += xp;
    let zranenie = n.zranenie ? kocky.medzi(n.zranenie) : 0;
    if (h?.vysledok === 'ciastocny') zranenie += kocky.medzi([2, 5]);
    if (h?.vysledok === 'kritickyNeuspech') zranenie += kocky.medzi([2, 6]);
    if (zranenie) {
      const z = postava.zmenZivoty(p.hrac_id, -zranenie);
      if (z <= 0) db.prepare('UPDATE postavy SET zivoty = 1, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + cas.minut(data.cas.zranenieMinut), p.hrac_id);
    }
    v.udalost = { nazov: u.nazov, volba: vol.text, text: vetva.text, hod: h, uspech, zranenie, xp, ciastocny: h?.vysledok === 'ciastocny' };
    if (n.boj) a.data.stretnutie = { ...n.boj };
    delete a.data.udalost;
    return pokracuj(p, a);
  });
}

// Volá boj.js po skončení boja, ktorý vznikol na prieskume.
function poBoji(hracId, aktivitaId, b) {
  const a = rozbal(db.prepare("SELECT * FROM aktivity WHERE id = ? AND hrac_id = ? AND stav = 'boj'").get(aktivitaId, hracId));
  if (!a) return;
  const v = a.vysledok;
  if (b.koniec === 'vyhra') {
    for (const [id, n] of Object.entries(b.korist)) v.korist[id] = (v.korist[id] || 0) + n;
    v.naboje += b.naboje;
    v.xp += b.xp;
  } else if (b.koniec === 'prehra') {
    // Porážka: polovica nazbieranej koristi zostane v tuneli.
    for (const id of Object.keys(v.korist)) v.korist[id] = Math.floor(v.korist[id] / 2);
    v.naboje = Math.floor(v.naboje / 2);
    v.xp = Math.floor(v.xp / 2);
  }
  v.boj = { koniec: b.koniec, xp: b.xp, log: b.log, stratene: b.stratene };
  dokonci(hracId, a);
}

// Korisť do batohu (koľko sa zmestí), náboje, XP. Aktivita je hotová.
function dokonci(hracId, a) {
  const p = postava.nacitaj(hracId), v = a.vysledok;
  const nosnost = postava.statistiky(p).nosnost;
  v.ziskane = {}; v.nezmestilo = {};
  for (const [id, n] of Object.entries(v.korist)) {
    if (n <= 0) continue;
    const d = inventar.def(id);
    const ok = inventar.kolkoSaZmesti(hracId, nosnost, id, n);
    if (ok > 0) inventar.pridaj(hracId, id, ok, 'batoh', d.stack ? null : inventar.nahodnaKvalita());
    if (ok) v.ziskane[id] = ok;
    if (ok < n) v.nezmestilo[id] = n - ok;
  }
  db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(v.naboje, hracId);
  v.novaUroven = postava.pridajXp(hracId, v.xp);
  if (Object.keys(v.ziskane).length) postava.trenujSkill(hracId, 'zber', true);
  ulozAktivitu(a, 'hotova');
  return { ok: true, stav: 'hotova' };
}

// Pre prehliadač: dĺžky, čo práve beží, udalosť a posledný výsledok.
function prehlad(p) {
  const z = zona(p), a = rozbal(aktivna(p.hrac_id)), h = rozbal(posledna(p.hrac_id));
  const nazvy = o => Object.entries(o || {}).map(([id, n]) => ({ nazov: inventar.def(id).nazov, ikona: inventar.def(id).ikona, n }));
  let udalost = null;
  if (a?.stav === 'udalost') {
    const u = data.udalostiPodlaId[a.data.udalost];
    udalost = { nazov: u.nazov, text: u.text, volby: u.volby.map((v, i) => {
      if (!v.hod) return { index: i, text: v.text };
      const b = postava.bonusHodu(p, v.hod.skill);
      return { index: i, text: v.text, skill: data.skillyPodlaId[v.hod.skill].nazov, dc: v.hod.dc, bonus: b.spolu, sance: kocky.sance(b.spolu, v.hod.dc) };
    }) };
  }
  const vysl = h && h.zaciatok > cas.teraz() - 24 * 3600 * 1000 ? {
    ...h.vysledok, ziskane: nazvy(h.vysledok.ziskane), nezmestilo: nazvy(h.vysledok.nezmestilo),
    boj: h.vysledok.boj ? { ...h.vysledok.boj, stratene: nazvy(h.vysledok.boj.stratene) } : null, id: h.id,
  } : null;
  return {
    zona: { nazov: z.nazov, popis: z.popis, vynos: Math.round(100 - vycerpanie(p.hrac_id, p.stanica)),
      nepriatelia: [...new Set(z.stretnutia.map(s => data.nepriateliaPodlaId[s.nepriatel].nazov))] },
    dlzky: P().dlzky.map(d => ({ ...d, trvanieMs: cas.minut(d.minuty) })),
    aktivna: a ? { stav: a.stav, zaciatok: a.zaciatok, koniec: a.koniec, dlzka: a.data.dlzka } : null,
    udalost,
    posledny: vysl,
  };
}

module.exports = { zacni, vyhodnot, udalost, poBoji, prehlad, aktivna, vycerpanie };
