// Výroba, recyklácia, vlastné opravy a technické plány (looting §7).
// Suroviny sa berú zo skladu stanice, kde hráč je, aj z batohu (najprv sklad). Výsledok ide do skladu tam (ak tam má skrýšu), inak do batohu.
// Hod k20 na skill receptu:
//   kritický úspech = lepšia kvalita (alebo kus navyše pri stohovateľných)
//   úspech          = predmet v dobrom stave
//   čiastočný       = predmet vznikne, ale horšej kvality (opotrebovaný)
//   neúspech        = nevznikne nič, minie sa polovica surovín
//   kritický neúsp. = nevznikne nič, minú sa všetky suroviny
// Všetko v transakcii: suroviny sa nedajú minúť dvakrát ani „zduplikovať“.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const inventar = require('./inventar');
const postava = require('./postava');
const loot = require('./loot');

const def = id => data.predmetyPodlaId[id];
const E = () => data.ekonomika;
const naucene = hracId => new Set(db.prepare('SELECT recept FROM recepty WHERE hrac_id = ?').all(hracId).map(r => r.recept));
const dielna = p => data.stanicePodlaId[p.stanica].dielna || 0;
const maSurovinu = (hracId, id) => inventar.pocet(hracId, id, 'sklad') + inventar.pocet(hracId, id, 'batoh');

// Minie n kusov suroviny (najprv zo skladu).
function minSurovinu(hracId, id, n) {
  const zo = Math.min(n, inventar.pocet(hracId, id, 'sklad'));
  if (zo) inventar.odoberStack(hracId, id, zo, 'sklad');
  if (n - zo) inventar.odoberStack(hracId, id, n - zo, 'batoh');
}

const KVALITY = () => data.kvality.map(k => k.id);
const lepsiaKvalita = q => KVALITY()[Math.min(KVALITY().length - 2, KVALITY().indexOf(q) + 1)]; // unikátnu kvalitu výrobou nedostaneš

// Prehľad receptu pre hráča: čo chýba.
function stavReceptu(p, r) {
  const plan = r.plan && !naucene(p.hrac_id).has(r.id);
  const chybaSurovin = Object.entries(r.suroviny).filter(([id, n]) => maSurovinu(p.hrac_id, id) < n).map(([id, n]) => ({ nazov: def(id).nazov, treba: n, mas: maSurovinu(p.hrac_id, id) }));
  const chybaNaradia = r.naradie.filter(id => !inventar.ma(p.hrac_id, id)).map(id => def(id).nazov);
  const b = postava.bonusHodu(p, r.skill);
  return {
    id: r.id, vysledok: { id: r.vysledok, nazov: def(r.vysledok).nazov, ikona: def(r.vysledok).ikona, popis: def(r.vysledok).popis }, mnozstvo: r.mnozstvo,
    suroviny: Object.entries(r.suroviny).map(([id, n]) => ({ id, nazov: def(id).nazov, ikona: def(id).ikona, treba: n, mas: maSurovinu(p.hrac_id, id) })),
    naradie: r.naradie.map(id => ({ nazov: def(id).nazov, mas: inventar.ma(p.hrac_id, id) })),
    pracovisko: r.pracovisko, skill: data.skillyPodlaId[r.skill].nazov, dc: r.dc, sance: kocky.sance(b.spolu, r.dc),
    zamknute: plan ? `Treba technický plán (${def(r.plan || r.vysledok)?.nazov || ''})` : null,
    mozne: !plan && !chybaSurovin.length && !chybaNaradia.length && dielna(p) >= r.pracovisko,
    chyba: [plan && 'plán', chybaSurovin.length && 'suroviny', chybaNaradia.length && 'náradie', dielna(p) < r.pracovisko && 'lepšia dielňa'].filter(Boolean),
  };
}

