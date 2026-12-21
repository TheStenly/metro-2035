# Pražské metro 2035 – Game Design Document

Verzia 1.0. Spája pôvodný koncept hry, „Rozšírenie herných systémov“ a „Master prompt“ do jedného dokumentu. Kde sa zadania líšili alebo boli nejasné, je tu jedno záväzné riešenie. Čísla sú štartovacie hodnoty na vyvažovanie, nie dogma: drž ich v konfiguračných súboroch, aby sa dali ladiť bez zmeny kódu.

---

## 0. Pilier hrateľnosti

Hra kombinuje Shakes & Fidget (krátke sedenia, časované aktivity, postava a vybavenie), D&D (hody D20, voľby s následkami), survival (zásoby, zranenia) a strategickú hru (stanice, frakcie, politika).

Aby to bolo hrateľné, platí:

- **Krátke sedenie (5–10 min) musí mať zmysel.** Hráč vždy môže: vybrať produkciu, poslať výpravu, odohrať súboj, splniť dennú úlohu.
- **Dlhé sedenie dáva hĺbku.** Ručné vedenie súbojov, plánovanie výprav, politika, obchod.
- **Survival je napätie, nie otrava.** Na stanici sa zásoby míňajú automaticky zo skladu. Hlad, smäd a únava naozaj rozhodujú až na výpravách a pri cestovaní.
- **Smrť netrestá prehnane.** Porazená postava je „ťažko zranená“, stráca časť nesenej koristi a musí sa liečiť. Žiadna trvalá smrť hráča. NPC môžu zomrieť len na výpravách s vysokým rizikom a hráč je pred tým varovaný.
- **Každý štýl hry má progres.** Samotár, obchodník, technik, vodca frakcie aj bojovník levelujú a majú ciele.
- **Žiadne pay-to-win.** Ak bude prémiová mena, slúži len na kozmetiku a pohodlie (napr. ďalší slot na výpravu), nie na silu.

---

## 1. Svet

**Príbeh:** Wipe – bombardovanie. Praha hore zanikla. Ochranný systém pražského metra (skutočné hermetické dvere, ktoré metro malo ako protiatómový kryt) sa uzavrel a tisíce ľudí prežili pod zemou. Rok 2035: stanice sú malé mestské štáty prepojené tunelmi.

**Nálada:** drsná, ale s ľudskosťou a čiernym humorom. Témy: nedostatok, viera, politika, mutanty, radiácia, nádej na povrch.

**Úrovne sveta:**

1. **Povrch** – zničená Praha, extrémne nebezpečný, vyžaduje masku a filtre. Krátke výpady k POI pri východoch zo staníc.
2. **Metro** – linky A, B, C, ich stanice a tunely. Hlavný herný priestor.
3. **Nedostavaná linka D** – rozostavané tunely z doby pred vojnou, nestabilné, bez osvetlenia. Prechodná nebezpečná zóna (stredná až vysoká obtiažnosť).
4. **Metro 2** – tajná vojenská a vládna sieť pod metrom. Endgame.

**Čas:** jednotný serverový čas. 1 herný deň = 6 reálnych hodín (4 herné dni za reálny deň). Svet beží, aj keď hráč nie je prihlásený.

---

## 2. Postava

### 2.1 Tvorba postavy

1. Meno, pohlavie, vzhľad (portrét skladaný z vrstiev: tvár, oči, vlasy, brada, jazvy, špina).
2. **Predvojnový život** (jedna voľba, malý bonus k atribútu + začiatočný predmet): vojak, lekár, inžinier, robotník, študent, obchodník, policajt, zlodej.
3. **Prvé roky v podzemí** – 3 krátke udalosti s voľbou (textová scéna s ilustráciou). Voľby určujú:
   - štartovaciu stanicu (z 3–4 štartovacích),
   - počiatočnú reputáciu u frakcie,
   - jeden osobný rys (napr. „Nočná mora“, „Prefíkaný“, „Pevná ruka“).
4. **Povolanie** (§3).
5. **Rozdelenie atribútov:** všetky začínajú na 8, hráč rozdelí 20 bodov, max 15 na štarte.

### 2.2 Atribúty (rozsah 1–20, D&D modifikátor = (atribút − 10) / 2, zaokrúhlené nadol)

| Atribút | Skratka | Vplyv |
|---|---|---|
| Sila | SIL | nosnosť, poškodenie zblízka |
| Obratnosť | OBR | presnosť, úhyb, iniciatíva |
| Výdrž | VYD | HP, stamina, odolnosť voči chorobám |
| Inteligencia | INT | výroba, opravy, technika, výskum |
| Vnímanie | VNI | prieskum, pasce, skryté miestnosti, streľba na diaľku |
| Charizma | CHA | obchod, verbovanie, diplomacia |
| Vôľa | VOL | morálka, psychická odolnosť, strach |

### 2.3 Odvodené štatistiky

- **HP** = 20 + VYD × 3 + level × 4
- **Stamina** = 10 + VYD + OBR (míňa sa na výpravách a pri šprinte v boji)
- **Nosnosť (kg)** = 15 + SIL × 2 + bonus batohu
- **Iniciatíva** = mod OBR + mod VNI + bonusy
- **Obrana (AC)** = 10 + mod OBR + brnenie
- **Presnosť** = mod OBR (strelné) / mod SIL (zblízka) + skill zbrane
- **Kritická šanca** = prirodzená 20 + bonusy schopností (napr. 19–20)
- **Odolnosť voči radiácii / chorobám** = vybavenie + mod VYD

### 2.4 Skilly (0–100, rastú používaním)

Boj zblízka, Streľba, Opravy, Výroba, Obchod, Zber surovín, Medicína, Prieskum, Prežitie, Vyjednávanie, Plíženie, Technika.

- Skill rastie, keď sa používa (malý prírastok za úspešný aj neúspešný pokus, väčší za úspech pri vysokej obtiažnosti).
- K hodu D20 sa pripočíta **skill / 10** (zaokrúhlené nadol), teda max +10.
- Hráči aj NPC majú tie isté skilly.

### 2.5 Levelovanie

