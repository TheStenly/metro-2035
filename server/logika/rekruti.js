// Najímateľní rekruti (zadanie „NPC, frakcie a politika“ §1B, §1C, §2).
//
// Jednoducho:
//  - Každá stanica ponúka 3–6 ľudí na najatie (podľa počtu obyvateľov). Ponuka sa dopĺňa podľa stavu stanice.
//  - Rekrut má povolanie, 2–4 skilly (1–10), lojalitu, zdravie, najímaciu cenu a denný plat.
//  - Najatého rekruta hráč pridelí do práce. Výroba používa tie isté pravidlá ako unikátni spoločníci
//    (npc/pravidla.json → prace), len ju násobí skill rekruta. Na výprave dáva bonus svojej špecializácie.
//  - Plat sa strháva za celé dni. Zaplatený deň zvýši lojalitu, nezaplatený ju zrazí.
//    Pri nízkej lojalite rekrut odíde, kradne alebo prebehne na inú stanicu.
//  - Ako jednotlivci sa ukladajú len rekruti. Bežní obyvatelia sú číslo v správe stanice.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');

const R = () => data.rekruti;
const HODINA = () => cas.minut(60);
const DEN = () => cas.minut(24 * 60);
const obmedz = (v, a, b) => Math.max(a, Math.min(b, v));
const povolanie = id => R().povolania.find(p => p.id === id);
const nazovSkillu = id => data.skillyPodlaId[id]?.nazov || id;

db.exec('CREATE TABLE IF NOT EXISTS udrzba (kluc TEXT PRIMARY KEY, cas INTEGER NOT NULL)');
const casUdrzby = kluc => db.prepare('SELECT cas FROM udrzba WHERE kluc = ?').get(kluc)?.cas;
const nastavCasUdrzby = (kluc, t) => db.prepare('INSERT INTO udrzba VALUES (?, ?) ON CONFLICT (kluc) DO UPDATE SET cas = excluded.cas').run(kluc, t);

// ---------- Generátor ----------
function vyberVahou(polozky, vaha) {
  const spolu = polozky.reduce((a, x) => a + vaha(x), 0);
  let r = kocky.medzi([1, Math.max(1, Math.round(spolu * 100))]) / 100;
  return polozky.find(x => (r -= vaha(x)) <= 0) || polozky[0];
}
// Mená, ktoré už niekto má (živí rekruti, unikátne postavy, obyvatelia staníc) – kontrola duplicít.
function obsadeneMena() {
  const m = new Set(db.prepare("SELECT meno FROM rekruti WHERE stav IN ('ponuka', 'najaty')").all().map(r => r.meno));
  for (const n of data.npc) m.add(n.meno);
  for (const meno of require('./obyvatelia').vsetkyMena()) m.add(meno);
  return m;
}
function generuj(stanica, t = cas.teraz()) {
  const G = require('../../data/npc/generator.json');
  const typ = data.stanicePodlaId[stanica].typ;
  const pov = vyberVahou(R().povolania, p => p.vaha[typ] || 0.5);
  const obsadene = obsadeneMena();
  const vyber = z => z[kocky.medzi([0, z.length - 1])];
  let meno, zena;
  for (let i = 0; i < 50; i++) {
    zena = kocky.sanca(0.45);
    const k = kocky.medzi([0, G.priezviskaM.length - 1]);
    meno = `${vyber(zena ? G.menaZeny : G.menaMuzi)} ${zena ? G.priezviskaZ[k] : G.priezviskaM[k]}`;
    if (!obsadene.has(meno)) break;
  }
  const skilly = Object.fromEntries(Object.entries(pov.skilly).map(([sk, rozsah]) => [sk, kocky.medzi(rozsah)]));
  const sucet = Object.values(skilly).reduce((a, b) => a + b, 0), C = R().cena;
  const r = {
    stanica, meno, prezyvka: kocky.sanca(0.5) ? vyber(R().prezyvky) : null, vek: kocky.medzi([17, 62]), pohlavie: zena ? 'žena' : 'muž',
    povolanie: pov.id, skilly: JSON.stringify(skilly), lojalita: kocky.medzi(R().lojalita.start),
    cena: Math.round(C.zaklad + C.zaUroven * sucet), plat: Math.max(1, Math.round(C.platZaklad + C.platZaUroven * sucet)),
    portret: JSON.stringify({ tvar: kocky.medzi([0, 3]), plet: kocky.medzi([0, 4]), vlasy: zena ? kocky.medzi([3, 6]) : kocky.medzi([0, 4]), farbaVlasov: kocky.medzi([0, 5]), brada: zena ? 0 : kocky.medzi([0, 4]), oci: kocky.medzi([0, 3]), jazva: kocky.sanca(0.25) ? kocky.medzi([1, 3]) : 0, spina: kocky.medzi([0, 2]) }),
  };
  r.pribeh = JSON.stringify(generujPribeh(pov.id, stanica));
  const id = db.prepare(`INSERT INTO rekruti (stanica, meno, prezyvka, vek, pohlavie, povolanie, skilly, portret, lojalita, cena, plat, vznik, pribeh)
    VALUES (@stanica, @meno, @prezyvka, @vek, @pohlavie, @povolanie, @skilly, @portret, @lojalita, @cena, @plat, ${t}, @pribeh)`).run(r).lastInsertRowid;
  require('./npcVybava').zalozVybavu('rekrut:' + id);
  return Number(id);
}

