// Databáza: SQLite zabudované v Node.js (node:sqlite) – netreba nič kompilovať.
// Súbor hra.db sa vytvorí sám v koreni projektu (do Gitu nejde). Na testy sa dá zmeniť cez DB_SUBOR.

const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const CESTA = process.env.DB_SUBOR || path.join(__dirname, '..', 'hra.db');
const db = new DatabaseSync(CESTA);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Verzia databázy. Pri zmene tabuliek ju zvýš a nižšie dopíš migráciu (staré dáta nesmú zmiznúť).
const VERZIA = 1;

db.exec(`
  CREATE TABLE IF NOT EXISTS hraci (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    meno       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    heslo_hash TEXT NOT NULL,
    vytvorene  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS relacie (
    token     TEXT PRIMARY KEY,
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    vytvorene INTEGER NOT NULL
  );

  -- Postava (jedna na hráča). JSON stĺpce: portret, atributy, skilly, schopnosti, volby.
  CREATE TABLE IF NOT EXISTS postavy (
    hrac_id      INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    meno         TEXT NOT NULL,
    portret      TEXT NOT NULL DEFAULT '{}',
    volby        TEXT NOT NULL DEFAULT '{}',   -- predvojnový život, voľby z prvých rokov
    rys          TEXT,
    povolanie    TEXT NOT NULL,
    schopnosti   TEXT NOT NULL DEFAULT '{}',   -- { vetva: stupeň }
    atributy     TEXT NOT NULL,                -- { sila: 10, ... }
    skilly       TEXT NOT NULL,                -- { strelba: 12, ... }
    xp           INTEGER NOT NULL DEFAULT 0,
    minute_atributy INTEGER NOT NULL DEFAULT 0, -- body atribútov z úrovní, ktoré už minul
    naboje       INTEGER NOT NULL DEFAULT 0,   -- armádne náboje = peniaze
    stanica      TEXT NOT NULL,
    zivoty       INTEGER NOT NULL,
    zivoty_cas   INTEGER NOT NULL,             -- kedy sa naposledy prepočítala regenerácia
    zraneny_do   INTEGER NOT NULL DEFAULT 0,   -- dokedy je "ťažko zranený" (postih na hody)
    krvacanie    INTEGER NOT NULL DEFAULT 0,
    vytvorene    INTEGER NOT NULL
  );

  -- Predmety. Stohovateľné (náboje do zbraní, suroviny, lieky...) majú jeden riadok s počtom,
  -- ostatné (zbrane, oblečenie...) má každý kus vlastný riadok s kvalitou a životnosťou.
  CREATE TABLE IF NOT EXISTS predmety (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id    INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    definicia  TEXT NOT NULL,
    miesto     TEXT NOT NULL CHECK (miesto IN ('batoh', 'sklad', 'vybava')),
    slot       TEXT,                          -- len pri miesto = 'vybava'
    kvalita    TEXT NOT NULL DEFAULT 'bezne',
    zivotnost  INTEGER,                       -- aktuálna životnosť (null = stohovateľné)
    mnozstvo   INTEGER NOT NULL DEFAULT 1 CHECK (mnozstvo > 0)
  );
  CREATE INDEX IF NOT EXISTS predmety_hrac ON predmety (hrac_id, miesto);

  CREATE TABLE IF NOT EXISTS reputacia (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    frakcia TEXT NOT NULL,
    hodnota INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (hrac_id, frakcia)
  );

  -- Časované aktivity (prieskum...). Stav sa mení len smerom dopredu a vždy v transakcii,
  -- takže odmena sa nikdy nedá vybrať dvakrát.
  CREATE TABLE IF NOT EXISTS aktivity (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    typ       TEXT NOT NULL,                  -- prieskum
    stanica   TEXT NOT NULL,
    data      TEXT NOT NULL DEFAULT '{}',
    zaciatok  INTEGER NOT NULL,
    koniec    INTEGER NOT NULL,
    stav      TEXT NOT NULL,                  -- prebieha / udalost / boj / hotova
    vysledok  TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS aktivity_hrac ON aktivity (hrac_id, stav);

  -- Vyčerpanie zón prieskumu (každý hráč má vlastné).
  CREATE TABLE IF NOT EXISTS zony (
    hrac_id    INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica    TEXT NOT NULL,
    vycerpanie REAL NOT NULL DEFAULT 0,       -- 0 = plný výnos, 60 = výnos 40 %
    cas        INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, stanica)
  );

  -- Prebiehajúci súboj (najviac jeden na hráča). Celý stav je JSON, mení ho len server.
  CREATE TABLE IF NOT EXISTS boje (
    hrac_id INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    stav    TEXT NOT NULL,
    vznik   INTEGER NOT NULL
  );

  -- Log hodov kockou (aby sa dalo dohľadať, že server nepodvádza ani hráč).
  CREATE TABLE IF NOT EXISTS hody (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id  INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    cas      INTEGER NOT NULL,
    co       TEXT NOT NULL,
    k20      INTEGER NOT NULL,
    bonus    INTEGER NOT NULL,
    dc       INTEGER NOT NULL,
    vysledok TEXT NOT NULL
  );

  -- Denník postavy (čo sa stalo).
  CREATE TABLE IF NOT EXISTS dennik (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    cas     INTEGER NOT NULL,
    text    TEXT NOT NULL
  );
`);
db.exec(`PRAGMA user_version = ${VERZIA}`);

// Transakcia: buď sa uloží všetko, alebo nič. Vnorená transakcia sa pridá k vonkajšej.
let hlbka = 0;
db.transakcia = function (funkcia) {
  if (hlbka > 0) return funkcia();
  db.exec('BEGIN');
  hlbka++;
  try {
    const vysledok = funkcia();
    hlbka--;
    db.exec('COMMIT');
    return vysledok;
  } catch (e) {
    hlbka--;
    db.exec('ROLLBACK');
    throw e;
  }
};

module.exports = db;
