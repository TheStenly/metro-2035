// Cesty k moci na stanici (zadanie „NPC, frakcie a politika“ §3, bod 3 roadmapy).
//
// Vodca sa nevolí a nie je tlačidlo „prevziať vedenie“. Hráč sa k moci prebojuje sám:
//  - VÝZVA:      s podporou väčšiny NPC v rade vyzve vodcu, aby odstúpil,
//  - ŠKANDÁL:    pátra po kompromitujúcom materiáli (alebo použije tajomstvo, ktoré mu NPC prezradilo) a zverejní ho,
//  - VYDIERANIE: materiálom donúti vodcu odstúpiť alebo člena rady, aby ho podporoval,
//  - PREVRAT:    so svojimi ľuďmi a spojencami prevezme stanicu silou,
//  - ATENTÁT:    pokus zabiť vodcu.
// Zlyhaný čin sa trestá. Trest vyberá obeť: vyhnanstvo so zranením, väzenie, alebo poprava (posledný hod na útek,
// inak trvalá smrť postavy). NPC obeť vyberá podľa svojej povahy, hráč má na výber 12 hodín.
// Úspešný atentát na HRÁČA ho nezabije natrvalo – ťažko ho zraní a pripraví o funkciu (zapísané v DECISIONS).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const sprava = require('./sprava');

const M = () => data.sprava.moc;
const HODINA = () => cas.minut(60);
const postava = () => require('./postava');
const npc = () => require('./npc');
const ktoHrac = sprava.ktoHrac;
const obmedz = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));

