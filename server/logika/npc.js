// Unikátne NPC (zadanie „Unique NPC system“).
//
// Čo je SPOLOČNÉ pre všetkých hráčov (svet): stav postavy (živá, zranená, zmiznutá, mŕtva), kde je,
// nálada, kto ju naverboval a história sveta. Smrť je trvalá – NPC sa samo neobnoví (len správca hry).
// Čo má KAŽDÝ HRÁČ VLASTNÉ: vzťah k postave, čo si o ňom pamätá, odhalené tajomstvá a jej osobnú úlohu.
//
// Úrovne simulácie (zadanie §19):
//   - plná: keď hráč s postavou hovorí, dáva dar, plní úlohu (okamžite, v transakcii),
//   - štatistická: nálada sa pri každom načítaní dopočíta podľa uplynutého času (návrat k základu podľa stanice),
//     produkcia spoločníkov a mzdy sa dopočítajú za uplynulé hodiny (rovnako ako regenerácia životov).
// Server rozhoduje o všetkom; prehliadač dostane len to, čo hráč už objavil.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');
const inventar = require('./inventar');
const postava = require('./postava');

const P = () => data.npcPravidla;
const def = id => data.npcPodlaId[id];
const HODINA = 60;   // herných minút

// ---------- Stav postavy vo svete ----------
function stavNpc(id) {
  let r = db.prepare('SELECT * FROM npc_stav WHERE npc = ?').get(id);
  if (!r) {
    const n = def(id);
    db.prepare('INSERT OR IGNORE INTO npc_stav (npc, stanica, nalada, cas) VALUES (?, ?, ?, ?)').run(id, n.stanica, JSON.stringify(zakladNalady(n)), cas.teraz());
    r = db.prepare('SELECT * FROM npc_stav WHERE npc = ?').get(id);
  }
  r.nalada = JSON.parse(r.nalada);
  // Štatistická simulácia nálady: každú hodinu sa vráti o kus bližšie k základu.
  const hodin = cas.svetUplynulo(cas.teraz() - r.cas) / HODINA;   // nálada sa vracia v hernom čase
  if (hodin >= 1) {
    const z = zakladNalady(def(id)), krok = Math.floor(hodin) * P().nalada.navratZaHodinu;
    for (const k of Object.keys(z)) {
      const v = r.nalada[k] ?? z[k];
      r.nalada[k] = v > z[k] ? Math.max(z[k], v - krok) : Math.min(z[k], v + krok);
    }
    if (r.stav === 'zraneny' && r.zraneny_do <= cas.teraz()) r.stav = 'zivy';
    db.prepare('UPDATE npc_stav SET nalada = ?, cas = ?, stav = ? WHERE npc = ?').run(JSON.stringify(r.nalada), cas.teraz(), r.stav, id);
  }
  return r;
}
// Základ nálady závisí od stanice (slum je stresujúcejší) a od osobnosti.
function zakladNalady(n) {
  const z = { ...P().nalada.zaklad };
  const typ = n.stanica && data.stanicePodlaId[n.stanica]?.typ;
  if (typ === 'slum') { z.stres += 15; z.strach += 10; z.spokojnost -= 10; }
  if (typ === 'obytna') { z.spokojnost += 5; z.stres -= 5; }
  if (n.osobnost.some(o => /zlomen|vyčerpan/.test(o))) { z.stres += 20; z.moral -= 15; }
  // Nálada stanice: spokojnosť a bezpečnosť obyvateľstva sa prenesie aj na postavy.
  const h = n.stanica && require('./sprava').hodnotyBezPrepoctu(n.stanica);
  if (h) { z.spokojnost += Math.round((h.spokojnost - 50) / 4); if (h.bezpecnost < 40) { z.strach += 8; z.stres += 5; } }
  if (n.osobnost.some(o => /optimist|nadšen|dobrosrd/.test(o))) z.moral += 10;
  return z;
}
function zmenNaladu(id, zmeny) {
  const r = stavNpc(id);
  for (const [k, v] of Object.entries(zmeny)) r.nalada[k] = Math.max(0, Math.min(100, (r.nalada[k] ?? 50) + v));
  db.prepare('UPDATE npc_stav SET nalada = ? WHERE npc = ?').run(JSON.stringify(r.nalada), id);
}
const zije = id => !['mrtvy', 'zmizly'].includes(stavNpc(id).stav);

function historia(typ, npc, hracId, text) {
  db.prepare('INSERT INTO svet_historia (cas, typ, npc, hrac_id, text) VALUES (?, ?, ?, ?, ?)').run(cas.teraz(), typ, npc || null, hracId || null, text);
}

// ---------- Vzťahy ----------
const vztahRiadok = (hracId, id) => db.prepare('SELECT * FROM npc_vztahy WHERE hrac_id = ? AND npc = ?').get(hracId, id);
const hodnotaVztahu = (hracId, id) => vztahRiadok(hracId, id)?.hodnota ?? 0;
const urovenVztahu = h => [...P().vztahy].reverse().find(v => h >= v.od) || P().vztahy[0];
function stretni(hracId, id) {
  if (vztahRiadok(hracId, id)) return false;
  db.prepare('INSERT INTO npc_vztahy (hrac_id, npc, hodnota, stretnutie) VALUES (?, ?, ?, ?)').run(hracId, id, P().rozhovor.prveStretnutie, cas.teraz());
  return true;
}
// Zmení vzťah a zapamätá si dôvod (NPC si pamätá dôležité udalosti).
function zmenVztah(hracId, id, o, spomienka = null) {
  stretni(hracId, id);
  const r = vztahRiadok(hracId, id);
  const sp = JSON.parse(r.spomienky);
  if (spomienka) { sp.unshift({ cas: cas.teraz(), text: spomienka, zmena: o }); sp.length = Math.min(sp.length, 12); }
  db.prepare('UPDATE npc_vztahy SET hodnota = ?, spomienky = ? WHERE hrac_id = ? AND npc = ?').run(Math.max(-100, Math.min(100, r.hodnota + o)), JSON.stringify(sp), hracId, id);
}

// ---------- Čo hráč o postave vie ----------
const odomknuteTajomstva = (hracId, id) => new Set(db.prepare('SELECT tajomstvo FROM npc_tajomstva WHERE hrac_id = ? AND npc = ?').all(hracId, id).map(r => r.tajomstvo));
const poznaTajomstvo = (hracId, n, t, hodnota) => hodnota >= t.dovera || odomknuteTajomstva(hracId, n.id).has(t.id);

// Postava je hráčovi známa: stretol ju, alebo o nej počul od niekoho, koho pozná (vzťah v jej sieti).
function poznana(hracId, n) {
  if (vztahRiadok(hracId, n.id)) return 'stretnuta';
  const znami = db.prepare('SELECT npc FROM npc_vztahy WHERE hrac_id = ?').all(hracId).map(r => r.npc);
  if (znami.some(z => def(z)?.vztahy.some(v => v.npc === n.id))) return 'pocuta';
  return null;
}

