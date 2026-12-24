// Obchod, ošetrovňa a opravy na stanici (GAME_DESIGN §13, looting §6). Platí sa armádnymi nábojmi.
// Cena = základ × kvalita × prirážka × dopyt stanice a frakcie × trh × bonusy povolania.
// Výkup = základ × kvalita × výkupná cena × stav predmetu × dopyt × trh.
// Trh: čo hráči obchodníkovi masovo predávajú, za to platí menej; čo vykupujú, to zdražie. Časom sa vráti k normálu.
// Zberateľ (len na niektorých staniciach) vykupuje zberateľské predmety za zberateľskú hodnotu.

const db = require('../db');
const data = require('../data');
const inventar = require('./inventar');
const postava = require('./postava');

const loot = require('./loot');
const sprava = require('./sprava');   // zákony, dohody a dane stanice
const cas = require('./cas');

const stanica = p => data.stanicePodlaId[p.stanica];
// Postava, ktorá na stanici poskytuje službu (obchod / lekar / zberatel). Ak zomrela alebo zmizla, vráti jej meno –
// službu potom vedie náhradník s horšími cenami (NPC §13: smrť má následky). Zberateľ náhradu nemá.
function chybajuci(stanicaId, sluzba) {
  const n = data.npc.find(x => x.stanica === stanicaId && x.sluzba === sluzba);
  if (!n) return null;
  return require('./npc').zije(n.id) ? null : n.meno;
}
const NAHR = () => data.npcPravidla.nahradnik;
const nastupca = (stanica, sluzba) => require('./obyvatelia').nastupca(stanica, sluzba);
const nasobokObchodu = (p, k) => !stanica(p).obchodnik ? 1 : (chybajuci(p.stanica, 'obchod') ? NAHR().obchod[k] : 1);
const zaokruhli = n => Math.max(1, Math.round(n));

// ---------- Otváracie hodiny (denný cyklus NPC) ----------
// Mimo hodín obchodníka alebo lekára môžeš zaklopať: zaplatíš príplatok a spiaca postava bude mrzutá
// (vzťah sa zhorší raz za herný deň). Náhradník za mŕtvu postavu má otvorené stále.
function mimoHodin(p, typ) {
  if (!data.stanicePodlaId[p.stanica][typ === 'obchod' ? 'obchodnik' : typ] || chybajuci(p.stanica, typ)) return null;
  const s = require('./den').sluzba(p.stanica, typ);
  return s.otvorene ? null : s;
}
const nasobokHodin = (p, typ) => { const s = mimoHodin(p, typ); return s ? 1 + s.priplatok / 100 : 1; };
function zaklop(p, typ) {
  const s = mimoHodin(p, typ);
  if (!s?.vztah) return;
  const den = cas.hodiny().den;
  if (db.prepare('INSERT OR IGNORE INTO udrzba VALUES (?, ?)').run(`zaklop:${p.hrac_id}:${s.npc.id}:${den}`, cas.teraz()).changes)
    require('./npc').zmenVztah(p.hrac_id, s.npc.id, s.vztah);
}
// Kedy služba znova otvorí (hľadá sa dopredu po polhodinách herného času).
function otvoriO(n) {
  const den = require('./den'), krok = cas.svetMinut(30);
  for (let i = 1, t = cas.teraz() + krok; i <= 48; i++, t += krok) if (den.teraz(n, t)?.otvorene) return t;
  return null;
}
function hodinyPrehlad(p, typ) {
  const s = mimoHodin(p, typ);
  if (!s) return { otvorene: true };
  const o = otvoriO(s.npc);
  return { otvorene: false, meno: s.npc.meno, text: s.v.text, spi: s.v.spi, priplatok: s.priplatok, otvori: o ? { cas: o, hodiny: cas.hodiny(o).text } : null };
}
const E = () => data.ekonomika;

