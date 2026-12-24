// Cestovanie: mapa metra (výber cieľa a plánovanie trasy) a obrazovka cesty tunelom po bodoch.
// Všetko rozhoduje server (/cesta/zacni, /cesta/dalej, /cesta/volba); tu sa len zobrazuje a posielajú voľby.
// Naplánovaná trasa cez viac staníc sa pamätá v prehliadači (localStorage) – na každej stanici ponúkne ďalší úsek.
import { obsah, esc, formatCasu, obrUrl, obrUrlZ, banner, pruh, ikonaPredmetu } from '../ui.js';
import { akcia } from '../main.js';
import { otvorMapu } from './mapa.js';

// ---------- Trasa (plánovanie cez viac úsekov) ----------
const KLUC = 'metroTrasa';
export const trasa = () => { try { return JSON.parse(localStorage.getItem(KLUC)) || null; } catch { return null; } };
export const ulozTrasu = t => { try { t ? localStorage.setItem(KLUC, JSON.stringify(t)) : localStorage.removeItem(KLUC); } catch { /* bez úložiska trasa nebude */ } };

// Najkratšia cesta podľa minút (Dijkstra cez úseky mapy).
export function najdiTrasu(mapa, z, ciel) {
  const sus = {};
  for (const u of mapa.useky) { (sus[u.z] ||= []).push([u.do, u.minuty]); (sus[u.do] ||= []).push([u.z, u.minuty]); }
  const dist = { [z]: 0 }, odkial = {}, hotove = new Set();
  while (true) {
    let min = null;
    for (const [s, d] of Object.entries(dist)) if (!hotove.has(s) && (min === null || d < dist[min])) min = s;
    if (min === null || min === ciel) break;
    hotove.add(min);
    for (const [n, m] of sus[min] || []) if (dist[n] === undefined || dist[min] + m < dist[n]) { dist[n] = dist[min] + m; odkial[n] = min; }
  }
  if (dist[ciel] === undefined) return null;
  const cesta = [ciel];
  while (cesta[0] !== z) cesta.unshift(odkial[cesta[0]]);
  return { stanice: cesta, minuty: dist[ciel] };
}
// Ďalší úsek naplánovanej trasy z aktuálnej stanice (ak je hráč na trase).
export function dalsiUsek(s) {
  const t = trasa();
  if (!t) return null;
  if (t.ciel === s.stanica.id) { ulozTrasu(null); return null; }
  const i = t.stanice.indexOf(s.stanica.id);
  if (i < 0) return null;
  return { ciel: t.ciel, dalsi: t.stanice[i + 1], zostava: t.stanice.length - 1 - i };
}

