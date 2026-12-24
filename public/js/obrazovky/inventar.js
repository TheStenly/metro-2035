// Inventár (looting §12) – „otvorený batoh“: vľavo kategórie, v strede priehradky s predmetmi, vpravo detail.
// Hore lišta s kapacitou, počtom vecí, vyhľadávaním a triedením. Pod tým výbava (sloty) a opasok s artefaktmi.
// Všetky akcie volajú existujúce API (nasadiť, zložiť, použiť, naštudovať, presunúť, opraviť, rozobrať).
// Zahadzovanie hra nepozná, preto ho inventár neponúka.
import { obsah, esc, pruh, ikonaPredmetu, obrUrl, farbaKategorie, nazovKategorie } from '../ui.js';
import { akcia } from '../main.js';

const SLOTY = { hlavna: 'Strelná zbraň', chladna: 'Chladná zbraň', hlava: 'Hlava', maska: 'Maska', telo: 'Telo', brnenie: 'Brnenie', ruky: 'Ruky', nohy: 'Nohy', batoh: 'Batoh', nastroj: 'Nástroj', opasok: 'Opasok', detektor: 'Detektor' };
const KATEGORIE = { zbrane: 'Zbrane', municia: 'Munícia', brnenie: 'Brnenie', oblecenie: 'Oblečenie', ochrana: 'Ochrana', batohy: 'Batohy', naradie: 'Náradie', jedlo: 'Jedlo', lieky: 'Lieky', suroviny: 'Suroviny', dokumenty: 'Dokumenty', artefakty: 'Artefakty' };
const ODOLNOSTI = { strelne: '🔫 strely', zblizka: '🗡️ zblízka', vybuch: '💥 tlak', ohen: '🔥 oheň', elektrina: '⚡ elektrina', chemia: '🧪 kyselina', radiacia: '☢ radiácia', psi: '👁️ psi' };
const MAX_SLOTOV = 5;
// Farebné štítky efektov artefaktu (zelené plusy, červené mínusy, zlatá schopnosť).
const efekty = x => (x.artefakt ? `<div class="efekty-artefaktu">${x.artefakt.efekty.map(e => `<span class="efekt ${e.schopnost ? 'schopnost' : e.dobre ? 'dobre' : 'zle'}">${esc(e.text)}</span>`).join('')}</div>` : '');
const POVOD = { predvojnovy: 'Predvojnové', povojnovy: 'Povojnové' };
let vybrany = null;
const filter = { povod: '', rarita: '', stav: '' };   // ďalšie filtre (kategória je vľavo)
let kat = 'vsetko', kontajner = 'batoh', hladaj = '', triedenie = 'kategoria', dalsieFiltre = false;
let mozeSklad = true;   // dá sa na tejto stanici niečo odložiť do skladu (máš tu skrýšu)?
let tahany = null;   // id predmetu, ktorý sa práve ťahá myšou (drag & drop)

const farbaStavu = id => ({ novy: '#7fc06a', dobry: '#a8b88a', opotrebovany: '#c9a24a', poskodeny: '#d07a3a', kriticky: '#c84a3a', nefunkcny: '#7a5a5a' }[id] || 'var(--slabe)');

// Krátky riadok pod názvom.
const kratko = x => [
  `<span style="color:${x.rarita.farba}">${esc(x.rarita.nazov)}</span>`,
  x.stav ? `<span style="color:${farbaStavu(x.stav.id)}">${esc(x.stav.nazov)}</span>` : '',
  x.kvalita && x.kvalita.id !== 'bezne' ? `<span style="color:${x.kvalita.farba}">${esc(x.kvalita.nazov)}</span>` : '',
  x.zbran ? `${x.zbran.poskodenie[0]}–${x.zbran.poskodenie[1]} dmg` : '',
  x.obrana ? `obrana +${x.obrana}` : '',
  `${x.vaha} kg`,
].filter(Boolean).join(' · ');

