// Databáza: SQLite zabudované v Node.js (node:sqlite) – netreba nič kompilovať.
// Súbor hra.db sa vytvorí sám v koreni projektu (do Gitu nejde). Na testy sa dá zmeniť cez DB_SUBOR.

const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const CESTA = process.env.DB_SUBOR || path.join(__dirname, '..', 'hra.db');
const db = new DatabaseSync(CESTA);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Verzia databázy. Pri zmene tabuliek ju zvýš a nižšie dopíš migráciu (staré dáta nesmú zmiznúť).
const VERZIA = 2;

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
    mnozstvo   INTEGER NOT NULL DEFAULT 1 CHECK (mnozstvo > 0),
    stav       TEXT,                          -- zachovalosť stohovateľných (jedlo, lieky); ostatné ju majú zo životnosti
    nalez      TEXT                           -- kde a kedy bol nájdený (JSON), zobrazuje sa v príbehu predmetu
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

// ---------- Migrácie (staré databázy sa doplnia, nič sa nemaže) ----------
const stlpce = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
if (!stlpce('predmety').includes('stav')) db.exec('ALTER TABLE predmety ADD COLUMN stav TEXT');
if (!stlpce('predmety').includes('nalez')) db.exec('ALTER TABLE predmety ADD COLUMN nalez TEXT');

db.exec(`
  -- Vyčerpanie miest prieskumu je SPOLOČNÉ pre všetkých hráčov (looting §10): keď miesto vyplienia,
  -- výnos klesá pre každého a pomaly sa obnovuje.
  CREATE TABLE IF NOT EXISTS miesta (
    stanica    TEXT NOT NULL,
    miesto     INTEGER NOT NULL,              -- poradie miesta v stanice.json prieskum.miesta
    vycerpanie REAL NOT NULL DEFAULT 0,
    cas        INTEGER NOT NULL,
    PRIMARY KEY (stanica, miesto)
  );
  -- Skryté miesta, ktoré hráč už objavil.
  CREATE TABLE IF NOT EXISTS objavy (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    miesto  INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, stanica, miesto)
  );
  -- Koľko kusov unikátneho predmetu už vo svete existuje (limit maxVoSvete).
  CREATE TABLE IF NOT EXISTS unikaty (
    definicia TEXT PRIMARY KEY,
    pocet     INTEGER NOT NULL DEFAULT 0
  );
  -- Log vzácnych nálezov (rarita.logovat) – kronika sveta a kontrola ekonomiky.
  CREATE TABLE IF NOT EXISTS nalezy (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    cas       INTEGER NOT NULL,
    hrac_id   INTEGER REFERENCES hraci(id) ON DELETE SET NULL,
    definicia TEXT NOT NULL,
    rarita    TEXT NOT NULL,
    stanica   TEXT,
    miesto    TEXT
  );
  -- Trh: koľko tovaru hráči obchodníkovi nedávno predali/kúpili. Veľa predaja = nižšia výkupná cena,
  -- veľa nákupov = vyššia cena. Časom sa vráti k normálu.
  CREATE TABLE IF NOT EXISTS trh (
    stanica   TEXT NOT NULL,
    definicia TEXT NOT NULL,
    nasytenie REAL NOT NULL DEFAULT 0,        -- + predané kusy, − kúpené kusy
    cas       INTEGER NOT NULL,
    PRIMARY KEY (stanica, definicia)
  );
  -- Recepty, ktoré sa hráč naučil z technických plánov.
  CREATE TABLE IF NOT EXISTS recepty (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    recept  TEXT NOT NULL,
    PRIMARY KEY (hrac_id, recept)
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
