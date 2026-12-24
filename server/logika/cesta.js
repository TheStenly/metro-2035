// Cestovanie tunelom medzi susednými stanicami – po bodoch (data/pravidla/cesta.json).
//  1. zacni  – hráč vyrazí; server hneď vopred určí body na ceste (tichý úsek, nález, odbočka, udalosť, stretnutie),
//              aby sa nedalo „prehadzovať“ čakaním. Čas úseku sa rozdelí medzi časti cesty.
//  2. dalej  – keď hráč dôjde k bodu (vypršal čas časti), bod sa odhalí (stav 'bod').
//  3. volba  – hráč sa rozhodne (prehľadať, obísť, prekradnúť sa, bojovať, voľba udalosti). Hody a korisť počíta server.
//              Boj vznikne cez boj.js a po ňom sa vráti sem (poBoji).
//  4. po poslednom bode a poslednej časti cesty hráč dorazí na stanicu (vstupné, XP, denník).
// Korisť ide hneď do batohu (čo sa nezmestí, ostane ležať). Prehra v boji = niekto ťa dovlečie späť na východziu stanicu.
// Stav aktivity ide len dopredu v transakcii – žiadnu odmenu nejde vybrať dvakrát.
// Staré cesty (spred bodov, bez 'body' v dátach) sa dokončia pôvodným spôsobom (hod na prežitie pri príchode).

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');
const postava = require('./postava');
const inventar = require('./inventar');
const loot = require('./loot');
const MN = require('./miestnost');
const UK = require('./ukryt');

const C = () => data.cesta;
const TYP = id => C().typy.find(t => t.id === id);
const nahodny = z => z[kocky.medzi([0, z.length - 1])];
const aktivna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova' ORDER BY id DESC").get(hracId);
const rozbal = a => a && { ...a, data: JSON.parse(a.data) };
const uloz = (a, stav) => db.prepare('UPDATE aktivity SET stav = ?, data = ?, zaciatok = ?, koniec = ? WHERE id = ?').run(stav, JSON.stringify(a.data), a.zaciatok, a.koniec, a.id);
const spojenia = stanica => data.spojenia.filter(s => s.z === stanica || s.do === stanica).map(s => ({ ...s, ciel: s.z === stanica ? s.do : s.z }));
const usek = (a, b) => data.spojenia.find(x => [x.z, x.do].includes(a) && [x.z, x.do].includes(b));
const P = () => require('./prieskum');

// Nepriatelia tunela: tí, čo strážia okolie oboch staníc.
const nepriateliaTunela = (z, ciel) => [...(data.stanicePodlaId[z].prieskum?.stretnutia || []), ...(data.stanicePodlaId[ciel].prieskum?.stretnutia || [])];
const kandidatiUdalosti = () => data.udalosti.filter(u => u.prostredie.includes('tunel') || u.prostredie.includes('vsade'));

// Jeden bod na ceste (určí sa pri odchode).
function vytvorBod(z, ciel, dc) {
  const zaDc = Math.max(0, dc - C().dcZaklad);
  const typy = C().typy.filter(t => t.id !== 'ukryt').filter(t => t.id !== 'udalost' || kandidatiUdalosti().length).filter(t => t.id !== 'stretnutie' || nepriateliaTunela(z, ciel).length);
  const t = P().vyberVahou(typy, x => x.vaha + (x.vahaZaDc || 0) * zaDc);
  const b = { typ: t.id };
  if (t.texty) b.text = nahodny(t.texty);
  if (t.id === 'nalez') b.lokalita = nahodny(t.lokality);
  if (t.id === 'odbocka') b.miesto = kocky.medzi([0, t.miesta.length - 1]);
  if (t.id === 'udalost') b.udalost = P().vyberVahou(kandidatiUdalosti(), u => u.vaha || 1).id;
  if (t.id === 'stretnutie') { const s = P().vyberVahou(nepriateliaTunela(z, ciel), x => x.vaha); b.skupina = { nepriatel: s.nepriatel, pocet: kocky.medzi(s.pocet) }; }
  return b;
}

