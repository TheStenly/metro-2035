// Skrýše hráča na staniciach. Veci v sklade (predmety.miesto = 'sklad') ležia na konkrétnej stanici (predmety.stanica)
// a dajú sa použiť len tam (výroba, obchod, úlohy NPC). Koľko sa tam zmestí (kg), dávajú skrýše hráča na tej stanici:
//   - občan stanice má sklad zadarmo (pravidla/skryse.json → clen),
//   - obývaná stanica: bedňa za barom alebo skrinka v umyvárňach (ak ich stanica postavila – stavba 'umyvarne';
//     lepšie umyvárne = väčšia skrinka). Cenu a spôsob platby (jednorazovo / nájom) si určuje stanica,
//   - prázdna stanica: hráč si postaví vlastnú bedňu (dá sa vylepšiť), ktorú mu ale niekto môže vykradnúť.
// Bar ponúka aj nocľah (oddych za poplatok). Peniaze idú do pokladnice stanice.

const db = require('../db');
const data = require('../data');
const cas = require('./cas');
const kocky = require('./kocky');
const postava = require('./postava');
const inventar = () => require('./inventar');
const sprava = () => require('./sprava');
const K = () => data.skryse;

const obyvana = stanica => !!sprava().konfig(stanica);
const nazovSt = id => data.stanicePodlaId[id]?.nazov || id;
const DEN = () => cas.svetMinut(1440);   // herný deň v milisekundách
const riadkySkrys = (hracId, stanica) => db.prepare('SELECT * FROM skryse WHERE hrac_id = ? AND stanica = ? ORDER BY id').all(hracId, stanica);
const aktivna = (s, t = cas.teraz()) => s.plati_do === null || s.plati_do > t;

// Na ktorej stanici hráč práve je (null = v tuneli: cesta alebo výprava).
function tuStanica(hracId) {
  const p = postava.nacitaj(hracId);
  if (!p) return null;
  if (require('./cesta').aktivna(hracId)) return null;
  const pr = require('./prieskum').aktivna(hracId);
  if (pr && pr.stav !== 'prebieha') return null;
  return p.stanica;
}

// Veľkosť skrinky v umyvárňach = súčet efektu skrinkyKg za postavené úrovne stavby.
function skrinkyKg(stanica) {
  const S = data.sprava.stavbyPodlaId[K().umyvaren.stavba];
  const u = db.prepare('SELECT uroven FROM sprava_stavby WHERE stanica = ? AND stavba = ?').get(stanica, S.id)?.uroven || 0;
  return S.urovne.slice(0, u).reduce((s, x) => s + (x.efekty.skrinkyKg || 0), 0);
}
// Ako stanica prenajíma (bar, umyvaren) a koľko stojí nocľah. Bez nastavenia platí predvolené.
function ponuka(stanica, typ) {
  const r = db.prepare('SELECT platba, cena FROM skryse_ponuky WHERE stanica = ? AND typ = ?').get(stanica, typ);
  const pred = typ === 'nocleh' ? { platba: 'jednorazovo', ...K().nocleh.predvolene } : K()[typ].predvolene;
  return r ? { platba: r.platba, cena: r.cena } : { ...pred };
}
// Kg jednej skrýše.
function kgSkryse(s) {
  if (s.typ === 'bar') return K().bar.kg;
  if (s.typ === 'umyvaren') return skrinkyKg(s.stanica);
  return K().bedna.urovne[s.uroven - 1].kg;
}
const nazovSkryse = s => (s.typ === 'bedna' ? K().bedna.urovne[s.uroven - 1].nazov : K()[s.typ].nazov);
const ikonaSkryse = s => (s.typ === 'bedna' ? K().bedna.urovne[s.uroven - 1].ikona : K()[s.typ].ikona);

