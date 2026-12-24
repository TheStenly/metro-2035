# Architektúra

Stav: 2026-12-21, etapa 1 + looting systém. Jednoduchý monolit: jeden Node.js server, jedna SQLite databáza, statický klient.

## Priečinky
| Kde | Čo |
|---|---|
| `server/index.js` | spustenie (Express, statické súbory, API) |
| `server/db.js` | databáza, tabuľky, verzia (migrácie), `db.transakcia()` |
| `server/data.js` | načíta `data/*.json` a **skontroluje** ich (pri chybe sa server nespustí a povie, kde je chyba) |
| `server/auth.js` | registrácia/prihlásenie: bcrypt hash hesla, token v hlavičke `Authorization: Bearer` |
| `server/routes/api.js` | všetky API adresy, každá akcia vráti `{ ok, stav }` alebo `{ chyba }` |
| `server/logika/` | pravidlá hry (nižšie) |
| `data/` | všetok herný obsah a čísla (JSON, každý súbor má `_poznamka`) |
| `public/` | prehliadač: `index.html`, `css/style.css`, `js/main.js` + `js/obrazovky/*.js` |
| `test/` | automatické testy (`node --test`, dočasná databáza) |

## Logika (`server/logika/`)
| Modul | Zodpovednosť |
|---|---|
| `cas.js` | herný čas a zrýchlenie (`METRO_RYCHLOST`) |
| `kocky.js` | k20 (crypto), 5 výsledkov, šance, log hodov |
| `postava.js` | tvorba postavy, atribúty a modifikátory, bonusy (povolanie + rys + výbava), odvodené štatistiky, úrovne, skilly, regenerácia |
| `inventar.js` | predmety (stohovateľné po stavoch / kusy s kvalitou a životnosťou), batoh (váha + objem), sklad, výbava, hodnoty predmetu |
| `loot.js` | generátor koristi podľa lokality, rarity, pôvodu a vyčerpania; stav predmetu; limit unikátov; kronika vzácnych nálezov |
| `pouzitie.js` | jedlo a lieky: účinnosť podľa stavu, riziko otravy |
| `obchod.js` | nákup, predaj, dopyt stanice a frakcie, nasýtenie trhu, zberateľ, opravy, ošetrovňa |
| `vyroba.js` | recepty (náradie, dielňa, hod k20), technické plány, rozoberanie na suroviny, vlastné opravy |
| `../zaloha.js` | záloha databázy do súkromného GitHub repozitára (obnova pri štarte, ukladanie každé 3 min, po registrácii a pri vypnutí); zapína sa `ZALOHA_GITHUB_TOKEN` + `ZALOHA_GITHUB_REPO` |
| `skryse.js` | skrýše na staniciach: sklad občana, bedňa v bare a skrinka v umyvárňach (cena a platba podľa stanice, nájom, zhabanie), vlastná bedňa na prázdnej stanici (vykradnutie), nocľah; kapacita skladu (kg) na stanici. Tabuľky `skryse`, `skryse_ponuky`, `nocleh`, stĺpec `predmety.stanica` (DB v18). API `/skryse/prenajmi|nocleh|bedna|nastav` |
| `vyprava.js` | výprava = prieskum na ťahovej mape: generátor mapy (miestnosti, chodby, kryty, voda, anomálie, schránky, udalosť, spiaci nepriatelia), hmla vojny, viditeľnosť a kryt, voľný pohyb → boj na ťahy (pohyb + akčné body, akcie z `boj.vykonaj`, nepriatelia sa hýbu po mriežke), limit 3× za hodinu, odchod cez vchod / porážka cez `prieskum.dokonci` / `boj.ukonci`. Stav je v aktivite (`stav` taktika / udalost). API `POST /prieskum/akcia` |
| `prieskum.js` | prieskum (spoločné časti): miesta (skryté, zamknuté), vyčerpanie, udalosti, dokončenie; stará časovaná verzia `zacniCasovany` len pre rozbehnuté prieskumy – miesta (skryté, zamknuté), spoločné vyčerpanie, korisť z generátora, udalosti, boj, idempotentné dokončenie |
| `boj.js` | ťahový boj: pásma, krytie, akčné body, schopnosti, AI nepriateľov, automatický boj, korisť |
| `npc.js` | unikátne NPC: vzťahy, nálada, rozhovory, dary, osobné úlohy, verbovanie a práca, smrť a následky, profil (len objavené informácie) |
| `obyvatelia.js` | generátor bežných obyvateľov stanice (semienko podľa stanice, bez duplicít) |
| `sprava.js` | správa stanice: hodnoty, zásoby, obyvatelia, zákony a hlasovanie, rada a funkcie, stavby, udalosti, diplomacia; účinky na obchod, cesty a dane (podrobne `docs/SPRAVA.md`) |
| `cesta.js` | cestovanie tunelom po bodoch (`data/pravidla/cesta.json`): tichý úsek, nález, odbočka, udalosť, stretnutie; boj cez boj.js, príchod len raz; mapa metra (`data/stanice/mapa.json`) |
| `miestnost.js` | odbočka v tuneli ako malá mriežka podľa rozloženia z `data/miestnosti.json`: hmla, chôdza (server overuje trasu), schránky, stráže, miesto na úkryt |
| `ukryt.js` | úkryt hráča v tuneli (`data/pravidla/ukryt.json`, tabuľky `ukryty`, `ukryt_vybavenie`): stavba, vybavenie na mriežke, odpočinok, skrýša (predmety s miesto = 'ukryt'), vylepšenie, vykradnutie, opustenie |
| `mapa.js` | priestory frakcií na staniciach; vlastné značky hráča na mape (tabuľka `mapa_znacky`), vrstvy mapy (čo je na stanici), priestory stanice pre mriežku a poloha stavieb (`sprava_stavby.x/y`) |
| `public/js/spolocne/stanica-mriezka.mjs` | rozloženie stanice na mriežke – spoločné pre prehliadač aj server |

