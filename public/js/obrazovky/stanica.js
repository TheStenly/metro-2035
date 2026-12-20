// Stanica: popis, rada "Čo teraz?", obchodník (kúpa, predaj, opravy) a ošetrovňa.
import { obsah, esc } from '../ui.js';
import { akcia, prepni } from '../main.js';

let zalozka = 'kupit';

// Jednoduchá rada pre nováčika (čo má zmysel urobiť ďalej).
function rada(s) {
  const p = s.postava, pr = s.prieskum;
  if (pr.udalost) return ['Na prieskume ťa čaká rozhodnutie.', 'prieskum', 'Na prieskum'];
  if (pr.aktivna?.stav === 'prebieha') return ['Práve si na prieskume. Keď sa vrátiš, vyhodnotíš korisť.', 'prieskum', 'Pozrieť'];
  if (p.zivoty < p.maxZivoty * 0.5) return ['Si zranený. Odpočiň si (životy sa na stanici dopĺňajú) alebo zájdi na ošetrovňu.', null];
  if (p.bodySchopnosti > 0 || p.bodyAtributov > 0) return ['Máš body na rozdanie. Zlepši sa v záložke Postava.', 'postava', 'Postava'];
  if (!s.inventar.vybava.hlavna) return ['Nožom ďaleko nedôjdeš. Keď našetríš, kúp si strelnú zbraň a náboje.', null];
  if (s.inventar.batoh.some(x => x.kategoria === 'suroviny')) return ['Suroviny z prieskumu predaj obchodníkovi (záložka Predať).', null];
  return ['Vyraz na prieskum okolia stanice. Nájdeš suroviny, ktoré sa dajú predať.', 'prieskum', 'Na prieskum'];
}

export function zobrazStanicu(s) {
  const st = s.stanica, o = s.obchod, inv = s.inventar;
  const vsetky = [...inv.batoh, ...inv.sklad, ...Object.values(inv.vybava)];
  const podlaId = Object.fromEntries(vsetky.map(x => [x.id, x]));
  const [radaText, radaCiel, radaTlacidlo] = rada(s);
  let tovar = '';
  if (zalozka === 'kupit') {
    tovar = o.ponuka.map(d => `<div class="riadok-predmetu">
      <span class="ikona">${esc(d.ikona)}</span><div><b>${esc(d.nazov)}</b><small>${esc(d.popis)}${d.poskodenie ? ` · poškodenie ${d.poskodenie[0]}–${d.poskodenie[1]}` : ''}${d.obrana ? ` · obrana +${d.obrana}` : ''} · ${d.vaha} kg</small></div>
      <button class="maly" data-kup="${d.id}" ${s.postava.naboje >= d.cena ? '' : 'disabled'}>💰 ${d.cena}</button></div>`).join('');
  } else if (zalozka === 'predat') {
    tovar = o.vykup.length ? o.vykup.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu">
      <span class="ikona">${esc(x.ikona)}</span><div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}<small>${x.miesto === 'sklad' ? 'v sklade' : 'v batohu'}${x.kvalita ? ` · <span style="color:${x.kvalita.farba}">${esc(x.kvalita.nazov)}</span>` : ''}${x.zivotnost !== null ? ` · stav ${x.zivotnost}/${x.maxZivotnost}` : ''}</small></div>
      <div class="tlacidla"><button class="maly" data-predaj="${v.id}" data-n="1">💰 ${v.cena}</button>${x.mnozstvo > 1 ? `<button class="maly vedlajsie" data-predaj="${v.id}" data-n="${x.mnozstvo}">Všetko ${v.cena * x.mnozstvo}</button>` : ''}</div></div>`; }).join('')
      : '<p class="slabe">Nemáš nič, čo by obchodník kúpil. Nasadené veci najprv zlož.</p>';
  } else {
    tovar = o.opravy.length ? o.opravy.map(v => { const x = podlaId[v.id]; return `<div class="riadok-predmetu">
      <span class="ikona">${esc(x.ikona)}</span><div><b>${esc(x.nazov)}</b><small>stav ${x.zivotnost}/${x.maxZivotnost}${x.miesto === 'vybava' ? ' · nasadené' : ''}</small></div>
      <button class="maly" data-oprav="${v.id}" ${s.postava.naboje >= v.cena ? '' : 'disabled'}>🔧 ${v.cena}</button></div>`; }).join('')
      : '<p class="slabe">Všetko je v poriadku, nič netreba opravovať.</p>';
  }
  obsah().innerHTML = `
    <section class="karta stanica-hlavicka">
      <div class="stanica-nazov"><h2>${esc(st.nazov)}</h2><span class="linka">Linka ${esc(st.linka)}</span></div>
      <p>${esc(st.popis)}</p>
      <small class="slabe">Vládne: <span class="farba" style="background:${esc(st.frakcia?.farba)}"></span> ${esc(st.frakcia?.nazov || '—')}</small>
    </section>
    <section class="karta rada"><b>🧭 Čo teraz?</b><p>${esc(radaText)}</p>${radaCiel ? `<button class="maly" data-ides="${radaCiel}">${esc(radaTlacidlo)}</button>` : ''}</section>
    <section class="karta">
      <h3>🛒 ${esc(o.obchodnik.meno)}</h3><p class="slabe"><small>${esc(o.obchodnik.popis)}</small></p>
      <div class="prepinac">${[['kupit', 'Kúpiť'], ['predat', 'Predať'], ['opravit', 'Opraviť']].map(([id, n]) => `<button data-zal="${id}" class="${zalozka === id ? 'aktivna' : ''}">${n}</button>`).join('')}</div>
      <div class="zoznam">${tovar}</div>
      <p class="slabe"><small>Kúpené veci idú do batohu, a ak sa nezmestia, do skladu na stanici.</small></p>
    </section>
    <section class="karta">
      <h3>🩺 Ošetrovňa – ${esc(o.lekar.meno)}</h3>
      <p class="slabe"><small>Na stanici sa životy dopĺňajú samé (pomaly). Lekár ťa dá dokopy hneď${s.postava.zraneny ? ' a vylieči aj ťažké zranenie' : ''}.</small></p>
      <button ${o.lekar.cena > 0 && s.postava.naboje >= o.lekar.cena ? '' : 'disabled'} id="osetrit">${o.lekar.cena > 0 ? `Ošetriť za 💰 ${o.lekar.cena}` : 'Si zdravý'}</button>
    </section>`;
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-zal]').forEach(b => { b.onclick = () => { zalozka = b.dataset.zal; zobrazStanicu(s); }; });
  q('[data-ides]').forEach(b => { b.onclick = () => prepni(b.dataset.ides); });
  q('[data-kup]').forEach(b => { b.onclick = () => akcia('/obchod/kup', { predmet: b.dataset.kup }, r => `Kúpené za ${r.cena} 💰${r.doSkladu ? ' (do skladu)' : ''}`); });
  q('[data-predaj]').forEach(b => { b.onclick = () => akcia('/obchod/predaj', { predmet: Number(b.dataset.predaj), mnozstvo: Number(b.dataset.n) }, r => `Predané za ${r.cena} 💰`); });
  q('[data-oprav]').forEach(b => { b.onclick = () => akcia('/obchod/oprav', { predmet: Number(b.dataset.oprav) }, r => `Opravené za ${r.cena} 💰`); });
  document.getElementById('osetrit').onclick = () => akcia('/osetrovna', {}, r => `Ošetrený za ${r.cena} 💰`);
}
