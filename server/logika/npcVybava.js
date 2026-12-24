// Výbava a veci NPC (unikátne postavy aj rekruti) – ten istý systém predmetov ako hráč (CLAUDE.md pravidlo 8).
// Predmet NPC je riadok v tabuľke predmety s vlastníkom npc = 'npc:<id>' alebo 'rekrut:<id>' (hrac_id je prázdne).
//
// Hráč spravuje výbavu svojich ľudí (spoločníci a najatí rekruti): dá im vec, vezme ju späť, nasadí, zloží.
// Výbava má účinok: zbraň a brnenie pomáhajú na výprave (a chránia pred zranením), batoh nesie korisť,
// náradie zvýši výrobu v dielni. Osobný predmet unikátnej postavy sa nedá vziať – je jej a nesie jej príbeh.
// Čo hráč NPC dal, dostane späť pri prepustení. Kto odíde alebo prebehne, odnesie si všetko.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');

const def = id => data.predmetyPodlaId[id];
const riadky = kto => db.prepare('SELECT * FROM predmety WHERE npc = ? ORDER BY id').all(kto);
const kus = (kto, id) => db.prepare('SELECT * FROM predmety WHERE npc = ? AND id = ?').get(kto, Number(id));
const kluc = kto => 'vybava:' + kto;

