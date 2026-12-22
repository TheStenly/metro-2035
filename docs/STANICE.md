# Stanice metra

V hre je všetkých **58 staníc** liniek A, B a C v skutočnom poradí. Prestupné stanice sú Můstek (A/B), Muzeum (A/C)
a Florenc (B/C). Cestuje sa len medzi susednými stanicami na linke.

- **Hotové stanice** (12) sú v `data/stanice/stanice.json`: popis, typ, frakcia, obchodník, lekár, prieskum a NPC.
  Ich správu nájdeš v `data/sprava/stanice.json`.
- **Kostry** (54) sú v `data/stanice/kostry.json`: zatiaľ len názov a linka. Kým ich nedokončíš, platí pre ne šablóna
  `data/stanice/sablona.json`. Sú to opustené stanice: dá sa na ne prísť, **preskúmať** ich a po splnení podmienok
  **obsadiť**.

## Ako dokončiť stanicu (krok za krokom)
1. V `data/stanice/kostry.json` nájdi stanicu podľa `id` a dopíš polia, ktoré chceš (všetko je voliteľné):
   - `popis` – text stanice,
   - `typ` – obytna / obchodna / slum / technicka,
   - `prieskum` – vlastné okolie stanice (vzor: Anděl v `stanice.json`),
   - `obsadenie` – vlastné podmienky obsadenia (napr. `{ "prieskumov": 5, "cena": 300 }`).
   Čo vyplníš, prepíše šablónu. Prázdne pole `popis: ""` sa ignoruje.
2. Keď má stanica dostať obchodníka, lekára, NPC a vlastnú vládu, presuň ju do `data/stanice/stanice.json`
   (doplň `obchodnik`, `lekar`, `frakcia`) a pridaj jej správu do `data/sprava/stanice.json`
   (vzor: ostatné stanice; rada = NPC zo stanice). Server pri štarte skontroluje, či niečo nechýba.
3. Úseky trate: predvolený úsek má 3 minúty a DC 10 (`sablona.json → spojenie`). Konkrétny úsek upravíš
   v `data/stanice/spojenia.json → upravy`.
4. `npm test` – testy overia, že všetky stanice sú na linkách a majú spojenia.

## Obsadenie opustenej stanice
Podmienky sú predvolené v `sablona.json → obsadenie` a každá kostra ich môže zmeniť. Obsadenie robí server (`server/logika/obsadenie.js`).
Stanicu môže obsadiť **ktokoľvek**, dvoma cestami:

**1. Bežný hráč (bez vlastnej stanice) – endgame cieľ samotára**
- naverbuje aspoň **40 osadníkov** (Stanica → Život → Osadníci) na obývaných staniciach,
- dokončí na stanici **3 prieskumy**,
- zaplatí **200 💰** zo svojich nábojov.

Stanica je potom **jeho vlastná samostatná stanica**: stane sa jej občanom a vodcom (z predošlej stanice odchádza z funkcií).
Odtiaľ môže budovať ríšu ako ktorýkoľvek vodca.

**2. Vodca stanice (alebo ríše)**
- **3 prieskumy**, pokladnica hlavnej stanice zaplatí **150 💰**,
- osadníkov dá hlavná stanica (aspoň **250 obyvateľov**, odíde **40**), alebo vodca privedie vlastných naverbovaných.

Stanica sa pripojí k jeho ríši. **Automaticky prevezme zákony a ústavu hlavnej stanice** a rozbehnuté hlasovania na nej sa zrušia.

**Verbovanie osadníkov** (`sablona.json → verbovanie`):
- **3 💰 za človeka.** Na spokojnej stanici je to drahšie, na nespokojnej lacnejšie. Ak stanica vyžaduje povolenky na odchod, platí sa príplatok.
- Ľudia naozaj odídu z tej stanice.
- Stanica neklesne pod 60 % svojej pôvodnej populácie.
- Na jednej stanici presvedčíš najviac 25 ľudí za deň a naraz môžeš mať najviac 150 osadníkov.
- Po 5 dňoch čakania osadníci začnú odchádzať (10 % denne).

### Linka A (17 staníc)

| # | Stanica | id | Stav |
|---|---|---|---|
| 1 | Nemocnice Motol | `nemocnice_motol` | 🟡 kostra |
| 2 | Petřiny | `petriny` | 🟡 kostra |
| 3 | Nádraží Veleslavín | `nadrazi_veleslavin` | 🟡 kostra |
| 4 | Bořislavka | `borislavka` | 🟡 kostra |
| 5 | Dejvická | `dejvicka` | 🟡 kostra |
| 6 | Hradčanská | `hradcanska` | 🟡 kostra |
| 7 | Malostranská | `malostranska` | 🟡 kostra |
| 8 | Staroměstská | `staromestska` | 🟡 kostra |
| 9 | Můstek | `mustek` | ✅ hotová – hlavná stanica Cechu (prestup A/B) |
| 10 | Muzeum | `muzeum` | ✅ hotová – hlavná stanica Rudej zástavy (prestup A/C) |
| 11 | Náměstí Míru | `namesti_miru` | 🟡 kostra |
| 12 | Jiřího z Poděbrad | `jiriho_z_podebrad` | ✅ hotová – malá, skoro prázdna |
| 13 | Flora | `flora` | 🟡 kostra |
| 14 | Želivského | `zelivskeho` | 🟡 kostra |
| 15 | Strašnická | `strasnicka` | 🟡 kostra |
| 16 | Skalka | `skalka` | 🟡 kostra |
| 17 | Depo Hostivař | `depo_hostivar` | 🟡 kostra |