// Koľko kg má hráč na stanici k dispozícii a z čoho.
function kapacita(hracId, stanica) {
  const p = postava.nacitaj(hracId), t = cas.teraz(), zdroje = [];
  if (p.obcan === stanica && obyvana(stanica)) zdroje.push({ typ: 'clen', nazov: 'Sklad občana', ikona: '🏠', kg: K().clen.kg, platiDo: null, aktivna: true });
  for (const s of riadkySkrys(hracId, stanica)) zdroje.push({ id: s.id, typ: s.typ, uroven: s.uroven, nazov: nazovSkryse(s), ikona: ikonaSkryse(s), kg: kgSkryse(s), platiDo: s.plati_do, aktivna: aktivna(s, t) });
  const kg = zdroje.filter(z => z.aktivna).reduce((a, z) => a + z.kg, 0);
  // Zamknuté: žiadna platná skrýša, ale nájom tu bol (vypršal) – k veciam sa nedostaneš, kým nedoplatíš.
  const zamknute = kg === 0 && zdroje.some(z => !z.aktivna);
  return { kg, zdroje, zamknute };
}
const zamknute = (hracId, stanica) => kapacita(hracId, stanica).zamknute;
// Váha vecí v sklade na stanici.
const uzite = (hracId, stanica) => Math.round(db.prepare("SELECT definicia, mnozstvo FROM predmety WHERE hrac_id = ? AND miesto = 'sklad' AND stanica = ?").all(hracId, stanica)
  .reduce((s, r) => s + (inventar().def(r.definicia)?.vaha || 0) * r.mnozstvo, 0) * 10) / 10;

// ---------- Spoločné s úkrytom v tuneli ----------
// Vykradnutie: za každý herný deň bez návštevy šanca 'sanca'; zlodej zoberie 'podiel' vecí. Vráti { predmet: počet } alebo null.
function lupez(riadky, dni, sanca, podiel) {
  if (dni <= 0) return null;
  let vykradnute = false;
  for (let i = 0; i < Math.min(dni, 30); i++) if (kocky.sanca(sanca)) { vykradnute = true; break; }
  if (!vykradnute) return null;
  const zobrali = {};
  for (const r of riadky) {
    const n = inventar().def(r.definicia).stack ? Math.floor(r.mnozstvo * podiel) : (kocky.sanca(podiel) ? r.mnozstvo : 0);
    if (n > 0) { inventar().odoberRiadok(r, n); zobrali[r.definicia] = (zobrali[r.definicia] || 0) + n; }
  }
  return zobrali;
}
const textZobrali = z => Object.entries(z).map(([id, n]) => `${inventar().def(id).nazov}${n > 1 ? ` ×${n}` : ''}`).join(', ');

