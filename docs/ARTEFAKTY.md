# Anomálie a artefakty

> Tento súbor sa **vytvára automaticky** príkazom `npm run artefakty`. Neupravuj ho ručne – zmeny rob v dátach a príkaz spusti znova.

V hre je **32 artefaktov**, **6 anomálií** a **8 anomálnych zón**.

## Ako pridať alebo upraviť

| Čo | Súbor | Pole |
|---|---|---|
| Artefakt (meno, efekty, cena, žiarenie) | `data/predmety/artefakty.json` | `predmety` |
| Kde artefakt vzniká a ako často | `data/anomalie.json` | `zony[].artefakty` (`id`, `vaha`, voliteľne `podmienka`: `{"noc": true}`, `{"burka": true}`) |
| Anomália (meno, poškodenie, DC, radiácia) | `data/anomalie.json` | `anomalie` |
| Anomálna zóna | `data/anomalie.json` | `zony` + miesto v prieskume stanice (`data/stanice/stanice.json`, `prieskum.miesta`: `{"typ": "anomalia", "nazov": "…", "vaha": 0, "anomalia": "id_zony"}`) |
| Schopnosť artefaktu | `data/pravidla/boj.json` | `schopnosti` (typ musí poznať boj – nové typy treba doprogramovať) |
| Synergie a konflikty | `data/anomalie.json` | `synergie`, `konflikty` |
| Radiácia, búrka, sloty | `data/anomalie.json` | `radiacia`, `burka`, `maxSlotov` |
| Obrázky | `public/obrazky/artefakty/<id>.png`, `public/obrazky/anomalie/<id>.png`, `public/obrazky/zony/<id>.png` | zoznam: `npm run obrazky` |

**Pravidlá, ktoré server kontroluje:** artefakt má slot `artefakt`, aspoň jeden plus (zoznam `plus`) a aspoň jeden mínus; anomália, zóna, nepriatelia a schopnosti musia existovať; podzemná zóna potrebuje `obnovaHodin`, povrchová `poBurke`.

### Vzor nového artefaktu

```json
{
  "id": "novy_artefakt",
  "nazov": "Nový artefakt",
  "kategoria": "artefakty",
  "podkategoria": "elektricka",
  "povod": "povojnovy",
  "rarita": "neobvykly",
  "slot": "artefakt",
  "anomalia": "elektricka",
  "detektor": 1,
  "vaha": 0.3,
  "objem": 0.3,
  "cena": 250,
  "ikona": "🔹",
  "lokality": [],
  "lenLokality": true,
  "recyklacia": {},
  "efekt": {
    "odolnost": {
      "elektrina": 20
    },
    "iniciativa": 1,
    "hluk": 10,
    "radiacia": 2
  },
  "plus": [
    "odolnost",
    "iniciativa"
  ],
  "popis": "Čo hráč vidí na karte.",
  "pribeh": "Legenda o artefakte.",
  "zivotnost": 100
}
```

`detektor` = aká trieda detektora ho odhalí (0 bežné, 1 neobvyklé, 2 vzácne a epické, 3 legendárne). `plus` = ktoré efekty sú výhody (ostatné sú nevýhody).

### Efekty, ktoré môžeš použiť

| Kľúč | Význam |
|---|---|
| `zivoty` | n max. životov |
| `zivotyProc` | n % max. životov |
| `regeneracia` | n % rýchlosť hojenia |
| `regenKolo` | n život v boji každé kolo |
| `zivotyZaHodinu` | n život za hernú hodinu |
| `obrana` | n obrana |
| `utok` | n k útoku |
| `utokStrelny` | n presnosť streľby |
| `utokZblizka` | n k útoku zblízka |
| `poskodenie` | n % poškodenie |
| `krit` | n rozsah kritického zásahu |
| `iniciativa` | n iniciatíva |
| `nosnost` | n kg nosnosť |
| `rychlost` | n % rýchlosť pohybu |
| `hluk` | n % hluk (viac stretnutí) |
| `rychlePrebitie` | rýchle prebitie (zadarmo raz za ťah) |
| `halucinacie` | n % halucinácie v boji |
| `opotrebovanie` | n % opotrebovanie výbavy |
| `radiacia` | n ☢ radiácia za hodinu |
| `odolnost` | n % odolnosť: typ |
| `kocka` | n zručnosť |
| `schopnost` | id schopnosti z `boj.json` |

