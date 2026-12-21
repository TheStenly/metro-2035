// Cestovanie medzi stanicami (zjednodušené – úseky z data/stanice/spojenia.json, mapa príde v etape 5).
// Časovaná aktivita ako prieskum: zacni -> beží čas -> dorazit. Pri príchode hod k20 na prežitie:
//   neúspech = zranenie, kritický neúspech = zranenie a strata časti nábojov (prepadnutie).
// Spoločníci (NPC) cestujú s hráčom. Stav aktivity ide len dopredu, príchod sa nedá vybrať dvakrát.

const db = require('../db');
const data = require('../data');
const kocky = require('./kocky');
const cas = require('./cas');
const postava = require('./postava');

const aktivna = hracId => db.prepare("SELECT * FROM aktivity WHERE hrac_id = ? AND typ = 'cesta' AND stav != 'hotova' ORDER BY id DESC").get(hracId);
const spojenia = stanica => data.spojenia.filter(s => s.z === stanica || s.do === stanica).map(s => ({ ...s, ciel: s.z === stanica ? s.do : s.z }));

function zacni(p, ciel) {
  const s = spojenia(p.stanica).find(x => x.ciel === ciel);
  if (!s) return { chyba: 'Tam sa odtiaľto priamo nedostaneš.' };
  if (aktivna(p.hrac_id)) return { chyba: 'Už cestuješ.' };
  if (require('./prieskum').aktivna(p.hrac_id)) return { chyba: 'Najprv dokonči prieskum.' };
  if (require('./boj').nacitaj(p.hrac_id)) return { chyba: 'Práve bojuješ.' };
  const st = postava.statistiky(p);
  if (p.zivoty < st.maxZivoty * 0.25) return { chyba: 'Si príliš zranený na cestu.' };
  if (require('./inventar').nesena(p.hrac_id) > st.nosnost) return { chyba: 'Nesieš priveľa. Daj niečo do skladu.' };
  const t = cas.teraz();
  db.prepare("INSERT INTO aktivity (hrac_id, typ, stanica, data, zaciatok, koniec, stav) VALUES (?, 'cesta', ?, ?, ?, ?, 'prebieha')")
    .run(p.hrac_id, p.stanica, JSON.stringify({ ciel, dc: s.dc }), t, t + cas.minut(s.minuty));
  return { ok: true, sprava: `Vyrážaš na stanicu ${data.stanicePodlaId[ciel].nazov}.` };
}

function dorazit(p) {
  return db.transakcia(() => {
    const a = aktivna(p.hrac_id);
    if (!a) return { chyba: 'Necestuješ.' };
    if (cas.teraz() < a.koniec) return { chyba: 'Ešte si nedorazil.' };
    const d = JSON.parse(a.data);
    const h = postava.hodNaSkill(p, 'prezitie', d.dc, 'cesta:' + d.ciel);
    const casti = [`🎲 Cesta: ${h.k20}${h.bonus >= 0 ? '+' : ''}${h.bonus}=${h.spolu} vs ${h.dc}`];
    if (!kocky.aspoňCiastocne(h.vysledok)) {
      const dmg = kocky.medzi([3, 10]);
      const z = postava.zmenZivoty(p.hrac_id, -dmg);
      if (z <= 0) db.prepare('UPDATE postavy SET zivoty = 1 WHERE hrac_id = ?').run(p.hrac_id);
      casti.push(`v tme si sa zranil (−${dmg} ❤)`);
      if (h.vysledok === 'kritickyNeuspech') {
        const strata = Math.floor(p.naboje * 0.15);
        db.prepare('UPDATE postavy SET naboje = naboje - ? WHERE hrac_id = ?').run(strata, p.hrac_id);
        casti.push(`prepadli ťa a vzali ${strata} 💰`);
      }
    } else casti.push(h.vysledok === 'ciastocny' ? 'cesta bola únavná, ale prešiel si' : 'cesta prebehla bez problémov');
    db.prepare('UPDATE postavy SET stanica = ?, zivoty_cas = ? WHERE hrac_id = ?').run(d.ciel, cas.teraz(), p.hrac_id);
    db.prepare("UPDATE aktivity SET stav = 'hotova', vysledok = ? WHERE id = ?").run(JSON.stringify({ text: casti.join(', ') }), a.id);
    postava.zapisDennik(p.hrac_id, `Dorazil si na stanicu ${data.stanicePodlaId[d.ciel].nazov}.`);
    postava.pridajXp(p.hrac_id, 5);
    return { ok: true, sprava: `${data.stanicePodlaId[d.ciel].nazov}: ${casti.join(', ')}.` };
  });
}

function prehlad(p) {
  const a = aktivna(p.hrac_id);
  return {
    spojenia: spojenia(p.stanica).map(s => ({ ciel: s.ciel, nazov: data.stanicePodlaId[s.ciel].nazov, linka: data.stanicePodlaId[s.ciel].linka, minuty: s.minuty, trvanieMs: cas.minut(s.minuty), dc: s.dc, popis: s.popis,
      sanca: kocky.sance(postava.bonusHodu(p, 'prezitie').spolu, s.dc).ciastocny })),
    aktivna: a ? { ciel: JSON.parse(a.data).ciel, nazov: data.stanicePodlaId[JSON.parse(a.data).ciel].nazov, zaciatok: a.zaciatok, koniec: a.koniec } : null,
  };
}

module.exports = { zacni, dorazit, prehlad, aktivna };
