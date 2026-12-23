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

// Príspevok frakcii v jej priestore na stanici (sídlo / zastúpenie / kontakt): náboje → reputácia, s denným limitom.
function prispej(p, frakciaId, naboje) {
  const P = data.frakcieSubor.priestoryPravidla, f = data.frakciePodlaId[frakciaId];
  const priestor = require('./mapa').priestoryFrakcii(p.stanica).find(x => x.frakcia === frakciaId);
  if (!f || !priestor) return { chyba: 'Táto frakcia tu nemá priestor.' };
  const den = Math.floor(require('./cas').svetUplynulo(require('./cas').teraz()) / 1440);
  const uz = db.prepare('SELECT rep FROM frakcie_dary WHERE hrac_id = ? AND frakcia = ? AND den = ?').get(p.hrac_id, frakciaId, den)?.rep || 0;
  const max = priestor.typ === 'kontakt' && P.kontaktPolovica ? Math.floor(P.maxRepZaDen / 2) : P.maxRepZaDen;
  const rep = Math.min(Math.floor(Number(naboje) / P.darZaRep), max - uz, Math.floor(p.naboje / P.darZaRep));
  if (max - uz <= 0) return { chyba: `${f.nazov} dnes od teba viac neprijme. Príď zajtra.` };
  if (rep <= 0) return { chyba: `Najmenší príspevok je ${P.darZaRep} 💰.` };
  return db.transakcia(() => {
    const cena = rep * P.darZaRep;
    if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(cena, p.hrac_id, cena).changes) return { chyba: 'Nemáš dosť nábojov.' };
    db.prepare('INSERT INTO frakcie_dary (hrac_id, frakcia, den, rep) VALUES (?, ?, ?, ?) ON CONFLICT (hrac_id, frakcia, den) DO UPDATE SET rep = rep + excluded.rep').run(p.hrac_id, frakciaId, den, rep);
    zmenReputaciu(p.hrac_id, frakciaId, rep);
    return { ok: true, sprava: `${f.nazov}: prispel si ${cena} 💰, reputácia +${rep}.` };
  });
}
// Čo sa ukáže v priestore frakcie na stanici.
function priestor(p, frakciaId) {
  const P = data.frakcieSubor.priestoryPravidla, f = data.frakciePodlaId[frakciaId];
  const pr = require('./mapa').priestoryFrakcii(p.stanica).find(x => x.frakcia === frakciaId);
  if (!f || !pr) return null;
  const den = Math.floor(require('./cas').svetUplynulo(require('./cas').teraz()) / 1440);
  const uz = db.prepare('SELECT rep FROM frakcie_dary WHERE hrac_id = ? AND frakcia = ? AND den = ?').get(p.hrac_id, frakciaId, den)?.rep || 0;
  const max = pr.typ === 'kontakt' && P.kontaktPolovica ? Math.floor(P.maxRepZaDen / 2) : P.maxRepZaDen;
  const rep = reputacia(p.hrac_id, frakciaId), cl = require('./clenstvo');
  const c = cl.clenom(p.hrac_id), vlada = require('./frakcieRast').frakciaStanice(p.stanica);
  return { id: f.id, nazov: f.nazov, ikona: f.hud.ikona, farba: f.hud.farba, typ: pr.typ, ideologia: f.ideologia, zivi: f.zivi, uvitanie: f.uvitanie,
    ulohy: f.hrac?.ulohy || [], tovar: f.hrac?.tovar || [], reputacia: rep, uroven: uroven(rep).nazov,
    clen: c?.frakcia === f.id ? { hodnost: cl.hodnost(rep).nazov } : null,
    mozeVstupit: !c && vlada?.id === f.id ? { prah: data.frakcieSubor.clenstvoPravidla.prahVstupu, mozne: rep >= data.frakcieSubor.clenstvoPravidla.prahVstupu } : null,
    prispevok: { zaRep: P.darZaRep, dnes: uz, max, zostava: Math.max(0, max - uz) },
    hlavna: data.stanicePodlaId[f.hlavnaStanica]?.nazov || null };
}

module.exports = { zaistiRiadky, reputacia, zmenReputaciu, uroven, reputacie, prehlad, prispej, priestor };
