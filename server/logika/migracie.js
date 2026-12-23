// Jednorazové úpravy uloženej hry po veľkých zmenách sveta (spustia sa pri štarte servera, každá len raz).
// Schéma databázy sa mení v db.js; tu sa menia herné dáta, ktoré si hra už uložila (kto kde žije, kto vládne…).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');

// Zmaže uloženú správu stanice, aby sa pri najbližšom prepočte založila znova podľa dát (nová vláda, rada, zákony).
function zalozSpravuZnova(stanica) {
  for (const t of ['sprava_zakony', 'sprava_funkcie', 'sprava_rada', 'sprava_stavby', 'sprava_udalosti', 'sprava_vplyv'])
    db.prepare(`DELETE FROM ${t} WHERE stanica = ?`).run(stanica);
  db.prepare('DELETE FROM sprava_hlasy WHERE navrh IN (SELECT id FROM sprava_navrhy WHERE stanica = ?)').run(stanica);
  db.prepare('DELETE FROM sprava_navrhy WHERE stanica = ?').run(stanica);
  db.prepare('DELETE FROM rise_stanice WHERE stanica = ? OR hlavna = ?').run(stanica, stanica);
  db.prepare('DELETE FROM rise WHERE hlavna = ?').run(stanica);
  db.prepare('DELETE FROM stanice_obsadenie WHERE stanica = ?').run(stanica);
  db.prepare('DELETE FROM sprava_stanice WHERE stanica = ?').run(stanica);
}

