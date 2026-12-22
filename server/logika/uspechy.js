// Úspechy hráča: hra hlási udalosti (vyhral boj, dokončil prieskum…), úspech sa získa po 'pocet' udalostiach.
// Úspechy odomykajú zamknuté možnosti vzhľadu. Definície: data/hrac/uspechy.json.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');

db.exec(`
  CREATE TABLE IF NOT EXISTS uspechy_postup (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    udalost TEXT NOT NULL,
    pocet   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (hrac_id, udalost)
  );
  CREATE TABLE IF NOT EXISTS uspechy (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    uspech  TEXT NOT NULL,
    cas     INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, uspech)
  );
`);

const ziskane = hracId => db.prepare('SELECT uspech FROM uspechy WHERE hrac_id = ?').all(hracId).map(r => r.uspech);

// Zaznamená udalosť. Vráti zoznam práve získaných úspechov.
function udalost(hracId, nazov) {
  if (!db.prepare('SELECT 1 FROM hraci WHERE id = ?').get(hracId)) return [];
  db.prepare('INSERT INTO uspechy_postup (hrac_id, udalost, pocet) VALUES (?, ?, 1) ON CONFLICT (hrac_id, udalost) DO UPDATE SET pocet = pocet + 1').run(hracId, nazov);
  const pocet = db.prepare('SELECT pocet FROM uspechy_postup WHERE hrac_id = ? AND udalost = ?').get(hracId, nazov).pocet;
  const nove = [];
  for (const u of data.uspechy.uspechy.filter(x => x.udalost === nazov && pocet >= (x.pocet || 1))) {
    if (db.prepare('INSERT OR IGNORE INTO uspechy VALUES (?, ?, ?)').run(hracId, u.id, cas.teraz()).changes) {
      nove.push(u.id);
      if (db.prepare('SELECT 1 FROM postavy WHERE hrac_id = ?').get(hracId)) require('./postava').zapisDennik(hracId, `🏆 Úspech: ${u.nazov.sk} – ${u.popis.sk}`);
    }
  }
  return nove;
}

function prehlad(hracId) {
  const mam = new Set(ziskane(hracId));
  const postup = Object.fromEntries(db.prepare('SELECT udalost, pocet FROM uspechy_postup WHERE hrac_id = ?').all(hracId).map(r => [r.udalost, r.pocet]));
  return data.uspechy.uspechy.map(u => ({ id: u.id, nazov: u.nazov, popis: u.popis, ziskany: mam.has(u.id), postup: Math.min(postup[u.udalost] || 0, u.pocet || 1), pocet: u.pocet || 1 }));
}

module.exports = { udalost, ziskane, prehlad };
