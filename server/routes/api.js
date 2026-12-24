// API hry. Každá akcia: načítaj postavu -> logika vráti { ok } alebo { chyba } -> pošli nový stav.
// Server je sudca: prehliadač posiela len "čo chcem urobiť", všetko ostatné počíta server.

const express = require('express');
const db = require('../db');
const data = require('../data');
const { novyToken, vyzadujPrihlasenie, bcrypt } = require('../auth');
const postava = require('../logika/postava');
const inventar = require('../logika/inventar');
const obchod = require('../logika/obchod');
const prieskum = require('../logika/prieskum');
const boj = require('../logika/boj');
const cas = require('../logika/cas');
const pouzitie = require('../logika/pouzitie');
const vyroba = require('../logika/vyroba');
const loot = require('../logika/loot');
const npc = require('../logika/npc');
const cesta = require('../logika/cesta');
const sprava = require('../logika/sprava');
const rekruti = require('../logika/rekruti');
const moc = require('../logika/moc');
const rise = require('../logika/rise');

const r = express.Router();

// ---------- Účet ----------
r.post('/registracia', (req, res) => {
  const { meno, heslo } = req.body || {};
  if (typeof meno !== 'string' || !/^[\p{L}0-9_]{3,20}$/u.test(meno)) return res.status(400).json({ chyba: 'Meno: 3–20 písmen, číslic alebo _.' });
  if (typeof heslo !== 'string' || heslo.length < 6) return res.status(400).json({ chyba: 'Heslo musí mať aspoň 6 znakov.' });
  if (db.prepare('SELECT 1 FROM hraci WHERE meno = ?').get(meno)) return res.status(409).json({ chyba: 'Toto meno už niekto má.' });
  const id = db.prepare('INSERT INTO hraci (meno, heslo_hash, vytvorene) VALUES (?, ?, ?)').run(meno, bcrypt.hashSync(heslo, 10), Date.now()).lastInsertRowid;
  require('../zaloha').coskoro(db);   // nový účet uložiť do zálohy hneď, nie až o pár minút
  res.json({ token: novyToken(Number(id)) });
});
r.post('/prihlasenie', (req, res) => {
  const { meno, heslo } = req.body || {};
  const h = typeof meno === 'string' && db.prepare('SELECT * FROM hraci WHERE meno = ?').get(meno);
  if (!h || typeof heslo !== 'string' || !bcrypt.compareSync(heslo, h.heslo_hash)) return res.status(401).json({ chyba: 'Zlé meno alebo heslo.' });
  res.json({ token: novyToken(h.id) });
});
r.post('/odhlasenie', vyzadujPrihlasenie, (req, res) => {
  db.prepare('DELETE FROM relacie WHERE token = ?').run(req.token);
  res.json({ ok: true });
});

// ---------- Dáta pre tvorbu postavy ----------
// Vrstvy vzhľadu postáv (kreslí ich prehliadač – hráč, NPC aj obyvatelia).
r.get('/vzhlad', (req, res) => res.json(data.tvorba.vzhlad));
r.get('/tvorba', vyzadujPrihlasenie, (req, res) => {
  res.json({
    atributy: data.atributy, skilly: data.skilly, tvorba: data.tvorba,
    povolania: data.povolania.povolania.map(p => ({ id: p.id, nazov: p.nazov, ikona: p.ikona, popis: p.popis, zrucnosti: p.zrucnosti })),
    stanice: Object.fromEntries(data.stanice.map(s => [s.id, { nazov: s.nazov, popis: s.popis, linka: s.linka }])),
    predmety: Object.fromEntries(data.predmety.map(p => [p.id, { nazov: p.nazov, ikona: p.ikona, slot: p.slot, kresba: p.kresba }])),
    frakcie: Object.fromEntries(data.frakcie.map(f => [f.id, { nazov: f.nazov, ikona: f.hud.ikona, farba: f.hud.farba }])),
    uspechy: require('../logika/uspechy').prehlad(req.hracId),
  });
});
r.post('/postava', vyzadujPrihlasenie, (req, res) => {
  const v = postava.vytvor(req.hracId, req.body || {});
  if (v.chyba) return res.status(400).json(v);
  res.json(v);
});