## Databáza (SQLite, `hra.db`)
`hraci`, `relacie`, `postavy` (atribúty, skilly, schopnosti ako JSON), `predmety`, `reputacia`, `aktivity` (prieskum: stav prebieha → udalost → boj → hotova), `miesta` (vyčerpanie miest – spoločné pre všetkých), `objavy` (skryté miesta, ktoré hráč pozná), `unikaty` (počet unikátov vo svete), `nalezy` (kronika vzácnych nálezov), `trh` (nasýtenie trhu na stanici), `recepty` (naučené plány), `zony` (stará tabuľka z verzie 1, už sa nepoužíva), `boje` (stav boja ako JSON), `hody` (log k20), `dennik`, NPC: `npc_stav` (spoločné pre svet), `npc_vztahy`, `npc_tajomstva`, `npc_ulohy` (každý hráč vlastné), `npc_spolocnici`, `svet_historia`. Podrobne v `docs/NPC.md`. Správa staníc (verzia 4): `sprava_stanice`, `sprava_zakony`, `sprava_funkcie`, `sprava_rada`, `sprava_navrhy`, `sprava_hlasy`, `sprava_stavby`, `sprava_udalosti`, `sprava_historia`, `sprava_vztahy`, `sprava_dohody`, `sprava_vplyv`; `postavy.obcan` = domovská stanica.

## Pravidlá, ktoré platia všade
- **Server je sudca.** Klient posiela len „čo chcem urobiť“. Hody, boj, korisť, ceny a čas počíta server.
- **Transakcie a idempotencia.** Aktivita mení stav len dopredu v transakcii, preto sa odmena nedá vybrať dvakrát. Peniaze sa odpočítavajú podmienkou `naboje >= cena`.
- **Obsah v dátach.** Nový predmet, nepriateľ, udalosť alebo stanica = úprava JSON, nie kódu.
- **Čas beží aj bez hráča.** Prieskum má čas konca uložený v DB, regenerácia sa dopočíta pri ďalšom načítaní.

## Looting – ako pridať obsah
- **Nový predmet:** dopíš ho do súboru v `data/predmety/` (alebo vytvor nový súbor – načíta sa sám). Povinné: `id, nazov, kategoria, povod, rarita, cena, vaha, objem`, pre nestohovateľné `zivotnost`. Pole `lokality` určuje, kde padá častejšie (`lenLokality: true` = len tam). Nič iné netreba meniť – generátor ho začne dávať.
- **Nová lokalita:** `data/lokality.json` (váhy kategórií, rarít, pôvodu, počet nálezov, náboje). Miesto pri stanici: `stanice.json → prieskum.miesta` (`typ`, `vaha`, voliteľne `pristup` a `skryte`).
- **Recept:** `data/recepty.json`. Plán = dokument s poľom `plan`.
- **Kontrola:** `npm run korist -- report` ukáže, čo a ako často padá v každej lokalite. `npm run korist -- csv` exportuje predmety do Excelu.
- **Admin:** `npm run korist -- unikaty | nalezy | daj MENO PREDMET [POCET] | obnov`.

## NPC – ako pridať postavu
- **Nová unikátna postava:** dopíš ju do `data/npc/postavy.json` (vzor: ktorákoľvek existujúca). Server pri štarte skontroluje odkazy (stanica, predmety, iné postavy, úlohy) a duplicitné mená.
- **Bežní obyvatelia:** mená, povolania, povahy a vety v `data/npc/generator.json`.
- **Pravidlá** (vzťahy, dary, nálada, práce): `data/npc/pravidla.json`.

## Správa staníc – ako pridať obsah
Všetko je v `data/sprava/`: nový zákon = nová možnosť v `zakony.json`, nová stavba v `stavby.json`, nová udalosť v `udalosti.json`, nová stanica v `stanice.json`. Server pri štarte skontroluje názvy hodnôt, efektov, predmetov a zákonov.

## Obrázky – ako pridať
- Nastavenie kategórií: `data/obrazky.json`, logika `server/logika/obrazky.js`, API `GET /api/obrazky` (zoznam nahraných).
- Súbor `public/obrazky/<kategória>/<id>.webp|png|jpg` sa v hre ukáže sám, bez reštartu (zoznam sa obnovuje každých 5 min, server ho číta raz za minútu).
- V rozhraní: `ikonaPredmetu(x)`, `obr(kat, id, náhrada)`, `banner(url)`, `portret(p, veľkosť, [kat, id])` v `public/js/ui.js`. Keď obrázok chýba, ukáže sa náhrada.
- `npm run obrazky` vytvorí priečinky, `docs/OBRAZKY.md` a `docs/obrazky.csv` (čo chýba, rozmery, prompty).

## Multiplayer
Spoločný server a účty. Zdieľané sú už vyčerpanie miest prieskumu, nasýtenie trhu, limit unikátov a kronika vzácnych nálezov. Spoločné systémy (obchod medzi hráčmi, skupiny, frakcie, PvP) prídu v etapách 3, 6, 8 a 10.
