# Herné dáta

Všetok obsah hry je tu, v JSON súboroch. Kód sa nemení, keď pridáš predmet, stanicu alebo postavu.
Server pri štarte skontroluje všetky súbory a keď niečo nesedí (neznámy predmet, stanica, skill…), vypíše zoznam chýb a nespustí sa.
Každý súbor má na začiatku pole `_poznamka`, ktoré vysvetľuje jeho čísla.

| Priečinok / súbor | Obsah |
|---|---|
| `hrac/` | atribúty, skilly, povolania, tvorba postavy |
| `pravidla/` | boj, čas (`cas.json`: pomer herného času 6×, noc), ekonomika, kocky, kvalita, prieskum, rarita, stav predmetov, úrovne |
| `predmety/` | všetky predmety podľa kategórií (každý nový súbor sa načíta sám); `osobne.json` = osobné predmety NPC |
| `korist.json`, `lokality.json`, `recepty.json`, `nepriatelia.json` | korisť, typy lokalít, výroba, nepriatelia |
| `stanice/` | stanice (`stanice.json` hotové, `kostry.json` len názov a linka), `linky.json` (poradie), `sablona.json`, `spojenia.json` (úpravy úsekov) – návod v `docs/STANICE.md` |
| `udalosti/` | udalosti na prieskume |
| `npc/` | unikátne postavy (aj ich denný rozvrh `rezim`), pravidlá NPC, rekruti, príbehy rekrutov, generátor obyvateľov, `rozvrhy.json` = miesta, činnosti a pravidlá denného cyklu, `generator.json` = generátor a život bežných obyvateľov, `obyvatelia.json` = ručne napísaní obyvatelia – pozri `docs/NPC.md` |
| `sprava/` | správa staníc, zákony, stavby, udalosti stanice, diplomacia, cesty k moci, ríša – pozri `docs/SPRAVA.md` |
| `frakcie.json` | frakcie podzemia: 6 veľkých, 13 menších, hrozby, vzťahy, mier, sprisahania; meno zmeníš v `nazov`, texty odkazujú `{id}` – popis v `docs/FRAKCIE.md` (`npm run frakcie`) |

## Predmety – polia
`id`, `nazov`, `kategoria`, `podkategoria`, `povod` (predvojnovy/povojnovy), `rarita`, `cena`, `vaha` (kg), `objem` (l),
`ikona`, `popis`, `pribeh`, `lokality` (kde sa dá nájsť), voliteľne `slot` (kam sa nasadzuje), `stack` (stohovateľné),
`zivotnost`, `poskodenie`, `obrana`, `nosnost`, `efekt`, `recyklacia`, `unikatny` + `maxVoSvete`, `neprenosny`.

## Obrázky
`data/obrazky.json` určuje kategórie obrázkov (rozmer, kde sa ukážu, prompt pre AI). Obrázky patria do `public/obrazky/<kategória>/<id>.webp`. Zoznam všetkého, čo treba nakresliť, vytvorí `npm run obrazky` → `docs/OBRAZKY.md` a `docs/obrazky.csv` (Excel).
