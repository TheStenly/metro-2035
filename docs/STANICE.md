# Stanice metra

V hre je všetkých **58 staníc** liniek A, B a C v skutočnom poradí. Prestupné stanice sú Můstek (A/B), Muzeum (A/C)
a Florenc (B/C). Cestuje sa len medzi susednými stanicami na linke.

- **Hotové stanice** (4) sú v `data/stanice/stanice.json`: popis, typ, frakcia, obchodník, lekár, prieskum a NPC.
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
Podmienky (predvolené v `sablona.json → obsadenie`, každá kostra ich môže zmeniť):
- hráč je **vodca stanice** – obsadená stanica sa pripojí k jeho ríši (vodca je vždy jeden),
- dokončil na stanici aspoň **3 prieskumy**,
- pokladnica jeho hlavnej stanice zaplatí **150 💰**,
- hlavná stanica má aspoň **250 obyvateľov** a **40** z nich sa presťahuje.

Po obsadení má stanica vlastnú správu (hodnoty, zásoby, zákony) podľa `sablona.json → sprava` a vedie ju vodca ríše,
kým nevymenuje správcu (Správa → Ríša). Obsadenie robí server (`server/logika/obsadenie.js`).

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
| 9 | Můstek | `mustek` | 🟡 kostra (prestup A/B) |
| 10 | Muzeum | `muzeum` | 🟡 kostra (prestup A/C) |
| 11 | Náměstí Míru | `namesti_miru` | 🟡 kostra |
| 12 | Jiřího z Poděbrad | `jiriho_z_podebrad` | 🟡 kostra |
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
| 9 | Smíchovské nádraží | `smichovske_nadrazi` | 🟡 kostra |
| 10 | Anděl | `andel` | ✅ hotová |
| 11 | Karlovo náměstí | `karlovo_namesti` | 🟡 kostra |
| 12 | Národní třída | `narodni_trida` | 🟡 kostra |
| 13 | Můstek | `mustek` | 🟡 kostra (prestup A/B) |
| 14 | Náměstí Republiky | `namesti_republiky` | 🟡 kostra |
| 15 | Florenc | `florenc` | ✅ hotová (prestup B/C) |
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
| 7 | Vltavská | `vltavska` | 🟡 kostra |
| 8 | Florenc | `florenc` | ✅ hotová (prestup B/C) |
| 9 | Hlavní nádraží | `hlavni_nadrazi` | ✅ hotová |
| 10 | Muzeum | `muzeum` | 🟡 kostra (prestup A/C) |
| 11 | I. P. Pavlova | `ip_pavlova` | 🟡 kostra |
| 12 | Vyšehrad | `vysehrad` | 🟡 kostra |
| 13 | Pražského povstání | `prazskeho_povstani` | 🟡 kostra |
| 14 | Pankrác | `pankrac` | 🟡 kostra |
| 15 | Budějovická | `budejovicka` | 🟡 kostra |
| 16 | Kačerov | `kacerov` | ✅ hotová |
| 17 | Roztyly | `roztyly` | 🟡 kostra |
| 18 | Chodov | `chodov` | 🟡 kostra |
| 19 | Opatov | `opatov` | 🟡 kostra |
| 20 | Háje | `haje` | 🟡 kostra |