- **Max level na štarte hry: 50** (dá sa zvyšovať v sezónach).
- XP krivka: `XP na ďalší level = 100 × level^1.5` (v konfigurácii).
- XP sa získava za: boj, prieskum, výpravy, úlohy, výrobu, obchod, objavovanie lokácií, pomoc iným hráčom, frakčné aktivity, kontrakty. **Nebojové činnosti dávajú porovnateľné XP**, aby technik či obchodník neboli pozadu.
- Za level: **+1 bod atribútu** (každý 2. level), **+1 bod schopnosti** (každý level), prístup k lepšiemu vybaveniu a náročnejším lokáciám, na leveloch 10 a 25 **špecializácia**.
- **Denný strop XP z jedného typu aktivity** (napr. obchod) bráni farmeniu cez zneužitie.

---

## 3. Povolania

Hráč volí jedno hlavné povolanie. Činnosti mimo povolania môže robiť každý, len menej efektívne. NPC používajú rovnaký systém.

Každé povolanie má **pasívny bonus**, **3 vetvy stromu schopností** a na leveloch 10/25 výber **špecializácie**.

| Povolanie | Pasívny bonus | Vetvy stromu |
|---|---|---|
| **Vojak** | +1 presnosť, +10 % HP | Útok / Obrana / Velenie jednotky |
| **Technik** | +20 % rýchlosť opráv a dielní | Opravy / Výroba / Elektronika |
| **Medik** | liečenie +25 % | Prvá pomoc / Pokročilá medicína / Skupinová podpora |
| **Stalker** | +2 Prieskum, odhalenie pascí | Prieskum / Prežitie / Tichý pohyb |
| **Obchodník** | ceny −10 %/+10 % | Obchod / Vyjednávanie / Kontrakty a diplomacia |
| **Lovec** | +15 % poškodenie mutantom | Lov / Stopy a pasce / Biomateriály |
| **Veliteľ** | +morálka skupiny, +1 člen výpravy | Rozkazy / Taktika / Frakčné velenie |
| **Infiltrátor** | +2 Plíženie, prvý ťah v boji skrytý | Plíženie / Sabotáž / Spravodajstvo |

**Poradie implementácie:** v etape 1 Vojak, Technik, Medik, Stalker. Ostatné v neskorších etapách, keď existujú systémy, ktoré využívajú (obchod, lov, skupiny, frakcie).

### 3.1 Strom schopností

- Každá vetva má 5 stupňov. Stupeň 2 vyžaduje 3 body vo vetve, stupeň 3 vyžaduje 6 atď.
- Typy schopností: **aktívne** (v boji, stoja akčné body a majú cooldown), **pasívne**, **skupinové** (aury, rozkazy), **výrobné**, **prieskumné**.
- **Reset stromu** je možný za poplatok (náboje), aby chyba hráča nebola trvalá.
- NPC majú vlastné stromy. Body získavajú podľa činnosti, ktorú robia (mechanik v dielni rastie vo vetve Opravy/Výroba).

Príklady aktívnych schopností:

- Vojak: *Potlačovacia paľba* (cieľ má −4 na útok do ďalšieho ťahu), *Krycia paľba*, *Obranný postoj*.
- Medik: *Stabilizácia* (zastaví krvácanie, oživí zraneného na 1 HP), *Stimulant*.
- Technik: *Rýchla oprava* (zbraň bez zaseknutia), *Pasca*, *Otvorenie technických dverí*.
- Stalker: *Hľadanie skrytého* (+5 na odhalenie), *Vyhnutie sa prepadnutiu*.

---

## 4. D20 systém

Všetky neisté akcie (zámky, presviedčanie, opravy, pasce, prežitie, vyjednávanie, špeciálne akcie v boji):

**Výsledok = d20 + mod atribútu + skill/10 + situačné modifikátory (vybavenie, stav, svetlo, pomoc spolubojovníka)**

Porovná sa s **obtiažnosťou (DC):** Ľahká 8, Bežná 12, Ťažká 16, Veľmi ťažká 20, Takmer nemožná 25.

| Výsledok | Podmienka | Príklad (zámok) |
|---|---|---|
| Kritický úspech | prirodzená 20, alebo ≥ DC + 10 | otvorené potichu + bonus loot |
| Úspech | ≥ DC | otvorené |
| Čiastočný úspech | DC − 1 až DC − 4 | otvorené, ale hluk alebo zlomený nástroj |
| Neúspech | ≤ DC − 5 | neotvorené, dá sa skúsiť znovu za cenu |
| Kritický neúspech | prirodzená 1 | spustí pascu, prilákaný nepriateľ |

- Hádže **iba server** (kryptograficky bezpečný generátor). Každý hod sa ukladá do logu (kto, čo, výsledok, modifikátory). Klient zobrazí animáciu kocky so serverovým výsledkom a rozpis modifikátorov („d20: 14 + OBR 2 + Prieskum 3 = 19 vs DC 16“).
- **Pomoc:** spolubojovník so skillom ≥ 30 môže pridať +2.

---

## 5. Ťahový boj

### 5.1 Princíp

Boj je **ťahový a taktický**, ale rýchly a hrateľný na mobile. Bez mriežky. Bojisko má:

- **2 strany** (max 6 účastníkov na strane, bossovia sa rátajú ako viac).
- **3 vzdialenostné pásma:** Blízko / Stredne / Ďaleko. Postava sa môže posunúť o jedno pásmo.
- **Krytie** na každej pozícii: Žiadne / Čiastočné (+2 AC) / Plné (+5 AC, nedá sa naň útočiť zblízka bez presunu).
- **Formácia** (§8.3) určuje začiatočné pozície.

### 5.2 Priebeh

1. Iniciatíva: d20 + iniciatíva, poradie od najvyššej.
2. Každý účastník má **2 akčné body (AB)** za ťah.
3. Útok: d20 + presnosť vs AC cieľa. Zásah → poškodenie zbrane + modifikátory. Prirodzená 20 → kritický zásah (×2).
4. Vyhodnotenie stavov na začiatku ťahu (krvácanie, otrava, strach).
5. Koniec: všetci nepriatelia porazení, utečení, alebo ústup hráčovej strany. Odmeny počíta server.

### 5.3 Akcie

| Akcia | AB |
|---|---|
| Streľba (1 výstrel) | 1 |
| Mierená streľba (+3 presnosť) | 2 |
| Dávka (samopal, 3 výstrely, −2 presnosť, +munícia) | 2 |
| Útok zblízka | 1 |
| Obrana (+3 AC do ďalšieho ťahu) | 1 |
| Presun o pásmo / do krytu | 1 |
| Prebitie | 1 (pri niektorých zbraniach 2) |
| Použiť liek alebo predmet | 1 |
| Hodiť granát (zasiahne pásmo) | 2 |
| Schopnosť | podľa schopnosti |
| Pomoc zranenému (stabilizácia) | 2 |
| Ústup (test OBR alebo Prežitie vs DC podľa nepriateľov) | 2 |

