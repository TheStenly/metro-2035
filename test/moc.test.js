// Testy ciest k moci: výzva na odstúpenie, škandál, tajomstvo ako materiál, vydieranie, prevrat, atentát
// a tresty, ktoré vyberá obeť (vyhnanstvo, väzenie, poprava s trvalou smrťou).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { db, data, postava, novaPostava } = require('./pomocnik');
const sprava = require('../server/logika/sprava');
const moc = require('../server/logika/moc');
const npc = require('../server/logika/npc');
const rekruti = require('../server/logika/rekruti');
const cesta = require('../server/logika/cesta');
const cas = require('../server/logika/cas');

// Riadené kocky: k20 berie hodnoty z frontu (potom 10), šance (sanca) podľa 'sance' (true = vždy padne).
function kocky(k20 = [], sance = true) {
  const povodne = crypto.randomInt;
  crypto.randomInt = (a, b) => {
    if (a === 1 && b === 21) return k20.length ? k20.shift() : 10;
    if (a === 0 && b === 1000000) return sance ? 0 : 999999;
    return a;
  };
  return () => { crypto.randomInt = povodne; };
}
const obcan = (stanica, naboje = 500) => {
  const p = novaPostava();
  db.prepare('UPDATE postavy SET stanica = ?, obcan = ?, naboje = ? WHERE hrac_id = ?').run(stanica, stanica, naboje, p.hrac_id);
  return postava.nacitaj(p.hrac_id);
};
const doRady = p => { db.prepare('INSERT OR REPLACE INTO sprava_vplyv (hrac_id, stanica, hodnota) VALUES (?, ?, 60)').run(p.hrac_id, p.obcan); assert.ok(sprava.vstupDoRady(p).ok); return postava.nacitaj(p.hrac_id); };
const priatel = (p, ...npcIds) => npcIds.forEach(n => { npc.stretni(p.hrac_id, n); db.prepare('UPDATE npc_vztahy SET hodnota = 80 WHERE hrac_id = ? AND npc = ?').run(p.hrac_id, n); });
const znovu = p => postava.nacitaj(p.hrac_id);

test('výzva: bez podpory nejde, s podporou väčšiny NPC vodca odstúpi', () => {
  const p = doRady(obcan('andel'));
  assert.match(moc.vyzva(p).chyba, /podporu/);
  priatel(p, 'tomas_navratil', 'alena_stastna', 'pepa_hrdlicka', 'klara_doubkova');
  const spat = kocky([], true);
  try { const r = moc.vyzva(znovu(p)); assert.ok(r.ok, r.chyba); assert.match(r.sprava, /odstúpil/); }
  finally { spat(); }
  assert.notEqual(sprava.vodcaStanice('andel'), 'npc:jaroslav_bem');
  assert.match(moc.vyzva(znovu(p)).chyba || moc.vyzva(znovu(p)).sprava || '', /h\.|vodca/, 'ochranná lehota alebo už je vodca');
});

test('škandál: pátranie nájde materiál, zverejnenie zrazí dôveru a tlačí vodcu', () => {
  const p = obcan('florenc', 200);
  const spat = kocky([20]);
  let r;
  try { r = moc.patraj(p, 'npc:viktor_simek'); } finally { spat(); }
  assert.ok(r.ok, r.chyba);
  const k = db.prepare('SELECT * FROM moc_kompromaty WHERE hrac_id = ?').get(p.hrac_id);
  assert.equal(k.sila, data.sprava.moc.skandal.sila.kritickyUspech);
  const pred = sprava.nacitajRiadok('florenc');
  assert.ok(moc.zverejni(znovu(p), k.id).ok);
  const po = sprava.nacitajRiadok('florenc');
  assert.ok(po.hodnoty.dovera < pred.hodnoty.dovera);
  assert.ok((po.zvysok.nizkaPodpora || 0) >= k.sila);
  assert.match(moc.zverejni(znovu(p), k.id).chyba, /nemáš/, 'materiál sa nedá použiť dvakrát');
  assert.match(moc.patraj(znovu(p), 'npc:viktor_simek').chyba, /o \d+ h/, 'ochranná lehota');
});