// ---------- Založenie výbavy (raz, idempotentne) ----------
function vloz(kto, id, n, miesto, slot = null, nalez = null) {
  const d = def(id);
  if (!d || n <= 0) return;
  if (d.stack) {
    db.prepare('INSERT INTO predmety (npc, definicia, miesto, mnozstvo, stav, nalez) VALUES (?, ?, ?, ?, ?, ?)')
      .run(kto, id, miesto, n, require('./loot').maStav(d) ? 'dobry' : null, nalez);
    return;
  }
  for (let i = 0; i < n; i++) {
    // Veci NPC sú používané: 50–100 % životnosti.
    const ziv = d.zivotnost ? Math.max(1, Math.round(d.zivotnost * kocky.medzi([50, 100]) / 100)) : null;
    db.prepare('INSERT INTO predmety (npc, definicia, miesto, slot, kvalita, zivotnost, mnozstvo, nalez) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(kto, id, miesto, slot, 'bezne', ziv, nalez);
  }
}
function zalozVybavu(kto) {
  if (db.prepare('SELECT 1 FROM udrzba WHERE kluc = ?').get(kluc(kto))) return;
  db.transakcia(() => {
    db.prepare('INSERT OR IGNORE INTO udrzba VALUES (?, ?)').run(kluc(kto), cas.teraz());
    if (kto.startsWith('npc:')) {
      const n = data.npcPodlaId[kto.slice(4)];
      for (const [slot, id] of Object.entries(n.vybava || {})) vloz(kto, id, 1, 'vybava', slot);
      for (const [id, k] of n.veci || []) vloz(kto, id, k, 'batoh');
      if (n.osobnyPredmet) vloz(kto, n.osobnyPredmet, 1, 'batoh');
    } else {
      const r = db.prepare('SELECT povolanie FROM rekruti WHERE id = ?').get(Number(kto.slice(7)));
      const pov = data.rekruti.povolania.find(x => x.id === r?.povolanie);
      if (!pov) return;
      for (const [slot, moznosti] of Object.entries(pov.vybava || {})) if (kocky.sanca(0.8)) vloz(kto, moznosti[kocky.medzi([0, moznosti.length - 1])], 1, 'vybava', slot);
      for (const [id, rozsah] of pov.veci || []) vloz(kto, id, kocky.medzi(rozsah), 'batoh');
    }
  });
}

// ---------- Nosnosť ----------
function silaNpc(kto) { return kto.startsWith('npc:') ? data.npcPodlaId[kto.slice(4)].statistiky.sila : 10; }
function nosnost(kto) {
  const N = data.rekruti.nosnost, batoh = vybava(kto).batoh;
  return N.zaklad + silaNpc(kto) * N.naSilu + (batoh ? def(batoh.definicia).nosnost || 0 : 0);
}
const nesene = kto => Math.round(riadky(kto).filter(r => r.miesto !== 'sklad').reduce((a, r) => a + (def(r.definicia).vaha || 0) * r.mnozstvo, 0) * 10) / 10;
const vybava = kto => Object.fromEntries(riadky(kto).filter(r => r.miesto === 'vybava').map(r => [r.slot, r]));

// ---------- Kto smie spravovať ----------
// Hráč spravuje výbavu svojho unikátneho spoločníka alebo najatého rekruta.
function spravuje(p, kto) {
  if (kto.startsWith('npc:')) return !!db.prepare('SELECT 1 FROM npc_spolocnici WHERE npc = ? AND hrac_id = ?').get(kto.slice(4), p.hrac_id);
  if (kto.startsWith('rekrut:')) return !!db.prepare("SELECT 1 FROM rekruti WHERE id = ? AND hrac_id = ? AND stav = 'najaty'").get(Number(kto.slice(7)), p.hrac_id);
  return false;
}
const meno = kto => (kto.startsWith('npc:') ? data.npcPodlaId[kto.slice(4)].meno : require('./rekruti').meno(require('./rekruti').nacitaj(kto.slice(7))));

// ---------- Akcie hráča ----------
function daj(p, kto, predmetId, n) {
  if (!spravuje(p, kto)) return { chyba: 'Výbavu spravuješ len svojim ľuďom.' };
  zalozVybavu(kto);
  const inventar = require('./inventar');
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  const d = def(r.definicia);
  n = d.stack ? Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || r.mnozstvo))) : 1;
  if (nesene(kto) + (d.vaha || 0) * n > nosnost(kto)) return { chyba: `${meno(kto)} to už neunesie (${nesene(kto)} / ${nosnost(kto)} kg).` };
  const odHraca = JSON.stringify({ ...(r.nalez ? JSON.parse(r.nalez) : {}), odHraca: p.hrac_id });
  return db.transakcia(() => {
    if (n < r.mnozstvo) {
      db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - ? WHERE id = ? AND mnozstvo > ?').run(n, r.id, n);
      db.prepare('INSERT INTO predmety (npc, definicia, miesto, kvalita, zivotnost, mnozstvo, stav, nalez) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(kto, r.definicia, 'batoh', r.kvalita, r.zivotnost, n, r.stav, odHraca);
    } else db.prepare("UPDATE predmety SET hrac_id = NULL, npc = ?, miesto = 'batoh', slot = NULL, nalez = ? WHERE id = ? AND hrac_id = ?").run(kto, odHraca, r.id, p.hrac_id);
    return { ok: true, sprava: `${meno(kto)} si vzal: ${d.nazov}${n > 1 ? ` ×${n}` : ''}.` };
  });
}
function vezmi(p, kto, predmetId, n) {
  if (!spravuje(p, kto)) return { chyba: 'Výbavu spravuješ len svojim ľuďom.' };
  const r = kus(kto, predmetId);
  if (!r) return { chyba: 'Taký predmet nemá.' };
  const d = def(r.definicia);
  if (d.neprenosny) return { chyba: `${d.nazov} je osobná vec. ${meno(kto)} ju nedá.` };
  n = d.stack ? Math.max(1, Math.min(r.mnozstvo, Math.floor(Number(n) || r.mnozstvo))) : 1;
  return db.transakcia(() => {
    if (n < r.mnozstvo) {
      db.prepare('UPDATE predmety SET mnozstvo = mnozstvo - ? WHERE id = ?').run(n, r.id);
      require('./inventar').pridaj(p.hrac_id, r.definicia, n, 'batoh', r.kvalita, { stav: r.stav });
    } else db.prepare("UPDATE predmety SET npc = NULL, hrac_id = ?, miesto = 'batoh', slot = NULL WHERE id = ? AND npc = ?").run(p.hrac_id, r.id, kto);
    // Brať ľuďom ich vlastné veci (nie tie, čo si im dal) ich mrzí.
    if (!JSON.parse(r.nalez || '{}').odHraca) zmenLojalitu(p, kto, -3, 'Vzal mu jeho vec.');
    return { ok: true, sprava: `Vzal si: ${d.nazov}${n > 1 ? ` ×${n}` : ''}.` };
  });
}
function nasad(p, kto, predmetId) {
  if (!spravuje(p, kto)) return { chyba: 'Výbavu spravuješ len svojim ľuďom.' };
  const r = kus(kto, predmetId);
  if (!r) return { chyba: 'Taký predmet nemá.' };
  const d = def(r.definicia);
  if (!d.slot) return { chyba: 'Toto sa nedá nasadiť.' };
  return db.transakcia(() => {
    db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE npc = ? AND miesto = 'vybava' AND slot = ?").run(kto, d.slot);
    db.prepare("UPDATE predmety SET miesto = 'vybava', slot = ? WHERE id = ?").run(d.slot, r.id);
    return { ok: true, sprava: `${meno(kto)}: nasadené ${d.nazov}.` };
  });
}
function zloz(p, kto, slot) {
  if (!spravuje(p, kto)) return { chyba: 'Výbavu spravuješ len svojim ľuďom.' };
  db.prepare("UPDATE predmety SET miesto = 'batoh', slot = NULL WHERE npc = ? AND miesto = 'vybava' AND slot = ?").run(kto, slot);
  return { ok: true, sprava: 'Zložené.' };
}
function zmenLojalitu(p, kto, o, dovod) {
  if (kto.startsWith('npc:')) require('./npc').zmenVztah(p.hrac_id, kto.slice(4), o, dovod);
  else db.prepare('UPDATE rekruti SET lojalita = MAX(0, MIN(100, lojalita + ?)) WHERE id = ?').run(o, Number(kto.slice(7)));
}

