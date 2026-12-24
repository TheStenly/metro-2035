// Stanica: hlavička so situáciou, aktuálne udalosti, život na stanici, obyvatelia, obchody a dostupné aktivity.
// Rozloženie: na mobile pod sebou, na PC dva stĺpce. Všetky údaje sú skutočné (zo servera), nič vymyslené.
import { obsah, esc, portret, formatCasu, ikonaPredmetu, obr, obrUrl, obrUrlZ, banner, farbaKategorie } from '../ui.js';
import { akcia, prepni } from '../main.js';
import { otvorPostavu } from './ludia.js';
import { zobrazSpravu } from './sprava.js';
import { vybavaHtml, napojVybavu } from './npcVybava.js';
import { zobrazCestu, cestovanieSekcia, napojCestovanie, poslednaCesta, dalsiUsek } from './cesta.js';
import { mriezkaHtml, napojMriezku } from './stanicaMriezka.js';
import { otvorMapu } from './mapa.js';

const OPUSTENA = '<section class="karta"><h3>🏚 Opustená stanica</h3><p class="slabe"><small>Nikto tu neobchoduje ani neošetruje. Stanicu môžeš preskúmať a po splnení podmienok obsadiť (záložka Správa).</small></p></section>';
let pohlad = sessionStorage.getItem('stanicaPohlad') || 'zivot';   // život na stanici / prechádzka (mriežka) / správa stanice
// Prepne pohľad stanice (napr. z mapy: „Vstúpiť do stanice“ = prechádzka po mriežke).
// Pri otočení telefónu sa mriežka prekreslí (na výšku je stanica otočená).
let onmriezka = null;
addEventListener('mriezka-prekresli', () => { if (pohlad === 'mriezka' && document.getElementById('gridStanica')) onmriezka?.(); });
export const nastavPohlad = p => { pohlad = p; try { sessionStorage.setItem('stanicaPohlad', p); } catch { /* nevadí */ } };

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
  if (pr.vyprava) return ['Si na výprave. Prehľadaj ju a vráť sa k vchodu 🚪.', 'prieskum', 'Pokračovať'];
  if (pr.udalost) return ['Na prieskume ťa čaká rozhodnutie.', 'prieskum', 'Na prieskum'];
  const t = dalsiUsek(s);
  if (t) return [`Si na ceste do stanice ${s.cesta.mapa.stanice[t.ciel].nazov}. Ďalší úsek nájdeš dole pri mape.`, null];
  if (pr.aktivna?.stav === 'prebieha') return ['Práve si na prieskume. Keď sa vrátiš, vyhodnotíš korisť.', 'prieskum', 'Pozrieť'];
  if (s.ludia.postavy.some(n => n.tu && n.pozna !== 'stretnuta' && n.stav === 'zivy')) return ['Na stanici sú ľudia, ktorých ešte nepoznáš. Prihovor sa im – niektorí potrebujú pomoc a niektorí sa k tebe môžu pridať.', 'ludia', 'Ľudia'];
  if (p.zivoty < p.maxZivoty * 0.5) return ['Si zranený. Odpočiň si (životy sa na stanici dopĺňajú) alebo zájdi na ošetrovňu.', null];
  if (p.bodySchopnosti > 0 || p.bodyAtributov > 0) return ['Máš body na rozdanie. Zlepši sa v záložke Postava.', 'postava', 'Postava'];
  if (!s.inventar.vybava.hlavna) return ['Nožom ďaleko nedôjdeš. Keď našetríš, kúp si strelnú zbraň a náboje.', null];
  if (s.vyroba.recepty.some(r => r.mozne)) return ['Z nazbieraných surovín sa dá niečo vyrobiť. Pozri dielňu nižšie.', null];
  if (s.inventar.batoh.some(x => x.kategoria === 'suroviny')) return ['Suroviny z prieskumu predaj obchodníkovi (záložka Predať) alebo si z nich niečo vyrob v dielni.', null];
  return ['Vyraz na prieskum okolia stanice. Nájdeš suroviny, ktoré sa dajú predať.', 'prieskum', 'Na prieskum'];
}