// Aktuálna činnosť podľa denného režimu (pražský čas).
function rozvrhPrehlad(n) {
  const h = cas.hodiny(), RZ = data.rozvrhy;
  const den = d => (n.rezimDni?.[d] || n.rezim).slice().sort((a, b) => a.od - b.od).map(b => ({
    od: `${String(Math.floor(b.od)).padStart(2, '0')}:${b.od % 1 ? '30' : '00'}`, text: b.text, ikona: RZ.cinnosti[b.typ].ikona,
    miesto: b.kde ? `${(RZ.miesta[b.miesto] || RZ.miesta.mimo).nazov}, ${data.stanicePodlaId[b.kde].nazov}` : (RZ.miesta[b.miesto] || RZ.miesta.mimo).nazov }));
  const ine = Object.keys(n.rezimDni || {}).map(d => ({ den: cas.DNI[d - 1], bloky: den(d) }));
  return { dnes: cas.DNI[h.denTyzdna - 1], bloky: den(h.denTyzdna), ineDni: ine, chronotyp: n.chronotyp || null };
}
// Krok úlohy môže mať 'hodiny': [od, do] – splní sa len v tom hernom čase (napr. o polnoci pri kaplnke).
function vCase(k) {
  if (!k?.hodiny) return true;
  const [od, dok] = k.hodiny, h = cas.hodiny().hodina;
  return od <= dok ? h >= od && h < dok : h >= od || h < dok;
}
const textCasu = k => (k?.hodiny ? ` (len medzi ${k.hodiny[0]}:00 a ${k.hodiny[1]}:00)` : '');

// Čo postava práve robí – podľa denného rozvrhu (server/logika/den.js).
const cinnost = n => require('./den').teraz(n);

// ---------- Spoločníci ----------
const spolocnik = id => db.prepare('SELECT * FROM npc_spolocnici WHERE npc = ?').get(id);
const spolocnici = hracId => db.prepare('SELECT * FROM npc_spolocnici WHERE hrac_id = ? ORDER BY od').all(hracId);
// Kde postava práve je: spoločník je tam, kde jeho hráč.
function kdeJe(n, hracId) {
  const s = spolocnik(n.id);
  if (s) return db.prepare('SELECT stanica FROM postavy WHERE hrac_id = ?').get(s.hrac_id)?.stanica;
  return cinnost(n)?.stanica || null;   // podľa denného rozvrhu (v tuneli, na ceste alebo doma mimo stanice = nikde)
}

// Bonus spoločníka na prieskume (pridáva sa k bonusom postavy, rovnako ako výbava).
function bonusSpolocnika(hracId) {
  const s = db.prepare("SELECT * FROM npc_spolocnici WHERE hrac_id = ? AND praca = 'sprievod'").get(hracId);
  if (!s || stavNpc(s.npc).stav !== 'zivy') return s ? null : require('./rekruti').bonusSprievodu(hracId);   // bez unikátneho sprievodu môže ísť rekrut
  const sp = def(s.npc).specializacia;
  return spojEfekty(sp ? P().specializacie[sp].efekt : {}, require('./npcVybava').efektSprievodu('npc:' + s.npc));
}
// Spojí dva efekty (čísla sčíta, vnorené objekty ako kocka spojí).
function spojEfekty(a = {}, b = {}) {
  const e = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') e[k] = (e[k] || 0) + v;
    else if (v && typeof v === 'object') e[k] = spojEfekty(e[k], v);
    else e[k] = v;
  }
  return e;
}
const sprievod = hracId => db.prepare("SELECT npc FROM npc_spolocnici WHERE hrac_id = ? AND praca = 'sprievod'").get(hracId)?.npc || null;

// Pred prieskumom: odmietne spoločník ísť? (strach z dlhej cesty)
function odmietaPrieskum(hracId, dlzka) {
  const id = sprievod(hracId);
  if (!id) return null;
  const st = stavNpc(id);
  if (st.stav === 'zraneny') return `${def(id).meno} je zranený a nemôže ísť. Prideľ mu odpočinok.`;
  if (dlzka === 'dlhy' && st.nalada.strach > P().nalada.strachOdmietnutie) return `${def(id).meno} odmieta ísť na dlhý prieskum – bojí sa (strach ${st.nalada.strach}). Vezmi kratší alebo ho nechaj na stanici.`;
  return null;
}
// Po prieskume: výhra zlepší morálku, porážka zvýši strach a môže spoločníka zraniť.
function poPrieskume(hracId, stanica, miesto, koniecBoja) {
  // úlohy typu „preskúmaj miesto“
  for (const u of db.prepare("SELECT * FROM npc_ulohy WHERE hrac_id = ? AND stav = 'aktivna'").all(hracId)) {
    const k = def(u.npc).uloha.kroky[u.krok];
    if (k?.typ === 'preskumaj' && k.stanica === stanica && k.miesto === miesto && vCase(k)) posunKrok(hracId, u.npc, u.krok);
  }
  const id = sprievod(hracId);
  if (!id) return null;
  const S = P().spolocnik;
  const vyb = require('./npcVybava');
  if (koniecBoja) vyb.opotrebuj('npc:' + id);
  if (koniecBoja === 'prehra') {
    zmenNaladu(id, { strach: S.strachZaPorazku, moral: -10 });
    if (kocky.sanca(0.4 * vyb.nasobokZranenia('npc:' + id))) {   // brnenie chráni
      db.prepare("UPDATE npc_stav SET stav = 'zraneny', zraneny_do = ? WHERE npc = ?").run(cas.teraz() + cas.svetMinut(S.zranenieHodin * HODINA), id);
      zmenVztah(hracId, id, -3, 'Bol zranený, keď s tebou prehral boj.');
      return `${def(id).meno} bol v boji zranený.`;
    }
  } else if (koniecBoja === 'vyhra') zmenNaladu(id, { moral: S.moralZaVyhru, strach: -5 });
  return null;
}

// Vzdialená postava žije mimo staníc. Pri prieskume okolia jej domovskej stanice ju môžeš stretnúť doma –
// ak tam práve je (nie je na ceste ani na návšteve inej stanice).
function stretnutieDoma(hracId, stanica) {
  for (const n of data.npc.filter(x => x.vzdialeny && x.domovStanica === stanica && zije(x.id) && !spolocnik(x.id))) {
    const c = cinnost(n);
    if (!c || c.stanica || c.typ === 'cesta' || !kocky.sanca(data.rozvrhy.stretnutie.sanca)) continue;
    const novy = stretni(hracId, n.id);
    if (novy) postava.zapisDennik(hracId, `Pri prieskume si stretol: ${n.meno} (${n.povolanie}, ${n.domov}).`);
    return novy
      ? `V tme si narazil na postavu menom ${n.meno} – ${c.text}. Teraz už vieš, kto to je; v profile uvidíš, kedy chodí na stanice.`
      : `Znova si stretol postavu menom ${n.meno} – ${c.text}.`;
  }
  return null;
}

