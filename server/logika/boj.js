// Ťahový boj (GAME_DESIGN §5). Bez mriežky, hrateľný palcom:
//  - každý nepriateľ je v pásme 0 = blízko, 1 = stredne, 2 = ďaleko,
//  - hráč má 2 akčné body (AB) za ťah, krytie (0/1/2) a obranný postoj,
//  - útok = k20 + útok vs obrana (AC) cieľa, prirodzená 20 = kritický zásah (×2),
//  - po ťahu hráča idú všetci nepriatelia, potom znova hráč.
// Celý stav je v tabuľke "boje" (JSON) a mení ho len server. Životy hráča sú priamo v postavy.zivoty.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const inventar = require('./inventar');
const postava = require('./postava');
const cas = require('./cas');

const B = () => data.boj;
const PASMA = ['blízko', 'stredne', 'ďaleko'];

function nacitaj(hracId) {
  const r = db.prepare('SELECT stav FROM boje WHERE hrac_id = ?').get(hracId);
  return r ? JSON.parse(r.stav) : null;
}
const uloz = (hracId, s) => db.prepare('UPDATE boje SET stav = ? WHERE hrac_id = ?').run(JSON.stringify(s), hracId);
const log = (s, text) => { s.log.push(text); if (s.log.length > 40) s.log.splice(0, s.log.length - 40); };
const zivi = s => s.nepriatelia.filter(n => n.hp > 0);

// Zbrane z výbavy (len funkčné).
function zbrane(hracId) {
  const v = inventar.vybava(hracId);
  const ok = r => r && (r.zivotnost === null || r.zivotnost > 0);
  return { strelna: ok(v.hlavna) ? v.hlavna : null, chladna: ok(v.chladna) ? v.chladna : null, svetlo: !!(ok(v.nastroj) && inventar.def(v.nastroj.definicia).efekt?.svetlo) };
}
const kvalitaBonus = r => data.kvalityPodlaId[r?.kvalita]?.bonus || 0;
const ART = () => require('./artefakty');
// Má hráč (pasívnu) schopnosť z artefaktu/povolania?
const ma = (b, id) => (b.schopnosti || []).includes(id);
const sch = id => data.schopnostiPodlaId[id];
// Opotrebovanie (artefakty ho zvyšujú).
const sancaOpotrebovania = (zaklad, b) => zaklad * Math.max(0, 1 + (b.opotrebovanie || 0) / 100);

// Začne boj. skupiny = [{ nepriatel, pocet }], zdroj = { typ: 'prieskum' | 'cesta', aktivita }.
function zacni(hracId, skupiny, zdroj, prostredie = {}) {
  if (nacitaj(hracId)) return { chyba: 'Už bojuješ.' };
  const p = postava.nacitaj(hracId);
  const st = postava.statistiky(p);
  const nepriatelia = [];
  for (const sk of skupiny) {
    const n = data.nepriateliaPodlaId[sk.nepriatel];
    for (let i = 0; i < sk.pocet; i++) {
      nepriatelia.push({ uid: nepriatelia.length + 1, id: n.id, nazov: n.nazov + (sk.pocet > 1 ? ` ${i + 1}` : ''), ikona: n.ikona, hp: n.zivoty, max: n.zivoty, pasmo: n.start, potlaceny: 0 });
    }
  }
  const z = zbrane(hracId);
  const s = {
    kolo: 1, ab: B().akcneBody, kryt: 0, obrana: false, pasca: false, cooldowny: {},
    zasobnik: z.strelna ? Math.min(inventar.def(z.strelna.definicia).zasobnik, inventar.pocet(hracId, inventar.def(z.strelna.definicia).strelivo)) : 0,
    nepriatelia, log: [], tma: !!prostredie.tma, zdroj, koniec: null, statistika: { strelba: 0, zblizka: 0 },
  };
  // Zásobník sa naplnil zo streliva v batohu.
  if (s.zasobnik) inventar.odoberStack(hracId, inventar.def(z.strelna.definicia).strelivo, s.zasobnik);
  log(s, `Boj! ${nepriatelia.map(n => `${n.ikona} ${n.nazov} (${PASMA[n.pasmo]})`).join(', ')}.`);
  db.prepare('INSERT INTO boje (hrac_id, stav, vznik) VALUES (?, ?, ?)').run(hracId, JSON.stringify(s), cas.teraz());
  // Iniciatíva: ak nepriatelia vyhrajú, začínajú oni.
  const ja = kocky.k20() + st.iniciativa;
  const oni = Math.max(...nepriatelia.map(n => kocky.k20() + data.nepriateliaPodlaId[n.id].iniciativa));
  if (oni > ja) {
    log(s, `Nepriatelia sú rýchlejší (iniciatíva ${oni} vs ${ja}).`);
    fazaNepriatelov(hracId, s);
    if (!s.koniec) zacniTah(hracId, s);
  } else log(s, `Si rýchlejší (iniciatíva ${ja} vs ${oni}). Tvoj ťah.`);
  if (s.koniec) return ukonci(hracId, s);
  uloz(hracId, s);
  return { ok: true };
}

