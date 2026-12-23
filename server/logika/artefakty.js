// Artefakty, radiácia, anomálne zóny a radiačné búrky (data/anomalie.json, data/predmety/artefakty.json).
//
//  • Artefakty sa nosia na opasku (sloty artefakt1…N, počet dáva opasok a brnenie). Ich efekt sa sčíta s výbavou
//    v postava.bonusy – navyše synergie, konflikty a rezonancia (3+ artefakty z rovnakej anomálie).
//  • Radiácia: hladina ožiarenia postavy. Rastie z artefaktov (na opasku naplno, v batohu bez puzdra z polovice)
//    a z anomálií, klesá časom a liekmi. Vyššie úrovne dávajú postihy.
//  • Anomálne zóny sú miesta v prieskume vybraných staníc. Artefakty v nich ležia v tabuľke zony_artefakty:
//    podzemné sa dopĺňajú samy časom, povrchové len po radiačnej búrke.
//  • Radiačná búrka sa plánuje sama (hodinová údržba), ohlási sa vopred; počas nej sa na povrch nedá.
// Všetko počíta server; čas je herný čas sveta (cas.svetUplynulo).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const inventar = require('./inventar');

const AN = () => data.anomalie;
const HODINA = () => cas.svetMinut(60);   // jedna herná hodina v milisekundách
const jeArtefakt = id => inventar.def(id)?.kategoria === 'artefakty';

// ---------- Opasok ----------
// Počet slotov na artefakty z výbavy (opasok, brnenie…), najviac maxSlotov.
function slotyArtefaktov(hracId, vybava = inventar.vybava(hracId)) {
  let n = 0;
  for (const r of Object.values(vybava)) if (r.zivotnost === null || r.zivotnost > 0) n += inventar.def(r.definicia).slotyArtefaktov || 0;
  return Math.min(AN().maxSlotov, n);
}
// Artefakty, ktoré má hráč na opasku (riadky z výbavy).
const naOpasku = (hracId, vybava = inventar.vybava(hracId)) => data.SLOTY_ARTEFAKTOV.map(s => vybava[s]).filter(Boolean);

