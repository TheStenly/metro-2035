// Členstvo hráča vo frakcii: vstup, hodnosť podľa reputácie, odchod.
// Vrchná hodnosť (rada: true) smie vstúpiť do rady hlavnej stanice bez vplyvu – odtiaľ vedú existujúce
// cesty k moci až po vedenie frakcie. Pravidlá: data/frakcie.json → clenstvoPravidla.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const sprava = require('./sprava');
const frakcie = require('./frakcie');

const C = () => data.frakcieSubor.clenstvoPravidla;
const rast = () => require('./frakcieRast');

const clenom = hracId => db.prepare('SELECT * FROM frakcie_clenstvo WHERE hrac_id = ?').get(hracId) || null;
function hodnost(rep) {
  return [...C().hodnosti].reverse().find(h => rep >= h.od) || C().hodnosti[0];
}
// Prehľad pre hráča: kde je členom, hodnosť, ďalšia hodnosť; a do ktorej frakcie môže vstúpiť na tejto stanici.
function prehlad(p) {
  const c = clenom(p.hrac_id);
  let clen = null;
  if (c) {
    const f = data.frakciePodlaId[c.frakcia], rep = frakcie.reputacia(p.hrac_id, f.id), h = hodnost(rep);
    const dalsia = C().hodnosti.find(x => x.od > rep);
    clen = { frakcia: { id: f.id, nazov: f.nazov, hud: f.hud }, hodnost: h.nazov, rada: !!h.rada, reputacia: rep,
      dalsia: dalsia ? { nazov: dalsia.nazov, od: dalsia.od } : null, hlavna: data.stanicePodlaId[f.hlavnaStanica]?.nazov };
  }
  const tu = rast().frakciaStanice(p.stanica);
  const vstup = !c && tu ? { id: tu.id, nazov: tu.nazov, prah: C().prahVstupu, reputacia: frakcie.reputacia(p.hrac_id, tu.id) } : null;
  return { clen, vstup, hodnosti: C().hodnosti.map(h => ({ nazov: h.nazov, od: h.od, rada: !!h.rada })) };
}

// Zapíše členstvo a urobí z hráča občana hlavnej stanice (spoločné pre vstup aj štart vo frakcii).
function zapis(p, f) {
  const h = f.hlavnaStanica;
  db.prepare('INSERT INTO frakcie_clenstvo (hrac_id, frakcia, od) VALUES (?, ?, ?)').run(p.hrac_id, f.id, cas.teraz());
  if (p.obcan !== h) {
    if (p.obcan && sprava.konfig(p.obcan)) sprava.opustiFunkcie(p.obcan, p);
    db.prepare('UPDATE postavy SET obcan = ?, obcan_cas = ? WHERE hrac_id = ?').run(h, cas.teraz(), p.hrac_id);
  }
  sprava.historia(h, 'rada', sprava.ktoHrac(p.hrac_id), `${p.meno} vstúpil do frakcie ${f.nazov}.`);
  require('./uspechy').udalost(p.hrac_id, 'clen_frakcie');
}

function vstup(p) {
  if (clenom(p.hrac_id)) return { chyba: 'Už si členom frakcie. Najprv z nej musíš odísť.' };
  const f = rast().frakciaStanice(p.stanica);
  if (!f) return { chyba: 'Do frakcie sa dá vstúpiť len na stanici jej územia.' };
  const rep = frakcie.reputacia(p.hrac_id, f.id);
  if (rep < C().prahVstupu) return { chyba: `${f.nazov} ťa neprijme – treba reputáciu aspoň ${C().prahVstupu} (máš ${rep}).` };
  return db.transakcia(() => {
    zapis(p, f);
    require('./postava').zapisDennik(p.hrac_id, `Vstúpil si do frakcie ${f.nazov}. Si občanom stanice ${data.stanicePodlaId[f.hlavnaStanica].nazov}.`);
    return { ok: true, sprava: `Vitaj medzi nami. Si ${hodnost(rep).nazov} frakcie ${f.nazov}.` };
  });
}

function odchod(p) {
  const c = clenom(p.hrac_id);
  if (!c) return { chyba: 'Nie si členom žiadnej frakcie.' };
  const f = data.frakciePodlaId[c.frakcia];
  return db.transakcia(() => {
    if (!db.prepare('DELETE FROM frakcie_clenstvo WHERE hrac_id = ?').run(p.hrac_id).changes) return { chyba: 'Nie si členom žiadnej frakcie.' };
    frakcie.zmenReputaciu(p.hrac_id, f.id, C().odchodReputacia);
    // Radca odchodom stráca aj miesto v rade hlavnej stanice (ak ho mal cez frakciu a nie je vodca).
    if (sprava.vodcaStanice(f.hlavnaStanica) !== sprava.ktoHrac(p.hrac_id)) db.prepare('DELETE FROM sprava_rada WHERE stanica = ? AND kto = ?').run(f.hlavnaStanica, sprava.ktoHrac(p.hrac_id));
    sprava.historia(f.hlavnaStanica, 'rada', sprava.ktoHrac(p.hrac_id), `${p.meno} odišiel z frakcie ${f.nazov}.`);
    return { ok: true, sprava: `Odišiel si z frakcie ${f.nazov}. Nezabudnú ti to.` };
  });
}

// Smie hráč vstúpiť do rady stanice vďaka hodnosti vo frakcii (bez potrebného vplyvu)?
function radaZaHodnost(hracId, stanica) {
  const c = clenom(hracId);
  if (!c) return false;
  const f = data.frakciePodlaId[c.frakcia];
  return f.hlavnaStanica === stanica && !!hodnost(frakcie.reputacia(hracId, f.id)).rada;
}

// Vplyv na staniciach frakcie dáva členovi aj reputáciu frakcie (práca, dary, úlohy…).
function zaVplyv(hracId, stanica, n) {
  if (n <= 0) return;
  const c = clenom(hracId);
  if (!c || rast().frakciaStanice(stanica)?.id !== c.frakcia) return;
  const r = n * C().repZaVplyv;
  if (r >= 1 || require('./kocky').sanca(r)) frakcie.zmenReputaciu(hracId, c.frakcia, Math.max(1, Math.floor(r)));
}

module.exports = { clenom, hodnost, prehlad, zapis, vstup, odchod, radaZaHodnost, zaVplyv };