// ---------- Útok hráča ----------
function utokHraca(hracId, s, ciel, { mierena = false, zblizka = false, extra = 0, kritOd = 0, potlacenie = false } = {}) {
  const p = postava.nacitaj(hracId), st = postava.statistiky(p), b = st.bonusy;
  const n = s.nepriatelia.find(x => x.uid === Number(ciel) && x.hp > 0);
  if (!n) return 'Vyber cieľ.';
  const z = zbrane(hracId);
  let zbran = null, typ;
  if (zblizka) {
    if (n.pasmo !== 0) return 'Cieľ nie je na blízko. Priblíž sa.';
    zbran = z.chladna; typ = 'zblizka';
  } else {
    if (!z.strelna) return 'Nemáš strelnú zbraň (alebo je zničená).';
    if (s.zasobnik <= 0) return 'Zásobník je prázdny. Prebi.';
    zbran = z.strelna; typ = inventar.def(zbran.definicia).typ;
    if (B().typyZbrani[typ][n.pasmo] === null) return 'Na túto vzdialenosť sa s touto zbraňou nedá.';
  }
  const d = zbran ? inventar.def(zbran.definicia) : null;
  const A = p.atributy;
  let utok = kvalitaBonus(zbran) + (b.utok || 0) + extra - (st.zraneny ? data.kocky.zranenyPostih : 0);
  if (ma(b, 'lovec') && s.kolo <= 2) utok += 3;   // artefakt Lovec: prvé dve kolá
  if (zblizka) utok += postava.mod(A.sila) + postava.stupen(p.skilly.boj_zblizka) + (b.utokZblizka || 0);
  else {
    utok += postava.mod(A.obratnost) + postava.stupen(p.skilly.strelba) + (b.utokStrelny || 0) + B().typyZbrani[typ][n.pasmo];
    if (mierena) utok += B().mieranaBonus;
    if (s.tma && n.pasmo === 2 && !z.svetlo) utok -= B().tmaPostih;
    s.zasobnik--;
    // Spoľahlivosť (looting §3): podomácky vyrobené a poškodené zbrane sa zasekávajú.
    const stav = require('./loot').stavRiadku(zbran);
    const zasek = ((100 - (inventar.def(zbran.definicia).spolahlivost ?? 100)) + (stav?.porucha || 0)) / 2;
    if (zasek > 0 && kocky.sanca(zasek / 100)) {
      log(s, `⚠ ${inventar.def(zbran.definicia).nazov} sa zasekla! Náboj je preč, výstrel nevyšiel.`);
      return null;
    }
  }
  // Opotrebovanie zbrane.
  if (zbran && kocky.sanca(sancaOpotrebovania(B().opotrebovanieZbrane, b))) {
    db.prepare('UPDATE predmety SET zivotnost = MAX(0, zivotnost - 1) WHERE id = ?').run(zbran.id);
    if (zbran.zivotnost - 1 <= 0) log(s, `⚠ ${d.nazov} sa rozpadla. Daj ju opraviť.`);
  }
  // Výprava na mriežke: kryt cieľa proti streľbe (prekážka medzi), spiaci cieľ sa ľahšie zasiahne.
  if (!zblizka && n.kryt) utok -= B().krytie[n.kryt];
  if (n.spi) utok += 2;
  const m = data.nepriateliaPodlaId[n.id];
  const h = kocky.k20();
  const spolu = h + utok;
  const nazovZbrane = d ? d.nazov : 'päste';
  if (h !== 20 && (h === 1 || spolu < m.obrana)) {
    log(s, `🎲 ${h}${utok >= 0 ? '+' : ''}${utok}=${spolu} vs ${m.obrana}: ${nazovZbrane} – ${n.nazov} minul si.`);
    return null;
  }
  const kriticky = h >= 20 - (b.krit || 0) - kritOd;
  const zaklad = d ? kocky.medzi(d.poskodenie) : kocky.medzi(B().bezZbrane.poskodenie);
  let dmg = zaklad + kvalitaBonus(zbran) + (zblizka ? Math.max(0, postava.mod(A.sila)) : 0);
  if (zblizka && ma(b, 'zieravy_dotyk')) dmg += kocky.medzi(sch('zieravy_dotyk').poskodenie);   // artefakt: kyselina na úderoch
  dmg = Math.max(1, Math.round(dmg * (1 + (b.poskodenie || 0) / 100) * (kriticky ? 2 : 1)));
  n.hp -= dmg;
  s.statistika[zblizka ? 'zblizka' : 'strelba']++;
  if (potlacenie) n.potlaceny = 1;
  log(s, `🎲 ${h}${utok >= 0 ? '+' : ''}${utok}=${spolu} vs ${m.obrana}: ${kriticky ? '💥 KRITICKÝ ZÁSAH! ' : ''}${n.nazov} – zásah (${nazovZbrane}) za ${dmg}.${n.hp <= 0 ? ` ${n.nazov} padá.` : ''}`);
  if (n.hp <= 0) priZabiti(hracId, s, b);
  return null;
}