// Produkcia na pracovisku a mzdy – dopočíta sa za uplynulé hodiny (idempotentne, posúva časové značky).
function dopocitajPracu(hracId) {
  const vysledky = [];
  for (const s of spolocnici(hracId)) {
    const n = def(s.npc), t = cas.teraz();
    // mzda za celé uplynulé dni
    const dni = Math.floor(cas.uplynuloMinut(t - s.mzda_cas) / 1440);
    if (dni > 0) {
      const mzda = (n.verbovanie?.mzda || 0) * dni;
      const zaplatene = mzda ? db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(mzda, hracId, mzda).changes : 1;
      db.prepare('UPDATE npc_spolocnici SET mzda_cas = mzda_cas + ? WHERE npc = ?').run(cas.minut(dni * 1440), s.npc);
      if (!zaplatene) {
        zmenNaladu(s.npc, { spokojnost: -P().nalada.neplatenaMzda * dni });
        zmenVztah(hracId, s.npc, -5 * dni, 'Nedostal zaplatené.');
        if (stavNpc(s.npc).nalada.spokojnost < P().nalada.odchod) {
          db.prepare('DELETE FROM npc_spolocnici WHERE npc = ?').run(s.npc);
          db.prepare('UPDATE npc_stav SET stanica = ? WHERE npc = ?').run(n.stanica, s.npc);
          historia('odchod', s.npc, hracId, `${n.meno} odišiel od svojho zamestnávateľa – nedostával zaplatené.`);
          postava.zapisDennik(hracId, `${n.meno} od teba odišiel. Nemal si mu z čoho platiť.`);
          vysledky.push(`${n.meno} odišiel.`);
          continue;
        }
      }
    }
    // produkcia
    const prac = P().prace[s.praca];
    const hodin = Math.min(P().maxHodinProdukcie, cas.uplynuloMinut(t - s.produkcia_cas) / HODINA);
    if (hodin >= 1) {
      const zv = JSON.parse(s.zvysok);
      if (prac && stavNpc(s.npc).stav === 'zivy') {
        // Spokojný robí viac, zručný tiež; v dielni s náradím o 25 % viac.
        const skill = skillyNpc(n)[data.rekruti.praceZoSkillu[s.praca]] || 5;
        const ucinnost = (0.5 + stavNpc(s.npc).nalada.moral / 100) * (0.6 + skill / 12.5) * (s.praca === 'dielna' && require('./npcVybava').maNaradie('npc:' + s.npc) ? 1.25 : 1);
        for (const [id, zaHod] of Object.entries(prac.produkcia)) {
          const spolu = (zv[id] || 0) + zaHod * Math.floor(hodin) * ucinnost;
          const cele = Math.floor(spolu);
          zv[id] = spolu - cele;
          // Spoločník pracuje na domovskej stanici hráča – výrobky idú do skladu tam.
          if (cele > 0) inventar.pridaj(hracId, id, cele, 'sklad', 'bezne', { nalez: { kde: `vyrobil ${n.meno}` }, stanica: postava.nacitaj(hracId).obcan });
        }
      }
      db.prepare('UPDATE npc_spolocnici SET produkcia_cas = ?, zvysok = ? WHERE npc = ?').run(t, JSON.stringify(zv), s.npc);
    }
  }
  return vysledky;
}

// ---------- Akcie hráča ----------
function overPritomnost(p, id) {
  const n = def(id);
  if (!n) return { chyba: 'Takú postavu nepoznáš.' };
  const st = stavNpc(id);
  if (st.stav === 'mrtvy') return { chyba: `${n.meno} je mŕtvy.` };
  if (st.stav === 'zmizly') return { chyba: `${n.meno} zmizol. Nikto nevie kam.` };
  if (kdeJe(n, p.hrac_id) !== p.stanica) {
    const c = spolocnik(id) ? null : cinnost(n);
    if (n.vzdialeny && !c?.stanica) return { chyba: `${n.meno} žije mimo staníc (${n.domov}). Stretneš ho, keď príde na niektorú stanicu.` };
    return { chyba: `${n.meno} teraz nie je na tejto stanici${c && !c.stanica ? ` (${c.text})` : ''}.` };
  }
  return { n, st };
}

// Rozhovor: prvé stretnutie, denný bonus k vzťahu, téma (podľa dôvery), postup v úlohách typu „rozhovor“.
function rozhovor(p, id, temaId = null) {
  const o = overPritomnost(p, id);
  if (o.chyba) return o;
  const { n } = o;
  return db.transakcia(() => {
    const novy = stretni(p.hrac_id, id);
    const r = vztahRiadok(p.hrac_id, id);
    const R = P().rozhovor;
    // Denný cyklus: spiacu postavu zobudíš (horší vzťah), pri oddychu je zhovorčivejšia.
    const c = spolocnik(id) ? null : cinnost(n), RZ = data.rozvrhy.rozhovor;
    let uvod = '';
    if (c?.spi) { zmenVztah(p.hrac_id, id, RZ.spanokVztah); uvod = `Zobudil si ${n.pohlavie === 'žena' ? 'ju' : 'ho'}. `; }
    if (!novy && !c?.spi && cas.uplynuloMinut(cas.teraz() - r.rozhovor) >= R.denMinut && r.hodnota > -30) zmenVztah(p.hrac_id, id, R.denne + (c?.typ === 'oddych' ? RZ.oddychBonus : 0));
    db.prepare('UPDATE npc_vztahy SET rozhovor = ? WHERE hrac_id = ? AND npc = ?').run(cas.teraz(), p.hrac_id, id);
    if (novy) postava.zapisDennik(p.hrac_id, `Zoznámil si sa: ${n.meno} (${n.povolanie}, ${data.stanicePodlaId[n.stanica]?.nazov || n.domov}).`);
    // úlohy iných NPC, ktoré čakajú na rozhovor s touto postavou
    const posuny = [];
    for (const u of db.prepare("SELECT * FROM npc_ulohy WHERE hrac_id = ? AND stav = 'aktivna'").all(p.hrac_id)) {
      const k = def(u.npc).uloha.kroky[u.krok];
      if (k?.typ === 'rozhovor' && k.npc === id && vCase(k)) { posunKrok(p.hrac_id, u.npc, u.krok); posuny.push(def(u.npc).uloha.nazov); }
    }
    const h = hodnotaVztahu(p.hrac_id, id);
    let odpoved = null;
    if (temaId) {
      const t = n.dialog.temy.find(x => x.id === temaId);
      if (!t) return { chyba: 'O tomto sa nerozpráva.' };
      if (h < t.dovera) return { chyba: `${n.meno} sa s tebou o tom ešte nebaví.` };
      odpoved = t.odpoved;
    }
    const pozdrav = h < -10 ? n.dialog.pozdrav.nepriatel : h >= 30 ? n.dialog.pozdrav.priatel : n.dialog.pozdrav.neutral;
    return { ok: true, novy, odpoved, pozdrav: uvod + pozdrav, posuny, sprava: uvod + (odpoved || pozdrav) };
  });
}