Typy odolnosti: `strelne` (strelné zbrane), `zblizka` (údery zblízka), `vybuch` (výbuchy a tlak), `ohen` (oheň), `elektrina` (elektrina), `chemia` (kyseliny), `radiacia` (radiácia), `psi` (psychické vlny).

## Anomálie

| | Anomália | Typ zásahu | Poškodenie | ☢ | DC |
|---|---|---|---|---|---|
| ⚡ | **Iskrisko** (`elektricka`) | elektrina | 6–14 | 2 | 13 |
| 🔥 | **Výheň** (`ohniva`) | oheň | 7–15 | 2 | 13 |
| 🌀 | **Ťažisko** (`gravitacna`) | výbuchy a tlak | 8–16 | 1 | 14 |
| 🧪 | **Kyselinová hmla** (`chemicka`) | kyseliny | 5–12 | 3 | 12 |
| ☢️ | **Žiarič** (`radiacna`) | radiácia | 3–8 | 12 | 12 |
| 👁️ | **Šepot** (`psychicka`) | psychické vlny | 4–10 | 1 | 14 |

## Zóny

### 🕳️ Iskriace kolektory (`iskriace_kolektory`)

Káblové kolektory pod Holešovicami. Staré vedenia stále pod prúdom – a niečo ich nabíja zvnútra.

- Stanica: Vltavská · podzemie · nebezpečnosť ☠☠ · ☢ 3
- Anomálie: Iskrisko
- Obnova: 1 artefakt za 20 herných hodín, najviac 3
- Strážcovia: Iskrivec, Tunelový potkan
- Artefakty: Iskrivý kameň (váha 6), Bludička (váha 3), Medená pavučina (váha 2), Elektrické jadro (váha 0.6), Lovcova zrenička (váha 0.5, v noci)

### 🕳️ Horiaci plynovod (`horiaci_plynovod`)

Plynovod pod Pankráckou pláňou horí desať rokov. Plameň nie je vidieť, len cítiť.

- Stanica: Pankrác · podzemie · nebezpečnosť ☠☠ · ☢ 3
- Anomálie: Výheň
- Obnova: 1 artefakt za 22 herných hodín, najviac 3
- Strážcovia: Spálenec, Bandita s nožom
- Artefakty: Škvarok (váha 6), Teplý uhlík (váha 4), Sopečné sklo (váha 2), Fénixovo oko (váha 0.5)

### 🕳️ Ťažká štôlňa pod skalou (`tazka_stolna`)

Zabudnutá štôlňa vo vyšehradskej skale. Kvapky tu padajú nahor a lampy svietia doľava.

- Stanica: Vyšehrad · podzemie · nebezpečnosť ☠☠☠ · ☢ 2
- Anomálie: Ťažisko
- Obnova: 1 artefakt za 26 herných hodín, najviac 3
- Strážcovia: Hrabák, Bledák
- Artefakty: Ťažký kamienok (váha 6), Kostené vlákna (váha 4), Kamenná koža (váha 2), Gravitačné srdce (váha 0.7), Pancierová škrupina (váha 0.25)

### 🕳️ Kyslá krypta (`kysla_krypta`)

Krypta pod kostolom na Jiřího z Poděbrad. Z hrobov stúpa zelená hmla a niekto v nej šepká mená.

- Stanica: Jiřího z Poděbrad · podzemie · nebezpečnosť ☠☠☠ · ☢ 4
- Anomálie: Kyselinová hmla, Šepot
- Obnova: 1 artefakt za 24 herných hodín, najviac 3
- Strážcovia: Žravá slizovka, Šepkár
- Artefakty: Kyslá perla (váha 6), Mliečne sklo (váha 4), Zelená hniloba (váha 2.5), Krvavý kryštál (váha 0.6), Kvapka ticha (váha 0.6), Zrkadlový črep (váha 1.5)