function zacni(p, ciel) {
  const s = spojenia(p.stanica).find(x => x.ciel === ciel);
  if (!s) return { chyba: 'Tam sa odtiaľto priamo nedostaneš.' };
  if (aktivna(p.hrac_id)) return { chyba: 'Už cestuješ.' };
  if (P().aktivna(p.hrac_id)) return { chyba: 'Najprv dokonči prieskum.' };
  if (require('./boj').nacitaj(p.hrac_id)) return { chyba: 'Práve bojuješ.' };
  const moc = require('./moc'), obm = moc.obmedzenie(p);
  if (obm) return { chyba: obm };
  if (moc.vyhnany(p.hrac_id, ciel)) return { chyba: `Zo stanice ${data.stanicePodlaId[ciel].nazov} ťa vyhnali. Pri bráne by ťa zastrelili.` };
  const st = postava.statistiky(p);
  if (p.zivoty < st.maxZivoty * 0.25) return { chyba: 'Si príliš zranený na cestu.' };
  if (inventar.nesena(p.hrac_id) > st.nosnost) return { chyba: 'Nesieš priveľa. Daj niečo do skladu.' };
  // Zákony a stavby staníc: poplatok za odchod, náročnosť a dĺžka cesty.
  const sprava = require('./sprava');
  const poplatok = sprava.poplatokOdchod(p, ciel), u = sprava.cestaUprava(p.stanica, ciel);
  if (p.naboje < poplatok) return { chyba: `Odchod zo stanice stojí ${poplatok} 💰 (povolenka).` };
  return db.transakcia(() => {
    if (poplatok) {
      db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ? AND naboje >= ?').run(poplatok, p.hrac_id, poplatok);
      sprava.pripisNaboje(p.stanica, poplatok);
    }
    const minuty = s.minuty * u.cas, dc = s.dc + u.dc;
    const pocet = Math.max(C().bodyMin, Math.min(C().bodyMax, Math.round(minuty * C().bodyZaMinutu)));
    // bezCakania (data/pravidla/cesta.json): ďalšia zastávka je hneď, bez časovača.
    const seg = data.cesta.bezCakania ? 0 : Math.round(cas.minut(minuty) / (pocet + 1));
    const body = Array.from({ length: pocet }, () => vytvorBod(p.stanica, ciel, dc));
    // Vlastný úkryt na tomto úseku je jednou zo zastávok (v strede cesty).
    const uk = UK.naUseku(p.hrac_id, p.stanica, ciel);
    if (uk) body.splice(Math.floor(body.length / 2), 0, { typ: 'ukryt', id: uk.id });
    const t = cas.teraz();
    db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'cesta', ?, ?, ?, ?, 'prebieha')")
      .run(p.hrac_id, p.stanica, JSON.stringify({ ciel, dc, body, bod: 0, seg, zaznam: [] }), t, t + seg);
    return { ok: true, sprava: `Vyrážaš na stanicu ${data.stanicePodlaId[ciel].nazov}.${poplatok ? ` Povolenka: −${poplatok} 💰.` : ''}` };
  });
}

// Hráč došiel na koniec časti cesty: odhalí sa ďalší bod, alebo dorazí na stanicu.
function dalej(p) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a) return { chyba: 'Necestuješ.' };
    if (!a.data.body) return staryPrichod(p, a);
    if (a.stav !== 'prebieha') return { chyba: 'Najprv sa rozhodni, čo urobíš.' };
    if (cas.teraz() < a.koniec) return { chyba: 'Ešte si tam nedošiel.' };
    if (a.data.bod < a.data.body.length) {
      const b = a.data.body[a.data.bod];
      // Úkryt: pri príchode sa vyhodnotí, či ho medzitým niekto nevykradol.
      if (b.typ === 'ukryt') {
        const u = UK.nacitaj(p.hrac_id, b.id);
        if (u) { const t = UK.navsteva(p.hrac_id, u); if (t) zapis(a, '🦝', t); }
      }
      uloz(a, 'bod');
      return { ok: true };
    }
    return prichod(p, a);
  });
}

// Zápis do denníka cesty (ukazuje sa počas cesty aj po príchode).
const zapis = (a, ikona, text) => a.data.zaznam.push({ ikona, text, bod: a.data.bod + 1 });
const nazovNalezov = v => Object.entries(v.ziskane || {}).map(([id, n]) => `${inventar.def(id).ikona} ${inventar.def(id).nazov}${n > 1 ? ` ×${n}` : ''}`).join(', ');
const textHodu = h => `🎲 ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`;

