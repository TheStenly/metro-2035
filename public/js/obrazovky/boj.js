// Ťahový boj: nepriatelia v pásmach (blízko/stredne/ďaleko) zobrazených na mriežke tunela, akčné body, krytie, schopnosti, automatický boj.
import { obsah, esc, pruh, ikonaPredmetu, obr, obrUrl, obrUrlZ, banner } from '../ui.js';
import { akcia, prepni } from '../main.js';

const PASMA = ['Blízko', 'Stredne', 'Ďaleko'];
let ciel = null;

// Bojisko ako mriežka tunela (7 × 6): hore ďaleko, potom stredne, blízko, dole ty medzi vrecami s pieskom.
// Pravidlá sú stále pásma (blízko / stredne / ďaleko) – mriežka ich len ukazuje a dá sa ňou ovládať:
// ťuknutie na nepriateľa = cieľ, na prázdne políčko pred sebou = priblížiť sa, na pás za sebou = ustúpiť, na vrecia = kryt.
const RIADKY = { 2: [0, 1], 1: [2, 3], 0: [4] }, STLPCE = [3, 2, 4, 1, 5, 0, 6];
function bojiskoMriezka(b, zivi, ab) {
  const obsadene = {};
  for (const pasmo of [2, 1, 0]) {
    const tu = b.nepriatelia.filter(n => n.pasmo === pasmo), rows = RIADKY[pasmo];
    tu.forEach((n, i) => { const r = rows[i % rows.length], c = STLPCE[Math.floor(i / rows.length) % STLPCE.length]; obsadene[`${c},${r}`] = n; });
  }
  const mozePriblizit = zivi.some(n => n.pasmo > 0) && ab(1), mozeUstupit = zivi.some(n => n.pasmo < 2) && ab(1);
  const bunky = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    const n = obsadene[`${c},${r}`], pas = r <= 1 ? 2 : r <= 3 ? 1 : r === 4 ? 0 : null;
    if (n) {
      bunky.push(`<button class="bm nepr ${n.hp <= 0 ? 'mrtvy' : ''} ${n.uid === ciel ? 'ciel' : ''} ${n.typ === 'strelec' ? 'strelec' : ''}" data-ciel="${n.uid}" ${n.hp <= 0 ? 'disabled' : ''} title="${esc(n.nazov)} – obrana ${n.obrana}${n.potlaceny ? ', potlačený' : ''}">
        <span class="ikona">${obr('nepriatelia', n.id, esc(n.ikona), 'obr-ikona')}</span><small>${esc(n.nazov)}</small>${pruh(Math.max(0, n.hp), n.max, 'hp maly')}</button>`);
    } else if (r === 5) {
      const vrece = c === 2 || c === 4, ja = c === 3;
      bunky.push(ja ? `<span class="bm hrac-pole"><i class="mb-ja"></i>${b.obrana ? '<b>✋</b>' : ''}</span>`
        : vrece ? `<button class="bm vrece kryt-${b.kryt}" data-akcia="kryt" ${b.kryt < 2 && ab(1) ? '' : 'disabled'} title="Do krytu (1 AB)">${b.kryt ? '🛡' : '▤'}</button>`
        : '<span class="bm podlaha"></span>');
    } else {
      bunky.push(`<button class="bm prazdne pas-${pas}" data-akcia="priblizit" ${mozePriblizit ? '' : 'disabled'} title="Priblížiť sa (1 AB)"></button>`);
    }
  }
  return `<div class="bojisko-mriezka">
    <div class="bm-pasma"><span>Ďaleko</span><span>Stredne</span><span>Blízko</span><span>Ty</span></div>
    <div class="bm-plocha">${bunky.join('')}</div>
    <button class="bm-ustup" data-akcia="ustupit" ${mozeUstupit ? '' : 'disabled'}>⬇ Ustúpiť dozadu (1 AB)</button>
  </div>`;
}