// Nadpis skupiny (ako tabuľa v metre): číslo + názov.
const nadpis = (c, t, pozn = '') => `<div class="sekcia-nadpis"><span class="sekcia-cislo">${c}</span><h2>${t}</h2>${pozn ? `<small>${pozn}</small>` : ''}</div>`;

// Aktuálne udalosti: krátke panely zoradené podľa dôležitosti (kritické → dôležité → informácie).
// Skladajú sa výhradne zo skutočného stavu hry.
function udalosti(s) {
  const p = s.postava, o = s.obchod, inv = s.inventar, st = s.stanica, b = s.burka, z = [];
  const pridaj = (uroven, ikona, text, ciel = null, tlacidlo = '') => z.push({ uroven, ikona, text, ciel, tlacidlo });
  if (s.prieskum.udalost) pridaj(0, '⚠', 'Na prieskume ťa čaká rozhodnutie.', 'prieskum', 'Rozhodnúť');
  if (p.krvacanie) pridaj(0, '🩸', 'Krvácaš. Použi obväz z batohu alebo choď na ošetrovňu.', 'inventar', 'Batoh');
  if (b?.stav === 'prebieha') pridaj(0, '🌩', 'Na povrchu zúri radiačná búrka. Výpravy von počkajú.');
  else if (b) pridaj(1, '🌩', 'Ohlásili radiačnú búrku. Po nej sa na povrchu objavia nové artefakty.');
  if (p.radiacia?.uroven) pridaj(p.radiacia.hladina >= 70 ? 0 : 1, '☢', `Ožiarenie: ${p.radiacia.uroven}. Pomôžu protiradiačné tabletky.`, 'inventar', 'Batoh');
  if (p.zraneny) pridaj(1, '🤕', 'Si ťažko zranený (−2 ku všetkým hodom). Lekár ťa vylieči.');
  if (inv.nesene > p.nosnost) pridaj(1, '⚖', 'Si preťažený – na prieskum nepôjdeš, kým niečo neodložíš.', 'inventar', 'Inventár');
  const sit = st.situacia;
  if (sit) for (const [k, n] of [['jedlo', '🍲 jedla'], ['voda', '💧 vody'], ['energia', '⚡ energie']]) {
    const d = sit.zasobyDni[k];
    if (d !== null && d <= 2) pridaj(d < 1 ? 0 : 1, '📦', `Stanici dochádzajú zásoby ${n} (${d < 1 ? 'menej ako deň' : `na ${d} ${d === 1 ? 'deň' : 'dni'}`}).`);
  }
  for (const r of s.rekruti?.moji || []) {
    if (r.lojalita < 30) pridaj(1, '😠', `${r.meno} je nespokojný (lojalita ${r.lojalita}). Hrozí, že odíde.`);
    if (r.zraneny) pridaj(2, '🩹', `${r.meno} je zranený.`);
  }
  if (o?.dopyt.length) pridaj(2, '📈', `Stanica teraz potrebuje ${o.dopyt.map(k => KAT[k] || k).join(', ')} – platí za to viac.`);
  if (o?.hodiny && !o.hodiny.otvorene) pridaj(2, '🌙', `Obchod je zatvorený – ${o.hodiny.meno} ${o.hodiny.text}.`);
  if (s.osadnici?.osadnici) pridaj(2, '🏕', `Čaká na teba ${s.osadnici.osadnici} osadníkov.`);
  if (s.ludia.postavy.some(n => n.tu && n.pozna !== 'stretnuta' && n.stav === 'zivy')) pridaj(2, '❔', 'Na stanici sú ľudia, ktorých ešte nepoznáš.', 'ludia', 'Ľudia');
  return z.sort((a, b) => a.uroven - b.uroven);
}
const UROVNE = ['krit', 'dolezite', 'info'];
function udalostiSekcia(s) {
  const [radaText, radaCiel, radaTlacidlo] = rada(s);
  const z = udalosti(s);
  return `<section class="karta udalosti"><h3>📻 Aktuálne udalosti</h3>
    <div class="rada"><b>🧭 Čo teraz?</b><p>${esc(radaText)}</p>${radaCiel ? `<button class="maly hlavne" data-ides="${radaCiel}">${esc(radaTlacidlo)}</button>` : ''}</div>
    ${z.length ? `<div class="udalosti-zoznam">${z.map(u => `<div class="udalost-panel ${UROVNE[u.uroven]}"><i>${u.ikona}</i><p>${esc(u.text)}</p>${u.ciel ? `<button class="mini" data-ides="${u.ciel}">${esc(u.tlacidlo)}</button>` : ''}</div>`).join('')}</div>`
      : '<p class="slabe"><small>Na stanici je pokoj. Nič naliehavé sa nedeje.</small></p>'}
  </section>`;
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
// Život na stanici: kde sa čo deje (miesta a koľko ľudí tam práve je) + klebety.
function zivotNaStanici(s) {
  const g = s.ktoKde || [], h = s.hodiny;
  const spolu = g.reduce((n, x) => n + x.ludia.length, 0), spia = g.reduce((n, x) => n + x.ludia.filter(c => c.spi).length, 0);
  return `<section class="karta zivot"><h3>🏮 Život na stanici</h3>
    <p class="slabe"><small>${h?.noc ? '🌙 Je noc – väčšina ľudí spí, stráže držia hliadku.' : '☀️ Deň – na stanici sa pracuje a obchoduje.'} ${spolu ? `Známych ľudí tu vidno ${spolu}${spia ? `, z toho ${spia} spí` : ''}.` : ''}</small></p>
    ${g.length ? `<div class="miesta-stanice">${g.map(x => `<div class="miesto-stanice"><i>${esc(x.miesto.ikona)}</i><span>${esc(x.miesto.nazov)}</span><b>${x.ludia.length}</b></div>`).join('')}</div>` : ''}
    <button class="maly vedlajsie" data-klebety>🍺 Vypočuť klebety (${s.klebetyCena} 💰)</button>
  </section>`;
}
// Obyvatelia a NPC: profil (portrét, meno, povolanie, čo práve robí a kde). Ťuknutím sa otvorí postava.
function ludiaNaStanici(s) {
  const moji = s.ludia.postavy.filter(n => n.tu && n.spolocnik?.moj);
  const skupiny = [...(moji.length ? [{ miesto: { ikona: '🎒', nazov: 'S tebou' }, ludia: moji.map(n => ({ ...n, text: 'je s tebou', ikona: '' })) }] : []), ...(s.ktoKde || [])];
  if (!skupiny.length) return '<section class="karta"><h3>👥 Obyvatelia a NPC</h3><p class="slabe"><small>Nikoho známeho tu teraz nevidno.</small></p></section>';
  const kratke = m => esc(m.replace(/ „.*“/, ''));
  const ludia = skupiny.flatMap(g => g.ludia.map(n => ({ ...n, miesto: g.miesto })));
  return `<section class="karta kto-kde"><h3>👥 Obyvatelia a NPC <small class="slabe">${ludia.length}</small></h3>
    <div class="profily">${ludia.map(n => `<button class="clovek profil ${n.spi ? 'spi' : ''}" data-npc="${n.id}">${portret(n.portret, 48, ['postavy', n.id])}<div>
      <b>${kratke(n.meno)}${n.pozna !== 'stretnuta' ? ' <i class="odznak">?</i>' : ''}</b>
      ${n.povolanie ? `<small class="povolanie">${esc(n.povolanie)}</small>` : ''}
      <small>${esc(n.ikona)} ${esc(n.text)} · ${esc(n.miesto.ikona)} ${esc(n.miesto.nazov)}</small></div></button>`).join('')}</div></section>`;
}
// Situácia stanice: obyvatelia, bezpečnosť, spokojnosť a na koľko dní vystačia zásoby (zo správy stanice).
function situacia(st) {
  const x = st.situacia;
  if (!x) return '';
  const stav = (v, zle, dobre) => (v <= zle ? 'zle' : v >= dobre ? 'dobre' : '');
  const zasoby = Math.min(...Object.values(x.zasobyDni).filter(d => d !== null));
  const bunka = (n, v, t, tr, tip) => `<div class="sit ${tr}" data-tip="${esc(tip)}" tabindex="0"><small>${n}</small><b>${v}</b>${t ? `<i>${t}</i>` : ''}</div>`;
  return `<div class="situacia">
    ${bunka('Obyvatelia', x.obyvatelia, '', '', 'Koľko ľudí na stanici žije.')}
    ${bunka('Bezpečnosť', x.bezpecnost, '/100', stav(x.bezpecnost, 30, 65), 'Ako dobre je stanica chránená pred útokmi a zločinom.')}
    ${bunka('Spokojnosť', x.spokojnost, '/100', stav(x.spokojnost, 30, 65), 'Nálada obyvateľov. Nespokojní ľudia odchádzajú a búria sa.')}
    ${isFinite(zasoby) ? bunka('Zásoby', zasoby, zasoby === 1 ? 'deň' : zasoby < 5 ? 'dni' : 'dní', stav(zasoby, 2, 5), `Jedlo ${x.zasobyDni.jedlo ?? '–'} · voda ${x.zasobyDni.voda ?? '–'} · energia ${x.zasobyDni.energia ?? '–'} dní (najkratšie sa ukazuje).`) : ''}
  </div>`;
}

export function zobrazStanicu(s) {
  if (s.cesta.aktivna) return zobrazCestu(s);
  const st = s.stanica, o = s.obchod, inv = s.inventar;
  const vsetky = [...inv.batoh, ...inv.sklad, ...Object.values(inv.vybava)];
  const podlaId = Object.fromEntries(vsetky.map(x => [x.id, x]));
  const hlavicka = `
    <section class="karta stanica-hlavicka ${pohlad === 'mriezka' ? 'kompaktna' : ''}">
      ${pohlad === 'mriezka' ? '' : banner(obrUrlZ([['stanice', st.id], ['ui', s.obchod ? 'stanica-vseobecna' : 'opustena-stanica']]))}
      <div class="stanica-nazov"><h2>${esc(st.nazov)}</h2><span class="linka linka-${esc(String(st.linka).charAt(0))}">Linka ${esc(st.linka)}</span></div>
      <p class="stanica-popis">${esc(st.popis)}</p>
      ${situacia(st)}
      <small class="slabe">Vládne: ${st.frakcia ? `${esc(st.frakcia.hud.ikona)} ${esc(st.frakcia.nazov)}` : esc(st.vodca || '—')}${st.risa ? ` · ríša ${esc(st.risa)}` : ''}${st.obcan ? ' · si tu občan' : st.domov ? ` · tvoj domov: ${esc(st.domov)}` : ''}</small>
      <div class="prepinac pohlad-stanice">${[['zivot', '🏚 Život'], ['mriezka', '🧭 Prechádzka'], ['sprava', '🏛️ Správa']].map(([id, n]) => `<button data-pohlad="${id}" class="${pohlad === id ? 'aktivna' : ''}">${n}</button>`).join('')}</div>
    </section>`;
  const napojPohlad = () => obsah().querySelectorAll('[data-pohlad]').forEach(b => { b.onclick = () => { pohlad = b.dataset.pohlad; sessionStorage.setItem('stanicaPohlad', pohlad); zobrazStanicu(s); window.scrollTo(0, 0); }; });
  if (pohlad === 'sprava') {
    obsah().innerHTML = hlavicka + '<div id="sprava"></div>';
    napojPohlad();
    return zobrazSpravu(s);
  }
  let tovar = '';
  if (!o) tovar = '';
  else if (zalozka === 'kupit') {
    tovar = o.ponuka.map(d => `<div class="riadok-predmetu tovar" style="--q:${d.rarita.farba};--k:${farbaKategorie(d)}" title="${esc(d.popis)}">
      ${ikonaPredmetu(d)}<div><b>${esc(d.nazov)}</b><small>${esc(d.popis)}</small><small class="vlastnosti">${d.poskodenie ? `⚔ ${d.poskodenie[0]}–${d.poskodenie[1]} · ` : ''}${d.obrana ? `🛡 +${d.obrana} · ` : ''}⚖ ${d.vaha} kg${d.trh > 2 ? ` · <span class="chyba">dopyt ▲${d.trh} %</span>` : d.trh < -2 ? ` · <span class="ok">lacnejšie ▼${-d.trh} %</span>` : ''}</small></div>
      <button class="maly kup" data-kup="${d.id}" ${s.postava.naboje >= d.cena ? '' : 'disabled'}>Kúpiť · 💰 ${d.cena}</button></div>`).join('');
  } else if (zalozka === 'predat') {
    tovar = o.vykup.length ? o.vykup.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu tovar" style="--q:${x.rarita?.farba || 'var(--okraj)'};--k:${farbaKategorie(x)}">
      ${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}<small>${x.miesto === 'sklad' ? 'v sklade' : 'v batohu'}${stavText(x) ? ` · ${stavText(x)}` : ''}</small></div>
      <div class="tlacidla"><button class="maly predaj" data-predaj="${v.id}" data-n="1">Predať · 💰 ${v.cena}</button>${x.mnozstvo > 1 ? `<button class="maly vedlajsie" data-predaj="${v.id}" data-n="${x.mnozstvo}">Všetko ${v.cena * x.mnozstvo}</button>` : ''}</div></div>`; }).join('')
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
  const obchodSekcia = () => `<section class="karta obchod">
      <h3>🛒 ${esc(o.obchodnik.meno)}</h3><p class="slabe"><small>${esc(o.obchodnik.popis)}</small></p>
      ${zatvorene(o.hodiny)}
      ${o.zakony.zakaz ? `<p class="chyba"><small>${esc(o.zakony.zakaz)}</small></p>` : ''}
      ${o.zakony.nakup || o.zakony.vykup || o.zakony.dan ? `<p class="slabe"><small>Zákony stanice: ceny ${o.zakony.nakup >= 0 ? '+' : ''}${o.zakony.nakup} %, výkup ${o.zakony.vykup >= 0 ? '+' : ''}${o.zakony.vykup} %${o.zakony.clo ? ` (clo ${o.zakony.clo} %)` : ''}${o.zakony.dan ? ` · ${o.zakony.dan} % z nákupu ide do pokladnice` : ''}.</small></p>` : ''}
      ${o.dopyt.length ? `<p class="dopyt"><small>📈 Stanica teraz potrebuje: ${o.dopyt.map(k => KAT[k] || k).join(', ')} – platí za to viac.</small></p>` : ''}
      <div class="prepinac obchod-zalozky">${[['kupit', '⬇ Kúpiť'], ['predat', '⬆ Predať'], ['opravit', '🔧 Opraviť'], ...(o.zberatel ? [['zberatel', '🏺 Zberateľ']] : [])].map(([id, n]) => `<button data-zal="${id}" class="zal-${id} ${zalozka === id ? 'aktivna' : ''}">${n}</button>`).join('')}</div>
      <div class="obchod-pult pult-${zalozka}"><p class="pult-info">${{ kupit: `Kupuješ od obchodníka · máš <b>💰 ${s.postava.naboje}</b>`, predat: 'Predávaš obchodníkovi · cena podľa stavu veci a dopytu', opravit: 'Oprava výbavy u obchodníka', zberatel: 'Zberateľ vykupuje vzácne a zberateľské veci' }[zalozka] || ''}</p>
      <div class="zoznam mriezka-tovaru">${tovar}</div></div>
      <p class="slabe"><small>Kúpené veci idú do batohu, a ak sa nezmestia, do skladu na stanici.</small></p>
    </section>`;
  const osetrovnaSekcia = () => `<section class="karta osetrovna">
      <h3>🩺 Ošetrovňa – ${esc(o.lekar.meno)}</h3>
      ${zatvorene(o.lekar.hodiny)}
      <p class="slabe"><small>Na stanici sa životy dopĺňajú samé (pomaly). Lekár ťa dá dokopy hneď${s.postava.zraneny ? ' a vylieči aj ťažké zranenie' : ''}.</small></p>
      <button ${o.lekar.cena > 0 && s.postava.naboje >= o.lekar.cena ? '' : 'disabled'} id="osetrit">${o.lekar.cena > 0 ? `Ošetriť za 💰 ${o.lekar.cena}` : 'Si zdravý'}</button>
    </section>`;
  // Panely pre prechádzku po stanici (mriežka): tie isté sekcie ako v pohľade „Život“.
  const izbaInfo = (id, tam) => { const i = st.mriezka.miesta[id] || { nazov: id, ikona: '•' };
    return `<section class="karta"><h3>${esc(i.ikona)} ${esc(i.nazov)}</h3>${tam.length ? `<div class="profily">${tam.map(n => `<button class="clovek profil" data-npc="${n.id}">${portret(n.portret, 40, ['postavy', n.id])}<div><b>${esc(n.meno.replace(/ „.*“/, ''))}</b><small>${esc(n.ikona || '')} ${esc(n.text)}</small></div></button>`).join('')}</div>` : '<p class="slabe">Nikto tu teraz nie je.</p>'}</section>`; };
  const panely = {
    izbaInfo,
    izby: {
      trh: (id, tam) => (o ? obchodSekcia() : OPUSTENA) + (tam.length ? izbaInfo(id, tam) : ''),
      osetrovna: (id, tam) => (o ? osetrovnaSekcia() : '') + (tam.length ? izbaInfo(id, tam) : ''),
      dielna: (id, tam) => dielna(s) + (tam.length ? izbaInfo(id, tam) : ''),
      krcma: (id, tam) => zivotNaStanici(s) + (tam.length ? izbaInfo(id, tam) : '') + rekruti(s) + osadnici(s),
      kancelaria: (id, tam) => `<section class="karta"><h3>🏛 Kancelária rady</h3><p>Tu sa rozhoduje o zákonoch, stavbách a peniazoch stanice.</p><button class="hlavne" data-pohlad="sprava">Otvoriť správu stanice</button></section>` + (tam.length ? izbaInfo(id, tam) : ''),
    },
    // Priestor frakcie: kto sú, tvoja reputácia, členstvo, príspevok a ich ľudia.
    frakcia: (id, tam) => {
      const f = st.mriezka.frakcie?.[id];
      if (!f) return izbaInfo(id, tam);
      const typ = { sidlo: 'Sídlo frakcie', zastupenie: 'Zastúpenie frakcie', kontakt: 'Kontakt frakcie' }[f.typ];
      return `<section class="karta frakcia-priestor" style="--f:${f.farba || 'var(--mosadz)'}"><h3>${esc(f.ikona)} ${esc(f.nazov)} <small class="slabe">· ${typ}</small></h3>
        ${f.uvitanie ? `<p class="pribeh">„${esc(f.uvitanie)}“</p>` : ''}
        <p><small><span class="slabe">Čomu veria:</span> ${esc(f.ideologia || '—')}<br><span class="slabe">Živí sa:</span> ${esc(f.zivi || '—')}${f.hlavna ? `<br><span class="slabe">Hlavná stanica:</span> ${esc(f.hlavna)}` : ''}</small></p>
        <div class="frakcia-rep"><span>Reputácia <b>${f.reputacia}</b> · ${esc(f.uroven)}</span>${f.clen ? `<span class="ok">Si člen – ${esc(f.clen.hodnost)}</span>` : ''}</div>
        ${f.mozeVstupit ? `<button class="hlavne" id="frakcia-vstup" ${f.mozeVstupit.mozne ? '' : 'disabled'}>Vstúpiť do frakcie${f.mozeVstupit.mozne ? '' : ` (treba reputáciu ${f.mozeVstupit.prah})`}</button>` : ''}
        <h4>Príspevok frakcii</h4>
        <p class="slabe"><small>Za každých ${f.prispevok.zaRep} 💰 +1 reputácia. Dnes ešte najviac +${f.prispevok.zostava}${f.typ === 'kontakt' ? ' (v kontakte len polovica – viac prijmú v sídle alebo zastúpení)' : ''}.</small></p>
        <div class="dar"><input type="number" id="prispevok-n" min="${f.prispevok.zaRep}" step="${f.prispevok.zaRep}" value="${f.prispevok.zaRep}" ${f.prispevok.zostava ? '' : 'disabled'}><button class="maly" data-prispej="${f.id}" ${f.prispevok.zostava ? '' : 'disabled'}>Prispieť</button></div>
        ${f.ulohy.length ? `<h4>Akú prácu dávajú</h4><ul class="drobny">${f.ulohy.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${f.tovar.length ? `<h4>Čo sa u nich dá získať</h4><ul class="drobny">${f.tovar.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </section>` + (tam.length ? izbaInfo(id, tam) : '');
    },
    cestovanie: () => cestovanieSekcia(s),
    udalosti: () => poslednaCesta(s) + udalostiSekcia(s),
  };
  if (pohlad === 'mriezka') obsah().innerHTML = hlavicka + mriezkaHtml(s, panely);
  else obsah().innerHTML = `
    ${hlavicka}
    <div class="stanica-mriezka">
      <div class="stlpec">
        ${poslednaCesta(s)}
        ${udalostiSekcia(s)}
        ${nadpis('01', 'Stanica a ľudia')}
        ${zivotNaStanici(s)}
        ${ludiaNaStanici(s)}
        ${rekruti(s)}
      </div>
      <div class="stlpec">
        ${nadpis('02', 'Obchody', o ? '' : 'nikto tu neobchoduje')}
        ${o ? obchodSekcia() : OPUSTENA}
        ${nadpis('03', 'Dostupné aktivity', 'ošetrovňa, dielňa, cestovanie')}
        ${o ? osetrovnaSekcia() : ''}
        ${dielna(s)}
        ${osadnici(s)}
      </div>
    </div>
    ${nadpis('04', 'Mapa a cestovanie')}
    ${cestovanieSekcia(s)}`;
  napojPohlad();
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-zal]').forEach(b => { b.onclick = () => { zalozka = b.dataset.zal; zobrazStanicu(s); }; });
  q('[data-ides]').forEach(b => { b.onclick = () => prepni(b.dataset.ides); });
  q('[data-kup]').forEach(b => { b.onclick = () => akcia('/obchod/kup', { predmet: b.dataset.kup }, r => `Kúpené za ${r.cena} 💰${r.doSkladu ? ' (do skladu)' : ''}`); });
  q('[data-predaj]').forEach(b => { b.onclick = () => akcia('/obchod/predaj', { predmet: Number(b.dataset.predaj), mnozstvo: Number(b.dataset.n) }, r => `Predané za ${r.cena} 💰`); });
  q('[data-oprav]').forEach(b => { b.onclick = () => akcia('/obchod/oprav', { predmet: Number(b.dataset.oprav) }, r => `Opravené za ${r.cena} 💰`); });
  q('[data-npc]').forEach(b => { b.onclick = () => { otvorPostavu(b.dataset.npc); prepni('ludia'); }; });
  napojCestovanie(s, () => zobrazStanicu(s));
  if (pohlad === 'mriezka') { napojMriezku(s, () => zobrazStanicu(s), id => { otvorPostavu(id); prepni('ludia'); }); onmriezka = () => zobrazStanicu(s); }
  q('[data-otvor-mapu]').forEach(b => { b.onclick = () => otvorMapu(s); });
  q('[data-prispej]').forEach(b => { b.onclick = () => akcia('/frakcie/prispej', { frakcia: b.dataset.prispej, naboje: Number(document.getElementById('prispevok-n').value) }, r => r.sprava); });
  const fv = document.getElementById('frakcia-vstup');
  if (fv && fv.closest('.frakcia-priestor')) fv.onclick = () => akcia('/frakcie/vstup', {}, r => r.sprava);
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
