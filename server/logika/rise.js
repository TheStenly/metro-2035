// Ríša: viac staníc pod jedným vodcom (zadanie „NPC, frakcie a politika“ §4, bod 3 roadmapy, časť B).
//
// Jednoducho:
//  - Ríša patrí HLAVNEJ stanici. Kto vedie hlavnú stanicu, vedie celú ríšu – vodca je vždy len jeden.
//    (Ak ho zvrhnú, ríšu prevezme nový vodca hlavnej stanice, aj NPC.)
//  - Ostatné stanice vedú SPRÁVCOVIA (ich vodca v správe stanice): NPC z rady alebo hráč.
//    Poctivý správca zlepší správu, nepoctivý kradne z odvodu, nelojálny pri nespokojnosti stanicu odtrhne.
//  - Stanicu získaš: dohodou (pripojenie), bez boja (zlá morálka → prijme ochranu), politicky (prevrat na stanici),
//    alebo silou (útok ohlásený vopred).
//  - Väčšia ríša = väčšie bremeno: nižšia dôvera všade, viac žiadostí (udalostí), výdavky na správu, odvody hnevajú ľudí.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const sprava = require('./sprava');

const RI = () => data.sprava.rise;
const HODINA = () => cas.minut(60);        // skutočná hodina: ohlásenie útoku, cooldowny
const DEN_SVETA = () => cas.svetMinut(24 * 60);   // herný deň: odvody, lojalita správcov
const obmedz = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const nazov = id => data.stanicePodlaId[id]?.nazov || id;
const postava = () => require('./postava');

// ---------- Základ ----------
const clenstvo = stanica => db.prepare('SELECT * FROM rise_stanice WHERE stanica = ?').get(stanica);
const hlavnaPre = stanica => (db.prepare('SELECT 1 FROM rise WHERE hlavna = ?').get(stanica) ? stanica : clenstvo(stanica)?.hlavna || null);
const staniceRise = hlavna => [hlavna, ...db.prepare('SELECT stanica FROM rise_stanice WHERE hlavna = ? ORDER BY od').all(hlavna).map(r => r.stanica)];
const pocetStanic = stanica => { const h = hlavnaPre(stanica); return h ? staniceRise(h).length : 1; };
// Hráč vedie ríšu, ak je vodcom svojej (hlavnej) stanice.
function mojaHlavna(p) {
  if (!p.obcan || sprava.vodcaStanice(p.obcan) !== sprava.ktoHrac(p.hrac_id)) return null;
  return clenstvo(p.obcan) ? null : p.obcan;   // správca členskej stanice ríšu nevedie
}
// Vodca ríše má na členských staniciach rovnaké práva ako ich vodca.
const vediemRisu = (p, stanica) => { const h = hlavnaPre(stanica); return !!h && h !== stanica && sprava.vodcaStanice(h) === sprava.ktoHrac(p.hrac_id) && p.obcan === h; };

