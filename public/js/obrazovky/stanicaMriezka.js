// Stanica na mriežke („prechádzka“): postavička chodí po nástupišti, miestnosti sú obchod, ošetrovňa, dielňa,
// krčma, kancelária rady…, ľudia stoja tam, kde práve podľa rozvrhu sú, stavby stoja na nástupišti.
// Ťuknutím na miestnosť dôjdeš k pultu a otvorí sa jej panel (rovnaký ako v pohľade „Život na stanici“ –
// rovnaké tlačidlá a akcie). Rozloženie počíta spoločný modul spolocne/stanica-mriezka.mjs (rovnako aj server).
// Poloha postavičky je len v prehliadači (sessionStorage) – chôdza po stanici nič nemení v hre.
import { esc, portret, hlaska } from '../ui.js';
import { akcia } from '../main.js';
import { api } from '../api.js';
import { investicie } from './sprava.js';
import { rozlozenie, cesta, priechodna, miestoNaStavbu } from '../spolocne/stanica-mriezka.mjs';

let panel = null;        // otvorený panel: { typ: 'izba' | 'tunel' | 'stavba' | 'udalosti' | 'clovek', id }
let presuvam = null;     // ID stavby, ktorú hráč práve presúva
let animacia = null;
const kluc = id => `poloha:${id}`;
const nacitajPolohu = (id, m) => {
  try { const p = JSON.parse(sessionStorage.getItem(kluc(id))); if (p && priechodna(m, p[0], p[1])) return p; } catch { /* prvá návšteva */ }
  return [8, 5];
};
const ulozPolohu = (id, p) => { try { sessionStorage.setItem(kluc(id), JSON.stringify(p)); } catch { /* nevadí */ } };
export const zavriPanelMriezky = () => { panel = null; presuvam = null; };

