# Rozhodnutia

| Dátum | Rozhodnutie | Dôvod |
|---|---|---|
| 2026-12-21 | Nový projekt od nuly v repozitári metro-2035 podľa `GAME_DESIGN.md`. | Požiadavka autora. |
| 2026-12-21 | Node.js + Express + `node:sqlite` + čistý JavaScript bez build kroku. | Jednoduché, zadarmo, nič sa nekompiluje, funguje na Windows aj Mac, rovnaké ako v predchádzajúcom projekte autora. |
| 2026-12-21 | Texty len po slovensky, priamo v dátach. | Rýchlejší vývoj; preklad sa dá doplniť neskôr. |
| 2026-12-21 | Peniaze (armádne náboje) sú číslo pri postave, nie predmet v batohu. | Jednoduchšie a bez rizika duplikácie. Strata peňazí pri porážke sa dá doplniť neskôr. |
| 2026-12-21 | Boj: najprv ťahá hráč (alebo všetci nepriatelia, ak vyhrajú iniciatívu), potom všetci nepriatelia naraz. | Plné poradie iniciatívy pre každého účastníka príde so skupinami (etapa 3). |
| 2026-12-21 | Krytie: akcia „Do krytu“ zvýši kryt o 1 (max 2), pohyb ho zruší. Na blízko kryt nepomáha. | Jednoduché na mobile, stále taktické. |
| 2026-12-21 | Porážka: 1 život, „ťažko zranený“ (−2 k hodom, 30 min), polovica koristi z prieskumu a 50 % stohovateľných vecí z batohu prepadne. | GAME_DESIGN §0: smrť netrestá prehnane. |
| 2026-12-21 | Čiastočný úspech v udalosti = výsledok úspechu + 2–5 zranenia. Kritický úspech = dvojnásobné XP. | GAME_DESIGN §4. |
| 2026-12-21 | Životy sa na stanici dopĺňajú 2 % za minútu (počas prieskumu a boja nie). | Krátke sedenie má zmysel, ošetrovňa je skratka za náboje. |
| 2026-12-21 | Opotrebovanie: zbraň stratí 1 bod životnosti s 25 % šancou pri použití, brnenie s 30 % pri zásahu. | Simulácia: pri 100 % sa nôž rozpadol po troch bojoch. |
| 2026-12-21 | Vyváženie podľa simulácie 40 prieskumov na povolanie: úroveň 2 po 5–10 prieskumoch, ~15 nábojov za prieskum, prehra v ~5–10 % bojov. | Hrateľnosť, overiteľné príkazom `npm run simulacia`. |
| 2026-12-21 | Spodná lišta: Stanica, Postava, Prieskum, Inventár, Menu. Mapa sa ukáže až s cestovaním (etapa 5). | Žiadne nefunkčné tlačidlá (CLAUDE.md pravidlo 3). |
| 2026-12-21 | Štartovacie stanice: Anděl, Florenc, Hlavní nádraží, Kačerov (vyberie sa podľa volieb z prvých rokov). | GAME_DESIGN §25 – návrh, autor môže zmeniť. |
| 2026-12-21 | Rarita (ako často) a kvalita (ako dobre spravené) sú oddelené. Stav sa pri zbraniach a oblečení počíta zo životnosti, pri jedle a liekoch je uložený. | Looting zadanie: rarita ≠ kvalita; jeden zdroj pravdy pre opotrebovanie. |
| 2026-12-21 | Generátor vyberá z celej databázy predmetov podľa váh lokality, nie z ručných tabuliek. Staré tabuľky (`korist.json`) ostali len pre zvieratá a nepriateľov. | Nový predmet sa sám objaví na správnych miestach bez zmeny tabuliek. |
| 2026-12-21 | Vyčerpanie miest je spoločné pre všetkých hráčov (nie osobné). | Looting §10: regióny sa vyčerpávajú, hráči súperia o miesta. |
| 2026-12-21 | Unikát sa zarezervuje už pri vygenerovaní; ak sa nezmestí alebo prepadne pri porážke, vráti sa do sveta. | Dvaja hráči nemôžu naraz nájsť posledný kus. |
| 2026-12-21 | Značky a výrobcovia predmetov sú vymyslené (napr. čokoláda „Pražanka“), skutočné sú len všeobecné typy (vz. 58, vz. 61). | Ochranné známky. |
| 2026-12-21 | Výrobky z dielne idú do skladu, suroviny sa berú najprv zo skladu. Vlastná oprava len po hranicu stavu, obchodník opraví úplne. | Dielňa je na stanici; obchodník má zmysel aj keď vieš opravovať. |
| 2026-12-21 | Trh: predaj zníži výkupnú cenu o 3 % za kus (max −50 %), nákup zvýši cenu, obnova 0,05 kusu za minútu. | Proti farmeniu jednej veci; čísla v `pravidla/ekonomika.json`. |
| 2026-12-21 | NPC: stav postavy (živá, mŕtva, kde je, nálada, zamestnávateľ) je spoločný pre svet; vzťah, spomienky, tajomstvá a úloha patria každému hráčovi zvlášť. | Multiplayer: smrť postavy musí platiť pre všetkých, ale každý hráč si buduje vlastný vzťah. |
| 2026-12-21 | Nálada NPC a práca spoločníkov sa dopočítajú pri načítaní za uplynulý čas, nič nebeží na pozadí. | Lacné, bez plánovača, rovnaké ako regenerácia životov. |
| 2026-12-21 | Spoločník dáva na prieskume bonus podľa špecializácie, v boji zatiaľ nebojuje sám. Max 3 spoločníci. | Plný boj v skupine príde s etapou 3. |
| 2026-12-21 | Smrť unikátneho NPC je trvalá, oživiť môže len správca hry. Po smrti obchodníka/lekára službu vedie náhradník (+25 % ceny, −20 % výkup, ošetrenie +50 %), zberateľ zmizne. | Zadanie NPC §13: strata služieb, ale hra sa nezasekne. |
| 2026-12-21 | Cestovanie medzi štartovacími stanicami bez mapy (úseky s časom a hodom na prežitie). | Bez neho by sa nedalo stretnúť NPC z iných staníc; mapa ostáva skrytá do etapy 5. |
| 2026-12-21 | Dialógy pražských postáv sú po česky, ostatné po slovensky (podľa pôvodu postavy). | Zadanie NPC §17. |
| 2026-12-21 | Politika začína na úrovni STANICE (zadanie Station governance). Frakcie budú neskôr združovať stanice. | Stanica je najmenšia spoločnosť, ktorú hráč vidí a ovplyvní. Politický master prompt sa naň napojí. |
| 2026-12-21 | Na začiatku vedie každú stanicu NPC rada z existujúcich postáv. Hráč: občan → vplyv (dary, úlohy obyvateľov, hlasovanie) → vstup do rady (vplyv 40) → voľba vodcu hlasovaním. | Hra funguje aj bez hráčov a moc sa nedá kúpiť za jeden deň (denný strop vplyvu z darov). |
| 2026-12-21 | Zákony a ústava sa menia len hlasovaním; NPC hlasujú podľa svojich hodnôt a vysvetlia prečo. Návrh sa po podaní nedá upraviť, jeden hlas na voliča, jeden otvorený návrh na oblasť, história sa nedá meniť. | Ochrana proti zneužitiu moci a manipulácii (zadanie §8). |
| 2026-12-21 | Stanica sa prepočíta po hodinách, keď sa na ňu niekto pozrie (max. 10 dní dozadu). Udalosti bez rozhodnutia po 12 h rozhodne rada podľa hodnôt vodcu. NPC vodca raz denne investuje (pri nedostatku zásob prednostne zdroje). | Lacné, bez plánovača; stanica žije aj bez hráčov. |
| 2026-12-21 | Chýbajúce suroviny na stavbu sa dajú dokúpiť od karaván za 2× cenu z pokladnice. | Inak by stanice bez darujúcich hráčov nikdy nestavali. |
| 2026-12-21 | Smer: RPG postava ostáva, k vedeniu staníc a neskôr ríše sa prepracuje postupne (nie prestavba na Travian). | Rozhodol autor. |
| 2026-12-21 | Vodca sa nevolí. Miesto sa uvoľní len smrťou alebo odstúpením (sám tlačidlom, pri 48 h nízkej podpory alebo po povstaní). Nástupcu určí podpora NPC v rade (aj hráč). | Rozhodol autor; zadanie „NPC, frakcie a politika“ §3. |
| 2026-12-21 | Rekruti: ako jednotlivci sa ukladajú len najímateľní ľudia, obyvatelia sú číslo. Výroba rekrutov používa pravidlá prác unikátnych spoločníkov × skill. Na výpravu ide len jeden sprievod. Stráž a práca pre stanicu majú strop. | Šetrí databázu, žiadna duplicitná mechanika, stanica sa nedá „kúpiť“ rekrutmi. |
| 2026-12-21 | Cesty k moci: výzva (podpora väčšiny NPC v rade), škandál (pátranie alebo tajomstvo od NPC), vydieranie, prevrat, atentát. Ochranné lehoty proti opakovaniu. | Zadanie §3, voľba autora (všetky štyri cesty). |
| 2026-12-21 | Trest za zlyhaný čin vyberá obeť: vyhnanstvo so zranením, väzenie, poprava (posledný hod na útek, inak trvalá smrť postavy; účet zostáva). Hráč má 12 h, inak vyhnanstvo. NPC vyberá podľa povahy (prísni popravujú atentátnikov). | Voľba autora: „kombinácia všetkých 3, vyberá ten, na koho bol atentát spáchaný“. |
| 2026-12-21 | Úspešný atentát na hráča ho nezabije natrvalo (ťažké zranenie + strata funkcie). Trvalá smrť hráča len popravou za vlastný zlyhaný čin. | Aby sa hráč nedal vyradiť z hry bez vlastnej chyby. Navrhnuté autorovi, môže zmeniť. |
| 2026-12-21 | Ríša patrí hlavnej stanici: kto ju vedie, vedie ríšu (aj NPC po prevrate). Vodca je vždy jeden, ostatné stanice vedú správcovia (NPC z rady alebo hráč-občan). | Voľba autora: „leader je vždy iba jeden“; ríša nezanikne, keď vodcu zvrhnú. |
| 2026-12-21 | Stanica sa dá získať 4 spôsobmi: dohodou, bez boja pri zlej morálke, politicky (prevrat), silou (útok ohlásený 12 h vopred, pakty ho bránia). | Voľba autora: „ako by sa to dialo v realite“. Ohlásenie chráni hráčov, ktorí nie sú online. |
| 2026-12-21 | Všetkých 58 staníc liniek A, B, C v hre. 54 ako kostry (názov + linka) so šablónou; dajú sa preskúmať a obsadiť (vodca stanice, 3 prieskumy, 150 💰, 40 osadníkov). Obsadená stanica sa pripojí k ríši. | Zadanie autora: „každá stanica preskúmateľná a obsaditeľná po splnení podmienok“, dokončí ich časom. |
| 2026-12-21 | Cestovanie len medzi susednými stanicami na linkách (predtým priame skratky medzi štartovacími stanicami). Predvolený úsek 3 min, DC 10. | Keď sú v hre všetky stanice, skratky cez ne by nedávali zmysel. |
| 2026-12-21 | Predmety NPC sú v tej istej tabuľke ako hráčove (vlastník npc:/rekrut:). Osobný predmet unikátnej postavy sa nedá vziať. | Jeden systém pre hráča aj NPC (pravidlo 8). |