// ---------- Mapa (SVG) ----------
// opts: { vyber: id vybranej stanice, plan: [id…], hrac: { z, do, podiel } počas cesty, vyrez: [x, y, w, h] }
export function mapaSvg(s, opts = {}) {
  const M = s.cesta.mapa, st = M.stanice, ja = s.stanica.id;
  const susedia = new Set(s.cesta.spojenia.map(x => x.ciel));
  const prestup = id => M.linky.filter(l => l.stanice.includes(id)).length > 1;
  const linky = M.linky.map(l => `<polyline class="mapa-linka" points="${l.stanice.map(id => `${st[id].x},${st[id].y}`).join(' ')}" style="--l:${l.farba}"/>`).join('');
  const plan = opts.plan?.length > 1 ? `<polyline class="mapa-plan" points="${opts.plan.map(id => `${st[id].x},${st[id].y}`).join(' ')}"/>` : '';
  const stanice = Object.entries(st).map(([id, b]) => {
    const tr = [id === ja ? 'ja' : '', susedia.has(id) ? 'sused' : '', id === opts.vyber ? 'vybrana' : '', prestup(id) ? 'prestup' : '', opts.plan?.includes(id) ? 'v-plane' : ''].join(' ');
    // Popis stanice: vpravo (predvolené), vľavo, alebo šikmo hore/dole (mapa.json), pri pravom okraji naľavo.
    const smer = b.popis === 'r' && b.x > M.sirka - 140 ? 'l' : b.popis;
    const popis = smer === 'u' ? `<text x="${b.x + 6}" y="${b.y - 9}" transform="rotate(-35 ${b.x + 6} ${b.y - 9})">${esc(b.nazov)}</text>`
      : smer === 'd' ? `<text x="${b.x + 6}" y="${b.y + 16}" transform="rotate(35 ${b.x + 6} ${b.y + 16})">${esc(b.nazov)}</text>`
      : `<text x="${smer === 'l' ? b.x - 10 : b.x + 10}" y="${b.y + 4}" text-anchor="${smer === 'l' ? 'end' : 'start'}">${esc(b.nazov)}</text>`;
    return `<g class="mapa-st ${tr}" data-mapa-st="${id}" tabindex="0" role="button" aria-label="${esc(b.nazov)}">
      <circle class="zasah" cx="${b.x}" cy="${b.y}" r="16"/>
      <circle class="bod" cx="${b.x}" cy="${b.y}" r="${prestup(id) ? 7 : 5}"/>
      ${popis}</g>`;
  }).join('');
  let hrac = '';
  if (opts.hrac) {
    const a = st[opts.hrac.z], b = st[opts.hrac.do], k = Math.max(0, Math.min(1, opts.hrac.podiel));
    hrac = `<g class="mapa-hrac" style="transform: translate(${a.x + (b.x - a.x) * k}px, ${a.y + (b.y - a.y) * k}px)"><circle r="11" class="aura"/><circle r="6"/></g>`;
  }
  const vb = opts.vyrez || [0, 0, M.sirka, M.vyska];
  return `<svg class="mapa-svg" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid ${opts.vyrez ? 'slice' : 'meet'}" role="img" aria-label="Mapa metra">
    <defs><pattern id="mriezka" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="rgba(229,222,208,0.035)" stroke-width="1"/></pattern></defs>
    <rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="url(#mriezka)"/>
    ${linky}${plan}${stanice}${hrac}</svg>`;
}
const vyrezOkolo = (M, ids, okraj = 90) => {
  const xs = ids.map(id => M.stanice[id].x), ys = ids.map(id => M.stanice[id].y);
  let x = Math.min(...xs) - okraj, y = Math.min(...ys) - okraj, w = Math.max(...xs) - x + okraj, h = Math.max(...ys) - y + okraj;
  // pomer 16 : 9, aby výrez nebol zdeformovaný
  if (w / h < 16 / 9) { const nw = h * 16 / 9; x -= (nw - w) / 2; w = nw; } else { const nh = w * 9 / 16; y -= (nh - h) / 2; h = nh; }
  return [Math.round(x), Math.round(y), Math.round(w), Math.round(h)];
};
const usekov = n => `${n} ${n === 1 ? 'úsek' : n < 5 ? 'úseky' : 'úsekov'}`;
const lebky = n => `<span class="lebky" title="Nebezpečenstvo ${n} z 5">${'☠'.repeat(n)}<i>${'☠'.repeat(5 - n)}</i></span>`;

