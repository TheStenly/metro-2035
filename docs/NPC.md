# Unikátne NPC – architektúra a stav

Filozofia: NPC sú obyvatelia sveta, nie nástroje hráča. Majú vlastný príbeh, názory, náladu a pamäť.
Hráč ich môže ovplyvniť, ale neovláda ich.

Stav: ✅ hotové · 🟡 čiastočne · ⏳ čaká na implementáciu

## 1. Architektúra

| Časť | Kde | Čo robí |
|---|---|---|
| Unikátne postavy (35) | `data/npc/postavy.json` | Ručne napísané: identita, vzhľad, hlas, osobnosť, životopis, štatistiky, tajomstvá, vzťahy, denný režim, dialógy, úloha, verbovanie. |
| Pravidlá | `data/npc/pravidla.json` | Hranice vzťahov, dary, nálady, špecializácie, práce a produkcia, spoločníci. |
| Generátor obyvateľov | `data/npc/generator.json`, `server/logika/obyvatelia.js` | Bežní ľudia stanice (vždy tí istí, bez duplicít). Nenahrádzajú unikátne postavy. |
| Logika | `server/logika/npc.js` | Vzťahy, rozhovory, dary, úlohy, verbovanie, práca, smrť a následky, prehľady. |
| Cestovanie | `server/logika/cesta.js`, `data/stanice/spojenia.json` | Aby sa dalo stretnúť NPC na iných staniciach (zjednodušené, kým príde mapa). |
| Rozhranie | `public/js/obrazovky/ludia.js` | Sekcia **Ľudia**: katalóg s podsekciami a profil postavy. |

**Svet vs. hráč.** Stav postavy (živá/zranená/nezvestná/mŕtva, kde je, nálada, kto ju naverboval) je spoločný pre
celý svet. Vzťah, spomienky, odhalené tajomstvá a osobná úloha patria každému hráčovi zvlášť.

**Úrovne simulácie.**
- Plná: pri rozhovore, dare, úlohe, verbovaní – okamžite a v transakcii.
- Štatistická: nálada sa pri načítaní dopočíta podľa uplynutého času; produkcia a mzdy spoločníkov sa dopočítajú
  za uplynulé hodiny (ako regenerácia životov). Nič nebeží na pozadí, server je stále jediný, kto rozhoduje.
- Udalostná simulácia vzdialených staníc: ⏳.

## 2. Dátové modely (DB verzia 3)

| Tabuľka | Obsah |
|---|---|
| `npc_stav` | stav postavy vo svete, stanica, nálada, čas prepočtu, zranenie |
| `npc_vztahy` | hráč × NPC: hodnota −100 až 100, stretnutie, posledný rozhovor/dar, spomienky |
| `npc_tajomstva` | tajomstvá odomknuté úlohou |
| `npc_ulohy` | osobná úloha: krok, stav (len dopredu), koniec |
| `npc_spolocnici` | naverbované NPC – jedno NPC = jeden hráč (primárny kľúč), práca, produkcia, mzda |
| `svet_historia` | smrti, zmiznutia, konce úloh, verbovanie – vidia všetci |

Štatistiky, schopnosti, povolanie, osobnosť, rodiny, frakcia a denný režim sú v dátach (`postavy.json`), nie v DB –
menia sa len úpravou dát. Inventár a výstroj NPC: ⏳ (zatiaľ len charakteristické predmety v popise).

## 3.–10. Systémy