### 🏚️ Petřín – Krivé zrkadlá (`petrinske_zrkadla`)

Kopec nad mestom. Bludisko zrkadiel sa rozrástlo cez celý park a v každom zrkadle stojí niekto iný.

- Stanica: Smíchovské nádraží · povrch · nebezpečnosť ☠☠☠☠ · ☢ 10
- Anomálie: Ťažisko, Šepot
- Obnova: po radiačnej búrke 2 ks, najviac 3
- Strážcovia: Šepkár, Bledák
- Artefakty: Zrkadlový črep (váha 4), Spevavý kryštál (váha 3), Tieňová esencia (váha 1), Presýpacie hodiny (váha 0.5), Čierna bublina (váha 0.5), Kameň mlčania (váha 0.12, po búrke)

### 🏚️ Letenská pláň (`letenska_plan`)

Planina nad Vltavou. Kyvadlo metronómu sa stále hýbe a nad ním sa krúti búrkový mrak, ktorý nikdy neodíde.

- Stanica: Vltavská · povrch · nebezpečnosť ☠☠☠☠ · ☢ 14
- Anomálie: Iskrisko, Žiarič
- Obnova: po radiačnej búrke 2 ks, najviac 3
- Strážcovia: Iskrivec, Bandita s pištoľou
- Artefakty: Hrdzavá slza (váha 4), Olovená hruda (váha 2.5), Elektrické jadro (váha 1), Fázové klbko (váha 0.5), Srdce búrky (váha 0.12, v noci, po búrke)

### 🏚️ Spálené Staré Mesto (`spalene_stare_mesto`)

Uličky okolo Prašnej brány. Domy stoja, ale vnútri je len popol a zelená hmla.

- Stanica: Náměstí Republiky · povrch · nebezpečnosť ☠☠☠ · ☢ 10
- Anomálie: Výheň, Kyselinová hmla
- Obnova: po radiačnej búrke 2 ks, najviac 3
- Strážcovia: Spálenec, Žravá slizovka
- Artefakty: Škvarok (váha 4), Sopečné sklo (váha 3), Kyslá perla (váha 3), Kyselinové srdce (váha 0.5), Fénixovo oko (váha 0.6)

### 🏚️ Žižkovská veža – Žiarič (`zizkovsky_ziaric`)

Veža nad Žižkovom. Jej päty sú obrastené kryštálmi a vo vrchole niečo svieti. Kto tam vystúpi, svieti potom tiež.

- Stanica: Hlavní nádraží · povrch · nebezpečnosť ☠☠☠☠☠ · ☢ 25
- Anomálie: Žiarič, Šepot
- Obnova: po radiačnej búrke 1 ks, najviac 2
- Strážcovia: Strážca jadra, Šepkár, Hrabák
- Artefakty: Hrdzavá slza (váha 3), Olovená hruda (váha 3), Krvavý kryštál (váha 1), Posledný dych (váha 0.15, po búrke), Slnko podzemia (váha 0.12, po búrke)

## Artefakty

### Bežný (8)

