// Prieskum okolia stanice: výber dĺžky, odpočet, udalosť s voľbou (k20), výsledok.
import { obsah, esc, formatCasu, obr, obrUrl, obrUrlZ, banner } from '../ui.js';
import { akcia } from '../main.js';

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

export function zobrazPrieskum(s) {
  clearInterval(odpocet);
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
      <h4>Kam?</h4>${miesta}<h4>Ako dlho?</h4>
      <div class="karty">${pr.dlzky.map(d => `<button class="vyber" data-dlzka="${d.id}"><b>${esc(d.nazov)} – ${formatCasu(d.trvanieMs)}</b>
        <small>${d.hody}× hľadanie · nebezpečenstvo ${Math.round(d.stretnutie * 100)} % · +${d.xp} XP</small></button>`).join('')}</div>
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
  obsah().querySelectorAll('[data-dlzka]').forEach(b => { b.onclick = () => akcia('/prieskum/zacni', { dlzka: b.dataset.dlzka, miesto: zvoleneMiesto === '' ? null : Number(zvoleneMiesto) }, 'Vyrážaš do tmy.'); });
  obsah().querySelectorAll('[data-volba]').forEach(b => { b.onclick = () => { obsah().querySelectorAll('[data-volba]').forEach(x => { x.disabled = true; }); akcia('/prieskum/udalost', { volba: Number(b.dataset.volba) }); }; });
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