test('tajomstvo, ktoré prezradilo NPC, je kompromitujúci materiál; vydieranie donúti vodcu odstúpiť', () => {
  const p = obcan('hlavni_nadrazi');
  db.prepare("INSERT INTO npc_tajomstva (hrac_id, npc, tajomstvo) VALUES (?, 'max_vondracek', 'zasoby')").run(p.hrac_id);
  const v = moc.prehlad(p, 'hlavni_nadrazi');
  const k = v.kompromaty.find(x => x.vodca);
  assert.ok(k, 'tajomstvo vodcu je v zozname');
  assert.equal(k.sila, data.sprava.moc.skandal.tajomstvoSila);
  const spat = kocky([20]);
  let r;
  try { r = moc.vydieraj(znovu(p), k.id, 'odstup'); } finally { spat(); }
  assert.ok(r.ok, r.chyba);
  assert.notEqual(sprava.vodcaStanice('hlavni_nadrazi'), 'npc:max_vondracek');
});

test('zlyhané vydieranie: NPC zverejní a vyberie trest podľa povahy (prísny = väzenie), väzeň nemôže cestovať', () => {
  const p = obcan('kacerov');
  db.prepare('INSERT INTO moc_kompromaty (hrac_id, stanica, ciel, sila, text, cas) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, 'kacerov', 'npc:dana_vlckova', 10, 'test', cas.teraz());
  const id = db.prepare('SELECT id FROM moc_kompromaty WHERE hrac_id = ?').get(p.hrac_id).id;
  const spat = kocky([1]);
  let r;
  try { r = moc.vydieraj(p, id, 'odstup'); } finally { spat(); }
  assert.ok(r.ok, r.chyba);
  assert.match(r.sprava, /väzenia/, 'Dana má disciplínu 2 → väzenie');
  assert.match(moc.obmedzenie(znovu(p)), /väzení/);
  const sused = data.spojenia.find(x => x.z === 'kacerov' || x.do === 'kacerov');
  assert.match(cesta.zacni(znovu(p), sused.z === 'kacerov' ? sused.do : sused.z).chyba, /väzení/);
  assert.equal(znovu(p).obcan, null, 'stratil občianstvo');
  // Po odsedení: vyhnaný a nesmie sa vrátiť.
  db.prepare('UPDATE moc_vazenie SET do = ? WHERE hrac_id = ?').run(cas.teraz() - 1, p.hrac_id);
  moc.spracujTresty();
  assert.notEqual(znovu(p).stanica, 'kacerov');
  assert.ok(moc.vyhnany(p.hrac_id, 'kacerov'));
});

test('prevrat: potrebuje ľudí; úspech = hráč vedie stanicu, neúspech = trest', () => {
  const p = obcan('florenc', 5000);
  assert.match(moc.prevrat(p).chyba, /najatých/);
  rekruti.vygeneruj('florenc', 3);
  for (let i = 0; i < 3; i++) assert.ok(rekruti.najmi(znovu(p), rekruti.ponukaStanice('florenc')[0].id).ok);
  db.prepare(`UPDATE rekruti SET skilly = '{"boj_zblizka":10,"prezitie":5}' WHERE hrac_id = ?`).run(p.hrac_id);
  const vodcaPred = sprava.vodcaStanice('florenc');
  let spat = kocky([20, 1]);
  let r;
  try { r = moc.prevrat(znovu(p)); } finally { spat(); }
  assert.ok(r.ok, r.chyba);
  assert.match(r.sprava, /podaril/);
  assert.equal(sprava.vodcaStanice('florenc'), sprava.ktoHrac(p.hrac_id));
  assert.notEqual(vodcaPred, sprava.ktoHrac(p.hrac_id));
  // Iný hráč skúsi prevrat proti hráčovi a zlyhá: o treste rozhodne obeť (hráč).
  const q = obcan('florenc', 5000);
  rekruti.vygeneruj('florenc', 3);
  for (let i = 0; i < 2; i++) assert.ok(rekruti.najmi(znovu(q), rekruti.ponukaStanice('florenc')[0].id).ok);
  spat = kocky([1, 20]);
  try { r = moc.prevrat(znovu(q)); } finally { spat(); }
  assert.match(r.sprava, /rozhodne/);
  const t = moc.prehlad(znovu(p), 'florenc').mojeRozhodnutia[0];
  assert.ok(t, 'vodca vidí, o čom má rozhodnúť');
  assert.ok(moc.zvolTrest(znovu(p), t.id, 'vyhnanstvo').ok);
  assert.ok(moc.vyhnany(q.hrac_id, 'florenc'));
  assert.equal(znovu(q).zivoty, 1);
});

test('atentát na hráča: prežije zranený bez funkcie; odhalený vrah – obeť zvolí popravu, neúspešný útek = trvalá smrť', () => {
  const obet = obcan('andel');
  db.prepare("UPDATE sprava_funkcie SET kto = ? WHERE stanica = 'andel' AND funkcia = 'vodca'").run(sprava.ktoHrac(obet.hrac_id));
  db.prepare('INSERT OR IGNORE INTO sprava_rada VALUES (?, ?, ?)').run('andel', sprava.ktoHrac(obet.hrac_id), cas.teraz());
  const vrah = obcan('andel');
  db.prepare("UPDATE postavy SET skilly = json_set(skilly, '$.plizenie', 100, '$.boj_zblizka', 100) WHERE hrac_id = ?").run(vrah.hrac_id);
  let spat = kocky([20, 20], true);   // oba hody padnú, odhalenie padne
  let r;
  try { r = moc.atentat(znovu(vrah)); } finally { spat(); }
  assert.ok(r.ok, r.chyba);
  assert.match(r.sprava, /spoznali/);
  assert.ok(postava.nacitaj(obet.hrac_id), 'obeť (hráč) žije');
  assert.equal(postava.nacitaj(obet.hrac_id).zivoty, 1);
  assert.notEqual(sprava.vodcaStanice('andel'), sprava.ktoHrac(obet.hrac_id));
  const t = moc.prehlad(znovu(obet), 'andel').mojeRozhodnutia[0];
  spat = kocky([1]);   // útek pred popravou zlyhá
  try { assert.ok(moc.zvolTrest(znovu(obet), t.id, 'poprava').ok); } finally { spat(); }
  assert.equal(postava.nacitaj(vrah.hrac_id), undefined, 'postava vraha je natrvalo mŕtva');
  assert.ok(db.prepare('SELECT 1 FROM hraci WHERE id = ?').get(vrah.hrac_id), 'účet zostáva – môže začať novú postavu');
});

test('atentát na NPC vodcu: zomrie natrvalo, nástupca podľa rady; trest po lehote = vyhnanstvo', () => {
  const vrah = obcan('kacerov');
  db.prepare("UPDATE postavy SET skilly = json_set(skilly, '$.plizenie', 100, '$.boj_zblizka', 100) WHERE hrac_id = ?").run(vrah.hrac_id);
  const vodca = sprava.vodcaStanice('kacerov');
  const spat = kocky([20, 20], false);   // nikto ho nespozná
  let r;
  try { r = moc.atentat(znovu(vrah)); } finally { spat(); }
  assert.match(r.sprava, /nikto nevie/);
  if (vodca.startsWith('npc:')) assert.equal(npc.zije(vodca.slice(4)), false);
  assert.notEqual(sprava.vodcaStanice('kacerov'), vodca);
  // Trest hráča, o ktorom obeť nerozhodla včas: vyhnanstvo.
  const q = obcan('florenc');
  db.prepare("INSERT INTO moc_tresty (hrac_id, stanica, cin, obet, cas, lehota) VALUES (?, 'florenc', 'prevrat', 'hrac:999', ?, ?)").run(q.hrac_id, cas.teraz(), cas.teraz() - 1);
  moc.spracujTresty();
  assert.ok(moc.vyhnany(q.hrac_id, 'florenc'));
});
