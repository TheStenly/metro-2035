// Testy obrázkov: zoznam potrebných obrázkov z dát, rozpoznanie nahraných, portréty bežných ľudí.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { data } = require('./pomocnik');
const O = require('../server/logika/obrazky');

test('zoznam pokrýva všetko, čo hráč vidí (predmety, nepriatelia, postavy, stanice, tunely, UI…)', () => {
  const z = O.zoznam(), pocet = k => z.filter(x => x.kategoria === k).length;
  const art = data.predmety.filter(p => p.kategoria === 'artefakty').length;
  assert.equal(pocet('predmety'), data.predmety.length - art);
  assert.equal(pocet('artefakty'), art, 'artefakty majú vlastný priečinok');
  assert.equal(pocet('zony'), data.anomalie.zony.length);
  assert.equal(pocet('anomalie'), data.anomalie.anomalie.length);
  assert.equal(pocet('nepriatelia'), data.nepriatelia.length);
  assert.equal(pocet('postavy'), data.npc.length);
  assert.equal(pocet('stanice'), data.stanice.length);
  assert.equal(pocet('frakcie'), data.frakcie.length);
  assert.ok(z.some(x => x.kategoria === 'tunely' && x.id === 'linka-B'));
  assert.ok(z.some(x => x.kategoria === 'ui' && x.id === 'logo'));
  assert.equal(new Set(z.map(x => `${x.kategoria}/${x.id}`)).size, z.length, 'žiadny súbor dvakrát');
  for (const x of z) assert.ok(x.prompt.includes('Style:') && !/\{\w+\}/.test(x.prompt), `${x.kategoria}/${x.id}`);
});

test('nahraný obrázok sa rozpozná (webp má prednosť) a bežný človek dostane stále ten istý portrét', () => {
  const dir = path.join(O.KORENE, 'ludia'), subory = ['muz-stary-01.png', 'muz-stary-02.jpg', 'muz-stary-02.webp'].map(f => path.join(dir, f));
  fs.mkdirSync(dir, { recursive: true });
  try {
    for (const f of subory) fs.writeFileSync(f, 'x');
    const n = O.nahrane(true).ludia;
    assert.equal(n['muz-stary-02'], 'muz-stary-02.webp');
    const a = O.ludia('Josef Novák', 'muž', 70);
    assert.ok(['muz-stary-01', 'muz-stary-02'].includes(a));
    assert.equal(O.ludia('Josef Novák', 'muž', 70), a, 'vždy rovnaký');
    assert.equal(O.ludia('Jana Nováková', 'žena', 30), null, 'v skupine nič nie je → kreslený portrét');
  } finally { for (const f of subory) fs.rmSync(f, { force: true }); O.nahrane(true); }
});
