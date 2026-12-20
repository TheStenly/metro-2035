# Architektúra

Stav: 2026-12-21, koniec etapy 1. Jednoduchý monolit: jeden Node.js server, jedna SQLite databáza, statický klient.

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
| `inventar.js` | predmety (stohovateľné / kusy s kvalitou a životnosťou), batoh, sklad, výbava, nosnosť |
| `obchod.js` | nákup, predaj, opravy, ošetrovňa |
| `prieskum.js` | časovaný prieskum, korisť, udalosti s voľbou, napojenie na boj, idempotentné dokončenie |
| `boj.js` | ťahový boj: pásma, krytie, akčné body, schopnosti, AI nepriateľov, automatický boj, korisť |

## Databáza (SQLite, `hra.db`)
`hraci`, `relacie`, `postavy` (atribúty, skilly, schopnosti ako JSON), `predmety`, `reputacia`, `aktivity` (prieskum: stav prebieha → udalost → boj → hotova), `zony` (vyčerpanie), `boje` (stav boja ako JSON), `hody` (log k20), `dennik`.

## Pravidlá, ktoré platia všade
- **Server je sudca.** Klient posiela len „čo chcem urobiť“. Hody, boj, korisť, ceny a čas počíta server.
- **Transakcie a idempotencia.** Aktivita mení stav len dopredu v transakcii, preto sa odmena nedá vybrať dvakrát. Peniaze sa odpočítavajú podmienkou `naboje >= cena`.
- **Obsah v dátach.** Nový predmet, nepriateľ, udalosť alebo stanica = úprava JSON, nie kódu.
- **Čas beží aj bez hráča.** Prieskum má čas konca uložený v DB, regenerácia sa dopočíta pri ďalšom načítaní.

## Multiplayer
Zatiaľ len spoločný server a účty (každý hráč hrá vo svojom svete). Spoločné systémy (obchod medzi hráčmi, skupiny, frakcie, PvP) prídu v etapách 3, 6, 8 a 10.