### 5.4 Prostredie (modifikátory)

- **Tma:** −3 presnosť na Ďaleko, mutanti s nočným videním bez postihu. Baterka ruší postih, ale nepriatelia ťa ľahšie vidia.
- **Hluk:** hlasné zbrane počas výpravy zvyšujú šancu na ďalšie stretnutie.
- **Typ zbrane:** brokovnica silná na Blízko, slabá na Ďaleko. Odstreľovačka naopak. Chladné zbrane len na Blízko, ale bez munície.
- **Munícia** sa fyzicky míňa z inventára. Bez munície zbraň nestrieľa.
- **Opotrebovanie:** zbraň s nízkou životnosťou sa môže zaseknúť (pri prirodzenej 1 – 3).

### 5.5 Rýchly režim (dôležité pre hrateľnosť)

- **Automatický boj:** server odohrá celý boj podľa jednoduchej AI a nastavených taktík (agresívne / opatrne / chráň medika). Hráč dostane záznam boja ako v S&F.
- **Ručný boj:** hráč riadi svoje postavy, NPC v skupine riadi AI podľa ich roly (alebo hráč, ak to zapne).
- Bežné stretnutia na výpravách sa dajú vyriešiť automaticky. Bossovia a kľúčové súboje odporúčajú ručný režim.
- **Časový limit ťahu** v PvP a skupinových bojoch: 60 s, potom automatická akcia.

### 5.6 Zranenia po boji

- 0 HP = **Vyradený**. Na konci boja je postava Ťažko zranená (postih −2 na všetko, kým sa nevylieči) alebo, ak ju medik stabilizoval, len Zranená.
- Zranenia: **Krvácanie** (strata HP každý ťah/hodinu), **Zlomenina** (−OBR), **Infekcia** (ak sa nelieči, zhoršuje sa).

---

## 6. Survival a stavy

Hodnoty 0–100. Platia pre hráčov aj NPC.

| Stav | Kedy je dôležitý | Následky |
|---|---|---|
| Hlad, Smäd | výpravy, cestovanie | pod 30: −stamina, pod 10: −HP |
| Únava | dlhé výpravy | pod 30: −2 na hody |
| Krvácanie | boj | strata HP, kým sa neošetrí |
| Infekcia | zranenia, zlé jedlo, mutanti | postupné zhoršovanie, treba liek |
| Otrava | jedlo, mutanti, plyn | −VYD dočasne |
| Radiácia | povrch, Metro 2, niektoré tunely | akumuluje sa, pri vysokej hodnote −max HP, lieči sa liekmi |
| Psychická záťaž / trauma | boj, hrôzy, smrť spolubojovníka | −VOL, NPC môžu odmietnuť rozkaz |
| Morálka | skupina, stanica | vysoká: bonusy, nízka: neposlušnosť, dezercia |

**Na stanici** sa jedlo a voda automaticky odpočítavajú zo skladu (osobného alebo skupinového) raz za herný deň. Hráč dostane upozornenie, keď zásoby dochádzajú. Žiadne klikanie „najesť sa“.

**Maska a filtre:** na povrchu a v zamorených zónach. Filter má výdrž v minútach výpravy. Bez filtra prudko rastie radiácia a otrava.

---

## 7. NPC

### 7.1 Identita

Každé NPC je samostatná entita v databáze:

- meno a priezvisko, vek, pohlavie, portrét (vrstvy ako u hráča),
- povolanie a level, atribúty, skilly, strom schopností,
- **povaha:** 2–3 rysy z tabuľky (odvážny, zbabelý, chamtivý, verný, cholerik, veriaci, cynik, pracovitý, lenivý…). Rysy menia správanie a vzťahy.
- **príbeh:** krátky text skladaný zo šablón (pôvod + udalosť + cieľ), ručne písaný pre kľúčové NPC,
- **motivácia a osobný cieľ** (nájsť sestru, splatiť dlh, pomstiť sa, dostať sa na povrch…),
- **potreby:** jedlo, bezpečie, plat, zmysel,
- inventár a vybavenie, morálka, reputácia,
- **vzťahy:** k hráčom, k iným NPC (rodina, priateľ, rival, nepriateľ), k frakciám.

**Dve NPC s rovnakým povolaním nie sú rovnaké:** pri generovaní sa atribúty a skilly náhodne rozdelia okolo profilu povolania (napr. mechanik má Opravy 30–60, jedno silné a jedno slabé miesto).

**Typy NPC:**
- **Kľúčové NPC** (ručne napísané, vodcovia, obchodníci staníc, postavy príbehu) – nesmrteľné mimo príbehových udalostí.
- **Generované NPC** (obyvatelia staníc, rekruti, banditi) – generujú sa so seedom, môžu zomrieť, odísť, prísť.

### 7.2 Vzťah k hráčovi (−100 až +100)

| Rozsah | Stav |
|---|---|
| −100 až −60 | Nenávisť |
| −59 až −20 | Nedôvera / strach |
| −19 až +19 | Neutralita |
| +20 až +49 | Sympatia |
| +50 až +79 | Dôvera |
| +80 až +100 | Vernosť |

Menia ho: úlohy, pomoc, obchod, spoločné výpravy, rozhodnutia, správanie (vyhrážky, klamstvo), splnené alebo porušené sľuby, činy voči jeho rodine a frakcii. **Strach** je samostatná hodnota: NPC môže poslúchať zo strachu, ale pri prvej príležitosti zradí alebo utečie.

### 7.3 Rozhovor

Dialóg s voľbami. Niektoré voľby majú D20 test (presviedčanie, zastrašenie, klamstvo) a ukazujú obtiažnosť. Rozhovor odhaľuje príbeh a osobné úlohy NPC.

### 7.4 Verbovanie

1. NPC musí byť verbovateľné (kľúčoví vodcovia nie sú).
2. Vzťah aspoň Sympatia (alebo vysoký strach pri zastrašení – takýto člen má nízku vernosť).
3. NPC vyžaduje niečo podľa svojich potrieb: náboje, jedlo, vodu, zbraň, miesto na bývanie, splnenie osobnej úlohy, pomoc rodine, reputáciu hráča.
4. **Strop počtu verbovaných NPC:** 2 + mod CHA + bonusy (Veliteľ, budova Obytné priestory). Bráni gigantickým armádam.
5. Naverbované NPC dostáva **udržiavanie:** jedlo, vodu a dohodnutý plat (náboje) za herný deň. Nezaplatené → klesá morálka → odchod.

