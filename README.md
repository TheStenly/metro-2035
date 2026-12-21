# Pražské metro 2035 (pracovný názov)

Online multiplayerová browserová RPG hra v post-apokalyptickom pražskom metre. Beží na PC aj mobile.
Survival, hody kockou k20, ťahový boj, prieskum v štýle Shakes & Fidget, povolania, neskôr NPC, skupiny, stanice a frakcie.

## Spustenie
1. Nainštaluj [Node.js](https://nodejs.org) verziu **22.13 alebo novšiu**.
2. V priečinku projektu: `npm install` (raz, a znova po zmene závislostí).
3. `npm start` a otvor http://localhost:3000
   - Na mobile v tej istej Wi-Fi: `http://<IP-adresa-počítača>:3000`
4. Na skúšanie: `npm run rychlo` – čas beží 60× rýchlejšie (prieskum 3 minúty trvá 3 sekundy).

| Príkaz | Čo robí |
|---|---|
| `npm start` | spustí server |
| `npm run dev` | server sa sám reštartuje po zmene kódu |
| `npm run rychlo` | server so zrýchleným časom |
| `npm test` | automatické testy (dočasná databáza, tvoju nezmení) |
| `npm run reset` | zmaže databázu (všetky účty a postavy), server musí byť vypnutý |
| `npm run simulacia` | simulácia prieskumov na kontrolu vyváženia |
| `npm run korist -- report` | čo a ako často padá v lokalitách (aj `csv`, `unikaty`, `nalezy`, `daj`, `obnov`) |
| `npm run npc -- zoznam` | stav unikátnych postáv (aj `historia`, `ozivit ID`, `zabit ID`) |
| `npm run npc -- limity` | rekruti na staniciach; ďalej `udrzba`, `doplnit [STANICA]`, `rekruti STANICA N`, `umrtia` |
| `npm run stanice` | stav správy staníc (vodca, zákony, zásoby, spokojnosť) |

## Práca na dvoch počítačoch
- Pred prácou: `git pull`, potom `npm install`.
- Po práci: `git add .`, `git commit -m "popis"`, `git push`.
- Databáza `hra.db` sa do Gitu nedáva, každý počítač má vlastnú.

## Čo sa už dá hrať (etapa 1)
- Registrácia, prihlásenie, tvorba postavy (portrét, predvojnový život, 3 udalosti z prvých rokov, povolanie, atribúty).
- 7 atribútov, 12 skillov (rastú používaním), úrovne, body atribútov a schopností.
- Povolania Vojak, Technik, Medik, Stalker so stromom schopností (3 vetvy × 3 stupne) a aktívnymi schopnosťami v boji.
- Inventár s váhou, 10 slotov výbavy, kvalita a životnosť predmetov, sklad na stanici, 36 predmetov.
- 4 stanice (Anděl, Florenc, Hlavní nádraží, Kačerov) s obchodníkom, opravami a ošetrovňou.
- Časovaný prieskum okolia stanice (beží aj keď je hra zatvorená), 12 udalostí s voľbami a hodmi k20, vyčerpanie zóny.
- Ťahový boj: 3 pásma vzdialenosti, krytie, 2 akčné body, munícia, kritické zásahy, krvácanie, útek, automatický boj.

Viac: `docs/GAME_DESIGN.md` (celý dizajn), `docs/ROADMAP.md` (čo príde), `docs/ARCHITECTURE.md` (ako je to postavené).