// ---------- Ťah nepriateľov ----------
// Artefakt Krvavá regenerácia: zabitie lieči.
function priZabiti(hracId, s, b) {
  if (!ma(b, 'krvava_regeneracia')) return;
  const max = postava.statistiky(postava.nacitaj(hracId)).maxZivoty;
  const kolko = Math.max(1, Math.round(max * sch('krvava_regeneracia').liecenieProc / 100));
  postava.zmenZivoty(hracId, kolko);
  log(s, `🩸 Krvavá regenerácia: +${kolko} životov.`);
}

function fazaNepriatelov(hracId, s) {
  for (const n of zivi(s)) {
    if (s.koniec) break;
    const m = data.nepriateliaPodlaId[n.id];
    if (n.omraceny) { n.omraceny = 0; log(s, `${n.ikona} ${n.nazov} sa zbiera zo zeme.`); continue; }
    if (s.neviditelny && m.typ === 'zblizka' && n.pasmo > 0) { log(s, `${n.ikona} ${n.nazov} ťa hľadá v tme.`); continue; }
    if (m.typ === 'zblizka' && n.pasmo > 0) {
      n.pasmo = Math.max(0, n.pasmo - m.rychlost);
      log(s, `${n.ikona} ${n.nazov} sa blíži (${PASMA[n.pasmo]}).`);
      if (n.pasmo === 0 && s.pasca) {
        const dmg = kocky.kocka(2, 6);
        n.hp -= dmg; s.pasca = false;
        log(s, `🪤 ${n.nazov} šliapol do pasce: ${dmg} poškodenia.${n.hp <= 0 ? ' Padá.' : ''}`);
      }
      n.potlaceny = 0;
      continue;
    }
    utokNepriatela(hracId, s, n, m);
    n.potlaceny = 0;
  }
  s.obrana = false;
  // Účinky artefaktov platia len jeden ťah nepriateľov.
  s.neviditelny = 0; s.faza = 0; s.hora = 0; s.stit = 0;
  if (!zivi(s).length && !s.koniec) s.koniec = 'vyhra';
}

