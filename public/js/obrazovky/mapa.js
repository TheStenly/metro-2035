// Veľká mapa metra (samostatná vrstva cez celú obrazovku s vlastným HUD).
//  - posúvanie ťahaním, približovanie kolieskom / dvoma prstami / tlačidlami,
//  - vrstvy: čo je na ktorej stanici (obchod, lekár, dielňa, sídlo frakcie, opustená, anomálie, domov),
//  - vlastné značky hráča (pridať, upraviť, zmazať – ukladá server, vidí ich len hráč),
//  - výber stanice: cesta na susednú, plán trasy na vzdialenú, na svojej stanici „Vstúpiť do stanice“ (prechádzka po mriežke),
//  - počas cesty tunelom ukazuje, kde práve si.
import { esc, formatCasu, hlaska } from '../ui.js';
import { akcia, prepni, stavHry } from '../main.js';
import { najdiTrasu, ulozTrasu, trasa } from './cesta.js';
import { nastavPohlad } from './stanica.js';

const VRSTVY = [['obchod', '🛒', 'Obchody'], ['lekar', '🩺', 'Lekári'], ['dielna', '🛠', 'Dielne'], ['frakcia', '⚑', 'Frakcie'], ['opustena', '🏚', 'Opustené'], ['anomalia', '☢', 'Anomálie'], ['znacky', '📍', 'Moje značky']];
let otvorena = false, kamera = null, vybrana = null, vybranaZnacka = null, pridavam = false, novaZnacka = null;
let filtre = (() => { try { return JSON.parse(localStorage.getItem('mapaFiltre')) || {}; } catch { return {}; } })();
const zapnuta = id => filtre[id] !== false;
const ulozFiltre = () => { try { localStorage.setItem('mapaFiltre', JSON.stringify(filtre)); } catch { /* nevadí */ } };
const vrstva = () => document.getElementById('mapaVrstva');

export function otvorMapu(s, naStanicu = null) {
  otvorena = true;
  const M = s.cesta.mapa, ja = M.stanice[s.stanica.id];
  kamera ||= { x: ja.x, y: ja.y, z: 1.6 };
  if (naStanicu) { const b = M.stanice[naStanicu]; kamera = { x: b.x, y: b.y, z: Math.max(kamera.z, 2.4) }; vybrana = naStanicu; }
  let el = vrstva();
  if (!el) { el = document.createElement('div'); el.id = 'mapaVrstva'; el.className = 'mapa-vrstva'; document.body.appendChild(el); }
  document.body.classList.add('mapa-otvorena');
  vykresliMapu(s);
}
export function zavriMapu() {
  otvorena = false; pridavam = false; novaZnacka = null;
  vrstva()?.remove();
  document.body.classList.remove('mapa-otvorena');
}
// Po každej zmene stavu (akcia) sa mapa prekreslí, ak je otvorená.
export function obnovMapu(s) { if (otvorena && s?.postava) vykresliMapu(s); }

// Kde je hráč: stanica, alebo bod v tuneli (podiel cesty).
function polohaHraca(s) {
  const c = s.cesta.aktivna, M = s.cesta.mapa;
  if (!c) return { ...M.stanice[s.stanica.id], tunel: null };
  const teraz = Date.now() + (s.cas - Date.now());
  const casti = (c.pocet || 0) + 1;
  const v = c.stav === 'prebieha' ? Math.max(0, Math.min(1, (teraz - c.zaciatok) / Math.max(1, c.koniec - c.zaciatok))) : 1;
  const k = c.stary ? v : (c.bod + v) / casti;
  const A = M.stanice[c.z], B = M.stanice[c.ciel];
  return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, tunel: c };
}