// ---------- Sekcia Cestovanie na stanici: mapa + detail vybranej stanice ----------
let vybrana = null;
export function cestovanieSekcia(s) {
  const c = s.cesta;
  if (c.aktivna) return '';
  const M = c.mapa, t = trasa(), dalsi = dalsiUsek(s);
  if (vybrana && !M.stanice[vybrana]) vybrana = null;
  const sused = vybrana && c.spojenia.find(x => x.ciel === vybrana);
  const plan = vybrana && vybrana !== s.stanica.id ? najdiTrasu(M, s.stanica.id, vybrana) : (dalsi ? { stanice: t.stanice.slice(t.stanice.indexOf(s.stanica.id)), minuty: null } : null);
  const usekHtml = x => `<button class="miesto usek" data-cesta="${x.ciel}"><b>${esc(x.nazov)}</b><span class="slabe">${formatCasu(x.trvanieMs)}</span>
      <small>Linka ${esc(x.linka)} · ${esc(x.popis)}</small><small>Nebezpečenstvo ${lebky(x.nebezpecenstvo)}${x.poplatok ? ` · povolenka ${x.poplatok} 💰` : ''}${x.vstupne ? ` · vstupné ${x.vstupne} 💰` : ''}</small></button>`;
  let detail = '';
  if (vybrana && vybrana !== s.stanica.id) {
    const n = M.stanice[vybrana].nazov;
    detail = sused ? `<div class="mapa-detail"><h4>${esc(n)} <small class="slabe">– susedná stanica</small></h4>${usekHtml(sused)}</div>`
      : plan ? `<div class="mapa-detail"><h4>${esc(n)}</h4><p><small>Trasa: ${usekov(plan.stanice.length - 1)} tunelom, približne ${plan.minuty} min chôdze bez zastávok. Cez: ${plan.stanice.slice(1, -1).map(id => esc(M.stanice[id].nazov)).join(' → ')}.</small></p>
        <button class="hlavne" data-planuj="${vybrana}">🧭 Naplánovať trasu a vyraziť na ${esc(M.stanice[plan.stanice[1]].nazov)}</button>
        <p class="slabe"><small>Cestuje sa po úsekoch. Na každej stanici ti hra ponúkne ďalší úsek trasy.</small></p></div>`
      : `<div class="mapa-detail"><p class="slabe">Na stanicu ${esc(n)} sa odtiaľto nedá dostať.</p></div>`;
  }
  return `<section class="karta cestovanie"><h3>🗺 Mapa metra</h3>
    ${dalsi ? `<div class="trasa-banner"><span>🧭 Trasa do <b>${esc(M.stanice[dalsi.ciel].nazov)}</b> · zostáva ${usekov(dalsi.zostava)}</span>
      <button class="hlavne maly" data-cesta="${dalsi.dalsi}">Pokračovať na ${esc(M.stanice[dalsi.dalsi].nazov)}</button><button class="mini" data-zrus-trasu>Zrušiť</button></div>` : ''}
    <div class="mapa-ram" id="mapaRam">${mapaSvg(s, { vyber: vybrana, plan: plan?.stanice })}<button class="mapa-velka" data-otvor-mapu>⛶ Veľká mapa</button></div>
    <p class="slabe mapa-legenda"><small><span class="lg ja"></span> tu si <span class="lg sused"></span> susedné stanice (tam sa dá ísť priamo) <span class="lg plan"></span> trasa · Ťukni na stanicu na mape.</small></p>
    ${detail}
    <h4>Priamo odtiaľto</h4>
    <div class="miesta">${c.spojenia.map(usekHtml).join('')}</div>
    <p class="slabe"><small>Cesta tunelom má niekoľko zastávok: môžeš nájsť korisť, odbočku na preskúmanie, stretnúť ľudí aj netvory. Sklad ostáva na stanici, kde si ho nechal.</small></p>
  </section>`;
}
export function napojCestovanie(s, prekresli) {
  const q = sel => obsah().querySelectorAll(sel);
  q('[data-mapa-st]').forEach(g => {
    const vyber = () => { vybrana = vybrana === g.dataset.mapaSt ? null : g.dataset.mapaSt; prekresli(); };
    g.onclick = vyber;
    g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vyber(); } };
  });
  q('[data-cesta]').forEach(b => { b.onclick = () => { b.disabled = true; vybrana = null; akcia('/cesta/zacni', { ciel: b.dataset.cesta }, r => r.sprava); }; });
  q('[data-planuj]').forEach(b => { b.onclick = () => {
    const p = najdiTrasu(s.cesta.mapa, s.stanica.id, b.dataset.planuj);
    if (!p) return;
    ulozTrasu({ ciel: b.dataset.planuj, stanice: p.stanice });
    b.disabled = true; vybrana = null;
    akcia('/cesta/zacni', { ciel: p.stanice[1] }, r => r.sprava);
  }; });
  q('[data-zrus-trasu]').forEach(b => { b.onclick = () => { ulozTrasu(null); prekresli(); }; });
  q('[data-otvor-mapu]').forEach(b => { b.onclick = () => otvorMapu(s); });
  // Na mobile posunie mapu tak, aby bola vidno aktuálnu stanicu.
  const ram = document.getElementById('mapaRam'), M = s.cesta.mapa, ja = M.stanice[s.stanica.id];
  if (ram && ja && ram.scrollWidth > ram.clientWidth) {
    const svg = ram.querySelector('svg'), k = svg.clientWidth / M.sirka;
    ram.scrollLeft = ja.x * k - ram.clientWidth / 2;
    ram.scrollTop = ja.y * (svg.clientHeight / M.vyska) - ram.clientHeight / 2;
  }
}

// Posledná cesta (denník) – na stanici po príchode.
export function poslednaCesta(s) {
  const p = s.cesta.posledna;
  if (!p?.zaznam?.length) return '';
  return `<details class="karta denník-cesty ${p.prehra ? 'prehra' : ''}"><summary><h3>🚇 ${p.prehra ? 'Cesta sa nevydarila' : 'Ako prebehla cesta'}</h3></summary>
    <ol class="zaznam">${p.zaznam.map(z => `<li><i>${z.ikona}</i><span>${esc(z.text)}</span></li>`).join('')}</ol></details>`;
}