// ---------- Príbeh rekruta (z dielov v data/npc/pribehy.json, kombinácia sa medzi žijúcimi neopakuje) ----------
const PB = () => require('../../data/npc/pribehy.json');
function generujPribeh(povolanieId, stanica) {
  const D = PB(), vyber = z => kocky.medzi([0, z.length - 1]);
  const zivi = db.prepare("SELECT pribeh, stanica FROM rekruti WHERE stav IN ('ponuka', 'najaty')").all().map(r => ({ ...JSON.parse(r.pribeh), stanica: r.stanica }));
  const pouzite = new Set(zivi.map(r => r.kluc).filter(Boolean));
  // Zvláštnosť a súčasný život sa na tej istej stanici neopakujú (ak to ide).
  const volne = (pole, pole2) => { const o = new Set(zivi.filter(r => r.stanica === stanica).map(r => r[pole2])); const v = pole.map((x, k) => k).filter(k => !o.has(pole[k])); return v.length ? v[kocky.medzi([0, v.length - 1])] : vyber(pole); };
  let i = {};
  for (let pokus = 0; pokus < 40; pokus++) {
    i = { p: vyber(D.predVojnou[povolanieId]), k: vyber(D.katastrofa), s: vyber(D.strata), t: volne(D.teraz, 'teraz'), z: volne(D.zvlastnost, 'zvlastnost'), j: vyber(D.tajomstvo), st: vyber(D.stvrte), b: vyber(D.blizki) };
    if (!pouzite.has(`${povolanieId}-${i.p}-${i.k}-${i.s}-${i.t}-${i.z}`)) break;
  }
  const dopln = t => t.replace('{stvrt}', D.stvrte[i.st]).replace('{blizky}', D.blizki[i.b]).replace('{stanica}', data.stanicePodlaId[stanica]?.nazov || 'Můstek');
  return {
    kluc: `${povolanieId}-${i.p}-${i.k}-${i.s}-${i.t}-${i.z}`,
    predVojnou: dopln(D.predVojnou[povolanieId][i.p]), katastrofa: dopln(D.katastrofa[i.k]), strata: dopln(D.strata[i.s]),
    teraz: dopln(D.teraz[i.t]), zvlastnost: D.zvlastnost[i.z], tajomstvo: D.tajomstvo[i.j],
  };
}
// Poradie, v akom rekrut rozpráva o sebe pri rozhovoroch (teraz a zvláštnosť vidno hneď).
const DIELY = [['predVojnou', 'Pred vojnou'], ['katastrofa', 'V ten deň'], ['strata', 'Koho stratil'], ['tajomstvo', 'Tajomstvo']];
function rozhovor(p, id) {
  const r = nacitaj(id);
  if (!r || r.stav !== 'najaty' || r.hrac_id !== p.hrac_id) return { chyba: 'Tento človek pre teba nepracuje.' };
  const R2 = PB().rozhovor;
  if (cas.teraz() - r.pribeh_cas < cas.minut(R2.hodin * 60)) return { chyba: `${meno(r)} teraz nemá náladu na reči. Skús o ${Math.ceil((r.pribeh_cas + cas.minut(R2.hodin * 60) - cas.teraz()) / HODINA())} h.` };
  const pribeh = JSON.parse(r.pribeh);
  const dalsi = DIELY[r.pribeh_odhalene];
  return db.transakcia(() => {
    let text;
    if (!dalsi) text = `${meno(r)}: „Všetko som ti už povedal. Ale dobre sa s tebou kecá.“`;
    else if (dalsi[0] === 'tajomstvo' && r.lojalita < R2.tajomstvoOd) text = `${meno(r)} zaváha: „Je tu ešte niečo… ale to ti poviem, až ti budem viac veriť.“ (lojalita ${Math.round(r.lojalita)} / ${R2.tajomstvoOd})`;
    else { text = `${meno(r)}: „${pribeh[dalsi[0]]}“`; db.prepare('UPDATE rekruti SET pribeh_odhalene = pribeh_odhalene + 1 WHERE id = ?').run(r.id); }
    db.prepare('UPDATE rekruti SET pribeh_cas = ?, lojalita = MIN(100, lojalita + ?) WHERE id = ?').run(cas.teraz(), R2.lojalita, r.id);
    return { ok: true, sprava: text };
  });
}
// Starší rekruti (pred verziou 8) dostanú príbeh a výbavu dodatočne.
function dopln(r) {
  if (r.pribeh === '{}' || !r.pribeh) {
    const pb = JSON.stringify(generujPribeh(r.povolanie, r.stanica));
    db.prepare('UPDATE rekruti SET pribeh = ? WHERE id = ?').run(pb, r.id);
    r.pribeh = pb;
  }
  require('./npcVybava').zalozVybavu('rekrut:' + r.id);
  return r;
}

