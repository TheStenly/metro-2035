// Prieskum okolia stanice (GAME_DESIGN §10.1): časovaná aktivita.
//  1. zacni   – hráč vyberie dĺžku a miesto (alebo „kamkoľvek“), beží časovač (hráč môže odísť z hry),
//  2. vyhodnot – po skončení server raz vyhodnotí: objavenie skrytého miesta, zámok (hod k20),
//                korisť z generátora podľa typu miesta (loot.js), udalosť s voľbou a stretnutie (boj),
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
const loot = require('./loot');

const P = () => data.prieskum;
const zona = p => data.stanicePodlaId[p.stanica].prieskum;
const aktivna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stav != 'hotova' ORDER BY id DESC").get(hracId);
const posledna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'prieskum' AND stav = 'hotova' ORDER BY id DESC").get(hracId);
const rozbal = a => a && { ...a, data: JSON.parse(a.data), vysledok: JSON.parse(a.vysledok) };
const ulozAktivitu = (a, stav) => db.prepare('UPDATE aktivity SET stav = ?, data = ?, vysledok = ? WHERE id = ?').run(stav, JSON.stringify(a.data), JSON.stringify(a.vysledok), a.id);

// ---------- Miesta a ich vyčerpanie (spoločné pre všetkých hráčov) ----------
function vycerpanieMiesta(stanica, i) {
  const r = db.prepare('SELECT * FROM miesta WHERE stanica = ? AND miesto = ?').get(stanica, i);
  if (!r) return 0;
  return Math.max(0, r.vycerpanie - cas.uplynuloMinut(cas.teraz() - r.cas) * P().vycerpanie.obnovaZaMinutu);
}
function vycerpajMiesto(stanica, i) {
  const V = P().vycerpanie;
  const n = Math.min(100 - V.minimum, vycerpanieMiesta(stanica, i) + V.zaPrieskum);
  db.prepare(`INSERT INTO miesta (stanica, miesto, vycerpanie, cas) VALUES (?, ?, ?, ?)
              ON CONFLICT (stanica, miesto) DO UPDATE SET vycerpanie = excluded.vycerpanie, cas = excluded.cas`).run(stanica, i, n, cas.teraz());
}
const objavene = (hracId, stanica) => new Set(db.prepare('SELECT miesto FROM objavy WHERE hrac_id = ? AND stanica = ?').all(hracId, stanica).map(r => r.miesto));
// Miesta, kam hráč môže ísť (skryté len po objavení).
function dostupneMiesta(hracId, stanica) {
  const ob = objavene(hracId, stanica);
  return data.stanicePodlaId[stanica].prieskum.miesta.map((m, i) => ({ ...m, i })).filter(m => !m.skryte || ob.has(m.i));
}
// Priemerné vyčerpanie (pre starý ukazovateľ „výnos zóny“).
const vycerpanie = (hracId, stanica) => {
  const mm = dostupneMiesta(hracId, stanica);
  return mm.reduce((s, m) => s + vycerpanieMiesta(stanica, m.i), 0) / Math.max(1, mm.length);
};

