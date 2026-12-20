// Inventár (GAME_DESIGN §9). Batoh (nosí so sebou, limit = nosnosť v kg), sklad na stanici (bez limitu)
// a nasadená výbava (sloty). Stohovateľné veci majú jeden riadok s počtom, ostatné majú každý kus zvlášť
// s kvalitou a životnosťou. Všetky presuny sú v transakcii, predmet nemôže byť na dvoch miestach naraz.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');

const def = id => data.predmetyPodlaId[id];
const riadky = hracId => db.prepare('SELECT * FROM predmety WHERE hrac_id = ? ORDER BY id').all(hracId);
const kusDb = (hracId, id) => db.prepare('SELECT * FROM predmety WHERE hrac_id = ? AND id = ?').get(hracId, Number(id));

// Náhodná kvalita pre korisť (váhy z pravidla/kvalita.json).
function nahodnaKvalita() {
  const spolu = data.kvality.reduce((s, k) => s + k.sanca, 0);
  let r = kocky.medzi([1, spolu]);
  for (const k of data.kvality) if ((r -= k.sanca) <= 0) return k.id;
  return 'bezne';
}

// Pridá predmet. Stohovateľné sa pripočítajú k existujúcemu riadku na rovnakom mieste.
function pridaj(hracId, id, n = 1, miesto = 'batoh', kvalita = null) {
  const d = def(id);
  if (!d || n <= 0) return;
  if (d.stack) {
    const r = db.prepare('SELECT id FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ?').get(hracId, id, miesto);
    if (r) db.prepare('UPDATE predmety SET mnozstvo = mnozstvo + ? WHERE id = ?').run(n, r.id);
    else db.prepare('INSERT INTO predmety (hrac_id, definicia, miesto, mnozstvo) VALUES (?, ?, ?, ?)').run(hracId, id, miesto, n);
    return;
  }
  for (let i = 0; i < n; i++) {
    db.prepare('INSERT INTO predmety (hrac_id, definicia, miesto, kvalita, zivotnost) VALUES (?, ?, ?, ?, ?)')
      .run(hracId, id, miesto, kvalita || 'bezne', d.zivotnost);
  }
}

// Odoberie n kusov stohovateľného predmetu z miesta. Vráti false, ak ich je málo.
function odoberStack(hracId, id, n, miesto = 'batoh') {
  const r = db.prepare('SELECT * FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ?').get(hracId, id, miesto);
  if (!r || r.mnozstvo < n) return false;
  if (r.mnozstvo === n) db.prepare('DELETE FROM predmety WHERE id = ?').run(r.id);
  else db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - ? WHERE id = ?').run(n, r.id);
  return true;
}
const pocet = (hracId, id, miesto = 'batoh') =>
  db.prepare('SELECT COALESCE(SUM(mnozstvo), 0) AS n FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = ?').get(hracId, id, miesto).n;

const vybava = hracId => Object.fromEntries(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'vybava'").all(hracId).map(r => [r.slot, r]));

const vahaRiadkov = rr => Math.round(rr.reduce((s, r) => s + (def(r.definicia)?.vaha || 0) * r.mnozstvo, 0) * 100) / 100;
// Váha, ktorú hráč nesie: batoh + nasadená výbava.
const nesena = hracId => vahaRiadkov(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto IN ('batoh', 'vybava')").all(hracId));

// Koľko kusov sa ešte zmestí do batohu (podľa nosnosti).
function kolkoSaZmesti(hracId, nosnost, id, n) {
  const v = def(id)?.vaha || 0;
  if (!v) return n;
  return Math.max(0, Math.min(n, Math.floor((nosnost - nesena(hracId) + 1e-9) / v)));
}

// Nasadí kus z batohu alebo skladu do jeho slotu. Čo v slote bolo, ide do batohu.
function nasad(hracId, predmetId) {
  const r = kusDb(hracId, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš.' };
  const d = def(r.definicia);
  if (!d.slot) return { chyba: 'Tento predmet sa nedá nasadiť.' };
  if (r.zivotnost !== null && r.zivotnost <= 0) return { chyba: 'Predmet je zničený. Daj ho opraviť.' };
  return db.transakcia(() => {
    const stary = vybava(hracId)[d.slot];
    if (stary) db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE id = ?").run(stary.id);
    if (d.stack && r.mnozstvo > 1) {
      db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - 1 WHERE id = ?').run(r.id);
      db.prepare("INSERT INTO predmety (hrac_id, definicia, miesto, slot, mnozstvo) VALUES (?, ?, 'vybava', ?, 1)").run(hracId, r.definicia, d.slot);
    } else db.prepare("UPDATE predmety SET miesto = 'vybava', slot = ? WHERE id = ?").run(d.slot, r.id);
    return { ok: true };
  });
}

function zloz(hracId, slot) {
  const r = vybava(hracId)[slot];
  if (!r) return { chyba: 'V tomto slote nič nemáš.' };
  db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE id = ?").run(r.id);
  return { ok: true };
}

// Presun medzi batohom a skladom (n kusov pri stohovateľných).
function presun(hracId, predmetId, kam, n, nosnost) {
  const r = kusDb(hracId, predmetId);
  if (!r || r.miesto === 'vybava' || r.miesto === kam || !['batoh', 'sklad'].includes(kam)) return { chyba: 'Tento presun sa nedá.' };
  n = Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || r.mnozstvo)));
  if (kam === 'batoh' && kolkoSaZmesti(hracId, nosnost, r.definicia, n) < n) return { chyba: 'Do batohu sa to nezmestí (nosnosť).' };
  return db.transakcia(() => {
    if (def(r.definicia).stack) { odoberStack(hracId, r.definicia, n, r.miesto); pridaj(hracId, r.definicia, n, kam); }
    else db.prepare('UPDATE predmety SET miesto = ? WHERE id = ?').run(kam, r.id);
    return { ok: true };
  });
}

// Prehľad pre prehliadač.
function prehlad(hracId) {
  const opis = r => {
    const d = def(r.definicia), q = data.kvalityPodlaId[r.kvalita];
    return { id: r.id, definicia: r.definicia, nazov: d.nazov, ikona: d.ikona, popis: d.popis, kategoria: d.kategoria, slot: d.slot || null,
      miesto: r.miesto, vybavaSlot: r.slot, mnozstvo: r.mnozstvo, vaha: d.vaha, stack: !!d.stack,
      kvalita: d.stack ? null : { id: q.id, nazov: q.nazov, farba: q.farba },
      zivotnost: r.zivotnost, maxZivotnost: d.zivotnost || null,
      zbran: d.typ ? { typ: d.typ, poskodenie: d.poskodenie, zasobnik: d.zasobnik || null, strelivo: d.strelivo ? def(d.strelivo).nazov : null } : null,
      obrana: d.obrana || 0, nosnost: d.nosnost || 0, pouzitie: d.pouzitie || null };
  };
  const vsetko = riadky(hracId).map(opis);
  return {
    vybava: Object.fromEntries(vsetko.filter(x => x.miesto === 'vybava').map(x => [x.vybavaSlot, x])),
    batoh: vsetko.filter(x => x.miesto === 'batoh'),
    sklad: vsetko.filter(x => x.miesto === 'sklad'),
    nesene: nesena(hracId),
  };
}

module.exports = { def, pridaj, odoberStack, pocet, vybava, nesena, kolkoSaZmesti, nasad, zloz, presun, prehlad, nahodnaKvalita, kusDb, riadky };