function vykresliMapu(s) {
  const el = vrstva();
  if (!el) return;
  const M = s.cesta.mapa, c = s.cesta.aktivna, poloha = polohaHraca(s);
  const susedia = new Set(c ? [] : s.cesta.spojenia.map(x => x.ciel));
  const plan = vybrana && !c && vybrana !== s.stanica.id ? najdiTrasu(M, s.stanica.id, vybrana) : null;
  const t = trasa(), planUlozeny = t && !c ? t.stanice : null;
  const prestup = id => M.linky.filter(l => l.stanice.includes(id)).length > 1;
  const linky = M.linky.map(l => `<polyline class="ml-tien" points="${l.stanice.map(id => `${M.stanice[id].x},${M.stanice[id].y}`).join(' ')}"/><polyline class="ml-linka" style="--l:${l.farba}" points="${l.stanice.map(id => `${M.stanice[id].x},${M.stanice[id].y}`).join(' ')}"/>`).join('');
  const cesty = [plan?.stanice, planUlozeny].filter(Boolean).map((z, i) => `<polyline class="ml-plan ${i ? 'ulozeny' : ''}" points="${z.map(id => `${M.stanice[id].x},${M.stanice[id].y}`).join(' ')}"/>`).join('');
  const stanice = Object.entries(M.stanice).map(([id, b]) => {
    const vr = (s.cesta.vrstvy[id] || []).filter(v => v.typ === 'domov' || zapnuta(v.typ));
    const tr = [id === s.stanica.id && !c ? 'ja' : '', susedia.has(id) ? 'sused' : '', id === vybrana ? 'vybrana' : '', prestup(id) ? 'prestup' : '', vr.some(v => v.typ === 'opustena') ? 'opustena' : ''].join(' ');
    const smer = b.popis === 'r' && b.x > M.sirka - 140 ? 'l' : b.popis;
    const popis = smer === 'u' ? `<text x="${b.x + 6}" y="${b.y - 9}" transform="rotate(-35 ${b.x + 6} ${b.y - 9})">${esc(b.nazov)}</text>`
      : smer === 'd' ? `<text x="${b.x + 6}" y="${b.y + 16}" transform="rotate(35 ${b.x + 6} ${b.y + 16})">${esc(b.nazov)}</text>`
      : `<text x="${smer === 'l' ? b.x - 10 : b.x + 10}" y="${b.y + 4}" text-anchor="${smer === 'l' ? 'end' : 'start'}">${esc(b.nazov)}</text>`;
    const odznaky = vr.length ? `<g class="ml-odznaky">${vr.slice(0, 5).map((v, i) => `<text class="ml-odznak" x="${b.x - 8 + i * 9}" y="${b.y - 12}" font-size="8">${v.ikona}</text>`).join('')}</g>` : '';
    return `<g class="ml-st ${tr}" data-st="${id}"><circle class="zasah" cx="${b.x}" cy="${b.y}" r="15"/><circle class="bod" cx="${b.x}" cy="${b.y}" r="${prestup(id) ? 7 : 5}"/>${popis}${odznaky}</g>`;
  }).join('');
  const znacky = zapnuta('znacky') ? s.cesta.znacky.map(z => `<g class="ml-znacka ${vybranaZnacka === z.id ? 'vybrana' : ''}" data-znacka="${z.id}" transform="translate(${z.x} ${z.y})"><path d="M0 0 C-7 -9 -9 -13 -9 -17 A9 9 0 1 1 9 -17 C9 -13 7 -9 0 0Z"/><text y="-13" text-anchor="middle">${esc(z.ikona)}</text></g>`).join('') : '';
  const nova = novaZnacka ? `<g class="ml-znacka nova" transform="translate(${novaZnacka.x} ${novaZnacka.y})"><path d="M0 0 C-7 -9 -9 -13 -9 -17 A9 9 0 1 1 9 -17 C9 -13 7 -9 0 0Z"/><text y="-13" text-anchor="middle">${esc(novaZnacka.ikona)}</text></g>` : '';
  // Úkryty hráča: v strede úseku tunela.
  const ukryty = (s.cesta.ukryty || []).map(u => { const A = M.stanice[u.z], B = M.stanice[u.do]; return A && B ? `<g class="ml-ukryt" transform="translate(${(A.x + B.x) / 2} ${(A.y + B.y) / 2})"><title>${esc(u.nazov)} (tvoj úkryt, úroveň ${u.uroven})</title><circle r="10"/><text y="4" text-anchor="middle">${u.ikona}</text></g>` : ''; }).join('');
  const hrac = `<g class="ml-hrac" transform="translate(${poloha.x} ${poloha.y})"><circle r="14" class="aura"/><circle r="6"/></g>`;

  // Spodný panel: vybraná stanica / značka / nová značka.
  let panel = '';
  if (novaZnacka) {
    panel = `<div class="mapa-panel"><h4>📍 Nová značka</h4>
      <div class="ikony-znaciek">${s.cesta.ikonyZnaciek.map(i => `<button class="${novaZnacka.ikona === i ? 'aktivna' : ''}" data-nova-ikona="${i}">${i}</button>`).join('')}</div>
      <input id="znackaText" maxlength="80" placeholder="Poznámka (napr. hniezdo potkanov, skrýša)" value="${esc(novaZnacka.text || '')}">
      <div class="tlacidla"><button class="hlavne" data-uloz-znacku>Uložiť značku</button><button class="vedlajsie" data-zrus-znacku>Zrušiť</button></div></div>`;
  } else if (vybranaZnacka) {
    const z = s.cesta.znacky.find(x => x.id === vybranaZnacka);
    if (z) panel = `<div class="mapa-panel"><h4>${esc(z.ikona)} ${esc(z.text || 'Značka')}</h4>
      <div class="ikony-znaciek">${s.cesta.ikonyZnaciek.map(i => `<button class="${z.ikona === i ? 'aktivna' : ''}" data-zmen-ikonu="${i}">${i}</button>`).join('')}</div>
      <input id="znackaText" maxlength="80" value="${esc(z.text)}" placeholder="Poznámka">
      <div class="tlacidla"><button class="hlavne" data-uprav-znacku="${z.id}">Uložiť</button><button class="nebezpecne" data-zmaz-znacku="${z.id}">🗑 Zmazať</button></div></div>`;
  } else if (vybrana) {
    const b = M.stanice[vybrana], vr = s.cesta.vrstvy[vybrana] || [], sused = !c && s.cesta.spojenia.find(x => x.ciel === vybrana);
    const jaTu = vybrana === s.stanica.id && !c;
    panel = `<div class="mapa-panel"><h4>${esc(b.nazov)} <small>${M.linky.filter(l => l.stanice.includes(vybrana)).map(l => `<span class="ml-linka-znak" style="--l:${l.farba}">${l.id}</span>`).join('')}</small></h4>
      ${vr.length ? `<ul class="ml-info">${vr.map(v => `<li><i>${v.ikona}</i>${esc(v.text)}</li>`).join('')}</ul>` : '<p class="slabe"><small>O tejto stanici nič nevieš.</small></p>'}
      ${jaTu ? '<button class="hlavne" data-vstup>🧭 Vstúpiť do stanice</button>'
        : c ? '<p class="slabe"><small>Práve cestuješ tunelom.</small></p>'
        : sused ? `<p><small>${esc(sused.popis)} · ${formatCasu(sused.trvanieMs)} · nebezpečenstvo ${'☠'.repeat(sused.nebezpecenstvo)}${sused.poplatok ? ` · povolenka ${sused.poplatok} 💰` : ''}${sused.vstupne ? ` · vstupné ${sused.vstupne} 💰` : ''}</small></p><button class="hlavne" data-ist="${vybrana}">🚇 Vyraziť sem</button>`
        : plan ? `<p><small>${plan.stanice.length - 1} úsekov · cez ${plan.stanice.slice(1, -1).map(id => esc(M.stanice[id].nazov)).join(' → ')}</small></p><button class="hlavne" data-planuj="${vybrana}">🧭 Naplánovať trasu a vyraziť</button>`
        : '<p class="slabe">Sem sa nedostaneš.</p>'}
      <button class="vedlajsie maly" data-znacka-tu="${vybrana}">📍 Označiť pri stanici</button></div>`;
  }

  const kde = c ? `🚇 Tunel ${esc(c.znazov)} → ${esc(c.nazov)}${c.stary ? '' : ` · úsek ${Math.min(c.bod + 1, c.pocet + 1)}/${c.pocet + 1}`}` : `📍 ${esc(M.stanice[s.stanica.id].nazov)}`;
  el.innerHTML = `
    <div class="mapa-hud-hore">
      <div class="mapa-titul"><b>🗺 Mapa metra</b><small>${kde}${planUlozeny ? ` · trasa do ${esc(M.stanice[t.ciel].nazov)}` : ''}</small></div>
      <button class="mapa-zavri" data-zavri-mapu aria-label="Zavrieť mapu">✕</button>
    </div>
    <div class="mapa-filtre">${VRSTVY.map(([id, ik, n]) => `<button class="mapa-filter ${zapnuta(id) ? 'zap' : ''}" data-filter="${id}" title="${n}">${ik}<span>${n}</span></button>`).join('')}</div>
    <div class="mapa-plocha ${pridavam ? 'pridavam' : ''} zoom-${kamera.z >= 2.2 ? 'blizko' : kamera.z >= 1.4 ? 'stred' : 'daleko'}" id="mapaPlocha">
      <svg id="mapaSvg" xmlns="http://www.w3.org/2000/svg">
        <defs><pattern id="mm" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="rgba(229,222,208,0.04)" stroke-width="1"/></pattern>
          <radialGradient id="mv"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient></defs>
        <rect x="-500" y="-500" width="${M.sirka + 1000}" height="${M.vyska + 1000}" fill="url(#mm)"/>
        <text class="ml-rieka" x="420" y="330" transform="rotate(-62 420 330)">V L T A V A</text>
        ${linky}${cesty}${ukryty}${stanice}${znacky}${nova}${hrac}
      </svg>
    </div>
    <div class="mapa-hud-dole">
      <div class="mapa-ovladanie">
        <button data-zoom="1.4" aria-label="Priblížiť">＋</button><button data-zoom="0.7" aria-label="Oddialiť">－</button>
        <button data-ja aria-label="Kde som">⌖</button>
        <button class="${pridavam ? 'aktivna' : ''}" data-pridavam title="Pridať značku ťuknutím na mapu">📍${pridavam ? ' Ťukni na mapu' : ''}</button>
      </div>
      <div class="mapa-legenda-mini"><span class="lg ja"></span>ty <span class="lg sused"></span>susedia <span class="lg plan"></span>trasa · ${s.cesta.znacky.length} značiek</div>
      ${panel}
    </div>`;
  nastavKameru(M);
  napoj(s);
}