// Korisť z generátora (podľa typu lokality) rovno do batohu. Vráti text pre denník.
function korist(p, a, lokalita, hodov, extraRarita = 0, kde) {
  const b = postava.bonusy(p), v = {}, nalez = { kde, stanica: `tunel ${data.stanicePodlaId[a.stanica].nazov} – ${data.stanicePodlaId[a.data.ciel].nazov}`, cas: cas.teraz() };
  let naboje = 0;
  const nalezy = [];
  for (let i = 0; i < hodov; i++) {
    const r = loot.generuj(lokalita, { vynos: 1, sancaRarity: (b.korist || 0) + extraRarita, pocet: i === 0 ? null : 1, kvalitaFn: inventar.nahodnaKvalita });
    naboje += r.naboje;
    r.polozky.forEach(k => nalezy.push({ ...k, nalez }));
  }
  P().ulozNalezy(p.hrac_id, nalezy, nalez.stanica, v);
  if (naboje) db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(naboje, p.hrac_id);
  if (Object.keys(v.ziskane).length) postava.trenujSkill(p.hrac_id, 'prezitie', true);
  const casti = [nazovNalezov(v), naboje ? `${naboje} 💰` : ''].filter(Boolean);
  const nezmestilo = Object.keys(v.nezmestilo).length ? ' Niečo sa ti už nezmestilo do batohu – ostalo ležať.' : '';
  return (casti.length ? `Našiel si: ${casti.join(', ')}.` : 'Nič užitočné si nenašiel.') + nezmestilo;
}

// Pevná odmena (z udalosti alebo z nepriateľov) do batohu.
function odmena(p, a, predmety, naboje, xp, nalezy = []) {
  const v = {}, kusy = [...nalezy, ...Object.entries(predmety || {}).filter(([, n]) => n > 0).map(([id, n]) => loot.kusZDefinicie(id, n, inventar.nahodnaKvalita))];
  P().ulozNalezy(p.hrac_id, kusy, `tunel ${data.stanicePodlaId[a.stanica].nazov} – ${data.stanicePodlaId[a.data.ciel].nazov}`, v);
  if (naboje) db.prepare('UPDATE postavy SET naboje = naboje + ? WHERE hrac_id = ?').run(naboje, p.hrac_id);
  if (xp) postava.pridajXp(p.hrac_id, xp);
  return [nazovNalezov(v), naboje ? `${naboje} 💰` : '', xp ? `+${xp} XP` : ''].filter(Boolean).join(', ');
}

// Ďalšia časť cesty (po vyriešení bodu). minutNavyse = čas strávený v odbočke.
function pokracuj(a, minutNavyse = 0) {
  a.data.bod++;
  a.zaciatok = cas.teraz();
  a.koniec = a.zaciatok + a.data.seg + (data.cesta.bezCakania ? 0 : cas.minut(minutNavyse));
  uloz(a, 'prebieha');
  return { ok: true };
}
function zacniBoj(p, a, skupina) {
  uloz(a, 'boj');
  require('./boj').zacni(p.hrac_id, [skupina], { typ: 'cesta', aktivita: a.id }, { tma: true });
  return { ok: true, boj: true };
}

