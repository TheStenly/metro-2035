// Inventár (looting §12): výbava (sloty), batoh (váha a objem), sklad na stanici.
// Filtre: kategória, pôvod, rarita, stav. Ťuknutím na vec sa otvorí karta s príbehom, hodnotami a akciami.
import { obsah, esc, pruh, ikonaPredmetu, obr, obrUrl, obrUrlZ, banner, farbaKategorie, nazovKategorie } from '../ui.js';
import { akcia } from '../main.js';

const SLOTY = { hlavna: 'Strelná zbraň', chladna: 'Chladná zbraň', hlava: 'Hlava', maska: 'Maska', telo: 'Telo', brnenie: 'Brnenie', ruky: 'Ruky', nohy: 'Nohy', batoh: 'Batoh', nastroj: 'Nástroj', opasok: 'Opasok', detektor: 'Detektor' };
const KATEGORIE = { zbrane: 'Zbrane', municia: 'Munícia', brnenie: 'Brnenie', oblecenie: 'Oblečenie', ochrana: 'Ochrana', batohy: 'Batohy', naradie: 'Náradie', jedlo: 'Jedlo', lieky: 'Lieky', suroviny: 'Suroviny', dokumenty: 'Dokumenty', artefakty: 'Artefakty' };
const ODOLNOSTI = { strelne: '🔫 strely', zblizka: '🗡️ zblízka', vybuch: '💥 tlak', ohen: '🔥 oheň', elektrina: '⚡ elektrina', chemia: '🧪 kyselina', radiacia: '☢ radiácia', psi: '👁️ psi' };
const MAX_SLOTOV = 5;
// Farebné štítky efektov artefaktu (zelené plusy, červené mínusy, zlatá schopnosť).
const efekty = x => (x.artefakt ? `<div class="efekty-artefaktu">${x.artefakt.efekty.map(e => `<span class="efekt ${e.schopnost ? 'schopnost' : e.dobre ? 'dobre' : 'zle'}">${esc(e.text)}</span>`).join('')}</div>` : '');
const POVOD = { predvojnovy: 'Predvojnové', povojnovy: 'Povojnové' };
let vybrany = null;
const filter = { kategoria: '', povod: '', rarita: '', stav: '' };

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
  if (x.miesto === 'batoh') tl.push(`<button class="maly vedlajsie" data-presun="${x.id}" data-kam="sklad">Do skladu</button>`);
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

function riadok(x) {
  const otvoreny = vybrany === x.id;
  return `<div class="riadok-predmetu ${otvoreny ? 'otvoreny' : ''}" data-vyber="${x.id}" style="--q:${x.rarita.farba}">
    ${ikonaPredmetu(x)}
    <div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` <span class="pocet">×${x.mnozstvo}</span>` : ''}<small>${kratko(x)}</small>
      ${otvoreny ? karta(x) : ''}</div></div>`;
}

// Dlaždica predmetu v mriežke batohu a skladu: ikona, názov, počet, váha, hodnota a stav.
// Farba vľavo hore = kategória, spodná linka = rarita. Ťuknutím sa dlaždica roztiahne na celý riadok s kartou.
const kg = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
function dlazdica(x) {
  const otvoreny = vybrany === x.id;
  const stav = x.zivotnost !== null && x.maxZivotnost ? Math.round((x.zivotnost / x.maxZivotnost) * 100) : null;
  return `<div class="dlazdica ${otvoreny ? 'otvoreny' : ''}" data-vyber="${x.id}" style="--q:${x.rarita.farba};--k:${farbaKategorie(x)}" tabindex="0">
    <div class="dl-telo">
      <div class="dl-ikona">${ikonaPredmetu(x)}${x.mnozstvo > 1 ? `<span class="dl-pocet">×${x.mnozstvo}</span>` : ''}</div>
      <div class="dl-text">
        <small class="dl-kat">${esc(nazovKategorie(x))}</small>
        <b class="dl-nazov">${esc(x.nazov)}</b>
        <div class="dl-udaje"><span title="Váha${x.mnozstvo > 1 ? ' (spolu)' : ''}">⚖ ${kg(x.vaha * (x.mnozstvo || 1))}</span><span title="Obchodná hodnota za kus">💰 ${x.hodnoty?.obchodna ?? '–'}</span></div>
        ${stav !== null ? `<div class="dl-stav" title="Stav ${x.zivotnost}/${x.maxZivotnost}${x.stav ? ` – ${esc(x.stav.nazov)}` : ''}"><span style="width:${stav}%;background:${farbaStavu(x.stav?.id)}"></span></div>` : x.stav ? `<small class="dl-stav-text" style="color:${farbaStavu(x.stav.id)}">${esc(x.stav.nazov)}</small>` : ''}
      </div>
    </div>
    ${otvoreny ? `<div class="dl-detail"><small>${kratko(x)}</small>${karta(x)}</div>` : ''}
  </div>`;
}
// Legenda farieb kategórií (len tie, ktoré naozaj máš).
function legenda(zoznam) {
  const k = new Map();
  for (const x of zoznam) k.set(nazovKategorie(x), farbaKategorie(x));
  return k.size > 1 ? `<div class="legenda">${[...k].map(([n, f]) => `<span style="--k:${f}">${esc(n)}</span>`).join('')}</div>` : '';
}

const prejdeFiltrom = x => (!filter.kategoria || x.kategoria === filter.kategoria) && (!filter.povod || x.povod === filter.povod)
  && (!filter.rarita || x.rarita.id === filter.rarita) && (!filter.stav || x.stav?.id === filter.stav);

