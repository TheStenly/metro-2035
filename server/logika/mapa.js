// Mapa metra a mriežka staníc.
//  - vlastné značky hráča na mape (vidí ich len on, uložené pri postave),
//  - vrstvy mapy: čo je na ktorej stanici (obchod, lekár, dielňa, hlavné sídlo frakcie, opustená, tvoj domov…),
//  - mriežka stanice: ktoré priestory má stanica (miestnosti) a kde stoja stavby; poloha stavby sa dá zmeniť.
// Rozloženie mriežky počíta spoločný modul public/js/spolocne/stanica-mriezka.mjs (rovnako prehliadač aj server).

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const M = require('../../public/js/spolocne/stanica-mriezka.mjs');

// ---------- Značky hráča ----------
const IKONY = ['📍', '⭐', '⚠', '💀', '💰', '🍄', '💧', '☢', '🔧', '🏕', '❓', '🚫'];
const MAX_ZNACIEK = 60, MAX_TEXT = 80;
const znacky = hracId => db.prepare('SELECT id, x, y, ikona, text FROM mapa_znacky WHERE hrac_id = ? ORDER BY id').all(hracId);
function pridajZnacku(hracId, { x, y, ikona, text }) {
  x = Number(x); y = Number(y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > data.mapa.sirka || y > data.mapa.vyska) return { chyba: 'Značka je mimo mapy.' };
  if (!IKONY.includes(ikona)) return { chyba: 'Neznáma ikona značky.' };
  text = String(text || '').trim().slice(0, MAX_TEXT);
  if (db.prepare('SELECT COUNT(*) n FROM mapa_znacky WHERE hrac_id = ?').get(hracId).n >= MAX_ZNACIEK) return { chyba: `Viac ako ${MAX_ZNACIEK} značiek sa na mapu nezmestí. Niektoré zmaž.` };
  const id = db.prepare('INSERT INTO mapa_znacky (hrac_id, x, y, ikona, text, vytvorene) VALUES (?, ?, ?, ?, ?, ?)').run(hracId, Math.round(x), Math.round(y), ikona, text, cas.teraz()).lastInsertRowid;
  return { ok: true, id: Number(id), sprava: 'Značka pridaná.' };
}
function upravZnacku(hracId, id, { ikona, text }) {
  if (ikona !== undefined && !IKONY.includes(ikona)) return { chyba: 'Neznáma ikona značky.' };
  const r = db.prepare('SELECT * FROM mapa_znacky WHERE id = ? AND hrac_id = ?').get(Number(id), hracId);
  if (!r) return { chyba: 'Taká značka nie je.' };
  db.prepare('UPDATE mapa_znacky SET ikona = ?, text = ? WHERE id = ?').run(ikona ?? r.ikona, text === undefined ? r.text : String(text).trim().slice(0, MAX_TEXT), r.id);
  return { ok: true, sprava: 'Značka upravená.' };
}
function zmazZnacku(hracId, id) {
  const ok = db.prepare('DELETE FROM mapa_znacky WHERE id = ? AND hrac_id = ?').run(Number(id), hracId).changes;
  return ok ? { ok: true, sprava: 'Značka zmazaná.' } : { chyba: 'Taká značka nie je.' };
}

// ---------- Čo je na ktorej stanici (vrstvy mapy) ----------
function vrstvy(p) {
  const out = {};
  const hlavne = Object.fromEntries(data.frakcie.filter(f => f.hlavnaStanica).map(f => [f.hlavnaStanica, f]));
  for (const id of Object.keys(data.mapa.stanice)) {
    const s = data.stanicePodlaId[id], z = [];
    if (hlavne[id]) z.push({ typ: 'frakcia', ikona: hlavne[id].hud?.ikona || '⚑', text: `Hlavné sídlo: ${hlavne[id].nazov}` });
    if (p.obcan === id) z.push({ typ: 'domov', ikona: '🏠', text: 'Tvoj domov (si tu občan)' });
    if (s.obchodnik) z.push({ typ: 'obchod', ikona: '🛒', text: 'Obchod' });
    if (s.lekar) z.push({ typ: 'lekar', ikona: '🩺', text: 'Ošetrovňa' });
    if (s.dielna) z.push({ typ: 'dielna', ikona: '🛠', text: 'Dielňa' });
    if (s.kostra && !s.obchodnik) z.push({ typ: 'opustena', ikona: '🏚', text: 'Opustená stanica' });
    const anomalie = (s.prieskum?.miesta || []).filter(m => m.anomalia).map(m => data.zonyPodlaId[m.anomalia]?.nazov).filter(Boolean);
    if (anomalie.length) z.push({ typ: 'anomalia', ikona: '☢', text: `Anomálie: ${anomalie.join(', ')}` });
    out[id] = z;
  }
  return out;
}