### 7.5 Správanie NPC (simulácia bez prehnanej záťaže servera)

NPC **nepočítame v reálnom čase**. Server raz za **herný štvrťdeň** (90 reálnych minút) a pri udalostiach spracuje stanicu naraz:
- pracujúce NPC vyprodukujú výsledky,
- spotreba jedla a vody, zmena morálky,
- malá šanca na udalosť medzi NPC (hádka, priateľstvo, krádež, choroba).

NPC mimo skupín hráčov majú jednoduchý denný rozvrh (práca / obchod / odpočinok / stráž), ktorý určuje, kde a kedy ich hráč na stanici nájde.

---

## 8. Skupina

### 8.1 Herné štýly

- **Samotár:** bez skupiny. Bonus „Sám za seba“: +10 % XP a +1 na Plíženie a Prieskum, aby to bola rovnocenná voľba. Kedykoľvek môže založiť skupinu.
- **Vodca skupiny:** verbuje NPC, pozýva hráčov, prideľuje úlohy, vybavenie, zásoby, vedie výpravy.

### 8.2 Skupina

- Max **8 členov** (hráči + NPC), na výpravu ide max **4** (Veliteľ +1).
- **Skupinový sklad** s právami (kto môže brať čo).
- Každý člen má **rolu:** Útočník, Strelec, Tank, Medik, Prieskumník, Technik, Nosič. Rola určuje AI v automatickom boji a bonusy na výpravách.
- Hráč vidí a spravuje inventár a vybavenie svojich NPC. Inventár iného hráča nie (ten si ho spravuje sám).

### 8.3 Formácia

Pred bojom/výpravou: kto stojí Vpredu (Blízko), V strede, Vzadu (Ďaleko). Predné rady sú častejšie cieľom útokov, zadné sú chránené.

---

## 9. Predmety, inventár a vybavenie

### 9.1 Sloty vybavenia (hráč aj NPC)

Hlava, Plynová maska, Telo (oblečenie), Brnenie, Ruky, Nohy, Batoh, Hlavná zbraň, Sekundárna zbraň, Chladná zbraň, 2× Opasok (rýchle predmety v boji), Nástroj (podľa povolania).

### 9.2 Vlastnosti predmetu

ID, názov, kategória, **kvalita**, **hmotnosť**, **životnosť (max/aktuálna)**, štatistiky, požiadavky (level, atribút), špeciálne bonusy, cena, ikona.

**Kvality** (rámik ikony): Bežné (šedá), Kvalitné (zelená), Vzácne (modrá), Špičkové (fialová), Unikátne (oranžová, ručne navrhnuté s vlastným menom a príbehom).

**Opotrebovanie:** používaním klesá životnosť. Pod 25 % postihy, pri 0 nefunguje. Oprava v dielni alebo Technikom, opravy znižujú max životnosť (nekonečné opravy nie sú zadarmo).

### 9.3 Inventár

- Kategórie: Zbrane, Munícia, Oblečenie, Brnenie, Batohy, Lieky, Jedlo, Voda, Materiály, Nástroje, Osobné predmety, Dokumenty, Questové predmety.
- Limit je **hmotnosť** (nosnosť), nie počet slotov. Preťaženie: −OBR a výpravy nedostupné.
- Questové predmety a dokumenty neovplyvňujú hmotnosť.
- **Osobný sklad** na domovskej stanici (väčšia kapacita, rozširuje sa).

### 9.4 Každý predmet je v DB raz

Predmety sú **inštancie s unikátnym ID** (alebo stohovateľné balíky so zámkom pri presune). Presun medzi inventármi = jedna transakcia. Bráni duplikácii.

---

## 10. Prieskum, výpravy a cestovanie (tri samostatné systémy)

| | **Prieskum okolia** | **Výprava** | **Cestovanie** |
|---|---|---|---|
| Cieľ | nájsť bežné suroviny v okolí stanice | splniť konkrétny cieľ na POI alebo v špeciálnej lokácii | dostať sa na inú stanicu |
| Kde | tunely a priestory blízko aktuálnej stanice | POI, špeciálne miestnosti, bunkre, povrch, Metro 2 | tunel medzi dvoma stanicami |
| Trvanie | 3–15 min reálneho času | 15 min – 8 h | podľa vzdialenosti, 5–60 min |
| Príprava | minimálna | zásoby, munícia, filtre, skupina | zásoby na cestu |
| Loot | bežné suroviny | hodnotný, podľa loot tabuľky lokácie | málo bežných predmetov |
| Riziko | nízke | nízke až extrémne | podľa úseku |
| Rozhranie | tlačidlo „Prieskum“ na stanici | obrazovka VÝPRAVY | MAPA → výber stanice |

### 10.1 Prieskum okolia

- Každá stanica má **zónu prieskumu** s vlastnou loot tabuľkou bežných surovín (šrot, drôty, súčiastky, konzervy, fľaše, základné lieky, nástroje, odpad na recykláciu) a malou šancou na udalosť.
- Hráč zvolí dĺžku (krátky / stredný / dlhý). Výsledok sa vypočíta automaticky + 1 krátka udalosť s voľbou.
- **Denný limit** výnosu (zóna sa „vyčerpáva“ a obnovuje v čase), aby sa nedalo nekonečne farmiť.
- Tunely **nie sú** zdrojom vzácneho vybavenia.

### 10.2 Výpravy (S&F štýl, ale nie len časovač)

Hráč vyberie: **typ výpravy, cieľ (POI/lokácia), členov, vybavenie, zásoby, rizikovosť.**

Typy: Krátka, Zásobovacia, Prieskumná, Bojová, Záchranná, Technická, Vojenská, Tajná operácia, Výprava do Metro 2.

**Štruktúra výpravy:** výprava je **séria 3–8 uzlov** (ako mapa v roguelike). Každý uzol je jeden z:
- **Udalosť s voľbou** (text + ilustrácia, voľby môžu mať D20 test),
- **Stretnutie** (boj – automatický alebo ručný),
- **Miestnosť** (loot, pasca, zámok, skrytý priestor – testy Prieskum/Technika),
- **Odpočinok** (minie zásoby, obnoví staminu),
- **Cieľ** (hlavná odmena výpravy).