// Dopyt: stanica a jej frakcia platia viac za to, čo potrebujú.
function dopyt(stanicaId, kategoria) {
  const s = data.stanicePodlaId[stanicaId], f = data.frakciePodlaId[s.frakcia];
  return (s.dopyt?.[kategoria] || 1) * (f?.dopyt?.[kategoria] || 1);
}
// Nasýtenie trhu (+ predané kusy, − kúpené), časom sa vytráca.
function nasytenie(stanicaId, id) {
  const r = db.prepare('SELECT * FROM trh WHERE stanica = ? AND definicia = ?').get(stanicaId, id);
  if (!r) return 0;
  const ubudne = cas.uplynuloMinut(cas.teraz() - r.cas) * E().trh.obnovaZaMinutu;
  return Math.sign(r.nasytenie) * Math.max(0, Math.abs(r.nasytenie) - ubudne);
}
function zmenTrh(stanicaId, id, o) {
  db.prepare(`INSERT INTO trh (stanica, definicia, nasytenie, cas) VALUES (?, ?, ?, ?)
              ON CONFLICT (stanica, definicia) DO UPDATE SET nasytenie = excluded.nasytenie, cas = excluded.cas`)
    .run(stanicaId, id, nasytenie(stanicaId, id) + o, cas.teraz());
}
// Násobok ceny z trhu: kladné nasýtenie (veľa predaja) = nižšia cena.
function trh(stanicaId, id) {
  const T = E().trh;
  return 1 + Math.max(-T.maxZmena, Math.min(T.maxZmena, -nasytenie(stanicaId, id) * T.nasycenieZaKus));
}

function cenaNakup(p, id) {
  const o = stanica(p).obchodnik, b = postava.bonusy(p), d = inventar.def(id);
  return zaokruhli(nasobokHodin(p, 'obchod') * d.cena * o.prirazka * nasobokObchodu(p, 'prirazka') * sprava.obchodPre(p, d.kategoria).nakup * dopyt(p.stanica, d.kategoria) * trh(p.stanica, id) * (1 - (b.cenaNakup || 0) / 100));
}
function cenaVykup(p, r) {
  const d = inventar.def(r.definicia), o = stanica(p).obchodnik, b = postava.bonusy(p);
  const q = d.stack ? 1 : data.kvalityPodlaId[r.kvalita]?.nasobokCeny || 1;
  const st = loot.stavRiadku(r);
  return Math.max(1, Math.floor(d.cena * q * o.vykupnaCena / nasobokHodin(p, 'obchod') * nasobokObchodu(p, 'vykup') * sprava.obchodPre(p, d.kategoria).vykup * (st ? st.cena : 1) * dopyt(p.stanica, d.kategoria) * trh(p.stanica, r.definicia) * (1 + (b.cenaPredaj || 0) / 100)));
}
// Zberateľ: platí zberateľskú hodnotu × stav × jeho násobok (+ bonus vyjednávania z povolania).
function cenaZberatel(p, r) {
  const z = stanica(p).zberatel, d = inventar.def(r.definicia);
  if (!z || chybajuci(p.stanica, 'zberatel') || !d.zberatelska || !z.kategorie.includes(d.kategoria)) return 0;
  const st = loot.stavRiadku(r), b = postava.bonusy(p);
  return Math.max(1, Math.floor(d.zberatelska * (st ? st.cena : 1) * z.nasobok * (1 + (b.cenaPredaj || 0) / 100)));
}
function cenaOpravy(p, r) {
  const d = inventar.def(r.definicia), o = stanica(p).obchodnik, b = postava.bonusy(p);
  const chyba = 1 - r.zivotnost / d.zivotnost;
  if (chyba <= 0) return 0;
  const q = data.kvalityPodlaId[r.kvalita]?.nasobokCeny || 1;
  return zaokruhli(nasobokHodin(p, 'obchod') * d.cena * q * chyba * 0.5 * (o.opravaNasobok || 1) * nasobokObchodu(p, 'oprava') * sprava.nasobokSluzby(p, 'opravaCena') * Math.max(0.1, 1 - (b.oprava || 0) / 100));
}
const vykupuje = (p, id) => stanica(p).obchodnik.vykupuje.includes(inventar.def(id).kategoria);

