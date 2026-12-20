// Herný čas. Všetky časovače idú cez túto funkciu, aby sa dali na testovanie zrýchliť
// (premenná prostredia METRO_RYCHLOST, napr. 60 = minúta trvá sekundu).
const data = require('../data');

const rychlost = () => Number(process.env.METRO_RYCHLOST) || data.cas.rychlost || 1;
const minut = n => Math.round((n * 60000) / rychlost());          // n herných minút -> milisekundy
const uplynuloMinut = ms => (ms * rychlost()) / 60000;            // milisekundy -> herné minúty
const teraz = () => Date.now();

module.exports = { rychlost, minut, uplynuloMinut, teraz };
