// Správa stanice: vláda, zákony, hodnoty, obyvatelia, ekonomika, investície, bezpečnosť, udalosti, diplomacia, história.
// Všetko počíta server. Táto obrazovka len zobrazuje a posiela požiadavky. Pri každom rozhodnutí ukazuje
// cenu, kto ho smie urobiť, výhody aj nevýhody.
import { obsah, esc, ikonaPredmetu, obr, obrUrl, banner } from '../ui.js';
import { akcia } from '../main.js';
import { api } from '../api.js';

let podsekcia = sessionStorage.getItem('spravaPodsekcia') || 'prehlad';
let data = null, nacitavam = false, otvorenaOblast = null;
const PODSEKCIE = [
  ['prehlad', 'Prehľad'], ['vlada', 'Vláda'], ['zakony', 'Zákony'], ['hodnoty', 'Hodnoty'], ['obyvatelia', 'Obyvatelia'],
  ['ekonomika', 'Ekonomika'], ['investicie', 'Investície'], ['bezpecnost', 'Bezpečnosť'], ['udalosti', 'Udalosti'],
  ['diplomacia', 'Diplomacia'], ['vztahy', 'Vzťahy'], ['moc', 'Cesty k moci'], ['risa', 'Ríša'], ['historia', 'História'],
];
const ZASOBA = { jedlo: ['🍄', 'Jedlo'], voda: ['💧', 'Voda'], energia: ['🔌', 'Energia'] };
const STAV_SKUPINY = { podpora: ['podporuje vedenie', 'var(--zelena)'], neutralni: ['čaká, čo bude', 'var(--slabe)'], protest: ['protestuje', 'var(--zlato)'], strajk: ['štrajkuje', 'var(--cervena)'] };
const STAV_NAVRHU = { hlasuje: 'hlasuje sa', prijaty: '✅ prijatý', zamietnuty: '❌ zamietnutý', vetovany: '⛔ vetovaný', neplatny: '⚪ neplatný' };
// Dlhé časy (hodiny) čitateľne: „5 h 20 min“.
const trvanie = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const zoznam = (pole, trieda = '') => (pole?.length ? `<ul class="drobny ${trieda}">${pole.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
const kto = arr => (arr.length ? `<small class="slabe">Smie: ${esc(arr.join(', '))}</small>` : '');
const hodnotaPruh = (h, sirka = true) => `<div class="hodnota-riadok"><span>${esc(h.ikona)} ${esc(h.nazov)}</span>
  <div class="pruh maly${sirka ? '' : ''}"><span style="width:${h.hodnota}%"></span><i class="ciel" style="left:${h.ciel}%"></i><b>${h.hodnota}${h.ciel !== h.hodnota ? ` → ${h.ciel}` : ''}</b></div></div>`;

async function nacitaj(s) {
  if (nacitavam) return;
  nacitavam = true;
  try { data = await api('GET', '/sprava'); }
  catch (e) { data = { chyba: e.message }; }
  nacitavam = false;
  if (document.getElementById('sprava')) zobrazSpravu(s, false);
}
// Akcia správy: server zapíše zmenu, potom sa prehľad načíta znova.
async function urob(cesta, telo, s) {
  const r = await akcia(cesta, telo, x => x.sprava || 'Hotovo.');
  if (r) { data = null; nacitaj(s); }
}

export function zobrazSpravu(s, obnovit = true, hlavicka = '') {
  if (obnovit || !data) nacitaj(s);
  const d = data;
  const el = document.getElementById('sprava') || (() => { obsah().innerHTML = hlavicka + '<div id="sprava"></div>'; return document.getElementById('sprava'); })();
  if (!d) { el.innerHTML = '<section class="karta"><p class="slabe">Načítavam záznamy rady…</p></section>'; return; }
  if (d.chyba) { el.innerHTML = `<section class="karta"><p class="chyba">${esc(d.chyba)}</p></section>`; return; }
  if (d.divoka) {   // neobsadená stanica: podmienky obsadenia
    const mozem = d.podmienky.length && d.podmienky.every(x => x.splnene);
    const risa = d.cesta === 'risa';
    el.innerHTML = `<section class="karta"><h3>🏚 ${esc(d.nazov)} – ${d.obsadena ? 'osídlená' : 'neobsadená stanica'}</h3>
      ${d.obsadena ? `<p><small>Stanicu osídlil ${esc(d.obsadena.hlavna)}.</small></p>` : `<p><small>Nikto tu nevládne. Kto stanicu pozná a privedie ľudí, môže ju osídliť.
        ${risa ? `Vedieš stanicu ${esc(d.hlavna)}, takže nová stanica sa pripojí k tvojej ríši, prevezme jej zákony a ústavu a riadiš ju ako svoju.` : 'Stane sa tvojou vlastnou stanicou a ty jej vodcom. Osadníkov naverbuješ na obývaných staniciach (Stanica → Život → Osadníci).'}</small></p>
      <ul class="drobny podmienky">${d.podmienky.map(x => `<li class="${x.splnene ? 'ok' : 'chyba'}">${x.splnene ? '✅' : '❌'} ${esc(x.text)}</li>`).join('')}</ul>
      <button class="maly" data-obsadit ${mozem ? '' : 'disabled'}>Obsadiť stanicu</button>`}</section>`;
    const b = el.querySelector('[data-obsadit]');
    const otazka = risa
      ? `Zaplatiť ${d.obsadenie.cena} 💰 z pokladnice a vyslať ${d.osadnici >= d.obsadenie.osadnici ? `svojich ${d.osadnici}` : d.obsadenie.osadnici} osadníkov?`
      : `Zaplatiť ${d.obsadenie.cenaSamostatne} 💰 a usadiť tu svojich ${d.osadnici} osadníkov? Staneš sa občanom a vodcom tejto stanice.`;
    if (b) b.onclick = () => { if (confirm(otazka)) urob('/stanica/obsadit', {}, s); };
    return;
  }
  const cipy = `<div class="cipy">${PODSEKCIE.map(([id, n]) => `<button class="cip ${podsekcia === id ? 'aktivny' : ''}" data-pod="${id}">${n}${id === 'udalosti' && d.udalosti.length ? ' ❗' : ''}${id === 'moc' && d.moc.mojeRozhodnutia.length ? ' ⚖️' : ''}${id === 'risa' && (d.rise.hrozby.length || d.rise.ponuky.length) ? ' ⚠️' : ''}${id === 'vlada' && d.navrhy.some(n2 => n2.mozemHlasovat) ? ' 🗳️' : ''}</button>`).join('')}</div>`;
  const obsahy = { prehlad, vlada, zakony, hodnoty, obyvatelia, ekonomika, investicie, bezpecnost, udalosti, diplomacia, vztahy, moc, risa, historia };
  el.innerHTML = `${mojeMiesto(d)}${cipy}${(obsahy[podsekcia] || prehlad)(d)}`;
  napoj(el, d, s);
}

// Hlavička: moje postavenie na stanici (občan, vplyv, funkcie).
function mojeMiesto(d) {
  const j = d.ja;
  let text, tlacidlo = '';
  if (!j.obcan) {
    text = j.obcanInde ? `Si občan stanice ${esc(j.obcanInde)}. Tu si cudzinec – platíš vstupné a clá podľa miestnych zákonov.` : 'Nie si občanom žiadnej stanice.';
    if (j.tuSom) tlacidlo = '<button class="maly" data-obcan>Stať sa občanom</button>';
  } else if (!j.vRade) {
    text = `Si občan. Vplyv ${j.vplyv} / ${j.vplyvNaVstup} potrebných na vstup do rady. Vplyv získaš darmi pokladnici a surovinami na stavby (Ekonomika).`;
    tlacidlo = `<button class="maly" data-rada ${j.vplyv >= j.vplyvNaVstup ? '' : 'disabled'}>Vstúpiť do rady</button>`;
  } else {
    text = `Si ${j.vodca ? '<b>vodca stanice</b>' : 'člen rady'}${j.funkcie.filter(f => f !== 'rada' && f !== 'vodca').length ? ` (${j.funkcie.filter(f => f !== 'rada' && f !== 'vodca').map(f => d.funkcie.find(x => x.id === f)?.nazov || f).join(', ')})` : ''}. Vplyv ${j.vplyv}.`;
    tlacidlo = '<button class="maly vedlajsie" data-odstup>Odstúpiť z rady</button>';
  }
  return `<section class="karta sprava-ja"><div><h3>🏛️ Správa stanice ${esc(d.nazov)}</h3><p><small>${text}</small></p></div>${tlacidlo}</section>`;
}

function prehlad(d) {
  const hl = ['spokojnost', 'dovera', 'bezpecnost', 'zivotnaUroven'].map(id => d.hodnoty.find(h => h.id === id));
  return `<section class="karta"><h3>${esc(d.forma.nazov)}</h3><p class="slabe"><small>${esc(d.forma.popis)}</small></p>
    <div class="sprava-cisla"><div><b>👑</b><span>${esc(d.vodca.meno)}</span><small>vodca</small></div><div><b>👥 ${d.obyvatelia}</b><small>obyvateľov</small></div>
      <div><b>💰 ${d.rozpocet}</b><small>pokladnica</small></div></div>
    ${d.zasoby.map(z => `<div class="hodnota-riadok"><span>${ZASOBA[z.id][0]} ${ZASOBA[z.id][1]}</span><div class="pruh maly ${z.dni < 2 ? 'hp' : 'vaha'}"><span style="width:${Math.min(100, z.dni * 10)}%"></span><b>${z.dni} dní</b></div></div>`).join('')}
    ${hl.map(h => hodnotaPruh(h)).join('')}
    </section>
    ${d.udalosti.length ? `<section class="karta upozornenie"><b>❗ ${esc(d.udalosti[0].nazov)}</b><p><small>${esc(d.udalosti[0].text)}</small></p><button class="maly" data-ides="udalosti">Rozhodnúť</button></section>` : ''}
    ${d.navrhy.length ? `<section class="karta"><b>🗳️ Hlasuje sa</b>${d.navrhy.map(n => `<p><small>${esc(n.nazov)} – ${n.hlasy.length}/${n.volicov} hlasov</small></p>`).join('')}<button class="maly" data-ides="vlada">Na hlasovanie</button></section>` : ''}
    <section class="karta"><b>📜 Naposledy</b>${d.historia.slice(0, 5).map(h => `<p class="historia-riadok"><small>${esc(h.text)}</small></p>`).join('')}</section>`;
}

function navrhKarta(n) {
  const za = n.hlasy.filter(h => h.hlas === 1).length, proti = n.hlasy.filter(h => h.hlas === -1).length;
  return `<div class="navrh"><b>${esc(n.nazov)}</b> <small class="slabe">${STAV_NAVRHU[n.stav]}${n.stav === 'hlasuje' ? ` · končí o ${trvanie(n.koniec - Date.now())}` : ''}</small>
    <small>Navrhol ${esc(n.navrhol)}${n.zmena.length ? ` · zmena: ${esc(n.zmena.join(', '))}` : ''}</small>
    <small>Za ${za} · proti ${proti} · zdržali sa ${n.hlasy.length - za - proti} · volí ${n.volicov}${n.vysledok ? ` · ${esc(n.vysledok.dovod)}` : ''}</small>
    <details><summary><small>Ako kto hlasoval</small></summary>${n.hlasy.map(h => `<small class="hlas">${h.hlas === 1 ? '👍' : h.hlas === -1 ? '👎' : '✋'} ${esc(h.meno)}${h.dovod ? ` – ${esc(h.dovod)}` : ''}</small>`).join('')}</details>
    ${n.mozemHlasovat ? `<div class="tlacidla"><button class="maly" data-hlas="${n.id}" data-h="1">👍 Za</button><button class="maly vedlajsie" data-hlas="${n.id}" data-h="-1">👎 Proti</button><button class="maly vedlajsie" data-hlas="${n.id}" data-h="0">Zdržať sa</button></div>` : ''}</div>`;
}

function vlada(d) {
  const f = d.forma, j = d.ja, smieNavrh = j.prava.includes('navrh'), smieMenovat = j.prava.includes('menovanie');
  const kandidati = d.rada.filter(r => !r.vodca);
  return `<section class="karta"><h3>👑 ${esc(f.nazov)}</h3><p><small>${esc(f.popis)}</small></p>
      <small class="slabe">Volia: ${f.volici === 'obcania' ? 'všetci občania a rada' : 'členovia rady'} · zákon: väčšina ${Math.round(f.potrebaZakon * 100)} % · ústava ${Math.round(f.potrebaUstava * 100)} % · nový vodca ${Math.round(f.potrebaVodca * 100)} %${f.veto ? ' · vodca má veto' : ''}${f.vodcaRozhoduje ? ' · bez súhlasu vodcu nič neprejde' : ''}</small></section>
    <section class="karta"><h3>👑 Vodca: ${esc(d.vodca.meno)}</h3>
      <p><small>Vodca sa nevolí. Miesto sa uvoľní, len keď zomrie alebo odstúpi. Odstúpi sám, ak ho ľudia dlho nepodporujú (nízka dôvera a spokojnosť ${d.vodca.limit} h za sebou) alebo po povstaní.</small></p>
      ${d.vodca.nizkaPodpora ? `<p class="chyba"><small>Podpora vodcu je nízka už ${d.vodca.nizkaPodpora} h z ${d.vodca.limit}.</small></p>` : ''}
      ${d.vodca.nastupca ? `<small class="slabe">Keby sa miesto uvoľnilo, nastúpi ${esc(d.vodca.nastupca.meno)} (podpora ${d.vodca.nastupca.podpora} v rade). Podporu NPC v rade získaš dobrým vzťahom s nimi.</small>` : ''}
      ${j.vodca ? '<button class="maly vedlajsie" data-odstup-vodca>Odstúpiť z čela stanice</button>' : ''}</section>
    <section class="karta"><h3>Rada stanice</h3>${d.rada.map(r => `<div class="clen"><b>${r.vodca ? '👑 ' : ''}${esc(r.meno)}${r.ja ? ' (ty)' : ''}</b>
      <small class="slabe">${r.npc ? 'NPC' : 'hráč'}${r.funkcia ? ` · ${esc(d.funkcie.find(x => x.id === r.funkcia)?.nazov)}` : ''}${r.politika ? ` · ${esc(r.politika)}` : ''}</small></div>`).join('')}
      <h4>Funkcie</h4>${d.funkcie.map(fn => `<div class="clen"><b>${esc(fn.nazov)}</b><small class="slabe">${fn.meno ? esc(fn.meno) : 'neobsadené'}</small>
        ${smieMenovat ? `<select data-menuj="${fn.id}"><option value="">— ${fn.meno ? 'odvolať' : 'vyber'} —</option>${kandidati.map(k => `<option value="${esc(k.kto)}" ${k.kto === fn.kto ? 'selected' : ''}>${esc(k.meno)}</option>`).join('')}</select>` : ''}</div>`).join('')}
      ${kto(d.opravnenia.menovanie)}</section>
    <section class="karta"><h3>🗳️ Hlasovania</h3>${d.navrhy.length ? d.navrhy.map(navrhKarta).join('') : '<p class="slabe"><small>Práve sa o ničom nehlasuje.</small></p>'}
      ${smieNavrh ? `<h4>Navrhnúť</h4>
        <label><small>Zmena ústavy (forma vlády)</small><select id="forma">${d.formy.filter(x => x.id !== f.id).map(x => `<option value="${x.id}">${esc(x.nazov)}</option>`).join('')}</select></label>
        <button class="maly" data-navrh-ustava>Navrhnúť zmenu ústavy</button>
        <small class="slabe">Zákony navrhuješ v záložke Zákony.</small>` : d.podRisou ? `<p class="slabe"><small>Stanica patrí do ríše – zákony a ústavu určuje hlavná stanica ${esc(d.podRisou)}.</small></p>` : `<p class="slabe"><small>Návrhy podávajú: ${esc(d.opravnenia.navrh.join(', '))}.</small></p>`}</section>
    <section class="karta"><h3>Výsledky hlasovaní</h3>${d.hlasovania.length ? d.hlasovania.map(navrhKarta).join('') : '<p class="slabe"><small>Zatiaľ nič.</small></p>'}</section>
    <section class="karta"><h3>Formy vlády</h3>${d.formy.map(x => `<details><summary>${esc(x.nazov)}${x.id === f.id ? ' (platí)' : ''}</summary><small>${esc(x.popis)}</small></details>`).join('')}</section>`;
}

function zakonKarta(z, d) {
  const smie = d.ja.prava.includes('navrh');
  const otvorena = otvorenaOblast === z.id;
  const platny = z.moznosti.find(m => m.id === z.platny);
  return `<section class="karta zakon"><div class="zakon-hlava" data-oblast="${z.id}"><div><b>${esc(z.nazov)}</b><small>${esc(platny.nazov)}${z.hlasuje ? ' · 🗳️ hlasuje sa' : ''}</small></div><span>${otvorena ? '▲' : '▼'}</span></div>
    ${otvorena ? `<p class="slabe"><small>${esc(z.popis)}</small></p>${z.moznosti.map(m => `<div class="moznost ${m.id === z.platny ? 'platna' : ''}">
      <b>${esc(m.nazov)}</b>${m.id === z.platny ? ' <small>(platí)</small>' : ''}<small>${esc(m.popis)}</small>
      <div class="plusy-minusy">${zoznam(m.plusy, 'plus')}${zoznam(m.minusy, 'minus')}</div>
      <small class="slabe">${esc([...m.hodnoty, ...m.efekty].join(' · '))}</small>
      ${m.id !== z.platny && smie && !z.hlasuje ? `<button class="maly" data-navrh-zakon="${z.id}" data-zakon="${m.id}">Navrhnúť</button>` : ''}</div>`).join('')}
      ${smie ? '' : d.podRisou ? `<small class="slabe">Zákony tejto stanice určuje hlavná stanica ríše ${esc(d.podRisou)}.</small>` : `<small class="slabe">Navrhujú členovia rady, hlasuje podľa ústavy.</small>`}` : ''}</section>`;
}
const zakony = d => `<p class="slabe"><small>Každý zákon má výhody aj nevýhody. Zmena prejde len hlasovaním (${esc(d.forma.nazov)}).</small></p>${d.zakony.map(z => zakonKarta(z, d)).join('')}`;

function hodnoty(d) {
  return `<section class="karta"><h3>Základné hodnoty</h3><p class="slabe"><small>Čiarka ukazuje cieľ. Hodnota sa k nemu posunie o 1 bod za hodinu. Udalosti ju môžu prudko zmeniť.</small></p>
    ${d.hodnoty.map(h => `${hodnotaPruh(h)}<details class="dovody"><summary><small>${esc(h.popis)}</small></summary>${h.dovody.map(x => `<small>${esc(x.odkial)}: ${x.h > 0 && x.odkial !== 'Základ stanice' ? '+' : ''}${x.h}</small>`).join('')}${h.odvodena ? '<small>Počíta sa zo spokojnosti skupín obyvateľov.</small>' : ''}</details>`).join('')}</section>`;
}

function obyvatelia(d) {
  return `<section class="karta"><h3>👥 ${d.obyvatelia} obyvateľov</h3><p class="slabe"><small>Miesta na bývanie: ${d.kapacita}. Pri spokojnosti pod 30 ľudia odchádzajú, nad 65 prichádzajú (ak je kde bývať).</small></p>
    ${d.skupiny.map(g => `<div class="skupina"><b>${esc(g.ikona)} ${esc(g.nazov)}</b> <small class="slabe">~${g.pocet}</small>
      <div class="pruh maly"><span style="width:${g.spokojnost}%;background:${STAV_SKUPINY[g.stav][1]}"></span><b>${g.spokojnost} – ${STAV_SKUPINY[g.stav][0]}</b></div>
      <small class="slabe">${esc(g.popis)} Záleží im na: ${esc(g.zaujmy.join(', '))}.</small></div>`).join('')}</section>`;
}

function ekonomika(d) {
  const j = d.ja;
  return `<section class="karta"><h3>💰 Pokladnica: ${d.rozpocet}</h3><p><small>Denne: príjem +${d.financie.prijem}, výdavky −${d.financie.vydavky}. Ďalšie príjmy: dane z obchodu a koristi, vstupné, dary.</small></p>
      ${j.tuSom ? `<div class="dar"><input type="number" min="1" id="darNaboje" placeholder="Počet nábojov"><button class="maly" data-dar>Darovať</button></div>` : '<p class="slabe"><small>Darovať môžeš, keď si na stanici.</small></p>'}</section>
    <section class="karta"><h3>Zásoby</h3>${d.zasoby.map(z => `<p><small>${ZASOBA[z.id][0]} ${ZASOBA[z.id][1]}: ${z.mnozstvo} (spotreba ${z.spotreba}/deň, vydrží ${z.dni} dní)</small></p>`).join('')}</section>
    <section class="karta"><h3>📦 Sklad surovín na stavby</h3>${d.sklad.length ? d.sklad.map(x => `<small class="sklad">${esc(x.ikona)} ${esc(x.nazov)} ×${x.n}</small>`).join('') : '<p class="slabe"><small>Prázdny.</small></p>'}
      ${j.tuSom && j.darovatelne.length ? `<h4>Darovať zo svojich vecí</h4>${j.darovatelne.map(x => `<div class="riadok-predmetu">${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b> ×${x.n}</div><button class="maly" data-dar-sur="${x.id}" data-n="${x.n}">Darovať</button></div>`).join('')}` : ''}</section>
    <section class="karta"><h3>Čo platí na stanici</h3>${zoznam(d.efekty)}${d.docasne.length ? `<h4>Dočasné opatrenia</h4>${d.docasne.map(x => `<p><small>${esc(x.nazov)} (ešte ${trvanie(x.do - Date.now())}): ${esc(x.popis.join(', '))}</small></p>`).join('')}` : ''}
      <details><summary><small>Odkiaľ to je</small></summary>${d.zdroje.map(z => `<small>${esc(z.odkial)}: ${esc(z.popis.join(', '))}</small>`).join('')}</details></section>
    ${d.zakony.filter(z => ['praca', 'jedlo', 'obchod', 'vlastnictvo', 'prispevky', 'rodiny'].includes(z.id)).map(z => zakonKarta(z, d)).join('')}`;
}

// Investície (stavby stanice) – používa aj prechádzka po stanici (panel „Stavať“).
export function investicie(d) {
  const smie = d.ja.prava.includes('stavba');
  return `<p class="slabe"><small>Stavby platí pokladnica stanice. Suroviny sa berú zo skladu, chýbajúce sa dajú dokúpiť od karaván za dvojnásobok. Počas stavby chýbajú pracovníci vo výrobe.</small></p>${kto(d.opravnenia.stavba)}
  ${d.stavby.map(s => `<section class="karta stavba"><b><span class="znak">${obr('stavby', s.id, esc(s.ikona))}</span> ${esc(s.nazov)}</b> <small class="slabe">úroveň ${s.uroven}/${s.max}</small><p><small>${esc(s.popis)}</small></p>
    ${s.staviaDo ? `<p><small>🏗️ Stavia sa, hotové o ${trvanie(s.staviaDo - Date.now())}.</small></p>` : ''}
    ${s.dalsia && !s.staviaDo ? `<small>Ďalšia úroveň: 💰 ${s.dalsia.naboje} · ${s.dalsia.hodin} h · ${s.dalsia.pracovnici} pracovníkov</small>
      <small>Suroviny: ${s.dalsia.suroviny.map(x => `<span class="${x.mame >= x.n ? 'ok' : 'chyba'}">${esc(x.nazov)} ${x.mame}/${x.n}</span>`).join(', ')}</small>
      <small class="plus">Prinesie: ${esc([...s.dalsia.hodnoty, ...s.dalsia.efekty, ...s.dalsia.produkcia].join(', ') || '—')}</small>
      ${s.dalsia.energia ? `<small class="minus">${esc(s.dalsia.energia)}</small>` : ''}
      ${smie ? `<div class="tlacidla"><button class="maly" data-stavba="${s.id}" ${s.dalsia.dokupit || d.rozpocet < s.dalsia.naboje ? 'disabled' : ''}>Stavať (💰 ${s.dalsia.naboje})</button>${s.dalsia.dokupit ? `<button class="maly vedlajsie" data-stavba="${s.id}" data-dokupit="1" ${d.rozpocet < s.dalsia.naboje + s.dalsia.dokupit ? 'disabled' : ''}>Dokúpiť suroviny a stavať (💰 ${s.dalsia.naboje + s.dalsia.dokupit})</button>` : ''}</div>` : ''}` : ''}
    ${!s.dalsia ? '<small class="slabe">Najvyššia úroveň.</small>' : ''}</section>`).join('')}`;
}

function bezpecnost(d) {
  const h = ['bezpecnost', 'militarizacia', 'disciplina', 'sloboda'].map(id => d.hodnoty.find(x => x.id === id));
  const velitel = d.funkcie.find(f => f.id === 'obrana');
  return `<section class="karta"><h3>🛡️ Bezpečnosť</h3>${h.map(x => hodnotaPruh(x)).join('')}<p><small>Veliteľ obrany: ${esc(velitel?.meno || 'neobsadené – velí vodca')}</small></p>
    <p class="slabe"><small>Opevnenie, tunely a povinná služba znižujú náročnosť ciest zo stanice. Nízka bezpečnosť privádza sabotáže a ozbrojencov.</small></p></section>
    ${d.stavby.filter(s => ['opevnenie', 'policia'].includes(s.id)).map(s => `<section class="karta"><b>${esc(s.ikona)} ${esc(s.nazov)}</b> <small>úroveň ${s.uroven}/${s.max}</small> <button class="maly vedlajsie" data-ides="investicie">Investície</button></section>`).join('')}
    ${d.zakony.filter(z => ['armada', 'zbrane', 'tresty', 'cudzinci', 'pohyb', 'protest'].includes(z.id)).map(z => zakonKarta(z, d)).join('')}`;
}

function udalosti(d) {
  if (!d.udalosti.length) return '<section class="karta"><p class="slabe"><small>Na stanici je pokoj. Keď niečo príde (hlad, štrajk, utečenci…), rozhodne sa tu.</small></p></section>';
  return d.udalosti.map(u => `<section class="karta udalost">${banner(obrUrl('udalosti-stanice', u.typ))}<h3>${esc(u.nazov)}</h3><p>${esc(u.text)}</p>
    <small class="slabe">Ak nikto s právomocou nerozhodne do ${trvanie(u.lehota - Date.now())}, rozhodne rada podľa svojich hodnôt. ${esc(kto(u.kto).replace(/<[^>]+>/g, ''))}</small>
    ${u.moznosti.map(m => `<div class="moznost"><b>${esc(m.text)}</b>${zoznam(m.dosledky)}
      ${d.mozemRozhodnut[u.id] ? `<button class="maly" data-udalost="${u.id}" data-volba="${m.id}" ${m.mozne ? '' : 'disabled'}>${m.mozne ? 'Rozhodnúť' : 'Pokladnica nestačí'}</button>` : ''}</div>`).join('')}</section>`).join('');
}

function diplomacia(d) {
  const smie = d.ja.prava.includes('diplomacia'), D = d.diplomacia;
  return `${d.podRisou ? `<section class="karta"><p><small>Diplomaciu vedie hlavná stanica ríše ${esc(d.podRisou)}. Jej dohody platia aj tu.</small></p></section>` : kto(d.opravnenia.diplomacia)}
    ${D.ponuky.length ? `<section class="karta"><h3>📨 Ponuky</h3>${D.ponuky.map(x => `<p><small>${esc(x.od)} → ${esc(x.pre)}: ${esc(x.nazov)}</small>${x.prichadzajuca && smie ? `<span class="tlacidla"><button class="maly" data-odpoved="${x.id}" data-prijat="1">Prijať</button><button class="maly vedlajsie" data-odpoved="${x.id}" data-prijat="0">Odmietnuť</button></span>` : ''}</p>`).join('')}</section>` : ''}
    ${D.stanice.map(s => `<section class="karta"><b>${esc(s.nazov)}</b> <small class="slabe">vzťah ${s.vztah > 0 ? '+' : ''}${s.vztah} · ${esc(s.forma)} · vedie ${esc(s.vodca)}</small>
      ${s.dohody.length ? `<p>${s.dohody.map(x => `<small class="dohoda">${esc(x.ikona)} ${esc(x.nazov)}${x.smer === 'my' ? ' (naša)' : x.smer === 'oni' ? ' (ich)' : ''}${smie && x.smer !== 'oni' ? ` <button class="mini" data-zrus="${x.id}">zrušiť</button>` : ''}</small>`).join('')}</p>` : '<p class="slabe"><small>Bez dohôd.</small></p>'}
      ${smie ? `<div class="dar"><select data-dohoda-typ="${s.id}">${D.druhy.map(x => `<option value="${x.id}">${esc(x.ikona)} ${esc(x.nazov)}${x.obojstranna ? ` (vzťah ≥ ${x.minVztah})` : ' (jednostranne)'}</option>`).join('')}</select><button class="maly" data-dohoda="${s.id}">Navrhnúť</button></div>` : ''}</section>`).join('')}
    <section class="karta"><h3>Druhy dohôd</h3>${D.druhy.map(x => `<p><small>${esc(x.ikona)} <b>${esc(x.nazov)}</b> – ${esc(x.popis)} Vzťah ${x.vztah > 0 ? '+' : ''}${x.vztah}.</small></p>`).join('')}
      <p class="slabe"><small>Vojna, územné spory a podpora opozície v iných staniciach: pripravujú sa.</small></p></section>`;
}

const vztahy = d => `<section class="karta"><h3>Vzťahy s ostatnými stanicami</h3>${d.diplomacia.stanice.map(s => `<div class="hodnota-riadok"><span>${esc(s.nazov)}</span>
  <div class="pruh maly ${s.vztah < 0 ? 'hp' : 'vaha'}"><span style="width:${Math.abs(s.vztah)}%"></span><b>${s.vztah > 0 ? '+' : ''}${s.vztah}</b></div></div>
  <small class="slabe">${esc(s.forma)} · ${esc(s.vodca)}${s.dohody.length ? ' · ' + s.dohody.map(x => x.ikona + ' ' + x.nazov).join(', ') : ''}</small>`).join('')}
  <p class="slabe"><small>Vzťahy menia dohody, embargá a clá. Obojstranné dohody vyžadujú dobrý vzťah.</small></p></section>`;

// Cesty k moci: výzva, škandál, vydieranie, prevrat, atentát. Každá akcia ukazuje šancu a riziko.
function moc(d) {
  const m = d.moc, L = m.lehoty || {};
  const lehota = t => (L[t] ? ` (o ${L[t]} h)` : '');
  const trest = Object.entries(m.tresty).filter(([k]) => !k.startsWith('_')).map(([, t]) => `<li><b>${esc(t.nazov)}</b> – ${esc(t.popis)}</li>`).join('');
  return `${m.mojeRozhodnutia.map(t => `<section class="karta upozornenie"><h3>⚖️ Rozhodni o treste</h3><p><small>${esc(t.kto)} sa ťa pokúsil zvrhnúť (${esc(t.cin)}). Ak nerozhodneš do ${trvanie(t.lehota - Date.now())}, bude vyhnaný.</small></p>
      <div class="tlacidla">${Object.entries(m.tresty).filter(([k]) => !k.startsWith('_')).map(([id, x]) => `<button class="maly ${id === 'poprava' ? 'nebezpecne' : ''}" data-trest="${t.id}" data-volba="${id}">${esc(x.nazov)}</button>`).join('')}</div></section>`).join('')}
    ${m.vyhnanstva.length ? `<section class="karta"><p class="chyba"><small>Si vyhnaný: ${m.vyhnanstva.map(v => `${esc(v.stanica)} (ešte ${trvanie(v.do - Date.now())})`).join(', ')}.</small></p></section>` : ''}
    ${m.mojeTresty.filter(t => t.vysledok).slice(0, 2).map(t => `<section class="karta"><small class="slabe">${esc(t.vysledok)}</small></section>`).join('')}
    <section class="karta"><h3>Cesty k moci</h3><p><small>Vodca sa nevolí. Kto chce vládnuť, musí ho prinútiť odstúpiť, alebo ho zvrhnúť. Pri neúspechu o tvojom treste rozhodne ten, na koho si útočil:</small></p><ul class="drobny">${trest}</ul>
      ${m.zaklad ? `<p class="chyba"><small>${esc(m.zaklad)}</small></p>` : ''}</section>
    ${m.zaklad ? '' : `
    <section class="karta"><h3>🤝 Podpora a výzva na odstúpenie</h3><p><small>Podporuje ťa ${m.podpora.za} z ${m.podpora.z} NPC v rade (na výzvu treba ${m.vyzvaTreba}). Podporu získaš dobrým vzťahom (dary, úlohy) alebo vydieraním.</small></p>
      <button class="maly" data-moc="vyzva" ${m.vRade && m.podpora.za >= m.vyzvaTreba && !L.vyzva ? '' : 'disabled'}>Vyzvať ${esc(m.vodca)} na odstúpenie${lehota('vyzva')}</button>${m.vRade ? '' : '<small class="slabe">Vyzvať vodcu môže len člen rady.</small>'}</section>
    <section class="karta"><h3>📰 Škandály</h3><p><small>Pátranie stojí ${m.skandal.cena} 💰, šanca niečo nájsť ${m.skandal.sanca} %. Pri veľkom neúspechu sa cieľ dozvie, že sa na neho vypytuješ. Tajomstvá, ktoré ti prezradili NPC z rady, sa objavia tu samy.</small></p>
      <div class="dar"><select id="mocCiel">${m.ciele.map(c => `<option value="${esc(c.kto)}">${c.vodca ? '👑 ' : ''}${esc(c.meno)}</option>`).join('')}</select><button class="maly" data-moc="patraj" ${L.skandal ? 'disabled' : ''}>Pátrať${lehota('skandal')}</button></div>
      ${m.kompromaty.map(k => `<div class="moznost"><b>${k.vodca ? '👑 ' : ''}${esc(k.ciel)}</b> <small class="slabe">sila ${k.sila}</small><small>${esc(k.text)}</small>
        <div class="tlacidla"><button class="maly" data-zverejni="${k.id}">Zverejniť</button>${k.vodca ? `<button class="maly vedlajsie" data-vydieraj="${k.id}" data-poz="odstup" ${L.vydieranie ? 'disabled' : ''}>Vydierať: nech odstúpi</button>` : ''}${k.npc && !k.vodca ? `<button class="maly vedlajsie" data-vydieraj="${k.id}" data-poz="podpora" ${L.vydieranie ? 'disabled' : ''}>Vydierať: nech ma podporí</button>` : ''}</div></div>`).join('')}
      <small class="slabe">Zverejnenie zníži dôveru vo vedenie (pri vodcovi ho tlačí k odstúpeniu). Vydieranie je hod na vyjednávanie – pri neúspechu ťa cieľ prezradí a potrestá.</small></section>
    <section class="karta"><h3>⚔️ Prevrat</h3><p><small>Tvoji ľudia: ${m.prevrat.ludi} (treba aspoň ${m.prevrat.minLudi}). Sila ${m.prevrat.sila} proti obrane ${m.prevrat.obrana} (obe strany hádžu k20). Šanca na úspech: <b>${m.prevrat.sanca} %</b>. Spojenci v rade zvyšujú silu, opevnenie a stráž obranu. Pri neúspechu môžu tvoji ľudia padnúť.</small></p>
      <button class="maly nebezpecne" data-moc="prevrat" ${m.prevrat.ludi >= m.prevrat.minLudi && !L.prevrat ? '' : 'disabled'}>Spustiť prevrat${lehota('prevrat')}</button></section>
    <section class="karta"><h3>🗡️ Atentát</h3><p><small>Plíženie a úder. Šanca na úspech: <b>${m.atentat.sanca} %</b>. Aj pri úspechu ťa spoznajú s pravdepodobnosťou ${m.atentat.odhalenie} %. NPC vodca zomrie natrvalo, hráč prežije ťažko zranený a stratí funkciu. Nástupcu vyberie rada – nemusíš to byť ty.</small></p>
      <button class="maly nebezpecne" data-moc="atentat" ${L.atentat ? 'disabled' : ''}>Pokúsiť sa o atentát${lehota('atentat')}</button></section>`}`;
}

// Ríša: viac staníc pod jedným vodcom. Získavanie staníc, správcovia, odvody, útoky.
function risa(d) {
  const R = d.rise, P = R.pravidla, V = R.vediem;
  const casDo = t => trvanie(t - Date.now());
  let h = '';
  if (R.rise) h += `<section class="karta"><h3>🏰 Ríša stanice ${esc(R.rise.hlavna)}</h3><p><small>Vodca ríše: ${esc(R.rise.vodca)}. Stanice: ${esc(R.rise.stanice.join(', '))}.</small></p></section>`;
  h += R.hrozby.map(u => `<section class="karta upozornenie"><h3>⚔️ Hrozí útok!</h3><p><small>${esc(u.od)} zaútočí o ${casDo(u.kedy)}. Šanca útočníka: ${u.sanca} %.${u.priprava ? ' Obrana je pripravená.' : ''}</small></p>
    ${u.priprava ? '' : `<button class="maly" data-obrana="${u.id}">Pripraviť obranu (💰 ${P.pripravaCena} z pokladnice)</button>`}</section>`).join('');
  h += R.ponuky.map(x => `<section class="karta upozornenie"><h3>📜 Ponuka pripojenia</h3><p><small>${esc(x.od)} ponúka tvojej stanici pripojenie k ríši. Zostaneš správcom, ale stanica bude odvádzať časť pokladnice.</small></p>
    <div class="tlacidla"><button class="maly" data-pripojenie="${x.id}" data-prijat="1">Prijať</button><button class="maly vedlajsie" data-pripojenie="${x.id}" data-prijat="0">Odmietnuť</button></div></section>`).join('');
  if (R.spravca) h += `<section class="karta"><h3>Si správca stanice</h3><p><small>Odvádzaš ${R.spravca.odvod} % pokladnice denne. Môžeš vyhlásiť nezávislosť – ríša to nezabudne a môže zaútočiť.</small></p><button class="maly nebezpecne" data-odtrhnut>Vyhlásiť nezávislosť</button></section>`;
  if (!V) return h + `<section class="karta"><p><small>Ríšu vedie vodca svojej stanice. Ako vodca môžeš získavať ďalšie stanice: dohodou, bez boja (stanica v núdzi prijme ochranu), politicky (prevrat na cudzej stanici) alebo silou (útok ohlásený ${P.ohlasenie} h vopred). Vodca ríše je vždy jeden, ostatné stanice vedú správcovia.</small></p>
    <p class="slabe"><small>Väčšia ríša = väčšie bremeno: dôvera ${P.bremenoDovera} za každú stanicu navyše na všetkých staniciach, o ${P.bremenoUdalosti} % viac žiadostí, ${P.spravaZaStanicu} 💰 denne na správu za stanicu.</small></p></section>`;
  h += `<section class="karta"><h3>👑 Vedieš ríšu (${V.pocet} ${V.pocet === 1 ? 'stanica' : 'stanice'})</h3><p><small>Vojenská sila ríše: ${V.sila}. Väčšia ríša = väčšie bremeno: dôvera ${P.bremenoDovera} za každú stanicu navyše, o ${P.bremenoUdalosti} % viac žiadostí, ${P.spravaZaStanicu} 💰 denne na správu za stanicu.</small></p></section>`;
  if (V.clenovia.length) {
    const moznosti = [{ id: V.hlavnaId, nazov: V.hlavna }, ...V.clenovia].map(c => `<option value="${c.id}">${esc(c.nazov)}</option>`).join('');
    h += `<section class="karta"><h3>💰 Pokladnice ríše</h3><p><small>Všetky stanice ríše riadiš ako svoje: platia na nich zákony hlavnej stanice a peniaze môžeš presúvať.</small></p>
      <div class="dar"><select id="pokl-z">${moznosti}</select> → <select id="pokl-kam">${moznosti}</select></div>
      <div class="dar"><input type="number" min="1" value="50" id="pokl-n"><button class="maly" data-pokladnica>Presunúť</button></div></section>`;
  }
  h += V.clenovia.map(c => `<section class="karta"><b>${esc(c.nazov)}</b> <small class="slabe">${esc({ pripojenie: 'dohodou', prevzatie: 'bez boja', obsadenie: 'obsadená', politika: 'politicky' }[c.sposob])} · spokojnosť ${c.spokojnost} · lojalita správcu ${c.lojalita}</small>
    <small>Správca: ${esc(c.spravca)}${c.poctivost !== null ? ` · poctivosť ${c.poctivost} · ukradol ${c.ukradnute} 💰` : ' · poctivosť neznáma'}</small>
    <select data-spravca="${c.id}">${c.kandidati.map(k => `<option value="${esc(k.kto)}" ${k.kto === c.spravcaKto ? 'selected' : ''}>${esc(k.meno)}</option>`).join('')}</select>
    <div class="dar"><input type="number" min="0" max="${P.odvodMax}" value="${c.odvod}" id="odvod-${c.id}"><button class="maly" data-odvod="${c.id}">Odvod %</button></div>
    <div class="tlacidla"><button class="maly vedlajsie" data-kontrola="${c.id}">Kontrola účtov (💰 ${P.kontrolaCena})</button><button class="maly vedlajsie" data-prepust="${c.id}">Prepustiť</button></div>
    <small class="slabe">Vyšší odvod znižuje životnú úroveň stanice a lojalitu správcu. Nelojálny správca nespokojnú stanicu odtrhne.</small></section>`).join('');
  h += `<section class="karta"><h3>Získať stanicu</h3>${V.ciele.map(c => `<div class="moznost"><b>${esc(c.nazov)}</b> <small class="slabe">vedie ${esc(c.vodca)} · vzťah ${c.vztah > 0 ? '+' : ''}${c.vztah}${c.vRisi ? ` · v ríši ${esc(c.vRisi)}` : ''}</small>
      ${c.vRisi ? '' : `<small>Ochota pripojiť sa: ${c.ochota} (treba ${c.prah})</small>`}
      <small>Obrana ${c.obrana} · šanca útoku ${c.sanca} %${c.chraneny ? ' · chráni ju pakt alebo aliancia s tebou' : ''}${c.utok ? ` · útok o ${casDo(c.utok)}` : ''}</small>
      <div class="tlacidla">${c.vRisi ? '' : `<button class="maly" data-pripoj="${c.id}">Ponúknuť pripojenie</button>`}${c.prevzatie ? `<button class="maly" data-prevezmi="${c.id}">Prevziať bez boja</button>` : ''}
      <button class="maly nebezpecne" data-utok="${c.id}" ${c.chraneny || c.utok ? 'disabled' : ''}>Ohlásiť útok (💰 ${P.utokCena})</button></div></div>`).join('')}
    <small class="slabe">Politicky: prevrat na cudzej stanici (Cesty k moci) ju pripojí k tvojej ríši so správcom z rady.</small></section>`;
  if (V.utoky.length) h += `<section class="karta"><h3>Ťaženia</h3>${V.utoky.map(u => `<p><small>${esc(u.ciel)}: ${u.stav === 'ohlaseny' ? `začne o ${casDo(u.kedy)}` : u.stav === 'vyhra' ? `obsadená (${u.vysledok.ka}+${u.vysledok.sila} proti ${u.vysledok.ko}+${u.vysledok.obrana})` : u.stav === 'prehra' ? `odrazený (${u.vysledok.ka}+${u.vysledok.sila} proti ${u.vysledok.ko}+${u.vysledok.obrana})` : 'zrušený'}</small></p>`).join('')}</section>`;
  return h;
}

const historia = d => `<section class="karta"><h3>📜 História rozhodnutí</h3><p class="slabe"><small>Záznamy sa nedajú zmeniť ani zmazať.</small></p>
  ${d.historia.map(h => `<p class="historia-riadok"><small><span class="slabe">${new Date(h.cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> ${esc(h.text)}</small></p>`).join('')}</section>`;

function napoj(el, d, s) {
  const q = sel => el.querySelectorAll(sel);
  q('[data-pod]').forEach(b => { b.onclick = () => { podsekcia = b.dataset.pod; sessionStorage.setItem('spravaPodsekcia', podsekcia); zobrazSpravu(s, false); }; });
  q('[data-ides]').forEach(b => { b.onclick = () => { podsekcia = b.dataset.ides; zobrazSpravu(s, false); }; });
  q('[data-oblast]').forEach(b => { b.onclick = () => { otvorenaOblast = otvorenaOblast === b.dataset.oblast ? null : b.dataset.oblast; zobrazSpravu(s, false); }; });
  q('[data-obcan]').forEach(b => { b.onclick = () => urob('/sprava/obcianstvo', {}, s); });
  q('[data-rada]').forEach(b => { b.onclick = () => urob('/sprava/rada/vstup', {}, s); });
  q('[data-odstup]').forEach(b => { b.onclick = () => { if (confirm('Naozaj odstúpiť z rady? Prídeš aj o funkciu.')) urob('/sprava/rada/odstup', {}, s); }; });
  q('[data-hlas]').forEach(b => { b.onclick = () => urob('/sprava/hlas', { navrh: Number(b.dataset.hlas), hlas: Number(b.dataset.h) }, s); });
  q('[data-navrh-zakon]').forEach(b => { b.onclick = () => urob('/sprava/navrh', { typ: 'zakon', oblast: b.dataset.navrhZakon, zakon: b.dataset.zakon }, s); });
  q('[data-odstup-vodca]').forEach(b => { b.onclick = () => { if (confirm('Naozaj odstúpiť? Nástupcu vyberie rada.')) urob('/sprava/vodca/odstup', {}, s); }; });
  q('[data-navrh-ustava]').forEach(b => { b.onclick = () => urob('/sprava/navrh', { typ: 'ustava', forma: document.getElementById('forma').value }, s); });
  q('[data-menuj]').forEach(sel => { sel.onchange = () => urob('/sprava/menuj', { funkcia: sel.dataset.menuj, kto: sel.value || null }, s); });
  q('[data-stavba]').forEach(b => { b.onclick = () => urob('/sprava/stavba', { stavba: b.dataset.stavba, dokupit: !!b.dataset.dokupit }, s); });
  q('[data-udalost]').forEach(b => { b.onclick = () => urob('/sprava/udalost', { udalost: Number(b.dataset.udalost), volba: b.dataset.volba }, s); });
  q('[data-dar]').forEach(b => { b.onclick = () => urob('/sprava/dar', { naboje: Number(document.getElementById('darNaboje').value) }, s); });
  q('[data-dar-sur]').forEach(b => { b.onclick = () => urob('/sprava/dar-surovin', { predmet: Number(b.dataset.darSur), mnozstvo: Number(b.dataset.n) }, s); });
  q('[data-dohoda]').forEach(b => { b.onclick = () => urob('/sprava/dohoda', { ciel: b.dataset.dohoda, typ: el.querySelector(`[data-dohoda-typ="${b.dataset.dohoda}"]`).value }, s); });
  q('[data-odpoved]').forEach(b => { b.onclick = () => urob('/sprava/dohoda/odpoved', { id: Number(b.dataset.odpoved), prijat: b.dataset.prijat === '1' }, s); });
  q('[data-moc]').forEach(b => { b.onclick = () => {
    const co = b.dataset.moc;
    if (['prevrat', 'atentat'].includes(co) && !confirm(co === 'prevrat' ? 'Spustiť prevrat? Pri neúspechu ťa potrestajú.' : 'Pokúsiť sa o atentát? Pri neúspechu môže byť trestom aj poprava.')) return;
    urob('/moc/' + co, co === 'patraj' ? { ciel: document.getElementById('mocCiel').value } : {}, s);
  }; });
  q('[data-zverejni]').forEach(b => { b.onclick = () => urob('/moc/zverejni', { id: Number(b.dataset.zverejni) }, s); });
  q('[data-vydieraj]').forEach(b => { b.onclick = () => urob('/moc/vydieraj', { id: Number(b.dataset.vydieraj), poziadavka: b.dataset.poz }, s); });
  q('[data-trest]').forEach(b => { b.onclick = () => { if (b.dataset.volba !== 'poprava' || confirm('Poprava znamená možnú trvalú smrť jeho postavy. Naozaj?')) urob('/moc/trest', { id: Number(b.dataset.trest), volba: b.dataset.volba }, s); }; });
  q('[data-obrana]').forEach(b => { b.onclick = () => urob('/rise/obrana', { id: Number(b.dataset.obrana) }, s); });
  q('[data-pripojenie]').forEach(b => { b.onclick = () => urob('/rise/pripojenie/odpoved', { id: Number(b.dataset.pripojenie), prijat: b.dataset.prijat === '1' }, s); });
  q('[data-odtrhnut]').forEach(b => { b.onclick = () => { if (confirm('Vyhlásiť nezávislosť? Ríša to môže pomstiť.')) urob('/rise/odtrhnut', {}, s); }; });
  q('[data-pokladnica]').forEach(b => { b.onclick = () => urob('/rise/pokladnica', { z: document.getElementById('pokl-z').value, kam: document.getElementById('pokl-kam').value, naboje: Number(document.getElementById('pokl-n').value) }, s); });
  q('[data-spravca]').forEach(sel => { sel.onchange = () => urob('/rise/spravca', { stanica: sel.dataset.spravca, kto: sel.value }, s); });
  q('[data-odvod]').forEach(b => { b.onclick = () => urob('/rise/odvod', { stanica: b.dataset.odvod, odvod: Number(document.getElementById('odvod-' + b.dataset.odvod).value) }, s); });
  q('[data-kontrola]').forEach(b => { b.onclick = () => urob('/rise/kontrola', { stanica: b.dataset.kontrola }, s); });
  q('[data-prepust]').forEach(b => { b.onclick = () => { if (confirm('Prepustiť stanicu z ríše?')) urob('/rise/prepust', { stanica: b.dataset.prepust }, s); }; });
  q('[data-pripoj]').forEach(b => { b.onclick = () => urob('/rise/pripojenie', { ciel: b.dataset.pripoj }, s); });
  q('[data-prevezmi]').forEach(b => { b.onclick = () => urob('/rise/prevzatie', { ciel: b.dataset.prevezmi }, s); });
  q('[data-utok]').forEach(b => { b.onclick = () => { if (confirm('Ohlásiť útok? Obrancovia budú mať čas sa pripraviť a ostatné stanice ti to zazlia.')) urob('/rise/utok', { ciel: b.dataset.utok }, s); }; });
  q('[data-zrus]').forEach(b => { b.onclick = () => { if (confirm('Zrušiť dohodu? Zhorší to vzťahy.')) urob('/sprava/dohoda/zrus', { id: Number(b.dataset.zrus) }, s); }; });
}