function zapisCin(p, typ, ciel, vysledok) {
  db.prepare('INSERT INTO moc_ciny (hrac_id, stanica, typ, ciel, cas, vysledok) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, p.stanica, typ, ciel || null, cas.teraz(), JSON.stringify(vysledok || {}));
}
// Ochranná lehota: ten istý čin na tej istej stanici sa nedá opakovať hneď.
function lehota(p, typ) {
  const h = M()[typ].cooldownHodin;
  const posledny = db.prepare('SELECT cas FROM moc_ciny WHERE hrac_id = ? AND stanica = ? AND typ = ? ORDER BY id DESC').get(p.hrac_id, p.stanica, typ);
  if (posledny && cas.teraz() - posledny.cas < h * HODINA()) return Math.ceil((posledny.cas + h * HODINA() - cas.teraz()) / HODINA());
  return 0;
}
const npcVRade = stanica => sprava.clenoviaRady(stanica).filter(k => k.startsWith('npc:'));
function podporaHraca(p, stanica = p.stanica) {
  const vodca = sprava.vodcaStanice(stanica);
  return { za: sprava.podpora(stanica, ktoHrac(p.hrac_id), vodca), z: npcVRade(stanica).filter(k => k !== vodca).length };
}
// Základné podmienky: hráč je na stanici, nie je vo väzení ani vo vyhnanstve, a stanica má správu.
function overZaklad(p) {
  if (!sprava.konfig(p.stanica)) return 'Na tejto stanici sa o moc nebojuje.';
  sprava.aktualizuj(p.stanica);   // stanica je založená a prepočítaná
  const o = obmedzenie(p);
  if (o) return o;
  if (sprava.vodcaStanice(p.stanica) === ktoHrac(p.hrac_id)) return 'Ty si vodca tejto stanice.';
  return null;
}

// ---------- Väzenie a vyhnanstvo ----------
function obmedzenie(p) {
  const v = db.prepare('SELECT * FROM moc_vazenie WHERE hrac_id = ?').get(p.hrac_id);
  if (v && v.do > cas.teraz()) return `Si vo väzení na stanici ${data.stanicePodlaId[v.stanica].nazov} ešte ${Math.ceil((v.do - cas.teraz()) / HODINA())} h.`;
  if (v) prepusti(p.hrac_id);
  return null;
}
// Po väzení: vyženú ho zo stanice (presunie sa na susednú).
function prepusti(hracId) {
  const v = db.prepare('SELECT * FROM moc_vazenie WHERE hrac_id = ?').get(hracId);
  if (!v) return;
  db.prepare('DELETE FROM moc_vazenie WHERE hrac_id = ?').run(hracId);
  vyzen(hracId, v.stanica);
  postava().zapisDennik(hracId, `Prepustili ťa z väzenia a vyhnali zo stanice ${data.stanicePodlaId[v.stanica].nazov}.`);
}
function vyzen(hracId, stanica) {
  const p = postava().nacitaj(hracId);
  if (!p || p.stanica !== stanica) return;
  const kam = data.spojenia.find(s => s.z === stanica)?.do || data.spojenia.find(s => s.do === stanica)?.z || data.stanice.find(s => s.id !== stanica).id;
  db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run(kam, hracId);
}
const vyhnany = (hracId, stanica) => db.prepare('SELECT do FROM moc_vyhnanstvo WHERE hrac_id = ? AND stanica = ? AND do > ?').get(hracId, stanica, cas.teraz());

// ---------- 1) Výzva na odstúpenie ----------
function vyzva(p) {
  const z = overZaklad(p); if (z) return { chyba: z };
  if (p.obcan !== p.stanica || !sprava.clenoviaRady(p.stanica).includes(ktoHrac(p.hrac_id))) return { chyba: 'Vyzvať vodcu môže len člen rady.' };
  const l = lehota(p, 'vyzva'); if (l) return { chyba: `Ďalšia výzva je možná o ${l} h.` };
  const V = M().vyzva, pod = podporaHraca(p);
  if (pod.za < Math.ceil(pod.z * V.minPodiel)) return { chyba: `Na výzvu potrebuješ podporu aspoň ${Math.ceil(pod.z * V.minPodiel)} z ${pod.z} NPC v rade (máš ${pod.za}). Podporu získaš dobrým vzťahom alebo vydieraním.` };
  return db.transakcia(() => {
    const stanica = p.stanica, vodca = sprava.vodcaStanice(stanica), st = sprava.aktualizuj(stanica) || sprava.nacitajRiadok(stanica);
    let text;
    if (vodca.startsWith('npc:')) {
      const sanca = obmedz(V.zaklad + (50 - st.hodnoty.dovera) / 100 + (pod.za / Math.max(1, pod.z) - V.minPodiel), 0.05, 0.95);
      if (kocky.sanca(sanca)) {
        const novy = sprava.zosadVodcu(stanica, cas.teraz(), 'odstúpil po výzve rady');
        text = `${sprava.menoKto(vodca)} odstúpil. Stanicu vedie ${sprava.menoKto(novy)}.`;
      } else {
        st.hodnoty.dovera = obmedz(st.hodnoty.dovera + V.odmietnutieDovera); st.zvysok.nizkaPodpora = (st.zvysok.nizkaPodpora || 0) + V.odmietnutieHodin; sprava.uloz(st);
        sprava.historia(stanica, 'moc', ktoHrac(p.hrac_id), `${p.meno} vyzval ${sprava.menoKto(vodca)} na odstúpenie. Vodca odmietol – ľudia znejisteli.`);
        text = `${sprava.menoKto(vodca)} odmietol odstúpiť. Dôvera vo vedenie klesla.`;
      }
    } else {
      // Hráč vodca nemusí odstúpiť, ale verejná výzva ho oslabí.
      st.hodnoty.dovera = obmedz(st.hodnoty.dovera + V.odmietnutieDovera); st.zvysok.nizkaPodpora = (st.zvysok.nizkaPodpora || 0) + V.odmietnutieHodin; sprava.uloz(st);
      postava().zapisDennik(Number(vodca.slice(5)), `${p.meno} ťa s podporou rady verejne vyzval na odstúpenie.`);
      sprava.historia(stanica, 'moc', ktoHrac(p.hrac_id), `${p.meno} s podporou rady vyzval ${sprava.menoKto(vodca)} na odstúpenie.`);
      text = 'Výzva je verejná. Dôvera vo vodcu klesla.';
    }
    zapisCin(p, 'vyzva', vodca, { text });
    return { ok: true, sprava: text };
  });
}

// ---------- 2) Škandál: pátranie a zverejnenie ----------
function patraj(p, ciel) {
  const z = overZaklad(p); if (z) return { chyba: z };
  const S = M().skandal;
  if (!sprava.clenoviaRady(p.stanica).includes(ciel)) return { chyba: 'Pátrať môžeš po vodcovi alebo členovi rady tejto stanice.' };
  if (ciel === ktoHrac(p.hrac_id)) return { chyba: 'Sám po sebe nepátraj.' };
  const l = lehota(p, 'skandal'); if (l) return { chyba: `Ďalšie pátranie o ${l} h.` };
  return db.transakcia(() => {
    if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(S.cena, p.hrac_id, S.cena).changes) return { chyba: `Pátranie stojí ${S.cena} 💰 (úplatky, informátori).` };
    const h = postava().hodNaSkill(p, S.skill, S.dc + require('./den').upravaDc(p.stanica, ciel).dc, 'pátranie po škandále');
    const sila = S.sila[h.vysledok];
    zapisCin(p, 'skandal', ciel, { vysledok: h.vysledok, sila });
    if (!sila) {
      if (h.vysledok === 'kritickyNeuspech' && ciel.startsWith('npc:')) npc().zmenVztah(p.hrac_id, ciel.slice(4), -15, 'Prichytil ho, ako sa vypytuje na jeho súkromie.');
      return { ok: true, hod: h, sprava: h.vysledok === 'kritickyNeuspech' ? 'Pátranie prezradilo teba – cieľ vie, že sa na neho vypytuješ.' : 'Nič použiteľné si nenašiel.' };
    }
    const text = vymysliSkandal(ciel, sila);
    db.prepare('INSERT INTO moc_kompromaty (hrac_id, stanica, ciel, sila, text, cas) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, p.stanica, ciel, sila, text, cas.teraz());
    return { ok: true, hod: h, sprava: `Našiel si: ${text} (sila ${sila}).` };
  });
}
const SKANDALY = ['tajne predáva zásoby stanice karavánam', 'berie úplatky od pašerákov', 'zatajil smrť pri nehode na farme', 'falšuje záznamy o prídeloch', 'má dlh u bandy z tunela', 'kryje zločin svojho príbuzného', 'potajomky vyjednáva s nepriateľskou stanicou'];
function vymysliSkandal(ciel, sila) {
  const t = SKANDALY[kocky.medzi([0, SKANDALY.length - 1])];
  return `${sprava.menoKto(ciel)} ${t}${sila >= 25 ? ' – a máš na to svedkov aj záznamy' : sila >= 18 ? ' – máš dôkazy' : ' – zatiaľ len reči'}`;
}
// Tajomstvá, ktoré hráčovi prezradili NPC z rady, sa dajú použiť ako kompromitujúci materiál.
function tajomstvaAkoMaterial(p, stanica) {
  for (const k of npcVRade(stanica)) {
    const id = k.slice(4), n = data.npcPodlaId[id];
    for (const t of db.prepare('SELECT tajomstvo FROM npc_tajomstva WHERE hrac_id = ? AND npc = ?').all(p.hrac_id, id)) {
      const tj = (n.tajomstva || []).find(x => x.id === t.tajomstvo);
      if (!tj) continue;
      const text = `Tajomstvo: ${tj.text}`;
      if (!db.prepare('SELECT 1 FROM moc_kompromaty WHERE hrac_id = ? AND ciel = ? AND text = ?').get(p.hrac_id, k, text))
        db.prepare('INSERT INTO moc_kompromaty (hrac_id, stanica, ciel, sila, text, cas) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, stanica, k, M().skandal.tajomstvoSila, text, cas.teraz());
    }
  }
}
function kompromat(p, id) {
  const k = db.prepare("SELECT * FROM moc_kompromaty WHERE id = ? AND hrac_id = ? AND stav = 'ma'").get(Number(id), p.hrac_id);
  return k && k.stanica === p.stanica ? k : null;
}
function zverejni(p, id) {
  const z = overZaklad(p); if (z) return { chyba: z };
  const k = kompromat(p, id);
  if (!k) return { chyba: 'Taký materiál nemáš (alebo nie je o tejto stanici).' };
  return db.transakcia(() => {
    db.prepare("UPDATE moc_kompromaty SET stav = 'zverejneny' WHERE id = ? AND stav = 'ma'").run(k.id);
    const st = sprava.aktualizuj(k.stanica) || sprava.nacitajRiadok(k.stanica);
    const vodca = sprava.vodcaStanice(k.stanica);
    st.hodnoty.dovera = obmedz(st.hodnoty.dovera - Math.round(k.sila / 2));
    if (k.ciel === vodca) st.zvysok.nizkaPodpora = (st.zvysok.nizkaPodpora || 0) + k.sila;   // vodca sa blíži k odstúpeniu
    sprava.uloz(st);
    if (k.ciel.startsWith('npc:')) {
      npc().zmenVztah(p.hrac_id, k.ciel.slice(4), -30, 'Verejne ho zostudil.');
      npc().zmenNaladu(k.ciel.slice(4), { stres: 25, moral: -15 });
      // Člen rady (nie vodca) po škandále z rady odíde.
      if (k.ciel !== vodca && k.sila >= 18) db.prepare('DELETE FROM sprava_rada WHERE stanica = ? AND kto = ?').run(k.stanica, k.ciel);
    } else postava().zapisDennik(Number(k.ciel.slice(5)), `${p.meno} zverejnil škandál o tebe: ${k.text}.`);
    sprava.historia(k.stanica, 'moc', ktoHrac(p.hrac_id), `Škandál! ${k.text}. (zverejnil ${p.meno})`);
    zapisCin(p, 'zverejnenie', k.ciel, { sila: k.sila });
    return { ok: true, sprava: k.ciel === vodca ? 'Škandál otriasol stanicou. Vodca je pod tlakom.' : 'Škandál je verejný.' };
  });
}

// ---------- 3) Vydieranie ----------
function vydieraj(p, id, poziadavka) {
  const z = overZaklad(p); if (z) return { chyba: z };
  const k = kompromat(p, id);
  if (!k) return { chyba: 'Taký materiál nemáš (alebo nie je o tejto stanici).' };
  const vodca = sprava.vodcaStanice(k.stanica);
  if (poziadavka === 'odstup' && k.ciel !== vodca) return { chyba: 'Odstúpiť môžeš donútiť len vodcu.' };
  if (!['odstup', 'podpora'].includes(poziadavka)) return { chyba: 'Čo od neho chceš: odstúpenie alebo podporu?' };
  if (poziadavka === 'podpora' && !k.ciel.startsWith('npc:')) return { chyba: 'Podporu v rade si takto vynútiš len od NPC.' };
  const l = lehota(p, 'vydieranie'); if (l) return { chyba: `Ďalšie vydieranie o ${l} h.` };
  const V = M().vydieranie;
  return db.transakcia(() => {
    const vztah = k.ciel.startsWith('npc:') ? (db.prepare('SELECT hodnota FROM npc_vztahy WHERE hrac_id = ? AND npc = ?').get(p.hrac_id, k.ciel.slice(4))?.hodnota || 0) : 0;
    const vzdor = (k.ciel === vodca ? 3 : 0) + (vztah < 0 ? 2 : 0) + (poziadavka === 'odstup' ? 2 : 0);
    const h = postava().hodNaSkill(p, V.skill, V.dcZaklad + vzdor - Math.floor(k.sila / 5), 'vydieranie');
    db.prepare("UPDATE moc_kompromaty SET stav = 'pouzity' WHERE id = ?").run(k.id);
    zapisCin(p, 'vydieranie', k.ciel, { vysledok: h.vysledok, poziadavka });
    if (kocky.uspel(h.vysledok)) {
      if (poziadavka === 'odstup') {
        const novy = sprava.zosadVodcu(k.stanica, cas.teraz(), 'nečakane odstúpil „z osobných dôvodov“');
        if (k.ciel.startsWith('hrac:')) postava().zapisDennik(Number(k.ciel.slice(5)), `Musel si odstúpiť. ${p.meno} ťa vydieral.`);
        return { ok: true, hod: h, sprava: `${sprava.menoKto(k.ciel)} sa zľakol a odstúpil. Vedenie prevzal ${sprava.menoKto(novy)}.` };
      }
      db.prepare('INSERT OR REPLACE INTO moc_zavazky VALUES (?, ?, ?, ?)').run(k.ciel, p.hrac_id, k.stanica, cas.teraz() + V.zavazokHodin * HODINA());
      npc().zmenVztah(p.hrac_id, k.ciel.slice(4), -20, 'Vydiera ho.');
      return { ok: true, hod: h, sprava: `${sprava.menoKto(k.ciel)} ťa bude podporovať (${V.zavazokHodin / 24} dní). Ale nenávidí ťa.` };
    }
    // Neúspech: cieľ to otočí proti tebe – zverejní, že ho vydieraš.
    sprava.historia(k.stanica, 'moc', ktoHrac(p.hrac_id), `${p.meno} sa pokúsil vydierať ${sprava.menoKto(k.ciel)}. Pokus prezradil.`);
    db.prepare('UPDATE sprava_vplyv SET hodnota = 0 WHERE hrac_id = ? AND stanica = ?').run(p.hrac_id, k.stanica);
    if (k.ciel.startsWith('npc:')) npc().zmenVztah(p.hrac_id, k.ciel.slice(4), -35, 'Pokúsil sa ho vydierať.');
    const t = ulozTrest(p, 'vydieranie', k.ciel);
    return { ok: true, hod: h, sprava: `${sprava.menoKto(k.ciel)} sa nezľakol a všetko zverejnil. Prišiel si o vplyv. ${t}` };
  });
}

// ---------- 4) Prevrat ----------
function silaPrevratu(p) {
  const P = M().prevrat, R = require('./rekruti');
  const ludia = R.moji(p.hrac_id).filter(r => r.zraneny_do <= cas.teraz() && ['straz', 'sprievod', 'odpocinok'].includes(r.praca));
  const boj = ludia.reduce((a, r) => { const s = JSON.parse(r.skilly); return a + Math.max(s.boj_zblizka || 0, s.strelba || 0); }, 0);
  const spojenci = podporaHraca(p).za;
  return { ludia, sila: Math.round(boj / 2 + spojenci * P.silaSpojenec + postava().bonusHodu(p, 'boj_zblizka').spolu), spojenci };
}
function obranaStanice(stanica) {
  const P = M().prevrat, st = sprava.nacitajRiadok(stanica), vodca = sprava.vodcaStanice(stanica);
  const opevnenie = db.prepare("SELECT uroven FROM sprava_stavby WHERE stanica = ? AND stavba = 'opevnenie'").get(stanica)?.uroven || 0;
  const straz = db.prepare("SELECT COUNT(*) n FROM rekruti WHERE stav = 'najaty' AND praca = 'straz' AND stanica = ?").get(stanica).n;
  // Verní vodcovi: NPC v rade, ktoré by vodcu podporili ako nástupcu.
  const verni = vodca.startsWith('npc:') ? Math.max(0, sprava.podpora(stanica, vodca, null) - 1) : 0;
  return Math.round(P.zaklad + st.hodnoty.bezpecnost / 5 + st.hodnoty.militarizacia / 10 + opevnenie * 2 + straz * 2 + verni * 3);
}
function prevrat(p) {
  const z = overZaklad(p); if (z) return { chyba: z };
  const P = M().prevrat;
  const l = lehota(p, 'prevrat'); if (l) return { chyba: `Ďalší prevrat je možný o ${l} h.` };
  const { ludia, sila, spojenci } = silaPrevratu(p);
  if (ludia.length < P.minLudi) return { chyba: `Na prevrat potrebuješ aspoň ${P.minLudi} zdravých najatých ľudí (stráž, sprievod alebo voľných).` };
  return db.transakcia(() => {
    const stanica = p.stanica, vodca = sprava.vodcaStanice(stanica);
    const obrana = obranaStanice(stanica);
    const ka = kocky.k20(), ko = kocky.k20();
    const uspech = ka + sila > ko + obrana;
    zapisCin(p, 'prevrat', vodca, { ka, sila, ko, obrana, uspech });
    if (uspech) {
      const st = sprava.aktualizuj(stanica) || sprava.nacitajRiadok(stanica);
      for (const [h, v] of Object.entries(P.hodnoty)) st.hodnoty[h] = obmedz(st.hodnoty[h] + v);
      sprava.uloz(st);
      const rise = require('./rise'), mojaHlavna = rise.mojaHlavna(p), cudzia = rise.hlavnaPre(stanica);
      if (cudzia && cudzia !== mojaHlavna) rise.odtrhni(stanica, 'prevrat zvrhol správcu ríše');
      if (mojaHlavna && mojaHlavna !== stanica) {
        // Vodca ríše získal stanicu politicky: zvrhnutého nahradí správca z rady a stanica sa pripojí.
        sprava.zosadVodcu(stanica, cas.teraz(), 'bol zvrhnutý prevratom');
        rise.pripoj(mojaHlavna, stanica, 'politika');
      } else {
        // Pučista sa stáva občanom a vodcom. Ak bol občanom inde, tam stráca funkcie.
        if (p.obcan && p.obcan !== stanica && sprava.konfig(p.obcan)) sprava.opustiFunkcie(p.obcan, p);
        db.prepare('UPDATE postavy SET obcan = ?, obcan_cas = ? WHERE hrac_id = ?').run(stanica, cas.teraz(), p.hrac_id);
        db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run(stanica, ktoHrac(p.hrac_id), cas.teraz());
        sprava.nastavVodcu(stanica, ktoHrac(p.hrac_id));
      }
      for (const k of npcVRade(stanica)) if (k !== vodca) npc().zmenVztah(p.hrac_id, k.slice(4), P.vztahyRady / (spojenci ? 2 : 1), 'Prevzal stanicu silou.');
      if (vodca.startsWith('npc:')) { npc().zmenVztah(p.hrac_id, vodca.slice(4), -60, 'Zvrhol ho prevratom.'); db.prepare('DELETE FROM sprava_rada WHERE stanica = ? AND kto = ?').run(stanica, vodca); }
      else postava().zapisDennik(Number(vodca.slice(5)), `${p.meno} ťa zvrhol prevratom.`);
      sprava.historia(stanica, 'moc', ktoHrac(p.hrac_id), `PREVRAT! ${p.meno} so svojimi ľuďmi zvrhol ${sprava.menoKto(vodca)} a prevzal stanicu.`);
      postava().zapisDennik(p.hrac_id, `Prevrat sa podaril. Vedieš stanicu ${data.stanicePodlaId[stanica].nazov}.`);
      return { ok: true, sprava: `Prevrat sa podaril (${ka}+${sila} proti ${ko}+${obrana}). Vedieš stanicu.` };
    }
    // Neúspech: časť ľudí je zranená alebo padne, nasleduje trest.
    for (const r of ludia) {
      if (kocky.sanca(0.15)) db.prepare("UPDATE rekruti SET stav = 'mrtvy', koniec = ?, poznamka = 'padol pri prevrate' WHERE id = ?").run(cas.teraz(), r.id);
      else if (kocky.sanca(0.5)) db.prepare("UPDATE rekruti SET zraneny_do = ?, praca = 'odpocinok', lojalita = MAX(0, lojalita - 15) WHERE id = ?").run(cas.teraz() + 12 * HODINA(), r.id);
    }
    sprava.historia(stanica, 'moc', ktoHrac(p.hrac_id), `${p.meno} sa pokúsil o prevrat proti ${sprava.menoKto(vodca)}. Stráž ho porazila.`);
    const t = ulozTrest(p, 'prevrat', vodca);
    return { ok: true, sprava: `Prevrat zlyhal (${ka}+${sila} proti ${ko}+${obrana}). ${t}` };
  });
}

// ---------- 5) Atentát ----------
function dcAtentatu(stanica) {
  const A = M().atentat, st = sprava.nacitajRiadok(stanica);
  return Math.round(A.dcZaklad + st.hodnoty.bezpecnost * A.dcBezpecnost) + require('./den').upravaDc(stanica, sprava.vodcaStanice(stanica)).dc;   // v noci, keď vodca spí, je to ľahšie
}
function atentat(p) {
  const z = overZaklad(p); if (z) return { chyba: z };
  const A = M().atentat;
  const l = lehota(p, 'atentat'); if (l) return { chyba: `Ďalší pokus je možný o ${l} h.` };
  return db.transakcia(() => {
    const stanica = p.stanica, vodca = sprava.vodcaStanice(stanica);
    const h1 = postava().hodNaSkill(p, 'zakradanie', dcAtentatu(stanica), 'atentát – priblížiť sa');
    const h2 = kocky.uspel(h1.vysledok) ? postava().hodNaSkill(p, 'boj_zblizka', A.dcBoj, 'atentát – úder') : null;
    const uspech = h2 && kocky.uspel(h2.vysledok);
    zapisCin(p, 'atentat', vodca, { h1: h1.vysledok, h2: h2?.vysledok, uspech });
    if (!uspech) {
      if (h2?.vysledok === 'kritickyNeuspech') postava().zmenZivoty(p.hrac_id, -Math.ceil(postava().nacitaj(p.hrac_id).zivoty / 2));
      sprava.historia(stanica, 'moc', null, `Pokus o atentát na ${sprava.menoKto(vodca)}! Útočníka chytili: ${p.meno}.`);
      return { ok: true, hody: [h1, h2].filter(Boolean), sprava: `Atentát zlyhal – chytili ťa. ${ulozTrest(p, 'atentat', vodca)}` };
    }
    let novy;
    if (vodca.startsWith('npc:')) {
      npc().zabi(vodca.slice(4), p.hrac_id, `${sprava.menoKto(vodca)} bol zavraždený.`);
      novy = sprava.zosadVodcu(stanica, cas.teraz(), 'bol zavraždený');
    } else {
      const ob = Number(vodca.slice(5));
      db.prepare('UPDATE postavy SET zivoty = 1, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + A.zranenieHracaHodin * HODINA(), ob);
      novy = sprava.zosadVodcu(stanica, cas.teraz(), 'prežil atentát, ale ťažko zranený musel odovzdať vedenie');
      postava().zapisDennik(ob, 'Prežil si atentát. Ťažko zranený si musel odovzdať vedenie stanice.');
    }
    const odhaleny = kocky.sanca(A.odhalenieSanca);
    if (odhaleny) {
      sprava.historia(stanica, 'moc', null, `Vrahom bol ${p.meno}!`);
      // Trest vyberá obeť – ak zomrela, nový vodca.
      const obet = vodca.startsWith('hrac:') ? vodca : novy;
      return { ok: true, hody: [h1, h2], sprava: `Atentát sa podaril, ale spoznali ťa. ${ulozTrest(p, 'atentat', obet)}` };
    }
    return { ok: true, hody: [h1, h2], sprava: `Atentát sa podaril a nikto nevie, že si to bol ty. Vedenie prevzal ${sprava.menoKto(novy)}.` };
  });
}

// ---------- Tresty ----------
function npcVolbaTrestu(npcKto, cin, stanica) {
  const V = M().tresty.npcVolba, k = sprava.konfig(stanica);
  const pref = k?.rada.find(r => ktoNpc(r.npc) === npcKto)?.preferencie || {};
  const forma = sprava.nacitajRiadok(stanica).forma;
  const prisny = (pref.disciplina || 0) >= 2 || ['autokracia', 'vojenska_rada'].includes(forma);
  const mierny = (pref.sloboda || 0) >= 2 || (pref.solidarita || 0) >= 2;
  return (prisny ? V.prisni : mierny ? V.mierni : V.ostatni)[cin];
}
const ktoNpc = sprava.ktoNpc;
// Uloží trest. NPC obeť rozhodne hneď, hráč má lehotu. Vráti text pre páchateľa.
function ulozTrest(p, cin, obet) {
  const T = M().tresty, t = cas.teraz();
  const id = Number(db.prepare('INSERT INTO moc_tresty (hrac_id, stanica, cin, obet, cas, lehota) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, p.stanica, cin, obet || 'rada', t, t + T.lehota * HODINA()).lastInsertRowid);
  if (!obet || obet.startsWith('npc:')) {
    const volba = obet ? npcVolbaTrestu(obet, cin, p.stanica) : 'vyhnanstvo';
    return vykonaj(id, volba);
  }
  postava().zapisDennik(Number(obet.slice(5)), `${p.meno} sa ťa pokúsil zvrhnúť (${cin}). Rozhodni o jeho treste v Správe stanice → Moc.`);
  return `O tvojom treste rozhodne ${sprava.menoKto(obet)} (do ${T.lehota} h).`;
}
function zvolTrest(p, id, volba) {
  const t = db.prepare("SELECT * FROM moc_tresty WHERE id = ? AND stav = 'caka'").get(Number(id));
  if (!t || t.obet !== ktoHrac(p.hrac_id)) return { chyba: 'O tomto treste nerozhoduješ.' };
  if (!M().tresty.moznosti[volba]) return { chyba: 'Neznámy trest.' };
  return db.transakcia(() => ({ ok: true, sprava: vykonaj(t.id, volba, ktoHrac(p.hrac_id)) }));
}
// Tresty, o ktorých hráč nerozhodol včas: vyhnanstvo.
function spracujTresty() {
  for (const t of db.prepare("SELECT * FROM moc_tresty WHERE stav = 'caka' AND lehota <= ?").all(cas.teraz())) db.transakcia(() => vykonaj(t.id, 'vyhnanstvo'));
  for (const v of db.prepare('SELECT hrac_id FROM moc_vazenie WHERE do <= ?').all(cas.teraz())) db.transakcia(() => prepusti(v.hrac_id));
}
function vykonaj(id, volba, kto) {
  const t = db.prepare('SELECT * FROM moc_tresty WHERE id = ?').get(id);
  if (!db.prepare("UPDATE moc_tresty SET stav = 'vykonany', volba = ? WHERE id = ? AND stav = 'caka'").run(volba, id).changes) return 'Trest už bol vykonaný.';
  const T = M().tresty.moznosti, p = postava().nacitaj(t.hrac_id), sudca = sprava.menoKto(kto || t.obet);
  if (!p) return 'Odsúdený už nežije.';
  const stratStanicu = () => {
    db.prepare('INSERT INTO moc_vyhnanstvo VALUES (?, ?, ?) ON CONFLICT (hrac_id, stanica) DO UPDATE SET do = excluded.do')
      .run(p.hrac_id, t.stanica, cas.teraz() + (volba === 'vazenie' ? T.vazenie.hodin : 0) * HODINA() + T.vyhnanstvo.hodin * HODINA());
    if (p.obcan === t.stanica) { sprava.opustiFunkcie(t.stanica, p); db.prepare('UPDATE postavy SET obcan = NULL WHERE hrac_id = ?').run(p.hrac_id); }
    db.prepare('DELETE FROM sprava_vplyv WHERE hrac_id = ? AND stanica = ?').run(p.hrac_id, t.stanica);
  };
  let text;
  if (volba === 'poprava') {
    const P2 = T.poprava, h = postava().hodNaSkill(p, P2.utekSkill, P2.utekDc, 'útek pred popravou');
    if (kocky.uspel(h.vysledok)) {
      volba = 'utek';
      stratStanicu();
      db.prepare('UPDATE postavy SET zivoty = 1, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + T.vyhnanstvo.zranenieHodin * HODINA(), p.hrac_id);
      vyzen(p.hrac_id, t.stanica);
      text = `${sudca} ťa odsúdil na smrť, ale ušiel si do tunelov (hod ${h.k20}+${h.bonus}). Na stanicu sa nesmieš vrátiť.`;
    } else {
      trvalaSmrt(p.hrac_id, `${p.meno} bol popravený na stanici ${data.stanicePodlaId[t.stanica].nazov} (rozhodol ${sudca}).`);
      text = `Popravili ťa. Postava ${p.meno} je natrvalo mŕtva.`;
    }
  } else if (volba === 'vazenie') {
    stratStanicu();
    db.prepare('INSERT OR REPLACE INTO moc_vazenie VALUES (?, ?, ?)').run(p.hrac_id, t.stanica, cas.teraz() + T.vazenie.hodin * HODINA());
    db.prepare('UPDATE postavy SET stanica = ? WHERE hrac_id = ?').run(t.stanica, p.hrac_id);
    text = `${sudca} ťa poslal do väzenia na ${T.vazenie.hodin} h. Potom ťa vyženú.`;
  } else {
    stratStanicu();
    db.prepare('UPDATE postavy SET zivoty = 1, zraneny_do = ? WHERE hrac_id = ?').run(cas.teraz() + T.vyhnanstvo.zranenieHodin * HODINA(), p.hrac_id);
    vyzen(p.hrac_id, t.stanica);
    text = `${sudca} ťa dal zbiť a vyhnať zo stanice na ${T.vyhnanstvo.hodin / 24} dni.`;
  }
  db.prepare('UPDATE moc_tresty SET vysledok = ?, volba = ? WHERE id = ?').run(text, volba, id);
  if (volba !== 'poprava') postava().zapisDennik(p.hrac_id, text);
  sprava.historia(t.stanica, 'trest', kto || t.obet, `Trest pre ${p.meno} (${t.cin}): ${T[volba]?.nazov || 'útek pred popravou'}.`);
  return text;
}
// Trvalá smrť postavy: zmažú sa jej dáta, účet zostáva (hráč si vytvorí novú postavu).
function trvalaSmrt(hracId, text) {
  const p = postava().nacitaj(hracId);
  for (const s of data.stanice) if (sprava.konfig(s.id) && db.prepare('SELECT 1 FROM sprava_rada WHERE stanica = ? AND kto = ?').get(s.id, ktoHrac(hracId))) sprava.opustiFunkcie(s.id, p);
  db.prepare("UPDATE rekruti SET stav = 'odisiel', hrac_id = NULL, koniec = ?, poznamka = 'pán zomrel' WHERE hrac_id = ? AND stav = 'najaty'").run(cas.teraz(), hracId);
  for (const sp of db.prepare('SELECT npc FROM npc_spolocnici WHERE hrac_id = ?').all(hracId))
    db.prepare('UPDATE npc_stav SET stanica = ? WHERE npc = ?').run(data.npcPodlaId[sp.npc].stanica, sp.npc);
  const tabulky = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name)
    .filter(t => !['hraci', 'relacie', 'rekruti'].includes(t) && db.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === 'hrac_id'));
  for (const t of tabulky) db.prepare(`DELETE FROM ${t} WHERE hrac_id = ?`).run(hracId);
  npc().historia('smrt', null, null, text);
}

// ---------- Prehľad pre záložku Moc ----------
function prehlad(p, stanica) {
  spracujTresty();
  sprava.aktualizuj(stanica);
  const ja = ktoHrac(p.hrac_id), vodca = sprava.vodcaStanice(stanica), tu = p.stanica === stanica;
  if (tu) tajomstvaAkoMaterial(p, stanica);
  const zaklad = tu ? overZaklad(p) : 'Cesty k moci sú možné len na stanici, kde práve si.';
  const sp = podporaHraca(p, stanica);
  const sanca = (b, dc) => kocky.sance(b, dc);
  const pr = tu ? silaPrevratu(p) : { ludia: [], sila: 0 };
  const obrana = obranaStanice(stanica);
  // Šanca prevratu: P(k20 + sila > k20 + obrana)
  let vyhry = 0; for (let a = 1; a <= 20; a++) for (let b = 1; b <= 20; b++) if (a + pr.sila > b + obrana) vyhry++;
  const atDc = dcAtentatu(stanica);
  const sPliz = sanca(postava().bonusHodu(p, 'zakradanie').spolu, atDc), sBoj = sanca(postava().bonusHodu(p, 'boj_zblizka').spolu, M().atentat.dcBoj);
  return {
    zaklad, vodca: sprava.menoKto(vodca), jaVodca: vodca === ja,
    podpora: sp, vyzvaTreba: Math.ceil(sp.z * M().vyzva.minPodiel), vRade: sprava.clenoviaRady(stanica).includes(ja) && p.obcan === stanica,
    lehoty: tu ? Object.fromEntries(['vyzva', 'skandal', 'vydieranie', 'prevrat', 'atentat'].map(t => [t, lehota(p, t)])) : {},
    ciele: sprava.clenoviaRady(stanica).filter(k => k !== ja).map(k => ({ kto: k, meno: sprava.menoKto(k), vodca: k === vodca })),
    skandal: { cena: M().skandal.cena, sanca: sanca(postava().bonusHodu(p, M().skandal.skill).spolu, M().skandal.dc).ciastocny },
    kompromaty: db.prepare("SELECT * FROM moc_kompromaty WHERE hrac_id = ? AND stanica = ? AND stav = 'ma'").all(p.hrac_id, stanica)
      .map(k => ({ id: k.id, ciel: sprava.menoKto(k.ciel), vodca: k.ciel === vodca, npc: k.ciel.startsWith('npc:'), sila: k.sila, text: k.text })),
    prevrat: { ludi: pr.ludia.length, minLudi: M().prevrat.minLudi, sila: pr.sila, obrana, sanca: Math.round(vyhry / 4) },
    atentat: { sanca: Math.round(sPliz.uspech * sBoj.uspech / 100), odhalenie: Math.round(M().atentat.odhalenieSanca * 100) },
    tresty: M().tresty.moznosti,
    mojeRozhodnutia: db.prepare("SELECT * FROM moc_tresty WHERE obet = ? AND stav = 'caka'").all(ja)
      .map(t => ({ id: t.id, kto: sprava.menoKto(ktoHrac(t.hrac_id)), cin: t.cin, lehota: t.lehota })),
    mojeTresty: db.prepare('SELECT * FROM moc_tresty WHERE hrac_id = ? ORDER BY id DESC LIMIT 5').all(p.hrac_id).map(t => ({ cin: t.cin, stav: t.stav, vysledok: t.vysledok })),
    vyhnanstva: db.prepare('SELECT * FROM moc_vyhnanstvo WHERE hrac_id = ? AND do > ?').all(p.hrac_id, cas.teraz()).map(v => ({ stanica: data.stanicePodlaId[v.stanica].nazov, do: v.do })),
  };
}

module.exports = { vyzva, patraj, zverejni, vydieraj, prevrat, atentat, zvolTrest, spracujTresty, obmedzenie, vyhnany, prehlad, trvalaSmrt, obranaStanice, silaPrevratu, vykonaj };