// ---------- Účinky výbavy ----------
// Na výprave: zbraň pridá útok a poškodenie, batoh nosnosť (pre hráča – nesie korisť), brnenie chráni NPC pred zranením.
function efektSprievodu(kto) {
  const v = vybava(kto), e = {};
  const zbran = v.hlavna || v.chladna;
  if (zbran && (zbran.zivotnost === null || zbran.zivotnost > 0)) {
    const dz = def(zbran.definicia), [a, b] = dz.poskodenie || [0, 0];
    e.utok = 1;
    e.poskodenie = Math.round((a + b) / 2 * 2);   // % poškodenia hráča navyše
  }
  if (v.batoh) e.nosnost = Math.round((def(v.batoh.definicia).nosnost || 0) / 2);
  return e;
}
const obranaNpc = kto => Object.values(vybava(kto)).reduce((a, r) => a + ((r.zivotnost === null || r.zivotnost > 0) ? def(r.definicia).obrana || 0 : 0), 0);
// Šanca na zranenie sa zníži o 10 % za každý bod obrany (najviac o 60 %).
const nasobokZranenia = kto => Math.max(0.4, 1 - 0.1 * obranaNpc(kto));
const maNaradie = kto => riadky(kto).some(r => def(r.definicia).kategoria === 'naradie');
// Po boji sa výbava opotrebuje (rovnako ako hráčova: zbraň a brnenie).
function opotrebuj(kto) {
  for (const r of Object.values(vybava(kto))) if (r.zivotnost > 0 && kocky.sanca(0.5)) db.prepare('UPDATE predmety SET zivotnost = MAX(0, zivotnost - ?) WHERE id = ?').run(kocky.medzi([1, 3]), r.id);
}
// Pri prepustení vráti hráčovi to, čo mu dal (do skladu).
function vratDary(kto, hracId) {
  let n = 0;
  for (const r of riadky(kto)) {
    if (JSON.parse(r.nalez || '{}').odHraca !== hracId) continue;
    db.prepare("UPDATE predmety SET npc = NULL, hrac_id = ?, miesto = 'sklad', slot = NULL, stanica = (SELECT obcan FROM postavy WHERE hrac_id = ?) WHERE id = ?").run(hracId, hracId, r.id);
    n++;
  }
  return n;
}
// Kto odíde, prebehne alebo zomrie, odnesie si všetko (zmizne zo sveta).
const odnes = kto => db.prepare('DELETE FROM predmety WHERE npc = ?').run(kto).changes;

// ---------- Prehľad ----------
function prehlad(kto, uplny) {
  zalozVybavu(kto);
  const inventar = require('./inventar');
  const opis = r => ({ ...inventar.opis(r), odHraca: !!JSON.parse(r.nalez || '{}').odHraca, osobny: !!def(r.definicia).neprenosny });
  const vsetko = riadky(kto);
  return {
    kto,
    vybava: Object.fromEntries(vsetko.filter(r => r.miesto === 'vybava').map(r => [r.slot, opis(r)])),
    veci: uplny ? vsetko.filter(r => r.miesto !== 'vybava').map(opis) : null,
    nesene: nesene(kto), nosnost: nosnost(kto),
  };
}
// Osobný predmet unikátnej postavy (kvôli príbehu).
function osobnyPredmet(npcId) {
  const n = data.npcPodlaId[npcId];
  return n.osobnyPredmet ? def(n.osobnyPredmet) : null;
}

module.exports = { zalozVybavu, prehlad, daj, vezmi, nasad, zloz, spravuje, efektSprievodu, nasobokZranenia, maNaradie, opotrebuj, vratDary, odnes, osobnyPredmet, nosnost, vybava, riadky };
