// Stanica: popis, rada "Čo teraz?", obchodník (kúpa, predaj, opravy, zberateľ), dielňa a ošetrovňa.
import { obsah, esc, portret, formatCasu, ikonaPredmetu, obr, obrUrl, obrUrlZ, banner } from '../ui.js';
import { akcia, prepni } from '../main.js';
import { otvorPostavu } from './ludia.js';
import { zobrazSpravu } from './sprava.js';
import { vybavaHtml, napojVybavu } from './npcVybava.js';

const OPUSTENA = '<section class="karta"><h3>🏚 Opustená stanica</h3><p class="slabe"><small>Nikto tu neobchoduje ani neošetruje. Stanicu môžeš preskúmať a po splnení podmienok obsadiť (záložka Správa).</small></p></section>';
let pohlad = sessionStorage.getItem('stanicaPohlad') || 'zivot';   // život na stanici / správa stanice

let zalozka = 'kupit';
let dielnaOtvorena = false;
const KAT = { zbrane: 'zbrane', municia: 'munícia', brnenie: 'brnenie', oblecenie: 'oblečenie', ochrana: 'ochranu', batohy: 'batohy', naradie: 'náradie', jedlo: 'jedlo', lieky: 'lieky', suroviny: 'suroviny', dokumenty: 'dokumenty' };
const stavText = x => [x.stav ? x.stav.nazov : '', x.kvalita && x.kvalita.id !== 'bezne' ? `<span style="color:${x.kvalita.farba}">${esc(x.kvalita.nazov)}</span>` : '', x.zivotnost !== null ? `${x.zivotnost}/${x.maxZivotnost}` : ''].filter(Boolean).join(' · ');

// Dielňa: recepty (čo sa dá vyrobiť, čo chýba).
function dielna(s) {
  const v = s.vyroba;
  const recepty = v.recepty.slice().sort((a, b) => Number(b.mozne) - Number(a.mozne) || a.vysledok.nazov.localeCompare(b.vysledok.nazov));
  return `<section class="karta">
    <h3>🛠 ${esc(v.dielnaNazov)}</h3>
    <p class="slabe"><small>Suroviny sa berú zo skladu aj z batohu, výrobok ide do skladu. Hod k20: úspech = výrobok, kritický úspech = lepší, neúspech minie polovicu surovín.${v.zamknutych ? ` Ďalších ${v.zamknutych} receptov odomknú technické plány.` : ''}</small></p>
    <button class="maly vedlajsie" id="dielnaPrepni">${dielnaOtvorena ? 'Skryť recepty' : `Ukázať recepty (${recepty.filter(r => r.mozne).length} môžeš vyrobiť)`}</button>
    ${dielnaOtvorena ? `<div class="zoznam">${recepty.map(r => `<div class="riadok-predmetu recept" style="--q:${r.mozne ? 'var(--zelena)' : 'var(--okraj)'}">
      ${ikonaPredmetu(r.vysledok)}
      <div><b>${esc(r.vysledok.nazov)}</b>${r.mnozstvo > 1 ? ` ×${r.mnozstvo}` : ''}
        <small>🎲 ${esc(r.skill)} DC ${r.dc} · šanca ${r.sance.ciastocny} %${r.pracovisko ? ` · treba ${['', 'dielňu', 'dielňu so zváračkou'][r.pracovisko]}` : ''}</small>
        <small class="suroviny">${r.suroviny.map(x => `<span class="${x.mas >= x.treba ? 'ok' : 'chyba'}">${esc(x.ikona)} ${esc(x.nazov)} ${x.mas}/${x.treba}</span>`).join('')}</small>
        ${r.naradie.length ? `<small class="suroviny">${r.naradie.map(x => `<span class="${x.mas ? 'ok' : 'chyba'}">🔧 ${esc(x.nazov)}</span>`).join('')}</small>` : ''}
      </div>
      <button class="maly" data-vyrob="${r.id}" ${r.mozne ? '' : 'disabled'}>Vyrobiť</button></div>`).join('')}</div>` : ''}
  </section>`;
}