**Priebeh:**
- Medzi uzlami plynie reálny čas (hráč môže odísť z hry).
- Keď výprava narazí na voľbu alebo boj, **pozastaví sa a hráč dostane notifikáciu**. Ak hráč nereaguje do nastaveného času (napr. 30 min), rozhodne sa podľa jeho **predvolenej taktiky** (opatrný / vyvážený / riskantný).
- Hráč môže výpravu kedykoľvek **ukončiť a vrátiť sa** (návrat tiež trvá a môže mať stretnutie).
- Spotrebúvajú sa zásoby, munícia, filtre, stamina. Hrozia zranenia, strata zásob. Nosnosť limituje, koľko koristi sa dá vziať.

**Špeciálne lokácie** (vojenské sklady, laboratóriá, technické miestnosti, zásobovacie sklady, bezpečnostné miestnosti, nemocnice, dielne, bunkre) majú:
- vlastnú **loot tabuľku**,
- **úroveň nebezpečenstva** (1–10),
- **požiadavky na prístup** (kľúč, prístupová karta, skill Technika, level, splnená úloha, výbušnina),
- **obnovu** (po vyčistení sa naplní znova až po čase alebo sezóne; niektoré unikátne miesta sa vyčistia raz pre každého hráča).

### 10.3 Cestovanie

- Na MAPE hráč vyberie cieľovú stanicu. Cesta sa naplánuje po linkách a prestupoch.
- Každý **úsek tunela** má nebezpečnosť a dĺžku.
- Počas cesty náhodné udalosti (šanca podľa úseku): obchodník, iná skupina (priateľská/nepriateľská), nebezpečenstvo, porucha vybavenia, strata zásob, malý nález.
- Hráč na nepriateľskej stanici môže byť odmietnutý, musí zaplatiť clo alebo sa preplížiť.
- Počas cestovania hráč nemôže robiť iné aktivity mimo hry.

### 10.4 Rozpracované výpravy pri odpojení

Všetky aktivity bežia na serveri ako **naplánované úlohy s časom ukončenia**. Server ich spracuje, aj keď je hráč offline. Každý krok má jedinečné ID, takže opakované spracovanie nevytvorí dvojitú odmenu.

---

## 11. Úlohy a príbeh

- **Hlavná línia:** história metra, tajomstvá bunkrov, konflikty veľkých frakcií, Metro 2, pôvod mutantov. Kapitoly sa odomykajú levelom a objavmi.
- **Vedľajšie úlohy:** viazané na stanicu a jej NPC (pomoc obyvateľom, zásoby, opravy, obchod, záchrana).
- **Osobné úlohy NPC:** z ich motivácie (rodina, pomsta, vzácny predmet, dlh, minulosť). Splnenie výrazne zvyšuje vzťah a môže odomknúť unikátnu schopnosť NPC.
- **Denné úlohy** (3 za deň), **týždenné kontrakty** (väčšie, aj skupinové).
- Úlohy majú **viac riešení** (sila, diplomacia, plíženie, obchod) a **následky** (reputácia, život NPC, ceny, otvorenie alebo zatvorenie ciest).
- Úlohy sú definované dátovo (kroky, podmienky, voľby, odmeny), nie natvrdo v kóde.

---

## 12. Výroba (crafting)

### 12.1 Výrobné profesie (skill Výroba + zameranie)

Zbrojár (zbrane), Mechanik (zariadenia, opravy), Chemik (lieky, chemikálie), Krajčír (oblečenie, batohy), Výrobca výstroje (brnenie), Kuchár (jedlo), Elektrikár (generátory, elektronika), Muníciar (munícia).

**Profesia ≠ povolanie.** Povolanie je bojovo-herná rola. Profesia je výrobné zameranie, ktoré môže mať ktokoľvek (aj NPC v dielni). Technik má k výrobe najlepšie bonusy.

### 12.2 Recept vyžaduje

Recept (naučený alebo nájdený), suroviny, pracovisko (typ a úroveň dielne), čas, minimálny skill, prípadne nástroj.

### 12.3 Kvalita výsledku

`d20 + skill/10 + úroveň dielne + kvalita nástroja` → tabuľka kvality. Lepší výrobca a lepšia dielňa = vyššia šanca na Kvalitné/Vzácne. Špičkové len s výskumom a vzácnymi surovinami. Unikátne sa nevyrábajú.

### 12.4 Recyklácia

Predmety sa dajú rozobrať na časť surovín. Udržiava hodnotu bežného lootu.

---

## 13. Ekonomika a obchod

### 13.1 Meny

- **Náboje** (predvojnová vojenská munícia) – hlavná mena. Dajú sa aj vystreliť, čo z nich robí prirodzený odtok z ekonomiky.
- **Barter** – obchodník berie suroviny ako platbu s koeficientom.
- **Frakčné poukážky** – len na území frakcie, u jej obchodníkov lepší kurz.

### 13.2 Ceny

Každá stanica má **vlastnú ponuku a ceny**. Cena = základná cena × faktor dostupnosti × dopyt × bezpečnosť × politika (clo, embargo) × reputácia hráča. Prepočítava sa raz za herný deň. Obchodné trasy medzi stanicami ovplyvňujú dostupnosť.

### 13.3 Obchodovanie medzi hráčmi

- **Trhovisko** na stanici (ponuky s pevnou cenou) a **aukcia** (časovo obmedzená).
- **Poštový systém** (správy a balíky medzi stanicami – doručenie trvá podľa vzdialenosti).
- **Obchodné kontrakty** (doruč X kusov za Y nábojov) a **konvoje** medzi stanicami (môžu byť prepadnuté).

### 13.4 Ochrana ekonomiky

- Poplatok z obchodu na trhovisku (5–10 %) = odtok mien.
- Nové účty (pod level 5 alebo prvé 3 dni) nemôžu priamo prevádzať predmety ani náboje iným hráčom.
- Minimálne a maximálne ceny na trhovisku podľa základnej ceny (bráni prevodu bohatstva medzi vlastnými účtami).
- Všetky obchody v transakcii, s logom.

### 13.5 Odtoky (aby inflácia nezničila hru)

Opravy, udržiavanie NPC, údržba budov, poplatky, munícia minutá v boji, spotrebné predmety, clo, reset stromu.

---

## 14. Reputácia

- **Osobná reputácia** (slávny/neznámy, čestný/podlý – dve osi).
- **Reputácia u každej frakcie** a **na každej stanici** (−100 až +100).
- **Vzťahy s NPC** (§7.2).