function utokNepriatela(hracId, s, n, m) {
  const p = postava.nacitaj(hracId), st = postava.statistiky(p), b = st.bonusy;
  if (s.neviditelny) { log(s, `${n.ikona} ${n.nazov} útočí na tieň – vedľa.`); return; }
  let ac = st.obrana + (s.obrana ? B().obranaAkcia : 0);
  if (n.pasmo > 0) ac += B().krytie[s.kryt];
  let utok = m.utok - (n.potlaceny ? 4 : 0) - (m.typ === 'strelec' && n.pasmo === 0 ? 2 : 0) - (s.faza ? 10 : 0);
  const h = kocky.k20(), spolu = h + utok;
  if (h !== 20 && (h === 1 || spolu < ac)) { log(s, `${n.ikona} ${n.nazov} útočí: ${spolu} vs ${ac} – vedľa.`); return; }
  const krit = h === 20 && !s.hora;
  // Typ poškodenia (strelné, zblízka, oheň, elektrina…) – odolnosť z artefaktov ho zníži.
  const typ = m.poskodenieTyp || (m.typ === 'strelec' ? 'strelne' : 'zblizka');
  let dmg = ART().poOdolnosti(b, typ, kocky.medzi(m.poskodenie) * (krit ? 2 : 1));
  if (s.hora) dmg = Math.floor(dmg / 2);
  let pohltene = 0;
  if (s.stit > 0) { pohltene = Math.min(s.stit, dmg); s.stit -= pohltene; dmg -= pohltene; }
  // Smrteľný zásah: Znovuzrodenie (raz za boj) alebo Posledná šanca (raz za 2 herné dni).
  let zachrana = null;
  if (p.zivoty - dmg <= 0) {
    if (ma(b, 'znovuzrodenie') && !s.znovuzrodeny) { s.znovuzrodeny = 1; zachrana = { proc: 25, text: '🔥 Fénixovo oko sa otvorilo! Vstávaš z popola' }; }
    else if (ma(b, 'posledna_sanca') && ART().cooldown(hracId, 'posledna_sanca') <= cas.teraz()) {
      ART().nastavCooldown(hracId, 'posledna_sanca', sch('posledna_sanca').cooldownHodin);
      zachrana = { proc: 50, text: '🕯️ Posledný dych zhasol namiesto teba' };
    }
  }
  let zivoty;
  if (zachrana) {
    zivoty = Math.max(1, Math.round(st.maxZivoty * zachrana.proc / 100));
    db.prepare('UPDATE postavy SET zivoty = ? WHERE hrac_id = ?').run(zivoty, hracId);
    log(s, `${n.ikona} ${n.nazov} útočí: ${spolu} vs ${ac} – smrteľný zásah! ${zachrana.text} (${zivoty} životov).`);
    if (s.znovuzrodeny && zachrana.proc === 25) for (const x of zivi(s).filter(x => x.pasmo === 0)) { const d = kocky.medzi([3, 8]); x.hp -= d; log(s, `🔥 ${x.nazov} horí: −${d}.${x.hp <= 0 ? ' Padá.' : ''}`); }
  } else {
    zivoty = postava.zmenZivoty(hracId, -dmg);
    log(s, `${n.ikona} ${n.nazov} útočí: ${spolu} vs ${ac} – ${krit ? 'kritický zásah, ' : ''}−${dmg} životov${pohltene ? ` (štít pohltil ${pohltene})` : ''}.`);
  }
  // Elektrostatický výboj: odveta útočníkovi zblízka.
  if (n.pasmo === 0 && ma(b, 'elektrostaticky_vyboj') && kocky.sanca(sch('elektrostaticky_vyboj').sanca)) {
    const d = kocky.medzi(sch('elektrostaticky_vyboj').poskodenie);
    n.hp -= d;
    log(s, `⚡ Elektrostatický výboj zasiahne ${n.nazov}: −${d}.${n.hp <= 0 ? ' Padá.' : ''}`);
  }
  // Opotrebovanie brnenia pri zásahu.
  const v = inventar.vybava(hracId);
  const kus = [v.brnenie, v.telo, v.hlava].filter(r => r && r.zivotnost > 0)[0];
  if (kus && kocky.sanca(sancaOpotrebovania(B().opotrebovanieBrnenia, b))) db.prepare('UPDATE predmety SET zivotnost = MAX(0, zivotnost - 1) WHERE id = ?').run(kus.id);
  if (m.krvacanie && kocky.sanca(m.krvacanie / 100)) {
    db.prepare('UPDATE postavy SET krvacanie = 1 WHERE hrac_id = ?').run(hracId);
    log(s, '🩸 Krvácaš! Ošetri sa obväzom.');
  }
  if (zivoty <= 0) s.koniec = 'prehra';
}

// Začiatok ťahu hráča: krvácanie, akčné body, cooldowny.
function zacniTah(hracId, s) {
  s.kolo++;
  s.ab = B().akcneBody;
  for (const k of Object.keys(s.cooldowny)) if (--s.cooldowny[k] <= 0) delete s.cooldowny[k];
  s.rychlePrebite = false;
  const p = postava.nacitaj(hracId), b = postava.bonusy(p);
  if (p.krvacanie) {
    const z = postava.zmenZivoty(hracId, -2);
    log(s, '🩸 Krvácanie: −2 životy.');
    if (z <= 0) s.koniec = 'prehra';
  }
  // Artefakty: hojenie/strata životov každé kolo, halucinácie, žiarenie okolo teba.
  if (b.regenKolo && !s.koniec) {
    const z = postava.zmenZivoty(hracId, b.regenKolo);
    log(s, b.regenKolo > 0 ? `✨ Artefakty ťa hoja: +${b.regenKolo}.` : `☠ Artefakty ťa vysávajú: ${b.regenKolo}.`);
    if (z <= 0) s.koniec = 'prehra';
  }
  if (b.halucinacie && kocky.sanca(b.halucinacie / 100)) { s.ab = Math.max(0, s.ab - 1); log(s, '👁 Halucinácia! Strieľaš po tieňoch – strácaš 1 akčný bod.'); }
  if (ma(b, 'ziarenie')) {
    for (const n of zivi(s).filter(x => x.pasmo === 0)) { const d = kocky.medzi(sch('ziarenie').poskodenie); n.hp -= d; log(s, `☀️ Žiarenie páli ${n.nazov}: −${d}.${n.hp <= 0 ? ' Padá.' : ''}`); }
    ART().ozar(hracId, sch('ziarenie').radiacia);
    if (!zivi(s).length) s.koniec = 'vyhra';
  }
  if (s.kolo > B().maxKolo && !s.koniec) { s.koniec = 'utek'; log(s, 'Boj sa pretiahol. Nepriatelia sa stiahli do tmy.'); }
}