| # | Systém | Stav | Poznámka |
|---|---|---|---|
| 3 | Osobnosť a vzťahy | ✅ | 8 stupňov vzťahu (Nenávisť – Vernosť), spomienky s dôvodom zmeny, vzťahy medzi NPC (rodina, priateľstvo, rivalita…). Nálada (strach, stres, únava, morálka, spokojnosť) s návratom k základu podľa stanice. |
| 3 | Odhaľovanie informácií | ✅ | Životopis, povaha, politika a presné štatistiky sa odomykajú s dôverou; tajomstvá dôverou alebo úlohou. Neobjavené postavy nevidno. |
| 4 | Autonómne správanie | 🟡 | Denný režim (čo práve robí podľa pražského času), nálada podľa udalostí, spoločník odmietne dlhý prieskum pri strachu a odíde pri nízkej spokojnosti. Vlastné plány, cestovanie a rozhodnutia NPC: ⏳. |
| 5 | Verbovanie | ✅ | 10 verbovateľných postáv s podmienkami (vzťah, splnená úloha, náboje, mzda). Práca: sprievod, zber, dielňa, ošetrovňa, kuchyňa, prepustenie. Max 3 spoločníci. |
| 5 | Spoločník na prieskume | ✅ | Bonus podľa špecializácie, cestuje s hráčom, výhra/prehra mení morálku a strach, môže byť zranený. Plnohodnotný účastník ťahového boja: ⏳ (príde so skupinami, etapa 3). |
| 6 | Osobné úlohy | ✅ | 28 úloh: doniesť veci, zaplatiť, preskúmať miesto, prísť na stanicu, rozhovor s inou postavou, voľby s rôznym koncom (aj zlým). Odmena len raz. |
| 7 | Dialógy | 🟡 | Každá postava má vlastné pozdravy podľa vzťahu a témy odomykané dôverou, v češtine alebo slovenčine podľa pôvodu. Vyjednávanie a vyhrážky s hodom D20: ⏳. |
| 8 | Politická integrácia | 🟡 | Každá postava má politický smer, frakciu a postoj. Funkcie, hlasovanie, prebehnutie a povstania NPC: ⏳ (s politickým systémom). |
| 9 | UI profilu | ✅ | Sekcia Ľudia s 13 podsekciami, profil (portrét, vek, stanica, frakcia, povolanie, osobnosť, štatistiky, vzťah, životopis, stav, úloha, tajomstvá, vzťahy, spomienky). |
| 10 | Smrť a následky | ✅ | Smrť je trvalá a pre celý svet, nálada blízkych klesne, úlohy s postavou zlyhajú, spoločník zmizne, zápis do histórie sveta. Keď zomrie obchodník alebo lekár, službu prevezme horší náhradník; zberateľ náhradu nemá. Oživiť môže len správca hry (`npm run npc -- ozivit ID`). Zajatie a návrat po čase: ⏳. |

## Správa hry
`npm run npc -- zoznam | historia | ozivit ID | zabit ID`

## Tri úrovne NPC (zadanie „NPC, frakcie a politika“)
| Úroveň | Stav | Kde |
|---|---|---|
| A) Unikátne postavy | ✅ | 35 postáv v `data/npc/postavy.json` (vyššie). Správanie vodcov frakcií: etapa 3. |
| B) Obyvatelia | ✅ | Populácia je číslo v správe stanice (`sprava_stanice.obyvatelia`), jednotlivci sa negenerujú do DB. Pre atmosféru 6 obyvateľov na stanicu z generátora. Pod minimom (60 % počiatočnej) prichádzajú prisťahovalci. |
| C) Rekruti | ✅ | `server/logika/rekruti.js`, nastavenie `data/npc/rekruti.json`. Ponuka 3–6, cena, plat, lojalita, práca, odchod/krádež/prebehnutie. |
| Hodinová údržba | ✅ | `server/logika/udrzba.js` (spúšťa server). Správca: `npm run npc -- udrzba / doplnit / rekruti / limity / umrtia`. |

## Postavy

63 unikátnych postáv: Anděl 7, Můstek 10, Hlavní nádraží 8, Kačerov 6, Florenc 4, Muzeum 4, Náměstí Republiky 4, Vyšehrad 4, Pankrác 4, Smíchovské nádraží 2, Vltavská 2, Jiřího z Poděbrad 2 a 6 vzdialených (kryt CO pod Folimankou,
Metro 2, Vyšehrad, Dejvická, opustené stanice za Palmovkou, Smíchovské nádraží). Od 2026-12-22 je Florenc hlavná stanica Železného poriadku – pôvodní obyvatelia Florenca (Fanda, Kubát, Šimek…) odišli na Můstek k Cechu. 28 rôznych typov osobnosti.
Mená, frakcie a udalosti sú vymyslené, stanice sú skutočné. Vzdialené postavy zatiaľ len poznáš z rozprávania –
stretnúť ich pôjde, keď cestovanie dosiahne ich stanice.

## Výbava, schopnosti a príbeh každého NPC (2026-12-21)
| Časť | Stav | Kde |
|---|---|---|
| Vlastné veci | ✅ | Každá unikátna postava má výbavu, veci v batohu a **osobný predmet** s príbehom (`data/npc/postavy.json` → vybava, veci, osobnyPredmet; `data/predmety/osobne.json`). Rekruti dostanú výbavu podľa povolania (`data/npc/rekruti.json`). |
| Jeden systém predmetov | ✅ | Predmety NPC sú v tej istej tabuľke ako hráčove (vlastník `npc:<id>` / `rekrut:<id>`), DB verzia 8. |
| Hráč spravuje výbavu | ✅ | Svojim ľuďom (spoločníci, rekruti): dať, nasadiť, zložiť, vziať. Nosnosť podľa sily a batohu. Osobnú vec nevezmeš. Pri prepustení sa dary vrátia, kto odíde či prebehne, odnesie všetko. |
| Účinok výbavy | ✅ | Zbraň: útok a poškodenie na výprave; batoh: nosnosť; brnenie: menšia šanca na zranenie; náradie: +25 % výroby v dielni; výbava sa opotrebúva. |
| Vlastné schopnosti | ✅ | Unikátne postavy majú zručnosti 1–10 odvodené zo svojich štatistík (ten istý tvar ako hráč a rekruti), ovplyvňujú výrobu. Test overuje, že žiadne dve nemajú rovnaké schopnosti aj veci. |
| Príbeh rekrutov | ✅ | Poskladaný z dielov (`data/npc/pribehy.json`), kombinácia sa neopakuje, zvláštnosť sa na stanici neopakuje. Rozpráva ho postupne v rozhovoroch, tajomstvo až pri lojalite 65. |
| Príbeh inými cestami | ✅ | Dôvera (rozhovory), **klebety** na stanici (3 💰, raz za 4 h – len to, čo by postava ešte nepovedala), **osobný predmet** (pri dôvere 50 alebo ako spoločník). Profil ukazuje, odkiaľ to vieš. |
| Dary | ✅ | Darovaná vec prejde do vecí postavy. |
| Nálezy o NPC v koristi | ⏳ | Listy a denníky o konkrétnych postavách v lokalitách. |