// ---------- Vybavenie úkrytu: mriežka miestnosti + kusy (lôžko, truhlica, pasca…) ----------
function vybavenieHtml(u) {
  const g = u.mriezka, kusy = Object.fromEntries(g.vybavenie.map(v => [`${v.x},${v.y}`, v]));
  const kod = { '#': 'stena', '.': 'podlaha', 'x': 'prekazka', 'D': 'vchod', '~': 'voda', '=': 'kolaje', 'U': 'ukryt' };
  const volne = (c, k) => '.~='.includes(c) && !kusy[k];
  const bunky = g.mapa.map((r, y) => [...r].map((c, x) => {
    const k = `${x},${y}`, v = kusy[k], moze = umiestnujem && volne(c, k);
    return `<button class="mb mb-${kod[c] || 'podlaha'} ${v ? 'kus' : ''} ${moze ? 'moze-stavat' : ''}" data-uk="${x},${y}" ${v ? `data-uk-kus="${v.kus}" title="${esc(v.nazov)} ${v.uroven}"` : ''} ${umiestnujem && !moze ? 'disabled' : ''}>${v ? `<span>${esc(v.ikona)}</span>` : c === 'U' ? `<span>${esc(u.ikona)}</span>` : c === 'D' ? '<span>🚪</span>' : ''}</button>`;
  }).join('')).join('');
  const plne = u.vybaveniePocet >= u.vybavenieMax;
  return `<section class="karta vybavenie-ukrytu" id="vybavenieUkrytu"><h3>🔨 Vybavenie <small class="slabe">${u.vybaveniePocet}/${u.vybavenieMax}</small></h3>
    ${umiestnujem ? `<p class="umiestnovanie">📍 Ťukni na zvýraznené voľné políčko. <button class="mini" data-uk-zrus>Zrušiť</button></p>` : '<p class="slabe"><small>Vybavenie stavaj na voľnú podlahu. Koľko sa ho zmestí, určuje úroveň úkrytu.</small></p>'}
    <div class="miestnost" style="--w:${g.mapa[0].length};--h:${g.mapa.length}">${bunky}</div>
    <div class="kusy">${u.kusy.map(k => `<div class="kus-karta ${k.uroven ? 'postaveny' : ''} ${k.zamknute ? 'zamknuty' : ''}">
      <b>${esc(k.ikona)} ${esc(k.nazov)}</b> <small class="slabe">${k.uroven ? `úroveň ${k.uroven}/${k.max}` : k.zamknute ? `od úrovne úkrytu ${k.odUrovne}` : 'nepostavené'}</small>
      <small>${esc(k.popis)}</small>
      ${k.teraz ? `<small class="ok">Teraz: ${esc(k.teraz)}</small>` : ''}
      ${k.dalsia && !k.zamknute ? `<small class="plus">${k.uroven ? 'Vylepšenie' : 'Prinesie'}: ${esc(k.dalsia.ucinok)}</small>${cenaHtml(k.dalsia.cena)}` : ''}
      <div class="tlacidla">
        ${!k.uroven && !k.zamknute ? `<button class="maly" data-kus-postav="${k.id}" ${splnene(k.dalsia.cena) && !plne ? '' : 'disabled'}>${plne ? 'Nezmestí sa' : 'Postaviť'}</button>` : ''}
        ${k.uroven && k.dalsia ? `<button class="maly" data-kus-vylepsi="${k.id}" ${splnene(k.dalsia.cena) ? '' : 'disabled'}>Vylepšiť</button>` : ''}
        ${k.uroven ? `<button class="maly vedlajsie" data-kus-presun="${k.id}">Presunúť</button><button class="maly nebezpecne" data-kus-zburat="${k.id}">Rozobrať</button>` : ''}
      </div></div>`).join('')}</div>
  </section>`;
}