// Nová výprava = ťahová mapa (vyprava.js). Stará časovaná verzia ostáva len pre rozbehnuté prieskumy.
function zacni(p, dlzkaId, miesto = null) {
  return require('./vyprava').zacni(p, dlzkaId, miesto);
}
function zacniCasovany(p, dlzkaId, miesto = null) {
  const d = P().dlzky.find(x => x.id === dlzkaId);
  if (!d) return { chyba: 'Vyber dĺžku prieskumu.' };
  if (miesto !== null && miesto !== undefined && miesto !== '' && !dostupneMiesta(p.hrac_id, p.stanica).some(m => m.i === Number(miesto))) return { chyba: 'Toto miesto nepoznáš.' };
  if (aktivna(p.hrac_id)) return { chyba: 'Už si na prieskume.' };
  if (require('./cesta').aktivna(p.hrac_id)) return { chyba: 'Práve cestuješ.' };
  const odmieta = require('./npc').odmietaPrieskum(p.hrac_id, dlzkaId);
  if (odmieta) return { chyba: odmieta };
  if (boj.nacitaj(p.hrac_id)) return { chyba: 'Práve bojuješ.' };
  const st = postava.statistiky(p);
  if (p.zivoty < st.maxZivoty * 0.25) return { chyba: 'Si príliš zranený. Odpočiň si alebo choď na ošetrovňu.' };
  if (inventar.nesena(p.hrac_id) > st.nosnost) return { chyba: 'Nesieš priveľa. Daj niečo do skladu.' };
  // Anomálna zóna: na povrch sa počas radiačnej búrky nedá; povrchová výprava trvá dlhšie.
  const m = miesto === null || miesto === undefined || miesto === '' ? null : zona(p).miesta[Number(miesto)];
  const z = m?.anomalia ? data.zonyPodlaId[m.anomalia] : null;
  if (z?.povrch && require('./artefakty').burkaPrebieha()) return { chyba: 'Na povrchu zúri radiačná búrka. Počkaj, kým prejde.' };
  // Rýchlosť pohybu (artefakty) skracuje alebo predlžuje prieskum.
  const rychlost = Math.max(-50, Math.min(50, st.bonusy.rychlost || 0));
  const minuty = d.minuty * (z?.povrch ? 1.5 : 1) * (1 - rychlost / 100);
  const t = cas.teraz();
  db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'prieskum', ?, ?, ?, ?, 'prebieha')")
    .run(p.hrac_id, p.stanica, JSON.stringify({ dlzka: d.id, miesto: m ? Number(miesto) : null }), t, t + cas.minut(minuty));
  return { ok: true };
}