// Pomenovaní obyvatelia stanice z kartotéky, ak tam ešte nikto nie je (len pre uloženú hru, ktorá už má obyvateľov).
function nasadObyvatelov(stanice, t) {
  const O = require('./obyvatelia');
  if (!db.prepare('SELECT 1 FROM obyvatelia LIMIT 1').get()) return;
  const mena = new Set(db.prepare('SELECT meno FROM obyvatelia').all().map(r => r.meno));
  for (const s of stanice) {
    if (db.prepare("SELECT 1 FROM obyvatelia WHERE stanica = ? AND stav = 'zivy'").get(s)) continue;
    for (const x of O.kartoteka()[s] || []) {
      if (mena.has(x.meno)) continue;
      const { id, meno, ...udaje } = x;
      db.prepare('INSERT OR IGNORE INTO obyvatelia (kod, meno, stanica, domov, stav, zdroj, data, od) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, meno, s, s, 'zivy', 'generator', JSON.stringify(udaje), t);
    }
  }
}

// Staré vlastnosti (7, stupnica 1–20) → nové (4, stupnica 1–10). Modifikátor k hodom zostane rovnaký (staré 10 = nové 3).
function noveAtributy(a) {
  const prevod = x => Math.max(1, Math.min(data.atributy.max, (x ?? 10) - 7));
  return { sila: prevod(a.sila), obratnost: prevod(a.obratnost), intelekt: prevod(Math.max(a.inteligencia ?? 10, a.vnimanie ?? 10)), charizma: prevod(a.charizma) };
}
// Staré zručnosti (12) → nové (9): Opravy a Výroba → Technika, Zber → Prežitie, Prieskum → Všímavosť, Plíženie → Zakrádanie.
function noveSkilly(s) {
  const n = { ...s };
  const zluc = (ciel, ...zdroje) => { n[ciel] = Math.max(n[ciel] || 0, ...zdroje.map(z => s[z] || 0)); for (const z of zdroje) delete n[z]; };
  zluc('technika', 'opravy', 'vyroba'); zluc('prezitie', 'zber'); zluc('vsimavost', 'prieskum'); zluc('zakradanie', 'plizenie');
  for (const k of Object.keys(n)) if (!data.skillyPodlaId[k]) delete n[k];
  return n;
}
// Starý portrét (čísla) → nový vzhľad (id možností). Zamknuté možnosti sa preskočia.
function novyVzhlad(p) {
  const v = {};
  for (const vr of data.tvorba.vzhlad.vrstvy) {
    const volne = vr.moznosti.filter(m => !m.uspech);
    const i = Number({ oci: p.oci, brada: p.brada, vlasy: p.vlasy, nos: p.tvar, usta: p.jazva, pozadie: p.spina }[vr.id]) || 0;
    v[vr.id] = volne[i % volne.length].id;
  }
  return v;
}

const MIGRACIE = [
  {
    // 2026-12-22: tri hlavné stanice frakcií. Florenc obsadil Železný poriadok, ľudia Cechu odišli na Můstek,
    // Muzeum je sídlo Rudej zástavy. Môstek a Muzeum už nie sú opustené stanice.
    id: 'hlavne-stanice-frakcii',
    urob() {
      const t = cas.teraz();
      const presunuti = ['fanda_vozik', 'ludvik_kubat', 'viktor_simek', 'lenka_paurova', 'oto_fiala', 'marie_holubova', 'zdenek_rataj', 'zuzana_pospisilova'];
      for (const id of presunuti) db.prepare("UPDATE npc_stav SET stanica = 'mustek' WHERE npc = ? AND stanica IS NOT 'mustek' AND stav IN ('zivy', 'zraneny')").run(id);
      // Hráč, ktorý obsadil Můstek alebo Muzeum ako opustenú stanicu, o ne prichádza – dostane správu do denníka.
      for (const r of db.prepare("SELECT * FROM stanice_obsadenie WHERE stanica IN ('mustek', 'muzeum')").all())
        db.prepare('INSERT INTO dennik (hrac_id, cas, text) VALUES (?, ?, ?)').run(r.hrac_id, t, `Stanicu ${data.stanicePodlaId[r.stanica].nazov} prevzala frakcia ${data.frakcie.find(f => f.hlavnaStanica === r.stanica).nazov} a urobila z nej svoje sídlo.`);
      for (const s of ['florenc', 'mustek', 'muzeum']) zalozSpravuZnova(s);
      // Občania Florenca (komunita Cechu) odišli s Cechom na Můstek.
      db.prepare("UPDATE postavy SET obcan = 'mustek' WHERE obcan = 'florenc'").run();
      const historia = (s, text) => db.prepare("INSERT INTO sprava_historia (stanica, cas, typ, kto, text) VALUES (?, ?, 'zalozenie', NULL, ?)").run(s, t, text);
      historia('florenc', `Florenc obsadil ${data.frakciePodlaId.zelezny_poriadok.nazov}. Obchodníci a ich ľudia odišli na Můstek.`);
      historia('mustek', `${data.frakciePodlaId.cech.nazov} urobil z Můstku svoje sídlo. Prišli sem obchodníci z Florenca.`);
      historia('muzeum', `${data.frakciePodlaId.ruda_zastava.nazov} vyhlásila Muzeum za svoje sídlo.`);
      nasadObyvatelov(['mustek', 'muzeum'], t);
    },
  },
  {
    // 2026-12-22: nová tvorba postavy. 4 vlastnosti a 9 zručností, vzhľad celej postavy, 6 nových štartových staníc.
    id: 'tvorba-2035',
    urob() {
      const t = cas.teraz();
      for (const p of db.prepare('SELECT hrac_id, atributy, skilly, portret FROM postavy').all()) {
        const a = JSON.parse(p.atributy), s = JSON.parse(p.skilly), por = JSON.parse(p.portret);
        db.prepare('UPDATE postavy SET atributy = ?, skilly = ?, portret = ? WHERE hrac_id = ?').run(
          JSON.stringify('intelekt' in a ? a : noveAtributy(a)), JSON.stringify(noveSkilly(s)), JSON.stringify(typeof por.oci === 'string' ? por : novyVzhlad(por)), p.hrac_id);
        db.prepare('INSERT INTO dennik (hrac_id, cas, text) VALUES (?, ?, ?)').run(p.hrac_id, t, 'Svet sa zmenil: tvoje vlastnosti a zručnosti sú prepočítané na nový systém (Sila, Obratnosť, Intelekt, Charizma). Vzhľad si môžeš upraviť v záložke Postava.');
      }
      for (const r of db.prepare('SELECT id, skilly FROM rekruti').all()) db.prepare('UPDATE rekruti SET skilly = ? WHERE id = ?').run(JSON.stringify(noveSkilly(JSON.parse(r.skilly))), r.id);
      // Nové obývané stanice: ak ich niekto obsadil ako opustené, prichádza o ne (žijú tam ich pôvodní obyvatelia).
      const nove = ['namesti_republiky', 'vysehrad', 'pankrac', 'smichovske_nadrazi', 'vltavska', 'jiriho_z_podebrad'];
      for (const r of db.prepare(`SELECT * FROM stanice_obsadenie WHERE stanica IN (${nove.map(() => '?').join(',')})`).all(...nove))
        if (r.hrac_id) db.prepare('INSERT INTO dennik (hrac_id, cas, text) VALUES (?, ?, ?)').run(r.hrac_id, t, `Na stanici ${data.stanicePodlaId[r.stanica].nazov} sa ukázali ľudia, ktorí tam žili celý čas. Tvoja osada sa s nimi spojila – vedú ju oni.`);
      for (const s of nove) zalozSpravuZnova(s);
      db.prepare(`UPDATE postavy SET obcan = NULL WHERE obcan IN (${nove.map(() => '?').join(',')})`).run(...nove);
      nasadObyvatelov(nove, t);
      // Náměstí Republiky patrí k ríši Cechu (trh medzi Můstkom a Florencom).
      const sprava = require('./sprava');
      sprava.aktualizuj('mustek'); sprava.aktualizuj('namesti_republiky');
      require('./rise').pripoj('mustek', 'namesti_republiky', 'pripojenie', t);
    },
  },
  {
    // 2026-12-23: Atlas Zóny – artefakty, ktoré už hráči majú, sa zapíšu ako objavené.
    id: 'atlas-objavene',
    urob() {
      const t = cas.teraz();
      for (const r of db.prepare('SELECT DISTINCT hrac_id, definicia FROM predmety').all())
        if (data.predmetyPodlaId[r.definicia]?.kategoria === 'artefakty') db.prepare('INSERT OR IGNORE INTO artefakty_objavene VALUES (?, ?, ?)').run(r.hrac_id, r.definicia, t);
    },
  },
];

function spusti() {
  for (const m of MIGRACIE) {
    const kluc = `migracia:${m.id}`;
    if (db.prepare('SELECT 1 FROM udrzba WHERE kluc = ?').get(kluc)) continue;
    db.transakcia(() => {
      m.urob();
      db.prepare('INSERT INTO udrzba (kluc, cas) VALUES (?, ?)').run(kluc, cas.teraz());
    });
    console.log(`Migrácia hry: ${m.id}`);
  }
}

module.exports = { spusti, MIGRACIE };
