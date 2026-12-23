// Postava: portrét, životy, XP, atribúty (+ body z úrovní), skilly, povolanie a strom schopností, reputácia.
import { obsah, esc, pruh, znamienko, obr, hlaska, ikonaPredmetu } from '../ui.js';
import { akcia } from '../main.js';
import { api } from '../api.js';
import { kresliPostavu, vzhladData, prevedVzhlad } from '../vzhlad.js';
import { editorVzhladu } from './tvorba.js';

// Zmena vzhľadu: návrh sa ukladá až tlačidlom Uložiť (server overí zamknuté možnosti).
let navrh = null, uspechy = null;

// Ukazovateľ s farebným stavom: pod 30 % (alebo nad hranicou pri ožiarení) kritický, pod 60 % pozor.
const merac = (ikona, nazov, hodnota, max, trieda, stav = '') => `<div class="merac ${stav}"><span class="merac-nazov">${ikona} ${nazov}</span>${pruh(hodnota, max, trieda)}</div>`;
const stavPodiel = (h, m) => (h / m <= 0.3 ? 'krit' : h / m <= 0.6 ? 'pozor' : '');
const NAZVY_SLOTOV = { hlavna: 'Strelná zbraň', chladna: 'Chladná zbraň', hlava: 'Hlava', maska: 'Maska', telo: 'Telo', brnenie: 'Brnenie', ruky: 'Ruky', nohy: 'Nohy', batoh: 'Batoh', nastroj: 'Nástroj', opasok: 'Opasok', detektor: 'Detektor' };