function vyrob(p, receptId) {
  const r = data.receptyPodlaId[receptId];
  if (!r) return { chyba: 'Taký recept nepoznáš.' };
  const s = stavReceptu(p, r);
  if (s.zamknute) return { chyba: s.zamknute + '.' };
  if (!s.mozne) return { chyba: `Chýba: ${s.chyba.join(', ')}.` };
  return db.transakcia(() => {
    const h = postava.hodNaSkill(p, r.skill, r.dc, 'vyroba:' + r.id);
    const d = def(r.vysledok);
    const hod = `🎲 ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`;
    if (!kocky.aspoňCiastocne(h.vysledok)) {
      const podiel = h.vysledok === 'kritickyNeuspech' ? 1 : 0.5;
      for (const [id, n] of Object.entries(r.suroviny)) { const k = Math.ceil(n * podiel); if (k) minSurovinu(p.hrac_id, id, k); }
      return { ok: true, sprava: `${hod}: nepodarilo sa. ${podiel === 1 ? 'Všetky suroviny sú zničené.' : 'Polovica surovín je preč.'}` };
    }
    for (const [id, n] of Object.entries(r.suroviny)) minSurovinu(p.hrac_id, id, n);
    let n = r.mnozstvo, kvalita = 'bezne', stav = 'dobry';
    if (h.vysledok === 'kritickyUspech') { if (d.stack) n += Math.max(1, Math.ceil(n / 2)); else kvalita = lepsiaKvalita('bezne'); stav = 'novy'; }
    if (h.vysledok === 'ciastocny') stav = 'opotrebovany';
    const zivotnost = !d.stack && d.zivotnost ? loot.zivotnostPreStav(d, stav) : null;
    inventar.pridaj(p.hrac_id, r.vysledok, n, 'sklad', d.stack ? null : kvalita, { stav, zivotnost, nalez: { kde: 'vlastná výroba', stanica: data.stanicePodlaId[p.stanica].nazov } });
    postava.pridajXp(p.hrac_id, Math.max(2, Math.round(r.dc / 2)));
    const q = !d.stack && kvalita !== 'bezne' ? ` (${data.kvalityPodlaId[kvalita].nazov.toLowerCase()})` : '';
    return { ok: true, sprava: `${hod}: vyrobil si ${n}× ${d.nazov}${q}${h.vysledok === 'ciastocny' ? ', ale nie práve najlepšie' : ''}. Je v sklade.` };
  });
}

// Rozoberie predmet na suroviny (podľa stavu, hod na výrobu: neúspech = polovica).
function rozober(p, predmetId) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  const d = def(r.definicia);
  if (!Object.keys(d.recyklacia || {}).length) return { chyba: 'Toto sa nedá rozobrať.' };
  if (d.unikatny) return { chyba: 'Unikát nerozoberieš – je jediný svojho druhu.' };
  const st = loot.stavRiadku(r);
  return db.transakcia(() => {
    const h = postava.hodNaSkill(p, 'technika', 8, 'rozobratie:' + d.id);
    const podiel = (st ? E().recyklacia[st.id] : 1) * (kocky.aspoňCiastocne(h.vysledok) ? 1 : 0.5) * (h.vysledok === 'kritickyUspech' ? 1.25 : 1);
    inventar.odoberRiadok(r, 1);
    const ziskane = [];
    let kam = 'sklad';
    for (const [id, n] of Object.entries(d.recyklacia)) {
      const presne = n * podiel;
      const k = Math.floor(presne) + (kocky.sanca(presne - Math.floor(presne)) ? 1 : 0);
      if (k > 0) { kam = inventar.pridaj(p.hrac_id, id, k, 'sklad'); ziskane.push(`${k}× ${def(id).nazov}`); }
    }
    return { ok: true, sprava: `Rozobral si ${d.nazov}: ${ziskane.join(', ') || 'nič použiteľné'}.${ziskane.length ? (kam === 'sklad' ? ' Suroviny sú v sklade.' : ' Suroviny sú v batohu.') : ''}` };
  });
}

