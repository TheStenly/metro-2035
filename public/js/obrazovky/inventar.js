// Inventár: nasadená výbava (sloty), batoh (váha/nosnosť), sklad na stanici. Ťuknutím na vec sa otvoria akcie.
import { obsah, esc, pruh } from '../ui.js';
import { akcia } from '../main.js';

const SLOTY = { hlavna: 'Strelná zbraň', chladna: 'Chladná zbraň', hlava: 'Hlava', maska: 'Maska', telo: 'Telo', brnenie: 'Brnenie', ruky: 'Ruky', nohy: 'Nohy', batoh: 'Batoh', nastroj: 'Nástroj' };
let vybrany = null;

const detail = x => [
  x.kvalita ? `<span style="color:${x.kvalita.farba}">${esc(x.kvalita.nazov)}</span>` : '',
  x.zbran ? `poškodenie ${x.zbran.poskodenie[0]}–${x.zbran.poskodenie[1]}${x.zbran.zasobnik ? ` · zásobník ${x.zbran.zasobnik} · ${esc(x.zbran.strelivo)}` : ''}` : '',
  x.obrana ? `obrana +${x.obrana}` : '', x.nosnost ? `+${x.nosnost} kg` : '',
  x.zivotnost !== null ? `stav ${x.zivotnost}/${x.maxZivotnost}${x.zivotnost <= 0 ? ' ⚠ zničené' : ''}` : '',
  `${x.vaha} kg`,
].filter(Boolean).join(' · ');

function riadok(x) {
  const otvoreny = vybrany === x.id;
  const tlacidla = [];
  if (x.slot && x.miesto !== 'vybava') tlacidla.push(`<button class="maly" data-nasad="${x.id}">Nasadiť</button>`);
  if (x.miesto === 'vybava') tlacidla.push(`<button class="maly vedlajsie" data-zloz="${x.vybavaSlot}">Zložiť</button>`);
  if (x.pouzitie?.zivoty && x.miesto !== 'vybava') tlacidla.push(`<button class="maly" data-pouzi="${x.id}">Použiť (+${x.pouzitie.zivoty} ❤)</button>`);
  if (x.miesto === 'batoh') tlacidla.push(`<button class="maly vedlajsie" data-presun="${x.id}" data-kam="sklad">Do skladu</button>`);
  if (x.miesto === 'sklad') tlacidla.push(`<button class="maly vedlajsie" data-presun="${x.id}" data-kam="batoh">Do batohu</button>`);
  return `<div class="riadok-predmetu ${otvoreny ? 'otvoreny' : ''}" data-vyber="${x.id}" ${x.kvalita ? `style="--q:${x.kvalita.farba}"` : ''}>
    <span class="ikona">${esc(x.ikona)}</span>
    <div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` <span class="pocet">×${x.mnozstvo}</span>` : ''}<small>${detail(x)}</small>
      ${otvoreny ? `<small class="popis">${esc(x.popis)}</small><div class="tlacidla">${tlacidla.join('')}</div>` : ''}</div></div>`;
}

export function zobrazInventar(s) {
  const inv = s.inventar, p = s.postava;
  const skupiny = zoznam => {
    if (!zoznam.length) return '<p class="slabe">Prázdne.</p>';
    return zoznam.slice().sort((a, b) => a.kategoria.localeCompare(b.kategoria) || a.nazov.localeCompare(b.nazov)).map(riadok).join('');
  };
  obsah().innerHTML = `
    <section class="karta">
      <h3>Výbava</h3>
      <div class="sloty">${Object.entries(SLOTY).map(([id, n]) => {
        const x = inv.vybava[id];
        return x ? riadok(x).replace('class="riadok-predmetu', `data-slot-nazov="${n}" class="riadok-predmetu slot`) : `<div class="riadok-predmetu slot prazdny"><span class="ikona">·</span><div><small>${n}</small><small class="slabe">prázdne</small></div></div>`;
      }).join('')}</div>
    </section>
    <section class="karta">
      <h3>Batoh</h3>
      <div class="stat-riadok"><span>Váha</span>${pruh(inv.nesene, p.nosnost, inv.nesene > p.nosnost ? 'pretazeny' : 'vaha')}</div>
      ${inv.nesene > p.nosnost ? '<p class="varovanie">Si preťažený. Na prieskum nepôjdeš, kým niečo neodložíš do skladu.</p>' : ''}
      <div class="zoznam">${skupiny(inv.batoh)}</div>
    </section>
    <section class="karta">
      <h3>Sklad na stanici</h3><p class="slabe"><small>Bez limitu. Na prieskum sa z neho nič neberie.</small></p>
      <div class="zoznam">${skupiny(inv.sklad)}</div>
    </section>`;
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-vyber]').forEach(el => { el.onclick = e => { if (e.target.closest('button')) return; vybrany = vybrany === Number(el.dataset.vyber) ? null : Number(el.dataset.vyber); zobrazInventar(s); }; });
  q('[data-nasad]').forEach(b => { b.onclick = () => akcia('/inventar/nasad', { predmet: Number(b.dataset.nasad) }, 'Nasadené.'); });
  q('[data-zloz]').forEach(b => { b.onclick = () => akcia('/inventar/zloz', { slot: b.dataset.zloz }, 'Zložené do batohu.'); });
  q('[data-pouzi]').forEach(b => { b.onclick = () => akcia('/inventar/pouzi', { predmet: Number(b.dataset.pouzi) }, r => r.sprava); });
  q('[data-presun]').forEach(b => { b.onclick = () => akcia('/inventar/presun', { predmet: Number(b.dataset.presun), kam: b.dataset.kam }, 'Presunuté.'); });
}
