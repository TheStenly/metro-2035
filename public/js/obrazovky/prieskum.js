// Prieskum okolia stanice: výber miesta a dĺžky, výprava na ťahovej mape, výsledok.
// (Starý časovaný prieskum – odpočet a udalosť – ostáva len pre výpravy rozbehnuté pred zmenou.)
import { obsah, esc, formatCasu, obr, obrUrl, obrUrlZ, banner, pruh } from '../ui.js';
import { akcia, obnov } from '../main.js';

let odpocet;
let zvoleneMiesto = '';   // '' = kamkoľvek (náhodne podľa váh)
const VYSLEDOK = { kritickyUspech: 'Kritický úspech!', uspech: 'Úspech', ciastocny: 'Čiastočný úspech', neuspech: 'Neúspech', kritickyNeuspech: 'Kritický neúspech!' };
const hodText = h => `k20: ${h.k20} ${h.bonus >= 0 ? '+' : '−'} ${Math.abs(h.bonus)} = ${h.spolu} vs ${h.dc} → ${VYSLEDOK[h.vysledok]}`;

// Popis anomálnej zóny na karte miesta.
function anomaliaInfo(a) {
  return `${obrUrl('zony', a.id) ? `<img class="miesto-obr" src="${obrUrl('zony', a.id)}" alt="" loading="lazy">` : ''}<small class="anomalia-info">${a.povrch ? '🏚️ Povrch' : '🕳️ Podzemie'} · nebezpečnosť <span class="nebezpecnost">${'☠'.repeat(a.nebezpecnost)}</span> · ☢ ${a.radiacia}
    <br>${a.anomalie.map(x => `${obr('anomalie', x.id, x.ikona)} ${esc(x.nazov)}`).join(', ')}
    <br>${a.zatvorena ? '<b class="varovanie">🌩 Zúri radiačná búrka – na povrch sa teraz nedá.</b>' : a.detektor ? `📡 ${esc(a.detektor)}: ${a.signaly ? `${a.signaly} signál(y) artefaktov` : 'žiadny signál'}` : 'Bez detektora nájdeš len bežné artefakty.'}
    <br>${esc(a.popis)}</small>`;
}

