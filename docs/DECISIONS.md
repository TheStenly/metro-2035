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

## Otvorené (rozhodne autor)
- Názov hry: „Pražské metro 2035“ je pracovný. „Metro 2035“ je názov knihy zo série Metro – pred zverejnením odporúčame iný názov (napr. „Podzemie 2035“).
- Mená, ideológie a história frakcií (zatiaľ Frakcia 1–3).
- Prémiová mena, dĺžka sezóny.