| | Artefakt | Anomália | Výhody | Nevýhody | Cena |
|---|---|---|---|---|---|
| 🔹 | **Iskrivý kameň** (`iskrivy_kamien`) | Iskrisko | +15 % odolnosť: elektrina<br>+1 iniciatíva | -5 % odolnosť: oheň<br>+1 ☢ radiácia za hodinu | 90 |
| 🪨 | **Škvarok** (`skvarok`) | Výheň | +20 % odolnosť: oheň | -2 kg nosnosť<br>+1 ☢ radiácia za hodinu | 80 |
| 🫧 | **Kyslá perla** (`kysla_perla`) | Kyselinová hmla | +20 % odolnosť: kyseliny | -3 max. životov<br>+1 ☢ radiácia za hodinu | 85 |
| ⚫ | **Ťažký kamienok** (`tazky_kamienok`) | Ťažisko | +5 kg nosnosť | -5 % rýchlosť pohybu<br>+1 ☢ radiácia za hodinu | 80 |
| 🥛 | **Mliečne sklo** (`mliecne_sklo`) | Šepot | +15 % odolnosť: psychické vlny<br>+1 Všímavosť | +5 % halucinácie v boji<br>+1 ☢ radiácia za hodinu | 95 |
| 🟤 | **Hrdzavá slza** (`hrdzava_slza`) | Žiarič | +15 % odolnosť: radiácia<br>-1 ☢ radiácia za hodinu | -4 max. životov | 110 |
| 🦴 | **Kostené vlákna** (`kostene_vlakna`) | Ťažisko | +10 % odolnosť: údery zblízka | -1 iniciatíva<br>+1 ☢ radiácia za hodinu | 85 |
| 🔸 | **Teplý uhlík** (`teply_uhlik`) | Výheň | +20 % rýchlosť hojenia | -10 % odolnosť: kyseliny<br>+1 ☢ radiácia za hodinu | 95 |

### Neobvyklý (8)

| | Artefakt | Anomália | Výhody | Nevýhody | Cena |
|---|---|---|---|---|---|
| 💡 | **Bludička** (`bludicka`) | Iskrisko | +2 Všímavosť<br>+1 presnosť streľby | +15 % hluk (viac stretnutí)<br>+2 ☢ radiácia za hodinu | 220 |
| 🪖 | **Kamenná koža** (`kamenna_koza`) | Ťažisko | +1 obrana<br>+10 % odolnosť: strelné zbrane | -10 % rýchlosť pohybu<br>+2 ☢ radiácia za hodinu | 260 |
| 🎵 | **Spevavý kryštál** (`spevavy_kristal`) | Šepot | +2 Vyjednávanie<br>+1 Obchod | +8 % halucinácie v boji<br>-10 % odolnosť: psychické vlny<br>+1 ☢ radiácia za hodinu | 240 |
| 🕸️ | **Medená pavučina** (`medena_pavucina`) | Iskrisko | rýchle prebitie (zadarmo raz za ťah)<br>+1 presnosť streľby | -15 % odolnosť: elektrina<br>+2 ☢ radiácia za hodinu | 250 |
| 🟢 | **Zelená hniloba** (`zelena_hniloba`) | Kyselinová hmla | +1 život v boji každé kolo<br>+30 % rýchlosť hojenia | -15 % odolnosť: kyseliny<br>+2 ☢ radiácia za hodinu | 230 |
| 🔺 | **Sopečné sklo** (`sopecne_sklo`) | Výheň | +8 % poškodenie | -15 % odolnosť: oheň<br>+2 ☢ radiácia za hodinu | 260 |
| 🪞 | **Zrkadlový črep** (`zrkadlovy_strep`) | Šepot | +25 % odolnosť: psychické vlny<br>+1 iniciatíva | -1 Vyjednávanie<br>+1 ☢ radiácia za hodinu | 230 |
| 🩶 | **Olovená hruda** (`olovena_hruda`) | Žiarič | +30 % odolnosť: radiácia<br>-2 ☢ radiácia za hodinu | -6 kg nosnosť<br>-5 % rýchlosť pohybu | 280 |

### Vzácny (7)