// Dar: hodnota daru (podľa ceny a stavu) zlepší vzťah. Obľúbené veci viac. Raz za deň.
function daruj(p, id, predmetId) {
  const o = overPritomnost(p, id);
  if (o.chyba) return o;
  const { n } = o;
  const r = inventar.kusDb(p.hrac_id, predmetId);
  if (!r || r.miesto === 'vybava') return { chyba: 'Taký predmet nemáš (nasadené veci najprv zlož).' };
  stretni(p.hrac_id, id);
  const v = vztahRiadok(p.hrac_id, id), D = P().dar;
  if (cas.uplynuloMinut(cas.teraz() - v.dar) < D.denMinut) return { chyba: `${n.meno} od teba dnes už dar dostal.` };
  const d = inventar.def(r.definicia);
  const st = require('./loot').stavRiadku(r);
  let zisk = (d.cena * (st ? st.cena : 1)) / D.zaNaboj;
  if (n.obluba.kategorie.includes(d.kategoria)) zisk *= D.oblubenaKategoria;
  if (n.obluba.predmety.includes(d.id)) zisk *= D.oblubenyPredmet;
  zisk = Math.max(1, Math.min(D.max, Math.round(zisk)));
  return db.transakcia(() => {
    // Dar je jeho: vec prejde do jeho vecí (ten istý systém predmetov ako hráč).
    require('./npcVybava').zalozVybavu('npc:' + id);
    if (d.stack || r.mnozstvo > 1) {
      inventar.odoberRiadok(r, 1);
      db.prepare('INSERT INTO predmety (npc, definicia, miesto, kvalita, zivotnost, mnozstvo, stav) VALUES (?, ?, ?, ?, ?, 1, ?)').run('npc:' + id, r.definicia, 'batoh', r.kvalita, r.zivotnost, r.stav);
    } else db.prepare("UPDATE predmety SET hrac_id = NULL, npc = ?, miesto = 'batoh', slot = NULL WHERE id = ?").run('npc:' + id, r.id);
    db.prepare('UPDATE npc_vztahy SET dar = ? WHERE hrac_id = ? AND npc = ?').run(cas.teraz(), p.hrac_id, id);
    zmenVztah(p.hrac_id, id, zisk, n.obluba.predmety.includes(d.id) ? `Daroval mu ${d.nazov}. Presne to potreboval.` : null);
    zmenNaladu(id, { spokojnost: Math.ceil(zisk / 2) });
    const reakcia = n.obluba.predmety.includes(d.id) ? 'Je dojatý.' : zisk >= 8 ? 'Teší ho to.' : zisk <= 2 ? 'Prijme to zdvorilo.' : 'Poďakuje.';
    return { ok: true, sprava: `${n.meno}: ${reakcia} (vzťah +${zisk})` };
  });
}

// ---------- Úlohy ----------
const ulohaRiadok = (hracId, id) => db.prepare('SELECT * FROM npc_ulohy WHERE hrac_id = ? AND npc = ?').get(hracId, id);
function prijmiUlohu(p, id) {
  const o = overPritomnost(p, id);
  if (o.chyba) return o;
  const { n } = o;
  if (!n.uloha) return { chyba: `${n.meno} od teba nič nepotrebuje.` };
  if (ulohaRiadok(p.hrac_id, id)) return { chyba: 'Túto úlohu už máš.' };
  stretni(p.hrac_id, id);
  if (hodnotaVztahu(p.hrac_id, id) < (n.uloha.dovera || 0)) return { chyba: `${n.meno} ti ešte nedôveruje natoľko, aby ťa o niečo požiadal.` };
  db.prepare('INSERT INTO npc_ulohy (hrac_id, npc, cas) VALUES (?, ?, ?)').run(p.hrac_id, id, cas.teraz());
  postava.zapisDennik(p.hrac_id, `Nová úloha: ${n.uloha.nazov} (${n.meno}).`);
  return { ok: true, sprava: `Úloha prijatá: ${n.uloha.nazov}` };
}
// Posunie úlohu o krok, len ak je stále na očakávanom kroku (idempotentné).
function posunKrok(hracId, id, krok) {
  const ch = db.prepare("UPDATE npc_ulohy SET krok = krok + 1 WHERE hrac_id = ? AND npc = ? AND krok = ? AND stav = 'aktivna'").run(hracId, id, krok).changes;
  if (!ch) return;
  const n = def(id), u = ulohaRiadok(hracId, id);
  if (u.krok >= n.uloha.kroky.length) dokonciUlohu(hracId, id, n.uloha.odmena || {}, 'dobry');
}
function dokonciUlohu(hracId, id, efekty, koniec) {
  const n = def(id);
  const ch = db.prepare("UPDATE npc_ulohy SET stav = 'hotova', koniec = ? WHERE hrac_id = ? AND npc = ? AND stav = 'aktivna'").run(koniec, hracId, id).changes;
  if (!ch) return null;
  let sprava = aplikujEfekty(hracId, id, efekty);
  postava.zapisDennik(hracId, `Úloha splnená: ${n.uloha.nazov} (${n.meno}).`);
  // Pomoc obyvateľovi domovskej stanice zvyšuje vplyv v jej správe.
  const p = postava.nacitaj(hracId), V = data.sprava.pravidla.vplyv;
  if (n.stanica && p.obcan === n.stanica && koniec !== 'zly') {
    require('./sprava').pridajVplyv(hracId, n.stanica, V.zaUlohu, true);
    sprava = [sprava, `vplyv na stanici +${V.zaUlohu}`].filter(Boolean).join(', ');
  }
  return sprava;
}
// Následky: vzťahy, náboje, predmety, XP, reputácia, odomknuté tajomstvá, smrť a zmiznutie (pre celý svet), história.
function aplikujEfekty(hracId, zdroj, e) {
  const casti = [];
  for (const [id, o] of Object.entries(e.dovera || {})) { zmenVztah(hracId, id, o, `Úloha „${def(zdroj).uloha.nazov}“`); casti.push(`${def(id).meno}: vzťah ${o > 0 ? '+' : ''}${o}`); }
  if (e.naboje) {
    if (e.naboje > 0) db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(e.naboje, hracId);
    else db.prepare('UPDATE postavy SET naboje = MAX(0, naboje + ?) WHERE hrac_id = ?').run(e.naboje, hracId);
    casti.push(`${e.naboje > 0 ? '+' : ''}${e.naboje} 💰`);
  }
  for (const [id, k] of Object.entries(e.predmety || {})) { const kam = inventar.pridaj(hracId, id, k, 'sklad', 'bezne', { nalez: { kde: `odmena: ${def(zdroj).meno}` } }); casti.push(`${k}× ${inventar.def(id).nazov} (${kam === 'sklad' ? 'sklad' : 'batoh'})`); }
  for (const [id, k] of Object.entries(e.minPredmety || {})) minPredmet(hracId, id, k);
  if (e.xp) { postava.pridajXp(hracId, e.xp); casti.push(`+${e.xp} XP`); }
  for (const [f, o] of Object.entries(e.reputacia || {})) { require('./frakcie').zmenReputaciu(hracId, f, o); casti.push(`${data.frakciePodlaId[f].nazov}: reputácia ${o > 0 ? '+' : ''}${o}`); }
  // Vplyv na stanici (dôvera ľudí na konkrétnej stanici) – bez denného stropu, lebo je to odmena za úlohu.
  for (const [s, o] of Object.entries(e.vplyv || {})) { require('./sprava').pridajVplyv(hracId, s, o, true); casti.push(`vplyv ${data.stanicePodlaId[s].nazov} ${o > 0 ? '+' : ''}${o}`); }
  for (const [sk, o] of Object.entries(e.odmenaSkill || {})) {
    const p = postava.nacitaj(hracId);
    p.skilly[sk] = Math.min(data.skilly.max, (p.skilly[sk] || 0) + o);
    db.prepare('UPDATE postavy SET skilly = ? WHERE hrac_id = ?').run(JSON.stringify(p.skilly), hracId);
    casti.push(`+${o} ${data.skillyPodlaId[sk].nazov}`);
  }
  if (e.odomkni) { db.prepare('INSERT OR IGNORE INTO npc_tajomstva (hrac_id, npc, tajomstvo) VALUES (?, ?, ?)').run(hracId, e.odomkni.npc, e.odomkni.tajomstvo); casti.push(`odhalené tajomstvo: ${def(e.odomkni.npc).meno}`); }
  if (e.smrt) zabi(e.smrt, hracId, e.historia || `${def(e.smrt).meno} zomrel.`);
  if (e.zmizne) zmizni(e.zmizne, hracId, e.historia || `${def(e.zmizne).meno} zmizol.`);
  if (e.historia && !e.smrt && !e.zmizne) historia('uloha', zdroj, hracId, e.historia);
  return casti.join(', ');
}
function minPredmet(hracId, id, n) {
  const zo = Math.min(n, inventar.pocet(hracId, id, 'sklad'));
  if (zo) inventar.odoberStack(hracId, id, zo, 'sklad');
  if (n - zo) inventar.odoberStack(hracId, id, n - zo, 'batoh');
}
const mnozstvoVsade = (hracId, id) => inventar.pocet(hracId, id, 'sklad') + inventar.pocet(hracId, id, 'batoh');