// Rozhodnutie hráča v bode.
function volba(p, volbaId) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a || a.stav !== 'bod') return { chyba: 'Teraz sa nie je o čom rozhodovať.' };
    const b = a.data.body[a.data.bod], t = TYP(b.typ);
    const ja = postava.nacitaj(p.hrac_id);
    if (b.typ === 'ticho') {
      zapis(a, t.ikona, b.text);
      return pokracuj(a);
    }
    if (b.typ === 'ukryt') {
      const u = UK.nacitaj(p.hrac_id, b.id);
      if (!u || volbaId === 'dalej') { zapis(a, t.ikona, u ? `Úkryt ${u.nazov}: pokračuješ ďalej.` : 'Úkryt tu už nie je.'); const m = a.data.odpocinokMinut || 0; delete a.data.odpocinokMinut; return pokracuj(a, m); }
      let r;
      if (volbaId === 'odpocinok') r = UK.odpocinok(ja, u);
      else if (volbaId === 'vylepsit') r = UK.vylepsi(ja, u);
      else if (volbaId === 'opustit') r = UK.opustit(ja, u);
      else return { chyba: 'Neznáma voľba.' };
      if (r.chyba) return r;
      if (r.minut) a.data.odpocinokMinut = (a.data.odpocinokMinut || 0) + r.minut;
      zapis(a, t.ikona, r.sprava);
      if (volbaId === 'opustit') { return pokracuj(a); }
      uloz(a, 'bod');
      return r;
    }
    if (b.typ === 'nalez') {
      if (volbaId === 'dalej') { zapis(a, t.ikona, 'Nechal si to tak a pokračoval si.'); return pokracuj(a); }
      if (volbaId !== 'prehladat') return { chyba: 'Neznáma voľba.' };
      const h = postava.hodNaSkill(ja, t.skill, t.obtiaznost, 'cesta:nalez');
      const hodov = h.vysledok === 'kritickyUspech' ? 2 : kocky.aspoňCiastocne(h.vysledok) ? 1 : 0;
      const text = hodov ? korist(ja, a, b.lokalita, hodov, h.vysledok === 'kritickyUspech' ? 100 : 0, 'na zemi v tuneli') : 'Prehrabal si sa v tom, ale nič užitočné tam nebolo.';
      zapis(a, t.ikona, `${textHodu(h)} – ${text}`);
      return pokracuj(a);
    }
    if (b.typ === 'odbocka') {
      const m = t.miesta[b.miesto];
      if (volbaId === 'obist') { zapis(a, t.ikona, `${m.nazov}: obišiel si to.`); return pokracuj(a); }
      if (volbaId !== 'preskumat') return { chyba: 'Neznáma voľba.' };
      // Vstup do miestnosti na mriežke. Či tam niekto striehne, sa rozhodne hneď pri vstupe.
      const sanca = t.stretnutie * Math.max(0, 1 + (postava.bonusy(ja).hluk || 0) / 100);
      const nepr = nepriateliaTunela(a.stanica, a.data.ciel);
      let straz = null;
      if (nepr.length && kocky.sanca(sanca)) { const x = P().vyberVahou(nepr, v => v.vaha); straz = { nepriatel: x.nepriatel, pocet: kocky.medzi(x.pocet) }; }
      const moznosti = data.miestnosti.rozlozenia[m.typ] || data.miestnosti.rozlozenia._inak;
      const rozl = moznosti[kocky.medzi([0, moznosti.length - 1])];
      a.data.miestnost = { ...MN.generuj(t.mriezka, t.schranky[m.typ] || t.schranky._inak, straz, rozl), lokalita: m.typ, nazov: m.nazov, podnazov: rozl.nazov, otvorene: 0 };
      zapis(a, t.ikona, `${m.nazov}: vošiel si dnu.`);
      uloz(a, 'miestnost');
      return { ok: true };
    }
    if (b.typ === 'udalost') {
      const v = { korist: {}, naboje: 0, xp: 0 };
      const r = P().vyhodnotVolbu(ja, b.udalost, volbaId, v);
      if (r.chyba) return r;
      const z = r.zaznam, zisk = odmena(ja, a, v.korist, v.naboje, v.xp);
      zapis(a, t.ikona, `${z.nazov} – ${z.volba}: ${z.hod ? `${textHodu(z.hod)} – ` : ''}${z.text}${z.zranenie ? ` (−${z.zranenie} ❤)` : ''}${zisk ? ` Získal si: ${zisk}.` : ''}`);
      if (r.boj) return zacniBoj(p, a, r.boj);
      return pokracuj(a);
    }
    if (b.typ === 'stretnutie') {
      const meno = data.nepriateliaPodlaId[b.skupina.nepriatel].nazov;
      if (volbaId === 'bojovat') { zapis(a, '⚔', `Postavil si sa: ${meno}${b.skupina.pocet > 1 ? ` ×${b.skupina.pocet}` : ''}.`); return zacniBoj(p, a, b.skupina); }
      if (volbaId !== 'prekradnut') return { chyba: 'Neznáma voľba.' };
      const h = postava.hodNaSkill(ja, t.skill, t.obtiaznost, 'cesta:prekradnut', -Math.max(0, a.data.dc - C().dcZaklad));
      if (kocky.aspoňCiastocne(h.vysledok)) {
        if (t.xpZaPrekradnutie) postava.pridajXp(p.hrac_id, t.xpZaPrekradnutie);
        zapis(a, '🤫', `${textHodu(h)} – prekradol si sa popri: ${meno}. Nikto si ťa nevšimol.${t.xpZaPrekradnutie ? ` +${t.xpZaPrekradnutie} XP` : ''}`);
        return pokracuj(a);
      }
      zapis(a, '⚔', `${textHodu(h)} – zakopol si o koľajnicu. ${meno} si ťa všimli!`);
      return zacniBoj(p, a, b.skupina);
    }
    return { chyba: 'Neznámy bod.' };
  });
}