// ---------- Mriežka stanice ----------
const ZAKLAD = ['krcma', 'kancelaria', 'ubytovna', 'vyvarovna', 'sklad'];
const izbyCache = {};
// Priestory frakcií na stanici: sídlo (hlavná stanica frakcie), zastúpenie (územie frakcie), kontakt (žije tu jej človek).
function priestoryFrakcii(stanicaId) {
  const out = [], vladne = require('./frakcieRast').frakciaStanice(stanicaId);
  if (vladne) out.push({ id: `frakcia:${vladne.id}`, frakcia: vladne.id, typ: vladne.hlavnaStanica === stanicaId ? 'sidlo' : 'zastupenie' });
  for (const n of data.npc.filter(x => x.stanica === stanicaId && x.frakcia && data.frakciePodlaId[x.frakcia])) {
    if (!out.some(o => o.frakcia === n.frakcia)) out.push({ id: `frakcia:${n.frakcia}`, frakcia: n.frakcia, typ: 'kontakt' });
  }
  return out.slice(0, 3);
}
const TYPY_PRIESTOROV = { sidlo: ['Sídlo', '🏛'], zastupenie: ['Zastúpenie', '🏴'], kontakt: ['Kontakt', '✉'] };
function popisPriestoru(p) {
  const f = data.frakciePodlaId[p.frakcia], [t] = TYPY_PRIESTOROV[p.typ];
  return { nazov: `${t}: ${f.nazov}`, ikona: f.hud?.ikona || TYPY_PRIESTOROV[p.typ][1], frakcia: f.id, typ: p.typ, farba: f.hud?.farba || null };
}
// Priestory stanice: služby, priestory frakcií, bežné priestory a tie, kam chodia jej postavy (podľa rozvrhov). Najviac 10.
function izby(stanicaId) {
  const zaklad = zakladneIzby(stanicaId), frakcie = priestoryFrakcii(stanicaId).map(p => p.id);
  const sluzby = zaklad.filter(id => ['trh', 'osetrovna', 'dielna'].includes(id)), ostatne = zaklad.filter(id => !sluzby.includes(id));
  return [...sluzby, ...frakcie, ...ostatne].slice(0, 10);
}
function zakladneIzby(stanicaId) {
  if (izbyCache[stanicaId]) return izbyCache[stanicaId];
  const s = data.stanicePodlaId[stanicaId], miesta = data.rozvrhy.miesta;
  const zoznam = [];
  const pridaj = id => { if (miesta[id] && !zoznam.includes(id) && !['nastupiste', 'kolajisko', 'hliadka', 'tunel', 'mimo'].includes(id)) zoznam.push(id); };
  if (s.obchodnik) pridaj('trh');
  if (s.lekar) pridaj('osetrovna');
  if (s.dielna) pridaj('dielna');
  ZAKLAD.forEach(pridaj);
  for (const n of data.npc.filter(x => x.stanica === stanicaId)) for (const b of [...(n.rezim || []), ...Object.values(n.rezimDni || {}).flat()]) pridaj(b.miesto);
  return (izbyCache[stanicaId] = zoznam.slice(0, 10));
}
const mriezka = stanicaId => M.rozlozenie(stanicaId, izby(stanicaId));
// Stavby stanice na mriežke (postavené alebo rozostavané). Bez uloženej polohy stoja na predvolenom mieste.
function stavbyNaMriezke(stanicaId) {
  const riadky = db.prepare('SELECT * FROM sprava_stavby WHERE stanica = ? AND (uroven > 0 OR stavia_do > 0)').all(stanicaId);
  const S = data.sprava.stavby;
  return riadky.map(r => {
    const d = S.find(x => x.id === r.stavba);
    if (!d) return null;
    const [dx, dy] = M.MIESTA_STAVIEB[S.indexOf(d) % M.MIESTA_STAVIEB.length];
    return { id: d.id, nazov: d.nazov, ikona: d.ikona, uroven: r.uroven, stavia: r.stavia_do > 0, x: r.x >= 0 ? r.x : dx, y: r.y >= 0 ? r.y : dy };
  }).filter(Boolean);
}
// Hráč s právom stavať presunie stavbu na iné voľné miesto nástupišťa.
function umiestni(p, stavbaId, x, y) {
  const stanica = p.stanica;
  if (p.obcan !== stanica || !require('./sprava').smie(p, stanica, 'stavba')) return { chyba: 'Stavby na stanici rozmiestňuje vodca, zástupca alebo správca ekonomiky.' };
  x = Number(x); y = Number(y);
  const stavby = stavbyNaMriezke(stanica), s = stavby.find(v => v.id === stavbaId);
  if (!s) return { chyba: 'Táto stavba na stanici nestojí.' };
  const obsadene = new Set(stavby.filter(v => v.id !== stavbaId).map(v => `${v.x},${v.y}`));
  if (!Number.isInteger(x) || !Number.isInteger(y) || !M.miestoNaStavbu(mriezka(stanica), x, y, obsadene)) return { chyba: 'Sem sa stavba nezmestí (len voľné nástupište mimo miestností a stĺpov).' };
  db.prepare('UPDATE sprava_stavby SET x = ?, y = ? WHERE stanica = ? AND stavba = ?').run(x, y, stanica, stavbaId);
  return { ok: true, sprava: `${s.nazov}: presunuté.` };
}
function prehladMriezky(p) {
  return { izby: izby(p.stanica), stavby: stavbyNaMriezke(p.stanica),
    mozeStavat: p.obcan === p.stanica && require('./sprava').smie(p, p.stanica, 'stavba'),
    miesta: { ...data.rozvrhy.miesta, ...Object.fromEntries(priestoryFrakcii(p.stanica).map(x => [x.id, popisPriestoru(x)])) },
    frakcie: Object.fromEntries(priestoryFrakcii(p.stanica).map(x => [x.id, require('./frakcie').priestor(p, x.frakcia)])) };
}

module.exports = { priestoryFrakcii, IKONY, znacky, pridajZnacku, upravZnacku, zmazZnacku, vrstvy, izby, umiestni, prehladMriezky, stavbyNaMriezke };