export function zobrazBoj(s) {
  const b = s.boj;
  const zivi = b.nepriatelia.filter(n => n.hp > 0);
  if (!zivi.some(n => n.uid === ciel)) ciel = zivi[0]?.uid ?? null;
  const c = zivi.find(n => n.uid === ciel);
  const mod = b.strelna && c ? b.strelna.mody[c.pasmo] : null;
  const ab = n => b.ab >= n;
  const strelba = b.strelna && c && mod !== null;
  const tl = (typ, text, podmienka, cena, extra = '') => `<button class="akcia" data-akcia="${typ}" ${extra} ${podmienka && ab(cena) ? '' : 'disabled'}><span>${text}</span><small>${cena} AB</small></button>`;
  obsah().innerHTML = `
    <section class="karta boj" ${obrUrl('ui', 'boj') ? `style="--obr-boj:url('${obrUrl('ui', 'boj')}')"` : ''}>
      <div class="boj-hore"><h2>⚔ Boj – kolo ${b.kolo}</h2><span class="ab">${'●'.repeat(b.ab)}${'○'.repeat(Math.max(0, b.maxAb - b.ab))}</span></div>
      ${b.tma ? '<small class="slabe">🌑 Tma: streľba na ďaleko bez baterky má postih.</small>' : ''}
      ${bojiskoMriezka(b, zivi, ab)}
      <div class="ja-panel boj-ja">
          ${pruh(b.zivoty, b.maxZivoty, 'hp')}
          <small>Obrana ${b.obranaHraca}${b.kryt ? ` · kryt ${b.kryt === 2 ? 'plný (+5)' : 'čiastočný (+2)'}` : ''}${b.obrana ? ' · obranný postoj (+3)' : ''}${b.pasca ? ' · 🪤 pasca' : ''}${b.krvacanie ? ' · 🩸 krvácaš' : ''}</small>
          <small>${b.strelna ? `🔫 ${esc(b.strelna.nazov)}: ${b.strelna.zasobnik}/${b.strelna.max} (v batohu ${b.strelna.vBatohu})` : '🔫 bez strelnej zbrane'} · 🔪 ${esc(b.chladna || 'päste')}</small>
      </div>
      ${c ? `<p class="ciel-info">🎯 Cieľ: <b>${esc(c.nazov)}</b> (${PASMA[c.pasmo].toLowerCase()})${b.strelna ? ` · ${mod === null ? 'zbraň sem nedostrelí' : `streľba ${mod >= 0 ? '+' : ''}${mod}`}` : ''}</p>` : ''}
      <div class="akcie">
        ${tl('strela', '🔫 Výstrel', strelba && b.strelna.zasobnik > 0, 1)}
        ${tl('mierena', '🎯 Mierený výstrel (+3)', strelba && b.strelna.zasobnik > 0, 2)}
        ${tl('zblizka', '🔪 Útok zblízka', c && c.pasmo === 0, 1)}
        ${tl('prebit', '🔄 Prebiť', b.strelna && b.strelna.zasobnik < b.strelna.max && b.strelna.vBatohu > 0, 1)}
        ${tl('priblizit', '⬆ Priblížiť sa', zivi.some(n => n.pasmo > 0), 1)}
        ${tl('ustupit', '⬇ Ustúpiť', zivi.some(n => n.pasmo < 2), 1)}
        ${tl('kryt', '🛡 Do krytu', b.kryt < 2, 1)}
        ${tl('obrana', '✋ Obrana (+3)', !b.obrana, 1)}
        ${b.schopnosti.map(x => tl('schopnost', `✦ ${esc(x.nazov)}${x.cooldown ? ` (${x.cooldown})` : ''}`, !x.cooldown && (['pasca', 'liecenie', 'stit', 'odhod', 'neviditelnost', 'cas', 'pritiahni', 'faza', 'hora', 'vyboj'].includes(x.typ) || (x.typ === 'potlacenie' || x.typ === 'presna') && strelba && b.strelna.zasobnik > 0), x.ab, `data-schopnost="${x.id}"`)).join('')}
        ${b.lieky.map(l => tl('liek', `${esc(l.ikona)} ${esc(l.nazov)} ×${l.mnozstvo}`, true, 1, `data-predmet="${l.id}"`)).join('')}
        ${tl('utek', '🏃 Útek', true, 2)}
      </div>
      ${b.stit || b.neviditelny ? `<p class="slabe"><small>${b.stit ? `🛡️ Štít: ${b.stit}` : ''}${b.neviditelny ? ' 🌫️ Si neviditeľný' : ''}</small></p>` : ''}
      ${(b.pasivne || []).length ? `<p class="slabe"><small>Artefakty: ${b.pasivne.map(x => `<span title="${esc(x.popis)}">✦ ${esc(x.nazov)}</span>`).join(' · ')}</small></p>` : ''}
      <div class="akcie-dole"><button class="vedlajsie" data-akcia="koniec">⏭ Ukončiť ťah</button><button class="vedlajsie" data-akcia="auto">⚙ Automatický boj</button></div>
      <div class="log">${b.log.slice().reverse().map(t => `<p>${esc(t)}</p>`).join('')}</div>
    </section>`;
  obsah().querySelectorAll('[data-ciel]').forEach(el => { el.onclick = () => { ciel = Number(el.dataset.ciel); zobrazBoj(s); }; });
  obsah().querySelectorAll('[data-akcia]').forEach(el => {
    el.onclick = async () => {
      obsah().querySelectorAll('button').forEach(x => { x.disabled = true; });
      const r = await akcia('/boj', { typ: el.dataset.akcia, ciel, schopnost: el.dataset.schopnost, predmet: el.dataset.predmet });
      if (r?.koniec) prepni(r.koniec.zdroj === 'cesta' ? 'stanica' : 'prieskum');
    };
  });
}