// Pri príchode na stanicu / otvorení skladu: vykradnutá bedňa, zhabané veci po dlho nezaplatenom nájme.
function navsteva(hracId, stanica = tuStanica(hracId)) {
  if (!stanica) return [];
  const spravy = [], t = cas.teraz();
  return db.transakcia(() => {
    for (const s of riadkySkrys(hracId, stanica)) {
      if (s.typ === 'bedna') {
        const dni = Math.floor(cas.svetUplynulo(t - s.navsteva) / 1440);
        db.prepare('UPDATE skryse SET navsteva = ? WHERE id = ?').run(t, s.id);
        const u = K().bedna.urovne[s.uroven - 1];
        const z = obyvana(stanica) ? null : lupez(db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'sklad' AND stanica = ?").all(hracId, stanica), dni, K().lupez.sancaZaDen * (1 - u.ochrana / 100), K().lupez.podiel);
        if (z) {
          const text = Object.keys(z).length ? `Niekto ti vykradol bedňu na stanici ${nazovSt(stanica)}! Zmizlo: ${textZobrali(z)}.` : `Niekto sa ti prehrabával v bedni na stanici ${nazovSt(stanica)}, ale nič nenašiel.`;
          postava.zapisDennik(hracId, text);
          spravy.push(text);
        }
      }
    }
    // Nájom vypršal pred viac ako 'zhabanie' dňami a nič iné tu nemáš → stanica veci zhabe.
    const k = kapacita(hracId, stanica);
    const stare = riadkySkrys(hracId, stanica).filter(s => s.plati_do !== null && s.plati_do + K().najom.zhabanie * DEN() < t);
    if (k.zamknute && stare.length && stare.length === riadkySkrys(hracId, stanica).length) {
      const rr = db.prepare("SELECT * FROM predmety WHERE hrac_id = ? AND miesto = 'sklad' AND stanica = ?").all(hracId, stanica);
      const z = {};
      for (const r of rr) { z[r.definicia] = (z[r.definicia] || 0) + r.mnozstvo; db.prepare('DELETE FROM predmety WHERE id = ?').run(r.id); }
      db.prepare('DELETE FROM skryse WHERE hrac_id = ? AND stanica = ?').run(hracId, stanica);
      if (rr.length) {
        const text = `Nezaplatil si nájom skrýše na stanici ${nazovSt(stanica)}. Stanica tvoje veci zhabala: ${textZobrali(z)}.`;
        postava.zapisDennik(hracId, text);
        spravy.push(text);
      }
    }
    return spravy;
  });
}

// ---------- Akcie ----------
const zaplatStanici = (p, cena, stanica) => {
  if (cena <= 0) return true;
  const ok = db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(cena, p.hrac_id, cena).changes;
  if (ok) { sprava().aktualizuj(stanica); sprava().pripisNaboje(stanica, cena); }
  return !!ok;
};

// Prenájom / kúpa / predĺženie bedne v bare alebo skrinky v umyvárňach.
function prenajmi(p, typ) {
  const stanica = p.stanica;
  if (!['bar', 'umyvaren'].includes(typ)) return { chyba: 'Takú skrýšu tu neprenajímajú.' };
  if (!obyvana(stanica)) return { chyba: 'Na prázdnej stanici nikto nič neprenajíma. Postav si vlastnú bedňu.' };
  if (typ === 'umyvaren' && !skrinkyKg(stanica)) return { chyba: 'Táto stanica nemá umyvárne so skrinkami.' };
  const o = ponuka(stanica, typ), t = cas.teraz();
  const s = db.prepare('SELECT * FROM skryse WHERE hrac_id = ? AND stanica = ? AND typ = ?').get(p.hrac_id, stanica, typ);
  if (s && s.plati_do === null) return { chyba: 'Túto skrýšu už máš natrvalo.' };
  if (p.naboje < o.cena) return { chyba: `Treba ${o.cena} 💰 (máš ${p.naboje}).` };
  return db.transakcia(() => {
    if (!zaplatStanici(p, o.cena, stanica)) return { chyba: 'Nemáš dosť nábojov.' };
    const platiDo = o.platba === 'najom' ? Math.max(t, s?.plati_do || 0) + K().najom.dni * DEN() : null;
    if (s) db.prepare('UPDATE skryse SET plati_do = ? WHERE id = ?').run(platiDo, s.id);
    else db.prepare('INSERT INTO skryse (hrac_id, stanica, typ, plati_do, vytvorene, navsteva) VALUES (?, ?, ?, ?, ?, ?)').run(p.hrac_id, stanica, typ, platiDo, t, t);
    const n = K()[typ].nazov;
    return { ok: true, sprava: o.platba === 'najom' ? `${n}: zaplatené na ${K().najom.dni} herných dní (${o.cena} 💰).` : `${n} je tvoja natrvalo (${o.cena} 💰).` };
  });
}

// Nocľah v bare: oddych za poplatok, raz za pár herných hodín.
function nocleh(p) {
  const stanica = p.stanica, N = K().nocleh, t = cas.teraz();
  if (!obyvana(stanica)) return { chyba: 'Na prázdnej stanici nie je bar.' };
  const posledny = db.prepare('SELECT cas FROM nocleh WHERE hrac_id = ?').get(p.hrac_id)?.cas || 0, dalsi = posledny + cas.svetMinut(N.cooldownHodin * 60);
  if (posledny && t < dalsi) return { chyba: `Ešte nie si unavený. Ďalší nocľah o ${Math.ceil(cas.svetUplynulo(dalsi - t) / 60)} h herného času.` };
  const o = ponuka(stanica, 'nocleh');
  if (p.naboje < o.cena) return { chyba: `Nocľah stojí ${o.cena} 💰 (máš ${p.naboje}).` };
  return db.transakcia(() => {
    if (!zaplatStanici(p, o.cena, stanica)) return { chyba: 'Nemáš dosť nábojov.' };
    const casti = postava.oddychni(postava.nacitaj(p.hrac_id), N);
    db.prepare('INSERT INTO nocleh (hrac_id, cas) VALUES (?, ?) ON CONFLICT (hrac_id) DO UPDATE SET cas = excluded.cas').run(p.hrac_id, t);
    return { ok: true, sprava: `Prespal si sa v bare (${o.cena} 💰): ${casti.join(', ')}.` };
  });
}

// Vlastná bedňa na prázdnej stanici: postaví alebo vylepší (suroviny z batohu).
function bedna(p) {
  const stanica = p.stanica;
  if (obyvana(stanica)) return { chyba: 'Na obývanej stanici si vlastnú bedňu nepostavíš – prenajmi si ju v bare alebo v umyvárňach.' };
  const s = db.prepare("SELECT * FROM skryse WHERE hrac_id = ? AND stanica = ? AND typ = 'bedna'").get(p.hrac_id, stanica);
  const dalsia = K().bedna.urovne[s ? s.uroven : 0];
  if (!dalsia) return { chyba: 'Bedňa je už najlepšia, aká sa dá.' };
  const U = require('./ukryt'), ch = U.chybaCeny(p, dalsia.cena);
  if (ch) return { chyba: ch };
  return db.transakcia(() => {
    U.zaplatCenu(p, dalsia.cena);
    const t = cas.teraz();
    if (s) db.prepare('UPDATE skryse SET uroven = uroven + 1, navsteva = ? WHERE id = ?').run(t, s.id);
    else db.prepare("INSERT INTO skryse (hrac_id, stanica, typ, uroven, plati_do, vytvorene, navsteva) VALUES (?, ?, 'bedna', 1, NULL, ?, ?)").run(p.hrac_id, stanica, t, t);
    return { ok: true, sprava: s ? `Vylepšil si bedňu: ${dalsia.nazov} (${dalsia.kg} kg).` : `Postavil si bedňu (${dalsia.kg} kg). Pozor – na prázdnej stanici ju môže niekto vykradnúť.` };
  });
}

// Stanica si nastaví ceny a spôsob platby (vodca, zástupca alebo správca ekonomiky).
function nastav(p, typ, platba, cena) {
  const stanica = p.stanica;
  if (!obyvana(stanica)) return { chyba: 'Prázdna stanica nemá kto spravovať.' };
  if (p.obcan !== stanica || !sprava().smie(p, stanica, 'stavba')) return { chyba: 'Ceny skrýš a nocľahu určuje vodca, zástupca alebo správca ekonomiky.' };
  if (!['bar', 'umyvaren', 'nocleh'].includes(typ)) return { chyba: 'Neznáma ponuka.' };
  cena = Math.floor(Number(cena));
  if (!Number.isFinite(cena) || cena < K().ceny.min || cena > K().ceny.max) return { chyba: `Cena musí byť ${K().ceny.min}–${K().ceny.max} 💰.` };
  if (typ === 'nocleh') platba = 'jednorazovo';
  if (!['jednorazovo', 'najom'].includes(platba)) return { chyba: 'Platba: jednorazovo alebo nájom.' };
  db.prepare('INSERT INTO skryse_ponuky (stanica, typ, platba, cena) VALUES (?, ?, ?, ?) ON CONFLICT (stanica, typ) DO UPDATE SET platba = excluded.platba, cena = excluded.cena').run(stanica, typ, platba, cena);
  return { ok: true, sprava: 'Ponuka stanice je upravená.' };
}

// ---------- Prehľad pre prehliadač ----------
// Krátky prehľad pre inventár (sklad na tejto stanici).
function prehladSkladu(hracId) {
  const stanica = tuStanica(hracId);
  const ine = db.prepare("SELECT stanica, COUNT(*) AS n FROM predmety WHERE hrac_id = ? AND miesto = 'sklad' AND stanica IS NOT NULL GROUP BY stanica").all(hracId)
    .filter(r => r.stanica !== stanica).map(r => ({ stanica: nazovSt(r.stanica), poloziek: r.n }));
  if (!stanica) return { naCeste: true, ine };
  const k = kapacita(hracId, stanica);
  return { stanica: nazovSt(stanica), kg: k.kg, uzite: uzite(hracId, stanica), zamknute: k.zamknute, zdroje: k.zdroje.filter(z => z.aktivna).map(z => z.nazov), ine };
}
// Celý pohľad pre obrazovku stanice.
function pohlad(p) {
  const stanica = tuStanica(p.hrac_id);
  if (!stanica) return null;
  const ob = obyvana(stanica), k = kapacita(p.hrac_id, stanica), t = cas.teraz();
  const out = { obyvana: ob, kg: k.kg, uzite: uzite(p.hrac_id, stanica), zamknute: k.zamknute, obcan: p.obcan === stanica, clenKg: K().clen.kg, najomDni: K().najom.dni, zhabanieDni: K().najom.zhabanie,
    zdroje: k.zdroje.map(z => ({ ...z, zostavaHodin: z.platiDo ? Math.max(0, Math.round(cas.svetUplynulo(z.platiDo - t) / 60)) : null })) };
  if (ob) {
    const mam = typ => k.zdroje.find(z => z.typ === typ);
    out.ponuky = ['bar', 'umyvaren'].map(typ => ({ typ, nazov: K()[typ].nazov, ikona: K()[typ].ikona, popis: K()[typ].popis, ...ponuka(stanica, typ),
      kg: typ === 'bar' ? K().bar.kg : skrinkyKg(stanica), dostupna: typ === 'bar' || skrinkyKg(stanica) > 0, mam: mam(typ) || null }));
    const posledny = db.prepare('SELECT cas FROM nocleh WHERE hrac_id = ?').get(p.hrac_id)?.cas || 0, dalsi = posledny + cas.svetMinut(K().nocleh.cooldownHodin * 60);
    out.nocleh = { ...ponuka(stanica, 'nocleh'), zivoty: K().nocleh.zivoty, dalsiZaHodin: posledny && t < dalsi ? Math.ceil(cas.svetUplynulo(dalsi - t) / 60) : 0 };
    out.mozeNastavit = p.obcan === stanica && sprava().smie(p, stanica, 'stavba');
    out.ceny = K().ceny;
  } else {
    const s = k.zdroje.find(z => z.typ === 'bedna'), d = K().bedna.urovne[s ? s.uroven : 0];
    out.bedna = { mam: s || null, ochrana: s ? K().bedna.urovne[s.uroven - 1].ochrana : 0, sancaZaDen: K().lupez.sancaZaDen,
      dalsia: d ? { nazov: d.nazov, ikona: d.ikona, kg: d.kg, ochrana: d.ochrana, cena: require('./ukryt').cenaPohladu(p, d.cena) } : null };
  }
  return out;
}

module.exports = { tuStanica, kapacita, zamknute, uzite, skrinkyKg, ponuka, obyvana, lupez, navsteva, prenajmi, nocleh, bedna, nastav, prehladSkladu, pohlad };
