// Denný cyklus NPC: kto je kde a čo robí v danú hernú chvíľu.
//
// Nič sa neukladá a nebeží žiadny časovač – server vždy vypočíta aktuálny blok z rozvrhu a herného času
// (cas.hodiny). Rozvrhy hlavných postáv sú v data/npc/postavy.json (rezim, rezimDni, chronotyp),
// pravidlá a šablóny pre rekrutov v data/npc/rozvrhy.json.
//
// Postup pre jednu postavu:
//  1. posun dňa = chronotyp + malá náhoda na každý deň (deterministická: všetci hráči vidia to isté),
//  2. rozvrh dňa = rezimDni[deň týždňa] alebo rezim,
//  3. blok = posledný blok, ktorý už začal (bloky idú dokola cez polnoc),
//  4. výnimky: mŕtvy/zmiznutý, zranený (leží na ošetrovni), hlad na stanici (namiesto jedla hladuje).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');

const R = () => data.rozvrhy;

// Jednoduchý hash reťazca -> celé číslo (na deterministickú náhodu).
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Posun dňa postavy v herných minútach.
function posun(kluc, chronotyp, den) {
  const v = R().variacia;
  return (R().chronotypy[chronotyp] || 0) + (hash(`${kluc}:${den}`) % (2 * v + 1)) - v;
}

// Nájde blok v zozname pre minútu dňa m (0–1439). Vráti blok a koľko herných minút ešte trvá.
function najdiBlok(zoznam, m) {
  const zor = [...zoznam].sort((a, b) => a.od - b.od);
  let i = zor.length - 1;
  for (let j = 0; j < zor.length; j++) if (zor[j].od * 60 <= m) i = j;
  const dalsi = zor[(i + 1) % zor.length];
  let zostava = dalsi.od * 60 - m;
  if (zostava <= 0) zostava += 1440;
  return { blok: zor[i], zostava };
}

// Blok rozvrhu v čase t. rozvrh(denTyzdna) vráti zoznam blokov pre daný deň.
function blokRozvrhu(kluc, chronotyp, rozvrh, t = cas.teraz()) {
  const h = cas.hodiny(t);
  let m = h.minutaDna - posun(kluc, chronotyp, h.den), dt = h.denTyzdna;
  if (m < 0) { m += 1440; dt = dt === 1 ? 7 : dt - 1; }            // ešte „včerajšok“ (posunutý deň)
  else if (m >= 1440) { m -= 1440; dt = dt === 7 ? 1 : dt + 1; }
  const { blok, zostava } = najdiBlok(rozvrh(dt), m);
  return { ...blok, do: t + cas.svetMinut(zostava) };
}

const miesto = (id, stanica) => {
  const m = R().miesta[id] || R().miesta.mimo;
  return { id, nazov: data.stanicePodlaId[stanica]?.priestory?.[id] || m.nazov, ikona: m.ikona };
};
const naStanici = b => b.miesto !== 'mimo' && b.miesto !== 'tunel' && R().cinnosti[b.typ].pritomny;

// Výsledok pre zobrazenie aj pre logiku: typ, text, miesto, kde (ID stanice alebo null), do (kedy blok skončí).
function vysledok(b, domov) {
  const kde = b.kde || domov || null;
  const tu = naStanici(b) && !!kde;
  const c = R().cinnosti[b.typ];
  return {
    typ: b.typ, text: b.text, ikona: c.ikona, nazovCinnosti: c.nazov,
    miesto: miesto(b.miesto, kde), stanica: tu ? kde : null,
    hovori: tu && c.hovori, otvorene: tu && c.otvorene, spi: b.typ === 'spanok', do: b.do,
  };
}

// ---------- Hlavné postavy ----------
function teraz(n, t = cas.teraz()) {
  const npc = require('./npc');
  const st = npc.stavNpc(n.id);
  if (st.stav === 'mrtvy' || st.stav === 'zmizly') return null;
  const domov = n.vzdialeny ? null : st.stanica;
  if (st.stav === 'zraneny' && domov)
    return vysledok({ typ: 'oddych', miesto: 'osetrovna', text: 'leží zranený na ošetrovni', do: st.zraneny_do }, domov);
  const b = blokRozvrhu(n.id, n.chronotyp, dt => n.rezimDni?.[dt] || n.rezim, t);
  const v = vysledok(b, domov);
  // Hlad: keď na stanici dochádza jedlo, nie je čo jesť.
  if (v.typ === 'jedlo' && v.stanica && hlad(v.stanica)) v.text = 'hladuje – vo vývarovni nie je čo jesť';
  return v;
}
function hlad(stanica) {
  const r = db.prepare('SELECT zasoby FROM sprava_stanice WHERE stanica = ?').get(stanica);   // bez prepočtu (len čítanie)
  return r ? JSON.parse(r.zasoby).jedlo <= 0 : false;
}