// Vlastná oprava náradím a surovinami (lacnejšia ako u obchodníka, ale len po hranicu stavu).
function opravSam(p, predmetId) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  const d = r && def(r.definicia);
  if (!d || r.zivotnost === null) return { chyba: 'Tento predmet sa neopravuje.' };
  const O = E().opravaVlastna;
  if (!O.naradie.some(id => inventar.ma(p.hrac_id, id))) return { chyba: `Treba náradie: ${O.naradie.map(id => def(id).nazov).join(' alebo ')}.` };
  const st = loot.stavRiadku(r);
  const strop = Math.round(d.zivotnost * st.maxOprava / 100);
  if (r.zivotnost >= strop) return { chyba: st.maxOprava < 100 ? `Sám ho už lepšie neopravíš (najviac na ${st.maxOprava} %). Skús obchodníka.` : 'Predmet je v poriadku.' };
  const material = Object.keys(d.recyklacia || {}).find(id => maSurovinu(p.hrac_id, id) > 0) || (maSurovinu(p.hrac_id, 'srot') ? 'srot' : null);
  if (!material) return { chyba: `Chýba materiál (${Object.keys(d.recyklacia || { srot: 1 }).map(id => def(id).nazov).join(', ')} alebo šrot).` };
  return db.transakcia(() => {
    minSurovinu(p.hrac_id, material, 1);
    const h = postava.hodNaSkill(p, O.skill, O.dc, 'oprava:' + d.id);
    const hod = `🎲 ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`;
    if (!kocky.aspoňCiastocne(h.vysledok)) {
      if (h.vysledok === 'kritickyNeuspech') db.prepare('UPDATE predmety SET zivotnost = MAX(0, zivotnost - ?) WHERE id = ?').run(Math.ceil(d.zivotnost * 0.05), r.id);
      return { ok: true, sprava: `${hod}: oprava sa nepodarila${h.vysledok === 'kritickyNeuspech' ? ' a ešte si to pokazil' : ''}. Materiál je preč.` };
    }
    const proc = O.zaJednotku * (h.vysledok === 'kritickyUspech' ? 2 : h.vysledok === 'ciastocny' ? 0.5 : 1);
    const nova = Math.min(strop, r.zivotnost + Math.ceil(d.zivotnost * proc / 100));
    db.prepare('UPDATE predmety SET zivotnost = ? WHERE id = ?').run(nova, r.id);
    postava.pridajXp(p.hrac_id, 3);
    return { ok: true, sprava: `${hod}: opravené na ${nova}/${d.zivotnost} (minul si 1× ${def(material).nazov}).` };
  });
}

// Prečíta technický plán: dokument zmizne, recept sa natrvalo naučí.
function naucPlan(p, predmetId) {
  const r = inventar.kusDb(p.hrac_id, predmetId);
  const d = r && def(r.definicia);
  if (!d?.plan) return { chyba: 'Toto nie je technický plán.' };
  const recept = data.recepty.find(x => x.vysledok === d.plan);
  if (naucene(p.hrac_id).has(recept.id)) return { chyba: 'Tento plán už poznáš. Môžeš ho predať zberateľovi.' };
  return db.transakcia(() => {
    inventar.odoberRiadok(r, 1);
    db.prepare('INSERT OR IGNORE INTO recepty (hrac_id, recept) VALUES (?, ?)').run(p.hrac_id, recept.id);
    postava.zapisDennik(p.hrac_id, `Naučil si sa vyrábať: ${def(recept.vysledok).nazov}.`);
    postava.pridajXp(p.hrac_id, 15);
    return { ok: true, sprava: `Naučil si sa vyrábať: ${def(recept.vysledok).nazov}.` };
  });
}

function prehlad(p) {
  return {
    dielna: dielna(p),
    dielnaNazov: ['Pracovný stôl', 'Dielňa', 'Dielňa so zváračkou'][dielna(p)],
    recepty: data.recepty.filter(r => !r.plan || naucene(p.hrac_id).has(r.id)).map(r => stavReceptu(p, r)),
    zamknutych: data.recepty.filter(r => r.plan && !naucene(p.hrac_id).has(r.id)).length,
    oprava: { naradie: E().opravaVlastna.naradie.some(id => inventar.ma(p.hrac_id, id)) },
  };
}

module.exports = { vyrob, rozober, opravSam, naucPlan, prehlad, stavReceptu };