function filtre(inv) {
  const vsetko = [...inv.batoh, ...inv.sklad];
  const select = (id, nazov, moznosti) => `<label class="filter"><small>${nazov}</small><select data-filter="${id}">
    <option value="">Všetko</option>${moznosti.map(([v, n]) => `<option value="${esc(v)}" ${filter[id] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  const kat = inv.filtre.kategorie.filter(k => vsetko.some(x => x.kategoria === k)).map(k => [k, `${KATEGORIE[k] || k} (${vsetko.filter(x => x.kategoria === k).length})`]);
  return `<div class="filtre">
    ${select('kategoria', 'Kategória', kat)}
    ${select('povod', 'Pôvod', Object.entries(POVOD))}
    ${select('rarita', 'Rarita', inv.filtre.rarity.map(r => [r.id, r.nazov]))}
    ${select('stav', 'Stav', inv.filtre.stavy.map(r => [r.id, r.nazov]))}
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

export function zobrazInventar(s) {
  const inv = s.inventar, p = s.postava;
  const aktivny = Object.values(filter).some(Boolean);
  const skupiny = zoznam => {
    const z = zoznam.filter(prejdeFiltrom);
    if (!z.length) return `<p class="slabe">${zoznam.length ? 'Nič nevyhovuje filtru.' : 'Prázdne.'}</p>`;
    return `<div class="mriezka-predmetov">${z.slice().sort((a, b) => a.kategoria.localeCompare(b.kategoria) || a.nazov.localeCompare(b.nazov)).map(dlazdica).join('')}</div>`;
  };
  obsah().innerHTML = `
    <section class="karta">
      <h3>🧥 Výbava</h3>
      <div class="sloty">${Object.entries(SLOTY).map(([id, n]) => {
        const x = inv.vybava[id];
        return x ? riadok(x).replace('class="riadok-predmetu', `data-slot-nazov="${n}" class="riadok-predmetu slot`) : `<div class="riadok-predmetu slot prazdny"><span class="ikona">·</span><div><small>${n}</small><small class="slabe">prázdne</small></div></div>`;
      }).join('')}</div>
    </section>
    ${opasok(inv, p)}
    <section class="karta">
      <h3>🎒 Batoh</h3>
      <div class="stat-riadok"><span>Váha</span>${pruh(inv.nesene, p.nosnost, inv.nesene > p.nosnost ? 'pretazeny' : 'vaha')}</div>
      <div class="stat-riadok"><span>Objem</span>${pruh(inv.objem, inv.kapacita, inv.objem > inv.kapacita ? 'pretazeny' : 'vaha')}</div>
      ${inv.nesene > p.nosnost ? '<p class="varovanie">Si preťažený. Na prieskum nepôjdeš, kým niečo neodložíš do skladu.</p>' : ''}
      ${filtre(inv)}${aktivny ? '<button class="maly vedlajsie" id="zrusFilter">Zrušiť filtre</button>' : ''}
      ${legenda([...inv.batoh, ...inv.sklad])}
      ${skupiny(inv.batoh)}
    </section>
    <section class="karta">
      <h3>📦 Sklad na stanici</h3><p class="slabe"><small>Bez limitu. Na prieskum sa z neho nič neberie. Sem idú aj výrobky z dielne.</small></p>
      ${skupiny(inv.sklad)}
    </section>`;
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-vyber]').forEach(el => { el.onclick = e => { if (e.target.closest('button, select')) return; vybrany = vybrany === Number(el.dataset.vyber) ? null : Number(el.dataset.vyber); zobrazInventar(s); }; });
  q('.dlazdica[data-vyber]').forEach(el => { el.onkeydown = e => { if (e.key === 'Enter' && e.target === el) el.click(); }; });
  q('[data-filter]').forEach(el => { el.onchange = () => { filter[el.dataset.filter] = el.value; zobrazInventar(s); }; });
  const zrus = document.getElementById('zrusFilter');
  if (zrus) zrus.onclick = () => { Object.keys(filter).forEach(k => { filter[k] = ''; }); zobrazInventar(s); };
  q('[data-nasad]').forEach(b => { b.onclick = () => akcia('/inventar/nasad', { predmet: Number(b.dataset.nasad) }, 'Nasadené.'); });
  q('[data-zloz]').forEach(b => { b.onclick = () => akcia('/inventar/zloz', { slot: b.dataset.zloz }, 'Zložené do batohu.'); });
  q('[data-pouzi]').forEach(b => { b.onclick = () => akcia('/inventar/pouzi', { predmet: Number(b.dataset.pouzi) }, r => r.sprava); });
  q('[data-presun]').forEach(b => { b.onclick = () => akcia('/inventar/presun', { predmet: Number(b.dataset.presun), kam: b.dataset.kam }, 'Presunuté.'); });
  q('[data-plan]').forEach(b => { b.onclick = () => akcia('/vyroba/plan', { predmet: Number(b.dataset.plan) }, r => r.sprava); });
  // Rozobratie je nevratné: prvé ťuknutie sa len opýta, druhé rozoberie.
  q('[data-rozober]').forEach(b => { b.onclick = () => {
    if (!b.dataset.potvrd) { b.dataset.potvrd = '1'; b.textContent = '♻ Naozaj rozobrať?'; b.classList.add('nebezpecne'); return; }
    vybrany = null; akcia('/vyroba/rozober', { predmet: Number(b.dataset.rozober) }, r => r.sprava);
  }; });
  q('[data-opravsam]').forEach(b => { b.onclick = () => akcia('/vyroba/oprav', { predmet: Number(b.dataset.opravsam) }, r => r.sprava); });
}