// ---------- Kamera mapy výpravy: posúvanie (ťahanie), približovanie (dva prsty, koliesko, tlačidlá) ----------
// Stav kamery prežije prekreslenie obrazovky. Po pohybe hráča sa kamera presunie na neho.
const T = 32;   // veľkosť políčka v px pri priblížení 1
let kamera = null;   // { kluc, x, y, z, ja }
function napojKameru(v) {
  const okno = document.getElementById('vpOkno'), mapa = document.getElementById('vpMapa');
  if (!okno || !mapa) return;
  const W = okno.clientWidth, H = okno.clientHeight, mw = v.sirka * T, mh = v.vyska * T;
  const minZ = Math.min(1, W / mw, H / mh), maxZ = 2.2;
  const kluc = `${v.miesto}|${v.sirka}x${v.vyska}|${v.vchod}`;
  // Udrží mapu v okne (dá sa ísť kúsok za okraj, ale nie úplne preč).
  const obmedz = () => {
    const sw = mw * kamera.z, sh = mh * kamera.z, okrajX = W * 0.4, okrajY = H * 0.4;
    kamera.x = sw + 2 * okrajX < W ? (W - sw) / 2 : Math.min(okrajX, Math.max(W - sw - okrajX, kamera.x));
    kamera.y = sh + 2 * okrajY < H ? (H - sh) / 2 : Math.min(okrajY, Math.max(H - sh - okrajY, kamera.y));
  };
  const aplikuj = () => { obmedz(); mapa.style.transform = `translate(${kamera.x}px, ${kamera.y}px) scale(${kamera.z})`; };
  const naHraca = () => { kamera.x = W / 2 - (v.hrac[0] + 0.5) * T * kamera.z; kamera.y = H / 2 - (v.hrac[1] + 0.5) * T * kamera.z; };
  const zoom = (nz, cx = W / 2, cy = H / 2) => {
    nz = Math.max(minZ, Math.min(maxZ, nz));
    kamera.x = cx - (cx - kamera.x) * (nz / kamera.z); kamera.y = cy - (cy - kamera.y) * (nz / kamera.z); kamera.z = nz;
  };
  if (!kamera || kamera.kluc !== kluc) kamera = { kluc, x: 0, y: 0, z: Math.max(minZ, Math.min(1, W / (11 * T))), ja: null };
  if (kamera.ja !== `${v.hrac}`) { kamera.ja = `${v.hrac}`; naHraca(); }   // hráč sa pohol → kamera za ním
  aplikuj();
  okno.querySelectorAll('[data-zoom]').forEach(b => { b.onclick = e => { e.stopPropagation();
    const z = b.dataset.zoom;
    if (z === 'ja') naHraca();
    else if (z === 'cela') { kamera.z = minZ; kamera.x = (W - mw * minZ) / 2; kamera.y = (H - mh * minZ) / 2; }
    else zoom(kamera.z * Number(z));
    aplikuj(); }; });
  // Ťahanie a dva prsty (pointer events). Ťuk bez posunu ostane obyčajným ťuknutím na políčko.
  const prsty = new Map();
  let posunute = false, start = null;
  okno.onpointerdown = e => { if (e.target.closest('.vp-zoom')) return; prsty.set(e.pointerId, [e.clientX, e.clientY]); if (prsty.size === 1) { posunute = false; start = [e.clientX, e.clientY, kamera.x, kamera.y]; } };
  okno.onpointermove = e => {
    if (!prsty.has(e.pointerId)) return;
    const pred = prsty.get(e.pointerId);
    prsty.set(e.pointerId, [e.clientX, e.clientY]);
    const r = okno.getBoundingClientRect();
    if (prsty.size === 2) {
      const [a, b] = [...prsty.values()], ina = [...prsty.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(pred[0] - ina[0], pred[1] - ina[1]), d1 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d0 > 0) zoom(kamera.z * d1 / d0, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      posunute = true;
    } else if (start) {
      const dx = e.clientX - start[0], dy = e.clientY - start[1];
      if (!posunute && Math.hypot(dx, dy) < 8) return;
      posunute = true;
      kamera.x = start[2] + dx; kamera.y = start[3] + dy;
    }
    aplikuj();
  };
  const koniec = e => { prsty.delete(e.pointerId); if (prsty.size === 1) { const [p] = prsty.values(); start = [p[0], p[1], kamera.x, kamera.y]; } if (!prsty.size) start = null; };
  okno.onpointerup = koniec; okno.onpointercancel = koniec; okno.onpointerleave = e => { if (e.pointerType === 'mouse') koniec(e); };
  // Po posúvaní nesmie ťuknutie spustiť pohyb na políčko.
  okno.addEventListener('click', e => { if (posunute && !e.target.closest('.vp-zoom')) { e.stopPropagation(); e.preventDefault(); posunute = false; } }, true);
  okno.onwheel = e => { e.preventDefault(); const r = okno.getBoundingClientRect(); zoom(kamera.z * (e.deltaY < 0 ? 1.15 : 0.87), e.clientX - r.left, e.clientY - r.top); aplikuj(); };
}

// ---------- Výprava na ťahovej mape ----------
const PASMA = ['blízko', 'stredne', 'ďaleko'];
const KOD = { '#': 'stena', '.': 'podlaha', 'k': 'prekazka', 'D': 'vchod', '?': 'hmla', '~': 'voda', 'a': 'anomalia', '!': 'udalost' };
const KRYT = ['bez krytu', 'čiastočný kryt (−2)', 'dobrý kryt (−5)'];
let ciel = null;

function zobrazVypravu(s) {
  const v = s.prieskum.vyprava, b = v.boj, boj = v.rezim === 'boj';
  const viditelne = new Set(v.vidno), dosah = new Set(v.dosah.map(([x, y]) => `${x},${y}`));
  const nepr = Object.fromEntries(v.nepriatelia.map(n => [`${n.x},${n.y}`, n]));
  const sch = Object.fromEntries(v.schranky.map(x => [`${x.x},${x.y}`, x]));
  if (!v.nepriatelia.some(n => n.uid === ciel)) ciel = (v.nepriatelia.filter(n => !n.spi)[0] || v.nepriatelia[0])?.uid ?? null;
  const c = v.nepriatelia.find(n => n.uid === ciel);
  const ab = n => b.ab >= n;
  const mod = b.strelna && c ? b.strelna.mody[c.pasmo] : null;
  const strelba = !!(b.strelna && c && c.dostrel && mod !== null && b.strelna.zasobnik > 0);
  // Mriežka: hmla (nevidené), pamäť (videné, ale teraz nie), dosah (kam dôjdeš), nepriatelia, schránky.
  const bunky = v.mapa.map((r, y) => [...r].map((z, x) => {
    const k = `${x},${y}`, n = nepr[k], sc = sch[k], ja = v.hrac[0] === x && v.hrac[1] === y;
    const pamat = z !== '?' && !viditelne.has(y * v.sirka + x);
    const trieda = ['mb', `mb-${KOD[z] || 'hmla'}`, pamat ? 'pamat' : '', dosah.has(k) && !n ? 'dosah' : '', n ? `nepr ${n.spi ? 'spi' : ''} ${n.uid === ciel ? 'ciel' : ''}` : '', sc ? `schranka ${sc.otvorena ? 'otvorena' : ''} ${sc.blizko && !sc.otvorena ? 'blizko' : ''}` : ''].join(' ');
    const vnutro = ja ? `<i class="mb-ja"></i>${b.obrana ? '<b class="mb-stav">✋</b>' : ''}`
      : n ? `<span class="mb-nepr">${obr('nepriatelia', n.id, esc(n.ikona), 'obr-ikona')}</span>${n.spi ? '<b class="mb-zz">z</b>' : ''}<i class="mb-hp" style="width:${Math.max(0, n.hp / n.max) * 100}%"></i>`
      : sc ? `<span>${sc.otvorena ? '·' : esc(sc.ikona)}</span>`
      : z === 'D' ? '<span>🚪</span>' : z === '!' ? '<span>❗</span>' : z === 'a' ? '<span>☢</span>' : '';
    return `<button class="${trieda}" data-vp="${x},${y}" ${n ? `data-nepr="${n.uid}" title="${esc(n.nazov)}"` : sc ? `data-sch="${sc.id}" title="${esc(sc.nazov)}"` : ''}>${vnutro}</button>`;
  }).join('')).join('');
  const tl = (typ, text, podmienka, cena, extra = '') => `<button class="akcia" data-va="${typ}" ${extra} ${podmienka && ab(cena) ? '' : 'disabled'}><span>${text}</span><small>${cena} AB</small></button>`;
  const udalost = v.udalost ? `<section class="karta udalost vp-udalost">${banner(obrUrl('udalosti', v.udalost.id))}<h3>❗ ${esc(v.udalost.nazov)}</h3><p class="pribeh">${esc(v.udalost.text)}</p>
    <div class="volby">${v.udalost.volby.map(x => `<button class="volba ${x.skill ? '' : 'vedlajsie'}" data-vvolba="${x.index}"><span>${esc(x.text)}</span>
      ${x.skill ? `<small>🎲 ${esc(x.skill)} · DC ${x.dc} · úspech ${x.sance.uspech} %</small>` : ''}</button>`).join('')}</div></section>` : '';
  obsah().innerHTML = `${udalost}
    <section class="karta vyprava ${boj ? 'v-boji' : ''}">
      <div class="vp-hore"><div><small class="slabe">Výprava</small><h3>🔦 ${esc(v.miesto)}</h3></div>
        <div class="vp-stav">${boj ? `<b class="vp-rezim boj">⚔ Boj · kolo ${b.kolo}</b>` : '<b class="vp-rezim">🌑 Ticho</b>'}
          ${boj ? `<span class="ab" title="Akčné body">${'●'.repeat(b.ab)}${'○'.repeat(Math.max(0, b.maxAb - b.ab))}</span><span class="vp-pohyb" title="Pohyb za ťah podľa zručnosti ${esc(v.pohybSkill)}">👣 ${v.pohyb}/${v.maxPohyb}</span>` : `<span class="vp-pohyb" title="Pohyb za ťah v boji podľa zručnosti ${esc(v.pohybSkill)}">👣 ${v.maxPohyb}/ťah</span>`}</div></div>
      <div class="vp-ja">${pruh(b.zivoty, b.maxZivoty, 'hp')}
        <small>🛡 ${b.obranaHraca}${b.obrana ? ' +3' : ''}${b.krvacanie ? ' · 🩸 krvácaš' : ''}${b.pasca ? ' · 🪤 pasca' : ''} · ${b.strelna ? `🔫 ${b.strelna.zasobnik}/${b.strelna.max} (${b.strelna.vBatohu})` : '🔫 —'} · 🔪 ${esc(b.chladna || 'päste')}</small></div>
      <div class="vp-okno" id="vpOkno">
        <div class="miestnost vp-mapa" id="vpMapa" style="--w:${v.sirka};--h:${v.vyska}">${bunky}</div>
        <div class="vp-zoom"><button data-zoom="1.25" aria-label="Priblížiť">+</button><button data-zoom="0.8" aria-label="Oddialiť">−</button><button data-zoom="cela" aria-label="Celá mapa">▣</button><button data-zoom="ja" aria-label="Na mňa">⌖</button></div>
      </div>
      ${c ? `<div class="ciel-info">🎯 <b>${esc(c.nazov)}</b> ${pruh(Math.max(0, c.hp), c.max, 'hp maly')} <small>${c.spi ? '💤 spí (+2 k útoku) · ' : ''}${c.vzdialenost} pol. (${PASMA[c.pasmo]}) · ${KRYT[c.kryt]}${b.strelna ? ` · ${!c.dostrel ? 'priďaleko' : mod === null ? 'zbraň sem nedostrelí' : `streľba ${mod >= 0 ? '+' : ''}${mod}`}` : ''}</small></div>`
        : `<p class="slabe vp-tip"><small>${boj ? 'Nikoho nevidíš. Presuň sa alebo ukonči ťah.' : 'Ťukni na políčko a choď. Nepriateľ ťa zbadá, keď ťa uvidí – potom sa hrá na ťahy.'}</small></p>`}
      <div class="akcie">
        ${tl('strela', '🔫 Výstrel', strelba, 1)}
        ${tl('mierena', '🎯 Mierený (+3)', strelba, 2)}
        ${tl('zblizka', '🔪 Zblízka', c && c.vzdialenost <= 1, 1)}
        ${tl('prebit', '🔄 Prebiť', b.strelna && b.strelna.zasobnik < b.strelna.max && b.strelna.vBatohu > 0, 1)}
        ${boj ? tl('obrana', '✋ Obrana (+3)', !b.obrana, 1) : ''}
        ${b.schopnosti.map(x => tl('schopnost', `✦ ${esc(x.nazov)}${x.cooldown ? ` (${x.cooldown})` : ''}`, !x.cooldown && (['pasca', 'liecenie', 'stit', 'neviditelnost', 'cas', 'pritiahni', 'faza', 'hora', 'vyboj', 'odhod'].includes(x.typ) || (['potlacenie', 'presna'].includes(x.typ) && strelba)), x.ab, `data-schopnost="${x.id}"`)).join('')}
        ${b.lieky.map(l => tl('liek', `${esc(l.ikona)} ${esc(l.nazov)} ×${l.mnozstvo}`, true, 1, `data-predmet="${l.id}"`)).join('')}
      </div>
      <div class="akcie-dole">
        ${boj ? '<button class="hlavne" data-va="koniec">⏭ Koniec ťahu</button>' : ''}
        <button class="${v.pri.vchod && !boj ? 'hlavne' : 'vedlajsie'}" data-va="odist" ${v.pri.vchod ? '' : 'disabled'}>🚪 ${v.pri.vchod ? (boj ? 'Utiecť von' : 'Odísť s korisťou') : 'Odísť (vráť sa k 🚪)'}</button>
      </div>
      <p class="vp-korist"><small>🎒 Nájdené: ${v.korist.nalezy} · 💰 ${v.korist.naboje} · ⭐ ${v.korist.xp} XP${v.korist.zabitych ? ` · ☠ ${v.korist.zabitych}` : ''} <span class="slabe">– do batohu pri odchode</span></small></p>
      <details class="vp-legenda"><summary>Ako sa hrá</summary><small>Kým ťa nikto nevidí, chodíš voľne. Keď ťa zbadajú, hrá sa na ťahy: ${v.maxPohyb} políčok pohybu (podľa zručnosti ${esc(v.pohybSkill)}) a ${b.maxAb} akčné body, potom idú nepriatelia. Mapu posúvaš prstom, približuješ dvoma prstami (na PC kolieskom) alebo tlačidlami + −. Prekážky ▣ dávajú kryt proti streľbe, steny blokujú výhľad. Výstrel zobudí okolie. ☢ = anomália (zraní a ožiari). 📦 prehľadáš, keď stojíš vedľa. Domov sa vrátiš len cez vchod 🚪 – ak padneš, polovica koristi ostane tu.</small></details>
      <div class="log">${b.log.slice().reverse().map(t => `<p>${esc(t)}</p>`).join('')}</div>
    </section>`;
  napojKameru(v);
  const posli = (telo, text) => akcia('/prieskum/akcia', telo, r => (r?.prehra ? '☠ Padol si. Niekto ťa dovliekol späť.' : typeof text === 'function' ? text(r) : text));
  const zamkni = () => obsah().querySelectorAll('.vyprava button').forEach(x => { x.disabled = true; });
  obsah().querySelectorAll('[data-vvolba]').forEach(el => { el.onclick = () => { zamkni(); posli({ typ: 'volba', volba: Number(el.dataset.vvolba) }); }; });
  obsah().querySelectorAll('[data-vp]').forEach(el => { el.onclick = () => {
    if (v.udalost) return;
    const [x, y] = el.dataset.vp.split(',').map(Number);
    if (el.dataset.nepr) { ciel = Number(el.dataset.nepr); return zobrazVypravu(s); }
    const sc = el.dataset.sch && v.schranky.find(q => q.id === Number(el.dataset.sch));
    if (sc && sc.blizko && !sc.otvorena) { zamkni(); return posli({ typ: 'prehladat', id: sc.id }); }
    let k = [x, y];
    if (sc || ['#', 'k', '?'].includes(v.mapa[y][x])) {
      // Na prekážku sa nedá – choď na najbližšie voľné políčko vedľa nej, kam dôjdeš.
      const vedla = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a2, b2]) => dosah.has(`${a2},${b2}`));
      if (!vedla.length) return;
      k = vedla.sort((p, q) => Math.abs(p[0] - v.hrac[0]) + Math.abs(p[1] - v.hrac[1]) - Math.abs(q[0] - v.hrac[0]) - Math.abs(q[1] - v.hrac[1]))[0];
    } else if (!dosah.has(`${x},${y}`)) return;
    zamkni();
    posli({ typ: 'chod', x: k[0], y: k[1] }, r => (r?.udalost ? '❗ Niečo tu je…' : null));
  }; });
  obsah().querySelectorAll('[data-va]').forEach(el => { el.onclick = () => {
    const typ = el.dataset.va;
    if (typ === 'odist' && v.rezim === 'boj' && !el.dataset.potvrd) { el.dataset.potvrd = '1'; el.textContent = '🚪 Naozaj utiecť? Ťukni znova'; return; }
    zamkni();
    posli({ typ, ciel: ['strela', 'mierena', 'zblizka', 'schopnost'].includes(typ) ? ciel : undefined, predmet: el.dataset.predmet, schopnost: el.dataset.schopnost },
      typ === 'odist' ? 'Vraciaš sa na stanicu.' : null);
  }; });
}