- 2026-12-21 – **Opustenú stanicu obsadí aj hráč bez stanice.** Hráč naverbuje osadníkov (3 💰/osoba, ľudia odídu zo stanice, denný limit, osadníci čakajú 5 dní), zaplatí 200 💰 sám a stane sa vodcom novej samostatnej stanice. Dôvod: endgame cieľ pre samotára, ktorý nemusí najprv ovládnuť existujúcu stanicu politikou.
- 2026-12-21 – **Hlavná stanica má nad stanicami ríše úplnú kontrolu.** Pri pripojení akýmkoľvek spôsobom stanica prevezme zákony a ústavu hlavnej stanice. Zmeny zákonov hlavnej stanice platia v celej ríši. Členské stanice zákony nenavrhujú a diplomaciu vedie hlavná stanica. Vodca ríše presúva peniaze medzi pokladnicami. Správca stanicu len spravuje (investície, udalosti, funkcie). Pri odtrhnutí si stanica ponechá zákony, ktoré práve platia, a ďalej ich mení sama.

- 2026-12-21 – **Herný čas beží 6× rýchlejšie** (rozhodol autor: pomer 1:6, herný deň = 4 h). V hernom čase žije svet: hodiny, rozvrhy NPC a prepočet staníc. Akcie hráča, lehoty na reakciu, cooldowny a osobná ekonomika hráča (mzdy a výroba jeho ľudí, hojenie) ostali v skutočnom čase. Hráč tak nečaká dlhšie ani neplatí viac a offline nezmešká útok. Šanca na udalosť stanice je znížená 6×, aby ich nebolo viac za skutočný deň. Posledná úprava: stanice teraz rastú a míňajú rýchlejšie, takže jednorazové platby z pokladnice (obsadenie, útok, stavby) sú relatívne lacnejšie. Treba sledovať pri testovaní s hráčmi.
- 2026-12-21 – **Denný cyklus NPC sa počíta, neukladá.** Server zistí, kde je postava, z rozvrhu a herného času. Denná náhoda je deterministická (hash postavy a dňa), takže všetci hráči vidia to isté a netreba žiadny časovač. Rozvrhy hlavných postáv sú priamo pri postavách v `postavy.json`, kde predtým bol jednoduchý `rezim`. Rozšíril som ho, aby nevznikla druhá mechanika.
- 2026-12-21 – **Mimo otváracích hodín sa dá zaklopať**, nie je úplne zatvorené (príplatok 25 % obchod, 50 % lekár, mrzutá postava). Dôvod: hráč, ktorý hrá v noci, nie je zablokovaný.
- 2026-12-21 – **Vzdialené postavy dostali domov mimo staníc a návštevy podľa rozvrhu** namiesto čakania, kým autor dokončí ich stanice. Stretneš ich na obývaných staniciach v ich čase alebo pri prieskume pri ich domove.