// Jednoduchá rada pre nováčika (čo má zmysel urobiť ďalej).
function rada(s) {
  const p = s.postava, pr = s.prieskum;
  if (pr.udalost) return ['Na prieskume ťa čaká rozhodnutie.', 'prieskum', 'Na prieskum'];
  if (pr.aktivna?.stav === 'prebieha') return ['Práve si na prieskume. Keď sa vrátiš, vyhodnotíš korisť.', 'prieskum', 'Pozrieť'];
  if (s.ludia.postavy.some(n => n.tu && n.pozna !== 'stretnuta' && n.stav === 'zivy')) return ['Na stanici sú ľudia, ktorých ešte nepoznáš. Prihovor sa im – niektorí potrebujú pomoc a niektorí sa k tebe môžu pridať.', 'ludia', 'Ľudia'];
  if (p.zivoty < p.maxZivoty * 0.5) return ['Si zranený. Odpočiň si (životy sa na stanici dopĺňajú) alebo zájdi na ošetrovňu.', null];
  if (p.bodySchopnosti > 0 || p.bodyAtributov > 0) return ['Máš body na rozdanie. Zlepši sa v záložke Postava.', 'postava', 'Postava'];
  if (!s.inventar.vybava.hlavna) return ['Nožom ďaleko nedôjdeš. Keď našetríš, kúp si strelnú zbraň a náboje.', null];
  if (s.vyroba.recepty.some(r => r.mozne)) return ['Z nazbieraných surovín sa dá niečo vyrobiť. Pozri dielňu nižšie.', null];
  if (s.inventar.batoh.some(x => x.kategoria === 'suroviny')) return ['Suroviny z prieskumu predaj obchodníkovi (záložka Predať) alebo si z nich niečo vyrob v dielni.', null];
  return ['Vyraz na prieskum okolia stanice. Nájdeš suroviny, ktoré sa dajú predať.', 'prieskum', 'Na prieskum'];
}

