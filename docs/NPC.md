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

35 unikátnych postáv: Anděl 7, Florenc 7, Hlavní nádraží 8, Kačerov 6 a 7 vzdialených (kryt CO pod Folimankou,
Metro 2, Vyšehrad, Dejvická, Můstek, opustené stanice za Palmovkou, Smíchovské nádraží). 28 rôznych typov osobnosti.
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

## Ďalšie kroky
1. Inventár a výstroj NPC (rovnaký systém ako hráč – CLAUDE.md pravidlo 8).
2. Spoločník ako účastník boja (so skupinami).
3. Vyjednávanie, vyhrážky a prosby s hodom D20 v rozhovore.
4. NPC v politike: funkcie, hlasovanie, opozícia.
5. Autonómia: cesty medzi stanicami, zmena práce, vlastné plány, udalostná simulácia.