Vplyv: ceny, prístup na stanice (nepriateľ nesmie vstúpiť), dostupnosť úloh, verbovanie, diplomacia, spolupráca. Rozhodnutia hráča menia aj vzťahy medzi NPC a frakciami (napr. zabitie člena frakcie zhorší vzťah celej frakcie a jeho rodiny).

---

## 15. Stanice a základňa

### 15.1 Stanica

Má: obyvateľov (NPC), budovy, sklad, zdroje (jedlo, voda, elektrina, bezpečnosť, pracovná sila, morálka), vlastníka (nikto / NPC frakcia / hráčska frakcia), zákony, clo.

### 15.2 Budovy (každá 5 úrovní)

Obytné priestory, Dielňa (podtypy podľa profesie), Nemocnica, Obchod, Sklad, Zbrojnica, Pestovateľňa (huby, zelenina pod lampami), Chov (ošípané, potkany), Generátor, Filtrácia vody, Strážna veža, Veliteľské centrum, Laboratórium, Tréningová miestnosť.

Výstavba a vylepšenie stojí suroviny, náboje a čas. Budovy majú údržbu.

### 15.3 Hráčovo zázemie

Bežný hráč (bez frakcie) si na stanici môže **prenajať alebo kúpiť priestor** (stánok, dielňu, sklad) od majiteľa stanice. Do neho pridelí naverbované NPC.

### 15.4 Pracoviská

Pozície: Obchodník, Zbrojár, Mechanik, Farmár, Zberač surovín, Lekár, Technik, Výrobca vybavenia, Správca skladu, Strážca.

Postup: získať pracovisko → prideliť NPC → určiť pozíciu → nastaviť produkciu (recept/cieľ) → zabezpečiť suroviny → zbierať výsledky.

**Produkcia za cyklus** = základ × (skill NPC / 50) × úroveň pracoviska × vybavenie NPC × bezpečnosť stanice × morálka NPC.

- Výsledky idú do skladu. **Sklad má strop** (napr. produkcia max 12 reálnych hodín bez vyzdvihnutia), aby neaktívni hráči nemali obrovský náskok a aktívni mali dôvod sa vrátiť.
- Zberač surovín prináša suroviny zo zóny prieskumu stanice (zdieľa obnovu zóny).
- NPC v práci zlepšuje svoj skill.

### 15.5 Spokojnosť obyvateľov

Ak stanica nemá dosť jedla, vody, elektriny alebo bezpečnosti, klesá morálka → protesty (nižšia produkcia) → odchod obyvateľov → podpora inej politickej skupiny (prevrat, prechod k inej frakcii).

---

## 16. Frakcie a politika (slide FRAKCIE)

### 16.1 Frakcia

Názov, znak (editor: tvar, symbol, farby), farby, ideológia (z niekoľkých typov s bonusmi, napr. Militaristická, Obchodná, Náboženská, Technokratická, Anarchistická, Demokratická), vodca, velenie, členovia (hráči aj NPC), stanice, pokladnica a sklad, vojenská sila, reputácia, politické vzťahy, zákony.

**NPC frakcie** majú vlastné záujmy (cieľové stanice, nepriatelia, potreby surovín) a jednoduchú AI, ktorá raz za herný deň rozhoduje (obchod, nábor, nepriateľstvo, útok).

### 16.2 Založenie hráčskej frakcie

- Podmienky: level 15, poplatok, aspoň 3 členovia (hráči alebo NPC), vlajka.
- Frakcia začína bez stanice (len so sídlom v prenajatom priestore) alebo so stanicou, ktorú získa.

### 16.3 Hodnosti a právomoci

Vodca, Zástupca, Veliteľ oddielu, Správca stanice, Obchodník, Výrobca/Mechanik, Prieskumník, Vojak. Každá hodnosť má nastaviteľné práva (sklad, diplomacia, nábor, budovy, vyhlásenie vojny, zákony). Vodca prideľuje hodnosti.

### 16.4 Politika

- Vzťah medzi frakciami: Vojna / Nepriateľstvo / Neutralita / Neútočenie / Obchodná dohoda / Spojenectvo.
- Diplomacia: návrhy zmlúv medzi vodcami (podmienky, platba, trvanie), porušenie zmluvy znižuje reputáciu frakcie u všetkých.
- **Zákony frakcie** (karty s efektmi): napr. prídelový systém (+morálka pri nedostatku, −produkcia), zákaz zbraní na stanici (+bezpečnosť, −obchod so zbraňami), vysoké clo (+príjem, −obchod), branná povinnosť (+vojenská sila, −spokojnosť).
- **Hlasovanie:** demokratické frakcie hlasujú o zákonoch a vojne, autoritatívne rozhoduje vodca (rýchlejšie, ale riziko vzbury).
- Rozhodnutia majú následky na ekonomiku (ceny, trasy) a vzťahy.

### 16.5 Frakčné vojny (s pravidlami)

- Vojnu treba **vyhlásiť 24 reálnych hodín vopred**.
- **Útoky na stanice len v časovom okne** zvolenom obrancom (napr. 2 hodiny večer), aby sa dalo brániť a nikto nebol prepadnutý v noci.
- **Obliehanie:** útočník musí niekoľko cyklov držať tunely k stanici (blokáda, sabotáž) a potom zaútočiť. Záverečná bitka je skupinový ťahový boj + vyhodnotenie sily (obrana stanice, strážne veže, NPC strážcovia).
- **Ochrana:** nová frakcia má 7 dní imunitu, po dobytí stanice má nová správa 48 h ochranu, stanica sa nedá napadnúť častejšie ako raz za 3 dni.
- Ďalšie nástroje: územná kontrola tunelov, špionáž, sabotáž (Infiltrátor), embargo, spoločné operácie spojencov, frakčné kontrakty.

---

## 17. Nepriatelia a bossovia

Kategórie: mutanti, zvieratá, banditi, nepriateľské frakcie, vojenské jednotky (Metro 2), experimentálne bytosti.

Každý nepriateľ: štatistiky, schopnosti, **slabiny a odolnosti** (oheň, strelné, zblízka, svetlo), správanie (útočí v svorke, uteká pri zranení, vyhľadáva svetlo/tmu), loot tabuľka, úroveň nebezpečenstva, záznam v bestiári (odomyká sa postupne: prvé stretnutie → zabitie 10× → odhalené slabiny).

**Bossovia:** 2–3 fázy (zmena správania pri 66 % a 33 % HP), špeciálne útoky, unikátne schopnosti, vlastný príbeh, unikátny loot. Niektorí vyžadujú skupinu (odporúčaná sila je zobrazená).