function zalozAkTreba(hlavna) {
  db.prepare('INSERT OR IGNORE INTO rise (hlavna, nazov, zalozena) VALUES (?, ?, ?)').run(hlavna, `Zväz okolo stanice ${nazov(hlavna)}`, cas.teraz());
}
// NPC správca: poctivosť a lojalita podľa povahy a postoja k vedeniu.
function vlastnostiSpravcu(kto) {
  const S = RI().spravca;
  if (!kto?.startsWith('npc:')) return { poctivost: S.poctivostZaklad, lojalita: S.lojalitaZaklad };
  const n = data.npcPodlaId[kto.slice(4)], text = (n.osobnost || []).join(' ').toLowerCase();
  let poct = S.poctivostZaklad;
  for (const w of S.slovaPoctivy) if (text.includes(w)) poct += S.zaSlovo;
  for (const w of S.slovaNepoctivy) if (text.includes(w)) poct -= S.zaSlovo;
  return { poctivost: obmedz(poct, 5, 95), lojalita: obmedz(S.lojalitaZaklad + (n.politika.vedenie || 0) * S.lojalitaZaVedenie, 5, 95) };
}
// Pripojí stanicu k ríši. Správca = súčasný vodca stanice (ak nevedie inú ríšu).
function pripoj(hlavna, stanica, sposob, t = cas.teraz()) {
  if (stanica === hlavna || hlavnaPre(stanica)) return false;
  // Stanica, ktorá sama vedie ríšu, sa pripojí aj so svojimi členmi? Nie – najprv musí ríšu rozpustiť.
  if (db.prepare('SELECT 1 FROM rise_stanice WHERE hlavna = ?').get(stanica)) return false;
  zalozAkTreba(hlavna);
  db.prepare('DELETE FROM rise WHERE hlavna = ?').run(stanica);
  const v = vlastnostiSpravcu(sprava.vodcaStanice(stanica));
  db.prepare('INSERT INTO rise_stanice (stanica, hlavna, sposob, od, odvod, lojalita, poctivost, den) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(stanica, hlavna, sposob, t, RI().odvod.predvolene, v.lojalita, v.poctivost, Math.floor(t / DEN_SVETA()));
  for (const s of [hlavna, stanica]) sprava.historia(s, 'rise', null, `${nazov(stanica)} je súčasťou ríše stanice ${nazov(hlavna)} (${{ pripojenie: 'dohodou', prevzatie: 'bez boja', obsadenie: 'obsadená silou', politika: 'politicky', osidlenie: 'osídlená' }[sposob]}). Správca: ${sprava.menoKto(sprava.vodcaStanice(stanica))}.`, t);
  prevezmiZakony(hlavna, stanica, t);
  return true;
}
// Nová stanica ríše automaticky preberie zákony a ústavu hlavnej stanice (hlavná stanica nad ňou má úplnú kontrolu).
// Rozbehnuté hlasovania na nej sa zrušia – o zákonoch rozhoduje hlavná stanica.
function prevezmiZakony(hlavna, stanica, t = cas.teraz()) {
  sprava.aktualizuj(stanica);
  for (const [oblast, zakon] of Object.entries(sprava.zakonyStanice(hlavna)))
    db.prepare('INSERT INTO sprava_zakony VALUES (?, ?, ?, ?) ON CONFLICT (stanica, oblast) DO UPDATE SET zakon = excluded.zakon, od = excluded.od').run(stanica, oblast, zakon, t);
  const forma = sprava.nacitajRiadok(hlavna).forma;
  db.prepare('UPDATE sprava_stanice SET forma = ? WHERE stanica = ?').run(forma, stanica);
  db.prepare("UPDATE sprava_navrhy SET stav = 'neplatny', vysledok = ? WHERE stanica = ? AND stav = 'hlasuje'").run(JSON.stringify({ dovod: 'stanica prešla pod hlavnú stanicu ríše' }), stanica);
  sprava.historia(stanica, 'zakon', null, `Stanica prevzala zákony a ústavu hlavnej stanice ${nazov(hlavna)}.`, t);
}
// Zmena zákona alebo ústavy v hlavnej stanici platí aj na všetkých staniciach ríše.
function rozsirZakon(hlavna, oblast, zakon, forma, t = cas.teraz()) {
  if (hlavnaPre(hlavna) !== hlavna) return;
  for (const s of staniceRise(hlavna).slice(1)) {
    if (oblast) db.prepare('UPDATE sprava_zakony SET zakon = ?, od = ? WHERE stanica = ? AND oblast = ?').run(zakon, t, s, oblast);
    if (forma) db.prepare('UPDATE sprava_stanice SET forma = ? WHERE stanica = ?').run(forma, s);
    sprava.historia(s, 'zakon', null, `Hlavná stanica ${nazov(hlavna)} zmenila ${forma ? 'ústavu' : 'zákon'} – platí aj tu.`, t);
  }
}
// Vodca ríše presúva náboje medzi pokladnicami svojich staníc (úplná kontrola).
function presunPokladnice(p, z, kam, n) {
  const o = overVodcu(p); if (o.chyba) return o;
  n = Math.floor(Number(n));
  const moje = staniceRise(o.h);
  if (!moje.includes(z) || !moje.includes(kam) || z === kam) return { chyba: 'Presúvať môžeš len medzi stanicami svojej ríše.' };
  if (!(n > 0)) return { chyba: 'Zadaj počet nábojov.' };
  return db.transakcia(() => {
    sprava.aktualizuj(z); sprava.aktualizuj(kam);
    if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ? WHERE stanica = ? AND rozpocet >= ?').run(n, z, n).changes) return { chyba: `Pokladnica stanice ${nazov(z)} toľko nemá.` };
    db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet + ? WHERE stanica = ?').run(n, kam);
    for (const s of [z, kam]) sprava.historia(s, 'rise', sprava.ktoHrac(p.hrac_id), `${p.meno} presunul ${n} 💰 z ${nazov(z)} na ${nazov(kam)}.`);
    return { ok: true, sprava: `Presunuté ${n} 💰.` };
  });
}
function odtrhni(stanica, dovod, t = cas.teraz()) {
  const c = clenstvo(stanica);
  if (!c) return;
  db.prepare('DELETE FROM rise_stanice WHERE stanica = ?').run(stanica);
  if (!db.prepare('SELECT 1 FROM rise_stanice WHERE hlavna = ?').get(c.hlavna)) db.prepare('DELETE FROM rise WHERE hlavna = ?').run(c.hlavna);
  for (const s of [c.hlavna, stanica]) sprava.historia(s, 'rise', null, `${nazov(stanica)} sa odtrhla od ríše stanice ${nazov(c.hlavna)}: ${dovod}.`, t);
  sprava.zmenVztah(c.hlavna, stanica, -30);
  const v = sprava.vodcaStanice(c.hlavna);
  if (v?.startsWith('hrac:')) postava().zapisDennik(Number(v.slice(5)), `${nazov(stanica)} sa odtrhla od tvojej ríše: ${dovod}.`);
}

// ---------- Účinky na stanice ríše (volá správa stanice) ----------
// Cieľ hodnôt: bremeno veľkosti (dôvera), odvod (životná úroveň), dobrý správca (dôvera).
function hodnotyRise(stanica) {
  const h = {}, n = pocetStanic(stanica);
  if (n > 1) h.dovera = RI().velkost.dovera * (n - 1);
  const c = clenstvo(stanica);
  if (c) {
    h.zivotnaUroven = Math.round(c.odvod * RI().odvod.zivotnaUrovenZaBod);
    if (c.poctivost >= RI().spravca.dobryOd) h.dovera = (h.dovera || 0) + RI().spravca.dobryDovera;
  }
  return h;
}
function efektyRise(stanica) {
  const e = {}, n = pocetStanic(stanica), c = clenstvo(stanica);
  if (c && c.poctivost >= RI().spravca.dobryOd) e.produkcia = RI().spravca.dobryProdukcia;
  if (!c && n > 1) e.vydavky = RI().velkost.spravaZaStanicu * (n - 1) / (sprava.nacitajRiadok(stanica).obyvatelia / 100);   // správa ríše platí hlavná stanica
  return e;
}
const nasobokUdalosti = stanica => 1 + RI().velkost.udalosti * (pocetStanic(stanica) - 1);

// Raz za deň pre členskú stanicu: odvod, krádež správcu, lojalita, prípadné odtrhnutie. st = načítaný stav stanice v pamäti.
function denne(st, t) {
  const c = clenstvo(st.stanica);
  if (!c) return;
  const den = Math.floor(t / DEN_SVETA());
  if (den <= c.den) return;
  const S = RI().spravca, L = S.lojalita;
  const odvod = Math.floor(st.rozpocet * c.odvod / 100);
  const kradez = c.poctivost < S.zlyPod ? Math.floor(odvod * (S.zlyPod - c.poctivost) * S.kradezZaBod * 2) : 0;
  st.rozpocet -= odvod;
  sprava.pripisNaboje(c.hlavna, odvod - kradez);
  let loj = c.lojalita;
  if (c.odvod > L.vysokyOdvodNad) loj += L.vysokyOdvod;
  if (st.hodnoty.spokojnost < L.nespokojnaPod) loj += L.nespokojna;
  if (st.hodnoty.spokojnost > L.spokojnaNad) loj += L.spokojna;
  loj = obmedz(loj);
  db.prepare('UPDATE rise_stanice SET den = ?, lojalita = ?, ukradnute = ukradnute + ? WHERE stanica = ?').run(den, loj, kradez, st.stanica);
  // Nelojálny správca na nespokojnej stanici ju odtrhne.
  if (loj < S.odtrhnutiePod && st.hodnoty.spokojnost < S.odtrhnutieSpokojnostPod && sprava.vodcaStanice(st.stanica)?.startsWith('npc:'))
    odtrhni(st.stanica, `správca ${sprava.menoKto(sprava.vodcaStanice(st.stanica))} vyhlásil nezávislosť`, t);
}

// ---------- Akcie vodcu ríše ----------
function overVodcu(p) {
  const h = mojaHlavna(p);
  if (!h) return { chyba: 'Ríšu vedie len vodca svojej stanice (nie správca členskej stanice).' };
  return { h };
}
function ochota(hlavna, ciel) {
  const P = RI().pripojenie, st = sprava.aktualizuj(ciel) || sprava.nacitajRiadok(ciel);
  const obyvRise = staniceRise(hlavna).reduce((a, s) => a + sprava.nacitajRiadok(s).obyvatelia, 0);
  const aliancia = sprava.dohodyMedzi(hlavna, ciel).some(d => d.typ === 'aliancia') ? P.aliancia : 0;
  return Math.round(sprava.vztah(hlavna, ciel) + (50 - st.hodnoty.spokojnost) / 2 + (obyvRise - st.obyvatelia) / 50 + aliancia);
}
// NPC stanica posúdi ponuku pripojenia (od hráča aj od frakcie): prijme, ak je ochota dosť vysoká.
function pripojenieNpc(h, ciel, ktoNavrhol = null) {
  const och = ochota(h, ciel), v = sprava.vodcaStanice(ciel);
  if (och < RI().pripojenie.prah) {
    sprava.historia(ciel, 'rise', ktoNavrhol, `${sprava.menoKto(v)} odmietol pripojenie k ríši stanice ${nazov(h)}.`);
    return { ok: false, ochota: och };
  }
  pripoj(h, ciel, 'pripojenie');
  sprava.zmenVztah(h, ciel, RI().pripojenie.vztah);
  return { ok: true, ochota: och };
}
// Po dobrom: ponuka pripojenia. NPC stanica odpovie hneď, hráčova stanica rozhodne jej vodca.
function ponukniPripojenie(p, ciel) {
  const o = overVodcu(p); if (o.chyba) return o;
  if (!sprava.konfig(ciel) || ciel === o.h) return { chyba: 'Neznáma stanica.' };
  if (hlavnaPre(ciel)) return { chyba: 'Táto stanica už patrí do ríše.' };
  return db.transakcia(() => {
    const v = sprava.vodcaStanice(ciel);
    if (v.startsWith('npc:')) {
      const r = pripojenieNpc(o.h, ciel, sprava.ktoHrac(p.hrac_id));
      return r.ok ? { ok: true, sprava: `${nazov(ciel)} sa pripojila k tvojej ríši. Správcom zostáva ${sprava.menoKto(v)}.` }
        : { ok: true, sprava: `${sprava.menoKto(v)} odmietol (ochota ${r.ochota}, treba ${RI().pripojenie.prah}). Zlepši vzťahy, uzavri alianciu alebo počkaj, kým bude stanica v núdzi.` };
    }
    db.prepare("INSERT INTO sprava_dohody (od, pre, typ, stav, cas, navrhol) VALUES (?, ?, 'pripojenie', 'ponuka', ?, ?)").run(o.h, ciel, cas.teraz(), sprava.ktoHrac(p.hrac_id));
    postava().zapisDennik(Number(v.slice(5)), `${p.meno} ponúka tvojej stanici pripojenie k ríši. Ty by si zostal správcom.`);
    return { ok: true, sprava: 'Ponuka je odoslaná vodcovi stanice.' };
  });
}
function odpovedzNaPripojenie(p, id, prijat) {
  const x = db.prepare("SELECT * FROM sprava_dohody WHERE id = ? AND typ = 'pripojenie' AND stav = 'ponuka'").get(Number(id));
  if (!x) return { chyba: 'Taká ponuka nie je.' };
  if (sprava.vodcaStanice(x.pre) !== sprava.ktoHrac(p.hrac_id)) return { chyba: 'O pripojení rozhoduje vodca stanice.' };
  return db.transakcia(() => {
    db.prepare("UPDATE sprava_dohody SET stav = ? WHERE id = ? AND stav = 'ponuka'").run(prijat ? 'plati' : 'odmietnuta', x.id);
    if (prijat && !pripoj(x.od, x.pre, 'pripojenie')) return { chyba: 'Pripojenie teraz nie je možné.' };
    if (prijat) db.prepare("UPDATE sprava_dohody SET stav = 'zrusena' WHERE id = ?").run(x.id);   // nie je to trvalá dohoda, len záznam
    return { ok: true, sprava: prijat ? `Tvoja stanica je súčasťou ríše stanice ${nazov(x.od)}. Si jej správca.` : 'Odmietol si.' };
  });
}
// Bez boja: stanica v zlej morálke prijme ochranu.
function mozePrevziat(hlavna, ciel) {
  const P = RI().prevzatie, st = sprava.aktualizuj(ciel) || sprava.nacitajRiadok(ciel), v = sprava.vodcaStanice(ciel);
  const zla = v.startsWith('npc:') ? st.hodnoty.spokojnost < P.spokojnostPod || st.hodnoty.dovera < P.doveraPod : st.hodnoty.dovera < P.hracDoveraPod;
  const silnejsi = sprava.nacitajRiadok(hlavna).hodnoty.bezpecnost >= st.hodnoty.bezpecnost;
  return { mozne: zla && silnejsi, zla, silnejsi };
}
function prevezmi(p, ciel) {
  const o = overVodcu(p); if (o.chyba) return o;
  if (!sprava.konfig(ciel) || ciel === o.h || hlavnaPre(ciel)) return { chyba: 'Túto stanicu nemôžeš prevziať.' };
  const m = mozePrevziat(o.h, ciel);
  if (!m.mozne) return { chyba: !m.zla ? 'Stanica nie je v takej núdzi, aby sa vzdala bez boja.' : 'Tvoja stanica nie je dosť bezpečná, aby ponúkla ochranu.' };
  return db.transakcia(() => {
    const v = sprava.vodcaStanice(ciel);
    if (v.startsWith('hrac:')) {   // ľudia zosadia hráča a prijmú ochranu
      sprava.zosadVodcu(ciel, cas.teraz(), 'stratil dôveru ľudí, ktorí prijali ochranu inej ríše');
      postava().zapisDennik(Number(v.slice(5)), `Ľudia ťa zosadili a stanica prijala ochranu ríše stanice ${nazov(o.h)}.`);
    }
    pripoj(o.h, ciel, 'prevzatie');
    const st = sprava.nacitajRiadok(ciel); st.hodnoty.dovera = obmedz(st.hodnoty.dovera + 10); sprava.uloz(st);   // nádej
    return { ok: true, sprava: `${nazov(ciel)} prijala tvoju ochranu bez boja.` };
  });
}

// Silou: ohlásenie útoku, príprava obrany, vyhodnotenie po lehote.
function silaRise(hlavna) {
  const straz = db.prepare("SELECT COUNT(*) n FROM rekruti WHERE stav = 'najaty' AND praca = 'straz' AND stanica = ?").get(hlavna).n;
  return Math.round(staniceRise(hlavna).reduce((a, s) => { const st = sprava.nacitajRiadok(s); return a + st.obyvatelia * st.hodnoty.militarizacia / 1000; }, 0) + straz * 2);
}
function obranaCiela(ciel, priprava = 0) {
  const st = sprava.nacitajRiadok(ciel);
  const op = db.prepare("SELECT uroven FROM sprava_stavby WHERE stanica = ? AND stavba = 'opevnenie'").get(ciel)?.uroven || 0;
  const spojenci = sprava.dohodyStanice(ciel).filter(d => d.typ === 'aliancia').reduce((a, d) => a + sprava.nacitajRiadok(d.od === ciel ? d.pre : d.od).hodnoty.militarizacia / 10, 0);
  return Math.round(st.obyvatelia * st.hodnoty.militarizacia / 1000 + st.hodnoty.bezpecnost / 4 + op * 4 + spojenci + priprava);
}
const sancaUtoku = (sila, obrana) => { let v = 0; for (let a = 1; a <= 20; a++) for (let b = 1; b <= 20; b++) if (a + sila > b + obrana) v++; return Math.round(v / 4); };
function ohlasUtok(p, ciel) {
  const o = overVodcu(p); if (o.chyba) return o;
  const U = RI().utok;
  if (!sprava.konfig(ciel) || ciel === o.h) return { chyba: 'Neznáma stanica.' };
  if (staniceRise(o.h).includes(ciel)) return { chyba: 'Táto stanica už je tvoja.' };
  const dohody = sprava.dohodyMedzi(o.h, ciel);
  if (dohody.some(d => ['neutocenie', 'aliancia'].includes(d.typ))) return { chyba: 'S touto stanicou máš pakt o neútočení alebo alianciu. Najprv ich musíš zrušiť.' };
  if (db.prepare("SELECT 1 FROM rise_utoky WHERE utocnik = ? AND ciel = ? AND (stav = 'ohlaseny' OR cas > ?)").get(o.h, ciel, cas.teraz() - U.cooldownHodin * HODINA())) return { chyba: `Na túto stanicu už útočíš alebo si útočil nedávno (${U.cooldownHodin} h).` };
  return db.transakcia(() => (ohlasUtokZa(o.h, ciel, sprava.ktoHrac(p.hrac_id)) ? { ok: true, sprava: `Útok je ohlásený. Začne o ${U.ohlasenieHodin} h.` } : { chyba: `Útok stojí pokladnicu ${U.cena} 💰 (munícia, zásoby).` }));
}
// Ohlásenie útoku za ríšu (hráč aj frakcia): zaplatí pokladnica, cieľ dostane lehotu na obranu.
function ohlasUtokZa(h, ciel, kto = null) {
  const U = RI().utok;
  if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ? WHERE stanica = ? AND rozpocet >= ?').run(U.cena, h, U.cena).changes) return false;
  const t = cas.teraz();
  db.prepare('INSERT INTO rise_utoky (utocnik, ciel, cas, kedy) VALUES (?, ?, ?, ?)').run(h, ciel, t, t + U.ohlasenieHodin * HODINA());
  for (const s of [h, ciel]) sprava.historia(s, 'vojna', kto, `${nazov(h)} ohlásila útok na stanicu ${nazov(ciel)} o ${U.ohlasenieHodin} h.`);
  const v = sprava.vodcaStanice(ciel);
  if (v.startsWith('hrac:')) postava().zapisDennik(Number(v.slice(5)), `${nazov(h)} ohlásila útok na tvoju stanicu o ${U.ohlasenieHodin} h! Priprav obranu v Správe → Ríša.`);
  return true;
}
function pripravObranu(p, utokId) {
  const u = db.prepare("SELECT * FROM rise_utoky WHERE id = ? AND stav = 'ohlaseny'").get(Number(utokId));
  if (!u) return { chyba: 'Taký útok nehrozí.' };
  if (!sprava.smie(p, u.ciel, 'stavba') && !vediemRisu(p, u.ciel)) return { chyba: 'Obranu pripravuje vedenie stanice.' };
  if (u.priprava) return { chyba: 'Obrana je už pripravená.' };
  const U = RI().utok;
  return db.transakcia(() => {
    if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ? WHERE stanica = ? AND rozpocet >= ?').run(U.pripravaCena, u.ciel, U.pripravaCena).changes) return { chyba: `Príprava obrany stojí ${U.pripravaCena} 💰 z pokladnice.` };
    db.prepare('UPDATE rise_utoky SET priprava = ? WHERE id = ?').run(U.pripravaBonus, u.id);
    sprava.historia(u.ciel, 'vojna', sprava.ktoHrac(p.hrac_id), `${p.meno} pripravil obranu: barikády, hliadky, munícia.`);
    return { ok: true, sprava: `Obrana posilnená (+${U.pripravaBonus}).` };
  });
}
function spracujUtoky() {
  const U = RI().utok;
  for (const u of db.prepare("SELECT * FROM rise_utoky WHERE stav = 'ohlaseny' AND kedy <= ?").all(cas.teraz())) db.transakcia(() => {
    // Útočník mohol medzitým prísť o ríšu – útok sa zruší.
    if (hlavnaPre(u.utocnik) && hlavnaPre(u.utocnik) !== u.utocnik) { db.prepare("UPDATE rise_utoky SET stav = 'zruseny' WHERE id = ?").run(u.id); return; }
    sprava.aktualizuj(u.ciel);
    const sila = silaRise(u.utocnik), obrana = obranaCiela(u.ciel, u.priprava), ka = kocky.k20(), ko = kocky.k20();
    const vyhra = ka + sila > ko + obrana;
    if (!db.prepare('UPDATE rise_utoky SET stav = ?, vysledok = ? WHERE id = ? AND stav = ?').run(vyhra ? 'vyhra' : 'prehra', JSON.stringify({ ka, sila, ko, obrana }), u.id, 'ohlaseny').changes) return;
    const strata = (s, podiel) => { const st = sprava.nacitajRiadok(s); st.obyvatelia = Math.round(st.obyvatelia * (1 + podiel)); sprava.uloz(st); };
    if (vyhra) {
      const V = U.vyhra, st = sprava.nacitajRiadok(u.ciel);
      st.hodnoty.spokojnost = obmedz(st.hodnoty.spokojnost + V.spokojnost); st.hodnoty.dovera = obmedz(st.hodnoty.dovera + V.dovera); sprava.uloz(st);
      strata(u.ciel, V.obyvatelia);
      // Bývalá ríša cieľa sa rozpadne (cieľ odíde z ríše) a cieľ sa pripojí.
      const stara = hlavnaPre(u.ciel);
      if (stara === u.ciel) for (const s of staniceRise(u.ciel).slice(1)) odtrhni(s, 'jej hlavná stanica padla');
      else if (stara) odtrhni(u.ciel, 'stanicu obsadil nepriateľ');
      const v = sprava.vodcaStanice(u.ciel);
      if (v.startsWith('hrac:')) { sprava.zosadVodcu(u.ciel, cas.teraz(), 'padol pri obsadení stanice'); postava().zapisDennik(Number(v.slice(5)), `Tvoju stanicu obsadila ríša stanice ${nazov(u.utocnik)}.`); }
      pripoj(u.utocnik, u.ciel, 'obsadenie');
      sprava.zmenVztah(u.utocnik, u.ciel, V.vztahCiel);
      for (const s of data.stanice) if (![u.utocnik, u.ciel].includes(s.id) && sprava.konfig(s.id)) sprava.zmenVztah(u.utocnik, s.id, V.vztahOstatni);
      for (const s of [u.utocnik, u.ciel]) sprava.historia(s, 'vojna', null, `${nazov(u.ciel)} padla (${ka}+${sila} proti ${ko}+${obrana}). Je súčasťou ríše stanice ${nazov(u.utocnik)}.`);
    } else {
      strata(u.utocnik, U.prehra.obyvatelia);
      sprava.zmenVztah(u.utocnik, u.ciel, U.prehra.vztahCiel);
      for (const s of [u.utocnik, u.ciel]) sprava.historia(s, 'vojna', null, `Útok stanice ${nazov(u.utocnik)} na ${nazov(u.ciel)} bol odrazený (${ka}+${sila} proti ${ko}+${obrana}).`);
    }
  });
}

// ---------- Správa ríše ----------
function menujSpravcu(p, stanica, kto) {
  const o = overVodcu(p); if (o.chyba) return o;
  if (clenstvo(stanica)?.hlavna !== o.h) return { chyba: 'Táto stanica nepatrí do tvojej ríše.' };
  const mozni = kandidatiSpravcu(stanica);
  if (!mozni.some(k => k.kto === kto)) return { chyba: 'Správcom môže byť NPC z rady tej stanice alebo hráč, ktorý je jej občanom.' };
  return db.transakcia(() => {
    if (kto.startsWith('hrac:') && !db.prepare('SELECT 1 FROM sprava_rada WHERE stanica = ? AND kto = ?').get(stanica, kto)) db.prepare('INSERT INTO sprava_rada VALUES (?, ?, ?)').run(stanica, kto, cas.teraz());
    sprava.nastavVodcu(stanica, kto);
    const v = vlastnostiSpravcu(kto);
    db.prepare('UPDATE rise_stanice SET poctivost = ?, lojalita = ?, ukradnute = 0, odhalene = 0 WHERE stanica = ?').run(v.poctivost, v.lojalita, stanica);
    sprava.historia(stanica, 'rise', sprava.ktoHrac(p.hrac_id), `${p.meno} vymenoval za správcu stanice: ${sprava.menoKto(kto)}.`);
    if (kto.startsWith('hrac:')) postava().zapisDennik(Number(kto.slice(5)), `${p.meno} ťa vymenoval za správcu stanice ${nazov(stanica)}.`);
    return { ok: true, sprava: `${sprava.menoKto(kto)} je správca stanice ${nazov(stanica)}.` };
  });
}
const kandidatiSpravcu = stanica => [
  ...sprava.clenoviaRady(stanica).filter(k => k.startsWith('npc:')),
  ...db.prepare('SELECT hrac_id FROM postavy WHERE obcan = ?').all(stanica).map(r => sprava.ktoHrac(r.hrac_id)),
].map(k => ({ kto: k, meno: sprava.menoKto(k) }));
function nastavOdvod(p, stanica, odvod) {
  const o = overVodcu(p); if (o.chyba) return o;
  if (clenstvo(stanica)?.hlavna !== o.h) return { chyba: 'Táto stanica nepatrí do tvojej ríše.' };
  odvod = Math.round(Number(odvod));
  if (!(odvod >= 0 && odvod <= RI().odvod.max)) return { chyba: `Odvod môže byť 0 – ${RI().odvod.max} %.` };
  db.prepare('UPDATE rise_stanice SET odvod = ? WHERE stanica = ?').run(odvod, stanica);
  sprava.historia(stanica, 'rise', sprava.ktoHrac(p.hrac_id), `Odvod do hlavnej stanice: ${odvod} % pokladnice denne.`);
  return { ok: true, sprava: `Odvod nastavený na ${odvod} %.` };
}
// Kontrola účtov: odhalí, koľko správca ukradol, a jeho poctivosť.
function kontrola(p, stanica) {
  const o = overVodcu(p); if (o.chyba) return o;
  const c = clenstvo(stanica);
  if (c?.hlavna !== o.h) return { chyba: 'Táto stanica nepatrí do tvojej ríše.' };
  const cena = RI().spravca.kontrolaCena;
  return db.transakcia(() => {
    if (!db.prepare('UPDATE sprava_stanice SET rozpocet = rozpocet - ? WHERE stanica = ? AND rozpocet >= ?').run(cena, o.h, cena).changes) return { chyba: `Kontrola stojí ${cena} 💰 z pokladnice hlavnej stanice.` };
    db.prepare('UPDATE rise_stanice SET odhalene = 1 WHERE stanica = ?').run(stanica);
    const sp = sprava.menoKto(sprava.vodcaStanice(stanica));
    return { ok: true, sprava: c.ukradnute ? `Kontrola odhalila: ${sp} si nechal ${c.ukradnute} 💰 z odvodov. Poctivosť ${c.poctivost}.` : `Účty sedia. ${sp} je poctivý (${c.poctivost}).` };
  });
}
function prepust(p, stanica) {
  const o = overVodcu(p); if (o.chyba) return o;
  if (clenstvo(stanica)?.hlavna !== o.h) return { chyba: 'Táto stanica nepatrí do tvojej ríše.' };
  return db.transakcia(() => { odtrhni(stanica, 'vodca ríše ju prepustil'); sprava.zmenVztah(o.h, stanica, 40); return { ok: true, sprava: `${nazov(stanica)} je opäť nezávislá.` }; });
}
// Hráč správca sa môže odtrhnúť (zrada).
function odtrhniSa(p) {
  const s = p.obcan, c = s && clenstvo(s);
  if (!c || sprava.vodcaStanice(s) !== sprava.ktoHrac(p.hrac_id)) return { chyba: 'Nie si správca stanice v ríši.' };
  return db.transakcia(() => { odtrhni(s, `správca ${p.meno} vyhlásil nezávislosť`); return { ok: true, sprava: 'Tvoja stanica je nezávislá. Ríša to nezabudne.' }; });
}

// ---------- Prehľad ----------
function prehlad(p, stanica) {
  spracujUtoky();
  const h = hlavnaPre(stanica), moja = mojaHlavna(p);
  const clen = clenstvo(stanica);
  const out = {
    rise: h ? { hlavna: nazov(h), hlavnaId: h, vodca: sprava.menoKto(sprava.vodcaStanice(h)), stanice: staniceRise(h).map(nazov), som: h === moja } : null,
    spravca: clen && sprava.vodcaStanice(stanica) === sprava.ktoHrac(p.hrac_id) ? { odvod: clen.odvod } : null,
    vediem: null,
    hrozby: db.prepare("SELECT * FROM rise_utoky WHERE ciel = ? AND stav = 'ohlaseny'").all(stanica).map(u => ({ id: u.id, od: nazov(u.utocnik), kedy: u.kedy, priprava: u.priprava,
      sanca: sancaUtoku(silaRise(u.utocnik), obranaCiela(stanica, u.priprava)) })),
    ponuky: db.prepare("SELECT * FROM sprava_dohody WHERE typ = 'pripojenie' AND stav = 'ponuka' AND pre = ?").all(stanica).map(d => ({ id: d.id, od: nazov(d.od) })),
    pravidla: { odvodMax: RI().odvod.max, kontrolaCena: RI().spravca.kontrolaCena, utokCena: RI().utok.cena, ohlasenie: RI().utok.ohlasenieHodin, pripravaCena: RI().utok.pripravaCena, bremenoDovera: RI().velkost.dovera, bremenoUdalosti: Math.round(RI().velkost.udalosti * 100), spravaZaStanicu: RI().velkost.spravaZaStanicu },
  };
  if (moja) {
    const sila = silaRise(moja);
    out.vediem = {
      hlavna: nazov(moja), hlavnaId: moja, sila, pocet: staniceRise(moja).length,
      clenovia: db.prepare('SELECT * FROM rise_stanice WHERE hlavna = ? ORDER BY od').all(moja).map(c => ({
        id: c.stanica, nazov: nazov(c.stanica), sposob: c.sposob, odvod: c.odvod, lojalita: Math.round(c.lojalita),
        spravca: sprava.menoKto(sprava.vodcaStanice(c.stanica)), spravcaKto: sprava.vodcaStanice(c.stanica),
        poctivost: c.odhalene ? c.poctivost : null, ukradnute: c.odhalene ? c.ukradnute : null,
        spokojnost: Math.round(sprava.nacitajRiadok(c.stanica).hodnoty.spokojnost), kandidati: kandidatiSpravcu(c.stanica) })),
      ciele: data.stanice.filter(s => sprava.konfig(s.id) && !staniceRise(moja).includes(s.id)).map(s => {
        const dohody = sprava.dohodyMedzi(moja, s.id), chraneny = dohody.some(d => ['neutocenie', 'aliancia'].includes(d.typ));
        const ob = obranaCiela(s.id), m = mozePrevziat(moja, s.id), clenInde = hlavnaPre(s.id);
        return { id: s.id, nazov: s.nazov, vodca: sprava.menoKto(sprava.vodcaStanice(s.id)), vztah: sprava.vztah(moja, s.id), vRisi: clenInde ? nazov(clenInde) : null,
          ochota: clenInde ? null : ochota(moja, s.id), prah: RI().pripojenie.prah, prevzatie: !clenInde && m.mozne, chraneny,
          obrana: ob, sanca: sancaUtoku(sila, ob), utok: db.prepare("SELECT kedy FROM rise_utoky WHERE utocnik = ? AND ciel = ? AND stav = 'ohlaseny'").get(moja, s.id)?.kedy || null };
      }),
      utoky: db.prepare('SELECT * FROM rise_utoky WHERE utocnik = ? ORDER BY id DESC LIMIT 5').all(moja).map(u => ({ ciel: nazov(u.ciel), stav: u.stav, kedy: u.kedy, vysledok: u.vysledok ? JSON.parse(u.vysledok) : null })),
    };
  }
  return out;
}

module.exports = { pripojenieNpc, ohlasUtokZa, ochota, mozePrevziat, staniceRise, silaRise, obranaCiela, prevezmiZakony, rozsirZakon, presunPokladnice, hlavnaPre, staniceRise, clenstvo, vediemRisu, hodnotyRise, efektyRise, nasobokUdalosti, denne, pripoj, odtrhni, ponukniPripojenie, odpovedzNaPripojenie,
  prevezmi, mozePrevziat, ohlasUtok, pripravObranu, spracujUtoky, menujSpravcu, nastavOdvod, kontrola, prepust, odtrhniSa, prehlad, silaRise, obranaCiela, ochota, mojaHlavna, vlastnostiSpravcu };
