# Roadmap – poradie práce

Pravidlo: **etapa je hotová, až keď sa dá odohrať a všetky body „Hotové, keď“ platia.** Až potom ďalšia etapa. Po každej etape: test funkčnosti, oprava chýb, kontrola prepojenia s ostatnými systémami, kontrola multiplayer synchronizácie, kontrola rozhrania na PC aj mobile.

Označuj stav: `[ ]` nezačaté, `[~]` rozpracované, `[x]` hotové.

---

## Etapa 0 – Analýza a základ

- [x] Analyzuj existujúci projekt: technológie, frontend, backend, databáza, autentifikácia, multiplayer, dátové modely, herné mechaniky, rozhranie. Výsledok zapíš do `docs/ARCHITECTURE.md`.
- [x] Ak projekt nemá základ, navrhni technológie (jednoduché, lacné, vhodné pre začiatočníka) a nechaj autora potvrdiť.
- [x] Porovnaj existujúci stav s `docs/GAME_DESIGN.md`. Spíš, čo zostáva, čo treba rozšíriť a čo treba bezpečne migrovať.
- [x] Priprav: registráciu a prihlásenie, serverový herný čas, systém naplánovaných aktivít (idempotentné spracovanie), serverový generátor hodov D20 s logom, dátové súbory (predmety, stanice, nepriatelia).
- [x] Testovacie prostredie a prvé automatické testy (D20, idempotencia aktivít).

**Hotové, keď:** hráč sa zaregistruje, prihlási a server vie spracovať časovanú aktivitu aj po odpojení hráča bez dvojitej odmeny.

## Etapa 1 – Základ RPG (prvý hrateľný prototyp)

- [x] Tvorba postavy: meno, portrét, predvojnový život, 3 udalosti z prvých rokov, povolanie (Vojak, Technik, Medik, Stalker), rozdelenie atribútov.
- [x] Atribúty, odvodené štatistiky, skilly, levelovanie a XP z viacerých činností.
- [x] Strom schopností pre 4 povolania (aspoň prvé 2 stupne každej vetvy).
- [x] Inventár s hmotnosťou, sloty vybavenia, kvalita, životnosť, ~30 predmetov.
- [x] Jedna stanica (Anděl alebo Florenc) s obchodníkom (kúpa/predaj za náboje).
- [x] Prieskum okolia stanice (časovaný, bežné suroviny, 1 udalosť s voľbou a D20 testom).
- [x] Obrazovky: STANICA, POSTAVA, INVENTÁR, PRIESKUM, MENU, spodná lišta na mobile. (MAPA sa ukáže až s cestovaním v etape 5, aby nebolo nefunkčné tlačidlo.)

Stav 2026-12-21: **hotové** (overené testami, simuláciou a prechodom v prehliadači na mobile aj PC). Navyše oproti plánu: ťahový boj s D20 (časť etapy 4) a 4 štartovacie stanice.

**Hotové, keď:** nový hráč si vytvorí postavu, ide na prieskum, nájde suroviny, predá ich, kúpi lepšiu zbraň, vybaví sa a postúpi na level 2 – na mobile aj PC.

## Etapa 2 – NPC

- [x] Generátor bežných obyvateľov (seed podľa stanice, kontrola duplicít). Unikátne postavy sú ručne napísané (35). Pozri `docs/NPC.md`.
- [x] 6–8 kľúčových NPC na každej štartovacej stanici + 7 vzdialených (bunker, Metro 2, ďalšie stanice).
- [~] Vzťahy (−100 až +100, spomienky), nálada, rozhovory s témami podľa dôvery. *(D20 vo vyjednávaní chýba)*
- [x] Osobné úlohy NPC (28, s voľbami a rôznymi koncami).
- [x] Verbovanie s požiadavkami, strop 3, mzda, pracoviská s produkciou, spoločník na prieskume.
- [x] Simulácia stanice po cykloch (spotreba, morálka, drobné udalosti) – v hernom čase (6× rýchlejšie).
- [x] Denný cyklus NPC: spánok, jedlo, práca, oddych, otváracie hodiny, návštevy vzdialených postáv, nočné zmeny rekrutov. Pozri `docs/NPC.md`.

**Hotové, keď:** hráč si s NPC vybuduje vzťah, splní jeho úlohu, naverbuje ho, vybaví ho a NPC odíde, ak mu hráč dlhodobo neplatí.

## Etapa 3 – Skupiny

- [ ] Skupina hráčov a NPC (max 8), roly, skupinový sklad s právami.
- [ ] Pozvanie iného hráča, odchod, vylúčenie.
- [ ] Formácia.
- [ ] Prideľovanie úloh a vybavenia.
- [ ] Bonus pre samotára.

**Hotové, keď:** dvaja hráči s NPC vytvoria skupinu, zdieľajú sklad a nastavia formáciu.

## Etapa 4 – Boj

- [ ] Ťahový boj: iniciatíva, 2 AB, akcie, pásma vzdialenosti, krytie, munícia, opotrebovanie.
- [ ] Automatický boj s taktikami a záznamom.
- [ ] Prostredie (tma, hluk), stavy (krvácanie, otrava, strach), zranenia po boji.
- [ ] 8–10 nepriateľov s odolnosťami a slabinami, 1 boss s 2 fázami.
- [ ] Bestiár (odomykanie záznamov).
- [ ] Testy bojových výpočtov.

**Hotové, keď:** hráč so skupinou odohrá ručný aj automatický boj na mobile do 3 minút a výsledok je rovnaký na všetkých zariadeniach.

## Etapa 5 – Prieskum, výpravy, cestovanie

