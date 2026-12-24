// Vstupný bod: prihlásenie -> tvorba postavy -> hra. HUD a navigácia v hlavičke (na mobile navigácia dole).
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
import { obnovMapu, zavriMapu, otvorMapu } from './obrazovky/mapa.js';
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
export const stavHry = () => stav;   // aktuálny stav hry (pre vrstvy mimo hlavného obsahu, napr. mapu)

// Akcia na serveri. Server vráti nový stav, obrazovka sa prekreslí.
export async function akcia(cesta, telo = {}, sprava) {
  try {
    const r = await api('POST', cesta, telo);
    if (r.stav) stav = r.stav;
    const text = sprava && (typeof sprava === 'function' ? sprava(r) : sprava);
    if (text) hlaska(text);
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
  document.getElementById('hud-cas')?.closest('.hud-polozka')?.setAttribute('title', `Herný čas – ${h.noc ? 'noc' : 'deň'} (deň v hre trvá 4 hodiny)`);
  document.body.classList.toggle('noc', h.noc);
}
setInterval(tikHodin, 2500);

// Ikony navigácie (vlastné, jednotné – kreslené čiarou). Ak autor nahrá obrázok ui/lista-<id>, použije sa ten.
const IKONY = {
  stanica: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 17l-2 4M15 17l2 4"/><circle cx="8.5" cy="14" r=".6"/><circle cx="15.5" cy="14" r=".6"/>',
  ludia: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2c3 .3 5.5 2.6 5.5 5.8"/>',
  postava: '<circle cx="12" cy="7" r="4"/><path d="M5 21c0-4 3-7 7-7s7 3 7 7"/><path d="M10 7h4"/>',
  prieskum: '<path d="M7 3h10l-2 6H9z"/><rect x="9" y="9" width="6" height="12" rx="1"/><path d="M12 13v2M4 4l2 1M20 4l-2 1M12 0v1"/>',
  inventar: '<path d="M6 9a6 6 0 0 1 12 0v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M9 4.5V3h6v1.5M9 14h6v4H9z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};
export const ikona = id => `<svg class="ikona-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKONY[id] || ''}</svg>`;

// HUD: herný čas, podmienky vonku, peniaze, dôležité zásoby, životy, ožiarenie a stavy postavy.
// Všetko sú skutočné údaje zo servera (hlad a smäd hra zatiaľ nemá, preto sa neukazujú).
function hud() {
  const el = document.getElementById('hud');
  if (!stav?.postava) { el.innerHTML = ''; return; }
  const p = stav.postava, inv = stav.inventar, b = stav.burka;
  const pocet = f => (inv?.batoh || []).filter(f).reduce((n, x) => n + (x.mnozstvo || 1), 0);
  const zbran = inv?.vybava?.hlavna, strelivo = zbran?.zbran?.strelivo;
  const naboje = strelivo ? pocet(x => x.nazov === strelivo || x.id === strelivo || x.definicia === strelivo) : null;
  const hp = p.zivoty / p.maxZivoty, r = p.radiacia || {};
  const vonku = b ? (b.stav === 'prebieha' ? ['zle', '🌩', 'Búrka zúri', 'Na povrchu zúri radiačná búrka – von sa nedá.'] : ['pozor', '🌩', `Búrka o ${Math.max(1, Math.round((b.zaciatok - stav.cas) / 60000))} min`, 'Blíži sa radiačná búrka.'])
    : ['', '🌫', 'Povrch: pokoj', 'Na povrchu je zatiaľ pokoj.'];
  const stavy = [
    p.krvacanie && ['krit', '🩸', 'Krvácaš – použi obväz.'],
    p.zraneny && ['pozor', '🤕', 'Ťažko zranený: −2 ku všetkým hodom.'],
    r.uroven && [r.hladina >= 70 ? 'krit' : 'pozor', '☢', r.uroven],
    inv && inv.nesene > p.nosnost && ['pozor', '⚖', 'Si preťažený.'],
    (p.bodySchopnosti > 0 || p.bodyAtributov > 0) && ['info', '✦', 'Máš body na rozdanie.'],
  ].filter(Boolean);
  const c = stav.cesta?.aktivna;
  document.body.classList.toggle('cestuje', !!c);
  // Počas cesty tunelom má HUD vlastnú podobu: trasa, zastávka, nebezpečenstvo tunela, výzbroj a telo.
  const vTuneli = c ? `
    <div class="hud-skupina hud-cesta" title="Cesta tunelom: ${esc(c.znazov)} → ${esc(c.nazov)}">
      <span class="hud-polozka"><small>Tunel · linka ${esc(c.linka || '?')}</small><b>${esc(c.znazov)} → ${esc(c.nazov)}</b></span>
      <span class="hud-polozka" title="Časť cesty (zastávky + posledný kus k stanici)"><small>${c.stary ? 'Cesta' : 'Úsek'}</small><b>${c.stary ? '…' : c.stav === 'prebieha' ? `${Math.min(c.bod + 1, c.pocet + 1)}/${c.pocet + 1}` : `${c.bod + 1}/${c.pocet + 1} ❗`}</b></span>
      <span class="hud-polozka ${c.nebezpecenstvo >= 4 ? 'zle' : c.nebezpecenstvo >= 3 ? 'pozor' : ''}" title="Nebezpečenstvo tunela ${c.nebezpecenstvo} z 5"><small>Tma</small><b>${'☠'.repeat(c.nebezpecenstvo)}</b></span>
    </div>` : '';
  el.innerHTML = `${vTuneli}
    <div class="hud-skupina hud-svet">
      <span class="hud-polozka" title="Herný čas (deň v hre trvá 4 hodiny)"><small>Čas</small><b id="hud-cas" class="hud-cas"></b></span>
      ${c ? '' : `<span class="hud-polozka ${vonku[0]}" title="${vonku[3]}"><small>Vonku</small><b>${vonku[1]} ${vonku[2]}</b></span>`}
    </div>
    <div class="hud-skupina hud-zasoby">
      <span class="hud-polozka" title="Armádne náboje – peniaze metra"><small>Náboje</small><b>💰 ${p.naboje}</b></span>
      ${naboje !== null ? `<span class="hud-polozka ${naboje === 0 ? 'zle' : ''}" title="Strelivo do ${esc(zbran.nazov)}"><small>Strelivo</small><b>🔸 ${naboje}</b></span>` : ''}
      <span class="hud-polozka hud-mensie" title="Lieky a obväzy v batohu"><small>Lieky</small><b>✚ ${pocet(x => x.kategoria === 'lieky')}</b></span>
      ${c ? '' : `<span class="hud-polozka hud-mensie" title="Jedlo v batohu"><small>Jedlo</small><b>🍲 ${pocet(x => x.kategoria === 'jedlo')}</b></span>
      <span class="hud-polozka hud-mensie" title="Úroveň"><small>Úroveň</small><b>⭐ ${p.uroven}</b></span>`}
    </div>
    <div class="hud-skupina hud-telo">
      <span class="hud-merac ${hp <= 0.3 ? 'krit' : hp <= 0.6 ? 'pozor' : ''}" title="Životy ${p.zivoty} / ${p.maxZivoty}"><small>❤ Zdravie</small>${pruh(p.zivoty, p.maxZivoty, 'hp')}</span>
      <span class="hud-merac ${r.hladina >= 70 ? 'krit' : r.uroven ? 'pozor' : ''}" title="Ožiarenie ${r.hladina || 0} / ${r.max || 120}${r.uroven ? ` – ${r.uroven}` : ''}"><small>☢ Ožiarenie</small>${pruh(r.hladina || 0, r.max || 120, 'rad')}</span>
      ${stavy.length ? `<span class="hud-stavy">${stavy.map(([u, i, t]) => `<i class="hud-stav ${u}" title="${esc(t)}">${i}</i>`).join('')}</span>` : ''}
    </div>
    <button class="hud-mapa" data-hud-mapa title="Mapa metra" aria-label="Mapa metra">🗺</button>`;
  el.querySelector('[data-hud-mapa]').onclick = () => otvorMapu(stav);
  tikHodin();
}

function lista() {
  const el = document.getElementById('lista');
  if (!stav?.postava) { el.hidden = true; return; }
  const odznak = id => {
    if (id === 'prieskum' && (stav.prieskum?.udalost || stav.prieskum?.vyprava || (stav.prieskum?.aktivna && stav.prieskum.aktivna.koniec <= Date.now() + (stav.cas - Date.now()) && stav.prieskum.aktivna.stav === 'prebieha'))) return '<i class="odznak">!</i>';
    const c = stav.cesta?.aktivna;
    if (id === 'stanica' && c && (c.stav === 'bod' || c.koniec <= Date.now() + (stav.cas - Date.now()))) return '<i class="odznak">!</i>';
    if (id === 'ludia' && stav.ludia?.postavy.some(n => n.tu && n.pozna !== 'stretnuta' && n.stav === 'zivy')) return '<i class="odznak">?</i>';
    if (id === 'postava' && (stav.postava.bodySchopnosti > 0 || stav.postava.bodyAtributov > 0)) return '<i class="odznak">+</i>';
    return '';
  };
  el.hidden = false;
  el.innerHTML = SEKCIE.map((s, i) => `<button data-sekcia="${s.id}" class="${sekcia === s.id ? 'aktivna' : ''}" title="${esc(s.nazov)}"><i class="lampa" aria-hidden="true"></i><span class="lista-ikona">${obr('ui', `lista-${s.id}`, ikona(s.id), 'obr-lista')}</span><span class="lista-nazov"><small class="lista-cislo">${String(i + 1).padStart(2, '0')}</small>${esc(s.nazov)}</span>${odznak(s.id)}</button>`).join('');
  el.querySelectorAll('[data-sekcia]').forEach(b => { b.onclick = () => prepni(b.dataset.sekcia); });
}

export function vykresli() {
  hud();
  document.body.classList.toggle('prihlasenie', !stav?.postava);
  if (!token()) { lista(); return zobrazPrihlasenie(obnov); }
  if (!stav) return;
  if (!stav.postava) { lista(); return zobrazTvorbu(obnov); }
  lista();
  if (stav.boj) { zavriMapu(); document.body.classList.add('v-boji'); return zobrazBoj(stav); }   // boj má prednosť pred všetkým
  obnovMapu(stav);
  document.body.classList.remove('v-boji');
  document.body.dataset.sekcia = sekcia;   // každá sekcia môže mať vlastné rozloženie (CSS)
  ({ stanica: zobrazStanicu, postava: zobrazPostavu, inventar: zobrazInventar, prieskum: zobrazPrieskum, menu: zobrazMenu, ludia: zobrazLudi }[sekcia] || zobrazStanicu)(stav);
}

obnov();