// ---------- Akcie hráča ----------
function akcia(hracId, a) {
  const s = nacitaj(hracId);
  if (!s) return { chyba: 'Nebojuješ.' };
  if (a.typ === 'auto') return auto(hracId, s);
  const chyba = vykonaj(hracId, s, a);
  if (chyba) return { chyba };
  return pokracuj(hracId, s);
}

// Vykoná jednu akciu. Vráti text chyby alebo null.
function vykonaj(hracId, s, a) {
  let cena = a.typ === 'schopnost' ? data.schopnostiPodlaId[a.schopnost]?.ab : B().akcie[a.typ];
  if (a.typ === 'koniec') { s.ab = 0; return null; }
  if (!cena) return 'Neznáma akcia.';
  // Artefakt: rýchle prebitie – raz za ťah zadarmo.
  const rychle = a.typ === 'prebit' && !s.rychlePrebite && postava.bonusy(postava.nacitaj(hracId)).rychlePrebitie;
  if (rychle) cena = 0;
  if (s.ab < cena) return 'Na to nemáš dosť akčných bodov.';
  const p = postava.nacitaj(hracId);
  let chyba = null;
  switch (a.typ) {
    case 'strela': chyba = utokHraca(hracId, s, a.ciel); break;
    case 'mierena': chyba = utokHraca(hracId, s, a.ciel, { mierena: true }); break;
    case 'zblizka': chyba = utokHraca(hracId, s, a.ciel, { zblizka: true }); break;
    case 'priblizit':
      if (!zivi(s).some(n => n.pasmo > 0)) return 'Všetci sú už pri tebe.';
      zivi(s).forEach(n => { n.pasmo = Math.max(0, n.pasmo - 1); }); s.kryt = 0; log(s, 'Postúpiš dopredu.'); break;
    case 'ustupit':
      if (!zivi(s).some(n => n.pasmo < 2)) return 'Ďalej už ustúpiť nemôžeš.';
      zivi(s).forEach(n => { n.pasmo = Math.min(2, n.pasmo + 1); }); s.kryt = 0; log(s, 'Ustúpiš dozadu.'); break;
    case 'kryt':
      if (s.kryt >= 2) return 'Už si v najlepšom kryte.';
      s.kryt++; log(s, s.kryt === 2 ? 'Si v plnom kryte (+5 obrana proti streľbe zďaleka).' : 'Si v čiastočnom kryte (+2 obrana).'); break;
    case 'obrana': s.obrana = true; log(s, 'Obranný postoj (+3 obrana do ďalšieho ťahu).'); break;
    case 'prebit': {
      const z = zbrane(hracId).strelna;
      if (!z) return 'Nemáš strelnú zbraň.';
      const d = inventar.def(z.definicia), treba = d.zasobnik - s.zasobnik;
      if (treba <= 0) return 'Zásobník je plný.';
      const n = Math.min(treba, inventar.pocet(hracId, d.strelivo));
      if (!n) return `Nemáš ${inventar.def(d.strelivo).nazov.toLowerCase()}.`;
      inventar.odoberStack(hracId, d.strelivo, n); s.zasobnik += n; log(s, `Prebiješ (${s.zasobnik}/${d.zasobnik})${rychle ? ' – bleskovo, bez straty času' : ''}.`);
      if (rychle) s.rychlePrebite = true;
      break;
    }
    case 'liek': {
      const d = inventar.def(a.predmet);
      if (!d?.pouzitie?.zivoty) return 'Tento predmet nelieči.';
      const pouzitie = require('./pouzitie');
      const r = pouzitie.najlepsiVBatohu(hracId, a.predmet);
      if (!r) return 'Nemáš ho v batohu.';
      log(s, pouzitie.pouzi(p, r).text); break;
    }
    case 'utek': {
      const blizko = zivi(s).filter(n => n.pasmo === 0).length;
      const r = postava.hodNaSkill(p, 'prezitie', B().utek + 2 * blizko, 'boj:utek');
      log(s, `🎲 Útek: ${r.k20}${r.bonus >= 0 ? '+' : ''}${r.bonus}=${r.spolu} vs ${r.dc}.`);
      if (kocky.aspoňCiastocne(r.vysledok)) { s.koniec = 'utek'; log(s, 'Utiekol si do tmy.'); }
      else log(s, 'Útek sa nepodaril.');
      break;
    }
    case 'schopnost': {
      const sch = data.schopnostiPodlaId[a.schopnost];
      if (!sch || !postava.bonusy(p).schopnosti.includes(sch.id)) return 'Túto schopnosť nemáš.';
      if (sch.pasivna) return `${sch.nazov} pôsobí sama, netreba ju použiť.`;
      if (s.cooldowny[sch.id]) return `${sch.nazov} bude znova pripravená o ${s.cooldowny[sch.id]} kolá.`;
      if (sch.typ === 'potlacenie') chyba = utokHraca(hracId, s, a.ciel, { extra: -2, potlacenie: true });
      else if (sch.typ === 'presna') chyba = utokHraca(hracId, s, a.ciel, { extra: 4, kritOd: 3 });
      else if (sch.typ === 'pasca') { s.pasca = true; log(s, '🪤 Nastražil si pascu.'); }
      else if (sch.typ === 'liecenie') {
        const kolko = Math.round((10 + kocky.kocka(2, 6)) * (1 + (postava.bonusy(p).liecenie || 0) / 100));
        postava.zmenZivoty(hracId, kolko);
        db.prepare('UPDATE postavy SET krvacanie = 0 WHERE hrac_id = ?').run(hracId);
        log(s, `🩺 Stabilizácia: +${kolko} životov.`);
      }
      // Schopnosti artefaktov.
      else if (sch.typ === 'stit') { s.stit = sch.stit; log(s, `🛡️ Okolo teba sa rozžiari štít (pohltí ${sch.stit}).`); }
      else if (sch.typ === 'odhod') {
        const blizko = zivi(s).filter(n => n.pasmo < 2);
        if (!blizko.length) return 'Nikto nie je dosť blízko.';
        for (const n of blizko) { const d = kocky.medzi([1, 6]); n.hp -= d; n.pasmo = 2; log(s, `🌑 ${n.nazov} letí dozadu: −${d}.${n.hp <= 0 ? ' Padá.' : ''}`); }
      }
      else if (sch.typ === 'neviditelnost') { s.neviditelny = 1; log(s, '🌫️ Zmizol si v tieni.'); }
      else if (sch.typ === 'cas') { s.ab += 3; ART().ozar(hracId, sch.radiacia || 0); log(s, '⏳ Čas okolo teba zaškrípal: +3 akčné body.'); }
      else if (sch.typ === 'pritiahni') { for (const n of zivi(s)) { n.pasmo = 0; n.omraceny = 1; } log(s, '🫥 Čierna bublina stiahla všetkých k tebe. Kolo neútočia.'); }
      else if (sch.typ === 'faza') { s.faza = 1; log(s, '🧶 Prechádzaš hmotou – útoky ťa ťažko zasiahnu.'); }
      else if (sch.typ === 'hora') { s.hora = 1; log(s, '🗿 Stuhneš ako kameň.'); }
      else if (sch.typ === 'vyboj') {
        const b2 = postava.bonusy(p);
        for (const n of zivi(s)) { const d = kocky.medzi(sch.poskodenie); n.hp -= d; log(s, `🌩️ Blesk zasiahne ${n.nazov}: −${d}.${n.hp <= 0 ? ' Padá.' : ''}`); if (n.hp <= 0) priZabiti(hracId, s, b2); }
      }
      if (!chyba) { s.cooldowny[sch.id] = sch.cooldown; log(s, `✦ ${sch.nazov}`); }
      break;
    }
    default: return 'Neznáma akcia.';
  }
  if (chyba) return chyba;
  s.ab -= cena;
  if (!zivi(s).length) s.koniec = 'vyhra';
  return null;
}

