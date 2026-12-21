# Správa staníc – politický a rozhodovací systém

Každá stanica je samostatná spoločnosť. Hráči ju môžu viesť a ich rozhodnutia majú dlhodobé následky.
Politika začína tu, na úrovni stanice. Frakcie (spojenie viacerých staníc) na to nadviažu.

Stav: ✅ hotové · 🟡 čiastočne · ⏳ čaká

## Ako to funguje

1. **Stanica žije sama.** Každú hernú hodinu sa vyrobia a spotrebujú zásoby (jedlo, voda, energia), hodnoty sa posunú
   o 1 bod k cieľu, ľudia prichádzajú alebo odchádzajú, dokončia sa stavby a uzavrú hlasovania. Prepočet sa
   dobehne vtedy, keď sa niekto na stanicu pozrie. Nič nebeží na pozadí.
2. **Cieľ hodnôt** = základ stanice + forma vlády + zákony + stavby (+ dočasné opatrenia a aliancie).
   V záložke Hodnoty je pri každej hodnote vidno, odkiaľ sa jej cieľ berie.
3. **Spokojnosť** sa počíta z piatich skupín obyvateľov (robotníci, obchodníci, vojaci, lekári a remeselníci, rodiny).
   Každej skupine záleží na iných hodnotách. Pod hranicou skupina protestuje, ešte nižšie štrajkuje (a to má účinok).
4. **Hráč:** občan stanice → vplyv (dary nábojov a surovín, splnené úlohy obyvateľov, hlasovanie) → vstup do rady
   (vplyv 40) → môže navrhovať zákony a hlasovať. Vodca sa nevolí: miesto sa uvoľní len smrťou alebo odstúpením
   (sám, pri 48 h nízkej podpory, po povstaní). Nástupcom je člen rady s najväčšou podporou NPC – aj hráč. Vodca menuje ministrov.
5. **NPC rada:** na začiatku vedú stanice postavy z `data/npc/postavy.json`. Hlasujú podľa svojich hodnôt, postoja
   k vedeniu a vzťahu k hráčovi a vždy povedia prečo. Udalosť, o ktorej nikto nerozhodne do 12 h, rozhodne rada.
   NPC vodca raz denne investuje.

## Stav častí zadania

| § | Časť | Stav | Poznámka |
|---|---|---|---|
| 1 | Vláda, zákony, ústava, hodnoty, rozpočet, zásoby, bezpečnosť, ekonomika, obyvatelia | ✅ | 4 stanice, každá iná: Anděl rada, Florenc obchodná republika, Hlavní nádraží autokracia, Kačerov technokracia. |
| 2 | 11 hodnôt | ✅ | Ovplyvňujú skupiny obyvateľov, udalosti, migráciu a náladu NPC. |
| 3 | Zákony | ✅ | 12 oblastí, 32 zákonov, každý s plusmi aj mínusmi. Herné účinky: ceny, výkup, daň z obchodu a koristi, vstupné, povolenky, cena ošetrenia a opráv, produkcia, spotreba, výdavky, ceny zbraní, cesty, štrajky. |
| 3 | Ústava | ✅ | 6 foriem vlády (rada, priama demokracia, obchodná republika, technokracia, vojenská rada, autokracia) s rôznymi pravidlami hlasovania, vetom a hodnotami. |
| 4 | Investície | ✅ | 12 stavieb × 3 úrovne: cena, suroviny (dary hráčov alebo dokúpenie), čas, pracovníci, efekty. |
| 5 | Diplomacia | 🟡 | Obchodná dohoda, voľný pohyb, pakt o neútočení, aliancia, embargo, clo; vzťahy staníc. ⏳ Vojna a mier, územné spory, podpora opozície inde. |
| 6 | Rozhodovacie udalosti | ✅ | 17 udalostí s podmienkami podľa stavu stanice, voľby s následkami, dočasné opatrenia, reťazenie (napr. ututlaná korupcia → škandál). |
| 7 | Obyvatelia a NPC | 🟡 | Skupiny podporujú, protestujú, štrajkujú, odchádzajú; povstanie môže zosadiť vodcu. Nálada stanice ovplyvňuje NPC. ⏳ NPC vstupujúce do politických skupín, organizované povstanie NPC postavami. |
| 8 | Oprávnenia a ochrana | ✅ | Vodca, zástupca, správca ekonomiky, veliteľ obrany, minister diplomacie, minister vnútra, rada, občania. Server kontroluje každé právo. Návrh sa nedá upraviť, jeden hlas na voliča, jedna stavba daného druhu naraz, história sa nedá meniť. |
| 9 | Panel STANICA | ✅ | Záložka Správa: Prehľad, Vláda, Zákony, Hodnoty, Obyvatelia, Ekonomika, Investície, Bezpečnosť, Udalosti, Diplomacia, Vzťahy, História. |
| 10 | Prepojenie | 🟡 | Hotové: NPC, obchod, výroba (výskum), XP (škola), cesty, korisť, ošetrovňa. ⏳ Frakcie, vojna, zásobovanie karavánami. |