// Po skončení časovača: korisť, udalosť, stretnutie.
function vyhodnot(p) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a) return { chyba: 'Nie si na prieskume.' };
    if (a.stav !== 'prebieha') return { ok: true };            // už vyhodnotené (napr. druhé ťuknutie)
    // Prieskum už nemá časovač: aj starý rozbehnutý (spred výprav na mape) sa dá dokončiť hneď.
    const d = P().dlzky.find(x => x.id === a.data.dlzka), z = zona(p), b = postava.bonusy(p);
    const st = data.stanicePodlaId[a.stanica];
    const v = { korist: {}, nalezy: [], naboje: 0, xp: d.xp, sprava: [] };

    // Hod na prieskum: úspech = nález navyše, kritický = skrytá priehradka. Môže odhaliť aj skryté miesto.
    const h = postava.hodNaSkill(p, 'vsimavost', 'bezna', 'prieskum');
    v.hod = h;
    v.sprava.push(`🎲 Prieskum: ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}.`);
    const ob = objavene(p.hrac_id, a.stanica);
    let miesto = null;
    const doAnomalie = a.data.miesto !== null && a.data.miesto !== undefined && !!z.miesta[a.data.miesto]?.anomalia;
    const skryte = doAnomalie ? [] : z.miesta.map((m, i) => ({ ...m, i })).filter(m => m.skryte && !ob.has(m.i));
    for (const m of skryte) {
      if (h.k20 === 20 || h.spolu >= m.pristup.dc) {
        db.prepare('INSERT OR IGNORE INTO objavy (hrac_id, stanica, miesto) VALUES (?, ?, ?)').run(p.hrac_id, a.stanica, m.i);
        v.sprava.push(`🔍 Objavil si skryté miesto: ${m.nazov}! Môžeš sa sem vracať.`);
        postava.zapisDennik(p.hrac_id, `Objavil si skryté miesto pri stanici ${st.nazov}: ${m.nazov}.`);
        miesto = m;
        break;
      }
    }
    if (!miesto) {
      const mm = dostupneMiesta(p.hrac_id, a.stanica);
      miesto = a.data.miesto !== null && a.data.miesto !== undefined ? mm.find(m => m.i === a.data.miesto) : null;
      miesto = miesto || vyberVahou(mm, m => m.vaha);
    }
    v.miesto = { nazov: miesto.nazov, typ: data.lokalityPodlaId[miesto.typ].nazov, typId: miesto.typ };
    let extraStretnutie = 0;

    // Zamknuté miesto: hod na skill (páčidlo, multimeter... pridávajú bonus cez výbavu).
    let lokalita = miesto.typ, vnutri = true;
    if (miesto.pristup) {
      const z2 = postava.hodNaSkill(p, miesto.pristup.skill, miesto.pristup.dc, 'zamok:' + miesto.nazov);
      v.zamok = { popis: miesto.pristup.popis, hod: z2 };
      const text = `🔐 ${miesto.pristup.popis}: ${z2.k20}${z2.bonus >= 0 ? '+' : ''}${z2.bonus}=${z2.spolu} vs ${z2.dc}`;
      if (kocky.aspoňCiastocne(z2.vysledok)) {
        v.sprava.push(`${text} – dnu si sa dostal${z2.vysledok === 'ciastocny' ? ', ale s hlukom' : ''}.`);
        if (z2.vysledok === 'ciastocny') extraStretnutie = 0.2;
      } else {
        vnutri = false;
        v.sprava.push(`${text} – nepodarilo sa. Prehľadal si aspoň okolie.`);
        lokalita = 'tunel';
      }
    }
    const vynos = (100 - vycerpanieMiesta(a.stanica, miesto.i)) / 100;
    if (vnutri) vycerpajMiesto(a.stanica, miesto.i);
    v.vynos = Math.round(vynos * 100);
    if (vynos < 0.99) v.sprava.push(`Miesto je čiastočne vyplienené (výnos ${v.vynos} %). Časom sa obnoví.`);

    // Korisť z generátora. Bonus „korist“ z výbavy a povolania zvyšuje šancu na vzácne veci.
    const hodov = d.hody + (h.vysledok === 'kritickyUspech' ? 1 : kocky.uspel(h.vysledok) ? 1 : 0);
    const L = data.lokalityPodlaId[lokalita];
    const nalez = { kde: miesto.nazov, stanica: st.nazov, cas: cas.teraz() };
    for (let i = 0; i < hodov; i++) {
      const r = loot.generuj(lokalita, { vynos: vnutri ? vynos : 1, sancaRarity: b.korist || 0, pocet: i === 0 ? null : kocky.medzi([1, Math.max(1, L.pocet[1] - 1)]), kvalitaFn: inventar.nahodnaKvalita });
      v.naboje += r.naboje;
      r.polozky.forEach(k => v.nalezy.push({ ...k, nalez }));
    }
    if (h.vysledok === 'kritickyUspech') {
      const r = loot.generuj(lokalita, { vynos: 1, sancaRarity: 150 + (b.korist || 0), pocet: 1, kvalitaFn: inventar.nahodnaKvalita });
      r.polozky.forEach(k => v.nalezy.push({ ...k, nalez: { ...nalez, skryte: true } }));
      if (r.polozky.length) v.sprava.push('🍀 Kritický úspech: našiel si skrytú priehradku!');
    }
    // Anomálna zóna: prechody anomáliami, radiácia a artefakty; stretnúť sa dá jej strážcov.
    let strazcovia = z.stretnutia, sancaStretnutia = d.stretnutie + extraStretnutie;
    if (miesto.anomalia) {
      const r = require('./artefakty').vyprava(p, miesto.anomalia, d.id, v);
      strazcovia = r.strazcovia; sancaStretnutia = r.stretnutie + extraStretnutie;
    }
    sancaStretnutia *= Math.max(0, 1 + (b.hluk || 0) / 100);   // hluk (artefakty) priťahuje nepriateľov, ticho ich odpudzuje
    a.vysledok = v;
    // Udalosť a stretnutie sa rozhodnú hneď (aby sa nedalo "prehadzovať").
    const kandidati = data.udalosti.filter(u => u.prostredie.includes(z.prostredie) || u.prostredie.includes('vsade'));
    if (kandidati.length && kocky.sanca(d.udalost)) a.data.udalost = vyberVahou(kandidati, u => u.vaha || 1).id;
    if (kocky.sanca(sancaStretnutia)) {
      const st = vyberVahou(strazcovia, s => s.vaha);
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
    if (a.data.vyprava) return require('./vyprava').akcia(p, { typ: 'volba', volba });
    const r = vyhodnotVolbu(p, a.data.udalost, volba, a.vysledok);
    if (r.chyba) return r;
    a.vysledok.udalost = r.zaznam;
    if (r.boj) a.data.stretnutie = r.boj;
    delete a.data.udalost;
    return pokracuj(p, a);
  });
}