// ---------- Celý stav hráča ----------
// Situácia stanice pre hlavičku (len na čítanie): obyvatelia, bezpečnosť, spokojnosť a na koľko dní vystačia zásoby.
function situaciaStanice(id) {
  if (!sprava.konfig(id)) return null;
  sprava.aktualizuj(id);
  const r = sprava.nacitajRiadok(id), Z = data.sprava.pravidla.zasoby.spotreba;
  const dni = k => (r.obyvatelia ? Math.floor(r.zasoby[k] / (r.obyvatelia / 100 * Z[k] * 24)) : null);
  return { obyvatelia: r.obyvatelia, bezpecnost: Math.round(r.hodnoty.bezpecnost), spokojnost: Math.round(r.hodnoty.spokojnost ?? r.hodnoty.dovera), zasobyDni: { jedlo: dni('jedlo'), voda: dni('voda'), energia: dni('energia') } };
}
function stav(hracId) {
  postava.regeneruj(hracId);
  if (postava.nacitaj(hracId)) db.transakcia(() => rekruti.dopocitaj(hracId));   // platy, lojalita, výroba rekrutov
  const p = postava.nacitaj(hracId);
  if (!p) return { postava: null };
  const s = data.stanicePodlaId[p.stanica];
  return {
    cas: cas.teraz(),
    burka: require('../logika/artefakty').stavBurky(),   // radiačná búrka na povrchu (ohlásená / zúri)
    // Herné hodiny: klient ich ďalej počíta sám (pomer = koľko herných sekúnd ubehne za skutočnú).
    hodiny: (({ o, ...h }) => ({ ...h, pomer: cas.pomer() * cas.rychlost() }))(cas.hodiny()),
    postava: postava.prehlad(p),
    povolanie: data.povolaniaPodlaId[p.povolanie],
    schopnostiData: data.boj.schopnosti,
    skilly: data.skilly.skilly, atributy: data.atributy.atributy,
    stanica: { id: s.id, nazov: s.nazov, linka: s.linka, typ: s.typ, popis: s.popis, frakcia: (f => f ? (({ id, nazov, hud }) => ({ id, nazov, hud }))(f) : null)(require('../logika/frakcieRast').frakciaStanice(s.id) || (require('../logika/rise').hlavnaPre(s.id) ? null : data.frakciePodlaId[s.frakcia])), obcan: p.obcan === s.id,
      // Kto stanicu vedie (pri osídlených staniciach bez frakcie), prípadne ku ktorej ríši patrí.
      vodca: sprava.konfig(s.id) ? (sprava.vodcaStanice(s.id) || (sprava.aktualizuj(s.id), sprava.vodcaStanice(s.id))) && sprava.menoKto(sprava.vodcaStanice(s.id)) : null, risa: (h => h && h !== s.id ? data.stanicePodlaId[h].nazov : null)(require('../logika/rise').hlavnaPre(s.id)), domov: data.stanicePodlaId[p.obcan]?.nazov || null,
      situacia: situaciaStanice(s.id), mriezka: require('../logika/mapa').prehladMriezky(p) },
    skryse: (require('../logika/skryse').navsteva(hracId), require('../logika/skryse').pohlad(p)),   // vykradnutá bedňa / zhabané veci sa zapíšu do denníka
    inventar: inventar.prehlad(hracId),
    obchod: obchod.prehlad(p),
    vyroba: vyroba.prehlad(p),
    cesta: cesta.prehlad(p),
    ludia: npc.katalog(p),
    rekruti: rekruti.prehlad(p),
    klebetyCena: npc.cenaKlebiet(p.stanica),
    ktoKde: require('../logika/den').naStanicke(p.stanica, hracId).map(g => ({ miesto: g.miesto, ludia: g.ludia.map(x => ({ id: x.id, meno: x.meno, portret: x.portret, text: x.text, ikona: x.ikona, spi: x.spi, pozna: x.pozna, povolanie: data.npcPodlaId[x.id]?.povolanie || null, frakcia: data.npcPodlaId[x.id]?.frakcia || null })) })),
    osadnici: require('../logika/obsadenie').verbovaniePrehlad(p),
    obyvatelia: require('../logika/obyvatelia').prehlad(hracId, p.stanica),
    kronika: loot.posledneNalezy(10).map(n => ({ cas: n.cas, hrac: n.meno, predmet: data.predmetyPodlaId[n.definicia]?.nazov, ikona: data.predmetyPodlaId[n.definicia]?.ikona,
      rarita: data.raritaPodlaId[n.rarita], stanica: n.stanica, miesto: n.miesto })),
    prieskum: prieskum.prehlad(p),
    boj: boj.prehlad(hracId),
    reputacia: require('../logika/frakcie').reputacie(hracId),
    dennik: db.prepare('SELECT cas, text FROM dennik WHERE hrac_id = ? ORDER BY id DESC LIMIT 30').all(hracId),
    bestiar: data.nepriatelia.map(n => ({ id: n.id, nazov: n.nazov, ikona: n.ikona, popis: n.popis, uroven: n.uroven })),
    kvality: data.kvality,
  };
}
// Zoznam nahraných obrázkov (verejný – aj pre prihlasovaciu obrazovku).
r.get('/obrazky', (req, res) => res.json(require('../logika/obrazky').nahrane()));
r.get('/stav', vyzadujPrihlasenie, (req, res) => res.json(stav(req.hracId)));
r.get('/frakcie', vyzadujPrihlasenie, (req, res) => {
  const p = postava.nacitaj(req.hracId);
  res.json({ ...require('../logika/frakcie').prehlad(req.hracId), clenstvo: p ? require('../logika/clenstvo').prehlad(p) : null });
});

