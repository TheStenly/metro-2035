# Predlohy

Materiály od autora, z ktorých sa dá čerpať. Hra ich priamo nepoužíva.

## kartoteka-postav.html
Generátor 1000 nepodstatných postáv: mená, stanica, frakcia, vek, krátky osud a tajomstvo. Otvorí sa v prehliadači.

**Kedy sa zíde:** na rozšírenie generátora bežných obyvateľov (`data/npc/generator.json`, `server/logika/obyvatelia.js`).
Ten má zatiaľ malé zásoby: 18 mien, 12 pováh, 16 viet. Predloha má asi 60 + 60 mien, 80 priezvisk, 50 povolaní,
34 pováh, 35 osudov a 20 tajomstiev.

**Pred použitím treba:**
- Ženám doplniť priezviská v ženskom tvare (Havránková…). Predloha ich nemá a „Věra Novák“ znie zle.
- Opraviť rod viet: „Do metra ho priviedol sestra“ → podľa pohlavia postavy aj príbuzného.
- Opraviť preklepy, napr. „byvalý“, „vojen skončila“, „strach mu slúžil vodí“, „znamenaju“, „Zrnečká “, dvakrát „Bez frakcie“.
- Frakcie: názvy z predlohy nie sú v hre. Frakcie hry sú v `data/frakcie.json` (docs/FRAKCIE.md).
  Môžu poslúžiť ako návrhy alebo ako menšie skupiny na staniciach.
- Stanice a ich typy (napr. Muzeum „zaliaty“) zatiaľ nesedia s hrou. Opustené stanice dopĺňa autor v `data/stanice/kostry.json`.

**Stav (2026-12-21):** použitá. Mená, priezviská (s ženskými tvarmi), povolania, povahy, osudy a tajomstvá sú prepísané a rozšírené v `data/npc/generator.json`. Opravili sa rod aj preklepy. Názvy frakcií a staníc z predlohy sa nepoužili.