// Vyhodnotí voľbu v udalosti (hod k20, odmena do v.korist/naboje/xp, zranenie). Spoločné pre prieskum aj cestu tunelom.
// Vráti { zaznam, boj } – boj = skupina nepriateľov, ak z udalosti vznikne boj.
function vyhodnotVolbu(p, udalostId, volba, v) {
  {
    const u = data.udalostiPodlaId[udalostId];
    const vol = u.volby[Number(volba)];
    if (!vol) return { chyba: 'Neznáma voľba.' };
    let h = null, uspech = true;
    if (vol.hod) {
      h = postava.hodNaSkill(p, vol.hod.skill, vol.hod.dc, 'udalost:' + u.id);
      uspech = kocky.aspoňCiastocne(h.vysledok);
    }
    const vetva = uspech ? vol.uspech : vol.neuspech;
    const o = vetva.odmena || {}, n = vetva.nasledky || {};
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
    return { zaznam: { nazov: u.nazov, volba: vol.text, text: vetva.text, hod: h, uspech, zranenie, xp, ciastocny: h?.vysledok === 'ciastocny' }, boj: n.boj ? { ...n.boj } : null };
  }
}

// Možnosti udalosti pre prehliadač (so šancou na úspech pri hode).
function volbyUdalosti(p, u) {
  return u.volby.map((v, i) => {
    if (!v.hod) return { index: i, text: v.text };
    const b = postava.bonusHodu(p, v.hod.skill);
    return { index: i, text: v.text, skill: data.skillyPodlaId[v.hod.skill].nazov, dc: v.hod.dc, bonus: b.spolu, sance: kocky.sance(b.spolu, v.hod.dc) };
  });
}

// Volá boj.js po skončení boja, ktorý vznikol na prieskume.
function poBoji(hracId, aktivitaId, b) {
  const a = rozbal(db.prepare("SELECT * FROM aktivity WHERE id = ? AND hrac_id = ? AND stav = 'boj'").get(aktivitaId, hracId));
  if (!a) return;
  const v = a.vysledok;
  if (b.koniec === 'vyhra') {
    for (const [id, n] of Object.entries(b.korist)) v.korist[id] = (v.korist[id] || 0) + n;
    (v.nalezy = v.nalezy || []).push(...(b.nalezy || []));
    v.naboje += b.naboje;
    v.xp += b.xp;
  } else if (b.koniec === 'prehra') {
    // Porážka: polovica nazbieranej koristi zostane v tuneli.
    for (const id of Object.keys(v.korist)) v.korist[id] = Math.floor(v.korist[id] / 2);
    v.nalezy = v.nalezy || [];
    const nechane = v.nalezy.filter((_, i) => i % 2 === 1);
    v.nalezy = v.nalezy.filter((_, i) => i % 2 === 0);
    nechane.forEach(k => { if (inventar.def(k.definicia).unikatny) loot.uvolniUnikat(k.definicia); });
    v.naboje = Math.floor(v.naboje / 2);
    v.xp = Math.floor(v.xp / 2);
  }
  v.boj = { koniec: b.koniec, xp: b.xp, log: b.log, stratene: b.stratene };
  dokonci(hracId, a);
}