// ---------- Obrazovka cesty tunelom ----------
let odpocet;
let umiestnujem = null;   // stavanie v úkryte: { akcia: 'postav' | 'presun', kus }
const ZNACKY = { ticho: '🕯', nalez: '🔦', odbocka: '🚪', udalost: '❗', stretnutie: '👁', ukryt: '🏕' };
// Cena (náboje + suroviny) s tým, čo hráč má – zelené splnené, červené chýba.
const cenaHtml = c => `<div class="cena-zoznam"><span class="${c.mamNaboje >= c.naboje ? 'ok' : 'chyba'}">💰 ${c.mamNaboje}/${c.naboje}</span>${c.suroviny.map(x => `<span class="${x.mam >= x.treba ? 'ok' : 'chyba'}">${esc(x.ikona)} ${esc(x.nazov)} ${x.mam}/${x.treba}</span>`).join('')}</div>`;
const splnene = c => c.mamNaboje >= c.naboje && c.suroviny.every(x => x.mam >= x.treba);
export function zobrazCestu(s) {
  const c = s.cesta.aktivna, rozdiel = s.cas - Date.now(), M = s.cesta.mapa;
  const tunel = obrUrlZ([['tunely', `${c.z}__${c.ciel}`], ['tunely', `${c.ciel}__${c.z}`], ['tunely', `linka-${c.linka}`], ['ui', 'prieskum-bezi']]);
  const casti = c.pocet + 1;
  // Kde je hráč: hotové časti + podiel aktuálnej (počas chôdze).
  const podiel = () => {
    if (c.stary) return Math.min(1, ((Date.now() + rozdiel) - c.zaciatok) / (c.koniec - c.zaciatok));
    const v = c.stav === 'prebieha' ? Math.min(1, ((Date.now() + rozdiel) - c.zaciatok) / Math.max(1, c.koniec - c.zaciatok)) : 1;
    return (c.bod + v) / casti;
  };
  const trasaHtml = `<div class="trasa-tunel" style="--casti:${casti}">
    <span class="tr-stanica"><i>🚉</i><b>${esc(c.znazov)}</b></span>
    <div class="tr-os">
      <div class="tr-hotovo" id="trHotovo" style="width:${podiel() * 100}%"></div>
      ${c.stary ? '' : Array.from({ length: c.pocet }, (_, i) => { const b = c.body[i];
        return `<span class="tr-bod ${i < c.bod ? 'hotovy' : ''} ${i === c.bod && c.stav !== 'prebieha' ? 'tu' : ''}" style="left:${((i + 1) / casti) * 100}%" title="${b ? 'Zastávka ' + (i + 1) : 'Neznáma zastávka'}">${b ? ZNACKY[b.typ] : '?'}</span>`; }).join('')}
      <span class="tr-ja" id="trJa" style="left:${podiel() * 100}%" ${c.stav === 'prebieha' || c.stary ? '' : 'hidden'}></span>
    </div>
    <span class="tr-stanica ciel"><i>🚉</i><b>${esc(c.nazov)}</b></span></div>`;
  const vyrez = vyrezOkolo(M, [c.z, c.ciel], 150);
  const minimapa = `<div class="minimapa" id="minimapa">${mapaSvg(s, { hrac: { z: c.z, do: c.ciel, podiel: podiel() }, vyrez })}</div>`;
  let stred;
  const a = c.aktualny;
  if (a?.typ === 'miestnost') {
    // Odbočka na mriežke: hmla vojny ('?'), schránky, stráže, vchod. Ťuknutie = choď / otvor.
    const g = a.mriezka, kod = { '#': 'stena', '.': 'podlaha', 'x': 'prekazka', 'D': 'vchod', '?': 'hmla', '~': 'voda', '=': 'kolaje', 'U': 'ukryt' };
    const sch = Object.fromEntries(g.schranky.map(x => [`${x.x},${x.y}`, x]));
    const bunky = g.mapa.map((r, y) => [...r].map((c, x) => {
      const k = `${x},${y}`, sc = sch[k], ja = g.hrac[0] === x && g.hrac[1] === y, straz = g.straz && g.straz.x === x && g.straz.y === y;
      return `<button class="mb mb-${kod[c] || 'hmla'} ${sc ? `schranka ${sc.otvorena ? 'otvorena' : ''} ${sc.blizko && !sc.otvorena ? 'blizko' : ''}` : ''} ${straz ? 'straz' : ''}" data-mb="${x},${y}" ${sc ? `data-schranka="${sc.id}" title="${esc(sc.nazov)}${sc.zamknuta ? ' (zamknuté)' : ''}"` : ''}>${ja ? '<i class="mb-ja"></i>' : sc ? `<span>${sc.otvorena ? '·' : esc(sc.ikona)}${sc.zamknuta && !sc.otvorena ? '<b>🔒</b>' : ''}</span>` : straz ? '<span>👁</span>' : c === 'D' ? '<span>🚪</span>' : c === 'U' ? `<span>${a.ukrytCena ? '⛺' : '🏕'}</span>` : ''}</button>`;
    }).join('')).join('');
    stred = `<section class="karta bod-cesty bod-miestnost">
      <small class="bod-cislo">Zastávka ${c.bod + 1} z ${c.pocet} · odbočka</small>
      <h3>${a.ikona} ${esc(a.nazov)}${a.podnazov ? ` <small class="slabe">· ${esc(a.podnazov)}</small>` : ''}</h3>
      <div class="miestnost-hud"><span>📦 Neprehľadané: <b>${g.zostava}</b></span><span>🔒 ${esc(a.zamok.skill)}: ${a.zamok.sance.ciastocny} %</span>${g.straz ? '<span class="chyba">👁 Niekto tu je!</span>' : ''}</div>
      <div class="miestnost" style="--w:${g.sirka};--h:${g.vyska}" id="miestnost">${bunky}</div>
      <p class="slabe"><small>${esc(a.text)} Keď sa priblížiš k niekomu v tme, zaútočí.</small></p>
      ${a.ukrytCena ? `<div class="ukryt-stavba"><b>⛺ Tu sa dá postaviť úkryt</b><small>Miesto na odpočinok a skrýšu na veci. Pri každej ceste týmto tunelom sa tu zastavíš.</small>
        ${a.ukrytCena.maUkryt ? '<p class="slabe"><small>Úkryt už máš. Nový postavíš, až keď starý opustíš.</small></p>' : `${cenaHtml(a.ukrytCena)}
        <button class="vedlajsie" data-postav-ukryt ${g.priUkryte && splnene(a.ukrytCena) && !g.straz ? '' : 'disabled'}>${g.priUkryte ? '🔨 Postaviť úkryt' : '🔨 Postaviť úkryt (prídi k ⛺)'}</button>`}</div>` : ''}
      <button class="hlavne" data-odist ${g.priVchode ? '' : 'disabled'}>🚪 ${g.priVchode ? 'Odísť a pokračovať v ceste' : 'Odísť (najprv sa vráť k dverám)'}</button>
    </section>`;
  } else if (a?.typ === 'ukryt' && a.ukryt) {
    const u = a.ukryt, sk = u.skrysa;
    const vec = (x, kam) => `<div class="riadok-predmetu" style="--q:${x.rarita.farba}">${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b>${x.mnozstvo > 1 ? ` ×${x.mnozstvo}` : ''}<small>${x.vaha} kg${x.mnozstvo > 1 ? '/ks' : ''}</small></div>
      <div class="tlacidla"><button class="maly" data-skrysa="${x.id}" data-kam="${kam}">${kam === 'ukryt' ? '⬇ Do skrýše' : '⬆ Do batohu'}</button>${x.mnozstvo > 1 ? `<button class="maly vedlajsie" data-skrysa="${x.id}" data-kam="${kam}" data-n="1">1 ks</button>` : ''}</div></div>`;
    stred = `<section class="karta bod-cesty bod-ukryt">
      <small class="bod-cislo">Zastávka ${c.bod + 1} z ${c.pocet} · tvoj úkryt</small>
      <h3>${u.ikona} ${esc(u.nazov)} <small class="slabe">· ${esc(u.urovenNazov)}</small></h3>
      <p class="pribeh">${esc(u.popis)}</p>
      <div class="ukryt-cisla"><span>🛏 Odpočinok: +${u.odpocinok.zivoty} % ❤${u.odpocinok.krvacanie ? ', zastaví krvácanie' : ''}${u.odpocinok.radiacia ? `, −${u.odpocinok.radiacia} ☢` : ''}</span><span>📦 Skrýša ${sk.vaha}/${sk.kapacita} kg</span><span>🛡 Ochrana pred zlodejmi ${u.ochrana} %</span></div>
      <div class="volby"><button class="volba" data-volba="odpocinok" ${u.odpocinok.mozne ? '' : 'disabled'}><span>🛏 Odpočinúť si</span><small>${u.odpocinok.mozne ? `predĺži cestu o ${u.odpocinok.minut} min` : `ďalší odpočinok o ${u.odpocinok.zaHodin} h herného času`}</small></button>
        <button class="volba hlavne" data-volba="dalej"><span>🚇 Pokračovať v ceste</span></button></div>
    </section>
    <section class="karta skrysa"><h3>📦 Skrýša</h3>${pruh(sk.vaha, sk.kapacita, sk.vaha > sk.kapacita * 0.9 ? 'pretazeny' : 'vaha')}
      <h4>V skrýši</h4><div class="zoznam">${sk.veci.map(x => vec(x, 'batoh')).join('') || '<p class="slabe"><small>Prázdna.</small></p>'}</div>
      <details><summary><h4 style="display:inline">V batohu (${u.batoh.length})</h4></summary><div class="zoznam">${u.batoh.map(x => vec(x, 'ukryt')).join('') || '<p class="slabe"><small>Batoh je prázdny.</small></p>'}</div></details>
    </section>
    ${vybavenieHtml(u)}
    <section class="karta"><h3>🔨 Úkryt</h3>
      ${u.dalsia ? `<p><b>${u.dalsia.ikona} ${esc(u.dalsia.nazov)}</b> – ${esc(u.dalsia.popis)}</p><p class="slabe"><small>Skrýša ${u.dalsia.skrysaKg} kg · odpočinok +${u.dalsia.odpocinok.zivoty} % ❤${u.dalsia.odpocinok.radiacia ? `, −${u.dalsia.odpocinok.radiacia} ☢` : ''} · ochrana ${u.dalsia.ochrana} %</small></p>
        ${cenaHtml(u.dalsia.cena)}<button class="hlavne" data-volba="vylepsit" ${splnene(u.dalsia.cena) ? '' : 'disabled'}>Vylepšiť úkryt</button>` : '<p class="slabe">Úkryt je na najvyššej úrovni.</p>'}
      <button class="maly nebezpecne" data-opustit-ukryt>Opustiť úkryt</button>
    </section>`;
  } else if (a) {
    const obr = a.typ === 'udalost' ? obrUrl('udalosti', a.obrazok) : a.typ === 'odbocka' ? obrUrl('miesta', a.lokalita) : a.typ === 'stretnutie' ? obrUrl('nepriatelia', a.nepriatel) : null;
    stred = `<section class="karta bod-cesty bod-${a.typ}">${banner(obr, 'nizky')}
      <small class="bod-cislo">Zastávka ${c.bod + 1} z ${c.pocet}</small>
      <h3>${a.ikona} ${esc(a.nazov)}</h3><p class="pribeh">${esc(a.text)}</p>${a.popis ? `<p class="slabe"><small>${esc(a.popis)}</small></p>` : ''}
      <div class="volby">${a.volby.map(v => `<button class="volba ${v.id === 'bojovat' ? 'nebezpecne' : ''}" data-volba="${v.id}"><span>${esc(v.text)}</span>${v.skill ? `<small>🎲 ${esc(v.skill)}${v.dc ? ` DC ${v.dc}` : ''} · šanca ${v.sance.ciastocny} %${v.pozn ? ` · ${esc(v.pozn)}` : ''}</small>` : v.pozn ? `<small>${esc(v.pozn)}</small>` : ''}</button>`).join('')}</div>
    </section>`;
  } else {
    const kStanici = c.stary || c.bod >= c.pocet;
    const hned = c.koniec <= c.zaciatok;   // cesta bez čakania – ďalej sa ide hneď
    stred = `<section class="karta prieskum-bezi cesta-chodza"><h3>🔦 ${kStanici ? `K stanici ${esc(c.nazov)}` : `K zastávke ${c.bod + 1} z ${c.pocet}`}</h3>
      <p class="slabe"><small>${kStanici ? 'Posledný kus tunela. Svetlo stanice už presvitá spredu.' : 'Kráčaš tmou. Čo ťa čaká pred tebou, uvidíš, až tam dôjdeš.'}${hned ? '' : ' Hru môžeš zavrieť – cesta beží ďalej.'}</small></p>
      ${hned ? '' : '<div class="odpocet" id="odpocet"></div>'}
      <button class="hlavne" id="cestaDalej" hidden>${kStanici ? '🚉 Vojsť na stanicu' : '🔦 Pozrieť sa, čo je predo mnou'}</button></section>`;
  }
  const zaznam = c.zaznam.length ? `<section class="karta"><h3>📓 Denník cesty</h3><ol class="zaznam">${c.zaznam.slice().reverse().map(z => `<li><i>${z.ikona}</i><span>${esc(z.text)}</span></li>`).join('')}</ol></section>` : '';
  obsah().innerHTML = `
    <section class="karta cesta-hlavicka">${banner(tunel, 'nizky')}
      <div class="cesta-titul"><small>Tunel · linka ${esc(c.linka || '?')} · nebezpečenstvo ${lebky(c.nebezpecenstvo)}</small><h2>${esc(c.znazov)} → ${esc(c.nazov)}</h2></div>
      ${trasaHtml}<div class="minimapa-ram">${minimapa}<button class="mapa-velka" data-otvor-mapu>⛶ Mapa</button></div>
    </section>
    ${stred}${zaznam}`;
  obsah().querySelectorAll('[data-otvor-mapu]').forEach(b => { b.onclick = () => otvorMapu(s); });
  // Miestnosť: ťuknutie na schránku vedľa seba = otvoriť, inak chôdza (server overí trasu a vráti kroky na animáciu).
  obsah().querySelectorAll('[data-mb]').forEach(b => { b.onclick = async () => {
    const [x, y] = b.dataset.mb.split(',').map(Number), g = c.aktualny.mriezka;
    const sch = b.dataset.schranka && g.schranky.find(v => v.id === Number(b.dataset.schranka));
    if (sch && sch.blizko && !sch.otvorena) return akcia('/cesta/miestnost', { akcia: 'otvor', id: sch.id }, r => r.sprava);
    let ciel = [x, y];
    if (sch || g.mapa[y][x] === 'x' || g.mapa[y][x] === '#') {
      // Na prekážku sa nedá – choď na najbližšie voľné políčko vedľa nej.
      const vedla = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a2, b2]) => ['.', 'D'].includes(g.mapa[b2]?.[a2]));
      if (!vedla.length) return;
      ciel = vedla.sort((p, q) => Math.abs(p[0] - g.hrac[0]) + Math.abs(p[1] - g.hrac[1]) - Math.abs(q[0] - g.hrac[0]) - Math.abs(q[1] - g.hrac[1]))[0];
    }
    obsah().querySelectorAll('[data-mb]').forEach(z => { z.disabled = true; });
    await akcia('/cesta/miestnost', { akcia: 'chod', x: ciel[0], y: ciel[1] }, r => (r.boj ? '⚔ Prepadli ťa!' : null));
  }; });
  // Stavanie vybavenia v úkryte.
  const prekresliCestu = () => { zobrazCestu(s); document.getElementById('vybavenieUkrytu')?.scrollIntoView({ block: 'nearest' }); };
  obsah().querySelectorAll('[data-kus-postav]').forEach(b => { b.onclick = () => { umiestnujem = { akcia: 'postav', kus: b.dataset.kusPostav }; prekresliCestu(); }; });
  obsah().querySelectorAll('[data-kus-presun]').forEach(b => { b.onclick = () => { umiestnujem = { akcia: 'presun', kus: b.dataset.kusPresun }; prekresliCestu(); }; });
  obsah().querySelectorAll('[data-uk-zrus]').forEach(b => { b.onclick = () => { umiestnujem = null; prekresliCestu(); }; });
  obsah().querySelectorAll('[data-kus-vylepsi]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/cesta/ukryt', { akcia: 'vylepsi', kus: b.dataset.kusVylepsi }, r => r.sprava); }; });
  obsah().querySelectorAll('[data-kus-zburat]').forEach(b => { b.onclick = () => {
    if (!b.dataset.potvrd) { b.dataset.potvrd = '1'; b.textContent = 'Naozaj? Suroviny sa nevrátia'; return; }
    akcia('/cesta/ukryt', { akcia: 'zburat', kus: b.dataset.kusZburat }, r => r.sprava);
  }; });
  obsah().querySelectorAll('[data-uk]').forEach(b => { b.onclick = () => {
    if (!umiestnujem) return;
    const [x, y] = b.dataset.uk.split(',').map(Number), u = umiestnujem;
    umiestnujem = null;
    akcia('/cesta/ukryt', { akcia: u.akcia, kus: u.kus, x, y }, r => r.sprava).then(r => { if (!r) zobrazCestu(s); });
  }; });
  obsah().querySelectorAll('[data-postav-ukryt]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/cesta/miestnost', { akcia: 'ukryt' }, r => r.sprava); }; });
  obsah().querySelectorAll('[data-skrysa]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/cesta/skrysa', { predmet: Number(b.dataset.skrysa), kam: b.dataset.kam, ...(b.dataset.n ? { mnozstvo: Number(b.dataset.n) } : {}) }, r => r.sprava); }; });
  obsah().querySelectorAll('[data-opustit-ukryt]').forEach(b => { b.onclick = () => {
    if (!b.dataset.potvrd) { b.dataset.potvrd = '1'; b.textContent = 'Naozaj opustiť? Ťukni znova'; return; }
    akcia('/cesta/volba', { volba: 'opustit' }, r => r.sprava);
  }; });
  obsah().querySelectorAll('[data-odist]').forEach(b => { b.onclick = () => { b.disabled = true; akcia('/cesta/miestnost', { akcia: 'odist' }, () => 'Pokračuješ v ceste.'); }; });
  obsah().querySelectorAll('[data-volba]').forEach(b => { b.onclick = () => {
    obsah().querySelectorAll('[data-volba]').forEach(x => { x.disabled = true; });
    akcia('/cesta/volba', { volba: b.dataset.volba }, r => (r.boj ? 'Boj!' : r.sprava || null));
  }; });
  const el = document.getElementById('odpocet'), btn = document.getElementById('cestaDalej');
  if (btn) btn.onclick = () => { btn.disabled = true; akcia('/cesta/dalej', {}, r => r.sprava || null); };
  const tik = () => {
    const p = podiel();
    const hotovo = document.getElementById('trHotovo'), ja = document.getElementById('trJa');
    if (hotovo) hotovo.style.width = `${p * 100}%`;
    if (ja) ja.style.left = `${p * 100}%`;
    const g = document.querySelector('#minimapa .mapa-hrac'), A = M.stanice[c.z], B = M.stanice[c.ciel];
    if (g) g.style.transform = `translate(${A.x + (B.x - A.x) * p}px, ${A.y + (B.y - A.y) * p}px)`;
    if (!el) { if (btn) btn.hidden = false; return; }
    const zostava = c.koniec - (Date.now() + rozdiel), celkom = c.koniec - c.zaciatok;
    el.innerHTML = zostava > 0 ? `<b>${formatCasu(zostava)}</b><div class="pruh"><span style="width:${100 - (zostava / celkom) * 100}%"></span></div>` : '<b>Si tam</b>';
    btn.hidden = zostava > 0;
    if (zostava <= 0) clearInterval(odpocet);
  };
  clearInterval(odpocet); tik();
  if (c.stav === 'prebieha') odpocet = setInterval(() => { if (!document.getElementById('trJa')) return clearInterval(odpocet); tik(); }, 1000);
}
