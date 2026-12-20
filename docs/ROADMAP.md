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

- [ ] Generátor NPC (seed, rysy, príbeh zo šablón, motivácia, potreby, odlišné skilly v rámci povolania).
- [ ] 5–8 kľúčových NPC na štartovacej stanici (ručne napísané).
- [ ] Vzťahy (−100 až +100, strach), rozhovory s voľbami a D20 testami.
- [ ] Osobné úlohy NPC (aspoň 3).
- [ ] Verbovanie s požiadavkami, strop počtu, udržiavanie (jedlo, voda, plat).
- [ ] Inventár a vybavenie NPC, hráč ich spravuje.
- [ ] Simulácia stanice po cykloch (spotreba, morálka, drobné udalosti).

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
- [ ] Špeciálne lokácie s loot tabuľkami, nebezpečenstvom, požiadavkami na prístup a obnovou.
- [ ] Cestovanie medzi stanicami (úseky, náhodné udalosti) – oddelené rozhranie.
- [ ] 3–4 štartovacie stanice prepojené na mape.
- [ ] Denné úlohy.

**Hotové, keď:** hráč naplánuje výpravu, odíde z hry, dostane notifikáciu o voľbe, vráti sa s korisťou a potom docestuje na inú stanicu s inou ponukou.

## Etapa 6 – Ekonomika

- [ ] Výroba: recepty, profesie, pracoviská, čas, kvalita podľa skillu a dielne, recyklácia, opravy.
- [ ] Pracoviská s NPC a produkciou, strop skladu.
- [ ] Ceny podľa stanice a stavu sveta.
- [ ] Trhovisko medzi hráčmi s poplatkom a ochranou, pošta.
- [ ] Testy transakcií a duplikácie predmetov.

**Hotové, keď:** hráč naverbuje mechanika, pridelí ho do dielne, mechanik vyrába z dodaných surovín a hráč výrobky predá na trhovisku inému hráčovi bez možnosti duplikácie.

## Etapa 7 – Stanice

- [ ] Budovy s úrovňami a údržbou, zdroje stanice, obyvatelia, spokojnosť a jej následky.
- [ ] Prenájom priestoru pre hráča bez frakcie.
- [ ] Dynamické udalosti a Spravodajstvo.
- [ ] Ďalšie povolania: Obchodník, Lovec.

## Etapa 8 – Frakcie

- [ ] Slide FRAKCIE: založenie, znak, ideológia, hodnosti a práva, pokladnica.
- [ ] NPC frakcie s jednoduchou AI.
- [ ] Diplomacia, zmluvy, zákony, hlasovanie.
- [ ] Frakčné vojny s pravidlami (ohlásenie, časové okná, ochrana), obliehanie, dobývanie staníc.
- [ ] Ďalšie povolania: Veliteľ, Infiltrátor (špionáž, sabotáž).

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