// Karta predmetu s príbehom (otvorí sa po ťuknutí).
function karta(x) {
  const h = x.hodnoty;
  const vlastnosti = [
    x.zbran && `Poškodenie ${x.zbran.poskodenie[0]}–${x.zbran.poskodenie[1]}${x.zbran.zasobnik ? ` · zásobník ${x.zbran.zasobnik} (${esc(x.zbran.strelivo)})` : ''} · spoľahlivosť ${x.zbran.spolahlivost} %`,
    x.obrana && `Obrana +${x.obrana}`,
    (x.nosnost || x.kapacita) && `Batoh: +${x.nosnost} kg, ${x.kapacita} l`,
    x.zivotnost !== null && `Životnosť ${x.zivotnost}/${x.maxZivotnost}`,
    x.jedlo && `Energia ${x.jedlo.energia} · výživa ${x.jedlo.vyziva}/10 · trvanlivosť: ${esc(x.jedlo.trvanlivost)}${x.jedlo.otrava ? ` · riziko otravy ${x.jedlo.otrava} %` : ''}`,
    x.liek && `Účinnosť: ${esc(x.liek.ucinnost)}${x.liek.exspiracia && x.liek.exspiracia !== '—' ? ` · exspirácia ${esc(x.liek.exspiracia)}` : ''}`,
    x.plan && `📐 Naučí výrobu: ${esc(x.plan)}`,
    x.artefakt && `${esc(x.artefakt.trieda)} artefakt z anomálie ${esc(x.artefakt.anomalia)}`,
    x.slotyArtefaktov && `🔗 Sloty na artefakty: ${x.slotyArtefaktov}${x.tienenie ? ` · tienenie ${x.tienenie} %` : ''}`,
    x.detektor !== null && x.detektor !== undefined && `📡 Detektor triedy ${x.detektor}: odhalí ${['bežné', 'bežné a neobvyklé', 'aj vzácne a epické', 'všetky – aj legendárne'][x.detektor]} artefakty`,
    x.puzdro && `🥫 Zatieni ${x.puzdro} artefakt v batohu`,
    `${x.vaha} kg · ${x.objem} l`,
  ].filter(Boolean);
  const nalez = x.nalez ? `Nájdené: ${esc(x.nalez.kde || '')}${x.nalez.stanica ? ` (${esc(x.nalez.stanica)})` : ''}${x.nalez.skryte ? ' – skrytá priehradka' : ''}` : '';
  const tl = [];
  if (x.slot && x.miesto !== 'vybava') tl.push(`<button class="maly" data-nasad="${x.id}">Nasadiť</button>`);
  if (x.miesto === 'vybava') tl.push(`<button class="maly vedlajsie" data-zloz="${x.vybavaSlot}">Zložiť</button>`);
  if (x.pouzitie && x.miesto !== 'vybava' && (x.pouzitie.zivoty || x.pouzitie.krvacanie || x.pouzitie.radiacia)) tl.push(`<button class="maly" data-pouzi="${x.id}">Použiť${x.pouzitie.zivoty ? ` (+${x.pouzitie.zivoty} ❤)` : ''}</button>`);
  if (x.plan && x.miesto !== 'vybava') tl.push(`<button class="maly" data-plan="${x.id}">📐 Naštudovať</button>`);
  if (x.miesto === 'batoh' && mozeSklad) tl.push(`<button class="maly vedlajsie" data-presun="${x.id}" data-kam="sklad">Do skladu</button>`);
  if (x.miesto === 'sklad') tl.push(`<button class="maly vedlajsie" data-presun="${x.id}" data-kam="batoh">Do batohu</button>`);
  if (x.zivotnost !== null && x.zivotnost < x.maxZivotnost) tl.push(`<button class="maly vedlajsie" data-opravsam="${x.id}">🔧 Opraviť sám</button>`);
  if (x.recyklacia && x.miesto !== 'vybava' && !x.unikatny) tl.push(`<button class="maly vedlajsie" data-rozober="${x.id}">♻ Rozobrať</button>`);
  return `<div class="karta-predmetu">
    <div class="stitky"><span class="stitok" style="border-color:${x.rarita.farba};color:${x.rarita.farba}">${esc(x.rarita.nazov)}${x.unikatny ? ' · unikát' : ''}</span>
      <span class="stitok">${esc(POVOD[x.povod])}</span><span class="stitok">${esc(KATEGORIE[x.kategoria] || x.kategoria)}</span>
      ${x.stav ? `<span class="stitok" style="color:${farbaStavu(x.stav.id)}">${esc(x.stav.nazov)}</span>` : ''}</div>
    <p class="pribeh">${esc(x.pribeh || x.popis)}</p>
    ${efekty(x)}
    ${x.pribeh && x.popis !== x.pribeh ? `<small>${esc(x.popis)}</small>` : ''}
    ${x.vyrobca ? `<small>Výrobca: ${esc(x.vyrobca)}</small>` : ''}
    ${nalez ? `<small>${nalez}</small>` : ''}
    ${vlastnosti.map(v => `<small>${v}</small>`).join('')}
    <div class="hodnoty">
      <span title="Obchodná hodnota">💰 ${h.obchodna}</span>
      ${h.zberatelska ? `<span title="Zberateľská hodnota">🏺 ${h.zberatelska}</span>` : ''}
      ${h.vyrobna ? `<span title="Hodnota surovín pri rozobratí">♻ ${h.vyrobna}</span>` : ''}
      <span title="Strategická hodnota (0–5)">⭐ ${'●'.repeat(h.strategicka)}${'○'.repeat(5 - h.strategicka)}</span>
    </div>
    ${x.recyklacia ? `<small>Rozobratím: ${x.recyklacia.map(r => `${r.n}× ${esc(r.nazov)}`).join(', ')}</small>` : ''}
    <div class="tlacidla">${tl.join('')}</div></div>`;
}