export function zobrazPrieskum(s) {
  clearInterval(odpocet);
  if (s.prieskum.vyprava) return zobrazVypravu(s);
  const pr = s.prieskum, a = pr.aktivna, rozdiel = s.cas - Date.now();   // posun hodín prehliadača voči serveru
  let hlavna = '';
  if (pr.udalost) {
    const u = pr.udalost;
    hlavna = `<section class="karta udalost">${banner(obrUrl('udalosti', u.id))}<h3>📜 ${esc(u.nazov)}</h3><p class="pribeh">${esc(u.text)}</p>
      <div class="volby">${u.volby.map(v => `<button class="volba ${v.skill ? '' : 'vedlajsie'}" data-volba="${v.index}"><span>${esc(v.text)}</span>
        ${v.skill ? `<small>🎲 ${esc(v.skill)} · DC ${v.dc} · tvoj bonus ${v.bonus >= 0 ? '+' : ''}${v.bonus} · úspech ${v.sance.uspech} %</small>` : ''}</button>`).join('')}</div></section>`;
  } else if (a?.stav === 'prebieha') {
    hlavna = `<section class="karta prieskum-bezi">${banner(obrUrl('ui', 'prieskum-bezi'))}<h3>🔦 ${esc(pr.zona.nazov)}</h3>
      <p>Prechádzaš ${esc(pr.zona.nazov.toLowerCase())}. Môžeš zatvoriť hru, prieskum beží ďalej na serveri.</p>
      <div class="odpocet" id="odpocet"></div>
      <button class="hlavne" id="vyhodnot" hidden>Vrátiť sa a pozrieť korisť</button></section>`;
  } else {
    const z = pr.zona;
    if (zvoleneMiesto !== '' && !z.miesta.some(m => String(m.i) === zvoleneMiesto)) zvoleneMiesto = '';
    const miesta = `<div class="miesta">
      <button class="miesto ${zvoleneMiesto === '' ? 'aktivne' : ''}" data-miesto=""><b>🎲 Kamkoľvek</b><span></span><small>Pôjdeš, kam ťa nohy zanesú.</small></button>
      ${z.miesta.map(m => `<button class="miesto ${zvoleneMiesto === String(m.i) ? 'aktivne' : ''}" data-miesto="${m.i}">
        ${obrUrl('miesta', m.typId) ? `<img class="miesto-obr" src="${obrUrl('miesta', m.typId)}" alt="" loading="lazy">` : ''}<b>${m.skryte ? '🔍 ' : ''}${m.zamok ? '🔐 ' : ''}${esc(m.nazov)}</b><span class="slabe">${m.vynos} %</span>
        ${m.anomalia ? anomaliaInfo(m.anomalia) : `<small>${esc(m.typ)} – ${esc(m.popisTypu)}${m.zamok ? ` · ${esc(m.zamok.popis)}: ${esc(m.zamok.skill)} DC ${m.zamok.dc}, šanca ${m.zamok.sance.ciastocny} %` : ''}</small>`}</button>`).join('')}
    </div>
    ${z.skrytych ? `<p class="slabe"><small>🔍 Okolie skrýva ešte ${z.skrytych === 1 ? 'jedno miesto' : z.skrytych + ' miesta'}. Dobrý hod na prieskum ho môže odhaliť.</small></p>` : ''}`;
    hlavna = `<section class="karta"><h3>🔦 ${esc(pr.zona.nazov)}</h3><p>${esc(pr.zona.popis)}</p>
      <p class="slabe"><small>Percentá = koľko ešte miesto vydá. Vyplienené miesta sa pomaly obnovujú – a plienia ich aj ostatní hráči. Môžeš stretnúť: ${pr.zona.nepriatelia.map(esc).join(', ')}</small></p>
      <h4>Kam?</h4>${miesta}<h4>Aká veľká výprava?</h4>
      <p class="vp-limit ${pr.limit.zostava ? '' : 'varovanie'}"><small>🎟 Výpravy: ${pr.limit.zostava ? `zostávajú <b>${pr.limit.zostava} z ${pr.limit.pocet}</b> v tejto hodine` : `vyčerpané – ďalšia o <b id="limitOdpocet">${formatCasu(pr.limit.dalsiaOd - (Date.now() + rozdiel))}</b>`}. Vyrážaš hneď, bez čakania.</small></p>
      <div class="karty">${pr.dlzky.map(d => `<button class="vyber" data-dlzka="${d.id}" ${pr.limit.zostava ? '' : 'disabled'}><b>${esc(d.nazov)} – mapa ${d.mapa.sektory[0] * d.mapa.sektor[0] + 2}×${d.mapa.sektory[1] * d.mapa.sektor[1] + 2}</b>
        <small>${d.mapa.miestnosti[0]}–${d.mapa.miestnosti[1]} miestnosti · ${d.hody}+ schránky · ${d.mapa.skupiny[0]}–${d.mapa.skupiny[1]} skupiny nepriateľov · +${d.xp} XP</small></button>`).join('')}</div>
      ${s.postava.zivoty < s.postava.maxZivoty * 0.5 ? '<p class="varovanie">Si zranený. Na prieskume ťa môže čakať boj.</p>' : ''}
      ${!s.inventar.vybava.hlavna ? '<p class="slabe"><small>Tip: so strelnou zbraňou a nábojmi sa bojuje oveľa ľahšie.</small></p>' : ''}</section>`;
  }
  const v = pr.posledny;
  const vysledok = v && !a ? `<section class="karta vysledok">
    ${banner(obrUrlZ([   // najdôležitejšia chvíľa výpravy: prehra, nová úroveň, vzácny nález, inak miesto
      ...(v.boj?.koniec === 'prehra' ? [['ui', 'porazka']] : []), ...(v.novaUroven ? [['ui', 'nova-uroven']] : []),
      ...((v.vzacne || []).length ? [['ui', 'vzacny-nalez']] : []), ...(v.miesto ? [['miesta', v.miesto.typId]] : [])]))}<h3>Výsledok prieskumu</h3>
    ${v.miesto ? `<p><b>📍 ${esc(v.miesto.nazov)}</b> <small class="slabe">${esc(v.miesto.typ)}</small></p>` : ''}
    ${v.anomalia ? `<div class="anomalia-info"><b>☢ ${esc(v.anomalia.zona)}</b>${v.anomalia.prechody.map(x => `<p class="prechod"><small>🎲 ${esc(x.hod)} · ${esc(x.text)}</small></p>`).join('')}
      <p><small>Ožiarenie +${Math.round(v.anomalia.radiacia)}${v.anomalia.detektor ? ` · detektor: ${esc(v.anomalia.detektor)}` : ''}${v.anomalia.signaly ? ` · detektor cíti ešte ${v.anomalia.signaly} signál(y)` : ''}${v.anomalia.skryte ? ` · niečo vzácnejšie tvoj detektor nevidí` : ''}</small></p></div>` : ''}
    ${v.vyprava ? `<p class="slabe"><small>🗺 Výprava: prehľadané schránky ${esc(v.vyprava.schranky)}${v.vyprava.zabitych ? ` · ☠ zneškodnených ${v.vyprava.zabitych}` : ''}</small></p>` : ''}
    ${(v.sprava || []).map(t => `<p><small>${esc(t)}</small></p>`).join('')}
    ${(v.vzacne || []).map(x => `<p class="vzacny-nalez" style="--q:${x.rarita.farba}">✨ <b>Vzácny nález:</b> ${x.ikona} ${esc(x.nazov)} <small style="color:${x.rarita.farba}">${esc(x.rarita.nazov)}</small></p>`).join('')}
    ${v.udalost ? `<div class="udalost-vysledok ${v.udalost.uspech ? 'ok' : 'zle'}"><b>${esc(v.udalost.nazov)}: ${esc(v.udalost.volba)}</b>
      ${v.udalost.hod ? `<p class="hod"><span class="k20">${v.udalost.hod.k20}</span> ${esc(hodText(v.udalost.hod))}</p>` : ''}
      <p>${esc(v.udalost.text)}</p>${v.udalost.zranenie ? `<small>🩸 −${v.udalost.zranenie} životov${v.udalost.ciastocny ? ' (cena čiastočného úspechu)' : ''}</small>` : ''}</div>` : ''}
    ${v.boj ? `<div class="udalost-vysledok ${v.boj.koniec === 'vyhra' ? 'ok' : 'zle'}"><b>${v.boj.koniec === 'vyhra' ? '⚔ Vyhral si boj' : v.boj.koniec === 'utek' ? '🏃 Utiekol si' : '☠ Prehral si boj – polovica koristi ostala v tuneli'}</b>
      ${v.boj.stratene?.length ? `<small>Stratené z batohu: ${v.boj.stratene.map(x => `${x.ikona} ${esc(x.nazov)} ×${x.n}`).join(', ')}</small>` : ''}</div>` : ''}
    <p><b>Získal si:</b> ${v.ziskane.length || v.naboje ? [...(v.naboje ? [`💰 ${v.naboje}`] : []), ...v.ziskane.map(x => `${x.ikona} ${esc(x.nazov)} ×${x.n}`)].join(', ') : 'nič'} · ⭐ +${v.xp} XP</p>
    ${v.nezmestilo.length ? `<p class="varovanie">Nezmestilo sa do batohu a ostalo ležať: ${v.nezmestilo.map(x => `${esc(x.nazov)} ×${x.n}`).join(', ')}</p>` : ''}
    ${v.novaUroven ? `<p class="level-up">🎉 Nová úroveň ${v.novaUroven}! Choď do záložky Postava.</p>` : ''}
  </section>` : '';

  obsah().innerHTML = hlavna + vysledok;
  obsah().querySelectorAll('[data-miesto]').forEach(b => { b.onclick = () => { zvoleneMiesto = b.dataset.miesto; zobrazPrieskum(s); }; });
  obsah().querySelectorAll('[data-dlzka]').forEach(b => { b.onclick = () => akcia('/prieskum/zacni', { dlzka: b.dataset.dlzka, miesto: zvoleneMiesto === '' ? null : Number(zvoleneMiesto) }, 'Vyrážaš do tmy.').then(() => window.scrollTo(0, 0)); });
  obsah().querySelectorAll('[data-volba]').forEach(b => { b.onclick = () => { obsah().querySelectorAll('[data-volba]').forEach(x => { x.disabled = true; }); akcia('/prieskum/udalost', { volba: Number(b.dataset.volba) }); }; });
  // Odpočet do ďalšej voľnej výpravy (limit za hodinu); keď uplynie, obrazovka sa obnoví.
  const lim = document.getElementById('limitOdpocet');
  if (lim) odpocet = setInterval(() => {
    if (!document.getElementById('limitOdpocet')) return clearInterval(odpocet);
    const zost = pr.limit.dalsiaOd - (Date.now() + rozdiel);
    if (zost <= 0) { clearInterval(odpocet); return obnov(); }
    lim.textContent = formatCasu(zost);
  }, 1000);
  if (a?.stav === 'prebieha') {
    const el = document.getElementById('odpocet'), btn = document.getElementById('vyhodnot');
    btn.onclick = () => { btn.disabled = true; akcia('/prieskum/vyhodnot', {}); };
    const tik = () => {
      const zostava = a.koniec - (Date.now() + rozdiel);
      const celkom = a.koniec - a.zaciatok;
      el.innerHTML = zostava > 0 ? `<b>${formatCasu(zostava)}</b><div class="pruh"><span style="width:${100 - (zostava / celkom) * 100}%"></span></div>` : '<b>Hotovo</b>';
      btn.hidden = zostava > 0;
      if (zostava <= 0) clearInterval(odpocet);
    };
    tik();
    odpocet = setInterval(() => { if (!document.getElementById('odpocet')) return clearInterval(odpocet); tik(); }, 1000);
  }
}