let odpocetCesty;
// Cestovanie: kam sa dá ísť, alebo prebiehajúca cesta s odpočtom.
function cestovanie(s) {
  const c = s.cesta;
  if (c.aktivna) return '';
  return `<section class="karta"><h3>🚇 Cestovanie</h3>
    <p class="slabe"><small>Cesta tunelom trvá a môže byť nebezpečná (hod na prežitie). Sklad ostáva na stanici, kde si ho nechal.</small></p>
    <div class="miesta">${c.spojenia.map(x => `<button class="miesto" data-cesta="${x.ciel}"><b>${esc(x.nazov)}</b><span class="slabe">${formatCasu(x.trvanieMs)}</span>
      <small>Linka ${esc(x.linka)} · ${esc(x.popis)} · bezpečne prejdeš na ${x.sanca} %${x.poplatok ? ` · povolenka ${x.poplatok} 💰` : ''}${x.vstupne ? ` · vstupné ${x.vstupne} 💰` : ''}</small></button>`).join('')}</div></section>`;
}
// Rekruti: ponuka na najatie a vlastní najatí ľudia (práca, plat, lojalita).
const otvoreny = new Set();   // ktoré karty rekrutov má hráč rozbalené
function rekruti(s) {
  const R = s.rekruti;
  if (!R) return '';
  const skilly = r => r.skilly.map(x => `${esc(x.nazov)} ${x.hodnota}`).join(' · ');
  const loj = r => `<span class="${r.lojalita < 30 ? 'chyba' : r.lojalita >= 60 ? 'ok' : ''}">lojalita ${r.lojalita}</span>`;
  return `${R.moji.length ? `<section class="karta"><h3>🧑‍🔧 Moji ľudia (${R.moji.length}/${R.max})</h3>
    <p class="slabe"><small>Plat sa strháva každý deň. Nezaplatený človek stráca lojalitu – potom odíde, kradne alebo prebehne.</small></p>
    ${R.moji.map(r => `<div class="rekrut">${portret(r.portret, 44, ['ludia', r.obr])}<div><b>${esc(r.meno)}</b> <small class="slabe">${esc(r.povolanie)}${r.zraneny ? ' · 🩹 zranený' : ''}</small>
      <small>${skilly(r)}</small><small>${loj(r)} · plat ${r.plat} 💰/deň · ${esc(r.pracaNazov)}</small>
      ${r.teraz ? `<small class="slabe">Teraz: ${esc(r.teraz.ikona)} ${esc(r.teraz.text)} · ${esc(r.teraz.miesto.nazov)}</small>` : ''}
      ${!['sprievod', 'odpocinok'].includes(r.praca) ? `<select data-rekrut-zmena="${r.id}"><option value="denna" ${r.zmena !== 'nocna' ? 'selected' : ''}>☀️ Denná zmena</option><option value="nocna" ${r.zmena === 'nocna' ? 'selected' : ''}>🌙 Nočná zmena (viac vyrobí, +plat)</option></select>` : ''}
      <select data-rekrut-praca="${r.id}">${R.prace.map(x => `<option value="${x.id}" ${x.id === r.praca ? 'selected' : ''}>${esc(x.nazov)}</option>`).join('')}<option value="prepustit">Prepustiť</option></select>
      <details ${otvoreny.has(r.id) ? 'open' : ''} data-rekrut-detail="${r.id}"><summary><small>Príbeh a výbava</small></summary>
        <p><small><i>${esc(r.oSebe.zvlastnost)}</i> ${esc(r.oSebe.teraz)}</small></p>
        ${r.pribeh.map(x => `<p><small class="slabe">${esc(x.nazov)}</small><br><small>${esc(x.text)}</small></p>`).join('')}
        ${r.pribehZostava ? `<button class="maly vedlajsie" data-rozhovor="${r.id}" ${r.rozhovorO ? 'disabled' : ''}>💬 Porozprávať sa${r.rozhovorO ? ' (neskôr)' : ''}</button>` : '<p class="slabe"><small>Povedal ti o sebe všetko.</small></p>'}
        ${vybavaHtml(r.vybava, true, s.inventar)}</details></div></div>`).join('')}</section>` : ''}
    <section class="karta"><h3>🪧 Na najatie</h3>
    <p class="slabe"><small>Ľudia, ktorí hľadajú prácu. Ponuka sa obnovuje – na spokojnú a bezpečnú stanicu prichádza viac ľudí.</small></p>
    ${R.ponuka.length ? R.ponuka.map(r => `<div class="rekrut">${portret(r.portret, 44, ['ludia', r.obr])}<div><b>${esc(r.meno)}</b> <small class="slabe">${esc(r.povolanie)}, ${r.vek} r.</small>
      <small>${skilly(r)}</small><small class="slabe">Na výprave: ${esc(r.specializacia)} · ${loj(r)}</small><small><i>${esc(r.oSebe.zvlastnost)}</i></small></div>
      <button class="maly" data-najmi="${r.id}" ${s.postava.naboje >= r.cena && R.moji.length < R.max ? '' : 'disabled'}>💰 ${r.cena}<small>+${r.plat}/deň</small></button></div>`).join('') : '<p class="slabe"><small>Teraz tu nikto prácu nehľadá.</small></p>'}</section>`;
}
// Verbovanie osadníkov na osídlenie novej stanice (aj pre hráča bez vlastnej stanice).
function osadnici(s) {
  const O = s.osadnici;
  if (!O || (!O.mozne && !O.osadnici)) return '';
  return `<section class="karta"><h3>🏕 Osadníci (${O.osadnici}/${O.max})</h3>
    <p class="slabe"><small>Presvedč ľudí, aby s tebou osídlili opustenú stanicu. Kto obsadí stanicu so svojimi osadníkmi, stane sa jej vodcom. Na nespokojnej stanici je verbovanie lacnejšie. Osadníci čakajú ${O.dniCakania || 5} dní, potom začnú odchádzať.</small></p>
    ${O.mozne ? `<div class="dar"><input type="number" min="1" max="${O.volni}" value="${Math.min(10, O.volni)}" id="verbuj-n" ${O.volni ? '' : 'disabled'}><button class="maly" data-verbuj ${O.volni ? '' : 'disabled'}>Naverbovať (${O.cena} 💰/osoba)</button></div>
      <small class="slabe">${O.volni ? `Dnes tu presvedčíš najviac ${O.volni} ľudí.` : 'Dnes tu už nikto ďalší odísť nechce.'}</small>` : ''}
    ${O.osadnici ? '<button class="maly vedlajsie" data-osadnici-prepust>Rozpustiť osadníkov</button>' : ''}</section>`;
}
function ludiaNaStanici(s) {
  // Kto je kde na stanici a čo robí (denný cyklus). Spoločníci sú s tebou.
  const moji = s.ludia.postavy.filter(n => n.tu && n.spolocnik?.moj);
  const skupiny = [...(moji.length ? [{ miesto: { ikona: '🎒', nazov: 'S tebou' }, ludia: moji.map(n => ({ ...n, text: 'je s tebou', ikona: '' })) }] : []), ...(s.ktoKde || [])];
  if (!skupiny.length) return '<section class="karta"><h3>👥 Ľudia na stanici</h3><p class="slabe"><small>Nikoho známeho tu teraz nevidno.</small></p></section>';
  const kratke = m => esc(m.replace(/ „.*“/, ''));
  return `<section class="karta kto-kde"><h3>👥 Kto je kde</h3><button class="maly vedlajsie" data-klebety>🍺 Vypočuť klebety (${s.klebetyCena} 💰)</button>
    ${skupiny.map(g => `<div class="miesto-skupina"><small>${esc(g.miesto.ikona)} ${esc(g.miesto.nazov)}</small>
      ${g.ludia.map(n => `<button class="clovek ${n.spi ? 'spi' : ''}" data-npc="${n.id}">${portret(n.portret, 36, ['postavy', n.id])}<div><b>${kratke(n.meno)}${n.pozna !== 'stretnuta' ? ' <i class="odznak">?</i>' : ''}</b><small>${esc(n.ikona)} ${esc(n.text)}</small></div></button>`).join('')}</div>`).join('')}</section>`;
}
function zobrazCestu(s) {
  const c = s.cesta.aktivna, rozdiel = s.cas - Date.now();
  // Obrázok tunela: najprv konkrétny úsek (tunely/z__do), potom tunel linky (tunely/linka-B).
  const tunel = obrUrlZ([['tunely', `${c.z}__${c.ciel}`], ['tunely', `${c.ciel}__${c.z}`], ['tunely', `linka-${c.linka}`]]);
  obsah().innerHTML = `<section class="karta prieskum-bezi">${banner(tunel)}<h3>🚇 Cesta na stanicu ${esc(c.nazov)}</h3>
    <p>Kráčaš tunelom. Môžeš zatvoriť hru, cesta beží ďalej.</p><div class="odpocet" id="odpocet"></div>
    <button class="hlavne" id="dorazit" hidden>Doraziť</button></section>`;
  const el = document.getElementById('odpocet'), btn = document.getElementById('dorazit');
  btn.onclick = () => { btn.disabled = true; akcia('/cesta/dorazit', {}, r => r.sprava); };
  const tik = () => {
    const zostava = c.koniec - (Date.now() + rozdiel), celkom = c.koniec - c.zaciatok;
    el.innerHTML = zostava > 0 ? `<b>${formatCasu(zostava)}</b><div class="pruh"><span style="width:${100 - (zostava / celkom) * 100}%"></span></div>` : '<b>Si na mieste</b>';
    btn.hidden = zostava > 0;
    if (zostava <= 0) clearInterval(odpocetCesty);
  };
  clearInterval(odpocetCesty); tik();
  odpocetCesty = setInterval(() => { if (!document.getElementById('odpocet')) return clearInterval(odpocetCesty); tik(); }, 1000);
}