Vlastný bestiár (pracovné názvy, všetky originálne):
- **Bledáci** – bezsrsté plazivé predátory z tunelov, lovia vo svorkách, citliví na svetlo.
- **Krídlatci** – lietajúci predátori z povrchu, útočia pri východoch.
- **Hrabáci** – podzemné mutanty, prerážajú zo zeme v nestabilných tuneloch (linka D).
- **Vltavský číhač** – obrovský obrnený tvor v zatopených úsekoch pri rieke (boss).
- **Ozvena** – anomália v Metro 2, psychické útoky, záťaž na Vôľu (boss).

---

## 18. Metro 2 a bunkre

- **Metro 2:** samostatná úroveň mapy pod metrom. Vlastné tunely a tajné stanice, vojenské základne, výskumné zariadenia, vládne objekty, uzavreté laboratóriá, unikátni bossovia, vzácne vybavenie, príbehové tajomstvá.
- **Prístup:** cez niekoľko vstupov (napr. technické šachty pri vybraných staniciach). Vyžaduje prístupovú kartu alebo kľúč (z úloh a bunkrov), level 30+, ochrannú výstroj proti radiácii, zásoby a odporúčanú skupinu. Prvý vstup je súčasťou hlavného príbehu.
- **Bunkre:** samostatné lokácie na mape (aj nad Metro 2): vojenské základne, výskumné objekty, núdzové úkryty, sklady, veliteľské centrá, tajné vládne objekty. Niektoré obsadené frakciami (dajú sa dobyť ako stanica), iné opustené (cieľ výprav).
- Vysoké riziko, ale najvzácnejší loot a technológie pre výskum.

---

## 19. Dynamické udalosti

Generuje ich server raz za herný deň na základe stavu sveta (nie úplne náhodne):

Útok mutantov na stanicu (nízka bezpečnosť), strata zásielky, epidémia (nízka hygiena, nemocnica), nedostatok jedla, konflikt frakcií, utečenci, nová nebezpečná lokácia, porucha generátora, prepadnutie konvoja, objavenie tajného bunkra.

Každá udalosť má: trvanie, dopad (ceny, produkcia, morálka, bezpečnosť), úlohy na vyriešenie pre hráčov a frakcie, výsledok podľa toho, či ju niekto vyriešil. Udalosti sa zobrazujú v SPRAVODAJSTVE (rádio stanice).

---

## 20. Multiplayer a PvP

- **Ochrana nováčikov:** do levelu 10 žiadne PvP útoky.
- **Aréna** (súboje hráčov, rebríček, sezónne odmeny), **súboje skupín**, frakčné vojny, dobývanie a obrana staníc, prepadávanie konvojov (len v nebezpečných tuneloch, nie na staniciach), spoločné boss výpravy, sezónne udalosti, rebríčky, spoločné kontrakty.
- **Sezóny:** napr. 3 mesiace, s tematickou udalosťou a odmenami. Progres postavy sa neresetuje.
- **Server kontroluje** všetky výsledky, hody, obchody a inventáre. Obmedzenie počtu požiadaviek (rate limit), validácia všetkých vstupov, logy dôležitých akcií.

---

## 21. Doplnkové systémy

Denník postavy (automatický záznam udalostí a rozhodnutí), Bestiár, Zberateľstvo (predvojnové predmety, sady za bonus), Dokumenty a zápisky (lore), Úspechy, Tituly, Kniha receptov, Knižnica máp (objavené tunely, POI), Domáce zvieratá / pomocníci (napr. pes – bonus na Prieskum a varovanie), Výskum technológií, Spravodajstvo (rádio), Kalendár sveta.

**Výskum:** v Laboratóriu, vyžaduje dokumenty a vzácne materiály (z bunkrov a Metro 2). Odomyká recepty, vylepšenia budov a špičkovú kvalitu výroby.

---

## 22. Rozhranie (hlavné sekcie)

Sekcie: POSTAVA, SKUPINA, FRAKCIE, MAPA, VÝPRAVY, BOJ, INVENTÁR, VÝROBA, OBCHOD, STANICA, ÚLOHY, SOCIÁLNE, BESTIÁR, DENNÍK, VÝSKUM.

**Hrateľnosť na mobile:** 15 sekcií sa nevojde do lišty. Preto:
- **Spodná lišta (5):** STANICA (domov), POSTAVA, MAPA, VÝPRAVY, MENU.
- **MENU** otvára mriežku ostatných sekcií. Na PC je bočný panel so všetkými sekciami.
- **BOJ** nie je položka menu – otvorí sa sám pri súboji. V menu je len história bojov a aréna.
- Sekcia sa zobrazí až keď je odomknutá (napr. FRAKCIE od levelu 15 alebo pri pozvaní, VÝSKUM po postavení laboratória). Nováčika to nezahltí a nie sú tam mŕtve tlačidlá.

**Horná lišta:** náboje, prémiová mena (ak bude), level a XP, HP, kľúčové stavy (hlad/smäd sa zobrazí až pri probléme), čas sveta, notifikácie.

**Vizuálny štýl:** temná post-apokalyptická atmosféra, industriálne kovové a opotrebované materiály, tlmené zemité farby, ilustrácie tušom a farbičkami, výrazná typografia (šablónové nadpisy, čitateľný text), prehľadné štatistiky, rámiky kvality pri predmetoch. Responzívne pre PC aj mobil.

---

## 23. Stanice pražského metra

Pravidlá: zachovať rozpoznateľnosť (názov, architektúra, poloha, história), prispôsobiť post-apokalypse. Každá stanica je dátový záznam: popis, typ, vlastník, budovy, NPC, obchod, loot zóny prieskumu, POI na výpravy, nebezpečenstvá, udalosti, možnosti rozvoja.

**Prestupné uzly:** Můstek (A–B), Muzeum (A–C), Florenc (B–C). Tieto tri sú najvýznamnejšie obchodné a politické centrá.

### 23.1 Štartovacia sada (prvých 12 staníc, detailne)