- 2026-12-21 – **Bežní obyvatelia sa generujú naraz pre všetkých 58 staníc v pevnom poradí.** Mená tak sú jedinečné v celom metre a zoznam sa nezmení, keď niekto obsadí novú stanicu. Opustené stanice ukážu obyvateľov až po obsadení. Tajomstvá obyvateľov sú odmenou z klebiet.

- 2026-12-21 – **Bežní obyvatelia sú uložení v databáze a žijú** (tabuľka `obyvatelia`, DB v12). Generátor ich vytvorí len raz, potom ich počet sleduje populáciu stanice v pomere 1 : 25. Dôvod: aby sa zoznamy dali rozširovať bez toho, aby sa existujúcim ľuďom menili príbehy, a aby úbytok ľudí bolo vidieť na konkrétnych menách. Nikto sa z databázy nemaže: mŕtvi a odídení ostávajú so stavom, mená sa už nepoužijú.
- 2026-12-21 – **Pomenovaní osadníci: 1 na 25 naverbovaných ľudí.** Rovnaký pomer ako na stanici, náhodne zaokrúhlené.
- 2026-12-21 – **Nástupca služby je obyvateľ s najbližšou prácou (najstarší).** Ceny ostávajú ako u náhradníka, lebo je to začiatočník. Členstvo obyvateľov v rade zatiaľ nie je, príde s frakciami.

- 2026-12-21 – **Frakcie: podstata zo zadania, mená a obsah vlastné.** Zadanie autora opisovalo frakcie z kníh Metro (mená aj obsah). Podľa pravidiel projektu sme zachovali ich podstatu a ideológie (fašistická diktatúra, obchodná republika, rada učencov, vojenský rád, stranícka diktatúra, skrytí bábkari zo zvyškov vlády) a všetko ostatné je vlastné. Test kontroluje, že sa mená z Metra do hry nedostanú.
- 2026-12-21 – **Meno frakcie je na jednom mieste.** Texty odkazujú `{id}` a doplní sa im `nazov` pri načítaní dát. Dokumentácia sa z dát vytvára príkazom `npm run frakcie`.
- 2026-12-21 – **Zástupné Frakcia 1–3 boli v skutočnosti komunity staníc** (Anděl, Florenc a Kačerov, Hlavné nádražie). Ich odmeny v úlohách sa zmenili na vplyv na danej stanici. Stanice zatiaľ nepatria žiadnej frakcii a postavy sú členmi frakcií len tam, kde to sedí s ich povahou (napr. Fanda a Viktor sú v Cechu, Klára a Šárka v Jarnej konfederácii).
- 2026-12-21 – **Fašistická frakcia je zobrazená ako záporák.** Jej „čistota“ sa týka ožiarených a zmutovaných ľudí v hre, nie skutočných skupín. Tajomstvo ju usvedčuje z pokrytectva.