// Po akcii: ak hráčovi došli AB, idú nepriatelia a začne nový ťah.
function pokracuj(hracId, s) {
  if (!s.koniec && s.ab <= 0) {
    fazaNepriatelov(hracId, s);
    if (!s.koniec) zacniTah(hracId, s);
  }
  if (s.koniec) return ukonci(hracId, s);
  uloz(hracId, s);
  return { ok: true };
}

// Automatický boj: server odohrá ťahy hráča jednoduchou taktikou (ako v S&F), kým boj neskončí.
function vyberAkciu(hracId, s) {
  const p = postava.nacitaj(hracId), st = postava.statistiky(p);
  const z = zbrane(hracId);
  const ciele = zivi(s).sort((a, b) => a.hp - b.hp);
  const liek = ['lekarnicka', 'obvaz', 'konzerva', 'hubova_polievka'].find(id => inventar.pocet(hracId, id) > 0);
  if ((p.zivoty < st.maxZivoty * 0.35 || p.krvacanie) && liek && s.ab >= 1) return { typ: 'liek', predmet: liek };
  const blizko = ciele.find(n => n.pasmo === 0);
  if (z.strelna) {
    const typ = inventar.def(z.strelna.definicia).typ;
    const ciel = ciele.find(n => B().typyZbrani[typ][n.pasmo] !== null);
    if (s.zasobnik > 0 && ciel) return { typ: 'strela', ciel: ciel.uid };
    if (s.zasobnik <= 0 && inventar.pocet(hracId, inventar.def(z.strelna.definicia).strelivo) > 0) return { typ: 'prebit' };
  }
  if (blizko) return { typ: 'zblizka', ciel: blizko.uid };
  if (!z.strelna || s.zasobnik <= 0) return { typ: 'priblizit' };
  return { typ: 'koniec' };
}
function auto(hracId, s) {
  log(s, '⚙ Automatický boj.');
  for (let i = 0; i < 200 && !s.koniec; i++) {
    let a = vyberAkciu(hracId, s);
    let chyba = vykonaj(hracId, s, a);
    if (chyba) vykonaj(hracId, s, { typ: 'koniec' });
    if (!s.koniec && s.ab <= 0) { fazaNepriatelov(hracId, s); if (!s.koniec) zacniTah(hracId, s); }
  }
  if (!s.koniec) s.koniec = 'utek';
  return ukonci(hracId, s);
}