// Keď sa zmenší počet slotov (zložil opasok), artefakty navyše idú do batohu.
function upratOpasok(hracId) {
  const v = inventar.vybava(hracId), n = slotyArtefaktov(hracId, v);
  data.SLOTY_ARTEFAKTOV.slice(n).forEach(s => { if (v[s]) db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE id = ?").run(v[s].id); });
}

// ---------- Efekty ----------
// Efekty artefaktov, ktoré nie sú v samotnom predmete: synergie, konflikty, rezonancia, tienenie opaska.
function extraEfekty(hracId, vybava = inventar.vybava(hracId)) {
  const nosene = naOpasku(hracId, vybava).map(r => r.definicia);
  const mam = new Set(nosene), e = [], aktivne = [];
  for (const x of [...AN().synergie, ...AN().konflikty]) if (x.artefakty.every(a => mam.has(a))) { e.push(x.efekt); aktivne.push({ id: x.id, nazov: x.nazov, popis: x.popis, synergia: AN().synergie.includes(x) }); }
  // Rezonancia: 3+ artefakty z rovnakej anomálie.
  const R = AN().rezonancia, pocty = {};
  for (const id of nosene) { const a = inventar.def(id).anomalia; pocty[a] = (pocty[a] || 0) + 1; }
  for (const [a, n] of Object.entries(pocty)) if (n >= R.pocet) {
    const typ = data.anomaliePodlaId[a].typ;
    e.push({ ...R.efekt, odolnost: { [typ]: R.odolnostBonus } });
    aktivne.push({ id: `rezonancia_${a}`, nazov: `Rezonancia: ${data.anomaliePodlaId[a].nazov}`, popis: R.popis, synergia: true });
  }
  // Tienenie opaska (olovo) znižuje žiarenie artefaktov na opasku.
  const tienenie = Object.values(vybava).reduce((s, r) => s + (inventar.def(r.definicia).tienenie || 0), 0);
  if (tienenie) {
    const ziarenie = nosene.reduce((s, id) => s + Math.max(0, inventar.def(id).efekt.radiacia || 0), 0);
    if (ziarenie) e.push({ radiacia: -Math.round(ziarenie * Math.min(100, tienenie) / 100 * 10) / 10 });
  }
  return { efekty: e, aktivne };
}

// Úroveň ožiarenia (alebo null) a jej efekt.
const urovenRadiacie = hladina => [...AN().radiacia.urovne].reverse().find(u => hladina >= u.od) || null;

// Odolnosť proti typu poškodenia (percentá, najviac maxOdolnost; záporná = zraniteľnosť).
const odolnost = (b, typ) => Math.max(-100, Math.min(AN().maxOdolnost, b.odolnost?.[typ] || 0));
// Poškodenie po odolnosti.
const poOdolnosti = (b, typ, dmg) => Math.max(0, Math.round(dmg * (1 - odolnost(b, typ) / 100)));

// ---------- Radiácia ----------
// Žiarenie artefaktov v batohu bez puzdra (každé puzdro zatieni jeden artefakt).
function ziarenieBatohu(hracId) {
  const rr = db.prepare("SELECT definicia, mnozstvo FROM predmety WHERE hrac_id = ? AND miesto = 'batoh'").all(hracId);
  const puzdier = rr.reduce((s, r) => s + (inventar.def(r.definicia).puzdro || 0) * r.mnozstvo, 0);
  const ziariace = rr.filter(r => jeArtefakt(r.definicia)).flatMap(r => Array(r.mnozstvo).fill(Math.max(0, inventar.def(r.definicia).efekt.radiacia || 0)))
    .sort((a, b) => b - a).slice(puzdier);   // puzdrá idú najprv na najsilnejšie
  return ziariace.reduce((s, x) => s + x, 0) * AN().vBatohuZiari;
}

// Dobehne radiáciu a pomalé účinky (strata/prírastok životov za hodinu) od posledného výpočtu.
// Volá sa z postava.regeneruj (pri každej požiadavke hráča).
function aktualizuj(hracId) {
  const postava = require('./postava');
  const p = postava.nacitaj(hracId);
  if (!p) return;
  const t = cas.teraz();
  if (!p.radiacia_cas) { db.prepare('UPDATE postavy SET radiacia_cas = ? WHERE hrac_id = ?').run(t, hracId); return; }
  const hodin = cas.svetUplynulo(t - p.radiacia_cas) / 60;
  if (hodin < 0.05) return;
  const b = postava.bonusy(p);
  const prirastok = (b.radiacia || 0) + ziarenieBatohu(hracId);
  const R = AN().radiacia;
  let rad = p.radiacia + prirastok * hodin;
  if (prirastok <= 0) rad -= R.pokles * hodin;   // telo sa čistí, len keď nič nežiari
  rad = Math.max(0, Math.min(R.max, rad));
  db.prepare('UPDATE postavy SET radiacia = ?, radiacia_cas = ? WHERE hrac_id = ?').run(Math.round(rad * 10) / 10, t, hracId);
  // Strata (alebo prírastok) životov za hodinu z artefaktov a ožiarenia. Neklesne pod 1 – z ožiarenia sa nezomiera, len trpí.
  const zaHodinu = b.zivotyZaHodinu || 0;
  const zmena = Math.trunc(zaHodinu * hodin);
  if (zmena) {
    const max = postava.statistiky(p).maxZivoty;
    db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(Math.max(1, Math.min(max, p.zivoty + zmena)), hracId);
  }
}

// Pridá ožiarenie (z anomálie, búrky…). Odolnosť proti radiácii ho zníži. Vráti skutočný prírastok.
function ozar(hracId, n) {
  if (!(n > 0)) return 0;
  const postava = require('./postava');
  aktualizuj(hracId);
  const p = postava.nacitaj(hracId);
  const kolko = Math.round(n * (1 - odolnost(postava.bonusy(p), 'radiacia') / 100) * 10) / 10;
  db.prepare('UPDATE postavy SET radiacia = MIN(?, radiacia + ?) WHERE hrac_id = ?').run(AN().radiacia.max, kolko, hracId);
  return kolko;
}
function znizRadiaciu(hracId, n) {
  aktualizuj(hracId);
  db.prepare('UPDATE postavy SET radiacia = MAX(0, radiacia - ?) WHERE hrac_id = ?').run(n, hracId);
}

// ---------- Zóny a ich artefakty ----------
const vZone = zona => db.prepare('SELECT * FROM zony_artefakty WHERE zona = ? ORDER BY id').all(zona);

// Vyberie artefakt zo zoznamu zóny podľa váh a podmienok (noc, po búrke).
function vyberArtefakt(z, poBurke = false) {
  const noc = cas.hodiny().noc;
  const moze = z.artefakty.filter(a => (!a.podmienka?.noc || noc) && (!a.podmienka?.burka || poBurke));
  if (!moze.length) return null;
  const spolu = moze.reduce((s, a) => s + a.vaha, 0);
  let r = Math.random() * spolu;
  for (const a of moze) if ((r -= a.vaha) <= 0) return a.id;
  return moze[moze.length - 1].id;
}
function vytvor(z, poBurke = false) {
  const id = vyberArtefakt(z, poBurke);
  if (id) db.prepare('INSERT INTO zony_artefakty (zona, artefakt, vznik) VALUES (?, ?, ?)').run(z.id, id, cas.teraz());
  return id;
}

// Podzemné zóny sa dopĺňajú samy: jeden artefakt za 'obnovaHodin' herných hodín, najviac 'max'.
// Prvé otvorenie zóny ju naplní. Povrchové zóny čakajú na búrku (prvýkrát sa naplnia tiež).
function doplnZonu(zonaId) {
  const z = data.zonyPodlaId[zonaId], t = cas.teraz();
  const r = db.prepare('SELECT cas FROM zony_obnova WHERE zona = ?').get(zonaId);
  if (!r) {
    for (let i = 0; i < z.max; i++) vytvor(z, z.povrch);
    db.prepare('INSERT INTO zony_obnova (zona, cas) VALUES (?, ?)').run(zonaId, t);
    return;
  }
  if (z.povrch) return;
  const krok = z.obnovaHodin * HODINA();
  let kolko = Math.floor((t - r.cas) / krok);
  if (kolko <= 0) return;
  const volne = z.max - vZone(zonaId).length;
  for (let i = 0; i < Math.min(kolko, volne); i++) vytvor(z);
  // Ak je zóna plná, čas obnovy sa posunie na teraz (nehromadí sa „do zásoby“).
  db.prepare('UPDATE zony_obnova SET cas = ? WHERE zona = ?').run(volne > 0 && kolko < volne ? r.cas + kolko * krok : t, zonaId);
}

// Detektor z výbavy: trieda (0 = žiadny) a bonus.
function detektor(hracId) {
  const r = inventar.vybava(hracId).detektor;
  if (!r || (r.zivotnost !== null && r.zivotnost <= 0)) return { trieda: 0, nazov: null };
  const d = inventar.def(r.definicia);
  return { trieda: d.detektor || 0, nazov: d.nazov };
}

// Výprava do anomálnej zóny (volá prieskum.vyhodnot): prechody anomáliami, radiácia, hľadanie artefaktov.
// v = výsledok prieskumu (sprava, nalezy…), dlzka = id dĺžky prieskumu. Vráti { strazcovia } pre stretnutie.
function vyprava(p, zonaId, dlzka, v) {
  const postava = require('./postava');
  const z = data.zonyPodlaId[zonaId], A = AN();
  doplnZonu(zonaId);
  const det = detektor(p.hrac_id), b = postava.bonusy(p);
  v.anomalia = { zona: z.nazov, prechody: [], radiacia: 0, artefakty: [], detektor: det.nazov };
  const prechodov = A.prechodov[dlzka] || 1;
  let najdene = 0;
  for (let i = 0; i < prechodov; i++) {
    const an = data.anomaliePodlaId[z.anomalie[i % z.anomalie.length]];
    const h = postava.hodNaSkill(postava.nacitaj(p.hrac_id), 'vsimavost', an.dc + z.nebezpecnost - 2 - det.trieda, 'anomalia:' + an.id);
    const zaznam = { anomalia: an.nazov, ikona: an.ikona, hod: `${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`, vysledok: h.vysledok };
    let rad = an.radiacia;
    if (!kocky.aspoňCiastocne(h.vysledok) || h.vysledok === 'ciastocny') {
      // Neúspech: anomália zasiahne. Čiastočný úspech = polovičné poškodenie.
      let dmg = kocky.medzi(an.poskodenie) * (h.vysledok === 'kritickyNeuspech' ? 2 : 1) * (h.vysledok === 'ciastocny' ? 0.5 : 1);
      dmg = poOdolnosti(postava.bonusy(postava.nacitaj(p.hrac_id)), an.typ, Math.round(dmg));
      if (an.typ === 'radiacia') { rad += dmg; dmg = Math.round(dmg / 2); }
      if (dmg) {
        const zost = postava.zmenZivoty(p.hrac_id, -dmg);
        if (zost <= 0) db.prepare('UPDATE postavy SET zivoty = 1, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + cas.minut(data.cas.zranenieMinut), p.hrac_id);
      }
      zaznam.poskodenie = dmg;
      zaznam.text = `${an.ikona} ${an.nazov} ťa zasiahla: −${dmg} životov.`;
    } else zaznam.text = `${an.ikona} ${an.nazov}: prešiel si bez škrabnutia.`;
    v.anomalia.radiacia += ozar(p.hrac_id, rad);
    // Hľadanie artefaktu: šanca podľa výsledku hodu a detektora. Nájdeš len to, čo tvoj detektor vidí.
    const S = A.sancaNajst;
    const sanca = S.zaklad + (h.vysledok === 'kritickyUspech' ? S.zaKriticky : kocky.uspel(h.vysledok) ? S.zaUspech : 0) + det.trieda * S.zaDetektor;
    const lezia = vZone(zonaId).filter(r => inventar.def(r.artefakt).detektor <= det.trieda);
    if (lezia.length && kocky.sanca(sanca)) {
      // Pri viacerých sa nájde najvzácnejší, ktorý detektor ukáže.
      const r = lezia.sort((a, c) => inventar.def(c.artefakt).detektor - inventar.def(a.artefakt).detektor || c.id - a.id)[kocky.medzi([0, Math.min(1, lezia.length - 1)])];
      if (db.prepare('DELETE FROM zony_artefakty WHERE id = ?').run(r.id).changes) {
        najdene++;
        v.nalezy.push({ definicia: r.artefakt, n: 1, kvalita: null, stav: null, zivotnost: inventar.def(r.artefakt).zivotnost ?? null, nalez: { kde: z.nazov, cas: cas.teraz(), anomalia: true } });
        v.anomalia.artefakty.push(r.artefakt);
        zaznam.text += ` ✨ Našiel si artefakt: ${inventar.def(r.artefakt).nazov}!`;
      }
    }
    v.anomalia.prechody.push(zaznam);
  }
  // Signály, ktoré detektor cíti, ale nie sú pre neho (vzácnejšie artefakty).
  const ostalo = vZone(zonaId);
  v.anomalia.signaly = ostalo.filter(r => inventar.def(r.artefakt).detektor <= det.trieda).length;
  v.anomalia.skryte = ostalo.length - v.anomalia.signaly;
  v.sprava.push(`☢ Výprava do zóny ${z.nazov}: ožiarenie +${Math.round(v.anomalia.radiacia)}${najdene ? `, artefakty: ${najdene}` : ', žiadny artefakt'}.`);
  if (!det.trieda) v.sprava.push('Bez detektora vidíš len bežné artefakty.');
  // Počas búrky na povrchu: ťažká dávka žiarenia.
  if (z.povrch && burkaPrebieha()) {
    const n = ozar(p.hrac_id, A.burka.radiacia);
    v.sprava.push(`🌩 Zastihla ťa radiačná búrka! Ožiarenie +${Math.round(n)}.`);
  }
  return { strazcovia: z.strazcovia, stretnutie: z.stretnutie };
}

// Prehľad zóny pre prieskum (bez prezradenia, čo presne tam leží).
function prehladZony(hracId, zonaId) {
  const z = data.zonyPodlaId[zonaId];
  doplnZonu(zonaId);
  const det = detektor(hracId), lezia = vZone(zonaId);
  return {
    id: z.id, povrch: z.povrch, nebezpecnost: z.nebezpecnost, popis: z.popis,
    anomalie: z.anomalie.map(a => ({ id: a, nazov: data.anomaliePodlaId[a].nazov, ikona: data.anomaliePodlaId[a].ikona, popis: data.anomaliePodlaId[a].popis })),
    radiacia: z.radiacia, detektor: det.nazov,
    signaly: det.trieda ? lezia.filter(r => inventar.def(r.artefakt).detektor <= det.trieda).length : null,
    zatvorena: z.povrch && burkaPrebieha(),
  };
}

// ---------- Radiačná búrka ----------
const aktualnaBurka = () => db.prepare('SELECT * FROM burky WHERE spracovana = 0 ORDER BY id DESC').get() || null;
function burkaPrebieha(t = cas.teraz()) { const b = aktualnaBurka(); return !!b && t >= b.zaciatok && t < b.koniec; }

// Hodinová údržba: naplánuje búrku, a po jej skončení naplní povrchové zóny (raz – idempotentne).
function udrzbaBurky() {
  const B = AN().burka, t = cas.teraz();
  const b = aktualnaBurka();
  if (!b) {
    const za = kocky.medzi(B.intervalHodin) * HODINA();
    const zaciatok = t + za;
    db.prepare('INSERT INTO burky (ohlasena, zaciatok, koniec) VALUES (?, ?, ?)').run(zaciatok - B.ohlasenieHodin * HODINA(), zaciatok, zaciatok + B.trvanieHodin * HODINA());
    return null;
  }
  if (t < b.koniec) return null;
  return db.transakcia(() => {
    if (!db.prepare('UPDATE burky SET spracovana = 1 WHERE id = ? AND spracovana = 0').run(b.id).changes) return null;
    const vznikli = [];
    for (const z of AN().zony.filter(x => x.povrch)) {
      const volne = z.max - vZone(z.id).length;
      for (let i = 0; i < Math.min(z.poBurke, volne); i++) { const id = vytvor(z, true); if (id) vznikli.push(id); }
      db.prepare('INSERT INTO zony_obnova (zona, cas) VALUES (?, ?) ON CONFLICT (zona) DO UPDATE SET cas = excluded.cas').run(z.id, t);
    }
    return vznikli;
  });
}
// Stav búrky pre hlavičku hry: ohlásená (kedy začne), prebieha (kedy skončí), alebo nič.
function stavBurky() {
  const b = aktualnaBurka(), t = cas.teraz();
  if (!b || t < b.ohlasena) return null;
  if (t < b.zaciatok) return { stav: 'ohlasena', zaciatok: b.zaciatok, koniec: b.koniec };
  if (t < b.koniec) return { stav: 'prebieha', zaciatok: b.zaciatok, koniec: b.koniec };
  return null;
}

// ---------- Popis efektov pre prehliadač ----------
// Z efektu predmetu spraví zoznam riadkov { text, dobre } (zelené plusy, červené mínusy).
const ZLE = new Set(['halucinacie', 'opotrebovanie', 'hluk', 'radiacia']);
function popisEfektu(efekt = {}) {
  const E = AN().efekty, riadky = [];
  const znam = n => (n > 0 ? `+${n}` : `${n}`);
  for (const [k, h] of Object.entries(efekt)) {
    if (k === 'schopnost') { const s = data.schopnostiPodlaId[h]; riadky.push({ text: `✦ ${s.nazov}: ${s.popis}`, dobre: true, schopnost: true }); continue; }
    if (k === 'odolnost') { for (const [typ, n] of Object.entries(h)) riadky.push({ text: E.odolnost.replace('{n}', znam(n)).replace('{typ}', AN().odolnosti[typ]), dobre: n > 0 }); continue; }
    if (k === 'kocka') { for (const [s, n] of Object.entries(h)) riadky.push({ text: E.kocka.replace('{n}', znam(n)).replace('{skill}', data.skillyPodlaId[s].nazov), dobre: n > 0 }); continue; }
    if (!E[k] || typeof h !== 'number') continue;
    riadky.push({ text: E[k].replace('{n}', znam(h)), dobre: ZLE.has(k) ? h < 0 : h > 0 });
  }
  return riadky;
}

// Cooldown pasívnych schopností naprieč bojmi (Posledná šanca).
const cooldown = (hracId, sch) => db.prepare('SELECT do_casu FROM artefakty_cd WHERE hrac_id = ? AND schopnost = ?').get(hracId, sch)?.do_casu || 0;
const nastavCooldown = (hracId, sch, hodin) => db.prepare('INSERT INTO artefakty_cd VALUES (?, ?, ?) ON CONFLICT (hrac_id, schopnost) DO UPDATE SET do_casu = excluded.do_casu').run(hracId, sch, cas.teraz() + hodin * HODINA());

// ---------- Atlas Zóny (Menu) ----------
// Zóny, anomálie a katalóg artefaktov. Neobjavené artefakty sú skryté (len trieda a anomália).
function atlas(hracId) {
  const objavene = new Set(db.prepare('SELECT artefakt FROM artefakty_objavene WHERE hrac_id = ?').all(hracId).map(r => r.artefakt));
  const T = AN().triedy, poradie = Object.keys(T);
  const art = data.predmety.filter(p => p.kategoria === 'artefakty').sort((a, b) => poradie.indexOf(a.rarita) - poradie.indexOf(b.rarita) || a.nazov.localeCompare(b.nazov));
  const karta = a => (objavene.has(a.id)
    ? { id: a.id, objaveny: true, nazov: a.nazov, ikona: a.ikona, popis: a.popis, pribeh: a.pribeh, trieda: T[a.rarita], rarita: a.rarita, anomalia: data.anomaliePodlaId[a.anomalia].nazov, cena: a.cena, vaha: a.vaha, efekty: popisEfektu(a.efekt) }
    : { id: a.id, objaveny: false, trieda: T[a.rarita], rarita: a.rarita, anomalia: data.anomaliePodlaId[a.anomalia].nazov });
  return {
    burka: stavBurky(),
    anomalie: AN().anomalie.map(a => ({ id: a.id, nazov: a.nazov, ikona: a.ikona, popis: a.popis, typ: AN().odolnosti[a.typ], poskodenie: a.poskodenie, radiacia: a.radiacia })),
    zony: AN().zony.map(z => ({
      id: z.id, nazov: z.nazov, stanica: data.stanicePodlaId[z.stanica].nazov, povrch: z.povrch, nebezpecnost: z.nebezpecnost, popis: z.popis, radiacia: z.radiacia,
      obnova: z.povrch ? `po radiačnej búrke (${z.poBurke} ks)` : `sama, asi každých ${z.obnovaHodin} herných hodín`,
      anomalie: z.anomalie.map(a => ({ id: a, nazov: data.anomaliePodlaId[a].nazov, ikona: data.anomaliePodlaId[a].ikona })),
      strazcovia: [...new Set(z.strazcovia.map(s => data.nepriateliaPodlaId[s.nepriatel].nazov))],
      // Čo tu môže vzniknúť: objavené menom (aj s podmienkou), neobjavené len triedou.
      artefakty: z.artefakty.map(x => { const a = inventar.def(x.id); return objavene.has(x.id)
        ? { id: x.id, nazov: a.nazov, ikona: a.ikona, trieda: T[a.rarita], rarita: a.rarita, podmienka: [x.podmienka?.noc && 'len v noci', x.podmienka?.burka && 'len po búrke'].filter(Boolean).join(', ') || null }
        : { id: null, nazov: '???', trieda: T[a.rarita], rarita: a.rarita }; }),
    })),
    artefakty: art.map(karta),
    objavene: art.filter(a => objavene.has(a.id)).length, spolu: art.length,
    synergie: [...AN().synergie.map(x => ({ ...x, synergia: true })), ...AN().konflikty].filter(x => x.artefakty.every(a => objavene.has(a)))
      .map(x => ({ nazov: x.nazov, popis: x.popis, synergia: !!x.synergia, artefakty: x.artefakty.map(a => inventar.def(a).nazov) })),
  };
}

module.exports = { atlas,
  slotyArtefaktov, naOpasku, upratOpasok, extraEfekty, urovenRadiacie, odolnost, poOdolnosti,
  aktualizuj, ozar, znizRadiaciu, ziarenieBatohu, doplnZonu, vZone, detektor, vyprava, prehladZony,
  aktualnaBurka, burkaPrebieha, udrzbaBurky, stavBurky, popisEfektu, cooldown, nastavCooldown, vytvor,
};