### Linka B (24 staníc)

| # | Stanica | id | Stav |
|---|---|---|---|
| 1 | Zličín | `zlicin` | 🟡 kostra |
| 2 | Stodůlky | `stodulky` | 🟡 kostra |
| 3 | Luka | `luka` | 🟡 kostra |
| 4 | Lužiny | `luziny` | 🟡 kostra |
| 5 | Hůrka | `hurka` | 🟡 kostra |
| 6 | Nové Butovice | `nove_butovice` | 🟡 kostra |
| 7 | Jinonice | `jinonice` | 🟡 kostra |
| 8 | Radlická | `radlicka` | 🟡 kostra |
| 9 | Smíchovské nádraží | `smichovske_nadrazi` | ✅ hotová – malá, skoro prázdna |
| 10 | Anděl | `andel` | ✅ hotová |
| 11 | Karlovo náměstí | `karlovo_namesti` | 🟡 kostra |
| 12 | Národní třída | `narodni_trida` | 🟡 kostra |
| 13 | Můstek | `mustek` | ✅ hotová – hlavná stanica Cechu (prestup A/B) |
| 14 | Náměstí Republiky | `namesti_republiky` | ✅ hotová – trh Cechu |
| 15 | Florenc | `florenc` | ✅ hotová – hlavná stanica Železného poriadku (prestup B/C) |
| 16 | Křižíkova | `krizikova` | 🟡 kostra |
| 17 | Invalidovna | `invalidovna` | 🟡 kostra |
| 18 | Palmovka | `palmovka` | 🟡 kostra |
| 19 | Českomoravská | `ceskomoravska` | 🟡 kostra |
| 20 | Vysočanská | `vysocanska` | 🟡 kostra |
| 21 | Kolbenova | `kolbenova` | 🟡 kostra |
| 22 | Hloubětín | `hloubetin` | 🟡 kostra |
| 23 | Rajská zahrada | `rajska_zahrada` | 🟡 kostra |
| 24 | Černý Most | `cerny_most` | 🟡 kostra |

### Linka C (20 staníc)

| # | Stanica | id | Stav |
|---|---|---|---|
| 1 | Letňany | `letnany` | 🟡 kostra |
| 2 | Prosek | `prosek` | 🟡 kostra |
| 3 | Střížkov | `strizkov` | 🟡 kostra |
| 4 | Ládví | `ladvi` | 🟡 kostra |
| 5 | Kobylisy | `kobylisy` | 🟡 kostra |
| 6 | Nádraží Holešovice | `nadrazi_holesovice` | 🟡 kostra |
| 7 | Vltavská | `vltavska` | ✅ hotová – malá, skoro prázdna |
| 8 | Florenc | `florenc` | ✅ hotová – hlavná stanica Železného poriadku (prestup B/C) |
| 9 | Hlavní nádraží | `hlavni_nadrazi` | ✅ hotová |
| 10 | Muzeum | `muzeum` | ✅ hotová – hlavná stanica Rudej zástavy (prestup A/C) |
| 11 | I. P. Pavlova | `ip_pavlova` | 🟡 kostra |
| 12 | Vyšehrad | `vysehrad` | ✅ hotová – obec veriacich |
| 13 | Pražského povstání | `prazskeho_povstani` | 🟡 kostra |
| 14 | Pankrác | `pankrac` | ✅ hotová – úradníci a mýto |
| 15 | Budějovická | `budejovicka` | 🟡 kostra |
| 16 | Kačerov | `kacerov` | ✅ hotová |
| 17 | Roztyly | `roztyly` | 🟡 kostra |
| 18 | Chodov | `chodov` | 🟡 kostra |
| 19 | Opatov | `opatov` | 🟡 kostra |
| 20 | Háje | `haje` | 🟡 kostra |

## Hlavné stanice frakcií (2026-12-22)

Tri veľké frakcie začínajú každá jednou hlavnou stanicou a musia sa rozrastať:

| Stanica | Frakcia | Vláda | Vodca | Ako rastie |
|---|---|---|---|---|
| Můstek | Cech | obchodná republika | Leopold Šafránek | diplomacia (ponuky pripojenia), osídľovanie |
| Muzeum | Rudá zástava | stranícka diktatúra | Bohuslav Kraus | nátlak a prevzatie staníc v núdzi, osídľovanie |
| Florenc | Železný poriadok | autokracia | Oldřich Stach | ohlásené útoky, osídľovanie |

Územie frakcie = hlavná stanica + stanice jej ríše (ukazuje sa v hlavičke stanice a v Menu → Frakcie).
Pravidlá rastu sú v `data/frakcie.json` (`rastPravidla`, pri frakcii `rast.sposoby`), logika v `server/logika/frakcieRast.js`.
Frakcia rastie sama, len kým jej hlavnú stanicu vedie NPC. Na stanice vedené hráčmi zatiaľ neútočí ani na ne netlačí (`utokNaHracov`, `natlakNaHracov` = false).