| Stanica | Linka | Typ | Identita a nápady |
|---|---|---|---|
| **Můstek** | A/B | obchodné centrum | Pod Václavským námestím a Na Příkope. Veľký trh v prestupových chodbách, banková tradícia → zmenárne nábojov. Neutrálna obchodná rada. POI: pivnice historického centra. |
| **Muzeum** | A/C | politické centrum | Pod Národným múzeom. Archív a knižnica – lore, dokumenty, výskum. Sídlo rady veľkých frakcií. POI: depozitáre múzea. |
| **Florenc** | B/C | dopravný a karavánový uzol | Pri autobusovom nádraží. Karavány, nosiči, pašeráci, nájomníci. POI: autobusové garáže, sklady. |
| **Náměstí Míru** | A | pevnosť, úkryt | Najhlbšia stanica, najdlhšie eskalátory. Najbezpečnejšia proti povrchu, „trezor“ metra. POI: kostol sv. Ľudmily na povrchu (náboženská komunita). |
| **Anděl** | B | obytná komunita | Pôvodne Moskevská, zachované reliéfy z obdobia socializmu → nostalgická/ideologická frakcia. POI: obchodné centrá na Smíchove. |
| **Vyšehrad** | C | hraničná, nebezpečná | Stanica pri Nuselskom moste, ktorým trať vedie ponad údolie – úsek vystavený povrchu. Strážna veža, odstreľovači, krídlatci. POI: pevnosť Vyšehrad. |
| **Dejvická** | A | vojenská základňa | Pri Vítěznom námestí a budove generálneho štábu armády. Disciplína, zbrojnica, výcvik. POI: vojenské objekty – vstup k bunkrom. |
| **Hradčanská / Malostranská** | A | obytné, záhrady | Pri Pražskom hrade. Malostranská – pestovanie, Hradčanská – pokojná komunita. POI: Pražský hrad (príbehová lokácia na povrchu). |
| **Staroměstská** | A | kult, tajomstvá | Pod Starým Mestom. Legendy, alchýmia, orloj – mystická komunita. POI: staré pivnice a podzemné chodby centra. |
| **Hlavní nádraží** | C | slum, čierny trh | Pri hlavnej stanici. Preplnené, chudoba, kriminalita, lacný tovar. POI: vlakové tunely a odstavené vlaky. |
| **Nemocnice Motol** | A | medicínske centrum | Pri nemocnici Motol. Lekári, lieky, laboratórium, ale aj riziko nákazy. POI: nemocnica na povrchu (vzácne lieky, nebezpečná). |
| **Kačerov** | C | technický uzol | Depo metra – dielne, opravy, vozne, mechanici. POI: depo a odstavné koľaje. |

### 23.2 Ďalšie stanice (doplniť v etape 9)

- **Linka A:** Nemocnice Motol, Petřiny, Nádraží Veleslavín, Bořislavka, Dejvická, Hradčanská, Malostranská, Staroměstská, Můstek, Muzeum, Náměstí Míru, Jiřího z Poděbrad (pri žižkovskej televíznej veži – rádio a spojenie), Flora, Želivského (cintoríny – hrozivá povesť), Strašnická, Skalka, Depo Hostivař (dielne, vozne).
- **Linka B:** Zličín (depo), Stodůlky, Luka, Lužiny, Hůrka, Nové Butovice, Jinonice, Radlická, Smíchovské nádraží, Anděl, Karlovo náměstí, Národní třída (divadlo – kultúra a propaganda), Můstek, Náměstí Republiky, Florenc, Křižíkova, Invalidovna, Palmovka, Českomoravská, Vysočanská, Kolbenova (priemysel), Hloubětín, Rajská zahrada, Černý Most.
- **Linka C:** Letňany (letisko, výstaviská), Prosek, Střížkov, Ládví, Kobylisy, Nádraží Holešovice, Vltavská (zatopené úseky pri rieke), Florenc, Hlavní nádraží, Muzeum, I. P. Pavlova, Vyšehrad, Pražského povstání, Pankrác, Budějovická, Kačerov, Roztyly, Chodov, Opatov, Háje.
- **Linka D (nedostavaná):** rozostavané tunely v smere Pankrác – juh. Nebezpečná zóna, Hrabáci, vstup k jednému bunkru.

Pred finálnym textom stanice over fakty o skutočnej stanici (architektúra, história) a zapíš zdroj do `docs/DECISIONS.md`.

---

## 24. Dátové modely (prehľad)

Návrh entít, ktoré treba pokryť (presnú podobu prispôsob existujúcej databáze):

- **Character** (spoločné pre hráča aj NPC): id, typ (hráč/NPC), meno, level, xp, povolanie, atribúty, skilly, body schopností, stavy, HP, stamina, morálka, poloha (stanica / aktivita), vlastník (pre NPC v skupine).
- **Player** (účet): id, prihlasovanie, character_id, nastavenia, reputácia osobná.
- **NpcProfile**: character_id, kľúčové/generované, seed, rysy, príbeh, motivácia, potreby, rozvrh, verbovateľnosť, plat.
- **Relationship**: od, k, typ (postava↔postava, postava↔frakcia), hodnota, strach, história zmien.
- **Profession / Skill / SkillTreeNode / CharacterSkillNode**.
- **ItemDefinition** (dáta) / **ItemInstance** (id, definícia, kvalita, životnosť, vlastník, umiestnenie: inventár/sklad/vybavené/trh/pošta).
- **Group**: id, vodca, členovia s rolami, formácia, sklad, práva.
- **Faction**: id, názov, znak, farby, ideológia, vodca, hodnosti a práva, pokladnica, zákony, NPC/hráčska.
- **FactionRelation**: frakcia A, frakcia B, stav, zmluvy, história.
- **Station**: id, linka, poloha, typ, vlastník, zdroje, budovy, zákony, ceny, zóna prieskumu.
- **Building / Workplace / ProductionJob**.
- **Location / POI / LootTable**.
- **Activity** (prieskum, výprava, cestovanie, výroba): id, typ, účastníci, začiatok, koniec, uzly, stav, výsledok, idempotentný kľúč.
- **Combat / CombatLog / DiceRoll**.
- **QuestDefinition / QuestProgress**.
- **WorldEvent**, **WorldClock**.
- **MarketListing / Auction / Mail / Contract / Convoy**.
- **Achievement / Title / JournalEntry / BestiaryEntry / Research**.

---

## 25. Otvorené rozhodnutia (rozhodne autor)

- Územia veľkých frakcií (mená a ideológie sú v `data/frakcie.json`, popis v `docs/FRAKCIE.md`).
- Či bude prémiová mena a čo presne bude predávať (len kozmetika a pohodlie).
- Presná dĺžka sezóny.
- Štartovacie stanice (návrh: Anděl, Florenc, Hlavní nádraží, Kačerov).