// ---------- Rekruti ----------
// Rozvrh rekruta podľa zmeny (denná/nočná) a pridelenej práce.
function rekrut(r, t = cas.teraz()) {
  const RR = R().rekruti;
  if (r.praca === 'sprievod') return { typ: 'praca', text: 'chodí s tebou na výpravy', ikona: '🎒', nazovCinnosti: 'Sprevádza', miesto: miesto('nastupiste', r.stanica), stanica: r.stanica, hovori: true, otvorene: false, spi: false, do: null };
  if (r.zraneny_do > t) return vysledok({ typ: 'oddych', miesto: 'osetrovna', text: 'lieči si zranenie', do: r.zraneny_do }, r.stanica);
  const zoznam = r.praca === 'odpocinok' ? RR.odpocinok : RR[r.zmena === 'nocna' ? 'nocna' : 'denna'];
  const prac = require('./rekruti').nazovPrace(r.praca).toLowerCase();
  const doplnene = zoznam.map(b => ({ ...b, miesto: b.miesto === '@praca' ? RR.miestoPrace[r.praca] || 'nastupiste' : b.miesto, text: b.text.replace('@praca', prac) }));
  return vysledok(blokRozvrhu(`rekrut:${r.id}`, null, () => doplnene, t), r.stanica);
}

// ---------- Prehľady ----------
// Kto je na stanici a kde (pre obrazovku stanice). Spoločníci hráčov sú tam, kde ich hráč.
function naStanicke(stanica, hracId) {
  const npc = require('./npc'), t = cas.teraz();
  const ludia = [];
  for (const n of data.npc) {
    if (npc.spolocnik(n.id)) continue;
    const v = teraz(n, t);
    if (v?.stanica === stanica) ludia.push({ id: n.id, meno: n.meno, portret: n.portret, ...v, pozna: hracId ? npc.poznana(hracId, n) : null });
  }
  const skupiny = {};
  for (const x of ludia) (skupiny[x.miesto.id] ||= { miesto: x.miesto, ludia: [] }).ludia.push(x);
  return Object.values(skupiny);
}
// Služba stanice (obchod / lekar / zberatel): je otvorené? Náhradník za mŕtvu postavu má otvorené vždy.
function sluzba(stanica, typ) {
  const n = data.npc.find(x => x.stanica === stanica && x.sluzba === typ);
  if (!n) return { otvorene: true };
  const v = teraz(n);
  if (!v) return { otvorene: true };
  const S = R().sluzby[typ] || R().sluzby.obchod;
  if (v.otvorene) return { otvorene: true, npc: n, v };
  return { otvorene: false, npc: n, v, priplatok: S.priplatok, vztah: v.spi ? S.vztahSpanok : 0 };
}

// Úprava DC tajných činov (pátranie, atentát) podľa dennej doby: spiaci cieľ je ľahší,
// nočná hliadka na stanici všetko sťaží. Vráti zmenu DC (záporná = ľahšie) a dôvody.
function upravaDc(stanica, kto) {
  const M = R().moc, h = cas.hodiny();
  let dc = 0; const dovody = [];
  const [typ, id] = (kto || '').split(':');
  const n = typ === 'npc' ? data.npcPodlaId[id] : null;
  if (n && teraz(n)?.spi) { dc -= M.cielSpi; dovody.push(`${n.meno} spí`); }
  if (h.noc && data.npc.some(x => { const v = teraz(x); return v?.stanica === stanica && v.typ === 'hliadka'; })) { dc -= M.nocnaHliadka; dovody.push('na stanici drží niekto nočnú hliadku'); }
  return { dc, dovody };
}

module.exports = { upravaDc, teraz, rekrut, naStanicke, sluzba, blokRozvrhu, najdiBlok, posun, hash };