- 2026-12-21 – **Obrázky sa pridávajú bez zásahu do kódu.** Súbor `public/obrazky/<kategória>/<id>.webp|png|jpg` sa ukáže sám (server pošle zoznam nahraných obrázkov). Kým obrázok chýba, ostáva doterajšia ikona alebo kreslený portrét. Zoznam všetkého potrebného aj s promptmi pre AI vytvára `npm run obrazky` z dát, takže nový predmet či postava sa do zoznamu dostane automaticky. Bežní ľudia nemajú každý vlastný obrázok: majú zásobu portrétov podľa pohlavia a veku a každý človek dostane stále ten istý.

- 2026-12-22 – **Tri hlavné stanice frakcií** (rozhodol autor): Můstek = Cech (obchod), Muzeum = Rudá zástava (komunisti), Florenc = Železný poriadok (nacisti). Ostatné frakcie zatiaľ územie nemajú. Postavy z pôvodného Florenca odišli na Můstek, na Florenci a Múzeu je 8 nových postáv, na Můstku 2. Kánonické postavy z kníh Metro sme nepoužili (autorské práva, pravidlo projektu) – nahradili ich vlastné postavy.
- 2026-12-22 – **Rast frakcií podľa povahy**: Cech diplomaciou, Rudá zástava nátlakom a prevzatím, Železný poriadok útokmi; všetky aj osídľovaním opustených staníc. Raz za herný deň so šancou 35 %, len pod vedením NPC. Na hráčske stanice zatiaľ neútočia (dá sa zapnúť v dátach). Používajú tie isté mechanizmy ako hráč (osídlenie, pripojenie, prevzatie, ohlásený útok).
- 2026-12-22 – **Jednorazové migrácie uložených hier** (`server/logika/migracie.js`, kľúč `migracia:<id>` v tabuľke udrzba): pri zmene obsahu (napr. presun postáv) sa staré databázy upravia raz pri štarte servera.

- 2026-12-22 – **Členstvo vo frakcii** (`server/logika/clenstvo.js`, DB v13): hráč vstúpi na stanici územia frakcie (reputácia ≥ 10), stane sa občanom jej hlavnej stanice. Hodnosti podľa reputácie: nováčik 0, člen 25, dôverník 50, radca 75. Radca smie do rady hlavnej stanice bez vplyvu – ďalej vedú existujúce cesty k moci až k vedeniu. Vplyv na staniciach frakcie dáva členovi aj reputáciu. Odchod: −15.
- 2026-12-22 – **Kde postava začína** (posledný krok tvorby): podľa príbehu (pôvodné), na hlavnej stanici frakcie (hneď nováčik, +20 rep.), náhodne na obývanej stanici, alebo medzi banditmi (stanice s `banditska: true`, zatiaľ Hlavní nádraží; −10 rep. u veľkých frakcií, +15 nábojov).

- 2026-12-22 – **Nová tvorba postavy (životný príbeh, podľa zadania autora)**: 8 krokov – vzhľad, vek (30/40/50/62 určí počet etáp pred vojnou), pôvod, detstvo, mladosť, povolanie, deň bômb, prvé roky v metre, vojny staníc, rok 2035 (stanica + balíček civil/divočina), meno + povaha. Všetko v `data/hrac/tvorba.json` (SK + EN). Výpočet je spoločný pre prehliadač aj server: `public/js/spolocne/tvorba-vypocet.mjs`. Server pri štarte kontroluje vyváženie (+1 vlastnosť, +2 zručnosti).
- 2026-12-22 – **4 vlastnosti a 9 zručností** (Sila, Obratnosť, Intelekt, Charizma; Streľba, Boj zblízka, Medicína, Technika, Obchod, Prežitie, Zakrádanie, Vyjednávanie, Všímavosť). Vlastnosť začína na 3 (min 1, max 10), modifikátor = (V − 3) / 2. Zručnosť má stupeň (0+), v pozadí body skúseností (10 = 1 stupeň). Opravy a Výroba → Technika, Zber → Prežitie, Prieskum → Všímavosť, Plíženie → Zakrádanie. Uložené postavy a rekruti sa prepočítali migráciou `tvorba-2035` (stará vlastnosť − 7, modifikátor sa nezmenil).
- 2026-12-22 – **Povolanie sa nevyberá**: priradí sa podľa najsilnejších zručností (`povolania.json` → `zrucnosti`). Štart s 10 armádnymi nábojmi.
- 2026-12-22 – **Frakcie zo zadania napojené na naše**: Rudá armáda → {ruda_zastava}, Řád → {strazny_rad}, Liga → {cech}, Ríša → {zelezny_poriadok}, Banditi a nezávislí → nová menšia frakcia `nezavisli`. Stanice zostali (Muzeum = Rudá zástava, Florenc = Železný poriadok). Štart priamo v hlavnej stanici ako člen frakcie a štart medzi banditmi z predošlej verzie nahradil zoznam staníc zo zadania; do frakcie sa vstupuje v hre.
- 2026-12-22 – **6 nových obývaných staníc**: Náměstí Republiky (trh, súčasť ríše Cechu), Vyšehrad (veriaci), Pankrác (úradníci a mýto), a malé skoro prázdne Smíchovské nádraží, Vltavská, Jiřího z Poděbrad (`"mala": true` – stačia 2 postavy a 2 radcovia). 18 nových postáv.
- 2026-12-22 – **Vzhľad celej postavy a úspechy**: vrstvy a ich SVG kresba sú v `tvorba.json → vzhlad` (dá sa nahradiť obrázkami `obrazky/vzhlad/`), oblečenie, maska, prilba a batoh sa kreslia z výbavy (`kresba` pri predmete). Zamknuté možnosti odomykajú úspechy (`data/hrac/uspechy.json`). Vzhľad sa dá zmeniť v záložke Postava. NPC a obyvatelia používajú to isté kreslenie.