// Nálezy do batohu (koľko sa zmestí, zvyšok ostane ležať). Zapíše do v.ziskane / v.nezmestilo / v.vzacne.
// Spoločné pre prieskum aj cestu tunelom.
function ulozNalezy(hracId, nalezy, stanicaNazov, v) {
  const p = postava.nacitaj(hracId), sts = postava.statistiky(p), limity = { nosnost: sts.nosnost, objem: sts.objem };
  v.ziskane ||= {}; v.nezmestilo ||= {}; v.vzacne ||= [];
  const st = { nazov: stanicaNazov };
  for (const k of nalezy) {
    const d = inventar.def(k.definicia);
    const ok = inventar.kolkoSaZmesti(hracId, limity, k.definicia, k.n);
    if (ok > 0) {
      inventar.pridaj(hracId, k.definicia, ok, 'batoh', k.kvalita, { stav: k.stav, zivotnost: k.zivotnost, nalez: k.nalez });
      v.ziskane[k.definicia] = (v.ziskane[k.definicia] || 0) + ok;
      if (loot.zapisNalez(hracId, k, st.nazov, k.nalez?.kde)) {
        v.vzacne.push(k.definicia);
        require('./uspechy').udalost(hracId, 'vzacny_nalez');
        postava.zapisDennik(hracId, `Vzácny nález: ${d.nazov} (${data.raritaPodlaId[d.rarita].nazov.toLowerCase()}).`);
      }
    }
    if (ok < k.n) {
      v.nezmestilo[k.definicia] = (v.nezmestilo[k.definicia] || 0) + k.n - ok;
      if (d.unikatny) loot.uvolniUnikat(k.definicia, k.n - ok);
    }
  }
}

// Korisť do batohu (koľko sa zmestí), náboje, XP. Aktivita je hotová.
function dokonci(hracId, a) {
  const v = a.vysledok;
  v.ziskane = {}; v.nezmestilo = {}; v.vzacne = []; v.nalezy = v.nalezy || []; v.korist = v.korist || {};
  // Pevné odmeny (udalosti, korisť z nepriateľov) dostanú stav podľa pôvodu, ako všetko ostatné.
  for (const [id, n] of Object.entries(v.korist)) if (n > 0) v.nalezy.push(loot.kusZDefinicie(id, n, inventar.nahodnaKvalita));
  v.korist = {};
  const st = data.stanicePodlaId[a.stanica];
  ulozNalezy(hracId, v.nalezy, st.nazov, v);
  v.nalezy = [];
  // Daň z koristi podľa zákonov domovskej stanice (platia len jej občania).
  const dan = require('./sprava').danZKoristi(hracId, a.stanica, v.naboje);
  if (dan) { v.naboje -= dan; (v.sprava = v.sprava || []).push(`Daň stanici: −${dan} 💰.`); }
  db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(v.naboje, hracId);
  v.novaUroven = postava.pridajXp(hracId, v.xp);
  // Úlohy NPC („preskúmaj miesto“) a nálada spoločníka.
  const spr = require('./npc').poPrieskume(hracId, a.stanica, v.miesto?.nazov, v.boj?.koniec);
  if (spr) (v.sprava = v.sprava || []).push(spr);
  const stretnutie = require('./npc').stretnutieDoma(hracId, a.stanica);   // vzdialená postava doma (denný cyklus)
  if (stretnutie) (v.sprava = v.sprava || []).push(stretnutie);
  const spr2 = require('./rekruti').poPrieskume(hracId, v.boj?.koniec);
  if (spr2) (v.sprava = v.sprava || []).push(spr2);
  const sp = require('./npc').sprievod(hracId);
  if (sp) v.spolocnik = data.npcPodlaId[sp].meno;
  if (Object.keys(v.ziskane).length) postava.trenujSkill(hracId, 'prezitie', true);
  require('./uspechy').udalost(hracId, 'prieskum_hotovy');
  ulozAktivitu(a, 'hotova');
  return { ok: true, stav: 'hotova' };
}

