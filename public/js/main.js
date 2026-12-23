// Vstupný bod: prihlásenie -> tvorba postavy -> hra. Spodná lišta s 5 sekciami (mobil), na PC bočný panel.
import { api, token, zmazToken } from './api.js';
import { obsah, esc, hlaska, pruh, nastavObrazky, obrUrl, obr } from './ui.js';
import { zobrazPrihlasenie } from './obrazovky/prihlasenie.js';
import { zobrazTvorbu } from './obrazovky/tvorba.js';
import { zobrazStanicu } from './obrazovky/stanica.js';
import { zobrazPostavu } from './obrazovky/postava.js';
import { zobrazInventar } from './obrazovky/inventar.js';
import { zobrazPrieskum } from './obrazovky/prieskum.js';
import { zobrazBoj } from './obrazovky/boj.js';
import { zobrazMenu } from './obrazovky/menu.js';
import { zobrazLudi } from './obrazovky/ludia.js';
import { nastavVzhladData } from './vzhlad.js';

const SEKCIE = [
  { id: 'stanica', nazov: 'Stanica', ikona: '🚇' },
  { id: 'ludia', nazov: 'Ľudia', ikona: '👥' },
  { id: 'postava', nazov: 'Postava', ikona: '🧍' },
  { id: 'prieskum', nazov: 'Prieskum', ikona: '🔦' },
  { id: 'inventar', nazov: 'Inventár', ikona: '🎒' },
  { id: 'menu', nazov: 'Menu', ikona: '☰' },
];
let sekcia = sessionStorage.getItem('sekcia') || 'stanica';
let stav = null;

// Akcia na serveri. Server vráti nový stav, obrazovka sa prekreslí.
export async function akcia(cesta, telo = {}, sprava) {
  try {
    const r = await api('POST', cesta, telo);
    if (r.stav) stav = r.stav;
    if (sprava) hlaska(typeof sprava === 'function' ? sprava(r) : sprava);
    vykresli();
    return r;
  } catch (e) { hlaska(e.message, true); return null; }
}
export function prepni(id) { sekcia = id; sessionStorage.setItem('sekcia', id); vykresli(); window.scrollTo(0, 0); }
// Zoznam nahraných obrázkov (raz pri štarte a potom raz za pár minút – autor môže nahrávať priebežne).
async function nacitajObrazky() {
  try { nastavObrazky(await api('GET', '/obrazky')); upravVzhlad(); } catch { /* bez obrázkov hra beží ďalej */ }
}
// Celohráčske obrázky rozhrania: logo, pozadie (aj nočné), ikony spodnej lišty.
function upravVzhlad() {
  const logo = obrUrl('ui', 'logo'), el = document.querySelector('.logo');
  if (logo && el && !el.querySelector('img')) el.innerHTML = `<img src="${logo}" alt="Pražské metro 2035">`;
  const k = document.documentElement.style;
  for (const [premenna, id] of [['--obr-pozadie', 'pozadie'], ['--obr-pozadie-noc', 'pozadie-noc'], ['--obr-karta', 'karta'], ['--obr-prihlasenie', 'prihlasenie']]) {
    const u = obrUrl('ui', id);
    if (u) k.setProperty(premenna, `url("${u}")`); else k.removeProperty(premenna);
  }
}
setInterval(nacitajObrazky, 5 * 60 * 1000);
let obrazkyNacitane = false;

export async function obnov() {
  if (!obrazkyNacitane) {
    obrazkyNacitane = true;
    await nacitajObrazky();
    try { nastavVzhladData(await api('GET', '/vzhlad')); } catch { /* bez vrstiev vzhľadu sa kreslí starý portrét */ }
  }
  if (!token()) { stav = null; return vykresli(); }
  try { stav = await api('GET', '/stav'); }
  catch (e) { if (e.status === 401) { zmazToken(); stav = null; } else hlaska(e.message, true); }
  vykresli();
}
export async function odhlas() {
  try { await api('POST', '/odhlasenie'); } catch { /* nevadí */ }
  zmazToken(); stav = null; sessionStorage.clear(); vykresli();
}