// ---------- Ponuka na stanici ----------
function cielPonuky(stanica) {
  const P = R().ponuka, obyv = require('./sprava').nacitajRiadok(stanica).obyvatelia;
  const L = { min: P.min, max: P.max, ...(P.stanice?.[stanica] || {}) };   // vlastné limity stanice z konfigurácie
  return obmedz(L.min + Math.floor(obyv / P.naObyvatelov), L.min, L.max);
}
// Šanca za hodinu, že pribudne rekrut – lepšia stanica priťahuje ľudí.
function sancaDoplnenia(stanica) {
  const D = R().doplnanie, sp = require('./sprava'), st = sp.nacitajRiadok(stanica);
  const ubyt = db.prepare("SELECT uroven FROM sprava_stavby WHERE stanica = ? AND stavba = 'ubytovanie'").get(stanica)?.uroven || 0;
  const jedloDni = st.zasoby.jedlo / Math.max(1, st.obyvatelia / 100 * data.sprava.pravidla.zasoby.spotreba.jedlo * 24);
  const s = D.zaklad + (st.hodnoty.spokojnost - 50) * D.zaSpokojnost + (st.hodnoty.bezpecnost - 50) * D.zaBezpecnost + ubyt * D.zaUbytovanie + (jedloDni < 1 ? D.nedostatokJedla : 0);
  return Math.max(D.min, s);
}
const ponukaStanice = stanica => db.prepare("SELECT * FROM rekruti WHERE stanica = ? AND stav = 'ponuka' ORDER BY id").all(stanica);
// Doplní ponuku za uplynulé hodiny (volá sa pri pohľade na stanicu aj z hodinovej údržby). Idempotentné cez čas údržby.
function doplnPonuku(stanica, t = cas.teraz()) {
  return db.transakcia(() => {
    const kluc = 'rekruti:' + stanica, posledne = casUdrzby(kluc);
    let pridane = 0;
    if (posledne === undefined) {   // prvýkrát: stanica má plnú ponuku
      while (ponukaStanice(stanica).length < cielPonuky(stanica)) { generuj(stanica, t); pridane++; }
      nastavCasUdrzby(kluc, t);
      return pridane;
    }
    const hodin = Math.min(72, Math.floor((t - posledne) / HODINA()));
    if (hodin <= 0) return 0;
    // Kto v ponuke čaká priveľmi dlho, odíde hľadať prácu inam.
    db.prepare("UPDATE rekruti SET stav = 'odisiel', koniec = ?, poznamka = 'odišiel hľadať prácu inde' WHERE stanica = ? AND stav = 'ponuka' AND vznik < ?")
      .run(t, stanica, t - R().doplnanie.ponukaVyprsi * HODINA());
    const sanca = sancaDoplnenia(stanica);
    for (let i = 0; i < hodin; i++) if (ponukaStanice(stanica).length < cielPonuky(stanica) && kocky.sanca(sanca)) { generuj(stanica, t); pridane++; }
    nastavCasUdrzby(kluc, posledne + hodin * HODINA());
    return pridane;
  });
}
// Ručné doplnenie (admin): vygeneruje presne n rekrutov.
function vygeneruj(stanica, n) { return db.transakcia(() => Array.from({ length: n }, () => generuj(stanica))); }