// Akcie v miestnosti (odbočka na mriežke): chod {x, y}, otvor {id}, odist.
function miestnost(p, b = {}) {
  return db.transakcia(() => {
    const a = rozbal(aktivna(p.hrac_id));
    if (!a || a.stav !== 'miestnost' || !a.data.miestnost) return { chyba: 'Nie si v žiadnej miestnosti.' };
    const m = a.data.miestnost, t = TYP('odbocka'), cfg = t.mriezka, ja = postava.nacitaj(p.hrac_id);
    if (b.akcia === 'chod') {
      const r = MN.chod(m, [Number(b.x), Number(b.y)], cfg);
      if (r.chyba) return r;
      if (r.prepadnutie) {
        const n = data.nepriateliaPodlaId[m.straz.skupina.nepriatel];
        zapis(a, '⚔', `${m.nazov}: z tmy vyrazil ${n.nazov}${m.straz.skupina.pocet > 1 ? ` ×${m.straz.skupina.pocet}` : ''}!`);
        a.data.poBoji = { miestnost: true };
        return { ...zacniBoj(p, a, m.straz.skupina), kroky: r.kroky };
      }
      uloz(a, 'miestnost');
      return { ok: true, kroky: r.kroky };
    }
    if (b.akcia === 'otvor') {
      const sch = m.schranky.find(x => x.id === Number(b.id));
      if (!sch || sch.otvorena) return { chyba: 'Toto je už prehľadané.' };
      if (!MN.priSchranke(m, sch)) return { chyba: 'Najprv k tomu prídi bližšie.' };
      sch.otvorena = true;
      let text, extra = 0, hodov = 1;
      if (sch.zamknuta) {
        const h = postava.hodNaSkill(ja, cfg.zamknuta.skill, cfg.zamknuta.obtiaznost, 'cesta:zamok');
        if (!kocky.aspoňCiastocne(h.vysledok)) {
          zapis(a, '🔒', `${sch.ikona} ${sch.nazov}: ${textHodu(h)} – zámok nepovolil.`);
          uloz(a, 'miestnost');
          return { ok: true, sprava: 'Zámok nepovolil.' };
        }
        extra = cfg.zamknuta.bonusRarita; hodov = h.vysledok === 'kritickyUspech' ? 3 : 2;
        text = `${textHodu(h)} – zámok povolil. `;
      }
      const vysl = korist(ja, a, m.lokalita, hodov, extra, `${m.nazov}: ${sch.nazov}`);
      m.otvorene++;
      zapis(a, sch.ikona, `${sch.nazov}: ${text || ''}${vysl}`);
      uloz(a, 'miestnost');
      return { ok: true, sprava: vysl };
    }
    if (b.akcia === 'ukryt') {
      if (!MN.priUkryte(m)) return { chyba: 'Úkryt sa dá postaviť len na označenom mieste ⛺ – prídi k nemu.' };
      if (m.straz?.ziva) return { chyba: 'Nie, kým tu niekto striehne.' };
      const r = UK.postav(ja, [a.stanica, a.data.ciel], m);
      if (r.chyba) return r;
      m.ukrytPostaveny = true;
      zapis(a, '⛺', r.sprava);
      uloz(a, 'miestnost');
      return r;
    }
    if (b.akcia === 'odist') {
      if (!MN.priVchode(m)) return { chyba: 'Najprv sa vráť k vchodu.' };
      zapis(a, '🚪', `${m.nazov}: odišiel si (prehľadané ${m.otvorene} z ${m.schranky.length}).`);
      delete a.data.miestnost;
      return pokracuj(a, t.minutNavyse);
    }
    return { chyba: 'Neznáma akcia.' };
  });
}