// Pomocník: akcia s postavou, potom celý nový stav (aby prehliadač nemusel volať dvakrát).
const akcia = fn => (req, res) => {
  const p = postava.nacitaj(req.hracId);
  if (!p) return res.status(400).json({ chyba: 'Najprv si vytvor postavu.' });
  const v = fn(p, req.body || {});
  if (v?.chyba) return res.status(400).json({ chyba: v.chyba });
  res.json({ ...v, stav: stav(req.hracId) });
};
const vBoji = p => !!boj.nacitaj(p.hrac_id);
// Obchod a ošetrovňa len tam, kde je obchodník (opustené stanice ho nemajú).
const sObchodom = fn => (p, b) => (data.stanicePodlaId[p.stanica]?.obchodnik ? fn(p, b) : { chyba: 'Na tejto stanici nie je obchodník ani ošetrovňa.' });
const naStanici = fn => (p, b) => (moc.obmedzenie(p) ? { chyba: moc.obmedzenie(p) } : vBoji(p) ? { chyba: 'Práve bojuješ.' } : cesta.aktivna(p.hrac_id) ? { chyba: 'Práve cestuješ.' } : prieskum.aktivna(p.hrac_id) && prieskum.aktivna(p.hrac_id).stav !== 'prebieha' ? { chyba: 'Najprv dokonči prieskum.' } : fn(p, b));

r.post('/atribut', vyzadujPrihlasenie, akcia((p, b) => postava.zlepsiAtribut(p, b.atribut)));
r.post('/schopnost', vyzadujPrihlasenie, akcia((p, b) => postava.zlepsiSchopnost(p, b.vetva)));
r.post('/povolanie', vyzadujPrihlasenie, akcia(naStanici((p, b) => postava.zmenPovolanie(p, b.povolanie))));

r.post('/inventar/nasad', vyzadujPrihlasenie, akcia(naStanici((p, b) => inventar.nasad(p.hrac_id, b.predmet))));
r.post('/inventar/zloz', vyzadujPrihlasenie, akcia(naStanici((p, b) => inventar.zloz(p.hrac_id, b.slot))));
r.post('/inventar/presun', vyzadujPrihlasenie, akcia(naStanici((p, b) => inventar.presun(p.hrac_id, b.predmet, b.kam, b.mnozstvo, postava.statistiky(p).nosnost))));
r.post('/inventar/pouzi', vyzadujPrihlasenie, akcia(naStanici((p, b) => {
  const row = inventar.kusDb(p.hrac_id, b.predmet);
  if (!row || row.miesto === 'vybava') return { chyba: 'Taký predmet nemáš.' };
  const v = pouzitie.pouzi(p, row);
  return v.chyba ? v : { ok: true, sprava: v.text };
})));