// Herné hodiny: server pošle čas pri načítaní stavu, ďalej ich počítame sami (herný čas beží rýchlejšie).
let hodinyOd = { h: null, lokalne: 0 };
function herneHodiny() {
  const h = stav?.hodiny;
  if (!h) return null;
  if (hodinyOd.h !== h) hodinyOd = { h, lokalne: Date.now() };
  const m = Math.floor(h.minutaDna + ((Date.now() - hodinyOd.lokalne) * h.pomer) / 60000);
  const dni = Math.floor(m / 1440), md = ((m % 1440) + 1440) % 1440;
  const hodina = Math.floor(md / 60);
  return { den: h.den + dni, denTyzdna: ((h.denTyzdna - 1 + dni) % 7) + 1, text: `${String(hodina).padStart(2, '0')}:${String(md % 60).padStart(2, '0')}`, noc: hodina >= 22 || hodina < 6 };
}
const DNI = ['po', 'ut', 'st', 'št', 'pi', 'so', 'ne'];
function tikHodin() {
  const el = document.getElementById('hud-cas'), h = herneHodiny();
  if (!h) return;
  if (el) el.textContent = `${h.noc ? '🌙' : '☀️'} ${DNI[h.denTyzdna - 1]} ${h.text}`;
  document.body.classList.toggle('noc', h.noc);
}
setInterval(tikHodin, 2500);

function hud() {
  const el = document.getElementById('hud');
  if (!stav?.postava) { el.innerHTML = ''; return; }
  const p = stav.postava;
  el.innerHTML = `<span id="hud-cas" class="hud-cas" title="Herný čas (deň v hre trvá 4 hodiny)"></span><span title="Úroveň">⭐ ${p.uroven}</span><span title="Armádne náboje">💰 ${p.naboje}</span>
    ${p.radiacia?.hladina ? `<span class="hud-rad ${p.radiacia.uroven ? 'zle' : ''}" title="Ožiarenie${p.radiacia.uroven ? `: ${p.radiacia.uroven}` : ''}">☢ ${p.radiacia.hladina}</span>` : ''}
    ${stav.burka ? `<span class="hud-burka" title="${stav.burka.stav === 'prebieha' ? 'Na povrchu zúri radiačná búrka' : 'Blíži sa radiačná búrka'}">🌩 ${stav.burka.stav === 'prebieha' ? 'búrka' : `o ${Math.max(1, Math.round((stav.burka.zaciatok - stav.cas) / 60000))} min`}</span>` : ''}
    <span class="hud-hp" title="Životy">${pruh(p.zivoty, p.maxZivoty, 'hp')}</span>`;
  tikHodin();
}

function lista() {
  const el = document.getElementById('lista');
  if (!stav?.postava) { el.hidden = true; return; }
  const odznak = id => {
    if (id === 'prieskum' && (stav.prieskum?.udalost || (stav.prieskum?.aktivna && stav.prieskum.aktivna.koniec <= Date.now() + (stav.cas - Date.now()) && stav.prieskum.aktivna.stav === 'prebieha'))) return '<i class="odznak">!</i>';
    if (id === 'ludia' && stav.ludia?.postavy.some(n => n.tu && n.pozna !== 'stretnuta' && n.stav === 'zivy')) return '<i class="odznak">?</i>';
    if (id === 'postava' && (stav.postava.bodySchopnosti > 0 || stav.postava.bodyAtributov > 0)) return '<i class="odznak">+</i>';
    return '';
  };
  el.hidden = false;
  el.innerHTML = SEKCIE.map(s => `<button data-sekcia="${s.id}" class="${sekcia === s.id ? 'aktivna' : ''}"><span>${obr('ui', `lista-${s.id}`, s.ikona, 'obr-lista')}</span>${esc(s.nazov)}${odznak(s.id)}</button>`).join('');
  el.querySelectorAll('[data-sekcia]').forEach(b => { b.onclick = () => prepni(b.dataset.sekcia); });
}

export function vykresli() {
  hud();
  document.body.classList.toggle('prihlasenie', !stav?.postava);
  if (!token()) { lista(); return zobrazPrihlasenie(obnov); }
  if (!stav) return;
  if (!stav.postava) { lista(); return zobrazTvorbu(obnov); }
  lista();
  if (stav.boj) { document.body.classList.add('v-boji'); return zobrazBoj(stav); }   // boj má prednosť pred všetkým
  document.body.classList.remove('v-boji');
  ({ stanica: zobrazStanicu, postava: zobrazPostavu, inventar: zobrazInventar, prieskum: zobrazPrieskum, menu: zobrazMenu, ludia: zobrazLudi }[sekcia] || zobrazStanicu)(stav);
}

obnov();