// Smrť je trvalá a má následky: rodina a priatelia to nesú (nálada), úlohy s postavou zlyhajú, spoločník zmizne.
function zabi(id, hracId, text) {
  const n = def(id);
  if (stavNpc(id).stav === 'mrtvy') return;
  db.prepare("UPDATE npc_stav SET stav = 'mrtvy' WHERE npc = ?").run(id);
  db.prepare('DELETE FROM npc_spolocnici WHERE npc = ?').run(id);
  historia('smrt', id, hracId, text);
  for (const iny of data.npc) if (iny.vztahy.some(v => v.npc === id)) zmenNaladu(iny.id, { moral: -20, stres: 15 });
  zlyhajUlohySPostavou(id);
  if (n.stanica) require('./obyvatelia').doplnNastupcov(n.stanica);   // obchod či ošetrovňu prevezme obyvateľ stanice
}
function zmizni(id, hracId, text) {
  if (stavNpc(id).stav !== 'zivy' && stavNpc(id).stav !== 'zraneny') return;
  db.prepare("UPDATE npc_stav SET stav = 'zmizly' WHERE npc = ?").run(id);
  db.prepare('DELETE FROM npc_spolocnici WHERE npc = ?').run(id);
  historia('zmiznutie', id, hracId, text);
  zlyhajUlohySPostavou(id);
  const n = def(id);
  if (n.stanica) require('./obyvatelia').doplnNastupcov(n.stanica);
}
// Úloha zlyhá, ak jej zadávateľ zomrie, alebo ak čaká na rozhovor s mŕtvym.
function zlyhajUlohySPostavou(id) {
  db.prepare("UPDATE npc_ulohy SET stav = 'zlyhala', koniec = 'zly' WHERE npc = ? AND stav = 'aktivna'").run(id);
  for (const u of db.prepare("SELECT * FROM npc_ulohy WHERE stav = 'aktivna'").all()) {
    const k = def(u.npc).uloha.kroky[u.krok];
    if (k?.typ === 'rozhovor' && k.npc === id) db.prepare("UPDATE npc_ulohy SET stav = 'zlyhala', koniec = 'zly' WHERE hrac_id = ? AND npc = ?").run(u.hrac_id, u.npc);
  }
}

// Hráč sa pokúsi splniť aktuálny krok (odovzdať veci, zaplatiť, potvrdiť stanicu, vybrať možnosť).
function pokracujUlohu(p, id, volba = null) {
  const n = def(id);
  const u = ulohaRiadok(p.hrac_id, id);
  if (!n?.uloha || !u || u.stav !== 'aktivna') return { chyba: 'Takú rozpracovanú úlohu nemáš.' };
  const o = overPritomnost(p, id);
  const k = n.uloha.kroky[u.krok];
  if (!vCase(k)) return { chyba: `Tento krok sa dá splniť len v čase ${k.hodiny[0]}:00 – ${k.hodiny[1]}:00. Teraz je ${cas.hodiny().text}.` };
  return db.transakcia(() => {
    switch (k.typ) {
      case 'doniest': {
        if (o.chyba) return o;
        if (mnozstvoVsade(p.hrac_id, k.predmet) < k.pocet) return { chyba: `Treba ${k.pocet}× ${inventar.def(k.predmet).nazov} (v batohu alebo sklade).` };
        minPredmet(p.hrac_id, k.predmet, k.pocet);
        zmenVztah(p.hrac_id, id, 2);
        break;
      }
      case 'naboje': {
        if (o.chyba) return o;
        if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(k.pocet, p.hrac_id, k.pocet).changes) return { chyba: `Treba ${k.pocet} nábojov.` };
        break;
      }
      case 'nastanici':
        if (p.stanica !== k.stanica) return { chyba: `Musíš byť na stanici ${data.stanicePodlaId[k.stanica].nazov}.` };
        break;
      case 'preskumaj': return { chyba: `Prehľadaj miesto „${k.miesto}“ (${data.stanicePodlaId[k.stanica].nazov}). Krok sa splní sám po prieskume.` };
      case 'rozhovor': return { chyba: `Porozprávaj sa s postavou ${def(k.npc).meno}. Krok sa splní sám.` };
      case 'volba': {
        if (o.chyba) return o;
        const m = k.moznosti[Number(volba)];
        if (!m) return { chyba: 'Vyber si jednu z možností.' };
        for (const [pid, kolko] of Object.entries(m.vyzaduje || {})) if (mnozstvoVsade(p.hrac_id, pid) < kolko) return { chyba: `Na túto možnosť treba ${kolko}× ${inventar.def(pid).nazov}.` };
        if (m.efekty.naboje < 0 && p.naboje < -m.efekty.naboje) return { chyba: `Na túto možnosť treba ${-m.efekty.naboje} nábojov.` };
        const sprava = dokonciUlohu(p.hrac_id, id, m.efekty, m.koniec);
        return { ok: true, sprava: `${n.uloha.nazov}: ${m.text} ${sprava ? `(${sprava})` : ''}` };
      }
      default: return { chyba: 'Neznámy krok.' };
    }
    posunKrok(p.hrac_id, id, u.krok);
    const po = ulohaRiadok(p.hrac_id, id);
    return { ok: true, sprava: po.stav === 'hotova' ? `Úloha „${n.uloha.nazov}“ je splnená!` : 'Krok splnený.' };
  });
}