// Presun vecí medzi batohom a skrýšou – len keď hráč práve stojí vo svojom úkryte.
// Úkryt, v ktorom hráč práve stojí (zastávka na ceste), alebo null.
function ukrytTeraz(p) {
  const a = rozbal(aktivna(p.hrac_id));
  const bod = a?.stav === 'bod' && a.data.body?.[a.data.bod];
  return bod?.typ === 'ukryt' ? UK.nacitaj(p.hrac_id, bod.id) : null;
}
function skrysa(p, b = {}) {
  return db.transakcia(() => {
    const u = ukrytTeraz(p);
    if (!u) return { chyba: 'Skrýšu otvoríš len vo svojom úkryte.' };
    return UK.presun(postava.nacitaj(p.hrac_id), u, b.predmet, b.kam, b.mnozstvo);
  });
}
// Stavanie vybavenia v úkryte: postav {kus, x, y}, vylepsi {kus}, presun {kus, x, y}, zburat {kus}.
function stavbaUkrytu(p, b = {}) {
  return db.transakcia(() => {
    const u = ukrytTeraz(p);
    if (!u) return { chyba: 'Stavať môžeš len vo svojom úkryte.' };
    const ja = postava.nacitaj(p.hrac_id);
    if (b.akcia === 'postav') return UK.postavKus(ja, u, b.kus, b.x, b.y);
    if (b.akcia === 'vylepsi') return UK.vylepsiKus(ja, u, b.kus);
    if (b.akcia === 'presun') return UK.presunKus(u, b.kus, b.x, b.y);
    if (b.akcia === 'zburat') return UK.zburatKus(u, b.kus);
    return { chyba: 'Neznáma akcia.' };
  });
}

// Volá boj.js po skončení boja, ktorý vznikol na ceste.
function poBoji(hracId, aktivitaId, b) {
  const a = rozbal(db.prepare("SELECT * FROM aktivity WHERE id = ? AND hrac_id = ? AND stav = 'boj' AND typ = 'cesta'").get(aktivitaId, hracId));
  if (!a) return;
  const p = postava.nacitaj(hracId), navyse = a.data.poBoji?.minutNavyse || 0, vMiestnosti = !!a.data.poBoji?.miestnost && a.data.miestnost;
  delete a.data.poBoji;
  if (b.koniec === 'vyhra') {
    const zisk = odmena(p, a, b.korist, b.naboje, b.xp, b.nalezy || []);
    zapis(a, '🏆', `Vyhral si boj.${zisk ? ` Korisť: ${zisk}.` : ''}`);
    if (vMiestnosti) { a.data.miestnost.straz.ziva = false; uloz(a, 'miestnost'); return; }
    return pokracuj(a, navyse);
  }
  if (b.koniec === 'prehra') {
    // Porážka: niekto ťa dovliekol späť na východziu stanicu. Cesta sa končí.
    zapis(a, '💀', 'Prehral si. Prebral si sa späť na stanici – niekto ťa dovliekol.');
    db.prepare("UPDATE aktivity SET stav = 'hotova', data = ?, vysledok = ? WHERE id = ?").run(JSON.stringify(a.data), JSON.stringify({ text: 'Cesta sa skončila porážkou.', zaznam: a.data.zaznam, prehra: true }), a.id);
    return;
  }
  if (vMiestnosti) {
    // Útek z miestnosti: späť k vchodu, stráže tam ostali.
    const m = a.data.miestnost;
    m.hrac = [m.vchod[0] + 1, m.vchod[1]];
    zapis(a, '🏃', `Utiekol si späť k vchodu do miestnosti ${m.nazov}.`);
    uloz(a, 'miestnost');
    return;
  }
  zapis(a, '🏃', 'Utiekol si a pokračuješ ďalej tunelom.');
  return pokracuj(a, navyse);
}

// Príchod na cieľovú stanicu.
function prichod(p, a) {
  const casti = [];
  const vstup = Math.min(require('./sprava').vstupne(p, a.data.ciel), postava.nacitaj(p.hrac_id).naboje);
  if (vstup > 0) {
    db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ?').run(vstup, p.hrac_id);
    require('./sprava').pripisNaboje(a.data.ciel, vstup);
    casti.push(`vstupné ${vstup} 💰`);
  }
  const nazov = data.stanicePodlaId[a.data.ciel].nazov;
  db.prepare('UPDATE postavy SET stanica = ?, zivoty_cas = ? WHERE hrac_id = ?').run(a.data.ciel, cas.teraz(), p.hrac_id);
  zapis(a, '🚉', `Dorazil si na stanicu ${nazov}.`);
  db.prepare("UPDATE aktivity SET stav = 'hotova', data = ?, vysledok = ? WHERE id = ?").run(JSON.stringify(a.data), JSON.stringify({ text: casti.join(', '), zaznam: a.data.zaznam }), a.id);
  postava.zapisDennik(p.hrac_id, `Dorazil si na stanicu ${nazov}.`);
  postava.pridajXp(p.hrac_id, C().xpZaPrichod);
  return { ok: true, sprava: `${nazov}${casti.length ? `: ${casti.join(', ')}` : ''}. +${C().xpZaPrichod} XP` };
}