## Cesty k moci (`server/logika/moc.js`, nastavenie `data/sprava/moc.json`)
| Cesta | Stav | Ako |
|---|---|---|
| Výzva na odstúpenie | ✅ | Člen rady s podporou ≥ polovice NPC v rade. NPC vodca odstúpi so šancou podľa dôvery, hráč vodca stratí dôveru ľudí. |
| Škandál | ✅ | Pátranie (25 💰, hod na prieskum) alebo tajomstvo prezradené NPC → kompromitujúci materiál. Zverejnenie: dôvera dole, vodca bližšie k odstúpeniu, člen rady odíde z rady. |
| Vydieranie | ✅ | Hod na vyjednávanie: vodca odstúpi / NPC ťa 7 dní podporuje. Neúspech: prezradí ťa a potrestá. |
| Prevrat | ✅ | Aspoň 2 najatí ľudia; sila (ľudia, spojenci v rade) vs obrana (bezpečnosť, opevnenie, stráž, verní). Úspech: vedieš stanicu. |
| Atentát | ✅ | Plíženie + úder. NPC zomrie natrvalo, hráč prežije zranený bez funkcie. Aj úspech môže byť odhalený. |
| Tresty | ✅ | Vyberá obeť: vyhnanstvo, väzenie, poprava (možná trvalá smrť). |
| Voľby s kampaňou | ⏳ | Pri demokracii po uvoľnení miesta (neskôr). |

## Ríša (`server/logika/rise.js`, nastavenie `data/sprava/rise.json`)
| Časť | Stav | Ako |
|---|---|---|
| Jeden vodca | ✅ | Ríša patrí hlavnej stanici; jej vodca vedie celú ríšu a má práva vodcu na všetkých jej staniciach. |
| Správcovia | ✅ | NPC z rady alebo hráč-občan. Poctivosť a lojalita NPC podľa povahy. Poctivý: +produkcia, +dôvera. Nepoctivý kradne z odvodu (odhalí kontrola účtov). |
| Pripojenie dohodou | ✅ | Ochota = vzťah + núdza stanice + sila ríše + aliancia. Hráčova stanica rozhodne sama. |
| Prevzatie bez boja | ✅ | Stanica v zlej morálke prijme ochranu bezpečnejšej ríše (hráča vodcu ľudia zosadia). |
| Politicky | ✅ | Prevrat vodcu ríše na cudzej stanici ju pripojí so správcom z rady. Prevrat proti správcovi = stanica sa odtrhne. |
| Silou | ✅ | Útok ohlásený 12 h vopred (100 💰), obrana sa dá pripraviť, pakt o neútočení a aliancia útok bránia. Výhra: stanica obsadená, ľudia nahnevaní, vzťahy so všetkými horšie. |
| Bremeno veľkosti | ✅ | −3 dôvera za stanicu navyše všade, +25 % žiadostí, 12 💰/deň správa za stanicu, odvod znižuje životnú úroveň a lojalitu. |
| Úplná kontrola | ✅ | Nová stanica ríše prevezme zákony a ústavu hlavnej stanice. Zmena zákona v hlavnej stanici platí v celej ríši. Na členských staniciach sa zákony ani ústava nenavrhujú a diplomaciu vedie hlavná stanica (jej dohody platia aj tam). Občania ríše nie sú na jej staniciach cudzinci a neplatia vstupné. Vodca presúva peniaze medzi pokladnicami ríše. |
| Osídlenie | ✅ | Opustenú stanicu obsadí vodca (pripojí sa k ríši) aj bežný hráč s naverbovanými osadníkmi (stane sa jej vodcom). Pozri docs/STANICE.md. |
| Odtrhnutie | ✅ | Nelojálny NPC správca nespokojnej stanice; hráč správca kedykoľvek (zrada). |
| NPC ríše | ⏳ | NPC vodcovia zatiaľ sami nedobývajú (príde s frakciami). |

## Ako pridať obsah
- Zákon: `data/sprava/zakony.json` (hodnoty + efekty, plusy a mínusy).
- Stavba: `data/sprava/stavby.json`. Udalosť: `data/sprava/udalosti.json`. Forma vlády: `data/sprava/formy.json`.
- Stanica: `data/sprava/stanice.json` (základ hodnôt, zákony, rada a jej hodnoty).
- Funkcie a práva, vplyv, hlasovanie, príjmy: `data/sprava/pravidla.json`.

Správca hry: `npm run stanice` vypíše stav všetkých staníc.

## Ďalšie kroky
1. Frakcie ako spojenie staníc (politický master prompt): založenie, identita, frakčná vláda.
2. Vojna a mier medzi stanicami s ochranami (ohlásenie, časové okná).
3. Politické skupiny a strany NPC, organizovaná opozícia, podpora opozície v iných staniciach.
4. Voľby s kampaňou namiesto hlasovania v rade (pri demokracii).