r.post('/obchod/kup', vyzadujPrihlasenie, akcia(naStanici(sObchodom((p, b) => obchod.kup(p, b.predmet, b.mnozstvo)))));
r.post('/obchod/predaj', vyzadujPrihlasenie, akcia(naStanici(sObchodom((p, b) => obchod.predaj(p, b.predmet, b.mnozstvo)))));
r.post('/obchod/zberatel', vyzadujPrihlasenie, akcia(naStanici(sObchodom((p, b) => obchod.predajZberatelovi(p, b.predmet, b.mnozstvo)))));
r.post('/vyroba/vyrob', vyzadujPrihlasenie, akcia(naStanici((p, b) => vyroba.vyrob(p, b.recept))));
r.post('/vyroba/rozober', vyzadujPrihlasenie, akcia(naStanici((p, b) => vyroba.rozober(p, b.predmet))));
r.post('/vyroba/oprav', vyzadujPrihlasenie, akcia(naStanici((p, b) => vyroba.opravSam(p, b.predmet))));
r.post('/vyroba/plan', vyzadujPrihlasenie, akcia(naStanici((p, b) => vyroba.naucPlan(p, b.predmet))));
r.post('/cesta/zacni', vyzadujPrihlasenie, akcia((p, b) => cesta.zacni(p, b.ciel)));
r.post('/cesta/dorazit', vyzadujPrihlasenie, akcia(p => cesta.dalej(p)));   // staré meno (starší klient)
r.post('/cesta/dalej', vyzadujPrihlasenie, akcia(p => cesta.dalej(p)));
r.post('/cesta/volba', vyzadujPrihlasenie, akcia((p, b) => cesta.volba(p, b.volba)));
r.post('/cesta/miestnost', vyzadujPrihlasenie, akcia((p, b) => cesta.miestnost(p, b)));
r.post('/cesta/skrysa', vyzadujPrihlasenie, akcia((p, b) => cesta.skrysa(p, b)));
r.post('/cesta/ukryt', vyzadujPrihlasenie, akcia((p, b) => cesta.stavbaUkrytu(p, b)));
// Mapa: vlastné značky hráča a rozmiestnenie stavieb na mriežke stanice.
const mapa = require('../logika/mapa');
r.post('/mapa/znacka', vyzadujPrihlasenie, akcia((p, b) => mapa.pridajZnacku(p.hrac_id, b)));
r.post('/mapa/znacka/uprav', vyzadujPrihlasenie, akcia((p, b) => mapa.upravZnacku(p.hrac_id, b.id, b)));
r.post('/mapa/znacka/zmaz', vyzadujPrihlasenie, akcia((p, b) => mapa.zmazZnacku(p.hrac_id, b.id)));
r.post('/stanica/umiestni', vyzadujPrihlasenie, akcia(naStanici((p, b) => mapa.umiestni(p, b.stavba, b.x, b.y))));
// NPC: profil sa načíta zvlášť (je veľký), akcie vracajú celý stav ako ostatné.
r.get('/npc/:id', vyzadujPrihlasenie, (req, res) => {
  const p = postava.nacitaj(req.hracId);
  if (!p) return res.status(400).json({ chyba: 'Najprv si vytvor postavu.' });
  const v = npc.detail(p, req.params.id);
  return v.chyba ? res.status(400).json(v) : res.json(v);
});
r.post('/npc/rozhovor', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.rozhovor(p, b.npc, b.tema))));
r.post('/npc/daruj', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.daruj(p, b.npc, b.predmet))));
r.post('/npc/uloha/prijmi', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.prijmiUlohu(p, b.npc))));
r.post('/npc/uloha/pokracuj', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.pokracujUlohu(p, b.npc, b.volba))));
r.post('/npc/naverbuj', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.naverbuj(p, b.npc))));
r.post('/npc/prirad', vyzadujPrihlasenie, akcia(naStanici((p, b) => npc.prirad(p, b.npc, b.praca))));
// Správa stanice: prehľad sa načíta zvlášť (je veľký). Akcie sú v transakcii, oprávnenia kontroluje logika.
r.get('/sprava', vyzadujPrihlasenie, (req, res) => {
  const p = postava.nacitaj(req.hracId);
  if (!p) return res.status(400).json({ chyba: 'Najprv si vytvor postavu.' });
  const v = sprava.prehlad(p, typeof req.query.stanica === 'string' ? req.query.stanica : p.stanica);
  return v.chyba ? res.status(400).json(v) : res.json(v);
});
const spr = fn => akcia((p, b) => db.transakcia(() => fn(p, b)));
r.post('/rekruti/najmi', vyzadujPrihlasenie, akcia(naStanici((p, b) => rekruti.najmi(p, b.id))));
r.post('/rekruti/rozhovor', vyzadujPrihlasenie, akcia((p, b) => rekruti.rozhovor(p, b.id)));
// Výbava NPC (spoločníci a najatí): kto = 'npc:<id>' alebo 'rekrut:<id>'.
r.post('/npc/vybava', vyzadujPrihlasenie, akcia(naStanici((p, b) => {
  const v = require('../logika/npcVybava'), kto = String(b.kto || '');
  if (b.akcia === 'daj') return v.daj(p, kto, b.predmet, b.mnozstvo);
  if (b.akcia === 'vezmi') return v.vezmi(p, kto, b.predmet, b.mnozstvo);
  if (b.akcia === 'nasad') return v.nasad(p, kto, b.predmet);
  if (b.akcia === 'zloz') return v.zloz(p, kto, b.slot);
  return { chyba: 'Neznáma akcia.' };
})));
r.post('/klebety', vyzadujPrihlasenie, akcia(naStanici(p => npc.klebety(p))));
r.post('/rekruti/zmena', vyzadujPrihlasenie, akcia(naStanici((p, b) => rekruti.zmena(p, b.id, b.zmena))));
r.post('/rekruti/prirad', vyzadujPrihlasenie, akcia(naStanici((p, b) => rekruti.prirad(p, b.id, b.praca))));
r.post('/sprava/vodca/odstup', vyzadujPrihlasenie, spr(p => sprava.odstupVodcu(p)));
// Cesty k moci (výzva, škandál, vydieranie, prevrat, atentát) a tresty.
r.post('/moc/vyzva', vyzadujPrihlasenie, akcia(naStanici(p => moc.vyzva(p))));
r.post('/moc/patraj', vyzadujPrihlasenie, akcia(naStanici((p, b) => moc.patraj(p, b.ciel))));
r.post('/moc/zverejni', vyzadujPrihlasenie, akcia(naStanici((p, b) => moc.zverejni(p, b.id))));
r.post('/moc/vydieraj', vyzadujPrihlasenie, akcia(naStanici((p, b) => moc.vydieraj(p, b.id, b.poziadavka))));
r.post('/moc/prevrat', vyzadujPrihlasenie, akcia(naStanici(p => moc.prevrat(p))));
r.post('/moc/atentat', vyzadujPrihlasenie, akcia(naStanici(p => moc.atentat(p))));
r.post('/moc/trest', vyzadujPrihlasenie, akcia((p, b) => moc.zvolTrest(p, b.id, b.volba)));
// Ríša: získavanie staníc a správa.
r.post('/rise/pripojenie', vyzadujPrihlasenie, akcia((p, b) => rise.ponukniPripojenie(p, b.ciel)));
r.post('/rise/pripojenie/odpoved', vyzadujPrihlasenie, akcia((p, b) => rise.odpovedzNaPripojenie(p, b.id, b.prijat)));
r.post('/rise/prevzatie', vyzadujPrihlasenie, akcia((p, b) => rise.prevezmi(p, b.ciel)));
r.post('/rise/utok', vyzadujPrihlasenie, akcia((p, b) => rise.ohlasUtok(p, b.ciel)));
r.post('/rise/obrana', vyzadujPrihlasenie, akcia((p, b) => rise.pripravObranu(p, b.id)));
r.post('/rise/spravca', vyzadujPrihlasenie, akcia((p, b) => rise.menujSpravcu(p, b.stanica, b.kto)));
r.post('/rise/odvod', vyzadujPrihlasenie, akcia((p, b) => rise.nastavOdvod(p, b.stanica, b.odvod)));
r.post('/rise/kontrola', vyzadujPrihlasenie, akcia((p, b) => rise.kontrola(p, b.stanica)));
r.post('/rise/prepust', vyzadujPrihlasenie, akcia((p, b) => rise.prepust(p, b.stanica)));
r.post('/rise/odtrhnut', vyzadujPrihlasenie, akcia(p => rise.odtrhniSa(p)));
r.post('/osadnici/verbuj', vyzadujPrihlasenie, akcia(naStanici((p, b) => require('../logika/obsadenie').verbuj(p, b.pocet))));
r.post('/osadnici/prepust', vyzadujPrihlasenie, akcia(p => require('../logika/obsadenie').prepustOsadnikov(p)));
r.post('/rise/pokladnica', vyzadujPrihlasenie, akcia((p, b) => rise.presunPokladnice(p, b.z, b.kam, b.naboje)));
r.post('/stanica/obsadit', vyzadujPrihlasenie, akcia(naStanici(p => require('../logika/obsadenie').obsad(p))));
r.post('/sprava/obcianstvo', vyzadujPrihlasenie, spr(naStanici(p => sprava.zmenObcianstvo(p))));
r.get('/atlas', vyzadujPrihlasenie, (req, res) => res.json(require('../logika/artefakty').atlas(req.hracId)));
r.get('/uspechy', vyzadujPrihlasenie, (req, res) => res.json(require('../logika/uspechy').prehlad(req.hracId)));
r.post('/postava/vzhlad', vyzadujPrihlasenie, akcia((p, b) => postava.zmenVzhlad(p, b.vzhlad)));
r.post('/frakcie/vstup', vyzadujPrihlasenie, akcia(naStanici(p => require('../logika/clenstvo').vstup(p))));
r.post('/frakcie/prispej', vyzadujPrihlasenie, akcia(naStanici((p, b) => require('../logika/frakcie').prispej(p, b.frakcia, b.naboje))));
// Skrýše na staniciach a nocľah (server/logika/skryse.js).
r.post('/skryse/prenajmi', vyzadujPrihlasenie, akcia(naStanici((p, b) => require('../logika/skryse').prenajmi(p, b.typ))));
r.post('/skryse/nocleh', vyzadujPrihlasenie, akcia(naStanici(p => require('../logika/skryse').nocleh(p))));
r.post('/skryse/bedna', vyzadujPrihlasenie, akcia(naStanici(p => require('../logika/skryse').bedna(p))));
r.post('/skryse/nastav', vyzadujPrihlasenie, akcia(naStanici((p, b) => require('../logika/skryse').nastav(p, b.typ, b.platba, b.cena))));
r.post('/frakcie/odchod', vyzadujPrihlasenie, akcia(p => require('../logika/clenstvo').odchod(p)));
r.post('/sprava/rada/vstup', vyzadujPrihlasenie, spr(p => sprava.vstupDoRady(p)));
r.post('/sprava/rada/odstup', vyzadujPrihlasenie, spr(p => sprava.odstupZRady(p)));
r.post('/sprava/navrh', vyzadujPrihlasenie, spr((p, b) => sprava.navrhni(p, { typ: b.typ, oblast: b.oblast, zakon: b.zakon, forma: b.forma, kandidat: b.kandidat })));
r.post('/sprava/hlas', vyzadujPrihlasenie, spr((p, b) => sprava.hlasuj(p, b.navrh, b.hlas)));
r.post('/sprava/menuj', vyzadujPrihlasenie, spr((p, b) => sprava.menuj(p, b.funkcia, b.kto)));
r.post('/sprava/stavba', vyzadujPrihlasenie, spr((p, b) => sprava.stavba(p, b.stavba, b.dokupit)));
r.post('/sprava/udalost', vyzadujPrihlasenie, spr((p, b) => sprava.rozhodni(p, b.udalost, b.volba)));
r.post('/sprava/dar', vyzadujPrihlasenie, spr(naStanici((p, b) => sprava.daruj(p, b.naboje))));
r.post('/sprava/dar-surovin', vyzadujPrihlasenie, spr(naStanici((p, b) => sprava.darujSuroviny(p, b.predmet, b.mnozstvo))));
r.post('/sprava/dohoda', vyzadujPrihlasenie, spr((p, b) => sprava.navrhniDohodu(p, b.ciel, b.typ)));
r.post('/sprava/dohoda/odpoved', vyzadujPrihlasenie, spr((p, b) => sprava.prijmiDohodu(p, b.id, b.prijat)));
r.post('/sprava/dohoda/zrus', vyzadujPrihlasenie, spr((p, b) => sprava.zrusDohodu(p, b.id)));
r.post('/obchod/oprav', vyzadujPrihlasenie, akcia(naStanici(sObchodom((p, b) => obchod.oprav(p, b.predmet)))));
r.post('/osetrovna', vyzadujPrihlasenie, akcia(naStanici(sObchodom(p => obchod.liecenie(p)))));

r.post('/prieskum/zacni', vyzadujPrihlasenie, akcia((p, b) => prieskum.zacni(p, b.dlzka, b.miesto)));
r.post('/prieskum/vyhodnot', vyzadujPrihlasenie, akcia(p => prieskum.vyhodnot(p)));
r.post('/prieskum/udalost', vyzadujPrihlasenie, akcia((p, b) => prieskum.udalost(p, b.volba)));
r.post('/prieskum/akcia', vyzadujPrihlasenie, akcia((p, b) => require('../logika/vyprava').akcia(p, b)));

r.post('/boj', vyzadujPrihlasenie, akcia((p, b) => db.transakcia(() => boj.akcia(p.hrac_id, { typ: b.typ, ciel: b.ciel, predmet: b.predmet, schopnost: b.schopnost }))));

module.exports = r;