- [ ] Výpravy ako séria uzlov (udalosť, stretnutie, miestnosť, odpočinok, cieľ), pozastavenie pri voľbe, notifikácia, predvolená taktika.
- [ ] Typy výprav (začni Krátka, Zásobovacia, Prieskumná, Bojová).
- [ ] Zásoby, stamina, survival stavy na výprave, nosnosť.
- [x] Špeciálne lokácie s loot tabuľkami, požiadavkami na prístup (zámky, skryté miesta) a obnovou. *(nebezpečenstvo podľa lokality ešte chýba)*
- [ ] Cestovanie medzi stanicami (úseky, náhodné udalosti) – oddelené rozhranie.
- [x] Všetkých 58 staníc liniek A, B, C (4 hotové, 54 kostier na dokončenie), cestovanie po linkách, obsadzovanie opustených staníc – `docs/STANICE.md`.
- [x] Inventár a vybavenie NPC, hráč ich spravuje (spoločníci, rekruti).
- [ ] Denné úlohy.

**Hotové, keď:** hráč naplánuje výpravu, odíde z hry, dostane notifikáciu o voľbe, vráti sa s korisťou a potom docestuje na inú stanicu s inou ponukou.

## Looting systém (2026-12-21) – hotové
- [x] Databáza 167 predmetov v 8 súboroch: pôvod, 6 rarít, stav, príbeh, výrobca, hodnoty (obchodná, zberateľská, výrobná, strategická).
- [x] 20 typov lokalít, generátor koristi, spoločné vyčerpanie miest, unikáty s limitom, kronika vzácnych nálezov.
- [x] Jedlo a lieky podľa stavu (otrava, účinnosť), zasekávanie zbraní, objem batohu, korisť z výbavy banditov.
- [x] UI: filtre inventára, karta s príbehom, výber miesta prieskumu, dielňa, zberateľ, kronika.
- [x] Admin nástroj `npm run korist`, testy (`test/loot.test.js`).
- [ ] Neskôr: smäd/hlad a trvanlivosť v čase, radiácia a filtre na povrchu, obchodník s obmedzeným skladom, trhovisko medzi hráčmi.

## Etapa 6 – Ekonomika

- [~] Výroba: recepty, náradie, úroveň dielne, hod k20 a kvalita, technické plány, recyklácia, vlastné opravy. *(čas výroby a profesie NPC chýbajú)*
- [ ] Pracoviská s NPC a produkciou, strop skladu.
- [x] Ceny podľa stavu predmetu, dopytu stanice a frakcie a nasýtenia trhu; zberateľ.
- [ ] Trhovisko medzi hráčmi s poplatkom a ochranou, pošta.
- [ ] Testy transakcií a duplikácie predmetov.

**Hotové, keď:** hráč naverbuje mechanika, pridelí ho do dielne, mechanik vyrába z dodaných surovín a hráč výrobky predá na trhovisku inému hráčovi bez možnosti duplikácie.

## Etapa 7 – Stanice

- [x] Správa stanice (2026-12-21, `docs/SPRAVA.md`): hodnoty, zásoby, rozpočet, obyvatelia v skupinách, migrácia, 12 stavieb po 3 úrovniach, rozhodovacie udalosti, rada a vodca, zákony s hlasovaním, ústava, diplomacia medzi stanicami, história.
- [ ] Prenájom priestoru pre hráča bez frakcie.
- [~] Dynamické udalosti (17 udalostí stanice) – Spravodajstvo zatiaľ nie.
- [ ] Ďalšie povolania: Obchodník, Lovec.

## Etapa 8 – Frakcie

- [x] Frakčný systém (2026-12-21): 6 veľkých a 13 menších frakcií s vládou, nástupníctvom, tajomstvami, vzťahmi, hrozbami a sprisahaniami; reputácia hráča s úrovňami; prehľad v Menu. Územia zatiaľ nie (doplní autor). Pozri `docs/FRAKCIE.md`.

- [ ] Slide FRAKCIE: založenie, znak, ideológia, hodnosti a práva, pokladnica.
- [ ] NPC frakcie s jednoduchou AI.
- [~] Diplomacia, zmluvy, zákony, hlasovanie – hotové na úrovni staníc; frakcie (viac staníc) na to nadviažu.
- [ ] Frakčné vojny s pravidlami (ohlásenie, časové okná, ochrana), obliehanie, dobývanie staníc.
- [ ] Ďalšie povolania: Veliteľ, Infiltrátor (špionáž, sabotáž).

- [x] Cesty k moci (výzva, škandál, vydieranie, prevrat, atentát, tresty) a ríša viacerých staníc (správcovia, pripojenie, prevzatie, útok, odtrhnutie) – 2026-12-21.

## Etapa 9 – Herný svet

- [ ] Všetky stanice liniek A, B, C s identitou podľa `GAME_DESIGN.md` §23.
- [ ] Nedostavaná linka D.
- [ ] Bunkre.
- [ ] Metro 2 (prístup, lokácie, bossovia, príbehové tajomstvá).
- [ ] Hlavná príbehová línia, výskum.

## Etapa 10 – Multiplayer a endgame

- [ ] Aréna, súboje skupín, rebríčky.
- [ ] Konvoje a ich prepadávanie, spoločné boss výpravy, spoločné kontrakty.
- [ ] Aukcie, týždenné kontrakty.
- [ ] Sezóny a sezónne udalosti.
- [ ] Úspechy, tituly, zberateľstvo, zvieratá, denník, knižnica máp.
- [ ] Ochrana proti podvádzaniu: audit, rate limity, záťažové testy.