// ---------- Najatie a práca ----------
const moji = hracId => db.prepare("SELECT * FROM rekruti WHERE hrac_id = ? AND stav = 'najaty' ORDER BY od").all(hracId);
const nacitaj = id => db.prepare('SELECT * FROM rekruti WHERE id = ?').get(Number(id));
const meno = r => (r.prezyvka ? `${r.meno.split(' ')[0]} „${r.prezyvka}“ ${r.meno.split(' ').slice(1).join(' ')}` : r.meno);

function najmi(p, id) {
  const r = nacitaj(id);
  if (!r || r.stav !== 'ponuka' || r.stanica !== p.stanica) return { chyba: 'Tento človek tu už nie je.' };
  if (moji(p.hrac_id).length >= R().maxNajatych) return { chyba: `Viac ako ${R().maxNajatych} najatých ľudí neuživíš.` };
  return db.transakcia(() => {
    if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(r.cena, p.hrac_id, r.cena).changes) return { chyba: `Najatie stojí ${r.cena} 💰.` };
    const t = cas.teraz();
    const ok = db.prepare("UPDATE rekruti SET stav = 'najaty', hrac_id = ?, od = ?, mzda_cas = ?, produkcia_cas = ?, praca = 'odpocinok' WHERE id = ? AND stav = 'ponuka'").run(p.hrac_id, t, t, t, r.id);
    if (!ok.changes) return { chyba: 'Niekto ho najal skôr.' };
    require('./postava').zapisDennik(p.hrac_id, `Najal si: ${meno(r)} (${povolanie(r.povolanie).nazov}).`);
    return { ok: true, sprava: `${meno(r)} je tvoj. Plat ${r.plat} 💰 denne. Prideľ mu prácu.` };
  });
}

const PRACE_STANICE = ['straz', 'stanica'];
function povolenePrace() { return ['odpocinok', 'sprievod', ...Object.keys(data.npcPravidla.prace), ...PRACE_STANICE]; }
function prirad(p, id, praca) {
  const r = nacitaj(id);
  if (!r || r.stav !== 'najaty' || r.hrac_id !== p.hrac_id) return { chyba: 'Tento človek pre teba nepracuje.' };
  return db.transakcia(() => {
    dopocitaj(p.hrac_id);
    if (praca === 'prepustit') {
      const vyb = require('./npcVybava'), vratene = vyb.vratDary('rekrut:' + r.id, p.hrac_id);
      vyb.odnes('rekrut:' + r.id);
      db.prepare("UPDATE rekruti SET stav = 'odisiel', koniec = ?, poznamka = 'prepustený', hrac_id = NULL WHERE id = ?").run(cas.teraz(), r.id);
      return { ok: true, sprava: `${meno(r)} odišiel.${vratene ? ` Veci, ktoré si mu dal, sú v tvojom sklade (${vratene}).` : ''}` };
    }
    if (!povolenePrace().includes(praca)) return { chyba: 'Neznáma práca.' };
    if (r.zraneny_do > cas.teraz() && praca !== 'odpocinok') return { chyba: `${meno(r)} je zranený, môže len odpočívať.` };
    let stanica = r.stanica;
    if (PRACE_STANICE.includes(praca)) {
      if (!p.obcan) return { chyba: 'Stanici môže pomáhať len, ak si niekde občan.' };
      const S = R().stanicaPrace[praca];
      const uz = db.prepare("SELECT COUNT(*) n FROM rekruti WHERE stav = 'najaty' AND praca = ? AND stanica = ? AND id != ?").get(praca, p.obcan, r.id).n;
      if (uz >= S.max) return { chyba: `Stanica už má dosť ľudí na práci „${S.nazov}“ (${S.max}).` };
      stanica = p.obcan;
    }
    // Na výpravu ide len jeden sprievod (unikátny spoločník alebo rekrut).
    if (praca === 'sprievod') {
      db.prepare("UPDATE rekruti SET praca = 'odpocinok' WHERE hrac_id = ? AND praca = 'sprievod' AND stav = 'najaty'").run(p.hrac_id);
      db.prepare("UPDATE npc_spolocnici SET praca = 'odpocinok' WHERE hrac_id = ? AND praca = 'sprievod'").run(p.hrac_id);
    }
    db.prepare('UPDATE rekruti SET praca = ?, stanica = ?, produkcia_cas = ? WHERE id = ?').run(praca, stanica, cas.teraz(), r.id);
    return { ok: true, sprava: `${meno(r)}: ${nazovPrace(praca).toLowerCase()}.` };
  });
}
const nazovPrace = pr => (pr === 'odpocinok' ? 'Odpočíva' : pr === 'sprievod' ? 'Ide s tebou na výpravy' : data.npcPravidla.prace[pr]?.nazov || R().stanicaPrace[pr]?.nazov || pr);