// Kamera → viewBox (zachová pomer strán plochy).
function nastavKameru(M) {
  const svg = document.getElementById('mapaSvg'), pl = document.getElementById('mapaPlocha');
  if (!svg || !pl) return;
  const w = pl.clientWidth || 360, h = pl.clientHeight || 600, pomer = w / h;
  kamera.z = Math.max(0.7, Math.min(6, kamera.z));
  // Pri priblížení 1 sa zmestí celá mapa; väčšie z = bližšie.
  const sirka = (pomer >= M.sirka / M.vyska ? M.vyska * 1.1 * pomer : M.sirka * 1.05) / kamera.z;
  const vyska = sirka * (h / w);
  kamera.x = Math.max(-100, Math.min(M.sirka + 100, kamera.x));
  kamera.y = Math.max(-100, Math.min(M.vyska + 100, kamera.y));
  svg.setAttribute('viewBox', `${kamera.x - sirka / 2} ${kamera.y - vyska / 2} ${sirka} ${vyska}`);
  pl.classList.toggle('zoom-blizko', kamera.z >= 2.2);
  pl.classList.toggle('zoom-stred', kamera.z >= 1.4 && kamera.z < 2.2);
  pl.classList.toggle('zoom-daleko', kamera.z < 1.4);
}
// Bod obrazovky → súradnice mapy.
function naMapu(e) {
  const svg = document.getElementById('mapaSvg'), pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

function napoj(s) {
  const el = vrstva(), M = s.cesta.mapa, pl = document.getElementById('mapaPlocha');
  const q = sel => el.querySelectorAll(sel);
  const prekresli = () => vykresliMapu(stavHry());
  q('[data-zavri-mapu]').forEach(b => { b.onclick = zavriMapu; });
  q('[data-filter]').forEach(b => { b.onclick = () => { filtre[b.dataset.filter] = !zapnuta(b.dataset.filter); ulozFiltre(); prekresli(); }; });
  q('[data-zoom]').forEach(b => { b.onclick = () => { kamera.z *= Number(b.dataset.zoom); nastavKameru(M); }; });
  q('[data-ja]').forEach(b => { b.onclick = () => { const p = polohaHraca(s); kamera = { x: p.x, y: p.y, z: Math.max(kamera.z, 2.4) }; nastavKameru(M); }; });
  q('[data-pridavam]').forEach(b => { b.onclick = () => { pridavam = !pridavam; novaZnacka = null; vybrana = null; vybranaZnacka = null; prekresli(); }; });
  q('[data-vstup]').forEach(b => { b.onclick = () => { nastavPohlad('mriezka'); zavriMapu(); prepni('stanica'); }; });
  q('[data-ist]').forEach(b => { b.onclick = () => { b.disabled = true; const ciel = b.dataset.ist; vybrana = null; akcia('/cesta/zacni', { ciel }, r => r.sprava).then(r => { if (r?.ok) zavriMapu(); }); }; });
  q('[data-planuj]').forEach(b => { b.onclick = () => {
    const p = najdiTrasu(M, s.stanica.id, b.dataset.planuj);
    if (!p) return;
    ulozTrasu({ ciel: b.dataset.planuj, stanice: p.stanice });
    b.disabled = true; vybrana = null;
    akcia('/cesta/zacni', { ciel: p.stanice[1] }, r => r.sprava).then(r => { if (r?.ok) zavriMapu(); });
  }; });
  q('[data-znacka-tu]').forEach(b => { b.onclick = () => { const st = M.stanice[b.dataset.znackaTu]; novaZnacka = { x: st.x + 14, y: st.y - 14, ikona: '📍', text: st.nazov }; vybrana = null; prekresli(); }; });
  q('[data-nova-ikona]').forEach(b => { b.onclick = () => { novaZnacka.text = document.getElementById('znackaText').value; novaZnacka.ikona = b.dataset.novaIkona; prekresli(); }; });
  q('[data-zrus-znacku]').forEach(b => { b.onclick = () => { novaZnacka = null; prekresli(); }; });
  q('[data-uloz-znacku]').forEach(b => { b.onclick = () => {
    const z = { ...novaZnacka, text: document.getElementById('znackaText').value };
    novaZnacka = null; pridavam = false;
    akcia('/mapa/znacka', z, r => r.sprava);
  }; });
  q('[data-zmen-ikonu]').forEach(b => { b.onclick = () => akcia('/mapa/znacka/uprav', { id: vybranaZnacka, ikona: b.dataset.zmenIkonu, text: document.getElementById('znackaText').value }, r => r.sprava); });
  q('[data-uprav-znacku]').forEach(b => { b.onclick = () => akcia('/mapa/znacka/uprav', { id: Number(b.dataset.upravZnacku), text: document.getElementById('znackaText').value }, r => r.sprava); });
  q('[data-zmaz-znacku]').forEach(b => { b.onclick = () => {
    if (!b.dataset.potvrd) { b.dataset.potvrd = '1'; b.textContent = '🗑 Naozaj zmazať?'; return; }
    const id = Number(b.dataset.zmazZnacku); vybranaZnacka = null;
    akcia('/mapa/znacka/zmaz', { id }, r => r.sprava);
  }; });

  // Posúvanie a približovanie (myš, dotyk, koliesko). Krátke ťuknutie = výber.
  const body = new Map();
  let start = null, posunute = false, pinch = null;
  pl.onpointerdown = e => {
    pl.setPointerCapture(e.pointerId);
    body.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (body.size === 1) { start = { x: e.clientX, y: e.clientY, kx: kamera.x, ky: kamera.y, ciel: e.target }; posunute = false; }
    if (body.size === 2) { const [a, b] = [...body.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: kamera.z }; }
  };
  pl.onpointermove = e => {
    if (!body.has(e.pointerId)) return;
    body.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const svg = document.getElementById('mapaSvg'), mer = svg.viewBox.baseVal.width / pl.clientWidth;
    if (body.size === 2 && pinch) {
      const [a, b] = [...body.values()];
      kamera.z = pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d);
      posunute = true; nastavKameru(M); return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 6) posunute = true;
    if (posunute) { kamera.x = start.kx - dx * mer; kamera.y = start.ky - dy * mer; nastavKameru(M); }
  };
  pl.onpointerup = pl.onpointercancel = e => {
    body.delete(e.pointerId);
    if (body.size < 2) pinch = null;
    if (body.size || !start) return;
    const ciel = start.ciel; start = null;
    if (posunute) { prekresliPodlaZoomu(); return; }
    // Ťuknutie
    const zn = ciel.closest?.('[data-znacka]'), st = ciel.closest?.('[data-st]');
    if (pridavam && !zn) { const b = naMapu(e); novaZnacka = { x: Math.round(b.x), y: Math.round(b.y), ikona: '📍', text: '' }; pridavam = false; prekresli(); return; }
    if (zn) { vybranaZnacka = Number(zn.dataset.znacka); vybrana = null; novaZnacka = null; prekresli(); return; }
    if (st) {
      const id = st.dataset.st;
      // Druhé ťuknutie na vlastnú stanicu pri veľkom priblížení = vstup do stanice.
      if (id === vybrana && id === s.stanica.id && !s.cesta.aktivna && kamera.z >= 3) { nastavPohlad('mriezka'); zavriMapu(); prepni('stanica'); return; }
      vybrana = vybrana === id ? null : id; vybranaZnacka = null; novaZnacka = null;
      if (vybrana) { const b = M.stanice[id]; kamera.x = b.x; kamera.y = b.y; }
      prekresli(); return;
    }
    if (vybrana || vybranaZnacka) { vybrana = null; vybranaZnacka = null; prekresli(); }
  };
  let zoomCasovac;
  const prekresliPodlaZoomu = () => { clearTimeout(zoomCasovac); zoomCasovac = setTimeout(() => { if (otvorena) prekresli(); }, 250); };
  pl.onwheel = e => {
    e.preventDefault();
    const pred = naMapu(e);
    kamera.z *= e.deltaY < 0 ? 1.15 : 1 / 1.15;
    nastavKameru(M);
    const po = naMapu(e);
    kamera.x += pred.x - po.x; kamera.y += pred.y - po.y;
    nastavKameru(M);
    prekresliPodlaZoomu();
  };
  if (pridavam) hlaska('Ťukni na miesto na mape, kam chceš značku.');
}
addEventListener('resize', () => { if (otvorena) vykresliMapu(stavHry()); });
addEventListener('keydown', e => { if (otvorena && e.key === 'Escape') zavriMapu(); });