// ---------- Koniec boja ----------
function ukonci(hracId, s) {
  const p = postava.nacitaj(hracId);
  const vysledok = { koniec: s.koniec, xp: 0, korist: {}, nalezy: [], naboje: 0, log: s.log.slice(-12), stratene: {} };
  if (s.koniec === 'vyhra') {
    require('./uspechy').udalost(hracId, 'boj_vyhra');
    const b = postava.bonusy(p);
    for (const n of s.nepriatelia) {
      const m = data.nepriateliaPodlaId[n.id];
      vysledok.xp += m.xp;
      const r = hodKoristi(m.korist, b.korist || 0);
      vysledok.naboje += r.naboje;
      for (const [id, k] of Object.entries(r.predmety)) vysledok.korist[id] = (vysledok.korist[id] || 0) + k;
      // Ľudskí nepriatelia majú pri sebe aj náhodnú výbavu z generátora.
      if (m.vybava) {
        const g = require('./loot').generuj(m.vybava.lokalita, { pocet: kocky.medzi(m.vybava.pocet), kvalitaFn: inventar.nahodnaKvalita });
        g.polozky.forEach(k => vysledok.nalezy.push({ ...k, nalez: { kde: `pri tele: ${m.nazov}`, cas: cas.teraz() } }));
      }
    }
    postava.zapisDennik(hracId, `Vyhral si boj proti: ${s.nepriatelia.map(n => n.nazov).join(', ')}.`);
  }
  if (s.statistika.strelba) postava.trenujSkill(hracId, 'strelba', true);
  if (s.statistika.zblizka) postava.trenujSkill(hracId, 'boj_zblizka', true);
  if (s.koniec === 'prehra') {
    // Porážka: ťažko zranený, 1 život, časť stohovateľných vecí z batohu prepadne.
    const proc = B().strataKoristiPriPorazke / 100;
    for (const r of db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'batoh'").all(hracId)) {
      if (!inventar.def(r.definicia).stack) continue;
      const n = Math.floor(r.mnozstvo * proc);
      if (n > 0) { inventar.odoberRiadok(r, n); vysledok.stratene[r.definicia] = (vysledok.stratene[r.definicia] || 0) + n; }
    }
    db.prepare('UPDATE postavy SET zivoty = 1, krvacanie = 0, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + cas.minut(data.cas.zranenieMinut), hracId);
    postava.zapisDennik(hracId, 'Prehral si boj. Niekto ťa dovliekol späť na stanicu.');
  }
  // Náboje, ktoré ostali v zásobníku, sa vrátia do batohu.
  const z = zbrane(hracId).strelna || inventar.vybava(hracId).hlavna;
  if (z && s.zasobnik > 0) inventar.pridaj(hracId, inventar.def(z.definicia).strelivo, s.zasobnik);
  db.prepare('DELETE FROM boje WHERE hrac_id = ?').run(hracId);
  vysledok.zdroj = s.zdroj?.typ || null;   // klient podľa toho vie, kam sa po boji vrátiť
  if (s.zdroj?.typ === 'prieskum') require('./prieskum').poBoji(hracId, s.zdroj.aktivita, vysledok);
  else if (s.zdroj?.typ === 'cesta') require('./cesta').poBoji(hracId, s.zdroj.aktivita, vysledok);
  else if (vysledok.xp) postava.pridajXp(hracId, vysledok.xp);
  return { ok: true, koniec: vysledok };
}

// Korisť z tabuľky (+ šanca na dvojitú korisť z bonusu "korist").
function hodKoristi(tabulkaId, bonusKorist = 0, nasobok = 1) {
  const t = data.koristPodlaId[tabulkaId];
  const v = { naboje: 0, predmety: {} };
  const raz = () => {
    v.naboje += Math.round(kocky.medzi(t.naboje) * nasobok);
    for (const pol of t.polozky) if (kocky.sanca(pol.sanca * nasobok)) v.predmety[pol.predmet] = (v.predmety[pol.predmet] || 0) + kocky.medzi(pol.mnozstvo);
  };
  raz();
  if (bonusKorist && kocky.sanca(bonusKorist / 100)) { raz(); v.dvojita = true; }
  return v;
}

// Pre prehliadač.
function prehlad(hracId) {
  const s = nacitaj(hracId);
  if (!s) return null;
  const p = postava.nacitaj(hracId), st = postava.statistiky(p), z = zbrane(hracId);
  const d = z.strelna ? inventar.def(z.strelna.definicia) : null;
  return {
    kolo: s.kolo, ab: s.ab, maxAb: B().akcneBody, kryt: s.kryt, obrana: s.obrana, pasca: s.pasca, tma: s.tma, log: s.log.slice(-10),
    zivoty: p.zivoty, maxZivoty: st.maxZivoty, krvacanie: !!p.krvacanie, obranaHraca: st.obrana,
    strelna: d ? { nazov: d.nazov, typ: d.typ, zasobnik: s.zasobnik, max: d.zasobnik, vBatohu: inventar.pocet(hracId, d.strelivo), mody: B().typyZbrani[d.typ] } : null,
    chladna: z.chladna ? inventar.def(z.chladna.definicia).nazov : null,
    nepriatelia: s.nepriatelia.map(n => ({ ...n, obrana: data.nepriateliaPodlaId[n.id].obrana, typ: data.nepriateliaPodlaId[n.id].typ, popis: data.nepriateliaPodlaId[n.id].popis })),
    lieky: inventar.riadky(hracId).filter(r => r.miesto === 'batoh' && inventar.def(r.definicia).pouzitie?.zivoty).map(r => ({ id: r.definicia, nazov: inventar.def(r.definicia).nazov, ikona: inventar.def(r.definicia).ikona, mnozstvo: r.mnozstvo })),
    schopnosti: postava.bonusy(p).schopnosti.filter(id => !data.schopnostiPodlaId[id].pasivna).map(id => ({ ...data.schopnostiPodlaId[id], cooldown: s.cooldowny[id] || 0 })),
    pasivne: postava.bonusy(p).schopnosti.filter(id => data.schopnostiPodlaId[id].pasivna).map(id => ({ nazov: data.schopnostiPodlaId[id].nazov, popis: data.schopnostiPodlaId[id].popis })),
    stit: s.stit || 0, neviditelny: !!s.neviditelny, radiacia: Math.round(p.radiacia || 0),
    akcie: B().akcie,
  };
}

// Pre výpravu na mriežke (vyprava.js) – rovnaké pravidlá boja, len pásma určuje vzdialenosť na mape.
module.exports = { zacni, akcia, prehlad, nacitaj, hodKoristi, PASMA, vykonaj, zacniTah, utokNepriatela, ukonci, zbrane, log };