// Nočná zmena je lepšie platená.
const platZaDen = r => r.plat + (r.zmena === 'nocna' ? data.rozvrhy.nocnaZmena.priplatok : 0);
// Denná alebo nočná zmena (len pre prácu na stanici, nie pre sprievod či odpočinok).
function zmena(p, id, z) {
  const r = nacitaj(id);
  if (!r || r.stav !== 'najaty' || r.hrac_id !== p.hrac_id) return { chyba: 'Tento človek pre teba nepracuje.' };
  if (!['denna', 'nocna'].includes(z)) return { chyba: 'Zmena je denná alebo nočná.' };
  return db.transakcia(() => {
    dopocitaj(p.hrac_id);   // doterajšia výroba a plat ešte podľa starej zmeny
    db.prepare('UPDATE rekruti SET zmena = ? WHERE id = ?').run(z, id);
    return { ok: true, sprava: `${meno(r)}: ${z === 'nocna' ? `nočná zmena (výroba +${Math.round((data.rozvrhy.nocnaZmena.vyroba - 1) * 100)} %, plat +${data.rozvrhy.nocnaZmena.priplatok} 💰/deň)` : 'denná zmena'}.` };
  });
}

// Plat, lojalita a výroba za uplynulý čas (pri každom načítaní stavu hráča aj z hodinovej údržby).
function dopocitaj(hracId) {
  const L = R().lojalita, vysledky = [], postava = require('./postava'), inventar = require('./inventar');
  for (const r of moji(hracId)) {
    const t = cas.teraz();
    const dni = Math.floor((t - r.mzda_cas) / DEN());
    let loj = r.lojalita, odisiel = false;
    for (let d = 0; d < dni && !odisiel; d++) {
      const plat = platZaDen(r);
      const zaplatene = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(plat, hracId, plat).changes;
      loj += zaplatene ? L.zaplateny : L.nezaplateny;
      const obcan = db.prepare('SELECT obcan FROM postavy WHERE hrac_id = ?').get(hracId)?.obcan;
      if (obcan && require('./sprava').hodnotyBezPrepoctu(obcan)?.spokojnost < 35) loj += L.zlaStanica;
      loj = obmedz(loj, 0, 100);
      // Následky nízkej lojality (raz za deň).
      if (loj < L.prebehnutiePod) {
        const ine = data.stanice.filter(s => s.id !== r.stanica);
        const kam = ine[kocky.medzi([0, ine.length - 1])].id;
        require('./npcVybava').odnes('rekrut:' + r.id);   // odnesie si všetko, aj čo si mu dal
        db.prepare("UPDATE rekruti SET stav = 'prebehol', hrac_id = NULL, koniec = ?, stanica = ?, poznamka = ? WHERE id = ?").run(t, kam, `prebehol od hráča ${hracId}`, r.id);
        require('./npc').historia('prebehnutie', null, hracId, `${meno(r)} prebehol na stanicu ${data.stanicePodlaId[kam].nazov}.`);
        postava.zapisDennik(hracId, `${meno(r)} ťa zradil a prebehol na stanicu ${data.stanicePodlaId[kam].nazov}.`);
        vysledky.push(`${meno(r)} prebehol.`); odisiel = true; break;
      }
      if (loj < L.kradezPod && kocky.sanca(L.kradezSanca)) {
        const n = Math.floor((db.prepare('SELECT naboje FROM postavy WHERE hrac_id = ?').get(hracId)?.naboje || 0) * L.kradezPodiel);
        if (n > 0) {
          db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ?').run(n, hracId);
          postava.zapisDennik(hracId, `Chýba ti ${n} 💰. Podozrenie padá na: ${meno(r)}.`);
          vysledky.push(`Niekto ti ukradol ${n} 💰.`);
        }
      }
      if (loj < L.odchodPod && kocky.sanca(L.odchodSanca)) {
        require('./npcVybava').odnes('rekrut:' + r.id);
        db.prepare("UPDATE rekruti SET stav = 'odisiel', hrac_id = NULL, koniec = ?, poznamka = 'odišiel – nízka lojalita' WHERE id = ?").run(t, r.id);
        postava.zapisDennik(hracId, `${meno(r)} od teba odišiel (lojalita ${Math.round(loj)}).`);
        vysledky.push(`${meno(r)} odišiel.`); odisiel = true;
      }
    }
    if (dni > 0 && !odisiel) db.prepare('UPDATE rekruti SET lojalita = ?, mzda_cas = mzda_cas + ? WHERE id = ?').run(loj, dni * DEN(), r.id);
    if (odisiel) continue;
    // Výroba – tie isté pravidlá ako u unikátnych spoločníkov, účinnosť podľa skillu.
    const prac = data.npcPravidla.prace[r.praca];
    const hodin = Math.min(data.npcPravidla.maxHodinProdukcie, cas.uplynuloMinut(t - r.produkcia_cas) / 60);
    if (hodin >= 1) {
      const zv = JSON.parse(r.zvysok);
      if (prac && r.zraneny_do <= t) {
        const skill = JSON.parse(r.skilly)[R().praceZoSkillu[r.praca]] || 1;
        const ucinnost = (0.4 + skill / 10) * (r.praca === 'dielna' && require('./npcVybava').maNaradie('rekrut:' + r.id) ? 1.25 : 1)   // náradie v dielni
          * (r.zmena === 'nocna' ? data.rozvrhy.nocnaZmena.vyroba : 1);   // nočná zmena vyrobí viac
        for (const [id, zaHod] of Object.entries(prac.produkcia)) {
          const spolu = (zv[id] || 0) + zaHod * Math.floor(hodin) * ucinnost, cele = Math.floor(spolu);
          zv[id] = spolu - cele;
          // Rekrut pracuje na domovskej stanici hráča – výrobky idú do skladu tam.
          if (cele > 0) inventar.pridaj(hracId, id, cele, 'sklad', 'bezne', { nalez: { kde: `vyrobil ${meno(r)}` }, stanica: postava.nacitaj(hracId).obcan });
        }
      }
      db.prepare('UPDATE rekruti SET produkcia_cas = ?, zvysok = ? WHERE id = ?').run(r.produkcia_cas + Math.floor(hodin) * cas.minut(60), JSON.stringify(zv), r.id);
    }
  }
  return vysledky;
}