export function zobrazPostavu(s) {
  const p = s.postava, pov = s.povolanie;
  const vetvy = pov.vetvy.map(v => {
    const mam = p.schopnosti[v.id] || 0;
    return `<div class="vetva"><b>${esc(v.nazov)}</b> <small class="slabe">${mam}/${v.stupne.length}</small>
      <ol>${v.stupne.map((st, i) => `<li class="${i < mam ? 'mam' : i === mam ? 'dalsi' : ''}">${esc(st.popis)}</li>`).join('')}</ol>
      ${mam < v.stupne.length ? `<button class="maly" data-vetva="${v.id}" ${p.bodySchopnosti > 0 ? '' : 'disabled'}>Zlepšiť</button>` : '<small>✔ zvládnuté</small>'}</div>`;
  }).join('');
  const schopnosti = (p.bonusy.schopnosti || []).map(id => s.schopnostiData.find(x => x.id === id)).filter(Boolean);
  obsah().innerHTML = `
    <section class="karta postava-hlavicka"><span class="postava-cela">${kresliPostavu(p.portret, p.vybavaKresba, { velkost: 96 })}</span>
      <div><h2>${esc(p.meno)}</h2><p>${pov.ikona} <b>${esc(pov.nazov)}</b> · úroveň ${p.uroven}</p>
      ${p.pribeh ? `<small class="slabe">${p.pribeh.vek} rokov · ${esc(p.pribeh.povaha.nazov.sk)}</small>` : ''}${p.rys ? `<small class="slabe"> · rys: ${esc(p.rys.nazov)}</small>` : ''}
      <p><button class="vedlajsie maly" id="vzhlad-zmen">${navrh ? 'Zavrieť úpravu vzhľadu' : '✏️ Zmeniť vzhľad'}</button></p></div></section>
    ${navrh && uspechy ? `<section class="karta"><h3>Vzhľad</h3><p class="slabe"><small>Oblečenie, masku a prilbu kreslí výbava. Zamknuté veci odomknú úspechy.</small></p>
      ${editorVzhladu(vzhladData(), uspechy, navrh, p.vybavaKresba)}
      <div class="tlacidla"><button class="hlavne" id="vzhlad-uloz">Uložiť vzhľad</button></div>
      <h4>Úspechy</h4>${uspechy.map(u => `<p class="${u.ziskany ? '' : 'slabe'}">${u.ziskany ? '🏆' : '🔒'} <b>${esc(u.nazov.sk)}</b> <small>– ${esc(u.popis.sk)}${!u.ziskany && u.pocet > 1 ? ` (${u.postup}/${u.pocet})` : ''}</small></p>`).join('')}</section>` : ''}
    ${p.pribeh ? `<details class="karta pribeh-karta"><summary><h3>Tvoj príbeh</h3></summary>${p.pribeh.kroky.map(k => `<p><b>${esc(k.nazov.sk)}.</b> <small>${esc(k.text.sk)}</small></p>`).join('')}
      <p class="slabe"><small>${esc(p.pribeh.povaha.popis.sk)}</small></p></details>` : ''}
    <section class="karta stav-postavy">
      <h3>❤ Stav</h3>
      ${merac('❤', 'Zdravie', p.zivoty, p.maxZivoty, 'hp', stavPodiel(p.zivoty, p.maxZivoty))}
      ${merac('☢', 'Ožiarenie', p.radiacia?.hladina || 0, p.radiacia?.max || 120, 'rad', (p.radiacia?.hladina || 0) >= 70 ? 'krit' : p.radiacia?.uroven ? 'pozor' : '')}
      ${merac('⚖', 'Náklad', s.inventar.nesene, p.nosnost, s.inventar.nesene > p.nosnost ? 'pretazeny' : 'vaha', s.inventar.nesene > p.nosnost ? 'krit' : s.inventar.nesene > p.nosnost * 0.85 ? 'pozor' : '')}
      ${merac('⭐', `Skúsenosti · úr. ${p.uroven}`, p.xp - p.xpOd, p.xpDo - p.xpOd, 'xp')}
      ${p.zraneny || p.krvacanie || p.radiacia?.uroven ? `<div class="efekty-postavy">
        ${p.krvacanie ? '<span class="efekt-stav krit">🩸 Krvácaš – použi obväz</span>' : ''}
        ${p.zraneny ? '<span class="efekt-stav pozor">🤕 Ťažko zranený: −2 ku všetkým hodom. Pomôže ošetrovňa alebo čas.</span>' : ''}
        ${p.radiacia?.uroven ? `<span class="efekt-stav ${p.radiacia.hladina >= 70 ? 'krit' : 'pozor'}">☢ ${esc(p.radiacia.uroven)}</span>` : ''}
      </div>` : '<p class="slabe"><small>Si v poriadku – žiadne zranenia ani choroby z ožiarenia.</small></p>'}
      <div class="mriezka-statov">
        <div><small>Obrana</small><b>${p.obrana}</b></div><div><small>Iniciatíva</small><b>${znamienko(p.iniciativa)}</b></div>
        <div><small>Nosnosť</small><b>${p.nosnost} kg</b></div><div><small>Náboje</small><b>💰 ${p.naboje}</b></div>
      </div>
    </section>
    <section class="karta vybava-postavy">
      <h3>🧥 Výbava</h3>
      <div class="vybava-mriezka">${Object.entries(NAZVY_SLOTOV).map(([id, n]) => { const x = s.inventar.vybava[id]; return `<div class="vybava-slot ${x ? 'plny' : ''}" style="--q:${x?.rarita.farba || 'transparent'}" title="${esc(x ? x.nazov : `${n} – prázdne`)}">${x ? ikonaPredmetu(x) : '<span class="ikona">·</span>'}<small>${esc(n)}</small><b>${x ? esc(x.nazov) : '—'}</b></div>`; }).join('')}</div>
      <p class="slabe"><small>Výbavu meníš v Inventári.</small></p>
    </section>
    <section class="karta">
      <h3>Vlastnosti ${p.bodyAtributov > 0 ? `<span class="odznak-text">+${p.bodyAtributov} na rozdanie</span>` : ''}</h3>
      <div class="atributy">${s.atributy.map(a => `<div class="atr"><span><span class="znak">${obr('ikony', `atribut-${a.id}`)}</span>${esc(a.nazov)}</span><b>${p.atributy[a.id]}</b><small>${znamienko(p.modifikatory[a.id])}</small>
        ${p.bodyAtributov > 0 ? `<button class="maly" data-atribut="${a.id}">+</button>` : ''}</div>`).join('')}</div>
      <p class="slabe"><small>Vlastnosti začínajú na 3. Bod dostaneš každú 2. úroveň. Modifikátor (+/−) sa pripočíta k hodom kockou.</small></p>
    </section>
    <section class="karta">
      <h3>${pov.ikona} ${esc(pov.nazov)} – schopnosti ${p.bodySchopnosti > 0 ? `<span class="odznak-text">+${p.bodySchopnosti} body</span>` : ''}</h3>
      <p class="pasiv">✦ ${esc(pov.pasivnePopis)}</p>
      <div class="vetvy">${vetvy}</div>
      ${schopnosti.length ? `<h4>Aktívne schopnosti v boji</h4>${schopnosti.map(x => `<p><b>${esc(x.nazov)}</b> <small>(${x.ab} AB, každé ${x.cooldown}. kolo)</small><br><small class="slabe">${esc(x.popis)}</small></p>`).join('')}` : ''}
    </section>
    <section class="karta">
      <h3>Zručnosti</h3><p class="slabe"><small>Rastú používaním. Stupeň sa pripočíta k hodu kockou; každých 10 bodov skúseností = ďalší stupeň.</small></p>
      <div class="skilly">${s.skilly.map(k => { const b = p.skilly[k.id] || 0; return `<div><span><span class="znak">${obr('ikony', `skill-${k.id}`)}</span>${esc(k.nazov)}</span><b>${Math.floor(b / 10)}</b><small class="slabe">${b % 10}/10</small><i class="skill-pruh"><i style="width:${(b % 10) * 10}%"></i></i></div>`; }).join('')}</div>
    </section>
    <section class="karta">
      <h3>Reputácia</h3><p class="slabe"><small>Podrobnosti o frakciách nájdeš v Menu → Frakcie podzemia.</small></p>${s.reputacia.filter(r => r.typ === 'hlavna' || r.hodnota !== 0).map(r => `<div class="stat-riadok"><span><span class="znak">${obr('frakcie', r.id, esc(r.ikona))}</span> ${esc(r.nazov)}</span><b>${esc(r.uroven)} (${znamienko(r.hodnota)})</b></div>`).join('')}
    </section>`;
  document.getElementById('vzhlad-zmen').onclick = async () => {
    if (navrh) { navrh = null; return zobrazPostavu(s); }
    try { uspechy = await api('GET', '/uspechy'); navrh = prevedVzhlad(p.portret); zobrazPostavu(s); } catch (e) { hlaska(e.message, true); }
  };
  obsah().querySelectorAll('[data-vrstva]').forEach(b => { b.onclick = () => {
    const vr = vzhladData().vrstvy.find(x => x.id === b.dataset.vrstva), n = vr.moznosti.length;
    const i = Math.max(0, vr.moznosti.findIndex(x => x.id === navrh[vr.id]));
    navrh[vr.id] = vr.moznosti[(i + Number(b.dataset.smer) + n) % n].id; zobrazPostavu(s);
  }; });
  const uloz = document.getElementById('vzhlad-uloz');
  if (uloz) uloz.onclick = async () => { const kopia = navrh; navrh = null; if (!await akcia('/postava/vzhlad', { vzhlad: kopia }, 'Vzhľad je zmenený.')) { navrh = kopia; zobrazPostavu(s); } };
  obsah().querySelectorAll('[data-atribut]').forEach(b => { b.onclick = () => akcia('/atribut', { atribut: b.dataset.atribut }, 'Atribút zlepšený.'); });
  obsah().querySelectorAll('[data-vetva]').forEach(b => { b.onclick = () => akcia('/schopnost', { vetva: b.dataset.vetva }, 'Schopnosť zlepšená.'); });
}