## Bežní obyvatelia – kartotéka a ich život (2026-12-21)
Logika je v `server/logika/obyvatelia.js`. Dáta sú v `data/npc/generator.json` a `data/npc/obyvatelia.json` a ukladajú sa do tabuľky `obyvatelia` (DB verzia 12).

**Generátor** poskladá človeka tak, aby príbeh sedel s vekom. Vojna bola v máji 2013:
- kto má menej ako 22 rokov, narodil sa v metre,
- kto mal vtedy 0–13 rokov, bol dieťa a niekto ho priviedol,
- 14–19 rokov boli študenti,
- starší mali povolanie a pamätajú si deň útoku.

Ďalej dostane súčasnú prácu podľa typu stanice, povahu, osud, vetu a tajomstvo. Texty majú podmienky a správny rod. Meno sa neopakuje v celom metre. Na stanici sa neopakuje veta, tajomstvo, osud ani dvojica práca + povaha, a to ani po sťahovaní.

**Prvé spustenie** uloží do databázy pôvodnú kartotéku obývaných staníc: Anděl 17, Florenc 21, Hlavné nádražie 26, Kačerov 15 (Můstek a Muzeum dostanú ľudí z kartotéky pri prvom spustení s hlavnými stanicami frakcií). Odvtedy ľudia žijú a zmena zoznamov v generátore ovplyvní len nových.

**Život:**
- **Počet sleduje populáciu.** Na stanici je 1 pomenovaný človek na 25 obyvateľov, najmenej 3 a najviac 30. Prepočíta sa po každom prepočte stanice (najviac 3 zmeny naraz, tolerancia ±1).
- **Keď ľudí ubudne**, starí ľudia umierajú vekom. Pri hlade a v nebezpečí ľudia umierajú (hlad, prepad v tuneli, horúčka). Pri nespokojnosti sa sťahujú na spokojnejšiu stanicu, ktorá má miesto. Inak odídu do tunelov.
- **Keď ľudí pribudne**, najprv sa prisťahujú ľudia z preplnených staníc. Potom prídu noví z generátora s vetou o príchode (s karavánou z Florenca, utiekol z Metra 2…).
- **Všetko sa zapisuje** do histórie stanice (Správa → História) a do záznamov človeka („Odvtedy: …“).
- **Nástupcovia:** keď zomrie alebo zmizne obchodník či lekár stanice, službu prevezme obyvateľ s najbližšou prácou. Uprednostní sa najstarší, ceny sú ako u náhradníka. Keď zomrie aj nástupca, nastúpi ďalší.
- **Osadníci** sú skutoční ľudia. Z každých 25 naverbovaných odíde s hráčom jeden pomenovaný. Pri obsadení sa usadí na novej stanici a zvyšok do počtu doplnia noví. Pri rozpustení alebo strate trpezlivosti sa vrátia domov. Keď vodca ríše osídli stanicu ľuďmi z hlavnej stanice, presunú sa aj pomenovaní.
- **Tajomstvá** zistí hráč z klebiet.

**Ako pridať ľudí:**
- Napíš ich do `data/npc/obyvatelia.json`, návod je v súbore. Pri štarte sa pridajú (každý raz). Môžeš ich aj **chrániť** (`"chranit": true`), potom nikdy neodídu.
- Príkaz `npm run npc -- pristahuj andel 5` pridá na stanicu 5 nových ľudí aj s populáciou (+125).

**Admin:**
- `npm run npc -- obyvatelia` ukáže, koľko ľudí žije a aký je cieľ na každej stanici.
- `npm run npc -- obyvatelia andel` ukáže celú kartotéku stanice aj so záznamami.
- `npm run npc -- odisli [stanica]` ukáže, kto odišiel alebo zomrel.

