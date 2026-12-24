// Databáza: SQLite zabudované v Node.js (node:sqlite) – netreba nič kompilovať.
// Súbor hra.db sa vytvorí sám v koreni projektu (do Gitu nejde). Na testy sa dá zmeniť cez DB_SUBOR.

const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const CESTA = process.env.DB_SUBOR || path.join(__dirname, '..', 'hra.db');
const db = new DatabaseSync(CESTA);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Verzia databázy. Pri zmene tabuliek ju zvýš a nižšie dopíš migráciu (staré dáta nesmú zmiznúť).
const VERZIA = 18;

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
db.exec(`
  -- ---------- NPC (verzia 3) ----------
  -- Stav unikátneho NPC je SPOLOČNÝ pre celý svet: smrť a zmiznutie platia pre všetkých hráčov.
  CREATE TABLE IF NOT EXISTS npc_stav (
    npc        TEXT PRIMARY KEY,
    stav       TEXT NOT NULL DEFAULT 'zivy' CHECK (stav IN ('zivy', 'zraneny', 'zmizly', 'mrtvy')),
    stanica    TEXT,                          -- kde práve je (spoločník chodí s hráčom)
    nalada     TEXT NOT NULL DEFAULT '{}',    -- { strach, stres, unava, moral, spokojnost } 0–100
    cas        INTEGER NOT NULL,              -- kedy sa nálada naposledy prepočítala
    zraneny_do INTEGER NOT NULL DEFAULT 0
  );
  -- Vzťah konkrétneho hráča ku konkrétnemu NPC (každý hráč má vlastný) a čo si NPC pamätá.
  CREATE TABLE IF NOT EXISTS npc_vztahy (
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    npc       TEXT NOT NULL,
    hodnota   INTEGER NOT NULL DEFAULT 0,     -- −100 až 100
    stretnutie INTEGER NOT NULL,              -- kedy sa prvýkrát stretli
    rozhovor  INTEGER NOT NULL DEFAULT 0,     -- posledný rozhovor (denný bonus)
    dar       INTEGER NOT NULL DEFAULT 0,     -- posledný dar
    spomienky TEXT NOT NULL DEFAULT '[]',     -- dôležité udalosti, ktoré si NPC pamätá
    PRIMARY KEY (hrac_id, npc)
  );
  -- Tajomstvá odomknuté úlohou (tie podľa dôvery sa počítajú priebežne).
  CREATE TABLE IF NOT EXISTS npc_tajomstva (
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    npc       TEXT NOT NULL,
    tajomstvo TEXT NOT NULL,
    PRIMARY KEY (hrac_id, npc, tajomstvo)
  );
  -- Osobné úlohy NPC. krok = index aktuálneho kroku. Stav ide len dopredu: aktivna -> hotova / zlyhala.
  CREATE TABLE IF NOT EXISTS npc_ulohy (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    npc     TEXT NOT NULL,
    krok    INTEGER NOT NULL DEFAULT 0,
    stav    TEXT NOT NULL DEFAULT 'aktivna' CHECK (stav IN ('aktivna', 'hotova', 'zlyhala')),
    koniec  TEXT,                             -- dobry / neutralny / zly
    cas     INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, npc)
  );
  -- Naverbované NPC. Jedno NPC môže pracovať len pre jedného hráča (npc je primárny kľúč).
  CREATE TABLE IF NOT EXISTS npc_spolocnici (
    npc        TEXT PRIMARY KEY,
    hrac_id    INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    praca      TEXT NOT NULL DEFAULT 'odpocinok', -- sprievod / zber / dielna / osetrovna / kuchyna / odpocinok
    od         INTEGER NOT NULL,
    produkcia_cas INTEGER NOT NULL,
    zvysok     TEXT NOT NULL DEFAULT '{}',    -- zlomky produkcie, ktoré sa ešte nesčítali do celého kusu
    mzda_cas   INTEGER NOT NULL
  );
  -- História sveta: smrti, zmiznutia, konce úloh, verbovanie. Vidia ju všetci.
  CREATE TABLE IF NOT EXISTS svet_historia (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    cas     INTEGER NOT NULL,
    typ     TEXT NOT NULL,
    npc     TEXT,
    hrac_id INTEGER REFERENCES hraci(id) ON DELETE SET NULL,
    text    TEXT NOT NULL
  );
`);
db.exec(`
  -- ---------- Správa staníc (verzia 4) ----------
  -- Stav stanice ako spoločnosti. Kto = 'npc:<id>' alebo 'hrac:<id>'.
  CREATE TABLE IF NOT EXISTS sprava_stanice (
    stanica    TEXT PRIMARY KEY,
    forma      TEXT NOT NULL,
    hodnoty    TEXT NOT NULL,                 -- JSON aktuálne hodnoty 0–100
    zasoby     TEXT NOT NULL,                 -- JSON { jedlo, voda, energia }
    sklad      TEXT NOT NULL DEFAULT '{}',    -- suroviny na stavby { definicia: počet }
    rozpocet   INTEGER NOT NULL CHECK (rozpocet >= 0),
    obyvatelia INTEGER NOT NULL,
    docasne    TEXT NOT NULL DEFAULT '[]',    -- dočasné opatrenia [{ nazov, efekty, do }]
    zvysok     TEXT NOT NULL DEFAULT '{}',    -- zlomky (obyvatelia, rozpočet), ktoré sa ešte nesčítali
    cas        INTEGER NOT NULL               -- čas posledného prepočtu (celé herné hodiny)
  );
  CREATE TABLE IF NOT EXISTS sprava_zakony (
    stanica TEXT NOT NULL, oblast TEXT NOT NULL, zakon TEXT NOT NULL, od INTEGER NOT NULL,
    PRIMARY KEY (stanica, oblast)
  );
  -- Funkcie (vodca, zástupca, ministri). Jedna funkcia = jeden človek.
  CREATE TABLE IF NOT EXISTS sprava_funkcie (
    stanica TEXT NOT NULL, funkcia TEXT NOT NULL, kto TEXT NOT NULL, od INTEGER NOT NULL,
    PRIMARY KEY (stanica, funkcia)
  );
  CREATE TABLE IF NOT EXISTS sprava_rada (
    stanica TEXT NOT NULL, kto TEXT NOT NULL, od INTEGER NOT NULL,
    PRIMARY KEY (stanica, kto)
  );
  -- Návrhy (zákon, ústava, vodca). Obsah sa po podaní nedá zmeniť. Stav ide len dopredu.
  CREATE TABLE IF NOT EXISTS sprava_navrhy (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    stanica  TEXT NOT NULL,
    typ      TEXT NOT NULL CHECK (typ IN ('zakon', 'ustava', 'vodca')),
    obsah    TEXT NOT NULL,
    navrhol  TEXT NOT NULL,
    cas      INTEGER NOT NULL,
    koniec   INTEGER NOT NULL,
    stav     TEXT NOT NULL DEFAULT 'hlasuje' CHECK (stav IN ('hlasuje', 'prijaty', 'zamietnuty', 'vetovany', 'neplatny')),
    vysledok TEXT
  );
  -- Jeden volič = jeden hlas (primárny kľúč).
  CREATE TABLE IF NOT EXISTS sprava_hlasy (
    navrh INTEGER NOT NULL REFERENCES sprava_navrhy(id),
    volic TEXT NOT NULL,
    hlas  INTEGER NOT NULL CHECK (hlas IN (-1, 0, 1)),
    dovod TEXT,
    cas   INTEGER NOT NULL,
    PRIMARY KEY (navrh, volic)
  );
  CREATE TABLE IF NOT EXISTS sprava_stavby (
    stanica TEXT NOT NULL, stavba TEXT NOT NULL,
    uroven  INTEGER NOT NULL DEFAULT 0,
    stavia_do INTEGER NOT NULL DEFAULT 0,     -- 0 = nestavia sa; inak kedy bude hotová ďalšia úroveň
    PRIMARY KEY (stanica, stavba)
  );
  CREATE TABLE IF NOT EXISTS sprava_udalosti (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    stanica TEXT NOT NULL,
    udalost TEXT NOT NULL,
    vznik   INTEGER NOT NULL,
    lehota  INTEGER NOT NULL,
    stav    TEXT NOT NULL DEFAULT 'otvorena' CHECK (stav IN ('otvorena', 'vyriesena')),
    volba   TEXT,
    rozhodol TEXT
  );
  -- História rozhodnutí. Nedá sa meniť ani mazať (žiadna funkcia na to neexistuje).
  CREATE TABLE IF NOT EXISTS sprava_historia (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    stanica TEXT NOT NULL,
    cas     INTEGER NOT NULL,
    typ     TEXT NOT NULL,
    kto     TEXT,
    text    TEXT NOT NULL
  );
  -- Vzťahy medzi stanicami (a < b abecedne) a dohody.
  CREATE TABLE IF NOT EXISTS sprava_vztahy (
    a TEXT NOT NULL, b TEXT NOT NULL, hodnota INTEGER NOT NULL,
    PRIMARY KEY (a, b)
  );
  CREATE TABLE IF NOT EXISTS sprava_dohody (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    od      TEXT NOT NULL,                    -- stanica, ktorá navrhla / uvalila
    pre     TEXT NOT NULL,                    -- druhá stanica
    typ     TEXT NOT NULL,
    stav    TEXT NOT NULL CHECK (stav IN ('ponuka', 'plati', 'odmietnuta', 'zrusena')),
    cas     INTEGER NOT NULL,
    navrhol TEXT
  );
  -- Vplyv hráča na stanici (kde je občanom). dnes = koľko vplyvu získal v deň 'den' (denný strop).
  CREATE TABLE IF NOT EXISTS sprava_vplyv (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    hodnota REAL NOT NULL DEFAULT 0,
    den     TEXT NOT NULL DEFAULT '',
    dnes    REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (hrac_id, stanica)
  );
`);
db.exec(`
  -- ---------- Rekruti (verzia 5) ----------
  -- Najímateľní ľudia. Ako jednotlivci sa ukladajú len oni; bežní obyvatelia sú číslo v sprava_stanice.
  CREATE TABLE IF NOT EXISTS rekruti (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    stanica    TEXT NOT NULL,                 -- kde je ponúkaný / kde býva
    meno       TEXT NOT NULL,
    prezyvka   TEXT,
    vek        INTEGER NOT NULL,
    pohlavie   TEXT NOT NULL,
    povolanie  TEXT NOT NULL,
    skilly     TEXT NOT NULL,                 -- JSON { skill: 1–10 }
    portret    TEXT NOT NULL DEFAULT '{}',
    lojalita   REAL NOT NULL,
    zdravie    INTEGER NOT NULL DEFAULT 100,
    zraneny_do INTEGER NOT NULL DEFAULT 0,
    cena       INTEGER NOT NULL,
    plat       INTEGER NOT NULL,
    stav       TEXT NOT NULL DEFAULT 'ponuka' CHECK (stav IN ('ponuka', 'najaty', 'odisiel', 'prebehol', 'mrtvy')),
    hrac_id    INTEGER REFERENCES hraci(id) ON DELETE SET NULL,
    praca      TEXT NOT NULL DEFAULT 'odpocinok',
    vznik      INTEGER NOT NULL,
    od         INTEGER,                       -- kedy bol najatý
    mzda_cas   INTEGER,
    produkcia_cas INTEGER,
    zvysok     TEXT NOT NULL DEFAULT '{}',
    koniec     INTEGER,                       -- kedy odišiel / zomrel
    poznamka   TEXT
  );
  CREATE INDEX IF NOT EXISTS rekruti_stanica ON rekruti (stanica, stav);
  CREATE INDEX IF NOT EXISTS rekruti_hrac ON rekruti (hrac_id, stav);
`);
db.exec(`
  -- ---------- Cesty k moci (verzia 6) ----------
  -- Kompromitujúci materiál, ktorý hráč získal (pátraním alebo z tajomstiev NPC).
  CREATE TABLE IF NOT EXISTS moc_kompromaty (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    ciel    TEXT NOT NULL,                  -- 'npc:<id>' alebo 'hrac:<id>'
    sila    INTEGER NOT NULL,
    text    TEXT NOT NULL,
    cas     INTEGER NOT NULL,
    stav    TEXT NOT NULL DEFAULT 'ma' CHECK (stav IN ('ma', 'zverejneny', 'pouzity'))
  );
  -- Každý pokus o moc (pre ochranné lehoty a históriu).
  CREATE TABLE IF NOT EXISTS moc_ciny (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    typ     TEXT NOT NULL,
    ciel    TEXT,
    cas     INTEGER NOT NULL,
    vysledok TEXT
  );
  -- Tresty za zlyhané činy. Vyberá obeť; stav ide len dopredu.
  CREATE TABLE IF NOT EXISTS moc_tresty (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    cin     TEXT NOT NULL,
    obet    TEXT NOT NULL,                  -- kto vyberá trest
    cas     INTEGER NOT NULL,
    lehota  INTEGER NOT NULL,
    stav    TEXT NOT NULL DEFAULT 'caka' CHECK (stav IN ('caka', 'vykonany')),
    volba   TEXT,
    vysledok TEXT
  );
  CREATE TABLE IF NOT EXISTS moc_vyhnanstvo (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    do      INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, stanica)
  );
  CREATE TABLE IF NOT EXISTS moc_vazenie (
    hrac_id INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    do      INTEGER NOT NULL
  );
  -- Záväzky z vydierania: NPC alebo hráč musí podporovať vydierača (pri nástupníctve, v hlasovaní).
  CREATE TABLE IF NOT EXISTS moc_zavazky (
    kto     TEXT NOT NULL,
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica TEXT NOT NULL,
    do      INTEGER NOT NULL,
    PRIMARY KEY (kto, hrac_id, stanica)
  );
`);
db.exec(`
  -- ---------- Ríša (verzia 7) ----------
  -- Ríša patrí hlavnej stanici: kto vedie hlavnú stanicu, vedie celú ríšu (vždy jeden vodca).
  CREATE TABLE IF NOT EXISTS rise (
    hlavna   TEXT PRIMARY KEY,
    nazov    TEXT NOT NULL,
    zalozena INTEGER NOT NULL
  );
  -- Členské stanice. Ich vodca (sprava_funkcie 'vodca') je správca.
  CREATE TABLE IF NOT EXISTS rise_stanice (
    stanica    TEXT PRIMARY KEY,
    hlavna     TEXT NOT NULL REFERENCES rise(hlavna) ON DELETE CASCADE,
    sposob     TEXT NOT NULL,              -- pripojenie / prevzatie / obsadenie / politika
    od         INTEGER NOT NULL,
    odvod      INTEGER NOT NULL,
    lojalita   REAL NOT NULL,
    poctivost  INTEGER NOT NULL,
    ukradnute  INTEGER NOT NULL DEFAULT 0, -- koľko správca potajomky ukradol (odhalí kontrola)
    odhalene   INTEGER NOT NULL DEFAULT 0,
    den        INTEGER NOT NULL DEFAULT 0  -- posledný spracovaný deň (idempotencia)
  );
  CREATE TABLE IF NOT EXISTS rise_utoky (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    utocnik  TEXT NOT NULL,                -- hlavná stanica útočiacej ríše
    ciel     TEXT NOT NULL,
    cas      INTEGER NOT NULL,
    kedy     INTEGER NOT NULL,
    stav     TEXT NOT NULL DEFAULT 'ohlaseny' CHECK (stav IN ('ohlaseny', 'vyhra', 'prehra', 'zruseny')),
    priprava INTEGER NOT NULL DEFAULT 0,
    vysledok TEXT
  );
`);
// Občianstvo: domovská stanica hráča (môže byť iná, než kde práve je). Existujúcim postavám = kde sú.
if (!stlpce('postavy').includes('obcan')) {
  db.exec('ALTER TABLE postavy ADD COLUMN obcan TEXT');
  db.exec('ALTER TABLE postavy ADD COLUMN obcan_cas INTEGER NOT NULL DEFAULT 0');
  db.exec('UPDATE postavy SET obcan = stanica');
}
// ---------- Verzia 8: predmety môžu patriť aj NPC (jeden systém predmetov pre hráčov aj NPC) ----------
// Tabuľka predmety sa prestavia: hrac_id môže byť prázdne, ak predmet patrí NPC ('npc:<id>' / 'rekrut:<id>').
// Bezpečná migrácia: nová tabuľka, skopírovanie všetkých riadkov, výmena (v jednej transakcii).
if (!stlpce('predmety').includes('npc')) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`BEGIN;
    CREATE TABLE predmety_nove (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      hrac_id    INTEGER REFERENCES hraci(id) ON DELETE CASCADE,
      npc        TEXT,                          -- vlastník NPC: 'npc:<id>' alebo 'rekrut:<id>' (vtedy hrac_id je NULL)
      definicia  TEXT NOT NULL,
      miesto     TEXT NOT NULL CHECK (miesto IN ('batoh', 'sklad', 'vybava')),
      slot       TEXT,
      kvalita    TEXT NOT NULL DEFAULT 'bezne',
      zivotnost  INTEGER,
      mnozstvo   INTEGER NOT NULL DEFAULT 1 CHECK (mnozstvo > 0),
      stav       TEXT,
      nalez      TEXT,
      CHECK ((hrac_id IS NULL) != (npc IS NULL))
    );
    INSERT INTO predmety_nove (id, hrac_id, definicia, miesto, slot, kvalita, zivotnost, mnozstvo, stav, nalez)
      SELECT id, hrac_id, definicia, miesto, slot, kvalita, zivotnost, mnozstvo, stav, nalez FROM predmety;
    DROP TABLE predmety;
    ALTER TABLE predmety_nove RENAME TO predmety;
    CREATE INDEX IF NOT EXISTS predmety_hrac ON predmety (hrac_id, miesto);
    CREATE INDEX IF NOT EXISTS predmety_npc ON predmety (npc, miesto);
  COMMIT;`);
  db.exec('PRAGMA foreign_keys = ON');
}
db.exec(`
  -- Čo hráč vie o príbehu postavy inak než dôverou (klebety, osobný predmet).
  CREATE TABLE IF NOT EXISTS npc_poznatky (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    npc     TEXT NOT NULL,
    diel    TEXT NOT NULL,                   -- časť životopisu (predVojnou, katastrofa, …)
    zdroj   TEXT NOT NULL,
    cas     INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, npc, diel)
  );
`);
if (!stlpce('rekruti').includes('pribeh')) {
  db.exec("ALTER TABLE rekruti ADD COLUMN pribeh TEXT NOT NULL DEFAULT '{}'");
  db.exec('ALTER TABLE rekruti ADD COLUMN pribeh_odhalene INTEGER NOT NULL DEFAULT 0');
  db.exec('ALTER TABLE rekruti ADD COLUMN pribeh_cas INTEGER NOT NULL DEFAULT 0');
}
db.exec(`
  -- Obsadené stanice-kostry (verzia 9): kto ich osídlil a do ktorej ríše patria.
  CREATE TABLE IF NOT EXISTS stanice_obsadenie (
    stanica TEXT PRIMARY KEY,
    hrac_id INTEGER REFERENCES hraci(id) ON DELETE SET NULL,
    hlavna  TEXT NOT NULL,
    cas     INTEGER NOT NULL
  );
`);
db.exec(`
  -- Naverbovaní osadníci hráča (verzia 10): čakajú, kým s nimi osídli stanicu.
  CREATE TABLE IF NOT EXISTS hrac_osadnici (
    hrac_id INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    pocet   INTEGER NOT NULL DEFAULT 0 CHECK (pocet >= 0),
    od      INTEGER NOT NULL,                 -- odkedy čakajú (po dniCakania začnú odchádzať)
    cas     INTEGER NOT NULL                  -- posledný prepočet odchodov
  );
`);
db.exec(`
  -- Bežní obyvatelia staníc (verzia 12). Na začiatku sa naplnia z generátora (rovnakí ľudia ako predtým),
  -- potom žijú: odchádzajú, umierajú, sťahujú sa, prichádzajú noví, preberajú služby po mŕtvych postavách.
  CREATE TABLE IF NOT EXISTS obyvatelia (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    kod     TEXT NOT NULL UNIQUE,              -- 'andel:3' z generátora, 'rucne:ID' ručne pridaný, 'novy:N' prisťahovaný
    meno    TEXT NOT NULL,
    stanica TEXT,                              -- kde je teraz (osadník: kým ho hráč neusadí)
    domov   TEXT NOT NULL,                     -- odkiaľ pôvodne je
    stav    TEXT NOT NULL DEFAULT 'zivy' CHECK (stav IN ('zivy', 'osadnik', 'odisiel', 'mrtvy')),
    hrac_id INTEGER REFERENCES hraci(id) ON DELETE SET NULL,   -- osadník: komu patrí
    funkcia TEXT,                              -- prevzatá služba stanice (obchod, lekar)
    zdroj   TEXT NOT NULL,                     -- generator, rucne, pristahovany
    data    TEXT NOT NULL,                     -- vek, pohlavie, pôvod, povolanie, povaha, príbeh, veta, tajomstvo, portrét
    zaznamy TEXT NOT NULL DEFAULT '[]',        -- čo sa mu stalo odvtedy (presťahoval sa, prevzal službu…)
    od      INTEGER NOT NULL,
    koniec  INTEGER
  );
  CREATE INDEX IF NOT EXISTS obyvatelia_stanica ON obyvatelia (stanica, stav);
`);
// Zmena rekruta (verzia 11): denná alebo nočná (denný cyklus NPC).
if (!stlpce('rekruti').includes('zmena')) db.exec("ALTER TABLE rekruti ADD COLUMN zmena TEXT NOT NULL DEFAULT 'denna'");
// Členstvo hráča vo frakcii (verzia 13): najviac jedna frakcia, hodnosť sa počíta z reputácie.
db.exec(`
  CREATE TABLE IF NOT EXISTS frakcie_clenstvo (
    hrac_id INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    frakcia TEXT NOT NULL,
    od      INTEGER NOT NULL
  );
`);
// Radiácia a anomálie (verzia 14): ožiarenie postavy, artefakty ležiace v zónach, radiačné búrky, cooldowny artefaktov.
if (!stlpce('postavy').includes('radiacia')) {
  db.exec('ALTER TABLE postavy ADD COLUMN radiacia REAL NOT NULL DEFAULT 0');
  db.exec('ALTER TABLE postavy ADD COLUMN radiacia_cas INTEGER NOT NULL DEFAULT 0');
}
db.exec(`
  CREATE TABLE IF NOT EXISTS zony_artefakty (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    zona     TEXT NOT NULL,
    artefakt TEXT NOT NULL,
    vznik    INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS zony_artefakty_zona ON zony_artefakty (zona);
  CREATE TABLE IF NOT EXISTS zony_obnova (
    zona TEXT PRIMARY KEY,
    cas  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS burky (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    ohlasena  INTEGER NOT NULL,
    zaciatok  INTEGER NOT NULL,
    koniec    INTEGER NOT NULL,
    spracovana INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS artefakty_objavene (
    hrac_id  INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    artefakt TEXT NOT NULL,
    cas      INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, artefakt)
  );
  CREATE TABLE IF NOT EXISTS artefakty_cd (
    hrac_id    INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    schopnost  TEXT NOT NULL,
    do_casu    INTEGER NOT NULL,
    PRIMARY KEY (hrac_id, schopnost)
  );
`);
// Mapa a mriežka staníc (verzia 15): vlastné značky hráča na mape metra, poloha stavieb na mriežke stanice (−1 = predvolená).
db.exec(`
  CREATE TABLE IF NOT EXISTS mapa_znacky (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    x         REAL NOT NULL,
    y         REAL NOT NULL,
    ikona     TEXT NOT NULL,
    text      TEXT NOT NULL DEFAULT '',
    vytvorene INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mapa_znacky_hrac ON mapa_znacky (hrac_id);
`);
if (!stlpce('sprava_stavby').includes('x')) {
  db.exec('ALTER TABLE sprava_stavby ADD COLUMN x INTEGER NOT NULL DEFAULT -1');
  db.exec('ALTER TABLE sprava_stavby ADD COLUMN y INTEGER NOT NULL DEFAULT -1');
}
// Úkryty v tuneloch (verzia 16): úkryt hráča v odbočke tunela a jeho skrýša (predmety s miesto = 'ukryt').
// Tabuľka predmety má CHECK na miesto – SQLite ho nevie zmeniť, preto sa tabuľka bezpečne prestaví (kópia v transakcii).
if (!db.prepare("SELECT sql FROM sqlite_master WHERE name = 'predmety'").get().sql.includes("'ukryt'")) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    // Nová tabuľka = presne doterajšia definícia, len s 'ukryt' v zozname povolených miest.
    const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'predmety'").get().sql
      .replace("('batoh', 'sklad', 'vybava')", "('batoh', 'sklad', 'vybava', 'ukryt')")
      .replace(/^CREATE TABLE "?predmety"?/, 'CREATE TABLE predmety_nove');
    const st = stlpce('predmety').join(', ');
    db.exec(`${sql};
      INSERT INTO predmety_nove (${st}) SELECT ${st} FROM predmety;
      DROP TABLE predmety;
      ALTER TABLE predmety_nove RENAME TO predmety;
      CREATE INDEX IF NOT EXISTS predmety_hrac ON predmety (hrac_id, miesto);
      CREATE INDEX IF NOT EXISTS predmety_npc ON predmety (npc, miesto);`);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  db.exec('PRAGMA foreign_keys = ON');
}
db.exec(`
  CREATE TABLE IF NOT EXISTS ukryty (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id     INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    z           TEXT NOT NULL,             -- úsek tunela (stanica, stanica)
    do_stanice  TEXT NOT NULL,
    rozlozenie  TEXT NOT NULL,             -- ID rozloženia miestnosti (data/miestnosti.json)
    nazov       TEXT NOT NULL,
    uroven      INTEGER NOT NULL DEFAULT 1,
    vytvorene   INTEGER NOT NULL,
    navsteva    INTEGER NOT NULL,          -- posledná návšteva (od nej sa počíta riziko vykradnutia)
    odpocinok   INTEGER NOT NULL DEFAULT 0 -- kedy sa naposledy oddychovalo (cooldown)
  );
  CREATE INDEX IF NOT EXISTS ukryty_hrac ON ukryty (hrac_id);
`);
// Vybavenie úkrytov a príspevky frakciám (verzia 17).
db.exec(`
  CREATE TABLE IF NOT EXISTS ukryt_vybavenie (
    ukryt_id INTEGER NOT NULL REFERENCES ukryty(id) ON DELETE CASCADE,
    kus      TEXT NOT NULL,
    uroven   INTEGER NOT NULL DEFAULT 1,
    x        INTEGER NOT NULL,
    y        INTEGER NOT NULL,
    PRIMARY KEY (ukryt_id, kus)
  );
  CREATE TABLE IF NOT EXISTS frakcie_dary (
    hrac_id INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    frakcia TEXT NOT NULL,
    den     INTEGER NOT NULL,
    rep     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (hrac_id, frakcia, den)
  );
`);
// Skrýše na staniciach (verzia 18): veci v sklade ležia na konkrétnej stanici (predmety.stanica).
// Doterajší spoločný sklad sa presunie na domovskú stanicu hráča (tam má ako občan sklad zadarmo).
if (!stlpce('predmety').includes('stanica')) {
  db.exec('BEGIN');
  try {
    db.exec('ALTER TABLE predmety ADD COLUMN stanica TEXT');
    db.exec(`UPDATE predmety SET stanica = (SELECT COALESCE(p.obcan, p.stanica) FROM postavy p WHERE p.hrac_id = predmety.hrac_id)
      WHERE miesto = 'sklad' AND hrac_id IS NOT NULL`);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
db.exec(`
  CREATE TABLE IF NOT EXISTS skryse (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    hrac_id   INTEGER NOT NULL REFERENCES hraci(id) ON DELETE CASCADE,
    stanica   TEXT NOT NULL,
    typ       TEXT NOT NULL CHECK (typ IN ('bar', 'umyvaren', 'bedna')),
    uroven    INTEGER NOT NULL DEFAULT 1,     -- bedňa: úroveň (data/pravidla/skryse.json)
    plati_do  INTEGER,                        -- nájom: dokedy je zaplatené (NULL = kúpené natrvalo)
    vytvorene INTEGER NOT NULL,
    navsteva  INTEGER NOT NULL,               -- bedňa: posledná návšteva (od nej sa počíta riziko vykradnutia)
    UNIQUE (hrac_id, stanica, typ)
  );
  -- Ako stanica prenajíma skrýše a nocľah (nastavuje vodca / zástupca / správca ekonomiky). Bez riadku platí predvolené.
  CREATE TABLE IF NOT EXISTS skryse_ponuky (
    stanica TEXT NOT NULL,
    typ     TEXT NOT NULL CHECK (typ IN ('bar', 'umyvaren', 'nocleh')),
    platba  TEXT NOT NULL DEFAULT 'jednorazovo',
    cena    INTEGER NOT NULL,
    PRIMARY KEY (stanica, typ)
  );
  CREATE TABLE IF NOT EXISTS nocleh (
    hrac_id INTEGER PRIMARY KEY REFERENCES hraci(id) ON DELETE CASCADE,
    cas     INTEGER NOT NULL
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