// Kategórie v ľavom paneli. Herné kategórie sa do nich zlúčia; nápoje (podkategória „napoje“) sú Voda.
const SKUPINY = [
  ['vsetko', 'Všetko', '<path d="M4 7h16v13H4zM9 7V4h6v3M4 12h16"/>'],
  ['jedlo', 'Jedlo', '<path d="M5 11h14a7 7 0 0 1-14 0zM8 8c0-2 2-2 2-4M12 8c0-2 2-2 2-4"/>'],
  ['voda', 'Voda', '<path d="M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z"/>'],
  ['lieky', 'Lieky', '<rect x="4" y="7" width="16" height="13" rx="1"/><path d="M9 7V4h6v3M12 10v7M8.5 13.5h7"/>'],
  ['zbrane', 'Zbrane', '<path d="M3 9h15l2 2-2 1H9l-1 6H5l1-6H3z"/>'],
  ['municia', 'Munícia', '<path d="M7 21V9l2-5 2 5v12zM14 21V9l2-5 2 5v12zM7 12h4M14 12h4"/>'],
  ['naradie', 'Náradie', '<path d="M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9a4 4 0 0 1-2-2z"/>'],
  ['materialy', 'Materiály', '<path d="M4 17l8 4 8-4M4 12l8 4 8-4M12 3l8 4-8 4-8-4z"/>'],
  ['ostatne', 'Ostatné', '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>'],
];
const skupina = x => x.podkategoria === 'napoje' ? 'voda' : ({ jedlo: 'jedlo', lieky: 'lieky', zbrane: 'zbrane', municia: 'municia', naradie: 'naradie', suroviny: 'materialy' }[x.kategoria] || 'ostatne');
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TRIEDENIE = { kategoria: 'Kategória', nazov: 'Názov', vaha: 'Hmotnosť', hodnota: 'Hodnota' };
const kg = n => (Math.round(n * 100) / 100).toString().replace('.', ',');
const kusov = x => x.mnozstvo || 1;

// Riadok vo výbave / na opasku: ťuknutím sa predmet otvorí v detaile.
function riadok(x) {
  return `<div class="riadok-predmetu ${vybrany === x.id ? 'otvoreny' : ''}" data-vyber="${x.id}" style="--q:${x.rarita.farba}" draggable="false">
    ${ikonaPredmetu(x)}
    <div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` <span class="pocet">×${x.mnozstvo}</span>` : ''}<small>${kratko(x)}</small></div></div>`;
}

const prejdeFiltrom = x => (kat === 'vsetko' || skupina(x) === kat) && (!filter.povod || x.povod === filter.povod)
  && (!filter.rarita || x.rarita.id === filter.rarita) && (!filter.stav || x.stav?.id === filter.stav)
  && (!hladaj || x.nazov.toLowerCase().includes(hladaj.toLowerCase()));
const zorad = z => z.slice().sort({
  nazov: (a, b) => a.nazov.localeCompare(b.nazov, 'sk'),
  vaha: (a, b) => b.vaha * kusov(b) - a.vaha * kusov(a) || a.nazov.localeCompare(b.nazov, 'sk'),
  hodnota: (a, b) => (b.hodnoty?.obchodna ?? 0) - (a.hodnoty?.obchodna ?? 0) || a.nazov.localeCompare(b.nazov, 'sk'),
  kategoria: (a, b) => SKUPINY.findIndex(g => g[0] === skupina(a)) - SKUPINY.findIndex(g => g[0] === skupina(b)) || a.nazov.localeCompare(b.nazov, 'sk'),
}[triedenie]);

