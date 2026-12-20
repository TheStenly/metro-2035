// Vymaže lokálnu databázu (všetky účty a postavy). Spustenie: npm run reset (server musí byť vypnutý).
const fs = require('fs');
const path = require('path');
const CESTA = process.env.DB_SUBOR || path.join(__dirname, '..', 'hra.db');
let n = 0;
for (const s of [CESTA, CESTA + '-wal', CESTA + '-shm']) if (fs.existsSync(s)) { fs.unlinkSync(s); n++; }
console.log(n ? 'Databáza vymazaná. Pri ďalšom "npm start" sa vytvorí nová.' : 'Databáza neexistuje, nie je čo mazať.');
