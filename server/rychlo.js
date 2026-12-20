// Spustí server s 60× rýchlejším časom (minúta prieskumu trvá sekundu). Len na skúšanie: npm run rychlo
process.env.METRO_RYCHLOST = process.env.METRO_RYCHLOST || '60';
console.log(`Rýchly režim: čas beží ${process.env.METRO_RYCHLOST}× rýchlejšie.`);
require('./index');