function kup(p, id, n = 1) {
  const o = stanica(p).obchodnik;
  if (!o.ponuka.includes(id)) return { chyba: 'Toto obchodník nepredáva.' };
  const zakaz = sprava.obchodPre(p, inventar.def(id).kategoria).zakaz;
  if (zakaz) return { chyba: zakaz };
  n = Math.max(1, Math.min(99, Math.floor(Number(n) || 1)));
  const spolu = cenaNakup(p, id) * n;
  if (p.naboje < spolu) return { chyba: `Nemáš dosť nábojov (treba ${spolu}).` };
  {
    // Čo sa nezmestí do batohu, ide do skrýše na tejto stanici – ak tu žiadnu nemáš, kúpiš len toľko, koľko unesieš.
    const st = postava.statistiky(p), zmesti = inventar.kolkoSaZmesti(p.hrac_id, { nosnost: st.nosnost, objem: st.objem }, id, n);
    const tu = inventar.skladTu(p.hrac_id);
    if (zmesti < n && (!tu || require('./skryse').kapacita(p.hrac_id, tu).kg <= 0))
      return { chyba: zmesti ? `Unesieš len ${zmesti} ks a na tejto stanici nemáš skrýšu.` : 'Do batohu sa to nezmestí a na tejto stanici nemáš skrýšu.' };
  }
  return db.transakcia(() => {
    const zmen = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(spolu, p.hrac_id, spolu);
    if (!zmen.changes) return { chyba: 'Nemáš dosť nábojov.' };
    // Do batohu, ak sa zmestí, inak do skrýše na tejto stanici (bez skrýše sa vyššie nákup odmietol).
    const st = postava.statistiky(p);
    const zmesti = inventar.kolkoSaZmesti(p.hrac_id, { nosnost: st.nosnost, objem: st.objem }, id, n);
    inventar.pridaj(p.hrac_id, id, zmesti, 'batoh');
    inventar.pridaj(p.hrac_id, id, n - zmesti, 'sklad');
    zmenTrh(p.stanica, id, -n);
    sprava.priNakupe(p, spolu, inventar.def(id).kategoria);   // daň / clo do pokladnice stanice
    zaklop(p, 'obchod');
    return { ok: true, cena: spolu, doSkladu: n - zmesti };
  });
}

function predaj(p, predmetId, n = 1) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  if (!vykupuje(p, r.definicia)) return { chyba: 'Toto obchodník nekupuje.' };
  const zakaz = sprava.obchodPre(p, inventar.def(r.definicia).kategoria).zakaz;
  if (zakaz) return { chyba: zakaz };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || 1)));
  const spolu = cenaVykup(p, r) * n;
  return db.transakcia(() => {
    if (inventar.def(r.definicia).stack) inventar.odoberRiadok(r, n);
    else db.prepare('DELETE FROM predmety WHERE id = ? AND hrac_id = ?').run(r.id, p.hrac_id);
    zmenTrh(p.stanica, r.definicia, n);
    db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(spolu, p.hrac_id);
    postava.trenujSkill(p.hrac_id, 'obchod', spolu >= 20);
    if (spolu >= 10) postava.pridajXp(p.hrac_id, Math.floor(spolu / 10));   // XP aj za obchod (nielen za boj)
    zaklop(p, 'obchod');
    return { ok: true, cena: spolu };
  });
}

// Predaj zberateľovi (zberateľ trh nenasycuje – zbiera, nepredáva ďalej).
function predajZberatelovi(p, predmetId, n = 1) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  const cena = cenaZberatel(p, r);
  if (!cena) return { chyba: 'O toto zberateľ nemá záujem.' };
  const zakaz = sprava.obchodPre(p, inventar.def(r.definicia).kategoria).zakaz;
  if (zakaz) return { chyba: zakaz };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || 1)));
  return db.transakcia(() => {
    inventar.odoberRiadok(r, n);
    db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(cena * n, p.hrac_id);
    postava.trenujSkill(p.hrac_id, 'vyjednavanie', true);
    if (cena * n >= 10) postava.pridajXp(p.hrac_id, Math.floor(cena * n / 10));
    return { ok: true, cena: cena * n, sprava: `Zberateľ zaplatil ${cena * n} nábojov.` };
  });
}

function oprav(p, predmetId) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.zivotnost === null) return { chyba: 'Tento predmet sa neopravuje.' };
  const cena = cenaOpravy(p, r);
  if (!cena) return { chyba: 'Predmet je v poriadku.' };
  if (p.naboje < cena) return { chyba: `Oprava stojí ${cena} nábojov.` };
  return db.transakcia(() => {
    db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ?').run(cena, p.hrac_id);
    db.prepare('UPDATE predmety SET zivotnost = ? WHERE id = ?').run(inventar.def(r.definicia).zivotnost, r.id);
    postava.pridajXp(p.hrac_id, 2);
    zaklop(p, 'obchod');
    return { ok: true, cena };
  });
}