// ---------- Výprava ----------
const sprievod = hracId => db.prepare("SELECT * FROM rekruti WHERE hrac_id = ? AND stav = 'najaty' AND praca = 'sprievod'").get(hracId);
function bonusSprievodu(hracId) {
  const r = sprievod(hracId);
  if (!r || r.zraneny_do > cas.teraz()) return null;
  return require('./npc').spojEfekty(data.npcPravidla.specializacie[povolanie(r.povolanie).specializacia].efekt, require('./npcVybava').efektSprievodu('rekrut:' + r.id));
}
function poPrieskume(hracId, koniecBoja) {
  const r = sprievod(hracId);
  if (!r) return null;
  const B = R().boj, vyb = require('./npcVybava'), ochrana = vyb.nasobokZranenia('rekrut:' + r.id);
  if (koniecBoja) vyb.opotrebuj('rekrut:' + r.id);
  if (koniecBoja === 'prehra') {
    if (kocky.sanca(B.smrtSanca * ochrana)) {
      vyb.odnes('rekrut:' + r.id);
      db.prepare("UPDATE rekruti SET stav = 'mrtvy', koniec = ?, poznamka = 'padol na výprave' WHERE id = ?").run(cas.teraz(), r.id);
      require('./npc').historia('smrt', null, hracId, `${meno(r)} padol na výprave.`);
      require('./postava').zapisDennik(hracId, `${meno(r)} padol na výprave.`);
      return `${meno(r)} padol v boji.`;
    }
    if (kocky.sanca(B.zranenieSanca * ochrana)) {
      db.prepare("UPDATE rekruti SET zraneny_do = ?, zdravie = 40, praca = 'odpocinok', lojalita = MAX(0, lojalita - 5) WHERE id = ?").run(cas.teraz() + B.zranenieHodin * HODINA(), r.id);
      return `${meno(r)} bol zranený.`;
    }
  } else if (koniecBoja === 'vyhra') db.prepare('UPDATE rekruti SET lojalita = MIN(100, lojalita + 2) WHERE id = ?').run(r.id);
  return null;
}

