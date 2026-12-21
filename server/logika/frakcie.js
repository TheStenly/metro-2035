// Frakcie podzemia: reputácia hráča a prehľad pre prehliadač (dáta: data/frakcie.json).
//
// Frakcie zatiaľ nemajú územie – sú to ľudia, idey a vlády, nie mapa. Hráč s nimi má reputáciu (−100 až 100),
// ktorú menia úlohy, voľby pri tvorbe postavy a neskôr ďalšie systémy. Čím vyššia reputácia, tým viac o frakcii vie:
//   • od 'priatel' (40) uvidí jej vnútorný problém, nástupcu vodcu a prečo je nebezpečný,
//   • od 'tajomstvoOd' (75) jej tajomstvo, ktoré nikto vonku nepozná, a jej tajné vzťahy.
// Skrytá frakcia (napr. tá, ktorá všetkých tajne ovplyvňuje) sa v prehľade objaví, až keď s ňou hráč má reputáciu.

const db = require('../db');
const data = require('../data');

const I = () => data.frakcieInfo;
const TAJNE = ['tajna_dohoda', 'podriadenost'];

function zaistiRiadky(hracId) {
  for (const f of data.frakcie) db.prepare('INSERT OR IGNORE INTO reputacia (hrac_id, frakcia, hodnota) VALUES (?, ?, 0)').run(hracId, f.id);
}
function reputacia(hracId, f) {
  return db.prepare('SELECT hodnota FROM reputacia WHERE hrac_id = ? AND frakcia = ?').get(hracId, f)?.hodnota || 0;
}
function zmenReputaciu(hracId, f, o) {
  db.prepare('INSERT OR IGNORE INTO reputacia (hrac_id, frakcia, hodnota) VALUES (?, ?, 0)').run(hracId, f);
  db.prepare('UPDATE reputacia SET hodnota = MAX(-100, MIN(100, hodnota + ?)) WHERE hrac_id = ? AND frakcia = ?').run(o, hracId, f);
}
function uroven(h) {
  let u = I().urovne[0];
  for (const x of I().urovne) if (h >= x.od) u = x;
  return u;
}
const PRIATEL = () => I().urovne.find(u => u.id === 'priatel').od;

// Reputácia pre obrazovku postavy (len frakcie, o ktorých hráč vie).
function reputacie(hracId) {
  zaistiRiadky(hracId);
  return data.frakcie.map(f => ({ id: f.id, nazov: f.nazov, farba: f.hud.farba, ikona: f.hud.ikona, typ: f.typ, hodnota: reputacia(hracId, f.id), uroven: uroven(reputacia(hracId, f.id)).nazov, skryta: !!f.skryta }))
    .filter(r => !r.skryta || r.hodnota !== 0);
}

// Celý prehľad frakcií. Čo hráč uvidí, závisí od reputácie.
// Územie frakcie: hlavná stanica a stanice jej ríše, kto ju vedie, sila. Frakcia bez hlavnej stanice územie nemá.
function uzemie(f) {
  if (!f.hlavnaStanica) return null;
  const R = require('./frakcieRast'), sprava = require('./sprava'), rise = require('./rise');
  const stanice = R.uzemie(f), h = f.hlavnaStanica;
  return { hlavna: data.stanicePodlaId[h].nazov, stanice: stanice.map(s => data.stanicePodlaId[s].nazov),
    vodca: sprava.konfig(h) ? sprava.menoKto(sprava.vodcaStanice(h)) : null, sila: sprava.konfig(h) ? rise.silaRise(h) : 0 };
}
function prehlad(hracId) {
  zaistiRiadky(hracId);
  const viditelne = data.frakcie.filter(f => !f.skryta || reputacia(hracId, f.id) !== 0);
  const ids = new Set(viditelne.map(f => f.id));
  const T = I().typyVztahov;
  const frakcie = viditelne.map(f => {
    const h = reputacia(hracId, f.id), dovera = h >= I().tajomstvoOd, priatel = h >= PRIATEL();
    const vztahy = Object.entries(f.vztahy || {}).filter(([id]) => ids.has(id))
      .map(([id, t]) => ({ id, nazov: data.frakciePodlaId[id].nazov, typ: TAJNE.includes(t) && !dovera ? null : t, text: TAJNE.includes(t) && !dovera ? 'nejasné' : T[t] }));
    const zaklad = { id: f.id, nazov: f.nazov, celyNazov: f.celyNazov || null, typ: f.typ, hud: f.hud, reputacia: { hodnota: h, ...uroven(h) }, vztahy };
    if (f.typ === 'mensia') return { ...zaklad, kto: f.kto, zivi: f.zivi, chce: f.chce };
    const N = f.nastupnictvo;
    return {
      ...zaklad, ideologia: f.ideologia, vlada: f.vlada, zivi: f.zivi, brani: f.brani, novacik: f.novacik, uvitanie: f.uvitanie,
      nastupnictvo: { pravidlo: N.pravidlo, priSmrti: N.priSmrti, drzitel: { meno: N.drzitel.meno, popis: N.drzitel.popis },
        nastupca: priatel ? { meno: N.nastupca.meno, popis: N.nastupca.popis } : null, nebezpecenstvo: priatel ? N.nebezpecenstvo : null },
      problem: priatel ? f.problem : null, tajomstvo: dovera ? f.tajomstvo : null,
      hrac: f.hrac, uzemie: uzemie(f),
    };
  });
  return { frakcie, hrozby: I().hrozby, urovne: I().urovne, priatelOd: PRIATEL(), tajomstvoOd: I().tajomstvoOd };
}

module.exports = { zaistiRiadky, reputacia, zmenReputaciu, uroven, reputacie, prehlad };