| | Artefakt | Anomália | Výhody | Nevýhody | Cena |
|---|---|---|---|---|---|
| 🩸 | **Krvavý kryštál** (`krvavy_kristal`) | Kyselinová hmla | +15 % rýchlosť hojenia<br>+10 % max. životov<br>✦ Krvavá regenerácia: Keď zabiješ nepriateľa, obnovíš 10 % max. životov. | -2 život za hernú hodinu<br>+2 ☢ radiácia za hodinu | 600 |
| 🔋 | **Elektrické jadro** (`elektricke_jadro`) | Iskrisko | +25 % rýchlosť pohybu<br>rýchle prebitie (zadarmo raz za ťah)<br>+2 iniciatíva<br>✦ Elektrostatický výboj: Keď ťa niekto zasiahne zblízka, s 50 % šancou dostane výboj 1k6+2. | -15 % odolnosť: elektrina<br>+3 ☢ radiácia za hodinu | 650 |
| 🌑 | **Gravitačné srdce** (`gravitacne_srdce`) | Ťažisko | +15 kg nosnosť<br>+20 % odolnosť: výbuchy a tlak<br>✦ Gravitačná vlna: Odhodí všetkých nepriateľov zblízka ďaleko a zraní ich za 1k6. | -15 % rýchlosť pohybu<br>+3 ☢ radiácia za hodinu | 700 |
| 🌫️ | **Tieňová esencia** (`tienova_esencia`) | Šepot | -30 % hluk (viac stretnutí)<br>+15 % rýchlosť pohybu<br>+2 Zakrádanie<br>✦ Tieňový závoj: Na jedno kolo zmizneš – nepriatelia ťa nezasiahnu a nepribližujú sa. | -20 % max. životov<br>+2 ☢ radiácia za hodinu | 680 |
| 🔥 | **Fénixovo oko** (`fenixovo_oko`) | Výheň | +25 % odolnosť: oheň<br>+20 % rýchlosť hojenia<br>✦ Znovuzrodenie: Raz za boj ťa pri smrteľnom zásahu vráti s 25 % životov a popáli nepriateľov zblízka. | -10 % odolnosť: radiácia<br>+3 ☢ radiácia za hodinu | 720 |
| 👁️ | **Lovcova zrenička** (`lovcova_zrenicka`) | Iskrisko | +2 presnosť streľby<br>+1 rozsah kritického zásahu<br>✦ Lovec: Prvé dve kolá boja vidíš každý pohyb: +3 k útoku. | +10 % halucinácie v boji<br>+2 ☢ radiácia za hodinu | 620 |
| 💧 | **Kvapka ticha** (`kvapka_ticha`) | Kyselinová hmla | -25 % hluk (viac stretnutí)<br>+1 Zakrádanie<br>+10 % odolnosť: psychické vlny | -1 k útoku<br>+2 ☢ radiácia za hodinu | 580 |

### Epický (5)

| | Artefakt | Anomália | Výhody | Nevýhody | Cena |
|---|---|---|---|---|---|
| 🛡️ | **Pancierová škrupina** (`pancierova_skrupina`) | Ťažisko | +2 obrana<br>+20 % odolnosť: strelné zbrane<br>+15 % odolnosť: výbuchy a tlak<br>✦ Energetický štít: Štít pohltí ďalších 15 poškodenia (do konca ďalšieho ťahu nepriateľov). | -20 % rýchlosť pohybu<br>-2 iniciatíva<br>+4 ☢ radiácia za hodinu | 1400 |
| ⏳ | **Presýpacie hodiny** (`presypacie_hodiny`) | Šepot | +3 iniciatíva<br>+10 % rýchlosť pohybu<br>✦ Časová deformácia: Čas okolo teba spomalí: získaš 3 akčné body navyše. Stojí 2 ☢. | -15 % max. životov<br>+10 % halucinácie v boji<br>+4 ☢ radiácia za hodinu | 1500 |
| 🫥 | **Čierna bublina** (`cierna_bublina`) | Ťažisko | +20 % odolnosť: údery zblízka<br>+1 obrana<br>✦ Anomálna gravitácia: Pritiahne všetkých nepriateľov k tebe; jedno kolo neútočia. | -20 % odolnosť: psychické vlny<br>+4 ☢ radiácia za hodinu | 1350 |
| 🧶 | **Fázové klbko** (`fazove_klbko`) | Iskrisko | +2 obrana<br>+2 Zakrádanie<br>✦ Fázový posun: Na jeden ťah nepriateľov prechádzaš hmotou: ich útoky majú −10. | -2 život za hernú hodinu<br>+30 % opotrebovanie výbavy<br>+3 ☢ radiácia za hodinu | 1300 |
| 💚 | **Kyselinové srdce** (`kyselinove_srdce`) | Kyselinová hmla | +12 % poškodenie<br>+2 k útoku zblízka<br>✦ Žieravý dotyk: Tvoje údery zblízka pália kyselinou: +1k4 poškodenia. | -25 % odolnosť: kyseliny<br>-10 % max. životov<br>+4 ☢ radiácia za hodinu | 1250 |