// Ošetrovňa: doplní životy za náboje a zruší zranenie.
function cenaLiecenia(p, st) {
  const l = stanica(p).lekar, nasobok = chybajuci(p.stanica, 'lekar') ? NAHR().lekar.cena : 1;
  const chyba = Math.max(0, st.maxZivoty - p.zivoty);
  const zakon = sprava.nasobokSluzby(p, 'lekarCena');   // nemocnica, štrajk lekárov
  return chyba <= 0 && !st.zraneny ? 0 : Math.round((Math.max(1, Math.round(chyba * l.cenaZaZivot * nasobok * zakon)) + (st.zraneny ? 10 : 0)) * nasobokHodin(p, 'lekar'));
}
function liecenie(p) {
  const st = postava.statistiky(p), l = stanica(p).lekar;
  const chyba = st.maxZivoty - p.zivoty;
  if (chyba <= 0 && !st.zraneny) return { chyba: 'Si zdravý.' };
  const cena = cenaLiecenia(p, st);
  if (p.naboje < cena) return { chyba: `Ošetrenie stojí ${cena} nábojov.` };
  db.prepare('UPDATE postavy SET naboje = naboje - ?, zivoty = ?, zraneny_do = 0, krvacanie = 0 WHERE hrac_id = ?').run(cena, st.maxZivoty, p.hrac_id);
  zaklop(p, 'lekar');
  return { ok: true, cena };
}

function prehlad(p) {
  if (!stanica(p).obchodnik) return null;   // opustená stanica: obchodník ani lekár tu nie sú
  const s = stanica(p), st = postava.statistiky(p);
  const moje = inventar.riadky(p.hrac_id).filter(r => r.miesto !== 'vybava');
  return {
    // Po smrti obchodníka vedie obchod konkrétny obyvateľ stanice (nástupca), inak bezmenný náhradník.
    obchodnik: chybajuci(p.stanica, 'obchod')
      ? { meno: nastupca(p.stanica, 'obchod')?.meno || NAHR().obchod.meno, popis: require('./obyvatelia').rod(NAHR().obchod.popis.replace('{meno}', chybajuci(p.stanica, 'obchod')), nastupca(p.stanica, 'obchod')?.pohlavie === 'žena') }
      : { meno: s.obchodnik.meno, popis: s.obchodnik.popis },
    ponuka: s.obchodnik.ponuka.map(id => ({ ...inventar.def(id), rarita: data.raritaPodlaId[inventar.def(id).rarita], cena: cenaNakup(p, id), trh: Math.round((trh(p.stanica, id) - 1) * 100) })),
    vykup: moje.filter(r => vykupuje(p, r.definicia)).map(r => ({ id: r.id, cena: cenaVykup(p, r) })),
    zberatel: s.zberatel && !chybajuci(p.stanica, 'zberatel') ? { meno: s.zberatel.meno, popis: s.zberatel.popis,
      vykup: moje.map(r => ({ id: r.id, cena: cenaZberatel(p, r) })).filter(x => x.cena > 0) } : null,
    zakony: (() => { const o = sprava.obchodPre(p); return { zakaz: o.zakaz, clo: o.clo, dan: o.dan, nakup: Math.round((o.nakup - 1) * 100), vykup: Math.round((o.vykup - 1) * 100) }; })(),
    dopyt: Object.entries(s.dopyt || {}).filter(([, v]) => v > 1).map(([k]) => k),
    opravy: inventar.riadky(p.hrac_id).filter(r => r.zivotnost !== null && cenaOpravy(p, r) > 0).map(r => ({ id: r.id, cena: cenaOpravy(p, r) })),
    lekar: { meno: chybajuci(p.stanica, 'lekar') ? nastupca(p.stanica, 'lekar')?.meno || NAHR().lekar.meno : s.lekar.meno, cena: cenaLiecenia(p, st), hodiny: hodinyPrehlad(p, 'lekar') },
    hodiny: hodinyPrehlad(p, 'obchod'),
  };
}

module.exports = { kup, predaj, predajZberatelovi, oprav, liecenie, prehlad, cenaNakup, cenaVykup, cenaZberatel, cenaOpravy, dopyt, trh, zmenTrh };