// ---------- Verbovanie a pridelenie práce ----------
function podmienkyVerbovania(p, n) {
  const v = n.verbovanie, chyby = [];
  if (!v) return ['nedá sa naverbovať'];
  const h = hodnotaVztahu(p.hrac_id, n.id);
  if (h < v.dovera) chyby.push(`vzťah aspoň ${v.dovera} (teraz ${h})`);
  if (v.naboje && p.naboje < v.naboje) chyby.push(`${v.naboje} nábojov`);
  for (const [id, min] of Object.entries(v.vyzaduje || {})) if (hodnotaVztahu(p.hrac_id, id) < min) chyby.push(`vzťah s postavou ${def(id).meno} aspoň ${min}`);
  for (const [f, min] of Object.entries(v.reputacia || {})) {
    const r = db.prepare('SELECT hodnota FROM reputacia WHERE hrac_id = ? AND frakcia = ?').get(p.hrac_id, f)?.hodnota || 0;
    if (r < min) chyby.push(`reputácia u ${data.frakciePodlaId[f].nazov} aspoň ${min}`);
  }
  for (const [s, min] of Object.entries(v.vplyv || {})) {
    const r = require('./sprava').vplyv(p.hrac_id, s);
    if (r < min) chyby.push(`vplyv na stanici ${data.stanicePodlaId[s].nazov} aspoň ${min}`);
  }
  if (v.uloha && ulohaRiadok(p.hrac_id, n.id)?.stav !== 'hotova') chyby.push('splnená jeho osobná úloha');
  if (n.frakcia) {
    const r = db.prepare('SELECT hodnota FROM reputacia WHERE hrac_id = ? AND frakcia = ?').get(p.hrac_id, n.frakcia)?.hodnota || 0;
    if (r < -20) chyby.push(`nesmieš byť nepriateľom frakcie ${data.frakciePodlaId[n.frakcia].nazov}`);
  }
  return chyby;
}
function naverbuj(p, id) {
  const o = overPritomnost(p, id);
  if (o.chyba) return o;
  const { n, st } = o;
  if (spolocnik(id)) return { chyba: spolocnik(id).hrac_id === p.hrac_id ? `${n.meno} už je s tebou.` : `${n.meno} už pracuje pre niekoho iného.` };
  if (spolocnici(p.hrac_id).length >= P().spolocnik.maxSpolocnikov) return { chyba: `Viac ako ${P().spolocnik.maxSpolocnikov} ľudí neuživíš.` };
  const chyby = podmienkyVerbovania(p, n);
  if (chyby.length) return { chyba: `${n.meno} zatiaľ odmieta. Treba: ${chyby.join(', ')}.` };
  if (st.nalada.moral < 25) return { chyba: `${n.meno} na to teraz nemá silu (morálka ${st.nalada.moral}).` };
  return db.transakcia(() => {
    if (n.verbovanie.naboje && !db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(n.verbovanie.naboje, p.hrac_id, n.verbovanie.naboje).changes) return { chyba: 'Nemáš dosť nábojov.' };
    const t = cas.teraz();
    const ok = db.prepare('INSERT OR IGNORE INTO npc_spolocnici (npc, hrac_id, praca, od, produkcia_cas, mzda_cas) VALUES (?, ?, ?, ?, ?, ?)').run(id, p.hrac_id, 'odpocinok', t, t, t).changes;
    if (!ok) return { chyba: `${n.meno} už pracuje pre niekoho iného.` };
    require('./npcVybava').zalozVybavu('npc:' + id);
    zmenVztah(p.hrac_id, id, 5, 'Pridal sa k tebe.');
    historia('verbovanie', id, p.hrac_id, `${n.meno} sa pridal k hráčovi ${p.meno}.`);
    postava.zapisDennik(p.hrac_id, `${n.meno} sa k tebe pridal.`);
    return { ok: true, sprava: `${n.meno} sa k tebe pridal. Prideľ mu prácu.` };
  });
}
function prirad(p, id, praca) {
  const s = spolocnik(id);
  if (!s || s.hrac_id !== p.hrac_id) return { chyba: 'Táto postava pre teba nepracuje.' };
  const n = def(id);
  if (praca === 'prepustit') {
    const vratene = require('./npcVybava').vratDary('npc:' + id, p.hrac_id);
    db.prepare('DELETE FROM npc_spolocnici WHERE npc = ?').run(id);
    db.prepare('UPDATE npc_stav SET stanica = ? WHERE npc = ?').run(n.stanica, id);
    zmenVztah(p.hrac_id, id, -5, 'Prepustil ho.');
    return { ok: true, sprava: `${n.meno} sa vrátil domov na stanicu ${data.stanicePodlaId[n.stanica].nazov}.${vratene ? ` Veci, ktoré si mu dal, sú v tvojom sklade (${vratene}).` : ''}` };
  }
  const povolene = ['odpocinok', 'sprievod', ...povolenePrace(n)];
  if (!povolene.includes(praca)) return { chyba: 'Na túto prácu sa nehodí.' };
  if (praca === 'sprievod' && db.prepare("SELECT 1 FROM npc_spolocnici WHERE hrac_id = ? AND praca = 'sprievod' AND npc != ?").get(p.hrac_id, id))
    db.prepare("UPDATE npc_spolocnici SET praca = 'odpocinok' WHERE hrac_id = ? AND praca = 'sprievod'").run(p.hrac_id);
  if (praca === 'sprievod') db.prepare("UPDATE rekruti SET praca = 'odpocinok' WHERE hrac_id = ? AND praca = 'sprievod' AND stav = 'najaty'").run(p.hrac_id);   // na výpravu ide len jeden
  dopocitajPracu(p.hrac_id);
  db.prepare('UPDATE npc_spolocnici SET praca = ?, produkcia_cas = ? WHERE npc = ?').run(praca, cas.teraz(), id);
  if (praca === 'odpocinok') zmenNaladu(id, { unava: -20, strach: -10 });
  return { ok: true, sprava: `${n.meno}: ${praca === 'sprievod' ? 'pôjde s tebou na prieskum' : praca === 'odpocinok' ? 'odpočíva' : P().prace[praca].nazov.toLowerCase()}.` };
}
const povolenePrace = n => [...new Set([P().pracePodlaSpecializacie[n.specializacia] || 'zber', 'zber'])];

// ---------- Prehľady pre prehliadač ----------
const KATEGORIE_KATALOGU = {
  politicke: n => /správca|predseda|vodkyňa|veľvyslan|velit/.test(n.povolanie) || n.dolezitost === 'klucova' && n.politika.vedenie !== 0,
  obchodnici: n => n.sluzba === 'obchod' || /obchod/.test(n.povolanie),
  remeselnici: n => /mechanik|zbrojár|technik|kartograf|elektr|strojvod|pestovateľ|kuchár/.test(n.povolanie),
  lekari: n => n.sluzba === 'lekar' || /lekár|felčiar|sanitár|liečiteľ/.test(n.povolanie),
  vojenske: n => ['bojovnik', 'strelec'].includes(n.specializacia) || /veliteľ|vojak/.test(n.povolanie),
};