export function zobrazStanicu(s) {
  if (s.cesta.aktivna) return zobrazCestu(s);
  const st = s.stanica, o = s.obchod, inv = s.inventar;
  const vsetky = [...inv.batoh, ...inv.sklad, ...Object.values(inv.vybava)];
  const podlaId = Object.fromEntries(vsetky.map(x => [x.id, x]));
  const hlavicka = `
    <section class="karta stanica-hlavicka">
      ${banner(obrUrlZ([['stanice', st.id], ['ui', s.obchod ? 'stanica-vseobecna' : 'opustena-stanica']]))}
      <div class="stanica-nazov"><h2>${esc(st.nazov)}</h2><span class="linka">Linka ${esc(st.linka)}</span></div>
      <p>${esc(st.popis)}</p>
      <small class="slabe">Vládne: ${st.frakcia ? `${esc(st.frakcia.hud.ikona)} ${esc(st.frakcia.nazov)}` : esc(st.vodca || '—')}${st.risa ? ` · ríša ${esc(st.risa)}` : ''}${st.obcan ? ' · si tu občan' : st.domov ? ` · tvoj domov: ${esc(st.domov)}` : ''}</small>
      <div class="prepinac">${[['zivot', '🏚 Život'], ['sprava', '🏛️ Správa']].map(([id, n]) => `<button data-pohlad="${id}" class="${pohlad === id ? 'aktivna' : ''}">${n}</button>`).join('')}</div>
    </section>`;
  const napojPohlad = () => obsah().querySelectorAll('[data-pohlad]').forEach(b => { b.onclick = () => { pohlad = b.dataset.pohlad; sessionStorage.setItem('stanicaPohlad', pohlad); zobrazStanicu(s); window.scrollTo(0, 0); }; });
  if (pohlad === 'sprava') {
    obsah().innerHTML = hlavicka + '<div id="sprava"></div>';
    napojPohlad();
    return zobrazSpravu(s);
  }
  const [radaText, radaCiel, radaTlacidlo] = rada(s);
  let tovar = '';
  if (!o) tovar = '';
  else if (zalozka === 'kupit') {
    tovar = o.ponuka.map(d => `<div class="riadok-predmetu" style="--q:${d.rarita.farba}">
      ${ikonaPredmetu(d)}<div><b>${esc(d.nazov)}</b><small>${esc(d.popis)}${d.poskodenie ? ` · poškodenie ${d.poskodenie[0]}–${d.poskodenie[1]}` : ''}${d.obrana ? ` · obrana +${d.obrana}` : ''} · ${d.vaha} kg${d.trh > 2 ? ` · <span class="chyba">dopyt ▲${d.trh} %</span>` : d.trh < -2 ? ` · lacnejšie ▼${-d.trh} %` : ''}</small></div>
      <button class="maly" data-kup="${d.id}" ${s.postava.naboje >= d.cena ? '' : 'disabled'}>💰 ${d.cena}</button></div>`).join('');
  } else if (zalozka === 'predat') {
    tovar = o.vykup.length ? o.vykup.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu">
      ${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}<small>${x.miesto === 'sklad' ? 'v sklade' : 'v batohu'}${stavText(x) ? ` · ${stavText(x)}` : ''}</small></div>
      <div class="tlacidla"><button class="maly" data-predaj="${v.id}" data-n="1">💰 ${v.cena}</button>${x.mnozstvo > 1 ? `<button class="maly vedlajsie" data-predaj="${v.id}" data-n="${x.mnozstvo}">Všetko ${v.cena * x.mnozstvo}</button>` : ''}</div></div>`; }).join('')
      : '<p class="slabe">Nemáš nič, čo by obchodník kúpil. Nasadené veci najprv zlož.</p>';
  } else if (zalozka === 'zberatel' && o.zberatel) {
    tovar = `<p class="slabe"><small>${esc(o.zberatel.popis)}</small></p>` + (o.zberatel.vykup.length ? o.zberatel.vykup.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu" style="--q:${x.rarita.farba}">
      ${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}<small>${esc(x.rarita.nazov)}${stavText(x) ? ` · ${stavText(x)}` : ''}</small></div>
      <button class="maly" data-zberatel="${v.id}">🏺 ${v.cena}</button></div>`; }).join('')
      : '<p class="slabe">Nemáš nič, o čo by mal zberateľ záujem. Zbiera knihy, fotky, mince, predvojnové sladkosti a vzácne veci.</p>');
  } else {
    tovar = o.opravy.length ? o.opravy.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu">
      ${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b><small>stav ${x.zivotnost}/${x.maxZivotnost}${x.miesto === 'vybava' ? ' · nasadené' : ''}</small></div>
      <button class="maly" data-oprav="${v.id}" ${s.postava.naboje >= v.cena ? '' : 'disabled'}>🔧 ${v.cena}</button></div>`; }).join('')
      : '<p class="slabe">Všetko je v poriadku, nič netreba opravovať.</p>';
  }
  // Obchod a ošetrovňa (opustené stanice ich nemajú). Mimo otváracích hodín sa platí príplatok.
  const zatvorene = h => (h && !h.otvorene ? `<p class="zatvorene"><small>🌙 ${esc(h.meno)} teraz ${esc(h.text)}. ${h.spi ? 'Môžeš zaklopať' : 'Obslúžia ťa aj tak'} – za príplatok ${h.priplatok} %${h.spi ? ' a bude mrzutý' : ''}.${h.otvori ? ` Zvyčajne otvára okolo ${h.otvori.hodiny}.` : ''}</small></p>` : '');
  const obchodSekcia = () => `<section class="karta">
      <h3>🛒 ${esc(o.obchodnik.meno)}</h3><p class="slabe"><small>${esc(o.obchodnik.popis)}</small></p>
      ${zatvorene(o.hodiny)}
      ${o.zakony.zakaz ? `<p class="chyba"><small>${esc(o.zakony.zakaz)}</small></p>` : ''}
      ${o.zakony.nakup || o.zakony.vykup || o.zakony.dan ? `<p class="slabe"><small>Zákony stanice: ceny ${o.zakony.nakup >= 0 ? '+' : ''}${o.zakony.nakup} %, výkup ${o.zakony.vykup >= 0 ? '+' : ''}${o.zakony.vykup} %${o.zakony.clo ? ` (clo ${o.zakony.clo} %)` : ''}${o.zakony.dan ? ` · ${o.zakony.dan} % z nákupu ide do pokladnice` : ''}.</small></p>` : ''}
      ${o.dopyt.length ? `<p class="slabe"><small>Stanica teraz potrebuje: ${o.dopyt.map(k => KAT[k] || k).join(', ')} – platí za to viac.</small></p>` : ''}
      <div class="prepinac">${[['kupit', 'Kúpiť'], ['predat', 'Predať'], ['opravit', 'Opraviť'], ...(o.zberatel ? [['zberatel', 'Zberateľ']] : [])].map(([id, n]) => `<button data-zal="${id}" class="${zalozka === id ? 'aktivna' : ''}">${n}</button>`).join('')}</div>
      <div class="zoznam">${tovar}</div>
      <p class="slabe"><small>Kúpené veci idú do batohu, a ak sa nezmestia, do skladu na stanici.</small></p>
    </section>`;
  const osetrovnaSekcia = () => `<section class="karta">
      <h3>🩺 Ošetrovňa – ${esc(o.lekar.meno)}</h3>
      ${zatvorene(o.lekar.hodiny)}
      <p class="slabe"><small>Na stanici sa životy dopĺňajú samé (pomaly). Lekár ťa dá dokopy hneď${s.postava.zraneny ? ' a vylieči aj ťažké zranenie' : ''}.</small></p>
      <button ${o.lekar.cena > 0 && s.postava.naboje >= o.lekar.cena ? '' : 'disabled'} id="osetrit">${o.lekar.cena > 0 ? `Ošetriť za 💰 ${o.lekar.cena}` : 'Si zdravý'}</button>
    </section>`;
  obsah().innerHTML = `
    ${hlavicka}
    ${ludiaNaStanici(s)}
    <section class="karta rada"><b>🧭 Čo teraz?</b><p>${esc(radaText)}</p>${radaCiel ? `<button class="maly" data-ides="${radaCiel}">${esc(radaTlacidlo)}</button>` : ''}</section>
    ${o ? obchodSekcia() : OPUSTENA}
    ${dielna(s)}
    ${rekruti(s)}
    ${osadnici(s)}
    ${cestovanie(s)}
    ${o ? osetrovnaSekcia() : ''}`;
  napojPohlad();
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-zal]').forEach(b => { b.onclick = () => { zalozka = b.dataset.zal; zobrazStanicu(s); }; });
  q('[data-ides]').forEach(b => { b.onclick = () => prepni(b.dataset.ides); });
  q('[data-kup]').forEach(b => { b.onclick = () => akcia('/obchod/kup', { predmet: b.dataset.kup }, r => `Kúpené za ${r.cena} 💰${r.doSkladu ? ' (do skladu)' : ''}`); });
  q('[data-predaj]').forEach(b => { b.onclick = () => akcia('/obchod/predaj', { predmet: Number(b.dataset.predaj), mnozstvo: Number(b.dataset.n) }, r => `Predané za ${r.cena} 💰`); });
  q('[data-oprav]').forEach(b => { b.onclick = () => akcia('/obchod/oprav', { predmet: Number(b.dataset.oprav) }, r => `Opravené za ${r.cena} 💰`); });
  q('[data-npc]').forEach(b => { b.onclick = () => { otvorPostavu(b.dataset.npc); prepni('ludia'); }; });
  q('[data-cesta]').forEach(b => { b.onclick = () => akcia('/cesta/zacni', { ciel: b.dataset.cesta }, r => r.sprava); });
  q('[data-rekrut-detail]').forEach(d => { d.ontoggle = () => { const id = Number(d.dataset.rekrutDetail); d.open ? otvoreny.add(id) : otvoreny.delete(id); }; });
  q('[data-rozhovor]').forEach(b => { b.onclick = () => akcia('/rekruti/rozhovor', { id: Number(b.dataset.rozhovor) }, r => r.sprava); });
  q('[data-rekrut-zmena]').forEach(sel => { sel.onchange = () => akcia('/rekruti/zmena', { id: Number(sel.dataset.rekrutZmena), zmena: sel.value }, r => r.sprava); });
  q('[data-verbuj]').forEach(b => { b.onclick = () => akcia('/osadnici/verbuj', { pocet: Number(document.getElementById('verbuj-n').value) }, r => r.sprava); });
  q('[data-osadnici-prepust]').forEach(b => { b.onclick = () => { if (confirm('Rozpustiť všetkých osadníkov? Peniaze sa nevrátia.')) akcia('/osadnici/prepust', {}, r => r.sprava); }; });
  q('[data-klebety]').forEach(b => { b.onclick = () => akcia('/klebety', {}, r => r.sprava); });
  napojVybavu(obsah());
  q('[data-najmi]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/rekruti/najmi', { id: Number(b.dataset.najmi) }, r => r.sprava); }; });
  q('[data-rekrut-praca]').forEach(sel => { sel.onchange = () => { if (sel.value === 'prepustit' && !confirm('Naozaj prepustiť?')) return zobrazStanicu(s); akcia('/rekruti/prirad', { id: Number(sel.dataset.rekrutPraca), praca: sel.value }, r => r.sprava); }; });
  q('[data-zberatel]').forEach(b => { b.onclick = () => akcia('/obchod/zberatel', { predmet: Number(b.dataset.zberatel) }, r => r.sprava); });
  q('[data-vyrob]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/vyroba/vyrob', { recept: b.dataset.vyrob }, r => r.sprava); }; });
  if (document.getElementById('dielnaPrepni')) document.getElementById('dielnaPrepni').onclick = () => { dielnaOtvorena = !dielnaOtvorena; zobrazStanicu(s); };
  if (document.getElementById('osetrit')) document.getElementById('osetrit').onclick = () => akcia('/osetrovna', {}, r => `Ošetrený za ${r.cena} 💰`);
}