- 2026-12-23 – **Anomálie a artefakty (podľa zadania autora, vlastné mená)**: 32 artefaktov v 5 triedach (bežné, neobvyklé, vzácne, epické = `velmi_vzacny`, legendárne), každý má plus aj mínus, 15 má schopnosť (aktívnu s cooldownom alebo pasívnu). Synergie, konflikty a rezonancia (3+ z rovnakej anomálie). Dáta: `data/anomalie.json`, `data/predmety/artefakty.json`, logika `server/logika/artefakty.js`.
- 2026-12-23 – **Efekty zo Stalkera preložené na ťahovú hru**: rýchlosť pohybu = kratší prieskum, rýchle prebitie = prebitie raz za ťah zadarmo, tichý/hlučný pohyb = menej/viac stretnutí, halucinácie = šanca stratiť akčný bod, sekundy = kolá boja, „energia“ = rýchlejšie opotrebovanie výbavy.
- 2026-12-23 – **Opasok**: sloty na artefakty dáva opasok (nový slot Opasok, 1–3) a niektoré brnenia (+1/+2), najviac 5. Detektor je nový slot; trieda detektora určuje, aké artefakty vidíš (bez detektora len bežné).
- 2026-12-23 – **Radiácia**: ožiarenie 0–120, artefakty žiaria (na opasku naplno, v batohu z polovice; olovené puzdro a olovený opasok tienia), anomálie ožarujú, za hodinu klesá o 1,5. Úrovne (20/45/70/95) dávajú postihy. Z ožiarenia sa neumiera (životy neklesnú pod 1). Protiradiačné tabletky −35, pálenka −10.
- 2026-12-23 – **Anomálne zóny len vo vybraných miestach**: 4 podzemné (Vltavská, Pankrác, Vyšehrad, Jiřího z Poděbrad) sa dopĺňajú samy časom, 4 povrchové (Petřín, Letná, Staré Mesto, Žižkovská veža) len po radiačnej búrke. Búrka sa plánuje sama (každých 60–120 herných hodín, ohlásená 6 h vopred, trvá 4 h); počas nej sa na povrch nedá. Niektoré artefakty vznikajú len v noci alebo len po búrke.

- 2026-12-23 – **Atlas Zóny a obrázky anomálií**: v Menu je Atlas Zóny (búrka, zóny, anomálie, katalóg artefaktov – neobjavené sú „???“, objavené po prvom získaní). Obrázky: vlastné priečinky `artefakty`, `anomalie`, `zony` (+ UI `burka`, `atlas-zony`, `opasok-slot`). Prehľad a návod na pridávanie: `npm run artefakty` → `docs/ARTEFAKTY.md`.

## Otvorené (rozhodne autor)
- Názov hry: „Pražské metro 2035“ je pracovný. „Metro 2035“ je názov knihy zo série Metro – pred zverejnením odporúčame iný názov (napr. „Podzemie 2035“).
- Menšie frakcie a ich stanice (veľké tri majú hlavné stanice od 2026-12-22).
- Prémiová mena, dĺžka sezóny.

## 2026-12-23 – Redesign UI/UX
- Nová paleta (uhlie, oceľ, betón, mosadz, tlmená oranžová, krv, mach), písma Oswald (tabule) a Barlow (text) uložené lokálne v `public/fonts` (licencia OFL). Textúry sú kreslené SVG šumom, bez obrázkov.
- Navigácia je na PC druhý riadok hlavičky (už neprekrýva obsah), na mobile ostáva dole. Ikony sú vlastné SVG; obrázok `ui/lista-<id>` ich stále môže nahradiť.
- HUD ukazuje len skutočné stavy: čas a deň/noc, búrku na povrchu, náboje, strelivo do zbrane, lieky a jedlo v batohu, zdravie, ožiarenie, krvácanie, zranenie, preťaženie. Hlad, smäd a únavu hra nemá, preto sa neukazujú (žiadne atrapy).
- Stanica: hlavička so situáciou (obyvatelia, bezpečnosť, spokojnosť, na koľko dní vystačia zásoby – nové pole `situacia` v stave, len na čítanie), panel Aktuálne udalosti poskladaný zo skutočného stavu, sekcie Stanica a ľudia / Obchody / Dostupné aktivity; na PC dva stĺpce.
- Inventár: mriežka dlaždíc s farbou kategórie (nápoje = farba vody podľa podkategórie `napoje`). Herná logika, API ani dáta sa nemenili.

## 2026-12-23 – Inventár ako vojenský batoh
- Rozloženie: kategórie vľavo (Všetko, Jedlo, Voda, Lieky, Zbrane, Munícia, Náradie, Materiály, Ostatné), v strede štvorcové priehradky, vpravo detail. Na mobile sú kategórie vodorovný pás a detail sa vysunie zdola.
- Herné kategórie sa do týchto skupín zlučujú len v rozhraní: nápoje (podkategória `napoje`) = Voda, suroviny = Materiály, oblečenie/brnenie/batohy/dokumenty/artefakty = Ostatné. Pôvod, rarita a stav ostali ako ďalšie filtre.
- Hore: kapacita batohu, objem, počet kusov, vyhľadávanie a triedenie (kategória, názov, hmotnosť, hodnota). Batoh a sklad sú záložky.
- Drag & drop (PC): pretiahnutie na záložku Sklad/Batoh = existujúci presun, do Výbavy = nasadenie. Pri kôpke sa dá presunúť aj 1 kus (API to už vedelo).
- „Zahodiť“ sa nezobrazuje – hra zahadzovanie nemá. Server, API ani dáta sa nemenili.