// Pre prehliadač: dĺžky, čo práve beží, udalosť a posledný výsledok.
function prehlad(p) {
  const z = zona(p), a = rozbal(aktivna(p.hrac_id)), h = rozbal(posledna(p.hrac_id));
  const nazvy = o => Object.entries(o || {}).map(([id, n]) => ({ nazov: inventar.def(id).nazov, ikona: inventar.def(id).ikona, n }));
  let udalost = null;
  if (a?.stav === 'udalost' && !a.data.vyprava) {
    const u = data.udalostiPodlaId[a.data.udalost];
    udalost = { id: u.id, nazov: u.nazov, text: u.text, volby: volbyUdalosti(p, u) };
  }
  const vysl = h && h.zaciatok > cas.teraz() - 24 * 3600 * 1000 ? {
    ...h.vysledok, ziskane: nazvy(h.vysledok.ziskane), vzacne: (h.vysledok.vzacne || []).map(id => ({ nazov: inventar.def(id).nazov, ikona: inventar.def(id).ikona, rarita: data.raritaPodlaId[inventar.def(id).rarita] })), nezmestilo: nazvy(h.vysledok.nezmestilo),
    boj: h.vysledok.boj ? { ...h.vysledok.boj, stratene: nazvy(h.vysledok.boj.stratene) } : null, id: h.id,
  } : null;
  return {
    zona: { nazov: z.nazov, popis: z.popis, vynos: Math.round(100 - vycerpanie(p.hrac_id, p.stanica)),
      nepriatelia: [...new Set(z.stretnutia.map(s => data.nepriateliaPodlaId[s.nepriatel].nazov))],
      miesta: dostupneMiesta(p.hrac_id, p.stanica).map(m => ({ i: m.i, nazov: m.nazov, typId: m.typ, typ: data.lokalityPodlaId[m.typ].nazov,
        anomalia: m.anomalia ? require('./artefakty').prehladZony(p.hrac_id, m.anomalia) : null,
        popisTypu: data.lokalityPodlaId[m.typ].popis, vynos: Math.round(100 - vycerpanieMiesta(p.stanica, m.i)),
        zamok: m.pristup ? { popis: m.pristup.popis, skill: data.skillyPodlaId[m.pristup.skill].nazov, dc: m.pristup.dc,
          sance: kocky.sance(postava.bonusHodu(p, m.pristup.skill).spolu, m.pristup.dc) } : null, skryte: !!m.skryte })),
      skrytych: z.miesta.filter(m => m.skryte).length - z.miesta.filter((m, i) => m.skryte && objavene(p.hrac_id, p.stanica).has(i)).length },
    dlzky: P().dlzky.map(d => ({ ...d, trvanieMs: cas.minut(d.minuty), mapa: P().vyprava.mapy[d.id] })),
    aktivna: a ? { stav: a.stav, zaciatok: a.zaciatok, koniec: Math.min(a.koniec, cas.teraz()), dlzka: a.data.dlzka } : null,
    vyprava: a && a.data.vyprava && ['taktika', 'udalost'].includes(a.stav) ? require('./vyprava').pohlad(p, a) : null,
    limit: require('./vyprava').limit(p.hrac_id),
    udalost,
    posledny: vysl,
  };
}

module.exports = { zacniCasovany, dokonci, zona, objavene, vycerpanieMiesta, vycerpajMiesto, ulozAktivitu, rozbal, zacni, vyhodnot, udalost, poBoji, prehlad, aktivna, vycerpanie, vycerpanieMiesta, dostupneMiesta, vyhodnotVolbu, volbyUdalosti, ulozNalezy, vyberVahou };
