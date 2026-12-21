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
      // Pomenovaní obyvatelia nových hlavných staníc (z kartotéky), ak tam ešte nikto nie je.
      const O = require('./obyvatelia');
      if (db.prepare('SELECT 1 FROM obyvatelia LIMIT 1').get()) {
        const mena = new Set(db.prepare('SELECT meno FROM obyvatelia').all().map(r => r.meno));
        for (const s of ['mustek', 'muzeum']) {
          if (db.prepare("SELECT 1 FROM obyvatelia WHERE stanica = ? AND stav = 'zivy'").get(s)) continue;
          for (const x of O.kartoteka()[s]) {
            if (mena.has(x.meno)) continue;
            const { id, meno, ...udaje } = x;
            db.prepare('INSERT OR IGNORE INTO obyvatelia (kod, meno, stanica, domov, stav, zdroj, data, od) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, meno, s, s, 'zivy', 'generator', JSON.stringify(udaje), t);
          }
        }
      }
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