// Cesta začatá pred zavedením bodov: dokončí sa pôvodne (hod na prežitie pri príchode).
function staryPrichod(p, a) {
  if (cas.teraz() < a.koniec) return { chyba: 'Ešte si nedorazil.' };
  const d = a.data;
  const h = postava.hodNaSkill(p, 'prezitie', d.dc, 'cesta:' + d.ciel);
  const casti = [`🎲 Cesta: ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`];
  if (!kocky.aspoňCiastocne(h.vysledok)) {
    const dmg = kocky.medzi([3, 10]);
    if (postava.zmenZivoty(p.hrac_id, -dmg) <= 0) db.prepare('UPDATE postavy SET zivoty = 1 WHERE hrac_id = ?').run(p.hrac_id);
    casti.push(`v tme si sa zranil (−${dmg} ❤)`);
  }
  a.data.zaznam = [];
  a.data.body = [];
  a.data.bod = 0;
  const r = prichod(p, a);
  return { ...r, sprava: `${r.sprava} ${casti.join(', ')}.` };
}

// Pohľad na bod pre prehliadač (texty a možnosti so šancami).
function pohladBodu(p, a) {
  const b = a.data.body[a.data.bod], t = TYP(b.typ);
  const sanca = (skill, obt, ine = 0) => ({ skill: data.skillyPodlaId[skill].nazov, sance: kocky.sance(postava.bonusHodu(p, skill).spolu + ine, obt) });
  if (b.typ === 'ticho') return { typ: b.typ, ikona: t.ikona, nazov: t.nazov, text: b.text, volby: [{ id: 'dalej', text: 'Pokračovať' }] };
  if (b.typ === 'nalez') return { typ: b.typ, ikona: t.ikona, nazov: t.nazov, text: b.text,
    volby: [{ id: 'prehladat', text: 'Prehľadať', ...sanca(t.skill, t.obtiaznost) }, { id: 'dalej', text: 'Nechať tak' }] };
  if (b.typ === 'ukryt') {
    const u = UK.nacitaj(p.hrac_id, b.id);
    if (!u) return { typ: 'ukryt', ikona: t.ikona, nazov: 'Opustený úkryt', text: 'Tvoj úkryt tu už nie je.', volby: [{ id: 'dalej', text: 'Pokračovať' }] };
    const v = UK.pohlad(p, u);
    return { typ: 'ukryt', ikona: v.ikona, nazov: v.nazov, text: `${v.urovenNazov}. ${v.popis}`, ukryt: v,
      volby: [{ id: 'dalej', text: 'Pokračovať v ceste' }] };
  }
  if (a.stav === 'miestnost') {
    const m = a.data.miestnost;
    return { typ: 'miestnost', ikona: t.ikona, nazov: m.nazov, podnazov: m.podnazov, ukrytCena: m.ukrytMiesto && !m.ukrytPostaveny ? UK.cenaStavby(p) : null, text: 'Chodíš po miestnosti. Ťukni na políčko, kam chceš ísť, alebo na schránku vedľa seba.', mriezka: MN.pohlad(m),
      zamok: { skill: data.skillyPodlaId[TYP('odbocka').mriezka.zamknuta.skill].nazov, sance: kocky.sance(postava.bonusHodu(p, TYP('odbocka').mriezka.zamknuta.skill).spolu, TYP('odbocka').mriezka.zamknuta.obtiaznost) } };
  }
  if (b.typ === 'odbocka') {
    const m = t.miesta[b.miesto];
    return { typ: b.typ, ikona: t.ikona, nazov: m.nazov, text: m.text, lokalita: m.typ, riziko: Math.round(t.stretnutie * 100),
      volby: [{ id: 'preskumat', text: `🔦 Vojsť a preskúmať${data.cesta.bezCakania ? "" : ` (+${t.minutNavyse} min)`}`, pozn: `riziko, že tam niekto je: ${Math.round(t.stretnutie * 100)} %` }, { id: 'obist', text: 'Obísť' }] };
  }
  if (b.typ === 'udalost') {
    const u = data.udalostiPodlaId[b.udalost];
    return { typ: b.typ, ikona: t.ikona, nazov: u.nazov, text: u.text, obrazok: u.id, volby: P().volbyUdalosti(p, u).map(v => ({ ...v, id: v.index })) };
  }
  const n = data.nepriateliaPodlaId[b.skupina.nepriatel], postih = -Math.max(0, a.data.dc - C().dcZaklad);
  return { typ: b.typ, ikona: t.ikona, nazov: `${n.nazov}${b.skupina.pocet > 1 ? ` ×${b.skupina.pocet}` : ''}`, text: b.text, nepriatel: n.id, popis: n.popis || '',
    volby: [{ id: 'bojovat', text: '⚔ Bojovať' }, { id: 'prekradnut', text: '🤫 Prekradnúť sa', ...sanca(t.skill, t.obtiaznost, postih), pozn: 'neúspech = boj' }] };
}