// Deterministické „náhodné“ číslo z textu (aby človek stál stále na tom istom mieste v miestnosti).
const hash = t => { let h = 7; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// Kde stoja ľudia: v miestnosti, kde podľa rozvrhu sú; inak na nástupišti / pri tuneli.
function rozmiestniLudi(s, m, obsadene) {
  const out = [], volne = (x, y) => priechodna(m, x, y) && !obsadene.has(`${x},${y}`);
  const moji = s.ludia.postavy.filter(n => n.tu && n.spolocnik?.moj).map(n => ({ ...n, text: 'je s tebou', ikona: '🎒', miesto: { id: 'nastupiste' } }));
  const ludia = [...moji, ...(s.ktoKde || []).flatMap(g => g.ludia.map(n => ({ ...n, miesto: g.miesto })))];
  for (const n of ludia) {
    const iz = m.miestnosti[n.miesto.id];
    let kandidati = [];
    if (iz) for (let y = iz.y; y < iz.y + iz.h; y++) for (let x = iz.x; x < iz.x + iz.w; x++) kandidati.push([x, y]);
    else if (['hliadka', 'tunel', 'kolajisko'].includes(n.miesto.id)) kandidati = [[1, 1], [2, 1], [15, 9], [14, 9], [1, 9], [15, 1], [3, 1], [13, 9]];
    else for (let x = 1; x < m.sirka - 1; x++) kandidati.push([x, 5], [x, 1], [x, 9]);
    // V miestnosti nestoja ľudia na pulte ani v hornom rade (tam je názov miestnosti), ak je inde miesto.
    const vsetci = kandidati.filter(([x, y]) => volne(x, y) && !(iz && x === iz.stred[0] && y === iz.stred[1]));
    kandidati = iz ? vsetci.filter(([, y]) => y !== iz.y) : vsetci;
    if (!kandidati.length) kandidati = vsetci;
    if (!kandidati.length) continue;
    const [x, y] = kandidati[hash(n.id) % kandidati.length];
    obsadene.add(`${x},${y}`);
    out.push({ ...n, x, y });
  }
  return out;
}

// Na úzkej obrazovke (mobil na výšku) sa stanica otočí o 90° – nástupište ide zhora nadol a políčka sú väčšie.
// Logické súradnice (x, y) ostávajú rovnaké, mení sa len zobrazenie (grid-area).
const svisle = () => window.innerWidth < 640;
const ga = (x, y, w = 1, h = 1) => (svisle() ? `${x + 1}/${y + 1}/span ${w}/span ${h}` : `${y + 1}/${x + 1}/span ${h}/span ${w}`);
let sirkaPred = null;
addEventListener('resize', () => { if (sirkaPred !== null && svisle() !== sirkaPred && document.getElementById('gridStanica')) dispatchEvent(new CustomEvent('mriezka-prekresli')); });

export function mriezkaHtml(s, panely) {
  const st = s.stanica, M = st.mriezka, m = rozlozenie(st.id, M.izby);
  sirkaPred = svisle();
  const stavby = M.stavby, prekazky = new Set(stavby.map(v => `${v.x},${v.y}`));
  const ludia = rozmiestniLudi(s, m, new Set(prekazky));
  const ja = nacitajPolohu(st.id, m);
  const bunky = m.dlazdice.map((r, y) => r.map((c, x) => {
    const moze = presuvam && miestoNaStavbu(m, x, y, new Set(stavby.filter(v => v.id !== presuvam).map(v => `${v.x},${v.y}`)));
    return `<span class="d d-${c} ${moze ? 'moze-stavat' : ''}" data-d="${x},${y}" style="grid-area:${ga(x, y)}"></span>`;
  }).join('')).join('');
  const izby = Object.entries(m.miestnosti).map(([id, r]) => {
    const info = M.miesta[id] || { nazov: id, ikona: '•' }, tam = ludia.filter(n => n.miesto.id === id).length;
    const fr = id.startsWith('frakcia:');
    return `<button class="izba izba-${id.replace(':', '-')} ${fr ? `izba-frakcia typ-${esc(info.typ)}` : ''} ${panel?.typ === 'izba' && panel.id === id ? 'aktivna' : ''}" data-izba="${id}" style="grid-area:${ga(r.x, r.y, r.w, r.h)}${fr && info.farba ? `;--f:${info.farba}` : ''}">
      <span class="izba-stitok"><i>${esc(info.ikona)}</i>${esc(info.nazov)}${tam ? ` <b>${tam}</b>` : ''}</span></button>`;
  }).join('');
  const pulty = Object.entries(m.miestnosti).map(([id, r]) => `<span class="pult" style="grid-area:${ga(r.stred[0], r.stred[1])}">${esc((M.miesta[id] || {}).ikona || '•')}</span>`).join('');
  const tunely = m.tunely.map(([x, y], i) => `<button class="tunel-ustie"  data-tunel="${i}" style="grid-area:${ga(x, y)}" aria-label="Tunel – cestovanie">🚇</button>`).join('');
  const stavbyHtml = stavby.map(v => `<button class="stavba-dlazdica ${v.stavia ? 'stavia' : ''} ${presuvam === v.id ? 'presuva' : ''}" data-stavba="${v.id}" style="grid-area:${ga(v.x, v.y)}" title="${esc(v.nazov)}${v.uroven ? ` ${v.uroven}` : ''}${v.stavia ? ' (stavia sa)' : ''}">${esc(v.ikona)}</button>`).join('');
  const ludiaHtml = ludia.map(n => `<button class="osoba ${n.spi ? 'spi' : ''} ${n.pozna !== 'stretnuta' ? 'nova' : ''}" data-osoba="${n.id}" data-x="${n.x}" data-y="${n.y}" style="grid-area:${ga(n.x, n.y)}" title="${esc(n.meno.replace(/ „.*“/, ''))} – ${esc(n.text)}">${portret(n.portret, 30, ['postavy', n.id])}${n.spi ? '<i class="zzz">z</i>' : ''}</button>`).join('');
  const hrac = `<span class="hrac-token" id="hracToken" style="grid-area:${ga(ja[0], ja[1])}"><i></i></span>`;
  // Panel (spodná zásuvka) – obsah z rovnakých sekcií ako pohľad „Život na stanici“.
  let obsahPanela = '';
  if (panel?.typ === 'izba') obsahPanela = (panely.izby[panel.id] || (panel.id.startsWith('frakcia:') ? panely.frakcia : panely.izbaInfo))(panel.id, ludia.filter(n => n.miesto.id === panel.id || (panel.id.startsWith('frakcia:') && n.frakcia === panel.id.slice(8))));
  else if (panel?.typ === 'stavat') obsahPanela = '<section class="karta" id="panelStavat"><h3>🔨 Stavby stanice</h3><p class="slabe">Načítavam…</p></section>';
  else if (panel?.typ === 'tunel') obsahPanela = panely.cestovanie();
  else if (panel?.typ === 'udalosti') obsahPanela = panely.udalosti();
  else if (panel?.typ === 'stavba') {
    const v = stavby.find(x => x.id === panel.id);
    obsahPanela = v ? `<section class="karta"><h3>${esc(v.ikona)} ${esc(v.nazov)}</h3><p>${v.stavia ? 'Stavia sa.' : `Úroveň ${v.uroven}.`} Čo robí, nájdeš v Správe stanice → Investície.</p>
      ${M.mozeStavat ? `<button class="vedlajsie" data-grid-stavat>🔨 Vylepšiť / stavať ďalšie</button> <button class="hlavne" data-presun-stavbu="${v.id}">${presuvam === v.id ? 'Zrušiť presun' : '↔ Presunúť na iné miesto'}</button>${presuvam === v.id ? '<p class="slabe"><small>Ťukni na zvýraznené voľné políčko nástupišťa.</small></p>' : ''}` : ''}</section>` : '';
  }
  return `<section class="stanica-grid karta">
    <div class="grid-hud">
      <span class="grid-titul"><b>${esc(st.nazov)}</b><small>${ludia.length} ľudí · ${s.hodiny?.noc ? '🌙 noc' : '☀️ deň'}</small></span>
      <span class="grid-tlacidla">${M.mozeStavat ? '<button class="maly vedlajsie" data-grid-stavat>🔨 Stavať</button>' : ''}<button class="maly vedlajsie" data-grid-udalosti>📻 Udalosti</button><button class="maly vedlajsie" data-otvor-mapu>🗺 Mapa</button></span>
    </div>
    <div class="grid-ram"><div class="grid-stanica ${svisle() ? 'svisle' : ''}" id="gridStanica" style="--w:${svisle() ? m.vyska : m.sirka};--h:${svisle() ? m.sirka : m.vyska}">${bunky}${izby}${pulty}${tunely}${stavbyHtml}${ludiaHtml}${hrac}</div></div>
    <p class="slabe grid-napoveda"><small>Ťukni kam chceš ísť. Miestnosť otvorí jej panel, človek jeho profil, 🚇 tunel cestovanie.${M.mozeStavat ? ' Stavby môžeš presúvať.' : ''}</small></p>
  </section>
  ${obsahPanela ? `<div class="grid-zasuvka" id="gridZasuvka"><button class="mini zasuvka-zavri" data-zavri-panel aria-label="Zavrieť">✕</button>${obsahPanela}</div>` : ''}`;
}

export function napojMriezku(s, prekresli, otvorPostavu) {
  const st = s.stanica, M = st.mriezka, m = rozlozenie(st.id, M.izby);
  const prekazky = new Set(M.stavby.map(v => `${v.x},${v.y}`));
  const koren = document.getElementById('gridStanica');
  if (!koren) return;
  const token = document.getElementById('hracToken');
  let ja = nacitajPolohu(st.id, m);
  // Chôdza: krok po kroku (animácia), potom akcia v cieli.
  const chod = (ciel, potom, doSusedstva = false) => {
    clearInterval(animacia);
    const kroky = (ja[0] === ciel[0] && ja[1] === ciel[1]) || (doSusedstva && Math.abs(ja[0] - ciel[0]) + Math.abs(ja[1] - ciel[1]) <= 1) ? [] : cesta(m, ja, ciel, prekazky, doSusedstva);
    if (kroky === null) { hlaska('Tam sa nedostaneš.', true); return; }
    let i = 0;
    const krok = () => {
      if (i >= kroky.length) { clearInterval(animacia); ulozPolohu(st.id, ja); potom?.(); return; }
      ja = kroky[i++];
      token.style.gridArea = ga(ja[0], ja[1]);
    };
    if (!kroky.length) { potom?.(); return; }
    krok();
    animacia = setInterval(krok, 85);
  };
  const otvor = p => { panel = p; prekresli(); requestAnimationFrame(() => document.getElementById('gridZasuvka')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
  koren.querySelectorAll('[data-d]').forEach(el => { el.onclick = () => {
    const [x, y] = el.dataset.d.split(',').map(Number);
    if (presuvam) {
      if (!el.classList.contains('moze-stavat')) return hlaska('Sem sa stavba nezmestí.', true);
      const id = presuvam; presuvam = null;
      return akcia('/stanica/umiestni', { stavba: id, x, y }, r => r.sprava);
    }
    if (priechodna(m, x, y, prekazky)) chod([x, y]);
  }; });
  koren.querySelectorAll('[data-izba]').forEach(el => { el.onclick = e => {
    if (presuvam) return;
    const id = el.dataset.izba, r = m.miestnosti[id];
    // Ťuknutie do miestnosti: dôjdi na políčko, kam si ťukol, a otvor jej panel (pri otočenej stanici sú osi vymenené).
    const box = el.getBoundingClientRect(), v = svisle();
    const kx = (e.clientX - box.left) / box.width, ky = (e.clientY - box.top) / box.height;
    const cx = Math.min(r.w - 1, Math.floor((v ? ky : kx) * r.w)), cy = Math.min(r.h - 1, Math.floor((v ? kx : ky) * r.h));
    const ciel = Number.isFinite(cx) && Number.isFinite(cy) && priechodna(m, r.x + cx, r.y + cy, prekazky) ? [r.x + cx, r.y + cy] : r.stred;
    chod(ciel, () => otvor({ typ: 'izba', id }));
  }; });
  koren.querySelectorAll('[data-tunel]').forEach(el => { el.onclick = () => { const [x, y] = m.tunely[Number(el.dataset.tunel)]; chod([x, y === 0 ? 1 : y - 1], () => otvor({ typ: 'tunel' }), false); }; });
  koren.querySelectorAll('[data-stavba]').forEach(el => { el.onclick = () => {
    const v = M.stavby.find(x => x.id === el.dataset.stavba);
    chod([v.x, v.y], () => otvor({ typ: 'stavba', id: v.id }), true);
  }; });
  koren.querySelectorAll('[data-osoba]').forEach(el => { el.onclick = () => {
    chod([Number(el.dataset.x), Number(el.dataset.y)], () => otvorPostavu(el.dataset.osoba), true);
  }; });
  document.querySelectorAll('[data-zavri-panel]').forEach(b => { b.onclick = () => { panel = null; presuvam = null; prekresli(); }; });
  document.querySelectorAll('[data-grid-udalosti]').forEach(b => { b.onclick = () => otvor(panel?.typ === 'udalosti' ? null : { typ: 'udalosti' }); });
  document.querySelectorAll('[data-grid-stavat]').forEach(b => { b.onclick = () => otvor({ typ: 'stavat' }); });
  // Panel „Stavať“: rovnaké investície ako v Správe stanice (rovnaké API), nová stavba sa objaví na nástupišti.
  const ps = document.getElementById('panelStavat');
  if (ps) api('GET', '/sprava').then(d => {
    if (!document.getElementById('panelStavat')) return;
    ps.innerHTML = `<h3>🔨 Stavby stanice <small class="slabe">pokladnica 💰 ${d.rozpocet}</small></h3>${investicie(d)}`;
    ps.querySelectorAll('[data-stavba]').forEach(x => { x.onclick = () => { x.disabled = true; akcia('/sprava/stavba', { stavba: x.dataset.stavba, dokupit: !!x.dataset.dokupit }, r => r.sprava); }; });
  }).catch(e => { ps.innerHTML = `<p class="chyba">${esc(e.message)}</p>`; });
  document.querySelectorAll('[data-presun-stavbu]').forEach(b => { b.onclick = () => { presuvam = presuvam === b.dataset.presunStavbu ? null : b.dataset.presunStavbu; prekresli(); }; });
}