## 2026-12-23 – Prvé obrázky staníc
- Autor dodal 12 obrázkov (1344×756). Uložené ako WebP 1280×720 (kvalita 82): stanice mustek, muzeum, florenc, vltavska, kacerov, depo_hostivar, namesti_republiky, smichovske_nadrazi; miesta/depo; ui/stanica-vseobecna (stanice bez vlastného obrázka), ui/opustena-stanica, ui/prieskum-bezi. Jeden obrázok bol dvakrát.
- Obrázok stanice je filmový pás s názvom stanice cez spodný okraj (na PC výška 260–380 px).
- Štýl dodaných obrázkov je maľovaný/realistický, nie tuš a farbičky – ďalšie obrázky treba robiť v tomto štýle, aby ladili.

## 2026-12-23 – Cestovanie po bodoch, mapa metra a HUD cesty
- Úsek tunela sa delí na 2–4 zastávky (podľa dĺžky, `data/pravidla/cesta.json`). Typy: tichý úsek, nález (Všímavosť → korisť z generátora), odbočka (vlak, servisná chodba, technická miestnosť, sklad, hermetické dvere: viac koristi, čas navyše, riziko stretnutia), udalosť (existujúce udalosti tunelov), stretnutie (bojovať alebo prekradnúť sa – Zakrádanie, postih podľa nebezpečnosti tunela).
- Zastávky sa určia pri odchode (čakaním sa nedajú „prehodiť“). Korisť ide hneď do batohu. Udalosti a ukladanie nálezov zdieľa cesta s prieskumom (`prieskum.vyhodnotVolbu`, `prieskum.ulozNalezy`) – žiadna duplicitná logika.
- Pôvodný hod na prežitie pri príchode nahradili zastávky. Cesty rozbehnuté pred zmenou sa dokončia pôvodne (bez migrácie dát).
- Prehra v boji na ceste = cesta končí, hráč ostáva na východzej stanici (boj ho už dovliekol späť). Útek = pokračuje ďalej.
- Mapa metra: schéma v `data/stanice/mapa.json` (súradnice + smer popisu), kreslí sa ako SVG. Trasa cez viac staníc sa plánuje v prehliadači (najkratšia podľa minút) a pamätá v localStorage – cestuje sa stále po jednom úseku, každý úsek overuje server.
- Počas cesty má HUD vlastnú podobu: trasa, úsek, nebezpečenstvo tunela, náboje, strelivo, lieky, zdravie, ožiarenie.
- Oprava testu „svet stanice beží v hernom čase“: závisel od reálneho času spustenia, teraz nastaví východzí čas presne.

## 2026-12-23 – Veľká mapa, prechádzka po stanici, mriežky v boji a odbočkách
- **Veľká mapa** je samostatná vrstva cez celú obrazovku s vlastným HUD (kde si, filtre vrstiev, priblíženie, značky). Ovláda sa ťahaním, kolieskom, dvoma prstami aj tlačidlami. Vrstvy (obchod, lekár, dielňa, sídlo frakcie, opustená, anomálie, domov) počíta server zo skutočných dát staníc. Otvára sa tlačidlom 🗺 v hlavičke, z mapy na stanici aj z cesty.
- **Vlastné značky** (12 ikon, poznámka do 80 znakov, najviac 60) ukladá server v tabuľke `mapa_znacky` (verzia DB 15). Vidí ich len hráč (rozhodol autor).
- **Prechádzka po stanici** (pohľad „🧭 Prechádzka“, alebo z mapy „Vstúpiť do stanice“): stanica 17 × 11 políčok – koľaje, tunely, stĺpy, miestnosti = priestory stanice (`data/npc/rozvrhy.json → miesta`: služby stanice + krčma, kancelária, ubytovne, vývarovňa, sklad + priestory z rozvrhov jej postáv, najviac 8). Ľudia stoja v miestnosti, kde podľa rozvrhu sú. Panel miestnosti je tá istá sekcia ako v pohľade „Život“ (žiadna duplicitná logika). Poloha postavičky je len v prehliadači – chôdza nič nemení v hre. Na mobile na výšku je stanica otočená o 90°.
- **Stavby na mriežke:** postavené stavby stoja na nástupišti; kto smie stavať (vodca, zástupca, správca ekonomiky), ich môže presunúť (`/stanica/umiestni`, server overí voľné miesto spoločným modulom). Poloha je len vizuálna, efekty stavieb sa nemenia.
- **Odbočky v tuneli** sa prechádzajú na mriežke 11 × 9 s hmlou vojny: schránky (každá = 1 hod generátora koristi z typu miesta), zamknuté (hod na Techniku, lepšia korisť), možné stráže (zaútočia na 2 políčka). Server overuje celú trasu chôdze. Nahradilo to okamžité „preskúmať“.
- **Boj na mriežke:** pravidlá ostali pásma (blízko/stredne/ďaleko); mriežka 7 × 6 ich zobrazuje a ovláda (ťuknutie na nepriateľa = cieľ, na voľné políčko = priblížiť sa, vrecia s pieskom = kryt, pás dole = ustúpiť). Plný taktický boj s pohybom po políčkach by znamenal prepísať celý boj a všetky schopnosti – môže prísť neskôr ako samostatný krok.