function profil(p, n, plny = true) {
  const pozna = poznana(p.hrac_id, n);
  const st = stavNpc(n.id), v = vztahRiadok(p.hrac_id, n.id), h = v?.hodnota ?? 0;
  const S = spolocnik(n.id);
  const zaklad = {
    id: n.id, meno: n.meno, portret: n.portret, typ: pozna === 'stretnuta' ? n.typ : null, povolanie: n.povolanie,
    stanica: n.stanica ? data.stanicePodlaId[n.stanica].nazov : n.domov, stanicaId: n.stanica, vzdialeny: !!n.vzdialeny,
    frakcia: n.frakcia ? (({ id, nazov, hud }) => ({ id, nazov, hud }))(data.frakciePodlaId[n.frakcia]) : null,   // bez tajomstiev frakcie pozna, stav: st.stav,
    vztah: v ? { hodnota: h, ...urovenVztahu(h) } : { hodnota: 0, id: 'neznamy', nazov: 'Neznámy' },
    spolocnik: S ? (S.hrac_id === p.hrac_id ? { praca: S.praca, moj: true } : { moj: false }) : null,
    tu: kdeJe(n, p.hrac_id) === p.stanica && zije(n.id),
    cinnost: zije(n.id) && !S ? cinnost(n) : null,
    kategorie: Object.entries(KATEGORIE_KATALOGU).filter(([, f]) => f(n)).map(([k]) => k).concat(n.nepriatel ? ['nepriatelia'] : []),
    uloha: ulohaRiadok(p.hrac_id, n.id)?.stav || null,
    verbovatelny: !!n.verbovanie,
  };
  if (!plny) return zaklad;
  const Z = P().zivotopisDovera;
  const presne = h >= P().statistikyPresneOd;
  const moj = S?.hrac_id === p.hrac_id;
  // Osobný predmet uvidíš, keď je s tebou, alebo keď ti veľmi dôveruje – a dozvieš sa z neho časť príbehu.
  const osobny = require('./npcVybava').osobnyPredmet(n.id);
  const vidiOsobny = pozna === 'stretnuta' && osobny && (moj || h >= P().osobnyPredmetOd);
  if (vidiOsobny) pridajPoznatok(p.hrac_id, n.id, osobny.odhaluje, 'predmet');
  const poz = poznatky(p.hrac_id, n.id);
  const odhad = x => (x >= 16 ? 'výborný' : x >= 12 ? 'dobrý' : x >= 8 ? 'priemerný' : 'slabý');
  const u = ulohaRiadok(p.hrac_id, n.id);
  return {
    ...zaklad,
    vek: n.vek, pohlavie: n.pohlavie, vzhlad: n.vzhlad, znaky: n.znaky, hlas: n.hlas,
    narodenie: pozna === 'stretnuta' && h >= 10 ? n.narodenie : null,
    povolanieKedysi: pozna === 'stretnuta' && h >= 5 ? n.povolanieKedysi : null,
    osobnost: pozna === 'stretnuta' ? n.osobnost : null,
    silne: h >= 15 ? n.silne : null, slabe: h >= 35 ? n.slabe : null, strachy: h >= 45 ? n.strachy : null, tuzby: h >= 25 ? n.tuzby : null,
    moralka: h >= 20 ? n.moralka : null, politika: h >= 15 ? n.politika : null, viera: h >= 30 ? n.viera : null,
    zivotopis: Object.fromEntries(Object.entries(n.zivotopis).map(([k, t]) => [k, (pozna === 'stretnuta' && h >= Z[k]) || poz[k] ? t : null])),
    zivotopisZdroj: Object.fromEntries(Object.entries(n.zivotopis).map(([k]) => [k, pozna === 'stretnuta' && h >= Z[k] ? 'dovera' : poz[k] || null])),
    skilly: pozna === 'stretnuta' ? Object.entries(skillyNpc(n)).map(([id, x]) => ({ id, nazov: data.skillyPodlaId[id].nazov, hodnota: presne || moj ? x : null })) : [],
    vybava: pozna === 'stretnuta' ? require('./npcVybava').prehlad('npc:' + n.id, moj || h >= P().veciOd) : null,
    osobnyPredmet: vidiOsobny ? { nazov: osobny.nazov, ikona: osobny.ikona, popis: osobny.popis, pribeh: osobny.pribeh } : (osobny && pozna === 'stretnuta' ? { skryty: true, od: P().osobnyPredmetOd } : null),
    spravujem: moj,
    specializacia: n.specializacia ? { ...P().specializacie[n.specializacia], id: n.specializacia } : null,
    statistiky: Object.fromEntries(Object.entries(n.statistiky).map(([k, x]) => [k, pozna !== 'stretnuta' ? null : presne ? x : odhad(x)])),
    statistikyPresne: presne,
    nalada: S?.hrac_id === p.hrac_id || h >= 30 ? st.nalada : null,
    tajomstva: pozna === 'stretnuta' ? n.tajomstva.filter(t => poznaTajomstvo(p.hrac_id, n, t, h)).map(t => ({ id: t.id, text: t.text })) : [],
    skrytychTajomstiev: n.tajomstva.filter(t => !poznaTajomstvo(p.hrac_id, n, t, h)).length,
    vztahy: pozna === 'stretnuta' && h >= 10 ? n.vztahy.map(x => ({ ...x, meno: def(x.npc).meno, stav: stavNpc(x.npc).stav })) : [],
    spomienky: v ? JSON.parse(v.spomienky) : [],
    // Zvyčajný deň postavy (dnešný rozvrh) – vieš ho, keď ste sa stretli. Pomáha nájsť ju v správny čas.
    rozvrh: pozna === 'stretnuta' ? rozvrhPrehlad(n) : null,
    temy: pozna === 'stretnuta' ? n.dialog.temy.map(t => ({ id: t.id, otazka: t.otazka, dostupna: h >= t.dovera })) : [],
    uloha: n.uloha ? {
      nazov: n.uloha.nazov, popis: h >= (n.uloha.dovera || 0) || u ? n.uloha.popis : null, potrebnaDovera: n.uloha.dovera || 0,
      stav: u?.stav || null, koniec: u?.koniec || null, krok: u?.krok ?? null,
      kroky: u ? n.uloha.kroky.slice(0, Math.min(n.uloha.kroky.length, u.krok + 1)).map((k, i) => ({
        text: k.text + textCasu(k), hotovo: i < u.krok || u.stav !== 'aktivna', typ: k.typ,
        moznosti: k.typ === 'volba' && i === u.krok && u.stav === 'aktivna' ? k.moznosti.map((m, j) => ({ index: j, text: m.text })) : null,
        pocet: k.typ === 'doniest' ? { mas: mnozstvoVsade(p.hrac_id, k.predmet), treba: k.pocet } : null,
      })) : [],
    } : null,
    verbovanie: n.verbovanie && !S ? { podmienka: n.verbovanie.podmienka, chyby: podmienkyVerbovania(p, n), mzda: n.verbovanie.mzda, naboje: n.verbovanie.naboje } : null,
    prace: S?.hrac_id === p.hrac_id ? povolenePrace(n).map(id => ({ id, nazov: P().prace[id].nazov })) : null,
    obluba: h >= 20 ? { kategorie: n.obluba.kategorie, predmety: n.obluba.predmety.map(id => inventar.def(id).nazov) } : null,
    sluzba: n.sluzba || null,
  };
}

// Schopnosti unikátnej postavy v tom istom tvare ako hráč a rekruti (skilly 1–10), odvodené z jej štatistík (1–20).
const SKILLY_ZO_STATISTIK = { boj_zblizka: 'boj', strelba: 'boj', technika: 'technika', medicina: 'medicina',
  obchod: 'obchod', vyjednavanie: 'vyjednavanie', zakradanie: 'zakradanie', prezitie: 'prezitie', vsimavost: 'vsimavost' };