// Mapa metra pre prehliadač (statická schéma + úseky s dĺžkou).
let mapaCache = null;
function mapa() {
  return mapaCache ||= {
    sirka: data.mapa.sirka, vyska: data.mapa.vyska,
    linky: data.linky.map(l => ({ id: l.id, farba: l.farba, stanice: l.stanice })),
    stanice: Object.fromEntries(Object.entries(data.mapa.stanice).map(([id, [x, y, popis]]) => [id, { x, y, popis: popis || 'r', nazov: data.stanicePodlaId[id].nazov }])),
    useky: data.spojenia.map(s => ({ z: s.z, do: s.do, minuty: s.minuty, dc: s.dc })),
  };
}

function prehlad(p) {
  const a = rozbal(aktivna(p.hrac_id));
  let aktivnaCesta = null;
  if (a) {
    const d = a.data, s = usek(a.stanica, d.ciel), body = d.body || [];
    aktivnaCesta = {
      ciel: d.ciel, z: a.stanica, linka: s?.linka || null, nazov: data.stanicePodlaId[d.ciel].nazov, znazov: data.stanicePodlaId[a.stanica].nazov,
      zaciatok: a.zaciatok, koniec: a.koniec, stav: a.stav, stary: !d.body, dc: d.dc, nebezpecenstvo: Math.max(1, Math.min(5, d.dc - 7)),
      pocet: body.length, bod: d.bod || 0,
      body: body.map((b, i) => (i < d.bod || (i === d.bod && a.stav !== 'prebieha') || b.typ === 'ukryt' ? { typ: b.typ, ikona: TYP(b.typ).ikona } : null)),
      aktualny: ['bod', 'miestnost'].includes(a.stav) ? pohladBodu(p, a) : null,
      zaznam: d.zaznam || [],
    };
  }
  const posledna = !a && db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav = 'hotova' ORDER BY id DESC").get(p.hrac_id);
  const vysl = posledna && posledna.koniec > cas.teraz() - cas.minut(30) && posledna.vysledok ? JSON.parse(posledna.vysledok) : null;
  return {
    spojenia: spojenia(p.stanica).map(s => {
      const sp = require('./sprava'), u = sp.cestaUprava(p.stanica, s.ciel), dc = s.dc + u.dc;
      return { ciel: s.ciel, nazov: data.stanicePodlaId[s.ciel].nazov, linka: data.stanicePodlaId[s.ciel].linka, minuty: Math.round(s.minuty * u.cas), trvanieMs: cas.minut(s.minuty * u.cas), dc, popis: s.popis,
        nebezpecenstvo: Math.max(1, Math.min(5, dc - 7)), poplatok: sp.poplatokOdchod(p, s.ciel), vstupne: sp.vstupne(p, s.ciel) };
    }),
    aktivna: aktivnaCesta,
    posledna: vysl?.zaznam ? { zaznam: vysl.zaznam.slice(-8), prehra: !!vysl.prehra, id: posledna.id } : null,
    mapa: mapa(),
    znacky: require('./mapa').znacky(p.hrac_id),
    ikonyZnaciek: require('./mapa').IKONY,
    vrstvy: require('./mapa').vrstvy(p),
    ukryty: UK.mojeUkryty(p.hrac_id).map(u => ({ id: u.id, z: u.z, do: u.do_stanice, nazov: u.nazov, uroven: u.uroven, ikona: data.ukryt.urovne[u.uroven - 1].ikona })),
  };
}

module.exports = { zacni, dalej, volba, miestnost, skrysa, stavbaUkrytu, poBoji, prehlad, aktivna, dorazit: dalej };