## 2026-12-23 – Rozloženia miest v tuneloch a úkryty
- Odbočky v tuneloch už nie sú prázdne obdĺžniky: rozloženia sú ručne nakreslené v `data/miestnosti.json` (ASCII mapa, 2 na typ: vlak, servisná chodba, technická miestnosť, sklad, bunker + všeobecné). 'S' = možná schránka, 'Z' = možná stráž, 'U' = miesto na úkryt, '~' voda, '=' koľaje. Server pri štarte overí rozmery, jeden vchod a dosiahnuteľnosť všetkého. Nové rozloženie = len nový záznam v dátach.
- **Úkryt:** hráč má najviac 1 (data). Postaví ho na 'U' v odbočke za náboje a suroviny z batohu (úroveň 1: 25 💰, textil, drevo, šrot). Pri každej ceste týmto úsekom (oboma smermi) je úkryt zastávkou v strede cesty a je vopred vidno, že tam bude. V úkryte: odpočinok (životy %, krvácanie, pri vyšších úrovniach aj ožiarenie; čakanie medzi odpočinkami v herných hodinách), skrýša (kg podľa úrovne), vylepšenie (3 úrovne), opustenie (len s prázdnou skrýšou).
- Skrýša sú predmety s miestom 'ukryt'. Tabuľka predmety má na miesto CHECK, ktorý SQLite nevie zmeniť – migrácia (verzia DB 16) ju prestaví z doterajšej definície (kópia všetkých riadkov v transakcii). Veci v skrýši nie sú v inventári, nepredáš ich, nevyrobíš z nich a nedajú sa nasadiť – kým tam nie si.
- **Vykradnutie:** počíta sa až pri návšteve – za každý herný deň neprítomnosti šanca 15 % × (1 − ochrana úkrytu). Zlodeji zoberú 40 % z každého druhu. Ochrana: 0 / 50 / 85 % podľa úrovne.

## 2026-12-23 – Stavanie v úkryte a na stanici, priestory frakcií
- **Vybavenie úkrytu** (`data/pravidla/ukryt.json → vybavenie`): lôžko, truhlica, pasca na drôte, ohnisko, vzduchový filter, lampy, barikáda – každé 2 úrovne s cenou (náboje + suroviny z batohu) a účinkom (skrýša, ochrana, odpočinok, ožiarenie, kratšie čakanie). Stavia sa na voľnú podlahu mriežky úkrytu (rozloženie miestnosti, kde úkryt stojí), dá sa presunúť aj rozobrať (bez vrátenia surovín). Úroveň úkrytu určuje počet kusov (2 / 4 / 6) a čo sa dá postaviť (ohnisko, filter a lampy od 2, barikáda od 3). Účinky sa sčítajú s úrovňou úkrytu (ochrana max 95 %, odpočinok max 100 %, čakanie min 1 h). Tabuľka `ukryt_vybavenie` (DB verzia 17).
- **Stavanie na stanici z prechádzky:** kto smie stavať, má v mriežke tlačidlo „🔨 Stavať“ – sú to tie isté investície ako v Správe stanice (rovnaké API `/sprava/stavba`, žiadna nová logika). Nová stavba sa objaví na nástupišti a dá sa presunúť.
- **Mriežka stanice je širšia (21 × 11, 10 miestností)**, aby sa zmestili priestory frakcií. Stavby nesmú do slotov miestností (aby nová miestnosť nikdy nezakryla stavbu). Uložené polohy stavieb ostávajú platné.
- **Priestory frakcií:** sídlo (hlavná stanica frakcie), zastúpenie (stanica na jej území), kontakt (na stanici žije človek frakcie) – najviac 3 na stanicu. V priestore: kto sú, tvoja reputácia a hodnosť, vstup do frakcie (existujúce členstvo), ich ľudia, akú prácu dávajú a čo u nich získaš, **príspevok**: 25 💰 = +1 reputácia, najviac +6 za herný deň u jednej frakcie (v kontakte polovica). Tabuľka `frakcie_dary`.

## 2026-12-23 – Hranie z mobilu jedným kliknutím
- `render.yaml` (Render Blueprint, bezplatný plán, Node 22.14, automatická aktualizácia po pushnutí do main) + tlačidlo „Deploy to Render“ v README. Bezplatný plán nemá trvalý disk: SQLite databáza sa vymaže pri zaspatí (15 min bez návštevy) a pri každom nasadení – na skúšanie z mobilu to stačí.
- `.devcontainer/devcontainer.json` pre GitHub Codespaces (databáza ostáva uložená, hra sa spustí sama, port 3000).
- Web manifest + ikony: hra sa dá na mobile pridať na plochu a otvára sa ako aplikácia (celá obrazovka, na výšku).