### Legendárny (4)

| | Artefakt | Anomália | Výhody | Nevýhody | Cena |
|---|---|---|---|---|---|
| 🕯️ | **Posledný dych** (`posledny_dych`) | Šepot | +15 % max. životov<br>+30 % odolnosť: psychické vlny<br>✦ Posledná šanca: Pri smrteľnom zásahu prežiješ s polovicou životov. Potom sviečka horí znova až po 2 herných dňoch. | -3 život za hernú hodinu<br>+6 ☢ radiácia za hodinu | 3200 |
| ☀️ | **Slnko podzemia** (`slnko_podzemia`) | Žiarič | +3 život v boji každé kolo<br>+60 % rýchlosť hojenia<br>+40 % odolnosť: radiácia<br>✦ Žiarenie: Nepriatelia zblízka dostanú každé kolo 1k4 žiarenia. Ty +1 ☢ za kolo. | +10 % halucinácie v boji<br>+8 ☢ radiácia za hodinu | 3500 |
| 🌩️ | **Srdce búrky** (`srdce_burky`) | Iskrisko | +2 k útoku<br>+15 % poškodenie<br>+3 iniciatíva<br>✦ Búrlivý výboj: Blesk zasiahne všetkých nepriateľov za 2k6. | -30 % odolnosť: elektrina<br>+50 % opotrebovanie výbavy<br>+5 ☢ radiácia za hodinu | 3400 |
| 🗿 | **Kameň mlčania** (`kamen_mlcania`) | Ťažisko | +3 obrana<br>+15 % odolnosť: strelné zbrane<br>+15 % odolnosť: údery zblízka<br>+15 % odolnosť: výbuchy a tlak<br>+15 % odolnosť: oheň<br>+15 % odolnosť: elektrina<br>+15 % odolnosť: kyseliny<br>✦ Kamenná hora: Do konca ťahu nepriateľov dostaneš polovičné poškodenie a žiadne kritické zásahy. | -25 % rýchlosť pohybu<br>-10 kg nosnosť<br>+5 ☢ radiácia za hodinu | 3000 |

## Synergie a konflikty

- ✦ **Krvavý oheň** (Krvavý kryštál + Fénixovo oko): Krv a oheň sa navzájom živia: +2 životy v boji každé kolo.
- ✦ **Uzemnenie** (Iskrivý kameň + Elektrické jadro): Kameň odvádza prúd jadra: +20 % odolnosť proti elektrine.
- ✦ **Tichý lovec** (Tieňová esencia + Lovcova zrenička): Nevidia ťa, ty vidíš ich: +1 kritický zásah, ešte tichší pohyb.
- ✦ **Olovená kostra** (Olovená hruda + Hrdzavá slza): Spolu pohltia ďalšie žiarenie.
- ⚠ **Vriaca krv** (Fénixovo oko + Kyselinové srdce): Oheň a kyselina sa v tebe bijú: −3 životy za hodinu, halucinácie.
- ⚠ **Zastavený zvuk** (Presýpacie hodiny + Kvapka ticha): Čas a ticho sa navzájom rušia: −4 iniciatíva.
- ⚠ **Dve ťažiská** (Gravitačné srdce + Čierna bublina): Dve ťažiská ťa trhajú na kusy: −20 % rýchlosť, −2 obrana.

- ✦ **Rezonancia**: 3 a viac artefaktov z rovnakej anomálie rezonuje: +15 % odolnosť proti jej typu, ale +2 ☢ za hodinu.