// Ďalšie filtre (pôvod, rarita, stav) – skryté pod tlačidlom, aby lišta ostala prehľadná.
function filtre(inv) {
  const select = (id, nazov, moznosti) => `<label class="filter"><small>${nazov}</small><select data-filter="${id}">
    <option value="">Všetko</option>${moznosti.map(([v, n]) => `<option value="${esc(v)}" ${filter[id] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  return `<div class="filtre">
    ${select('povod', 'Pôvod', Object.entries(POVOD))}
    ${select('rarita', 'Rarita', inv.filtre.rarity.map(r => [r.id, r.nazov]))}
    ${select('stav', 'Stav', inv.filtre.stavy.map(r => [r.id, r.nazov]))}
  </div>`;
}

// Jedna priehradka batohu: obrázok v strede, počet vpravo dole, stav dole, rarita farebným rámom.
function priehradka(x) {
  const stav = x.zivotnost !== null && x.maxZivotnost ? Math.round((x.zivotnost / x.maxZivotnost) * 100) : null;
  const vzacny = x.rarita.id !== 'bezny';
  return `<button class="priehradka ${vybrany === x.id ? 'aktivna' : ''} ${vzacny ? 'vzacna' : ''}" data-vyber="${x.id}" data-tooltip="${x.id}" draggable="true"
    style="--q:${x.rarita.farba};--k:${farbaKategorie(x)}" aria-label="${esc(x.nazov)}${x.mnozstvo > 1 ? `, ${x.mnozstvo} kusov` : ''}">
    <span class="pr-obraz">${ikonaPredmetu(x)}</span>
    <span class="pr-nazov">${esc(x.nazov)}</span>
    ${x.mnozstvo > 1 ? `<span class="pr-pocet">${x.mnozstvo}</span>` : ''}
    ${stav !== null ? `<span class="pr-stav" title="Stav ${stav} %"><i style="width:${stav}%;background:${farbaStavu(x.stav?.id)}"></i></span>` : x.stav ? `<span class="pr-bodka" style="background:${farbaStavu(x.stav.id)}" title="${esc(x.stav.nazov)}"></span>` : ''}
  </button>`;
}
// Mriežka: predmety vybraného kontajnera + prázdne priehradky do plných riadkov (najmenej 24).
function mriezka(s) {
  const zoznam = s.inventar[kontajner];
  const z = zorad(zoznam.filter(prejdeFiltrom));
  const sprava = !zoznam.length ? (kontajner === 'batoh' ? 'Batoh je prázdny.' : 'Sklad je prázdny. Sem idú aj výrobky z dielne.') : !z.length ? 'Nič nevyhovuje výberu.' : '';
  return `${sprava ? `<p class="mriezka-sprava">${sprava}</p>` : ''}
    <div class="priehradky" data-kontajner="${kontajner}">${z.map(priehradka).join('')}</div>`;
}
// Prázdne priehradky doplní tak, aby boli riadky plné (najmenej 4 riadky) – počet stĺpcov závisí od šírky obrazovky.
function doplnPrazdne() {
  const m = obsah().querySelector('.priehradky');
  if (!m) return;
  m.querySelectorAll('.prazdna').forEach(e => e.remove());
  const stlpce = getComputedStyle(m).gridTemplateColumns.split(' ').filter(Boolean).length || 4;
  const n = m.children.length, riadky = Math.max(4, Math.ceil(n / stlpce));
  m.insertAdjacentHTML('beforeend', '<span class="priehradka prazdna" aria-hidden="true"></span>'.repeat(riadky * stlpce - n));
}
let sledujSirku;
addEventListener('resize', () => { clearTimeout(sledujSirku); sledujSirku = setTimeout(doplnPrazdne, 150); });

// Pravý panel: veľký obrázok, údaje a akcie vybraného predmetu.
function detail(s) {
  const inv = s.inventar;
  const x = [...inv.batoh, ...inv.sklad, ...Object.values(inv.vybava)].find(v => v?.id === vybrany);
  if (!x) return `<div class="detail-prazdny">${svg(SKUPINY[0][2])}<p>Vyber predmet</p><small>Ťukni na priehradku a uvidíš podrobnosti a čo s ním môžeš urobiť.</small></div>`;
  const stav = x.zivotnost !== null && x.maxZivotnost ? `${x.zivotnost} / ${x.maxZivotnost}` : x.stav ? esc(x.stav.nazov) : '—';
  const miesto = { batoh: 'v batohu', sklad: 'v sklade na stanici', vybava: 'nasadené' }[x.miesto] || '';
  return `<div class="detail-predmetu" style="--q:${x.rarita.farba};--k:${farbaKategorie(x)}">
    <button class="detail-zavri mini" data-zavri aria-label="Zavrieť detail">✕</button>
    <div class="detail-obraz">${ikonaPredmetu(x)}</div>
    <small class="detail-kat">${esc(nazovKategorie(x))} · ${miesto}</small>
    <h3 class="detail-nazov">${esc(x.nazov)}</h3>
    <div class="detail-cisla">
      <div><small>Hmotnosť</small><b>${kg(x.vaha * kusov(x))} kg</b>${x.mnozstvo > 1 ? `<i>${kg(x.vaha)} kg/ks</i>` : ''}</div>
      <div><small>Hodnota</small><b>💰 ${x.hodnoty?.obchodna ?? '–'}</b>${x.mnozstvo > 1 ? `<i>spolu ${(x.hodnoty?.obchodna ?? 0) * x.mnozstvo}</i>` : ''}</div>
      <div><small>Počet</small><b>${kusov(x)}</b></div>
      <div><small>Stav</small><b style="color:${x.stav ? farbaStavu(x.stav.id) : 'inherit'}">${stav}</b>${x.stav && x.zivotnost !== null ? `<i>${esc(x.stav.nazov)}</i>` : ''}</div>
    </div>
    ${karta(x)}
    ${x.mnozstvo > 1 && x.miesto !== 'vybava' && (x.miesto === 'sklad' || mozeSklad) ? `<button class="maly vedlajsie presun-kus" data-presun="${x.id}" data-kam="${x.miesto === 'batoh' ? 'sklad' : 'batoh'}" data-n="1">Presunúť 1 ks ${x.miesto === 'batoh' ? 'do skladu' : 'do batohu'}</button>` : ''}
  </div>`;
}

// Opasok s artefaktmi, ožiarenie a odolnosti.
function opasok(inv, p) {
  const n = p.slotyArtefaktov || 0, r = p.radiacia || {};
  const nosene = Array.from({ length: MAX_SLOTOV }, (_, i) => inv.vybava[`artefakt${i + 1}`]);
  const odol = Object.entries(p.odolnost || {}).filter(([, v]) => v);
  return `<section class="karta">
    <h3>🔗 Opasok – artefakty <small class="slabe">${nosene.filter(Boolean).length}/${n}</small></h3>
    ${n ? '' : '<p class="slabe"><small>Nemáš kam zavesiť artefakty. Sloty dáva opasok (slot Opasok) a niektoré brnenia.</small></p>'}
    <div class="opasok-sloty">${nosene.map((x, i) => x
      ? `<div class="opasok-slot plny" data-vyber="${x.id}" title="${esc(x.nazov)}">${ikonaPredmetu(x)}${esc(x.nazov)}</div>`
      : `<div class="opasok-slot ${i < n ? '' : 'zamknuty'}">${i < n ? (obrUrl('ui', 'opasok-slot') ? `<img class="obr-ikona" src="${obrUrl('ui', 'opasok-slot')}" alt="">` : '') + 'voľné' : '🔒'}</div>`).join('')}</div>
    ${nosene.filter(Boolean).map(riadok).join('')}
    ${(p.synergie || []).map(x => `<p><small class="${x.synergia ? 'zlato' : 'varovanie'}">${x.synergia ? '✦' : '⚠'} <b>${esc(x.nazov)}</b> – ${esc(x.popis)}</small></p>`).join('')}
    <div class="stat-riadok"><span title="Ožiarenie">☢ Ožiarenie</span>${pruh(r.hladina || 0, r.max || 120, r.uroven ? 'pretazeny' : 'vaha')}</div>
    <p class="slabe"><small>${r.uroven ? `<b class="varovanie">${esc(r.uroven)}</b> · ` : ''}${r.zaHodinu > 0 ? `+${r.zaHodinu} ☢ za hernú hodinu (artefakty)` : r.zaHodinu < 0 ? `${r.zaHodinu} ☢ za hodinu (artefakty odčerpávajú)` : 'Telo sa pomaly čistí.'} Protiradiačné tabletky a pálenka ožiarenie znížia. Artefakty v batohu žiaria z polovice – olovené puzdro ich zatieni.</small></p>
    ${odol.length ? `<p><small>Odolnosť: ${odol.map(([t, v]) => `<span class="efekt ${v > 0 ? 'dobre' : 'zle'}">${ODOLNOSTI[t]} ${v > 0 ? '+' : ''}${v} %</span>`).join(' ')}</small></p>` : ''}
  </section>`;
}

// Tooltip pri prejdení myšou (len na PC – na dotykovom displeji ho nahrádza detail).
let tip;
function ukazTip(el, x, e) {
  tip ||= Object.assign(document.createElement('div'), { className: 'inv-tooltip' });
  if (!tip.isConnected) document.body.appendChild(tip);
  tip.innerHTML = `<b style="color:${x.rarita.farba}">${esc(x.nazov)}</b><small>${esc(x.rarita.nazov)} · ${esc(nazovKategorie(x))}</small>
    <p>${esc(x.popis)}</p><div><span>⚖ ${kg(x.vaha * kusov(x))} kg</span><span>💰 ${x.hodnoty?.obchodna ?? '–'}</span>${x.zivotnost !== null ? `<span>🔧 ${x.zivotnost}/${x.maxZivotnost}</span>` : ''}${x.stav ? `<span style="color:${farbaStavu(x.stav.id)}">${esc(x.stav.nazov)}</span>` : ''}</div>`;
  tip.hidden = false;
  posunTip(e);
}
function posunTip(e) {
  if (!tip || tip.hidden) return;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(e.clientX + 16, innerWidth - w - 8)}px`;
  tip.style.top = `${e.clientY + 18 + h > innerHeight ? e.clientY - h - 12 : e.clientY + 18}px`;
}
const skryTip = () => { if (tip) tip.hidden = true; };

export function zobrazInventar(s) {
  const inv = s.inventar, p = s.postava, sk = inv.skrysa || {};
  mozeSklad = !sk.naCeste && !sk.zamknute && sk.kg > 0;
  skryTip();
  const vsetky = [...inv.batoh, ...inv.sklad, ...Object.values(inv.vybava).filter(Boolean)];
  const podlaId = Object.fromEntries(vsetky.map(x => [x.id, x]));
  if (vybrany && !podlaId[vybrany]) vybrany = null;
  const vKontajneri = inv[kontajner];
  const pocty = Object.fromEntries(SKUPINY.map(([id]) => [id, vKontajneri.filter(x => id === 'vsetko' || skupina(x) === id).reduce((n, x) => n + kusov(x), 0)]));
  const pretazeny = inv.nesene > p.nosnost;
  const aktivneFiltre = Object.values(filter).filter(Boolean).length;
  obsah().innerHTML = `
    <section class="batoh-panel ${vybrany ? 'ma-detail' : ''}">
      <header class="batoh-lista">
        <div class="kapacita ${pretazeny ? 'pretazeny' : inv.nesene > p.nosnost * 0.85 ? 'takmer' : ''}">
          <div class="kap-riadok"><span>🎒 Batoh</span><b>${kg(inv.nesene)} / ${p.nosnost} kg</b></div>
          ${pruh(inv.nesene, p.nosnost, pretazeny ? 'pretazeny' : 'vaha')}
          <div class="kap-riadok drobne"><span>Objem ${kg(inv.objem)} / ${inv.kapacita} l</span><span>${inv.batoh.reduce((n, x) => n + kusov(x), 0)} ks v batohu · ${inv.sklad.reduce((n, x) => n + kusov(x), 0)} ks v sklade</span></div>
        </div>
        <div class="batoh-ovladanie">
          <label class="hladanie">${svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>')}<input type="search" id="invHladaj" placeholder="Hľadať predmet…" value="${esc(hladaj)}" autocomplete="off"></label>
          <label class="triedenie"><small>Triediť</small><select id="invTried">${Object.entries(TRIEDENIE).map(([v, n]) => `<option value="${v}" ${triedenie === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <button class="maly vedlajsie ${aktivneFiltre ? 'ma-filter' : ''}" id="invFiltre">Filtre${aktivneFiltre ? ` (${aktivneFiltre})` : ''}</button>
        </div>
        ${dalsieFiltre ? `<div class="dalsie-filtre">${filtre(inv)}${aktivneFiltre || hladaj || kat !== 'vsetko' ? '<button class="maly vedlajsie" id="zrusFilter">Zrušiť všetky filtre</button>' : ''}</div>` : ''}
        ${pretazeny ? '<p class="varovanie">Si preťažený. Na prieskum nepôjdeš, kým niečo neodložíš do skladu alebo nepredáš.</p>' : ''}
      </header>
      <div class="kontajnery" role="tablist">${[['batoh', '🎒 Batoh', inv.batoh], ['sklad', '📦 Sklad<span class="pc-text"> na stanici</span>', inv.sklad]].map(([id, n, z]) => `<button role="tab" class="kontajner ${kontajner === id ? 'aktivny' : ''}" data-kontajner-prepni="${id}" data-ciel="${id}">${n} <small>${z.length}</small></button>`).join('')}</div>
      ${kontajner === 'sklad' ? `<div class="batoh-pozn sklad-info">${sk.naCeste ? '<p class="slabe"><small>Si v tuneli. Sklady sú na staniciach – k veciam sa dostaneš, keď tam prídeš.</small></p>'
        : `${sk.kg > 0 ? `<div class="kap-riadok"><span>📦 Sklad · ${esc(sk.stanica)}</span><b>${kg(sk.uzite)} / ${sk.kg} kg</b></div>${pruh(sk.uzite, sk.kg, sk.uzite > sk.kg ? 'pretazeny' : 'vaha')}<p class="slabe"><small>${esc(sk.zdroje.join(' + '))}. Veci zo skladu sa dajú použiť len na tejto stanici.</small></p>`
          : sk.zamknute ? '<p class="varovanie"><small>Nájom skrýše vypršal – k veciam sa nedostaneš, kým nezaplatíš (Stanica → Skrýše).</small></p>'
          : `<p class="slabe"><small>Na stanici ${esc(sk.stanica || '')} nemáš skrýšu. Prenajmi si bedňu v bare alebo skrinku v umyvárňach, na prázdnej stanici si postav bedňu (Stanica → Skrýše). Občania majú sklad na svojej stanici zadarmo.</small></p>`}`}
        ${sk.ine?.length ? `<p class="slabe"><small>Veci máš uložené aj na: ${sk.ine.map(x => `${esc(x.stanica)} (${x.poloziek})`).join(', ')}.</small></p>` : ''}</div>`
        : ''}
      <div class="batoh-telo">
        <nav class="kategorie" aria-label="Kategórie">${SKUPINY.map(([id, n, ik]) => `<button class="kategoria ${kat === id ? 'aktivna' : ''}" data-kat="${id}" ${pocty[id] || id === 'vsetko' || kat === id ? '' : 'data-prazdna'}>${svg(ik)}<span>${n}</span><small>${pocty[id]}</small></button>`).join('')}</nav>
        <div class="batoh-stred" id="invMriezka">${mriezka(s)}</div>
        <aside class="batoh-detail" id="invDetail">${detail(s)}</aside>
      </div>
      ${kontajner === 'sklad' ? '' : '<p class="slabe batoh-pozn pc-len"><small>Tip: predmet môžeš myšou pretiahnuť na záložku Sklad / Batoh alebo do výbavy.</small></p>'}
    </section>
    <section class="karta vybava-karta" data-ciel="vybava">
      <h3>🧥 Výbava</h3>
      <div class="sloty">${Object.entries(SLOTY).map(([id, n]) => {
        const x = inv.vybava[id];
        return x ? riadok(x).replace('class="riadok-predmetu', `data-slot-nazov="${n}" class="riadok-predmetu slot`) : `<div class="riadok-predmetu slot prazdny"><span class="ikona">·</span><div><small>${n}</small><small class="slabe">prázdne</small></div></div>`;
      }).join('')}</div>
    </section>
    ${opasok(inv, p)}`;
  napoj(s, podlaId);
}

function napoj(s, podlaId) {
  const q = sel => obsah().querySelectorAll(sel);
  const prekresli = () => zobrazInventar(s);
  // Výber predmetu (priehradka, výbava, opasok) → detail.
  const vyber = el => { vybrany = vybrany === Number(el.dataset.vyber) ? null : Number(el.dataset.vyber); prekresli(); };
  q('[data-vyber]').forEach(el => { el.onclick = e => { if (e.target.closest('.riadok-predmetu button, select')) return; vyber(el); }; });
  q('[data-zavri]').forEach(b => { b.onclick = () => { vybrany = null; prekresli(); }; });
  q('[data-kat]').forEach(b => { b.onclick = () => { kat = b.dataset.kat; prekresli(); }; });
  q('[data-kontajner-prepni]').forEach(b => { b.onclick = () => { kontajner = b.dataset.kontajnerPrepni; prekresli(); }; });
  // Vyhľadávanie prekreslí len mriežku (aby sa nestratil kurzor v poli).
  const hl = document.getElementById('invHladaj');
  hl.oninput = () => { hladaj = hl.value.trim(); document.getElementById('invMriezka').innerHTML = mriezka(s); napojMriezku(s, podlaId); };
  document.getElementById('invTried').onchange = e => { triedenie = e.target.value; prekresli(); };
  document.getElementById('invFiltre').onclick = () => { dalsieFiltre = !dalsieFiltre; prekresli(); };
  q('[data-filter]').forEach(el => { el.onchange = () => { filter[el.dataset.filter] = el.value; prekresli(); }; });
  const zrus = document.getElementById('zrusFilter');
  if (zrus) zrus.onclick = () => { Object.keys(filter).forEach(k => { filter[k] = ''; }); hladaj = ''; kat = 'vsetko'; prekresli(); };
  // Akcie s predmetom (existujúce API).
  q('[data-nasad]').forEach(b => { b.onclick = () => akcia('/inventar/nasad', { predmet: Number(b.dataset.nasad) }, 'Nasadené.'); });
  q('[data-zloz]').forEach(b => { b.onclick = () => akcia('/inventar/zloz', { slot: b.dataset.zloz }, 'Zložené do batohu.'); });
  q('[data-pouzi]').forEach(b => { b.onclick = () => akcia('/inventar/pouzi', { predmet: Number(b.dataset.pouzi) }, r => r.sprava); });
  q('[data-presun]').forEach(b => { b.onclick = () => akcia('/inventar/presun', { predmet: Number(b.dataset.presun), kam: b.dataset.kam, ...(b.dataset.n ? { mnozstvo: Number(b.dataset.n) } : {}) }, b.dataset.kam === 'sklad' ? 'Presunuté do skladu.' : 'Presunuté do batohu.'); });
  q('[data-plan]').forEach(b => { b.onclick = () => akcia('/vyroba/plan', { predmet: Number(b.dataset.plan) }, r => r.sprava); });
  // Rozobratie je nevratné: prvé ťuknutie sa len opýta, druhé rozoberie.
  q('[data-rozober]').forEach(b => { b.onclick = () => {
    if (!b.dataset.potvrd) { b.dataset.potvrd = '1'; b.textContent = '♻ Naozaj rozobrať? Ťukni znova'; b.classList.add('nebezpecne'); return; }
    vybrany = null; akcia('/vyroba/rozober', { predmet: Number(b.dataset.rozober) }, r => r.sprava);
  }; });
  q('[data-opravsam]').forEach(b => { b.onclick = () => akcia('/vyroba/oprav', { predmet: Number(b.dataset.opravsam) }, r => r.sprava); });
  // Drag & drop (PC): pustenie na záložku Batoh/Sklad = presun, do Výbavy = nasadiť.
  q('[data-ciel]').forEach(ciel => {
    ciel.ondragover = e => { if (tahany === null) return; const x = podlaId[tahany], kam = ciel.dataset.ciel;
      if (kam === 'vybava' ? x?.slot : x && x.miesto !== kam && (kam !== 'sklad' || mozeSklad)) { e.preventDefault(); ciel.classList.add('ciel-pustenia'); } };
    ciel.ondragleave = () => ciel.classList.remove('ciel-pustenia');
    ciel.ondrop = e => { e.preventDefault(); ciel.classList.remove('ciel-pustenia'); const id = tahany; tahany = null; const kam = ciel.dataset.ciel;
      if (kam === 'vybava') akcia('/inventar/nasad', { predmet: id }, 'Nasadené.');
      else akcia('/inventar/presun', { predmet: id, kam }, kam === 'sklad' ? 'Presunuté do skladu.' : 'Presunuté do batohu.'); };
  });
  napojMriezku(s, podlaId);
}
function napojMriezku(s, podlaId) {
  doplnPrazdne();
  obsah().querySelectorAll('#invMriezka [data-vyber]').forEach(el => {
    const x = podlaId[el.dataset.vyber];
    el.onclick = () => { vybrany = vybrany === x.id ? null : x.id; zobrazInventar(s); };
    el.onpointerenter = e => { if (e.pointerType === 'mouse') ukazTip(el, x, e); };
    el.onpointermove = posunTip;
    el.onpointerleave = skryTip;
    el.ondragstart = e => { tahany = x.id; skryTip(); el.classList.add('tahany'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(x.id)); };
    el.ondragend = () => { tahany = null; el.classList.remove('tahany'); obsah().querySelectorAll('.ciel-pustenia').forEach(c => c.classList.remove('ciel-pustenia')); };
  });
}
