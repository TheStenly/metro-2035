// Použitie jedla a liekov (looting §2 a §3). Spoločné pre inventár na stanici aj pre boj.
// Účinok závisí od stavu predmetu (pravidla/stav.json: ucinnost) a pri jedle/liekoch hrozí otrava
// (riziko predmetu + riziko zo stavu). Nefunkčný (skazený) predmet nelieči vôbec.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const inventar = require('./inventar');
const postava = require('./postava');
const loot = require('./loot');

const UCINNOST_LIEKU = { nizka: 0.85, stredna: 1, vysoka: 1.15 };

// Riziko otravy v % (pre zobrazenie aj pre hod).
function rizikoOtravy(d, stav) {
  if (!d.jedlo && !d.liek && !d.otrava) return 0;
  return Math.min(95, (d.jedlo?.otrava || 0) + (d.otrava || 0) + (stav?.otrava || 0));
}

// Použije 1 kus z riadku r (musí byť v batohu alebo sklade, nie nasadený). Vráti { text } alebo { chyba }.
function pouzi(p, r) {
  const d = inventar.def(r.definicia);
  if (!d?.pouzitie) return { chyba: 'Tento predmet sa nedá použiť.' };
  const stav = loot.stavRiadku(r);
  return db.transakcia(() => {
    inventar.odoberRiadok(r, 1);
    const ucinnost = (stav ? stav.ucinnost : 1) * (UCINNOST_LIEKU[d.liek?.ucinnost] || 1);
    const kolko = Math.round((d.pouzitie.zivoty || 0) * ucinnost * (1 + (postava.bonusy(p).liecenie || 0) / 100));
    const casti = [];
    if (kolko > 0) { postava.zmenZivoty(p.hrac_id, kolko); casti.push(`+${kolko} životov`); }
    else if (d.pouzitie.zivoty) casti.push('nepomohlo to – je to skazené');
    if (ucinnost > 0 && d.pouzitie.krvacanie) { db.prepare('UPDATE postavy SET krvacanie = 0 WHERE hrac_id = ?').run(p.hrac_id); casti.push('krvácanie zastavené'); }
    if (d.pouzitie.radiacia) { require('./artefakty').znizRadiaciu(p.hrac_id, -d.pouzitie.radiacia); casti.push(`ožiarenie ${d.pouzitie.radiacia}`); }
    if (ucinnost > 0 && d.zrusiZranenie) { db.prepare('UPDATE postavy SET zraneny_do = 0 WHERE hrac_id = ?').run(p.hrac_id); casti.push('ťažké zranenie ošetrené'); }
    const riziko = rizikoOtravy(d, stav);
    if (riziko && kocky.sanca(riziko / 100)) {
      const dmg = kocky.medzi([3, 8]);
      const nove = postava.zmenZivoty(p.hrac_id, -dmg);
      if (nove <= 0) db.prepare('UPDATE postavy SET zivoty = 1 WHERE hrac_id = ?').run(p.hrac_id);
      casti.push(`🤢 otrava: −${dmg} životov`);
    }
    return { ok: true, text: `${d.ikona} ${d.nazov}${stav ? ` (${stav.nazov.toLowerCase()})` : ''}: ${casti.join(', ') || 'žiadny účinok'}.` };
  });
}

// Najlepší kus daného predmetu v batohu (v boji sa siaha po najlepšom).
function najlepsiVBatohu(hracId, id) {
  const rr = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND definicia = ? AND miesto = 'batoh'").all(hracId, id);
  const poradie = r => data.stavy.stavy.findIndex(s => s.id === (r.stav || 'dobry'));
  return rr.sort((a, b) => poradie(a) - poradie(b))[0] || null;
}

module.exports = { pouzi, najlepsiVBatohu, rizikoOtravy };
