// Spustenie servera: npm start, potom http://localhost:3000 (na mobile v tej istej Wi-Fi: http://IP-počítača:3000).
const path = require('path');
const express = require('express');
const zaloha = require('./zaloha');

async function start() {
  // Najprv obnoviť databázu zo zálohy (ak je záloha zapnutá a disk je prázdny) – až potom sa databáza otvorí.
  await zaloha.obnov();

  // Jednorazové úpravy uloženej hry po zmenách sveta (napr. nové hlavné stanice frakcií).
  require('./logika/rekruti');
  require('./logika/migracie').spusti();

  const app = express();
  const PORT = process.env.PORT || 3000;
  app.use(express.json({ limit: '50kb' }));
  // no-cache: prehliadač (aj mobil / aplikácia z plochy) sa vždy opýta na novú verziu – po nasadení nezostane starý kód.
  app.use(express.static(path.join(__dirname, '..', 'public'), { setHeaders: res => res.setHeader('Cache-Control', 'no-cache') }));
  app.use('/api', require('./routes/api'));
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ chyba: 'Chyba servera. Skús to znova.' });
  });
  app.listen(PORT, '0.0.0.0', () => console.log(`Server beží na http://localhost:${PORT}`));
  // Hodinová údržba sveta: stanice žijú, rekruti sa dopĺňajú, platy sa strhávajú (aj keď nikto nie je prihlásený).
  require('./logika/udrzba').naplanuj();
  // Pravidelná záloha databázy (na hostingu bez trvalého disku) a uloženie pri vypnutí.
  zaloha.naplanuj(require('./db'));
}

start();
