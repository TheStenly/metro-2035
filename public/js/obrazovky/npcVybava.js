// Výbava a veci NPC (unikátni spoločníci aj najatí rekruti). Rovnaké predmety ako hráčove.
// Hráč môže svojim ľuďom dať vec zo svojho batohu alebo skladu, nasadiť ju, zložiť alebo vziať späť.
import { esc } from '../ui.js';
import { akcia } from '../main.js';

const SLOT = { hlava: 'Hlava', maska: 'Maska', telo: 'Telo', brnenie: 'Brnenie', ruky: 'Ruky', nohy: 'Nohy', batoh: 'Batoh', hlavna: 'Zbraň', chladna: 'Chladná zbraň', nastroj: 'Nástroj' };
const nazovKusu = x => `${esc(x.ikona)} ${esc(x.nazov)}${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}${x.stav ? ` <small class="slabe">(${esc(x.stav.nazov)})</small>` : ''}${x.zivotnost !== null && x.maxZivotnost ? ` <small class="slabe">${x.zivotnost}/${x.maxZivotnost}</small>` : ''}`;

// v = prehľad výbavy zo servera, spravujem = je to môj človek, inventar = hráčov inventár (stav.inventar)
export function vybavaHtml(v, spravujem, inventar) {
  if (!v) return '';
  const vyb = Object.entries(v.vybava);
  const moje = spravujem && inventar ? [...inventar.batoh, ...inventar.sklad] : [];
  return `<div class="npc-vybava" data-kto="${esc(v.kto)}">
    <p><small class="slabe">Nosí ${v.nesene} / ${v.nosnost} kg</small></p>
    ${vyb.length ? vyb.map(([slot, x]) => `<div class="riadok-predmetu"><span class="slabe mini-slot">${SLOT[slot] || slot}</span><div>${nazovKusu(x)}</div>${spravujem ? `<button class="mini" data-npc-zloz="${slot}">zložiť</button>` : ''}</div>`).join('') : '<p class="slabe"><small>Nič nemá nasadené.</small></p>'}
    ${v.veci ? `<h4>Veci</h4>${v.veci.length ? v.veci.map(x => `<div class="riadok-predmetu"><div>${nazovKusu(x)}${x.osobny ? ' <small class="zlate">osobná vec</small>' : ''}${x.odHraca ? ' <small class="slabe">(od teba)</small>' : ''}${x.osobny && x.pribeh ? `<br><small class="slabe">${esc(x.pribeh)}</small>` : ''}</div>
      ${spravujem ? `<span class="tlacidla">${x.slot ? `<button class="mini" data-npc-nasad="${x.id}">nasadiť</button>` : ''}${x.osobny ? '' : `<button class="mini" data-npc-vezmi="${x.id}">vziať</button>`}</span>` : ''}</div>`).join('') : '<p class="slabe"><small>Nič.</small></p>'}`
      : '<p class="slabe"><small>Čo nosí v batohu, ti ukáže, keď ti bude viac dôverovať.</small></p>'}
    ${moje.length ? `<div class="dar"><select data-npc-daj-vec>${moje.map(x => `<option value="${x.id}">${esc(x.ikona)} ${esc(x.nazov)}${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''} (${x.miesto === 'sklad' ? 'sklad' : 'batoh'})</option>`).join('')}</select><button class="maly" data-npc-daj>Dať</button></div>` : ''}
  </div>`;
}
export function napojVybavu(koren, poAkcii = () => {}) {
  koren.querySelectorAll('.npc-vybava').forEach(el => {
    const kto = el.dataset.kto;
    const posli = (telo, msg) => { poAkcii(); akcia('/npc/vybava', { kto, ...telo }, r => r.sprava || msg); };
    el.querySelectorAll('[data-npc-zloz]').forEach(b => { b.onclick = () => posli({ akcia: 'zloz', slot: b.dataset.npcZloz }); });
    el.querySelectorAll('[data-npc-nasad]').forEach(b => { b.onclick = () => posli({ akcia: 'nasad', predmet: Number(b.dataset.npcNasad) }); });
    el.querySelectorAll('[data-npc-vezmi]').forEach(b => { b.onclick = () => posli({ akcia: 'vezmi', predmet: Number(b.dataset.npcVezmi) }); });
    const daj = el.querySelector('[data-npc-daj]');
    if (daj) daj.onclick = () => posli({ akcia: 'daj', predmet: Number(el.querySelector('[data-npc-daj-vec]').value) });
  });
}