function skillyNpc(n) {
  const s = {};
  for (const [sk, st] of Object.entries(SKILLY_ZO_STATISTIK)) s[sk] = Math.max(1, Math.min(10, Math.round(n.statistiky[st] / 2)));
  if (n.specializacia === 'strelec') s.strelba = Math.min(10, s.strelba + 2);
  if (n.specializacia === 'pestovatel') s.prezitie = Math.min(10, s.prezitie + 2);
  if (n.specializacia === 'kuchar') s.technika = Math.min(10, Math.max(s.technika, Math.round(n.statistiky.remeslo / 2)) + 2);
  s.technika = Math.max(s.technika, Math.min(10, Math.round(n.statistiky.remeslo / 2)));   // remeslo sa počíta do techniky
  return s;
}

// ---------- Príbeh inými cestami: klebety a osobné predmety ----------
const poznatky = (hracId, npc) => Object.fromEntries(db.prepare('SELECT diel, zdroj FROM npc_poznatky WHERE hrac_id = ? AND npc = ?').all(hracId, npc).map(r => [r.diel, r.zdroj]));
const pridajPoznatok = (hracId, npc, diel, zdroj) => db.prepare('INSERT OR IGNORE INTO npc_poznatky VALUES (?, ?, ?, ?, ?)').run(hracId, npc, diel, zdroj, cas.teraz());
// Klebety: obyvateľ stanice za pár nábojov (drink) prezradí kus príbehu niektorej postavy zo stanice, ktorý ešte nepoznáš.
// Večer v krčme sa klebetí ľahšie: keď tam niekto sedí, pohárik vyjde lacnejšie.
function cenaKlebiet(stanica) {
  const K = P().klebety, krcma = require('./den').naStanicke(stanica).some(g => g.miesto.id === 'krcma');
  return Math.max(1, K.cena - (krcma ? data.rozvrhy.klebety.zlavaKrcma : 0));
}
function klebety(p) {
  const K = P().klebety, kl = `klebety:${p.hrac_id}:${p.stanica}`;
  const posledne = db.prepare('SELECT cas FROM udrzba WHERE kluc = ?').get(kl)?.cas;
  if (posledne && cas.teraz() - posledne < cas.minut(K.hodin * 60)) return { chyba: `Ľudia už povedali, čo vedeli. Skús to o ${Math.ceil((posledne + cas.minut(K.hodin * 60) - cas.teraz()) / cas.minut(60))} h.` };
  const Z = P().zivotopisDovera;
  const moznosti = [];
  // Len to, čo by ti postava sama ešte nepovedala (kvôli nízkej dôvere).
  for (const n of data.npc.filter(x => x.stanica === p.stanica)) {
    const h = hodnotaVztahu(p.hrac_id, n.id), poz = poznatky(p.hrac_id, n.id);
    for (const [k, t] of Object.entries(n.zivotopis)) if (h < Z[k] && !poz[k] && !K.nikdy.includes(k)) moznosti.push({ n, k, t });
  }
  return db.transakcia(() => {
    const cena = cenaKlebiet(p.stanica);
    if (!db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(cena, p.hrac_id, cena).changes) return { chyba: `Za pohárik pre klebetníkov treba ${cena} 💰.` };
    db.prepare('INSERT INTO udrzba VALUES (?, ?) ON CONFLICT (kluc) DO UPDATE SET cas = excluded.cas').run(kl, cas.teraz());
    // Klebety o bežných obyvateľoch stanice: ich tajomstvá (keď o hlavných postavách nie je čo nové, alebo občas).
    const O = require('./obyvatelia'), obyv = O.obyvatelia(p.stanica);
    const zname = new Set(db.prepare("SELECT npc FROM npc_poznatky WHERE hrac_id = ? AND npc LIKE 'obyv:%'").all(p.hrac_id).map(r => r.npc));
    const tajne = obyv.filter(o => !zname.has(O.kluc(o)));
    const rozpravac = ciel => { const ini = obyv.filter(o => o !== ciel); return ini.length ? ini[kocky.medzi([0, ini.length - 1])].meno : 'Niekto pri ohni'; };
    if (tajne.length && (!moznosti.length || kocky.sanca(0.3))) {
      const o = tajne[kocky.medzi([0, tajne.length - 1])];
      db.prepare('INSERT OR IGNORE INTO npc_poznatky VALUES (?, ?, ?, ?, ?)').run(p.hrac_id, O.kluc(o), 'tajomstvo', 'klebety', cas.teraz());
      return { ok: true, sprava: `${rozpravac(o)} sa nakloní: „Vidíš tam ${o.meno}? Vraj… ${o.tajomstvo.charAt(0).toLowerCase()}${o.tajomstvo.slice(1)}“`, obyvatel: o.id };
    }
    if (!moznosti.length) return { ok: true, sprava: 'Ľudia opakujú len to, čo už vieš.' };
    const x = moznosti[kocky.medzi([0, moznosti.length - 1])];
    pridajPoznatok(p.hrac_id, x.n.id, x.k, 'klebety');
    return { ok: true, sprava: `${rozpravac(null)} sa nakloní: „Poznáš ${x.n.meno}? Vraj… ${x.t}“`, npc: x.n.id };
  });
}

// Katalóg: postavy, ktoré hráč pozná (stretol alebo o nich počul), plus kto je práve na stanici.
function katalog(p) {
  db.transakcia(() => dopocitajPracu(p.hrac_id));
  const znami = data.npc.filter(n => poznana(p.hrac_id, n) || (kdeJe(n, p.hrac_id) === p.stanica && zije(n.id)));
  return {
    postavy: znami.map(n => profil(p, n, false)),
    neznamych: data.npc.length - znami.length,
    historia: db.prepare('SELECT * FROM svet_historia ORDER BY id DESC LIMIT 20').all().map(h => ({ cas: h.cas, typ: h.typ, text: h.text })),
    spolocnici: spolocnici(p.hrac_id).map(s => ({ id: s.npc, meno: def(s.npc).meno, praca: s.praca, stav: stavNpc(s.npc).stav })),
  };
}

function detail(p, id) {
  const n = def(id);
  if (!n) return { chyba: 'Takú postavu nepoznáš.' };
  if (!poznana(p.hrac_id, n) && !(kdeJe(n, p.hrac_id) === p.stanica)) return { chyba: 'O tejto postave ešte nič nevieš.' };
  return { ok: true, profil: profil(p, n, true) };
}

module.exports = {
  stavNpc, zmenNaladu, zije, historia, hodnotaVztahu, urovenVztahu, zmenVztah, stretni, cinnost, poznana,
  rozhovor, daruj, prijmiUlohu, pokracujUlohu, naverbuj, prirad, podmienkyVerbovania,
  bonusSpolocnika, spojEfekty, skillyNpc, klebety, poznatky, odmietaPrieskum, poPrieskume, dopocitajPracu, sprievod, spolocnici,
  zabi, zmizni, katalog, detail, profil, aplikujEfekty, spolocnik, kdeJe, cenaKlebiet, stretnutieDoma, vCase,
};
