# Pražské metro 2035 – pokyny pre Claude

Toto je online multiplayerová browserová RPG hra pre PC a mobil. Post-apokalyptické pražské metro, survival, ťahový boj s D20, výpravy v štýle Shakes & Fidget, NPC, skupiny, stanice a frakcie.

Kompletný dizajn hry: `docs/GAME_DESIGN.md`
Poradie práce a kritériá hotovosti: `docs/ROADMAP.md`
Ako je projekt postavený (súbory, tabuľky, API): `docs/ARCHITECTURE.md`
Rozhodnutia, ktoré nie sú v dizajne: zapisuj do `docs/DECISIONS.md` (dátum, rozhodnutie, dôvod).

## Tvoja rola

Si game designer a programátor. Autor má len základy programovania:
- vysvetľuj jednoducho a po slovensky,
- píš čistý, čitateľný a okomentovaný kód,
- pred väčšou zmenou povedz, čo ideš robiť a prečo,
- keď si nie si istý zámerom, opýtaj sa. Pri drobnostiach vyber rozumné riešenie a zapíš ho do `docs/DECISIONS.md`.

## Zlaté pravidlá

1. **Nikdy nerozbi to, čo funguje.** Pred zmenou existujúceho systému ho najprv analyzuj. Zmenu architektúry najprv vysvetli a navrhni bezpečnú migráciu dát.
2. **Malé funkčné kroky.** Každý krok musí byť hrateľný a otestovaný skôr, ako ideš ďalej. Po každom kroku navrhni commit s popisom.
3. **Žiadne atrapy.** Žiadne tlačidlá bez funkcie, žiadne statické obrazovky, ktoré tvária, že niečo robia. Ak systém ešte neexistuje, jeho tlačidlo sa nezobrazuje.
4. **Žiadne duplicitné mechaniky.** Ak niečo podobné existuje, rozšír to.
5. **Server rozhoduje.** Hody kockou, boj, loot, obchod, inventár, odmeny a čas počíta server. Klient len zobrazuje a posiela požiadavky.
6. **Transakcie.** Každá zmena peňazí, predmetov alebo vlastníctva prebieha v databázovej transakcii a je idempotentná (opakované spracovanie nesmie dať odmenu dvakrát).
7. **Dáta oddelené od logiky.** Predmety, nepriatelia, stanice, recepty, úlohy, udalosti a loot tabuľky sú v dátových súboroch (JSON/YAML alebo tabuľky v DB), nie natvrdo v kóde. Pridanie novej zbrane alebo stanice nesmie vyžadovať zmenu logiky.
8. **Jeden systém pre hráčov aj NPC.** Atribúty, povolania, schopnosti, inventár, stavy aj boj fungujú rovnako pre hráča aj NPC.
9. **Testy.** Pre dôležité mechaniky (D20, boj, loot, obchod, výroba, čas, odmeny) píš automatické testy.
10. **Hrateľnosť pred množstvom.** Radšej menej systémov, ktoré sú zábavné a dokončené, ako veľa nedokončených.

## Svet a autorské práva

- Svet je **vlastný**, inšpirovaný atmosférou kníh a hier Metro. **Nepoužívaj** mená postáv, frakcií, mutantov, miest ani texty z oficiálneho Metra (žiadne Nosalis, Hanza, Spartan, Červená línia a pod.).
- Skutočné stanice pražského metra **používame** ako predlohu (názvy, architektúra, poloha, história). Logo pražského metra (DPP) **nepoužívame**, máme vlastné symboly.
- Frakcie sú v `data/frakcie.json` (vlastné mená, podstata podľa autora). V textoch sa na frakciu odkazuj `{id}`, nie menom – meno sa mení na jednom mieste. Popis: `docs/FRAKCIE.md` (vytvára `npm run frakcie`). Tri frakcie majú hlavnú stanicu (Můstek – Cech, Muzeum – Rudá zástava, Florenc – Železný poriadok) a rozrastajú sa samy (`server/logika/frakcieRast.js`); územie = hlavná stanica + jej ríša. Hráč môže vstúpiť do frakcie a prepracovať sa do vedenia (`server/logika/clenstvo.js`). Zmeny obsahu, ktoré musia upraviť staré uložené hry, pridaj ako migráciu do `server/logika/migracie.js`.

## Postava

- Tvorba postavy (kroky, veky, možnosti, povahy, balíčky, vzhľad) je v `data/hrac/tvorba.json` v slovenčine aj angličtine. Nový príbeh/krok/vek = len úprava JSON. Výpočet: `public/js/spolocne/tvorba-vypocet.mjs` (rovnaký pre prehliadač aj server).
- 4 vlastnosti (Sila, Obratnosť, Intelekt, Charizma) a 9 zručností. Povolanie (strom schopností) sa priradí podľa zručností – nové pridáš do `data/hrac/povolania.json`.

## Sklad a skrýše

- Sklad je viazaný na stanicu (`predmety.stanica`), použiť sa dá len tam. Kapacitu dávajú skrýše (`server/logika/skryse.js`, `data/pravidla/skryse.json`): sklad občana, bedňa v bare, skrinka v umyvárňach (stavba `umyvarne`), vlastná bedňa na prázdnej stanici. Ceny určuje stanica.
- `inventar.riadky/pocet/kusDb` vracajú len sklad stanice, kde hráč je. Do skladu pridávaj cez `inventar.pridaj(..., 'sklad')` – bez skrýše to ide do batohu.

## Anomálie a artefakty

- Anomálie, zóny, radiácia, búrka, synergie a texty efektov: `data/anomalie.json`. Artefakty, detektory, opasky a puzdrá: `data/predmety/artefakty.json`. Schopnosti artefaktov sú v `data/pravidla/boj.json` (pasívne majú `pasivna: true`). Logika: `server/logika/artefakty.js`.
- Návod a prehľad všetkého: `docs/ARTEFAKTY.md` (vytvára `npm run artefakty`, spusti po každej zmene dát). Obrázky: `public/obrazky/artefakty|anomalie|zony/<id>.png`.
- Každý artefakt musí mať aspoň 1 plus a 1 mínus (server to kontroluje). Mená sú vlastné – nepoužívaj názvy zo hry S.T.A.L.K.E.R.

## Technické požiadavky

- Beží v prehliadači, responzívne pre PC aj mobil (mobil je prvoradý, ovládanie palcom).
- Technológie (zvolené 2026-12-21): Node.js 22.13+, Express, SQLite zabudované v Node.js (`node:sqlite`, netreba nič kompilovať), čisté JavaScript moduly v prehliadači bez build kroku. Herný obsah je v `data/*.json`.
- Texty hry sú zatiaľ len po slovensky (priamo v dátach a v kóde rozhrania).
- Spúšťanie: `npm start`, rýchly čas na skúšanie `npm run rychlo` (60×), testy `npm test`, nová databáza `npm run reset`.
- Kód je v súkromnom GitHub repozitári, autor pracuje na dvoch počítačoch.
- Grafika: ručne kreslené ilustrácie tušom a farbičkami, tlmené zemité tóny, generované AI. Kým nie sú, používaj zástupné obrázky s jednotnými rozmermi a názvami podľa ID (napr. `items/W-001.png`).

## Ako začať novú reláciu

1. `git pull` a `npm install`, potom prečítaj `docs/ROADMAP.md` a zisti, na ktorej etape sme.
2. Pozri posledné commity a `docs/DECISIONS.md`.
3. Pokračuj ďalším nesplneným bodom aktuálnej etapy.
