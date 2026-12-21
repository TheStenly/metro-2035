// Postava: portrét, životy, XP, atribúty (+ body z úrovní), skilly, povolanie a strom schopností, reputácia.
import { obsah, esc, portret, pruh, znamienko, obr } from '../ui.js';
import { akcia } from '../main.js';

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
    <section class="karta postava-hlavicka">${portret(p.portret, 110)}
      <div><h2>${esc(p.meno)}</h2><p>${pov.ikona} <b>${esc(pov.nazov)}</b> · úroveň ${p.uroven}</p>
      <small class="slabe">${esc(p.zivot)} pred vojnou${p.rys ? ` · rys: ${esc(p.rys.nazov)}` : ''}</small></div></section>
    <section class="karta">
      <div class="stat-riadok"><span>Životy</span>${pruh(p.zivoty, p.maxZivoty, 'hp')}</div>
      <div class="stat-riadok"><span>Skúsenosti</span>${pruh(p.xp - p.xpOd, p.xpDo - p.xpOd, 'xp')}</div>
      ${p.zraneny ? '<p class="varovanie">🤕 Ťažko zranený: −2 ku všetkým hodom. Pomôže ošetrovňa alebo čas.</p>' : ''}
      ${p.krvacanie ? '<p class="varovanie">🩸 Krvácaš.</p>' : ''}
      <div class="mriezka-statov">
        <div><small>Obrana</small><b>${p.obrana}</b></div><div><small>Iniciatíva</small><b>${znamienko(p.iniciativa)}</b></div>
        <div><small>Nosnosť</small><b>${p.nosnost} kg</b></div><div><small>Náboje</small><b>💰 ${p.naboje}</b></div>
      </div>
    </section>
    <section class="karta">
      <h3>Atribúty ${p.bodyAtributov > 0 ? `<span class="odznak-text">+${p.bodyAtributov} na rozdanie</span>` : ''}</h3>
      <div class="atributy">${s.atributy.map(a => `<div class="atr"><span><span class="znak">${obr('ikony', `atribut-${a.id}`)}</span>${esc(a.nazov)}</span><b>${p.atributy[a.id]}</b><small>${znamienko(p.modifikatory[a.id])}</small>
        ${p.bodyAtributov > 0 ? `<button class="maly" data-atribut="${a.id}">+</button>` : ''}</div>`).join('')}</div>
      <p class="slabe"><small>Bod atribútu dostaneš každú 2. úroveň. Modifikátor (+/−) sa pripočíta k hodom kockou.</small></p>
    </section>
    <section class="karta">
      <h3>${pov.ikona} ${esc(pov.nazov)} – schopnosti ${p.bodySchopnosti > 0 ? `<span class="odznak-text">+${p.bodySchopnosti} body</span>` : ''}</h3>
      <p class="pasiv">✦ ${esc(pov.pasivnePopis)}</p>
      <div class="vetvy">${vetvy}</div>
      ${schopnosti.length ? `<h4>Aktívne schopnosti v boji</h4>${schopnosti.map(x => `<p><b>${esc(x.nazov)}</b> <small>(${x.ab} AB, každé ${x.cooldown}. kolo)</small><br><small class="slabe">${esc(x.popis)}</small></p>`).join('')}` : ''}
    </section>
    <section class="karta">
      <h3>Skilly</h3><p class="slabe"><small>Rastú používaním (0–100). K hodu kockou sa pripočíta desatina.</small></p>
      <div class="skilly">${s.skilly.map(k => `<div><span><span class="znak">${obr('ikony', `skill-${k.id}`)}</span>${esc(k.nazov)}</span><b>${p.skilly[k.id] || 0}</b></div>`).join('')}</div>
    </section>
    <section class="karta">
      <h3>Reputácia</h3><p class="slabe"><small>Podrobnosti o frakciách nájdeš v Menu → Frakcie podzemia.</small></p>${s.reputacia.filter(r => r.typ === 'hlavna' || r.hodnota !== 0).map(r => `<div class="stat-riadok"><span><span class="znak">${obr('frakcie', r.id, esc(r.ikona))}</span> ${esc(r.nazov)}</span><b>${esc(r.uroven)} (${znamienko(r.hodnota)})</b></div>`).join('')}
    </section>`;
  obsah().querySelectorAll('[data-atribut]').forEach(b => { b.onclick = () => akcia('/atribut', { atribut: b.dataset.atribut }, 'Atribút zlepšený.'); });
  obsah().querySelectorAll('[data-vetva]').forEach(b => { b.onclick = () => akcia('/schopnost', { vetva: b.dataset.vetva }, 'Schopnosť zlepšená.'); });
}