## 2026-12-24 – Výprava na ťahovej mape, cestovanie bez čakania
- Prieskum už nemá časovač. Výprava sa začne hneď na vygenerovanej mape (veľkosť podľa dĺžky výpravy) – `server/logika/vyprava.js`, pravidlá v `data/pravidla/prieskum.json → vyprava`.
- Obmedzenie: najviac **3 výpravy za hodinu** (`vyprava.limit`). Počítajú sa začaté výpravy za poslednú hodinu (zrýchlený čas ju skráti).
- Kým ťa nikto nevidí, chodíš voľne. Spiaci nepriateľ ťa zbadá na 3 políčka (`budenie`), výstrel zobudí okolie do 8 políčok (`hluk`). Potom je boj na ťahy: 4 políčka pohybu + 2 akčné body, potom ťah nepriateľov (strelci strieľajú cez priamy výhľad, ostatní dobehnú a útočia zblízka).
- Boj nemá nový systém: pásmo (blízko/stredne/ďaleko) sa určí zo vzdialenosti na mape a akcie idú cez `boj.vykonaj` / `boj.utokNepriatela` – zbrane, schopnosti a artefakty fungujú rovnako. Nové: kryt cieľa (prekážka vedľa neho smerom k strelcovi) a +2 na spiaceho.
- Korisť zo schránok a z nepriateľov sa zbiera do výsledku a do batohu ide pri odchode cez vchod. Útek cez vchod je možný aj v boji. Porážka = rovnaké následky ako prehratý boj (polovica koristi, 1 život).
- Rozbehnuté časované prieskumy sa dokončia po starom (`zacniCasovany` / `vyhodnot`), migrácia netreba.
- Cestovanie: `data/pravidla/cesta.json → bezCakania: true` – medzi zastávkami sa nečaká, ďalšia zastávka je hneď.
- Starý časovaný prieskum (rozbehnutý pred výpravami na mape) sa dá dokončiť hneď, bez odpočtu. Statické súbory sa posielajú s `Cache-Control: no-cache`, aby mobil po nasadení nebral starý kód.

## 2026-12-24 – Účty sa ukladajú aj na bezplatnom Render (záloha do GitHubu)
- Bezplatný Render nemá trvalý disk – pri uspatí aj novom nasadení sa SQLite súbor zmaže. Riešenie bez ceny a bez zmeny databázy: `server/zaloha.js` ukladá databázu (VACUUM INTO + gzip) do súkromného GitHub repozitára cez Contents API každé 3 minúty (len ak sa zmenila), 15 s po registrácii a pri vypnutí (SIGTERM). Pri štarte, keď je disk prázdny, ju stiahne späť.
- Zapína sa premennými `ZALOHA_GITHUB_TOKEN` a `ZALOHA_GITHUB_REPO`; bez nich sa nič nemení (lokálne hranie).
- Ak obnova pri štarte zlyhá (zlý token, výpadok), ukladanie sa vypne, aby prázdna databáza neprepísala dobrú zálohu.
- História commitov v repozitári = staršie zálohy (dá sa vrátiť k ľubovoľnej).
- Obmedzenie: pri novom nasadení sa môže stratiť posledných pár minút hry (nový server sa spustí skôr, ako starý uloží). Trvalé riešenie bez tohto obmedzenia = platený plán s diskom (Render Starter + Disk, `DB_SUBOR` na disk).

## 2026-12-24 – Skrýše na staniciach namiesto spoločného skladu
- Sklad už nie je jeden spoločný: veci ležia na konkrétnej stanici (`predmety.stanica`) a dajú sa použiť len tam (výroba, obchod, úlohy NPC). V tuneli (cesta, výprava) sklad nevidno.
- Koľko sa na stanicu zmestí (kg), dávajú skrýše (`server/logika/skryse.js`, pravidlá `data/pravidla/skryse.json`):
  - občan stanice má sklad zadarmo (40 kg),
  - obývaná stanica: bedňa za barom (bar prenajíma len bedne a nocľah) a skrinka v umyvárňach – len ak stanica postavila novú stavbu **Umyvárne a šatne** (`umyvarne`, efekt `skrinkyKg`; lepšie umyvárne = väčšia skrinka),
  - prázdna stanica: vlastná bedňa (2 úrovne, suroviny z batohu), ktorú môže niekto vykradnúť (rovnaký výpočet ako úkryt v tuneli – spoločná funkcia `skryse.lupez`).
- Stanica si sama určuje platbu (jednorazovo / nájom na 7 herných dní) a cenu bedne, skrinky aj nocľahu (vodca, zástupca, správca ekonomiky). Peniaze idú do pokladnice stanice. Vypršaný nájom = k veciam sa nedostaneš; po ďalších 7 herných dňoch ich stanica zhabe.
- Nocľah v bare: oddych za poplatok (rovnaký výpočet ako odpočinok v úkryte – `postava.oddychni`).
- Kam idú veci od systému: výroba, rozobratie a odmeny NPC do skladu stanice, ak tam hráč má skrýšu, inak do batohu; výroba rekrutov a spoločníkov do skladu na domovskej stanici. Nákup nad nosnosť bez skrýše sa odmietne.
- Migrácia (DB v18): doterajší spoločný sklad sa presunul na domovskú stanicu hráča (tam má sklad občana). Existujúce stanice dostanú novú stavbu na úrovni 0 automaticky (`sprava.zaloz`).

## 2026-12-24 – Výprava: veľké prehľadné mapy, posúvanie a približovanie, pohyb podľa zručnosti
- Mapa výpravy sa generuje po sektoroch (stĺpce × riadky, `vyprava.mapy.*.sektory`, `sektor` = veľkosť sektora): v časti sektorov je miestnosť, v ostatných križovatka; susedné sektory spája chodba (kostra = všetko prepojené + pár slučiek). Veľké mapy sú tak rovnomerne rozložené a čitateľné. Veľkosti: krátka 23×14, stredná 30×20, dlhá 37×26.
- Mapa je v okne s kamerou: posúvanie ťahaním, približovanie dvoma prstami / kolieskom / tlačidlami + −, ▣ celá mapa, ⌖ na hráča. Po pohybe hráča kamera ide za ním. Hmla vojny ostáva (vidíš len, kam dovidíš; videné miesta sú stmavené).
- Pohyb za ťah v boji = 3 + polovica bonusu k hodu na **Prežitie** (stupeň + modifikátor Sily + bonusy), 3–8 políčok (`vyprava.pohyb`).