// Rekruti, ktorí pracujú pre stanicu (stráž, práca pre stanicu) → efekty v správe stanice.
function efektyStanice(stanica) {
  const e = {};
  for (const [pr, S] of Object.entries(R().stanicaPrace).filter(([k]) => !k.startsWith('_'))) {
    const n = Math.min(S.max, db.prepare("SELECT COUNT(*) n FROM rekruti WHERE stav = 'najaty' AND praca = ? AND stanica = ? AND zraneny_do <= ?").get(pr, stanica, cas.teraz()).n);
    if (!n) continue;
    if (S.bezpecnost) e.bezpecnost = (e.bezpecnost || 0) + n * S.bezpecnost;
    if (S.produkcia) e.produkcia = (e.produkcia || 0) + n * S.produkcia;
  }
  return e;
}

// ---------- Prehľad ----------
function karta(r, moj = false) {
  dopln(r);
  const p = povolanie(r.povolanie), sk = JSON.parse(r.skilly), pb = JSON.parse(r.pribeh);
  return {
    obr: require('./obrazky').ludia(r.meno, r.pohlavie, r.vek),   // nahraný portrét, inak kreslený
    id: r.id, meno: meno(r), vek: r.vek, pohlavie: r.pohlavie, povolanie: p.nazov, portret: JSON.parse(r.portret),
    skilly: Object.entries(sk).map(([id, v]) => ({ id, nazov: nazovSkillu(id), hodnota: v })),
    specializacia: data.npcPravidla.specializacie[p.specializacia].popis, lojalita: Math.round(r.lojalita), zdravie: r.zdravie,
    zraneny: r.zraneny_do > cas.teraz(), cena: r.cena, plat: moj ? platZaDen(r) : r.plat, praca: r.praca, pracaNazov: nazovPrace(r.praca), zmena: r.zmena,
    teraz: moj ? require('./den').rekrut(r) : null,
    stanica: data.stanicePodlaId[r.stanica]?.nazov,
    // Čo o sebe povie hneď, a čo prezradil v rozhovoroch.
    oSebe: { teraz: pb.teraz, zvlastnost: pb.zvlastnost },
    pribeh: moj ? DIELY.slice(0, r.pribeh_odhalene).map(([k, nazov]) => ({ nazov, text: pb[k] })) : [],
    pribehZostava: moj ? DIELY.length - r.pribeh_odhalene : null,
    rozhovorO: moj && cas.teraz() - r.pribeh_cas < cas.minut(PB().rozhovor.hodin * 60) ? r.pribeh_cas + cas.minut(PB().rozhovor.hodin * 60) : null,
    vybava: require('./npcVybava').prehlad('rekrut:' + r.id, moj),
  };
}
function prehlad(p) {
  if (require('./sprava').konfig(p.stanica)) doplnPonuku(p.stanica);
  return {
    ponuka: ponukaStanice(p.stanica).map(r => karta(r)), moji: moji(p.hrac_id).map(r => karta(r, true)), max: R().maxNajatych,
    prace: povolenePrace().map(id => ({ id, nazov: nazovPrace(id) })),
  };
}

module.exports = { obsadeneMena, zmena, nazovPrace, rozhovor, generujPribeh, generuj, doplnPonuku, vygeneruj, cielPonuky, sancaDoplnenia, najmi, prirad, dopocitaj, bonusSprievodu, poPrieskume, efektyStanice, prehlad, moji, meno, nacitaj, ponukaStanice };