**Zatiaľ nie:** obyvatelia sa nestávajú členmi rady stanice. Keď vymrú hlavné postavy v rade, rada sa zmenšuje. To príde s frakciami, keď bude politika pracovať aj s inými ako hlavnými postavami.

## Herný čas a denný cyklus (2026-12-21)
**Herný čas** (`server/logika/cas.js`, `data/pravidla/cas.json`):
- Herný svet beží **6× rýchlejšie** (`pomer`). Herný deň trvá 4 skutočné hodiny, týždeň 28 hodín.
- V hlavičke hry sú herné hodiny (deň v týždni a čas). V noci (22–6) stanica stmavne.
- **V hernom čase** beží: hodiny, rozvrhy NPC, prepočet staníc (zásoby, pokladnica, hodnoty, migrácia, stavby), denné odvody ríše, hojenie a nálada NPC.
- **V skutočnom čase** beží všetko, na čo hráč čaká alebo musí reagovať:
  - prieskum, cesta a hojenie hráča,
  - mzdy a výroba vlastných ľudí,
  - lehoty (hlasovanie, udalosti, ohlásený útok, voľba trestu, väzenie),
  - cooldowny.
- Šanca na udalosť stanice je 6× nižšia, aby ich za skutočný deň nebolo viac ako predtým.

**Denný cyklus NPC** (`server/logika/den.js`, `data/npc/rozvrhy.json`):
- Každá hlavná postava má v `data/npc/postavy.json` rozvrh `rezim`. Blok vyzerá takto: `{ od, typ, miesto, text, kde? }` a trvá do začiatku ďalšieho bloku.
  - Typy činnosti: spánok, jedlo, práca, oddych, modlitba, hliadka, cesta.
  - Miesta: ubytovne, trh, dielňa, ošetrovňa, vývarovňa, krčma, kaplnka, kancelária, škola, pestovňa, sklad, koľajisko, hliadka, tunel, mimo.
  - Iný rozvrh pre konkrétny deň dáš do `rezimDni` (napr. nedeľná omša, pondelňajšie zhromaždenie).
  - `chronotyp` (ranné vtáča / nočná sova) posunie celý deň.
  - Každý deň sa rozvrh náhodne posunie o ±30 min. Je to deterministické, takže všetci hráči vidia to isté.
- Nič sa neukladá. Server vždy vypočíta, kde postava práve je.
- **Výnimky:** zranená postava leží na ošetrovni. Keď na stanici chýba jedlo, ľudia hladujú. Spoločník je s hráčom.
- **Dopady na hru:**
  - Obchodník a lekár majú otváracie hodiny. Mimo nich môžeš zaklopať: obchod je o 25 % drahší, lekár o 50 %. Spiaca postava je mrzutá (−1 vzťah raz za herný deň).
  - Rozhovor: spiacu postavu zobudíš (−2 vzťah, žiadny denný bonus). Pri oddychu je postava zhovorčivejšia (+1).
  - Postava v tuneli alebo na ceste nie je na stanici.
  - Klebety sú lacnejšie, keď niekto sedí v krčme.
  - Pátranie a atentát sú ľahšie, keď cieľ spí. Nočná hliadka na stanici ich sťaží.
  - Krok úlohy môže mať `hodiny: [od, do]`. Napríklad Romanova úloha sa dá splniť len 4–11, keď Vondráček spí.
- **Rekruti** majú dennú alebo nočnú zmenu. Nočná zmena vyrobí o 20 % viac a má plat +1 💰/deň.
- **Vzdialené postavy (7)** žijú mimo staníc (`domov`, `domovStanica`). Na stanice chodia podľa rozvrhu:
  - Tichý každú noc na Hlavné nádražie,
  - Zuzana (žije na Můstku) v utorok na Hlavní nádraží a v piatok na Anděl,
  - Hedvika v stredu na Kačerov a v piatok na Můstek,
  - Arnošt v pondelok na Kačerov,
  - Bohumil v sobotu na Hlavné nádražie,
  - Lojza v sobotu na Anděl,
  - Kristýna v noci v utorok, štvrtok a sobotu.

  Doma ich stretneš pri prieskume ich domovskej stanice (šanca 35 %).
- V profile postavy, s ktorou si sa stretol, je jej **zvyčajný deň**. Na stanici je prehľad **Kto je kde**.

## Ďalšie kroky
1. Inventár a výstroj NPC (rovnaký systém ako hráč – CLAUDE.md pravidlo 8).
2. Spoločník ako účastník boja (so skupinami).
3. Vyjednávanie, vyhrážky a prosby s hodom D20 v rozhovore.
4. NPC v politike: funkcie, hlasovanie, opozícia.
5. Autonómia: zmena práce, vlastné plány, udalostná simulácia. *(Denný cyklus a návštevy staníc sú hotové.)*
